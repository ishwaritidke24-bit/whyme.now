# WHYME.NOW

**"Three proofs before the first hello."**

WHYME.NOW helps job candidates discover relevant Indian startups and founders, understand why each match makes sense, and prepare personalised, evidence-backed outreach emails. Every recommendation is structured around three explicit questions backed by traceable sources and candidate projects:

- **Why Them?** — How the startup's sector, stage, and technical work align with your goals and interests.
- **Why You?** — Which concrete projects, internships, or open-source work from your background prove you can contribute.
- **Why Now?** — Which dated, publicly sourced product launch, engineering update, or verified job opening makes reaching out timely.

>Source verification logs live in [docs/SOURCE_AUDIT.md](docs/SOURCE_AUDIT.md) and [research/SOURCE_AUDIT.md](research/SOURCE_AUDIT.md).

---

## Key Features

- **Candidate profile & PDF resume extraction (`My Profile`):** Upload a text-selectable PDF resume (`<= 5 MB`, `<= 10` pages, PyMuPDF page-level provenance), review extracted education/experience/projects/skills, build a profile manually, or load built-in demo candidates (`Aarav Kulkarni`, `Diya Nair`, `Rohan Verma`). *Note: No user authentication layer is implemented yet; local mode assumes single-user trusted usage.*
- **Curated Indian startup & founder database:** Pre-seeded corpus of **15 startups**, **25 founders**, and **27 public signals**, combining 10 baseline curated companies with 5 newly researched Indian AI/developer-infrastructure startups.
- **Evidence-based company and founder matching (`Discover`):** Inspect ranked opportunities on the **Signal Field** 2D chart, browse **Founder Matches**, and filter by industry, stage, city, or verified hiring status.
- **Company signals & verified hiring information:** Surfaces dated public company signals alongside employer ATS-verified hiring status (`open_verified` roles with direct **Apply** links, `"Open to applications"` for general career portals, or no hiring claim when unconfirmed).
- **Personalised email draft generation (`Outreach`):** Generates grounded outreach drafts referencing matched candidate proofs, dated company updates, and verified openings where applicable.
- **Factual claim auditing & source references:** `Check email facts` scans draft sentences for modified metrics, unsupported technical skills, unsupported qualifiers, wrong company names, or fabricated hiring claims, linking sentences `[E1]..[En]` back to stored evidence.
- **Multiple-company drafting workflow:** You can generate tailored drafts for as many target startups and founders as you want directly from `Discover` (`Review email`) or `Outreach -> Email Drafts`. *Note: Drafts are created and reviewed one founder at a time rather than via single-click multi-row batch generation.*
- **Individual email review & editing:** Edit subject/body, re-run claim checks (`Save & Check Claims`), copy plain text (`Copy Draft`), or export with full source citations (`Export w/ Citations`).
- **Outreach tracking (`Outreach History`):** Chronological log tracking saved drafts, exports, optional candidate-only test sends, replies, follow-up dates, and coffee chats.

---

## Tech Stack

- **Frontend:** React `18.3`, TypeScript `5.9`, Vite `6.4`, React Router v6, Tailwind CSS `3.4`, Lucide Icons (`lucide-react`).
- **Backend:** Python `3.12+`, FastAPI, Uvicorn, SQLAlchemy `2`, Alembic (`0001`–`0004`), Pydantic v2 (`pydantic-settings`), `httpx`, `dnspython`, `python-multipart`.
- **Database:** SQLite locally (`backend/whyme.db`), with `psycopg[binary]` included for PostgreSQL via `DATABASE_URL`.
- **PDF Processing:** PyMuPDF (`pymupdf` / `fitz`) for bounded CV parsing; ReportLab (`reportlab`) for test PDF fixtures.
- **Testing:** `pytest` (backend); `vitest`, `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`, and `jsdom` (frontend).

---

## Project Structure

```text
Whyme.now/
├── backend/              # FastAPI app, SQLAlchemy models, Alembic migrations, deterministic scoring & tests
├── frontend/             # React + TypeScript + Vite SPA (My Profile, Discover, Outreach)
├── data/                 # Seed dataset (indian_startups_seed.json) imported into local SQLite
├── research/             # Audited 5-company pilot data, ATS hiring verification & Truzelo email logs
├── docs/                 # Baseline SOURCE_AUDIT.md, architecture plan, and UI screenshots
├── .env.example          # Template environment configuration (placeholders only)
├── .gitignore            # Excludes .env, SQLite DBs, uploads, venv, and node_modules
├── METHODOLOGY.md        # Scoring formulas, research methodology, safety controls & cost analysis
└── README.md             # Local setup, walkthrough & test guide
```

---

## Local Setup

### Prerequisites

- **Git**
- **Python `3.12+`** (verified with Python `3.12.9`)
- **Node.js `20+`** and **`npm`** (verified with Node `22.17.1`)

### 1. Clone the repository (Windows PowerShell)

```powershell
git clone <your-repo-url> Whyme.now
Set-Location Whyme.now
```

### 2. Configure environment variables

Copy `.env.example` to `.env` at the repository root (the default settings run locally on SQLite with zero external API keys):

```powershell
Copy-Item .env.example .env
```

### 3. Set up the Python virtual environment & install backend dependencies

```powershell
Set-Location backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

### 4. Initialize the SQLite database & seed startup/founder data

```powershell
alembic upgrade head
python -m app.seed
```

This creates a fresh `backend/whyme.db` and loads all `15` startups, `25` founders, and `27` public signals. *(Note: Seeding loads company, founder, and signal data only; candidate profiles are added interactively in the UI via `Explore a demo` or resume upload.)*

### 5. Start the FastAPI backend (`http://127.0.0.1:8000`)

```powershell
.\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000
```

### 6. Install frontend dependencies & start Vite (`http://127.0.0.1:5173`)

Open a **second PowerShell terminal** from the repository root:

```powershell
Set-Location frontend
npm install
npm run dev
```

Open **`http://127.0.0.1:5173`** (or `http://localhost:5173`) in your browser. The Vite dev server automatically proxies `/api/*` requests to `http://127.0.0.1:8000`.

### macOS / Linux Notes

Use forward slashes and standard bash activation instead of PowerShell:

```bash
cp .env.example .env
cd backend && python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
alembic upgrade head
python -m app.seed
./.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Then in a second terminal from the repository root:

```bash
cd frontend && npm install && npm run dev
```

---

## Environment Variables

`.env.example` contains safe template placeholders only. Never commit `.env` or `backend/.env` files to GitHub.

### Required / Core Defaults (Work Out of the Box)

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | `sqlite:///.../backend/whyme.db` | Local SQLite path (or PostgreSQL URI in deployment) |
| `FIXED_REFERENCE_DATE` | `2026-12-05` | Reference date (`YYYY-MM-DD`) for reproducible signal decay |
| `SYNTHETIC_DEMO_ONLY` | `false` | Set `true` only on unauthenticated public deployments to restrict uploads/SMTP |
| `CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Allowed frontend origins |

### Optional Integrations (Not Required to Run Locally)

| Variable | Location | Purpose |
| --- | --- | --- |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_USE_TLS`, `SMTP_FROM_EMAIL` | Root `.env` | Optional candidate-only SMTP relay for `Send Test to My Email` (`Copy Draft` and `Export w/ Citations` work without SMTP) |
| `TRUZELO_API_KEY` | `backend/.env` | Optional verification key for standalone Truzelo email verification scripts only; **not required** to start WHYME.NOW or explore the preloaded database |

---

## Demo Walkthrough

1. **My Profile (`/identity`):** Open **My Profile** (or click **Explore a demo** on `/` to load built-in demo candidates **Aarav Kulkarni**, **Diya Nair**, or **Rohan Verma** with one click — no private key or PDF needed). To reproduce the **James Miller** resume evaluation workflow on a fresh database, upload a resume PDF (or create an entry under **Quick manual profile**) and inspect extracted education, experience, projects, and skills.
2. **Discover (`/field`, `/founders`, `/dossiers`):** Open **Discover** to browse ranked Indian startups on the interactive **Signal Field**, switch to **Founder Matches** for a clean list, filter by industry/stage/city/verified hiring, and click **Pin** on any row to highlight it on the chart.
3. **Inspect Evidence & Roles (`/founders/:id`):** Click **View founder** on any lead to review **1. Why this company?**, **2. Why you?**, **3. Why now?**, chronological public updates with source URLs, and verified hiring links (`Role · Location · Apply` for `open_verified` roles, or `"Open to applications · Careers"` for general resume invitations).
4. **Draft Across Multiple Companies (`/letters` & `/letters/:id`):** Click **Review email** on any founder in `Discover` — or pick another startup/founder from **Outreach → Email Drafts** (`Start a new email draft`) — to generate tailored, evidence-backed drafts for multiple target companies one by one.
5. **Review, Edit & Fact-Check (`/letters/:id`):** Edit any sentence in the Letter Room, click **Save & Check Claims**, and verify that **Check email facts** flags unsupported metrics, skills, or hiring claims before export (`Copy Draft` or `Export w/ Citations`).
6. **Outreach History (`/log`):** Open **Outreach → Outreach History** to view automatically logged draft/export events and add replies, follow-up dates, or coffee chats (`Log Event`).

---

## Research Data

- **Curated Corpus (`data/indian_startups_seed.json`):** `15` startups, `25` founders, and `27` dated/undated public signals (`10` baseline startups documented in [docs/SOURCE_AUDIT.md](docs/SOURCE_AUDIT.md) + `5` newly researched Indian AI startups in [research/SOURCE_AUDIT.md](research/SOURCE_AUDIT.md)).
- **Five Newly Researched Startups (`research/`):** **Composio** (`composio.dev`), **ClearFeed** (`clearfeed.ai`), **TrueFoundry** (`truefoundry.com`), **Maxim AI / Bifrost** (`getmaxim.ai`), and **Bolna** (`bolna.ai`), including `16` individually verified employer ATS job/application pages (`open_verified`) plus ClearFeed's general application invitation (`general_application_invited`).
- **Founder Email Discovery & Truzelo Verification Status:** Using public primary-source research (never guessed naming patterns and excluding generic inboxes like `careers@` or `sales@`), **`5`** personal founder emails were found publicly (`abhishek@truefoundry.com`, `karan@composio.dev`, `lalit@clearfeed.ai`, `akshay@getmaxim.ai`, `ps@prateeksachan.com`) and verified via Truzelo `POST /api/verify`:
  - **`1` `safe`:** `abhishek@truefoundry.com` (`score: 99`, `sendable: yes`, `catch_all: false`) — published on TrueFoundry's GitHub & PyPI.
  - **`4` `catch_all` (`sendable: risky`):** `karan@composio.dev`, `lalit@clearfeed.ai`, `akshay@getmaxim.ai`, `ps@prateeksachan.com` — self-published on primary websites/GitHub/PyPI/npm, though their domains accept all addresses on SMTP handshake so individual mailbox delivery cannot be confirmed by SMTP alone.
  - **`5` newly researched founders + `15` baseline founders:** No publicly published personal founder email found (`null`).

---

## Email Safety

- **Human review required:** Draft edits trigger deterministic claim verification; `human_reviewed` sign-off is blocked while any claim stays flagged or unbound.
- **No outreach sent to founders:** Sending emails directly to founders is **disabled by design** in this application.
- **Candidate-only test preview restrictions:** Optional SMTP sending (`Send Test to My Email`) only targets a candidate's own OTP-verified `test_email` (and refuses curated founder addresses).
- **Verification caveat:** SMTP verification (`safe` or `catch_all`) checks server acceptance at verification time and never guarantees future inbox delivery.

---

## Running Tests

### Backend Tests (`backend/`)

```powershell
Set-Location backend
.\.venv\Scripts\pytest.exe -q
```

### Frontend Tests, Typecheck & Build (`frontend/`)

```powershell
Set-Location frontend
npm run test
npm run typecheck
npm run build
```

---

## Important Notes

- **Local execution only:** WHYME.NOW is **not deployed or hosted** on a public URL; it runs locally via FastAPI (`127.0.0.1:8000`) and Vite (`127.0.0.1:5173`).
- **Local database creation:** A clean `backend/whyme.db` is created and seeded locally using `alembic upgrade head` and `python -m app.seed`.
- **Included documentation & research:** [METHODOLOGY.md](METHODOLOGY.md), [research/indian_startups.json](research/indian_startups.json), [research/indian_startups.csv](research/indian_startups.csv), [research/email_lookup_queue.csv](research/email_lookup_queue.csv), [research/email_verification_results.csv](research/email_verification_results.csv), [research/SOURCE_AUDIT.md](research/SOURCE_AUDIT.md), and [docs/SOURCE_AUDIT.md](docs/SOURCE_AUDIT.md) are committed in the repository.

---

## Screenshots

Selected screens from `docs/screenshots/` illustrating the core editorial workflow (`02_signal_field.png` shows the live 15-startup Signal Field, verified openings, and ranked founder table):

| Welcome (`00_welcome.png`) | Signal Field (`02_signal_field.png`) |
| --- | --- |
| ![Welcome Page](docs/screenshots/00_welcome.png) | ![Signal Field](docs/screenshots/02_signal_field.png) |

| Founder Dossier (`04_founder_dossier.png`) | Letter Room & Claim Audit (`05_letter_room_audit.png`) |
| --- | --- |
| ![Founder Dossier](docs/screenshots/04_founder_dossier.png) | ![Letter Room](docs/screenshots/05_letter_room_audit.png) |
