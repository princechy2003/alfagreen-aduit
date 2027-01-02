# Alfa Green — core ERP launch

Start at the main ERP URL. V2 is the default React application; Legacy is not the daily workflow. Advanced operations remain available to authorized roles.

## First-day setup

1. Owner/Admin: review Employees, Access and roles. Issue unique temporary passwords only to the people who need them; never share a common password.
2. Review employee IDs, branch, shift/attendance, salary terms and employee access. Do not invent salaries or payment history.
3. Stock: reconcile each chassis number to actual inventory, branch, vehicle model and status. Sales: select the vehicle and customer, record sale, internal cash receipt/payment and RC status. This ERP is not statutory billing software.
4. Spare parts: register name, number, branch, unit cost and selling price; record initial quantities as a receiving/purchase or documented adjustment with a reference. Don't directly set stock quantities.
5. Service center: Receive machine → enter customer, phone, model and registration/chassis/serial, technician, issue and labour → Create job. Use a stock part to deduct stock automatically. For an outside purchase, record supplier, quantity, actual total purchase amount and separately the customer charge. Do not also deduct showroom stock for an outside purchase. Complete jobs when finished. This records service charges, not payment collection or tax invoices.
6. Open actual staff accounts with permission, verify individual profile and personal salary visibility. Perform the first real sale/service intake only with correct data.

## Enrolling a new fingerprint (owner or admin)

1. On the K40 at Itahari, enroll the employee with a unique user ID/PIN. Check that it is not already assigned to another person.
2. Ask the employee to make a real check-in punch. Keep the Windows connector running and connected to the same network as the device; it polls about every five minutes.
3. Sign in as owner/admin and open Attendance. Refresh device feed; choose the detected unlinked PIN under Create employee and link new PIN. Enter full name and the correct effective date (Gregorian YYYY-MM-DD), confirm once.
4. If an employee already exists, use Assign existing employee instead. This preserves all historical mappings and avoids duplicate employee records. Never reuse an existing PIN for a different person.
5. Check the matching report date, employee name and actual punch. A single check-in remains missing checkout; do not manufacture a second punch.
6. Open Employees → Access. Create a login when needed, verify role boxes and issue the generated credentials privately. Add actual salary/department/contact details separately.

The ERP receives attendance events, not fingerprint images/templates. If no PIN appears, verify the employee scanned and the connector heartbeat is online. Confirm the connector log reports an upload; do not expose its ERP token.

## Mobile and desktop

Open the official HTTPS URL in a supported browser. On Android choose Install app or Add to home screen in Chrome. iPhone: Safari Share → Add to Home Screen. Windows: Chrome or Edge menu → Install this site as an app. The online app uses the same ERP database and account. Internet is required; offline submissions are not accepted. A packaged native APK and a new signed desktop installer require a separate device/build verification.
