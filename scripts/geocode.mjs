// OPSIONAL. Pakai: npm run geocode   (butuh internet; jalankan di komputermu sendiri)
// Mencari nama wilayah (kelurahan/kecamatan/kota) untuk titik-titik rutemu lewat OpenStreetMap Nominatim,
// lalu menyimpannya ke public/data/timeline.json sebagai "names". Nama itu dipakai untuk teks
// "Nama Tempat · Bulan Tahun" di Mode 1. Dibatasi 1 permintaan/detik sesuai kebijakan Nominatim.
// PERHATIAN: koordinat titik rutemu (termasuk sekitar rumah/kantor) dikirim ke nominatim.openstreetmap.org.
import fs from 'node:fs';

const file = process.argv[2] || 'public/data/timeline.json';
const ds = JSON.parse(fs.readFileSync(file, 'utf8'));
const cells = new Map();
const add = (lat, lng) => {
  const k = Math.round(lat / 0.02) + ',' + Math.round(lng / 0.02); // sel ~2 km
  if (!cells.has(k)) cells.set(k, [lat, lng]);
};
for (const p of ds.places) add(p.lat, p.lng);
for (const t of ds.trips) for (const q of t.pts) add(q[0], q[1]);

const pick = (a = {}) => a.village || a.suburb || a.town || a.city_district || a.municipality || a.county || a.city || null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const names = [];
let i = 0;
console.log(`Mencari nama untuk ${cells.size} titik (±${Math.ceil(cells.size * 1.1)} detik)…`);
for (const [, [lat, lng]] of cells) {
  i++;
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=14&accept-language=id&lat=${lat}&lon=${lng}`, {
      headers: { 'User-Agent': 'time-traveler-personal/1.0 (visualisasi timeline pribadi)' },
    });
    if (r.ok) {
      const name = pick((await r.json()).address);
      if (name) names.push([Math.round(lat * 1e5) / 1e5, Math.round(lng * 1e5) / 1e5, name]);
    } else console.warn('  HTTP', r.status);
  } catch (e) { console.warn('  gagal:', e.message); }
  if (i % 10 === 0) console.log(`  ${i}/${cells.size}`);
  await sleep(1100);
}
ds.names = names;
fs.writeFileSync(file, JSON.stringify(ds));
console.log(`OK: ${names.length} nama tersimpan di ${file}`);
