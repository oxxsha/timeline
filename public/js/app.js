// Time Traveler — orkestrasi: muat data, menu, kontrol pemutaran, pergantian mode, loop render.
import { $, $$, clamp, group, fmtDate, fmtKm } from './util.js';
import { parseTimeline } from './parse-timeline.js';
import { buildModel } from './model.js';
import { TileLayer, SOURCES } from './tiles.js';
import { style, paint, saveStyle } from './colors.js';
import { buildTabs, saveTrip, readTrip } from './panel.js';
import { studio, filterDs, loadPhotos } from './studio.js';
import { opts, setOpt, jumlahKota, judulTuring } from './extras.js';
import { routeText, loadAreas } from './cities.js';
import { Mode1 } from './mode1.js';
import { recordingSupported, createRecorder } from './recorder.js';
import { exportSupported, exportVideo } from './exporter.js';

const el = {
  map2d: $('#map2d'), map3d: $('#map3d'),
  hud: $('#hud'), hudTitle: $('#hudTitle'), hudSub: $('#hudSub'), nowtag: $('#nowtag'),
  controls: $('#controls'), scrub: $('#scrub'), btnPlay: $('#btnPlay'), btnSpeed: $('#btnSpeed'),
  btnClose: $('#btnClose'), btnRecenter: $('#btnRecenter'), modeSwitch: $('#modeSwitch'),
  menu: $('#menu'), menuLead: $('#menuLead'), menuChips: $('#menuChips'), cards: $('#cards'), emptyBox: $('#emptyBox'),
  dataNote: $('#dataNote'), btnBasemap: $('#btnBasemap'), btnCam: $('#btnCam'), btnLoad: $('#btnLoad'), btnRecord: $('#btnRecord'), btnDownload: $('#btnDownload'), btnRecordMenu: $('#btnRecordMenu'), btnPick: $('#btnPick'),
  finish: $('#finish'), finishBig: $('#finishBig'), finishGrid: $('#finishGrid'), btnReplay: $('#btnReplay'), btnToMenu: $('#btnToMenu'),
  loading: $('#loading'), loadingText: $('#loadingText'), toast: $('#toast'), attrib: $('#attrib'), fileInput: $('#fileInput'),
};

export const app = {
  el, model: null, modes: {}, cur: null, playing: false, speed: 1, attract: true, menuOpen: true, finished: false,
  host: null, layers2d: { base: null, labels: null, detail: null }, sat: null, satLike: true, basemap: 'sat', chainIdx: 0, camMode: 'all',
  scrubbing: false, busy: false,
  toast, onManualCam(v) { el.btnRecenter.classList.toggle('hidden', !v); },
};

const SPEEDS = [1, 2, 4, 8, 0.5];
let rec = null;
const ICON_PAUSE = '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><rect x="5" y="3.5" width="5" height="17" rx="1.3"/><rect x="14" y="3.5" width="5" height="17" rx="1.3"/></svg>';
const ICON_PLAY = '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M7 4.2v15.6a.9.9 0 0 0 1.4.8l12-7.8a.9.9 0 0 0 0-1.6l-12-7.8A.9.9 0 0 0 7 4.2z"/></svg>';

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
  el.loading.classList.toggle('mini', mini);
  el.loading.classList.remove('off', 'hidden');
}
function hideLoading() {
  el.loading.classList.add('off');
}

// ---------- peta dasar 2D (rantai fallback otomatis) ----------
const CHAINS = {
  sat: [SOURCES.eox, SOURCES.esri, SOURCES.cartoDark, null],
  dark: [SOURCES.cartoDark, null],
  none: [null],
};
const BASEMAP_LABEL = { sat: 'Satelit', dark: 'Gelap', none: 'Polos' };
function buildLayers2d() {
  const chain = CHAINS[app.basemap];
  const src = chain[Math.min(app.chainIdx, chain.length - 1)];
  app.sat = src;
  app.satLike = src === SOURCES.eox || src === SOURCES.esri;
  if (src) {
    const L = new TileLayer(src, { cors: true });
    L.onFail = () => {
      if (app.chainIdx < chain.length - 1) {
        app.chainIdx++;
        toast(src === SOURCES.eox ? 'Tile Sentinel-2 tidak bisa dimuat, pakai citra Esri.' : 'Peta satelit tidak bisa dimuat, pakai peta gelap.');
        buildLayers2d();
      }
    };
    app.layers2d.base = L;
  } else app.layers2d.base = null;
  app.layers2d.labels = null; // diganti label kota yang dilewati (cities.js)
  // citra Esri hanya sebagai detail tambahan saat zoom dekat (EOX berhenti di zoom 14)
  app.layers2d.detail = src === SOURCES.eox ? new TileLayer(SOURCES.esri, { cors: true }) : null;
  el.attrib.textContent = [src && src.attribution, app.layers2d.detail && SOURCES.esri.attribution, app.layers2d.labels && SOURCES.cartoLabels.attribution].filter(Boolean).join(' · ');
  el.btnBasemap.textContent = 'Peta: ' + BASEMAP_LABEL[app.basemap];
}
// urutan sumber untuk tekstur 3D, mulai dari yang sedang dipakai 2D
app.groundSources = () => {
  const chain = CHAINS[app.basemap].filter(Boolean);
  const i = Math.max(0, chain.indexOf(app.sat));
  return chain.slice(i);
};

// ---------- data ----------
function fetchAreas(model) {
  app.areas = loadAreas(model, (i, n) => { el.loadingText.textContent = `Mencari nama daerah ${i}/${n}`; }).then((ok) => {
    if (!ok) toast('Sebagian nama daerah gagal dimuat. Muat ulang untuk melanjutkan.');
  });
}

async function useDataset(ds, label, tersaring = false) {
  if (!tersaring) { app.fullDs = ds; app.label = label; }
  if (app.model) app.model.cancelled = true;
  for (const id of [2, 3]) {
    const m = app.modes[id];
    if (m) { m.leave(); if (m.dispose) m.dispose(); delete app.modes[id]; }
  }
  app.model = buildModel(ds);
  paint(app.model);
  const m = app.model, st = m.stats;
  if (!app.modes[1]) app.modes[1] = new Mode1(app);
  app.modes[1].setModel(m);

  el.menuLead.textContent = `${fmtDate(m.t0, m.tz)} – ${fmtDate(m.t1, m.tz)}`;
  el.menuChips.innerHTML = '';
  const chip = (b, t) => { const s = document.createElement('span'); s.className = 'chip'; s.innerHTML = `<b>${b}</b>${t}`; el.menuChips.appendChild(s); };
  chip(st.spanDays, 'hari');
  chip(st.nTrips, 'perjalanan');
  chip(group(st.totalKm), 'km');
  chip(st.activeDays, 'hari aktif');
  chip(st.nPlaces, 'tempat');
  el.dataNote.textContent = label;
  el.emptyBox.classList.add('hidden');
  el.cards.classList.remove('disabled');
  app.finished = false;

  if (ds.contoh) return;

  // semua nama daerah dimuat sekarang, jadi mode & unduhan tidak menunggu lagi
  showLoading('Mencari nama daerah…');
  fetchAreas(app.model);
  const skip = document.createElement('button');
  skip.className = 'ghost'; skip.textContent = 'Lewati';
  el.loading.appendChild(skip);
  await Promise.race([app.areas, new Promise((r) => { skip.onclick = r; })]);
  skip.remove();
  hideLoading();
}

async function loadBundled() {
  try {
    const r = await fetch('data/timeline.json', { cache: 'no-cache' });
    if (!r.ok) return null;
    return await r.json();
  } catch { return null; }
}

async function loadFile(file) {
  showLoading('Membaca ' + file.name + '…');
  await new Promise((r) => setTimeout(r, 40));
  try {
    const ds = parseTimeline(JSON.parse(await file.text()));
    if (!ds.trips.length) throw new Error('tidak ada perjalanan (activity) di file ini');
    saveTrip(ds);
    await useDataset(ds, 'file: ' + file.name + ' (diproses lokal)');
    await openMenu();
    toast(`${ds.trips.length} perjalanan dimuat dari ${file.name}`);
  } catch (e) {
    console.error(e);
    toast('Gagal membaca file: ' + e.message, 6000);
  }
  hideLoading();
}

// ---------- mode ----------
async function getMode(id) {
  if (app.modes[id]) return app.modes[id];
  try {
    showLoading('Memuat three.js…', true);
    if (!app.host) {
      const { createHost } = await import('./three-host.js');
      app.host = await createHost(app);
    }
    const mod = await import(id === 2 ? './mode2.js' : './mode3.js');
    const mode = new (id === 2 ? mod.Mode2 : mod.Mode3)(app, app.host);
    showLoading('Menyiapkan scene 3D…', true);
    await new Promise((r) => setTimeout(r, 30));
    await mode.init(app.model);
    app.modes[id] = mode;
    return mode;
  } catch (e) {
    console.error(e);
    toast('Mode 3D gagal dimuat: ' + (e && e.message ? e.message : e), 7000);
    return null;
  } finally {
    hideLoading();
  }
}

async function activate(id, { keepTime = false, restart = false } = {}) {
  if (app.busy || !app.model) return false;
  app.busy = true;
  try {
    const prev = app.modes[app.cur];
    const T = keepTime && prev ? prev.getT() : null;
    const mode = await getMode(id);
    if (!mode) return false;
    if (prev && prev !== mode) prev.leave();
    app.cur = id;
    el.map2d.classList.toggle('hidden', id !== 1);
    el.map3d.classList.toggle('hidden', id === 1);
    el.nowtag.classList.add('hidden');
    mode.enter();
    if (T != null) mode.seekT(T);
    else if (restart) mode.seekS(0);
    $$('button', el.modeSwitch).forEach((b) => b.classList.toggle('on', +b.dataset.mode === id));
    app.finished = false;
    el.finish.classList.add('hidden');
    app.onManualCam(id === 1 && app.modes[1].manual);
    return true;
  } finally {
    app.busy = false;
  }
}

async function startMode(id) {
  if (!app.model) return;
  app.attract = false;
  const ok = await activate(id, { restart: true });
  if (!ok) { app.attract = true; return; }
  closeMenu();
  setPlaying(true);
}

function closeMenu() {
  app.menuOpen = false;
  el.menu.classList.add('hidden');
  el.hud.classList.remove('hidden');
  el.controls.classList.remove('hidden');
  el.btnDownload.classList.remove('hidden');
  document.getElementById('btnWarna').classList.remove('hidden');
}

async function openMenu() {
  for (const id of ['btnWarna', 'panelWarna', 'panelTitik']) document.getElementById(id).classList.add('hidden');
  app.menuOpen = true; app.attract = true;
  setPlaying(false);
  el.menu.classList.remove('hidden');
  el.hud.classList.add('hidden');
  el.controls.classList.add('hidden');
  el.btnDownload.classList.add('hidden');
  el.finish.classList.add('hidden');
  el.nowtag.classList.add('hidden');
  el.btnRecenter.classList.add('hidden');
  if (app.cur !== 1) await activate(1);
  else { app.finished = false; }
}

function setPlaying(v) {
  app.playing = v;
  el.btnPlay.innerHTML = v ? ICON_PAUSE : ICON_PLAY;
  el.btnPlay.setAttribute('aria-label', v ? 'Jeda' : 'Putar');
}

// kredit peta ringkas satu baris untuk video (teks lengkap tetap tampil di layar)
function videoCredit() {
  const maps = { sat: 'EOX, Esri, ', dark: 'CARTO, ', none: '' }[app.basemap];
  return `© oxsha · ${maps}OSM`;
}

// ---------- unduh video (ekspor cepat; cadangan: rekam real-time) ----------
let exporting = false;
async function exportRun() {
  if (!app.model || exporting) return;
  if (!exportSupported()) return recordRun();
  const id = app.cur || 1;
  app.attract = false;
  if (!(await activate(id, { restart: true }))) { app.attract = app.menuOpen; return; }
  const mode = app.modes[id];
  const source = id === 1 ? el.map2d : app.host.renderer.domElement;
  const box = document.createElement('section');
  box.className = 'overlay soft';
  box.innerHTML = `<div class="finish-card"><div class="kicker">Membuat video</div><div class="big" id="expPct">0%</div>
    <p style="opacity:.7;font-size:13px;margin:6px 0 16px">Biarkan halaman ini tetap terbuka.</p>
    <div class="btns"><button class="ghost" type="button">Batal</button></div></div>`;
  let cancelled = false;
  box.querySelector('button').addEventListener('click', () => { cancelled = true; });
  document.body.appendChild(box);
  const pct = box.querySelector('#expPct');
  exporting = true; app.busy = true; setPlaying(false);
  app.exportScale = Math.max(1, 1080 / source.clientWidth); // render asli 1080 px
  mode.resize();
  try {
    const res = await exportVideo({
      mode, source, speed: pakaiDurasi(),
      getHud: (selesai) => {
        const st = app.model.stats;
        return {
          ...mode.hud(), route: routeText(app.model, mode.getT()),
          end: selesai && {
            judul: judulTuring(app.model),
            rows: [[group(st.totalKm) + ' km', 'total jarak'], [String(jumlahKota(app.model)), 'kota dilewati'],
              [fmtKm(st.longestKm) + ' km', 'perjalanan terjauh'], [String(st.activeDays), 'hari aktif']],
          },
        };
      },
      getAttribution: videoCredit,
      layers: () => (id === 1 ? [app.layers2d.base, app.layers2d.detail, app.layers2d.labels] : []),
      onProgress: (p) => { pct.textContent = Math.round(p * 100) + '%'; },
      isCancelled: () => cancelled,
    });
    if (res) { showVideo(res.blob, res.ext); if (res.bisu) toast('Browser ini tidak bisa memasukkan musik; video dibuat tanpa suara.', 7000); }
  } catch (e) {
    console.error(e);
    toast('Gagal membuat video: ' + (e && e.message ? e.message : e), 7000);
  } finally {
    app.exportScale = 0; mode.resize();
    box.remove(); exporting = false; app.busy = false; app.attract = app.menuOpen;
  }
}

async function recordRun() {
  if (!app.model) return;
  if (!recordingSupported()) { toast('Browser ini belum mendukung rekam video. Coba Chrome terbaru.', 6000); return; }
  const id = app.cur || 1;
  app.attract = false;
  if (!(await activate(id, { restart: true }))) { app.attract = true; return; }
  const source = id === 1 ? el.map2d : app.host.renderer.domElement;
  try {
    rec = createRecorder({
      source,
      getHud: () => app.modes[app.cur].hud(),
      getAttribution: videoCredit,
      onDone: (blob, ext) => { rec = null; showVideo(blob, ext); },
      onFail: (e) => { rec = null; toast('Rekam gagal: ' + (e && e.message ? e.message : e), 6000); },
    });
  } catch (e) { toast('Rekam gagal: ' + e.message, 6000); app.attract = true; return; }
  closeMenu();
  setPlaying(true);
  toast(`Merekam dengan kecepatan ${app.speed < 1 ? '0,5' : app.speed}×. Ketuk ✕ untuk batal.`, 4000);
}

function showVideo(blob, ext) {
  const url = URL.createObjectURL(blob);
  const box = document.createElement('section');
  box.className = 'overlay soft';
  box.innerHTML = `<div class="finish-card"><div class="kicker">Video siap</div>
    <video src="${url}" controls playsinline style="width:100%;max-height:50vh;margin:12px 0;border-radius:14px;background:#000"></video>
    <div class="btns"><a class="primary" download="time-traveler.${ext}" href="${url}" style="text-decoration:none;display:grid;place-items:center;padding:0 18px">Simpan video</a>
    <button class="ghost" type="button">Tutup</button></div></div>`;
  const file = new File([blob], `touring.${ext}`, { type: blob.type });
  if (navigator.canShare?.({ files: [file] })) {
    const bagi = document.createElement('button');
    bagi.className = 'ghost'; bagi.textContent = 'Bagikan';
    bagi.onclick = () => navigator.share({ files: [file] }).catch(() => {});
    box.querySelector('.btns').appendChild(bagi);
  }
  box.querySelector('button').addEventListener('click', () => { box.remove(); URL.revokeObjectURL(url); if (!app.menuOpen && app.finished) el.finish.classList.remove('hidden'); });
  document.body.appendChild(box);
}

function onFinish() {
  app.finished = true;
  setPlaying(false);
  if (rec) { const r = rec; setTimeout(() => r.stop(), 1200); return; }
  const st = app.model.stats;
  el.finishBig.textContent = group(st.totalKm) + ' km';
  el.finishGrid.innerHTML = '';
  for (const [b, t] of [[st.nTrips, 'perjalanan'], [st.activeDays, 'hari aktif'], [fmtKm(st.longestKm) + ' km', 'terpanjang'], [jumlahKota(app.model), 'kota']]) {
    const d = document.createElement('div');
    d.innerHTML = `<b>${b}</b>${t}`;
    el.finishGrid.appendChild(d);
  }
  el.finish.classList.remove('hidden');
}

// ---------- loop ----------
let last = performance.now(), lastHud = '', lastScrub = -1;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const mode = app.modes[app.cur];
  if (!mode || app.busy) return;

  let fin = false;
  if (app.attract) {
    if (mode.update(dt * 2.5)) mode.seekS(0);
  } else if (app.playing) {
    fin = mode.update(dt * app.speed);
  }
  mode.render(dt);
  if (rec && app.menuOpen) { rec.cancel(); rec = null; }
  else if (rec) rec.frame();
  if (fin && !app.finished) onFinish();

  if (!app.menuOpen) {
    const h = mode.hud();
    const key = h.title + '|' + h.sub;
    if (key !== lastHud) { lastHud = key; el.hudTitle.textContent = h.title; el.hudSub.textContent = h.sub; }
    if (!app.scrubbing) {
      const v = Math.round((mode.s / mode.duration) * 1000);
      if (v !== lastScrub) { lastScrub = v; el.scrub.value = v; el.scrub.style.setProperty('--p', v / 10 + '%'); }
    }
  }
}

// ---------- event ----------
function pakaiDurasi() {
  if (studio.durasi && app.modes[1]) {
    app.speed = app.modes[1].duration / studio.durasi;
    el.btnSpeed.textContent = studio.durasi + 'd';
  }
  return app.speed;
}

function bindStudio() {
  const box = document.createElement('div');
  box.style.cssText = 'display:flex;flex-direction:column;gap:8px;padding:8px 4px';
  box.innerHTML = `
    <label>Ukuran video <select data-k="rasio"><option value="layar">Ikut layar</option><option value="9:16">9:16 story</option><option value="1:1">1:1 feed</option></select></label>
    <label>Durasi <select data-k="durasi"><option value="0">Manual</option><option value="15">15 detik</option><option value="30">30 detik</option><option value="60">60 detik</option></select></label>
    <label>Dari <input type="date" data-k="dari"></label>
    <label>Sampai <input type="date" data-k="sampai"></label>
    <button data-k="saring">Terapkan tanggal</button>
    <label>Foto <input type="file" accept="image/*" multiple data-k="foto" style="width:180px"></label>
    <label>Musik <input type="file" accept="audio/*" data-k="musik" style="width:180px"></label>`;
  for (const x of box.querySelectorAll('select, input, button')) x.style.cssText += ';padding:8px;border-radius:10px;border:0;background:rgba(0,0,0,.4);color:#fff';
  const q = (k) => box.querySelector(`[data-k="${k}"]`);
  q('rasio').onchange = (e) => { studio.rasio = e.target.value; };
  q('durasi').onchange = (e) => {
    studio.durasi = +e.target.value;
    if (!studio.durasi) { app.speed = 1; el.btnSpeed.textContent = '1×'; }
    pakaiDurasi();
  };
  q('saring').onclick = async () => {
    if (!app.fullDs) return;
    const ds = filterDs(app.fullDs, q('dari').value, q('sampai').value);
    if (!ds.trips.length) return toast('Tidak ada perjalanan di tanggal itu.');
    document.getElementById('panelTitik').classList.add('hidden');
    await useDataset(ds, app.label, true);
    pakaiDurasi();
    await startMode(1);
  };
  q('foto').onchange = async (e) => {
    try {
      studio.foto = await loadPhotos([...e.target.files]);
      const m = app.model, n = m ? studio.foto.filter((p) => p.T >= m.t0 && p.T <= m.t1).length : 0;
      toast(`${n} dari ${e.target.files.length} foto cocok dengan waktu perjalanan.`, 6000);
    } catch (err) { toast('Foto gagal dibaca: ' + err.message, 6000); }
  };
  q('musik').onchange = (e) => {
    studio.musik = e.target.files[0] || null;
    if (studio.musik) toast('Musik masuk ke video yang diunduh.', 4000);
  };
  const panel = document.getElementById('panelTitik');
  panel.append(box);
  panel.style.maxHeight = '60vh'; panel.style.overflowY = 'auto'; panel.style.width = 'min(320px, 92vw)';
}

function bind() {
  document.getElementById('btnContoh').onclick = async () => {
    try {
      const r = await fetch('data/contoh.json');
      await useDataset(await r.json(), 'data contoh');
      await openMenu();
    } catch (e) { toast('Contoh gagal dimuat: ' + e.message); }
  };
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  bindStudio();
  {
    const panel = document.getElementById('panelTitik');
    const judul = document.createElement('input');
    judul.placeholder = 'Judul perjalanan'; judul.maxLength = 40; judul.value = opts.judul;
    judul.style.cssText = 'padding:12px;border-radius:14px;border:0;background:rgba(0,0,0,.35);color:#fff;font-size:16px';
    judul.oninput = () => setOpt('judul', judul.value.trim());
    judul.onkeydown = (e) => e.stopPropagation(); // spasi tidak memicu putar/jeda
    const v = document.createElement('button');
    v.style.padding = '14px';
    const tulis = () => { v.textContent = 'Kendaraan: ' + (opts.kendaraan === 'mobil' ? 'Mobil' : 'Motor'); };
    v.onclick = () => { setOpt('kendaraan', opts.kendaraan === 'mobil' ? 'motor' : 'mobil'); tulis(); };
    tulis();
    panel.append(v, judul);
  }
  const $id = (i) => document.getElementById(i);
  const label = () => { $id('optPeta').textContent = el.btnBasemap.textContent; $id('optKamera').textContent = el.btnCam.textContent; };
  $id('btnTitik').onclick = () => { label(); $id('panelTitik').classList.toggle('hidden'); $id('panelWarna').classList.add('hidden'); };
  $id('optPeta').onclick = () => { el.btnBasemap.click(); label(); };
  $id('optKamera').onclick = () => { el.btnCam.click(); app.modes[1]?.recenter(); label(); };
  const pick = document.getElementById('warna'), col = document.getElementById('warnaSatu');
  pick.value = style.mode; col.value = style.color;
  const change = async () => {
    style.mode = pick.value; style.color = col.value; saveStyle();
    if (!app.model) return;
    paint(app.model);
    const cur = app.cur, T = cur > 1 && app.modes[cur] ? app.modes[cur].getT() : null;
    for (const id of [2, 3]) if (app.modes[id]) { app.modes[id].leave(); app.modes[id].dispose(); delete app.modes[id]; }
    if (T != null && await activate(cur)) app.modes[cur].seekT(T);
  };
  pick.onchange = change;
  col.onchange = () => { pick.value = 'satu'; change(); };
  document.getElementById('btnWarna').onclick = () => document.getElementById('panelWarna').classList.toggle('hidden');
  $$('.card').forEach((c) => c.addEventListener('click', () => startMode(+c.dataset.mode)));
  $$('button', el.modeSwitch).forEach((b) => b.addEventListener('click', async () => {
    const id = +b.dataset.mode;
    if (id === app.cur) return;
    const ok = await activate(id, { keepTime: true });
    if (ok && !app.finished && !app.playing) setPlaying(true);
  }));
  el.btnPlay.addEventListener('click', () => {
    if (app.finished) { app.modes[app.cur].seekS(0); app.finished = false; el.finish.classList.add('hidden'); }
    setPlaying(!app.playing);
  });
  el.btnSpeed.addEventListener('click', () => {
    app.speed = SPEEDS[(SPEEDS.indexOf(app.speed) + 1) % SPEEDS.length];
    el.btnSpeed.textContent = (app.speed < 1 ? '0,5' : app.speed) + '×';
  });
  el.btnClose.addEventListener('click', openMenu);
  el.btnToMenu.addEventListener('click', openMenu);
  el.btnReplay.addEventListener('click', () => {
    app.modes[app.cur].seekS(0); app.finished = false; el.finish.classList.add('hidden'); setPlaying(true);
  });
  el.btnRecenter.addEventListener('click', () => app.modes[1].recenter());

  const sc = el.scrub;
  sc.addEventListener('pointerdown', () => { app.scrubbing = true; });
  sc.addEventListener('pointerup', () => { app.scrubbing = false; });
  sc.addEventListener('input', () => {
    const mode = app.modes[app.cur];
    if (!mode) return;
    mode.seekS((sc.value / 1000) * mode.duration);
    sc.style.setProperty('--p', sc.value / 10 + '%');
    if (app.finished && sc.value < 995) { app.finished = false; el.finish.classList.add('hidden'); }
  });

  el.btnBasemap.addEventListener('click', () => {
    app.basemap = app.basemap === 'sat' ? 'dark' : app.basemap === 'dark' ? 'none' : 'sat';
    app.chainIdx = 0;
    buildLayers2d();
    // tekstur 3D dibuat ulang saat mode 3D dibuka lagi
    for (const id of [2, 3]) {
      const m = app.modes[id];
      if (m) { if (m.dispose) m.dispose(); delete app.modes[id]; }
    }
  });
  el.btnCam.addEventListener('click', () => {
    app.camMode = app.camMode === 'follow' ? 'all' : 'follow';
    el.btnCam.textContent = 'Kamera: ' + (app.camMode === 'follow' ? 'Ikuti' : 'Semua rute');
    if (app.modes[1]) { app.modes[1].snap = true; if (app.modes[1].manual) app.modes[1].recenter(); }
  });
  el.btnRecord.addEventListener('click', exportRun);
  el.btnRecordMenu.addEventListener('click', exportRun);
  el.btnDownload.addEventListener('click', exportRun);
  el.btnLoad.addEventListener('click', () => el.fileInput.click());
  el.btnPick.addEventListener('click', () => el.fileInput.click());
  el.fileInput.addEventListener('change', () => { if (el.fileInput.files[0]) loadFile(el.fileInput.files[0]); el.fileInput.value = ''; });

  let dragDepth = 0;
  addEventListener('dragenter', (e) => { e.preventDefault(); dragDepth++; document.body.classList.add('dragging'); });
  addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; document.body.classList.remove('dragging'); } });
  addEventListener('dragover', (e) => e.preventDefault());
  addEventListener('drop', (e) => {
    e.preventDefault(); dragDepth = 0; document.body.classList.remove('dragging');
    const f = e.dataTransfer && e.dataTransfer.files[0];
    if (f) loadFile(f);
  });

  addEventListener('resize', () => { const m = app.modes[app.cur]; if (m) m.resize(); });
  addEventListener('keydown', (e) => {
    if (e.target && /input|textarea/i.test(e.target.tagName) && e.target.type !== 'range') return;
    const mode = app.modes[app.cur];
    if (e.key === 'Escape' && !app.menuOpen) openMenu();
    else if (app.menuOpen) return;
    else if (e.key === ' ') { e.preventDefault(); el.btnPlay.click(); }
    else if (e.key === 'ArrowRight' && mode) mode.seekS(mode.s + mode.duration / 40);
    else if (e.key === 'ArrowLeft' && mode) mode.seekS(mode.s - mode.duration / 40);
  });
}

// ---------- boot ----------
async function boot() {
  setPlaying(false);
  bind();
  buildTabs();
  {
    const b = document.createElement('button');
    b.style.padding = '12px';
    const pakai = () => {
      b.textContent = 'Gaya: ' + (opts.gaya === 'sinematik' ? 'Sinematik' : 'Biasa');
      document.body.classList.toggle('sinematik', opts.gaya === 'sinematik');
    };
    b.onclick = () => {
      setOpt('gaya', opts.gaya === 'sinematik' ? 'biasa' : 'sinematik');
      pakai();
      if (opts.gaya === 'sinematik') { // bawaan gaya ini: 9:16, 15 detik
        for (const [k, v] of [['rasio', '9:16'], ['durasi', '15']]) {
          const x = document.querySelector(`[data-k="${k}"]`);
          x.value = v; x.dispatchEvent(new Event('change'));
        }
      }
      if (app.model) { app.modes[1].setModel(app.model); pakaiDurasi(); }
    };
    document.getElementById('optPeta').parentElement.prepend(b);
    pakai();
  }
  buildLayers2d();
  let ds = (await readTrip()) || (await loadBundled());
  if (ds && ds.trips && ds.trips.length) await useDataset(ds, 'data perjalanan');
  else {
    el.menuLead.textContent = 'Perjalananmu dari Google Maps Timeline, diputar ulang.';
    el.emptyBox.classList.remove('hidden');
    el.cards.classList.add('disabled');
    el.dataNote.textContent = 'belum ada data';
    app.model = null;
  }
  if (app.model) await activate(1);
  hideLoading();
  requestAnimationFrame(frame);
}
boot();

// untuk debugging di console
window.__tt = app;
