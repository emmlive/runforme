import test from "node:test";
import assert from "node:assert/strict";
import { createSessionStore } from "./sessionStoreCore.js";

function fixture(native = true) {
  const values = new Map();
  let encryptedValue = null;

  const storage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  };

  const plugin = {
    async saveToken({ token }) {
      encryptedValue = token;
    },
    async loadToken() {
      return {
        hasToken: encryptedValue !== null,
        token: encryptedValue,
      };
    },
    async clearToken() {
      encryptedValue = null;
    },
  };

  return {
    storage,
    plugin,
    create: () => createSessionStore({
      native, storage, plugin,
    }),
  };
}

test("web session behavior is preserved", async () => {
  const f = fixture(false);
  const store = f.create();

  await store.initialize();
  await store.saveToken("synthetic-token");

  assert.equal(
    f.storage.getItem("token"),
    "synthetic-token"
  );

  await store.clearToken();
  assert.equal(store.getToken(), null);
});

test("native save avoids browser token persistence", async () => {
  const f = fixture();
  const store = f.create();

  await store.initialize();
  await store.saveToken("synthetic-token");

  assert.equal(store.getToken(), "synthetic-token");
  assert.equal(f.storage.getItem("token"), null);
});

test("native restart restores stored session", async () => {
  const f = fixture();
  const first = f.create();

  await first.initialize();
  await first.saveToken("synthetic-token");

  const restarted = f.create();

  assert.equal(restarted.getToken(), null);

  await restarted.initialize();

  assert.equal(
    restarted.getToken(),
    "synthetic-token"
  );
});

test("native logout clears memory and persistence", async () => {
  const f = fixture();
  const store = f.create();

  await store.initialize();
  await store.saveToken("synthetic-token");
  await store.clearToken();

  assert.equal(store.getToken(), null);

  const restarted = f.create();
  await restarted.initialize();

  assert.equal(restarted.getToken(), null);
});

test("legacy plaintext token is not restored", async () => {
  const f = fixture();

  f.storage.setItem("token", "legacy-token");

  const store = f.create();
  await store.initialize();

  assert.equal(store.getToken(), null);
  assert.equal(f.storage.getItem("token"), null);
});

test("native persistence failure rejects login", async () => {
  const f = fixture();

  f.plugin.saveToken = async () => {
    throw new Error("Synthetic storage failure");
  };

  const store = f.create();
  await store.initialize();

  await assert.rejects(
    store.saveToken("synthetic-token")
  );

  assert.equal(store.getToken(), null);
  assert.equal(f.storage.getItem("token"), null);
});

test("native restore failure does not use plaintext fallback", async () => {
  const f = fixture();

  f.storage.setItem("token", "legacy-token");

  f.plugin.loadToken = async () => {
    throw new Error("Synthetic restore failure");
  };

  const store = f.create();

  await assert.rejects(store.initialize());
  assert.equal(store.getToken(), null);
  assert.equal(f.storage.getItem("token"), null);
});

test("native save requires initialization", async () => {
  const f = fixture();
  const store = f.create();

  await assert.rejects(
    store.saveToken("synthetic-token")
  );
});

test("logout supersedes a pending session save", async () => {
  const f = fixture();
  const store = f.create();

  await store.initialize();

  const save = store.saveToken("synthetic-token");
  const clear = store.clearToken();

  await Promise.all([save, clear]);

  assert.equal(store.getToken(), null);

  const restarted = f.create();
  await restarted.initialize();

  assert.equal(restarted.getToken(), null);
});
