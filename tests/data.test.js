(function () {
  const IDS = ["sunpeak-solar", "meridian-recovery", "harborline-insurance",
    "brightnest-home", "tallyfold-software", "cobblestone-market"];

  T.test("data: six companies with the expected ids", () => {
    const ids = CIV.data.getCompanies().map(c => c.id);
    T.assertEqual(ids.join(","), IDS.join(","));
  });

  T.test("data: getCompany returns a record or null", () => {
    T.assertEqual(CIV.data.getCompany("sunpeak-solar").name, "SunPeak Solar Leads LLC");
    T.assertEqual(CIV.data.getCompany("no-such-company"), null);
  });

  T.test("data: every website uses a .example domain", () => {
    for (const c of CIV.data.getCompanies()) {
      T.assert(/\.example$/.test(c.website), c.id + " website " + c.website);
    }
  });

  T.test("data: every record has the fields in spec §3", () => {
    for (const c of CIV.data.getCompanies()) {
      for (const k of ["id", "name", "industry", "state", "employees", "revenueBand", "website",
        "cases", "signals", "baseRate", "severity", "boundDate", "priorLevel", "fallback"]) {
        T.assert(c[k] !== undefined, c.id + " missing " + k);
      }
      for (const r of ["snapshot", "caseAssessment", "signalCard", "peMemo"]) {
        T.assert(c.fallback[r], c.id + " missing fallback." + r);
      }
      for (const k of c.cases) {
        T.assert(/^\d{4}-\d{2}-\d{2}$/.test(k.filed), c.id + " bad filed date " + k.filed);
        T.assert(["ATDS", "Prerecorded", "Text", "DNC"].includes(k.claimType), c.id + " bad claimType");
        T.assert(["Open", "Settled", "Dismissed", "Judgment"].includes(k.status), c.id + " bad status");
      }
    }
  });
})();
