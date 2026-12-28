# Central warehouse pilot

Use a staging clone of the ERP database with a tested backup. Apply the patch from the repository root with `git apply --check AlfaGreen.patch` followed by `git apply AlfaGreen.patch`. Keep the work off main because pushes to main deploy automatically.

1. Check for open transfers. Resolve old pending, approved and in-transit records with the current application before cutover. This pilot has no legacy approval, cancellation, vehicle deletion or sale void action.
2. On the selected staging database run only `server/warehouse.sql`. Never reimport schema.sql over existing records because it drops the database. Verify the central_warehouse ID, active destination and existing triggers trg_transfers_ai and trg_transfers_au. Existing vehicles stay in their original locations.
3. Use an Owner login and separate Branch Manager logins with stock permission assigned to Itahari and a second branch. Unassigned branch managers lose access until assigned. Use company branches only. Review existing purchase approvals separately as they can still create branch stock.
4. Register a unique test chassis in Vehicle Stock as Owner. Dispatch to Itahari. Verify the chassis cannot be sold or dispatched again. Verify another branch cannot receive it. Open Stock Transfers as Itahari manager, check the physical chassis and confirm receipt. Verify one available vehicle at Itahari and two movement events in Activity Log. Repeat receipt from a stale tab and expect refusal.
5. Run `node --test server/dispatch.test.js` on Node 24. The SQLite fixture simulates triggers. Test simultaneous dispatch and sale requests against MariaDB before live use. Verify existing sales, spreadsheet imports and role permissions in staging.
6. Roll back by stopping writes, reconciling any movements and restoring the matching pre-pilot database and application together. Keep an export of intervening records for reconciliation.

## Shipment registration

Apply server/imports.sql after server/warehouse.sql on staging, including new installations. Both scripts are additive. The importer uses the Owner account. Add an active company in Suppliers, then select All branches or Central warehouse on Dashboard and open Register received shipment. Use a unique batch and supplier invoice. Enter the actual exchange rate in NPR per invoice currency unit (1 for NPR). Enter only charges to include in acquisition cost. Charges are allocated by invoice value using cumulative paisa rounding. Review all rows before confirming.

Use this workflow once for received vehicles. Do not also approve the same units through Purchases or reimport them from a spreadsheet. Set retail selling prices separately before sale. Shipment registration creates stock and an audit record, without creating a payable or posting a journal. The dashboard shows the latest 20 shipments. Use a full database backup before rollout. The application export is not a full restore mechanism.

Run node --test server/*.test.js with Node 24. Verify a two-unit import on MariaDB, duplicate rejection, dashboard history, destination receipt and manager cost restrictions before release.

## Independent dealers

Apply server/dealers.sql after the warehouse and imports migrations on a backed-up staging database. Compare the vehicles.status enum with schema.sql before applying the ALTER. This change may lock the vehicle table. Use a full database backup for recovery. The owner export excludes dealer password hashes.

Open Dealer network from the owner dashboard. Register each independent business separately, communicate its credentials securely, then select the dealer and Apply. Dispatch an available central vehicle with its agreed NPR wholesale price. Full payment requires the full amount and receipt. Partial requires a positive deposit, receipt and due date. Credit requires a due date. Consignment starts without payment and becomes due on resale. Payments are recorded by the owner with unique receipt references. These are operational records and do not post accounting journals.

Dealers sign in at /dealers.html with separate accounts. Confirm physical receipt, then enter the retail invoice and amount on sale. Test a second business for isolation and suspend a session to verify revocation. The issuer can record subsequent payments even for suspended dealers. Test in staging before use with real credentials. Dealer password self-service, returns, cancellations and corrections are outside this pilot.

Reports default to the current Nepal-local Gregorian calendar year. Apply inclusive start and end dates for a different financial period. Events use server dates in Nepal time. Ordinary wholesale counts on receipt, consignment on resale. Retail sales and cash collections are separate. Advance payments appear immediately in collections. Current outstanding balances start when wholesale is recognized. Stock and dues always show current values. No historical backfill is included.

Run node --test server/*.test.js on Node 24. Verify login, parallel payments, duplicate invoices, rollback, printing, and the migration on MariaDB and a mobile browser before rollout.
