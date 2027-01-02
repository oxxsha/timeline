// Ukuran video, durasi, filter tanggal, foto perjalanan, dan musik latar.
export const studio = { rasio: 'layar', durasi: 0, fps: 30, foto: [], musik: null, device: '3840x2160' };

export const DEVICE = [
  ['UHD 4K', 3840, 2160], ['Laptop', 1280, 800], ['Laptop L', 1440, 900], ['Laptop XL', 1680, 1050],
  ['iPhone SE', 320, 568], ['iPhone 8', 375, 667], ['iPhone 8+', 414, 736], ['iPhone X', 375, 812],
  ['iPad', 768, 1024], ['iPad Pro', 1024, 1366], ['Galaxy S5', 360, 640], ['Pixel 2', 411, 731],
  ['Pixel 2 XL', 411, 823], ['Nexus 5X / 6P', 411, 731], ['Nexus 7', 600, 960], ['Nexus 10', 800, 1280],
];

// lebar / tinggi bingkai video; 0 = ikut layar HP
export function rasioAngka(r = studio.rasio) {
  if (r === '9:16') return 9 / 16;
  if (r === '1:1') return 1;
  if (r !== 'device') return 0;
  const [w, h] = studio.device.split('x').map(Number);
  return w >= 100 && h >= 100 ? Math.min(3, Math.max(1 / 3, w / h)) : 16 / 9;
}

export function filterDs(ds, dari, sampai) {
  const hari = (t) => new Date((t + (ds.tz || 0) * 60) * 1000).toISOString().slice(0, 10);
  const ok = (x) => (!dari || hari(x.a) >= dari) && (!sampai || hari(x.a) <= sampai);
  const trips = ds.trips.filter(ok);
  return { ...ds, trips, visits: ds.visits.filter(ok), range: trips.length ? [trips[0].a, trips[trips.length - 1].b] : ds.range };
}

export async function loadPhotos(files) {
  const { default: exifr } = await import('https://cdn.jsdelivr.net/npm/exifr@7.1.3/+esm');
  const out = [];
  for (const f of files) {
    try {
      const d = (await exifr.parse(f, ['DateTimeOriginal']))?.DateTimeOriginal;
      if (d) out.push({ T: d.getTime() / 1000, img: await createImageBitmap(f, { resizeWidth: 600 }) });
    } catch (e) { console.warn('[foto]', f.name, e.message); }
  }
  return out.sort((a, b) => a.T - b.T);
}

export function drawPhoto(mode, ctx, vw, vh) {
  const T = mode.getT(), s = mode.s, lama = 3 * mode.app.speed;
  let bebas = 0;
  for (const p of studio.foto) {
    if (T < p.T || p.T < mode.model.t0 || s < p.s) { p.s = undefined; continue; }
    if (p.s === undefined) p.s = Math.max(s, bebas); // antre kalau berdekatan
    bebas = p.s + lama;
    if (s < p.s || s >= bebas) continue;
    const w = vw * 0.56, h = Math.min(vh * 0.3, (w * p.img.height) / p.img.width), iw = (h * p.img.width) / p.img.height;
    ctx.save();
    ctx.translate(vw / 2, vh * 0.48); ctx.rotate(-0.04);
    ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 16;
    ctx.fillStyle = '#fff'; ctx.fillRect(-iw / 2 - 7, -h / 2 - 7, iw + 14, h + 24);
    ctx.shadowBlur = 0; ctx.drawImage(p.img, -iw / 2, -h / 2, iw, h);
    ctx.restore();
  }
}

export const AUDIO = { mp4: { codec: 'mp4a.40.2', mux: 'aac' }, webm: { codec: 'opus', mux: 'A_OPUS' } };
export const audioConfig = (ext) => ({ codec: AUDIO[ext].codec, sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 });

// musik diulang sepanjang video, 2 detik terakhir memudar
export async function encodeMusic(muxer, ext, detik) {
  const buf = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(await studio.musik.arrayBuffer());
  let err = null;
  const enc = new AudioEncoder({ output: (c, m) => muxer.addAudioChunk(c, m), error: (e) => { err = e; } });
  enc.configure(audioConfig(ext));
  const total = Math.floor(detik * 48000);
  const ch = [buf.getChannelData(0), buf.getChannelData(buf.numberOfChannels > 1 ? 1 : 0)];
  for (let at = 0; at < total; at += 4800) {
    const n = Math.min(4800, total - at), data = new Float32Array(n * 2);
    for (let c = 0; c < 2; c++) {
      for (let i = 0; i < n; i++) data[c * n + i] = ch[c][(at + i) % buf.length] * Math.min(1, (total - at - i) / 96000);
    }
    const a = new AudioData({ format: 'f32-planar', sampleRate: 48000, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((at * 1e6) / 48000), data });
    enc.encode(a); a.close();
  }
  await enc.flush(); enc.close();
  if (err) throw err;
}
