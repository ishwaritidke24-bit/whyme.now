# Pilot Source & Hiring Audit — Real Indian Startups (`2026-12-07`)

**Scope:** Phase 1 pilot of **5 active Indian startups** and **10 confirmed founders**, verified directly across company websites, ATS job boards (Ashby, CareerPuck, embedded Tally application forms), Elevation Capital portfolio pages, Y Combinator company listings, and GitHub as of `2026-12-07`.

**Why Portkey was replaced before import:** `portkey.ai` resolved during screening to Prisma AIRS AI Gateway following acquisition by Palo Alto Networks (`2026-07-16`). Replacing it kept all 5 pilot leads active, independent startups.

---

## Part 1 — Public Founder Email Discovery & Truzelo API Verification (`2026-12-07`)

- **Discovery method:** Real public web research across founder websites, official company legal/policy pages, official PyPI & npm package manifests, and public GitHub profiles & commit patches (`0` guessed patterns; generic addresses such as `sales@`, `careers@`, `hello@`, `support@`, `contact@`, and `dpo@` excluded).
- **Verification service:** [Truzelo](https://truzelo.com/) `POST https://truzelo.com/api/verify` (`mode: "quick"`, using `TRUZELO_API_KEY` scopes `["verify", "bulk", "account"]` — Truzelo was used strictly for verification, never pattern discovery).

| # | Founder (Startup) | Discovered Email | Primary Public Source URL | Truzelo Status | Score / Sendable / Catch-all | SMTP / Credits |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `Soham Ganatra` (Composio) | *None found (`null`)* | Checked [github.com/sohamganatra](https://github.com/sohamganatra), composio.dev | `not_checked` | — | `0` credits |
| 2 | `Karan Vaidya` (Composio) | `karan@composio.dev` | [https://kvaidya.com/](https://kvaidya.com/) (also `karan.v@composio.dev` on npm `composio-core`) | **`catch_all`** | `68` / `risky` / `true` | `ok (250 2.1.5 OK)` / `1` |
| 3 | `Joydeep Sen Sarma` (ClearFeed) | *None found (`null`)* | Checked [clearfeed.ai/about](https://clearfeed.ai/about), [github.com/joydeeps](https://github.com/joydeeps) | `not_checked` | — | `0` credits |
| 4 | `Lalit Indoria` (ClearFeed) | `lalit@clearfeed.ai` | [https://github.com/lalitindoria](https://github.com/lalitindoria) | **`catch_all`** | `68` / `risky` / `true` | `ok (250 2.1.5 OK)` / `1` |
| 5 | `Nikunj Bajaj` (TrueFoundry) | *None found (`null`)* | Checked [truefoundry.com/about](https://www.truefoundry.com/about), press room, GitHub | `not_checked` | — | `0` credits |
| 6 | `Abhishek Choudhary` (TrueFoundry) | `abhishek@truefoundry.com` | [https://github.com/truefoundry/trueforge](https://github.com/truefoundry/trueforge) & [PyPI `truefoundry`](https://pypi.org/pypi/truefoundry/json) | **`safe`** | `99` / `yes` / `false` (`confirmed: true`) | `ok (250 2.1.5 OK)` / `1` |
| 7 | `Vaibhavi Gangwar` (Maxim AI) | *None found (`null`)* | Checked [getmaxim.ai](https://www.getmaxim.ai), Elevation Capital | `not_checked` | — | `0` credits |
| 8 | `Akshay Deo` (Maxim AI) | `akshay@getmaxim.ai` | [https://www.getmaxim.ai/privacy-policy](https://www.getmaxim.ai/privacy-policy) & npm `@maximhq/bifrost` | **`catch_all`** | `68` / `risky` / `true` | `ok (250 2.1.5 OK)` / `1` |
| 9 | `Maitreya Wagh` (Bolna) | *None found (`null`)* | Checked [cal.com/maitreya-wagh-kp4bmo](https://cal.com/maitreya-wagh-kp4bmo), YC, GitHub | `not_checked` | — | `0` credits |
| 10 | `Prateek Sachan` (Bolna) | `ps@prateeksachan.com` | [PyPI `bolna`](https://pypi.org/pypi/bolna/json) & [Bolna commit `0cb9881`](https://github.com/bolna-ai/bolna/commit/0cb98814dd0a982a3b2fb0ede4e56ac393ceb169) | **`catch_all`** | `68` / `risky` / `true` | `ok (250 2.1.5 OK)` / `1` |

- **Credit Ledger (`GET /api/me` & `GET /api/ledger`):** `125` starting credits (`100` signup + `25` daily free), **`5` verification credits consumed** (`5` unique found addresses, zero duplicates), **`120` credits remaining** (`20` daily free + `100` signup). Catch-all domains (`composio.dev`, `clearfeed.ai`, `getmaxim.ai`, `prateeksachan.com`) accept every address at SMTP handshake, so Truzelo classifies them as `catch_all` / `risky` rather than independently confirming mailbox deliverability via SMTP alone — their attribution comes from the founder's own primary public sources listed above.

---

## Part 2 — Verified ATS Hiring Evidence & James Miller Profile Alignment (`2026-12-07`)

**Baseline Demo Profile (`JAMES MILLER` — Preserved Intact):**
- `B.S. in Computer Science (2022–2026)`
- `AI Engineering Intern`: Python REST endpoints with FastAPI, text embeddings, vector retrieval, LLM prompt structure & source-grounding checks.
- `KnowledgeBase Q&A`: RAG PDF indexing & retrieval pipeline in Python + FastAPI with source-snippet citations.
- `Support Assistant Agent`: Python + REST tool-using assistant routing support questions to approved API functions with validation & fallbacks.

### Verified Summary by Company

| # | Company | Hiring Status | Verified Roles Inspected | Directly Accessible / Early-Career Roles for James Miller | Careers / ATS Source Verified |
| --- | --- | --- | --- | --- | --- |
| 1 | **Composio** | `open_verified` | `4` Bangalore roles verified (`31` total on Ashby) | **Product Ops Intern** (`on-site`, intern); **APM - integrations** (`associate`, full-time) | [composio.dev/careers](https://composio.dev/careers) -> [Ashby](https://jobs.ashbyhq.com/composio) |
| 2 | **ClearFeed** | `general_application_invited` | `0` specific openings | General resume invitation only (*"Open to applications"*) — not a specific job posting | [clearfeed.ai/careers](https://clearfeed.ai/careers) |
| 3 | **TrueFoundry** | `open_verified` | `4` Bengaluru roles verified (`22` total on CareerPuck) | **Backend Interns** (Python/REST/ML, notes IIT pref.); **Frontend Intern** (React/TS gap) | [truefoundry.com/careers](https://www.truefoundry.com/careers) -> [CareerPuck](https://app.careerpuck.com/job-board/truefoundry) |
| 4 | **Maxim AI (Bifrost)** | `open_verified` | `4` Bangalore roles verified (`11` total with live Tally forms) | **Developer Relations Engineer** (`0–3 yrs`, accepts **Python** & AI/ML builders); **GTM Intern** (marketing focus) | [getmaxim.ai/careers](https://www.getmaxim.ai/careers) |
| 5 | **Bolna** | `open_verified` | `4` Bengaluru roles verified (`9` total on Ashby) | **AI Solutions Engineer** (explicitly fresher/early-career friendly, LLM prompting/tools/evals) | [bolna.ai/careers](https://www.bolna.ai/careers) -> [Ashby](https://jobs.ashbyhq.com/bolna) |

---

### Detailed Verified Role-by-Role Ledger (`16` Specific Positions Inspected Live)

1. **Composio (`composio.dev`)**
   - **Product Ops Intern** — `open_verified` (`HTTP 200`, live Ashby Submit Application form)
     - Job URL: `https://jobs.ashbyhq.com/composio/cceb9883-7967-45a9-8e37-ed72cec3deff`
     - Application URL: `https://jobs.ashbyhq.com/composio/cceb9883-7967-45a9-8e37-ed72cec3deff/application`
     - Location / Arrangement / Type: `Bangalore` · `on-site` (min. 2 months) · `Internship (Full time)`
     - Experience & Skills: Early-career; asks for self-built projects, building automation/outreach agents, OAuth/API sandboxes.
     - James Miller Alignment: **Strong fit** (internship seniority; directly matches `Support Assistant Agent` + API/Python automation).
   - **APM - integrations** — `open_verified`
     - Job URL: `https://jobs.ashbyhq.com/composio/64bda86f-f25f-42f3-9d1a-b6ad3d736ca2` · Apply: `.../application`
     - Location / Arrangement / Type: `Bangalore` · `on-site` · `Full time`
     - Experience & Skills: Associate-level builder who has shipped self-built tools/projects, API integrations, MCP tooling.
     - James Miller Alignment: **Relevant graduate/associate fit** once graduating in 2026.
   - **Member Technical Staff - Applied AI Engineer (US Timing)** — `open_verified`
     - Job URL: `https://jobs.ashbyhq.com/composio/a4046674-59ee-41fd-9045-2a7058a467e1` · Apply: `.../application`
     - Location / Arrangement / Type: `Bangalore` · `on-site (US timings)` · `Full time`
     - Experience & Skills: Requires `2–4 years` applied AI / support-agent engineering experience.
     - James Miller Alignment: **Skill match / seniority gap** (`2–4 years` exceeds James's internship experience).
   - **Member of Technical Staff - Enterprise Platform** — `open_verified`
     - Job URL: `https://jobs.ashbyhq.com/composio/74cf1b48-86e9-4454-8c4e-cb2038ed0049` · Apply: `.../application`
     - Location / Arrangement / Type: `Bangalore` · `on-site` · `Full time`
     - Experience & Skills: Multi-year TypeScript/Go systems platform engineering & multi-tenancy (reach role).

2. **ClearFeed (`clearfeed.ai`)**
   - Status: **`general_application_invited`** (`https://clearfeed.ai/careers`)
   - Verified Copy: *"Become a ClearFeeder — There has never been a more exciting time to join us. Send us your resume and a short note, we'd love to hear from you."*
   - No specific ATS job URLs or open requisitions exist on ClearFeed's domain; kept strictly as `"Open to applications"` (`is_explicitly_hiring = false`) while still included in Discover for founder outreach (`Joydeep Sen Sarma`, `Lalit Indoria`).

3. **TrueFoundry (`truefoundry.com`)**
   - **Backend Interns** — `open_verified` (`HTTP 200`, CareerPuck live modal application form)
     - Job & Application URL: `https://app.careerpuck.com/job-board/truefoundry/job/5126892008`
     - Location / Type: `Bengaluru, India` · `Internship` (`work_arrangement`: not explicitly specified)
     - Experience & Skills: Scalable Python code, REST/gRPC API servers, 1 relational & 1 non-relational DB, ML background; notes preference for IIT graduates.
     - James Miller Alignment: **Strong technical & level fit** (Python + REST APIs + ML/LLM internship), noting the JD's IIT preference does not match James's degree.
   - **Frontend Intern** — `open_verified`
     - Job & Application URL: `https://app.careerpuck.com/job-board/truefoundry/job/5127144008`
     - Location / Type: `Bengaluru, India` · `Internship` (`JavaScript`, `TypeScript`, `React.js`, `Next.js`, `TailwindCSS`) — frontend stack gap relative to James's backend CV.
   - **Developer Relations Engineer** (`5484575008`, requires `3–6 years`) & **Senior Software Engineer - Core Team** (`4807827008`, senior architecture) — both `open_verified` on CareerPuck, above James's experience level.

4. **Maxim AI / Bifrost (`getmaxim.ai`)**
   - **Developer Relations Engineer** — `open_verified` (`HTTP 200`, live embedded Tally application form)
     - Job URL: `https://www.getmaxim.ai/careers/developer-relations-engineer`
     - Application URL: `https://tally.so/embed/jabJeJ`
     - Location / Type: `Bangalore` · `Full time` (`work_arrangement`: not specified)
     - Experience & Skills: Explicitly states `0–3 years` experience in AI/ML development, welcomes **Python**, Go, TypeScript, or NextJS; sample apps, SDKs, technical tutorials.
     - James Miller Alignment: **Strong early-career technical fit** (`0–3 yrs` range + Python + AI eval/grounding alignment).
   - **GTM Intern** (`https://www.getmaxim.ai/careers/gtm-intern`, Tally `WOO4rJ`) — `open_verified` (`Internship`, marketing/SEO focus rather than software engineering).
   - **Member of Technical Staff** (`https://www.getmaxim.ai/careers/member-of-technical-staff`, Tally `nrzlXX`, requires `2–4 years` primary Go) & **Security Engineer** (`https://www.getmaxim.ai/careers/security-engineer`, Tally `zxGod1`, Go/security) — both `open_verified`, above James's stack/experience.

5. **Bolna (`bolna.ai`)**
   - **AI Solutions Engineer** — `open_verified` (`HTTP 200`, live Ashby `Submit Application` form)
     - Job URL: `https://jobs.ashbyhq.com/bolna/131e206f-3fd9-4905-9f4c-c3fdc4c32cc9`
     - Application URL: `https://jobs.ashbyhq.com/bolna/131e206f-3fd9-4905-9f4c-c3fdc4c32cc9/application`
     - Location / Arrangement / Type: `Bengaluru; Delhi` · `on-site` · `Full time`
     - Experience & Skills: Early-career / fresher friendly (*"Freshers who joined 3 months back..."*, *"No heavy coding required"*); LLM system prompting, tool/agent workflows, hallucination testing, basic scripting.
     - James Miller Alignment: **Strong early-career fit** matching his `AI Engineering Intern` (prompt structure + grounding verification) and `Support Assistant Agent`.
   - **Product Engineer, Backend** (`https://jobs.ashbyhq.com/bolna/f7cc2d1d-5fae-494e-9c5f-06404f82f43b`) — `open_verified` (`Bengaluru`, `on-site`, `Python`, `FastAPI`, `PostgreSQL`), asks `2–3 years` (exact stack match with seniority gap).
   - **Product Engineer, Voice AI** (`dae9d4f0...`, `2–3 years`) & **Senior Product Engineer, Backend** (`a95b26d8...`, `3–5 years`) — both `open_verified`, above James's current experience.
