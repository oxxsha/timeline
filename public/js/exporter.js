// Ekspor video TANPA menunggu real-time: render frame demi frame, encode dengan WebCodecs, bungkus jadi MP4 (H.264) atau WebM (VP8).
import { studio, AUDIO, audioConfig, encodeMusic } from './studio.js';
import { paintFrame } from './recorder.js';

const FPS = 60;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// urutan percobaan: MP4/H.264 dulu, kalau encoder perangkat tidak cocok jatuh ke WebM/VP8
const KINDS = [
  // beberapa profil H.264: High, Main, Baseline. Dicoba berurutan sampai ada yang jalan
  ...[['640033', 16e6], ['64002a', 10e6], ['4d002a', 10e6], ['42002a', 8e6], ['420028', 6e6]].map(([p, bitrate]) => (
    { ext: 'mp4', mime: 'video/mp4', lib: 'https://cdn.jsdelivr.net/npm/mp4-muxer@5/+esm', mux: { codec: 'avc' }, enc: { codec: 'avc1.' + p, avc: { format: 'avc' }, bitrate } })),
  { ext: 'webm', mime: 'video/webm', lib: 'https://cdn.jsdelivr.net/npm/webm-muxer@5/+esm', mux: { codec: 'V_VP8' }, enc: { codec: 'vp8' } },
];

export const exportSupported = () => typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined';

async function openSink(k, W, H, bitrate) {
  const cfg = { ...k.enc, bitrate: bitrate || k.enc.bitrate || 12e6, width: W, height: H, framerate: FPS };
  try { if (!(await VideoEncoder.isConfigSupported(cfg)).supported) return null; } catch { return null; }
  // library gagal diambil (CDN diblokir / offline) -> coba format berikutnya
  let lib;
  try { lib = await import(k.lib); } catch { return null; }
  const { Muxer, ArrayBufferTarget } = lib;
  let suara = false;
  if (studio.musik && typeof AudioEncoder !== 'undefined') {
    try { suara = (await AudioEncoder.isConfigSupported(audioConfig(k.ext))).supported; } catch { /* tanpa suara */ }
  }
  const opts = { target: new ArrayBufferTarget(), video: { ...k.mux, width: W, height: H, frameRate: FPS } };
  if (suara) opts.audio = { codec: AUDIO[k.ext].mux, numberOfChannels: 2, sampleRate: 48000 };
  if (k.ext === 'mp4') opts.fastStart = 'in-memory';
  const s = { k, suara, chunks: 0, gotConfig: false, err: null, muxer: new Muxer(opts) };
  s.enc = new VideoEncoder({
    output: (c, m) => {
      try { s.muxer.addVideoChunk(c, m); s.chunks++; if (m && m.decoderConfig) s.gotConfig = true; } catch (e) { s.err = e; }
    },
    error: (e) => { s.err = e; },
  });
  s.enc.configure(cfg);
  return s;
}

// layers: fungsi yang mengembalikan daftar TileLayer; frame ditahan sampai tile peta selesai dimuat
// hasil: { blob, ext } atau null kalau dibatalkan
export async function exportVideo({ mode, source, size, bitrate, speed = 1, tail = 4, getHud, getAttribution, onStage = () => {}, onProgress, isCancelled }) {
  const { W, H } = size;
  const out = document.createElement('canvas');
  out.width = W; out.height = H;
  const ctx = out.getContext('2d');
  const step = speed / FPS;
  const total = Math.ceil(mode.duration / step) + Math.round(FPS * tail); // ekor: kartu penutup / diam
  let sink = null;

  mode.seekS(0);
  for (let i = 0; i < total; i++) {
    if (isCancelled()) { if (sink) sink.enc.close(); return null; }
    if (sink && sink.err) throw sink.err;
    mode.update(step);
    mode.render(1 / FPS);
    // tahan frame sampai tile peta di layar selesai dimuat
    for (let k = 0; k < 100 && mode.busy() && !isCancelled(); k++) { await sleep(60); mode.render(0); }
    paintFrame(ctx, source, W, H, getHud(i >= total - FPS * tail), getAttribution());

    if (!sink) { // frame pertama dipakai menguji encoder mana yang benar-benar menghasilkan file valid
      for (const k of KINDS) {
        const s = await openSink(k, W, H, bitrate);
        if (!s) continue;
        const f = new VideoFrame(out, { timestamp: 0 });
        s.enc.encode(f, { keyFrame: true });
        f.close();
        try { await s.enc.flush(); } catch (e) { s.err = s.err || e; }
        if (!s.err && s.chunks > 0 && (k.ext === 'webm' || s.gotConfig)) { sink = s; break; }
        try { s.enc.close(); } catch { /* sudah tertutup */ }
      }
      if (!sink) throw new Error('encoder video tidak tersedia di perangkat/browser ini');
      onStage('frame');
      continue;
    }

    const frame = new VideoFrame(out, { timestamp: Math.round((i * 1e6) / FPS) });
    while (sink.enc.encodeQueueSize > 8) await sleep(10);
    sink.enc.encode(frame, { keyFrame: i === 1 || i % 120 === 0 });
    frame.close();
    if (i % 3 === 0) { onProgress((i + 1) / total, i + 1, total, out); await sleep(0); }
  }
  onProgress(1, total, total, out);
  onStage('file');
  await sink.enc.flush();
  if (sink.err) throw sink.err;
  sink.enc.close();
  if (sink.suara) { onStage('musik'); await encodeMusic(sink.muxer, sink.k.ext, total / FPS); onStage('file'); }
  sink.muxer.finalize();
  return { bisu: !!studio.musik && !sink.suara, blob: new Blob([sink.muxer.target.buffer], { type: sink.k.mime }), ext: sink.k.ext };
}
