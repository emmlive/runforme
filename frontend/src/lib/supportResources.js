// Public build-time configuration only; never put credentials here.
export function supportResources(env = {}) {
  function https(value) {
    if (typeof value !== "string" || /[\s\\\u0000-\u001f\u007f]/u.test(value)) return null;
    try {
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
    } catch { return null; }
  }
  const email = env.VITE_RUNFORME_SUPPORT_EMAIL;
  return {
    email: typeof email === "string" && /^[a-z0-9._+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(email) ? email : null,
    privacy: https(env.VITE_RUNFORME_PRIVACY_URL),
    terms: https(env.VITE_RUNFORME_TERMS_URL),
  };
}
