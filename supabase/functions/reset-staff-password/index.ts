// supabase/functions/reset-staff-password/index.ts
//
// Updated from the original: adds rate limiting and password strength
// check aligned with the new 12-character minimum.
//
// Deploy: supabase functions deploy reset-staff-password

import { json, CORS_HEADERS } from "../_shared/cors.ts";
import { requireRole }        from "../_shared/authGuard.ts";
import { checkRateLimit }     from "../_shared/rateLimit.ts";
import { assertUuid }         from "../_shared/sanitize.ts";

const MIN_PASSWORD_LENGTH = 12;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (req.method !== "POST")   return json({ error: "Method not allowed" }, 405);

  try {
    // ── Auth + role check ─────────────────────────────────────────
    const guard = await requireRole(req, ["Owner", "Admin"]);
    if (!guard.ok) return guard.response;

    // ── Rate limit ────────────────────────────────────────────────
    const rl = await checkRateLimit(guard.callerAuthId, "reset-password");
    if (!rl.allowed) return rl.response;

    // ── Parse + validate ──────────────────────────────────────────
    const body = await req.json().catch(() => ({}));
    const { auth_user_id, new_password } = body;

    if (!auth_user_id || !new_password) {
      return json({ error: "auth_user_id and new_password are required" }, 400);
    }
    if (String(new_password).length < MIN_PASSWORD_LENGTH) {
      return json({ error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters` }, 400);
    }

    let cleanAuthUserId: string;
    try { cleanAuthUserId = assertUuid(auth_user_id, "auth_user_id"); }
    catch (e) { return json({ error: (e as Error).message }, 400); }

    // ── Prevent resetting the Owner's own password via this endpoint
    // (Owner uses the normal forgot-password flow or Supabase dashboard)
    const { data: targetProfile } = await guard.admin
      .from("user_profiles")
      .select("roles(name)")
      .eq("auth_user_id", cleanAuthUserId)
      .maybeSingle();

    const targetRole = (targetProfile?.roles as { name?: string } | null)?.name;
    if (targetRole === "Owner" && guard.roleName !== "Owner") {
      return json({ error: "Only the Owner can reset another Owner's password" }, 403);
    }

    // ── Reset password ────────────────────────────────────────────
    const { error } = await guard.admin.auth.admin.updateUserById(
      cleanAuthUserId,
      { password: String(new_password) },
    );

    if (error) return json({ error: error.message }, 400);

    return json({ success: true });
  } catch (err) {
    console.error("[reset-staff-password] Unexpected error:", err);
    return json({ error: err instanceof Error ? err.message : "Unexpected error" }, 500);
  }
});
