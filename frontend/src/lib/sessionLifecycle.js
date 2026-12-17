// Native restoration must be verified before authenticated UI is mounted.
export async function invalidateUnauthorized({
  status, requestToken, getToken, clearToken,
}) {
  if (status !== 401 || !requestToken || getToken() !== requestToken) {
    return false;
  }
  await clearToken();
  return true;
}

export async function validateRestoredSession({
  getToken, clearToken, fetchIdentity, decodeToken, now = Date.now,
}) {
  const token = getToken();
  if (!token) return "empty";

  let claims;
  try {
    claims = decodeToken(token);
  } catch {
    claims = null;
  }

  if (!Number.isInteger(claims?.userId) || claims.userId <= 0 ||
      !Number.isInteger(claims.sessionVersion) || claims.sessionVersion < 0 ||
      typeof claims.role !== "string" || !claims.role ||
      !Number.isFinite(claims.exp) || claims.exp <= now() / 1000) {
    if (getToken() !== token) throw new Error("Session changed during validation");
    await clearToken();
    return "cleared";
  }

  // Connectivity failures are not proof of revocation. Keep the encrypted
  // credential, but do not authorize UI access until validation succeeds.
  const response = await fetchIdentity(token);
  if (getToken() !== token) throw new Error("Session changed during validation");

  if (await invalidateUnauthorized({
    status: response.status, requestToken: token, getToken, clearToken,
  })) return "cleared";

  if (!response.ok) throw new Error("Session verification unavailable");

  const data = await response.json();
  if (getToken() !== token || data?.user?.id !== claims.userId ||
      data.user.role !== claims.role) {
    throw new Error("Session identity could not be verified");
  }
  return "validated";
}
