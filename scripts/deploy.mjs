#!/usr/bin/env node
// Upload the Alfa Green app to cPanel over explicit FTPS.
// It uploads server/ and public/ only. It never uploads server/.env or server/uploads/.
import path from 'node:path';
import fs from 'node:fs';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import ftpPkg from 'basic-ftp';

const { Client } = ftpPkg;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const HOST = process.env.FTP_HOST || 'ftp.jagannathconstructionnepal.com';
const USER = process.env.FTP_USER || 'deploy@alfa.jagannathconstructionnepal.com';
const PASSWORD = process.env.FTP_PASSWORD || '';
const PORT = Number(process.env.FTP_PORT || 21);
const SECURE = String(process.env.FTP_SECURE || 'true').toLowerCase() !== 'false';
const WANTED_PATH = (process.env.FTP_PATH || '').replace(/^\/+|\/+$/g, '');
const VERBOSE = String(process.env.FTP_VERBOSE || '').toLowerCase() === 'true';

if (!PASSWORD) {
  ghError('Missing FTP password', 'FTP_PASSWORD is not set. GitHub Actions: add repository secret ALFAGREEN_FTP_PASSWORD. Local Windows: set FTP_PASSWORD, then run deploy.cmd.');
  console.error('FTP_PASSWORD is not set.');
  console.error('GitHub Actions: add the repository secret ALFAGREEN_FTP_PASSWORD.');
  console.error('Local Windows: set FTP_PASSWORD, then run deploy.cmd.');
  process.exit(1);
}

const TOP_DIRS = ['server', 'public'];
const HEALTH_URL = process.env.DEPLOY_HEALTH_URL || 'https://alfa.jagannathconstructionnepal.com/api/health';
const RESTART_ATTEMPTS = 3;
const HEALTH_WAIT_MS = 120000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function writeRestart(client, appRoot) {
  const restartDir = remoteJoin(appRoot, 'server', 'tmp');
  await client.ensureDir(restartDir);
  await client.uploadFrom(
    Readable.from([`restart ${new Date().toISOString()}\n`]),
    'restart.txt'
  );
}

async function waitHealthy(timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let last = 'no response';
  while (Date.now() < deadline) {
    try {
      const res = await fetch(HEALTH_URL, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
      const text = await res.text();
      last = `${res.status} ${text.replace(/\s+/g, ' ').slice(0, 120)}`;
      let data = null;
      try { data = JSON.parse(text); } catch { data = null; }
      if (res.ok && data && data.ok === true) return { ok: true, last };
    } catch (err) {
      last = err.message;
    }
    await sleep(5000);
  }
  return { ok: false, last };
}

function ghError(title, message) {
  const clean = String(message).replace(/[\r\n]+/g, ' ').trim();
  console.log(`::error::${clean}`);
}
const SKIP_NAMES = new Set(['.git', 'node_modules', 'uploads', 'tmp', '.DS_Store', 'Thumbs.db']);

function skipFile(rel) {
  const parts = rel.split('/');
  const name = parts[parts.length - 1];
  if (name === '.env' || name.endsWith('.log')) return true;
  if (SKIP_NAMES.has(name)) return true;
  return parts.some((p) => p === 'node_modules' || p === '.git');
}

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = path.relative(root, full).split(path.sep).join('/');
    if (skipFile(rel)) continue;
    if (entry.isDirectory()) walk(full, out);
    else if (entry.isFile()) out.push({ full, rel });
  }
  return out;
}

function remoteJoin(...parts) {
  const clean = parts.filter((p) => p && p !== '/').map((p) => String(p).replace(/^\/+|\/+$/g, ''));
  return '/' + clean.join('/');
}

async function namesIn(client, dir) {
  try {
    const list = await client.list(dir);
    return list.map((f) => f.name);
  } catch {
    return [];
  }
}

async function main() {
  const client = new Client(120000);
  client.ftp.verbose = VERBOSE;

  try {
    await client.access({
      host: HOST,
      user: USER,
      password: PASSWORD,
      port: PORT,
      secure: SECURE,
      secureOptions: SECURE ? { rejectUnauthorized: false } : undefined,
    });

    console.log(`Connected to ${HOST}:${PORT} as ${USER}`);
    const loginDir = await client.pwd();
    console.log(`FTP login folder: ${loginDir}`);

    let appRoot = '';

    if (WANTED_PATH) {
      await client.cd(remoteJoin(WANTED_PATH));
      appRoot = await client.pwd();
    } else {
      await client.cd('/');
      const top = await namesIn(client, '/');
      if (top.includes('server')) {
        // FTP account folder is the app folder (first deploy or existing app).
        appRoot = await client.pwd();
      } else if (top.includes('alfagreen')) {
        const inner = await namesIn(client, remoteJoin('alfagreen'));
        if (inner.includes('server') && inner.includes('public')) {
          await client.cd(remoteJoin('alfagreen'));
          appRoot = await client.pwd();
        }
      } else if (top.every((name) => name === '.ftpquota')) {
        // Fresh, empty FTP account folder: upload the app directly into it.
        appRoot = await client.pwd();
      }

      if (!appRoot) {
        ghError('Wrong FTP folder', `Could not find server/ and public/ in the FTP login folder. FTP login folder has: ${top.join(', ') || '(empty)'}. Fix: in cPanel > FTP Accounts, set this FTP account directory to "alfagreen", or set repository variable ALFAGREEN_FTP_PATH to the folder that contains server/ and public/.`);
        console.error('Could not find the app folder (server/ and public/) in the FTP login folder.');
        console.error('FTP login folder has: ' + (top.join(', ') || '(empty)'));
        console.error('Fix: in cPanel > FTP Accounts, set this FTP account directory to "alfagreen".');
        console.error('Or set the repository variable ALFAGREEN_FTP_PATH to the folder that contains server/ and public/.');
        process.exitCode = 1;
        return;
      }
    }

    console.log(`App folder on server: ${appRoot}`);

    const serverNames = await namesIn(client, remoteJoin(appRoot, 'server'));
    if (!serverNames.includes('.env')) {
      console.warn('WARNING: server/.env was not found in the app server folder.');
      console.warn('Create server/.env on the server first. See deploy/CPANEL-DEPLOY.md step 5.');
    }

    const files = TOP_DIRS.flatMap((dir) => walk(path.join(root, dir)));
    console.log(`Files to upload: ${files.length}`);

    let done = 0;
    for (const file of files) {
      const remoteFile = remoteJoin(appRoot, file.rel);
      const remoteDir = path.posix.dirname(remoteFile);
      await client.ensureDir(remoteDir);
      await client.uploadFrom(file.full, path.posix.basename(remoteFile));
      done += 1;
      if (done === 1 || done % 10 === 0 || done === files.length) {
        console.log(`Uploaded ${done}/${files.length}: ${file.rel}`);
      }
    }

    // Passenger restarts the cPanel Node.js app when tmp/restart.txt changes.
    // Verify health after the restart. Retry the restart if the app stays down.
    let healthy = false;
    let last = '';
    for (let attempt = 1; attempt <= RESTART_ATTEMPTS; attempt += 1) {
      await writeRestart(client, appRoot);
      console.log(`Upload complete. Restart requested (attempt ${attempt}/${RESTART_ATTEMPTS}). Waiting for ${HEALTH_URL} ...`);
      const result = await waitHealthy(HEALTH_WAIT_MS);
      last = result.last;
      if (result.ok) {
        healthy = true;
        console.log(`App health check passed: ${last}`);
        break;
      }
      console.warn(`App not healthy yet: ${last}`);
    }
    if (!healthy) {
      ghError('App did not restart', `Files uploaded, but ${HEALTH_URL} did not return ok (${last}). In cPanel, open the Node.js app and press Restart. Then check the app error log.`);
      console.error(`App health check failed: ${last}`);
      process.exitCode = 1;
      return;
    }
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    const code = err && err.code ? err.code : '';
    const isLoginFailure = code === 530 || /530|login|not logged in|authentication/i.test(message);
    if (isLoginFailure) {
      ghError('FTP login failed', `FTP login failed for ${USER} at ${HOST}:${PORT}. Check the ALFAGREEN_FTP_PASSWORD secret and the FTP username. FTP reply: ${message}${code ? ` (code ${code})` : ''}`);
    } else {
      ghError('Deploy failed', `Deploy failed: ${message}${code ? ` (FTP code ${code})` : ''}`);
    }
    console.error('Deploy failed: ' + message);
    if (code) console.error('FTP code: ' + code);
    process.exitCode = 1;
  } finally {
    client.close();
  }
}

main();
