// ═══════════════════════════════════════════════════════════════════
//  SESSION TIMEOUT — Security hardening update.
//
//  Changes from original:
//   1. Uses the log-activity Edge Function for the timeout event
//      so the server captures the real IP (same pattern as auth.js).
//   2. Uses a local const for the Edge Function URL — only one place
//      to update when the project ref changes.
// ═══════════════════════════════════════════════════════════════════
import { sb } from "./supabaseClient.js";
import { toast } from "./utils.js";

// ── Config ────────────────────────────────────────────────────────
// Keep this in sync with auth.js
const LOG_ACTIVITY_FN =
  "https://YOUR-PROJECT-REF.supabase.co/functions/v1/log-activity";

const TIMEOUT_MINUTES = 30;
const WARNING_MINUTES = 1;

let timeoutId  = null;
let warningId  = null;
let warned     = false;

// ── Internal helpers ──────────────────────────────────────────────
async function logTimeout() {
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
        action:      "auth.timeout",
        entity_type: "auth",
        entity_id:   null,
        description: `Signed out — inactive for ${TIMEOUT_MINUTES} minutes`,
      }),
      signal: AbortSignal.timeout(4000),
    });
  } catch {
    // Logging failure must never block the sign-out
  }
}

function resetTimers() {
  clearTimeout(timeoutId);
  clearTimeout(warningId);
  warned = false;

  warningId = setTimeout(() => {
    warned = true;
    toast(
      `You'll be signed out in ${WARNING_MINUTES} minute for inactivity — ` +
      `move your mouse to stay signed in.`,
      "err",
    );
  }, (TIMEOUT_MINUTES - WARNING_MINUTES) * 60 * 1000);

  timeoutId = setTimeout(async () => {
    await logTimeout();          // server captures real IP
    await sb.auth.signOut();
    location.reload();
  }, TIMEOUT_MINUTES * 60 * 1000);
}

// ── Public API ────────────────────────────────────────────────────
export function initSessionTimeout() {
  ["mousemove", "keydown", "click", "touchstart", "scroll"].forEach((evt) => {
    document.addEventListener(evt, resetTimers, { passive: true });
  });
  resetTimers();
}

export function stopSessionTimeout() {
  clearTimeout(timeoutId);
  clearTimeout(warningId);
}
