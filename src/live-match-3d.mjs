import * as THREE from 'three';

const PITCH_LENGTH = 105;
const PITCH_WIDTH = 68;
const HALF_L = PITCH_LENGTH / 2;
const HALF_W = PITCH_WIDTH / 2;

let activeController = null;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function pitchCoordToWorld(nx = 50, ny = 50) {
  const x = ((clamp(Number(nx) || 50, 0, 100) - 50) / 100) * PITCH_LENGTH;
  const z = ((clamp(Number(ny) || 50, 0, 100) - 50) / 100) * PITCH_WIDTH;
  return { x, z };
}

/**
 * Pure camera director: computes smooth Broadcast TV camera vs. Penalty-Box Highlight Zoom.
 */
export function computeBroadcastCameraTarget(session) {
  const ball = session?.ball || { x: 50, y: 50 };
  const highlight = session?.highlight3D;
  const isHighlight = Boolean(highlight?.active);

  const focusNx = isHighlight && typeof highlight.targetX === 'number' ? highlight.targetX : ball.x;
  const focusNy = isHighlight && typeof highlight.targetY === 'number' ? highlight.targetY : ball.y;
  const world = pitchCoordToWorld(focusNx, focusNy);

  if (isHighlight) {
    const kind = highlight.kind || 'chance';
    const sideSign = world.x >= 0 ? 1 : -1;

    if (kind === 'goal') {
      // Dramatic low penalty-box goal celebration zoom
      return {
        mode: 'highlight-goal',
        fov: 31,
        pos: {
          x: clamp(world.x - sideSign * 14, -56, 56),
          y: 11.5,
          z: clamp(world.z + 20, 14, 34),
        },
        lookAt: {
          x: clamp(world.x + sideSign * 3.5, -52.5, 52.5),
          y: 1.4,
          z: clamp(world.z * 0.5, -16, 16),
        },
      };
    }

    if (kind === 'penalty') {
      // Tight behind-the-spot penalty drama angle
      return {
        mode: 'highlight-penalty',
        fov: 32,
        pos: {
          x: clamp(world.x - sideSign * 17, -54, 54),
          y: 9.5,
          z: 14.5,
        },
        lookAt: {
          x: sideSign * 50,
          y: 1.5,
          z: 0,
        },
      };
    }

    if (kind === 'counter') {
      // Dynamic fast-break tracking shot
      return {
        mode: 'highlight-counter',
        fov: 36,
        pos: {
          x: clamp(world.x * 0.85, -42, 42),
          y: 18.5,
          z: clamp(world.z * 0.45 + 29, 20, 40),
        },
        lookAt: {
          x: clamp(world.x + sideSign * 7, -50, 50),
          y: 1.0,
          z: clamp(world.z * 0.6, -24, 24),
        },
      };
    }

    // Default big chance penalty-box zoom
    return {
      mode: 'highlight-chance',
      fov: 33,
      pos: {
        x: clamp(world.x - sideSign * 15, -54, 54),
        y: 13.5,
        z: clamp(world.z * 0.45 + 23, 16, 35),
      },
      lookAt: {
        x: clamp(world.x + sideSign * 4, -52, 52),
        y: 1.2,
        z: clamp(world.z * 0.55, -20, 20),
      },
    };
  }

  // Standard elevated TV Broadcast camera tracking the ball
  return {
    mode: 'broadcast',
    fov: 40,
    pos: {
      x: clamp(world.x * 0.58, -32, 32),
      y: 30,
      z: clamp(46 + world.z * 0.22, 38, 54),
    },
    lookAt: {
      x: clamp(world.x * 0.72, -40, 40),
      y: 0.6,
      z: clamp(world.z * 0.35, -14, 14),
    },
  };
}

function detectSoftwareGl() {
  try {
    if (typeof document === 'undefined') return true;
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

function createPitchTexture(renderer) {
  const width = 1024;
  const height = 664;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  // Mowed alternating grass stripes
  const stripes = 18;
  const stripeW = width / stripes;
  for (let i = 0; i < stripes; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? '#115830' : '#166838';
    ctx.fillRect(i * stripeW, 0, stripeW + 1, height);
  }

  // Subtle cross-mow shading & fine turf grain
  const vignette = ctx.createRadialGradient(width / 2, height / 2, height * 0.12, width / 2, height / 2, width * 0.62);
  vignette.addColorStop(0, 'rgba(180, 255, 190, 0.08)');
  vignette.addColorStop(1, 'rgba(2, 16, 10, 0.24)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);

  let seed = 42019;
  const nextRand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed & 0xffff) / 0xffff;
  };
  ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
  for (let i = 0; i < 3600; i += 1) {
    ctx.fillRect(nextRand() * width, nextRand() * height, 2, 2);
  }

  // Crisp white chalk lines (FIFA proportions)
  const padX = 24;
  const padY = 20;
  const pw = width - padX * 2;
  const ph = height - padY * 2;
  const sx = pw / PITCH_LENGTH;
  const sy = ph / PITCH_WIDTH;

  ctx.strokeStyle = 'rgba(244, 250, 255, 0.92)';
  ctx.fillStyle = 'rgba(244, 250, 255, 0.92)';
  ctx.lineWidth = 3.2;

  // Outer boundary
  ctx.strokeRect(padX, padY, pw, ph);

  // Halfway line
  ctx.beginPath();
  ctx.moveTo(width / 2, padY);
  ctx.lineTo(width / 2, height - padY);
  ctx.stroke();

  // Center circle (9.15m radius) & spot
  ctx.beginPath();
  ctx.arc(width / 2, height / 2, 9.15 * sy, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(width / 2, height / 2, 4, 0, Math.PI * 2);
  ctx.fill();

  // Penalty boxes (16.5m x 40.32m) & 6-yard boxes (5.5m x 18.32m)
  const penW = 16.5 * sx;
  const penH = 40.32 * sy;
  const goalBoxW = 5.5 * sx;
  const goalBoxH = 18.32 * sy;
  const penSpotDist = 11 * sx;
  const arcR = 9.15 * sy;

  // Left penalty area
  ctx.strokeRect(padX, height / 2 - penH / 2, penW, penH);
  ctx.strokeRect(padX, height / 2 - goalBoxH / 2, goalBoxW, goalBoxH);
  ctx.beginPath();
  ctx.arc(padX + penSpotDist, height / 2, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(padX + penSpotDist, height / 2, arcR, -0.64, 0.64);
  ctx.stroke();

  // Right penalty area
  ctx.strokeRect(width - padX - penW, height / 2 - penH / 2, penW, penH);
  ctx.strokeRect(width - padX - goalBoxW, height / 2 - goalBoxH / 2, goalBoxW, goalBoxH);
  ctx.beginPath();
  ctx.arc(width - padX - penSpotDist, height / 2, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(width - padX - penSpotDist, height / 2, arcR, Math.PI - 0.64, Math.PI + 0.64);
  ctx.stroke();

  // Corner arcs
  const cornerR = 1.6 * sy;
  ctx.beginPath(); ctx.arc(padX, padY, cornerR, 0, Math.PI / 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(width - padX, padY, cornerR, Math.PI / 2, Math.PI); ctx.stroke();
  ctx.beginPath(); ctx.arc(width - padX, height - padY, cornerR, Math.PI, Math.PI * 1.5); ctx.stroke();
  ctx.beginPath(); ctx.arc(padX, height - padY, cornerR, Math.PI * 1.5, Math.PI * 2); ctx.stroke();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  if (renderer?.capabilities?.getMaxAnisotropy) {
    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }
  texture.needsUpdate = true;
  return texture;
}

function createGoalNetTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(240, 248, 255, 0.72)';
  ctx.lineWidth = 2;
  const step = 16;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(size, i); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 2);
  tex.needsUpdate = true;
  return tex;
}

function createFootballTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#0f172a';
  for (let y = 12; y < size; y += 32) {
    for (let x = 12; x < size; x += 32) {
      ctx.beginPath();
      ctx.arc(x + ((y / 32) % 2) * 16, y, 7, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildGoalAssembly(sideSign, postMat, netMat, disposables) {
  const group = new THREE.Group();
  const goalW = 7.32;
  const goalH = 2.44;
  const goalD = 2.25;
  const r = 0.08;

  const postGeo = new THREE.CylinderGeometry(r, r, goalH, 10);
  const barGeo = new THREE.CylinderGeometry(r, r, goalW + r * 2, 10);
  const sideNetGeo = new THREE.PlaneGeometry(goalD, goalH);
  const backNetGeo = new THREE.PlaneGeometry(goalW, goalH);
  const topNetGeo = new THREE.PlaneGeometry(goalD, goalW);
  disposables.geometries.push(postGeo, barGeo, sideNetGeo, backNetGeo, topNetGeo);

  const leftPost = new THREE.Mesh(postGeo, postMat);
  leftPost.position.set(0, goalH / 2, -goalW / 2);
  const rightPost = new THREE.Mesh(postGeo, postMat);
  rightPost.position.set(0, goalH / 2, goalW / 2);

  const crossbar = new THREE.Mesh(barGeo, postMat);
  crossbar.rotation.x = Math.PI / 2;
  crossbar.position.set(0, goalH, 0);

  const backNet = new THREE.Mesh(backNetGeo, netMat);
  backNet.rotation.y = Math.PI / 2;
  backNet.position.set(sideSign * goalD, goalH / 2, 0);

  const sideNetL = new THREE.Mesh(sideNetGeo, netMat);
  sideNetL.position.set(sideSign * (goalD / 2), goalH / 2, -goalW / 2);

  const sideNetR = new THREE.Mesh(sideNetGeo, netMat);
  sideNetR.position.set(sideSign * (goalD / 2), goalH / 2, goalW / 2);

  const topNet = new THREE.Mesh(topNetGeo, netMat);
  topNet.rotation.x = -Math.PI / 2;
  topNet.position.set(sideSign * (goalD / 2), goalH, 0);

  group.add(leftPost, rightPost, crossbar, backNet, sideNetL, sideNetR, topNet);
  group.position.set(sideSign * (HALF_L - 1.2), 0, 0);
  return group;
}

function buildStadiumEnvironment(scene, disposables) {
  const standMat = new THREE.MeshStandardMaterial({ color: 0x0b1324, roughness: 0.88, metalness: 0.15 });
  const tierMat = new THREE.MeshStandardMaterial({ color: 0x13203a, roughness: 0.82, metalness: 0.18 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x070c18, roughness: 0.72, metalness: 0.35 });
  const boardMat = new THREE.MeshStandardMaterial({
    color: 0x0f2554,
    emissive: 0x1d4ed8,
    emissiveIntensity: 0.35,
    roughness: 0.4,
  });
  const pylonMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6, metalness: 0.65 });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xf4f9ff });
  const voltTrimMat = new THREE.MeshBasicMaterial({ color: 0xe8ff00 });

  disposables.materials.push(standMat, tierMat, roofMat, boardMat, pylonMat, lampMat, voltTrimMat);

  // Perimeter LED advertising boards
  const northBoardGeo = new THREE.BoxGeometry(PITCH_LENGTH + 8, 1.1, 0.35);
  const eastBoardGeo = new THREE.BoxGeometry(0.35, 1.1, PITCH_WIDTH + 6);
  disposables.geometries.push(northBoardGeo, eastBoardGeo);

  const northBoard = new THREE.Mesh(northBoardGeo, boardMat);
  northBoard.position.set(0, 0.55, -(HALF_W + 3.2));
  const southBoard = new THREE.Mesh(northBoardGeo, boardMat);
  southBoard.position.set(0, 0.55, HALF_W + 3.2);
  const westBoard = new THREE.Mesh(eastBoardGeo, boardMat);
  westBoard.position.set(-(HALF_L + 4.2), 0.55, 0);
  const eastBoard = new THREE.Mesh(eastBoardGeo, boardMat);
  eastBoard.position.set(HALF_L + 4.2, 0.55, 0);
  scene.add(northBoard, southBoard, westBoard, eastBoard);

  // Subtle neon-volt ribbon along north stand
  const ribbonGeo = new THREE.BoxGeometry(PITCH_LENGTH + 8, 0.16, 0.4);
  disposables.geometries.push(ribbonGeo);
  const ribbon = new THREE.Mesh(ribbonGeo, voltTrimMat);
  ribbon.position.set(0, 1.16, -(HALF_W + 3.2));
  scene.add(ribbon);

  // 4 Tiered Stadium Stands
  const addStand = (w, d, x, z, rotY) => {
    const standGroup = new THREE.Group();
    for (let t = 0; t < 3; t += 1) {
      const geo = new THREE.BoxGeometry(w, 3.6 + t * 2.2, d * 0.36);
      disposables.geometries.push(geo);
      const mesh = new THREE.Mesh(geo, t % 2 === 0 ? standMat : tierMat);
      mesh.position.set(0, 1.8 + t * 3.1, t * (d * 0.34));
      standGroup.add(mesh);
    }
    const roofGeo = new THREE.BoxGeometry(w + 2, 0.65, d * 0.95);
    disposables.geometries.push(roofGeo);
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.set(0, 14.2, d * 0.35);
    standGroup.add(roof);

    standGroup.position.set(x, 0, z);
    standGroup.rotation.y = rotY;
    scene.add(standGroup);
  };

  addStand(PITCH_LENGTH + 18, 16, 0, -(HALF_W + 10.5), Math.PI);
  addStand(PITCH_LENGTH + 18, 16, 0, HALF_W + 10.5, 0);
  addStand(PITCH_WIDTH + 16, 14, -(HALF_L + 11.5), 0, -Math.PI / 2);
  addStand(PITCH_WIDTH + 16, 14, HALF_L + 11.5, 0, Math.PI / 2);

  // 4 Corner Floodlight Towers
  const towerGeo = new THREE.CylinderGeometry(0.45, 0.85, 32, 8);
  const headGeo = new THREE.BoxGeometry(4.8, 2.4, 0.9);
  const glowGeo = new THREE.SphereGeometry(2.6, 12, 12);
  const glowMat = new THREE.MeshBasicMaterial({
    color: 0xdbeafe,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  disposables.geometries.push(towerGeo, headGeo, glowGeo);
  disposables.materials.push(glowMat);

  const corners = [
    [-HALF_L - 10, -HALF_W - 10],
    [HALF_L + 10, -HALF_W - 10],
    [-HALF_L - 10, HALF_W + 10],
    [HALF_L + 10, HALF_W + 10],
  ];

  for (const [cx, cz] of corners) {
    const tower = new THREE.Group();
    const pole = new THREE.Mesh(towerGeo, pylonMat);
    pole.position.y = 16;
    const head = new THREE.Mesh(headGeo, lampMat);
    head.position.set(0, 32, 0);
    head.lookAt(0, 0, 0);
    const halo = new THREE.Mesh(glowGeo, glowMat);
    halo.position.set(0, 32, 0);
    tower.add(pole, head, halo);
    tower.position.set(cx, 0, cz);
    scene.add(tower);
  }

  // Animated Crowd Lights (Points across all 4 tiered stands)
  const crowdCount = 720;
  const positions = new Float32Array(crowdCount * 3);
  const colors = new Float32Array(crowdCount * 3);
  let seed = 918273;
  const nextRand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed & 0xffff) / 0xffff;
  };
  const palette = [
    new THREE.Color(0x60a5fa),
    new THREE.Color(0xe8ff00),
    new THREE.Color(0xf8fafc),
    new THREE.Color(0xef4444),
    new THREE.Color(0x38bdf8),
  ];

  for (let i = 0; i < crowdCount; i += 1) {
    const band = i % 4;
    const tier = Math.floor(nextRand() * 3);
    const y = 3.2 + tier * 3.1 + nextRand() * 1.4;
    let x = 0;
    let z = 0;
    if (band === 0) {
      x = (nextRand() - 0.5) * (PITCH_LENGTH + 14);
      z = -(HALF_W + 7.5 + tier * 4.5 + nextRand() * 2);
    } else if (band === 1) {
      x = (nextRand() - 0.5) * (PITCH_LENGTH + 14);
      z = HALF_W + 7.5 + tier * 4.5 + nextRand() * 2;
    } else if (band === 2) {
      x = -(HALF_L + 8.5 + tier * 4.2 + nextRand() * 2);
      z = (nextRand() - 0.5) * (PITCH_WIDTH + 10);
    } else {
      x = HALF_L + 8.5 + tier * 4.2 + nextRand() * 2;
      z = (nextRand() - 0.5) * (PITCH_WIDTH + 10);
    }
    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;

    const c = palette[Math.floor(nextRand() * palette.length)];
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  const crowdGeo = new THREE.BufferGeometry();
  crowdGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  crowdGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const crowdMat = new THREE.PointsMaterial({
    size: 0.72,
    vertexColors: true,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  disposables.geometries.push(crowdGeo);
  disposables.materials.push(crowdMat);

  const crowdPoints = new THREE.Points(crowdGeo, crowdMat);
  scene.add(crowdPoints);

  return { crowdMat };
}

function createArticulatedPlayer(kitMat, shortsMat, skinMat, shadowMat, sharedGeos) {
  const group = new THREE.Group();

  const shadow = new THREE.Mesh(sharedGeos.shadowGeo, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  group.add(shadow);

  const bodyRig = new THREE.Group();
  group.add(bodyRig);

  const leftLeg = new THREE.Mesh(sharedGeos.legGeo, shortsMat);
  leftLeg.position.set(-0.14, 0.42, 0);
  const rightLeg = new THREE.Mesh(sharedGeos.legGeo, shortsMat);
  rightLeg.position.set(0.14, 0.42, 0);

  const torso = new THREE.Mesh(sharedGeos.torsoGeo, kitMat);
  torso.position.set(0, 1.12, 0);
  torso.castShadow = true;

  const head = new THREE.Mesh(sharedGeos.headGeo, skinMat);
  head.position.set(0, 1.72, 0);

  bodyRig.add(leftLeg, rightLeg, torso, head);

  return {
    group,
    bodyRig,
    leftLeg,
    rightLeg,
    currentX: 0,
    currentZ: 0,
    targetX: 0,
    targetZ: 0,
    phase: Math.random() * Math.PI * 2,
    playerId: '',
  };
}

function renderWebGLFallback(container, session) {
  if (!container || typeof container.innerHTML === 'undefined') return;
  const home = session?.home?.teamName || 'Heim';
  const away = session?.away?.teamName || 'Gast';
  const score = `${session?.home?.score ?? 0} : ${session?.away?.score ?? 0}`;
  container.innerHTML = `
    <div class="lm-3d-fallback" data-testid="live-match-3d-fallback">
      <span class="lm-3d-fallback-badge">3D BROADCAST FALLBACK</span>
      <strong>${home} ${score} ${away}</strong>
      <small>WebGL ist in dieser Umgebung nicht verfuegbar — 2D Taktik-Ansicht aktiv.</small>
    </div>
  `;
}

export function mountLiveMatch3D(container, session) {
  // 100% safe no-op in Node/headless
  if (typeof document === 'undefined' || typeof window === 'undefined' || !container) {
    return { mounted: false, fallback: true, reason: 'headless-or-no-container' };
  }

  // Reuse if already mounted on this exact container
  if (activeController && activeController.container === container && container.querySelector('canvas')) {
    activeController.update(session);
    return activeController;
  }

  if (activeController) {
    unmountLiveMatch3D();
  }

  const isSoftwareGl = detectSoftwareGl();
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: false,
      powerPreference: 'high-performance',
    });
  } catch {
    renderWebGLFallback(container, session);
    return { mounted: false, fallback: true, reason: 'webgl-unavailable' };
  }

  const width = Math.max(320, container.clientWidth || 720);
  const height = Math.max(200, container.clientHeight || 405);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setSize(width, height);

  container.innerHTML = '';
  renderer.domElement.className = 'lm-3d-webgl-canvas';
  renderer.domElement.setAttribute('data-testid', 'live-match-3d-canvas');
  container.appendChild(renderer.domElement);

  const disposables = { geometries: [], materials: [], textures: [] };

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x040916);
  scene.fog = new THREE.FogExp2(0x050c1d, 0.0052);

  const camera = new THREE.PerspectiveCamera(40, width / height, 0.5, 320);
  const initCam = computeBroadcastCameraTarget(session);
  camera.position.set(initCam.pos.x, initCam.pos.y, initCam.pos.z);
  camera.lookAt(initCam.lookAt.x, initCam.lookAt.y, initCam.lookAt.z);

  // Stadium Floodlight & Ambient Lighting
  const hemiLight = new THREE.HemisphereLight(0xcbe4ff, 0x0b2618, 1.05);
  scene.add(hemiLight);

  const keyFlood = new THREE.DirectionalLight(0xfff7e6, 2.2);
  keyFlood.position.set(-44, 48, 34);
  if (!isSoftwareGl) {
    keyFlood.castShadow = true;
    keyFlood.shadow.mapSize.set(1024, 1024);
    keyFlood.shadow.camera.left = -64;
    keyFlood.shadow.camera.right = 64;
    keyFlood.shadow.camera.top = 48;
    keyFlood.shadow.camera.bottom = -48;
  }
  scene.add(keyFlood);

  const coolFlood = new THREE.DirectionalLight(0x93c5fd, 1.25);
  coolFlood.position.set(46, 42, -32);
  scene.add(coolFlood);

  // Pitch Apron + Textured Mowed 3D Grass Pitch
  const apronGeo = new THREE.PlaneGeometry(PITCH_LENGTH + 34, PITCH_WIDTH + 28);
  const apronMat = new THREE.MeshStandardMaterial({ color: 0x082517, roughness: 0.96 });
  const apron = new THREE.Mesh(apronGeo, apronMat);
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -0.05;
  scene.add(apron);

  const pitchTex = createPitchTexture(renderer);
  const pitchGeo = new THREE.PlaneGeometry(PITCH_LENGTH + 4.8, PITCH_WIDTH + 3.8);
  const pitchMat = new THREE.MeshStandardMaterial({
    map: pitchTex,
    roughness: 0.88,
    metalness: 0.04,
  });
  const pitchMesh = new THREE.Mesh(pitchGeo, pitchMat);
  pitchMesh.rotation.x = -Math.PI / 2;
  pitchMesh.receiveShadow = true;
  scene.add(pitchMesh);
  disposables.geometries.push(apronGeo, pitchGeo);
  disposables.materials.push(apronMat, pitchMat);
  disposables.textures.push(pitchTex);

  // 3D Goals & Nets
  const postMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.28, metalness: 0.3 });
  const netTex = createGoalNetTexture();
  const netMat = new THREE.MeshBasicMaterial({
    map: netTex,
    transparent: true,
    opacity: 0.56,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  disposables.materials.push(postMat, netMat);
  disposables.textures.push(netTex);
  scene.add(buildGoalAssembly(-1, postMat, netMat, disposables));
  scene.add(buildGoalAssembly(1, postMat, netMat, disposables));

  // Stadium Stands, Floodlight Towers & Animated Crowd Lights
  const { crowdMat } = buildStadiumEnvironment(scene, disposables);

  // Articulated 22 Players
  const sharedGeos = {
    shadowGeo: new THREE.CircleGeometry(0.62, 16),
    legGeo: new THREE.CylinderGeometry(0.11, 0.1, 0.82, 8),
    torsoGeo: new THREE.CylinderGeometry(0.32, 0.25, 0.92, 10),
    headGeo: new THREE.SphereGeometry(0.24, 12, 10),
  };
  disposables.geometries.push(sharedGeos.shadowGeo, sharedGeos.legGeo, sharedGeos.torsoGeo, sharedGeos.headGeo);

  const homeKitMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, emissive: 0x0b1f5e, emissiveIntensity: 0.22, roughness: 0.48 });
  const homeShortsMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.65 });
  const awayKitMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.48 });
  const awayShortsMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.6 });
  const gkKitMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0x78350f, emissiveIntensity: 0.25, roughness: 0.42 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xe6b89c, roughness: 0.72 });
  const shadowMat = new THREE.MeshBasicMaterial({ color: 0x02060f, transparent: true, opacity: 0.42, depthWrite: false });
  disposables.materials.push(homeKitMat, homeShortsMat, awayKitMat, awayShortsMat, gkKitMat, skinMat, shadowMat);

  const homeActors = [];
  const awayActors = [];
  for (let i = 0; i < 11; i += 1) {
    const isGk = i === 0;
    const hActor = createArticulatedPlayer(isGk ? gkKitMat : homeKitMat, homeShortsMat, skinMat, shadowMat, sharedGeos);
    scene.add(hActor.group);
    homeActors.push(hActor);

    const aActor = createArticulatedPlayer(isGk ? gkKitMat : awayKitMat, awayShortsMat, skinMat, shadowMat, sharedGeos);
    scene.add(aActor.group);
    awayActors.push(aActor);
  }

  // Carrier highlight ring on turf
  const carrierRingGeo = new THREE.RingGeometry(0.72, 1.05, 24);
  const carrierRingMat = new THREE.MeshBasicMaterial({
    color: 0xe8ff00,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  const carrierRing = new THREE.Mesh(carrierRingGeo, carrierRingMat);
  carrierRing.rotation.x = -Math.PI / 2;
  carrierRing.position.y = 0.05;
  scene.add(carrierRing);
  disposables.geometries.push(carrierRingGeo);
  disposables.materials.push(carrierRingMat);

  // 3D Football + Dynamic Ground Shadow
  const ballTex = createFootballTexture();
  const ballGeo = new THREE.SphereGeometry(0.32, 18, 14);
  const ballMat = new THREE.MeshStandardMaterial({ map: ballTex, roughness: 0.35, metalness: 0.05 });
  const ballMesh = new THREE.Mesh(ballGeo, ballMat);
  ballMesh.castShadow = true;
  ballMesh.position.set(0, 0.32, 0);
  scene.add(ballMesh);

  const ballShadowGeo = new THREE.CircleGeometry(0.45, 16);
  const ballShadowMat = new THREE.MeshBasicMaterial({ color: 0x020612, transparent: true, opacity: 0.48, depthWrite: false });
  const ballShadow = new THREE.Mesh(ballShadowGeo, ballShadowMat);
  ballShadow.rotation.x = -Math.PI / 2;
  ballShadow.position.y = 0.04;
  scene.add(ballShadow);
  disposables.geometries.push(ballGeo, ballShadowGeo);
  disposables.materials.push(ballMat, ballShadowMat);
  disposables.textures.push(ballTex);

  // Animation & interpolation state
  let currentSession = session || null;
  let disposed = false;
  let frameId = 0;
  let lastTime = performance.now();
  let elapsed = 0;

  const camCurPos = new THREE.Vector3(initCam.pos.x, initCam.pos.y, initCam.pos.z);
  const camCurLook = new THREE.Vector3(initCam.lookAt.x, initCam.lookAt.y, initCam.lookAt.z);
  let camTarget = initCam;

  const ballState = {
    curX: 0,
    curZ: 0,
    fromX: 0,
    fromZ: 0,
    toX: 0,
    toZ: 0,
    peakY: 1.8,
    arcT: 1,
    arcDuration: 0.65,
    lastArcStep: -1,
  };

  function syncTargetsFromSession(sess, snap = false) {
    if (!sess) return;
    currentSession = sess;
    camTarget = computeBroadcastCameraTarget(sess);

    const syncSide = (starters = [], actors = []) => {
      for (let i = 0; i < actors.length; i += 1) {
        const actor = actors[i];
        const p = starters[i];
        if (!p || p.redCard) {
          actor.group.visible = false;
          continue;
        }
        actor.group.visible = true;
        actor.playerId = p.id || '';
        const w = pitchCoordToWorld(p.x, p.y);
        actor.targetX = w.x;
        actor.targetZ = w.z;
        if (snap) {
          actor.currentX = w.x;
          actor.currentZ = w.z;
          actor.group.position.set(w.x, 0, w.z);
        }
      }
    };

    syncSide(sess.home?.starters, homeActors);
    syncSide(sess.away?.starters, awayActors);

    const bw = pitchCoordToWorld(sess.ball?.x ?? 50, sess.ball?.y ?? 50);
    const arc = sess.ball?.arc;
    if (snap) {
      ballState.curX = bw.x;
      ballState.curZ = bw.z;
      ballState.fromX = bw.x;
      ballState.fromZ = bw.z;
      ballState.toX = bw.x;
      ballState.toZ = bw.z;
      ballState.arcT = 1;
      ballState.lastArcStep = arc?.step ?? -1;
    } else if (arc && arc.step !== ballState.lastArcStep) {
      const fromW = pitchCoordToWorld(arc.fromX ?? 50, arc.fromY ?? 50);
      const toW = pitchCoordToWorld(arc.toX ?? sess.ball?.x ?? 50, arc.toY ?? sess.ball?.y ?? 50);
      ballState.fromX = fromW.x;
      ballState.fromZ = fromW.z;
      ballState.toX = toW.x;
      ballState.toZ = toW.z;
      ballState.peakY = clamp(Number(arc.peakZ) || 2.0, 0.7, 5.5);
      ballState.arcDuration = arc.kind === 'goal' || arc.kind === 'shot' || arc.kind === 'penalty' ? 0.55 : 0.72;
      ballState.arcT = 0;
      ballState.lastArcStep = arc.step;
    } else if (Math.hypot(bw.x - ballState.toX, bw.z - ballState.toZ) > 0.8) {
      ballState.fromX = ballState.curX;
      ballState.fromZ = ballState.curZ;
      ballState.toX = bw.x;
      ballState.toZ = bw.z;
      ballState.peakY = 1.6;
      ballState.arcDuration = 0.65;
      ballState.arcT = 0;
    }
  }

  syncTargetsFromSession(session, true);

  function stepFrame(dt) {
    elapsed += dt;
    const smooth = 1 - Math.exp(-dt * 4.5);

    // Interpolate 22 players with running bob & leg swing
    const carrierId = currentSession?.ball?.carrierId || '';
    let foundCarrier = false;

    const updateSide = (actors) => {
      for (let i = 0; i < actors.length; i += 1) {
        const a = actors[i];
        if (!a.group.visible) continue;
        const dx = a.targetX - a.currentX;
        const dz = a.targetZ - a.currentZ;
        const dist = Math.hypot(dx, dz);

        a.currentX = lerp(a.currentX, a.targetX, smooth);
        a.currentZ = lerp(a.currentZ, a.targetZ, smooth);
        a.group.position.set(a.currentX, 0, a.currentZ);

        if (dist > 0.12) {
          a.group.rotation.y = Math.atan2(dx, dz);
        }

        const runIntensity = clamp(dist * 0.32, 0.08, 1.0);
        const stride = Math.sin(elapsed * 9.5 + a.phase) * runIntensity;
        a.bodyRig.position.y = Math.abs(stride) * 0.14;
        a.leftLeg.rotation.x = stride * 0.55;
        a.rightLeg.rotation.x = -stride * 0.55;

        if (carrierId && a.playerId === carrierId) {
          carrierRing.visible = true;
          carrierRing.position.set(a.currentX, 0.05, a.currentZ);
          const pulse = 1 + Math.sin(elapsed * 7) * 0.12;
          carrierRing.scale.set(pulse, pulse, 1);
          foundCarrier = true;
        }
      }
    };

    updateSide(homeActors);
    updateSide(awayActors);
    if (!foundCarrier) carrierRing.visible = false;

    // Parabolic Football Arc
    if (ballState.arcT < 1) {
      ballState.arcT = Math.min(1, ballState.arcT + dt / Math.max(0.2, ballState.arcDuration));
    }
    const t = ballState.arcT;
    ballState.curX = lerp(ballState.fromX, ballState.toX, t);
    ballState.curZ = lerp(ballState.fromZ, ballState.toZ, t);
    const arcHeight = 4 * ballState.peakY * t * (1 - t);
    const ballY = 0.32 + arcHeight;

    ballMesh.position.set(ballState.curX, ballY, ballState.curZ);
    ballMesh.rotation.x += dt * (2.5 + (1 - t) * 9);
    ballMesh.rotation.z += dt * 1.8;

    ballShadow.position.set(ballState.curX, 0.04, ballState.curZ);
    const shadowScale = clamp(1 - arcHeight * 0.12, 0.42, 1.0);
    ballShadow.scale.set(shadowScale, shadowScale, 1);
    ballShadowMat.opacity = clamp(0.48 - arcHeight * 0.06, 0.16, 0.48);

    // Subtle crowd shimmer (brighter pulse on goals!)
    const isGoalHighlight = currentSession?.highlight3D?.active && currentSession.highlight3D.kind === 'goal';
    crowdMat.opacity = isGoalHighlight
      ? 0.78 + Math.sin(elapsed * 14) * 0.22
      : 0.62 + Math.sin(elapsed * 2.2) * 0.10;

    // Smooth Dynamic Broadcast Camera
    const camSmooth = 1 - Math.exp(-dt * 2.8);
    const subtleSweep = currentSession?.highlight3D?.active ? Math.sin(elapsed * 0.9) * 1.8 : 0;
    camCurPos.x = lerp(camCurPos.x, camTarget.pos.x + subtleSweep, camSmooth);
    camCurPos.y = lerp(camCurPos.y, camTarget.pos.y, camSmooth);
    camCurPos.z = lerp(camCurPos.z, camTarget.pos.z, camSmooth);
    camCurLook.x = lerp(camCurLook.x, camTarget.lookAt.x, camSmooth);
    camCurLook.y = lerp(camCurLook.y, camTarget.lookAt.y, camSmooth);
    camCurLook.z = lerp(camCurLook.z, camTarget.lookAt.z, camSmooth);

    if (Math.abs(camera.fov - camTarget.fov) > 0.05) {
      camera.fov = lerp(camera.fov, camTarget.fov, camSmooth);
      camera.updateProjectionMatrix();
    }
    camera.position.copy(camCurPos);
    camera.lookAt(camCurLook);
  }

  function tick() {
    if (disposed) return;
    const now = performance.now();
    const dt = Math.min(0.08, Math.max(0.004, (now - lastTime) / 1000));
    lastTime = now;

    stepFrame(dt);
    renderer.render(scene, camera);

    if (isSoftwareGl) {
      frameId = window.setTimeout(tick, 75);
    } else {
      frameId = window.requestAnimationFrame(tick);
    }
  }

  const onResize = () => {
    if (disposed) return;
    const w = Math.max(320, container.clientWidth || 720);
    const h = Math.max(200, container.clientHeight || 405);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };
  window.addEventListener('resize', onResize);

  const controller = {
    mounted: true,
    fallback: false,
    container,
    update(nextSession) {
      syncTargetsFromSession(nextSession, false);
    },
    resize: onResize,
    getCameraMode() {
      return camTarget.mode;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      disposables.geometries.forEach((g) => g.dispose());
      disposables.materials.forEach((m) => m.dispose());
      disposables.textures.forEach((t) => t.dispose());
      renderer.dispose();
    },
  };

  activeController = controller;
  stepFrame(0.016);
  renderer.render(scene, camera);
  if (isSoftwareGl) {
    frameId = window.setTimeout(tick, 75);
  } else {
    frameId = window.requestAnimationFrame(tick);
  }

  return controller;
}

export function updateLiveMatch3D(session) {
  if (!activeController || !activeController.mounted) {
    return { updated: false };
  }
  activeController.update(session);
  return { updated: true, cameraMode: activeController.getCameraMode() };
}

export function unmountLiveMatch3D() {
  if (!activeController) {
    return { unmounted: false };
  }
  try {
    activeController.dispose();
  } catch {
    // ignore cleanup errors
  }
  activeController = null;
  return { unmounted: true };
}

export function getLiveMatch3DState() {
  return {
    mounted: Boolean(activeController?.mounted),
    cameraMode: activeController?.getCameraMode?.() || null,
  };
}
