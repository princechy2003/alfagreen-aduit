# Alfa Green ERP V2 — staged rollout
Status: the V2 baseline is live; the staff onboarding upgrade is staged for review. Legacy desks remain available during migration. Keep the live K40 connector and historical data unchanged.

## Architecture
React + Vite, TypeScript feature components, Express API, existing MariaDB. V2 uses /v2/ and shared authentication and validated transaction endpoints. The existing HTML desks remain available for workflows not migrated. All monetary records are internal receipts, not tax invoices. No new production database, credentials or employee records are created by the build.

## Build and test
Use an isolated checkout and database (not a production connection).
```sh
npm ci --prefix client --ignore-scripts
npm run typecheck --prefix client
npm run build:v2 --prefix client
node --test server/*.test.js
node scripts/stage-v2.mjs
```
Start the existing Express service with staging configuration; open /v2/ on that staging host. Test browser using Python Playwright and Chrome with CHROME_BIN set; scripts/v2-browser-check.py uses synthetic HTTP responses. GitHub preview checks produce a compiled preview artifact and synthetic screenshots; they do not deploy. The proposed production workflow builds and copies the versioned /v2/ assets before FTPS upload, but runs only on main or explicit dispatch. Do not merge or dispatch just to preview; back up and validate production first.

## Phases and remaining acceptance
1. Unified responsive React shell, native routes and legacy fallback. Migrate remaining forms and dealer self-service; test production-like browser sessions.
2. Staff directory, search, new employee, edit, detail profile, linked login and fingerprint history. Confirm actual roster, employee codes, positions, branch IDs, contact data. Private salary agreements and payments are implemented; real salary records and private documents remain pending. Never invent missing data.
3. Existing K40 reports, punch exceptions, daily/monthly/annual summary, CSV, task and leave workflow. Validate actual punches and working hours (08:00–17:30, Sunday–Friday, 60 min break, 75 min grace), review unresolved PINs, heartbeat, offline recovery and holidays. Camera is restricted to one owner/admin-assigned device by existing controls; no new activation or payroll.
4. UI permissions, server branch and self scope, existing-account link. Audit active branch assignments before rolling out fail-closed missing-branch rules. Do not change passwords or grant roles automatically. Test all role accounts.
5. Importer shipment preview/post, stock and transfer pages. Pilot full import through head warehouse to branch receipt; reconcile physical chassis, cost and custody.
6. Dealer statements, allocation, flexible terms, payments and annual period totals. Pilot independent dealer access; dealer-to-dealer transfers prohibited; remaining dealer portal actions legacy.
7. Collection, internal receipts, independent verification, register open/close/sign and review. Confirm real payment references, cash count and approvals in staging; reversal initiation and expense filing retain legacy workflows.
8. Role-scoped dashboard and attendance/dealer/finance reports. Add consolidated annual and Nepali fiscal-year statements after data reconciliation; wholesale vs dealer retail must not be double counted.
9. Employee import preview is dry run (100 rows, JSON); add reviewed import commit, additional templates, migration counts and duplicate checks for inventory/dealers/finance. No real-data bulk writes yet.
10. Access hardening, audit checks, local and CI regression. Backup production securely, verify restore separately, rotate exposed connector credentials safely, establish recovery and incident runbook; confirm all role and branch assignments. No backup or restore claim until performed.
11. Existing Android and desktop remain untouched; test their authentication, route compatibility, release packaging, device enrollment and upgrade path before switching endpoint.

## Rollout gate
- [ ] Green CI and isolated MariaDB smoke test; authenticated sessions for each role.
- [ ] Owner confirms roster/PINs and missing branch accounts; compare attendance to K40 logs.
- [ ] Owner confirms inventory, dealer balances and cash reconciliation with actual records.
- [ ] Backup and tested restore; versioned release; validate connector remains operational.
- [ ] Owner approves main merge and deployment explicitly after staging review. Keep legacy routes and rollback assets.

## Staff private portal and login provisioning
- Non-head accounts land on /v2/my-profile, not the head dashboard or employee directory. Authorized business responsibilities remain permission-gated. Profiles are resolved from the authenticated employee link, with branch and active-employment checks. Owner/Admin manage salary, branch managers retain work/attendance scope without access to other employees' salary. Legacy generic employee queries reject private fields for branch managers; new salary tables are not available through generic CRUD.
- Private profile shows own basic employment details, dated fingerprint check-in/out, review status, work hours and salary/payment history. Salary agreements are effective-month records; monthly dues must be confirmed manually; actual payments are append-only, transaction-locked and capped at the confirmed outstanding balance. Payment records do not move money, infer salary deductions or create statutory payroll/tax records. Existing employee.salary is shown only as unconfirmed legacy data.
- V2 sessions expire after eight hours, are tab-scoped and revocable at server logout/reset. The login interface rate-limits attempts locally; production reverse-proxy rate limiting, TLS and signed-in security review remain required. Legacy clients retain their existing session behavior and cannot use the new private salary endpoints without V2 sign-in.
- Team Access → Employee login & activation (Owner or global Admin) reads the live roster, proposes lower-case name-based ERP aliases at gmail.com, skips existing links, matching existing accounts, ambiguous/placeholder identities and inactive staff. Owner or global Admin may create all ready locked accounts (up to 50), or issue/reissue a setup password for a specific employee from their Access tab. Existing active accounts cannot be reset by this workflow. Aliases are internal ERP usernames only; they are not verified or created Gmail mailboxes. Do not send any email or account-recovery message to these aliases. Check Gmail canonical collisions (dots, plus tags and googlemail.com). Existing passwords are preserved. Owner/Admin privately issues one-time 24-character lowercase temporary setup passwords (48h expiry; hashed in DB); staff enter the ERP username and setup password at the normal /v2/login form (or First-time staff setup), then choose a different 8+ character permanent password (12+ recommended; common trivial choices rejected; existing privileged role password policies unchanged). The temporary password never grants a business-data session. The employee is signed in only after successful activation and normal authentication. Existing privileged roles and permanent passwords remain untouched. Do not use predictable name-only passwords or put credentials/codes in GitHub, shared files or project notes.
- Existing real payroll balances and actual staff identity/role data must be verified before live provisioning. New tables and role creation are additive, not a migration of attendance or historical payments. The CI smoke test runs against a separate empty MariaDB, verifies login/provisioning/activation, private records, payment cap and logout. Never run it against live data.

## Staff onboarding acceptance workflow
1. Owner or global Admin opens Employees → selected employee → Access or Team Access → Employee login & activation. Confirm the identity and branch. Issue a temporary password for an unlinked active employee or reissue for a pending staff login. The prior password is invalid immediately after successful reissue. Copy it privately; it is displayed only once in that response.
2. Employee opens /v2/login, uses the Gmail-format **ERP-only** username and the temporary password, sets a private permanent password, then opens My staff profile. A wrong/expired setup password does not obtain a session. Do not use the employee's actual Gmail password. 
3. Check the employee sees only personal profile, attendance, salary history and assigned tasks/leave. Verify denied access to other employees, business desks and legacy staff login. Confirm the account appears active in admin plan. Reissuing an active account is not allowed through onboarding.
4. Integration test uses an isolated empty MariaDB container: create admin/employee fixtures, issue/reissue codes, verify no token before activation, activate, receive deduplicated K40 events, inspect own attendance and annual report, task review, leave approval, confirm salary due and cap simultaneous payments, verify unauthorized reads and inactive employee denial, logout. Browser smoke uses synthetic data and verifies desktop/mobile access and actual UI transitions; neither test changes production.
5. Real-life pilot remains separate: selected employee enters their own credentials, confirms own attendance and salary history (when actual salary is recorded), and owner checks the device connector heartbeat. Do not create fictional production salary or attendance records.

## Architecture review
The current code is a transitional architecture, not two separate ERP systems: React handles V2 UI, Express owns shared authentication, authorization and transaction validation, MariaDB remains the data source, and the LAN connector synchronizes K40 punches over HTTPS. Legacy HTML desks coexist until their operations are replaced by native React routes. The central server still contains legacy generic CRUD/route code, making authorization regression tests and gradual modularization important. Avoid rebuilding the database or switching device protocols. Next work: migrate remaining desk forms and role routes, contract-test native clients, document authorized payroll and accounting reconciliation, backup/restore, and pilot real workflow with each role. No e-mail mailbox, billing, or production payment transfer is part of this release.
