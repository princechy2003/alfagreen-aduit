// ═══════════════════════════════════════════════════════════════════
//  TEAM ACCESS — Phase 2, Module 2 (RBAC admin UI)
//  Lives inside the Employees panel as a tab. Lets an Owner:
//   - invite a team member (creates an unclaimed user_profiles row
//     that self-activates the first time that email signs in)
//   - change someone's role or suspend/reactivate their access
//   - edit which permissions each role grants (checkbox matrix)
// ═══════════════════════════════════════════════════════════════════
import { sb } from "./supabaseClient.js";
import { toast, openModal, closeModal, escapeHtml, required, loadingRow, emptyState, fillSelect, refreshIcons } from "./utils.js";
import { isOwner } from "./rbac.js";
import { state } from "./state.js";

let roles = [];
let permissions = [];
let teamMembers = [];

export async function loadTeamAccess() {
  const [{ data: rolesData }, { data: permsData }] = await Promise.all([
    sb.from("roles").select("*").order("name"),
    sb.from("permissions").select("*").order("sort_order"),
  ]);
  roles = rolesData || [];
  permissions = permsData || [];
  await loadTeamMembers();
  await loadPermissionMatrix();
  fillSelect("teamInviteRole", roles, "Select role", "name");
}

async function loadTeamMembers() {
  document.getElementById("teamTbody").innerHTML = loadingRow(5);
  const { data, error } = await sb.from("user_profiles").select("*, roles(name), branches(name)").order("created_at", { ascending: false });
  if (error) { toast(error.message, "err"); return; }
  teamMembers = data || [];
  renderTeamMembers();
}

function renderTeamMembers() {
  const tbody = document.getElementById("teamTbody");
  if (!tbody) return;
  const unrestrictedRoles = ["Owner", "Admin"];
  tbody.innerHTML = teamMembers.length ? teamMembers.map((m) => `
    <tr>
      <td><strong>${escapeHtml(m.full_name || "—")}</strong><div class="text-muted">${escapeHtml(m.email)}</div></td>
      <td>${escapeHtml(m.roles?.name || "No role")}</td>
      <td>${unrestrictedRoles.includes(m.roles?.name)
        ? `<span class="badge badge-teal">All branches</span>`
        : m.branches?.name
          ? `<span class="badge badge-blue">${escapeHtml(m.branches.name)}</span>`
          : `<span class="badge badge-gray">All branches</span>`}</td>
      <td>${m.auth_user_id ? '<span class="badge badge-green">Active login</span>' : '<span class="badge badge-amber">Awaiting first login</span>'}</td>
      <td><span class="badge ${m.status === "active" ? "badge-green" : "badge-red"}">${m.status}</span></td>
      <td>
        <div class="button-row">
          <button class="btn btn-outline btn-sm" onclick="TeamAccess.changeRole('${m.id}')">Change role</button>
          ${unrestrictedRoles.includes(m.roles?.name) ? "" : `<button class="btn btn-outline btn-sm" onclick="TeamAccess.assignBranch('${m.id}')">Assign branch</button>`}
          ${m.auth_user_id ? `<button class="btn btn-outline btn-sm" onclick="TeamAccess.openResetPassword('${m.id}')">Reset password</button>` : ""}
          <button class="btn ${m.status === "active" ? "btn-red" : "btn-teal"} btn-sm" onclick="TeamAccess.toggleStatus('${m.id}','${m.status}')">${m.status === "active" ? "Suspend" : "Reactivate"}</button>
        </div>
      </td>
    </tr>`).join("") : emptyState("No team members invited yet.", 6);
  refreshIcons();
}

export function initTeamAccess() {
  document.getElementById("btnInviteTeamMember").addEventListener("click", () => {
    document.getElementById("teamInviteForm").reset();
    openModal("modal-invite-team");
  });
  document.getElementById("teamInviteForm").addEventListener("submit", inviteMember);
  document.getElementById("resetPasswordForm").addEventListener("submit", confirmResetPassword);
  document.getElementById("btnGenerateInvitePassword").addEventListener("click", () => {
    document.getElementById("teamInvitePassword").value = generatePassword();
  });
  document.getElementById("btnGenerateResetPassword").addEventListener("click", () => {
    document.getElementById("resetPasswordNew").value = generatePassword();
  });
  document.getElementById("btnConfirmAssignBranch").addEventListener("click", confirmAssignBranch);
}

function generatePassword() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%";
  let pw = "";
  for (let i = 0; i < 12; i++) pw += chars[Math.floor(Math.random() * chars.length)];
  return pw;
}

async function inviteMember(e) {
  e.preventDefault();
  const btn = document.getElementById("teamInviteSaveBtn");
  btn.disabled = true;
  try {
    const email = required(document.getElementById("teamInviteEmail").value, "Email").toLowerCase();
    const full_name = document.getElementById("teamInviteName").value.trim();
    const role_id = required(document.getElementById("teamInviteRole").value, "Role");
    const password = required(document.getElementById("teamInvitePassword").value, "Password");
    if (password.length < 6) throw new Error("Password must be at least 6 characters");

    const { data, error } = await sb.functions.invoke("create-staff-account", {
      body: { email, password, full_name, role_id },
    });
    if (error) throw error;
    if (data?.error) throw new Error(data.error);

    toast(`Account created for ${email} — they can sign in immediately.`);
    closeModal("modal-invite-team");
    await loadTeamMembers();
  } catch (err) {
    toast(err.message || "Could not create the account", "err");
  } finally {
    btn.disabled = false;
  }
}

async function changeRole(id) {
  const member = teamMembers.find((m) => m.id === id);
  if (!member) return;
  const options = roles.map((r) => `${r.name}`).join(", ");
  const choice = prompt(`Set role for ${member.email}\nAvailable roles: ${options}`, member.roles?.name || "");
  if (!choice) return;
  const role = roles.find((r) => r.name.toLowerCase() === choice.trim().toLowerCase());
  if (!role) return toast("That role name doesn't match any existing role.", "err");
  const { error } = await sb.from("user_profiles").update({ role_id: role.id }).eq("id", id);
  if (error) return toast(error.message, "err");
  toast("Role updated");
  await loadTeamMembers();
}

/** Branch-scoped staff access (Phase 3) — Owner assigns which single
    branch a staff member's login can see. Leaving this unset keeps
    them seeing every branch, same as before this feature existed. */
function assignBranch(id) {
  const member = teamMembers.find((m) => m.id === id);
  if (!member) return;
  document.getElementById("assignBranchTargetId").value = id;
  document.getElementById("assignBranchSubtitle").textContent = `${member.full_name || member.email} (${member.email})`;
  fillSelect("assignBranchSelect", state.branches || [], "All branches (unrestricted)", "name");
  document.getElementById("assignBranchSelect").value = member.branch_id || "";
  openModal("modal-assign-branch");
}

async function confirmAssignBranch() {
  const id = document.getElementById("assignBranchTargetId").value;
  const branch_id = document.getElementById("assignBranchSelect").value || null;
  const btn = document.getElementById("btnConfirmAssignBranch");
  btn.disabled = true;
  try {
    const { error } = await sb.from("user_profiles").update({ branch_id }).eq("id", id);
    if (error) throw error;
    toast(branch_id ? "Branch access restricted" : "Branch restriction removed — they can see every branch again");
    closeModal("modal-assign-branch");
    await loadTeamMembers();
  } catch (err) {
    toast(err.message, "err");
  } finally {
    btn.disabled = false;
  }
}

async function toggleStatus(id, currentStatus) {
  const next = currentStatus === "active" ? "suspended" : "active";
  const { error } = await sb.from("user_profiles").update({ status: next }).eq("id", id);
  if (error) return toast(error.message, "err");
  toast(next === "active" ? "Access reactivated" : "Access suspended");
  await loadTeamMembers();
}

/* ── Reset password ────────────────────────────────────────────── */
let resetPasswordTargetId = null;

function openResetPassword(id) {
  const member = teamMembers.find((m) => m.id === id);
  if (!member) return;
  resetPasswordTargetId = member.auth_user_id;
  document.getElementById("resetPasswordForm").reset();
  document.getElementById("resetPasswordSubtitle").textContent = `${member.full_name || member.email} (${member.email})`;
  openModal("modal-reset-password");
}

async function confirmResetPassword(e) {
  e.preventDefault();
  const btn = document.getElementById("resetPasswordSaveBtn");
  btn.disabled = true;
  try {
    const new_password = required(document.getElementById("resetPasswordNew").value, "New password");
    if (new_password.length < 6) throw new Error("Password must be at least 6 characters");

    const { data, error } = await sb.functions.invoke("reset-staff-password", {
      body: { auth_user_id: resetPasswordTargetId, new_password },
    });
    if (error) throw error;
    if (data?.error) throw new Error(data.error);

    toast("Password reset. Share the new password with them securely.");
    closeModal("modal-reset-password");
  } catch (err) {
    toast(err.message || "Could not reset the password", "err");
  } finally {
    btn.disabled = false;
  }
}

/* ── Permissions matrix ─────────────────────────────────────────── */
let rolePermissionMap = {}; // { role_id: Set(permission_id) }

async function loadPermissionMatrix() {
  const { data, error } = await sb.from("role_permissions").select("role_id, permission_id");
  if (error) { toast(error.message, "err"); return; }
  rolePermissionMap = {};
  (data || []).forEach((rp) => {
    if (!rolePermissionMap[rp.role_id]) rolePermissionMap[rp.role_id] = new Set();
    rolePermissionMap[rp.role_id].add(rp.permission_id);
  });
  renderPermissionMatrix();
}

function renderPermissionMatrix() {
  const wrap = document.getElementById("permissionMatrixWrap");
  if (!wrap) return;

  if (!isOwner()) {
    wrap.innerHTML = `<div class="empty-state"><div class="ei">Owner only</div><p>Only the Owner role can edit permissions.</p></div>`;
    return;
  }

  wrap.innerHTML = `
    <div class="tbl-wrap"><table>
      <thead><tr><th>Role</th>${permissions.map((p) => `<th>${escapeHtml(p.label)}</th>`).join("")}</tr></thead>
      <tbody>
        ${roles.map((r) => `
          <tr>
            <td><strong>${escapeHtml(r.name)}</strong></td>
            ${permissions.map((p) => {
              const checked = rolePermissionMap[r.id]?.has(p.id);
              const disabled = r.name === "Owner" ? "disabled" : "";
              return `<td style="text-align:center;"><input type="checkbox" ${checked ? "checked" : ""} ${disabled}
                onchange="TeamAccess.togglePermission('${r.id}','${p.id}',this.checked)" style="width:18px;height:18px;accent-color:var(--forest-500);"></td>`;
            }).join("")}
          </tr>`).join("")}
      </tbody>
    </table></div>
    <p class="field-hint">Owner always has every permission. Changes save immediately.</p>`;
}

async function togglePermission(roleId, permissionId, isChecked) {
  if (isChecked) {
    const { error } = await sb.from("role_permissions").insert({ role_id: roleId, permission_id: permissionId });
    if (error && error.code !== "23505") return toast(error.message, "err");
  } else {
    const { error } = await sb.from("role_permissions").delete().eq("role_id", roleId).eq("permission_id", permissionId);
    if (error) return toast(error.message, "err");
  }
  if (!rolePermissionMap[roleId]) rolePermissionMap[roleId] = new Set();
  isChecked ? rolePermissionMap[roleId].add(permissionId) : rolePermissionMap[roleId].delete(permissionId);
  toast("Permissions updated — affected users will see the change on their next login.");
}

window.TeamAccess = { changeRole, toggleStatus, togglePermission, openResetPassword, assignBranch };
