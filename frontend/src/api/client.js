import { getSessionToken, invalidateSessionOn401 } from "../lib/sessionStore.js";
const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5050";

export async function apiRequest(endpoint, options = {}) {
  const token = getSessionToken();

  const res = await fetch(`${API_URL}${endpoint}`, {
    method: options.method || "GET",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
    body: options.body
      ? JSON.stringify(options.body)
      : undefined,
  });

  let data = {};

  try {
    data = await res.json();
  } catch {
    console.warn("⚠️ Non-JSON response");
  }

  /* ======================================================
     🔥 AUTO LOGOUT ON 401 (CRITICAL FIX)
  ====================================================== */

  await invalidateSessionOn401(res.status, token);

  /* ======================================================
     ERROR HANDLING
  ====================================================== */

  if (!res.ok) {
    console.error("❌ API ERROR:", data);
    const error = new Error(data?.error || "Request failed");
    error.response = { status: res.status };
    throw error;
  }

  return data;
}
