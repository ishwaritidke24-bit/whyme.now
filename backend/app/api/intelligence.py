from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.config import settings
from app.database import get_db
from app.models import (
    CandidateProfile,
    ContactThesis,
    Founder,
    OutreachLetter,
    PublicSignal,
    RelationshipEvent,
    Startup,
)
from app.seed import ensure_minimum_curated_founders
from app.schemas.intelligence import (
    AuditReportResponse,
    BatchLetterCreateRequest,
    CalculateMatchesRequest,
    CandidateDiscoveryResponse,
    CandidateTestSendRequest,
    CandidateTestSendResponse,
    ClaimBindRequest,
    ContactThesisResponse,
    DiscoverStartupsRequest,
    EmailReadinessResponse,
    FounderDetailResponse,
    FounderEmailDiscoveryResponse,
    FounderEmailVerificationResponse,
    HumanReviewRequest,
    LetterEditRequest,
    LetterExportRequest,
    LetterExportResponse,
    OutreachLetterResponse,
    RankedFounderMatchResponse,
    RelationshipEventCreate,
    RelationshipEventResponse,
    SaveDiscoveredStartupRequest,
    SaveDiscoveredStartupResponse,
    ScoreBreakdownResponse,
    StartupDetailResponse,
)
from app.services.claim_auditor import audit_letter_in_memory, bind_sentence_to_evidence
from app.services.email_delivery import (
    EmailTransport,
    TestSendPolicyError,
    export_letter_draft,
    get_default_email_transport,
    send_candidate_test_email,
)
from app.services.letter_generator import create_draft_for_thesis
from app.services.startup_discovery import (
    DiscoveryUnavailableError,
    DiscoveryUpstreamError,
    get_cached_discovery_for_candidate,
    run_live_startup_discovery,
    save_discovered_startup_to_db,
)
from app.services.three_why_engine import (
    calculate_founder_matches_for_candidate,
    regenerate_single_thesis,
    sort_ranked_theses_with_diversity,
)
from app.services.email_discovery import discover_founder_public_email
from app.services.truzelo_client import (
    TruzeloApiError,
    TruzeloConfigurationError,
    verify_email_with_truzelo,
)


router = APIRouter(prefix="/api", tags=["Three-Why Intelligence"])


def _assert_candidate_demo_allowed(candidate: CandidateProfile) -> None:
    if settings.synthetic_demo_only and not candidate.is_synthetic_fixture:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Personal candidate data is inaccessible in public synthetic-only demo mode.",
        )


def _load_thesis_or_404(db: Session, thesis_id: int) -> ContactThesis:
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
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Contact Thesis not found.")
    _assert_candidate_demo_allowed(thesis.candidate)
    return thesis


def _load_letter_with_thesis_or_404(db: Session, letter_id: int) -> tuple[OutreachLetter, ContactThesis]:
    letter = db.get(OutreachLetter, letter_id)
    if letter is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Outreach letter not found.")
    thesis = _load_thesis_or_404(db, letter.thesis_id)
    return letter, thesis


def _compute_email_actionability_meta(thesis: ContactThesis) -> tuple[bool, bool, str]:
    f = thesis.founder
    founder_email_ok = bool(f.email and f.email.strip() and f.email_publicly_listed)
    startup_founders = list(getattr(thesis.startup, "founders", None) or [f])
    startup_email_ok = any(
        bool(sf.email and sf.email.strip() and sf.email_publicly_listed)
        for sf in startup_founders
    )
    if founder_email_ok:
        ver_status = (f.email_verification_status or "").lower()
        if ver_status == "safe" or f.email_deliverability_checked == "mx_valid":
            label = "Email verified safe"
        elif ver_status == "catch_all" or f.email_deliverability_checked == "smtp_inconclusive":
            label = "Catch-all / unconfirmed"
        elif ver_status == "risky":
            label = "Risky email"
        elif ver_status == "invalid" or f.email_deliverability_checked == "invalid":
            label = "Invalid email"
        else:
            label = "Founder email available"
    elif f.email_discovery_status == "not_found":
        label = "No public email found"
    else:
        label = "Not yet discovered"
    return founder_email_ok, startup_email_ok, label


def _thesis_to_ranked_match(db: Session, thesis: ContactThesis) -> RankedFounderMatchResponse:
    primary_sig = db.get(PublicSignal, thesis.primary_signal_id) if thesis.primary_signal_id else None
    f_avail, s_avail, action_label = _compute_email_actionability_meta(thesis)
    return RankedFounderMatchResponse(
        thesis_id=thesis.id,
        candidate_id=thesis.candidate_id,
        founder=thesis.founder,
        startup=thesis.startup,
        primary_signal=primary_sig,
        why_them_score=thesis.why_them_score,
        why_me_score=thesis.why_me_score,
        why_now_score=thesis.why_now_score,
        contribution_potential=thesis.contribution_potential,
        signal_freshness=thesis.signal_freshness,
        overall_rank_score=thesis.overall_rank_score,
        research_status=thesis.research_status,  # type: ignore[arg-type]
        evidence_warnings=thesis.evidence_warnings,
        why_them_summary=thesis.why_them_summary,
        why_me_summary=thesis.why_me_summary,
        why_now_summary=thesis.why_now_summary,
        founder_email_available=f_avail,
        startup_email_available=s_avail,
        email_actionability_label=action_label,
        reference_date=thesis.reference_date,
    )


def _thesis_to_detail_response(db: Session, thesis: ContactThesis) -> ContactThesisResponse:
    primary_sig = db.get(PublicSignal, thesis.primary_signal_id) if thesis.primary_signal_id else None
    return ContactThesisResponse(
        id=thesis.id,
        candidate_id=thesis.candidate_id,
        startup_id=thesis.startup_id,
        founder_id=thesis.founder_id,
        primary_signal_id=thesis.primary_signal_id,
        startup=thesis.startup,
        founder=thesis.founder,
        primary_signal=primary_sig,
        why_them_summary=thesis.why_them_summary,
        why_them_evidence=thesis.why_them_evidence,
        why_me_summary=thesis.why_me_summary,
        why_me_proof_ids=thesis.why_me_proof_ids,
        why_now_summary=thesis.why_now_summary,
        why_now_signal_ids=thesis.why_now_signal_ids,
        why_them_score=thesis.why_them_score,
        why_me_score=thesis.why_me_score,
        why_now_score=thesis.why_now_score,
        contribution_potential=thesis.contribution_potential,
        signal_freshness=thesis.signal_freshness,
        overall_rank_score=thesis.overall_rank_score,
        score_breakdown=thesis.score_breakdown,
        evidence_warnings=thesis.evidence_warnings,
        research_status=thesis.research_status,
        reference_date=thesis.reference_date,
        generated_at=thesis.generated_at,
    )


# ---------------------------------------------------------------------------
# Curated Startups & Individual Founder Profile Views
# ---------------------------------------------------------------------------

@router.get("/startups", response_model=list[StartupDetailResponse])
def list_curated_startups(db: Session = Depends(get_db)) -> list[Startup]:
    stmt = (
        select(Startup)
        .options(selectinload(Startup.founders), selectinload(Startup.signals))
        .where(Startup.is_synthetic_fixture.is_(False))
        .order_by(Startup.id.asc())
    )
    return list(db.scalars(stmt).all())


@router.get("/startups/{startup_id}", response_model=StartupDetailResponse)
def get_startup_dossier(startup_id: int, db: Session = Depends(get_db)) -> Startup:
    stmt = (
        select(Startup)
        .options(selectinload(Startup.founders), selectinload(Startup.signals))
        .where(Startup.id == startup_id)
    )
    startup = db.scalar(stmt)
    if startup is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Startup not found.")
    return startup


@router.get("/founders/{founder_id}", response_model=FounderDetailResponse)
def get_founder_profile(founder_id: int, db: Session = Depends(get_db)) -> FounderDetailResponse:
    founder = db.scalar(
        select(Founder)
        .options(selectinload(Founder.startup).selectinload(Startup.signals))
        .where(Founder.id == founder_id)
    )
    if founder is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Founder not found.")
    founder_signals = [
        s for s in founder.startup.signals if s.founder_id in (None, founder.id)
    ]
    return FounderDetailResponse(
        id=founder.id,
        startup_id=founder.startup_id,
        slug=founder.slug,
        full_name=founder.full_name,
        role=founder.role,
        bio_summary=founder.bio_summary,
        background_tags=founder.background_tags,
        source_url=founder.source_url,
        captured_at=founder.captured_at,
        evidence_status=founder.evidence_status,
        review_status=founder.review_status,
        email=founder.email,
        email_publicly_listed=founder.email_publicly_listed,
        email_source_url=founder.email_source_url,
        email_discovery_status=founder.email_discovery_status,
        email_discovery_provider=founder.email_discovery_provider,
        email_discovered_at=founder.email_discovered_at,
        email_discovery_notes=founder.email_discovery_notes,
        email_deliverability_checked=founder.email_deliverability_checked,
        email_verification_status=founder.email_verification_status,
        email_verification_score=founder.email_verification_score,
        email_verification_reason=founder.email_verification_reason,
        email_verified_at=founder.email_verified_at,
        founder_ownership_confirmed=founder.founder_ownership_confirmed,
        linkedin_url=founder.linkedin_url,
        x_url=founder.x_url,
        github_url=founder.github_url,
        startup=founder.startup,
        signals=founder_signals,
    )


@router.post("/founders/{founder_id}/discover-email", response_model=FounderEmailDiscoveryResponse)
def discover_founder_email_route(
    founder_id: int,
    db: Session = Depends(get_db),
) -> FounderEmailDiscoveryResponse:
    """
    Search credible public sources (and optional Apollo API when APOLLO_API_KEY is configured)
    for a published professional email for this founder. Never guesses patterns.
    """
    if settings.synthetic_demo_only:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Live external discovery calls are disabled in public synthetic-only demo mode.",
        )

    founder = db.scalar(
        select(Founder).options(selectinload(Founder.startup)).where(Founder.id == founder_id)
    )
    if founder is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Founder not found.")

    # Reuse already discovered public email instead of repeating paid/rate-limited lookups
    if founder.email and founder.email_publicly_listed and founder.email_discovery_status == "found":
        return FounderEmailDiscoveryResponse(
            founder_id=founder.id,
            email=founder.email,
            email_publicly_listed=founder.email_publicly_listed,
            email_source_url=founder.email_source_url,
            email_discovery_status="found",
            email_discovery_provider=founder.email_discovery_provider or "public_web_research",
            email_discovery_notes=founder.email_discovery_notes or "Using already-sourced public email.",
            checked_urls=[founder.email_source_url] if founder.email_source_url else [],
            discovered_at=founder.email_discovered_at or datetime.now(timezone.utc),
        )

    res = discover_founder_public_email(founder, founder.startup)
    founder.email_discovered_at = res.checked_at
    founder.email_discovery_provider = res.provider
    founder.email_discovery_notes = res.notes
    if res.found and res.email:
        founder.email = res.email
        founder.email_publicly_listed = True
        founder.email_source_url = res.source_url
        founder.email_discovery_status = "found"
        founder.email_verification_status = "unknown"
        founder.email_deliverability_checked = "none"
    else:
        founder.email = None
        founder.email_publicly_listed = False
        founder.email_source_url = None
        founder.email_discovery_status = "not_found"
        founder.email_verification_status = "unknown"
        founder.email_deliverability_checked = "none"

    db.commit()
    db.refresh(founder)
    return FounderEmailDiscoveryResponse(
        founder_id=founder.id,
        email=founder.email,
        email_publicly_listed=founder.email_publicly_listed,
        email_source_url=founder.email_source_url,
        email_discovery_status=founder.email_discovery_status,
        email_discovery_provider=founder.email_discovery_provider,
        email_discovery_notes=founder.email_discovery_notes,
        checked_urls=res.checked_urls,
        discovered_at=res.checked_at,
    )


@router.post("/founders/{founder_id}/verify-email", response_model=FounderEmailVerificationResponse)
def verify_founder_public_email(
    founder_id: int,
    force: bool = Query(default=False),
    db: Session = Depends(get_db),
) -> FounderEmailVerificationResponse:
    """
    Verify an already publicly sourced founder email using Truzelo /api/verify.
    Never guesses missing emails and never classifies catch-all domains as Safe.
    """
    if settings.synthetic_demo_only:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Live external verification calls are disabled in public synthetic-only demo mode.",
        )

    founder = db.get(Founder, founder_id)
    if founder is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Founder not found.")
    if not founder.email or not founder.email_publicly_listed or not founder.email_source_url:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No discovered founder email to verify. Run Find Email first.",
        )

    if founder.email_verified_at is not None and not force:
        return FounderEmailVerificationResponse(
            founder_id=founder.id,
            email=founder.email,
            email_source_url=founder.email_source_url,
            email_verification_status=founder.email_verification_status,
            email_verification_score=founder.email_verification_score,
            email_verification_reason=founder.email_verification_reason,
            email_deliverability_checked=founder.email_deliverability_checked,
            checked_at=founder.email_verified_at,
        )

    try:
        result = verify_email_with_truzelo(founder.email)
    except TruzeloConfigurationError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
    except TruzeloApiError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc

    founder.email_verification_status = result.verification_status
    founder.email_verification_score = result.score
    founder.email_verification_reason = result.reason
    founder.email_deliverability_checked = result.deliverability_checked
    founder.email_verified_at = result.checked_at
    db.commit()
    db.refresh(founder)

    return FounderEmailVerificationResponse(
        founder_id=founder.id,
        email=founder.email,
        email_source_url=founder.email_source_url,
        email_verification_status=founder.email_verification_status,
        email_verification_score=founder.email_verification_score,
        email_verification_reason=founder.email_verification_reason,
        email_deliverability_checked=founder.email_deliverability_checked,
        checked_at=result.checked_at,
    )


# ---------------------------------------------------------------------------
# Ranked Founder Matches & Contact Theses
# ---------------------------------------------------------------------------

@router.post("/candidates/{candidate_id}/matches/calculate", response_model=list[RankedFounderMatchResponse])
def calculate_founder_matches(
    candidate_id: int,
    payload: Optional[CalculateMatchesRequest] = None,
    db: Session = Depends(get_db),
) -> list[RankedFounderMatchResponse]:
    candidate = db.get(CandidateProfile, candidate_id)
    if candidate is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Candidate profile not found.")
    _assert_candidate_demo_allowed(candidate)
    ref_date = payload.reference_date if payload else None
    ensure_minimum_curated_founders(db)
    try:
        theses = calculate_founder_matches_for_candidate(db, candidate_id, reference_date=ref_date)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

    # Re-load with relations for serialization
    reloaded = [
        _load_thesis_or_404(db, t.id)
        for t in theses
    ]
    return [_thesis_to_ranked_match(db, t) for t in reloaded]


@router.get("/candidates/{candidate_id}/founders", response_model=list[RankedFounderMatchResponse])
def list_ranked_founders(
    candidate_id: int,
    sector: Optional[str] = Query(default=None),
    stage: Optional[str] = Query(default=None),
    city: Optional[str] = Query(default=None),
    research_status: Optional[str] = Query(default=None),
    is_explicitly_hiring: Optional[bool] = Query(default=None),
    has_public_email: Optional[bool] = Query(default=None),
    min_rank_score: Optional[float] = Query(default=None, ge=0.0, le=100.0),
    search: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
) -> list[RankedFounderMatchResponse]:
    candidate = db.get(CandidateProfile, candidate_id)
    if candidate is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Candidate profile not found.")
    _assert_candidate_demo_allowed(candidate)

    stmt = (
        select(ContactThesis)
        .options(
            selectinload(ContactThesis.startup).selectinload(Startup.founders),
            selectinload(ContactThesis.founder),
        )
        .where(ContactThesis.candidate_id == candidate_id)
    )
    theses = sort_ranked_theses_with_diversity(list(db.scalars(stmt).all()))

    results: list[RankedFounderMatchResponse] = []
    search_low = search.strip().lower() if search else None

    for t in theses:
        if sector and sector.lower() not in t.startup.sector.lower():
            continue
        if stage and t.startup.stage.lower() != stage.lower():
            continue
        if city and city.lower() not in t.startup.city.lower():
            continue
        if research_status and t.research_status != research_status:
            continue
        if is_explicitly_hiring is not None and t.startup.is_explicitly_hiring != is_explicitly_hiring:
            continue
        if has_public_email is not None and bool(t.founder.email_publicly_listed) != has_public_email:
            continue
        if min_rank_score is not None and t.overall_rank_score < min_rank_score:
            continue
        if search_low:
            haystack = (
                f"{t.founder.full_name} {t.founder.role} {t.founder.bio_summary} "
                f"{t.startup.name} {t.startup.sector} {t.startup.one_liner}"
            ).lower()
            if search_low not in haystack:
                continue
        results.append(_thesis_to_ranked_match(db, t))

    return results


@router.get("/candidates/{candidate_id}/discover-startups", response_model=CandidateDiscoveryResponse)
def get_candidate_live_discovery_cache(
    candidate_id: int,
    db: Session = Depends(get_db),
) -> CandidateDiscoveryResponse:
    candidate = db.get(CandidateProfile, candidate_id)
    if candidate is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Candidate profile not found.")
    _assert_candidate_demo_allowed(candidate)
    res = get_cached_discovery_for_candidate(db, candidate_id)
    return CandidateDiscoveryResponse(**res)


@router.post("/candidates/{candidate_id}/discover-startups", response_model=CandidateDiscoveryResponse)
def discover_candidate_startups_live(
    candidate_id: int,
    payload: Optional[DiscoverStartupsRequest] = None,
    db: Session = Depends(get_db),
) -> CandidateDiscoveryResponse:
    candidate = db.get(CandidateProfile, candidate_id)
    if candidate is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Candidate profile not found.")
    _assert_candidate_demo_allowed(candidate)
    req = payload or DiscoverStartupsRequest()
    try:
        res = run_live_startup_discovery(
            db,
            candidate_id,
            force_refresh=req.force_refresh,
            max_queries=req.max_queries,
            reference_date=req.reference_date,
        )
    except DiscoveryUnavailableError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
    except DiscoveryUpstreamError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return CandidateDiscoveryResponse(**res)


@router.post("/candidates/{candidate_id}/discover-startups/save", response_model=SaveDiscoveredStartupResponse)
def save_discovered_candidate_startup(
    candidate_id: int,
    payload: SaveDiscoveredStartupRequest,
    db: Session = Depends(get_db),
) -> SaveDiscoveredStartupResponse:
    candidate = db.get(CandidateProfile, candidate_id)
    if candidate is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Candidate profile not found.")
    _assert_candidate_demo_allowed(candidate)
    if settings.synthetic_demo_only:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Saving discovered startups is disabled in public synthetic-only demo mode.",
        )
    try:
        res = save_discovered_startup_to_db(
            db,
            candidate_id,
            startup_slug=payload.startup_slug,
            run_id=payload.run_id,
            reference_date=payload.reference_date,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    return SaveDiscoveredStartupResponse(**res)


@router.get("/theses/{thesis_id}", response_model=ContactThesisResponse)
def get_contact_thesis(thesis_id: int, db: Session = Depends(get_db)) -> ContactThesisResponse:
    thesis = _load_thesis_or_404(db, thesis_id)
    return _thesis_to_detail_response(db, thesis)


@router.get("/theses/{thesis_id}/score-breakdown", response_model=ScoreBreakdownResponse)
def get_thesis_score_breakdown(thesis_id: int, db: Session = Depends(get_db)) -> ScoreBreakdownResponse:
    thesis = _load_thesis_or_404(db, thesis_id)
    return ScoreBreakdownResponse(
        thesis_id=thesis.id,
        candidate_id=thesis.candidate_id,
        founder_id=thesis.founder_id,
        startup_id=thesis.startup_id,
        reference_date=thesis.reference_date,
        why_them_score=thesis.why_them_score,
        why_me_score=thesis.why_me_score,
        why_now_score=thesis.why_now_score,
        contribution_potential=thesis.contribution_potential,
        signal_freshness=thesis.signal_freshness,
        overall_rank_score=thesis.overall_rank_score,
        research_status=thesis.research_status,
        evidence_warnings=thesis.evidence_warnings,
        score_breakdown=thesis.score_breakdown,
    )


@router.post("/theses/{thesis_id}/regenerate", response_model=ContactThesisResponse)
def regenerate_contact_thesis(
    thesis_id: int,
    payload: Optional[CalculateMatchesRequest] = None,
    db: Session = Depends(get_db),
) -> ContactThesisResponse:
    _load_thesis_or_404(db, thesis_id)
    ref_date = payload.reference_date if payload else None
    try:
        regenerate_single_thesis(db, thesis_id, reference_date=ref_date)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    thesis = _load_thesis_or_404(db, thesis_id)
    return _thesis_to_detail_response(db, thesis)


# ---------------------------------------------------------------------------
# Letter Room: Drafts, Claim Auditing, Rebinding, Human Sign-Off, Test Send, Export
# ---------------------------------------------------------------------------

@router.post("/theses/{thesis_id}/letters", response_model=OutreachLetterResponse, status_code=status.HTTP_201_CREATED)
def generate_outreach_letter(thesis_id: int, db: Session = Depends(get_db)) -> OutreachLetter:
    _load_thesis_or_404(db, thesis_id)
    try:
        return create_draft_for_thesis(db, thesis_id)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.post(
    "/candidates/{candidate_id}/letters/batch",
    response_model=list[OutreachLetterResponse],
    status_code=status.HTTP_201_CREATED,
)
def generate_batch_outreach_letters(
    candidate_id: int,
    payload: BatchLetterCreateRequest,
    db: Session = Depends(get_db),
) -> list[OutreachLetter]:
    """Generate a separate personalised draft for each selected recommended company/founder thesis."""
    candidate = db.get(CandidateProfile, candidate_id)
    if candidate is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Candidate profile not found.")
    _assert_candidate_demo_allowed(candidate)

    unique_ids: list[int] = []
    for tid in payload.thesis_ids:
        if tid not in unique_ids:
            unique_ids.append(tid)

    letters: list[OutreachLetter] = []
    for tid in unique_ids:
        thesis = _load_thesis_or_404(db, tid)
        if thesis.candidate_id != candidate_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Thesis {tid} does not belong to candidate {candidate_id}.",
            )
        letters.append(create_draft_for_thesis(db, tid))
    return letters


@router.get("/candidates/{candidate_id}/letters", response_model=list[OutreachLetterResponse])
def list_candidate_letters(candidate_id: int, db: Session = Depends(get_db)) -> list[OutreachLetter]:
    candidate = db.get(CandidateProfile, candidate_id)
    if candidate is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Candidate profile not found.")
    _assert_candidate_demo_allowed(candidate)
    stmt = (
        select(OutreachLetter)
        .join(ContactThesis, OutreachLetter.thesis_id == ContactThesis.id)
        .where(ContactThesis.candidate_id == candidate_id)
        .order_by(OutreachLetter.updated_at.desc(), OutreachLetter.id.desc())
    )
    return list(db.scalars(stmt).all())


@router.get("/letters/{letter_id}", response_model=OutreachLetterResponse)
def get_outreach_letter(letter_id: int, db: Session = Depends(get_db)) -> OutreachLetter:
    letter, _ = _load_letter_with_thesis_or_404(db, letter_id)
    return letter


@router.delete("/letters/{letter_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_outreach_letter(letter_id: int, db: Session = Depends(get_db)) -> None:
    if settings.synthetic_demo_only:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Draft deletion is disabled in public synthetic-only demo mode.",
        )
    letter, _ = _load_letter_with_thesis_or_404(db, letter_id)
    db.delete(letter)
    db.commit()


@router.patch("/letters/{letter_id}", response_model=OutreachLetterResponse)
def edit_outreach_letter(
    letter_id: int,
    payload: LetterEditRequest,
    db: Session = Depends(get_db),
) -> OutreachLetter:
    letter, thesis = _load_letter_with_thesis_or_404(db, letter_id)
    updates = payload.model_dump(exclude_unset=True)

    text_changed = False
    if "sender_email" in updates:
        letter.sender_email = (updates["sender_email"] or "").strip() or None
    if "recipient_email" in updates:
        letter.recipient_email = (updates["recipient_email"] or "").strip() or None
    if "subject" in updates and updates["subject"] is not None and updates["subject"] != letter.subject:
        letter.subject = updates["subject"]
        text_changed = True
    if "body" in updates and updates["body"] is not None and updates["body"] != letter.body:
        letter.body = updates["body"]
        text_changed = True
    if "recommended_channel" in updates and updates["recommended_channel"] is not None:
        letter.recommended_channel = updates["recommended_channel"]

    if text_changed:
        letter.human_reviewed = False
        letter.human_reviewed_at = None

    audit = audit_letter_in_memory(db, letter, thesis)
    letter.claim_bindings = audit["claim_bindings"]
    letter.flagged_claims = audit["flagged_claims"]
    letter.email_readiness_status = audit["email_readiness_status"]
    db.commit()
    db.refresh(letter)
    return letter


@router.post("/letters/{letter_id}/audit", response_model=AuditReportResponse)
def audit_outreach_letter(letter_id: int, db: Session = Depends(get_db)) -> AuditReportResponse:
    letter, thesis = _load_letter_with_thesis_or_404(db, letter_id)
    audit = audit_letter_in_memory(db, letter, thesis)
    letter.claim_bindings = audit["claim_bindings"]
    letter.flagged_claims = audit["flagged_claims"]
    letter.email_readiness_status = audit["email_readiness_status"]
    db.commit()
    return AuditReportResponse(
        letter_id=letter.id,
        traceability_note=audit["traceability_note"],
        all_claims_bound=audit["all_claims_bound"],
        human_reviewed=audit["human_reviewed"],
        email_readiness_status=audit["email_readiness_status"],
        readiness_blockers=audit["readiness_blockers"],
        claim_bindings=audit["claim_bindings"],
        flagged_claims=audit["flagged_claims"],
    )


@router.post("/letters/{letter_id}/bind-claim", response_model=AuditReportResponse)
def bind_or_rebind_claim(
    letter_id: int,
    payload: ClaimBindRequest,
    db: Session = Depends(get_db),
) -> AuditReportResponse:
    letter, thesis = _load_letter_with_thesis_or_404(db, letter_id)
    try:
        audit = bind_sentence_to_evidence(
            db=db,
            letter=letter,
            thesis=thesis,
            sentence_index=payload.sentence_index,
            evidence_table=payload.evidence_table,
            evidence_id=payload.evidence_id,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    db.commit()
    return AuditReportResponse(
        letter_id=letter.id,
        traceability_note=audit["traceability_note"],
        all_claims_bound=audit["all_claims_bound"],
        human_reviewed=audit["human_reviewed"],
        email_readiness_status=audit["email_readiness_status"],
        readiness_blockers=audit["readiness_blockers"],
        claim_bindings=audit["claim_bindings"],
        flagged_claims=audit["flagged_claims"],
    )


@router.post("/letters/{letter_id}/review", response_model=OutreachLetterResponse)
def sign_off_human_review(
    letter_id: int,
    payload: HumanReviewRequest,
    db: Session = Depends(get_db),
) -> OutreachLetter:
    letter, thesis = _load_letter_with_thesis_or_404(db, letter_id)
    audit = audit_letter_in_memory(db, letter, thesis)
    letter.claim_bindings = audit["claim_bindings"]
    letter.flagged_claims = audit["flagged_claims"]

    if payload.human_reviewed:
        if not audit["all_claims_bound"] or audit["flagged_claims"]:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot approve human review while claims are unbound or flagged.",
            )
        letter.human_reviewed = True
        letter.human_reviewed_at = datetime.now(timezone.utc)
        db.add(
            RelationshipEvent(
                thesis_id=thesis.id,
                letter_id=letter.id,
                event_type="human_reviewed",
                notes="Candidate explicitly reviewed and confirmed cited claims.",
                is_synthetic_fixture=thesis.candidate.is_synthetic_fixture,
            )
        )
    else:
        letter.human_reviewed = False
        letter.human_reviewed_at = None

    re_audit = audit_letter_in_memory(db, letter, thesis)
    letter.email_readiness_status = re_audit["email_readiness_status"]
    db.commit()
    db.refresh(letter)
    return letter


@router.get("/letters/{letter_id}/readiness", response_model=EmailReadinessResponse)
def get_email_readiness(letter_id: int, db: Session = Depends(get_db)) -> EmailReadinessResponse:
    letter, thesis = _load_letter_with_thesis_or_404(db, letter_id)
    audit = audit_letter_in_memory(db, letter, thesis)
    letter.claim_bindings = audit["claim_bindings"]
    letter.flagged_claims = audit["flagged_claims"]
    letter.email_readiness_status = audit["email_readiness_status"]
    db.commit()

    founder = thesis.founder
    if founder.founder_ownership_confirmed and founder.email:
        founder_email_status = "founder_ownership_confirmed"
    elif founder.email_publicly_listed and founder.email:
        founder_email_status = "email_publicly_listed_unconfirmed_owner"
    else:
        founder_email_status = "missing"

    return EmailReadinessResponse(
        letter_id=letter.id,
        thesis_id=thesis.id,
        research_status=thesis.research_status,
        email_readiness_status=audit["email_readiness_status"],
        all_claims_bound=audit["all_claims_bound"],
        flagged_claim_count=len(audit["flagged_claims"]),
        human_reviewed=audit["human_reviewed"],
        candidate_test_email=thesis.candidate.test_email,
        candidate_test_email_verified=thesis.candidate.test_email_verified,
        founder_email_status=founder_email_status,
        readiness_blockers=audit["readiness_blockers"],
        note=(
            "Founder-directed sending is disabled in this assignment. "
            "SMTP test sending requires verified ownership of the candidate's own test_email; "
            "local preview and Copy/Export are available independently."
        ),
    )


@router.post("/letters/{letter_id}/test-send", response_model=CandidateTestSendResponse)
def test_send_to_candidate(
    letter_id: int,
    payload: CandidateTestSendRequest,
    db: Session = Depends(get_db),
    transport: EmailTransport = Depends(get_default_email_transport),
) -> CandidateTestSendResponse:
    if settings.synthetic_demo_only:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                "Outbound SMTP test sending is disabled in public synthetic-only demo mode. "
                "Use Copy Draft or Export w/ Citations instead."
            ),
        )
    letter, thesis = _load_letter_with_thesis_or_404(db, letter_id)
    try:
        res = send_candidate_test_email(
            db=db,
            letter=letter,
            thesis=thesis,
            destination_email=payload.destination_email,
            transport=transport,
        )
    except TestSendPolicyError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc
    return CandidateTestSendResponse(**res)


@router.post("/letters/{letter_id}/export", response_model=LetterExportResponse)
def copy_or_export_letter(
    letter_id: int,
    payload: LetterExportRequest,
    db: Session = Depends(get_db),
) -> LetterExportResponse:
    letter, thesis = _load_letter_with_thesis_or_404(db, letter_id)
    res = export_letter_draft(db=db, letter=letter, thesis=thesis, mode=payload.mode)
    return LetterExportResponse(**res)


# ---------------------------------------------------------------------------
# Relationship Log (Follow-ups, Replies, Coffee Chats)
# ---------------------------------------------------------------------------

@router.get("/candidates/{candidate_id}/log", response_model=list[RelationshipEventResponse])
def list_candidate_relationship_log(candidate_id: int, db: Session = Depends(get_db)) -> list[RelationshipEvent]:
    candidate = db.get(CandidateProfile, candidate_id)
    if candidate is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Candidate profile not found.")
    _assert_candidate_demo_allowed(candidate)
    stmt = (
        select(RelationshipEvent)
        .join(ContactThesis, RelationshipEvent.thesis_id == ContactThesis.id)
        .where(ContactThesis.candidate_id == candidate_id)
        .order_by(RelationshipEvent.occurred_at.desc(), RelationshipEvent.id.desc())
    )
    return list(db.scalars(stmt).all())


@router.post("/theses/{thesis_id}/events", response_model=RelationshipEventResponse, status_code=status.HTTP_201_CREATED)
def add_relationship_event(
    thesis_id: int,
    payload: RelationshipEventCreate,
    db: Session = Depends(get_db),
) -> RelationshipEvent:
    thesis = _load_thesis_or_404(db, thesis_id)
    event = RelationshipEvent(
        thesis_id=thesis.id,
        letter_id=None,
        event_type=payload.event_type,
        notes=payload.notes,
        follow_up_date=payload.follow_up_date,
        metadata_json={},
        is_synthetic_fixture=payload.is_synthetic_fixture or thesis.candidate.is_synthetic_fixture,
    )
    db.add(event)
    db.commit()
    db.refresh(event)
    return event
