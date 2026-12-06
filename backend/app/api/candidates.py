from datetime import datetime, timedelta, timezone
import hashlib
import hmac
from pathlib import Path
import secrets
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.config import settings
from app.database import get_db
from app.fixtures.synthetic_candidates import load_synthetic_candidate_fixtures
from app.models import CandidateProfile, CandidateProof
from app.schemas.identity import (
    CVUploadResponse,
    CandidateDeleteResponse,
    CandidateProfileResponse,
    CandidateProfileSummary,
    CandidateProfileUpdate,
    CandidateProofConfirmRequest,
    CandidateProofCorroborateRequest,
    CandidateProofCreate,
    CandidateProofExternalUrlRequest,
    CandidateProofResponse,
    CandidateProofUpdate,
    TestEmailConfirmRequest,
    TestEmailConfirmResponse,
    TestEmailVerificationRequestResponse,
)
from app.services.cv_extractor import extract_cv_from_pdf
from app.services.cv_upload import (
    CVUploadValidationError,
    delete_stored_cv_file,
    read_bounded_upload_bytes,
    validate_and_store_pdf,
)
from app.services.email_delivery import (
    EmailTransport,
    get_default_email_transport,
    is_founder_email,
)


router = APIRouter(prefix="/api/candidates", tags=["Identity Lab"])


def _get_upload_dir() -> Path:
    return Path(settings.cv_upload_dir)


def _require_full_local_mode(action_label: str) -> None:
    if settings.synthetic_demo_only:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"{action_label} is disabled in public synthetic-only demo mode.",
        )


def _load_profile_or_404(db: Session, candidate_id: int) -> CandidateProfile:
    stmt = (
        select(CandidateProfile)
        .options(selectinload(CandidateProfile.proofs))
        .where(CandidateProfile.id == candidate_id)
    )
    profile = db.scalar(stmt)
    if profile is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Candidate profile not found.")
    if settings.synthetic_demo_only and not profile.is_synthetic_fixture:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Personal candidate profiles are inaccessible in public synthetic-only demo mode.",
        )
    return profile


def _load_proof_or_404(db: Session, candidate_id: int, proof_id: int) -> CandidateProof:
    _load_profile_or_404(db, candidate_id)
    proof = db.scalar(
        select(CandidateProof).where(
            CandidateProof.id == proof_id,
            CandidateProof.candidate_id == candidate_id,
        )
    )
    if proof is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Candidate proof not found.")
    return proof


@router.get("", response_model=list[CandidateProfileSummary])
def list_candidates(db: Session = Depends(get_db)) -> list[CandidateProfile]:
    stmt = select(CandidateProfile)
    if settings.synthetic_demo_only:
        stmt = stmt.where(CandidateProfile.is_synthetic_fixture.is_(True))
    stmt = stmt.order_by(CandidateProfile.updated_at.desc(), CandidateProfile.id.desc())
    return list(db.scalars(stmt).all())


@router.post("/fixtures/load", response_model=list[CandidateProfileResponse], status_code=status.HTTP_200_OK)
def load_synthetic_fixtures(db: Session = Depends(get_db)) -> list[CandidateProfile]:
    """Load the 3 clearly labeled synthetic candidate test fixtures (test data only)."""
    profiles = load_synthetic_candidate_fixtures(db)
    return [_load_profile_or_404(db, p.id) for p in profiles]


@router.post("/upload-cv", response_model=CVUploadResponse, status_code=status.HTTP_201_CREATED)
async def upload_cv(
    file: UploadFile = File(...),
    candidate_id: Optional[int] = Form(default=None),
    db: Session = Depends(get_db),
) -> CVUploadResponse:
    """
    Validate and extract a candidate PDF CV via PyMuPDF.
    Never infers or auto-confirms candidate goals; preserves page provenance (e.g. 'CV p.1').
    """
    _require_full_local_mode("Personal PDF CV upload")
    upload_dir = _get_upload_dir()
    try:
        raw_bytes = await read_bounded_upload_bytes(file, settings.max_cv_upload_bytes)
        validated = validate_and_store_pdf(
            raw_bytes=raw_bytes,
            original_filename=file.filename,
            upload_dir=upload_dir,
            max_bytes=settings.max_cv_upload_bytes,
            max_pages=settings.max_cv_pages,
        )
    except CVUploadValidationError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc
    finally:
        await file.close()

    try:
        extracted = extract_cv_from_pdf(validated.stored_path, max_chars=settings.max_cv_extracted_chars)
    except Exception as exc:
        delete_stored_cv_file(validated.stored_filename, upload_dir=upload_dir)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Failed to extract readable content from PDF.",
        ) from exc

    if candidate_id is not None:
        profile = _load_profile_or_404(db, candidate_id)
        old_stored = profile.stored_cv_filename
        profile.full_name = extracted.full_name
        profile.headline = extracted.headline
        profile.location = extracted.location
        profile.contact_email = extracted.contact_email
        profile.contact_phone = extracted.contact_phone
        profile.github_url = extracted.github_url
        profile.portfolio_url = extracted.portfolio_url
        profile.cv_filename = validated.original_filename
        profile.stored_cv_filename = validated.stored_filename
        profile.raw_cv_text = extracted.raw_cv_text
        profile.extracted_skills = extracted.extracted_skills
        profile.extracted_domain_interests = extracted.extracted_domain_interests
        profile.extraction_status = extracted.extraction_status
        profile.extraction_warnings = extracted.extraction_warnings
        profile.profile_confirmed = False
        # Replace previously extracted candidate_provided proofs; preserve manual/confirmed if desired?
        # On fresh CV re-upload, clear old proofs cleanly so extraction matches the new CV.
        for existing_proof in list(profile.proofs):
            db.delete(existing_proof)
        db.flush()
        if old_stored and old_stored != validated.stored_filename:
            delete_stored_cv_file(old_stored, upload_dir=upload_dir)
    else:
        profile = CandidateProfile(
            full_name=extracted.full_name,
            headline=extracted.headline,
            location=extracted.location,
            contact_email=extracted.contact_email,
            contact_phone=extracted.contact_phone,
            github_url=extracted.github_url,
            portfolio_url=extracted.portfolio_url,
            cv_filename=validated.original_filename,
            stored_cv_filename=validated.stored_filename,
            raw_cv_text=extracted.raw_cv_text,
            extracted_skills=extracted.extracted_skills,
            extracted_domain_interests=extracted.extracted_domain_interests,
            target_industries=[],
            preferred_locations=[],
            technical_interests=[],
            stated_goals=[],
            stated_interests=[],
            target_stages=[],
            extraction_status=extracted.extraction_status,
            extraction_warnings=extracted.extraction_warnings,
            profile_confirmed=False,
            is_synthetic_fixture=False,
        )
        db.add(profile)
        db.flush()

    for draft in extracted.proofs:
        db.add(
            CandidateProof(
                candidate_id=profile.id,
                proof_type=draft.proof_type,
                title=draft.title,
                organization=draft.organization,
                description=draft.description,
                tech_tags=draft.tech_tags,
                domain_tags=draft.domain_tags,
                impact_note=draft.impact_note,
                source_location=draft.source_location,
                external_url=draft.external_url,
                evidence_status="candidate_provided",
                is_uncertain=draft.is_uncertain,
                confidence_note=draft.confidence_note,
            )
        )

    db.commit()
    refreshed = _load_profile_or_404(db, profile.id)
    return CVUploadResponse(
        profile=CandidateProfileResponse.model_validate(refreshed),
        page_count=extracted.page_count,
        extracted_proof_count=len(refreshed.proofs),
        message="CV parsed for review. Confirm extracted proofs and set your goals before matching.",
    )


@router.get("/{candidate_id}", response_model=CandidateProfileResponse)
def get_candidate(candidate_id: int, db: Session = Depends(get_db)) -> CandidateProfile:
    return _load_profile_or_404(db, candidate_id)


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _as_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def _hash_otp(code: str, salt: str) -> str:
    digest = hmac.new(salt.encode("utf-8"), code.encode("utf-8"), hashlib.sha256).hexdigest()
    return f"{salt}${digest}"


def _verify_otp_hash(submitted_code: str, stored_hash: str) -> bool:
    if "$" not in stored_hash:
        return False
    salt, expected_digest = stored_hash.split("$", 1)
    actual_digest = hmac.new(salt.encode("utf-8"), submitted_code.encode("utf-8"), hashlib.sha256).hexdigest()
    return hmac.compare_digest(actual_digest, expected_digest)


@router.patch("/{candidate_id}/preferences", response_model=CandidateProfileResponse)
def update_candidate_preferences(
    candidate_id: int,
    payload: CandidateProfileUpdate,
    db: Session = Depends(get_db),
) -> CandidateProfile:
    profile = _load_profile_or_404(db, candidate_id)
    updates = payload.model_dump(exclude_unset=True)
    if "test_email" in updates:
        new_test_email = updates["test_email"]
        if new_test_email and is_founder_email(db, new_test_email):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Cannot set candidate test_email to a curated founder address.",
            )
        if new_test_email != profile.test_email:
            profile.test_email_verified = False
            profile.test_email_verification_hash = None
            profile.test_email_verification_expires_at = None
            profile.test_email_verify_attempts = 0
            profile.test_email_verified_at = None
    for field_name, value in updates.items():
        setattr(profile, field_name, value)
    db.commit()
    return _load_profile_or_404(db, candidate_id)


@router.post("/{candidate_id}/test-email/request-verification", response_model=TestEmailVerificationRequestResponse)
def request_test_email_verification(
    candidate_id: int,
    db: Session = Depends(get_db),
    transport: EmailTransport = Depends(get_default_email_transport),
) -> TestEmailVerificationRequestResponse:
    """
    Issue a hashed, expiring, rate-limited, one-time ownership OTP to candidate.test_email via SMTP.
    Blocks founder addresses and never logs or exposes plaintext codes.
    """
    _require_full_local_mode("Outbound SMTP test-email verification")
    profile = _load_profile_or_404(db, candidate_id)
    if not profile.test_email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Set a candidate test_email in preferences before requesting verification.",
        )
    if is_founder_email(db, profile.test_email):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Founder addresses cannot be used as candidate test_email.",
        )

    now = _utc_now()
    window_start = _as_utc(profile.test_email_otp_window_start)
    window_delta = timedelta(seconds=settings.otp_rate_limit_window_seconds)
    if window_start is None or (now - window_start) >= window_delta:
        profile.test_email_otp_window_start = now
        profile.test_email_otp_requests_count = 0

    if profile.test_email_otp_requests_count >= settings.otp_max_requests_per_window:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=(
                f"OTP request rate limit exceeded (max {settings.otp_max_requests_per_window} requests "
                f"per {settings.otp_rate_limit_window_seconds // 60} minutes)."
            ),
        )

    code = secrets.token_hex(4).upper()
    salt = secrets.token_hex(16)
    profile.test_email_verified = False
    profile.test_email_verified_at = None
    profile.test_email_verification_hash = _hash_otp(code, salt)
    profile.test_email_verification_expires_at = now + timedelta(seconds=settings.otp_expiry_seconds)
    profile.test_email_verify_attempts = 0
    profile.test_email_otp_requests_count += 1
    db.commit()

    result = transport.send(
        to_email=profile.test_email,
        subject="WHYME.NOW Test-Email Ownership Verification",
        body=(
            f"Your WHYME.NOW candidate test-email verification code is: {code}\n"
            f"This one-time code expires in {settings.otp_expiry_seconds // 60} minutes."
        ),
    )
    return TestEmailVerificationRequestResponse(
        candidate_id=profile.id,
        test_email=profile.test_email,
        test_email_verified=profile.test_email_verified,
        accepted_by_smtp=result.accepted_by_smtp,
        status="verification_accepted_by_smtp" if result.accepted_by_smtp else result.status,
        message=(
            f"Verification challenge accepted by SMTP for {profile.test_email}. "
            "SMTP acceptance does not guarantee inbox delivery; confirm the one-time code before expiry."
            if result.accepted_by_smtp
            else "SMTP transport is unavailable; ownership cannot be verified for live SMTP sending. "
            "Local preview and Copy/Export Draft remain available."
        ),
    )


@router.post("/{candidate_id}/test-email/confirm", response_model=TestEmailConfirmResponse)
def confirm_test_email_ownership(
    candidate_id: int,
    payload: TestEmailConfirmRequest,
    db: Session = Depends(get_db),
) -> TestEmailConfirmResponse:
    """Confirm ownership of candidate.test_email using the one-time expiring hashed OTP."""
    profile = _load_profile_or_404(db, candidate_id)
    if (
        not profile.test_email
        or not profile.test_email_verification_hash
        or not profile.test_email_verification_expires_at
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No active test-email verification challenge found for this candidate.",
        )
    if is_founder_email(db, profile.test_email):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Founder addresses cannot be verified as candidate test_email.",
        )

    now = _utc_now()
    expires_at = _as_utc(profile.test_email_verification_expires_at)
    if expires_at is None or now > expires_at:
        profile.test_email_verification_hash = None
        profile.test_email_verification_expires_at = None
        profile.test_email_verify_attempts = 0
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Verification code has expired. Request a new code.",
        )

    if profile.test_email_verify_attempts >= settings.otp_max_verify_attempts:
        profile.test_email_verification_hash = None
        profile.test_email_verification_expires_at = None
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Maximum OTP verification attempts exceeded. Request a new verification code.",
        )

    submitted = payload.verification_code.strip().upper()
    if not _verify_otp_hash(submitted, profile.test_email_verification_hash):
        profile.test_email_verify_attempts += 1
        if profile.test_email_verify_attempts >= settings.otp_max_verify_attempts:
            profile.test_email_verification_hash = None
            profile.test_email_verification_expires_at = None
            db.commit()
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Maximum OTP verification attempts exceeded; active code invalidated.",
            )
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid test-email verification code.",
        )

    # One-time use: clear hash and expiry immediately upon verification
    profile.test_email_verified = True
    profile.test_email_verified_at = now
    profile.test_email_verification_hash = None
    profile.test_email_verification_expires_at = None
    profile.test_email_verify_attempts = 0
    db.commit()
    db.refresh(profile)
    db.refresh(profile)

    return TestEmailConfirmResponse(
        candidate_id=profile.id,
        test_email=profile.test_email,
        test_email_verified=True,
        test_email_verified_at=profile.test_email_verified_at,
        message=f"Verified ownership of candidate test_email {profile.test_email}.",
    )


@router.post("/{candidate_id}/save", response_model=CandidateProfileResponse)
def save_confirmed_profile(candidate_id: int, db: Session = Depends(get_db)) -> CandidateProfile:
    """Explicit save/confirmation step completing Upload -> Extract -> Review -> Edit -> Confirm -> Save."""
    profile = _load_profile_or_404(db, candidate_id)
    profile.profile_confirmed = True
    profile.extraction_status = "saved"
    db.commit()
    return _load_profile_or_404(db, candidate_id)


@router.get("/{candidate_id}/proofs", response_model=list[CandidateProofResponse])
def list_candidate_proofs(candidate_id: int, db: Session = Depends(get_db)) -> list[CandidateProof]:
    profile = _load_profile_or_404(db, candidate_id)
    return list(profile.proofs)


@router.post("/{candidate_id}/proofs", response_model=CandidateProofResponse, status_code=status.HTTP_201_CREATED)
def add_candidate_proof(
    candidate_id: int,
    payload: CandidateProofCreate,
    db: Session = Depends(get_db),
) -> CandidateProof:
    _load_profile_or_404(db, candidate_id)
    confidence_note = (
        "External URL attached; pending inspection of linked evidence before external corroboration."
        if payload.external_url
        else None
    )
    proof = CandidateProof(
        candidate_id=candidate_id,
        proof_type=payload.proof_type,
        title=payload.title,
        organization=payload.organization,
        description=payload.description,
        tech_tags=[t.strip().lower() for t in payload.tech_tags if t.strip()],
        domain_tags=[t.strip().lower() for t in payload.domain_tags if t.strip()],
        impact_note=payload.impact_note,
        source_location=payload.source_location,
        external_url=payload.external_url,
        evidence_status="candidate_provided",
        is_uncertain=False,
        confidence_note=confidence_note,
    )
    db.add(proof)
    db.commit()
    db.refresh(proof)
    return proof


@router.patch("/{candidate_id}/proofs/{proof_id}", response_model=CandidateProofResponse)
def edit_candidate_proof(
    candidate_id: int,
    proof_id: int,
    payload: CandidateProofUpdate,
    db: Session = Depends(get_db),
) -> CandidateProof:
    proof = _load_proof_or_404(db, candidate_id, proof_id)
    updates = payload.model_dump(exclude_unset=True)
    substantive_fields = {"proof_type", "title", "organization", "description", "impact_note"}
    edited_substantive = bool(substantive_fields.intersection(updates.keys()))
    for field_name, value in updates.items():
        if field_name in {"tech_tags", "domain_tags"} and value is not None:
            value = [t.strip().lower() for t in value if t.strip()]
        setattr(proof, field_name, value)
    if edited_substantive and proof.evidence_status == "externally_corroborated":
        proof.evidence_status = "candidate_confirmed"
        proof.confidence_note = "Edited after inspection; linked external evidence must be re-inspected."
    db.commit()
    db.refresh(proof)
    return proof


@router.post("/{candidate_id}/proofs/{proof_id}/confirm", response_model=CandidateProofResponse)
def confirm_candidate_proof(
    candidate_id: int,
    proof_id: int,
    payload: CandidateProofConfirmRequest,
    db: Session = Depends(get_db),
) -> CandidateProof:
    """
    Mark a proof as candidate_confirmed (explicitly distinct from independent verification).
    Attaching an external URL alone does not upgrade to externally_corroborated.
    """
    proof = _load_proof_or_404(db, candidate_id, proof_id)
    if payload.confirmed:
        if proof.evidence_status != "externally_corroborated":
            proof.evidence_status = "candidate_confirmed"
        proof.is_uncertain = False
        if proof.external_url and proof.evidence_status != "externally_corroborated":
            proof.confidence_note = (
                "Candidate-confirmed with external URL attached; pending inspection of linked evidence."
            )
        elif proof.evidence_status == "candidate_confirmed":
            proof.confidence_note = None
    else:
        proof.evidence_status = "candidate_provided"
    db.commit()
    db.refresh(proof)
    return proof


@router.post("/{candidate_id}/proofs/{proof_id}/external-url", response_model=CandidateProofResponse)
def attach_external_evidence_url(
    candidate_id: int,
    proof_id: int,
    payload: CandidateProofExternalUrlRequest,
    db: Session = Depends(get_db),
) -> CandidateProof:
    """
    Attach an external HTTP(S) URL. Syntax validity does not prove the claim;
    status remains candidate_confirmed (or candidate_provided) until explicitly inspected.
    """
    proof = _load_proof_or_404(db, candidate_id, proof_id)
    proof.external_url = payload.external_url
    if proof.evidence_status == "externally_corroborated":
        proof.evidence_status = "candidate_confirmed"
    proof.is_uncertain = False
    proof.confidence_note = (
        "External URL attached; pending inspection of linked evidence before external corroboration."
    )
    db.commit()
    db.refresh(proof)
    return proof


@router.post("/{candidate_id}/proofs/{proof_id}/corroborate", response_model=CandidateProofResponse)
def mark_proof_externally_corroborated(
    candidate_id: int,
    proof_id: int,
    payload: CandidateProofCorroborateRequest,
    db: Session = Depends(get_db),
) -> CandidateProof:
    """Explicitly promote a proof to externally_corroborated only after linked evidence is inspected."""
    proof = _load_proof_or_404(db, candidate_id, proof_id)
    if not proof.external_url:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot mark proof externally_corroborated without an attached external_url.",
        )
    if not payload.inspected:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Linked evidence must be inspected (inspected=true) before external corroboration.",
        )
    proof.evidence_status = "externally_corroborated"
    proof.is_uncertain = False
    proof.confidence_note = f"Inspected external evidence: {payload.inspection_note.strip()}"
    db.commit()
    db.refresh(proof)
    return proof


@router.delete("/{candidate_id}/proofs/{proof_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_candidate_proof(candidate_id: int, proof_id: int, db: Session = Depends(get_db)) -> None:
    _require_full_local_mode("Destructive proof deletion")
    proof = _load_proof_or_404(db, candidate_id, proof_id)
    db.delete(proof)
    db.commit()


@router.post("/reset", response_model=CandidateDeleteResponse)
def reset_candidate_data(
    include_synthetic: bool = Query(default=False),
    db: Session = Depends(get_db),
) -> CandidateDeleteResponse:
    """Delete candidate profiles, extracted text, proofs, theses, and stored private CV files."""
    _require_full_local_mode("Destructive candidate reset")
    stmt = select(CandidateProfile)
    if not include_synthetic:
        stmt = stmt.where(CandidateProfile.is_synthetic_fixture.is_(False))
    profiles = list(db.scalars(stmt).all())

    upload_dir = _get_upload_dir()
    deleted_ids: list[int] = []
    deleted_files = 0
    for prof in profiles:
        deleted_ids.append(prof.id)
        if delete_stored_cv_file(prof.stored_cv_filename, upload_dir=upload_dir):
            deleted_files += 1
        db.delete(prof)

    db.commit()
    return CandidateDeleteResponse(
        deleted_candidate_ids=deleted_ids,
        deleted_cv_files=deleted_files,
        message=f"Reset complete: removed {len(deleted_ids)} candidate profile(s) and {deleted_files} stored CV file(s).",
    )


@router.delete("/{candidate_id}", response_model=CandidateDeleteResponse)
def delete_candidate_profile(candidate_id: int, db: Session = Depends(get_db)) -> CandidateDeleteResponse:
    """Permanently delete a candidate profile, all cascading data, and any stored CV file."""
    _require_full_local_mode("Destructive candidate deletion")
    profile = _load_profile_or_404(db, candidate_id)
    upload_dir = _get_upload_dir()
    deleted_files = 1 if delete_stored_cv_file(profile.stored_cv_filename, upload_dir=upload_dir) else 0
    db.delete(profile)
    db.commit()
    return CandidateDeleteResponse(
        deleted_candidate_ids=[candidate_id],
        deleted_cv_files=deleted_files,
        message=f"Deleted candidate profile {candidate_id} and {deleted_files} stored CV file(s).",
    )
