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
    import re
    return sorted(set(re.findall(r"\b\d+(?:[.,]\d+)?(?:\s*(?:%|ms|s|x|k|m|b|cr|crore|lakh|gb|mb|d))?\b", text.lower())))


def generate_grounded_letter_payload(
    thesis: ContactThesis,
    candidate: CandidateProfile,
    startup: Startup,
    founder: Founder,
    primary_signal: PublicSignal | None,
) -> dict[str, Any]:
    """
    Deterministically build a concise 4-sentence draft where every factual sentence
    is explicitly bound to an underlying database record.
    Missing evidence generates an honest incomplete placeholder instead of fabricated prose.
    """
    channel = recommend_channel(startup, founder)
    sentences: list[str] = []
    bindings: list[dict[str, Any]] = []

    # 1. Opening — Why Now (dated public signal)
    if primary_signal is not None and primary_signal.source_published_at is not None:
        sig_kind = primary_signal.signal_type.replace("_", " ")
        pub_str = primary_signal.source_published_at.isoformat()
        s0 = (
            f"I read {startup.name}'s {sig_kind} update on {pub_str} "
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
            f"[MISSING WHY NOW SIGNAL: No dated public signal is on record for {startup.name}; "
            "source a recent announcement before sending.]"
        )
        bindings.append(
            {
                "claim_id": "C1",
                "sentence_index": 0,
                "text_span": s0,
                "evidence_table": "startups",
                "evidence_id": startup.id,
                "evidence_classification": startup.evidence_status,
                "attribution_status": "incomplete_placeholder",
                "bound_snapshot": {
                    "original_text": s0,
                    "startup_name": startup.name,
                    "founder_name": founder.full_name,
                    "allowed_numbers": [],
                    "allowed_tech": list(startup.tech_stack_tags or []),
                    "is_explicitly_hiring": startup.is_explicitly_hiring,
                },
            }
        )
        subject = f"[Incomplete draft] {startup.name} — research note for {founder.full_name}"
    sentences.append(s0)

    # 2. Interest — Why Them
    why_them_ev = thesis.why_them_evidence or {}
    matched_interests = list(why_them_ev.get("matched_interests") or [])
    matched_goals = list(why_them_ev.get("matched_goal_terms") or [])
    explicit_interests = list(candidate.target_industries or []) + list(candidate.technical_interests or [])
    if matched_interests or matched_goals or explicit_interests:
        focus_terms = (matched_interests or matched_goals or explicit_interests)[:3]
        focus_str = ", ".join(focus_terms)
        s1 = (
            f"I am focusing on {focus_str}, and {founder.full_name}'s work at {startup.name} "
            f"in {startup.sector} stood out to me."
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
                    "allowed_tech": list(startup.tech_stack_tags or []) + focus_terms,
                    "is_explicitly_hiring": startup.is_explicitly_hiring,
                },
            }
        )
    else:
        s1 = (
            "[MISSING WHY THEM CONTEXT: Confirm your career goals and domain interests in Identity Lab "
            "before marking this draft ready.]"
        )
        bindings.append(
            {
                "claim_id": "C2",
                "sentence_index": 1,
                "text_span": s1,
                "evidence_table": "candidate_profiles",
                "evidence_id": candidate.id,
                "evidence_classification": "candidate_provided",
                "attribution_status": "incomplete_placeholder",
                "bound_snapshot": {
                    "original_text": s1,
                    "startup_name": startup.name,
                    "founder_name": founder.full_name,
                    "allowed_numbers": [],
                    "allowed_tech": [],
                    "is_explicitly_hiring": startup.is_explicitly_hiring,
                },
            }
        )
    sentences.append(s1)

    # 3. Concrete proof — Why Me (must be shipped project/experience/oss, never bare skill)
    proof_by_id: dict[int, CandidateProof] = {p.id: p for p in candidate.proofs}
    concrete_proof: CandidateProof | None = None
    for pid in thesis.why_me_proof_ids or []:
        cand_proof = proof_by_id.get(pid)
        if cand_proof and cand_proof.proof_type in {"experience", "project", "oss"}:
            concrete_proof = cand_proof
            break

    if concrete_proof is not None:
        tech_list = list(concrete_proof.tech_tags or [])[:4]
        tech_str = ", ".join(tech_list) if tech_list else "software systems"
        if concrete_proof.impact_note:
            detail = concrete_proof.impact_note.rstrip(".")
            if len(detail) > 1 and detail[0].isupper() and detail[1].islower():
                detail = detail[0].lower() + detail[1:]
            verb_prefixes = (
                "reduced", "built", "cut", "improved", "increased", "processed",
                "scaled", "achieved", "delivered", "shipped", "implemented", "launched",
            )
            if detail.startswith(verb_prefixes):
                s2 = f"In my recent work on {concrete_proof.title} using {tech_str}, I {detail}."
            else:
                s2 = f"In my recent work on {concrete_proof.title} using {tech_str} ({detail})."
        else:
            desc_first = (concrete_proof.description.splitlines()[0] if concrete_proof.description else concrete_proof.title).rstrip(".")
            s2 = f"Recently I built {concrete_proof.title} using {tech_str}: {desc_first}."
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

    # 4. Specific, low-pressure conversation request (never infer hiring if unverified)
    if startup.is_explicitly_hiring and startup.hiring_source_url:
        s3 = (
            f"Since {startup.name} lists engineering openings on its public careers page, "
            "would you be open to a brief 15-minute chat?"
        )
    else:
        s3 = (
            f"I am not assuming an open role at {startup.name}, and would appreciate a brief 15-minute "
            "conversation if you are open to sharing perspective."
        )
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
                "hiring_source_url": startup.hiring_source_url,
                "allowed_numbers": _extract_numbers(s3),
                "allowed_tech": list(startup.tech_stack_tags or []),
                "is_explicitly_hiring": startup.is_explicitly_hiring,
            },
        }
    )
    sentences.append(s3)

    body = "\n\n".join(sentences)
    return {
        "recommended_channel": channel,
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
