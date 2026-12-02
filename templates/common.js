// Report registry and HTML helpers shared by the four templates.
(function (CIV) {
  CIV.reports = [
    { type: "snapshot", label: "Defendant Snapshot", code: "SNP", audience: "Litigator, prospecting" },
    { type: "caseAssessment", label: "Case Assessment", code: "CAS", audience: "Litigator, hired" },
    { type: "signalCard", label: "Signal Card", code: "SIG", audience: "Insurer / MGA" },
    { type: "peMemo", label: "PE Diligence Memo", code: "PEM", audience: "Private equity" }
  ];
  CIV.templates = CIV.templates || {};

  const VERSION = "0.1";

  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function money(n) {
    return n == null ? "—" : "$" + Number(n).toLocaleString("en-US");
  }

  function levelBadge(level) {
    return '<span class="level level-' + esc(level).toLowerCase() + '">' + esc(level) + "</span>";
  }

  function section(title, inner) {
    return "<section><h2>" + esc(title) + "</h2>" + inner + "</section>";
  }

  function narrative(value) {
    if (value == null) return '<div class="ai-loading">Writing this section…</div>';
    if (Array.isArray(value)) return '<ul class="ai">' + value.map(v => "<li>" + esc(v) + "</li>").join("") + "</ul>";
    return '<div class="ai">' + String(value).split("\n").filter(s => s.trim())
      .map(s => "<p>" + esc(s) + "</p>").join("") + "</div>";
  }

  function factsTable(c) {
    const rows = [["Industry", c.industry], ["State", c.state], ["Employees", c.employees],
      ["Revenue", c.revenueBand], ["Website", c.website]];
    return '<table class="facts">' + rows.map(r => "<tr><th>" + r[0] + "</th><td>" + esc(r[1]) + "</td></tr>").join("") + "</table>";
  }

  function sortedCases(cases) {
    return cases.slice().sort((a, b) => b.filed.localeCompare(a.filed));
  }

  function casesTable(cases) {
    if (!cases.length) return '<p class="empty">No suits on record.</p>';
    const rows = sortedCases(cases).map(k =>
      "<tr><td>" + esc(k.filed) + "</td><td>" + esc(k.court) + "</td><td>" + esc(k.claimType) +
      "</td><td>" + esc(k.plaintiffFirm) + "</td><td>" + esc(k.status) + "</td><td>" + money(k.outcomeUsd) + "</td></tr>");
    return '<table class="cases"><thead><tr><th>Filed</th><th>Court</th><th>Claim</th><th>Plaintiff firm</th>' +
      "<th>Status</th><th>Outcome</th></tr></thead><tbody>" + rows.join("") + "</tbody></table>";
  }

  function factorTable(factors) {
    return '<table class="factors"><thead><tr><th>Factor</th><th>Level</th><th>Reason</th></tr></thead><tbody>' +
      factors.map(f => "<tr><td>" + esc(f.name) + "</td><td>" + levelBadge(f.level) + "</td><td>" + esc(f.reason) + "</td></tr>").join("") +
      "</tbody></table>";
  }

  function footerText(meta) {
    return "SAMPLE DATA — fictional companies · Not legal advice · Report " + meta.reportId +
      " · v" + meta.version + " · " + meta.date;
  }

  function makeMeta(code, companyId, date) {
    const d = date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");
    return {
      reportId: "CIV-" + code + "-" + companyId.split("-")[0].toUpperCase() + "-" + d.replace(/-/g, ""),
      version: VERSION,
      date: d
    };
  }

  function shell(title, ctx, body) {
    const c = ctx.company;
    return '<article class="report">' +
      (ctx.notice ? '<div class="notice">' + esc(ctx.notice) + "</div>" : "") +
      '<header class="report-head"><div class="brand">Comply iV</div>' +
      "<h1>" + esc(title) + "</h1>" +
      '<div class="sub">' + esc(c.name) + " · " + esc(c.industry) + " · " + esc(c.state) + "</div></header>" +
      body +
      '<footer class="report-foot">' + esc(footerText(ctx.meta)) + "</footer>" +
      "</article>";
  }

  CIV.ui = { esc, money, levelBadge, section, narrative, factsTable, sortedCases, casesTable,
    factorTable, footerText, makeMeta, shell };
})(window.CIV = window.CIV || {});
