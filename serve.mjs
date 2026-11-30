// Static file server plus the multiplayer API.
//   node serve.mjs                  -> http://127.0.0.1:4173 (this computer only)
//   HOST=0.0.0.0 node serve.mjs     -> reachable by other devices on your network (for online play)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleOnline } from './server/online.mjs';
import { handleAccounts, flushAccounts } from './server/accounts.mjs';
import { listFiles } from './scripts/make-precache.mjs';

const root = resolve(fileURLToPath(new URL('.', import.meta.url)));
const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || '127.0.0.1';
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
};
const blocked = /^\/(server|scripts|data|legacy|\.claude|node_modules|\.git)(\/|$)/;

createServer(async (req, res) => {
  let url;
  try { url = new URL(req.url, 'http://localhost'); } catch { res.writeHead(400).end('Bad request'); return; }
  if (await handleAccounts(req, res, url)) return;
  if (await handleOnline(req, res, url)) return;
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }).end(); return; }
  let pathname;
  try { pathname = decodeURIComponent(url.pathname); } catch { res.writeHead(400).end('Bad request'); return; }
  if (pathname === '/') pathname = '/index.html';
  if (pathname === '/precache.json') { res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify({ files: listFiles(root) })); return; }
  if (pathname === '/favicon.ico') { res.writeHead(204).end(); return; } // the page supplies an inline icon
  const file = resolve(root, `.${pathname}`);
  if ((!file.startsWith(root + sep) && file !== root) || blocked.test(pathname)) { res.writeHead(403).end('Forbidden'); return; }
  try {
    const body = await readFile(file);
    res.writeHead(200, {
      'Content-Type': types[extname(file)] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Cache-Control': 'no-cache',
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
  }
}).listen(port, host, () => console.log(`CHESS NEXT is available at http://${host === '0.0.0.0' ? 'localhost' : host}:${port}`));

for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, async () => { await flushAccounts().catch(() => {}); process.exit(0); });
