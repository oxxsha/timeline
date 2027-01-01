// Ikon kendaraan, judul perjalanan, dan notifikasi masuk kota.
import { drawPhoto } from './studio.js';
import { CITIES, passedCities } from './cities.js';

const get = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
export const opts = { judul: get('judul', ''), kendaraan: get('kendaraan', 'motor'), globe: get('globe', 'nyala'), daerah: get('daerah', 'nyala'), wm: get('wm', '© oxsha'), pendar: get('pendar', 'lembut'),
  garis: get('garis', 'solid'), outro: get('outro', 'klasik'), sensor: get('sensor', 'mati'), radius: get('radius', '500'), blur: get('blur', 'nyala') };
export const setOpt = (k, v) => { opts[k] = v; try { localStorage.setItem(k, v); } catch { /* penuh */ } };
const kota = new Set(CITIES.map((c) => c.name));
export const jumlahKota = (m) => passedCities(m).filter((c) => kota.has(c.name)).length;

export function judulTuring(m) {
  if (opts.judul) return opts.judul;
  const semua = passedCities(m), besar = semua.filter((c) => kota.has(c.name));
  const list = besar.length > 1 ? besar : semua;
  if (!list.length) return '';
  const a = list[0], jarak = (c) => Math.hypot(c.x - a.x, c.y - a.y);
  const b = list.reduce((p, c) => (jarak(c) > jarak(p) ? c : p), a);
  return a === b ? a.name : `${a.name} – ${b.name}`;
}

function box(ctx, x, y, w, h, r, fill) {
  ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2, w, h, r); ctx.fillStyle = fill; ctx.fill();
}

// tampak atas, moncong ke arah jalan
export function drawVehicle(ctx, x, y, ang) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
  ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 6;
  if (opts.kendaraan === 'mobil') {
    box(ctx, 0, 0, 24, 13, 5, '#fff'); box(ctx, 2, 0, 9, 10, 2, '#1e293b');
  } else {
    box(ctx, 10, 0, 8, 4, 2, '#111'); box(ctx, -10, 0, 9, 5, 2, '#111');
    box(ctx, 0, 0, 16, 7, 3.5, '#fff'); box(ctx, 5, 0, 2, 14, 1, '#fff');
    box(ctx, -2, 0, 7, 10, 4, '#38e8c8');
  }
  ctx.restore();
}

function banner(ctx, text, x, y, size, alpha, maxW) {
  ctx.save(); ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.font = `700 ${size}px -apple-system, Inter, system-ui, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const w = Math.min(maxW, ctx.measureText(text).width + size * 1.6);
  box(ctx, x, y, w, size * 2.1, size, 'rgba(8,14,26,.78)');
  ctx.fillStyle = '#fff'; ctx.fillText(text, x, y, w - size);
  ctx.restore();
}

export function drawOverlays(mode, ctx, m, hx, hy, vw, vh) {
  const s = mode.s, laju = mode.app.speed;
  drawPhoto(mode, ctx, vw, vh);
  const judul = judulTuring(m);
  if (judul && s < 4 * laju) banner(ctx, judul, vw / 2, vh * 0.3, 20, 4 - s / laju, vw - 24);
  let now = '', best = 6;
  for (const c of CITIES) { const d = Math.hypot(c.x - hx, c.y - hy) * m.K; if (d < best) { best = d; now = c.name; } }
  if (s < (mode.cityS || 0)) { mode.city = ''; mode.cityS = 0; } // diputar ulang / digeser mundur
  if (now && now !== mode.city) { mode.city = now; mode.cityS = s; }
  const age = (s - (mode.cityS || 0)) / laju;
  if (mode.city && age < 2.5) banner(ctx, `Masuk ${mode.city}`, vw / 2, vh * 0.68, 15, 2.5 - age, vw - 24);
}
