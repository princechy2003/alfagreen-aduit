// supabase/functions/_shared/rateLimit.ts
//
// Per-user, per-action rate limiting backed by the `rate_limit_counters`
// table. Call checkRateLimit() at the top of any Edge Function that
// performs a sensitive write.
//
// Limits are intentionally generous — they exist to block scripts and
// brute-force, not to slow down legitimate users.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { json } from "./cors.ts";

const SUPABASE_URL        = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY    = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

// ── Configured limits ─────────────────────────────────────────────
export const LIMITS: Record<string, { maxPerMinute: number; maxPerHour: number }> = {
  "create-staff":     { maxPerMinute: 5,  maxPerHour: 20  },
  "reset-password":   { maxPerMinute: 5,  maxPerHour: 20  },
  "create-sale":      { maxPerMinute: 30, maxPerHour: 300 },
  "create-expense":   { maxPerMinute: 20, maxPerHour: 200 },
  "log-activity":     { maxPerMinute: 60, maxPerHour: 600 },
  "create-backup":    { maxPerMinute: 2,  maxPerHour: 10  },
  "generate-report":  { maxPerMinute: 10, maxPerHour: 100 },
};

// ── Result type ───────────────────────────────────────────────────
export type RateLimitResult =
  | { allowed: true }
  | { allowed: false; response: Response };

/**
 * Check whether `userId` has exceeded the rate limit for `action`.
 * Returns { allowed: true } if within limits, or { allowed: false, response }
 * with a 429 response ready to return to the caller.
 *
 * Usage:
 *   const rl = await checkRateLimit(guard.callerAuthId, "create-sale");
 *   if (!rl.allowed) return rl.response;
 */
export async function checkRateLimit(
  userId:  string,
  action:  string,
): Promise<RateLimitResult> {
  const limits = LIMITS[action];
  if (!limits) return { allowed: true }; // No limit configured → pass through

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  const now   = Math.floor(Date.now() / 1000);

  // ── Per-minute window ─────────────────────────────────────────
  const minuteKey = `rl:${userId}:${action}:m:${Math.floor(now / 60)}`;
  const { data: minuteData, error: minuteErr } = await admin.rpc(
    "increment_rate_counter",
    { p_key: minuteKey, p_window_seconds: 60, p_max: limits.maxPerMinute },
  );

  if (minuteErr) {
    console.error("[rateLimit] DB error:", minuteErr.message);
    return { allowed: true }; // fail-open: don't block users if the counter DB is down
  }

  if (!minuteData?.allowed) {
    return {
      allowed: false,
      response: json(
        {
          error: "Too many requests. Please wait a moment and try again.",
          retry_after_seconds: 60,
        },
        429,
      ),
    };
  }

  // ── Per-hour window ───────────────────────────────────────────
  const hourKey = `rl:${userId}:${action}:h:${Math.floor(now / 3600)}`;
  const { data: hourData, error: hourErr } = await admin.rpc(
    "increment_rate_counter",
    { p_key: hourKey, p_window_seconds: 3600, p_max: limits.maxPerHour },
  );

  if (hourErr) {
    console.error("[rateLimit] DB error (hour window):", hourErr.message);
    return { allowed: true };
  }

  if (!hourData?.allowed) {
    return {
      allowed: false,
      response: json(
        {
          error: "Hourly limit reached. Please try again later.",
          retry_after_seconds: 3600,
        },
        429,
      ),
    };
  }

  return { allowed: true };
}
