import os
from pathlib import Path

DEFAULT_DATABASE_URL = "postgresql+psycopg:///audio_practice"


def database_url() -> str:
    return os.environ.get("DATABASE_URL", DEFAULT_DATABASE_URL)


def voice_directory() -> Path:
    return Path(os.environ.get("VOICE_MODEL_DIRECTORY", "./tmp/voice-model")).resolve()


def media_directory() -> Path:
    return Path(os.environ.get("MEDIA_DIRECTORY", "./tmp/media")).resolve()
