// Menyalin build three.js dari node_modules ke public/vendor/three supaya disajikan dari domain sendiri.
// Dijalankan otomatis oleh `npm run build` (dan oleh Vercel). Kalau gagal, situs tetap jalan:
// loader di public/js/three-host.js akan jatuh ke CDN (jsDelivr / unpkg).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'node_modules', 'three', 'build');
const dst = path.join(root, 'public', 'vendor', 'three');

if (!fs.existsSync(src)) {
  console.warn('[vendor-three] node_modules/three belum terpasang, dilewati (situs akan memakai CDN).');
  process.exit(0);
}
fs.mkdirSync(dst, { recursive: true });
let n = 0;
for (const f of fs.readdirSync(src)) {
  if (/^three\.(module|core)(\.min)?\.js$/.test(f)) { fs.copyFileSync(path.join(src, f), path.join(dst, f)); n++; }
}
const ver = JSON.parse(fs.readFileSync(path.join(root, 'node_modules', 'three', 'package.json'), 'utf8')).version;
console.log(`[vendor-three] three@${ver}: ${n} file -> public/vendor/three`);
