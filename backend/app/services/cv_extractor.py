from dataclasses import dataclass, field
from pathlib import Path
import re
from typing import Optional

import pymupdf  # PyMuPDF

from app.config import settings


EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}\b")
PHONE_RE = re.compile(r"(?:\+?\d{1,3}[\s\-]?)?(?:\(?\d{3,5}\)?[\s\-]?)?\d{3,5}[\s\-]?\d{4,5}")
URL_RE = re.compile(r"https?://[^\s\)\],;\"'<>]+", re.IGNORECASE)
GITHUB_PROFILE_OR_REPO_RE = re.compile(r"https?://(?:www\.)?github\.com/([A-Za-z0-9_.\-]+(?:/[A-Za-z0-9_.\-]+)?)", re.IGNORECASE)

QUANTIFIED_METRIC_RE = re.compile(
    r"(?:\b\d+(?:\.\d+)?\s*(?:%|ms|s|sec|x|k|m|b|cr|crore|lakh|gb|mb|rps|qps|users?|reqs?|requests?|latency|p95|p99|stars?|prs?)\b"
    r"|\b(?:reduced|improved|increased|cut|scaled|handled|served|built|achieved|launched)\b[^.\n]{0,60}\d+)",
    re.IGNORECASE,
)

SECTION_ALIASES: dict[str, tuple[str, ...]] = {
    "experience": (
        "experience",
        "work experience",
        "professional experience",
        "internships",
        "internship experience",
        "employment",
    ),
    "projects": (
        "projects",
        "selected projects",
        "key projects",
        "technical projects",
        "open source",
        "open-source",
        "side projects",
    ),
    "education": (
        "education",
        "academic background",
        "academics",
    ),
    "skills": (
        "skills",
        "technical skills",
        "technologies",
        "tech stack",
        "tools & frameworks",
        "skills & technologies",
    ),
    "interests": (
        "interests",
        "domain interests",
        "areas of interest",
        "focus areas",
    ),
    "summary": (
        "summary",
        "profile",
        "about",
        "objective",
    ),
}

KNOWN_TECH_KEYWORDS: tuple[str, ...] = (
    "python", "typescript", "javascript", "go", "golang", "rust", "java", "c++", "ruby",
    "fastapi", "django", "flask", "rails", "node.js", "express", "react", "next.js", "vue",
    "tailwind", "postgresql", "postgres", "sqlite", "clickhouse", "redis", "mongodb", "kafka",
    "docker", "kubernetes", "aws", "gcp", "pytorch", "tensorflow", "vllm", "onnx", "llm",
    "rag", "opentelemetry", "graphql", "rest", "grpc", "websocket", "websockets", "sqlalchemy",
    "alembic", "pymupdf", "git", "ci/cd", "linux", "terraform", "playwright", "pytest",
)

KNOWN_DOMAIN_KEYWORDS: dict[str, tuple[str, ...]] = {
    "ai-infrastructure": ("ai infrastructure", "llm", "inference", "vllm", "gpu", "mlops", "voice ai", "tts", "speech", "rag", "evals", "evaluations"),
    "developer-tools": ("developer tools", "devtools", "observability", "opentelemetry", "cli", "sdk", "api", "open-source", "open source", "testing"),
    "fintech": ("payments", "upi", "fintech", "banking", "kyc", "ledger", "lending", "embedded finance"),
    "saas": ("saas", "b2b", "dashboard", "multi-tenant", "crm", "workflow"),
    "spacetech-deeptech": ("satellite", "geospatial", "aerospace", "propulsion", "telemetry", "hyperspectral"),
    "climatetech-ev": ("electric vehicle", "ev charging", "battery", "bms", "rapid charging", "climate", "energy"),
    "frontend-product": ("design system", "accessibility", "frontend", "ui/ux", "react", "typescript"),
    "distributed-systems": ("distributed systems", "microservices", "queue", "streaming", "low-latency", "high-throughput"),
}

INDIAN_CITY_HINTS: tuple[str, ...] = (
    "bengaluru", "bangalore", "mumbai", "delhi", "new delhi", "gurgaon", "gurugram",
    "noida", "hyderabad", "chennai", "pune", "kochi", "kolkata", "ahmedabad", "jaipur",
)


@dataclass
class ExtractedProofDraft:
    proof_type: str  # experience | project | oss | education | skill
    title: str
    organization: Optional[str]
    description: str
    tech_tags: list[str] = field(default_factory=list)
    domain_tags: list[str] = field(default_factory=list)
    impact_note: Optional[str] = None
    source_location: str = "CV p.1"
    external_url: Optional[str] = None
    evidence_status: str = "candidate_provided"
    is_uncertain: bool = False
    confidence_note: Optional[str] = None


@dataclass
class CVExtractionResult:
    full_name: str
    headline: str
    location: str
    contact_email: Optional[str]
    contact_phone: Optional[str]
    github_url: Optional[str]
    portfolio_url: Optional[str]
    raw_cv_text: str
    extracted_skills: list[str]
    extracted_domain_interests: list[str]
    proofs: list[ExtractedProofDraft]
    extraction_status: str  # extracted_pending_review | image_only_no_text | empty_text
    extraction_warnings: list[str]
    page_count: int


def _normalize_tag(token: str) -> str:
    cleaned = token.strip().lower()
    if cleaned == "golang":
        return "go"
    if cleaned == "postgres":
        return "postgresql"
    return cleaned


def _extract_tech_tags(text: str) -> list[str]:
    lowered = text.lower()
    found: list[str] = []
    for kw in KNOWN_TECH_KEYWORDS:
        pattern = r"(?<![a-z0-9])" + re.escape(kw) + r"(?![a-z0-9])"
        if re.search(pattern, lowered):
            norm = _normalize_tag(kw)
            if norm not in found:
                found.append(norm)
    return found


def _extract_domain_tags(text: str) -> list[str]:
    lowered = text.lower()
    found: list[str] = []
    for domain, kws in KNOWN_DOMAIN_KEYWORDS.items():
        if any(re.search(r"(?<![a-z0-9])" + re.escape(kw) + r"(?![a-z0-9])", lowered) for kw in kws):
            found.append(domain)
    return found


def _extract_quantified_impact(lines: list[str]) -> Optional[str]:
    matches: list[str] = []
    for line in lines:
        cleaned = line.lstrip("•-* ").strip()
        if cleaned and QUANTIFIED_METRIC_RE.search(cleaned):
            matches.append(cleaned)
    if not matches:
        return None
    joined = "; ".join(matches[:2])
    return joined[:315]


def _detect_section(line: str) -> Optional[str]:
    stripped = line.strip().rstrip(":").lower()
    if not stripped or len(stripped) > 48:
        return None
    for canonical, aliases in SECTION_ALIASES.items():
        if stripped in aliases:
            return canonical
    return None


def _split_entry_blocks(lines_with_pages: list[tuple[str, int]]) -> list[list[tuple[str, int]]]:
    """Group consecutive lines inside a section into logical resume items."""
    blocks: list[list[tuple[str, int]]] = []
    current: list[tuple[str, int]] = []

    for line, page_num in lines_with_pages:
        stripped = line.strip()
        if not stripped:
            if current:
                blocks.append(current)
                current = []
            continue

        is_bullet = stripped.startswith(("•", "-", "*"))
        # A non-bullet header line after bullet lines usually starts a new entry
        if not is_bullet and current and any(prev.lstrip().startswith(("•", "-", "*")) for prev, _ in current):
            blocks.append(current)
            current = [(stripped, page_num)]
        elif not is_bullet and current and ("|" in stripped or " — " in stripped or " - " in stripped):
            blocks.append(current)
            current = [(stripped, page_num)]
        else:
            current.append((stripped, page_num))

    if current:
        blocks.append(current)
    return blocks


def _extract_urls_from_page(page: pymupdf.Page, text: str) -> list[str]:
    urls: list[str] = []
    for match in URL_RE.findall(text):
        cleaned = match.rstrip(".,;:)")
        if cleaned not in urls:
            urls.append(cleaned)
    try:
        for link in page.get_links():
            uri = link.get("uri")
            if isinstance(uri, str) and uri.lower().startswith(("http://", "https://")):
                cleaned = uri.strip()
                if cleaned not in urls:
                    urls.append(cleaned)
    except Exception:
        pass
    return urls


def extract_cv_from_pdf(pdf_path: Path, max_chars: int | None = None) -> CVExtractionResult:
    """
    Extract structured, provenance-tagged candidate information from a validated PDF using PyMuPDF.
    Never invents metrics or auto-confirms goals; handles image-only PDFs honestly.
    """
    char_limit = max_chars if max_chars is not None else settings.max_cv_extracted_chars
    doc = pymupdf.open(str(pdf_path), filetype="pdf")
    try:
        page_count = doc.page_count
        page_texts: list[tuple[int, str]] = []
        all_urls: list[str] = []
        image_count_total = 0

        for idx in range(page_count):
            page = doc.load_page(idx)
            page_num = idx + 1
            text = page.get_text("text") or ""
            image_count_total += len(page.get_images(full=False))
            for u in _extract_urls_from_page(page, text):
                if u not in all_urls:
                    all_urls.append(u)
            page_texts.append((page_num, text))
    finally:
        doc.close()

    combined_parts: list[str] = []
    for page_num, text in page_texts:
        cleaned = text.strip()
        if cleaned:
            combined_parts.append(f"[CV p.{page_num}]\n{cleaned}")
    raw_cv_text = "\n\n".join(combined_parts)[:char_limit]
    non_ws_chars = sum(len(t.strip()) for _, t in page_texts)

    warnings: list[str] = []
    if non_ws_chars < 40:
        if image_count_total > 0:
            status = "image_only_no_text"
            warnings.append(
                "No extractable text layer detected (this appears to be a scanned or image-only PDF). "
                "No claims were fabricated; upload a text-based PDF or enter your proofs manually."
            )
        else:
            status = "empty_text"
            warnings.append(
                "PDF contained no readable text. No claims were fabricated; please review or enter your profile manually."
            )
        return CVExtractionResult(
            full_name="Unextracted Candidate (Manual Review Required)",
            headline="",
            location="",
            contact_email=None,
            contact_phone=None,
            github_url=None,
            portfolio_url=None,
            raw_cv_text=raw_cv_text,
            extracted_skills=[],
            extracted_domain_interests=[],
            proofs=[],
            extraction_status=status,
            extraction_warnings=warnings,
            page_count=page_count,
        )

    # Flatten lines with exact page attribution
    lines_with_pages: list[tuple[str, int]] = []
    for page_num, text in page_texts:
        for line in text.splitlines():
            lines_with_pages.append((line.rstrip(), page_num))

    # Extract header candidate metadata from top non-empty lines before first section
    header_lines: list[str] = []
    for line, _ in lines_with_pages:
        stripped = line.strip()
        if not stripped:
            continue
        if _detect_section(stripped) is not None:
            break
        header_lines.append(stripped)
        if len(header_lines) >= 8:
            break

    full_name = "Candidate (Review Name)"
    for cand_line in header_lines[:3]:
        if not EMAIL_RE.search(cand_line) and not URL_RE.search(cand_line) and len(cand_line) <= 70:
            # Strip trailing pipe/contact separator if on same line
            primary_part = re.split(r"\s*[|•]\s*", cand_line)[0].strip()
            if primary_part and len(primary_part.split()) <= 5:
                full_name = primary_part
                break

    if full_name == "Candidate (Review Name)":
        warnings.append("Candidate name could not be isolated confidently; please confirm your full name.")

    header_blob = "\n".join(header_lines)
    email_match = EMAIL_RE.search(header_blob) or EMAIL_RE.search(raw_cv_text)
    contact_email = email_match.group(0).lower() if email_match else None

    phone_match = PHONE_RE.search(header_blob)
    contact_phone = phone_match.group(0).strip() if phone_match else None

    location = ""
    lowered_header = header_blob.lower()
    for city in INDIAN_CITY_HINTS:
        if city in lowered_header:
            location = city.title() if city != "new delhi" else "New Delhi"
            if location == "Bangalore":
                location = "Bengaluru"
            break

    github_url: Optional[str] = None
    portfolio_url: Optional[str] = None
    for u in all_urls:
        low = u.lower()
        if "github.com/" in low and github_url is None:
            m = GITHUB_PROFILE_OR_REPO_RE.match(u)
            if m:
                slug = m.group(1).strip("/")
                # Profile-level URL has 1 segment; still record first GitHub URL if only repo is listed
                if "/" not in slug or github_url is None:
                    github_url = f"https://github.com/{slug}"
        elif "linkedin.com" not in low and portfolio_url is None:
            portfolio_url = u

    # Segment document into sections
    sections: dict[str, list[tuple[str, int]]] = {
        "experience": [],
        "projects": [],
        "education": [],
        "skills": [],
        "interests": [],
        "summary": [],
        "unclassified": [],
    }
    active_section = "unclassified"
    seen_header_done = False

    for line, page_num in lines_with_pages:
        stripped = line.strip()
        detected = _detect_section(stripped) if stripped else None
        if detected is not None:
            active_section = detected
            seen_header_done = True
            continue
        if not seen_header_done and stripped in header_lines:
            continue
        sections[active_section].append((line, page_num))

    headline = ""
    if sections["summary"]:
        summary_text = " ".join(l.strip() for l, _ in sections["summary"] if l.strip())
        headline = summary_text[:235]
    elif len(header_lines) >= 2:
        second = header_lines[1]
        if not EMAIL_RE.search(second) and not PHONE_RE.search(second) and not URL_RE.search(second):
            headline = second[:235]

    proofs: list[ExtractedProofDraft] = []

    # 1. Experience entries
    for block in _split_entry_blocks(sections["experience"]):
        raw_lines = [l for l, _ in block]
        first_page = block[0][1]
        header = raw_lines[0].lstrip("•-* ").strip()
        parts = [p.strip() for p in re.split(r"\s*(?:\||—|@| at )\s*", header) if p.strip()]
        title = parts[0][:190] if parts else header[:190]
        organization = parts[1][:150] if len(parts) >= 2 else None
        body_lines = raw_lines[1:] if len(raw_lines) > 1 else raw_lines
        desc = "\n".join(l.lstrip("•-* ").strip() for l in body_lines)
        block_blob = "\n".join(raw_lines)
        urls_in_block = URL_RE.findall(block_blob)

        proofs.append(
            ExtractedProofDraft(
                proof_type="experience",
                title=title,
                organization=organization,
                description=desc,
                tech_tags=_extract_tech_tags(block_blob),
                domain_tags=_extract_domain_tags(block_blob),
                impact_note=_extract_quantified_impact(raw_lines),
                source_location=f"CV p.{first_page}",
                external_url=urls_in_block[0].rstrip(".,;)") if urls_in_block else None,
                evidence_status="candidate_provided",
                is_uncertain=organization is None,
                confidence_note="Organization not clearly separated in header; please review." if organization is None else None,
            )
        )

    # 2. Project / OSS entries
    for block in _split_entry_blocks(sections["projects"]):
        raw_lines = [l for l, _ in block]
        first_page = block[0][1]
        header = raw_lines[0].lstrip("•-* ").strip()
        parts = [p.strip() for p in re.split(r"\s*(?:\||—)\s*", header) if p.strip()]
        title = parts[0][:190] if parts else header[:190]
        body_lines = raw_lines[1:] if len(raw_lines) > 1 else raw_lines
        desc = "\n".join(l.lstrip("•-* ").strip() for l in body_lines)
        block_blob = "\n".join(raw_lines)
        urls_in_block = URL_RE.findall(block_blob)
        is_oss = "open source" in block_blob.lower() or "open-source" in block_blob.lower() or any(
            "github.com/" in u.lower() for u in urls_in_block
        )

        proofs.append(
            ExtractedProofDraft(
                proof_type="oss" if is_oss else "project",
                title=title,
                organization=None,
                description=desc,
                tech_tags=_extract_tech_tags(block_blob),
                domain_tags=_extract_domain_tags(block_blob),
                impact_note=_extract_quantified_impact(raw_lines),
                source_location=f"CV p.{first_page}",
                external_url=urls_in_block[0].rstrip(".,;)") if urls_in_block else None,
                evidence_status="candidate_provided",
                is_uncertain=len(body_lines) == 0 or len(desc) < 15,
                confidence_note="Short project description; add specifics or repo link if applicable." if len(desc) < 15 else None,
            )
        )

    # 3. Education entries
    for block in _split_entry_blocks(sections["education"]):
        raw_lines = [l for l, _ in block]
        first_page = block[0][1]
        header = raw_lines[0].lstrip("•-* ").strip()
        parts = [p.strip() for p in re.split(r"\s*(?:\||—|,)\s*", header) if p.strip()]
        title = parts[0][:190] if parts else header[:190]
        organization = parts[1][:150] if len(parts) >= 2 else None
        desc = "\n".join(l.lstrip("•-* ").strip() for l in raw_lines)
        proofs.append(
            ExtractedProofDraft(
                proof_type="education",
                title=title,
                organization=organization,
                description=desc,
                tech_tags=_extract_tech_tags(desc),
                domain_tags=[],
                impact_note=_extract_quantified_impact(raw_lines),
                source_location=f"CV p.{first_page}",
                external_url=None,
                evidence_status="candidate_provided",
                is_uncertain=False,
            )
        )

    # 4. Skills (explicitly separated from shipped projects)
    skills_text = "\n".join(l for l, _ in sections["skills"])
    extracted_skills: list[str] = []
    for kw in _extract_tech_tags(skills_text + "\n" + raw_cv_text):
        if kw not in extracted_skills:
            extracted_skills.append(kw)

    # Parse comma/pipe-delimited skill tokens if skills section exists
    if skills_text.strip():
        raw_tokens = re.split(r"[,|•\n;]+", re.sub(r"^[A-Za-z &/]+:\s*", "", skills_text, flags=re.MULTILINE))
        for tok in raw_tokens:
            cleaned = tok.strip().lower()
            if 2 <= len(cleaned) <= 32 and ":" not in cleaned and cleaned not in extracted_skills:
                if any(ch.isalpha() for ch in cleaned):
                    extracted_skills.append(_normalize_tag(cleaned))

    # If the CV has skills but zero experience/projects, surface separated skill units clearly
    if sections["skills"] and not any(p.proof_type in {"experience", "project", "oss"} for p in proofs):
        first_skill_page = sections["skills"][0][1]
        for skill_token in extracted_skills[:8]:
            proofs.append(
                ExtractedProofDraft(
                    proof_type="skill",
                    title=skill_token,
                    organization=None,
                    description=f"Self-listed skill from CV skills section ({skill_token}); no shipped project attached yet.",
                    tech_tags=[skill_token],
                    domain_tags=[],
                    impact_note=None,
                    source_location=f"CV p.{first_skill_page}",
                    external_url=None,
                    evidence_status="candidate_provided",
                    is_uncertain=True,
                    confidence_note="Unbacked skill keyword without a linked project or work experience.",
                )
            )
        warnings.append(
            "Skills were extracted, but no concrete work experience or shipped projects were detected. "
            "Add shipped projects to strengthen Why Me matching."
        )

    # 5. Domain interest hints (never auto-confirmed as candidate goals)
    interests_text = "\n".join(l for l, _ in sections["interests"])
    extracted_domain_interests = _extract_domain_tags(interests_text)
    if not extracted_domain_interests:
        extracted_domain_interests = _extract_domain_tags(raw_cv_text)

    if not proofs:
        warnings.append(
            "Text was extracted, but standard Experience/Projects/Education sections were not clearly recognized. "
            "Review the extracted text and add structured Proof Units manually."
        )

    return CVExtractionResult(
        full_name=full_name,
        headline=headline,
        location=location,
        contact_email=contact_email,
        contact_phone=contact_phone,
        github_url=github_url,
        portfolio_url=portfolio_url,
        raw_cv_text=raw_cv_text,
        extracted_skills=extracted_skills[:30],
        extracted_domain_interests=extracted_domain_interests,
        proofs=proofs,
        extraction_status="extracted_pending_review",
        extraction_warnings=warnings,
        page_count=page_count,
    )
