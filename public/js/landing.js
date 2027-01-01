// Beranda publik: parallax (Parallax.js + gulir), muncul-saat-digulir, dan angka "sudah digunakan".
import { group } from './util.js';
import { onUsage, loadUsage } from './usage.js';

const LIB = [
  'https://cdn.jsdelivr.net/npm/parallax-js@3.1.0/dist/parallax.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/parallax/3.1.0/parallax.min.js',
];
const diam = matchMedia('(prefers-reduced-motion: reduce)');
const $ = (s) => document.querySelector(s);
let parallax = null, aktif = true, antre = false;

const muat = (src) => new Promise((ok, gagal) => {
  const s = document.createElement('script');
  s.src = src; s.async = true; s.onload = ok; s.onerror = gagal;
  document.head.appendChild(s);
});

// gerak mengikuti kursor / giroskop; kalau pustakanya tidak bisa diambil, beranda tetap jalan tanpa efek ini
async function pasangParallax() {
  if (diam.matches) return;
  for (const src of LIB) {
    try {
      await muat(src);
      if (!window.Parallax) continue;
      parallax = new window.Parallax($('#scene'), { selector: '.layer', relativeInput: false, scalarX: 5, scalarY: 4, frictionX: 0.08, frictionY: 0.08 });
      if (!aktif) parallax.disable();
      return;
    } catch { /* coba sumber berikutnya */ }
  }
}

function gulir() {
  antre = false;
  const menu = $('#menu'), y = aktif ? menu.scrollTop : 0, h = innerHeight || 1;
  $('.nav').classList.toggle('solid', y > 24);
  if (diam.matches) return;
  // bola bumi tertinggal di belakang isi halaman dan meredup
  const stage = $('#stage');
  stage.style.transform = y ? `translate3d(0, ${-Math.min(y, h) * 0.28}px, 0)` : '';
  stage.style.opacity = y ? String(Math.max(0.28, 1 - (y / h) * 0.85)) : '';
  if (y < h * 1.2) for (const el of document.querySelectorAll('#scene .shift')) el.style.transform = `translate3d(0, ${-y * el.dataset.speed}px, 0)`;
}

// angka menghitung naik ke nilai baru
function hitungNaik(el, ke) {
  const dari = +el.dataset.nilai || 0;
  el.dataset.nilai = ke;
  if (diam.matches || dari === ke) { el.textContent = group(ke); return; }
  const t0 = performance.now();
  const langkah = (now) => {
    if (+el.dataset.nilai !== ke) return;
    const p = Math.min(1, (now - t0) / 900), e = 1 - (1 - p) ** 3;
    el.textContent = group(Math.round(dari + (ke - dari) * e));
    if (p < 1) requestAnimationFrame(langkah);
  };
  requestAnimationFrame(langkah);
}

export function landingAktif(v) {
  aktif = v;
  if (v) { parallax?.enable(); $('#menu').scrollTop = 0; } else parallax?.disable();
  gulir();
}

export function initLanding() {
  const menu = $('#menu');
  menu.addEventListener('scroll', () => { if (!antre) { antre = true; requestAnimationFrame(gulir); } }, { passive: true });
  menu.addEventListener('click', (e) => {
    const ke = e.target.closest('[data-scroll]')?.dataset.scroll;
    if (!ke) return;
    const behavior = diam.matches ? 'auto' : 'smooth';
    if (ke === 'top') menu.scrollTo({ top: 0, behavior });
    else document.getElementById(ke).scrollIntoView({ behavior, block: 'start' });
  });

  const io = new IntersectionObserver((daftar) => {
    for (const d of daftar) if (d.isIntersecting) { d.target.classList.add('in'); io.unobserve(d.target); }
  }, { root: menu, threshold: 0.12 });
  document.querySelectorAll('.reveal').forEach((el) => io.observe(el));

  onUsage(({ total, lokal }) => {
    // tanpa angka global, jangan mengaku-ngaku: tampilkan hitungan perangkat ini saja
    const global = total != null;
    $('#usagePill').hidden = !global;
    if (global) hitungNaik($('[data-count="total"]'), total);
    hitungNaik($('[data-count="shown"]'), global ? total : lokal);
    $('#proofLabel').textContent = global ? 'video sudah diunduh' : 'video diunduh di perangkat ini';
  });
  loadUsage();
  pasangParallax();
}
