import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import ftpPkg from 'basic-ftp';

const { Client } = ftpPkg;
const PASSWORD = 'Prince@567';
const client = new Client(120000);

async function main() {
  await client.access({
    host: 'ftp.jagannathconstructionnepal.com',
    user: 'deploy@alfa.jagannathconstructionnepal.com',
    password: PASSWORD,
    port: 21,
    secure: true,
    secureOptions: { rejectUnauthorized: false },
  });
  console.log('Connected');
  // Upload .env to server/.env
  await client.ensureDir('/server');
  await client.cd('/server');
  await client.uploadFrom('/workspace/chats/96f263ab90577ba4950b0ad9/server/.env', '.env');
  console.log('Uploaded .env to server/.env');
  client.close();
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
