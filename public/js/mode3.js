// MODE 3 — Time Warp (three.js). Kamera sinematik mengejar rutemu di atas peta satelit.
// Saat kamu berhenti (di rumah/kantor), waktu "melesat": jam berputar, garis kecepatan menyembur,
// siang dan malam berganti. Saat bergerak, kamera menempel di belakang kepala jejak.
import { clamp, lerp, damp, dampAngle, smoothstep, easeInOutCubic, fmtClock, fmtDate, group, localHour } from './util.js';
import { makeFrame, buildTubeArrays, makeTubeGeometry, trailMaterial, glowTexture, labelSprite, createGround, disposeScene, KIND_RGB, citySprites } from './three-kit.js';

const tripEase = (u) => lerp(u, u * u * (3 - 2 * u), 0.5);
function invert(fn, y) {
  let lo = 0, hi = 1;
  for (let i = 0; i < 26; i++) { const mid = (lo + hi) / 2; if (fn(mid) < y) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
const SKY_NIGHT = [0.012, 0.016, 0.042], SKY_DAY = [0.11, 0.19, 0.34], SKY_DAWN = [0.32, 0.13, 0.05];

export class Mode3 {
  constructor(app, host) {
    this.app = app; this.host = host; this.THREE = host.THREE;
    this.id = 3;
    this.s = 0; this.duration = 1;
    this._hud = { title: '', sub: '' };
    this.snap = true;
    this.hd = 0; this.orb = 0;
    this.cp = [0, 5, 5]; this.lp = [0, 0, 0];
    this.warpSmooth = 0;
  }

  async init(model) {
    const THREE = this.THREE, host = this.host;
    this.model = model;
    const F = (this.F = makeFrame(model));
    const S = (this.S = clamp(Math.max(F.Wk, F.Dk) / 40, 0.6, 3));
    const t0 = model.t0, span = Math.max(1, model.t1 - model.t0);
    const nOf = (T) => (T - t0) / span;

    // ---- jadwal: perjalanan (kamera mengejar) disisipi jeda (waktu melesat) ----
    const trips = model.trips;
    const legs = (this.legs = []);
    let s = 0;
    legs.push({ type: 'stay', s0: 0, s1: 1.5, T0: trips[0].a - 6 * 3600, T1: trips[0].a, trip: -1, next: 0, gapH: 6 });
    s = 1.5;
    for (let i = 0; i < trips.length; i++) {
      if (i > 0) {
        const gapH = Math.max(0, (trips[i].a - trips[i - 1].b) / 3600);
        const w = clamp(0.45 + 0.3 * Math.log(1 + gapH), 0.45, 1.6);
        legs.push({ type: 'stay', s0: s, s1: s + w, T0: trips[i - 1].b, T1: trips[i].a, trip: i - 1, next: i, gapH });
        s += w;
      }
      const d = clamp(1.4 + trips[i].km * 0.05, 1.6, 3.2);
      legs.push({ type: 'trip', s0: s, s1: s + d, T0: trips[i].a, T1: trips[i].b, trip: i, next: -1, gapH: 0 });
      s += d;
    }
    const last = trips[trips.length - 1];
    legs.push({ type: 'stay', s0: s, s1: s + 2.4, T0: last.b, T1: last.b + 5 * 3600, trip: trips.length - 1, next: -1, gapH: 5 });
    this.duration = s + 2.4;
    this.legStarts = legs.map((l) => l.s0);
    this.legT0 = legs.map((l) => l.T0);

    // ---- scene ----
    const scene = (this.scene = new THREE.Scene());
    scene.background = new THREE.Color(0x04060d);
    scene.fog = new THREE.FogExp2(0x04060d, 0.03 / S);
    const camera = (this.camera = new THREE.PerspectiveCamera(58, 1, 0.05 * S, 3000));
    scene.add(camera); // supaya garis kecepatan (anak kamera) ikut dirender

    this.ground = createGround(THREE, this.app, host, F);
    scene.add(this.ground.mesh);

    // bintang
    {
      const N = 1400, p = new Float32Array(N * 3);
      for (let i = 0; i < N; i++) {
        const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = 1200, q = Math.sqrt(1 - u * u);
        p[i * 3] = r * q * Math.cos(a); p[i * 3 + 1] = Math.abs(r * u) * 0.85 + 30; p[i * 3 + 2] = r * q * Math.sin(a);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(p, 3));
      this.stars = new THREE.Points(g, new THREE.PointsMaterial({ size: 1.7, sizeAttenuation: false, color: 0xaec0ff, transparent: true, opacity: 0.5, depthWrite: false, fog: false }));
      scene.add(this.stars);
    }

    // jejak di tanah, muncul seiring waktu nyata
    const core = [], halo = [];
    const y0 = 0.02 * S;
    for (const tr of trips) {
      const pts = [], tt = [];
      for (const j of tr.idx3) {
        pts.push(F.wx(tr.xy[j * 2]), y0, F.wz(tr.xy[j * 2 + 1]));
        tt.push(nOf(tr.a + tr.u[j] * (tr.b - tr.a)));
      }
      core.push({ pts, t: tt, rgb: tr.rgb, r: 0.026 * S });
      halo.push({ pts, t: tt, rgb: tr.rgb, r: 0.075 * S });
    }
    this.matCore = trailMaterial(THREE, { alpha: 0.95, ghost: 0, fade: 0.45, head: 1, ageScale: 500 });
    this.matHalo = trailMaterial(THREE, { alpha: 0.2, ghost: 0, fade: 0.4, head: 1.6, ageScale: 500 });
    const mCore = new THREE.Mesh(makeTubeGeometry(THREE, buildTubeArrays(core, 5)), this.matCore);
    const mHalo = new THREE.Mesh(makeTubeGeometry(THREE, buildTubeArrays(halo, 4)), this.matHalo);
    mCore.frustumCulled = false; mHalo.frustumCulled = false;
    mHalo.renderOrder = 1; mCore.renderOrder = 2;
    scene.add(mHalo, mCore);

    // penanda tempat
    const glow = (this.glowTex = glowTexture(THREE));
    for (const p of model.places) {
      if (p.n < 3 && p.kind === 'other') continue;
      const rgb = KIND_RGB[p.kind] || KIND_RGB.other;
      const col = new THREE.Color(rgb[0], rgb[1], rgb[2]);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.16 * S, 0.21 * S, 40), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(F.wx(p.x), 0.03 * S, F.wz(p.y));
      scene.add(ring);
      if (p.kind !== 'other') {
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.02 * S, 0.02 * S, 1.6 * S, 8, 1, true), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
        beam.position.set(F.wx(p.x), 0.8 * S, F.wz(p.y));
        scene.add(beam);
        const lab = labelSprite(THREE, p.kind === 'home' ? 'Rumah' : 'Kantor', { height: 0.5 * S, color: p.kind === 'home' ? '#7dd3fc' : '#fde68a' });
        lab.position.set(F.wx(p.x), 1.9 * S, F.wz(p.y));
        scene.add(lab);
      }
    }

    this.showCities = citySprites(THREE, scene, model, F, 0.42 * S);

    // kepala jejak
    this.head = new THREE.Group();
    const hs = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xb8fff2, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    hs.scale.set(1.5 * S, 1.5 * S, 1);
    this.headSprite = hs;
    const core2 = new THREE.Mesh(new THREE.SphereGeometry(0.05 * S, 14, 10), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }));
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.014 * S, 0.014 * S, 1.8 * S, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0x8ffbe6, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    pillar.position.y = 0.9 * S;
    this.head.add(hs, core2, pillar);
    scene.add(this.head);

    this.pool = new THREE.Mesh(new THREE.PlaneGeometry(2.4 * S, 2.4 * S), new THREE.MeshBasicMaterial({ map: glow, color: 0x5eead4, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    this.pool.rotation.x = -Math.PI / 2;
    scene.add(this.pool);

    // garis kecepatan time-warp (anak kamera)
    {
      const N = (this.stkN = 380);
      this.stk = { ang: new Float32Array(N), rad: new Float32Array(N), z: new Float32Array(N), len: new Float32Array(N), seed: new Float32Array(N) };
      const pos = new Float32Array(N * 6), col = new Float32Array(N * 6);
      const palette = [[0.35, 0.85, 1], [0.7, 0.6, 1], [0.4, 1, 0.9], [1, 0.55, 0.85], [1, 1, 1]];
      for (let i = 0; i < N; i++) {
        this._respawn(i, true);
        const c = palette[i % palette.length];
        col[i * 6] = c[0]; col[i * 6 + 1] = c[1]; col[i * 6 + 2] = c[2]; // kepala terang
        col[i * 6 + 3] = c[0] * 0.05; col[i * 6 + 4] = c[1] * 0.05; col[i * 6 + 5] = c[2] * 0.05; // ekor redup
      }
      this.stkPos = pos;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      this.stkMat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
      this.stkLines = new THREE.LineSegments(g, this.stkMat);
      this.stkLines.frustumCulled = false;
      camera.add(this.stkLines);
    }

    this.tang = [1, 0]; this.pA = [0, 0];
    this.s = 0;
    this.snap = true;
  }

  _respawn(i, init = false) {
    const k = this.stk, S = this.S;
    k.ang[i] = Math.random() * Math.PI * 2;
    k.rad[i] = (0.35 + Math.random() * 3.2) * S;
    k.z[i] = (init ? Math.random() * 16 : 14 + Math.random() * 6) * S;
    k.len[i] = 0.4 + Math.random() * 0.8;
  }

  // ---------- waktu ----------
  legAt(s) {
    const a = this.legStarts;
    let lo = 0, hi = a.length - 1, r = 0;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (a[m] <= s) { r = m; lo = m + 1; } else hi = m - 1; }
    return r;
  }
  _legT(L, u) { return L.type === 'trip' ? lerp(L.T0, L.T1, tripEase(u)) : lerp(L.T0, L.T1, easeInOutCubic(u)); }
  getT() {
    const L = this.legs[this.legAt(this.s)];
    return this._legT(L, clamp((this.s - L.s0) / (L.s1 - L.s0), 0, 1));
  }
  seekT(T) {
    const a = this.legT0;
    let lo = 0, hi = a.length - 1, r = 0;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (a[m] <= T) { r = m; lo = m + 1; } else hi = m - 1; }
    // T0 yang sama (jeda 0 detik) -> pilih leg yang rentang waktunya benar-benar memuat T
    while (r < this.legs.length - 1 && this.legs[r].T1 <= T) r++;
    const L = this.legs[r];
    const f = clamp((T - L.T0) / Math.max(1, L.T1 - L.T0), 0, 1);
    const u = L.type === 'trip' ? invert(tripEase, f) : invert(easeInOutCubic, f);
    this.s = L.s0 + u * (L.s1 - L.s0);
    this.snap = true;
  }
  seekS(s) { this.s = clamp(s, 0, this.duration); this.snap = true; }
  update(dt) { this.s = Math.min(this.duration, this.s + dt); return this.s >= this.duration; }
  hud() { return this._hud; }

  enter() { this.snap = true; this.resize(); }
  leave() { this.app.el.nowtag.classList.add('hidden'); }
  resize() {
    const [w, h] = this.host.resize();
    this.camera.aspect = w / h;
    this.camera.fov = w / h < 0.8 ? 72 : 58; // portrait: sudut lebih lebar
    this.camera.updateProjectionMatrix();
  }

  // ---------- render ----------
  render(dt) {
    const m = this.model, F = this.F, S = this.S, trips = m.trips, THREE = this.THREE;
    const li = this.legAt(this.s), L = this.legs[li];
    const u = clamp((this.s - L.s0) / Math.max(1e-6, L.s1 - L.s0), 0, 1);
    const T = this._legT(L, u);
    const nowN = (T - m.t0) / Math.max(1, m.t1 - m.t0);
    this.matCore.uniforms.uNow.value = nowN;
    this.matHalo.uniforms.uNow.value = nowN;

    // ---- posisi kepala, arah, intensitas warp ----
    let hx, hz, ang, warp = 0, moving = false;
    const tmp = this.pA, tang = this.tang;
    let wChase = 1;
    if (L.type === 'trip') {
      const tr = trips[L.trip], pe = tripEase(u);
      tr.at(pe, tmp); hx = F.wx(tmp[0]); hz = F.wz(tmp[1]);
      tr.tangentAt(pe, tang); ang = Math.atan2(tang[1], tang[0]);
      moving = true;
    } else {
      const prevTr = L.trip >= 0 ? trips[L.trip] : null, nextTr = L.next >= 0 ? trips[L.next] : null;
      const px = prevTr ? prevTr.xy[(prevTr.n - 1) * 2] : nextTr.xy[0], py = prevTr ? prevTr.xy[(prevTr.n - 1) * 2 + 1] : nextTr.xy[1];
      const nx = nextTr ? nextTr.xy[0] : px, ny = nextTr ? nextTr.xy[1] : py;
      const far = Math.hypot(nx - px, ny - py) * m.K > 0.3;
      // data bolong (mis. GPS mati) -> kepala "melompat" lewat warp, sepanjang sebagian besar jeda
      const f = far ? smoothstep(0.2, 0.95, u) : 0;
      hx = F.wx(lerp(px, nx, f)); hz = F.wz(lerp(py, ny, f));
      if (nextTr) nextTr.tangentAt(0, tang); else prevTr.tangentAt(1, tang);
      ang = Math.atan2(tang[1], tang[0]);
      warp = Math.pow(Math.sin(Math.PI * u), 0.7) * clamp(0.4 + L.gapH / 8, 0.4, 1);
      wChase = nextTr ? smoothstep(0.62, 1, u) : 0;
    }
    this.warpSmooth = damp(this.warpSmooth, warp, 8, dt);
    const wp = this.warpSmooth;

    // ---- kamera ----
    this.hd = this.snap ? ang : dampAngle(this.hd, ang, moving ? 3.2 : 1.8, dt);
    this.orb += dt * (0.4 + 2.4 * wp);
    const dx = Math.cos(this.hd), dz = Math.sin(this.hd);
    const back = 3.8 * S, height = 3.0 * S, ahead = 1.6 * S;
    const R = (3.6 + 2.6 * wp) * S, Hh = (2.8 + 2.4 * wp) * S;
    const orbPos = [hx + Math.cos(this.orb) * R, Hh, hz + Math.sin(this.orb) * R];
    const chasePos = [hx - dx * back, height, hz - dz * back];
    const w = wChase;
    const wantP = [lerp(orbPos[0], chasePos[0], w), lerp(orbPos[1], chasePos[1], w), lerp(orbPos[2], chasePos[2], w)];
    const wantL = [lerp(hx, hx + dx * ahead, w), 0, lerp(hz, hz + dz * ahead, w)];
    if (this.snap) { this.cp = wantP; this.lp = wantL; this.snap = false; }
    else {
      for (let i = 0; i < 3; i++) { this.cp[i] = damp(this.cp[i], wantP[i], 2.8, dt); this.lp[i] = damp(this.lp[i], wantL[i], 4.5, dt); }
    }
    this.camera.position.set(this.cp[0], this.cp[1], this.cp[2]);
    this.camera.lookAt(this.lp[0], this.lp[1], this.lp[2]);

    // ---- kepala jejak + kolam cahaya ----
    const pulse = 1 + 0.14 * Math.sin(performance.now() / 180);
    this.head.position.set(hx, 0.05 * S, hz);
    this.headSprite.scale.set(1.5 * S * pulse * (1 + wp * 0.8), 1.5 * S * pulse * (1 + wp * 0.8), 1);
    this.pool.position.set(hx, 0.025 * S, hz);

    // ---- garis kecepatan ----
    const fx = moving ? 0.2 : wp;
    this.stkLines.visible = fx > 0.02;
    if (this.stkLines.visible) {
      this.stkMat.opacity = clamp(fx * 0.95, 0, 0.9);
      const k = this.stk, pos = this.stkPos, speed = (3 + 40 * fx) * S;
      for (let i = 0; i < this.stkN; i++) {
        k.z[i] -= speed * dt;
        if (k.z[i] < 0.3 * S) this._respawn(i);
        const x = Math.cos(k.ang[i]) * k.rad[i], y = Math.sin(k.ang[i]) * k.rad[i];
        const z0 = k.z[i], z1 = z0 + (0.3 + fx * 5.5 * k.len[i]) * S;
        pos[i * 6] = x; pos[i * 6 + 1] = y; pos[i * 6 + 2] = -z0;
        pos[i * 6 + 3] = x; pos[i * 6 + 4] = y; pos[i * 6 + 5] = -z1;
      }
      this.stkLines.geometry.attributes.position.needsUpdate = true;
    }

    // ---- langit & cahaya mengikuti jam ----
    const hour = localHour(T, m.tz);
    const sun = Math.sin(((hour - 6) / 12) * Math.PI);
    const day = smoothstep(-0.12, 0.4, sun);
    const dawn = Math.exp(-Math.pow(sun / 0.16, 2)) * 0.8;
    const sky = [0, 1, 2].map((i) => lerp(SKY_NIGHT[i], SKY_DAY[i], day) + SKY_DAWN[i] * dawn);
    this.scene.background.setRGB(sky[0], sky[1], sky[2]);
    this.scene.fog.color.setRGB(sky[0], sky[1], sky[2]);
    this.ground.setBrightness(0.4 + 0.6 * day + 0.08 * dawn);
    this.stars.material.opacity = 0.12 + 0.5 * (1 - day);

    this.ground.tick();
    this.showCities(T);
    this.host.render(this.scene, this.camera);

    const rate = ((L.T1 - L.T0) / Math.max(1e-6, L.s1 - L.s0)) * this.app.speed;
    this._hud = {
      title: fmtClock(T, m.tz),
      sub: `${fmtDate(T, m.tz)} · ${group(m.kmAt(T))} km${this.app.playing ? ' · ×' + group(rate) : ''}`,
    };
  }

  dispose() {
    this.ground.dispose();
    if (this.glowTex) this.glowTex.dispose();
    disposeScene(this.scene);
  }
}
