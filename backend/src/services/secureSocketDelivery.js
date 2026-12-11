const {
  serializeRunUpdate,
  serializeRunOffer,
  serializeRunnerEvent,
} = require("./socketPayloadPolicy");

const MINIMAL_EVENTS = Object.freeze({
  "run.assigned": ["runId", "runnerId"],
  "run.unavailable": ["runId", "offerId", "reason"],
  "run.secure_hold_updated": [
    "runId",
    "authorizationStatus",
    "paymentStatus",
  ],
  "run.receipt_uploaded": ["runId", "runnerId"],
  "run.delivery_confirmed": ["runId", "runnerId"],
  "run.manual_review_approved": ["runId", "requesterId"],
  "run.completed": ["runId", "runnerId"],
});

function validId(value) {
  return Number.isSafeInteger(value) && value > 0;
}

function parseRoom(room) {
  if (typeof room !== "string") return null;

  const match =
    /^(runner|requester|run):([1-9]\d*)$/.exec(room);

  if (!match) return null;

  const id = Number(match[2]);

  return validId(id)
    ? { kind: match[1], id }
    : null;
}

function supportsEvent(event) {
  return (
    event === "run.updated" ||
    event === "run.offer" ||
    event === "runner.status.updated" ||
    event === "runner.location.updated" ||
    Object.hasOwn(MINIMAL_EVENTS, event)
  );
}

function serialize(event, payload, identity, target) {
  if (!payload || typeof payload !== "object") {
    return null;
  }

  if (event === "run.updated") {
    const result = serializeRunUpdate(
      payload.run,
      identity.role
    );

    if (
      !result ||
      (
        target.kind === "run" &&
        result.run.id !== target.id
      )
    ) {
      return null;
    }

    return result;
  }

  if (event === "run.offer") {
    if (target.kind !== "runner") return null;

    return serializeRunOffer(payload, identity.id);
  }

  if (
    event === "runner.status.updated" ||
    event === "runner.location.updated"
  ) {
    if (target.kind !== "runner") return null;

    return serializeRunnerEvent(
      event,
      payload,
      identity.id
    );
  }

  if (!Object.hasOwn(MINIMAL_EVENTS, event)) {
    return null;
  }

  if (!validId(payload.runId)) return null;

  if (event === "run.unavailable") {
    if (
      target.kind !== "runner" ||
      !validId(payload.offerId)
    ) {
      return null;
    }
  } else if (
    target.kind !== "run" ||
    payload.runId !== target.id
  ) {
    return null;
  }

  const result = {};

  for (const key of MINIMAL_EVENTS[event]) {
    if (!Object.hasOwn(payload, key)) continue;

    const value = payload[key];

    if (
      value === null ||
      typeof value === "boolean" ||
      typeof value === "string" ||
      (
        typeof value === "number" &&
        Number.isFinite(value)
      )
    ) {
      result[key] = value;
    }
  }

  return result;
}

function createSecureSocketDelivery({
  io,
  authorization,
  eventAuthorization,
}) {
  if (
    typeof io?.in !== "function" ||
    typeof authorization?.authorizeRoom !== "function" ||
    typeof eventAuthorization?.authorize !== "function"
  ) {
    throw new Error("Invalid secure delivery configuration");
  }

  async function removeRecipient(socket, room) {
    try {
      await socket.leave(room);
    } catch {
      // Continue with disconnection.
    }

    try {
      socket.disconnect(true);
    } catch {
      // Never deliver the denied event.
    }
  }

  async function deliver(room, event, payload, control = {}) {
    const expired = () =>
      control.signal?.aborted === true ||
      (
        Number.isFinite(control.deadline) &&
        Date.now() >= control.deadline
      );
    const target = parseRoom(room);

    const result = {
      delivered: 0,
      denied: 0,
    };

    if (!target || !supportsEvent(event)) {
      return result;
    }

    let sockets;

    try {
      sockets = await io.in(room).fetchSockets();
    } catch {
      return result;
    }

    for (const socket of sockets) {
      if (expired()) {
        return { ...result, failed: true };
      }
      const identity = socket.data?.identity;

      try {
        const authorizedRoom =
          await authorization.authorizeRoom(
            identity,
            target.kind,
            target.id
          );

        if (expired()) {
          return { ...result, failed: true };
        }

        if (authorizedRoom !== room) {
          result.denied += 1;
          await removeRecipient(socket, room);
          continue;
        }

        const safePayload = serialize(
          event,
          payload,
          identity,
          target
        );

        if (!safePayload) {
          result.denied += 1;
          continue;
        }

        const permitted =
          await eventAuthorization.authorize(
            identity,
            event,
            safePayload
          );

        if (expired()) {
          return { ...result, failed: true };
        }

        if (!permitted) {
          result.denied += 1;
          continue;
        }

        // Revalidate after asynchronous event authorization.
        const currentRoom =
          await authorization.authorizeRoom(
            identity,
            target.kind,
            target.id
          );

        if (expired()) {
          return { ...result, failed: true };
        }

        if (currentRoom !== room) {
          result.denied += 1;
          await removeRecipient(socket, room);
          continue;
        }

        if (
          !socket.rooms?.has(room) ||
          identity.exp <= Date.now() / 1000
        ) {
          result.denied += 1;
          continue;
        }

        if (expired()) {
          return { ...result, failed: true };
        }

        socket.emit(event, safePayload);

        result.delivered += 1;
      } catch {
        result.denied += 1;
      }
    }

    return result;
  }

  return { deliver };
}

function createSecureSocketEmitter(
  delivery,
  {
    maxPendingPerRoom = 32,
    maxPendingTotal = 256,
    deliveryTimeoutMs = 5000,
    reportFailure = (code) =>
      console.warn("[secure-socket]", code),
  } = {}
) {
  if (
    typeof delivery?.deliver !== "function" ||
    typeof reportFailure !== "function" ||
    !Number.isSafeInteger(maxPendingPerRoom) ||
    maxPendingPerRoom < 1 ||
    !Number.isSafeInteger(maxPendingTotal) ||
    maxPendingTotal < 1 ||
    !Number.isSafeInteger(deliveryTimeoutMs) ||
    deliveryTimeoutMs < 1 ||
    deliveryTimeoutMs > 60000
  ) {
    throw new Error("Invalid secure emitter configuration");
  }

  const queues = new Map();
  let pendingTotal = 0;

  function report(code) {
    try {
      reportFailure(code);
    } catch {
      // Reporting must not interrupt delivery cleanup.
    }
  }

  function rejectDelivery(code) {
    report(code);

    return Promise.resolve({
      delivered: 0,
      denied: 0,
      failed: true,
    });
  }

  return Object.freeze({
    to(room) {
      return Object.freeze({
        emit(event, payload) {
          if (!parseRoom(room) || !supportsEvent(event)) {
            return rejectDelivery("invalid_event");
          }

          const existing = queues.get(room);
          const pending = existing?.pending || 0;

          if (
            pending >= maxPendingPerRoom ||
            pendingTotal >= maxPendingTotal
          ) {
            return rejectDelivery("queue_capacity");
          }

          const entry = existing || {
            pending: 0,
            tail: Promise.resolve(),
          };

          entry.pending += 1;
          pendingTotal += 1;

          const current = entry.tail
            .catch(() => undefined)
            .then(async () => {
              const controller = new AbortController();
              const deadline =
                Date.now() + deliveryTimeoutMs;

              let timer;

              const failure = () => ({
                delivered: 0,
                denied: 0,
                failed: true,
              });

              const work = Promise.resolve()
                .then(() =>
                  delivery.deliver(room, event, payload, {
                    signal: controller.signal,
                    deadline,
                  })
                )
                .then((result) => {
                  if (controller.signal.aborted) {
                    return failure();
                  }

                  if (result?.failed) {
                    report("delivery_failure");
                  }

                  return result;
                })
                .catch(() => {
                  if (!controller.signal.aborted) {
                    report("delivery_failure");
                  }

                  return failure();
                })
                .finally(() => {
                  // Unfinished work retains its capacity slot.
                  entry.pending -= 1;
                  pendingTotal -= 1;

                  if (
                    entry.pending === 0 &&
                    queues.get(room) === entry
                  ) {
                    queues.delete(room);
                  }
                });

              const timeout = new Promise((resolve) => {
                timer = setTimeout(() => {
                  controller.abort();
                  report("delivery_timeout");
                  resolve(failure());
                }, deliveryTimeoutMs);
              });

              try {
                return await Promise.race([work, timeout]);
              } finally {
                clearTimeout(timer);
              }
            });

          entry.tail = current;
          queues.set(room, entry);

          return current;
        },
      });
    },
  });
}

module.exports = {
  createSecureSocketDelivery,
  createSecureSocketEmitter,
};
