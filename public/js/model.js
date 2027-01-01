// Mengubah dataset ringkas -> model siap render: jalur dihaluskan (Catmull-Rom centripetal),
// diproyeksikan ke koordinat Mercator ternormalisasi, plus fungsi pencarian posisi menurut waktu.
import { lngToX, latToY, EARTH_KM, tripRgb, clamp, smoothstep, localDayKey } from './util.js';
import { CITIES, passedCities } from './cities.js';

const dist2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;

// Barry–Goldman, alpha 0.5 (tidak overshoot / membuat simpul di tikungan tajam)
function cr(p0, p1, p2, p3, t) {
  const f = (a, b) => Math.max(Math.pow(Math.sqrt(dist2(a, b)), 0.5), 1e-4);
  const t0 = 0, t1 = t0 + f(p0, p1), t2 = t1 + f(p1, p2), t3 = t2 + f(p2, p3);
  const u = t1 + (t2 - t1) * t;
  const out = [0, 0];
  for (let k = 0; k < 2; k++) {
    const A1 = ((t1 - u) / (t1 - t0)) * p0[k] + ((u - t0) / (t1 - t0)) * p1[k];
    const A2 = ((t2 - u) / (t2 - t1)) * p1[k] + ((u - t1) / (t2 - t1)) * p2[k];
    const A3 = ((t3 - u) / (t3 - t2)) * p2[k] + ((u - t2) / (t3 - t2)) * p3[k];
    const B1 = ((t2 - u) / (t2 - t0)) * A1 + ((u - t0) / (t2 - t0)) * A2;
    const B2 = ((t3 - u) / (t3 - t1)) * A2 + ((u - t1) / (t3 - t1)) * A3;
    out[k] = ((t2 - u) / (t2 - t1)) * B1 + ((u - t1) / (t2 - t1)) * B2;
  }
  return out;
}

function smoothPath(P, step) {
  // buang titik kembar berurutan
  const Q = [P[0]];
  for (let i = 1; i < P.length; i++) if (dist2(P[i], Q[Q.length - 1]) > (step * 0.05) ** 2) Q.push(P[i]);
  if (Q.length === 1) Q.push(P[P.length - 1]);
  const n = Q.length;
  const get = (i) =>
    i < 0 ? [2 * Q[0][0] - Q[1][0], 2 * Q[0][1] - Q[1][1]]
      : i >= n ? [2 * Q[n - 1][0] - Q[n - 2][0], 2 * Q[n - 1][1] - Q[n - 2][1]] : Q[i];
  const out = [];
  for (let i = 0; i < n - 1; i++) {
    const p0 = get(i - 1), p1 = Q[i], p2 = Q[i + 1], p3 = get(i + 2);
    const L = Math.sqrt(dist2(p1, p2));
    const m = Math.max(2, Math.ceil(L / step));
    for (let k = 0; k < m; k++) out.push(cr(p0, p1, p2, p3, k / m));
  }
  out.push(Q[n - 1]);
  return out;
}

function lowerBound(arr, x) {
  let lo = 0, hi = arr.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m] < x) lo = m + 1; else hi = m; }
  return lo;
}

export function buildModel(ds) {
  const tz = ds.tz || 0;
  const allLat = [];
  for (const t of ds.trips) for (const p of t.pts) allLat.push(p[0]);
  for (const p of ds.places) allLat.push(p.lat);
  const lat0 = allLat.length ? allLat.reduce((a, b) => a + b, 0) / allLat.length : 0;
  const K = EARTH_KM * Math.cos((lat0 * Math.PI) / 180); // km per satuan koordinat ternormalisasi
  const kmToUnits = (km) => km / K;

  let bx0 = 1, by0 = 1, bx1 = 0, by1 = 0;
  const grow = (x, y) => { if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; };

  const trips = ds.trips.map((tr, i) => {
    const P = tr.pts.map((p) => [lngToX(p[1]), latToY(p[0])]);
    const S = smoothPath(P, kmToUnits(0.035));
    const n = S.length;
    const xy = new Float64Array(n * 2);
    const u = new Float64Array(n);
    let acc = 0, x0 = 1, y0 = 1, x1 = 0, y1 = 0;
    for (let j = 0; j < n; j++) {
      xy[j * 2] = S[j][0]; xy[j * 2 + 1] = S[j][1];
      if (j > 0) acc += Math.hypot(S[j][0] - S[j - 1][0], S[j][1] - S[j - 1][1]);
      u[j] = acc;
      if (S[j][0] < x0) x0 = S[j][0]; if (S[j][0] > x1) x1 = S[j][0];
      if (S[j][1] < y0) y0 = S[j][1]; if (S[j][1] > y1) y1 = S[j][1];
      grow(S[j][0], S[j][1]);
    }
    const total = acc || 1e-12;
    for (let j = 0; j < n; j++) u[j] /= total;

    // versi jarang (~150 m) untuk 3D
    const step3 = kmToUnits(0.15);
    const idx3 = [0];
    let last = 0;
    for (let j = 1; j < n - 1; j++) {
      if ((u[j] - u[last]) * total >= step3) { idx3.push(j); last = j; }
    }
    idx3.push(n - 1);

    const trip = {
      i, a: tr.a, b: tr.b, m: tr.m, d: tr.d, km: tr.d / 1000,
      xy, u, n, lenKm: total * K, rgb: tripRgb(i), bounds: [x0, y0, x1, y1], idx3,
      // posisi pada fraksi panjang lintasan p (0..1) -> out [x,y]
      at(p, out = [0, 0]) {
        p = clamp(p, 0, 1);
        const j = Math.max(1, lowerBound(u, p));
        const ua = u[j - 1], ub = u[j];
        const f = ub > ua ? (p - ua) / (ub - ua) : 0;
        out[0] = xy[(j - 1) * 2] + (xy[j * 2] - xy[(j - 1) * 2]) * f;
        out[1] = xy[(j - 1) * 2 + 1] + (xy[j * 2 + 1] - xy[(j - 1) * 2 + 1]) * f;
        return out;
      },
      // indeks (float) pada array xy untuk fraksi p
      indexAt(p) {
        p = clamp(p, 0, 1);
        const j = Math.max(1, lowerBound(u, p));
        const ua = u[j - 1], ub = u[j];
        return j - 1 + (ub > ua ? (p - ua) / (ub - ua) : 0);
      },
      tangentAt(p, out = [1, 0]) {
        const e = 0.02;
        const A = trip.at(Math.max(0, p - e)), B = trip.at(Math.min(1, p + e));
        let dx = B[0] - A[0], dy = B[1] - A[1];
        const L = Math.hypot(dx, dy) || 1;
        out[0] = dx / L; out[1] = dy / L;
        return out;
      },
    };
    return trip;
  });

  const places = ds.places.map((p, i) => {
    const x = lngToX(p.lng), y = latToY(p.lat);
    grow(x, y);
    return { ...p, i, x, y };
  });
  const visits = ds.visits.map((v) => ({ ...v, place: places[v.p] }));

  if (bx1 < bx0) { bx0 = 0.5; bx1 = 0.5; by0 = 0.5; by1 = 0.5; }
  const bounds = [bx0, by0, bx1, by1];

  // gabungan bounds kumulatif (untuk kamera Mode 1)
  const cumBounds = [];
  {
    let b = [1, 1, 0, 0];
    for (const t of trips) {
      b = [Math.min(b[0], t.bounds[0]), Math.min(b[1], t.bounds[1]), Math.max(b[2], t.bounds[2]), Math.max(b[3], t.bounds[3])];
      cumBounds.push(b);
    }
  }
  let cum = 0;
  for (const t of trips) { t.cumBefore = cum; cum += t.km; }
  const totalKm = cum;

  const t0 = ds.range ? ds.range[0] : trips.length ? trips[0].a : 0;
  const t1 = ds.range ? ds.range[1] : trips.length ? trips[trips.length - 1].b : 1;

  const home = places.find((p) => p.kind === 'home') || null;
  const work = places.find((p) => p.kind === 'work') || null;

  // nama tempat: Rumah/Kantor + (opsional) hasil geocode di ds.names = [[lat,lng,"nama"],...]
  const named = [];
  for (const n of ds.names || []) named.push({ x: lngToX(n[1]), y: latToY(n[0]), name: n[2], r: 4 });
  for (const c of CITIES) named.push({ ...c, r: 6 });
  const nameAt = (x, y) => {
    let best = null, bd = 1e9;
    for (const n of named) {
      const d = Math.hypot(n.x - x, n.y - y) * K;
      if (d < n.r && d < bd) { bd = d; best = n.name; }
    }
    if (best) return best;
    let bk = 5;
    for (const n of passedCities(api)) { const d = Math.hypot(n.x - x, n.y - y) * K; if (d < bk) { bk = d; best = n.name; } }
    return best;
  };

  // ---- posisi menurut waktu nyata ----
  const tripA = trips.map((t) => t.a);
  const tmp = [0, 0];
  function locateAt(T) {
    if (!trips.length) return { x: 0.5, y: 0.5, trip: -1, moving: false };
    let lo = 0, hi = trips.length - 1, idx = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (tripA[m] <= T) { idx = m; lo = m + 1; } else hi = m - 1; }
    if (idx < 0) { const s = trips[0]; return { x: s.xy[0], y: s.xy[1], trip: -1, next: 0, moving: false }; }
    const tr = trips[idx];
    if (T <= tr.b) {
      const p = (T - tr.a) / Math.max(1, tr.b - tr.a);
      tr.at(p, tmp);
      return { x: tmp[0], y: tmp[1], trip: idx, p, moving: true };
    }
    const ex = tr.xy[(tr.n - 1) * 2], ey = tr.xy[(tr.n - 1) * 2 + 1];
    const nx = trips[idx + 1];
    if (!nx) return { x: ex, y: ey, trip: idx, moving: false, after: true };
    const sx = nx.xy[0], sy = nx.xy[1];
    const gap = Math.hypot(sx - ex, sy - ey) * K;
    if (gap < 0.3) return { x: ex, y: ey, trip: idx, next: idx + 1, moving: false };
    const f = smoothstep(0.85, 1, (T - tr.b) / Math.max(1, nx.a - tr.b));
    return { x: ex + (sx - ex) * f, y: ey + (sy - ey) * f, trip: idx, next: idx + 1, moving: false };
  }

  // total km yang sudah ditempuh pada waktu T
  function kmAt(T) {
    const l = locateAt(T);
    if (l.trip < 0) return 0;
    const t = trips[l.trip];
    return t.cumBefore + (l.moving ? t.km * l.p : t.km);
  }

  // ---- statistik ----
  const days = new Set(trips.map((t) => localDayKey(t.a, tz)));
  const longest = trips.reduce((m, t) => (t.km > m.km ? t : m), { km: 0 });
  const byMode = {};
  for (const t of trips) byMode[t.m] = (byMode[t.m] || 0) + t.km;
  const stats = {
    totalKm, nTrips: trips.length, activeDays: days.size, spanDays: Math.max(1, Math.round((t1 - t0) / 86400)),
    longestKm: longest.km, nPlaces: places.length, byMode,
    avgKm: trips.length ? totalKm / trips.length : 0,
  };

  const api = { ds, tz, K, lat0, t0, t1, trips, places, visits, home, work, bounds, cumBounds, totalKm, stats, locateAt, kmAt, nameAt, kmToUnits };
  return api;
}
