// Companies page (spec §4): search, level / sector / state filters, sort, 50 per page.
// Filter state lives in the hash query (#/companies?q=bank&level=Elevated&page=2).
(function (root) {
  const CIV = root.CIV = root.CIV || {};
  CIV.pages = CIV.pages || {};
  const ui = CIV.ui, esc = ui.esc;
  const PER_PAGE = 50;
  const SORTS = [["suits", "Most suits"], ["newest", "Newest suit"], ["name", "Name A–Z"]];

  // Normalise the query into the filter state.
  function state(query) {
    const q = query || {};
    const sort = SORTS.some(s => s[0] === q.sort) ? q.sort : "suits";
    const page = Math.max(1, parseInt(q.page, 10) || 1);
    return {
      q: (q.q || "").trim(),
      level: ui.LEVELS.indexOf(q.level) >= 0 ? q.level : "",
      sector: q.sector || "",
      state: q.state || "",
      sort,
      page
    };
  }

  // Query object for a state, dropping defaults so URLs stay short.
  function toQuery(s) {
    return {
      q: s.q || "", level: s.level || "", sector: s.sector || "", state: s.state || "",
      sort: s.sort && s.sort !== "suits" ? s.sort : "",
      page: s.page > 1 ? s.page : ""
    };
  }
  function href(s) { return CIV.router.href("/companies", toQuery(s)); }

  function options(list, current, allLabel, missing, labelOf) {
    return '<option value="">' + esc(allLabel) + "</option>" +
      list.map(v => '<option value="' + esc(v) + '"' + (v === current ? " selected" : "") + ">" + esc(labelOf ? labelOf(v) : v) + "</option>").join("") +
      (missing ? '<option value="none"' + (current === "none" ? " selected" : "") + ">Not recorded</option>" : "");
  }

  function results(s) {
    const D = CIV.data;
    const short = s.q && !s.q.replace(/[^a-z0-9]/gi, "").length;
    const rows = D.filter(short ? Object.assign({}, s, { q: "" }) : s);
    const pages = Math.max(1, Math.ceil(rows.length / PER_PAGE));
    const page = Math.min(s.page, pages);
    const slice = rows.slice((page - 1) * PER_PAGE, page * PER_PAGE);
    const filtered = s.q || s.level || s.sector || s.state;

    let head = '<div class="count"><span><b>' + ui.num(rows.length) + "</b> " + (rows.length === 1 ? "company" : "companies") + "</span>" +
      (short ? '<span class="muted">Type a letter or number to search</span>' : "") +
      (filtered ? ' <a class="clear" href="' + CIV.router.href("/companies") + '">Clear filters</a>' : "") + "</div>";
    if (!rows.length) {
      return head + '<div class="panel empty"><p>No companies match ' +
        (s.q ? "“" + esc(s.q) + "”" : "these filters") + (s.q && (s.level || s.sector || s.state) ? " with these filters" : "") + ".</p>" +
        '<p><a class="btn quiet" href="' + CIV.router.href("/companies") + '">Show all companies</a></p></div>';
    }
    const table = '<div class="panel flush"><div class="scroll"><table class="list"><thead><tr>' +
      '<th>Company</th><th>Lawsuit risk</th><th class="c-state">State</th><th class="num">Suits</th><th class="num c-class">Class</th><th>Newest suit</th><th class="go"></th></tr></thead><tbody>' +
      slice.map(c => {
        const url = CIV.router.href("/company/" + c.id);
        return '<tr data-href="' + esc(url) + '"><td class="co"><a href="' + esc(url) + '">' + esc(ui.displayName(c.name)) + "</a><small>" +
          esc(c.industry || c.sector || "Industry not recorded") + "</small></td>" +
          "<td>" + ui.levelBadge(c.level, "lvl-sm") + "</td>" +
          '<td class="c-state">' + ui.nr(c.state) + "</td>" +
          '<td class="num"><b>' + ui.num(c.n) + "</b></td>" +
          '<td class="num c-class">' + ui.num(c.cls) + "</td>" +
          '<td class="nowrap">' + esc(ui.fmtDate(c.last, ui.NR)) + "</td>" +
          '<td class="go"><span aria-hidden="true">›</span></td></tr>';
      }).join("") + "</tbody></table></div></div>";
    return head + table + pager(s, page, pages);
  }

  function pager(s, page, pages) {
    if (pages <= 1) return "";
    const at = p => href(Object.assign({}, s, { page: p }));
    const nums = [];
    const want = [1, page - 1, page, page + 1, pages].filter((p, i, a) => p >= 1 && p <= pages && a.indexOf(p) === i).sort((a, b) => a - b);
    let prev = 0;
    want.forEach(p => {
      if (p - prev > 1) nums.push('<span class="gap">…</span>');
      nums.push(p === page ? '<span class="cur" aria-current="page">' + p + "</span>" : '<a href="' + at(p) + '">' + p + "</a>");
      prev = p;
    });
    return '<nav class="pager" aria-label="Pages">' +
      (page > 1 ? '<a class="step" href="' + at(page - 1) + '">‹ Previous</a>' : '<span class="step off">‹ Previous</span>') +
      '<span class="nums">' + nums.join("") + "</span>" +
      '<span class="of">Page ' + page + " of " + pages + "</span>" +
      (page < pages ? '<a class="step" href="' + at(page + 1) + '">Next ›</a>' : '<span class="step off">Next ›</span>') +
      "</nav>";
  }

  function render(route) {
    const D = CIV.data;
    const s = state(route.query);
    const sec = D.sectors(), sts = D.states();
    return '<section class="pagehead"><div class="wrap">' +
      "<h1>Companies</h1>" +
      "<p>Every company sued in federal court under the TCPA, " + ui.num(D.companies.length) + " in all. Data through " + esc(ui.fmtDate(D.meta.snapshot)) + ".</p>" +
      '<p class="muted">Lawsuit risk is how likely a company is to be sued again under the TCPA (the U.S. law on unwanted calls and texts), ' +
      "based on how often and how recently it has been sued, repeat plaintiffs or law firms, and class actions. It is not a finding that the company broke the law.</p>" +
      "</div></section>" +
      '<div class="wrap page-pad">' +
      '<form class="filters" id="co-filters" role="search" onsubmit="return false">' +
      '<label class="f-q"><span>Search</span><input type="search" name="q" value="' + esc(s.q) + '" placeholder="Company name, e.g. bank" autocomplete="off"></label>' +
      '<label><span>Lawsuit risk</span><select name="level">' + options(ui.LEVELS, s.level, "All risk levels", false, ui.levelLabel) + "</select></label>" +
      '<label class="f-wide"><span>Industry sector</span><select name="sector">' + options(sec.values, s.sector, "All sectors", sec.missing) + "</select></label>" +
      '<label><span>State</span><select name="state">' + options(sts.values, s.state, "All states", sts.missing) + "</select></label>" +
      '<label><span>Sort by</span><select name="sort">' + SORTS.map(o => '<option value="' + o[0] + '"' + (o[0] === s.sort ? " selected" : "") + ">" + o[1] + "</option>").join("") + "</select></label>" +
      "</form>" +
      '<div id="co-results">' + results(s) + "</div></div>";
  }

  function mount(rootEl, route) {
    const form = rootEl.querySelector("#co-filters");
    const out = rootEl.querySelector("#co-results");
    if (!form) return;
    let timer = null;
    function apply() {
      const s = state(route.query);
      ["q", "level", "sector", "state", "sort"].forEach(k => { s[k] = form.elements[k].value.trim(); });
      s.page = 1;
      route.query = toQuery(s);
      const h = href(s);
      // replaceState keeps typing out of history and does not fire hashchange.
      try { root.history.replaceState(null, "", h); } catch (e) { /* ignore */ }
      out.innerHTML = results(state(route.query));
    }
    form.addEventListener("input", e => {
      clearTimeout(timer);
      timer = setTimeout(apply, e.target.name === "q" ? 150 : 0);
    });
    form.addEventListener("change", e => { if (e.target.name !== "q") { clearTimeout(timer); apply(); } });
    // Whole-row click opens the company.
    out.addEventListener("click", e => {
      if (e.target.closest("a")) return;
      const tr = e.target.closest("tr[data-href]");
      if (tr) root.location.hash = tr.getAttribute("data-href");
    });
  }

  CIV.pages.companies = { needsCases: false, title: () => "Companies", render, mount, state, toQuery, results };
})(typeof window !== "undefined" ? window : globalThis);
