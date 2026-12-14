# SP360 — Integrated ERP + CRM + Project Controls

Read this before changing anything in this repository.

## What it is
- Browser app on GitHub Pages: `index.html` (markup + CSP), `js/sp360-core.js` (shared rules), `app.js` (~20k lines, all screens), `supabase.min.js` (pinned client), `sw.js` (PWA), `vendor/` (Chart.js, ExcelJS, jsPDF — same bytes as npm, SRI-checked).
- Database: Supabase/PostgreSQL project `sqizirpsatofcoqshwer` — the only source of truth. Authorization lives in RLS and RPCs, not in hidden buttons.
- `index.ts` = Edge Function `ai-health-analyst` (Deno). Groq and Anthropic providers.
- `daftar/` = a separate mobile app that now lives on Cloudflare. Do not change it from ERP work.

## Hard rules
1. Never touch the production database, deploy, or merge to `main` without Ibrahim's explicit yes. Work on `v5/dev` (or a branch from it).
2. Complete files only; fix root causes; never claim done before a test shows it.
3. No inline `<script>` or `on*=` attributes — CSP is `script-src 'self'`. Use `data-h-*` delegation.
4. EVM: use `SP360.evm.*` only. An index that cannot be calculated is `null` → shown as **N/A**, never `1.00`.
   - CPI = EV/AC needs AC > 0. SPI = EV/PV needs PV > 0 **and** an approved current baseline (`project_baselines.is_current`).
   - Portfolio indices are weighted (ΣEV/ΣAC, ΣEV/ΣPV) over the projects that qualify; never average stored ratios.
   - Screens compute indices from EV/AC/PV; the stored `projects.cpi/spi` columns are legacy and not trusted for display.
5. Queries: use `SP360.q.run/all`. A failed query is **Unavailable** with a visible warning — never an empty list that looks like zero.
6. Large tables: PostgREST returns at most 1,000 rows per request. Use `SP360.q.fetchAll` (paged) for registers that can grow.
7. Writes that must not double-apply (award, convert, approve, post) use a conditional update (`.neq('status','won')`) or an atomic RPC, and check `error` and affected rows before reporting success.
8. Version: one string, `SP360.version` in `js/sp360-core.js`; `index.html` script `?v=` must match (a test enforces it).
9. Service worker: delete only caches with your own prefix (`sp360-shell-`); never answer requests under another app's folder.
10. Libraries load on demand via `SP360.libs.wrap([...functionNames],['excel'|'pdf'|'chart'])`. New export functions must be added there.

## Tests (run before every commit)
```
cd tests && npm install
node --test unit/*.test.mjs                 # EVM rules, query results, regression guards
node e2e/run.mjs .. --assert                # app in Chromium, Supabase mocked, KPIs checked against hand-computed values
node e2e/run.mjs .. --assert --fail crm_opportunities,invoices,project_baselines
node e2e/checks.mjs ..                      # award safety, service-worker isolation
```
Locally without a Playwright browser: `CHROME_PATH=/path/to/chrome` (or `@sparticuz/chromium`).
CI (`.github/workflows/ci.yml`) runs the same on every push.

## Release / rollback
- Tag `baseline-v4.3.2` = last production state before v5. Rollback = redeploy that tag's files.
- Database changes ship as numbered files in `db/migrations/` with a matching rollback file; none run without approval.

## Open decisions (ask Ibrahim, do not guess)
- BD `opportunities` vs CRM `crm_opportunities`: which one is the master record.
- Portfolio scope per screen (active only vs all projects incl. completed).
- Whether to remove `daftar/` from this repo now that it runs on Cloudflare.
