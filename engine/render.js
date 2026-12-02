// Flow (spec §2): score → render with loading placeholders → ask Claude → re-render.
(function (CIV) {
  const generations = new WeakMap(); // container → id of the latest generate() call

  async function generate(container, opts) {
    const company = CIV.data.getCompany(opts.companyId);
    if (!company) throw new Error("Unknown company: " + opts.companyId);
    const report = CIV.reports.find(r => r.type === opts.reportType);
    if (!report) throw new Error("Unknown report type: " + opts.reportType);
    const myGen = (generations.get(container) || 0) + 1;
    generations.set(container, myGen);
    const scores = CIV.score.scoreCompany(company);
    const base = {
      company,
      scores,
      meta: CIV.ui.makeMeta(report.code, company.id, new Date()),
      allCompanies: CIV.data.getCompanies()
    };

    const loading = {};
    for (const key of CIV.claude.sectionKeys(report.type)) loading[key] = null;
    container.innerHTML = CIV.templates[report.type](Object.assign({}, base, { narrative: loading, notice: null }));

    const result = await CIV.claude.generateNarrative({
      reportType: report.type, company, scores, apiKey: opts.apiKey, fetchImpl: opts.fetchImpl
    });
    // A newer generate() on this container has started: drop this result.
    if (generations.get(container) !== myGen) return Object.assign({}, result, { stale: true });
    container.innerHTML = CIV.templates[report.type](Object.assign({}, base, { narrative: result.sections, notice: result.notice }));
    return result;
  }

  CIV.render = { generate };
})(window.CIV = window.CIV || {});
