from datetime import date, datetime, timezone
import re
import threading
from typing import Any, Optional

from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.config import settings
from app.models import CandidateProfile, CandidateProof, ContactThesis, Founder, PublicSignal, Startup


HALF_LIVES_DAYS: dict[str, float] = {
    "hiring": 30.0,
    "product_launch": 45.0,
    "engineering_blog": 45.0,
    "oss_release": 45.0,
    "founder_post": 45.0,
    "funding": 60.0,
    "partnership": 60.0,
}

CONFIDENCE_MULTIPLIERS: dict[str, float] = {
    "high": 1.00,
    "medium": 0.78,
    "low": 0.50,
}

REVIEW_MULTIPLIERS: dict[str, float] = {
    "source_reviewed": 1.00,
    "pending_review": 0.80,
}

PROOF_TYPE_WEIGHTS: dict[str, float] = {
    "experience": 1.00,
    "project": 0.90,
    "oss": 0.90,
    "education": 0.45,
    "skill": 0.20,
}

EVIDENCE_TIER_MULTIPLIERS: dict[str, float] = {
    "externally_corroborated": 1.00,
    "candidate_confirmed": 0.85,
    "candidate_provided": 0.70,
}

STALE_SIGNAL_AGE_DAYS = 90
STALE_SIGNAL_SCORE_THRESHOLD = 25.0

STOPWORDS = {
    "and", "the", "for", "with", "that", "this", "from", "into", "over", "using",
    "built", "build", "work", "working", "team", "india", "indian", "startup", "startups",
    "join", "looking", "role", "roles", "space", "platform", "system", "systems",
    "early", "growth", "company", "companies", "tech", "engineering", "engineer",
}

TOKEN_SYNONYMS: dict[str, set[str]] = {
    "ai": {"ai", "llm", "ml", "ai-infrastructure", "ai-observability", "sovereign-ai", "speech-ai", "voice-ai", "geospatial-ai"},
    "llm": {"llm", "indic-llm", "ai", "inference", "foundation-models"},
    "inference": {"inference", "inference-latency", "inference-serving", "vllm", "llm", "gpu"},
    "voice": {"voice", "voice-ai", "voice-agents", "tts", "speech", "speech-ai", "indic-speech", "audio"},
    "tts": {"tts", "voice", "speech", "audio", "indic-speech"},
    "observability": {"observability", "opentelemetry", "apm", "distributed-tracing", "telemetry", "ai-observability", "log-storage"},
    "opentelemetry": {"opentelemetry", "observability", "telemetry", "apm"},
    "devtools": {"devtools", "developer-tools", "developer", "open-source", "api", "sdk", "cli", "testing"},
    "developer-tools": {"developer-tools", "devtools", "open-source", "api", "api-testing", "developer-experience"},
    "api": {"api", "api-banking", "api-tooling", "rest", "graphql", "openapi"},
    "open-source": {"open-source", "oss", "devtools", "developer-tools"},
    "fintech": {"fintech", "payments", "payments-infra", "api-banking", "embedded-finance", "upi-payments", "kyc"},
    "payments": {"payments", "payments-infra", "upi-payments", "fintech", "api-banking"},
    "saas": {"saas", "self-hosted-saas", "customer-support", "omnichannel-inbox", "b2b"},
    "gpu": {"gpu", "gpu-orchestration", "gpu-clusters", "cloud-infra", "sovereign-cloud", "mlops"},
    "mlops": {"mlops", "gpu", "cloud-infra", "inference"},
    "ev": {"ev", "rapid-charging", "bms", "battery-systems", "battery-analytics", "commercial-ev", "climatetech"},
    "climatetech": {"climatetech", "ev", "battery-systems", "earth-observation", "climate-analytics"},
    "spacetech": {"spacetech", "aerospace", "orbital-launch", "reusable-rockets", "satellite", "hyperspectral-imaging", "geospatial"},
    "frontend": {"frontend", "frontend-systems", "react", "vue", "typescript", "tailwind"},
    "backend": {"backend", "backend-systems", "api", "python", "go", "rails", "postgresql", "redis"},
}


def _tokenize(text: str) -> set[str]:
    tokens = set(re.findall(r"[a-z0-9][a-z0-9+\-/.#]*", text.lower()))
    cleaned: set[str] = set()
    for tok in tokens:
        tok = tok.strip(".-/")
        if len(tok) < 2 or tok in STOPWORDS:
            continue
        cleaned.add(tok)
        if "-" in tok:
            for part in tok.split("-"):
                if len(part) >= 2 and part not in STOPWORDS:
                    cleaned.add(part)
    return cleaned


def _expand_tokens(tokens: set[str]) -> set[str]:
    expanded = set(tokens)
    for tok in list(tokens):
        if tok in TOKEN_SYNONYMS:
            expanded.update(TOKEN_SYNONYMS[tok])
    return expanded


def _norm_phrase_list(items: list[str]) -> set[str]:
    out: set[str] = set()
    for item in items:
        low = item.strip().lower()
        if not low:
            continue
        slug = re.sub(r"[^a-z0-9]+", "-", low).strip("-")
        if slug:
            out.add(slug)
        out.update(_tokenize(low))
    return out


def _active_hiring_roles(startup: Startup) -> list[dict[str, Any]]:
    """Return only active, source-verified hiring role records (exclude closed/unverified listings)."""
    excluded = {"closed_or_removed", "unverified_external_listing"}
    active: list[dict[str, Any]] = []
    for rec in list(startup.hiring_role_records or []):
        if not isinstance(rec, dict):
            continue
        rec_status = str(rec.get("hiring_status") or "open_verified").strip().lower()
        if rec_status in excluded:
            continue
        active.append(rec)
    return active


def _evaluate_candidate_role_fit(
    candidate: CandidateProfile,
    startup: Startup,
) -> dict[str, Any]:
    """Rank active verified open roles for this candidate by skills and location/work-mode fit."""
    cand_skills: set[str] = {t.strip().lower() for t in (candidate.extracted_skills or []) if t.strip()}
    for proof in (candidate.proofs or []):
        cand_skills.update(t.strip().lower() for t in (proof.tech_tags or []) if t.strip())
    cand_skills_expanded = _expand_tokens(cand_skills)

    pref_locs = {
        loc.strip().lower()
        for loc in list(candidate.preferred_locations or []) + ([candidate.location] if candidate.location else [])
        if loc and loc.strip() and "not specified" not in loc.lower()
    }
    if any("bangalore" in loc for loc in pref_locs):
        pref_locs.add("bengaluru")
    if any("bengaluru" in loc for loc in pref_locs):
        pref_locs.add("bangalore")

    matched_roles: list[dict[str, Any]] = []
    for rec in _active_hiring_roles(startup):
        title = str(rec.get("job_title") or rec.get("title") or "").strip()
        location = str(rec.get("job_location") or rec.get("location") or startup.city or "").strip()
        work_mode = str(rec.get("work_arrangement") or "").strip()
        req_skills = [str(s).strip().lower() for s in (rec.get("required_skills") or []) if str(s).strip()]
        role_tokens = _norm_phrase_list([title] + req_skills)
        skill_overlap = sorted(
            t for t in (set(req_skills) | role_tokens)
            if t in cand_skills_expanded or _expand_tokens({t}).intersection(cand_skills)
        )
        loc_lower = f"{location} {work_mode}".lower()
        loc_match = (
            not pref_locs
            or "remote" in loc_lower
            or any(pl in loc_lower for pl in pref_locs)
        )
        matched_roles.append(
            {
                "title": title,
                "location": location,
                "work_arrangement": work_mode or None,
                "experience_requirements": rec.get("experience_requirements"),
                "matched_skills": skill_overlap[:6],
                "location_match": loc_match,
                "apply_url": rec.get("application_url") or rec.get("job_url") or rec.get("source_url"),
                "source_url": rec.get("hiring_source_url") or rec.get("source_url") or startup.hiring_source_url,
                "checked_at": rec.get("hiring_checked_at") or rec.get("captured_at"),
                "_rank_key": (len(skill_overlap), 1 if loc_match else 0),
            }
        )

    matched_roles.sort(key=lambda r: (-r["_rank_key"][0], -r["_rank_key"][1], r["title"]))
    for item in matched_roles:
        item.pop("_rank_key", None)

    startup_loc_lower = (startup.city or "").lower()
    company_location_match = (
        not pref_locs
        or "remote" in startup_loc_lower
        or any(pl in startup_loc_lower for pl in pref_locs)
        or any(r["location_match"] for r in matched_roles)
    )
    return {
        "location_match": company_location_match,
        "matched_roles": matched_roles,
    }


def _compute_why_them(
    candidate: CandidateProfile,
    startup: Startup,
    founder: Founder,
) -> dict[str, Any]:
    """
    Compute WHY THEM:
      S_them = 55 * interest/domain overlap + 30 * goal/problem overlap + 15 * stage match
    All sub-components are normalized strictly in [0, 1].
    """
    interest_inputs = (
        list(candidate.target_industries or [])
        + list(candidate.technical_interests or [])
        + list(candidate.stated_interests or [])
    )
    goal_inputs = list(candidate.stated_goals or [])

    cand_interest_tokens = _norm_phrase_list(interest_inputs)
    cand_goal_tokens = _norm_phrase_list(goal_inputs)

    startup_domain_tokens = _norm_phrase_list(
        [startup.sector, startup.one_liner]
        + list(startup.problem_tags or [])
        + list(startup.tech_stack_tags or [])
        + list(founder.background_tags or [])
        + [founder.bio_summary]
    )
    startup_domain_expanded = _expand_tokens(startup_domain_tokens)

    startup_problem_tokens = _norm_phrase_list(
        [startup.sector, startup.one_liner]
        + list(startup.problem_tags or [])
        + [founder.bio_summary]
    )
    startup_problem_expanded = _expand_tokens(startup_problem_tokens)

    matched_interests: list[str] = []
    if cand_interest_tokens:
        for tok in sorted(cand_interest_tokens):
            if tok in startup_domain_expanded or _expand_tokens({tok}).intersection(startup_domain_tokens):
                matched_interests.append(tok)
        denom = max(1, min(len(cand_interest_tokens), 6))
        interest_overlap = min(1.0, len(matched_interests) / denom)
    else:
        interest_overlap = 0.0

    matched_goal_terms: list[str] = []
    if cand_goal_tokens:
        for tok in sorted(cand_goal_tokens):
            if tok in startup_problem_expanded or _expand_tokens({tok}).intersection(startup_problem_tokens):
                matched_goal_terms.append(tok)
        denom_g = max(1, min(len(cand_goal_tokens), 5))
        goal_overlap = min(1.0, len(matched_goal_terms) / denom_g)
    else:
        goal_overlap = 0.0

    target_stages = {s.strip().lower() for s in (candidate.target_stages or []) if s.strip()}
    startup_stage = startup.stage.strip().lower()
    if not target_stages:
        stage_match = 0.5
        stage_match_reason = "Candidate stage preference unspecified (neutral 0.5)"
    elif startup_stage in target_stages:
        stage_match = 1.0
        stage_match_reason = f"Matches candidate target stage ({startup.stage})"
    else:
        stage_match = 0.0
        stage_match_reason = f"Startup stage ({startup.stage}) outside candidate target stages"

    score = round(55.0 * interest_overlap + 30.0 * goal_overlap + 15.0 * stage_match, 2)

    matched_domains = sorted(
        set(startup.problem_tags or []).intersection(
            _expand_tokens(cand_interest_tokens | cand_goal_tokens)
        )
    )
    matched_founder_bg = sorted(
        set(founder.background_tags or []).intersection(
            _expand_tokens(cand_interest_tokens | cand_goal_tokens)
        )
    )

    warnings: list[str] = []
    if not interest_inputs and not goal_inputs:
        warnings.append("MISSING_CANDIDATE_INTERESTS")
    elif not goal_inputs:
        warnings.append("MISSING_GOAL_CONTEXT")

    if matched_interests or matched_goal_terms:
        summary = (
            f"{startup.name} ({startup.sector}, {startup.stage}) aligns with candidate focus on "
            f"{', '.join((matched_interests or matched_goal_terms)[:4])}. {stage_match_reason}."
        )
    else:
        summary = (
            f"{startup.name} operates in {startup.sector} ({startup.stage}); "
            f"limited explicit goal/interest overlap recorded with {founder.full_name}."
        )

    role_fit = _evaluate_candidate_role_fit(candidate, startup)

    evidence = {
        "matched_interests": matched_interests,
        "matched_domains": matched_domains,
        "matched_goal_terms": matched_goal_terms,
        "matched_founder_background": matched_founder_bg,
        "stage_matched": stage_match == 1.0,
        "stage_match_reason": stage_match_reason,
        "location_match": role_fit["location_match"],
        "matched_roles": role_fit["matched_roles"],
        "company_context": f"{startup.name}: {startup.one_liner}",
        "founder_context": f"{founder.full_name} ({founder.role}): {founder.bio_summary}",
        "evidence_references": [
            {"table": "startups", "id": startup.id, "source_urls": startup.source_urls},
            {"table": "founders", "id": founder.id, "source_url": founder.source_url},
        ],
        "sub_scores": {
            "interest_domain_overlap": round(interest_overlap, 4),
            "goal_problem_overlap": round(goal_overlap, 4),
            "stage_match": round(stage_match, 4),
            "weighted_interest_55": round(55.0 * interest_overlap, 2),
            "weighted_goal_30": round(30.0 * goal_overlap, 2),
            "weighted_stage_15": round(15.0 * stage_match, 2),
        },
    }
    return {
        "score": score,
        "summary": summary,
        "evidence": evidence,
        "warnings": warnings,
    }


def _compute_why_me(
    candidate: CandidateProfile,
    startup: Startup,
    founder: Founder,
) -> dict[str, Any]:
    """
    Compute WHY ME:
      Evaluate each CandidateProof against startup stack & problem areas.
      Top 2 matched proofs:
        - >= 2 matched proofs: 0.65 * top1 + 0.35 * top2
        - 1 matched proof:     top1 (normalized, no artificial 0.65 penalty)
        - 0 matched proofs:    0.0
    """
    startup_tech = _norm_phrase_list(list(startup.tech_stack_tags or []))
    startup_problems = _norm_phrase_list(
        list(startup.problem_tags or [])
        + [startup.sector, startup.one_liner]
        + list(founder.background_tags or [])
    )
    startup_tech_expanded = _expand_tokens(startup_tech)
    startup_prob_expanded = _expand_tokens(startup_problems)

    matched_proofs: list[dict[str, Any]] = []
    for proof in candidate.proofs:
        proof_tech = _norm_phrase_list(list(proof.tech_tags or []))
        proof_context = _norm_phrase_list(
            list(proof.domain_tags or []) + [proof.title, proof.description]
        )

        matched_tech = sorted(
            t for t in proof_tech if t in startup_tech_expanded or _expand_tokens({t}).intersection(startup_tech)
        )
        matched_prob = sorted(
            t for t in proof_context if t in startup_prob_expanded or _expand_tokens({t}).intersection(startup_problems)
        )

        if not matched_tech and not matched_prob:
            continue

        tech_denom = max(1, min(len(startup_tech), 4)) if startup_tech else 1
        prob_denom = max(1, min(len(startup_problems), 4)) if startup_problems else 1

        tech_overlap = min(1.0, len(matched_tech) / tech_denom) if startup_tech else 0.0
        prob_overlap = min(1.0, len(matched_prob) / prob_denom)
        impact_bonus = 0.10 if proof.impact_note and (matched_tech or matched_prob) else 0.0

        relevance = min(1.0, 0.70 * tech_overlap + 0.30 * prob_overlap + impact_bonus)
        type_weight = PROOF_TYPE_WEIGHTS.get(proof.proof_type, 0.20)
        ev_mult = EVIDENCE_TIER_MULTIPLIERS.get(proof.evidence_status, 0.70)
        proof_score = round(100.0 * relevance * type_weight * ev_mult, 2)

        matched_proofs.append(
            {
                "proof_id": proof.id,
                "proof_type": proof.proof_type,
                "title": proof.title,
                "organization": proof.organization,
                "impact_note": proof.impact_note,
                "source_location": proof.source_location,
                "external_url": proof.external_url,
                "evidence_status": proof.evidence_status,
                "matched_tech": matched_tech,
                "matched_context": matched_prob,
                "relevance": round(relevance, 4),
                "type_weight": type_weight,
                "evidence_multiplier": ev_mult,
                "proof_score": proof_score,
            }
        )

    matched_proofs.sort(key=lambda item: (-item["proof_score"], item["proof_id"]))

    if len(matched_proofs) >= 2:
        score = round(0.65 * matched_proofs[0]["proof_score"] + 0.35 * matched_proofs[1]["proof_score"], 2)
        aggregation_rule = "top_two_weighted (0.65 * top1 + 0.35 * top2)"
    elif len(matched_proofs) == 1:
        score = round(matched_proofs[0]["proof_score"], 2)
        aggregation_rule = "single_proof_normalized (1.00 * top1)"
    else:
        score = 0.0
        aggregation_rule = "no_matching_proofs (0.0)"

    concrete_matched = [m for m in matched_proofs if m["proof_type"] in {"experience", "project", "oss"}]
    warnings: list[str] = []
    if not concrete_matched:
        warnings.append("NO_CONCRETE_SHIPPED_PROOF")

    if concrete_matched:
        top = concrete_matched[0]
        matched_tokens = top["matched_tech"] or top["matched_context"]
        summary = (
            f"Candidate proof '{top['title']}' ({top['proof_type']}, {top['evidence_status']}) "
            f"aligns via {', '.join(matched_tokens[:4])}."
        )
    elif matched_proofs:
        top = matched_proofs[0]
        summary = (
            f"Only non-project proof matched ('{top['title']}', {top['proof_type']}); "
            "no shipped project or work experience matches this startup's stack yet."
        )
    else:
        cand_skills = _norm_phrase_list(list(candidate.extracted_skills or []))
        matched_raw_skills = sorted(
            t for t in cand_skills if t in startup_tech_expanded or _expand_tokens({t}).intersection(startup_tech)
        )
        if matched_raw_skills and startup_tech:
            tech_denom = max(1, min(len(startup_tech), 4))
            skill_rel = min(1.0, len(matched_raw_skills) / tech_denom)
            score = round(100.0 * skill_rel * PROOF_TYPE_WEIGHTS["skill"] * EVIDENCE_TIER_MULTIPLIERS["candidate_provided"], 2)
            aggregation_rule = "extracted_skills_fallback (0.20 * 0.70 * overlap)"
            summary = f"Extracted resume skills align via {', '.join(matched_raw_skills[:4])}."
        else:
            summary = f"No candidate proofs currently match {startup.name}'s stack or problem focus."

    return {
        "score": score,
        "summary": summary,
        "matched_proofs": matched_proofs,
        "matched_proof_ids": [m["proof_id"] for m in matched_proofs],
        "has_concrete_proof": bool(concrete_matched),
        "aggregation_rule": aggregation_rule,
        "warnings": warnings,
    }


def _compute_why_now(
    startup: Startup,
    founder: Founder,
    reference_date: date,
) -> dict[str, Any]:
    """
    Compute WHY NOW:
      SignalScore = 100 * 2^(-age / half_life) * confidence_multiplier * review_multiplier
    Undated signals (source_published_at is None) and future-dated signals (> reference_date)
    are strictly ineligible for Why Now scoring.
    """
    eligible_signals: list[dict[str, Any]] = []
    ineligible_signals: list[dict[str, Any]] = []
    warnings: list[str] = []

    for sig in startup.signals:
        if sig.review_status == "flagged":
            ineligible_signals.append(
                {
                    "signal_id": sig.id,
                    "title": sig.title,
                    "reason": "flagged_review_status",
                    "source_url": sig.source_url,
                }
            )
            continue

        if sig.source_published_at is None:
            ineligible_signals.append(
                {
                    "signal_id": sig.id,
                    "title": sig.title,
                    "reason": "undated_signal_ineligible",
                    "source_url": sig.source_url,
                }
            )
            if "UNDATED_SIGNAL_EXCLUDED" not in warnings:
                warnings.append("UNDATED_SIGNAL_EXCLUDED")
            continue

        age_days = (reference_date - sig.source_published_at).days
        if age_days < 0:
            ineligible_signals.append(
                {
                    "signal_id": sig.id,
                    "title": sig.title,
                    "reason": "future_signal_date_excluded",
                    "source_published_at": sig.source_published_at.isoformat(),
                    "source_url": sig.source_url,
                }
            )
            if "FUTURE_SIGNAL_DATE_EXCLUDED" not in warnings:
                warnings.append("FUTURE_SIGNAL_DATE_EXCLUDED")
            continue

        half_life = HALF_LIVES_DAYS.get(sig.signal_type, 45.0)
        conf_mult = CONFIDENCE_MULTIPLIERS.get(sig.confidence, 0.50)
        rev_mult = REVIEW_MULTIPLIERS.get(sig.review_status, 0.80)
        decay = 2.0 ** (-age_days / half_life)
        sig_score = round(100.0 * decay * conf_mult * rev_mult, 2)

        # Slight tie-break boost when signal directly attributes to this founder
        founder_direct = sig.founder_id == founder.id
        eligible_signals.append(
            {
                "signal_id": sig.id,
                "signal_type": sig.signal_type,
                "title": sig.title,
                "summary": sig.summary,
                "source_url": sig.source_url,
                "source_published_at": sig.source_published_at.isoformat(),
                "age_days": age_days,
                "half_life_days": half_life,
                "confidence": sig.confidence,
                "confidence_multiplier": conf_mult,
                "review_status": sig.review_status,
                "review_multiplier": rev_mult,
                "is_hiring_signal": sig.is_hiring_signal,
                "founder_direct": founder_direct,
                "signal_score": sig_score,
            }
        )

    eligible_signals.sort(
        key=lambda item: (
            -item["signal_score"],
            not item["founder_direct"],
            item["age_days"],
            item["signal_id"],
        )
    )

    active_roles = _active_hiring_roles(startup)
    has_explicit_hiring = bool(
        startup.is_explicitly_hiring
        and (
            bool(active_roles)
            or (startup.hiring_source_url and bool(startup.listed_hiring_roles))
            or any(s.is_hiring_signal for s in startup.signals)
        )
    )
    if not has_explicit_hiring:
        warnings.append("NO_EXPLICIT_HIRING_SOURCE")

    if eligible_signals:
        primary = eligible_signals[0]
        score = primary["signal_score"]
        is_stale = primary["age_days"] > STALE_SIGNAL_AGE_DAYS or score < STALE_SIGNAL_SCORE_THRESHOLD
        if is_stale:
            warnings.append("STALE_SIGNAL_WARNING")
        summary = (
            f"{primary['signal_type'].replace('_', ' ').title()} ({primary['source_published_at']}, "
            f"{primary['age_days']}d ago): {primary['title']}."
        )
        if not has_explicit_hiring:
            summary += " Conversation signal only (no explicit hiring source recorded)."
    else:
        primary = None
        score = 0.0
        is_stale = False
        warnings.append("NO_DATED_WHY_NOW_SIGNAL")
        if ineligible_signals:
            summary = (
                "No dated Why Now signal available; only undated or excluded context exists on record."
            )
        else:
            summary = f"No dated public signals recorded yet for {startup.name}."

    return {
        "score": score,
        "summary": summary,
        "primary_signal": primary,
        "eligible_signals": eligible_signals,
        "ineligible_signals": ineligible_signals,
        "eligible_signal_ids": [s["signal_id"] for s in eligible_signals],
        "is_stale": is_stale,
        "has_explicit_hiring": has_explicit_hiring,
        "warnings": warnings,
    }


def evaluate_contact_thesis(
    candidate: CandidateProfile,
    startup: Startup,
    founder: Founder,
    reference_date: Optional[date] = None,
) -> dict[str, Any]:
    """Deterministically evaluate a single (Candidate, Startup, Founder) Contact Thesis."""
    ref_date = reference_date or settings.fixed_reference_date or date.today()

    why_them = _compute_why_them(candidate, startup, founder)
    why_me = _compute_why_me(candidate, startup, founder)
    why_now = _compute_why_now(startup, founder, ref_date)

    s_them = why_them["score"]
    s_me = why_me["score"]
    s_now = why_now["score"]

    contribution_potential = round(0.35 * s_them + 0.65 * s_me, 2)
    signal_freshness = round(s_now, 2)

    # Single-penalty anti-duplication: each distinct condition is penalized at most once
    penalties_applied: dict[str, float] = {}
    if "NO_DATED_WHY_NOW_SIGNAL" in why_now["warnings"]:
        penalties_applied["signal_missing_or_stale"] = 8.0
    elif why_now["is_stale"]:
        penalties_applied["signal_missing_or_stale"] = 4.0

    primary_sig = why_now["primary_signal"]
    primary_sig_pending = bool(primary_sig and primary_sig["review_status"] == "pending_review")
    entity_pending = (
        startup.review_status == "pending_review"
        or founder.review_status == "pending_review"
    )
    # Do not double-penalize pending_review if primary_signal already took the 0.80 review multiplier
    if entity_pending and not primary_sig_pending:
        penalties_applied["pending_source_review"] = 3.0

    # Missing founder email never penalizes research rank
    total_penalty = round(sum(penalties_applied.values()), 2)
    raw_weighted_rank = round(0.30 * s_them + 0.45 * s_me + 0.25 * s_now, 2)
    overall_rank_score = round(max(0.0, raw_weighted_rank - total_penalty), 2)

    evidence_warnings: list[str] = []
    for w in why_them["warnings"] + why_me["warnings"] + why_now["warnings"]:
        if w not in evidence_warnings:
            evidence_warnings.append(w)

    if not founder.email or not founder.founder_ownership_confirmed:
        if founder.email and founder.email_publicly_listed:
            evidence_warnings.append("EMAIL_OWNERSHIP_UNCONFIRMED")
        else:
            evidence_warnings.append("NO_FOUNDER_EMAIL_ON_RECORD")

    # Distinct research readiness state
    has_dated_why_now = primary_sig is not None
    has_concrete_why_me = why_me["has_concrete_proof"] and s_me >= 15.0
    has_why_them_context = s_them > 0.0 and "MISSING_CANDIDATE_INTERESTS" not in evidence_warnings

    if has_why_them_context and has_concrete_why_me and has_dated_why_now and not why_now["is_stale"]:
        research_status = "thesis_supported"
    elif has_dated_why_now and why_now["is_stale"]:
        research_status = "signal_stale_warning"
    elif has_why_them_context or has_concrete_why_me or has_dated_why_now:
        research_status = "incomplete_evidence"
    else:
        research_status = "discoverable"

    score_breakdown = {
        "reference_date": ref_date.isoformat(),
        "why_them": why_them["evidence"]["sub_scores"],
        "why_me": {
            "aggregation_rule": why_me["aggregation_rule"],
            "matched_proofs": why_me["matched_proofs"],
            "score": s_me,
        },
        "why_now": {
            "primary_signal": primary_sig,
            "eligible_signals": why_now["eligible_signals"],
            "ineligible_signals": why_now["ineligible_signals"],
            "score": s_now,
        },
        "signal_field": {
            "contribution_potential_formula": "0.35 * S_them + 0.65 * S_me",
            "contribution_potential": contribution_potential,
            "signal_freshness": signal_freshness,
        },
        "overall_rank": {
            "formula": "max(0, 0.30 * S_them + 0.45 * S_me + 0.25 * S_now - sum(penalties))",
            "raw_weighted_sum": raw_weighted_rank,
            "penalties_applied": penalties_applied,
            "total_penalty": total_penalty,
            "overall_rank_score": overall_rank_score,
        },
    }

    return {
        "primary_signal_id": primary_sig["signal_id"] if primary_sig else None,
        "why_them_summary": why_them["summary"],
        "why_them_evidence": why_them["evidence"],
        "why_me_summary": why_me["summary"],
        "why_me_proof_ids": why_me["matched_proof_ids"],
        "why_now_summary": why_now["summary"],
        "why_now_signal_ids": why_now["eligible_signal_ids"],
        "why_them_score": s_them,
        "why_me_score": s_me,
        "why_now_score": s_now,
        "contribution_potential": contribution_potential,
        "signal_freshness": signal_freshness,
        "overall_rank_score": overall_rank_score,
        "score_breakdown": score_breakdown,
        "evidence_warnings": evidence_warnings,
        "research_status": research_status,
        "reference_date": ref_date,
    }


def _upsert_thesis(
    db: Session,
    candidate: CandidateProfile,
    startup: Startup,
    founder: Founder,
    computed: dict[str, Any],
) -> ContactThesis:
    thesis = db.scalar(
        select(ContactThesis).where(
            ContactThesis.candidate_id == candidate.id,
            ContactThesis.founder_id == founder.id,
        )
    )
    if thesis is None:
        thesis = ContactThesis(
            candidate_id=candidate.id,
            startup_id=startup.id,
            founder_id=founder.id,
        )
        db.add(thesis)

    thesis.startup_id = startup.id
    thesis.primary_signal_id = computed["primary_signal_id"]
    thesis.why_them_summary = computed["why_them_summary"]
    thesis.why_them_evidence = computed["why_them_evidence"]
    thesis.why_me_summary = computed["why_me_summary"]
    thesis.why_me_proof_ids = computed["why_me_proof_ids"]
    thesis.why_now_summary = computed["why_now_summary"]
    thesis.why_now_signal_ids = computed["why_now_signal_ids"]
    thesis.why_them_score = computed["why_them_score"]
    thesis.why_me_score = computed["why_me_score"]
    thesis.why_now_score = computed["why_now_score"]
    thesis.contribution_potential = computed["contribution_potential"]
    thesis.signal_freshness = computed["signal_freshness"]
    thesis.overall_rank_score = computed["overall_rank_score"]
    thesis.score_breakdown = computed["score_breakdown"]
    thesis.evidence_warnings = computed["evidence_warnings"]
    thesis.research_status = computed["research_status"]
    thesis.reference_date = computed["reference_date"]
    thesis.generated_at = datetime.now(timezone.utc)
    return thesis


_MATCH_CALC_LOCKS_GUARD = threading.Lock()
_MATCH_CALC_LOCKS: dict[int, threading.Lock] = {}


def _get_candidate_calc_lock(candidate_id: int) -> threading.Lock:
    with _MATCH_CALC_LOCKS_GUARD:
        lock = _MATCH_CALC_LOCKS.get(candidate_id)
        if lock is None:
            lock = threading.Lock()
            _MATCH_CALC_LOCKS[candidate_id] = lock
        return lock


def _founder_has_discovered_email(founder: Founder) -> bool:
    return bool(founder.email and founder.email.strip() and founder.email_publicly_listed)


def _founder_is_safe_email(founder: Founder) -> bool:
    return _founder_has_discovered_email(founder) and (
        founder.email_verification_status == "safe"
        or founder.email_deliverability_checked == "mx_valid"
    )


def sort_ranked_theses_with_diversity(theses: list[ContactThesis]) -> list[ContactThesis]:
    """
    Order ContactTheses while preserving pure research scores (overall_rank_score untouched):
      1. Prioritize startups with at least one publicly sourced founder email over those without.
      2. Within each startup group, pick the most actionable & relevant founder first so multiple
         founders at the same company are staggered across diversity rounds (avoiding single-company domination).
      3. Rank startups/founders by candidate relevance (overall_rank_score), with a modest ranking-only
         preference (+5.0 sort weight) when a Safe verified email is available.
      4. Startups without discovered emails remain lower in the list, ordered by candidate relevance + diversity.
    """
    if not theses:
        return []

    startup_tier_map: dict[int, int] = {}
    by_startup: dict[int, list[ContactThesis]] = {}
    for t in theses:
        by_startup.setdefault(t.startup_id, []).append(t)
        founders_to_check = list(getattr(t.startup, "founders", None) or [t.founder])
        tier = 0
        for f in founders_to_check:
            if _founder_is_safe_email(f):
                tier = 2
                break
            if _founder_has_discovered_email(f) and f.email_verification_status != "invalid":
                tier = max(tier, 1)
        startup_tier_map[t.startup_id] = max(startup_tier_map.get(t.startup_id, 0), tier)

    round_by_thesis_id: dict[int, int] = {}
    for sid, group in by_startup.items():
        group.sort(
            key=lambda t: (
                not _founder_is_safe_email(t.founder),
                not (_founder_has_discovered_email(t.founder) and t.founder.email_verification_status != "invalid"),
                -t.overall_rank_score,
                -t.contribution_potential,
                t.founder_id,
            )
        )
        for idx, thesis in enumerate(group):
            round_by_thesis_id[thesis.id] = idx

    def _sort_key(t: ContactThesis) -> tuple[int, int, int, float, float, float, int]:
        st_tier = startup_tier_map.get(t.startup_id, 0)
        has_startup_email = st_tier > 0
        f_usable = _founder_has_discovered_email(t.founder) and t.founder.email_verification_status != "invalid"
        div_round = round_by_thesis_id.get(t.id, 0)
        # Separate ranking weight for Safe verification without inflating stored overall_rank_score
        safe_pref = 5.0 if (st_tier == 2 and t.overall_rank_score > 0 and (div_round == 0 or _founder_is_safe_email(t.founder))) else 0.0
        # In actionable round 1+, prefer secondary founders who also have usable emails
        secondary_missing_penalty = 1 if (has_startup_email and div_round > 0 and not f_usable) else 0
        return (
            0 if has_startup_email else 1,
            div_round,
            secondary_missing_penalty,
            -(t.overall_rank_score + safe_pref),
            -t.overall_rank_score,
            -t.contribution_potential,
            t.founder_id,
        )

    return sorted(theses, key=_sort_key)


def calculate_founder_matches_for_candidate(
    db: Session,
    candidate_id: int,
    reference_date: Optional[date] = None,
) -> list[ContactThesis]:
    """Compute and persist ContactTheses for all curated founders for a given candidate."""
    with _get_candidate_calc_lock(candidate_id):
        candidate = db.scalar(
            select(CandidateProfile)
            .options(selectinload(CandidateProfile.proofs))
            .where(CandidateProfile.id == candidate_id)
        )
        if candidate is None:
            raise ValueError(f"CandidateProfile {candidate_id} not found")

        startups = list(
            db.scalars(
                select(Startup)
                .options(selectinload(Startup.founders), selectinload(Startup.signals))
                .where(
                    Startup.is_synthetic_fixture.is_(False),
                    or_(
                        Startup.discovered_for_candidate_id.is_(None),
                        Startup.discovered_for_candidate_id == candidate_id,
                    ),
                )
                .order_by(Startup.id.asc())
            ).all()
        )

        for attempt in range(2):
            theses: list[ContactThesis] = []
            for startup in startups:
                for founder in startup.founders:
                    computed = evaluate_contact_thesis(candidate, startup, founder, reference_date=reference_date)
                    thesis = _upsert_thesis(db, candidate, startup, founder, computed)
                    theses.append(thesis)
            try:
                db.commit()
                break
            except IntegrityError:
                db.rollback()
                if attempt == 1:
                    raise

        for t in theses:
            db.refresh(t)

        return sort_ranked_theses_with_diversity(theses)


def regenerate_single_thesis(
    db: Session,
    thesis_id: int,
    reference_date: Optional[date] = None,
) -> ContactThesis:
    thesis = db.scalar(
        select(ContactThesis)
        .options(
            selectinload(ContactThesis.candidate).selectinload(CandidateProfile.proofs),
            selectinload(ContactThesis.startup).selectinload(Startup.signals),
            selectinload(ContactThesis.founder),
        )
        .where(ContactThesis.id == thesis_id)
    )
    if thesis is None:
        raise ValueError(f"ContactThesis {thesis_id} not found")

    computed = evaluate_contact_thesis(
        thesis.candidate,
        thesis.startup,
        thesis.founder,
        reference_date=reference_date,
    )
    updated = _upsert_thesis(db, thesis.candidate, thesis.startup, thesis.founder, computed)
    db.commit()
    db.refresh(updated)
    return updated
