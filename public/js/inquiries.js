// ═══════════════════════════════════════════════════════════════════
//  INQUIRIES — Customer visits / leads module
//  Customers are stored in their own table (normalized) but are
//  managed inline from this screen for a simple single-admin workflow.
// ═══════════════════════════════════════════════════════════════════
import { sb } from "./supabaseClient.js";
import { state, setCache } from "./state.js";
import {
  toast, openModal, closeModal, escapeHtml, required, isValidPhone,
  formatDate, debounce, fillSelect, refreshIcons,
} from "./utils.js";

const CLASSES = [
  { key: "hot", label: "Hot" },
  { key: "warm", label: "Warm" },
  { key: "cold", label: "Cold" },
];

let onChange = null;
export function onInquiriesChanged(fn) { onChange = fn; }
let goToSalesWithInquiry = null;
export function setConvertHandler(fn) { goToSalesWithInquiry = fn; }

export async function loadCustomers() {
  const { data, error } = await sb.from("customers").select("*").order("full_name", { ascending: true });
  if (error) { toast(error.message, "err"); return; }
  setCache("customers", data);
}

export async function loadInquiries() {
  const { data, error } = await sb
    .from("inquiries")
    .select("*, customers(full_name, phone), vehicles(model, chassis_number)")
    .order("created_at", { ascending: false });
  if (error) { toast(error.message, "err"); return; }
  setCache("inquiries", data);
  renderInquiries();
  if (typeof onChange === "function") onChange();
}

function filteredInquiries() {
  const q = (document.getElementById("inquirySearch")?.value || "").toLowerCase();
  const statusFilter = document.getElementById("inquiryStatusFilter")?.value || "open";
  return state.inquiries.filter((i) =>
    (!state.activeBranchId || i.branch_id === state.activeBranchId) &&
    (statusFilter === "" || i.status === statusFilter) &&
    ((i.customers?.full_name || "").toLowerCase().includes(q) ||
      (i.customers?.phone || "").toLowerCase().includes(q) ||
      (i.interested_model || "").toLowerCase().includes(q))
  );
}

export function renderInquiries() {
  renderBoard();
  if (document.getElementById("inquirySubview-followups")?.style.display !== "none") renderFollowups();
}

function renderBoard() {
  const rows = filteredInquiries();
  const board = document.getElementById("inquiryBoard");
  if (!board) return;

  board.innerHTML = CLASSES.map((c) => {
    const items = rows.filter((i) => i.classification === c.key);
    return `
    <div class="card" style="margin-bottom:0;">
      <div class="card-title kanban-col-title">${c.label} <span class="badge badge-gray" style="margin-left:auto;">${items.length}</span></div>
      <div style="display:grid;gap:8px;">
        ${items.map((i) => `
          <div class="record-card kanban-card ${c.key}" onclick="Inquiries.edit('${i.id}')">
            <div class="record-card-title" style="font-size:.86rem;display:flex;justify-content:space-between;align-items:center;">
              <span>${escapeHtml(i.customers?.full_name || "Unknown")}</span>
              <button type="button" class="btn btn-outline btn-sm btn-icon" title="View profile" style="padding:2px 6px;" onclick="event.stopPropagation(); CustomerProfile.open('${i.customer_id}')"><span data-lucide="id-card"></span></button>
            </div>
            <div class="record-card-subtitle">${escapeHtml(i.customers?.phone || "")}</div>
            <div class="text-muted" style="margin-top:6px;font-size:.78rem;">${escapeHtml(i.interested_vehicle_id ? (i.vehicles?.model + " · " + i.vehicles?.chassis_number) : (i.interested_model || "No preference"))}</div>
            ${i.follow_up_date ? `<div style="margin-top:6px;"><span class="badge badge-blue">Follow-up ${formatDate(i.follow_up_date)}</span></div>` : ""}
            ${i.status === "converted" ? `<div style="margin-top:6px;"><span class="badge badge-green">Converted</span></div>` : ""}
          </div>`).join("") || `<div class="text-muted" style="font-size:.8rem;">No inquiries</div>`}
      </div>
    </div>`;
  }).join("");

  refreshIcons();
}

export function initInquiries() {
  document.getElementById("inquirySearch").addEventListener("input", debounce(renderInquiries, 200));
  document.getElementById("inquiryStatusFilter").addEventListener("change", renderInquiries);
  document.getElementById("btnNewInquiry").addEventListener("click", openNew);
  document.getElementById("inquiryForm").addEventListener("submit", save);
  document.getElementById("btnConvertInquiry").addEventListener("click", convertToSale);
  document.getElementById("btnDeleteInquiry").addEventListener("click", removeCurrent);

  // toggle "existing customer" vs "new customer" inputs
  document.getElementById("inquiryCustomerMode").addEventListener("change", (e) => {
    const isNew = e.target.value === "new";
    document.getElementById("inquiryExistingCustomerWrap").style.display = isNew ? "none" : "block";
    document.getElementById("inquiryNewCustomerWrap").style.display = isNew ? "block" : "none";
  });

  // Board / Follow-ups subtabs
  document.querySelectorAll("#inquirySubtabs .tab-item").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll("#inquirySubtabs .tab-item").forEach((t) => t.classList.toggle("active", t === tab));
      document.querySelectorAll(".inquiry-subview").forEach((v) => (v.style.display = "none"));
      document.getElementById(`inquirySubview-${tab.dataset.subtab}`).style.display = "block";
      if (tab.dataset.subtab === "followups") renderFollowups();
    });
  });
  document.querySelectorAll("#followupTabs .tab-item").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll("#followupTabs .tab-item").forEach((t) => t.classList.toggle("active", t === tab));
      renderFollowups();
    });
  });
}

/* ── Follow-up CRM — Phase 2, Module 8 ─────────────────────────────
   Reuses inquiries.follow_up_date + the new follow_up_done flag
   rather than a parallel table, so it can never drift out of sync
   with the Board view. ──────────────────────────────────────────── */
function addDays(dateStr, n) {
  const d = new Date(dateStr + "T00:00:00");
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

function renderFollowups() {
  const list = document.getElementById("followupList");
  if (!list) return;
  const activeTab = document.querySelector("#followupTabs .tab-item.active")?.dataset.tab || "today";
  const today = new Date().toISOString().slice(0, 10);
  const tomorrow = addDays(today, 1);

  const rows = state.inquiries.filter((i) => {
    if (!i.follow_up_date) return false;
    if (activeTab === "completed") return i.follow_up_done;
    if (i.follow_up_done) return false;
    if (activeTab === "today") return i.follow_up_date === today;
    if (activeTab === "tomorrow") return i.follow_up_date === tomorrow;
    if (activeTab === "overdue") return i.follow_up_date < today;
    return false;
  }).sort((a, b) => (a.follow_up_date || "").localeCompare(b.follow_up_date || ""));

  list.innerHTML = rows.length ? rows.map((i) => `
    <div class="permission-row">
      <div>
        <strong>${escapeHtml(i.customers?.full_name || "Unknown")}</strong> · ${escapeHtml(i.customers?.phone || "")}
        <div class="text-muted">${escapeHtml(i.vehicles?.model || i.interested_model || "No preference")} · Follow-up ${formatDate(i.follow_up_date)}</div>
      </div>
      <div class="button-row" style="flex-wrap:nowrap;">
        ${!i.follow_up_done ? `<button class="btn btn-green btn-sm" onclick="Inquiries.completeFollowup('${i.id}')">Mark done</button>` : `<span class="badge badge-green">Completed</span>`}
        <button class="btn btn-outline btn-sm" onclick="Inquiries.edit('${i.id}')">Open</button>
      </div>
    </div>`).join("") : `<div class="empty-state"><div class="ei">Empty</div><p>Nothing here.</p></div>`;
}

async function completeFollowup(id) {
  const { error } = await sb.from("inquiries").update({ follow_up_done: true }).eq("id", id);
  if (error) return toast(error.message, "err");
  toast("Follow-up marked done");
  await loadInquiries();
  renderFollowups();
}

function resetCustomerFields() {
  document.getElementById("inquiryCustomerMode").value = "new";
  document.getElementById("inquiryExistingCustomerWrap").style.display = "none";
  document.getElementById("inquiryNewCustomerWrap").style.display = "block";
  document.getElementById("inquiryCustomerName").value = "";
  document.getElementById("inquiryCustomerPhone").value = "";
  document.getElementById("inquiryCustomerEmail").value = "";
  document.getElementById("inquiryCustomerSource").value = "walk_in";
  fillSelect("inquiryExistingCustomer", state.customers, "Select customer", "full_name");
}

function openNew() {
  document.getElementById("inquiryModalTitle").textContent = "New inquiry";
  document.getElementById("inquiryForm").reset();
  document.getElementById("inquiryId").value = "";
  resetCustomerFields();
  fillSelect("inquiryVehicle", state.vehicles.filter((v) => v.status === "available"), "No specific unit yet", "model");
  document.getElementById("inquiryClassification").value = "warm";
  document.getElementById("inquiryStatusField").style.display = "none";
  document.getElementById("btnConvertInquiry").style.display = "none";
  document.getElementById("btnDeleteInquiry").style.display = "none";
  openModal("modal-inquiry");
}

function edit(id) {
  const i = state.inquiries.find((x) => x.id === id);
  if (!i) return;
  document.getElementById("inquiryModalTitle").textContent = "Edit inquiry";
  document.getElementById("inquiryId").value = i.id;
  document.getElementById("inquiryCustomerMode").value = "existing";
  document.getElementById("inquiryExistingCustomerWrap").style.display = "block";
  document.getElementById("inquiryNewCustomerWrap").style.display = "none";
  fillSelect("inquiryExistingCustomer", state.customers, "Select customer", "full_name");
  document.getElementById("inquiryExistingCustomer").value = i.customer_id;
  fillSelect("inquiryVehicle", state.vehicles.filter((v) => v.status === "available" || v.id === i.interested_vehicle_id), "No specific unit yet", "model");
  document.getElementById("inquiryVehicle").value = i.interested_vehicle_id || "";
  document.getElementById("inquiryModelFallback").value = i.interested_model || "";
  document.getElementById("inquiryClassification").value = i.classification || "warm";
  document.getElementById("inquiryFollowUp").value = i.follow_up_date ? String(i.follow_up_date).slice(0, 10) : "";
  document.getElementById("inquiryHandledBy").value = i.handled_by || "";
  document.getElementById("inquiryNotes").value = i.notes || "";
  document.getElementById("inquiryStatus").value = i.status || "open";
  document.getElementById("inquiryStatusField").style.display = "block";

  document.getElementById("btnConvertInquiry").style.display = i.status === "converted" ? "none" : "inline-flex";
  document.getElementById("btnDeleteInquiry").style.display = "inline-flex";
  openModal("modal-inquiry");
}

async function resolveCustomerId() {
  const mode = document.getElementById("inquiryCustomerMode").value;
  if (mode === "existing") {
    const id = document.getElementById("inquiryExistingCustomer").value;
    if (!id) throw new Error("Select an existing customer");
    return id;
  }
  const full_name = required(document.getElementById("inquiryCustomerName").value, "Customer name");
  const phone = required(document.getElementById("inquiryCustomerPhone").value, "Customer phone");
  if (!isValidPhone(phone)) throw new Error("Enter a valid phone number");
  const email = document.getElementById("inquiryCustomerEmail").value.trim();
  const source = document.getElementById("inquiryCustomerSource").value;

  const { data, error } = await sb.from("customers").insert({ full_name, phone, email, source }).select().single();
  if (error) throw error;
  await loadCustomers();
  return data.id;
}

async function save(e) {
  e.preventDefault();
  const id = document.getElementById("inquiryId").value;
  const btn = document.getElementById("inquirySaveBtn");
  btn.disabled = true;
  try {
    const payload = {
      classification: document.getElementById("inquiryClassification").value,
      interested_vehicle_id: document.getElementById("inquiryVehicle").value || null,
      interested_model: document.getElementById("inquiryModelFallback").value.trim(),
      follow_up_date: document.getElementById("inquiryFollowUp").value || null,
      follow_up_done: false,
      handled_by: document.getElementById("inquiryHandledBy").value.trim(),
      notes: document.getElementById("inquiryNotes").value.trim(),
      branch_id: state.activeBranchId || (state.branches[0]?.id ?? null),
    };

    if (id) {
      payload.status = document.getElementById("inquiryStatus").value;
      const { error } = await sb.from("inquiries").update(payload).eq("id", id);
      if (error) throw error;
      toast("Inquiry updated");
    } else {
      payload.customer_id = await resolveCustomerId();
      const { error } = await sb.from("inquiries").insert(payload);
      if (error) throw error;
      toast("Inquiry recorded");
    }
    closeModal("modal-inquiry");
    await loadInquiries();
  } catch (err) {
    toast(err.message, "err");
  } finally {
    btn.disabled = false;
  }
}

async function removeCurrent() {
  const id = document.getElementById("inquiryId").value;
  if (!id) return;
  if (!confirm("Delete this inquiry? This cannot be undone.")) return;
  const { error } = await sb.from("inquiries").delete().eq("id", id);
  if (error) return toast(error.message, "err");
  toast("Inquiry deleted");
  closeModal("modal-inquiry");
  await loadInquiries();
}

function convertToSale() {
  const id = document.getElementById("inquiryId").value;
  const inquiry = state.inquiries.find((x) => x.id === id);
  if (!inquiry) return;
  closeModal("modal-inquiry");
  if (typeof goToSalesWithInquiry === "function") goToSalesWithInquiry(inquiry);
}

window.Inquiries = { edit, completeFollowup };
