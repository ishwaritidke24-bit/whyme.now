from io import BytesIO
from pathlib import Path

import pymupdf  # PyMuPDF
from fastapi.testclient import TestClient
from PIL import Image
import pytest
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas
from sqlalchemy import delete, func, select
from sqlalchemy.orm import sessionmaker

from app.config import settings
from app.database import build_engine, get_db, init_db
from app.fixtures.synthetic_candidates import build_synthetic_cv_pdf_bytes
from app.main import create_app
from app.models import CandidateProfile, CandidateProof, Founder, Startup
from app.seed import seed_curated_database


@pytest.fixture()
def client_and_dirs(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_path = tmp_path / "m2_test.db"
    upload_dir = tmp_path / "private_cvs"
    db_url = f"sqlite:///{db_path.as_posix()}"

    monkeypatch.setattr(settings, "cv_upload_dir", str(upload_dir))
    engine = build_engine(db_url)
    init_db(engine)
    SessionTesting = sessionmaker(bind=engine, autocommit=False, autoflush=False)

    with SessionTesting() as db:
        seed_curated_database(db)

    app = create_app()

    def override_get_db():
        with SessionTesting() as db:
            yield db

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as client:
        yield client, upload_dir, SessionTesting

    engine.dispose()


def _make_multipage_synthetic_cv() -> bytes:
    page1 = [
        "Aarav Kulkarni",
        "Backend & Systems Engineer | Bengaluru",
        "aarav.kulkarni.fixture@example.invalid | +91 98765 43210",
        "https://github.com/synthetic-aarav-kulkarni | https://synthetic-aarav.invalid",
        "Experience",
        "Backend Engineering Intern | Synthetic CloudWorks",
        "- Built Python and FastAPI log workers backed by ClickHouse and Redis.",
        "- Processed 40,000 synthetic events/min with 0 dropped batches in staging.",
        "Projects",
        "Quantized LLM Inference Proxy | https://github.com/synthetic-aarav-kulkarni/vllm-proxy",
        "- Reduced p95 latency from 420ms to 180ms using vLLM and PyTorch.",
        "Skills",
        "Python, FastAPI, PyTorch, vLLM, ClickHouse, Redis, Docker, PostgreSQL",
    ]
    page2 = [
        "Education",
        "B.Tech Computer Science | Synthetic Institute of Technology",
        "- Coursework in distributed systems and compilers.",
        "Interests",
        "AI Infrastructure, Distributed Systems, Developer Tools",
    ]
    return build_synthetic_cv_pdf_bytes([page1, page2])


def _make_encrypted_pdf_bytes() -> bytes:
    src = pymupdf.open()
    page = src.new_page()
    page.insert_text((72, 72), "Encrypted Synthetic Resume")
    encrypted = src.tobytes(
        encryption=pymupdf.PDF_ENCRYPT_AES_256,
        user_pw="secret123",
        owner_pw="owner123",
    )
    src.close()
    return encrypted


def _make_image_only_pdf_bytes() -> bytes:
    img = Image.new("RGB", (200, 100), color=(240, 236, 228))
    img_buf = BytesIO()
    img.save(img_buf, format="PNG")
    img_buf.seek(0)

    pdf_buf = BytesIO()
    c = canvas.Canvas(pdf_buf, pagesize=A4)
    c.drawImage(ImageReader(img_buf), 72, 600, width=200, height=100)
    c.save()
    return pdf_buf.getvalue()


def test_valid_multipage_pdf_extraction_and_provenance(client_and_dirs) -> None:
    client, upload_dir, _ = client_and_dirs
    pdf_bytes = _make_multipage_synthetic_cv()

    resp = client.post(
        "/api/candidates/upload-cv",
        files={"file": ("../../malicious/aarav_cv.pdf", pdf_bytes, "application/pdf")},
    )
    assert resp.status_code == 201
    data = resp.json()
    assert data["page_count"] == 2
    profile = data["profile"]

    assert profile["full_name"] == "Aarav Kulkarni"
    assert profile["location"] == "Bengaluru"
    assert profile["contact_email"] == "aarav.kulkarni.fixture@example.invalid"
    assert profile["github_url"] == "https://github.com/synthetic-aarav-kulkarni"
    assert profile["portfolio_url"] == "https://synthetic-aarav.invalid"
    assert profile["extraction_status"] == "extracted_pending_review"
    assert profile["profile_confirmed"] is False
    # Never auto-confirm candidate goals
    assert profile["stated_goals"] == []
    assert profile["target_industries"] == []
    assert "python" in profile["extracted_skills"]
    assert "ai-infrastructure" in profile["extracted_domain_interests"]

    # Safe filename sanitized and stored privately without path traversal
    assert "/" not in profile["cv_filename"]
    stored_files = list(upload_dir.glob("*.pdf"))
    assert len(stored_files) == 1
    assert not list(upload_dir.glob("whyme_stage_*"))

    proofs = profile["proofs"]
    proof_types = {p["proof_type"] for p in proofs}
    assert "experience" in proof_types
    assert "project" in proof_types or "oss" in proof_types
    assert "education" in proof_types

    # Every extracted proof starts as candidate_provided with CV page provenance
    for p in proofs:
        assert p["evidence_status"] == "candidate_provided"
        assert p["source_location"] in {"CV p.1", "CV p.2"}

    edu_proofs = [p for p in proofs if p["proof_type"] == "education"]
    assert any(p["source_location"] == "CV p.2" for p in edu_proofs)
    exp_or_proj = [p for p in proofs if p["proof_type"] in {"experience", "project", "oss"}]
    assert any(p["impact_note"] and ("40,000" in p["impact_note"] or "180ms" in p["impact_note"]) for p in exp_or_proj)


def test_match_calculation_restores_missing_curated_founders(tmp_path: Path) -> None:
    db_url = f"sqlite:///{(tmp_path / 'missing_founders.db').as_posix()}"
    engine = build_engine(db_url)
    init_db(engine)
    SessionTesting = sessionmaker(bind=engine, autocommit=False, autoflush=False)

    with SessionTesting() as db:
        seed_curated_database(db)
        db.execute(delete(Founder))
        candidate = CandidateProfile(
            full_name="Resume Match Test",
            headline="Python backend engineer",
            extracted_skills=["Python", "FastAPI"],
            extracted_domain_interests=["AI infrastructure"],
            target_industries=["AI infrastructure"],
            technical_interests=["RAG"],
        )
        db.add(candidate)
        db.commit()
        candidate_id = candidate.id
        assert db.scalar(select(func.count(Founder.id))) == 0

    app = create_app()

    def override_get_db():
        with SessionTesting() as db:
            yield db

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as client:
        response = client.post(f"/api/candidates/{candidate_id}/matches/calculate")

    assert response.status_code == 200
    matches = response.json()
    assert len(matches) >= 5
    assert all(match["founder"]["full_name"] for match in matches)

    with SessionTesting() as db:
        assert db.scalar(select(func.count(Founder.id))) >= 5
    engine.dispose()


def test_rejects_unsupported_file_types_and_forged_extensions(client_and_dirs) -> None:
    client, _, _ = client_and_dirs

    # Unsupported .txt extension
    r1 = client.post(
        "/api/candidates/upload-cv",
        files={"file": ("resume.txt", b"Plain text resume", "text/plain")},
    )
    assert r1.status_code == 415

    # Forged .pdf extension + application/pdf MIME containing plain text
    r2 = client.post(
        "/api/candidates/upload-cv",
        files={"file": ("forged.pdf", b"Not actually a PDF header", "application/pdf")},
    )
    assert r2.status_code == 400
    assert "invalid PDF signature" in r2.json()["detail"]

    # Forged .pdf extension containing PNG magic bytes
    r3 = client.post(
        "/api/candidates/upload-cv",
        files={"file": ("image.pdf", b"\x89PNG\r\n\x1a\nfakeimage", "application/pdf")},
    )
    assert r3.status_code == 400


def test_rejects_oversized_and_empty_uploads(client_and_dirs) -> None:
    client, _, _ = client_and_dirs

    # Empty PDF
    r_empty = client.post(
        "/api/candidates/upload-cv",
        files={"file": ("empty.pdf", b"", "application/pdf")},
    )
    assert r_empty.status_code == 400

    # Exceeds 5 MB limit
    oversized = b"%PDF-1.4\n" + (b"0" * (5 * 1024 * 1024 + 64))
    r_big = client.post(
        "/api/candidates/upload-cv",
        files={"file": ("huge.pdf", oversized, "application/pdf")},
    )
    assert r_big.status_code == 413


def test_rejects_corrupt_and_encrypted_pdfs(client_and_dirs) -> None:
    client, upload_dir, _ = client_and_dirs

    # Corrupt PDF (has %PDF- header but broken body)
    r_corrupt = client.post(
        "/api/candidates/upload-cv",
        files={"file": ("corrupt.pdf", b"%PDF-1.7\n%broken xref stream garbage", "application/pdf")},
    )
    assert r_corrupt.status_code == 400
    assert not list(upload_dir.glob("*"))

    # Encrypted PDF
    encrypted_bytes = _make_encrypted_pdf_bytes()
    r_enc = client.post(
        "/api/candidates/upload-cv",
        files={"file": ("locked.pdf", encrypted_bytes, "application/pdf")},
    )
    assert r_enc.status_code == 400
    assert "Encrypted" in r_enc.json()["detail"]
    assert not list(upload_dir.glob("*"))


def test_image_only_pdf_handled_honestly_without_fabrication(client_and_dirs) -> None:
    client, _, _ = client_and_dirs
    img_pdf = _make_image_only_pdf_bytes()

    resp = client.post(
        "/api/candidates/upload-cv",
        files={"file": ("scanned_cv.pdf", img_pdf, "application/pdf")},
    )
    assert resp.status_code == 201
    profile = resp.json()["profile"]
    assert profile["extraction_status"] == "image_only_no_text"
    assert profile["proofs"] == []
    assert any("image-only PDF" in w for w in profile["extraction_warnings"])


def test_candidate_crud_edit_confirm_external_url_and_full_deletion(client_and_dirs) -> None:
    client, upload_dir, SessionTesting = client_and_dirs
    pdf_bytes = _make_multipage_synthetic_cv()

    upload_resp = client.post(
        "/api/candidates/upload-cv",
        files={"file": ("aarav.pdf", pdf_bytes, "application/pdf")},
    )
    candidate_id = upload_resp.json()["profile"]["id"]
    assert len(list(upload_dir.glob("*.pdf"))) == 1

    # Update editable preferences & candidate-owned test email
    pref_resp = client.patch(
        f"/api/candidates/{candidate_id}/preferences",
        json={
            "target_industries": ["AI Infrastructure & Speech"],
            "target_stages": ["Seed", "Series A"],
            "preferred_locations": ["Bengaluru"],
            "technical_interests": ["llm inference", "observability"],
            "stated_goals": ["Contribute to low-latency AI infrastructure in India"],
            "test_email": "aarav.testbox@example.invalid",
        },
    )
    assert pref_resp.status_code == 200
    pref_data = pref_resp.json()
    assert pref_data["target_industries"] == ["AI Infrastructure & Speech"]
    assert pref_data["test_email"] == "aarav.testbox@example.invalid"

    # Add a manual proof unit
    add_resp = client.post(
        f"/api/candidates/{candidate_id}/proofs",
        json={
            "proof_type": "project",
            "title": "OpenTelemetry FastAPI Middleware",
            "description": "Custom trace propagation middleware for async Python workers.",
            "tech_tags": ["python", "fastapi", "opentelemetry"],
            "impact_note": "Zero dropped spans across 10k test requests.",
        },
    )
    assert add_resp.status_code == 201
    manual_proof = add_resp.json()
    assert manual_proof["evidence_status"] == "candidate_provided"

    # Edit proof unit
    edit_resp = client.patch(
        f"/api/candidates/{candidate_id}/proofs/{manual_proof['id']}",
        json={"title": "OpenTelemetry Async Python Middleware"},
    )
    assert edit_resp.status_code == 200
    assert edit_resp.json()["title"] == "OpenTelemetry Async Python Middleware"

    # Confirm proof -> candidate_confirmed (distinct from externally_corroborated)
    confirm_resp = client.post(
        f"/api/candidates/{candidate_id}/proofs/{manual_proof['id']}/confirm",
        json={"confirmed": True},
    )
    assert confirm_resp.status_code == 200
    assert confirm_resp.json()["evidence_status"] == "candidate_confirmed"

    # Reject non-HTTP external URL, then attach valid GitHub URL -> stays candidate_confirmed until inspected
    bad_url = client.post(
        f"/api/candidates/{candidate_id}/proofs/{manual_proof['id']}/external-url",
        json={"external_url": "javascript:alert(1)"},
    )
    assert bad_url.status_code == 422

    ext_resp = client.post(
        f"/api/candidates/{candidate_id}/proofs/{manual_proof['id']}/external-url",
        json={"external_url": "https://github.com/synthetic-aarav-kulkarni/otel-mw"},
    )
    assert ext_resp.status_code == 200
    assert ext_resp.json()["evidence_status"] == "candidate_confirmed"
    assert "pending inspection" in ext_resp.json()["confidence_note"].lower()

    # Explicit save profile step
    save_resp = client.post(f"/api/candidates/{candidate_id}/save")
    assert save_resp.status_code == 200
    assert save_resp.json()["profile_confirmed"] is True
    assert save_resp.json()["extraction_status"] == "saved"

    # Delete individual proof
    del_proof = client.delete(f"/api/candidates/{candidate_id}/proofs/{manual_proof['id']}")
    assert del_proof.status_code == 204

    # Complete candidate deletion + file cleanup verification
    del_cand = client.delete(f"/api/candidates/{candidate_id}")
    assert del_cand.status_code == 200
    assert del_cand.json()["deleted_cv_files"] == 1
    assert list(upload_dir.glob("*.pdf")) == []

    get_after = client.get(f"/api/candidates/{candidate_id}")
    assert get_after.status_code == 404

    with SessionTesting() as db:
        assert db.query(CandidateProfile).filter_by(id=candidate_id).count() == 0
        assert db.query(CandidateProof).filter_by(candidate_id=candidate_id).count() == 0


def test_synthetic_fixtures_labeled_isolated_and_reset_cleanup(client_and_dirs) -> None:
    client, upload_dir, SessionTesting = client_and_dirs

    # Load 3 synthetic fixtures
    resp = client.post("/api/candidates/fixtures/load")
    assert resp.status_code == 200
    fixtures = resp.json()
    assert len(fixtures) == 3
    for fx in fixtures:
        assert fx["is_synthetic_fixture"] is True
        assert "[Synthetic Fixture" in fx["full_name"]

    # Sparse Fixture C has skills/education but no concrete project/experience proofs
    sparse = next(f for f in fixtures if "Fixture C" in f["full_name"])
    assert not any(p["proof_type"] in {"experience", "project", "oss"} for p in sparse["proofs"])

    # Curated startups remain untouched and non-synthetic
    with SessionTesting() as db:
        startups = db.query(Startup).all()
        assert len(startups) == 15
        assert all(s.is_synthetic_fixture is False for s in startups)

    # Upload a non-synthetic candidate CV, then run reset(include_synthetic=False)
    pdf_bytes = _make_multipage_synthetic_cv()
    up = client.post(
        "/api/candidates/upload-cv",
        files={"file": ("real_flow.pdf", pdf_bytes, "application/pdf")},
    )
    assert up.status_code == 201
    assert len(list(upload_dir.glob("*.pdf"))) == 1

    reset_resp = client.post("/api/candidates/reset?include_synthetic=false")
    assert reset_resp.status_code == 200
    assert reset_resp.json()["deleted_cv_files"] == 1
    assert list(upload_dir.glob("*.pdf")) == []

    # Synthetic fixtures remain intact unless include_synthetic=true
    remaining = client.get("/api/candidates").json()
    assert len(remaining) == 3
    assert all(c["is_synthetic_fixture"] is True for c in remaining)


def test_external_url_requires_inspection_before_external_corroboration(client_and_dirs) -> None:
    client, _, _ = client_and_dirs
    pdf_bytes = _make_multipage_synthetic_cv()
    up = client.post(
        "/api/candidates/upload-cv",
        files={"file": ("aarav.pdf", pdf_bytes, "application/pdf")},
    )
    candidate_id = up.json()["profile"]["id"]

    # Manual proof created WITH an external URL must NOT auto-promote to externally_corroborated
    created = client.post(
        f"/api/candidates/{candidate_id}/proofs",
        json={
            "proof_type": "project",
            "title": "Async Batch Gateway",
            "description": "Python FastAPI batch gateway",
            "tech_tags": ["python", "fastapi"],
            "external_url": "https://github.com/synthetic-aarav-kulkarni/batch-gw",
        },
    )
    assert created.status_code == 201
    proof_id = created.json()["id"]
    assert created.json()["evidence_status"] == "candidate_provided"

    # Confirming by candidate still keeps candidate_confirmed, NOT externally_corroborated
    confirmed = client.post(
        f"/api/candidates/{candidate_id}/proofs/{proof_id}/confirm",
        json={"confirmed": True},
    )
    assert confirmed.status_code == 200
    assert confirmed.json()["evidence_status"] == "candidate_confirmed"

    # Proof without URL cannot be externally corroborated
    no_url = client.post(
        f"/api/candidates/{candidate_id}/proofs",
        json={"proof_type": "project", "title": "Local CLI Tool", "description": "CLI parser"},
    ).json()
    fail_no_url = client.post(
        f"/api/candidates/{candidate_id}/proofs/{no_url['id']}/corroborate",
        json={"inspected": True, "inspection_note": "Checked repo"},
    )
    assert fail_no_url.status_code == 400

    # Uninspected corroborate call is rejected
    fail_uninspected = client.post(
        f"/api/candidates/{candidate_id}/proofs/{proof_id}/corroborate",
        json={"inspected": False, "inspection_note": "Not inspected yet"},
    )
    assert fail_uninspected.status_code == 400

    # Explicit inspection promotes to externally_corroborated
    corroborated = client.post(
        f"/api/candidates/{candidate_id}/proofs/{proof_id}/corroborate",
        json={"inspected": True, "inspection_note": "Verified README, commits, and benchmark script"},
    )
    assert corroborated.status_code == 200
    assert corroborated.json()["evidence_status"] == "externally_corroborated"

    # Substantive edit after inspection downgrades back to candidate_confirmed
    edited = client.patch(
        f"/api/candidates/{candidate_id}/proofs/{proof_id}",
        json={"impact_note": "Updated benchmark number"},
    )
    assert edited.status_code == 200
    assert edited.json()["evidence_status"] == "candidate_confirmed"
    assert "re-inspected" in edited.json()["confidence_note"].lower()
