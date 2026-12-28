# Central warehouse pilot

Use a staging clone of the ERP database with a tested backup. Apply the patch from the repository root with `git apply --check AlfaGreen.patch` followed by `git apply AlfaGreen.patch`. Keep the work off main because pushes to main deploy automatically.

1. Check for open transfers. Resolve old pending, approved and in-transit records with the current application before cutover. This pilot has no legacy approval, cancellation, vehicle deletion or sale void action.
2. On the selected staging database run only `server/warehouse.sql`. Never reimport schema.sql over existing records because it drops the database. Verify the central_warehouse ID, active destination and existing triggers trg_transfers_ai and trg_transfers_au. Existing vehicles stay in their original locations.
3. Use an Owner login and separate Branch Manager logins with stock permission assigned to Itahari and a second branch. Unassigned branch managers lose access until assigned. Use company branches only. Review existing purchase approvals separately as they can still create branch stock.
4. Register a unique test chassis in Vehicle Stock as Owner. Dispatch to Itahari. Verify the chassis cannot be sold or dispatched again. Verify another branch cannot receive it. Open Stock Transfers as Itahari manager, check the physical chassis and confirm receipt. Verify one available vehicle at Itahari and two movement events in Activity Log. Repeat receipt from a stale tab and expect refusal.
5. Run `node --test server/dispatch.test.js` on Node 24. The SQLite fixture simulates triggers. Test simultaneous dispatch and sale requests against MariaDB before live use. Verify existing sales, spreadsheet imports and role permissions in staging.
6. Roll back by stopping writes, reconciling any movements and restoring the matching pre-pilot database and application together. Keep an export of intervening records for reconciliation.
