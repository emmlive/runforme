import { useState } from "react";
import axios from "axios";
import AuthLayout from "./components/auth/AuthLayout";
import AuthFeedback from "./components/auth/AuthFeedback";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5050";

export default function SignUp() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("requester");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [completed, setCompleted] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const handleSignUp = async (event) => {
    event.preventDefault();

    if (loading || completed) {
      return;
    }

    setError("");

    const normalizedEmail = email.trim().toLowerCase();

    if (!normalizedEmail || !password) {
      setError("Please enter email and password");
      return;
    }

    if (password.length < 12 || password.length > 128) {
      setError("Password must be between 12 and 128 characters.");
      return;
    }

    try {
      setLoading(true);

      await axios.post(`${API_URL}/api/auth/register`, {
        email: normalizedEmail,
        password,
        role,
      });

      setPassword("");
      setShowPassword(false);
      setCompleted(true);
    } catch (err) {
      if (err.response?.status === 409) {
        setError("An account with this email already exists.");
        return;
      }

      setError("Sign up failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title={completed ? "Account created." : "Get moving."}
      description={
        completed
          ? "Your RUNFORME account is ready."
          : "Create your RUNFORME account and get started."
      }
      footer={
        completed ? null : (
          <>
            Already have an account? <a href="/">Sign in</a>
          </>
        )
      }
    >
      {completed ? (
        <div className="rf-auth-form">
          <AuthFeedback
            tone="notice"
            message="Account created. Please sign in."
          />

          <a
            href="/"
            className="rf-auth-submit rf-auth-submit-link"
          >
            Continue to sign in
          </a>
        </div>
      ) : (
        <form
          className="rf-auth-form"
          onSubmit={handleSignUp}
          noValidate
          aria-busy={loading}
        >
          <AuthFeedback message={error} />

          <div className="rf-auth-field">
            <label htmlFor="signup-email">Email address</label>
            <input
              id="signup-email"
              name="email"
              className="rf-auth-input"
              type="email"
              autoComplete="username"
              placeholder="you@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={loading}
              required
            />
          </div>

          <div className="rf-auth-field">
            <label htmlFor="signup-password">Password</label>

            <div className="rf-auth-password">
              <input
                id="signup-password"
                name="password"
                className="rf-auth-input"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                placeholder="Create your password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                minLength={12}
                maxLength={128}
                aria-describedby="signup-password-guidance"
                disabled={loading}
                required
              />

              <button
                type="button"
                className="rf-auth-password-toggle"
                aria-controls="signup-password"
                aria-pressed={showPassword}
                onClick={() => setShowPassword(!showPassword)}
                disabled={loading}
              >
                Show password
              </button>
            </div>

            <p
              id="signup-password-guidance"
              className="rf-auth-guidance"
            >
              Use between 12 and 128 characters.
            </p>
          </div>

          <fieldset
            className="rf-auth-role-group"
            disabled={loading}
          >
            <legend>How will you use RUNFORME?</legend>

            <div className="rf-auth-role-options">
              <label className="rf-auth-role-option">
                <input
                  type="radio"
                  name="role"
                  value="requester"
                  checked={role === "requester"}
                  onChange={(event) => setRole(event.target.value)}
                />
                <strong>Requester</strong>
                <span>Get errands done.</span>
              </label>

              <label className="rf-auth-role-option">
                <input
                  type="radio"
                  name="role"
                  value="runner"
                  checked={role === "runner"}
                  onChange={(event) => setRole(event.target.value)}
                />
                <strong>Runner</strong>
                <span>Complete errands.</span>
              </label>
            </div>
          </fieldset>

          <button
            type="submit"
            className="rf-auth-submit"
            disabled={loading}
          >
            {loading ? "Creating account..." : "Create account"}
          </button>
        </form>
      )}
    </AuthLayout>
  );
}
