// Browser-only wiring: boot, route dispatch, nav state, footer, search dropdowns,
// watchlist buttons. Pages stay pure render(route) → HTML; this file touches the DOM.
(function (root) {
  const CIV = root.CIV;
  const ui = CIV.ui, esc = ui.esc, D = CIV.data;
  const $ = (sel, el) => (el || document).querySelector(sel);

  let token = 0;
  let lastPath = null;

  function loading(msg) {
    return '<div class="wrap page-pad"><div class="loading" role="status"><span class="spin"></span>' + esc(msg) + "</div></div>";
  }
  function loadError(what) {
    return '<div class="wrap page-pad"><div class="panel empty error"><h2>Could not load the index data</h2>' +
      "<p>" + esc(what) + " did not load. Check your connection and try again.</p>" +
      '<p><button type="button" class="btn primary" data-retry>Retry</button></p></div></div>';
  }

  function setNav(route) {
    document.querySelectorAll(".nav a").forEach(a => {
      const p = a.getAttribute("data-nav");
      const on = p === "dashboard" ? route.page === "dashboard" : (route.page === "companies" || route.page === "company" || route.page === "report");
      a.classList.toggle("on", on);
      if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
  }

  function setFooter() {
    const el = $("#snap");
    if (el && D.meta) el.textContent = ui.fmtDate(D.meta.snapshot);
    const gs = $("#gsearch");
    if (gs && D.ready) gs.placeholder = "Search " + ui.num(D.companies.length) + " companies…";
  }

  async function render() {
    const my = ++token;
    const view = $("#view");
    const route = CIV.router.parse(root.location.hash);
    setNav(route);
    const samePath = root.location.hash === lastPath;
    lastPath = root.location.hash;
    closeDropdowns();

    if (!D.ready) {
      view.innerHTML = loading("Loading the TCPA Index…");
      try { await D.load(); } catch (e) { if (my === token) view.innerHTML = loadError("The company list"); return; }
      if (my !== token) return;
      setFooter();
    }
    let page = CIV.pages[route.page];
    if (!page) {
      document.title = "Page not found · CiV TCPA Index";
      view.innerHTML = '<div class="wrap page-pad"><div class="panel empty"><h2>Page not found</h2><p>That address does not match a page on this site.</p>' +
        '<p><a class="btn primary" href="#/">Go to the dashboard</a></p></div></div>';
      return;
    }
    if (page.needsCases && !D.casesReady) {
      view.innerHTML = loading(route.page === "dashboard" ? "Loading recent filings…" : "Loading case history…");
      try { await D.ensureCases(); } catch (e) { if (my === token) view.innerHTML = loadError("The case history"); return; }
      if (my !== token) return;
    }
    document.title = page.title(route) + " · CiV TCPA Index";
    view.innerHTML = page.render(route);
    if (page.mount) page.mount(view, route);
    if (!samePath) root.scrollTo(0, 0);
  }

  // ---------- search dropdowns (top bar "go", dashboard "watch") ----------
  function closeDropdowns(except) {
    document.querySelectorAll(".dd").forEach(dd => { if (dd !== except) dd.remove(); });
    document.querySelectorAll("[data-search]").forEach(i => { if (!except || i !== except._input) i.setAttribute("aria-expanded", "false"); });
  }

  function dropdown(input) {
    let dd = input.parentNode.querySelector(".dd");
    if (!dd) {
      dd = document.createElement("div");
      dd.className = "dd";
      dd.id = "dd-" + (input.getAttribute("data-search"));
      dd.setAttribute("role", "listbox");
      dd._input = input;
      input.parentNode.appendChild(dd);
      input.setAttribute("aria-controls", dd.id);
    }
    return dd;
  }

  function showMatches(input) {
    if (!D.ready) return;
    const q = input.value;
    const mode = input.getAttribute("data-search");
    const matches = D.search(q, 8);
    if (q.trim().length < 2) { closeDropdowns(); return; }
    const dd = dropdown(input);
    closeDropdowns(dd);
    input.setAttribute("aria-expanded", "true");
    dd._items = matches;
    dd._active = matches.length ? 0 : -1;
    dd.innerHTML = matches.length
      ? matches.map((c, i) => {
          const on = mode === "watch" && D.watchlist.has(c.id);
          return '<div class="dd-item' + (i === 0 ? " active" : "") + '" role="option" data-i="' + i + '">' +
            '<span class="dd-name">' + esc(ui.displayName(c.name)) + "<small>" + esc(c.industry || c.sector || c.state || "") + "</small></span>" +
            '<span class="dd-meta">' + ui.levelBadge(c.level, "lvl-sm") + "<em>" + ui.plural(c.n, "suit") + "</em>" +
            (mode === "watch" ? '<em class="dd-add">' + (on ? "✓ watching" : "+ Add") + "</em>" : "") + "</span></div>";
        }).join("")
      : '<div class="dd-empty">No companies match “' + esc(q.trim()) + "”</div>";
  }

  function choose(input, i) {
    const dd = input.parentNode.querySelector(".dd");
    const c = dd && dd._items && dd._items[i];
    if (!c) return;
    if (input.getAttribute("data-search") === "watch") {
      D.watchlist.add(c.id);
      input.value = "";
      closeDropdowns();
      render().then(() => { const n = $('[data-search="watch"]'); if (n) n.focus(); });
    } else {
      input.value = "";
      closeDropdowns();
      input.blur();
      root.location.hash = CIV.router.href("/company/" + c.id);
    }
  }

  function moveActive(input, delta) {
    const dd = input.parentNode.querySelector(".dd");
    if (!dd || !dd._items || !dd._items.length) return;
    dd._active = (dd._active + delta + dd._items.length) % dd._items.length;
    dd.querySelectorAll(".dd-item").forEach((el, i) => {
      el.classList.toggle("active", i === dd._active);
      if (i === dd._active) el.scrollIntoView({ block: "nearest" });
    });
  }

  document.addEventListener("input", e => {
    if (e.target.matches && e.target.matches("[data-search]")) showMatches(e.target);
  });
  document.addEventListener("focusin", e => {
    if (e.target.matches && e.target.matches("[data-search]") && e.target.value.trim().length >= 2) showMatches(e.target);
  });
  document.addEventListener("keydown", e => {
    const t = e.target;
    if (!t.matches || !t.matches("[data-search]")) return;
    const dd = t.parentNode.querySelector(".dd");
    if (e.key === "ArrowDown") { e.preventDefault(); if (!dd) showMatches(t); else moveActive(t, 1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); moveActive(t, -1); }
    else if (e.key === "Enter") {
      e.preventDefault();
      if (!dd) showMatches(t);
      const d2 = t.parentNode.querySelector(".dd");
      if (d2 && d2._active >= 0) choose(t, d2._active);
    } else if (e.key === "Escape") { closeDropdowns(); }
  });
  document.addEventListener("mousedown", e => {
    const item = e.target.closest && e.target.closest(".dd-item");
    if (item) {
      e.preventDefault();
      const dd = item.closest(".dd");
      choose(dd._input, +item.getAttribute("data-i"));
    } else if (!(e.target.closest && e.target.closest(".dd, [data-search]"))) closeDropdowns();
  });

  // ---------- clicks ----------
  document.addEventListener("click", e => {
    const t = e.target.closest ? e.target : e.target.parentNode;
    const w = t.closest("[data-watch]");
    if (w) {
      D.watchlist.toggle(w.getAttribute("data-watch"));
      const y = root.scrollY;
      render().then(() => root.scrollTo(0, y));
      return;
    }
    if (t.closest("[data-watch-reset]")) { D.watchlist.reset(); render(); return; }
    if (t.closest("[data-retry]")) { render(); return; }
    const s = t.closest("[data-scroll]");
    if (s) {
      const target = document.getElementById(s.getAttribute("data-scroll"));
      if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  });

  root.addEventListener("hashchange", render);
  CIV.app = { render };
  render();
})(window);
