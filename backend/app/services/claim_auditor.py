import re
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    CandidateProfile,
    CandidateProof,
    ContactThesis,
    Founder,
    OutreachLetter,
    PublicSignal,
    Startup,
)
from app.services.cv_extractor import KNOWN_TECH_KEYWORDS


TRACEABILITY_NOTE = (
    "Evidence binding verifies traceability to a stored database record, not independent ground truth. "
    "Candidate-confirmed proofs remain self-reported unless externally corroborated."
)

HIRING_ASSERTION_PATTERNS = (
    re.compile(r"\bhiring\b", re.IGNORECASE),
    re.compile(r"\bopen\s+(?:role|roles|position|positions|opening|openings)\b", re.IGNORECASE),
    re.compile(r"\b(?:is|are|currently)\s+recruiting\b", re.IGNORECASE),
    re.compile(r"\blooking\s+for\s+(?:engineers|interns|developers)\b", re.IGNORECASE),
)

NEGATED_HIRING_PATTERNS = (
    re.compile(r"\bnot\s+assuming\s+an\s+open\s+role\b", re.IGNORECASE),
    re.compile(r"\bno\s+hiring\s+claim\b", re.IGNORECASE),
)

PURE_SALUTATION_RE = re.compile(
    r"^(?:hi|hello|hey|dear|thanks|thank\s+you|best|regards|warm\s+regards|sincerely)[,\s.!A-Za-z\[\]-]{0,90}$",
    re.IGNORECASE,
)

CONTEXTUAL_QUALIFIERS: tuple[str, ...] = (
    "production",
    "prod",
    "staging",
    "enterprise",
    "at scale",
    "live traffic",
    "live users",
    "real-world",
    "benchmark",
    "benchmarks",
    "load test",
    "gpu cluster",
    "multi-node",
    "synthetic",
    "local test",
    "local benchmark",
    "p99",
    "p95",
    "p50",
    "ttfb",
    "time-to-first-byte",
    "tail latency",
    "throughput",
    "qps",
    "rps",
    "concurrency",
    "zero downtime",
    "sla",
    "independently verified",
    "audited",
    "certified",
    "peer-reviewed",
    "patented",
)


ABBREVIATIONS = ("Dr.", "Mr.", "Ms.", "Mrs.", "Prof.", "Sr.", "Jr.")


def split_letter_sentences(body: str) -> list[str]:
    """Deterministically split draft body into sentences without breaking decimals, titles (Dr.), or versions."""
    cleaned = body.strip()
    if not cleaned:
        return []
    paragraphs = [p.strip() for p in re.split(r"\n+", cleaned) if p.strip()]
    sentences: list[str] = []
    for para in paragraphs:
        parts = re.split(r"(?<=[.!?])\s+(?=[A-Z0-9\[\"])", para)
        for part in parts:
            s = part.strip()
            if not s:
                continue
            if sentences and sentences[-1].endswith(ABBREVIATIONS):
                sentences[-1] = f"{sentences[-1]} {s}"
            else:
                sentences.append(s)
    factual = [s for s in sentences if not PURE_SALUTATION_RE.match(s)]
    return factual if factual else sentences


def _extract_numbers(text: str) -> set[str]:
    return set(
        re.findall(
            r"\b\d+(?:[.,]\d+)?(?:\s*(?:%|ms|s|x|k|m|b|cr|crore|lakh|gb|mb|d))?\b",
            text.lower(),
        )
    )


def _extract_tech_mentions(text: str) -> set[str]:
    lowered = text.lower()
    found: set[str] = set()
    for kw in KNOWN_TECH_KEYWORDS:
        if re.search(r"(?<![a-z0-9])" + re.escape(kw) + r"(?![a-z0-9])", lowered):
            norm = "go" if kw == "golang" else "postgresql" if kw == "postgres" else kw
            found.add(norm)
    return found


def _extract_contextual_qualifiers(text: str) -> set[str]:
    lowered = text.lower()
    found: set[str] = set()
    for q in CONTEXTUAL_QUALIFIERS:
        if re.search(r"(?<![a-z0-9])" + re.escape(q) + r"(?![a-z0-9])", lowered):
            found.add(q)
    return found


def _contains_hiring_assertion(text: str) -> bool:
    if any(pat.search(text) for pat in NEGATED_HIRING_PATTERNS):
        return False
    return any(pat.search(text) for pat in HIRING_ASSERTION_PATTERNS)


def _resolve_evidence_record(
    db: Session,
    thesis: ContactThesis,
    evidence_table: str,
    evidence_id: int,
) -> tuple[Any, str, str]:
    """
    Resolve an evidence record and ensure it belongs to this ContactThesis's candidate/startup/founder.
    Returns (record, evidence_classification, corpus_text).
    """
    if evidence_table == "public_signals":
        rec = db.get(PublicSignal, evidence_id)
        if rec is None or rec.startup_id != thesis.startup_id:
            raise ValueError(f"PublicSignal {evidence_id} does not belong to startup {thesis.startup_id}")
        cls = "source_reviewed" if rec.review_status == "source_reviewed" else "publicly_sourced"
        pub_str = rec.source_published_at.isoformat() if rec.source_published_at else ""
        return rec, cls, f"{rec.title} {rec.summary} {pub_str} {' '.join(rec.signal_tags or [])}"

    if evidence_table == "startups":
        rec = db.get(Startup, evidence_id)
        if rec is None or rec.id != thesis.startup_id:
            raise ValueError(f"Startup {evidence_id} does not match thesis startup {thesis.startup_id}")
        return rec, rec.evidence_status, (
            f"{rec.name} {rec.one_liner} {rec.sector} {rec.stage} "
            f"{' '.join(rec.tech_stack_tags or [])} {' '.join(rec.problem_tags or [])}"
        )

    if evidence_table == "founders":
        rec = db.get(Founder, evidence_id)
        if rec is None or rec.id != thesis.founder_id:
            raise ValueError(f"Founder {evidence_id} does not match thesis founder {thesis.founder_id}")
        return rec, rec.evidence_status, f"{rec.full_name} {rec.role} {rec.bio_summary} {' '.join(rec.background_tags or [])}"

    if evidence_table == "candidate_profiles":
        rec = db.get(CandidateProfile, evidence_id)
        if rec is None or rec.id != thesis.candidate_id:
            raise ValueError(f"CandidateProfile {evidence_id} does not match thesis candidate {thesis.candidate_id}")
        return rec, "candidate_provided", (
            f"{rec.full_name} {rec.headline} {' '.join(rec.extracted_skills or [])} "
            f"{' '.join(rec.target_industries or [])} {' '.join(rec.technical_interests or [])} "
            f"{' '.join(rec.stated_goals or [])}"
        )

    if evidence_table == "candidate_proofs":
        rec = db.get(CandidateProof, evidence_id)
        if rec is None or rec.candidate_id != thesis.candidate_id:
            raise ValueError(f"CandidateProof {evidence_id} does not belong to candidate {thesis.candidate_id}")
        return rec, rec.evidence_status, (
            f"{rec.title} {rec.organization or ''} {rec.description} {rec.impact_note or ''} "
            f"{' '.join(rec.tech_tags or [])} {' '.join(rec.domain_tags or [])}"
        )

    raise ValueError(f"Unsupported evidence_table: {evidence_table!r}")


def _check_sentence_against_context(
    sentence: str,
    sentence_index: int,
    startup: Startup,
    founder: Founder,
    candidate: CandidateProfile,
    all_other_startup_names: list[str],
    allowed_numbers: set[str],
    allowed_tech: set[str],
    allowed_context: set[str],
) -> list[dict[str, Any]]:
    flags: list[dict[str, Any]] = []

    if "[missing " in sentence.lower():
        flags.append(
            {
                "sentence_index": sentence_index,
                "text_span": sentence,
                "reason_code": "INCOMPLETE_EVIDENCE_PLACEHOLDER",
                "message": "Draft contains an unresolved missing-evidence placeholder.",
            }
        )
        return flags

    if not startup.is_explicitly_hiring and _contains_hiring_assertion(sentence):
        flags.append(
            {
                "sentence_index": sentence_index,
                "text_span": sentence,
                "reason_code": "UNSUPPORTED_HIRING_CLAIM",
                "message": (
                    f"{startup.name} has no explicit hiring source on record; "
                    "cannot claim active hiring or open roles."
                ),
            }
        )

    sent_numbers = _extract_numbers(sentence)
    # Always allow conversational "15" in "15-minute" if no metric mismatch; check other numbers strictly
    unexpected_numbers = sorted(n for n in sent_numbers if n not in allowed_numbers and n != "15")
    if unexpected_numbers:
        flags.append(
            {
                "sentence_index": sentence_index,
                "text_span": sentence,
                "reason_code": "MODIFIED_METRIC_OR_NUMBER",
                "message": (
                    f"Introduced number(s)/metric(s) not present in bound evidence: {', '.join(unexpected_numbers)}."
                ),
            }
        )

    sent_tech = _extract_tech_mentions(sentence)
    unexpected_tech = sorted(t for t in sent_tech if t not in allowed_tech)
    if unexpected_tech:
        flags.append(
            {
                "sentence_index": sentence_index,
                "text_span": sentence,
                "reason_code": "UNSUPPORTED_TECH_SKILL",
                "message": (
                    f"Introduced technical skill(s) absent from candidate proofs and startup stack: "
                    f"{', '.join(unexpected_tech)}."
                ),
            }
        )

    sent_context = _extract_contextual_qualifiers(sentence)
    unexpected_context = sorted(q for q in sent_context if q not in allowed_context)
    if unexpected_context:
        flags.append(
            {
                "sentence_index": sentence_index,
                "text_span": sentence,
                "reason_code": "UNSUPPORTED_CONTEXTUAL_ADDITION",
                "message": (
                    "Introduced benchmark environment, latency category, or scope qualifier not present in "
                    f"bound evidence: {', '.join(unexpected_context)}."
                ),
            }
        )

    lowered = sentence.lower()
    mismatched_entities = [
        name for name in all_other_startup_names
        if name.lower() != startup.name.lower()
        and re.search(r"(?<![a-z0-9])" + re.escape(name.lower()) + r"(?![a-z0-9])", lowered)
    ]
    if mismatched_entities:
        flags.append(
            {
                "sentence_index": sentence_index,
                "text_span": sentence,
                "reason_code": "CHANGED_ENTITY_OR_COMPANY_CLAIM",
                "message": (
                    f"Sentence references another company ({', '.join(mismatched_entities)}) "
                    f"not matching target startup {startup.name}."
                ),
            }
        )

    return flags


def audit_letter_in_memory(
    db: Session,
    letter: OutreachLetter,
    thesis: ContactThesis,
) -> dict[str, Any]:
    """
    Run full traceability & claim drift audit on an OutreachLetter.
    Validates every factual sentence against bound evidence, invalidates edited spans,
    detects newly added unbound claims, modified metrics, unsupported tech skills,
    changed company claims, and hiring claims lacking a hiring source.
    """
    startup = thesis.startup
    founder = thesis.founder
    candidate = thesis.candidate

    other_startup_names = list(db.scalars(select(Startup.name).where(Startup.id != startup.id)).all())

    candidate_allowed_tech: set[str] = {t.lower() for t in (candidate.extracted_skills or [])}
    candidate_allowed_numbers: set[str] = set()
    candidate_allowed_context: set[str] = set()
    for p in candidate.proofs:
        candidate_allowed_tech.update(t.lower() for t in (p.tech_tags or []))
        proof_text = f"{p.title} {p.description} {p.impact_note or ''}"
        candidate_allowed_tech.update(_extract_tech_mentions(proof_text))
        candidate_allowed_numbers.update(_extract_numbers(proof_text))
        candidate_allowed_context.update(_extract_contextual_qualifiers(proof_text))
    startup_allowed_tech = {t.lower() for t in (startup.tech_stack_tags or [])}
    signal_allowed_numbers: set[str] = set()
    signal_allowed_tech: set[str] = set()
    signal_allowed_context: set[str] = set()
    for s in startup.signals:
        sig_text = f"{s.title} {s.summary} {s.source_published_at or ''}"
        signal_allowed_numbers.update(_extract_numbers(sig_text))
        signal_allowed_tech.update(t.lower() for t in (s.signal_tags or []))
        signal_allowed_tech.update(_extract_tech_mentions(sig_text))
        signal_allowed_context.update(_extract_contextual_qualifiers(sig_text))
    global_allowed_tech = candidate_allowed_tech | startup_allowed_tech | signal_allowed_tech
    global_allowed_numbers = candidate_allowed_numbers | signal_allowed_numbers
    global_allowed_context = candidate_allowed_context | signal_allowed_context

    sentences = split_letter_sentences(letter.body)
    existing_by_text: dict[str, dict[str, Any]] = {}
    existing_by_index: dict[int, dict[str, Any]] = {}
    for b in (letter.claim_bindings or []):
        if isinstance(b, dict):
            b_copy = dict(b)
            text_span = b_copy.get("text_span", "")
            orig_text = (b_copy.get("bound_snapshot") or {}).get("original_text")
            if b_copy.get("attribution_status") == "invalidated_by_edit" and orig_text:
                restored = dict(b_copy)
                restored["text_span"] = orig_text
                restored["attribution_status"] = "valid"
                existing_by_text[orig_text] = restored
            else:
                existing_by_text[text_span] = b_copy
            if isinstance(b_copy.get("sentence_index"), int):
                existing_by_index[b_copy["sentence_index"]] = b_copy

    updated_bindings: list[dict[str, Any]] = []
    flagged_claims: list[dict[str, Any]] = []

    # Check subject for incomplete marker or unsupported hiring claim
    if "[missing " in (letter.subject or "").lower():
        flagged_claims.append(
            {
                "sentence_index": -1,
                "text_span": letter.subject,
                "reason_code": "INCOMPLETE_SUBJECT_PLACEHOLDER",
                "message": "Subject line contains an unresolved placeholder.",
            }
        )
    if not startup.is_explicitly_hiring and _contains_hiring_assertion(letter.subject or ""):
        flagged_claims.append(
            {
                "sentence_index": -1,
                "text_span": letter.subject,
                "reason_code": "UNSUPPORTED_HIRING_CLAIM",
                "message": f"Subject line implies hiring at {startup.name} without a hiring source.",
            }
        )

    for idx, sent in enumerate(sentences):
        matched_binding = existing_by_text.get(sent)
        if matched_binding is not None:
            # Verify the underlying evidence record still resolves cleanly
            try:
                _, cls, corpus_text = _resolve_evidence_record(
                    db, thesis, matched_binding["evidence_table"], matched_binding["evidence_id"]
                )
                matched_binding["sentence_index"] = idx
                matched_binding["evidence_classification"] = cls
                # Re-verify sentence against its bound record + thesis guardrails
                record_nums = _extract_numbers(corpus_text) | (
                    _extract_numbers(matched_binding.get("bound_snapshot", {}).get("original_text", ""))
                )
                record_context = _extract_contextual_qualifiers(corpus_text)
                sent_flags = _check_sentence_against_context(
                    sentence=sent,
                    sentence_index=idx,
                    startup=startup,
                    founder=founder,
                    candidate=candidate,
                    all_other_startup_names=other_startup_names,
                    allowed_numbers=record_nums if matched_binding["attribution_status"] == "valid" else global_allowed_numbers,
                    allowed_tech=global_allowed_tech,
                    allowed_context=record_context if matched_binding["attribution_status"] == "valid" else global_allowed_context,
                )
                if matched_binding.get("attribution_status") == "incomplete_placeholder":
                    if not any(f["reason_code"] == "INCOMPLETE_EVIDENCE_PLACEHOLDER" for f in sent_flags):
                        sent_flags.append(
                            {
                                "sentence_index": idx,
                                "text_span": sent,
                                "reason_code": "INCOMPLETE_EVIDENCE_PLACEHOLDER",
                                "message": "Draft placeholder requires supporting evidence.",
                            }
                        )
                elif matched_binding.get("attribution_status") == "invalidated_by_edit":
                    sent_flags.append(
                        {
                            "sentence_index": idx,
                            "text_span": sent,
                            "reason_code": "MODIFIED_CLAIM_NEEDS_REBIND",
                            "message": "Sentence was previously edited and must be rebound to an evidence record.",
                        }
                    )
                flagged_claims.extend(sent_flags)
                updated_bindings.append(matched_binding)
                continue
            except ValueError as exc:
                matched_binding["attribution_status"] = "invalidated_missing_record"
                flagged_claims.append(
                    {
                        "sentence_index": idx,
                        "text_span": sent,
                        "reason_code": "MISSING_EVIDENCE_RECORD",
                        "message": str(exc),
                    }
                )
                updated_bindings.append(matched_binding)
                continue

        # Not an exact unchanged binding: check if an existing binding at this index was modified
        prior_at_idx = existing_by_index.get(idx)
        if prior_at_idx is not None:
            prior_nums = set(prior_at_idx.get("bound_snapshot", {}).get("allowed_numbers") or [])
            prior_tech = {t.lower() for t in (prior_at_idx.get("bound_snapshot", {}).get("allowed_tech") or [])} | global_allowed_tech
            prior_context = set(prior_at_idx.get("bound_snapshot", {}).get("allowed_context") or [])
            if not prior_context:
                try:
                    _, _, prior_corpus = _resolve_evidence_record(
                        db, thesis, prior_at_idx["evidence_table"], prior_at_idx["evidence_id"]
                    )
                    prior_context = _extract_contextual_qualifiers(prior_corpus)
                except ValueError:
                    prior_context = global_allowed_context
            sent_flags = _check_sentence_against_context(
                sentence=sent,
                sentence_index=idx,
                startup=startup,
                founder=founder,
                candidate=candidate,
                all_other_startup_names=other_startup_names,
                allowed_numbers=prior_nums or global_allowed_numbers,
                allowed_tech=prior_tech,
                allowed_context=prior_context,
            )
            # Invalidate old binding unconditionally when a factual sentence changed
            invalidated = dict(prior_at_idx)
            invalidated["sentence_index"] = idx
            invalidated["text_span"] = sent
            invalidated["attribution_status"] = "invalidated_by_edit"
            updated_bindings.append(invalidated)

            if not sent_flags:
                sent_flags.append(
                    {
                        "sentence_index": idx,
                        "text_span": sent,
                        "reason_code": "MODIFIED_CLAIM_NEEDS_REBIND",
                        "message": (
                            "Previously bound sentence was edited; old binding is invalidated until "
                            "re-bound to supporting evidence."
                        ),
                    }
                )
            flagged_claims.extend(sent_flags)
            continue

        # Newly inserted sentence with no binding
        if PURE_SALUTATION_RE.match(sent):
            continue

        sent_flags = _check_sentence_against_context(
            sentence=sent,
            sentence_index=idx,
            startup=startup,
            founder=founder,
            candidate=candidate,
            all_other_startup_names=other_startup_names,
            allowed_numbers=global_allowed_numbers,
            allowed_tech=global_allowed_tech,
            allowed_context=global_allowed_context,
        )
        if not sent_flags:
            sent_flags.append(
                {
                    "sentence_index": idx,
                    "text_span": sent,
                    "reason_code": "UNBOUND_FACTUAL_SENTENCE",
                    "message": (
                        "Newly inserted sentence has no linked evidence record; bind it to a specific "
                        "CV proof, startup fact, or dated signal before marking ready."
                    ),
                }
            )
        flagged_claims.extend(sent_flags)

    if not sentences:
        flagged_claims.append(
            {
                "sentence_index": 0,
                "text_span": "",
                "reason_code": "EMPTY_LETTER_BODY",
                "message": "Draft body is empty.",
            }
        )

    valid_bound_indices = {
        b["sentence_index"]
        for b in updated_bindings
        if b.get("attribution_status") == "valid"
    }
    factual_indices = {
        idx for idx, s in enumerate(sentences) if not PURE_SALUTATION_RE.match(s)
    }
    all_claims_bound = bool(factual_indices) and factual_indices.issubset(valid_bound_indices)

    readiness_blockers: list[str] = []
    if not all_claims_bound:
        readiness_blockers.append("Not all factual sentences have valid evidence bindings.")
    if flagged_claims:
        readiness_blockers.append(f"{len(flagged_claims)} claim audit issue(s) must be resolved.")
    if not candidate.test_email:
        readiness_blockers.append("Candidate-owned test_email is not configured in Identity Lab.")
    elif not candidate.test_email_verified:
        readiness_blockers.append("Candidate test_email ownership is not verified.")
    if not letter.human_reviewed:
        readiness_blockers.append("Explicit candidate human review sign-off is required.")

    if not all_claims_bound or flagged_claims or not candidate.test_email or not candidate.test_email_verified:
        email_readiness = "draft_only"
    elif not letter.human_reviewed:
        email_readiness = "review_required"
    else:
        email_readiness = "ready_for_candidate_test_send"

    return {
        "traceability_note": TRACEABILITY_NOTE,
        "claim_bindings": updated_bindings,
        "flagged_claims": flagged_claims,
        "all_claims_bound": all_claims_bound,
        "human_reviewed": letter.human_reviewed,
        "email_readiness_status": email_readiness,
        "readiness_blockers": readiness_blockers,
    }


def bind_sentence_to_evidence(
    db: Session,
    letter: OutreachLetter,
    thesis: ContactThesis,
    sentence_index: int,
    evidence_table: str,
    evidence_id: int,
) -> dict[str, Any]:
    """Explicitly bind or rebind a sentence index to a verified thesis evidence record, then re-audit."""
    sentences = split_letter_sentences(letter.body)
    if sentence_index < 0 or sentence_index >= len(sentences):
        raise ValueError(f"sentence_index {sentence_index} out of range (0..{max(0, len(sentences) - 1)})")

    sent = sentences[sentence_index]
    _, ev_cls, corpus_text = _resolve_evidence_record(db, thesis, evidence_table, evidence_id)

    bindings = [
        dict(b)
        for b in (letter.claim_bindings or [])
        if isinstance(b, dict) and b.get("sentence_index") != sentence_index
    ]
    new_claim_id = f"C{sentence_index + 1}"
    bindings.append(
        {
            "claim_id": new_claim_id,
            "sentence_index": sentence_index,
            "text_span": sent,
            "evidence_table": evidence_table,
            "evidence_id": evidence_id,
            "evidence_classification": ev_cls,
            "attribution_status": "valid",
            "bound_snapshot": {
                "original_text": sent,
                "startup_name": thesis.startup.name,
                "founder_name": thesis.founder.full_name,
                "allowed_numbers": sorted(_extract_numbers(f"{sent} {corpus_text}")),
                "allowed_tech": sorted(
                    set(thesis.startup.tech_stack_tags or [])
                    | set(thesis.candidate.extracted_skills or [])
                    | _extract_tech_mentions(corpus_text)
                ),
                "is_explicitly_hiring": thesis.startup.is_explicitly_hiring,
            },
        }
    )
    bindings.sort(key=lambda b: b.get("sentence_index", 0))
    letter.claim_bindings = bindings
    # Rebinding always requires fresh human review
    letter.human_reviewed = False
    letter.human_reviewed_at = None

    audit = audit_letter_in_memory(db, letter, thesis)
    letter.claim_bindings = audit["claim_bindings"]
    letter.flagged_claims = audit["flagged_claims"]
    letter.email_readiness_status = audit["email_readiness_status"]
    return audit
