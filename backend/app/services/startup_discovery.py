from __future__ import annotations

from datetime import date, datetime, timezone
import hashlib
import json
import re
from functools import lru_cache
from pathlib import Path
from typing import Any, Optional
from urllib.parse import urljoin, urlparse

import httpx
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.config import settings
from app.models import (
    CandidateDiscoveryRun,
    CandidateProfile,
    Founder,
    PublicSignal,
    Startup,
)
from app.services.three_why_engine import (
    calculate_founder_matches_for_candidate,
    evaluate_contact_thesis,
)
from app.validation.source_validator import (
    EMAIL_REGEX,
    GENERIC_ROLE_EMAIL_PREFIXES,
    _validate_public_http_url,
)


AGGREGATOR_OR_SOCIAL_HOSTS = {
    "linkedin.com",
    "in.linkedin.com",
    "x.com",
    "twitter.com",
    "facebook.com",
    "instagram.com",
    "youtube.com",
    "youtu.be",
    "github.com",
    "github.io",
    "crunchbase.com",
    "tracxn.com",
    "pitchbook.com",
    "angel.co",
    "wellfound.com",
    "glassdoor.com",
    "glassdoor.co.in",
    "ambitionbox.com",
    "indeed.com",
    "in.indeed.com",
    "naukri.com",
    "foundit.in",
    "kaam.work",
    "hirist.tech",
    "internshala.com",
    "shine.com",
    "timesjobs.com",
    "unstop.com",
    "cutshort.io",
    "qureos.com",
    "tealhq.com",
    "onlyfrontendjobs.com",
    "remoterocketship.com",
    "instahyre.com",
    "ycombinator.com",
    "news.ycombinator.com",
    "wikipedia.org",
    "en.wikipedia.org",
    "inc42.com",
    "yourstory.com",
    "entrackr.com",
    "economictimes.indiatimes.com",
    "techcrunch.com",
    "seedtable.com",
    "businessesblaze.com",
    "automios.com",
    "builtin.com",
    "builtin.in",
    "reddit.com",
    "quora.com",
    "medium.com",
    "substack.com",
    "g2.com",
    "trustpilot.com",
    "topstartups.io",
    "failory.com",
    "growthlist.co",
    "startupfox.in",
    "startupintros.com",
    "indianstartupnews.com",
    "indianstartuptimes.com",
    "getlatka.com",
    "ipoplatform.com",
    "techiexpert.com",
    "techround.co.uk",
    "standout.work",
    "fundraisingfox.com",
    "dealroom.co",
    "startup.jobs",
    "jobalert.world",
    "ziprecruiter.in",
    "ziprecruiter.com",
    "techjobs.marsdd.com",
    "tal.club",
    "jobgether.com",
    "jobright.ai",
    "remoteok.com",
    "weworkremotely.com",
    "himalayas.app",
    "jooble.org",
    "careerjet.com",
    "jobsora.com",
    "natcap.in",
    "indianaicommunity.com",
    "unifygtm.com",
    "zoominfo.com",
    "apollo.io",
    "rocketreach.co",
    "signalhire.com",
    "cbinsights.com",
    "craft.co",
    "leadiq.com",
    "toptal.com",
    "50pros.com",
    "startups.gallery",
    "hnhiring.com",
    "upwork.com",
    "fiverr.com",
    "clutch.co",
    "goodfirms.co",
    "aizecs.com",
    "wavxsolutions.in",
    "kgt.solutions",
    "dgtlinnovations.in",
}

ATS_CAREERS_HOSTS = {
    "jobs.lever.co",
    "boards.greenhouse.io",
    "job-boards.greenhouse.io",
    "jobs.ashbyhq.com",
    "apply.workable.com",
    "app.careerpuck.com",
    "jobs.kula.ai",
    "wellfound.com",
    "tealhq.com",
    "qureos.com",
    "onlyfrontendjobs.com",
    "remoterocketship.com",
}

SECONDARY_STARTUP_SOURCE_HOSTS = {
    "500.co",
    "accel.com",
    "business-standard.com",
    "crunchbase.com",
    "dealroom.co",
    "economictimes.indiatimes.com",
    "e27.co",
    "entrackr.com",
    "inc42.com",
    "livemint.com",
    "moneycontrol.com",
    "nasscom.in",
    "peakxv.com",
    "pitchbook.com",
    "seedtable.com",
    "techcrunch.com",
    "techcircle.in",
    "techstars.com",
    "the-ken.com",
    "tracxn.com",
    "yourstory.com",
    "ycombinator.com",
}

_VERIFIED_GEMINI_CONFIGS: set[tuple[str, str]] = set()
DISCOVERY_SEARCH_STRATEGY_VERSION = 4

GENERIC_FOUNDER_NAMES = {
    "unknown",
    "n/a",
    "na",
    "none",
    "founder",
    "founders",
    "co-founder",
    "ceo",
    "leadership",
    "team",
    "admin",
}

VALID_SIGNAL_TYPES = {
    "product_launch",
    "funding",
    "hiring",
    "engineering_blog",
    "oss_release",
    "founder_post",
    "partnership",
}


class DiscoveryUnavailableError(Exception):
    """Raised when GEMINI_API_KEY or TAVILY_API_KEY is not configured."""


class DiscoveryUpstreamError(Exception):
    """Raised on upstream Gemini / Tavily API failure or rate limit."""

    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


# ---------------------------------------------------------------------------
# Strict Pydantic Schemas for Gemini Output Validation
# ---------------------------------------------------------------------------

class DiscoveredFounderDraft(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=140)
    role: Optional[str] = "Co-Founder"
    bio_summary: str = Field(..., min_length=4, max_length=1200)
    background_tags: list[str] = Field(default_factory=list)
    source_url: str
    email: Optional[str] = None
    email_source_url: Optional[str] = None
    linkedin_url: Optional[str] = None
    x_url: Optional[str] = None
    github_url: Optional[str] = None

    @model_validator(mode="after")
    def _normalize(self) -> "DiscoveredFounderDraft":
        self.role = (self.role or "Co-Founder").strip()[:120] or "Co-Founder"
        self.bio_summary = self.bio_summary.strip()[:580]
        return self


class DiscoveredSignalDraft(BaseModel):
    signal_type: str = "product_launch"
    title: str = Field(..., min_length=4, max_length=240)
    summary: str = Field(..., min_length=4, max_length=1200)
    signal_tags: list[str] = Field(default_factory=list)
    source_url: str
    source_published_at: Optional[str] = None
    is_hiring_signal: bool = False

    @model_validator(mode="after")
    def _normalize(self) -> "DiscoveredSignalDraft":
        self.summary = self.summary.strip()[:580]
        return self


class DiscoveredHiringRoleDraft(BaseModel):
    title: str = Field(..., min_length=2, max_length=180)
    location: Optional[str] = "India"
    source_url: str
    required_skills: list[str] = Field(default_factory=list)

    @model_validator(mode="after")
    def _normalize(self) -> "DiscoveredHiringRoleDraft":
        self.location = (self.location or "India").strip()[:100] or "India"
        return self


class DiscoveredStartupDraft(BaseModel):
    name: str = Field(..., min_length=2, max_length=160)
    website_url: str
    one_liner: str = Field(..., min_length=6, max_length=800)
    sector: Optional[str] = "Not stated in Tavily results"
    stage: Optional[str] = "Not stated in Tavily results"
    city: Optional[str] = "Not stated in Tavily results"
    careers_url: Optional[str] = None
    tech_stack_tags: list[str] = Field(default_factory=list)
    problem_tags: list[str] = Field(default_factory=list)
    is_explicitly_hiring: bool = False
    hiring_roles: list[DiscoveredHiringRoleDraft] = Field(default_factory=list)
    founders: list[DiscoveredFounderDraft] = Field(default_factory=list, max_length=5)
    signals: list[DiscoveredSignalDraft] = Field(default_factory=list, max_length=5)
    source_urls: list[str] = Field(..., min_length=1)

    @model_validator(mode="after")
    def _clean_fields(self) -> "DiscoveredStartupDraft":
        self.one_liner = self.one_liner.strip()[:380]
        self.sector = (self.sector or "Not stated in Tavily results").strip()[:100]
        self.stage = (self.stage or "Not stated in Tavily results").strip()[:50]
        self.city = (self.city or "Not stated in Tavily results").strip()[:80]
        self.website_url = _validate_public_http_url(self.website_url)
        if self.careers_url:
            try:
                self.careers_url = _validate_public_http_url(self.careers_url)
            except ValueError:
                self.careers_url = None
        valid_sources: list[str] = []
        for u in self.source_urls:
            try:
                valid_sources.append(_validate_public_http_url(u))
            except ValueError:
                continue
        if not valid_sources:
            valid_sources = [self.website_url]
        self.source_urls = valid_sources
        return self


class _RawStartupsEnvelope(BaseModel):
    startups: list[dict[str, Any]] = Field(default_factory=list)


class GeminiDiscoveredStartupsPayload(BaseModel):
    startups: list[DiscoveredStartupDraft] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# Normalization & Deduplication Helpers
# ---------------------------------------------------------------------------

def _normalize_host(url: str) -> str:
    try:
        host = (urlparse(url.strip()).hostname or "").lower()
    except Exception:
        return ""
    if host.startswith("www."):
        host = host[4:]
    return host


def _is_official_company_host(host: str) -> bool:
    if not host or "." not in host:
        return False
    if (
        host in AGGREGATOR_OR_SOCIAL_HOSTS
        or host in ATS_CAREERS_HOSTS
        or any(host.endswith(f".{careers_host}") for careers_host in ATS_CAREERS_HOSTS)
    ):
        return False
    return not any(host.endswith(f".{agg}") for agg in AGGREGATOR_OR_SOCIAL_HOSTS)


def _slugify(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.strip().lower()).strip("-")
    return slug[:110] or "startup"


def _norm_company_name(name: str) -> str:
    cleaned = re.sub(r"\([^)]*\)", "", name.lower())
    cleaned = re.sub(r"\b(?:pvt|ltd|inc|labs|technologies|tech|ai|hq|india)\b", "", cleaned)
    return re.sub(r"[^a-z0-9]+", "", cleaned)


def _parse_iso_date(raw: Optional[str], max_date: date) -> Optional[date]:
    if not raw:
        return None
    text = raw.strip()[:10]
    try:
        parsed = date.fromisoformat(text)
    except ValueError:
        return None
    if parsed > max_date:
        return None
    return parsed


def build_profile_signature(candidate: CandidateProfile) -> str:
    payload = {
        "discovery_search_strategy_version": DISCOVERY_SEARCH_STRATEGY_VERSION,
        "headline": candidate.headline,
        "location": candidate.location,
        "skills": sorted(s.lower() for s in (candidate.extracted_skills or [])),
        "domain_interests": sorted(s.lower() for s in (candidate.extracted_domain_interests or [])),
        "tech_interests": sorted(s.lower() for s in (candidate.technical_interests or [])),
        "industries": sorted(s.lower() for s in (candidate.target_industries or [])),
        "goals": sorted(s.lower() for s in (candidate.stated_goals or [])),
        "stated_interests": sorted(s.lower() for s in (candidate.stated_interests or [])),
        "preferred_locations": sorted(s.lower() for s in (candidate.preferred_locations or [])),
        "stages": sorted(s.lower() for s in (candidate.target_stages or [])),
        "proofs": sorted(
            (
                p.proof_type,
                p.title.lower(),
                (p.description or "").lower(),
                tuple(sorted(t.lower() for t in (p.tech_tags or []))),
                tuple(sorted(t.lower() for t in (p.domain_tags or []))),
            )
            for p in candidate.proofs
        ),
    }
    encoded = json.dumps(payload, sort_keys=True).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def _existing_startup_index(db: Session) -> dict[str, Any]:
    rows = list(db.scalars(select(Startup).where(Startup.is_synthetic_fixture.is_(False))).all())
    by_host: dict[str, Startup] = {}
    by_slug: dict[str, Startup] = {}
    by_norm_name: dict[str, Startup] = {}
    for st in rows:
        host = _normalize_host(st.website_url)
        if host:
            by_host[host] = st
        by_slug[st.slug.lower()] = st
        norm = _norm_company_name(st.name)
        if norm:
            by_norm_name[norm] = st
    return {"rows": rows, "by_host": by_host, "by_slug": by_slug, "by_norm_name": by_norm_name}


def _find_duplicate_startup(
    index: dict[str, Any],
    *,
    name: str,
    website_url: str,
) -> Optional[Startup]:
    host = _normalize_host(website_url)
    if host and host in index["by_host"]:
        return index["by_host"][host]
    slug = _slugify(name)
    if slug in index["by_slug"]:
        return index["by_slug"][slug]
    norm = _norm_company_name(name)
    if norm and norm in index["by_norm_name"]:
        return index["by_norm_name"][norm]
    return None


@lru_cache(maxsize=1)
def _load_startup_source_catalogue() -> dict[str, Any]:
    catalogue_path = Path(__file__).resolve().parents[1] / "data" / "startup_source_catalogue.json"
    catalogue = json.loads(catalogue_path.read_text(encoding="utf-8"))
    if not isinstance(catalogue, dict) or not isinstance(catalogue.get("records"), list):
        raise RuntimeError("The trusted startup source catalogue has an invalid structure.")
    return catalogue


def _catalogue_normalize_text(value: str) -> str:
    return re.sub(r"[^a-z0-9+#]+", " ", value.casefold()).strip()


def _catalogue_term_matches(term: str, normalized_text: str) -> bool:
    normalized_term = _catalogue_normalize_text(term)
    if len(normalized_term) < 3:
        return False
    return f" {normalized_term} " in f" {normalized_text} "


def _catalogue_source_references(
    record: dict[str, Any],
    sources_by_id: dict[str, dict[str, Any]],
) -> list[dict[str, str]]:
    source = sources_by_id.get(str(record.get("source_id") or ""), {})
    source_name = str(source.get("name") or record.get("source_id") or "Trusted catalogue")
    source_url = str(record.get("source_url") or source.get("url") or "")
    return [{"name": source_name, "url": source_url}] if source_url else []


def _merge_catalogue_company_records(
    catalogue: dict[str, Any],
) -> list[dict[str, Any]]:
    sources_by_id = {
        str(source.get("id") or ""): source
        for source in catalogue.get("sources", [])
        if isinstance(source, dict)
    }
    merged_by_name: dict[str, dict[str, Any]] = {}
    for raw_record in catalogue.get("records", []):
        if not isinstance(raw_record, dict) or raw_record.get("entity_type") != "startup":
            continue
        name = str(raw_record.get("name") or "").strip()
        key = _norm_company_name(name)
        if not name or not key:
            continue
        record = dict(raw_record)
        record["catalogue_sources"] = _catalogue_source_references(record, sources_by_id)
        current = merged_by_name.get(key)
        if current is None:
            merged_by_name[key] = record
            continue

        known_sources = {
            str(source.get("url") or "")
            for source in current.get("catalogue_sources", [])
        }
        current["catalogue_sources"].extend(
            source
            for source in record["catalogue_sources"]
            if source["url"] not in known_sources
        )
        for field in ("description", "industry", "location", "website_url"):
            if not current.get(field) and record.get(field):
                current[field] = record[field]
        if len(name) > len(str(current.get("name") or "")) and record.get("description"):
            current["name"] = name
    return list(merged_by_name.values())


def _rank_startup_catalogue_for_candidate(
    *,
    candidate: CandidateProfile,
    catalogue: dict[str, Any],
    existing_index: dict[str, Any],
) -> tuple[list[dict[str, Any]], list[str], dict[str, int], int]:
    skills = list(candidate.extracted_skills or [])
    project_terms: list[str] = []
    for proof in candidate.proofs:
        if proof.proof_type == "skill":
            continue
        project_terms.extend(proof.tech_tags or [])
        project_terms.extend(proof.domain_tags or [])

    profile_context = " ".join(
        skills
        + list(candidate.technical_interests or [])
        + list(candidate.extracted_domain_interests or [])
        + list(candidate.target_industries or [])
        + project_terms
        + [candidate.headline or ""]
    ).casefold()
    if any(term in profile_context for term in ("llm", "inference", "pytorch", "vllm", "rag", "ai infrastructure")):
        focus_terms = [
            "AI infrastructure", "LLM", "RAG", "inference", "GPU", "foundation model",
            "agentic AI", "speech AI", "voice AI", "developer tools", "developer API", "backend",
        ]
    elif any(term in profile_context for term in ("typescript", "react", "vue", "frontend", "front end")):
        focus_terms = [
            "developer tools", "developer API", "SaaS", "web application",
            "full stack", "product engineering", "fintech infrastructure", "banking infrastructure",
        ]
    else:
        focus_terms = []

    industry_terms = [
        _catalogue_normalize_text(value)
        for value in (candidate.target_industries or []) + (candidate.extracted_domain_interests or [])
        if _catalogue_normalize_text(value)
    ]

    preferred_locations: list[str] = []
    for value in candidate.preferred_locations or []:
        for location in re.split(r",|/|;|\bremote\b", value, flags=re.IGNORECASE):
            normalized_location = _catalogue_normalize_text(location)
            if normalized_location and normalized_location not in {"india", "in", "anywhere", "worldwide"}:
                preferred_locations.append(normalized_location)
    ranked: list[dict[str, Any]] = []
    skipped_existing: list[str] = []
    relevant_by_source: dict[str, int] = {}
    relevant_company_count = 0
    for record in _merge_catalogue_company_records(catalogue):
        company_text = " ".join(
            str(record.get(field) or "")
            for field in ("name", "description", "industry", "location")
        )
        normalized_text = _catalogue_normalize_text(company_text)
        skill_matches = [skill for skill in skills if _catalogue_term_matches(skill, normalized_text)]
        project_matches = [
            term for term in dict.fromkeys(project_terms)
            if term and _catalogue_term_matches(term, normalized_text)
        ]
        industry_matches = [
            term for term in dict.fromkeys(industry_terms)
            if term and _catalogue_term_matches(term, normalized_text)
        ]
        focus_matches = [
            term for term in focus_terms
            if _catalogue_term_matches(term, normalized_text)
        ]
        location_match = any(
            location and location not in {"remote", "india", "anywhere", "worldwide"}
            and _catalogue_term_matches(location, normalized_text)
            for location in preferred_locations
        )
        score = (
            5 * len(skill_matches)
            + 3 * len(project_matches)
            + 2 * len(industry_matches)
            + 2 * len(focus_matches)
            + int(location_match)
        )
        if score < 2:
            continue

        relevant_company_count += 1
        for source in record.get("catalogue_sources", []):
            source_name = str(source.get("name") or "Trusted catalogue")
            relevant_by_source[source_name] = relevant_by_source.get(source_name, 0) + 1

        reasons: list[str] = []
        if skill_matches:
            reasons.append(f"matches your skills: {', '.join(skill_matches[:3])}")
        if project_matches:
            reasons.append(f"overlaps with project evidence: {', '.join(project_matches[:3])}")
        matched_focus = list(dict.fromkeys(focus_matches + industry_matches))
        if matched_focus:
            reasons.append(f"aligns with target areas: {', '.join(matched_focus[:3])}")
        if location_match:
            reasons.append("listed location matches a preferred location")
        if not reasons:
            reasons.append("matches your candidate profile's target areas")

        duplicate = _find_duplicate_startup(
            existing_index,
            name=str(record["name"]),
            website_url=str(record.get("website_url") or ""),
        )
        if duplicate is not None:
            skipped_existing.append(duplicate.name)
            continue

        sources = list(record.get("catalogue_sources") or [])
        primary_source = sources[0] if sources else {"name": "Trusted catalogue", "url": ""}
        description = str(record.get("description") or "").strip()
        if not description:
            description = (
                f"Listed in {primary_source['name']}; no product description was present "
                "in the catalogue entry."
            )
        ranked.append({
            **record,
            "source_title": str(record.get("source_title") or record["name"]),
            "source_url": str(primary_source.get("url") or ""),
            "source_snippet": description[:400],
            "source_kind": "trusted_catalogue",
            "verification_status": "needs_verification",
            "verification_reason": (
                "Catalogue match only; official company evidence has not yet been verified."
            ),
            "verification_urls": [],
            "relevance_score": score,
            "relevance_reason": "; ".join(reasons) + ".",
            "supporting_sources": [],
        })

    ranked.sort(
        key=lambda item: (-int(item["relevance_score"]), str(item["name"]).casefold())
    )
    return ranked[:12], sorted(set(skipped_existing)), relevant_by_source, relevant_company_count


# ---------------------------------------------------------------------------
# Gemini & Tavily HTTP Clients (server-side only)
# ---------------------------------------------------------------------------

def _provider_error_detail(resp: httpx.Response, api_key: str) -> str:
    try:
        body = resp.json()
    except ValueError:
        body = {}
    if not isinstance(body, dict):
        return ""
    error = body.get("error")
    if isinstance(error, dict):
        message = error.get("message")
    else:
        message = body.get("detail") or body.get("message") or error
    detail = str(message or "").replace(api_key, "[redacted]").strip()
    return detail[:300]


def _raise_provider_http_error(provider: str, resp: httpx.Response, api_key: str) -> None:
    status_code = resp.status_code
    detail = _provider_error_detail(resp, api_key)
    if status_code == 401:
        reason = "authentication failed"
        api_status = 502
    elif status_code == 403:
        reason = "permission denied"
        api_status = 502
    elif status_code == 429:
        reason = "rate limit or quota reached"
        api_status = 429
    elif status_code == 404:
        reason = "resource or model unavailable"
        api_status = 503
    elif status_code in {408, 504}:
        reason = "request timed out"
        api_status = 504
    elif status_code >= 500:
        reason = "provider temporarily unavailable"
        api_status = 503
    else:
        reason = "request rejected"
        api_status = 502
    suffix = f" Provider detail: {detail}" if detail else ""
    raise DiscoveryUpstreamError(
        f"{provider} returned HTTP {status_code}: {reason}.{suffix}",
        status_code=api_status,
    )


def verify_gemini_model(*, gemini_key: str) -> str:
    model = settings.gemini_model.strip()
    if not model:
        raise DiscoveryUnavailableError("Set GEMINI_MODEL to a Gemini model that supports generateContent.")
    credential_fingerprint = hashlib.sha256(gemini_key.encode("utf-8")).hexdigest()
    verification_key = (model, credential_fingerprint)
    if verification_key in _VERIFIED_GEMINI_CONFIGS:
        return model
    endpoint = f"{settings.gemini_base_url.rstrip('/')}/v1beta/models/{model}"
    try:
        resp = httpx.get(endpoint, params={"key": gemini_key}, timeout=15.0)
    except httpx.TimeoutException as exc:
        raise DiscoveryUpstreamError("Gemini model verification timed out.", status_code=504) from exc
    except httpx.RequestError as exc:
        raise DiscoveryUpstreamError(
            f"Gemini model verification network error: {type(exc).__name__}.",
            status_code=502,
        ) from exc
    if resp.status_code >= 400:
        _raise_provider_http_error(
            f"Gemini model {model} verification",
            resp,
            gemini_key,
        )
    try:
        metadata = resp.json()
    except ValueError as exc:
        raise DiscoveryUpstreamError("Gemini returned invalid model metadata.", status_code=502) from exc
    methods = metadata.get("supportedGenerationMethods", []) if isinstance(metadata, dict) else []
    if "generateContent" not in methods:
        supported = ", ".join(str(method) for method in methods) or "none reported"
        raise DiscoveryUpstreamError(
            f"Gemini model {model} does not support generateContent (supported: {supported}). "
            "Choose a compatible GEMINI_MODEL.",
            status_code=503,
        )
    _VERIFIED_GEMINI_CONFIGS.add(verification_key)
    return model


def _assert_discovery_keys_configured() -> tuple[str, str]:
    gemini_key = (settings.gemini_api_key or "").strip()
    tavily_key = (settings.tavily_api_key or "").strip()
    if not tavily_key:
        raise DiscoveryUnavailableError(
            "Live startup discovery requires TAVILY_API_KEY configured in backend/.env. "
            "Gemini enrichment is optional; curated startup matches remain available."
        )
    return gemini_key, tavily_key


def _strip_json_fences(raw_text: str) -> str:
    cleaned = raw_text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    return cleaned.strip()


def _extract_json_object(raw_text: str) -> Any:
    cleaned = _strip_json_fences(raw_text)
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        first_obj = cleaned.find("{")
        last_obj = cleaned.rfind("}")
        if first_obj != -1 and last_obj > first_obj:
            return json.loads(cleaned[first_obj : last_obj + 1])
        first_arr = cleaned.find("[")
        last_arr = cleaned.rfind("]")
        if first_arr != -1 and last_arr > first_arr:
            return json.loads(cleaned[first_arr : last_arr + 1])
        raise


def _call_gemini_json(
    *,
    gemini_key: str,
    prompt: str,
    schema_cls: type[BaseModel],
    timeout_seconds: float = 25.0,
) -> tuple[BaseModel, str]:
    model = settings.gemini_model.strip()
    endpoint = f"{settings.gemini_base_url.rstrip('/')}/v1beta/models/{model}:generateContent"
    gen_config: dict[str, Any] = {"temperature": 0.1, "maxOutputTokens": 2500}
    if not model.startswith("gemma"):
        gen_config["responseMimeType"] = "application/json"
    try:
        resp = httpx.post(
            endpoint,
            params={"key": gemini_key},
            json={
                "contents": [{"parts": [{"text": prompt}]}],
                "generationConfig": gen_config,
            },
            timeout=timeout_seconds,
        )
    except httpx.TimeoutException as exc:
        raise DiscoveryUpstreamError("Gemini generateContent request timed out.", status_code=504) from exc
    except httpx.RequestError as exc:
        raise DiscoveryUpstreamError(
            f"Gemini generateContent network error: {type(exc).__name__}.",
            status_code=502,
        ) from exc
    if resp.status_code >= 400:
        _raise_provider_http_error(f"Gemini generateContent ({model})", resp, gemini_key)

    try:
        data = resp.json()
        raw_text = data["candidates"][0]["content"]["parts"][0]["text"]
        parsed = _extract_json_object(raw_text)
        if isinstance(parsed, list) and schema_cls is _RawStartupsEnvelope:
            parsed = {"startups": parsed}
        validated = schema_cls.model_validate(parsed)
    except (KeyError, IndexError, TypeError, ValueError) as exc:
        raise DiscoveryUpstreamError(
            f"Gemini model {model} returned invalid structured JSON ({type(exc).__name__}).",
            status_code=502,
        ) from exc
    return validated, model


def _tavily_search(
    *,
    tavily_key: str,
    query: str,
    max_results: int,
    exclude_domains: Optional[list[str]] = None,
) -> list[dict[str, Any]]:
    endpoint = f"{settings.tavily_base_url.rstrip('/')}/search"
    payload: dict[str, Any] = {
        "api_key": tavily_key,
        "query": query,
        "search_depth": "basic",
        "max_results": max(1, min(5, max_results)),
        "include_answer": False,
        "include_raw_content": False,
    }
    if exclude_domains:
        payload["exclude_domains"] = exclude_domains
    try:
        resp = httpx.post(
            endpoint,
            json=payload,
            timeout=18.0,
        )
    except httpx.TimeoutException as exc:
        raise DiscoveryUpstreamError("Tavily search request timed out.", status_code=504) from exc
    except httpx.RequestError as exc:
        raise DiscoveryUpstreamError(f"Tavily network error: {type(exc).__name__}", status_code=502) from exc

    if resp.status_code >= 400:
        _raise_provider_http_error("Tavily search", resp, tavily_key)
    try:
        data = resp.json()
    except ValueError as exc:
        raise DiscoveryUpstreamError("Tavily returned invalid search JSON.", status_code=502) from exc
    return list(data.get("results") or [])


def _tavily_extract(
    *,
    tavily_key: str,
    urls: list[str],
) -> tuple[dict[str, str], Optional[str]]:
    """Inspect top official startup pages via Tavily Extract; returns {url: content}."""
    if not urls:
        return {}, None
    endpoint = f"{settings.tavily_base_url.rstrip('/')}/extract"
    try:
        resp = httpx.post(
            endpoint,
            json={
                "api_key": tavily_key,
                "urls": urls[: max(0, settings.discovery_max_extract_urls)],
            },
            timeout=20.0,
        )
    except httpx.TimeoutException:
        return {}, "Tavily extract request timed out."
    except httpx.RequestError as exc:
        return {}, f"Tavily extract network error: {type(exc).__name__}."
    if resp.status_code >= 400:
        try:
            _raise_provider_http_error("Tavily extract", resp, tavily_key)
        except DiscoveryUpstreamError as exc:
            return {}, exc.message
    try:
        data = resp.json()
    except ValueError:
        return {}, "Tavily extract returned invalid JSON."
    extracted: dict[str, str] = {}
    for item in data.get("results") or []:
        url = item.get("url")
        content = item.get("raw_content") or item.get("content") or ""
        if url and content:
            extracted[str(url)] = str(content)[:4500]
    return extracted, None


def _is_secondary_startup_source(host: str) -> bool:
    return any(host == trusted or host.endswith(f".{trusted}") for trusted in SECONDARY_STARTUP_SOURCE_HOSTS)


def _company_name_from_result(title: str, url: str) -> Optional[str]:
    title = re.sub(r"\s+", " ", title).strip()
    if not title:
        return None
    if re.search(
        r"\b(?:engineer|developer|designer|analyst|manager|architect|consultant|intern)\b"
        r".{0,45}\b(?:at|@|in)\s+[A-Z]",
        title,
        re.IGNORECASE,
    ):
        return None
    title = re.split(r"\s+[|]\s+", title, maxsplit=1)[0].strip()
    title = re.sub(
        r"\s+[—–-]\s+(?:Inc42|YourStory|Entrackr|TechCrunch|The Ken|Economic Times|"
        r"Business Standard|Moneycontrol|TechCircle|Livemint).*$",
        "",
        title,
        flags=re.IGNORECASE,
    ).strip()
    title = re.sub(r"^(?:company|startup)\s+(?:profile|spotlight)\s*:\s*", "", title, flags=re.IGNORECASE)
    if ":" in title:
        prefix, suffix = title.split(":", 1)
        if prefix.casefold() in {"company profile", "startup profile", "funding alert", "startup spotlight"}:
            title = suffix.strip()

    reject_patterns = (
        r"^(?:top\b|best\b|how to|why |what is|indian startup|startup ecosystem|"
        r"funding report|funding tracker|jobs? in|hiring|career guide|developer jobs)",
        r"\b(?:jobs? in|job openings|career guide|salary guide|top \d+|best \d+|"
        r"startup ecosystem|funding report|funding tracker|market map|"
        r"startups? (?:in|for|to watch|funded by)|companies (?:in|for|to watch))\b",
    )
    if any(re.search(pattern, title, re.IGNORECASE) for pattern in reject_patterns):
        return None

    title = re.split(
        r"\s+(?:raises?|raised|secures?|announces?|announced|launches?|launched|"
        r"unveils?|acquires?|acquired|introduces?|partners?\s+with|to\s+raise)\b",
        title,
        maxsplit=1,
        flags=re.IGNORECASE,
    )[0].strip(" -–—:|")
    title = re.split(
        r"\s+(?:TypeScript|React|Vue|Python|FastAPI|"
        r"platform|workspace|developer tools|product|software|engineering blog|blog|news)\b",
        title,
        maxsplit=1,
        flags=re.IGNORECASE,
    )[0].strip(" -:|")
    title = re.sub(r"^(?:indian|india's|india-based)\s+", "", title, flags=re.IGNORECASE)
    if len(title) < 2 or len(title) > 90 or len(title.split()) > 8:
        return None
    if re.search(r"\b(?:startups?|companies|founders?|funding|report|news|roundup|directory)\b", title, re.IGNORECASE):
        return None

    if len(title.split()) == 1 and title.casefold() in {"startup", "company", "technology", "business"}:
        return None
    return title


def _candidate_company_name_matches(name: str, hit: dict[str, Any]) -> bool:
    name_norm = _norm_company_name(name)
    corpus = " ".join(
        (
            str(hit.get("title") or ""),
            str(hit.get("content") or ""),
            str(hit.get("url") or ""),
        )
    )
    corpus_norm = _norm_company_name(corpus)
    if len(name_norm) >= 4 and name_norm in corpus_norm:
        return True
    tokens = {
        token.casefold()
        for token in re.findall(r"[A-Za-z0-9]+", name)
        if len(token) >= 4 and token.casefold() not in {"company", "startup", "india", "limited"}
    }
    return any(token in corpus.casefold() for token in tokens)


def _company_host_matches_name(name: str, host: str) -> bool:
    normalized_name = _norm_company_name(name)
    normalized_host = _norm_company_name(host)
    if len(normalized_name) < 4 or len(normalized_host) < 4:
        return False
    return normalized_name in normalized_host or normalized_host in normalized_name


def _has_company_product_evidence(hit: dict[str, Any]) -> bool:
    evidence = f"{hit.get('title') or ''} {hit.get('content') or ''}"
    if re.search(r"\b(?:package|library|documentation|docs|tutorial|course)\b", evidence, re.IGNORECASE) and not re.search(
        r"\b(?:company|startup|about us|our product|our platform|founded|team)\b",
        evidence,
        re.IGNORECASE,
    ):
        return False
    has_product = re.search(
        r"\b(?:product|platform|software|api|saas|developer tools|application|tooling|"
        r"inference|infrastructure|foundation models?|model deployment|router|sdk|engine|"
        r"security|scientific ai)\b",
        evidence,
        re.IGNORECASE,
    )
    has_company_activity = re.search(
        r"\b(?:company|startup|founded|about us|our product|our platform|"
        r"we build|we develop|we provide|we are building|we are developing|we are creating|"
        r"builds?|develops?|provides?|offers?|"
        r"launch(?:es|ed)?|creates?|powers?|enables?)\b|"
        r"\b(?:is|are)\s+(?:a\s+)?(?:company|startup)\s+"
        r"(?:building|developing|providing|offering)\b",
        evidence,
        re.IGNORECASE,
    )
    return bool(has_product and has_company_activity)


def _build_potential_company_leads(
    *,
    raw_hits: list[dict[str, Any]],
    diagnostics: list[dict[str, Any]],
    candidate: CandidateProfile,
    existing_index: dict[str, Any],
) -> list[dict[str, Any]]:
    diagnostics_by_source: dict[tuple[str, str], dict[str, Any]] = {}
    for item in diagnostics:
        key = (str(item.get("query") or ""), str(item.get("url") or ""))
        diagnostics_by_source.setdefault(key, item)
    profile_text = " ".join(
        (candidate.extracted_skills or [])
        + (candidate.technical_interests or [])
        + (candidate.extracted_domain_interests or [])
        + (candidate.target_industries or [])
    ).casefold()
    leads_by_name: dict[str, dict[str, Any]] = {}
    hard_rejections = {
        "job_listing_or_career_advice",
        "company_careers_or_job_listing_page",
        "third_party_careers_platform",
        "personal_resume_or_portfolio",
        "event_or_conference_result",
        "software_services_agency_not_startup",
        "editorial_or_educational_page_without_company_evidence",
        "software_package_or_documentation",
    }

    for hit in raw_hits:
        host = str(hit.get("host") or "")
        url = str(hit.get("url") or "")
        reason = _candidate_company_source_rejection_reason(
            str(hit.get("title") or ""),
            url,
            str(hit.get("content") or ""),
        )
        official_source = _is_official_company_host(host)
        secondary_source = _is_secondary_startup_source(host)
        if reason in hard_rejections or not (official_source or secondary_source):
            continue
        name = _company_name_from_result(str(hit.get("title") or ""), url)
        if not name:
            continue

        duplicate = _find_duplicate_startup(existing_index, name=name, website_url=url)
        diagnostic = diagnostics_by_source.get((str(hit.get("query") or ""), url))
        if duplicate is not None:
            if diagnostic is not None:
                diagnostic["accepted"] = False
                diagnostic["rejection_reason"] = "already_in_existing_database"
                diagnostic["candidate_name"] = duplicate.name
            continue

        key = _norm_company_name(name)
        if not key:
            continue
        lead = leads_by_name.get(key)
        if lead is None:
            lead = {
                "name": name,
                "source_title": str(hit.get("title") or name)[:200],
                "source_url": url,
                "source_snippet": str(hit.get("content") or "")[:400],
                "source_kind": "official" if official_source else "secondary",
                "supporting_sources": [],
                "verification_status": "needs_verification",
                "verification_reason": "No matching official company source has been verified yet.",
                "verification_urls": [],
                "_rank": 0,
            }
            leads_by_name[key] = lead
        source = {
            "title": str(hit.get("title") or "")[:200],
            "url": url,
            "snippet": str(hit.get("content") or "")[:400],
            "kind": "official" if official_source else "secondary",
        }
        if not any(item["url"] == url for item in lead["supporting_sources"]):
            lead["supporting_sources"].append(source)
        if official_source and lead["source_kind"] != "official":
            lead.update(
                source_title=source["title"],
                source_url=url,
                source_snippet=source["snippet"],
                source_kind="official",
            )
        text = f"{hit.get('title') or ''} {hit.get('content') or ''}".casefold()
        lead["_rank"] += (10 if official_source else 4) + sum(
            1 for term in set(re.findall(r"[a-z0-9+#.]{3,}", profile_text)) if term in text
        )
        if diagnostic is not None:
            diagnostic["accepted"] = True
            diagnostic["rejection_reason"] = None
            diagnostic["candidate_name"] = name
            diagnostic["verification_status"] = "needs_verification"

    leads = sorted(
        leads_by_name.values(),
        key=lambda item: (-int(item["_rank"]), str(item["name"]).casefold()),
    )
    for hit in raw_hits:
        diagnostic = diagnostics_by_source.get(
            (str(hit.get("query") or ""), str(hit.get("url") or ""))
        )
        if diagnostic is None or diagnostic["accepted"] or diagnostic["rejection_reason"]:
            continue
        reason = hit.get("source_rejection_reason")
        diagnostic["rejection_reason"] = reason or "company_name_not_identified"
        diagnostic["accepted"] = False
    for lead in leads:
        lead.pop("_rank", None)
    return leads[:10]


def _verify_potential_company_leads(
    *,
    tavily_key: str,
    leads: list[dict[str, Any]],
    max_companies: int = 3,
) -> tuple[
    list[dict[str, Any]],
    list[dict[str, Any]],
    list[dict[str, Any]],
    list[dict[str, Any]],
    int,
]:
    verified: list[dict[str, Any]] = []
    verification_diagnostics: list[dict[str, Any]] = []
    verification_queries: list[dict[str, Any]] = []
    raw_result_count = 0
    seen_company_hosts: dict[str, str] = {}

    company_limit = max(1, min(3, max_companies))
    for lead in leads[:company_limit]:
        name = str(lead["name"])
        query = f"{name} official website product about team recent announcement"
        results = _tavily_search(
            tavily_key=tavily_key,
            query=query,
            max_results=settings.discovery_tavily_max_results_per_query,
        )
        raw_result_count += len(results)
        accepted_hits: list[dict[str, Any]] = []
        seen_urls: set[str] = set()
        for item in results:
            url = str(item.get("url") or "").strip()
            title = str(item.get("title") or "").strip()[:200]
            snippet = str(item.get("content") or "").strip()[:400]
            host = _normalize_host(url)
            diagnostic = {
                "stage": "verification",
                "company_name": name,
                "query": query,
                "title": title,
                "domain": host,
                "url": url[:1000],
                "snippet": snippet,
                "accepted": False,
                "rejection_reason": None,
            }
            verification_diagnostics.append(diagnostic)
            if not url:
                diagnostic["rejection_reason"] = "missing_url"
                continue
            try:
                _validate_public_http_url(url)
            except ValueError:
                diagnostic["rejection_reason"] = "invalid_or_non_public_url"
                continue
            if url in seen_urls:
                diagnostic["rejection_reason"] = "duplicate_url"
                continue
            seen_urls.add(url)
            if not _is_official_company_host(host):
                diagnostic["rejection_reason"] = "secondary_source_not_official"
                continue
            source_rejection_reason = _candidate_company_source_rejection_reason(title, url, str(item.get("content") or ""))
            if source_rejection_reason:
                diagnostic["rejection_reason"] = source_rejection_reason
                continue
            if not _company_host_matches_name(name, host):
                diagnostic["rejection_reason"] = "official_domain_does_not_match_company_name"
                continue
            owner = seen_company_hosts.get(host)
            if owner is not None and owner != _norm_company_name(name):
                diagnostic["rejection_reason"] = "duplicate_company_domain"
                continue
            hit = {
                "query": query,
                "title": title,
                "url": url,
                "host": host,
                "published_date": item.get("published_date"),
                "content": str(item.get("content") or "")[:900],
                "candidate_source_eligible": True,
            }
            if not _candidate_company_name_matches(name, hit):
                diagnostic["rejection_reason"] = "company_identity_not_confirmed"
                continue
            if not _has_company_product_evidence(hit):
                diagnostic["rejection_reason"] = "official_source_lacks_product_or_company_details"
                continue
            diagnostic["accepted"] = True
            accepted_hits.append(hit)
            seen_company_hosts[host] = _norm_company_name(name)

        if accepted_hits:
            lead["verification_status"] = "verified"
            lead["verification_reason"] = "Official company source matches the company name and describes its product or business."
            lead["verification_urls"] = [hit["url"] for hit in accepted_hits]
            lead["official_hits"] = accepted_hits
            verified.append(lead)
        else:
            reasons = {str(item["rejection_reason"]) for item in verification_diagnostics if item["company_name"] == name}
            if not results:
                reason = "The targeted search returned no results."
            elif "company_identity_not_confirmed" in reasons:
                reason = "Search results did not confirm an official domain for this company."
            elif "official_source_lacks_product_or_company_details" in reasons:
                reason = "An official-looking page was found, but it did not describe the company or product."
            else:
                reason = "No matching official company website or product evidence was found."
            lead["verification_status"] = "needs_verification"
            lead["verification_reason"] = reason
            lead["verification_urls"] = [
                str(item["url"])
                for item in verification_diagnostics
                if item["company_name"] == name and item["url"]
            ]
        verification_queries.append(
            {
                "company_name": name,
                "query": query,
                "raw_result_count": len(results),
                "verified": bool(accepted_hits),
            }
        )

    for lead in leads[company_limit:]:
        lead["verification_status"] = "not_checked_candidate_limit"
        lead["verification_reason"] = (
            f"This result was outside the {company_limit}-company verification limit for this run."
        )
    return verified, leads, verification_queries, verification_diagnostics, raw_result_count


# ---------------------------------------------------------------------------
# Stage 1: Candidate-Specific Query Generation (Gemini)
# ---------------------------------------------------------------------------

def _build_candidate_summary_for_prompt(candidate: CandidateProfile) -> dict[str, Any]:
    proofs_summary = []
    for p in candidate.proofs[:6]:
        if p.proof_type == "skill":
            continue
        proofs_summary.append(
            {
                "type": p.proof_type,
                "title": p.title,
                "tech_tags": p.tech_tags[:6],
                "summary": (p.description or "")[:220],
                "impact": (p.impact_note or "")[:160],
            }
        )
    return {
        "headline": candidate.headline,
        "location": candidate.location,
        "preferred_locations": candidate.preferred_locations,
        "extracted_skills": (candidate.extracted_skills or [])[:16],
        "extracted_domain_interests": candidate.extracted_domain_interests or [],
        "technical_interests": candidate.technical_interests or [],
        "target_industries": candidate.target_industries or [],
        "stated_goals": candidate.stated_goals or [],
        "stated_interests": candidate.stated_interests or [],
        "target_stages": candidate.target_stages or [],
        "key_projects_and_experience": proofs_summary,
    }


def build_deterministic_candidate_queries(
    candidate: CandidateProfile,
    max_queries: int,
) -> list[str]:
    """Build three short searches from profile skill clusters, industries and location."""
    profile_terms = " ".join(
        (candidate.extracted_skills or [])
        + (candidate.technical_interests or [])
        + (candidate.extracted_domain_interests or [])
        + (candidate.target_industries or [])
        + [candidate.headline or ""]
        + [tag for proof in candidate.proofs for tag in (proof.tech_tags or [])]
    ).casefold()
    location = next(
        (
            value.strip()
            for value in (candidate.preferred_locations or [])
            if value and value.strip()
        ),
        (candidate.location or "").strip(),
    )
    location_suffix = ""
    if location and location.casefold() not in {"india", "in"}:
        if location.casefold() in {"remote", "anywhere", "worldwide"}:
            location_suffix = " for remote teams"
        else:
            location_name = re.sub(r"\s*,?\s*india\b", "", location, flags=re.IGNORECASE).strip(" ,")
            if location_name:
                location_suffix = f" in {location_name}"

    skills = [
        skill.strip()
        for skill in (
            [tag for proof in candidate.proofs for tag in (proof.tech_tags or [])]
            + (candidate.extracted_skills or [])
            + (candidate.technical_interests or [])
        )
        if skill and skill.strip()
    ]
    target_industry = next(
        (
            value.strip()
            for value in (candidate.target_industries or []) + (candidate.extracted_domain_interests or [])
            if value and value.strip()
        ),
        "",
    )

    if any(term in profile_terms for term in ("llm", "inference", "ai infrastructure", "rag", "pytorch")):
        cluster = " ".join(
            [
                skill
                for skill in skills
                if skill.casefold() in {"python", "fastapi", "vllm", "pytorch", "rag", "llm"}
            ][:2]
        )
        market = "Indian"
        topics = [
            f"{market} AI infrastructure and LLM startups {cluster}{location_suffix}",
            f"{market} startups building RAG, inference and AI developer tools {target_industry}{location_suffix}",
            f"{market} AI companies building APIs and backend products {cluster}{location_suffix}",
        ]
    elif any(term in profile_terms for term in ("typescript", "react", "frontend", "developer tools")):
        cluster = " ".join(
            [
                skill
                for skill in skills
                if skill.casefold() in {"typescript", "react", "vue", "graphql", "javascript"}
            ][:2]
        )
        market = "Indian"
        topics = [
            f"{market} developer tools and API startups {cluster}{location_suffix}",
            f"{market} SaaS startups building developer-facing products {target_industry}{location_suffix}",
            f"{market} product companies using React and TypeScript{location_suffix}",
        ]
    else:
        industry = target_industry or "technology"
        cluster = " ".join(skills[:2])
        market = "Indian"
        topics = [
            f"{market} {industry} startups {cluster}{location_suffix}",
            f"{market} startups building {industry} products{location_suffix}",
            f"{market} product companies using {cluster}{location_suffix}",
        ]

    count = max(1, min(3, max_queries))
    return [" ".join(query.split())[:180] for query in topics[:count]]


# ---------------------------------------------------------------------------
# Stage 2: Initial Tavily search and potential-company collection
# ---------------------------------------------------------------------------

def _collect_search_and_extract_evidence(
    *,
    tavily_key: str,
    queries: list[str],
    existing_index: dict[str, Any],
) -> tuple[list[dict[str, Any]], dict[str, str], list[str], dict[str, Any]]:
    raw_hits: list[dict[str, Any]] = []
    seen_urls: set[str] = set()
    seen_hosts: set[str] = set()
    duplicate_names: list[str] = []
    seen_dup_names: set[str] = set()
    diagnostics: list[dict[str, Any]] = []
    query_diagnostics: list[dict[str, Any]] = []

    def _ingest_results(query_label: str, results: list[dict[str, Any]]) -> int:
        query_results: list[dict[str, Any]] = []
        for item in results:
            url = str(item.get("url") or "").strip()
            title = str(item.get("title") or "").strip()[:200]
            snippet = str(item.get("content") or "").strip()[:400]
            diagnostic = {
                "query": query_label,
                "title": title,
                "domain": _normalize_host(url),
                "url": url[:1000],
                "snippet": snippet,
                "accepted": False,
                "rejection_reason": None,
                "stage": "discovery",
            }
            diagnostics.append(diagnostic)
            query_results.append(diagnostic)
            if not url:
                diagnostic["rejection_reason"] = "missing_url"
                continue
            try:
                _validate_public_http_url(url)
            except ValueError:
                diagnostic["rejection_reason"] = "invalid_or_non_public_url"
                continue
            if url in seen_urls:
                diagnostic["rejection_reason"] = "duplicate_url"
                continue
            seen_urls.add(url)
            host = _normalize_host(url)
            if host in seen_hosts:
                diagnostic["rejection_reason"] = "duplicate_domain"
                continue
            seen_hosts.add(host)

            dup = existing_index["by_host"].get(host)
            if dup is not None:
                diagnostic["rejection_reason"] = "already_in_existing_database"
                diagnostic["candidate_name"] = dup.name
                if dup.name not in seen_dup_names:
                    seen_dup_names.add(dup.name)
                    duplicate_names.append(dup.name)
                continue

            source_rejection_reason = _candidate_company_source_rejection_reason(title, url, snippet)
            entry = {
                "query": query_label,
                "title": title,
                "url": url,
                "host": host,
                "published_date": item.get("published_date"),
                "content": str(item.get("content") or "")[:900],
                "candidate_source_eligible": source_rejection_reason is None,
                "source_rejection_reason": source_rejection_reason,
            }
            raw_hits.append(entry)
        query_diagnostics.append(
            {
                "query": query_label,
                "raw_result_count": len(results),
                "unique_domain_count": sum(
                    1 for result in query_results if result["rejection_reason"] != "duplicate_domain"
                ),
                "results": query_results,
            }
        )
        return len(results)

    search_calls = 0
    raw_result_count = 0
    for q in queries:
        results = _tavily_search(
            tavily_key=tavily_key,
            query=q,
            max_results=settings.discovery_tavily_max_results_per_query,
        )
        search_calls += 1
        raw_result_count += _ingest_results(q, results)

    meta = {
        "tavily_search_calls": search_calls,
        "tavily_raw_hits": len(raw_hits),
        "tavily_raw_result_count": raw_result_count,
        "tavily_unique_domain_count": len({hit["host"] for hit in raw_hits}),
        "tavily_duplicate_result_count": sum(
            1 for result in diagnostics if result["rejection_reason"] in {"duplicate_url", "duplicate_domain"}
        ),
        "tavily_result_diagnostics": diagnostics,
        "tavily_queries": query_diagnostics,
        "tavily_extract_urls": [],
        "tavily_extracted_count": 0,
        "duplicate_existing_skipped": duplicate_names,
    }
    return raw_hits, {}, duplicate_names, meta


def _structure_discovered_startups_with_gemini(
    *,
    gemini_key: str,
    candidate: CandidateProfile,
    raw_hits: list[dict[str, Any]],
    extracted_pages: dict[str, str],
    existing_index: dict[str, Any],
    reference_date: date,
) -> tuple[list[DiscoveredStartupDraft], str, list[str]]:
    if not raw_hits:
        return [], settings.gemini_model, []

    compact_hits = [
        {
            "title": h["title"],
            "url": h["url"],
            "published_date": h["published_date"],
            "content": h["content"][:250],
        }
        for h in reversed(raw_hits[-12:])
    ]
    evidence_bundle = {
        "search_results": compact_hits,
        "extracted_official_pages": [
            {"url": u, "excerpt": text[:1000]} for u, text in list(extracted_pages.items())[:4]
        ],
    }

    prompt = (
        "Extract ONLY genuine, verifiable Indian startups from the Tavily search & page excerpts below.\n"
        f"Return up to {settings.discovery_max_candidates_to_structure} startups most relevant to this candidate:\n"
        f"{json.dumps(_build_candidate_summary_for_prompt(candidate))}\n\n"
        "STRICT ANTI-HALLUCINATION RULES:\n"
        "1. Every startup MUST appear in the provided search_results or extracted_official_pages.\n"
        "2. `source_urls`, `founder.source_url`, `signal.source_url`, and `hiring_roles[].source_url` MUST use exact URLs present in `search_results` or `extracted_official_pages`.\n"
        "3. `website_url` MUST be the startup's official domain present in the search results or page text (NOT crunchbase, linkedin, yourstory, inc42, glassdoor, dealroom, etc.).\n"
        "4. Extract real named founders ONLY if explicitly stated in the provided text (`full_name`, `role`, `bio_summary`, `source_url`). NEVER invent or guess founder names or emails.\n"
        "5. Include `founder.email` ONLY if an exact personal/founder email address appears verbatim in the provided text, together with its exact `email_source_url`. Otherwise set `email: null`.\n"
        "6. HIRING HONESTY: Set `is_explicitly_hiring: true` and populate `hiring_roles` ONLY if specific open role titles appear in the provided evidence. If only a general careers link exists (e.g. '/careers' or '/jobs') with no specific role title, set `careers_url` and `is_explicitly_hiring: false`, `hiring_roles: []`.\n"
        "7. For `signals`, use ONLY real announcements/product launches/blogs present in the evidence; set `source_published_at` (YYYY-MM-DD) ONLY if a real publication date appears in the evidence or `published_date`, else `null`.\n"
        "8. Do NOT include any startup already in this existing list: "
        f"{', '.join(s.name for s in existing_index['rows'])}.\n\n"
        "Return valid JSON matching:\n"
        "{\"startups\": [{\"name\": str, \"website_url\": str, \"one_liner\": str, \"sector\": str, "
        "\"stage\": str, \"city\": str, \"careers_url\": str|null, \"tech_stack_tags\": [str], "
        "\"problem_tags\": [str], \"is_explicitly_hiring\": bool, "
        "\"hiring_roles\": [{\"title\": str, \"location\": str, \"source_url\": str, \"required_skills\": [str]}], "
        "\"founders\": [{\"full_name\": str, \"role\": str, \"bio_summary\": str, \"background_tags\": [str], "
        "\"source_url\": str, \"email\": str|null, \"email_source_url\": str|null, \"linkedin_url\": str|null, \"x_url\": str|null, \"github_url\": str|null}], "
        "\"signals\": [{\"signal_type\": \"product_launch|funding|hiring|engineering_blog|oss_release|founder_post|partnership\", "
        "\"title\": str, \"summary\": str, \"signal_tags\": [str], \"source_url\": str, \"source_published_at\": \"YYYY-MM-DD\"|null, \"is_hiring_signal\": bool}], "
        "\"source_urls\": [str]}]}\n\n"
        f"EVIDENCE:\n{json.dumps(evidence_bundle)}"
    )

    payload, model_used = _call_gemini_json(
        gemini_key=gemini_key,
        prompt=prompt,
        schema_cls=_RawStartupsEnvelope,
        timeout_seconds=45.0,
    )

    observed_urls = {hit["url"] for hit in raw_hits} | set(extracted_pages.keys())
    observed_hosts = {_normalize_host(u) for u in observed_urls}
    evidence_text_by_url = {
        hit["url"]: f"{hit['title']} {hit['content']}" for hit in raw_hits
    }
    evidence_text_by_url.update(extracted_pages)
    combined_corpus = "\n".join(evidence_text_by_url.values()).lower()
    grounded_urls = set(observed_urls)
    for evidence_text in evidence_text_by_url.values():
        for raw_url in re.findall(r"https?://[^\s<>\"')\]]+", evidence_text, flags=re.IGNORECASE):
            try:
                grounded_urls.add(_validate_public_http_url(raw_url.rstrip(".,;:")))
            except ValueError:
                continue
        for relative_path in re.findall(r"(?<![A-Za-z0-9])/(?:about|careers|jobs|team|founders)(?:/[A-Za-z0-9._~!$&'()*+,;=:@%-]*)?", evidence_text, flags=re.IGNORECASE):
            for url in observed_urls:
                host = _normalize_host(url)
                if host:
                    grounded_urls.add(urljoin(f"https://{host}", relative_path))
    evidence_dates = {
        str(hit["published_date"])[:10]
        for hit in raw_hits
        if hit.get("published_date") and _parse_iso_date(str(hit["published_date"]), reference_date)
    }
    evidence_dates.update(re.findall(r"\b(?:19|20)\d{2}-\d{2}-\d{2}\b", combined_corpus))

    verified_drafts: list[DiscoveredStartupDraft] = []
    skipped_dupes: list[str] = []
    seen_batch_hosts: set[str] = set()
    seen_batch_names: set[str] = set()

    for raw_item in payload.startups:
        try:
            item = DiscoveredStartupDraft.model_validate(raw_item)
        except Exception:
            continue

        host = _normalize_host(item.website_url)
        if not _is_official_company_host(host):
            continue

        # Citations must come from a Tavily result, extracted page, or an explicit link in its text.
        grounded_sources = [u for u in item.source_urls if u in grounded_urls]
        if not grounded_sources:
            continue

        if host not in observed_hosts and host not in combined_corpus:
            continue
        official_evidence_url = next(
            (u for u in observed_urls if _normalize_host(u) == host),
            None,
        )
        if official_evidence_url is None:
            continue
        item.website_url = official_evidence_url

        normalized_corpus = re.sub(r"[^a-z0-9]+", "", combined_corpus)
        company_name = _norm_company_name(item.name)
        if company_name and company_name not in normalized_corpus:
            host_company = _norm_company_name(host.split(".")[0])
            if not host_company or host_company not in normalized_corpus:
                continue

        dup = _find_duplicate_startup(existing_index, name=item.name, website_url=item.website_url)
        if dup is not None:
            skipped_dupes.append(dup.name)
            continue

        norm_name = _norm_company_name(item.name)
        if host in seen_batch_hosts or (norm_name and norm_name in seen_batch_names):
            continue

        item.source_urls = grounded_sources
        company_evidence = [
            hit
            for hit in raw_hits
            if _normalize_host(hit["url"]) == host
        ]
        evidence_summary = next(
            (hit["content"] for hit in company_evidence if hit.get("content")),
            company_evidence[0]["title"] if company_evidence else "",
        )
        item.one_liner = evidence_summary[:380] or item.name
        for field_name in ("sector", "stage", "city"):
            field_value = getattr(item, field_name) or ""
            if field_value.casefold() not in combined_corpus:
                setattr(item, field_name, "Not stated in Tavily results")
        item.tech_stack_tags = [
            tag for tag in item.tech_stack_tags if tag.casefold() in combined_corpus
        ]
        item.problem_tags = [
            tag for tag in item.problem_tags if tag.casefold() in combined_corpus
        ]

        # Keep founder details only when their name and citation appear in collected evidence.
        clean_founders: list[DiscoveredFounderDraft] = []
        for f in item.founders:
            if f.full_name.strip().lower() in GENERIC_FOUNDER_NAMES:
                continue
            if len(f.full_name.split()) < 1:
                continue
            founder_source = next(
                (
                    (source_url, source_text)
                    for source_url, source_text in evidence_text_by_url.items()
                    if f.full_name.casefold() in source_text.casefold()
                ),
                None,
            )
            if founder_source is None:
                continue
            f.source_url = founder_source[0]
            if not f.role or f.role.casefold() not in founder_source[1].casefold():
                f.role = "Role not stated in source"
            f.bio_summary = founder_source[1][:580]
            if f.email:
                em = f.email.strip().lower()
                if (
                    not EMAIL_REGEX.match(em)
                    or em.startswith(GENERIC_ROLE_EMAIL_PREFIXES)
                    or em not in founder_source[1].lower()
                    or not f.email_source_url
                    or f.email_source_url != founder_source[0]
                ):
                    f.email = None
                    f.email_source_url = None
            for attr in ("linkedin_url", "x_url", "github_url"):
                val = getattr(f, attr)
                if val and (val not in grounded_urls or val not in founder_source[1]):
                    setattr(f, attr, None)
                elif val:
                    try:
                        _validate_public_http_url(val)
                    except ValueError:
                        setattr(f, attr, None)
            clean_founders.append(f)

        item.founders = clean_founders

        if item.careers_url not in grounded_urls:
            item.careers_url = None

        clean_roles: list[DiscoveredHiringRoleDraft] = []
        for hr in item.hiring_roles:
            if hr.title.strip().lower() in {"careers", "jobs", "openings", "view open roles"}:
                continue
            if hr.source_url not in grounded_urls or hr.title.casefold() not in combined_corpus:
                continue
            clean_roles.append(hr)
        item.hiring_roles = clean_roles
        item.is_explicitly_hiring = bool(clean_roles)

        clean_signals: list[DiscoveredSignalDraft] = []
        for sig in item.signals:
            if sig.signal_type not in VALID_SIGNAL_TYPES:
                continue
            source_text = evidence_text_by_url.get(sig.source_url, "")
            if sig.source_url not in grounded_urls or sig.title.casefold() not in source_text.casefold():
                continue
            sig.summary = source_text[:580]
            parsed_pub = _parse_iso_date(sig.source_published_at, reference_date)
            sig.source_published_at = (
                parsed_pub.isoformat()
                if parsed_pub and parsed_pub.isoformat() in evidence_dates
                else None
            )
            if sig.is_hiring_signal and not clean_roles:
                sig.is_hiring_signal = False
                if sig.signal_type == "hiring":
                    sig.signal_type = "product_launch"
            clean_signals.append(sig)
        item.signals = clean_signals

        seen_batch_hosts.add(host)
        if norm_name:
            seen_batch_names.add(norm_name)
        verified_drafts.append(item)

    return verified_drafts, model_used, skipped_dupes


# ---------------------------------------------------------------------------
# Stage 4: Score Discovered Startups via Three-Why Engine
# ---------------------------------------------------------------------------

def _score_discovered_startup(
    *,
    candidate: CandidateProfile,
    draft: DiscoveredStartupDraft,
    reference_date: date,
) -> dict[str, Any]:
    primary_founder_draft = draft.founders[0] if draft.founders else None

    hiring_role_records = [
        {
            "title": hr.title,
            "job_title": hr.title,
            "location": hr.location,
            "source_url": hr.source_url,
            "job_url": hr.source_url,
            "application_url": hr.source_url,
            "required_skills": hr.required_skills,
            "captured_at": reference_date.isoformat(),
            "hiring_checked_at": reference_date.isoformat(),
            "hiring_status": "open_verified",
        }
        for hr in draft.hiring_roles
    ]
    hiring_source_url = (
        draft.hiring_roles[0].source_url
        if draft.hiring_roles
        else draft.careers_url
    )

    temp_startup = Startup(
        id=0,
        slug=_slugify(draft.name),
        name=draft.name,
        one_liner=draft.one_liner,
        sector=draft.sector,
        stage=draft.stage,
        city=draft.city,
        website_url=draft.website_url,
        careers_url=draft.careers_url,
        tech_stack_tags=list(draft.tech_stack_tags),
        problem_tags=list(draft.problem_tags),
        is_explicitly_hiring=draft.is_explicitly_hiring,
        hiring_source_url=hiring_source_url,
        hiring_captured_at=reference_date if draft.is_explicitly_hiring else None,
        listed_hiring_roles=[hr.title for hr in draft.hiring_roles],
        hiring_role_records=hiring_role_records,
        source_urls=list(draft.source_urls),
        evidence_status="publicly_sourced",
        review_status="pending_review",
        captured_at=reference_date,
        is_synthetic_fixture=False,
        discovery_source="live_web_discovery",
    )

    temp_founder = Founder(
        id=0,
        startup_id=0,
        slug=_slugify(primary_founder_draft.full_name if primary_founder_draft else "unverified-founder"),
        full_name=primary_founder_draft.full_name if primary_founder_draft else "Founder information unavailable",
        role=primary_founder_draft.role if primary_founder_draft else "Not verified",
        bio_summary=(
            primary_founder_draft.bio_summary
            if primary_founder_draft
            else "No founder details were verified in the collected sources."
        ),
        background_tags=list(primary_founder_draft.background_tags) if primary_founder_draft else [],
        source_url=primary_founder_draft.source_url if primary_founder_draft else draft.source_urls[0],
        captured_at=reference_date,
        evidence_status="publicly_sourced",
        review_status="pending_review",
        email=primary_founder_draft.email if primary_founder_draft else None,
        email_publicly_listed=bool(
            primary_founder_draft
            and primary_founder_draft.email
            and primary_founder_draft.email_source_url
        ),
        email_source_url=primary_founder_draft.email_source_url if primary_founder_draft else None,
        email_discovery_status="found" if primary_founder_draft and primary_founder_draft.email else "not_searched",
        email_discovery_provider=(
            "public_web_discovery" if primary_founder_draft and primary_founder_draft.email else None
        ),
        email_deliverability_checked="none",
        email_verification_status="unknown",
        founder_ownership_confirmed=False,
        linkedin_url=primary_founder_draft.linkedin_url if primary_founder_draft else None,
        x_url=primary_founder_draft.x_url if primary_founder_draft else None,
        github_url=primary_founder_draft.github_url if primary_founder_draft else None,
    )

    temp_signals: list[PublicSignal] = []
    for idx, sig in enumerate(draft.signals, start=1):
        pub_date = _parse_iso_date(sig.source_published_at, reference_date)
        temp_signals.append(
            PublicSignal(
                id=idx,
                startup_id=0,
                founder_id=None,
                signal_type=sig.signal_type,
                title=sig.title,
                summary=sig.summary,
                signal_tags=list(sig.signal_tags),
                source_url=sig.source_url,
                source_published_at=pub_date,
                captured_at=reference_date,
                confidence="medium",
                review_status="pending_review",
                is_hiring_signal=sig.is_hiring_signal,
            )
        )
    temp_startup.signals = temp_signals
    temp_startup.founders = [temp_founder]

    computed = evaluate_contact_thesis(
        candidate=candidate,
        startup=temp_startup,
        founder=temp_founder,
        reference_date=reference_date,
    )

    email_available = any(bool(f.email and f.email_source_url) for f in draft.founders)
    email_label = "Founder email available" if email_available else "Not yet discovered"
    evidence_warnings = list(computed["evidence_warnings"])
    why_them_summary = computed["why_them_summary"]
    if not draft.founders:
        evidence_warnings.append("NO_VERIFIED_FOUNDER_INFORMATION")
        why_them_summary = (
            f"{draft.name} matches the candidate's stated interests and goals; "
            "founder information was not verified in the collected sources."
        )

    return {
        "slug": temp_startup.slug,
        "name": draft.name,
        "website_url": draft.website_url,
        "one_liner": draft.one_liner,
        "sector": draft.sector,
        "stage": draft.stage,
        "city": draft.city,
        "careers_url": draft.careers_url,
        "tech_stack_tags": draft.tech_stack_tags,
        "problem_tags": draft.problem_tags,
        "is_explicitly_hiring": draft.is_explicitly_hiring,
        "hiring_source_url": hiring_source_url,
        "hiring_roles": [hr.model_dump() for hr in draft.hiring_roles],
        "founders": [f.model_dump() for f in draft.founders],
        "signals": [s.model_dump() for s in draft.signals],
        "source_urls": draft.source_urls,
        "why_them_score": computed["why_them_score"],
        "why_me_score": computed["why_me_score"],
        "why_now_score": computed["why_now_score"],
        "contribution_potential": computed["contribution_potential"],
        "signal_freshness": computed["signal_freshness"],
        "overall_rank_score": computed["overall_rank_score"],
        "research_status": computed["research_status"],
        "why_them_summary": why_them_summary,
        "why_me_summary": computed["why_me_summary"],
        "why_now_summary": computed["why_now_summary"],
        "evidence_warnings": evidence_warnings,
        "email_available": email_available,
        "email_actionability_label": email_label,
        "already_in_db": False,
        "saved_startup_id": None,
        "discovered_at": datetime.now(timezone.utc).isoformat(),
    }


def _candidate_company_source_rejection_reason(title: str, url: str, content: str = "") -> Optional[str]:
    host = _normalize_host(url)
    if not host:
        return "missing_or_invalid_domain"
    if host in ATS_CAREERS_HOSTS or any(host.endswith(f".{careers_host}") for careers_host in ATS_CAREERS_HOSTS):
        return "third_party_careers_platform"
    if not _is_official_company_host(host):
        return "directory_social_or_publisher_domain"
    title_content = f"{title} {content}".strip()
    lowered_evidence = title_content.casefold()
    if re.search(
        r"\b(?:job board|jobs? in|hiring|open roles|salary|how to land|career guide|job openings)\b",
        lowered_evidence,
    ):
        return "job_listing_or_career_advice"
    path = urlparse(url).path.lower()
    if re.search(
        r"/(?:job|jobs|careers|career|open-roles|openings|vacancies)(?:/|$)",
        path,
    ):
        return "company_careers_or_job_listing_page"
    if re.search(
        r"\b(?:engineer|developer|designer|analyst|manager|architect|consultant|intern)\b"
        r".{0,45}\b(?:at|@|in)\s+[A-Z][A-Za-z0-9& .'-]{1,60}",
        title,
        re.IGNORECASE,
    ):
        return "job_listing_or_career_advice"
    if re.search(
        r"^[A-Z][A-Za-z.'-]+(?:\s+[A-Z][A-Za-z.'-]+){1,3}\s*[-|]\s*"
        r".*\b(?:engineer|developer|designer|analyst|manager|architect|consultant|intern)\b",
        title,
        re.IGNORECASE,
    ):
        return "personal_resume_or_portfolio"
    if re.search(r"\b(?:conference|meetup|summit|expo|event|events)\b", title, re.IGNORECASE):
        return "event_or_conference_result"
    if re.search(r"\b(?:resume|curriculum vitae|personal portfolio)\b", title, re.IGNORECASE):
        return "personal_resume_or_portfolio"
    if re.search(
        r"\b(?:custom software development|development services|software agency|web agency|"
        r"software development company|web development company|application development company|"
        r"web and application development company|consultancy|consulting services|outsourcing|service provider)\b",
        lowered_evidence,
    ):
        return "software_services_agency_not_startup"
    if re.search(r"\b(?:package|library|documentation|docs|npm install|install this package)\b", lowered_evidence) and not re.search(
        r"\b(?:company|startup|founded|our product|our platform|about us|team)\b",
        lowered_evidence,
    ):
        return "software_package_or_documentation"

    company_activity = re.search(
        r"\b(?:we (?:build|built|create|develop|provide|offer)|our (?:product|platform|software)|"
        r"we are (?:building|developing|creating|providing|offering)|"
        r"(?:startup|company|platform|product) (?:builds|provides|offers|develops)|"
        r"(?:is|are) (?:a )?(?:company|startup) (?:building|developing|providing|offering)|"
        r"launch(?:es|ed)?|announces?|releases?|introduces?)\b|"
        r"\b[A-Z][A-Za-z0-9& .'-]{1,50}\s+(?:builds|provides|offers|develops)\s+"
        r"[^.]{0,80}\b(?:product|platform|software|api|inference|developer tools|workspace|tools|application|app)\b",
        title_content,
        re.IGNORECASE,
    )
    editorial_path = re.search(
        r"/(?:blog|blogs|news|post|posts|article|articles|press|stories|insights|guides?|"
        r"courses?|curriculum|learn)(?:/|$)",
        path,
    )
    educational_or_editorial_title = re.search(
        r"\b(?:course|curriculum|tutorial|mastery|guide|how to|top \d+|best \d+|list of)\b",
        title,
        re.IGNORECASE,
    )
    if (editorial_path or educational_or_editorial_title) and not company_activity:
        return "editorial_or_educational_page_without_company_evidence"
    if not company_activity:
        return "no_company_or_product_evidence_in_source"
    return None


def _is_candidate_company_source(title: str, url: str, content: str = "") -> bool:
    return _candidate_company_source_rejection_reason(title, url, content) is None


def _build_tavily_only_previews(
    *,
    candidate: CandidateProfile,
    raw_hits: list[dict[str, Any]],
    existing_index: dict[str, Any],
    result_diagnostics: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], list[str]]:
    profile_terms: list[str] = []
    for term in (
        list(candidate.extracted_skills or [])
        + list(candidate.technical_interests or [])
        + list(candidate.target_industries or [])
        + list(candidate.extracted_domain_interests or [])
        + [tag for proof in candidate.proofs for tag in (proof.tech_tags or [])]
        + [proof.title for proof in candidate.proofs if proof.proof_type != "skill"]
    ):
        cleaned = term.strip()
        if cleaned and cleaned.casefold() not in {value.casefold() for value in profile_terms}:
            profile_terms.append(cleaned)

    previews: list[dict[str, Any]] = []
    skipped_duplicates: list[str] = []
    seen_hosts: set[str] = set()
    diagnostics_by_url: dict[str, dict[str, Any]] = {}
    for item in result_diagnostics:
        diagnostics_by_url.setdefault(str(item.get("url") or ""), item)
    for hit in raw_hits:
        host = str(hit.get("host") or _normalize_host(str(hit.get("url") or "")))
        url = str(hit.get("url") or "")
        title = str(hit.get("title") or "").strip()
        snippet = str(hit.get("content") or "").strip()
        if not host or not url or not title or not _is_candidate_company_source(title, url, snippet):
            continue
        if host in seen_hosts:
            diagnostic = diagnostics_by_url.get(url)
            if diagnostic is not None:
                diagnostic["accepted"] = False
                diagnostic["rejection_reason"] = "duplicate_company_domain"
            continue
        duplicate = _find_duplicate_startup(
            existing_index,
            name=title,
            website_url=url,
        )
        if duplicate is not None:
            skipped_duplicates.append(duplicate.name)
            continue
        seen_hosts.add(host)

        snippet = str(hit.get("content") or "").strip()[:900]
        evidence = " ".join(part for part in (title, snippet) if part)
        matching_terms = [
            term
            for term in profile_terms
            if re.search(rf"(?<!\w){re.escape(term)}(?!\w)", evidence, flags=re.IGNORECASE)
        ]
        relevance = min(100.0, float(len(matching_terms) * 20))
        query = str(hit.get("query") or "")
        fit_summary = (
            f"Tavily source text mentions candidate skills/interests: {', '.join(matching_terms[:6])}."
            if matching_terms
            else "No candidate skill appears verbatim in this source; it was returned for a profile-specific search query."
        )
        previews.append(
            {
                "slug": _slugify(title),
                "name": title[:160],
                "website_url": url,
                "one_liner": snippet or title,
                "evidence_summary": snippet or title,
                "sector": "Not stated in Tavily results",
                "stage": "Not stated in Tavily results",
                "city": "Not stated in Tavily results",
                "careers_url": None,
                "tech_stack_tags": matching_terms[:8],
                "problem_tags": [],
                "is_explicitly_hiring": False,
                "hiring_source_url": None,
                "hiring_roles": [],
                "founders": [],
                "signals": [],
                "source_urls": [url],
                "why_them_score": relevance,
                "why_me_score": relevance,
                "why_now_score": 0.0,
                "contribution_potential": relevance,
                "signal_freshness": 0.0,
                "overall_rank_score": relevance,
                "research_status": "incomplete_evidence",
                "why_them_summary": (
                    f"Returned by Tavily for this candidate-specific query: {query}"
                    if query
                    else "Returned by Tavily for a candidate-specific search."
                ),
                "why_me_summary": fit_summary,
                "why_now_summary": "No dated company signal has been verified.",
                "evidence_warnings": [
                    "TAVILY_ONLY_UNVERIFIED_LEAD",
                    "NO_VERIFIED_FOUNDER_INFORMATION",
                    "AI_ENRICHMENT_UNAVAILABLE",
                ],
                "email_available": False,
                "email_actionability_label": "Not yet discovered",
                "already_in_db": False,
                "saved_startup_id": None,
                "discovered_at": datetime.now(timezone.utc).isoformat(),
            }
        )
    return previews, skipped_duplicates


def _annotate_saved_status(db: Session, results: list[dict[str, Any]]) -> list[dict[str, Any]]:
    index = _existing_startup_index(db)
    annotated: list[dict[str, Any]] = []
    for item in results:
        copy = dict(item)
        if (
            "TAVILY_ONLY_UNVERIFIED_LEAD" in copy.get("evidence_warnings", [])
            and not _is_candidate_company_source(
                str(copy.get("name", "")),
                str(copy.get("website_url", "")),
                str(copy.get("evidence_summary", "")),
            )
        ):
            continue
        existing = _find_duplicate_startup(
            index,
            name=str(copy.get("name", "")),
            website_url=str(copy.get("website_url", "")),
        )
        if existing is not None:
            copy["already_in_db"] = True
            copy["saved_startup_id"] = existing.id
        else:
            copy["already_in_db"] = False
            copy["saved_startup_id"] = None
        annotated.append(copy)
    return annotated


def _cached_provider_meta(run: CandidateDiscoveryRun) -> dict[str, Any]:
    provider_meta = dict(run.provider_meta_json or {})
    if (
        provider_meta.get("gemini_enrichment_status") == "not_run_no_eligible_results"
        and provider_meta.get("query_source") == "gemini"
        and provider_meta.get("tavily_candidate_source_hits") == 0
    ):
        provider_meta["gemini_notice"] = (
            "Gemini query generation completed, but Tavily returned no eligible official company "
            "sources to structure; rejected raw results are available in diagnostics."
        )
    return provider_meta


def get_cached_discovery_for_candidate(db: Session, candidate_id: int) -> dict[str, Any]:
    candidate = db.scalar(
        select(CandidateProfile)
        .options(selectinload(CandidateProfile.proofs))
        .where(CandidateProfile.id == candidate_id)
    )
    if candidate is None:
        raise ValueError(f"CandidateProfile {candidate_id} not found")

    sig = build_profile_signature(candidate)
    keys_configured = bool((settings.tavily_api_key or "").strip())
    gemini_configured = bool((settings.gemini_api_key or "").strip())

    latest = db.scalar(
        select(CandidateDiscoveryRun)
        .where(
            CandidateDiscoveryRun.candidate_id == candidate_id,
            CandidateDiscoveryRun.status == "completed",
        )
        .order_by(CandidateDiscoveryRun.created_at.desc(), CandidateDiscoveryRun.id.desc())
    )
    if latest is None:
        return {
            "candidate_id": candidate_id,
            "run_id": None,
            "status": "not_run",
            "cached": False,
            "stale_for_profile": False,
            "keys_configured": keys_configured,
            "gemini_configured": gemini_configured,
            "queries": [],
            "discovered_startups": [],
            "provider_meta": {},
            "created_at": None,
        }

    latest_meta = dict(latest.provider_meta_json or {})
    if latest_meta.get("search_strategy_version") != DISCOVERY_SEARCH_STRATEGY_VERSION:
        return {
            "candidate_id": candidate_id,
            "run_id": None,
            "status": "not_run",
            "cached": False,
            "stale_for_profile": False,
            "keys_configured": keys_configured,
            "gemini_configured": gemini_configured,
            "queries": [],
            "discovered_startups": [],
            "needs_verification": [],
            "provider_meta": {
                "cache_notice": "Search strategy changed. Run discovery to refresh results and verification.",
            },
            "created_at": None,
        }

    annotated = _annotate_saved_status(db, list(latest.results_json or []))
    provider_meta = _cached_provider_meta(latest)
    return {
        "candidate_id": candidate_id,
        "run_id": latest.id,
        "status": latest.status,
        "cached": True,
        "stale_for_profile": latest.profile_signature != sig,
        "keys_configured": keys_configured,
        "gemini_configured": gemini_configured,
        "queries": list(latest.queries_json or []),
        "discovered_startups": annotated,
        "needs_verification": list(provider_meta.get("needs_verification") or []),
        "provider_meta": provider_meta,
        "created_at": latest.created_at,
    }


def run_live_startup_discovery(
    db: Session,
    candidate_id: int,
    *,
    force_refresh: bool = False,
    max_queries: Optional[int] = None,
    reference_date: Optional[date] = None,
) -> dict[str, Any]:
    candidate = db.scalar(
        select(CandidateProfile)
        .options(selectinload(CandidateProfile.proofs))
        .where(CandidateProfile.id == candidate_id)
    )
    if candidate is None:
        raise ValueError(f"CandidateProfile {candidate_id} not found")

    gemini_key, tavily_key = _assert_discovery_keys_configured()
    ref_date = reference_date or settings.fixed_reference_date or date.today()
    sig = build_profile_signature(candidate)

    if not force_refresh:
        cached_run = db.scalar(
            select(CandidateDiscoveryRun)
            .where(
                CandidateDiscoveryRun.candidate_id == candidate_id,
                CandidateDiscoveryRun.status == "completed",
                CandidateDiscoveryRun.profile_signature == sig,
            )
            .order_by(CandidateDiscoveryRun.created_at.desc(), CandidateDiscoveryRun.id.desc())
        )
        if cached_run is not None:
            created = cached_run.created_at
            if created.tzinfo is None:
                created = created.replace(tzinfo=timezone.utc)
            age_hours = (datetime.now(timezone.utc) - created).total_seconds() / 3600.0
            if age_hours <= settings.discovery_cache_ttl_hours:
                annotated = _annotate_saved_status(db, list(cached_run.results_json or []))
                return {
                    "candidate_id": candidate_id,
                    "run_id": cached_run.id,
                    "status": cached_run.status,
                    "cached": True,
                    "stale_for_profile": False,
                    "keys_configured": bool(tavily_key),
                    "gemini_configured": bool(gemini_key),
                    "queries": list(cached_run.queries_json or []),
                    "discovered_startups": annotated,
                    "needs_verification": list(
                        (_cached_provider_meta(cached_run).get("needs_verification") or [])
                    ),
                    "provider_meta": _cached_provider_meta(cached_run),
                    "created_at": cached_run.created_at,
                }

    existing_index = _existing_startup_index(db)
    query_limit = max(1, min(3, max_queries or settings.discovery_max_queries))
    catalogue = _load_startup_source_catalogue()
    potential_leads, pre_dupes, relevant_by_source, relevant_company_count = (
        _rank_startup_catalogue_for_candidate(
            candidate=candidate,
            catalogue=catalogue,
            existing_index=existing_index,
        )
    )
    (
        verified_leads,
        all_leads,
        verification_queries,
        verification_diagnostics,
        verification_raw_count,
    ) = _verify_potential_company_leads(
        tavily_key=tavily_key,
        leads=potential_leads,
        max_companies=query_limit,
    )
    queries = [str(item["query"]) for item in verification_queries]
    query_model: Optional[str] = None
    gemini_model_verified = False
    gemini_notice: Optional[str] = None
    query_source = "trusted_source_catalogue"
    verified_hits = [
        hit
        for lead in verified_leads
        for hit in lead.get("official_hits", [])
    ]

    drafts: list[DiscoveredStartupDraft] = []
    struct_model: Optional[str] = None
    post_dupes: list[str] = []
    gemini_structuring_attempted = False
    if gemini_key and verified_hits:
        gemini_structuring_attempted = True
        try:
            verify_gemini_model(gemini_key=gemini_key)
            gemini_model_verified = True
            drafts, struct_model, post_dupes = _structure_discovered_startups_with_gemini(
                gemini_key=gemini_key,
                candidate=candidate,
                raw_hits=verified_hits,
                extracted_pages={},
                existing_index=existing_index,
                reference_date=ref_date,
            )
        except DiscoveryUpstreamError as exc:
            gemini_notice = (
                f"Gemini AI enrichment is temporarily unavailable ({exc.message}); "
                "using verified official Tavily sources without AI enrichment."
            )
    elif not verified_hits:
        gemini_notice = (
            "Gemini enrichment was not run because no company passed official-source verification; "
            "candidate relevance was ranked deterministically from the trusted catalogues."
        )
    elif not gemini_key:
        gemini_notice = (
            "Gemini is not configured; verified official sources are shown without AI enrichment."
        )

    drafts_by_name = {_norm_company_name(draft.name): draft for draft in drafts}
    for lead in verified_leads:
        key = _norm_company_name(str(lead["name"]))
        if key in drafts_by_name:
            continue
        official_hits = list(lead.get("official_hits") or [])
        primary_hit = next(
            (hit for hit in official_hits if _has_company_product_evidence(hit)),
            official_hits[0],
        )
        description = str(primary_hit.get("content") or primary_hit.get("title") or "").strip()
        if len(description) < 6:
            description = f"Official company source for {lead['name']}."
        website_url = str(primary_hit["url"])
        drafts_by_name[key] = DiscoveredStartupDraft(
            name=str(lead["name"]),
            website_url=website_url,
            one_liner=description[:380],
            sector="Not stated in Tavily results",
            stage="Not stated in Tavily results",
            city="Not stated in Tavily results",
            source_urls=[str(hit["url"]) for hit in official_hits],
        )
    drafts = list(drafts_by_name.values())
    scored_results = [
        _score_discovered_startup(candidate=candidate, draft=d, reference_date=ref_date)
        for d in drafts
    ]
    evidence_by_host = {
        _normalize_host(hit["url"]): str(hit.get("content") or hit.get("title") or "")
        for hit in verified_hits
    }
    for result in scored_results:
        result["evidence_summary"] = evidence_by_host.get(
            _normalize_host(result["website_url"]),
            result["one_liner"],
        )
        matching_lead = next(
            (
                lead for lead in verified_leads
                if _norm_company_name(str(lead["name"])) == _norm_company_name(str(result["name"]))
            ),
            None,
        )
        if matching_lead is not None:
            result["relevance_reason"] = str(matching_lead["relevance_reason"])
            result["catalogue_sources"] = list(matching_lead.get("catalogue_sources") or [])
            result["source_urls"] = list(dict.fromkeys(
                list(result.get("source_urls") or [])
                + [
                    str(source["url"])
                    for source in matching_lead.get("catalogue_sources") or []
                    if source.get("url")
                ]
            ))

    # Keep email availability separate as a ranking preference without inflating scores
    scored_results.sort(
        key=lambda r: (
            not r["email_available"],
            -r["overall_rank_score"],
            -r["contribution_potential"],
            r["name"].lower(),
        )
    )

    all_dupes = sorted(set(pre_dupes + post_dupes))
    needs_verification = [
        {
            "name": str(lead["name"]),
            "source_title": str(lead["source_title"]),
            "source_url": str(lead["source_url"]),
            "source_snippet": str(lead.get("source_snippet") or ""),
            "verification_status": str(lead["verification_status"]),
            "verification_reason": str(lead["verification_reason"]),
            "verification_urls": list(lead.get("verification_urls") or []),
            "description": str(lead.get("description") or ""),
            "industry": str(lead.get("industry") or ""),
            "location": str(lead.get("location") or ""),
            "website_url": str(lead.get("website_url") or ""),
            "relevance_score": int(lead.get("relevance_score") or 0),
            "relevance_reason": str(lead.get("relevance_reason") or ""),
            "catalogue_sources": list(lead.get("catalogue_sources") or []),
        }
        for lead in all_leads
        if lead.get("verification_status") != "verified"
    ]
    catalogue_source_counts = {
        str(source.get("id") or ""): int(source.get("extracted_records") or 0)
        for source in catalogue.get("sources", [])
        if isinstance(source, dict) and source.get("id")
    }
    catalogue_sources = [
        {
            "id": str(source.get("id") or ""),
            "name": str(source.get("name") or ""),
            "url": str(source.get("url") or ""),
            "extracted_records": int(source.get("extracted_records") or 0),
            "startup_records": int(source.get("startup_records") or source.get("extracted_records") or 0),
        }
        for source in catalogue.get("sources", [])
        if isinstance(source, dict)
    ]
    provider_meta = {
        "search_strategy_version": DISCOVERY_SEARCH_STRATEGY_VERSION,
        "gemini_query_model": query_model,
        "gemini_structuring_model": struct_model,
        "gemini_model_verified": gemini_model_verified,
        "gemini_enrichment_status": (
            "available"
            if struct_model
            else "not_configured"
            if not gemini_key
            else "provider_unavailable"
            if gemini_structuring_attempted and struct_model is None
            else "not_run_no_verified_results"
        ),
        "gemini_notice": gemini_notice,
        "query_source": query_source,
        "tavily_search_calls": len(verification_queries),
        "tavily_raw_hits": verification_raw_count,
        "tavily_raw_result_count": verification_raw_count,
        "tavily_discovery_raw_result_count": 0,
        "tavily_verification_raw_result_count": verification_raw_count,
        "tavily_total_raw_result_count": verification_raw_count,
        "tavily_unique_domain_count": len({
            str(item.get("domain") or "")
            for item in verification_diagnostics
            if item.get("domain")
        }),
        "tavily_duplicate_result_count": sum(
            1 for item in verification_diagnostics
            if item.get("rejection_reason") in {"duplicate_url", "duplicate_company_domain"}
        ),
        "tavily_candidate_source_hits": len(potential_leads),
        "potential_company_count": len(potential_leads),
        "tavily_rejected_count": sum(
            1
            for result in verification_diagnostics
            if result.get("rejection_reason")
        ),
        "tavily_result_diagnostics": [],
        "tavily_verification_result_diagnostics": verification_diagnostics,
        "tavily_queries": [],
        "tavily_verification_queries": verification_queries,
        "tavily_extracted_count": 0,
        "tavily_extract_urls": [],
        "duplicate_existing_skipped": all_dupes,
        "discovered_count": len(scored_results),
        "verified_company_count": len(verified_leads),
        "needs_verification": needs_verification,
        "source_catalogue_counts": catalogue_source_counts,
        "source_catalogue_sources": catalogue_sources,
        "source_catalogue_total_records": sum(catalogue_source_counts.values()),
        "source_catalogue_unique_startups": len(_merge_catalogue_company_records(catalogue)),
        "source_catalogue_relevant_company_count": relevant_company_count,
        "source_catalogue_relevant_counts": relevant_by_source,
        "source_catalogue_candidate_count": len(potential_leads),
        "source_catalogue_existing_match_count": len(pre_dupes),
        "source_catalogue_candidates": [
            {
                "name": str(lead["name"]),
                "relevance_score": int(lead["relevance_score"]),
                "relevance_reason": str(lead["relevance_reason"]),
                "verification_status": str(lead["verification_status"]),
                "catalogue_sources": list(lead.get("catalogue_sources") or []),
            }
            for lead in all_leads
        ],
    }

    run = CandidateDiscoveryRun(
        candidate_id=candidate_id,
        profile_signature=sig,
        status="completed",
        queries_json=queries,
        results_json=scored_results,
        provider_meta_json=provider_meta,
        error_message=None,
    )
    db.add(run)
    db.commit()
    db.refresh(run)

    return {
        "candidate_id": candidate_id,
        "run_id": run.id,
        "status": run.status,
        "cached": False,
        "stale_for_profile": False,
        "keys_configured": bool(tavily_key),
        "gemini_configured": bool(gemini_key),
        "queries": queries,
        "discovered_startups": _annotate_saved_status(db, scored_results),
        "needs_verification": needs_verification,
        "provider_meta": provider_meta,
        "created_at": run.created_at,
    }


def save_discovered_startup_to_db(
    db: Session,
    candidate_id: int,
    *,
    startup_slug: str,
    run_id: Optional[int] = None,
    reference_date: Optional[date] = None,
) -> dict[str, Any]:
    candidate = db.get(CandidateProfile, candidate_id)
    if candidate is None:
        raise ValueError(f"CandidateProfile {candidate_id} not found")

    if run_id is not None:
        run = db.get(CandidateDiscoveryRun, run_id)
        if run is not None and run.candidate_id != candidate_id:
            run = None
    else:
        run = db.scalar(
            select(CandidateDiscoveryRun)
            .where(
                CandidateDiscoveryRun.candidate_id == candidate_id,
                CandidateDiscoveryRun.status == "completed",
            )
            .order_by(CandidateDiscoveryRun.created_at.desc(), CandidateDiscoveryRun.id.desc())
        )

    if run is None:
        raise ValueError("No discovery results found for this candidate.")

    item = next(
        (r for r in (run.results_json or []) if r.get("slug") == startup_slug),
        None,
    )
    if item is None:
        raise ValueError(f"Discovered startup {startup_slug!r} not found in discovery run.")
    if (
        "TAVILY_ONLY_UNVERIFIED_LEAD" in item.get("evidence_warnings", [])
        and not _is_candidate_company_source(
            str(item.get("name", "")),
            str(item.get("website_url", "")),
            str(item.get("evidence_summary", "")),
        )
    ):
        raise ValueError("This Tavily source is not a verified company page and cannot be saved as a startup.")

    existing_index = _existing_startup_index(db)
    existing = _find_duplicate_startup(
        existing_index,
        name=str(item["name"]),
        website_url=str(item["website_url"]),
    )
    if existing is not None:
        if existing.discovered_for_candidate_id is None or existing.discovered_for_candidate_id == candidate_id:
            calculate_founder_matches_for_candidate(db, candidate_id, reference_date=reference_date)
        return {
            "saved_startup_id": existing.id,
            "already_existed": True,
            "name": existing.name,
            "slug": existing.slug,
        }

    ref_date = reference_date or settings.fixed_reference_date or date.today()
    slug_candidate = _slugify(str(item["name"]))
    while slug_candidate in existing_index["by_slug"]:
        slug_candidate = f"{slug_candidate}-{candidate_id}"

    hiring_roles = list(item.get("hiring_roles") or [])
    hiring_role_records = [
        {
            "title": hr["title"],
            "job_title": hr["title"],
            "location": hr.get("location") or item.get("city") or "India",
            "source_url": hr["source_url"],
            "job_url": hr["source_url"],
            "application_url": hr["source_url"],
            "required_skills": hr.get("required_skills") or [],
            "captured_at": ref_date.isoformat(),
            "hiring_checked_at": ref_date.isoformat(),
            "hiring_status": "open_verified",
        }
        for hr in hiring_roles
    ]
    is_hiring = bool(item.get("is_explicitly_hiring")) and bool(hiring_role_records)

    startup = Startup(
        slug=slug_candidate,
        name=str(item["name"])[:180],
        one_liner=str(item["one_liner"])[:400],
        sector=str(item["sector"])[:120],
        stage=str(item.get("stage") or "Seed")[:60],
        city=str(item.get("city") or "Bengaluru")[:100],
        website_url=str(item["website_url"])[:500],
        careers_url=item.get("careers_url"),
        tech_stack_tags=list(item.get("tech_stack_tags") or []),
        problem_tags=list(item.get("problem_tags") or []),
        is_explicitly_hiring=is_hiring,
        hiring_source_url=(hiring_role_records[0]["source_url"] if is_hiring else item.get("careers_url")),
        hiring_captured_at=ref_date if is_hiring else None,
        listed_hiring_roles=[hr["title"] for hr in hiring_roles] if is_hiring else [],
        hiring_role_records=hiring_role_records if is_hiring else [],
        source_urls=list(item.get("source_urls") or [item["website_url"]]),
        evidence_status="publicly_sourced",
        review_status="pending_review",
        captured_at=ref_date,
        is_synthetic_fixture=False,
        discovery_source="live_web_discovery",
        discovered_for_candidate_id=candidate_id,
    )
    db.add(startup)
    db.flush()

    seen_f_slugs: set[str] = set()
    for f in item.get("founders") or []:
        base_fslug = _slugify(str(f["full_name"]))
        fslug = base_fslug
        n = 2
        while fslug in seen_f_slugs:
            fslug = f"{base_fslug}-{n}"
            n += 1
        seen_f_slugs.add(fslug)

        has_email = bool(f.get("email") and f.get("email_source_url"))
        db.add(
            Founder(
                startup_id=startup.id,
                slug=fslug,
                full_name=str(f["full_name"])[:160],
                role=str(f.get("role") or "Co-Founder")[:140],
                bio_summary=str(f.get("bio_summary") or f"Founder at {startup.name}."),
                background_tags=list(f.get("background_tags") or []),
                source_url=str(f.get("source_url") or startup.website_url)[:500],
                captured_at=ref_date,
                evidence_status="publicly_sourced",
                review_status="pending_review",
                email=f.get("email") if has_email else None,
                email_publicly_listed=has_email,
                email_source_url=f.get("email_source_url") if has_email else None,
                email_discovery_status="found" if has_email else "not_searched",
                email_discovery_provider="public_web_discovery" if has_email else None,
                email_deliverability_checked="none",
                email_verification_status="unknown",
                founder_ownership_confirmed=False,
                linkedin_url=f.get("linkedin_url"),
                x_url=f.get("x_url"),
                github_url=f.get("github_url"),
            )
        )

    for sig in item.get("signals") or []:
        pub_date = _parse_iso_date(sig.get("source_published_at"), ref_date)
        db.add(
            PublicSignal(
                startup_id=startup.id,
                founder_id=None,
                signal_type=str(sig.get("signal_type") or "product_launch"),
                title=str(sig["title"])[:240],
                summary=str(sig["summary"]),
                signal_tags=list(sig.get("signal_tags") or []),
                source_url=str(sig.get("source_url") or startup.website_url)[:500],
                source_published_at=pub_date,
                captured_at=ref_date,
                confidence="medium",
                review_status="pending_review",
                is_hiring_signal=bool(sig.get("is_hiring_signal")) and is_hiring,
            )
        )

    # Mark saved inside run.results_json
    updated_results = []
    for r in run.results_json or []:
        rc = dict(r)
        if rc.get("slug") == startup_slug:
            rc["already_in_db"] = True
            rc["saved_startup_id"] = startup.id
        updated_results.append(rc)
    run.results_json = updated_results

    db.commit()
    db.refresh(startup)

    # Recalculate matches so this saved startup immediately appears in ranked matches
    calculate_founder_matches_for_candidate(db, candidate_id, reference_date=ref_date)

    return {
        "saved_startup_id": startup.id,
        "already_existed": False,
        "name": startup.name,
        "slug": startup.slug,
    }
