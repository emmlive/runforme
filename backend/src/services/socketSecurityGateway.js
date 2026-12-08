function installSocketSecurityGateway(io, authorization) {
  if (
    !io ||
    typeof io.use !== "function" ||
    typeof io.on !== "function" ||
    typeof authorization?.authenticate !== "function" ||
    typeof authorization?.authorizeRoom !== "function"
  ) {
    throw new Error("Invalid socket security configuration");
  }

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake?.auth?.token;
      const identity = await authorization.authenticate(token);

      if (!identity) {
        return next(new Error("Unauthorized"));
      }

      socket.data.identity = identity;

      return next();
    } catch {
      return next(new Error("Unauthorized"));
    }
  });

  io.on("connection", (socket) => {
    const identity = socket.data.identity;

    if (!identity) {
      socket.disconnect(true);
      return;
    }

    const handleJoin = (kind) => async (requestedId, ack) => {
      const respond =
        typeof ack === "function" ? ack : () => {};

      try {
        const room = await authorization.authorizeRoom(
          identity,
          kind,
          requestedId
        );

        if (!room || !socket.connected) {
          return respond({
            ok: false,
            error: "Unauthorized",
          });
        }

        await socket.join(room);

        return respond({ ok: true });
      } catch {
        return respond({
          ok: false,
          error: "Unauthorized",
        });
      }
    };

    socket.on("join.runner", handleJoin("runner"));
    socket.on("join.requester", handleJoin("requester"));
    socket.on("join.run", handleJoin("run"));
  });
}

function installSocketSessionMonitor(
  io,
  authorization,
  {
    intervalMs = 30000,
    validationTimeoutMs = 5000,
  } = {}
) {
  if (
    typeof io?.on !== "function" ||
    typeof authorization?.authorizeRoom !== "function" ||
    !Number.isSafeInteger(intervalMs) ||
    intervalMs < 10 ||
    !Number.isSafeInteger(validationTimeoutMs) ||
    validationTimeoutMs < 10
  ) {
    throw new Error("Invalid session monitor configuration");
  }

  io.on("connection", (socket) => {
    const identity = socket.data?.identity;

    if (
      !identity ||
      !["runner", "requester"].includes(identity.role) ||
      !Number.isSafeInteger(identity.id) ||
      identity.id <= 0 ||
      !Number.isFinite(identity.exp)
    ) {
      socket.disconnect(true);
      return;
    }

    let stopped = false;
    let timer = null;
    let deadline = null;

    function stop() {
      stopped = true;

      clearTimeout(timer);
      clearTimeout(deadline);
    }

    function disconnect() {
      stop();

      if (socket.connected) {
        socket.disconnect(true);
      }
    }

    socket.once("disconnect", stop);

    async function validate() {
      if (
        stopped ||
        !socket.connected ||
        identity.exp <= Date.now() / 1000
      ) {
        disconnect();
        return;
      }

      deadline = setTimeout(
        disconnect,
        validationTimeoutMs
      );

      deadline.unref?.();

      try {
        const ownRoom =
          `${identity.role}:${identity.id}`;

        const permitted =
          await authorization.authorizeRoom(
            identity,
            identity.role,
            identity.id
          );

        if (
          stopped ||
          !socket.connected ||
          permitted !== ownRoom
        ) {
          disconnect();
          return;
        }

        for (const room of [...socket.rooms]) {
          if (stopped || !socket.connected) return;

          if (room === socket.id || room === ownRoom) {
            continue;
          }

          const match = /^run:([1-9]\d*)$/.exec(room);

          if (!match) {
            disconnect();
            return;
          }

          const runId = Number(match[1]);

          const authorizedRun =
            await authorization.authorizeRoom(
              identity,
              "run",
              runId
            );

          if (
            stopped ||
            !socket.connected
          ) {
            return;
          }

          if (authorizedRun !== room) {
            disconnect();
            return;
          }
        }
      } catch {
        disconnect();
        return;
      } finally {
        clearTimeout(deadline);
      }

      schedule();
    }

    function schedule() {
      if (stopped || !socket.connected) return;

      const remaining =
        identity.exp * 1000 - Date.now();

      if (remaining <= 0) {
        disconnect();
        return;
      }

      timer = setTimeout(
        () => void validate(),
        Math.min(intervalMs, remaining)
      );

      timer.unref?.();
    }

    schedule();
  });
}

module.exports = {
  installSocketSecurityGateway,
  installSocketSessionMonitor,
};
