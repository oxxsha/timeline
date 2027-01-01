import { style } from './colors.js';
// MODE 2 — Space-Time Cube (three.js). Peta satelit jadi lantai, WAKTU jadi sumbu vertikal.
// Tiap perjalanan = garis yang naik seiring waktu, tiap kunjungan = pilar (tinggi pilar = lama berdiam).
// Bidang "sekarang" menyapu ke atas dan menyalakan jejaknya.
import { clamp, lerp, fmtClock, fmtDate, fmtDateShort, group } from './util.js';
import { makeFrame, buildTubeArrays, makeTubeGeometry, trailMaterial, glowTexture, labelSprite, OrbitLite, createGround, disposeScene, KIND_RGB, citySprites } from './three-kit.js';

export class Mode2 {
  constructor(app, host) {
    this.app = app; this.host = host; this.THREE = host.THREE;
    this.id = 2;
    this.duration = 80; // detik pada kecepatan 1×
    this.s = 0;
    this._hud = { title: '', sub: '' };
  }

  async init(model) {
    const THREE = this.THREE, host = this.host;
    this.model = model;
    const F = (this.F = makeFrame(model));
    const t0 = model.t0, span = Math.max(1, model.t1 - model.t0);
    const H = (this.H = 0.3);
    const yOf = (T) => ((T - t0) / span) * H;
    const nOf = (T) => (T - t0) / span;
    this.yOf = yOf; this.nOf = nOf;

    const scene = (this.scene = new THREE.Scene());
    scene.background = new THREE.Color(0x04060d);
    scene.fog = null;
    const camera = (this.camera = new THREE.PerspectiveCamera(48, 1, 0.1, 2500));
    const radius = Math.max(F.Wk, F.Dk) * 1.05;
    this.orbit = new OrbitLite(camera, this.host.renderer.domElement, {
      target: [0, H * 0.42, 0], theta: 0.62, phi: 0.72, radius, minR: 8, maxR: radius * 3.2, autoRotate: 0.07,
    });

    this.showCities = citySprites(THREE, scene, model, F, 0.032);

    // ---- tanah ----
    this.ground = createGround(THREE, this.app, host, F);
    scene.add(this.ground.mesh);

    // ---- bintang latar ----
    {
      const N = 900, p = new Float32Array(N * 3);
      for (let i = 0; i < N; i++) {
        const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = 900, q = Math.sqrt(1 - u * u);
        p[i * 3] = r * q * Math.cos(a); p[i * 3 + 1] = Math.abs(r * u) * 0.8 + 40; p[i * 3 + 2] = r * q * Math.sin(a);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(p, 3));
      scene.add(new THREE.Points(g, new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, color: 0x9fb4ff, transparent: true, opacity: 0.5, depthWrite: false, fog: false })));
    }

    // ---- jejak (perjalanan) + pilar (kunjungan) ----
    const core = [], halo = [];
    for (const tr of model.trips) {
      const pts = [], tt = [];
      for (const j of tr.idx3) {
        const T = tr.a + tr.u[j] * (tr.b - tr.a);
        pts.push(F.wx(tr.xy[j * 2]), yOf(T), F.wz(tr.xy[j * 2 + 1]));
        tt.push(nOf(T));
      }
      core.push({ pts, t: tt, rgb: tr.rgb, r: 0.0022 * Math.max(F.Wk, F.Dk) });
      halo.push({ pts, t: tt, rgb: tr.rgb, r: 0.2 });
    }
    this.matCore = trailMaterial(THREE, { alpha: 1, ghost: 0, fade: 0.8, head: 1, ageScale: 90 });
    this.matHalo = trailMaterial(THREE, { alpha: 0.16, ghost: 0.05, fade: 0.8, head: 1.5, ageScale: 90 });
    const mCore = new THREE.Mesh(makeTubeGeometry(THREE, buildTubeArrays(core, 5)), this.matCore);
    const mHalo = new THREE.Mesh(makeTubeGeometry(THREE, buildTubeArrays(halo, 4)), this.matHalo);
    mCore.renderOrder = 2; mHalo.renderOrder = 1;
    mCore.frustumCulled = false; mHalo.frustumCulled = false;
    scene.add(mCore);

    const rect = (y) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, y, 0, 0, y, 0]), 3));
      return g;
    };

    // ---- penanda tempat di tanah ----
    const glow = (this.glowTex = glowTexture(THREE));
    for (const p of model.places) {
      if (p.n < 3 && p.kind === 'other') continue;
      const rgb = KIND_RGB[p.kind] || KIND_RGB.other;
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.55, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(rgb[0], rgb[1], rgb[2]), transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(F.wx(p.x), 0.05, F.wz(p.y));
      scene.add(ring);
      if (p.kind !== 'other') {
      }
    }

    // ---- bidang "sekarang" + kepala ----
    this.nowFrame = new THREE.LineLoop(rect(0), new THREE.LineBasicMaterial({ color: 0x5eead4, transparent: true, opacity: 0.85, depthWrite: false }));
    this.nowPlane = new THREE.Mesh(new THREE.PlaneGeometry(F.Wk, F.Dk), new THREE.MeshBasicMaterial({ color: 0x5eead4, transparent: true, opacity: 0.045, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }));
    this.nowPlane.rotation.x = -Math.PI / 2;
    scene.add(this.nowFrame, this.nowPlane);

    this.head = new THREE.Group();
    this.headSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xa7fff0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    this.headSprite.scale.set(3.2, 3.2, 1);
    this.headCore = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }));
    this.head.add(this.headSprite, this.headCore);
    scene.add(this.head);

    this.beamGeo = new THREE.BufferGeometry();
    this.beamArr = new Float32Array(6);
    this.beamGeo.setAttribute('position', new THREE.BufferAttribute(this.beamArr, 3));
    this.beam = new THREE.Line(this.beamGeo, new THREE.LineBasicMaterial({ color: 0xa7fff0, transparent: true, opacity: 0.55, depthWrite: false }));
    this.beam.frustumCulled = false;
    scene.add(this.beam);

    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.4), new THREE.MeshBasicMaterial({ map: glow, color: 0x5eead4, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    this.shadow.rotation.x = -Math.PI / 2;
    scene.add(this.shadow);

    this._v = new THREE.Vector3();
    this.s = 0;
  }

  // ---------- waktu ----------
  getT() { return this.model.t0 + (this.s / this.duration) * (this.model.t1 - this.model.t0); }
  seekT(T) { this.s = clamp(((T - this.model.t0) / (this.model.t1 - this.model.t0)) * this.duration, 0, this.duration); }
  seekS(s) { this.s = clamp(s, 0, this.duration); }
  update(dt) { this.s = Math.min(this.duration, this.s + dt); return this.s >= this.duration; }
  hud() { return this._hud; }

  enter() { this.orbit.enabled = true; this.resize(); }
  leave() { this.orbit.enabled = false; this.app.el.nowtag.classList.add('hidden'); }
  resize() {
    const [w, h] = this.host.resize();
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    // di layar sempit (portrait) mundurkan kamera agar seluruh kubus terlihat
    if (w / h < 0.8 && !this._adj) { this._adj = true; this.orbit.radius *= 1.6; this.orbit.maxR *= 1.6; }
  }

  render(dt) {
    const m = this.model, F = this.F, T = this.getT(), nowN = this.nOf(T), yNow = nowN * this.H;
    this.matCore.uniforms.uNow.value = nowN;
    this.matHalo.uniforms.uNow.value = nowN;

    const loc = m.locateAt(T);
    const hx = F.wx(loc.x), hz = F.wz(loc.y);
    this.head.position.set(hx, yNow, hz);
    this.shadow.position.set(hx, 0.06, hz);
    this.nowFrame.position.y = yNow;
    this.nowPlane.position.y = yNow;
    this.beamArr[0] = hx; this.beamArr[1] = 0.05; this.beamArr[2] = hz;
    this.beamArr[3] = hx; this.beamArr[4] = yNow; this.beamArr[5] = hz;
    this.beamGeo.attributes.position.needsUpdate = true;
    const pulse = 1 + 0.12 * Math.sin(performance.now() / 260);
    const hs = 0.035 * Math.max(F.Wk, F.Dk) * pulse;
    this.headSprite.scale.set(hs, hs, 1);
    this.nowFrame.visible = this.nowPlane.visible = this.beam.visible = this.shadow.visible = this.headCore.visible = true;
    this.nowFrame.visible = this.nowPlane.visible = this.beam.visible = this.shadow.visible = false;

    this.orbit.update(dt);
    this.ground.tick();

    this.app.el.nowtag.classList.add('hidden');

    this.showCities(T);
    style.hue.value = style.mode === 'rgb' ? this.s * 1.05 : 0;
    this.host.render(this.scene, this.camera);
    this._hud = { title: `${group(m.kmAt(T))} km`, sub: `${fmtDate(T, m.tz)} · ${fmtClock(T, m.tz)}` };
  }

  dispose() {
    this.orbit.dispose();
    this.ground.dispose();
    if (this.glowTex) this.glowTex.dispose();
    disposeScene(this.scene);
  }
}
