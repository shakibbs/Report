// Signal level rules (spec §5). Reference date is the data snapshot, never today.
(function () {
  const AS_OF = "2026-11-18";
  const FX = CIV_FIXTURE;
  const S = () => CIV.score.scoreCompany;

  // ISO date n days before AS_OF (UTC, so no DST drift).
  function daysBefore(n) {
    const t = Date.UTC(2026, 10, 18) - n * 86400000;
    return new Date(t).toISOString().slice(0, 10);
  }

  // Case tuple in the cases.json shape:
  // [date_filed, date_closed, court, judge, case_type, outcome, days_open, claims, lawFirms, docket, repeatPlaintiffIndex, stl, jdg]
  function mk(daysAgo, opts) {
    const o = opts || {};
    return [daysBefore(daysAgo), null, "District Court, D. Test", null, o.type || "individual", "Still open",
      null, 32, o.firms || "", "1:00-cv-" + String(daysAgo).padStart(5, "0"), o.rpi || 1, null, null];
  }

  function factor(result, name) {
    const f = result.factors.find(x => x.name === name);
    T.assert(f, "missing factor " + name);
    return f;
  }
  const lvl = (cases, name) => factor(S()(cases, AS_OF), name).level;

  // ---------- shape ----------
  T.test("score: exposes scoreCompany and RANK", () => {
    T.assertEqual(typeof S(), "function");
    T.assertEqual(CIV.score.RANK.Clear, 0);
    T.assertEqual(CIV.score.RANK.Watch, 1);
    T.assertEqual(CIV.score.RANK.Elevated, 2);
  });

  T.test("score: four factors in spec order, each with a one-sentence reason", () => {
    const r = S()(FX.cases["big-caller"], AS_OF);
    T.assertEqual(r.factors.map(f => f.name).join("|"), "Suit frequency|Recency|Repeat litigants|Class actions");
    for (const f of r.factors) {
      T.assert(typeof f.reason === "string" && f.reason.length > 10, f.name + " reason");
      T.assert(/\.$/.test(f.reason), f.name + " reason ends with a period");
      T.assert(!/undefined|NaN|null/.test(f.reason), f.name + " reason has no undefined/NaN: " + f.reason);
      T.assert(!/violat|den(y|ied)|approv/i.test(f.reason), f.name + " reason uses a banned word");
      T.assert(["Elevated", "Watch", "Clear"].indexOf(f.level) >= 0, f.name + " level");
    }
  });

  T.test("score: no cases at all scores Clear with reasons", () => {
    const r = S()([], AS_OF);
    T.assertEqual(r.overall, "Clear");
    T.assertEqual(r.factors.length, 4);
    r.factors.forEach(f => T.assertEqual(f.level, "Clear", f.name));
  });

  // ---------- Suit frequency ----------
  T.test("score: suit frequency — 2 suits in last 730 days is Elevated", () => {
    T.assertEqual(lvl([mk(730), mk(10)], "Suit frequency"), "Elevated");
  });
  T.test("score: suit frequency — 1 suit in last 730 days is Watch", () => {
    T.assertEqual(lvl([mk(730), mk(731), mk(2000)], "Suit frequency"), "Watch");
  });
  T.test("score: suit frequency — 0 suits in last 730 days is Clear", () => {
    T.assertEqual(lvl([mk(731), mk(1500)], "Suit frequency"), "Clear");
  });

  // ---------- Recency ----------
  T.test("score: recency — newest suit 183 days old is Elevated", () => {
    T.assertEqual(lvl([mk(183), mk(900)], "Recency"), "Elevated");
  });
  T.test("score: recency — newest suit 184 days old is Watch", () => {
    T.assertEqual(lvl([mk(184)], "Recency"), "Watch");
  });
  T.test("score: recency — newest suit 730 days old is Watch", () => {
    T.assertEqual(lvl([mk(730)], "Recency"), "Watch");
  });
  T.test("score: recency — newest suit 731 days old is Clear", () => {
    T.assertEqual(lvl([mk(731), mk(1200)], "Recency"), "Clear");
  });
  T.test("score: recency uses the newest suit regardless of order", () => {
    T.assertEqual(lvl([mk(50), mk(1200)], "Recency"), "Elevated");
    T.assertEqual(lvl([mk(1200), mk(50)], "Recency"), "Elevated");
  });

  // ---------- Repeat litigants ----------
  T.test("score: repeat litigants — repeat plaintiff index 2 is Elevated", () => {
    T.assertEqual(lvl([mk(3000), mk(2900, { rpi: 2 })], "Repeat litigants"), "Elevated");
  });
  T.test("score: repeat litigants — same law firm in 2 suits is Elevated", () => {
    T.assertEqual(lvl([mk(3000, { firms: "Alpha Law; Beta LLP" }), mk(2900, { firms: "Beta LLP" })], "Repeat litigants"), "Elevated");
  });
  T.test("score: repeat litigants — firm listed twice in one suit does not count", () => {
    T.assertEqual(lvl([mk(3000, { firms: "Alpha Law; Alpha Law" }), mk(2900, { firms: "Beta LLP" })], "Repeat litigants"), "Clear");
  });
  T.test("score: repeat litigants — distinct plaintiffs and firms is Clear", () => {
    T.assertEqual(lvl([mk(10, { firms: "Alpha Law" }), mk(20, { firms: "Beta LLP" }), mk(30)], "Repeat litigants"), "Clear");
  });
  T.test("score: repeat litigants never yields Watch", () => {
    T.assertEqual(lvl([mk(10)], "Repeat litigants"), "Clear");
  });

  // ---------- Class actions ----------
  T.test("score: class actions — class action filed 730 days ago is Elevated", () => {
    T.assertEqual(lvl([mk(730, { type: "class" })], "Class actions"), "Elevated");
  });
  T.test("score: class actions — class action only older than 730 days is Watch", () => {
    T.assertEqual(lvl([mk(731, { type: "class" }), mk(5)], "Class actions"), "Watch");
  });
  T.test("score: class actions — no class action is Clear", () => {
    T.assertEqual(lvl([mk(5), mk(731)], "Class actions"), "Clear");
  });

  // ---------- Overall ----------
  T.test("score: overall is the highest factor level", () => {
    // Only Watch factors: 1 suit 400 days ago, individual, no repeats.
    T.assertEqual(S()([mk(400)], AS_OF).overall, "Watch");
    // Only one Elevated factor (repeat firm) on old suits.
    T.assertEqual(S()([mk(3000, { firms: "Alpha" }), mk(2900, { firms: "Alpha" })], AS_OF).overall, "Elevated");
    // Old class action only → Watch.
    T.assertEqual(S()([mk(3000, { type: "class" })], AS_OF).overall, "Watch");
    // Everything old → Clear.
    T.assertEqual(S()([mk(3000), mk(2000)], AS_OF).overall, "Clear");
  });

  T.test("score: reference date is the snapshot passed in, not today", () => {
    const cases = [mk(10)];
    T.assertEqual(S()(cases, AS_OF).overall, "Elevated");
    T.assertEqual(S()(cases, "2030-01-01").overall, "Clear");
  });

  // ---------- Fixture companies ----------
  const EXPECTED = {
    "old-suit": { overall: "Clear", f: ["Clear", "Clear", "Clear", "Clear"] },
    "big-caller": { overall: "Elevated", f: ["Elevated", "Elevated", "Elevated", "Elevated"] },
    "quiet-lender": { overall: "Elevated", f: ["Elevated", "Watch", "Clear", "Clear"] },
    "mystery-holdings": { overall: "Watch", f: ["Watch", "Watch", "Clear", "Clear"] }
  };

  T.test("score: fixture companies score to their expected levels", () => {
    for (const id in EXPECTED) {
      const r = S()(FX.cases[id], FX.meta.snapshot);
      T.assertEqual(r.overall, EXPECTED[id].overall, id);
      T.assertEqual(r.factors.map(f => f.level).join(","), EXPECTED[id].f.join(","), id + " factors");
    }
  });

  T.test("score: fixture companies.json level/factors match scoreCompany output", () => {
    for (const c of FX.companies) {
      const r = S()(FX.cases[c.id], FX.meta.snapshot);
      T.assertEqual(c.level, r.overall, c.id + " level");
      T.assertEqual(JSON.stringify(c.factors), JSON.stringify(r.factors), c.id + " factors");
    }
  });
})();
