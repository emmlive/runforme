const test = require("node:test");
const assert = require("node:assert/strict");

const {
  createSocketAuthorization,
} = require("./socketAuthorization");

function fixture(options = {}) {
  const state = {
    claims: {
      userId: 101,
      sessionVersion: 3,
      exp: Math.floor(Date.now() / 1000) + 3600,
      ...options.claims,
    },
    user: {
      id: 101,
      role: "runner",
      sessionVersion: 3,
      accountStatus: "active",
      ...options.user,
    },
    run: {
      id: 501,
      requesterId: 202,
      assignedRunnerId: 101,
      ...options.run,
    },
    failDatabase: false,
  };

  const authorization = createSocketAuthorization({
    verifyToken: async (token) => {
      if (token !== "synthetic-test-token") {
        throw new Error("Invalid synthetic token");
      }
      return state.claims;
    },
    prisma: {
      user: {
        findUnique: async ({ where }) => {
          if (state.failDatabase) {
            throw new Error("Synthetic database error");
          }
          return state.user?.id === where.id
            ? state.user
            : null;
        },
      },
      run: {
        findUnique: async ({ where }) =>
          state.run?.id === where.id ? state.run : null,
      },
    },
  });

  return { state, authorization };
}

test("missing credential is rejected", async () => {
  const { authorization } = fixture();
  assert.equal(await authorization.authenticate(), null);
});

test("invalid credential is rejected", async () => {
  const { authorization } = fixture();
  assert.equal(
    await authorization.authenticate("invalid"),
    null
  );
});

test("expired credential is rejected", async () => {
  const { authorization } = fixture({
    claims: { exp: 1 },
  });
  assert.equal(
    await authorization.authenticate("synthetic-test-token"),
    null
  );
});

test("valid active runner identity is accepted", async () => {
  const { authorization } = fixture();
  const identity =
    await authorization.authenticate("synthetic-test-token");

  assert.equal(identity.id, 101);
  assert.equal(identity.role, "runner");
  assert.equal(identity.sessionVersion, 3);
});

test("stale session version is rejected", async () => {
  const { authorization } = fixture({
    user: { sessionVersion: 4 },
  });
  assert.equal(
    await authorization.authenticate("synthetic-test-token"),
    null
  );
});

test("retired account is rejected", async () => {
  const { authorization } = fixture({
    user: { accountStatus: "retired" },
  });
  assert.equal(
    await authorization.authenticate("synthetic-test-token"),
    null
  );
});

test("unsupported role is rejected", async () => {
  const { authorization } = fixture({
    user: { role: "unsupported" },
  });
  assert.equal(
    await authorization.authenticate("synthetic-test-token"),
    null
  );
});

test("runner can access its own runner room", async () => {
  const { authorization } = fixture();
  const identity =
    await authorization.authenticate("synthetic-test-token");

  assert.equal(
    await authorization.authorizeRoom(identity, "runner", 101),
    "runner:101"
  );
});

test("another runner room is denied", async () => {
  const { authorization } = fixture();
  const identity =
    await authorization.authenticate("synthetic-test-token");

  assert.equal(
    await authorization.authorizeRoom(identity, "runner", 102),
    null
  );
});

test("cross-role room access is denied", async () => {
  const { authorization } = fixture();
  const identity =
    await authorization.authenticate("synthetic-test-token");

  assert.equal(
    await authorization.authorizeRoom(identity, "requester", 101),
    null
  );
});

test("assigned runner can access its run room", async () => {
  const { authorization } = fixture();
  const identity =
    await authorization.authenticate("synthetic-test-token");

  assert.equal(
    await authorization.authorizeRoom(identity, "run", 501),
    "run:501"
  );
});

test("unassigned runner cannot access the run room", async () => {
  const { authorization } = fixture({
    run: { assignedRunnerId: 102 },
  });
  const identity =
    await authorization.authenticate("synthetic-test-token");

  assert.equal(
    await authorization.authorizeRoom(identity, "run", 501),
    null
  );
});

test("requester can access its own run and requester room", async () => {
  const { authorization } = fixture({
    claims: { userId: 202 },
    user: { id: 202, role: "requester" },
  });
  const identity =
    await authorization.authenticate("synthetic-test-token");

  assert.equal(
    await authorization.authorizeRoom(identity, "requester", 202),
    "requester:202"
  );

  assert.equal(
    await authorization.authorizeRoom(identity, "run", 501),
    "run:501"
  );
});

test("unrelated requester cannot access the run room", async () => {
  const { authorization } = fixture({
    claims: { userId: 203 },
    user: { id: 203, role: "requester" },
  });
  const identity =
    await authorization.authenticate("synthetic-test-token");

  assert.equal(
    await authorization.authorizeRoom(identity, "run", 501),
    null
  );
});

test("invalid room identifiers are rejected", async () => {
  const { authorization } = fixture();
  const identity =
    await authorization.authenticate("synthetic-test-token");

  for (const value of [null, "", "101", -1, 0, 1.5, {}]) {
    assert.equal(
      await authorization.authorizeRoom(identity, "runner", value),
      null
    );
  }
});

test("unknown room types are denied", async () => {
  const { authorization } = fixture();
  const identity =
    await authorization.authenticate("synthetic-test-token");

  assert.equal(
    await authorization.authorizeRoom(identity, "unknown", 101),
    null
  );
});

test("session revocation blocks subsequent room authorization", async () => {
  const { state, authorization } = fixture();
  const identity =
    await authorization.authenticate("synthetic-test-token");

  state.user.sessionVersion += 1;

  assert.equal(
    await authorization.authorizeRoom(identity, "runner", 101),
    null
  );
});

test("database failures fail closed", async () => {
  const { state, authorization } = fixture();

  const identity =
    await authorization.authenticate("synthetic-test-token");

  state.failDatabase = true;

  assert.equal(
    await authorization.authenticate("synthetic-test-token"),
    null
  );

  assert.equal(
    await authorization.authorizeRoom(identity, "runner", 101),
    null
  );
});
