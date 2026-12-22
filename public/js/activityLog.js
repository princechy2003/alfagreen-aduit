// ═══════════════════════════════════════════════════════════════════
//  ACTIVITY LOG — Phase 2, Module 13
//  Entries are written automatically by DB triggers (see
//  sql/schema_phase2.sql: fn_log_vehicle_change, fn_log_sale_change,
//  fn_log_expense_change). This module is a read-only viewer.
// ═══════════════════════════════════════════════════════════════════
import { sb } from "./supabaseClient.js";
import { state, setCache } from "./state.js";
import { escapeHtml, formatDateTime, loadingRow, emptyState, debounce, toast, refreshIcons } from "./utils.js";

const ACTION_BADGE = {
  "vehicle.create": "badge-green", "vehicle.delete": "badge-red",
  "sale.create": "badge-green", "sale.void": "badge-red",
  "expense.create": "badge-amber",
  "auth.login": "badge-green", "auth.logout": "badge-gray", "auth.timeout": "badge-amber",
  "purchase.approve": "badge-teal", "purchase.reject": "badge-red",
  "transfer.approve": "badge-teal", "transfer.receive": "badge-green", "transfer.reject": "badge-red",
};

function badgeFor(action) {
  if (ACTION_BADGE[action]) return ACTION_BADGE[action];
  if (action?.endsWith(".create")) return "badge-green";
  if (action?.endsWith(".delete")) return "badge-red";
  if (action?.endsWith(".update")) return "badge-blue";
  return "badge-gray";
}

export async function loadActivityLog() {
  const el = document.getElementById("activityLogList");
  if (el) el.innerHTML = loadingRow();
  const { data, error } = await sb.from("activity_logs").select("*").order("created_at", { ascending: false }).limit(200);
  if (error) { toast(error.message, "err"); return; }
  setCache("activityLogs", data);
  renderActivityLog();
}

function filtered() {
  const q = (document.getElementById("activityLogSearch")?.value || "").toLowerCase();
  const entityFilter = document.getElementById("activityLogEntityFilter")?.value || "";
  return (state.activityLogs || []).filter((a) =>
    (!entityFilter || a.entity_type === entityFilter) &&
    ((a.description || "").toLowerCase().includes(q) ||
    (a.user_email || "").toLowerCase().includes(q) ||
    (a.action || "").toLowerCase().includes(q))
  );
}

function refreshEntityFilterOptions() {
  const sel = document.getElementById("activityLogEntityFilter");
  if (!sel || sel.dataset.filled) return;
  const types = [...new Set((state.activityLogs || []).map((a) => a.entity_type).filter(Boolean))].sort();
  sel.innerHTML = `<option value="">All types</option>` + types.map((t) => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join("");
}

export function renderActivityLog() {
  refreshEntityFilterOptions();
  const rows = filtered();
  const el = document.getElementById("activityLogList");
  if (!el) return;
  el.innerHTML = rows.length ? rows.map((a) => `
    <div class="permission-row">
      <div>
        <strong>${escapeHtml(a.description || a.action)}</strong>
        <div class="text-muted">${escapeHtml(a.user_email || "System")} · ${formatDateTime(a.created_at)}${a.ip_address ? " · IP " + escapeHtml(a.ip_address) : ""}</div>
      </div>
      <span class="badge ${badgeFor(a.action)}">${escapeHtml(a.action)}</span>
    </div>`).join("") : emptyState("No activity recorded yet.");
  refreshIcons();
}

export function initActivityLog() {
  document.getElementById("activityLogSearch").addEventListener("input", debounce(renderActivityLog, 200));
  document.getElementById("activityLogEntityFilter")?.addEventListener("change", renderActivityLog);
}
