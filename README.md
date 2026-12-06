# WHYME.NOW

**Three proofs before the first hello.**

WHYME.NOW is an evidence-first founder discovery and opportunity intelligence workspace built for candidates targeting Indian startups. Instead of generating generic cold emails or hiding fit behind an unexplainable score, every founder recommendation is backed by an auditable **Contact Thesis** across three pillars:

1. **WHY THEM** — Why this startup and founder fit the candidate's confirmed domain focus, stage preference, and goals.
2. **WHY ME** — Which concrete shipped project, open-source work, or internship proves the candidate can contribute.
3. **WHY NOW** — Which dated, publicly sourced company or founder signal makes reaching out timely.

> Detailed engineering and product decisions are documented in [METHODOLOGY.md](METHODOLOGY.md). Source verification across all 10 startups, 15 founders, and 16 signals is recorded in [docs/SOURCE_AUDIT.md](docs/SOURCE_AUDIT.md).

---

## Screenshots

| Welcome & Onboarding (`/`) | Identity Lab (`/identity`) |
| --- | --- |
| ![Welcome Page](docs/screenshots/00_welcome.png) | ![Identity Lab](docs/screenshots/01_identity_lab.png) |

| Signal Field (`/field`) | Ranked Founder Matches (`/founders`) |
| --- | --- |
| ![Signal Field](docs/screenshots/02_signal_field.png) | ![Ranked Founder Matches](docs/screenshots/03_founder_matches.png) |

| Founder Dossier (`/founders/:id`) | Letter Room & Claim Audit (`/letters/:id`) |
| --- | --- |
| ![Founder Dossier](docs/screenshots/04_founder_dossier.png) | ![Letter Room](docs/screenshots/05_letter_room_audit.png) |

| Relationship Log (`/log`) | |
| --- | --- |
| ![Relationship Log](docs/screenshots/06_relationship_log.png) | |

---

## Main Features

- **Identity Lab (`/identity`):** Secure PyMuPDF PDF CV ingestion (`<= 5 MB`, magic-byte validated, `<= 10` pages, server-side UUID filenames outside static routes), page-level provenance (`CV p.1`), explicit separation of bare skills from shipped projects, explicit confirmation/external-inspection workflows, candidate-owned test-email OTP verification, and 3 synthetic test fixtures (`A`, `B`, `C`).
- **Signal Field (`/field`):** Interactive SVG 2D opportunity scatter plot mapping **Signal Freshness (`Why Now`)** against **Contribution Potential (`0.35 * Why Them + 0.65 * Why Me`)**, paired with a `Thesis Margin Preview` drawer and synced founder index.
- **Ranked Founder Matches (`/founders`):** Dedicated people discovery ranking individual founders with bio context, Three-Why score breakdown, readiness status (`thesis_supported`, `signal_stale_warning`, `incomplete_evidence`, `discoverable`), explicit gap warnings, and filters for listed roles or public founder emails.
- **Founder Dossier (`/founders/:id`):** Founder bio & provenance, honest Contact Provenance notices (no guessed emails), technical stack & problem areas, role-specific hiring verification, full chronological `Public Signal Timeline` (explicitly excluding undated signals from `Why Now`), and score audit breakdown.
- **Letter Room (`/letters/:id`):** Split-pane outreach editor + `Evidence Margin Ledger` (`[E1]..[En]`), deterministic `Claim Auditor` detecting modified metrics, unsupported tech tags, unsupported contextual qualifiers, or fabricated hiring claims, human review sign-off gating, Copy/Export (`export_text`), and candidate-only SMTP test send.
- **Relationship Log (`/log`):** Chronological ledger tracking saved drafts, exports, test sends, founder replies, follow-up dates, and coffee chats.

---

## Technical Stack

- **Backend:** Python 3.12+, FastAPI, SQLAlchemy 2, Alembic, Pydantic v2 (`pydantic-settings`), PyMuPDF (`fitz`), ReportLab (test fixtures), Pytest.
- **Database:** SQLite locally (`backend/whyme.db`), PostgreSQL-ready via `DATABASE_URL` (`psycopg[binary]`).
- **Frontend:** React 18, TypeScript (`tsc --noEmit`), Vite 6, React Router v6, Tailwind CSS 3 (`Newsreader`, `IBM Plex Sans`, `IBM Plex Mono`), Lucide Icons, Vitest + React Testing Library.

---

## Architecture Overview

```
React 18 + TypeScript SPA (Vite :5173, proxies /api/* -> :8000)
  │  Identity Lab · Signal Field · Founder Matches · Dossier · Letter Room · Log
  ▼
FastAPI API (:8000)  [CORS Allowlist + Optional SYNTHETIC_DEMO_ONLY Gate]
  ├── /api/candidates/*   -> PDF CV validation & PyMuPDF extractor, Proof CRUD, OTP verify
  └── /api/startups|founders|theses|letters/*
        ├── Three-Why Engine   -> Deterministic Why Them / Why Me / Why Now + Decay + Ranking
        ├── Letter Generator   -> Bounded natural-prose draft + initial [E1..En] bindings
        ├── Claim Auditor      -> Number, tech, context qualifier, hiring & company checks
        └── Delivery / Export  -> Export w/ Citations + candidate-only OTP-verified SMTP test
  │
  ▼
SQLAlchemy 2 + Alembic (0001..0004) -> SQLite (whyme.db) or PostgreSQL
```

---

## Repository Structure

```
Whyme.now/
├── backend/
│   ├── alembic/                  # Migrations 0001..0004
│   ├── app/
│   │   ├── api/                  # candidates.py, intelligence.py
│   │   ├── fixtures/             # synthetic_candidates.py (Fixtures A, B, C)
│   │   ├── schemas/              # Pydantic API contracts
│   │   ├── services/             # three_why_engine, cv_upload, cv_extractor,
│   │   │                         # letter_generator, claim_auditor, email_delivery
│   │   ├── validation/           # source_validator.py
│   │   ├── config.py             # Settings, reference date, SYNTHETIC_DEMO_ONLY, CORS
│   │   ├── database.py           # Engine & session setup
│   │   ├── main.py               # FastAPI app & CORS middleware
│   │   ├── models.py             # SQLAlchemy schema
│   │   └── seed.py               # Idempotent curated seed loader
│   ├── tests/                    # test_milestone1..3.py, test_milestone5_security.py
│   ├── alembic.ini
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── api/                  # Typed fetch client
│   │   ├── components/           # Editorial badges, error banners, skeletons
│   │   ├── features/             # identity, signal-field, founders, dossiers, letters, relationships
│   │   ├── hooks/                # useWorkspace provider
│   │   ├── layouts/              # WorkspaceLayout masthead & nav
│   │   ├── styles/               # Tailwind + editorial theme styles
│   │   ├── test/                 # App.test.tsx (Vitest)
│   │   └── types/                # API TypeScript definitions
│   ├── index.html
│   ├── package.json
│   └── vite.config.ts
├── data/
│   └── indian_startups_seed.json # Curated 10 startups, 15 founders, 16 signals
├── docs/
│   ├── screenshots/              # Verified screenshots (01..06)
│   ├── IMPLEMENTATION_PLAN.md
│   └── SOURCE_AUDIT.md
├── .env.example
├── .gitignore
├── METHODOLOGY.md
└── README.md
```

---

## Installation & Setup (Fresh Machine)

### Prerequisites
- Python `3.12+`
- Node.js `20+` and `npm`

### 1. Environment Configuration
Copy `.env.example` to `.env` at the repository root if you want to customize settings (default local settings work out of the box with SQLite and `FIXED_REFERENCE_DATE=2026-12-05`):

```powershell
Copy-Item .env.example .env
```

Key environment variables:
- `FIXED_REFERENCE_DATE=2026-12-05` — Reference date for reproducible signal decay calculations.
- `SYNTHETIC_DEMO_ONLY=false` — Keep `false` locally for PDF CV upload; set `true` on any unauthenticated public instance to block personal CV uploads, non-synthetic profiles, delete/reset routes, and outbound SMTP.
- `CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173` — Explicit allowed browser origins.

### 2. Backend Setup, Migrations & Seeding

```powershell
Set-Location backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt

# Apply database migrations (0001..0004)
alembic upgrade head

# Seed curated Indian startups, founders, and signals (idempotent)
python -m app.seed
```

*(On macOS/Linux, activate via `source .venv/bin/activate` and use forward slashes.)*

### 3. Frontend Installation

```powershell
Set-Location frontend
npm install
```

---

## Running Locally

Start the FastAPI backend (`http://127.0.0.1:8000`):

```powershell
Set-Location backend
.\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000
```

In a second terminal, start the Vite frontend (`http://127.0.0.1:5173`):

```powershell
Set-Location frontend
npm run dev
```

Open `http://127.0.0.1:5173` in your browser.

---

## Running Tests & Checks

### Backend (`backend/`)
```powershell
.\.venv\Scripts\pytest.exe -v
```

### Frontend (`frontend/`)
```powershell
npm run typecheck
npm run build
npm run test
```

---

## Five-Minute Reviewer Demo Walkthrough (Synthetic Fixtures)

To evaluate WHYME.NOW immediately without uploading a personal PDF:

1. **Identity Lab (`/identity`):** Click **Load Synthetic Fixtures (A/B/C)** to seed three clearly labeled synthetic candidates:
   - **Fixture A — Aarav Kulkarni:** AI/ML systems engineer (`FastAPI Quantized LLM Inference Proxy`, ClickHouse/Redis internship).
   - **Fixture B — Diya Nair:** Full-stack TypeScript/React/Vue product engineer (`OpenAPI Client & GraphQL Workspace Debugger`).
   - **Fixture C — Rohan Verma:** Sparse undergraduate profile demonstrating missing-evidence/no-double-penalty handling.
2. **Signal Field (`/field`):** With **Fixture A** active, inspect the 2D scatter plot. Click **Sarvam AI** (`Overall 77.5`, `Signal Freshness 65.0`, `Contribution Potential 80.7`) to inspect the `Thesis Margin Preview`.
3. **Ranked Founder Matches (`/founders`):** Observe Fixture A's top founders (**Dr. Vivek Raghavan** `77.5`, **Dr. Pratyush Kumar** `77.5`, **Pranay Prateek** `73.0`). Switch the header dropdown to **Fixture B (Diya Nair)** and watch rankings shift automatically to developer-tool teams (**Pranay Prateek** `68.1`, **Ankit Nayan** `68.1`, **Pranav Raj S** `55.8`). Switch back to **Fixture A**.
4. **Founder Dossier (`/founders/:id`):** Open **Dr. Vivek Raghavan (Sarvam AI)**. Review his `about-us` provenance, zero guessed email notice, Sarvam's Ashby `Backend Engineer - API Team` listing, the `2026-11-07` Token Factory signal (`28d` old), and the full deterministic score breakdown.
5. **Letter Room (`/letters/:id`):** Click **Open Letter Room**. Change `180ms` to `12ms` and add `"Also I mastered Rust."`, then click **Save & Audit Edited Claims**. Verify the Claim Auditor flags `MODIFIED_METRIC_OR_NUMBER` and `UNSUPPORTED_TECH_SKILL`, marks `[E3]` as `INVALIDATED_BY_EDIT`, and blocks human sign-off while still letting you **Export w/ Citations**.
6. **Relationship Log (`/log`):** Record a `Coffee Chat Scheduled` note for Dr. Vivek Raghavan and inspect the chronological ledger (`DRAFT SAVED`, `DRAFT EXPORTED`, `COFFEE CHAT SCHEDULED`).

---

## Security & Privacy Limitations

- **No authentication layer yet:** Local mode (`SYNTHETIC_DEMO_ONLY=false`) assumes single-user trusted local execution. Private uploaded CVs are stored under `backend/uploads/private_cvs` with server-generated UUID filenames outside static routes, and **must not** be exposed publicly without authentication.
- **Public demo mode (`SYNTHETIC_DEMO_ONLY=true`):** Disables personal PDF CV uploads, hides non-synthetic profiles (`403 Forbidden`), disables destructive delete/reset routes, and disables outbound SMTP test/OTP delivery while preserving synthetic fixture exploration, scoring, claim auditing, and draft export.
- **Founder emails & outreach:** Founder-directed SMTP sending is disabled by design; candidate-only SMTP test sends require verified OTP ownership (`HMAC-SHA256`, salted, `15`-minute expiry, single-use, rate-limited) and report `accepted_by_smtp` rather than claiming inbox delivery.
