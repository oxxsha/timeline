// Mode SINEMATIK v2: bumi 3D malam hari dengan kamera miring, jejak neon, bab per perjalanan.
// Sama seperti v1, semuanya hanya bergantung pada waktu (s), jadi geser linimasa dan
// video unduhan selalu sama dengan yang di layar. Antarmukanya juga sama (dipakai video.js).
import { Cinema, BESAR } from './cinema.js';
import { Bumi, kamera, proyeksi, ecef, R_KM, LEBIH_TINGGI, setRelief } from './bumi.js';
import { GUNUNG } from './gunung.js';
import { SOURCES } from './tiles.js';
import { CITIES, passedCities } from './cities.js';
import { opts, judulTuring, jumlahKota } from './extras.js';
import { style } from './colors.js';
import { studio, drawPhoto } from './studio.js';
import { namaWm } from './tata.js';
import { clamp, lerp, smoothstep, easeInOutCubic, group, parts, xToLng, yToLat, hslToRgb } from './util.js';

const HZ = 30;
const RAD = Math.PI / 180;
const BULAN = ['JAN', 'FEB', 'MAR', 'APR', 'MEI', 'JUN', 'JUL', 'AGU', 'SEP', 'OKT', 'NOV', 'DES'];
const BULAN_PANJANG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const FONT = '"Barlow Condensed", "Avenir Next Condensed", "Roboto Condensed", "Arial Narrow", sans-serif';
const WARNA = ['#ffa62b', '#ffe45c', '#45efb4', '#52d4ff', '#ff5c8a', '#c4f25a', '#c792ff', '#ff7a5c', '#62a8ff', '#ff9ee8', '#8dffad', '#ffc857'];
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const kurva = (u) => lerp(u, u * u * (3 - 2 * u), 0.55);
const tabrak = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

// jarak & arah (km, derajat) antar titik lat/lng
const selisih = (a, b) => {
  const x = (((b.lng - a.lng + 540) % 360) - 180) * Math.cos(((a.lat + b.lat) / 2) * RAD) * 111.32;
  return [x, (b.lat - a.lat) * 110.57];
};
const jarak = (a, b) => Math.hypot(...selisih(a, b));
const llXY = (x, y) => ({ lat: yToLat(y), lng: xToLng(x) });
const KOTA = CITIES.map((c) => ({ name: c.name, ...llXY(c.x, c.y), x: c.x, y: c.y }));
// tujuan liburan yang tidak ada di daftar kota, khusus untuk menamai bab
const TUJUAN = ('Danau Toba,2.66,98.87;Bukittinggi,-0.305,100.369;Puncak,-6.70,106.99;Pangandaran,-7.684,108.65;Dieng,-7.21,109.92;Borobudur,-7.608,110.204;'
  + 'Karimunjawa,-5.85,110.44;Bromo,-7.94,112.95;Gunungkidul,-8.03,110.60;Ubud,-8.507,115.263;Lombok,-8.65,116.32;Pulau Pari,-5.857,106.617;'
  + 'Anyer,-6.05,105.92;Jatiluhur,-6.52,107.39;Toraja,-2.97,119.90;Raja Ampat,-0.55,130.67;Belitung,-2.74,107.63;Wakatobi,-5.32,123.59')
  .split(';').map((t) => { const [name, lat, lng] = t.split(','); return { name, lat: +lat, lng: +lng }; });

function gauss(a, sigma) {
  const r = Math.ceil(sigma * 2.5), w = [];
  for (let i = -r; i <= r; i++) w.push(Math.exp(-(i * i) / (2 * sigma * sigma)));
  const out = new Float64Array(a.length);
  for (let i = 0; i < a.length; i++) {
    let s = 0, n = 0;
    for (let j = -r; j <= r; j++) { s += a[clamp(i + j, 0, a.length - 1)] * w[j + r]; n += w[j + r]; }
    out[i] = s / n;
  }
  return out;
}
const maksFilter = (a, r) => a.map((_, i) => {
  let m = -Infinity;
  for (let j = Math.max(0, i - r); j <= Math.min(a.length - 1, i + r); j++) m = Math.max(m, a[j]);
  return m;
});

export class Cinema2 extends Cinema {
  constructor(app) {
    super(app);
    this.bumi = new Bumi();
    this.bisaEdit = false;
    this.tenang = matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    this.skalaGl = 1; this.lambat = 0;
    document.fonts?.load('700 40px "Barlow Condensed"').catch(() => {});
    document.fonts?.load('600 12px "Barlow Condensed"').catch(() => {});
  }
  get didukung() { return this.bumi.ok; }

  _sumber() {
    const b = this.app.basemap;
    const s = b === 'none' ? [] : b === 'dark' ? [SOURCES.cartoDark] : [SOURCES.eox, SOURCES.esri];
    this.bumi.setSumber(s.length ? s : [null]);
  }

  // ---------- bab: rangkaian kegiatan yang jauh dari rumah ----------
  _bab() {
    const m = this.model, trips = m.trips;
    this.titik = trips.map((t) => {
      const n = clamp(Math.ceil(t.lenKm / 4), 4, 24), out = [], xy = [0, 0];
      for (let i = 0; i <= n; i++) { t.at(i / n, xy); out.push(llXY(xy[0], xy[1])); }
      return out;
    });
    const rumah = m.home ? llXY(m.home.x, m.home.y) : this.titik[0][0];
    this.rumah = rumah;
    const jauh = this.titik.map((p) => p.reduce((a, q) => { const d = jarak(rumah, q); return d > a.d ? { d, q } : a; }, { d: 0, q: p[0] }));

    let bab = [];
    for (const batas of [35, 80, 200]) {
      bab = [];
      let kini = null;
      trips.forEach((t, i) => {
        if (jauh[i].d < batas) { kini = null; return; }
        // jeda panjang memulai bab baru hanya kalau sempat pulang
        if (kini && t.a - trips[kini.akhir].b > 4 * 86400 && jarak(rumah, this.titik[kini.akhir].at(-1)) < batas) kini = null;
        if (!kini) bab.push((kini = { isi: [], akhir: i, puncak: jauh[i] }));
        kini.isi.push(i); kini.akhir = i;
        if (jauh[i].d > kini.puncak.d) kini.puncak = jauh[i];
      });
      if (bab.length <= 36) break;
    }
    // semua perjalanan dekat rumah: bab per bulan
    if (!bab.length) {
      let lalu = '';
      trips.forEach((t, i) => {
        const d = parts(t.a, m.tz), k = d.y + '-' + d.mo;
        if (k !== lalu) { bab.push({ isi: [], puncak: jauh[i], nama: BULAN_PANJANG[d.mo] }); lalu = k; }
        const c = bab[bab.length - 1];
        c.isi.push(i); c.akhir = i;
        if (jauh[i].d > c.puncak.d) c.puncak = jauh[i];
      });
    }

    const namaDi = (q) => {
      let best = null, bd = 30;
      for (const c of [...TUJUAN, ...KOTA]) { const d = jarak(c, q); if (d < bd) { bd = d; best = c.name; } }
      if (best) return best;
      const x = (q.lng + 180) / 360, s = Math.sin(q.lat * RAD), y = 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
      best = m.nameAt(x, y);
      if (best) return best;
      bd = 90;
      for (const c of KOTA) { const d = jarak(c, q); if (d < bd) { bd = d; best = c.name; } }
      return best;
    };
    const dua = style.mode === 'satu';
    this.babDari = new Array(trips.length).fill(-1);
    bab.forEach((c, k) => {
      c.k = k;
      c.nama = c.nama || namaDi(c.puncak.q) || `Perjalanan ${k + 1}`;
      c.hex = dua ? style.color : WARNA[k % WARNA.length];
      c.titik = c.isi.flatMap((i) => this.titik[i]);
      // sumbu rute -> arah kamera, dilipat ke ±90° supaya layar tidak terbalik-balik
      const [dx, dy] = selisih(rumah, c.puncak.q);
      let h = Math.atan2(dx, dy) / RAD;
      if (h > 90) h -= 180; else if (h < -90) h += 180;
      c.arah = c.puncak.d > 60 ? clamp(h * 0.85, -52, 52) : 0;
      for (const i of c.isi) this.babDari[i] = k;
    });
    this.bab = bab;
  }

  // ---------- jadwal ----------
  waktu() {
    const m = this.model;
    const nb = this.bab?.length || Math.min(30, Math.ceil(m.trips.length / 8));
    const total = studio.durasi || Math.round(clamp(12 + nb * 1.9 + Math.min(10, m.trips.length * 0.02), 24, 72));
    return { total, To: Math.min(7, total * 0.25) };
  }

  plan() {
    const m = this.model, trips = m.trips, n = trips.length;
    if (!n || !this.vw || !this.bumi.ok) return;
    const frac = this.duration > 1 ? this.s / this.duration : 0;
    this._sumber();
    this._bab();
    const { total, To } = this.waktu();
    const I = (this.I = Math.min(4.8, (total - To) * 0.28));
    this.To = To; this.So = total - To; this.duration = total; this.jenisOutro = 'klasik';
    const B = total - To - I;

    // waktu dibagi per bab dulu (tiap bab dapat jatah minimum), baru per kegiatan
    const bobot = trips.map((t) => 0.2 + Math.sqrt(t.km) * 0.1);
    const grup = this.bab.map((c) => ({ isi: c.isi, w: Math.sqrt(c.isi.reduce((a, i) => a + bobot[i], 0)) + 0.5 }));
    const lokal = trips.map((_, i) => i).filter((i) => this.babDari[i] < 0);
    const jatahLokal = lokal.length ? B * Math.min(grup.length ? 0.14 : 1, lokal.length / n) : 0;
    const dur = new Array(n).fill(0);
    const sumG = grup.reduce((a, g) => a + g.w, 0);
    for (const g of grup) {
      const d = ((B - jatahLokal) * g.w) / sumG, w = g.isi.reduce((a, i) => a + bobot[i], 0);
      for (const i of g.isi) dur[i] = (d * bobot[i]) / w;
    }
    const wl = lokal.reduce((a, i) => a + bobot[i], 0);
    for (const i of lokal) dur[i] = (jatahLokal * bobot[i]) / wl;
    let s = I;
    this.sched = trips.map((t, i) => { const o = { s0: s, dur: Math.max(1e-4, dur[i]), s1: s + dur[i] }; s = o.s1; return o; });
    this.akhirTrip = this.So;
    this.s = frac * total;
    for (const c of this.bab) { c.s0 = this.sched[c.isi[0]].s0; c.s1 = this.sched[c.akhir].s1; }

    this._rencanaKamera();
    this._rencanaRute();
    this._rencanaKota();
  }

  // bingkai sekumpulan titik untuk heading tertentu -> {lat,lng,d,p}
  _bingkaiTitik(titik, h, minKm = 32, pitch) {
    const asal = titik[0], ch = Math.cos(h * RAD), sh = Math.sin(h * RAD);
    let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    for (const q of titik) {
      const [x, y] = selisih(asal, q), u = x * ch - y * sh, v = x * sh + y * ch;
      if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v;
    }
    const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2, x = cu * ch + cv * sh, y = -cu * sh + cv * ch;
    const hw = Math.max((u1 - u0) / 2, minKm), hv = Math.max((v1 - v0) / 2, minKm);
    const S = 2 * Math.max(hw, hv);
    const p = pitch ?? (this.tenang ? 25 : lerp(63, 22, smoothstep(Math.log(900), Math.log(7000), Math.log(S))));
    const lanskap = this.vw > this.vh, ty = Math.tan((lanskap ? 19 : 21) * RAD), tx = (ty * this.vw) / this.vh;
    const d = Math.max(hw / (tx * 0.7), (hv * Math.cos(p * RAD)) / (ty * 0.46) + hv * Math.sin(p * RAD) * 0.35);
    return { lat: asal.lat + y / 110.57, lng: asal.lng + x / (111.32 * Math.cos(asal.lat * RAD)), d: d / R_KM, p };
  }

  posisi(s) {
    const sc = this.sched, i = Math.max(0, this.idxAt(s));
    const p = clamp((s - sc[i].s0) / sc[i].dur, 0, 1), t = this.model.trips[i];
    const q = t.at(kurva(p));
    return { i, p, ...llXY(q[0], q[1]), x: q[0], y: q[1] };
  }

  _rencanaKamera() {
    const N = Math.ceil(this.duration * HZ) + 1, I = this.I, sc = this.sched;
    const X = new Float64Array(N), Y = new Float64Array(N), Z = new Float64Array(N), D = new Float64Array(N), P = new Float64Array(N);
    const HS = new Float64Array(N), HC = new Float64Array(N);
    let arah = this.bab[0]?.arah || 0;
    for (let k = 0; k < N; k++) {
      const t = clamp(k / HZ, I, this.So);
      const i = Math.max(0, this.idxAt(t));
      let c = this.babDari[i] >= 0 ? this.bab[this.babDari[i]] : null;
      // sesaat sebelum bab berikutnya, kamera sudah mulai bergeser
      const dekat = this.bab.find((b) => b.s0 > t && b.s0 - t < 0.7);
      if (!c && dekat) c = dekat;
      let titik;
      if (c) {
        arah = c.arah;
        titik = [];
        for (const j of c.isi) {
          if (sc[j].s0 > t + 0.9) break;
          const q = this.titik[j];
          const sampai = sc[j].s1 <= t + 0.9 ? q.length : Math.max(2, Math.ceil(q.length * clamp((t + 0.9 - sc[j].s0) / sc[j].dur, 0, 1)));
          for (let a = 0; a < sampai; a++) titik.push(q[a]);
        }
        if (!titik.length) titik = [this.titik[c.isi[0]][0]];
      } else {
        arah = 0;
        titik = [];
        for (let j = i; j >= 0 && sc[j].s1 > t - 0.8; j--) titik.push(...this.titik[j]);
        for (let j = i + 1; j < sc.length && sc[j].s0 < t + 0.9; j++) titik.push(...this.titik[j]);
        if (!titik.length) titik = this.titik[i];
      }
      const h = this.tenang ? 0 : arah;
      const f = this._bingkaiTitik(titik, h);
      const e = ecef(f.lat, f.lng);
      X[k] = e[0]; Y[k] = e[1]; Z[k] = e[2]; D[k] = Math.log(f.d); P[k] = f.p;
      HS[k] = Math.sin(h * RAD); HC[k] = Math.cos(h * RAD);
    }
    const d = gauss(maksFilter(D, Math.round(HZ * 0.3)), HZ * 0.42);
    const x = gauss(X, HZ * 0.36), y = gauss(Y, HZ * 0.36), z = gauss(Z, HZ * 0.36);
    const hs = gauss(HS, HZ * 0.8), hc = gauss(HC, HZ * 0.8), p = gauss(P, HZ * 0.6);
    const la = new Float64Array(N), ln = new Float64Array(N), hd = new Float64Array(N);
    const ty = Math.tan((this.vw > this.vh ? 19 : 21) * RAD), tx = (ty * this.vw) / this.vh;
    for (let k = 0; k < N; k++) {
      let lat = Math.atan2(y[k], Math.hypot(x[k], z[k])) / RAD, lng = Math.atan2(x[k], z[k]) / RAD;
      const t = k / HZ;
      // ujung jejak tidak boleh lepas dari layar
      if (t > I && t < this.So) {
        const h = this.posisi(t), dx = selisih({ lat, lng }, h), r = Math.hypot(...dx), maks = Math.exp(d[k]) * R_KM * tx * 0.72;
        if (r > maks) { const f = 1 - maks / r; lat += (dx[1] * f) / 110.57; lng += (dx[0] * f) / (111.32 * Math.cos(lat * RAD)); }
      }
      la[k] = lat; ln[k] = lng;
      hd[k] = Math.atan2(hs[k], hc[k]) / RAD + (this.tenang ? 0 : 10 * Math.sin(t * 0.22));
    }
    this.jalur = { lat: gauss(la, HZ * 0.08), lng: gauss(ln, HZ * 0.08), d, h: hd, p };

    // pandangan penutup: seluruh rute
    const semua = this.titik.flat();
    this.tutup = this._bingkaiTitik(semua, 0, 120, this.tenang ? 12 : 28);
    this.tutup.d *= 1.22; this.tutup.h = 0;
  }

  kameraDi(s) {
    const J = this.jalur, N = J.d.length;
    const at = (a, t) => { const f = clamp(t * HZ, 0, N - 1), i = Math.floor(f), j = Math.min(N - 1, i + 1); return lerp(a[i], a[j], f - i); };
    const ambil = (t) => ({ lat: at(J.lat, t), lng: at(J.lng, t), d: Math.exp(at(J.d, t)), h: at(J.h, t), p: at(J.p, t) });
    const I = this.I;
    if (s < I) {
      // bola bumi berputar pelan, lalu menukik
      const a = ambil(I);
      const lanskap = this.vw > this.vh, ty = Math.tan((lanskap ? 19 : 21) * RAD), tx = (ty * this.vw) / this.vh;
      const d0 = 1 / Math.sin(Math.atan(0.84 * Math.min(tx, ty * 0.8))) - 1;
      const geser = smoothstep(0, I * 0.56, s), turun = easeInOutCubic(clamp((s - I * 0.28) / (I * 0.72), 0, 1));
      const miring = smoothstep(I * 0.58, I, s);
      return {
        lat: lerp(9, a.lat, geser), lng: a.lng - 64 * (1 - geser),
        d: Math.exp(lerp(Math.log(d0 * (1 - 0.06 * smoothstep(0, I * 0.3, s))), Math.log(a.d), turun)),
        h: a.h * miring, p: a.p * miring,
      };
    }
    if (s <= this.So) return ambil(s);
    const a = ambil(this.So), z = this.tutup, tau = s - this.So, e = easeInOutCubic(clamp(tau / 2.8, 0, 1));
    const dh = ((z.h - a.h + 540) % 360) - 180, dl = ((z.lng - a.lng + 540) % 360) - 180;
    const k = {
      lat: lerp(a.lat, z.lat, e), lng: a.lng + dl * e,
      d: Math.exp(lerp(Math.log(a.d), Math.log(z.d * (1 + 0.012 * tau)), e)),
      h: a.h + dh * e + (this.tenang ? 0 : tau * 0.9 * e), p: lerp(a.p, z.p, e),
    };
    if (opts.outroV2 === 'orbit') { k.h += tau * 11; k.p = lerp(a.p, 52, e); k.d *= 1 + 0.15 * e; }
    if (opts.outroV2 === 'angkasa') {
      const n = easeInOutCubic(clamp((tau - 0.6) / 4, 0, 1));
      k.d = Math.exp(lerp(Math.log(k.d), Math.log(2.4), n)); k.p *= 1 - n; k.h *= 1 - n;
    }
    return k;
  }

  // ---------- rute 3D ----------
  _rencanaRute() {
    const m = this.model, trips = m.trips;
    const maks = clamp(Math.floor(90000 / trips.length), 10, 700);
    const garisUntuk = (i) => {
      const t = trips[i], out = [], xy = [0, 0];
      const terbang = /FLY|FLIGHT/i.test(t.m) || (t.km > 250 && jarak(this.titik[i][0], this.titik[i].at(-1)) > t.km * 0.92);
      if (terbang) {
        const a = this.titik[i][0], b = this.titik[i].at(-1), jauh = jarak(a, b), A = ecef(a.lat, a.lng), B = ecef(b.lat, b.lng);
        for (let k = 0; k <= 96; k++) {
          const f = k / 96, e = [lerp(A[0], B[0], f), lerp(A[1], B[1], f), lerp(A[2], B[2], f)];
          out.push({ lat: Math.atan2(e[1], Math.hypot(e[0], e[2])) / RAD, lng: Math.atan2(e[0], e[2]) / RAD, u: i + f, lift: (Math.sin(Math.PI * f) * jauh * 0.07) / R_KM });
        }
        return out;
      }
      const n = clamp(Math.ceil(t.lenKm / 0.25), 2, maks);
      for (let k = 0; k <= n; k++) { t.at(k / n, xy); out.push({ ...llXY(xy[0], xy[1]), u: i + k / n }); }
      return out;
    };
    const grup = this.bab.map((c) => ({ warna: rgb(c.hex), lebar: 5.8, alpha: 0.55, garis: c.isi.map(garisUntuk) }));
    const lokal = trips.map((_, i) => i).filter((i) => this.babDari[i] < 0);
    if (lokal.length) grup.push({ warna: rgb('#ffe2a8'), lebar: 4.6, alpha: 0.42, garis: lokal.map(garisUntuk) });
    this.grup = grup;

    // tingkat DEM untuk tinggi rute: sedetail mungkin dengan jumlah tile wajar
    const b = m.bounds;
    let z = 9;
    while (z > 3 && (Math.floor(b[2] * 2 ** z) - Math.floor(b[0] * 2 ** z) + 1) * (Math.floor(b[3] * 2 ** z) - Math.floor(b[1] * 2 ** z) + 1) > 100) z--;
    this.zDem = z;
    this.bumi.setRute(grup, z);
    this.ruteDibuat = performance.now();
  }

  _rencanaKota() {
    const m = this.model;
    const lewat = passedCities(m), ada = new Set(lewat.map((c) => c.name));
    this.nKota = lewat.length;
    const semua = lewat.map((c) => ({ name: c.name, ...llXY(c.x, c.y), s: this.sFromT(c.T), utama: 1 }));
    for (const c of this.bab) {
      if (!ada.has(c.nama) && !c.nama.startsWith('Perjalanan') && !BULAN_PANJANG.includes(c.nama)) {
        const i = c.isi.find((j) => this.titik[j].some((q) => jarak(q, c.puncak.q) < 8)) ?? c.akhir;
        semua.push({ name: c.nama, ...c.puncak.q, s: this.sched[i].s0 + this.sched[i].dur * 0.9, utama: 2 });
      }
    }
    this.labelKota = semua.sort((a, b) => b.utama - a.utama || a.s - b.s);
    // kota besar sebagai penunjuk arah saat menukik
    this.penunjuk = BESAR.map((c) => ({ name: c.name, ...llXY(c.x, c.y) }));
  }

  // ---------- gambar ----------
  _siapkanKamera(s) {
    const k = this.skalaGl;
    const c = this.kameraDi(s), f = { normal: 1, tinggi: 1.1, ekstrem: 1.2 }[opts.relief] || 1;
    return kamera({ ...c, p: Math.max(c.p, Math.min(68, c.p * f)) }, Math.round(this.canvas.width * k), Math.round(this.canvas.height * k));
  }

  prefetch() {
    if (!this.jalur) return;
    this._sumber();
    this.bumi.muat([0, this.I * 0.62, this.I * 0.85, this.I, this.I + 2, this.duration].map((t) => this._siapkanKamera(t)));
  }
  // resolusi kecil tidak perlu menunggu setiap tile
  busy() { return this.missing > (this.forced && Math.min(this.forced.W, this.forced.H) <= 720 ? 4 : 0); }
  update(dt) {
    if (this.s === 0) this.tunggu = 0;
    if (!this.forced && this.s < this.I && this.bumi.sat && this.bumi.kurang > 4 && (this.tunggu || 0) < 4) {
      this.tunggu = (this.tunggu || 0) + dt;
      return false;
    }
    return super.update(dt);
  }

  render(dt = 0) {
    if (!this.vw || !this.jalur) this.resize();
    if (!this.jalur || !this.sched) return;
    this._sumber();
    if (setRelief({ normal: 2.8, tinggi: 4.5, ekstrem: 6.5 }[opts.relief] || 2.8) && this.grup) this.bumi.setRute(this.grup, this.zDem);
    const ctx = this.ctx, vw = this.vw, vh = this.vh, s = this.s, m = this.model;
    // perangkat lambat: turunkan resolusi 3D saat memutar langsung (tidak pernah saat render video)
    if (this.forced) this.skalaGl = this.forced.ultra ? clamp(Math.sqrt(4.5e6 / (this.forced.W * this.forced.H)), 1, 1.45) : 1;
    else {
      const maks = Math.min(1, 2.2 / this.dpr);
      if (dt > 0.034) this.lambat++; else if (dt > 0 && dt < 0.022) this.lambat--;
      this.lambat = clamp(this.lambat, -90, 30);
      if (this.skalaGl > maks) this.skalaGl = maks;
      if (this.lambat >= 30 && this.skalaGl > 0.65) { this.skalaGl *= 0.85; this.lambat = 0; }
      else if (this.lambat <= -90 && this.skalaGl < maks) { this.skalaGl = Math.min(maks, this.skalaGl * 1.15); this.lambat = 0; }
    }
    if (this.bumi.ruteKurang && performance.now() - this.ruteDibuat > (this.forced ? 60 : 600)) {
      this.bumi.setRute(this.grup, this.zDem);
      this.ruteDibuat = performance.now();
    }
    if (passedCities(m).length !== this.nKota) this._rencanaKota();

    const cam = this._siapkanKamera(s);
    const h = this.posisi(Math.min(s, this.So));
    const tau = s - this.So;
    const P = s < this.I ? 0 : tau > 0 ? m.trips.length + 1 : h.i + kurva(h.p);
    const zona = opts.blur === 'nyala' ? (m.zona || []).map((z) => ({ ...llXY(z.x, z.y), r: z.r * m.K })) : [];
    const gambar = this.bumi.render(cam, {
      P, aktif: tau > 0 ? 1e9 : h.i, zona, waktu: s, mutu: this.forced?.ultra ? 1.25 : this.forced && Math.min(this.forced.W, this.forced.H) <= 720 ? 1.4 : 1, // detail tile
      skala: (cam.w / 430) * (vw > vh ? 0.62 : 1), redup: 0.12 * smoothstep(0.4, 2.4, tau),
      alphaRute: 1 + 0.35 * smoothstep(0, 2, tau),
    });
    this.missing = this.forced ? this.bumi.kurang + (this.bumi.ruteKurang ? 1 : 0) : 0;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.shadowBlur = 0;
    if (!gambar) { ctx.fillStyle = '#020610'; ctx.fillRect(0, 0, this.canvas.width, this.canvas.height); return; }
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(gambar, 0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // kamera dalam piksel logis untuk teks
    const L = { ...cam, w: vw, h: vh };
    const px = (q) => {
      const h = this.bumi.tinggiDi(q.lat, q.lng, this.zDem, false) || 0;
      return proyeksi(L, ecef(q.lat, q.lng, 1 + (h * LEBIH_TINGGI + 250) / (R_KM * 1000)));
    };
    const u = Math.min(vw, vh * 0.5625) / 405;
    const d = this.kameraDi(s).d;
    if (this.bumi.lampuGagal && this.app.satLike) this._lampuCadangan(ctx, px, u, d);
    ctx.globalAlpha = 0.2 + 0.8 * smoothstep(this.I * 0.5, this.I, s);
    this._gelapTepi(ctx, smoothstep(0, 0.8, tau));
    ctx.globalAlpha = 1;
    if (s >= this.I && tau <= 0) this._kepala(ctx, px, h, u);
    const pakai = this._areaTeks(u, tau);
    this._label(ctx, px, u, pakai, tau);
    if (opts.efek === 'nyala') this._bar(ctx, 0.055);
    if (tau <= 0.35 && opts.hud !== 'mati') this._hudJalan(ctx, u, 1 - smoothstep(0, 0.35, tau));
    if (tau > 0) { if (opts.outroV2 === 'angka') this._penutup(ctx, u, tau); else this._penutupFilm(ctx, u, tau); }
    this._judul(ctx, u);
    this._kredit(ctx, u);
    drawPhoto(this, ctx, vw, vh);
    this.boxes = {};
    const total = this._total(s);
    this._hud = { title: group(total) + ' km', sub: this.babDari[h.i] >= 0 ? this.bab[this.babDari[h.i]].nama : '', baked: true, T: this.getT(), total };
  }

  _total(s) {
    if (s < this.I) return 0;
    const h = this.posisi(Math.min(s, this.So)), t = this.model.trips[h.i];
    return s >= this.So ? this.model.totalKm : t.cumBefore + t.km * kurva(h.p);
  }

  _gelapTepi(ctx, akhir) {
    const vw = this.vw, vh = this.vh;
    const grad = (y0, y1, a) => {
      const g = ctx.createLinearGradient(0, y0, 0, y1);
      g.addColorStop(0, `rgba(2,5,16,${a})`); g.addColorStop(1, 'rgba(2,5,16,0)');
      ctx.fillStyle = g; ctx.fillRect(0, Math.min(y0, y1), vw, Math.abs(y1 - y0));
    };
    grad(0, vh * (0.24 + 0.14 * akhir), 0.72 + 0.1 * akhir);
    grad(vh, vh * (0.66 - 0.1 * akhir), 0.9);
  }

  _lampuCadangan(ctx, px, u, d) {
    ctx.globalCompositeOperation = 'lighter';
    const r = clamp((2.2 * u * 0.35) / Math.sqrt(d), 2 * u, 34 * u);
    for (const c of KOTA) {
      const q = px(c);
      if (!q || q[0] < -r || q[0] > this.vw + r || q[1] < -r || q[1] > this.vh + r) continue;
      const g = ctx.createRadialGradient(q[0], q[1], 0, q[0], q[1], r);
      g.addColorStop(0, 'rgba(255,205,130,.2)'); g.addColorStop(1, 'rgba(255,170,80,0)');
      ctx.fillStyle = g; ctx.fillRect(q[0] - r, q[1] - r, r * 2, r * 2);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  _kepala(ctx, px, h, u) {
    // penerbangan: ujungnya ada di busur, bukan di tanah
    const q = px(h);
    if (!q) return;
    const [x, y] = q, k = this.babDari[h.i], hex = k >= 0 ? this.bab[k].hex : '#ffe2a8';
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(x, y, 0, x, y, 22 * u);
    g.addColorStop(0, hex + '55'); g.addColorStop(1, hex + '00');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 22 * u, 0, Math.PI * 2); ctx.fill();
    const f = (this.s * 1.1) % 1;
    ctx.strokeStyle = hex; ctx.globalAlpha = 0.7 * (1 - f); ctx.lineWidth = 1.4 * u;
    ctx.beginPath(); ctx.ellipse(x, y, (5 + f * 24) * u, (5 + f * 24) * u * 0.6, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, 2.8 * u, 0, Math.PI * 2); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }

  _areaTeks(u, tau) {
    const vw = this.vw, vh = this.vh;
    if (tau > 0.6) return [{ x: 0, y: 0, w: vw, h: vh * 0.3 }, { x: 0, y: vh * 0.74, w: vw, h: vh * 0.26 }];
    return [
      { x: 0, y: 0, w: vw * 0.62, h: this._atas() + 70 * u },
      { x: 0, y: vh * 0.815 - 60 * u, w: vw * 0.7, h: vh },
    ];
  }

  _teks(ctx, isi, x, y, ukuran, tebal, { warna = '#fff', rapat = 0, alpha = 1, rata = 'left', maks } = {}) {
    if (alpha <= 0.003) return 0;
    ctx.font = `${tebal} ${ukuran}px ${FONT}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = rapat + 'px';
    let w = ctx.measureText(isi).width;
    const skala = maks && w > maks ? maks / w : 1;
    if (skala < 1) { ctx.font = `${tebal} ${ukuran * skala}px ${FONT}`; if ('letterSpacing' in ctx) ctx.letterSpacing = rapat * skala + 'px'; w = ctx.measureText(isi).width; }
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.fillStyle = warna; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(isi, rata === 'center' ? x - (w - rapat * skala) / 2 : rata === 'right' ? x - w : x, y);
    ctx.globalAlpha = 1;
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    return w;
  }

  _label(ctx, px, u, pakai, tau) {
    const vw = this.vw, vh = this.vh, s = this.s, lihat = this.kameraDi(s), d = lihat.d;
    let n = 0;
    const ditulis = new Set();
    ctx.shadowColor = 'rgba(0,0,0,.9)';
    const tulis = (nama, q, alpha, tumbuh) => {
      const titik = px(q);
      if (!titik || alpha <= 0.01) return;
      const [x, y] = titik;
      if (x < 12 * u || x > vw - 12 * u || y < vh * 0.1 || y > vh * 0.88) return;
      const isi = nama.toUpperCase(), uk = 10.5 * u, tangkai = 17 * u * tumbuh;
      ctx.font = `600 ${uk}px ${FONT}`;
      const w = ctx.measureText(isi).width + isi.length * 1.1 * u;
      const kiri = x + w + 8 * u > vw;
      const kotak = { x: kiri ? x - w - 6 * u : x - 3 * u, y: y - tangkai - uk, w: w + 10 * u, h: uk + 8 * u };
      if (pakai.some((p) => tabrak(p, kotak))) return;
      pakai.push(kotak); n++; ditulis.add(nama);
      ctx.shadowBlur = 6 * this.dpr;
      ctx.globalAlpha = alpha * 0.75;
      ctx.fillStyle = '#fff';
      ctx.fillRect(x - 0.5 * u, y - tangkai, Math.max(1 / this.dpr, u), tangkai);
      ctx.globalAlpha = alpha;
      ctx.beginPath(); ctx.arc(x, y, 1.9 * u, 0, Math.PI * 2); ctx.fill();
      this._teks(ctx, isi, kiri ? x - 4 * u : x + 4 * u, y - tangkai + 3 * u, uk, 600, { rapat: 1.1 * u, alpha, rata: kiri ? 'right' : 'left' });
    };
    const boleh = (nm) => (KOTA.some((k) => k.name === nm) ? opts.lblKota : opts.daerah) !== 'mati';
    if (opts.lblGunung !== 'mati' && tau <= 0) {
      const ag = smoothstep(this.I * 0.6, this.I * 0.85, s) * (1 - smoothstep(0.35, 0.7, d));
      let g = 0;
      for (const c of GUNUNG) {
        if (g >= 7 || jarak(lihat, c) > d * R_KM * 1.6 + 60) continue;
        const lama = n;
        tulis(`▲ ${c.name} ${c.m} m`, c, ag, 1.5);
        if (n > lama) g++;
      }
    }
    for (const c of this.labelKota) {
      if (c.s > s || n >= 11 || s < this.I || !boleh(c.name)) continue;
      const a = smoothstep(0, 0.45, s - c.s);
      tulis(c.name, c, a * (1 - smoothstep(0, 0.4, tau) + smoothstep(2.4, 3.2, tau)), a);
    }
    // kota besar sebagai penunjuk arah, sepanjang video; lebih redup daripada kota yang dilewati
    const a = smoothstep(this.I * 0.55, this.I * 0.75, s) * (1 - smoothstep(0.55, 0.9, d)) * (1 - smoothstep(0, 0.4, tau) + smoothstep(2.4, 3.2, tau));
    let besar = 0;
    for (const c of this.penunjuk) {
      if (besar >= 12 || opts.lblKota === 'mati') break;
      // yang jauh di dekat cakrawala dilewati supaya tidak menumpuk
      if (ditulis.has(c.name) || jarak(lihat, c) > d * R_KM * 1.6 + 60) continue;
      const sebelum = n;
      tulis(c.name, c, a * 0.72, 1);
      if (n > sebelum) besar++;
    }
    ctx.shadowBlur = 0;
  }

  _atas() { return Math.max(this.vh * 0.085, this.forced ? 0 : Math.min(86, this.vh * 0.14)); }

  // tanggal + bab di kiri atas, odometer di kiri bawah, linimasa bab
  _hudJalan(ctx, u, pudar) {
    const m = this.model, s = this.s, vw = this.vw, vh = this.vh;
    const muncul = smoothstep(this.I - 0.5, this.I + 0.15, s) * pudar;
    const x = vw > vh ? Math.max(32, vw * 0.05) : 24 * u;
    const mini = opts.hud === 'minimal';
    if (opts.hud === 'kaca') {
      ctx.globalAlpha = muncul; ctx.fillStyle = 'rgba(12,22,44,.55)'; ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = u;
      for (const [y, t] of [[this._atas() - 22 * u, 98 * u], [vh * 0.815 - 52 * u, 80 * u]]) {
        ctx.beginPath(); ctx.roundRect(x - 12 * u, y, 210 * u, t, 14 * u); ctx.fill(); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    ctx.shadowColor = 'rgba(0,0,0,.65)'; ctx.shadowBlur = 10 * this.dpr;
    const d = parts(this.getT(), m.tz), atas = this._atas();
    if (!mini) this._teks(ctx, `${d.d} ${BULAN[d.mo]} ${d.y}`, x, atas, 13 * u, 600, { rapat: 2.4 * u, alpha: muncul * 0.88 });
    // bab aktif, atau yang terakhir selesai
    let c = null;
    for (const b of this.bab) if (b.s0 <= s + 0.01) c = b;
    if (c && !mini) {
      const masuk = easeInOutCubic(clamp((s - c.s0) / 0.55, 0, 1));
      const redup = lerp(1, 0.35, smoothstep(0.2, 0.9, s - c.s1));
      const a = muncul * masuk * redup;
      this._teks(ctx, `TRIP ${String(c.k + 1).padStart(2, '0')} / ${String(this.bab.length).padStart(2, '0')}`, x, atas + 20 * u, 10 * u, 600, { rapat: 1.8 * u, alpha: a * 0.72 });
      const nama = c.nama.toUpperCase();
      ctx.save();
      ctx.beginPath(); ctx.rect(0, atas + 24 * u, vw, 34 * u); ctx.clip();
      this._teks(ctx, nama, x, atas + 47 * u + (1 - masuk) * 24 * u, 27 * u, 700, { warna: c.hex, rapat: 0.5 * u, alpha: a, maks: vw * 0.72 });
      ctx.restore();
      const km = jarak(this.rumah, c.puncak.q);
      if (km > 20) this._teks(ctx, `${group(km)} KM DARI RUMAH`, x, atas + 64 * u, 9.5 * u, 600, { rapat: 1.6 * u, alpha: a * 0.6 * smoothstep(0.5, 1, s - c.s0) });
    }

    const total = this._total(s), yKm = vh * 0.815;
    const a = muncul * smoothstep(0, 1, total);
    const w = this._angka(ctx, group(total), x, yKm, 52 * u, a);
    this._teks(ctx, 'KM', x + w + 6 * u, yKm, 13 * u, 700, { rapat: 1.5 * u, alpha: a * 0.82 });

    // linimasa: satu ruas per bab, terisi sesuai waktu
    const n = this.bab.length;
    if (n > 1 && n <= 40) {
      const lebar = Math.min(vw - x * 2, 300 * u), g = 2.5 * u, seg = (lebar - g * (n - 1)) / n, y = yKm + 16 * u;
      ctx.shadowBlur = 0;
      this.bab.forEach((b, i) => {
        const p = clamp((s - b.s0) / (b.s1 - b.s0), 0, 1), bx = x + i * (seg + g);
        ctx.globalAlpha = muncul * 0.22; ctx.fillStyle = '#fff'; ctx.fillRect(bx, y, seg, 2.2 * u);
        ctx.globalAlpha = muncul; ctx.fillStyle = b.hex; ctx.fillRect(bx, y, seg * p, 2.2 * u);
      });
      ctx.globalAlpha = 1;
    }
    ctx.shadowBlur = 0;
  }

  _bar(ctx, porsi) {
    const t = this.vh * porsi;
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, this.vw, t); ctx.fillRect(0, this.vh - t, this.vw, t);
  }

  _penutupFilm(ctx, u, tau) {
    const m = this.model, cx = this.vw / 2, vh = this.vh, y = vh * 0.7;
    const a = (t) => smoothstep(t, t + 0.9, tau);
    this._bar(ctx, 0.1 * easeInOutCubic(a(0)));
    ctx.shadowColor = 'rgba(0,0,0,.85)'; ctx.shadowBlur = 14 * this.dpr;
    this._teks(ctx, 'SEBUAH PERJALANAN', cx, y - 74 * u, 11 * u, 600, { rapat: 7 * u, alpha: a(0.8) * 0.85, rata: 'center' });
    const km = m.totalKm * (1 - Math.pow(1 - clamp((tau - 1) / 2.4, 0, 1), 3));
    this._angka(ctx, group(km), cx, y, 72 * u, a(1), 'center');
    this._teks(ctx, 'KILOMETER', cx, y + 24 * u, 12 * u, 600, { rapat: 8 * u, alpha: a(1.3), rata: 'center' });
    this._teks(ctx, `${this.bab.length} TRIP  ·  ${jumlahKota(m)} KOTA`, cx, y + 52 * u, 10.5 * u, 600, { rapat: 3 * u, alpha: a(2) * 0.8, rata: 'center' });
    ctx.shadowBlur = 0;
  }

  // angka berlebar tetap supaya tidak bergoyang saat berhitung
  _angka(ctx, isi, x, y, ukuran, alpha, rata = 'left') {
    if (alpha <= 0.003) return 0;
    ctx.font = `700 ${ukuran}px ${FONT}`;
    const dw = ctx.measureText('0').width * 1.02;
    const lebar = [...isi].map((c) => (c >= '0' && c <= '9' ? dw : ctx.measureText(c).width));
    const W = lebar.reduce((a, b) => a + b, 0);
    let cx = rata === 'center' ? x - W / 2 : x;
    ctx.globalAlpha = alpha; ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    [...isi].forEach((c, i) => { ctx.fillText(c, cx + lebar[i] / 2, y); cx += lebar[i]; });
    ctx.globalAlpha = 1; ctx.textAlign = 'left';
    return W;
  }

  _penutup(ctx, u, tau) {
    const m = this.model, vw = this.vw, vh = this.vh, cx = vw / 2;
    const y0 = parts(m.t0, m.tz).y, y1 = parts(m.t1, m.tz).y;
    const muncul = (a, b = 0.7) => smoothstep(a, a + b, tau);
    const naik = (a) => (1 - easeInOutCubic(muncul(a))) * 14 * u;
    ctx.shadowColor = 'rgba(0,0,0,.75)'; ctx.shadowBlur = 14 * this.dpr;
    const atas = this._atas();
    this._teks(ctx, `SEPANJANG ${y0 === y1 ? y0 : y0 + ' – ' + y1}`, cx, atas + naik(0.7), 12 * u, 600, { rapat: 4 * u, alpha: muncul(0.7) * 0.85, rata: 'center' });
    const nilai = m.totalKm * (1 - Math.pow(1 - clamp((tau - 0.8) / 2.4, 0, 1), 3));
    const ukuran = vh < vw ? 66 * u : 82 * u;
    this._angka(ctx, group(nilai), cx, atas + 78 * u + naik(0.85), ukuran, muncul(0.85), 'center');
    this._teks(ctx, 'KILOMETER', cx, atas + 102 * u + naik(1), 13 * u, 600, { rapat: 7 * u, alpha: muncul(1) * 0.9, rata: 'center' });

    const terbang = m.trips.filter((t) => /FLY|FLIGHT/i.test(t.m)).length;
    const angka = [[this.bab.length, 'TRIP'], [terbang, 'PENERBANGAN'], [jumlahKota(m), 'KOTA']];
    const dasar = vh * 0.785, sela = Math.min(vw / 3.2, 118 * u);
    angka.forEach(([n, ket], i) => {
      const a = 1.9 + i * 0.22, x = cx + (i - 1) * sela;
      this._angka(ctx, group(n * clamp((tau - a) / 1.1, 0, 1)), x, dasar + naik(a), 32 * u, muncul(a), 'center');
      this._teks(ctx, ket, x, dasar + 17 * u + naik(a), 9.5 * u, 600, { rapat: 2.6 * u, alpha: muncul(a) * 0.7, rata: 'center' });
    });
    const kalimat = terbang ? `TERJAUH: ${group(Math.max(...this.bab.map((c) => c.puncak.d), 0))} KM DARI RUMAH` : 'SEMUANYA LEWAT DARAT DAN LAUT';
    this._teks(ctx, kalimat, cx, dasar + 40 * u, 10 * u, 600, { rapat: 2.4 * u, alpha: muncul(3) * 0.75, rata: 'center', maks: vw - 32 });
    ctx.shadowBlur = 0;
  }

  _judul(ctx, u) {
    const judul = judulTuring(this.model);
    const a = smoothstep(0, 0.5, this.s + 0.25) * (1 - smoothstep(this.I * 0.5, this.I * 0.72, this.s));
    if (!judul || a <= 0) return;
    ctx.shadowColor = 'rgba(0,0,0,.7)'; ctx.shadowBlur = 12 * this.dpr;
    this._teks(ctx, judul.toUpperCase(), this.vw / 2, Math.max(this.vh * 0.155, this.forced ? 0 : Math.min(110, this.vh * 0.2)), 19 * u, 700, { rapat: 3 * u, alpha: a, rata: 'center', maks: this.vw - 36 });
    ctx.shadowBlur = 0;
  }

  _kredit(ctx, u) {
    const b = this.app.basemap;
    const peta = b === 'none' ? '' : b === 'dark' ? '© OpenStreetMap, CARTO' : this.bumi.sat?.src === SOURCES.esri ? '© Esri, Maxar' : 'Sentinel-2 © EOX (CC BY-NC-SA)';
    const data = [peta, b === 'sat' && !this.bumi.lampuGagal ? 'NASA Black Marble' : '', 'Terrain Tiles (AWS)'].filter(Boolean).join(' · ');
    const y = this.forced ? this.vh - 22 * u : Math.min(this.vh - 22 * u, this.vh * 0.885);
    this._teks(ctx, namaWm(), this.vw / 2, y, 10.5 * u, 600, { alpha: 0.72, rata: 'center', rapat: 1 * u });
    this._teks(ctx, data, this.vw / 2, y + 11 * u, 7.5 * u, 500, { alpha: 0.4, rata: 'center', maks: this.vw - 20 });
  }
}
