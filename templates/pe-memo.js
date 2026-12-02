// PE Diligence Memo — private equity. Max 5 pages.
(function (CIV) {
  const U = CIV.ui;

  const RW_NOTES = {
    Elevated: "Signals are Elevated. Buyers commonly ask for a specific TCPA indemnity, a longer survival period for compliance reps, and a review of consent records before signing. Confirm with deal counsel.",
    Watch: "Signals are at Watch. Consider a targeted compliance rep on calling and texting practices and a disclosure schedule listing open and recent suits. Confirm with deal counsel.",
    Clear: "Signals are Clear. Standard compliance reps are usually enough; ask for a short disclosure of any calling or texting programs. Confirm with deal counsel."
  };

  function historyBlock(c) {
    const paid = c.cases.reduce((sum, k) => sum + (k.outcomeUsd || 0), 0);
    return U.casesTable(c.cases) +
      (c.cases.length ? "<p>Total paid in settlements and judgments: " + U.money(paid) + ".</p>" : "");
  }

  function costBlock(c) {
    const s = c.severity;
    const open = c.cases.filter(k => k.status === "Open").length;
    const mult = open || 1;
    const intro = open
      ? "<p>Based on " + open + " open suit" + (open === 1 ? "" : "s") + " and the severity range for similar claims.</p>"
      : "<p>No open suits. Range shown is per new suit.</p>";
    return intro +
      '<table><thead><tr><th>Low</th><th>Median</th><th>High</th></tr></thead><tbody><tr>' +
      "<td>" + U.money(s.lowUsd * mult) + "</td><td>" + U.money(s.medianUsd * mult) + "</td><td>" + U.money(s.highUsd * mult) + "</td>" +
      "</tr></tbody></table>" +
      '<p class="small">Industry base rate: ' + U.esc(c.baseRate.industrySuitsPer1000Firms) + " suits per 1,000 firms.</p>";
  }

  CIV.templates.peMemo = function (ctx) {
    const c = ctx.company;
    const body =
      U.section("Exposure summary", "<p>Overall signal level: " + U.levelBadge(ctx.scores.overall) + "</p>" +
        U.narrative(ctx.narrative.exposureSummary)) +
      U.section("Litigation history", historyBlock(c)) +
      U.section("Expected cost range", costBlock(c)) +
      U.section("Questions for management", U.narrative(ctx.narrative.managementQuestions)) +
      U.section("R&W notes", "<p>" + U.esc(RW_NOTES[ctx.scores.overall]) + "</p>");
    return U.shell("PE Diligence Memo", ctx, body);
  };
})(window.CIV = window.CIV || {});
