const test = require("node:test");
const assert = require("node:assert/strict");

const {
  renderRecoveryEmail,
} = require("./recoveryEmailTemplate");

const {
  createProductionRecoveryDelivery,
} = require("./recoveryDelivery");

const expiresAt = new Date("2030-01-01T00:30:00.000Z");

const resetUrl =
  "https://runforme-frontend.onrender.com/reset-password?token=synthetic-token";

test("premium recovery email contains official branding", () => {
  const html = renderRecoveryEmail({ resetUrl, expiresAt });

  assert.match(html, /brand\/runforme-logo\.png/);
  assert.match(html, /alt="RUNFORME"/);
  assert.match(html, /Reset your password/);
  assert.match(html, /Reset my password/);
  assert.match(html, /Secure account notification/);
});

test("HTML email preserves reset destination and expiry", () => {
  const html = renderRecoveryEmail({ resetUrl, expiresAt });

  assert.ok(html.includes(`href="${resetUrl}"`));
  assert.ok(html.includes("January 1, 2030, at 12:30 AM UTC"));
  assert.match(html, /did not request a password reset/);
});

test("HTML email escapes query delimiters and markup", () => {
  const url =
    `${resetUrl}&extra="<example>"`;

  const html = renderRecoveryEmail({
    resetUrl: url,
    expiresAt,
  });

  assert.ok(
    html.includes("&amp;extra=&quot;&lt;example&gt;&quot;")
  );

  assert.equal(html.includes("<example>"), false);
});

test("unsafe reset URL protocols fail closed", () => {
  for (const url of [
    "javascript:alert(1)",
    "http://example.test/reset-password?token=synthetic-token",
    "https://user:pass@example.test/reset-password?token=synthetic-token",
    "https://example.test/other?token=synthetic-token",
    "https://example.test/reset-password",
  ]) {
    assert.throws(
      () => renderRecoveryEmail({ resetUrl: url, expiresAt })
    );
  }
});

test("invalid expiration fails closed", () => {
  assert.throws(
    () => renderRecoveryEmail({
      resetUrl,
      expiresAt: new Date("invalid"),
    })
  );
});

test("email contains no executable scripts or tokenized images", () => {
  const html = renderRecoveryEmail({ resetUrl, expiresAt });

  assert.doesNotMatch(html, /<script\b/i);

  const images = html.match(/<img\b[^>]*>/gi) || [];

  assert.equal(images.length, 1);
  assert.doesNotMatch(images[0], /synthetic-token|[?&]token=/i);
});

test("mocked delivery sends HTML and plain text in one request", async () => {
  const calls = [];

  const delivery = createProductionRecoveryDelivery({
    enabled: true,
    apiKey: "synthetic-key",
    fromEmail: "RUNFORME <recovery@example.test>",
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      return { ok: true };
    },
  });

  const result = await delivery.deliverPasswordReset({
    email: "recipient@example.test",
    resetUrl,
    expiresAt,
  });

  assert.deepEqual(result, { delivered: true });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://api.resend.com/emails");

  const body = JSON.parse(calls[0].options.body);

  assert.equal(body.from, "RUNFORME <recovery@example.test>");
  assert.deepEqual(body.to, ["recipient@example.test"]);
  assert.equal(body.subject, "Reset your RUNFORME password");
  assert.ok(body.text.includes(resetUrl));
  assert.ok(body.text.includes(expiresAt.toISOString()));
  assert.ok(body.html.includes(`href="${resetUrl}"`));
  assert.ok(body.html.includes("January 1, 2030, at 12:30 AM UTC"));
});

test("disabled delivery never calls the provider", async () => {
  let calls = 0;

  const delivery = createProductionRecoveryDelivery({
    enabled: false,
    apiKey: "synthetic-key",
    fromEmail: "recovery@example.test",
    fetchImpl: async () => {
      calls++;
      throw new Error("Unexpected provider call");
    },
  });

  const result = await delivery.deliverPasswordReset({
    email: "recipient@example.test",
    resetUrl,
    expiresAt,
  });

  assert.deepEqual(result, { delivered: false });
  assert.equal(calls, 0);
});

test("HTML expiration uses a readable UTC deadline", () => {
  const html = renderRecoveryEmail({
    resetUrl,
    expiresAt: new Date("2026-11-27T08:55:43.198Z"),
  });

  assert.ok(
    html.includes("November 27, 2026, at 8:55 AM UTC")
  );

  assert.ok(
    html.includes("30 minutes after it was issued")
  );

  assert.equal(
    html.includes("2026-11-27T08:55:43.198Z"),
    false
  );
});

test("HTML expiration preserves afternoon UTC time", () => {
  const html = renderRecoveryEmail({
    resetUrl,
    expiresAt: new Date("2030-07-04T18:45:00.000Z"),
  });

  assert.ok(
    html.includes("July 4, 2030, at 6:45 PM UTC")
  );
});
