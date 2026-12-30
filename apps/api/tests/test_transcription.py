import pytest
from audio_practice.subtitles import SubtitleError, parse_srt
from audio_practice.transcription import Transcription, transcription_srt


def test_transcription_groups_timed_text_and_clamps_to_the_recording():
    result = Transcription.model_validate(
        {
            "pieces": [
                {
                    "words": [
                        {"text": "Let's", "start": 0.16, "end": 0.5},
                        {"text": "go.", "start": 0.6, "end": 0.95},
                    ]
                },
                {
                    "words": [
                        {"text": "Next", "start": 1.3, "end": 1.7},
                        {"text": ".", "start": 1.7, "end": 2.2, "join": True},
                    ]
                },
            ],
        }
    )

    cues = parse_srt(transcription_srt(result, 2000).encode(), 2000)
    assert [(cue.start_ms, cue.end_ms, cue.text) for cue in cues] == [
        (160, 950, "Let's go."),
        (1300, 2000, "Next."),
    ]


def test_empty_transcription_reports_an_error():
    with pytest.raises(SubtitleError, match="could not recognize words"):
        transcription_srt(Transcription(pieces=[]), 2000)


def test_empty_original_mix_retries_on_a_temporary_voice_copy(tmp_path, monkeypatch):
    from audio_practice import transcription

    original = tmp_path / "recording.m4a"
    original.write_bytes(b"original")
    config = transcription.TinyAsr("tinyasr", "model", "vad")
    monkeypatch.setattr(transcription, "tinyasr_config", lambda: config)
    attempted = []

    def transcribe(runtime, path, deadline):
        attempted.append(path)
        assert runtime == config
        if path == original:
            return Transcription(pieces=[])
        assert path.read_bytes() == b"filtered"
        return Transcription.model_validate(
            {
                "pieces": [
                    {"words": [{"text": "Practice.", "start": 0.2, "end": 0.8}]}
                ],
            }
        )

    def prepare_voice_audio(source, destination, deadline):
        assert source == original
        destination.write_bytes(b"filtered")

    monkeypatch.setattr(transcription, "transcribe", transcribe)
    monkeypatch.setattr(transcription, "prepare_voice_audio", prepare_voice_audio)
    draft = transcription.generate_subtitle_draft(original, 2000)
    assert parse_srt(draft.encode(), 2000)[0].start_ms == 200
    assert original.read_bytes() == b"original"
    assert len(attempted) == 2
    assert not attempted[-1].exists()
