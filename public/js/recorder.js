// Rekam canvas aktif + HUD (km, tempat, bulan) + atribusi peta menjadi video lewat MediaRecorder. Tanpa library.
const TYPES = ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];

export const recordingSupported = () =>
  typeof MediaRecorder !== 'undefined' && !!HTMLCanvasElement.prototype.captureStream;

function wrap(ctx, text, maxW) {
  const lines = []; let line = '';
  for (const w of text.split(' ')) {
    const t = line ? line + ' ' + w : w;
    if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
  }
  if (line) lines.push(line);
  return lines;
}

export function createRecorder({ source, getHud, getAttribution, onDone, onFail }) {
  const type = TYPES.find((t) => MediaRecorder.isTypeSupported(t)) || '';
  const W = Math.floor(Math.min(source.width, 1080) / 2) * 2;
  const H = Math.floor((W * source.height) / source.width / 2) * 2;
  const out = document.createElement('canvas');
  out.width = W; out.height = H;
  const ctx = out.getContext('2d');
  const mr = new MediaRecorder(out.captureStream(30), { mimeType: type || undefined, videoBitsPerSecond: 8e6 });
  const chunks = [];
  let cancelled = false;
  mr.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  mr.onerror = (e) => { cancelled = true; onFail(e.error || e); };
  mr.onstop = () => {
    if (cancelled) return;
    const mime = mr.mimeType || type || 'video/webm';
    onDone(new Blob(chunks, { type: mime }), mime.includes('mp4') ? 'mp4' : 'webm');
  };
  mr.start(500);

  const u = W / 412; // skala teks relatif lebar layar
  return {
    frame() {
      ctx.drawImage(source, 0, 0, W, H);
      const h = getHud() || {};
      ctx.textAlign = 'center';
      ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = 8 * u;
      ctx.fillStyle = '#fff';
      ctx.font = `700 ${46 * u}px Poppins, system-ui, sans-serif`;
      ctx.fillText(h.title || '', W / 2, H * 0.115);
      ctx.font = `500 ${15 * u}px Poppins, system-ui, sans-serif`;
      ctx.fillText(h.sub || '', W / 2, H * 0.115 + 28 * u);
      ctx.font = `400 ${8.5 * u}px Poppins, system-ui, sans-serif`;
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      const lines = wrap(ctx, getAttribution() || '', W - 24 * u);
      lines.forEach((l, i) => ctx.fillText(l, W / 2, H - 10 * u - (lines.length - 1 - i) * 11 * u));
      ctx.shadowBlur = 0;
    },
    stop() { if (mr.state !== 'inactive') mr.stop(); },
    cancel() { cancelled = true; if (mr.state !== 'inactive') mr.stop(); },
  };
}
