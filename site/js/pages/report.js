// Report view (spec §4): toolbar (back, type switcher, print) + the report itself.
// Reports register as CIV.reports[type](ctx) → HTML string, where
//   ctx = { company, cases, meta, scores, report: { id, type, label, date } }.
// The registry CIV.reportTypes is defined by js/reports/ (Part 3); the fallback
// below is used only until that exists.
(function (root) {
  const CIV = root.CIV = root.CIV || {};
  CIV.pages = CIV.pages || {};
  CIV.reports = CIV.reports || {};
  const ui = CIV.ui, esc = ui.esc;

  if (!CIV.reportTypes) {
    CIV.reportTypes = [
      { type: "snapshot", label: "Defendant Snapshot", audience: "Defense firms", pages: "1 page",
        desc: "One page. For defense firms prospecting a newly sued company." },
      { type: "caseAssessment", label: "Case Assessment", audience: "Defense firms", pages: "3–5 pages",
        desc: "Full case history, repeat litigants and law firms, and outcome odds." },
      { type: "signalCard", label: "Signal Card", audience: "Insurers", pages: "1 page",
        desc: "For insurers: lawsuit signal level now and the factors behind it." },
      { type: "peMemo", label: "PE Diligence Memo", audience: "Private equity", pages: "2–3 pages",
        desc: "Exposure summary, litigation history and questions for management." },
      { type: "remediation", label: "Remediation Plan", audience: "The company", pages: "2 pages",
        desc: "Fixes ranked by lawsuit risk, with the rules behind each." }
    ];
  }

  function typeOf(type) {
    return (CIV.reportTypes || []).filter(t => t.type === type)[0] || null;
  }

  // Short, stable report id: CIV-<snapshot yymmdd>-<hash of company+type>.
  function reportId(companyId, type, snapshot) {
    let h = 2166136261;
    const s = companyId + "/" + type;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return "CIV-" + String(snapshot || "").replace(/-/g, "").slice(2) + "-" + h.toString(36).toUpperCase().slice(0, 5);
  }

  function context(company, type) {
    const D = CIV.data;
    const cases = D.casesFor(company.id);
    const t = typeOf(type);
    return {
      company,
      cases,
      meta: D.meta,
      scores: CIV.score.scoreCompany(cases, D.meta.snapshot),
      report: { id: reportId(company.id, type, D.meta.snapshot), type, label: t ? t.label : type, date: D.meta.snapshot }
    };
  }

  function toolbar(company, type) {
    const back = company ? CIV.router.href("/company/" + company.id) : CIV.router.href("/companies");
    const opts = (CIV.reportTypes || []).map(t =>
      '<option value="' + esc(t.type) + '"' + (t.type === type ? " selected" : "") + ">" + esc(t.label) + "</option>").join("");
    return '<div class="rbar no-print"><div class="wrap">' +
      '<a class="btn quiet" href="' + back + '">‹ Back to ' + (company ? "company" : "companies") + "</a>" +
      (company ? '<label class="rswitch"><span>Report</span><select id="rtype-switch" data-company="' + esc(company.id) + '">' + opts + "</select></label>" : "") +
      (company ? '<button type="button" class="btn primary" data-print>Print / Save as PDF</button>' : "") +
      "</div></div>";
  }

  function render(route) {
    const D = CIV.data;
    const company = D.get(route.id);
    if (!company) {
      return toolbar(null, route.type) + '<div class="wrap page-pad"><div class="panel empty"><h2>Company not found</h2>' +
        "<p>There is no company with the id <code>" + esc(route.id) + "</code>.</p>" +
        '<p><a class="btn primary" href="' + CIV.router.href("/companies") + '">Browse all companies</a></p></div></div>';
    }
    const t = typeOf(route.type);
    let body;
    if (!t) {
      body = '<div class="panel empty"><h2>Unknown report type</h2><p>Choose a report from the menu above.</p></div>';
    } else if (typeof CIV.reports[route.type] === "function") {
      let html;
      try { html = CIV.reports[route.type](context(company, route.type)); }
      catch (e) { html = '<div class="panel empty"><h2>This report could not be built</h2><p>' + esc(e && e.message) + "</p></div>"; }
      body = '<article class="rpage">' + html + "</article>";
    } else {
      body = '<div class="panel empty soon"><h2>' + esc(t.label) + " for " + esc(ui.displayName(company.name)) + "</h2>" +
        "<p>This report type is coming soon.</p></div>";
    }
    return toolbar(company, route.type) + '<div class="wrap rwrap">' + body + "</div>";
  }

  function mount(rootEl) {
    const sel = rootEl.querySelector("#rtype-switch");
    if (sel) sel.addEventListener("change", () => {
      root.location.hash = CIV.router.href("/report/" + sel.getAttribute("data-company") + "/" + sel.value);
    });
    const p = rootEl.querySelector("[data-print]");
    if (p) p.addEventListener("click", () => root.print());
  }

  CIV.pages.report = {
    needsCases: true,
    title: route => { const c = CIV.data.get(route.id), t = typeOf(route.type); return (t ? t.label : "Report") + (c ? " · " + ui.displayName(c.name) : ""); },
    render, mount, context, reportId
  };
})(typeof window !== "undefined" ? window : globalThis);
