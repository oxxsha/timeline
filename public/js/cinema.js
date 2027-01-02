// Mode SINEMATIK: bola bumi -> menukik ke satelit HD -> jejak neon -> mundur memperlihatkan semua rute.
// Seluruh gerak kamera dihitung di muka dan hanya bergantung pada waktu (s), sehingga:
//   - geser linimasa selalu konsisten,
//   - video unduhan sama persis dengan yang di layar,
//   - kamera "tahu" apa yang akan datang (mulai mundur sebelum penerbangan jauh).
import { clamp, lerp, smoothstep, easeInOutCubic, group, parts, lngToX, latToY, xToLng, yToLat } from './util.js';
import { passedCities, CITIES } from './cities.js';
import { opts, judulTuring, jumlahKota } from './extras.js';
import { style } from './colors.js';
import { studio, drawPhoto } from './studio.js';
import { tata, BATAS } from './tata.js';
import { Globe, onGlobe } from './globe.js';
import { palet, gradasi } from './palet.js';
import { gores, komet, Jejak } from './garis.js';
import { gambarSensor } from './sensor.js';
import { OUTRO, latarOutro, atasOutro } from './outro.js';

const HZ = 30;
const WARNA = ['#dfe9ff', '#ffe36e', '#6dffb0', '#ffa45c', '#ff5cb0', '#b98cff', '#6cc4ff'];
const BULAN = ['jan', 'feb', 'mar', 'apr', 'mei', 'jun', 'jul', 'agu', 'sep', 'okt', 'nov', 'des'];
const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Display", Inter, system-ui, sans-serif';
const FOKUS = { atas: 0.09, bawah: 0.29, sisi: 0.09 };
const KOTA = new Set(CITIES.map((c) => c.name));
// kota besar yang ditulis saat kamera menukik / melihat dari jauh, urut dari yang paling penting
export const BESAR = ('Jakarta,Surabaya,Bandung,Semarang,Yogyakarta,Surakarta,Cirebon,Malang,Medan,Makassar,Palembang,Denpasar,Kuala Lumpur,Singapura,'
  + 'Bogor,Tegal,Pekalongan,Purwokerto,Tasikmalaya,Madiun,Kediri,Jember,Serang,Bekasi,Tangerang,Cilacap,Magelang,Kudus,Bandar Lampung,'
  + 'Padang,Pekanbaru,Batam,Jambi,Bengkulu,Banda Aceh,Pontianak,Palangkaraya,Banjarmasin,Samarinda,Balikpapan,Manado,Mataram,Kupang,Ambon,Jayapura,'
  + 'Johor Bahru,Penang,Melaka,Bangkok,Manila,Ho Chi Minh,Hanoi,Da Nang,Hong Kong,Guangzhou,Shanghai,Beijing,Seoul,Tokyo,Osaka,Dubai,Jeddah,Mekkah,Madinah,Istanbul,London,Paris,Sydney,'
  + 'Depok,Karawang,Sukabumi,Garut,Salatiga,Sumedang,Kuningan,Indramayu,Brebes,Pemalang,Majalengka,Subang,Purwakarta,Cianjur,Ciamis,Banjar,Purbalingga,Banjarnegara,'
  + 'Wonosobo,Temanggung,Batang,Kendal,Demak,Pati,Rembang,Blora,Kebumen,Purworejo,Klaten,Boyolali,Wonogiri,Gresik,Sidoarjo,Mojokerto,Lamongan,Tuban,Bojonegoro,'
  + 'Ngawi,Magetan,Ponorogo,Pacitan,Trenggalek,Tulungagung,Blitar,Batu,Pasuruan,Probolinggo,Lumajang,Situbondo,Banyuwangi,Nganjuk,Jombang')
  .split(',').map((n) => CITIES.find((c) => c.name === n)).filter(Boolean);
const tabrak = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const kurva = (u) => lerp(u, u * u * (3 - 2 * u), 0.6);

function gauss(a, sigma) {
  const r = Math.ceil(sigma * 2.5), w = [];
  for (let i = -r; i <= r; i++) w.push(Math.exp(-(i * i) / (2 * sigma * sigma)));
  const out = new Float64Array(a.length);
  for (let i = 0; i < a.length; i++) {
    let s = 0, n = 0;
    for (let j = -r; j <= r; j++) {
      const v = a[clamp(i + j, 0, a.length - 1)];
      s += v * w[j + r]; n += w[j + r];
    }
    out[i] = s / n;
  }
  return out;
}
function minFilter(a, r) {
  return a.map((_, i) => {
    let m = Infinity;
    for (let j = Math.max(0, i - r); j <= Math.min(a.length - 1, i + r); j++) m = Math.min(m, a[j]);
    return m;
  });
}

export class Cinema {
  constructor(app) {
    this.app = app;
    this.id = 'c';
    this.canvas = app.el.cine;
    this.ctx = this.canvas.getContext('2d');
    this.globe = new Globe();
    this.s = 0; this.duration = 1;
    this.vw = 0; this.vh = 0; this.dpr = 1;
    this.forced = null;
    this.missing = 0;
    this.boxes = {};
    this.editing = false;
    this._hud = { title: '0 km', sub: '', baked: true };
    this.bintang = Array.from({ length: 220 }, (_, i) => {
      const r = (n) => { const v = Math.sin((i + 1) * n) * 43758.5453; return v - Math.floor(v); };
      return [r(12.9898), r(78.233), r(39.425) * 1.2 + 0.3, r(93.989) * 0.6 + 0.15];
    });
  }

  setModel(model) {
    this.model = model;
    this.s = 0;
    this.vw = 0; // paksa rencana ulang
    this.kota = null;
    this.resize();
  }

  // ---------- ukuran ----------
  setExport(size) { this.forced = size; this.vw = 0; this.resize(); }
  resize() {
    const c = this.canvas;
    let w, h, dpr;
    if (this.forced) {
      const { W, H } = this.forced;
      // sisi pendek logis selalu 430, jadi tata letaknya sama di semua resolusi
      dpr = Math.min(W, H) / 430;
      w = W / dpr; h = H / dpr;
    } else {
      w = c.clientWidth || innerWidth; h = c.clientHeight || innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      // mode Device: pratinjau ditata persis seperti hasil ekspor (sisi pendek 430)
      if (studio.rasio === 'device') {
        const k = 430 / Math.min(w, h);
        w *= k; h *= k; dpr /= k;
      }
    }
    if (!w || !h) return;
    const berubah = Math.abs(w - this.vw) > 0.5 || Math.abs(h - this.vh) > 0.5;
    this.vw = w; this.vh = h; this.dpr = dpr;
    c.width = this.forced ? this.forced.W : Math.round(w * dpr);
    c.height = this.forced ? this.forced.H : Math.round(h * dpr);
    if (berubah && this.model) this.plan();
  }
  enter() { this.canvas.classList.remove('hidden'); this.resize(); }
  leave() { this.canvas.classList.add('hidden'); }

  // ---------- rencana: jadwal + jalur kamera ----------
  // total = panjang video; To = bagian outro di ujungnya
  waktu() {
    const dasar = clamp(15 + this.model.trips.length * 0.22, 18, 45);
    const lama = (OUTRO[opts.outro] || OUTRO.klasik).lama;
    const total = studio.durasi || dasar + lama;
    return { total, To: studio.durasi ? Math.min(lama, total * 0.25) : lama };
  }

  plan() {
    const m = this.model, trips = m.trips, n = trips.length;
    if (!n || !this.vw) return;
    const frac = this.duration > 1 ? this.s / this.duration : 0;
    const { total, To } = this.waktu();
    this.jenisOutro = To ? opts.outro : 'klasik';
    this.To = To; this.So = total - To;
    const inti = total - To;
    this.useGlobe = opts.globe !== 'mati' && this.app.basemap !== 'none' && !!this.globe.gl;
    const I = (this.I = this.useGlobe ? Math.min(5.4, inti * 0.3) : Math.min(1.4, inti * 0.1));
    const O = Math.min(3.8, inti * 0.2), B = inti - I - O;
    const terbang = (t) => /FLY|FLIGHT/i.test(t.m) || (t.km > 250 && t.n && Math.hypot(t.xy[0] - t.xy[(t.n - 1) * 2], t.xy[1] - t.xy[(t.n - 1) * 2 + 1]) * m.K > t.km * 0.92);
    const bobot = trips.map((t) => 0.4 + Math.min(2.2, Math.sqrt(t.km) * 0.11) + (terbang(t) ? 0.5 : 0));
    const sum = bobot.reduce((a, b) => a + b, 0);
    let s = I;
    this.sched = trips.map((t, i) => {
      const dur = (B * bobot[i]) / sum;
      const o = { s0: s, dur, s1: s + dur, terbang: terbang(t) };
      s += dur;
      return o;
    });
    this.akhirTrip = s;
    this.duration = total;
    this.s = frac * total;

    // titik pandang di layar: sedikit di atas tengah, karena angka km ada di bawah
    const vw = this.vw, vh = this.vh;
    const atas = vh * FOKUS.atas, bawah = vh * FOKUS.bawah, sisi = vw * FOKUS.sisi;
    this.fy = atas + (vh - atas - bawah) / 2;
    const aw = vw - sisi * 2, ah = vh - atas - bawah;
    const minSpan = m.kmToUnits(24);
    const fit = (b) => {
      const w = Math.max(b[2] - b[0], minSpan), h = Math.max(b[3] - b[1], minSpan);
      return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2, clamp(Math.log2(Math.min(aw / (w * 256), ah / (h * 256))), 1.8, 13.2)];
    };

    const N = Math.ceil(total * HZ) + 1;
    const X = new Float64Array(N), Y = new Float64Array(N), Z = new Float64Array(N);
    const semua = fit(m.bounds);
    let lo = 0, hi = 0;
    for (let k = 0; k < N; k++) {
      const t = Math.max(I, k / HZ);
      let c = semua;
      if (t < this.akhirTrip - 0.15) {
        const a = t - 0.45, z = t + 0.85;
        while (lo < n - 1 && this.sched[lo].s1 < a) lo++;
        hi = Math.max(hi, lo);
        while (hi < n - 1 && this.sched[hi + 1].s0 <= z) hi++;
        const b = [1, 1, 0, 0];
        for (let i = lo; i <= hi; i++) {
          const q = trips[i].bounds;
          b[0] = Math.min(b[0], q[0]); b[1] = Math.min(b[1], q[1]); b[2] = Math.max(b[2], q[2]); b[3] = Math.max(b[3], q[3]);
        }
        c = fit(b);
      }
      X[k] = c[0]; Y[k] = c[1]; Z[k] = c[2];
    }
    // mundur lebih awal daripada menggeser, lalu haluskan tanpa jeda (dua arah)
    const zs = gauss(minFilter(Z, Math.round(HZ * 0.35)), HZ * 0.34);
    const xs = gauss(X, HZ * 0.3), ys = gauss(Y, HZ * 0.3);
    // kepala jejak tidak boleh lepas dari layar
    let j = 0;
    const p = [0, 0];
    for (let k = Math.ceil(I * HZ); k < N; k++) {
      const t = k / HZ;
      if (t >= this.akhirTrip) break;
      while (j < n - 1 && this.sched[j].s1 < t) j++;
      const q = this.sched[j];
      trips[j].at(kurva(clamp((t - q.s0) / q.dur, 0, 1)), p);
      const W = 256 * 2 ** zs[k], mx = (aw * 0.52) / W, my = (ah * 0.52) / W;
      xs[k] = clamp(xs[k], p[0] - mx, p[0] + mx);
      ys[k] = clamp(ys[k], p[1] - my, p[1] + my);
    }
    this.path = { x: gauss(xs, HZ * 0.1), y: gauss(ys, HZ * 0.1), z: zs };

    // kapan tiap kota pertama dilewati (untuk label)
    this.kota = null;
  }

  // kamera pada waktu s: {x, y (titik pandang, mercator), z, lat, lng}
  camAt(s) {
    const P = this.path, N = P.z.length;
    const at = (a, t) => { const f = clamp(t * HZ, 0, N - 1), i = Math.floor(f), j = Math.min(N - 1, i + 1); return lerp(a[i], a[j], f - i); };
    if (s >= this.I) {
      const x = at(P.x, s), y = at(P.y, s), z = at(P.z, s);
      const lat = yToLat(y), lng = xToLng(x);
      if (this.jenisOutro !== 'angkasa' || s <= this.So) return { x, y, z, lat, lng };
      // terbang balik ke bola bumi
      const o = clamp((s - this.So) / this.To, 0, 1), p = easeInOutCubic(clamp(o / 0.65, 0, 1));
      if (!this.useGlobe) return { x, y, z: z - 2.4 * p, lat, lng };
      const R = Math.min(this.vw * 0.42, this.vh * 0.25);
      const zb = Math.min(z, Math.log2((R * 2 * Math.PI * Math.cos((lat * Math.PI) / 180)) / 256));
      const la = lerp(lat, lat * 0.5 + 6, p), ln = lng + 38 * smoothstep(0.3, 1, o);
      return { x: lngToX(ln), y: latToY(la), z: lerp(z, zb, p), lat: la, lng: ln };
    }
    const I = this.I, x1 = at(P.x, I), y1 = at(P.y, I), z1 = at(P.z, I);
    const lat1 = yToLat(y1), lng1 = xToLng(x1);
    if (!this.useGlobe) {
      const p = easeInOutCubic(clamp(s / I, 0, 1));
      return { x: x1, y: y1, z: z1 - 2.4 * (1 - p), lat: lat1, lng: lng1 };
    }
    const putar = smoothstep(0, I * 0.5, s);
    const lat = lerp(14, lat1, putar), lng = lng1 - 68 * (1 - putar);
    const R0 = Math.min(this.vw * 0.42, this.vh * 0.25);
    const z0 = Math.log2((R0 * 2 * Math.PI * Math.cos((lat1 * Math.PI) / 180)) / 256);
    // menukik, melambat sebentar di level provinsi (nama kota besar terbaca), lalu turun ke rute
    const maju = (a, b) => clamp((s - I * a) / (I * (b - a)), 0, 1);
    const jeda = 7.4, geser = 0.35;
    const z = z1 < jeda + 1.2 ? lerp(z0, z1, easeInOutCubic(maju(0.15, 1)))
      : s < I * 0.52 ? lerp(z0, jeda, easeInOutCubic(maju(0.12, 0.52)))
        : s < I * 0.76 ? jeda + geser * maju(0.52, 0.76)
          : lerp(jeda + geser, z1, easeInOutCubic(maju(0.76, 1)));
    return { x: lngToX(lng), y: latToY(lat), z, lat, lng };
  }

  // ---------- waktu ----------
  idxAt(s) {
    const sc = this.sched;
    let lo = 0, hi = sc.length - 1, r = -1;
    while (lo <= hi) { const k = (lo + hi) >> 1; if (sc[k].s0 <= s) { r = k; lo = k + 1; } else hi = k - 1; }
    return r;
  }
  getT() {
    const tr = this.model.trips, i = this.idxAt(this.s);
    if (!tr.length) return this.model.t0;
    if (i < 0) return tr[0].a;
    const k = this.sched[i];
    return tr[i].a + clamp((this.s - k.s0) / k.dur, 0, 1) * (tr[i].b - tr[i].a);
  }
  sFromT(T) {
    const tr = this.model.trips;
    let lo = 0, hi = tr.length - 1, i = -1;
    while (lo <= hi) { const k = (lo + hi) >> 1; if (tr[k].a <= T) { i = k; lo = k + 1; } else hi = k - 1; }
    if (i < 0) return 0;
    const k = this.sched[i];
    return k.s0 + clamp((T - tr[i].a) / Math.max(1, tr[i].b - tr[i].a), 0, 1) * k.dur;
  }
  seekT(T) { this.s = this.sFromT(T); }
  seekS(s) { this.s = clamp(s, 0, this.duration); }
  update(dt) { this.s = Math.min(this.duration, this.s + dt); return this.s >= this.duration; }
  hud() { return this._hud; }
  busy() { return this.missing > 0; }

  // ---------- peta ----------
  _view(c) {
    const W = 256 * 2 ** c.z;
    return { mx: c.x, my: c.y + (this.vh / 2 - this.fy) / W, zoom: c.z };
  }
  _tiles(ctx, view, alpha, opsi) {
    const L = this.app.layers2d;
    const boost = clamp(Math.log2(this.dpr), 0, 1);
    const o = { fade: !this.forced, ...opsi };
    // citra Esri (detail HD) mengambil alih mulai zoom ~11
    const d = L.detail ? smoothstep(10.4, 11.6, view.zoom) : 0;
    let miss = 0;
    if (L.base) L.base.beginFrame();
    if (L.detail) L.detail.beginFrame();
    if (L.base) {
      miss += L.base.draw(ctx, view, this.vw, this.vh, alpha, { ...o, boost: d >= 1 ? 0 : boost });
    }
    if (L.detail && d > 0) {
      miss += L.detail.draw(ctx, view, this.vw, this.vh, alpha * d, { ...o, boost });
    }
    return miss;
  }
  _flush() {
    const L = this.app.layers2d;
    if (L.base) L.base.endFrame();
    if (L.detail) L.detail.endFrame();
  }
  // muat tile untuk detik-detik awal & akhir lebih dulu
  prefetch() {
    if (!this.path) return;
    const L = this.app.layers2d;
    if (L.base) L.base.beginFrame();
    if (L.detail) L.detail.beginFrame();
    const titik = [this.I * 0.64, this.I, this.I + 1, this.I + 2, this.I + 3.5, this.duration];
    for (const t of titik) {
      const v = this._view(this.camAt(t)), d = L.detail ? smoothstep(10.4, 11.6, v.zoom) : 0, boost = clamp(Math.log2(this.dpr), 0, 1);
      if (L.base) L.base.want(v, this.vw, this.vh, d >= 1 ? 0 : boost);
      if (L.detail && d > 0) L.detail.want(v, this.vw, this.vh, boost);
    }
    this._flush();
  }

  _warna(t) {
    return style.mode === 'pelangi' ? WARNA[parts(t.a, this.model.tz).mo % WARNA.length] : t.css;
  }

  // ---------- gambar ----------
  render() {
    if (!this.vw || !this.path) this.resize();
    if (!this.path) return;
    const ctx = this.ctx, vw = this.vw, vh = this.vh, dpr = this.dpr, s = this.s;
    const u = Math.min(vw, vh * 0.62) / 400;
    const c = this.camAt(s);
    const view = this._view(c);
    const W = 256 * 2 ** c.z;
    const jenis = this.editing ? 'klasik' : this.jenisOutro;
    const tau = s - this.So, outro = jenis !== 'klasik' && tau > 0;
    let petaA = this.useGlobe && s < this.I ? smoothstep(4.3, 5.5, c.z) : 1;
    if (this.useGlobe && outro && jenis === 'angkasa') petaA = lerp(1, smoothstep(4.3, 5.5, c.z), smoothstep(0, 0.9, tau));

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#020610';
    ctx.fillRect(0, 0, vw, vh);

    this.missing = 0;
    if (petaA < 1) {
      for (const [x, y, r, a] of this.bintang) {
        ctx.globalAlpha = a;
        ctx.fillStyle = '#cfe0ff';
        ctx.fillRect(x * vw, y * vh, r, r);
      }
      ctx.globalAlpha = 1;
    }
    if (petaA > 0) {
      this.missing = this._tiles(ctx, view, petaA);
      if (this.app.satLike) { ctx.fillStyle = `rgba(3,14,34,${0.16 * petaA})`; ctx.fillRect(0, 0, vw, vh); }
    } else {
      if (this.app.layers2d.base) this.app.layers2d.base.beginFrame();
      if (this.app.layers2d.detail) this.app.layers2d.detail.beginFrame();
    }
    // tile tujuan berikutnya dimuat diam-diam (tidak digambar)
    if (!this.forced || petaA < 1) {
      const v = this._view(this.camAt(Math.max(this.I, s + 1.4)));
      const L = this.app.layers2d, d = L.detail ? smoothstep(10.4, 11.6, v.zoom) : 0, boost = clamp(Math.log2(dpr), 0, 1);
      if (L.base) L.base.want(v, vw, vh, d >= 1 ? 0 : boost, 1000);
      if (L.detail && d > 0) L.detail.want(v, vw, vh, boost, 1000);
    }
    this._flush();
    const px = (x, y) => [(x - view.mx) * W + vw / 2, (y - view.my) * W + vh / 2];
    const alat = { ctx, vw, vh, u, tau, To: this.To, m: this.model, px };
    if (outro) latarOutro(jenis, alat);

    if (petaA < 1) {
      const R = W / (2 * Math.PI * Math.cos((c.lat * Math.PI) / 180));
      this.globe.draw(ctx, { lat: c.lat, lng: c.lng, R, x: vw / 2, y: this.fy, vw, vh, dpr, alpha: 1 - petaA });
      if (outro) this._ruteBola(ctx, c.lat, c.lng, R, vw / 2, this.fy, 1 - petaA);
    }
    // peta polos / offline: tetap ada latar
    const pudarRute = outro && jenis === 'angkasa' ? petaA : 1;
    if (s >= this.I * 0.75 && pudarRute > 0.01) this._jejak(ctx, px, view, W, u, pudarRute);
    if (opts.blur === 'nyala' && petaA > 0.5) gambarSensor(ctx, this.model.zona, view.mx, view.my, W, vw, vh);
    const blok = this._susun(ctx, u);
    // label kota tidak boleh menimpa teks
    const pakai = blok.map((b) => ({ x: b.x - 4, y: b.y - 4, w: b.w + 8, h: b.h + 8 }));
    if (judulTuring(this.model) && s < this.I * 0.95) pakai.push({ x: vw * 0.2, y: Math.max(vh * 0.125, 98) - 24 * u, w: vw * 0.6, h: 32 * u });
    const ditulis = new Set();
    // nama kota disingkirkan saat outro menampilkan teksnya sendiri
    if (!outro || jenis === 'kartu' || jenis === 'konstelasi') {
      if (s >= this.I) this._label(ctx, px, u, pakai, ditulis);
      this._kotaBesar(ctx, px, u, c.z, petaA, pakai, ditulis);
    }
    if (outro && jenis === 'kartu') { atasOutro(jenis, alat); }
    else {
      this._bingkai(ctx, u);
      if (outro) atasOutro(jenis, alat);
    }
    this._teks(ctx, u, blok, outro ? 1 - smoothstep(0, 0.45, tau) : 1);
    drawPhoto(this, ctx, vw, vh);
  }

  _path(p2d, t, upto, view, W) {
    const xy = t.xy, hw = this.vw / 2, hh = this.vh / 2, mx = view.mx, my = view.my;
    const jmax = upto == null ? t.n - 1 : Math.min(t.n - 1, Math.floor(upto));
    let lx = (xy[0] - mx) * W + hw, ly = (xy[1] - my) * W + hh;
    p2d.moveTo(lx, ly);
    for (let j = 1; j <= jmax; j++) {
      const x = (xy[j * 2] - mx) * W + hw, y = (xy[j * 2 + 1] - my) * W + hh;
      if (j < jmax && (x - lx) * (x - lx) + (y - ly) * (y - ly) < 3) continue;
      p2d.lineTo(x, y); lx = x; ly = y;
    }
    if (upto != null && jmax < t.n - 1) {
      const f = upto - jmax;
      p2d.lineTo((lerp(xy[jmax * 2], xy[jmax * 2 + 2], f) - mx) * W + hw, (lerp(xy[jmax * 2 + 1], xy[jmax * 2 + 3], f) - my) * W + hh);
    }
  }

  // busur penerbangan (Bezier kuadratik), digambar sampai fraksi p; mengembalikan ujungnya
  _busur(p2d, A, B, p) {
    let cx = (A[0] + B[0]) / 2 + (B[1] - A[1]) * 0.17, cy = (A[1] + B[1]) / 2 - (B[0] - A[0]) * 0.17;
    const ax = lerp(A[0], cx, p), ay = lerp(A[1], cy, p);
    const bx = lerp(cx, B[0], p), by = lerp(cy, B[1], p);
    const end = [lerp(ax, bx, p), lerp(ay, by, p)];
    p2d.moveTo(A[0], A[1]);
    p2d.quadraticCurveTo(ax, ay, end[0], end[1]);
    return end;
  }

  _jejak(ctx, px, view, W, u, pudar = 1) {
    const m = this.model, s = this.s, vw = this.vw, vh = this.vh;
    const gaya = opts.garis, ekor = gaya === 'komet', pl = palet(style);
    const grad = pl && gradasi(ctx, pl, vw, vh, s);
    const lama = new Map(), baru = [];
    let aktif = null, kepala = null, prev = null;
    const keluar = (b) => {
      const A = px(b[0], b[1]), B = px(b[2], b[3]);
      return B[0] < -40 || A[0] > vw + 40 || B[1] < -40 || A[1] > vh + 40;
    };
    const ujungTrip = (t) => [t.xy[(t.n - 1) * 2], t.xy[(t.n - 1) * 2 + 1]];

    for (let i = 0; i < m.trips.length; i++) {
      const t = m.trips[i], k = this.sched[i];
      if (s < k.s0) break;
      const p = clamp((s - k.s0) / k.dur, 0, 1), jalan = p < 1;
      const warna = pl ? grad : this._warna(t);
      const umur = s - k.s1;
      const target = (() => {
        if (jalan) { aktif = { p2d: ekor ? new Jejak() : new Path2D(), warna }; return aktif.p2d; }
        if (umur < 0.9) { const o = { p2d: ekor ? new Jejak() : new Path2D(), warna, a: 1 - umur / 0.9 }; baru.push(o); return o.p2d; }
        if (!lama.has(warna)) lama.set(warna, new Path2D());
        return lama.get(warna);
      })();
      const awal = [t.xy[0], t.xy[1]], ujung = ujungTrip(t);
      // celah jauh tanpa data (mis. pesawat tidak terekam)
      if (prev && Math.hypot(awal[0] - prev[0], awal[1] - prev[1]) * m.K > 80) this._busur(target, px(prev[0], prev[1]), px(awal[0], awal[1]), 1);
      prev = ujung;
      if (k.terbang) {
        const end = this._busur(target, px(awal[0], awal[1]), px(ujung[0], ujung[1]), jalan ? kurva(p) : 1);
        if (jalan) kepala = end;
      } else if (jalan) {
        this._path(target, t, t.indexAt(kurva(p)), view, W);
        const h = t.at(kurva(p));
        kepala = px(h[0], h[1]);
      } else if (!keluar(t.bounds)) this._path(target, t, null, view, W);
    }

    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // pendar digambar biasa, supaya tumpukan rute tidak jadi putih menyilaukan
    const goresan = (p2d, warna, lebar, alpha, inti) => gores(ctx, p2d, { warna, lebar: lebar * u, inti: inti * u, alpha: alpha * pudar, gaya });
    // palet gelap diberi garis tepi terang
    const tepi = (p2d, lebar, alpha) => { if (pl?.tepi) goresan(p2d, pl.tepi, lebar + 1.6, alpha, lebar); };
    // komet: rute lama tipis samar, lalu menguat saat semua rute diperlihatkan
    const samar = lerp(0.24, 0.62, smoothstep(this.akhirTrip, this.akhirTrip + 1.5, s));
    for (const [warna, p2d] of lama) {
      if (ekor) { goresan(p2d, warna, 1.3, samar, 1.35); continue; }
      goresan(p2d, warna, 4.6, 0.07, 1.35);
      tepi(p2d, 1.35, 0.4);
      goresan(p2d, warna, 1.35, 0.72, 1.35);
    }
    for (const o of baru) {
      if (ekor) {
        goresan(o.p2d.ekor(), o.warna, 1, samar, 1.35);
        komet(ctx, o.p2d, o.warna, 5 * u, Math.min(vw, vh) * 0.5 * o.a, o.a * pudar);
        continue;
      }
      goresan(o.p2d, o.warna, 6, 0.08 + 0.07 * o.a, 1.6);
      tepi(o.p2d, 1.6, 0.6);
      goresan(o.p2d, o.warna, 1.6, 0.86, 1.6);
      goresan(o.p2d, '#fff', 0.7, o.a * 0.35, 1.6);
    }
    if (aktif) {
      if (ekor) {
        goresan(aktif.p2d.ekor(), aktif.warna, 1, 0.24, 1.35);
        const panjang = Math.min(vw, vh) * 0.6;
        komet(ctx, aktif.p2d, aktif.warna, 17 * u, panjang, 0.2 * pudar);
        komet(ctx, aktif.p2d, aktif.warna, 8.5 * u, panjang, pudar);
        komet(ctx, aktif.p2d, '#fff', 2.8 * u, panjang * 0.3, 0.8 * pudar);
      } else {
        ctx.globalCompositeOperation = 'lighter';
        goresan(aktif.p2d, aktif.warna, 7.5, 0.1, 2.2);
        ctx.globalCompositeOperation = 'source-over';
        goresan(aktif.p2d, aktif.warna, 4.2, 0.16, 2.2);
        tepi(aktif.p2d, 2.2, 0.75);
        goresan(aktif.p2d, aktif.warna, 2.2, 0.96, 2.2);
        goresan(aktif.p2d, '#fff', 0.7, 0.45, 2.2);
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    if (kepala) {
      const [x, y] = kepala;
      const g = ctx.createRadialGradient(x, y, 0, x, y, 13 * u);
      g.addColorStop(0, 'rgba(255,255,255,.4)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, 13 * u, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(x, y, 3.2 * u, 0, Math.PI * 2); ctx.fill();
    }
  }

  // tulis satu titik + nama kota bila tidak menabrak yang sudah ada
  _titik(ctx, u, nama, x, y, alpha, pakai, ukuran) {
    if (x < 6 || x > this.vw - 12 || y < this.vh * 0.07 || y > this.vh * 0.9) return false;
    ctx.font = `600 ${ukuran * u}px ${FONT}`;
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    const w = ctx.measureText(nama).width + 10 * u;
    const kiri = x + w > this.vw - 6;
    const kotak = { x: (kiri ? x - w : x) - 4, y: y - 9.5 * u, w: w + 8, h: 19 * u };
    if (pakai.some((q) => tabrak(q, kotak))) return false;
    pakai.push(kotak);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(x, y, 2.4 * u, 0, Math.PI * 2); ctx.fill();
    const tx = kiri ? x - w + 2 * u : x + 7 * u;
    ctx.lineWidth = 3.2 * u; ctx.strokeStyle = 'rgba(0,6,16,.72)';
    ctx.strokeText(nama, tx, y); ctx.fillText(nama, tx, y);
    ctx.globalAlpha = 1;
    ctx.textBaseline = 'alphabetic';
    return true;
  }

  // daerah yang dilewati
  _label(ctx, px, u, pakai, ditulis) {
    const m = this.model, semua = passedCities(m);
    if (!this.kota || this.nKota !== semua.length) {
      this.nKota = semua.length;
      this.kota = semua.map((c) => ({ ...c, s: this.sFromT(c.T), besar: KOTA.has(c.name) })).sort((a, b) => b.besar - a.besar || a.s - b.s);
    }
    for (const c of this.kota) {
      if (c.s > this.s) continue;
      const [x, y] = px(c.x, c.y);
      if (this._titik(ctx, u, c.name.toLowerCase(), x, y, clamp((this.s - c.s) / 0.45, 0, 1), pakai, 11.5)) ditulis.add(c.name);
    }
  }

  // kota besar: muncul saat pandangan setingkat provinsi, memudar saat sudah dekat rute
  _kotaBesar(ctx, px, u, z, petaA, pakai, ditulis) {
    const alpha = petaA * smoothstep(4.8, 5.8, z) * (1 - smoothstep(10.8, 11.6, z)) * (1 - smoothstep(this.I + 0.6, this.I + 2, this.s));
    if (alpha <= 0.02) return;
    let n = 0;
    for (const c of BESAR) {
      if (ditulis.has(c.name)) continue;
      const [x, y] = px(c.x, c.y);
      if (this._titik(ctx, u, c.name.toLowerCase(), x, y, alpha, pakai, 12.5) && ++n >= 14) break;
    }
  }

  _bingkai(ctx) {
    const vw = this.vw, vh = this.vh;
    const g = ctx.createLinearGradient(0, vh * 0.56, 0, vh);
    g.addColorStop(0, 'rgba(2,5,14,0)'); g.addColorStop(0.42, 'rgba(2,5,14,.66)'); g.addColorStop(1, 'rgba(2,5,14,.96)');
    ctx.fillStyle = g; ctx.fillRect(0, vh * 0.56, vw, vh * 0.44);
    const t = ctx.createLinearGradient(0, 0, 0, vh * 0.16);
    t.addColorStop(0, 'rgba(2,5,14,.6)'); t.addColorStop(1, 'rgba(2,5,14,0)');
    ctx.fillStyle = t; ctx.fillRect(0, 0, vw, vh * 0.16);
  }

  // susun blok teks (km, tahun, watermark) sesuai tata letak pengguna
  _susun(ctx, u) {
    const m = this.model, s = this.s, vw = this.vw, vh = this.vh;
    const i = this.idxAt(s), t = i >= 0 ? m.trips[i] : null;
    const p = t ? clamp((s - this.sched[i].s0) / this.sched[i].dur, 0, 1) : 0;
    const total = t ? t.cumBefore + t.km * kurva(p) : 0;
    const T = this.getT(), d = parts(T, m.tz);
    const y0 = parts(m.t0, m.tz).y, y1 = parts(m.t1, m.tz).y;
    const tahun = y0 === y1 ? String(y0) : `${y0} – ${y1}`;
    let sub = tahun;
    if (t && s <= this.akhirTrip + 0.35) {
      const at = t.at(kurva(p));
      const tempat = (m.nameAt(at[0], at[1]) || '').toLowerCase();
      sub = [tempat, `${BULAN[d.mo]} ${d.y}`].filter(Boolean).join(' · ');
    }
    const title = group(total) + ' km';
    this._hud = { title, sub, baked: true, T, total };

    const ringkas = this.editing ? 1 : smoothstep(this.akhirTrip + 0.5, this.akhirTrip + 1.4, s);
    const kota = jumlahKota(m);
    const stat = [`${group(m.stats.nTrips)} perjalanan`, `${m.stats.activeDays} hari aktif`, kota > 1 ? `${kota} kota` : ''].filter(Boolean).join('  ·  ');
    const baris = (bagian, tinggi, alpha = 1) => ({ bagian, tinggi, alpha });
    const teks = (isi, ukuran, tebal, warna = '#fff', rapat = 0) => ({ isi, ukuran: ukuran * u, tebal, warna, rapat: rapat * u });
    const barisStat = (k) => baris([teks(stat, 11.5 * k, 500, '#9fdcff')], 20 * k * u, ringkas);

    const isi = {};
    if (tata.info1) {
      const k = tata.info.s;
      isi.info = (f) => [baris([teks(title, 40 * k * f, 800, '#fff', -1 * k * f), teks('  ' + sub, 15 * k * f, 600, 'rgba(255,255,255,.92)')], 48 * k * f * u), barisStat(k * f)];
    } else {
      const a = tata.km.s, b = tata.tahun.s;
      isi.km = (f) => [baris([teks(title, 47 * a * f, 800, '#fff', -1.2 * a * f)], 52 * a * f * u)];
      isi.tahun = (f) => [baris([teks(sub, 15 * b * f, 600, 'rgba(255,255,255,.92)')], 22 * b * f * u), barisStat(b * f)];
    }
    const kredit = this.app.credits(this.useGlobe && s < this.I, tata.wm1);
    const w = tata.wm.s;
    isi.wm = (f) => kredit.map((l, i) => (i === 0
      ? baris([teks(l, 10 * w * f, 600, 'rgba(255,255,255,.76)')], 14 * w * f * u)
      : baris([teks(l, 6.4 * w * f, 400, 'rgba(255,255,255,.44)')], 9 * w * f * u)));

    const ukur = (daftar) => {
      let lebar = 0;
      for (const b of daftar) {
        b.w = 0;
        for (const q of b.bagian) {
          ctx.font = `${q.tebal} ${q.ukuran}px ${FONT}`;
          if ('letterSpacing' in ctx) ctx.letterSpacing = q.rapat + 'px';
          b.w += (q.w = ctx.measureText(q.isi).width);
        }
        if (b.alpha > 0) lebar = Math.max(lebar, b.w);
      }
      if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
      return lebar;
    };

    const base = vh * 0.765;
    const blok = [];
    let bawahAtas = base + 12 * u; // posisi bawaan watermark: di bawah blok tahun/info
    for (const k of Object.keys(isi)) {
      let daftar = isi[k](1), lebar = ukur(daftar);
      // teks panjang dikecilkan sampai muat di bingkai
      if (lebar > vw - 16) { daftar = isi[k]((vw - 16) / lebar); lebar = ukur(daftar); }
      // tinggi selalu memesan tempat untuk baris ringkasan, supaya blok tidak melompat di akhir
      const h = daftar.reduce((n, b) => n + b.tinggi, 0);
      const pos = tata[k];
      let atas;
      if (pos.y != null) atas = pos.y * vh;
      else if (k === 'km') atas = base - h * 0.8;
      else if (k === 'info') atas = base - daftar[0].tinggi * 0.78;
      else if (k === 'tahun') atas = base + 12 * u;
      else atas = bawahAtas;
      const cx = clamp(pos.x * vw, lebar / 2 + 6, Math.max(lebar / 2 + 6, vw - lebar / 2 - 6));
      atas = clamp(atas, 6, Math.max(6, vh - h - 6));
      if (k === 'tahun' || k === 'info') {
        const dasar = k === 'tahun' ? base + 12 * u : base - daftar[0].tinggi * 0.78;
        bawahAtas = dasar + h + 4 * u;
      }
      blok.push({ k, x: cx - lebar / 2, y: atas, w: lebar, h, cx, baris: daftar, s: clamp(pos.s, ...BATAS[k]) });
    }
    this.boxes = Object.fromEntries(blok.map((b) => [b.k, b]));
    return blok;
  }

  _teks(ctx, u, blok, pudar = 1) {
    const m = this.model, s = this.s, vw = this.vw, vh = this.vh;
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 12 * this.dpr;
    for (const b of blok) {
      if (pudar <= 0 && b.k !== 'wm') continue;
      let y = b.y;
      for (const r of b.baris) {
        if (r.alpha > 0) {
          let x = b.cx - r.w / 2;
          // semua bagian dalam satu baris memakai garis dasar yang sama
          ctx.textBaseline = 'alphabetic';
          const dasar = y + r.tinggi * 0.5 + r.bagian[0].ukuran * 0.35;
          ctx.globalAlpha = r.alpha * (b.k === 'wm' ? 1 : pudar);
          for (const q of r.bagian) {
            ctx.font = `${q.tebal} ${q.ukuran}px ${FONT}`;
            if ('letterSpacing' in ctx) ctx.letterSpacing = q.rapat + 'px';
            ctx.fillStyle = q.warna;
            ctx.fillText(q.isi, x, dasar);
            x += q.w;
          }
          ctx.globalAlpha = 1;
        }
        y += r.tinggi;
      }
    }
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';

    // judul perjalanan di pembuka
    const judul = judulTuring(m);
    const a = 1 - smoothstep(this.I * 0.62, this.I * 0.95, s);
    if (judul && a > 0) {
      ctx.globalAlpha = a;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff';
      ctx.font = `700 ${19 * u}px ${FONT}`;
      ctx.fillText(judul, vw / 2, Math.max(vh * 0.125, 98), vw - 40);
      ctx.globalAlpha = 1;
    }
    ctx.shadowBlur = 0;
  }

  _ruteBola(ctx, lat0, lng, R, x, y, alpha = 1) {
    const m = this.model;
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.globalCompositeOperation = 'lighter';
    const lewati = Math.max(1, Math.floor(m.trips.length / 300));
    for (let i = 0; i < m.trips.length; i += lewati) {
      const t = m.trips[i];
      const step = Math.max(1, Math.floor(t.n / 24));
      ctx.beginPath();
      let pen = false;
      for (let j = 0; j < t.n; j = j === t.n - 1 ? t.n : Math.min(t.n - 1, j + step)) {
        const q = onGlobe(yToLat(t.xy[j * 2 + 1]), xToLng(t.xy[j * 2]), lat0, lng, R * 1.003, x, y);
        if (!q) { pen = false; continue; }
        if (pen) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]);
        pen = true;
      }
      ctx.strokeStyle = this._warna(t);
      ctx.globalAlpha = 0.08 * alpha; ctx.lineWidth = 4.5; ctx.stroke();
      ctx.globalAlpha = 0.72 * alpha; ctx.lineWidth = 1.3; ctx.stroke();
    }
    ctx.restore();
  }

  // ---------- latar beranda: bola bumi berputar pelan dengan rute di permukaannya ----------
  renderIdle(clock) {
    const c = this.canvas, ctx = this.ctx;
    const vw = c.clientWidth, vh = c.clientHeight;
    if (!vw || !vh) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (c.width !== Math.round(vw * dpr) || c.height !== Math.round(vh * dpr)) { c.width = Math.round(vw * dpr); c.height = Math.round(vh * dpr); this.vw = 0; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#020610'; ctx.fillRect(0, 0, vw, vh);
    for (const [x, y, r, a] of this.bintang) {
      ctx.globalAlpha = a * (0.75 + 0.25 * Math.sin(clock * 1.3 + x * 40));
      ctx.fillStyle = '#cfe0ff'; ctx.fillRect(x * vw, y * vh, r, r);
    }
    ctx.globalAlpha = 1;
    const lebar = vw > 900;
    const R = lebar ? Math.min(vh * 0.4, vw * 0.27) : Math.min(vw * 0.42, vh * 0.21);
    const x = lebar ? vw * 0.69 : vw / 2, y = lebar ? vh * 0.5 : vh * 0.295;
    const m = this.model;
    let lat = -2, lng = 112;
    if (m && m.trips.length) {
      const h = m.home || { x: (m.bounds[0] + m.bounds[2]) / 2, y: (m.bounds[1] + m.bounds[3]) / 2 };
      lat = yToLat(h.y); lng = xToLng(h.x);
    }
    lng += Math.sin(clock * 0.11) * 34;
    const lat0 = lat * 0.5 + 6;
    this.globe.draw(ctx, { lat: lat0, lng, R, x, y, vw, vh, dpr });
    if (!this.globe.ready) { // sebelum tekstur datang
      const g = ctx.createRadialGradient(x - R * 0.3, y - R * 0.3, R * 0.1, x, y, R);
      g.addColorStop(0, '#123a66'); g.addColorStop(1, '#050d1e');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.fill();
    }
    if (!m) return;
    this._ruteBola(ctx, lat0, lng, R, x, y);
    if (m.home) {
      const q = onGlobe(yToLat(m.home.y), xToLng(m.home.x), lat0, lng, R, x, y);
      if (q) {
        const f = (clock * 0.6) % 1;
        ctx.strokeStyle = `rgba(255,255,255,${0.8 * (1 - f)})`; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(q[0], q[1], 4 + f * 16, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(q[0], q[1], 3, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
}
