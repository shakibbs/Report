// data.js: search, filters, stats, remediation and the watchlist.
(function () {
  const D = () => CIV.data;
  const load = () => D().useFixture(CIV_FIXTURE);

  T.test("data: useFixture indexes companies by id", () => {
    load();
    T.assertEqual(D().companies.length, 4);
    T.assertEqual(D().get("big-caller").name, "Big Caller Inc.");
    T.assertEqual(D().get("nope"), null);
    T.assertEqual(D().get("constructor"), null, "no prototype keys");
    T.assertEqual(D().casesFor("quiet-lender").length, 2);
    T.assertEqual(D().casesFor("nope").length, 0);
  });

  T.test("data: one letter matches names starting with it", () => {
    load();
    const hits = D().search("b");
    T.assert(hits.length > 0, "one letter finds companies");
    hits.forEach(c => T.assert(/^b/i.test(CIV.ui.displayName(c.name)), c.name + " starts with b"));
    T.assertEqual(D().search("B").length, hits.length, "case-insensitive");
    T.assertEqual(D().filter({ q: "b" }).length, hits.length, "companies list filters on one letter");
  });

  T.test("data: names starting with the query rank first", () => {
    load();
    const all = D().companies.filter(c => /caller/i.test(c.name));
    const hits = D().search("cal");
    T.assert(hits.length >= 1);
    const starts = hits.map(c => /^cal/i.test(CIV.ui.displayName(c.name)));
    T.assert(starts.indexOf(false) < 0 || starts.lastIndexOf(true) < starts.indexOf(false), "prefix matches before other matches");
    T.assert(all.length >= 0);
  });

  T.test("data: search is name-contains, case-insensitive", () => {
    load();
    T.assertEqual(D().search("").length, 0);
    T.assertEqual(D().search("CALLER").map(c => c.id).join(), "big-caller");
    T.assertEqual(D().search("lender").map(c => c.id).join(), "quiet-lender");
    T.assertEqual(D().search("big caller inc").map(c => c.id).join(), "big-caller", "punctuation ignored");
    T.assertEqual(D().search("zzz").length, 0);
  });

  T.test("data: search ranks by suit count and respects the limit", () => {
    load();
    const ids = D().search("er").map(c => c.id); // Big Caller (6), Quiet Lender (2), Mystery (1)
    T.assertEqual(ids.join(), "big-caller,quiet-lender,mystery-holdings");
    T.assertEqual(D().search("er", 2).length, 2);
  });

  T.test("data: filter by level, sector, state (none = not recorded) and sort", () => {
    load();
    T.assertEqual(D().filter({ level: "Elevated" }).map(c => c.id).join(), "big-caller,quiet-lender");
    T.assertEqual(D().filter({ sector: "none" }).map(c => c.id).join(), "mystery-holdings");
    T.assertEqual(D().filter({ state: "Texas" }).map(c => c.id).join(), "quiet-lender");
    T.assertEqual(D().filter({ sort: "name" }).map(c => c.id).join(), "big-caller,mystery-holdings,old-suit,quiet-lender");
    T.assertEqual(D().filter({ sort: "newest" })[0].id, "big-caller");
    T.assertEqual(D().filter({ q: "hold", level: "Watch" }).map(c => c.id).join(), "mystery-holdings");
    T.assertEqual(D().filter({ q: "er", level: "Elevated" }).map(c => c.id).join(), "big-caller,quiet-lender");
  });

  T.test("data: companyStats counts years, read complaints and median days", () => {
    load();
    const st = D().companyStats(D().get("big-caller"));
    T.assertEqual(st.perYear[2022], 1);
    T.assertEqual(st.perYear[2026], 2);
    T.assertEqual(st.read, 5, "one complaint not read");
    T.assertEqual(st.closed, 4);
    T.assertEqual(st.medianDays, 149);
    T.assertEqual(st.claims[0].col, "claims_autodialer_no_consent");
    T.assertEqual(st.years[0], 2021);
    T.assertEqual(st.years[st.years.length - 1], 2026);
  });

  T.test("data: remediation maps the company's top claims to practices", () => {
    load();
    const r = D().remediation(D().get("big-caller"), null, 5);
    T.assertEqual(r.fallback, null);
    T.assertEqual(r.read, 5);
    T.assertEqual(r.items[0].col, "claims_autodialer_no_consent");
    T.assertEqual(r.items[0].count, 3);
    T.assert(r.items.every(i => i.fix && i.cite), "fix and cite");
  });

  T.test("data: remediation falls back to the national top 3 when no complaints were read", () => {
    load();
    const r = D().remediation(D().get("mystery-holdings"));
    T.assertEqual(r.fallback, "none-read");
    T.assertEqual(r.read, 0);
    T.assertEqual(r.items.length, 3);
    // fixture national counts: autodialer 6, DNC 2, then stop/voice 1 each
    T.assertEqual(r.items[0].col, "claims_autodialer_no_consent");
    T.assertEqual(r.items[1].col, "claims_do_not_call_registry");
    T.assert(r.items[0].nationalShare > 0 && r.items[0].nationalShare <= 1);
  });

  T.test("data: latest filings are newest first and carry no plaintiff fields", () => {
    load();
    const rows = D().latestFilings(3);
    T.assertEqual(rows[0].filed, "2026-06-20");
    T.assertEqual(rows.length, 3);
    T.assertEqual(Object.keys(rows[0]).sort().join(), "court,filed,id,type");
  });

  T.test("data: market counts suits in the 12 months to the newest filing", () => {
    load();
    const mk = D().market();
    T.assertEqual(mk.to, "2026-06-20");
    T.assertEqual(mk.from, "2025-06-20");
    T.assertEqual(mk.total, 5); // filed after 2025-06-20: 3 big-caller + 2 quiet-lender
    T.assertEqual(mk.cls, 2);
    T.assertEqual(mk.sectors[0].sector, "Administrative, Support, Waste Mgmt and Remediation");
  });

  // ---------- watchlist ----------
  function fakeStorage() {
    const s = {};
    return { getItem: k => (k in s ? s[k] : null), setItem: (k, v) => { s[k] = String(v); }, _s: s };
  }

  T.test("watchlist: defaults to Elevated/Watch companies by suits when none are stored", () => {
    load();
    const w = D().makeWatchlist(fakeStorage());
    T.assertEqual(w.ids().join(), "big-caller,quiet-lender,mystery-holdings");
  });

  T.test("watchlist: add/remove persist to storage", () => {
    load();
    const st = fakeStorage();
    const w = D().makeWatchlist(st);
    T.assert(w.add("old-suit"));
    T.assert(!w.add("old-suit"), "no duplicates");
    T.assert(!w.add("not-a-company"), "unknown ids rejected");
    T.assert(w.has("old-suit"));
    T.assert(w.remove("big-caller"));
    T.assertEqual(JSON.parse(st._s["civ.watchlist"]).join(), "quiet-lender,mystery-holdings,old-suit");
    const w2 = D().makeWatchlist(st);
    T.assertEqual(w2.ids().join(), "quiet-lender,mystery-holdings,old-suit", "reloads from storage");
    T.assertEqual(w2.toggle("old-suit"), false);
    T.assertEqual(w2.toggle("old-suit"), true);
  });

  T.test("watchlist: works without storage and when storage throws", () => {
    load();
    const none = D().makeWatchlist(null);
    T.assert(none.remove("big-caller"));
    T.assert(!none.has("big-caller"));
    const throwing = { getItem() { throw new Error("denied"); }, setItem() { throw new Error("denied"); } };
    const w = D().makeWatchlist(throwing);
    T.assertEqual(w.ids().length, 3);
    T.assert(w.add("old-suit"));
    T.assert(w.has("old-suit"), "kept in memory");
    const bad = { getItem: () => "{not json", setItem() {} };
    T.assertEqual(D().makeWatchlist(bad).ids().length, 3, "corrupt storage falls back to defaults");
  });
})();
