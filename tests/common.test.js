(function () {
  T.test("templates: AI narrative is HTML-escaped in every report", () => {
    const evil = "<script>alert(1)</script>";
    const c = CIV.data.getCompany("sunpeak-solar");
    for (const r of CIV.reports) {
      const narrative = {};
      for (const s of CIV.claude.SECTIONS[r.type]) narrative[s.key] = s.kind === "list" ? [evil] : evil;
      const html = CIV.templates[r.type](TH.contextFor(c, r.type, narrative));
      T.assert(html.includes("&lt;script&gt;"), r.type + ": escaped script missing");
      T.assert(!html.includes("<script>"), r.type + ": raw script present");
    }
  });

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
