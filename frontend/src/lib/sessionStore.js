import {
  Capacitor,
  registerPlugin,
} from "@capacitor/core";

import {
  createSessionStore,
} from "./sessionStoreCore.js";

import { jwtDecode } from "jwt-decode";
import { validateRestoredSession, invalidateUnauthorized } from "./sessionLifecycle.js";

const native = Capacitor.isNativePlatform();

const SecureSession = registerPlugin(
  "SecureSession"
);

const sessionStore = createSessionStore({
  native,
  plugin: SecureSession,
  storage: {
    getItem(key) {
      return window.localStorage.getItem(key);
    },
    setItem(key, value) {
      window.localStorage.setItem(key, value);
    },
    removeItem(key) {
      window.localStorage.removeItem(key);
    },
  },
});

export async function initializeSession() {
  await sessionStore.initialize();
  if (!native) return;

  const apiUrl = import.meta.env.VITE_API_URL || "http://localhost:5050";
  await validateRestoredSession({
    getToken: getSessionToken,
    clearToken: clearSessionToken,
    decodeToken: jwtDecode,
    fetchIdentity: token => fetch(`${apiUrl}/api/me`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    }),
  });
}

export const getSessionToken =
  sessionStore.getToken;

export function invalidateSessionOn401(status, requestToken) {
  return invalidateUnauthorized({
    status, requestToken,
    getToken: getSessionToken,
    clearToken: clearSessionToken,
  });
}

export async function saveSessionToken(value) {
  try {
    await sessionStore.saveToken(value);

    if (sessionStore.getToken() !== value) {
      throw new Error("Session save superseded");
    }
  } catch {
    throw new Error("Session persistence failed");
  }
}

function notifySessionState(state) {
  window.dispatchEvent(
    new CustomEvent("runforme:session-state", {
      detail: { state },
    })
  );
}

export async function clearSessionToken() {
  notifySessionState("clearing");

  try {
    await sessionStore.clearToken();
    notifySessionState("cleared");
  } catch {
    notifySessionState("error");
    throw new Error("Secure session removal failed");
  }
}
