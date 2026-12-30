import logging
import os
import subprocess
from dataclasses import dataclass
from pathlib import Path
from tempfile import TemporaryDirectory
from time import monotonic
from typing import Optional

from pydantic import BaseModel, Field, ValidationError

from .subtitles import SRT_MAX_BYTES, SubtitleError, srt_timestamp

LOGGER = logging.getLogger(__name__)
MAX_TRANSCRIPTION_MS = 20 * 60 * 1000
MAX_WORDS_PER_CUE = 12
MAX_CUE_MS = 6000
DRAFT_TIMEOUT_SECONDS = 90
VOICE_FILTER = (
    "aformat=channel_layouts=mono,highpass=f=260,lowpass=f=4000,"
    "speechnorm=e=6.25:r=0.0004:l=1"
)


class NoRecognizedWords(SubtitleError):
    pass


class RecognizedWord(BaseModel):
    text: str
    start: float = Field(ge=0, allow_inf_nan=False)
    end: float = Field(ge=0, allow_inf_nan=False)
    join: bool = False


class RecognizedPiece(BaseModel):
    words: list[RecognizedWord]


class Transcription(BaseModel):
    pieces: list[RecognizedPiece]


@dataclass(frozen=True)
class TinyAsr:
    command: str
    model: str
    vad: str


def tinyasr_config() -> Optional[TinyAsr]:
    command = os.environ.get("TINYASR_COMMAND", "")
    model = os.environ.get("TINYASR_MODEL", "")
    vad = os.environ.get("TINYASR_VAD", "")
    if command and model and vad:
        return TinyAsr(command, model, vad)

    return None


def transcription_srt(result: Transcription, duration_ms: int) -> str:
    blocks = []
    previous_end = 0
    for piece in result.pieces:
        words = []
        start = end = 0

        def finish() -> None:
            blocks.append(
                f"{len(blocks) + 1}\n{srt_timestamp(start)} --> {srt_timestamp(end)}\n"
                + "".join(words)
            )

        for word in piece.words:
            text = " ".join(word.text.replace("\x00", "").split())
            word_start = max(previous_end, min(duration_ms, round(word.start * 1000)))
            word_end = min(duration_ms, round(word.end * 1000))
            if not text or word_end <= word_start:
                continue

            if words and (
                len(words) >= MAX_WORDS_PER_CUE or word_end - start > MAX_CUE_MS
            ):
                finish()
                words = []

            if not words:
                start = word_start

            space = " " if words and not word.join else ""
            words.append(space + text)
            end = previous_end = word_end

        if words:
            finish()

    if not blocks:
        raise NoRecognizedWords(
            "TinyASR could not recognize words in this recording. You can upload a timed SRT file."
        )

    output = "\n\n".join(blocks) + "\n"
    if len(output.encode()) > SRT_MAX_BYTES:
        raise SubtitleError("The subtitle draft exceeded the SRT size limit.")

    return output


def transcribe(config: TinyAsr, path: Path, deadline: float) -> Transcription:
    result = subprocess.run(
        [
            config.command,
            "transcribe",
            str(path),
            "--model",
            config.model,
            "--vad",
            config.vad,
            "--offline",
            "--language",
            "en",
            "--json",
        ],
        capture_output=True,
        check=True,
        timeout=max(0, deadline - monotonic()),
    )
    return Transcription.model_validate_json(result.stdout)


def prepare_voice_audio(source: Path, destination: Path, deadline: float) -> None:
    subprocess.run(
        [
            "ffmpeg",
            "-nostdin",
            "-v",
            "error",
            "-protocol_whitelist",
            "file",
            "-i",
            str(source),
            "-map",
            "0:a:0",
            "-af",
            VOICE_FILTER,
            "-ac",
            "1",
            "-ar",
            "16000",
            str(destination),
        ],
        capture_output=True,
        check=True,
        timeout=max(0, deadline - monotonic()),
    )


def generate_subtitle_draft(path: Path, duration_ms: int) -> str:
    config = tinyasr_config()
    if config is None:
        raise SubtitleError("TinyASR is unavailable.")

    deadline = monotonic() + DRAFT_TIMEOUT_SECONDS
    try:
        transcript = transcribe(config, path, deadline)
        try:
            return transcription_srt(transcript, duration_ms)
        except NoRecognizedWords:
            with TemporaryDirectory(prefix="audio-practice-draft-") as directory:
                voice_path = Path(directory) / "voice.wav"
                prepare_voice_audio(path, voice_path, deadline)
                return transcription_srt(
                    transcribe(config, voice_path, deadline), duration_ms
                )
    except (OSError, subprocess.SubprocessError, ValidationError) as error:
        LOGGER.warning("TinyASR transcription failed (%s).", type(error).__name__)
        raise SubtitleError("TinyASR could not complete the subtitle draft.") from error
