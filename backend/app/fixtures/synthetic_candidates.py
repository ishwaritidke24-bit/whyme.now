from io import BytesIO
from typing import Any

from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import CandidateProfile, CandidateProof


SYNTHETIC_CANDIDATE_SPECS: list[dict[str, Any]] = [
    {
        "key": "backend_ml",
        "full_name": "[Synthetic Fixture A] Aarav Kulkarni",
        "headline": "Backend & Applied ML Systems Engineer (Synthetic Test Fixture)",
        "location": "Bengaluru",
        "contact_email": "aarav.kulkarni.fixture@example.invalid",
        "github_url": "https://github.com/synthetic-aarav-kulkarni",
        "portfolio_url": "https://synthetic-aarav-fixture.invalid",
        "test_email": "candidate-test-a@example.invalid",
        "extracted_skills": [
            "python", "fastapi", "pytorch", "vllm", "postgresql", "redis",
            "docker", "kubernetes", "opentelemetry", "clickhouse", "inference",
        ],
        "extracted_domain_interests": ["ai-infrastructure", "distributed-systems", "developer-tools"],
        "target_industries": ["AI Infrastructure & Speech", "AI Cloud & GPU Infrastructure", "Developer Tools & Observability"],
        "preferred_locations": ["Bengaluru", "Remote"],
        "technical_interests": ["llm inference", "low-latency voice pipelines", "observability", "python", "gpu"],
        "stated_goals": [
            "Join an early-to-growth Indian AI infrastructure team working on inference latency and reliability."
        ],
        "stated_interests": ["ai-infrastructure", "inference", "voice", "observability"],
        "target_stages": ["Seed", "Series A", "Series B"],
        "extraction_status": "saved",
        "profile_confirmed": True,
        "is_synthetic_fixture": True,
        "proofs": [
            {
                "proof_type": "project",
                "title": "FastAPI Quantized LLM Inference Proxy",
                "organization": None,
                "description": "Built an async FastAPI + vLLM continuous-batching gateway with Prometheus and OpenTelemetry span tracing.",
                "tech_tags": ["python", "fastapi", "vllm", "pytorch", "opentelemetry", "inference"],
                "domain_tags": ["ai-infrastructure", "distributed-systems"],
                "impact_note": "Reduced p95 token-to-first-byte latency from 420ms to 180ms in local benchmark runs.",
                "source_location": "Synthetic Fixture A · p.1",
                "external_url": "https://github.com/synthetic-aarav-kulkarni/vllm-proxy",
                "evidence_status": "candidate_confirmed",
                "is_uncertain": False,
                "confidence_note": "Synthetic fixture external URL; not live-inspected.",
            },
            {
                "proof_type": "experience",
                "title": "Backend Engineering Intern — Telemetry Pipeline",
                "organization": "Synthetic CloudWorks",
                "description": "Implemented ClickHouse batch ingestion workers and Redis rate-limiters for structured API logs.",
                "tech_tags": ["python", "clickhouse", "redis", "postgresql", "api", "backend"],
                "domain_tags": ["developer-tools", "distributed-systems"],
                "impact_note": "Processed 40,000 synthetic log events/min with zero dropped batches in staging.",
                "source_location": "Synthetic Fixture A · p.1",
                "external_url": None,
                "evidence_status": "candidate_confirmed",
                "is_uncertain": False,
            },
            {
                "proof_type": "education",
                "title": "B.Tech in Computer Science",
                "organization": "Synthetic Institute of Technology",
                "description": "Coursework in distributed systems, compilers, and neural speech processing.",
                "tech_tags": ["python", "c++", "linux"],
                "domain_tags": ["ai-infrastructure"],
                "impact_note": None,
                "source_location": "Synthetic Fixture A · p.2",
                "external_url": None,
                "evidence_status": "candidate_confirmed",
                "is_uncertain": False,
            },
        ],
    },
    {
        "key": "fullstack_product",
        "full_name": "[Synthetic Fixture B] Diya Nair",
        "headline": "Full-Stack & Product Frontend Engineer (Synthetic Test Fixture)",
        "location": "Kochi / Remote",
        "contact_email": "diya.nair.fixture@example.invalid",
        "github_url": "https://github.com/synthetic-diya-nair",
        "portfolio_url": "https://synthetic-diya-fixture.invalid",
        "test_email": "candidate-test-b@example.invalid",
        "extracted_skills": [
            "typescript", "react", "vue", "tailwind", "graphql", "rest",
            "ruby", "rails", "postgresql", "playwright", "api",
        ],
        "extracted_domain_interests": ["developer-tools", "frontend-product", "saas"],
        "target_industries": ["Developer Tools & APIs", "Developer Tools & SaaS", "Fintech & Banking Infra"],
        "preferred_locations": ["Bengaluru", "Kochi / Remote", "Remote"],
        "technical_interests": ["api developer experience", "open-source web apps", "typescript", "vue", "react"],
        "stated_goals": [
            "Build developer-facing web interfaces and API tooling at an open-source Indian SaaS or devtool startup."
        ],
        "stated_interests": ["developer-tools", "open-source", "api", "typescript", "saas"],
        "target_stages": ["Seed", "Series A"],
        "extraction_status": "saved",
        "profile_confirmed": True,
        "is_synthetic_fixture": True,
        "proofs": [
            {
                "proof_type": "oss",
                "title": "Open-Source OpenAPI Schema Diff & Collection Runner",
                "organization": None,
                "description": "Built a TypeScript + Vue local-first API inspector supporting REST/GraphQL diffs and Playwright E2E export.",
                "tech_tags": ["typescript", "vue", "graphql", "rest", "api", "open-source", "playwright"],
                "domain_tags": ["developer-tools", "frontend-product"],
                "impact_note": "180+ GitHub stars and 12 merged external contributor PRs in synthetic benchmark.",
                "source_location": "Synthetic Fixture B · p.1",
                "external_url": "https://github.com/synthetic-diya-nair/schema-diff",
                "evidence_status": "candidate_confirmed",
                "is_uncertain": False,
                "confidence_note": "Synthetic fixture external URL; not live-inspected.",
            },
            {
                "proof_type": "experience",
                "title": "Product Engineering Intern",
                "organization": "Synthetic DeskFlow",
                "description": "Shipped accessible React/TypeScript inbox keyboard navigation and Rails webhook retry UI.",
                "tech_tags": ["react", "typescript", "tailwind", "rails", "postgresql"],
                "domain_tags": ["saas", "frontend-product"],
                "impact_note": "Cut triage clicks per ticket by 35% in internal usability study.",
                "source_location": "Synthetic Fixture B · p.1",
                "external_url": None,
                "evidence_status": "candidate_confirmed",
                "is_uncertain": False,
            },
        ],
    },
    {
        "key": "sparse_generic",
        "full_name": "[Synthetic Fixture C] Rohan Verma",
        "headline": "Computer Science Undergraduate (Synthetic Sparse Test Fixture)",
        "location": "Delhi",
        "contact_email": "rohan.verma.fixture@example.invalid",
        "github_url": None,
        "portfolio_url": None,
        "test_email": "candidate-test-c@example.invalid",
        "extracted_skills": ["python", "java", "html", "css", "sql", "git"],
        "extracted_domain_interests": ["saas"],
        "target_industries": ["AI Infrastructure & Speech", "Fintech & Banking Infra"],
        "preferred_locations": ["Bengaluru", "Delhi"],
        "technical_interests": ["software engineering", "ai"],
        "stated_goals": ["Looking for an internship at a growing startup."],
        "stated_interests": ["software", "startups"],
        "target_stages": ["Seed", "Series A"],
        "extraction_status": "saved",
        "profile_confirmed": True,
        "is_synthetic_fixture": True,
        "proofs": [
            {
                "proof_type": "skill",
                "title": "python",
                "organization": None,
                "description": "Listed Python in skills section without a linked shipped project.",
                "tech_tags": ["python"],
                "domain_tags": [],
                "impact_note": None,
                "source_location": "Synthetic Fixture C · p.1",
                "external_url": None,
                "evidence_status": "candidate_provided",
                "is_uncertain": True,
                "confidence_note": "Generic skill entry with no concrete project or work experience proof.",
            },
            {
                "proof_type": "education",
                "title": "B.Tech Student (3rd Year)",
                "organization": "Synthetic State University",
                "description": "Completed introductory data structures and database coursework.",
                "tech_tags": ["java", "sql"],
                "domain_tags": [],
                "impact_note": None,
                "source_location": "Synthetic Fixture C · p.1",
                "external_url": None,
                "evidence_status": "candidate_provided",
                "is_uncertain": False,
            },
        ],
    },
]


def load_synthetic_candidate_fixtures(db: Session) -> list[CandidateProfile]:
    """Idempotently create or return the 3 clearly labeled synthetic candidate fixtures."""
    profiles: list[CandidateProfile] = []
    for spec in SYNTHETIC_CANDIDATE_SPECS:
        existing = db.scalar(
            select(CandidateProfile).where(
                CandidateProfile.full_name == spec["full_name"],
                CandidateProfile.is_synthetic_fixture.is_(True),
            )
        )
        if existing is not None:
            profiles.append(existing)
            continue

        profile = CandidateProfile(
            full_name=spec["full_name"],
            headline=spec["headline"],
            location=spec["location"],
            contact_email=spec["contact_email"],
            github_url=spec["github_url"],
            portfolio_url=spec["portfolio_url"],
            test_email=spec["test_email"],
            cv_filename=None,
            raw_cv_text=f"[SYNTHETIC TEST FIXTURE: {spec['key']}]",
            extracted_skills=spec["extracted_skills"],
            extracted_domain_interests=spec["extracted_domain_interests"],
            target_industries=spec["target_industries"],
            preferred_locations=spec["preferred_locations"],
            technical_interests=spec["technical_interests"],
            stated_goals=spec["stated_goals"],
            stated_interests=spec["stated_interests"],
            target_stages=spec["target_stages"],
            extraction_status=spec["extraction_status"],
            extraction_warnings=[],
            profile_confirmed=spec["profile_confirmed"],
            is_synthetic_fixture=True,
        )
        db.add(profile)
        db.flush()

        for p_spec in spec["proofs"]:
            db.add(
                CandidateProof(
                    candidate_id=profile.id,
                    proof_type=p_spec["proof_type"],
                    title=p_spec["title"],
                    organization=p_spec.get("organization"),
                    description=p_spec["description"],
                    tech_tags=p_spec["tech_tags"],
                    domain_tags=p_spec["domain_tags"],
                    impact_note=p_spec.get("impact_note"),
                    source_location=p_spec["source_location"],
                    external_url=p_spec.get("external_url"),
                    evidence_status=p_spec["evidence_status"],
                    is_uncertain=p_spec.get("is_uncertain", False),
                    confidence_note=p_spec.get("confidence_note"),
                )
            )
        profiles.append(profile)

    db.commit()
    for prof in profiles:
        db.refresh(prof)
    return profiles


def build_synthetic_cv_pdf_bytes(pages: list[list[str]]) -> bytes:
    """Generate a clean multi-page synthetic PDF in memory for automated tests."""
    buffer = BytesIO()
    c = canvas.Canvas(buffer, pagesize=A4)
    width, height = A4
    for page_idx, lines in enumerate(pages):
        if page_idx > 0:
            c.showPage()
        y = height - 50
        c.setFont("Helvetica", 10)
        for line in lines:
            if y < 50:
                break
            c.drawString(48, y, line)
            y -= 16
    c.save()
    return buffer.getvalue()
