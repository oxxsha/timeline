// Daftar kota (koordinat perkiraan) + deteksi kota yang dilewati rute.
import { lngToX, latToY } from './util.js';
export const CITIES = 'Pare -7.765 112.197;Kediri -7.817 112.011;Papar -7.699 112.085;Kandangan -7.765 112.308;Wates -7.928 112.118;Ngoro -7.685 112.270;Nganjuk -7.605 111.904;Kertosono -7.593 112.098;Jombang -7.546 112.233;Mojokerto -7.472 112.434;Surabaya -7.258 112.752;Sidoarjo -7.447 112.718;Gresik -7.156 112.655;Lamongan -7.120 112.415;Tuban -6.898 112.050;Bojonegoro -7.150 111.882;Caruban -7.545 111.655;Madiun -7.630 111.523;Ngawi -7.404 111.446;Magetan -7.654 111.328;Ponorogo -7.865 111.466;Pacitan -8.195 111.100;Trenggalek -8.050 111.708;Tulungagung -8.066 111.902;Blitar -8.098 112.165;Batu -7.871 112.527;Malang -7.978 112.630;Pasuruan -7.645 112.907;Probolinggo -7.754 113.216;Lumajang -8.133 113.224;Jember -8.172 113.700;Situbondo -7.706 114.010;Banyuwangi -8.219 114.369;Denpasar -8.650 115.217;Sragen -7.427 111.022;Surakarta -7.570 110.828;Yogyakarta -7.797 110.370;Klaten -7.705 110.606;Magelang -7.470 110.218;Salatiga -7.331 110.508;Semarang -6.990 110.423;Kudus -6.805 110.840;Rembang -6.708 111.342;Blora -6.970 111.418;Kebumen -7.670 109.652;Purwokerto -7.425 109.235;Pekalongan -6.889 109.675;Tegal -6.869 109.140;Cirebon -6.732 108.552;Brebes -6.873 109.043;Kuningan -6.976 108.484;Majalengka -6.836 108.228;Indramayu -6.327 108.324;Sumedang -6.858 107.920;Subang -6.571 107.761;Purwakarta -6.557 107.443;Cikampek -6.419 107.456;Sukabumi -6.928 106.927;Cianjur -6.821 107.139;Garut -7.228 107.908;Ciamis -7.326 108.353;Banjar -7.370 108.534;Cilacap -7.727 109.009;Purbalingga -7.388 109.364;Banjarnegara -7.396 109.695;Wonosobo -7.363 109.900;Temanggung -7.316 110.175;Pemalang -6.890 109.381;Batang -6.908 109.730;Kendal -6.921 110.204;Demak -6.894 110.638;Pati -6.750 111.038;Purworejo -7.713 110.008;Boyolali -7.532 110.595;Wonogiri -7.814 110.926;Tasikmalaya -7.327 108.220;Bandung -6.917 107.619;Karawang -6.305 107.305;Bekasi -6.238 106.975;Jakarta -6.200 106.817;Bogor -6.595 106.816;Serang -6.120 106.150;Cilegon -6.002 106.011;Depok -6.402 106.794;Tangerang -6.178 106.630;Medan 3.595 98.672;Padang -0.947 100.417;Pekanbaru 0.507 101.448;Batam 1.083 104.030;Jambi -1.610 103.607;Palembang -2.976 104.775;Bengkulu -3.800 102.266;Bandar Lampung -5.397 105.266;Banda Aceh 5.548 95.324;Pontianak -0.026 109.343;Palangkaraya -2.209 113.914;Banjarmasin -3.319 114.590;Samarinda -0.502 117.154;Balikpapan -1.265 116.831;Makassar -5.147 119.433;Palu -0.898 119.871;Kendari -3.972 122.515;Manado 1.475 124.842;Gorontalo 0.543 123.057;Mataram -8.583 116.116;Labuan Bajo -8.497 119.888;Kupang -10.177 123.607;Ambon -3.655 128.191;Sorong -0.876 131.256;Jayapura -2.534 140.718;Singapura 1.290 103.850;Kuala Lumpur 3.139 101.687;Johor Bahru 1.493 103.741;Melaka 2.190 102.250;Penang 5.414 100.329;Bangkok 13.756 100.502;Manila 14.599 120.984;Ho Chi Minh 10.823 106.630;Da Nang 16.054 108.202;Hanoi 21.028 105.834;Hong Kong 22.319 114.169;Guangzhou 23.129 113.264;Shanghai 31.230 121.474;Beijing 39.904 116.407;Seoul 37.566 126.978;Tokyo 35.676 139.650;Osaka 34.694 135.502;Dubai 25.205 55.271;Jeddah 21.485 39.193;Mekkah 21.389 39.858;Madinah 24.525 39.569;Istanbul 41.008 28.978;London 51.507 -0.128;Paris 48.857 2.352;Sydney -33.869 151.209'.split(';').map((c) => { const w = c.split(' '), lng = w.pop(), lat = w.pop(), name = w.join(' '); return { name, x: lngToX(+lng), y: latToY(+lat) }; });

const cache = new WeakMap();
export function passedCities(m, radiusKm = 5) {
  if (cache.has(m)) return cache.get(m);
  const r = radiusKm / m.K, out = [];
  for (const c of CITIES) {
    for (const t of m.trips) {
      let j = 0;
      // penerbangan hanya "melewati" kota asal & tujuan, bukan yang di bawahnya
      const loncat = /FLY/i.test(t.m) ? Math.max(1, t.n - 1) : 1;
      while (j < t.n && Math.hypot(t.xy[j * 2] - c.x, t.xy[j * 2 + 1] - c.y) > r) j += loncat;
      if (j < t.n) { out.push({ ...c, T: t.a + t.u[j] * (t.b - t.a) }); break; }
    }
  }
  out.sort((a, b) => a.T - b.T);
  cache.set(m, out);
  return out;
}

// nama daerah (desa/kecamatan) tiap ~4 km di sepanjang rute, dari OpenStreetMap Nominatim.
// Maks 1 permintaan/detik, hasil disimpan di browser.
export async function loadAreas(m, onProgress = () => {}) {
  const list = passedCities(m), cells = new Map();
  for (const t of m.trips) {
    if (/FLY/i.test(t.m)) continue;
    for (let j = 0; j < t.n; j++) {
      const x = t.xy[j * 2], y = t.xy[j * 2 + 1];
      const lng = x * 360 - 180, lat = (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;
      const key = Math.round(lat / 0.035) + ',' + Math.round(lng / 0.035);
      if (!cells.has(key)) cells.set(key, { x, y, lat, lng, T: t.a + t.u[j] * (t.b - t.a) });
    }
  }
  let store = {};
  try { store = JSON.parse(localStorage.getItem('areas-v1')) || {}; } catch { /* kosong */ }
  let i = 0, fails = 0;
  for (const [key, c] of cells) {
    if (m.cancelled) return true;
    let name = store[key];
    if (name === undefined) {
      try {
        const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=13&accept-language=id&lat=${c.lat.toFixed(4)}&lon=${c.lng.toFixed(4)}`);
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const a = (await r.json()).address || {};
        name = a.village || a.suburb || a.town || a.city_district || a.municipality || a.city || a.county || '';
        store[key] = name; fails = 0;
        try { localStorage.setItem('areas-v1', JSON.stringify(store)); } catch { /* penuh */ }
      } catch (e) {
        console.warn('[daerah]', e.message);
        if (++fails >= 5) return false; // diblokir / offline: berhenti
      }
      await new Promise((res) => setTimeout(res, 1100));
    }
    if (name && !list.some((p) => p.name === name)) list.push({ name, x: c.x, y: c.y, T: c.T });
    onProgress(++i, cells.size);
  }
  return true;
}

// urutan kota pada perjalanan yang sedang/terakhir berjalan
export function routeText(m, T) {
  let t = null;
  for (const x of m.trips) { if (x.a > T) break; t = x; }
  if (!t) return '';
  const p = Math.min(1, (T - t.a) / Math.max(1, t.b - t.a)), seq = [], xy = [0, 0];
  for (let i = 0; i <= 60; i++) {
    t.at((p * i) / 60, xy);
    const c = passedCities(m).find((k) => Math.hypot(k.x - xy[0], k.y - xy[1]) * m.K < 3);
    if (c && seq[seq.length - 1] !== c.name) seq.push(c.name);
  }
  return seq.slice(-4).join(' → ');
}

// baca langsung dari penyimpanan: impor extras.js di sini bikin impor melingkar
const tampil = (k) => { try { return localStorage.getItem(k) !== 'mati'; } catch { return true; } };

export function drawCities(ctx, m, T, cam, W, vw, vh) {
  const boxes = [];
  ctx.save();
  ctx.font = '600 12px -apple-system, Inter, system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.lineJoin = 'round';
  const kota = new Set(CITIES.map((c) => c.name));
  // hanya yang sudah dilewati: kota besar dulu, lalu nama daerah terbaru
  const lewat = passedCities(m).filter((c) => c.T <= T && tampil(kota.has(c.name) ? 'lblKota' : 'daerah')).sort((a, b) => kota.has(b.name) - kota.has(a.name) || b.T - a.T);
  for (const c of lewat) {
    const big = kota.has(c.name);
    ctx.font = `${big ? 700 : 500} ${big ? 13 : 10}px -apple-system, Inter, system-ui, sans-serif`;
    const x = (c.x - cam.mx) * W + vw / 2, y = (c.y - cam.my) * W + vh / 2;
    if (x < 0 || x > vw || y < vh * 0.24 || y > vh) continue; // jangan menabrak judul
    const half = ctx.measureText(c.name).width / 2 + 3;
    if (boxes.some((b) => Math.abs(b[0] - x) < b[2] + half && Math.abs(b[1] - y) < 16)) continue;
    boxes.push([x, y, half]);
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(x, y, 2.5, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.8)';
    ctx.strokeText(c.name, x, y - 7); ctx.fillText(c.name, x, y - 7);
  }
  ctx.restore();
}
