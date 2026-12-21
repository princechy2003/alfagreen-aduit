// supabase/functions/_shared/authGuard.ts
//
// Verifies the calling user's JWT and checks their role against
// user_profiles -> roles (the same tables js/rbac.js reads on the
// client). Centralized here so every admin-only Edge Function checks
// permissions the exact same way.

import { createClient, SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { json } from "./cors.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

export type Guard =
  | { ok: true; admin: SupabaseClient; callerAuthId: string; roleName: string }
  | { ok: false; response: Response };

/**
 * Verifies the request's Bearer token, looks up the caller's role via
 * user_profiles -> roles, and rejects unless that role name is in
 * `allowedRoles`. Returns an admin (service-role) client for the
 * caller to use afterwards — never expose this client or its key to
 * the browser; it only ever lives inside the Edge Function runtime.
 */
export async function requireRole(req: Request, allowedRoles: string[]): Promise<Guard> {
  const jwt = (req.headers.get("Authorization") || "").replace("Bearer ", "");
  if (!jwt) return { ok: false, response: json({ error: "Missing authorization" }, 401) };

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

  const { data: { user: caller }, error: callerErr } = await admin.auth.getUser(jwt);
  if (callerErr || !caller) return { ok: false, response: json({ error: "Invalid session" }, 401) };

  const { data: profile } = await admin
    .from("user_profiles")
    .select("status, roles(name)")
    .eq("auth_user_id", caller.id)
    .maybeSingle();

  const roleName = (profile?.roles as { name?: string } | null)?.name;

  if (!profile || profile.status !== "active" || !roleName || !allowedRoles.includes(roleName)) {
    return { ok: false, response: json({ error: `Only ${allowedRoles.join(" or ")} can do this` }, 403) };
  }

  return { ok: true, admin, callerAuthId: caller.id, roleName };
}
