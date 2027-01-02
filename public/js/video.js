// Alur "Buat video": pilih resolusi -> layar render -> hasil (simpan / bagikan).
import { $$, group, fmtKm } from './util.js';
import { studio, DEVICE, rasioAngka } from './studio.js';
import { pratinjauHtml } from './mockup.js';
import { exportSupported, exportVideo, faktorFps } from './exporter.js';
import { recordingSupported, createRecorder } from './recorder.js';
import { routeText } from './cities.js';
import { opts, jumlahKota } from './extras.js';
import { tambahHitungan } from './counter.js';

// p = sisi pendek video; ULTRA = 1080p dengan setelan tajam (render lebih besar lalu dikecilkan)
const ULTRA = 9999;
export const RESOLUSI = [
  { p: 240, nama: 'Hemat', bitrate: 1.2e6 },
  { p: 360, nama: 'Ringan', bitrate: 2e6 },
  { p: 480, nama: 'Standar', bitrate: 3.5e6 },
  { p: 720, nama: 'HD', bitrate: 8e6 },
  { p: 1080, nama: 'Full HD', bitrate: 14e6 },
  { p: 1440, nama: '2K', bitrate: 24e6 },
  { p: 2160, nama: '4K', bitrate: 45e6 },
  { p: ULTRA, nama: '1080p, render paling tajam', bitrate: 24e6 },
];

const ID = (i) => document.getElementById(i);
const genap = (n) => Math.round(n / 2) * 2;
const jam = (d) => `${Math.floor(d / 60)}:${String(Math.round(d % 60)).padStart(2, '0')}`;
const mega = (byte) => (byte / 1e6).toLocaleString('id-ID', { maximumFractionDigits: byte < 1e7 ? 1 : 0 }) + ' MB';
const lamaSisa = (d) => (d < 60 ? `${Math.max(1, Math.round(d))} detik` : `${Math.ceil(d / 60)} menit`);

export function ukuranVideo(p, rasio = studio.rasio) {
  const a = rasioAngka(rasio) || innerWidth / innerHeight;
  const ultra = p === ULTRA;
  if (ultra) p = 1080;
  return a > 1 ? { W: genap(p * a), H: p, ultra } : { W: p, H: genap(p / a), ultra };
}

export function initVideo(h) {
  const { app } = h;
  let rec = null;
  let p = 1080;
  try { p = +localStorage.getItem('resolusi') || 1080; } catch { /* diblokir */ }
  if (!RESOLUSI.some((r) => r.p === p)) p = 1080;

  // ---------- lembar pilihan ----------
  const grid = ID('resGrid');
  grid.innerHTML = RESOLUSI.map((r) => `<button type="button" data-p="${r.p}"><b>${r.p === ULTRA ? 'Ultra' : r.p + 'p'}</b><span>${r.nama}</span></button>`).join('');
  grid.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    p = +b.dataset.p;
    try { localStorage.setItem('resolusi', p); } catch { /* penuh */ }
    ringkas();
  });
  // ---------- device ----------
  const pilih = ID('devPilih'), dw = ID('devW'), dh = ID('devH');
  pilih.innerHTML = DEVICE.map(([n, w, ht]) => `<option value="${w}x${ht}">${n} (${w}×${ht})</option>`).join('') + '<option value="">Custom</option>';
  try { studio.device = localStorage.getItem('device') || studio.device; } catch { /* diblokir */ }
  [dw.value, dh.value] = studio.device.split('x');
  pilih.value = studio.device;
  if (pilih.selectedIndex < 0) pilih.value = '';
  const pakai = () => {
    studio.device = `${+dw.value}x${+dh.value}`;
    try { localStorage.setItem('device', studio.device); } catch { /* penuh */ }
    h.ubahBingkai();
    ringkas();
  };
  pilih.addEventListener('change', () => { if (pilih.value) [dw.value, dh.value] = pilih.value.split('x'); pakai(); });
  for (const el of [dw, dh]) el.addEventListener('change', () => { pilih.value = ''; pakai(); });

  function ringkas() {
    ID('devKotak').hidden = studio.rasio !== 'device';
    const r = RESOLUSI.find((x) => x.p === p), i = RESOLUSI.indexOf(r);
    for (const b of $$('button', grid)) { const on = +b.dataset.p === p; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }
    const { W, H } = ukuranVideo(p);
    const durasi = studio.durasi || app.modes.c.waktu().total;
    ID('specUkuran').textContent = `${W} × ${H}`;
    ID('specFile').textContent = '± ' + mega((r.bitrate * faktorFps(studio.fps) * durasi) / 8);
    ID('specLama').innerHTML = RESOLUSI.map((_, k) => `<i class="${k <= i ? 'on' : ''}"></i>`).join('');
    ID('specLama').setAttribute('aria-label', `Lama render ${i + 1} dari ${RESOLUSI.length}`);
  }
  function buka() {
    if (!app.model || app.exporting) return;
    h.bukaLembar('bikin');
    ringkas();
  }
  ID('bikin').addEventListener('click', (e) => { if (e.target.closest('.seg')) ringkas(); });
  ID('btnRecord').addEventListener('click', () => render());

  // ---------- layar render ----------
  function layarRender(W, H) {
    const box = document.createElement('section');
    box.className = 'overlay render';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Membuat video');
    box.innerHTML = `<div class="studio">
      <h2>Membuat videomu</h2>
      ${pratinjauHtml(W, H)}
      <div class="angka"><b data-pct>0</b><span>%</span></div>
      <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></div>
      <ol class="tahap"><li data-t="peta" class="aktif">Siapkan peta</li><li data-t="render">Render</li><li data-t="susun">Susun file</li></ol>
      <p class="rinci" data-rinci>Memuat peta HD…</p>
      <button class="btn" type="button">Batalkan</button>
      <p class="hint">Biarkan layar menyala dan jangan pindah aplikasi sampai selesai.</p>
    </div>`;
    document.body.appendChild(box);
    const c = box.querySelector('canvas'), x = c.getContext('2d');
    const lebar = Math.min(W, W > H ? 720 : 360);
    c.width = lebar; c.height = Math.round((lebar * H) / W);
    let batal = false, mulai = 0, awal = 0;
    box.querySelector('button').addEventListener('click', (e) => { batal = true; e.target.textContent = 'Membatalkan…'; });
    const tahap = (nama) => {
      let lewat = true;
      for (const li of $$('[data-t]', box)) {
        const ini = li.dataset.t === nama;
        if (ini) lewat = false;
        li.className = ini ? 'aktif' : lewat ? 'beres' : '';
      }
    };
    const rinci = (t) => { box.querySelector('[data-rinci]').textContent = t; };
    return {
      batal: () => batal,
      tahap: (nama) => { tahap(nama); if (nama === 'susun') { rinci('Menggabungkan gambar dan suara…'); maju(1); } },
      maju,
      frame: (canvas) => x.drawImage(canvas, 0, 0, c.width, c.height),
      progres(i, total) {
        if (!mulai) { mulai = performance.now(); awal = i; tahap('render'); }
        maju(i / total);
        const lewat = (performance.now() - mulai) / 1000;
        const sisa = i - awal > 20 ? (lewat / (i - awal)) * (total - i) : null;
        rinci(`Frame ${group(i)} dari ${group(total)}` + (sisa ? `, sisa sekitar ${lamaSisa(sisa)}` : ''));
      },
      tutup: () => box.remove(),
    };
    function maju(f) {
      const n = Math.min(100, Math.round(f * 100));
      box.querySelector('[data-pct]').textContent = n;
      box.querySelector('.bar i').style.width = n + '%';
      box.querySelector('.bar').setAttribute('aria-valuenow', n);
    }
  }

  // ---------- render ----------
  async function render() {
    if (!app.model || app.exporting) return;
    const pilihan = RESOLUSI.find((x) => x.p === p);
    const size = ukuranVideo(p);
    const id = app.menuOpen ? 'c' : app.cur;
    h.tutupLembar();
    if (!exportSupported()) return rekam(id, size);
    h.closeMenu(id);
    if (!(await h.activate(id, { restart: true }))) return;
    const mode = app.modes[id], sinema = id === 'c';
    const source = sinema ? app.el.cine : id === 1 ? app.el.map2d : app.host.renderer.domElement;
    const layar = layarRender(size.W, size.H);
    app.exporting = true; app.busy = true; h.setPlaying(false);
    let kunci = null;
    try { kunci = await navigator.wakeLock?.request('screen'); } catch { /* tidak didukung */ }
    try {
      if (sinema) {
        await h.muatGlobe();
        mode.setExport(size);
      } else {
        app.exportScale = Math.max(size.W / source.clientWidth, size.H / source.clientHeight);
        mode.resize();
        mode.busy ??= () => false;
      }
      const res = await exportVideo({
        mode, source, size, bitrate: pilihan.bitrate, speed: sinema ? 1 : app.speed, maksFps: studio.fps, tail: sinema ? 0.8 : 4,
        getHud: (selesai) => {
          if (sinema) return mode.hud();
          const st = app.model.stats;
          return {
            ...mode.hud(), route: routeText(app.model, mode.getT()),
            end: selesai && {
              judul: opts.judul,
              rows: [[group(st.totalKm) + ' km', 'total jarak'], [String(jumlahKota(app.model)), 'kota dilewati'],
                [fmtKm(st.longestKm) + ' km', 'perjalanan terjauh'], [String(st.activeDays), 'hari aktif']],
            },
          };
        },
        getAttribution: () => app.credits(false, true).join(' '),
        onProgress: layar.progres,
        onFrame: layar.frame,
        onStage: layar.tahap,
        isCancelled: layar.batal,
      });
      if (res) {
        hasil(res, res); // ukuran asli, bisa lebih kecil kalau encoder menolak
        if (res.fps < studio.fps) h.toast(`Perangkat ini tidak kuat ${studio.fps} fps di ukuran ini, jadi dibuat ${res.fps} fps.`, 7000);
        if (res.bisu) h.toast('Browser ini tidak bisa memasukkan musik, jadi video dibuat tanpa suara.', 7000);
      }
    } catch (e) {
      console.error(e);
      h.toast(`Gagal membuat video ${size.W}×${size.H}: ${e?.message || e}. Coba resolusi yang lebih rendah.`, 8000);
    } finally {
      kunci?.release().catch(() => {});
      app.exporting = false; app.busy = false; app.exportScale = 0;
      if (sinema) mode.setExport(null); else mode.resize();
      layar.tutup();
    }
  }

  // cadangan untuk browser tanpa WebCodecs: rekam real-time
  async function rekam(id, size) {
    if (!recordingSupported()) return h.toast('Browser ini belum mendukung rekam video. Coba Chrome atau Safari terbaru.', 6000);
    h.closeMenu(id);
    if (!(await h.activate(id, { restart: true }))) return;
    const source = id === 'c' ? app.el.cine : app.el.map2d;
    try {
      app.exporting = true;
      rec = createRecorder({
        source, maks: Math.min(p, 720),
        getHud: () => app.modes[app.cur].hud(),
        getAttribution: () => app.credits(false, true).join(' '),
        onDone: (blob, ext, dim) => { rec = null; app.exporting = false; hasil({ blob, ext }, dim || size); if (ext !== 'mp4') h.toast('Browser ini cuma bisa merekam WebM. Buka di Chrome atau Safari terbaru untuk MP4.', 9000); },
        onFail: (e) => { rec = null; app.exporting = false; h.toast('Rekam gagal: ' + (e?.message || e), 6000); },
      });
    } catch (e) { app.exporting = false; return h.toast('Rekam gagal: ' + e.message, 6000); }
    h.setPlaying(true);
    h.toast('Merekam. Biarkan sampai selesai.', 3000);
  }

  // ---------- hasil ----------
  function hasil({ blob, ext, fps }, { W, H }) {
    const url = URL.createObjectURL(blob);
    const nama = `time-traveler-${Math.min(W, H)}p.${ext}`;
    const box = document.createElement('section');
    box.className = 'overlay render';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Video siap');
    box.innerHTML = `<div class="studio">
      <h2>Videomu siap</h2>
      <video src="${url}" controls playsinline autoplay muted loop style="--ar:${W / H};aspect-ratio:${W}/${H}"></video>
      <dl class="spek"><div><dt>Ukuran</dt><dd>${W} × ${H}</dd></div><div><dt>Durasi</dt><dd data-durasi>–</dd></div>
        <div><dt>File</dt><dd>${mega(blob.size)}</dd></div><div><dt>Format</dt><dd>${ext.toUpperCase()}${fps ? ` ${fps} fps` : ''}</dd></div></dl>
      <a class="btn primary" download="${nama}" href="${url}">Simpan video</a>
      <div class="duo"><button class="btn" type="button" data-a="bagi">Bagikan</button><button class="btn" type="button" data-a="tutup">Selesai</button></div>
      <p class="rinci" data-ke role="status"></p>
    </div>`;
    const file = new File([blob], nama, { type: blob.type });
    const bagi = box.querySelector('[data-a="bagi"]');
    if (!navigator.canShare?.({ files: [file] })) { bagi.remove(); box.querySelector('.duo').classList.add('satu'); }
    box.querySelector('video').addEventListener('loadedmetadata', (e) => {
      if (Number.isFinite(e.target.duration)) box.querySelector('[data-durasi]').textContent = jam(e.target.duration);
    });

    // dihitung sekali per video, saat benar-benar disimpan atau dibagikan
    let sudah = false;
    const hitung = async () => {
      if (sudah) return;
      sudah = true;
      const n = await tambahHitungan();
      if (n) box.querySelector('[data-ke]').textContent = `Video ke-${group(n)} yang dibuat di sini.`;
    };
    box.querySelector('a').addEventListener('click', hitung);
    bagi.addEventListener('click', () => navigator.share({ files: [file] }).then(hitung).catch(() => {}));
    box.querySelector('[data-a="tutup"]').addEventListener('click', () => { box.remove(); URL.revokeObjectURL(url); });
    document.body.appendChild(box);
  }

  return {
    buka,
    frame: () => rec?.frame(),
    batal: () => { rec?.cancel(); rec = null; },
    // dipanggil saat pemutaran habis; true kalau sedang merekam
    habis: () => { if (!rec) return false; const r = rec; setTimeout(() => r.stop(), 1000); return true; },
  };
}
