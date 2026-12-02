// Dashboard (spec §4): watchlist headline + signal mix, watchlist table,
// latest filings across the index, and market numbers.
(function (root) {
  const CIV = root.CIV = root.CIV || {};
  CIV.pages = CIV.pages || {};
  const ui = CIV.ui, esc = ui.esc;

  function link(path, query) { return CIV.router.href(path, query); }

  function headline(rows) {
    const mix = { Elevated: 0, Watch: 0, Clear: 0 };
    rows.forEach(c => { mix[c.level] = (mix[c.level] || 0) + 1; });
    const M = rows.length;
    let h1, sub;
    if (!M) {
      h1 = "Your watchlist is empty";
      sub = "Add companies from any company page, or from the search box above.";
    } else {
      h1 = ui.num(mix.Elevated) + " of your " + ui.num(M) + " " + (M === 1 ? "company is" : "companies are") + " high risk";
      sub = mix.Elevated
        ? "High risk means a company is likely to be sued again under the TCPA: it has recent or repeated suits, a repeat plaintiff or law firm, or a class action in the last two years."
        : "None of the companies you watch is at high risk of another TCPA lawsuit right now.";
    }
    const bar = M
      ? '<div class="mix">' + ui.LEVELS.filter(l => mix[l]).map(l =>
          '<i class="mx-' + ui.levelClass(l) + '" style="flex:' + mix[l] + '"></i>').join("") + "</div>" +
        '<div class="mixkey">' + ui.LEVELS.map(l => '<span class="mk-' + ui.levelClass(l) + '"><i></i>' + ui.levelLabel(l) + " <b>" + mix[l] + "</b></span>").join("") + "</div>"
      : "";
    return '<section class="hero"><div class="wrap">' +
      '<div class="crumb">Dashboard · Demo watchlist</div>' +
      '<div class="hero-row"><div class="hero-main"><h1>' + esc(h1) + "</h1><p class=\"lede\">" + esc(sub) + "</p></div>" +
      '<div class="hero-mix">' + bar + "</div></div></div></section>";
  }

  function indexKpis(m, mk) {
    return '<div class="kpis">' +
      "<div><b>" + ui.num(m.totals.cases) + "</b><span>federal TCPA suits</span><em>in the index through " + esc(ui.fmtMonth(m.snapshot)) + "</em></div>" +
      "<div><b>" + ui.num(m.totals.companies) + "</b><span>companies sued</span><em>name variants merged</em></div>" +
      "<div><b>" + ui.pct(m.classShare) + "</b><span>filed as class actions</span><em>" + ui.num(m.totals.classCases) + " suits</em></div>" +
      "<div><b>" + ui.num(mk.total) + "</b><span>suits in the last 12 months</span><em>" +
        (mk.from ? esc(ui.fmtMonth(mk.from)) + " – " + esc(ui.fmtMonth(mk.to)) : ui.NR) + "</em></div>" +
      "</div>";
  }

  function watchTable(rows) {
    const D = CIV.data;
    const years = D.years();
    if (!rows.length) {
      return '<div class="panel"><div class="hd"><h2>Your watchlist</h2></div>' + addBox() +
        '<p class="muted">No companies yet. <a href="' + link("/companies") + '">Browse companies</a> or reset to the demo list.</p>' +
        '<p><button type="button" class="btn quiet" data-watch-reset>Restore demo watchlist</button></p></div>';
    }
    const body = rows.map(c => {
      const st = D.companyStats(c);
      const url = link("/company/" + c.id);
      return "<tr>" +
        '<td class="co"><a href="' + url + '">' + esc(ui.displayName(c.name)) + "</a><small>" + esc(c.industry || c.sector || "Industry not recorded") + "</small></td>" +
        "<td>" + ui.levelBadge(c.level, "lvl-sm") + "</td>" +
        '<td class="nowrap">' + esc(ui.fmtDate(c.last, ui.NR)) + "</td>" +
        '<td class="num"><b>' + ui.num(st.recent24) + '</b><small>of ' + ui.num(c.n) + " total</small></td>" +
        "<td>" + ui.sparkBars(st.perYear, years) + "</td>" +
        '<td class="acts-cell"><a class="btn quiet sm" href="' + url + '">Open</a>' +
        '<button type="button" class="x" data-watch="' + esc(c.id) + '" title="Remove from watchlist" aria-label="Remove ' + esc(ui.displayName(c.name)) + ' from watchlist">×</button></td>' +
        "</tr>";
    }).join("");
    return '<div class="panel"><div class="hd"><h2>Your watchlist</h2><span>' + ui.plural(rows.length, "company", "companies") + " · saved in this browser</span></div>" +
      addBox() +
      '<div class="scroll"><table class="list watch"><thead><tr><th>Company</th><th>Lawsuit risk</th><th>Newest suit</th><th class="num">Suits 24 mo</th><th>' +
      years[0] + "–" + String(years[years.length - 1]).slice(2) + "</th><th></th></tr></thead><tbody>" + body + "</tbody></table></div></div>";
  }

  function addBox() {
    return '<div class="addbox"><input type="search" class="search-input" data-search="watch" placeholder="Add a company to your watchlist…" autocomplete="off" aria-label="Add a company to your watchlist"></div>';
  }

  function latest(rows) {
    return '<div class="panel"><div class="hd"><h2>Latest filings</h2><span>across the index</span></div>' +
      '<ul class="feed">' + rows.map(r => {
        const c = CIV.data.get(r.id);
        return '<li><a href="' + link("/company/" + r.id) + '">' + esc(c ? ui.displayName(c.name) : r.id) + "</a>" +
          "<span>" + esc(ui.court(r.court)) + (r.type === "class" ? " · Class" : "") + '</span><time>' + esc(ui.fmtDate(r.filed, ui.NR)) + "</time></li>";
      }).join("") + "</ul></div>";
  }

  function national(m) {
    const key = ui.OUTCOMES.map(o => '<span class="o-' + o.key + '"><i></i>' + esc(o.label) + " <b>" + ui.pct(m.outcomeShares[o.key]) + "</b></span>").join("");
    return '<div class="panel"><div class="hd"><h2>How TCPA suits end</h2><span>all ' + ui.num(m.totals.cases) + " suits in the index</span></div>" +
      ui.obar(m.outcomeShares) + '<div class="okey">' + key + "</div>" +
      '<p class="fine">The median suit stays open ' + ui.num(m.medianDaysOpen) + " days. Open any company to compare its record with these national figures.</p></div>";
  }

  function market(mk) {
    if (!mk.sectors.length) return "";
    const max = mk.sectors[0].n;
    return '<div class="panel"><div class="hd"><h2>Most-sued industries</h2><span>last 12 months</span></div>' +
      '<div class="claims">' + mk.sectors.map(s =>
        '<div><span><a href="' + link("/companies", { sector: s.sector }) + '">' + esc(s.sector) + "</a></span><b>" + ui.num(s.n) +
        '</b><i style="width:' + Math.max(4, Math.round(s.n / max * 100)) + '%"></i></div>').join("") + "</div>" +
      '<p class="fine">' + ui.plural(mk.total, "suit") + " filed " + esc(ui.fmtMonth(mk.from)) + " – " + esc(ui.fmtMonth(mk.to)) +
      ", " + ui.pct(mk.total ? mk.cls / mk.total : 0) + " of them class actions.</p></div>";
  }

  function render() {
    const D = CIV.data;
    const rows = D.watchlist.ids().map(D.get).filter(Boolean);
    const mk = D.market();
    return headline(rows) +
      '<div class="wrap">' + indexKpis(D.meta, mk) +
      '<div class="grid">' +
      '<div class="col">' + watchTable(rows) + national(D.meta) + "</div>" +
      '<div class="col side">' + latest(D.latestFilings(10)) + market(mk) + "</div>" +
      "</div></div>";
  }

  CIV.pages.dashboard = { needsCases: true, title: () => "Dashboard", render };
})(typeof window !== "undefined" ? window : globalThis);
