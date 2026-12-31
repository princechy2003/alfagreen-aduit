import {finance,nepalDay,printReceipt} from "./finance.js";
// ═══════════════════════════════════════════════════════════════════
//  PAYMENTS — Phase 2, Module 6
//  Every sale automatically gets a payments header row (DB trigger).
//  This module lets the admin record individual payment transactions
//  against it; the header's paid/remaining/status roll up automatically.
// ═══════════════════════════════════════════════════════════════════
import { sb } from "./supabaseClient.js";
import { state, setCache } from "./state.js";
import { toast, openModal, closeModal, money, escapeHtml, formatDate, loadingRow, emptyState, debounce, todayISO, refreshIcons } from "./utils.js";
import { access } from "./rbac.js";

const STATUS_BADGE = { paid: "badge-green", advance: "badge-amber", remaining: "badge-red", cancelled: "badge-gray" };
let activeTab = "all";
let request;
let currentPaymentId = null;

export async function loadPayments() {
  document.getElementById("paymentsTbody").innerHTML = loadingRow(6);
  const { data, error } = await sb
    .from("payments")
    .select("*, sales(invoice_number, sale_date, branch_id, customers(full_name, phone), vehicles(model, chassis_number))")
    .order("created_at", { ascending: false });
  if (error) { toast(error.message, "err"); return; }
  setCache("payments", data);
  renderPayments();
}

function filteredPayments() {
  const q = (document.getElementById("paymentSearch")?.value || "").toLowerCase();
  return (state.payments || []).filter((p) => {
    if (activeTab !== "all" && p.status !== activeTab) return false;
    const s = p.sales;
    return (s?.invoice_number || "").toLowerCase().includes(q) || (s?.customers?.full_name || "").toLowerCase().includes(q);
  });
}

export function renderPayments() {
  const rows = filteredPayments();
  const tbody = document.getElementById("paymentsTbody");
  const cards = document.getElementById("paymentsCards");
  if (!tbody) return;

  tbody.innerHTML = rows.length ? rows.map((p) => `
    <tr>
      <td><strong>${escapeHtml(p.sales?.invoice_number || "—")}</strong></td>
      <td>${escapeHtml(p.sales?.customers?.full_name || "—")}</td>
      <td>${money(p.total_amount)}</td>
      <td>${money(p.paid_amount)}</td>
      <td>${money(p.remaining_amount)}</td>
      <td><span class="badge ${STATUS_BADGE[p.status] || "badge-gray"}">${p.status}</span></td>
      <td><button class="btn btn-outline btn-sm" onclick="Payments.open('${p.id}')">Record payment</button></td>
    </tr>`).join("") : emptyState("No payments to show.", 7);

  cards.innerHTML = rows.length ? rows.map((p) => `
    <div class="record-card">
      <div class="record-card-head">
        <div><div class="record-card-title">${escapeHtml(p.sales?.invoice_number || "—")}</div><div class="record-card-subtitle">${escapeHtml(p.sales?.customers?.full_name || "—")}</div></div>
        <span class="badge ${STATUS_BADGE[p.status] || "badge-gray"}">${p.status}</span>
      </div>
      <div class="record-meta">
        <div class="record-meta-item"><span>Paid</span><strong>${money(p.paid_amount)}</strong></div>
        <div class="record-meta-item"><span>Remaining</span><strong>${money(p.remaining_amount)}</strong></div>
      </div>
      <div class="card-actions"><button class="btn btn-outline btn-sm" onclick="Payments.open('${p.id}')">Record payment</button></div>
    </div>`).join("") : emptyState("No payments to show.");

  refreshIcons();
}

export function initPayments() {
  document.getElementById("paymentSearch").addEventListener("input", debounce(renderPayments, 200));
  document.querySelectorAll("#paymentTabs .tab-item").forEach((tab) => {
    tab.addEventListener("click", () => {
      activeTab = tab.dataset.tab;
      document.querySelectorAll("#paymentTabs .tab-item").forEach((t) => t.classList.toggle("active", t === tab));
      renderPayments();
    });
  });
  document.getElementById("paymentEntryForm").addEventListener("submit", recordPayment);
}

async function openPaymentModal(paymentId) {
  currentPaymentId = paymentId;
  const p = (state.payments || []).find((x) => x.id === paymentId);
  if (!p) return;

  document.getElementById("paymentModalSubtitle").textContent =
    `${p.sales?.invoice_number || ""} · ${p.sales?.customers?.full_name || ""} · Remaining ${money(p.remaining_amount)}`;
  document.getElementById("paymentEntryAmount").value = "";
  document.getElementById("paymentEntryAmount").max = p.remaining_amount;
  request=crypto.randomUUID();
  document.getElementById("paymentRef").value="";
  document.getElementById("paymentEntryDate").value = nepalDay();
  document.getElementById("paymentEntryType").value = "cash";
  document.getElementById("paymentEntryNotes").value = "";

  const { data: history } = await sb.from("payment_history").select("*").eq("payment_id", paymentId).order("payment_date", { ascending: false });
  const historyEl = document.getElementById("paymentHistoryList");
  historyEl.innerHTML = (history || []).length ? history.map((h) => `
    <div class="permission-row">
      <div><strong>${money(h.amount)}</strong><div class="text-muted">${formatDate(h.payment_date)} · ${h.payment_type}${h.notes ? " · " + escapeHtml(h.notes) : ""}</div></div>
    </div>`).join("") : `<p class="text-muted" style="padding:8px 0;">No payments recorded yet.</p>`;

  openModal("modal-payment");
}

async function recordPayment(e) {
  e.preventDefault();
  const btn = document.getElementById("paymentEntrySaveBtn");
  btn.disabled = true;
  try {
    const amount = Number(document.getElementById("paymentEntryAmount").value || 0);
    if (amount <= 0) throw new Error("Enter an amount greater than zero");

    const payload = {
      payment_id: currentPaymentId,
      amount,
      payment_type: document.getElementById("paymentEntryType").value,
      payment_date: document.getElementById("paymentEntryDate").value || todayISO(),
      notes: document.getElementById("paymentEntryNotes").value.trim(),
      created_by: access.profile?.auth_user_id || null,
      created_by_name: access.profile?.full_name || access.profile?.email || null,
    };
    const r=await finance({action:'collect',request,id:currentPaymentId,amount,method:payload.payment_type,day:payload.payment_date,reference:document.getElementById('paymentRef').value,notes:payload.notes});
    closeModal("modal-payment");
    const dialog=document.createElement('dialog');
    dialog.innerHTML='<h2>Alfa Green · Receipt AG-'+r.number+'</h2><p>Invoice '+escapeHtml(r.invoice)+' · '+r.day+'</p><h3>NPR '+r.amount+' · '+escapeHtml(r.method)+'</h3><p>Collected by '+escapeHtml(r.collector)+'</p><button>Print receipt</button> <form method="dialog"><button>Done</button></form>';
    document.body.append(dialog);
    dialog.querySelector('button').onclick=()=>printReceipt(dialog);
    dialog.onclose=()=>dialog.remove();
    dialog.showModal();
    await loadPayments();
  } catch (err) {
    toast(err.message, "err");
  } finally {
    btn.disabled = false;
  }
}

window.Payments = { open: openPaymentModal };
