from datetime import datetime
from typing import Any, Optional

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Text,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


class Genre(Base):
    __tablename__ = "genres"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    key: Mapped[str] = mapped_column(Text, unique=True)
    label: Mapped[str] = mapped_column(Text)


class Song(Base):
    __tablename__ = "songs"
    __table_args__ = (
        CheckConstraint("duration_ms > 0", name="songs_positive_duration"),
        CheckConstraint(
            "published_at IS NULL OR (sharing_confirmed_at IS NOT NULL AND duration_ms IS NOT NULL)",
            name="songs_public_sharing_confirmed",
        ),
        Index("songs_genres_keys_gin", "genres_keys", postgresql_using="gin"),
    )

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    title: Mapped[str] = mapped_column(Text)
    artist: Mapped[str] = mapped_column(Text)
    album: Mapped[Optional[str]] = mapped_column(Text)
    genres_keys: Mapped[list[str]] = mapped_column(
        ARRAY(Text), server_default=text("'{}'")
    )
    cover_url: Mapped[Optional[str]] = mapped_column(Text)
    duration_ms: Mapped[Optional[int]] = mapped_column(Integer)
    version_label: Mapped[Optional[str]] = mapped_column(Text)
    release_metadata: Mapped[Optional[dict[str, Any]]] = mapped_column(JSONB)
    media_key: Mapped[str] = mapped_column(Text)
    media_kind: Mapped[str] = mapped_column(Text)
    media_content_type: Mapped[str] = mapped_column(Text)
    published_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    withdrawn_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    sharing_confirmed_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True)
    )


class Subtitles(Base):
    __tablename__ = "subtitles"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    song_id: Mapped[str] = mapped_column(
        ForeignKey("songs.id", ondelete="CASCADE"), unique=True
    )
    text: Mapped[list[dict[str, Any]]] = mapped_column(JSONB)
    # The clip of each word by cue ID. Empty until the worker has made the clips.
    word_clips: Mapped[Optional[dict[str, Any]]] = mapped_column(
        JSONB(none_as_null=True)
    )


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    google_sub: Mapped[str] = mapped_column(Text, unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class LoginSession(Base):
    __tablename__ = "sessions"

    token_digest: Mapped[str] = mapped_column(Text, primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)


class UserUpload(Base):
    __tablename__ = "user_uploaded"

    song_id: Mapped[str] = mapped_column(
        ForeignKey("songs.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    uploaded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class Job(Base):
    __tablename__ = "jobs"
    __table_args__ = (
        Index(
            "jobs_queued_order",
            "available_at",
            "id",
            postgresql_where=text("status = 'queued'"),
        ),
    )

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    kind: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(Text)
    attempt_count: Mapped[int] = mapped_column(Integer, server_default="0")
    available_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    lease_expires_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True)
    )
    last_error: Mapped[Optional[str]] = mapped_column(Text)
    song_id: Mapped[str] = mapped_column(
        ForeignKey("songs.id", ondelete="CASCADE"), unique=True
    )
    claim_token: Mapped[Optional[str]] = mapped_column(Text)
    subtitle_draft: Mapped[Optional[str]] = mapped_column(Text)
    metadata_corrected: Mapped[bool] = mapped_column(
        Boolean, server_default=text("false")
    )
