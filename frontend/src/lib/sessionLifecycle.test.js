import test from "node:test";
import assert from "node:assert/strict";
import { validateRestoredSession, invalidateUnauthorized } from "./sessionLifecycle.js";

function fixture(initial = "synthetic-session") {
  let token = initial;
  let clears = 0;
  let reads = 0;
  const claims = { userId: 12, role: "requester", sessionVersion: 0, exp: 2000 };
  const options = {
    getToken: () => token,
    clearToken: async () => { clears++; token = null; },
    decodeToken: () => claims,
    now: () => 1000000,
    fetchIdentity: async (value) => {
      assert.equal(value, initial);
      reads++;
      return { ok: true, status: 200, json: async () => ({ user: { id: 12, role: "requester" } }) };
    },
  };
  return { options, claims, setToken: value => { token = value; }, clears: () => clears, reads: () => reads };
}

test("no restored token needs no network validation", async () => {
  const f = fixture(null);
  assert.equal(await validateRestoredSession(f.options), "empty");
  assert.equal(f.reads(), 0);
});

test("valid restored session requires verified server identity", async () => {
  const f = fixture();
  assert.equal(await validateRestoredSession(f.options), "validated");
  assert.equal(f.reads(), 1);
  assert.equal(f.clears(), 0);
});

test("server-revoked session is cleared before startup completes", async () => {
  const f = fixture();
  f.options.fetchIdentity = async () => ({ status: 401, ok: false });
  assert.equal(await validateRestoredSession(f.options), "cleared");
  assert.equal(f.options.getToken(), null);
  assert.equal(f.clears(), 1);
});

test("expired and malformed credentials are cleared without making requests", async () => {
  for (const malformed of [false, true]) {
    const f = fixture();
    if (malformed) f.options.decodeToken = () => { throw new Error("invalid"); };
    else f.claims.exp = 1000;
    assert.equal(await validateRestoredSession(f.options), "cleared");
    assert.equal(f.reads(), 0);
    assert.equal(f.options.getToken(), null);
  }
});

test("network and server failures block startup without erasing a possibly valid token", async () => {
  for (const status of [null, 403, 503]) {
    const f = fixture();
    f.options.fetchIdentity = async () => {
      if (status === null) throw new Error("offline");
      return { status, ok: false };
    };
    await assert.rejects(validateRestoredSession(f.options));
    assert.equal(f.options.getToken(), "synthetic-session");
    assert.equal(f.clears(), 0);
  }
});

test("mismatched server identity blocks startup", async () => {
  const f = fixture();
  f.options.fetchIdentity = async () => ({ status: 200, ok: true, json: async () => ({ user: { id: 99, role: "runner" } }) });
  await assert.rejects(validateRestoredSession(f.options), /identity/);
});

test("failed durable removal rejects startup rather than opening a dashboard", async () => {
  const f = fixture();
  f.options.fetchIdentity = async () => ({ status: 401, ok: false });
  f.options.clearToken = async () => { throw new Error("storage failure"); };
  await assert.rejects(validateRestoredSession(f.options), /storage failure/);
});

test("a stale 401 cannot invalidate a different current session", async () => {
  const f = fixture();
  f.setToken("new-session");
  assert.equal(await invalidateUnauthorized({ ...f.options, status: 401, requestToken: "synthetic-session" }), false);
  assert.equal(f.options.getToken(), "new-session");
  assert.equal(f.clears(), 0);
});

test("only a current authenticated 401 invalidates the session once", async () => {
  const f = fixture();
  for (const [status, requestToken] of [[500, "synthetic-session"], [401, null], [401, "old-session"]]) {
    assert.equal(await invalidateUnauthorized({ ...f.options, status, requestToken }), false);
  }
  const args = { ...f.options, status: 401, requestToken: "synthetic-session" };
  assert.equal(await invalidateUnauthorized(args), true);
  assert.equal(await invalidateUnauthorized(args), false);
  assert.equal(f.clears(), 1);
});

test("a changed token during startup validation cannot be accepted", async () => {
  const f = fixture();
  f.options.fetchIdentity = async () => { f.setToken("new-session"); return { status: 401, ok: false }; };
  await assert.rejects(validateRestoredSession(f.options), /changed/);
  assert.equal(f.options.getToken(), "new-session");
  assert.equal(f.clears(), 0);
});
