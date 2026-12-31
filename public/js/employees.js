// ═══════════════════════════════════════════════════════════════════
//  EMPLOYEES — Phase 2, Module 1
// ═══════════════════════════════════════════════════════════════════
import { sb } from "./supabaseClient.js";
import { state, setCache } from "./state.js";
import {
  toast, openModal, closeModal, money, escapeHtml, required,
  loadingRow, emptyState, downloadCSV, debounce, formatDate, refreshIcons, validateFileUpload,
} from "./utils.js";

const STATUS_BADGE = { active: "badge-green", inactive: "badge-amber", resigned: "badge-red" };
let selectedPhotoFile = null;

export async function loadEmployees() {
  document.getElementById("employeesTbody").innerHTML = loadingRow(6);
  const { data, error } = await sb.from("employees").select("*").is("deleted_at", null).order("created_at", { ascending: false });
  if (error) { toast(error.message, "err"); return; }
  setCache("employees", data);
  renderEmployees();
}

function filteredEmployees() {
  const q = (document.getElementById("employeeSearch")?.value || "").toLowerCase();
  const statusFilter = document.getElementById("employeeStatusFilter")?.value || "";
  return (state.employees || []).filter((e) =>
    (!state.activeBranchId || e.branch_id === state.activeBranchId) &&
    (!statusFilter || e.status === statusFilter) &&
    (e.full_name.toLowerCase().includes(q) ||
      (e.department || "").toLowerCase().includes(q) ||
      (e.designation || "").toLowerCase().includes(q) ||
      (e.phone || "").toLowerCase().includes(q) ||
      e.employee_code.toLowerCase().includes(q))
  );
}

function avatarHtml(e) {
  if (e.photo_url) return `<img src="${escapeHtml(e.photo_url)}" alt="" style="width:36px;height:36px;border-radius:50%;object-fit:cover;">`;
  const initials = (e.full_name || "?").split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  return `<div style="width:36px;height:36px;border-radius:50%;background:var(--forest-100);color:var(--forest-700);display:flex;align-items:center;justify-content:center;font-weight:700;font-size:.75rem;">${initials}</div>`;
}

export function renderEmployees() {
  const rows = filteredEmployees();
  const tbody = document.getElementById("employeesTbody");
  const cards = document.getElementById("employeesCards");
  if (!tbody) return;

  tbody.innerHTML = rows.length ? rows.map((e) => `
    <tr>
      <td><div style="display:flex;align-items:center;gap:10px;">${avatarHtml(e)}<div><strong>${escapeHtml(e.full_name)}</strong><div class="text-muted">${escapeHtml(e.employee_code)}</div></div></div></td>
      <td>${escapeHtml(e.department || "—")}<div class="text-muted">${escapeHtml(e.designation || "")}</div></td>
      <td>${escapeHtml(e.phone || "—")}</td>
      <td>${e.joining_date ? formatDate(e.joining_date) : "—"}</td>
      <td><span class="badge ${STATUS_BADGE[e.status] || "badge-gray"}">${e.status}</span></td>
      <td>
        <div class="button-row" style="flex-wrap:nowrap;">
          <button class="btn btn-outline btn-sm btn-icon" title="Edit" onclick="Employees.edit('${e.id}')"><span data-lucide="pencil"></span></button>
          <button class="btn btn-red btn-sm btn-icon" title="Delete" onclick="Employees.remove('${e.id}')"><span data-lucide="trash-2"></span></button>
        </div>
      </td>
    </tr>`).join("") : emptyState("No employees match your search.", 6);

  cards.innerHTML = rows.length ? rows.map((e) => `
    <div class="record-card">
      <div class="record-card-head">
        <div style="display:flex;align-items:center;gap:10px;">${avatarHtml(e)}
          <div><div class="record-card-title">${escapeHtml(e.full_name)}</div><div class="record-card-subtitle">${[e.employee_code, e.designation].filter(Boolean).map(escapeHtml).join(" · ")}</div></div>
        </div>
        <span class="badge ${STATUS_BADGE[e.status] || "badge-gray"}">${e.status}</span>
      </div>
      <div class="record-meta">
        <div class="record-meta-item"><span>Phone</span><strong>${escapeHtml(e.phone || "—")}</strong></div>
        <div class="record-meta-item"><span>Joined</span><strong>${e.joining_date ? formatDate(e.joining_date) : "—"}</strong></div>
      </div>
      <div class="card-actions">
        <button class="btn btn-outline btn-sm" onclick="Employees.edit('${e.id}')">Edit</button>
        <button class="btn btn-red btn-sm" onclick="Employees.remove('${e.id}')">Delete</button>
      </div>
    </div>`).join("") : emptyState("No employees match your search.");

  refreshIcons();
}

export function initEmployees() {
  document.getElementById("employeeSearch").addEventListener("input", debounce(renderEmployees, 200));
  document.getElementById("employeeStatusFilter").addEventListener("change", renderEmployees);
  document.getElementById("btnNewEmployee").addEventListener("click", openNew);
  document.getElementById("btnExportEmployees").addEventListener("click", exportEmployees);
  document.getElementById("employeeForm").addEventListener("submit", save);
  document.getElementById("employeePhotoInput").addEventListener("change", (e) => {
    const file = e.target.files[0] || null;
    if (file && !validateFileUpload(file)) { e.target.value = ""; return; }
    selectedPhotoFile = file;
    const preview = document.getElementById("employeePhotoPreview");
    if (selectedPhotoFile) preview.src = URL.createObjectURL(selectedPhotoFile);
  });

  document.querySelectorAll("#employeeTabs .tab-item").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll("#employeeTabs .tab-item").forEach((t) => t.classList.toggle("active", t === tab));
      document.querySelectorAll(".employee-subview").forEach((v) => (v.style.display = "none"));
      document.getElementById(`employeeSubview-${tab.dataset.subtab}`).style.display = "block";
    });
  });
}

function openNew() {
  document.getElementById("employeeModalTitle").textContent = "New employee";
  document.getElementById("employeeForm").reset();
  document.getElementById("employeeId").value = "";
  document.getElementById("employeePhotoPreview").src = "";
  document.getElementById("employeeStatus").value = "active";
  if (document.getElementById("employeeBranch")) document.getElementById("employeeBranch").value = state.activeBranchId || (state.branches[0]?.id ?? "");
  selectedPhotoFile = null;
  openModal("modal-employee");
}

function edit(id) {
  const e = (state.employees || []).find((x) => x.id === id);
  if (!e) return;
  document.getElementById("employeeModalTitle").textContent = "Edit employee";
  document.getElementById("employeeId").value = e.id;
  document.getElementById("employeeName").value = e.full_name || "";
  document.getElementById("employeePhone").value = e.phone || "";
  document.getElementById("employeeEmail").value = e.email || "";
  document.getElementById("employeeAddress").value = e.address || "";
  document.getElementById("employeeCitizenship").value = e.citizenship_number || "";
  document.getElementById("employeePan").value = e.pan_number || "";
  document.getElementById("employeeDepartment").value = e.department || "";
  document.getElementById("employeeDesignation").value = e.designation || "";
  document.getElementById("employeeJoiningDate").value = e.joining_date ? String(e.joining_date).slice(0, 10) : "";
  document.getElementById("employeeDob").value = e.date_of_birth ? String(e.date_of_birth).slice(0, 10) : "";
  document.getElementById("employeeBranch").value = e.branch_id || "";
  document.getElementById("employeeSalary").value = e.salary || 0;
  document.getElementById("employeeStatus").value = e.status || "active";
  document.getElementById("employeeNotes").value = e.notes || "";
  document.getElementById("employeePhotoPreview").src = e.photo_url || "";
  selectedPhotoFile = null;
  openModal("modal-employee");
}

async function uploadPhotoIfNeeded(employeeId) {
  if (!selectedPhotoFile) return null;
  const ext = selectedPhotoFile.name.split(".").pop();
  const path = `${employeeId}-${Date.now()}.${ext}`;
  const { error } = await sb.storage.from("employee-photos").upload(path, selectedPhotoFile, { upsert: true });
  if (error) { toast("Photo upload failed: " + error.message, "err"); return null; }
  const { data } = sb.storage.from("employee-photos").getPublicUrl(path);
  return data.publicUrl;
}

async function save(e) {
  e.preventDefault();
  const id = document.getElementById("employeeId").value;
  const btn = document.getElementById("employeeSaveBtn");
  btn.disabled = true;
  try {
    const full_name = required(document.getElementById("employeeName").value, "Full name");
    const payload = {
      full_name,
      phone: document.getElementById("employeePhone").value.trim(),
      email: document.getElementById("employeeEmail").value.trim(),
      address: document.getElementById("employeeAddress").value.trim(),
      citizenship_number: document.getElementById("employeeCitizenship").value.trim(),
      pan_number: document.getElementById("employeePan").value.trim(),
      department: document.getElementById("employeeDepartment").value.trim(),
      designation: document.getElementById("employeeDesignation").value.trim(),
      joining_date: document.getElementById("employeeJoiningDate").value || null,
      date_of_birth: document.getElementById("employeeDob").value || null,
      branch_id: document.getElementById("employeeBranch")?.value || null,
      salary: Number(document.getElementById("employeeSalary").value || 0),
      status: document.getElementById("employeeStatus").value,
      notes: document.getElementById("employeeNotes").value.trim(),
    };

    let targetId = id;
    if (id) {
      const { error } = await sb.from("employees").update(payload).eq("id", id);
      if (error) throw error;
    } else {
      const { data, error } = await sb.from("employees").insert(payload).select().single();
      if (error) throw error;
      targetId = data.id;
    }

    const photoUrl = await uploadPhotoIfNeeded(targetId);
    if (photoUrl) {
      await sb.from("employees").update({ photo_url: photoUrl }).eq("id", targetId);
    }

    toast(id ? "Employee updated" : "Employee added");
    closeModal("modal-employee");
    await loadEmployees();
  } catch (err) {
    toast(err.message, "err");
  } finally {
    btn.disabled = false;
  }
}

async function remove(id) {
  if (!confirm("Delete this employee record? This cannot be undone.")) return;
  const { error } = await sb.from("employees").update({ deleted_at: new Date().toISOString() }).eq("id", id);
  if (error) return toast(error.message, "err");
  toast("Employee deleted");
  await loadEmployees();
}

function exportEmployees() {
  downloadCSV(
    "employees.csv",
    ["Employee Code", "Name", "Phone", "Email", "Department", "Designation", "Joining Date", "Salary", "Status"],
    (state.employees || []).map((e) => [e.employee_code, e.full_name, e.phone, e.email, e.department, e.designation, e.joining_date, e.salary, e.status])
  );
}

window.Employees = { edit, remove };
