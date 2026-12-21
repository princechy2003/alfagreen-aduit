// supabase/functions/app-config/index.ts
//
// Serves the Supabase URL and anon key to the browser at runtime,
// so js/config.js no longer needs to contain credentials and can be
// removed from source control entirely.
//
// The anon key is INTENTIONALLY public — it is safe to serve here
// because every table has Row Level Security. This function merely
// keeps credentials out of git history and build artifacts.
//
// This function requires NO authentication (the browser needs these
// values before it can authenticate). It exposes only the anon key,
// never the service-role key.
//
// Deploy: supabase functions deploy app-config
// No extra secrets needed — SUPABASE_URL and SUPABASE_ANON_KEY are
// auto-injected by Supabase for every deployed function.

import { CORS_HEADERS } from "../_shared/cors.ts";

const SUPABASE_URL      = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

// App-level settings that were previously hardcoded in config.js.
// Change these here rather than in client-side code.
const APP_CONFIG = {
  companyName:       "Alfa Green",
  appName:           "EV Showroom ERP",
  lowStockThreshold: 3,
  currency:          "NPR",
  currencySymbol:    "Rs. ",
};

Deno.serve((_req) => {
  if (_req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });

  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    return new Response(
      JSON.stringify({ error: "Server configuration error" }),
      { status: 500, headers: { "Content-Type": "application/json" } },
    );
  }

  const payload = JSON.stringify({
    supabaseUrl:      SUPABASE_URL,
    supabaseAnonKey:  SUPABASE_ANON_KEY,
    appConfig:        APP_CONFIG,
  });

  return new Response(payload, {
    status: 200,
    headers: {
      ...CORS_HEADERS,
      "Content-Type":  "application/json",
      // Cache for 1 hour — the values don't change frequently.
      // The browser re-fetches on next hard reload.
      "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
    },
  });
});
