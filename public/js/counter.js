// Angka "video sudah dibuat" di beranda. Kalau server penghitung belum dipasang, semuanya diam-diam disembunyikan.
import { group } from './util.js';
import { ambilStat, kirimStat } from './api.js';

// angka bergulir seperti odometer
function tampil(total) {
  const meter = document.getElementById('meter'), odo = document.getElementById('odo');
  if (total == null) return;
  meter.classList.remove('hidden');
  const teks = group(total).padStart(4, '0');
  odo.setAttribute('aria-label', group(total));
  if (odo.children.length !== teks.length) {
    odo.innerHTML = [...teks].map((c) => (/\d/.test(c)
      ? `<span class="roda" aria-hidden="true"><span>${'0123456789'.split('').map((d) => `<i>${d}</i>`).join('')}</span></span>`
      : `<b aria-hidden="true">${c}</b>`)).join('');
    odo.getBoundingClientRect(); // supaya putaran pertama ikut beranimasi
  }
  [...teks].forEach((c, i) => { if (/\d/.test(c)) odo.children[i].firstChild.style.transform = `translateY(${-c * 1.34}em)`; });
}

export const muatHitungan = async () => tampil((await ambilStat())?.video ?? null);
export async function tambahHitungan() {
  const n = (await kirimStat({ aksi: 'video' }))?.video ?? null;
  tampil(n);
  return n;
}
