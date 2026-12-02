(function () {
  T.test("snapshot: renders for all companies with fallback text and footer", () => {
    TH.checkReport("snapshot");
  });

  T.test("snapshot: shows overall level and suits", () => {
    const html = CIV.templates.snapshot(TH.contextFor(CIV.data.getCompany("sunpeak-solar"), "snapshot"));
    T.assert(html.includes("level-elevated"), "overall badge missing");
    T.assert(html.includes("Halvorsen &amp; Pike LLP"), "suits table missing");
    T.assert(html.includes("Defendant Snapshot"));
  });

  T.test("snapshot: suits heading is 'Suits on record'", () => {
    const html = CIV.templates.snapshot(TH.contextFor(CIV.data.getCompany("sunpeak-solar"), "snapshot"));
    T.assert(html.includes("<h2>Suits on record</h2>"));
    T.assert(!html.includes("Recent suits"));
  });

  T.test("snapshot: loading state when narrative is pending", () => {
    const html = CIV.templates.snapshot(TH.contextFor(CIV.data.getCompany("sunpeak-solar"), "snapshot", { summary: null }));
    T.assert(html.includes("ai-loading"));
  });
})();
