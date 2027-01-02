# Alfa Green ERP V2 — staged rollout
Status: the V2 baseline is live; the direct staff login upgrade is staged for review. Legacy desks remain available during migration. Keep the live K40 connector and historical data unchanged.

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
- Team Access → Employee logins & passwords (Owner or global Admin) proposes lowercase name-based ERP aliases using gmail.com. These are internal names, not Gmail mailboxes. It skips placeholder identities, canonical collisions, unrelated existing and privileged accounts. A new staff-only account is immediately active and receives a unique generated 24-character lowercase password. No account activation page, waiting or mandatory first-login step. Owner/Admin may explicitly reset a selected active staff-only login (revokes all sessions) or enable an expired pending staff login with fresh credentials; no bulk reset of existing active accounts.
- For already prepared staff-only accounts, a transactional idempotent startup migration checks active employee and branch, staff_self role, no business grants, matching account linkage, valid unexpired invitation and known identity. It takes a private transactional rollback snapshot of only the changed login rows, enables the user/profile and bcrypt-wraps the existing high-entropy code digest without reading plaintext, revokes no unrelated credentials and removes the invitation. First successful normal V2 login transparently upgrades the stored hash to standard bcrypt. Expired or unsafe invitations remain locked for reviewed reissue. No existing head or already-active password is overwritten. The rollback snapshot contains only prior hashed values and references, is DB-admin-only, and must not be exported/shared; remove it under a reviewed retention policy after rollout acceptance.
- Staff sign in directly and may optionally change the password in My staff profile. Self-change requires current password, a different permanent password of at least eight characters (12+ recommended), blocks common trivial choices and name/login reuse, is rate-limited, and revokes all sessions. Privileged password policies are unchanged. Share generated credentials directly with each intended employee only; never publish passwords or use actual Gmail passwords.
- Actual payroll, attendance and all other business data remain unchanged. The isolated MariaDB test verifies old credentials survive the migration, immediately active new accounts, reset invalidates sessions, own password change (8 characters), private reports and salary, and access denial.

## Staff direct-login acceptance workflow
1. Owner/Admin opens Employees → selected employee → Access or Team Access → Employee logins & passwords. New staff-only logins are immediately active; existing active staff passwords remain unchanged unless an explicit individual reset is confirmed.
2. Existing prepared staff with a valid assigned password simply use normal /v2/login. No activation page is required. If a prior invitation had expired or is misconfigured, administrator reviews it and issues a fresh password only for correctly linked staff.
3. Verify the employee lands on My staff profile and sees their own attendance, tasks, leave and salary history. Optional change password is available; it signs out all sessions. Verify other employees and business pages are denied.
4. CI uses only isolated MariaDB and synthetic desktop/mobile browser fixtures; real attendance, payroll, and in-person staff verification are separate.
5. Back up production and validate health marker staffOnboarding:4, then confirm actual account counts, mappings and K40 heartbeat. No fictional salary or attendance entries.

## Architecture review
The current code is a transitional architecture, not two separate ERP systems: React handles V2 UI, Express owns shared authentication, authorization and transaction validation, MariaDB remains the data source, and the LAN connector synchronizes K40 punches over HTTPS. Legacy HTML desks coexist until their operations are replaced by native React routes. The central server still contains legacy generic CRUD/route code, making authorization regression tests and gradual modularization important. Avoid rebuilding the database or switching device protocols. Next work: migrate remaining desk forms and role routes, contract-test native clients, document authorized payroll and accounting reconciliation, backup/restore, and pilot real workflow with each role. No e-mail mailbox, billing, or production payment transfer is part of this release.


### Unified employee directory and access control

Use Employees → Access control, or the Access tab in an employee profile. Create the login directly for an identified active employee; reset a selected ordinary employee login if needed. No existing-account linking form remains. The older Team Access and employee-access.html locations forward to the unified page. Showroom sign-in links to the ERP staff sign-in at /v2/login.

Owner/Admin can select multiple operational roles using checkboxes. Branch Manager takes primary-role precedence, followed by Accountant, Sales Executive, Service Advisor, and Purchasing; additional roles contribute their allowed permissions. Staff Self Service and Admin must be assigned alone. Only the Owner can grant or edit Admin; Owner accounts and the acting account cannot be edited using this screen. Branch scope is unchanged, role changes are audited, and existing V2 sessions are revoked. Existing roles and passwords are not changed by deploying this feature. Review role combinations before granting them; legacy modules still use primary-role checks for certain actions.


### Repairing prepared accounts
If the employee profile was activated independently while the corresponding login remains disabled, the old migration could leave the record in Linked Review. The current migration recovers only valid, unexpired, uniquely linked staff-only invitations with matching branch/email and zero business grants, preserving the original assigned password. Enabled-user credentials are never replaced automatically: the owner/admin may explicitly reset an eligible ordinary employee login with a stale setup record. Elevated roles, ambiguous links, expired invitations and missing branch configuration are held for separate review; pending invitations cannot have roles edited before recovery. Confirm the real roster status after deployment, then test one employee login with their private assigned credentials.

Owner/Admin may explicitly select ordinary staff accounts and bulk-reset their passwords. The backend validates each candidate under an employee lock, rejects any elevated or operational account in the bulk path, and commits atomically. The one-time credential list is displayed only to the administrator for private distribution. Existing passwords and V2 sessions become invalid; business records and roles are unchanged.
