import * as THREE from 'three';
import { buildPrestigeBallonDorMesh } from './prestige-ballon-dor-mesh.mjs';

const activeControllers = new Map();

function isBrowserEnvironment() {
  return typeof window !== 'undefined' && typeof document !== 'undefined';
}

function detectSoftwareGl() {
  if (!isBrowserEnvironment()) return true;
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

/**
 * Prestigious fallback Gold Ballon d'Or SVG sculpture for headless or WebGL-unavailable contexts.
 */
export function renderBallonDorFallbackSvg() {
  return `
    <div class="sr-ballon-fallback" data-ballon-dor-fallback="1" role="img" aria-label="Goldener Ballon d'Or 3D Trophäe">
      <svg viewBox="0 0 260 320" class="sr-ballon-fallback-svg" focusable="false" aria-hidden="true">
        <defs>
          <radialGradient id="bdGoldSphere" cx="36%" cy="30%" r="68%">
            <stop offset="0%" stop-color="#fff9db"/>
            <stop offset="28%" stop-color="#ffd700"/>
            <stop offset="68%" stop-color="#d49b00"/>
            <stop offset="100%" stop-color="#6b4400"/>
          </radialGradient>
          <linearGradient id="bdRockGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#fde047"/>
            <stop offset="42%" stop-color="#a16207"/>
            <stop offset="100%" stop-color="#0b1020"/>
          </linearGradient>
          <linearGradient id="bdPlinthGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#1e293b"/>
            <stop offset="100%" stop-color="#030816"/>
          </linearGradient>
          <radialGradient id="bdHalo" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#ffd700" stop-opacity="0.48"/>
            <stop offset="65%" stop-color="#f59e0b" stop-opacity="0.14"/>
            <stop offset="100%" stop-color="#030816" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <ellipse cx="130" cy="118" rx="108" ry="102" fill="url(#bdHalo)"/>
        <g opacity="0.72" fill="#ffe580">
          <circle cx="52" cy="76" r="2.2"/>
          <circle cx="208" cy="84" r="2.6"/>
          <circle cx="72" cy="168" r="1.8"/>
          <circle cx="196" cy="158" r="2.0"/>
          <circle cx="130" cy="24" r="2.4"/>
          <circle cx="176" cy="48" r="1.6"/>
        </g>
        <polygon points="84,234 98,176 130,164 162,176 176,234 152,248 108,248" fill="url(#bdRockGrad)" stroke="#ffd700" stroke-opacity="0.55" stroke-width="1.5"/>
        <polygon points="98,176 130,188 122,244 86,232" fill="#090f1f" fill-opacity="0.58"/>
        <polygon points="162,176 130,188 142,244 174,232" fill="#ffd700" fill-opacity="0.22"/>
        <rect x="64" y="244" width="132" height="28" rx="6" fill="url(#bdPlinthGrad)" stroke="#ffd700" stroke-opacity="0.65" stroke-width="1.6"/>
        <rect x="92" y="253" width="76" height="10" rx="3" fill="#ffd700" fill-opacity="0.85"/>
        <ellipse cx="130" cy="278" rx="82" ry="10" fill="#ffd700" fill-opacity="0.16"/>
        <circle cx="130" cy="114" r="66" fill="url(#bdGoldSphere)" stroke="#fff3b0" stroke-opacity="0.75" stroke-width="1.8"/>
        <g fill="none" stroke="#7c4a03" stroke-opacity="0.58" stroke-width="2.1" stroke-linejoin="round">
          <polygon points="130,86 154,104 145,132 115,132 106,104"/>
          <path d="M130,86 L130,49 M154,104 L188,92 M145,132 L166,162 M115,132 L94,162 M106,104 L72,92"/>
          <path d="M90,62 L130,49 L170,62 M188,92 L188,136 L166,162 M94,162 L72,136 L72,92"/>
        </g>
        <ellipse cx="108" cy="84" rx="22" ry="11" transform="rotate(-24 108 84)" fill="#ffffff" fill-opacity="0.42"/>
      </svg>
    </div>
  `;
}

function createGalaGoldEnvTexture(renderer) {
  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, '#040919');
  bg.addColorStop(0.28, '#171525');
  bg.addColorStop(0.50, '#3a290b');
  bg.addColorStop(0.72, '#131628');
  bg.addColorStop(1, '#02050f');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Warm champagne & gold studio softboxes for gleaming metallic reflections
  const lights = [
    { x: width * 0.24, y: height * 0.28, r: 92, c0: 'rgba(255, 250, 214, 0.96)', c1: 'rgba(255, 215, 0, 0.36)' },
    { x: width * 0.72, y: height * 0.24, r: 108, c0: 'rgba(255, 224, 102, 0.95)', c1: 'rgba(245, 158, 11, 0.34)' },
    { x: width * 0.50, y: height * 0.16, r: 70, c0: 'rgba(255, 255, 240, 0.92)', c1: 'rgba(255, 215, 0, 0.22)' },
    { x: width * 0.86, y: height * 0.52, r: 64, c0: 'rgba(232, 255, 0, 0.62)', c1: 'rgba(232, 255, 0, 0.10)' },
    { x: width * 0.14, y: height * 0.56, r: 68, c0: 'rgba(96, 165, 250, 0.44)', c1: 'rgba(30, 58, 138, 0.10)' },
  ];

  for (const spot of lights) {
    const g = ctx.createRadialGradient(spot.x, spot.y, 4, spot.x, spot.y, spot.r);
    g.addColorStop(0, spot.c0);
    g.addColorStop(0.45, spot.c1);
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(spot.x - spot.r, spot.y - spot.r, spot.r * 2, spot.r * 2);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  if (renderer?.capabilities?.getMaxAnisotropy) {
    texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  }
  texture.needsUpdate = true;
  return texture;
}

function createGoldHammeredBumpTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;

  let seed = 90421;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed & 0xffff) / 0xffff;
  };

  for (let i = 0; i < data.length; i += 4) {
    const v = Math.round(118 + rand() * 34);
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
    data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.needsUpdate = true;
  return tex;
}

function createStardustSpriteTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255, 250, 210, 1)');
  g.addColorStop(0.35, 'rgba(255, 215, 0, 0.82)');
  g.addColorStop(0.7, 'rgba(234, 179, 8, 0.24)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates normalized vertices of an icosahedron (12 pentagonal panel centers on the Ballon d'Or).
 */
function getIcosahedronNormals() {
  const phi = (1 + Math.sqrt(5)) / 2;
  const raw = [
    [-1, phi, 0], [1, phi, 0], [-1, -phi, 0], [1, -phi, 0],
    [0, -1, phi], [0, 1, phi], [0, -1, -phi], [0, 1, -phi],
    [phi, 0, -1], [phi, 0, 1], [-phi, 0, -1], [-phi, 0, 1],
  ];
  return raw.map(([x, y, z]) => new THREE.Vector3(x, y, z).normalize());
}

/**
 * Mounts an interactive Three.js 3D Gold Ballon d'Or Trophy into `container`.
 * - Faceted gleaming gold football sphere with pentagonal/hexagonal seam relief
 * - Obsidian-and-gold crystal mineral pedestal + engraved brass plinth
 * - Slow-rising golden stardust particles
 * - Smooth turntable rotation + pointer-drag inspect
 * - Safe no-op in Node/headless; renders crisp fallback SVG if WebGL is unavailable
 */
export function mountBallonDor3D(container, { interactive = true } = {}) {
  if (!container || !isBrowserEnvironment()) {
    return null;
  }

  const mountKey = container.id || `ballon-dor-${Math.random().toString(36).slice(2, 9)}`;
  const existing = activeControllers.get(container) || activeControllers.get(mountKey);
  if (existing && existing.container === container && container.querySelector('canvas')) {
    existing.resize?.();
    return existing;
  }
  if (existing) {
    existing.dispose();
    activeControllers.delete(container);
    activeControllers.delete(mountKey);
  }

  const isSoftwareGl = detectSoftwareGl();
  let renderer = null;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
  } catch {
    renderer = null;
  }

  if (!renderer) {
    container.innerHTML = renderBallonDorFallbackSvg();
    const fallbackCtrl = {
      container,
      fallback: true,
      resize() {},
      dispose() {
        activeControllers.delete(container);
        activeControllers.delete(mountKey);
      },
    };
    activeControllers.set(container, fallbackCtrl);
    activeControllers.set(mountKey, fallbackCtrl);
    return fallbackCtrl;
  }

  const width = Math.max(220, container.clientWidth || 320);
  const height = Math.max(260, container.clientHeight || 360);

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.24;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.setSize(width, height);

  container.innerHTML = '';
  renderer.domElement.className = 'sr-ballon-dor-canvas';
  renderer.domElement.setAttribute('data-testid', 'ballon-dor-webgl-canvas');
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 60);
  camera.position.set(0, 0.36, 4.7);
  camera.lookAt(0, 0.08, 0);

  const envTex = createGalaGoldEnvTexture(renderer);
  const bumpTex = createGoldHammeredBumpTexture();
  const dustTex = createStardustSpriteTexture();
  scene.environment = envTex;

  // Gala lighting rig
  const hemiLight = new THREE.HemisphereLight(0xfff4c2, 0x050918, 1.15);
  scene.add(hemiLight);

  const keySpot = new THREE.SpotLight(0xffe17d, 7.2, 20, Math.PI / 4, 0.45, 1.2);
  keySpot.position.set(3.2, 4.4, 3.8);
  scene.add(keySpot);

  const warmFill = new THREE.PointLight(0xffb703, 4.4, 14, 1.4);
  warmFill.position.set(-2.9, 1.1, 2.8);
  scene.add(warmFill);

  const rimLight = new THREE.DirectionalLight(0xfffbeb, 2.6);
  rimLight.position.set(-1.6, 2.8, -3.5);
  scene.add(rimLight);

  const voltRim = new THREE.PointLight(0xe8ff00, 1.8, 10, 1.8);
  voltRim.position.set(2.4, -0.6, -2.5);
  scene.add(voltRim);

  const geometries = [];
  const materials = [];
  const trackGeo = (g) => {
    geometries.push(g);
    return g;
  };
  const trackMat = (m) => {
    materials.push(m);
    return m;
  };

  // Trophy Root Hierarchy — High-Poly 24K Gold Prestige Ballon d'Or
  const trophyGroup = new THREE.Group();
  trophyGroup.name = 'BallonDorTrophyGroup';
  scene.add(trophyGroup);

  const { mesh: prestigeMesh, geometries: prestigeGeos, material: prestigeShaderMat } = buildPrestigeBallonDorMesh({
    unlocked: true,
    scale: 0.48,
    lightAngleDeg: 42,
  });
  for (const g of prestigeGeos) trackGeo(g);
  trackMat(prestigeShaderMat);

  const prestigeHolder = new THREE.Group();
  prestigeHolder.add(prestigeMesh);
  const pBox = new THREE.Box3().setFromObject(prestigeHolder);
  const pCenter = new THREE.Vector3();
  pBox.getCenter(pCenter);
  prestigeHolder.position.set(-pCenter.x, -pCenter.y, -pCenter.z);
  trophyGroup.add(prestigeHolder);

  // Subtle Golden Floor Glow Ring
  const haloGeo = trackGeo(new THREE.RingGeometry(0.88, 1.38, 48));
  const haloMat = trackMat(new THREE.MeshBasicMaterial({
    color: 0xffd700,
    transparent: true,
    opacity: 0.22,
    side: THREE.DoubleSide,
    depthWrite: false,
  }));
  const haloMesh = new THREE.Mesh(haloGeo, haloMat);
  haloMesh.rotation.x = -Math.PI / 2;
  haloMesh.position.set(0, -1.27, 0);
  trophyGroup.add(haloMesh);

  // 3. Slow-Rising Golden Stardust Particles
  const particleCount = isSoftwareGl ? 64 : 130;
  const positions = new Float32Array(particleCount * 3);
  const speeds = new Float32Array(particleCount);
  const phases = new Float32Array(particleCount);
  const radii = new Float32Array(particleCount);

  let pSeed = 202627;
  const pRand = () => {
    pSeed = (pSeed * 1664525 + 1013904223) >>> 0;
    return (pSeed & 0xffff) / 0xffff;
  };

  for (let i = 0; i < particleCount; i += 1) {
    const angle = pRand() * Math.PI * 2;
    const radius = 0.82 + pRand() * 1.18;
    const y = -1.25 + pRand() * 2.85;
    positions[i * 3] = Math.cos(angle) * radius;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = Math.sin(angle) * radius;
    speeds[i] = 0.14 + pRand() * 0.22;
    phases[i] = angle;
    radii[i] = radius;
  }

  const dustGeo = trackGeo(new THREE.BufferGeometry());
  dustGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const dustMat = trackMat(new THREE.PointsMaterial({
    map: dustTex,
    color: 0xffe066,
    size: 0.12,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  const stardust = new THREE.Points(dustGeo, dustMat);
  scene.add(stardust);

  // Interaction & Animation State
  let disposed = false;
  let frameId = 0;
  let lastTime = performance.now();
  let isDragging = false;
  let lastX = 0;
  let lastY = 0;
  let rotY = 0.35;
  let rotX = 0.05;
  let velY = 0.36;
  let velX = 0;

  const canvas = renderer.domElement;

  const onPointerDown = (e) => {
    if (!interactive) return;
    isDragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.classList.add('is-dragging');
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch { /* ignore synthetic events */ }
  };

  const onPointerMove = (e) => {
    if (!interactive || !isDragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    rotY += dx * 0.011;
    rotX = Math.max(-0.36, Math.min(0.36, rotX + dy * 0.007));
    velY = dx * 0.06;
    velX = dy * 0.03;
  };

  const onPointerUp = (e) => {
    if (!isDragging) return;
    isDragging = false;
    canvas.classList.remove('is-dragging');
    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch { /* ignore */ }
  };

  const onResize = () => {
    if (disposed) return;
    const w = Math.max(220, container.clientWidth || 320);
    const h = Math.max(260, container.clientHeight || 360);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };

  if (interactive) {
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
  }
  window.addEventListener('resize', onResize);

  function tick() {
    if (disposed) return;
    const now = performance.now();
    const dt = Math.min(0.08, Math.max(0.004, (now - lastTime) / 1000));
    lastTime = now;

    if (!isDragging) {
      // Smooth inertia back toward serene gala turntable cruise
      velY += (0.36 - velY) * Math.min(1, dt * 2.8);
      velX *= Math.max(0, 1 - dt * 5.0);
      rotY += velY * dt;
      rotX += (0.04 - rotX) * Math.min(1, dt * 2.2) + velX * dt;
    }

    trophyGroup.rotation.y = rotY;
    trophyGroup.rotation.x = rotX;
    trophyGroup.position.y = Math.sin(now * 0.0014) * 0.04;
    if (prestigeShaderMat?.uniforms?.uTime) {
      prestigeShaderMat.uniforms.uTime.value = now * 0.001;
    }

    // Gentle upward stardust drift
    const posAttr = dustGeo.getAttribute('position');
    const arr = posAttr.array;
    for (let i = 0; i < particleCount; i += 1) {
      const idx = i * 3;
      let y = arr[idx + 1] + speeds[i] * dt;
      if (y > 1.75) {
        y = -1.25;
      }
      const angle = phases[i] + now * 0.00028 * (i % 2 === 0 ? 1 : -1);
      const rad = radii[i];
      arr[idx] = Math.cos(angle) * rad;
      arr[idx + 1] = y;
      arr[idx + 2] = Math.sin(angle) * rad;
    }
    posAttr.needsUpdate = true;

    renderer.render(scene, camera);

    if (isSoftwareGl) {
      frameId = window.setTimeout(tick, 90);
    } else {
      frameId = window.requestAnimationFrame(tick);
    }
  }

  renderer.render(scene, camera);
  if (isSoftwareGl) {
    frameId = window.setTimeout(tick, 90);
  } else {
    frameId = window.requestAnimationFrame(tick);
  }

  const controller = {
    container,
    mountKey,
    fallback: false,
    resize: onResize,
    dispose() {
      if (disposed) return;
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      if (interactive) {
        canvas.removeEventListener('pointerdown', onPointerDown);
        canvas.removeEventListener('pointermove', onPointerMove);
        canvas.removeEventListener('pointerup', onPointerUp);
        canvas.removeEventListener('pointercancel', onPointerUp);
      }
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      envTex.dispose();
      bumpTex.dispose();
      dustTex.dispose();
      renderer.dispose();
      activeControllers.delete(container);
      activeControllers.delete(mountKey);
    },
  };

  activeControllers.set(container, controller);
  activeControllers.set(mountKey, controller);
  return controller;
}

/**
 * Unmounts & disposes the 3D Gold Ballon d'Or Trophy bound to `container`.
 * Safe no-op if nothing is mounted or in Node.js.
 */
export function unmountBallonDor3D(container) {
  if (!container) return false;
  const ctrl = activeControllers.get(container)
    || (typeof container === 'string' ? activeControllers.get(container) : null)
    || (container?.id ? activeControllers.get(container.id) : null);
  if (!ctrl) return false;
  ctrl.dispose();
  return true;
}

/**
 * Disposes all mounted 3D Ballon d'Or instances.
 */
export function unmountAllBallonDor3D() {
  const unique = new Set(activeControllers.values());
  for (const ctrl of unique) {
    ctrl.dispose();
  }
  activeControllers.clear();
}
