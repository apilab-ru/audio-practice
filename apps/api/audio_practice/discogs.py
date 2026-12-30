from datetime import timedelta
import re
from typing import Optional

import requests

from .auth import utc_now
from .contracts import ReleaseMetadata

API_ORIGIN = "https://api.discogs.com"
CACHE_LIFETIME = timedelta(hours=5)
ARTIST_DISAMBIGUATOR = re.compile(r" \([0-9]+\)$")


def normalized(value: Optional[str]) -> str:
    return " ".join((value or "").casefold().split())


def matching_artist(artist: str, credit: Optional[str]) -> bool:
    """Accept a Discogs credit with its numeric name disambiguator."""
    expected = normalized(artist)
    name = normalized(credit)
    return expected == name or expected == ARTIST_DISAMBIGUATOR.sub("", name)


def discogs_release(
    token: str, title: str, artist: str, album: Optional[str]
) -> Optional[ReleaseMetadata]:
    if not token or not title or not artist:
        return None

    try:
        release = find_release(token, title, artist, album)
        if release is None and album:
            # File tags often hold an informal album name that no release has.
            release = find_release(token, title, artist, None)
        return release
    except (requests.RequestException, ValueError, TypeError, AttributeError):
        return None


def find_release(
    token: str, title: str, artist: str, album: Optional[str]
) -> Optional[ReleaseMetadata]:
    headers = {
        "Authorization": f"Discogs token={token}",
        "User-Agent": "AudioPractice/0.1",
    }
    params = {"type": "release", "track": title, "artist": artist, "per_page": 5}
    if album:
        params["release_title"] = album

    response = requests.get(
        f"{API_ORIGIN}/database/search", headers=headers, params=params, timeout=3
    )
    response.raise_for_status()
    results = response.json().get("results", [])
    for result in results:
        release_id = result.get("id")
        if not isinstance(release_id, int):
            continue

        response = requests.get(
            f"{API_ORIGIN}/releases/{release_id}", headers=headers, timeout=3
        )
        response.raise_for_status()
        release = response.json()
        release_title = release.get("title")
        if album and normalized(release_title) != normalized(album):
            continue

        performers = release.get("artists", [])
        for track in release.get("tracklist", []):
            artists = track.get("artists") or performers
            if normalized(track.get("title")) != normalized(title):
                continue
            if not any(matching_artist(artist, entry.get("name")) for entry in artists):
                continue

            now = utc_now()
            return ReleaseMetadata(
                release_id=release_id,
                source_url=f"https://www.discogs.com/release/{release_id}",
                fetched_at=now,
                expires_at=now + CACHE_LIFETIME,
                album=release_title,
                genres=release.get("genres") or [],
                styles=release.get("styles") or [],
                year=release.get("year") or None,
            )

    return None
