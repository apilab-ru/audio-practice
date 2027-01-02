from datetime import datetime, timezone

from audio_practice.models import Genre, Song, Subtitles
from audio_practice.seed import DEMO_MANIFEST, seed_catalog
from sqlalchemy import select, update


def song_ids(response):
    assert response.status_code == 200
    return [song["songId"] for song in response.json()]


def test_search_filters_and_stable_genre_key(catalog):
    client, engine, _, _ = catalog
    assert song_ids(client.get("/songs", params={"q": "  mOrNiNg "})) == [
        "demo-morning-train"
    ]
    assert len(song_ids(client.get("/songs", params={"q": "practice"}))) == 3
    assert song_ids(client.get("/songs", params={"q": "%"})) == []
    filters = {"album": "At Home", "genre": "conversation"}
    assert song_ids(client.get("/songs", params=filters)) == ["demo-little-lantern"]

    with engine.begin() as connection:
        connection.execute(
            update(Genre)
            .where(Genre.key == "conversation")
            .values(label="Everyday conversation")
        )
    results = client.get("/songs", params=filters)
    assert song_ids(results) == ["demo-little-lantern"]
    assert {"key": "conversation", "label": "Everyday conversation"} in results.json()[
        0
    ]["genres"]


def test_prepared_songs_have_no_cover_to_search_for(catalog, monkeypatch):
    client, _, _, _ = catalog
    searches = []
    monkeypatch.setattr(
        "audio_practice.catalog.saved_cover", lambda *args: searches.append(args)
    )

    assert [song["coverUrl"] for song in client.get("/songs").json()] == [None] * 3
    assert client.get("/songs/demo-morning-train").json()["coverUrl"] is None
    assert client.get("/songs/demo-morning-train/cover/").status_code == 404
    assert searches == []


def test_detail_and_full_audio(catalog):
    client, _, _, _ = catalog
    response = client.get("/songs/demo-morning-train")
    assert response.status_code == 200
    lesson = response.json()
    assert lesson["media"] == {
        "kind": "audio",
        "contentType": "audio/mpeg",
        "url": "/songs/demo-morning-train/media/",
    }
    assert lesson["cues"] == [
        {
            "id": "1",
            "startMs": 0,
            "endMs": 3000,
            "text": "The morning train is waiting.",
        },
        {
            "id": "2",
            "startMs": 3000,
            "endMs": 6000,
            "text": "We have time to find a seat.",
        },
    ]
    response = client.get(lesson["media"]["url"], headers={"Range": "bytes=0-1"})
    expected = (DEMO_MANIFEST.parent / "morning-train.mp3").read_bytes()
    assert response.status_code == 200
    assert response.headers["content-type"] == "audio/mpeg"
    assert int(response.headers["content-length"]) == len(expected)
    assert response.content == expected


def test_private_withdrawn_and_missing_media(catalog):
    client, engine, media_root, _ = catalog
    with engine.begin() as connection:
        connection.execute(
            update(Song).where(Song.id == "demo-paper-skies").values(published_at=None)
        )
        connection.execute(
            update(Song)
            .where(Song.id == "demo-little-lantern")
            .values(withdrawn_at=datetime.now(timezone.utc))
        )
    assert song_ids(client.get("/songs")) == ["demo-morning-train"]
    for song_id in ("demo-paper-skies", "demo-little-lantern", "unknown"):
        assert client.get(f"/songs/{song_id}").status_code == 404
        assert client.get(f"/songs/{song_id}/media/").status_code == 404

    for file in media_root.iterdir():
        file.unlink()

    assert client.get("/songs/demo-morning-train/media/").status_code == 404


def test_seeding_again_preserves_existing_media_and_subtitles(catalog):
    client, _, media_root, db_url = catalog
    files = set(media_root.iterdir())
    before = client.get("/songs/demo-paper-skies").json()
    seed_catalog(DEMO_MANIFEST, db_url, media_root)
    assert set(media_root.iterdir()) == files
    assert client.get("/songs/demo-paper-skies").json() == before


def test_replacing_renews_the_recording_and_subtitles_of_an_existing_song(catalog):
    client, engine, media_root, db_url = catalog
    with engine.begin() as connection:
        key = connection.scalar(
            select(Song.media_key).where(Song.id == "demo-paper-skies")
        )
        connection.execute(update(Subtitles).values(text=[], word_clips={"cues": {}}))
    (media_root / key).write_bytes(b"old recording")
    files = len(list(media_root.iterdir()))

    seed_catalog(DEMO_MANIFEST, db_url, media_root, replace=True)

    lesson = client.get("/songs/demo-paper-skies").json()
    assert lesson["cues"][0]["text"] == "Fold the paper along the line."
    assert lesson["wordClips"] == {}
    expected = (DEMO_MANIFEST.parent / "paper-skies.mp3").read_bytes()
    assert client.get("/songs/demo-paper-skies/media/").content == expected
    assert not (media_root / key).exists()
    assert len(list(media_root.iterdir())) == files
