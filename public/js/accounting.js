// ═══════════════════════════════════════════════════════════════════
//  ACCOUNTING CORE — Phase 3, Module 5
//  Everything here reads from journal_entries/journal_entry_lines —
//  the actual double-entry ledger — never from separately-maintained
//  numbers. Sales, payments, expenses, approved purchases and
//  completed service jobs post themselves automatically (see the
//  triggers in schema_phase3_round4.sql); this module's own "New
//  journal entry" form is for everything else — owner capital,
//  inter-account transfers, corrections.
// ═══════════════════════════════════════════════════════════════════
import { sb } from "./supabaseClient.js";
import { state } from "./state.js";
import {
  toast, openModal, closeModal, money, escapeHtml, required,
  loadingRow, emptyState, todayISO, formatDate, refreshIcons, fillSelect,
} from "./utils.js";
import { isOwner, access } from "./rbac.js";

/** Branch a restricted (non-Owner/Admin) staff member is locked to, or
    null if they're unrestricted and can post entries for any branch. */
function myLockedBranchId() {
  return !isOwner() && access.role?.name !== "Admin" && access.profile?.branch_id
    ? access.profile.branch_id
    : null;
}

let accountingTab = "overview";
let journalLineRowSeq = 0;
let chartOfAccounts = [];

export async function loadAccounting() {
  const { data, error } = await sb.from("chart_of_accounts").select("*").eq("status", "active").order("code");
  if (error) { toast(error.message, "err"); return; }
  chartOfAccounts = data || [];
  renderAccounting();
}

export function initAccounting() {
  document.querySelectorAll("#accountingTabs .tab-item").forEach((tab) => {
    tab.addEventListener("click", () => {
      accountingTab = tab.dataset.tab;
      document.querySelectorAll("#accountingTabs .tab-item").forEach((t) => t.classList.toggle("active", t === tab));
      renderAccounting();
    });
  });
  document.getElementById("btnNewJournalEntry").addEventListener("click", openNewEntry);
  document.getElementById("journalEntryForm").addEventListener("submit", saveEntry);
  document.getElementById("btnAddJournalLine").addEventListener("click", () => addLineRow());
  document.getElementById("plStart").addEventListener("change", renderProfitAndLoss);
  document.getElementById("plEnd").addEventListener("change", renderProfitAndLoss);
  document.getElementById("bsAsOf").addEventListener("change", renderBalanceSheet);
  document.getElementById("btnCloseperiod").addEventListener("click", closePeriod);
}

export function renderAccounting() {
  document.querySelectorAll("#panel-accounting .accounting-view").forEach((v) => (v.style.display = "none"));
  const view = document.getElementById("acct-" + accountingTab);
  if (view) view.style.display = "block";

  if (accountingTab === "overview") renderOverview();
  if (accountingTab === "journal") renderJournal();
  if (accountingTab === "ledger") renderLedger();
  if (accountingTab === "cashbank") renderCashBank();
  if (accountingTab === "pl") renderProfitAndLoss();
  if (accountingTab === "bs") renderBalanceSheet();
  if (accountingTab === "closings") renderClosings();
  refreshIcons();
}

function branchFilter(query) {
  return state.activeBranchId ? query.eq("branch_id", state.activeBranchId) : query;
}

/* ── Overview — this month's income/expense/profit + cash & bank on hand ── */
async function renderOverview() {
  const el = document.getElementById("acctOverviewCards");
  if (!el) return;
  el.innerHTML = `<div class="loading-row"><span class="spinner"></span>Loading…</div>`;

  const start = todayISO().slice(0, 8) + "01";
  const end = todayISO();
  const { data: pl } = await sb.rpc("fn_profit_and_loss", { p_start: start, p_end: end, p_branch_id: state.activeBranchId || null });
  const income = (pl || []).filter((r) => r.account_type === "income").reduce((s, r) => s + Number(r.total), 0);
  const expense = (pl || []).filter((r) => r.account_type === "expense").reduce((s, r) => s + Number(r.total), 0);

  const { data: bs } = await sb.rpc("fn_balance_sheet", { p_as_of: end, p_branch_id: state.activeBranchId || null });
  const cash = (bs || []).find((r) => r.account_code === "1000")?.balance || 0;
  const bank = (bs || []).find((r) => r.account_code === "1010")?.balance || 0;

  el.innerHTML = `
    <div class="stats-grid" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr));">
      <div class="stat-card"><div class="stat-val">${money(income)}</div><div class="stat-lbl">Income this month</div></div>
      <div class="stat-card red"><div class="stat-val">${money(expense)}</div><div class="stat-lbl">Expense this month</div></div>
      <div class="stat-card teal"><div class="stat-val">${money(income - expense)}</div><div class="stat-lbl">Net profit this month</div></div>
      <div class="stat-card amber"><div class="stat-val">${money(cash + bank)}</div><div class="stat-lbl">Cash + Bank on hand</div></div>
    </div>
    <p class="text-muted" style="margin-top:12px;">Cash: ${money(cash)} · Bank: ${money(bank)}</p>`;
}

/* ── Journal — every entry, manual or auto-posted ─────────────────── */
async function renderJournal() {
  const tbody = document.getElementById("journalTbody");
  if (!tbody) return;
  tbody.innerHTML = loadingRow(5);

  let query = sb.from("journal_entries").select("*, journal_entry_lines(debit, credit)").order("entry_date", { ascending: false }).order("created_at", { ascending: false }).limit(100);
  query = branchFilter(query);
  const { data, error } = await query;
  if (error) { toast(error.message, "err"); return; }

  tbody.innerHTML = data.length ? data.map((e) => {
    const total = (e.journal_entry_lines || []).reduce((s, l) => s + Number(l.debit || 0), 0);
    return `
    <tr>
      <td>${formatDate(e.entry_date)}</td>
      <td><strong>${escapeHtml(e.entry_number)}</strong><div class="text-muted">${escapeHtml(e.description)}</div></td>
      <td><span class="badge badge-blue">${escapeHtml(e.source_type)}</span></td>
      <td>${money(total)}</td>
      <td><button class="btn btn-outline btn-sm" onclick="Accounting.viewEntry('${e.id}')">View</button></td>
    </tr>`;
  }).join("") : emptyState("No journal entries yet.", 5);
}

async function viewEntry(id) {
  const { data, error } = await sb.from("journal_entry_lines").select("*, chart_of_accounts(code, name)").eq("entry_id", id);
  if (error) return toast(error.message, "err");
  const rows = data.map((l) => `
    <div class="permission-row">
      <div>${escapeHtml(l.chart_of_accounts.code)} — ${escapeHtml(l.chart_of_accounts.name)}${l.description ? `<div class="text-muted">${escapeHtml(l.description)}</div>` : ""}</div>
      <strong>${l.debit > 0 ? "Dr " + money(l.debit) : "Cr " + money(l.credit)}</strong>
    </div>`).join("");
  alert("Journal entry lines:\n\n" + data.map((l) => `${l.chart_of_accounts.code} ${l.chart_of_accounts.name}: ${l.debit > 0 ? "Dr " : "Cr "}${money(l.debit || l.credit)}`).join("\n"));
}

/* ── New manual journal entry — dynamic debit/credit rows, must
   balance client-side before submit (the database enforces it
   regardless, but failing fast here saves a round trip). ─────────── */
function openNewEntry() {
  document.getElementById("journalEntryForm").reset();
  document.getElementById("journalEntryDate").value = todayISO();
  document.getElementById("journalLinesRows").innerHTML = "";
  addLineRow(); addLineRow();

  const branchSel = document.getElementById("journalEntryBranch");
  const lockedBranchId = myLockedBranchId();
  if (lockedBranchId) {
    // Restricted staff: force their own branch, no other choice — this is
    // what the RLS policy on journal_entries actually checks against.
    const mine = (state.branches || []).find((b) => b.id === lockedBranchId);
    branchSel.innerHTML = `<option value="${lockedBranchId}">${escapeHtml(mine?.name || "Your branch")}</option>`;
    branchSel.disabled = true;
  } else {
    branchSel.disabled = false;
    fillSelect("journalEntryBranch", state.branches || [], "Company-wide (no branch)");
    if (state.activeBranchId) branchSel.value = state.activeBranchId;
  }

  openModal("modal-journal-entry");
}

function addLineRow() {
  const id = "jel-" + ++journalLineRowSeq;
  const wrap = document.getElementById("journalLinesRows");
  const row = document.createElement("div");
  row.className = "journal-line-row";
  row.id = id;
  const options = chartOfAccounts.map((a) => `<option value="${a.id}">${escapeHtml(a.code)} — ${escapeHtml(a.name)}</option>`).join("");
  row.innerHTML = `
    <select class="jel-account">${options}</select>
    <input type="number" placeholder="Debit" min="0" step="0.01" class="jel-debit">
    <input type="number" placeholder="Credit" min="0" step="0.01" class="jel-credit">
    <button type="button" class="btn btn-red btn-sm btn-icon" onclick="document.getElementById('${id}').remove(); Accounting._updateBalance();"><span data-lucide="x"></span></button>
  `;
  wrap.appendChild(row);
  row.querySelectorAll(".jel-debit, .jel-credit").forEach((inp) => inp.addEventListener("input", updateBalancePreview));
  refreshIcons();
  updateBalancePreview();
}

function readLineRows() {
  return [...document.querySelectorAll("#journalLinesRows .journal-line-row")].map((row) => ({
    account_id: row.querySelector(".jel-account").value,
    debit: Number(row.querySelector(".jel-debit").value || 0),
    credit: Number(row.querySelector(".jel-credit").value || 0),
  }));
}

function updateBalancePreview() {
  const lines = readLineRows();
  const debit = lines.reduce((s, l) => s + l.debit, 0);
  const credit = lines.reduce((s, l) => s + l.credit, 0);
  const el = document.getElementById("journalBalancePreview");
  if (!el) return;
  el.textContent = `Debit ${money(debit)} · Credit ${money(credit)}${debit === credit && debit > 0 ? " · Balanced ✓" : debit !== credit ? " · Not balanced" : ""}`;
  el.className = debit === credit && debit > 0 ? "text-muted" : "text-muted";
  el.style.color = debit === credit && debit > 0 ? "var(--teal)" : "var(--red)";
}

async function saveEntry(e) {
  e.preventDefault();
  const btn = document.getElementById("journalEntrySaveBtn");
  btn.disabled = true;
  try {
    const lines = readLineRows().filter((l) => l.account_id && (l.debit > 0 || l.credit > 0));
    if (lines.length < 2) throw new Error("Add at least two lines");
    const debit = lines.reduce((s, l) => s + l.debit, 0);
    const credit = lines.reduce((s, l) => s + l.credit, 0);
    if (debit !== credit) throw new Error(`Debits (${money(debit)}) must equal credits (${money(credit)})`);
    lines.forEach((l, idx) => {
      if (l.debit > 0 && l.credit > 0) throw new Error(`Line ${idx + 1}: enter either a debit or a credit, not both`);
    });

    const payload = {
      entry_date: document.getElementById("journalEntryDate").value || todayISO(),
      description: required(document.getElementById("journalEntryDescription").value, "Description"),
      // Restricted staff can only ever post to their own branch — the RLS
      // policy on journal_entries rejects anything else (including null),
      // so don't trust the select's value for them even though it's
      // disabled; always use the branch their profile is actually scoped to.
      branch_id: myLockedBranchId() || document.getElementById("journalEntryBranch")?.value || state.activeBranchId || null,
    };
    const { data: entry, error } = await sb.from("journal_entries").insert(payload).select().single();
    if (error) throw error;

    const { error: linesError } = await sb.from("journal_entry_lines").insert(
      lines.map((l) => ({ ...l, entry_id: entry.id }))
    );
    if (linesError) throw linesError;

    toast(`Journal entry ${entry.entry_number} posted`);
    closeModal("modal-journal-entry");
    await renderAccounting();
  } catch (err) {
    toast(err.message, "err");
  } finally {
    btn.disabled = false;
  }
}

/* ── Ledger — pick an account, see its running balance ────────────── */
async function renderLedger() {
  const sel = document.getElementById("ledgerAccountSelect");
  if (sel && !sel.dataset.filled) {
    sel.innerHTML = chartOfAccounts.map((a) => `<option value="${a.code}">${escapeHtml(a.code)} — ${escapeHtml(a.name)}</option>`).join("");
    sel.dataset.filled = "1";
    sel.addEventListener("change", renderLedger);
  }
  const code = sel?.value || chartOfAccounts[0]?.code;
  if (!code) return;

  let query = sb.from("v_ledger").select("*").eq("account_code", code).order("entry_date", { ascending: false }).limit(200);
  query = branchFilter(query);
  const { data, error } = await query;
  const tbody = document.getElementById("ledgerTbody");
  if (error) { toast(error.message, "err"); return; }

  tbody.innerHTML = data.length ? data.map((l) => `
    <tr>
      <td>${formatDate(l.entry_date)}</td>
      <td>${escapeHtml(l.entry_number)}<div class="text-muted">${escapeHtml(l.entry_description)}</div></td>
      <td>${l.debit > 0 ? money(l.debit) : "—"}</td>
      <td>${l.credit > 0 ? money(l.credit) : "—"}</td>
      <td>${money(l.running_balance)}</td>
    </tr>`).join("") : emptyState("No activity on this account yet.", 5);
}

/* ── Cash Book / Bank Book ─────────────────────────────────────────── */
async function renderCashBank() {
  for (const [view, tbodyId] of [["v_cash_book", "cashBookTbody"], ["v_bank_book", "bankBookTbody"]]) {
    let query = sb.from(view).select("*").order("entry_date", { ascending: false }).limit(200);
    query = branchFilter(query);
    const { data, error } = await query;
    const tbody = document.getElementById(tbodyId);
    if (!tbody) continue;
    if (error) { toast(error.message, "err"); continue; }
    tbody.innerHTML = data.length ? data.map((l) => `
      <tr>
        <td>${formatDate(l.entry_date)}</td>
        <td>${escapeHtml(l.entry_description)}</td>
        <td>${l.debit > 0 ? money(l.debit) : "—"}</td>
        <td>${l.credit > 0 ? money(l.credit) : "—"}</td>
        <td>${money(l.running_balance)}</td>
      </tr>`).join("") : emptyState("No transactions yet.", 5);
  }
}

/* ── Profit & Loss ──────────────────────────────────────────────────── */
async function renderProfitAndLoss() {
  const start = document.getElementById("plStart");
  const end = document.getElementById("plEnd");
  if (!start.value) start.value = todayISO().slice(0, 8) + "01";
  if (!end.value) end.value = todayISO();

  const { data, error } = await sb.rpc("fn_profit_and_loss", { p_start: start.value, p_end: end.value, p_branch_id: state.activeBranchId || null });
  const el = document.getElementById("plBody");
  if (error) { toast(error.message, "err"); return; }

  const income = (data || []).filter((r) => r.account_type === "income");
  const expense = (data || []).filter((r) => r.account_type === "expense");
  const totalIncome = income.reduce((s, r) => s + Number(r.total), 0);
  const totalExpense = expense.reduce((s, r) => s + Number(r.total), 0);

  el.innerHTML = `
    <div class="card-title">Income</div>
    ${income.map((r) => `<div class="permission-row"><div>${escapeHtml(r.account_name)}</div><strong>${money(r.total)}</strong></div>`).join("") || `<p class="text-muted">No income this period.</p>`}
    <div class="permission-row"><div><strong>Total income</strong></div><strong>${money(totalIncome)}</strong></div>
    <div class="divider"></div>
    <div class="card-title">Expenses</div>
    ${expense.map((r) => `<div class="permission-row"><div>${escapeHtml(r.account_name)}</div><strong>${money(r.total)}</strong></div>`).join("") || `<p class="text-muted">No expenses this period.</p>`}
    <div class="permission-row"><div><strong>Total expenses</strong></div><strong>${money(totalExpense)}</strong></div>
    <div class="divider"></div>
    <div class="permission-row" style="font-size:1.05rem;"><div><strong>Net profit</strong></div><strong style="color:${totalIncome - totalExpense >= 0 ? "var(--teal)" : "var(--red)"};">${money(totalIncome - totalExpense)}</strong></div>`;
}

/* ── Balance Sheet ──────────────────────────────────────────────────── */
async function renderBalanceSheet() {
  const asOf = document.getElementById("bsAsOf");
  if (!asOf.value) asOf.value = todayISO();

  const { data, error } = await sb.rpc("fn_balance_sheet", { p_as_of: asOf.value, p_branch_id: state.activeBranchId || null });
  const el = document.getElementById("bsBody");
  if (error) { toast(error.message, "err"); return; }

  const assets = (data || []).filter((r) => r.account_type === "asset");
  const liabilities = (data || []).filter((r) => r.account_type === "liability");
  const equity = (data || []).filter((r) => r.account_type === "equity");
  const sum = (rows) => rows.reduce((s, r) => s + Number(r.balance), 0);

  const section = (title, rows) => `
    <div class="card-title">${title}</div>
    ${rows.map((r) => `<div class="permission-row"><div>${escapeHtml(r.account_name)}</div><strong>${money(r.balance)}</strong></div>`).join("") || `<p class="text-muted">Nothing recorded yet.</p>`}
    <div class="permission-row"><div><strong>Total ${title.toLowerCase()}</strong></div><strong>${money(sum(rows))}</strong></div>`;

  el.innerHTML = `
    ${section("Assets", assets)}
    <div class="divider"></div>
    ${section("Liabilities", liabilities)}
    <div class="divider"></div>
    ${section("Equity", equity)}
    <div class="divider"></div>
    <div class="permission-row" style="font-size:1.05rem;">
      <div><strong>Assets = Liabilities + Equity?</strong></div>
      <strong style="color:${Math.abs(sum(assets) - (sum(liabilities) + sum(equity))) < 0.01 ? "var(--teal)" : "var(--red)"};">
        ${money(sum(assets))} ${Math.abs(sum(assets) - (sum(liabilities) + sum(equity))) < 0.01 ? "= " : "≠ "}${money(sum(liabilities) + sum(equity))}
      </strong>
    </div>`;
}

/* ── Closings ───────────────────────────────────────────────────────── */
async function renderClosings() {
  let query = sb.from("accounting_closings").select("*").order("period_start", { ascending: false });
  query = branchFilter(query);
  const { data, error } = await query;
  const tbody = document.getElementById("closingsTbody");
  if (error) { toast(error.message, "err"); return; }
  tbody.innerHTML = data.length ? data.map((c) => `
    <tr>
      <td><span class="badge badge-blue">${c.period_type}</span> ${formatDate(c.period_start)}${c.period_type === "monthly" ? " – " + formatDate(c.period_end) : ""}</td>
      <td>${money(c.total_income)}</td>
      <td>${money(c.total_expense)}</td>
      <td>${money(c.net_profit)}</td>
      <td>${money(c.cash_balance)} / ${money(c.bank_balance)}</td>
    </tr>`).join("") : emptyState("No periods closed yet.", 5);
}

async function closePeriod() {
  if (!isOwner()) return toast("Only the Owner can close a period", "err");
  const type = document.getElementById("closePeriodType").value;
  const date = document.getElementById("closePeriodDate").value || todayISO();
  const start = type === "monthly" ? date.slice(0, 8) + "01" : date;
  const end = type === "monthly" ? new Date(new Date(start).getFullYear(), new Date(start).getMonth() + 1, 0).toISOString().slice(0, 10) : date;

  if (!confirm(`Close the books for ${start}${start !== end ? " through " + end : ""}? No new entries can be posted in this range afterward.`)) return;

  try {
    const { data: pl } = await sb.rpc("fn_profit_and_loss", { p_start: start, p_end: end, p_branch_id: state.activeBranchId || null });
    const income = (pl || []).filter((r) => r.account_type === "income").reduce((s, r) => s + Number(r.total), 0);
    const expense = (pl || []).filter((r) => r.account_type === "expense").reduce((s, r) => s + Number(r.total), 0);
    const { data: bs } = await sb.rpc("fn_balance_sheet", { p_as_of: end, p_branch_id: state.activeBranchId || null });
    const cash = (bs || []).find((r) => r.account_code === "1000")?.balance || 0;
    const bank = (bs || []).find((r) => r.account_code === "1010")?.balance || 0;

    const { error } = await sb.from("accounting_closings").insert({
      period_type: type, period_start: start, period_end: end,
      total_income: income, total_expense: expense, net_profit: income - expense,
      cash_balance: cash, bank_balance: bank,
      branch_id: state.activeBranchId || null,
    });
    if (error) throw error;
    toast("Period closed");
    await renderClosings();
  } catch (err) {
    toast(err.message, "err");
  }
}

window.Accounting = { viewEntry, _updateBalance: updateBalancePreview };
