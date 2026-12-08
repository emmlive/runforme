import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(
  new URL("./RunnerDashboard.jsx", import.meta.url),
  "utf8"
);

const match = source.match(
  /^ {2}async function fetchRuns\(\) \{[\s\S]*?^ {2}\}/m
);

assert.ok(match);

function fixture() {
  const generation = { current: 0 };
  const requests = [];

  const state = {
    runs: [],
    error: null,
    loading: false,
  };

  const fetchRuns = vm.runInNewContext(
    `(${match[0].trim()})`,
    {
      runsRequestGenerationRef: generation,

      apiRequest(endpoint) {
        assert.equal(endpoint, "/api/runs");

        return new Promise((resolve, reject) => {
          requests.push({ resolve, reject });
        });
      },

      setRuns(update) {
        state.runs =
          typeof update === "function"
            ? update(state.runs)
            : update;
      },

      setRunsError(value) {
        state.error = value;
      },

      setRunsLoading(value) {
        state.loading = value;
      },

      classifyTransientFailure() {
        return { message: "Synthetic read failure" };
      },

      console: {
        error() {},
      },
    }
  );

  function response(status) {
    return {
      success: true,
      runs: [{ id: 501, status }],
    };
  }

  return {
    generation,
    requests,
    state,
    fetchRuns,
    response,
  };
}

test("newer HTTP response cannot be overwritten by older response", async () => {
  const f = fixture();

  const older = f.fetchRuns();
  const newer = f.fetchRuns();

  f.requests[1].resolve(f.response("assigned"));

  await newer;

  f.requests[0].resolve(f.response("open"));

  await older;

  assert.equal(f.state.runs[0].status, "assigned");
  assert.equal(f.state.error, null);
  assert.equal(f.state.loading, false);
});

test("older request cannot clear newer loading state", async () => {
  const f = fixture();

  const older = f.fetchRuns();
  const newer = f.fetchRuns();

  f.requests[0].resolve(f.response("open"));

  await older;

  assert.equal(f.state.loading, true);
  assert.equal(f.state.runs.length, 0);

  f.requests[1].resolve(f.response("assigned"));

  await newer;

  assert.equal(f.state.loading, false);
  assert.equal(f.state.runs[0].status, "assigned");
});

test("stale request failure cannot overwrite successful state", async () => {
  const f = fixture();

  const older = f.fetchRuns();
  const newer = f.fetchRuns();

  f.requests[1].resolve(f.response("completed"));

  await newer;

  f.requests[0].reject(
    new Error("Synthetic stale failure")
  );

  await older;

  assert.equal(f.state.error, null);
  assert.equal(f.state.runs[0].status, "completed");
});

test("invalidated request cannot populate dashboard state", async () => {
  const f = fixture();

  const pending = f.fetchRuns();

  f.generation.current += 1;

  f.requests[0].resolve(f.response("assigned"));

  await pending;

  assert.equal(f.state.runs.length, 0);
  assert.equal(f.state.error, null);
});

test("current HTTP failure retains safe error handling", async () => {
  const f = fixture();

  const pending = f.fetchRuns();

  f.requests[0].reject(
    new Error("Synthetic current failure")
  );

  await pending;

  assert.equal(
    f.state.error,
    "Synthetic read failure"
  );

  assert.equal(f.state.loading, false);
});

test("current successful response preserves completed history", async () => {
  const f = fixture();

  const pending = f.fetchRuns();

  f.requests[0].resolve({
    success: true,
    runs: [
      { id: 501, status: "completed" },
      { id: 502, status: "open" },
      { id: 503, status: "cancelled" },
    ],
  });

  await pending;

  assert.equal(f.state.runs.length, 2);
  assert.equal(f.state.runs[0].status, "completed");
  assert.equal(f.state.runs[1].status, "open");
});

test("dashboard cleanup invalidates outstanding read generation", () => {
  assert.match(
    source,
    /disposed = true;\s*runsRequestGenerationRef\.current \+= 1;/
  );
});
