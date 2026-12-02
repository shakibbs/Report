# CiV Report Generator — Prototype

One fictional company record, printed as four reports: Defendant Snapshot, Case Assessment, Signal Card, PE Diligence Memo.
All companies, firms and domains are invented. Not legal advice.

## Run
Open `index.html` in Chrome or Edge. Pick a company and a report, click **Generate**, then **Print / Save as PDF**.

Without an API key, reports use pre-written text (a banner says so on screen). To use live text, open **Settings**,
paste a dedicated low-spend-limit Claude API key and click **Save key**. The key stays in this browser only; **Clear key** removes it.

When opened from disk, all local HTML files in the same browser profile share storage, so use a dedicated low-limit key and click Clear key after the demo.

Direct link: `index.html?company=sunpeak-solar&report=caseAssessment` generates immediately.

## Test
- `node tests/run-node.js` — full suite in Node (no key needed)
- open `tests.html` — same suite in the browser
- `scripts/print-all.sh` — prints all 24 reports to `out/` and checks page limits (needs Chromium and `pdfinfo`)

## Before a demo
1. `node tests/run-node.js` passes.
2. `scripts/print-all.sh` shows 24 `OK` lines.
3. With the demo key saved, generate each report type once and check the status line says
   "Narrative written live by Claude." Read the text for invented facts.
4. Run the demo from your own laptop; do not hand these files to buyers.

## Swapping in real data
Replace `data/companies.js` with a loader that defines `CIV.data.getCompanies()` and `CIV.data.getCompany(id)`
returning records in the shape described in `docs/specs/2026-12-02-report-prototype-design.md` §3.
