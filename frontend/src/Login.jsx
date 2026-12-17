import { saveSessionToken } from "./lib/sessionStore.js";
import { getSessionToken } from "./lib/sessionStore.js";
import { useEffect, useState } from "react";
import axios from "axios";
import AuthLayout from "./components/auth/AuthLayout";
import AuthFeedback from "./components/auth/AuthFeedback";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5050";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("requester");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    const token = getSessionToken();

    if (token) {
      window.location.href = "/";
    }
  }, []);

  const handleLogin = async (event) => {
    event.preventDefault();

    if (loading) {
      return;
    }

    setError("");

    if (!email || !password) {
      setError("Please enter email and password");
      return;
    }

    try {
      setLoading(true);

      const res = await axios.post(`${API_URL}/api/auth/login`, {
        email,
        password,
        role,
      });

      if (!res.data?.token) {
        throw new Error("No token received");
      }

      await saveSessionToken(res.data.token);
      window.location.href = "/";
    } catch {
      setError("Login failed. Check credentials.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Welcome back."
      description="Your errands. Your time. Your RUNFORME."
      footer={
        <>
          New to RUNFORME? <a href="/signup">Sign up</a>
        </>
      }
    >
      <form
        className="rf-auth-form"
        onSubmit={handleLogin}
        noValidate
        aria-busy={loading}
      >
        <AuthFeedback message={error} />

        <div className="rf-auth-field">
          <label htmlFor="login-email">Email address</label>
          <input
            id="login-email"
            className="rf-auth-input"
            type="email"
            name="email"
            autoComplete="username"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={loading}
            required
          />
        </div>

        <div className="rf-auth-field">
          <label htmlFor="login-password">Password</label>

          <div className="rf-auth-password">
            <input
              id="login-password"
              className="rf-auth-input"
              type={showPassword ? "text" : "password"}
              name="password"
              autoComplete="current-password"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={loading}
              required
            />

            <button
              type="button"
              className="rf-auth-password-toggle"
              aria-controls="login-password"
              aria-pressed={showPassword}
              onClick={() => setShowPassword(!showPassword)}
              disabled={loading}
            >
              Show password
            </button>
          </div>
        </div>

        <div className="rf-auth-field">
          <label htmlFor="login-role">Account type</label>
          <select
            id="login-role"
            className="rf-auth-input rf-auth-select"
            value={role}
            onChange={(e) => setRole(e.target.value)}
            disabled={loading}
          >
            <option value="requester">Requester</option>
            <option value="runner">Runner</option>
          </select>
        </div>

        <div className="rf-auth-recovery-link">
          <a href="/forgot-password">Forgot password?</a>
        </div>

        <button
          className="rf-auth-submit"
          type="submit"
          disabled={loading}
        >
          {loading ? "Signing in..." : "Sign in"}
        </button>
      </form>
    </AuthLayout>
  );
}
