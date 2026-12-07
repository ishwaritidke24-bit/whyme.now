"""Add email composer sender/recipient fields and founder Truzelo verification fields

Revision ID: 0005_composer_and_truzelo_fields
Revises: 0004_otp_security_and_role_sources
Create Date: 2026-12-07
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0005_composer_and_truzelo_fields"
down_revision: Union[str, Sequence[str], None] = "0004_otp_security_and_role_sources"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "founders",
        sa.Column(
            "email_verification_status",
            sa.String(length=32),
            nullable=False,
            server_default="not_found",
        ),
    )
    op.add_column("founders", sa.Column("email_verification_score", sa.Integer(), nullable=True))
    op.add_column("founders", sa.Column("email_verification_reason", sa.String(length=300), nullable=True))
    op.add_column("founders", sa.Column("email_verified_at", sa.DateTime(timezone=True), nullable=True))

    op.add_column("outreach_letters", sa.Column("sender_email", sa.String(length=255), nullable=True))
    op.add_column("outreach_letters", sa.Column("recipient_email", sa.String(length=255), nullable=True))

    # Backfill normalized verification statuses from existing deliverability flags
    op.execute(
        """
        UPDATE founders
        SET email_verification_status = CASE
            WHEN email IS NULL OR trim(email) = '' THEN 'not_found'
            WHEN email_deliverability_checked = 'mx_valid' THEN 'safe'
            WHEN email_deliverability_checked = 'smtp_inconclusive' THEN 'catch_all'
            WHEN email_deliverability_checked = 'invalid' THEN 'invalid'
            ELSE 'unknown'
        END
        """
    )


def downgrade() -> None:
    op.drop_column("outreach_letters", "recipient_email")
    op.drop_column("outreach_letters", "sender_email")

    op.drop_column("founders", "email_verified_at")
    op.drop_column("founders", "email_verification_reason")
    op.drop_column("founders", "email_verification_score")
    op.drop_column("founders", "email_verification_status")
