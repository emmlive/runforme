import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(
  new URL("./RunnerDashboard.jsx", import.meta.url),
  "utf8"
);

const start = source.indexOf(
  "const scheduleAuthorizedRefresh ="
);

const end = source.indexOf(
  "// CLEANUP STALE RUNS",
  start
);

assert.ok(start >= 0 && end > start);

const socketBlock = source.slice(start, end);

test("runner room registration requires acknowledgement", () => {
  assert.match(
    socketBlock,
    /socket\.timeout\(5000\)\.emit\(\s*"join\.runner"/
  );
});

test("failed room registration does not schedule refresh", () => {
  assert.match(
    socketBlock,
    /result\?\.ok !== true/
  );

  assert.match(
    socketBlock,
    /!socket\.connected/
  );
});

test("successful room registration schedules HTTP refresh", () => {
  const connect = socketBlock.slice(
    socketBlock.indexOf("const handleSocketConnect"),
    socketBlock.indexOf("const handleRunOffer")
  );

  assert.match(
    connect,
    /scheduleAuthorizedRefresh\(\)/
  );
});

test("refresh uses existing authorized fetchRuns function", () => {
  assert.match(
    socketBlock,
    /await fetchRuns\(\)/
  );
});

test("refresh requests are coalesced", () => {
  assert.match(
    socketBlock,
    /refreshInFlight \|\| refreshTimer !== null/
  );

  assert.match(
    socketBlock,
    /\}, 250\)/
  );
});

test("pending refresh is retained during an active refresh", () => {
  assert.match(
    socketBlock,
    /if \(!disposed && refreshPending\)/
  );
});

test("incoming offer schedules authorized refresh", () => {
  const handler = socketBlock.slice(
    socketBlock.indexOf("const handleRunOffer"),
    socketBlock.indexOf("const handleRunUpdated")
  );

  assert.match(
    handler,
    /scheduleAuthorizedRefresh\(\)/
  );
});

test("run update schedules authorized refresh", () => {
  const handler = socketBlock.slice(
    socketBlock.indexOf("const handleRunUpdated"),
    socketBlock.indexOf("const handleRunUnavailable")
  );

  assert.match(
    handler,
    /scheduleAuthorizedRefresh\(\)/
  );
});

test("existing offer identifier is preserved on updates", () => {
  assert.match(
    socketBlock,
    /offerId: r\.offerId/
  );
});

test("cleanup cancels pending refresh and disconnects socket", () => {
  assert.match(socketBlock, /disposed = true/);

  assert.match(
    socketBlock,
    /clearTimeout\(refreshTimer\)/
  );

  assert.match(
    socketBlock,
    /socket\.off\("connect", handleSocketConnect\)/
  );

  assert.match(
    socketBlock,
    /socket\.disconnect\(\)/
  );
});
