// ============================================
// 3D HERO — the chrome logo as a lit metal object in smoke and stage light.
// It follows the music: script.js publishes window.OcomposNow (file + time) for
// whatever is playing, and resource/audio/levels.json holds each track's
// loudness and bass at 30 fps, so nothing is rerouted through Web Audio.
// Skipped with reduced motion, data saver, or no WebGL: the <img> logo stays.
// ============================================
import * as THREE from './vendor/three/three.module.js';

const root = document.documentElement;
const hero = document.querySelector('.hero');
const img = document.querySelector('.hero-logo');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const saveData = navigator.connection && navigator.connection.saveData;

const supportsWebGL = () => {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; }
};

if (hero && img && !reduce && !saveData && supportsWebGL()) {
  const start = () => (window.requestIdleCallback ? requestIdleCallback(boot, { timeout: 1500 }) : setTimeout(boot, 200));
  if (document.readyState === 'complete') start(); else addEventListener('load', start, { once: true });
}

// ---------- helpers ----------
const loadImage = (src) => new Promise((res, rej) => { const i = new Image(); i.decoding = 'async'; i.onload = () => res(i); i.onerror = rej; i.src = src; });

// Separable box blur on a Float32Array (w x h), r passes for a soft result.
function blur(src, w, h, radius, passes = 2) {
  let a = src, b = new Float32Array(a.length);
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++) {
      let acc = 0; const row = y * w;
      for (let x = -radius; x <= radius; x++) acc += a[row + Math.min(w - 1, Math.max(0, x))];
      for (let x = 0; x < w; x++) {
        b[row + x] = acc / (2 * radius + 1);
        acc += a[row + Math.min(w - 1, x + radius + 1)] - a[row + Math.max(0, x - radius)];
      }
    }
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let y = -radius; y <= radius; y++) acc += b[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (let y = 0; y < h; y++) {
        a[y * w + x] = acc / (2 * radius + 1);
        acc += b[Math.min(h - 1, y + radius + 1) * w + x] - b[Math.max(0, y - radius) * w + x];
      }
    }
  }
  return a;
}

// Height, normal and displacement maps from the logo's own alpha and shading.
function reliefMaps(image, maxW) {
  const w = Math.min(maxW, image.naturalWidth);
  const h = Math.round(w * image.naturalHeight / image.naturalWidth);
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  cx.drawImage(image, 0, 0, w, h);
  const px = cx.getImageData(0, 0, w, h).data;
  const base = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const a = px[i * 4 + 3] / 255;
    const lum = (px[i * 4] * 0.299 + px[i * 4 + 1] * 0.587 + px[i * 4 + 2] * 0.114) / 255;
    base[i] = a * (0.5 + 0.5 * lum);
  }
  const fine = blur(base.slice(), w, h, 1, 2);
  const soft = blur(base.slice(), w, h, Math.max(3, Math.round(w / 140)), 3);

  const nCv = document.createElement('canvas'); nCv.width = w; nCv.height = h;
  const nCx = nCv.getContext('2d'); const nImg = nCx.createImageData(w, h); const n = nImg.data;
  const dCv = document.createElement('canvas'); dCv.width = w; dCv.height = h;
  const dCx = dCv.getContext('2d'); const dImg = dCx.createImageData(w, h); const d = dImg.data;
  const S = 7; // normal strength
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const hl = fine[y * w + Math.max(0, x - 1)], hr = fine[y * w + Math.min(w - 1, x + 1)];
      const hu = fine[Math.max(0, y - 1) * w + x], hd = fine[Math.min(h - 1, y + 1) * w + x];
      let nx = (hl - hr) * S, ny = (hd - hu) * S, nz = 1;
      const len = Math.hypot(nx, ny, nz); nx /= len; ny /= len; nz /= len;
      n[i * 4] = (nx * 0.5 + 0.5) * 255; n[i * 4 + 1] = (ny * 0.5 + 0.5) * 255; n[i * 4 + 2] = (nz * 0.5 + 0.5) * 255; n[i * 4 + 3] = 255;
      const v = Math.min(255, soft[i] * 255 * 1.15);
      d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255;
    }
  }
  nCx.putImageData(nImg, 0, 0); dCx.putImageData(dImg, 0, 0);
  return { normal: nCv, disp: dCv };
}


// A dark studio with softbox strips: what the chrome reflects.
function studioEnvironment(renderer) {
  const env = new THREE.Scene();
  env.add(new THREE.Mesh(new THREE.BoxGeometry(20, 20, 20), new THREE.MeshBasicMaterial({ color: 0x24262d, side: THREE.BackSide })));
  const strip = (w, h, x, y, z, ry, rx, c, k) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.rotation.set(rx, ry, 0); env.add(m);
  };
  strip(16, 4, 0, 6.5, 1, 0, Math.PI / 2.4, 0xffffff, 6);      // overhead softbox
  strip(2.4, 12, -7, 1, 2, Math.PI / 2.6, 0, 0xdfe4ec, 4.5);      // left strip
  strip(2.4, 12, 7, 1, 2, -Math.PI / 2.6, 0, 0xa3adbb, 3.4);
  strip(16, 4.2, 0, 2.6, 9.5, Math.PI, 0, 0xffffff, 3.6);       // big softbox behind the viewer: the silver faces
  strip(16, 3.2, 0, -1.6, 9.5, Math.PI, 0, 0x5a606c, 1.4);      // darker horizon under it: the chrome contrast line      // right strip, steel
  strip(10, 0.5, 0, -5.5, 4, 0, -Math.PI / 2.2, 0x8890a0, 1.2);  // low bounce
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(env, 0.035);
  pm.dispose();
  return rt.texture;
}

// Smoke sheet: the listening room's smoke texture, two scales drifting against
// each other (wisps, not blobs), faded out at every edge.
function smokeMaterial(tex, opts) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTex: { value: tex }, uTime: { value: 0 }, uOpacity: { value: opts.opacity }, uBright: { value: 0.6 },
      uSpeed: { value: new THREE.Vector2(opts.sx, opts.sy) }, uScale: { value: opts.scale }, uRise: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec2 vUv; uniform sampler2D uTex; uniform float uTime, uOpacity, uBright, uScale, uRise; uniform vec2 uSpeed;
      void main(){
        vec2 p = vUv * vec2(uScale, uScale * 0.55);
        float a = texture2D(uTex, p + uSpeed * uTime + vec2(0.0, -uRise)).a;
        float b = texture2D(uTex, p * 1.7 + vec2(0.37, 0.21) - uSpeed.yx * uTime * 1.3).a;
        float m = a * (0.45 + 0.9 * b);
        float edge = smoothstep(0.0, 0.28, vUv.x) * smoothstep(1.0, 0.72, vUv.x) * smoothstep(0.0, 0.3, vUv.y) * smoothstep(1.0, 0.62, vUv.y);
        gl_FragColor = vec4(vec3(0.62, 0.66, 0.74) * uBright, m * edge * uOpacity);
      }`,
  });
}

// Light shaft: additive cone that fades along its length and at its edges.
function shaftMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uOpacity: { value: 0.12 }, uTime: { value: 0 }, uColor: { value: new THREE.Color(0xd6dde8) } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec2 vUv; uniform float uOpacity; uniform float uTime; uniform vec3 uColor;
      void main(){
        float along = 1.0 - vUv.y;                       // 0 at the source (top), 1 at the far end
        float width = mix(0.06, 0.5, along);              // cone widens away from the source
        float edge = 1.0 - smoothstep(width * 0.35, width, abs(vUv.x - 0.5));
        float fall = smoothstep(1.0, 0.15, along) * smoothstep(0.0, 0.08, along);
        float flick = 0.9 + 0.1 * sin(uTime * 1.7 + vUv.y * 6.0);
        gl_FragColor = vec4(uColor, edge * fall * flick * uOpacity);
      }`,
  });
}

// ---------- the scene ----------
async function boot() {
  const small = innerWidth < 700;
  const [logoImg, levels] = await Promise.all([
    loadImage(img.currentSrc || img.src),
    fetch('resource/audio/levels.json').then((r) => (r.ok ? r.json() : null)).catch(() => null),
  ]);

  const canvas = document.createElement('canvas');
  canvas.className = 'hero-3d';
  canvas.setAttribute('aria-hidden', 'true');
  hero.insertBefore(canvas, hero.querySelector('.hero-content'));

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch (e) { canvas.remove(); return; }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, small ? 1.6 : 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;

  const scene = new THREE.Scene();
  scene.environment = studioEnvironment(renderer);
  const camera = new THREE.PerspectiveCamera(24, 1, 10, 20000);

  // Logo
  const maps = reliefMaps(logoImg, small ? 700 : 1100);
  const map = new THREE.Texture(logoImg); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4; map.needsUpdate = true;
  const normalMap = new THREE.CanvasTexture(maps.normal);
  const dispMap = new THREE.CanvasTexture(maps.disp);
  const logoMat = new THREE.MeshStandardMaterial({
    map, transparent: true, alphaTest: 0.04, metalness: 0.92, roughness: 0.3,
    normalMap, normalScale: new THREE.Vector2(1.1, 1.1),
    displacementMap: dispMap, displacementScale: 14, envMapIntensity: 1.6,
  });
  const aspect = logoImg.naturalHeight / logoImg.naturalWidth;
  const BASE_W = 1000; // geometry width in its own units; scaled to the <img> width
  const segX = small ? 180 : 300;
  const logoGeo = new THREE.PlaneGeometry(BASE_W, BASE_W * aspect, segX, Math.round(segX * aspect));
  const logo = new THREE.Mesh(logoGeo, logoMat);
  const logoRig = new THREE.Group(); logoRig.add(logo); scene.add(logoRig);

  // Lights: a key that sweeps across the metal, a cold rim from above.
  const key = new THREE.PointLight(0xffffff, 0, 0, 0); scene.add(key);
  const rim = new THREE.SpotLight(0xcfd8ff, 0, 0, 0.5, 0.8, 0); scene.add(rim); scene.add(rim.target);
  scene.add(new THREE.AmbientLight(0x404452, 0.4));

  // Stage light shafts behind the logo
  const shafts = [];
  for (let i = 0; i < 3; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), shaftMaterial());
    m.renderOrder = -2; scene.add(m); shafts.push({ m, phase: i * 2.1, side: i - 1 });
  }

  // Smoke: sheets behind the metal, one thin veil in front, one low over the buttons.
  const smokeTex = await new THREE.TextureLoader().loadAsync('resource/smoke.png');
  smokeTex.wrapS = smokeTex.wrapT = THREE.RepeatWrapping;
  const sheets = [
    { z: -260, w: 2.6, h: 1.25, dy: 0.05, opts: { opacity: 0.55, sx: 0.012, sy: -0.004, scale: 1.4 } },
    { z: -120, w: 2.0, h: 0.9, dy: -0.12, opts: { opacity: 0.4, sx: -0.016, sy: -0.006, scale: 1.8 } },
    { z: 90, w: 1.9, h: 0.55, dy: -0.32, opts: { opacity: 0.22, sx: 0.02, sy: -0.008, scale: 2.2 } },
  ].map((d) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), smokeMaterial(smokeTex, d.opts)); m.renderOrder = d.z > 0 ? 2 : -1; scene.add(m); return { m, d }; });

  // ---------- layout: world units are CSS pixels at z = 0 ----------
  let W = 1, H = 1, logoW = 1, cxLogo = 0, cyLogo = 0;
  const layout = () => {
    const hr = hero.getBoundingClientRect();
    const ir = img.getBoundingClientRect();
    W = Math.max(1, hr.width); H = Math.max(1, hr.height);
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.position.set(0, 0, (H / 2) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    camera.near = camera.position.z * 0.2; camera.far = camera.position.z * 4;
    camera.updateProjectionMatrix();
    logoW = ir.width || logoW;
    cxLogo = ir.left + ir.width / 2 - (hr.left + W / 2);
    cyLogo = -(ir.top + ir.height / 2 - (hr.top + H / 2));
    logoRig.position.set(cxLogo, cyLogo, 0);
    logo.scale.setScalar(logoW / BASE_W);
    sheets.forEach(({ m, d }) => { m.scale.set(logoW * d.w, Math.max(H * d.h, logoW * 0.6), 1); m.position.set(cxLogo, cyLogo + H * d.dy, d.z); });
    shafts.forEach((s, i) => {
      s.m.scale.set(logoW * (1.1 + i * 0.25), H * 1.15, 1);
      s.m.position.set(cxLogo + s.side * logoW * 0.22, H / 2 - (H * 1.15) / 2 + 40, -220);
    });
  };
  layout();
  new ResizeObserver(layout).observe(hero);
  addEventListener('resize', layout);

  // ---------- music ----------
  const B36 = '0123456789abcdefghijklmnopqrstuvwxyz';
  const sample = () => {
    const now = window.OcomposNow;
    if (!now || !levels) return null;
    if (now.owner instanceof HTMLMediaElement && now.owner.paused) return null;
    const t = now.time(); if (!(t >= 0)) return null;
    const tr = levels.tracks[now.file()]; if (!tr) return { full: 0.5, low: 0.5 };
    const f = Math.floor(t * levels.fps);
    if (f >= tr.full.length) return null;
    return { full: B36.indexOf(tr.full[f]) / levels.scale, low: B36.indexOf(tr.low[f]) / levels.scale };
  };
  let full = 0, low = 0, lowAvg = 0, energy = 0, hit = 0;

  // ---------- pointer + scroll ----------
  let tx = 0, ty = 0, rx = 0, ry = 0;
  if (matchMedia('(hover: hover)').matches) {
    addEventListener('pointermove', (e) => { tx = e.clientX / innerWidth - 0.5; ty = e.clientY / innerHeight - 0.5; }, { passive: true });
  }

  // ---------- run only while the hero is on screen ----------
  let visible = true, raf = 0;
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible && !raf) raf = requestAnimationFrame(frame); }).observe(hero);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && visible && !raf) raf = requestAnimationFrame(frame); });

  const clock = new THREE.Clock();
  let shown = false;
  function frame() {
    raf = 0;
    if (!visible || document.hidden) return;
    const dt = Math.min(0.05, clock.getDelta());
    const t = clock.elapsedTime;

    // Music levels, smoothed: fast attack, slower release.
    const s = sample();
    const tf = s ? s.full : 0, tl = s ? s.low : 0;
    full += (tf - full) * (tf > full ? 0.55 : 0.12);
    low += (tl - low) * (tl > low ? 0.6 : 0.14);
    lowAvg += (low - lowAvg) * 0.03;
    energy += ((s ? 1 : 0) - energy) * 0.04;          // how much the scene is "in the music"
    if (s && low - lowAvg > 0.28 && hit < 0.2) hit = 1; // a kick: the rim light cracks
    hit *= Math.pow(0.02, dt);

    // Logo: idle sway, pointer tilt, a breath on the bass.
    const sway = Math.sin(t * 0.45) * 0.1, nod = Math.sin(t * 0.31 + 1) * 0.045;
    rx += ((ty * 0.22 + nod) - rx) * 0.05;
    ry += ((tx * 0.4 + sway) - ry) * 0.05;
    const scrollTilt = Math.min(1, Math.max(0, scrollY / Math.max(1, H))) * 0.35;
    logoRig.rotation.set(rx + scrollTilt, ry, 0);
    logoRig.scale.setScalar(1 + 0.035 * low * energy);
    logoMat.displacementScale = 12 + 12 * low * energy;
    logoMat.envMapIntensity = 1.55 + 0.7 * full * energy;
    scene.environmentRotation.y = Math.sin(t * 0.28) * 0.32 + ry * 0.8;
    scene.environmentRotation.x = rx * 0.6 + Math.sin(t * 0.19) * 0.08;

    // Key light sweeps across the letters; brighter with the music.
    const sweep = Math.sin(t * 0.55);
    key.position.set(cxLogo + sweep * logoW * 0.75, cyLogo + logoW * 0.16, logoW * 0.32);
    key.intensity = 0.9 + 2.6 * full * energy;
    rim.position.set(cxLogo, cyLogo + H * 0.7, -logoW * 0.25);
    rim.target.position.set(cxLogo, cyLogo, 0);
    rim.intensity = 1.2 + 9 * hit;

    // Shafts and smoke follow the room's energy.
    shafts.forEach((sh) => {
      sh.m.rotation.z = Math.sin(t * 0.21 + sh.phase) * 0.12 + sh.side * 0.18;
      sh.m.material.uniforms.uTime.value = t;
      sh.m.material.uniforms.uOpacity.value = 0.1 + 0.22 * full * energy + 0.25 * hit;
    });
    const rise = Math.min(1, Math.max(0, scrollY / Math.max(1, H)));
    sheets.forEach(({ m }, i) => {
      const u = m.material.uniforms;
      u.uTime.value = t * (1 + 0.6 * full * energy);
      u.uRise.value = rise * (0.25 + i * 0.1);
      u.uBright.value = 0.55 + 0.55 * full * energy + 0.7 * hit;
    });

    renderer.render(scene, camera);
    if (!shown) { shown = true; requestAnimationFrame(() => root.classList.add('hero3d-on')); }
    raf = requestAnimationFrame(frame);
  }

  // Wait for the opening intro to land the logo, then take over.
  const go = () => { layout(); raf = requestAnimationFrame(frame); };
  if (root.classList.contains('intro-on')) {
    const mo = new MutationObserver(() => { if (!root.classList.contains('intro-on')) { mo.disconnect(); go(); } });
    mo.observe(root, { attributes: true, attributeFilter: ['class'] });
  } else go();
}
