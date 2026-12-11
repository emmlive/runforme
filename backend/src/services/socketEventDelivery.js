const EVENT_FIELDS = Object.freeze({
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

function parseRoom(room) {
  if (typeof room !== "string") return null;

  const match = /^(runner|requester|run):([1-9]\d*)$/.exec(room);

  if (!match) return null;

  const id = Number(match[2]);

  if (!Number.isSafeInteger(id)) return null;

  return { kind: match[1], id };
}

function pickFields(source, fields) {
  const result = {};

  if (!source || typeof source !== "object") {
    return result;
  }

  for (const field of fields) {
    const value = source[field];

    if (
      value === null ||
      typeof value === "string" ||
      typeof value === "boolean" ||
      (typeof value === "number" && Number.isFinite(value))
    ) {
      result[field] = value;
    }
  }

  return result;
}

function createSocketEventDelivery({ io, authorization }) {
  if (
    !io ||
    typeof io.in !== "function" ||
    typeof authorization?.authorizeRoom !== "function"
  ) {
    throw new Error("Invalid event delivery configuration");
  }

  async function deliver(room, event, payload) {
    const target = parseRoom(room);

    const allowed =
      Object.prototype.hasOwnProperty.call(EVENT_FIELDS, event);

    if (!target || !allowed) {
      return { delivered: 0, denied: 0 };
    }

    const safePayload = pickFields(
      payload,
      EVENT_FIELDS[event]
    );

    // This foundation supports only minimal run notifications.
    // Full run objects, offers and location events remain pending.
    if (
      target.kind !== "run" ||
      safePayload.runId !== target.id
    ) {
      return { delivered: 0, denied: 0 };
    }

    let delivered = 0;
    let denied = 0;

    let sockets;

    try {
      sockets = await io.in(room).fetchSockets();
    } catch {
      return { delivered, denied };
    }

    for (const socket of sockets) {
      let permittedRoom = null;

      try {
        permittedRoom = await authorization.authorizeRoom(
          socket.data?.identity,
          target.kind,
          target.id
        );
      } catch {
        permittedRoom = null;
      }

      if (permittedRoom !== room) {
        denied += 1;

        try {
          await socket.leave(room);
        } catch {
          // Disconnect below even if room cleanup fails.
        }

        try {
          socket.disconnect(true);
        } catch {
          // Never emit to a denied recipient.
        }

        continue;
      }

      try {
        if (!socket.rooms?.has(room)) {
          denied += 1;
          continue;
        }

        socket.emit(event, { ...safePayload });
        delivered += 1;
      } catch {
        denied += 1;
      }
    }

    return { delivered, denied };
  }

  return { deliver };
}

module.exports = { createSocketEventDelivery };
