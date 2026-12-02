// Loads the index JSON, indexes companies, and answers the questions pages ask
// (search, filters, per-company stats, remediation, watchlist).
// companies.json + meta.json load at startup; cases.json loads on first need.
(function (root) {
  const CIV = root.CIV = root.CIV || {};

  // cases.json tuple positions
  const C = { filed: 0, closed: 1, court: 2, judge: 3, type: 4, outcome: 5, days: 6, claims: 7,
    firms: 8, docket: 9, rpi: 10, stl: 11, jdg: 12 };

  const D = {
    C,
    ready: false,
    casesReady: false,
    companies: [],
    meta: null,
    byId: {},
    cases: null
  };

  let keys = [];            // normalised names, parallel to D.companies
  let loadPromise = null;
  let casesPromise = null;

  function norm(s) {
    return String(s || "").toLowerCase().replace(/[.,'’"]/g, "").replace(/[^a-z0-9&]+/g, " ").trim();
  }

  function index(companies, meta) {
    D.companies = companies;
    D.meta = meta;
    D.byId = {};
    keys = companies.map(c => norm(c.name));
    companies.forEach(c => { D.byId[c.id] = c; });
    D.ready = true;
  }

  function getJson(fetchFn, url) {
    return fetchFn(url).then(r => {
      if (!r.ok) throw new Error(url + " returned " + r.status);
      return r.json();
    });
  }

  D.load = function (fetchFn) {
    if (D.ready) return Promise.resolve(D);
    if (loadPromise) return loadPromise;
    const f = fetchFn || root.fetch.bind(root);
    loadPromise = Promise.all([getJson(f, "data/companies.json"), getJson(f, "data/meta.json")])
      .then(([companies, meta]) => { index(companies, meta); return D; })
      .catch(e => { loadPromise = null; throw e; });
    return loadPromise;
  };

  D.ensureCases = function (fetchFn) {
    if (D.casesReady) return Promise.resolve(D.cases);
    if (casesPromise) return casesPromise;
    const f = fetchFn || root.fetch.bind(root);
    casesPromise = getJson(f, "data/cases.json")
      .then(cases => { D.cases = cases; D.casesReady = true; return cases; })
      .catch(e => { casesPromise = null; throw e; });
    return casesPromise;
  };

  // Test hook: load a {meta, companies, cases} object synchronously.
  D.useFixture = function (fx) {
    index(fx.companies.slice(), fx.meta);
    D.cases = fx.cases || {};
    D.casesReady = true;
    loadPromise = casesPromise = null;
    D.watchlist = makeWatchlist(null);
    return D;
  };

  D.get = id => (id && Object.prototype.hasOwnProperty.call(D.byId, id) ? D.byId[id] : null);
  D.casesFor = id => (D.cases && D.cases[id]) || [];

  // One character: names starting with it. Two or more: name contains q.
  // Case-insensitive, punctuation ignored. Names starting with q rank first, then by suit count.
  D.search = function (q, limit) {
    const k = norm(q);
    if (!k.length) return [];
    const raw = String(q).trim().toLowerCase();
    const out = [];
    for (let i = 0; i < D.companies.length; i++) {
      const c = D.companies[i];
      const name = String(c.name).toLowerCase();
      const prefix = keys[i].indexOf(k) === 0 || name.indexOf(raw) === 0;
      if (prefix || (k.length >= 2 && (keys[i].indexOf(k) >= 0 || name.indexOf(raw) >= 0))) out.push({ c, prefix });
    }
    out.sort((a, b) => (b.prefix - a.prefix) || b.c.n - a.c.n || String(a.c.name).localeCompare(String(b.c.name)));
    const rows = out.map(o => o.c);
    return limit ? rows.slice(0, limit) : rows;
  };

  // Companies list filter. opts: {q, level, sector, state, sort}. "none" matches a missing value.
  D.filter = function (opts) {
    const o = opts || {};
    let rows = o.q && norm(o.q).length ? D.search(o.q) : D.companies.slice();
    const match = (v, want) => !want || (want === "none" ? v == null : v === want);
    rows = rows.filter(c => match(c.level, o.level) && match(c.sector, o.sector) && match(c.state, o.state));
    const byName = (a, b) => CIV.ui.displayName(a.name).localeCompare(CIV.ui.displayName(b.name));
    if (o.sort === "name") rows.sort(byName);
    else if (o.sort === "newest") rows.sort((a, b) => (a.last < b.last ? 1 : a.last > b.last ? -1 : b.n - a.n));
    else rows.sort((a, b) => b.n - a.n || byName(a, b));
    return rows;
  };

  function distinct(field) {
    const seen = {};
    let missing = false;
    D.companies.forEach(c => { if (c[field] == null) missing = true; else seen[c[field]] = (seen[c[field]] || 0) + 1; });
    return { values: Object.keys(seen).sort(), missing };
  }
  D.sectors = () => distinct("sector");
  D.states = () => distinct("state");

  // Same industry (else same sector), most suits first.
  D.similar = function (company, k) {
    const field = company.industry ? "industry" : company.sector ? "sector" : null;
    if (!field) return { field: null, rows: [] };
    const rows = [];
    for (const c of D.companies) {
      if (c.id !== company.id && c[field] === company[field]) rows.push(c);
      if (rows.length >= (k || 5)) break; // companies are sorted by n desc
    }
    return { field, rows };
  };

  // ---------- per-company stats from cases ----------
  function median(xs) {
    if (!xs.length) return null;
    const s = xs.slice().sort((a, b) => a - b);
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
  }
  D.median = median;

  D.snapshotYear = function () {
    return (D.meta && CIV.ui.year(D.meta.snapshot)) || 2026;
  };
  // 2021 .. snapshot year (earlier years included if a company has suits then).
  D.years = function (from) {
    const end = D.snapshotYear();
    const ys = [];
    for (let y = Math.min(from || 2021, 2021); y <= end; y++) ys.push(y);
    return ys;
  };

  D.companyStats = function (company, cases) {
    cases = cases || D.casesFor(company.id);
    const ui = CIV.ui;
    const snap = D.meta.snapshot;
    const perYear = {};
    let first = null, recent24 = 0, read = 0;
    const days = [];
    cases.forEach(r => {
      const y = ui.year(r[C.filed]);
      if (y != null) { perYear[y] = (perYear[y] || 0) + 1; if (first == null || y < first) first = y; }
      const age = ui.daysBetween(r[C.filed], snap);
      if (age != null && age >= 0 && age <= 730) recent24++;
      if (r[C.days] != null && r[C.closed] != null) days.push(r[C.days]);
      if (r[C.claims] != null && r[C.claims] !== -1) read++;
    });
    const labels = {};
    (D.meta.claims || []).forEach(cl => { labels[cl.col] = cl.label; });
    const claims = Object.keys(company.claims || {})
      .filter(col => company.claims[col] > 0)
      .map(col => ({ col, label: labels[col] || col.replace(/^claims_/, "").replace(/_/g, " "), count: company.claims[col] }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
    return {
      n: cases.length || company.n,
      perYear,
      years: D.years(first),
      recent24,
      read,
      closed: days.length,
      medianDays: median(days),
      claims
    };
  };

  // Remediation: company's top claims → practices. Falls back to the national top 3.
  D.remediation = function (company, cases, k) {
    const st = D.companyStats(company, cases);
    const prac = {};
    (D.meta.practices || []).forEach(p => { prac[p.col] = p; });
    const label = {};
    (D.meta.claims || []).forEach(cl => { label[cl.col] = cl.label; });
    const items = st.claims.filter(c => prac[c.col]).slice(0, k || 5).map(c => ({
      col: c.col, label: c.label, count: c.count, fix: prac[c.col].fix, cite: prac[c.col].cite
    }));
    if (st.read > 0 && items.length) return { fallback: null, read: st.read, items };
    const cc = D.meta.claimCounts || {};
    const readN = D.meta.claimsRead || 0;
    const national = Object.keys(cc).filter(col => prac[col])
      .sort((a, b) => cc[b] - cc[a]).slice(0, 3)
      .map(col => ({ col, label: label[col] || col, nationalCount: cc[col], nationalShare: readN ? cc[col] / readN : 0,
        fix: prac[col].fix, cite: prac[col].cite }));
    return { fallback: st.read > 0 ? "no-claims" : "none-read", read: st.read, items: national };
  };

  // Newest filings across the index (company + court + date only).
  D.latestFilings = function (k) {
    const rows = [];
    for (const id in D.cases || {}) {
      for (const r of D.cases[id]) rows.push({ id, filed: r[C.filed], court: r[C.court], type: r[C.type] });
    }
    rows.sort((a, b) => (a.filed < b.filed ? 1 : a.filed > b.filed ? -1 : a.id < b.id ? -1 : 1));
    // One row per company, so a multi-suit filing day doesn't crowd the list.
    const seen = {}, out = [];
    for (const r of rows) {
      if (seen[r.id]) continue;
      seen[r.id] = true;
      out.push(r);
      if (out.length >= (k || 10)) break;
    }
    return out;
  };

  // Suits filed in the 12 months ending at the newest filing in the data, and top sectors in that window.
  D.market = function () {
    let newest = null;
    for (const id in D.cases || {}) for (const r of D.cases[id]) if (r[C.filed] && (!newest || r[C.filed] > newest)) newest = r[C.filed];
    if (!newest) return { from: null, to: null, total: 0, cls: 0, sectors: [] };
    const p = CIV.ui.parseIso(newest);
    const from = (p.y - 1) + "-" + String(p.m).padStart(2, "0") + "-" + String(p.d).padStart(2, "0");
    let total = 0, cls = 0;
    const bySector = {};
    for (const id in D.cases) {
      for (const r of D.cases[id]) {
        if (!r[C.filed] || r[C.filed] <= from) continue;
        total++;
        if (r[C.type] === "class") cls++;
        const co = D.byId[id];
        const s = (co && co.sector) || "Not recorded";
        bySector[s] = (bySector[s] || 0) + 1;
      }
    }
    const sectors = Object.keys(bySector).filter(s => s !== "Not recorded")
      .map(s => ({ sector: s, n: bySector[s] })).sort((a, b) => b.n - a.n).slice(0, 5);
    return { from, to: newest, total, cls, sectors };
  };

  // ---------- watchlist ----------
  const WL_KEY = "civ.watchlist";
  const WL_DEFAULT = ["citibank", "synchrony-bank", "bank-of-america-national-association", "american-express-national-bank",
    "charter-communications", "kohls", "first-national-bank-of-omaha", "midland-credit-management"];

  D.defaultWatchlist = function () {
    let ids = WL_DEFAULT.filter(id => D.byId[id]);
    if (ids.length < 8) {
      for (const c of D.companies) {
        if (ids.length >= 8) break;
        if ((c.level === "Elevated" || c.level === "Watch") && ids.indexOf(c.id) < 0) ids.push(c.id);
      }
    }
    return ids.slice(0, 8);
  };

  // storage: a localStorage-like object, or null. Any storage error falls back to memory.
  function makeWatchlist(storage) {
    let mem = null;
    function read() {
      if (mem) return mem;
      let ids = null;
      try {
        const raw = storage && storage.getItem(WL_KEY);
        if (raw) { const v = JSON.parse(raw); if (Array.isArray(v)) ids = v.filter(x => typeof x === "string"); }
      } catch (e) { ids = null; }
      if (!D.ready) return ids || [];
      mem = ids || D.defaultWatchlist();
      return mem;
    }
    function write(ids) {
      mem = ids;
      try { if (storage) storage.setItem(WL_KEY, JSON.stringify(ids)); } catch (e) { /* memory only */ }
    }
    return {
      ids: () => read().filter(id => D.byId[id]),
      has: id => read().indexOf(id) >= 0,
      add(id) { if (!D.byId[id] || read().indexOf(id) >= 0) return false; write(read().concat([id])); return true; },
      remove(id) { if (read().indexOf(id) < 0) return false; write(read().filter(x => x !== id)); return true; },
      toggle(id) { return this.has(id) ? (this.remove(id), false) : (this.add(id), true); },
      reset() { write(D.defaultWatchlist()); }
    };
  }
  D.makeWatchlist = makeWatchlist;

  function browserStorage() {
    try { const s = root.localStorage; s && s.getItem(WL_KEY); return s || null; } catch (e) { return null; }
  }
  D.watchlist = makeWatchlist(browserStorage());

  CIV.data = D;
})(typeof window !== "undefined" ? window : globalThis);
