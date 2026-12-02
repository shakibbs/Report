// Case Assessment — litigator, hired. Max 12 pages.
(function (CIV) {
  const U = CIV.ui;

  const FEE_BANDS = [
    ["Early motion to dismiss or compel arbitration", "$40,000 – $90,000"],
    ["Through class certification", "$150,000 – $400,000"],
    ["Through trial", "$500,000 – $1,200,000"]
  ];

  // Closed cases across all sample companies with the same claim types as this company
  // (all closed cases if the company has none).
  function outcomeMix(company, allCompanies) {
    const types = new Set(company.cases.map(k => k.claimType));
    const pool = [];
    for (const co of allCompanies) {
      for (const k of co.cases) {
        if (k.status !== "Open" && (types.size === 0 || types.has(k.claimType))) pool.push(k);
      }
    }
    const rows = ["Settled", "Dismissed", "Judgment"].map(status => {
      const count = pool.filter(k => k.status === status).length;
      return { status, count, pct: pool.length ? Math.round((100 * count) / pool.length) : 0 };
    });
    return { n: pool.length, rows };
  }

  function historyBlock(c) {
    if (!c.cases.length) {
      return '<p class="empty">No suits on record.</p>';
    }
    const byType = {};
    for (const k of c.cases) byType[k.claimType] = (byType[k.claimType] || 0) + 1;
    const open = c.cases.filter(k => k.status === "Open").length;
    const paid = c.cases.reduce((sum, k) => sum + (k.outcomeUsd || 0), 0);
    return "<p>" + U.esc(c.cases.length) + " suit(s) on record, " + U.esc(open) + " open. Total paid in settlements and judgments: " +
      U.money(paid) + ".</p>" +
      '<table><thead><tr><th>Claim type</th><th>Suits</th></tr></thead><tbody>' +
      Object.keys(byType).map(t => "<tr><td>" + U.esc(t) + "</td><td>" + U.esc(byType[t]) + "</td></tr>").join("") +
      "</tbody></table>";
  }

  function oddsBlock(c, all) {
    const mix = outcomeMix(c, all);
    const s = c.severity;
    const basis = c.cases.length ? "with similar claim types" : "of all claim types";
    return '<p class="small">Based on ' + U.esc(mix.n) + " closed sample case(s) " + basis + ".</p>" +
      '<table><thead><tr><th>Outcome</th><th>Cases</th><th>Share</th></tr></thead><tbody>' +
      mix.rows.map(r => "<tr><td>" + U.esc(r.status) + "</td><td>" + U.esc(r.count) + "</td><td>" + U.esc(r.pct) + "%</td></tr>").join("") +
      "</tbody></table>" +
      "<p>Severity range for similar claims: low " + U.money(s.lowUsd) + ", median " + U.money(s.medianUsd) +
      ", high " + U.money(s.highUsd) + ".</p>";
  }

  function feeBlock() {
    return '<table><thead><tr><th>Stage</th><th>Defense fees</th></tr></thead><tbody>' +
      FEE_BANDS.map(b => "<tr><td>" + b[0] + "</td><td>" + b[1] + "</td></tr>").join("") +
      '</tbody></table><p class="small">Illustrative ranges for sample purposes.</p>';
  }

  function caseAssessment(ctx) {
    const c = ctx.company;
    const body =
      U.section("Company", U.factsTable(c) + "<p>Overall signal level: " + U.levelBadge(ctx.scores.overall) + "</p>") +
      U.section("Case history", historyBlock(c)) +
      U.section("Plaintiff firm playbook", U.narrative(ctx.narrative.plaintiffPlaybook)) +
      U.section("Outcome odds from similar cases", oddsBlock(c, ctx.allCompanies)) +
      U.section("Fee bands", feeBlock()) +
      U.section("Defense angles", U.narrative(ctx.narrative.defenseAngles)) +
      U.section("Appendix: cases on record", U.casesTable(c.cases));
    return U.shell("Case Assessment", ctx, body);
  }

  caseAssessment.outcomeMix = outcomeMix;
  CIV.templates.caseAssessment = caseAssessment;
})(window.CIV = window.CIV || {});
