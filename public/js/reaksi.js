// Tombol reaksi 3D di beranda: globe, gunung, api — ketuk, ikon kecil beterbangan, hitungannya dipakai bersama.
import { ambilStat, kirimStat } from './api.js';

const diam = matchMedia('(prefers-reduced-motion: reduce)');
const N = 36, S = 112;

// ---------- globe ----------
// daratan disederhanakan: [lintang, bujur, jari-jari derajat]
const DARAT = [[50,10,18],[55,60,28],[55,105,30],[30,80,20],[35,110,17],[5,20,24],[-15,25,17],[22,10,20],[23,45,11],[0,102,7],[-7,110,5],[0,114,7],[-2,121,5],[-4,138,7],[-25,134,17],[45,-100,27],[65,-110,22],[18,-98,9],[-8,-60,22],[-30,-64,13],[73,-40,14]];

function buatFrameGlobe(rot) {
  const c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d'), img = x.createImageData(S, S), d = img.data, R = Math.PI / 180, cs = Math.cos(0.3), sn = Math.sin(0.3);
  const titik = DARAT.map(([a, o, r]) => [Math.cos(a * R) * Math.sin(o * R), Math.sin(a * R), Math.cos(a * R) * Math.cos(o * R), Math.cos(r * R)]);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const px = (i + 0.5) / S * 2 - 1, py = 1 - (j + 0.5) / S * 2, q = 1 - px * px - py * py;
    if (q <= 0) continue;
    const pz = Math.sqrt(q), y = py * cs - pz * sn, z = py * sn + pz * cs;
    const X = px * Math.cos(rot) + z * Math.sin(rot), Z = z * Math.cos(rot) - px * Math.sin(rot);
    const kasar = 0.012 * Math.sin(X * 23 + y * 11) * Math.sin(Z * 19 - y * 17);
    const darat = titik.some((t) => X * t[0] + y * t[1] + Z * t[2] + kasar > t[3]);
    const terang = 0.3 + 0.8 * Math.max(0, -0.45 * px + 0.5 * py + 0.74 * pz), tepi = (1 - pz) ** 2.5;
    const kilau = Math.max(0, -0.4 * px + 0.45 * py + 0.8 * pz) ** 30 * 150;
    const w = darat ? [92, 214, 130] : [28, 104, 214], o = (j * S + i) * 4;
    for (let k = 0; k < 3; k++) d[o + k] = w[k] * terang + [110, 190, 255][k] * tepi + kilau;
    d[o + 3] = Math.min(255, q * S * 12);
  }
  x.putImageData(img, 0, 0);
  return c;
}

// ---------- gunung (mesh rendah-poli: punggungan tak rata, salju bergerigi, satu puncak kecil di samping) ----------
const CAHAYA = (() => { const v = [-0.65, 0.5, 0.57], l = Math.hypot(...v); return v.map((n) => n / l); })();
const acak = (i, j) => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return v - Math.floor(v); };

// satu kerucut gunung: cincin dari kaki ke puncak, sisi selang-seling jadi punggungan dan lembah
function kerucut(cx, cz, jari, tinggi, benih) {
  const SISI = 14, CINCIN = [0, 0.2, 0.4, 0.58, 0.76, 0.9], segi = [];
  const V = CINCIN.map((h, k) => Array.from({ length: SISI }, (_, i) => {
    const a = (i + (k % 2) * 0.35) / SISI * Math.PI * 2;
    const punggung = i % 2 ? 0.80 : 1.14;
    const r = jari * (1 - h) ** 1.25 * punggung * (0.9 + 0.2 * acak(i + benih, k));
    const y = h * tinggi + (k ? (acak(k + benih, i) - 0.5) * 0.09 * tinggi : 0);
    return [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r];
  }));
  const puncak = [cx + 0.03, tinggi, cz - 0.02];
  // batas salju naik-turun per sisi supaya ujungnya bergerigi, bukan garis lurus
  const tambah = (t, i, k) => {
    const h = (t[0][1] + t[1][1] + t[2][1]) / 3 / tinggi;
    segi.push({ t, salju: h > 0.56 + (i % 2 ? 0.14 : -0.08) + (acak(i, k + benih) - 0.5) * 0.08, h });
  };
  for (let i = 0; i < SISI; i++) {
    const j = (i + 1) % SISI;
    for (let k = 0; k < V.length - 1; k++) {
      tambah([V[k][i], V[k + 1][i], V[k][j]], i, k);
      tambah([V[k][j], V[k + 1][i], V[k + 1][j]], i, k);
    }
    tambah([V[V.length - 1][i], puncak, V[V.length - 1][j]], i, 9);
  }
  return segi;
}
const GUNUNG_3D = [...kerucut(-0.08, 0, 0.88, 1.38, 1), ...kerucut(0.52, 0.22, 0.52, 0.76, 7)];

function buatFrameGunung(rot) {
  const c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d');
  const cr = Math.cos(rot), sr = Math.sin(rot), ct = Math.cos(0.3), st = Math.sin(0.3);
  const putar = ([vx, vy, vz]) => {
    const rx = vx * cr + vz * sr, rz = -vx * sr + vz * cr, y = vy - 0.55;
    return [rx, y * ct - rz * st, y * st + rz * ct];
  };
  const sk = S * 0.49;
  const segi = GUNUNG_3D.map((g) => {
    const [a, b, d] = g.t.map(putar);
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...n) || 1;
    const terang = Math.max(0, (n[0] * CAHAYA[0] + n[1] * CAHAYA[1] + n[2] * CAHAYA[2]) / l);
    return { P: [a, b, d], terang, salju: g.salju, h: g.h, dalam: (a[2] + b[2] + d[2]) / 3 };
  }).sort((p, q) => p.dalam - q.dalam); // z besar = dekat penonton, digambar belakangan
  for (const { P, terang, salju, h } of segi) {
    const gelap = salju ? [112, 140, 190] : [52, 40, 66];
    const muda = salju ? [255, 255, 255] : lerp3([96, 150, 92], [196, 150, 112], Math.min(1, h * 2.2));
    const w = lerp3(gelap, muda, Math.min(1, terang * 1.15)).map(Math.round);
    x.fillStyle = x.strokeStyle = `rgb(${w})`;
    x.beginPath();
    P.forEach((p, i) => x[i ? 'lineTo' : 'moveTo'](S * 0.5 + p[0] * sk, S * 0.52 - p[1] * sk));
    x.closePath(); x.fill(); x.lineWidth = 0.8; x.stroke(); // stroke menutup celah antar segitiga
  }
  return c;
}

// ---------- api (tiga lapis lidah api; semua goyangan kelipatan bulat dari fase supaya putarannya mulus) ----------
function lerp3(a, b, k) { return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; }

function buatFrameApi(fase) {
  const c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d');
  x.scale(S / 100, S / 100);
  const g1 = Math.sin(fase), g2 = Math.sin(fase * 2 + 1.7), g3 = Math.sin(fase * 3 + 0.6);
  const isi = (warna, y0, y1) => {
    const gr = x.createLinearGradient(0, y0, 0, y1);
    warna.forEach((w, i) => gr.addColorStop(i / (warna.length - 1), w));
    x.fillStyle = gr; x.fill();
  };

  // luar: ujung utama meliuk, satu lidah tinggi di kanan, satu pendek di kiri
  x.beginPath();
  x.moveTo(50, 96);
  x.bezierCurveTo(27, 96, 13, 80, 15, 61);
  x.bezierCurveTo(16, 50, 20, 43, 22 + g2 * 3, 30 + g3 * 3);       // lidah kiri
  x.bezierCurveTo(27, 38, 29, 43, 35, 45);
  x.bezierCurveTo(31, 30, 45 + g2 * 3, 22, 52 + g1 * 5, 3 + g3 * 2); // ujung utama
  x.bezierCurveTo(52 + g2 * 3, 19, 64, 27, 68, 42);
  x.bezierCurveTo(73, 39, 76, 32, 75 + g3 * 4, 21 - g2 * 3);        // lidah kanan
  x.bezierCurveTo(85, 34, 87, 48, 86, 62);
  x.bezierCurveTo(85, 82, 72, 96, 50, 96);
  isi(['#ff5a1f', '#ff3b12', '#d8121f'], 5, 96);

  // tengah: jingga
  x.beginPath();
  x.moveTo(50, 95);
  x.bezierCurveTo(33, 95, 24, 83, 27, 68);
  x.bezierCurveTo(29, 58, 36, 55, 37 + g3 * 2, 44 + g1 * 2);
  x.bezierCurveTo(42, 50, 44, 53, 48, 53);
  x.bezierCurveTo(45, 42, 52, 36, 58 - g1 * 4, 24 + g2 * 3);
  x.bezierCurveTo(60, 42, 76, 50, 74, 69);
  x.bezierCurveTo(75, 85, 65, 95, 50, 95);
  isi(['#ffb21a', '#ff8a00'], 25, 95);

  // inti: kuning ke putih
  x.beginPath();
  x.moveTo(50, 94);
  x.bezierCurveTo(39, 94, 34, 86, 36, 78);
  x.bezierCurveTo(38, 68, 49, 64, 52 + g2 * 3, 50 + g3 * 3);
  x.bezierCurveTo(54, 64, 66, 69, 65, 80);
  x.bezierCurveTo(65, 89, 59, 94, 50, 94);
  isi(['#ffd21f', '#ffe45c', '#fffbe0'], 52, 94);
  return c;
}

const JENIS = {
  globe: { buat: buatFrameGlobe, kunci: 'tt-reaksi' },
  gunung: { buat: buatFrameGunung, kunci: 'tt-reaksi-gunung' },
  api: { buat: buatFrameApi, kunci: 'tt-reaksi-api' },
};

function pasang(kartu) {
  const jenis = kartu.dataset.jenis, info = JENIS[jenis], label = kartu.dataset.label || jenis;
  if (!info) return;
  const tombol = kartu.querySelector('button'), ikon = tombol.querySelector('canvas'), angka = tombol.querySelector('b');
  const lapis = kartu.querySelector('.terbang'), g = lapis.getContext('2d'), ig = ikon.getContext('2d');
  const frame = Array.from({ length: N }, (_, i) => info.buat(-i / N * Math.PI * 2));
  let partikel = [], total = null, antre = 0, kirim = false, terlihat = false, jalan = false, lalu = 0;
  let lokal = 0;
  try { lokal = +localStorage.getItem(info.kunci) || 0; } catch { /* diblokir */ }

  const tulis = () => {
    const v = total == null ? lokal : total + antre;
    angka.textContent = v.toLocaleString('id-ID', v >= 10000 ? { notation: 'compact', maximumFractionDigits: 1 } : {});
    tombol.setAttribute('aria-label', `Kirim reaksi ${label}, sudah ${v}`);
    const kecil = kartu.querySelector('small');
    if (kecil) kecil.textContent = label;
    const status = document.getElementById('reaksiStatus');
    if (status) status.textContent = total == null ? 'Hitungan ini baru tersimpan di perangkatmu.' : 'Dihitung bareng semua pengunjung.';
  };
  const lempar = (milik) => {
    if (diam.matches || partikel.length > 50) return;
    const W = lapis.clientWidth, H = lapis.clientHeight, a = tombol.getBoundingClientRect(), b = lapis.getBoundingClientRect();
    partikel.push({
      x: milik ? a.left - b.left + a.width * (0.2 + Math.random() * 0.6) : Math.random() * W, y: milik ? a.top - b.top : H - 20,
      vx: (Math.random() - 0.5) * 50, vy: -(90 + Math.random() * 110), u: 16 + Math.random() * 24, t: 0, f: Math.random() * N,
    });
  };
  const gambar = (kini) => {
    const dt = Math.min(0.05, (kini - lalu) / 1000); lalu = kini;
    const dpr = Math.min(2, devicePixelRatio || 1), W = lapis.clientWidth, H = lapis.clientHeight;
    if (lapis.width !== Math.round(W * dpr) || lapis.height !== Math.round(H * dpr)) { lapis.width = Math.round(W * dpr); lapis.height = Math.round(H * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const putar = diam.matches ? 0 : kini / 90;
    ig.clearRect(0, 0, S, S); ig.drawImage(frame[Math.floor(putar) % N], 0, 0);
    partikel = partikel.filter((p) => (p.t += dt) < 2.2);
    for (const p of partikel) {
      p.x += (p.vx + Math.sin(p.t * 5 + p.f) * 30) * dt; p.y += p.vy * dt;
      const u = p.u * Math.min(1, p.t * 6);
      g.globalAlpha = Math.min(1, (2.2 - p.t) * 1.4);
      g.drawImage(frame[Math.floor(p.f + p.t * 24) % N], p.x - u / 2, p.y - u / 2, u, u);
    }
    jalan = terlihat && (!diam.matches || partikel.length > 0);
    if (jalan) requestAnimationFrame(gambar);
  };
  const mulai = () => { if (!jalan) { jalan = true; lalu = performance.now(); requestAnimationFrame(gambar); } };

  async function sinkron() {
    if (kirim) return;
    kirim = true;
    const n = Math.min(40, antre);
    try {
      const data = await (n ? kirimStat({ aksi: 'reaksi', jenis, n }) : ambilStat());
      const j = data && { total: data.reaksi[jenis], tercatat: data.tercatat };
      if (j && Number.isFinite(j.total)) {
        const dariOrang = total == null ? 0 : j.total - total - (j.tercatat ? n : 0);
        if (j.tercatat) antre -= n;
        total = j.total;
        for (let i = 0; i < Math.min(8, dariOrang); i++) setTimeout(() => { lempar(false); mulai(); }, i * 220);
        tulis();
      }
    } catch { /* offline */ }
    kirim = false;
  }

  tombol.addEventListener('click', () => {
    antre++; lokal++;
    try { localStorage.setItem(info.kunci, lokal); } catch { /* penuh */ }
    navigator.vibrate?.(12);
    tombol.animate?.([{ transform: 'scale(.92)' }, { transform: 'scale(1)' }], { duration: diam.matches ? 0 : 220 });
    lempar(true); tulis(); mulai();
  });
  new IntersectionObserver(([e]) => { terlihat = e.isIntersecting; if (terlihat) { mulai(); sinkron(); } }).observe(kartu);
  let detik = 0;
  setInterval(() => { detik++; if (!document.hidden && (antre || (terlihat && detik % 5 === 0))) sinkron(); }, 1200);
  tulis();
}

export function initReaksi() {
  const bagian = document.getElementById('reaksi');
  if (!bagian) return;
  bagian.querySelectorAll('.reaksi-kartu').forEach(pasang);
}
