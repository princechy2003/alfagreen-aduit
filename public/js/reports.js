// ═══════════════════════════════════════════════════════════════════
//  REPORTS — Daily sales, Monthly sales, Stock summary, Inquiry summary
//  Computed client-side from the in-memory cache (state.js) so the
//  screen renders instantly; the equivalent SQL views (v_daily_sales,
//  v_monthly_sales, v_stock_summary, v_inquiry_summary) exist in
//  sql/schema.sql for direct DB/BI-tool reporting too.
// ═══════════════════════════════════════════════════════════════════
import { state } from "./state.js";
import { money, formatDate, escapeHtml, emptyState, downloadCSV, toast, refreshIcons } from "./utils.js";
import { isOwner } from "./rbac.js";

let reportsTab = "daily";
let reportChart = null;
let topModelsChart = null;
let profitChart = null;
let paymentStatusChart = null;
let customerSourceChart = null;

/** Same convention as dashboard.js — narrows to the active branch when
    one is selected via the topbar switcher, shows everything otherwise. */
function bySelectedBranch(rows) {
  return state.activeBranchId ? (rows || []).filter((r) => r.branch_id === state.activeBranchId) : (rows || []);
}

export function initReports() {
  document.querySelectorAll("#reportTabs .tab-item").forEach((tab) => {
    tab.addEventListener("click", () => {
      reportsTab = tab.dataset.tab;
      document.querySelectorAll("#reportTabs .tab-item").forEach((t) => t.classList.toggle("active", t === tab));
      renderReports();
    });
  });
  document.getElementById("btnExportBranchCsv")?.addEventListener("click", exportBranchComparisonCsv);
  document.getElementById("btnExportBranchExcel")?.addEventListener("click", exportBranchComparisonExcel);
  document.getElementById("btnPrintReport")?.addEventListener("click", printCurrentReport);
}

/* CSV — the existing utility, same as every other export in this app. */
function exportBranchComparisonCsv() {
  downloadCSV(
    "branch-comparison.csv",
    ["Branch", "Units sold", "Revenue", "Available stock", "Expenses", "Service jobs"],
    lastBranchComparisonRows.map((r) => [r.name, r.unitsSold, r.revenue, r.availableStock, r.expenses, r.serviceJobs])
  );
}

/* Excel — loaded from CDN only when actually needed, not on every
   page load, since most sessions never touch this button. */
let sheetJsLoading = null;
function ensureSheetJs() {
  if (window.XLSX) return Promise.resolve();
  if (sheetJsLoading) return sheetJsLoading;
  sheetJsLoading = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js";
    script.onload = resolve;
    script.onerror = () => reject(new Error("Couldn't load the Excel export library — check your connection."));
    document.head.appendChild(script);
  });
  return sheetJsLoading;
}

async function exportBranchComparisonExcel() {
  if (!lastBranchComparisonRows.length) return toast("Nothing to export yet", "err");
  try {
    await ensureSheetJs();
    const ws = window.XLSX.utils.json_to_sheet(lastBranchComparisonRows.map((r) => ({
      Branch: r.name, "Units sold": r.unitsSold, Revenue: r.revenue,
      "Available stock": r.availableStock, Expenses: r.expenses, "Service jobs": r.serviceJobs,
    })));
    const wb = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(wb, ws, "Branch Comparison");
    window.XLSX.writeFile(wb, "branch-comparison.xlsx");
    toast("Export ready: branch-comparison.xlsx");
  } catch (err) {
    toast(err.message, "err");
  }
}

/* PDF — the browser's own print dialog, same pattern already used for
   Sales and Service invoices. Every browser can "Save as PDF" from
   here; no extra library needed for tabular report content. */
function printCurrentReport() {
  const view = document.getElementById("report-" + reportsTab);
  if (!view) return;
  const printable = document.getElementById("printableInvoice");
  printable.innerHTML = `<div class="invoice-header"><h2>Alfa Green — ${escapeHtml(reportsTab)} report</h2><p>${formatDate(new Date())}</p></div>${view.innerHTML}`;
  window.print();
}

export function renderReports() {
  document.querySelectorAll("#panel-reports .report-view").forEach((v) => (v.style.display = "none"));
  const view = document.getElementById("report-" + reportsTab);
  if (view) view.style.display = "block";

  if (reportsTab === "daily") renderDaily();
  if (reportsTab === "monthly") renderMonthly();
  if (reportsTab === "stock") renderStockSummary();
  if (reportsTab === "inquiry") renderInquirySummary();
  if (reportsTab === "analytics") renderAnalytics();
  if (reportsTab === "employee") renderEmployeePerformance();
  if (reportsTab === "service") renderServiceReport();
  if (reportsTab === "branches") renderBranchComparison();
  refreshIcons();
}

/* ── Employee Performance — Phase 3, Module 10 ─────────────────────
   Units sold per salesperson (name text field, matching Sales'
   existing convention) and jobs completed per technician (same). */
function renderEmployeePerformance() {
  const sales = bySelectedBranch(state.sales);
  const jobs = bySelectedBranch(state.serviceJobs);

  const salesBySalesperson = groupBy(sales, (s) => s.salesperson || "Unassigned");
  const salesRows = [...salesBySalesperson.entries()]
    .map(([name, items]) => [name, items.length, items.reduce((s, x) => s + Number(x.sale_price || 0), 0)])
    .sort((a, b) => b[1] - a[1]);

  const jobsByTechnician = groupBy(jobs.filter((j) => j.status === "completed"), (j) => j.technician || "Unassigned");
  const jobRows = [...jobsByTechnician.entries()]
    .map(([name, items]) => [name, items.length, items.reduce((s, x) => s + Number(x.total_cost || 0), 0)])
    .sort((a, b) => b[1] - a[1]);

  document.getElementById("employeeSalesTbody").innerHTML = salesRows.length
    ? salesRows.map(([name, count, total]) => `<tr><td>${escapeHtml(name)}</td><td>${count}</td><td>${money(total)}</td></tr>`).join("")
    : emptyState("No sales recorded yet.", 3);

  document.getElementById("employeeServiceTbody").innerHTML = jobRows.length
    ? jobRows.map(([name, count, total]) => `<tr><td>${escapeHtml(name)}</td><td>${count}</td><td>${money(total)}</td></tr>`).join("")
    : emptyState("No completed jobs yet.", 3);
}

/* ── Service report — job status breakdown, warranty coverage, parts usage ── */
function renderServiceReport() {
  const jobs = bySelectedBranch(state.serviceJobs);
  const statuses = ["open", "in_progress", "waiting_parts", "completed", "cancelled"];
  const statusCounts = statuses.map((s) => [s, jobs.filter((j) => j.status === s).length]);

  document.getElementById("serviceStatusTbody").innerHTML = statusCounts.map(([s, c]) => `<tr><td>${escapeHtml(s.replace("_", " "))}</td><td>${c}</td></tr>`).join("");

  const completed = jobs.filter((j) => j.status === "completed");
  const warrantyCount = completed.filter((j) => j.warranty_covered).length;
  const totalRevenue = completed.reduce((s, j) => s + Number(j.total_cost || 0), 0);
  const totalLabor = completed.reduce((s, j) => s + Number(j.labor_cost || 0), 0);
  const totalParts = completed.reduce((s, j) => s + Number(j.parts_cost || 0), 0);

  document.getElementById("serviceSummaryCards").innerHTML = `
    <div class="stats-grid" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr));">
      <div class="stat-card"><div class="stat-val">${completed.length}</div><div class="stat-lbl">Jobs completed</div></div>
      <div class="stat-card teal"><div class="stat-val">${money(totalRevenue)}</div><div class="stat-lbl">Total revenue</div></div>
      <div class="stat-card"><div class="stat-val">${money(totalLabor)} / ${money(totalParts)}</div><div class="stat-lbl">Labor / Parts split</div></div>
      <div class="stat-card amber"><div class="stat-val">${warrantyCount}</div><div class="stat-lbl">Under warranty</div></div>
    </div>`;
}

/* ── Branch Comparison — side-by-side, ignores the active branch
   filter on purpose since comparing branches against each other is
   the entire point of this view. ─────────────────────────────────── */
function renderBranchComparison() {
  const branches = (state.branches || []).filter((b) => b.status === "active");
  const rows = branches.map((b) => {
    const sales = state.sales.filter((s) => s.branch_id === b.id);
    const vehicles = state.vehicles.filter((v) => v.branch_id === b.id);
    const expenses = (state.expenses || []).filter((e) => e.branch_id === b.id);
    const jobs = (state.serviceJobs || []).filter((j) => j.branch_id === b.id);
    return {
      name: b.name,
      unitsSold: sales.length,
      revenue: sales.reduce((s, x) => s + Number(x.sale_price || 0), 0),
      availableStock: vehicles.filter((v) => v.status === "available").length,
      expenses: expenses.reduce((s, x) => s + Number(x.amount || 0), 0),
      serviceJobs: jobs.length,
    };
  });

  document.getElementById("branchComparisonTbody").innerHTML = rows.length
    ? rows.map((r) => `
      <tr>
        <td><strong>${escapeHtml(r.name)}</strong></td>
        <td>${r.unitsSold}</td>
        <td>${money(r.revenue)}</td>
        <td>${r.availableStock}</td>
        <td>${money(r.expenses)}</td>
        <td>${r.serviceJobs}</td>
      </tr>`).join("")
    : emptyState("Add more than one branch to compare.", 6);

  lastBranchComparisonRows = rows;
}

let lastBranchComparisonRows = [];

/* ── Analytics — Phase 2, Module 16 ─────────────────────────────
   Computed client-side from the cache, same convention as the rest
   of this file; sql/schema_phase2_round2.sql ships the equivalent
   v_top_models / v_salesperson_ranking / v_conversion_funnel views
   for direct DB/BI-tool reporting. ────────────────────────────── */
function renderAnalytics() {
  const sales = bySelectedBranch(state.sales);
  const inquiries = bySelectedBranch(state.inquiries);

  // Top models by units sold
  const modelCounts = groupBy(sales, (s) => s.vehicles?.model || "Unknown");
  const topModels = [...modelCounts.entries()]
    .map(([model, items]) => [model, items.length])
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8);

  const canvas = document.getElementById("topModelsChart");
  if (canvas && window.Chart) {
    if (topModelsChart) topModelsChart.destroy();
    topModelsChart = new Chart(canvas, {
      type: "bar",
      data: {
        labels: topModels.map(([m]) => m),
        datasets: [{ label: "Units sold", data: topModels.map(([, c]) => c), backgroundColor: "#44784f", borderRadius: 6 }],
      },
      options: {
        indexAxis: "y", responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { x: { grid: { color: "rgba(0,0,0,.05)" }, ticks: { precision: 0 } }, y: { grid: { display: false } } },
      },
    });
  }

  // Salesperson ranking (unit counts only — no revenue outside Owner-only views)
  const spCounts = groupBy(sales, (s) => s.salesperson || "Unassigned");
  const ranking = [...spCounts.entries()].map(([sp, items]) => [sp, items.length]).sort((a, b) => b[1] - a[1]);
  const rankTbody = document.getElementById("salespersonRankingTbody");
  if (rankTbody) {
    rankTbody.innerHTML = ranking.length ? ranking.map(([sp, count], idx) => `
      <tr><td>#${idx + 1}</td><td>${escapeHtml(sp)}</td><td>${count}</td></tr>`).join("") : emptyState("No sales recorded yet.", 3);
  }

  // Inquiry → Sale conversion funnel
  const total = inquiries.length;
  const converted = inquiries.filter((i) => i.status === "converted").length;
  const open = inquiries.filter((i) => i.status === "open").length;
  const closed = inquiries.filter((i) => i.status === "closed").length;
  const rate = total ? ((converted / total) * 100).toFixed(1) : "0.0";

  const funnelEl = document.getElementById("conversionFunnel");
  if (funnelEl) {
    funnelEl.innerHTML = `
      <div class="stats-grid" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr));">
        <div class="stat-card" data-icon="TOT"><div class="stat-val">${total}</div><div class="stat-lbl">Total inquiries</div></div>
        <div class="stat-card teal" data-icon="CVT"><div class="stat-val">${converted}</div><div class="stat-lbl">Converted</div></div>
        <div class="stat-card amber" data-icon="OPN"><div class="stat-val">${open}</div><div class="stat-lbl">Still open</div></div>
        <div class="stat-card red" data-icon="CLS"><div class="stat-val">${closed}</div><div class="stat-lbl">Closed (lost)</div></div>
      </div>
      <p class="text-muted" style="margin-top:12px;">Conversion rate: <strong>${rate}%</strong></p>`;
  }

  renderProfitTrend(sales);
  renderPaymentStatusChart();
  renderCustomerSourceChart();
}

/* Revenue vs. expenses vs. profit, last 6 months — Owner only, same
   gating as the Dashboard's revenue/expense/profit row. */
function renderProfitTrend(sales) {
  const wrap = document.getElementById("profitTrendWrap");
  if (!wrap) return;
  if (!isOwner()) { wrap.style.display = "none"; return; }
  wrap.style.display = "";

  const expensesSrc = bySelectedBranch(state.expenses);
  const months = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date();
    d.setMonth(d.getMonth() - i);
    months.push(d.toISOString().slice(0, 7));
  }
  const revenue = months.map((m) => sales.filter((s) => (s.sale_date || "").slice(0, 7) === m).reduce((s, x) => s + Number(x.sale_price || 0), 0));
  const expenses = months.map((m) => expensesSrc.filter((e) => (e.expense_date || "").slice(0, 7) === m).reduce((s, x) => s + Number(x.amount || 0), 0));
  const profit = months.map((_, i) => revenue[i] - expenses[i]);

  const canvas = document.getElementById("profitTrendChart");
  if (canvas && window.Chart) {
    if (profitChart) profitChart.destroy();
    profitChart = new Chart(canvas, {
      type: "bar",
      data: {
        labels: months.map((m) => new Date(m + "-01").toLocaleDateString(undefined, { month: "short", year: "2-digit" })),
        datasets: [
          { label: "Revenue", data: revenue, backgroundColor: "#2563b8", borderRadius: 6 },
          { label: "Expenses", data: expenses, backgroundColor: "#c03a2b", borderRadius: 6 },
          { label: "Sales less expenses (before vehicle cost)", data: profit, type: "line", borderColor: "#44784f", backgroundColor: "#44784f", tension: 0.35 },
        ],
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { position: "bottom", labels: { boxWidth: 10, font: { size: 11 } } } },
        scales: { y: { grid: { color: "rgba(0,0,0,.05)" } }, x: { grid: { display: false } } },
      },
    });
  }
}

function renderPaymentStatusChart() {
  const canvas = document.getElementById("paymentStatusChart");
  if (!canvas || !window.Chart) return;
  const statuses = ["paid", "advance", "remaining", "cancelled"];
  const payments = state.activeBranchId ? (state.payments || []).filter((p) => p.sales?.branch_id === state.activeBranchId) : (state.payments || []);
  const counts = statuses.map((s) => payments.filter((p) => p.status === s).length);

  if (paymentStatusChart) paymentStatusChart.destroy();
  paymentStatusChart = new Chart(canvas, {
    type: "doughnut",
    data: {
      labels: statuses.map((s) => s[0].toUpperCase() + s.slice(1)),
      datasets: [{ data: counts, backgroundColor: ["#44784f", "#c97b08", "#2563b8", "#c03a2b"], borderWidth: 0 }],
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "bottom", labels: { boxWidth: 10, font: { size: 11 } } } }, cutout: "68%" },
  });
}

function renderCustomerSourceChart() {
  const canvas = document.getElementById("customerSourceChart");
  if (!canvas || !window.Chart) return;
  const counts = new Map();
  bySelectedBranch(state.customers).forEach((c) => {
    const src = c.source || "unknown";
    counts.set(src, (counts.get(src) || 0) + 1);
  });
  const labels = [...counts.keys()];
  const values = [...counts.values()];

  if (customerSourceChart) customerSourceChart.destroy();
  customerSourceChart = new Chart(canvas, {
    type: "bar",
    data: {
      labels: labels.map((l) => l.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())),
      datasets: [{ label: "Customers", data: values, backgroundColor: "#c97b08", borderRadius: 6 }],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: { y: { grid: { color: "rgba(0,0,0,.05)" }, ticks: { precision: 0 } }, x: { grid: { display: false } } },
    },
  });
}

function groupBy(arr, keyFn) {
  const map = new Map();
  arr.forEach((item) => {
    const k = keyFn(item);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(item);
  });
  return map;
}

function renderDaily() {
  const groups = groupBy(bySelectedBranch(state.sales), (s) => s.sale_date);
  const rows = [...groups.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));
  const tbody = document.getElementById("dailySalesTbody");
  tbody.innerHTML = rows.length ? rows.map(([date, items]) => `
    <tr>
      <td>${formatDate(date)}</td>
      <td>${items.length}</td>
      <td>${money(items.reduce((s, x) => s + Number(x.sale_price || 0), 0))}</td>
    </tr>`).join("") : emptyState("No sales recorded yet.", 3);
}

function renderMonthly() {
  const groups = groupBy(bySelectedBranch(state.sales), (s) => (s.sale_date || "").slice(0, 7));
  const rows = [...groups.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));
  const tbody = document.getElementById("monthlySalesTbody");
  tbody.innerHTML = rows.length ? rows.map(([month, items]) => `
    <tr>
      <td>${month ? new Date(month + "-01").toLocaleDateString(undefined, { month: "long", year: "numeric" }) : "—"}</td>
      <td>${items.length}</td>
    </tr>`).join("") : emptyState("No sales recorded yet.", 2);

  const canvas = document.getElementById("monthlyChart");
  if (canvas && window.Chart) {
    const sorted = [...rows].reverse().slice(-12);
    if (reportChart) reportChart.destroy();
    reportChart = new Chart(canvas, {
      type: "bar",
      data: {
        labels: sorted.map(([m]) => (m ? new Date(m + "-01").toLocaleDateString(undefined, { month: "short", year: "2-digit" }) : "—")),
        datasets: [{ label: "Units sold", data: sorted.map(([, items]) => items.length), backgroundColor: "#44784f", borderRadius: 6 }],
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { x: { grid: { display: false } }, y: { grid: { color: "rgba(0,0,0,.05)" }, ticks: { precision: 0 } } },
      },
    });
  }
}

function renderStockSummary() {
  const statuses = ["available", "reserved", "sold", "returned"];
  const vehicles = bySelectedBranch(state.vehicles);
  const tbody = document.getElementById("stockSummaryTbody");
  tbody.innerHTML = statuses.map((s) => `
    <tr><td><span class="badge ${{ available: "badge-green", reserved: "badge-amber", sold: "badge-blue", returned: "badge-red" }[s]}">${s}</span></td>
      <td>${vehicles.filter((v) => v.status === s).length}</td></tr>`).join("");
}

function renderInquirySummary() {
  const classes = ["hot", "warm", "cold"];
  const statuses = ["open", "converted", "closed"];
  const inquiries = bySelectedBranch(state.inquiries);
  const tbody = document.getElementById("inquirySummaryTbody");
  const rows = [];
  classes.forEach((c) => statuses.forEach((s) => {
    const count = inquiries.filter((i) => i.classification === c && i.status === s).length;
    if (count) rows.push({ c, s, count });
  }));
  tbody.innerHTML = rows.length ? rows.map((r) => `
    <tr><td>${r.c}</td><td>${r.s}</td><td>${r.count}</td></tr>`).join("") : emptyState("No inquiries recorded yet.", 3);
}
