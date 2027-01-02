// Tata letak teks video sinematik (km, tahun, watermark): posisi, ukuran, dan mode 1 baris.
// x = titik tengah (pecahan lebar), y = tepi atas blok (pecahan tinggi, null = posisi bawaan), s = skala.
const KEY = 'tata-letak-v1';
const awal = () => ({
  km: { x: 0.5, y: null, s: 1 }, tahun: { x: 0.5, y: null, s: 1 }, info: { x: 0.5, y: null, s: 1 }, wm: { x: 0.5, y: null, s: 1 },
  info1: false, wm1: false, wmTeks: '',
});
export const WM_BAWAAN = '© oxsha';
export const namaWm = () => tata.wmTeks.trim() || WM_BAWAAN;
// batas skala: tidak bisa dikecilkan sampai hilang
export const BATAS = { km: [0.45, 2.2], tahun: [0.65, 2.6], info: [0.5, 1.8], wm: [0.85, 2.2] };

export const tata = awal();
try {
  const simpan = JSON.parse(localStorage.getItem(KEY));
  if (simpan) {
    for (const k of Object.keys(BATAS)) Object.assign(tata[k], simpan[k]);
    tata.info1 = !!simpan.info1; tata.wm1 = !!simpan.wm1;
    tata.wmTeks = String(simpan.wmTeks || '').slice(0, 28);
  }
} catch { /* pakai bawaan */ }

export const simpanTata = () => { try { localStorage.setItem(KEY, JSON.stringify(tata)); } catch { /* penuh */ } };
// posisi dan ukuran kembali ke awal; teks watermark tetap
export function resetTata() { Object.assign(tata, awal(), { wmTeks: tata.wmTeks }); simpanTata(); }
