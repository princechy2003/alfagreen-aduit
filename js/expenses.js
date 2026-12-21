// ═══════════════════════════════════════════════════════════════════
//  EXPENSES — Phase 2, Module 3
// ═══════════════════════════════════════════════════════════════════
import { sb } from "./supabaseClient.js";
import { state, setCache } from "./state.js";
import {
  toast, openModal, closeModal, money, escapeHtml, required,
  loadingRow, emptyState, downloadCSV, debounce, fillSelect, todayISO, refreshIcons, validateFileUpload,
} from "./utils.js";
import { access } from "./rbac.js";

let categories = [];

export async function loadExpenseCategories() {
  const { data, error } = await sb.from("expense_categories").select("*").order("sort_order");
  if (error) { toast(error.message, "err"); return; }
  categories = data || [];
  fillSelect("expenseCategory", categories, "Select category", "name");
}

function categoryName(id) {
  return categories.find((c) => c.id === id)?.name || "—";
}

export async function loadExpenses() {
  document.getElementById("expensesTbody").innerHTML = loadingRow(5);
  const { data, error } = await sb.from("expenses").select("*").is("deleted_at", null).order("expense_date", { ascending: false });
  if (error) { toast(error.message, "err"); return; }
  setCache("expenses", data);
  renderExpenses();
  renderExpenseKpis();
}

function isToday(dateStr) { return dateStr === todayISO(); }
function isThisMonth(dateStr) {
  if (!dateStr) return false;
  const d = new Date(dateStr), now = new Date();
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
}

function renderExpenseKpis() {
  const rows = state.expenses || [];
  const today = rows.filter((e) => isToday(e.expense_date)).reduce((s, e) => s + Number(e.amount || 0), 0);
  const month = rows.filter((e) => isThisMonth(e.expense_date)).reduce((s, e) => s + Number(e.amount || 0), 0);
  const el1 = document.getElementById("expenseTodayTotal");
  const el2 = document.getElementById("expenseMonthTotal");
  if (el1) el1.textContent = money(today);
  if (el2) el2.textContent = money(month);
}

function filteredExpenses() {
  const q = (document.getElementById("expenseSearch")?.value || "").toLowerCase();
  const catFilter = document.getElementById("expenseCategoryFilter")?.value || "";
  return (state.expenses || []).filter((e) =>
    (!state.activeBranchId || e.branch_id === state.activeBranchId) &&
    (!catFilter || e.category_id === catFilter) &&
    ((e.description || "").toLowerCase().includes(q) || categoryName(e.category_id).toLowerCase().includes(q))
  );
}

export function renderExpenses() {
  const rows = filteredExpenses();
  const tbody = document.getElementById("expensesTbody");
  const cards = document.getElementById("expensesCards");
  if (!tbody) return;

  tbody.innerHTML = rows.length ? rows.map((e) => `
    <tr>
      <td>${new Date(e.expense_date).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</td>
      <td><span class="badge badge-gray">${escapeHtml(categoryName(e.category_id))}</span></td>
      <td>${escapeHtml(e.description || "—")}</td>
      <td>${money(e.amount)}</td>
      <td>
        <div class="button-row" style="flex-wrap:nowrap;">
          ${e.receipt_url ? `<a class="btn btn-outline btn-sm btn-icon" title="View receipt" href="${escapeHtml(e.receipt_url)}" target="_blank" rel="noopener"><span data-lucide="receipt"></span></a>` : ""}
          <button class="btn btn-red btn-sm btn-icon" title="Delete" onclick="Expenses.remove('${e.id}')"><span data-lucide="trash-2"></span></button>
        </div>
      </td>
    </tr>`).join("") : emptyState("No expenses match your search.", 5);

  cards.innerHTML = rows.map((e) => `
    <div class="record-card">
      <div class="record-card-head">
        <div><div class="record-card-title">${money(e.amount)}</div><div class="record-card-subtitle">${escapeHtml(categoryName(e.category_id))}</div></div>
        <span class="badge badge-gray">${new Date(e.expense_date).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>
      </div>
      <div class="record-copy">${escapeHtml(e.description || "")}</div>
      <div class="card-actions">
        ${e.receipt_url ? `<a class="btn btn-outline btn-sm" href="${escapeHtml(e.receipt_url)}" target="_blank" rel="noopener">Receipt</a>` : ""}
        <button class="btn btn-red btn-sm" onclick="Expenses.remove('${e.id}')">Delete</button>
      </div>
    </div>`).join("");

  refreshIcons();
}

let selectedReceiptFile = null;

export function initExpenses() {
  document.getElementById("expenseSearch").addEventListener("input", debounce(renderExpenses, 200));
  document.getElementById("expenseCategoryFilter").addEventListener("change", renderExpenses);
  document.getElementById("btnNewExpense").addEventListener("click", openNew);
  document.getElementById("btnExportExpenses").addEventListener("click", exportExpenses);
  document.getElementById("expenseForm").addEventListener("submit", save);
  document.getElementById("expenseReceiptInput").addEventListener("change", (e) => {
    const file = e.target.files[0] || null;
    if (file && !validateFileUpload(file)) { e.target.value = ""; return; }
    selectedReceiptFile = file;
  });
  fillSelect("expenseCategoryFilter", categories, "All categories", "name");
}

function openNew() {
  document.getElementById("expenseForm").reset();
  document.getElementById("expenseDate").value = todayISO();
  if (document.getElementById("expenseBranch")) document.getElementById("expenseBranch").value = state.activeBranchId || (state.branches[0]?.id ?? "");
  selectedReceiptFile = null;
  openModal("modal-expense");
}

async function uploadReceiptIfNeeded(expenseId) {
  if (!selectedReceiptFile) return null;
  const ext = selectedReceiptFile.name.split(".").pop();
  const path = `${expenseId}-${Date.now()}.${ext}`;
  const { error } = await sb.storage.from("receipts").upload(path, selectedReceiptFile, { upsert: true });
  if (error) { toast("Receipt upload failed: " + error.message, "err"); return null; }
  const { data } = sb.storage.from("receipts").getPublicUrl(path);
  return data.publicUrl;
}

async function save(e) {
  e.preventDefault();
  const btn = document.getElementById("expenseSaveBtn");
  btn.disabled = true;
  try {
    const category_id = required(document.getElementById("expenseCategory").value, "Category");
    const amount = Number(document.getElementById("expenseAmount").value || 0);
    if (amount <= 0) throw new Error("Amount must be greater than zero");

    const payload = {
      expense_date: document.getElementById("expenseDate").value || todayISO(),
      category_id,
      amount,
      description: document.getElementById("expenseDescription").value.trim(),
      branch_id: document.getElementById("expenseBranch")?.value || state.activeBranchId || null,
      created_by: access.profile?.auth_user_id || null,
      created_by_name: access.profile?.full_name || access.profile?.email || null,
    };

    const { data, error } = await sb.from("expenses").insert(payload).select().single();
    if (error) throw error;

    const receiptUrl = await uploadReceiptIfNeeded(data.id);
    if (receiptUrl) await sb.from("expenses").update({ receipt_url: receiptUrl }).eq("id", data.id);

    toast("Expense logged");
    closeModal("modal-expense");
    await loadExpenses();
  } catch (err) {
    toast(err.message, "err");
  } finally {
    btn.disabled = false;
  }
}

async function remove(id) {
  if (!confirm("Delete this expense record? This cannot be undone.")) return;
  const { error } = await sb.from("expenses").update({ deleted_at: new Date().toISOString() }).eq("id", id);
  if (error) return toast(error.message, "err");
  toast("Expense deleted");
  await loadExpenses();
}

function exportExpenses() {
  downloadCSV(
    "expenses.csv",
    ["Date", "Category", "Description", "Amount"],
    (state.expenses || []).map((e) => [e.expense_date, categoryName(e.category_id), e.description, e.amount])
  );
}

window.Expenses = { remove };
