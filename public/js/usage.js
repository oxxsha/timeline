// Penghitung "sudah digunakan x kali": naik tiap video diunduh.
// Angka global datang dari /api/stats (butuh Redis, lihat README). Kalau belum disetel, yang tampil hanya hitungan perangkat ini.
import { ambilStat, kirimStat } from './api.js';

const KEY = 'tt-unduh';
const dengar = new Set();
const lokal = () => { try { return +localStorage.getItem(KEY) || 0; } catch { return 0; } };
const state = { total: null, orang: null, km: null, lokal: lokal() };

const kabari = () => dengar.forEach((f) => f(state));
export function onUsage(f) { dengar.add(f); f(state); }

function terima(hasil) {
  if (!hasil) return null;
  Object.assign(state, { total: hasil.unduhan, orang: hasil.orang, km: hasil.km });
  kabari();
  return hasil;
}

// satu browser dihitung satu orang; km hanya dikirim selisih tambahannya, jadi muat ulang tidak menggandakan
export async function pakaiData(totalKm) {
  let lama = null;
  try { lama = localStorage.getItem('tt-km'); } catch { return; }
  const km = Math.round(totalKm), tambah = Math.max(0, km - (+lama || 0));
  if (lama !== null && !tambah) return;
  const hasil = terima(await kirimStat({ aksi: 'pakai', baru: lama === null, km: tambah }));
  if (hasil?.tercatat) try { localStorage.setItem('tt-km', km); } catch { /* penuh */ }
}

export const loadUsage = async () => terima(await ambilStat());
export function addDownload() {
  state.lokal = lokal() + 1;
  try { localStorage.setItem(KEY, state.lokal); } catch { /* penuh */ }
  kabari();
  return kirimStat({ aksi: 'unduh' }).then(terima);
}
