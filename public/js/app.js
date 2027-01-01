// Time Traveler — orkestrasi: muat data, beranda, pemutar, pengaturan, unduh video.
import { $, $$, group, fmtDate, fmtKm } from './util.js';
import { parseTimeline } from './parse-timeline.js';
import { buildModel } from './model.js';
import { TileLayer, SOURCES } from './tiles.js';
import { paint, saveStyle } from './colors.js';
import { sensorDs, zonaPeta } from './sensor.js';
import { initPengaturan, ketSensor, gambarPratinjau } from './pengaturan.js';
import { saveTrip, readTrip, clearTrip } from './panel.js';
import { studio, filterDs, loadPhotos } from './studio.js';
import { opts, setOpt, jumlahKota } from './extras.js';
import { loadAreas, routeText } from './cities.js';
import { Cinema } from './cinema.js';
import { Mode1 } from './mode1.js';
import { recordingSupported, createRecorder } from './recorder.js';
import { exportSupported, exportVideo } from './exporter.js';
import { openExportDialog, renderScreen, showVideo, resAktif, ukuranVideo } from './video.js';
import { pakaiData } from './usage.js';
import { initLanding, landingAktif } from './landing.js';
import { lensify } from './glass.js';
import { renderTutorial, tebakOs } from './tutorial.js';
import { initEditor } from './editor.js';

// Mode 3D (Space-Time Cube & Time Warp) disembunyikan. Ganti ke true untuk memunculkannya lagi.
const MODE_3D = false;

const ID = (i) => document.getElementById(i);
const el = Object.fromEntries(['cine', 'map2d', 'map3d', 'shade', 'hud', 'hudTitle', 'hudSub', 'nowtag', 'menu', 'menuLead', 'menuChips', 'dataBox', 'emptyBox',
  'dataNote', 'areaNote', 'topbar', 'modeSwitch', 'controls', 'scrub', 'btnPlay', 'btnSpeed', 'btnRecenter', 'attrib', 'backdrop', 'settings', 'tutorial', 'steps',
  'finish', 'finishStats', 'finishBig', 'finishGrid', 'loading', 'loadingText', 'toast', 'fileInput'].map((i) => [i, ID(i)]));

const simpan = (k, v) => { try { localStorage.setItem(k, v); } catch { /* penuh */ } };
const ingat = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };

export const app = {
  el, model: null, modes: {}, cur: 'c', playing: false, speed: 1, menuOpen: true, finished: false,
  host: null, layers2d: { base: null, labels: null, detail: null }, sat: null, satLike: true, basemap: ingat('peta', 'sat'), chainIdx: 0, camMode: 'all',
  scrubbing: false, busy: false, exporting: false,
  toast, onManualCam(v) { el.btnRecenter.classList.toggle('hidden', !v || app.menuOpen); },
  // satu baris pendek: watermark pilihan pengguna + kredit peta (lisensi peta mewajibkan sumbernya disebut)
  credits() {
    const peta = app.basemap === 'none' ? '' : !app.satLike ? '© OSM, CARTO'
      : app.sat === SOURCES.eox ? '© EOX, Esri' : '© Esri';
    const baris = [opts.wm, peta].filter(Boolean).join('  ·  ');
    return baris ? [baris] : [];
  },
};

const ICON_PAUSE = '<svg viewBox="0 0 24 24" class="fill"><rect x="6" y="5" width="4" height="14" rx="1.4"/><rect x="14" y="5" width="4" height="14" rx="1.4"/></svg>';
const ICON_PLAY = '<svg viewBox="0 0 24 24" class="fill"><path d="M8 5.5v13a1 1 0 0 0 1.5.9l10.5-6.5a1 1 0 0 0 0-1.800L9.500 4.600A1 1 0 0 0 8 5.500z"/></svg>';

let editor = null;

// ---------- util UI ----------
let toastTimer = 0;
function toast(msg, ms = 4200) {
  el.toast.textContent = msg;
  el.toast.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove('on'), ms);
}
function showLoading(text, mini = false) {
  el.loadingText.textContent = text;
  el.loading.classList.toggle('mini-load', mini);
  el.loading.classList.remove('off', 'hidden');
}
const hideLoading = () => el.loading.classList.add('off');
const tunggu = (ms) => new Promise((r) => setTimeout(r, ms));

// segmented control: geser "jempol" ke pilihan aktif
const segs = {};
function seg(id, value, onPick) {
  const box = ID(id), btns = $$('button', box);
  const set = (v) => {
    const i = btns.findIndex((b) => b.dataset.v === String(v));
    box.style.setProperty('--n', btns.length);
    box.style.setProperty('--i', Math.max(0, i));
    btns.forEach((b, k) => { b.classList.toggle('on', k === i); b.setAttribute('aria-pressed', k === i); });
  };
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    set(b.dataset.v);
    onPick(b.dataset.v);
  });
  set(value);
  segs[id] = set;
}

// ---------- peta dasar (rantai cadangan otomatis) ----------
const CHAINS = {
  sat: [SOURCES.eox, SOURCES.esri, SOURCES.cartoDark, null],
  dark: [SOURCES.cartoDark, null],
  none: [null],
};
function buildLayers2d() {
  const chain = CHAINS[app.basemap] || CHAINS.sat;
  const src = chain[Math.min(app.chainIdx, chain.length - 1)];
  app.sat = src;
  app.satLike = src === SOURCES.eox || src === SOURCES.esri;
  if (src) {
    const L = new TileLayer(src, { cors: true });
    L.onFail = () => {
      if (app.sat === src && app.chainIdx < chain.length - 1) {
        app.chainIdx++;
        toast(src === SOURCES.eox ? 'Peta Sentinel-2 tidak bisa dimuat, pakai citra Esri.' : 'Peta satelit tidak bisa dimuat. Periksa koneksi internetmu.');
        buildLayers2d();
      }
    };
    app.layers2d.base = L;
  } else app.layers2d.base = null;
  app.layers2d.detail = src === SOURCES.eox ? new TileLayer(SOURCES.esri, { cors: true }) : null;
  el.attrib.textContent = [src && src.credit, app.layers2d.detail && SOURCES.esri.credit].filter(Boolean).join(' · ');
}
const muatGlobe = () => {
  const s = app.basemap === 'dark' ? [SOURCES.cartoDark] : app.basemap === 'none' ? [] : [SOURCES.eox, SOURCES.esri];
  return app.modes.c.globe.load(s);
};
// urutan sumber untuk tekstur 3D
app.groundSources = () => {
  const chain = CHAINS[app.basemap].filter(Boolean);
  return chain.slice(Math.max(0, chain.indexOf(app.sat)));
};

// ---------- data ----------
function fetchAreas(model) {
  if (opts.daerah === 'mati' || model.ds.contoh) return;
  el.areaNote.classList.remove('hidden');
  app.areas = loadAreas(model, (i, n) => { el.areaNote.textContent = `Mencari nama daerah ${i}/${n}. Bisa diputar sambil menunggu.`; }).then((ok) => {
    if (app.model !== model) return;
    el.areaNote.classList.add('hidden');
    if (!ok) toast('Sebagian nama daerah gagal dimuat. Muat ulang halaman untuk melanjutkan.');
  });
}

function buang3D() {
  for (const id of [2, 3]) {
    const m = app.modes[id];
    if (m) { m.leave(); m.dispose?.(); delete app.modes[id]; }
  }
}

function useDataset(ds, label, tersaring = false) {
  if (!tersaring) { app.fullDs = ds; app.label = label; }
  if (app.model) app.model.cancelled = true;
  buang3D();
  app.rawDs = ds;
  const { ds: aman, zona } = sensorDs(ds, app.fullDs, opts.sensor, +opts.radius || 500);
  ketSensor(opts.sensor === 'mati' ? null : zona.length);
  el.dataNote.textContent = label;
  ID('btnLoad').classList.remove('hidden');
  el.emptyBox.classList.add('hidden');
  app.finished = false;
  // semua rute tertutup sensor: lebih baik tidak menampilkan apa-apa daripada membocorkan
  if (!aman.trips.length) {
    app.model = null;
    app.modes.c.model = null; app.modes[1].model = null;
    el.menuLead.textContent = 'Semua rute masuk area sensor. Kecilkan radius di Pengaturan → Privasi.';
    el.dataBox.classList.add('hidden');
    el.areaNote.classList.add('hidden');
    toast(el.menuLead.textContent, 7000);
    return;
  }
  app.model = buildModel(aman);
  app.model.zona = zonaPeta(zona);
  paint(app.model);
  const m = app.model, st = m.stats;
  app.modes.c.setModel(m);
  app.modes[1].setModel(m);

  el.menuLead.textContent = `${fmtDate(m.t0, m.tz)} – ${fmtDate(m.t1, m.tz)}`;
  el.menuChips.innerHTML = '';
  for (const [b, t] of [[group(st.totalKm), 'km ditempuh'], [group(st.nTrips), 'perjalanan'], [group(st.activeDays), 'hari aktif']]) {
    const d = document.createElement('div');
    d.innerHTML = `<b>${b}</b>${t}`;
    el.menuChips.appendChild(d);
  }
  el.dataBox.classList.remove('hidden');
  el.areaNote.classList.add('hidden');
  fetchAreas(m);
}

// pengaturan sensor berubah: bangun ulang model, posisi putar dipertahankan
function sensorUlang() {
  if (!app.rawDs) return ketSensor(null);
  const lama = !app.menuOpen && app.model ? app.modes[app.cur] : null;
  const frac = lama ? lama.s / lama.duration : 0;
  useDataset(app.rawDs, app.label, true);
  if (app.menuOpen) return;
  if (!app.model) return openMenu();
  const mode = app.modes[app.cur];
  if (!mode) return;
  mode.resize();
  mode.seekS(frac * mode.duration);
  sembunyikanSelesai();
}

async function lihatOutro() {
  if (!app.model) return toast('Muat file dulu.');
  closeDrawers();
  if (app.menuOpen) await start('c');
  else if (app.cur !== 'c') await activate('c');
  if (app.menuOpen || app.cur !== 'c') return;
  const c = app.modes.c;
  c.seekS(Math.max(0, c.So - 0.8));
  sembunyikanSelesai();
  setPlaying(true);
}

async function loadFile(file) {
  closeDrawers();
  showLoading('Membaca ' + file.name + '…');
  await tunggu(40);
  try {
    const ds = parseTimeline(JSON.parse(await file.text()));
    if (!ds.trips.length) throw new Error('tidak ada perjalanan (activity) di file ini');
    saveTrip(ds);
    openMenu();
    useDataset(ds, file.name);
    if (!ds.contoh && app.model) pakaiData(app.model.stats.totalKm);
    if (app.model) toast(`${group(ds.trips.length)} perjalanan dimuat.`);
  } catch (e) {
    console.error(e);
    toast('Gagal membaca file: ' + e.message, 7000);
  }
  hideLoading();
}

// ---------- mode ----------
async function getMode(id) {
  if (app.modes[id]) return app.modes[id];
  try {
    showLoading('Memuat 3D…', true);
    if (!app.host) app.host = await (await import('./three-host.js')).createHost(app);
    const mod = await import(id === 2 ? './mode2.js' : './mode3.js');
    const mode = new (id === 2 ? mod.Mode2 : mod.Mode3)(app, app.host);
    await mode.init(app.model);
    app.modes[id] = mode;
    return mode;
  } catch (e) {
    console.error(e);
    toast('Mode 3D gagal dimuat: ' + (e?.message || e), 7000);
    return null;
  } finally {
    hideLoading();
  }
}

// ukuran kanvas sinematik mengikuti rasio video yang dipilih
function aturBingkai() {
  const r = { '9:16': 9 / 16, '1:1': 1 }[studio.rasio];
  const c = el.cine, main = !app.menuOpen && app.cur === 'c' && r;
  if (main) {
    let w = Math.min(innerWidth, innerHeight * r), h = w / r;
    if (w < innerWidth - 40) { w *= 0.94; h *= 0.94; } // beri napas di layar lebar
    Object.assign(c.style, { width: w + 'px', height: h + 'px', left: (innerWidth - w) / 2 + 'px', top: (innerHeight - h) / 2 + 'px' });
    c.classList.toggle('framed', w < innerWidth - 2);
  } else {
    c.removeAttribute('style');
    c.classList.remove('framed');
  }
  // mode lain: garis bantu area yang akan masuk video
  let f = ID('bingkai');
  const perlu = r && !app.menuOpen && app.cur !== 'c';
  if (perlu) {
    if (!f) { f = document.createElement('div'); f.id = 'bingkai'; document.body.appendChild(f); }
    const w = Math.min(innerWidth, innerHeight * r);
    f.style.width = w + 'px'; f.style.height = w / r + 'px';
  } else f?.remove();
}

async function activate(id, { keepTime = false, restart = false } = {}) {
  if (app.busy || !app.model) return false;
  app.busy = true;
  try {
    const prev = app.modes[app.cur];
    const T = keepTime && prev ? prev.getT() : null;
    const mode = await getMode(id);
    if (!mode) return false;
    editor?.tutup(false);
    if (prev && prev !== mode) prev.leave();
    app.cur = id;
    el.cine.classList.toggle('hidden', id !== 'c');
    el.map2d.classList.toggle('hidden', id !== 1);
    el.map3d.classList.toggle('hidden', id === 1 || id === 'c');
    el.hud.classList.toggle('hidden', id === 'c');
    el.shade.classList.toggle('hidden', id === 'c');
    el.attrib.classList.toggle('hidden', id === 'c');
    el.nowtag.classList.add('hidden');
    aturBingkai();
    mode.enter();
    if (T != null) mode.seekT(T);
    else if (restart) mode.seekS(0);
    segs.modeSwitch(id);
    app.finished = false;
    el.finish.classList.add('hidden');
    el.controls.classList.remove('hidden');
    app.speed = 1;
    if (id === 1 && studio.durasi) app.speed = mode.duration / studio.durasi;
    labelSpeed();
    app.onManualCam(id === 1 && mode.manual);
    return true;
  } finally {
    app.busy = false;
  }
}

async function start(id) {
  if (!app.model) return;
  closeDrawers();
  closeMenu(id);
  if (!(await activate(id, { restart: true }))) return openMenu();
  if (id === 'c') {
    setPlaying(false);
    const c = app.modes.c;
    showLoading('Menyiapkan peta HD…', true);
    c.prefetch();
    // beri waktu tekstur bumi datang, tapi jangan menahan lama
    if (c.useGlobe) await Promise.race([muatGlobe(), tunggu(3500)]);
    hideLoading();
    if (app.menuOpen) return;
  }
  setPlaying(true);
  if (id === 'c' && !ingat('hint-tata', '')) {
    setTimeout(() => {
      if (app.cur !== 'c' || app.menuOpen || app.busy || editor.aktif) return;
      simpan('hint-tata', '1');
      toast('Ketuk angka km, tahun, atau watermark untuk memindahkan dan mengubah ukurannya.', 6500);
    }, 7000);
  }
}

function closeMenu(id) {
  app.menuOpen = false;
  el.menu.classList.add('hidden');
  el.topbar.classList.remove('hidden');
  el.controls.classList.remove('hidden');
  el.cine.classList.toggle('hidden', id !== 'c');
  landingAktif(false);
  aktif();
}

function openMenu() {
  editor?.tutup(false);
  app.menuOpen = true;
  setPlaying(false);
  rec?.cancel(); rec = null;
  app.modes[app.cur]?.leave();
  app.cur = 'c';
  el.cine.classList.remove('hidden');
  el.menu.classList.remove('hidden');
  for (const k of ['topbar', 'controls', 'finish', 'hud', 'shade', 'attrib', 'nowtag', 'btnRecenter', 'map2d', 'map3d']) el[k].classList.add('hidden');
  document.body.classList.remove('idle');
  el.toast.classList.remove('on');
  aturBingkai();
  landingAktif(true);
}

function setPlaying(v) {
  app.playing = v;
  el.btnPlay.innerHTML = v ? ICON_PAUSE : ICON_PLAY;
  el.btnPlay.setAttribute('aria-label', v ? 'Jeda' : 'Putar');
  aktif();
}

// kontrol memudar saat video berjalan dan tidak disentuh
let idleTimer = 0;
function aktif() {
  document.body.classList.remove('idle');
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    if (app.playing && !app.menuOpen && !app.scrubbing && el.settings.classList.contains('hidden')) document.body.classList.add('idle');
  }, 2800);
}

// ---------- lembar ----------
function openDrawer(id) {
  editor?.tutup(false);
  closeDrawers();
  el[id].classList.remove('hidden');
  el.backdrop.classList.remove('hidden');
  aktif();
}
function closeDrawers() {
  for (const k of ['settings', 'tutorial', 'backdrop']) el[k].classList.add('hidden');
}

// ---------- unduh video ----------
let rec = null;

// detik video yang akan jadi (untuk perkiraan ukuran file)
function durasiVideo() {
  const id = app.menuOpen ? 'c' : app.cur;
  if (id !== 'c') return app.modes[id].duration / (app.speed || 1) + 0.8;
  return app.modes.c.waktu().total + 0.8;
}

function setRasio(v) {
  studio.rasio = v; simpan('rasio', v); segs.segRasio(v);
  aturBingkai(); app.modes[app.cur]?.resize();
}
const segarWatermark = () => { ID('wmText').value = opts.wm; };

function mintaVideo() {
  if (!app.model || app.exporting) return;
  editor?.tutup(false);
  closeDrawers();
  setPlaying(false);
  openExportDialog({ detik: durasiVideo(), onRatio: setRasio, onWatermark: segarWatermark, onStart: exportRun });
}

async function exportRun() {
  if (!app.model || app.exporting) return;
  const id = app.menuOpen ? 'c' : app.cur;
  if (!exportSupported()) return recordRun(id);
  closeMenu(id);
  if (!(await activate(id, { restart: true }))) return;
  const mode = app.modes[id], sinema = id === 'c';
  const source = sinema ? el.cine : id === 1 ? el.map2d : app.host.renderer.domElement;
  const res = resAktif(), size = ukuranVideo(res.p);
  let cancelled = false;
  const layar = renderScreen({ size, res, musik: !!studio.musik, onCancel: () => { cancelled = true; } });
  app.exporting = true; app.busy = true; setPlaying(false);
  try {
    layar.stage('peta');
    if (sinema) {
      await muatGlobe();
      mode.setExport(size);
    } else {
      // kanvas sumber dibuat sepadat video, lalu dipotong tengah sesuai rasio
      app.exportScale = Math.max(size.W / source.clientWidth, size.H / source.clientHeight);
      mode.resize();
      mode.busy ??= () => false;
    }
    const hasil = await exportVideo({
      mode, source, size, bitrate: res.bitrate, speed: sinema ? 1 : app.speed, tail: sinema ? 0.8 : 4,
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
      getAttribution: () => app.credits().join(' · '),
      onStage: layar.stage,
      onProgress: layar.progress,
      isCancelled: () => cancelled,
    });
    if (hasil) {
      showVideo(hasil.blob, hasil.ext, Math.min(hasil.W, hasil.H) + 'p');
      if (hasil.bisu) toast('Browser ini tidak bisa memasukkan musik; video dibuat tanpa suara.', 7000);
    }
  } catch (e) {
    console.error(e);
    toast(`Gagal membuat video ${res.p}p: ${e?.message || e}. Coba resolusi lebih rendah.`, 8000);
  } finally {
    app.exporting = false; app.busy = false; app.exportScale = 0;
    if (sinema) mode.setExport(null); else mode.resize();
    layar.close();
  }
}

// cadangan untuk browser tanpa WebCodecs: rekam real-time
async function recordRun(id) {
  if (!recordingSupported()) return toast('Browser ini belum mendukung rekam video. Coba Chrome atau Safari terbaru.', 6000);
  closeMenu(id);
  if (!(await activate(id, { restart: true }))) return;
  const source = id === 'c' ? el.cine : id === 1 ? el.map2d : app.host.renderer.domElement;
  const res = resAktif();
  try {
    app.exporting = true;
    rec = createRecorder({
      source,
      size: ukuranVideo(res.p),
      bitrate: res.bitrate,
      getHud: () => app.modes[app.cur].hud(),
      getAttribution: () => app.credits().join(' · '),
      onDone: (blob, ext) => { rec = null; app.exporting = false; showVideo(blob, ext, res.p + 'p'); if (ext !== 'mp4') toast('Browser ini cuma bisa merekam WebM. Buka di Chrome atau Safari terbaru untuk MP4.', 9000); },
      onFail: (e) => { rec = null; app.exporting = false; toast('Rekam gagal: ' + (e?.message || e), 6000); },
    });
  } catch (e) { app.exporting = false; return toast('Rekam gagal: ' + e.message, 6000); }
  setPlaying(true);
  toast('Merekam real-time. Biarkan sampai selesai.', 3000);
}

function onFinish() {
  app.finished = true;
  setPlaying(false);
  if (rec) { const r = rec; setTimeout(() => r.stop(), 1000); return; }
  const st = app.model.stats, sinema = app.cur === 'c';
  el.finishStats.classList.toggle('hidden', sinema); // sinematik sudah menampilkan angkanya di kanvas
  el.finishBig.textContent = group(st.totalKm) + ' km';
  el.finishGrid.innerHTML = '';
  for (const [b, t] of [[st.nTrips, 'perjalanan'], [st.activeDays, 'hari aktif'], [fmtKm(st.longestKm) + ' km', 'terpanjang'], [jumlahKota(app.model), 'kota']]) {
    const d = document.createElement('div');
    d.innerHTML = `<b>${b}</b>${t}`;
    el.finishGrid.appendChild(d);
  }
  el.controls.classList.add('hidden');
  el.finish.classList.remove('hidden');
}

// ---------- loop ----------
let last = performance.now(), lastHud = '', lastScrub = -1;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!el.settings.classList.contains('hidden')) gambarPratinjau(now / 1000);
  if (app.busy) return;
  if (app.menuOpen) { app.modes.c.renderIdle(now / 1000); return; }
  const mode = app.modes[app.cur];
  if (!mode || !app.model) return;
  const fin = app.playing && mode.update(dt * app.speed);
  mode.render(dt);
  editor?.sync();
  rec?.frame();
  if (fin && !app.finished) onFinish();

  const h = mode.hud();
  const key = h.title + '|' + h.sub;
  if (key !== lastHud) { lastHud = key; el.hudTitle.textContent = h.title; el.hudSub.textContent = h.sub; }
  if (!app.scrubbing) {
    const v = Math.round((mode.s / mode.duration) * 1000);
    if (v !== lastScrub) { lastScrub = v; el.scrub.value = v; el.scrub.style.setProperty('--p', v / 10 + '%'); }
  }
}

const labelSpeed = () => {
  el.btnSpeed.textContent = app.cur === 1 && studio.durasi ? studio.durasi + 'd' : String(app.speed).replace('.', ',') + '×';
};

function sembunyikanSelesai() {
  app.finished = false;
  el.finish.classList.add('hidden');
  el.controls.classList.remove('hidden');
}

// ---------- event ----------
function bindSettings() {
  const replan = () => { if (app.model) app.modes.c.plan(); };
  const halaman = (v) => { $$('[data-page]').forEach((p) => p.classList.toggle('hidden', p.dataset.page !== v)); $('.drawer-body', el.settings).scrollTop = 0; };
  seg('segTab', 'garis', halaman);
  halaman('garis');
  seg('segPeta', app.basemap, (v) => {
    app.basemap = v; simpan('peta', v); app.chainIdx = 0;
    buildLayers2d(); buang3D(); replan(); muatGlobe();
  });
  const repaint = () => {
    saveStyle();
    if (app.model) { paint(app.model); buang3D(); }
  };
  initPengaturan({ seg, repaint, replan, sensorUlang, lihatOutro, gantiFile: () => el.fileInput.click() });
  seg('segGlobe', opts.globe, (v) => { setOpt('globe', v); replan(); });
  seg('segKamera', app.camMode, (v) => { app.camMode = v; const m = app.modes[1]; m.snap = true; if (m.manual) m.recenter(); });
  seg('segKendaraan', opts.kendaraan, (v) => setOpt('kendaraan', v));
  seg('segDaerah', opts.daerah, (v) => { setOpt('daerah', v); if (v === 'nyala' && app.model) fetchAreas(app.model); if (v === 'mati' && app.model) el.areaNote.classList.add('hidden'); });
  ID('btnHapus').onclick = async () => {
    await clearTrip();
    try { localStorage.removeItem('areas-v1'); } catch { /* diblokir */ }
    location.reload();
  };

  ID('judul').value = opts.judul;
  ID('judul').addEventListener('input', (e) => setOpt('judul', e.target.value.trim()));
  studio.rasio = ingat('rasio', 'layar');
  studio.durasi = +ingat('durasi', '0') || 0;
  seg('segRasio', studio.rasio, setRasio);
  segarWatermark();
  ID('wmText').addEventListener('input', (e) => setOpt('wm', e.target.value.trim()));
  seg('segPendar', opts.pendar, (v) => setOpt('pendar', v));
  seg('segDurasi', studio.durasi, (v) => {
    studio.durasi = +v; simpan('durasi', v); replan();
    if (app.cur === 1) { app.speed = studio.durasi ? app.modes[1].duration / studio.durasi : 1; labelSpeed(); }
  });
  ID('foto').onchange = async (e) => {
    try {
      studio.foto = await loadPhotos([...e.target.files]);
      const m = app.model, n = m ? studio.foto.filter((p) => p.T >= m.t0 && p.T <= m.t1).length : 0;
      toast(`${n} dari ${e.target.files.length} foto cocok dengan waktu perjalanan.`, 6000);
    } catch (err) { toast('Foto gagal dibaca: ' + err.message, 6000); }
  };
  ID('musik').onchange = (e) => {
    studio.musik = e.target.files[0] || null;
    if (studio.musik) toast('Musik masuk ke video yang diunduh.');
  };

  const terapkan = async (dari, sampai) => {
    if (!app.fullDs) return toast('Muat file dulu.');
    const ds = filterDs(app.fullDs, dari, sampai);
    if (!ds.trips.length) return toast('Tidak ada perjalanan di tanggal itu.');
    openMenu(); closeDrawers();
    useDataset(ds, app.label, true);
    await start('c');
  };
  ID('btnSaring').onclick = () => terapkan(ID('dari').value, ID('sampai').value);
  ID('btnSemua').onclick = () => { ID('dari').value = ''; ID('sampai').value = ''; terapkan('', ''); };
}

function bind() {
  bindSettings();
  $$('[data-open]').forEach((b) => b.addEventListener('click', () => openDrawer(b.dataset.open)));
  $$('[data-close]').forEach((b) => b.addEventListener('click', closeDrawers));
  el.backdrop.addEventListener('click', closeDrawers);
  const os = tebakOs();
  seg('segOs', os, (v) => renderTutorial(el.steps, v));
  renderTutorial(el.steps, os);

  seg('modeSwitch', 'c', async (v) => {
    const id = v === 'c' ? 'c' : +v;
    if (id === app.cur) return;
    const ok = await activate(id, { keepTime: true });
    if (ok) setPlaying(true); else segs.modeSwitch(app.cur);
  });
  ID('btnCine').onclick = () => start('c');
  ID('btnExplore').onclick = () => start(1);
  ID('btnContoh').onclick = async () => {
    try {
      const r = await fetch('data/contoh.json');
      if (!r.ok) throw new Error('HTTP ' + r.status);
      useDataset(await r.json(), 'data contoh (fiktif)');
      await start('c');
    } catch (e) { toast('Contoh gagal dimuat: ' + e.message); }
  };
  el.btnPlay.addEventListener('click', () => {
    if (app.finished) { app.modes[app.cur].seekS(0); sembunyikanSelesai(); }
    setPlaying(!app.playing);
  });
  el.btnSpeed.addEventListener('click', () => {
    const daftar = app.cur === 'c' ? [1, 2, 0.5] : [1, 2, 4, 8, 0.5];
    app.speed = daftar[(daftar.indexOf(app.speed) + 1) % daftar.length];
    el.btnSpeed.textContent = String(app.speed).replace('.', ',') + '×';
  });
  ID('btnClose').onclick = openMenu;
  ID('btnToMenu').onclick = openMenu;
  ID('btnReplay').onclick = () => { app.modes[app.cur].seekS(0); sembunyikanSelesai(); setPlaying(true); };
  el.btnRecenter.addEventListener('click', () => app.modes[1].recenter());
  for (const i of ['btnRecord', 'btnDownload', 'btnRecordMenu', 'btnFinishDl']) ID(i).addEventListener('click', mintaVideo);
  for (const i of ['btnLoad', 'btnPick', 'btnPickTut']) ID(i).addEventListener('click', () => el.fileInput.click());
  el.fileInput.addEventListener('change', () => { if (el.fileInput.files[0]) loadFile(el.fileInput.files[0]); el.fileInput.value = ''; });

  const sc = el.scrub;
  sc.addEventListener('pointerdown', () => { app.scrubbing = true; aktif(); });
  for (const ev of ['pointerup', 'pointercancel', 'change']) sc.addEventListener(ev, () => { app.scrubbing = false; aktif(); });
  sc.addEventListener('input', () => {
    const mode = app.modes[app.cur];
    if (!mode) return;
    mode.seekS((sc.value / 1000) * mode.duration);
    sc.style.setProperty('--p', sc.value / 10 + '%');
    if (app.finished && sc.value < 995) sembunyikanSelesai();
  });

  for (const ev of ['pointermove', 'pointerdown', 'wheel']) addEventListener(ev, aktif, { passive: true });
  let dragDepth = 0;
  addEventListener('dragenter', (e) => { e.preventDefault(); dragDepth++; document.body.classList.add('dragging'); });
  addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; document.body.classList.remove('dragging'); } });
  addEventListener('dragover', (e) => e.preventDefault());
  addEventListener('drop', (e) => {
    e.preventDefault(); dragDepth = 0; document.body.classList.remove('dragging');
    const f = e.dataTransfer?.files[0];
    if (f) loadFile(f);
  });

  addEventListener('resize', () => { if (app.exporting) return; aturBingkai(); if (!app.menuOpen) app.modes[app.cur]?.resize(); });
  addEventListener('keydown', (e) => {
    if (document.querySelector('.overlay')) return;
    if (e.key === 'Escape') { if (editor?.aktif) return editor.tutup(); if (!el.backdrop.classList.contains('hidden')) return closeDrawers(); if (!app.menuOpen && !app.busy) openMenu(); return; }
    if (e.target && /input|textarea/i.test(e.target.tagName) && e.target.type !== 'range') return;
    const mode = app.modes[app.cur];
    if (app.menuOpen || app.busy || !mode || editor?.aktif) return;
    aktif();
    if (e.key === ' ') { e.preventDefault(); el.btnPlay.click(); }
    else if (e.key === 'ArrowRight') mode.seekS(mode.s + mode.duration / 40);
    else if (e.key === 'ArrowLeft') mode.seekS(mode.s - mode.duration / 40);
  });
}

// ---------- boot ----------
async function boot() {
  app.modes.c = new Cinema(app);
  app.modes[1] = new Mode1(app);
  if (MODE_3D) {
    for (const [v, t] of [['2', 'Cube'], ['3', 'Warp']]) el.modeSwitch.insertAdjacentHTML('beforeend', `<button data-v="${v}">${t}</button>`);
  }
  setPlaying(false);
  buildLayers2d();
  bind();
  editor = initEditor(app, { setPlaying, bolehEdit: () => app.cur === 'c' && !app.menuOpen && !app.busy && !app.exporting && !!app.model });
  lensify($$('.lens'));
  initLanding();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  muatGlobe();
  requestAnimationFrame(frame);

  let ds = await readTrip();
  const milikSendiri = !!ds && !ds.contoh;
  if (!ds) {
    try {
      const r = await fetch('data/timeline.json', { cache: 'no-cache' });
      if (r.ok) ds = await r.json();
    } catch { /* tidak ada data bawaan */ }
  }
  if (ds?.trips?.length) {
    useDataset(ds, 'data tersimpan');
    if (milikSendiri && app.model) pakaiData(app.model.stats.totalKm);
  }
  else {
    el.menuLead.textContent = 'Ubah Linimasa Google Maps jadi video peta sinematik.';
    el.emptyBox.classList.remove('hidden');
    el.dataNote.textContent = 'belum ada data';
    ID('btnLoad').classList.add('hidden');
  }
  hideLoading();
  if (location.hash === '#tutorial') openDrawer('tutorial');
}
boot();

window.__tt = app; // untuk debugging di console
