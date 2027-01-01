// Palet "warna jalur": gradasi diagonal selebar layar, sebagian bergerak mengikuti waktu video.
// gerak = putaran gradasi per detik, tepi = garis luar untuk palet gelap agar tetap terlihat.
import { rgbCss, mixRgb } from './util.js';

const p = (nama, warna, extra) => ({ nama, w: warna.split(' ').map((h) => '#' + h), ...extra });

export const PALET = {
  neon: p('Neon', 'ff2bd6 00f6ff 39ff14 fff01f', { gerak: 0.07 }),
  cyber: p('Cyber', '00ffd5 00a2ff 7a00ff ff00aa'),
  electric: p('Electric', '0affef 2f6bff b026ff 0affef', { gerak: 0.16 }),
  synthwave: p('Synthwave', 'ff9a3c ff2e97 8c1eff 2de2e6'),
  vaporwave: p('Vaporwave', 'ff71ce b967ff 01cdfe 05ffa1'),
  glitch: p('Glitch', 'ff003c 00fff0 ffffff 7c00ff 39ff14', { gerak: 0.55, langkah: 9 }),
  toxic: p('Toxic', 'd4ff00 39ff14 00c853 eaff00'),
  venom: p('Venom', '7dff3a 16a34a 9333ea 4c1d95'),
  holographic: p('Holographic', 'a8edff d4b3ff ffb3de fff3b0 b3ffd9', { gerak: 0.12 }),
  prism: p('Prism', 'ff5e7e ffd166 7cffb2 5ec8ff c08bff', { gerak: 0.09 }),
  rainbow: p('Rainbow', 'ff3b30 ff9500 ffd60a 34c759 00c7ff 5856ff af52de'),

  sunset: p('Sunset', 'ffd166 ff8c42 ff4f79 7b2ff7'),
  emerald: p('Emerald', 'a7f3d0 34d399 059669 10b981'),
  aurora: p('Aurora', '00ffa3 00d4ff 7b61ff d16bff', { gerak: 0.05 }),
  ocean: p('Ocean', '7ee8fa 22b8f0 1565c0 00d4c0'),
  forest: p('Forest', 'b7e36b 4caf50 1b8a4b 8fbc5a'),
  jade: p('Jade', 'd1fae5 5eead4 00a878 7fd8a6'),
  lime: p('Lime', 'f7fee7 d9f99d a3e635 65d620'),
  mint: p('Mint', 'f0fff8 b8ffe0 6ff0c0 3ddbb0'),
  aqua: p('Aqua', 'd0fbff 5ff5e6 00d1d1 38bdf8'),
  cyan: p('Cyan', 'e0fbff 67e8f9 00e5ff 06b6d4'),
  teal: p('Teal', '99f6e4 2dd4bf 0d9488 14b8a6'),

  crystal: p('Crystal', 'ffffff c7f0ff e6d6ff 9fe3ff', { gerak: 0.06 }),
  frost: p('Frost', 'ffffff dbeafe a5d8ff c3fae8'),
  ice: p('Ice', 'f0fbff bae6fd 7dd3fc e0f2fe'),
  arctic: p('Arctic', 'e8f8ff 8ecae6 48cae4 ade8f4'),
  pearl: p('Pearl', 'fffaf0 f3e8ff e0f7fa fde2e4'),

  sapphire: p('Sapphire', '93c5fd 3b82f6 1d4ed8 60a5fa'),
  amethyst: p('Amethyst', 'e9d5ff c084fc 9333ea a855f7'),
  ruby: p('Ruby', 'ff8fa3 ff1f5a c9184a ff4d6d'),
  rose: p('Rose', 'ffe4e6 fda4af fb7185 f43f5e'),
  lavender: p('Lavender', 'f3e8ff d8b4fe b4a7f5 c4b5fd'),
  violet: p('Violet', 'c4b5fd 8b5cf6 6d28d9 a78bfa'),
  royal: p('Royal', '4f46e5 7c3aed facc15 4338ca'),
  crimson: p('Crimson', 'ff6b6b dc143c 9d0208 ef233c'),
  blood: p('Blood', 'c1121f 8a0303 e5383b 660708', { tepi: '#ff8a8a' }),

  galaxy: p('Galaxy', '3a0ca3 7209b7 f72585 4cc9f0', { tepi: '#c7b8ff' }),
  cosmic: p('Cosmic', 'ff6ac1 845ef7 339af0 22d3ee', { gerak: 0.06 }),
  midnight: p('Midnight', '1e2a78 3346b8 5b2a86 274690', { tepi: '#9db0ff' }),
  dreamy: p('Dreamy', 'ffc8dd cdb4db bde0fe a2d2ff', { gerak: 0.04 }),
  pastel: p('Pastel', 'ffb3ba ffdfba ffffba baffc9 bae1ff'),
  candy: p('Candy', 'ff70a6 ff9770 ffd670 70d6ff'),

  fire: p('Fire', 'fff3a0 ffb000 ff5400 ff0000', { gerak: 0.18 }),
  inferno: p('Inferno', 'fcffa4 fb9b06 cf4446 781c6d'),
  lava: p('Lava', 'ff7b00 e01e00 7a0c00 ffaa00', { gerak: 0.08 }),
  golden: p('Golden', 'fff4c2 ffd700 d4a017 ffe066'),
  solar: p('Solar', 'ffffff ffea00 ff9100 ffd000', { gerak: 0.1 }),

  chrome: p('Chrome', 'ffffff 8e9eab eef2f3 5c6b7a f8fafc', { gerak: 0.1 }),
  silver: p('Silver', 'f5f5f5 bdc3c7 95a5a6 ecf0f1'),
  platinum: p('Platinum', 'ffffff e5e4e2 b8c2cc f4f6f8'),
  obsidian: p('Obsidian', '0b0a10 2a1f45 15101f 3b2a5c', { tepi: '#a78bfa' }),
  shadow: p('Shadow', '111318 3a3f4b 1c1f26 50586a', { tepi: '#e5e7eb' }),
  monochrome: p('Monochrome', 'ffffff 9ca3af e5e7eb 6b7280'),
};

export const GRUP = [
  ['Neon & Cyber', 'neon cyber electric synthwave vaporwave glitch toxic venom holographic prism rainbow'],
  ['Alam', 'sunset emerald aurora ocean forest jade lime mint aqua cyan teal'],
  ['Es & Kristal', 'crystal frost ice arctic pearl'],
  ['Permata', 'sapphire amethyst ruby rose lavender violet royal crimson blood'],
  ['Angkasa & Manis', 'galaxy cosmic midnight dreamy pastel candy'],
  ['Api & Emas', 'fire inferno lava golden solar'],
  ['Logam & Gelap', 'chrome silver platinum obsidian shadow monochrome'],
].map(([nama, ids]) => [nama, ids.split(' ')]);

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

// warna pada posisi t (0..1) di sepanjang daftar, melingkar (akhir menyambung ke awal)
export function contoh(warna, t) {
  const n = warna.length, f = (((t % 1) + 1) % 1) * n, i = Math.floor(f) % n;
  return mixRgb(rgb(warna[i]), rgb(warna[(i + 1) % n]), f - Math.floor(f));
}

// palet aktif untuk sebuah gaya warna; null berarti mode klasik (warni, satu, rgb, waktu)
export function palet(style) {
  if (style.mode === 'gradiasi') return { nama: 'Gradiasi', w: [style.color, style.color2] };
  return PALET[style.mode] || null;
}

export function gradasi(ctx, pl, vw, vh, s = 0) {
  const g = ctx.createLinearGradient(vw * 0.08, vh * 0.12, vw * 0.92, vh * 0.7);
  if (pl.gerak) {
    const geser = (pl.langkah ? Math.floor(s * pl.langkah) / pl.langkah : s) * pl.gerak;
    const n = pl.w.length * 2;
    for (let i = 0; i <= n; i++) g.addColorStop(i / n, rgbCss(contoh(pl.w, i / n + geser)));
  } else pl.w.forEach((w, i) => g.addColorStop(i / (pl.w.length - 1), w));
  return g;
}
