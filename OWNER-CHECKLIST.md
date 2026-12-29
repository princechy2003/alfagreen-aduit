# Alfa Green • Itahari pilot checklist

Use this list for the first showroom and one independent dealer. Keep fingerprint and camera attendance paused until the later hardware pilot.

## 1. Decisions and data for the owner

| Done | Action | Evidence to have ready |
| --- | --- | --- |
| ☐ | Confirm the importer and Itahari showroom are separate locations | List of company branches, independent dealers and people authorised to receive vehicles |
| ☐ | Give every staff member an individual account | Name, work email, branch, role, department, reporting manager, workdays and shift |
| ☐ | Assign at least two people to cash controls | Named collector, accountant or manager, independent reviewer and owner for reversal decisions |
| ☐ | Count each vehicle by location | Chassis, motor, battery, model, landed cost, supplier invoice and current custody. Count transit stock once |
| ☐ | Confirm agreements with the pilot dealer | Credit ceiling, due dates, deposits, consignment inventory, open damage cases and signed dealer balance |
| ☐ | Agree on the opening date and figures | Opening cash count, bank and QR settlement statements, customer dues, dealer dues, unpaid expenses and outstanding cheques |
| ☐ | Confirm reporting dates and records | Exact start and end dates in Gregorian calendar for each fiscal year, legacy receipts and invoice numbering to retain |
| ☐ | Decide who may download reports and who retains backups | Private hosting storage, encrypted off-site copy and owner-approved retention policy |

Keep credentials, customer data, banking records and fingerprint files out of chat and GitHub. Enter business data through authorised accounts after the deployment is verified.

## 2. Acceptance test with the owner and accountant

- [ ] Test with sample data in an isolated environment. Sign in as each role and check a second branch and dealer cannot see the first one's data.
- [ ] Register a central vehicle, dispatch to Itahari, confirm receipt and check the chassis exists at one location. Check this internal transfer does not count as revenue.
- [ ] Assign a staff task, submit work, return it for revision, approve it and review a leave request.
- [ ] In Finance desk select Itahari and open the register with NPR 10,000. In Payments collect NPR 70,000 cash and NPR 30,000 by QR on a NPR 500,000 sale. Give the customer both receipts. Expect sales of NPR 500,000, collections of NPR 100,000 and dues of NPR 400,000.
- [ ] A second person compares each receipt with the cash count or bank statement and records the verification reference. Confirm a duplicated QR reference is rejected.
- [ ] Submit NPR 2,000 of expenses, attach the receipt and have a second person approve. Record NPR 2,000 in cash paid out only if actually paid from the till. Deposit NPR 50,000. Expected closing cash is NPR 28,000. A count of NPR 27,500 must show NPR 500 short. Investigate and document before signing.
- [ ] Check that pending expenses are excluded and that correcting an incorrect receipt requires a separate owner decision. Reversals post to the currently open day. Keep the original receipt.
- [ ] Compare wholesale and retail reports separately. Test credit limit rejection, a damaged unit and a consignment sale. Never treat a paid return as an automatic refund.
- [ ] Reconcile one full working day alongside the paper register. Independently compare numbered receipts, deliveries and customer confirmations to find payments never entered in the system.
- [ ] Test the installed desktop build and actual Android phone, including sign-in, printing and logout. Record the Android source repository or build location if a native APK is required.

## 3. Attendance later

- [ ] Identify the device to use as the single shared browser. Plan staff sign-out between users and a private place to take a photo. Agree on notice, access and retention with staff.
- [ ] On that device the owner or admin selects Staff desk → Assign this browser. The assignment covers the entire company. Clearing the browser profile requires re-enrollment. Replacement revokes the prior browser. This is a browser credential, not hardware identification.
- [ ] Before enabling camera capture, test a second browser is refused and the designated browser can submit a photo for the signed-in employee. Arrange alternative attendance for camera failures. The current photo access window is seven days. Backups need their own deletion policy.
- [ ] For the Itahari ZKTeco K40 Pro, confirm the clock is set to Nepal time. Collect photos of Communication, Ethernet and Cloud Server or ADMS menus with passwords, keys and QR codes hidden. Record whether a PC can run a connector on the same local network. Do not expose the terminal to the public internet.
- [ ] Prepare a private list mapping each terminal PIN to one ERP account. Get a redacted export with two test punches, including the direction flag and timestamp. Never transfer fingerprint templates.
- [ ] Test duplicate punches, offline catch-up, missed exits and employee mapping with two volunteers before relying on device data. Automatic K40 sync remains a separate integration.

## 4. Technical release checklist

- [ ] Verify the current production branch and review migrations. Use the existing production database upgrade path. Never execute the original schema.sql against a live database.
- [ ] Back up MariaDB and uploads together during a quiet write window. Run scripts/backup-operations.sh from a private checkout containing the matching server/uploads directory. It needs ALFA_DB_NAME, ALFA_DB_CNF pointing to a private MariaDB client file and ALFA_BACKUP_DIR outside all web roots. The script is separate from the public/server FTP deployment. Keep its outputs private. Configure scheduling and removal of old snapshots separately.
- [ ] Verify SHA256SUMS. Restore the SQL dump into an empty, isolated MariaDB database under a separate account. Extract uploads to a private staging folder. Compare records, attachments, triggers, inventory and payment totals. Keep the previous app version for rollback.
- [ ] Leave STAFF_CAMERA unset and K40_BRANCH and K40_USERS unconfigured for the initial pilot. Confirm the application has a working production secret and that setup credentials have been replaced.
- [ ] After release check /api/health for JSON with ok true and release operations-3. Verify sign-in, roles, receipts, uploads and balances before opening live collections. Pause writes and investigate any mismatch before expanding.
