// Bola bumi (WebGL mentah, tanpa library). Teksturnya dijahit dari tile satelit zoom 3 (2048 px),
// jadi proyeksinya menyambung mulus dengan peta datar saat kamera menukik.
import { TileLayer } from './tiles.js';

const VS = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }';
const FS = `
precision highp float;
uniform vec2 uC; uniform float uR, uLat, uLng, uH; uniform sampler2D uT;
void main(){
  vec2 p = vec2(gl_FragCoord.x - uC.x, gl_FragCoord.y - (uH - uC.y)) / uR;
  float r = length(p);
  if (r > 1.0) {
    float g = exp(-(r - 1.0) * 16.0) * 0.9 + exp(-(r - 1.0) * 4.0) * 0.16;
    gl_FragColor = vec4(vec3(0.22, 0.55, 1.0) * g, g);
    return;
  }
  float z = sqrt(max(0.0, 1.0 - r * r));
  float s0 = sin(uLat), c0 = cos(uLat);
  float lat = asin(clamp(z * s0 + p.y * c0, -1.0, 1.0));
  float lng = uLng + atan(p.x, z * c0 - p.y * s0);
  float sl = clamp(sin(lat), -0.9962, 0.9962);
  vec2 uv = vec2(fract(lng / 6.28318530718 + 0.5), 0.5 - log((1.0 + sl) / (1.0 - sl)) / 12.5663706144);
  vec3 col = texture2D(uT, uv).rgb;
  col = mix(col, vec3(0.86, 0.9, 0.94), smoothstep(1.478, 1.5, abs(lat)));
  float limb = pow(1.0 - z, 2.4);
  col = mix(col, vec3(0.34, 0.66, 1.0), limb * 0.9);
  col *= 0.74 + 0.26 * z;
  float a = clamp((1.0 - r) * uR, 0.0, 1.0);
  vec3 halo = vec3(0.22, 0.55, 1.0);
  gl_FragColor = vec4(mix(halo, col, a), 1.0);
}`;

export class Globe {
  constructor() {
    this.cv = document.createElement('canvas');
    this.gl = this.cv.getContext('webgl', { premultipliedAlpha: true, antialias: false, alpha: true });
    this.ready = false;
    this.key = '';
    if (this.gl) { try { this._init(); } catch (e) { console.warn('[globe]', e.message); this.gl = null; } }
  }

  _init() {
    const gl = this.gl;
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
    gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.u = {};
    for (const n of ['uC', 'uR', 'uLat', 'uLng', 'uH', 'uT']) this.u[n] = gl.getUniformLocation(pr, n);
    this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  // coba tiap sumber berurutan; tekstur diperbarui bertahap selagi tile berdatangan
  async load(sources) {
    if (!this.gl || !sources.length) return false;
    const key = sources[0].url;
    if (this.key === key) return this.loading;
    this.key = key; this.ready = false;
    this.loading = (async () => {
      const c = document.createElement('canvas');
      c.width = c.height = 2048;
      const x = c.getContext('2d');
      for (const src of sources) {
        const layer = new TileLayer(src, { cors: true });
        let ok = 0, done = 0, last = 0;
        x.fillStyle = '#06182f'; x.fillRect(0, 0, 2048, 2048);
        const jobs = [];
        for (let ty = 0; ty < 8; ty++) for (let tx = 0; tx < 8; tx++) jobs.push([tx, ty]);
        await Promise.all(jobs.map(async ([tx, ty]) => {
          const img = await layer.fetchImage(3, tx, ty);
          done++;
          if (img) { x.drawImage(img, tx * 256, ty * 256, 256, 256); ok++; }
          if (this.key === key && ok > 24 && (done === 64 || performance.now() - last > 400)) { last = performance.now(); this._upload(c); }
        }));
        if (ok > 32) { this._upload(c); return true; }
      }
      return false;
    })();
    return this.loading;
  }

  _upload(c) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, c);
    this.ready = true;
  }

  // lat/lng dalam derajat; R & (x,y) dalam piksel logis
  draw(ctx, { lat, lng, R, x, y, vw, vh, dpr = 1, alpha = 1 }) {
    if (!this.ready || alpha <= 0) return;
    const gl = this.gl, k = Math.min(dpr, 2);
    const w = Math.round(vw * k), h = Math.round(vh * k);
    if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h; }
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(this.u.uC, x * k, y * k);
    gl.uniform1f(this.u.uR, R * k);
    gl.uniform1f(this.u.uH, h);
    gl.uniform1f(this.u.uLat, (lat * Math.PI) / 180);
    gl.uniform1f(this.u.uLng, (lng * Math.PI) / 180);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    ctx.globalAlpha = alpha;
    ctx.drawImage(this.cv, 0, 0, vw, vh);
    ctx.globalAlpha = 1;
  }
}

// titik (derajat) -> layar, pada bola dengan pusat pandang (lat0, lng0). null bila di sisi belakang.
export function onGlobe(lat, lng, lat0, lng0, R, cx, cy) {
  const d = Math.PI / 180;
  const p = lat * d, p0 = lat0 * d, l = (lng - lng0) * d;
  if (Math.sin(p0) * Math.sin(p) + Math.cos(p0) * Math.cos(p) * Math.cos(l) < 0.05) return null;
  return [cx + R * Math.cos(p) * Math.sin(l), cy - R * (Math.cos(p0) * Math.sin(p) - Math.sin(p0) * Math.cos(p) * Math.cos(l))];
}
