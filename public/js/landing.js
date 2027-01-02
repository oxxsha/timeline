// Beranda publik: efek gulir dan angka pemakaian.
import { group } from './util.js';
import { initReaksi } from './reaksi.js';
import { onUsage, loadUsage } from './usage.js';
import { initTema } from './tema.js';
import { initPlanet } from './planet.js';
import { initBintang } from './bintang.js';
import { initEfek, gulirKe } from './efek.js';

const diam = matchMedia('(prefers-reduced-motion: reduce)');
const $ = (s) => document.querySelector(s);
let aktif = true, antre = false;

function gulir() {
  antre = false;
  const menu = $('#menu'), y = aktif ? menu.scrollTop : 0, h = innerHeight || 1;
  $('.nav').classList.toggle('solid', y > 24);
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
    gulirKe(ke);
  });

  onUsage(({ orang, km }) => {
    // tampil hanya kalau ada angka asli dari server
    $('#usage').hidden = !orang;
    $('#usageKmBox').hidden = !orang;
    if (!orang) return;
    const kali = km / 40075;
    $('#usageBumi').textContent = kali >= 1 ? `≈ ${kali.toLocaleString('id-ID', { maximumFractionDigits: 1 })}× keliling bumi` : `${Math.round(kali * 100)}% jalan keliling bumi`;
    hitungNaik($('#usageOrang'), orang);
    if (km >= 1e6) {
      $('#usageKm').textContent = (km / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' juta';
    } else hitungNaik($('#usageKm'), km);
  });
  loadUsage();
  initReaksi();
  initTema();
  initPlanet(document.getElementById('planet'));
  initEfek();
  initBintang();
}
