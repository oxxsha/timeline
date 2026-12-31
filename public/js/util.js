// Helper umum: matematika, proyeksi Web Mercator, warna, format angka & tanggal (Indonesia).

export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
export const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
// pergerakan halus yang tidak bergantung frame-rate
export const damp = (cur, target, rate, dt) => lerp(cur, target, 1 - Math.exp(-rate * dt));
export const dampAngle = (cur, target, rate, dt) => {
  let d = ((target - cur + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  return cur + d * (1 - Math.exp(-rate * dt));
};

// ---------- Web Mercator (koordinat ternormalisasi 0..1) ----------
export const EARTH_KM = 40075.016686;
export const lngToX = (lng) => (lng + 180) / 360;
export const latToY = (lat) => {
  const s = Math.sin((clamp(lat, -85.05, 85.05) * Math.PI) / 180);
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
};
export const xToLng = (x) => x * 360 - 180;
export const yToLat = (y) => {
  const n = Math.PI - 2 * Math.PI * y;
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
};

// ---------- Warna ----------
export function hslToRgb(h, s, l) {
  h = (((h % 360) + 360) % 360) / 360;
  const f = (n) => {
    const k = (n + h * 12) % 12;
    const a = s * Math.min(l, 1 - l);
    return l - a * Math.max(-1, Math.min(k - 3, Math.min(9 - k, 1)));
  };
  return [f(0), f(8), f(4)];
}
// warna neon per perjalanan: golden angle supaya perjalanan berurutan beda jauh
export const tripRgb = (i) => hslToRgb(i * 137.508 + 188, 0.92, 0.6);
export const rgbCss = (c, a = 1) =>
  `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${a})`;
export const mixRgb = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const rgbHex = (c) =>
  (Math.round(clamp(c[0], 0, 1) * 255) << 16) | (Math.round(clamp(c[1], 0, 1) * 255) << 8) | Math.round(clamp(c[2], 0, 1) * 255);

// ---------- Format angka (pemisah ribuan titik, desimal koma) ----------
export const group = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
export const fmtKm = (km) => (km < 10 ? km.toFixed(1).replace('.', ',') : group(km));

// ---------- Tanggal (memakai offset zona waktu dari data, bukan zona browser) ----------
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const DAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
export function parts(t, tzMin = 0) {
  const d = new Date((t + tzMin * 60) * 1000);
  return {
    y: d.getUTCFullYear(), mo: d.getUTCMonth(), d: d.getUTCDate(),
    h: d.getUTCHours(), mi: d.getUTCMinutes(), wd: d.getUTCDay(),
  };
}
const p2 = (n) => String(n).padStart(2, '0');
export const fmtClock = (t, tz) => { const p = parts(t, tz); return `${p2(p.h)}:${p2(p.mi)}`; };
export const fmtDate = (t, tz) => { const p = parts(t, tz); return `${DAYS[p.wd]}, ${p.d} ${MONTHS[p.mo]} ${p.y}`; };
export const fmtDateShort = (t, tz) => { const p = parts(t, tz); return `${p.d} ${MONTHS[p.mo]}`; };
export const fmtMonthYear = (t, tz) => { const p = parts(t, tz); return `${MONTHS[p.mo]} ${p.y}`; };
export const localDayKey = (t, tz) => { const p = parts(t, tz); return `${p.y}-${p.mo}-${p.d}`; };
export const localHour = (t, tz) => { const p = parts(t, tz); return p.h + p.mi / 60; };
export const fmtDuration = (sec) => {
  const m = Math.round(sec / 60);
  if (m < 60) return `${m} mnt`;
  const h = Math.floor(m / 60);
  return `${h} j ${m % 60} mnt`;
};

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
