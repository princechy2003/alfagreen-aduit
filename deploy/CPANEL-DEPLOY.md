# Deploy Alfa Green ERP on cPanel

Target domain: `https://alfa.jagannathconstructionnepal.com/`

The package contains the Express API, the preserved SPA (`public/`), and the database schema. The Node.js app serves both the site and `/api` from one cPanel Node.js application.

## 1. Create the subdomain

1. Open cPanel -> **Domains** (or **Subdomains**).
2. Create the subdomain `alfa` on `jagannathconstructionnepal.com`.
3. Check DNS: the `alfa` record must point to `69.57.172.153` (the server IP used by the main domain).
4. Wait for DNS to resolve before testing.

Current check from this machine: `alfa.jagannathconstructionnepal.com` does not resolve yet.

## 2. Create the database and user

1. Open cPanel -> **MySQL Databases**.
2. Create a database, for example `alfagreen_erp`. cPanel will prefix it, for example `USER_alfagreen_erp`.
3. Create a database user with a strong password.
4. Add the user to the database with **ALL PRIVILEGES**.
5. Write down the full database name, full user name, and password.

## 3. Import the schema

1. Open cPanel -> **phpMyAdmin**.
2. Select the new database on the left.
3. Open **Import**, choose `server/schema.sql` from the uploaded package, and click **Go**.
4. Confirm these tables exist: `users`, `roles`, `vehicles`, `sales`, `payments`, `settings`.
5. Confirm these triggers exist: `trg_sales_ai`, `trg_payment_history_ai`, `trg_vehicles_bi`. If import fails with error 1419, ask the hosting provider to enable `log_bin_trust_function_creators=1` for the database server.

The schema creates the first login: `admin@alfagreen.com` / `admin123`. Change this password right after the first login.

## 4. Upload the application files

1. In cPanel **File Manager**, open `/home/CPANEL_USER/`.
2. Create a folder named `alfagreen` (not inside `public_html`).
3. Upload `deploy/alfagreen-cpanel.zip` into `/home/CPANEL_USER/alfagreen/`.
4. Extract the ZIP there. You must see:
   - `/home/CPANEL_USER/alfagreen/server/index.js`
   - `/home/CPANEL_USER/alfagreen/server/package.json`
   - `/home/CPANEL_USER/alfagreen/public/index.html`
5. Do not put the application inside `public_html`. Only Express serves files from `public/` and `uploads/`.

## 5. Create `server/.env`

Create `/home/CPANEL_USER/alfagreen/server/.env` with these values:

```dotenv
NODE_ENV=production
DB_HOST=localhost
DB_PORT=3306
DB_USER=CPANEL_USER_DBUSER
DB_PASS=CHANGE_ME_DB_PASSWORD
DB_NAME=CPANEL_USER_DBNAME
JWT_SECRET=CHANGE_ME_LONG_RANDOM_SECRET
PORT=4000
```

Use the full database name and user name from cPanel, including the `CPANEL_USER_` prefix.

Generate a JWT secret in cPanel **Terminal**:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Copy the output into `JWT_SECRET`.

## 6. Create the Node.js application

1. Open cPanel -> **Setup Node.js App**.
2. Click **Create Application**.
3. Set:
   - **Node.js version:** 18, 20, or 22
   - **Application mode:** Production
   - **Application root:** `alfagreen/server`
   - **Application URL:** `alfa.jagannathconstructionnepal.com`
   - **Application startup file:** `index.js`
4. Click **Create**.
5. On the application card, click **Run NPM Install** (or **Run JS script install**).
6. Click **Restart**.

If **Setup Node.js App** is missing, the hosting plan does not have Node.js enabled. Ask the host to enable it; this app cannot run as plain PHP. The server needs Node.js 18 or newer.

## 7. Check the live site

Open:

1. `https://alfa.jagannathconstructionnepal.com/api/config` — it must return JSON with `"appName": "EV Showroom ERP"`.
2. `https://alfa.jagannathconstructionnepal.com/` — the login page must appear.
3. Try `admin@alfagreen.com` / `admin123`. Change the password immediately after login.

If HTTPS shows a warning, open cPanel -> **SSL/TLS Status** and run **AutoSSL** for the subdomain.

## 8. After deployment

- Change the default admin password.
- Update company name, phone, address, and invoice prefix in Settings.
- Uploaded files go to `server/uploads/`; do not delete this folder when updating the app.
- For updates: upload/replace `server/` files, keep `server/.env` and `server/uploads/`, then click **Restart** on the Node.js application.
- Back up the database from phpMyAdmin or cPanel Backup before large updates.
