"""Add upload ownership, sessions, and processing jobs."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0002_uploads"
down_revision = "0001_catalog"

PUBLICATION_CHECK = "songs_public_sharing_confirmed"


def upgrade() -> None:
    op.add_column("songs", sa.Column("version_label", sa.Text()))
    op.add_column("songs", sa.Column("release_metadata", postgresql.JSONB()))
    op.alter_column("songs", "duration_ms", nullable=True)
    op.drop_constraint(PUBLICATION_CHECK, "songs")
    op.create_check_constraint(
        PUBLICATION_CHECK,
        "songs",
        "published_at IS NULL OR (sharing_confirmed_at IS NOT NULL AND duration_ms IS NOT NULL)",
    )
    op.create_table(
        "users",
        sa.Column("id", sa.Text(), primary_key=True),
        sa.Column("google_sub", sa.Text(), nullable=False, unique=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_table(
        "sessions",
        sa.Column("token_digest", sa.Text(), primary_key=True),
        sa.Column(
            "user_id",
            sa.Text(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_sessions_expires_at", "sessions", ["expires_at"])
    op.create_table(
        "user_uploaded",
        sa.Column(
            "song_id",
            sa.Text(),
            sa.ForeignKey("songs.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("user_id", sa.Text(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("uploaded_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_user_uploaded_user_id", "user_uploaded", ["user_id"])
    op.create_table(
        "jobs",
        sa.Column("id", sa.Text(), primary_key=True),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column("attempt_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("available_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("lease_expires_at", sa.DateTime(timezone=True)),
        sa.Column("last_error", sa.Text()),
        sa.Column(
            "song_id",
            sa.Text(),
            sa.ForeignKey("songs.id", ondelete="CASCADE"),
            nullable=False,
            unique=True,
        ),
        sa.Column("claim_token", sa.Text()),
        sa.Column(
            "metadata_corrected",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
    )
    op.create_index(
        "jobs_queued_order",
        "jobs",
        ["available_at", "id"],
        postgresql_where=sa.text("status = 'queued'"),
    )


def downgrade() -> None:
    # Remove upload records before restoring the original catalog constraints.
    op.execute("DELETE FROM songs WHERE id IN (SELECT song_id FROM user_uploaded)")
    op.drop_table("jobs")
    op.drop_table("user_uploaded")
    op.drop_table("sessions")
    op.drop_table("users")
    op.drop_constraint(PUBLICATION_CHECK, "songs")
    op.create_check_constraint(
        PUBLICATION_CHECK,
        "songs",
        "published_at IS NULL OR sharing_confirmed_at IS NOT NULL",
    )
    op.alter_column("songs", "duration_ms", nullable=False)
    op.drop_column("songs", "release_metadata")
    op.drop_column("songs", "version_label")
