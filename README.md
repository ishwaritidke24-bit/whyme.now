# WHYME.NOW

**Three proofs before the first hello.**

Cold email outreach for discovering Indian startups and connecting with their founders. Runs locally only (not hosted publicly).

## The Three Whys

| **Why Them?** | **Why You?** | **Why Now?** |
| --- | --- | --- |
| Find startups and founders worth approaching. | Show why your skills and projects are relevant to them. | Identify recent company developments that make this the right time to connect. |

## Features

- **Profile & CV parsing:** Upload a text-selectable PDF resume, enter a profile manually, or load built-in demo profiles.
- **Evidence-based matching (`Discover`):** Ranks founders across *Why Them*, *Why You*, and *Why Now* on the Signal Field chart and founder table.
- **Verified hiring links:** Displays verified employer application URLs alongside company signals.
- **Claim-checked outreach (`Outreach`):** Drafts founder emails one by one and flags unsupported metrics, skills, or hiring claims before export.
- **Local tracking (`Outreach History`):** Logs drafts, exports, replies, follow-ups, and coffee chats locally without sending emails to founders.

## Tech Stack

- **Frontend:** React 18.3, TypeScript 5.9, Vite 6.4, React Router v6, Tailwind CSS 3.4, Lucide Icons.
- **Backend:** Python 3.12+, FastAPI, Uvicorn, SQLAlchemy 2, Alembic (0001–0004), Pydantic v2, httpx, dnspython, python-multipart.
- **Database:** SQLite locally (`backend/whyme.db`); PostgreSQL supported through `DATABASE_URL` using `psycopg[binary]`.
- **PDF Processing:** PyMuPDF for CV parsing; ReportLab for test PDF fixtures.
- **Testing:** pytest, Vitest, React Testing Library, user-event, jest-dom and jsdom.

## Research Data

Includes a curated database of 15 Indian startups, 25 founders and 27 public signals.

## Founder Email Verification

Founder emails are researched from public sources and checked using the Truzelo API. The pilot identified 5 publicly sourced founder emails: 1 Safe and 4 Catch-all (inconclusive). Source URLs and verification results are recorded.

## Run Locally

**Prerequisites:** Git, Python `3.12+`, and Node.js `20+` (`npm`). Commands below are for **Windows PowerShell**:

```powershell
# 1. Clone and configure environment
git clone <your-repo-url> Whyme.now
Set-Location Whyme.now
Copy-Item .env.example .env

# 2. Backend setup, migrations, seed, and server (http://127.0.0.1:8000)
Set-Location backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
alembic upgrade head
python -m app.seed
.\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000
```

In a second terminal from the repository root:

```powershell
# 3. Frontend install and dev server (http://127.0.0.1:5173)
Set-Location frontend
npm install
npm run dev
```

Open `http://127.0.0.1:5173` in your browser. Vite proxies `/api/*` to FastAPI automatically.

## Environment Variables

Defaults in `.env.example` run locally on SQLite with zero external API keys. Never commit `.env` or `backend/.env`.

- **Core defaults:** `FIXED_REFERENCE_DATE=2026-12-05`, `SYNTHETIC_DEMO_ONLY=false` (`true` locks down unauthenticated public instances), `CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173`, `DATABASE_URL` (optional; defaults to `backend/whyme.db`).
- **Optional:** `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD` (candidate-only test inbox preview) and `TRUZELO_API_KEY` (used only by standalone verification scripts).

## Tests

```powershell
# Backend (from backend/)
.\.venv\Scripts\pytest.exe -q

# Frontend (from frontend/)
npm run test
npm run typecheck
npm run build
```
