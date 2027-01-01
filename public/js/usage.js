// Penghitung "sudah digunakan x kali": naik tiap video diunduh.
// Angka global datang dari /api/count (butuh Redis, lihat README). Kalau belum disetel, yang tampil hanya hitungan perangkat ini.
const KEY = 'tt-unduh';
const dengar = new Set();
const lokal = () => { try { return +localStorage.getItem(KEY) || 0; } catch { return 0; } };
const state = { total: null, orang: null, km: null, lokal: lokal() };

const kabari = () => dengar.forEach((f) => f(state));
export function onUsage(f) { dengar.add(f); f(state); }

async function panggil(method, data) {
  try {
    const r = await fetch('api/count', {
      method, cache: 'no-store', keepalive: method === 'POST',
      ...(data && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) }),
    });
    if (!r.ok) return null;
    const hasil = await r.json();
    for (const k of ['total', 'orang', 'km']) if (Number.isFinite(hasil[k])) state[k] = hasil[k];
    kabari();
    return hasil;
  } catch { return null; /* offline / tanpa backend */ }
}

// satu browser dihitung satu orang; km hanya dikirim selisih tambahannya, jadi muat ulang tidak menggandakan
export async function pakaiData(totalKm) {
  let lama = null;
  try { lama = localStorage.getItem('tt-km'); } catch { return; }
  const km = Math.round(totalKm), tambah = Math.max(0, km - (+lama || 0));
  if (lama !== null && !tambah) return;
  const hasil = await panggil('POST', { baru: lama === null, km: tambah });
  if (hasil?.tercatat) try { localStorage.setItem('tt-km', km); } catch { /* penuh */ }
}

export const loadUsage = () => panggil('GET');
export function addDownload() {
  state.lokal = lokal() + 1;
  try { localStorage.setItem(KEY, state.lokal); } catch { /* penuh */ }
  kabari();
  return panggil('POST');
}
