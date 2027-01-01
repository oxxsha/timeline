// Perkakas bersama untuk Mode 2 & 3 (three.js): tabung bercahaya, shader jejak, kontrol orbit,
// sprite label/cahaya, dan tanah bertekstur peta. Matematika berat memakai angka biasa, bukan kelas three.
import { clamp } from './util.js';
import { style } from './colors.js';
import { passedCities, CITIES } from './cities.js';
import { GroundCanvas, TileLayer, SOURCES } from './tiles.js';

// ---------- bingkai dunia: koordinat Mercator -> kilometer di sekitar pusat data ----------
export function makeFrame(model) {
  const [bx0, by0, bx1, by1] = model.bounds;
  const K = model.K;
  const sx = Math.max(bx1 - bx0, 6 / K), sy = Math.max(by1 - by0, 6 / K);
  const pad = Math.max(sx, sy) * 0.12;
  const cx = (bx0 + bx1) / 2, cy = (by0 + by1) / 2;
  const x0 = cx - sx / 2 - pad, x1 = cx + sx / 2 + pad, y0 = cy - sy / 2 - pad, y1 = cy + sy / 2 + pad;
  return { x0, y0, x1, y1, cx, cy, K, pad, Wk: (x1 - x0) * K, Dk: (y1 - y0) * K, wx: (x) => (x - cx) * K, wz: (y) => (y - cy) * K };
}

// ---------- tabung dari polyline (untuk garis tebal bercahaya) ----------
// strand: { pts:[x,y,z,...], t:[0..1 per titik], rgb:[r,g,b], r: radius }
export function buildTubeArrays(strands, radial = 5) {
  let nv = 0, ni = 0;
  for (const s of strands) {
    const n = s.pts.length / 3;
    if (n < 2) continue;
    nv += n * radial; ni += (n - 1) * radial * 6;
  }
  const pos = new Float32Array(nv * 3), col = new Float32Array(nv * 3), tt = new Float32Array(nv), idx = new Uint32Array(ni);
  let vo = 0, io = 0;
  for (const s of strands) {
    const P = s.pts, n = P.length / 3;
    if (n < 2) continue;
    const base = vo;
    for (let i = 0; i < n; i++) {
      const i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1);
      let tx = P[i1 * 3] - P[i0 * 3], ty = P[i1 * 3 + 1] - P[i0 * 3 + 1], tz = P[i1 * 3 + 2] - P[i0 * 3 + 2];
      let L = Math.hypot(tx, ty, tz) || 1;
      tx /= L; ty /= L; tz /= L;
      let rx = 0, ry = 1, rz = 0;
      if (Math.abs(ty) > 0.95) { rx = 1; ry = 0; }
      let nx = ty * rz - tz * ry, ny = tz * rx - tx * rz, nz = tx * ry - ty * rx;
      L = Math.hypot(nx, ny, nz) || 1;
      nx /= L; ny /= L; nz /= L;
      const bx = ty * nz - tz * ny, by = tz * nx - tx * nz, bz = tx * ny - ty * nx;
      for (let k = 0; k < radial; k++) {
        const a = (k / radial) * Math.PI * 2, c = Math.cos(a) * s.r, sn = Math.sin(a) * s.r;
        pos[vo * 3] = P[i * 3] + nx * c + bx * sn;
        pos[vo * 3 + 1] = P[i * 3 + 1] + ny * c + by * sn;
        pos[vo * 3 + 2] = P[i * 3 + 2] + nz * c + bz * sn;
        col[vo * 3] = s.rgb[0]; col[vo * 3 + 1] = s.rgb[1]; col[vo * 3 + 2] = s.rgb[2];
        tt[vo] = s.t[i];
        vo++;
      }
    }
    for (let i = 0; i < n - 1; i++) {
      for (let k = 0; k < radial; k++) {
        const k2 = (k + 1) % radial;
        const a = base + i * radial + k, b = base + i * radial + k2, c = base + (i + 1) * radial + k, d = base + (i + 1) * radial + k2;
        idx[io++] = a; idx[io++] = b; idx[io++] = c;
        idx[io++] = b; idx[io++] = d; idx[io++] = c;
      }
    }
  }
  return { pos, col, tt, idx };
}

export function makeTubeGeometry(THREE, arrays) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(arrays.pos, 3));
  g.setAttribute('aColor', new THREE.BufferAttribute(arrays.col, 3));
  g.setAttribute('aT', new THREE.BufferAttribute(arrays.tt, 1));
  g.setIndex(new THREE.BufferAttribute(arrays.idx, 1));
  g.computeBoundingSphere();
  return g;
}

// aT = waktu ternormalisasi 0..1 per titik; uNow = "sekarang" ternormalisasi
export const TRAIL_VERT = `
attribute vec3 aColor;
attribute float aT;
varying vec3 vColor;
varying float vT;
void main() {
  vColor = aColor;
  vT = aT;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
export const TRAIL_FRAG = `
precision highp float;
uniform float uNow;
uniform float uHue;
uniform float uGhost;
uniform float uFade;
uniform float uAlpha;
uniform float uHead;
uniform float uAgeScale;
varying vec3 vColor;
varying float vT;
void main() {
  float past = 1.0 - smoothstep(uNow - 0.0003, uNow, vT);
  float age = max(uNow - vT, 0.0);
  float recency = mix(1.0, uFade, smoothstep(0.0, 0.2, age));
  float head = exp(-age * uAgeScale) * uHead;
  vec3 c = vColor * (0.95 + head * 0.15) + vec3(head * 0.2);
  float a = uAlpha * mix(uGhost, recency, past);
  vec3 k = vec3(0.57735);
  c = max(c * cos(uHue) + cross(k, c) * sin(uHue) + k * dot(k, c) * (1.0 - cos(uHue)), 0.0);
  gl_FragColor = vec4(c, a);
}`;

export function trailMaterial(THREE, { alpha = 1, ghost = 0.06, fade = 0.8, head = 1, ageScale = 90 } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uHue: style.hue,
      uNow: { value: 0 }, uGhost: { value: ghost }, uFade: { value: fade },
      uAlpha: { value: alpha }, uHead: { value: head }, uAgeScale: { value: ageScale },
    },
    vertexShader: TRAIL_VERT,
    fragmentShader: TRAIL_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
  });
}

// ---------- tekstur kecil ----------
export function glowTexture(THREE, size = 128) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.2, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.14)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function labelSprite(THREE, text, { color = '#ffffff', height = 1, opacity = 0.95 } = {}) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const x = c.getContext('2d');
  x.font = '600 58px Poppins, system-ui, sans-serif';
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.lineWidth = 10; x.strokeStyle = 'rgba(0,0,0,0.75)'; x.lineJoin = 'round';
  x.strokeText(text, 256, 66, 496);
  x.fillStyle = color; x.fillText(text, 256, 66, 496);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, opacity, fog: false });
  const s = new THREE.Sprite(m);
  s.scale.set(height * 4, height, 1);
  return s;
}

export function citySprites(THREE, scene, model, F, height) {
  const made = [];
  const kota = new Set(CITIES.map((c) => c.name));
  const add = (c, h, T) => {
    const s = labelSprite(THREE, c.name, { height: h });
    s.position.set(F.wx(c.x), h * 0.7, F.wz(c.y));
    s.material.depthTest = false; s.renderOrder = 5;
    s.material.sizeAttenuation = false; // ukuran label tetap di layar, dekat atau jauh
    scene.add(s);
    return { s, T };
  };
  // kota di dalam area peta selalu tampil
  for (const c of CITIES) if (c.x > F.x0 && c.x < F.x1 && c.y > F.y0 && c.y < F.y1) add(c, height * 1.25, 0);
  return (T) => {
    const list = passedCities(model);
    while (made.length < list.length) {
      const c = list[made.length];
      const m = add(c, height * 0.8, kota.has(c.name) ? Infinity : c.T); // kota sudah digambar di atas
      made.push(m);
    }
    for (const c of made) c.s.visible = c.T <= T;
  };
}

// ---------- kontrol orbit ringan (seret = putar, roda/cubit = zoom) ----------
export class OrbitLite {
  constructor(camera, dom, o = {}) {
    this.camera = camera; this.dom = dom;
    this.target = o.target || [0, 0, 0];
    this.theta = o.theta ?? 0.5; this.phi = o.phi ?? 1.0; this.radius = o.radius ?? 50;
    this.minR = o.minR ?? 8; this.maxR = o.maxR ?? 300;
    this.autoRotate = o.autoRotate ?? 0.06;
    this.enabled = false;
    this.idle = 0; this.vt = 0; this.vp = 0;
    this.ptrs = new Map();
    this._h = {
      down: (e) => { if (!this.enabled) return; dom.setPointerCapture(e.pointerId); this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); this.idle = 0; },
      move: (e) => {
        const p = this.ptrs.get(e.pointerId);
        if (!p || !this.enabled) return;
        this.idle = 0;
        if (this.ptrs.size === 1) {
          this.vt = -(e.clientX - p.x) * 0.0055 * 60; this.vp = -(e.clientY - p.y) * 0.0055 * 60;
          this.theta += -(e.clientX - p.x) * 0.0055;
          this.phi = clamp(this.phi - (e.clientY - p.y) * 0.0055, 0.12, 1.52);
        } else if (this.ptrs.size === 2) {
          const o2 = [...this.ptrs.entries()].find(([id]) => id !== e.pointerId)[1];
          const d0 = Math.hypot(p.x - o2.x, p.y - o2.y), d1 = Math.hypot(e.clientX - o2.x, e.clientY - o2.y);
          if (d0 > 0 && d1 > 0) this.radius = clamp(this.radius * (d0 / d1), this.minR, this.maxR);
        }
        p.x = e.clientX; p.y = e.clientY;
      },
      up: (e) => { this.ptrs.delete(e.pointerId); },
      wheel: (e) => {
        if (!this.enabled) return;
        e.preventDefault();
        this.idle = 0;
        this.radius = clamp(this.radius * Math.exp(e.deltaY * 0.0012), this.minR, this.maxR);
      },
    };
    dom.addEventListener('pointerdown', this._h.down);
    dom.addEventListener('pointermove', this._h.move);
    dom.addEventListener('pointerup', this._h.up);
    dom.addEventListener('pointercancel', this._h.up);
    dom.addEventListener('wheel', this._h.wheel, { passive: false });
  }
  update(dt) {
    this.idle += dt;
    if (this.ptrs.size === 0) {
      if (this.idle > 2.5 && this.autoRotate) this.theta += this.autoRotate * dt;
      this.theta += this.vt * dt; this.vt *= Math.exp(-4 * dt);
    }
    const r = this.radius, sp = Math.sin(this.phi);
    this.camera.position.set(
      this.target[0] + r * sp * Math.sin(this.theta),
      this.target[1] + r * Math.cos(this.phi),
      this.target[2] + r * sp * Math.cos(this.theta),
    );
    this.camera.lookAt(this.target[0], this.target[1], this.target[2]);
  }
  dispose() {
    const d = this.dom;
    d.removeEventListener('pointerdown', this._h.down);
    d.removeEventListener('pointermove', this._h.move);
    d.removeEventListener('pointerup', this._h.up);
    d.removeEventListener('pointercancel', this._h.up);
    d.removeEventListener('wheel', this._h.wheel);
  }
}

// ---------- tanah bertekstur peta ----------
// Mengembalikan { mesh, tick(), dispose() }. Tile diunduh di latar belakang; tekstur diperbarui bertahap.
export function createGround(THREE, app, host, F) {
  const maxPx = Math.min(4096, host.maxTex);
  const sats = app.groundSources();
  const labelsOn = false; // label kota digambar sebagai sprite
  const labelLayer = labelsOn ? new TileLayer(SOURCES.cartoLabels, { cors: true }) : null;
  const chain = [];
  for (const src of sats) chain.push([{ layer: new TileLayer(src, { cors: true }), alpha: 1, base: true }, ...(labelLayer ? [{ layer: labelLayer, alpha: 0.85, base: false }] : [])]);
  if (!chain.length && labelLayer) chain.push([{ layer: labelLayer, alpha: 0.85, base: false }]);

  const gc = new GroundCanvas([F.x0, F.y0, F.x1, F.y1], {
    maxPx, kmWidth: F.Wk,
    fade: [(F.pad / (F.x1 - F.x0)) * 0.95, (F.pad / (F.y1 - F.y0)) * 0.95], // memudar hanya di margin kosong
  });
  if (chain.length) gc.loadChain(chain).then((ok) => { if (!ok) app.toast('Peta satelit 3D tidak bisa dimuat (diblokir jaringan/CORS). Memakai latar gelap.', 6000); }).catch(() => {});

  const tex = new THREE.CanvasTexture(gc.canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, host.aniso);
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(F.Wk, F.Dk), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = -2;
  return {
    mesh, material: mat, canvas: gc,
    tick() { if (gc.tick()) tex.needsUpdate = true; },
    setBrightness(b) { mat.color.setRGB(b, b, b); },
    dispose() { tex.dispose(); mesh.geometry.dispose(); mat.dispose(); },
  };
}

// buang semua geometri/material/tekstur dalam sebuah scene
export function disposeScene(scene) {
  scene.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of mats) { if (m.map) m.map.dispose(); m.dispose(); }
  });
}

export const KIND_RGB = { home: [0.22, 0.74, 0.97], work: [0.98, 0.75, 0.14], other: [0.66, 0.55, 0.98] };
