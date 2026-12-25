// ═══════════════════════════════════════════════════════════════════
//  NOTIFICATIONS — Phase 2, Module 14
//  Two sources merged into one dropdown:
//   1. Persisted rows in the `notifications` table (e.g. payment_due,
//      written by a DB trigger) — dismissible, tracked with is_read.
//   2. Live reminders computed from the in-memory cache (low stock,
//      RC pending too long, follow-ups due) — always current, no
//      DB round-trip or dedup logic needed, recomputed on every load.
// ═══════════════════════════════════════════════════════════════════
import { sb } from "./supabaseClient.js";
import { state } from "./state.js";
import { toast, escapeHtml, formatDateTime, refreshIcons } from "./utils.js";
import { showPanel } from "./nav.js";

let dbNotifications = [];
export let lowStockThreshold = 3;
let notifyRules = {
  notify_low_stock: true, notify_low_stock_parts: true, notify_rc_pending: true,
  notify_follow_up: true, notify_employee_birthday: true,
};
const RC_PENDING_DAYS = 14;

export async function loadNotifications() {
  const { data: settingsRows } = await sb.from("settings").select("key, value")
    .in("key", ["low_stock_threshold", "notify_low_stock", "notify_low_stock_parts", "notify_rc_pending", "notify_follow_up", "notify_employee_birthday"]);
  (settingsRows || []).forEach((row) => {
    if (row.key === "low_stock_threshold") lowStockThreshold = Number(row.value || 3);
    else if (row.key in notifyRules) notifyRules[row.key] = row.value !== "false";
  });

  const { data, error } = await sb
    .from("notifications")
    .select("*")
    .is("user_id", null)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) { toast(error.message, "err"); return; }
  dbNotifications = data || [];
  renderNotifications();
}

function computeLiveReminders() {
  const reminders = [];

  // Low stock — available units per model below threshold
  if (notifyRules.notify_low_stock) {
    const availableByModel = new Map();
    (state.vehicles || []).filter((v) => v.status === "available").forEach((v) => {
      availableByModel.set(v.model, (availableByModel.get(v.model) || 0) + 1);
    });
    availableByModel.forEach((count, model) => {
      if (count <= lowStockThreshold) {
        reminders.push({ type: "low_stock", title: "Low stock", message: `${escapeHtml(model)} — only ${count} unit(s) left`, panel: "vehicles" });
      }
    });
  }

  // Spare parts at or below their own minimum stock level (Phase 3, Module 4)
  if (notifyRules.notify_low_stock_parts) {
    (state.spareParts || []).forEach((p) => {
      if (p.status === "active" && p.quantity_in_stock <= p.min_stock_level) {
        reminders.push({ type: "low_stock_part", title: "Low stock — spare part", message: `${escapeHtml(p.part_name)} — only ${p.quantity_in_stock} left (reorder suggested)`, panel: "spareparts" });
      }
    });
  }

  // RC pending longer than RC_PENDING_DAYS
  if (notifyRules.notify_rc_pending) {
    const cutoff = Date.now() - RC_PENDING_DAYS * 24 * 60 * 60 * 1000;
    (state.rcRecords || []).forEach((rc) => {
      if (rc.rc_status === "pending" && new Date(rc.created_at).getTime() < cutoff) {
        reminders.push({ type: "rc_pending", title: "RC pending too long", message: `Invoice ${escapeHtml(rc.sales?.invoice_number || "")} — RC still pending`, panel: "rc" });
      }
    });
  }

  // Follow-ups due today or overdue
  if (notifyRules.notify_follow_up) {
    const today = new Date().toISOString().slice(0, 10);
    (state.inquiries || []).forEach((i) => {
      if (!i.follow_up_done && i.status === "open" && i.follow_up_date && i.follow_up_date <= today) {
        reminders.push({ type: "follow_up", title: "Follow-up due", message: `${escapeHtml(i.customers?.full_name || "Customer")} — follow-up was due ${i.follow_up_date}`, panel: "inquiries" });
      }
    });
  }

  // Employee birthdays within the next 7 days
  if (notifyRules.notify_employee_birthday) {
    const today = new Date().toISOString().slice(0, 10);
    const todayMD = today.slice(5);
    const in7 = addDaysStr(today, 7).slice(5);
    (state.employees || []).forEach((e) => {
      if (!e.date_of_birth || e.status !== "active") return;
      const md = e.date_of_birth.slice(5);
      const upcoming = todayMD <= in7 ? (md >= todayMD && md <= in7) : (md >= todayMD || md <= in7);
      if (upcoming) {
        reminders.push({ type: "employee_birthday", title: "Upcoming birthday", message: `${escapeHtml(e.full_name)}'s birthday is coming up`, panel: "employees" });
      }
    });
  }

  return reminders;
}

function addDaysStr(dateStr, n) {
  const d = new Date(dateStr + "T00:00:00");
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

const REMINDER_ICON = {
  low_stock: "package-x", low_stock_part: "cog", rc_pending: "file-clock",
  follow_up: "phone-call", employee_birthday: "cake",
};

export function renderNotifications() {
  const list = document.getElementById("notifList");
  if (!list) return;

  const live = computeLiveReminders();
  const unreadDb = dbNotifications.filter((n) => !n.is_read);
  const totalCount = unreadDb.length + live.length;

  [document.getElementById("notifBadge"), document.getElementById("notifBadgeMobile")].forEach((badge) => {
    if (!badge) return;
    badge.textContent = totalCount > 9 ? "9+" : String(totalCount);
    badge.style.display = totalCount ? "flex" : "none";
  });

  const alertsHtml = live.length ? `
    <div class="notif-section-label">Ongoing alerts</div>
    <div class="notif-section-hint">Clears itself once the underlying issue is resolved — not with "Mark all read".</div>
    ${live.map((r) => `
      <div class="permission-row notif-item notif-unread" onclick="Notifications.goTo('${r.panel}')" style="cursor:pointer;">
        <div class="notif-icon alert"><span data-lucide="${REMINDER_ICON[r.type] || "bell"}"></span></div>
        <div><strong>${escapeHtml(r.title)}</strong><div class="text-muted">${r.message}</div></div>
      </div>`).join("")}` : "";

  const dbHtml = dbNotifications.length ? `
    <div class="notif-section-label">Notifications</div>
    ${dbNotifications.map((n) => `
      <div class="permission-row notif-item ${n.is_read ? "" : "notif-unread"}" style="${n.link_panel ? "cursor:pointer;" : ""}" ${n.link_panel ? `onclick="Notifications.goTo('${n.link_panel}')"` : ""}>
        <div class="notif-icon event"><span data-lucide="credit-card"></span></div>
        <div style="flex:1;">
          <strong>${escapeHtml(n.title)}</strong>
          <div class="text-muted">${escapeHtml(n.message || "")}</div>
          <div class="text-muted" style="font-size:.72rem;">${formatDateTime(n.created_at)}</div>
        </div>
        ${n.is_read ? "" : `<button class="btn btn-outline btn-sm" onclick="event.stopPropagation(); Notifications.markRead('${n.id}')">Mark read</button>`}
      </div>`).join("")}` : "";

  list.innerHTML = (alertsHtml + dbHtml) || `
    <div class="empty-state" style="padding:32px 12px;">
      <div class="ei"><span data-lucide="check-circle"></span></div>
      <p>You're all caught up.</p>
    </div>`;
  refreshIcons();
}

async function markRead(id) {
  const { error } = await sb.from("notifications").update({ is_read: true }).eq("id", id);
  if (error) return toast(error.message, "err");
  await loadNotifications();
}

async function markAllRead() {
  const unreadIds = dbNotifications.filter((n) => !n.is_read).map((n) => n.id);
  if (!unreadIds.length) return;
  const { error } = await sb.from("notifications").update({ is_read: true }).in("id", unreadIds);
  if (error) return toast(error.message, "err");
  await loadNotifications();
}

function goTo(panel) {
  document.getElementById("notifDropdown")?.classList.remove("open");
  if (panel) showPanel(panel);
}

export function initNotifications() {
  const dropdown = document.getElementById("notifDropdown");
  const triggers = [document.getElementById("notifBell"), document.getElementById("notifBellMobile")].filter(Boolean);

  triggers.forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      dropdown.classList.toggle("open");
    });
  });
  document.getElementById("notifPanelClose")?.addEventListener("click", () => dropdown.classList.remove("open"));
  document.addEventListener("click", (e) => {
    if (!dropdown.contains(e.target) && !triggers.includes(e.target) && !e.target.closest?.("#notifBell, #notifBellMobile")) {
      dropdown.classList.remove("open");
    }
  });
  document.getElementById("notifMarkAllRead").addEventListener("click", markAllRead);
}

window.Notifications = { markRead, markAllRead, goTo };
