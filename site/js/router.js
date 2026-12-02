// Hash routes (spec §4). Pure parsing/building; DOM dispatch lives in js/app.js.
//   #/                      dashboard
//   #/companies?q=..&page=2 companies list (filters in the query part)
//   #/company/<id>          company page
//   #/report/<id>/<type>    report view
(function (root) {
  const CIV = root.CIV = root.CIV || {};

  function decode(s) {
    try { return decodeURIComponent(String(s).replace(/\+/g, " ")); } catch (e) { return String(s); }
  }

  function parseQuery(qs) {
    const q = {};
    String(qs || "").split("&").forEach(part => {
      if (!part) return;
      const i = part.indexOf("=");
      const k = decode(i < 0 ? part : part.slice(0, i)).trim();
      if (k) q[k] = decode(i < 0 ? "" : part.slice(i + 1));
    });
    return q;
  }

  function buildQuery(query) {
    const parts = [];
    Object.keys(query || {}).forEach(k => {
      const v = query[k];
      if (v == null || v === "") return;
      parts.push(encodeURIComponent(k) + "=" + encodeURIComponent(String(v)));
    });
    return parts.join("&");
  }

  function parse(hash) {
    let h = String(hash || "").replace(/^#/, "");
    let qs = "";
    const qi = h.indexOf("?");
    if (qi >= 0) { qs = h.slice(qi + 1); h = h.slice(0, qi); }
    const parts = h.split("/").filter(Boolean).map(decode);
    const query = parseQuery(qs);
    const route = { page: "notFound", id: null, type: null, query, path: "/" + parts.join("/") };
    if (parts.length === 0) route.page = "dashboard";
    else if (parts[0] === "companies" && parts.length === 1) route.page = "companies";
    else if (parts[0] === "company" && parts.length === 2) { route.page = "company"; route.id = parts[1]; }
    else if (parts[0] === "report" && (parts.length === 2 || parts.length === 3)) {
      route.page = "report"; route.id = parts[1]; route.type = parts[2] || "snapshot";
    }
    return route;
  }

  // href("/companies", {q:"bank"}) → "#/companies?q=bank"
  function href(path, query) {
    const qs = buildQuery(query);
    const p = String(path || "/").split("/").map(s => (s ? encodeURIComponent(s) : s)).join("/");
    return "#" + (p.charAt(0) === "/" ? p : "/" + p) + (qs ? "?" + qs : "");
  }

  CIV.router = { parse, parseQuery, buildQuery, href };
})(typeof window !== "undefined" ? window : globalThis);
