export const defaultPreferences = Object.freeze({ theme: "system", largeText: false, contrast: false, reduceMotion: false, keepRunNotices: false });
export function preferenceKey(userId) {
  return Number.isInteger(userId) && userId > 0 ? "runforme:menu:preferences:" + userId : null;
}
export function normalizePreferences(value) {
  const stored = value && typeof value === "object" ? value : {};
  return {
    theme: ["system", "light", "dark"].includes(stored.theme) ? stored.theme : "system",
    largeText: stored.largeText === true,
    contrast: stored.contrast === true,
    reduceMotion: stored.reduceMotion === true,
    keepRunNotices: stored.keepRunNotices === true,
  };
}
export function readPreferences(key, storage) {
  if (!key) return { ...defaultPreferences };
  try { return normalizePreferences(JSON.parse(storage.getItem(key) || "{}")); }
  catch { return { ...defaultPreferences }; }
}
export function applyPreferences(root, value) {
  const p = normalizePreferences(value);
  root.dataset.rfTheme = p.theme;
  root.dataset.rfLarge = String(p.largeText);
  root.dataset.rfContrast = String(p.contrast);
  root.dataset.rfReducedMotion = String(p.reduceMotion);
  root.dataset.rfKeepRunNotices = String(p.keepRunNotices);
}
export function clearAppliedPreferences(root) {
  for (const key of ["rfTheme", "rfLarge", "rfContrast", "rfReducedMotion", "rfKeepRunNotices"]) delete root.dataset[key];
}
