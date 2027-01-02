// Mesin peta tile mini (tanpa library): sumber tile, cache, penggambaran canvas 2D, dan unduh gambar untuk tekstur 3D.
import { clamp } from './util.js';

// API key CARTO Basemaps (gratis, dari carto.com/basemaps/apikey). Sejak 25 Sep 2026 tile raster tanpa key tidak ditampilkan.
// Key ini terlihat di kode browser, jadi batasi di dashboard.basemaps.carto.com agar hanya jalan di domain Vercel-mu.
const CARTO_KEY = 'cb1_5yha_1_baf3a8fed66b781020914c49';

export const SOURCES = {
  // Sentinel-2 cloudless 2024 (dipakai di video referensi) - lisensi CC BY-NC-SA 4.0, non-komersial
  eox: {
    url: 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg',
    maxZoom: 14,
    attribution: 'Sentinel-2 cloudless – https://s2maps.eu by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2024) · CC BY-NC-SA 4.0',
    credit: 'Sentinel-2 © EOX',
  },
  esri: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    maxZoom: 17,
    attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
    credit: '© Esri',
  },
  cartoDark: {
    url: `https://{s}.basemaps.cartocdn.com/rastertiles/dark_nolabels/{z}/{x}/{y}{r}.png?key=${CARTO_KEY}`,
    subs: 'abcd', retina: true, maxZoom: 19,
    attribution: '© OpenStreetMap contributors © CARTO',
    credit: '© OpenStreetMap © CARTO',
  },
  cartoLabels: {
    url: `https://{s}.basemaps.cartocdn.com/rastertiles/dark_only_labels/{z}/{x}/{y}{r}.png?key=${CARTO_KEY}`,
    subs: 'abcd', retina: true, maxZoom: 19,
    attribution: 'Label © OpenStreetMap contributors © CARTO',
    credit: '© OpenStreetMap © CARTO',
  },
};

export class TileLayer {
  // HP: cache lebih kecil supaya Safari tidak kehabisan memori
  constructor(src, { cors = false, maxCache = globalThis.matchMedia?.('(pointer: coarse)').matches ? 500 : 900, concurrency = 12 } = {}) {
    this.src = src;
    this.cors = cors;
    this.maxCache = maxCache;
    this.maxActive = concurrency;
    this.cache = new Map();
    this.queue = [];
    this.active = 0;
    this.ok = 0;
    this.err = 0;
    this.onFail = null;
    this._failed = false;
    this.wanted = [];
  }

  url(z, x, y) {
    const s = this.src;
    const sub = s.subs ? s.subs[(x + y) % s.subs.length] : '';
    const r = s.retina && (globalThis.devicePixelRatio || 1) >= 1.5 ? '@2x' : '';
    return s.url.replace('{s}', sub).replace('{z}', z).replace('{x}', x).replace('{y}', y).replace('{r}', r);
  }

  _entry(z, x, y) {
    const key = z + '/' + x + '/' + y;
    let e = this.cache.get(key);
    if (e) { this.cache.delete(key); this.cache.set(key, e); } // LRU: yang baru dipakai ke belakang
    if (!e) {
      e = { z, x, y, key, state: 'idle', img: null, t: 0, errAt: 0, prio: 0 };
      this.cache.set(key, e);
      if (this.cache.size > this.maxCache) this._evict();
    }
    return e;
  }

  _evict() {
    let n = this.cache.size - Math.floor(this.maxCache * 0.8);
    for (const [k, e] of this.cache) {
      if (n <= 0) break;
      if (e.state === 'ok' || e.state === 'err') { this.cache.delete(k); n--; }
    }
  }

  beginFrame() { this.wanted.length = 0; }

  endFrame() {
    // entri yang masih antre tapi tidak lagi dibutuhkan kembali ke 'idle'
    for (const e of this.queue) if (e.state === 'queued') e.state = 'idle';
    this.wanted.sort((a, b) => a.prio - b.prio);
    this.queue = [];
    for (const e of this.wanted) {
      if (e.state === 'idle') { e.state = 'queued'; this.queue.push(e); }
    }
    this._pump();
  }

  _pump() {
    while (this.active < this.maxActive && this.queue.length) {
      const e = this.queue.shift();
      if (e.state !== 'queued') continue;
      e.state = 'loading';
      this.active++;
      const img = new Image();
      if (this.cors) img.crossOrigin = 'anonymous';
      img.decoding = 'async';
      img.onload = () => { e.state = 'ok'; e.t = performance.now(); e.img = img; this.ok++; this.active--; this._pump(); };
      img.onerror = () => {
        e.state = 'err'; e.errAt = performance.now(); e.coba = (e.coba || 0) + 1; this.err++; this.active--;
        if (!this._failed && this.err >= 10 && this.ok === 0) { this._failed = true; if (this.onFail) this.onFail(this); }
        this._pump();
      };
      img.src = this.url(e.z, e.x, e.y);
    }
  }

  _range(cam, vw, vh, boost) {
    const tz = clamp(Math.round(cam.zoom + boost), 0, this.src.maxZoom);
    const n = 2 ** tz;
    const ts = 256 * 2 ** (cam.zoom - tz);
    const cx = cam.mx * n, cy = cam.my * n;
    return {
      tz, n, ts, cx, cy,
      tx0: Math.floor(cx - vw / 2 / ts), tx1: Math.floor(cx + vw / 2 / ts),
      ty0: Math.max(0, Math.floor(cy - vh / 2 / ts)), ty1: Math.min(n - 1, Math.floor(cy + vh / 2 / ts)),
    };
  }

  _need(e, prio) {
    if (e.state === 'err' && performance.now() - e.errAt > (e.coba < 3 ? 1000 : 20000)) e.state = 'idle';
    if (e.state === 'idle' || e.state === 'queued') { e.prio = prio; this.wanted.push(e); }
  }

  // minta tile untuk sebuah pandangan tanpa menggambar (muat di muka)
  want(cam, vw, vh, boost = 0, prioAdd = 0) {
    const r = this._range(cam, vw, vh, boost);
    for (let ty = r.ty0; ty <= r.ty1; ty++) {
      for (let tx = r.tx0; tx <= r.tx1; tx++) {
        const e = this._entry(r.tz, ((tx % r.n) + r.n) % r.n, ty);
        if (e.state === 'idle') this._need(e, prioAdd + Math.hypot(tx + 0.5 - r.cx, ty + 0.5 - r.cy));
      }
    }
  }

  // gambar tile ke canvas 2D untuk kamera {mx,my,zoom}. alpha = 0..1
  // boost = level zoom tambahan untuk layar padat piksel (HD). Mengembalikan jumlah tile yang belum siap.
  draw(ctx, cam, vw, vh, alpha = 1, { boost = 0, fade: pudar = true } = {}) {
    const { tz, n, ts, cx, cy, tx0, tx1, ty0, ty1 } = this._range(cam, vw, vh, boost);
    const now = performance.now();
    let missing = 0;
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const wx = ((tx % n) + n) % n;
        const e = this._entry(tz, wx, ty);
        const sx = (tx - cx) * ts + vw / 2, sy = (ty - cy) * ts + vh / 2;
        this._need(e, Math.hypot(tx + 0.5 - cx, ty + 0.5 - cy));
        if (e.state === 'ok') {
          const fade = pudar ? clamp((now - e.t) / 280, 0, 1) : 1;
          if (fade < 1) this._drawParent(ctx, tz, wx, ty, sx, sy, ts, alpha * (1 - fade));
          ctx.globalAlpha = alpha * fade;
          ctx.drawImage(e.img, sx, sy, ts + 0.6, ts + 0.6);
        } else {
          if (e.state !== 'err') missing++;
          this._drawParent(ctx, tz, wx, ty, sx, sy, ts, alpha);
        }
      }
    }
    ctx.globalAlpha = 1;
    return missing;
  }

  // pakai tile level di atasnya (lebih buram) sebagai pengganti sementara
  _drawParent(ctx, tz, x, y, sx, sy, ts, alpha) {
    for (let up = 1; up <= 7 && tz - up >= 0; up++) {
      const pz = tz - up, f = 2 ** up;
      const px = Math.floor(x / f), py = Math.floor(y / f);
      const e = this.cache.get(pz + '/' + px + '/' + py);
      if (e && e.state === 'ok') {
        const sw = e.img.width / f, sh = e.img.height / f;
        ctx.globalAlpha = alpha;
        ctx.drawImage(e.img, (x - px * f) * sw, (y - py * f) * sh, sw, sh, sx, sy, ts + 0.6, ts + 0.6);
        return;
      }
    }
  }

  // unduh satu tile sebagai gambar (untuk tekstur 3D). Resolve null jika gagal.
  fetchImage(z, x, y) {
    return new Promise((resolve) => {
      const img = new Image();
      if (this.cors) img.crossOrigin = 'anonymous';
      img.onload = () => { this.ok++; resolve(img); };
      img.onerror = () => { this.err++; resolve(null); };
      img.src = this.url(z, x, y);
    });
  }
}

// Tekstur tanah untuk mode 3D: menjahit tile ke satu canvas, dengan grid + vinyet tepi.
export class GroundCanvas {
  constructor(bounds, { maxPx = 4096, layers = [], kmWidth = 40, fade = [0.1, 0.1] } = {}) {
    const [x0, y0, x1, y1] = bounds;
    this.kmWidth = kmWidth;
    this.fade = fade;
    this.x0 = x0; this.y0 = y0; this.x1 = x1; this.y1 = y1;
    let z = 15;
    while (z > 4 && Math.max((x1 - x0), (y1 - y0)) * 256 * 2 ** z > maxPx) z--;
    this.z = z;
    this.w = Math.max(64, Math.ceil((x1 - x0) * 256 * 2 ** z));
    this.h = Math.max(64, Math.ceil((y1 - y0) * 256 * 2 ** z));
    this.tiles = document.createElement('canvas');
    this.tiles.width = this.w; this.tiles.height = this.h;
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.w; this.canvas.height = this.h;
    this.layers = layers;      // [{layer: TileLayer, alpha}]
    this.dirty = true;
    this.lastCompose = 0;
    this.loaded = 0;
    this.total = 0;
    this.failed = 0;
    this.done = false;
    this._mask = this._makeMask();
    this._base();
    this.compose();
  }

  _base() {
    const c = this.tiles.getContext('2d');
    const g = c.createRadialGradient(this.w / 2, this.h / 2, 0, this.w / 2, this.h / 2, Math.max(this.w, this.h) * 0.7);
    g.addColorStop(0, '#0d1830'); g.addColorStop(1, '#04060d');
    c.fillStyle = g; c.fillRect(0, 0, this.w, this.h);
  }

  // topeng alfa persegi: penuh di dalam, memudar halus hanya di margin luar (fx, fy = lebar margin, 0..0.5)
  _makeMask() {
    const [fx, fy] = this.fade;
    const m = document.createElement('canvas');
    m.width = 512; m.height = 512;
    const c = m.getContext('2d');
    c.fillStyle = '#fff'; c.fillRect(0, 0, 512, 512);
    c.globalCompositeOperation = 'destination-in';
    const ramp = (horizontal, f) => {
      const g = horizontal ? c.createLinearGradient(0, 0, 512, 0) : c.createLinearGradient(0, 0, 0, 512);
      const k = Math.min(0.49, Math.max(0.01, f));
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(k * 0.5, 'rgba(255,255,255,0.35)');
      g.addColorStop(k, 'rgba(255,255,255,1)');
      g.addColorStop(1 - k, 'rgba(255,255,255,1)');
      g.addColorStop(1 - k * 0.5, 'rgba(255,255,255,0.35)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g; c.fillRect(0, 0, 512, 512);
    };
    ramp(true, fx); ramp(false, fy);
    return m;
  }

  // coba beberapa rantai sumber tile berurutan; berhenti di yang berhasil (base gagal < 50%)
  async loadChain(chain) {
    for (let i = 0; i < chain.length; i++) {
      this._base();
      this.dirty = true;
      await this.start(chain[i]);
      if (this.baseFailed / Math.max(1, this.baseTotal) < 0.5) return true;
    }
    return false;
  }

  async start(layers = this.layers) {
    this.loaded = 0; this.failed = 0; this.baseFailed = 0; this.baseTotal = 0; this.done = false;
    const z = this.z, n = 2 ** z;
    const tx0 = Math.floor(this.x0 * n), tx1 = Math.floor(this.x1 * n);
    const ty0 = Math.floor(this.y0 * n), ty1 = Math.floor(this.y1 * n);
    const jobs = [];
    for (const L of layers) {
      for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
        jobs.push({ L, tx, ty, d: Math.hypot(tx + 0.5 - ((this.x0 + this.x1) / 2) * n, ty + 0.5 - ((this.y0 + this.y1) / 2) * n) });
      }
    }
    jobs.sort((a, b) => a.d - b.d);
    this.total = jobs.length;
    this.baseTotal = jobs.filter((j) => j.L.base).length;
    const c = this.tiles.getContext('2d');
    let next = 0;
    const worker = async () => {
      while (next < jobs.length) {
        const j = jobs[next++];
        const img = await j.L.layer.fetchImage(z, j.tx, j.ty);
        if (img) {
          const dx = Math.round((j.tx / n - this.x0) * 256 * n), dy = Math.round((j.ty / n - this.y0) * 256 * n);
          c.globalAlpha = j.L.alpha == null ? 1 : j.L.alpha;
          c.drawImage(img, dx, dy, 256, 256);
          c.globalAlpha = 1;
          this.dirty = true;
        } else { this.failed++; if (j.L.base) this.baseFailed++; }
        this.loaded++;
      }
    };
    await Promise.all(Array.from({ length: 8 }, worker));
    this.done = true;
    this.dirty = true;
  }

  compose() {
    const c = this.canvas.getContext('2d');
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, this.w, this.h);
    c.drawImage(this.tiles, 0, 0);
    // grid halus tiap ~2 km
    const kmPx = this.w / (this.kmWidth || 40);
    const step = kmPx * 2;
    c.strokeStyle = 'rgba(120,200,255,0.07)';
    c.lineWidth = Math.max(1, this.w / 2400);
    c.beginPath();
    for (let x = step; x < this.w; x += step) { c.moveTo(x, 0); c.lineTo(x, this.h); }
    for (let y = step; y < this.h; y += step) { c.moveTo(0, y); c.lineTo(this.w, y); }
    c.stroke();
    // vinyet tepi: transparan ke luar
    c.globalCompositeOperation = 'destination-in';
    c.drawImage(this._mask, 0, 0, this.w, this.h);
    c.globalCompositeOperation = 'source-over';
    this.dirty = false;
    this.lastCompose = performance.now();
  }

  // dipanggil tiap frame; true bila canvas berubah (tekstur perlu di-upload)
  tick() {
    if (this.dirty && performance.now() - this.lastCompose > 300) { this.compose(); return true; }
    return false;
  }
}
