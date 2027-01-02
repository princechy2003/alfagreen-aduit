import { useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";

export default function LoginPage() {
  const { user, loading, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (!loading && user) {
    return <Navigate to={location.state?.from?.pathname || "/"} replace />;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await login(email.trim(), password);
      navigate(location.state?.from?.pathname || "/", { replace: true });
    } catch (err) {
      setError(err.message || "Could not sign in.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-hero">
        <div className="brand-mark">AG</div>
        <p className="eyebrow">EV SHOWROOM ERP</p>
        <h1>
          Manage your <em>people and showroom</em> in one place.
        </h1>
        <p className="hero-copy">
          Staff attendance, stock custody, dealer sales and collection accountability.
        </p>
        <div className="hero-points">

        </div>
      </section>

      <section className="auth-panel">
        <div className="auth-card">
          <div className="auth-logo">AG</div>
          <p className="eyebrow">Alfa Green</p>
          <h2>Welcome back</h2>
          <p className="muted">Sign in with your ERP email and assigned password.</p>

          {error && <div className="alert alert-error" role="alert">{error}</div>}

          <form onSubmit={handleSubmit} className="auth-form">
            <label>
              Email
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                autoComplete="username"
                required
              />
            </label>
            <label>
              Password
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Your password"
                autoComplete="current-password"
                maxLength={256}
                required
              />
            </label>
            <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
              {submitting?"Please wait…":"Sign in"}
            </button>
          </form>

          <p className="auth-footnote">
            ERP login IDs may end in gmail.com; they are not Gmail mailbox accounts.
          </p>
        </div>
      </section>
    </main>
  );
}
