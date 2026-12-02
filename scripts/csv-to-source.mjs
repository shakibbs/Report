#!/usr/bin/env node
// Converts a Supabase CSV export of the cases_detail view into source-data/tcpa-data.js,
// the format scripts/build-data.mjs reads.
// Usage: node scripts/csv-to-source.mjs path/to/cases_detail.csv
// Empty cells come out of Supabase as the word "null"; they are read as missing here.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "source-data/tcpa-data.js");
const SOURCE = "Supabase · public.cases_detail";

const CLAIM_COLS = ["claims_do_not_call_registry", "claims_stop_request_ignored", "claims_prerecorded_or_ai_voice",
  "claims_internal_do_not_call_procedures", "claims_state_mini_tcpa", "claims_autodialer_no_consent",
  "claims_identification_or_abandoned_call", "claims_reassigned_or_wrong_number", "claims_calling_hours",
  "claims_junk_fax", "claims_defective_written_consent", "claims_exemption_exceeded"];

// Output columns, in the order of the existing file. Dictionary columns store an index into
// a sorted list of their distinct values.
const DICT_COLS = ["naics_sector", "judge", "how_case_ended", "judgment_in_favor_of", "stage_when_closed", "stl_type",
  "jdg_trebled", "plaintiff_represented_self", "quarter", "industry", "sector", "co_revenue_tier", "co_employee_band",
  "case_type", "outcome", "state", "circuit", "court", "fjc_outcome", "naics_code"];
const PLAIN_COLS = ["claims", "rep", "amount_demanded_fjc", "law_firms", "attorneys", "pkey", "ckey", "stl_fund_usd",
  "stl_per_claimant_usd", "stl_individual_usd", "pfee_usd", "jdg_amount_usd", "jdg_per_call_usd", "case_name",
  "plaintiff_name", "defendant_name_raw", "co_name", "co_revenue_usd", "co_employees", "date_filed", "date_closed",
  "days_open", "docket_number", "co_revenue_grade", "co_employees_grade", "industry_match", "courtlistener_docket_id"];
const NUMERIC = new Set(["stl_fund_usd", "stl_per_claimant_usd", "stl_individual_usd", "pfee_usd", "jdg_amount_usd",
  "jdg_per_call_usd", "co_revenue_usd", "co_employees", "days_open", "courtlistener_docket_id"]);
// Output column ← CSV column, where the names differ.
const RENAME = { industry: "co_industry", sector: "sector_name", outcome: "outcome_group", state: "state_group", circuit: "circuit_group" };
// Dictionary columns whose missing value the old file spelled out.
const BLANK = { industry: "Unknown / blank" };

// RFC 4180 CSV: quoted fields may hold commas, doubled quotes and newlines.
export function parseCsv(text) {
  const rows = [];
  let row = [], field = "", i = 0, q = false;
  if (text.charCodeAt(0) === 0xfeff) i = 1;
  for (; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += ch;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows;
}

const isNull = v => v == null || v === "" || v === "null";
const stripEtAl = s => String(s || "").replace(/[\s,]*\bet\.?\s+al\.?\s*$/i, "").trim();
const CKEY_SUFFIX = /[\s,]+(INC|LLC|L\.L\.C|CORP|CORPORATION|CO|COMPANY|LTD|LIMITED|LP|LLP|N\.?A|PLC|PC|PLLC)\.?$/;
function ckeyOf(name) {
  let s = stripEtAl(name).toUpperCase().replace(/\s+/g, " ").trim(), prev;
  do { prev = s; s = s.replace(CKEY_SUFFIX, "").replace(/[\s,]+$/, "").trim(); } while (s !== prev);
  return s;
}

function main() {
  const file = process.argv[2];
  if (!file) { console.error("Usage: node scripts/csv-to-source.mjs path/to/cases_detail.csv"); process.exit(1); }
  const table = parseCsv(fs.readFileSync(file, "utf8"));
  const head = table.shift();
  const at = Object.fromEntries(head.map((h, i) => [h, i]));
  const need = [...CLAIM_COLS, "plaintiff_name", "co_name", "date_filed", "docket_number", "court"];
  for (const c of [...DICT_COLS, ...PLAIN_COLS].map(c => RENAME[c] || c).concat(need))
    if (!(c in at) && !["claims", "rep", "pkey", "ckey"].includes(c)) throw new Error("CSV is missing column " + c);
  const bad = table.filter(r => r.length !== head.length);
  if (bad.length) throw new Error(bad.length + " rows do not have " + head.length + " columns");

  const recs = table.map(r => {
    const raw = c => { const v = r[at[c]]; return isNull(v) ? null : v; };
    const o = {};
    for (const c of DICT_COLS) o[c] = raw(RENAME[c] || c) ?? BLANK[c] ?? "";
    for (const c of PLAIN_COLS) {
      if (c in at || RENAME[c]) {
        const v = raw(RENAME[c] || c);
        o[c] = NUMERIC.has(c) ? (v == null ? null : Number(v)) : (v ?? (["case_name", "plaintiff_name", "defendant_name_raw", "co_name", "amount_demanded_fjc", "law_firms", "attorneys"].includes(c) ? "" : null));
      }
    }
    const flags = CLAIM_COLS.map(c => raw(c));
    o.claims = flags.every(v => v == null) ? -1 : flags.reduce((m, v, b) => (v === "true" ? m | (1 << b) : m), 0);
    o.pkey = stripEtAl(o.plaintiff_name).toUpperCase();
    o.ckey = ckeyOf(o.co_name || o.defendant_name_raw);
    return o;
  });
  // rep: how many suits in the data this plaintiff filed.
  const perPlaintiff = new Map();
  recs.forEach(o => { if (o.pkey) perPlaintiff.set(o.pkey, (perPlaintiff.get(o.pkey) || 0) + 1); });
  recs.forEach(o => { o.rep = o.pkey ? perPlaintiff.get(o.pkey) : 1; });
  recs.sort((a, b) => String(a.date_filed).localeCompare(String(b.date_filed)) || String(a.docket_number).localeCompare(String(b.docket_number)));

  const cols = [...DICT_COLS, ...PLAIN_COLS];
  const dicts = {};
  for (const c of DICT_COLS) dicts[c] = [...new Set(recs.map(o => o[c]))].sort();
  const index = Object.fromEntries(DICT_COLS.map(c => [c, new Map(dicts[c].map((v, i) => [v, i]))]));
  const rows = recs.map(o => cols.map(c => (index[c] ? index[c].get(o[c]) : o[c] === undefined ? null : o[c])));
  const snapshot = recs.reduce((m, o) => (o.date_filed && o.date_filed > m ? o.date_filed : m), "");

  const T = { claimCols: CLAIM_COLS, snapshot, source: SOURCE, cols, dicts, rows };
  fs.writeFileSync(OUT, "window.TCPA=" + JSON.stringify(T) + ";\n");
  console.log("Wrote " + path.relative(ROOT, OUT) + ": " + rows.length + " cases, snapshot " + snapshot);
}

main();
