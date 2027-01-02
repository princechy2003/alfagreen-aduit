// ═══════════════════════════════════════════════════════════════════
//  AUTH — updated for security hardening.
//
//  Changes from original:
//   1. Waits for clientReady before wiring any handlers (required now
//      that supabaseClient.js loads config asynchronously).
//   2. Uses the log-activity Edge Function for login/logout/timeout
//      events — captures the real client IP server-side instead of
//      calling ipify.org (which was a third-party dependency and
//      could be blocked by ad-blockers).
//   3. bestEffortIp() is removed entirely.
// ═══════════════════════════════════════════════════════════════════
import { sb, configOk, clientReady } from "./supabaseClient.js";
import { toast }                     from "./utils.js";
import {
  loadAccess, applyPermissionsToNav,
  currentUserLabel, access,
}                                    from "./rbac.js";
import { stopSessionTimeout }        from "./sessionTimeout.js";

// ── Config ────────────────────────────────────────────────────────
// Same project ref as supabaseClient.js — keep them in sync.
const LOG_ACTIVITY_FN = "/api/log-activity";

let onAuthenticated = null;

// ── Activity logger (server-side IP capture) ───────────────────────
/**
 * Calls the log-activity Edge Function with the user's current JWT so
 * the function can capture the real IP from the request headers.
 * Failures are swallowed — logging should never block authentication.
 */
async function logActivity(action, entityType, description, entityId = null) {
  try {
    const { data: { session } } = await sb.auth.getSession();
    if (!session?.access_token) return;

    await fetch(LOG_ACTIVITY_FN, {
      method:  "POST",
      headers: {
        "Content-Type":  "application/json",
        "Authorization": `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({
        action,
        entity_type:  entityType,
        entity_id:    entityId,
        description,
      }),
      signal: AbortSignal.timeout(4000),
    });
  } catch {
    // Intentionally silent — logging failure must never block the caller
  }
}

// ── Public API ─────────────────────────────────────────────────────
export function initAuth(callback) {
  onAuthenticated = callback;

  // Wait for the async config load before touching `sb`
  clientReady.then(() => _initAuthUI()).catch((err) => {
    const errEl = document.getElementById("authError");
    if (errEl) {
      errEl.innerHTML =
        "<strong>Setup error:</strong> Could not load app configuration. " +
        "Check the browser console for details.";
      errEl.style.display = "block";
    }
    const submitBtn = document.getElementById("authSubmit");
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Sign in unavailable";
    }
    console.error("[auth] clientReady failed:", err);
  });
}

async function _initAuthUI() {
  const form      = document.getElementById("authForm");
  const errEl     = document.getElementById("authError");
  const okEl      = document.getElementById("authSuccess");
  const submitBtn = document.getElementById("authSubmit");

  if (!configOk) {
    errEl.innerHTML =
      "<strong>Setup needed:</strong> App configuration could not be loaded. " +
      "Make sure the <code>app-config</code> Edge Function is deployed and " +
      "<code>CONFIG_ENDPOINT</code> in <code>supabaseClient.js</code> is correct.";
    errEl.style.display = "block";
    submitBtn.disabled = true;
    submitBtn.textContent = "Sign in unavailable";
    document.getElementById("authEmail").disabled    = true;
    document.getElementById("authPassword").disabled = true;
    return;
  }

  // ── Sign-in type tabs (staff / dealer) ────────────────────────
  const dealerForm = document.getElementById("dealerLoginForm");
  const tabs = [...document.querySelectorAll(".ag-tabs [data-mode]")];
  const forms = { staff: form, dealer: dealerForm };
  function setMode(mode) {
    tabs.forEach((t) => t.setAttribute("aria-selected", String(t.dataset.mode === mode)));
    Object.entries(forms).forEach(([key, el]) => { if (el) el.hidden = key !== mode; });
    errEl.style.display = "none";
    okEl.style.display = "none";
  }
  tabs.forEach((t) => t.addEventListener("click", () => setMode(t.dataset.mode)));
  if (new URLSearchParams(location.search).get("dealer") === "1") setMode("dealer");
  [...document.querySelectorAll(".ag-login .reveal")].forEach((button) => {
    button.addEventListener("click", () => {
      const field = button.closest(".password")?.querySelector("input");
      if (!field) return;
      const show = field.type === "password";
      field.type = show ? "text" : "password";
      button.textContent = show ? "Hide" : "Show";
      button.setAttribute("aria-label", button.textContent + " password");
    });
  });
  if (dealerForm) dealerForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    errEl.style.display = "none";
    const button = dealerForm.querySelector("button[type=submit]");
    button.disabled = true;
    button.textContent = "Signing in…";
    try {
      const res = await fetch("/api/dealer-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: document.getElementById("dealerEmail").value.trim(),
          password: document.getElementById("dealerPassword").value,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.token) throw new Error(json.error || "Invalid dealer email or password.");
      sessionStorage.setItem("dealerToken", json.token);
      location.replace("/dealers.html");
    } catch (err) {
      errEl.textContent = err.message || "Could not sign in.";
      errEl.style.display = "block";
      button.disabled = false;
      button.textContent = "Dealer sign in";
    }
  });

  // ── Sign-in ────────────────────────────────────────────────────
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email    = document.getElementById("authEmail").value.trim();
    const password = document.getElementById("authPassword").value;
    errEl.style.display = "none";
    okEl.style.display  = "none";
    submitBtn.disabled      = true;
    submitBtn.textContent   = "Signing in…";

    try {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw error;
      await enterApp(true);
    } catch (err) {
      errEl.textContent   = err.message || "Invalid email or password.";
      errEl.style.display = "block";
    } finally {
      submitBtn.disabled    = false;
      submitBtn.textContent = "Sign in";
    }
  });

  // ── Forgot password ────────────────────────────────────────────
  document.getElementById("forgotPwLink").addEventListener("click", async (e) => {
    e.preventDefault();
    okEl.textContent = 'Ask your branch manager or owner to verify your identity and reset your staff password from Employees. Never share a password here.';
    okEl.style.display = 'block';
  });

  // ── Logout ─────────────────────────────────────────────────────
  document.getElementById("logoutBtn").addEventListener("click", async () => {
    stopSessionTimeout();
    // Log BEFORE signing out so we still have the session token
    await logActivity("auth.logout", "auth", "Signed out");
    await sb.auth.signOut();
    location.reload();
  });

  // ── Resume existing session ────────────────────────────────────
  const { data: { session } } = await sb.auth.getSession();
  if (session) await enterApp(false);
}

async function enterApp(isFreshLogin) {
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return;

  const result = await loadAccess(user);
  if (!result.ok) {
    const errEl = document.getElementById("authError");
    if (result.reason === "suspended") {
      errEl.textContent = "Your account has been suspended. Contact your Owner/Admin.";
    } else if (result.reason === "db-error") {
      errEl.innerHTML =
        "<strong>Database issue:</strong> " + result.message +
        "<br>Make sure all schema migration scripts have been run, then try again.";
    } else {
      errEl.textContent =
        "Your login isn't linked to a team role yet. Ask your Owner/Admin to add " +
        user.email + " under Employees → Team Access, then sign in again.";
    }
    errEl.style.display = "block";
    await sb.auth.signOut();
    return;
  }

  const params = new URLSearchParams(location.search);
  const next = params.get('next');
  const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : null;
  const staffOnly = access.profile?.role_id === 'staff_self';
  const target = staffOnly
    ? (safeNext && !safeNext.startsWith('/legacy') ? safeNext : '/my-profile')
    : (safeNext && safeNext !== '/' ? safeNext : null);
  if (target) {
    sessionStorage.setItem('ag_v2_session', localStorage.getItem('ag_access_token') || '');
    location.replace(target);
    return;
  }
  if (params.get('desk') === 'finance') {
    location.replace('/finance.html');
    return;
  }
  // ── Show the app shell ─────────────────────────────────────────
  document.getElementById("authScreen").classList.add("is-hidden");
  document.body.classList.remove("auth-page");
  document.body.classList.add("dashboard-page");
  document.getElementById("shell").classList.remove("is-hidden");

  const name = currentUserLabel() || user.email;
  document.getElementById("sbUserName").textContent = name;
  document.getElementById("pfName").textContent     = name;
  document.getElementById("pfEmail").textContent    = user.email;
  document.getElementById("pfId").textContent       = user.id;
  document.getElementById("pfRole").textContent     = access.role?.name || "No role assigned";
  document.getElementById("topDate").textContent    = new Date().toLocaleDateString(undefined, {
    weekday: "long", month: "short", day: "numeric",
  });

  applyPermissionsToNav();

  if (isFreshLogin) {
    // Fire and forget — server captures the real IP from request headers
    logActivity("auth.login", "auth", "Signed in");
  }

  if (typeof onAuthenticated === "function") await onAuthenticated(user);
}
