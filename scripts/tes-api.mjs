// Tes endpoint tanpa server dan tanpa Redis asli: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { buatHandler } from '../api/stats.js';

function redisPalsu() {
  const data = new Map();
  const r = async (c, ...a) => {
    if (c === 'SET') { if (data.has(a[0])) return null; data.set(a[0], a[1]); return 'OK'; }
    if (c === 'INCR' || c === 'INCRBY') { const v = (+data.get(a[0]) || 0) + (c === 'INCR' ? 1 : +a[1]); data.set(a[0], String(v)); return v; }
    if (c === 'MGET') return a.map((k) => data.get(k) ?? null);
    throw new Error(c);
  };
  r.rahasia = 'x'; r.data = data;
  return r;
}
async function panggil(h, method, body, headers = {}) {
  const res = { setHeader() {}, end(s) { this.isi = JSON.parse(s); } };
  await h({ method, body, headers: { 'x-forwarded-for': '1.2.3.4', ...headers } }, res);
  return res;
}

test('tanpa database: tidak aktif, tidak error', async () => {
  const r = await panggil(buatHandler(() => null), 'GET');
  assert.equal(r.statusCode, 200); assert.equal(r.isi.aktif, false);
});
test('reaksi tercatat dan dibatasi 40, lalu kena jeda', async () => {
  const redis = redisPalsu(), h = buatHandler(() => redis);
  const a = await panggil(h, 'POST', { aksi: 'reaksi', jenis: 'api', n: 999 });
  assert.equal(a.isi.tercatat, true); assert.equal(a.isi.reaksi.api, 40);
  const b = await panggil(h, 'POST', { aksi: 'reaksi', jenis: 'api', n: 1 });
  assert.equal(b.isi.tercatat, false); assert.equal(b.isi.reaksi.api, 40);
});
test('hitungan lama tetap terbaca', async () => {
  const redis = redisPalsu(); redis.data.set('tt:reaksi', '7'); redis.data.set('tt:video', '3');
  const r = await panggil(buatHandler(() => redis), 'GET');
  assert.equal(r.isi.reaksi.globe, 7); assert.equal(r.isi.video, 3);
});
test('pemakaian dan unduhan', async () => {
  const redis = redisPalsu(), h = buatHandler(() => redis);
  await panggil(h, 'POST', { aksi: 'pakai', baru: true, km: 120 });
  const r = await panggil(h, 'POST', { aksi: 'unduh' });
  assert.deepEqual([r.isi.orang, r.isi.km, r.isi.unduhan], [1, 120, 1]);
});
test('input buruk ditolak', async () => {
  const h = buatHandler(() => redisPalsu());
  for (const b of [undefined, {}, { aksi: 'toString' }, { aksi: 'reaksi', jenis: '__proto__', n: 1 }, { aksi: 'reaksi', jenis: 'api', n: -5 }, { aksi: 'pakai', km: '9' }])
    assert.equal((await panggil(h, 'POST', b)).statusCode, 400);
  assert.equal((await panggil(h, 'POST', { aksi: 'unduh' }, { 'sec-fetch-site': 'cross-site' })).statusCode, 403);
  assert.equal((await panggil(h, 'DELETE')).statusCode, 405);
});
