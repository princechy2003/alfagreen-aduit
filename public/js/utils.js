// ═══════════════════════════════════════════════════════════════════
//  UTILS — reusable helpers shared across every module
// ═══════════════════════════════════════════════════════════════════
import { APP_CONFIG } from "./config.js";

/* ── Toast notifications ─────────────────────────────────────── */
export function toast(msg, type = "ok") {
  const wrap = document.getElementById("toastWrap");
  if (!wrap) return;
  const el = document.createElement("div");
  el.className = `toast toast-${type}`;
  el.textContent = msg;
  wrap.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

/* ── Modal helpers ────────────────────────────────────────────── */
export function openModal(id) {
  document.getElementById(id)?.classList.add("open");
}
export function closeModal(id) {
  document.getElementById(id)?.classList.remove("open");
}

/* ── Formatting ───────────────────────────────────────────────── */
export function money(n) {
  return APP_CONFIG.currencySymbol + Number(n || 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatDate(d) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

export function formatDateTime(d) {
  if (!d) return "—";
  return new Date(d).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

export function escapeHtml(str) {
  return String(str ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

/* ── Validation ───────────────────────────────────────────────── */
export function required(val, label) {
  if (val === undefined || val === null || String(val).trim() === "") {
    throw new Error(`${label} is required`);
  }
  return String(val).trim();
}

export function isValidPhone(phone) {
  return /^[0-9+\-\s()]{6,20}$/.test(phone || "");
}

/* ── Loading state helper ────────────────────────────────────── */
export function loadingRow(colspan) {
  const cell = colspan ? `<tr><td colspan="${colspan}">` : "";
  const closeCell = colspan ? `</td></tr>` : "";
  return `${cell}<div class="loading-row"><span class="spinner"></span>Loading…</div>${closeCell}`;
}

export function emptyState(message, colspan) {
  const inner = `<div class="empty-state"><div class="ei">Empty</div><p>${escapeHtml(message)}</p></div>`;
  return colspan ? `<tr><td colspan="${colspan}">${inner}</td></tr>` : inner;
}

/* ── CSV export ───────────────────────────────────────────────── */
export function downloadCSV(filename, header, rows) {
  if (!rows.length) return toast("Nothing to export yet", "err");
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = [header.map(esc).join(",")].concat(rows.map((r) => r.map(esc).join(","))).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  toast("Export ready: " + filename);
}

/* ── Debounce (for search inputs) ────────────────────────────── */
export function debounce(fn, wait = 250) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), wait);
  };
}

/* ── Fill a <select> with rows {id, name/full_name} ─────────── */
export function fillSelect(id, rows, emptyLabel, labelKey = "name") {
  const el = document.getElementById(id);
  if (!el) return;
  const current = el.value;
  el.innerHTML = `<option value="">${emptyLabel}</option>` +
    rows.map((r) => `<option value="${r.id}">${escapeHtml(r[labelKey] ?? r.name ?? r.full_name)}</option>`).join("");
  if (current) el.value = current;
}

/* ── Icon refresh (lucide) — call after any innerHTML swap ──── */
export function refreshIcons() {
  if (window.lucide) window.lucide.createIcons();
}

/* Secure File Upload (Phase 3, Module 15) — reject the wrong file type
   or an oversized file before it's ever sent to Supabase Storage,
   rather than relying on the storage bucket to catch it after the
   fact. Returns true/false and toasts the reason on failure. */
export function validateFileUpload(file, { maxSizeMB = 5, allowedTypes = ["image/jpeg", "image/png", "image/webp", "application/pdf"] } = {}) {
  if (!file) return false;
  if (!allowedTypes.includes(file.type)) {
    toast(`That file type isn't allowed here. Use: ${allowedTypes.map((t) => t.split("/")[1]).join(", ")}`, "err");
    return false;
  }
  if (file.size > maxSizeMB * 1024 * 1024) {
    toast(`File is too large — max ${maxSizeMB}MB.`, "err");
    return false;
  }
  return true;
}
