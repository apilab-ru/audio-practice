import logging
import re
from typing import Optional

import requests
from pydantic import Field, TypeAdapter, ValidationError

from .contracts import CatalogModel, SubtitleCue, validate_cues
from .subtitle_provider import (
    RecordingMetadata,
    ResponseTooLarge,
    matching_album,
    matching_recording,
    read_subtitle_response,
)

LOGGER = logging.getLogger(__name__)
TIMESTAMP = re.compile(r"\[(\d{1,5}):([0-5]\d)(?:[.:](\d{1,3}))?\]")
OFFSET = re.compile(r"^\[offset:([+-]?\d{1,7})\]\s*$", re.M | re.I)
LRCLIB_URL = "https://lrclib.net/api/search"
DURATION_TOLERANCE_MS = 3000
USER_AGENT = "AudioPractice/0.1 (https://github.com/apilab-ru/audio-practice)"


class LrclibRecording(CatalogModel):
    track_name: str
    artist_name: str
    album_name: Optional[str] = None
    duration: float = Field(gt=0, le=2147483, allow_inf_nan=False)
    instrumental: bool = False
    synced_lyrics: Optional[str] = None


RECORDINGS = TypeAdapter(list[LrclibRecording])


def parse_lrc(text: str, duration_ms: int) -> list[SubtitleCue]:
    offset_tag = OFFSET.search(text)
    offset = int(offset_tag.group(1)) if offset_tag else 0
    lines: dict[int, str] = {}
    for line in text.splitlines():
        position = 0
        timestamps = []
        while stamp := TIMESTAMP.match(line, position):
            minutes, seconds, fraction = stamp.groups()
            milliseconds = int((fraction or "").ljust(3, "0"))
            timestamps.append(
                max(
                    0, (int(minutes) * 60 + int(seconds)) * 1000 + milliseconds - offset
                )
            )
            position = stamp.end()

        phrase = line[position:].strip()
        for timestamp in timestamps:
            if phrase and timestamp >= duration_ms:
                raise ValueError("LRC cue starts outside the recording")
            if phrase or timestamp not in lines:
                if phrase and lines.get(timestamp) and lines[timestamp] != phrase:
                    raise ValueError(
                        "LRC has conflicting phrases at the same timestamp"
                    )
                lines[timestamp] = phrase

    cues = []
    starts = sorted(start for start in lines if start < duration_ms)
    for start, end in zip(starts, starts[1:] + [duration_ms]):
        if lines[start]:
            cues.append(
                SubtitleCue(
                    id=str(len(cues) + 1), start_ms=start, end_ms=end, text=lines[start]
                )
            )

    validate_cues(cues, duration_ms)
    return cues


def load_lrclib_subtitles(lookup: RecordingMetadata) -> list[SubtitleCue]:
    if not lookup.title.strip() or not lookup.artist.strip():
        return []

    params = {"track_name": lookup.title, "artist_name": lookup.artist}

    try:
        with requests.get(
            LRCLIB_URL,
            params=params,
            headers={"User-Agent": USER_AGENT},
            timeout=(3, 10),
            stream=True,
            allow_redirects=False,
        ) as response:
            if response.status_code != 200:
                return []

            recordings = RECORDINGS.validate_json(read_subtitle_response(response))
    except ResponseTooLarge:
        # Sentry reports logged errors. The upload continues without a match.
        LOGGER.exception("The LRCLIB response is too large.")
        return []
    except (requests.RequestException, ValidationError, ValueError):
        LOGGER.warning("LRCLIB did not provide an eligible timed subtitle match.")
        return []

    recordings.sort(
        key=lambda item: (
            not matching_album(lookup.album, item.album_name),
            abs(item.duration * 1000 - lookup.duration_ms),
        )
    )
    for recording in recordings:
        if recording.instrumental or not recording.synced_lyrics:
            continue

        metadata = RecordingMetadata(
            title=recording.track_name,
            artist=recording.artist_name,
            album=recording.album_name,
            duration_ms=round(recording.duration * 1000),
        )
        if not matching_recording(lookup, metadata, DURATION_TOLERANCE_MS):
            continue

        try:
            cues = parse_lrc(recording.synced_lyrics, lookup.duration_ms)
        except ValueError:
            LOGGER.warning("LRCLIB returned invalid cue timings.")
            continue

        if cues:
            return cues

    return []
