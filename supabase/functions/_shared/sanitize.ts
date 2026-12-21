// supabase/functions/_shared/sanitize.ts
//
// Input sanitization used by every Edge Function before any DB write.
// Strips unknown keys, trims strings, enforces type and length limits.

// ── Allowed columns per table ─────────────────────────────────────
const ALLOWED_KEYS: Record<string, string[]> = {
  sales: [
    "vehicle_id", "customer_id", "sale_price", "payment_mode",
    "notes", "branch_id", "salesperson", "created_by",
  ],
  expenses: [
    "category_id", "amount", "description", "receipt_url",
    "branch_id", "expense_date", "created_by", "created_by_name",
    "vendor_name", "reference_number",
  ],
  vehicles: [
    "chassis_number", "model", "variant", "color", "year",
    "purchase_price", "selling_price", "status", "branch_id", "notes",
  ],
  employees: [
    "full_name", "email", "phone", "address", "department",
    "designation", "joining_date", "salary", "status", "branch_id",
    "citizenship_number", "pan_number", "notes",
  ],
  customers: [
    "full_name", "phone", "email", "address", "notes", "branch_id",
  ],
  purchases: [
    "supplier_id", "purchase_number", "purchase_date", "expected_delivery_date",
    "status", "approval_status", "notes", "branch_id", "created_by",
  ],
};

const MAX_STRING_LENGTH = 2000;

// ── Public helpers ────────────────────────────────────────────────

/**
 * Remove unknown keys and trim all string values.
 * Always call this before inserting browser-supplied data.
 */
export function sanitize(
  input: Record<string, unknown>,
  table: string,
): Record<string, unknown> {
  const allowed = ALLOWED_KEYS[table];
  if (!allowed) throw new Error(`No sanitization rule defined for table: ${table}`);

  return Object.fromEntries(
    Object.entries(input)
      .filter(([k]) => allowed.includes(k))
      .map(([k, v]) => [k, sanitizeValue(v)]),
  );
}

/** Sanitize an individual value: trim strings, leave numbers/booleans/null as-is. */
function sanitizeValue(v: unknown): unknown {
  if (v === null || v === undefined) return null;
  if (typeof v === "string") return v.trim().slice(0, MAX_STRING_LENGTH);
  if (typeof v === "number" || typeof v === "boolean") return v;
  // Reject objects/arrays — callers should pass flat values only
  return null;
}

/** Assert a value is a positive finite number; throws with a user-facing message. */
export function assertPositiveNumber(val: unknown, label: string): number {
  const n = Number(val);
  if (!isFinite(n) || n <= 0) throw new Error(`${label} must be a positive number`);
  return n;
}

/** Assert a value is in an allowed set; throws with a user-facing message. */
export function assertEnum(val: unknown, allowed: string[], label: string): string {
  if (!allowed.includes(String(val))) {
    throw new Error(`${label} must be one of: ${allowed.join(", ")}`);
  }
  return String(val);
}

/** Assert a value is a non-empty string UUID (rough check). */
export function assertUuid(val: unknown, label: string): string {
  const s = String(val ?? "").trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) {
    throw new Error(`${label} must be a valid UUID`);
  }
  return s;
}

/** Assert a value is a non-empty string. */
export function assertString(val: unknown, label: string, maxLen = MAX_STRING_LENGTH): string {
  const s = String(val ?? "").trim();
  if (!s) throw new Error(`${label} is required`);
  if (s.length > maxLen) throw new Error(`${label} must be at most ${maxLen} characters`);
  return s;
}

/** ISO date string (YYYY-MM-DD) validator. */
export function assertISODate(val: unknown, label: string): string {
  const s = String(val ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new Error(`${label} must be a date in YYYY-MM-DD format`);
  return s;
}
