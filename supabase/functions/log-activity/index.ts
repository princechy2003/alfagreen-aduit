// supabase/functions/log-activity/index.ts
//
// Drop-in replacement for calling sb.rpc("fn_log_activity", ...) from
// the browser. Advantages over the old approach:
//
//  1. Real client IP captured from request headers (not self-reported
//     by the browser via ipify.org).
//  2. Calls fn_log_activity_edge() (service-role variant) which
//     accepts the user identity as explicit parameters — avoids the
//     auth.uid() = NULL problem that occurs when service-role is used.
//  3. Rate-limited.
//  4. Action whitelist prevents log injection.
//
// Deploy: supabase functions deploy log-activity

import { createClient }       from "https://esm.sh/@supabase/supabase-js@2";
import { CORS_HEADERS, json } from "../_shared/cors.ts";
import { checkRateLimit }     from "../_shared/rateLimit.ts";

const SUPABASE_URL     = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

// Whitelist — prevents arbitrary strings being written to the audit log
const ALLOWED_ACTIONS = new Set([
  "auth.login",
  "auth.logout",
  "auth.timeout",
  "auth.password_reset_requested",
]);

const ALLOWED_ENTITY_TYPES = new Set([
  "auth", "sale", "expense", "vehicle", "employee", "customer",
]);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (req.method !== "POST")   return json({ error: "Method not allowed" }, 405);

  // ── Authenticate ────────────────────────────────────────────────
  const jwt = (req.headers.get("Authorization") || "").replace("Bearer ", "").trim();
  if (!jwt) return json({ error: "Missing authorization" }, 401);

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  const { data: { user }, error: userErr } = await admin.auth.getUser(jwt);
  if (userErr || !user) return json({ error: "Invalid session" }, 401);

  // ── Rate limit ──────────────────────────────────────────────────
  const rl = await checkRateLimit(user.id, "log-activity");
  if (!rl.allowed) return rl.response;

  // ── Parse + validate body ───────────────────────────────────────
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }

  const action      = String(body.action      ?? "").trim();
  const entityType  = String(body.entity_type ?? "").trim();
  const description = String(body.description ?? "").trim().slice(0, 500);
  const entityId    = body.entity_id ? String(body.entity_id) : null;

  if (!ALLOWED_ACTIONS.has(action)) {
    return json({ error: `action '${action}' is not allowed via this endpoint` }, 400);
  }
  if (!ALLOWED_ENTITY_TYPES.has(entityType)) {
    return json({ error: `entity_type '${entityType}' is not allowed` }, 400);
  }

  // ── Capture real IP from request headers ────────────────────────
  const clientIp =
    req.headers.get("cf-connecting-ip")                      ??
    req.headers.get("x-real-ip")                             ??
    req.headers.get("x-forwarded-for")?.split(",")[0].trim() ??
    null;

  // ── Write via fn_log_activity_edge (passes user identity explicitly)
  const { error: rpcErr } = await admin.rpc("fn_log_activity_edge", {
    p_user_id:    user.id,
    p_user_email: user.email,
    p_action:     action,
    p_entity_type: entityType,
    p_entity_id:  entityId,
    p_description: description,
    p_ip:         clientIp,
  });

  if (rpcErr) {
    console.error("[log-activity] RPC error:", rpcErr.message);
    return json({ error: "Failed to write activity log" }, 500);
  }

  return json({ success: true, ip_captured: !!clientIp });
});
