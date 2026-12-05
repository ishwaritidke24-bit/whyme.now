"""Initial WHYME.NOW schema

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-05
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0001_initial_schema"
down_revision: Union[str, Sequence[str], None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "candidate_profiles",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("full_name", sa.String(length=160), nullable=False),
        sa.Column("headline", sa.String(length=240), nullable=False),
        sa.Column("location", sa.String(length=120), nullable=False),
        sa.Column("test_email", sa.String(length=255), nullable=True),
        sa.Column("cv_filename", sa.String(length=255), nullable=True),
        sa.Column("raw_cv_text", sa.Text(), nullable=False),
        sa.Column("stated_goals", sa.JSON(), nullable=False),
        sa.Column("stated_interests", sa.JSON(), nullable=False),
        sa.Column("target_stages", sa.JSON(), nullable=False),
        sa.Column("is_synthetic_fixture", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )

    op.create_table(
        "startups",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("slug", sa.String(length=120), nullable=False),
        sa.Column("name", sa.String(length=180), nullable=False),
        sa.Column("one_liner", sa.String(length=400), nullable=False),
        sa.Column("sector", sa.String(length=120), nullable=False),
        sa.Column("stage", sa.String(length=60), nullable=False),
        sa.Column("city", sa.String(length=100), nullable=False),
        sa.Column("website_url", sa.String(length=500), nullable=False),
        sa.Column("careers_url", sa.String(length=500), nullable=True),
        sa.Column("tech_stack_tags", sa.JSON(), nullable=False),
        sa.Column("problem_tags", sa.JSON(), nullable=False),
        sa.Column("is_explicitly_hiring", sa.Boolean(), nullable=False),
        sa.Column("hiring_source_url", sa.String(length=500), nullable=True),
        sa.Column("source_urls", sa.JSON(), nullable=False),
        sa.Column("evidence_status", sa.String(length=40), nullable=False),
        sa.Column("review_status", sa.String(length=40), nullable=False),
        sa.Column("captured_at", sa.Date(), nullable=False),
        sa.Column("is_synthetic_fixture", sa.Boolean(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("slug"),
    )
    op.create_index(op.f("ix_startups_slug"), "startups", ["slug"], unique=True)

    op.create_table(
        "candidate_proofs",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("candidate_id", sa.Integer(), nullable=False),
        sa.Column("proof_type", sa.String(length=32), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("organization", sa.String(length=160), nullable=True),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("tech_tags", sa.JSON(), nullable=False),
        sa.Column("domain_tags", sa.JSON(), nullable=False),
        sa.Column("impact_note", sa.String(length=320), nullable=True),
        sa.Column("source_location", sa.String(length=120), nullable=False),
        sa.Column("external_url", sa.String(length=500), nullable=True),
        sa.Column("evidence_status", sa.String(length=40), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["candidate_id"], ["candidate_profiles.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_candidate_proofs_candidate_id"), "candidate_proofs", ["candidate_id"], unique=False)

    op.create_table(
        "founders",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("startup_id", sa.Integer(), nullable=False),
        sa.Column("slug", sa.String(length=120), nullable=False),
        sa.Column("full_name", sa.String(length=160), nullable=False),
        sa.Column("role", sa.String(length=140), nullable=False),
        sa.Column("bio_summary", sa.Text(), nullable=False),
        sa.Column("background_tags", sa.JSON(), nullable=False),
        sa.Column("source_url", sa.String(length=500), nullable=False),
        sa.Column("captured_at", sa.Date(), nullable=False),
        sa.Column("evidence_status", sa.String(length=40), nullable=False),
        sa.Column("review_status", sa.String(length=40), nullable=False),
        sa.Column("email", sa.String(length=255), nullable=True),
        sa.Column("email_publicly_listed", sa.Boolean(), nullable=False),
        sa.Column("email_source_url", sa.String(length=500), nullable=True),
        sa.Column("email_deliverability_checked", sa.String(length=40), nullable=False),
        sa.Column("founder_ownership_confirmed", sa.Boolean(), nullable=False),
        sa.Column("linkedin_url", sa.String(length=500), nullable=True),
        sa.Column("x_url", sa.String(length=500), nullable=True),
        sa.Column("github_url", sa.String(length=500), nullable=True),
        sa.ForeignKeyConstraint(["startup_id"], ["startups.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("startup_id", "slug", name="uq_founder_startup_slug"),
    )
    op.create_index(op.f("ix_founders_startup_id"), "founders", ["startup_id"], unique=False)

    op.create_table(
        "public_signals",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("startup_id", sa.Integer(), nullable=False),
        sa.Column("founder_id", sa.Integer(), nullable=True),
        sa.Column("signal_type", sa.String(length=40), nullable=False),
        sa.Column("title", sa.String(length=240), nullable=False),
        sa.Column("summary", sa.Text(), nullable=False),
        sa.Column("signal_tags", sa.JSON(), nullable=False),
        sa.Column("source_url", sa.String(length=500), nullable=False),
        sa.Column("source_published_at", sa.Date(), nullable=True),
        sa.Column("captured_at", sa.Date(), nullable=False),
        sa.Column("confidence", sa.String(length=20), nullable=False),
        sa.Column("review_status", sa.String(length=40), nullable=False),
        sa.Column("is_hiring_signal", sa.Boolean(), nullable=False),
        sa.ForeignKeyConstraint(["founder_id"], ["founders.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["startup_id"], ["startups.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_public_signals_startup_id"), "public_signals", ["startup_id"], unique=False)

    op.create_table(
        "contact_theses",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("candidate_id", sa.Integer(), nullable=False),
        sa.Column("startup_id", sa.Integer(), nullable=False),
        sa.Column("founder_id", sa.Integer(), nullable=False),
        sa.Column("primary_signal_id", sa.Integer(), nullable=True),
        sa.Column("why_them_summary", sa.Text(), nullable=False),
        sa.Column("why_them_evidence", sa.JSON(), nullable=False),
        sa.Column("why_me_summary", sa.Text(), nullable=False),
        sa.Column("why_me_proof_ids", sa.JSON(), nullable=False),
        sa.Column("why_now_summary", sa.Text(), nullable=False),
        sa.Column("why_now_signal_ids", sa.JSON(), nullable=False),
        sa.Column("why_them_score", sa.Float(), nullable=False),
        sa.Column("why_me_score", sa.Float(), nullable=False),
        sa.Column("why_now_score", sa.Float(), nullable=False),
        sa.Column("contribution_potential", sa.Float(), nullable=False),
        sa.Column("signal_freshness", sa.Float(), nullable=False),
        sa.Column("overall_rank_score", sa.Float(), nullable=False),
        sa.Column("score_breakdown", sa.JSON(), nullable=False),
        sa.Column("evidence_warnings", sa.JSON(), nullable=False),
        sa.Column("research_status", sa.String(length=40), nullable=False),
        sa.Column("reference_date", sa.Date(), nullable=False),
        sa.Column("generated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["candidate_id"], ["candidate_profiles.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["founder_id"], ["founders.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["primary_signal_id"], ["public_signals.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["startup_id"], ["startups.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("candidate_id", "founder_id", name="uq_thesis_candidate_founder"),
    )
    op.create_index(op.f("ix_contact_theses_candidate_id"), "contact_theses", ["candidate_id"], unique=False)
    op.create_index(op.f("ix_contact_theses_founder_id"), "contact_theses", ["founder_id"], unique=False)
    op.create_index(op.f("ix_contact_theses_startup_id"), "contact_theses", ["startup_id"], unique=False)

    op.create_table(
        "outreach_letters",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("thesis_id", sa.Integer(), nullable=False),
        sa.Column("recommended_channel", sa.String(length=40), nullable=False),
        sa.Column("subject", sa.String(length=240), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("claim_bindings", sa.JSON(), nullable=False),
        sa.Column("flagged_claims", sa.JSON(), nullable=False),
        sa.Column("human_reviewed", sa.Boolean(), nullable=False),
        sa.Column("human_reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("email_readiness_status", sa.String(length=50), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["thesis_id"], ["contact_theses.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_outreach_letters_thesis_id"), "outreach_letters", ["thesis_id"], unique=False)

    op.create_table(
        "relationship_events",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("thesis_id", sa.Integer(), nullable=False),
        sa.Column("letter_id", sa.Integer(), nullable=True),
        sa.Column("event_type", sa.String(length=50), nullable=False),
        sa.Column("notes", sa.Text(), nullable=False),
        sa.Column("follow_up_date", sa.Date(), nullable=True),
        sa.Column("metadata_json", sa.JSON(), nullable=False),
        sa.Column("is_synthetic_fixture", sa.Boolean(), nullable=False),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["letter_id"], ["outreach_letters.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["thesis_id"], ["contact_theses.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_relationship_events_thesis_id"), "relationship_events", ["thesis_id"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_relationship_events_thesis_id"), table_name="relationship_events")
    op.drop_table("relationship_events")
    op.drop_index(op.f("ix_outreach_letters_thesis_id"), table_name="outreach_letters")
    op.drop_table("outreach_letters")
    op.drop_index(op.f("ix_contact_theses_startup_id"), table_name="contact_theses")
    op.drop_index(op.f("ix_contact_theses_founder_id"), table_name="contact_theses")
    op.drop_index(op.f("ix_contact_theses_candidate_id"), table_name="contact_theses")
    op.drop_table("contact_theses")
    op.drop_index(op.f("ix_public_signals_startup_id"), table_name="public_signals")
    op.drop_table("public_signals")
    op.drop_index(op.f("ix_founders_startup_id"), table_name="founders")
    op.drop_table("founders")
    op.drop_index(op.f("ix_candidate_proofs_candidate_id"), table_name="candidate_proofs")
    op.drop_table("candidate_proofs")
    op.drop_index(op.f("ix_startups_slug"), table_name="startups")
    op.drop_table("startups")
    op.drop_table("candidate_profiles")
