# Itahari attendance connector

Polls the K40 Pro at 192.168.15.220 port 4370 every five minutes using pyzk 0.9, independent of the desktop app database. Keep DHCP and reserve that address. Use a private office network. Never forward this port. Firmware compatibility requires a real probe. If the desktop app holds the device session, disconnect its session temporarily for testing. Do not clear records. The worker calls serial and attendance reads only and never uploads fingerprints.

## Laptop test before deployment

Download this branch and extract it. In the connector folder open Windows PowerShell under the intended Windows account. Install Python 3.11 with the py launcher. Review the scripts. Use an approved script policy. Run:

    .\setup.ps1 -Probe

Enter the existing numeric device communication key privately. Expect a serial match and a count. No ERP upload occurs in probe mode.

## Server

Back up the database. Deploy server/workforce.js and public/staff.html together from this branch through the normal release process. Keep connector files outside public hosting. Two additional tables are created on first workforce use. Use the private server/.env or hosting environment. Generate a unique token privately with Node:

    node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"

Set these variables with actual values. Replace placeholders and sample mappings. Use user_profiles.auth_user_id and branch_id for active staff. Keep IDs as strings.

    K40_BRANCH=actual_itahari_branch_id
    K40_SERIAL=GED7250201004
    K40_TOKEN=replace_with_generated_token
    K40_USERS='{"001":"actual_auth_user_id"}'

Restart the Node application. Keep these values out of Git. Test with one employee before expanding. Keep device IDs stable and never reassign them because the review uses current mappings. Rotate credentials by changing the server token and rerunning setup.

## Start and verify

Run .\setup.ps1 in the extracted folder. Enter key, token and the first Nepal date. Default is today on the laptop, so use Nepal time. The installer tests the serial and sends an empty authenticated heartbeat before enrolling the current user. It installs an interactive Windows scheduled task, starts it immediately and runs again at login. The laptop must be awake and signed in. While offline, device records must remain available until downloaded.

Check %LOCALAPPDATA%\AlfaGreenK40\sync.log. Have another employee punch once. Reload Staff Desk as owner or Itahari manager, select the correct month and check K40 Pro punch review. Compare the event to the desktop app. Repeat after five minutes and verify there is one record. Check an offline cycle and recovery. Last contact means the latest upload or heartbeat, including backlog uploads. Use the log to verify current terminal connectivity.

Only raw events sync automatically. Select a mapped event and confirm in or out separately. One in and one later out per person per Nepal day are supported. Self approval is blocked. Review missing exits, duplicate taps and overnight shifts manually. Unmapped IDs stay in review. A flag is retained without assuming direction. Never treat an unverified punch as approved work hours.

## Support

401 indicates a token mismatch, 400 indicates a serial or data issue, 503 indicates missing configuration or backend failure. Check the device and laptop clocks. Never share keys. A successful task launch alone does not prove a connection.

Run .\setup.ps1 -Remove to unregister and remove saved credentials. Revoke the server token too. Local SQLite retains attendance IDs, times, flags and delivery status in the Windows user profile. Restrict access and use disk encryption. Agree retention with management. After confirming receipt and stopping the task, archive or remove the queue according to policy. Removing the queue causes replays on reinstall. Server uniqueness prevents exact duplicates. Keep raw records and staff mappings private.

Offline tests with Python and Node:

    python connector/test_queue.py
    node --test server/k40.test.js
