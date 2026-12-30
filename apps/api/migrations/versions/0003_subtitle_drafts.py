"""Store private subtitle drafts on upload jobs."""

import sqlalchemy as sa
from alembic import op

revision = "0003_subtitle_drafts"
down_revision = "0002_uploads"


def upgrade() -> None:
    op.add_column("jobs", sa.Column("subtitle_draft", sa.Text(), nullable=True))


def downgrade() -> None:
    op.execute(
        "UPDATE jobs SET kind = 'audio_upload', status = 'needs_subtitles', "
        "claim_token = NULL, lease_expires_at = NULL WHERE kind = 'subtitle_draft'"
    )
    op.drop_column("jobs", "subtitle_draft")
