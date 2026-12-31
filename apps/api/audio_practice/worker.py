import json
import logging
import os
import subprocess
from dataclasses import dataclass
from datetime import timedelta
from pathlib import Path
from time import sleep
from typing import Optional
from uuid import uuid4

import sentry_sdk
from sqlalchemy import (
    DateTime,
    and_,
    case,
    cast,
    create_engine,
    null,
    or_,
    select,
    update,
)
from sqlalchemy.orm import Session, sessionmaker

from .auth import utc_now
from .catalog import media_path, published_songs
from .config import database_url, media_directory
from .contracts import SubtitleCue, validate_cues
from .discogs import discogs_release, normalized
from .lrclib import load_lrclib_subtitles
from .models import Genre, Job, Song, Subtitles, UserUpload
from .monitoring import start_monitoring
from .recording_details import RecordingDetails, recording_details
from .subtitle_provider import (
    DURATION_TOLERANCE_MS,
    RecordingMetadata,
    matching_album,
    matching_recording,
)
from .subtitles import SubtitleError
from .transcription import generate_subtitle_draft
from .uploads import store_subtitles

LOGGER = logging.getLogger(__name__)
LEASE_TIME = timedelta(minutes=2)
MAX_ATTEMPTS = 3
FORMAT_TYPES = {
    "mp3": "audio/mpeg",
    "wav": "audio/wav",
    "aac": "audio/aac",
    "mov": "audio/mp4",
    "flac": "audio/flac",
    "ogg": "audio/ogg",
}


class InvalidRecording(ValueError):
    pass


@dataclass(frozen=True)
class Claim:
    job_id: str
    token: str
    song_id: str


@dataclass(frozen=True)
class Recording:
    duration_ms: int
    content_type: str
    tags: dict[str, str]


def inspect_audio(path: Path) -> Recording:
    probe = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-protocol_whitelist",
            "file",
            "-format_whitelist",
            ",".join(FORMAT_TYPES),
            "-show_entries",
            "format=format_name,duration:format_tags:stream=codec_type:stream_disposition=attached_pic",
            "-of",
            "json",
            str(path),
        ],
        capture_output=True,
        check=False,
        timeout=20,
    )
    if probe.returncode != 0:
        raise InvalidRecording("The file could not be read as supported audio.")

    info = json.loads(probe.stdout)
    streams = [
        stream
        for stream in info.get("streams", [])
        if not stream.get("disposition", {}).get("attached_pic")
    ]
    if not streams or any(stream.get("codec_type") != "audio" for stream in streams):
        raise InvalidRecording("Choose a recording that contains only audio.")

    fields = info.get("format", {})
    try:
        duration_ms = round(float(fields["duration"]) * 1000)
        content_type = FORMAT_TYPES[fields["format_name"].split(",")[0]]
        if duration_ms <= 0:
            raise ValueError("Nonpositive duration")
    except (KeyError, OverflowError, ValueError) as error:
        raise InvalidRecording(
            "The recording duration could not be determined."
        ) from error

    tags = {
        key.casefold(): value.strip()[:300]
        for key, value in fields.get("tags", {}).items()
    }
    return Recording(duration_ms, content_type, tags)


def claim_next_job(sessions: sessionmaker) -> Optional[Claim]:
    now = utc_now()
    with sessions.begin() as session:
        session.execute(
            update(Job)
            .where(
                Job.status == "processing",
                Job.lease_expires_at <= now,
                Job.attempt_count >= MAX_ATTEMPTS,
            )
            .values(
                status=case(
                    (Job.kind == "subtitle_draft", "needs_subtitles"), else_="failed"
                ),
                kind="audio_upload",
                claim_token=None,
                lease_expires_at=None,
                last_error="Processing retries expired.",
            )
        )
        job = session.scalar(
            select(Job)
            .where(
                Job.kind.in_(("audio_upload", "subtitle_draft")),
                Job.attempt_count < MAX_ATTEMPTS,
                or_(
                    and_(Job.status == "queued", Job.available_at <= now),
                    and_(Job.status == "processing", Job.lease_expires_at <= now),
                ),
            )
            .order_by(Job.available_at, Job.id)
            .limit(1)
            .with_for_update(skip_locked=True)
        )
        if job is None:
            return None

        job.status = "processing"
        job.attempt_count += 1
        job.claim_token = str(uuid4())
        job.lease_expires_at = now + LEASE_TIME
        return Claim(job.id, job.claim_token, job.song_id)


def active_job(session: Session, claim: Claim) -> Optional[Job]:
    return session.scalar(
        select(Job)
        .where(
            Job.id == claim.job_id,
            Job.status == "processing",
            Job.claim_token == claim.token,
            Job.lease_expires_at > utc_now(),
        )
        .with_for_update()
    )


def catalog_match(session: Session, recording: RecordingMetadata) -> list[SubtitleCue]:
    candidates = session.execute(
        published_songs()
        .join(Subtitles, Song.id == Subtitles.song_id)
        .outerjoin(UserUpload, Song.id == UserUpload.song_id)
        .add_columns(Subtitles.text)
        .where(
            UserUpload.song_id.is_(None),
            Song.sharing_confirmed_at.is_not(None),
            Song.duration_ms.between(
                recording.duration_ms - DURATION_TOLERANCE_MS,
                recording.duration_ms + DURATION_TOLERANCE_MS,
            ),
        )
    )
    matches = []
    album_matches = []
    for candidate, text in candidates:
        metadata = RecordingMetadata(
            title=candidate.title,
            artist=candidate.artist,
            album=candidate.album,
            version_label=candidate.version_label,
            duration_ms=candidate.duration_ms,
        )
        if not matching_recording(recording, metadata):
            continue

        cues = [SubtitleCue.model_validate(cue) for cue in text]
        try:
            validate_cues(cues, recording.duration_ms)
        except ValueError:
            continue

        matches.append(cues)
        if matching_album(recording.album, metadata.album):
            album_matches.append(cues)

    preferred = album_matches or matches
    return preferred[0] if len(preferred) == 1 else []


def apply_recording(
    session: Session,
    song: Song,
    job: Job,
    recording: Recording,
    details: RecordingMetadata,
) -> None:
    song.duration_ms = recording.duration_ms
    song.media_content_type = recording.content_type
    if job.metadata_corrected:
        return

    song.title = details.title
    song.artist = details.artist
    song.album = details.album
    genre = normalized(recording.tags.get("genre"))
    if genre:
        song.genres_keys = [
            item.key
            for item in session.scalars(select(Genre))
            if genre in {normalized(item.key), normalized(item.label)}
        ]


def retry_or_fail(sessions: sessionmaker, claim: Claim, error: Exception) -> None:
    with sessions.begin() as session:
        job = active_job(session, claim)
        if job is None:
            return

        job.claim_token = None
        job.lease_expires_at = None
        if isinstance(error, InvalidRecording):
            job.status = "failed"
            job.last_error = str(error)
        elif job.attempt_count >= MAX_ATTEMPTS:
            if job.kind == "subtitle_draft":
                job.kind = "audio_upload"
                job.status = "needs_subtitles"
                job.last_error = "TinyASR could not complete the subtitle draft."
            else:
                job.status = "failed"
                job.last_error = "The recording could not be processed."
        else:
            job.status = "queued"
            job.available_at = utc_now() + timedelta(seconds=5 * job.attempt_count)


def process_subtitle_draft(
    sessions: sessionmaker,
    claim: Claim,
    path: Optional[Path],
    duration_ms: Optional[int],
) -> None:
    draft = error = None
    if path is None or duration_ms is None:
        error = "The stored recording is unavailable."
    else:
        try:
            draft = generate_subtitle_draft(path, duration_ms)
        except SubtitleError as problem:
            error = str(problem)

    with sessions.begin() as session:
        job = active_job(session, claim)
        if job is None:
            return

        job.kind = "audio_upload"
        job.status = "needs_subtitles"
        job.subtitle_draft = draft
        job.last_error = error
        job.claim_token = None
        job.lease_expires_at = None


def find_cues(
    sessions: sessionmaker, song_id: str, lookup: RecordingMetadata
) -> list[SubtitleCue]:
    with sessions() as session:
        stored = session.scalar(
            select(Subtitles.text).where(Subtitles.song_id == song_id)
        )
        cues = (
            [SubtitleCue.model_validate(cue) for cue in stored]
            if stored
            else catalog_match(session, lookup)
        )

    return cues or load_lrclib_subtitles(lookup)


def process_claim(sessions: sessionmaker, media_root: Path, claim: Claim) -> None:
    with sessions() as session:
        song = session.get(Song, claim.song_id)
        job = session.get(Job, claim.job_id)
        path = media_path(media_root, song.media_key)
        draft_requested = job.kind == "subtitle_draft"
        duration_ms = song.duration_ms
        corrected = job.metadata_corrected
        title, artist, album = song.title, song.artist, song.album
        version_label = song.version_label

    if draft_requested:
        process_subtitle_draft(sessions, claim, path, duration_ms)
        return

    if not path:
        raise InvalidRecording("The stored recording is unavailable.")

    recording = inspect_audio(path)
    # Until the owner corrects the details, the title holds the file name.
    readings = (
        [RecordingDetails(title, artist, album)]
        if corrected
        else recording_details(title, recording.tags)
    )
    lookups = [
        RecordingMetadata(
            title=reading.title,
            artist=reading.artist,
            album=reading.album,
            version_label=version_label,
            duration_ms=recording.duration_ms,
        )
        for reading in readings
    ]
    for lookup in lookups:
        enrichment = discogs_release(
            os.environ.get("DISCOGS_TOKEN", ""),
            lookup.title,
            lookup.artist,
            lookup.album,
        )
        cues = find_cues(sessions, claim.song_id, lookup)
        if enrichment or cues:
            break
    else:
        lookup = lookups[0]

    with sessions.begin() as session:
        job = active_job(session, claim)
        if job is None:
            return

        song = session.get(Song, claim.song_id)
        if song.withdrawn_at or not song.sharing_confirmed_at:
            return

        apply_recording(session, song, job, recording, lookup)
        if enrichment:
            song.release_metadata = enrichment.model_dump(mode="json", by_alias=True)

        if cues:
            validate_cues(cues, song.duration_ms)
            store_subtitles(session, song.id, cues)
            song.published_at = utc_now()
            job.status = "published"
        else:
            job.status = (
                "needs_subtitles" if job.metadata_corrected else "needs_metadata"
            )

        job.claim_token = None
        job.lease_expires_at = None
        job.last_error = None


def run_once(sessions: sessionmaker, media_root: Path) -> bool:
    claim = claim_next_job(sessions)
    if claim is None:
        return False

    with sentry_sdk.isolation_scope() as scope:
        # The breadcrumbs up to here are only the queries that look for jobs.
        scope.clear_breadcrumbs()
        scope.set_tag("song_id", claim.song_id)
        try:
            with sentry_sdk.start_span(
                name="process upload",
                attributes={"sentry.op": "queue.process", "song_id": claim.song_id},
                parent_span=None,
            ):
                process_claim(sessions, media_root, claim)
        except Exception as error:
            LOGGER.exception("Could not process upload %s", claim.job_id)
            retry_or_fail(sessions, claim, error)

    return True


def clear_expired_enrichment(sessions: sessionmaker) -> None:
    with sessions.begin() as session:
        session.execute(
            update(Song)
            .where(
                cast(Song.release_metadata["expiresAt"].astext, DateTime(timezone=True))
                <= utc_now()
            )
            .values(release_metadata=null())
        )


def main() -> None:
    logging.basicConfig(level=logging.INFO)
    start_monitoring("worker")
    # Hidden parameters keep row values out of error messages.
    sessions = sessionmaker(
        create_engine(database_url(), pool_pre_ping=True, hide_parameters=True)
    )
    media_root = media_directory()
    next_cleanup = utc_now()
    while True:
        try:
            if utc_now() >= next_cleanup:
                clear_expired_enrichment(sessions)
                next_cleanup = utc_now() + timedelta(minutes=5)
            if not run_once(sessions, media_root):
                sleep(2)
        except Exception:
            LOGGER.exception("The worker could not check for jobs")
            sleep(5)


if __name__ == "__main__":
    main()
