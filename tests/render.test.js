(function () {
  function fakeContainer() {
    const c = { history: [] };
    let html = "";
    Object.defineProperty(c, "innerHTML", {
      get: () => html,
      set: v => { html = v; c.history.push(v); }
    });
    return c;
  }

  T.test("render: no key → loading first, then fallback with notice and footer", async () => {
    const el = fakeContainer();
    const result = await CIV.render.generate(el, { companyId: "sunpeak-solar", reportType: "snapshot", apiKey: "" });
    T.assertEqual(result.source, "fallback");
    T.assertEqual(el.history.length, 2);
    T.assert(el.history[0].includes("ai-loading"), "first render should show loading state");
    T.assert(el.innerHTML.includes('class="notice"'), "notice missing");
    T.assert(el.innerHTML.includes("SAMPLE DATA — fictional companies"), "footer missing");
    T.assert(!el.innerHTML.includes("ai-loading"), "loading state left behind");
  });

  T.test("render: live response → no notice", async () => {
    const el = fakeContainer();
    const fetchImpl = async () => ({
      ok: true, status: 200,
      json: async () => ({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ underwriterNote: "Live note." }) }] })
    });
    const result = await CIV.render.generate(el, { companyId: "harborline-insurance", reportType: "signalCard", apiKey: "sk-test", fetchImpl });
    T.assertEqual(result.source, "live");
    T.assert(el.innerHTML.includes("Live note."));
    T.assert(!el.innerHTML.includes('class="notice"'));
  });

  T.test("render: unknown company or report type throws a clear error", async () => {
    const el = fakeContainer();
    let msg = "";
    try { await CIV.render.generate(el, { companyId: "nope", reportType: "snapshot", apiKey: "" }); } catch (e) { msg = e.message; }
    T.assertEqual(msg, "Unknown company: nope");
    msg = "";
    try { await CIV.render.generate(el, { companyId: "sunpeak-solar", reportType: "bogus", apiKey: "" }); } catch (e) { msg = e.message; }
    T.assertEqual(msg, "Unknown report type: bogus");
    T.assertEqual(el.history.length, 0);
  });

  T.test("render: stale result is not written when a newer generate started", async () => {
    const el = fakeContainer();
    const reply = text => ({ ok: true, status: 200, json: async () => ({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ underwriterNote: text }) }] }) });
    let releaseFirst;
    let n = 0;
    const fetchImpl = () => {
      n++;
      if (n === 1) return new Promise(resolve => { releaseFirst = () => resolve(reply("FIRST NOTE")); });
      return Promise.resolve(reply("SECOND NOTE"));
    };
    const p1 = CIV.render.generate(el, { companyId: "harborline-insurance", reportType: "signalCard", apiKey: "sk", fetchImpl });
    const p2 = CIV.render.generate(el, { companyId: "harborline-insurance", reportType: "signalCard", apiKey: "sk", fetchImpl });
    const r2 = await p2;
    releaseFirst();
    const r1 = await p1;
    T.assert(!r2.stale, "newer call should not be stale");
    T.assertEqual(r1.stale, true);
    T.assertEqual(r1.sections.underwriterNote, "FIRST NOTE");
    T.assert(el.innerHTML.includes("SECOND NOTE"), "newer result missing");
    T.assert(!el.innerHTML.includes("FIRST NOTE"), "stale result was written");
  });

  T.test("render: every report type renders for every company", async () => {
    for (const c of CIV.data.getCompanies()) {
      for (const r of CIV.reports) {
        const el = fakeContainer();
        await CIV.render.generate(el, { companyId: c.id, reportType: r.type, apiKey: "" });
        T.assert(el.innerHTML.includes(r.label), c.id + "/" + r.type);
      }
    }
  });
})();
