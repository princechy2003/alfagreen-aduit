// ═══════════════════════════════════════════════════════════════════
//  PURCHASES — Phase 2, Module 5
//  Approving a purchase auto-creates vehicles in stock via the DB
//  trigger fn_purchase_approved_create_vehicles(); this module only
//  needs to flip approval_status — the stock side effect is atomic
//  and handled entirely by the database.
// ═══════════════════════════════════════════════════════════════════
import { sb } from "./supabaseClient.js";
import { state, setCache } from "./state.js";
import {
  toast, openModal, closeModal, money, escapeHtml, required,
  loadingRow, emptyState, debounce, todayISO, refreshIcons,
} from "./utils.js";
import { isOwner, access } from "./rbac.js";

const STATUS_BADGE = { pending: "badge-amber", approved: "badge-green", rejected: "badge-red" };
let activeTab = "all";
let itemRowSeq = 0;

export async function loadPurchases() {
  const tbody = document.getElementById("purchasesTbody");
  if (tbody) tbody.innerHTML = loadingRow(6);
  const { data, error } = await sb
    .from("purchases")
    .select("*, suppliers(company_name), purchase_items(*)")
    .order("created_at", { ascending: false });
  if (error) { toast(error.message, "err"); return; }
  setCache("purchases", data);
  renderPurchases();
}

function itemsTotal(p) {
  return (p.purchase_items || []).reduce((s, it) => s + Number(it.quantity || 0) * Number(it.unit_price || 0), 0);
}
function grandTotal(p) {
  return Number(p.total_cost || 0) + itemsTotal(p);
}

function filteredPurchases() {
  const q = (document.getElementById("purchaseSearch")?.value || "").toLowerCase();
  return (state.purchases || []).filter((p) => {
    if (state.activeBranchId && p.branch_id !== state.activeBranchId) return false;
    if (activeTab !== "all" && p.approval_status !== activeTab) return false;
    return (p.purchase_number || "").toLowerCase().includes(q) || (p.suppliers?.company_name || "").toLowerCase().includes(q);
  });
}

export function renderPurchases() {
  const rows = filteredPurchases();
  const tbody = document.getElementById("purchasesTbody");
  const cards = document.getElementById("purchasesCards");
  if (!tbody) return;

  const actionsFor = (p) => {
    if (p.approval_status !== "pending") return "";
    return `
      <button class="btn btn-green btn-sm" onclick="Purchases.approve('${p.id}')">Approve</button>
      <button class="btn btn-outline btn-sm" onclick="Purchases.reject('${p.id}')">Reject</button>`;
  };

  tbody.innerHTML = rows.length ? rows.map((p) => `
    <tr>
      <td><strong>${escapeHtml(p.purchase_number)}</strong></td>
      <td>${escapeHtml(p.suppliers?.company_name || "—")}</td>
      <td>${(p.purchase_items || []).length} item(s)</td>
      <td>${money(grandTotal(p))}</td>
      <td><span class="badge ${STATUS_BADGE[p.approval_status] || "badge-gray"}">${p.approval_status}</span></td>
      <td><div class="button-row" style="flex-wrap:nowrap;">
        <button class="btn btn-outline btn-sm btn-icon" title="View" onclick="Purchases.view('${p.id}')"><span data-lucide="eye"></span></button>
        ${actionsFor(p)}
      </div></td>
    </tr>`).join("") : emptyState("No purchase orders match your search.", 6);

  cards.innerHTML = rows.length ? rows.map((p) => `
    <div class="record-card">
      <div class="record-card-head">
        <div><div class="record-card-title">${escapeHtml(p.purchase_number)}</div><div class="record-card-subtitle">${escapeHtml(p.suppliers?.company_name || "—")}</div></div>
        <span class="badge ${STATUS_BADGE[p.approval_status] || "badge-gray"}">${p.approval_status}</span>
      </div>
      <div class="record-copy">${(p.purchase_items || []).length} item(s) · ${money(grandTotal(p))}</div>
      <div class="card-actions">
        <button class="btn btn-outline btn-sm" onclick="Purchases.view('${p.id}')">View</button>
        ${actionsFor(p)}
      </div>
    </div>`).join("") : emptyState("No purchase orders match your search.");

  refreshIcons();
}

export function initPurchases() {
  document.getElementById("purchaseSearch").addEventListener("input", debounce(renderPurchases, 200));
  document.querySelectorAll("#purchaseTabs .tab-item").forEach((tab) => {
    tab.addEventListener("click", () => {
      activeTab = tab.dataset.tab;
      document.querySelectorAll("#purchaseTabs .tab-item").forEach((t) => t.classList.toggle("active", t === tab));
      renderPurchases();
    });
  });
  document.getElementById("btnNewPurchase").addEventListener("click", openNew);
  document.getElementById("purchaseForm").addEventListener("submit", save);
  document.getElementById("btnAddPurchaseItem").addEventListener("click", () => addItemRow());
  document.getElementById("purchaseTransportCost").addEventListener("input", updateGrandTotalPreview);
  document.getElementById("purchaseOtherCharges").addEventListener("input", updateGrandTotalPreview);
}

function addItemRow(values = {}) {
  const id = "pit-" + ++itemRowSeq;
  const wrap = document.getElementById("purchaseItemsRows");
  const row = document.createElement("div");
  row.className = "purchase-item-row";
  row.id = id;
  row.innerHTML = `
    <input type="text" placeholder="Chassis number" class="pit-chassis" value="${escapeHtml(values.chassis_number || "")}" required>
    <input type="text" placeholder="Model" class="pit-model" value="${escapeHtml(values.model || "")}" required>
    <input type="text" placeholder="Variant" class="pit-variant" value="${escapeHtml(values.variant || "")}">
    <input type="text" placeholder="Color" class="pit-color" value="${escapeHtml(values.color || "")}">
    <input type="number" placeholder="Qty" min="1" class="pit-qty" value="${values.quantity || 1}" required style="max-width:70px;">
    <input type="number" placeholder="Unit price" min="0" step="0.01" class="pit-price" value="${values.unit_price || ""}" required style="max-width:120px;">
    <button type="button" class="btn btn-red btn-sm btn-icon" onclick="document.getElementById('${id}').remove(); Purchases._updateTotal();"><span data-lucide="x"></span></button>
  `;
  wrap.appendChild(row);
  row.querySelectorAll(".pit-qty, .pit-price").forEach((inp) => inp.addEventListener("input", updateGrandTotalPreview));
  refreshIcons();
  updateGrandTotalPreview();
}

function readItemRows() {
  return [...document.querySelectorAll("#purchaseItemsRows .purchase-item-row")].map((row) => ({
    chassis_number: row.querySelector(".pit-chassis").value.trim(),
    model: row.querySelector(".pit-model").value.trim(),
    variant: row.querySelector(".pit-variant").value.trim(),
    color: row.querySelector(".pit-color").value.trim(),
    quantity: Number(row.querySelector(".pit-qty").value || 1),
    unit_price: Number(row.querySelector(".pit-price").value || 0),
  }));
}

function updateGrandTotalPreview() {
  const items = readItemRows();
  const itemsSum = items.reduce((s, it) => s + it.quantity * it.unit_price, 0);
  const transport = Number(document.getElementById("purchaseTransportCost").value || 0);
  const other = Number(document.getElementById("purchaseOtherCharges").value || 0);
  const el = document.getElementById("purchaseGrandTotalPreview");
  if (el) el.textContent = money(itemsSum + transport + other);
}

function openNew() {
  document.getElementById("purchaseForm").reset();
  document.getElementById("purchaseDate").value = todayISO();
  document.getElementById("purchaseItemsRows").innerHTML = "";
  if (document.getElementById("purchaseBranch")) document.getElementById("purchaseBranch").value = state.activeBranchId || (state.branches[0]?.id ?? "");
  addItemRow();
  openModal("modal-purchase");
}

async function save(e) {
  e.preventDefault();
  const btn = document.getElementById("purchaseSaveBtn");
  btn.disabled = true;
  try {
    const items = readItemRows();
    if (!items.length) throw new Error("Add at least one item");
    items.forEach((it, idx) => {
      required(it.chassis_number, `Item ${idx + 1}: chassis number`);
      required(it.model, `Item ${idx + 1}: model`);
      if (it.quantity <= 0) throw new Error(`Item ${idx + 1}: quantity must be greater than zero`);
      if (it.unit_price < 0) throw new Error(`Item ${idx + 1}: unit price can't be negative`);
    });

    const payload = {
      supplier_id: document.getElementById("purchaseSupplier").value || null,
      purchase_date: document.getElementById("purchaseDate").value || todayISO(),
      transport_cost: Number(document.getElementById("purchaseTransportCost").value || 0),
      other_charges: Number(document.getElementById("purchaseOtherCharges").value || 0),
      branch_id: document.getElementById("purchaseBranch")?.value || state.activeBranchId || null,
      created_by: access.profile?.auth_user_id || null,
    };

    const { data: purchase, error } = await sb.from("purchases").insert(payload).select().single();
    if (error) throw error;

    const { error: itemsError } = await sb.from("purchase_items").insert(
      items.map((it) => ({ ...it, purchase_id: purchase.id }))
    );
    if (itemsError) throw itemsError;

    toast("Purchase order created — pending approval");
    closeModal("modal-purchase");
    await loadPurchases();
  } catch (err) {
    toast(err.message, "err");
  } finally {
    btn.disabled = false;
  }
}

function view(id) {
  const p = (state.purchases || []).find((x) => x.id === id);
  if (!p) return;
  document.getElementById("purchaseViewTitle").textContent = p.purchase_number;
  document.getElementById("purchaseViewSubtitle").textContent =
    `${p.suppliers?.company_name || "No supplier"} · ${p.purchase_date} · ${p.approval_status}`;
  document.getElementById("purchaseViewItems").innerHTML = (p.purchase_items || []).map((it) => `
    <div class="permission-row">
      <div>
        <strong>${escapeHtml(it.model)}</strong>${it.variant ? " " + escapeHtml(it.variant) : ""} ${it.color ? "· " + escapeHtml(it.color) : ""}
        <div class="text-muted">Chassis ${escapeHtml(it.chassis_number)} · Qty ${it.quantity} × ${money(it.unit_price)}</div>
      </div>
      <strong>${money(it.quantity * it.unit_price)}</strong>
    </div>`).join("") || `<p class="text-muted">No items.</p>`;
  document.getElementById("purchaseViewGrandTotal").textContent = money(grandTotal(p));
  openModal("modal-purchase-view");
}

async function approve(id) {
  if (!isOwner() && !access.role) return toast("You don't have permission to approve purchases", "err");
  if (!confirm("Approve this purchase? Vehicles will be added to stock automatically.")) return;
  const { error } = await sb.from("purchases").update({ approval_status: "approved" }).eq("id", id);
  if (error) return toast(error.message, "err");
  toast("Purchase approved — vehicles added to stock");
  await loadPurchases();
}

async function reject(id) {
  if (!confirm("Reject this purchase order?")) return;
  const { error } = await sb.from("purchases").update({ approval_status: "rejected" }).eq("id", id);
  if (error) return toast(error.message, "err");
  toast("Purchase rejected");
  await loadPurchases();
}

window.Purchases = { view, approve, reject, _updateTotal: updateGrandTotalPreview };
