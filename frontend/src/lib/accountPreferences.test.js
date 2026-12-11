import test from "node:test";
import assert from "node:assert/strict";
import { defaultPreferences, preferenceKey, normalizePreferences, readPreferences, applyPreferences, clearAppliedPreferences } from "./accountPreferences.js";
test("preferences are isolated by valid account identifier", () => {
  assert.notEqual(preferenceKey(1), preferenceKey(2));
  for (const id of [null, undefined, 0, -1, "1", 1.5]) assert.equal(preferenceKey(id), null);
});
test("invalid preference values and unknown fields are discarded", () => {
  assert.deepEqual(normalizePreferences({ theme: "invalid", largeText: "true", contrast: 1, reduceMotion: true, email: "fixture@example.invalid" }), { ...defaultPreferences, reduceMotion: true });
});
test("unavailable and malformed storage fall back to safe defaults", () => {
  for (const storage of [undefined, { getItem() { throw Error("blocked"); } }, { getItem: () => "{" }, { getItem: () => "null" }]) assert.deepEqual(readPreferences(preferenceKey(1), storage), defaultPreferences);
});
test("stored preferences use the requested account key", () => {
  const storage = { getItem: key => key === preferenceKey(1) ? '{"theme":"dark","largeText":true}' : null };
  assert.deepEqual(readPreferences(preferenceKey(1), storage), { ...defaultPreferences, theme: "dark", largeText: true });
  assert.deepEqual(readPreferences(preferenceKey(2), storage), defaultPreferences);
});
test("root application and sign-out cleanup preserve unrelated attributes", () => {
  const root = { dataset: { unrelated: "yes" } };
  applyPreferences(root, { theme: "dark", largeText: true, contrast: true, reduceMotion: true });
  assert.deepEqual(root.dataset, { unrelated: "yes", rfTheme: "dark", rfLarge: "true", rfContrast: "true", rfReducedMotion: "true" });
  clearAppliedPreferences(root);
  assert.deepEqual(root.dataset, { unrelated: "yes" });
});
