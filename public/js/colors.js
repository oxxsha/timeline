// Pilihan warna garis: pelangi per trip, satu warna, RGB berjalan, gradasi waktu.
import { tripRgb, hslToRgb, rgbCss } from './util.js';
import { palet, contoh } from './palet.js';
export const style = { mode: 'pelangi', color: '#38e8c8', color2: '#ff5cb0', hue: { value: 0 } };
try { Object.assign(style, JSON.parse(localStorage.getItem('warna')) || {}); } catch { /* bawaan */ }
export const saveStyle = () => { try { localStorage.setItem('warna', JSON.stringify({ mode: style.mode, color: style.color, color2: style.color2 })); } catch { /* penuh */ } };

export function paint(m, s = 0) {
  const one = [1, 3, 5].map((i) => parseInt(style.color.slice(i, i + 2), 16) / 255);
  const n = Math.max(1, m.trips.length - 1);
  const pl = palet(style);
  m.trips.forEach((t, i) => {
    t.rgb = pl ? contoh(pl.w, i * 0.381966) : style.mode === 'satu' ? one
      : style.mode === 'rgb' ? hslToRgb(i * 12 + s * 60, 1, 0.58)
        : style.mode === 'waktu' ? hslToRgb(200 + (160 * i) / n, 0.9, 0.6)
          : tripRgb(i);
    t.css = rgbCss(t.rgb, 0.92); t.cssHalo = rgbCss(t.rgb, 0.14);
  });
}
