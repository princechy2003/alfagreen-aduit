// ═══════════════════════════════════════════════════════════════════
//  SUPPLIERS — Phase 2, Module 4
// ═══════════════════════════════════════════════════════════════════
import { sb } from "./supabaseClient.js";
import { state, setCache } from "./state.js";
import {
  toast, openModal, closeModal, escapeHtml, required,
  loadingRow, emptyState, debounce, fillSelect, refreshIcons,
} from "./utils.js";

export async function loadSuppliers() {
  const tbody = document.getElementById("suppliersTbody");
  if (tbody) tbody.innerHTML = loadingRow(5);
  const { data, error } = await sb.from("suppliers").select("*").is("deleted_at", null).order("company_name");
  if (error) { toast(error.message, "err"); return; }
  setCache("suppliers", data);
  renderSuppliers();
  fillSelect("purchaseSupplier", (state.suppliers || []).filter((s) => s.status === "active"), "Select supplier", "company_name");
}

function filteredSuppliers() {
  const q = (document.getElementById("supplierSearch")?.value || "").toLowerCase();
  return (state.suppliers || []).filter((s) =>
    (s.company_name || "").toLowerCase().includes(q) ||
    (s.contact_person || "").toLowerCase().includes(q) ||
    (s.phone || "").toLowerCase().includes(q)
  );
}

export function renderSuppliers() {
  const rows = filteredSuppliers();
  const tbody = document.getElementById("suppliersTbody");
  const cards = document.getElementById("suppliersCards");
  if (!tbody) return;

  tbody.innerHTML = rows.length ? rows.map((s) => `
    <tr>
      <td><strong>${escapeHtml(s.company_name)}</strong>${s.pan_number ? `<div class="text-muted">PAN ${escapeHtml(s.pan_number)}</div>` : ""}</td>
      <td>${escapeHtml(s.contact_person || "—")}</td>
      <td>${escapeHtml(s.phone || "—")}</td>
      <td>${escapeHtml(s.email || "—")}</td>
      <td><span class="badge ${s.status === "active" ? "badge-green" : "badge-gray"}">${s.status}</span></td>
      <td>
        <div class="button-row" style="flex-wrap:nowrap;">
          <button class="btn btn-outline btn-sm btn-icon" title="Edit" onclick="Suppliers.edit('${s.id}')"><span data-lucide="pencil"></span></button>
          <button class="btn btn-red btn-sm btn-icon" title="Delete" onclick="Suppliers.remove('${s.id}')"><span data-lucide="trash-2"></span></button>
        </div>
      </td>
    </tr>`).join("") : emptyState("No suppliers match your search.", 6);

  cards.innerHTML = rows.length ? rows.map((s) => `
    <div class="record-card">
      <div class="record-card-head">
        <div><div class="record-card-title">${escapeHtml(s.company_name)}</div><div class="record-card-subtitle">${escapeHtml(s.contact_person || "")}</div></div>
        <span class="badge ${s.status === "active" ? "badge-green" : "badge-gray"}">${s.status}</span>
      </div>
      <div class="record-copy">${escapeHtml(s.phone || "")} ${s.email ? "· " + escapeHtml(s.email) : ""}</div>
      <div class="card-actions">
        <button class="btn btn-outline btn-sm" onclick="Suppliers.edit('${s.id}')">Edit</button>
        <button class="btn btn-red btn-sm" onclick="Suppliers.remove('${s.id}')">Delete</button>
      </div>
    </div>`).join("") : emptyState("No suppliers match your search.");

  refreshIcons();
}

let editingId = null;

export function initSuppliers() {
  document.getElementById("supplierSearch").addEventListener("input", debounce(renderSuppliers, 200));
  document.getElementById("btnNewSupplier").addEventListener("click", openNew);
  document.getElementById("supplierForm").addEventListener("submit", save);
}

function openNew() {
  editingId = null;
  document.getElementById("supplierForm").reset();
  document.getElementById("supplierModalTitle").textContent = "New supplier";
  document.getElementById("supplierStatus").value = "active";
  openModal("modal-supplier");
}

function openEdit(id) {
  const s = (state.suppliers || []).find((x) => x.id === id);
  if (!s) return;
  editingId = id;
  document.getElementById("supplierModalTitle").textContent = "Edit supplier";
  document.getElementById("supplierCompanyName").value = s.company_name || "";
  document.getElementById("supplierContactPerson").value = s.contact_person || "";
  document.getElementById("supplierPhone").value = s.phone || "";
  document.getElementById("supplierEmail").value = s.email || "";
  document.getElementById("supplierAddress").value = s.address || "";
  document.getElementById("supplierPan").value = s.pan_number || "";
  document.getElementById("supplierBankDetails").value = s.bank_details || "";
  document.getElementById("supplierStatus").value = s.status || "active";
  openModal("modal-supplier");
}

async function save(e) {
  e.preventDefault();
  const btn = document.getElementById("supplierSaveBtn");
  btn.disabled = true;
  try {
    const payload = {
      company_name: required(document.getElementById("supplierCompanyName").value, "Company name"),
      contact_person: document.getElementById("supplierContactPerson").value.trim(),
      phone: document.getElementById("supplierPhone").value.trim(),
      email: document.getElementById("supplierEmail").value.trim(),
      address: document.getElementById("supplierAddress").value.trim(),
      pan_number: document.getElementById("supplierPan").value.trim(),
      bank_details: document.getElementById("supplierBankDetails").value.trim(),
      status: document.getElementById("supplierStatus").value,
    };

    const { error } = editingId
      ? await sb.from("suppliers").update(payload).eq("id", editingId)
      : await sb.from("suppliers").insert(payload);
    if (error) throw error;

    toast(editingId ? "Supplier updated" : "Supplier added");
    closeModal("modal-supplier");
    await loadSuppliers();
  } catch (err) {
    toast(err.message, "err");
  } finally {
    btn.disabled = false;
  }
}

async function remove(id) {
  if (!confirm("Delete this supplier? This cannot be undone.")) return;
  const { error } = await sb.from("suppliers").update({ deleted_at: new Date().toISOString() }).eq("id", id);
  if (error) return toast(error.message, "err");
  toast("Supplier deleted");
  await loadSuppliers();
}

window.Suppliers = { edit: openEdit, remove };
