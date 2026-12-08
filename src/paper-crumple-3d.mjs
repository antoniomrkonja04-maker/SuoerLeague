import * as THREE from 'three';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const spring = (value = 0) => ({ value, target: value, velocity: 0 });

function advance(s, dt, duration, instant) {
  if (instant || duration <= 0) {
    s.value = s.target;
    s.velocity = 0;
    return false;
  }
  const omega = 8 / Math.max(0.06, duration);
  const offset = s.value - s.target;
  const term = s.velocity + omega * offset;
  const decay = Math.exp(-omega * dt);
  s.value = s.target + (offset + term * dt) * decay;
  s.velocity = (s.velocity - omega * term * dt) * decay;
  if (Math.abs(s.value - s.target) < 0.0002 && Math.abs(s.velocity) < 0.002) {
    s.value = s.target;
    s.velocity = 0;
    return false;
  }
  return true;
}

function randomSource(seed) {
  let value = seed | 0;
  return () => {
    value |= 0;
    value = (value + 0x6d2b79f5) | 0;
    let n = Math.imul(value ^ (value >>> 15), 1 | value);
    n = (n + Math.imul(n ^ (n >>> 7), 61 | n)) ^ n;
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
}

function createPaperPath(rest, triangles, shortSide, density, sharpness, depth, seed, fastMode = false) {
  const count = rest.length / 3;
  const points = Float64Array.from(rest);
  const previous = Float64Array.from(rest);
  const edges = [];
  const hinges = [];
  const adjacency = new Map();
  const random = randomSource(seed);
  const guides = Array.from({ length: density }, () => {
    const angle = random() * Math.PI * 2;
    return { x: Math.cos(angle), y: Math.sin(angle), phase: random() * Math.PI * 2, weight: random() * 0.6 + 0.4 };
  });

  for (let t = 0; t < triangles.length; t += 3) {
    for (let k = 0; k < 3; k += 1) {
      const a = triangles[t + k];
      const b = triangles[t + ((k + 1) % 3)];
      const opposite = triangles[t + ((k + 2) % 3)];
      const key = Math.min(a, b) * count + Math.max(a, b);
      const other = adjacency.get(key);
      if (!other) {
        adjacency.set(key, { a, b, opposite });
        const length = Math.hypot(rest[a * 3] - rest[b * 3], rest[a * 3 + 1] - rest[b * 3 + 1]);
        edges.push(a * 3, b * 3, length);
      } else {
        const c = other.opposite * 3;
        const d = opposite * 3;
        const length = Math.hypot(rest[c] - rest[d], rest[c + 1] - rest[d + 1]);
        const mx = (rest[c] + rest[d]) * 0.5;
        const my = (rest[c + 1] + rest[d + 1]) * 0.5;
        let weakness = 0;
        for (const guide of guides) {
          const distance = Math.abs(Math.sin(((mx * guide.x + my * guide.y) / shortSide) * 4 + guide.phase));
          weakness = Math.max(weakness, Math.exp(-distance * distance * 80) * guide.weight);
        }
        hinges.push(c, d, length, 0.12 + (1 - weakness) * 0.75);
      }
    }
  }

  const spacing = Math.sqrt((shortSide * shortSide) / count);
  const samples = [rest.slice()];
  const frameCount = fastMode ? 24 : 44;
  const stepsPerFrame = fastMode ? 2 : 3;
  const totalSteps = frameCount * stepsPerFrame;
  const passCount = fastMode ? 10 : 15;

  let initialRadius = 0;
  for (let i = 0; i < rest.length; i += 3) {
    initialRadius = Math.max(initialRadius, Math.hypot(rest[i] / 0.94, rest[i + 1] / 1.02));
  }
  initialRadius *= 1.02;

  function constrain(list, stride, stiffness, reverse) {
    for (let n = 0; n < list.length; n += stride) {
      const edge = reverse ? list.length - stride - n : n;
      const a = list[edge];
      const b = list[edge + 1];
      const dx = points[b] - points[a];
      const dy = points[b + 1] - points[a + 1];
      const dz = points[b + 2] - points[a + 2];
      const length = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (length < 0.000001) continue;
      const weight = stride === 4 ? list[edge + 3] : 1;
      const amount = (1 - list[edge + 2] / length) * 0.5 * stiffness * weight;
      points[a] += dx * amount;
      points[b] -= dx * amount;
      points[a + 1] += dy * amount;
      points[b + 1] -= dy * amount;
      points[a + 2] += dz * amount;
      points[b + 2] -= dz * amount;
    }
  }

  for (let step = 1; step <= totalSteps; step += 1) {
    const progress = step / totalSteps;
    const compression = progress * progress * (3 - 2 * progress);
    const radius = initialRadius * (1 - compression) + shortSide * (0.19 - depth * 0.025) * compression;
    for (let i = 0; i < points.length; i += 3) {
      const x = rest[i] / shortSide;
      const y = rest[i + 1] / shortSide;
      let buckle = 0;
      for (const guide of guides) {
        buckle += Math.sin((x * guide.x + y * guide.y) * 5 + guide.phase) * guide.weight;
      }
      for (let axis = 0; axis < 3; axis += 1) {
        const velocity = (points[i + axis] - previous[i + axis]) * 0.55;
        previous[i + axis] = points[i + axis];
        points[i + axis] += clamp(velocity, -spacing * 0.15, spacing * 0.15);
      }
      points[i + 2] += (buckle / density) * shortSide * 0.0014 * Math.sin(progress * Math.PI);
    }
    for (let pass = 0; pass < passCount; pass += 1) {
      constrain(hinges, 4, 0.45 * (1 - sharpness * 0.4), pass % 2 === 0);
      for (let i = 0; i < points.length; i += 3) {
        const x = points[i] / 0.94;
        const y = points[i + 1] / 1.02;
        const z = points[i + 2] / 0.86;
        const distance = Math.hypot(x, y, z);
        if (distance > radius) {
          const push = (1 - radius / distance) * 0.55;
          points[i] -= points[i] * push;
          points[i + 1] -= points[i + 1] * push;
          points[i + 2] -= points[i + 2] * push;
        }
      }
      constrain(edges, 3, 1, pass % 2 !== 0);
    }
    for (let h = 0; h < hinges.length; h += 4) {
      const a = hinges[h];
      const b = hinges[h + 1];
      const length = Math.hypot(points[a] - points[b], points[a + 1] - points[b + 1], points[a + 2] - points[b + 2]);
      if (length < hinges[h + 2] * 0.86) hinges[h + 2] += (length - hinges[h + 2]) * 0.12;
    }
    if (step % stepsPerFrame === 0) samples.push(Float32Array.from(points));
  }

  const folded = Float64Array.from(points);
  for (let step = 1; step <= 32; step += 1) {
    const t = step / 32;
    const unfold = t * t * (3 - 2 * t);
    for (let pass = 0; pass < 6; pass += 1) {
      for (let i = 0; i < points.length; i += 1) {
        const target = folded[i] + (rest[i] - folded[i]) * unfold;
        points[i] += (target - points[i]) * (i % 3 === 2 ? 0.04 : 0.22);
      }
      constrain(hinges, 4, 0.7, pass % 2 === 0);
      constrain(edges, 3, 1, pass % 2 !== 0);
    }
  }
  return { samples, creased: Float32Array.from(points) };
}

/**
 * Renders an authentic European Super League transfer/contract document onto a Canvas
 * with highlighter markers on Spieler, Name, and Preis/Gehalt.
 */
export function renderProposalDocumentToCanvas(doc = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 820;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  // Off-white archival contract paper background
  ctx.fillStyle = '#f6f2e7';
  ctx.fillRect(0, 0, 640, 820);

  // Subtle paper fiber lines & frame
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.14)';
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 24, 592, 772);
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.07)';
  ctx.lineWidth = 1;
  ctx.strokeRect(32, 32, 576, 756);

  // Header band (Super League navy + neon accent bar)
  ctx.fillStyle = '#07142e';
  ctx.fillRect(24, 24, 592, 92);
  ctx.fillStyle = '#e8ff00';
  ctx.fillRect(24, 112, 592, 5);

  ctx.fillStyle = '#e8ff00';
  ctx.font = '700 13px "Satoshi", sans-serif';
  ctx.fillText('EUROPEAN SUPER LEAGUE  ·  OFFICIAL TRANSFER & CONTRACT CHAMBER', 46, 54);
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 26px "Satoshi", sans-serif';
  ctx.fillText(String(doc.docTitle || 'OFFIZIELLES TRANSFER-PROPOSAL').toUpperCase(), 46, 92);

  // Meta strip
  ctx.fillStyle = '#334155';
  ctx.font = '600 12px monospace';
  ctx.fillText(`REF: ${doc.refCode || 'SL-2026-PROPOSAL'}`, 46, 146);
  ctx.fillText(`TYP: ${doc.categoryLabel || 'SPIELERVERHANDLUNG'}`, 356, 146);

  ctx.strokeStyle = 'rgba(15, 23, 42, 0.14)';
  ctx.beginPath();
  ctx.moveTo(46, 162);
  ctx.lineTo(594, 162);
  ctx.stroke();

  // Clubs block
  ctx.fillStyle = '#475569';
  ctx.font = '700 11px sans-serif';
  ctx.fillText('ABSENDER / ANBIETENDER VEREIN', 46, 192);
  ctx.fillText('EMPFÄNGER / VERTRAGSPARTNER', 340, 192);

  ctx.fillStyle = '#0f172a';
  ctx.font = '700 18px sans-serif';
  ctx.fillText(String(doc.fromClub || 'Super League Club').slice(0, 24), 46, 218);
  ctx.fillText(String(doc.toClub || 'Gegnerischer Verein').slice(0, 24), 340, 218);

  // HIGHLIGHTED KEY SECTION: SPIELER, NAME & PREIS
  ctx.fillStyle = '#ece6d6';
  ctx.fillRect(44, 248, 552, 236);
  ctx.strokeStyle = '#0f234d';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(44, 248, 552, 236);

  // Highlight Marker #1 — SPIELER / NAME
  ctx.fillStyle = '#e8ff00';
  ctx.fillRect(62, 274, 514, 54);
  ctx.fillStyle = '#03060d';
  ctx.font = '700 11px sans-serif';
  ctx.fillText('SPIELER / NAME (VERTRAGSGEGENSTAND)', 74, 292);
  ctx.font = '800 24px sans-serif';
  ctx.fillText(`${doc.playerName || 'Spieler'}  (${doc.position || 'ST'} · OVR ${doc.ovrLabel || '85'})`, 74, 319);

  // Highlight Marker #2 — PREIS / ABLÖSE ODER GEHALT
  ctx.fillStyle = '#dbeafe';
  ctx.fillRect(62, 344, 514, 58);
  ctx.fillStyle = '#1e3a8a';
  ctx.font = '700 11px sans-serif';
  ctx.fillText(String(doc.priceHeading || 'VEREINBARTER PREIS / ABLÖSESUMME').toUpperCase(), 74, 364);
  ctx.fillStyle = '#03060d';
  ctx.font = '800 28px sans-serif';
  ctx.fillText(String(doc.priceLabel || '45,0 Mio. €'), 74, 394);

  // Extra highlighted terms row
  ctx.fillStyle = '#0f172a';
  ctx.font = '600 14px sans-serif';
  ctx.fillText(`Laufzeit / Status: ${doc.termLabel || '4 Jahre · Offizielles Angebot'}`, 64, 434);
  ctx.fillText(`Konditionen: ${doc.bonusLabel || 'Sofortige Zahlung · Medizincheck vorbehalten'}`, 64, 462);

  // Legal clauses
  ctx.fillStyle = '#334155';
  ctx.font = '700 12px sans-serif';
  ctx.fillText('VERTRAGSKLAUSELN & BINDUNG', 46, 522);
  ctx.font = '400 13px sans-serif';
  const clauses = [
    '§ 1. Dieses Dokument stellt ein verbindliches Angebot im Rahmen der',
    '     European Super League Transfer- und Lizenzordnung dar.',
    '§ 2. Bei Annahme erfolgt der unmittelbare Übergang der Spielerrechte',
    '     inkl. automatischer Budget- und Gehaltsbuchung.',
    '§ 3. Ein Gegenangebot hebt die ursprüngliche Summe auf; Ablehnung',
    '     beendet diese Verhandlungsrunde mit sofortiger Wirkung.',
  ];
  clauses.forEach((line, idx) => {
    ctx.fillText(line, 46, 548 + idx * 22);
  });

  // Stamp seal
  ctx.save();
  ctx.translate(496, 650);
  ctx.rotate(-0.18);
  ctx.strokeStyle = doc.stampColor || '#1d4ed8';
  ctx.lineWidth = 3;
  ctx.strokeRect(-72, -26, 144, 52);
  ctx.fillStyle = doc.stampColor || '#1d4ed8';
  ctx.font = '800 15px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(String(doc.stampText || 'SUPER LEAGUE').toUpperCase(), 0, -2);
  ctx.font = '700 10px sans-serif';
  ctx.fillText('OFFICIAL PROPOSAL', 0, 14);
  ctx.restore();
  ctx.textAlign = 'left';

  // Signature lines
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(46, 742);
  ctx.lineTo(256, 742);
  ctx.moveTo(356, 742);
  ctx.lineTo(576, 742);
  ctx.stroke();

  ctx.fillStyle = '#475569';
  ctx.font = '600 11px sans-serif';
  ctx.fillText('SPORTLICHE LEITUNG / MANAGER', 46, 760);
  ctx.fillText('SUPER LEAGUE REGISTRIERUNG', 356, 760);

  return canvas;
}

const cachedPaths = new Map();
const activeCrumplers = new WeakMap();

export function unmountPaperCrumple(container) {
  const inst = activeCrumplers.get(container);
  if (inst) {
    inst.dispose();
    activeCrumplers.delete(container);
  }
}

export function getPaperCrumpleInstance(container) {
  return activeCrumplers.get(container) || null;
}

export function mountPaperCrumple3D(container, doc = {}, options = {}) {
  if (!container || typeof window === 'undefined') return null;
  unmountPaperCrumple(container);

  const canvas = container.querySelector('canvas.paper-crumple-canvas');
  if (!canvas) return null;

  const docCanvas = renderProposalDocumentToCanvas(doc);
  let renderer = null;
  let isSoftwareGl = false;

  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true, powerPreference: 'low-power' });
    const gl = renderer.getContext();
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const rName = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
      isSoftwareGl = /SwiftShader|llvmpipe|Software|Mesa OffScreen|Basic Render/i.test(rName);
    }
  } catch {
    renderer = null;
  }

  // Graceful 2D fallback if WebGL fails
  if (!renderer) {
    const ctx2d = canvas.getContext('2d');
    const draw2d = (fold) => {
      canvas.width = 360;
      canvas.height = 420;
      if (!ctx2d) return;
      ctx2d.clearRect(0, 0, canvas.width, canvas.height);
      ctx2d.save();
      ctx2d.translate(180, 210);
      const sc = 1 - fold * 0.56;
      ctx2d.scale(sc, sc);
      ctx2d.rotate(fold * 0.35);
      ctx2d.drawImage(docCanvas, -135, -172, 270, 344);
      ctx2d.restore();
    };
    draw2d(0);
    const fallbackApi = {
      triggerCrumpleReject(onDone) {
        let f = 0;
        const step = () => {
          f = Math.min(1, f + 0.08);
          draw2d(f);
          if (f < 1) requestAnimationFrame(step);
          else onDone?.();
        };
        requestAnimationFrame(step);
      },
      reset() {
        draw2d(0);
      },
      dispose() {},
    };
    activeCrumplers.set(container, fallbackApi);
    return fallbackApi;
  }

  const paperWidth = options.width || 290;
  const paperHeight = options.height || 372;
  const aspect = paperHeight / paperWidth;
  const shortSide = Math.min(1, aspect);
  const detail = isSoftwareGl ? 36 : (options.detail || 52);
  const resolution = Math.round(clamp(detail / 4, 8, 18));
  const columns = Math.max(8, Math.round(resolution / Math.max(1, aspect)));
  const rows = Math.max(8, Math.round(resolution * Math.min(1, aspect)));
  const seed = Number(options.seed) || 7;
  const sharpness = 0.65;
  const foldTotal = 6;
  const depth = 0.78;
  const rng = randomSource(seed);

  const count = (columns + 1) * (rows + 1);
  const original = new Float32Array(count * 3);
  const positions = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  const indices = [];

  for (let row = 0; row <= rows; row += 1) {
    for (let col = 0; col <= columns; col += 1) {
      const index = row * (columns + 1) + col;
      const u = (col + (col > 0 && col < columns ? (rng() - 0.5) * 0.45 : 0)) / columns;
      const v = (row + (row > 0 && row < rows ? (rng() - 0.5) * 0.45 : 0)) / rows;
      original[index * 3] = u - 0.5;
      original[index * 3 + 1] = (v - 0.5) * aspect;
      uvs[index * 2] = u;
      uvs[index * 2 + 1] = v;
      if (col < columns && row < rows) {
        const a = index;
        const b = index + 1;
        const c = index + columns + 1;
        const d = c + 1;
        if (rng() > 0.5) indices.push(a, b, d, a, d, c);
        else indices.push(a, b, c, b, d, c);
      }
    }
  }

  const cacheKey = `${columns}x${rows}:${seed}:${isSoftwareGl ? 'sw' : 'hw'}`;
  if (!cachedPaths.has(cacheKey)) {
    cachedPaths.set(
      cacheKey,
      createPaperPath(original, indices, shortSide, foldTotal, sharpness, depth, seed, isSoftwareGl),
    );
  }
  const paperPath = cachedPaths.get(cacheKey);

  const renderPositions = new Float32Array(indices.length * 3);
  const renderNormals = new Float32Array(indices.length * 3);
  const renderUvs = new Float32Array(indices.length * 2);
  const faceNormals = new Float32Array(indices.length);
  const incidentFaces = Array.from({ length: count }, () => []);

  for (let i = 0; i < indices.length; i += 1) {
    renderUvs[i * 2] = uvs[indices[i] * 2];
    renderUvs[i * 2 + 1] = uvs[indices[i] * 2 + 1];
    incidentFaces[indices[i]].push(Math.floor(i / 3) * 3);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(renderPositions, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('normal', new THREE.BufferAttribute(renderNormals, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('uv', new THREE.BufferAttribute(renderUvs, 2));

  const docTexture = new THREE.CanvasTexture(docCanvas);
  docTexture.colorSpace = THREE.SRGBColorSpace;
  docTexture.needsUpdate = true;

  const grainData = new Uint8Array(64 * 64 * 4);
  for (let i = 0; i < grainData.length; i += 4) {
    const val = 110 + Math.floor(rng() * 145);
    grainData[i] = grainData[i + 1] = grainData[i + 2] = val;
    grainData[i + 3] = 255;
  }
  const grain = new THREE.DataTexture(grainData, 64, 64);
  grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
  grain.repeat.set(4, 4 * aspect);
  grain.needsUpdate = true;

  const frontMaterial = new THREE.MeshStandardMaterial({
    map: docTexture,
    roughness: 0.88,
    metalness: 0.02,
    bumpMap: grain,
    bumpScale: 0.03,
    side: THREE.FrontSide,
  });
  const backMaterial = new THREE.MeshStandardMaterial({
    color: '#ebe4d3',
    roughness: 0.92,
    metalness: 0,
    bumpMap: grain,
    bumpScale: 0.03,
    side: THREE.BackSide,
  });

  const sheet = new THREE.Group();
  const front = new THREE.Mesh(geometry, frontMaterial);
  const back = new THREE.Mesh(geometry, backMaterial);
  const useShadows = !isSoftwareGl;
  front.castShadow = useShadows;
  front.receiveShadow = useShadows;
  back.receiveShadow = useShadows;
  sheet.add(front, back);

  const scene = new THREE.Scene();
  scene.add(sheet);

  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 10000);
  const ambient = new THREE.HemisphereLight(0xffffff, 0x94a3b8, 1.55);
  scene.add(ambient);

  const light = new THREE.DirectionalLight(0xfffaf0, 1.6);
  light.castShadow = useShadows;
  if (useShadows) {
    light.shadow.mapSize.set(512, 512);
    light.shadow.bias = -0.0002;
  }
  scene.add(light, light.target);

  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = useShadows;

  const amount = spring(0);
  const memory = spring(0);
  const spinZ = spring(0);
  const dropY = spring(0);

  let previousAmount = -1;
  let previousMemory = -1;
  let raf = 0;
  let lastTime = 0;
  let disposed = false;
  let held = false;
  let rejectCallback = null;
  let rejectTriggered = false;

  function deform() {
    if (amount.value === previousAmount && memory.value === previousMemory) return;
    previousAmount = amount.value;
    previousMemory = memory.value;
    const fold = clamp(amount.value, 0, 1);
    const framePos = fold * (paperPath.samples.length - 1);
    const lower = Math.floor(framePos);
    const upper = Math.min(lower + 1, paperPath.samples.length - 1);
    const mix = framePos - lower;
    const from = paperPath.samples[lower];
    const to = paperPath.samples[upper];

    for (let i = 0; i < positions.length; i += 1) {
      positions[i] = from[i] + (to[i] - from[i]) * mix;
      positions[i] += (paperPath.creased[i] - original[i]) * memory.value * (1 - fold);
    }

    for (let face = 0; face < indices.length; face += 3) {
      const ia = indices[face] * 3;
      const ib = indices[face + 1] * 3;
      const ic = indices[face + 2] * 3;
      const bx = positions[ib] - positions[ia];
      const by = positions[ib + 1] - positions[ia + 1];
      const bz = positions[ib + 2] - positions[ia + 2];
      const cx = positions[ic] - positions[ia];
      const cy = positions[ic + 1] - positions[ia + 1];
      const cz = positions[ic + 2] - positions[ia + 2];
      const nx = by * cz - bz * cy;
      const ny = bz * cx - bx * cz;
      const nz = bx * cy - by * cx;
      const len = Math.hypot(nx, ny, nz) || 1;
      faceNormals[face] = nx / len;
      faceNormals[face + 1] = ny / len;
      faceNormals[face + 2] = nz / len;
    }

    for (let i = 0; i < indices.length; i += 1) {
      const src = indices[i] * 3;
      const face = Math.floor(i / 3) * 3;
      let nx = 0;
      let ny = 0;
      let nz = 0;
      for (const nb of incidentFaces[indices[i]]) {
        const dot =
          faceNormals[face] * faceNormals[nb] +
          faceNormals[face + 1] * faceNormals[nb + 1] +
          faceNormals[face + 2] * faceNormals[nb + 2];
        const w = THREE.MathUtils.smoothstep(dot, 0.82, 0.98);
        nx += faceNormals[nb] * w;
        ny += faceNormals[nb + 1] * w;
        nz += faceNormals[nb + 2] * w;
      }
      const len = Math.hypot(nx, ny, nz) || 1;
      renderPositions[i * 3] = positions[src];
      renderPositions[i * 3 + 1] = positions[src + 1];
      renderPositions[i * 3 + 2] = positions[src + 2];
      renderNormals[i * 3] = nx / len;
      renderNormals[i * 3 + 1] = ny / len;
      renderNormals[i * 3 + 2] = nz / len;
    }

    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.normal.needsUpdate = true;
  }

  function resize() {
    const rect = container.getBoundingClientRect();
    const vw = Math.max(220, rect.width || 360);
    const vh = Math.max(280, rect.height || 420);
    const sc = paperWidth * Math.min(1, (vw - 36) / paperWidth, (vh - 36) / paperHeight);
    sheet.scale.setScalar(sc);
    camera.aspect = vw / vh;
    camera.position.z = vh / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(vw, vh, false);
    const reach = Math.max(vw, vh);
    light.position.set(-reach * 0.5, reach * 0.7, reach * 3.2);
    deform();
    renderer.render(scene, camera);
  }

  function renderFrame(time) {
    raf = 0;
    if (disposed) return;
    const dt = lastTime ? Math.min(0.04, (time - lastTime) / 1000) : 1 / 60;
    lastTime = time;
    let moving = false;
    moving = advance(amount, dt, held || rejectTriggered ? 0.52 : 0.38, false) || moving;
    moving = advance(memory, dt, 0.4, false) || moving;
    moving = advance(spinZ, dt, 0.58, false) || moving;
    moving = advance(dropY, dt, 0.65, false) || moving;

    deform();
    sheet.rotation.set(amount.value * 0.28, amount.value * 0.34, spinZ.value);
    sheet.position.set(0, dropY.value, 0);
    renderer.render(scene, camera);

    if (rejectTriggered && amount.value > 0.84 && rejectCallback) {
      const cb = rejectCallback;
      rejectCallback = null;
      container.dataset.crumpleState = 'crumpled';
      setTimeout(() => {
        if (!disposed) cb();
      }, 240);
    }

    if (moving) wake();
  }

  function wake() {
    if (!raf && !disposed) {
      lastTime = 0;
      raf = requestAnimationFrame(renderFrame);
    }
  }

  const onPointerDown = () => {
    if (rejectTriggered) return;
    held = true;
    amount.target = 0.88;
    container.dataset.crumpleState = 'holding';
    wake();
  };

  const onPointerUp = () => {
    if (!held || rejectTriggered) return;
    held = false;
    amount.target = 0;
    memory.target = 0.24;
    container.dataset.crumpleState = 'creased';
    wake();
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointerup', onPointerUp, { passive: true });
  window.addEventListener('pointercancel', onPointerUp, { passive: true });

  let resizeObserver = null;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);
  }

  deform();
  resize();
  container.dataset.crumpleState = 'flat';

  const api = {
    triggerCrumpleReject(onDone) {
      rejectTriggered = true;
      rejectCallback = typeof onDone === 'function' ? onDone : null;
      amount.target = 0.96;
      spinZ.target = 0.42;
      dropY.target = -18;
      container.dataset.crumpleState = 'crumpling';
      wake();
    },
    reset() {
      rejectTriggered = false;
      rejectCallback = null;
      amount.target = 0;
      memory.target = 0;
      spinZ.target = 0;
      dropY.target = 0;
      container.dataset.crumpleState = 'flat';
      wake();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      resizeObserver?.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      geometry.dispose();
      frontMaterial.dispose();
      backMaterial.dispose();
      docTexture.dispose();
      grain.dispose();
      renderer.dispose();
    },
  };

  activeCrumplers.set(container, api);
  return api;
}
