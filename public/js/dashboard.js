// ═══════════════════════════════════════════════════════════════════
//  DASHBOARD — KPI cards, recent activity feed, sales charts
// ═══════════════════════════════════════════════════════════════════
import { state } from "./state.js";
import { money, formatDateTime, escapeHtml, todayISO } from "./utils.js";
import { APP_CONFIG } from "./config.js";
import { isOwner } from "./rbac.js";
import { lowStockThreshold } from "./notifications.js";

import {finance,nepalDay} from './finance.js';
let revision=0;
let salesChart = null;
let stockChart = null;

/** Every dashboard figure narrows to the active branch when one is
    selected via the topbar switcher — "All branches" (activeBranchId
    empty) shows everything, exactly like before Phase 3. */
function bySelectedBranch(rows) {
  return state.activeBranchId ? rows.filter((r) => r.branch_id === state.activeBranchId) : rows;
}

function isToday(dateStr) {
  return String(dateStr || "").slice(0,10) === nepalDay();
}
function isThisMonth(dateStr) {
  if (!dateStr) return false;
  return String(dateStr).slice(0,7) === nepalDay().slice(0,7);

}

export function renderDashboard() {
  const sales = bySelectedBranch(state.sales);
  const vehicles = bySelectedBranch(state.vehicles);
  const inquiries = bySelectedBranch(state.inquiries);

  const todaySales = sales.filter((s) => isToday(s.sale_date));
  const monthSales = sales.filter((s) => isThisMonth(s.sale_date));
  const availableStock = vehicles.filter((v) => v.status === "available").length;
  const pendingRc = state.rcRecords.filter((r) => r.rc_status === "pending" && (!state.activeBranchId || sales.some((s) => s.id === r.sale_id))).length;
  const todayInquiries = inquiries.filter((i) => isToday((i.created_at || "").slice(0, 10)));

  set("kpiTodaySales", money(todaySales.reduce((s, x) => s + Number(x.sale_price || 0), 0)));
  set("kpiMonthSales", monthSales.length);
  set("kpiAvailableStock", availableStock);
  set("kpiPendingRc", pendingRc);
  set("kpiTodayInquiries", todayInquiries.length);

  renderOwnerInsights(monthSales);
  renderActivityFeed(sales, inquiries);
  renderSalesChart(sales);
  renderStockChart(vehicles);
  renderTopModelsMini(sales);
  renderSalespersonMini(sales);
  renderUpcomingFollowups(inquiries);
  renderLowStock(vehicles);
}

function renderTopModelsMini(sales) {
  const el = document.getElementById("dashTopModels");
  if (!el) return;
  const counts = new Map();
  sales.forEach((s) => {
    const m = s.vehicles?.model || "Unknown";
    counts.set(m, (counts.get(m) || 0) + 1);
  });
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  el.innerHTML = top.length ? top.map(([model, count]) => `
    <div class="permission-row"><div>${escapeHtml(model)}</div><span class="badge badge-green">${count} sold</span></div>`).join("")
    : `<p class="text-muted" style="padding:8px 0;">No sales yet.</p>`;
}

function renderSalespersonMini(sales) {
  const el = document.getElementById("dashSalespersonRanking");
  if (!el) return;
  const counts = new Map();
  sales.forEach((s) => {
    const sp = s.salesperson || "Unassigned";
    counts.set(sp, (counts.get(sp) || 0) + 1);
  });
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  el.innerHTML = top.length ? top.map(([sp, count], idx) => `
    <div class="permission-row"><div>#${idx + 1} ${escapeHtml(sp)}</div><span class="badge badge-blue">${count} units</span></div>`).join("")
    : `<p class="text-muted" style="padding:8px 0;">No sales yet.</p>`;
}

function renderUpcomingFollowups(inquiries) {
  const el = document.getElementById("dashUpcomingFollowups");
  if (!el) return;
  const today = todayISO();
  const rows = inquiries
    .filter((i) => !i.follow_up_done && i.follow_up_date && i.follow_up_date >= today)
    .sort((a, b) => a.follow_up_date.localeCompare(b.follow_up_date))
    .slice(0, 5);
  el.innerHTML = rows.length ? rows.map((i) => `
    <div class="permission-row">
      <div>${escapeHtml(i.customers?.full_name || "Unknown")}</div>
      <span class="badge badge-amber">${i.follow_up_date}</span>
    </div>`).join("") : `<p class="text-muted" style="padding:8px 0;">No upcoming follow-ups.</p>`;
}

function renderLowStock(vehicles) {
  const el = document.getElementById("dashLowStock");
  if (!el) return;
  const threshold = lowStockThreshold;
  const counts = new Map();
  vehicles.filter((v) => v.status === "available").forEach((v) => {
    counts.set(v.model, (counts.get(v.model) || 0) + 1);
  });
  const low = [...counts.entries()].filter(([, c]) => c <= threshold).sort((a, b) => a[1] - b[1]);
  el.innerHTML = low.length ? low.map(([model, count]) => `
    <div class="permission-row"><div>${escapeHtml(model)}</div><span class="badge badge-red">${count} left</span></div>`).join("")
    : `<p class="text-muted" style="padding:8px 0;">All models are well stocked.</p>`;
}

/** Revenue/expense/profit figures are only meaningful — and only shown — to the Owner role. */
async function renderOwnerInsights() {
  const request=++revision;
  const el = document.getElementById("ownerInsights");
  if (!el) return;
  if (!isOwner()) { el.style.display = "none"; return; }
  el.style.display = "";

  const ids=['kpiCollected','kpiOutstanding','kpiMonthRevenue','kpiMonthExpenses','kpiMonthProfit'];
  ids.forEach(id=>set(id,'…'));
  try {
    const data=await finance({action:'insights',branch:state.activeBranchId||''});
    if(revision!==request)return;
    const values=[data.collected,data.outstanding,data.revenue,data.expenses,
      Number(data.unknown)?null:Number(data.revenue)-Number(data.costs)-Number(data.expenses)];
    ids.forEach((id,i)=>set(id,values[i]===null?'Cost missing':money(Number(values[i]))));
  }catch{if(revision===request)ids.forEach(id=>set(id,'Unavailable'))}
}

function set(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}

function renderActivityFeed(sales, inquiries) {
  const el = document.getElementById("recentActivity");
  if (!el) return;

  const events = [];
  sales.slice(0, 6).forEach((s) => events.push({
    ts: s.created_at, icon: "receipt", text: `Sale ${s.invoice_number} — ${s.vehicles?.model || ""} to ${s.customers?.full_name || "customer"}`, badge: "badge-green", badgeText: money(s.sale_price),
  }));
  inquiries.slice(0, 6).forEach((i) => events.push({
    ts: i.created_at, icon: "user-plus", text: `Inquiry from ${i.customers?.full_name || "a customer"}`, badge: "badge-amber", badgeText: i.classification,
  }));
  events.sort((a, b) => new Date(b.ts) - new Date(a.ts));

  el.innerHTML = events.slice(0, 8).map((e) => `
    <div class="permission-row">
      <div><strong>${escapeHtml(e.text)}</strong><div class="text-muted">${formatDateTime(e.ts)}</div></div>
      <span class="badge ${e.badge}">${escapeHtml(String(e.badgeText))}</span>
    </div>`).join("") || `<div class="empty-state"><div class="ei">Empty</div><p>No recent activity yet.</p></div>`;
}

function last30Days() {
  const days = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(nepalDay());
    d.setUTCDate(d.getUTCDate() - i);
    days.push(d.toISOString().slice(0, 10));
  }
  return days;
}

function renderSalesChart(sales) {
  const canvas = document.getElementById("salesChart");
  if (!canvas || !window.Chart) return;
  const days = last30Days();
  const totals = days.map((d) => sales.filter((s) => String(s.sale_date).slice(0,10) === d).reduce((sum, s) => sum + Number(s.sale_price || 0), 0));

  if (salesChart) salesChart.destroy();
  salesChart = new Chart(canvas, {
    type: "line",
    data: {
      labels: days.map((d) => new Date(d).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" })),
      datasets: [{
        label: "Revenue",
        data: totals,
        borderColor: "#09705a",
        backgroundColor: "rgba(68,120,79,0.12)",
        tension: 0.35,
        fill: true,
        pointRadius: totals.map(n => n ? 3 : 0),
        borderWidth: 2,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { grid: { display: false }, ticks: { maxTicksLimit: 6, font: { size: 10 } } },
        y: { grid: { color: "rgba(0,0,0,0.05)" }, ticks: { font: { size: 10 }, callback: (v) => APP_CONFIG.currencySymbol + v } },
      },
    },
  });
}

function renderStockChart(vehicles) {
  const canvas = document.getElementById("stockChart");
  if (!canvas || !window.Chart) return;
  const statuses = ["available", "reserved", "sold", "returned", "in_transit", "dealer_stock"];
  const counts = statuses.map((s) => vehicles.filter((v) => v.status === s).length);

  if (stockChart) stockChart.destroy();
  stockChart = new Chart(canvas, {
    type: "doughnut",
    data: {
      labels: statuses.map((s) => s[0].toUpperCase() + s.slice(1).replace("_"," ")),
      datasets: [{
        data: counts,
        backgroundColor: ["#08735a", "#eaa53b", "#3881b0", "#c05243", "#8268ae", "#63b59a"],
        borderWidth: 0,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: "bottom", labels: { boxWidth: 10, font: { size: 11 } } } },
      cutout: "68%",
    },
  });
}
