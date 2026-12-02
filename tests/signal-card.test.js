(function () {
  T.test("signalCard: renders for all companies with fallback text and footer", () => {
    TH.checkReport("signalCard");
  });

  T.test("signalCard: shows level now versus at bind", () => {
    const up = CIV.templates.signalCard(TH.contextFor(CIV.data.getCompany("sunpeak-solar"), "signalCard"));
    T.assert(up.includes("Up from Watch at bind"), "SunPeak should be up from Watch");
    const same = CIV.templates.signalCard(TH.contextFor(CIV.data.getCompany("tallyfold-software"), "signalCard"));
    T.assert(same.includes("Unchanged since bind"), "Tallyfold should be unchanged");
  });

  T.test("signalCard: includes the factor breakdown", () => {
    const html = CIV.templates.signalCard(TH.contextFor(CIV.data.getCompany("harborline-insurance"), "signalCard"));
    for (const name of ["Suit frequency", "Recency", "Plaintiff firm", "Public signals"]) {
      T.assert(html.includes(name), name + " missing");
    }
  });
})();
