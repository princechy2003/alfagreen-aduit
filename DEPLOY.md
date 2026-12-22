# Deploy Alfa Green ERP by FTP

Target: `https://alfa.jagannathconstructionnepal.com/`

The workflow `.github/workflows/deploy.yml` uploads the app to cPanel over explicit FTPS on port 21. It runs on every push to `main`. You can also run it by hand from **Actions**.

What the deploy uploads:

- `server/` — Express API, except `server/.env`, `server/uploads/`, `server/tmp/`, and `server/node_modules/`
- `public/` — the website

What the deploy does not do:

- It does not delete files on the server.
- It does not overwrite `server/.env`.
- It does not delete `server/uploads/`.
- It does not import the database or run `npm install`.

The deploy writes `server/tmp/restart.txt`. This asks the cPanel Node.js app to restart.

## One-time setup

1. Finish the cPanel server setup first. See [deploy/CPANEL-DEPLOY.md](deploy/CPANEL-DEPLOY.md). You must create the subdomain, import `server/schema.sql`, create `server/.env`, and create the Node.js app with root `alfagreen/server`.

2. Check that the FTP account can see the app folder. In cPanel **FTP Accounts**, the directory for `deploy@alfa.jagannathconstructionnepal.com` must be `alfagreen` (the folder that contains `server/` and `public/`). The workflow also finds `alfagreen/` if the FTP account starts at the home folder. If your FTP folder is different, add a repository variable `ALFAGREEN_FTP_PATH` with the folder that contains `server/` and `public/`.

3. Add the FTP password as a GitHub repository secret:
   - Open https://github.com/princechy2003/alfagreen-aduit/settings/secrets/actions/new
   - Name: `ALFAGREEN_FTP_PASSWORD`
   - Value: the FTP password for `deploy@alfa.jagannathconstructionnepal.com`
   - Do not put the password in code, commits, issues, or chat.

4. Optional repository variables, only if your values are different from the defaults:
   - `ALFAGREEN_FTP_HOST` — default `ftp.jagannathconstructionnepal.com`
   - `ALFAGREEN_FTP_USER` — default `deploy@alfa.jagannathconstructionnepal.com`
   - `ALFAGREEN_FTP_PORT` — default `21`
   - `ALFAGREEN_FTP_PATH` — folder that contains `server/` and `public/`

## Run the deploy

On GitHub:

1. Open **Actions** > **deploy** > **Run workflow**.
2. Select branch `main` and click **Run workflow**.
3. Wait for the run to finish green.
4. Confirm the check step returns JSON from `https://alfa.jagannathconstructionnepal.com/api/config`.

After this, every push to `main` uploads the site automatically.

## Local deploy (Windows)

Open a terminal in this folder. Set the password for this window only, then run the script:

```bat
set FTP_PASSWORD=your-ftp-password
deploy.cmd
```

Do not save the password in a file in this repo.

## Notes

- The FTP certificate for `ftp.jagannathconstructionnepal.com` does not match the host name. The deploy script turns off certificate name checking, but the connection is still encrypted with FTPS.
- If you change dependencies in `server/package.json`, open cPanel **Setup Node.js App**, click **Run NPM Install**, then click **Restart**. FTP cannot run `npm install`.
- The first deploy needs `server/.env` on the server. The script prints a warning if it is missing.
- If the workflow cannot find the app folder, read the folder list in the log. Then fix the FTP account directory in cPanel or set `ALFAGREEN_FTP_PATH`.
- As of December 22, 2026, `alfa.jagannathconstructionnepal.com` does not resolve yet. Create the subdomain and DNS record first.
