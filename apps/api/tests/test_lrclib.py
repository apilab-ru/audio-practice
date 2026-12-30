import json

import requests
from audio_practice import lrclib
from audio_practice.subtitle_provider import RecordingMetadata

LOOKUP = RecordingMetadata(
    title="Practice phrase", artist="Audio Practice", album="Demo", duration_ms=3000
)
def test_lrclib_fetches_by_metadata_and_converts_lrc(monkeypatch):
    status = {
        "id": 12345,
        "trackName": LOOKUP.title,
        "artistName": LOOKUP.artist,
        "albumName": LOOKUP.album,
        "duration": 3.0,
        "instrumental": False,
        "syncedLyrics": "[offset:+100]\n[00:00.30][00:01.30]Practice phrase\n[00:02.30]",
    }

    results = [
        {**status, "duration": 6.5, "syncedLyrics": "[00:00.30]Too long"},
        status,
    ]

    def get(url, **kwargs):
        assert url == "https://lrclib.net/api/search"
        assert kwargs["params"] == {
            "track_name": LOOKUP.title,
            "artist_name": LOOKUP.artist,
            "album_name": LOOKUP.album,
        }
        assert kwargs["headers"]["User-Agent"].startswith("AudioPractice/")
        assert kwargs["allow_redirects"] is False
        response = requests.Response()
        response.status_code = 200
        response._content = json.dumps(results).encode()
        response._content_consumed = True
        return response

    monkeypatch.setattr(lrclib.requests, "get", get)
    cues = lrclib.load_lrclib_subtitles(LOOKUP)
    assert [(cue.start_ms, cue.end_ms, cue.text) for cue in cues] == [
        (200, 1200, "Practice phrase"),
        (1200, 2200, "Practice phrase"),
    ]

    status["duration"] = 6.0
    assert len(lrclib.load_lrclib_subtitles(LOOKUP)) == 2

    status["duration"] = 6.1
    assert lrclib.load_lrclib_subtitles(LOOKUP) == []

    status["duration"] = 3.0
    status["trackName"] = "Different track"
    assert lrclib.load_lrclib_subtitles(LOOKUP) == []


def test_lrclib_returns_no_cues_when_the_track_is_not_found(monkeypatch):
    def get(*args, **kwargs):
        response = requests.Response()
        response.status_code = 404
        response._content_consumed = True
        return response

    monkeypatch.setattr(lrclib.requests, "get", get)
    assert lrclib.load_lrclib_subtitles(LOOKUP) == []
