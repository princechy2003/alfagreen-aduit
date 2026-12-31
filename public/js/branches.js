// ═══════════════════════════════════════════════════════════════════
//  BRANCHES — Phase 3, Module 1
//  CRUD is Owner-only (gated by the "branches" permission), but every
//  role can read state.branches to populate the branch switcher and
//  the branch_id selects on other forms.
// ═══════════════════════════════════════════════════════════════════
import { sb } from "./supabaseClient.js";
import { state, setCache, setActiveBranch } from "./state.js";
import {
  toast, openModal, closeModal, escapeHtml, required,
  loadingRow, emptyState, debounce, fillSelect, refreshIcons,
} from "./utils.js";
import { access, isOwner } from "./rbac.js";

export async function loadBranches() {
  const tbody = document.getElementById("branchesTbody");
  if (tbody) tbody.innerHTML = loadingRow(5);
  const { data, error } = await sb.from("branches").select("*").order("name");
  if (error) {
    // 42P01 = "relation does not exist" — the clearest signal that
    // schema_phase3_round1.sql hasn't been run on this database yet.
    if (error.code === "42P01") {
      console.error("[Alfa Green ERP] The 'branches' table doesn't exist yet. Run sql/schema_phase3_round1.sql in Supabase → SQL Editor, then reload.");
      toast("Branches aren't set up yet — run schema_phase3_round1.sql in Supabase, then reload", "err");
    } else {
      toast(error.message, "err");
    }
    return;
  }
  setCache("branches", data);
  renderBranches();
  fillBranchSelects();
  renderBranchSwitcher();
}

/** Every branch_id <select> across the app (vehicle form, expense form,
    purchase form, employee form, inquiry form, transfer modal) draws
    from this single source so a new branch shows up everywhere at once. */
export function fillBranchSelects() {
  const active = (state.branches || []).filter((b) => b.status === "active");
  ["vehicleBranch", "expenseBranch", "purchaseBranch", "employeeBranch", "inquiryBranch", "transferToBranch", "sparePartBranch", "jobBranch", "journalEntryBranch"].forEach((id) => {
    if (document.getElementById(id)) fillSelect(id, active, "Select branch", "name");
  });
}

function filteredBranches() {
  const q = (document.getElementById("branchSearch")?.value || "").toLowerCase();
  return (state.branches || []).filter((b) =>
    (b.name || "").toLowerCase().includes(q) || (b.code || "").toLowerCase().includes(q)
  );
}

export function renderBranches() {
  const rows = filteredBranches();
  const tbody = document.getElementById("branchesTbody");
  const cards = document.getElementById("branchesCards");
  if (!tbody) return;

  tbody.innerHTML = rows.length ? rows.map((b) => `
    <tr>
      <td><strong>${escapeHtml(b.name)}</strong></td>
      <td>${escapeHtml(b.code)}</td>
      <td>${escapeHtml(b.manager_name || "—")}</td>
      <td>${escapeHtml(b.phone || "—")}</td>
      <td><span class="badge ${b.status === "active" ? "badge-green" : "badge-gray"}">${b.status}</span></td>
      <td>
        <div class="button-row" style="flex-wrap:nowrap;">
          <button class="btn btn-outline btn-sm btn-icon" title="Edit" onclick="Branches.edit('${b.id}')"><span data-lucide="pencil"></span></button>
          <button class="btn btn-red btn-sm btn-icon" title="Deactivate" onclick="Branches.remove('${b.id}')"><span data-lucide="trash-2"></span></button>
        </div>
      </td>
    </tr>`).join("") : emptyState("No branches match your search.", 6);

  cards.innerHTML = rows.length ? rows.map((b) => `
    <div class="record-card">
      <div class="record-card-head">
        <div><div class="record-card-title">${escapeHtml(b.name)}</div><div class="record-card-subtitle">${escapeHtml(b.code)}</div></div>
        <span class="badge ${b.status === "active" ? "badge-green" : "badge-gray"}">${b.status}</span>
      </div>
      <div class="record-copy">${escapeHtml(b.manager_name || "No manager set")} ${b.phone ? "· " + escapeHtml(b.phone) : ""}</div>
      <div class="card-actions">
        <button class="btn btn-outline btn-sm" onclick="Branches.edit('${b.id}')">Edit</button>
        <button class="btn btn-red btn-sm" onclick="Branches.remove('${b.id}')">Deactivate</button>
      </div>
    </div>`).join("") : emptyState("No branches match your search.");

  refreshIcons();
}

/** Owner-only switcher in the topbar — filters branch-aware panels
    (Dashboard, Vehicles, Sales, Expenses, Employees, Reports) down to
    one branch, or shows everything when set to "All branches". */
/** Every role can read state.branches to populate branch_id selects, but
    the switcher itself only makes sense for people who can actually see
    more than one branch — a branch-scoped staff member's login is now
    genuinely restricted by RLS, so offering them a switcher that just
    returns empty results for every other branch would be confusing. */
export function renderBranchSwitcher() {
  const sel = document.getElementById("branchSwitcher");
  if (!sel) return;
  const active = (state.branches || []).filter((b) => b.status === "active");

  const isRestricted = !isOwner() && access.role?.name !== "Admin" && access.profile?.branch_id;
  if (isRestricted) {
    const myBranch = active.find((b) => b.id === access.profile.branch_id);
    if (myBranch && state.activeBranchId !== myBranch.id) setActiveBranch(myBranch.id);
    sel.innerHTML = `<option value="${access.profile.branch_id}">${escapeHtml(myBranch?.name || "Your branch")}</option>`;
    sel.disabled = true;
    sel.style.display = "";
    return;
  }

  sel.disabled = false;
  sel.innerHTML = `<option value="">All branches</option>` + active.map((b) =>
    `<option value="${b.id}" ${state.activeBranchId === b.id ? "selected" : ""}>${escapeHtml(b.name)}</option>`
  ).join("");
  sel.style.display = active.length > 1 ? "" : "none";
}

let editingId = null;

export function initBranches() {
  document.getElementById("branchSearch").addEventListener("input", debounce(renderBranches, 200));
  document.getElementById("btnNewBranch").addEventListener("click", openNew);
  document.getElementById("branchForm").addEventListener("submit", save);
  document.getElementById("branchSwitcher")?.addEventListener("change", (e) => {
    setActiveBranch(e.target.value);
    window.dispatchEvent(new CustomEvent("branchChanged"));
  });
}

function openNew() {
  editingId = null;
  document.getElementById("branchForm").reset();
  document.getElementById("branchModalTitle").textContent = "New branch";
  document.getElementById("branchStatus").value = "active";
  openModal("modal-branch");
}

function openEdit(id) {
  const b = (state.branches || []).find((x) => x.id === id);
  if (!b) return;
  editingId = id;
  document.getElementById("branchModalTitle").textContent = "Edit branch";
  document.getElementById("branchNameInput").value = b.name || "";
  document.getElementById("branchCode").value = b.code || "";
  document.getElementById("branchAddress").value = b.address || "";
  document.getElementById("branchManager").value = b.manager_name || "";
  document.getElementById("branchPhone").value = b.phone || "";
  document.getElementById("branchEmail").value = b.email || "";
  document.getElementById("branchStatus").value = b.status || "active";
  openModal("modal-branch");
}

async function save(e) {
  e.preventDefault();
  const btn = document.getElementById("branchSaveBtn");
  btn.disabled = true;
  try {
    const payload = {
      name: required(document.getElementById("branchNameInput").value, "Branch name"),
      code: required(document.getElementById("branchCode").value, "Branch code").toUpperCase(),
      address: document.getElementById("branchAddress").value.trim(),
      manager_name: document.getElementById("branchManager").value.trim(),
      phone: document.getElementById("branchPhone").value.trim(),
      email: document.getElementById("branchEmail").value.trim(),
      status: document.getElementById("branchStatus").value,
    };

    const { error } = editingId
      ? await sb.from("branches").update(payload).eq("id", editingId)
      : await sb.from("branches").insert(payload);
    if (error) throw error;

    toast(editingId ? "Branch updated" : "Branch added");
    closeModal("modal-branch");
    await loadBranches();
  } catch (err) {
    toast(err.message, "err");
  } finally {
    btn.disabled = false;
  }
}

async function remove(id) {
  if ((state.branches || []).length <= 1) return toast("You need at least one active branch", "err");
  if (!confirm("Deactivate this branch? Its records stay intact but new stock/staff can't be assigned to it.")) return;
  const { error } = await sb.from("branches").update({ status: "inactive" }).eq("id", id);
  if (error) return toast(error.message, "err");
  toast("Branch deactivated");
  await loadBranches();
}

window.Branches = { edit: openEdit, remove };
