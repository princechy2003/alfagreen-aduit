// This script copies built assets only. Run on an isolated staging checkout, never as part of production deployment.
import { readFile, cp, mkdir } from 'node:fs/promises';
const source = new URL('../client/dist/', import.meta.url);
const target = new URL('../public/v2/', import.meta.url);
const html = await readFile(new URL('index.html', source), 'utf8');
if (!html.includes('/v2/assets/')) throw new Error('Run npm run build:v2 --prefix client first.');
await mkdir(target, { recursive: true });
await cp(source, target, { recursive: true });
console.log('Staged build in public/v2; existing root and legacy desks were not modified.');
