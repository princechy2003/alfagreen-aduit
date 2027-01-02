// This script copies the built V2 assets into public/. Run on an isolated staging checkout, never as part of production deployment.
// V2 is the main site: the host serves public/index.html for "/". V1 stays at public/legacy.html.
import { readFile, writeFile, cp, mkdir, rm } from 'node:fs/promises';
const source = new URL('../client/dist/', import.meta.url);
const target = new URL('../public/v2/', import.meta.url);
const rootIndex = new URL('../public/index.html', import.meta.url);
const html = await readFile(new URL('index.html', source), 'utf8');
if (!html.includes('/v2/assets/')) throw new Error('Run npm run build:v2 --prefix client first.');
await rm(target, { recursive: true, force: true });
await mkdir(target, { recursive: true });
await cp(source, target, { recursive: true });
await writeFile(rootIndex, html);
console.log('Staged build in public/v2 and public/index.html; V1 backup stays at public/legacy.html.');
