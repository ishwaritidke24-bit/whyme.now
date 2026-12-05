"""Add Identity Lab extraction, provenance, and preference fields

Revision ID: 0002_identity_lab_fields
Revises: 0001_initial_schema
Create Date: 2026-12-05
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0002_identity_lab_fields"
down_revision: Union[str, Sequence[str], None] = "0001_initial_schema"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("candidate_profiles", sa.Column("contact_email", sa.String(length=255), nullable=True))
    op.add_column("candidate_profiles", sa.Column("contact_phone", sa.String(length=64), nullable=True))
    op.add_column("candidate_profiles", sa.Column("github_url", sa.String(length=500), nullable=True))
    op.add_column("candidate_profiles", sa.Column("portfolio_url", sa.String(length=500), nullable=True))
    op.add_column("candidate_profiles", sa.Column("stored_cv_filename", sa.String(length=255), nullable=True))
    op.add_column(
        "candidate_profiles",
        sa.Column("extracted_skills", sa.JSON(), nullable=False, server_default="[]"),
    )
    op.add_column(
        "candidate_profiles",
        sa.Column("extracted_domain_interests", sa.JSON(), nullable=False, server_default="[]"),
    )
    op.add_column(
        "candidate_profiles",
        sa.Column("target_industries", sa.JSON(), nullable=False, server_default="[]"),
    )
    op.add_column(
        "candidate_profiles",
        sa.Column("preferred_locations", sa.JSON(), nullable=False, server_default="[]"),
    )
    op.add_column(
        "candidate_profiles",
        sa.Column("technical_interests", sa.JSON(), nullable=False, server_default="[]"),
    )
    op.add_column(
        "candidate_profiles",
        sa.Column("extraction_status", sa.String(length=48), nullable=False, server_default="not_uploaded"),
    )
    op.add_column(
        "candidate_profiles",
        sa.Column("extraction_warnings", sa.JSON(), nullable=False, server_default="[]"),
    )
    op.add_column(
        "candidate_profiles",
        sa.Column("profile_confirmed", sa.Boolean(), nullable=False, server_default=sa.false()),
    )

    op.add_column(
        "candidate_proofs",
        sa.Column("is_uncertain", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.add_column(
        "candidate_proofs",
        sa.Column("confidence_note", sa.String(length=320), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("candidate_proofs", "confidence_note")
    op.drop_column("candidate_proofs", "is_uncertain")

    op.drop_column("candidate_profiles", "profile_confirmed")
    op.drop_column("candidate_profiles", "extraction_warnings")
    op.drop_column("candidate_profiles", "extraction_status")
    op.drop_column("candidate_profiles", "technical_interests")
    op.drop_column("candidate_profiles", "preferred_locations")
    op.drop_column("candidate_profiles", "target_industries")
    op.drop_column("candidate_profiles", "extracted_domain_interests")
    op.drop_column("candidate_profiles", "extracted_skills")
    op.drop_column("candidate_profiles", "stored_cv_filename")
    op.drop_column("candidate_profiles", "portfolio_url")
    op.drop_column("candidate_profiles", "github_url")
    op.drop_column("candidate_profiles", "contact_phone")
    op.drop_column("candidate_profiles", "contact_email")
