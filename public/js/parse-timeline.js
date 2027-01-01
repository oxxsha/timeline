// Mengubah export Google Maps Timeline (Timeline.json) menjadi dataset ringkas untuk web.
// Modul ini dipakai di dua tempat: script build (Node) dan browser (saat file di-drop).
//
// Yang diambil : posisi kunjungan, rute perjalanan (activity) dan titik-titik lintasannya.
// Yang dibuang : wifiScan (MAC address), activityRecord, dan semua metadata lain.

const LL = /(-?\d+(?:\.\d+)?)[^\d-]+(-?\d+(?:\.\d+)?)/;
export function parseLL(v) {
  if (!v) return null;
  if (typeof v === 'object') v = v.latLng || v.LatLng || v.point || '';
  const m = LL.exec(String(v));
  return m ? [parseFloat(m[1]), parseFloat(m[2])] : null;
}
const toSec = (s) => Date.parse(s) / 1000;
const r5 = (n) => Math.round(n * 1e5) / 1e5;

function tzFromIso(s) {
  const m = /([+-])(\d\d):?(\d\d)$/.exec(s || '');
  return m ? (m[1] === '-' ? -1 : 1) * (parseInt(m[2], 10) * 60 + parseInt(m[3], 10)) : 0;
}

function normMode(t) {
  const s = String(t || '').toUpperCase().replace(/[\s-]+/g, '_');
  if (s.includes('MOTOR')) return 'MOTORCYCLING';
  if (s.includes('WALK') || s.includes('FOOT') || s.includes('RUN')) return 'WALKING';
  if (s.includes('CYCL') || s.includes('BIK')) return 'CYCLING';
  if (s.includes('TRAIN') || s.includes('SUBWAY') || s.includes('TRAM')) return 'TRAIN';
  if (s.includes('BUS')) return 'BUS';
  if (s.includes('FLY') || s.includes('FLIGHT')) return 'FLYING';
  return s || 'VEHICLE';
}

// ---- util geometri kecil (meter, pendekatan equirectangular) ----
const M_LAT = 110574;
const mLng = (lat) => 111320 * Math.cos((lat * Math.PI) / 180);
function distM(a, b) {
  const dy = (a[0] - b[0]) * M_LAT;
  const dx = (a[1] - b[1]) * mLng((a[0] + b[0]) / 2);
  return Math.hypot(dx, dy);
}

// Douglas-Peucker iteratif, toleransi dalam meter. pts: [[lat,lng],...]
function simplify(pts, tol) {
  const n = pts.length;
  if (n <= 2) return pts.slice();
  const lat0 = pts[0][0], lng0 = pts[0][1], k = mLng(lat0);
  const X = new Float64Array(n), Y = new Float64Array(n);
  for (let i = 0; i < n; i++) { X[i] = (pts[i][1] - lng0) * k; Y[i] = (pts[i][0] - lat0) * M_LAT; }
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let maxD = 0, idx = -1;
    const dx = X[b] - X[a], dy = Y[b] - Y[a], L2 = dx * dx + dy * dy;
    for (let i = a + 1; i < b; i++) {
      let d;
      if (L2 === 0) d = Math.hypot(X[i] - X[a], Y[i] - Y[a]);
      else {
        const t = Math.max(0, Math.min(1, ((X[i] - X[a]) * dx + (Y[i] - Y[a]) * dy) / L2));
        d = Math.hypot(X[i] - (X[a] + t * dx), Y[i] - (Y[a] + t * dy));
      }
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (maxD > tol && idx > 0) { keep[idx] = 1; stack.push([a, idx], [idx, b]); }
  }
  const out = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(pts[i]);
  return out;
}

// buang titik lonjakan GPS/WiFi (kecepatan mustahil atau detour tajam). P: [[t,lat,lng],...]
function despike(P) {
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 1; i < P.length - 1; i++) {
      const a = P[i - 1], b = P[i], c = P[i + 1];
      const dab = distM(a.slice(1), b.slice(1)), dbc = distM(b.slice(1), c.slice(1)), dac = distM(a.slice(1), c.slice(1));
      const vab = dab / Math.max(1, b[0] - a[0]), vbc = dbc / Math.max(1, c[0] - b[0]);
      if ((vab > 45 && vbc > 45) || dab + dbc > 3 * dac + 400) { P.splice(i, 1); i--; }
    }
  }
  return P;
}

function lowerBound(arr, x) {
  let lo = 0, hi = arr.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m] < x) lo = m + 1; else hi = m; }
  return lo;
}

export function parseTimeline(raw, opts = {}) {
  const log = opts.log || (() => {});
  const isArr = Array.isArray(raw);
  const segs = (isArr ? raw : raw.semanticSegments) || [];
  const signals = (!isArr && raw.rawSignals) || [];
  const profile = (!isArr && raw.userLocationProfile) || {};
  if (!segs.length) throw new Error(raw && (raw.timelineObjects || raw.locations)
    ? 'Ini format lama Google Takeout. Ekspor ulang Linimasa dari HP (lihat tutorial).'
    : 'Format tidak dikenali. Pakai file hasil "Ekspor data Linimasa" dari HP (lihat tutorial).');

  // ---- posisi mentah (GPS/WiFi/Cell) terurut waktu ----
  const rp = [];
  for (const s of signals) {
    const p = s.position;
    if (!p) continue;
    const ll = parseLL(p.LatLng || p.latLng);
    if (!ll) continue;
    rp.push([toSec(p.timestamp), ll[0], ll[1], p.accuracyMeters == null ? 100 : p.accuracyMeters]);
  }
  rp.sort((a, b) => a[0] - b[0]);
  const rpT = rp.map((r) => r[0]);

  // ---- titik timelinePath ----
  const pp = [];
  for (const s of segs) {
    if (!s.timelinePath) continue;
    for (const q of s.timelinePath) {
      const ll = parseLL(q.point);
      // Android memberi "time"; iPhone memberi selisih menit dari awal segmen
      const t = q.time ? toSec(q.time) : toSec(s.startTime) + 60 * Number(q.durationMinutesOffsetFromStartTime);
      if (ll && Number.isFinite(t)) pp.push([t, ll[0], ll[1]]);
    }
  }
  pp.sort((a, b) => a[0] - b[0]);
  const ppT = pp.map((r) => r[0]);
  log(`posisi mentah: ${rp.length}, titik path: ${pp.length}`);

  // ---- perjalanan ----
  const trips = [];
  for (const s of segs) {
    const act = s.activity;
    if (!act) continue;
    const a = toSec(s.startTime), b = toSec(s.endTime);
    const sLL = parseLL(act.start), eLL = parseLL(act.end);
    if (!sLL || !eLL || !(b > a)) continue;

    const near = [];
    for (let i = lowerBound(rpT, a - 60); i < rp.length && rp[i][0] <= b + 60; i++) near.push(rp[i]);
    const good = near.filter((r) => r[3] <= 60);
    const use = good.length >= 4 ? good : near.filter((r) => r[3] <= 150);
    let P = [[a, sLL[0], sLL[1]], [b, eLL[0], eLL[1]]];
    for (const r of use) if (r[0] > a && r[0] < b) P.push([r[0], r[1], r[2]]);
    for (let i = lowerBound(ppT, a); i < pp.length && pp[i][0] <= b; i++) if (pp[i][0] > a && pp[i][0] < b) P.push(pp[i]);
    P.sort((x, y) => x[0] - y[0]);
    P = despike(P);
    let pts = simplify(P.map((q) => [q[1], q[2]]), 30);
    // pastikan ujung-ujungnya tepat di titik awal/akhir aktivitas
    pts[0] = sLL; pts[pts.length - 1] = eLL;
    if (pts.length < 2) pts = [sLL, eLL];

    let len = 0;
    for (let i = 1; i < pts.length; i++) len += distM(pts[i - 1], pts[i]);
    const reported = parseFloat(act.distanceMeters);
    const d = Number.isFinite(reported) && reported > 0 ? reported : len;
    if (d < 50) continue;
    trips.push({
      a: Math.round(a), b: Math.round(b),
      m: normMode(act.topCandidate && act.topCandidate.type),
      d: Math.round(d),
      pts: pts.map((q) => [r5(q[0]), r5(q[1])]),
    });
  }
  trips.sort((x, y) => x.a - y.a);

  // ---- kunjungan -> tempat (cluster 150 m) ----
  const rawVisits = [];
  for (const s of segs) {
    const v = s.visit;
    if (!v || !v.topCandidate) continue;
    const ll = parseLL(v.topCandidate.placeLocation);
    if (!ll) continue;
    const a = toSec(s.startTime), b = toSec(s.endTime);
    if (!(b > a)) continue;
    rawVisits.push({ a, b, ll, type: String(v.topCandidate.semanticType || '') });
  }
  rawVisits.sort((x, y) => x.a - y.a);

  let home = null, work = null;
  for (const fp of profile.frequentPlaces || []) {
    const ll = parseLL(fp.placeLocation);
    if (!ll) continue;
    if (fp.label === 'HOME') home = ll;
    if (fp.label === 'WORK') work = ll;
  }
  const guess = (re) => {
    const vs = rawVisits.filter((v) => re.test(v.type));
    if (!vs.length) return null;
    return [vs.reduce((s, v) => s + v.ll[0], 0) / vs.length, vs.reduce((s, v) => s + v.ll[1], 0) / vs.length];
  };
  home = home || guess(/home/i);
  work = work || guess(/work/i);

  const places = [];
  const assign = (ll, dur) => {
    let best = -1, bd = 1e9;
    for (let i = 0; i < places.length; i++) {
      const d = distM(places[i].c, ll);
      const r = places[i].kind === 'home' ? 250 : places[i].kind === 'work' ? 300 : 150;
      if (d < r && d < bd) { bd = d; best = i; }
    }
    if (best < 0) {
      let kind = 'other';
      if (home && distM(home, ll) < 250) kind = 'home';
      else if (work && distM(work, ll) < 300) kind = 'work';
      places.push({ c: ll.slice(), kind, w: 0, n: 0, min: 0 });
      best = places.length - 1;
    }
    const p = places[best];
    // titik tengah berbobot durasi
    p.c = [(p.c[0] * p.w + ll[0] * dur) / (p.w + dur), (p.c[1] * p.w + ll[1] * dur) / (p.w + dur)];
    p.w += dur;
    return best;
  };
  const visits = [];
  for (const v of rawVisits) {
    const idx = assign(v.ll, Math.max(60, v.b - v.a));
    const last = visits[visits.length - 1];
    if (last && last.p === idx && v.a - last.b < 1200) { last.b = Math.max(last.b, Math.round(v.b)); continue; }
    visits.push({ p: idx, a: Math.round(v.a), b: Math.round(v.b) });
  }
  for (const v of visits) { places[v.p].n++; places[v.p].min += (v.b - v.a) / 60; }
  const placesOut = places.map((p) => ({
    lat: r5(p.c[0]), lng: r5(p.c[1]), kind: p.kind, n: p.n, min: Math.round(p.min),
  }));

  const first = segs[0] || {};
  const tz = first.startTimeTimezoneUtcOffsetMinutes != null ? first.startTimeTimezoneUtcOffsetMinutes : tzFromIso(first.startTime);
  const times = [...trips.flatMap((t) => [t.a, t.b]), ...visits.flatMap((v) => [v.a, v.b])];
  // tanpa spread: data bertahun-tahun bisa melampaui batas argumen fungsi
  const range = times.length ? times.reduce((r, t) => [Math.min(r[0], t), Math.max(r[1], t)], [times[0], times[0]]) : [0, 1];
  log(`perjalanan: ${trips.length}, kunjungan: ${visits.length}, tempat: ${placesOut.length}`);

  return { v: 1, tz, range, places: placesOut, visits, trips };
}
