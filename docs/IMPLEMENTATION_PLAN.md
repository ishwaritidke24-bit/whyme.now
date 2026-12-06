# WHYME.NOW — Implementation Plan (Final Locked Adjustments)

This document locks the four final engineering & product adjustments onto the approved specification and defines the Milestone 1–5 delivery checklist before the **Monday, 7 December 2026, 6:00 PM IST** deadline.

---

## Final Architectural Adjustments

### 1. Dedicated Ranked Founder Matches Experience (People Discovery)
- **Requirement:** Ranked people discovery is a first-class Proofr/Mapped baseline requirement and must not be replaced by a company-only directory.
- **Implementation:**
  - Introduce `FounderMatch` / `ContactThesis` scored per **(candidate, founder, startup)** triad rather than startup-only.
  - Dedicated **Founder Matches (`/founders`)** experience displaying ranked founders with:
    - Full name, role, startup name, city, and stage
    - Individual professional background summary & background tags
    - Separate **Why Them**, **Why Me**, and **Why Now** scores + traceable relevance explanation
    - Contact channel provenance (`email_publicly_listed`, `founder_ownership_confirmed`, `email_deliverability_checked`, or public LinkedIn/X/GitHub/careers routes)
    - Filter controls (sector, stage, city, hiring status, research status, email availability) and individual Founder Profile views (`/founders/:id` + linked `/startups/:id`).
  - **Signal Field (`/field`)** remains the company-level 2D intelligence plot (*Contribution Potential* vs. *Signal Freshness*) and links directly into the ranked founders for each selected startup.

### 2. Reworked Scoring Invariants
- **Top-two-proof normalization:** When matching candidate proofs to a startup/founder:
  - If `>= 2` proofs match: `why_me_score = 0.65 * top_1 + 0.35 * top_2`
  - If `1` proof matches: `why_me_score = top_1` (normalized cleanly—never penalized by treating a missing second proof as `0` with weight `0.35`)
  - If `0` proofs match: `why_me_score = 0.0` (with `WEAK_CONTRIBUTION_PROOF` warning; does not zero-collapse `why_them_score` or `why_now_score`).
- **Undated signal rule:** An undated `PublicSignal` (`source_published_at is None`) **cannot qualify** as a dated *Why Now* proof. It is surfaced in the Dossier under *Undated Context* with an explicit `SIGNAL_DATE_MISSING` warning and contributes `0` to `why_now_score` (`signal_freshness`), rather than receiving an arbitrary synthetic freshness score.
- **Single-penalty anti-duplication:** Each condition (`NO_DATED_SIGNAL`, `PENDING_SOURCE_REVIEW`, `WEAK_CONTRIBUTION_PROOF`) applies at most **one** transparent, bounded adjustment in `overall_rank_score`—never stacked twice across both component multipliers and rank penalties.
- **Independent explainability:** Scores (`why_them_score`, `why_me_score`, `why_now_score`, `contribution_potential`, `signal_freshness`, `overall_rank_score`), `evidence_warnings`, and separated readiness states (`research_status`, `email_readiness_status`) are stored and returned independently.
- **Reproducibility:** Scoring accepts an explicit `reference_date: date` (defaulting to configurable `FIXED_REFERENCE_DATE` or UTC today) so rankings are 100% deterministic and testable.

### 3. Cost Methodology Rules (For `METHODOLOGY.md`)
- Remove unsupported specific vendor pricing and speculative monthly cloud estimates.
- Separate cost dimensions strictly into:
  1. **Software / API costs** (MVP uses \$0 paid APIs: PyMuPDF, FastAPI, SQLAlchemy, SQLite/PostgreSQL, optional local open-source models).
  2. **Hosting costs** (describe architecture requirements—static frontend + Python API + relational DB—without inventing undocumented vendor price tiers; cite only verifiable pricing if explicitly referenced and dated).
  3. **Human research / curation time** (explicitly quantified in minutes/hours per founder record for primary-source review and verification).
- State explicit assumptions behind any scale projections (e.g., records per hour, refresh cadence, optional paid verification only if explicitly opted in).

### 4. Separation of Copy/Export vs. Candidate-Only Test Sending
- **No founder-directed sending:** Outbound mail to actual founders is strictly disabled in the application.
- **Copy / Export:** Purely local clipboard copy or structured `.txt`/`.eml` draft export; never records a "sent" delivery claim.
- **Candidate-Only Test Send:**
  - Enforces an explicit destination check: `destination_email` must exactly match `candidate_profile.test_email` (and must never match any `founder.email` or startup domain inbox unless explicitly matching the candidate's own configured test address, with founder emails explicitly blocked).
  - Transport layer (`SMTP` or local test outbox): never reports `delivered` unless the configured SMTP transport explicitly confirms acceptance (`250 OK` / empty refused dict); otherwise records `test_outbox_saved` (local preview/audit mode) with honest status wording.

### 5. Safety, Data Hygiene & Submission Checklist
- **CV Upload Validation:** Strict `.pdf` extension + `%PDF-` magic-byte verification, max file size limit (`5 MB`), sanitized filenames, and temporary-free or bounded in-memory/safe storage handling.
- **Candidate Data Deletion / Reset:** Dedicated `DELETE /api/candidates/{id}` and `POST /api/candidates/reset` endpoints + UI control to purge uploaded CV text, proofs, theses, letters, and relationship logs cleanly.
- **Public Deployment Privacy Warning:** Authentication is not implemented yet. Never deploy actual candidate CVs or personal profiles to a publicly accessible instance; use clearly labeled synthetic candidates only for public demos until access controls are added.
- **Submission Checklist:** Tracked in `README.md` covering: (1) Hosted Tool URL / local run instructions, (2) GitHub Repository, (3) `README.md`, (4) Public `METHODOLOGY.md` (9 Proofr headings), (5) Database & Candidate-Only Email Approach.

---

## Milestones

- **Milestone 1 (Active):** Database schema (`SQLAlchemy 2.0`), SQLite + PostgreSQL configuration, Alembic migrations & idempotent init, curated real Indian startup/founder dataset (`data/indian_startups_seed.json`), strict research-source validator, and Milestone 1 `pytest` suite.
- **Milestone 2:** CV upload validation & PyMuPDF parser, Identity Lab CRUD + data reset/deletion, clearly labeled synthetic candidate test fixtures.
- **Milestone 3:** Deterministic Three-Why Engine (normalized top-two proofs, undated-signal exclusion, single penalty, fixed reference date), Ranked Founder Matches service, Claim-Bound Letter Room & drift auditor, candidate-only test send + separate copy/export, Relationship Log.
- **Milestone 4:** Editorial Research UI (Identity Lab, Ranked Founder Matches + Individual Founder Views, Interactive Signal Field, Founder Dossier, Claim-Bound Letter Room, Relationship Log, Reset controls).
- **Milestone 5:** Full `METHODOLOGY.md`, `README.md` with Submission Checklist, end-to-end verification tests & live demo audit.
