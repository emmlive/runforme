export function createSessionStore({
  native,
  plugin,
  storage,
}) {
  let token = null;
  let initialized = false;
  let revision = 0;
  let queue = Promise.resolve();

  function serialize(operation) {
    const pending = queue.then(operation);
    queue = pending.catch(() => {});
    return pending;
  }

  function removeLegacyToken() {
    storage.removeItem("token");
  }

  function initialize() {
    if (!native) {
      initialized = true;
      return Promise.resolve();
    }

    return serialize(async () => {
      if (initialized) return;

      token = null;
      const current = revision;

      try {
        removeLegacyToken();

        const result = await plugin.loadToken();

        if (current === revision) {
          token =
            result?.hasToken &&
            typeof result.token === "string" &&
            result.token.length > 0
              ? result.token
              : null;
        }

        initialized = true;
      } catch {
        token = null;
        throw new Error("Secure session initialization failed");
      }
    });
  }

  function getToken() {
    if (native) return token;

    try {
      return storage.getItem("token");
    } catch {
      return null;
    }
  }

  async function saveToken(value) {
    if (typeof value !== "string" || !value.length) {
      throw new Error("Invalid session credential");
    }

    if (!native) {
      storage.setItem("token", value);
      return;
    }

    if (!initialized) {
      throw new Error("Secure session not initialized");
    }

    const current = ++revision;
    token = null;

    return serialize(async () => {
      removeLegacyToken();
      await plugin.saveToken({ token: value });

      if (current === revision) {
        token = value;
      }
    });
  }

  async function clearToken() {
    ++revision;
    token = null;

    if (!native) {
      storage.removeItem("token");
      return;
    }

    return serialize(async () => {
      await plugin.clearToken();
      removeLegacyToken();
    });
  }

  return {
    initialize,
    getToken,
    saveToken,
    clearToken,
  };
}
