// Tutorial ambil file Linimasa: langkah + gambar mini layar HP.
const LANGKAH = {
  android: {
    file: 'Timeline.json',
    steps: [
      ['Buka Setelan HP', 'Bukan dari dalam Google Maps. Cari aplikasi Setelan / Pengaturan.', 'Setelan', ['Wi-Fi', 'Bluetooth', '*Lokasi', 'Baterai']],
      ['Masuk ke Lokasi → Layanan lokasi', 'Di sebagian HP, menu Linimasa langsung ada di bawah Lokasi.', 'Lokasi', ['Izin aplikasi', '*Layanan lokasi']],
      ['Pilih Linimasa (Timeline)', 'Nama menunya bisa sedikit beda tergantung merek HP.', 'Layanan lokasi', ['Akurasi Lokasi', '*Linimasa', 'Berbagi lokasi']],
      ['Ketuk Ekspor data Linimasa', 'Lalu Lanjutkan. HP bisa minta PIN atau sidik jari.', 'Linimasa', ['*Ekspor data Linimasa', 'Hapus data']],
      ['Simpan filenya', 'Pilih folder Download, ketuk Simpan. Hasilnya Timeline.json.', 'Simpan ke', ['Download', 'Timeline.json', '*Simpan']],
    ],
  },
  iphone: {
    file: 'location-history.json',
    steps: [
      ['Buka Google Maps', 'Ketuk foto profilmu di kanan atas.', 'Google Maps', ['Cari di sini', '*Foto profil']],
      ['Masuk ke Setelan', 'Gulir ke bawah kalau belum kelihatan.', 'Akun', ['Linimasa Anda', 'Peta offline', '*Setelan']],
      ['Pilih Konten pribadi', 'Semua data Linimasa ada di sini.', 'Setelan', ['Notifikasi', '*Konten pribadi', 'Navigasi']],
      ['Ketuk Ekspor data Linimasa', 'Lembar bagikan iOS akan muncul.', 'Konten pribadi', ['*Ekspor data Linimasa', 'Hapus data Linimasa']],
      ['Simpan ke File', 'Hasilnya location-history.json.', 'Bagikan', ['AirDrop', '*Simpan ke File', 'Salin']],
    ],
  },
};

const layar = (judul, baris) => `<div class="mini" aria-hidden="true"><b>${judul}</b>${baris
  .map((r) => (r.startsWith('*') ? `<span class="on">${r.slice(1)}<i></i></span>` : `<span>${r}</span>`)).join('')}</div>`;

export function renderTutorial(box, os) {
  const d = LANGKAH[os];
  box.innerHTML = '<ol class="steps">' + d.steps.map(([judul, ket, kepala, baris], i) =>
    `<li><em>${i + 1}</em><div><h4>${judul}</h4><p>${ket}</p></div>${layar(kepala, baris)}</li>`).join('') +
    `</ol><p class="hint">Terakhir: kembali ke situs ini, ketuk <b>Pilih file</b>, lalu buka <code>${d.file}</code>.</p>`;
}

export const tebakOs = () => (/iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent) ? 'iphone' : 'android');
