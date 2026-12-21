// supabase/functions/create-backup/index.ts
//
// Server-side encrypted backup. Replaces the browser-download-only
// approach in js/settings.js with a backup that:
//
//   1. Runs entirely on the server — the raw data never passes through
//      the browser for the server-side copy.
//   2. AES-GCM encrypts the JSON before writing to Supabase Storage
//      so the backup file at rest is unreadable without the key.
//   3. Logs the backup event with real IP.
//   4. Rate-limited (2/min, 10/hour per user).
//
// The browser-downloadable JSON in settings.js can remain as a
// "quick local copy" option — this function provides the secure
// server-side retained copy.
//
// Required secrets (set via: supabase secrets set KEY=value):
//   BACKUP_ENCRYPTION_KEY — exactly 32 UTF-8 characters (256-bit AES key)
//
// Required storage bucket:
//   Create a PRIVATE bucket named "backups" in Supabase Dashboard →
//   Storage. Do NOT add any public access policies to this bucket.
//
// Deploy: supabase functions deploy create-backup

import { createClient }       from "https://esm.sh/@supabase/supabase-js@2";
import { CORS_HEADERS, json } from "../_shared/cors.ts";
import { requireRole }        from "../_shared/authGuard.ts";
import { checkRateLimit }     from "../_shared/rateLimit.ts";

const SUPABASE_URL     = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ENCRYPTION_KEY   = Deno.env.get("BACKUP_ENCRYPTION_KEY") ?? "";

// All tables to include in the backup. Order matters for restore
// (parents before children).
const BACKUP_TABLES = [
  "branches",
  "roles",
  "permissions",
  "role_permissions",
  "suppliers",
  "employees",
  "user_profiles",
  "customers",
  "vehicles",
  "purchases",
  "purchase_items",
  "sales",
  "payments",
  "payment_history",
  "expenses",
  "expense_categories",
  "service_jobs",
  "service_job_parts",
  "spare_parts",
  "rc_records",
  "inquiries",
  "customer_documents",
  "transfers",
  "settings",
  "activity_logs",
] as const;

// ── AES-GCM encryption ─────────────────────────────────────────────
async function encryptPayload(plaintext: string): Promise<Uint8Array> {
  const keyMaterial = new TextEncoder().encode(
    ENCRYPTION_KEY.padEnd(32, "0").slice(0, 32),
  );

  const key = await crypto.subtle.importKey(
    "raw",
    keyMaterial,
    { name: "AES-GCM" },
    false,
    ["encrypt"],
  );

  const iv        = crypto.getRandomValues(new Uint8Array(12)); // 96-bit IV
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(plaintext),
  );

  // Prepend IV so we can recover it during decryption:
  // [0..11] = IV, [12..] = ciphertext
  const combined = new Uint8Array(iv.byteLength + encrypted.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(encrypted), iv.byteLength);
  return combined;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (req.method !== "POST")   return json({ error: "Method not allowed" }, 405);

  try {
    // ── Auth — Owner only ─────────────────────────────────────────
    const guard = await requireRole(req, ["Owner"]);
    if (!guard.ok) return guard.response;

    // ── Rate limit ────────────────────────────────────────────────
    const rl = await checkRateLimit(guard.callerAuthId, "create-backup");
    if (!rl.allowed) return rl.response;

    // ── Validate encryption key is configured ─────────────────────
    if (ENCRYPTION_KEY.length < 16) {
      console.error("[create-backup] BACKUP_ENCRYPTION_KEY is not set or too short");
      return json(
        { error: "Server backup encryption key is not configured. Contact your developer." },
        500,
      );
    }

    // ── Dump all tables ───────────────────────────────────────────
    const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
    const dump: Record<string, unknown[]> = {};
    const failures: string[] = [];
    let totalRows = 0;

    for (const table of BACKUP_TABLES) {
      const { data, error } = await admin.from(table).select("*");
      if (error) {
        console.warn(`[create-backup] Skipped ${table}:`, error.message);
        failures.push(table);
      } else {
        dump[table] = data ?? [];
        totalRows  += (data ?? []).length;
      }
    }

    // ── Assemble payload ──────────────────────────────────────────
    const payload = JSON.stringify({
      format:       "alfa-green-erp-backup-v2",
      generated_at: new Date().toISOString(),
      source:       "create-backup Edge Function",
      table_count:  Object.keys(dump).length,
      row_count:    totalRows,
      skipped:      failures,
      data:         dump,
    });

    // ── Encrypt ───────────────────────────────────────────────────
    const encrypted = await encryptPayload(payload);

    // ── Upload to private "backups" bucket ────────────────────────
    const dateStr  = new Date().toISOString().slice(0, 10);
    const filename = `backup-${dateStr}-${Date.now()}.bin`;

    const { error: uploadErr } = await admin.storage
      .from("backups")
      .upload(filename, encrypted, {
        contentType: "application/octet-stream",
        upsert:       false,
      });

    if (uploadErr) {
      console.error("[create-backup] Upload error:", uploadErr.message);
      return json(
        { error: `Upload failed: ${uploadErr.message}. Make sure the "backups" bucket exists and is private.` },
        500,
      );
    }

    // ── Log with real IP ──────────────────────────────────────────
    const clientIp =
      req.headers.get("cf-connecting-ip")                      ??
      req.headers.get("x-real-ip")                             ??
      req.headers.get("x-forwarded-for")?.split(",")[0].trim() ??
      null;

    const callerEmail = (await admin.auth.getUser()).data.user?.email;

    await admin.rpc("fn_log_activity_edge", {
      p_user_id:     guard.callerAuthId,
      p_user_email:  callerEmail,
      p_action:      "backup.create",
      p_entity_type: "backup",
      p_entity_id:   null,
      p_description: `Encrypted backup created: ${filename} (${totalRows} rows, ${Object.keys(dump).length} tables)`,
      p_ip:          clientIp,
    }).catch(() => {});

    // ── Record in backup_history ──────────────────────────────────
    await admin.from("backup_history").insert({
      taken_by:      guard.callerAuthId,
      taken_by_name: callerEmail,
      table_count:   Object.keys(dump).length,
      row_count:     totalRows,
      notes:         `Server-side encrypted backup. File: ${filename}. Skipped: ${failures.join(", ") || "none"}.`,
    }).catch(() => {});

    return json({
      success:     true,
      file:        filename,
      table_count: Object.keys(dump).length,
      row_count:   totalRows,
      skipped:     failures,
      note:        "File stored encrypted in the 'backups' Supabase Storage bucket.",
    });
  } catch (err) {
    console.error("[create-backup] Unexpected error:", err);
    return json({ error: err instanceof Error ? err.message : "Unexpected error" }, 500);
  }
});
