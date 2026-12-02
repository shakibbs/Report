(function () {
  T.test("caseAssessment: renders for all companies with fallback text and footer", () => {
    TH.checkReport("caseAssessment");
  });

  T.test("caseAssessment: has fee bands, outcome odds and appendix", () => {
    const html = CIV.templates.caseAssessment(TH.contextFor(CIV.data.getCompany("meridian-recovery"), "caseAssessment"));
    T.assert(html.includes("Through class certification"), "fee bands missing");
    T.assert(html.includes("Outcome odds"), "outcome odds missing");
    T.assert(html.includes("$150,000"), "median severity missing");
    T.assert(html.includes("Appendix"), "appendix missing");
  });

  T.test("caseAssessment: company with no cases says all claim types and a single 'No suits' line", () => {
    const html = CIV.templates.caseAssessment(TH.contextFor(CIV.data.getCompany("tallyfold-software"), "caseAssessment"));
    T.assert(html.includes("closed sample case(s) of all claim types."), "odds note wrong");
    T.assert(html.includes("No suits on record."));
    T.assert(!html.includes("No suits filed in the last 24 months."), "redundant second line present");
  });

  T.test("caseAssessment: outcome mix pools closed cases of the same claim types", () => {
    const mix = CIV.templates.caseAssessment.outcomeMix(
      CIV.data.getCompany("harborline-insurance"), CIV.data.getCompanies());
    // Closed Text cases in the sample: SunPeak (Settled) and Harborline (Settled).
    T.assertEqual(mix.n, 2);
    T.assertEqual(mix.rows.find(r => r.status === "Settled").pct, 100);
  });
})();
