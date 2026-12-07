from copy import deepcopy
from datetime import date
import json
from pathlib import Path

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from pydantic import ValidationError
import pytest
from sqlalchemy import inspect, select, text
from sqlalchemy.orm import sessionmaker

from app.config import settings
from app.database import build_engine, get_db, init_db
from app.main import create_app
from app.models import CandidateProfile, CandidateProof, Founder, PublicSignal, Startup
from app.seed import load_validated_seed, seed_curated_database
from app.validation.source_validator import SignalSeedRecord, validate_curated_dataset_dict


BACKEND_DIR = Path(__file__).resolve().parent.parent


def _load_seed_raw() -> dict:
    return json.loads(Path(settings.seed_data_path).read_text(encoding="utf-8"))


def test_app_startup_creates_missing_tables(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    db_url = f"sqlite:///{(tmp_path / 'startup_test.db').as_posix()}"
    engine = build_engine(db_url)
    monkeypatch.setattr("app.database.engine", engine)
    SessionTesting = sessionmaker(bind=engine, autocommit=False, autoflush=False)
    app = create_app()

    def override_get_db():
        with SessionTesting() as db:
            yield db

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as client:
        tables = set(inspect(engine).get_table_names())
        assert {"candidate_profiles", "startups"}.issubset(tables)
        assert client.get("/api/candidates").status_code == 200
        assert client.get("/api/startups").status_code == 200
    engine.dispose()


def test_alembic_upgrade_and_downgrade_roundtrip(tmp_path: Path) -> None:
    db_path = tmp_path / "alembic_test.db"
    db_url = f"sqlite:///{db_path.as_posix()}"

    alembic_cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", db_url)

    command.upgrade(alembic_cfg, "head")
    engine = build_engine(db_url)
    tables = set(inspect(engine).get_table_names())
    expected_tables = {
        "candidate_profiles",
        "candidate_proofs",
        "startups",
        "founders",
        "public_signals",
        "contact_theses",
        "outreach_letters",
        "relationship_events",
        "alembic_version",
    }
    assert expected_tables.issubset(tables)

    command.downgrade(alembic_cfg, "base")
    tables_after = set(inspect(engine).get_table_names())
    assert "startups" not in tables_after
    assert "founders" not in tables_after
    engine.dispose()


def test_curated_seed_dataset_validates_and_has_no_synthetic_startups() -> None:
    dataset = load_validated_seed()
    assert len(dataset.startups) >= 10
    for startup in dataset.startups:
        assert startup.is_synthetic_fixture is False
        assert len(startup.founders) >= 1
        assert len(startup.source_urls) >= 1


def test_idempotent_seeding_and_sqlite_foreign_key_cascade(tmp_path: Path) -> None:
    db_url = f"sqlite:///{(tmp_path / 'seed_test.db').as_posix()}"
    engine = build_engine(db_url)
    init_db(engine)
    SessionTesting = sessionmaker(bind=engine, autocommit=False, autoflush=False)

    with SessionTesting() as db:
        fk_enabled = db.execute(text("PRAGMA foreign_keys")).scalar()
        assert fk_enabled == 1

        first_counts = seed_curated_database(db)
        second_counts = seed_curated_database(db)
        assert first_counts == second_counts

        startup_count = db.query(Startup).count()
        founder_count = db.query(Founder).count()
        signal_count = db.query(PublicSignal).count()
        assert startup_count == first_counts["startups"]
        assert founder_count == first_counts["founders"]
        assert signal_count == first_counts["signals"]

        # Verify clearly labeled synthetic candidate fixture + cascade delete
        candidate = CandidateProfile(
            full_name="[Synthetic Test Fixture] Backend Builder",
            headline="Python & Distributed Systems",
            location="Bengaluru",
            is_synthetic_fixture=True,
        )
        db.add(candidate)
        db.flush()
        proof = CandidateProof(
            candidate_id=candidate.id,
            proof_type="project",
            title="Synthetic Inference Gateway",
            description="Test fixture proof",
            evidence_status="candidate_provided",
        )
        db.add(proof)
        db.commit()

        assert db.query(CandidateProof).filter_by(candidate_id=candidate.id).count() == 1
        db.delete(candidate)
        db.commit()
        assert db.query(CandidateProof).filter_by(candidate_id=candidate.id).count() == 0

    engine.dispose()


def test_validator_rejects_placeholder_domains() -> None:
    raw = _load_seed_raw()
    bad = deepcopy(raw)
    bad["startups"][0]["website_url"] = "https://example.com"
    with pytest.raises(ValidationError, match="Placeholder domain"):
        validate_curated_dataset_dict(bad)


def test_validator_blocks_inferring_hiring_from_funding_or_launch() -> None:
    with pytest.raises(ValidationError, match="is_hiring_signal=True is only allowed"):
        SignalSeedRecord(
            signal_type="funding",
            title="Raised Seed Round",
            summary="Funding announcement should never be marked as a hiring signal.",
            source_url="https://www.sarvam.ai/blog",
            source_published_at=date(2026, 6, 15),
            captured_at=date(2026, 12, 5),
            is_hiring_signal=True,
        )

    raw = _load_seed_raw()
    bad = deepcopy(raw)
    bad["startups"][2]["is_explicitly_hiring"] = True
    bad["startups"][2]["hiring_source_url"] = None
    with pytest.raises(ValidationError, match="requires hiring_source_url"):
        validate_curated_dataset_dict(bad)

    bad_generic_careers = deepcopy(raw)
    bad_generic_careers["startups"][2]["is_explicitly_hiring"] = True
    bad_generic_careers["startups"][2]["hiring_source_url"] = "https://smallest.ai/careers"
    bad_generic_careers["startups"][2]["hiring_captured_at"] = "2026-12-06"
    bad_generic_careers["startups"][2]["listed_hiring_roles"] = []
    bad_generic_careers["startups"][2]["hiring_role_records"] = []
    with pytest.raises(ValidationError, match="listed_hiring_roles"):
        validate_curated_dataset_dict(bad_generic_careers)


def test_validator_enforces_email_provenance_rules() -> None:
    raw = _load_seed_raw()

    # Guessed / unattributed email rejected
    bad_unlisted = deepcopy(raw)
    bad_unlisted["startups"][0]["founders"][0]["email"] = "vivek@sarvam.ai"
    bad_unlisted["startups"][0]["founders"][0]["email_publicly_listed"] = False
    with pytest.raises(ValidationError, match="email_publicly_listed must be True"):
        validate_curated_dataset_dict(bad_unlisted)

    # Generic shared inbox cannot claim founder_ownership_confirmed
    bad_generic = deepcopy(raw)
    bad_generic["startups"][0]["founders"][0].update(
        {
            "email": "hello@sarvam.ai",
            "email_publicly_listed": True,
            "email_source_url": "https://www.sarvam.ai",
            "founder_ownership_confirmed": True,
        }
    )
    with pytest.raises(ValidationError, match="generic shared inbox"):
        validate_curated_dataset_dict(bad_generic)


def test_validator_rejects_future_publish_date_and_marks_undated_signal_ineligible() -> None:
    with pytest.raises(ValidationError, match="cannot be after captured_at"):
        SignalSeedRecord(
            signal_type="product_launch",
            title="Impossible Future Post",
            summary="Publication date after capture date must fail validation.",
            source_url="https://www.sarvam.ai/blog",
            source_published_at=date(2026, 12, 10),
            captured_at=date(2026, 12, 5),
        )

    undated = SignalSeedRecord(
        signal_type="product_launch",
        title="Undated Product Page",
        summary="Public page lacking an explicit publication date.",
        source_url="https://www.pixxel.space",
        source_published_at=None,
        captured_at=date(2026, 12, 5),
    )
    assert undated.why_now_eligible is False
