import re
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models import (
    CandidateProfile,
    CandidateProof,
    ContactThesis,
    Founder,
    OutreachLetter,
    PublicSignal,
    RelationshipEvent,
    Startup,
)


DISPLAY_TECH_NAMES: dict[str, str] = {
    "python": "Python",
    "fastapi": "FastAPI",
    "vllm": "vLLM",
    "pytorch": "PyTorch",
    "tensorflow": "TensorFlow",
    "typescript": "TypeScript",
    "javascript": "JavaScript",
    "postgresql": "PostgreSQL",
    "clickhouse": "ClickHouse",
    "opentelemetry": "OpenTelemetry",
    "graphql": "GraphQL",
    "rest": "REST",
    "api": "API",
    "llm": "LLM",
    "tts": "TTS",
    "gpu": "GPU",
    "mlops": "MLOps",
    "mcp": "MCP",
    "react": "React",
    "vue": "Vue",
    "rails": "Rails",
    "ruby": "Ruby",
    "go": "Go",
    "rust": "Rust",
    "redis": "Redis",
    "docker": "Docker",
    "kubernetes": "Kubernetes",
    "playwright": "Playwright",
}

READABLE_SLUG_MAP: dict[str, str] = {
    "ai-infrastructure": "AI infrastructure",
    "developer-tools": "developer tools",
    "open-source": "open-source software",
    "distributed-systems": "distributed systems",
    "frontend-product": "product frontend engineering",
    "voice-ai": "voice AI",
    "speech-ai": "speech AI",
    "sovereign-ai": "sovereign AI",
    "fintech": "fintech infrastructure",
}


def recommend_channel(startup: Startup, founder: Founder) -> str:
    """Choose the safest, highest-attribution public channel without fabricating emails."""
    if founder.email and founder.founder_ownership_confirmed:
        return "email"
    if founder.linkedin_url:
        return "linkedin_dm"
    if founder.x_url:
        return "x_dm"
    if startup.careers_url:
        return "careers_portal"
    return "manual_research_channel"


def _extract_numbers(text: str) -> list[str]:
    return sorted(set(re.findall(r"\b\d+(?:[.,]\d+)?(?:\s*(?:%|ms|s|x|k|m|b|cr|crore|lakh|gb|mb|d))?\b", text.lower())))


def _format_tech_name(tag: str) -> str:
    low = tag.strip().lower()
    return DISPLAY_TECH_NAMES.get(low, tag.strip())


def _humanize_interest_phrase(phrase: str) -> str:
    cleaned = phrase.strip()
    low = cleaned.lower()
    if low in READABLE_SLUG_MAP:
        return READABLE_SLUG_MAP[low]
    if "-" in cleaned and " " not in cleaned:
        words = cleaned.split("-")
        return " ".join(
            "LLMOps" if w.lower() == "llmops" else "GenAI" if w.lower() == "genai" else "SaaS" if w.lower() == "saas" else w.upper() if w.lower() in {"ai", "llm", "api", "ml", "ev", "gpu", "b2b", "nlp", "rag", "mcp"} else w
            for w in words
        )
    return cleaned


def _founder_salutation_name(full_name: str) -> str:
    parts = [p for p in full_name.strip().split() if p]
    if not parts:
        return "there"
    if parts[0].lower() in {"dr.", "prof.", "mr.", "ms.", "mrs."} and len(parts) >= 2:
        return f"{parts[0]} {parts[-1]}"
    return parts[0]


def _format_readable_focus(
    candidate: CandidateProfile,
    startup: Startup,
    why_them_evidence: dict[str, Any],
) -> str | None:
    """
    Build a natural-language description from candidate-confirmed/explicit interests,
    avoiding raw hyphenated tag lists and avoiding duplicating startup.sector verbatim.
    """
    raw_phrases = (
        list(candidate.technical_interests or [])
        + list(candidate.target_industries or [])
        + list(candidate.stated_interests or [])
        + list(candidate.extracted_domain_interests or [])
    )
    if not raw_phrases and not (candidate.stated_goals or []):
        skills = [_format_tech_name(s) for s in (candidate.extracted_skills or [])[:3] if s]
        if skills:
            return ", ".join(skills)
        return None

    startup_corpus = (
        f"{startup.sector} {startup.one_liner} "
        f"{' '.join(startup.problem_tags or [])} {' '.join(startup.tech_stack_tags or [])}"
    ).lower()
    matched_tokens = {t.lower() for t in (why_them_evidence.get("matched_interests") or [])}

    scored_phrases: list[tuple[int, int, str]] = []
    seen_lower: set[str] = set()
    for idx, raw in enumerate(raw_phrases):
        human = _humanize_interest_phrase(raw)
        low = human.lower()
        if not low or low in seen_lower:
            continue
        # Skip single overly generic tokens if longer descriptive phrases exist
        if low in {"ai", "software", "startups"} and len(raw_phrases) > 1:
            continue
        # Avoid repeating the exact startup sector phrase inside the same sentence
        if low == startup.sector.lower():
            continue
        seen_lower.add(low)

        words = set(re.findall(r"[a-z0-9]+", low))
        overlap = sum(1 for w in words if w in startup_corpus or w in matched_tokens)
        scored_phrases.append((overlap, -idx, human))

    scored_phrases.sort(reverse=True)
    chosen = [p[2] for p in scored_phrases[:2]]

    if not chosen:
        goals = [g.strip().rstrip(".") for g in (candidate.stated_goals or []) if g.strip()]
        if goals:
            return goals[0][0].lower() + goals[0][1:] if goals[0][0].isupper() and goals[0][1:2].islower() else goals[0]
        fallback = _humanize_interest_phrase(raw_phrases[0]) if raw_phrases else startup.sector
        return fallback

    if len(chosen) == 1:
        return chosen[0]
    return f"{chosen[0]} and {chosen[1]}"


def generate_grounded_letter_payload(
    thesis: ContactThesis,
    candidate: CandidateProfile,
    startup: Startup,
    founder: Founder,
    primary_signal: PublicSignal | None,
) -> dict[str, Any]:
    """
    Deterministically build a concise, natural 4-sentence draft where every factual sentence
    is explicitly bound to an underlying database record.
    Missing evidence generates an honest incomplete placeholder instead of fabricated prose.
    """
    channel = recommend_channel(startup, founder)
    sender_email = (candidate.contact_email or candidate.test_email or "").strip() or None
    recipient_email = (
        founder.email.strip()
        if (founder.email and founder.email_publicly_listed)
        else None
    )
    sector_label = _humanize_interest_phrase(startup.sector)
    sentences: list[str] = []
    bindings: list[dict[str, Any]] = []

    # 1. Opening — Why Now (dated public signal or company focus)
    if primary_signal is not None and primary_signal.source_published_at is not None:
        sig_kind = primary_signal.signal_type.replace("_", " ")
        pub_str = primary_signal.source_published_at.isoformat()
        s0 = (
            f"I saw {startup.name}'s {sig_kind} update on {pub_str} "
            f"({primary_signal.title})."
        )
        bindings.append(
            {
                "claim_id": "C1",
                "sentence_index": 0,
                "text_span": s0,
                "evidence_table": "public_signals",
                "evidence_id": primary_signal.id,
                "evidence_classification": (
                    "source_reviewed"
                    if primary_signal.review_status == "source_reviewed"
                    else "publicly_sourced"
                ),
                "attribution_status": "valid",
                "bound_snapshot": {
                    "original_text": s0,
                    "startup_name": startup.name,
                    "founder_name": founder.full_name,
                    "source_url": primary_signal.source_url,
                    "source_published_at": pub_str,
                    "allowed_numbers": _extract_numbers(f"{s0} {primary_signal.title} {primary_signal.summary}"),
                    "allowed_tech": list(startup.tech_stack_tags or []) + list(primary_signal.signal_tags or []),
                    "is_explicitly_hiring": startup.is_explicitly_hiring,
                },
            }
        )
        subject = f"{startup.name}: note on {primary_signal.title[:80]}"
    else:
        s0 = (
            f"I have been following {startup.name}'s work in {sector_label} "
            "and wanted to reach out directly."
        )
        bindings.append(
            {
                "claim_id": "C1",
                "sentence_index": 0,
                "text_span": s0,
                "evidence_table": "startups",
                "evidence_id": startup.id,
                "evidence_classification": startup.evidence_status,
                "attribution_status": "valid",
                "bound_snapshot": {
                    "original_text": s0,
                    "startup_name": startup.name,
                    "founder_name": founder.full_name,
                    "source_url": startup.website_url,
                    "allowed_numbers": _extract_numbers(s0),
                    "allowed_tech": list(startup.tech_stack_tags or []),
                    "is_explicitly_hiring": startup.is_explicitly_hiring,
                },
            }
        )
        subject = f"Connecting regarding {startup.name} ({sector_label})"
    sentences.append(s0)

    # 2. Interest — Why Them (readable prose derived from candidate focus/skills & founder work)
    why_them_ev = thesis.why_them_evidence or {}
    readable_focus = _format_readable_focus(candidate, startup, why_them_ev)
    if readable_focus:
        s1 = (
            f"I have been focusing on {readable_focus}, and {founder.full_name}'s work at {startup.name} "
            f"in {sector_label} stood out to me."
        )
    else:
        s1 = (
            f"Your work building {startup.name} in {sector_label} stood out to me "
            "and aligns with the kind of engineering problems I want to work on."
        )
    bindings.append(
        {
            "claim_id": "C2",
            "sentence_index": 1,
            "text_span": s1,
            "evidence_table": "founders",
            "evidence_id": founder.id,
            "evidence_classification": founder.evidence_status,
            "attribution_status": "valid",
            "bound_snapshot": {
                "original_text": s1,
                "startup_name": startup.name,
                "founder_name": founder.full_name,
                "source_url": founder.source_url,
                "allowed_numbers": _extract_numbers(s1),
                "allowed_tech": list(startup.tech_stack_tags or []) + list(candidate.extracted_skills or []),
                "is_explicitly_hiring": startup.is_explicitly_hiring,
            },
        }
    )
    sentences.append(s1)

    # 3. Concrete proof — Why Me (must be shipped project/experience/oss, preserving exact wording/scope)
    proof_by_id: dict[int, CandidateProof] = {p.id: p for p in candidate.proofs}
    concrete_proof: CandidateProof | None = None
    for pid in thesis.why_me_proof_ids or []:
        cand_proof = proof_by_id.get(pid)
        if cand_proof and cand_proof.proof_type in {"experience", "project", "oss"}:
            concrete_proof = cand_proof
            break

    if concrete_proof is not None:
        tech_list = [_format_tech_name(t) for t in list(concrete_proof.tech_tags or [])[:4]]
        tech_str = ", ".join(tech_list) if tech_list else "software systems"
        kind_prefix = "During" if concrete_proof.proof_type == "experience" else "In my project"
        if concrete_proof.impact_note:
            detail = concrete_proof.impact_note.rstrip(".")
            verb_prefixes = (
                "reduced", "built", "cut", "improved", "increased", "processed",
                "scaled", "achieved", "delivered", "shipped", "implemented", "launched",
            )
            detail_lower_first = (
                detail[0].lower() + detail[1:]
                if len(detail) > 1 and detail[0].isupper() and detail[1].islower()
                else detail
            )
            if detail_lower_first.startswith(verb_prefixes):
                s2 = f"{kind_prefix} {concrete_proof.title} ({tech_str}), I {detail_lower_first}."
            else:
                s2 = f"{kind_prefix} {concrete_proof.title} ({tech_str}): {detail}."
        else:
            desc_first = (
                concrete_proof.description.splitlines()[0]
                if concrete_proof.description
                else concrete_proof.title
            ).rstrip(".")
            s2 = f"{kind_prefix} {concrete_proof.title} ({tech_str}): {desc_first}."
        bindings.append(
            {
                "claim_id": "C3",
                "sentence_index": 2,
                "text_span": s2,
                "evidence_table": "candidate_proofs",
                "evidence_id": concrete_proof.id,
                "evidence_classification": concrete_proof.evidence_status,
                "attribution_status": "valid",
                "bound_snapshot": {
                    "original_text": s2,
                    "startup_name": startup.name,
                    "founder_name": founder.full_name,
                    "proof_title": concrete_proof.title,
                    "impact_note": concrete_proof.impact_note,
                    "allowed_numbers": _extract_numbers(
                        f"{s2} {concrete_proof.title} {concrete_proof.description} {concrete_proof.impact_note or ''}"
                    ),
                    "allowed_tech": list(concrete_proof.tech_tags or []) + list(candidate.extracted_skills or []),
                    "is_explicitly_hiring": startup.is_explicitly_hiring,
                },
            }
        )
    else:
        s2 = (
            f"[MISSING WHY ME PROOF: Add a concrete shipped project or work experience relevant to {startup.name} "
            "instead of relying on generic skills.]"
        )
        bindings.append(
            {
                "claim_id": "C3",
                "sentence_index": 2,
                "text_span": s2,
                "evidence_table": "candidate_profiles",
                "evidence_id": candidate.id,
                "evidence_classification": "candidate_provided",
                "attribution_status": "incomplete_placeholder",
                "bound_snapshot": {
                    "original_text": s2,
                    "startup_name": startup.name,
                    "founder_name": founder.full_name,
                    "allowed_numbers": [],
                    "allowed_tech": [],
                    "is_explicitly_hiring": startup.is_explicitly_hiring,
                },
            }
        )
    sentences.append(s2)

    # 4. Specific, low-pressure conversation request (never infer hiring without role-specific source)
    matched_roles = why_them_ev.get("matched_roles") or []
    active_listed = [
        r for r in (startup.hiring_role_records or [])
        if isinstance(r, dict) and r.get("hiring_status") not in {"closed_or_removed", "unverified_external_listing"}
    ]
    if startup.is_explicitly_hiring and startup.hiring_source_url and (matched_roles or startup.listed_hiring_roles or active_listed):
        listed_role = (
            matched_roles[0]["title"]
            if matched_roles
            else (active_listed[0].get("job_title") or active_listed[0].get("title") or startup.listed_hiring_roles[0])
            if active_listed
            else startup.listed_hiring_roles[0]
        )
        role_rec = active_listed[0] if active_listed else {}
        s3 = (
            f"Since {startup.name} publicly lists {listed_role}, "
            "would you be open to a brief 15-minute chat?"
        )
        hiring_source_url = (
            matched_roles[0].get("source_url") if matched_roles else role_rec.get("source_url")
        ) or startup.hiring_source_url
        hiring_captured_at = (
            matched_roles[0].get("checked_at") if matched_roles else role_rec.get("captured_at")
        ) or (startup.hiring_captured_at.isoformat() if startup.hiring_captured_at else None)
    else:
        s3 = (
            f"I am not assuming an open role at {startup.name}, and would appreciate a brief 15-minute "
            "conversation if you are open to sharing perspective."
        )
        hiring_source_url = None
        hiring_captured_at = None

    bindings.append(
        {
            "claim_id": "C4",
            "sentence_index": 3,
            "text_span": s3,
            "evidence_table": "startups",
            "evidence_id": startup.id,
            "evidence_classification": startup.evidence_status,
            "attribution_status": "valid",
            "bound_snapshot": {
                "original_text": s3,
                "startup_name": startup.name,
                "founder_name": founder.full_name,
                "hiring_source_url": hiring_source_url,
                "hiring_captured_at": hiring_captured_at,
                "allowed_numbers": _extract_numbers(s3),
                "allowed_tech": list(startup.tech_stack_tags or []),
                "is_explicitly_hiring": startup.is_explicitly_hiring,
            },
        }
    )
    sentences.append(s3)

    greeting = f"Hi {_founder_salutation_name(founder.full_name)},"
    sign_off = f"Best, {candidate.full_name}"
    body = "\n\n".join([greeting, *sentences, sign_off])
    return {
        "recommended_channel": channel,
        "sender_email": sender_email,
        "recipient_email": recipient_email,
        "subject": subject,
        "body": body,
        "claim_bindings": bindings,
    }


def create_draft_for_thesis(db: Session, thesis_id: int) -> OutreachLetter:
    """Generate, audit, and persist an evidence-bound OutreachLetter for a ContactThesis."""
    from app.services.claim_auditor import audit_letter_in_memory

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

    primary_signal = None
    if thesis.primary_signal_id is not None:
        primary_signal = next(
            (s for s in thesis.startup.signals if s.id == thesis.primary_signal_id),
            None,
        )

    payload = generate_grounded_letter_payload(
        thesis=thesis,
        candidate=thesis.candidate,
        startup=thesis.startup,
        founder=thesis.founder,
        primary_signal=primary_signal,
    )

    letter = OutreachLetter(
        thesis_id=thesis.id,
        recommended_channel=payload["recommended_channel"],
        sender_email=payload["sender_email"],
        recipient_email=payload["recipient_email"],
        subject=payload["subject"],
        body=payload["body"],
        claim_bindings=payload["claim_bindings"],
        flagged_claims=[],
        human_reviewed=False,
        human_reviewed_at=None,
        email_readiness_status="draft_only",
    )

    audit = audit_letter_in_memory(
        db=db,
        letter=letter,
        thesis=thesis,
    )
    letter.claim_bindings = audit["claim_bindings"]
    letter.flagged_claims = audit["flagged_claims"]
    letter.email_readiness_status = audit["email_readiness_status"]

    db.add(letter)
    db.flush()

    db.add(
        RelationshipEvent(
            thesis_id=thesis.id,
            letter_id=letter.id,
            event_type="draft_saved",
            notes=f"Generated deterministic evidence-bound draft ({letter.email_readiness_status}).",
            metadata_json={"recommended_channel": letter.recommended_channel},
            is_synthetic_fixture=thesis.candidate.is_synthetic_fixture,
        )
    )
    db.commit()
    db.refresh(letter)
    return letter
