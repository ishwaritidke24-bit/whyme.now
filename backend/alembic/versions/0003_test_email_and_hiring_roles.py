"""Add test_email ownership verification and startup listed_hiring_roles

Revision ID: 0003_test_email_and_hiring_roles
Revises: 0002_identity_lab_fields
Create Date: 2026-12-06
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0003_test_email_and_hiring_roles"
down_revision: Union[str, Sequence[str], None] = "0002_identity_lab_fields"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "candidate_profiles",
        sa.Column("test_email_verified", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.add_column(
        "candidate_profiles",
        sa.Column("test_email_verification_code", sa.String(length=32), nullable=True),
    )
    op.add_column(
        "candidate_profiles",
        sa.Column("test_email_verified_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "startups",
        sa.Column("listed_hiring_roles", sa.JSON(), nullable=False, server_default="[]"),
    )


def downgrade() -> None:
    op.drop_column("startups", "listed_hiring_roles")
    op.drop_column("candidate_profiles", "test_email_verified_at")
    op.drop_column("candidate_profiles", "test_email_verification_code")
    op.drop_column("candidate_profiles", "test_email_verified")
