import { useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../auth/AuthContext.jsx";

const STAFF_PASSWORD_MIN = 8;

export default function LoginPage() {
  const { user, loading, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [activation,setActivation]=useState(false);
  const [code,setCode]=useState("");
  const [success,setSuccess]=useState("");
  const [confirm,setConfirm]=useState("");

  if (!loading && user) {
    return <Navigate to={location.state?.from?.pathname || "/"} replace />;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      if(activation){
        if(password!==confirm)throw new Error("Passwords do not match.");
        await api("/api/v2/staff-activate",{method:"POST",body:{email:email.trim().toLowerCase(),code:code.trim(),password}});
        // Clear the one-time credential even if opening the session fails.
        setActivation(false);setCode("");setPassword("");setConfirm("");setSuccess("Account activated. Sign in with your new password.");
        try { await login(email.trim().toLowerCase(),password); navigate("/",{replace:true}); } catch { /* Activation succeeded; a normal password sign-in can be retried. */ }
        return;
      }
      await login(email.trim(), password);
      navigate(location.state?.from?.pathname || "/", { replace: true });
    } catch (err) {
      if(!activation&&err.status===428&&err.data?.setupRequired===true){
        // Kept only in this component's memory, never in session/local storage.
        setCode(password);setPassword("");setConfirm("");setActivation(true);setSuccess("Temporary password accepted. Choose your own permanent password to continue.");
      }else setError(err.message || "Could not sign in.");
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
          <h2>{activation?"Activate staff account":"Welcome back"}</h2>
          <p className="muted">{activation?"Use the private temporary password issued by your Owner or Admin, then choose your own permanent password.":"Sign in with your ERP email and password. New employees may use the temporary password issued by their Owner or Admin."}</p>

          {success&&<div role="status" className="notice good">{success}</div>}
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
            {activation&&<label>Temporary password / activation code<input type="password" value={code} onChange={e=>setCode(e.target.value)} required autoComplete="off" /></label>}
            <label>
              {activation?`New password (${STAFF_PASSWORD_MIN}+ characters)`:"Password"}
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Your password"
                autoComplete={activation?"new-password":"current-password"}
                minLength={activation?STAFF_PASSWORD_MIN:undefined}
                maxLength={activation?72:256}
                required
              />
            </label>
            {activation&&<label>Confirm new password<input type="password" value={confirm} onChange={e=>setConfirm(e.target.value)} autoComplete="new-password" minLength={STAFF_PASSWORD_MIN} required /></label>}
            <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
              {submitting?"Please wait…":activation?"Activate account":"Sign in"}
            </button>
          </form>

          <button className="btn btn-outline btn-block" type="button" onClick={()=>{setActivation(v=>!v);setError("");setSuccess("");setCode("");setPassword("");setConfirm("");}}>{activation?"Back to sign in":"First-time staff setup"}</button>
          <p className="auth-footnote">
            ERP login IDs may end in gmail.com; they are not Gmail mailbox accounts.
          </p>
        </div>
      </section>
    </main>
  );
}
