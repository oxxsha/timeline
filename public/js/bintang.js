// Langit bintang tiga lapis dengan parallax: ikut guliran, gerak mouse, atau kemiringan HP.
// Bumi ikut tertinggal sedikit saat digulir supaya terasa punya kedalaman.
const diam = matchMedia('(prefers-reduced-motion: reduce)');
//            jumlah per 100rb px², jari-jari, laju gulir, geser arah, terang
const LAPIS = [[11, 0.6, 0.05, 6, 0.55], [4.5, 1.0, 0.14, 14, 0.75], [1.4, 1.7, 0.30, 28, 1]];

export function initBintang() {
  const cv = document.getElementById('bintang'), menu = document.getElementById('menu'), planet = document.getElementById('planet');
  const g = cv.getContext('2d');
  let w = 0, h = 0, bintang = [], tx = 0, ty = 0, x = 0, y = 0;

  function ukur() {
    const dpr = Math.min(2, devicePixelRatio || 1), W = innerWidth, H = innerHeight;
    // bilah alamat HP muncul/hilang hanya mengubah tinggi: jangan acak ulang bintangnya
    const acakUlang = W !== w || H > h * 1.3;
    cv.width = W * dpr; cv.height = H * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!acakUlang) return;
    w = W; h = H;
    bintang = LAPIS.map(([padat]) => Array.from({ length: Math.round(W * H / 1e5 * padat) }, () => ({ x: Math.random() * W, y: Math.random() * H * 1.3, f: Math.random() * 7, s: 0.5 + Math.random() * 1.5 })));
  }

  function gambar(t) {
    requestAnimationFrame(gambar);
    if (menu.classList.contains('hidden') || document.hidden) return;
    const gulir = diam.matches ? 0 : menu.scrollTop, terang = document.documentElement.dataset.tema === 'terang';
    x += (tx - x) * 0.06; y += (ty - y) * 0.06;
    g.clearRect(0, 0, cv.width, cv.height);
    const tinggi = h * 1.3;
    LAPIS.forEach(([, r, laju, geser, kuat], i) => {
      g.fillStyle = terang ? '#4a6fc4' : i === 2 ? '#dbe8ff' : '#ffffff';
      for (const b of bintang[i]) {
        const px = ((b.x + x * geser) % w + w) % w;
        const py = ((b.y - gulir * laju + y * geser) % tinggi + tinggi) % tinggi;
        if (py > h + 4) continue;
        g.globalAlpha = kuat * (terang ? 0.4 : 1) * (diam.matches ? 0.8 : 0.65 + 0.35 * Math.sin(t / 700 * b.s + b.f));
        g.beginPath(); g.arc(px, py, r, 0, 7); g.fill();
        if (i === 2 && !terang) { g.globalAlpha *= 0.16; g.beginPath(); g.arc(px, py, r * 3.5, 0, 7); g.fill(); }
      }
    });
    g.globalAlpha = 1;
    // properti "translate" terpisah dari "transform", jadi tidak bentrok dengan penempatan di CSS
    if (planet && !diam.matches) planet.style.translate = `${x * -10}px ${Math.min(gulir, h) * 0.22 + y * -10}px`;
  }

  addEventListener('resize', ukur);
  if (!diam.matches) {
    addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { tx = e.clientX / innerWidth - 0.5; ty = e.clientY / innerHeight - 0.5; } }, { passive: true });
    // Android mengirim kemiringan tanpa izin; iPhone memintanya, jadi di sana cukup parallax guliran
    addEventListener('deviceorientation', (e) => {
      if (e.gamma == null) return;
      tx = Math.max(-0.5, Math.min(0.5, e.gamma / 50)); ty = Math.max(-0.5, Math.min(0.5, (e.beta - 45) / 70));
    }, { passive: true });
  }
  ukur();
  requestAnimationFrame(gambar);
}
