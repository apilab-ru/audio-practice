"""Link the words of each subtitle to their spoken clips."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0005_word_clips"
down_revision = "0004_client_subtitle_drafts"


def upgrade() -> None:
    op.add_column("subtitles", sa.Column("word_clips", postgresql.JSONB()))


def downgrade() -> None:
    op.drop_column("subtitles", "word_clips")
