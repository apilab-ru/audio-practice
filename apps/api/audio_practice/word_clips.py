import logging
from hashlib import sha256
from importlib.util import find_spec
from pathlib import Path
from tempfile import NamedTemporaryFile
from time import monotonic
from typing import Any, Optional

from sqlalchemy import or_, select, update
from sqlalchemy.orm import sessionmaker

from .models import Song, Subtitles
from .pronunciation import G2P, load_g2p, pronounce_words
from .voice import MODEL_FILE, VOICE_FILE, SilentWord, Voice

LOGGER = logging.getLogger(__name__)
# Change this when the voice or the sound changes. The worker then makes new clips.
RECIPE = "kokoro-af_heart-1"
CLIP_ID_PATTERN = "^[0-9a-f]{32}$"
RETRY_SECONDS = 300

CueClips = dict[str, list[Optional[str]]]
# The song ID, its cues, and the sounds of the words in each cue.
SongWords = tuple[str, list[dict[str, Any]], dict[str, list[str]]]


def clip_id(phonemes: str) -> str:
    """Name a clip by its sound, so all songs share it."""
    return sha256(f"{RECIPE}:{phonemes}".encode()).hexdigest()[:32]


def clip_path(media_root: Path, clip: str) -> Path:
    return media_root / "words" / f"{clip}.mp3"


def song_word_clips(subtitles: Subtitles) -> CueClips:
    return subtitles.word_clips["cues"] if subtitles.word_clips else {}


def save_clip(path: Path, data: bytes) -> None:
    """Write the whole clip before it gets its name, so the API never reads a part."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=path.parent, delete=False) as file:
        temp_path = Path(file.name)
        try:
            file.write(data)
            file.close()
            temp_path.replace(path)
        finally:
            temp_path.unlink(missing_ok=True)


def missing_voice_parts(directory: Path) -> list[str]:
    """List the packages and model files that word clips need and that are not there."""
    packages = ("misaki", "onnxruntime", "spacy", "en_core_web_sm")
    files = (directory / MODEL_FILE, directory / VOICE_FILE)
    return [name for name in packages if not find_spec(name)] + [
        str(path) for path in files if not path.is_file()
    ]


class WordClips:
    """Make the missing clips of published songs, one at a time."""

    def __init__(self, sessions: sessionmaker, media_root: Path, voice_root: Path):
        self.sessions = sessions
        self.media_root = media_root
        self.voice_root = voice_root
        missing = missing_voice_parts(voice_root)
        self.installed = not missing
        self.g2p: Optional[G2P] = None
        self.voice: Optional[Voice] = None
        self.silent: set[str] = set()
        self.song: Optional[SongWords] = None
        self.retry_at = 0.0
        if not self.installed:
            LOGGER.warning(
                "Songs get no word clips. Missing: %s. See docs/DEVELOPMENT.md.",
                ", ".join(missing),
            )

    def run_once(self) -> bool:
        """Do one step. Return whether there can be more work."""
        if not self.installed or monotonic() < self.retry_at:
            return False

        try:
            if self.song is None and not self.open_song():
                self.release_models()
                return False

            self.continue_song()
            return True
        except Exception:
            LOGGER.exception("Could not make word clips")
            self.song = None
            self.release_models()
            self.retry_at = monotonic() + RETRY_SECONDS
            return False

    def open_song(self) -> bool:
        """Find a song without clips and read the pronunciation of its words."""
        with self.sessions() as session:
            subtitles = session.scalar(
                select(Subtitles)
                .join(Song, Song.id == Subtitles.song_id)
                .where(
                    Song.published_at.is_not(None),
                    Song.withdrawn_at.is_(None),
                    or_(
                        Subtitles.word_clips.is_(None),
                        Subtitles.word_clips["recipe"].astext != RECIPE,
                    ),
                )
                .order_by(Song.published_at.desc(), Song.id)
                .limit(1)
            )
            if subtitles is None:
                return False

            song_id, cues = subtitles.song_id, subtitles.text

        self.g2p = self.g2p or load_g2p()
        words = {cue["id"]: pronounce_words(self.g2p, cue["text"]) for cue in cues}
        self.song = (song_id, cues, words)
        return True

    def continue_song(self) -> None:
        """Make the next missing clip, or link the clips when all of them exist."""
        song_id, cues, words = self.song
        sounds = dict.fromkeys(sound for line in words.values() for sound in line)
        for phonemes in sounds:
            path = clip_path(self.media_root, clip_id(phonemes))
            if not phonemes or phonemes in self.silent or path.is_file():
                continue

            self.voice = self.voice or Voice(self.voice_root)
            try:
                save_clip(path, self.voice.say(phonemes))
            except SilentWord:
                LOGGER.warning("The voice cannot say /%s/", phonemes)
                self.silent.add(phonemes)
            return

        clips: CueClips = {
            cue: [
                clip_id(sound) if sound and sound not in self.silent else None
                for sound in line
            ]
            for cue, line in words.items()
        }
        with self.sessions.begin() as session:
            # Skip the result if the subtitles changed in the meantime.
            session.execute(
                update(Subtitles)
                .where(Subtitles.song_id == song_id, Subtitles.text == cues)
                .values(word_clips={"recipe": RECIPE, "cues": clips})
            )
        self.song = None

    def release_models(self) -> None:
        """Free the memory of the models while there is nothing to say."""
        self.g2p = None
        self.voice = None
