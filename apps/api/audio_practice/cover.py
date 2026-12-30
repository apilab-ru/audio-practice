import logging
import subprocess
from pathlib import Path
from time import sleep
from typing import Optional
from uuid import uuid4

import requests

from .discogs import normalized
from .lrclib import USER_AGENT

LOGGER = logging.getLogger(__name__)
SEARCH_URL = "https://musicbrainz.org/ws/2/release-group/"
ART_URL = "https://coverartarchive.org/release-group"
MAX_COVER_BYTES = 1024 * 1024
SEARCH_ATTEMPTS = 3


def embedded_cover(path: Path) -> Optional[bytes]:
    try:
        result = subprocess.run(
            [
                "ffmpeg",
                "-v",
                "error",
                "-protocol_whitelist",
                "file,pipe",
                "-i",
                str(path),
                "-map",
                "0:v:0",
                "-frames:v",
                "1",
                "-vf",
                "scale='min(500,iw)':-2",
                "-c:v",
                "mjpeg",
                "-f",
                "image2pipe",
                "pipe:1",
            ],
            capture_output=True,
            check=False,
            timeout=20,
        )
    except (OSError, subprocess.TimeoutExpired):
        LOGGER.warning("Could not read embedded cover art.")
        return None

    return result.stdout if result.returncode == 0 and result.stdout else None


def quoted(value: str) -> str:
    return '"' + value.replace("\\", "\\\\").replace('"', '\\"') + '"'


def archive_cover(artist: str, album: Optional[str]) -> Optional[bytes]:
    if not artist.strip() or not album or not album.strip():
        return None

    headers = {"User-Agent": USER_AGENT}
    try:
        for attempt in range(SEARCH_ATTEMPTS):
            response = requests.get(
                SEARCH_URL,
                params={
                    "query": f"releasegroup:{quoted(album)} AND artist:{quoted(artist)}",
                    "fmt": "json",
                    "limit": 5,
                },
                headers=headers,
                timeout=(5, 10),
            )
            if response.status_code != 503 or attempt == SEARCH_ATTEMPTS - 1:
                break

            sleep(1.1)

        response.raise_for_status()
        for group in response.json().get("release-groups", []):
            names = [credit.get("name") for credit in group.get("artist-credit", [])]
            if normalized(group.get("title")) != normalized(album):
                continue
            if normalized(artist) not in map(normalized, names):
                continue

            with requests.get(
                f"{ART_URL}/{group['id']}/front-250",
                headers=headers,
                timeout=(5, 10),
                stream=True,
            ) as image:
                if image.status_code != 200:
                    continue
                if not image.headers.get("Content-Type", "").startswith("image/jpeg"):
                    continue

                data = bytearray()
                for chunk in image.iter_content(16 * 1024):
                    data.extend(chunk)
                    if len(data) > MAX_COVER_BYTES:
                        return None

                return bytes(data)
    except (requests.RequestException, ValueError, KeyError, AttributeError) as error:
        LOGGER.warning("Could not look up cover art: %s", error)

    return None


def first_archive_cover(artist: str, albums: list[Optional[str]]) -> Optional[bytes]:
    for album in dict.fromkeys(albums):
        if image := archive_cover(artist, album):
            return image

    return None


def cover_file(media_root: Path, song_id: str) -> Path:
    return media_root / f"{song_id}.cover.jpg"


def saved_cover(
    media_root: Path,
    song_id: str,
    media: Optional[Path],
    artist: str,
    albums: list[Optional[str]],
) -> Optional[bytes]:
    path = cover_file(media_root, song_id)
    if path.is_file():
        return path.read_bytes()

    image = (media and embedded_cover(media)) or first_archive_cover(artist, albums)
    if image:
        partial = path.with_name(f"{path.name}.{uuid4().hex}")
        partial.write_bytes(image)
        partial.replace(path)

    return image
