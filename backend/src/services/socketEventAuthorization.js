function validId(value) {
  return Number.isSafeInteger(value) && value > 0;
}

function createSocketEventAuthorization({ prisma }) {
  if (
    typeof prisma?.run?.findUnique !== "function" ||
    typeof prisma?.offer?.findUnique !== "function"
  ) {
    throw new Error("Invalid event authorization configuration");
  }

  async function authorize(identity, event, payload) {
    if (
      !identity ||
      !validId(identity.id) ||
      !["runner", "requester"].includes(identity.role)
    ) {
      return false;
    }

    try {
      if (
        event === "runner.status.updated" ||
        event === "runner.location.updated"
      ) {
        return (
          identity.role === "runner" &&
          payload?.runnerId === identity.id
        );
      }

      if (
        event === "run.offer" ||
        event === "run.unavailable"
      ) {
        if (identity.role !== "runner") {
          return false;
        }

        const offerId =
          event === "run.offer"
            ? payload?.offer?.id
            : payload?.offerId;

        const runId =
          event === "run.offer"
            ? payload?.run?.id
            : payload?.runId;

        if (!validId(offerId) || !validId(runId)) {
          return false;
        }

        const offer = await prisma.offer.findUnique({
          where: { id: offerId },
          select: {
            id: true,
            runId: true,
            runnerId: true,
            status: true,
          },
        });

        if (
          !offer ||
          offer.id !== offerId ||
          offer.runnerId !== identity.id ||
          offer.runId !== runId
        ) {
          return false;
        }

        if (event === "run.unavailable") {
          return offer.status === "rejected";
        }

        if (offer.status !== "pending") {
          return false;
        }

        const run = await prisma.run.findUnique({
          where: { id: runId },
          select: {
            id: true,
            status: true,
            assignedRunnerId: true,
            handoffEligibility: true,
            holdAmount: true,
            authorizationStatus: true,
          },
        });

        return Boolean(
          run &&
          run.id === runId &&
          run.status === "open" &&
          run.assignedRunnerId === null &&
          run.handoffEligibility === "eligible" &&
          (
            run.holdAmount === 0 ||
            run.authorizationStatus === "authorized"
          )
        );
      }

      const permittedRunEvents = [
        "run.updated",
        "run.assigned",
        "run.secure_hold_updated",
        "run.receipt_uploaded",
        "run.delivery_confirmed",
        "run.manual_review_approved",
        "run.completed",
      ];

      if (!permittedRunEvents.includes(event)) {
        return false;
      }

      const runId =
        event === "run.updated"
          ? payload?.run?.id
          : payload?.runId;

      if (!validId(runId)) {
        return false;
      }

      const run = await prisma.run.findUnique({
        where: { id: runId },
        select: {
          id: true,
          requesterId: true,
          assignedRunnerId: true,
        },
      });

      if (!run || run.id !== runId) {
        return false;
      }

      return (
        (
          identity.role === "requester" &&
          run.requesterId === identity.id
        ) ||
        (
          identity.role === "runner" &&
          run.assignedRunnerId === identity.id
        )
      );
    } catch {
      return false;
    }
  }

  return { authorize };
}

module.exports = { createSocketEventAuthorization };
