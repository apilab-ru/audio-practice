from pathlib import Path
from typing import Callable, Literal, Optional
from uuid import uuid4

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Request,
    Response,
    UploadFile,
)
from fastapi.responses import FileResponse, PlainTextResponse
from pydantic import ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, sessionmaker

from .auth import require_same_origin, utc_now
from .catalog import cover_albums, current_enrichment, media_path
from .contracts import (
    CatalogError,
    CatalogModel,
    DisplayName,
    ReleaseMetadata,
    SubtitleCue,
)
from .cover import cover_file, embedded_cover, first_archive_cover
from .models import Job, Song, Subtitles, UserUpload
from .subtitles import SRT_MAX_BYTES, SubtitleError, parse_srt

MAX_DRAFT_DURATION_MS = 20 * 60 * 1000

UploadStatus = Literal[
    "queued",
    "processing",
    "needs_metadata",
    "needs_subtitles",
    "published",
    "failed",
    "withdrawn",
]
AUDIO_MAX_BYTES = 50 * 1024 * 1024
UPLOAD_TYPES = {
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".aac": "audio/aac",
    ".m4a": "audio/mp4",
    ".flac": "audio/flac",
    ".ogg": "audio/ogg",
}


class UploadMetadata(CatalogModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    title: str = Field(min_length=1, max_length=300)
    artist: str = Field(min_length=1, max_length=300)
    album: Optional[str] = Field(default=None, max_length=300)
    version_label: Optional[str] = Field(default=None, max_length=300)


class UploadReceipt(CatalogModel):
    upload_id: str
    status: UploadStatus


class DraftMetadata(CatalogModel):
    title: DisplayName
    artist: DisplayName
    album: Optional[str]
    version_label: Optional[str]


SubtitleDraftStatus = Literal["unavailable", "available", "ready"]


class UploadDetail(UploadReceipt):
    subtitle_draft_status: SubtitleDraftStatus
    metadata: DraftMetadata
    error: Optional[str]
    song_id: Optional[str]
    duration_ms: Optional[int]
    enrichment: Optional[ReleaseMetadata] = None


class CueError(CatalogModel):
    message: str
    cue_number: Optional[int]


class SubtitleFailure(CatalogModel):
    detail: CueError


def read_subtitles(file: UploadFile, duration_ms: int) -> tuple[bytes, list[SubtitleCue]]:
    data = file.file.read(SRT_MAX_BYTES + 1)
    try:
        if len(data) > SRT_MAX_BYTES:
            raise SubtitleError("Choose an SRT file up to 256 KiB.")
        return data, parse_srt(data, duration_ms)
    except SubtitleError as error:
        detail = CueError(message=str(error), cue_number=error.cue_number)
        raise HTTPException(400, detail.model_dump(by_alias=True)) from error


def owned_upload(session: Session, upload_id: str, user_id: str, lock: bool = False):
    query = (
        select(Job, Song)
        .join(Song, Job.song_id == Song.id)
        .join(UserUpload, Song.id == UserUpload.song_id)
        .where(Job.id == upload_id, UserUpload.user_id == user_id)
    )
    if lock:
        query = query.with_for_update(of=Job)

    result = session.execute(query).one_or_none()
    if result is None:
        raise HTTPException(404, "Upload unavailable")

    return result


def draft_status(job: Job, song: Song) -> SubtitleDraftStatus:
    if job.status != "needs_subtitles":
        return "unavailable"
    if job.subtitle_draft:
        return "ready"
    if song.duration_ms is not None and 0 < song.duration_ms <= MAX_DRAFT_DURATION_MS:
        return "available"
    return "unavailable"


def upload_detail(job: Job, song: Song) -> UploadDetail:
    return UploadDetail(
        upload_id=job.id,
        status=job.status,
        subtitle_draft_status=draft_status(job, song),
        error=job.last_error,
        song_id=song.id if job.status == "published" else None,
        duration_ms=song.duration_ms,
        enrichment=current_enrichment(song),
        metadata=DraftMetadata(
            title=song.title,
            artist=song.artist,
            album=song.album,
            version_label=song.version_label,
        ),
    )


def queue_again(job: Job) -> None:
    job.status = "queued"
    job.attempt_count = 0
    job.available_at = utc_now()
    job.last_error = None
    job.lease_expires_at = None
    job.claim_token = None


def store_subtitles(session: Session, song_id: str, cues: list[SubtitleCue]) -> None:
    text = [cue.model_dump(by_alias=True) for cue in cues]
    session.execute(
        insert(Subtitles)
        .values(id=str(uuid4()), song_id=song_id, text=text)
        .on_conflict_do_update(
            index_elements=[Subtitles.song_id], set_={"text": text, "word_clips": None}
        )
    )


def persist_audio(file: UploadFile, path: Path) -> None:
    if file.size is not None and file.size > AUDIO_MAX_BYTES:
        raise HTTPException(413, "Choose an audio file up to 50 MiB")

    path.parent.mkdir(parents=True, exist_ok=True)
    try:
        with path.open("xb") as destination:
            copied = 0
            while chunk := file.file.read(65536):
                copied += len(chunk)
                if copied > AUDIO_MAX_BYTES:
                    raise HTTPException(413, "Choose an audio file up to 50 MiB")
                destination.write(chunk)

            if copied == 0:
                raise HTTPException(400, "The recording is empty")
    except Exception:
        path.unlink(missing_ok=True)
        raise


def uploads_router(
    sessions: sessionmaker,
    media_root: Path,
    require_user: Callable[[Request], str],
) -> APIRouter:
    router = APIRouter(prefix="/uploads")
    expected_errors = {401: {"model": CatalogError}, 404: {"model": CatalogError}}
    mutations = [Depends(require_same_origin)]

    @router.post(
        "",
        operation_id="createUpload",
        status_code=201,
        dependencies=mutations,
        responses={401: {"model": CatalogError}},
    )
    def create_upload(
        file: UploadFile = File(...),
        sharing_confirmed: bool = Form(...),
        user_id: str = Depends(require_user),
    ) -> UploadReceipt:
        if not sharing_confirmed:
            raise HTTPException(
                400, "Confirm permission to share the recording and subtitles"
            )

        filename = Path(file.filename or "")
        suffix = filename.suffix.lower()
        if suffix not in UPLOAD_TYPES:
            raise HTTPException(415, "Choose an MP3, WAV, AAC, M4A, FLAC, or Ogg file")

        upload_id = str(uuid4())
        song_id = str(uuid4())
        media_key = f"{song_id}{suffix}"
        now = utc_now()
        with sessions.begin() as session:
            session.add(
                Song(
                    id=song_id,
                    title=filename.stem[:300],
                    artist="",
                    media_key=media_key,
                    media_kind="audio",
                    media_content_type=UPLOAD_TYPES[suffix],
                    sharing_confirmed_at=now,
                )
            )
            session.flush()
            session.add_all(
                [
                    UserUpload(song_id=song_id, user_id=user_id, uploaded_at=now),
                    Job(
                        id=upload_id,
                        kind="audio_upload",
                        song_id=song_id,
                        status="queued",
                        available_at=now,
                    ),
                ]
            )
            session.flush()
            persist_audio(file, media_root / media_key)

        return UploadReceipt(upload_id=upload_id, status="queued")

    @router.get(
        "", operation_id="listUploads", responses={401: {"model": CatalogError}}
    )
    def list_uploads(
        response: Response, user_id: str = Depends(require_user)
    ) -> list[UploadDetail]:
        response.headers["Cache-Control"] = "no-store"
        with sessions() as session:
            rows = session.execute(
                select(Job, Song)
                .join(Song, Job.song_id == Song.id)
                .join(UserUpload, Song.id == UserUpload.song_id)
                .where(UserUpload.user_id == user_id)
                .order_by(UserUpload.uploaded_at.desc(), Job.id)
            )
            return [upload_detail(job, song) for job, song in rows]

    @router.get("/{uploadId}", operation_id="getUpload", responses=expected_errors)
    def get_upload(
        uploadId: str, response: Response, user_id: str = Depends(require_user)
    ) -> UploadDetail:
        response.headers["Cache-Control"] = "no-store"
        with sessions() as session:
            job, song = owned_upload(session, uploadId, user_id)
            return upload_detail(job, song)

    @router.get(
        "/{uploadId}/cover",
        operation_id="getUploadCover",
        response_class=Response,
        responses={200: {"content": {"image/jpeg": {}}}, **expected_errors},
    )
    def get_cover(uploadId: str, user_id: str = Depends(require_user)) -> Response:
        with sessions() as session:
            _, song = owned_upload(session, uploadId, user_id)
            media_key, artist = song.media_key, song.artist
            albums = cover_albums(song)
            saved = cover_file(media_root, song.id)

        path = media_path(media_root, media_key)
        image = (
            saved.read_bytes()
            if saved.is_file()
            else (path and embedded_cover(path)) or first_archive_cover(artist, albums)
        )
        if not image:
            raise HTTPException(404, "Cover unavailable")

        return Response(
            image,
            media_type="image/jpeg",
            headers={
                "Cache-Control": "private, max-age=3600",
                "X-Content-Type-Options": "nosniff",
            },
        )

    @router.patch(
        "/{uploadId}/metadata",
        operation_id="correctUploadMetadata",
        dependencies=mutations,
        responses=expected_errors,
    )
    def correct_metadata(
        uploadId: str,
        metadata: UploadMetadata,
        user_id: str = Depends(require_user),
    ) -> UploadDetail:
        with sessions.begin() as session:
            job, song = owned_upload(session, uploadId, user_id, lock=True)
            if job.status not in ("needs_metadata", "needs_subtitles"):
                raise HTTPException(409, "This upload is not waiting for song details")

            song.title = metadata.title
            song.artist = metadata.artist
            song.album = metadata.album or None
            song.version_label = metadata.version_label or None
            song.release_metadata = None
            job.metadata_corrected = True
            queue_again(job)
            return upload_detail(job, song)

    @router.get(
        "/{uploadId}/draft-audio",
        operation_id="getUploadDraftAudio",
        response_class=FileResponse,
        responses={200: {"content": {"application/octet-stream": {}}}, **expected_errors},
    )
    def get_draft_audio(
        uploadId: str, user_id: str = Depends(require_user)
    ) -> FileResponse:
        with sessions() as session:
            job, song = owned_upload(session, uploadId, user_id)
            if draft_status(job, song) != "available":
                raise HTTPException(409, "This upload is not waiting for a subtitle draft")

            path = media_path(media_root, song.media_key)
            content_type = song.media_content_type

        if path is None or not path.is_file():
            raise HTTPException(404, "The stored recording is unavailable")

        return FileResponse(
            path,
            media_type=content_type,
            headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"},
        )

    @router.put(
        "/{uploadId}/subtitle-draft",
        operation_id="saveSubtitleDraft",
        dependencies=mutations,
        responses={400: {"model": SubtitleFailure}, **expected_errors},
    )
    def save_subtitle_draft(
        uploadId: str,
        file: UploadFile = File(...),
        user_id: str = Depends(require_user),
    ) -> UploadDetail:
        with sessions.begin() as session:
            job, song = owned_upload(session, uploadId, user_id, lock=True)
            if song.duration_ms is None or draft_status(job, song) != "available":
                raise HTTPException(409, "This upload is not waiting for a subtitle draft")

            draft, _ = read_subtitles(file, song.duration_ms)
            job.subtitle_draft = draft.decode("utf-8")
            return upload_detail(job, song)

    @router.get(
        "/{uploadId}/subtitle-draft",
        operation_id="downloadSubtitleDraft",
        response_class=PlainTextResponse,
        responses=expected_errors,
    )
    def download_subtitle_draft(
        uploadId: str, user_id: str = Depends(require_user)
    ) -> PlainTextResponse:
        with sessions() as session:
            job, _ = owned_upload(session, uploadId, user_id)
            if job.status != "needs_subtitles" or not job.subtitle_draft:
                raise HTTPException(404, "Subtitle draft unavailable")

            return PlainTextResponse(
                job.subtitle_draft,
                headers={
                    "Cache-Control": "no-store",
                    "Content-Disposition": 'attachment; filename="subtitle-draft.srt"',
                },
            )

    @router.put(
        "/{uploadId}/subtitles",
        operation_id="submitUploadSubtitles",
        dependencies=mutations,
        responses={400: {"model": SubtitleFailure}, **expected_errors},
    )
    def submit_subtitles(
        uploadId: str,
        file: UploadFile = File(...),
        user_id: str = Depends(require_user),
    ) -> UploadDetail:
        with sessions.begin() as session:
            job, song = owned_upload(session, uploadId, user_id, lock=True)
            if job.status != "needs_subtitles" or song.duration_ms is None:
                raise HTTPException(409, "This upload is not waiting for subtitles")

            _, cues = read_subtitles(file, song.duration_ms)
            store_subtitles(session, song.id, cues)
            job.subtitle_draft = None
            queue_again(job)
            return upload_detail(job, song)

    @router.delete(
        "/{uploadId}",
        operation_id="withdrawUpload",
        dependencies=mutations,
        responses=expected_errors,
    )
    def withdraw(uploadId: str, user_id: str = Depends(require_user)) -> UploadDetail:
        with sessions.begin() as session:
            job, song = owned_upload(session, uploadId, user_id, lock=True)
            song.withdrawn_at = song.withdrawn_at or utc_now()
            job.status = "withdrawn"
            job.kind = "audio_upload"
            job.subtitle_draft = None
            job.claim_token = None
            job.lease_expires_at = None
            job.last_error = None
            return upload_detail(job, song)

    @router.delete(
        "/{uploadId}/record",
        operation_id="deleteUpload",
        status_code=204,
        dependencies=mutations,
        responses=expected_errors,
    )
    def delete_upload(uploadId: str, user_id: str = Depends(require_user)) -> None:
        with sessions.begin() as session:
            job, song = owned_upload(session, uploadId, user_id, lock=True)
            if job.status != "withdrawn":
                raise HTTPException(409, "Withdraw this upload before deleting it")

            path = media_root / song.media_key
            cover = cover_file(media_root, song.id)
            session.delete(song)

        path.unlink(missing_ok=True)
        cover.unlink(missing_ok=True)

    return router
