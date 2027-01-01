// Isi panel Pengaturan yang dibuat dinamis: gaya garis, warna jalur, outro, sensor, dan pratinjau.
import { $$, group } from './util.js';
import { style } from './colors.js';
import { PALET, GRUP, palet, gradasi } from './palet.js';
import { GAYA, gores, komet, Jejak } from './garis.js';
import { opts, setOpt } from './extras.js';
import { OUTRO } from './outro.js';

const ID = (i) => document.getElementById(i);
const RADIUS = [100, 200, 300, 500, 750, 1000, 1500, 2000, 3000, 5000];
const IKON_GARIS = {
  solid: '<path d="M3 6h28"/>',
  putus: '<path d="M3 6h28" stroke-dasharray="6 6"/>',
  titik: '<path d="M3 6h28" stroke-dasharray="0.1 6.9"/>',
  tipis: '<path d="M3 6h28" style="stroke-width:1.2"/>',
  komet: '<path d="M2 6L29 3.5V8.500Z" fill="currentColor" stroke="none"/><circle cx="29" cy="6" r="3" fill="currentColor" stroke="none"/>',
};
const KLASIK = [
  ['pelangi', 'Warni', 'linear-gradient(90deg,#dfe9ff,#ffe36e,#6dffb0,#ff5cb0,#6cc4ff)'],
  ['satu', 'Satu', () => style.color],
  ['rgb', 'RGB', 'linear-gradient(90deg,#f00,#0f0,#00f)'],
  ['waktu', 'Waktu', 'linear-gradient(90deg,#33c9f5,#8a5cf5,#f55cc0,#f5b84d)'],
  ['gradiasi', 'Gradiasi', () => `linear-gradient(90deg,${style.color},${style.color2})`],
];
const SEMUA_WARNA = [...KLASIK, ...Object.entries(PALET).map(([id, p]) => [id, p.nama, `linear-gradient(90deg,${p.w.join(',')})`])];

// kumpulan tombol pilihan tunggal
function tombol(wadah, daftar, isi) {
  for (const d of daftar) {
    const b = document.createElement('button');
    b.type = 'button'; b.setAttribute('role', 'radio'); b.dataset.v = d[0];
    b.innerHTML = isi(d);
    wadah.appendChild(b);
  }
}
const tandai = (wadah, v) => $$('button[data-v]', wadah).forEach((b) => { const on = b.dataset.v === v; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
const klik = (wadah, fn) => wadah.addEventListener('click', (e) => { const b = e.target.closest('button[data-v]'); if (b) fn(b.dataset.v); });

export function initPengaturan({ seg, repaint, replan, sensorUlang, lihatOutro, gantiFile }) {
  // ----- gaya garis -----
  const garis = ID('pilihGaris');
  tombol(garis, GAYA, ([v, t]) => `<svg viewBox="0 0 34 12" aria-hidden="true">${IKON_GARIS[v]}</svg><span>${t}</span>`);
  tandai(garis, opts.garis);
  klik(garis, (v) => { setOpt('garis', v); tandai(garis, v); });

  // ----- warna jalur -----
  const wadah = ID('pilihWarna');
  const byId = new Map(SEMUA_WARNA.map((w) => [w[0], w]));
  for (const [nama, ids] of [['Dasar', KLASIK.map((k) => k[0])], ...GRUP]) {
    const h = document.createElement('h4'); h.textContent = nama;
    const g = document.createElement('div'); g.className = 'pilih warna';
    tombol(g, ids.map((i) => byId.get(i)), ([, t]) => `<i></i><span>${t}</span>`);
    wadah.append(h, g);
  }
  const segarWarna = () => {
    $$('button[data-v]', wadah).forEach((b) => { const bg = byId.get(b.dataset.v)[2]; b.firstChild.style.background = typeof bg === 'function' ? bg() : bg; });
    tandai(wadah, style.mode);
    ID('namaWarna').textContent = byId.get(style.mode)?.[1] || '';
    ID('boxWarna').classList.toggle('hidden', style.mode !== 'satu' && style.mode !== 'gradiasi');
    ID('warnaDua').classList.toggle('hidden', style.mode !== 'gradiasi');
    ID('labelWarna').textContent = style.mode === 'gradiasi' ? 'Dari → ke' : 'Pilih warna';
  };
  if (!byId.has(style.mode)) style.mode = 'pelangi';
  klik(wadah, (v) => { style.mode = v; repaint(); segarWarna(); });
  for (const [id, kunci] of [['warnaSatu', 'color'], ['warnaDua', 'color2']]) {
    ID(id).value = style[kunci];
    ID(id).addEventListener('input', (e) => { style[kunci] = e.target.value; repaint(); segarWarna(); });
  }
  segarWarna();

  // ----- outro -----
  const outro = ID('pilihOutro');
  tombol(outro, Object.entries(OUTRO), ([, o]) => `<span>${o.nama}</span>`);
  const segarOutro = () => {
    if (!OUTRO[opts.outro]) opts.outro = 'klasik';
    tandai(outro, opts.outro);
    ID('ketOutro').textContent = OUTRO[opts.outro].ket + ' Berlaku di mode Sinematik.';
  };
  klik(outro, (v) => { setOpt('outro', v); segarOutro(); replan(); });
  segarOutro();
  ID('btnLihatOutro').onclick = lihatOutro;

  // ----- sensor -----
  const radius = ID('radius');
  const tulisRadius = (m) => { ID('nilaiRadius').textContent = m < 1000 ? `${m} m` : `${String(m / 1000).replace('.', ',')} km`; };
  radius.value = Math.max(0, RADIUS.indexOf(+opts.radius));
  tulisRadius(RADIUS[radius.value]);
  const segarSensor = () => ID('boxSensor').classList.toggle('hidden', opts.sensor === 'mati');
  seg('segSensor', opts.sensor, (v) => { setOpt('sensor', v); segarSensor(); sensorUlang(); });
  radius.addEventListener('input', () => tulisRadius(RADIUS[radius.value]));
  radius.addEventListener('change', () => { setOpt('radius', String(RADIUS[radius.value])); sensorUlang(); });
  seg('segBlur', opts.blur, (v) => setOpt('blur', v));
  segarSensor();

  ID('btnGanti').onclick = gantiFile;
}

export function ketSensor(jumlah) {
  ID('ketSensor').textContent = opts.sensor === 'mati' ? 'Rumah dan tempat singgahmu terlihat apa adanya di video.'
    : jumlah == null ? 'Aktif begitu data dimuat.' : `${group(jumlah)} area disensor.`;
}

// pratinjau: satu jalur contoh dengan gaya dan warna yang sedang dipilih
const BULAN_WARNA = ['#dfe9ff', '#ffe36e', '#6dffb0', '#ffa45c', '#ff5cb0', '#b98cff', '#6cc4ff'];
export function gambarPratinjau(jam) {
  const c = ID('pratinjau');
  const w = c.clientWidth, h = c.clientHeight;
  if (!w) return;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
  const ctx = c.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const pl = palet(style);
  const warna = pl ? gradasi(ctx, pl, w, h * 1.3, jam)
    : style.mode === 'satu' ? style.color
      : style.mode === 'rgb' ? `hsl(${(jam * 60) % 360} 100% 60%)`
        : style.mode === 'waktu' ? '#8a5cf5' : BULAN_WARNA[2];
  const jejak = new Jejak();
  jejak.moveTo(16, h * 0.72);
  for (let i = 1; i <= 60; i++) {
    const t = i / 60;
    jejak.lineTo(16 + t * (w - 32), h * (0.72 - 0.4 * t) + Math.sin(t * Math.PI * 3) * h * 0.18);
  }
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const pendar = { mati: 0, lembut: 1, sedang: 1.8 }[opts.pendar] ?? 1;
  const gaya = opts.garis;
  if (gaya === 'komet') {
    gores(ctx, jejak.ekor(), { warna, lebar: 1.2, alpha: 0.22 });
    if (pendar) komet(ctx, jejak, warna, 14, w * 0.75, 0.2 * pendar);
    komet(ctx, jejak, warna, 7, w * 0.75);
    komet(ctx, jejak, '#fff', 2.4, w * 0.22, 0.8);
  } else {
    const p = jejak.ekor();
    if (pendar) gores(ctx, p, { warna, lebar: 11, inti: 3.4, alpha: 0.14 * pendar, gaya });
    if (pl?.tepi) gores(ctx, p, { warna: pl.tepi, lebar: 5.4, inti: 3.4, alpha: 0.75, gaya });
    gores(ctx, p, { warna, lebar: 3.4, gaya });
  }
  ctx.globalAlpha = 1;
}
