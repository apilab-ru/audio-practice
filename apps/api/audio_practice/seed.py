import argparse
from datetime import datetime, timezone
from pathlib import Path
from shutil import copyfileobj
from tempfile import NamedTemporaryFile
from typing import Optional
from uuid import uuid4

from pydantic import Field
from sqlalchemy import create_engine, select, update
from sqlalchemy.dialects.postgresql import insert

from .catalog import media_path
from .config import database_url, media_directory
from .contracts import CatalogModel, GenreLabel, SubtitleCue, validate_cues
from .models import Genre, Song, Subtitles

DEMO_MANIFEST = Path(__file__).resolve().parents[1] / "demo" / "catalog.json"


class SeedSong(CatalogModel):
    song_id: str = Field(pattern=r"^[a-zA-Z0-9_-]+$")
    title: str = Field(min_length=1)
    artist: str = Field(min_length=1)
    album: Optional[str] = None
    genre_keys: list[str]
    cover_url: Optional[str] = None
    version_label: Optional[str] = None
    duration_ms: int = Field(gt=0)
    file: str
    content_type: str = Field(pattern=r"^audio/[a-zA-Z0-9.+-]+$")
    sharing_confirmed: bool
    cues: list[SubtitleCue]


class SeedManifest(CatalogModel):
    genres: list[GenreLabel]
    songs: list[SeedSong]


def copy_media(source: Path, destination: Path) -> None:
    with NamedTemporaryFile(dir=destination.parent, delete=False) as file:
        temp_path = Path(file.name)
        try:
            with source.open("rb") as recording:
                copyfileobj(recording, file)
            file.close()
            temp_path.replace(destination)
        finally:
            temp_path.unlink(missing_ok=True)


def seed_catalog(
    manifest_path: Path, db_url: str, media_root: Path, replace: bool = False
) -> None:
    """Add the songs of a manifest. Replace also renews the recordings of existing songs."""
    manifest_path = manifest_path.resolve()
    manifest = SeedManifest.model_validate_json(
        manifest_path.read_text(encoding="utf-8")
    )
    media_root.mkdir(parents=True, exist_ok=True)
    engine = create_engine(db_url)
    old_recordings = []

    try:
        with engine.begin() as connection:
            for genre in manifest.genres:
                connection.execute(
                    insert(Genre)
                    .values(id=str(uuid4()), key=genre.key, label=genre.label)
                    .on_conflict_do_nothing(index_elements=[Genre.key])
                )

            known_genres = set(connection.scalars(select(Genre.key)))
            prepared = []
            for song in manifest.songs:
                validate_cues(song.cues, song.duration_ms)
                if not song.sharing_confirmed:
                    raise ValueError(f"Confirm permission to distribute {song.song_id}")
                if set(song.genre_keys) - known_genres:
                    raise ValueError(f"Unknown genre key for {song.song_id}")

                source = media_path(manifest_path.parent, song.file)
                if source is None or source.stat().st_size == 0:
                    raise ValueError(f"Missing recording for {song.song_id}")

                prepared.append((song, source))

            now = datetime.now(timezone.utc)
            for song, source in prepared:
                media_key = f"{uuid4()}{source.suffix}"
                created = connection.scalar(
                    insert(Song)
                    .values(
                        id=song.song_id,
                        title=song.title,
                        artist=song.artist,
                        album=song.album,
                        genres_keys=list(dict.fromkeys(song.genre_keys)),
                        cover_url=song.cover_url,
                        version_label=song.version_label,
                        duration_ms=song.duration_ms,
                        media_key=media_key,
                        media_kind="audio",
                        media_content_type=song.content_type,
                        published_at=now,
                        sharing_confirmed_at=now,
                    )
                    .on_conflict_do_nothing(index_elements=[Song.id])
                    .returning(Song.id)
                )
                if created is None:
                    if not replace:
                        continue

                    old_key = connection.scalar(
                        select(Song.media_key).where(Song.id == song.song_id)
                    )
                    old_recordings.append(media_root / old_key)
                    connection.execute(
                        update(Song)
                        .where(Song.id == song.song_id)
                        .values(
                            media_key=media_key,
                            media_content_type=song.content_type,
                            duration_ms=song.duration_ms,
                        )
                    )

                copy_media(source, media_root / media_key)
                text = [cue.model_dump(by_alias=True) for cue in song.cues]
                connection.execute(
                    insert(Subtitles)
                    .values(id=str(uuid4()), song_id=song.song_id, text=text)
                    .on_conflict_do_update(
                        index_elements=[Subtitles.song_id],
                        set_={"text": text, "word_clips": None},
                    )
                )

        for recording in old_recordings:
            recording.unlink(missing_ok=True)
    finally:
        engine.dispose()


def main() -> None:
    parser = argparse.ArgumentParser(description="Seed permitted catalog lessons.")
    parser.add_argument("--manifest", type=Path, default=DEMO_MANIFEST)
    parser.add_argument(
        "--replace",
        action="store_true",
        help="Also replace the recordings and subtitles of existing songs.",
    )
    args = parser.parse_args()
    seed_catalog(args.manifest, database_url(), media_directory(), args.replace)


if __name__ == "__main__":
    main()
