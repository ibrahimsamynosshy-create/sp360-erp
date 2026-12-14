# SP360 v5.0 — Phase 1 report (2026-12-14)

Branch `v5/dev` · baseline tag `baseline-v4.3.2` (commit `f335afa`, identical to the uploaded `sp360-erp-main.zip`).
Production database, deployment and `main` were **not** touched.

## 1. Skills & tools execution matrix

| Capability | Status | How it was used | Alternative / note |
|---|---|---|---|
| Git + GitHub (read) | Used | Cloned repo, compared with the zip (identical), merged `security/hardening-p1` into `v5/dev`, tagged baseline | Push not done yet |
| Node 22 (`node --check`, `node:test`) | Used | Syntax checks, 22 unit/regression tests | — |
| acorn (JS parser) | Used | Mapped which of 515 top-level functions use ExcelJS / jsPDF / Chart.js | — |
| Headless Chromium 158 + playwright-core 1.66 | Used | App loaded in a real browser, login → dashboard, KPI checks, service-worker tests, timings | Playwright's own browser download is blocked here; `@sparticuz/chromium` (npm) used instead. CI uses Playwright's browser |
| Chrome DevTools Protocol network throttling | Used | Before/after at 10 Mbit/s·40 ms and 4 Mbit/s·80 ms | — |
| PostgreSQL 16 (local) | Used | Tested the read-only schema snapshot script | Not the production schema |
| Supabase connector | **Not usable** | Connected account only holds project `ephpakjlcckaslwbshtr` (inactive), not `sqizirpsatofcoqshwer` | See decision D1 |
| Lighthouse | Not run | Not installed; CDP timings used | Add in Phase 3 |
| Deno | Not available | Edge Function not re-tested in Phase 1 (unchanged apart from the merged security fixes) | Phase 4 |
| Android / real mobile | Not available | — | Phase 5 (device test needed) |
| jsDelivr CDN | Blocked here | Libraries vendored from npm (byte-identical, same SRI) | — |

## 2. Confirmed issues — status

| # | Issue | Status | Change |
|---|---|---|---|
| 1 | `app.js` 20k lines | **Started** | `js/sp360-core.js` holds the shared rules (EVM, query results, library loading). Further modules: Phase 2 |
| 2 | `awardOpp()` ignores DB error | **Fixed** | Conditional update `status ≠ won`, error and affected rows checked; second award changes nothing |
| 3 | Failed queries look like zero | **Fixed** (dashboard, weekly report, projects page) | `SP360.q`; KPIs show *Unavailable* + warning banner with Retry |
| 4 | CPI = 1.00 when AC = 0 | **Fixed** (dashboard, projects, CEO report/PDF, budget-vs-actual, scorecard, BI export, weekly report/email, RAG) | `SP360.evm.cpi` → null → *N/A*; portfolio CPI uses only projects with actual cost |
| 5 | PV = BAC used as "no baseline" | **Fixed** | SPI counts a project only with `project_baselines.is_current = true` |
| 6 | Unpaginated queries | **Measured, helper added** | 240 select chains without a row limit (projects 46, invoices 21, employees 19 …). `SP360.q.fetchAll` pages past 1,000 rows (tested). Applying it: Phase 2 |
| 7 | BD vs CRM opportunities | **Needs decision** | Two tables (`opportunities`, `crm_opportunities`) — see D2 |
| 8 | Version 4.3.2 vs 4.3.1 | **Fixed** | One version string (`SP360.version`), test enforces `index.html` matches |
| 9 | Service workers delete each other's caches | **Fixed** | Both delete only their own prefix; ERP worker ignores `daftar/` |
| 10 | Daftar isolation | **Partly fixed** | Separate worker scope and caches proven by test; storage keys already separate. Full isolation = remove `daftar/` from this repo (D3) |
| 11 | Library loading | **Fixed** | Chart.js/ExcelJS/jsPDF served from `/vendor`, loaded on demand; CSP now `script-src 'self'` |
| 12 | Migrations not in git | **Blocked on access** | `db/00_schema_snapshot_READONLY.sql` captures the full schema (tables, keys, RLS, functions, grants, buckets). Tested on local PostgreSQL |
| + | `security/hardening-p1` (24 Nov) unmerged | **Merged into v5/dev** | CSV formula-injection guard, PKCE, tighter CSP, Edge Function CORS + constant-time secret compare |
| + | Hard-coded old URL in emails | **Fixed** | Uses the page's own address |

## 3. Tests — PASS / FAIL / NOT TESTED

Evidence files are in `docs/evidence/`.

| Test | v4.3.2 | v5 dev | Evidence |
|---|---|---|---|
| 22 unit + regression tests (EVM formulas vs hand-computed values, query results, paging, version, CSP, SRI, SW, award code) | — | **PASS** 22/22 | `unit_tests.tap` |
| Dashboard Portfolio CPI on fixture portfolio (expected 0.86 = 550k/640k) | **FAIL** (1.02) | **PASS** (0.86) | `smoke_v5.json` |
| Dashboard Portfolio SPI (expected 0.84 = 650k/770k) | **FAIL** (0.88) | **PASS** (0.84) | `smoke_v5.json` |
| Failed invoices/CRM/baselines shown as Unavailable, not 0 | **FAIL** (Gross Profit "KWD 0", no warning) | **PASS** | `smoke_v4.3.2_failed_sources.json`, `smoke_v5_failed_sources.json` |
| Award: DB error reported | **FAIL** | **PASS** | `checks_*.json` |
| Award: second award changes nothing | **FAIL** | **PASS** | `checks_*.json` |
| ERP worker keeps Daftar's and other caches | **FAIL** | **PASS** | `checks_*.json` |
| No browser errors on login → dashboard (6 charts render) | PASS | **PASS** | `smoke_v5.json` |
| Dashboard figures still show if Chart.js cannot load | — | **PASS** | `checks_v5.json` |
| Projects, CEO, Scorecard, Weekly report, Ratios pages open without errors | PASS | **PASS** | `checks_*.json` |
| RLS / role tests against the real database | NOT TESTED | NOT TESTED | needs D1 |
| PDF / Excel export content | NOT TESTED | NOT TESTED | Phase 3 |
| Arabic RTL, mobile, PWA install/update on a device | NOT TESTED | NOT TESTED | Phase 5 |
| Edge Function (Deno) | NOT TESTED | NOT TESTED | Phase 4 |

## 4. Performance — before / after (median of 5 runs, gzip on, Supabase mocked)

| Measure | Link | v4.3.2 | v5 dev | Change |
|---|---|---|---|---|
| Page open → login screen ready | 10 Mbit/s · 40 ms | 1,105 ms | 513 ms | **−54%** |
| Page open → login screen ready | 4 Mbit/s · 80 ms | 2,255 ms | 1,048 ms | **−54%** |
| Login screen + dashboard after sign-in | 4 Mbit/s · 80 ms | 2,391 ms | 1,258 ms | **−47%** |
| Dashboard render after sign-in | 4 Mbit/s · 80 ms | 136 ms | 210 ms | +74 ms (Chart.js now loads after sign-in on slow links) |
| Data transferred (incl. Chart.js) | — | 789,541 B | 410,157 B | **−48%** |

Method: same machine, same mock data, library files served from the same local server for both versions (the real jsDelivr CDN is blocked here, so production CDN timing may differ). Lab numbers, not field data.

## 5. Change log (file → function)
- `js/sp360-core.js` (new): `SP360.version`, `SP360.evm` (cpi, spi, cv, sv, eac, etc, vac, tcpi, portfolio, fmt), `SP360.q` (run, all, val, fetchAll), `SP360.libs` (ensure, wrap).
- `app.js`: `awardOpp`, `loadDashboard`, `loadProjects`, `previewEV`, `saveProgress`, `loadCEO`, `exportCEOPDF`, `loadBudgetVsActual`, `loadScorecard`, `biPortfolioKPIs`, `loadWeeklyReport`, `sendEmailNotification`/`_coreSendEmailNotification`, `applyVersionLabels`, `openAboutModal`; new helpers `ragScore`, `projEAC`, `loadCurrentBaselines`, `portfolioIdx`; `cpiColor` shows grey for N/A; on-demand wrappers at the end of the file.
- `index.html`: 4 blocking CDN scripts removed; `js/sp360-core.js` added; one version; CSP `script-src 'self'`, no CDN in `connect-src`.
- `sw.js` v1.1.0, `daftar/sw.js`: own-prefix cache cleanup; ERP worker skips `daftar/`.
- `vendor/`: Chart.js 4.4.0, ExcelJS 4.4.0, jsPDF 2.5.1, jsPDF-AutoTable 3.8.2 + licences.
- `tests/`, `.github/workflows/ci.yml`, `CLAUDE.md`, `db/00_schema_snapshot_READONLY.sql`, `security/` (from the merged branch).

## 6. Deployment and rollback
- Nothing is deployed. To try v5 dev: open the branch's files on any static host (or a second GitHub Pages site) pointed at the same Supabase — it changes no data on its own.
- Database-compatible: Phase 1 needs **no** migration. It reads `project_baselines.is_current`, which already exists.
- Rollback: redeploy tag `baseline-v4.3.2` (identical to the uploaded zip); users reload once. Note that the old worker (v2) deletes every cache that is not its own, so a rollback also brings back issue 9 for Daftar on this origin.

## 7. Decisions needed
- **D1 Database access:** run `db/00_schema_snapshot_READONLY.sql` in the Supabase SQL Editor and send the result, or connect the Supabase account that owns `sqizirpsatofcoqshwer`. Needed for issue 12, RLS/role tests and all database work.
- **D2 Opportunity master:** BD `opportunities` or CRM `crm_opportunities`.
- **D3 Daftar:** remove `daftar/` from this repo (it runs on Cloudflare).
- **D4 Portfolio scope:** dashboard/CEO use active projects; Projects page and CEO PDF include completed projects. One rule or keep both, labelled.

## 8. Next phases
2. Database baseline + RLS/role test suite + pagination of large registers + BD/CRM reconciliation (after D1, D2).
3. Modularization of `app.js` by domain, export tests (PDF/Excel), Lighthouse.
4. AI Health Analyst: Deno tests, idempotency/locks, injection tests, cost report.
5. UI/UX, RTL, mobile and PWA device tests; user guide; production-readiness report.
