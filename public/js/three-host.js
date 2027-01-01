// Memuat three.js dan membuat renderer WebGL bersama untuk Mode 2 & 3.
// Urutan sumber: salinan lokal (disalin saat build) -> jsDelivr -> unpkg.
const VERSION = '0.170.0';
const URLS = ['three']; // lihat importmap di index.html
let cached = null;
export async function loadThree() {
  if (cached) return cached;
  let last;
  for (const u of URLS) {
    try {
      cached = await import(/* @vite-ignore */ u);
      if (!cached.WebGLRenderer) throw new Error('modul three tidak valid');
      return cached;
    } catch (e) { last = e; console.warn('[three] gagal dari', u, e && e.message); }
  }
  throw new Error('three.js tidak bisa dimuat (' + (last && last.message) + ')');
}

export async function createHost(app) {
  const THREE = await loadThree();
  const container = app.el.map3d;
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  } catch (e) {
    throw new Error('WebGL tidak tersedia di browser/perangkat ini');
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  container.appendChild(renderer.domElement);
  renderer.domElement.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    app.toast('Konteks WebGL hilang. Muat ulang halaman untuk melanjutkan mode 3D.', 8000);
  });
  const add = (p) => import(`three/addons/postprocessing/${p}.js`);
  const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }] =
    await Promise.all(['EffectComposer', 'RenderPass', 'UnrealBloomPass', 'OutputPass'].map(add));
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
  const pass = new RenderPass(null, null);
  composer.addPass(pass);
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.75, 0.5, 0.55));
  composer.addPass(new OutputPass());
  const host = {
    render(scene, camera) { pass.scene = scene; pass.camera = camera; composer.render(); },
    THREE, renderer, container,
    maxTex: renderer.capabilities.maxTextureSize || 4096,
    aniso: renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 1,
    resize() {
      const w = container.clientWidth, h = container.clientHeight;
      if (w && h) {
        const pr = app.exportScale || Math.min(window.devicePixelRatio || 1, 2);
        renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
        composer.setPixelRatio(pr); composer.setSize(w, h);
      }
      return [w || 1, h || 1];
    },
  };
  return host;
}
