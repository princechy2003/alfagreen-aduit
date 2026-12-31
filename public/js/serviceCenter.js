// ═══════════════════════════════════════════════════════════════════
//  SERVICE CENTER — Phase 3, Module 3
//  A job card can reference a vehicle we know about, or just a
//  plate/registration number for a walk-in we never sold — service
//  centers routinely work on vehicles from outside their own stock.
//  Adding a part to a job writes to the spare-parts stock ledger via
//  a database trigger (see fn_service_job_part_added in
//  schema_phase3_round3.sql); this module never touches stock directly.
// ═══════════════════════════════════════════════════════════════════
import { sb } from "./supabaseClient.js";
import { state, setCache } from "./state.js";
import {
  toast, openModal, closeModal, money, escapeHtml, required,
  loadingRow, emptyState, debounce, fillSelect, isValidPhone, refreshIcons, todayISO, formatDate,
} from "./utils.js";
import { APP_CONFIG } from "./config.js";

const STATUS_BADGE = {
  open: "badge-amber", in_progress: "badge-blue", waiting_parts: "badge-red",
  completed: "badge-green", cancelled: "badge-gray",
};
const STATUS_LABEL = {
  open: "Open", in_progress: "In progress", waiting_parts: "Waiting on parts",
  completed: "Completed", cancelled: "Cancelled",
};
let activeTab = "active";
let jobPartRowSeq = 0;

export async function loadServiceJobs() {
  const tbody = document.getElementById("serviceJobsTbody");
  if (tbody) tbody.innerHTML = loadingRow(6);
  const { data, error } = await sb
    .from("service_jobs")
    .select("*, vehicles(model, chassis_number), customers(full_name, phone), service_job_parts(*, spare_parts(part_name))")
    .order("created_at", { ascending: false });
  if (error) { toast(error.message, "err"); return; }
  setCache("serviceJobs", data);
  renderServiceJobs();
}

function filteredJobs() {
  const q = (document.getElementById("serviceJobSearch")?.value || "").toLowerCase();
  return (state.serviceJobs || []).filter((j) => {
    if (state.activeBranchId && j.branch_id !== state.activeBranchId) return false;
    if (activeTab === "active" && ["completed", "cancelled"].includes(j.status)) return false;
    if (activeTab === "completed" && j.status !== "completed") return false;
    const vehicleLabel = j.vehicles ? `${j.vehicles.model} ${j.vehicles.chassis_number}` : (j.vehicle_number_text || "");
    return vehicleLabel.toLowerCase().includes(q) ||
      (j.customers?.full_name || "").toLowerCase().includes(q) ||
      (j.job_number || "").toLowerCase().includes(q);
  });
}

export function renderServiceJobs() {
  const rows = filteredJobs();
  const tbody = document.getElementById("serviceJobsTbody");
  const cards = document.getElementById("serviceJobsCards");
  if (!tbody) return;

  const vehicleLabel = (j) => j.vehicles ? `${j.vehicles.model} · ${j.vehicles.chassis_number}` : (j.vehicle_number_text || "—");

  tbody.innerHTML = rows.length ? rows.map((j) => `
    <tr>
      <td><strong>${escapeHtml(j.job_number)}</strong><div class="text-muted">${formatDate(j.created_at)}</div></td>
      <td>${escapeHtml(vehicleLabel(j))}</td>
      <td>${escapeHtml(j.customers?.full_name || "—")}</td>
      <td>${money(j.total_cost)}</td>
      <td><span class="badge ${STATUS_BADGE[j.status] || "badge-gray"}">${STATUS_LABEL[j.status] || j.status}</span></td>
      <td>
        <div class="button-row" style="flex-wrap:nowrap;">
          <button class="btn btn-outline btn-sm btn-icon" title="View / manage" onclick="ServiceCenter.view('${j.id}')"><span data-lucide="wrench"></span></button>
        </div>
      </td>
    </tr>`).join("") : emptyState("No job cards match your search.", 6);

  cards.innerHTML = rows.length ? rows.map((j) => `
    <div class="record-card">
      <div class="record-card-head">
        <div><div class="record-card-title">${escapeHtml(j.job_number)}</div><div class="record-card-subtitle">${escapeHtml(vehicleLabel(j))}</div></div>
        <span class="badge ${STATUS_BADGE[j.status] || "badge-gray"}">${STATUS_LABEL[j.status] || j.status}</span>
      </div>
      <div class="record-copy">${escapeHtml(j.customers?.full_name || "Walk-in")} · ${money(j.total_cost)}</div>
      <div class="card-actions">
        <button class="btn btn-outline btn-sm" onclick="ServiceCenter.view('${j.id}')">View / manage</button>
      </div>
    </div>`).join("") : emptyState("No job cards match your search.");

  refreshIcons();
}

export function initServiceCenter() {
  document.getElementById("serviceJobSearch").addEventListener("input", debounce(renderServiceJobs, 200));
  document.querySelectorAll("#serviceJobTabs .tab-item").forEach((tab) => {
    tab.addEventListener("click", () => {
      activeTab = tab.dataset.tab;
      document.querySelectorAll("#serviceJobTabs .tab-item").forEach((t) => t.classList.toggle("active", t === tab));
      renderServiceJobs();
    });
  });
  document.getElementById("btnNewServiceJob").addEventListener("click", openNew);
  document.getElementById("serviceJobForm").addEventListener("submit", save);
  document.getElementById("btnAddJobPartRow").addEventListener("click", () => addPartRow());
  document.getElementById("jobVehicleMode").addEventListener("change", (e) => {
    const isManual = e.target.value === "manual";
    document.getElementById("jobExistingVehicleWrap").style.display = isManual ? "none" : "block";
    document.getElementById("jobVehicleNumberWrap").style.display = isManual ? "block" : "none";
  });
  document.getElementById("jobCustomerMode").addEventListener("change", (e) => {
    const isNew = e.target.value === "new";
    document.getElementById("jobExistingCustomerWrap").style.display = isNew ? "none" : "block";
    document.getElementById("jobNewCustomerWrap").style.display = isNew ? "block" : "none";
  });
  document.getElementById("jobWarrantyCovered").addEventListener("change", (e) => {
    document.getElementById("jobWarrantyNotesWrap").style.display = e.target.checked ? "block" : "none";
  });

  // View/manage modal controls
  document.getElementById("jobStatusSelect").addEventListener("change", updateJobStatus);
  document.getElementById("jobLaborCostInput").addEventListener("change", updateJobLaborCost);
  document.getElementById("btnAddPartToJob").addEventListener("click", addPartToOpenJob);
  document.getElementById("btnPrintServiceInvoice").addEventListener("click", printServiceInvoice);
}

function addPartRow() {
  const id = "jpr-" + ++jobPartRowSeq;
  const wrap = document.getElementById("jobPartsRows");
  const row = document.createElement("div");
  row.className = "job-part-row";
  row.id = id;
  const options = (state.spareParts || []).filter((p) => p.status === "active")
    .map((p) => `<option value="${p.id}" data-price="${p.selling_price}">${escapeHtml(p.part_name)} (${p.quantity_in_stock} in stock)</option>`).join("");
  row.innerHTML = `
    <select class="jpr-part">${options}</select>
    <input type="number" placeholder="Qty" min="1" value="1" class="jpr-qty" style="max-width:70px;">
    <button type="button" class="btn btn-red btn-sm btn-icon" onclick="document.getElementById('${id}').remove();"><span data-lucide="x"></span></button>
  `;
  wrap.appendChild(row);
  refreshIcons();
}

function readPartRows() {
  return [...document.querySelectorAll("#jobPartsRows .job-part-row")].map((row) => {
    const sel = row.querySelector(".jpr-part");
    return {
      spare_part_id: sel.value,
      unit_price: Number(sel.selectedOptions[0]?.dataset.price || 0),
      quantity: Number(row.querySelector(".jpr-qty").value || 1),
    };
  }).filter((r) => r.spare_part_id);
}

function openNew() {
  document.getElementById("serviceJobForm").reset();
  document.getElementById("jobPartsRows").innerHTML = "";
  document.getElementById("jobVehicleMode").value = "existing";
  document.getElementById("jobExistingVehicleWrap").style.display = "block";
  document.getElementById("jobVehicleNumberWrap").style.display = "none";
  document.getElementById("jobCustomerMode").value = "existing";
  document.getElementById("jobExistingCustomerWrap").style.display = "block";
  document.getElementById("jobNewCustomerWrap").style.display = "none";
  document.getElementById("jobWarrantyNotesWrap").style.display = "none";
  fillJobVehicleOptions();
  fillSelect("jobExistingCustomer", state.customers, "Select customer", "full_name");
  if (document.getElementById("jobBranch")) document.getElementById("jobBranch").value = state.activeBranchId || (state.branches[0]?.id ?? "");
  openModal("modal-service-job");
}

/** Vehicle dropdown labeled by chassis number, same convention as Sales
    (model alone is ambiguous once you have more than one of a model). */
function fillJobVehicleOptions() {
  const el = document.getElementById("jobExistingVehicle");
  const current = el.value;
  el.innerHTML = `<option value="">Select vehicle</option>` +
    (state.vehicles || []).map((v) =>
      `<option value="${v.id}">${escapeHtml(v.chassis_number)} — ${escapeHtml(v.model)}${v.variant ? " " + escapeHtml(v.variant) : ""}</option>`
    ).join("");
  if (current) el.value = current;
}

async function resolveJobCustomerId() {
  const mode = document.getElementById("jobCustomerMode").value;
  if (mode === "existing") {
    return document.getElementById("jobExistingCustomer").value || null;
  }
  const full_name = document.getElementById("jobCustomerName").value.trim();
  if (!full_name) return null; // walk-in with no record kept — allowed for service
  const phone = document.getElementById("jobCustomerPhone").value.trim();
  if (phone && !isValidPhone(phone)) throw new Error("Enter a valid phone number");
  const { data, error } = await sb.from("customers").insert({ full_name, phone, source: "walk_in" }).select().single();
  if (error) throw error;
  return data.id;
}

async function save(e) {
  e.preventDefault();
  const btn = document.getElementById("serviceJobSaveBtn");
  btn.disabled = true;
  try {
    const vehicleMode = document.getElementById("jobVehicleMode").value;
    const vehicle_id = vehicleMode === "existing" ? (document.getElementById("jobExistingVehicle").value || null) : null;
    const vehicle_number_text = vehicleMode === "manual" ? required(document.getElementById("jobVehicleNumberText").value, "Vehicle/plate number") : null;
    if (!vehicle_id && !vehicle_number_text) throw new Error("Select a vehicle or enter a plate number");

    const customer_id = await resolveJobCustomerId();
    const parts = readPartRows();

    const payload = {
      vehicle_id, vehicle_number_text, customer_id,
      problem_description: required(document.getElementById("jobProblem").value, "Problem description"),
      technician: document.getElementById("jobTechnician").value.trim(),
      labor_cost: Number(document.getElementById("jobLaborCost").value || 0),
      warranty_covered: document.getElementById("jobWarrantyCovered").checked,
      warranty_notes: document.getElementById("jobWarrantyNotes").value.trim(),
      branch_id: document.getElementById("jobBranch")?.value || state.activeBranchId || null,
    };

    const { data: job, error } = await sb.from("service_jobs").insert(payload).select().single();
    if (error) throw error;

    if (parts.length) {
      const { error: partsError } = await sb.from("service_job_parts").insert(
        parts.map((p) => ({ ...p, job_id: job.id }))
      );
      if (partsError) throw partsError;
    }

    toast(`Job card ${job.job_number} created`);
    closeModal("modal-service-job");
    await Promise.all([loadServiceJobs(), reloadSpareParts?.()]);
  } catch (err) {
    toast(err.message, "err");
  } finally {
    btn.disabled = false;
  }
}

/* ── View / manage an existing job ─────────────────────────────── */
let viewingJobId = null;

function view(id) {
  const j = (state.serviceJobs || []).find((x) => x.id === id);
  if (!j) return;
  viewingJobId = id;

  document.getElementById("jobViewTitle").textContent = j.job_number;
  document.getElementById("jobViewSubtitle").textContent =
    `${j.vehicles ? j.vehicles.model + " · " + j.vehicles.chassis_number : j.vehicle_number_text} · ${j.customers?.full_name || "Walk-in"}`;
  document.getElementById("jobViewProblem").textContent = j.problem_description;
  document.getElementById("jobViewTechnician").textContent = j.technician || "Unassigned";
  document.getElementById("jobStatusSelect").value = j.status;
  document.getElementById("jobLaborCostInput").value = j.labor_cost;
  document.getElementById("jobViewWarranty").textContent = j.warranty_covered ? `Covered${j.warranty_notes ? " — " + j.warranty_notes : ""}` : "Not covered";

  renderJobParts(j);
  fillSelect("jobAddPartSelect", (state.spareParts || []).filter((p) => p.status === "active" && p.quantity_in_stock > 0), "Select part", "part_name");
  openModal("modal-service-job-view");
}

function renderJobParts(j) {
  const el = document.getElementById("jobViewParts");
  const parts = j.service_job_parts || [];
  el.innerHTML = parts.length ? parts.map((p) => `
    <div class="permission-row">
      <div><strong>${escapeHtml(p.spare_parts?.part_name || "Part")}</strong><div class="text-muted">Qty ${p.quantity} × ${money(p.unit_price)}</div></div>
      <strong>${money(p.quantity * p.unit_price)}</strong>
    </div>`).join("") : `<p class="text-muted" style="padding:8px 0;">No parts used yet.</p>`;
  document.getElementById("jobViewTotals").innerHTML = `
    <div class="permission-row"><div>Labor</div><strong>${money(j.labor_cost)}</strong></div>
    <div class="permission-row"><div>Parts</div><strong>${money(j.parts_cost)}</strong></div>
    <div class="permission-row"><div><strong>Total</strong></div><strong>${money(j.total_cost)}</strong></div>`;
}

async function updateJobStatus(e) {
  const { error } = await sb.from("service_jobs").update({ status: e.target.value }).eq("id", viewingJobId);
  if (error) return toast(error.message, "err");
  toast("Status updated");
  await loadServiceJobs();
}

async function updateJobLaborCost(e) {
  const labor_cost = Number(e.target.value || 0);
  const { error } = await sb.from("service_jobs").update({ labor_cost }).eq("id", viewingJobId);
  if (error) return toast(error.message, "err");
  await loadServiceJobs();
  const j = state.serviceJobs.find((x) => x.id === viewingJobId);
  if (j) renderJobParts(j);
}

async function addPartToOpenJob() {
  const spare_part_id = document.getElementById("jobAddPartSelect").value;
  const quantity = Number(document.getElementById("jobAddPartQty").value || 1);
  if (!spare_part_id) return toast("Select a part", "err");
  const part = state.spareParts.find((p) => p.id === spare_part_id);

  const btn = document.getElementById("btnAddPartToJob");
  btn.disabled = true;
  try {
    const { error } = await sb.from("service_job_parts").insert({
      job_id: viewingJobId, spare_part_id, quantity, unit_price: part?.selling_price || 0,
    });
    if (error) throw error;
    toast("Part added to job");
    document.getElementById("jobAddPartQty").value = 1;
    await Promise.all([loadServiceJobs(), reloadSpareParts?.()]);
    view(viewingJobId);
  } catch (err) {
    toast(err.message, "err");
  } finally {
    btn.disabled = false;
  }
}

function printServiceInvoice() {
  const j = state.serviceJobs.find((x) => x.id === viewingJobId);
  if (!j) return;
  const parts = j.service_job_parts || [];
  document.getElementById("printableInvoice").innerHTML = `
    <div class="invoice-header">
      <div><h2>${APP_CONFIG.companyName}</h2><p>Service Invoice</p></div>
      <div style="text-align:right;">
        <h3>${escapeHtml(j.job_number)}</h3>
        <p>Date: ${formatDate(j.created_at)}</p>
      </div>
    </div>
    <p><strong>Vehicle:</strong> ${escapeHtml(j.vehicles ? j.vehicles.model + " · " + j.vehicles.chassis_number : j.vehicle_number_text || "")}</p>
    <p><strong>Customer:</strong> ${escapeHtml(j.customers?.full_name || "Walk-in")}</p>
    <p><strong>Problem:</strong> ${escapeHtml(j.problem_description)}</p>
    <table class="invoice-table">
      <thead><tr><th>Item</th><th>Qty</th><th>Amount</th></tr></thead>
      <tbody>
        ${parts.map((p) => `<tr><td>${escapeHtml(p.spare_parts?.part_name || "Part")}</td><td>${p.quantity}</td><td>${money(p.quantity * p.unit_price)}</td></tr>`).join("")}
        <tr><td>Labor</td><td>—</td><td>${money(j.labor_cost)}</td></tr>
      </tbody>
    </table>
    <div class="invoice-totals"><div><span>Total</span><strong>${money(j.total_cost)}</strong></div></div>
    ${j.warranty_covered ? `<p style="margin-top:10px;"><strong>Warranty:</strong> Covered${j.warranty_notes ? " — " + escapeHtml(j.warranty_notes) : ""}</p>` : ""}
  `;
  window.print();
}

let reloadSpareParts = null;
export function setSparePartsReloader(fn) { reloadSpareParts = fn; }

window.ServiceCenter = { view };
