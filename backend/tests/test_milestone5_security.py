from pathlib import Path

from fastapi.testclient import TestClient
from reportlab.pdfgen import canvas
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.config import settings
from app.database import Base, get_db
from app.main import create_app
from app.models import Startup
from app.seed import seed_curated_database


def _make_pdf_bytes(tmp_path: Path, filename: str = "sample.pdf") -> bytes:
    pdf_path = tmp_path / filename
    c = canvas.Canvas(str(pdf_path))
    c.drawString(72, 750, "Synthetic Local Candidate")
    c.drawString(72, 730, "Projects: Built FastAPI inference proxy using Python and PyTorch.")
    c.save()
    return pdf_path.read_bytes()


def test_synthetic_demo_only_blocks_uploads_resets_smtp_and_personal_profiles(tmp_path, monkeypatch):
    db_path = tmp_path / "demo_mode.db"
    engine = create_engine(f"sqlite:///{db_path}", connect_args={"check_same_thread": False})
    Base.metadata.create_all(engine)
    TestingSession = sessionmaker(bind=engine, autoflush=False, autocommit=False)

    upload_dir = tmp_path / "private_cvs"
    upload_dir.mkdir(parents=True, exist_ok=True)
    monkeypatch.setattr(settings, "cv_upload_dir", str(upload_dir))
    monkeypatch.setattr(settings, "synthetic_demo_only", False)

    with TestingSession() as db:
        seed_curated_database(db)
        assert db.query(Startup).count() == 15

    def override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app = create_app()
    app.dependency_overrides[get_db] = override_get_db

    with TestClient(app) as client:
        # 1. Local mode (synthetic_demo_only=False): personal CV upload & fixtures work
        pdf_bytes = _make_pdf_bytes(tmp_path)
        upload_resp = client.post(
            "/api/candidates/upload-cv",
            files={"file": ("local_cv.pdf", pdf_bytes, "application/pdf")},
        )
        assert upload_resp.status_code == 201
        personal_id = upload_resp.json()["profile"]["id"]

        fixtures_resp = client.post("/api/candidates/fixtures/load")
        assert fixtures_resp.status_code == 200
        synthetic_ids = [item["id"] for item in fixtures_resp.json()]
        assert len(synthetic_ids) == 3

        # Generate a letter for synthetic Fixture A while in local/demo setup
        synth_a_id = synthetic_ids[0]
        matches_resp = client.post(f"/api/candidates/{synth_a_id}/matches/calculate")
        assert matches_resp.status_code == 200
        thesis_id = matches_resp.json()[0]["thesis_id"]
        draft_resp = client.post(f"/api/theses/{thesis_id}/letters")
        assert draft_resp.status_code == 201
        letter_id = draft_resp.json()["id"]

        # 2. Switch to synthetic_demo_only=True (public demo guardrail)
        monkeypatch.setattr(settings, "synthetic_demo_only", True)

        health_resp = client.get("/api/health")
        assert health_resp.status_code == 200
        assert health_resp.json()["synthetic_demo_only"] is True

        # Only synthetic candidates are listed; personal profile access is blocked
        list_resp = client.get("/api/candidates")
        assert list_resp.status_code == 200
        listed_ids = {c["id"] for c in list_resp.json()}
        assert personal_id not in listed_ids
        assert set(synthetic_ids).issubset(listed_ids)

        assert client.get(f"/api/candidates/{personal_id}").status_code == 403
        assert client.get(f"/api/candidates/{personal_id}/founders").status_code == 403
        assert client.get(f"/api/candidates/{personal_id}/log").status_code == 403

        # Personal CV upload, destructive delete/reset, OTP email requests, and SMTP send are blocked
        blocked_upload = client.post(
            "/api/candidates/upload-cv",
            files={"file": ("blocked.pdf", pdf_bytes, "application/pdf")},
        )
        assert blocked_upload.status_code == 403

        assert client.post("/api/candidates/reset").status_code == 403
        assert client.delete(f"/api/candidates/{personal_id}").status_code == 403
        assert client.delete(f"/api/candidates/{synth_a_id}").status_code == 403
        assert client.post(f"/api/candidates/{synth_a_id}/test-email/request-verification").status_code == 403
        assert (
            client.post(
                f"/api/letters/{letter_id}/test-send",
                json={"destination_email": "candidate-test-a@example.invalid"},
            ).status_code
            == 403
        )

        # Synthetic discovery, claim audit, and export still work cleanly
        assert client.get(f"/api/candidates/{synth_a_id}/founders").status_code == 200
        export_resp = client.post(f"/api/letters/{letter_id}/export", json={"mode": "export_text"})
        assert export_resp.status_code == 200


def test_cors_settings_parser_and_middleware(monkeypatch):
    parsed_csv = settings._parse_cors_origins("https://demo.whyme.now, https://app.whyme.now")
    assert parsed_csv == ["https://demo.whyme.now", "https://app.whyme.now"]

    parsed_json = settings._parse_cors_origins('["https://whyme.now"]')
    assert parsed_json == ["https://whyme.now"]

    monkeypatch.setattr(settings, "cors_origins", ["https://allowed.whyme.now"])
    app = create_app()
    with TestClient(app) as client:
        allowed_preflight = client.options(
            "/api/health",
            headers={
                "Origin": "https://allowed.whyme.now",
                "Access-Control-Request-Method": "GET",
            },
        )
        assert allowed_preflight.headers.get("access-control-allow-origin") == "https://allowed.whyme.now"

        denied_preflight = client.options(
            "/api/health",
            headers={
                "Origin": "https://evil.example",
                "Access-Control-Request-Method": "GET",
            },
        )
        assert denied_preflight.headers.get("access-control-allow-origin") is None


def test_production_frontend_preflights_for_api_routes():
    app = create_app()
    preflights = [
        ("/api/health", "GET"),
        ("/api/startups", "GET"),
        ("/api/candidates", "GET"),
        ("/api/candidates/upload-cv", "POST"),
    ]

    with TestClient(app) as client:
        for path, method in preflights:
            response = client.options(
                path,
                headers={
                    "Origin": "https://whyme-now-web.vercel.app",
                    "Access-Control-Request-Method": method,
                    "Access-Control-Request-Headers": "authorization,content-type",
                },
            )

            assert response.status_code == 200
            assert response.headers["access-control-allow-origin"] == "https://whyme-now-web.vercel.app"
            allowed_methods = response.headers["access-control-allow-methods"]
            assert {"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"}.issubset(
                {item.strip() for item in allowed_methods.split(",")}
            )
            allowed_headers = response.headers["access-control-allow-headers"].lower()
            assert "authorization" in allowed_headers
            assert "content-type" in allowed_headers
            assert response.headers.get("access-control-allow-credentials") is None
