// ═══════════════════════════════════════════════════════════════════
//  RC MANAGEMENT — registration certificate / bluebook tracking
//
//  Updated: added registration_number (number plate), bluebook_number,
//  tax_paid_until, insurance_expiry, rc_fee, transferred_to_name.
//
//  Business rules (enforced by DB triggers in sql/schema.sql, this
//  module simply reflects the resulting `rc_status`):
//    pass_required     -> rc_status = pending
//    pass_completed    -> rc_status = completed
//    pass_not_required -> rc_status = completed (auto), excluded from
//                          the "Pending" tab entirely
//
//  The registration_number is auto-filled from the vehicle record when
//  the sale is created (DB trigger fn_rc_autofill_from_vehicle, see
//  sql/migration_registration_number.sql). Staff can then update it
//  once the DoTM number plate is confirmed.
// ═══════════════════════════════════════════════════════════════════
import { sb } from "./supabaseClient.js";
import { state, setCache } from "./state.js";
import {
  toast, openModal, closeModal, escapeHtml, formatDate,
  loadingRow, emptyState, debounce, refreshIcons,
} from "./utils.js";

const PASS_LABEL = { required: "Pass Required", completed: "Pass Completed", not_required: "Pass Not Required" };
let activeTab = "pending"; // pending | completed | all
let editingId = null;      // id of the RC record currently open in the detail modal

let onChange = null;
export function onRcChanged(fn) { onChange = fn; }

// ── Data loading ──────────────────────────────────────────────────────
export async function loadRc() {
  document.getElementById("rcTbody").innerHTML = loadingRow(7);
  const { data, error } = await sb
    .from("rc_records")
    .select(`
      *,
      sales (
        invoice_number,
        sale_date,
        vehicle_id,
        customers ( full_name, phone ),
        vehicles  ( model, chassis_number, motor_number, registration_number, color, variant )
      )
    `)
    .order("created_at", { ascending: false });
  if (error) { toast(error.message, "err"); return; }
  setCache("rcRecords", data);
  renderRc();
  if (typeof onChange === "function") onChange();
}

// ── Filter ────────────────────────────────────────────────────────────
function filteredRc() {
  const q = (document.getElementById("rcSearch")?.value || "").toLowerCase();
  return state.rcRecords.filter((r) => {
    if (activeTab === "pending" && r.rc_status !== "pending") return false;
    if (activeTab === "completed" && r.rc_status !== "completed") return false;
    const s = r.sales;
    return (
      (s?.invoice_number || "").toLowerCase().includes(q) ||
      (s?.customers?.full_name || "").toLowerCase().includes(q) ||
      (s?.vehicles?.chassis_number || "").toLowerCase().includes(q) ||
      (r.registration_number || "").toLowerCase().includes(q) ||
      (r.bluebook_number || "").toLowerCase().includes(q)
    );
  });
}

// ── Render ────────────────────────────────────────────────────────────
export function renderRc() {
  const rows = filteredRc();
  const tbody = document.getElementById("rcTbody");
  const cards = document.getElementById("rcCards");
  if (!tbody) return;

  const statusBadge = (r) => `<span class="badge ${r.rc_status === "completed" ? "badge-green" : "badge-amber"}">${r.rc_status}</span>`;

  const passSelect = (r) => `
    <select class="status-select" onchange="RC.updatePass('${r.id}', this.value)">
      ${Object.entries(PASS_LABEL).map(([k, label]) => `<option value="${k}" ${r.pass_type === k ? "selected" : ""}>${label}</option>`).join("")}
    </select>`;

  const regNum = (r) => {
    const num = r.registration_number || r.sales?.vehicles?.registration_number;
    return num ? `<strong class="reg-number">${escapeHtml(num)}</strong>` : `<span class="text-muted">—</span>`;
  };

  const hint = state.rcRecords.length === 0 && state.sales.length > 0
    ? "No RC records found, but sales exist — your database may be missing the auto-create trigger for older sales. Run sql/fix_missing_rc_records.sql once in Supabase's SQL Editor."
    : activeTab === "pending" ? "No RC records are pending. Nice and clear!" : "No RC records here yet.";

  tbody.innerHTML = rows.length ? rows.map((r) => `
    <tr>
      <td><strong>${escapeHtml(r.sales?.invoice_number || "—")}</strong></td>
      <td>${escapeHtml(r.sales?.customers?.full_name || "—")}</td>
      <td>${escapeHtml(r.sales?.vehicles?.model || "—")}<div class="text-muted">${escapeHtml(r.sales?.vehicles?.chassis_number || "")}</div></td>
      <td>${regNum(r)}</td>
      <td>${passSelect(r)}</td>
      <td>${statusBadge(r)}</td>
      <td>${r.completed_date ? formatDate(r.completed_date) : "—"}</td>
      <td><button class="btn btn-outline btn-sm btn-icon" title="Details" onclick="RC.openDetail('${r.id}')"><span data-lucide="pencil"></span></button></td>
    </tr>`).join("") : emptyState(hint, 8);

  cards.innerHTML = rows.length ? rows.map((r) => {
    const num = r.registration_number || r.sales?.vehicles?.registration_number;
    return `
    <div class="record-card">
      <div class="record-card-head">
        <div><div class="record-card-title">${escapeHtml(r.sales?.invoice_number || "—")}</div>
          <div class="record-card-subtitle">${escapeHtml(r.sales?.customers?.full_name || "—")}</div></div>
        ${statusBadge(r)}
      </div>
      ${num ? `<div class="reg-number-card">🔢 ${escapeHtml(num)}</div>` : ""}
      <div class="record-copy">${escapeHtml(r.sales?.vehicles?.model || "")} · ${escapeHtml(r.sales?.vehicles?.chassis_number || "")}</div>
      <div class="record-meta">
        <div class="record-meta-item" style="grid-column:1/-1;">
          <span>Pass status</span>
          ${passSelect(r)}
        </div>
        ${r.tax_paid_until ? `<div class="record-meta-item"><span>Tax paid until</span><strong>${formatDate(r.tax_paid_until)}</strong></div>` : ""}
        ${r.insurance_expiry ? `<div class="record-meta-item"><span>Insurance expiry</span><strong>${formatDate(r.insurance_expiry)}</strong></div>` : ""}
      </div>
      <div class="card-actions">
        <button class="btn btn-outline btn-sm" onclick="RC.openDetail('${r.id}')">View / Edit details</button>
      </div>
    </div>`;
  }).join("") : emptyState(hint);

  refreshIcons();
}

// ── Detail modal — shows all RC fields, allows editing ────────────────
export function openDetail(id) {
  const r = state.rcRecords.find((x) => x.id === id);
  if (!r) return;
  editingId = id;

  const v = r.sales?.vehicles || {};

  document.getElementById("rcDetailTitle").textContent = `RC Details — ${r.sales?.invoice_number || ""}`;

  document.getElementById("rcDetailBody").innerHTML = `
    <div class="field-row">
      <div class="field"><label>Vehicle model</label><input type="text" value="${escapeHtml(v.model || "")}" disabled></div>
      <div class="field"><label>Chassis number</label><input type="text" value="${escapeHtml(v.chassis_number || "")}" disabled></div>
      <div class="field"><label>Motor number</label><input type="text" value="${escapeHtml(v.motor_number || "—")}" disabled></div>
    </div>
    <div class="field-row">
      <div class="field">
        <label>Registration number (number plate) *</label>
        <input type="text" id="rcRegNumber" placeholder="e.g. Ko 01 Pa 1234" maxlength="30"
          value="${escapeHtml(r.registration_number || v.registration_number || "")}">
        <div class="field-hint">Government-issued number plate from DoTM.</div>
      </div>
      <div class="field">
        <label>Bluebook number</label>
        <input type="text" id="rcBluebookNumber" placeholder="e.g. 123456789" value="${escapeHtml(r.bluebook_number || "")}">
        <div class="field-hint">RC / bluebook document serial number.</div>
      </div>
    </div>
    <div class="field-row">
      <div class="field"><label>RC transfer fee (NPR)</label><input type="number" id="rcFee" min="0" placeholder="0" value="${r.rc_fee != null ? r.rc_fee : ""}"></div>
      <div class="field">
        <label>Transferred to name</label>
        <input type="text" id="rcTransferredToName" placeholder="Name as on new RC" value="${escapeHtml(r.transferred_to_name || r.sales?.customers?.full_name || "")}">
        <div class="field-hint">Owner name printed on the new RC after transfer.</div>
      </div>
    </div>
    <div class="field-row">
      <div class="field"><label>Tax paid until</label><input type="date" id="rcTaxPaidUntil" value="${r.tax_paid_until || ""}"></div>
      <div class="field"><label>Insurance expiry</label><input type="date" id="rcInsuranceExpiry" value="${r.insurance_expiry || ""}"></div>
    </div>
    <div class="field-row">
      <div class="field">
        <label>Pass status</label>
        <select id="rcPassType">
          ${Object.entries(PASS_LABEL).map(([k, label]) => `<option value="${k}" ${r.pass_type === k ? "selected" : ""}>${label}</option>`).join("")}
        </select>
      </div>
    </div>
    <div class="field"><label>Notes</label><textarea id="rcNotes">${escapeHtml(r.notes || "")}</textarea></div>
  `;

  openModal("modal-rc-detail");
}

export function closeDetail() {
  closeModal("modal-rc-detail");
  editingId = null;
}

export async function saveDetail() {
  if (!editingId) return;

  const registration_number = document.getElementById("rcRegNumber").value.trim();
  const bluebook_number = document.getElementById("rcBluebookNumber").value.trim();
  const rc_fee_raw = document.getElementById("rcFee").value;
  const transferred_to_name = document.getElementById("rcTransferredToName").value.trim();
  const tax_paid_until = document.getElementById("rcTaxPaidUntil").value || null;
  const insurance_expiry = document.getElementById("rcInsuranceExpiry").value || null;
  const pass_type = document.getElementById("rcPassType").value;
  const notes = document.getElementById("rcNotes").value.trim();
  const rc_fee = rc_fee_raw !== "" ? parseFloat(rc_fee_raw) : null;

  const payload = {
    registration_number: registration_number || null,
    bluebook_number: bluebook_number || null,
    rc_fee,
    transferred_to_name: transferred_to_name || null,
    tax_paid_until,
    insurance_expiry,
    pass_type,
    notes: notes || null,
  };

  const saveBtn = document.getElementById("rcDetailSaveBtn");
  saveBtn.disabled = true;
  saveBtn.textContent = "Saving…";

  const { error } = await sb.from("rc_records").update(payload).eq("id", editingId);

  saveBtn.disabled = false;
  saveBtn.textContent = "Save";

  if (error) { toast("Failed to save: " + error.message, "err"); return; }

  // Also backfill registration_number onto the vehicle if it was blank there.
  const record = state.rcRecords.find((x) => x.id === editingId);
  if (registration_number && record?.sales?.vehicles && !record.sales.vehicles.registration_number) {
    const { error: vErr } = await sb.from("vehicles").update({ registration_number }).eq("id", record.sales.vehicle_id);
    if (vErr) console.warn("[rc.js] Could not update vehicle reg number:", vErr.message);
  }

  toast("RC record saved");
  closeDetail();
  await loadRc();
}

// ── Quick status update (from the inline select in the table) ─────────
async function updatePass(id, pass_type) {
  const { error } = await sb.from("rc_records").update({ pass_type }).eq("id", id);
  if (error) return toast(error.message, "err");
  toast("RC status updated");
  await loadRc();
}

export function initRc() {
  document.getElementById("rcSearch").addEventListener("input", debounce(renderRc, 200));
  document.querySelectorAll("#rcTabs .tab-item").forEach((tab) => {
    tab.addEventListener("click", () => {
      activeTab = tab.dataset.tab;
      document.querySelectorAll("#rcTabs .tab-item").forEach((t) => t.classList.toggle("active", t === tab));
      renderRc();
    });
  });
  document.getElementById("rcDetailSaveBtn")?.addEventListener("click", saveDetail);
}

window.RC = { updatePass, openDetail, closeDetail, saveDetail };
