// Penghitung "sudah digunakan x kali": naik tiap video diunduh.
// Angka global datang dari /api/count (butuh Redis, lihat README). Kalau belum disetel, yang tampil hanya hitungan perangkat ini.
const KEY = 'tt-unduh';
const dengar = new Set();
const lokal = () => { try { return +localStorage.getItem(KEY) || 0; } catch { return 0; } };
const state = { total: null, lokal: lokal() };

const kabari = () => dengar.forEach((f) => f(state));
export function onUsage(f) { dengar.add(f); f(state); }

async function panggil(method) {
  try {
    const r = await fetch('api/count', { method, cache: 'no-store', keepalive: method === 'POST' });
    if (!r.ok) return;
    const { total } = await r.json();
    if (Number.isFinite(total)) { state.total = total; kabari(); }
  } catch { /* offline / tanpa backend */ }
}

export const loadUsage = () => panggil('GET');
export function addDownload() {
  state.lokal = lokal() + 1;
  try { localStorage.setItem(KEY, state.lokal); } catch { /* penuh */ }
  kabari();
  return panggil('POST');
}
