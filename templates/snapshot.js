// Defendant Snapshot — litigator, prospecting. Max 1 page.
(function (CIV) {
  const U = CIV.ui;

  CIV.templates.snapshot = function (ctx) {
    const c = ctx.company;
    const recent = U.sortedCases(c.cases).slice(0, 5);
    const body =
      U.section("Company", U.factsTable(c)) +
      U.section("Overall signal level",
        "<p>" + U.levelBadge(ctx.scores.overall) + "</p>" +
        '<ul class="small">' + ctx.scores.factors.map(f => "<li>" + U.esc(f.name) + ": " + U.esc(f.reason) + "</li>").join("") + "</ul>") +
      U.section("Suits on record", U.casesTable(recent)) +
      U.section("Summary", U.narrative(ctx.narrative.summary));
    return U.shell("Defendant Snapshot", ctx, body);
  };
})(window.CIV = window.CIV || {});
