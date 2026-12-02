# CiV Report Generator Prototype Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a static, no-build browser prototype that turns one fictional company record into four printable TCPA reports (Defendant Snapshot, Case Assessment, Signal Card, PE Diligence Memo), with rule-based scoring and live Claude narrative that falls back to pre-written text.

**Architecture:** Plain classic `<script>` files that attach to one global namespace `window.CIV` (no ES modules, so `index.html` works when double-clicked from disk). Every piece except the final DOM wiring is a pure function returning data or HTML strings, so the whole engine is tested in Node through a tiny `vm`-based runner (`node tests/run-node.js`) and the same tests also run in the browser via `tests.html`. The Claude call is a raw `fetch` with an injectable `fetchImpl`, so retry/fallback logic is tested with a fake fetch.

**Tech Stack:** HTML, CSS, vanilla JavaScript (ES2020), Node 26 (test runner only, no npm packages), headless Chromium + `pdfinfo` (page-count check), Claude Messages API (`claude-opus-5-5`, structured JSON output).

**Spec:** `docs/specs/2026-12-02-report-prototype-design.md`

**Project root:** `/home/shakib/Report` (the spec's `civ-report-prototype/` folder). All paths below are relative to it.

---

## Decisions made while planning (not in the spec)

1. **Sample case dates are relative to today** (`daysAgo(40)` etc.). The spec scores against today's date; fixed dates would make the expected levels in §6 drift as time passes. Relative dates keep the demo and tests stable on any date.
2. **"Last 24 months" = 730 days, "last 6 months" = 183 days.** The plaintiff-firm factor counts all suits on record (the spec gives no window).
3. **Shared helpers live in `templates/common.js`** (`CIV.ui`), plus the report registry `CIV.reports`. Not listed in the spec's tree, but it keeps the four templates small.
4. **AI section shapes:** text sections are strings (line breaks become paragraphs); `defenseAngles` and `managementQuestions` are arrays of strings (rendered as bullet lists).
5. **Fee bands** (Case Assessment) are a fixed, labelled "illustrative" table; the record has no fee data. **Outcome odds** pool closed cases of the same claim types across all six sample companies.
6. **Claude request** uses API version `2026-10-21`, `output_config.effort: "low"` (short text, faster demo), `output_config.format: {type: "json_schema", schema}`, and server-side refusal fallback (`fallbacks: "default"` + beta header `server-side-fallback-2026-07-01`). Responses from Opus 5.5 include a `thinking` block before the `text` block, so the parser looks for the first `text` block.
7. **`index.html?company=<id>&report=<type>`** auto-generates a report. This is what the headless print script uses to check page counts.

## File map

| File | Responsibility |
|---|---|
| `data/companies.js` | `CIV.data.getCompanies()`, `CIV.data.getCompany(id)`; six fictional records with fallback text |
| `engine/score.js` | `CIV.score.scoreCompany(record, asOf)` → `{ overall, factors }` |
| `engine/claude.js` | `CIV.claude`: section specs, request/headers, response parsing, banned-word check, `generateNarrative` with retry + fallback |
| `engine/render.js` | `CIV.render.generate(container, opts)`: score → loading render → Claude → final render |
| `templates/common.js` | `CIV.reports` registry and `CIV.ui` HTML helpers (escape, money, badges, tables, shell, footer, meta) |
| `templates/snapshot.js` | `CIV.templates.snapshot(ctx)` |
| `templates/case-assessment.js` | `CIV.templates.caseAssessment(ctx)` |
| `templates/signal-card.js` | `CIV.templates.signalCard(ctx)` |
| `templates/pe-memo.js` | `CIV.templates.peMemo(ctx)` |
| `styles/report.css` | Screen + print styling |
| `index.html` | Picker, settings (API key), generate, print |
| `tests.html` | Browser test runner |
| `tests/harness.js` | `T.test`, `T.assert`, `T.assertEqual`, `T.run` |
| `tests/helpers.js` | `TH.checkReport(type)` and other shared test helpers |
| `tests/run-node.js` | Node runner: loads all scripts into a `vm` context and runs tests |
| `tests/*.test.js` | Test files |
| `scripts/print-all.sh` | Prints all 24 reports to PDF and checks page counts |

**Template context (`ctx`) shape used everywhere:**

```js
{
  company,       // record from CIV.data
  scores,        // CIV.score.scoreCompany(company)
  narrative,     // { <sectionKey>: string | string[] | null }  (null = still loading)
  meta,          // CIV.ui.makeMeta(code, company.id, date) → { reportId, version, date }
  notice,        // string or null — on-screen banner when fallback text is used
  allCompanies   // CIV.data.getCompanies()
}
```

**Every script file is wrapped in an IIFE** (`(function (CIV) { ... })(window.CIV = window.CIV || {});`). In the Node `vm` runner all scripts share one global scope, so a top-level `const` in two files would crash.

---

### Task 1: Project scaffold and test runner

**Files:**
- Create: `.gitignore`
- Create: `tests/harness.js`
- Create: `tests/run-node.js`
- Create: `tests/smoke.test.js`

- [ ] **Step 1: Initialise git**

```bash
cd /home/shakib/Report
git init
git checkout -b main
```

Create `.gitignore`:

```gitignore
out/
.DS_Store
```

- [ ] **Step 2: Write the test harness**

Create `tests/harness.js`:

```js
(function (root) {
  const tests = [];

  function test(name, fn) {
    tests.push({ name, fn });
  }

  function assert(condition, message) {
    if (!condition) throw new Error(message || "assertion failed");
  }

  function assertEqual(actual, expected, message) {
    if (actual !== expected) {
      throw new Error((message ? message + ": " : "") +
        "expected " + JSON.stringify(expected) + ", got " + JSON.stringify(actual));
    }
  }

  async function run() {
    const results = [];
    for (const t of tests) {
      try {
        await t.fn();
        results.push({ name: t.name, ok: true });
      } catch (e) {
        results.push({ name: t.name, ok: false, error: e && e.message ? e.message : String(e) });
      }
    }
    return results;
  }

  root.T = { test, assert, assertEqual, run };
})(window);
```

- [ ] **Step 3: Write the Node runner**

Create `tests/run-node.js`:

```js
// Runs the browser test suite in Node by loading every script into one vm context.
// Usage: node tests/run-node.js
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..");

// Load order matters: data → engine → templates → render → test harness → tests.
const APP_FILES = [
  "data/companies.js",
  "engine/score.js",
  "engine/claude.js",
  "templates/common.js",
  "templates/snapshot.js",
  "templates/case-assessment.js",
  "templates/signal-card.js",
  "templates/pe-memo.js",
  "engine/render.js"
];
const TEST_FILES = ["tests/harness.js", "tests/helpers.js"].concat(
  fs.readdirSync(path.join(ROOT, "tests"))
    .filter(f => f.endsWith(".test.js"))
    .sort()
    .map(f => "tests/" + f)
);

const context = { console, setTimeout, clearTimeout };
context.window = context;
vm.createContext(context);

for (const file of APP_FILES.concat(TEST_FILES)) {
  const full = path.join(ROOT, file);
  if (!fs.existsSync(full)) continue; // files not built yet are skipped; their tests will fail
  vm.runInContext(fs.readFileSync(full, "utf8"), context, { filename: file });
}

context.T.run().then(results => {
  let failed = 0;
  for (const r of results) {
    if (r.ok) console.log("PASS  " + r.name);
    else { failed++; console.log("FAIL  " + r.name + "\n      " + r.error); }
  }
  console.log("\n" + (results.length - failed) + " passed, " + failed + " failed");
  process.exit(failed ? 1 : 0);
});
```

- [ ] **Step 4: Write a smoke test**

Create `tests/smoke.test.js`:

```js
(function () {
  T.test("harness runs", () => {
    T.assertEqual(1 + 1, 2);
  });
})();
```

- [ ] **Step 5: Run it**

Run: `node tests/run-node.js`
Expected: `PASS  harness runs` and `1 passed, 0 failed`, exit code 0.

- [ ] **Step 6: Commit**

```bash
git add .gitignore tests/ docs/
git commit -m "chore: scaffold project and Node test runner"
```

---

### Task 2: Sample company data

**Files:**
- Create: `tests/data.test.js`
- Create: `data/companies.js`

- [ ] **Step 1: Write the failing test**

Create `tests/data.test.js`:

```js
(function () {
  const IDS = ["sunpeak-solar", "meridian-recovery", "harborline-insurance",
    "brightnest-home", "tallyfold-software", "cobblestone-market"];

  T.test("data: six companies with the expected ids", () => {
    const ids = CIV.data.getCompanies().map(c => c.id);
    T.assertEqual(ids.join(","), IDS.join(","));
  });

  T.test("data: getCompany returns a record or null", () => {
    T.assertEqual(CIV.data.getCompany("sunpeak-solar").name, "SunPeak Solar Leads LLC");
    T.assertEqual(CIV.data.getCompany("no-such-company"), null);
  });

  T.test("data: every website uses a .example domain", () => {
    for (const c of CIV.data.getCompanies()) {
      T.assert(/\.example$/.test(c.website), c.id + " website " + c.website);
    }
  });

  T.test("data: every record has the fields in spec §3", () => {
    for (const c of CIV.data.getCompanies()) {
      for (const k of ["id", "name", "industry", "state", "employees", "revenueBand", "website",
        "cases", "signals", "baseRate", "severity", "boundDate", "priorLevel", "fallback"]) {
        T.assert(c[k] !== undefined, c.id + " missing " + k);
      }
      for (const r of ["snapshot", "caseAssessment", "signalCard", "peMemo"]) {
        T.assert(c.fallback[r], c.id + " missing fallback." + r);
      }
      for (const k of c.cases) {
        T.assert(/^\d{4}-\d{2}-\d{2}$/.test(k.filed), c.id + " bad filed date " + k.filed);
        T.assert(["ATDS", "Prerecorded", "Text", "DNC"].includes(k.claimType), c.id + " bad claimType");
        T.assert(["Open", "Settled", "Dismissed", "Judgment"].includes(k.status), c.id + " bad status");
      }
    }
  });
})();
```

- [ ] **Step 2: Run to verify it fails**

Run: `node tests/run-node.js`
Expected: the four `data:` tests FAIL with `CIV is not defined` (or `Cannot read properties of undefined`).

- [ ] **Step 3: Write the data file**

Create `data/companies.js`:

```js
// Six FICTIONAL companies. All names, firms and domains are invented.
// Case dates are relative to today so the expected signal levels hold on any demo date.
(function (CIV) {
  function daysAgo(n) {
    const d = new Date();
    d.setDate(d.getDate() - n);
    return d.toISOString().slice(0, 10);
  }

  const COMPANIES = [
    {
      id: "sunpeak-solar",
      name: "SunPeak Solar Leads LLC",
      industry: "Solar lead generation",
      state: "AZ",
      employees: "50–100",
      revenueBand: "$10M–$25M",
      website: "sunpeak-leads.example",
      cases: [
        { filed: daysAgo(40), court: "D. Ariz.", claimType: "ATDS", plaintiffFirm: "Halvorsen & Pike LLP", status: "Open", outcomeUsd: null },
        { filed: daysAgo(200), court: "D. Ariz.", claimType: "Text", plaintiffFirm: "Halvorsen & Pike LLP", status: "Settled", outcomeUsd: 85000 },
        { filed: daysAgo(500), court: "C.D. Cal.", claimType: "Prerecorded", plaintiffFirm: "Ostrander Legal Group", status: "Dismissed", outcomeUsd: null }
      ],
      signals: { consentLanguage: "no", optOutWording: "unclear", dncPolicy: "no" },
      baseRate: { industrySuitsPer1000Firms: 14.2 },
      severity: { lowUsd: 25000, medianUsd: 95000, highUsd: 450000 },
      boundDate: daysAgo(400),
      priorLevel: "Watch",
      fallback: {
        snapshot: {
          summary: "SunPeak Solar Leads shows Elevated TCPA signals.\nThree suits are on record, two filed in the last 24 months and one still open.\nOne plaintiff firm has filed twice, and public consent and DNC signals are missing."
        },
        caseAssessment: {
          plaintiffPlaybook: "Halvorsen & Pike LLP has filed two of the three suits on record: one ATDS claim that is still open and one text-message claim that settled for $85,000. The repeat filing suggests the firm is tracking this company's outreach. Expect discovery requests focused on dialing systems, lead sources and consent records.",
          defenseAngles: [
            "Test whether the dialing platform meets the ATDS definition used in the circuit.",
            "Ask lead vendors for consent records tied to each number called.",
            "Check whether the named plaintiffs' numbers appear on the company's internal do-not-call list.",
            "Review arbitration terms in lead-form disclosures."
          ]
        },
        signalCard: {
          underwriterNote: "Signals have moved from Watch at bind to Elevated. A new ATDS suit was filed in the last two months by a firm that has sued this insured before. Consent and DNC signals are both marked no. Consider a closer review at renewal."
        },
        peMemo: {
          exposureSummary: "SunPeak shows Elevated TCPA signals. One suit is open, one settled for $85,000 and one was dismissed. A single plaintiff firm accounts for two filings, and public consent and DNC signals are missing. Solar lead generation has a high industry base rate of 14.2 suits per 1,000 firms.",
          managementQuestions: [
            "Which dialing and texting platforms does the company use, and who configured them?",
            "How is consent captured on lead forms, and can records be produced per phone number?",
            "Is there a written DNC policy, and when was it last updated?",
            "What is the status and current reserve for the open ATDS suit?",
            "Which lead vendors supply contact data, and do contracts include indemnities?"
          ]
        }
      }
    },
    {
      id: "meridian-recovery",
      name: "Meridian Recovery Group",
      industry: "Debt collection",
      state: "OH",
      employees: "200–500",
      revenueBand: "$25M–$50M",
      website: "meridian-recovery.example",
      cases: [
        { filed: daysAgo(90), court: "N.D. Ohio", claimType: "Prerecorded", plaintiffFirm: "Ostrander Legal Group", status: "Open", outcomeUsd: null },
        { filed: daysAgo(420), court: "S.D. Ohio", claimType: "ATDS", plaintiffFirm: "Brannock Consumer Law", status: "Settled", outcomeUsd: 140000 },
        { filed: daysAgo(900), court: "N.D. Ohio", claimType: "DNC", plaintiffFirm: "Brannock Consumer Law", status: "Judgment", outcomeUsd: 210000 }
      ],
      signals: { consentLanguage: "unclear", optOutWording: "yes", dncPolicy: "unclear" },
      baseRate: { industrySuitsPer1000Firms: 22.5 },
      severity: { lowUsd: 40000, medianUsd: 150000, highUsd: 600000 },
      boundDate: daysAgo(300),
      priorLevel: "Elevated",
      fallback: {
        snapshot: {
          summary: "Meridian Recovery Group shows Elevated TCPA signals.\nTwo suits were filed in the last 24 months, including one open prerecorded-call claim.\nBrannock Consumer Law has filed two suits, and consent and DNC signals are unclear."
        },
        caseAssessment: {
          plaintiffPlaybook: "Brannock Consumer Law has filed two suits against Meridian: an ATDS claim that settled for $140,000 and an older DNC claim that ended in a $210,000 judgment. Ostrander Legal Group filed the current open prerecorded-call suit. Both firms tend to focus on call logs and the timing of opt-out requests.",
          defenseAngles: [
            "Confirm whether calls were made to numbers provided by the debtor at account opening.",
            "Gather call logs showing how quickly opt-out requests were honored.",
            "Review whether prerecorded messages carried the required identification and opt-out wording.",
            "Assess whether any calls fall under exemptions for informational debt messages."
          ]
        },
        signalCard: {
          underwriterNote: "Signals were Elevated at bind and remain Elevated. A new prerecorded-call suit was filed in the last six months. Prior outcomes include a $140,000 settlement and a $210,000 judgment. Consent and DNC signals remain unclear."
        },
        peMemo: {
          exposureSummary: "Meridian shows Elevated TCPA signals. Two suits were filed in the last 24 months and one remains open. Past outcomes total $350,000 across a settlement and a judgment. Debt collection carries the highest base rate in this sample at 22.5 suits per 1,000 firms.",
          managementQuestions: [
            "How are prerecorded messages scripted and reviewed?",
            "How long does it take to honor an opt-out request across all systems?",
            "Which accounts are dialed using numbers obtained from skip-tracing?",
            "What is the defense budget for the open prerecorded-call suit?",
            "Have any client creditors raised TCPA concerns in contract reviews?"
          ]
        }
      }
    },
    {
      id: "harborline-insurance",
      name: "Harborline Insurance Agency",
      industry: "Insurance agency",
      state: "FL",
      employees: "20–50",
      revenueBand: "$5M–$10M",
      website: "harborline-agency.example",
      cases: [
        { filed: daysAgo(300), court: "M.D. Fla.", claimType: "Text", plaintiffFirm: "Fennimore Law PLLC", status: "Settled", outcomeUsd: 40000 }
      ],
      signals: { consentLanguage: "yes", optOutWording: "unclear", dncPolicy: "yes" },
      baseRate: { industrySuitsPer1000Firms: 9.8 },
      severity: { lowUsd: 15000, medianUsd: 45000, highUsd: 180000 },
      boundDate: daysAgo(500),
      priorLevel: "Clear",
      fallback: {
        snapshot: {
          summary: "Harborline Insurance Agency shows Watch-level TCPA signals.\nOne text-message suit was filed in the last 24 months and settled for $40,000.\nConsent and DNC signals are present; opt-out wording is unclear."
        },
        caseAssessment: {
          plaintiffPlaybook: "Fennimore Law PLLC filed the only suit on record, a text-message claim that settled for $40,000. The firm has no other filings against this company in the sample data. Text claims from this kind of firm often center on opt-out handling and message frequency.",
          defenseAngles: [
            "Confirm that texts were sent only after written consent was captured.",
            "Review whether opt-out wording appears in every campaign message.",
            "Check how STOP replies are processed and logged.",
            "Compare message volume per recipient against stated program terms."
          ]
        },
        signalCard: {
          underwriterNote: "Signals have moved from Clear at bind to Watch. One text-message suit was filed and settled for $40,000. Consent and DNC signals are present, but opt-out wording is unclear. Monitor for further filings."
        },
        peMemo: {
          exposureSummary: "Harborline shows Watch-level TCPA signals. One text-message suit settled for $40,000 and no suits are open. Consent and DNC signals are present; opt-out wording is unclear. Insurance agencies in this sample have a base rate of 9.8 suits per 1,000 firms.",
          managementQuestions: [
            "Which texting platform is used, and how are STOP replies handled?",
            "Were changes made to texting practices after the settled suit?",
            "Do purchased leads come with consent records for text messages?",
            "Who reviews new outbound campaigns before launch?"
          ]
        }
      }
    },
    {
      id: "brightnest-home",
      name: "BrightNest Home Services",
      industry: "Home services",
      state: "TX",
      employees: "100–200",
      revenueBand: "$10M–$25M",
      website: "brightnest-home.example",
      cases: [
        { filed: daysAgo(1100), court: "N.D. Tex.", claimType: "DNC", plaintiffFirm: "Halvorsen & Pike LLP", status: "Dismissed", outcomeUsd: null }
      ],
      signals: { consentLanguage: "no", optOutWording: "yes", dncPolicy: "unclear" },
      baseRate: { industrySuitsPer1000Firms: 6.1 },
      severity: { lowUsd: 10000, medianUsd: 35000, highUsd: 150000 },
      boundDate: daysAgo(250),
      priorLevel: "Watch",
      fallback: {
        snapshot: {
          summary: "BrightNest Home Services shows Watch-level TCPA signals.\nNo suits were filed in the last 24 months; one older DNC suit was dismissed.\nPublic consent wording is missing and DNC policy is unclear."
        },
        caseAssessment: {
          plaintiffPlaybook: "Halvorsen & Pike LLP filed the only suit on record, a DNC claim that was dismissed. There are no recent filings. The same firm is active against other companies in this sample, so it may still be watching home-services outreach.",
          defenseAngles: [
            "Document how the dismissed DNC claim was resolved and keep those records ready.",
            "Add clear consent wording to web and phone lead capture.",
            "Confirm that the national DNC list is scrubbed before each campaign.",
            "Keep an internal do-not-call list and log every addition."
          ]
        },
        signalCard: {
          underwriterNote: "Signals were Watch at bind and remain Watch. There are no suits in the last 24 months, but public consent wording is missing and DNC policy is unclear. One older DNC suit was dismissed."
        },
        peMemo: {
          exposureSummary: "BrightNest shows Watch-level TCPA signals. There are no open or recent suits; one older DNC claim was dismissed. Public consent wording is missing and DNC policy is unclear. Home services have a base rate of 6.1 suits per 1,000 firms.",
          managementQuestions: [
            "How are customer phone numbers collected for follow-up calls?",
            "Is the national DNC list scrubbed, and how often?",
            "Is there a written internal do-not-call policy?",
            "Do any outside call centers or lead sellers contact customers on the company's behalf?"
          ]
        }
      }
    },
    {
      id: "tallyfold-software",
      name: "Tallyfold Software Inc.",
      industry: "SaaS",
      state: "CO",
      employees: "50–100",
      revenueBand: "$10M–$25M",
      website: "tallyfold.example",
      cases: [],
      signals: { consentLanguage: "yes", optOutWording: "yes", dncPolicy: "yes" },
      baseRate: { industrySuitsPer1000Firms: 0.9 },
      severity: { lowUsd: 5000, medianUsd: 20000, highUsd: 90000 },
      boundDate: daysAgo(180),
      priorLevel: "Clear",
      fallback: {
        snapshot: {
          summary: "Tallyfold Software shows Clear TCPA signals.\nNo suits are on record.\nConsent, opt-out and DNC signals are all present."
        },
        caseAssessment: {
          plaintiffPlaybook: "No plaintiff firm has filed a suit against Tallyfold in the sample data. There is no filing pattern to describe. Any future claim would most likely involve marketing texts or sales calls to trial users.",
          defenseAngles: [
            "Keep consent records for any sales texts sent to trial users.",
            "Retain logs showing opt-out requests are honored.",
            "Confirm that sales teams scrub numbers against the national DNC list.",
            "Review vendor contracts for any outsourced outbound calling."
          ]
        },
        signalCard: {
          underwriterNote: "Signals were Clear at bind and remain Clear. No suits are on record, and consent, opt-out and DNC signals are all present. SaaS has a low industry base rate in this sample."
        },
        peMemo: {
          exposureSummary: "Tallyfold shows Clear TCPA signals. No suits are on record, and consent, opt-out and DNC signals are all present. SaaS has the lowest base rate in this sample at 0.9 suits per 1,000 firms.",
          managementQuestions: [
            "Does the sales team make outbound calls or send texts, and at what volume?",
            "How is consent recorded for product and marketing texts?",
            "Are there plans to expand outbound sales after the transaction?"
          ]
        }
      }
    },
    {
      id: "cobblestone-market",
      name: "Cobblestone Market Co.",
      industry: "Regional retail",
      state: "PA",
      employees: "500–1,000",
      revenueBand: "$50M–$100M",
      website: "cobblestone-market.example",
      cases: [
        { filed: daysAgo(1500), court: "E.D. Pa.", claimType: "DNC", plaintiffFirm: "Fennimore Law PLLC", status: "Dismissed", outcomeUsd: null }
      ],
      signals: { consentLanguage: "yes", optOutWording: "yes", dncPolicy: "unclear" },
      baseRate: { industrySuitsPer1000Firms: 2.4 },
      severity: { lowUsd: 8000, medianUsd: 30000, highUsd: 120000 },
      boundDate: daysAgo(350),
      priorLevel: "Clear",
      fallback: {
        snapshot: {
          summary: "Cobblestone Market Co. shows Clear TCPA signals.\nNo suits were filed in the last 24 months; one older DNC suit was dismissed.\nConsent and opt-out signals are present; DNC policy is unclear."
        },
        caseAssessment: {
          plaintiffPlaybook: "Fennimore Law PLLC filed the only suit on record, an older DNC claim that was dismissed. There are no recent filings. The firm's other activity in this sample involves text-message claims.",
          defenseAngles: [
            "Keep records from the dismissed DNC claim available.",
            "Publish a written DNC policy to remove the unclear signal.",
            "Confirm that loyalty-program texts include opt-out wording.",
            "Check that store-level staff do not run their own texting lists."
          ]
        },
        signalCard: {
          underwriterNote: "Signals were Clear at bind and remain Clear. No suits were filed in the last 24 months. One older DNC suit was dismissed. DNC policy is unclear but other signals are present."
        },
        peMemo: {
          exposureSummary: "Cobblestone shows Clear TCPA signals. No suits are open or recent; one older DNC claim was dismissed. Regional retail has a base rate of 2.4 suits per 1,000 firms in this sample.",
          managementQuestions: [
            "How are loyalty-program members enrolled in texts?",
            "Is there a written DNC policy, and who owns it?",
            "Do individual stores send their own promotional texts?"
          ]
        }
      }
    }
  ];

  CIV.data = {
    getCompanies() {
      return COMPANIES;
    },
    getCompany(id) {
      return COMPANIES.find(c => c.id === id) || null;
    }
  };
})(window.CIV = window.CIV || {});
```

- [ ] **Step 4: Run to verify it passes**

Run: `node tests/run-node.js`
Expected: all `data:` tests PASS, `0 failed`.

- [ ] **Step 5: Commit**

```bash
git add data/ tests/data.test.js
git commit -m "feat: add six fictional sample companies"
```

---

### Task 3: Scoring engine

**Files:**
- Create: `tests/score.test.js`
- Create: `engine/score.js`

- [ ] **Step 1: Write the failing test**

Create `tests/score.test.js`:

```js
(function () {
  const EXPECTED = {
    "sunpeak-solar": "Elevated",
    "meridian-recovery": "Elevated",
    "harborline-insurance": "Watch",
    "brightnest-home": "Watch",
    "tallyfold-software": "Clear",
    "cobblestone-market": "Clear"
  };

  function daysAgo(n) {
    const d = new Date();
    d.setDate(d.getDate() - n);
    return d.toISOString().slice(0, 10);
  }

  // cases: array of [daysAgo, firm?]
  function rec(cases, signals) {
    return {
      cases: cases.map(([days, firm]) => ({
        filed: daysAgo(days), court: "D. Test", claimType: "ATDS",
        plaintiffFirm: firm || "Firm " + days, status: "Open", outcomeUsd: null
      })),
      signals: Object.assign({ consentLanguage: "yes", optOutWording: "yes", dncPolicy: "yes" }, signals || {})
    };
  }

  function level(result, name) {
    return result.factors.find(f => f.name === name).level;
  }

  const S = () => CIV.score.scoreCompany;

  T.test("score: each sample company scores to its expected level (spec §6)", () => {
    for (const c of CIV.data.getCompanies()) {
      T.assertEqual(S()(c).overall, EXPECTED[c.id], c.id);
    }
  });

  T.test("score: four factors in order, each with a reason", () => {
    const r = S()(rec([[30]]));
    T.assertEqual(r.factors.map(f => f.name).join("|"), "Suit frequency|Recency|Plaintiff firm|Public signals");
    for (const f of r.factors) T.assert(typeof f.reason === "string" && f.reason.length > 5, f.name + " reason");
  });

  T.test("score: suit frequency", () => {
    T.assertEqual(level(S()(rec([[30], [400]])), "Suit frequency"), "Elevated");
    T.assertEqual(level(S()(rec([[30]])), "Suit frequency"), "Watch");
    T.assertEqual(level(S()(rec([[800], [900]])), "Suit frequency"), "Clear");
  });

  T.test("score: recency", () => {
    T.assertEqual(level(S()(rec([[30]])), "Recency"), "Elevated");
    T.assertEqual(level(S()(rec([[300]])), "Recency"), "Watch");
    T.assertEqual(level(S()(rec([[800]])), "Recency"), "Clear");
    T.assertEqual(level(S()(rec([])), "Recency"), "Clear");
  });

  T.test("score: plaintiff firm", () => {
    T.assertEqual(level(S()(rec([[800, "A"], [900, "A"]])), "Plaintiff firm"), "Elevated");
    T.assertEqual(level(S()(rec([[800, "A"], [900, "B"]])), "Plaintiff firm"), "Clear");
  });

  T.test("score: public signals", () => {
    T.assertEqual(level(S()(rec([], { consentLanguage: "no", dncPolicy: "no" })), "Public signals"), "Elevated");
    T.assertEqual(level(S()(rec([], { consentLanguage: "no" })), "Public signals"), "Watch");
    T.assertEqual(level(S()(rec([], { consentLanguage: "unclear", optOutWording: "unclear" })), "Public signals"), "Watch");
    T.assertEqual(level(S()(rec([], { dncPolicy: "unclear" })), "Public signals"), "Clear");
  });

  T.test("score: overall is the highest factor level", () => {
    T.assertEqual(S()(rec([[800, "A"], [900, "A"]])).overall, "Elevated");
    T.assertEqual(S()(rec([[300]])).overall, "Watch");
    T.assertEqual(S()(rec([])).overall, "Clear");
  });
})();
```

- [ ] **Step 2: Run to verify it fails**

Run: `node tests/run-node.js`
Expected: all `score:` tests FAIL with `Cannot read properties of undefined (reading 'scoreCompany')`.

- [ ] **Step 3: Implement scoring**

Create `engine/score.js`:

```js
// Rule-based scoring (spec §4). Pure function, no AI.
(function (CIV) {
  const DAY_MS = 86400000;
  const RECENT_DAYS = 183;  // "last 6 months"
  const WINDOW_DAYS = 730;  // "last 24 months"
  const RANK = { Clear: 0, Watch: 1, Elevated: 2 };

  function daysSince(dateStr, asOf) {
    return Math.floor((asOf.getTime() - new Date(dateStr + "T00:00:00Z").getTime()) / DAY_MS);
  }

  function frequencyFactor(ages) {
    const n = ages.filter(a => a <= WINDOW_DAYS).length;
    if (n >= 2) return { name: "Suit frequency", level: "Elevated", reason: n + " suits filed in the last 24 months." };
    if (n === 1) return { name: "Suit frequency", level: "Watch", reason: "1 suit filed in the last 24 months." };
    return { name: "Suit frequency", level: "Clear", reason: "No suits filed in the last 24 months." };
  }

  function recencyFactor(ages) {
    const newest = ages.length ? Math.min.apply(null, ages) : null;
    if (newest !== null && newest <= RECENT_DAYS) {
      return { name: "Recency", level: "Elevated", reason: "Most recent suit filed " + newest + " days ago." };
    }
    if (newest !== null && newest <= WINDOW_DAYS) {
      return { name: "Recency", level: "Watch", reason: "Most recent suit filed about " + Math.round(newest / 30) + " months ago." };
    }
    return { name: "Recency", level: "Clear", reason: "No suits in the last 24 months." };
  }

  function firmFactor(cases) {
    const counts = {};
    for (const c of cases) counts[c.plaintiffFirm] = (counts[c.plaintiffFirm] || 0) + 1;
    let topFirm = null;
    let top = 0;
    for (const firm of Object.keys(counts)) {
      if (counts[firm] > top) { top = counts[firm]; topFirm = firm; }
    }
    if (top >= 2) {
      return { name: "Plaintiff firm", level: "Elevated", reason: topFirm + " has filed " + top + " suits against this company." };
    }
    return { name: "Plaintiff firm", level: "Clear", reason: "No plaintiff firm has filed more than one suit." };
  }

  function signalsFactor(signals) {
    const values = [signals.consentLanguage, signals.optOutWording, signals.dncPolicy];
    const no = values.filter(v => v === "no").length;
    const unclear = values.filter(v => v === "unclear").length;
    const reason = "Public signals: " + no + " of 3 marked no, " + unclear + " unclear.";
    if (no >= 2) return { name: "Public signals", level: "Elevated", reason };
    if (no === 1 || unclear >= 2) return { name: "Public signals", level: "Watch", reason };
    return { name: "Public signals", level: "Clear", reason };
  }

  function scoreCompany(record, asOf) {
    const now = asOf || new Date();
    const ages = record.cases.map(c => daysSince(c.filed, now));
    const factors = [
      frequencyFactor(ages),
      recencyFactor(ages),
      firmFactor(record.cases),
      signalsFactor(record.signals)
    ];
    const top = Math.max.apply(null, factors.map(f => RANK[f.level]));
    const overall = Object.keys(RANK).find(k => RANK[k] === top);
    return { overall, factors };
  }

  CIV.score = { scoreCompany, RANK };
})(window.CIV = window.CIV || {});
```

- [ ] **Step 4: Run to verify it passes**

Run: `node tests/run-node.js`
Expected: all `score:` and `data:` tests PASS, `0 failed`.

- [ ] **Step 5: Commit**

```bash
git add engine/score.js tests/score.test.js
git commit -m "feat: add rule-based signal scoring"
```

---

### Task 4: Claude client — request building, parsing, banned words

**Files:**
- Create: `tests/claude.test.js`
- Create: `engine/claude.js`

- [ ] **Step 1: Write the failing test**

Create `tests/claude.test.js`:

```js
(function () {
  const BANNED = ["violation", "violate", "deny", "denied", "approve", "approved"];

  T.test("claude: banned-word check flags each banned word, any case", () => {
    for (const w of BANNED) {
      const found = CIV.claude.findBannedWords("This text has " + w.toUpperCase() + " in it.");
      T.assert(found.length === 1, "did not flag " + w);
    }
  });

  T.test("claude: banned-word check passes clean text and checks arrays", () => {
    T.assertEqual(CIV.claude.findBannedWords("Signals are Elevated. Denver office is clear.").length, 0);
    T.assertEqual(CIV.claude.findBannedWords(["fine", "also fine"]).length, 0);
    T.assertEqual(CIV.claude.findBannedWords(["fine", "a violation"]).length, 1);
  });

  T.test("claude: every fallback section exists and is clean", () => {
    for (const c of CIV.data.getCompanies()) {
      for (const r of CIV.reports.map(x => x.type)) {
        for (const key of CIV.claude.sectionKeys(r)) {
          const v = c.fallback[r][key];
          T.assert(v && v.length, c.id + " fallback " + r + "." + key + " missing");
          T.assertEqual(CIV.claude.findBannedWords(v).length, 0, c.id + " " + r + "." + key + " has banned word");
        }
      }
    }
  });

  T.test("claude: section keys per report", () => {
    T.assertEqual(CIV.claude.sectionKeys("snapshot").join(","), "summary");
    T.assertEqual(CIV.claude.sectionKeys("caseAssessment").join(","), "plaintiffPlaybook,defenseAngles");
    T.assertEqual(CIV.claude.sectionKeys("signalCard").join(","), "underwriterNote");
    T.assertEqual(CIV.claude.sectionKeys("peMemo").join(","), "exposureSummary,managementQuestions");
  });

  T.test("claude: request uses the model, JSON schema output, and omits fallback text", () => {
    const c = CIV.data.getCompany("sunpeak-solar");
    const body = CIV.claude.buildRequest("peMemo", c, CIV.score.scoreCompany(c));
    T.assertEqual(body.model, "claude-opus-5-5");
    T.assertEqual(body.output_config.format.type, "json_schema");
    const schema = body.output_config.format.schema;
    T.assertEqual(schema.additionalProperties, false);
    T.assertEqual(schema.required.join(","), "exposureSummary,managementQuestions");
    T.assertEqual(schema.properties.managementQuestions.type, "array");
    T.assertEqual(schema.properties.exposureSummary.type, "string");
    const user = body.messages[0].content;
    T.assert(user.includes("SunPeak Solar Leads LLC"), "company missing from prompt");
    T.assert(!user.includes('"fallback"'), "fallback text leaked into prompt");
    T.assert(body.system.includes("violation"), "system prompt should name banned words");
  });

  T.test("claude: headers include key, version and browser-access flag", () => {
    const h = CIV.claude.buildHeaders("sk-test");
    T.assertEqual(h["x-api-key"], "sk-test");
    T.assertEqual(h["anthropic-version"], "2026-10-21");
    T.assertEqual(h["anthropic-dangerous-direct-browser-access"], "true");
    T.assertEqual(h["content-type"], "application/json");
  });

  T.test("claude: parseResponse reads the text block after a thinking block", () => {
    const p = CIV.claude.parseResponse({
      stop_reason: "end_turn",
      content: [{ type: "thinking", thinking: "" }, { type: "text", text: '{"summary":"x"}' }]
    });
    T.assertEqual(p.refusal, false);
    T.assertEqual(p.data.summary, "x");
  });

  T.test("claude: parseResponse handles refusal and bad JSON", () => {
    T.assertEqual(CIV.claude.parseResponse({ stop_reason: "refusal", content: [] }).refusal, true);
    const bad = CIV.claude.parseResponse({ stop_reason: "end_turn", content: [{ type: "text", text: "not json" }] });
    T.assertEqual(bad.refusal, false);
    T.assertEqual(bad.data, null);
  });
})();
```

Note: this test file uses `CIV.reports` (built in Task 6). Until then the "every fallback section" test fails; that is expected and is fixed in Task 6.

- [ ] **Step 2: Run to verify it fails**

Run: `node tests/run-node.js`
Expected: all `claude:` tests FAIL with `Cannot read properties of undefined`.

- [ ] **Step 3: Implement the request/parse half of the client**

Create `engine/claude.js`:

```js
// Claude API client (spec §7). Raw fetch from the browser; fetch is injectable for tests.
(function (CIV) {
  const MODEL = "claude-opus-5-5";
  const EFFORT = "low";
  const MAX_TOKENS = 8000;
  const API_URL = "https://api.anthropic.com/v1/messages";
  const API_VERSION = "2026-10-21";
  const FALLBACK_BETA = "server-side-fallback-2026-07-01";
  const NOTICE_ALL = "Pre-written text (live generation unavailable)";
  const NOTICE_SOME = "Some sections use pre-written text (live generation unavailable)";
  const BANNED_RE = /\b(violat\w*|deny|denie[sd]|denying|approv\w*)\b/gi;

  // AI sections per report. kind: "text" → string, "list" → array of strings.
  const SECTIONS = {
    snapshot: [
      { key: "summary", kind: "text", guide: "Exactly three short sentences, one per line (separate them with a newline): the overall signal level, the recent suits, and the public signals." }
    ],
    caseAssessment: [
      { key: "plaintiffPlaybook", kind: "text", guide: "One paragraph of 3-5 sentences on the plaintiff firms in the case list: who filed, how often, which claim types, and the outcomes." },
      { key: "defenseAngles", kind: "list", guide: "3 to 5 short bullet points: practical lines of inquiry for defense counsel, drawn from the claim types and public signals." }
    ],
    signalCard: [
      { key: "underwriterNote", kind: "text", guide: "3-4 sentences for an underwriter: the level at bind versus now, what changed, and the public signals." }
    ],
    peMemo: [
      { key: "exposureSummary", kind: "text", guide: "One paragraph of 3-5 sentences summarising TCPA exposure for a private equity buyer, using the cases, outcomes, signals and industry base rate." },
      { key: "managementQuestions", kind: "list", guide: "3 to 5 direct questions for the target's management about calling and texting practices." }
    ]
  };

  const AUDIENCE = {
    snapshot: "defense litigators prospecting for new clients",
    caseAssessment: "defense counsel hired on a TCPA matter",
    signalCard: "an insurance underwriter",
    peMemo: "a private equity deal team"
  };

  const SYSTEM = [
    "You write short narrative sections for Comply iV TCPA risk reports.",
    "Rules:",
    "- Use only facts present in the input JSON. Do not invent cases, firms, dates, amounts or other numbers.",
    "- Describe risk as \"signals\" and use only the levels Elevated, Watch and Clear.",
    "- Never use the words \"violation\", \"violate\", \"deny\", \"denied\", \"approve\" or \"approved\", or any form of them.",
    "- This is not legal advice. Keep a neutral tone and short sentences.",
    "- The companies are fictional sample data."
  ].join("\n");

  function sectionKeys(reportType) {
    return SECTIONS[reportType].map(s => s.key);
  }

  function findBannedWords(value) {
    const text = Array.isArray(value) ? value.join(" ") : String(value == null ? "" : value);
    return (text.match(BANNED_RE) || []).map(w => w.toLowerCase());
  }

  function buildSchema(reportType) {
    const properties = {};
    for (const s of SECTIONS[reportType]) {
      properties[s.key] = s.kind === "list" ? { type: "array", items: { type: "string" } } : { type: "string" };
    }
    return { type: "object", properties, required: sectionKeys(reportType), additionalProperties: false };
  }

  function promptInput(company, scores) {
    const rest = Object.assign({}, company);
    delete rest.fallback;
    return { company: rest, scores, asOf: new Date().toISOString().slice(0, 10) };
  }

  function buildRequest(reportType, company, scores) {
    const lines = SECTIONS[reportType].map(s => "- " + s.key + ": " + s.guide).join("\n");
    const user = "Report: " + reportType + ", written for " + AUDIENCE[reportType] + ".\n" +
      "Write these sections:\n" + lines + "\n\n" +
      "Input data (JSON):\n" + JSON.stringify(promptInput(company, scores), null, 2);
    return {
      model: MODEL,
      max_tokens: MAX_TOKENS,
      system: SYSTEM,
      output_config: { effort: EFFORT, format: { type: "json_schema", schema: buildSchema(reportType) } },
      fallbacks: "default",
      messages: [{ role: "user", content: user }]
    };
  }

  function buildHeaders(apiKey) {
    return {
      "content-type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": API_VERSION,
      "anthropic-beta": FALLBACK_BETA,
      "anthropic-dangerous-direct-browser-access": "true"
    };
  }

  function parseResponse(json) {
    if (!json || json.stop_reason === "refusal") return { refusal: true, data: null };
    const block = (json.content || []).find(b => b.type === "text");
    if (!block) return { refusal: false, data: null };
    try {
      const data = JSON.parse(block.text);
      return { refusal: false, data: data && typeof data === "object" ? data : null };
    } catch (e) {
      return { refusal: false, data: null };
    }
  }

  function isValidSection(kind, value) {
    if (kind === "list") {
      if (!Array.isArray(value) || !value.length) return false;
      if (value.some(v => typeof v !== "string" || !v.trim())) return false;
    } else if (typeof value !== "string" || !value.trim()) {
      return false;
    }
    return findBannedWords(value).length === 0;
  }

  CIV.claude = {
    MODEL, API_URL, NOTICE_ALL, NOTICE_SOME, SECTIONS,
    sectionKeys, findBannedWords, buildSchema, buildRequest, buildHeaders, parseResponse, isValidSection
  };
})(window.CIV = window.CIV || {});
```

- [ ] **Step 4: Run to verify**

Run: `node tests/run-node.js`
Expected: all `claude:` tests PASS **except** `claude: every fallback section exists and is clean`, which fails with `Cannot read properties of undefined (reading 'map')` until `CIV.reports` exists (Task 6).

- [ ] **Step 5: Commit**

```bash
git add engine/claude.js tests/claude.test.js
git commit -m "feat: add Claude request builder, parser and banned-word check"
```

---

### Task 5: Claude client — generateNarrative with retry and fallback

**Files:**
- Create: `tests/narrative.test.js`
- Modify: `engine/claude.js` (add `generateNarrative`, update the export)

- [ ] **Step 1: Write the failing test**

Create `tests/narrative.test.js`:

```js
(function () {
  // responses: array of { status, body } or Error. The last entry repeats if called more times.
  function fakeFetch(responses) {
    const calls = [];
    const fn = async function (url, init) {
      calls.push({ url, init });
      const r = responses[Math.min(calls.length - 1, responses.length - 1)];
      if (r instanceof Error) throw r;
      const status = r.status || 200;
      return { ok: status >= 200 && status < 300, status, json: async () => r.body };
    };
    fn.calls = calls;
    return fn;
  }

  function msg(payload, stopReason) {
    return {
      body: {
        stop_reason: stopReason || "end_turn",
        content: [
          { type: "thinking", thinking: "" },
          { type: "text", text: typeof payload === "string" ? payload : JSON.stringify(payload) }
        ]
      }
    };
  }

  const company = () => CIV.data.getCompany("sunpeak-solar");
  const scores = () => CIV.score.scoreCompany(company());
  const GOOD_PE = { exposureSummary: "Live summary text.", managementQuestions: ["Q1?", "Q2?", "Q3?"] };

  function gen(fetchImpl, apiKey) {
    return CIV.claude.generateNarrative({
      reportType: "peMemo", company: company(), scores: scores(),
      apiKey: apiKey === undefined ? "sk-test" : apiKey, fetchImpl
    });
  }

  T.test("narrative: no key → all fallback, no network call", async () => {
    const f = fakeFetch([msg(GOOD_PE)]);
    const r = await gen(f, "");
    T.assertEqual(r.source, "fallback");
    T.assertEqual(r.notice, CIV.claude.NOTICE_ALL);
    T.assertEqual(f.calls.length, 0);
    T.assertEqual(r.sections.exposureSummary, company().fallback.peMemo.exposureSummary);
  });

  T.test("narrative: valid response → live sections, sends key and body", async () => {
    const f = fakeFetch([msg(GOOD_PE)]);
    const r = await gen(f);
    T.assertEqual(r.source, "live");
    T.assertEqual(r.notice, null);
    T.assertEqual(r.sections.exposureSummary, "Live summary text.");
    T.assertEqual(f.calls.length, 1);
    T.assertEqual(f.calls[0].url, CIV.claude.API_URL);
    T.assertEqual(f.calls[0].init.headers["x-api-key"], "sk-test");
    T.assertEqual(JSON.parse(f.calls[0].init.body).model, "claude-opus-5-5");
  });

  T.test("narrative: HTTP 429 → all fallback", async () => {
    const r = await gen(fakeFetch([{ status: 429, body: {} }]));
    T.assertEqual(r.source, "fallback");
    T.assertEqual(r.reason, "API error 429");
  });

  T.test("narrative: network error → all fallback", async () => {
    const r = await gen(fakeFetch([new Error("offline")]));
    T.assertEqual(r.source, "fallback");
    T.assertEqual(r.reason, "network error");
  });

  T.test("narrative: refusal → all fallback without retry", async () => {
    const f = fakeFetch([msg("", "refusal")]);
    const r = await gen(f);
    T.assertEqual(r.source, "fallback");
    T.assertEqual(f.calls.length, 1);
  });

  T.test("narrative: invalid JSON retries once then succeeds", async () => {
    const f = fakeFetch([msg("not json"), msg(GOOD_PE)]);
    const r = await gen(f);
    T.assertEqual(f.calls.length, 2);
    T.assertEqual(r.source, "live");
  });

  T.test("narrative: invalid JSON twice → all fallback", async () => {
    const f = fakeFetch([msg("not json")]);
    const r = await gen(f);
    T.assertEqual(f.calls.length, 2);
    T.assertEqual(r.source, "fallback");
  });

  T.test("narrative: banned word twice → only that section falls back", async () => {
    const f = fakeFetch([msg({ exposureSummary: "This is a violation.", managementQuestions: ["Q1?", "Q2?"] })]);
    const r = await gen(f);
    T.assertEqual(f.calls.length, 2);
    T.assertEqual(r.source, "mixed");
    T.assertEqual(r.notice, CIV.claude.NOTICE_SOME);
    T.assertEqual(r.sections.exposureSummary, company().fallback.peMemo.exposureSummary);
    T.assertEqual(r.sections.managementQuestions.join("|"), "Q1?|Q2?");
  });

  T.test("narrative: missing section is filled from the retry", async () => {
    const f = fakeFetch([msg({ exposureSummary: "First.", managementQuestions: [] }), msg(GOOD_PE)]);
    const r = await gen(f);
    T.assertEqual(f.calls.length, 2);
    T.assertEqual(r.source, "live");
    T.assertEqual(r.sections.exposureSummary, "First.");
    T.assertEqual(r.sections.managementQuestions.length, 3);
  });
})();
```

- [ ] **Step 2: Run to verify it fails**

Run: `node tests/run-node.js`
Expected: all `narrative:` tests FAIL with `CIV.claude.generateNarrative is not a function`.

- [ ] **Step 3: Implement generateNarrative**

In `engine/claude.js`, replace this block:

```js
  CIV.claude = {
    MODEL, API_URL, NOTICE_ALL, NOTICE_SOME, SECTIONS,
    sectionKeys, findBannedWords, buildSchema, buildRequest, buildHeaders, parseResponse, isValidSection
  };
```

with:

```js
  function pickSections(source, specs) {
    const out = {};
    for (const s of specs) out[s.key] = source[s.key];
    return out;
  }

  // Spec §8: no key / HTTP error / network error / refusal → all fallback.
  // Invalid JSON, missing section or banned word → retry once, then fallback per section.
  async function generateNarrative(opts) {
    const specs = SECTIONS[opts.reportType];
    const fallback = opts.company.fallback[opts.reportType];
    const allFallback = reason => ({ sections: pickSections(fallback, specs), source: "fallback", notice: NOTICE_ALL, reason });

    if (!opts.apiKey) return allFallback("no API key");
    const doFetch = opts.fetchImpl || ((url, init) => window.fetch(url, init));

    const live = {};
    for (let attempt = 0; attempt < 2; attempt++) {
      let json;
      try {
        const res = await doFetch(API_URL, {
          method: "POST",
          headers: buildHeaders(opts.apiKey),
          body: JSON.stringify(buildRequest(opts.reportType, opts.company, opts.scores))
        });
        if (!res.ok) return allFallback("API error " + res.status);
        json = await res.json();
      } catch (e) {
        return allFallback("network error");
      }
      const parsed = parseResponse(json);
      if (parsed.refusal) return allFallback("refusal");
      if (parsed.data) {
        for (const s of specs) {
          if (!(s.key in live) && isValidSection(s.kind, parsed.data[s.key])) live[s.key] = parsed.data[s.key];
        }
      }
      if (specs.every(s => s.key in live)) break;
    }

    const sections = {};
    let fellBack = 0;
    for (const s of specs) {
      if (s.key in live) sections[s.key] = live[s.key];
      else { sections[s.key] = fallback[s.key]; fellBack++; }
    }
    if (fellBack === 0) return { sections, source: "live", notice: null, reason: "live" };
    if (fellBack === specs.length) return { sections, source: "fallback", notice: NOTICE_ALL, reason: "invalid output after retry" };
    return { sections, source: "mixed", notice: NOTICE_SOME, reason: "some sections failed checks" };
  }

  CIV.claude = {
    MODEL, API_URL, NOTICE_ALL, NOTICE_SOME, SECTIONS,
    sectionKeys, findBannedWords, buildSchema, buildRequest, buildHeaders, parseResponse, isValidSection,
    generateNarrative
  };
```

- [ ] **Step 4: Run to verify it passes**

Run: `node tests/run-node.js`
Expected: all `narrative:` tests PASS. Only `claude: every fallback section exists and is clean` still fails (needs `CIV.reports`, Task 6).

- [ ] **Step 5: Commit**

```bash
git add engine/claude.js tests/narrative.test.js
git commit -m "feat: add narrative generation with retry and fallback"
```

---

### Task 6: Shared template helpers and stylesheet

**Files:**
- Create: `tests/helpers.js`
- Create: `tests/common.test.js`
- Create: `templates/common.js`
- Create: `styles/report.css`

- [ ] **Step 1: Write the shared test helpers**

Create `tests/helpers.js`:

```js
(function (root) {
  function stripTags(s) {
    return s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  }

  function sectionsOf(html) {
    const out = [];
    const re = /<section[^>]*>([\s\S]*?)<\/section>/g;
    let m;
    while ((m = re.exec(html))) out.push(m[1]);
    return out;
  }

  const FIXED_DATE = new Date("2026-12-02T12:00:00Z");

  function contextFor(company, reportType, narrative) {
    return {
      company,
      scores: CIV.score.scoreCompany(company),
      narrative: narrative || company.fallback[reportType],
      meta: CIV.ui.makeMeta("TST", company.id, FIXED_DATE),
      notice: null,
      allCompanies: CIV.data.getCompanies()
    };
  }

  // Spec §9 tests 2 and 4: renders for all 6 companies with fallback text,
  // no empty sections, and the footer text is present.
  function checkReport(reportType) {
    for (const company of CIV.data.getCompanies()) {
      const ctx = contextFor(company, reportType);
      const html = CIV.templates[reportType](ctx);
      const label = company.id + "/" + reportType;
      const sections = sectionsOf(html);
      T.assert(sections.length >= 3, label + ": expected at least 3 sections, got " + sections.length);
      for (const inner of sections) {
        const heading = stripTags((inner.match(/<h2>([\s\S]*?)<\/h2>/) || ["", ""])[1]);
        const body = stripTags(inner.replace(/<h2>[\s\S]*?<\/h2>/, ""));
        T.assert(body.length > 0, label + ": section '" + heading + "' is empty");
      }
      T.assert(!html.includes("ai-loading"), label + ": loading placeholder left in report");
      T.assert(!/undefined|NaN/.test(html), label + ": 'undefined' or 'NaN' in output");
      T.assert(html.includes(CIV.ui.footerText(ctx.meta)), label + ": footer text missing");
    }
  }

  root.TH = { stripTags, sectionsOf, contextFor, checkReport, FIXED_DATE };
})(window);
```

- [ ] **Step 2: Write the failing test**

Create `tests/common.test.js`:

```js
(function () {
  T.test("common: report registry lists the four reports", () => {
    T.assertEqual(CIV.reports.map(r => r.type).join(","), "snapshot,caseAssessment,signalCard,peMemo");
  });

  T.test("common: esc escapes HTML", () => {
    T.assertEqual(CIV.ui.esc("Halvorsen & Pike <b>\"x\"</b>"), "Halvorsen &amp; Pike &lt;b&gt;&quot;x&quot;&lt;/b&gt;");
  });

  T.test("common: money formats dollars and handles null", () => {
    T.assertEqual(CIV.ui.money(85000), "$85,000");
    T.assertEqual(CIV.ui.money(null), "—");
  });

  T.test("common: makeMeta builds id, version and date", () => {
    const m = CIV.ui.makeMeta("SNP", "sunpeak-solar", TH.FIXED_DATE);
    T.assertEqual(m.reportId, "CIV-SNP-SUNPEAK-20261202");
    T.assertEqual(m.version, "0.1");
    T.assertEqual(m.date, "2026-12-02");
  });

  T.test("common: footer text matches spec §5", () => {
    const m = CIV.ui.makeMeta("SNP", "sunpeak-solar", TH.FIXED_DATE);
    T.assertEqual(CIV.ui.footerText(m),
      "SAMPLE DATA — fictional companies · Not legal advice · Report CIV-SNP-SUNPEAK-20261202 · v0.1 · 2026-12-02");
  });

  T.test("common: narrative renders loading, paragraphs and lists", () => {
    T.assert(CIV.ui.narrative(null).includes("ai-loading"));
    T.assertEqual((CIV.ui.narrative("a\nb").match(/<p>/g) || []).length, 2);
    T.assertEqual((CIV.ui.narrative(["x", "y", "z"]).match(/<li>/g) || []).length, 3);
  });

  T.test("common: cases table shows an empty message when there are no suits", () => {
    T.assert(CIV.ui.casesTable([]).includes("No suits on record."));
  });

  T.test("common: shell shows notice only when given, and the footer", () => {
    const ctx = TH.contextFor(CIV.data.getCompany("sunpeak-solar"), "snapshot");
    T.assert(!CIV.ui.shell("Title", ctx, "<p>x</p>").includes('class="notice"'));
    ctx.notice = "Pre-written text";
    const html = CIV.ui.shell("Title", ctx, "<p>x</p>");
    T.assert(html.includes('class="notice"'));
    T.assert(html.includes(CIV.ui.footerText(ctx.meta)));
  });
})();
```

- [ ] **Step 3: Run to verify it fails**

Run: `node tests/run-node.js`
Expected: all `common:` tests FAIL (`CIV.reports` / `CIV.ui` undefined).

- [ ] **Step 4: Implement the helpers**

Create `templates/common.js`:

```js
// Report registry and HTML helpers shared by the four templates.
(function (CIV) {
  CIV.reports = [
    { type: "snapshot", label: "Defendant Snapshot", code: "SNP", audience: "Litigator, prospecting" },
    { type: "caseAssessment", label: "Case Assessment", code: "CAS", audience: "Litigator, hired" },
    { type: "signalCard", label: "Signal Card", code: "SIG", audience: "Insurer / MGA" },
    { type: "peMemo", label: "PE Diligence Memo", code: "PEM", audience: "Private equity" }
  ];
  CIV.templates = CIV.templates || {};

  const VERSION = "0.1";

  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function money(n) {
    return n == null ? "—" : "$" + Number(n).toLocaleString("en-US");
  }

  function levelBadge(level) {
    return '<span class="level level-' + esc(level).toLowerCase() + '">' + esc(level) + "</span>";
  }

  function section(title, inner) {
    return "<section><h2>" + esc(title) + "</h2>" + inner + "</section>";
  }

  function narrative(value) {
    if (value == null) return '<div class="ai-loading">Writing this section…</div>';
    if (Array.isArray(value)) return '<ul class="ai">' + value.map(v => "<li>" + esc(v) + "</li>").join("") + "</ul>";
    return '<div class="ai">' + String(value).split("\n").filter(s => s.trim())
      .map(s => "<p>" + esc(s) + "</p>").join("") + "</div>";
  }

  function factsTable(c) {
    const rows = [["Industry", c.industry], ["State", c.state], ["Employees", c.employees],
      ["Revenue", c.revenueBand], ["Website", c.website]];
    return '<table class="facts">' + rows.map(r => "<tr><th>" + r[0] + "</th><td>" + esc(r[1]) + "</td></tr>").join("") + "</table>";
  }

  function sortedCases(cases) {
    return cases.slice().sort((a, b) => b.filed.localeCompare(a.filed));
  }

  function casesTable(cases) {
    if (!cases.length) return '<p class="empty">No suits on record.</p>';
    const rows = sortedCases(cases).map(k =>
      "<tr><td>" + esc(k.filed) + "</td><td>" + esc(k.court) + "</td><td>" + esc(k.claimType) +
      "</td><td>" + esc(k.plaintiffFirm) + "</td><td>" + esc(k.status) + "</td><td>" + money(k.outcomeUsd) + "</td></tr>");
    return '<table class="cases"><thead><tr><th>Filed</th><th>Court</th><th>Claim</th><th>Plaintiff firm</th>' +
      "<th>Status</th><th>Outcome</th></tr></thead><tbody>" + rows.join("") + "</tbody></table>";
  }

  function factorTable(factors) {
    return '<table class="factors"><thead><tr><th>Factor</th><th>Level</th><th>Reason</th></tr></thead><tbody>' +
      factors.map(f => "<tr><td>" + esc(f.name) + "</td><td>" + levelBadge(f.level) + "</td><td>" + esc(f.reason) + "</td></tr>").join("") +
      "</tbody></table>";
  }

  function footerText(meta) {
    return "SAMPLE DATA — fictional companies · Not legal advice · Report " + meta.reportId +
      " · v" + meta.version + " · " + meta.date;
  }

  function makeMeta(code, companyId, date) {
    const d = date.toISOString().slice(0, 10);
    return {
      reportId: "CIV-" + code + "-" + companyId.split("-")[0].toUpperCase() + "-" + d.replace(/-/g, ""),
      version: VERSION,
      date: d
    };
  }

  function shell(title, ctx, body) {
    const c = ctx.company;
    return '<article class="report">' +
      (ctx.notice ? '<div class="notice">' + esc(ctx.notice) + "</div>" : "") +
      '<header class="report-head"><div class="brand">Comply iV</div>' +
      "<h1>" + esc(title) + "</h1>" +
      '<div class="sub">' + esc(c.name) + " · " + esc(c.industry) + " · " + esc(c.state) + "</div></header>" +
      body +
      '<footer class="report-foot">' + esc(footerText(ctx.meta)) + "</footer>" +
      "</article>";
  }

  CIV.ui = { esc, money, levelBadge, section, narrative, factsTable, sortedCases, casesTable,
    factorTable, footerText, makeMeta, shell };
})(window.CIV = window.CIV || {});
```

- [ ] **Step 5: Write the stylesheet**

Create `styles/report.css`:

```css
:root {
  --navy: #0b2545;
  --ink: #1d2433;
  --muted: #5b6577;
  --line: #d9dee7;
  --paper: #ffffff;
  --bg: #f3f5f8;
  --elevated: #b42318;
  --watch: #b54708;
  --clear: #067647;
}

* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--ink);
  font: 14px/1.5 -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }

/* Controls (screen only) */
.controls { max-width: 900px; margin: 0 auto; padding: 20px 24px 8px; }
.controls h1 { font-size: 20px; color: var(--navy); margin: 0 0 12px; }
.controls h1 small { font-weight: 400; color: var(--muted); font-size: 13px; }
.controls form { display: flex; flex-wrap: wrap; gap: 12px; align-items: end; }
.controls label { display: flex; flex-direction: column; font-size: 12px; color: var(--muted); gap: 4px; }
.controls select, .controls input { font: inherit; padding: 6px 8px; border: 1px solid var(--line); border-radius: 6px; min-width: 220px; }
.controls button { font: inherit; padding: 7px 14px; border-radius: 6px; border: 1px solid var(--navy); background: var(--navy); color: #fff; cursor: pointer; }
.controls button[type="button"] { background: #fff; color: var(--navy); }
.controls details { margin-top: 12px; }
.controls .hint, #key-status, #status { color: var(--muted); font-size: 12px; }

/* Report */
#report { padding: 8px 24px 40px; }
.report { max-width: 8.5in; margin: 0 auto; background: var(--paper); padding: 0.6in 0.7in;
  box-shadow: 0 1px 3px rgba(0,0,0,.08); }
.notice { background: #fffaeb; border: 1px solid #fedf89; color: #7a2e0e; padding: 8px 12px; border-radius: 6px; margin-bottom: 16px; font-size: 13px; }
.report-head { border-bottom: 3px solid var(--navy); padding-bottom: 10px; margin-bottom: 16px; }
.brand { font-weight: 700; letter-spacing: .08em; text-transform: uppercase; font-size: 11px; color: var(--navy); }
.report h1 { margin: 4px 0 2px; font-size: 22px; color: var(--navy); }
.sub { color: var(--muted); }
.report section { margin: 0 0 16px; break-inside: avoid-page; }
.report h2 { font-size: 13px; text-transform: uppercase; letter-spacing: .05em; color: var(--navy);
  border-bottom: 1px solid var(--line); padding-bottom: 3px; margin: 0 0 8px; }
.report p { margin: 0 0 6px; }
.report ul { margin: 0; padding-left: 18px; }

table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
th, td { text-align: left; padding: 4px 6px; border-bottom: 1px solid var(--line); vertical-align: top; }
thead th { color: var(--muted); font-weight: 600; }
table.facts th { width: 120px; color: var(--muted); font-weight: 600; }
.empty { color: var(--muted); font-style: italic; }
.small { color: var(--muted); font-size: 12px; }

.level { display: inline-block; padding: 1px 8px; border-radius: 999px; font-weight: 600; font-size: 12px; color: #fff; }
.level-elevated { background: var(--elevated); }
.level-watch { background: var(--watch); }
.level-clear { background: var(--clear); }
.level-big { font-size: 16px; padding: 3px 14px; }
.compare { display: flex; gap: 24px; align-items: center; }
.compare div { text-align: center; }
.compare .label { display: block; color: var(--muted); font-size: 12px; margin-bottom: 4px; }

.ai-loading { color: var(--muted); font-style: italic; padding: 6px 0; animation: pulse 1.2s ease-in-out infinite; }
@keyframes pulse { 50% { opacity: .4; } }

.report-foot { margin-top: 24px; padding-top: 6px; border-top: 1px solid var(--line); color: var(--muted); font-size: 10px; }

/* Print */
@page { size: Letter; margin: 0.6in 0.6in 0.8in; }
@media print {
  body { background: #fff; font-size: 12px; }
  .controls, .notice, .no-print { display: none !important; }
  #report { padding: 0; }
  .report { box-shadow: none; padding: 0; max-width: none; }
  .report-foot { position: fixed; bottom: -0.5in; left: 0; right: 0; border-top: 1px solid var(--line); margin: 0; }
  .ai-loading { animation: none; }
  .level { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}
```

- [ ] **Step 6: Run to verify it passes**

Run: `node tests/run-node.js`
Expected: all `common:` tests PASS, and `claude: every fallback section exists and is clean` now PASSES too. `0 failed`.

- [ ] **Step 7: Commit**

```bash
git add templates/common.js styles/report.css tests/helpers.js tests/common.test.js
git commit -m "feat: add shared report helpers and stylesheet"
```

---

### Task 7: Defendant Snapshot and Signal Card templates

**Files:**
- Create: `tests/snapshot.test.js`, `tests/signal-card.test.js`
- Create: `templates/snapshot.js`, `templates/signal-card.js`

- [ ] **Step 1: Write the failing tests**

Create `tests/snapshot.test.js`:

```js
(function () {
  T.test("snapshot: renders for all companies with fallback text and footer", () => {
    TH.checkReport("snapshot");
  });

  T.test("snapshot: shows overall level and suits", () => {
    const html = CIV.templates.snapshot(TH.contextFor(CIV.data.getCompany("sunpeak-solar"), "snapshot"));
    T.assert(html.includes("level-elevated"), "overall badge missing");
    T.assert(html.includes("Halvorsen &amp; Pike LLP"), "suits table missing");
    T.assert(html.includes("Defendant Snapshot"));
  });

  T.test("snapshot: loading state when narrative is pending", () => {
    const html = CIV.templates.snapshot(TH.contextFor(CIV.data.getCompany("sunpeak-solar"), "snapshot", { summary: null }));
    T.assert(html.includes("ai-loading"));
  });
})();
```

Create `tests/signal-card.test.js`:

```js
(function () {
  T.test("signalCard: renders for all companies with fallback text and footer", () => {
    TH.checkReport("signalCard");
  });

  T.test("signalCard: shows level now versus at bind", () => {
    const up = CIV.templates.signalCard(TH.contextFor(CIV.data.getCompany("sunpeak-solar"), "signalCard"));
    T.assert(up.includes("Up from Watch at bind"), "SunPeak should be up from Watch");
    const same = CIV.templates.signalCard(TH.contextFor(CIV.data.getCompany("tallyfold-software"), "signalCard"));
    T.assert(same.includes("Unchanged since bind"), "Tallyfold should be unchanged");
  });

  T.test("signalCard: includes the factor breakdown", () => {
    const html = CIV.templates.signalCard(TH.contextFor(CIV.data.getCompany("harborline-insurance"), "signalCard"));
    for (const name of ["Suit frequency", "Recency", "Plaintiff firm", "Public signals"]) {
      T.assert(html.includes(name), name + " missing");
    }
  });
})();
```

- [ ] **Step 2: Run to verify they fail**

Run: `node tests/run-node.js`
Expected: `snapshot:` and `signalCard:` tests FAIL with `CIV.templates.snapshot is not a function` / `CIV.templates.signalCard is not a function`.

- [ ] **Step 3: Implement the Snapshot template**

Create `templates/snapshot.js`:

```js
// Defendant Snapshot — litigator, prospecting. Max 1 page.
(function (CIV) {
  const U = CIV.ui;

  CIV.templates.snapshot = function (ctx) {
    const c = ctx.company;
    const recent = U.sortedCases(c.cases).slice(0, 5);
    const body =
      U.section("Company", U.factsTable(c)) +
      U.section("Overall signal level",
        "<p>" + U.levelBadge(ctx.scores.overall) + "</p>" +
        '<ul class="small">' + ctx.scores.factors.map(f => "<li>" + U.esc(f.name) + ": " + U.esc(f.reason) + "</li>").join("") + "</ul>") +
      U.section("Recent suits", U.casesTable(recent)) +
      U.section("Summary", U.narrative(ctx.narrative.summary));
    return U.shell("Defendant Snapshot", ctx, body);
  };
})(window.CIV = window.CIV || {});
```

- [ ] **Step 4: Implement the Signal Card template**

Create `templates/signal-card.js`:

```js
// Signal Card — insurer / MGA. Max 2 pages.
(function (CIV) {
  const U = CIV.ui;

  function changeText(prior, now) {
    const diff = CIV.score.RANK[now] - CIV.score.RANK[prior];
    if (diff > 0) return "Up from " + prior + " at bind";
    if (diff < 0) return "Down from " + prior + " at bind";
    return "Unchanged since bind";
  }

  CIV.templates.signalCard = function (ctx) {
    const c = ctx.company;
    const now = ctx.scores.overall;
    const compare =
      '<div class="compare">' +
      '<div><span class="label">At bind (' + U.esc(c.boundDate) + ")</span>" + U.levelBadge(c.priorLevel).replace('class="level', 'class="level level-big') + "</div>" +
      '<div><span class="label">Now</span>' + U.levelBadge(now).replace('class="level', 'class="level level-big') + "</div>" +
      "<div><strong>" + U.esc(changeText(c.priorLevel, now)) + "</strong></div>" +
      "</div>";
    const body =
      U.section("Level now vs. at bind", compare) +
      U.section("Factor breakdown", U.factorTable(ctx.scores.factors)) +
      U.section("Underwriter note", U.narrative(ctx.narrative.underwriterNote));
    return U.shell("Signal Card", ctx, body);
  };
})(window.CIV = window.CIV || {});
```

- [ ] **Step 5: Run to verify they pass**

Run: `node tests/run-node.js`
Expected: all `snapshot:` and `signalCard:` tests PASS, `0 failed`.

- [ ] **Step 6: Commit**

```bash
git add templates/snapshot.js templates/signal-card.js tests/snapshot.test.js tests/signal-card.test.js
git commit -m "feat: add Defendant Snapshot and Signal Card templates"
```

---

### Task 8: Case Assessment and PE Diligence Memo templates

**Files:**
- Create: `tests/case-assessment.test.js`, `tests/pe-memo.test.js`
- Create: `templates/case-assessment.js`, `templates/pe-memo.js`

- [ ] **Step 1: Write the failing tests**

Create `tests/case-assessment.test.js`:

```js
(function () {
  T.test("caseAssessment: renders for all companies with fallback text and footer", () => {
    TH.checkReport("caseAssessment");
  });

  T.test("caseAssessment: has fee bands, outcome odds and appendix", () => {
    const html = CIV.templates.caseAssessment(TH.contextFor(CIV.data.getCompany("meridian-recovery"), "caseAssessment"));
    T.assert(html.includes("Through class certification"), "fee bands missing");
    T.assert(html.includes("Outcome odds"), "outcome odds missing");
    T.assert(html.includes("$150,000"), "median severity missing");
    T.assert(html.includes("Appendix"), "appendix missing");
  });

  T.test("caseAssessment: outcome mix pools closed cases of the same claim types", () => {
    const mix = CIV.templates.caseAssessment.outcomeMix(
      CIV.data.getCompany("harborline-insurance"), CIV.data.getCompanies());
    // Closed Text cases in the sample: SunPeak (Settled) and Harborline (Settled).
    T.assertEqual(mix.n, 2);
    T.assertEqual(mix.rows.find(r => r.status === "Settled").pct, 100);
  });
})();
```

Create `tests/pe-memo.test.js`:

```js
(function () {
  T.test("peMemo: renders for all companies with fallback text and footer", () => {
    TH.checkReport("peMemo");
  });

  T.test("peMemo: expected cost uses open suits × severity", () => {
    // SunPeak: 1 open suit, severity 25,000 / 95,000 / 450,000.
    const html = CIV.templates.peMemo(TH.contextFor(CIV.data.getCompany("sunpeak-solar"), "peMemo"));
    T.assert(html.includes("$25,000") && html.includes("$95,000") && html.includes("$450,000"), "cost range missing");
    T.assert(html.includes("1 open suit"), "open suit count missing");
  });

  T.test("peMemo: no open suits shows per-suit range and base rate", () => {
    const html = CIV.templates.peMemo(TH.contextFor(CIV.data.getCompany("tallyfold-software"), "peMemo"));
    T.assert(html.includes("No open suits"), "no-open text missing");
    T.assert(html.includes("0.9 suits per 1,000 firms"), "base rate missing");
  });

  T.test("peMemo: R&W notes follow the overall level", () => {
    const el = CIV.templates.peMemo(TH.contextFor(CIV.data.getCompany("sunpeak-solar"), "peMemo"));
    T.assert(el.includes("specific TCPA indemnity"), "Elevated R&W text missing");
    const cl = CIV.templates.peMemo(TH.contextFor(CIV.data.getCompany("cobblestone-market"), "peMemo"));
    T.assert(cl.includes("Standard compliance reps"), "Clear R&W text missing");
  });

  T.test("peMemo: management questions render as a list", () => {
    const html = CIV.templates.peMemo(TH.contextFor(CIV.data.getCompany("sunpeak-solar"), "peMemo"));
    T.assertEqual((html.match(/<li>/g) || []).length >= 5, true);
  });
})();
```

- [ ] **Step 2: Run to verify they fail**

Run: `node tests/run-node.js`
Expected: `caseAssessment:` and `peMemo:` tests FAIL with `... is not a function` / `Cannot read properties of undefined`.

- [ ] **Step 3: Implement the Case Assessment template**

Create `templates/case-assessment.js`:

```js
// Case Assessment — litigator, hired. Max 12 pages.
(function (CIV) {
  const U = CIV.ui;

  const FEE_BANDS = [
    ["Early motion to dismiss or compel arbitration", "$40,000 – $90,000"],
    ["Through class certification", "$150,000 – $400,000"],
    ["Through trial", "$500,000 – $1,200,000"]
  ];

  // Closed cases across all sample companies with the same claim types as this company
  // (all closed cases if the company has none).
  function outcomeMix(company, allCompanies) {
    const types = new Set(company.cases.map(k => k.claimType));
    const pool = [];
    for (const co of allCompanies) {
      for (const k of co.cases) {
        if (k.status !== "Open" && (types.size === 0 || types.has(k.claimType))) pool.push(k);
      }
    }
    const rows = ["Settled", "Dismissed", "Judgment"].map(status => {
      const count = pool.filter(k => k.status === status).length;
      return { status, count, pct: pool.length ? Math.round((100 * count) / pool.length) : 0 };
    });
    return { n: pool.length, rows };
  }

  function historyBlock(c) {
    if (!c.cases.length) {
      return '<p class="empty">No suits on record.</p><p class="small">' +
        U.esc(CIV.score.scoreCompany(c).factors[0].reason) + "</p>";
    }
    const byType = {};
    for (const k of c.cases) byType[k.claimType] = (byType[k.claimType] || 0) + 1;
    const open = c.cases.filter(k => k.status === "Open").length;
    const paid = c.cases.reduce((sum, k) => sum + (k.outcomeUsd || 0), 0);
    return "<p>" + c.cases.length + " suit(s) on record, " + open + " open. Total paid in settlements and judgments: " +
      U.money(paid) + ".</p>" +
      '<table><thead><tr><th>Claim type</th><th>Suits</th></tr></thead><tbody>' +
      Object.keys(byType).map(t => "<tr><td>" + U.esc(t) + "</td><td>" + byType[t] + "</td></tr>").join("") +
      "</tbody></table>";
  }

  function oddsBlock(c, all) {
    const mix = outcomeMix(c, all);
    const s = c.severity;
    return '<p class="small">Based on ' + mix.n + " closed sample case(s) with similar claim types.</p>" +
      '<table><thead><tr><th>Outcome</th><th>Cases</th><th>Share</th></tr></thead><tbody>' +
      mix.rows.map(r => "<tr><td>" + r.status + "</td><td>" + r.count + "</td><td>" + r.pct + "%</td></tr>").join("") +
      "</tbody></table>" +
      "<p>Severity range for similar claims: low " + U.money(s.lowUsd) + ", median " + U.money(s.medianUsd) +
      ", high " + U.money(s.highUsd) + ".</p>";
  }

  function feeBlock() {
    return '<table><thead><tr><th>Stage</th><th>Defense fees</th></tr></thead><tbody>' +
      FEE_BANDS.map(b => "<tr><td>" + b[0] + "</td><td>" + b[1] + "</td></tr>").join("") +
      '</tbody></table><p class="small">Illustrative ranges for sample purposes.</p>';
  }

  function caseAssessment(ctx) {
    const c = ctx.company;
    const body =
      U.section("Company", U.factsTable(c) + "<p>Overall signal level: " + U.levelBadge(ctx.scores.overall) + "</p>") +
      U.section("Case history", historyBlock(c)) +
      U.section("Plaintiff firm playbook", U.narrative(ctx.narrative.plaintiffPlaybook)) +
      U.section("Outcome odds from similar cases", oddsBlock(c, ctx.allCompanies)) +
      U.section("Fee bands", feeBlock()) +
      U.section("Defense angles", U.narrative(ctx.narrative.defenseAngles)) +
      U.section("Appendix: cases on record", U.casesTable(c.cases));
    return U.shell("Case Assessment", ctx, body);
  }

  caseAssessment.outcomeMix = outcomeMix;
  CIV.templates.caseAssessment = caseAssessment;
})(window.CIV = window.CIV || {});
```

- [ ] **Step 4: Implement the PE Diligence Memo template**

Create `templates/pe-memo.js`:

```js
// PE Diligence Memo — private equity. Max 5 pages.
(function (CIV) {
  const U = CIV.ui;

  const RW_NOTES = {
    Elevated: "Signals are Elevated. Buyers commonly ask for a specific TCPA indemnity, a longer survival period for compliance reps, and a review of consent records before signing. Confirm with deal counsel.",
    Watch: "Signals are at Watch. Consider a targeted compliance rep on calling and texting practices and a disclosure schedule listing open and recent suits. Confirm with deal counsel.",
    Clear: "Signals are Clear. Standard compliance reps are usually enough; ask for a short disclosure of any calling or texting programs. Confirm with deal counsel."
  };

  function historyBlock(c) {
    const paid = c.cases.reduce((sum, k) => sum + (k.outcomeUsd || 0), 0);
    return U.casesTable(c.cases) +
      (c.cases.length ? "<p>Total paid in settlements and judgments: " + U.money(paid) + ".</p>" : "");
  }

  function costBlock(c) {
    const s = c.severity;
    const open = c.cases.filter(k => k.status === "Open").length;
    const mult = open || 1;
    const intro = open
      ? "<p>Based on " + open + " open suit" + (open === 1 ? "" : "s") + " and the severity range for similar claims.</p>"
      : "<p>No open suits. Range shown is per new suit.</p>";
    return intro +
      '<table><thead><tr><th>Low</th><th>Median</th><th>High</th></tr></thead><tbody><tr>' +
      "<td>" + U.money(s.lowUsd * mult) + "</td><td>" + U.money(s.medianUsd * mult) + "</td><td>" + U.money(s.highUsd * mult) + "</td>" +
      "</tr></tbody></table>" +
      '<p class="small">Industry base rate: ' + c.baseRate.industrySuitsPer1000Firms + " suits per 1,000 firms.</p>";
  }

  CIV.templates.peMemo = function (ctx) {
    const c = ctx.company;
    const body =
      U.section("Exposure summary", "<p>Overall signal level: " + U.levelBadge(ctx.scores.overall) + "</p>" +
        U.narrative(ctx.narrative.exposureSummary)) +
      U.section("Litigation history", historyBlock(c)) +
      U.section("Expected cost range", costBlock(c)) +
      U.section("Questions for management", U.narrative(ctx.narrative.managementQuestions)) +
      U.section("R&W notes", "<p>" + U.esc(RW_NOTES[ctx.scores.overall]) + "</p>");
    return U.shell("PE Diligence Memo", ctx, body);
  };
})(window.CIV = window.CIV || {});
```

- [ ] **Step 5: Run to verify they pass**

Run: `node tests/run-node.js`
Expected: all `caseAssessment:` and `peMemo:` tests PASS, `0 failed`.

- [ ] **Step 6: Commit**

```bash
git add templates/case-assessment.js templates/pe-memo.js tests/case-assessment.test.js tests/pe-memo.test.js
git commit -m "feat: add Case Assessment and PE Diligence Memo templates"
```

---

### Task 9: Render orchestration

**Files:**
- Create: `tests/render.test.js`
- Create: `engine/render.js`

- [ ] **Step 1: Write the failing test**

Create `tests/render.test.js`:

```js
(function () {
  function fakeContainer() {
    const c = { history: [] };
    let html = "";
    Object.defineProperty(c, "innerHTML", {
      get: () => html,
      set: v => { html = v; c.history.push(v); }
    });
    return c;
  }

  T.test("render: no key → loading first, then fallback with notice and footer", async () => {
    const el = fakeContainer();
    const result = await CIV.render.generate(el, { companyId: "sunpeak-solar", reportType: "snapshot", apiKey: "" });
    T.assertEqual(result.source, "fallback");
    T.assertEqual(el.history.length, 2);
    T.assert(el.history[0].includes("ai-loading"), "first render should show loading state");
    T.assert(el.innerHTML.includes('class="notice"'), "notice missing");
    T.assert(el.innerHTML.includes("SAMPLE DATA — fictional companies"), "footer missing");
    T.assert(!el.innerHTML.includes("ai-loading"), "loading state left behind");
  });

  T.test("render: live response → no notice", async () => {
    const el = fakeContainer();
    const fetchImpl = async () => ({
      ok: true, status: 200,
      json: async () => ({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ underwriterNote: "Live note." }) }] })
    });
    const result = await CIV.render.generate(el, { companyId: "harborline-insurance", reportType: "signalCard", apiKey: "sk-test", fetchImpl });
    T.assertEqual(result.source, "live");
    T.assert(el.innerHTML.includes("Live note."));
    T.assert(!el.innerHTML.includes('class="notice"'));
  });

  T.test("render: every report type renders for every company", async () => {
    for (const c of CIV.data.getCompanies()) {
      for (const r of CIV.reports) {
        const el = fakeContainer();
        await CIV.render.generate(el, { companyId: c.id, reportType: r.type, apiKey: "" });
        T.assert(el.innerHTML.includes(r.label), c.id + "/" + r.type);
      }
    }
  });
})();
```

- [ ] **Step 2: Run to verify it fails**

Run: `node tests/run-node.js`
Expected: `render:` tests FAIL with `Cannot read properties of undefined (reading 'generate')`.

- [ ] **Step 3: Implement render**

Create `engine/render.js`:

```js
// Flow (spec §2): score → render with loading placeholders → ask Claude → re-render.
(function (CIV) {
  async function generate(container, opts) {
    const company = CIV.data.getCompany(opts.companyId);
    const report = CIV.reports.find(r => r.type === opts.reportType);
    const scores = CIV.score.scoreCompany(company);
    const base = {
      company,
      scores,
      meta: CIV.ui.makeMeta(report.code, company.id, new Date()),
      allCompanies: CIV.data.getCompanies()
    };

    const loading = {};
    for (const key of CIV.claude.sectionKeys(report.type)) loading[key] = null;
    container.innerHTML = CIV.templates[report.type](Object.assign({}, base, { narrative: loading, notice: null }));

    const result = await CIV.claude.generateNarrative({
      reportType: report.type, company, scores, apiKey: opts.apiKey, fetchImpl: opts.fetchImpl
    });
    container.innerHTML = CIV.templates[report.type](Object.assign({}, base, { narrative: result.sections, notice: result.notice }));
    return result;
  }

  CIV.render = { generate };
})(window.CIV = window.CIV || {});
```

- [ ] **Step 4: Run to verify it passes**

Run: `node tests/run-node.js`
Expected: all tests PASS, `0 failed`.

- [ ] **Step 5: Commit**

```bash
git add engine/render.js tests/render.test.js
git commit -m "feat: add render flow with loading state"
```

---

### Task 10: index.html and tests.html

**Files:**
- Create: `index.html`
- Create: `tests.html`
- Delete: `tests/smoke.test.js` (no longer needed)

- [ ] **Step 1: Write `index.html`**

Create `index.html`:

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>CiV Report Generator — Prototype</title>
  <link rel="stylesheet" href="styles/report.css">
</head>
<body>
  <div class="controls">
    <h1>CiV Report Generator <small>prototype · fictional sample data</small></h1>
    <form id="picker">
      <label>Company <select id="company"></select></label>
      <label>Report <select id="report-type"></select></label>
      <button type="submit">Generate</button>
      <button type="button" id="print">Print / Save as PDF</button>
    </form>
    <details id="settings">
      <summary>Settings</summary>
      <p>
        <label>Claude API key <input type="password" id="api-key" autocomplete="off" placeholder="sk-ant-..."></label>
      </p>
      <button type="button" id="save-key">Save key</button>
      <button type="button" id="clear-key">Clear key</button>
      <p id="key-status"></p>
      <p class="hint">The key is stored only in this browser (localStorage). Use a dedicated demo key with a low spend limit.</p>
    </details>
    <p id="status"></p>
  </div>
  <main id="report"></main>

  <script src="data/companies.js"></script>
  <script src="engine/score.js"></script>
  <script src="engine/claude.js"></script>
  <script src="templates/common.js"></script>
  <script src="templates/snapshot.js"></script>
  <script src="templates/case-assessment.js"></script>
  <script src="templates/signal-card.js"></script>
  <script src="templates/pe-memo.js"></script>
  <script src="engine/render.js"></script>
  <script>
    (function () {
      var KEY = "civ.apiKey";
      function $(id) { return document.getElementById(id); }

      CIV.data.getCompanies().forEach(function (c) { $("company").add(new Option(c.name, c.id)); });
      CIV.reports.forEach(function (r) { $("report-type").add(new Option(r.label + " — " + r.audience, r.type)); });

      function showKeyStatus() {
        $("key-status").textContent = localStorage.getItem(KEY)
          ? "Key saved in this browser."
          : "No key saved — reports will use pre-written text.";
      }

      $("save-key").onclick = function () {
        var v = $("api-key").value.trim();
        if (v) localStorage.setItem(KEY, v);
        $("api-key").value = "";
        showKeyStatus();
      };
      $("clear-key").onclick = function () { localStorage.removeItem(KEY); showKeyStatus(); };
      $("print").onclick = function () { window.print(); };

      async function run() {
        $("status").textContent = "Generating…";
        var result = await CIV.render.generate($("report"), {
          companyId: $("company").value,
          reportType: $("report-type").value,
          apiKey: localStorage.getItem(KEY)
        });
        $("status").textContent = result.source === "live"
          ? "Narrative written live by Claude."
          : "Using pre-written text (" + result.reason + ").";
      }

      $("picker").onsubmit = function (e) { e.preventDefault(); run(); };

      // index.html?company=<id>&report=<type> generates immediately (used by scripts/print-all.sh).
      var params = new URLSearchParams(location.search);
      if (params.get("company")) $("company").value = params.get("company");
      if (params.get("report")) $("report-type").value = params.get("report");
      showKeyStatus();
      if (params.get("company") && params.get("report")) run();
    })();
  </script>
</body>
</html>
```

- [ ] **Step 2: Write `tests.html`**

Create `tests.html`:

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>CiV Report Generator — Tests</title>
  <style>
    body { font: 14px/1.5 -apple-system, "Segoe UI", Roboto, sans-serif; margin: 24px; }
    .pass { color: #067647; } .fail { color: #b42318; }
    pre { margin: 0 0 0 20px; color: #b42318; white-space: pre-wrap; }
  </style>
</head>
<body>
  <h1>Tests</h1>
  <p id="summary">Running…</p>
  <ul id="results"></ul>

  <script src="data/companies.js"></script>
  <script src="engine/score.js"></script>
  <script src="engine/claude.js"></script>
  <script src="templates/common.js"></script>
  <script src="templates/snapshot.js"></script>
  <script src="templates/case-assessment.js"></script>
  <script src="templates/signal-card.js"></script>
  <script src="templates/pe-memo.js"></script>
  <script src="engine/render.js"></script>
  <script src="tests/harness.js"></script>
  <script src="tests/helpers.js"></script>
  <script src="tests/case-assessment.test.js"></script>
  <script src="tests/claude.test.js"></script>
  <script src="tests/common.test.js"></script>
  <script src="tests/data.test.js"></script>
  <script src="tests/narrative.test.js"></script>
  <script src="tests/pe-memo.test.js"></script>
  <script src="tests/render.test.js"></script>
  <script src="tests/score.test.js"></script>
  <script src="tests/signal-card.test.js"></script>
  <script src="tests/snapshot.test.js"></script>
  <script>
    T.run().then(function (results) {
      var failed = 0;
      var ul = document.getElementById("results");
      results.forEach(function (r) {
        var li = document.createElement("li");
        li.className = r.ok ? "pass" : "fail";
        li.textContent = (r.ok ? "PASS  " : "FAIL  ") + r.name;
        if (!r.ok) {
          failed++;
          var pre = document.createElement("pre");
          pre.textContent = r.error;
          li.appendChild(pre);
        }
        ul.appendChild(li);
      });
      var s = document.getElementById("summary");
      s.textContent = (results.length - failed) + " passed, " + failed + " failed";
      s.className = failed ? "fail" : "pass";
    });
  </script>
</body>
</html>
```

- [ ] **Step 3: Remove the smoke test and run Node tests**

```bash
git rm tests/smoke.test.js
node tests/run-node.js
```

Expected: all tests PASS, `0 failed`.

- [ ] **Step 4: Run the browser tests headlessly**

Run:

```bash
chromium --headless --disable-gpu --virtual-time-budget=5000 --dump-dom "file://$PWD/tests.html" 2>/dev/null | grep -o 'id="summary"[^<]*'
```

Expected: `id="summary" class="pass">NN passed, 0 failed` (NN = same count as the Node run).

- [ ] **Step 5: Check index.html renders a report headlessly**

Run:

```bash
chromium --headless --disable-gpu --virtual-time-budget=5000 --dump-dom "file://$PWD/index.html?company=sunpeak-solar&report=snapshot" 2>/dev/null | grep -c "SAMPLE DATA — fictional companies"
```

Expected: `1`.

- [ ] **Step 6: Commit**

```bash
git add index.html tests.html
git commit -m "feat: add picker page and browser test runner"
```

---

### Task 11: Print check script and demo checklist

**Files:**
- Create: `scripts/print-all.sh`
- Create: `README.md`

- [ ] **Step 1: Write the print script**

Create `scripts/print-all.sh`:

```bash
#!/usr/bin/env bash
# Prints every company × report to PDF with headless Chromium and checks page limits (spec §5).
# Usage: scripts/print-all.sh [output-dir]   (default: ./out)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${1:-$ROOT/out}"
CHROME="${CHROME:-chromium}"
mkdir -p "$OUT"

declare -A MAX=( [snapshot]=1 [caseAssessment]=12 [signalCard]=2 [peMemo]=5 )
COMPANIES="sunpeak-solar meridian-recovery harborline-insurance brightnest-home tallyfold-software cobblestone-market"
fail=0

for company in $COMPANIES; do
  for report in snapshot caseAssessment signalCard peMemo; do
    pdf="$OUT/$company-$report.pdf"
    "$CHROME" --headless --disable-gpu --no-pdf-header-footer --virtual-time-budget=5000 \
      --print-to-pdf="$pdf" "file://$ROOT/index.html?company=$company&report=$report" >/dev/null 2>&1
    pages=$(pdfinfo "$pdf" | awk '/^Pages:/ {print $2}')
    if [ "$pages" -le "${MAX[$report]}" ]; then
      printf "OK    %-22s %-15s %2s page(s) (max %s)\n" "$company" "$report" "$pages" "${MAX[$report]}"
    else
      printf "OVER  %-22s %-15s %2s page(s) (max %s)\n" "$company" "$report" "$pages" "${MAX[$report]}"
      fail=1
    fi
  done
done

echo "PDFs written to $OUT"
exit $fail
```

- [ ] **Step 2: Run it**

```bash
chmod +x scripts/print-all.sh
scripts/print-all.sh
```

Expected: 24 lines starting with `OK`, exit code 0. If any line says `OVER`, tighten spacing in `styles/report.css` (`@media print` font size or section margins) and re-run. Open one or two PDFs from `out/` to confirm the footer appears on every page and the level badges print in colour.

- [ ] **Step 3: Write the README**

Create `README.md`:

```markdown
# CiV Report Generator — Prototype

One fictional company record, printed as four reports: Defendant Snapshot, Case Assessment, Signal Card, PE Diligence Memo.
All companies, firms and domains are invented. Not legal advice.

## Run
Open `index.html` in Chrome or Edge. Pick a company and a report, click **Generate**, then **Print / Save as PDF**.

Without an API key, reports use pre-written text (a banner says so on screen). To use live text, open **Settings**,
paste a dedicated low-spend-limit Claude API key and click **Save key**. The key stays in this browser only; **Clear key** removes it.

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
```

- [ ] **Step 4: Commit**

```bash
git add scripts/print-all.sh README.md
git commit -m "chore: add print check script and README"
```

- [ ] **Step 5: Manual live check (needs the user's demo key)**

Open `index.html`, save the demo key in Settings, and generate each of the four report types for SunPeak. For each:
- Status line reads "Narrative written live by Claude."
- The AI sections mention only facts in the record (no invented cases, amounts or firms).

If the status shows `API error 400`, open the browser console's Network tab, read the error message in the response, and fix the request body in `engine/claude.js` `buildRequest` (most likely the `fallbacks` field or effort value). Re-run `node tests/run-node.js` after any change.

---

## Spec coverage check

| Spec item | Task |
|---|---|
| §2 static files, no build, flow, swappable data | 1, 2, 9, 10, 11 (README) |
| §3 record shape, fictional `.example` data | 2 |
| §4 scoring rules + overall level + reasons | 3 |
| §5 four reports, sections, AI vs. data, footer | 6, 7, 8 |
| §6 six companies with expected levels | 2, 3 |
| §7 fetch, headers, model, JSON schema, input minus fallback, system rules, banned words | 4 |
| §7 API key in localStorage + Clear key | 10 |
| §8 error handling table | 5 |
| §9 tests 1–4 + manual page-count / live checks | 3, 4, 6–8, 10, 11 |
