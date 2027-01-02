// Server statis kecil tanpa dependensi untuk pengembangan lokal: npm run dev  (lalu buka http://localhost:5173)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import stats from '../api/stats.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const port = Number(process.env.PORT) || 5173;
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
};

http.createServer(async (req, res) => {
  // endpoint yang sama dengan di Vercel; tanpa variabel Redis jawabannya { aktif: false }
  if (req.url.split('?')[0] === '/api/stats') {
    let isi = '';
    for await (const potong of req) { isi += potong; if (isi.length > 2000) { res.writeHead(413).end(); return; } }
    try { req.body = isi ? JSON.parse(isi) : undefined; } catch { req.body = null; }
    return stats(req, res);
  }
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(root, path.normalize(p));
  if (!file.startsWith(root)) { res.writeHead(403).end('forbidden'); return; }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404, { 'content-type': 'text/plain' }).end('404'); return; }
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(buf);
  });
}).listen(port, () => console.log(`Time Traveler: http://localhost:${port}`));
