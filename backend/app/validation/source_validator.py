from datetime import date
import re
from typing import Literal, Optional
from urllib.parse import urlparse

from pydantic import BaseModel, Field, model_validator


FORBIDDEN_PLACEHOLDER_HOSTS = {
    "example.com",
    "www.example.com",
    "example.org",
    "example.net",
    "placeholder.com",
    "localhost",
    "127.0.0.1",
}

GENERIC_ROLE_EMAIL_PREFIXES = (
    "hello@",
    "info@",
    "team@",
    "support@",
    "contact@",
    "careers@",
    "jobs@",
    "founders@",
    "hi@",
    "press@",
)

EMAIL_REGEX = re.compile(r"^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$")

EvidenceStatusType = Literal["publicly_sourced", "source_reviewed"]
ReviewStatusType = Literal["source_reviewed", "pending_review", "flagged"]
DeliverabilityType = Literal["none", "mx_valid", "smtp_inconclusive", "invalid"]
ConfidenceType = Literal["high", "medium", "low"]
HiringStatusType = Literal[
    "open_verified",
    "general_application_invited",
    "no_verified_opening",
    "unverified_external_listing",
    "closed_or_removed",
]
SignalKindType = Literal[
    "product_launch",
    "funding",
    "hiring",
    "engineering_blog",
    "oss_release",
    "founder_post",
    "partnership",
]


def _validate_public_http_url(url: str, *, allow_placeholder: bool = False) -> str:
    parsed = urlparse(url.strip())
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise ValueError(f"Invalid public HTTP(S) URL: {url!r}")
    host = (parsed.hostname or "").lower()
    if not allow_placeholder and host in FORBIDDEN_PLACEHOLDER_HOSTS:
        raise ValueError(f"Placeholder domain is forbidden in curated records: {url!r}")
    return url.strip()


class FounderSeedRecord(BaseModel):
    slug: str = Field(..., min_length=2, max_length=120)
    full_name: str = Field(..., min_length=2, max_length=160)
    role: str = Field(..., min_length=2, max_length=140)
    bio_summary: str = Field(..., min_length=15)
    background_tags: list[str] = Field(default_factory=list)
    source_url: str
    captured_at: date
    evidence_status: EvidenceStatusType = "publicly_sourced"
    review_status: ReviewStatusType = "source_reviewed"

    email: Optional[str] = None
    email_publicly_listed: bool = False
    email_source_url: Optional[str] = None
    email_deliverability_checked: DeliverabilityType = "none"
    founder_ownership_confirmed: bool = False

    linkedin_url: Optional[str] = None
    x_url: Optional[str] = None
    github_url: Optional[str] = None

    @model_validator(mode="after")
    def validate_provenance(self) -> "FounderSeedRecord":
        self.source_url = _validate_public_http_url(self.source_url)
        for attr in ("linkedin_url", "x_url", "github_url"):
            val = getattr(self, attr)
            if val is not None:
                setattr(self, attr, _validate_public_http_url(val))

        if self.email is None:
            if self.email_publicly_listed:
                raise ValueError(f"Founder {self.full_name}: email_publicly_listed cannot be True when email is null")
            if self.founder_ownership_confirmed:
                raise ValueError(f"Founder {self.full_name}: founder_ownership_confirmed cannot be True when email is null")
            if self.email_source_url is not None:
                raise ValueError(f"Founder {self.full_name}: email_source_url must be null when email is null")
        else:
            normalized_email = self.email.strip().lower()
            if not EMAIL_REGEX.match(normalized_email):
                raise ValueError(f"Founder {self.full_name}: invalid email format {self.email!r}")
            self.email = normalized_email
            if not self.email_publicly_listed:
                raise ValueError(
                    f"Founder {self.full_name}: curated dataset only stores publicly listed emails (email_publicly_listed must be True)"
                )
            if not self.email_source_url:
                raise ValueError(f"Founder {self.full_name}: email_source_url is required when email is present")
            self.email_source_url = _validate_public_http_url(self.email_source_url)
            if self.founder_ownership_confirmed and normalized_email.startswith(GENERIC_ROLE_EMAIL_PREFIXES):
                raise ValueError(
                    f"Founder {self.full_name}: generic shared inbox {normalized_email!r} cannot have founder_ownership_confirmed=True"
                )

        if self.review_status == "source_reviewed" and self.evidence_status != "source_reviewed":
            raise ValueError(
                f"Founder {self.full_name}: evidence_status must be 'source_reviewed' when review_status is 'source_reviewed'"
            )
        return self


class SignalSeedRecord(BaseModel):
    founder_slug: Optional[str] = None
    signal_type: SignalKindType
    title: str = Field(..., min_length=4, max_length=240)
    summary: str = Field(..., min_length=15)
    signal_tags: list[str] = Field(default_factory=list)
    source_url: str
    source_published_at: Optional[date] = None
    captured_at: date
    confidence: ConfidenceType = "high"
    review_status: ReviewStatusType = "source_reviewed"
    is_hiring_signal: bool = False

    @model_validator(mode="after")
    def validate_signal(self) -> "SignalSeedRecord":
        self.source_url = _validate_public_http_url(self.source_url)
        if self.source_published_at is not None and self.source_published_at > self.captured_at:
            raise ValueError(
                f"Signal {self.title!r}: source_published_at ({self.source_published_at}) cannot be after captured_at ({self.captured_at})"
            )
        if self.is_hiring_signal and self.signal_type != "hiring":
            raise ValueError(
                f"Signal {self.title!r}: is_hiring_signal=True is only allowed when signal_type == 'hiring' "
                "(product launches or funding rounds must not be marked as hiring proof)"
            )
        return self

    @property
    def why_now_eligible(self) -> bool:
        """An undated or flagged signal cannot serve as a dated Why Now proof."""
        return self.source_published_at is not None and self.review_status != "flagged"


class HiringRoleRecord(BaseModel):
    title: str = Field(..., min_length=2, max_length=200)
    location: str = Field(..., min_length=2, max_length=120)
    source_url: str
    captured_at: date

    job_title: Optional[str] = None
    job_url: Optional[str] = None
    application_url: Optional[str] = None
    job_location: Optional[str] = None
    work_arrangement: Optional[str] = None
    employment_type: Optional[str] = None
    experience_requirements: Optional[str] = None
    required_skills: list[str] = Field(default_factory=list)
    hiring_status: HiringStatusType = "open_verified"
    hiring_source_url: Optional[str] = None
    hiring_checked_at: Optional[date] = None
    candidate_fit_note: Optional[str] = None

    @model_validator(mode="after")
    def validate_role_url(self) -> "HiringRoleRecord":
        self.source_url = _validate_public_http_url(self.source_url)
        for attr in ("job_url", "application_url", "hiring_source_url"):
            val = getattr(self, attr)
            if val is not None:
                setattr(self, attr, _validate_public_http_url(val))
        if not self.job_title:
            self.job_title = self.title
        if not self.job_location:
            self.job_location = self.location
        if not self.job_url:
            self.job_url = self.source_url
        if not self.hiring_source_url:
            self.hiring_source_url = self.source_url
        if not self.hiring_checked_at:
            self.hiring_checked_at = self.captured_at
        return self


class StartupSeedRecord(BaseModel):
    slug: str = Field(..., min_length=2, max_length=120)
    name: str = Field(..., min_length=2, max_length=180)
    one_liner: str = Field(..., min_length=10, max_length=400)
    sector: str = Field(..., min_length=2, max_length=120)
    stage: str = Field(..., min_length=2, max_length=60)
    city: str = Field(..., min_length=2, max_length=100)
    website_url: str
    careers_url: Optional[str] = None
    tech_stack_tags: list[str] = Field(default_factory=list)
    problem_tags: list[str] = Field(default_factory=list)
    is_explicitly_hiring: bool = False
    hiring_source_url: Optional[str] = None
    hiring_captured_at: Optional[date] = None
    listed_hiring_roles: list[str] = Field(default_factory=list)
    hiring_role_records: list[HiringRoleRecord] = Field(default_factory=list)
    source_urls: list[str] = Field(..., min_length=1)
    evidence_status: EvidenceStatusType = "source_reviewed"
    review_status: ReviewStatusType = "source_reviewed"
    captured_at: date
    is_synthetic_fixture: bool = False

    founders: list[FounderSeedRecord] = Field(..., min_length=1)
    signals: list[SignalSeedRecord] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_startup(self) -> "StartupSeedRecord":
        if self.is_synthetic_fixture:
            raise ValueError(
                f"Startup {self.name!r}: curated production seed must not contain synthetic fixture records"
            )
        self.website_url = _validate_public_http_url(self.website_url)
        if self.careers_url is not None:
            self.careers_url = _validate_public_http_url(self.careers_url)
        if self.hiring_source_url is not None:
            self.hiring_source_url = _validate_public_http_url(self.hiring_source_url)
        self.source_urls = [_validate_public_http_url(u) for u in self.source_urls]

        founder_slugs = {f.slug for f in self.founders}
        if len(founder_slugs) != len(self.founders):
            raise ValueError(f"Startup {self.name!r}: duplicate founder slug detected")

        for sig in self.signals:
            if sig.founder_slug is not None and sig.founder_slug not in founder_slugs:
                raise ValueError(
                    f"Startup {self.name!r}: signal {sig.title!r} references unknown founder_slug {sig.founder_slug!r}"
                )

        has_hiring_signal = any(s.is_hiring_signal for s in self.signals)
        if self.is_explicitly_hiring and not (self.hiring_source_url or has_hiring_signal):
            raise ValueError(
                f"Startup {self.name!r}: is_explicitly_hiring=True requires hiring_source_url or an explicit hiring signal"
            )
        if self.is_explicitly_hiring and not ([r for r in self.listed_hiring_roles if r.strip()] and self.hiring_role_records):
            raise ValueError(
                f"Startup {self.name!r}: is_explicitly_hiring=True requires actual listed_hiring_roles and role-specific hiring_role_records, "
                "not just a generic careers landing page"
            )
        if self.is_explicitly_hiring and self.hiring_captured_at is None:
            raise ValueError(
                f"Startup {self.name!r}: is_explicitly_hiring=True requires hiring_captured_at"
            )
        if not self.is_explicitly_hiring and has_hiring_signal:
            raise ValueError(
                f"Startup {self.name!r}: has a hiring signal so is_explicitly_hiring must be True"
            )
        return self


class CuratedDataset(BaseModel):
    schema_version: str
    curated_at: date
    curation_notes: str
    startups: list[StartupSeedRecord] = Field(..., min_length=1)

    @model_validator(mode="after")
    def validate_corpus_uniqueness(self) -> "CuratedDataset":
        seen_slugs: set[str] = set()
        seen_websites: set[str] = set()
        for startup in self.startups:
            if startup.slug in seen_slugs:
                raise ValueError(f"Duplicate startup slug: {startup.slug!r}")
            seen_slugs.add(startup.slug)
            norm_site = startup.website_url.rstrip("/").lower()
            if norm_site in seen_websites:
                raise ValueError(f"Duplicate startup website_url: {startup.website_url!r}")
            seen_websites.add(norm_site)
        return self


def validate_curated_dataset_dict(raw_data: dict) -> CuratedDataset:
    """Validate raw JSON payload against all research-source and provenance rules."""
    return CuratedDataset.model_validate(raw_data)
