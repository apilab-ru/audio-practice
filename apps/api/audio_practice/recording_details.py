import re
from dataclasses import dataclass
from typing import Optional

from .discogs import normalized

SEPARATOR = re.compile(r"\s+[-–—]+\s+")
# A download site in trailing brackets, such as "(mp3.pm)". Credits and part
# numbers such as "(feat.Name)" and "(pt.II)" belong to the title.
SITE_TAG = re.compile(
    r"(?:\s*[(\[]\s*(?!(?:feat|ft|prod|part|pt|vol)\.)"
    r"(?:[\w-]+\.)+[^\W\d_]{2,}\s*[)\]])+$",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class RecordingDetails:
    title: str
    artist: str = ""
    album: Optional[str] = None


def filename_details(stem: str) -> list[RecordingDetails]:
    """List the possible readings of a file name, the most likely one first."""
    name = " ".join(stem.replace("_", " ").split())
    name = SITE_TAG.sub("", name) or name
    parts = [part for part in SEPARATOR.split(name) if part]
    if len(parts) < 2:
        return [RecordingDetails(name)]

    first, second, *rest = parts
    # A repeated name can only be the artist, so the order is known.
    if rest and normalized(rest[-1]) == normalized(first):
        return [RecordingDetails(second, first, " - ".join(rest[:-1]) or None)]

    repeated = re.fullmatch(
        rf"(.+?) {re.escape(first)} (.+?) \(?(?:19|20)\d\d\)?", second, re.IGNORECASE
    )
    if repeated and not rest:
        return [RecordingDetails(repeated[1], first, repeated[2])]

    album = " - ".join(rest) or None
    return [
        RecordingDetails(second, first, album),
        RecordingDetails(first, second, album),
    ]


def recording_details(stem: str, tags: dict[str, str]) -> list[RecordingDetails]:
    """Fill missing title and artist tags from the file name."""
    title, artist = tags.get("title", ""), tags.get("artist", "")
    album = tags.get("album") or None
    if title and artist:
        return [RecordingDetails(title, artist, album)]

    readings = [
        RecordingDetails(
            title or reading.title, artist or reading.artist, album or reading.album
        )
        for reading in filename_details(stem)
        if (not title or normalized(title) == normalized(reading.title))
        and (
            not artist
            or not reading.artist
            or normalized(artist) == normalized(reading.artist)
        )
    ]
    return readings or [RecordingDetails(title or stem, artist, album)]
