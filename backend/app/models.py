from datetime import date, datetime, timezone
from typing import Any, Optional

from sqlalchemy import Boolean, Date, DateTime, Float, ForeignKey, Integer, JSON, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class CandidateProfile(Base):
    """Candidate profile parsed from uploaded CV or curated demo fixture."""

    __tablename__ = "candidate_profiles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    full_name: Mapped[str] = mapped_column(String(160), nullable=False)
    headline: Mapped[str] = mapped_column(String(240), nullable=False, default="")
    location: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    contact_email: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    contact_phone: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    github_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    portfolio_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    test_email: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    test_email_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    test_email_verification_hash: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)
    test_email_verification_expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    test_email_verify_attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    test_email_otp_requests_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    test_email_otp_window_start: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    test_email_verified_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    cv_filename: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    stored_cv_filename: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    raw_cv_text: Mapped[str] = mapped_column(Text, nullable=False, default="")
    extracted_skills: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    extracted_domain_interests: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    target_industries: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    preferred_locations: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    technical_interests: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    stated_goals: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    stated_interests: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    target_stages: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    extraction_status: Mapped[str] = mapped_column(String(48), nullable=False, default="not_uploaded")
    extraction_warnings: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    profile_confirmed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_synthetic_fixture: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)

    proofs: Mapped[list["CandidateProof"]] = relationship(
        back_populates="candidate",
        cascade="all, delete-orphan",
    )
    theses: Mapped[list["ContactThesis"]] = relationship(
        back_populates="candidate",
        cascade="all, delete-orphan",
    )


class CandidateProof(Base):
    """Individual proof unit (experience, project, OSS, education, or skill) with provenance."""

    __tablename__ = "candidate_proofs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    candidate_id: Mapped[int] = mapped_column(ForeignKey("candidate_profiles.id", ondelete="CASCADE"), nullable=False, index=True)
    proof_type: Mapped[str] = mapped_column(String(32), nullable=False)  # experience|project|oss|education|skill
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    organization: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    tech_tags: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    domain_tags: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    impact_note: Mapped[Optional[str]] = mapped_column(String(320), nullable=True)
    source_location: Mapped[str] = mapped_column(String(120), nullable=False, default="Manual Entry")
    external_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    # Disciplined evidence tier: candidate_provided | candidate_confirmed | externally_corroborated
    evidence_status: Mapped[str] = mapped_column(String(40), nullable=False, default="candidate_provided")
    is_uncertain: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    confidence_note: Mapped[Optional[str]] = mapped_column(String(320), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)

    candidate: Mapped["CandidateProfile"] = relationship(back_populates="proofs")


class Startup(Base):
    """Curated real Indian startup record with explicit source provenance."""

    __tablename__ = "startups"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    slug: Mapped[str] = mapped_column(String(120), nullable=False, unique=True, index=True)
    name: Mapped[str] = mapped_column(String(180), nullable=False)
    one_liner: Mapped[str] = mapped_column(String(400), nullable=False)
    sector: Mapped[str] = mapped_column(String(120), nullable=False)
    stage: Mapped[str] = mapped_column(String(60), nullable=False)
    city: Mapped[str] = mapped_column(String(100), nullable=False)
    website_url: Mapped[str] = mapped_column(String(500), nullable=False)
    careers_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    tech_stack_tags: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    problem_tags: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    is_explicitly_hiring: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    hiring_source_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    hiring_captured_at: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    listed_hiring_roles: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    hiring_role_records: Mapped[list[dict[str, Any]]] = mapped_column(JSON, nullable=False, default=list)
    source_urls: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    # publicly_sourced | source_reviewed
    evidence_status: Mapped[str] = mapped_column(String(40), nullable=False, default="publicly_sourced")
    review_status: Mapped[str] = mapped_column(String(40), nullable=False, default="source_reviewed")
    captured_at: Mapped[date] = mapped_column(Date, nullable=False)
    is_synthetic_fixture: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    discovery_source: Mapped[str] = mapped_column(String(48), nullable=False, default="curated")
    discovered_for_candidate_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("candidate_profiles.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )

    founders: Mapped[list["Founder"]] = relationship(
        back_populates="startup",
        cascade="all, delete-orphan",
    )
    signals: Mapped[list["PublicSignal"]] = relationship(
        back_populates="startup",
        cascade="all, delete-orphan",
    )
    theses: Mapped[list["ContactThesis"]] = relationship(
        back_populates="startup",
        cascade="all, delete-orphan",
    )


class Founder(Base):
    """Curated founder / leader record with granular email provenance."""

    __tablename__ = "founders"
    __table_args__ = (
        UniqueConstraint("startup_id", "slug", name="uq_founder_startup_slug"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    startup_id: Mapped[int] = mapped_column(ForeignKey("startups.id", ondelete="CASCADE"), nullable=False, index=True)
    slug: Mapped[str] = mapped_column(String(120), nullable=False)
    full_name: Mapped[str] = mapped_column(String(160), nullable=False)
    role: Mapped[str] = mapped_column(String(140), nullable=False)
    bio_summary: Mapped[str] = mapped_column(Text, nullable=False)
    background_tags: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    source_url: Mapped[str] = mapped_column(String(500), nullable=False)
    captured_at: Mapped[date] = mapped_column(Date, nullable=False)
    evidence_status: Mapped[str] = mapped_column(String(40), nullable=False, default="publicly_sourced")
    review_status: Mapped[str] = mapped_column(String(40), nullable=False, default="source_reviewed")

    # Granular contact provenance (never inflate publicly_listed into founder_ownership_confirmed)
    email: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    email_publicly_listed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    email_source_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    email_discovery_status: Mapped[str] = mapped_column(String(32), nullable=False, default="not_searched")
    email_discovery_provider: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    email_discovered_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    email_discovery_notes: Mapped[Optional[str]] = mapped_column(String(400), nullable=True)
    email_deliverability_checked: Mapped[str] = mapped_column(String(40), nullable=False, default="none")
    email_verification_status: Mapped[str] = mapped_column(String(32), nullable=False, default="unknown")
    email_verification_score: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    email_verification_reason: Mapped[Optional[str]] = mapped_column(String(300), nullable=True)
    email_verified_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    founder_ownership_confirmed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    linkedin_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    x_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    github_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)

    startup: Mapped["Startup"] = relationship(back_populates="founders")
    signals: Mapped[list["PublicSignal"]] = relationship(back_populates="founder")
    theses: Mapped[list["ContactThesis"]] = relationship(
        back_populates="founder",
        cascade="all, delete-orphan",
    )


class PublicSignal(Base):
    """Public company/founder signal with explicit date, source URL, confidence & review status."""

    __tablename__ = "public_signals"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    startup_id: Mapped[int] = mapped_column(ForeignKey("startups.id", ondelete="CASCADE"), nullable=False, index=True)
    founder_id: Mapped[Optional[int]] = mapped_column(ForeignKey("founders.id", ondelete="SET NULL"), nullable=True)
    signal_type: Mapped[str] = mapped_column(String(40), nullable=False)
    title: Mapped[str] = mapped_column(String(240), nullable=False)
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    signal_tags: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    source_url: Mapped[str] = mapped_column(String(500), nullable=False)
    # Nullable: undated signals are explicitly ineligible as dated Why Now proofs
    source_published_at: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    captured_at: Mapped[date] = mapped_column(Date, nullable=False)
    confidence: Mapped[str] = mapped_column(String(20), nullable=False, default="high")  # high|medium|low
    review_status: Mapped[str] = mapped_column(String(40), nullable=False, default="source_reviewed")
    is_hiring_signal: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    startup: Mapped["Startup"] = relationship(back_populates="signals")
    founder: Mapped[Optional["Founder"]] = relationship(back_populates="signals")


class ContactThesis(Base):
    """Ranked (candidate, founder, startup) thesis storing Three-Why links and independent scores."""

    __tablename__ = "contact_theses"
    __table_args__ = (
        UniqueConstraint("candidate_id", "founder_id", name="uq_thesis_candidate_founder"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    candidate_id: Mapped[int] = mapped_column(ForeignKey("candidate_profiles.id", ondelete="CASCADE"), nullable=False, index=True)
    startup_id: Mapped[int] = mapped_column(ForeignKey("startups.id", ondelete="CASCADE"), nullable=False, index=True)
    founder_id: Mapped[int] = mapped_column(ForeignKey("founders.id", ondelete="CASCADE"), nullable=False, index=True)
    primary_signal_id: Mapped[Optional[int]] = mapped_column(ForeignKey("public_signals.id", ondelete="SET NULL"), nullable=True)

    why_them_summary: Mapped[str] = mapped_column(Text, nullable=False, default="")
    why_them_evidence: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    why_me_summary: Mapped[str] = mapped_column(Text, nullable=False, default="")
    why_me_proof_ids: Mapped[list[int]] = mapped_column(JSON, nullable=False, default=list)
    why_now_summary: Mapped[str] = mapped_column(Text, nullable=False, default="")
    why_now_signal_ids: Mapped[list[int]] = mapped_column(JSON, nullable=False, default=list)

    why_them_score: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    why_me_score: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    why_now_score: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    contribution_potential: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    signal_freshness: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    overall_rank_score: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    score_breakdown: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)

    evidence_warnings: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    # discoverable | incomplete_evidence | signal_stale_warning | thesis_supported
    research_status: Mapped[str] = mapped_column(String(40), nullable=False, default="discoverable")
    reference_date: Mapped[date] = mapped_column(Date, nullable=False)
    generated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)

    candidate: Mapped["CandidateProfile"] = relationship(back_populates="theses")
    startup: Mapped["Startup"] = relationship(back_populates="theses")
    founder: Mapped["Founder"] = relationship(back_populates="theses")
    letters: Mapped[list["OutreachLetter"]] = relationship(
        back_populates="thesis",
        cascade="all, delete-orphan",
    )
    events: Mapped[list["RelationshipEvent"]] = relationship(
        back_populates="thesis",
        cascade="all, delete-orphan",
    )


class OutreachLetter(Base):
    """Evidence-bound outreach draft with separated email readiness and human sign-off."""

    __tablename__ = "outreach_letters"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    thesis_id: Mapped[int] = mapped_column(ForeignKey("contact_theses.id", ondelete="CASCADE"), nullable=False, index=True)
    recommended_channel: Mapped[str] = mapped_column(String(40), nullable=False, default="linkedin_dm")
    sender_email: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    recipient_email: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    subject: Mapped[str] = mapped_column(String(240), nullable=False, default="")
    body: Mapped[str] = mapped_column(Text, nullable=False, default="")
    claim_bindings: Mapped[list[dict[str, Any]]] = mapped_column(JSON, nullable=False, default=list)
    flagged_claims: Mapped[list[dict[str, Any]]] = mapped_column(JSON, nullable=False, default=list)
    human_reviewed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    human_reviewed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    # draft_only | review_required | ready_for_candidate_test_send | ready_for_manual_dispatch
    email_readiness_status: Mapped[str] = mapped_column(String(50), nullable=False, default="draft_only")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)

    thesis: Mapped["ContactThesis"] = relationship(back_populates="letters")


class RelationshipEvent(Base):
    """Candidate outreach & networking log (drafts, copy/export, test sends, replies, coffee chats)."""

    __tablename__ = "relationship_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    thesis_id: Mapped[int] = mapped_column(ForeignKey("contact_theses.id", ondelete="CASCADE"), nullable=False, index=True)
    letter_id: Mapped[Optional[int]] = mapped_column(ForeignKey("outreach_letters.id", ondelete="SET NULL"), nullable=True)
    event_type: Mapped[str] = mapped_column(String(50), nullable=False)
    notes: Mapped[str] = mapped_column(Text, nullable=False, default="")
    follow_up_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    metadata_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    is_synthetic_fixture: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)

    thesis: Mapped["ContactThesis"] = relationship(back_populates="events")


class CandidateDiscoveryRun(Base):
    """Cached and audit-logged live Gemini + Tavily startup discovery run per candidate."""

    __tablename__ = "candidate_discovery_runs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    candidate_id: Mapped[int] = mapped_column(
        ForeignKey("candidate_profiles.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    profile_signature: Mapped[str] = mapped_column(String(64), nullable=False, default="")
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="completed")
    queries_json: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    results_json: Mapped[list[dict[str, Any]]] = mapped_column(JSON, nullable=False, default=list)
    provider_meta_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    error_message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
