"""Create the public catalog tables."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0001_catalog"
down_revision = None


def upgrade() -> None:
    op.create_table(
        "genres",
        sa.Column("id", sa.Text(), primary_key=True),
        sa.Column("key", sa.Text(), nullable=False, unique=True),
        sa.Column("label", sa.Text(), nullable=False),
    )
    op.create_table(
        "songs",
        sa.Column("id", sa.Text(), primary_key=True),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("artist", sa.Text(), nullable=False),
        sa.Column("album", sa.Text()),
        sa.Column(
            "genres_keys",
            postgresql.ARRAY(sa.Text()),
            server_default="{}",
            nullable=False,
        ),
        sa.Column("cover_url", sa.Text()),
        sa.Column("duration_ms", sa.Integer(), nullable=False),
        sa.Column("media_key", sa.Text(), nullable=False),
        sa.Column("media_kind", sa.Text(), nullable=False),
        sa.Column("media_content_type", sa.Text(), nullable=False),
        sa.Column("published_at", sa.DateTime(timezone=True)),
        sa.Column("withdrawn_at", sa.DateTime(timezone=True)),
        sa.Column("sharing_confirmed_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint("duration_ms > 0", name="songs_positive_duration"),
        sa.CheckConstraint(
            "published_at IS NULL OR sharing_confirmed_at IS NOT NULL",
            name="songs_public_sharing_confirmed",
        ),
    )
    op.create_index(
        "songs_genres_keys_gin", "songs", ["genres_keys"], postgresql_using="gin"
    )
    op.create_table(
        "subtitles",
        sa.Column("id", sa.Text(), primary_key=True),
        sa.Column(
            "song_id",
            sa.Text(),
            sa.ForeignKey("songs.id", ondelete="CASCADE"),
            nullable=False,
            unique=True,
        ),
        sa.Column("text", postgresql.JSONB(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("subtitles")
    op.drop_index("songs_genres_keys_gin", table_name="songs")
    op.drop_table("songs")
    op.drop_table("genres")
