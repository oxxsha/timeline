// Sensor privasi. Dipasang pada DATA sebelum model dibuat, sehingga video, kamera, peta jelajah,
// label kota, dan pencarian nama daerah sama-sama tidak pernah menerima titik di dalam zona.
//
// Pusat zona sengaja digeser acak dari lokasi asli: lingkaran yang pusatnya tepat di rumah
// justru menunjuk rumah itu. Radius ikut diperbesar sebesar geserannya, jadi semua titik
// dalam `radius` meter dari lokasi asli tetap pasti tertutup.
import { EARTH_KM, lngToX, latToY } from './util.js';

const M_LAT = 110574;
const meter = (a, b) => Math.hypot((a[0] - b[0]) * M_LAT, (a[1] - b[1]) * 111320 * Math.cos((a[0] * Math.PI) / 180));
const r5 = (n) => Math.round(n * 1e5) / 1e5;

// garam acak per perangkat, supaya geseran tidak bisa dihitung balik dari kodenya
function garam() {
  try {
    let g = localStorage.getItem('sensor-garam');
    if (!g) { g = String(crypto.getRandomValues(new Uint32Array(1))[0]); localStorage.setItem('sensor-garam', g); }
    return g;
  } catch { return (garam.cadangan ??= String(Math.random())); }
}
function acak(teks) {
  let h = 2166136261;
  for (let i = 0; i < teks.length; i++) h = Math.imul(h ^ teks.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

// indeks kotak-kotak supaya pencarian "yang dekat titik ini" tidak memeriksa semua
function petak(ukuran, latTerjauh) {
  const dLat = ukuran / M_LAT, dLng = ukuran / (110000 * Math.max(0.1, Math.cos((latTerjauh * Math.PI) / 180)));
  const isi = new Map();
  return {
    taruh(p, x) { const k = Math.floor(p[0] / dLat) + ',' + Math.floor(p[1] / dLng); (isi.get(k) || isi.set(k, []).get(k)).push(x); },
    ada(p, cocok) {
      const i = Math.floor(p[0] / dLat), j = Math.floor(p[1] / dLng);
      for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) {
        const hasil = isi.get(a + ',' + b)?.find(cocok);
        if (hasil) return hasil;
      }
      return null;
    },
  };
}
const latMaks = (titik) => titik.reduce((m, t) => Math.max(m, Math.abs(t[0])), 0);

// gabungkan titik yang berdekatan; `lebar` = jarak anggota terjauh dari pusat kelompok
function kelompok(titik, jarak) {
  const out = [], grid = petak(jarak, latMaks(titik));
  for (const t of titik) {
    const k = grid.ada(t, (o) => meter(o.c, t) <= jarak);
    if (k) { k.n++; k.lebar = Math.max(k.lebar, meter(k.c, t)); continue; }
    const baru = { c: t, n: 1, lebar: 0 };
    out.push(baru); grid.taruh(t, baru);
  }
  return out;
}

const ujung = (ds) => ds.trips.flatMap((t) => [t.pts[0], t.pts[t.pts.length - 1]]);

export function zonaSensor(ds, target, radius) {
  if (target === 'mati') return [];
  const pusat = (kind) => ds.places.filter((p) => p.kind === kind).map((p) => [p.lat, p.lng]);
  let rumah = pusat('home');
  // data tanpa label Rumah: anggap titik awal/akhir yang paling sering sebagai rumah
  if (!rumah.length) {
    const sering = kelompok(ujung(ds), 200).sort((a, b) => b.n - a.n)[0];
    if (sering) rumah = [sering.c];
  }
  const daftar = [...rumah];
  if (target === 'kerja' || target === 'semua') daftar.push(...pusat('work'));
  if (target === 'semua') daftar.push(...ds.places.map((p) => [p.lat, p.lng]), ...ujung(ds));
  const g = garam();
  return kelompok(daftar, radius * 0.4).map(({ c, lebar }) => {
    const kunci = g + '|' + r5(c[0]) + ',' + r5(c[1]);
    const arah = acak(kunci + 'a') * Math.PI * 2, geser = radius * (0.25 + 0.35 * acak(kunci + 'j'));
    return {
      lat: c[0] + (Math.sin(arah) * geser) / M_LAT,
      lng: c[1] + (Math.cos(arah) * geser) / (111320 * Math.cos((c[0] * Math.PI) / 180)),
      r: radius + geser + lebar,
    };
  });
}

// ruas panjang yang ujungnya kena sensor dipecah dulu, supaya bagian tengahnya yang aman tidak ikut hilang
function rapatkan(pts, dalam, langkah) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    if (dalam(a) || dalam(b)) {
      const n = Math.min(400, Math.ceil(meter(a, b) / langkah));
      for (let k = 1; k < n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
    }
    out.push(b);
  }
  return out;
}

// buang bagian lintasan di dalam zona; titik potong dicari tepat di tepi lingkaran
function potong(pts, dalam) {
  const out = [];
  let tadi = false;
  pts.forEach((p, i) => {
    const kini = dalam(p);
    if (i && kini !== tadi) {
      let luar = kini ? pts[i - 1] : p, isi = kini ? p : pts[i - 1];
      for (let k = 0; k < 24; k++) {
        const t = [(luar[0] + isi[0]) / 2, (luar[1] + isi[1]) / 2];
        if (dalam(t)) isi = t; else luar = t;
      }
      out.push(luar);
    }
    if (!kini) out.push(p);
    tadi = kini;
  });
  return out;
}

// asal = data lengkap (untuk menentukan zona), ds = data yang mau ditampilkan (bisa sudah disaring tanggal)
export function sensorDs(ds, asal, target, radius) {
  const zona = zonaSensor(asal || ds, target, radius);
  if (!zona.length) return { ds, zona };
  const grid = petak(zona.reduce((m, z) => Math.max(m, z.r), 0), latMaks(zona.map((z) => [z.lat])));
  for (const z of zona) grid.taruh([z.lat, z.lng], z);
  const dalam = (p) => !!grid.ada(p, (z) => meter([z.lat, z.lng], p) < z.r);

  const trips = [];
  for (const t of ds.trips) {
    const pts = potong(rapatkan(t.pts, dalam, radius / 2), dalam);
    if (pts.length > 1 && pts.some((q) => meter(q, pts[0]) > 20)) trips.push({ ...t, pts });
  }
  const indeks = new Map(), places = [];
  ds.places.forEach((p, i) => { if (!dalam([p.lat, p.lng])) { indeks.set(i, places.length); places.push(p); } });
  const visits = ds.visits.filter((v) => indeks.has(v.p)).map((v) => ({ ...v, p: indeks.get(v.p) }));
  const names = (ds.names || []).filter((n) => !dalam([n[0], n[1]]));
  return { ds: { ...ds, trips, places, visits, names }, zona };
}

// zona dalam koordinat peta (Mercator ternormalisasi)
export const zonaPeta = (zona) => zona.map((z) => ({
  x: lngToX(z.lng), y: latToY(z.lat), r: z.r / 1000 / (EARTH_KM * Math.cos((z.lat * Math.PI) / 180)),
}));

// buram di atas zona: perkecil dua tahap lalu besarkan lagi (jalan juga di Safari, tanpa ctx.filter)
let a, b;
export function gambarSensor(ctx, zona, mx, my, W, vw, vh) {
  if (!zona?.length) return;
  const bulat = new Path2D();
  let ada = false;
  for (const z of zona) {
    const x = (z.x - mx) * W + vw / 2, y = (z.y - my) * W + vh / 2, r = z.r * W;
    if (r < 3 || x + r < 0 || y + r < 0 || x - r > vw || y - r > vh) continue;
    bulat.moveTo(x + r, y); bulat.arc(x, y, r, 0, Math.PI * 2); ada = true;
  }
  if (!ada) return;
  a ??= document.createElement('canvas'); b ??= document.createElement('canvas');
  const kecilkan = (dari, ke, bagi) => {
    ke.width = Math.max(4, Math.round(vw / bagi)); ke.height = Math.max(4, Math.round(vh / bagi));
    const c = ke.getContext('2d'); c.imageSmoothingQuality = 'high';
    c.drawImage(dari, 0, 0, ke.width, ke.height);
  };
  kecilkan(ctx.canvas, a, 6);
  kecilkan(a, b, 24);
  ctx.save();
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = 'rgba(255,255,255,.4)'; ctx.lineWidth = 1; ctx.stroke(bulat);
  ctx.clip(bulat);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(b, 0, 0, vw, vh);
  ctx.fillStyle = 'rgba(150,175,215,.2)'; ctx.fillRect(0, 0, vw, vh);
  ctx.restore();
}
