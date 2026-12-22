// ═══════════════════════════════════════════════════════════════════
//  SETTINGS — Phase 2, Module 15 (key/value store)
// ═══════════════════════════════════════════════════════════════════
import { sb } from "./supabaseClient.js";
import { toast } from "./utils.js";

const FIELDS = ["company_name", "company_address", "company_phone", "company_email", "logo_url", "tax_percent", "currency_symbol", "invoice_prefix", "low_stock_threshold"];
const FIELD_TO_INPUT = {
  company_name: "settingCompanyName", company_address: "settingCompanyAddress",
  company_phone: "settingCompanyPhone", company_email: "settingCompanyEmail",
  logo_url: "settingLogoUrl", tax_percent: "settingTaxPercent",
  currency_symbol: "settingCurrencySymbol", invoice_prefix: "settingInvoicePrefix",
  low_stock_threshold: "settingLowStockThreshold",
};

/* Notification Rules — Phase 3, Module 14. Same key/value settings
   table as everything else here; each rule is just a 'true'/'false'
   row the Notification Center checks before showing that reminder type. */
const NOTIFY_RULES = {
  notify_low_stock: "notifyLowStock",
  notify_low_stock_parts: "notifyLowStockParts",
  notify_rc_pending: "notifyRcPending",
  notify_follow_up: "notifyFollowUp",
  notify_employee_birthday: "notifyEmployeeBirthday",
};

export async function loadSettings() {
  const { data, error } = await sb.from("settings").select("*");
  if (error) { toast(error.message, "err"); return; }
  (data || []).forEach((row) => {
    const inputId = FIELD_TO_INPUT[row.key];
    if (inputId) {
      const el = document.getElementById(inputId);
      if (el) el.value = row.value || "";
    }
    const ruleId = NOTIFY_RULES[row.key];
    if (ruleId) {
      const el = document.getElementById(ruleId);
      if (el) el.checked = row.value !== "false";
    }
  });
}

export function initSettings() {
  document.getElementById("settingsForm").addEventListener("submit", save);
  document.getElementById("btnExportBackup").addEventListener("click", exportBackup);
  document.getElementById("notificationRulesForm")?.addEventListener("submit", saveNotificationRules);
  document.getElementById("btnRestoreBackup")?.addEventListener("click", () => document.getElementById("restoreBackupFile").click());
  document.getElementById("restoreBackupFile")?.addEventListener("change", handleRestoreFileSelected);
}

async function saveNotificationRules(e) {
  e.preventDefault();
  const btn = document.getElementById("notificationRulesSaveBtn");
  btn.disabled = true;
  try {
    const updates = Object.entries(NOTIFY_RULES).map(([key, inputId]) => ({
      key, value: String(!!document.getElementById(inputId)?.checked),
    }));
    const { error } = await sb.from("settings").upsert(updates, { onConflict: "key" });
    if (error) throw error;
    toast("Notification rules saved");
  } catch (err) {
    toast(err.message, "err");
  } finally {
    btn.disabled = false;
  }
}

/* Full data backup — Phase 2, Module 15, expanded in Phase 3 to cover
   every table added since (branches, service center, spare parts,
   accounting). Pulls every core business table and downloads one JSON
   file the Owner can archive or restore from manually. Read-only;
   doesn't touch the database. Listed in dependency order — restore/
   import below relies on that same order. */
const BACKUP_TABLES = [
  "branches", "suppliers", "customers", "vehicles", "employees", "expense_categories",
  "expenses", "inquiries", "sales", "rc_records", "payments", "payment_history",
  "purchases", "purchase_items", "customer_documents", "inventory_transfers",
  "spare_parts", "service_jobs", "service_job_parts", "spare_part_transactions",
  "chart_of_accounts", "journal_entries", "journal_entry_lines", "accounting_closings",
  "settings",
];

async function exportBackup() {
  const btn = document.getElementById("btnExportBackup");
  btn.disabled = true;
  const original = btn.textContent;
  btn.textContent = "Preparing backup…";
  try {
    const results = await Promise.all(
      BACKUP_TABLES.map((table) => sb.from(table).select("*").then((r) => ({ table, ...r })))
    );

    const backup = { generated_at: new Date().toISOString(), source: "Alfa Green ERP", tables: {} };
    const failures = [];
    results.forEach(({ table, data, error }) => {
      if (error) { failures.push(table); return; }
      backup.tables[table] = data;
    });

    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `alfa-green-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);

    toast(failures.length ? `Backup downloaded (skipped: ${failures.join(", ")})` : "Backup downloaded");
  } catch (err) {
    toast(err.message, "err");
  } finally {
    btn.disabled = false;
    btn.textContent = original;
  }
}

/* Import/Restore — Phase 3, Module 13. Deliberately NOT a full
   database restore. This schema now has auto-posting triggers on
   sales, payments, expenses, purchases, and service jobs (Session 3's
   Accounting Core) plus stock-deduction triggers on spare parts —
   inserting a restored row through those triggers would create a
   duplicate journal entry or double-deduct stock for something that
   already happened, not actually restore anything. Import is scoped
   to tables with no side-effect triggers: master/reference data you'd
   plausibly need to recover (branches, suppliers, customers, vehicles,
   employees, expense categories, settings) — never transactional
   history. A true point-in-time restore of everything would need
   triggers that can be told "this is a restore, skip your side
   effects" — a bigger change than this session, not something to
   build quietly as a side effect of an Import button. */
const RESTORABLE_TABLES = new Set([
  "branches", "suppliers", "customers", "vehicles", "employees",
  "expense_categories", "customer_documents", "settings",
]);

function handleRestoreFileSelected(e) {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;

  const reader = new FileReader();
  reader.onload = () => {
    try {
      const backup = JSON.parse(reader.result);
      if (!backup.tables || typeof backup.tables !== "object") throw new Error("This doesn't look like an Alfa Green backup file.");
      confirmAndRunImport(backup);
    } catch (err) {
      toast("Couldn't read that file: " + err.message, "err");
    }
  };
  reader.readAsText(file);
}

async function confirmAndRunImport(backup) {
  const restorable = Object.keys(backup.tables).filter((t) => RESTORABLE_TABLES.has(t) && Array.isArray(backup.tables[t]));
  const skipped = Object.keys(backup.tables).filter((t) => !restorable.includes(t));
  if (!restorable.length) return toast("Nothing in this backup is safe to import (only master data can be restored).", "err");

  const summary = restorable.map((t) => `${t}: ${backup.tables[t].length} row(s)`).join("\n");
  const warning = skipped.length ? `\n\nSkipped (transactional data — not imported to avoid duplicate accounting/stock entries): ${skipped.join(", ")}` : "";
  const proceed = confirm(
    `Import will add or update these rows by ID (nothing is deleted):\n\n${summary}${warning}\n\nContinue?`
  );
  if (!proceed) return;

  const btn = document.getElementById("btnRestoreBackup");
  if (btn) { btn.disabled = true; btn.textContent = "Importing…"; }
  let totalRows = 0;
  const failures = [];
  try {
    for (const table of restorable) {
      const rows = backup.tables[table];
      if (!rows.length) continue;
      const { error } = await sb.from(table).upsert(rows, { onConflict: "id" });
      if (error) { failures.push(`${table}: ${error.message}`); continue; }
      totalRows += rows.length;
    }

    await sb.from("backup_history").insert({
      table_count: restorable.length, row_count: totalRows,
      notes: `Import${skipped.length ? " (skipped: " + skipped.join(", ") + ")" : ""}`,
    });

    toast(failures.length ? `Imported with some errors: ${failures.join("; ")}` : `Imported ${totalRows} row(s) across ${restorable.length} table(s)`);
  } catch (err) {
    toast(err.message, "err");
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "Import backup"; }
  }
}

async function save(e) {
  e.preventDefault();
  const btn = document.getElementById("settingsSaveBtn");
  btn.disabled = true;
  try {
    const updates = FIELDS.map((key) => ({
      key,
      value: document.getElementById(FIELD_TO_INPUT[key])?.value?.trim() || "",
    }));
    const { error } = await sb.from("settings").upsert(updates, { onConflict: "key" });
    if (error) throw error;
    toast("Settings saved");
  } catch (err) {
    toast(err.message, "err");
  } finally {
    btn.disabled = false;
  }
}
