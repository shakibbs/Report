(function (root) {
  function stripTags(s) {
    return s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  }

  function sectionsOf(html) {
    const out = [];
    const re = /<section[^>]*>([\s\S]*?)<\/section>/g;
    let m;
    while ((m = re.exec(html))) out.push(m[1]);
    return out;
  }

  const FIXED_DATE = new Date("2026-12-02T12:00:00Z");

  function contextFor(company, reportType, narrative) {
    return {
      company,
      scores: CIV.score.scoreCompany(company),
      narrative: narrative || company.fallback[reportType],
      meta: CIV.ui.makeMeta("TST", company.id, FIXED_DATE),
      notice: null,
      allCompanies: CIV.data.getCompanies()
    };
  }

  // Spec §9 tests 2 and 4: renders for all 6 companies with fallback text,
  // no empty sections, and the footer text is present.
  function checkReport(reportType) {
    for (const company of CIV.data.getCompanies()) {
      const ctx = contextFor(company, reportType);
      const html = CIV.templates[reportType](ctx);
      const label = company.id + "/" + reportType;
      const sections = sectionsOf(html);
      T.assert(sections.length >= 3, label + ": expected at least 3 sections, got " + sections.length);
      for (const inner of sections) {
        const heading = stripTags((inner.match(/<h2>([\s\S]*?)<\/h2>/) || ["", ""])[1]);
        const body = stripTags(inner.replace(/<h2>[\s\S]*?<\/h2>/, ""));
        T.assert(body.length > 0, label + ": section '" + heading + "' is empty");
      }
      T.assert(!html.includes("ai-loading"), label + ": loading placeholder left in report");
      T.assert(!/undefined|NaN/.test(html), label + ": 'undefined' or 'NaN' in output");
      T.assert(html.includes(CIV.ui.footerText(ctx.meta)), label + ": footer text missing");
    }
  }

  root.TH = { stripTags, sectionsOf, contextFor, checkReport, FIXED_DATE };
})(window);
