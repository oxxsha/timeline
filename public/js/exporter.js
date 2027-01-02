// Ekspor video TANPA menunggu real-time: render frame demi frame, encode dengan WebCodecs, bungkus jadi MP4 (H.264). Selalu MP4: banyak platform menolak WebM.
import { studio, AUDIO, audioConfig, encodeMusic } from './studio.js';
import { paintFrame } from './recorder.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MUXER = 'https://cdn.jsdelivr.net/npm/mp4-muxer@5/+esm';
// profil + level H.264: High, Main, Baseline
const CODECS = ['640034', '640033', '64002a', '4d0034', '4d002a', '42002a', '420028'];
// urutan turun mutu kalau encoder menolak: fps dulu, baru ukuran
const TIERS = [[1, 120], [1, 60], [1, 30], [2 / 3, 60], [2 / 3, 30], [1 / 2, 30]];
const genap = (n) => Math.round(n / 2) * 2;

export const exportSupported = () => typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined';

// fps lebih tinggi butuh bitrate lebih besar supaya tiap frame tetap tajam
export const faktorFps = (fps) => (fps >= 120 ? 2 : fps >= 60 ? 1.5 : 1);

// encode satu frame kosong: isConfigSupported saja tidak menjamin encoder benar-benar jalan
async function probe(cfg) {
  try { if (!(await VideoEncoder.isConfigSupported(cfg)).supported) return false; } catch { return false; }
  let ok = false, err = null, enc;
  try {
    enc = new VideoEncoder({ output: (c, m) => { if (m && m.decoderConfig) ok = true; }, error: (e) => { err = e; } });
    enc.configure(cfg);
    const cv = document.createElement('canvas');
    cv.width = cfg.width; cv.height = cfg.height;
    cv.getContext('2d').fillRect(0, 0, cfg.width, cfg.height);
    const f = new VideoFrame(cv, { timestamp: 0 });
    enc.encode(f, { keyFrame: true });
    f.close();
    await enc.flush();
  } catch (e) { err = e; }
  try { enc?.close(); } catch { /* sudah tertutup */ }
  return ok && !err;
}

async function pickConfig(size, bitrate = 12e6, maksFps = 60) {
  for (const [scale, fps] of TIERS.filter((t) => t[1] <= maksFps)) {
    const width = genap(size.W * scale), height = genap(size.H * scale);
    for (const p of CODECS) {
      const cfg = { codec: 'avc1.' + p, avc: { format: 'avc' }, width, height, framerate: fps, bitrate: Math.round(bitrate * scale * faktorFps(fps)) };
      if (await probe(cfg)) return cfg;
    }
  }
  return null;
}

// layers: fungsi yang mengembalikan daftar TileLayer; frame ditahan sampai tile peta selesai dimuat
// hasil: { blob, ext, W, H } atau null kalau dibatalkan
export async function exportVideo({ mode, source, size, bitrate, speed = 1, tail = 4, maksFps, getHud, getAttribution, onStage = () => {}, onProgress, onFrame, isCancelled }) {
  const cfg = await pickConfig(size, bitrate, maksFps);
  if (!cfg) throw new Error('browser ini tidak bisa membuat MP4. Pakai Chrome, Edge, atau Safari terbaru');
  const { width: W, height: H, framerate: FPS } = cfg;
  let lib;
  try { lib = await import(MUXER); } catch { throw new Error('pembuat MP4 gagal diunduh, cek koneksi atau adblock'); }
  const { Muxer, ArrayBufferTarget } = lib;

  let suara = false;
  if (studio.musik && typeof AudioEncoder !== 'undefined') {
    try { suara = (await AudioEncoder.isConfigSupported(audioConfig('mp4'))).supported; } catch { /* tanpa suara */ }
  }
  const opts = { target: new ArrayBufferTarget(), video: { codec: 'avc', width: W, height: H, frameRate: FPS }, fastStart: 'in-memory' };
  if (suara) opts.audio = { codec: AUDIO.mp4.mux, numberOfChannels: 2, sampleRate: 48000 };
  const muxer = new Muxer(opts);

  let err = null;
  const enc = new VideoEncoder({
    output: (c, m) => { try { muxer.addVideoChunk(c, m); } catch (e) { err = e; } },
    error: (e) => { err = e; },
  });
  enc.configure(cfg);

  const out = document.createElement('canvas');
  out.width = W; out.height = H;
  const ctx = out.getContext('2d');
  const step = speed / FPS;
  const total = Math.ceil(mode.duration / step) + Math.round(FPS * tail); // ekor: kartu penutup / diam

  try {
    mode.seekS(0);
    for (let i = 0; i < total; i++) {
      if (isCancelled()) return null;
      if (err) throw err;
      mode.update(step);
      mode.render(1 / FPS);
      // tahan frame sampai tile peta di layar selesai dimuat
      for (let k = 0; k < 500 && mode.busy() && !isCancelled(); k++) { await sleep(60); mode.render(0); }
      paintFrame(ctx, source, W, H, getHud(i >= total - FPS * tail), getAttribution());

      const frame = new VideoFrame(out, { timestamp: Math.round((i * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
      while (enc.encodeQueueSize > 8 && !err) await sleep(10);
      enc.encode(frame, { keyFrame: i % (FPS * 2) === 0 });
      frame.close();
      if (i % 6 === 0) onFrame?.(out);
      if (i % 3 === 0) { onProgress(i, total); await sleep(0); }
    }
    onStage('susun');
    await sleep(30);
    await enc.flush();
    if (err) throw err;
    if (suara) { await encodeMusic(muxer, 'mp4', total / FPS); }
    muxer.finalize();
    return { bisu: !!studio.musik && !suara, blob: new Blob([muxer.target.buffer], { type: 'video/mp4' }), ext: 'mp4', W, H, fps: FPS };
  } finally {
    if (enc.state !== 'closed') enc.close();
  }
}
