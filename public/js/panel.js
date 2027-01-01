// Menu bertab, pratinjau rasio, dan penyimpanan data perjalanan di browser.
import { studio } from './studio.js';

function db(mode, run) {
  return new Promise((ok, gagal) => {
    const r = indexedDB.open('timeline', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onerror = () => gagal(r.error);
    r.onsuccess = () => {
      const tx = r.result.transaction('kv', mode), q = run(tx.objectStore('kv'));
      tx.oncomplete = () => { r.result.close(); ok(q.result); };
      tx.onerror = () => gagal(tx.error);
    };
  });
}
export const saveTrip = (ds) => db('readwrite', (s) => s.put(ds, 'ds')).catch((e) => console.warn('[simpan]', e));
export const readTrip = () => db('readonly', (s) => s.get('ds')).catch(() => null);
const clearTrip = () => db('readwrite', (s) => s.delete('ds'));

export function preview() {
  let f = document.getElementById('bingkai');
  if (!f) {
    f = document.createElement('div'); f.id = 'bingkai';
    f.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);pointer-events:none;z-index:1;border:1px dashed #fff;box-shadow:0 0 0 100vmax rgba(0,0,0,.5)';
    document.body.appendChild(f);
  }
  const r = { '9:16': 9 / 16, '1:1': 1 }[studio.rasio];
  const diMenu = !document.getElementById('menu').classList.contains('hidden');
  f.style.display = r && !diMenu ? 'block' : 'none';
  if (!r) return;
  const w = Math.min(innerWidth, innerHeight * r);
  f.style.width = w + 'px'; f.style.height = w / r + 'px';
}

export function buildTabs() {
  const panel = document.getElementById('panelTitik');
  const q = (k) => panel.querySelector(`[data-k="${k}"]`);
  const judul = panel.querySelector('input[placeholder]');
  const kendaraan = [...panel.querySelectorAll('button')].find((b) => b.textContent.startsWith('Kendaraan'));
  const hapus = document.createElement('button');
  hapus.textContent = 'Hapus data tersimpan'; hapus.style.padding = '12px';
  hapus.onclick = async () => { await clearTrip(); location.reload(); };
  const isi = {
    Tampilan: [document.getElementById('optPeta'), document.getElementById('optKamera'), kendaraan, hapus],
    Video: [judul, ...['rasio', 'durasi', 'foto', 'musik'].map((k) => q(k).parentElement)],
    Filter: [q('dari').parentElement, q('sampai').parentElement, q('saring')],
  };
  const bar = document.createElement('div');
  bar.style.cssText = 'display:flex;gap:4px';
  const halaman = Object.entries(isi).map(([nama, els]) => {
    const tab = document.createElement('button'), hal = document.createElement('div');
    tab.textContent = nama; tab.style.cssText = 'flex:1;padding:10px';
    hal.style.cssText = 'display:flex;flex-direction:column;gap:8px;padding:10px 4px 4px';
    hal.append(...els.filter(Boolean));
    tab.onclick = () => {
      for (const h of halaman) { h.hal.style.display = h.hal === hal ? 'flex' : 'none'; h.tab.style.background = h.tab === tab ? 'rgba(255,255,255,.22)' : 'transparent'; }
    };
    bar.append(tab);
    return { tab, hal };
  });
  panel.replaceChildren(bar, ...halaman.map((h) => h.hal));
  halaman[0].tab.click();

  for (const k of ['rasio', 'durasi']) {
    const el = q(k);
    el.addEventListener('change', () => { try { localStorage.setItem(k, el.value); } catch { /* penuh */ } preview(); });
    let v = null;
    try { v = localStorage.getItem(k); } catch { /* diblokir */ }
    if (v) { el.value = v; el.dispatchEvent(new Event('change')); }
  }
  addEventListener('resize', preview);
  new MutationObserver(preview).observe(document.getElementById('menu'), { attributes: true });
}
