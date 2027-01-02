// Satu endpoint untuk semua angka bersama.
// GET  -> { aktif, reaksi: { globe, gunung, api }, unduhan, orang, km, video }
// POST { aksi: 'reaksi', jenis, n } | { aksi: 'unduh' } | { aksi: 'video' } | { aksi: 'pakai', baru, km }
// Balasan POST sama dengan GET, ditambah { tercatat }. Yang disimpan hanya angka dan hash IP berumur pendek.
import { createHash } from 'node:crypto';
import { redisDariEnv } from './_lib/redis.js';

// kunci lama dipertahankan supaya hitungan yang sudah ada tidak hilang
const KUNCI_REAKSI = { globe: 'tt:reaksi', gunung: 'tt:reaksi:gunung', api: 'tt:reaksi:api' };
const KUNCI = [...Object.values(KUNCI_REAKSI), 'tt:unduhan', 'tt:orang', 'tt:km', 'tt:video'];
const bulat = (v, maks) => Math.min(maks, Math.max(0, Math.round(Number(v)) || 0));

// tiap aksi: jeda per IP (milidetik) dan perintah Redis yang dijalankan
const AKSI = {
  reaksi: (b) => {
    const n = bulat(b.n, 40);
    if (!Object.hasOwn(KUNCI_REAKSI, b.jenis) || !n) return null;
    return { jeda: 900, nama: `reaksi:${b.jenis}`, tulis: [['INCRBY', KUNCI_REAKSI[b.jenis], String(n)]] };
  },
  unduh: () => ({ jeda: 20000, nama: 'unduh', tulis: [['INCR', 'tt:unduhan']] }),
  video: () => ({ jeda: 20000, nama: 'video', tulis: [['INCR', 'tt:video']] }),
  pakai: (b) => {
    if (typeof b.km !== 'number') return null;
    const tulis = [['INCRBY', 'tt:km', String(bulat(b.km, 1_000_000))]];
    if (b.baru === true) tulis.push(['INCR', 'tt:orang']);
    return { jeda: 20000, nama: 'pakai', tulis };
  },
};

export function buatHandler(ambilRedis = redisDariEnv) {
  return async function handler(req, res) {
    const kirim = (kode, isi) => {
      res.statusCode = kode;
      res.setHeader('content-type', 'application/json; charset=utf-8');
      res.setHeader('cache-control', 'no-store');
      res.end(JSON.stringify(isi));
    };
    if (req.method !== 'GET' && req.method !== 'POST') return kirim(405, { aktif: false });
    // tolak kiriman dari situs lain
    const asal = req.headers['sec-fetch-site'];
    if (req.method === 'POST' && asal && asal !== 'same-origin') return kirim(403, { aktif: false });

    let kerja = null;
    if (req.method === 'POST') {
      let b;
      try { b = req.body; } catch { b = null; } // Vercel melempar error kalau JSON rusak
      if (b && typeof b === 'object' && Object.hasOwn(AKSI, b.aksi)) kerja = AKSI[b.aksi](b);
      if (!kerja) return kirim(400, { aktif: false });
    }

    const redis = ambilRedis();
    if (!redis) return kirim(200, { aktif: false });
    try {
      let tercatat = false;
      if (kerja) {
        const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();
        const hash = createHash('sha256').update(ip + redis.rahasia).digest('hex').slice(0, 24);
        if ((await redis('SET', `tt:jeda:${kerja.nama}:${hash}`, '1', 'NX', 'PX', String(kerja.jeda))) === 'OK') {
          for (const p of kerja.tulis) await redis(...p);
          tercatat = true;
        }
      }
      const [globe, gunung, api, unduhan, orang, km, video] = (await redis('MGET', ...KUNCI)).map((v) => Number(v) || 0);
      return kirim(200, { aktif: true, reaksi: { globe, gunung, api }, unduhan, orang, km, video, ...(kerja && { tercatat }) });
    } catch (e) {
      console.error(e);
      return kirim(502, { aktif: false });
    }
  };
}

export default buatHandler();
