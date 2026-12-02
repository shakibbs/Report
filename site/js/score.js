// Signal level rules (spec §5). Pure functions over cases.json tuples.
// Used by the browser and evaluated by scripts/build-data.mjs, so levels in
// companies.json always come from this file.
(function (root) {
  const CIV = root.CIV = root.CIV || {};

  const RANK = { Clear: 0, Watch: 1, Elevated: 2 };
  const LEVELS = ["Clear", "Watch", "Elevated"];
  const DAY = 86400000;
  const WINDOW = 730;  // "last two years"
  const RECENT = 183;  // "last six months"

  // cases.json tuple positions
  const I = { filed: 0, type: 4, firms: 8, rpi: 10 };

  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  function toUtc(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null;
  }
  function fmtDate(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
    return m ? MONTHS[+m[2] - 1] + " " + (+m[3]) + ", " + m[1] : "";
  }
  const plural = (n, word) => n + " " + word + (n === 1 ? "" : "s");

  function firmsOf(str) {
    const seen = {};
    String(str || "").split(";").forEach(f => {
      // "Paronich Law, P.C." and "Paronich Law PC" count as one firm.
      const k = f.toLowerCase().replace(/[.,'’]/g, "").replace(/\s+/g, " ").trim();
      if (k) seen[k] = true;
    });
    return Object.keys(seen);
  }

  function scoreCompany(cases, asOf) {
    cases = cases || [];
    const ref = toUtc(asOf);
    const asOfText = fmtDate(asOf);
    const age = c => {
      const t = toUtc(c[I.filed]);
      return t == null || ref == null ? null : Math.round((ref - t) / DAY);
    };
    const inWindow = c => { const a = age(c); return a != null && a >= 0 && a <= WINDOW; };

    // Suit frequency
    const recentN = cases.filter(inWindow).length;
    const freq = {
      name: "Suit frequency",
      level: recentN >= 2 ? "Elevated" : recentN === 1 ? "Watch" : "Clear",
      reason: recentN
        ? plural(recentN, "suit") + " filed in the two years to " + asOfText + "."
        : "No suits filed in the two years to " + asOfText + "."
    };

    // Recency
    let newest = null;
    cases.forEach(c => {
      const a = age(c);
      if (a != null && a >= 0 && (newest == null || a < newest.age)) newest = { age: a, date: c[I.filed] };
    });
    const recency = { name: "Recency" };
    if (!newest) {
      recency.level = "Clear";
      recency.reason = "No suits on record.";
    } else {
      recency.level = newest.age <= RECENT ? "Elevated" : newest.age <= WINDOW ? "Watch" : "Clear";
      recency.reason = "Newest suit filed " + fmtDate(newest.date) + ", " + plural(newest.age, "day") + " before the data snapshot.";
    }

    // Repeat litigants
    const repeatPlaintiff = cases.some(c => (c[I.rpi] || 0) >= 2);
    const firmCount = {};
    cases.forEach(c => firmsOf(c[I.firms]).forEach(f => { firmCount[f] = (firmCount[f] || 0) + 1; }));
    let topFirm = 0;
    for (const f in firmCount) if (firmCount[f] > topFirm) topFirm = firmCount[f];
    const repeat = { name: "Repeat litigants" };
    if (repeatPlaintiff) {
      repeat.level = "Elevated";
      repeat.reason = "The same plaintiff has sued this company more than once.";
    } else if (topFirm >= 2) {
      repeat.level = "Elevated";
      repeat.reason = "The same law firm appears in " + topFirm + " suits.";
    } else {
      repeat.level = "Clear";
      repeat.reason = "No plaintiff or law firm appears in more than one suit.";
    }

    // Class actions
    const classes = cases.filter(c => c[I.type] === "class");
    const recentClass = classes.filter(inWindow).length;
    const cls = { name: "Class actions" };
    if (recentClass) {
      cls.level = "Elevated";
      cls.reason = plural(recentClass, "class action") + " filed in the two years to " + asOfText + ".";
    } else if (classes.length) {
      cls.level = "Watch";
      cls.reason = plural(classes.length, "class action") + " on record, none in the two years to " + asOfText + ".";
    } else {
      cls.level = "Clear";
      cls.reason = "No class actions on record.";
    }

    const factors = [freq, recency, repeat, cls];
    let top = 0;
    factors.forEach(f => { if (RANK[f.level] > top) top = RANK[f.level]; });
    return { overall: LEVELS[top], factors };
  }

  CIV.score = { scoreCompany, RANK };
})(typeof window !== "undefined" ? window : globalThis);
