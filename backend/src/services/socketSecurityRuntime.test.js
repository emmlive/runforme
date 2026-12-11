const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const crypto = require("node:crypto");
const jwt = require("jsonwebtoken");
const { Server } = require("socket.io");
const { io: createClient } = require("socket.io-client");

const {
  createSocketAuthorization,
} = require("./socketAuthorization");

const {
  createSocketJwtVerifier,
} = require("./socketJwtVerifier");

const {
  installSocketSecurityGateway,
} = require("./socketSecurityGateway");

async function fixture(t) {
  const secret = crypto.randomBytes(48).toString("hex");

  const users = new Map([
    [
      101,
      {
        id: 101,
        role: "runner",
        sessionVersion: 3,
        accountStatus: "active",
      },
    ],
    [
      102,
      {
        id: 102,
        role: "runner",
        sessionVersion: 3,
        accountStatus: "active",
      },
    ],
    [
      202,
      {
        id: 202,
        role: "requester",
        sessionVersion: 3,
        accountStatus: "active",
      },
    ],
  ]);

  const runs = new Map([
    [
      501,
      {
        id: 501,
        requesterId: 202,
        assignedRunnerId: 101,
      },
    ],
  ]);

  const authorization = createSocketAuthorization({
    verifyToken: createSocketJwtVerifier(secret),

    prisma: {
      user: {
        findUnique: async ({ where }) =>
          users.get(where.id) || null,
      },

      run: {
        findUnique: async ({ where }) =>
          runs.get(where.id) || null,
      },
    },
  });

  const server = http.createServer();
  const io = new Server(server);
  const clients = new Set();

  t.after(async () => {
    for (const client of clients) {
      client.disconnect();
    }

    await new Promise((resolve) => io.close(resolve));
  });

  installSocketSecurityGateway(io, authorization);

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  const url =
    `http://127.0.0.1:${server.address().port}`;

  function issueToken(userId, sessionVersion = 3) {
    return jwt.sign(
      { userId, sessionVersion },
      secret,
      {
        algorithm: "HS256",
        expiresIn: "1h",
      }
    );
  }

  function newClient(token) {
    const client = createClient(url, {
      transports: ["websocket"],
      autoConnect: false,
      reconnection: false,
      forceNew: true,
      timeout: 2000,
      auth: { token },
    });

    clients.add(client);

    return client;
  }

  function connect(client) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        cleanup();
        reject(new Error("Connection timeout"));
      }, 3000);

      function cleanup() {
        clearTimeout(timer);
        client.off("connect", onConnect);
        client.off("connect_error", onError);
      }

      function onConnect() {
        cleanup();
        resolve();
      }

      function onError(error) {
        cleanup();
        reject(error);
      }

      client.once("connect", onConnect);
      client.once("connect_error", onError);
      client.connect();
    });
  }

  function join(client, event, id) {
    return client.timeout(2000).emitWithAck(event, id);
  }

  return {
    io,
    users,
    runs,
    issueToken,
    newClient,
    connect,
    join,
  };
}

test("real socket rejects missing credential", async (t) => {
  const f = await fixture(t);

  await assert.rejects(
    f.connect(f.newClient()),
    /Unauthorized/
  );
});

test("real socket rejects invalid credential", async (t) => {
  const f = await fixture(t);

  await assert.rejects(
    f.connect(f.newClient("invalid")),
    /Unauthorized/
  );
});

test("authenticated runner joins own room", async (t) => {
  const f = await fixture(t);
  const client = f.newClient(f.issueToken(101));

  await f.connect(client);

  assert.deepEqual(
    await f.join(client, "join.runner", 101),
    { ok: true }
  );

  const members =
    await f.io.in("runner:101").fetchSockets();

  assert.equal(members.length, 1);
  assert.equal(members[0].id, client.id);
});

test("runner room access remains identity-bound", async (t) => {
  const f = await fixture(t);
  const client = f.newClient(f.issueToken(101));

  await f.connect(client);

  assert.deepEqual(
    await f.join(client, "join.runner", 102),
    { ok: false, error: "Unauthorized" }
  );

  const members =
    await f.io.in("runner:102").fetchSockets();

  assert.equal(members.length, 0);
});

test("runner cannot join requester room", async (t) => {
  const f = await fixture(t);
  const client = f.newClient(f.issueToken(101));

  await f.connect(client);

  assert.deepEqual(
    await f.join(client, "join.requester", 202),
    { ok: false, error: "Unauthorized" }
  );
});

test("assigned runner can join its run room", async (t) => {
  const f = await fixture(t);
  const client = f.newClient(f.issueToken(101));

  await f.connect(client);

  assert.deepEqual(
    await f.join(client, "join.run", 501),
    { ok: true }
  );
});

test("unassigned runner is denied run membership", async (t) => {
  const f = await fixture(t);
  const client = f.newClient(f.issueToken(102));

  await f.connect(client);

  assert.deepEqual(
    await f.join(client, "join.run", 501),
    { ok: false, error: "Unauthorized" }
  );
});

test("requester joins own requester and run rooms", async (t) => {
  const f = await fixture(t);
  const client = f.newClient(f.issueToken(202));

  await f.connect(client);

  assert.deepEqual(
    await f.join(client, "join.requester", 202),
    { ok: true }
  );

  assert.deepEqual(
    await f.join(client, "join.run", 501),
    { ok: true }
  );
});

test("stale session is rejected during handshake", async (t) => {
  const f = await fixture(t);

  await assert.rejects(
    f.connect(f.newClient(f.issueToken(101, 2))),
    /Unauthorized/
  );
});

test("revoked session cannot acquire additional rooms", async (t) => {
  const f = await fixture(t);
  const client = f.newClient(f.issueToken(101));

  await f.connect(client);

  f.users.get(101).sessionVersion += 1;

  assert.deepEqual(
    await f.join(client, "join.runner", 101),
    { ok: false, error: "Unauthorized" }
  );
});

test("disconnect and reconnect permit authorized room rejoin", async (t) => {
  const f = await fixture(t);
  const client = f.newClient(f.issueToken(101));

  await f.connect(client);

  assert.deepEqual(
    await f.join(client, "join.runner", 101),
    { ok: true }
  );

  const originalId = client.id;

  client.disconnect();

  await f.connect(client);

  assert.notEqual(client.id, originalId);

  assert.deepEqual(
    await f.join(client, "join.runner", 101),
    { ok: true }
  );

  const members =
    await f.io.in("runner:101").fetchSockets();

  assert.equal(members.length, 1);
  assert.equal(members[0].id, client.id);
});

test("revoked credential cannot reconnect", async (t) => {
  const f = await fixture(t);
  const client = f.newClient(f.issueToken(101));

  await f.connect(client);

  client.disconnect();

  f.users.get(101).sessionVersion += 1;

  await assert.rejects(
    f.connect(client),
    /Unauthorized/
  );
});

test("real secure emitter filters shared-room payload", async (t) => {
  const f = await fixture(t);

  const {
    createSecureSocketDelivery,
    createSecureSocketEmitter,
  } = require("./secureSocketDelivery");

  const {
    createSocketEventAuthorization,
  } = require("./socketEventAuthorization");

  const prisma = {
    user: {
      findUnique: async ({ where }) =>
        f.users.get(where.id) || null,
    },
    run: {
      findUnique: async ({ where }) =>
        f.runs.get(where.id) || null,
    },
    offer: {
      findUnique: async () => null,
    },
  };

  const authorization = createSocketAuthorization({
    verifyToken: () => {
      throw new Error("Not used by outbound authorization");
    },
    prisma,
  });

  const delivery = createSecureSocketDelivery({
    io: f.io,
    authorization,
    eventAuthorization:
      createSocketEventAuthorization({ prisma }),
  });

  const emitter = createSecureSocketEmitter(delivery);

  const client = f.newClient(f.issueToken(101));

  await f.connect(client);

  assert.deepEqual(
    await f.join(client, "join.run", 501),
    { ok: true }
  );

  const received = new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error("Secure event timeout"));
    }, 2000);

    client.once("run.updated", (payload) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });

  const result = await emitter
    .to("run:501")
    .emit("run.updated", {
      run: {
        id: 501,
        status: "assigned",
        assignedRunnerId: 101,
        deliveryPin: "synthetic-private-pin",
        paymentIntentId: "synthetic-private-payment",
      },
    });

  assert.equal(result.delivered, 1);

  assert.deepEqual(await received, {
    run: {
      id: 501,
      status: "assigned",
      assignedRunnerId: 101,
    },
  });

  let postRevocationEvents = 0;

  client.on("run.updated", () => {
    postRevocationEvents += 1;
  });

  f.users.get(101).sessionVersion += 1;

  const revoked = await emitter
    .to("run:501")
    .emit("run.updated", {
      run: { id: 501 },
    });

  assert.equal(revoked.delivered, 0);
  assert.equal(revoked.denied, 1);
  assert.equal(postRevocationEvents, 0);

  const members =
    await f.io.in("run:501").fetchSockets();

  assert.equal(members.length, 0);
});

function monitorFixture(f, options = {}) {
  const {
    installSocketSessionMonitor,
  } = require("./socketSecurityGateway");

  const authorization = createSocketAuthorization({
    verifyToken: () => {
      throw new Error("Not used by session monitor");
    },

    prisma: {
      user: {
        findUnique: async ({ where }) =>
          f.users.get(where.id) || null,
      },

      run: {
        findUnique: async ({ where }) =>
          f.runs.get(where.id) || null,
      },
    },
  });

  installSocketSessionMonitor(
    f.io,
    authorization,
    {
      intervalMs: 25,
      validationTimeoutMs: 500,
      ...options,
    }
  );
}

function waitForMonitorDisconnect(client) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      client.off("disconnect", onDisconnect);
      reject(new Error("Session revocation timeout"));
    }, 2000);

    function onDisconnect(reason) {
      clearTimeout(timer);
      resolve(reason);
    }

    client.once("disconnect", onDisconnect);
  });
}

test("idle revoked session is disconnected", async (t) => {
  const f = await fixture(t);

  monitorFixture(f);

  const client = f.newClient(f.issueToken(101));

  await f.connect(client);

  await f.join(client, "join.runner", 101);

  const disconnected =
    waitForMonitorDisconnect(client);

  f.users.get(101).sessionVersion += 1;

  assert.equal(
    await disconnected,
    "io server disconnect"
  );

  const members =
    await f.io.in("runner:101").fetchSockets();

  assert.equal(members.length, 0);
});

test("retired account loses idle socket access", async (t) => {
  const f = await fixture(t);

  monitorFixture(f);

  const client = f.newClient(f.issueToken(101));

  await f.connect(client);

  const disconnected =
    waitForMonitorDisconnect(client);

  f.users.get(101).accountStatus = "retired";

  assert.equal(
    await disconnected,
    "io server disconnect"
  );
});

test("changed run assignment revokes existing room membership", async (t) => {
  const f = await fixture(t);

  monitorFixture(f);

  const client = f.newClient(f.issueToken(101));

  await f.connect(client);

  assert.deepEqual(
    await f.join(client, "join.run", 501),
    { ok: true }
  );

  const disconnected =
    waitForMonitorDisconnect(client);

  f.runs.get(501).assignedRunnerId = 102;

  assert.equal(
    await disconnected,
    "io server disconnect"
  );

  const members =
    await f.io.in("run:501").fetchSockets();

  assert.equal(members.length, 0);
});

test("valid idle session remains connected", async (t) => {
  const f = await fixture(t);

  monitorFixture(f);

  const client = f.newClient(f.issueToken(101));

  await f.connect(client);

  await f.join(client, "join.runner", 101);

  await new Promise((resolve) =>
    setTimeout(resolve, 150)
  );

  assert.equal(client.connected, true);

  assert.deepEqual(
    await f.join(client, "join.runner", 101),
    { ok: true }
  );
});

test("expired connected session is disconnected", async (t) => {
  const f = await fixture(t);

  monitorFixture(f);

  const client = f.newClient(f.issueToken(101));

  await f.connect(client);

  const socket =
    f.io.sockets.sockets.get(client.id);

  assert.ok(socket);

  const disconnected =
    waitForMonitorDisconnect(client);

  socket.data.identity.exp =
    Math.floor(Date.now() / 1000) - 1;

  assert.equal(
    await disconnected,
    "io server disconnect"
  );
});

test("session validation failure disconnects idle socket", async (t) => {
  const f = await fixture(t);

  const {
    installSocketSessionMonitor,
  } = require("./socketSecurityGateway");

  installSocketSessionMonitor(
    f.io,
    {
      async authorizeRoom() {
        throw new Error("Synthetic validation failure");
      },
    },
    {
      intervalMs: 25,
      validationTimeoutMs: 500,
    }
  );

  const client = f.newClient(f.issueToken(101));

  await f.connect(client);

  assert.equal(
    await waitForMonitorDisconnect(client),
    "io server disconnect"
  );
});

test("stalled validation disconnects idle socket", async (t) => {
  const f = await fixture(t);

  const {
    installSocketSessionMonitor,
  } = require("./socketSecurityGateway");

  installSocketSessionMonitor(
    f.io,
    {
      authorizeRoom() {
        return new Promise(() => {});
      },
    },
    {
      intervalMs: 25,
      validationTimeoutMs: 50,
    }
  );

  const client = f.newClient(f.issueToken(101));

  await f.connect(client);

  assert.equal(
    await waitForMonitorDisconnect(client),
    "io server disconnect"
  );
});
