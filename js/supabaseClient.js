// ═══════════════════════════════════════════════════════════════════
//  SUPABASE CLIENT — Security-hardened version
//
//  STEP 1 (Quick start — works immediately):
//    Fill in your credentials in js/config.js — the app works as-is.
//
//  STEP 2 (After deploying the app-config Edge Function):
//    Set APP_CONFIG_EDGE_FN_URL below to your real function URL.
//    The app will then fetch credentials at runtime and you can
//    remove them from config.js and add it to .gitignore.
// ═══════════════════════════════════════════════════════════════════
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  SUPABASE_URL     as CONFIG_URL,
  SUPABASE_ANON_KEY as CONFIG_KEY,
  APP_CONFIG        as CONFIG_APP,
} from "./config.js";

// ── Optional: Edge Function URL (leave empty to use config.js) ────
// After deploying the app-config Edge Function, paste its URL here:
// e.g. "https://abcdefgh.supabase.co/functions/v1/app-config"
const APP_CONFIG_EDGE_FN_URL = "";

// ── Exported state ─────────────────────────────────────────────────
export let sb         = null;
export let APP_CONFIG = {};
export let configOk   = false;

export const clientReady = (async () => {
  try {
    let supabaseUrl     = CONFIG_URL;
    let supabaseAnonKey = CONFIG_KEY;
    let appConfig       = CONFIG_APP;

    // If Edge Function URL is set, try to fetch config from there
    if (APP_CONFIG_EDGE_FN_URL) {
      try {
        const res = await fetch(APP_CONFIG_EDGE_FN_URL, {
          signal: AbortSignal.timeout(8000),
        });
        if (res.ok) {
          const data  = await res.json();
          supabaseUrl     = data.supabaseUrl     || supabaseUrl;
          supabaseAnonKey = data.supabaseAnonKey || supabaseAnonKey;
          appConfig       = data.appConfig       || appConfig;
        }
      } catch (fetchErr) {
        // Edge Function unavailable — fall back to config.js silently
        console.warn("[supabaseClient] app-config fetch failed, using config.js:", fetchErr.message);
      }
    }

    if (!supabaseUrl || supabaseUrl.includes("YOUR-PROJECT-REF")) {
      throw new Error(
        "SUPABASE_URL is not set. Open js/config.js and replace YOUR-PROJECT-REF with your real Supabase project ref."
      );
    }
    if (!supabaseAnonKey || supabaseAnonKey.includes("YOUR-SUPABASE")) {
      throw new Error(
        "SUPABASE_ANON_KEY is not set. Open js/config.js and paste your real anon key."
      );
    }

    sb = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession:     true,
        autoRefreshToken:   true,
        detectSessionInUrl: true,
      },
    });

    APP_CONFIG = appConfig;
    configOk   = true;
  } catch (err) {
    console.error(
      "[supabaseClient] Setup error:", err.message,
      "\nOpen js/config.js and fill in your Supabase URL and anon key."
    );
    configOk = false;
  }
})();
