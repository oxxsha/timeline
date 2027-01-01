// Semua urusan "bikin video" di sisi tampilan: daftar resolusi, dialog pengaturan, layar render, dan hasil.
import { group } from './util.js';
import { studio } from './studio.js';
import { opts, setOpt } from './extras.js';
import { addDownload } from './usage.js';

// p = sisi terpendek video. Makin besar p, makin banyak piksel yang digambar dan di-encode -> makin lama.
export const RES = [
  { p: 240, nama: 'Hemat', bitrate: 1e6 },
  { p: 360, nama: 'Ringan', bitrate: 1.8e6 },
  { p: 480, nama: 'Standar', bitrate: 3e6 },
  { p: 720, nama: 'HD', bitrate: 6.5e6 },
  { p: 1080, nama: 'Full HD', bitrate: 13e6 },
  { p: 1440, nama: '2K', bitrate: 22e6 },
];

const simpan = (k, v) => { try { localStorage.setItem(k, v); } catch { /* penuh */ } };
const ingat = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };

export const resAktif = () => RES.find((r) => r.p === studio.resolusi) || RES[4];
studio.resolusi = +ingat('resolusi', '1080') || 1080;

const genap = (n) => Math.round(n / 2) * 2;
export function ukuranVideo(p = resAktif().p, rasio = studio.rasio) {
  if (rasio === '9:16') return { W: p, H: genap((p * 16) / 9) };
  if (rasio === '1:1') return { W: p, H: p };
  const a = innerWidth / innerHeight;
  return a > 1 ? { W: genap(p * a), H: p } : { W: p, H: genap(p / a) };
}

const IKON = {
  tutup: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  cek: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  unduh: '<svg viewBox="0 0 24 24"><path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M5 20h14"/></svg>',
  bagi: '<svg viewBox="0 0 24 24"><path d="M12 15V4m0 0L8 8m4-4l4 4M5 13v6h14v-6"/></svg>',
  main: '<svg viewBox="0 0 24 24" class="fill"><path d="M8 5v14l11-7z"/></svg>',
};

function overlay(html, label) {
  const box = document.createElement('section');
  box.className = 'overlay';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-label', label);
  box.innerHTML = html;
  document.body.appendChild(box);
  return box;
}

// ---------- dialog sebelum render ----------
export function openExportDialog({ detik, onRatio, onWatermark, onStart }) {
  document.querySelector('.overlay')?.remove();
  const lalu = document.activeElement;
  const box = overlay(`<div class="sheet glass">
    <header class="sheet-head"><div><span class="kicker">Ekspor</span><h2>Buat video</h2></div>
      <button class="x" type="button" data-a="tutup" aria-label="Tutup">${IKON.tutup}</button></header>
    <p class="label" id="lblRes">Resolusi</p>
    <div class="res-grid" role="radiogroup" aria-labelledby="lblRes">
      ${RES.map((r, i) => `<button type="button" role="radio" data-p="${r.p}">
        <b>${r.p}<small>p</small></b><span>${r.nama}</span>
        <i class="meter" aria-hidden="true">${RES.map((_, k) => `<u${k <= i ? ' class="on"' : ''}></u>`).join('')}</i></button>`).join('')}
    </div>
    <p class="hint res-hint">Bar = lama render. Makin tinggi resolusi, makin tajam dan makin lama.</p>
    <p class="label">Ukuran</p>
    <div class="pills" role="radiogroup" aria-label="Ukuran">
      ${[['layar', 'Layar'], ['9:16', '9:16'], ['1:1', '1:1']].map(([v, t]) => `<button type="button" role="radio" data-r="${v}">${t}</button>`).join('')}
    </div>
    <label class="label" for="dlgWm">Watermark</label>
    <div class="field"><input id="dlgWm" maxlength="24" placeholder="Kosong = tanpa watermark" autocomplete="off"></div>
    <dl class="spec"><div><dt>Dimensi</dt><dd data-s="dim"></dd></div><div><dt>Durasi</dt><dd>${Math.round(detik)} dtk · 60 fps</dd></div><div><dt>Ukuran file</dt><dd data-s="mb"></dd></div></dl>
    <button class="btn primary" type="button" data-a="mulai">${IKON.main}Mulai render</button>
  </div>`, 'Buat video');

  const segar = () => {
    const r = resAktif(), { W, H } = ukuranVideo(r.p);
    box.querySelectorAll('[data-p]').forEach((b) => { const on = +b.dataset.p === r.p; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
    box.querySelectorAll('[data-r]').forEach((b) => { const on = b.dataset.r === studio.rasio; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
    box.querySelector('[data-s="dim"]').textContent = `${W} × ${H}`;
    box.querySelector('[data-s="mb"]').textContent = `± ${Math.max(1, Math.round((r.bitrate * detik) / 8e6))} MB`;
  };
  const wm = box.querySelector('#dlgWm');
  wm.value = opts.wm;
  wm.addEventListener('input', () => { setOpt('wm', wm.value.trim()); onWatermark(); });

  const lepas = () => { document.removeEventListener('keydown', esc); box.remove(); };
  const tutup = () => { lepas(); lalu?.focus?.(); };
  const esc = (e) => { if (!box.isConnected) return lepas(); if (e.key === 'Escape') { e.stopImmediatePropagation(); tutup(); } };
  document.addEventListener('keydown', esc, true);
  box.addEventListener('click', (e) => {
    if (e.target === box) return tutup();
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.p) { studio.resolusi = +b.dataset.p; simpan('resolusi', studio.resolusi); segar(); }
    else if (b.dataset.r) { onRatio(b.dataset.r); segar(); }
    else if (b.dataset.a === 'tutup') tutup();
    else if (b.dataset.a === 'mulai') { lepas(); onStart(); }
  });
  segar();
  box.querySelector('[data-p].on').focus();
}

// ---------- layar render ----------
const jam = (d) => `${Math.floor(d / 60)}:${String(Math.floor(d % 60)).padStart(2, '0')}`;

export function renderScreen({ size, res, musik, onCancel }) {
  const tahap = [['peta', 'Menyiapkan peta'], ['frame', 'Merender frame'], ...(musik ? [['musik', 'Menambahkan musik']] : []), ['file', 'Menyusun file']];
  const box = overlay(`<div class="sheet glass render">
    <header class="sheet-head"><div><span class="kicker">Membuat video</span><h2>${res.p}p · ${size.W} × ${size.H}</h2></div></header>
    <div class="render-body">
      <div class="preview" style="aspect-ratio:${size.W}/${size.H}"><canvas></canvas><i class="scan" aria-hidden="true"></i></div>
      <div class="render-side">
        <div class="pct" aria-hidden="true"><b>0</b><small>%</small></div>
        <ol class="stages">${tahap.map(([k, t]) => `<li data-k="${k}"><i>${IKON.cek}</i>${t}</li>`).join('')}</ol>
      </div>
    </div>
    <div class="bar" role="progressbar" aria-label="Progres render" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></div>
    <dl class="spec"><div><dt>Frame</dt><dd data-s="frame">–</dd></div><div><dt>Berjalan</dt><dd data-s="lewat">0:00</dd></div><div><dt>Sisa</dt><dd data-s="sisa">menghitung…</dd></div></dl>
    <p class="hint">Biarkan halaman ini tetap terbuka dan layar menyala.</p>
    <button class="btn" type="button">Batalkan</button>
  </div>`, 'Membuat video');

  const q = (s) => box.querySelector(s);
  const cv = q('canvas'), skala = Math.min(1, 360 / Math.max(size.W, size.H));
  cv.width = Math.round(size.W * skala); cv.height = Math.round(size.H * skala);
  const ctx = cv.getContext('2d');
  const mulai = performance.now();
  let mulaiFrame = 0, terakhir = -1000, kunci = null;
  navigator.wakeLock?.request('screen').then((w) => { if (box.isConnected) kunci = w; else w.release(); }).catch(() => {});
  const detak = setInterval(() => { q('[data-s="lewat"]').textContent = jam((performance.now() - mulai) / 1000); }, 500);
  q('button.btn').addEventListener('click', (e) => { e.currentTarget.textContent = 'Membatalkan…'; e.currentTarget.disabled = true; onCancel(); });

  return {
    stage(k) {
      const i = tahap.findIndex(([t]) => t === k);
      box.querySelectorAll('.stages li').forEach((li, n) => { li.className = n < i ? 'done' : n === i ? 'now' : ''; });
    },
    progress(p, i, total, canvas) {
      const now = performance.now();
      if (!mulaiFrame) mulaiFrame = now;
      if (canvas && now - terakhir > 250) { terakhir = now; ctx.drawImage(canvas, 0, 0, cv.width, cv.height); }
      const persen = Math.min(100, Math.round(p * 100));
      q('.pct b').textContent = persen;
      q('.bar').setAttribute('aria-valuenow', persen);
      q('.bar i').style.transform = `scaleX(${p})`;
      q('[data-s="frame"]').textContent = `${group(i)} / ${group(total)}`;
      if (p > 0.03) {
        const sisa = (((now - mulaiFrame) / 1000) * (1 - p)) / p;
        q('[data-s="sisa"]').textContent = '± ' + jam(Math.ceil(sisa));
      }
    },
    close() { clearInterval(detak); kunci?.release().catch(() => {}); box.remove(); },
  };
}

// ---------- hasil ----------
export function showVideo(blob, ext, info = '') {
  const url = URL.createObjectURL(blob);
  const nama = `time-traveler${info ? '-' + info : ''}.${ext}`;
  const box = overlay(`<div class="sheet glass done">
    <header class="sheet-head"><div><span class="kicker ok">${IKON.cek}Selesai</span><h2>Video siap</h2></div>
      <button class="x" type="button" data-a="tutup" aria-label="Tutup">${IKON.tutup}</button></header>
    <video src="${url}" controls playsinline></video>
    <div class="chips">${[info, ext.toUpperCase(), `${(blob.size / 1e6).toFixed(1).replace('.', ',')} MB`].filter(Boolean).map((t) => `<span>${t}</span>`).join('')}</div>
    <div class="btns"><a class="btn primary" download="${nama}" href="${url}">${IKON.unduh}Simpan video</a></div>
  </div>`, 'Video siap');

  // dihitung sekali per video, saat benar-benar diunduh / dibagikan
  let terhitung = false;
  const hitung = () => { if (!terhitung) { terhitung = true; addDownload(); } };
  const btns = box.querySelector('.btns');
  btns.querySelector('a').addEventListener('click', hitung);
  const file = new File([blob], nama, { type: blob.type });
  if (navigator.canShare?.({ files: [file] })) {
    const bagi = document.createElement('button');
    bagi.type = 'button'; bagi.className = 'btn'; bagi.innerHTML = IKON.bagi + 'Bagikan';
    bagi.onclick = () => navigator.share({ files: [file] }).then(hitung).catch(() => {});
    btns.appendChild(bagi);
  }
  box.querySelector('[data-a="tutup"]').addEventListener('click', () => { box.remove(); URL.revokeObjectURL(url); });
}
