// Public build-time configuration only; never put credentials here.
export function supportResources(env = {}) {
  function https(value) {
    if (typeof value !== "string" || /[\s\\]/u.test(value) ||
        Array.from(value).some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) return null;
    try {
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
    } catch { return null; }
  }
  const email = env.VITE_RUNFORME_SUPPORT_EMAIL;
  return {
    email: typeof email === "string" && !/\s/u.test(email) && /^[a-z0-9._+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(email) ? email : null,
    privacy: https(env.VITE_RUNFORME_PRIVACY_URL),
    terms: https(env.VITE_RUNFORME_TERMS_URL),
  };
}
