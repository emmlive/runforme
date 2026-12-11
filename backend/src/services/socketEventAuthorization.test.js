const test = require("node:test");
const assert = require("node:assert/strict");

const {
  createSocketEventAuthorization,
} = require("./socketEventAuthorization");

function fixture() {
  const state = {
    failDatabase: false,

    run: {
      id: 501,
      requesterId: 202,
      assignedRunnerId: null,
      status: "open",
      handoffEligibility: "eligible",
      holdAmount: 0,
      authorizationStatus: "not_required_dev",
    },

    offer: {
      id: 701,
      runId: 501,
      runnerId: 101,
      status: "pending",
    },
  };

  const authorization = createSocketEventAuthorization({
    prisma: {
      run: {
        async findUnique({ where }) {
          if (state.failDatabase) {
            throw new Error("Synthetic database failure");
          }

          return state.run?.id === where.id
            ? state.run
            : null;
        },
      },

      offer: {
        async findUnique({ where }) {
          if (state.failDatabase) {
            throw new Error("Synthetic database failure");
          }

          return state.offer?.id === where.id
            ? state.offer
            : null;
        },
      },
    },
  });

  return {
    state,
    authorization,
    runner: { id: 101, role: "runner" },
    otherRunner: { id: 102, role: "runner" },
    requester: { id: 202, role: "requester" },
    offerPayload: {
      run: { id: 501 },
      offer: { id: 701 },
    },
  };
}

test("invalid configuration fails closed", () => {
  assert.throws(
    () => createSocketEventAuthorization({}),
    /Invalid event authorization configuration/
  );
});

test("pending offer belongs to intended runner", async () => {
  const f = fixture();

  assert.equal(
    await f.authorization.authorize(
      f.runner,
      "run.offer",
      f.offerPayload
    ),
    true
  );
});

test("another runner cannot receive the offer", async () => {
  const f = fixture();

  assert.equal(
    await f.authorization.authorize(
      f.otherRunner,
      "run.offer",
      f.offerPayload
    ),
    false
  );
});

test("requester cannot receive runner offer", async () => {
  const f = fixture();

  assert.equal(
    await f.authorization.authorize(
      f.requester,
      "run.offer",
      f.offerPayload
    ),
    false
  );
});

test("persisted offer status overrides event payload", async () => {
  const f = fixture();

  f.state.offer.status = "rejected";

  assert.equal(
    await f.authorization.authorize(
      f.runner,
      "run.offer",
      {
        ...f.offerPayload,
        offer: {
          id: 701,
          status: "pending",
        },
      }
    ),
    false
  );
});

test("offer for an assigned run is denied", async () => {
  const f = fixture();

  f.state.run.status = "assigned";
  f.state.run.assignedRunnerId = 102;

  assert.equal(
    await f.authorization.authorize(
      f.runner,
      "run.offer",
      f.offerPayload
    ),
    false
  );
});

test("offer run identifier must match persisted relationship", async () => {
  const f = fixture();

  assert.equal(
    await f.authorization.authorize(
      f.runner,
      "run.offer",
      {
        run: { id: 502 },
        offer: { id: 701 },
      }
    ),
    false
  );
});

test("rejected offer recipient receives unavailable event", async () => {
  const f = fixture();

  f.state.offer.status = "rejected";

  assert.equal(
    await f.authorization.authorize(
      f.runner,
      "run.unavailable",
      { runId: 501, offerId: 701 }
    ),
    true
  );
});

test("another runner cannot receive unavailable event", async () => {
  const f = fixture();

  f.state.offer.status = "rejected";

  assert.equal(
    await f.authorization.authorize(
      f.otherRunner,
      "run.unavailable",
      { runId: 501, offerId: 701 }
    ),
    false
  );
});

test("assigned runner receives run update", async () => {
  const f = fixture();

  f.state.run.assignedRunnerId = 101;

  assert.equal(
    await f.authorization.authorize(
      f.runner,
      "run.updated",
      { run: { id: 501 } }
    ),
    true
  );
});

test("reassignment invalidates previous runner permission", async () => {
  const f = fixture();

  f.state.run.assignedRunnerId = 102;

  assert.equal(
    await f.authorization.authorize(
      f.runner,
      "run.updated",
      {
        run: {
          id: 501,
          assignedRunnerId: 101,
        },
      }
    ),
    false
  );
});

test("requester can receive updates for own run", async () => {
  const f = fixture();

  assert.equal(
    await f.authorization.authorize(
      f.requester,
      "run.updated",
      { run: { id: 501 } }
    ),
    true
  );
});

test("unrelated requester is denied", async () => {
  const f = fixture();

  assert.equal(
    await f.authorization.authorize(
      { id: 203, role: "requester" },
      "run.updated",
      { run: { id: 501 } }
    ),
    false
  );
});

test("runner location remains identity-bound", async () => {
  const f = fixture();

  assert.equal(
    await f.authorization.authorize(
      f.runner,
      "runner.location.updated",
      { runnerId: 101 }
    ),
    true
  );

  assert.equal(
    await f.authorization.authorize(
      f.otherRunner,
      "runner.location.updated",
      { runnerId: 101 }
    ),
    false
  );
});

test("runner status remains identity-bound", async () => {
  const f = fixture();

  assert.equal(
    await f.authorization.authorize(
      f.runner,
      "runner.status.updated",
      { runnerId: 101 }
    ),
    true
  );

  assert.equal(
    await f.authorization.authorize(
      f.requester,
      "runner.status.updated",
      { runnerId: 101 }
    ),
    false
  );
});

test("unknown events are denied", async () => {
  const f = fixture();

  assert.equal(
    await f.authorization.authorize(
      f.runner,
      "unknown.event",
      { runId: 501 }
    ),
    false
  );
});

test("database failures deny event authorization", async () => {
  const f = fixture();

  f.state.failDatabase = true;

  assert.equal(
    await f.authorization.authorize(
      f.runner,
      "run.offer",
      f.offerPayload
    ),
    false
  );

  assert.equal(
    await f.authorization.authorize(
      f.requester,
      "run.updated",
      { run: { id: 501 } }
    ),
    false
  );
});

test("invalid event identifiers are denied", async () => {
  const f = fixture();

  for (const id of [null, "501", 0, -1, 1.5]) {
    assert.equal(
      await f.authorization.authorize(
        f.requester,
        "run.updated",
        { run: { id } }
      ),
      false
    );
  }
});

test("zero-hold eligible run remains dispatchable", async () => {
  const f = fixture();

  assert.equal(
    await f.authorization.authorize(
      f.runner,
      "run.offer",
      f.offerPayload
    ),
    true
  );
});

test("positive hold without authorization denies delivery", async () => {
  const f = fixture();

  f.state.run.holdAmount = 5000;
  f.state.run.authorizationStatus = "not_required_dev";

  assert.equal(
    await f.authorization.authorize(
      f.runner,
      "run.offer",
      f.offerPayload
    ),
    false
  );
});

test("authorized positive hold permits eligible offer", async () => {
  const f = fixture();

  f.state.run.holdAmount = 5000;
  f.state.run.authorizationStatus = "authorized";

  assert.equal(
    await f.authorization.authorize(
      f.runner,
      "run.offer",
      f.offerPayload
    ),
    true
  );
});

test("ineligible handoff suppresses offer delivery", async () => {
  const f = fixture();

  f.state.run.handoffEligibility = "ineligible";

  assert.equal(
    await f.authorization.authorize(
      f.runner,
      "run.offer",
      f.offerPayload
    ),
    false
  );
});

test("missing eligibility fails closed", async () => {
  const f = fixture();

  delete f.state.run.handoffEligibility;

  assert.equal(
    await f.authorization.authorize(
      f.runner,
      "run.offer",
      f.offerPayload
    ),
    false
  );
});

test("payload cannot override persisted hold authorization", async () => {
  const f = fixture();

  f.state.run.holdAmount = 5000;
  f.state.run.authorizationStatus = "not_required_dev";

  assert.equal(
    await f.authorization.authorize(
      f.runner,
      "run.offer",
      {
        ...f.offerPayload,
        run: {
          id: 501,
          holdAmount: 0,
          authorizationStatus: "authorized",
          handoffEligibility: "eligible",
        },
      }
    ),
    false
  );
});

test("authorization loss suppresses subsequent offer delivery", async () => {
  const f = fixture();

  f.state.run.holdAmount = 5000;
  f.state.run.authorizationStatus = "authorized";

  assert.equal(
    await f.authorization.authorize(
      f.runner,
      "run.offer",
      f.offerPayload
    ),
    true
  );

  f.state.run.authorizationStatus = "not_required_dev";

  assert.equal(
    await f.authorization.authorize(
      f.runner,
      "run.offer",
      f.offerPayload
    ),
    false
  );
});

test("offer removal remains permitted after eligibility loss", async () => {
  const f = fixture();

  f.state.offer.status = "rejected";
  f.state.run.handoffEligibility = "ineligible";

  assert.equal(
    await f.authorization.authorize(
      f.runner,
      "run.unavailable",
      {
        runId: 501,
        offerId: 701,
      }
    ),
    true
  );
});
