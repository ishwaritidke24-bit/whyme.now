"""Add live candidate-based startup discovery runs and startup origin fields

Revision ID: 0007_live_startup_discovery
Revises: 0006_founder_email_discovery_state
Create Date: 2026-12-07
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0007_live_startup_discovery"
down_revision: Union[str, Sequence[str], None] = "0006_founder_email_discovery_state"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "startups",
        sa.Column(
            "discovery_source",
            sa.String(length=48),
            nullable=False,
            server_default="curated",
        ),
    )
    with op.batch_alter_table("startups") as batch_op:
        batch_op.add_column(
            sa.Column("discovered_for_candidate_id", sa.Integer(), nullable=True)
        )
        batch_op.create_index(
            "ix_startups_discovered_for_candidate_id",
            ["discovered_for_candidate_id"],
            unique=False,
        )
        batch_op.create_foreign_key(
            "fk_startups_discovered_for_candidate_id",
            "candidate_profiles",
            ["discovered_for_candidate_id"],
            ["id"],
            ondelete="SET NULL",
        )

    op.create_table(
        "candidate_discovery_runs",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("candidate_id", sa.Integer(), nullable=False),
        sa.Column("profile_signature", sa.String(length=64), nullable=False, server_default=""),
        sa.Column("status", sa.String(length=32), nullable=False, server_default="completed"),
        sa.Column("queries_json", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("results_json", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("provider_meta_json", sa.JSON(), nullable=False, server_default="{}"),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["candidate_id"],
            ["candidate_profiles.id"],
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_candidate_discovery_runs_candidate_id",
        "candidate_discovery_runs",
        ["candidate_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_candidate_discovery_runs_candidate_id", table_name="candidate_discovery_runs")
    op.drop_table("candidate_discovery_runs")

    with op.batch_alter_table("startups") as batch_op:
        batch_op.drop_constraint("fk_startups_discovered_for_candidate_id", type_="foreignkey")
        batch_op.drop_index("ix_startups_discovered_for_candidate_id")
        batch_op.drop_column("discovered_for_candidate_id")

    op.drop_column("startups", "discovery_source")
