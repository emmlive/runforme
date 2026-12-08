const test = require("node:test");
const assert = require("node:assert/strict");

const {
  installSocketSecurityGateway,
} = require("./socketSecurityGateway");

function fixture() {
  const identity = {
    id: 101,
    role: "runner",
    sessionVersion: 3,
    exp: Math.floor(Date.now() / 1000) + 3600,
  };

  const state = {
    middleware: null,
    connection: null,
    joined: [],
    disconnected: false,
    failAuthorization: false,
    handlers: new Map(),
  };

  const io = {
    use(handler) {
      state.middleware = handler;
    },
    on(event, handler) {
      assert.equal(event, "connection");
      state.connection = handler;
    },
  };

  const authorization = {
    async authenticate(token) {
      return token === "synthetic-token" ? identity : null;
    },

    async authorizeRoom(user, kind, requestedId) {
      if (state.failAuthorization) {
        throw new Error("Synthetic failure");
      }

      if (
        user === identity &&
        kind === "runner" &&
        requestedId === 101
      ) {
        return "runner:101";
      }

      return null;
    },
  };

  const socket = {
    connected: true,
    handshake: {
      auth: {},
    },
    data: {},

    on(event, handler) {
      state.handlers.set(event, handler);
    },

    async join(room) {
      state.joined.push(room);
    },

    disconnect() {
      state.disconnected = true;
      socket.connected = false;
    },
  };

  installSocketSecurityGateway(io, authorization);

  async function handshake(token) {
    socket.handshake.auth.token = token;

    return new Promise((resolve) => {
      state.middleware(socket, resolve);
    });
  }

  async function join(event, id) {
    return new Promise((resolve) => {
      state.handlers.get(event)(id, resolve);
    });
  }

  return {
    identity,
    state,
    socket,
    handshake,
    join,
  };
}

test("gateway rejects invalid configuration", () => {
  assert.throws(
    () => installSocketSecurityGateway({}, {}),
    /Invalid socket security configuration/
  );
});

test("missing handshake credential is rejected", async () => {
  const f = fixture();
  const error = await f.handshake();

  assert.equal(error.message, "Unauthorized");
  assert.equal(f.socket.data.identity, undefined);
});

test("invalid handshake credential is rejected", async () => {
  const f = fixture();
  const error = await f.handshake("invalid");

  assert.equal(error.message, "Unauthorized");
});

test("valid handshake attaches verified identity", async () => {
  const f = fixture();

  assert.equal(
    await f.handshake("synthetic-token"),
    undefined
  );

  assert.equal(f.socket.data.identity, f.identity);
});

test("connection without verified identity disconnects", () => {
  const f = fixture();

  f.state.connection(f.socket);

  assert.equal(f.state.disconnected, true);
  assert.equal(f.state.handlers.size, 0);
});

test("authenticated connection registers room handlers", async () => {
  const f = fixture();

  await f.handshake("synthetic-token");
  f.state.connection(f.socket);

  assert.equal(f.state.handlers.has("join.runner"), true);
  assert.equal(f.state.handlers.has("join.requester"), true);
  assert.equal(f.state.handlers.has("join.run"), true);
});

test("authorized runner room is joined", async () => {
  const f = fixture();

  await f.handshake("synthetic-token");
  f.state.connection(f.socket);

  assert.deepEqual(
    await f.join("join.runner", 101),
    { ok: true }
  );

  assert.deepEqual(f.state.joined, ["runner:101"]);
});

test("unauthorized room requests do not join rooms", async () => {
  const f = fixture();

  await f.handshake("synthetic-token");
  f.state.connection(f.socket);

  assert.deepEqual(
    await f.join("join.runner", 102),
    { ok: false, error: "Unauthorized" }
  );

  assert.deepEqual(
    await f.join("join.requester", 101),
    { ok: false, error: "Unauthorized" }
  );

  assert.deepEqual(
    await f.join("join.run", 501),
    { ok: false, error: "Unauthorized" }
  );

  assert.deepEqual(f.state.joined, []);
});

test("disconnected socket cannot acquire new room", async () => {
  const f = fixture();

  await f.handshake("synthetic-token");
  f.state.connection(f.socket);

  f.socket.connected = false;

  assert.deepEqual(
    await f.join("join.runner", 101),
    { ok: false, error: "Unauthorized" }
  );

  assert.deepEqual(f.state.joined, []);
});

test("authorization failures fail closed", async () => {
  const f = fixture();

  await f.handshake("synthetic-token");
  f.state.connection(f.socket);

  f.state.failAuthorization = true;

  assert.deepEqual(
    await f.join("join.runner", 101),
    { ok: false, error: "Unauthorized" }
  );

  assert.deepEqual(f.state.joined, []);
});

test("room registration supports clients without acknowledgement", async () => {
  const f = fixture();

  await f.handshake("synthetic-token");
  f.state.connection(f.socket);

  await f.state.handlers.get("join.runner")(101);

  assert.deepEqual(f.state.joined, ["runner:101"]);
});
