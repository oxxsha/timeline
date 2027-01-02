// Time Traveler — orkestrasi: muat data, beranda, pemutar, pengaturan, unduh video.
import { $, $$, group, fmtDate, fmtKm } from './util.js';
import { parseTimeline } from './parse-timeline.js';
import { buildModel } from './model.js';
import { TileLayer, SOURCES } from './tiles.js';
import { paint, saveStyle } from './colors.js';
import { sensorDs, zonaPeta } from './sensor.js';
import { initPengaturan, ketSensor, gambarPratinjau } from './pengaturan.js';
import { saveTrip, readTrip, clearTrip } from './panel.js';
import { studio, filterDs, loadPhotos, rasioAngka } from './studio.js';
import { opts, setOpt, jumlahKota } from './extras.js';
import { loadAreas } from './cities.js';
import { Cinema } from './cinema.js';
import { Cinema2 } from './cinema2.js';
import { Mode1 } from './mode1.js';
import { initVideo } from './video.js';
import { muatHitungan } from './counter.js';
import { tata, namaWm, simpanTata } from './tata.js';
import { lensify } from './glass.js';
import { pakaiData } from './usage.js';
import { initLanding, landingAktif } from './landing.js';
import { renderTutorial, tebakOs } from './tutorial.js';
import { initEditor } from './editor.js';

// Mode 3D (Space-Time Cube & Time Warp) disembunyikan. Ganti ke true untuk memunculkannya lagi.
const MODE_3D = false;

const ID = (i) => document.getElementById(i);
const el = Object.fromEntries(['cine', 'map2d', 'map3d', 'shade', 'hud', 'hudTitle', 'hudSub', 'nowtag', 'menu', 'menuLead', 'menuChips', 'dataBox', 'emptyBox',
  'dataNote', 'areaNote', 'topbar', 'modeSwitch', 'controls', 'scrub', 'btnPlay', 'btnSpeed', 'btnRecenter', 'attrib', 'backdrop', 'settings', 'tutorial', 'steps',
  'finish', 'finishStats', 'finishBig', 'finishGrid', 'bikin', 'loading', 'loadingText', 'toast', 'fileInput'].map((i) => [i, ID(i)]));

const simpan = (k, v) => { try { localStorage.setItem(k, v); } catch { /* penuh */ } };
const ingat = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };

export const app = {
  el, model: null, modes: {}, cur: 'c', playing: false, speed: 1, menuOpen: true, finished: false,
  host: null, layers2d: { base: null, labels: null, detail: null }, sat: null, satLike: true, basemap: ingat('peta', 'sat'), chainIdx: 0, camMode: 'all',
  scrubbing: false, busy: false, exporting: false,
  toast, onManualCam(v) { el.btnRecenter.classList.toggle('hidden', !v || app.menuOpen); },
  // watermark pilihan pengguna + kredit peta yang singkat (kredit wajib ada sesuai lisensi peta); pendek = satu baris
  credits(globe, pendek = false) {
    const nama = namaWm();
    const peta = app.basemap === 'none' ? '' : !app.satLike ? '© OpenStreetMap, CARTO'
      : app.sat === SOURCES.eox ? (globe ? '© EOX (CC BY-NC-SA)' : '© EOX (CC BY-NC-SA), Esri') : '© Esri, Maxar';
    if (!peta) return [nama];
    return pendek ? [`${nama}  |  ${peta}`] : [nama, peta];
  },
};

const ICON_PAUSE = '<svg viewBox="0 0 24 24" class="fill"><rect x="6" y="5" width="4" height="14" rx="1.4"/><rect x="14" y="5" width="4" height="14" rx="1.4"/></svg>';
const ICON_PLAY = '<svg viewBox="0 0 24 24" class="fill"><path d="M8 5.5v13a1 1 0 0 0 1.5.9l10.5-6.5a1 1 0 0 0 0-1.800L9.500 4.600A1 1 0 0 0 8 5.500z"/></svg>';

let editor = null, video = null;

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
  el.attrib.textContent = app.credits(false).slice(1).join('');
}
// Sinematik v2 (3D) atau klasik; keduanya menempati app.modes.c
const sinema = {};
function pilihSinema(v) {
  sinema.v1 ??= new Cinema(app);
  if (v === 'v2') sinema.v2 ??= new Cinema2(app);
  const baru = v === 'v2' && sinema.v2.didukung ? sinema.v2 : sinema.v1;
  if (v === 'v2' && baru === sinema.v1) toast('Perangkat ini tidak mendukung WebGL2, pakai sinematik klasik.');
  if (app.modes.c === baru) return;
  app.modes.c = baru;
  baru.forced = null; baru.editing = false;
  if (app.model) baru.setModel(app.model);
  muatGlobe();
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
  if (!m.ds.contoh) pakaiData(st.totalKm);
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
  const r = rasioAngka();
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
  if (id === 'c' && !ingat('hint-tata', '') && app.modes.c.bisaEdit !== false) {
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
  landingAktif(false);
  el.topbar.classList.remove('hidden');
  el.controls.classList.remove('hidden');
  el.cine.classList.toggle('hidden', id !== 'c');
  aktif();
}

function openMenu() {
  editor?.tutup(false);
  app.menuOpen = true;
  setPlaying(false);
  video?.batal();
  app.modes[app.cur]?.leave();
  app.cur = 'c';
  el.cine.classList.remove('hidden');
  el.menu.classList.remove('hidden');
  landingAktif(true);
  el.toast.classList.remove('on');
  el.menu.scrollTop = 0;
  muatHitungan();
  for (const k of ['topbar', 'controls', 'finish', 'hud', 'shade', 'attrib', 'nowtag', 'btnRecenter', 'map2d', 'map3d']) el[k].classList.add('hidden');
  document.body.classList.remove('idle');
  aturBingkai();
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
    if (app.playing && !app.menuOpen && !app.scrubbing && el.backdrop.classList.contains('hidden')) document.body.classList.add('idle');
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
  for (const k of ['settings', 'tutorial', 'bikin', 'backdrop']) el[k].classList.add('hidden');
}

function onFinish() {
  app.finished = true;
  setPlaying(false);
  if (video.habis()) return;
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
  video.frame();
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
  ID('btnBuatSet').addEventListener('click', () => { if (!app.model) return toast('Muat file dulu.'); setPlaying(false); video.buka(); });
  seg('segSinema', ingat('sinema', 'v2'), (v) => {
    simpan('sinema', v);
    editor?.tutup(false);
    pilihSinema(v);
    if (!app.menuOpen && app.cur === 'c') { app.modes.c.enter(); sembunyikanSelesai(); app.modes.c.seekS(0); }
  });
  seg('segGlobe', opts.globe, (v) => { setOpt('globe', v); replan(); });
  seg('segKamera', app.camMode, (v) => { app.camMode = v; const m = app.modes[1]; m.snap = true; if (m.manual) m.recenter(); });
  seg('segKendaraan', opts.kendaraan, (v) => setOpt('kendaraan', v));
  for (const [id, k] of [['segLblKota', 'lblKota'], ['segLblGunung', 'lblGunung'], ['segHud', 'hud'], ['segRelief', 'relief'], ['segOutroV2', 'outroV2'], ['segEfek', 'efek']]) seg(id, opts[k], (v) => { setOpt(k, v); repaint(); });
  seg('segDaerah', opts.daerah, (v) => { setOpt('daerah', v); if (v === 'nyala' && app.model) fetchAreas(app.model); if (v === 'mati' && app.model) el.areaNote.classList.add('hidden'); });
  ID('btnHapus').onclick = async () => {
    await clearTrip();
    try { localStorage.removeItem('areas-v1'); } catch { /* diblokir */ }
    location.reload();
  };

  // judul ada di dua tempat (Pengaturan dan Buat video), isinya disamakan
  const kolomJudul = [ID('judul'), ID('judulSet')];
  for (const k of kolomJudul) {
    k.value = opts.judul;
    k.addEventListener('input', () => { setOpt('judul', k.value.trim()); for (const lain of kolomJudul) if (lain !== k) lain.value = k.value; });
  }
  studio.rasio = ingat('rasio', 'layar');
  studio.durasi = +ingat('durasi', '0') || 0;
  seg('segRasio', studio.rasio, (v) => { studio.rasio = v; simpan('rasio', v); aturBingkai(); app.modes[app.cur]?.resize(); });
  studio.fps = +ingat('fps', '30') || 30;
  seg('segFps', studio.fps, (v) => { studio.fps = +v; simpan('fps', v); });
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
  for (const i of ['btnDownload', 'btnRecordMenu', 'btnFinishDl']) ID(i).addEventListener('click', () => { setPlaying(false); video.buka(); });
  const wm = ID('wm');
  wm.value = tata.wmTeks;
  wm.addEventListener('input', () => { tata.wmTeks = wm.value; simpanTata(); });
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
  pilihSinema(ingat('sinema', 'v2'));
  app.modes[1] = new Mode1(app);
  if (MODE_3D) {
    for (const [v, t] of [['2', 'Cube'], ['3', 'Warp']]) el.modeSwitch.insertAdjacentHTML('beforeend', `<button data-v="${v}">${t}</button>`);
  }
  setPlaying(false);
  buildLayers2d();
  bind();
  editor = initEditor(app, {
    setPlaying, onTeks: (t) => { ID('wm').value = t; },
    bolehEdit: () => app.cur === 'c' && app.modes.c.bisaEdit !== false && !app.menuOpen && !app.busy && !app.exporting && !!app.model,
  });
  video = initVideo({
    app, toast, setPlaying, closeMenu, activate, muatGlobe,
    bukaLembar: openDrawer, tutupLembar: closeDrawers,
    ubahBingkai: () => { aturBingkai(); app.modes[app.cur]?.resize(); },
  });
  muatHitungan();
  initLanding();
  lensify($$('.lens'));
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  muatGlobe();
  requestAnimationFrame(frame);

  let ds = await readTrip();
  if (!ds) {
    try {
      const r = await fetch('data/timeline.json', { cache: 'no-cache' });
      if (r.ok) ds = await r.json();
    } catch { /* tidak ada data bawaan */ }
  }
  if (ds?.trips?.length) useDataset(ds, 'data tersimpan');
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
