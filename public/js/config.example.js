// ═══════════════════════════════════════════════════════════════════
//  config.example.js — TEMPLATE ONLY, do not use this file directly.
//
//  The real js/config.js is no longer needed. Credentials are now
//  served at runtime by the app-config Edge Function.
//
//  The only thing to update is CONFIG_ENDPOINT in supabaseClient.js:
//
//    const CONFIG_ENDPOINT =
//      "https://YOUR-PROJECT-REF.supabase.co/functions/v1/app-config";
//
//  Replace YOUR-PROJECT-REF with your actual Supabase project ref
//  (found at: Supabase Dashboard → Project Settings → General).
//
//  MIGRATION STEPS:
//    1. Deploy the app-config Edge Function:
//         supabase functions deploy app-config
//    2. Update CONFIG_ENDPOINT in js/supabaseClient.js
//    3. Delete js/config.js (or keep as a backup, don't commit it)
//    4. Add js/config.js to .gitignore so it never appears in git again
//    5. Verify login still works — the app now loads config at runtime
//
//  HOW TO ADD .gitignore ENTRY:
//    echo "js/config.js" >> .gitignore
//    git rm --cached js/config.js   # if it's already tracked
//    git commit -m "chore: remove config.js from tracking"
// ═══════════════════════════════════════════════════════════════════
