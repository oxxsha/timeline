// Pemanis beranda: lucide, lenis, gsap, rough notation.
// Semua dimuat dari CDN dengan versi terkunci dan berdiri sendiri: satu gagal, halaman tetap jalan.
const CDN = 'https://cdn.jsdelivr.net/npm/';
const LIB = {
  lucide: CDN + 'lucide@0.460.0/dist/umd/lucide.min.js',
  lenis: CDN + 'lenis@1.3.23/dist/lenis.min.js',
  gsap: CDN + 'gsap@3.15.0/dist/gsap.min.js',
  gulir: CDN + 'gsap@3.15.0/dist/ScrollTrigger.min.js',
  coret: CDN + 'rough-notation@0.5.1/lib/rough-notation.esm.js',
};
const diam = matchMedia('(prefers-reduced-motion: reduce)');
const skrip = (src) => new Promise((ok, gagal) => {
  const s = document.createElement('script');
  s.src = src; s.onload = ok; s.onerror = () => { s.remove(); gagal(new Error('gagal memuat ' + src)); };
  document.head.append(s);
});
const coba = (f) => f().catch((e) => console.warn('[efek]', e.message));

let lenis = null;
export function gulirKe(target) {
  const menu = document.getElementById('menu');
  const el = document.getElementById(target);
  if (lenis) lenis.scrollTo(el ?? 0, { offset: el ? -68 : 0 });
  else if (el) el.scrollIntoView({ behavior: diam.matches ? 'auto' : 'smooth', block: 'start' });
  else menu.scrollTo({ top: 0, behavior: diam.matches ? 'auto' : 'smooth' });
}

async function ikon() {
  await skrip(LIB.lucide);
  // svg bawaan di HTML jadi cadangan; diganti kalau lucide berhasil dimuat
  window.lucide.createIcons({ icons: window.lucide.icons });
}

async function halus() {
  if (diam.matches) return;
  await skrip(LIB.lenis);
  lenis = new window.Lenis({ wrapper: document.getElementById('menu'), content: document.getElementById('menuIsi'), autoRaf: true });
}

async function gerak() {
  if (diam.matches) return;
  const mulai = performance.now();
  await skrip(LIB.gsap);
  await skrip(LIB.gulir);
  const { gsap, ScrollTrigger } = window;
  gsap.registerPlugin(ScrollTrigger);
  // animasi pembuka hanya kalau library datang cepat, supaya teks yang sudah terbaca tidak berkedip
  if (performance.now() - mulai < 900) {
    gsap.from('.hero-judul > *, .hero-aksi > *', { y: 22, opacity: 0, duration: 0.8, ease: 'power3.out', stagger: 0.08, clearProps: 'all' });
    gsap.from('.planet', { scale: 0.9, opacity: 0, duration: 1.2, ease: 'power3.out', clearProps: 'all' });
  }
  lenis?.on('scroll', ScrollTrigger.update);
  for (const grup of document.querySelectorAll('.flow, .fitur, .reaksi-grid')) {
    const kartu = [...grup.children];
    kartu.forEach((k) => k.classList.add('bergerak')); // transisi CSS dimatikan selagi gsap bekerja
    gsap.from(kartu, { y: 36, opacity: 0, duration: 0.7, ease: 'power3.out', stagger: 0.1, clearProps: 'all',
      scrollTrigger: { trigger: grup, scroller: '#menu', start: 'top 88%', once: true },
      onComplete: () => kartu.forEach((k) => k.classList.remove('bergerak')) });
  }
  document.fonts.ready.then(() => ScrollTrigger.refresh());
}

async function coretan() {
  const [{ annotate }] = await Promise.all([import(LIB.coret), document.fonts.ready]);
  const lihat = new IntersectionObserver((es) => {
    for (const e of es) {
      if (!e.isIntersecting) continue;
      lihat.unobserve(e.target);
      const warna = getComputedStyle(e.target).getPropertyValue('--coret').trim();
      // tunggu animasi masuk selesai supaya posisi coretannya pas
      setTimeout(() => annotate(e.target, { type: 'underline', color: warna || '#ffb547', strokeWidth: 3, padding: 2, iterations: 2, multiline: true, animate: !diam.matches }).show(), 1000);
    }
  }, { root: document.getElementById('menu'), threshold: 1 });
  document.querySelectorAll('.coret').forEach((el) => lihat.observe(el));
}

export function initEfek() {
  coba(ikon);
  coba(halus).then(() => coba(gerak));
  coba(coretan);
}
