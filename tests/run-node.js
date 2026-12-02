// Runs the browser test suite in Node by loading every script into one vm context.
// Usage: node tests/run-node.js
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..");

// Load order matters: data → engine → templates → render → test harness → tests.
const APP_FILES = [
  "data/companies.js",
  "engine/score.js",
  "engine/claude.js",
  "templates/common.js",
  "templates/snapshot.js",
  "templates/case-assessment.js",
  "templates/signal-card.js",
  "templates/pe-memo.js",
  "engine/render.js"
];
const TEST_FILES = ["tests/harness.js", "tests/helpers.js"].concat(
  fs.readdirSync(path.join(ROOT, "tests"))
    .filter(f => f.endsWith(".test.js"))
    .sort()
    .map(f => "tests/" + f)
);

const context = { console, setTimeout, clearTimeout, AbortController };
context.window = context;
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
