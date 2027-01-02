// Klien kecil untuk Redis REST (Upstash). File di folder berawalan "_" tidak jadi endpoint di Vercel.
export function redisDariEnv(env = process.env) {
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
  const token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  const redis = async (...perintah) => {
    const r = await fetch(url, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(perintah), signal: AbortSignal.timeout(4000) });
    if (!r.ok) throw new Error('redis ' + r.status);
    return (await r.json()).result;
  };
  redis.rahasia = token;
  return redis;
}
