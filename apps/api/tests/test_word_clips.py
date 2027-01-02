import pytest
from audio_practice import word_clips
from audio_practice.contracts import SubtitleCue
from audio_practice.models import Song, Subtitles
from audio_practice.uploads import store_subtitles
from audio_practice.voice import SilentWord
from audio_practice.word_clips import WordClips, clip_id
from sqlalchemy import select, update
from sqlalchemy.orm import sessionmaker


@pytest.fixture
def spoken(monkeypatch):
    """Replace the models. Each word sounds like its lowercase text."""
    words = []

    class FakeVoice:
        def __init__(self, directory):
            pass

        def say(self, phonemes):
            words.append(phonemes)
            if phonemes == "hush":
                raise SilentWord("Silent")
            return f"clip of {phonemes}".encode()

    monkeypatch.setattr(word_clips, "missing_voice_parts", lambda directory: [])
    monkeypatch.setattr(word_clips, "load_g2p", lambda: None)
    monkeypatch.setattr(
        word_clips,
        "pronounce_words",
        lambda g2p, phrase: [word.strip(".,!?").lower() for word in phrase.split()],
    )
    monkeypatch.setattr(word_clips, "Voice", FakeVoice)
    return words


def set_phrases(sessions, phrases):
    """Give each song one phrase and hide the other songs."""
    with sessions.begin() as session:
        ids = list(session.scalars(select(Song.id).order_by(Song.id)))
        hidden = Song.id.not_in(ids[: len(phrases)])
        session.execute(update(Song).where(hidden).values(published_at=None))
        for song_id, phrase in zip(ids, phrases):
            cue = SubtitleCue(id="1", start_ms=0, end_ms=1000, text=phrase)
            store_subtitles(session, song_id, [cue])
    return ids[: len(phrases)]


def finish(worker):
    while worker.run_once():
        pass


def test_songs_share_one_clip_for_each_pronunciation(catalog, spoken, tmp_path):
    client, engine, media_root, _ = catalog
    sessions = sessionmaker(engine)
    first, second = set_phrases(sessions, ["Morning train, morning!", "The train"])
    assert client.get(f"/songs/{first}").json()["wordClips"] == {}

    finish(WordClips(sessions, media_root, tmp_path))

    assert sorted(spoken) == ["morning", "the", "train"]
    morning, train, the = (clip_id(word) for word in ("morning", "train", "the"))
    clips = client.get(f"/songs/{first}").json()["wordClips"]
    assert clips == {"1": [morning, train, morning]}
    assert client.get(f"/songs/{second}").json()["wordClips"] == {"1": [the, train]}

    response = client.get(f"/word-clips/{train}/")
    assert response.content == b"clip of train"
    assert response.headers["content-type"] == "audio/mpeg"
    assert "immutable" in response.headers["cache-control"]
    assert client.get(f"/word-clips/{clip_id('unknown')}/").status_code == 404
    assert client.get("/word-clips/..%2Fsecret/").status_code in {404, 422}


def test_new_subtitles_get_only_the_missing_clips(catalog, spoken, tmp_path):
    client, engine, media_root, _ = catalog
    sessions = sessionmaker(engine)
    (song,) = set_phrases(sessions, ["Morning train"])
    finish(WordClips(sessions, media_root, tmp_path))

    set_phrases(sessions, ["Evening train"])
    assert client.get(f"/songs/{song}").json()["wordClips"] == {}
    finish(WordClips(sessions, media_root, tmp_path))

    assert spoken == ["morning", "train", "evening"]
    assert client.get(f"/songs/{song}").json()["wordClips"] == {
        "1": [clip_id("evening"), clip_id("train")]
    }


def test_ignores_clips_for_subtitles_that_changed_meanwhile(catalog, spoken, tmp_path):
    client, engine, media_root, _ = catalog
    sessions = sessionmaker(engine)
    (song,) = set_phrases(sessions, ["Morning"])
    worker = WordClips(sessions, media_root, tmp_path)
    assert worker.run_once()
    assert spoken == ["morning"]

    set_phrases(sessions, ["Evening train"])
    assert worker.run_once()
    assert client.get(f"/songs/{song}").json()["wordClips"] == {}

    finish(worker)
    assert len(client.get(f"/songs/{song}").json()["wordClips"]["1"]) == 2


def test_a_word_that_cannot_be_said_has_no_clip(catalog, spoken, tmp_path):
    client, engine, media_root, _ = catalog
    sessions = sessionmaker(engine)
    (song,) = set_phrases(sessions, ["Hush now"])

    finish(WordClips(sessions, media_root, tmp_path))

    clips = client.get(f"/songs/{song}").json()["wordClips"]
    assert clips == {"1": [None, clip_id("now")]}


def test_a_broken_voice_pauses_the_clips_and_links_nothing(
    catalog, spoken, tmp_path, monkeypatch
):
    _, engine, media_root, _ = catalog
    sessions = sessionmaker(engine)
    set_phrases(sessions, ["Morning"])

    def broken(directory):
        raise OSError("No model")

    monkeypatch.setattr(word_clips, "Voice", broken)
    worker = WordClips(sessions, media_root, tmp_path)
    finish(worker)

    assert not worker.run_once()
    with sessions() as session:
        assert not any(session.scalars(select(Subtitles.word_clips)))


def test_works_without_the_voice_model_and_names_what_is_missing(
    catalog, tmp_path, caplog
):
    _, engine, media_root, _ = catalog
    assert not WordClips(sessionmaker(engine), media_root, tmp_path).run_once()
    assert str(tmp_path / "model.onnx") in caplog.text
