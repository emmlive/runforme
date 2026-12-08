const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const source = fs.readFileSync(
  path.join(__dirname, "runners.js"),
  "utf8"
);

test("runner status is not globally broadcast", () => {
  assert.doesNotMatch(
    source,
    /\bio\.emit\s*\(\s*["']runner\.status["']/
  );
});

test("runner location is not globally broadcast", () => {
  assert.doesNotMatch(
    source,
    /\bio\.emit\s*\(\s*["']runner\.location["']/
  );
});

test("targeted runner status notification is preserved", () => {
  assert.ok(
    source.includes(
      'io.to(`runner:${req.user.id}`).emit("runner.status.updated", payload)'
    )
  );
});

test("targeted runner location notification is preserved", () => {
  assert.ok(
    source.includes(
      'io.to(`runner:${req.user.id}`).emit("runner.location.updated", payload)'
    )
  );
});

test("runner offer notification is preserved", () => {
  assert.ok(
    source.includes(
      'io.to(`runner:${req.user.id}`).emit("run.offer"'
    )
  );
});
