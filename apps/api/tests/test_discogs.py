from datetime import timedelta

import pytest
from audio_practice import discogs
from audio_practice.auth import utc_now


class FixtureResponse:
    def __init__(self, body):
        self.body = body

    def raise_for_status(self):
        pass

    def json(self):
        return self.body


@pytest.mark.parametrize("artist_credit", ["Audio Practice", "Audio Practice (2)"])
def test_enrichment_checks_tracklist_and_keeps_source_and_expiration(
    monkeypatch, artist_credit
):
    def get(url, *, headers, timeout, params=None):
        assert headers["Authorization"] == "Discogs token=fixture"
        if url.endswith("/database/search"):
            assert params["track"] == "Morning Train"
            assert params["artist"] == "Audio Practice"
            assert params["release_title"] == "On the Move"
            return FixtureResponse({"results": [{"id": 1}, {"id": 2}]})

        return FixtureResponse(
            {
                "title": "On the Move",
                "artists": [{"name": artist_credit}],
                "tracklist": [
                    {
                        "title": "Morning Train"
                        if url.endswith("/2")
                        else "Different Song"
                    }
                ],
                "genres": ["Folk"],
                "styles": ["Contemporary"],
                "year": 2024,
            }
        )

    monkeypatch.setattr(discogs.requests, "get", get)
    start = utc_now()
    metadata = discogs.discogs_release(
        "fixture", "Morning Train", "Audio Practice", "On the Move"
    )
    assert metadata.release_id == 2
    assert metadata.source_url == "https://www.discogs.com/release/2"
    assert start <= metadata.fetched_at <= utc_now()
    assert metadata.expires_at - metadata.fetched_at == timedelta(hours=5)


def test_enrichment_searches_again_without_an_unknown_album(monkeypatch):
    searches = []

    def get(url, *, headers, timeout, params=None):
        if url.endswith("/database/search"):
            searches.append(params.get("release_title"))
            results = [] if "release_title" in params else [{"id": 3}]
            return FixtureResponse({"results": results})

        return FixtureResponse(
            {
                "title": "Morning Train",
                "artists": [{"name": "Audio Practice"}],
                "tracklist": [{"title": "Morning Train"}],
                "genres": ["Folk"],
                "year": 2024,
            }
        )

    monkeypatch.setattr(discogs.requests, "get", get)
    metadata = discogs.discogs_release(
        "fixture", "Morning Train", "Audio Practice", "Green Album 2024"
    )
    assert metadata.release_id == 3
    assert metadata.genres == ["Folk"]
    assert searches == ["Green Album 2024", None]
