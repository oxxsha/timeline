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

async function openSink(k, W, H) {
  const cfg = { bitrate: 12e6, ...k.enc, width: W, height: H, framerate: FPS };
  try { if (!(await VideoEncoder.isConfigSupported(cfg)).supported) return null; } catch { return null; }
  const { Muxer, ArrayBufferTarget } = await import(k.lib);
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
export async function exportVideo({ mode, source, speed = 1, getHud, getAttribution, layers = () => [], onProgress, isCancelled }) {
  const W = studio.rasio === 'layar' ? Math.floor(Math.min(source.width, 1080) / 2) * 2 : 1080;
  const H = { '9:16': (W * 16) / 9, '1:1': W }[studio.rasio] ?? Math.floor((W * source.height) / source.width / 2) * 2;
  const out = document.createElement('canvas');
  out.width = W; out.height = H;
  const ctx = out.getContext('2d');
  const busy = () => layers().some((L) => L && (L.active > 0 || L.queue.length > 0));
  const step = speed / FPS;
  const total = Math.ceil(mode.duration / step) + FPS * 4; // 4 detik kartu penutup
  let sink = null;

  mode.seekS(0);
  for (let i = 0; i < total; i++) {
    if (isCancelled()) { if (sink) sink.enc.close(); return null; }
    if (sink && sink.err) throw sink.err;
    mode.update(step);
    mode.render(1 / FPS);
    let waited = false;
    for (let k = 0; k < 60 && busy(); k++) { waited = true; await sleep(50); }
    if (waited) { await sleep(320); mode.render(0); } // tile baru memudar masuk ~280 ms
    paintFrame(ctx, source, W, H, getHud(i >= total - FPS * 4), getAttribution());

    if (!sink) { // frame pertama dipakai menguji encoder mana yang benar-benar menghasilkan file valid
      for (const k of KINDS) {
        const s = await openSink(k, W, H);
        if (!s) continue;
        const f = new VideoFrame(out, { timestamp: 0 });
        s.enc.encode(f, { keyFrame: true });
        f.close();
        try { await s.enc.flush(); } catch (e) { s.err = s.err || e; }
        if (!s.err && s.chunks > 0 && (k.ext === 'webm' || s.gotConfig)) { sink = s; break; }
        try { s.enc.close(); } catch { /* sudah tertutup */ }
      }
      if (!sink) throw new Error('encoder video tidak tersedia di perangkat/browser ini');
      continue;
    }

    const frame = new VideoFrame(out, { timestamp: Math.round((i * 1e6) / FPS) });
    while (sink.enc.encodeQueueSize > 8) await sleep(10);
    sink.enc.encode(frame, { keyFrame: i === 1 || i % 120 === 0 });
    frame.close();
    if (i % 3 === 0) { onProgress(i / total); await sleep(0); }
  }
  await sink.enc.flush();
  if (sink.err) throw sink.err;
  sink.enc.close();
  if (sink.suara) await encodeMusic(sink.muxer, sink.k.ext, total / FPS);
  sink.muxer.finalize();
  return { bisu: !!studio.musik && !sink.suara, blob: new Blob([sink.muxer.target.buffer], { type: sink.k.mime }), ext: sink.k.ext };
}
