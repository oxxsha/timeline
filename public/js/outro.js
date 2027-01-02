// Outro sinematik. Semua hanya bergantung pada waktu (tau = detik sejak outro mulai),
// jadi geser linimasa dan video unduhan selalu sama dengan yang di layar.
import { clamp, lerp, smoothstep, easeInOutCubic, group, fmtKm, parts, rgbCss } from './util.js';
import { passedCities } from './cities.js';
import { jumlahKota, judulTuring } from './extras.js';

export const OUTRO = {
  klasik: { nama: 'Klasik', lama: 0, ket: 'Kamera mundur dan memperlihatkan semua rute.' },
  rekap: { nama: 'Rekap angka', lama: 5, ket: 'Layar meredup, statistik naik satu per satu sambil berhitung.' },
  kartu: { nama: 'Kartu pos', lama: 5, ket: 'Peta mengecil jadi foto kartu pos lengkap dengan cap.' },
  konstelasi: { nama: 'Konstelasi', lama: 5, ket: 'Peta jadi gelap, rute dan kota menyala seperti rasi bintang.' },
  kembang: { nama: 'Kembang api', lama: 5, ket: 'Ledakan kembang api dengan total jarak di tengah.' },
  kredit: { nama: 'Kredit film', lama: 7, ket: 'Daftar daerah yang dilewati bergulir seperti akhir film.' },
  angkasa: { nama: 'Ke angkasa', lama: 5.5, ket: 'Kamera terbang balik ke bola bumi berisi rutemu.' },
};

const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Display", Inter, system-ui, sans-serif';

function tulis(ctx, isi, x, y, ukuran, { tebal = 600, warna = '#fff', alpha = 1, maks, rata = 'center' } = {}) {
  if (alpha <= 0) return;
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.fillStyle = warna;
  ctx.textAlign = rata; ctx.textBaseline = 'alphabetic';
  ctx.font = `${tebal} ${ukuran}px ${FONT}`;
  ctx.fillText(isi, x, y, maks);
  ctx.globalAlpha = 1;
}
const redup = (ctx, vw, vh, a) => { ctx.fillStyle = `rgba(2,5,14,${a})`; ctx.fillRect(0, 0, vw, vh); };
const hash = (n) => { const v = Math.sin(n * 91.7) * 43758.5453; return v - Math.floor(v); };

function angka(m) {
  const st = m.stats, y0 = parts(m.t0, m.tz).y, y1 = parts(m.t1, m.tz).y;
  return {
    km: st.totalKm, trip: st.nTrips, hari: st.activeDays, kota: jumlahKota(m), jauh: st.longestKm,
    tahun: y0 === y1 ? String(y0) : `${y0} – ${y1}`, judul: judulTuring(),
  };
}

// digambar di antara peta dan rute
export function latarOutro(jenis, { ctx, vw, vh, tau }) {
  if (jenis === 'konstelasi') redup(ctx, vw, vh, 0.93 * smoothstep(0, 1.4, tau));
}

// digambar di atas peta + rute
export function atasOutro(jenis, o) {
  ({ rekap, kartu, konstelasi, kembang, kredit, angkasa }[jenis])?.(o);
}

function rekap({ ctx, vw, vh, u, tau, m }) {
  const a = angka(m);
  redup(ctx, vw, vh, 0.78 * smoothstep(0, 0.6, tau));
  tulis(ctx, a.judul, vw / 2, vh * 0.15, 22 * u, { tebal: 800, alpha: smoothstep(0.1, 0.5, tau), maks: vw - 32 });
  tulis(ctx, a.tahun, vw / 2, vh * 0.15 + 24 * u, 13 * u, { warna: '#9fdcff', alpha: smoothstep(0.2, 0.6, tau) });
  const baris = [[a.km, 'kilometer ditempuh'], [a.trip, 'perjalanan'], [a.hari, 'hari aktif'], [a.kota, 'kota dilewati'], [a.jauh, 'km perjalanan terjauh']]
    .filter(([n]) => n > 0);
  baris.forEach(([n, ket], i) => {
    const p = smoothstep(0.35 + i * 0.32, 0.95 + i * 0.32, tau);
    if (p <= 0) return;
    const y = vh * 0.27 + i * vh * 0.1 + (1 - p) * 18 * u;
    const nilai = n * easeInOutCubic(smoothstep(0.35 + i * 0.32, 1.7 + i * 0.32, tau));
    tulis(ctx, i === 4 ? fmtKm(nilai) : group(nilai), vw / 2, y, (i ? 32 : 46) * u, { tebal: 800, alpha: p });
    tulis(ctx, ket, vw / 2, y + 17 * u, 11.5 * u, { tebal: 500, warna: '#9fb3c8', alpha: p });
  });
}

let jepret;
function kartu({ ctx, vw, vh, u, tau, m }) {
  const a = angka(m), c = ctx.canvas, k = c.width / vw;
  // potongan peta yang berisi rute (area fokus kamera)
  const sy = vh * 0.09, sh = vh * 0.62;
  jepret ??= document.createElement('canvas');
  jepret.width = c.width; jepret.height = Math.round(sh * k);
  jepret.getContext('2d').drawImage(c, 0, sy * k, c.width, sh * k, 0, 0, jepret.width, jepret.height);

  const p = easeInOutCubic(clamp(tau / 1.3, 0, 1));
  redup(ctx, vw, vh, smoothstep(0, 0.35, tau));
  const tepi = 10 * u, bawah = 78 * u;
  const lebar = Math.min(vw * 0.82, ((vh * 0.62 - bawah - tepi) * vw) / sh);
  const tinggi = (lebar * sh) / vw;
  const W = lerp(vw, lebar, p), H = lerp(sh, tinggi, p);
  const cx = vw / 2, atas = lerp(sy, Math.max(vh * 0.1, (vh * 0.76 - tinggi - bawah) / 2), p);
  ctx.save();
  ctx.translate(cx, atas + H / 2);
  ctx.rotate(-0.045 * p + Math.sin(tau * 0.9) * 0.006 * p);
  ctx.shadowColor = 'rgba(0,0,0,.65)'; ctx.shadowBlur = 30 * p;
  ctx.fillStyle = `rgba(250,248,242,${p})`;
  ctx.fillRect(-W / 2 - tepi * p, -H / 2 - tepi * p, W + tepi * 2 * p, H + (tepi + bawah) * p);
  ctx.shadowBlur = 0;
  ctx.drawImage(jepret, -W / 2, -H / 2, W, H);
  const muncul = smoothstep(0.9, 1.5, tau), dasar = H / 2;
  tulis(ctx, a.judul, 0, dasar + 32 * u, 19 * u, { tebal: 800, warna: '#14233c', alpha: muncul, maks: W });
  // tanpa judul, baris angka naik ke tengah bingkai bawah
  tulis(ctx, `${group(a.km)} km  ·  ${a.trip} perjalanan  ·  ${a.tahun}`, 0, dasar + (a.judul ? 54 : 40) * u, (a.judul ? 11 : 13) * u, { warna: '#55657d', alpha: muncul, maks: W });
  // cap
  const cap = smoothstep(1.7, 2, tau);
  if (cap > 0) {
    ctx.translate(W / 2 - 42 * u, -H / 2 + 42 * u);
    ctx.rotate(0.22);
    const s = lerp(1.8, 1, cap);
    ctx.scale(s, s);
    ctx.globalAlpha = cap * 0.92;
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2 * u;
    for (const r of [32, 27]) { ctx.beginPath(); ctx.arc(0, 0, r * u, 0, Math.PI * 2); ctx.stroke(); }
    tulis(ctx, 'TIME', 0, -3 * u, 10 * u, { tebal: 800, alpha: cap });
    tulis(ctx, 'TRAVELER', 0, 10 * u, 8.5 * u, { tebal: 800, alpha: cap });
  }
  ctx.restore();
}

function konstelasi({ ctx, vw, vh, u, tau, m, px }) {
  const a = angka(m);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const dipakai = [];
  passedCities(m).slice(0, 80).forEach((c, i) => {
    const [x, y] = px(c.x, c.y);
    // bintang yang terlalu rapat dilewati supaya tidak menggumpal
    if (dipakai.some(([a, b]) => Math.hypot(a - x, b - y) < 16 * u)) return;
    dipakai.push([x, y]);
    const p = smoothstep(0.5 + (i % 14) * 0.11, 1 + (i % 14) * 0.11, tau);
    if (p <= 0 || x < 0 || x > vw || y < 0 || y > vh * 0.7) return;
    const r = (3.5 + 2 * Math.sin(tau * 4 + i * 1.7)) * u * p;
    ctx.globalAlpha = p;
    ctx.strokeStyle = '#dbeafe'; ctx.lineWidth = 1 * u;
    ctx.beginPath(); ctx.moveTo(x - r * 2, y); ctx.lineTo(x + r * 2, y); ctx.moveTo(x, y - r * 2); ctx.lineTo(x, y + r * 2); ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(x, y, r * 0.55, 0, Math.PI * 2); ctx.fill();
  });
  ctx.restore();
  const p = smoothstep(1.4, 2.2, tau);
  tulis(ctx, 'RASI PERJALANAN', vw / 2, vh * 0.74, 11 * u, { tebal: 700, warna: '#9fdcff', alpha: p });
  tulis(ctx, a.judul, vw / 2, vh * 0.74 + 30 * u, 24 * u, { tebal: 800, alpha: p, maks: vw - 32 });
  tulis(ctx, `${group(a.km)} km  ·  ${a.tahun}`, vw / 2, vh * 0.74 + (a.judul ? 52 : 24) * u, 13 * u, { alpha: p * 0.85 });
}

function kembang({ ctx, vw, vh, u, tau, m }) {
  const a = angka(m);
  redup(ctx, vw, vh, 0.6 * smoothstep(0, 0.6, tau));
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  for (let k = 0; k < 16; k++) {
    const umur = tau - 0.25 - k * 0.27;
    if (umur <= 0 || umur > 1.6) continue;
    const cx = vw * (0.14 + 0.72 * hash(k + 1)), cy = vh * (0.12 + 0.5 * hash(k + 31));
    const trip = m.trips[Math.floor(hash(k + 7) * m.trips.length)];
    const warna = rgbCss(k % 3 === 0 || !trip ? [1, 0.85, 0.4] : trip.rgb);
    const besar = (70 + 60 * hash(k + 5)) * u;
    const posisi = (sudut, laju, t) => {
      const d = besar * laju * (1 - Math.exp(-3.2 * t));
      return [cx + Math.cos(sudut) * d, cy + Math.sin(sudut) * d + 38 * u * t * t];
    };
    ctx.strokeStyle = warna;
    ctx.lineWidth = 2.4 * u * (1 - umur / 1.8);
    ctx.globalAlpha = 1 - smoothstep(0.7, 1.6, umur);
    ctx.beginPath();
    for (let i = 0; i < 44; i++) {
      const sudut = (i / 44) * Math.PI * 2 + hash(k * 50 + i) * 0.3, laju = 0.45 + 0.65 * hash(k * 80 + i);
      const [x0, y0] = posisi(sudut, laju, Math.max(0, umur - 0.14)), [x1, y1] = posisi(sudut, laju, umur);
      ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
    }
    ctx.stroke();
  }
  ctx.restore();
  const p = smoothstep(0.5, 1.2, tau), s = lerp(0.6, 1, easeInOutCubic(p));
  tulis(ctx, group(a.km * smoothstep(0.5, 2.4, tau)) + ' km', vw / 2, vh * 0.44, 52 * u * s, { tebal: 800, alpha: p, maks: vw - 24 });
  tulis(ctx, a.judul, vw / 2, vh * 0.44 + 32 * u, 16 * u, { alpha: p, maks: vw - 32 });
  tulis(ctx, 'sampai jumpa di perjalanan berikutnya', vw / 2, vh * 0.44 + (a.judul ? 56 : 34) * u, 11.5 * u, { tebal: 500, warna: '#9fdcff', alpha: smoothstep(2.2, 3, tau), maks: vw - 32 });
}

function kredit({ ctx, vw, vh, u, tau, To, m }) {
  const a = angka(m);
  redup(ctx, vw, vh, 0.86 * smoothstep(0, 0.6, tau));
  const semua = passedCities(m).map((c) => c.name);
  const maks = 16, nama = semua.length <= maks ? semua : Array.from({ length: maks }, (_, i) => semua[Math.floor((i * semua.length) / maks)]);
  const isi = [
    ...(a.judul ? [[a.judul, 24, 800]] : []), [a.tahun, 13, 500, '#9fdcff'], [''],
    ...(nama.length ? [['DAERAH YANG DILEWATI', 10.5, 700, '#9fb3c8'], ...nama.map((n) => [n, 17, 600])] : []),
    ...(semua.length > nama.length ? [[`+ ${semua.length - nama.length} lainnya`, 12, 500, '#9fb3c8']] : []),
    [''], ['JARAK', 10.5, 700, '#9fb3c8'], [`${group(a.km)} km`, 20, 800],
    ['PERJALANAN', 10.5, 700, '#9fb3c8'], [String(a.trip), 20, 800], [''], ['— tamat —', 15, 600],
  ];
  const jarak = 27 * u;
  // baris terakhir berhenti di tengah layar menjelang akhir
  const dari = vh * 0.72, ke = vh * 0.42 - (isi.length - 1) * jarak;
  const y = lerp(dari, ke, clamp(tau / Math.max(1, To - 0.9), 0, 1));
  isi.forEach(([t, ukuran, tebal, warna], i) => {
    const yy = y + i * jarak;
    const pudar = smoothstep(vh * 0.04, vh * 0.16, yy) * (1 - smoothstep(vh * 0.66, vh * 0.76, yy));
    if (t && pudar > 0) tulis(ctx, t, vw / 2, yy, ukuran * u, { tebal, warna, alpha: pudar * smoothstep(0.1, 0.6, tau), maks: vw - 32 });
  });
}

function angkasa({ ctx, vw, vh, u, tau, m }) {
  const a = angka(m), p = smoothstep(2.2, 3.2, tau);
  tulis(ctx, `${group(a.km)} km`, vw / 2, vh * 0.79, 40 * u, { tebal: 800, alpha: p });
  tulis(ctx, a.judul, vw / 2, vh * 0.79 + 28 * u, 15 * u, { alpha: p, maks: vw - 32 });
  tulis(ctx, 'sampai jumpa di perjalanan berikutnya', vw / 2, vh * 0.14, 12 * u, { tebal: 500, warna: '#9fdcff', alpha: smoothstep(3, 3.8, tau), maks: vw - 32 });
}
