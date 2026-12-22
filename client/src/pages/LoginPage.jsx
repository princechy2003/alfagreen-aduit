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
          Digitize your <em>stock, inquiries &amp; sales</em> in one place.
        </h1>
        <p className="hero-copy">
          Replace paper registers with a simple, fast system built for how your showroom already works.
        </p>
        <div className="hero-points">
          <div><strong>01</strong><span>Vehicle stock tracked from arrival to sale.</span></div>
          <div><strong>02</strong><span>Inquiries and sales in one flow.</span></div>
          <div><strong>03</strong><span>RC, service, finance and reports in one system.</span></div>
        </div>
      </section>

      <section className="auth-panel">
        <div className="auth-card">
          <div className="auth-logo">AG</div>
          <p className="eyebrow">Alfa Green</p>
          <h2>Welcome back</h2>
          <p className="muted">Sign in to open your ERP dashboard.</p>

          {error && <div className="alert alert-error" role="alert">{error}</div>}

          <form onSubmit={handleSubmit} className="auth-form">
            <label>
              Email
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                autoComplete="email"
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
                required
              />
            </label>
            <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
              {submitting ? "Signing in…" : "Sign in"}
            </button>
          </form>

          <p className="auth-footnote">
            Use your Alfa Green ERP account. Contact the Owner if you need access.
          </p>
        </div>
      </section>
    </main>
  );
}
