from datetime import timedelta

import pytest
from audio_practice import auth
from audio_practice.models import Job, Song, Subtitles
from audio_practice.seed import DEMO_MANIFEST
from audio_practice.worker import claim_next_job, process_claim, run_once
from fastapi.testclient import TestClient
from sqlalchemy import func, select, update
from sqlalchemy.orm import sessionmaker

ORIGIN = {"Origin": "https://testserver", auth.CSRF_HEADER: "1"}


@pytest.fixture
def auth_config(monkeypatch):
    monkeypatch.setenv("PUBLIC_WEB_ORIGIN", ORIGIN["Origin"])
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "test-client")
    monkeypatch.delenv("DISCOGS_TOKEN", raising=False)
    monkeypatch.setattr(
        "audio_practice.worker.load_lrclib_subtitles", lambda lookup: []
    )

    def verify(credential, request, audience):
        assert audience == "test-client"
        if credential == "invalid":
            raise ValueError("Invalid")
        return {"sub": credential}

    monkeypatch.setattr(auth, "verify_oauth2_token", verify)


def sign_in(client, credential="owner"):
    return client.post("/auth/google", json={"credential": credential}, headers=ORIGIN)


def upload(client, filename="my-recording.mp3"):
    recording = (DEMO_MANIFEST.parent / "morning-train.mp3").read_bytes()
    return client.post(
        "/uploads",
        headers=ORIGIN,
        files={"file": (filename, recording, "audio/mpeg")},
        data={"sharing_confirmed": "true"},
    )


def upload_status(client, upload_id):
    response = client.get(f"/uploads/{upload_id}")
    assert response.status_code == 200
    return response.json()


def correct(client, upload_id, title, artist="Audio Practice", album=None):
    return client.patch(
        f"/uploads/{upload_id}/metadata",
        headers=ORIGIN,
        json={"title": title, "artist": artist, "album": album},
    )


def subtitles(client, upload_id, srt):
    return client.put(
        f"/uploads/{upload_id}/subtitles",
        headers=ORIGIN,
        files={"file": ("lesson.srt", srt, "text/plain")},
    )


def test_sign_in_csrf_and_logout(catalog, auth_config):
    client, _, _, _ = catalog
    assert upload(client).status_code == 401
    assert client.post("/auth/google", json={"credential": "owner"}).status_code == 403
    assert sign_in(client, "invalid").status_code == 401
    response = sign_in(client)
    assert response.status_code == 200
    assert "Secure" in response.headers["set-cookie"]
    assert "HttpOnly" in response.headers["set-cookie"]
    assert client.get("/auth/me").json() == response.json()
    token = client.cookies[auth.COOKIE]
    assert client.post("/auth/logout", headers=ORIGIN).status_code == 204
    assert (
        client.get("/auth/me", headers={"Cookie": f"{auth.COOKIE}={token}"}).status_code
        == 401
    )


def test_match_publish_and_owner_withdraw(catalog, auth_config, monkeypatch):
    client, engine, media_root, _ = catalog
    sign_in(client)
    response = upload(client)
    assert response.status_code == 201
    upload_id = response.json()["uploadId"]
    assert [item["uploadId"] for item in client.get("/uploads").json()] == [upload_id]
    sessions = sessionmaker(engine)
    with sessions() as session:
        song_id = session.get(Job, upload_id).song_id
    assert client.get(f"/songs/{song_id}").status_code == 404
    assert client.get(f"/songs/{song_id}/media/").status_code == 404

    with TestClient(client.app, base_url="https://testserver") as other:
        sign_in(other, "other")
        assert other.get("/uploads").json() == []
        assert other.get(f"/uploads/{upload_id}").status_code == 404
        assert correct(other, upload_id, "Morning Train").status_code == 404
        assert subtitles(other, upload_id, "1").status_code == 404
        assert other.delete(f"/uploads/{upload_id}", headers=ORIGIN).status_code == 404
        record = f"/uploads/{upload_id}/record"
        assert other.get(f"/uploads/{upload_id}/cover").status_code == 404
        assert other.delete(record, headers=ORIGIN).status_code == 404

    assert client.delete(record, headers=ORIGIN).status_code == 409
    assert run_once(sessions, media_root)
    assert upload_status(client, upload_id)["status"] == "needs_metadata"
    assert (
        correct(client, upload_id, "Morning Train", album="Unrecognized file tag").status_code
        == 200
    )
    assert run_once(sessions, media_root)
    assert upload_status(client, upload_id)["songId"] == song_id
    assert (
        client.get(f"/songs/{song_id}").json()["cues"][0]["text"]
        == "The morning train is waiting."
    )
    assert client.get(f"/songs/{song_id}/media/").status_code == 200
    cover_url = client.get(f"/songs/{song_id}").json()["coverUrl"]
    assert cover_url == f"/songs/{song_id}/cover/"
    with monkeypatch.context() as patch:
        patch.setattr("audio_practice.cover.embedded_cover", lambda path: b"art")
        assert client.get(cover_url).content == b"art"

    assert client.get(cover_url).content == b"art"

    assert (
        client.delete(f"/uploads/{upload_id}", headers=ORIGIN).json()["status"]
        == "withdrawn"
    )
    assert client.get(f"/songs/{song_id}").status_code == 404
    assert client.get(f"/songs/{song_id}/media/").status_code == 404
    assert client.get(cover_url).status_code == 404
    assert song_id not in [song["songId"] for song in client.get("/songs").json()]

    with sessions() as session:
        path = media_root / session.get(Song, song_id).media_key

    assert path.is_file()
    assert client.delete(record, headers=ORIGIN).status_code == 204
    assert not path.exists()
    assert not (media_root / f"{song_id}.cover.jpg").exists()
    assert client.get("/uploads").json() == []
    with sessions() as session:
        assert session.get(Song, song_id) is None
        assert session.get(Job, upload_id) is None


@pytest.mark.parametrize(
    "filename",
    [
        "Audio_Practice_-_Morning_Train_(mp3.pm).mp3",
        "Morning_Train_-_Audio_Practice_(mp3.pm).mp3",
    ],
)
def test_untagged_file_name_supplies_details_in_either_order(
    catalog, auth_config, filename
):
    client, engine, media_root, _ = catalog
    sign_in(client)
    upload_id = upload(client, filename).json()["uploadId"]
    assert run_once(sessionmaker(engine), media_root)
    current = upload_status(client, upload_id)
    assert current["status"] == "published"
    assert current["metadata"]["title"] == "Morning Train"
    assert current["metadata"]["artist"] == "Audio Practice"


def test_unconfirmed_file_name_details_wait_for_correction(catalog, auth_config):
    client, engine, media_root, _ = catalog
    sign_in(client)
    upload_id = upload(client, "Someone_-_New_Song_(mp3.pm).mp3").json()["uploadId"]
    assert run_once(sessionmaker(engine), media_root)
    current = upload_status(client, upload_id)
    assert current["status"] == "needs_metadata"
    assert current["metadata"]["title"] == "New Song"
    assert current["metadata"]["artist"] == "Someone"


def test_srt_errors_and_recovery(catalog, auth_config):
    client, engine, media_root, _ = catalog
    sign_in(client)
    upload_id = upload(client).json()["uploadId"]
    sessions = sessionmaker(engine)
    run_once(sessions, media_root)
    assert correct(client, upload_id, "An original recording").status_code == 200
    run_once(sessions, media_root)
    assert upload_status(client, upload_id)["status"] == "needs_subtitles"

    for invalid in (
        "3\nwrong\nThe morning train is waiting.",
        "3\n00:00:00,000 --> 00:00:09,000\nThe morning train is waiting.",
    ):
        response = subtitles(client, upload_id, invalid)
        assert response.status_code == 400
        assert response.json()["detail"]["cueNumber"] == 3
        assert upload_status(client, upload_id)["status"] == "needs_subtitles"

    valid = "1\n00:00:00,000 --> 00:00:03,000\nThe morning train is waiting."
    assert subtitles(client, upload_id, valid).json()["status"] == "queued"
    run_once(sessions, media_root)
    assert upload_status(client, upload_id)["status"] == "published"


def test_reclaims_expired_lease_and_ignores_stale_completion(catalog, auth_config):
    client, engine, media_root, _ = catalog
    sign_in(client)
    upload_id = upload(client).json()["uploadId"]
    sessions = sessionmaker(engine)
    run_once(sessions, media_root)
    correct(client, upload_id, "Morning Train", album="On the Move")
    stale = claim_next_job(sessions)
    assert claim_next_job(sessions) is None
    with engine.begin() as connection:
        connection.execute(
            update(Job)
            .where(Job.id == upload_id)
            .values(
                lease_expires_at=auth.utc_now() - timedelta(seconds=1),
            )
        )
    assert run_once(sessions, media_root)
    process_claim(sessions, media_root, stale)
    current = upload_status(client, upload_id)
    assert current["status"] == "published"
    with sessions() as session:
        assert (
            session.scalar(
                select(func.count())
                .select_from(Subtitles)
                .where(Subtitles.song_id == current["songId"])
            )
            == 1
        )

    pending = upload(client).json()["uploadId"]
    claimed = claim_next_job(sessions)
    assert (
        client.delete(f"/uploads/{pending}", headers=ORIGIN).json()["status"]
        == "withdrawn"
    )
    process_claim(sessions, media_root, claimed)
    assert upload_status(client, pending)["status"] == "withdrawn"
    assert client.get(f"/songs/{claimed.song_id}/media/").status_code == 404


@pytest.mark.parametrize(
    ("other_album", "expected_status"),
    [("On the Move", "needs_subtitles"), ("Another album", "published")],
)
def test_album_can_disambiguate_prepared_matches(
    catalog, auth_config, other_album, expected_status
):
    client, engine, media_root, _ = catalog
    sign_in(client)
    upload_id = upload(client).json()["uploadId"]
    sessions = sessionmaker(engine)

    with sessions.begin() as session:
        original = session.get(Song, "demo-morning-train")
        original_cues = session.scalar(
            select(Subtitles.text).where(Subtitles.song_id == original.id)
        )
        session.add(
            Song(
                id="demo-another-morning-train",
                title=original.title,
                artist=original.artist,
                album=other_album,
                duration_ms=original.duration_ms,
                media_key=original.media_key,
                media_kind=original.media_kind,
                media_content_type=original.media_content_type,
                published_at=original.published_at,
                sharing_confirmed_at=original.sharing_confirmed_at,
            )
        )
        session.flush()
        session.add(
            Subtitles(
                id="extra-cues",
                song_id="demo-another-morning-train",
                text=original_cues,
            )
        )

    run_once(sessions, media_root)
    assert (
        correct(client, upload_id, "Morning Train", album="On the Move").status_code
        == 200
    )
    run_once(sessions, media_root)
    assert upload_status(client, upload_id)["status"] == expected_status


def test_worker_enriches_and_loads_lrclib_subtitles_in_one_attempt(
    catalog, auth_config, monkeypatch
):
    from audio_practice import worker
    from audio_practice.contracts import ReleaseMetadata, SubtitleCue

    client, engine, media_root, _ = catalog
    sign_in(client)
    upload_id = upload(client).json()["uploadId"]
    sessions = sessionmaker(engine)
    monkeypatch.setattr(
        worker,
        "inspect_audio",
        lambda path: worker.Recording(
            6000,
            "audio/mpeg",
            {"title": "A phrase from the API", "artist": "Audio Practice"},
        ),
    )
    now = auth.utc_now()

    def enrich(token, title, artist, album):
        assert title == "A phrase from the API"
        return ReleaseMetadata(
            release_id=42,
            source_url="https://www.discogs.com/release/42",
            fetched_at=now,
            expires_at=now + timedelta(hours=5),
            album="Spoken",
            genres=[],
            styles=[],
            year=None,
        )

    def fetch_subtitles(lookup):
        assert lookup.title == "A phrase from the API"
        assert lookup.duration_ms == 6000
        return [
            SubtitleCue(
                id="1", start_ms=0, end_ms=3000, text="The morning train is waiting."
            )
        ]

    monkeypatch.setattr(worker, "discogs_release", enrich)
    monkeypatch.setattr(worker, "load_lrclib_subtitles", fetch_subtitles)
    assert run_once(sessions, media_root)
    current = upload_status(client, upload_id)
    assert current["status"] == "published"
    assert (
        client.get(f"/songs/{current['songId']}").json()["enrichment"]["releaseId"]
        == 42
    )
    with sessions() as session:
        assert session.get(Job, upload_id).attempt_count == 1


def test_correcting_details_searches_discogs_again(catalog, auth_config, monkeypatch):
    from audio_practice import worker
    from audio_practice.contracts import ReleaseMetadata

    client, engine, media_root, _ = catalog
    sign_in(client)
    upload_id = upload(client).json()["uploadId"]
    sessions = sessionmaker(engine)
    albums = []

    def enrich(token, title, artist, album):
        albums.append(album)
        if album != "First Album":
            return None

        now = auth.utc_now()
        return ReleaseMetadata(
            release_id=7,
            source_url="https://www.discogs.com/release/7",
            fetched_at=now,
            expires_at=now + timedelta(hours=5),
            album=album,
            genres=["Rock"],
            styles=[],
            year=1991,
        )

    monkeypatch.setattr(worker, "discogs_release", enrich)
    assert run_once(sessions, media_root)
    assert correct(client, upload_id, "New song", album="Wrong").status_code == 200
    assert correct(client, upload_id, "New song").status_code == 409
    assert run_once(sessions, media_root)
    waiting = upload_status(client, upload_id)
    assert waiting["status"] == "needs_subtitles"
    assert waiting["enrichment"] is None

    response = correct(client, upload_id, "New song", album="First Album")
    assert response.json()["status"] == "queued"
    assert run_once(sessions, media_root)
    found = upload_status(client, upload_id)
    assert found["status"] == "needs_subtitles"
    assert found["enrichment"]["releaseId"] == 7
    assert albums == [None, "Wrong", "First Album"]

    monkeypatch.setattr(
        "audio_practice.cover.archive_cover",
        lambda artist, album: b"art" if album == "First Album" else None,
    )
    with sessions.begin() as session:
        song = session.get(Song, session.get(Job, upload_id).song_id)
        song.album = None
    assert client.get(f"/uploads/{upload_id}/cover").content == b"art"

    response = correct(client, upload_id, "Another song", album="Other")
    assert response.json()["enrichment"] is None


def test_subtitle_draft_stays_private_until_the_owner_submits_srt(
    catalog, auth_config, monkeypatch
):
    from audio_practice import worker

    client, engine, media_root, _ = catalog
    sign_in(client)
    upload_id = upload(client).json()["uploadId"]
    sessions = sessionmaker(engine)
    worker.run_once(sessions, media_root)
    assert correct(client, upload_id, "Private subtitle draft").status_code == 200
    worker.run_once(sessions, media_root)
    assert upload_status(client, upload_id)["subtitleDraftStatus"] == "unavailable"

    monkeypatch.setenv("TINYASR_COMMAND", "tinyasr")
    monkeypatch.setenv("TINYASR_MODEL", "model.tzf.gz")
    monkeypatch.setenv("TINYASR_VAD", "vad.onnx.gz")
    draft = "1\n00:00:00,200 --> 00:00:02,000\nThe morning train is waiting.\n"

    def transcribe(path, duration_ms):
        assert path.is_file()
        assert duration_ms >= 2000
        return draft

    monkeypatch.setattr(worker, "generate_subtitle_draft", transcribe)
    draft_path = f"/uploads/{upload_id}/subtitle-draft"
    assert upload_status(client, upload_id)["subtitleDraftStatus"] == "available"
    with TestClient(client.app, base_url="https://testserver") as other:
        sign_in(other, "other")
        assert other.post(draft_path, headers=ORIGIN).status_code == 404
        assert other.get(draft_path).status_code == 404

    response = client.post(draft_path, headers=ORIGIN)
    assert response.status_code == 202
    assert response.json()["subtitleDraftStatus"] == "requested"
    assert client.get(draft_path).status_code == 404
    assert worker.run_once(sessions, media_root)
    assert upload_status(client, upload_id)["subtitleDraftStatus"] == "ready"

    download = client.get(draft_path)
    assert download.text == draft
    assert (
        download.headers["content-disposition"]
        == 'attachment; filename="subtitle-draft.srt"'
    )
    assert download.headers["cache-control"] == "no-store"

    with sessions() as session:
        song_id = session.get(Job, upload_id).song_id
    assert client.get(f"/songs/{song_id}").status_code == 404

    assert subtitles(client, upload_id, draft).status_code == 200
    assert worker.run_once(sessions, media_root)
    assert client.get(f"/songs/{song_id}").status_code == 200
    assert client.get(draft_path).status_code == 404
