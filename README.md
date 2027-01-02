# Time Traveler

Putar ulang perjalananmu dari export **Linimasa Google Maps** (Android `Timeline.json` atau iPhone `location-history.json`).

| Mode | Isi |
|------|-----|
| **Sinematik** | Bola bumi berputar → menukik ke satelit HD → jejak neon tergambar, busur penerbangan, nama kota, odometer km → mundur memperlihatkan semua rute. Video unduhan sama persis dengan layar (9:16, 1:1, atau ukuran layar). |
| **Sinematik v2** (bawaan) | Bumi 3D malam hari: kamera miring dengan cakrawala, relief gunung, lampu kota, jejak neon berpendar, bab "TRIP 01 / 13" per perjalanan jauh, penutup rekap. Butuh WebGL2; kalau tidak ada, otomatis memakai Sinematik klasik. Ganti di Pengaturan → Video. |
| **Jelajah** | Peta interaktif: geser, cubit/zoom, kamera ikuti, pill `+N km`. |
| Space-Time Cube & Time Warp (3D) | Disembunyikan. Aktifkan dengan `MODE_3D = true` di `public/js/app.js`. |

Pintasan keyboard: `Spasi` jeda/putar · `←` `→` mundur/maju · `Esc` beranda.

Tampilan kaca (liquid glass): efek bias di tepi kaca hanya jalan di browser berbasis Chromium; Safari/Firefox memakai kaca buram biasa.

## Pengaturan

| Tab | Isi |
|-----|-----|
| **Garis** | Gaya (solid, putus, titik, tipis, komet), 54 palet warna + Warni/Satu/RGB/Waktu/Gradiasi |
| **Peta** | Satelit/Gelap/Polos, pembuka bola bumi, kamera dan kendaraan mode Jelajah |
| **Video** | Judul di pembuka (opsional, kosong = tidak tampil), outro (Klasik, Rekap angka, Kartu pos, Konstelasi, Kembang api, Kredit film, Ke angkasa) |
| **Privasi** | Sensor rumah / kerja / tempat singgah, radius 100 m – 5 km, buram, nama daerah |
| **Data** | Saring tanggal, ganti file, hapus data |

**Sensor** membuang titik di dalam radius sebelum model dibuat, jadi berlaku untuk video, peta jelajah, label, dan pencarian nama daerah. Pusat area digeser acak per perangkat supaya lingkarannya tidak menunjuk rumah. Ini hanya menyensor tampilan: `data/timeline.json` yang ikut di-deploy tetap berisi lokasi lengkap.

Resolusi, bentuk, durasi, watermark, judul, foto, dan musik ada di lembar **Buat video**.

## Jalankan lokal

```bash
npm install          # memasang three (opsional, lihat catatan three.js)
npm run build        # menyalin three ke public/vendor/three
npm run dev          # http://localhost:5173
```

Tanpa `npm install` pun jalan: three.js akan dimuat dari CDN (jsDelivr/unpkg).

## Penghitung "video sudah dibuat"

Angka di beranda naik setiap kali pengunjung menyimpan atau membagikan video. Butuh satu kali pemasangan:

1. Buka proyek di Vercel, tab **Storage** (atau **Marketplace**), pilih **Upstash** lalu **Redis**, paket gratis.
2. Sambungkan database itu ke proyek ini. Vercel mengisi `KV_REST_API_URL` dan `KV_REST_API_TOKEN` sendiri.
3. **Redeploy**.

Selama belum dipasang, angkanya disembunyikan dan bagian lain situs tetap jalan. Hitungan mulai dari 0.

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

1. Ekspor Linimasa dari HP (langkah lengkap ada di tombol **Tutorial** di situs, atau buka `/#tutorial`).
2. Ubah menjadi file ringkas:

```bash
node scripts/build-data.mjs ~/Downloads/Timeline.json
```

Hasilnya `public/data/timeline.json` (puluhan KB). Yang diambil: rute perjalanan dan kunjungan. Yang dibuang: scan WiFi (MAC address), rekaman aktivitas, dan metadata lain.

Atau tanpa script: buka situsnya, klik **Pilih file Timeline** / **Ganti file** (atau seret file ke halaman).

### Nama tempat (opsional)
`npm run geocode` mencari nama wilayah via OpenStreetMap Nominatim (1 permintaan/detik) dan menyimpannya ke data, sehingga teks di Mode 1 menjadi `Nama Wilayah · Nov 2026`. Perhatian: koordinat titik rutemu dikirim ke nominatim.openstreetmap.org. Tanpa ini, teks memakai `Rumah`, `Kantor`, atau `Perjalanan N`.

## Cara kerja singkat

- `public/js/parse-timeline.js` memetakan `semanticSegments` (activity, visit, timelinePath) + `rawSignals.position` menjadi rute per perjalanan, dibersihkan (buang lonjakan GPS, sederhanakan) dan dikelompokkan menjadi tempat.
- `public/js/model.js` menghaluskan rute (Catmull-Rom centripetal), memproyeksikan ke Web Mercator, dan menyediakan pencarian posisi menurut waktu.
- `public/js/tiles.js` adalah mesin peta tile mini tanpa library (cache, fallback tile induk, penjahit tekstur 3D).
- `cinema.js` (mode sinematik, jalur kamera dihitung di muka), `globe.js` (bola bumi WebGL), `glass.js` (efek kaca).
- `video.js` (pilih resolusi 240p–1440p, layar render, hasil), `counter.js`, `usage.js`, `reaksi.js` + `api.js` → `api/stats.js` (satu endpoint untuk semua angka bersama; tes: `npm test`).
- `planet.js` (globe beranda), `tema.js` (terang/gelap), `efek.js` (lucide, lenis, gsap, rough notation dari CDN), `bintang.js` (langit parallax).
- `editor.js` + `tata.js` (ketuk km / tahun / watermark di mode sinematik: geser, ubah ukuran, mode 1 baris; posisinya tersimpan di perangkat dan ikut ke video).
- Sinematik dan Jelajah memakai canvas 2D. Mode 3D memakai three.js (`mode2.js`, `mode3.js`, perkakas di `three-kit.js`).

### three.js
Versi dipatok ke `0.170.0`. Urutan pemuatan: `public/vendor/three/` (disalin saat build) → jsDelivr → unpkg. Mode 3D hanya dimuat saat dibuka pertama kali.

## Peta dasar & lisensi

| Sumber | Dipakai untuk | Catatan |
|--------|---------------|---------|
| Sentinel-2 cloudless 2024 oleh [EOX](https://s2maps.eu) | satelit jarak jauh + tekstur bola bumi | **CC BY-NC-SA 4.0, non-komersial**, wajib atribusi (sudah tampil di layar) |
| NASA Black Marble 2016 (GIBS) | lampu kota di Sinematik v2 | jika gagal dimuat, diganti pendar di daftar kota |
| Terrain Tiles (AWS Open Data) | relief gunung di Sinematik v2 | jika gagal dimuat, permukaan jadi rata |
| Esri World Imagery | detail HD saat zoom dekat, dan cadangan jika EOX gagal | ikuti ketentuan Esri |
| CARTO (data © OpenStreetMap) | peta gelap | atribusi tampil di layar |

Pilihan peta ada di Pengaturan: Satelit HD, Gelap, Polos. Jika satu sumber gagal dimuat, situs otomatis pindah ke sumber berikutnya.

## Struktur

```
public/            ← di-deploy
  index.html, css/style.css
  js/  app.js  video.js  counter.js  cinema.js  editor.js  tata.js  globe.js  glass.js  tutorial.js  mode1.js  mode2.js  mode3.js  model.js  tiles.js
       three-host.js  three-kit.js  parse-timeline.js  util.js
       palet.js  garis.js  outro.js  sensor.js  pengaturan.js
  data/contoh.json     ← data contoh fiktif untuk tombol "Lihat contoh"
  data/timeline.json   ← data ringkas hasil build-data (opsional)
scripts/  build-data.mjs  geocode.mjs  vendor-three.mjs  serve.mjs
vercel.json  package.json
```
