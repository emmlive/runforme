import { useState } from "react";
import axios from "axios";
import AuthLayout from "./components/auth/AuthLayout";
import AuthFeedback from "./components/auth/AuthFeedback";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5050";
const NEUTRAL_MESSAGE =
  "If an account exists for that email and recovery is available, instructions will be sent.";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (!email || loading) {
      return;
    }

    try {
      setLoading(true);
      await axios.post(`${API_URL}/api/auth/forgot-password`, { email });
      setMessage(NEUTRAL_MESSAGE);
    } catch {
      setMessage(NEUTRAL_MESSAGE);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Recover your account"
      description="Enter your email address to receive secure password reset instructions."
      footer={<a href="/">Back to sign in</a>}
    >
      <form
        className="rf-auth-form"
        onSubmit={handleSubmit}
        aria-busy={loading}
        noValidate
      >
        <div className="rf-auth-field">
          <label htmlFor="recovery-email">Email address</label>

          <input
            id="recovery-email"
            name="email"
            className="rf-auth-input"
            placeholder="you@example.com"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            disabled={loading}
            required
          />
        </div>

        <button
          className="rf-auth-submit"
          type="submit"
          disabled={loading || !email}
        >
          {loading ? "Sending..." : "Send reset instructions"}
        </button>

        {message ? (
          <AuthFeedback tone="notice" message={message} />
        ) : null}
      </form>
    </AuthLayout>
  );
}
