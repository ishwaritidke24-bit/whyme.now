from datetime import datetime
import re
from typing import Literal, Optional
from urllib.parse import urlparse

from pydantic import BaseModel, ConfigDict, Field, field_validator


ProofKindType = Literal["experience", "project", "oss", "education", "skill"]
CandidateEvidenceType = Literal["candidate_provided", "candidate_confirmed", "externally_corroborated"]

EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$")

EVIDENCE_STATUS_LABELS: dict[str, str] = {
    "candidate_provided": "Extracted from CV or entered by candidate; not yet reviewed.",
    "candidate_confirmed": "Confirmed by candidate (even if external URL is attached); NOT independently verified.",
    "externally_corroborated": "Linked external evidence URL was explicitly inspected and corroborated.",
}


def _validate_http_url(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    stripped = value.strip()
    if not stripped:
        return None
    parsed = urlparse(stripped)
    if parsed.scheme.lower() not in {"http", "https"} or not parsed.netloc:
        raise ValueError(f"Must be a valid http:// or https:// URL, got {value!r}")
    return stripped


def _validate_email(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    stripped = value.strip().lower()
    if not stripped:
        return None
    if not EMAIL_RE.match(stripped):
        raise ValueError(f"Invalid email address: {value!r}")
    return stripped


class CandidateProofResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    candidate_id: int
    proof_type: ProofKindType
    title: str
    organization: Optional[str]
    description: str
    tech_tags: list[str]
    domain_tags: list[str]
    impact_note: Optional[str]
    source_location: str
    external_url: Optional[str]
    evidence_status: CandidateEvidenceType
    is_uncertain: bool
    confidence_note: Optional[str]
    created_at: datetime

    @property
    def evidence_status_note(self) -> str:
        return EVIDENCE_STATUS_LABELS.get(self.evidence_status, "")


class CandidateProofCreate(BaseModel):
    proof_type: ProofKindType
    title: str = Field(..., min_length=2, max_length=200)
    organization: Optional[str] = Field(default=None, max_length=160)
    description: str = Field(default="", max_length=4000)
    tech_tags: list[str] = Field(default_factory=list)
    domain_tags: list[str] = Field(default_factory=list)
    impact_note: Optional[str] = Field(default=None, max_length=320)
    source_location: str = Field(default="Manual Entry", max_length=120)
    external_url: Optional[str] = Field(default=None, max_length=500)

    @field_validator("external_url")
    @classmethod
    def check_url(cls, v: Optional[str]) -> Optional[str]:
        return _validate_http_url(v)


class CandidateProofUpdate(BaseModel):
    proof_type: Optional[ProofKindType] = None
    title: Optional[str] = Field(default=None, min_length=2, max_length=200)
    organization: Optional[str] = Field(default=None, max_length=160)
    description: Optional[str] = Field(default=None, max_length=4000)
    tech_tags: Optional[list[str]] = None
    domain_tags: Optional[list[str]] = None
    impact_note: Optional[str] = Field(default=None, max_length=320)
    source_location: Optional[str] = Field(default=None, max_length=120)
    is_uncertain: Optional[bool] = None
    confidence_note: Optional[str] = Field(default=None, max_length=320)


class CandidateProofConfirmRequest(BaseModel):
    confirmed: bool = True


class CandidateProofExternalUrlRequest(BaseModel):
    external_url: str = Field(..., min_length=8, max_length=500)

    @field_validator("external_url")
    @classmethod
    def check_required_url(cls, v: str) -> str:
        validated = _validate_http_url(v)
        if not validated:
            raise ValueError("A valid external http(s) URL is required.")
        return validated


class CandidateProofCorroborateRequest(BaseModel):
    inspected: bool = True
    inspection_note: str = Field(..., min_length=5, max_length=280)


class CandidateProfileUpdate(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=160)
    headline: Optional[str] = Field(default=None, max_length=240)
    location: Optional[str] = Field(default=None, max_length=120)
    contact_email: Optional[str] = Field(default=None, max_length=255)
    contact_phone: Optional[str] = Field(default=None, max_length=64)
    github_url: Optional[str] = Field(default=None, max_length=500)
    portfolio_url: Optional[str] = Field(default=None, max_length=500)
    test_email: Optional[str] = Field(default=None, max_length=255)
    extracted_skills: Optional[list[str]] = None
    target_industries: Optional[list[str]] = None
    target_stages: Optional[list[str]] = None
    preferred_locations: Optional[list[str]] = None
    technical_interests: Optional[list[str]] = None
    stated_goals: Optional[list[str]] = None
    stated_interests: Optional[list[str]] = None

    @field_validator("contact_email", "test_email")
    @classmethod
    def check_email(cls, v: Optional[str]) -> Optional[str]:
        return _validate_email(v)

    @field_validator("github_url", "portfolio_url")
    @classmethod
    def check_urls(cls, v: Optional[str]) -> Optional[str]:
        return _validate_http_url(v)


class CandidateProfileSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    headline: str
    location: str
    cv_filename: Optional[str]
    extraction_status: str
    profile_confirmed: bool
    is_synthetic_fixture: bool
    updated_at: datetime


class CandidateProfileResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    headline: str
    location: str
    contact_email: Optional[str]
    contact_phone: Optional[str]
    github_url: Optional[str]
    portfolio_url: Optional[str]
    test_email: Optional[str]
    test_email_verified: bool
    test_email_verified_at: Optional[datetime]
    cv_filename: Optional[str]
    raw_cv_text: str
    extracted_skills: list[str]
    extracted_domain_interests: list[str]
    target_industries: list[str]
    preferred_locations: list[str]
    technical_interests: list[str]
    stated_goals: list[str]
    stated_interests: list[str]
    target_stages: list[str]
    extraction_status: str
    extraction_warnings: list[str]
    profile_confirmed: bool
    is_synthetic_fixture: bool
    created_at: datetime
    updated_at: datetime
    proofs: list[CandidateProofResponse] = Field(default_factory=list)


class CVUploadResponse(BaseModel):
    profile: CandidateProfileResponse
    page_count: int
    extracted_proof_count: int
    message: str


class CandidateDeleteResponse(BaseModel):
    deleted_candidate_ids: list[int]
    deleted_cv_files: int
    message: str


class TestEmailVerificationRequestResponse(BaseModel):
    candidate_id: int
    test_email: str
    test_email_verified: bool
    accepted_by_smtp: bool
    status: str
    message: str


class TestEmailConfirmRequest(BaseModel):
    verification_code: str = Field(..., min_length=4, max_length=32)


class TestEmailConfirmResponse(BaseModel):
    candidate_id: int
    test_email: str
    test_email_verified: bool
    test_email_verified_at: Optional[datetime]
    message: str
