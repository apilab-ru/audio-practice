import subprocess
from pathlib import Path
from typing import Any

MODEL_FILE = "model.onnx"
VOICE_FILE = "af_heart.bin"
STYLE_SIZE = 256
SAMPLE_RATE = 24_000
SAMPLES_PER_DURATION = 600
FRAME = SAMPLE_RATE // 200
SPEED = 0.9
PEAK = 0.89
QUIET_DB = -45
# The model says a single word badly. It says a sentence, and the clip keeps its last word.
CARRIER = "ðə wˈɜɹd ɪz: "
# The numbers that Kokoro gives to the sounds of American English.
# fmt: off
SYMBOLS = {
    ";": 1, ":": 2, ",": 3, ".": 4, "!": 5, "?": 6, "—": 9, "…": 10, " ": 16,
    "A": 24, "I": 25, "O": 31, "T": 36, "W": 39, "Y": 41, "ᵊ": 42, "a": 43,
    "b": 44, "d": 46, "e": 47, "f": 48, "h": 50, "i": 51, "j": 52, "k": 53,
    "l": 54, "m": 55, "n": 56, "o": 57, "p": 58, "s": 61, "t": 62, "u": 63,
    "v": 64, "w": 65, "x": 66, "z": 68, "ɑ": 69, "ɐ": 70, "æ": 72, "ɔ": 76,
    "ð": 81, "ʤ": 82, "ə": 83, "ɛ": 86, "ɜ": 87, "ɡ": 92, "ɪ": 102, "ŋ": 112,
    "θ": 119, "ɹ": 123, "ɾ": 125, "ʃ": 131, "ʧ": 133, "ʊ": 135, "ʌ": 138,
    "ʒ": 147, "ʔ": 148, "ˈ": 156, "ˌ": 157, "ː": 158, "ᵻ": 177,
}
# fmt: on


class SilentWord(ValueError):
    pass


def encode_mp3(samples: Any) -> bytes:
    """Encode mono samples between -1 and 1."""
    return subprocess.run(
        ["ffmpeg", "-v", "error", "-f", "f32le", "-ar", str(SAMPLE_RATE), "-ac", "1"]
        + ["-i", "pipe:0", "-c:a", "libmp3lame", "-b:a", "48k", "-id3v2_version", "0"]
        + ["-write_xing", "0", "-f", "mp3", "pipe:1"],
        input=samples.astype("<f4").tobytes(),
        capture_output=True,
        check=True,
        timeout=20,
    ).stdout


def cut_word(audio: Any, start: int) -> Any:
    """Cut the last word at the quietest point of the pause before it."""
    import numpy as np

    count = len(audio) // FRAME
    frames = audio[: count * FRAME].reshape(count, FRAME)
    power = np.sqrt((frames**2).mean(axis=1) + 1e-12)
    level = 20 * np.log10(power / power.max())
    center = start // FRAME
    first = min(max(0, center - 50), count - 1)
    cut = first + int(np.argmin(level[first : center + 20]))
    loud = np.flatnonzero(level[cut:] > QUIET_DB) + cut
    if not loud.size:
        raise SilentWord("The voice did not say the word.")

    clip = audio[max(cut, loud[0] - 8) * FRAME : (loud[-1] + 16) * FRAME].copy()
    fade_in, fade_out = FRAME, 4 * FRAME
    clip[:fade_in] *= np.linspace(0, 1, fade_in)
    clip[-fade_out:] *= np.linspace(1, 0, fade_out)
    return clip * (PEAK / np.abs(clip).max())


class Voice:
    """Say single words with the Kokoro model."""

    def __init__(self, directory: Path):
        import numpy as np
        import onnxruntime

        options = onnxruntime.SessionOptions()
        # Leave processor time for the API on a small server.
        options.intra_op_num_threads = 2
        self.model = onnxruntime.InferenceSession(
            str(directory / MODEL_FILE), options, providers=["CPUExecutionProvider"]
        )
        styles = np.fromfile(directory / VOICE_FILE, dtype="<f4")
        self.styles = styles.reshape(-1, STYLE_SIZE)

    def say(self, phonemes: str) -> bytes:
        """Return an MP3 clip of one word."""
        import numpy as np

        word = [SYMBOLS[symbol] for symbol in phonemes if symbol in SYMBOLS]
        if not word:
            raise SilentWord("The word has no known sounds.")

        carrier = [SYMBOLS[symbol] for symbol in CARRIER]
        symbols = [*carrier, *word, SYMBOLS["."]]
        if len(symbols) > len(self.styles):
            raise SilentWord("The word is too long.")

        audio, durations = self.model.run(
            ["waveform", "durations"],
            {
                "input_ids": np.array([[0, *symbols, 0]], dtype=np.int64),
                "style": self.styles[len(symbols) - 1][None],
                "speed": np.array([SPEED], dtype=np.float32),
            },
        )
        start = int(durations[0][: 1 + len(carrier)].sum()) * SAMPLES_PER_DURATION
        return encode_mp3(cut_word(audio[0], start))
