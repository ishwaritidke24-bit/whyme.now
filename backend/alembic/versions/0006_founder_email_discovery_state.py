"""Track explicit founder email discovery state separately from verification

Revision ID: 0006_founder_email_discovery_state
Revises: 0005_composer_and_truzelo_fields
Create Date: 2026-12-07
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0006_founder_email_discovery_state"
down_revision: Union[str, Sequence[str], None] = "0005_composer_and_truzelo_fields"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "founders",
        sa.Column(
            "email_discovery_status",
            sa.String(length=32),
            nullable=False,
            server_default="not_searched",
        ),
    )
    op.add_column("founders", sa.Column("email_discovery_provider", sa.String(length=64), nullable=True))
    op.add_column("founders", sa.Column("email_discovered_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("founders", sa.Column("email_discovery_notes", sa.String(length=400), nullable=True))

    # Founders with pre-sourced emails are 'found'; founders without emails start 'not_searched'
    op.execute(
        """
        UPDATE founders
        SET email_discovery_status = CASE
                WHEN email IS NOT NULL AND trim(email) <> '' AND email_publicly_listed = 1 THEN 'found'
                ELSE 'not_searched'
            END,
            email_discovery_provider = CASE
                WHEN email IS NOT NULL AND trim(email) <> '' AND email_publicly_listed = 1 THEN 'public_web_research'
                ELSE NULL
            END,
            email_verification_status = CASE
                WHEN email IS NULL OR trim(email) = '' THEN 'unknown'
                ELSE email_verification_status
            END
        """
    )


def downgrade() -> None:
    op.drop_column("founders", "email_discovery_notes")
    op.drop_column("founders", "email_discovered_at")
    op.drop_column("founders", "email_discovery_provider")
    op.drop_column("founders", "email_discovery_status")
