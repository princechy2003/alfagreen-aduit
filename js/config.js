// ═══════════════════════════════════════════════════════════════════
//  CONFIG — Supabase project credentials
//  Phase 1: single admin, single branch.
//
//  In production, don't hardcode these in source control. Options:
//   1) Simple static hosting: keep this file out of git and inject
//      values at deploy time (e.g. via a build step / CI secret).
//   2) If served through a small server, expose them via a
//      `/config.json` endpoint fetched at runtime instead.
//  The ANON key is safe to ship to the browser as long as Row Level
//  Security (see sql/schema.sql) is enabled on every table — it is
//  NOT a secret admin key.
// ═══════════════════════════════════════════════════════════════════
export const SUPABASE_URL = "https://uzdeynarqyberrgdmzrl.supabase.co";
export const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InV6ZGV5bmFycXliZXJyZ2RtenJsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODY1MzI3NDIsImV4cCI6MjEwMjEwODc0Mn0.OJlc5SUxhyeLn-oOcWng5fWtkdO-hpxFyfklmxskqzE";

// ⚠️ Common mistake: only replace the text BETWEEN the existing double
// quotes above. Don't paste a value that already has its own quote
// marks around it (e.g. don't turn "..." into ""https://...""). If the
// login screen shows "Setup needed" or nothing happens when you click
// Sign in, this is almost always the cause — check the browser console
// (F12 → Console) for the exact error.

export const APP_CONFIG = {
  companyName: "Alfa Green",
  appName: "EV Showroom ERP",
  lowStockThreshold: 3,
  currency: "NPR",
  currencySymbol: "Rs. ",
};
