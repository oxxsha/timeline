// Ketuk teks di video -> muncul garis putus-putus. Geser untuk pindah, tarik sudut / cubit untuk ukuran.
// Teks tidak bisa dihapus: skala dibatasi dan bloknya selalu ditahan di dalam bingkai.
import { tata, BATAS, simpanTata, resetTata, WM_BAWAAN } from './tata.js';

const NAMA = { km: 'Jarak (km)', tahun: 'Tahun', info: 'Km + tahun', wm: 'Watermark' };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function initEditor(app, { setPlaying, bolehEdit, onTeks }) {
  const box = document.createElement('div');
  box.id = 'selbox'; box.className = 'hidden';
  box.innerHTML = '<i data-h></i><i data-h></i><i data-h></i><i data-h></i>';
  const garis = document.createElement('div');
  garis.id = 'guide'; garis.className = 'hidden';
  const bar = document.createElement('div');
  bar.id = 'edbar'; bar.className = 'glass hidden';
  bar.innerHTML = `<div class="ed-title"><b></b><span>Geser untuk pindah · tarik sudut atau cubit untuk ukuran</span></div>
    <input class="ed-teks" maxlength="28" placeholder="${WM_BAWAAN}" aria-label="Teks watermark">
    <div class="ed-row">
      <button data-a="kecil" aria-label="Perkecil">A−</button>
      <button data-a="besar" aria-label="Perbesar">A+</button>
      <button data-a="baris" aria-pressed="false">1 baris</button>
      <button data-a="reset">Reset</button>
      <button data-a="selesai" class="ok">Selesai</button>
    </div>`;
  document.body.append(garis, box, bar);

  let pilih = null, tadinyaMain = false, gestur = null;
  const jari = new Map();
  const cine = () => app.modes.c;
  const kanvas = () => app.el.cine;

  // posisi pointer -> koordinat logis kanvas
  const titik = (e) => {
    const r = kanvas().getBoundingClientRect(), k = cine().vw / r.width;
    return { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k };
  };
  const kena = (p) => {
    const dalam = (b, t) => p.x >= b.x - t && p.x <= b.x + b.w + t && p.y >= b.y - t && p.y <= b.y + b.h + t;
    const jarak = (b) => (dalam(b, 0) ? 0 : 1e4) + Math.abs(p.y - (b.y + b.h / 2));
    return Object.entries(cine().boxes).filter(([, b]) => dalam(b, 10)).sort((a, b) => jarak(a[1]) - jarak(b[1]))[0]?.[0];
  };

  function buka(k) {
    if (!pilih) { tadinyaMain = app.playing; setPlaying(false); }
    pilih = k;
    cine().editing = true;
    cine().render();
    document.body.classList.add('editing');
    for (const e of [box, bar]) e.classList.remove('hidden');
    segar();
  }
  function tutup(lanjut = true) {
    if (!pilih) return;
    pilih = null; gestur = null; jari.clear();
    cine().editing = false;
    document.body.classList.remove('editing');
    for (const e of [box, bar, garis]) e.classList.add('hidden');
    simpanTata();
    if (lanjut && tadinyaMain) setPlaying(true);
  }
  function segar() {
    bar.querySelector('b').textContent = NAMA[pilih];
    const satu = pilih === 'wm' ? tata.wm1 : tata.info1;
    const input = bar.querySelector('.ed-teks');
    input.classList.toggle('hidden', pilih !== 'wm');
    if (document.activeElement !== input) input.value = tata.wmTeks;
    const b = bar.querySelector('[data-a="baris"]');
    b.classList.toggle('on', satu);
    b.setAttribute('aria-pressed', satu);
    sync();
  }

  // dipanggil tiap frame: tempelkan garis putus-putus ke blok yang dipilih
  function sync() {
    if (!pilih) return;
    const b = cine().boxes[pilih];
    if (!b) return;
    const r = kanvas().getBoundingClientRect(), k = r.width / cine().vw;
    Object.assign(box.style, { left: r.left + b.x * k - 8 + 'px', top: r.top + b.y * k - 3 + 'px', width: b.w * k + 16 + 'px', height: b.h * k + 6 + 'px' });
    // bilah alat menjauh dari teks yang sedang diatur
    bar.classList.toggle('atas', document.activeElement?.classList.contains('ed-teks') || (b.y + b.h / 2) > cine().vh * 0.5);
  }

  // ubah ukuran dengan titik tengah tetap
  function skala(k, s, asal) {
    const c = cine(), b = asal || c.boxes[k];
    const baru = clamp(s, ...BATAS[k]), rasio = baru / b.s;
    Object.assign(tata[k], { s: baru, x: (b.x + b.w / 2) / c.vw, y: (b.y + b.h / 2 - (b.h * rasio) / 2) / c.vh });
    c.render();
    sync();
  }
  const salin = () => ({ ...cine().boxes[pilih], s: tata[pilih].s });

  function mulaiGestur() {
    const p = [...jari.values()];
    if (!pilih || !p.length) { gestur = null; return; }
    const asal = salin();
    if (p.length >= 2) gestur = { jenis: 'cubit', asal, d0: Math.max(10, Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y)) };
    else if (p[0].sudut) gestur = { jenis: 'sudut', asal, d0: Math.max(10, Math.hypot(p[0].x - (asal.x + asal.w / 2), p[0].y - (asal.y + asal.h / 2))) };
    else gestur = { jenis: 'geser', asal, x0: p[0].x, y0: p[0].y, jalan: false };
  }

  function turun(e) {
    const dariKotak = e.currentTarget === box;
    if (!bolehEdit()) return;
    const p = titik(e);
    if (!dariKotak && jari.size === 0) {
      const k = kena(p);
      if (!k) { if (pilih) tutup(); return; }
      buka(k);
    }
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    jari.set(e.pointerId, { ...p, sudut: e.target.hasAttribute?.('data-h') });
    mulaiGestur();
  }
  function gerak(e) {
    const q = jari.get(e.pointerId);
    if (!q || !gestur) return;
    Object.assign(q, titik(e));
    const c = cine(), a = gestur.asal, p = [...jari.values()];
    if (gestur.jenis === 'cubit' && p.length >= 2) skala(pilih, (a.s * Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y)) / gestur.d0, a);
    else if (gestur.jenis === 'sudut') skala(pilih, (a.s * Math.hypot(q.x - (a.x + a.w / 2), q.y - (a.y + a.h / 2))) / gestur.d0, a);
    else if (gestur.jenis === 'geser') {
      const dx = q.x - gestur.x0, dy = q.y - gestur.y0;
      if (!gestur.jalan && Math.hypot(dx, dy) < 4) return; // ketukan biasa tidak menggeser
      gestur.jalan = true;
      let cx = a.x + a.w / 2 + dx;
      const tengah = Math.abs(cx - c.vw / 2) < 8; // menempel ke garis tengah
      if (tengah) cx = c.vw / 2;
      Object.assign(tata[pilih], { x: cx / c.vw, y: clamp(a.y + dy, 6, c.vh - a.h - 6) / c.vh });
      const r = kanvas().getBoundingClientRect();
      garis.classList.toggle('hidden', !tengah);
      Object.assign(garis.style, { left: r.left + r.width / 2 + 'px', top: r.top + 'px', height: r.height + 'px' });
      c.render();
      sync();
    }
  }
  function lepas(e) {
    if (!jari.delete(e.pointerId)) return;
    garis.classList.add('hidden');
    if (pilih) {
      // simpan posisi yang sudah ditahan di dalam bingkai
      const c = cine(), b = c.boxes[pilih];
      if (gestur && (gestur.jenis !== 'geser' || gestur.jalan)) Object.assign(tata[pilih], { x: (b.x + b.w / 2) / c.vw, y: b.y / c.vh });
      simpanTata();
    }
    mulaiGestur();
  }
  for (const t of [kanvas(), box]) t.addEventListener('pointerdown', turun);
  for (const t of [kanvas(), box]) {
    t.addEventListener('pointermove', gerak);
    t.addEventListener('pointerup', lepas);
    t.addEventListener('pointercancel', lepas);
  }
  // cubit dengan jari kedua di luar kotak
  addEventListener('pointerdown', (e) => {
    if (!pilih || jari.size !== 1 || jari.has(e.pointerId) || bar.contains(e.target)) return;
    jari.set(e.pointerId, { ...titik(e), sudut: false });
    e.target.setPointerCapture?.(e.pointerId);
    mulaiGestur();
  });

  const input = bar.querySelector('.ed-teks');
  input.addEventListener('focus', sync);
  input.addEventListener('input', () => {
    tata.wmTeks = input.value;
    simpanTata();
    onTeks?.(input.value);
    cine().render();
    sync();
  });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });

  bar.addEventListener('click', (e) => {
    const a = e.target.closest('button')?.dataset.a;
    if (!a || !pilih) return;
    if (a === 'kecil') skala(pilih, tata[pilih].s / 1.15);
    else if (a === 'besar') skala(pilih, tata[pilih].s * 1.15);
    else if (a === 'baris') {
      if (pilih === 'wm') tata.wm1 = !tata.wm1;
      else {
        tata.info1 = !tata.info1;
        if (tata.info1) Object.assign(tata.info, { x: tata.km.x, y: tata.km.y });
        pilih = tata.info1 ? 'info' : 'km';
      }
      cine().render();
      segar();
    } else if (a === 'reset') {
      resetTata();
      if (pilih === 'info') pilih = 'km';
      cine().render();
      segar();
      return;
    } else return tutup();
    simpanTata();
  });

  return { sync, tutup, get aktif() { return !!pilih; } };
}
