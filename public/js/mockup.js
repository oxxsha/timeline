// Bingkai perangkat untuk pratinjau di layar render.
import { studio, DEVICE } from './studio.js';

const AR = { hp: 0.5, laptop: 1.4597, monitor: 1.3158, ipad: 0.7554, nexus: 0.6368 }; // lebar/tinggi gambar bingkai

function jenisBingkai(W, H) {
  if (studio.rasio === 'device') {
    const nama = DEVICE.find(([, w, h]) => `${w}x${h}` === studio.device)?.[0] || '';
    if (nama.startsWith('Laptop')) return 'laptop';
    if (nama === 'UHD 4K') return 'monitor';
    if (nama.startsWith('iPad')) return 'ipad';
    if (/^Nexus (7|10)$/.test(nama)) return 'nexus';
  }
  const a = W / H;
  if (a < 0.65) return 'hp';
  if (a < 0.9) return 'ipad';
  if (a > 1.2) return a > 1.65 ? 'monitor' : 'laptop';
  return null; // 1:1 tetap kotak
}

export function pratinjauHtml(W, H) {
  const isi = '<canvas></canvas><div class="sapu"></div>';
  const j = jenisBingkai(W, H);
  if (!j) return `<div class="pratinjau" style="aspect-ratio:${W}/${H};--ar:${W / H}">${isi}</div>`;
  return `<div class="mok mok-${j}" style="--ar:${AR[j]}"><div class="pratinjau">${isi}</div><img src="img/${j}.png" alt=""></div>`;
}
