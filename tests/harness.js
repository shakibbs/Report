(function (root) {
  const tests = [];

  function test(name, fn) {
    tests.push({ name, fn });
  }

  function assert(condition, message) {
    if (!condition) throw new Error(message || "assertion failed");
  }

  function assertEqual(actual, expected, message) {
    if (actual !== expected) {
      throw new Error((message ? message + ": " : "") +
        "expected " + JSON.stringify(expected) + ", got " + JSON.stringify(actual));
    }
  }

  async function run() {
    const results = [];
    for (const t of tests) {
      try {
        await t.fn();
        results.push({ name: t.name, ok: true });
      } catch (e) {
        results.push({ name: t.name, ok: false, error: e && e.message ? e.message : String(e) });
      }
    }
    return results;
  }

  root.T = { test, assert, assertEqual, run };
})(window);
