const test = require("node:test");
const assert = require("node:assert/strict");

const {
  createSocketEventDelivery,
} = require("./socketEventDelivery");

function fixture() {
  const state = {
    revoked: false,
    ownershipChanged: false,
    failDatabase: false,
    failEnumeration: false,
    events: [],
    disconnected: false,
    leftRooms: [],
    authorizationCalls: 0,
  };

  const socket = {
    data: {
      identity: {
        id: 101,
        role: "runner",
        sessionVersion: 3,
        exp: Math.floor(Date.now() / 1000) + 3600,
      },
    },

    rooms: new Set(["run:501"]),

    emit(event, payload) {
      state.events.push({ event, payload });
    },

    async leave(room) {
      state.leftRooms.push(room);
      this.rooms.delete(room);
    },

    disconnect() {
      state.disconnected = true;
      this.rooms.clear();
    },
  };

  const io = {
    in(room) {
      return {
        async fetchSockets() {
          if (state.failEnumeration) {
            throw new Error("Synthetic enumeration failure");
          }

          return socket.rooms.has(room) ? [socket] : [];
        },
      };
    },
  };

  const authorization = {
    async authorizeRoom(identity, kind, id) {
      state.authorizationCalls += 1;

      if (state.failDatabase) {
        throw new Error("Synthetic database failure");
      }

      if (
        !identity ||
        state.revoked ||
        state.ownershipChanged ||
        identity.exp <= Date.now() / 1000
      ) {
        return null;
      }

      return kind === "run" && id === 501
        ? "run:501"
        : null;
    },
  };

  const delivery = createSocketEventDelivery({
    io,
    authorization,
  });

  return { state, socket, delivery };
}

test("invalid configuration fails closed", () => {
  assert.throws(
    () => createSocketEventDelivery({}),
    /Invalid event delivery configuration/
  );
});

test("authorized recipient receives minimal notification", async () => {
  const f = fixture();

  assert.deepEqual(
    await f.delivery.deliver(
      "run:501",
      "run.completed",
      { runId: 501, runnerId: 101 }
    ),
    { delivered: 1, denied: 0 }
  );

  assert.equal(f.state.events.length, 1);
  assert.equal(f.state.authorizationCalls, 1);
});

test("unapproved payload fields are excluded", async () => {
  const f = fixture();

  await f.delivery.deliver(
    "run:501",
    "run.completed",
    {
      runId: 501,
      runnerId: 101,
      deliveryPin: "synthetic-pin",
      paymentIntentId: "synthetic-payment",
      receiptImageUrl: "synthetic-receipt",
      nested: { private: true },
    }
  );

  assert.deepEqual(
    f.state.events[0].payload,
    { runId: 501, runnerId: 101 }
  );
});

test("nested objects in allowed fields are rejected", async () => {
  const f = fixture();

  await f.delivery.deliver(
    "run:501",
    "run.completed",
    {
      runId: 501,
      runnerId: { unexpected: "synthetic-value" },
    }
  );

  assert.deepEqual(
    f.state.events[0].payload,
    { runId: 501 }
  );
});

test("revoked existing session receives no event", async () => {
  const f = fixture();

  stateChange(f, "revoked");

  assert.deepEqual(
    await f.delivery.deliver(
      "run:501",
      "run.completed",
      { runId: 501 }
    ),
    { delivered: 0, denied: 1 }
  );

  assert.equal(f.state.events.length, 0);
  assert.equal(f.state.disconnected, true);
  assert.deepEqual(f.state.leftRooms, ["run:501"]);
});

function stateChange(f, key) {
  f.state[key] = true;
}

test("obsolete run membership receives no event", async () => {
  const f = fixture();

  stateChange(f, "ownershipChanged");

  await f.delivery.deliver(
    "run:501",
    "run.completed",
    { runId: 501 }
  );

  assert.equal(f.state.events.length, 0);
  assert.equal(f.state.disconnected, true);
});

test("expired connected identity receives no event", async () => {
  const f = fixture();

  f.socket.data.identity.exp = 1;

  await f.delivery.deliver(
    "run:501",
    "run.completed",
    { runId: 501 }
  );

  assert.equal(f.state.events.length, 0);
  assert.equal(f.state.disconnected, true);
});

test("database validation failure denies delivery", async () => {
  const f = fixture();

  stateChange(f, "failDatabase");

  await f.delivery.deliver(
    "run:501",
    "run.completed",
    { runId: 501 }
  );

  assert.equal(f.state.events.length, 0);
  assert.equal(f.state.disconnected, true);
});

test("unknown event type is not delivered", async () => {
  const f = fixture();

  await f.delivery.deliver(
    "run:501",
    "unknown.event",
    { runId: 501 }
  );

  assert.equal(f.state.events.length, 0);
});

test("invalid room identifiers fail closed", async () => {
  const f = fixture();

  for (const room of [
    "",
    "run:0",
    "run:-1",
    "run:1.5",
    "unknown:501",
  ]) {
    await f.delivery.deliver(
      room,
      "run.completed",
      { runId: 501 }
    );
  }

  assert.equal(f.state.events.length, 0);
  assert.equal(f.state.authorizationCalls, 0);
});

test("room and event run identifiers must agree", async () => {
  const f = fixture();

  await f.delivery.deliver(
    "run:501",
    "run.completed",
    { runId: 502 }
  );

  assert.equal(f.state.events.length, 0);
});

test("room enumeration failure suppresses delivery", async () => {
  const f = fixture();

  stateChange(f, "failEnumeration");

  await f.delivery.deliver(
    "run:501",
    "run.completed",
    { runId: 501 }
  );

  assert.equal(f.state.events.length, 0);
});

test("authorization is repeated for every event", async () => {
  const f = fixture();

  await f.delivery.deliver(
    "run:501",
    "run.completed",
    { runId: 501 }
  );

  stateChange(f, "revoked");

  await f.delivery.deliver(
    "run:501",
    "run.completed",
    { runId: 501 }
  );

  assert.equal(f.state.events.length, 1);
  assert.equal(f.state.authorizationCalls, 2);
});

test("full run payload is not implicitly enabled", async () => {
  const f = fixture();

  await f.delivery.deliver(
    "run:501",
    "run.updated",
    { run: { id: 501 } }
  );

  assert.equal(f.state.events.length, 0);
});
