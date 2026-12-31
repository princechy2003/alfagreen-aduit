// Central dispatch and destination receipt. The server validates custody.
import { sb } from "./supabaseClient.js";
import { state, setCache } from "./state.js";
import {
  toast, openModal, closeModal, escapeHtml, formatDateTime,
  loadingRow, emptyState, refreshIcons,
} from "./utils.js";
import { access, isOwner } from "./rbac.js";

const STATUS_BADGE = {
  pending: "badge-amber", approved: "badge-blue", in_transit: "badge-teal",
  received: "badge-green", rejected: "badge-red", cancelled: "badge-gray",
};
let activeTab = "open";

export async function loadTransfers() {
  const tbody = document.getElementById("transfersTbody");
  if (tbody) tbody.innerHTML = loadingRow(6);
  const { data, error } = await sb
    .from("inventory_transfers")
    .select("*, vehicles(model, chassis_number), from:branches!inventory_transfers_from_branch_id_fkey(name), to:branches!inventory_transfers_to_branch_id_fkey(name)")
    .order("created_at", { ascending: false });
  if (error) { toast(error.message, "err"); return; }
  setCache("transfers", data);
  renderTransfers();
}

function filteredTransfers() {
  return (state.transfers || []).filter((t) => {
    if (state.activeBranchId && ![t.from_branch_id,t.to_branch_id].includes(state.activeBranchId)) return false;
    if (activeTab === "open") return ["pending", "approved", "in_transit"].includes(t.status);
    if (activeTab === "all") return true;
    return t.status === activeTab;
  });
}

export function renderTransfers() {
  const rows = filteredTransfers();
  const tbody = document.getElementById("transfersTbody");
  const cards = document.getElementById("transfersCards");
  if (!tbody) return;

  const actionsFor = (t) => {
    if (t.status === "in_transit" && t.from_branch_id === "central_warehouse" &&
        access.role?.id === "branch_mgr" && access.profile?.branch_id === t.to_branch_id) {
      return `<button class="btn btn-teal btn-sm" data-receive="${escapeHtml(t.id)}">Confirm received</button>`;
    }
    return "";
  };

  tbody.innerHTML = rows.length ? rows.map((t) => `
    <tr>
      <td><strong>${escapeHtml(t.vehicles?.model || "")}</strong><div class="text-muted">${escapeHtml(t.vehicles?.chassis_number || "")}</div></td>
      <td>${escapeHtml(t.from?.name || "—")} → ${escapeHtml(t.to?.name || "—")}</td>
      <td>${formatDateTime(t.created_at)}</td>
      <td><span class="badge ${STATUS_BADGE[t.status] || "badge-gray"}">${t.status.replace("_", " ")}</span></td>
      <td><div class="button-row" style="flex-wrap:nowrap;">${actionsFor(t)}
        <button class="btn btn-outline btn-sm btn-icon" title="Vehicle history" onclick="Transfers.viewHistory('${t.vehicle_id}')"><span data-lucide="history"></span></button>
      </div></td>
    </tr>`).join("") : emptyState("No transfers here.", 5);

  cards.innerHTML = rows.length ? rows.map((t) => `
    <div class="record-card">
      <div class="record-card-head">
        <div><div class="record-card-title">${escapeHtml(t.vehicles?.model || "")}</div><div class="record-card-subtitle">${escapeHtml(t.from?.name || "")} → ${escapeHtml(t.to?.name || "")}</div></div>
        <span class="badge ${STATUS_BADGE[t.status] || "badge-gray"}">${t.status.replace("_", " ")}</span>
      </div>
      <div class="record-copy">${escapeHtml(t.vehicles?.chassis_number || "")} · ${formatDateTime(t.created_at)}</div>
      <div class="card-actions">${actionsFor(t)}
        <button class="btn btn-outline btn-sm" onclick="Transfers.viewHistory('${t.vehicle_id}')">History</button>
      </div>
    </div>`).join("") : emptyState("No transfers here.");

  for (const button of document.querySelectorAll("[data-receive]")) {
    button.onclick = () => receive(button.dataset.receive);
  }
  refreshIcons();
}

export function initTransfers() {
  document.querySelectorAll("#transferTabs .tab-item").forEach((tab) => {
    tab.addEventListener("click", () => {
      activeTab = tab.dataset.tab;
      document.querySelectorAll("#transferTabs .tab-item").forEach((t) => t.classList.toggle("active", t === tab));
      renderTransfers();
    });
  });
  document.getElementById("btnConfirmTransferRequest").addEventListener("click", submitRequest);
}

/** Opened from the Vehicles panel's "Transfer" button. */
function requestFor(vehicleId) {
  const v = state.vehicles.find((x) => x.id === vehicleId);
  if (!v) return;
  if (v.status !== "available") return toast("Only available vehicles can be transferred", "err");
  if (!isOwner() || v.branch_id !== "central_warehouse") return toast("Dispatch from central stock only", "err");
  if (!v.branch_id) return toast("This vehicle has no branch set — edit it first", "err");

  document.getElementById("transferVehicleId").value = v.id;
  document.getElementById("transferVehicleLabel").textContent = `${v.model} · ${v.chassis_number}`;
  document.getElementById("transferFromBranch").value = v.branch_name || "";
  document.getElementById("transferNotes").value = "";
  // exclude the vehicle's current branch from the destination list
  const toSelect = document.getElementById("transferToBranch");
  [...toSelect.options].forEach((opt) => { opt.hidden = opt.value === v.branch_id; });
  toSelect.value = "";
  openModal("modal-transfer-request");
}

async function submitRequest() {
  const vehicleId = document.getElementById("transferVehicleId").value;
  const v = state.vehicles.find((x) => x.id === vehicleId);
  const toBranchId = document.getElementById("transferToBranch").value;
  if (!toBranchId) return toast("Choose a destination branch", "err");

  const btn = document.getElementById("btnConfirmTransferRequest");
  btn.disabled = true;
  try {
    const { error } = await sb.functions.invoke("stock-move", { body: {
      action: "dispatch", id: vehicleId, destination: toBranchId,
      notes: document.getElementById("transferNotes").value.trim()
    }});
    if (error) throw error;
    toast("Dispatched — vehicle locked until it's received");
    closeModal("modal-transfer-request");
    await Promise.all([loadTransfers(), reloadVehicles?.()]);
  } catch (err) {
    toast(err.message, "err");
  } finally {
    btn.disabled = false;
  }
}

async function receive(id) {
  if (!confirm("Confirm this vehicle has arrived? It will be marked available at the destination branch.")) return;
  const { error } = await sb.functions.invoke("stock-move", { body: { action: "receive", id } });
  if (error) return toast(error.message, "err");
  toast("Transfer complete — vehicle is now available at its new branch");
  await Promise.all([loadTransfers(), reloadVehicles?.()]);
}

/** Vehicle Movement Timeline — every transfer a given vehicle has had. */
async function viewHistory(vehicleId) {
  const v = state.vehicles.find((x) => x.id === vehicleId);
  const { data, error } = await sb.from("v_vehicle_movement").select("*").eq("vehicle_id", vehicleId);
  if (error) return toast(error.message, "err");

  document.getElementById("vehicleHistoryTitle").textContent = v ? `${v.model} · ${v.chassis_number}` : "Vehicle history";
  document.getElementById("vehicleHistoryList").innerHTML = data.length ? data.map((m) => `
    <div class="permission-row">
      <div>
        <strong>${escapeHtml(m.from_branch)} → ${escapeHtml(m.to_branch)}</strong>
        <div class="text-muted">${formatDateTime(m.created_at)}${m.notes ? " · " + escapeHtml(m.notes) : ""}</div>
      </div>
      <span class="badge ${STATUS_BADGE[m.status] || "badge-gray"}">${m.status.replace("_", " ")}</span>
    </div>`).join("") : `<p class="text-muted" style="padding:8px 0;">This vehicle hasn't been transferred yet.</p>`;
  openModal("modal-vehicle-history");
}

let reloadVehicles = null;
export function setVehiclesReloader(fn) { reloadVehicles = fn; }

window.Transfers = { requestFor, receive, viewHistory };
