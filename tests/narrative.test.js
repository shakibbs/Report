(function () {
  // responses: array of { status, body } or Error. The last entry repeats if called more times.
  function fakeFetch(responses) {
    const calls = [];
    const fn = async function (url, init) {
      calls.push({ url, init });
      const r = responses[Math.min(calls.length - 1, responses.length - 1)];
      if (r instanceof Error) throw r;
      const status = r.status || 200;
      return { ok: status >= 200 && status < 300, status, json: async () => r.body };
    };
    fn.calls = calls;
    return fn;
  }

  function msg(payload, stopReason) {
    return {
      body: {
        stop_reason: stopReason || "end_turn",
        content: [
          { type: "thinking", thinking: "" },
          { type: "text", text: typeof payload === "string" ? payload : JSON.stringify(payload) }
        ]
      }
    };
  }

  const company = () => CIV.data.getCompany("sunpeak-solar");
  const scores = () => CIV.score.scoreCompany(company());
  const GOOD_PE = { exposureSummary: "Live summary text.", managementQuestions: ["Q1?", "Q2?", "Q3?"] };

  function gen(fetchImpl, apiKey) {
    return CIV.claude.generateNarrative({
      reportType: "peMemo", company: company(), scores: scores(),
      apiKey: apiKey === undefined ? "sk-test" : apiKey, fetchImpl
    });
  }

  T.test("narrative: no key → all fallback, no network call", async () => {
    const f = fakeFetch([msg(GOOD_PE)]);
    const r = await gen(f, "");
    T.assertEqual(r.source, "fallback");
    T.assertEqual(r.notice, CIV.claude.NOTICE_ALL);
    T.assertEqual(f.calls.length, 0);
    T.assertEqual(r.sections.exposureSummary, company().fallback.peMemo.exposureSummary);
  });

  T.test("narrative: valid response → live sections, sends key and body", async () => {
    const f = fakeFetch([msg(GOOD_PE)]);
    const r = await gen(f);
    T.assertEqual(r.source, "live");
    T.assertEqual(r.notice, null);
    T.assertEqual(r.sections.exposureSummary, "Live summary text.");
    T.assertEqual(f.calls.length, 1);
    T.assertEqual(f.calls[0].url, CIV.claude.API_URL);
    T.assertEqual(f.calls[0].init.headers["x-api-key"], "sk-test");
    T.assertEqual(JSON.parse(f.calls[0].init.body).model, "claude-opus-5-5");
  });

  T.test("narrative: HTTP 429 → all fallback", async () => {
    const r = await gen(fakeFetch([{ status: 429, body: {} }]));
    T.assertEqual(r.source, "fallback");
    T.assertEqual(r.reason, "API error 429");
  });

  T.test("narrative: network error → all fallback", async () => {
    const r = await gen(fakeFetch([new Error("offline")]));
    T.assertEqual(r.source, "fallback");
    T.assertEqual(r.reason, "network error");
  });

  T.test("narrative: refusal → all fallback without retry", async () => {
    const f = fakeFetch([msg("", "refusal")]);
    const r = await gen(f);
    T.assertEqual(r.source, "fallback");
    T.assertEqual(f.calls.length, 1);
  });

  T.test("narrative: invalid JSON retries once then succeeds", async () => {
    const f = fakeFetch([msg("not json"), msg(GOOD_PE)]);
    const r = await gen(f);
    T.assertEqual(f.calls.length, 2);
    T.assertEqual(r.source, "live");
  });

  T.test("narrative: invalid JSON twice → all fallback", async () => {
    const f = fakeFetch([msg("not json")]);
    const r = await gen(f);
    T.assertEqual(f.calls.length, 2);
    T.assertEqual(r.source, "fallback");
  });

  T.test("narrative: banned word twice → only that section falls back", async () => {
    const f = fakeFetch([msg({ exposureSummary: "This is a violation.", managementQuestions: ["Q1?", "Q2?"] })]);
    const r = await gen(f);
    T.assertEqual(f.calls.length, 2);
    T.assertEqual(r.source, "mixed");
    T.assertEqual(r.notice, CIV.claude.NOTICE_SOME);
    T.assertEqual(r.sections.exposureSummary, company().fallback.peMemo.exposureSummary);
    T.assertEqual(r.sections.managementQuestions.join("|"), "Q1?|Q2?");
  });

  T.test("narrative: over-length text is rejected, retry, then fallback for that section", async () => {
    const f = fakeFetch([msg({ exposureSummary: "x".repeat(701), managementQuestions: ["Q1?", "Q2?"] })]);
    const r = await gen(f);
    T.assertEqual(f.calls.length, 2);
    T.assertEqual(r.source, "mixed");
    T.assertEqual(r.sections.exposureSummary, company().fallback.peMemo.exposureSummary);
  });

  T.test("narrative: second attempt HTTP error keeps first-attempt sections", async () => {
    const f = fakeFetch([msg({ exposureSummary: "First good.", managementQuestions: [] }), { status: 500, body: {} }]);
    const r = await gen(f);
    T.assertEqual(f.calls.length, 2);
    T.assertEqual(r.source, "mixed");
    T.assertEqual(r.notice, CIV.claude.NOTICE_SOME);
    T.assertEqual(r.sections.exposureSummary, "First good.");
    T.assertEqual(r.sections.managementQuestions.join("|"), company().fallback.peMemo.managementQuestions.join("|"));
  });

  T.test("narrative: second attempt network error with nothing valid → fallback", async () => {
    const f = fakeFetch([msg("not json"), new Error("offline")]);
    const r = await gen(f);
    T.assertEqual(r.source, "fallback");
    T.assertEqual(r.notice, CIV.claude.NOTICE_ALL);
  });

  T.test("narrative: retry message names the rejected sections", async () => {
    const f = fakeFetch([msg({ exposureSummary: "Fine.", managementQuestions: [] }), msg(GOOD_PE)]);
    await gen(f);
    const first = JSON.parse(f.calls[0].init.body).messages[0].content;
    const second = JSON.parse(f.calls[1].init.body).messages[0].content;
    T.assert(!first.includes("previous answer"), "first request should have no hint");
    T.assert(second.includes("rejected for: managementQuestions"), "hint missing");
    T.assert(!second.includes("rejected for: exposureSummary"), "good section should not be listed");
  });

  T.test("narrative: request that never resolves is aborted after timeoutMs → fallback", async () => {
    let signal = null;
    const hang = (url, init) => new Promise((resolve, reject) => {
      signal = init.signal;
      T.assert(init.signal, "signal missing");
      init.signal.addEventListener("abort", () => reject(new Error("aborted")));
    });
    const r = await CIV.claude.generateNarrative({
      reportType: "peMemo", company: company(), scores: scores(), apiKey: "sk-test", fetchImpl: hang, timeoutMs: 20
    });
    T.assertEqual(r.source, "fallback");
    T.assertEqual(r.reason, "network error");
    T.assert(signal.aborted, "signal should be aborted");
  });

  T.test("narrative: missing section is filled from the retry", async () => {
    const f = fakeFetch([msg({ exposureSummary: "First.", managementQuestions: [] }), msg(GOOD_PE)]);
    const r = await gen(f);
    T.assertEqual(f.calls.length, 2);
    T.assertEqual(r.source, "live");
    T.assertEqual(r.sections.exposureSummary, "First.");
    T.assertEqual(r.sections.managementQuestions.length, 3);
  });
})();
