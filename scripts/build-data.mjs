// Pakai: node scripts/build-data.mjs <Timeline.json> [output=public/data/timeline.json]
// Mengubah export Timeline mentah (puluhan MB, berisi MAC address WiFi dll) jadi file ringkas (~100-300 KB).
import fs from 'node:fs';
import path from 'node:path';
import { parseTimeline } from '../public/js/parse-timeline.js';

const [, , input, output = 'public/data/timeline.json'] = process.argv;
if (!input) {
  console.error('Pakai: node scripts/build-data.mjs <Timeline.json> [public/data/timeline.json]');
  process.exit(1);
}
const raw = JSON.parse(fs.readFileSync(input, 'utf8'));
const ds = parseTimeline(raw, { log: (m) => console.log('  ' + m) });

// pertahankan nama tempat hasil `npm run geocode` kalau sudah ada
try {
  const old = JSON.parse(fs.readFileSync(output, 'utf8'));
  if (old.names) ds.names = old.names;
} catch {}

fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, JSON.stringify(ds));
const km = ds.trips.reduce((s, t) => s + t.d, 0) / 1000;
const kb = (fs.statSync(output).size / 1024).toFixed(0);
console.log(`OK -> ${output} (${kb} KB) | ${ds.trips.length} perjalanan, ${km.toFixed(0)} km, ${ds.places.length} tempat`);
