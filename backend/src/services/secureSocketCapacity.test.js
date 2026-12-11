const test = require("node:test");
const assert = require("node:assert/strict");

const {
  createSecureSocketEmitter,
} = require("./secureSocketDelivery");

function fixture(options = {}) {
  const reports = [];
  const calls = [];

  let release;

  const gate = new Promise((resolve) => {
    release = resolve;
  });

  const emitter = createSecureSocketEmitter(
    {
      async deliver(room, event) {
        calls.push({ room, event });

        await gate;

        return {
          delivered: 1,
          denied: 0,
        };
      },
    },
    {
      maxPendingPerRoom: 2,
      maxPendingTotal: 3,
      reportFailure: (code) => reports.push(code),
      ...options,
    }
  );

  return { emitter, reports, calls, release };
}

test("per-room queue capacity is enforced", async () => {
  const f = fixture();

  const room = f.emitter.to("runner:101");

  const first = room.emit("run.updated", {});
  const second = room.emit("run.updated", {});

  const rejected = await room.emit("run.updated", {});

  assert.equal(rejected.failed, true);
  assert.deepEqual(f.reports, ["queue_capacity"]);

  f.release();

  await Promise.all([first, second]);

  assert.equal(f.calls.length, 2);
});

test("total queue capacity is enforced across rooms", async () => {
  const f = fixture();

  const pending = [101, 102, 103].map((id) =>
    f.emitter.to(`runner:${id}`).emit("run.updated", {})
  );

  const rejected = await f.emitter
    .to("runner:104")
    .emit("run.updated", {});

  assert.equal(rejected.failed, true);
  assert.deepEqual(f.reports, ["queue_capacity"]);

  f.release();

  await Promise.all(pending);

  assert.equal(f.calls.length, 3);
});

test("completed delivery releases queue capacity", async () => {
  const f = fixture({
    maxPendingPerRoom: 1,
    maxPendingTotal: 1,
  });

  const first = f.emitter
    .to("runner:101")
    .emit("run.updated", {});

  f.release();
  await first;

  const second = await f.emitter
    .to("runner:101")
    .emit("run.updated", {});

  assert.equal(second.delivered, 1);
  assert.equal(f.calls.length, 2);
});

test("invalid room and unknown event never enter queue", async () => {
  const f = fixture();

  const invalidRoom = await f.emitter
    .to("global")
    .emit("run.updated", {});

  const invalidEvent = await f.emitter
    .to("runner:101")
    .emit("unknown.event", {});

  assert.equal(invalidRoom.failed, true);
  assert.equal(invalidEvent.failed, true);

  assert.equal(f.calls.length, 0);

  assert.deepEqual(f.reports, [
    "invalid_event",
    "invalid_event",
  ]);
});

test("delivery exception produces sanitized failure report", async () => {
  const reports = [];

  const emitter = createSecureSocketEmitter(
    {
      async deliver() {
        throw new Error("synthetic-private-detail");
      },
    },
    {
      reportFailure: (code) => reports.push(code),
    }
  );

  const result = await emitter
    .to("runner:101")
    .emit("run.updated", {
      deliveryPin: "synthetic-private-pin",
    });

  assert.equal(result.failed, true);

  assert.deepEqual(reports, [
    "delivery_failure",
  ]);
});

test("reporting failure does not interrupt cleanup", async () => {
  let calls = 0;

  const emitter = createSecureSocketEmitter(
    {
      async deliver() {
        calls += 1;
        throw new Error("Synthetic failure");
      },
    },
    {
      maxPendingTotal: 1,
      reportFailure() {
        throw new Error("Synthetic logger failure");
      },
    }
  );

  const room = emitter.to("runner:101");

  assert.equal(
    (await room.emit("run.updated", {})).failed,
    true
  );

  assert.equal(
    (await room.emit("run.updated", {})).failed,
    true
  );

  assert.equal(calls, 2);
});

test("invalid queue limits are rejected", () => {
  assert.throws(() =>
    createSecureSocketEmitter(
      { deliver() {} },
      { maxPendingTotal: 0 }
    )
  );

  assert.throws(() =>
    createSecureSocketEmitter(
      { deliver() {} },
      { maxPendingPerRoom: -1 }
    )
  );
});
