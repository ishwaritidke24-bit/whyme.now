import json
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import settings
from app.database import SessionLocal, init_db
from app.models import Founder, PublicSignal, Startup
from app.services.truzelo_client import map_deliverability_to_verification_status
from app.validation.source_validator import CuratedDataset, validate_curated_dataset_dict


def load_validated_seed(seed_path: Path | str | None = None) -> CuratedDataset:
    """Load and strictly validate the curated startup/founder JSON corpus."""
    path = Path(seed_path or settings.seed_data_path)
    raw = json.loads(path.read_text(encoding="utf-8"))
    return validate_curated_dataset_dict(raw)


def seed_curated_database(db: Session, seed_path: Path | str | None = None) -> dict[str, int]:
    """Idempotently upsert curated startups, founders, and public signals."""
    dataset = load_validated_seed(seed_path)
    counts = {"startups": 0, "founders": 0, "signals": 0}

    for s_rec in dataset.startups:
        startup = db.scalar(select(Startup).where(Startup.slug == s_rec.slug))
        if startup is None:
            startup = Startup(
                slug=s_rec.slug,
                name=s_rec.name,
                one_liner=s_rec.one_liner,
                sector=s_rec.sector,
                stage=s_rec.stage,
                city=s_rec.city,
                website_url=s_rec.website_url,
                careers_url=s_rec.careers_url,
                tech_stack_tags=s_rec.tech_stack_tags,
                problem_tags=s_rec.problem_tags,
                is_explicitly_hiring=s_rec.is_explicitly_hiring,
                hiring_source_url=s_rec.hiring_source_url,
                hiring_captured_at=s_rec.hiring_captured_at,
                listed_hiring_roles=s_rec.listed_hiring_roles,
                hiring_role_records=[r.model_dump(mode="json") for r in s_rec.hiring_role_records],
                source_urls=s_rec.source_urls,
                evidence_status=s_rec.evidence_status,
                review_status=s_rec.review_status,
                captured_at=s_rec.captured_at,
                is_synthetic_fixture=s_rec.is_synthetic_fixture,
            )
            db.add(startup)
            db.flush()
        else:
            startup.name = s_rec.name
            startup.one_liner = s_rec.one_liner
            startup.sector = s_rec.sector
            startup.stage = s_rec.stage
            startup.city = s_rec.city
            startup.website_url = s_rec.website_url
            startup.careers_url = s_rec.careers_url
            startup.tech_stack_tags = s_rec.tech_stack_tags
            startup.problem_tags = s_rec.problem_tags
            startup.is_explicitly_hiring = s_rec.is_explicitly_hiring
            startup.hiring_source_url = s_rec.hiring_source_url
            startup.hiring_captured_at = s_rec.hiring_captured_at
            startup.listed_hiring_roles = s_rec.listed_hiring_roles
            startup.hiring_role_records = [r.model_dump(mode="json") for r in s_rec.hiring_role_records]
            startup.source_urls = s_rec.source_urls
            startup.evidence_status = s_rec.evidence_status
            startup.review_status = s_rec.review_status
            startup.captured_at = s_rec.captured_at
        counts["startups"] += 1

        founder_by_slug: dict[str, Founder] = {}
        for f_rec in s_rec.founders:
            founder = db.scalar(
                select(Founder).where(
                    Founder.startup_id == startup.id,
                    Founder.slug == f_rec.slug,
                )
            )
            if founder is None:
                founder = Founder(
                    startup_id=startup.id,
                    slug=f_rec.slug,
                    full_name=f_rec.full_name,
                    role=f_rec.role,
                    bio_summary=f_rec.bio_summary,
                    background_tags=f_rec.background_tags,
                    source_url=f_rec.source_url,
                    captured_at=f_rec.captured_at,
                    evidence_status=f_rec.evidence_status,
                    review_status=f_rec.review_status,
                    email=f_rec.email,
                    email_publicly_listed=f_rec.email_publicly_listed,
                    email_source_url=f_rec.email_source_url,
                    email_discovery_status="found" if (f_rec.email and f_rec.email_publicly_listed) else "not_searched",
                    email_discovery_provider="public_web_research" if (f_rec.email and f_rec.email_publicly_listed) else None,
                    email_deliverability_checked=f_rec.email_deliverability_checked,
                    email_verification_status=map_deliverability_to_verification_status(
                        f_rec.email,
                        f_rec.email_deliverability_checked,
                    ),
                    founder_ownership_confirmed=f_rec.founder_ownership_confirmed,
                    linkedin_url=f_rec.linkedin_url,
                    x_url=f_rec.x_url,
                    github_url=f_rec.github_url,
                )
                db.add(founder)
                db.flush()
            else:
                founder.full_name = f_rec.full_name
                founder.role = f_rec.role
                founder.bio_summary = f_rec.bio_summary
                founder.background_tags = f_rec.background_tags
                founder.source_url = f_rec.source_url
                founder.captured_at = f_rec.captured_at
                founder.evidence_status = f_rec.evidence_status
                founder.review_status = f_rec.review_status
                if f_rec.email and f_rec.email_publicly_listed:
                    founder.email = f_rec.email
                    founder.email_publicly_listed = f_rec.email_publicly_listed
                    founder.email_source_url = f_rec.email_source_url
                    founder.email_discovery_status = "found"
                    if not founder.email_discovery_provider:
                        founder.email_discovery_provider = "public_web_research"
                    founder.email_deliverability_checked = f_rec.email_deliverability_checked
                    if founder.email_verified_at is None:
                        founder.email_verification_status = map_deliverability_to_verification_status(
                            f_rec.email,
                            f_rec.email_deliverability_checked,
                        )
                elif founder.email_discovered_at is None:
                    founder.email = None
                    founder.email_publicly_listed = False
                    founder.email_source_url = None
                    founder.email_discovery_status = "not_searched"
                    founder.email_deliverability_checked = "none"
                    founder.email_verification_status = "unknown"
                founder.founder_ownership_confirmed = f_rec.founder_ownership_confirmed
                founder.linkedin_url = f_rec.linkedin_url
                founder.x_url = f_rec.x_url
                founder.github_url = f_rec.github_url
            founder_by_slug[f_rec.slug] = founder
            counts["founders"] += 1

        for sig_rec in s_rec.signals:
            linked_founder = founder_by_slug.get(sig_rec.founder_slug) if sig_rec.founder_slug else None
            signal = db.scalar(
                select(PublicSignal).where(
                    PublicSignal.startup_id == startup.id,
                    PublicSignal.title == sig_rec.title,
                    PublicSignal.source_url == sig_rec.source_url,
                )
            )
            if signal is None:
                signal = PublicSignal(
                    startup_id=startup.id,
                    founder_id=linked_founder.id if linked_founder else None,
                    signal_type=sig_rec.signal_type,
                    title=sig_rec.title,
                    summary=sig_rec.summary,
                    signal_tags=sig_rec.signal_tags,
                    source_url=sig_rec.source_url,
                    source_published_at=sig_rec.source_published_at,
                    captured_at=sig_rec.captured_at,
                    confidence=sig_rec.confidence,
                    review_status=sig_rec.review_status,
                    is_hiring_signal=sig_rec.is_hiring_signal,
                )
                db.add(signal)
            else:
                signal.founder_id = linked_founder.id if linked_founder else None
                signal.signal_type = sig_rec.signal_type
                signal.summary = sig_rec.summary
                signal.signal_tags = sig_rec.signal_tags
                signal.source_published_at = sig_rec.source_published_at
                signal.captured_at = sig_rec.captured_at
                signal.confidence = sig_rec.confidence
                signal.review_status = sig_rec.review_status
                signal.is_hiring_signal = sig_rec.is_hiring_signal
            counts["signals"] += 1

    db.commit()
    return counts


def ensure_minimum_curated_founders(db: Session, minimum: int = 5) -> None:
    """Restore the curated corpus when it cannot supply the minimum requested matches."""
    curated_founder_count = db.scalar(
        select(func.count(Founder.id))
        .join(Startup, Founder.startup_id == Startup.id)
        .where(
            Startup.discovery_source == "curated",
            Startup.is_synthetic_fixture.is_(False),
        )
    ) or 0
    if curated_founder_count < minimum:
        counts = seed_curated_database(db)
        if counts["founders"] < minimum:
            raise RuntimeError(
                f"The curated seed contains only {counts['founders']} founders; "
                f"at least {minimum} are required for matching."
            )


def main() -> None:
    init_db()
    with SessionLocal() as db:
        counts = seed_curated_database(db)
    print(f"Seeded curated corpus: {counts}")


if __name__ == "__main__":
    main()
