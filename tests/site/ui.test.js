// ui.js helpers: escaping, fixed-format dates and numbers, display names.
(function () {
  const U = () => CIV.ui;

  T.test("ui: esc escapes HTML special characters and handles null", () => {
    T.assertEqual(U().esc('<a href="x">O\'Neil & Co</a>'), "&lt;a href=&quot;x&quot;&gt;O&#39;Neil &amp; Co&lt;/a&gt;");
    T.assertEqual(U().esc(null), "");
    T.assertEqual(U().esc(undefined), "");
    T.assertEqual(U().esc(0), "0");
  });

  T.test("ui: fmtDate uses a fixed format without locale or time zone", () => {
    T.assertEqual(U().fmtDate("2023-05-31"), "May 31, 2023");
    T.assertEqual(U().fmtDate("2026-01-01"), "Jan 1, 2026");
    T.assertEqual(U().fmtDate("2021-12-31T23:59:59Z"), "Dec 31, 2021");
    T.assertEqual(U().fmtDate(null), "");
    T.assertEqual(U().fmtDate("garbage", "Not recorded"), "Not recorded");
    T.assertEqual(U().fmtDate("2023-13-01", "-"), "-");
    T.assertEqual(U().fmtMonth("2025-07-01"), "Jul 2025");
  });

  T.test("ui: daysBetween counts UTC days", () => {
    T.assertEqual(U().daysBetween("2026-03-01", "2026-11-18"), 262);
    T.assertEqual(U().daysBetween("2024-02-28", "2024-03-01"), 2);
    T.assertEqual(U().daysBetween(null, "2024-03-01"), null);
  });

  T.test("ui: numbers, percents and money never print NaN", () => {
    T.assertEqual(U().num(9765), "9,765");
    T.assertEqual(U().num(1234567), "1,234,567");
    T.assertEqual(U().num(NaN), "0");
    T.assertEqual(U().pct(0.467), "47%");
    T.assertEqual(U().pct(0 / 0), "0%");
    T.assertEqual(U().money(7500), "$7,500");
    T.assertEqual(U().money(2500000), "$2.5M");
    T.assertEqual(U().money(null), "Not recorded");
    T.assertEqual(U().plural(1, "suit"), "1 suit");
    T.assertEqual(U().plural(2, "company", "companies"), "2 companies");
  });

  T.test("ui: displayName title-cases ALL CAPS names and keeps suffixes", () => {
    T.assertEqual(U().displayName("CITIBANK, N.A."), "Citibank, N.A.");
    T.assertEqual(U().displayName("KOHL'S, INC."), "Kohl's, Inc.");
    T.assertEqual(U().displayName("CHW GROUP, INC."), "CHW Group, Inc.");
    T.assertEqual(U().displayName("CAPITAL ONE BANK (USA), N.A."), "Capital One Bank (USA), N.A.");
    T.assertEqual(U().displayName("BANK OF AMERICA"), "Bank of America");
    T.assertEqual(U().displayName("Fashion Nova, LLC"), "Fashion Nova, LLC", "mixed case untouched");
    T.assertEqual(U().displayName(null), "");
  });

  T.test("ui: outcome buckets and chips", () => {
    T.assertEqual(U().outcomeBucket("Voluntarily dismissed"), "drop");
    T.assertEqual(U().outcomeBucket("Settled"), "set");
    T.assertEqual(U().outcomeBucket("Administrative close"), "oth");
    T.assert(U().outcomeChip("Other / blank").indexOf("Not recorded") >= 0);
    T.assert(U().outcomeChip("<b>").indexOf("<b>") < 0, "chip escapes");
  });

  T.test("ui: court strips the District Court prefix", () => {
    T.assertEqual(U().court("District Court, W.D. Texas"), "W.D. Texas");
    T.assertEqual(U().court(null), "Not recorded");
  });

  T.test("ui: bars render with zero data and no NaN", () => {
    const html = U().obar({ drop: 0, set: 0, dis: 0, jdg: 0, open: 0, oth: 0 }) +
      U().yearBars({}, [2021, 2022]) + U().sparkBars({}, [2021, 2022]);
    T.assert(!/NaN|undefined|Infinity/.test(html), html);
  });
})();
