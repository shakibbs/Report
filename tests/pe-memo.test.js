(function () {
  T.test("peMemo: renders for all companies with fallback text and footer", () => {
    TH.checkReport("peMemo");
  });

  T.test("peMemo: expected cost uses open suits × severity", () => {
    // SunPeak: 1 open suit, severity 25,000 / 95,000 / 450,000.
    const html = CIV.templates.peMemo(TH.contextFor(CIV.data.getCompany("sunpeak-solar"), "peMemo"));
    T.assert(html.includes("$25,000") && html.includes("$95,000") && html.includes("$450,000"), "cost range missing");
    T.assert(html.includes("1 open suit"), "open suit count missing");
  });

  T.test("peMemo: no open suits shows per-suit range and base rate", () => {
    const html = CIV.templates.peMemo(TH.contextFor(CIV.data.getCompany("tallyfold-software"), "peMemo"));
    T.assert(html.includes("No open suits"), "no-open text missing");
    T.assert(html.includes("0.9 suits per 1,000 firms"), "base rate missing");
  });

  T.test("peMemo: R&W notes follow the overall level", () => {
    const el = CIV.templates.peMemo(TH.contextFor(CIV.data.getCompany("sunpeak-solar"), "peMemo"));
    T.assert(el.includes("specific TCPA indemnity"), "Elevated R&W text missing");
    const cl = CIV.templates.peMemo(TH.contextFor(CIV.data.getCompany("cobblestone-market"), "peMemo"));
    T.assert(cl.includes("Standard compliance reps"), "Clear R&W text missing");
  });

  T.test("peMemo: management questions render as a list", () => {
    const html = CIV.templates.peMemo(TH.contextFor(CIV.data.getCompany("sunpeak-solar"), "peMemo"));
    T.assertEqual((html.match(/<li>/g) || []).length >= 5, true);
  });
})();
