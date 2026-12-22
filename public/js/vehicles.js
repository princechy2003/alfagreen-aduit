// ═══════════════════════════════════════════════════════════════════
//  VEHICLES — Stock module
// ═══════════════════════════════════════════════════════════════════
import { sb } from "./supabaseClient.js";
import { state, setCache } from "./state.js";
import { isOwner } from "./rbac.js";
import {
  toast, openModal, closeModal, money, escapeHtml, required,
  loadingRow, emptyState, downloadCSV, debounce, fillSelect, refreshIcons,
} from "./utils.js";

const STATUS_BADGE = { available: "badge-green", reserved: "badge-amber", sold: "badge-blue", returned: "badge-red", in_transit: "badge-teal" };

let onChange = null;
export function onVehiclesChanged(fn) { onChange = fn; }

export async function loadVehicles() {
  document.getElementById("vehiclesTbody").innerHTML = loadingRow(6);
  const { data, error } = await sb.from("vehicles").select("*").order("created_at", { ascending: false });
  if (error) { toast(error.message, "err"); return; }
  setCache("vehicles", data);
  renderVehicles();
  if (typeof onChange === "function") onChange();
}

function filteredVehicles() {
  const q = (document.getElementById("vehicleSearch")?.value || "").toLowerCase();
  const statusFilter = document.getElementById("vehicleStatusFilter")?.value || "";
  const branchFilter = document.getElementById("vehicleBranchFilter")?.value || "";
  return state.vehicles.filter((v) =>
    (!state.activeBranchId || v.branch_id === state.activeBranchId) &&
    (!statusFilter || v.status === statusFilter) &&
    (!branchFilter || v.branch_name === branchFilter) &&
    (v.model.toLowerCase().includes(q) ||
      v.chassis_number.toLowerCase().includes(q) ||
      (v.motor_number || "").toLowerCase().includes(q) ||
      (v.registration_number || "").toLowerCase().includes(q) ||
      (v.variant || "").toLowerCase().includes(q) ||
      (v.color || "").toLowerCase().includes(q))
  );
}

/** Keep the branch filter dropdown in sync with real data. */
function refreshBranchOptions() {
  const branches = [...new Set(state.vehicles.map((v) => v.branch_name).filter(Boolean))].sort();
  const filterEl = document.getElementById("vehicleBranchFilter");
  if (filterEl) {
    const current = filterEl.value;
    filterEl.innerHTML = `<option value="">All branches</option>` + branches.map((b) => `<option value="${escapeHtml(b)}">${escapeHtml(b)}</option>`).join("");
    if (current) filterEl.value = current;
  }
}

export function renderVehicles() {
  refreshBranchOptions();
  const rows = filteredVehicles();
  const tbody = document.getElementById("vehiclesTbody");
  const cards = document.getElementById("vehiclesCards");
  if (!tbody) return;

  tbody.innerHTML = rows.length ? rows.map((v) => `
    <tr>
      <td><strong>${escapeHtml(v.model)}</strong><div class="text-muted">${escapeHtml(v.variant || "")}</div></td>
      <td>
        ${escapeHtml(v.chassis_number)}
        ${v.motor_number ? `<div class="text-muted">Motor ${escapeHtml(v.motor_number)}</div>` : ""}
        ${v.registration_number ? `<div><span class="reg-number">${escapeHtml(v.registration_number)}</span></div>` : ""}
      </td>
      <td>${escapeHtml(v.color || "—")}</td>
      <td>${money(v.selling_price)}</td>
      <td><span class="badge badge-teal">${escapeHtml(v.branch_name || "—")}</span></td>
      <td><span class="badge ${STATUS_BADGE[v.status] || "badge-gray"}">${v.status}</span></td>
      <td>
        <div class="button-row" style="flex-wrap:nowrap;">
          <button class="btn btn-outline btn-sm btn-icon" title="Edit" onclick="Vehicles.edit('${v.id}')"><span data-lucide="pencil"></span></button>
          ${v.status === "available" ? `<button class="btn btn-amber btn-sm btn-icon" title="Reserve" onclick="Vehicles.reserve('${v.id}')"><span data-lucide="bookmark"></span></button>` : ""}
          ${v.status === "reserved" ? `<button class="btn btn-amber btn-sm btn-icon" title="Release reservation" onclick="Vehicles.releaseReservation('${v.id}')"><span data-lucide="bookmark-x"></span></button>` : ""}
          <button class="btn btn-teal btn-sm btn-icon" title="Transfer to branch" onclick="Vehicles.openMoveBranch('${v.id}')" ${v.status !== "available" ? "disabled" : ""}><span data-lucide="move"></span></button>
          <button class="btn btn-red btn-sm btn-icon" title="Delete" onclick="Vehicles.remove('${v.id}')"><span data-lucide="trash-2"></span></button>
        </div>
      </td>
    </tr>`).join("") : emptyState("No vehicles match your search.", 7);

  cards.innerHTML = rows.map((v) => `
    <div class="record-card">
      <div class="record-card-head">
        <div><div class="record-card-title">${escapeHtml(v.model)} ${escapeHtml(v.variant || "")}</div>
          <div class="record-card-subtitle">${escapeHtml(v.chassis_number)}</div>
          ${v.registration_number ? `<div class="reg-number-pill">🔢 ${escapeHtml(v.registration_number)}</div>` : ""}</div>
        <div class="record-card-badges"><span class="badge ${STATUS_BADGE[v.status] || "badge-gray"}">${v.status}</span></div>
      </div>
      <div class="record-meta">
        <div class="record-meta-item"><span>Color</span><strong>${escapeHtml(v.color || "—")}</strong></div>
        <div class="record-meta-item"><span>Price</span><strong>${money(v.selling_price)}</strong></div>
        <div class="record-meta-item" style="grid-column:1/-1;"><span>Branch</span><strong>${escapeHtml(v.branch_name || "—")}</strong></div>
      </div>
      <div class="card-actions">
        <button class="btn btn-outline btn-sm" onclick="Vehicles.edit('${v.id}')">Edit</button>
        ${v.status === "available" ? `<button class="btn btn-amber btn-sm" onclick="Vehicles.reserve('${v.id}')">Reserve</button>` : ""}
        ${v.status === "reserved" ? `<button class="btn btn-amber btn-sm" onclick="Vehicles.releaseReservation('${v.id}')">Release</button>` : ""}
        <button class="btn btn-teal btn-sm" onclick="Vehicles.openMoveBranch('${v.id}')" ${v.status !== "available" ? "disabled" : ""}>Transfer</button>
        <button class="btn btn-red btn-sm" onclick="Vehicles.remove('${v.id}')">Delete</button>
      </div>
    </div>`).join("");

  refreshIcons();
}

export function initVehicles() {
  document.getElementById("vehicleSearch").addEventListener("input", debounce(renderVehicles, 200));
  document.getElementById("vehicleStatusFilter").addEventListener("change", renderVehicles);
  document.getElementById("vehicleBranchFilter").addEventListener("change", renderVehicles);
  document.getElementById("btnNewVehicle").addEventListener("click", openNew);
  document.getElementById("btnExportVehicles").addEventListener("click", exportVehicles);
  document.getElementById("vehicleForm").addEventListener("submit", save);
  initImportExcel();
  document.getElementById("btnConfirmReserve")?.addEventListener("click", confirmReserve);

  // Purchase price (cost) is owner-only — staff shouldn't see what stock costs.
  const purchaseField = document.getElementById("fieldPurchasePrice");
  if (purchaseField) purchaseField.style.display = isOwner() ? "" : "none";
}

function openNew() {
  document.getElementById("vehicleModalTitle").textContent = "New vehicle";
  document.getElementById("vehicleForm").reset();
  document.getElementById("vehicleId").value = "";
  document.getElementById("vehicleBranch").value = state.activeBranchId || (state.branches[0]?.id ?? "");
  openModal("modal-vehicle");
}

function edit(id) {
  const v = state.vehicles.find((x) => x.id === id);
  if (!v) return;
  document.getElementById("vehicleModalTitle").textContent = "Edit vehicle";
  document.getElementById("vehicleId").value = v.id;
  document.getElementById("vehicleChassis").value = v.chassis_number || "";
  document.getElementById("vehicleMotorNumber").value = v.motor_number || "";
  document.getElementById("vehicleRegNumber").value = v.registration_number || "";
  document.getElementById("vehicleModel").value = v.model || "";
  document.getElementById("vehicleVariant").value = v.variant || "";
  document.getElementById("vehicleColor").value = v.color || "";
  document.getElementById("vehicleBattery").value = v.battery_capacity || "";
  document.getElementById("vehicleMotor").value = v.motor_power || "";
  document.getElementById("vehicleYear").value = v.manufacture_year || "";
  document.getElementById("vehiclePurchasePrice").value = v.purchase_price || 0;
  document.getElementById("vehicleSellingPrice").value = v.selling_price || 0;
  document.getElementById("vehicleBranch").value = v.branch_id || "";
  document.getElementById("vehicleStatus").value = v.status || "available";
  document.getElementById("vehicleNotes").value = v.notes || "";
  openModal("modal-vehicle");
}

async function save(e) {
  e.preventDefault();
  const id = document.getElementById("vehicleId").value;
  const btn = document.getElementById("vehicleSaveBtn");
  try {
    const chassis = required(document.getElementById("vehicleChassis").value, "Chassis number");
    const model = required(document.getElementById("vehicleModel").value, "Model");

    // Client-side duplicate-chassis pre-check (DB unique constraint is the real guard).
    const dup = state.vehicles.find((v) => v.chassis_number.toLowerCase() === chassis.toLowerCase() && v.id !== id);
    if (dup) throw new Error("A vehicle with this chassis number already exists");

    const payload = {
      chassis_number: chassis,
      motor_number: document.getElementById("vehicleMotorNumber").value.trim(),
      registration_number: document.getElementById("vehicleRegNumber").value.trim() || null,
      model,
      variant: document.getElementById("vehicleVariant").value.trim(),
      color: document.getElementById("vehicleColor").value.trim(),
      battery_capacity: document.getElementById("vehicleBattery").value.trim(),
      motor_power: document.getElementById("vehicleMotor").value.trim(),
      manufacture_year: Number(document.getElementById("vehicleYear").value) || null,
      purchase_price: Number(document.getElementById("vehiclePurchasePrice").value || 0),
      selling_price: Number(document.getElementById("vehicleSellingPrice").value || 0),
      branch_id: document.getElementById("vehicleBranch").value || null,
      status: document.getElementById("vehicleStatus").value,
      notes: document.getElementById("vehicleNotes").value.trim(),
    };

    btn.disabled = true;
    const { error } = id
      ? await sb.from("vehicles").update(payload).eq("id", id)
      : await sb.from("vehicles").insert(payload);
    if (error) {
      if (error.code === "23505") throw new Error("A vehicle with this chassis number already exists");
      throw error;
    }
    toast(id ? "Vehicle updated" : "Vehicle added");
    closeModal("modal-vehicle");
    await loadVehicles();
  } catch (err) {
    toast(err.message, "err");
  } finally {
    btn.disabled = false;
  }
}

async function remove(id) {
  const v = state.vehicles.find((x) => x.id === id);
  if (v && v.status === "sold") {
    return toast("This vehicle has already been sold and is linked to a sale record — it can't be deleted.", "err");
  }
  if (!confirm("Delete this vehicle? This cannot be undone.")) return;
  const { error } = await sb.from("vehicles").delete().eq("id", id);
  if (error) return toast(error.message, "err");
  toast("Vehicle deleted");
  await loadVehicles();
}

/** "Move to another branch" — now opens a proper transfer request
    (Phase 3 Central Inventory) instead of silently renaming branch_name. */
function openMoveBranch(id) {
  window.Transfers?.requestFor(id);
}

/** Stock Reservation (Phase 3, Module 2) — hold a vehicle for a specific
    customer without marking it sold. */
function reserve(id) {
  const v = state.vehicles.find((x) => x.id === id);
  if (!v) return;
  document.getElementById("reserveVehicleId").value = v.id;
  document.getElementById("reserveVehicleLabel").textContent = `${v.model} · ${v.chassis_number}`;
  fillSelect("reserveCustomer", state.customers, "Select customer", "full_name");
  document.getElementById("reserveUntil").value = "";
  openModal("modal-reserve-vehicle");
}

async function confirmReserve() {
  const id = document.getElementById("reserveVehicleId").value;
  const customerId = document.getElementById("reserveCustomer").value;
  if (!customerId) return toast("Select which customer this is reserved for", "err");
  const until = document.getElementById("reserveUntil").value || null;

  const btn = document.getElementById("btnConfirmReserve");
  btn.disabled = true;
  try {
    const { error } = await sb.from("vehicles").update({
      status: "reserved", reserved_for_customer_id: customerId, reserved_until: until,
    }).eq("id", id);
    if (error) throw error;
    toast("Vehicle reserved");
    closeModal("modal-reserve-vehicle");
    await loadVehicles();
  } catch (err) {
    toast(err.message, "err");
  } finally {
    btn.disabled = false;
  }
}

async function releaseReservation(id) {
  if (!confirm("Release this reservation and make the vehicle available again?")) return;
  const { error } = await sb.from("vehicles").update({
    status: "available", reserved_for_customer_id: null, reserved_until: null,
  }).eq("id", id);
  if (error) return toast(error.message, "err");
  toast("Reservation released");
  await loadVehicles();
}

function exportVehicles() {
  const owner = isOwner();
  const headers = ["Chassis Number", "Registration Number", "Model", "Variant", "Color"];
  if (owner) headers.push("Purchase Price");
  headers.push("Selling Price", "Branch", "Status");

  downloadCSV(
    "vehicles.csv",
    headers,
    state.vehicles.map((v) => {
      const row = [v.chassis_number, v.registration_number, v.model, v.variant, v.color];
      if (owner) row.push(v.purchase_price);
      row.push(v.selling_price, v.branch_name, v.status);
      return row;
    })
  );
}

// ═══════════════════════════════════════════════════════════════════
//  IMPORT FROM EXCEL — drag & drop .xlsx/.xls/.csv onto the dropzone,
//  preview + validate rows client-side, then bulk-insert valid rows.
//  Uses SheetJS (window.XLSX, loaded via CDN in index.html).
// ═══════════════════════════════════════════════════════════════════
const IMPORT_STATUSES = ["available", "reserved", "sold", "returned"];
let importRows = []; // parsed + validated rows ready to insert

// Accepts flexible header spellings, e.g. "Chassis Number", "chassis_no", "Chassis".
const HEADER_ALIASES = {
  chassis_number: ["chassis_number", "chassis no", "chassis_no", "chassis", "chassisnumber"],
  registration_number: ["registration_number", "registration no", "registration_no", "reg_number", "reg_no", "reg number", "number plate", "plate number", "registration"],
  model: ["model"],
  variant: ["variant"],
  color: ["color", "colour"],
  battery_capacity: ["battery_capacity", "battery capacity", "battery"],
  motor_power: ["motor_power", "motor power", "motor"],
  manufacture_year: ["manufacture_year", "year", "manufacture year"],
  purchase_price: ["purchase_price", "purchase price", "cost price"],
  selling_price: ["selling_price", "selling price", "price"],
  branch_name: ["branch_name", "branch", "branch name", "location"],
  status: ["status"],
  notes: ["notes", "remarks"],
};

function normalizeHeader(h) {
  return String(h || "").trim().toLowerCase().replace(/\s+/g, " ");
}

function mapRowKeys(rawRow) {
  const mapped = {};
  const rawKeys = Object.keys(rawRow);
  for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
    const key = rawKeys.find((k) => aliases.includes(normalizeHeader(k)));
    if (key !== undefined) mapped[field] = rawRow[key];
  }
  return mapped;
}

function validateImportRow(row, rowNum, seenChassis) {
  const errors = [];
  const chassis_number = String(row.chassis_number ?? "").trim();
  const model = String(row.model ?? "").trim();

  if (!chassis_number) errors.push("missing chassis number");
  if (!model) errors.push("missing model");

  const chassisLower = chassis_number.toLowerCase();
  if (chassis_number) {
    if (state.vehicles.some((v) => v.chassis_number.toLowerCase() === chassisLower)) {
      errors.push("already exists in stock");
    } else if (seenChassis.has(chassisLower)) {
      errors.push("duplicate within file");
    }
  }

  let status = String(row.status ?? "available").trim().toLowerCase();
  if (!IMPORT_STATUSES.includes(status)) status = "available";

  const parsed = {
    chassis_number, model,
    registration_number: String(row.registration_number ?? "").trim() || null,
    variant: String(row.variant ?? "").trim(),
    color: String(row.color ?? "").trim(),
    battery_capacity: String(row.battery_capacity ?? "").trim(),
    motor_power: String(row.motor_power ?? "").trim(),
    manufacture_year: Number(row.manufacture_year) || null,
    purchase_price: Number(row.purchase_price) || 0,
    selling_price: Number(row.selling_price) || 0,
    branch_name: String(row.branch_name ?? "").trim() || "Itahari Branch 1",
    status,
    notes: String(row.notes ?? "").trim(),
  };

  if (chassis_number && !errors.length) seenChassis.add(chassisLower);
  return { rowNum, data: parsed, errors };
}

function renderImportPreview(rows) {
  const wrap = document.getElementById("importPreviewWrap");
  const tbody = document.getElementById("importPreviewTbody");
  const summary = document.getElementById("importSummary");
  const confirmBtn = document.getElementById("btnConfirmImport");

  const validCount = rows.filter((r) => !r.errors.length).length;
  const errorCount = rows.length - validCount;

  summary.innerHTML = `
    <div class="button-row" style="margin-bottom:10px;">
      <span class="badge badge-green">${validCount} ready to import</span>
      ${errorCount ? `<span class="badge badge-red">${errorCount} skipped (errors)</span>` : ""}
      <span class="badge badge-gray">${rows.length} rows read</span>
    </div>`;

  tbody.innerHTML = rows.map((r) => `
    <tr class="${r.errors.length ? "import-row-error" : ""}">
      <td>${r.rowNum}</td>
      <td>${escapeHtml(r.data.chassis_number || "—")}</td>
      <td>${escapeHtml(r.data.registration_number || "—")}</td>
      <td>${escapeHtml(r.data.model || "—")}</td>
      <td>${money(r.data.selling_price)}</td>
      <td>${r.errors.length ? `<span class="badge badge-red">${escapeHtml(r.errors.join(", "))}</span>` : `<span class="badge badge-green">OK</span>`}</td>
    </tr>`).join("");

  wrap.style.display = rows.length ? "block" : "none";
  confirmBtn.disabled = validCount === 0;
  confirmBtn.textContent = validCount ? `Import ${validCount} vehicle${validCount === 1 ? "" : "s"}` : "Import vehicles";
}

function parseWorkbookFile(file) {
  if (!window.XLSX) return toast("Excel import library failed to load — check your connection.", "err");
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const wb = XLSX.read(e.target.result, { type: "array" });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rawRows = XLSX.utils.sheet_to_json(sheet, { defval: "" });
      if (!rawRows.length) throw new Error("The file has no data rows.");

      const seenChassis = new Set();
      importRows = rawRows.map((raw, i) => validateImportRow(mapRowKeys(raw), i + 2, seenChassis));
      renderImportPreview(importRows);
    } catch (err) {
      toast("Could not read file: " + err.message, "err");
    }
  };
  reader.onerror = () => toast("Could not read file.", "err");
  reader.readAsArrayBuffer(file);
}

async function confirmImport() {
  const btn = document.getElementById("btnConfirmImport");
  const validRows = importRows.filter((r) => !r.errors.length).map((r) => r.data);
  if (!validRows.length) return;

  btn.disabled = true;
  btn.textContent = "Importing…";
  try {
    // Insert in batches to keep individual requests small and errors traceable.
    const BATCH = 100;
    let inserted = 0;
    for (let i = 0; i < validRows.length; i += BATCH) {
      const batch = validRows.slice(i, i + BATCH);
      const { error, data } = await sb.from("vehicles").insert(batch).select("id");
      if (error) throw error;
      inserted += data?.length || batch.length;
    }
    toast(`Imported ${inserted} vehicle${inserted === 1 ? "" : "s"} successfully`);
    closeModal("modal-import-vehicles");
    resetImportModal();
    await loadVehicles();
  } catch (err) {
    toast("Import failed: " + (err.message || "unknown error"), "err");
  } finally {
    btn.disabled = false;
  }
}

function resetImportModal() {
  importRows = [];
  document.getElementById("importFileInput").value = "";
  document.getElementById("importSummary").innerHTML = "";
  document.getElementById("importPreviewWrap").style.display = "none";
  document.getElementById("importPreviewTbody").innerHTML = "";
  const confirmBtn = document.getElementById("btnConfirmImport");
  confirmBtn.disabled = true;
  confirmBtn.textContent = "Import vehicles";
}

function downloadTemplate() {
  const owner = isOwner();
  const headers = ["chassis_number", "registration_number", "model", "variant", "color", "battery_capacity", "motor_power", "manufacture_year"];
  const demoRow = ["CH-DEMO-001", "Ko 01 Pa 1234", "Alfa Green X2", "Deluxe", "White", "3.2 kWh", "1500W", "2025"];
  if (owner) { headers.push("purchase_price"); demoRow.push("180000"); }
  headers.push("selling_price", "branch_name", "status", "notes");
  demoRow.push("215000", "Itahari Branch 1", "available", "");

  downloadCSV("vehicle-import-template.csv", headers, [demoRow]);
}

function initImportExcel() {
  const dropzone = document.getElementById("importDropzone");
  const fileInput = document.getElementById("importFileInput");

  document.getElementById("btnImportVehicles").addEventListener("click", () => {
    resetImportModal();
    openModal("modal-import-vehicles");
  });
  document.getElementById("btnDownloadTemplate").addEventListener("click", (e) => { e.preventDefault(); downloadTemplate(); });
  document.getElementById("btnConfirmImport").addEventListener("click", confirmImport);

  // Staff shouldn't be told purchase_price is an expected column at all.
  const hint = document.getElementById("importColumnsHint");
  if (hint && !isOwner()) {
    hint.innerHTML = `
      Expected columns (any order, case-insensitive): <code>chassis_number*</code>, <code>model*</code>,
      registration_number, variant, color, battery_capacity, motor_power, manufacture_year, selling_price, status, notes.
      <a href="#" id="btnDownloadTemplate2">Download a template</a>.`;
    document.getElementById("btnDownloadTemplate2").addEventListener("click", (e) => { e.preventDefault(); downloadTemplate(); });
  }

  dropzone.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", () => { if (fileInput.files[0]) parseWorkbookFile(fileInput.files[0]); });

  ["dragenter", "dragover"].forEach((evt) =>
    dropzone.addEventListener(evt, (e) => { e.preventDefault(); e.stopPropagation(); dropzone.classList.add("dragover"); })
  );
  ["dragleave", "drop"].forEach((evt) =>
    dropzone.addEventListener(evt, (e) => { e.preventDefault(); e.stopPropagation(); dropzone.classList.remove("dragover"); })
  );
  dropzone.addEventListener("drop", (e) => {
    const file = e.dataTransfer.files?.[0];
    if (file) parseWorkbookFile(file);
  });
}

// Expose for inline onclick handlers rendered via innerHTML.
window.Vehicles = { edit, remove, openMoveBranch, reserve, releaseReservation };
