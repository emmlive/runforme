const test = require("node:test");
const assert = require("node:assert/strict");

const {
  serializeRunUpdate,
  serializeRunOffer,
  serializeRunnerEvent,
} = require("./socketPayloadPolicy");

function syntheticRun() {
  return {
    id: 501,
    requesterId: 202,
    assignedRunnerId: 101,
    item: "Synthetic errand",
    location: "Synthetic location",
    status: "assigned",
    createdAt: new Date("2026-01-01T00:00:00Z"),
    runnerPayout: 1500,
    authorizationStatus: "authorized",
    receiptStatus: "uploaded",
    deliveryPin: "synthetic-private-pin",
    paymentIntentId: "synthetic-payment",
    receiptImageUrl: "synthetic-private-receipt",
    handoffInstructions: "synthetic-private-instructions",
    password: "synthetic-private-password",
    token: "synthetic-private-token",
    futureSensitiveField: "synthetic-private-value",
    nested: { private: true },
  };
}

function syntheticOffer() {
  return {
    run: syntheticRun(),
    offer: {
      id: 701,
      runId: 501,
      runnerId: 101,
      status: "pending",
      privateField: "synthetic-private-value",
    },
  };
}

test("runner update preserves dashboard fields", () => {
  const result = serializeRunUpdate(
    syntheticRun(),
    "runner"
  );

  assert.equal(result.run.id, 501);
  assert.equal(result.run.status, "assigned");
  assert.equal(result.run.runnerPayout, 1500);
  assert.equal(result.run.receiptStatus, "uploaded");
});

test("runner update excludes private fields", () => {
  const { run } = serializeRunUpdate(
    syntheticRun(),
    "runner"
  );

  for (const field of [
    "deliveryPin",
    "paymentIntentId",
    "receiptImageUrl",
    "handoffInstructions",
    "password",
    "token",
    "futureSensitiveField",
    "nested",
  ]) {
    assert.equal(
      Object.hasOwn(run, field),
      false
    );
  }
});

test("requester socket update excludes protected fields", () => {
  const { run } = serializeRunUpdate(
    syntheticRun(),
    "requester"
  );

  assert.equal(Object.hasOwn(run, "deliveryPin"), false);
  assert.equal(Object.hasOwn(run, "paymentIntentId"), false);
  assert.equal(Object.hasOwn(run, "receiptImageUrl"), false);
});

test("date values are serialized safely", () => {
  const { run } = serializeRunUpdate(
    syntheticRun(),
    "runner"
  );

  assert.equal(
    run.createdAt,
    "2026-01-01T00:00:00.000Z"
  );
});

test("unknown roles cannot serialize run updates", () => {
  assert.equal(
    serializeRunUpdate(syntheticRun(), "unknown"),
    null
  );
});

test("invalid run identifiers are rejected", () => {
  for (const id of [null, 0, -1, "501", 1.5]) {
    assert.equal(
      serializeRunUpdate(
        { ...syntheticRun(), id },
        "runner"
      ),
      null
    );
  }
});

test("nested values cannot bypass allowed field policy", () => {
  const { run } = serializeRunUpdate(
    {
      ...syntheticRun(),
      location: { private: "synthetic-value" },
    },
    "runner"
  );

  assert.equal(Object.hasOwn(run, "location"), false);
});

test("serialization does not mutate original records", () => {
  const original = syntheticRun();

  serializeRunUpdate(original, "runner");

  assert.equal(
    original.deliveryPin,
    "synthetic-private-pin"
  );
});

test("valid offer preserves runner dashboard contract", () => {
  const result = serializeRunOffer(
    syntheticOffer(),
    101
  );

  assert.equal(result.run.id, 501);
  assert.equal(result.run.offerId, 701);
  assert.equal(result.offer.id, 701);
});

test("offer excludes private and unrelated fields", () => {
  const result = serializeRunOffer(
    syntheticOffer(),
    101
  );

  assert.equal(
    Object.hasOwn(result.run, "deliveryPin"),
    false
  );

  assert.equal(
    Object.hasOwn(result.run, "assignedRunnerId"),
    false
  );

  assert.equal(
    Object.hasOwn(result.offer, "privateField"),
    false
  );
});

test("offer for another runner is rejected", () => {
  assert.equal(
    serializeRunOffer(syntheticOffer(), 102),
    null
  );
});

test("offer and run identifier mismatch is rejected", () => {
  const payload = syntheticOffer();

  payload.offer.runId = 502;

  assert.equal(
    serializeRunOffer(payload, 101),
    null
  );
});

test("non-pending offer is rejected", () => {
  const payload = syntheticOffer();

  payload.offer.status = "rejected";

  assert.equal(
    serializeRunOffer(payload, 101),
    null
  );
});

test("runner status payload is restricted", () => {
  assert.deepEqual(
    serializeRunnerEvent(
      "runner.status.updated",
      {
        runnerId: 101,
        online: true,
        status: "online",
        privateField: "synthetic-value",
      },
      101
    ),
    {
      runnerId: 101,
      online: true,
      status: "online",
    }
  );
});

test("runner location payload is restricted", () => {
  assert.deepEqual(
    serializeRunnerEvent(
      "runner.location.updated",
      {
        runnerId: 101,
        lat: 10,
        lng: 20,
        token: "synthetic-value",
      },
      101
    ),
    {
      runnerId: 101,
      lat: 10,
      lng: 20,
    }
  );
});

test("location cannot be serialized for another runner", () => {
  assert.equal(
    serializeRunnerEvent(
      "runner.location.updated",
      { runnerId: 101, lat: 10, lng: 20 },
      102
    ),
    null
  );
});

test("invalid coordinates are rejected", () => {
  for (const lat of [91, -91, NaN, Infinity, "10"]) {
    assert.equal(
      serializeRunnerEvent(
        "runner.location.updated",
        { runnerId: 101, lat, lng: 20 },
        101
      ),
      null
    );
  }
});

test("global runner event types remain unsupported", () => {
  for (const event of ["runner.status", "runner.location"]) {
    assert.equal(
      serializeRunnerEvent(
        event,
        { runnerId: 101 },
        101
      ),
      null
    );
  }
});
