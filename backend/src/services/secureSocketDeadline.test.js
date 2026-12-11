const test = require("node:test");
const assert = require("node:assert/strict");

const {
  createSecureSocketDelivery,
  createSecureSocketEmitter,
} = require("./secureSocketDelivery");

test("stalled delivery releases queue ordering but retains capacity", async () => {
  let release;
  let calls = 0;
  const reports = [];

  const gate = new Promise((resolve) => {
    release = resolve;
  });

  const emitter = createSecureSocketEmitter({
    async deliver() {
      calls += 1;

      if (calls === 1) {
        await gate;
      }

      return { delivered: 1, denied: 0 };
    },
  }, {
    deliveryTimeoutMs: 25,
    maxPendingPerRoom: 2,
    maxPendingTotal: 2,
    reportFailure: (code) => reports.push(code),
  });

  const room = emitter.to("runner:101");

  try {
    const first = await room.emit("run.updated", {});

    assert.equal(first.failed, true);
    assert.deepEqual(reports, ["delivery_timeout"]);

    const second = await room.emit("run.updated", {});

    assert.equal(second.delivered, 1);
    assert.equal(calls, 2);
  } finally {
    release();
  }
});

test("late room enumeration cannot transmit an expired event", async () => {
  let release;
  let emits = 0;
  let authorizations = 0;

  const gate = new Promise((resolve) => {
    release = resolve;
  });

  const socket = {
    data: {
      identity: {
        id: 101,
        role: "runner",
        exp: Date.now() / 1000 + 3600,
      },
    },
    rooms: new Set(["runner:101"]),
    emit() { emits += 1; },
    leave() {},
    disconnect() {},
  };

  const delivery = createSecureSocketDelivery({
    io: {
      in() {
        return {
          async fetchSockets() {
            await gate;
            return [socket];
          },
        };
      },
    },
    authorization: {
      async authorizeRoom() {
        authorizations += 1;
        return "runner:101";
      },
    },
    eventAuthorization: {
      async authorize() { return true; },
    },
  });

  const emitter = createSecureSocketEmitter(delivery, {
    deliveryTimeoutMs: 25,
    reportFailure() {},
  });

  try {
    const result = await emitter
      .to("runner:101")
      .emit("runner.status.updated", {
        runnerId: 101,
        isOnline: true,
      });

    assert.equal(result.failed, true);
  } finally {
    release();
  }

  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(authorizations, 0);
  assert.equal(emits, 0);
});

test("unfinished timed-out operation remains globally bounded", async () => {
  let release;
  let calls = 0;

  const gate = new Promise((resolve) => {
    release = resolve;
  });

  const emitter = createSecureSocketEmitter({
    async deliver() {
      calls += 1;
      await gate;
      return { delivered: 1 };
    },
  }, {
    deliveryTimeoutMs: 25,
    maxPendingTotal: 1,
    reportFailure() {},
  });

  try {
    const first = await emitter
      .to("runner:101")
      .emit("run.updated", {});

    assert.equal(first.failed, true);

    const next = await emitter
      .to("runner:102")
      .emit("run.updated", {});

    assert.equal(next.failed, true);
    assert.equal(calls, 1);
  } finally {
    release();
  }
});

test("invalid delivery deadlines fail closed", () => {
  for (const timeout of [0, -1, Infinity, 60001]) {
    assert.throws(() =>
      createSecureSocketEmitter(
        { deliver() {} },
        { deliveryTimeoutMs: timeout }
      )
    );
  }
});
