// Pages render to HTML strings from fixture data (no DOM needed).
(function () {
  const load = () => CIV.data.useFixture(CIV_FIXTURE);
  const route = h => CIV.router.parse(h);
  const BAD = /undefined|NaN|Infinity|\[object Object\]|null</;
  // Things that would only appear if a plaintiff name or case caption leaked into a page.
  const PLAINTIFF = /plaintiff_name|pkey|[A-Za-z]+,? vs?\. [A-Z]|Jane Q\. Leak/;

  function assertClean(html, where) {
    const m = BAD.exec(html);
    T.assert(!m, where + " contains " + (m && m[0]) + " near: " + (m && html.slice(Math.max(0, m.index - 80), m.index + 40)));
    const p = PLAINTIFF.exec(html);
    T.assert(!p, where + " contains a plaintiff-looking string: " + (p && p[0]));
  }
  // Every panel heading is followed by some content before the panel closes.
  function assertNoEmptyPanels(html, where) {
    const panels = html.split('<div class="panel').slice(1);
    panels.forEach((p, i) => {
      const text = p.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      T.assert(text.length > 30, where + " panel " + i + " looks empty: " + text);
    });
  }

  T.test("company page renders every fixture company cleanly", () => {
    load();
    CIV_FIXTURE.companies.forEach(c => {
      const html = CIV.pages.company.render(route("#/company/" + c.id));
      assertClean(html, c.id);
      assertNoEmptyPanels(html, c.id);
      ["How the suits ended", "Suits per year", "What it’s accused of", "Remediation: fix these first", "Every suit",
        ">Report</a>", "Similar companies", "Why " + CIV.ui.levelLabel(c.level).toLowerCase()].forEach(h =>
        T.assert(html.indexOf(h) >= 0, c.id + " missing section " + h));
      T.assert(html.indexOf(CIV.ui.esc(CIV.ui.displayName(c.name))) >= 0, c.id + " shows its name");
    });
  });

  T.test("level labels: High / Medium / Low risk in place of Elevated / Watch / Clear", () => {
    load();
    T.assertEqual(CIV.ui.levelLabel("Elevated"), "High risk");
    T.assertEqual(CIV.ui.levelLabel("Watch"), "Medium risk");
    T.assertEqual(CIV.ui.levelLabel("Clear"), "Low risk");
    T.assertEqual(CIV.ui.levelLabel("bogus"), "Low risk");
    const html = CIV.pages.company.render(route("#/company/quiet-lender"));
    T.assert(html.indexOf("Why high risk") >= 0, "why heading");
    T.assert(html.indexOf(">Medium risk</em>") >= 0, "factor labels");
    T.assert(!/>(Elevated|Watch|Clear)</.test(html), "internal level names never shown");
    const dash = CIV.pages.dashboard.render(route("#/"));
    T.assert(!/>(Elevated|Watch|Clear)</.test(dash) && !/ Elevated\b/.test(dash), "dashboard uses plain labels");
  });

  T.test("company page: missing fields show Not recorded", () => {
    load();
    const html = CIV.pages.company.render(route("#/company/mystery-holdings"));
    T.assert(html.indexOf("Not recorded") >= 0);
    T.assert(html.indexOf("Sued <b>once</b> in 2025") >= 0, "one-suit wording");
    T.assert(html.indexOf("Judge not recorded") >= 0);
  });

  T.test("company page: remediation falls back to national claims when none were read", () => {
    load();
    const html = CIV.pages.company.render(route("#/company/mystery-holdings"));
    T.assert(html.indexOf("No complaints have been read for this company yet") >= 0, "fallback notice");
    T.assert(html.indexOf("of complaints nationally") >= 0, "national tags");
    T.assertEqual((html.match(/class="fix"/g) || []).length, 3);
    const own = CIV.pages.company.render(route("#/company/big-caller"));
    T.assert(own.indexOf("in 3 of 5 read complaints") >= 0, "own counts use read complaints");
    T.assert(own.indexOf("nationally") < 0 || own.indexOf("No complaints have been read") < 0);
  });

  T.test("company page: suits table is newest first, shows repeat plaintiff but no names", () => {
    load();
    const html = CIV.pages.company.render(route("#/company/big-caller"));
    T.assert(html.indexOf("Jun 20, 2026") < html.indexOf("Feb 1, 2022"), "newest first");
    T.assert(html.indexOf("Repeat plaintiff (2nd suit)") >= 0);
    T.assert(html.indexOf("Judgment $250,000") >= 0);
  });

  T.test("company page escapes data values", () => {
    const fx = JSON.parse(JSON.stringify(CIV_FIXTURE));
    fx.companies[1].name = "<script>alert(1)</script> Caller";
    fx.companies[1].industry = "A & B <i>";
    fx.cases["big-caller"][0][2] = "<img src=x>";
    fx.companies[1].plaintiff_name = "Jane Q. Leak";
    CIV.data.useFixture(fx);
    const html = CIV.pages.company.render(route("#/company/big-caller"));
    T.assert(html.indexOf("<script>") < 0 && html.indexOf("<img") < 0 && html.indexOf("B <i>") < 0, "raw tags leaked");
    T.assert(html.indexOf("&lt;script&gt;") >= 0);
    assertClean(html, "escaped");
  });

  T.test("company page: unknown id shows Company not found", () => {
    load();
    const html = CIV.pages.company.render(route("#/company/no-such-co"));
    T.assert(html.indexOf("Company not found") >= 0);
    T.assert(html.indexOf("#/companies") >= 0);
  });

  T.test("company page: a single Report button links to the report route", () => {
    load();
    const html = CIV.pages.company.render(route("#/company/quiet-lender"));
    T.assert(html.indexOf('name="rtype"') < 0, "no report-type radio list");
    const link = 'href="#/report/quiet-lender/' + CIV.reportTypes[0].type + '">Report</a>';
    T.assertEqual(html.split(link).length - 1, 2, "Report button in the header and in the side column");
  });

  T.test("companies page: filters from the query, count and no-match message", () => {
    load();
    let html = CIV.pages.companies.render(route("#/companies?level=Elevated"));
    assertClean(html, "companies");
    T.assert(html.indexOf("<b>2</b> companies") >= 0, "count");
    T.assert(html.indexOf('<option value="Elevated" selected>High risk</option>') >= 0, "filter state shown with its plain label");
    T.assert(html.indexOf("<span>Lawsuit risk</span>") >= 0 && html.indexOf("<th>Lawsuit risk</th>") >= 0 && html.indexOf("sued again under the TCPA") >= 0, "Risk filter and column");
    T.assert(html.indexOf(">High risk</span>") >= 0, "badges show the plain label");
    T.assert(!/>(Elevated|Watch|Clear)</.test(html), "internal level names never shown");
    html = CIV.pages.companies.render(route("#/companies?q=zzzz"));
    T.assert(html.indexOf("No companies match “zzzz”") >= 0);
    html = CIV.pages.companies.render(route("#/companies?q=%3Cbx%3E"));
    T.assert(html.indexOf("<bx>") < 0 && html.indexOf("“&lt;bx&gt;”") >= 0, "query escaped");
  });

  T.test("companies page: state round-trips through the query", () => {
    const P = CIV.pages.companies;
    const s = P.state({ q: " bank ", level: "Bogus", sort: "name", page: "3" });
    T.assertEqual(s.q, "bank");
    T.assertEqual(s.level, "");
    T.assertEqual(s.page, 3);
    const q = P.toQuery(Object.assign(s, { sort: "suits", page: 1 }));
    T.assertEqual(CIV.router.buildQuery(q), "q=bank");
  });

  T.test("dashboard renders the watchlist, latest filings and market numbers", () => {
    load();
    const html = CIV.pages.dashboard.render(route("#/"));
    assertClean(html, "dashboard");
    assertNoEmptyPanels(html, "dashboard");
    T.assert(html.indexOf("2 of your 3 companies are high risk") >= 0, "headline");
    T.assert(html.indexOf("Latest filings") >= 0 && html.indexOf("Most-sued industries") >= 0);
    T.assert(html.indexOf('data-watch="big-caller"') >= 0, "remove button");
  });

  T.test("dashboard handles an empty watchlist", () => {
    load();
    ["big-caller", "quiet-lender", "mystery-holdings"].forEach(id => CIV.data.watchlist.remove(id));
    const html = CIV.pages.dashboard.render(route("#/"));
    assertClean(html, "empty dashboard");
    T.assert(html.indexOf("Your watchlist is empty") >= 0);
  });

  T.test("report view: toolbar, coming-soon fallback and registered reports", () => {
    load();
    let html = CIV.pages.report.render(route("#/report/big-caller/snapshot"));
    T.assert(html.indexOf("Back to company") >= 0 && html.indexOf("Print / Save as PDF") >= 0);
    if (typeof CIV.reports.snapshot !== "function") T.assert(html.indexOf("This report type is coming soon.") >= 0);
    const saved = CIV.reports.__test;
    CIV.reportTypes.push({ type: "__test", label: "Test", audience: "x", pages: "1" });
    CIV.reports.__test = ctx => "<p>REPORT " + CIV.ui.esc(ctx.company.id) + " " + ctx.cases.length + " " + ctx.scores.overall + " " + ctx.report.id + "</p>";
    html = CIV.pages.report.render(route("#/report/big-caller/__test"));
    T.assert(/REPORT big-caller 6 Elevated CIV-261118-\w+/.test(html), html);
    CIV.reportTypes.pop();
    if (saved) CIV.reports.__test = saved; else delete CIV.reports.__test;
    T.assert(CIV.pages.report.render(route("#/report/nope/snapshot")).indexOf("Company not found") >= 0);
    T.assert(CIV.pages.report.render(route("#/report/big-caller/bogus")).indexOf("Unknown report type") >= 0);
  });

  T.test("report registry has the five spec types", () => {
    const types = CIV.reportTypes.map(t => t.type);
    ["snapshot", "caseAssessment", "signalCard", "peMemo", "remediation"].forEach(t => T.assert(types.indexOf(t) >= 0, t));
  });
})();
