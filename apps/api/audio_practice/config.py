import os
from pathlib import Path

DEFAULT_DATABASE_URL = "postgresql+psycopg:///audio_practice"


def database_url() -> str:
    return os.environ.get("DATABASE_URL", DEFAULT_DATABASE_URL)


def media_directory() -> Path:
    return Path(os.environ.get("MEDIA_DIRECTORY", "./tmp/media")).resolve()
