// supabase/functions/create-staff-account/index.ts
//
// Updated from the original: adds rate limiting and stricter input
// validation. Everything else is unchanged.
//
// Deploy: supabase functions deploy create-staff-account

import { json, CORS_HEADERS } from "../_shared/cors.ts";
import { requireRole }        from "../_shared/authGuard.ts";
import { checkRateLimit }     from "../_shared/rateLimit.ts";
import { assertString, assertUuid } from "../_shared/sanitize.ts";

const MIN_PASSWORD_LENGTH = 12; // up from 6 — matches the Supabase Auth setting

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (req.method !== "POST")   return json({ error: "Method not allowed" }, 405);

  try {
    // ── Auth + role check ─────────────────────────────────────────
    const guard = await requireRole(req, ["Owner", "Admin"]);
    if (!guard.ok) return guard.response;

    // ── Rate limit ────────────────────────────────────────────────
    const rl = await checkRateLimit(guard.callerAuthId, "create-staff");
    if (!rl.allowed) return rl.response;

    // ── Parse + validate ──────────────────────────────────────────
    const body = await req.json().catch(() => ({}));

    const { email, password, full_name, role_id, employee_id } = body;

    if (!email || !isValidEmail(String(email))) {
      return json({ error: "A valid email address is required" }, 400);
    }
    if (!password || String(password).length < MIN_PASSWORD_LENGTH) {
      return json({ error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters` }, 400);
    }

    let cleanRoleId: string;
    try { cleanRoleId = assertUuid(role_id, "role_id"); }
    catch (e) { return json({ error: (e as Error).message }, 400); }

    const cleanEmail    = String(email).trim().toLowerCase();
    const cleanName     = full_name ? assertString(full_name, "full_name", 200) : null;
    const cleanEmpId    = employee_id
      ? (() => { try { return assertUuid(employee_id, "employee_id"); } catch { return null; } })()
      : null;

    // ── Validate role exists ──────────────────────────────────────
    const { data: role } = await guard.admin
      .from("roles")
      .select("id, name")
      .eq("id", cleanRoleId)
      .maybeSingle();

    if (!role) return json({ error: "That role no longer exists" }, 400);

    // Prevent creating another Owner (only one Owner should exist)
    if (role.name === "Owner") {
      return json({ error: "Cannot create additional Owner accounts" }, 403);
    }

    // ── Check for duplicate ───────────────────────────────────────
    const { data: existingProfile } = await guard.admin
      .from("user_profiles")
      .select("id, auth_user_id")
      .eq("email", cleanEmail)
      .maybeSingle();

    if (existingProfile?.auth_user_id) {
      return json(
        { error: "This person already has a login. Use Reset Password instead." },
        409,
      );
    }

    // ── Create Supabase Auth user ─────────────────────────────────
    const { data: created, error: createErr } = await guard.admin.auth.admin.createUser({
      email:          cleanEmail,
      password:       String(password),
      email_confirm:  true,
      user_metadata:  { name: cleanName },
    });

    if (createErr || !created?.user) {
      return json({ error: createErr?.message ?? "Could not create the login" }, 400);
    }

    // ── Upsert user_profiles row ──────────────────────────────────
    const profilePayload = {
      auth_user_id: created.user.id,
      email:        cleanEmail,
      full_name:    cleanName,
      role_id:      cleanRoleId,
      employee_id:  cleanEmpId,
      status:       "active",
    };

    const { error: profileErr } = existingProfile
      ? await guard.admin.from("user_profiles").update(profilePayload).eq("id", existingProfile.id)
      : await guard.admin.from("user_profiles").insert(profilePayload);

    if (profileErr) {
      // Roll back the auth user to avoid orphaned login with no profile
      await guard.admin.auth.admin.deleteUser(created.user.id);
      return json({ error: "Could not save profile: " + profileErr.message }, 400);
    }

    return json({ success: true, auth_user_id: created.user.id });
  } catch (err) {
    console.error("[create-staff-account] Unexpected error:", err);
    return json({ error: err instanceof Error ? err.message : "Unexpected error" }, 500);
  }
});
