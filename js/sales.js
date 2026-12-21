// ═══════════════════════════════════════════════════════════════════
//  SALES — create sales from available stock only. Invoice numbers
//  and vehicle status flips are handled server-side by DB triggers
//  (see sql/schema.sql) so this module just talks to Supabase and
//  reflects results — it never fabricates invoice numbers itself.
// ═══════════════════════════════════════════════════════════════════
import { sb } from "./supabaseClient.js";
import { state, setCache } from "./state.js";
import {
  toast, openModal, closeModal, money, escapeHtml, required, formatDate,
  loadingRow, emptyState, downloadCSV, debounce, fillSelect, todayISO, refreshIcons,
} from "./utils.js";
import { APP_CONFIG } from "./config.js";

let onChange = null;
export function onSalesChanged(fn) { onChange = fn; }

/** Populates #saleVehicle labeled by CHASSIS NUMBER (not model) — the model is shown separately once one is picked. */
function fillVehicleOptionsByChassis(rows, emptyLabel) {
  const el = document.getElementById("saleVehicle");
  const current = el.value;
  el.innerHTML = `<option value="">${emptyLabel}</option>` +
    rows.map((v) => `<option value="${v.id}">${escapeHtml(v.chassis_number)}</option>`).join("");
  if (current) el.value = current;
}

/** Updates the read-only Model field to match whichever chassis number is currently selected. */
function updateSelectedVehicleModel() {
  const v = state.vehicles.find((x) => x.id === document.getElementById("saleVehicle").value);
  const display = document.getElementById("saleVehicleModelDisplay");
  display.value = v ? [v.model, v.variant, v.color].filter(Boolean).join(" · ") : "";
  return v;
}
let prefillInquiry = null;

const PAYMENT_LABEL = {
  cash: "Cash", bank_transfer: "Bank Transfer", emi: "EMI", cheque: "Cheque", other: "Other",
};

export async function loadSales() {
  document.getElementById("salesTbody").innerHTML = loadingRow(6);
  const { data, error } = await sb
    .from("sales")
    .select("*, vehicles(model, chassis_number), customers(full_name, phone)")
    .order("created_at", { ascending: false });
  if (error) { toast(error.message, "err"); return; }
  setCache("sales", data);
  renderSales();
  if (typeof onChange === "function") onChange();
}

function filteredSales() {
  const q = (document.getElementById("saleSearch")?.value || "").toLowerCase();
  return state.sales.filter((s) =>
    (!state.activeBranchId || s.branch_id === state.activeBranchId) &&
    (s.invoice_number.toLowerCase().includes(q) ||
    (s.customers?.full_name || "").toLowerCase().includes(q) ||
    (s.vehicles?.chassis_number || "").toLowerCase().includes(q))
  );
}

export function renderSales() {
  const rows = filteredSales();
  const tbody = document.getElementById("salesTbody");
  const cards = document.getElementById("salesCards");
  if (!tbody) return;

  tbody.innerHTML = rows.length ? rows.map((s) => `
    <tr>
      <td><strong>${s.invoice_number}</strong></td>
      <td>${escapeHtml(s.customers?.full_name || "—")}</td>
      <td>${escapeHtml(s.vehicles?.model || "—")}<div class="text-muted">${escapeHtml(s.vehicles?.chassis_number || "")}</div></td>
      <td>${money(s.sale_price)}</td>
      <td><span class="badge badge-blue">${PAYMENT_LABEL[s.payment_method] || s.payment_method}</span></td>
      <td>${formatDate(s.sale_date)}</td>
      <td>
        <div class="button-row">
          <button class="btn btn-outline btn-sm" onclick="Sales.print('${s.id}')">Invoice</button>
          <button class="btn btn-red btn-sm" onclick="Sales.remove('${s.id}')">Void</button>
        </div>
      </td>
    </tr>`).join("") : emptyState("No sales recorded yet.", 7);

  cards.innerHTML = rows.map((s) => `
    <div class="record-card">
      <div class="record-card-head">
        <div><div class="record-card-title">${s.invoice_number}</div>
          <div class="record-card-subtitle">${escapeHtml(s.customers?.full_name || "—")}</div></div>
        <span class="badge badge-blue">${PAYMENT_LABEL[s.payment_method] || s.payment_method}</span>
      </div>
      <div class="record-copy">${escapeHtml(s.vehicles?.model || "")} · ${escapeHtml(s.vehicles?.chassis_number || "")}</div>
      <div class="record-meta">
        <div class="record-meta-item"><span>Total</span><strong>${money(s.sale_price)}</strong></div>
        <div class="record-meta-item"><span>Date</span><strong>${formatDate(s.sale_date)}</strong></div>
      </div>
      <div class="card-actions">
        <button class="btn btn-outline btn-sm" onclick="Sales.print('${s.id}')">Invoice</button>
        <button class="btn btn-red btn-sm" onclick="Sales.remove('${s.id}')">Void</button>
      </div>
    </div>`).join("");

  refreshIcons();
}

export function initSales() {
  document.getElementById("saleSearch").addEventListener("input", debounce(renderSales, 200));
  document.getElementById("btnNewSale").addEventListener("click", () => openNew());
  document.getElementById("btnExportSales").addEventListener("click", exportSales);
  document.getElementById("saleForm").addEventListener("submit", save);
  document.getElementById("saleVehicle").addEventListener("change", () => {
    const v = updateSelectedVehicleModel();
    document.getElementById("salePrice").value = v ? v.selling_price : 0;
  });

  // Live-filter the chassis-number dropdown as the admin types.
  document.getElementById("saleVehicleSearch").addEventListener("input", debounce((e) => {
    const q = e.target.value.trim().toLowerCase();
    const available = state.vehicles.filter((v) => v.status === "available");
    const matches = q ? available.filter((v) => v.chassis_number.toLowerCase().includes(q)) : available;
    fillVehicleOptionsByChassis(matches, matches.length ? "Select chassis number" : "No matching vehicle in stock");
    if (matches.length === 1) {
      document.getElementById("saleVehicle").value = matches[0].id;
      document.getElementById("saleVehicle").dispatchEvent(new Event("change"));
    } else {
      updateSelectedVehicleModel();
    }
  }, 200));

  // New customer / existing customer toggle (same pattern as the Inquiry modal).
  document.getElementById("saleCustomerMode").addEventListener("change", (e) => {
    const isExisting = e.target.value === "existing";
    document.getElementById("saleExistingCustomerWrap").style.display = isExisting ? "block" : "none";
    document.getElementById("saleNewCustomerWrap").style.display = isExisting ? "none" : "block";
  });
}

/** Called by inquiries.js when "Convert to sale" is clicked. */
export function openNewFromInquiry(inquiry) {
  prefillInquiry = inquiry;
  openNew();
}

function openNew() {
  document.getElementById("saleForm").reset();
  const availableVehicles = state.vehicles.filter((v) => v.status === "available");
  if (!availableVehicles.length) {
    toast("No vehicles are currently available to sell.", "err");
    return;
  }
  document.getElementById("saleVehicleSearch").value = "";
  fillVehicleOptionsByChassis(availableVehicles, "Select chassis number");
  document.getElementById("saleVehicleModelDisplay").value = "";

  document.getElementById("saleCustomerMode").value = "new";
  document.getElementById("saleExistingCustomerWrap").style.display = "none";
  document.getElementById("saleNewCustomerWrap").style.display = "block";
  document.getElementById("saleCustomerName").value = "";
  document.getElementById("saleCustomerPhone").value = "";
  document.getElementById("saleCustomerEmail").value = "";
  fillSelect("saleExistingCustomer", state.customers, "Select customer", "full_name");

  document.getElementById("saleDate").value = todayISO();
  document.getElementById("salePaymentMethod").value = "cash";
  document.getElementById("saleInquiryId").value = "";

  if (prefillInquiry) {
    if (prefillInquiry.customer_id) {
      document.getElementById("saleCustomerMode").value = "existing";
      document.getElementById("saleExistingCustomerWrap").style.display = "block";
      document.getElementById("saleNewCustomerWrap").style.display = "none";
      document.getElementById("saleExistingCustomer").value = prefillInquiry.customer_id;
    }
    if (prefillInquiry.interested_vehicle_id) {
      document.getElementById("saleVehicle").value = prefillInquiry.interested_vehicle_id;
      document.getElementById("saleVehicle").dispatchEvent(new Event("change"));
    }
    if (prefillInquiry.handled_by) document.getElementById("saleSalesperson").value = prefillInquiry.handled_by;
    document.getElementById("saleInquiryId").value = prefillInquiry.id;
  }
  openModal("modal-sale");
}

async function resolveCustomerId() {
  const mode = document.getElementById("saleCustomerMode").value;
  if (mode === "existing") {
    const id = document.getElementById("saleExistingCustomer").value;
    if (!id) throw new Error("Select an existing customer");
    return id;
  }
  const full_name = required(document.getElementById("saleCustomerName").value, "Customer name");
  const phone = required(document.getElementById("saleCustomerPhone").value, "Customer phone");
  const email = document.getElementById("saleCustomerEmail").value.trim();

  const { data, error } = await sb.from("customers").insert({ full_name, phone, email }).select().single();
  if (error) throw error;
  state.customers.push(data);
  return data.id;
}

async function save(e) {
  e.preventDefault();
  const btn = document.getElementById("saleSaveBtn");
  btn.disabled = true;
  try {
    const vehicle_id = required(document.getElementById("saleVehicle").value, "Vehicle");
    const customer_id = await resolveCustomerId();
    const soldVehicle = state.vehicles.find((v) => v.id === vehicle_id);
    const payload = {
      vehicle_id,
      customer_id,
      inquiry_id: document.getElementById("saleInquiryId").value || null,
      sale_price: Number(document.getElementById("salePrice").value || 0),
      payment_method: document.getElementById("salePaymentMethod").value,
      salesperson: document.getElementById("saleSalesperson").value.trim(),
      sale_date: document.getElementById("saleDate").value || todayISO(),
      branch_id: soldVehicle?.branch_id || state.activeBranchId || null,
    };
    const { error } = await sb.from("sales").insert(payload);
    if (error) {
      if (error.message?.includes("not available for sale")) throw new Error("That vehicle was just sold or reserved by someone else — pick another unit.");
      throw error;
    }
    toast("Sale recorded and invoice generated");
    prefillInquiry = null;
    closeModal("modal-sale");
    await Promise.all([loadSales(), reloadVehiclesRef?.()]);
  } catch (err) {
    toast(err.message, "err");
  } finally {
    btn.disabled = false;
  }
}

// Injected from main.js to avoid a circular import with vehicles.js.
let reloadVehiclesRef = null;
export function setVehicleReloader(fn) { reloadVehiclesRef = fn; }

async function remove(id) {
  if (!confirm("Void this sale? The vehicle will return to Available stock and its RC record will be removed. This cannot be undone.")) return;
  const { error } = await sb.from("sales").delete().eq("id", id);
  if (error) return toast(error.message, "err");
  toast("Sale voided — vehicle returned to stock");
  await Promise.all([loadSales(), reloadVehiclesRef?.()]);
}

function exportSales() {
  downloadCSV(
    "sales.csv",
    ["Invoice", "Customer", "Vehicle", "Chassis", "Price", "Payment Method", "Salesperson", "Date"],
    state.sales.map((s) => [
      s.invoice_number, s.customers?.full_name, s.vehicles?.model, s.vehicles?.chassis_number,
      s.sale_price, s.payment_method, s.salesperson, s.sale_date,
    ])
  );
}

async function printInvoice(id) {
  const s = state.sales.find((x) => x.id === id);
  if (!s) return;
  document.getElementById("printableInvoice").innerHTML = `
    <div class="invoice-header">
      <div><h2>${APP_CONFIG.companyName}</h2><p>${APP_CONFIG.appName}</p></div>
      <div style="text-align:right;">
        <h3>Invoice ${s.invoice_number}</h3>
        <p>Date: ${formatDate(s.sale_date)}</p>
      </div>
    </div>
    <p><strong>Bill to:</strong> ${escapeHtml(s.customers?.full_name || "")} — ${escapeHtml(s.customers?.phone || "")}</p>
    <table class="invoice-table">
      <thead><tr><th>Model</th><th>Chassis No.</th><th>Payment Method</th><th>Amount</th></tr></thead>
      <tbody><tr>
        <td>${escapeHtml(s.vehicles?.model || "")}</td>
        <td>${escapeHtml(s.vehicles?.chassis_number || "")}</td>
        <td>${PAYMENT_LABEL[s.payment_method] || s.payment_method}</td>
        <td>${money(s.sale_price)}</td>
      </tr></tbody>
    </table>
    <div class="invoice-totals"><div><span>Total</span><strong>${money(s.sale_price)}</strong></div></div>
  `;
  window.print();
}

window.Sales = { remove, print: printInvoice };
