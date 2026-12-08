import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(
  new URL("./RunnerDashboard.jsx", import.meta.url),
  "utf8"
);

const anchor = source.indexOf(
  "const scheduleAuthorizedRefresh ="
);

assert.ok(anchor >= 0);

const start = source.lastIndexOf(
  "useEffect(() => {",
  anchor
);

const closing = "}, [user?.id]);";

const end = source.indexOf(closing, anchor);

assert.ok(start >= 0 && end > start);

const effectSource = source.slice(
  start,
  end + closing.length
);

function fixture() {
  const handlers = new Map();
  const timers = new Map();

  let nextTimerId = 1;
  let cleanup;

  const state = {
    fetchCalls: 0,
    acknowledgement: null,
    runs: [],
    deferredFetch: null,
  };

  const socket = {
    connected: false,

    timeout(ms) {
      assert.equal(ms, 5000);
      return this;
    },

    emit(event, id, acknowledgement) {
      assert.equal(event, "join.runner");
      assert.equal(id, 101);

      state.acknowledgement = acknowledgement;
    },

    on(event, handler) {
      handlers.set(event, handler);
    },

    off(event) {
      handlers.delete(event);
    },

    connect() {
      this.connected = true;
      handlers.get("connect")?.();
    },

    disconnect() {
      this.connected = false;
    },
  };

  vm.runInNewContext(effectSource, {
    user: { id: 101 },
    socket,

    useEffect(callback) {
      cleanup = callback();
    },

    setRuns(update) {
      state.runs =
        typeof update === "function"
          ? update(state.runs)
          : update;
    },

    async fetchRuns() {
      state.fetchCalls += 1;

      if (state.deferredFetch) {
        await state.deferredFetch;
      }
    },

    setTimeout(callback, delay) {
      const id = nextTimerId++;

      timers.set(id, {
        callback,
        delay,
      });

      return id;
    },

    clearTimeout(id) {
      timers.delete(id);
    },

    acceptingRunIdRef: { current: null },
    runsRequestGenerationRef: { current: 0 },
    setAcceptingRunId() {},
    setAcceptMessage() {},
  });

  function acknowledge(error, result) {
    assert.equal(
      typeof state.acknowledgement,
      "function"
    );

    state.acknowledgement(error, result);
  }

  function emit(event, payload) {
    const handler = handlers.get(event);

    assert.equal(typeof handler, "function");

    handler(payload);
  }

  async function flushTimer() {
    const entry = timers.entries().next().value;

    assert.ok(entry);

    const [id, timer] = entry;

    timers.delete(id);

    assert.equal(timer.delay, 250);

    await timer.callback();
  }

  return {
    state,
    socket,
    timers,
    handlers,
    acknowledge,
    emit,
    flushTimer,
    cleanup,
  };
}

test("initial authenticated dashboard fetch is preserved", () => {
  const f = fixture();

  assert.equal(f.state.fetchCalls, 1);

  f.cleanup();
});

test("successful room acknowledgement refreshes dashboard", async () => {
  const f = fixture();

  f.acknowledge(null, { ok: true });

  assert.equal(f.timers.size, 1);

  await f.flushTimer();

  assert.equal(f.state.fetchCalls, 2);

  f.cleanup();
});

test("rejected room acknowledgement schedules no refresh", () => {
  const f = fixture();

  f.acknowledge(null, { ok: false });

  assert.equal(f.timers.size, 0);
  assert.equal(f.state.fetchCalls, 1);

  f.cleanup();
});

test("legacy acknowledgement timeout reconciles through HTTP", async () => {
  const f = fixture();

  f.acknowledge(new Error("Synthetic timeout"));

  assert.equal(f.timers.size, 1);

  await f.flushTimer();

  assert.equal(f.state.fetchCalls, 2);

  f.cleanup();
});

test("legacy reconnect reconciles missed updates through HTTP", async () => {
  const f = fixture();

  f.acknowledge(new Error("Synthetic timeout"));
  await f.flushTimer();

  f.socket.disconnect();
  f.socket.connect();

  f.acknowledge(new Error("Synthetic timeout"));
  await f.flushTimer();

  assert.equal(f.state.fetchCalls, 3);

  f.cleanup();
});

test("disconnected socket timeout cannot schedule refresh", () => {
  const f = fixture();

  f.socket.disconnect();
  f.acknowledge(new Error("Synthetic timeout"));

  assert.equal(f.timers.size, 0);
  assert.equal(f.state.fetchCalls, 1);

  f.cleanup();
});

test("obsolete connection acknowledgement cannot schedule refresh", () => {
  const f = fixture();
  const previous = f.state.acknowledgement;

  f.socket.disconnect();
  f.socket.connect();

  previous(new Error("Synthetic timeout"));

  assert.equal(f.timers.size, 0);

  f.acknowledge(null, { ok: true });

  assert.equal(f.timers.size, 1);

  f.cleanup();
});

test("legacy acknowledgement timeout after cleanup is ignored", () => {
  const f = fixture();

  f.cleanup();
  f.acknowledge(new Error("Synthetic timeout"));

  assert.equal(f.timers.size, 0);
  assert.equal(f.state.fetchCalls, 1);
});

test("reconnection schedules authorized HTTP synchronization", async () => {
  const f = fixture();

  f.acknowledge(null, { ok: true });
  await f.flushTimer();

  f.socket.disconnect();
  f.socket.connect();

  f.acknowledge(null, { ok: true });
  await f.flushTimer();

  assert.equal(f.state.fetchCalls, 3);

  f.cleanup();
});

test("multiple offer and update events coalesce refreshes", async () => {
  const f = fixture();

  f.acknowledge(null, { ok: true });

  f.emit("run.offer", {
    run: { id: 501, status: "open" },
    offer: { id: 701 },
  });

  f.emit("run.updated", {
    run: { id: 501, status: "assigned" },
  });

  assert.equal(f.timers.size, 1);
  assert.equal(f.state.runs[0].offerId, 701);
  assert.equal(f.state.runs[0].status, "assigned");

  await f.flushTimer();

  assert.equal(f.state.fetchCalls, 2);

  f.cleanup();
});

test("event during active refresh schedules a subsequent read", async () => {
  const f = fixture();

  let release;

  f.state.deferredFetch = new Promise((resolve) => {
    release = resolve;
  });

  f.acknowledge(null, { ok: true });

  const activeRefresh = f.flushTimer();

  f.emit("run.offer", {
    run: { id: 501 },
    offer: { id: 701 },
  });

  assert.equal(f.timers.size, 0);

  release();

  await activeRefresh;

  assert.equal(f.timers.size, 1);

  f.state.deferredFetch = null;

  await f.flushTimer();

  assert.equal(f.state.fetchCalls, 3);

  f.cleanup();
});

test("cleanup removes listeners and cancels scheduled refresh", () => {
  const f = fixture();

  f.acknowledge(null, { ok: true });

  assert.equal(f.timers.size, 1);

  f.cleanup();

  assert.equal(f.timers.size, 0);
  assert.equal(f.handlers.size, 0);
  assert.equal(f.socket.connected, false);
});

test("late acknowledgement after cleanup cannot schedule refresh", () => {
  const f = fixture();

  f.cleanup();

  f.acknowledge(null, { ok: true });

  assert.equal(f.timers.size, 0);
});

test("refresh completion after cleanup cannot schedule another read", async () => {
  const f = fixture();

  let release;

  f.state.deferredFetch = new Promise((resolve) => {
    release = resolve;
  });

  f.acknowledge(null, { ok: true });

  const activeRefresh = f.flushTimer();

  f.emit("run.updated", {
    run: { id: 501 },
  });

  f.cleanup();

  release();

  await activeRefresh;

  assert.equal(f.timers.size, 0);
});
