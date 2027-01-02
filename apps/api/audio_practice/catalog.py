from os import fstat
from pathlib import Path
from typing import Annotated, BinaryIO, Iterator, Optional
from urllib.parse import quote

from fastapi import APIRouter, HTTPException, Response
from fastapi import Path as PathParameter
from fastapi.responses import StreamingResponse
from sqlalchemy import Select, or_, select
from sqlalchemy.orm import Session, sessionmaker
from starlette.background import BackgroundTask

from .auth import utc_now
from .cover import saved_cover
from .contracts import (
    CatalogError,
    GenreLabel,
    ReleaseMetadata,
    SongDetail,
    SongMedia,
    SongSummary,
    SubtitleCue,
)
from .models import Genre, Song, Subtitles, UserUpload
from .word_clips import CLIP_ID_PATTERN, clip_path, song_word_clips

NOT_FOUND = {404: {"model": CatalogError}}


def published_songs() -> Select:
    return select(Song).where(
        Song.published_at.is_not(None), Song.withdrawn_at.is_(None)
    )


def genre_labels(session: Session, songs: list[Song]) -> dict[str, GenreLabel]:
    keys = {key for song in songs for key in song.genres_keys}
    return {
        genre.key: GenreLabel(key=genre.key, label=genre.label)
        for genre in session.scalars(select(Genre).where(Genre.key.in_(keys)))
    }


def current_enrichment(song: Song) -> Optional[ReleaseMetadata]:
    if not song.release_metadata:
        return None

    enrichment = ReleaseMetadata.model_validate(song.release_metadata)
    return enrichment if enrichment.expires_at > utc_now() else None


def cover_albums(song: Song) -> list[Optional[str]]:
    enrichment = current_enrichment(song)
    # A single usually has the title of its song.
    return [song.album, enrichment.album if enrichment else None, song.title]


def uploaded_ids(session: Session, songs: list[Song]) -> set[str]:
    ids = [song.id for song in songs]
    return set(
        session.scalars(
            select(UserUpload.song_id).where(UserUpload.song_id.in_(ids))
        )
    )


def cover_address(song: Song, uploaded: bool) -> Optional[str]:
    if song.cover_url:
        return song.cover_url

    # A prepared song has no art, so there is nothing to search for.
    return f"/songs/{quote(song.id, safe='')}/cover/" if uploaded else None


def summarize(
    song: Song, labels: dict[str, GenreLabel], uploaded: bool
) -> SongSummary:
    return SongSummary(
        song_id=song.id,
        title=song.title,
        artist=song.artist,
        album=song.album,
        genres=[labels[key] for key in song.genres_keys if key in labels],
        duration_ms=song.duration_ms,
        cover_url=cover_address(song, uploaded),
        enrichment=current_enrichment(song),
    )


def media_path(root: Path, key: str) -> Optional[Path]:
    path = (root / key).resolve()
    if path != root and root in path.parents and path.is_file():
        return path

    return None


def file_chunks(file: BinaryIO) -> Iterator[bytes]:
    while chunk := file.read(64 * 1024):
        yield chunk


def catalog_router(sessions: sessionmaker, media_root: Path) -> APIRouter:
    router = APIRouter()

    @router.get("/songs", operation_id="listSongs")
    def list_songs(
        response: Response,
        q: Optional[str] = None,
        album: Optional[str] = None,
        genre: Optional[str] = None,
    ) -> list[SongSummary]:
        response.headers["Cache-Control"] = "no-store"
        query = published_songs()
        if q and q.strip():
            term = q.strip()
            query = query.where(
                or_(
                    Song.title.icontains(term, autoescape=True),
                    Song.artist.icontains(term, autoescape=True),
                )
            )
        if album:
            query = query.where(Song.album == album)
        if genre:
            query = query.where(Song.genres_keys.contains([genre]))

        with sessions() as session:
            songs = list(session.scalars(query.order_by(Song.title, Song.id)))
            labels = genre_labels(session, songs)
            uploaded = uploaded_ids(session, songs)
            return [summarize(song, labels, song.id in uploaded) for song in songs]

    @router.get("/songs/{songId}", operation_id="getSong", responses=NOT_FOUND)
    def get_song(songId: str, response: Response) -> SongDetail:
        response.headers["Cache-Control"] = "no-store"
        with sessions() as session:
            song = session.scalar(published_songs().where(Song.id == songId))
            if song is None:
                raise HTTPException(404, "Song unavailable")

            subtitles = session.scalar(
                select(Subtitles).where(Subtitles.song_id == song.id)
            )
            if subtitles is None:
                raise HTTPException(404, "Song unavailable")

            summary = summarize(
                song,
                genre_labels(session, [song]),
                song.id in uploaded_ids(session, [song]),
            )
            return SongDetail(
                **summary.model_dump(),
                media=SongMedia(
                    kind=song.media_kind,
                    content_type=song.media_content_type,
                    url=f"/songs/{quote(song.id, safe='')}/media/",
                ),
                cues=[SubtitleCue.model_validate(cue) for cue in subtitles.text],
                word_clips=song_word_clips(subtitles),
            )

    @router.get(
        "/songs/{songId}/cover/",
        operation_id="getSongCover",
        response_class=Response,
        responses={200: {"content": {"image/jpeg": {}}}, **NOT_FOUND},
    )
    def song_cover(songId: str) -> Response:
        with sessions() as session:
            song = session.scalar(published_songs().where(Song.id == songId))
            if song is None or not cover_address(
                song, song.id in uploaded_ids(session, [song])
            ):
                raise HTTPException(404, "Cover unavailable")

            media_key, artist = song.media_key, song.artist
            albums = cover_albums(song)

        media = media_path(media_root, media_key)
        image = saved_cover(media_root, songId, media, artist, albums)
        if not image:
            raise HTTPException(404, "Cover unavailable")

        return Response(
            image,
            media_type="image/jpeg",
            headers={
                "Cache-Control": "private, max-age=3600",
                "X-Content-Type-Options": "nosniff",
            },
        )

    @router.get(
        "/songs/{songId}/media/",
        operation_id="getSongMedia",
        response_class=StreamingResponse,
        responses={
            200: {
                "content": {
                    "audio/*": {"schema": {"type": "string", "format": "binary"}}
                }
            },
            **NOT_FOUND,
        },
    )
    def song_media(songId: str) -> StreamingResponse:
        with sessions() as session:
            song = session.scalar(published_songs().where(Song.id == songId))
            if song is None:
                raise HTTPException(404, "Recording unavailable")

            path = media_path(media_root, song.media_key)
            if path is None:
                raise HTTPException(404, "Recording unavailable")

            try:
                file = path.open("rb")
            except FileNotFoundError as error:
                raise HTTPException(404, "Recording unavailable") from error

            return StreamingResponse(
                file_chunks(file),
                media_type=song.media_content_type,
                headers={
                    "Cache-Control": "no-store",
                    "Content-Length": str(fstat(file.fileno()).st_size),
                    "X-Content-Type-Options": "nosniff",
                },
                background=BackgroundTask(file.close),
            )

    @router.get(
        "/word-clips/{clipId}/",
        operation_id="getWordClip",
        response_class=Response,
        responses={200: {"content": {"audio/mpeg": {}}}, **NOT_FOUND},
    )
    def word_clip(
        clipId: Annotated[str, PathParameter(pattern=CLIP_ID_PATTERN)],
    ) -> Response:
        try:
            clip = clip_path(media_root, clipId).read_bytes()
        except FileNotFoundError as error:
            raise HTTPException(404, "Word clip unavailable") from error

        # A new pronunciation or voice has a new ID, so a clip never changes.
        return Response(
            clip,
            media_type="audio/mpeg",
            headers={
                "Cache-Control": "public, max-age=31536000, immutable",
                "X-Content-Type-Options": "nosniff",
            },
        )

    return router
