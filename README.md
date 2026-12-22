# Alfa Green — EV Showroom ERP (MERN-style: Node + Express + MariaDB/MySQL)

Converted from the original Supabase-based single-page app. The frontend (in `public/`) is preserved feature-for-feature; the data layer now talks to the Express API in `server/`, which uses MariaDB/MySQL.

## Prerequisites
- Node.js 18+
- MariaDB or MySQL 8+

## Setup

1. Create the database and load the schema:
   ```bash
   mysql -u root -p -e "CREATE DATABASE alfagreen_erp;"
   mysql -u root -p alfagreen_erp < server/schema.sql
   ```

2. Install server dependencies:
   ```bash
   cd server && npm install
   ```

3. Configure environment:
   ```bash
   cp server/.env.example server/.env
   # edit DB_HOST, DB_USER, DB_PASS, DB_NAME, JWT_SECRET
   ```

4. Start the server (serves API + frontend):
   ```bash
   cd server && npm start
   ```
   Open http://localhost:4000

5. Default login: admin@alfagreen.com / admin123 (change in production).

6. cPanel deployment: see [deploy/CPANEL-DEPLOY.md](deploy/CPANEL-DEPLOY.md). Automatic FTP deploy: see [DEPLOY.md](DEPLOY.md).

## Structure
- `server/` — Express API, MySQL pool, auth (JWT), generic CRUD, storage uploads, create-sale, etc.
- `server/schema.sql` — full MariaDB/MySQL schema
- `public/` — frontend SPA (original features, data layer adapted to the API)
- `.env.example` — environment template