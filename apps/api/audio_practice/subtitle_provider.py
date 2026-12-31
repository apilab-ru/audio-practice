from typing import Optional

import requests
from pydantic import Field

from .contracts import CatalogModel
from .discogs import normalized

DURATION_TOLERANCE_MS = 750
# LRCLIB returns up to 20 recordings, each with its lyrics in several formats.
MAX_RESPONSE_BYTES = 4 * 1024 * 1024


class ResponseTooLarge(Exception):
    """The subtitle provider sent more data than the worker accepts."""


class RecordingMetadata(CatalogModel):
    title: str
    artist: str
    album: Optional[str] = None
    version_label: Optional[str] = None
    duration_ms: int = Field(gt=0)


def matching_recording(
    actual: RecordingMetadata,
    candidate: RecordingMetadata,
    tolerance_ms: int = DURATION_TOLERANCE_MS,
) -> bool:
    return (
        normalized(actual.title) == normalized(candidate.title)
        and normalized(actual.artist) == normalized(candidate.artist)
        and normalized(actual.version_label) == normalized(candidate.version_label)
        and abs(actual.duration_ms - candidate.duration_ms) <= tolerance_ms
    )


def matching_album(expected: Optional[str], candidate: Optional[str]) -> bool:
    """Identify a known album that can help choose between recordings."""
    album = normalized(expected)
    return bool(album) and album == normalized(candidate)


def read_subtitle_response(response: requests.Response) -> bytearray:
    data = bytearray()
    for chunk in response.iter_content(16 * 1024):
        data.extend(chunk)
        if len(data) > MAX_RESPONSE_BYTES:
            raise ResponseTooLarge(
                f"The LRCLIB response exceeded {MAX_RESPONSE_BYTES} bytes."
            )
    return data
