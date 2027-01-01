import { style, paint } from './colors.js';
import { drawVehicle, drawOverlays, opts } from './extras.js';
import { drawCities } from './cities.js';
import { palet, gradasi } from './palet.js';
import { gores, komet, Jejak } from './garis.js';
import { gambarSensor } from './sensor.js';
// MODE 1 — Replay 2D: peta satelit, jejak neon tergambar satu per satu, angka km kumulatif
// (meniru rekaman layar referensi). Digambar dengan canvas 2D, tanpa library.
import { clamp, lerp, damp, easeInOut, rgbCss, mixRgb, group, fmtKm, fmtMonthYear } from './util.js';

const invEase = (pe) => (pe < 0.5 ? Math.sqrt(pe / 2) : 1 - Math.sqrt((1 - pe) / 2));
const WHITE_MINT = [0.86, 1, 0.95];

export class Mode1 {
  constructor(app) {
    this.app = app;
    this.id = 1;
    this.canvas = app.el.map2d;
    this.ctx = this.canvas.getContext('2d');
    this.cam = { mx: 0.5, my: 0.5, zoom: 4 };
    this.fc = null;
    this.manual = false;
    this.snap = true;
    this.s = 0;
    this.vw = 0; this.vh = 0; this.dpr = 1;
    this._hud = { title: '0 km', sub: '' };
    this.pointers = new Map();
    this._bindInput();
  }

  setModel(model) {
    this.model = model;
    const lead = 0.9, gap = 0.14;
    let s = lead;
    this.sched = model.trips.map((t) => {
      const dur = clamp(0.4 + t.km * 0.017, 0.5, 1.15);
      const o = { s0: s, dur, s1: s + dur };
      s += dur + gap;
      return o;
    });
    this.duration = s - gap + 2.4;
    this.s = 0;
    this.snap = true;
    this.manual = false;
    this.fc = null;
    for (const t of model.trips) { t.css = rgbCss(t.rgb, 0.92); t.cssHalo = rgbCss(t.rgb, 0.14); }
  }

  // ---------- pemetaan waktu jadwal (s) <-> waktu nyata (T) ----------
  activeIdx(s) {
    const sc = this.sched;
    let lo = 0, hi = sc.length - 1, r = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (sc[m].s0 <= s) { r = m; lo = m + 1; } else hi = m - 1; }
    return r;
  }
  getT() {
    const m = this.model, sc = this.sched, tr = m.trips;
    if (!tr.length) return m.t0;
    const i = this.activeIdx(this.s);
    if (i < 0) return tr[0].a;
    const k = sc[i];
    if (this.s <= k.s1) return tr[i].a + easeInOut((this.s - k.s0) / k.dur) * (tr[i].b - tr[i].a);
    const nx = tr[i + 1];
    if (!nx) return tr[i].b;
    return lerp(tr[i].b, nx.a, (this.s - k.s1) / Math.max(1e-6, sc[i + 1].s0 - k.s1));
  }
  seekT(T) {
    const m = this.model, sc = this.sched, tr = m.trips;
    if (!tr.length) return;
    let lo = 0, hi = tr.length - 1, i = -1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (tr[mid].a <= T) { i = mid; lo = mid + 1; } else hi = mid - 1; }
    if (i < 0) this.s = 0;
    else if (T <= tr[i].b) this.s = sc[i].s0 + invEase((T - tr[i].a) / Math.max(1, tr[i].b - tr[i].a)) * sc[i].dur;
    else if (!tr[i + 1]) this.s = sc[i].s1 + 0.01;
    else this.s = sc[i].s1 + ((T - tr[i].b) / Math.max(1, tr[i + 1].a - tr[i].b)) * (sc[i + 1].s0 - sc[i].s1);
    this.snap = true;
  }
  seekS(s) { this.s = clamp(s, 0, this.duration); this.snap = true; }
  update(dt) { this.s = Math.min(this.duration, this.s + dt); return this.s >= this.duration; }
  hud() { return this._hud; }
  busy() { return this.missing > 0; }

  // ---------- ukuran ----------
  resize() {
    const c = this.canvas;
    const w = c.clientWidth, h = c.clientHeight;
    if (!w || !h) return;
    this.dpr = this.app.exportScale || Math.min(window.devicePixelRatio || 1, 2);
    this.vw = w; this.vh = h;
    c.width = Math.round(w * this.dpr);
    c.height = Math.round(h * this.dpr);
    this.snap = true;
  }
  enter() { this.canvas.classList.remove('hidden'); this.resize(); }
  leave() { this.canvas.classList.add('hidden'); }

  // ---------- kamera ----------
  _pad() {
    return { top: Math.min(210, this.vh * 0.27), bottom: Math.min(200, this.vh * 0.25), side: Math.min(40, this.vw * 0.06) };
  }
  _fit(b, follow) {
    const m = this.model, { top, bottom, side } = this._pad();
    const minSpan = m.kmToUnits(follow ? 1.2 : 3);
    const w = Math.max(b[2] - b[0], minSpan), h = Math.max(b[3] - b[1], minSpan);
    const aw = Math.max(60, this.vw - side * 2), ah = Math.max(60, this.vh - top - bottom);
    const zoom = clamp(Math.log2(Math.min(aw / (w * 256), ah / (h * 256))), 2, follow ? 16.5 : 17);
    return { cx: (b[0] + b[2]) / 2, cy: (b[1] + b[3]) / 2, zoom };
  }
  _applyFc() {
    const { top, bottom } = this._pad();
    const W = 256 * 2 ** this.fc.zoom;
    const yc = top + (this.vh - top - bottom) / 2;
    this.cam.mx = this.fc.cx;
    this.cam.my = this.fc.cy + (this.vh / 2 - yc) / W;
    this.cam.zoom = this.fc.zoom;
  }
  _updateCamera(idx, dt) {
    if (this.manual) return;
    const m = this.model;
    const follow = this.app.camMode === 'follow' && m.trips.length > 0;
    let b = m.bounds;
    if (m.trips.length) {
      const i = Math.max(0, idx);
      if (follow) { // kotak kecil yang berpusat di titik, bukan seluruh trip
        const k = this.sched[i], tr = m.trips[i];
        const h = tr.at(easeInOut(clamp((this.s - k.s0) / k.dur, 0, 1)));
        const r = m.kmToUnits(clamp(tr.km * 0.12, 1.5, 7));
        b = [h[0] - r, h[1] - r, h[0] + r, h[1] + r];
      }
      else {
        b = m.cumBounds[i];
        if (i > 0) { // tumbuh mulus dari batas trip sebelumnya ke batas sekarang selama trip digambar
          const k = this.sched[i], p = easeInOut(clamp((this.s - k.s0) / k.dur, 0, 1)), a = m.cumBounds[i - 1];
          b = [lerp(a[0], b[0], p), lerp(a[1], b[1], p), lerp(a[2], b[2], p), lerp(a[3], b[3], p)];
        }
      }
    }
    const target = this._fit(b, follow);
    if (!this.fc || this.snap) this.fc = target;
    else {
      this.fc.cx = damp(this.fc.cx, target.cx, 4, dt);
      this.fc.cy = damp(this.fc.cy, target.cy, 4, dt);
      this.fc.zoom = damp(this.fc.zoom, target.zoom, follow ? 1.8 : 3.2, dt);
      if (follow) { // titik tidak boleh keluar layar, secepat apa pun putarannya
        const max = Math.min(this.vw, this.vh) * 0.18 / (256 * 2 ** this.fc.zoom);
        this.fc.cx = clamp(this.fc.cx, target.cx - max, target.cx + max);
        this.fc.cy = clamp(this.fc.cy, target.cy - max, target.cy + max);
      }
    }
    this._applyFc();
  }
  recenter() {
    if (!this.manual) return;
    const { top, bottom } = this._pad();
    const W = 256 * 2 ** this.cam.zoom;
    const yc = top + (this.vh - top - bottom) / 2;
    this.fc = { cx: this.cam.mx, cy: this.cam.my - (this.vh / 2 - yc) / W, zoom: this.cam.zoom };
    this.manual = false;
    this.snap = false;
    this.app.onManualCam(false);
  }

  // ---------- input: geser, zoom, cubit ----------
  _bindInput() {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => {
      c.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this._pinch = null;
    });
    c.addEventListener('pointermove', (e) => {
      const p = this.pointers.get(e.pointerId);
      if (!p) return;
      const W = 256 * 2 ** this.cam.zoom;
      if (this.pointers.size === 1) {
        if (!this.manual) { this.manual = true; this.app.onManualCam(true); }
        this.cam.mx -= (e.clientX - p.x) / W;
        this.cam.my -= (e.clientY - p.y) / W;
      } else if (this.pointers.size === 2) {
        const other = [...this.pointers.entries()].find(([id]) => id !== e.pointerId)[1];
        const d0 = Math.hypot(p.x - other.x, p.y - other.y);
        const d1 = Math.hypot(e.clientX - other.x, e.clientY - other.y);
        if (d0 > 0 && d1 > 0) {
          if (!this.manual) { this.manual = true; this.app.onManualCam(true); }
          this._zoomAt((e.clientX + other.x) / 2, (e.clientY + other.y) / 2, Math.log2(d1 / d0));
        }
      }
      p.x = e.clientX; p.y = e.clientY;
    });
    const up = (e) => { this.pointers.delete(e.pointerId); };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (!this.manual) { this.manual = true; this.app.onManualCam(true); }
      this._zoomAt(e.clientX, e.clientY, -e.deltaY * 0.0018);
    }, { passive: false });
    c.addEventListener('dblclick', () => this.recenter());
  }
  _zoomAt(px, py, dz) {
    const r = this.canvas.getBoundingClientRect();
    const x = px - r.left, y = py - r.top;
    const W0 = 256 * 2 ** this.cam.zoom;
    const wx = this.cam.mx + (x - this.vw / 2) / W0, wy = this.cam.my + (y - this.vh / 2) / W0;
    this.cam.zoom = clamp(this.cam.zoom + dz, 2, 17.5);
    const W1 = 256 * 2 ** this.cam.zoom;
    this.cam.mx = wx - (x - this.vw / 2) / W1;
    this.cam.my = wy - (y - this.vh / 2) / W1;
  }

  // ---------- gambar ----------
  _trace(ctx, tr, upto, out = new Path2D()) {
    const xy = tr.xy, W = this.W, mx = this.cam.mx, my = this.cam.my, hw = this.vw / 2, hh = this.vh / 2;
    const jmax = upto == null ? tr.n - 1 : Math.min(tr.n - 1, Math.floor(upto));
    let lx = (xy[0] - mx) * W + hw, ly = (xy[1] - my) * W + hh;
    out.moveTo(lx, ly);
    for (let j = 1; j <= jmax; j++) {
      const x = (xy[j * 2] - mx) * W + hw, y = (xy[j * 2 + 1] - my) * W + hh;
      if (j < jmax && (x - lx) * (x - lx) + (y - ly) * (y - ly) < 2.5) continue;
      out.lineTo(x, y); lx = x; ly = y;
    }
    if (upto != null && jmax < tr.n - 1) {
      const f = upto - jmax;
      const x = (lerp(xy[jmax * 2], xy[jmax * 2 + 2], f) - mx) * W + hw;
      const y = (lerp(xy[jmax * 2 + 1], xy[jmax * 2 + 3], f) - my) * W + hh;
      out.lineTo(x, y);
    }
    return out;
  }
  _visible(b) {
    const W = this.W, mx = this.cam.mx, my = this.cam.my, hw = this.vw / 2, hh = this.vh / 2, pad = 20;
    return !((b[2] - mx) * W + hw < -pad || (b[0] - mx) * W + hw > this.vw + pad || (b[3] - my) * W + hh < -pad || (b[1] - my) * W + hh > this.vh + pad);
  }

  render(dt) {
    if (!this.vw) this.resize();
    if (!this.vw || !this.model) return;
    const ctx = this.ctx, dpr = this.dpr, vw = this.vw, vh = this.vh, m = this.model, s = this.s;
    if (style.mode === 'rgb') paint(m, s);
    const idx = this.activeIdx(s);
    this._updateCamera(idx, dt);
    this.snap = false;
    this.W = 256 * 2 ** this.cam.zoom;
    const W = this.W;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#05070d';
    ctx.fillRect(0, 0, vw, vh);

    // peta dasar + label
    const L = this.app.layers2d;
    const boost = clamp(Math.log2(dpr), 0, 1), d = L.detail ? clamp(this.cam.zoom - 10.5, 0, 1) : 0;
    this.missing = 0;
    if (L.base) { L.base.beginFrame(); this.missing += L.base.draw(ctx, this.cam, vw, vh, 1, { boost: d >= 1 ? 0 : boost }); L.base.endFrame(); }
    // citra Esri yang lebih tajam mengambil alih saat zoom dekat
    if (d > 0) { L.detail.beginFrame(); this.missing += L.detail.draw(ctx, this.cam, vw, vh, d, { boost }); L.detail.endFrame(); }
    if (this.app.satLike) { ctx.fillStyle = 'rgba(2,8,20,0.22)'; ctx.fillRect(0, 0, vw, vh); }

    // penanda rumah / kantor
    ctx.font = '600 11px -apple-system, Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (const p of [m.home, m.work]) {
      if (!p) continue;
      const x = (p.x - this.cam.mx) * W + vw / 2, y = (p.y - this.cam.my) * W + vh / 2;
      if (x < -30 || x > vw + 30 || y < -30 || y > vh + 30) continue;
      ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.beginPath(); ctx.arc(x, y, 2.6, 0, Math.PI * 2);
      ctx.fillStyle = p.kind === 'home' ? '#38bdf8' : '#fbbf24'; ctx.fill();
    }

    // jejak
    const pendar = { mati: 0, lembut: 1, sedang: 1.8 }[opts.pendar] ?? 1;
    const gaya = opts.garis, ekor = gaya === 'komet', pl = palet(style);
    const grad = pl && gradasi(ctx, pl, vw, vh, s);
    const gr = (p, warna, lebar, alpha, inti = lebar) => gores(ctx, p, { warna, lebar, inti, alpha, gaya });
    const tepi = (p, lebar, alpha) => { if (pl?.tepi) gr(p, pl.tepi, lebar + 2, alpha, lebar); };
    const sensor = () => { if (opts.blur === 'nyala') gambarSensor(ctx, m.zona, this.cam.mx, this.cam.my, W, vw, vh); };
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const trips = m.trips, sc = this.sched;
    const last = idx; // trip dengan s0 <= s
    let activeP = -1;
    const recent = [];
    for (let i = 0; i <= last; i++) {
      const tr = trips[i], k = sc[i];
      const done = s >= k.s1;
      if (!done) { activeP = clamp((s - k.s0) / k.dur, 0, 1); continue; }
      if (s - k.s1 < 2) { recent.push(i); continue; }
      if (!this._visible(tr.bounds)) continue;
      const path = this._trace(ctx, tr, null), warna = grad || tr.css;
      if (ekor) { gr(path, warna, 1.6, 0.3); continue; }
      tepi(path, 2.4, 0.3);
      gr(path, warna, 2.4, 0.55); // trip lama diredupkan
      gr(path, warna, 6, 0.07 * pendar, 2.4); // pendar
    }
    // trip yang baru selesai: warna putih-mint memudar jadi warna aslinya
    for (const i of recent) {
      const tr = trips[i], w = 1 - clamp((s - sc[i].s1) / 2, 0, 1);
      const warna = grad || rgbCss(mixRgb(tr.rgb, WHITE_MINT, w * w * 0.45));
      const path = this._trace(ctx, tr, null);
      tepi(path, 2.4, 0.4);
      gr(path, warna, ekor ? 1.6 : 2.4 + 0.8 * w, ekor ? 0.3 + 0.4 * w : 0.55 + 0.4 * w);
    }
    ctx.globalAlpha = 1;
    if (activeP < 0) sensor();

    drawCities(ctx, m, this.getT(), this.cam, W, vw, vh);

    // trip yang sedang berjalan + kepala
    let total = idx >= 0 ? trips[idx].cumBefore + (activeP < 0 ? trips[idx].km : trips[idx].km * easeInOut(activeP)) : 0;
    let headX = 0.5, headY = 0.5, tripKm = 0;
    if (idx >= 0) {
      const tr = trips[idx];
      const pe = activeP < 0 ? 1 : easeInOut(activeP);
      const pos = tr.at(pe);
      headX = pos[0]; headY = pos[1];
      tripKm = tr.km * pe;
      if (activeP >= 0) {
        const upto = tr.indexAt(pe), warna = grad || tr.css;
        if (ekor) {
          const jejak = this._trace(ctx, tr, upto, new Jejak()), panjang = Math.min(vw, vh) * 0.5;
          gr(jejak.ekor(), warna, 1.6, 0.3);
          if (pendar) komet(ctx, jejak, warna, 20, panjang, 0.18 * pendar);
          komet(ctx, jejak, warna, 10, panjang);
          komet(ctx, jejak, '#fff', 3.4, panjang * 0.3, 0.8);
        } else {
          const path = this._trace(ctx, tr, upto);
          gr(path, warna, 10, 0.11 * pendar, 4.5);
          tepi(path, 4.5, 0.75);
          gr(path, warna, 4.5, 1);
          gr(path, '#fff', 1.2, 0.5, 4.5);
        }
        ctx.globalAlpha = 1;
        sensor();

        const hx = (headX - this.cam.mx) * W + vw / 2, hy = (headY - this.cam.my) * W + vh / 2;
        const back = tr.at(Math.max(0, pe - 0.01)), front = tr.at(Math.min(1, pe + 0.01));
        drawVehicle(ctx, hx, hy, Math.atan2(front[1] - back[1], front[0] - back[0]));
        if (tripKm >= 0.1) this._pill(ctx, hx, hy, '+' + fmtKm(tripKm) + ' km');
      }
    }

    drawOverlays(this, ctx, m, headX, headY, vw, vh);

    // teks HUD
    const T = this.getT();
    const place = idx < 0 ? 'Siap berangkat' : m.nameAt(headX, headY) || `Perjalanan ${idx + 1}`;
    this._hud = { title: group(total) + ' km', sub: `${place} · ${fmtMonthYear(T, m.tz)}`, T, total };
  }

  _pill(ctx, hx, hy, text) {
    ctx.font = '600 13px -apple-system, Inter, system-ui, sans-serif';
    ctx.textAlign = 'left';
    const tw = ctx.measureText(text).width, w = tw + 20, h = 26;
    let x = hx + 16, y = hy + 12;
    if (x + w > this.vw - 8) x = hx - 16 - w;
    if (y + h > this.vh - 8) y = hy - 12 - h;
    ctx.beginPath();
    const r = 9;
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
    ctx.fillStyle = 'rgba(8,16,22,0.9)'; ctx.fill();
    ctx.strokeStyle = 'rgba(94,234,212,0.85)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + 10, y + h / 2 + 0.5);
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'center';
  }
}
