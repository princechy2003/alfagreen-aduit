# Alfa Green ERP — Upgrade Plan

## Current state
- Backend: Node.js + Express + MariaDB/MySQL, JWT auth, RBAC, generic CRUD, cPanel Passenger.
- Frontend: `public/` vanilla JS SPA (feature complete), plus `client/` React skeleton (placeholders only).
- Mobile: none. Web app works on phone browsers but is not installable.

## Goals
1. Make the app installable on phones (PWA + APK).
2. Keep all business logic on the server (no client-side data loss).
3. Improve offline resilience for read-only views.

## Upgrade phases (priority order)

### Phase 1 (DONE) — Progressive Web App
- Add `manifest.webmanifest`, `icon.svg`, service worker `sw.js`.
- Register manifest + SW in `public/index.html`; add theme color and apple meta tags.
- Cache app shell; never cache `/api/` or `/uploads/`.
- Result: installable from browser; Android APK wrapper (Capacitor) built.

### Phase 2 — Complete React client migration
- Replace placeholder pages in `client/src/pages` with real modules ported from `public/js`.
- Switch data layer to `client/src/api.js` (already wired).
- Build with Vite; deploy `client/dist` instead of `public/`.

### Phase 3 — Offline + sync
- Cache last-read lists in IndexedDB.
- Queue writes when offline; replay on reconnect.
- Show offline banner.

### Phase 4 — Push notifications
- Web Push for follow-ups, low stock, RC pending.
- Requires service worker push handler and VAPID keys on server.

### Phase 5 — Native polish
- Camera for document capture, barcode scan for chassis.
- Biometric login on APK.

## Top requirement implemented now
Phase 1 (PWA) — see files above. APK built: `AlfaGreenERP.apk` (debug, WebView -> production URL).

## APK build
- Project: `mobile/` (Capacitor).
- Build: `cd mobile/android && ./gradlew assembleDebug`.
- Output: `mobile/android/app/build/outputs/apk/debug/app-debug.apk`.
- The APK loads https://alfa.jagannathconstructionnepal.com/ in a WebView. Internet required.