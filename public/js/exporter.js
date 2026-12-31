// Ekspor video TANPA menunggu real-time: render frame demi frame, encode H.264 dengan WebCodecs, bungkus jadi MP4 (mp4-muxer).
import { paintFrame } from './recorder.js';

const MUXER_URL = 'https://cdn.jsdelivr.net/npm/mp4-muxer@5/+esm';
const FPS = 30;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const exportSupported = () => typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined';

// layers: fungsi yang mengembalikan daftar TileLayer; frame ditahan sampai tile peta selesai dimuat
export async function exportVideo({ mode, source, speed = 1, getHud, getAttribution, layers = () => [], onProgress, isCancelled }) {
  const { Muxer, ArrayBufferTarget } = await import(MUXER_URL);
  const W = Math.floor(Math.min(source.width, 1080) / 2) * 2;
  const H = Math.floor((W * source.height) / source.width / 2) * 2;
  const cfg = { codec: 'avc1.640028', width: W, height: H, bitrate: 5e6, framerate: FPS };
  const sup = await VideoEncoder.isConfigSupported(cfg);
  if (!sup.supported) throw new Error('encoder H.264 tidak tersedia di perangkat ini');

  const muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: 'avc', width: W, height: H }, fastStart: 'in-memory' });
  let encErr = null;
  const enc = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: (e) => { encErr = e; } });
  enc.configure(cfg);

  const out = document.createElement('canvas');
  out.width = W; out.height = H;
  const ctx = out.getContext('2d');
  const busy = () => layers().some((L) => L && (L.active > 0 || L.queue.length > 0));
  const step = speed / FPS;
  const total = Math.ceil(mode.duration / step) + FPS; // +1 detik diam di akhir

  mode.seekS(0);
  for (let i = 0; i < total; i++) {
    if (isCancelled()) { enc.close(); return null; }
    if (encErr) throw encErr;
    mode.update(step);
    mode.render(1 / FPS);
    let waited = false;
    for (let k = 0; k < 60 && busy(); k++) { waited = true; await sleep(50); }
    if (waited) { await sleep(320); mode.render(0); } // tile baru memudar masuk ~280 ms
    paintFrame(ctx, source, W, H, getHud(), getAttribution());
    const frame = new VideoFrame(out, { timestamp: Math.round((i * 1e6) / FPS) });
    while (enc.encodeQueueSize > 8) await sleep(10);
    enc.encode(frame, { keyFrame: i % 90 === 0 });
    frame.close();
    if (i % 3 === 0) { onProgress(i / total); await sleep(0); }
  }
  await enc.flush();
  enc.close();
  muxer.finalize();
  return new Blob([muxer.target.buffer], { type: 'video/mp4' });
}
