// Shared view helpers: escaping, fixed-format dates and numbers, badges, bars.
// Pure functions returning strings, so pages can be rendered and tested in Node.
(function (root) {
  const CIV = root.CIV = root.CIV || {};

  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const NR = "Not recorded";

  function esc(v) {
    if (v == null) return "";
    return String(v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function parseIso(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso == null ? "" : String(iso));
    if (!m) return null;
    const mo = +m[2], d = +m[3];
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    return { y: +m[1], m: mo, d };
  }

  // "2023-05-31" → "May 31, 2023". Never uses the browser locale or time zone.
  function fmtDate(iso, fallback) {
    const p = parseIso(iso);
    if (!p) return fallback === undefined ? "" : fallback;
    return MONTHS[p.m - 1] + " " + p.d + ", " + p.y;
  }
  // "2023-05-31" → "May 2023"
  function fmtMonth(iso, fallback) {
    const p = parseIso(iso);
    if (!p) return fallback === undefined ? "" : fallback;
    return MONTHS[p.m - 1] + " " + p.y;
  }
  function year(iso) {
    const p = parseIso(iso);
    return p ? p.y : null;
  }
  // Days from a to b (ISO dates), UTC.
  function daysBetween(a, b) {
    const pa = parseIso(a), pb = parseIso(b);
    if (!pa || !pb) return null;
    return Math.round((Date.UTC(pb.y, pb.m - 1, pb.d) - Date.UTC(pa.y, pa.m - 1, pa.d)) / 86400000);
  }

  function num(n) {
    if (n == null || !isFinite(n)) return "0";
    const s = String(Math.round(Math.abs(n)));
    return (n < 0 ? "-" : "") + s.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }
  function pct(share) {
    if (share == null || !isFinite(share)) return "0%";
    return Math.round(share * 100) + "%";
  }
  function money(n) {
    if (n == null || !isFinite(n)) return NR;
    if (n >= 1e6) return "$" + (Math.round(n / 1e5) / 10) + "M";
    return "$" + num(n);
  }
  function plural(n, word, many) {
    return num(n) + " " + (n === 1 ? word : (many || word + "s"));
  }
  // Escaped value, or a muted "Not recorded".
  function nr(v) {
    return v == null || v === "" ? '<span class="nr">' + NR + "</span>" : esc(v);
  }

  // Many source names are ALL CAPS ("KOHL'S, INC."). Show them in title case,
  // keeping legal suffixes and acronyms upper case. Mixed-case names are left alone.
  const KEEP = { "LLC": 1, "L.L.C.": 1, "LP": 1, "L.P.": 1, "LLP": 1, "PLLC": 1, "PC": 1, "P.C.": 1, "PA": 1, "P.A.": 1,
    "N.A.": 1, "NA": 1, "USA": 1, "U.S.A.": 1, "US": 1, "U.S.": 1, "II": 1, "III": 1, "IV": 1, "DBA": 1, "D/B/A": 1,
    "USAA": 1, "AARP": 1, "ADT": 1, "AT&T": 1, "BMW": 1, "CVS": 1, "GEICO": 1, "HSBC": 1, "IBM": 1, "PNC": 1,
    "TD": 1, "UPS": 1, "LG": 1, "RV": 1, "HVAC": 1, "TV": 1, "SMS": 1, "AI": 1, "ACA": 1, "FSB": 1, "F.S.B.": 1, "NV": 1, "IQ": 1, "BPO": 1, "RCM": 1, "CPA": 1, "HOA": 1 };
  const SMALL = { "OF": 1, "AND": 1, "THE": 1, "FOR": 1, "IN": 1, "ON": 1, "AT": 1, "BY": 1, "TO": 1, "A": 1, "AN": 1, "DE": 1 };
  function capWord(w) {
    return w.toLowerCase().replace(/(^|[-/(&])([a-z])/g, (m, p, c) => p + c.toUpperCase());
  }
  function displayName(name) {
    if (name == null) return "";
    const s = String(name).trim();
    if (!s || /[a-z]/.test(s)) return s; // already mixed case
    return s.split(/(\s+)/).map((tok, i) => {
      if (/^\s+$/.test(tok)) return tok;
      const lead = /^[("']*/.exec(tok)[0];
      const rest = tok.slice(lead.length);
      const bare = rest.replace(/[,;:)"]+$/, "");
      const tail = rest.slice(bare.length);
      return lead + word(bare, i) + tail;
    }).join("");
  }
  const FIX = { "LTD": "Ltd", "LTD.": "Ltd.", "LLC.": "LLC.", "CO": "Co", "CO.": "Co.", "MD": "MD", "DDS": "DDS" };
  function word(bare, i) {
    if (FIX[bare]) return FIX[bare];
    if (KEEP[bare] || KEEP[bare.replace(/\.$/, "")]) return bare;
    if (i > 0 && SMALL[bare]) return bare.toLowerCase();
    // Short tokens without vowels are acronyms (CHW, PNC); dotted initials (J.P.) stay.
    if (/^[A-Z&]{2,4}$/.test(bare) && !/[AEIOUY]/.test(bare)) return bare;
    if (/^([A-Z]\.)+$/.test(bare)) return bare;
    return capWord(bare);
  }

  // ---------- levels ----------
  // Data and URLs keep the internal values (Elevated / Watch / Clear); people see the labels.
  const LEVELS = ["Elevated", "Watch", "Clear"];
  const LEVEL_LABELS = { Elevated: "High risk", Watch: "Medium risk", Clear: "Low risk" };
  function levelClass(level) {
    return LEVELS.indexOf(level) >= 0 ? level.toLowerCase() : "clear";
  }
  function levelLabel(level) {
    return LEVEL_LABELS[LEVELS.indexOf(level) >= 0 ? level : "Clear"];
  }
  function levelBadge(level, extra) {
    const l = LEVELS.indexOf(level) >= 0 ? level : "Clear";
    return '<span class="lvl lvl-' + levelClass(l) + (extra ? " " + extra : "") + '">' + levelLabel(l) + "</span>";
  }

  // ---------- outcomes ----------
  const OUTCOMES = [
    { key: "drop", label: "Dropped by plaintiff", short: "Dropped" },
    { key: "set", label: "Settled", short: "Settled" },
    { key: "dis", label: "Dismissed by court", short: "Dismissed" },
    { key: "jdg", label: "Judgment", short: "Judgment" },
    { key: "open", label: "Still open", short: "Open" },
    { key: "oth", label: "Other", short: "Other" }
  ];
  const BUCKET = { "Voluntarily dismissed": "drop", "Settled": "set", "Dismissed": "dis", "Judgment": "jdg", "Still open": "open" };
  function outcomeBucket(raw) { return BUCKET[raw] || "oth"; }
  function outcomeChip(raw) {
    const b = outcomeBucket(raw);
    const text = raw && raw !== "Other / blank" ? raw : NR;
    return '<span class="oc oc-' + b + '">' + esc(text) + "</span>";
  }
  // Horizontal stacked bar from an {drop,set,...} count or share object.
  function obar(out, cls) {
    let total = 0;
    OUTCOMES.forEach(o => { total += out && out[o.key] > 0 ? out[o.key] : 0; });
    if (!total) return '<div class="obar ' + (cls || "") + '"><i class="o-empty" style="flex:1"></i></div>';
    return '<div class="obar ' + (cls || "") + '">' + OUTCOMES.filter(o => out[o.key] > 0).map(o =>
      '<i class="o-' + o.key + '" style="flex:' + (+out[o.key]).toFixed(4) + '" title="' + esc(o.label) + '"></i>').join("") + "</div>";
  }

  // Vertical year bars. counts = {2021: 3, ...}; years = [2021..2026].
  function yearBars(counts, years, cls) {
    let max = 0;
    years.forEach(y => { if ((counts[y] || 0) > max) max = counts[y]; });
    return '<div class="yrs ' + (cls || "") + '" style="grid-template-columns:repeat(' + years.length + ',minmax(0,1fr))">' + years.map(y => {
      const n = counts[y] || 0;
      const h = n ? Math.max(6, Math.round(n / max * 100)) : 0;
      return '<div><b>' + (n ? num(n) : "") + '</b><span class="bar"><i class="' + (n ? "" : "zero") + '" style="height:' + (n ? h + "%" : "2px") + '"></i></span><span>' + y + "</span></div>";
    }).join("") + "</div>";
  }
  // Tiny inline bars for table cells.
  function sparkBars(counts, years) {
    let max = 0;
    years.forEach(y => { if ((counts[y] || 0) > max) max = counts[y]; });
    const label = years.map(y => y + ": " + (counts[y] || 0)).join(", ");
    return '<span class="spark" role="img" aria-label="Suits per year ' + esc(label) + '" title="' + esc(label) + '">' + years.map(y => {
      const n = counts[y] || 0;
      return '<i style="height:' + (n ? Math.max(15, Math.round(n / max * 100)) : 6) + '%"' + (n ? "" : ' class="zero"') + "></i>";
    }).join("") + "</span>";
  }

  // "District Court, W.D. Texas" → "W.D. Texas"
  function court(raw) {
    if (raw == null || raw === "") return NR;
    return String(raw).replace(/^(United States )?District Court,?\s*/i, "") || String(raw);
  }
  function caseType(t) {
    return t === "class" ? "Class" : t === "individual" ? "Individual" : NR;
  }
  function ordinal(n) {
    const s = ["th", "st", "nd", "rd"], v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }

  CIV.ui = {
    esc, fmtDate, fmtMonth, year, daysBetween, parseIso, num, pct, money, plural, nr, NR,
    displayName, levelBadge, levelClass, levelLabel, LEVELS,
    OUTCOMES, outcomeBucket, outcomeChip, obar, yearBars, sparkBars,
    court, caseType, ordinal
  };
})(typeof window !== "undefined" ? window : globalThis);
