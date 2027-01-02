// Gambar satu frame video: canvas sumber + HUD (km, tempat, bulan) + atribusi peta. Dipakai perekam real-time dan ekspor cepat.
function wrap(ctx, text, maxW) {
  const lines = []; let line = '';
  for (const w of text.split(' ')) {
    const t = line ? line + ' ' + w : w;
    if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
  }
  if (line) lines.push(line);
  return lines;
}

export function paintFrame(ctx, source, W, H, h = {}, attribution = '') {
  const u = Math.min(W, H * 0.62) / 412; // skala teks relatif lebar layar
  const k = Math.max(W / source.width, H / source.height); // potong tengah sesuai rasio
  ctx.drawImage(source, (W - source.width * k) / 2, (H - source.height * k) / 2, source.width * k, source.height * k);
  if (h.baked) return; // mode sinematik sudah menggambar teksnya sendiri di canvas
  ctx.textAlign = 'center';
  ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = 8 * u;
  ctx.fillStyle = '#fff';
  ctx.font = `700 ${36 * u}px -apple-system, Inter, system-ui, sans-serif`;
  const atas = H * (h.bawah ? 0.78 : 0.115);
  ctx.fillText(h.title || '', W / 2, atas);
  ctx.font = `500 ${15 * u}px -apple-system, Inter, system-ui, sans-serif`;
  ctx.fillText(h.sub || '', W / 2, atas + 28 * u);
  ctx.font = `600 ${13 * u}px -apple-system, Inter, system-ui, sans-serif`;
  if (!h.bawah) ctx.fillText(h.route || '', W / 2, atas + 50 * u, W - 24 * u);
  ctx.font = `600 ${8.6 * u}px -apple-system, Inter, system-ui, sans-serif`;
  ctx.fillStyle = 'rgba(255,255,255,0.68)';
  const lines = wrap(ctx, attribution, W - 24 * u);
  lines.forEach((l, i) => ctx.fillText(l, W / 2, H - 10 * u - (lines.length - 1 - i) * 11 * u));
  ctx.shadowBlur = 0;
  if (!h.end) return;
  ctx.fillStyle = 'rgba(5,7,13,0.86)'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#fff';
  ctx.font = `700 ${22 * u}px -apple-system, Inter, system-ui, sans-serif`;
  ctx.fillText(h.end.judul || 'Perjalanan selesai', W / 2, H * 0.26, W - 32 * u);
  h.end.rows.forEach(([big, small], i) => {
    const y = H * 0.36 + i * 72 * u;
    ctx.fillStyle = '#5eead4'; ctx.font = `700 ${34 * u}px -apple-system, Inter, system-ui, sans-serif`; ctx.fillText(big, W / 2, y);
    ctx.fillStyle = '#cbd5e1'; ctx.font = `500 ${12 * u}px -apple-system, Inter, system-ui, sans-serif`; ctx.fillText(small, W / 2, y + 19 * u);
  });
  ctx.fillStyle = '#fff'; ctx.font = `600 ${12 * u}px -apple-system, Inter, system-ui, sans-serif`;
  ctx.fillText(attribution, W / 2, H - 24 * u, W - 24 * u);
}

// ---------- cadangan: rekam real-time lewat MediaRecorder (jika WebCodecs tidak ada) ----------
// MP4 dulu supaya bisa diunggah; sengaja tanpa kode codec H.264 berlevel karena bisa menghasilkan file rusak di resolusi tinggi.
// WebM hanya kalau browser sama sekali tidak bisa merekam MP4.
const TYPES = ['video/mp4', 'video/webm;codecs=vp8', 'video/webm;codecs=vp9', 'video/webm'];

export const recordingSupported = () =>
  typeof MediaRecorder !== 'undefined' && !!HTMLCanvasElement.prototype.captureStream;

export function createRecorder({ source, maks = 720, getHud, getAttribution, onDone, onFail }) {
  const type = TYPES.find((t) => MediaRecorder.isTypeSupported(t)) || '';
  const W = Math.floor(Math.min(source.width, maks) / 2) * 2;
  const H = Math.floor((W * source.height) / source.width / 2) * 2;
  const out = document.createElement('canvas');
  out.width = W; out.height = H;
  const ctx = out.getContext('2d');
  const mr = new MediaRecorder(out.captureStream(30), { mimeType: type || undefined, videoBitsPerSecond: 5e6 });
  const chunks = [];
  let cancelled = false;
  mr.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  mr.onerror = (e) => { cancelled = true; onFail(e.error || e); };
  mr.onstop = () => {
    if (cancelled) return;
    const mime = mr.mimeType || type || 'video/webm';
    const blob = new Blob(chunks, { type: mime });
    if (blob.size < 5000) return onFail(new Error('hasil rekaman kosong'));
    onDone(blob, mime.includes('mp4') ? 'mp4' : 'webm', { W, H });
  };
  mr.start(500);
  return {
    frame() { paintFrame(ctx, source, W, H, getHud(), getAttribution()); },
    stop() { if (mr.state !== 'inactive') mr.stop(); },
    cancel() { cancelled = true; if (mr.state !== 'inactive') mr.stop(); },
  };
}
