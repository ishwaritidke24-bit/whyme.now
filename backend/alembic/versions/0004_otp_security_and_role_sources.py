"""Harden test_email OTP security and add role-specific hiring source provenance

Revision ID: 0004_otp_security_and_role_sources
Revises: 0003_test_email_and_hiring_roles
Create Date: 2026-12-06
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0004_otp_security_and_role_sources"
down_revision: Union[str, Sequence[str], None] = "0003_test_email_and_hiring_roles"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("candidate_profiles") as batch_op:
        batch_op.drop_column("test_email_verification_code")
        batch_op.add_column(sa.Column("test_email_verification_hash", sa.String(length=160), nullable=True))
        batch_op.add_column(sa.Column("test_email_verification_expires_at", sa.DateTime(timezone=True), nullable=True))
        batch_op.add_column(sa.Column("test_email_verify_attempts", sa.Integer(), nullable=False, server_default="0"))
        batch_op.add_column(sa.Column("test_email_otp_requests_count", sa.Integer(), nullable=False, server_default="0"))
        batch_op.add_column(sa.Column("test_email_otp_window_start", sa.DateTime(timezone=True), nullable=True))

    op.add_column("startups", sa.Column("hiring_captured_at", sa.Date(), nullable=True))
    op.add_column("startups", sa.Column("hiring_role_records", sa.JSON(), nullable=False, server_default="[]"))


def downgrade() -> None:
    op.drop_column("startups", "hiring_role_records")
    op.drop_column("startups", "hiring_captured_at")

    with op.batch_alter_table("candidate_profiles") as batch_op:
        batch_op.drop_column("test_email_otp_window_start")
        batch_op.drop_column("test_email_otp_requests_count")
        batch_op.drop_column("test_email_verify_attempts")
        batch_op.drop_column("test_email_verification_expires_at")
        batch_op.drop_column("test_email_verification_hash")
        batch_op.add_column(sa.Column("test_email_verification_code", sa.String(length=32), nullable=True))
