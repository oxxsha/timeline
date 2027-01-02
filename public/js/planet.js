// Globe beranda: bisa digeser dan diputar, siang di tema terang, malam (lampu kota) di tema gelap.
// WebGL mentah. Tekstur dari tile zoom 3; sebelum tile datang (atau kalau gagal) dipakai peta sederhana buatan sendiri.
import { TileLayer, SOURCES } from './tiles.js';
import { CITIES } from './cities.js';

const MALAM = { url: 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png', maxZoom: 8 };
const diam = matchMedia('(prefers-reduced-motion: reduce)');
const VS = 'attribute vec2 p; varying vec2 v; void main(){ v = p; gl_Position = vec4(p, 0.0, 1.0); }';
const FS = `
precision highp float;
varying vec2 v; uniform float uLat, uLng, uN, uPx, uT; uniform sampler2D uSiang, uMalam;
float acak(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float nois(vec3 p){
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(acak(i), acak(i + vec3(1,0,0)), f.x), mix(acak(i + vec3(0,1,0)), acak(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(acak(i + vec3(0,0,1)), acak(i + vec3(1,0,1)), f.x), mix(acak(i + vec3(0,1,1)), acak(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float awan(vec3 p){
  p += 0.35 * vec3(nois(p * 3.0), nois(p * 3.0 + 7.0), nois(p * 3.0 + 13.0));
  float n = nois(p * 4.0) * 0.55 + nois(p * 9.0) * 0.3 + nois(p * 21.0) * 0.15;
  return smoothstep(0.52, 0.78, n);
}
vec2 petaUv(float lat, float lng){
  float sl = clamp(sin(lat), -0.9962, 0.9962);
  return vec2(fract(lng / 6.28318530718 + 0.5), 0.5 - log((1.0 + sl) / (1.0 - sl)) / 12.5663706144);
}
vec3 bola(float lat, float lng){ return vec3(cos(lat) * sin(lng), sin(lat), cos(lat) * cos(lng)); }
void main(){
  vec2 p = v / 0.84;
  float r = length(p);
  vec3 udara = mix(vec3(0.40, 0.70, 1.0), vec3(0.22, 0.50, 1.0), uN);
  vec3 surya = normalize(vec3(-0.62, 0.48, 0.52));
  if (r > 1.0) {
    // atmosfer lebih tebal di sisi yang kena matahari
    float sisi = 0.35 + 0.65 * max(dot(normalize(p), normalize(surya.xy)), 0.0);
    float g = (exp(-(r - 1.0) * 26.0) * 0.85 + exp(-(r - 1.0) * 9.0) * 0.28) * sisi * smoothstep(1.19, 1.04, r);
    gl_FragColor = vec4(udara * g, g);
    return;
  }
  float z = sqrt(max(0.0, 1.0 - r * r));
  vec3 N = vec3(p, z);
  float s0 = sin(uLat), c0 = cos(uLat);
  float lat = asin(clamp(z * s0 + p.y * c0, -1.0, 1.0));
  float lng = uLng + atan(p.x, z * c0 - p.y * s0);
  vec2 uv = petaUv(lat, lng);
  vec3 siang = pow(texture2D(uSiang, uv).rgb, vec3(0.85));
  // relief: lereng diperkirakan dari beda terang piksel tetangga
  float dx = dot(texture2D(uSiang, uv + vec2(0.0012, 0.0)).rgb - texture2D(uSiang, uv - vec2(0.0012, 0.0)).rgb, vec3(0.33));
  float dy = dot(texture2D(uSiang, uv + vec2(0.0, 0.0012)).rgb - texture2D(uSiang, uv - vec2(0.0, 0.0012)).rgb, vec3(0.33));
  float laut = smoothstep(0.02, 0.14, siang.b - max(siang.r, siang.g * 0.92));
  vec3 Nr = normalize(N + vec3(-dx, dy, 0.0) * 2.2 * (1.0 - laut));
  float terang = smoothstep(-0.22, 0.9, dot(Nr, surya));
  float w = lng + uT * 0.006;
  float aw = awan(bola(lat, w));
  float bayang = awan(bola(lat - 0.012, w - 0.018));
  siang *= (0.14 + 1.22 * terang) * (1.0 - 0.38 * bayang);
  float kilau = pow(max(dot(reflect(-surya, N), vec3(0.0, 0.0, 1.0)), 0.0), 28.0);
  siang += vec3(1.0, 0.93, 0.78) * kilau * laut * 0.6;
  siang = mix(siang, vec3(1.0) * (0.16 + 0.95 * terang), aw * 0.85);
  vec3 m = texture2D(uMalam, uv).rgb;
  float lampu = smoothstep(0.16, 0.75, max(m.r, m.g));
  vec3 malam = m * vec3(0.55, 0.66, 0.95) * (0.55 + 1.1 * terang) + vec3(0.008, 0.016, 0.04);
  malam += vec3(0.05, 0.085, 0.17) * aw * (0.25 + terang);
  malam += vec3(1.0, 0.76, 0.38) * lampu * 1.25 * (1.0 - aw * 0.5);
  vec3 col = mix(siang, malam, uN);
  float tepi = pow(1.0 - z, 2.2);
  col *= 1.0 - 0.35 * pow(1.0 - z, 1.4);
  col += udara * tepi * (0.18 + 1.05 * max(dot(N, surya) + 0.25, 0.0));
  float a = clamp((1.0 - r) * uPx, 0.0, 1.0);
  gl_FragColor = vec4(mix(udara * 0.6, col, a), 1.0);
}`;

// peta cadangan: daratan dari lingkaran kasar, lampu dari daftar kota
const DARAT = [[50,10,18],[55,60,28],[55,105,30],[30,80,20],[35,110,17],[5,20,24],[-15,25,17],[22,10,20],[23,45,11],[0,102,7],[-7,110,5],[0,114,7],[-2,121,5],[-4,138,7],[-25,134,17],[45,-100,27],[65,-110,22],[18,-98,9],[-8,-60,22],[-30,-64,13],[73,-40,14]];
const px = (lng) => (lng + 180) / 360 * 1024;
const py = (lat) => { const s = Math.sin(lat * Math.PI / 180); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 1024; };
function cadangan(malam) {
  const c = document.createElement('canvas'); c.width = c.height = 1024;
  const x = c.getContext('2d');
  x.fillStyle = malam ? '#050b1c' : '#1763a8'; x.fillRect(0, 0, 1024, 1024);
  x.fillStyle = malam ? '#101a30' : '#3f8f55';
  for (const [lat, lng, r] of DARAT) {
    const s = r / Math.cos(lat * Math.PI / 180) / 360 * 1024;
    x.beginPath(); x.ellipse(px(lng), py(lat), s, (py(lat - r) - py(Math.min(84, lat + r))) / 2, 0, 0, 7); x.fill();
  }
  if (malam) {
    x.fillStyle = '#ffc46b';
    for (const k of CITIES) x.fillRect(k.x * 1024 - 1, k.y * 1024 - 1, 2, 2);
  }
  return c;
}

export function initPlanet(wadah) {
  const cv = wadah.querySelector('canvas');
  const gl = cv.getContext('webgl', { premultipliedAlpha: true, alpha: true });
  if (!gl) { wadah.hidden = true; return; }
  const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { console.warn(gl.getProgramInfoLog(pr)); wadah.hidden = true; return; }
  gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(pr, 'p');
  gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const u = Object.fromEntries(['uLat', 'uLng', 'uN', 'uPx', 'uT', 'uSiang', 'uMalam'].map((n) => [n, gl.getUniformLocation(pr, n)]));
  const tekstur = [0, 1].map((i) => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, v] of [['MIN_FILTER', 'LINEAR'], ['MAG_FILTER', 'LINEAR'], ['WRAP_S', 'CLAMP_TO_EDGE'], ['WRAP_T', 'CLAMP_TO_EDGE']]) gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + k], gl[v]);
    return t;
  });
  gl.uniform1i(u.uSiang, 0); gl.uniform1i(u.uMalam, 1);
  const unggah = (i, c) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tekstur[i]); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, c); };
  unggah(0, cadangan(false)); unggah(1, cadangan(true));

  // tile asli menimpa peta cadangan hanya kalau hampir semuanya berhasil
  async function muat(i, sumber) {
    for (const s of sumber) {
      const lapis = new TileLayer(s, { cors: true });
      const c = document.createElement('canvas'); c.width = c.height = 2048;
      const x = c.getContext('2d');
      let ok = 0;
      await Promise.all(Array.from({ length: 64 }, async (_, k) => {
        const img = await lapis.fetchImage(3, k % 8, k >> 3);
        if (img) { x.drawImage(img, (k % 8) * 256, (k >> 3) * 256, 256, 256); ok++; }
      }));
      if (ok > 56) { unggah(i, c); return c; }
    }
    return null;
  }

  // kalau foto malam NASA tidak bisa diambil, malam dibuat dari foto siang yang digelapkan plus lampu kota
  async function muatSemua() {
    const [siang, malam] = await Promise.all([muat(0, [SOURCES.eox, SOURCES.esri]), muat(1, [MALAM])]);
    if (!siang || malam) return;
    const c = document.createElement('canvas'); c.width = c.height = 1024;
    const x = c.getContext('2d');
    x.drawImage(siang, 0, 0, 1024, 1024);
    x.fillStyle = 'rgba(3, 8, 24, 0.84)'; x.fillRect(0, 0, 1024, 1024);
    x.fillStyle = '#ffc46b';
    for (const k of CITIES) x.fillRect(k.x * 1024 - 1, k.y * 1024 - 1, 2, 2);
    unggah(1, c);
  }

  const gelap = () => document.documentElement.dataset.tema !== 'terang';
  let lat = -4, lng = 112, vx = 0, vy = 0, n = gelap() ? 1 : 0, tahan = null, lalu = 0, terlihat = false, jalan = false, dimuat = false, istirahat = 0;

  function gambar(kini) {
    const dt = Math.min(0.05, (kini - lalu) / 1000 || 0); lalu = kini;
    const tuju = gelap() ? 1 : 0;
    n = diam.matches || Math.abs(tuju - n) < 0.004 ? tuju : n + (tuju - n) * (1 - Math.exp(-dt * 5));
    if (!tahan) {
      // sisa dorongan jari, lalu kembali berputar pelan
      lng += vx * dt; lat += vy * dt;
      vx *= Math.exp(-dt * 2.6); vy *= Math.exp(-dt * 4);
      istirahat += dt;
      if (!diam.matches && istirahat > 2) lng += dt * 4 * Math.min(1, istirahat - 2);
    }
    lat = Math.max(-70, Math.min(70, lat));
    const s = Math.round(wadah.clientWidth * Math.min(2, devicePixelRatio || 1));
    if (s && (cv.width !== s || cv.height !== s)) cv.width = cv.height = s;
    gl.viewport(0, 0, cv.width, cv.height);
    gl.uniform1f(u.uLat, lat * Math.PI / 180);
    gl.uniform1f(u.uLng, lng * Math.PI / 180);
    gl.uniform1f(u.uN, n);
    gl.uniform1f(u.uPx, cv.width * 0.42);
    gl.uniform1f(u.uT, diam.matches ? 0 : (kini / 1000) % 1047);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    jalan = terlihat && !document.hidden;
    if (jalan) requestAnimationFrame(gambar);
  }
  const mulai = () => { if (!jalan && terlihat) { jalan = true; lalu = performance.now(); requestAnimationFrame(gambar); } };

  // geser: mendatar dan tegak; di layar sentuh, usapan tegak tetap menggulir halaman (touch-action: pan-y)
  wadah.addEventListener('pointerdown', (e) => { tahan = { x: e.clientX, y: e.clientY, t: e.timeStamp }; vx = vy = 0; wadah.setPointerCapture(e.pointerId); wadah.classList.add('digeser'); });
  wadah.addEventListener('pointermove', (e) => {
    if (!tahan) return;
    const k = 140 / wadah.clientWidth, dx = (e.clientX - tahan.x) * k, dy = (e.clientY - tahan.y) * k;
    const dt = Math.max(0.008, (e.timeStamp - tahan.t) / 1000);
    lng -= dx; lat += dy;
    vx = -dx / dt; vy = dy / dt;
    tahan = { x: e.clientX, y: e.clientY, t: e.timeStamp };
  });
  const lepas = (e) => { if (!tahan) return; if (e.timeStamp - tahan.t > 80) vx = vy = 0; tahan = null; istirahat = 0; wadah.classList.remove('digeser'); };
  wadah.addEventListener('pointerup', lepas);
  wadah.addEventListener('pointercancel', lepas);
  wadah.addEventListener('keydown', (e) => {
    const g = { ArrowLeft: [-60, 0], ArrowRight: [60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] }[e.key];
    if (!g) return;
    e.preventDefault(); [vx, vy] = g; istirahat = 0;
  });

  new IntersectionObserver(([e]) => {
    terlihat = e.isIntersecting;
    if (terlihat && !dimuat) { dimuat = true; muatSemua(); }
    mulai();
  }).observe(wadah);
  document.addEventListener('visibilitychange', mulai);
}
