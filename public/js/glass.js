// "Liquid glass": tepi kaca yang membiaskan latar (lensa). Efek bias hanya didukung Chrome/Edge/Android;
// Safari (iPhone) otomatis memakai kaca buram + kilau tepi dari CSS.
const chromium = !!navigator.userAgentData?.brands?.some((b) => /Chromium/.test(b.brand));
const NS = 'http://www.w3.org/2000/svg';
let n = 0;

function peta(w, h, r, tebal) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d'), img = x.createImageData(w, h), d = img.data;
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      // jarak ke tepi persegi-bulat + arah normal keluar
      const px = i + 0.5 - w / 2, py = j + 0.5 - h / 2;
      const qx = Math.abs(px) - (w / 2 - r), qy = Math.abs(py) - (h / 2 - r);
      let nx = 0, ny = 0, sd;
      if (qx > 0 && qy > 0) { const L = Math.hypot(qx, qy); sd = L - r; nx = qx / L; ny = qy / L; }
      else if (qx > qy) { sd = qx - r; nx = 1; }
      else { sd = qy - r; ny = 1; }
      const k = Math.max(0, 1 - Math.max(0, -sd) / tebal), kuat = k * k;
      const o = (j * w + i) * 4;
      d[o] = 128 - Math.sign(px) * nx * kuat * 127;
      d[o + 1] = 128 - Math.sign(py) * ny * kuat * 127;
      d[o + 2] = 128; d[o + 3] = 255;
    }
  }
  x.putImageData(img, 0, 0);
  return c.toDataURL();
}

export function lensify(elements) {
  if (!chromium || matchMedia('(prefers-reduced-transparency: reduce)').matches) return;
  const defs = document.getElementById('lensDefs');
  for (const el of elements) {
    const id = 'lens' + n++;
    const filter = document.createElementNS(NS, 'filter');
    const image = document.createElementNS(NS, 'feImage');
    const disp = document.createElementNS(NS, 'feDisplacementMap');
    filter.id = id;
    for (const [k, v] of [['filterUnits', 'userSpaceOnUse'], ['x', 0], ['y', 0], ['color-interpolation-filters', 'sRGB']]) filter.setAttribute(k, v);
    for (const [k, v] of [['result', 'map'], ['preserveAspectRatio', 'none'], ['x', 0], ['y', 0]]) image.setAttribute(k, v);
    for (const [k, v] of [['in', 'SourceGraphic'], ['in2', 'map'], ['scale', 34], ['xChannelSelector', 'R'], ['yChannelSelector', 'G']]) disp.setAttribute(k, v);
    filter.append(image, disp);
    defs.append(filter);
    new ResizeObserver(() => {
      const w = el.offsetWidth, h = el.offsetHeight;
      if (!w || !h) return;
      for (const t of [filter, image]) { t.setAttribute('width', w); t.setAttribute('height', h); }
      const r = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, w / 2, h / 2);
      image.setAttribute('href', peta(w, h, r, Math.min(18, h / 2)));
      el.style.backdropFilter = `url(#${id}) blur(3px) saturate(1.8) brightness(1.06)`;
      el.classList.add('lensed');
    }).observe(el);
  }
}
