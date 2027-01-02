// Tema terang / gelap. Nilai awal dipasang oleh skrip kecil di <head> supaya tidak berkedip.
export function initTema() {
  const akar = document.documentElement, tombol = document.getElementById('btnTema');
  const pasang = (t) => {
    akar.dataset.tema = t;
    tombol.setAttribute('aria-label', t === 'gelap' ? 'Ganti ke mode terang' : 'Ganti ke mode gelap');
    document.querySelector('meta[name="theme-color"]').content = t === 'gelap' ? '#050914' : '#f4f6fb';
  };
  pasang(akar.dataset.tema || 'gelap');
  tombol.addEventListener('click', () => {
    const t = akar.dataset.tema === 'gelap' ? 'terang' : 'gelap';
    pasang(t);
    try { localStorage.setItem('tt-tema', t); } catch { /* diblokir */ }
  });
}
