// ═══════════════════════════════════════════════════════════════════
//  RBAC — Role-Based Access Control (Phase 2, Module 2)
//
//  How a new team member gets access, without needing service-role /
//  admin API calls from the browser:
//   1. Owner creates the person's login in Supabase Dashboard →
//      Authentication → Users (same as the original Phase 1 admin
//      setup) OR invites them from the Employees → Team Access tab,
//      which just creates an unclaimed user_profiles row (email +
//      role, auth_user_id left null).
//   2. The first time that person logs in, loadAccess() below finds
//      the unclaimed row by email and "claims" it by writing their
//      real auth_user_id into it. From then on it's matched directly.
// ═══════════════════════════════════════════════════════════════════
import { sb } from "./supabaseClient.js";

export const access = {
  profile: null,        // user_profiles row
  role: null,            // { id, name }
  permissions: new Set(),
};

export function can(key) {
  return access.permissions.has(key);
}

export function isOwner() {
  return access.role?.name === "Owner";
}

export function currentUserLabel() {
  return access.profile?.full_name || access.profile?.email || "";
}

/**
 * Loads the signed-in user's profile + role + permission set.
 * Returns { ok: true } on success, or { ok: false, reason } if the
 * account has no profile yet or has been suspended.
 */
export async function loadAccess(authUser) {
  let profile = null;

  const byAuthId = await sb.from("user_profiles").select("*, roles(id, name)").eq("auth_user_id", authUser.id).maybeSingle();
  if (byAuthId.error) {
    return { ok: false, reason: "db-error", message: byAuthId.error.message };
  }
  profile = byAuthId.data || null;

  if (!profile) {
    // First login for a pre-provisioned account — claim it by email.
    const claimed = await sb
      .from("user_profiles")
      .update({ auth_user_id: authUser.id, full_name: authUser.user_metadata?.name || null })
      .eq("email", authUser.email)
      .is("auth_user_id", null)
      .select("*, roles(id, name)")
      .maybeSingle();
    if (claimed.error) {
      return { ok: false, reason: "db-error", message: claimed.error.message };
    }
    profile = claimed.data || null;
  }

  if (!profile) {
    access.profile = null;
    access.role = null;
    access.permissions = new Set();
    return { ok: false, reason: "no-profile" };
  }

  if (profile.status === "suspended") {
    access.profile = profile;
    return { ok: false, reason: "suspended" };
  }

  access.profile = profile;
  access.role = profile.roles ? { id: profile.roles.id, name: profile.roles.name } : null;

  if (access.role) {
    const { data: perms } = await sb.from("role_permissions").select("permissions(key)").eq("role_id", access.role.id);
    access.permissions = new Set((perms || []).map((p) => p.permissions?.key).filter(Boolean));
  } else {
    access.permissions = new Set();
  }

  return { ok: true };
}

/** Hides every [data-permission] element the current role can't see, and updates the sidebar role badge. */
export function applyPermissionsToNav() {
  document.querySelectorAll("[data-permission]").forEach((el) => {
    el.style.display = can(el.dataset.permission) ? "" : "none";
  });
  const roleBadge = document.getElementById("sbUserRole");
  if (roleBadge) roleBadge.textContent = (access.role?.name || "No role").toUpperCase();

  // Owner should always have every permission key that exists in the DB.
  // If one is missing, the most common cause is a migration that hasn't
  // been run (or was only partially run) — surface it instead of a
  // silently-hidden nav item.
  if (isOwner()) {
    const expected = ["dashboard", "customers", "stock", "sales", "rc", "reports", "employees", "expenses", "settings", "purchasing", "branches"];
    const missing = expected.filter((key) => !can(key));
    if (missing.length) {
      console.warn(`[Alfa Green ERP] Owner is missing these permissions: ${missing.join(", ")}. Likely cause: a migration script hasn't been run yet, or ran partially. Check sql/ for the matching schema_phase*.sql file.`);
    }
  }
}

/** True if the currently-active panel is one the user can actually see (safety net after nav filtering). */
export function activePanelIsPermitted() {
  const activeNav = document.querySelector(".nav-item.active[data-permission]");
  if (!activeNav) return true; // no permission gate on this panel (e.g. dashboard/profile)
  return can(activeNav.dataset.permission);
}
