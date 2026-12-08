const test = require("node:test");
const assert = require("node:assert/strict");

const {
  createSecureSocketDelivery,
} = require("./secureSocketDelivery");

function fixture() {
  const state = {
    revoked: false,
    eventDenied: false,
    failEnumeration: false,
    failEventAuthorization: false,
    revokeDuringAuthorization: false,
    events: [],
    disconnected: false,
    roomChecks: 0,
    eventChecks: 0,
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

    rooms: new Set([
      "runner:101",
      "run:501",
    ]),

    emit(event, payload) {
      state.events.push({ event, payload });
    },

    async leave(room) {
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
      state.roomChecks += 1;

      if (
        !identity ||
        state.revoked ||
        identity.exp <= Date.now() / 1000
      ) {
        return null;
      }

      return `${kind}:${id}`;
    },
  };

  const eventAuthorization = {
    async authorize() {
      state.eventChecks += 1;

      if (state.failEventAuthorization) {
        throw new Error("Synthetic database failure");
      }

      if (state.revokeDuringAuthorization) {
        state.revoked = true;
      }

      return !state.eventDenied;
    },
  };

  const delivery = createSecureSocketDelivery({
    io,
    authorization,
    eventAuthorization,
  });

  return { state, socket, delivery };
}

function runPayload() {
  return {
    run: {
      id: 501,
      status: "assigned",
      assignedRunnerId: 101,
      deliveryPin: "synthetic-private-pin",
      paymentIntentId: "synthetic-private-payment",
      receiptImageUrl: "synthetic-private-receipt",
    },
  };
}

function offerPayload() {
  return {
    run: {
      id: 501,
      status: "open",
      item: "Synthetic errand",
      deliveryPin: "synthetic-private-pin",
    },
    offer: {
      id: 701,
      runId: 501,
      runnerId: 101,
      status: "pending",
    },
  };
}

test("invalid delivery configuration fails closed", () => {
  assert.throws(
    () => createSecureSocketDelivery({}),
    /Invalid secure delivery configuration/
  );
});

test("authorized run update passes all security layers", async () => {
  const f = fixture();

  assert.deepEqual(
    await f.delivery.deliver(
      "runner:101",
      "run.updated",
      runPayload()
    ),
    { delivered: 1, denied: 0 }
  );

  assert.equal(f.state.roomChecks, 2);
  assert.equal(f.state.eventChecks, 1);
});

test("shared run update excludes sensitive fields", async () => {
  const f = fixture();

  await f.delivery.deliver(
    "run:501",
    "run.updated",
    runPayload()
  );

  assert.deepEqual(
    f.state.events[0].payload,
    {
      run: {
        id: 501,
        status: "assigned",
        assignedRunnerId: 101,
      },
    }
  );
});

test("authorized pending offer preserves dashboard contract", async () => {
  const f = fixture();

  await f.delivery.deliver(
    "runner:101",
    "run.offer",
    offerPayload()
  );

  assert.equal(
    f.state.events[0].payload.offer.id,
    701
  );

  assert.equal(
    f.state.events[0].payload.run.offerId,
    701
  );

  assert.equal(
    Object.hasOwn(
      f.state.events[0].payload.run,
      "deliveryPin"
    ),
    false
  );
});

test("persisted offer denial suppresses delivery", async () => {
  const f = fixture();
  f.state.eventDenied = true;

  await f.delivery.deliver(
    "runner:101",
    "run.offer",
    offerPayload()
  );

  assert.equal(f.state.events.length, 0);
});

test("revoked socket is disconnected before delivery", async () => {
  const f = fixture();
  f.state.revoked = true;

  await f.delivery.deliver(
    "runner:101",
    "run.updated",
    runPayload()
  );

  assert.equal(f.state.events.length, 0);
  assert.equal(f.state.disconnected, true);
});

test("revocation during event authorization is detected", async () => {
  const f = fixture();
  f.state.revokeDuringAuthorization = true;

  await f.delivery.deliver(
    "runner:101",
    "run.updated",
    runPayload()
  );

  assert.equal(f.state.events.length, 0);
  assert.equal(f.state.disconnected, true);
  assert.equal(f.state.roomChecks, 2);
});

test("reassignment denial suppresses private run updates", async () => {
  const f = fixture();
  f.state.eventDenied = true;

  await f.delivery.deliver(
    "run:501",
    "run.updated",
    runPayload()
  );

  assert.equal(f.state.events.length, 0);
});

test("expired connection receives no event", async () => {
  const f = fixture();
  f.socket.data.identity.exp = 1;

  await f.delivery.deliver(
    "runner:101",
    "run.updated",
    runPayload()
  );

  assert.equal(f.state.events.length, 0);
});

test("event authorization failure suppresses delivery", async () => {
  const f = fixture();
  f.state.failEventAuthorization = true;

  await f.delivery.deliver(
    "runner:101",
    "run.updated",
    runPayload()
  );

  assert.equal(f.state.events.length, 0);
});

test("room enumeration failure suppresses delivery", async () => {
  const f = fixture();
  f.state.failEnumeration = true;

  await f.delivery.deliver(
    "runner:101",
    "run.updated",
    runPayload()
  );

  assert.equal(f.state.events.length, 0);
});

test("shared room run identifier must match payload", async () => {
  const f = fixture();

  await f.delivery.deliver(
    "run:501",
    "run.updated",
    { run: { id: 502 } }
  );

  assert.equal(f.state.events.length, 0);
});

test("global location and status broadcasts are denied", async () => {
  const f = fixture();

  for (const event of [
    "runner.location",
    "runner.status",
  ]) {
    await f.delivery.deliver(
      "runner:101",
      event,
      { runnerId: 101 }
    );
  }

  assert.equal(f.state.events.length, 0);
});

test("targeted location notification remains supported", async () => {
  const f = fixture();

  await f.delivery.deliver(
    "runner:101",
    "runner.location.updated",
    {
      runnerId: 101,
      lat: 10,
      lng: 20,
      privateField: "synthetic-private-value",
    }
  );

  assert.deepEqual(
    f.state.events[0].payload,
    {
      runnerId: 101,
      lat: 10,
      lng: 20,
    }
  );
});

test("targeted status notification remains supported", async () => {
  const f = fixture();

  await f.delivery.deliver(
    "runner:101",
    "runner.status.updated",
    {
      runnerId: 101,
      online: true,
      status: "online",
    }
  );

  assert.equal(f.state.events.length, 1);
});

test("offer removal notification preserves existing contract", async () => {
  const f = fixture();

  await f.delivery.deliver(
    "runner:101",
    "run.unavailable",
    {
      runId: 501,
      offerId: 701,
      reason: "You passed on this run",
      deliveryPin: "synthetic-private-pin",
    }
  );

  assert.deepEqual(
    f.state.events[0].payload,
    {
      runId: 501,
      offerId: 701,
      reason: "You passed on this run",
    }
  );
});

test("minimal run notification excludes sensitive fields", async () => {
  const f = fixture();

  await f.delivery.deliver(
    "run:501",
    "run.completed",
    {
      runId: 501,
      runnerId: 101,
      deliveryPin: "synthetic-private-pin",
    }
  );

  assert.deepEqual(
    f.state.events[0].payload,
    { runId: 501, runnerId: 101 }
  );
});

test("unknown event is never delivered", async () => {
  const f = fixture();

  await f.delivery.deliver(
    "run:501",
    "unknown.event",
    { runId: 501 }
  );

  assert.equal(f.state.events.length, 0);
});

test("offer cannot be delivered through a shared run room", async () => {
  const f = fixture();

  await f.delivery.deliver(
    "run:501",
    "run.offer",
    offerPayload()
  );

  assert.equal(f.state.events.length, 0);
});

test("location cannot be delivered through a shared run room", async () => {
  const f = fixture();

  await f.delivery.deliver(
    "run:501",
    "runner.location.updated",
    {
      runnerId: 101,
      lat: 10,
      lng: 20,
    }
  );

  assert.equal(f.state.events.length, 0);
});

test("route emitter exposes no unrestricted broadcast", () => {
  const {
    createSecureSocketEmitter,
  } = require("./secureSocketDelivery");

  const emitter = createSecureSocketEmitter({
    deliver: async () => ({ delivered: 1 }),
  });

  assert.equal(typeof emitter.to, "function");
  assert.equal(emitter.emit, undefined);
  assert.equal(emitter.sockets, undefined);
  assert.equal(emitter.in, undefined);
});

test("route emitter delegates to secure delivery", async () => {
  const {
    createSecureSocketEmitter,
  } = require("./secureSocketDelivery");

  const calls = [];

  const emitter = createSecureSocketEmitter({
    async deliver(room, event, payload) {
      calls.push({ room, event, payload });
      return { delivered: 1, denied: 0 };
    },
  });

  const result = await emitter
    .to("runner:101")
    .emit("run.updated", { run: { id: 501 } });

  assert.equal(result.delivered, 1);

  assert.deepEqual(calls, [{
    room: "runner:101",
    event: "run.updated",
    payload: { run: { id: 501 } },
  }]);
});

test("route emitter preserves same-room event ordering", async () => {
  const {
    createSecureSocketEmitter,
  } = require("./secureSocketDelivery");

  const order = [];

  let release;

  const firstGate = new Promise((resolve) => {
    release = resolve;
  });

  const emitter = createSecureSocketEmitter({
    async deliver(room, event) {
      order.push(`start:${event}`);

      if (event === "run.updated") {
        await firstGate;
      }

      order.push(`end:${event}`);
      return { delivered: 1 };
    },
  });

  const first = emitter.to("runner:101")
    .emit("run.updated", {});

  const second = emitter.to("runner:101")
    .emit("run.offer", {});

  release();

  await Promise.all([first, second]);

  assert.deepEqual(order, [
    "start:run.updated",
    "end:run.updated",
    "start:run.offer",
    "end:run.offer",
  ]);
});

test("delivery rejection does not break subsequent events", async () => {
  const {
    createSecureSocketEmitter,
  } = require("./secureSocketDelivery");

  const emitter = createSecureSocketEmitter({
    async deliver(room, event) {
      if (event === "run.updated") {
        throw new Error("Synthetic delivery failure");
      }

      return { delivered: 1, denied: 0 };
    },
  });

  const first = emitter.to("runner:101")
    .emit("run.updated", {});

  const second = emitter.to("runner:101")
    .emit("run.offer", {});

  assert.equal((await first).failed, true);
  assert.equal((await second).delivered, 1);
});

test("server exposes secure emitter rather than raw Socket.IO", () => {
  const fs = require("node:fs");
  const path = require("node:path");

  const source = fs.readFileSync(
    path.join(__dirname, "../server.js"),
    "utf8"
  );

  assert.doesNotMatch(
    source,
    /app\.set\(\s*["']io["']\s*,\s*io\s*\)/
  );

  assert.match(
    source,
    /app\.set\(\s*["']io["']\s*,\s*createSecureSocketEmitter\(secureSocketDelivery\)/
  );

  assert.match(
    source,
    /createSocketEventAuthorization\(\{\s*prisma\s*\}\)/
  );
});
