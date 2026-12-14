import test from "node:test";
import assert from "node:assert/strict";
import { supportResources } from "./supportResources.js";
test("missing configuration stays unavailable", () => {
  assert.deepEqual(supportResources(), { email: null, privacy: null, terms: null });
});
test("valid public configuration is retained", () => {
  assert.deepEqual(supportResources({
    VITE_RUNFORME_SUPPORT_EMAIL: "support@example.test",
    VITE_RUNFORME_PRIVACY_URL: "https://example.test/privacy",
    VITE_RUNFORME_TERMS_URL: "https://example.test/terms",
  }), { email: "support@example.test", privacy: "https://example.test/privacy", terms: "https://example.test/terms" });
});
test("unsafe destinations are rejected", () => {
  for (const value of ["javascript:alert(1)", "http://example.test", "//example.test", "https://user:pass@example.test", "https://example.test/\nfoo", "https://example.test\\foo"]) {
    assert.equal(supportResources({ VITE_RUNFORME_PRIVACY_URL: value }).privacy, null);
  }
  for (const value of ["support@example.test?bcc=other@example.test", "support@example.test\n", "mailto:support@example.test", "support@example.test,other@example.test"]) {
    assert.equal(supportResources({ VITE_RUNFORME_SUPPORT_EMAIL: value }).email, null);
  }
});
