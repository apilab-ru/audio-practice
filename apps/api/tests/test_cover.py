import subprocess

import requests
from audio_practice import cover


def response(body, content_type="application/json", status=200):
    result = requests.Response()
    result.status_code = status
    result.headers["Content-Type"] = content_type
    result._content = body
    result._content_consumed = True
    return result


def test_archive_cover_uses_only_a_matching_album(monkeypatch):
    search = (
        b'{"release-groups": [{"id": "abc", "title": "The Chaos",'
        b' "artist-credit": [{"name": "The Futureheads"}]}]}'
    )

    def get(url, **kwargs):
        if url == cover.SEARCH_URL:
            return response(search)

        assert url == f"{cover.ART_URL}/abc/front-250"
        return response(b"image", "image/jpeg")

    monkeypatch.setattr(cover.requests, "get", get)
    assert cover.archive_cover("the futureheads", "The Chaos") == b"image"
    assert cover.archive_cover("the futureheads", "Another album") is None


def test_cover_search_tries_each_title_and_stops_when_the_archive_fails(monkeypatch):
    searched = []

    def search(artist, album):
        searched.append(album)
        if album == "Unavailable":
            raise requests.ConnectionError()
        return b"image" if album == "Single" else None

    monkeypatch.setattr(cover, "archive_cover", search)
    assert cover.first_archive_cover("Artist", ["Wrong", None, "Single"]) == b"image"
    assert cover.first_archive_cover("Artist", ["Unavailable", "Single"]) is None
    assert searched == ["Wrong", None, "Single", "Unavailable"]


def test_embedded_cover_reads_attached_art(tmp_path):
    plain = tmp_path / "plain.mp3"
    art = tmp_path / "art.mp3"
    ffmpeg = ["ffmpeg", "-v", "error", "-f", "lavfi"]
    subprocess.run(
        [*ffmpeg, "-i", "sine=duration=1", str(plain)],
        check=True,
    )
    subprocess.run(
        [
            *ffmpeg,
            "-i",
            "color=red:size=32x32",
            "-i",
            str(plain),
            "-map",
            "1:a",
            "-map",
            "0:v",
            "-frames:v",
            "1",
            "-c:v",
            "mjpeg",
            "-disposition:v",
            "attached_pic",
            str(art),
        ],
        check=True,
    )

    assert cover.embedded_cover(art).startswith(b"\xff\xd8")
    assert cover.embedded_cover(plain) is None
