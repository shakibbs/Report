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
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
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

  T.test("score: signals reason does not repeat the factor name", () => {
    const f = S()(rec([], { consentLanguage: "no", dncPolicy: "no", optOutWording: "unclear" })).factors[3];
    T.assertEqual(f.reason, "2 of 3 marked no, 1 unclear.");
  });

  T.test("score: zero cases → firm reason says no suits on record", () => {
    const f = S()(rec([])).factors[2];
    T.assertEqual(f.reason, "No suits on record.");
    T.assertEqual(f.level, "Clear");
  });

  T.test("score: ages are whole local days (filed today = 0, yesterday = 1)", () => {
    const asOf = new Date(2026, 11, 2, 23, 30); // local evening
    const ymd = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    const mk = filed => ({ cases: [{ filed, court: "x", claimType: "ATDS", plaintiffFirm: "A", status: "Open", outcomeUsd: null }],
      signals: { consentLanguage: "yes", optOutWording: "yes", dncPolicy: "yes" } });
    T.assert(CIV.score.scoreCompany(mk(ymd(asOf)), asOf).factors[1].reason.includes(" 0 days"), "today should be 0 days");
    T.assert(CIV.score.scoreCompany(mk("2026-12-01"), asOf).factors[1].reason.includes(" 1 days"), "yesterday should be 1 day");
  });

  T.test("score: overall is the highest factor level", () => {
    T.assertEqual(S()(rec([[800, "A"], [900, "A"]])).overall, "Elevated");
    T.assertEqual(S()(rec([[300]])).overall, "Watch");
    T.assertEqual(S()(rec([])).overall, "Clear");
  });
})();
