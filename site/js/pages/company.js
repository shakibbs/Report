// Company page (spec §4): hero, key numbers vs national, outcomes, suits per year,
// claims, remediation, every suit, report generator, signal factors, similar companies.
// render(route) → HTML string (testable); mount(root) wires the report picker.
(function (root) {
  const CIV = root.CIV = root.CIV || {};
  CIV.pages = CIV.pages || {};
  const ui = CIV.ui, esc = ui.esc;

  const CHECK = '<svg class="ico" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M2.5 7.5 5.5 10.5 11.5 3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  function link(path, query) { return CIV.router.href(path, query); }

  function notFound(id) {
    return '<section class="hero hero-sm"><div class="wrap"><div class="crumb"><a href="' + link("/companies") + '">Companies</a></div>' +
      "<h1>Company not found</h1></div></section>" +
      '<div class="wrap page-pad"><div class="panel empty"><p>We could not find a company with the id <code>' + esc(id) + "</code> in the index.</p>" +
      '<p><a class="btn primary" href="' + link("/companies") + '">Browse all companies</a></p></div></div>';
  }

  function watchButton(id, cls) {
    const on = CIV.data.watchlist.has(id);
    return '<button type="button" class="btn ' + (cls || "ghost") + (on ? " is-on" : "") + '" data-watch="' + esc(id) + '" aria-pressed="' + on + '">' +
      (on ? CHECK + "On watchlist" : "+ Watchlist") + "</button>";
  }

  function hero(c, st) {
    const first = ui.year(c.first), last = ui.year(c.last);
    const sued = c.n === 1
      ? "Sued <b>once</b>" + (first ? " in " + first : "")
      : "Sued <b>" + ui.num(c.n) + " times</b>" + (first ? " since " + first : "");
    const crumbs = ['<a href="' + link("/companies") + '">Companies</a>'];
    crumbs.push(c.sector ? '<a href="' + link("/companies", { sector: c.sector }) + '">' + esc(c.sector) + "</a>" : "Sector not recorded");
    if (c.industry) crumbs.push(esc(c.industry));
    return '<section class="hero"><div class="wrap">' +
      '<div class="crumb">' + crumbs.join(' <span aria-hidden="true">›</span> ') + "</div>" +
      '<div class="hero-row"><div class="hero-main">' +
      "<h1>" + esc(ui.displayName(c.name)) + " " + ui.levelBadge(c.level, "lvl-hero") + "</h1>" +
      '<div class="meta">' +
      "<span>" + (c.state ? "<b>" + esc(c.state) + "</b>" : "State <b>" + ui.NR + "</b>") + "</span>" +
      "<span>Revenue <b>" + esc(c.revenueTier || ui.NR) + "</b></span>" +
      "<span>Employees <b>" + esc(c.employeeBand || ui.NR) + "</b></span>" +
      "<span>" + sued + "</span>" +
      "</div></div>" +
      '<div class="acts">' + watchButton(c.id) +
      '<button type="button" class="btn white" data-scroll="gen-panel">Generate report</button></div>' +
      "</div></div></section>";
  }

  function kpis(c, st, m) {
    const first = ui.year(c.first), last = ui.year(c.last);
    const span = first && last ? (first === last ? "in " + first : first + " – " + last) : ui.NR;
    const share = (k) => (c.n ? k / c.n : 0);
    const md = st.medianDays;
    return '<div class="kpis">' +
      "<div><b>" + ui.num(c.n) + "</b><span>federal TCPA " + (c.n === 1 ? "suit" : "suits") + "</span><em>" + esc(span) + "</em></div>" +
      "<div><b>" + ui.num(c.cls) + "</b><span>class " + (c.cls === 1 ? "action" : "actions") + "</span><em>" +
        ui.pct(share(c.cls)) + " vs " + ui.pct(m.classShare) + " all suits</em></div>" +
      "<div><b>" + ui.num(c.out.set) + "</b><span>settled on the record</span><em>" +
        ui.pct(share(c.out.set)) + " vs " + ui.pct(m.outcomeShares.set) + " all suits</em></div>" +
      "<div><b>" + (md == null ? "–" : ui.num(md)) + "</b><span>median days to close</span><em>" +
        (md == null ? "none closed yet · " + ui.num(m.medianDaysOpen) + " all suits" : "vs " + ui.num(m.medianDaysOpen) + " all suits") + "</em></div>" +
      "</div>";
  }

  function outcomes(c, m) {
    const name = ui.displayName(c.name);
    const key = ui.OUTCOMES.map(o => {
      const own = c.n ? c.out[o.key] / c.n : 0;
      return '<span class="o-' + o.key + '"><i></i>' + esc(o.label) + " <b>" + ui.pct(own) + "</b> <em>" + ui.pct(m.outcomeShares[o.key]) + " all</em></span>";
    }).join("");
    return '<div class="panel">' +
      '<div class="hd"><h2>How the suits ended</h2><span>' + ui.plural(c.n, "suit") + " · compared with all " + ui.num(m.totals.cases) + "</span></div>" +
      '<div class="cmp"><span class="cmp-name" title="' + esc(name) + '">' + esc(name) + "</span>" + ui.obar(c.out) +
      "<span>All TCPA suits</span>" + ui.obar(m.outcomeShares, "nat") + "</div>" +
      '<div class="okey">' + key + "</div></div>";
  }

  function yearsAndClaims(c, st) {
    let claims;
    if (st.claims.length) {
      const max = st.claims[0].count;
      claims = '<div class="claims">' + st.claims.slice(0, 6).map(cl =>
        "<div><span>" + esc(cl.label) + "</span><b>" + ui.num(cl.count) + '</b><i style="width:' + Math.max(4, Math.round(cl.count / max * 100)) + '%"></i></div>').join("") + "</div>";
    } else if (st.read === 0) {
      claims = '<p class="muted">' + (c.n === 1 ? "This suit’s complaint has not" : "None of its " + ui.num(c.n) + " complaints have") +
        " been read yet, so the claims alleged are not known.</p>";
    } else {
      claims = '<p class="muted">The ' + ui.plural(st.read, "complaint") + " read did not allege any of the tracked claim types.</p>";
    }
    const yrs = st.years;
    return '<div class="panel split">' +
      '<div class="sub"><div class="hd"><h2>Suits per year</h2><span>by date filed</span></div>' + ui.yearBars(st.perYear, yrs) + "</div>" +
      '<div class="sub"><div class="hd"><h2>What it’s accused of</h2><span>' +
        (st.read ? "of " + ui.plural(st.read, "complaint") + " read" : "no complaints read") + "</span></div>" + claims + "</div>" +
      "</div>";
  }

  function remediation(c, cases) {
    const r = CIV.data.remediation(c, cases, 5);
    let note = "";
    if (r.fallback === "none-read") {
      note = '<p class="notice">No complaints have been read for this company yet, so we can’t rank its own claims. ' +
        "These are the three claims most often alleged in federal TCPA suits nationally.</p>";
    } else if (r.fallback === "no-claims") {
      note = '<p class="notice">The ' + ui.plural(r.read, "complaint") + " read for this company did not allege a tracked claim. " +
        "These are the three claims most often alleged in federal TCPA suits nationally.</p>";
    }
    const items = r.items.map((it, i) => {
      const tag = r.fallback
        ? "in " + ui.pct(it.nationalShare) + " of complaints nationally"
        : "in " + ui.num(it.count) + " of " + ui.num(r.read) + " read " + (r.read === 1 ? "complaint" : "complaints");
      return '<div class="fix"><div class="t"><b>' + (i + 1) + ". " + esc(it.label) + '</b><span class="tag' + (r.fallback ? " tag-nat" : "") + '">' + esc(tag) + "</span></div>" +
        "<p>" + esc(it.fix) + "</p><small>" + esc(it.cite) + "</small></div>";
    }).join("");
    return '<div class="panel">' +
      '<div class="hd"><h2>Remediation: fix these first</h2><span>' +
        (r.fallback ? "national baseline" : "ranked by how often they appear in its suits") + "</span></div>" +
      note + '<div class="fixes">' + items + "</div></div>";
  }

  function suitRow(r, snapshot) {
    const C = CIV.data.C;
    const judge = r[C.judge] ? "Judge " + esc(r[C.judge]) : "Judge not recorded";
    const extra = [];
    if (r[C.rpi] >= 2) extra.push('<small class="flag">Repeat plaintiff (' + ui.ordinal(r[C.rpi]) + " suit)</small>");
    if (r[C.firms]) extra.push("<small>Counsel: " + esc(r[C.firms]) + "</small>");
    const money = [];
    if (r[C.stl] != null) money.push("<small>Settlement " + esc(ui.money(r[C.stl])) + "</small>");
    if (r[C.jdg] != null) money.push("<small>Judgment " + esc(ui.money(r[C.jdg])) + "</small>");
    let days;
    if (r[C.days] != null) days = ui.num(r[C.days]);
    else if (!r[C.closed] && ui.outcomeBucket(r[C.outcome]) === "open") {
      const d = ui.daysBetween(r[C.filed], snapshot);
      days = d != null && d >= 0 ? ui.num(d) + "<small>still open</small>" : '<span class="nr">' + ui.NR + "</span>";
    } else days = '<span class="nr">' + ui.NR + "</span>";
    const docket = r[C.docket] ? "<small>" + esc(r[C.docket]) + "</small>" : "";
    return "<tr><td class=\"nowrap\">" + esc(ui.fmtDate(r[C.filed], ui.NR)) + docket + "</td>" +
      "<td>" + esc(ui.court(r[C.court])) + "<small>" + judge + "</small>" + extra.join("") + "</td>" +
      "<td>" + esc(ui.caseType(r[C.type])) + "</td>" +
      "<td>" + ui.outcomeChip(r[C.outcome]) + money.join("") + "</td>" +
      '<td class="num">' + days + "</td></tr>";
  }

  function suits(c, cases, snapshot) {
    const rows = cases.slice().reverse();
    return '<div class="panel">' +
      '<div class="hd"><h2>Every suit</h2><span>' + ui.plural(rows.length, "suit") + " · newest first</span></div>" +
      (rows.length
        ? '<div class="scroll"><table class="suits"><thead><tr><th>Filed · docket</th><th>Court</th><th>Type</th><th>Outcome</th><th class="num">Days open</th></tr></thead><tbody>' +
          rows.map(r => suitRow(r, snapshot)).join("") + "</tbody></table></div>"
        : '<p class="muted">Case details are not available for this company.</p>') +
      "</div>";
  }

  function genPanel(c) {
    const types = CIV.reportTypes || [];
    if (!types.length) return "";
    const first = types[0];
    return '<div class="panel gen" id="gen-panel">' +
      '<div class="hd"><h2>Generate a report</h2></div>' +
      '<div class="rtypes" role="radiogroup">' + types.map((t, i) =>
        '<label class="' + (i === 0 ? "on" : "") + '"><input type="radio" name="rtype" value="' + esc(t.type) + '"' + (i === 0 ? " checked" : "") +
        ' data-label="' + esc(t.label) + '"><b>' + esc(t.label) + "</b><small>" + esc(t.desc || [t.audience, t.pages].filter(Boolean).join(" · ")) + "</small></label>"
      ).join("") + "</div>" +
      '<a class="btn primary" id="gen-go" href="' + link("/report/" + c.id + "/" + first.type) + '">Generate ' + esc(first.label) + "</a>" +
      '<p class="fine">Opens a print-ready report built from this company’s data.</p></div>';
  }

  function signalPanel(c) {
    return '<div class="panel">' +
      '<div class="hd"><h2>Why ' + esc(c.level) + "</h2><span>signal level as of " + esc(ui.fmtDate(CIV.data.meta.snapshot)) + "</span></div>" +
      '<ul class="factors">' + (c.factors || []).map(f =>
        '<li><span class="dot dot-' + ui.levelClass(f.level) + '" title="' + esc(f.level) + '"></span><div><b>' + esc(f.name) +
        ' <em class="lv-' + ui.levelClass(f.level) + '">' + esc(f.level) + "</em></b><p>" + esc(f.reason) + "</p></div></li>").join("") +
      "</ul></div>";
  }

  function similarPanel(c) {
    const s = CIV.data.similar(c, 5);
    const what = s.field === "industry" ? "same industry" : s.field === "sector" ? "same sector" : "industry not recorded";
    const body = s.rows.length
      ? '<table class="plain"><tbody>' + s.rows.map(o =>
          '<tr><td><a href="' + link("/company/" + o.id) + '">' + esc(ui.displayName(o.name)) + "</a></td><td>" + ui.levelBadge(o.level, "lvl-sm") +
          '</td><td class="num nowrap">' + ui.plural(o.n, "suit") + "</td></tr>").join("") + "</tbody></table>"
      : '<p class="muted">' + (s.field ? "No other companies in this " + s.field + " have been sued." : "Without a recorded industry we can’t list similar companies.") + "</p>";
    return '<div class="panel"><div class="hd"><h2>Similar companies</h2><span>' + what + "</span></div>" + body + "</div>";
  }

  function render(route) {
    const D = CIV.data;
    const c = D.get(route.id);
    if (!c) return notFound(route.id);
    const cases = D.casesFor(c.id);
    const st = D.companyStats(c, cases);
    const m = D.meta;
    return hero(c, st) +
      '<div class="wrap">' + kpis(c, st, m) +
      '<div class="grid">' +
      '<div class="col">' + outcomes(c, m) + yearsAndClaims(c, st) + remediation(c, cases) + suits(c, cases, m.snapshot) + "</div>" +
      '<div class="col side">' + genPanel(c) + signalPanel(c) + similarPanel(c) + "</div>" +
      "</div></div>";
  }

  function mount(rootEl) {
    const panel = rootEl.querySelector("#gen-panel");
    if (!panel) return;
    const go = panel.querySelector("#gen-go");
    panel.addEventListener("change", e => {
      const input = e.target;
      if (input.name !== "rtype") return;
      panel.querySelectorAll(".rtypes label").forEach(l => l.classList.toggle("on", l.contains(input)));
      go.setAttribute("href", go.getAttribute("href").replace(/[^/]+$/, encodeURIComponent(input.value)));
      go.textContent = "Generate " + input.getAttribute("data-label");
    });
  }

  CIV.pages.company = {
    needsCases: true,
    title: route => { const c = CIV.data.get(route.id); return c ? ui.displayName(c.name) : "Company not found"; },
    render,
    mount,
    watchButton
  };
})(typeof window !== "undefined" ? window : globalThis);
