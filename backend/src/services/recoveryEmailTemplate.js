const BRAND_LOGO_URL =
  "https://runforme-frontend.onrender.com/brand/runforme-logo.png";

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderRecoveryEmail({ resetUrl, expiresAt }) {
  const parsedUrl = new URL(resetUrl);

  if (
    parsedUrl.protocol !== "https:" ||
    parsedUrl.username ||
    parsedUrl.password ||
    parsedUrl.pathname !== "/reset-password" ||
    !parsedUrl.searchParams.get("token")
  ) {
    throw new Error("Recovery delivery failed");
  }

  if (
    !(expiresAt instanceof Date) ||
    !Number.isFinite(expiresAt.getTime())
  ) {
    throw new Error("Recovery delivery failed");
  }

  const safeUrl = escapeHtml(resetUrl);
  const expiryDate = new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(expiresAt);

  const expiryTime = new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(expiresAt);

  const expiry = escapeHtml(
    `${expiryDate}, at ${expiryTime} UTC`
  );

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Reset your RUNFORME password</title>
</head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f1f5f9;">
    <tr>
      <td align="center" style="padding:32px 12px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px;background:#ffffff;border:1px solid #e2e8f0;border-radius:20px;">
          <tr>
            <td align="center" style="padding:32px 24px;background:#ffffff;border-radius:20px 20px 0 0;">
              <img src="${BRAND_LOGO_URL}" width="240" alt="RUNFORME" style="display:block;width:240px;max-width:100%;height:auto;border:0;">
              <p style="margin:16px 0 0;color:#64748b;font-size:13px;">
                Your errands. Your time.
              </p>
            </td>
          </tr>
          <tr>
            <td style="height:4px;background:#00c5ed;font-size:0;line-height:0;">&nbsp;</td>
          </tr>
          <tr>
            <td style="padding:36px 28px;">
              <p style="margin:0 0 14px;color:#0369a1;font-size:12px;font-weight:bold;letter-spacing:1.4px;">
                ACCOUNT SECURITY
              </p>
              <h1 style="margin:0 0 20px;font-size:29px;line-height:1.2;color:#071b35;">
                Reset your password
              </h1>
              <p style="margin:0 0 16px;color:#475569;font-size:16px;line-height:1.7;">
                We received a request to reset your RUNFORME password.
              </p>
              <p style="margin:0 0 28px;color:#475569;font-size:16px;line-height:1.7;">
                Select the button below to create a new password and regain access to your account.
              </p>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td align="center" bgcolor="#071b35" style="border-radius:12px;">
                    <a href="${safeUrl}" style="display:block;padding:18px 20px;color:#ffffff;background:#071b35;border-radius:12px;text-decoration:none;font-size:16px;font-weight:bold;">
                      Reset my password
                    </a>
                  </td>
                </tr>
              </table>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin-top:24px;background:#f1f5f9;border-radius:12px;">
                <tr>
                  <td style="padding:18px;">
                    <p style="margin:0 0 8px;font-size:14px;color:#0f172a;font-weight:bold;">
                      Secure recovery link
                    </p>
                    <p style="margin:0;color:#475569;font-size:13px;line-height:1.6;">
                      This link expires 30 minutes after it was issued.<br>Expires: ${expiry}.
                    </p>
                  </td>
                </tr>
              </table>

              <p style="margin:26px 0 12px;color:#64748b;font-size:13px;line-height:1.7;">
                If the button does not work, copy the following address into your browser:
              </p>
              <p style="margin:0 0 24px;font-size:12px;line-height:1.6;word-break:break-all;color:#475569;">
                ${safeUrl}
              </p>

              <p style="margin:0 0 28px;color:#64748b;font-size:14px;line-height:1.7;">
                If you did not request a password reset, you can safely ignore this email.
              </p>

              <p style="margin:0;padding-top:22px;border-top:1px solid #e2e8f0;color:#071b35;font-size:15px;font-weight:bold;">
                The RUNFORME Team
              </p>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:24px;background:#071b35;color:#b4c5da;border-radius:0 0 20px 20px;">
              <p style="margin:0 0 6px;font-size:12px;">
                Secure account notification
              </p>
              <p style="margin:0;font-size:11px;">
                RUNFORME
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

module.exports = {
  renderRecoveryEmail,
};
