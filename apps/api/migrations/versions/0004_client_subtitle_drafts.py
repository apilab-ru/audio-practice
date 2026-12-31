"""Return pending server draft jobs to the client subtitle flow."""

from alembic import op

revision = "0004_client_subtitle_drafts"
down_revision = "0003_subtitle_drafts"


def upgrade() -> None:
    op.execute(
        "UPDATE jobs SET kind = 'audio_upload', status = 'needs_subtitles', "
        "claim_token = NULL, lease_expires_at = NULL, attempt_count = 0, "
        "last_error = NULL WHERE kind = 'subtitle_draft'"
    )


def downgrade() -> None:
    """Pending jobs are already valid upload jobs in the previous version."""
