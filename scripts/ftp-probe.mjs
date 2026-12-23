#!/usr/bin/env node
// Temporary diagnostic: list the cPanel FTP account layout. Makes no changes.
import { Readable } from 'node:stream';
import ftpPkg from 'basic-ftp';

const { Client } = ftpPkg;

const HOST = process.env.FTP_HOST || 'ftp.jagannathconstructionnepal.com';
const USER = process.env.FTP_USER || 'deploy@alfa.jagannathconstructionnepal.com';
const PASSWORD = process.env.FTP_PASSWORD || '';
const PORT = Number(process.env.FTP_PORT || 21);

async function show(client, label) {
  let pwd = '?';
  try { pwd = await client.pwd(); } catch {}
  let items = [];
  try { items = await client.list(); } catch (e) { items = [{ name: 'ERR ' + e.message }]; }
  console.log(`--- ${label} pwd=${pwd}`);
  for (const f of items) console.log(`  ${f.isDirectory ? 'dir ' : 'file'} ${f.name} ${f.size ?? ''}`);
}

async function main() {
  const client = new Client(30000);
  try {
    await client.access({ host: HOST, user: USER, password: PASSWORD, port: PORT, secure: 'true', secureOptions: { rejectUnauthorized: false } });
    console.log(`Connected ${HOST}:${PORT} as ${USER}`);
    await show(client, 'root');
    for (let i = 1; i <= 4; i++) {
      try {
        await client.cd('..');
        await show(client, 'up x' + i);
      } catch (e) {
        console.log(`--- cd .. #${i} failed: ${e.message}`);
        break;
      }
    }
    try {
      await client.cd('/');
      const probeName = 'alfagreen-probe.txt';
      await client.uploadFrom(Readable.from(['alfagreen ftp probe\n']), probeName);
      console.log(`Uploaded probe file: ${probeName}`);
    } catch (e) {
      console.log('probe upload failed: ' + e.message);
    }
    for (const d of ['alfagreen', 'httpdocs', 'public_html', 'alfa', 'alfa.jagannathconstructionnepal.com', 'server', 'public']) {
      try {
        await client.cd('/');
        await client.cd(d);
        await show(client, 'candidate ' + d);
      } catch (e) {
        console.log(`--- candidate ${d}: ${e.message}`);
      }
    }
  } catch (e) {
    console.log('PROBE FAILED: ' + e.message);
    process.exitCode = 1;
  } finally {
    client.close();
  }
}

main();
