#!/usr/bin/env node
// Builds site/data/{companies,cases,meta}.json from source-data/tcpa-data.js (spec §3).
// Usage: node scripts/build-data.mjs           (write files)
//        node scripts/build-data.mjs --check   (validate written files; exit 1 on failure)
// No npm dependencies. Levels come from site/js/score.js, evaluated here, so the
// browser and the generated data share one set of rules.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "source-data/tcpa-data.js");
const OUT = path.join(ROOT, "site/data");
const SCORE_JS = path.join(ROOT, "site/js/score.js");

// ---------- reference lists (data copied from source-data/tcpa-index-portal.html) ----------
const CLAIMS = [
  ["claims_do_not_call_registry", "National Do Not Call Registry", "Called numbers on the Do Not Call Registry"],
  ["claims_stop_request_ignored", "Kept calling after a stop request", "Kept calling after a stop request"],
  ["claims_prerecorded_or_ai_voice", "Prerecorded or artificial (AI) voice", "Used a prerecorded or AI voice"],
  ["claims_internal_do_not_call_procedures", "No internal do-not-call procedures", "No internal do-not-call policy"],
  ["claims_state_mini_tcpa", "State mini-TCPA laws", "State mini-TCPA claim"],
  ["claims_autodialer_no_consent", "Autodialer call without consent", "Autodialed without consent"],
  ["claims_identification_or_abandoned_call", "Caller ID or abandoned-call rules", "Caller ID missing or abandoned calls"],
  ["claims_reassigned_or_wrong_number", "Reassigned or wrong number", "Called a reassigned or wrong number"],
  ["claims_calling_hours", "Calls outside permitted hours", "Called outside allowed hours"],
  ["claims_junk_fax", "Junk fax", "Sent junk faxes"],
  ["claims_defective_written_consent", "Defective written consent", "Defective written consent"],
  ["claims_exemption_exceeded", "Exceeded an exemption", "Exceeded an exemption"]
];
const PRACTICES = [
  ["dnc", "claims_do_not_call_registry", "Do you check every calling and texting list against the National Do Not Call Registry at least every 31 days?", "Scrub every list against the National Do Not Call Registry at least every 31 days and keep proof of each scrub.", "47 C.F.R. § 64.1200(c)(2)"],
  ["stop", "claims_stop_request_ignored", "Do you honor every opt-out (STOP replies, \"don't call me\") within 10 business days, through the opt-out methods you have documented?", "Honor opt-outs within 10 business days. From Nov 25, 2026 the FCC lets you designate exclusive opt-out methods and narrows \"revoke all\": document your methods and route every opt-out into one suppression list.", "47 C.F.R. § 64.1200(a)(10), (d)(3)"],
  ["voice", "claims_prerecorded_or_ai_voice", "Do you use prerecorded, artificial or AI-generated voices only with prior express written consent?", "Get prior express written consent before any prerecorded or AI-voice marketing call. The FCC treats AI-generated voices as artificial voices.", "47 C.F.R. § 64.1200(a)(2)–(3)"],
  ["policy", "claims_internal_do_not_call_procedures", "Do you have a written do-not-call policy, train staff on it, and keep an internal do-not-call list?", "Write a do-not-call policy, train everyone who calls, and keep an internal do-not-call list.", "47 C.F.R. § 64.1200(d)"],
  ["state", "claims_state_mini_tcpa", "Do you follow the state telemarketing laws (mini-TCPAs such as Florida's) for every state you call?", "Map the states you call to their telemarketing laws, including stricter hours, call limits and consent rules.", "State law, e.g. Fla. Stat. § 501.059"],
  ["consent", "claims_autodialer_no_consent", "Do you have documented consent for every call or text sent with automated dialing technology?", "Store consent records (who, when, what they agreed to, and the source) for every number you dial automatically.", "47 C.F.R. § 64.1200(a)(1)"],
  ["callerid", "claims_identification_or_abandoned_call", "Do you send accurate caller ID, identify your company in every message, and keep abandoned calls under 3%?", "Send accurate caller ID, name the seller in every call and message, and cap abandoned calls at 3% per campaign over 30 days.", "47 C.F.R. § 64.1200(a)(7), (b)"],
  ["reassigned", "claims_reassigned_or_wrong_number", "Do you check numbers against the Reassigned Numbers Database before calling or texting?", "Query the Reassigned Numbers Database before contacting numbers that may have changed hands.", "47 C.F.R. § 64.1200(m)"],
  ["hours", "claims_calling_hours", "Do you limit calls and texts to 8 a.m.–9 p.m. in the recipient's local time?", "Block sends outside 8 a.m.–9 p.m. recipient local time, and apply stricter state windows where they exist.", "47 C.F.R. § 64.1200(c)(1)"],
  ["written", "claims_defective_written_consent", "Does your consent form meet the FCC's prior express written consent requirements?", "Make consent forms signed (e-signature counts), clearly disclosed, specific to your company, and not a condition of purchase.", "47 C.F.R. § 64.1200(f)(9)"],
  ["fax", "claims_junk_fax", "Do you send advertising faxes only with permission or an existing business relationship, with an opt-out notice?", "Send ad faxes only with permission or an established business relationship, and include a compliant opt-out notice.", "47 C.F.R. § 64.1200(a)(4)"]
];

const OUTCOME_BUCKET = {
  "Voluntarily dismissed": "drop", "Settled": "set", "Dismissed": "dis", "Judgment": "jdg", "Still open": "open"
};
const bucketOf = o => OUTCOME_BUCKET[o] || "oth";
const emptyOut = () => ({ drop: 0, set: 0, dis: 0, jdg: 0, open: 0, oth: 0 });

// ---------- source ----------
function loadSource() {
  const ctx = {};
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(SRC, "utf8"), ctx, { filename: SRC });
  const T = ctx.TCPA;
  const ci = Object.fromEntries(T.cols.map((c, i) => [c, i]));
  const get = (r, c) => {
    const v = r[ci[c]];
    return T.dicts[c] ? T.dicts[c][v] : v;
  };
  return { T, get };
}

function loadScore() {
  const ctx = {};
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(SCORE_JS, "utf8"), ctx, { filename: SCORE_JS });
  return ctx.CIV.score;
}

// ---------- company merging (spec §3) ----------
const SUFFIXES = ["incorporated", "inc", "llc", "l l c", "corporation", "corp", "company", "co", "limited", "ltd",
  "lp", "llp", "na", "n a", "plc", "pc", "pllc", "et al"];

export function companyKey(name) {
  let s = String(name || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
  s = s.replace(/['’.]/g, "");                  // "L.L.C." → "llc", "Macy's" → "macys"
  s = s.replace(/[^a-z0-9]+/g, " ").trim();     // other punctuation → space, collapse
  const full = s;
  let changed = true;
  while (changed) {
    changed = false;
    for (const suf of SUFFIXES) {
      if (s.endsWith(" " + suf)) { s = s.slice(0, -suf.length - 1).trim(); changed = true; }
    }
  }
  return s || full;
}

const stripEtAl = s => String(s || "").replace(/[\s,]*\bet\.?\s+al\.?\s*$/i, "").trim();

function rawName(get, r) {
  const co = String(get(r, "co_name") || "").trim();
  if (co) return co;
  const def = stripEtAl(get(r, "defendant_name_raw"));
  if (def) return def;
  // Neither name present: use the defendant side of the case caption (never the plaintiff side).
  const m = /\bv\.?\s+(.+)$/i.exec(String(get(r, "case_name") || ""));
  const fromCaption = m ? stripEtAl(m[1]) : "";
  return fromCaption || "Unknown defendant";
}

const slugOf = key => key.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "company";

// ---------- law firms ----------
// The source list mixes law firms with individuals (pro-se plaintiffs, who are private people,
// and individual lawyers). Keep only organisation-like entries or entries marked Esq.
const ORG_RE = /\b(law|laws|lawyers?|legal|llp|llc|pllc|lc|p\s?a|pc|p\s?c|apc|aplc|plc|ltd|inc|group|associates?|assoc|firm|offices?|attorneys?|counsel|partners|chartered|esq|esquire)\b|&/i;
const isOrg = f => ORG_RE.test(f.replace(/\./g, " ").replace(/\s+/g, " "));

// Returns a "; "-joined list. Drops entries naming the row's plaintiff (pro se), entries that
// look like private individuals, docketing placeholders, and duplicates.
function parseFirms(raw, pkey, plaintiffName) {
  if (!raw) return "";
  let list;
  const s = String(raw).trim();
  if (s.startsWith("[")) {
    try { list = JSON.parse(s); } catch (e) { list = s.replace(/^\[|\]$/g, "").split(","); }
  } else list = s.split(";");
  const pk = String(pkey || "").trim().toUpperCase();
  const pkRe = pk.length >= 2 ? new RegExp("\\b" + pk.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b") : null;
  const pn = stripEtAl(plaintiffName).toUpperCase();
  const seen = new Set();
  const out = [];
  for (let f of list) {
    f = String(f == null ? "" : f).replace(/\s+/g, " ").trim();
    if (!f || /^e-?filing/i.test(f)) continue;
    const U = f.toUpperCase();
    if ((pkRe && pkRe.test(U)) || (pn.length >= 4 && U.includes(pn))) continue;
    if (!isOrg(f)) continue;
    const k = f.toLowerCase().replace(/[.,'’]/g, "").replace(/\s+/g, " ").trim();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(f);
  }
  return out.join("; ");
}

// ---------- helpers ----------
const MISSING = new Set(["", "Unknown", "Unknown / blank", "unknown"]);
const val = v => (v == null || MISSING.has(String(v).trim()) ? null : v);

function mode(values) {
  const n = new Map();
  let best = null, bestN = 0;
  for (const v of values) {
    if (v == null) continue;
    const c = (n.get(v) || 0) + 1;
    n.set(v, c);
    if (c > bestN) { best = v; bestN = c; }  // ties keep the first value to reach the count
  }
  return best;
}

function median(nums) {
  const a = nums.filter(v => v != null).sort((x, y) => x - y);
  if (!a.length) return null;
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

const round4 = x => Math.round(x * 10000) / 10000;

// ---------- build ----------
function build() {
  const { T, get } = loadSource();
  const score = loadScore();
  const asOf = T.snapshot;

  // Group rows by company key.
  const groups = new Map();
  T.rows.forEach((r, idx) => {
    const name = rawName(get, r);
    const key = companyKey(name);
    if (!groups.has(key)) groups.set(key, { key, names: [], rows: [] });
    const g = groups.get(key);
    g.names.push(name);
    g.rows.push(idx);
  });

  // Ids: slug of key; collisions get -2, -3 in key order.
  const keys = [...groups.keys()].sort();
  const used = new Set();
  for (const key of keys) {
    const base = slugOf(key);
    let id = base, i = 2;
    while (used.has(id)) id = base + "-" + i++;
    used.add(id);
    groups.get(key).id = id;
  }

  const companies = [];
  const cases = {};
  const levelCounts = { Elevated: 0, Watch: 0, Clear: 0 };

  for (const key of keys) {
    const g = groups.get(key);
    const rows = g.rows.map(i => T.rows[i]).sort((a, b) =>
      String(get(a, "date_filed")).localeCompare(String(get(b, "date_filed"))) ||
      String(get(a, "docket_number")).localeCompare(String(get(b, "docket_number"))));

    const seenPlaintiff = new Map();
    const out = emptyOut();
    const claims = {};
    let cls = 0;
    const tuples = rows.map(r => {
      const pkey = String(get(r, "pkey") || "").trim();
      let rpi = 1;
      if (pkey) { rpi = (seenPlaintiff.get(pkey) || 0) + 1; seenPlaintiff.set(pkey, rpi); }
      const outcome = get(r, "outcome") || "Other / blank";
      out[bucketOf(outcome)]++;
      const ctype = val(get(r, "case_type"));
      if (ctype === "class") cls++;
      const bits = get(r, "claims");
      const mask = typeof bits === "number" && bits >= 0 ? bits : -1;
      if (mask >= 0) T.claimCols.forEach((col, b) => { if (mask & (1 << b)) claims[col] = (claims[col] || 0) + 1; });
      return [
        get(r, "date_filed") || null,
        get(r, "date_closed") || null,
        val(get(r, "court")),
        val(get(r, "judge")),
        ctype,
        outcome,
        get(r, "days_open") == null ? null : get(r, "days_open"),
        mask,
        parseFirms(get(r, "law_firms"), pkey, get(r, "plaintiff_name")),
        get(r, "docket_number") || null,
        rpi,
        get(r, "stl_individual_usd") == null ? null : get(r, "stl_individual_usd"),
        get(r, "jdg_amount_usd") == null ? null : get(r, "jdg_amount_usd")
      ];
    });

    const s = score.scoreCompany(tuples, asOf);
    levelCounts[s.overall]++;
    const pick = col => mode(rows.map(r => val(get(r, col))));
    companies.push({
      id: g.id,
      name: mode(g.names),
      industry: pick("industry"),
      sector: pick("sector"),
      naics: pick("naics_code"),
      state: pick("state"),
      revenueTier: pick("co_revenue_tier"),
      employeeBand: pick("co_employee_band"),
      n: tuples.length,
      cls,
      first: tuples[0][0],
      last: tuples[tuples.length - 1][0],
      out,
      claims,
      level: s.overall,
      factors: s.factors
    });
    cases[g.id] = tuples;
  }

  companies.sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));

  // National baselines.
  const outAll = emptyOut();
  const claimCounts = {};
  let classAll = 0, claimsRead = 0;
  const days = [];
  for (const r of T.rows) {
    outAll[bucketOf(get(r, "outcome"))]++;
    if (get(r, "case_type") === "class") classAll++;
    if (get(r, "days_open") != null) days.push(get(r, "days_open"));
    const bits = get(r, "claims");
    if (typeof bits === "number" && bits >= 0) {
      claimsRead++;
      T.claimCols.forEach((col, b) => { if (bits & (1 << b)) claimCounts[col] = (claimCounts[col] || 0) + 1; });
    }
  }
  const total = T.rows.length;
  const outcomeShares = {};
  for (const k in outAll) outcomeShares[k] = round4(outAll[k] / total);

  const meta = {
    snapshot: asOf,
    source: T.source,
    totals: { cases: total, companies: companies.length, classCases: classAll },
    outcomeCounts: outAll,
    outcomeShares,
    classShare: round4(classAll / total),
    medianDaysOpen: median(days),
    claimsRead,
    claimCounts,
    claimCols: T.claimCols,
    claims: CLAIMS.map(([col, label, mistake]) => ({ col, label, mistake, bit: 1 << T.claimCols.indexOf(col) })),
    practices: PRACTICES.map(([id, col, q, fix, cite]) => ({ id, col, q, fix, cite })),
    levels: levelCounts
  };

  fs.mkdirSync(OUT, { recursive: true });
  const files = { "companies.json": companies, "cases.json": cases, "meta.json": meta };
  for (const [f, data] of Object.entries(files)) fs.writeFileSync(path.join(OUT, f), JSON.stringify(data));

  console.log("Built from " + total + " cases (snapshot " + asOf + ")");
  console.log("  raw co_name values: " + new Set(T.rows.map(r => get(r, "co_name")).filter(Boolean)).size);
  console.log("  merged companies:   " + companies.length);
  console.log("  levels:             " + JSON.stringify(levelCounts));
  for (const f of Object.keys(files)) {
    const size = fs.statSync(path.join(OUT, f)).size;
    console.log("  " + f.padEnd(16) + (size / 1024).toFixed(1).padStart(9) + " KB");
  }
}

// ---------- check (spec §8) ----------
function check() {
  const fails = [];
  const fail = m => fails.push(m);
  const { T, get } = loadSource();
  const read = f => {
    const p = path.join(OUT, f);
    if (!fs.existsSync(p)) { fail("missing " + f); return { text: "", data: null }; }
    const text = fs.readFileSync(p, "utf8");
    return { text, data: JSON.parse(text) };
  };
  const C = read("companies.json"), K = read("cases.json"), M = read("meta.json");
  if (fails.length) return report(fails);

  const companies = C.data, cases = K.data, meta = M.data;
  if (!(companies.length > 0)) fail("company count is 0");

  // Every company has cases; ids unique; counts agree.
  const ids = new Set();
  let sum = 0;
  for (const c of companies) {
    if (ids.has(c.id)) fail("duplicate company id " + c.id);
    ids.add(c.id);
    const list = cases[c.id];
    if (!list || !list.length) { fail("company " + c.id + " has no cases"); continue; }
    if (list.length !== c.n) fail("company " + c.id + ": n=" + c.n + " but " + list.length + " cases");
    sum += c.n;
  }
  for (const id of Object.keys(cases)) if (!ids.has(id)) fail("cases.json has unknown company " + id);
  if (sum !== T.rows.length) fail("case counts sum to " + sum + ", expected " + T.rows.length);

  // Every source row assigned to exactly one company: match by (docket, date_filed, court) multiset.
  const sig = (docket, filed, court) => [docket || "", filed || "", court || ""].join("|");
  const want = new Map();
  for (const r of T.rows) {
    const k = sig(get(r, "docket_number"), get(r, "date_filed"), get(r, "court"));
    want.set(k, (want.get(k) || 0) + 1);
  }
  for (const id of Object.keys(cases)) {
    for (const t of cases[id]) {
      const k = sig(t[9], t[0], t[2]);
      want.set(k, (want.get(k) || 0) - 1);
    }
  }
  let unassigned = 0, extra = 0;
  for (const v of want.values()) { if (v > 0) unassigned += v; if (v < 0) extra -= v; }
  if (unassigned) fail(unassigned + " source rows not assigned to any company");
  if (extra) fail(extra + " output cases assigned more than once or not in the source");

  // Meta sanity.
  if (meta.totals.cases !== T.rows.length) fail("meta.totals.cases mismatch");
  if (meta.totals.companies !== companies.length) fail("meta.totals.companies mismatch");

  // No plaintiff names or pkeys in any output file.
  const all = C.text + "\n" + K.text + "\n" + M.text;
  if (/plaintiff_name|"pkey"/.test(all)) fail("output contains a plaintiff_name or pkey field");
  // Plaintiff surnames often collide with company and law-firm names ("Johnson", "Adams and
  // Reese LLP"), so the check is done in three parts:
  //  1. every row: its own plaintiff (pkey and plaintiff_name) never appears in its output case;
  //  2. sample of >=500 distinct plaintiff_name values (>=5 chars): none appears anywhere outside
  //     public organisation names (company names, courts, judges, law-firm names);
  //  3. every multi-word plaintiff_name (a full personal or business name) appears nowhere except
  //     company names (a business that both sued and was sued).
  const esc = s => s.toUpperCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const word = s => new RegExp("(^|[^A-Z0-9])" + esc(s) + "($|[^A-Z0-9])");
  const leaks = [];

  const outByRow = new Map();
  for (const id of Object.keys(cases)) for (const t of cases[id]) {
    const k = sig(t[9], t[0], t[2]);
    if (!outByRow.has(k)) outByRow.set(k, []);
    outByRow.get(k).push(t);
  }
  let rowsChecked = 0;
  for (const r of T.rows) {
    const k = sig(get(r, "docket_number"), get(r, "date_filed"), get(r, "court"));
    const text = (outByRow.get(k) || []).map(t => JSON.stringify(t.filter((_, i) => i !== 2 && i !== 3))).join(" ").toUpperCase();
    const pk = String(get(r, "pkey") || "").trim();
    const pn = stripEtAl(get(r, "plaintiff_name"));
    rowsChecked++;
    for (const n of [pk, pn]) if (n.length >= 5 && word(n).test(text)) leaks.push("row " + get(r, "docket_number") + ": " + n);
  }

  const casesNoPublic = Object.keys(cases).map(id => cases[id].map(t => t.filter((_, i) => [2, 3, 4, 5, 8].indexOf(i) < 0)));
  // Public taxonomy text (company id/name, industry, sector, NAICS, state, revenue/employee bands,
  // claim labels and remediation text) is excluded: "Indiana" or "Banks" are also plaintiff names.
  const PUBLIC_CO = ["id", "name", "industry", "sector", "naics", "state", "revenueTier", "employeeBand"];
  const coText = companies.map(c => { const o = Object.assign({}, c); PUBLIC_CO.forEach(k => delete o[k]); return o; });
  const metaText = Object.assign({}, meta, { claims: null, practices: null, claimCols: null, claimCounts: null, source: null });
  const scanStrict = JSON.stringify([coText, casesNoPublic, metaText]).toUpperCase();
  const names = [...new Set(T.rows.map(r => stripEtAl(get(r, "plaintiff_name"))))].filter(n => n.length >= 5).sort();
  const step = Math.max(1, Math.floor(names.length / 2000));
  const sample = names.filter((_, i) => i % step === 0);
  for (const n of sample) if (word(n).test(scanStrict)) leaks.push(n);

  const firmText = Object.keys(cases).map(id => cases[id].map(t => t[8] || "").join("\n")).join("\n").toUpperCase();
  // Organisations that sue (a state attorney general, a business suing over junk faxes) are not
  // private individuals, so only person-like multi-word names are checked against firm names.
  const multi = names.filter(n => /\S\s+\S/.test(n) && !isOrg(n));
  for (const n of multi) if (word(n).test(scanStrict) || word(n).test(firmText)) leaks.push(n);

  if (leaks.length) fail(leaks.length + " plaintiff names found in output, e.g. " + leaks.slice(0, 8).map(x => JSON.stringify(x)).join(", "));

  console.log("Check: " + companies.length + " companies, " + sum + " cases (source " + T.rows.length + ")");
  console.log("  plaintiff check: " + rowsChecked + " rows vs own output; " + sample.length + " of " + names.length +
    " distinct names (>=5 chars) vs all non-name text; " + multi.length + " multi-word names vs law firms too; " + leaks.length + " leaks");
  return report(fails);
}

function report(fails) {
  if (fails.length) {
    console.log("CHECK FAILED:");
    fails.forEach(f => console.log("  - " + f));
    process.exit(1);
  }
  console.log("CHECK OK");
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  if (process.argv.includes("--check")) check();
  else build();
}
