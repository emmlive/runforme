const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const jwt = require("jsonwebtoken");

const {
  createSocketJwtVerifier,
} = require("./socketJwtVerifier");

const {
  createSocketAuthorization,
} = require("./socketAuthorization");

const SECRET = crypto.randomBytes(48).toString("hex");
const OTHER_SECRET = crypto.randomBytes(48).toString("hex");

function issueToken(claims = {}, options = {}, secret = SECRET) {
  return jwt.sign(
    {
      userId: 101,
      sessionVersion: 3,
      ...claims,
    },
    secret,
    {
      algorithm: "HS256",
      expiresIn: "1h",
      ...options,
    }
  );
}

function fixture() {
  const user = {
    id: 101,
    role: "runner",
    sessionVersion: 3,
    accountStatus: "active",
  };

  const authorization = createSocketAuthorization({
    verifyToken: createSocketJwtVerifier(SECRET),

    prisma: {
      user: {
        findUnique: async ({ where }) =>
          where.id === user.id ? user : null,
      },

      run: {
        findUnique: async () => null,
      },
    },
  });

  return { user, authorization };
}

test("missing JWT secret fails closed", () => {
  for (const secret of [undefined, null, "", " "]) {
    assert.throws(
      () => createSocketJwtVerifier(secret),
      /Socket JWT secret is required/
    );
  }
});

test("valid signed JWT authenticates active persisted user", async () => {
  const { authorization } = fixture();

  const identity = await authorization.authenticate(
    issueToken()
  );

  assert.equal(identity.id, 101);
  assert.equal(identity.role, "runner");
  assert.equal(identity.sessionVersion, 3);
});

test("JWT signed with another secret is rejected", async () => {
  const { authorization } = fixture();

  assert.equal(
    await authorization.authenticate(
      issueToken({}, {}, OTHER_SECRET)
    ),
    null
  );
});

test("modified JWT signature is rejected", async () => {
  const { authorization } = fixture();

  const [header, payload, signature] = issueToken().split(".");
  const changedSignature =
    (signature[0] === "A" ? "B" : "A") + signature.slice(1);

  assert.equal(
    await authorization.authenticate(
      [header, payload, changedSignature].join(".")
    ),
    null
  );
});

test("malformed JWT is rejected", async () => {
  const { authorization } = fixture();

  assert.equal(
    await authorization.authenticate("not-a-valid-jwt"),
    null
  );
});

test("expired signed JWT is rejected", async () => {
  const { authorization } = fixture();

  assert.equal(
    await authorization.authenticate(
      issueToken({}, { expiresIn: -60 })
    ),
    null
  );
});

test("JWT that is not yet valid is rejected", async () => {
  const { authorization } = fixture();

  assert.equal(
    await authorization.authenticate(
      issueToken({}, { notBefore: "10m" })
    ),
    null
  );
});

test("unexpected signing algorithm is rejected", async () => {
  const { authorization } = fixture();

  assert.equal(
    await authorization.authenticate(
      issueToken({}, { algorithm: "HS384" })
    ),
    null
  );
});

test("signed JWT without expiration is rejected", async () => {
  const { authorization } = fixture();

  const token = jwt.sign(
    { userId: 101, sessionVersion: 3 },
    SECRET,
    { algorithm: "HS256" }
  );

  assert.equal(
    await authorization.authenticate(token),
    null
  );
});

test("signed JWT without session version is rejected", async () => {
  const { authorization } = fixture();

  const token = jwt.sign(
    { userId: 101 },
    SECRET,
    { algorithm: "HS256", expiresIn: "1h" }
  );

  assert.equal(
    await authorization.authenticate(token),
    null
  );
});

test("signed JWT with stale session version is rejected", async () => {
  const { authorization } = fixture();

  assert.equal(
    await authorization.authenticate(
      issueToken({ sessionVersion: 2 })
    ),
    null
  );
});

test("signed JWT cannot override persisted role", async () => {
  const { authorization } = fixture();

  const identity = await authorization.authenticate(
    issueToken({ role: "requester" })
  );

  assert.equal(identity.role, "runner");
});

test("signed JWT for nonexistent user is rejected", async () => {
  const { authorization } = fixture();

  assert.equal(
    await authorization.authenticate(
      issueToken({ userId: 999 })
    ),
    null
  );
});

test("password-reset session increment invalidates old JWT", async () => {
  const { user, authorization } = fixture();

  const token = issueToken();

  assert.ok(await authorization.authenticate(token));

  user.sessionVersion += 1;

  assert.equal(
    await authorization.authenticate(token),
    null
  );

  assert.ok(
    await authorization.authenticate(
      issueToken({ sessionVersion: 4 })
    )
  );
});

test("retired account cannot authenticate using valid JWT", async () => {
  const { user, authorization } = fixture();

  user.accountStatus = "retired";

  assert.equal(
    await authorization.authenticate(issueToken()),
    null
  );
});
