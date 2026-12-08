function createSocketAuthorization({ verifyToken, prisma }) {
  async function authenticate(token) {
    if (typeof token !== "string" || !token.trim()) {
      return null;
    }

    try {
      const decoded = await verifyToken(token);

      if (
        !decoded ||
        !Number.isSafeInteger(decoded.userId) ||
        decoded.userId <= 0 ||
        !Number.isSafeInteger(decoded.sessionVersion) ||
        decoded.sessionVersion < 0 ||
        !Number.isFinite(decoded.exp) ||
        decoded.exp <= Date.now() / 1000
      ) {
        return null;
      }

      const user = await prisma.user.findUnique({
        where: { id: decoded.userId },
        select: {
          id: true,
          role: true,
          sessionVersion: true,
          accountStatus: true,
        },
      });

      if (
        !user ||
        user.id !== decoded.userId ||
        user.accountStatus !== "active" ||
        user.sessionVersion !== decoded.sessionVersion ||
        !["runner", "requester"].includes(user.role)
      ) {
        return null;
      }

      return {
        id: user.id,
        role: user.role,
        sessionVersion: user.sessionVersion,
        exp: decoded.exp,
      };
    } catch {
      return null;
    }
  }

  async function authorizeRoom(identity, kind, requestedId) {
    if (
      !identity ||
      !Number.isSafeInteger(requestedId) ||
      requestedId <= 0 ||
      !Number.isFinite(identity.exp) ||
      identity.exp <= Date.now() / 1000
    ) {
      return null;
    }

    try {
      const user = await prisma.user.findUnique({
        where: { id: identity.id },
        select: {
          id: true,
          role: true,
          sessionVersion: true,
          accountStatus: true,
        },
      });

      if (
        !user ||
        user.id !== identity.id ||
        user.accountStatus !== "active" ||
        user.sessionVersion !== identity.sessionVersion ||
        user.role !== identity.role ||
        !["runner", "requester"].includes(user.role)
      ) {
        return null;
      }

      if (kind === "runner" || kind === "requester") {
        return user.role === kind && user.id === requestedId
          ? `${kind}:${user.id}`
          : null;
      }

      if (kind !== "run") {
        return null;
      }

      const run = await prisma.run.findUnique({
        where: { id: requestedId },
        select: {
          id: true,
          requesterId: true,
          assignedRunnerId: true,
        },
      });

      if (!run || run.id !== requestedId) {
        return null;
      }

      const ownsRun =
        user.role === "requester" &&
        run.requesterId === user.id;

      const assignedRunner =
        user.role === "runner" &&
        run.assignedRunnerId === user.id;

      return ownsRun || assignedRunner
        ? `run:${run.id}`
        : null;
    } catch {
      return null;
    }
  }

  return { authenticate, authorizeRoom };
}

module.exports = { createSocketAuthorization };
