import { useState } from "react";
import brandMark from "../assets/brand-mark.svg";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";
import { defaultPath } from "../navigation.js";

function safeNext(value) {
  return value && value.startsWith("/") && !value.startsWith("//") && !value.startsWith("/login") ? value : null;
}

export default function LoginPage() {
  const { user, loading, login } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get("next") || "");
  const [mode, setMode] = useState(params.get("dealer") === "1" ? "dealer" : "staff");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [dealerSubmitting, setDealerSubmitting] = useState(false);

  if (!loading && user && mode === "staff") {
    return <Navigate to={next || "/"} replace />;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const result = await login(email.trim(), password);
      const landing = result?.landing && result.landing !== "/" ? result.landing : null;
      navigate(next || landing || defaultPath(result?.profile) || "/", { replace: true });
    } catch (err) {
      setError(err.message || "Could not sign in.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDealer(e) {
    e.preventDefault();
    setError("");
    setDealerSubmitting(true);
    try {
      const res = await fetch("/api/dealer-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.token) throw new Error(json.error || "Invalid dealer email or password.");
      sessionStorage.setItem("dealerToken", json.token);
      window.location.replace("/dealers.html");
    } catch (err) {
      setError(err.message || "Could not sign in.");
      setDealerSubmitting(false);
    }
  }

  function switchMode(value) {
    setMode(value);
    setError("");
    setNotice("");
  }

  return (
    <main className="auth-page">
      <section className="auth-hero">
        <img className="brand-mark" src={brandMark} alt="" aria-hidden="true" />
        <p className="eyebrow">ALFA GREEN · EV SHOWROOM ERP</p>
        <h1>
          Stock, sales, RC and finance <em>in one place</em>.
        </h1>
        <p className="hero-copy">
          One sign in for staff and dealers. The ERP opens the right workspace for your role.
        </p>
      </section>

      <section className="auth-panel">
        <div className="auth-card">
          <img className="auth-logo" src={brandMark} alt="" aria-hidden="true" />
          <p className="eyebrow">Alfa Green</p>
          <h2>Welcome back</h2>
          <div className="tabs" role="tablist" aria-label="Sign in type">
            <button type="button" role="tab" aria-selected={mode === "staff"} className={mode === "staff" ? "selected" : ""} onClick={() => switchMode("staff")}>Staff</button>
            <button type="button" role="tab" aria-selected={mode === "dealer"} className={mode === "dealer" ? "selected" : ""} onClick={() => switchMode("dealer")}>Dealer</button>
          </div>
          <p className="muted">Sign in with your ERP email and assigned password.</p>

          {error && <div className="alert alert-error" role="alert">{error}</div>}
          {notice && <div className="alert alert-success" role="status">{notice}</div>}

          <form onSubmit={mode === "dealer" ? handleDealer : handleSubmit} className="auth-form">
            <label>
              Email
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={mode === "dealer" ? "dealer@company.com" : "you@company.com"}
                autoComplete="username"
                required
              />
            </label>
            <label>
              Password
              <input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Your password"
                autoComplete="current-password"
                maxLength={256}
                required
              />
            </label>
            <button type="button" className="btn btn-outline" style={{ alignSelf: "flex-start" }} onClick={() => setShowPassword((v) => !v)}>
              {showPassword ? "Hide password" : "Show password"}
            </button>
            <button type="submit" className="btn btn-primary btn-block" disabled={mode === "dealer" ? dealerSubmitting : submitting}>
              {mode === "dealer" ? (dealerSubmitting ? "Signing in…" : "Dealer sign in") : (submitting ? "Signing in…" : "Sign in")}
            </button>
          </form>

          <p className="auth-footnote">
            Forgot password? Ask your branch manager or owner to reset your staff password from Employees. Never share a password here.
          </p>
          <p className="auth-footnote">
            ERP login IDs may end in gmail.com; they are not Gmail mailbox accounts.
          </p>
        </div>
      </section>
    </main>
  );
}
