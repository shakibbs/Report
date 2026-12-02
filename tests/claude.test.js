(function () {
  const BANNED = ["violation", "violate", "deny", "denied", "approve", "approved"];

  T.test("claude: banned-word check flags each banned word, any case", () => {
    for (const w of BANNED) {
      const found = CIV.claude.findBannedWords("This text has " + w.toUpperCase() + " in it.");
      T.assert(found.length === 1, "did not flag " + w);
    }
  });

  T.test("claude: banned-word check passes clean text and checks arrays", () => {
    T.assertEqual(CIV.claude.findBannedWords("Signals are Elevated. Denver office is clear.").length, 0);
    T.assertEqual(CIV.claude.findBannedWords(["fine", "also fine"]).length, 0);
    T.assertEqual(CIV.claude.findBannedWords(["fine", "a violation"]).length, 1);
  });

  T.test("claude: every fallback section exists and is clean", () => {
    for (const c of CIV.data.getCompanies()) {
      for (const r of CIV.reports.map(x => x.type)) {
        for (const key of CIV.claude.sectionKeys(r)) {
          const v = c.fallback[r][key];
          T.assert(v && v.length, c.id + " fallback " + r + "." + key + " missing");
          T.assertEqual(CIV.claude.findBannedWords(v).length, 0, c.id + " " + r + "." + key + " has banned word");
        }
      }
    }
  });

  T.test("claude: section keys per report", () => {
    T.assertEqual(CIV.claude.sectionKeys("snapshot").join(","), "summary");
    T.assertEqual(CIV.claude.sectionKeys("caseAssessment").join(","), "plaintiffPlaybook,defenseAngles");
    T.assertEqual(CIV.claude.sectionKeys("signalCard").join(","), "underwriterNote");
    T.assertEqual(CIV.claude.sectionKeys("peMemo").join(","), "exposureSummary,managementQuestions");
  });

  T.test("claude: request uses the model, JSON schema output, and omits fallback text", () => {
    const c = CIV.data.getCompany("sunpeak-solar");
    const body = CIV.claude.buildRequest("peMemo", c, CIV.score.scoreCompany(c));
    T.assertEqual(body.model, "claude-opus-5-5");
    T.assertEqual(body.output_config.format.type, "json_schema");
    const schema = body.output_config.format.schema;
    T.assertEqual(schema.additionalProperties, false);
    T.assertEqual(schema.required.join(","), "exposureSummary,managementQuestions");
    T.assertEqual(schema.properties.managementQuestions.type, "array");
    T.assertEqual(schema.properties.exposureSummary.type, "string");
    const user = body.messages[0].content;
    T.assert(user.includes("SunPeak Solar Leads LLC"), "company missing from prompt");
    T.assert(!user.includes('"fallback"'), "fallback text leaked into prompt");
    T.assert(body.system.includes("violation"), "system prompt should name banned words");
  });

  T.test("claude: headers include key, version and browser-access flag", () => {
    const h = CIV.claude.buildHeaders("sk-test");
    T.assertEqual(h["x-api-key"], "sk-test");
    T.assertEqual(h["anthropic-version"], "2026-10-21");
    T.assertEqual(h["anthropic-dangerous-direct-browser-access"], "true");
    T.assertEqual(h["content-type"], "application/json");
  });

  T.test("claude: parseResponse reads the text block after a thinking block", () => {
    const p = CIV.claude.parseResponse({
      stop_reason: "end_turn",
      content: [{ type: "thinking", thinking: "" }, { type: "text", text: '{"summary":"x"}' }]
    });
    T.assertEqual(p.refusal, false);
    T.assertEqual(p.data.summary, "x");
  });

  T.test("claude: parseResponse uses the last text block", () => {
    const p = CIV.claude.parseResponse({
      stop_reason: "end_turn",
      content: [{ type: "text", text: "I cannot help with that." }, { type: "text", text: '{"summary":"final"}' }]
    });
    T.assertEqual(p.data.summary, "final");
  });

  T.test("claude: isValidSection enforces length caps", () => {
    const v = CIV.claude.isValidSection;
    T.assert(v("text", "x".repeat(700)), "700 chars ok");
    T.assert(!v("text", "x".repeat(701)), "701 chars rejected");
    T.assert(v("list", ["a", "b", "c", "d", "e", "f"]), "6 items ok");
    T.assert(!v("list", ["a", "b", "c", "d", "e", "f", "g"]), "7 items rejected");
    T.assert(v("list", ["x".repeat(220)]), "220-char item ok");
    T.assert(!v("list", ["x".repeat(221)]), "221-char item rejected");
  });

  T.test("claude: every fallback section passes isValidSection", () => {
    for (const c of CIV.data.getCompanies()) {
      for (const r of CIV.reports.map(x => x.type)) {
        for (const s of CIV.claude.SECTIONS[r]) {
          T.assert(CIV.claude.isValidSection(s.kind, c.fallback[r][s.key]), c.id + " " + r + "." + s.key);
        }
      }
    }
  });

  T.test("claude: buildRequest appends an optional note", () => {
    const c = CIV.data.getCompany("sunpeak-solar");
    const body = CIV.claude.buildRequest("snapshot", c, CIV.score.scoreCompany(c), "EXTRA NOTE");
    T.assert(body.messages[0].content.endsWith("EXTRA NOTE"));
    T.assert(!CIV.claude.buildRequest("snapshot", c, CIV.score.scoreCompany(c)).messages[0].content.includes("EXTRA NOTE"));
  });

  T.test("claude: parseResponse handles refusal and bad JSON", () => {
    T.assertEqual(CIV.claude.parseResponse({ stop_reason: "refusal", content: [] }).refusal, true);
    const bad = CIV.claude.parseResponse({ stop_reason: "end_turn", content: [{ type: "text", text: "not json" }] });
    T.assertEqual(bad.refusal, false);
    T.assertEqual(bad.data, null);
  });
})();
