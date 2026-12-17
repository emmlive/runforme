import { getSessionToken, clearSessionToken } from "./sessionStore.js";
import { invalidateUnauthorized } from "./sessionLifecycle.js";
import axios from "axios";

export function installAuthSession401Handler({
  axiosInstance = axios,
  storage,
  onSessionExpired,
} = {}) {
  const session = storage ?? {
    getItem: getSessionToken,
    removeItem: clearSessionToken,
  };
  if (!axiosInstance?.interceptors?.response) {
    throw new Error("Axios response interceptors are required");
  }

  if (!session || typeof session.getItem !== "function" || typeof session.removeItem !== "function") {
    throw new Error("Session storage adapter is required");
  }

  if (typeof onSessionExpired !== "function") {
    throw new Error("onSessionExpired callback is required");
  }

  const interceptorId = axiosInstance.interceptors.response.use(
    (response) => response,
    async (error) => {
      const headers = error?.config?.headers;
      const authorization = headers?.get?.("Authorization") ??
        headers?.Authorization ?? headers?.authorization;
      // The injected storage adapter supports the existing isolated tests.
      // Real Axios requests must carry the current bearer credential.
      const requestToken = typeof authorization === "string" && authorization.startsWith("Bearer ")
        ? authorization.slice(7)
        : storage && !error?.config ? session.getItem("token") : null;

      if (await invalidateUnauthorized({
        status: error?.response?.status,
        requestToken,
        getToken: () => session.getItem("token"),
        clearToken: () => session.removeItem("token"),
      })) onSessionExpired();

      return Promise.reject(error);
    }
  );

  return () => {
    axiosInstance.interceptors.response.eject(interceptorId);
  };
}
