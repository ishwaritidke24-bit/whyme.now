from datetime import date, datetime
from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, computed_field, field_validator


ResearchStatusType = Literal[
    "discoverable",
    "incomplete_evidence",
    "signal_stale_warning",
    "thesis_supported",
]

EmailReadinessType = Literal[
    "draft_only",
    "review_required",
    "ready_for_candidate_test_send",
]

EvidenceTableType = Literal[
    "public_signals",
    "startups",
    "founders",
    "candidate_profiles",
    "candidate_proofs",
]


class SignalSummarySchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    startup_id: int
    founder_id: Optional[int]
    signal_type: str
    title: str
    summary: str
    signal_tags: list[str]
    source_url: str
    source_published_at: Optional[date]
    captured_at: date
    confidence: str
    review_status: str
    is_hiring_signal: bool


class FounderSummarySchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    startup_id: int
    slug: str
    full_name: str
    role: str
    bio_summary: str
    background_tags: list[str]
    source_url: str
    captured_at: date
    evidence_status: str
    review_status: str
    email: Optional[str]
    email_publicly_listed: bool
    email_source_url: Optional[str]
    email_discovery_status: str = "not_searched"
    email_discovery_provider: Optional[str] = None
    email_discovered_at: Optional[datetime] = None
    email_discovery_notes: Optional[str] = None
    email_deliverability_checked: str
    email_verification_status: str = "unknown"
    email_verification_score: Optional[int] = None
    email_verification_reason: Optional[str] = None
    email_verified_at: Optional[datetime] = None
    founder_ownership_confirmed: bool
    linkedin_url: Optional[str]
    x_url: Optional[str]
    github_url: Optional[str]


class StartupSummarySchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    slug: str
    name: str
    one_liner: str
    sector: str
    stage: str
    city: str
    website_url: str
    careers_url: Optional[str]
    tech_stack_tags: list[str]
    problem_tags: list[str]
    is_explicitly_hiring: bool
    hiring_source_url: Optional[str]
    hiring_captured_at: Optional[date]
    listed_hiring_roles: list[str]
    hiring_role_records: list[dict[str, Any]]
    source_urls: list[str]
    evidence_status: str
    review_status: str
    captured_at: date
    is_synthetic_fixture: bool
    discovery_source: str = "curated"

    @computed_field
    @property
    def hiring_status(self) -> str:
        active_records = [
            r for r in (self.hiring_role_records or [])
            if isinstance(r, dict)
            and str(r.get("hiring_status") or "open_verified").lower()
            not in {"closed_or_removed", "unverified_external_listing"}
        ]
        if self.is_explicitly_hiring and (active_records or self.listed_hiring_roles):
            return "open_verified"
        if not self.is_explicitly_hiring and self.hiring_source_url:
            return "general_application_invited"
        return "no_verified_opening"


class StartupDetailResponse(StartupSummarySchema):
    founders: list[FounderSummarySchema] = Field(default_factory=list)
    signals: list[SignalSummarySchema] = Field(default_factory=list)


class FounderDetailResponse(FounderSummarySchema):
    startup: StartupSummarySchema
    signals: list[SignalSummarySchema] = Field(default_factory=list)


class CalculateMatchesRequest(BaseModel):
    reference_date: Optional[date] = None


class RankedFounderMatchResponse(BaseModel):
    thesis_id: int
    candidate_id: int
    founder: FounderSummarySchema
    startup: StartupSummarySchema
    primary_signal: Optional[SignalSummarySchema]

    why_them_score: float
    why_me_score: float
    why_now_score: float
    contribution_potential: float
    signal_freshness: float
    overall_rank_score: float

    research_status: ResearchStatusType
    evidence_warnings: list[str]
    why_them_summary: str
    why_me_summary: str
    why_now_summary: str
    founder_email_available: bool = False
    startup_email_available: bool = False
    email_actionability_label: str = "Not yet discovered"
    reference_date: date


class ContactThesisResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    candidate_id: int
    startup_id: int
    founder_id: int
    primary_signal_id: Optional[int]

    startup: StartupSummarySchema
    founder: FounderSummarySchema
    primary_signal: Optional[SignalSummarySchema] = None

    why_them_summary: str
    why_them_evidence: dict[str, Any]
    why_me_summary: str
    why_me_proof_ids: list[int]
    why_now_summary: str
    why_now_signal_ids: list[int]

    why_them_score: float
    why_me_score: float
    why_now_score: float
    contribution_potential: float
    signal_freshness: float
    overall_rank_score: float
    score_breakdown: dict[str, Any]
    evidence_warnings: list[str]
    research_status: str
    reference_date: date
    generated_at: datetime


class ScoreBreakdownResponse(BaseModel):
    thesis_id: int
    candidate_id: int
    founder_id: int
    startup_id: int
    reference_date: date
    why_them_score: float
    why_me_score: float
    why_now_score: float
    contribution_potential: float
    signal_freshness: float
    overall_rank_score: float
    research_status: str
    evidence_warnings: list[str]
    score_breakdown: dict[str, Any]


class ClaimBindingSchema(BaseModel):
    claim_id: str
    sentence_index: int
    text_span: str
    evidence_table: EvidenceTableType
    evidence_id: int
    evidence_classification: str
    attribution_status: str
    bound_snapshot: dict[str, Any] = Field(default_factory=dict)


class FlaggedClaimSchema(BaseModel):
    sentence_index: int
    text_span: str
    reason_code: str
    message: str


class OutreachLetterResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    thesis_id: int
    recommended_channel: str
    sender_email: Optional[str] = None
    recipient_email: Optional[str] = None
    subject: str
    body: str
    claim_bindings: list[dict[str, Any]]
    flagged_claims: list[dict[str, Any]]
    human_reviewed: bool
    human_reviewed_at: Optional[datetime]
    email_readiness_status: str
    updated_at: datetime


class LetterEditRequest(BaseModel):
    sender_email: Optional[str] = Field(default=None, max_length=255)
    recipient_email: Optional[str] = Field(default=None, max_length=255)
    subject: Optional[str] = Field(default=None, max_length=240)
    body: Optional[str] = Field(default=None, max_length=8000)
    recommended_channel: Optional[str] = Field(default=None, max_length=40)


class BatchLetterCreateRequest(BaseModel):
    thesis_ids: list[int] = Field(..., min_length=1, max_length=15)


class FounderEmailDiscoveryResponse(BaseModel):
    founder_id: int
    email: Optional[str]
    email_publicly_listed: bool
    email_source_url: Optional[str]
    email_discovery_status: str  # not_searched | found | not_found
    email_discovery_provider: Optional[str]
    email_discovery_notes: Optional[str]
    checked_urls: list[str] = Field(default_factory=list)
    discovered_at: datetime


class FounderEmailVerificationResponse(BaseModel):
    founder_id: int
    email: Optional[str]
    email_source_url: Optional[str]
    email_verification_status: str
    email_verification_score: Optional[int]
    email_verification_reason: Optional[str]
    email_deliverability_checked: str
    checked_at: datetime


class ClaimBindRequest(BaseModel):
    sentence_index: int = Field(..., ge=0)
    evidence_table: EvidenceTableType
    evidence_id: int = Field(..., ge=1)


class HumanReviewRequest(BaseModel):
    human_reviewed: bool = True


class AuditReportResponse(BaseModel):
    letter_id: int
    traceability_note: str
    all_claims_bound: bool
    human_reviewed: bool
    email_readiness_status: EmailReadinessType
    readiness_blockers: list[str]
    claim_bindings: list[dict[str, Any]]
    flagged_claims: list[dict[str, Any]]


class EmailReadinessResponse(BaseModel):
    letter_id: int
    thesis_id: int
    research_status: str
    email_readiness_status: EmailReadinessType
    all_claims_bound: bool
    flagged_claim_count: int
    human_reviewed: bool
    candidate_test_email: Optional[str]
    candidate_test_email_verified: bool
    founder_email_status: str
    readiness_blockers: list[str]
    note: str


class CandidateTestSendRequest(BaseModel):
    destination_email: str = Field(..., min_length=5, max_length=255)

    @field_validator("destination_email")
    @classmethod
    def normalize_email(cls, v: str) -> str:
        return v.strip().lower()


class CandidateTestSendResponse(BaseModel):
    letter_id: int
    destination_email: str
    transport_mode: str
    accepted_by_smtp: bool
    status: str
    message: str
    event_id: int


class LetterExportRequest(BaseModel):
    mode: Literal["copy", "export_text"] = "copy"


class LetterExportResponse(BaseModel):
    letter_id: int
    mode: str
    recommended_channel: str
    email_readiness_status: str
    readiness_warnings: list[str]
    subject: str
    body: str
    citations_text: str
    event_id: int


class RelationshipEventCreate(BaseModel):
    event_type: Literal[
        "email_sent",
        "replied",
        "follow_up_scheduled",
        "coffee_chat_scheduled",
        "coffee_chat_completed",
        "notes_updated",
    ]
    notes: str = Field(default="", max_length=2000)
    follow_up_date: Optional[date] = None
    is_synthetic_fixture: bool = False


class RelationshipEventResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    thesis_id: int
    letter_id: Optional[int]
    event_type: str
    notes: str
    follow_up_date: Optional[date]
    metadata_json: dict[str, Any]
    is_synthetic_fixture: bool
    occurred_at: datetime


class DiscoverStartupsRequest(BaseModel):
    force_refresh: bool = False
    max_queries: Optional[int] = Field(default=None, ge=1, le=3)
    reference_date: Optional[date] = None


class DiscoveredFounderSchema(BaseModel):
    full_name: str
    role: str
    bio_summary: str
    background_tags: list[str] = Field(default_factory=list)
    source_url: str
    email: Optional[str] = None
    email_source_url: Optional[str] = None
    linkedin_url: Optional[str] = None
    x_url: Optional[str] = None
    github_url: Optional[str] = None


class DiscoveredSignalSchema(BaseModel):
    signal_type: str
    title: str
    summary: str
    signal_tags: list[str] = Field(default_factory=list)
    source_url: str
    source_published_at: Optional[str] = None
    is_hiring_signal: bool = False


class DiscoveredHiringRoleSchema(BaseModel):
    title: str
    location: str = "India"
    source_url: str
    required_skills: list[str] = Field(default_factory=list)


class DiscoveryCatalogueSourceSchema(BaseModel):
    name: str
    url: str


class DiscoveredStartupPreviewSchema(BaseModel):
    slug: str
    name: str
    website_url: str
    one_liner: str
    evidence_summary: str = ""
    relevance_reason: str = ""
    catalogue_sources: list["DiscoveryCatalogueSourceSchema"] = Field(default_factory=list)
    sector: str
    stage: str
    city: str
    careers_url: Optional[str] = None
    tech_stack_tags: list[str] = Field(default_factory=list)
    problem_tags: list[str] = Field(default_factory=list)
    is_explicitly_hiring: bool = False
    hiring_source_url: Optional[str] = None
    hiring_roles: list[DiscoveredHiringRoleSchema] = Field(default_factory=list)
    founders: list[DiscoveredFounderSchema] = Field(default_factory=list)
    signals: list[DiscoveredSignalSchema] = Field(default_factory=list)
    source_urls: list[str] = Field(default_factory=list)

    why_them_score: float
    why_me_score: float
    why_now_score: float
    contribution_potential: float
    signal_freshness: float
    overall_rank_score: float
    research_status: str
    why_them_summary: str
    why_me_summary: str
    why_now_summary: str
    evidence_warnings: list[str] = Field(default_factory=list)
    email_available: bool = False
    email_actionability_label: str = "Not yet discovered"
    already_in_db: bool = False
    saved_startup_id: Optional[int] = None
    discovered_at: Optional[str] = None


class NeedsVerificationStartupSchema(BaseModel):
    name: str
    source_title: str
    source_url: str
    source_snippet: str = ""
    description: str = ""
    industry: str = ""
    location: str = ""
    website_url: str = ""
    relevance_score: int = 0
    relevance_reason: str = ""
    catalogue_sources: list[DiscoveryCatalogueSourceSchema] = Field(default_factory=list)
    verification_status: str
    verification_reason: str
    verification_urls: list[str] = Field(default_factory=list)


class CandidateDiscoveryResponse(BaseModel):
    candidate_id: int
    run_id: Optional[int] = None
    status: str
    cached: bool = False
    stale_for_profile: bool = False
    keys_configured: bool = False
    gemini_configured: bool = False
    queries: list[str] = Field(default_factory=list)
    discovered_startups: list[DiscoveredStartupPreviewSchema] = Field(default_factory=list)
    needs_verification: list[NeedsVerificationStartupSchema] = Field(default_factory=list)
    provider_meta: dict[str, Any] = Field(default_factory=dict)
    created_at: Optional[datetime] = None


class SaveDiscoveredStartupRequest(BaseModel):
    startup_slug: str = Field(..., min_length=1, max_length=160)
    run_id: Optional[int] = None
    reference_date: Optional[date] = None


class SaveDiscoveredStartupResponse(BaseModel):
    saved_startup_id: int
    already_existed: bool = False
    name: str
    slug: str
