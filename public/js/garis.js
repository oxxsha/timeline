// Gaya garis jalur: solid, putus, titik, tipis, komet. Dipakai sinematik, jelajah, dan pratinjau.
export const GAYA = [['solid', 'Solid'], ['putus', 'Putus'], ['titik', 'Titik'], ['tipis', 'Tipis'], ['komet', 'Komet']];
const SKALA = { titik: 1.45, tipis: 0.45 };

// inti = tebal garis utama; panjang putus-putus mengikutinya, jadi pendar dan inti tetap sejajar
export function gores(ctx, p, { warna, lebar, inti = lebar, alpha = 1, gaya = 'solid' }) {
  if (gaya === 'putus') ctx.setLineDash([inti * 2.4, inti * 3.2]);
  else if (gaya === 'titik') ctx.setLineDash([0.01, inti * 3]);
  ctx.globalAlpha = alpha; ctx.strokeStyle = warna; ctx.lineWidth = Math.max(0.5, lebar * (SKALA[gaya] || 1));
  ctx.stroke(p);
  ctx.setLineDash([]);
}

// perekam titik dengan antarmuka mirip Path2D (hanya sub-jalur terakhir), dipakai untuk ekor komet
export class Jejak {
  constructor() { this.p = []; }
  moveTo(x, y) { this.p = [x, y]; }
  lineTo(x, y) { this.p.push(x, y); }
  quadraticCurveTo(cx, cy, x, y) {
    const n = this.p.length, x0 = this.p[n - 2], y0 = this.p[n - 1];
    for (let i = 1; i <= 32; i++) {
      const t = i / 32, a = 1 - t;
      this.p.push(a * a * x0 + 2 * a * t * cx + t * t * x, a * a * y0 + 2 * a * t * cy + t * t * y);
    }
  }
  // Path2D sepanjang `panjang` piksel terakhir (tanpa argumen = seluruhnya)
  ekor(panjang = Infinity) {
    const p = this.p, out = new Path2D();
    let i = p.length - 2, sisa = panjang;
    if (i < 0) return out;
    out.moveTo(p[i], p[i + 1]);
    for (; i >= 2 && sisa > 0; i -= 2) {
      const dx = p[i - 2] - p[i], dy = p[i - 1] - p[i + 1], L = Math.hypot(dx, dy);
      const f = L > sisa ? sisa / L : 1;
      out.lineTo(p[i] + dx * f, p[i + 1] + dy * f);
      sisa -= L;
    }
    return out;
  }
}

// ekor meruncing: lapisan makin pendek dan makin tebal menumpuk ke arah kepala
export function komet(ctx, jejak, warna, lebar, panjang, alpha = 1) {
  const N = 14;
  for (let k = 0; k < N; k++) {
    const f = (k + 1) / N;
    gores(ctx, jejak.ekor(panjang * (1 - k / N)), { warna, lebar: lebar * (0.18 + 0.82 * f), alpha: alpha * (0.08 + 0.14 * f) });
  }
}
