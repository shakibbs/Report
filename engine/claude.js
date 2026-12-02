// Claude API client (spec §7). Raw fetch from the browser; fetch is injectable for tests.
(function (CIV) {
  const MODEL = "claude-opus-5-5";
  const EFFORT = "low";
  const MAX_TOKENS = 8000;
  const API_URL = "https://api.anthropic.com/v1/messages";
  const API_VERSION = "2026-10-21";
  const FALLBACK_BETA = "server-side-fallback-2026-07-01";
  const NOTICE_ALL = "Pre-written text (live generation unavailable)";
  const NOTICE_SOME = "Some sections use pre-written text (live generation unavailable)";
  const TIMEOUT_MS = 30000;
  const MAX_TEXT_CHARS = 700;
  const MAX_LIST_ITEMS = 6;
  const MAX_ITEM_CHARS = 220;
  const BANNED_RE = /\b(violat\w*|deny|denie[sd]|denying|approv\w*)\b/gi;

  // AI sections per report. kind: "text" → string, "list" → array of strings.
  const SECTIONS = {
    snapshot: [
      { key: "summary", kind: "text", guide: "Exactly three short sentences, one per line (separate them with a newline): the overall signal level, the recent suits, and the public signals." }
    ],
    caseAssessment: [
      { key: "plaintiffPlaybook", kind: "text", guide: "One paragraph of 3-5 sentences on the plaintiff firms in the case list: who filed, how often, which claim types, and the outcomes." },
      { key: "defenseAngles", kind: "list", guide: "3 to 5 short bullet points: practical lines of inquiry for defense counsel, drawn from the claim types and public signals." }
    ],
    signalCard: [
      { key: "underwriterNote", kind: "text", guide: "3-4 sentences for an underwriter: the level at bind versus now, what changed, and the public signals." }
    ],
    peMemo: [
      { key: "exposureSummary", kind: "text", guide: "One paragraph of 3-5 sentences summarising TCPA exposure for a private equity buyer, using the cases, outcomes, signals and industry base rate." },
      { key: "managementQuestions", kind: "list", guide: "3 to 5 direct questions for the target's management about calling and texting practices." }
    ]
  };

  const AUDIENCE = {
    snapshot: "defense litigators prospecting for new clients",
    caseAssessment: "defense counsel hired on a TCPA matter",
    signalCard: "an insurance underwriter",
    peMemo: "a private equity deal team"
  };

  const SYSTEM = [
    "You write short narrative sections for Comply iV TCPA risk reports.",
    "Rules:",
    "- Use only facts present in the input JSON. Do not invent cases, firms, dates, amounts or other numbers.",
    "- Describe risk as \"signals\" and use only the levels Elevated, Watch and Clear.",
    "- Never use the words \"violation\", \"violate\", \"deny\", \"denied\", \"approve\" or \"approved\", or any form of them.",
    "- This is not legal advice. Keep a neutral tone and short sentences.",
    "- The companies are fictional sample data."
  ].join("\n");

  function sectionKeys(reportType) {
    return SECTIONS[reportType].map(s => s.key);
  }

  function findBannedWords(value) {
    const text = Array.isArray(value) ? value.join(" ") : String(value == null ? "" : value);
    return (text.match(BANNED_RE) || []).map(w => w.toLowerCase());
  }

  function buildSchema(reportType) {
    const properties = {};
    for (const s of SECTIONS[reportType]) {
      properties[s.key] = s.kind === "list" ? { type: "array", items: { type: "string" } } : { type: "string" };
    }
    return { type: "object", properties, required: sectionKeys(reportType), additionalProperties: false };
  }

  function localDate(d) {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  function promptInput(company, scores) {
    const rest = Object.assign({}, company);
    delete rest.fallback;
    return { company: rest, scores, asOf: localDate(new Date()) };
  }

  function buildRequest(reportType, company, scores, note) {
    const lines = SECTIONS[reportType].map(s => "- " + s.key + ": " + s.guide).join("\n");
    const user = "Report: " + reportType + ", written for " + AUDIENCE[reportType] + ".\n" +
      "Write these sections:\n" + lines + "\n\n" +
      "Input data (JSON):\n" + JSON.stringify(promptInput(company, scores), null, 2) +
      (note ? "\n\n" + note : "");
    return {
      model: MODEL,
      max_tokens: MAX_TOKENS,
      system: SYSTEM,
      output_config: { effort: EFFORT, format: { type: "json_schema", schema: buildSchema(reportType) } },
      fallbacks: "default",
      messages: [{ role: "user", content: user }]
    };
  }

  function buildHeaders(apiKey) {
    return {
      "content-type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": API_VERSION,
      "anthropic-beta": FALLBACK_BETA,
      "anthropic-dangerous-direct-browser-access": "true"
    };
  }

  function parseResponse(json) {
    if (!json || json.stop_reason === "refusal") return { refusal: true, data: null };
    const blocks = (json.content || []).filter(b => b.type === "text");
    const block = blocks[blocks.length - 1];
    if (!block) return { refusal: false, data: null };
    try {
      const data = JSON.parse(block.text);
      return { refusal: false, data: data && typeof data === "object" ? data : null };
    } catch (e) {
      return { refusal: false, data: null };
    }
  }

  function isValidSection(kind, value) {
    if (kind === "list") {
      if (!Array.isArray(value) || !value.length) return false;
      if (value.length > MAX_LIST_ITEMS) return false;
      if (value.some(v => typeof v !== "string" || !v.trim() || v.length > MAX_ITEM_CHARS)) return false;
    } else if (typeof value !== "string" || !value.trim() || value.length > MAX_TEXT_CHARS) {
      return false;
    }
    return findBannedWords(value).length === 0;
  }

  function pickSections(source, specs) {
    const out = {};
    for (const s of specs) out[s.key] = source[s.key];
    return out;
  }

  // POST with a timeout. Resolves to { ok, status, json } or throws (abort → "network error").
  async function postOnce(doFetch, opts, note) {
    const ctl = typeof AbortController === "function" ? new AbortController() : null;
    const timer = setTimeout(() => { if (ctl) ctl.abort(); }, opts.timeoutMs || TIMEOUT_MS);
    try {
      const init = {
        method: "POST",
        headers: buildHeaders(opts.apiKey),
        body: JSON.stringify(buildRequest(opts.reportType, opts.company, opts.scores, note))
      };
      if (ctl) init.signal = ctl.signal;
      const res = await doFetch(API_URL, init);
      if (!res.ok) return { ok: false, status: res.status };
      return { ok: true, json: await res.json() };
    } finally {
      clearTimeout(timer);
    }
  }

  // Spec §8: no key / HTTP error / network error / timeout / refusal → all fallback.
  // Invalid JSON, missing section, banned word or over-length → retry once, then fallback per section.
  // An HTTP/network/timeout error on the retry keeps the valid sections from attempt 1.
  async function generateNarrative(opts) {
    const specs = SECTIONS[opts.reportType];
    const fallback = opts.company.fallback[opts.reportType];
    const allFallback = reason => ({ sections: pickSections(fallback, specs), source: "fallback", notice: NOTICE_ALL, reason });

    if (!opts.apiKey) return allFallback("no API key");
    const doFetch = opts.fetchImpl || ((url, init) => window.fetch(url, init));

    const live = {};
    let errorReason = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      let note = null;
      if (attempt > 0) {
        const missing = specs.filter(s => !(s.key in live)).map(s => s.key);
        note = "Your previous answer was rejected for: " + missing.join(", ") +
          " (missing, too long, or used a banned word). Rewrite those sections.";
      }
      let json;
      try {
        const res = await postOnce(doFetch, opts, note);
        if (!res.ok) {
          if (attempt === 0) return allFallback("API error " + res.status);
          errorReason = "API error " + res.status;
          break;
        }
        json = res.json;
      } catch (e) {
        if (attempt === 0) return allFallback("network error");
        errorReason = "network error";
        break;
      }
      const parsed = parseResponse(json);
      if (parsed.refusal) return allFallback("refusal");
      if (parsed.data) {
        for (const s of specs) {
          if (!(s.key in live) && isValidSection(s.kind, parsed.data[s.key])) live[s.key] = parsed.data[s.key];
        }
      }
      if (specs.every(s => s.key in live)) break;
    }

    const sections = {};
    let fellBack = 0;
    for (const s of specs) {
      if (s.key in live) sections[s.key] = live[s.key];
      else { sections[s.key] = fallback[s.key]; fellBack++; }
    }
    if (fellBack === 0) return { sections, source: "live", notice: null, reason: "live" };
    if (fellBack === specs.length) return { sections, source: "fallback", notice: NOTICE_ALL, reason: errorReason || "invalid output after retry" };
    return { sections, source: "mixed", notice: NOTICE_SOME, reason: errorReason || "some sections failed checks" };
  }

  CIV.claude = {
    MODEL, API_URL, NOTICE_ALL, NOTICE_SOME, SECTIONS,
    sectionKeys, findBannedWords, buildSchema, buildRequest, buildHeaders, parseResponse, isValidSection,
    generateNarrative
  };
})(window.CIV = window.CIV || {});
