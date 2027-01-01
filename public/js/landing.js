// Beranda publik: efek gulir dan angka pemakaian.
import { group } from './util.js';
import { onUsage, loadUsage } from './usage.js';

const diam = matchMedia('(prefers-reduced-motion: reduce)');
const $ = (s) => document.querySelector(s);
let aktif = true, antre = false;

function gulir() {
  antre = false;
  const menu = $('#menu'), y = aktif ? menu.scrollTop : 0, h = innerHeight || 1;
  $('.nav').classList.toggle('solid', y > 24);
  if (diam.matches) return;
  // bola bumi tertinggal di belakang isi halaman dan meredup
  const stage = $('#stage');
  stage.style.transform = y ? `translate3d(0, ${-Math.min(y, h) * 0.28}px, 0)` : '';
  stage.style.opacity = y ? String(Math.max(0.28, 1 - (y / h) * 0.85)) : '';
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
  if (v) $('#menu').scrollTop = 0;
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

  onUsage(({ orang, km }) => {
    // tampil hanya kalau ada angka asli dari server
    $('#usage').hidden = !orang;
    if (!orang) return;
    hitungNaik($('#usageOrang'), orang);
    if (km >= 1e6) {
      $('#usageKm').textContent = (km / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' juta';
    } else hitungNaik($('#usageKm'), km);
  });
  loadUsage();
}
