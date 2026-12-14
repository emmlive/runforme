import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const dashboardPath = path.resolve("src", "Dashboard.jsx");
const dashboardSource = readFileSync(dashboardPath, "utf8");

function getFetchRunsSlice() {
  const startMarker = "const fetchRuns = useCallback(async () => {";
  // Match the callback's own closing dependency list, not a fixed list of identifiers.
  const endPattern = /^ {2}\},\s*\[([^\]\r\n]*)\]\);/m;

  const start = dashboardSource.indexOf(startMarker);

  assert.notEqual(
    start,
    -1,
    "Dashboard must retain the canonical fetchRuns requester read function"
  );

  const body = dashboardSource.slice(start);
  const end = endPattern.exec(body);
  assert.ok(end, "Dashboard fetchRuns must retain its callback boundary");
  const dependencies = end[1].split(",").map(value => value.trim());
  assert.ok(dependencies.includes("token"), "Dashboard fetchRuns must depend on token");
  assert.ok(dependencies.includes("showError"), "Dashboard fetchRuns must depend on its stable error callback");
  return body.slice(0, end.index + end[0].length);
}

test("requester read failures use the shared safe transient-failure classifier", () => {
  assert.match(
    dashboardSource,
    /import\s*\{\s*classifyTransientFailure\s*\}\s*from\s*["']\.\/lib\/transientFailure\.js["']/,
    "Dashboard must import the shared transient-failure classifier"
  );

  const fetchRuns = getFetchRunsSlice();

  assert.match(
    fetchRuns,
    /fetch\(\s*`\$\{API_URL\}\/api\/runs`/,
    "fetchRuns must remain the canonical read-only GET /api/runs path"
  );

  assert.match(
    fetchRuns,
    /const\s+failure\s*=\s*classifyTransientFailure\(err\)/,
    "fetchRuns must classify the caught read failure"
  );

  assert.match(
    fetchRuns,
    /showError\(\s*failure\.message\s*\)/,
    "fetchRuns must show only the classifier safe message"
  );

  assert.doesNotMatch(
    fetchRuns,
    /showError\(\s*err\.message/,
    "fetchRuns must not expose the raw caught error message"
  );
});

test("requester read retry remains explicit and reuses fetchRuns", () => {
  assert.match(
    dashboardSource,
    /onClick=\{fetchRuns\}/,
    "desktop requester refresh must explicitly retry through fetchRuns"
  );

  assert.match(
    dashboardSource,
    /onRefresh=\{fetchRuns\}/,
    "mobile requester refresh must explicitly retry through fetchRuns"
  );

  assert.match(
    dashboardSource,
    /setInterval\(fetchRuns,\s*8000\)/,
    "existing polling behavior must remain unchanged"
  );
});

test("requester mutation call sites are not converted into automatic retries", () => {
  const postMatches =
    dashboardSource.match(/method:\s*["']POST["']/g) || [];

  assert.equal(
    postMatches.length,
    4,
    "the existing four requester POST mutation call sites must remain unchanged"
  );

  const fetchRuns = getFetchRunsSlice();

  assert.doesNotMatch(
    fetchRuns,
    /method:\s*["']POST["']/,
    "fetchRuns must remain read-only"
  );
});