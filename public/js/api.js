// Satu pintu ke api/stats. GET yang berdekatan digabung jadi satu permintaan.
let antre = null, simpan = null, kapan = 0;

async function minta(body) {
  try {
    const r = await fetch('api/stats', body
      ? { method: 'POST', cache: 'no-store', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
      : { cache: 'no-store' });
    const j = r.ok ? await r.json() : null;
    if (j?.aktif) { simpan = j; kapan = Date.now(); return j; }
  } catch { /* offline / tanpa backend */ }
  return null;
}
export const kirimStat = (body) => minta(body);
export function ambilStat() {
  if (simpan && Date.now() - kapan < 2000) return Promise.resolve(simpan);
  antre ??= minta().finally(() => { antre = null; });
  return antre;
}
