const RUN_FIELDS = Object.freeze([
  "id",
  "requesterId",
  "assignedRunnerId",
  "item",
  "location",
  "status",
  "createdAt",
  "payout",
  "runnerPayout",
  "itemBudgetEstimate",
  "holdAmount",
  "maxRunnerSpend",
  "authorizationStatus",
  "paymentStatus",
  "purchaseStatus",
  "receiptStatus",
  "receiptAmount",
  "finalAmount",
  "payoutStatus",
  "requiresManualReview",
  "deliveryConfirmedAt",
  "handoffRequirement",
  "identityRequirement",
  "handoffEligibility",
  "handoffConfirmed",
  "handoffConfirmedAt",
  "offerId",
]);

const OFFER_RUN_FIELDS = Object.freeze([
  "id",
  "item",
  "location",
  "status",
  "createdAt",
  "payout",
  "runnerPayout",
  "itemBudgetEstimate",
  "maxRunnerSpend",
  "authorizationStatus",
  "handoffRequirement",
  "identityRequirement",
  "handoffEligibility",
  "offerId",
]);

function pickSafeFields(source, fields) {
  if (
    !source ||
    typeof source !== "object" ||
    Array.isArray(source)
  ) {
    return null;
  }

  const result = {};

  for (const field of fields) {
    if (
      !Object.prototype.hasOwnProperty.call(source, field)
    ) {
      continue;
    }

    const value = source[field];

    if (value instanceof Date) {
      if (Number.isFinite(value.getTime())) {
        result[field] = value.toISOString();
      }
      continue;
    }

    if (
      value === null ||
      typeof value === "string" ||
      typeof value === "boolean" ||
      (
        typeof value === "number" &&
        Number.isFinite(value)
      )
    ) {
      result[field] = value;
    }
  }

  return result;
}

function validId(value) {
  return Number.isSafeInteger(value) && value > 0;
}

function serializeRunUpdate(run, role) {
  if (!["runner", "requester"].includes(role)) {
    return null;
  }

  const result = pickSafeFields(run, RUN_FIELDS);

  if (!result || !validId(result.id)) {
    return null;
  }

  // Sensitive values are deliberately excluded from
  // socket updates for both roles. Authorized HTTP reads
  // remain responsible for retrieving protected details.

  return { run: result };
}

function serializeRunOffer(payload, recipientId) {
  if (!validId(recipientId)) {
    return null;
  }

  const run = pickSafeFields(
    payload?.run,
    OFFER_RUN_FIELDS
  );

  const offer = pickSafeFields(
    payload?.offer,
    ["id", "runId", "runnerId", "status"]
  );

  if (
    !run ||
    !offer ||
    !validId(run.id) ||
    !validId(offer.id) ||
    offer.runId !== run.id ||
    offer.runnerId !== recipientId ||
    offer.status !== "pending"
  ) {
    return null;
  }

  run.offerId = offer.id;

  return {
    run,
    offer: {
      id: offer.id,
      runId: offer.runId,
      runnerId: offer.runnerId,
      status: offer.status,
    },
  };
}

function serializeRunnerEvent(
  event,
  payload,
  recipientId
) {
  if (
    !validId(recipientId) ||
    payload?.runnerId !== recipientId
  ) {
    return null;
  }

  if (event === "runner.status.updated") {
    if (
      typeof payload.online !== "boolean" ||
      payload.status !== (
        payload.online ? "online" : "offline"
      )
    ) {
      return null;
    }

    return pickSafeFields(payload, [
      "runnerId",
      "online",
      "status",
      "updatedAt",
    ]);
  }

  if (event === "runner.location.updated") {
    if (
      !Number.isFinite(payload.lat) ||
      !Number.isFinite(payload.lng) ||
      Math.abs(payload.lat) > 90 ||
      Math.abs(payload.lng) > 180
    ) {
      return null;
    }

    return pickSafeFields(payload, [
      "runnerId",
      "lat",
      "lng",
      "updatedAt",
    ]);
  }

  return null;
}

module.exports = {
  serializeRunUpdate,
  serializeRunOffer,
  serializeRunnerEvent,
};
