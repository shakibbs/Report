// Hash router parsing and building (spec §4).
(function () {
  const R = () => CIV.router;

  T.test("router: empty and root hashes go to the dashboard", () => {
    ["", "#", "#/", "#//"].forEach(h => T.assertEqual(R().parse(h).page, "dashboard", JSON.stringify(h)));
  });

  T.test("router: companies, company and report routes", () => {
    T.assertEqual(R().parse("#/companies").page, "companies");
    const c = R().parse("#/company/citibank");
    T.assertEqual(c.page, "company");
    T.assertEqual(c.id, "citibank");
    const r = R().parse("#/report/big-caller/signalCard");
    T.assertEqual(r.page, "report");
    T.assertEqual(r.id, "big-caller");
    T.assertEqual(r.type, "signalCard");
    T.assertEqual(R().parse("#/report/big-caller").type, "snapshot", "type defaults to snapshot");
  });

  T.test("router: unknown paths are notFound", () => {
    ["#/nope", "#/company", "#/company/a/b", "#/companies/x", "#/report/a/b/c"].forEach(h =>
      T.assertEqual(R().parse(h).page, "notFound", h));
  });

  T.test("router: query parameters are parsed and decoded", () => {
    const r = R().parse("#/companies?q=bank%20of&level=Elevated&page=2&sector=Finance+and+Insurance");
    T.assertEqual(r.page, "companies");
    T.assertEqual(r.query.q, "bank of");
    T.assertEqual(r.query.level, "Elevated");
    T.assertEqual(r.query.page, "2");
    T.assertEqual(r.query.sector, "Finance and Insurance");
  });

  T.test("router: malformed escapes do not throw", () => {
    const r = R().parse("#/companies?q=%E0%A4%A&x");
    T.assertEqual(r.page, "companies");
    T.assertEqual(r.query.x, "");
  });

  T.test("router: href builds hashes, drops empty values and round-trips", () => {
    T.assertEqual(R().href("/companies", { q: "", level: null }), "#/companies");
    const h = R().href("/companies", { q: "AT&T bank", sector: "Retail Trade", page: 3 });
    const r = R().parse(h);
    T.assertEqual(r.query.q, "AT&T bank");
    T.assertEqual(r.query.sector, "Retail Trade");
    T.assertEqual(r.query.page, "3");
    T.assertEqual(R().parse(R().href("/company/a b")).id, "a b");
  });
})();
