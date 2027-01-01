// Gaya "Sinematik": zoom pembuka, bingkai per hari, garis bercahaya, lengkung lompatan, penutup seluruh rute.
import { clamp, damp, localDayKey } from './util.js';
import { passedCities, CITIES } from './cities.js';
import { opts } from './extras.js';
import { style } from './colors.js';
import { drawPhoto } from './studio.js';

export const cine = () => opts.gaya === 'sinematik';
const WARNA = ['#f4f7ff', '#ffe36e', '#6dffb0', '#ffa45c', '#ff5cb0', '#b98cff', '#6cc4ff'];
const warna = (m, t) => (style.mode === 'pelangi' ? WARNA[new Date((t.a + m.tz * 60) * 1000).getUTCMonth() % WARNA.length] : t.css);
const gabung = (list) => list.reduce((b, t) => [Math.min(b[0], t.bounds[0]), Math.min(b[1], t.bounds[1]), Math.max(b[2], t.bounds[2]), Math.max(b[3], t.bounds[3])], [1, 1, 0, 0]);

export function cineCamera(mode, idx, dt) {
  const m = mode.model, laju = mode.app.speed, s = mode.s;
  const akhir = mode.sched.length && s >= mode.sched[mode.sched.length - 1].s1 + 0.2;
  let b = m.bounds;
  if (!akhir) {
    const t = m.trips[Math.max(0, idx)], hari = localDayKey(t.a, m.tz);
    b = gabung(m.trips.filter((x) => localDayKey(x.a, m.tz) === hari));
  }
  const target = mode._fit(b, false);
  target.zoom -= 0.35;
  const intro = clamp(1 - s / (2.5 * laju), 0, 1);
  if (!mode.fc || mode.snap) mode.fc = { ...target, zoom: target.zoom - 5 * intro };
  else {
    const d = dt * clamp(laju, 1, 4);
    mode.fc.cx = damp(mode.fc.cx, target.cx, 2.6, d);
    mode.fc.cy = damp(mode.fc.cy, target.cy, 2.6, d);
    mode.fc.zoom = damp(mode.fc.zoom, target.zoom - 5 * intro * intro, 2.2, d);
  }
  mode._applyFc();
}

export function cineDraw(mode, ctx, vw, vh) {
  const m = mode.model, s = mode.s, cam = mode.cam, W = mode.W, dpr = mode.dpr;
  const px = (x, y) => [(x - cam.mx) * W + vw / 2, (y - cam.my) * W + vh / 2];
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  let head = null, prev = null;
  m.trips.forEach((t, i) => {
    const k = mode.sched[i];
    if (s < k.s0) return;
    const p = clamp((s - k.s0) / k.dur, 0, 1), aktif = p < 1, c = warna(m, t);
    const stroke = () => {
      ctx.strokeStyle = c;
      ctx.globalAlpha = aktif ? 0.28 : 0.14; ctx.lineWidth = 9; ctx.stroke();
      ctx.globalAlpha = aktif ? 1 : 0.7; ctx.lineWidth = aktif ? 2.8 : 1.8;
      ctx.shadowColor = c; ctx.shadowBlur = aktif ? 10 * dpr : 0; ctx.stroke();
      ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    };
    // lompatan jauh (pesawat/kapal) digambar melengkung
    const lengkung = (a, b) => {
      const A = px(a[0], a[1]), B = px(b[0], b[1]);
      ctx.beginPath(); ctx.moveTo(...A);
      ctx.quadraticCurveTo((A[0] + B[0]) / 2 + (B[1] - A[1]) * 0.18, (A[1] + B[1]) / 2 - (B[0] - A[0]) * 0.18, ...B);
      stroke();
    };
    const awal = [t.xy[0], t.xy[1]], ujung = [t.xy[(t.n - 1) * 2], t.xy[(t.n - 1) * 2 + 1]];
    if (prev && Math.hypot(awal[0] - prev[0], awal[1] - prev[1]) * m.K > 80) lengkung(prev, awal);
    prev = ujung;
    if (/FLY/i.test(t.m) && !aktif) lengkung(awal, ujung);
    else { mode._trace(ctx, t, aktif ? t.indexAt(p) : null); stroke(); }
    if (aktif) head = t.at(p);
  });

  // label kota: titik + nama di sampingnya
  ctx.font = '600 12px Poppins, system-ui, sans-serif';
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  const T = mode.getT(), pakai = [];
  const kota = new Set(CITIES.map((c) => c.name));
  const list = passedCities(m).filter((c) => c.T <= T).sort((a, b) => kota.has(b.name) - kota.has(a.name));
  for (const c of list) {
    const [x, y] = px(c.x, c.y), w = ctx.measureText(c.name).width + 12;
    if (x < 0 || x + w > vw || y < vh * 0.18 || y > vh * 0.72) continue;
    if (pakai.some((q) => Math.abs(q[1] - y) < 18 && x < q[0] + q[2] && q[0] < x + w)) continue;
    pakai.push([x, y, w]);
    ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.7)';
    ctx.strokeText(c.name, x + 7, y); ctx.fillText(c.name, x + 7, y);
  }
  ctx.textBaseline = 'alphabetic';
  if (head) {
    const [x, y] = px(head[0], head[1]);
    ctx.beginPath(); ctx.arc(x, y, 4.5, 0, Math.PI * 2);
    ctx.shadowColor = '#fff'; ctx.shadowBlur = 14 * dpr; ctx.fillStyle = '#fff'; ctx.fill(); ctx.shadowBlur = 0;
  }
  drawPhoto(mode, ctx, vw, vh);
}
