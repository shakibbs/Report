# CiV Report Generator Prototype — Design

**Date:** 2026-12-02
**Owner:** Kib
**Source brief:** CIV-BUILD-04 v2, Multi-Buyer Portal (Nov 30, 2026)
**Status:** Approved design, awaiting spec review

## 1. Purpose

A standalone prototype that proves the brief's core idea, **one company record, printed as four reports**, and can be shown to real buyers (defense litigators, insurers/MGAs, PE firms).

It is separate from the CIV Index app and the future portal. It runs on fictional sample data now; real data (Supabase `tcpa_cases`) is plugged in later by replacing one file.

### In scope
- Four report types: Defendant Snapshot, Case Assessment, Signal Card, PE Diligence Memo
- Six fictional sample companies
- Rule-based scoring (Elevated / Watch / Clear)
- Live narrative text from the Claude API, called from the browser
- Pre-written fallback text for every narrative section
- Print-to-PDF output
- A browser test page

### Out of scope
- Logins, accounts, billing, Row-Level Security
- Real company data, company matching (WP2)
- Book Watch alerts, Claim & Respond, vendor tracking, severity intake
- Report freezing, SHA-256 fingerprinting, legal hold (shown only as a version/ID label)
- Any server or hosting

## 2. Architecture

Plain static files opened in a browser. No build step, no backend.

```
civ-report-prototype/
  index.html            picker: company + report type → Generate; settings box for API key
  tests.html            browser test runner
  data/companies.js     6 fictional company records (+ fallback narrative per report)
  engine/score.js       rules: record → overall level + per-factor levels
  engine/claude.js      Claude API call, JSON parsing, banned-word check, fallback
  engine/render.js      runs score → claude → template, handles loading states
  templates/snapshot.js
  templates/case-assessment.js
  templates/signal-card.js
  templates/pe-memo.js
  styles/report.css     Comply iV styling + @media print page layout
  docs/specs/           this file
```

### Flow
1. User picks a company and a report type, clicks **Generate**.
2. `score.js` computes levels instantly (no AI).
3. The template renders the scored parts immediately; narrative sections show a loading state.
4. `claude.js` asks Claude for the narrative sections of that report as JSON.
5. Each section fills in as it returns, or falls back to stored text.
6. User prints → **Save as PDF**.

### Swapping in real data later
`data/companies.js` exports `getCompanies()` and `getCompany(id)` returning records in the shape in §3. A later Supabase loader implements the same two functions. Engine and templates do not change.

## 3. Company record

```js
{
  id: "sunpeak-solar",
  name: "SunPeak Solar Leads LLC",        // fictional
  industry: "Solar lead generation",
  state: "AZ",
  employees: "50–100",
  revenueBand: "$10M–$25M",
  website: "sunpeak-leads.example",        // .example domain, never real
  cases: [
    { filed: "2026-08-14", court: "D. Ariz.", claimType: "ATDS" | "Prerecorded" | "Text" | "DNC",
      plaintiffFirm: "Fictional Firm A", status: "Open" | "Settled" | "Dismissed" | "Judgment",
      outcomeUsd: null | number }
  ],
  signals: {
    consentLanguage: "yes" | "no" | "unclear",
    optOutWording:   "yes" | "no" | "unclear",
    dncPolicy:       "yes" | "no" | "unclear"
  },
  baseRate: { industrySuitsPer1000Firms: number },
  severity: { lowUsd: number, medianUsd: number, highUsd: number },
  boundDate: "2025-06-01",                 // Signal Card: insurer bind date
  priorLevel: "Watch",                     // Signal Card: level at bind
  fallback: { snapshot: {...}, caseAssessment: {...}, signalCard: {...}, peMemo: {...} }
}
```

All names, firms and domains are invented. Domains use `.example`.

## 4. Scoring rules (`score.js`)

Today's date is the reference point. Pure function, no AI.

| Factor | Elevated | Watch | Clear |
|---|---|---|---|
| Suit frequency | ≥2 suits in last 24 months | 1 suit in last 24 months | 0 |
| Recency | suit filed in last 6 months | suit 6–24 months ago | none in 24 months |
| Plaintiff firm | same firm filed ≥2 suits | — | otherwise |
| Public signals | ≥2 signals "no" | 1 "no" or ≥2 "unclear" | otherwise |

**Overall level:** Elevated if any factor is Elevated; Watch if any factor is Watch; else Clear.

Output: `{ overall, factors: [{ name, level, reason }] }`. The `reason` is a short plain sentence used in reports.

## 5. Reports

Claude writes only sections marked **AI**. Everything else comes from the record and the scores.

| Report | Buyer | Max pages | Sections |
|---|---|---|---|
| Defendant Snapshot | Litigator, prospecting | 1 | Company facts · overall signal level · recent suits table · **AI** 3-line summary |
| Case Assessment | Litigator, hired | 12 | Case history · **AI** plaintiff firm playbook · outcome odds from similar cases (from severity data) · fee bands · **AI** defense angles · appendix of cases |
| Signal Card | Insurer / MGA | 2 | Level now vs. at bind · factor breakdown · **AI** underwriter note |
| PE Diligence Memo | Private equity | 5 | **AI** exposure summary · litigation history · expected cost range · **AI** questions for management · R&W notes |

Every page footer: `SAMPLE DATA — fictional companies · Not legal advice · Report <ID> · v<version> · <date>`.

## 6. Sample companies

| Company (fictional) | Industry | Expected level |
|---|---|---|
| SunPeak Solar Leads LLC | Solar lead generation | Elevated |
| Meridian Recovery Group | Debt collection | Elevated |
| Harborline Insurance Agency | Insurance agency | Watch |
| BrightNest Home Services | Home services | Watch |
| Tallyfold Software Inc. | SaaS | Clear |
| Cobblestone Market Co. | Regional retail | Clear |

## 7. Claude API (`claude.js`)

- **Call:** `fetch` to `https://api.anthropic.com/v1/messages` with headers `x-api-key`, `anthropic-version`, `content-type`, and `anthropic-dangerous-direct-browser-access: true`.
- **Model:** `claude-opus-5-5` (configurable constant).
- **Output:** structured JSON via `output_config.format` with a schema per report type listing that report's AI sections.
- **Input:** the company record (minus `fallback`) and the computed scores.
- **System prompt rules:**
  - Use "signals" and the levels Elevated / Watch / Clear.
  - Never write "violation", "deny", "approve".
  - Present only facts in the input; no invented cases or numbers.
  - Not legal advice; neutral tone; short sentences.
- **Banned-word check:** case-insensitive scan for `violation`, `violate`, `deny`, `denied`, `approve`, `approved`.

### API key
- Never stored in files. The presenter pastes it into a settings box in `index.html`; it is kept in `localStorage` on that browser only, with a "Clear key" button.
- Use a dedicated low-spend-limit demo key.
- Demo is run from the presenter's laptop; files are not handed to buyers.

## 8. Error handling

| Situation | Behavior |
|---|---|
| No key / offline / API error (429, 5xx, network) | Render with fallback text; banner "Pre-written text (live generation unavailable)" |
| Invalid JSON or missing section | Retry once; then fallback for that section only |
| Banned word in output | Regenerate once; then fallback for that section |
| Refusal stop reason | Fallback for all AI sections |
| Slow response | Scored sections render immediately; per-section loading state for AI parts |

## 9. Testing (`tests.html`)

Runs in the browser without an API key:
1. Each sample company scores to its expected overall level (§6).
2. Each of the 4 templates renders with fallback text for all 6 companies, with no empty sections.
3. Banned-word check flags each banned word and passes clean text.
4. Every rendered report contains the footer text from §5.

Manual before any demo:
- Print each report type to PDF and check the page count is within §5 limits.
- One live run per report type with a real key.

## 10. Later steps (not part of this prototype)
- Replace `data/companies.js` with a Supabase loader for real `tcpa_cases` data.
- Move the Claude call server-side when this joins the portal (removes the key-in-browser risk).
- Add freezing, fingerprinting and versioning per the brief (WP10).
