// Renderer bumi 3D untuk Sinematik v2 (WebGL2 mentah, tanpa library).
// Satu bola yang sama dipakai dari luar angkasa sampai dekat permukaan, jadi tidak ada
// sambungan "globe -> peta datar". Isinya: tile satelit ber-LOD, relief gunung, lampu malam,
// atmosfer + bintang, jejak neon 3D, lalu bloom + vinyet.
import { TileLayer, SOURCES } from './tiles.js';
import { clamp } from './util.js';

export const LAMPU = {
  url: 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png',
  maxZoom: 8,
};
export const ELEVASI = { url: 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png', maxZoom: 12 };

export const R_KM = 6371;
export let LEBIH_TINGGI = 2.8;
export const setRelief = (v) => { if (v === LEBIH_TINGGI) return false; LEBIH_TINGGI = v; return true; }; // relief dilebihkan supaya gunung terbaca dari jauh
const GRID = 32;
// jatah tile per frame. Kalau mentok, sebagian wilayah ganti-ganti level detail (peta "berdenyut").
// Mode Ultra butuh sampai ~600 tile; HP dibatasi supaya tidak kehabisan memori.
const HP = globalThis.matchMedia?.('(pointer: coarse)').matches;
const MAKS_TILE = HP ? 360 : 700;
const MAKS_TEKSTUR = HP ? 520 : 1000;
const RAD = Math.PI / 180;

export const ecef = (lat, lng, r = 1) => {
  const a = lat * RAD, o = lng * RAD;
  return [r * Math.cos(a) * Math.sin(o), r * Math.sin(a), r * Math.cos(a) * Math.cos(o)];
};
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const panjang = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const l = panjang(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const latMerc = (y) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) / RAD;

// kamera: target di permukaan, jarak d (jari-jari bumi = 1), heading & pitch dalam derajat
export function kamera({ lat, lng, d, h, p }, w, h2, sasaranY = 0.47) {
  const T = ecef(lat, lng), U = T;
  const E = [Math.cos(lng * RAD), 0, -Math.sin(lng * RAD)];
  const N = cross(U, E);
  const maju = norm(add([N[0] * Math.cos(h * RAD), N[1] * Math.cos(h * RAD), N[2] * Math.cos(h * RAD)], E, Math.sin(h * RAD)));
  const cp = Math.cos(p * RAD), sp = Math.sin(p * RAD);
  const mata = add(add(T, U, d * cp), maju, -d * sp);
  const F = norm(add(T, mata, -1));
  const atas = norm(add([maju[0] * cp, maju[1] * cp, maju[2] * cp], U, sp));
  const Rt = norm(cross(F, atas));
  const Up = cross(Rt, F);
  const lanskap = w > h2;
  const ty = Math.tan((lanskap ? 19 : 21) * RAD), tx = ty * (w / h2);
  const jauhMata = panjang(mata), ufuk = Math.sqrt(Math.max(0, jauhMata * jauhMata - 1));
  const near = Math.max(2e-6, (jauhMata - 1) * 0.05), far = ufuk + d * 3 + 0.3;
  const oy = 1 - 2 * sasaranY;
  return { mata, F, R: Rt, U: Up, tx, ty, oy, near, far, w, h: h2, T };
}

// titik dunia -> layar (piksel). null bila di belakang kamera / di balik cakrawala
export function proyeksi(cam, p) {
  const q = add(p, cam.mata, -1), z = dot(q, cam.F);
  if (z <= cam.near || dot(p, cam.mata) < 0.9995) return null;
  return [((dot(q, cam.R) / (z * cam.tx)) + 1) * 0.5 * cam.w, (1 - (dot(q, cam.U) / (z * cam.ty) + cam.oy)) * 0.5 * cam.h];
}

// proyeksi * view * geser(asal), dihitung di presisi ganda supaya tidak bergetar saat dekat
function mvp(cam, asal) {
  const q = add(asal, cam.mata, -1);
  const rows = [cam.R, cam.U, cam.F], t = [dot(q, cam.R), dot(q, cam.U), dot(q, cam.F)];
  const A = (cam.far + cam.near) / (cam.far - cam.near), B = (-2 * cam.far * cam.near) / (cam.far - cam.near);
  const m = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    const x = c < 3 ? rows[0][c] : t[0], y = c < 3 ? rows[1][c] : t[1], z = c < 3 ? rows[2][c] : t[2];
    m[c * 4] = x / cam.tx;
    m[c * 4 + 1] = y / cam.ty + cam.oy * z;
    m[c * 4 + 2] = A * z + (c === 3 ? B : 0);
    m[c * 4 + 3] = z;
  }
  return m;
}

// ---------- shader ----------
const VS_LAYAR = `#version 300 es
out vec2 vUv;
void main(){ vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0); vUv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`;

const FS_LANGIT = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform vec3 uEye, uF, uR, uU; uniform vec3 uTan; uniform float uW;
float hash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
void main(){
  vec2 n = vUv * 2.0 - 1.0;
  vec3 d = normalize(uF + uR * n.x * uTan.x + uU * (n.y - uTan.z) * uTan.y);
  float b = dot(uEye, d);
  float r = length(uEye - d * min(b, 0.0));
  vec3 col = vec3(0.006, 0.012, 0.032);
  if (b < 0.0 && r < 1.0) { o = vec4(0.008, 0.022, 0.056, 1.0); return; }
  float alt = max(0.0, r - 1.0);
  float dekat = clamp((length(uEye) - 1.0) * 3.0, 0.0, 1.0);
  float tipis = mix(120.0, 85.0, dekat), lebar = mix(22.0, 14.0, dekat);
  vec3 P = normalize(uEye - d * min(b, 0.0));
  float bulan = clamp(dot(P, normalize(uR * -0.75 + uU * 0.65)) * 0.5 + 0.5, 0.0, 1.0);
  float terang = 0.25 + 1.1 * bulan * bulan * bulan;
  col += vec3(0.20, 0.45, 0.85) * exp(-alt * tipis) * terang * 0.75;
  col += vec3(0.06, 0.16, 0.42) * exp(-alt * lebar) * terang * 0.6;
  col += vec3(0.30, 0.17, 0.08) * exp(-alt * 380.0) * (1.0 - dekat) * 0.0 + vec3(0.22, 0.13, 0.07) * exp(-alt * 300.0) * dekat * 0.5;
  float langit = smoothstep(0.0, 0.05, alt);
  float pita = dot(d, normalize(vec3(0.45, 0.75, -0.48)));
  col += vec3(0.030, 0.034, 0.062) * exp(-pita * pita * 22.0) * langit;
  for (int i = 0; i < 2; i++) {
    float besar = float(i);
    vec3 q = d * mix(430.0, 170.0, besar);
    vec3 g = floor(q);
    float s = hash(g), ambang = mix(0.975, 0.988, besar);
    if (s > ambang) {
      float f = 1.0 - smoothstep(0.08, 0.6, length(fract(q) - 0.5));
      float acak = hash(g + 7.0);
      float kelip = mix(1.0, 0.7 + 0.45 * sin(uW * (1.5 + 3.0 * acak) + acak * 40.0), besar);
      vec3 warna = mix(vec3(0.65, 0.78, 1.0), vec3(1.0, 0.90, 0.74), acak);
      col += warna * f * kelip * mix(0.85, 1.7, besar) * (0.45 + 0.55 * (s - ambang) / (1.0 - ambang)) * langit;
    }
  }
  o = vec4(col, 1.0);
}`;

const VS_TANAH = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec2 aUv; layout(location=2) in vec2 aSlope; layout(location=3) in float aH;
uniform mat4 uM; uniform vec3 uO;
out vec2 vUv; out vec2 vSlope; out float vH; out vec3 vW;
void main(){ vUv = aUv; vSlope = aSlope; vH = aH; vW = uO + aPos; gl_Position = uM * vec4(aPos, 1.0); }`;

const FS_TANAH = `#version 300 es
precision highp float;
in vec2 vUv; in vec2 vSlope; in float vH; in vec3 vW; out vec4 o;
uniform sampler2D uSat, uLamp;
uniform vec3 uTSat, uTLamp;           // offset.xy, skala
uniform vec3 uEye; uniform float uAdaSat, uAdaLamp, uGelap, uKuat;
uniform vec4 uZona[8]; uniform int uNZona;
void main(){
  vec3 N = normalize(vW);
  vec3 sat = vec3(0.03, 0.07, 0.10);
  if (uAdaSat > 0.5) {
    vec2 uv = uTSat.xy + vUv * uTSat.z;
    sat = texture(uSat, uv, -0.4).rgb;
    sat = clamp(sat + (sat - texture(uSat, uv, 1.5).rgb) * 0.7, 0.0, 1.0); // unsharp mask
  }
  vec3 col;
  float air = 0.0;
  if (uGelap > 0.5) col = sat * 1.15;
  else {
    float lum = dot(sat, vec3(0.299, 0.587, 0.114));
    air = (1.0 - smoothstep(0.5, 12.0, vH)) * smoothstep(-0.01, 0.07, sat.b - sat.r) * (1.0 - smoothstep(0.35, 0.6, lum));
    col = mix(vec3(lum), sat, 0.82);
    col = pow(col, vec3(1.05)) * vec3(0.70, 0.80, 0.86);
    vec3 n = normalize(vec3(-vSlope, 1.0));
    float s = max(0.0, dot(n, normalize(vec3(-0.62, 0.55, 0.52))));
    col *= mix(0.30 + 1.38 * s, 1.0, air);
    col = mix(col, vec3(0.010, 0.032, 0.078) + sat * vec3(0.03, 0.07, 0.10), air);
  }
  if (uAdaLamp > 0.5) {
    vec3 l = texture(uLamp, uTLamp.xy + vUv * uTLamp.z).rgb;
    // warna daratan Black Marble kebiruan; hanya cahaya hangat/putih yang diambil
    float c = smoothstep(0.17, 0.92, l.r * 1.15 - l.b * 0.18) * (1.0 - air * 0.85);
    float butir = clamp(0.2 + 2.6 * dot(sat, vec3(0.3, 0.6, 0.1)), 0.3, 1.5);
    // inti kota dibatasi supaya tetap bertekstur, tidak jadi bercak putih
    vec3 cahaya = mix(vec3(0.93, 0.58, 0.24), vec3(1.0, 0.88, 0.62), c * c) * c * butir * uKuat;
    col += cahaya * (1.0 - col * 0.6);
  }
  for (int i = 0; i < uNZona; i++) {
    float k = 1.0 - smoothstep(uZona[i].w * 0.85, uZona[i].w, distance(N, uZona[i].xyz));
    col = mix(col, vec3(0.07, 0.10, 0.15), k);
  }
  vec3 V = normalize(uEye - vW);
  float miring = 1.0 - clamp(dot(N, V), 0.0, 1.0);
  col = mix(col, vec3(0.030, 0.082, 0.180), pow(miring, 3.0) * 0.8);
  col += vec3(0.16, 0.34, 0.68) * pow(miring, 7.0) * 0.55;
  o = vec4(col, 1.0);
}`;

const VS_RUTE = `#version 300 es
layout(location=0) in vec3 aA; layout(location=1) in vec3 aB; layout(location=2) in vec4 aK; // sisi, ujung, uA, uB
uniform mat4 uM; uniform vec3 uO, uEye; uniform vec2 uVp; uniform float uLebar, uNear;
out float vSisi; out float vU; out float vVis;
void main(){
  vec4 a = uM * vec4(aA, 1.0), b = uM * vec4(aB, 1.0);
  if (a.w < uNear && b.w >= uNear) a = mix(a, b, (uNear - a.w) / (b.w - a.w));
  if (b.w < uNear && a.w >= uNear) b = mix(b, a, (uNear - b.w) / (a.w - b.w));
  vec2 sa = a.xy / a.w * uVp * 0.5, sb = b.xy / b.w * uVp * 0.5;
  vec2 d = sb - sa; float L = length(d); d = L > 0.001 ? d / L : vec2(1.0, 0.0);
  vec4 c = aK.y < 0.5 ? a : b;
  vec2 off = (vec2(-d.y, d.x) * aK.x + d * (aK.y < 0.5 ? -0.35 : 0.35)) * uLebar;
  c.xy += off * 2.0 / uVp * c.w;
  vSisi = aK.x; vU = aK.y < 0.5 ? aK.z : aK.w;
  vec3 p = uO + (aK.y < 0.5 ? aA : aB);
  vVis = dot(p, uEye) - 0.9995;
  gl_Position = c;
}`;

const FS_RUTE = `#version 300 es
precision highp float;
in float vSisi; in float vU; in float vVis; out vec4 o;
uniform vec3 uWarna; uniform float uP, uAktif, uAlpha, uInti;
void main(){
  if (vU > uP || vVis < 0.0) discard;
  float d = abs(vSisi);
  float inti = 1.0 - smoothstep(uInti - 0.07, uInti + 0.07, d);
  float pendar = exp(-d * d * 5.0) * 0.24;
  // ruas yang sedang berjalan: lebih terang, kepalanya memutih
  float aktif = step(uAktif, vU);
  float kepala = aktif * smoothstep(uP - 0.28, uP, vU);
  float a = max(inti, pendar) * mix(uAlpha, 1.0, aktif);
  vec3 c = mix(uWarna, vec3(1.0), inti * (0.02 + 0.5 * kepala));
  o = vec4(c * a, a);
}`;

const FS_KABUR = `#version 300 es
precision mediump float;
in vec2 vUv; out vec4 o; uniform sampler2D uT; uniform vec2 uD; uniform float uAmbang;
vec3 s(vec2 p){ vec3 c = texture(uT, p).rgb; return max(c - uAmbang, 0.0) / max(0.001, 1.0 - uAmbang); }
void main(){
  vec3 c = s(vUv) * 0.227;
  c += (s(vUv + uD * 1.385) + s(vUv - uD * 1.385)) * 0.316;
  c += (s(vUv + uD * 3.231) + s(vUv - uD * 3.231)) * 0.070;
  o = vec4(c, 1.0);
}`;

const FS_AKHIR = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uAdegan, uRute, uB1, uB2, uH1, uH2; uniform float uWaktu, uRedup;
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){
  vec3 c = texture(uAdegan, vUv).rgb;
  c += texture(uH1, vUv).rgb * 0.10 + texture(uH2, vUv).rgb * 0.16;
  c *= 1.0 - uRedup;
  vec4 r = texture(uRute, vUv);
  c = c * (1.0 - r.a * 0.55) + r.rgb;
  c += texture(uB1, vUv).rgb * 0.28 + texture(uB2, vUv).rgb * 0.38;
  vec2 q = vUv - vec2(0.5, 0.53);
  c *= 1.0 - smoothstep(0.18, 0.78, dot(q, q) * 1.7) * 0.62;
  c = mix(c, 1.0 - exp(-c * 2.2), smoothstep(0.75, 1.3, max(c.r, max(c.g, c.b))));
  c += (hash(gl_FragCoord.xy + fract(uWaktu) * 91.0) - 0.5) * 0.006;
  o = vec4(c, 1.0);
}`;

export class Bumi {
  constructor() {
    this.cv = document.createElement('canvas');
    const gl = (this.gl = this.cv.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' }));
    this.ok = false;
    if (!gl) return;
    try { this._init(); this.ok = true; } catch (e) { console.warn('[bumi]', e.message); }
    this.cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.ok = false; });
    this.cv.addEventListener('webglcontextrestored', () => { try { this._init(); this.ok = true; } catch (e) { console.warn('[bumi]', e.message); } });
  }

  _program(vs, fs) {
    const gl = this.gl;
    const sh = (t, src) => {
      const s = gl.createShader(t);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const n = gl.getActiveUniform(p, i).name.replace('[0]', '');
      u[n] = gl.getUniformLocation(p, n);
    }
    return { p, u };
  }

  _init() {
    const gl = this.gl;
    this.prog = {
      langit: this._program(VS_LAYAR, FS_LANGIT), tanah: this._program(VS_TANAH, FS_TANAH), rute: this._program(VS_RUTE, FS_RUTE),
      kabur: this._program(VS_LAYAR, FS_KABUR), akhir: this._program(VS_LAYAR, FS_AKHIR),
    };
    this.kosong = gl.createVertexArray();
    this.tex = new Map(); this.mesh = new Map(); this.dem = new Map(); this.fbo = null; this.rute = [];
    this.frameNo = 0;
    // filter anisotropik: tekstur tetap tajam walau dilihat miring
    this.aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    // indeks grid + rok tepi (menutup celah antar level detail)
    const idx = [], n = GRID + 1;
    for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
      const a = y * n + x;
      idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
    }
    this.tepi = [];
    for (let x = 0; x < GRID; x++) this.tepi.push(x);
    for (let y = 0; y < GRID; y++) this.tepi.push(y * n + GRID);
    for (let x = GRID; x > 0; x--) this.tepi.push(GRID * n + x);
    for (let y = GRID; y > 0; y--) this.tepi.push(y * n);
    const m = this.tepi.length;
    for (let i = 0; i < m; i++) {
      const a = this.tepi[i], b = this.tepi[(i + 1) % m], c = n * n + i, d = n * n + ((i + 1) % m);
      idx.push(a, c, b, b, c, d);
    }
    this.ibo = gl.createBuffer();
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
    this.nIdx = idx.length;
  }

  // ---------- sumber ----------
  setSumber(sumber) {
    const key = sumber.map((s) => s.url).join('|');
    if (this.key === key) return;
    this.key = key;
    this.rantai = sumber;
    this.gelap = sumber[0] === SOURCES.cartoDark;
    const buat = (s) => new TileLayer(s, { cors: true, maxCache: HP ? 700 : 1500, concurrency: 14 });
    this.sat = sumber[0] ? buat(sumber[0]) : null;
    if (this.sat) this.sat.onFail = () => { if (sumber.length > 1) { this.setSumber(sumber.slice(1)); } };
    this.lamp ??= buat(LAMPU);
    this.elev ??= buat(ELEVASI);
    if (this.gl) { for (const t of this.tex.values()) this.gl.deleteTexture(t); this.tex.clear(); }
  }
  get lampuGagal() { return !this.lamp || (this.lamp.ok === 0 && this.lamp.err >= 4); }

  // tile terbaik yang sudah ada (diri sendiri atau leluhur) + transformasi uv
  _ambil(layer, z, x, y, maxZ, prio) {
    const zt = Math.min(z, maxZ);
    for (let up = z - zt; z - up >= 0; up++) {
      const e = layer._entry(z - up, x >> up, y >> up);
      if (up === z - zt) { layer._need(e, prio); if (e.state !== 'ok' && !(e.state === 'err' && e.coba >= 3)) this.kurang++; }
      if (e.state === 'ok') {
        const f = 2 ** up;
        return { e, t: [(x % f) / f, (y % f) / f, 1 / f] };
      }
      if (z - up <= 3) layer._need(e, -10 + z - up);
    }
    return null;
  }

  _tekstur(layer, e) {
    const gl = this.gl, k = layer.src.url.length + ':' + layer.src.url.slice(8, 30) + e.key;
    let t = this.tex.get(k);
    if (t) { this.tex.delete(k); this.tex.set(k, t); return t; }
    t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, e.img);
    gl.generateMipmap(gl.TEXTURE_2D);
    const an = this.aniso;
    if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.tex.set(k, t);
    if (this.tex.size > MAKS_TEKSTUR) {
      const [lama, v] = this.tex.entries().next().value;
      gl.deleteTexture(v); this.tex.delete(lama);
    }
    return t;
  }

  _tinggiTile(e) {
    let h = this.dem.get(e.key);
    if (h) return h;
    const c = (this._cdem ??= Object.assign(document.createElement('canvas'), { width: 256, height: 256 }));
    const x = (this._xdem ??= c.getContext('2d', { willReadFrequently: true }));
    x.clearRect(0, 0, 256, 256);
    x.drawImage(e.img, 0, 0, 256, 256);
    const d = x.getImageData(0, 0, 256, 256).data;
    h = new Float32Array(65536);
    for (let i = 0; i < 65536; i++) h[i] = Math.max(0, d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768);
    this.dem.set(e.key, h);
    if (this.dem.size > 160) this.dem.delete(this.dem.keys().next().value);
    return h;
  }

  // ---------- mesh tile ----------
  _mesh(T) {
    const gl = this.gl, { z, x, y } = T;
    const dz = Math.min(z, 9);
    const dem = z >= 4 ? this._ambil(this.elev, z, x, y, dz, T.prio + 0.5) : null;
    const versi = (dem ? dem.e.z : -1) + LEBIH_TINGGI * 100;
    let m = this.mesh.get(T.key);
    if (m && m.versi === versi) { m.f = this.frameNo; return m; }
    const h = dem ? this._tinggiTile(dem.e) : null;
    const n = GRID + 1, nz = 2 ** z, total = n * n + this.tepi.length;
    const data = new Float32Array(total * 8);
    const tinggi = new Float32Array(n * n);
    if (h) {
      const [ox, oy, s] = dem.t;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const px = clamp((ox + (i / GRID) * s) * 255, 0, 255), py = clamp((oy + (j / GRID) * s) * 255, 0, 255);
        const ix = Math.min(254, px | 0), iy = Math.min(254, py | 0), fx = px - ix, fy = py - iy, k = iy * 256 + ix;
        tinggi[j * n + i] = (h[k] * (1 - fx) + h[k + 1] * fx) * (1 - fy) + (h[k + 256] * (1 - fx) + h[k + 257] * fx) * fy;
      }
    }
    const O = T.asal;
    for (let j = 0; j < n; j++) {
      let lat = latMerc((y + j / GRID) / nz);
      if (y === 0 && j === 0) lat = 89.9;
      if (y === nz - 1 && j === GRID) lat = -89.9;
      const sel = ((40075016 * Math.max(0.08, Math.cos(lat * RAD))) / nz) / GRID; // meter per sel
      for (let i = 0; i < n; i++) {
        const k = j * n + i, lng = ((x + i / GRID) / nz) * 360 - 180;
        const p = ecef(lat, lng, 1 + (tinggi[k] * LEBIH_TINGGI) / (R_KM * 1000));
        const sx = (tinggi[j * n + Math.min(GRID, i + 1)] - tinggi[j * n + Math.max(0, i - 1)]) / (sel * (i > 0 && i < GRID ? 2 : 1));
        const sy = (tinggi[Math.max(0, j - 1) * n + i] - tinggi[Math.min(GRID, j + 1) * n + i]) / (sel * (j > 0 && j < GRID ? 2 : 1));
        const skala = LEBIH_TINGGI * clamp(3.4 - z * 0.14, 1.4, 2.8);
        data.set([p[0] - O[0], p[1] - O[1], p[2] - O[2], i / GRID, j / GRID, sx * skala, sy * skala, tinggi[k]], k * 8);
      }
    }
    const turun = (6.3 / nz) * 0.035;
    this.tepi.forEach((k, i) => {
      const a = data.subarray(k * 8, k * 8 + 8), b = data.subarray((n * n + i) * 8, (n * n + i) * 8 + 8);
      b.set(a);
      const w = norm([a[0] + O[0], a[1] + O[1], a[2] + O[2]]);
      b[0] -= w[0] * turun; b[1] -= w[1] * turun; b[2] -= w[2] * turun;
    });
    if (!m) {
      m = { vao: gl.createVertexArray(), vbo: gl.createBuffer() };
      gl.bindVertexArray(m.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.vbo);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
      [[0, 3, 0], [1, 2, 3], [2, 2, 5], [3, 1, 7]].forEach(([l, s, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, s, gl.FLOAT, false, 32, o * 4); });
      this.mesh.set(T.key, m);
    }
    gl.bindVertexArray(m.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, m.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    m.versi = versi; m.f = this.frameNo;
    if (this.mesh.size > MAKS_TILE + 200) for (const [k, v] of this.mesh) if (v.f < this.frameNo - 30) { gl.deleteVertexArray(v.vao); gl.deleteBuffer(v.vbo); this.mesh.delete(k); }
    return m;
  }

  // ---------- pilih tile (quadtree, melebar dulu) ----------
  _pilih(cam, mutu) {
    const fokus = cam.h / (2 * cam.ty);
    const jm = panjang(cam.mata), dirMata = norm(cam.mata), ufuk = Math.acos(Math.min(1, 1 / jm)) + 0.03;
    const maxZ = Math.min(13, this.sat?.src.maxZoom ?? 6);
    const tile = (z, x, y) => {
      const nz = 2 ** z, lat0 = latMerc(y / nz), lat1 = latMerc((y + 1) / nz);
      const lng0 = (x / nz) * 360 - 180, lng1 = ((x + 1) / nz) * 360 - 180;
      const asal = ecef((lat0 + lat1) / 2, (lng0 + lng1) / 2);
      let r = 0;
      const titik = [];
      for (const a of [y === 0 ? 89 : lat0, (lat0 + lat1) / 2, y === nz - 1 ? -89 : lat1]) for (const o of [lng0, (lng0 + lng1) / 2, lng1]) {
        const p = ecef(a, o);
        titik.push(p);
        r = Math.max(r, panjang(add(p, asal, -1)));
      }
      return { z, x, y, key: z + '/' + x + '/' + y, asal, r: r * 1.04 + 0.002, titik, lat: (lat0 + lat1) / 2 };
    };
    const tampak = (t) => {
      const sudut = Math.acos(clamp(dot(t.asal, dirMata), -1, 1)), lebar = 2 * Math.asin(Math.min(1, t.r / 2));
      if (sudut > ufuk + lebar) return false;
      const q = add(t.asal, cam.mata, -1), x = dot(q, cam.R), y = dot(q, cam.U), z = dot(q, cam.F), r = t.r;
      if (z < -r) return false;
      if (Math.abs(x) - z * cam.tx > r * Math.hypot(1, cam.tx)) return false;
      const atas = cam.ty * (1 - cam.oy), bawah = cam.ty * (1 + cam.oy);
      if (y - z * atas > r * Math.hypot(1, atas)) return false;
      if (-y - z * bawah > r * Math.hypot(1, bawah)) return false;
      return true;
    };
    const antre = [], hasil = [];
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) antre.push(tile(2, x, y));
    for (let i = 0; i < antre.length; i++) {
      const t = antre[i];
      if (!tampak(t)) continue;
      let dekat = panjang(add(cam.mata, t.asal, -1)) - t.r * 0.6;
      for (const p of t.titik) dekat = Math.min(dekat, panjang(add(cam.mata, p, -1)));
      dekat = Math.max(dekat, (jm - 1) * 0.8);
      const px = ((2 * Math.PI * Math.max(0.15, Math.cos(t.lat * RAD))) / 2 ** t.z / dekat) * fokus;
      if (px > 360 / mutu && t.z < maxZ && hasil.length + (antre.length - i) < MAKS_TILE) {
        for (let k = 0; k < 4; k++) antre.push(tile(t.z + 1, t.x * 2 + (k & 1), t.y * 2 + (k >> 1)));
      } else {
        t.prio = dekat / Math.max(1e-4, jm - 1);
        hasil.push(t);
      }
    }
    return hasil;
  }

  _mulai() { for (const L of [this.sat, this.lamp, this.elev]) L?.beginFrame(); this.kurang = 0; }
  _selesai() { for (const L of [this.sat, this.lamp, this.elev]) L?.endFrame(); }

  // muat di muka tile untuk beberapa pandangan
  muat(daftarCam) {
    if (!this.ok) return;
    this._mulai();
    for (const cam of daftarCam) for (const t of this._pilih(cam, 1)) {
      if (this.sat) this._ambil(this.sat, t.z, t.x, t.y, this.sat.src.maxZoom, t.prio);
      if (!this.gelap) this._ambil(this.lamp, t.z, t.x, t.y, LAMPU.maxZoom, t.prio + 1);
    }
    this._selesai();
  }

  // ---------- rute ----------
  // tinggi permukaan (meter) di lat/lng, dari DEM tingkat z
  tinggiDi(lat, lng, z, minta = true) {
    const n = 2 ** z, mx = ((lng + 180) / 360) * n;
    const s = Math.sin(clamp(lat, -85, 85) * RAD);
    const my = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n;
    const e = this.elev._entry(z, ((Math.floor(mx) % n) + n) % n, clamp(Math.floor(my), 0, n - 1));
    if (e.state !== 'ok') { if (minta) this.elev._need(e, 2); return e.state === 'err' ? 0 : null; }
    const h = this._tinggiTile(e);
    return h[(Math.min(255, ((my % 1) * 256) | 0) << 8) + Math.min(255, ((mx % 1) * 256) | 0)];
  }

  // grup = [{warna:[r,g,b], lebar, alpha, garis:[[{lat,lng,u,lift}]]}]
  setRute(grup, zDem) {
    const gl = this.gl;
    if (!gl) return;
    for (const r of this.rute) { gl.deleteVertexArray(r.vao); gl.deleteBuffer(r.vbo); }
    this.rute = [];
    this.ruteKurang = false;
    this.elev?.beginFrame();
    for (const g of grup) {
      let seg = 0;
      for (const l of g.garis) seg += l.length - 1;
      if (seg <= 0) continue;
      const asal = ecef(g.garis[0][0].lat, g.garis[0][0].lng);
      const data = new Float32Array(seg * 6 * 10);
      let o = 0;
      const titik = (q) => {
        let h = this.tinggiDi(q.lat, q.lng, zDem);
        if (h === null) { this.ruteKurang = true; h = 0; }
        const p = ecef(q.lat, q.lng, 1 + (h * LEBIH_TINGGI + 250) / (R_KM * 1000) + (q.lift || 0));
        return [p[0] - asal[0], p[1] - asal[1], p[2] - asal[2]];
      };
      for (const l of g.garis) {
        let a = titik(l[0]);
        for (let i = 1; i < l.length; i++) {
          const b = titik(l[i]), ua = l[i - 1].u, ub = l[i].u;
          for (const [s, e] of [[-1, 0], [1, 0], [-1, 1], [-1, 1], [1, 0], [1, 1]]) {
            data.set([a[0], a[1], a[2], b[0], b[1], b[2], s, e, ua, ub], o);
            o += 10;
          }
          a = b;
        }
      }
      const vao = gl.createVertexArray(), vbo = gl.createBuffer();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      [[0, 3, 0], [1, 3, 3], [2, 4, 6]].forEach(([loc, s, off]) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, s, gl.FLOAT, false, 40, off * 4); });
      this.rute.push({ vao, vbo, n: seg * 6, asal, g });
    }
    this.elev?.endFrame();
    gl.bindVertexArray(null);
  }

  // ---------- framebuffer ----------
  _target(w, h, depth) {
    const gl = this.gl, tex = gl.createTexture(), fb = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    let rb = null;
    if (depth) {
      rb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
    }
    return { tex, fb, rb, w, h };
  }
  _fbo(w, h) {
    if (this.fbo && this.fbo.w === w && this.fbo.h === h) return this.fbo;
    const gl = this.gl;
    if (this.fbo) for (const t of Object.values(this.fbo.t)) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); if (t.rb) gl.deleteRenderbuffer(t.rb); }
    const q = (d) => [Math.max(2, Math.round(w / d)), Math.max(2, Math.round(h / d))];
    this.cv.width = w; this.cv.height = h;
    this.fbo = {
      w, h,
      t: {
        adegan: this._target(w, h, true), rute: this._target(w, h),
        a1: this._target(...q(4)), a2: this._target(...q(4)), a3: this._target(...q(10)), a4: this._target(...q(10)),
        h1: this._target(...q(4)), h2: this._target(...q(4)), h3: this._target(...q(10)), h4: this._target(...q(10)),
      },
    };
    return this.fbo;
  }
  _layar(prog, target, set) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target?.fb || null);
    gl.viewport(0, 0, target?.w || this.fbo.w, target?.h || this.fbo.h);
    gl.useProgram(prog.p);
    set(prog.u);
    gl.bindVertexArray(this.kosong);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  _bind(unit, tex, loc) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(loc, unit); }

  // cam = hasil kamera(). rute digambar sampai progres global P (indeks perjalanan + fraksi)
  render(cam, { P = 0, aktif = 0, skala = 1, zona = [], waktu = 0, redup = 0, mutu = 1, alphaRute = 1 }) {
    const gl = this.gl;
    if (!this.ok) return null;
    this.frameNo++;
    const f = this._fbo(cam.w, cam.h);
    this._mulai();
    const tiles = this._pilih(cam, mutu);

    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.activeTexture(gl.TEXTURE0);
    this._layar(this.prog.langit, f.t.adegan, (u) => {
      gl.uniform3fv(u.uEye, cam.mata); gl.uniform3fv(u.uF, cam.F); gl.uniform3fv(u.uR, cam.R); gl.uniform3fv(u.uU, cam.U);
      gl.uniform3f(u.uTan, cam.tx, cam.ty, cam.oy);
      gl.uniform1f(u.uW, waktu);
    });

    // tanah
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.clear(gl.DEPTH_BUFFER_BIT);
    const T = this.prog.tanah;
    gl.useProgram(T.p);
    gl.uniform3fv(T.u.uEye, cam.mata);
    gl.uniform1f(T.u.uGelap, this.gelap ? 1 : 0);
    const z8 = new Float32Array(32);
    zona.slice(0, 8).forEach((z, i) => z8.set([...ecef(z.lat, z.lng), z.r / R_KM], i * 4));
    gl.uniform4fv(T.u.uZona, z8);
    gl.uniform1i(T.u.uNZona, Math.min(8, zona.length));
    for (const t of tiles) {
      const sat = this.sat && this._ambil(this.sat, t.z, t.x, t.y, this.sat.src.maxZoom, t.prio);
      const lamp = !this.gelap && this.sat && this._ambil(this.lamp, t.z, t.x, t.y, LAMPU.maxZoom, t.prio + 1);
      const m = this._mesh(t);
      gl.bindVertexArray(m.vao);
      // unit 0 & 1 selalu terisi tekstur yang sah
      const a = sat ? this._tekstur(this.sat, sat.e) : null, b = lamp ? this._tekstur(this.lamp, lamp.e) : null;
      this._bind(0, a, T.u.uSat); this._bind(1, b, T.u.uLamp);
      gl.uniform1f(T.u.uKuat, clamp(0.72 - (t.z - 5) * 0.08, 0.3, 0.72));
      gl.uniform1f(T.u.uAdaSat, a ? 1 : 0); gl.uniform1f(T.u.uAdaLamp, b ? 1 : 0);
      if (sat) gl.uniform3fv(T.u.uTSat, sat.t);
      if (lamp) gl.uniform3fv(T.u.uTLamp, lamp.t);
      gl.uniformMatrix4fv(T.u.uM, false, mvp(cam, t.asal));
      gl.uniform3fv(T.u.uO, t.asal);
      gl.drawElements(gl.TRIANGLES, this.nIdx, gl.UNSIGNED_SHORT, 0);
    }
    this._selesai();

    // rute ke lapisan sendiri; MAX supaya sambungan dan tumpukan tidak jadi putih menyilaukan
    gl.disable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f.t.rute.fb);
    gl.viewport(0, 0, cam.w, cam.h);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE);
    const R = this.prog.rute;
    gl.useProgram(R.p);
    gl.uniform3fv(R.u.uEye, cam.mata);
    gl.uniform2f(R.u.uVp, cam.w, cam.h);
    gl.uniform1f(R.u.uNear, cam.near * 1.5);
    gl.uniform1f(R.u.uP, P);
    gl.uniform1f(R.u.uAktif, aktif);
    for (const r of this.rute) {
      gl.bindVertexArray(r.vao);
      gl.uniformMatrix4fv(R.u.uM, false, mvp(cam, r.asal));
      gl.uniform3fv(R.u.uO, r.asal);
      gl.uniform3fv(R.u.uWarna, r.g.warna);
      gl.uniform1f(R.u.uLebar, r.g.lebar * skala);
      gl.uniform1f(R.u.uInti, 0.2);
      gl.uniform1f(R.u.uAlpha, r.g.alpha * alphaRute);
      gl.drawArrays(gl.TRIANGLES, 0, r.n);
    }
    gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND);
    gl.activeTexture(gl.TEXTURE0);

    // bloom
    const t = f.t, K = this.prog.kabur;
    const kabur = (dari, ke, dx, dy, ambang) => this._layar(K, ke, (u) => {
      this._bind(0, dari.tex, u.uT); gl.uniform2f(u.uD, dx / ke.w, dy / ke.h); gl.uniform1f(u.uAmbang, ambang);
    });
    kabur(t.rute, t.a1, 1, 0, 0); kabur(t.a1, t.a2, 0, 1, 0); kabur(t.a2, t.a3, 1.4, 0, 0); kabur(t.a3, t.a4, 0, 1.4, 0);
    kabur(t.adegan, t.h1, 1, 0, 0.66); kabur(t.h1, t.h2, 0, 1, 0); kabur(t.h2, t.h3, 1.4, 0, 0); kabur(t.h3, t.h4, 0, 1.4, 0);

    this._layar(this.prog.akhir, null, (u) => {
      [['uAdegan', t.adegan], ['uRute', t.rute], ['uB1', t.a2], ['uB2', t.a4], ['uH1', t.h2], ['uH2', t.h4]].forEach(([n, tg], i) => this._bind(i, tg.tex, u[n]));
      gl.uniform1f(u.uWaktu, waktu); gl.uniform1f(u.uRedup, redup);
    });
    gl.activeTexture(gl.TEXTURE0);
    return this.cv;
  }
}
