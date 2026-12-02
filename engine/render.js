// Flow (spec §2): score → render with loading placeholders → ask Claude → re-render.
(function (CIV) {
  async function generate(container, opts) {
    const company = CIV.data.getCompany(opts.companyId);
    const report = CIV.reports.find(r => r.type === opts.reportType);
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
    container.innerHTML = CIV.templates[report.type](Object.assign({}, base, { narrative: result.sections, notice: result.notice }));
    return result;
  }

  CIV.render = { generate };
})(window.CIV = window.CIV || {});
