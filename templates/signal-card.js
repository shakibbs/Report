// Signal Card — insurer / MGA. Max 2 pages.
(function (CIV) {
  const U = CIV.ui;

  function changeText(prior, now) {
    const diff = CIV.score.RANK[now] - CIV.score.RANK[prior];
    if (diff > 0) return "Up from " + prior + " at bind";
    if (diff < 0) return "Down from " + prior + " at bind";
    return "Unchanged since bind";
  }

  CIV.templates.signalCard = function (ctx) {
    const c = ctx.company;
    const now = ctx.scores.overall;
    const compare =
      '<div class="compare">' +
      '<div><span class="label">At bind (' + U.esc(c.boundDate) + ")</span>" + U.levelBadge(c.priorLevel).replace('class="level', 'class="level level-big') + "</div>" +
      '<div><span class="label">Now</span>' + U.levelBadge(now).replace('class="level', 'class="level level-big') + "</div>" +
      "<div><strong>" + U.esc(changeText(c.priorLevel, now)) + "</strong></div>" +
      "</div>";
    const body =
      U.section("Level now vs. at bind", compare) +
      U.section("Factor breakdown", U.factorTable(ctx.scores.factors)) +
      U.section("Underwriter note", U.narrative(ctx.narrative.underwriterNote));
    return U.shell("Signal Card", ctx, body);
  };
})(window.CIV = window.CIV || {});
