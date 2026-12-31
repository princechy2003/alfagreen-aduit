// ═══════════════════════════════════════════════════════════════════
//  SPARE PARTS — Phase 3, Module 4
//  Its own inventory (separate stock and pricing from vehicles).
//  Every stock change — purchase, sale, adjustment, or use on a
//  service job — goes through spare_part_transactions; quantity_in_stock
//  is a cache the database keeps in sync via trigger, never edited
//  directly from here.
// ═══════════════════════════════════════════════════════════════════
import { sb } from "./supabaseClient.js";
import { state, setCache } from "./state.js";

// Simple demand forecast: average monthly usage over the last 90 days
// of spare_part_transactions (outgoing quantities), projected forward.
const FORECAST_DAYS = 90;
const forecastByPart = new Map();
import {
  toast, openModal, closeModal, money, escapeHtml, required,
  loadingRow, emptyState, debounce, fillSelect, refreshIcons,
} from "./utils.js";

export async function loadSpareParts() {
  const tbody = document.getElementById("sparePartsTbody");
  if (tbody) tbody.innerHTML = loadingRow(8);
  const { data, error } = await sb
    .from("spare_parts")
    .select("*, suppliers(company_name)")
    .is("deleted_at", null)
    .order("part_name");
  if (error) { toast(error.message, "err"); return; }
  setCache("spareParts", data);

  // Load recent transactions to build a simple demand forecast.
  forecastByPart.clear();
  const cutoff = new Date(Date.now() - FORECAST_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const { data: txs } = await sb
    .from("spare_part_transactions")
    .select("spare_part_id, quantity_change, created_at")
    .gte("created_at", cutoff);
  const usage = new Map();
  (txs || []).forEach((t) => {
    if (!t.spare_part_id) return;
    const q = Number(t.quantity_change || 0);
    if (q >= 0) return; // only outgoing usage counts
    const cur = usage.get(t.spare_part_id) || 0;
    usage.set(t.spare_part_id, cur + Math.abs(q));
  });
  (data || []).forEach((p) => {
    const used = usage.get(p.id) || 0;
    const avgMonthly = used / (FORECAST_DAYS / 30);
    const forecastNext = Math.ceil(avgMonthly);
    const suggested = Math.max(0, forecastNext + Number(p.min_stock_level || 0) - Number(p.quantity_in_stock || 0));
    forecastByPart.set(p.id, { avgMonthly, forecastNext, suggested });
  });

  renderSpareParts();
  fillSelect("jobPartSelect", (state.spareParts || []).filter((p) => p.status === "active" && p.quantity_in_stock > 0), "Select part", "part_name");
}

function forecastFor(id) {
  return forecastByPart.get(id) || { avgMonthly: 0, forecastNext: 0, suggested: 0 };
}

function filteredSpareParts() {
  const q = (document.getElementById("sparePartSearch")?.value || "").toLowerCase();
  const lowOnly = document.getElementById("sparePartLowStockFilter")?.checked;
  const reorderOnly = document.getElementById("sparePartReorderFilter")?.checked;
  return (state.spareParts || []).filter((p) => {
    if (state.activeBranchId && p.branch_id !== state.activeBranchId) return false;
    if (lowOnly && p.quantity_in_stock > p.min_stock_level) return false;
    if (reorderOnly && forecastFor(p.id).suggested <= 0) return false;
    return (p.part_name || "").toLowerCase().includes(q) ||
      (p.part_number || "").toLowerCase().includes(q) ||
      (p.barcode || "").toLowerCase().includes(q) ||
      (p.category || "").toLowerCase().includes(q);
  });
}

export function renderSpareParts() {
  const rows = filteredSpareParts();
  const tbody = document.getElementById("sparePartsTbody");
  const cards = document.getElementById("sparePartsCards");
  if (!tbody) return;

  const stockBadge = (p) => p.quantity_in_stock <= 0
    ? `<span class="badge badge-red">Out of stock</span>`
    : p.quantity_in_stock <= p.min_stock_level
      ? `<span class="badge badge-amber">${p.quantity_in_stock} low</span>`
      : `<span class="badge badge-green">${p.quantity_in_stock}</span>`;

  tbody.innerHTML = rows.length ? rows.map((p) => {
    const f = forecastFor(p.id);
    const reorderBadge = f.suggested > 0
      ? `<span class="badge badge-amber">+${f.suggested}</span>`
      : `<span class="badge badge-green">OK</span>`;
    return `
    <tr>
      <td><strong>${escapeHtml(p.part_name)}</strong><div class="text-muted">${escapeHtml(p.part_number)}${p.barcode ? " · " + escapeHtml(p.barcode) : ""}</div></td>
      <td>${escapeHtml(p.category || "—")}</td>
      <td>${escapeHtml(p.suppliers?.company_name || "—")}</td>
      <td>${money(p.selling_price)}</td>
      <td>${stockBadge(p)}</td>
      <td>${f.avgMonthly.toFixed(1)}</td>
      <td>${reorderBadge}</td>
      <td>
        <div class="button-row" style="flex-wrap:nowrap;">
          <button class="btn btn-outline btn-sm btn-icon" title="Edit" onclick="SpareParts.edit('${p.id}')"><span data-lucide="pencil"></span></button>
          <button class="btn btn-teal btn-sm btn-icon" title="Stock movement" onclick="SpareParts.openMovement('${p.id}')"><span data-lucide="repeat"></span></button>
          <button class="btn btn-red btn-sm btn-icon" title="Delete" onclick="SpareParts.remove('${p.id}')"><span data-lucide="trash-2"></span></button>
        </div>
      </td>
    </tr>`;
  }).join("") : emptyState("No spare parts match your search.", 8);

  cards.innerHTML = rows.length ? rows.map((p) => `
    <div class="record-card">
      <div class="record-card-head">
        <div><div class="record-card-title">${escapeHtml(p.part_name)}</div><div class="record-card-subtitle">${escapeHtml(p.part_number)}</div></div>
        ${stockBadge(p)}
      </div>
      <div class="record-copy">${money(p.selling_price)} ${p.category ? "· " + escapeHtml(p.category) : ""}</div>
      <div class="card-actions">
        <button class="btn btn-outline btn-sm" onclick="SpareParts.edit('${p.id}')">Edit</button>
        <button class="btn btn-teal btn-sm" onclick="SpareParts.openMovement('${p.id}')">Stock</button>
        <button class="btn btn-red btn-sm" onclick="SpareParts.remove('${p.id}')">Delete</button>
      </div>
    </div>`).join("") : emptyState("No spare parts match your search.");

  refreshIcons();
}

let editingId = null;

export function initSpareParts() {
  document.getElementById("sparePartSearch").addEventListener("input", debounce(renderSpareParts, 200));
  document.getElementById("sparePartLowStockFilter").addEventListener("change", renderSpareParts);
  document.getElementById("sparePartReorderFilter")?.addEventListener("change", renderSpareParts);
  document.getElementById("btnNewSparePart").addEventListener("click", openNew);
  document.getElementById("sparePartForm").addEventListener("submit", save);
  document.getElementById("stockMovementForm").addEventListener("submit", submitMovement);
  document.getElementById("movementType").addEventListener("change", (e) => {
    document.getElementById("movementDirectionWrap").style.display = e.target.value === "adjustment" ? "block" : "none";
  });
}

function openNew() {
  editingId = null;
  document.getElementById("sparePartForm").reset();
  document.getElementById("sparePartModalTitle").textContent = "New spare part";
  document.getElementById("sparePartStatus").value = "active";
  document.getElementById("sparePartMinStock").value = 3;
  fillSelect("sparePartSupplier", (state.suppliers || []).filter((s) => s.status === "active"), "No supplier", "company_name");
  if (document.getElementById("sparePartBranch")) document.getElementById("sparePartBranch").value = state.activeBranchId || (state.branches[0]?.id ?? "");
  openModal("modal-spare-part");
}

function openEdit(id) {
  const p = (state.spareParts || []).find((x) => x.id === id);
  if (!p) return;
  editingId = id;
  document.getElementById("sparePartModalTitle").textContent = "Edit spare part";
  fillSelect("sparePartSupplier", (state.suppliers || []).filter((s) => s.status === "active"), "No supplier", "company_name");
  document.getElementById("sparePartName").value = p.part_name || "";
  document.getElementById("sparePartBarcode").value = p.barcode || "";
  document.getElementById("sparePartCategory").value = p.category || "";
  document.getElementById("sparePartSupplier").value = p.supplier_id || "";
  document.getElementById("sparePartUnitCost").value = p.unit_cost || 0;
  document.getElementById("sparePartSellingPrice").value = p.selling_price || 0;
  document.getElementById("sparePartMinStock").value = p.min_stock_level || 3;
  document.getElementById("sparePartBranch").value = p.branch_id || "";
  document.getElementById("sparePartStatus").value = p.status || "active";
  openModal("modal-spare-part");
}

async function save(e) {
  e.preventDefault();
  const btn = document.getElementById("sparePartSaveBtn");
  btn.disabled = true;
  try {
    const payload = {
      part_name: required(document.getElementById("sparePartName").value, "Part name"),
      barcode: document.getElementById("sparePartBarcode").value.trim() || null,
      category: document.getElementById("sparePartCategory").value.trim(),
      supplier_id: document.getElementById("sparePartSupplier").value || null,
      unit_cost: Number(document.getElementById("sparePartUnitCost").value || 0),
      selling_price: Number(document.getElementById("sparePartSellingPrice").value || 0),
      min_stock_level: Number(document.getElementById("sparePartMinStock").value || 3),
      branch_id: document.getElementById("sparePartBranch")?.value || state.activeBranchId || null,
      status: document.getElementById("sparePartStatus").value,
    };

    const { error } = editingId
      ? await sb.from("spare_parts").update(payload).eq("id", editingId)
      : await sb.from("spare_parts").insert(payload);
    if (error) throw error;

    toast(editingId ? "Spare part updated" : "Spare part added");
    closeModal("modal-spare-part");
    await loadSpareParts();
  } catch (err) {
    toast(err.message, "err");
  } finally {
    btn.disabled = false;
  }
}

async function remove(id) {
  if (!confirm("Delete this spare part? This cannot be undone.")) return;
  const { error } = await sb.from("spare_parts").update({ deleted_at: new Date().toISOString() }).eq("id", id);
  if (error) return toast(error.message, "err");
  toast("Spare part deleted");
  await loadSpareParts();
}

/* ── Stock movement — Purchase / Sale / Adjustment ────────────────
   All three write to the same spare_part_transactions ledger; only
   the sign and label differ. "Service use" is written by the
   database itself when a part is added to a job card, not from here. */
function openMovement(id) {
  const p = (state.spareParts || []).find((x) => x.id === id);
  if (!p) return;
  document.getElementById("movementPartId").value = p.id;
  document.getElementById("movementPartLabel").textContent = `${p.part_name} — currently ${p.quantity_in_stock} in stock`;
  document.getElementById("movementType").value = "purchase";
  document.getElementById("movementQuantity").value = "";
  document.getElementById("movementNote").value = "";
  openModal("modal-stock-movement");
}

async function submitMovement(e) {
  e.preventDefault();
  const partId = document.getElementById("movementPartId").value;
  const type = document.getElementById("movementType").value;
  const qty = Number(document.getElementById("movementQuantity").value || 0);
  if (qty <= 0) return toast("Enter a quantity greater than zero", "err");

  const btn = document.getElementById("stockMovementSaveBtn");
  btn.disabled = true;
  try {
    const quantity_change = type === "purchase" ? qty : type === "sale" ? -qty : (document.getElementById("movementDirection").value === "in" ? qty : -qty);
    const { error } = await sb.from("spare_part_transactions").insert({
      spare_part_id: partId,
      type,
      quantity_change,
      unit_price: type === "purchase"
        ? Number(state.spareParts.find((p) => p.id === partId)?.unit_cost || 0)
        : Number(state.spareParts.find((p) => p.id === partId)?.selling_price || 0),
      reference_note: document.getElementById("movementNote").value.trim(),
    });
    if (error) throw error;

    toast("Stock updated");
    closeModal("modal-stock-movement");
    await loadSpareParts();
  } catch (err) {
    toast(err.message, "err");
  } finally {
    btn.disabled = false;
  }
}

window.SpareParts = { edit: openEdit, remove, openMovement };
