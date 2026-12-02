// Rule-based scoring (spec §4). Pure function, no AI.
(function (CIV) {
  const DAY_MS = 86400000;
  const RECENT_DAYS = 183;  // "last 6 months"
  const WINDOW_DAYS = 730;  // "last 24 months"
  const RANK = { Clear: 0, Watch: 1, Elevated: 2 };

  function daysSince(dateStr, asOf) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
    const filed = m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(dateStr);
    const today = new Date(asOf.getFullYear(), asOf.getMonth(), asOf.getDate());
    return Math.round((today.getTime() - filed.getTime()) / DAY_MS);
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
    if (!cases.length) return { name: "Plaintiff firm", level: "Clear", reason: "No suits on record." };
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
    const reason = no + " of 3 marked no, " + unclear + " unclear.";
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
