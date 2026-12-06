# WHYME.NOW — Engineering & Product Methodology

> **Tagline:** *Three proofs before the first hello.*

---

## 1. Approach.

Generic AI outreach tools invert the order of truth: they start from a contact list, ask a language model to invent flattery around an unverified signal, and measure volume instead of accuracy. For technical internship and early-career candidates reaching out to Indian startup founders, fabricated flattery or false claims about live metrics or hiring openings are worse than silence.

**WHYME.NOW** starts with an opposing constraint: every founder recommendation and every sentence in an outreach draft must rest on inspectable records. Instead of collapsing fit into an opaque ranking score or letting a prompt invent reasons to write, the system models each recommendation around a **Contact Thesis** driven by a deterministic **Three-Why Engine**:

1. **WHY THEM:** Why is this startup and founder relevant to the candidate's explicitly confirmed industries, technical interests, target stages, and stated career goals?
2. **WHY ME:** Which concrete shipped project, open-source work, or work experience proves the candidate can contribute to this company's technical stack and problem areas?
3. **WHY NOW:** Which publicly sourced, explicitly dated company or founder signal makes reaching out timely on the evaluation reference date?

### Adapting Mapped's Baseline Workflow to Indian Startups

Proofr's brief references **Mapped**, a candidate-side professional networking product for investment-banking candidates. Mapped's real baseline workflow follows a clear progression:

1. Resume upload and profile completion.
2. Discovery of relevant people (bankers and analysts).
3. Ranking people using shared background, experience, activities, and goals.
4. Viewing individual profiles and commonalities.
5. Personalised email drafting.
6. Human review and approval before sending.
7. Sending through a connected mailbox (Gmail or Outlook).
8. Tracking follow-ups, replies, and coffee chats.

WHYME.NOW preserves this complete end-to-end candidate workflow — adapted to **Indian startup founders** rather than banking alumni — while correcting three failure modes that emerge in startup outreach:

- **Signal-decay blindness:** A Series A raise from two years ago is not a timely "Why Now" hook today, and undated release notes should not pretend to be fresh.
- **Skill-tag inflation:** Listing "PyTorch" as a bare keyword should never outrank a shipped PyTorch inference proxy with recorded benchmark scope.
- **Hallucinated claims and fabricated emails:** Drafting emails without sentence-level evidence binding or inventing `first@domain.com` addresses creates reputational and deliverability harm.

Every founder match is therefore exposed as an inspectable **Contact Thesis** (`Candidate + Startup + Founder + Primary Signal + Evidence`), plotted on the **Signal Field**, ranked individually in **Founder Matches**, audited sentence-by-sentence in the **Letter Room**, and logged in the **Relationship Log**.

---

## 2. Data sourcing.

The curated startup and founder corpus lives in `data/indian_startups_seed.json` and is validated before insertion by `backend/app/validation/source_validator.py` using Pydantic models (`StartupSeedRecord`, `FounderSeedRecord`, `SignalSeedRecord`).

### Primary Sources & Field Rules

- **Primary URLs only:** Company websites, official `/about-us` and engineering blogs, GitHub releases, official press releases, and verified ATS job listings (such as Sarvam AI's Ashby job posting). Placeholder domains (`example.com`, `placeholder.com`, `localhost`) are rejected at validation time.
- **Explicit capture & publication dates:** Every startup, founder, and public signal records `captured_at` (when the curator verified the URL). Signals separate `source_published_at` (when the primary source published the event) from `captured_at`.
- **Honest handling of undated records:** When a primary page (for example, a GitHub releases feed or ATS job card without an explicit publication date) does not clearly expose an exact date, `source_published_at` is stored as `null` rather than inferred from `captured_at` or guessed.
- **Strict evidence status separation:** Seed records distinguish `publicly_sourced` from `source_reviewed`, and retain `review_status` (`source_reviewed`, `pending_review`, `flagged`). Candidate data separately tracks `candidate_provided`, `candidate_confirmed`, and `externally_corroborated`.
- **Prevention of fabricated hiring claims:** `SourceValidator` enforces three rules:
  1. `is_explicitly_hiring=True` is rejected if `hiring_source_url` is missing.
  2. `hiring_source_url` cannot duplicate a funding or product-launch URL unless explicitly classified as a hiring source.
  3. At least one role-specific indicator (`listed_hiring_roles` or `hiring_role_records` with role-specific URLs and capture dates) must accompany an active hiring claim. A generic `/careers` link alone (such as SigNoz or Chatwoot) does **not** set `is_explicitly_hiring=True`.

A full record-by-record verification table is documented in [docs/SOURCE_AUDIT.md](docs/SOURCE_AUDIT.md).

---

## 3. Email-finding method.

Cold email scraping and pattern-guessing (`firstname@company.com`) frequently generate high bounce rates and store unverified personal contact guesses. WHYME.NOW takes a conservative provenance-first approach:

1. **No guessed founder emails:** In `FounderSeedRecord`, `email` remains `null` unless `email_publicly_listed=True` AND a verbatim `email_source_url` is provided.
2. **Ownership vs. role mailboxes:** Generic shared addresses (`hello@`, `info@`, `careers@`, `jobs@`, `founders@`, `team@`, `support@`, `contact@`, `hi@`, `press@`) are blocked from receiving `founder_ownership_confirmed=True`.
3. **Deliverability tracking without false certainty:** `email_deliverability_checked` models four states (`none`, `mx_valid`, `smtp_inconclusive`, `invalid`). Even an MX check only validates domain DNS routing — never founder mailbox ownership.
4. **Honest fallback routes:** When no verified public founder email exists (as is currently true across all 15 founders in our primary seed corpus), WHYME.NOW surfaces `NO_FOUNDER_EMAIL_ON_RECORD` in the UI, avoids penalizing the startup's research rank, and displays verified alternative public channels (`linkedin_url`, `x_url`, `github_url`, or company `careers_url` / listed ATS URL).
5. **Candidate-only SMTP safety:** Outbound SMTP delivery to founders is **disabled by design** in this system. Real SMTP transport (`SMTPEmailTransport`) is restricted strictly to sending a test preview to the candidate's own `test_email`, which must first pass a SHA-256 HMAC one-time verification code challenge (15-minute expiry, one-time consumption, 5-attempt cap, 3 requests per 15-minute window, blocking any curated founder address). Crucially, SMTP acceptance returns `accepted_by_smtp` — never "delivered" — because relay acceptance does not guarantee inbox placement. Copy/export workflows (`export_text`) remain available independently of SMTP configuration.

---

## 4. Matching and personalisation.

Every `(CandidateProfile, Startup, Founder)` triple is scored deterministically by `backend/app/services/three_why_engine.py` relative to a configurable `FIXED_REFERENCE_DATE` (default `2026-12-05`) so rankings are reproducible across runs and tests.

### Component Scores (0–100)

1. **WHY THEM (`S_them`):**
   $$S_{\text{them}} = 55 \cdot \text{interest\_domain\_overlap} + 30 \cdot \text{goal\_problem\_overlap} + 15 \cdot \text{stage\_match}$$
   Interest/domain tokens use candidate-confirmed `target_industries`, `technical_interests`, and `stated_interests` (with a domain synonym map in `TOKEN_SYNONYMS`) matched against startup sector, one-liner, problem tags, stack tags, and founder background tags. Only candidate-confirmed `stated_goals` participate in `goal_problem_overlap`. Missing stage preferences receive a neutral `0.5`.

2. **WHY ME (`S_me`):**
   Each `CandidateProof` unit is scored individually against the startup's `tech_stack_tags` and problem context:
   $$\text{ProofScore} = 100 \cdot \text{relevance} \cdot w_{\text{type}} \cdot w_{\text{evidence}}$$
   where:
   - $\text{relevance} = \min(1.0,\; 0.70 \cdot \text{tech\_overlap} + 0.30 \cdot \text{prob\_overlap} + 0.10 \cdot \mathbb{I}[\text{impact\_note}])$
   - $w_{\text{type}}$: `experience = 1.00`, `project = 0.90`, `oss = 0.90`, `education = 0.45`, `skill = 0.20` (ensuring bare skill tags never outweigh shipped work)
   - $w_{\text{evidence}}$: `externally_corroborated = 1.00`, `candidate_confirmed = 0.85`, `candidate_provided = 0.70`

   Proof aggregation avoids artificially penalizing focused candidates who have one strong proof:
   - $\ge 2$ matching proofs: $S_{\text{me}} = 0.65 \cdot \text{top}_1 + 0.35 \cdot \text{top}_2$
   - $1$ matching proof: $S_{\text{me}} = 1.00 \cdot \text{top}_1$ (normalized)
   - $0$ matching proofs: $S_{\text{me}} = 0.0$

3. **WHY NOW (`S_now`):**
   Only non-flagged signals with a valid `source_published_at <= reference_date` are eligible. Undated and future-dated signals are excluded and emit explicit warnings (`UNDATED_SIGNAL_EXCLUDED`, `FUTURE_SIGNAL_DATE_EXCLUDED`). Eligible signals decay exponentially with type-specific half-lives (`hiring = 30d`, `product_launch / engineering_blog / oss_release / founder_post = 45d`, `funding / partnership = 60d`):
   $$\text{SignalScore} = 100 \cdot 2^{-\text{age\_days} / \text{half\_life}} \cdot m_{\text{confidence}} \cdot m_{\text{review}}$$
   where `confidence` (`high=1.00`, `medium=0.78`, `low=0.50`) and `review_status` (`source_reviewed=1.00`, `pending_review=0.80`) scale quality. Signals older than `90` days or scoring `< 25.0` emit `STALE_SIGNAL_WARNING`.

### Signal Field & Overall Rank Aggregation

- **Signal Field X-axis (`Signal Freshness`):** $S_{\text{now}}$
- **Signal Field Y-axis (`Contribution Potential`):** $0.35 \cdot S_{\text{them}} + 0.65 \cdot S_{\text{me}}$
- **Overall Founder Rank (`OverallRank`):**
  $$\text{OverallRank} = \max\left(0,\; 0.30 \cdot S_{\text{them}} + 0.45 \cdot S_{\text{me}} + 0.25 \cdot S_{\text{now}} - \text{Penalties}\right)$$
  Penalties follow strict single-penalty anti-duplication:
  - Signal condition (at most one): `-8.0` if `NO_DATED_WHY_NOW_SIGNAL`, else `-4.0` if `STALE_SIGNAL_WARNING`.
  - Review condition: `-3.0` if startup or founder is `pending_review` **and** the primary signal did not already take the `0.80` review multiplier.
  - Missing founder email incurs **zero** research rank penalty (`0.0`).

### Readiness States, Draft Generation & Evidence Binding

Research readiness (`thesis_supported`, `signal_stale_warning`, `incomplete_evidence`, `discoverable`) stays cleanly separated from email sending readiness (`ready_for_candidate_test_send`, `draft_only`, `needs_review`).

In `letter_generator.py` and `claim_auditor.py`:
- Initial drafts compose natural, template-grounded prose from the top verified signal, confirmed candidate interests/company context, top matched concrete proof, and an honest closing (mentioning a listed role only when `is_explicitly_hiring=True` and a listed role exists; otherwise explicitly avoiding hiring assumptions).
- Every non-salutation factual sentence receives a `ClaimBinding` (`[E1]..[En]`) pointing to `(evidence_table, evidence_id, bound_snapshot)`.
- Editing a bound sentence marks it `INVALIDATED_BY_EDIT` until rebound or re-audited.
- The Claim Auditor parses numbers/metrics (`_extract_numbers`), technical keywords (`KNOWN_TECH_KEYWORDS`), contextual qualifiers (`CONTEXTUAL_QUALIFIERS` such as `production`, `p99`, `gpu cluster`, `live traffic`, `benchmark`), hiring assertions (`HIRING_ASSERTION_PATTERNS`), and cross-company names (`WRONG_COMPANY_MENTION`), flagging unsupported additions even when numerical values remain unchanged.
- Explicit human sign-off (`human_reviewed=True`) is refused while any sentence is unbound or flagged, and resets automatically if any claim is edited.

---

## 5. Tools and AI used.

WHYME.NOW intentionally avoids opaque LLM generation in the runtime ranking and drafting paths so every score, warning, and outreach sentence is deterministic, reproducible, and auditable without external API keys.

- **Runtime backend logic:** Deterministic Python heuristics — regex + keyword/synonym matching (`three_why_engine.py`, `cv_extractor.py`), PyMuPDF (`fitz`) page-level PDF parsing, Pydantic v2 provenance validation (`source_validator.py`), sentence-level Claim Auditor (`claim_auditor.py`), and bounded template composition (`letter_generator.py`). No runtime LLM API calls are made during matching, drafting, or auditing.
- **Development tooling:** Built using FastAPI, SQLAlchemy 2, Alembic, React 18, TypeScript, Vite, Tailwind CSS, Vitest/React Testing Library, Pytest, ReportLab (for PDF test fixtures), and Playwright + headless Microsoft Edge for live end-to-end visual verification. AI coding assistance (Antigravity) was used to scaffold implementation milestones, write tests, and verify documentation against the implemented source files.

---

## 6. Tech stack and architecture.

- **Backend (`backend/`):** Python 3.12, FastAPI, Pydantic v2 / pydantic-settings, SQLAlchemy 2 ORM, Alembic migrations (`0001`–`0004`), PyMuPDF (`fitz`) for bounded CV parsing (`<= 5 MB`, magic-byte PDF verification, `<= 10` pages, server-side UUID storage outside static routes), SQLite locally (`backend/whyme.db`) with `psycopg[binary]` ready for PostgreSQL.
- **Frontend (`frontend/`):** React 18, TypeScript (`tsc --noEmit` strict mode), Vite 6 (with `/api` dev proxy), React Router v6, Tailwind CSS 3 with custom editorial color & font tokens (`Newsreader`, `IBM Plex Sans`, `IBM Plex Mono`), Lucide icons, Vitest + Testing Library (`jsdom`).

```
+-------------------------------------------------------------------+
|  Browser UI (React 18 + TypeScript + Tailwind Editorial Theme)    |
|  Identity Lab | Signal Field (SVG) | Founder Matches | Dossiers | |
|  Letter Room (Claim Auditor + Ledger) | Relationship Log          |
+---------------------------------+---------------------------------+
                                  | JSON over HTTP (/api/*)
+---------------------------------v---------------------------------+
|  FastAPI Application (backend/app/main.py)                        |
|  CORS Allowlist + Optional SYNTHETIC_DEMO_ONLY Security Gate      |
+-----------------+----------------------------------+--------------+
                  |                                  |
+-----------------v----------------+  +--------------v--------------+
|  Identity Lab & PDF Pipeline     |  |  Three-Why Intelligence API |
|  - Magic-byte PDF upload (5 MB)  |  |  - Deterministic Scoring    |
|  - PyMuPDF page provenance       |  |  - Contact Thesis Builder   |
|  - Explicit confirm/corroborate  |  |  - Natural Letter Composer  |
|  - SHA-256 HMAC OTP verify       |  |  - Sentence Claim Auditor   |
+-----------------+----------------+  |  - Candidate-Only SMTP/Exp  |
                  |                   +--------------+--------------+
                  +-----------------+----------------+
                                    | SQLAlchemy 2 + Alembic
                  +-----------------v----------------+
                  |  Relational DB (SQLite / PgSQL)  |
                  |  startups, founders, signals,    |
                  |  candidates, proofs, theses,     |
                  |  letters, relationship_events    |
                  +----------------------------------+
```

---

## 7. Costs.

Because runtime matching, drafting, and auditing execute deterministically on local CPU without paid LLM inference or commercial contact-enrichment APIs, runtime marginal API cost is currently zero. Actual operating costs split cleanly into three distinct buckets:

| Cost Category | Current Prototype Driver | Production Scale Assumptions & Drivers |
| --- | --- | --- |
| **Software & External APIs** | `$0` runtime dependency in the current deterministic engine (no LLM or paid enrichment SaaS). | Optional future additions — hosted LLM rewriting (gated behind the existing Claim Auditor), commercial email-verification APIs, or managed transactional SMTP relay (SES/Postmark) — would scale per candidate draft, verification lookup, or monthly email volume. |
| **Compute & Database Hosting** | Local SQLite + FastAPI + static Vite bundle. | A public hosted deployment requires one small stateless API container, static asset CDN/hosting, and a managed PostgreSQL instance plus private encrypted object storage (if authenticated CV uploads are enabled). |
| **Human Research & Curation Time** | Primary bottleneck today: verifying company URLs, checking publication dates, reading ATS job boards, and auditing founder bios (`~15–20` minutes per startup in the curated 10-startup corpus). | Maintaining fresh `Why Now` signals across even `250+` active Indian startups requires recurring weekly curation hours (checking blogs, GitHub releases, and ATS feeds) or semi-automated ingestion pipelines paired with mandatory human `review_status` sign-off before signals promote to `source_reviewed`. |

*Note: Specific third-party monthly infrastructure bills or enrichment vendor prices are deliberately omitted here because no paid cloud accounts or enrichment vendors were benchmarked in this build.*

---

## 8. Limitations and trade-offs.

1. **No authentication yet (mitigated via `SYNTHETIC_DEMO_ONLY`):** Full local mode stores PDF CVs and candidate records without user accounts. Any public unauthenticated deployment must set `SYNTHETIC_DEMO_ONLY=true` to disable personal CV upload, hide non-synthetic profiles, block destructive delete/reset routes, and disable outbound SMTP.
2. **Corpus size and coverage (`10` startups, `15` founders, `16` signals):** Curated manually for depth and primary-source accuracy rather than breadth. Trade-off: zero unverified entries, but limited sector breadth compared to automated scrapers.
3. **Zero public personal founder emails in the current seed set:** Across all 15 curated founders, primary pages did not expose verified personal founder inboxes, so all 15 founder email fields remain `null` and outreach routes emphasize listed LinkedIn/X/GitHub profiles or listed ATS career links.
4. **Heuristic CV extraction & keyword synonym matching:** `cv_extractor.py` parses text-selectable PDFs only (rejecting image-only scans without fabricating OCR output). Synonym matching (`TOKEN_SYNONYMS`) is deterministic and transparent, at the cost of missing novel synonyms not listed in the dictionary.
5. **Claim Auditor catches structural drift, not semantic falsehood:** If a candidate enters inaccurate metrics in their own self-reported proof, `ClaimBinding` confirms traceability to that stored proof — not external truth — until linked evidence is manually inspected (`externally_corroborated`).
6. **Live browser QA environment:** Chrome DevTools MCP could not attach on the verification host because Chrome was unavailable locally; end-to-end headless verification ran on Microsoft Edge via Playwright instead.

---

## 9. Beyond the product.

If extended beyond an internship submission into a production system, the immediate roadmap preserves the evidence-first architecture while removing manual bottlenecks:

1. **Authentication & encrypted object storage:** Add candidate authentication (OAuth/session tokens), row-level ownership scoping across all candidate/thesis/letter routes, and encrypted private S3/GCS storage with short-lived server-side scanning for uploaded CVs.
2. **Primary-source feed monitors with `pending_review` quarantine:** Poll RSS feeds, GitHub Releases APIs, and ATS boards (Ashby, Greenhouse, Lever) on a schedule, ingesting new signals strictly as `pending_review` (`review_multiplier=0.80`) until a human curator confirms the URL and publication date.
3. **Constrained LLM drafting + Claim Auditor guardrails:** Allow an LLM to vary phrasing only when every output sentence passes `audit_letter_in_memory()` with zero `MODIFIED_METRIC_OR_NUMBER`, `UNSUPPORTED_TECH_SKILL`, `UNSUPPORTED_CONTEXT_QUALIFIER`, or `UNVERIFIED_HIRING_CLAIM` violations.
4. **Candidate-authorized OAuth mailbox integration:** Once founder emails are verified via explicit public attribution or opt-in founder profiles, support Gmail/Outlook OAuth draft creation (human-in-the-loop send in the candidate's own client) rather than unauthenticated bulk SMTP.
5. **External proof verification workflows:** Fetch GitHub commit/repository metadata and live demo headers asynchronously so `externally_corroborated` status reflects verifiable repo ownership rather than manual self-inspection alone.
