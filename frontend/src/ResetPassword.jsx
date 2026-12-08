import { useState } from "react";
import axios from "axios";
import AuthLayout from "./components/auth/AuthLayout";
import AuthFeedback from "./components/auth/AuthFeedback";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5050";

const PASSWORD_MIN_LENGTH = 12;
const PASSWORD_MAX_LENGTH = 128;

const PASSWORD_GUIDANCE =
  "Password must be between 12 and 128 characters.";

const INVALID_LINK_COPY = "Invalid or expired reset link";

const SUCCESS_COPY =
  "Password reset successfully. Please sign in again.";

export default function ResetPassword() {
  const [token] = useState(
    () => new URLSearchParams(window.location.search).get("token")
  );

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(token ? "" : INVALID_LINK_COPY);
  const [completed, setCompleted] = useState(false);

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (loading || completed) {
      return;
    }

    setMessage("");
    setError("");

    if (!token) {
      setError(INVALID_LINK_COPY);
      return;
    }

    if (
      newPassword.length < PASSWORD_MIN_LENGTH ||
      newPassword.length > PASSWORD_MAX_LENGTH
    ) {
      setError(PASSWORD_GUIDANCE);
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    try {
      setLoading(true);

      await axios.post(`${API_URL}/api/auth/reset-password`, {
        token,
        newPassword,
      });

      setNewPassword("");
      setConfirmPassword("");
      setShowPassword(false);
      setShowConfirmation(false);
      setCompleted(true);
      setMessage(SUCCESS_COPY);

      // Remove the consumed reset credential from the visible URL.
      window.history.replaceState(
        window.history.state,
        "",
        window.location.pathname
      );
    } catch {
      setError(INVALID_LINK_COPY);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title={
        completed
          ? "Password updated."
          : !token
            ? "Reset link unavailable."
            : "Create a new password."
      }
      description={
        completed
          ? "You can now securely access your RUNFORME account."
          : !token
            ? "Request new recovery instructions to continue."
            : "Choose a unique password to protect your account."
      }
      footer={<a href="/">Back to login</a>}
    >
      {!token ? (
        <div className="rf-auth-form">
          <AuthFeedback message={INVALID_LINK_COPY} />

          <a
            href="/forgot-password"
            className="rf-auth-submit rf-auth-submit-link"
          >
            Request a new reset link
          </a>
        </div>
      ) : completed ? (
        <div className="rf-auth-form">
          <AuthFeedback tone="notice" message={message} />

          <a
            href="/"
            className="rf-auth-submit rf-auth-submit-link"
          >
            Return to login
          </a>
        </div>
      ) : (
        <form
          className="rf-auth-form"
          onSubmit={handleSubmit}
          noValidate
          aria-busy={loading}
        >
          <p id="reset-password-guidance" className="rf-auth-guidance">
            {PASSWORD_GUIDANCE}
          </p>

          <AuthFeedback message={error} />

          <div className="rf-auth-field">
            <label htmlFor="reset-password">New password</label>

            <div className="rf-auth-password">
              <input
                id="reset-password"
                name="newPassword"
                className="rf-auth-input"
                placeholder="New password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                minLength={PASSWORD_MIN_LENGTH}
                maxLength={PASSWORD_MAX_LENGTH}
                aria-describedby="reset-password-guidance"
                disabled={loading}
                required
              />

              <button
                type="button"
                className="rf-auth-password-toggle"
                aria-controls="reset-password"
                aria-pressed={showPassword}
                onClick={() => setShowPassword(!showPassword)}
                disabled={loading}
              >
                Show password
              </button>
            </div>
          </div>

          <div className="rf-auth-field">
            <label htmlFor="reset-confirmation">Confirm password</label>

            <div className="rf-auth-password">
              <input
                id="reset-confirmation"
                name="confirmPassword"
                className="rf-auth-input"
                placeholder="Confirm new password"
                type={showConfirmation ? "text" : "password"}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                minLength={PASSWORD_MIN_LENGTH}
                maxLength={PASSWORD_MAX_LENGTH}
                disabled={loading}
                required
              />

              <button
                type="button"
                className="rf-auth-password-toggle"
                aria-controls="reset-confirmation"
                aria-pressed={showConfirmation}
                onClick={() => setShowConfirmation(!showConfirmation)}
                disabled={loading}
              >
                Show password
              </button>
            </div>
          </div>

          <button
            className="rf-auth-submit"
            type="submit"
            disabled={loading || !newPassword || !confirmPassword}
          >
            {loading ? "Resetting..." : "Reset password"}
          </button>

          {error === INVALID_LINK_COPY ? (
            <a href="/forgot-password">Request a new reset link</a>
          ) : null}
        </form>
      )}
    </AuthLayout>
  );
}
