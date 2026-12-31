# Time Traveler

Putar ulang perjalananmu dari export **Google Maps Timeline** (`Timeline.json`) dalam 3 mode:

| Mode | Isi |
|------|-----|
| **1 · Replay** | Rekaman peta satelit seperti video referensi: jejak neon tergambar satu per satu, odometer km di atas, pill `+N km` di kepala jejak, kontrol ✕ / jeda / kecepatan. Geser & zoom peta dengan mouse/jari. |
| **2 · Space-Time Cube** (three.js) | Peta jadi lantai, **waktu jadi tinggi**. Perjalanan = garis yang naik, kunjungan = pilar (tinggi = lama berdiam). Bidang "sekarang" menyapu ke atas. Seret untuk memutar, roda/cubit untuk zoom. |
| **3 · Time Warp** (three.js) | Kamera sinematik mengejar rutemu. Saat berhenti, waktu melesat: jam berputar, garis kecepatan menyembur, siang dan malam berganti. |

Pintasan keyboard: `Spasi` jeda/putar · `1` `2` `3` ganti mode · `←` `→` mundur/maju · `Esc` menu.

## Jalankan lokal

```bash
npm install          # memasang three (opsional, lihat catatan three.js)
npm run build        # menyalin three ke public/vendor/three
npm run dev          # http://localhost:5173
```

Tanpa `npm install` pun jalan: three.js akan dimuat dari CDN (jsDelivr/unpkg).

## Deploy ke Vercel

**Lewat Vercel CLI** (dari folder ini):

```bash
npm i -g vercel
vercel          # preview
vercel --prod   # produksi
```

**Lewat GitHub:** push folder ini ke repo, lalu *Import Project* di vercel.com. Framework preset: **Other**. Pengaturan lain sudah ada di `vercel.json` (build command `npm run build`, output `public`).

> ### Privasi, baca dulu
> `public/data/timeline.json` berisi **lokasi rumah, kantor, dan seluruh rutemu**. Setelah di-deploy, siapa pun yang punya link bisa membuka file itu. `vercel.json` sudah menambahkan header `noindex` supaya tidak diindeks mesin pencari, tapi itu bukan perlindungan akses.
>
> Pilihan:
> 1. **Hapus** `public/data/timeline.json` sebelum deploy. Situs akan meminta pengunjung menyeret file `Timeline.json` ke halaman. File diproses **di browser** dan tidak diunggah ke mana pun.
> 2. Tetap sertakan datanya, tapi aktifkan perlindungan akses di pengaturan proyek Vercel (Deployment Protection / Password Protection, ketersediaan tergantung plan).
>
> File `Timeline.json` mentah (puluhan MB, berisi data WiFi) **jangan** ikut di-deploy. Script di bawah hanya mengambil koordinat.

## Memperbarui data

1. Export Timeline dari aplikasi Google Maps (Android): *Setelan → Lokasi → Timeline → Ekspor data Timeline*.
2. Ubah menjadi file ringkas:

```bash
node scripts/build-data.mjs ~/Downloads/Timeline.json
```

Hasilnya `public/data/timeline.json` (puluhan KB). Yang diambil: rute perjalanan dan kunjungan. Yang dibuang: scan WiFi (MAC address), rekaman aktivitas, dan metadata lain.

Atau tanpa script: buka situsnya, klik **Muat Timeline.json lain** (atau seret file ke halaman).

### Nama tempat (opsional)
`npm run geocode` mencari nama wilayah via OpenStreetMap Nominatim (1 permintaan/detik) dan menyimpannya ke data, sehingga teks di Mode 1 menjadi `Nama Wilayah · Nov 2026`. Perhatian: koordinat titik rutemu dikirim ke nominatim.openstreetmap.org. Tanpa ini, teks memakai `Rumah`, `Kantor`, atau `Perjalanan N`.

## Cara kerja singkat

- `public/js/parse-timeline.js` memetakan `semanticSegments` (activity, visit, timelinePath) + `rawSignals.position` menjadi rute per perjalanan, dibersihkan (buang lonjakan GPS, sederhanakan) dan dikelompokkan menjadi tempat.
- `public/js/model.js` menghaluskan rute (Catmull-Rom centripetal), memproyeksikan ke Web Mercator, dan menyediakan pencarian posisi menurut waktu.
- `public/js/tiles.js` adalah mesin peta tile mini tanpa library (cache, fallback tile induk, penjahit tekstur 3D).
- Mode 1 memakai canvas 2D. Mode 2 dan 3 memakai three.js (`mode2.js`, `mode3.js`, perkakas di `three-kit.js`).

### three.js
Versi dipatok ke `0.170.0`. Urutan pemuatan: `public/vendor/three/` (disalin saat build) → jsDelivr → unpkg. Mode 3D hanya dimuat saat dibuka pertama kali.

## Peta dasar & lisensi

| Sumber | Dipakai untuk | Catatan |
|--------|---------------|---------|
| Sentinel-2 cloudless 2024 oleh [EOX](https://s2maps.eu) | satelit (seperti video) | **CC BY-NC-SA 4.0, non-komersial**, wajib atribusi (sudah tampil di layar) |
| Esri World Imagery | cadangan otomatis jika EOX gagal | ikuti ketentuan Esri |
| CARTO (data © OpenStreetMap) | label tempat & peta gelap | atribusi tampil di layar |

Tombol **Peta: Satelit** di menu berganti Satelit → Gelap → Polos. Jika satu sumber gagal dimuat, situs otomatis pindah ke sumber berikutnya.

## Struktur

```
public/            ← di-deploy
  index.html, css/style.css
  js/  app.js  mode1.js  mode2.js  mode3.js  model.js  tiles.js
       three-host.js  three-kit.js  parse-timeline.js  util.js
  data/timeline.json   ← data ringkas hasil build-data
scripts/  build-data.mjs  geocode.mjs  vendor-three.mjs  serve.mjs
vercel.json  package.json
```
