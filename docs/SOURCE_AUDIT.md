# WHYME.NOW — Source Audit Report

**Audit Date:** `2026-12-06` (Scoring Reference Date: `2026-12-05`)  
**Dataset Audited:** [data/indian_startups_seed.json](file:///d:/MY%20PROJECTSZ/Whyme.now/data/indian_startups_seed.json) (`schema_version: 1.0.0`)  
**Scope:** `10` startups · `15` founders · `16` public signals · `0` synthetic startups

---

## Summary Findings

- **Primary URL verification:** Every startup and founder record carries primary HTTP(S) source URLs (`website_url`, founder bio `source_url`, and signal `source_url`) with explicit `captured_at` dates (`2026-12-05` or `2026-12-06`). Zero placeholder domains exist.
- **Strict hiring discipline (`1` explicit, `9` non-explicit):**
  - Only **Sarvam AI** is marked `is_explicitly_hiring=true`, backed by a concrete role-specific Ashby posting (`Backend Engineer - API Team (Bengaluru)`, URL `https://jobs.ashbyhq.com/sarvam/f46a00ea-a25b-478d-92b9-7a2deb129f5b`, captured `2026-12-06`).
  - **SigNoz**, **Chatwoot**, and **Decentro** list general `careers_url` pages without role-specific structured hiring evidence in the seed set and therefore remain `is_explicitly_hiring=false` (`hiring_source_url=null`, `listed_hiring_roles=[]`).
- **Undated signals kept honest (`4` of `16`):** Sarvam AI's Ashby role card, Hoppscotch's v2026.11.x/v2026.8.0 GitHub release summary, Chatwoot's v4.18–v4.20 release summary, and Pixxel's GigaPixxel facility note all carry `source_published_at: null`. None are fabricated; all `4` are strictly excluded from `Why Now` scoring and emit `UNDATED_SIGNAL_EXCLUDED`.
- **Pending/uncertain records kept marked:** Pixxel's `GigaPixxel Hyperspectral Satellite Manufacturing Facility Plan` signal is explicitly flagged `confidence: "medium"`, `review_status: "pending_review"`, and `source_published_at: null` because the exact announcement day was unconfirmed in the summary. Hoppscotch's release summary carries `confidence: "medium"`.
- **Founder email provenance (`0` of `15` listed):** No founder in the curated seed exposed a directly attributed, verifiable public founder email address on the audited primary pages. All `15` founders therefore keep `email: null`, `email_publicly_listed: false`, `email_deliverability_checked: "none"`, `founder_ownership_confirmed: false`, and use public social/GitHub/careers channels honestly.

---

## Startup & Hiring Evidence Audit Table

| Startup | Sector · Stage · City | Website Verified | Hiring Claim | Hiring Role / Careers Note | Signals (Dated / Undated) | Status |
| --- | --- | --- | --- | --- | --- | --- |
| **Sarvam AI** | AI Infrastructure & Speech · Series B · Bengaluru | `https://www.sarvam.ai` (`2026-12-06`) | **Explicit (`true`)** | `Backend Engineer - API Team` (Bengaluru) via Ashby (`2026-12-06`) | `2` dated (`2026-11-07`, `2026-06-15`), `1` undated (hiring role) | `source_reviewed` |
| **SigNoz** | Developer Tools & Observability · Series A · Bengaluru / Remote | `https://signoz.io` (`2026-12-05`) | `false` | `workatastartup.com/companies/signoz` listed as `careers_url` only; no role claim inferred | `2` dated (`2026-11-18`, `2026-11-04`), `0` undated | `source_reviewed` |
| **Smallest AI** | Voice AI & Speech Models · Series A · Bengaluru | `https://smallest.ai` (`2026-12-05`) | `false` | `careers_url=null` | `1` dated (`2026-07-31`, stale >90d vs `2026-12-05`), `0` undated | `source_reviewed` |
| **Neysa** | AI Cloud & GPU Infrastructure · Growth · Mumbai | `https://neysa.ai` (`2026-12-05`) | `false` | `careers_url=null` | `1` dated (`2026-02-16`, stale >90d), `0` undated | `source_reviewed` |
| **Hoppscotch** | Developer Tools & APIs · Seed · Kochi / Remote | `https://hoppscotch.com` (`2026-12-05`) | `false` | `careers_url=null` | `0` dated, `1` undated (`source_published_at: null`, medium conf) | `source_reviewed` |
| **Chatwoot** | Developer Tools & SaaS · Seed · Bengaluru / Remote | `https://www.chatwoot.com` (`2026-12-05`) | `false` | `chatwoot.com/careers` listed only; not inferred as active hiring | `0` dated, `1` undated (`source_published_at: null`) | `source_reviewed` |
| **Decentro** | Fintech & Banking Infra · Series B · Bengaluru | `https://decentro.tech` (`2026-12-05`) | `false` | `decentro.tech` listed as `careers_url`; no role-specific listing | `2` dated (`2026-09-03` 93d stale, `2025-12-29` stale), `0` undated | `source_reviewed` |
| **Exponent Energy** | ClimateTech & EV Infra · Series B · Bengaluru | `https://exponent.energy` (`2026-12-05`) | `false` | `careers_url=null` | `1` dated (`2026-06-11`, stale >90d), `0` undated | `source_reviewed` |
| **Agnikul Cosmos** | SpaceTech & Aerospace · Growth · Chennai | `https://agnikul.in` (`2026-12-05`) | `false` | `careers_url=null` | `2` dated (`2026-09-08`, `2026-05-19`), `0` undated | `source_reviewed` |
| **Pixxel** | SpaceTech & Geospatial AI · Growth · Bengaluru | `https://www.pixxel.space` (`2026-12-05`) | `false` | `careers_url=null` | `1` dated (`2025-01-14`, stale), `1` undated (`pending_review`, medium conf) | `source_reviewed` (startup) / `pending_review` (2nd signal) |

---

## Founder Identity, Source & Email Provenance Audit (`15` Founders)

| Founder | Startup & Role | Bio Source URL | Captured | Public Channels Recorded | Email / Ownership Status |
| --- | --- | --- | --- | --- | --- |
| **Dr. Vivek Raghavan** | Sarvam AI · Co-Founder | `https://www.sarvam.ai/about-us` | `2026-12-06` | Company bio & Ashby careers | `null` (`email_publicly_listed=false`, `none`) |
| **Dr. Pratyush Kumar** | Sarvam AI · Co-Founder | `https://www.sarvam.ai/about-us` | `2026-12-06` | Company bio & Ashby careers | `null` (`email_publicly_listed=false`, `none`) |
| **Pranay Prateek** | SigNoz · Co-Founder & CEO | `https://signoz.io` | `2026-12-05` | X, GitHub | `null` (`email_publicly_listed=false`, `none`) |
| **Ankit Nayan** | SigNoz · Co-Founder & CTO | `https://signoz.io` | `2026-12-05` | GitHub | `null` (`email_publicly_listed=false`, `none`) |
| **Sudarshan Kamath** | Smallest AI · Co-Founder & CEO | `https://smallest.ai` | `2026-12-05` | LinkedIn, X, GitHub | `null` (`email_publicly_listed=false`, `none`) |
| **Sharad Sanghi** | Neysa · Co-Founder & CEO | `https://neysa.ai` | `2026-12-05` | Company site | `null` (`email_publicly_listed=false`, `none`) |
| **Anindya Das** | Neysa · Co-Founder & CTO | `https://neysa.ai` | `2026-12-05` | Company site | `null` (`email_publicly_listed=false`, `none`) |
| **Liyas Thomas** | Hoppscotch · Founder & CEO | `https://github.com/liyasthomas` | `2026-12-05` | LinkedIn, X, GitHub | `null` (`email_publicly_listed=false`, `none`) |
| **Pranav Raj S** | Chatwoot · Co-Founder & CEO | `https://github.com/chatwoot/chatwoot` | `2026-12-05` | LinkedIn, X, GitHub | `null` (`email_publicly_listed=false`, `none`) |
| **Sojan Jose** | Chatwoot · Co-Founder & CTO | `https://github.com/chatwoot/chatwoot` | `2026-12-05` | GitHub org | `null` (`email_publicly_listed=false`, `none`) |
| **Rohit Taneja** | Decentro · Co-Founder & CEO | `https://decentro.tech` | `2026-12-05` | Company site | `null` (`email_publicly_listed=false`, `none`) |
| **Pratik Daudkhane** | Decentro · Co-Founder | `https://decentro.tech` | `2026-12-05` | Company site | `null` (`email_publicly_listed=false`, `none`) |
| **Arun Vinayak** | Exponent Energy · Co-Founder & CEO | `https://exponent.energy` | `2026-12-05` | Company site | `null` (`email_publicly_listed=false`, `none`) |
| **Srinath Ravichandran** | Agnikul Cosmos · Co-Founder & CEO | `https://agnikul.in` | `2026-12-05` | Company site | `null` (`email_publicly_listed=false`, `none`) |
| **Awais Ahmed** | Pixxel · Co-Founder & CEO | `https://www.pixxel.space` | `2026-12-05` | Company site | `null` (`email_publicly_listed=false`, `none`) |
