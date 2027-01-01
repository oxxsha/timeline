// Penghitung pengguna, total km, dan unduhan video (Vercel Function, tanpa dependensi).
// Butuh Redis REST (Upstash): KV_REST_API_URL + KV_REST_API_TOKEN, atau UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN.
// GET -> { total, orang, km }. POST tanpa body = +1 unduhan; POST { baru, km } = catat pengguna. Yang disimpan hanya angka dan hash IP berumur 20 detik.
import { createHash } from 'node:crypto';

const KEY = 'tt:unduhan';

function kirim(res, code, body) {
  res.statusCode = code;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(body));
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') return kirim(res, 405, { error: 'method' });
  // tolak POST dari situs lain
  if (req.method === 'POST' && req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') return kirim(res, 403, { error: 'origin' });

  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return kirim(res, 200, { total: null, orang: null, km: null });

  const redis = async (...cmd) => {
    const r = await fetch(url, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(cmd) });
    if (!r.ok) throw new Error('redis ' + r.status);
    return (await r.json()).result;
  };

  try {
    let tercatat = false;
    if (req.method === 'POST') {
      // satu IP maksimal sekali tiap 20 detik per jenis, supaya angka tidak gampang digelembungkan
      const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();
      const hash = createHash('sha256').update(ip + token).digest('hex').slice(0, 24);
      const pakai = typeof req.body?.km === 'number';
      if ((await redis('SET', `tt:ip:${pakai ? 'p:' : ''}${hash}`, '1', 'EX', '20', 'NX')) === 'OK') {
        if (pakai) {
          const km = Math.min(1_000_000, Math.max(0, Math.round(req.body.km) || 0));
          if (req.body.baru === true) await redis('INCR', 'tt:orang');
          await redis('INCRBY', 'tt:km', String(km));
        } else await redis('INCR', KEY);
        tercatat = true;
      }
    }
    const [total, orang, km] = await redis('MGET', KEY, 'tt:orang', 'tt:km');
    return kirim(res, 200, { total: Number(total || 0), orang: Number(orang || 0), km: Number(km || 0), tercatat });
  } catch (e) {
    console.error(e);
    return kirim(res, 502, { total: null });
  }
}
