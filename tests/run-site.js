// Runs the site test suite in Node by loading site/js scripts into one vm context.
// Usage: node tests/run-site.js
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..");
const JS = path.join(ROOT, "site/js");

function listDir(rel, ext) {
  const dir = path.join(ROOT, rel);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(f => f.endsWith(ext)).sort().map(f => rel + "/" + f);
}

// Fixed load order: core helpers → reports → pages → harness → tests.
const APP_FILES = ["ui.js", "score.js", "narrative.js", "data.js", "router.js"]
  .map(f => "site/js/" + f)
  .concat(listDir("site/js/reports", ".js"))
  .concat(listDir("site/js/pages", ".js"));
const TEST_FILES = ["tests/harness.js"].concat(listDir("tests/site", ".test.js"));

const context = { console, setTimeout, clearTimeout, AbortController };
context.window = context;
context.CIV_FIXTURE = JSON.parse(fs.readFileSync(path.join(ROOT, "tests/site/fixture.json"), "utf8"));
vm.createContext(context);

for (const file of APP_FILES.concat(TEST_FILES)) {
  const full = path.join(ROOT, file);
  if (!fs.existsSync(full)) continue; // files not built yet are skipped; their tests will fail
  vm.runInContext(fs.readFileSync(full, "utf8"), context, { filename: file });
}

context.T.run().then(results => {
  let failed = 0;
  for (const r of results) {
    if (r.ok) console.log("PASS  " + r.name);
    else { failed++; console.log("FAIL  " + r.name + "\n      " + r.error); }
  }
  console.log("\n" + (results.length - failed) + " passed, " + failed + " failed");
  process.exit(failed ? 1 : 0);
});
