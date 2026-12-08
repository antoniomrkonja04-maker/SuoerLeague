import * as THREE from 'three';

function isBrowserCanvasAvailable() {
  return typeof window !== 'undefined' && typeof document !== 'undefined';
}

function normalizeVec(x, y, z) {
  const len = Math.hypot(x, y, z) || 1.0;
  return [x / len, y / len, z / len];
}

function capsuleMask(t, p, t1, p1, t2, p2, r) {
  const dt = t2 - t1;
  const dp = p2 - p1;
  const lenSq = dt * dt + dp * dp + 1e-6;
  const u = Math.max(0.0, Math.min(1.0, ((t - t1) * dt + (p - p1) * dp) / lenSq));
  const ct = t1 + u * dt;
  const cp = p1 + u * dp;
  const d = Math.hypot(t - ct, p - cp);
  return d < r ? Math.cos((d / r) * Math.PI * 0.5) : 0.0;
}

const CONTINENT_POLYGONS = [
  // North & Central America
  [
    [-168, 66], [-162, 71], [-140, 70], [-125, 72], [-105, 74], [-85, 73],
    [-78, 63], [-64, 60], [-55, 52], [-65, 44], [-75, 36], [-81, 25],
    [-84, 30], [-90, 29], [-97, 26], [-96, 19], [-88, 18], [-84, 10],
    [-78, 8], [-81, 9], [-87, 13], [-93, 15], [-105, 20], [-112, 31],
    [-115, 28], [-118, 34], [-124, 42], [-125, 49], [-136, 58], [-152, 60],
    [-162, 55], [-166, 61],
  ],
  // Arctic islands & Greenland & Caribbean
  [[-85, 73], [-68, 72], [-63, 66], [-74, 65], [-82, 69]],
  [[-116, 73], [-102, 74], [-100, 69], [-115, 69]],
  [[-58, 76], [-45, 83], [-20, 82], [-18, 76], [-24, 69], [-43, 60], [-51, 63], [-54, 70]],
  [[-85, 22], [-75, 20], [-76, 19], [-84, 21]],
  // South America
  [
    [-78, 9], [-71, 12], [-61, 10], [-50, 1], [-35, -6], [-38, -14],
    [-41, -22], [-48, -28], [-53, -34], [-62, -40], [-66, -48], [-68, -55],
    [-74, -53], [-75, -44], [-71, -30], [-71, -18], [-81, -5], [-79, 2],
  ],
  // Europe (Scandinavia, Iberia, Italy, Greece)
  [
    [-9, 37], [-9, 43], [-2, 43], [-4, 48], [2, 51], [8, 54], [9, 57],
    [11, 58], [5, 60], [6, 63], [15, 68], [26, 71], [30, 70], [28, 65],
    [21, 64], [19, 60], [16, 56], [13, 55], [15, 54], [21, 55], [24, 59],
    [30, 60], [42, 67], [58, 69], [60, 55], [50, 46], [40, 44], [36, 46],
    [30, 46], [28, 41], [24, 37], [20, 39], [16, 45], [14, 45], [17, 40],
    [15, 38], [13, 41], [9, 44], [5, 43], [3, 42], [-2, 36], [-6, 36],
  ],
  // Britain, Ireland, Iceland
  [[-6, 50], [1, 51], [0, 54], [-3, 58], [-6, 57], [-5, 53]],
  [[-10, 52], [-6, 52], [-6, 55], [-10, 54]],
  [[-24, 64], [-14, 64], [-15, 66], [-23, 66]],
  // Africa & Madagascar
  [
    [-17, 15], [-16, 21], [-13, 27], [-6, 35], [10, 37], [11, 33],
    [20, 32], [32, 31], [35, 28], [43, 12], [51, 12], [49, 4],
    [41, -3], [40, -11], [35, -18], [35, -25], [28, -33], [19, -34],
    [17, -29], [14, -22], [12, -16], [12, -6], [9, 4], [2, 6],
    [-8, 5], [-13, 9],
  ],
  [[44, -25], [47, -25], [50, -13], [48, -13], [44, -19]],
  // Asia
  [
    [27, 41], [36, 42], [41, 41], [49, 40], [52, 46], [60, 55],
    [59, 69], [72, 72], [85, 74], [105, 77], [125, 73], [148, 71],
    [170, 68], [178, 65], [163, 59], [160, 52], [156, 51], [157, 56],
    [142, 54], [136, 45], [130, 42], [129, 35], [126, 36], [125, 40],
    [121, 39], [118, 38], [122, 35], [121, 30], [117, 23], [109, 20],
    [106, 17], [109, 12], [104, 10], [101, 13], [100, 14], [103, 2],
    [101, 3], [98, 16], [94, 16], [91, 22], [87, 21], [80, 13],
    [77, 8], [73, 18], [69, 22], [67, 25], [61, 25], [56, 27],
    [50, 29], [48, 30], [51, 25], [56, 26], [59, 22], [54, 17],
    [44, 13], [41, 19], [35, 28], [35, 33], [36, 36], [27, 37],
  ],
  // Japan, Sri Lanka, Sumatra, Java, Borneo, Philippines, New Guinea
  [[130, 32], [135, 34], [140, 36], [141, 41], [144, 44], [141, 45], [139, 39], [133, 35]],
  [[80, 6], [82, 7], [81, 9], [79, 8]],
  [[95, 5], [98, 3], [105, -5], [103, -6], [96, 2]],
  [[106, -6], [114, -7], [114, -8], [106, -7]],
  [[109, 1], [113, 4], [118, 6], [118, 1], [115, -3], [110, -2]],
  [[120, 18], [122, 18], [126, 7], [124, 6], [121, 13]],
  [[132, -1], [141, -3], [148, -9], [146, -10], [137, -5]],
  // Australia, Tasmania, New Zealand
  [
    [114, -22], [122, -18], [130, -12], [136, -12], [137, -15], [141, -16],
    [142, -11], [146, -16], [151, -23], [153, -28], [150, -37], [144, -38],
    [138, -35], [131, -32], [123, -34], [115, -34], [113, -26],
  ],
  [[145, -41], [148, -41], [147, -43], [145, -43]],
  [[172, -35], [175, -37], [178, -38], [175, -41], [171, -43], [167, -46], [169, -46], [174, -41]],
];

function createWorldMapSampler() {
  if (!isBrowserCanvasAvailable()) {
    return () => 0.0;
  }
  try {
    const mapW = 512;
    const mapH = 256;
    const worldMapCanvas = document.createElement('canvas');
    worldMapCanvas.width = mapW;
    worldMapCanvas.height = mapH;
    const mCtx = worldMapCanvas.getContext('2d');
    if (!mCtx) return () => 0.0;

    mCtx.fillStyle = '#000000';
    mCtx.fillRect(0, 0, mapW, mapH);
    mCtx.fillStyle = '#ffffff';
    mCtx.lineJoin = 'round';
    mCtx.lineCap = 'round';

    for (const pts of CONTINENT_POLYGONS) {
      mCtx.beginPath();
      for (let idx = 0; idx < pts.length; idx += 1) {
        const pt = pts[idx];
        const x = ((pt[0] + 180) / 360) * mapW;
        const y = ((90 - pt[1]) / 180) * mapH;
        if (idx === 0) mCtx.moveTo(x, y);
        else mCtx.lineTo(x, y);
      }
      mCtx.closePath();
      mCtx.fill();
    }

    const blurCanvas = document.createElement('canvas');
    blurCanvas.width = mapW;
    blurCanvas.height = mapH;
    const bCtx = blurCanvas.getContext('2d');
    if (!bCtx) return () => 0.0;
    bCtx.filter = 'blur(1.3px)';
    bCtx.drawImage(worldMapCanvas, 0, 0);
    const worldPixels = bCtx.getImageData(0, 0, mapW, mapH).data;

    return (theta, phi) => {
      let u = (phi / (Math.PI * 2.0)) % 1.0;
      if (u < 0.0) u += 1.0;
      const v = Math.max(0.0, Math.min(1.0, 0.5 - theta / Math.PI));

      const fx = u * (mapW - 1);
      const fy = v * (mapH - 1);
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const x1 = (x0 + 1) % mapW;
      const y1 = Math.min(mapH - 1, y0 + 1);
      const tx = fx - x0;
      const ty = fy - y0;

      const c00 = worldPixels[(y0 * mapW + x0) * 4] / 255.0;
      const c10 = worldPixels[(y0 * mapW + x1) * 4] / 255.0;
      const c01 = worldPixels[(y1 * mapW + x0) * 4] / 255.0;
      const c11 = worldPixels[(y1 * mapW + x1) * 4] / 255.0;

      return (c00 * (1 - tx) + c10 * tx) * (1 - ty) + (c01 * (1 - tx) + c11 * tx) * ty;
    };
  } catch {
    return () => 0.0;
  }
}

function getPlayerReliefHeight(theta, phi) {
  let h = 0.0;
  for (let side = 0; side < 2; side += 1) {
    let p = phi - side * Math.PI;
    while (p > Math.PI) p -= Math.PI * 2.0;
    while (p < -Math.PI) p += Math.PI * 2.0;

    // 1. Striker dynamic volley pose
    const stT = 0.14;
    const stP = -0.34;
    const dHead1 = Math.hypot(theta - (stT + 0.23), p - (stP - 0.03));
    if (dHead1 < 0.055) h = Math.max(h, Math.cos((dHead1 / 0.055) * Math.PI * 0.5) * 0.046);
    h = Math.max(h, capsuleMask(theta, p, stT + 0.17, stP - 0.02, stT + 0.01, stP + 0.02, 0.068) * 0.048);
    h = Math.max(h, capsuleMask(theta, p, stT + 0.01, stP + 0.01, stT - 0.21, stP - 0.03, 0.036) * 0.042);
    h = Math.max(h, capsuleMask(theta, p, stT + 0.01, stP + 0.03, stT + 0.08, stP + 0.22, 0.035) * 0.044);
    h = Math.max(h, capsuleMask(theta, p, stT + 0.15, stP - 0.02, stT + 0.20, stP - 0.18, 0.026) * 0.036);
    h = Math.max(h, capsuleMask(theta, p, stT + 0.15, stP, stT + 0.07, stP + 0.14, 0.026) * 0.036);

    // 2. Flying goalkeeper save pose
    const gkT = 0.28;
    const gkP = 0.36;
    const dHead2 = Math.hypot(theta - (gkT + 0.08), p - (gkP - 0.14));
    if (dHead2 < 0.05) h = Math.max(h, Math.cos((dHead2 / 0.05) * Math.PI * 0.5) * 0.044);
    h = Math.max(h, capsuleMask(theta, p, gkT + 0.05, gkP - 0.10, gkT - 0.08, gkP + 0.12, 0.062) * 0.046);
    h = Math.max(h, capsuleMask(theta, p, gkT + 0.06, gkP - 0.09, gkT + 0.15, gkP - 0.25, 0.026) * 0.040);
    h = Math.max(h, capsuleMask(theta, p, gkT - 0.08, gkP + 0.12, gkT - 0.18, gkP + 0.30, 0.032) * 0.039);

    // 3. Floating sculpted football between striker and keeper
    const dBall = Math.hypot(theta - 0.32, p - 0.02);
    if (dBall < 0.065) {
      const panel = Math.sin(theta * 140.0) * Math.cos(p * 140.0) * 0.004;
      h = Math.max(h, Math.cos((dBall / 0.065) * Math.PI * 0.5) * 0.052 + panel);
    }

    // 4. Dribbling midfielder
    const drT = -0.24;
    const drP = 0.22;
    const dHead3 = Math.hypot(theta - (drT + 0.20), p - drP);
    if (dHead3 < 0.048) h = Math.max(h, Math.cos((dHead3 / 0.048) * Math.PI * 0.5) * 0.042);
    h = Math.max(h, capsuleMask(theta, p, drT + 0.15, drP, drT + 0.01, drP - 0.02, 0.058) * 0.044);
    h = Math.max(h, capsuleMask(theta, p, drT + 0.01, drP - 0.02, drT - 0.18, drP - 0.11, 0.032) * 0.038);
    h = Math.max(h, capsuleMask(theta, p, drT + 0.01, drP, drT - 0.15, drP + 0.12, 0.032) * 0.038);
  }
  return h;
}

function getPedestalRadius(t, angle) {
  let baseR;
  if (t < 0.08) {
    baseR = 1.48 - (t / 0.08) * 0.06;
  } else if (t < 0.16) {
    const k = (t - 0.08) / 0.08;
    baseR = 1.42 - Math.sin(k * Math.PI * 0.5) * 0.16;
  } else if (t < 0.55) {
    const k = (t - 0.16) / 0.39;
    baseR = 1.26 - Math.pow(k, 0.85) * 0.54;
  } else if (t < 0.72) {
    const k = (t - 0.55) / 0.17;
    baseR = 0.72 + Math.sin(k * Math.PI) * 0.14;
  } else {
    const k = (t - 0.72) / 0.28;
    baseR = 0.72 - k * 0.12;
  }

  let flute = 0.0;
  if (t > 0.16 && t < 0.54) {
    const twist = t * 5.2;
    flute = Math.sin((angle + twist) * 40.0) * 0.014;
  } else if (t >= 0.55 && t <= 0.72) {
    flute = Math.sin(angle * 48.0) * 0.008;
  } else if (t > 0.725 && t < 0.965) {
    flute = Math.sin(angle * 32.0 + t * 55.0) * Math.cos(angle * 16.0 - t * 40.0) * 0.0025;
  }

  const isBlackNeck = t > 0.722 && t < 0.968;
  return { r: baseR + flute, mat: isBlackNeck ? 4.0 : 0.0 };
}

function createMeshPartBuilder() {
  const positions = [];
  const normals = [];
  const matTypes = [];
  const indices = [];
  return {
    pushVertex(x, y, z, nx, ny, nz, mat) {
      const idx = positions.length / 3;
      positions.push(x, y, z);
      normals.push(nx, ny, nz);
      matTypes.push(mat);
      return idx;
    },
    pushTriangle(a, b, c) {
      indices.push(a, b, c);
    },
    vertexCount() {
      return positions.length / 3;
    },
    build() {
      return {
        positions: new Float32Array(positions),
        normals: new Float32Array(normals),
        matTypes: new Float32Array(matTypes),
        indices: new Uint32Array(indices),
      };
    },
  };
}

let cachedMeshData = null;

function buildCachedBallonDorMeshData() {
  const highDetail = isBrowserCanvasAvailable();
  if (cachedMeshData && cachedMeshData.highDetail === highDetail) {
    return cachedMeshData;
  }

  const sampleWorldMap = createWorldMapSampler();
  const spherePart = createMeshPartBuilder();
  const pedestalPart = createMeshPartBuilder();
  const sphereDiamondsPart = createMeshPartBuilder();
  const pedestalDiamondsPart = createMeshPartBuilder();

  // 1. High-Poly 24K Gold Sphere with World Map Continents, Spiral Flutes & Renaissance Player Reliefs
  const ballR = 1.62;
  const ballCenterY = 1.12;
  const ballRings = highDetail ? 152 : 36;
  const ballSectors = highDetail ? 208 : 48;

  const evalBallSurface = (u, v) => {
    const theta = (u - 0.5) * Math.PI;
    const phi = v * Math.PI * 2.0;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);

    const continentMask = sampleWorldMap(theta, phi);
    const continentRelief = continentMask * 0.026;
    const topoTexture = continentMask * (Math.sin(phi * 90.0 + theta * 70.0) * 0.0022);

    const twist = theta * 1.65;
    const flutePhase = (phi + twist) * 36.0;
    const poleFade = Math.pow(Math.max(0.0, cosT), 0.45);
    const flute = Math.sin(flutePhase) * 0.013 * poleFade * (1.0 - continentMask * 0.55);
    const microEngrave = Math.sin(phi * 72.0 + theta * 48.0) * Math.cos(phi * 36.0 - theta * 64.0) * 0.0020 * poleFade;

    const playerRelief = getPlayerReliefHeight(theta, phi);
    const totalRelief = Math.max(continentRelief + topoTexture, playerRelief);
    const r = ballR + flute + microEngrave + totalRelief;

    const x = r * cosT * Math.cos(phi);
    const y = ballCenterY + r * sinT;
    const z = r * cosT * Math.sin(phi);

    const isAntiqueGold = (continentMask > 0.32) || (playerRelief > 0.008);
    return { x, y, z, isRelief: isAntiqueGold };
  };

  for (let i = 0; i <= ballRings; i += 1) {
    const u = i / ballRings;
    for (let j = 0; j <= ballSectors; j += 1) {
      const v = j / ballSectors;
      const p0 = evalBallSurface(u, v);

      const eps = 0.0015;
      const pU = evalBallSurface(Math.min(1.0, u + eps), v);
      const pV = evalBallSurface(u, (v + eps) % 1.0);

      const dU = [pU.x - p0.x, pU.y - p0.y, pU.z - p0.z];
      const dV = [pV.x - p0.x, pV.y - p0.y, pV.z - p0.z];

      const nx = dV[1] * dU[2] - dV[2] * dU[1];
      const ny = dV[2] * dU[0] - dV[0] * dU[2];
      const nz = dV[0] * dU[1] - dV[1] * dU[0];
      const [nnx, nny, nnz] = normalizeVec(nx, ny, nz);

      spherePart.pushVertex(p0.x, p0.y, p0.z, nnx, nny, nnz, p0.isRelief ? 1.0 : 0.0);
    }
  }

  for (let i = 0; i < ballRings; i += 1) {
    for (let j = 0; j < ballSectors; j += 1) {
      const row1 = i * (ballSectors + 1);
      const row2 = (i + 1) * (ballSectors + 1);
      spherePart.pushTriangle(row1 + j, row2 + j, row2 + j + 1);
      spherePart.pushTriangle(row1 + j, row2 + j + 1, row1 + j + 1);
    }
  }

  // 2. Multi-stage Renaissance Pedestal (Fluted 24K Gold + Polished Black Onyx Neck)
  const yMin = -2.45;
  const yMax = -0.45;
  const pedRings = highDetail ? 96 : 28;
  const pedSectors = highDetail ? 144 : 40;

  for (let i = 0; i <= pedRings; i += 1) {
    const t = i / pedRings;
    const y = yMin + t * (yMax - yMin);
    for (let j = 0; j <= pedSectors; j += 1) {
      const a = (j / pedSectors) * Math.PI * 2.0;
      const pedInfo = getPedestalRadius(t, a);
      const r0 = pedInfo.r;
      const x = Math.cos(a) * r0;
      const z = Math.sin(a) * r0;

      const epsT = 0.002;
      const epsA = 0.002;
      const rT = getPedestalRadius(Math.min(1, t + epsT), a).r;
      const rA = getPedestalRadius(t, a + epsA).r;

      const dT = [Math.cos(a) * (rT - r0), epsT * (yMax - yMin), Math.sin(a) * (rT - r0)];
      const dA = [Math.cos(a + epsA) * rA - x, 0.0, Math.sin(a + epsA) * rA - z];

      const nx = dT[1] * dA[2] - dT[2] * dA[1];
      const ny = dT[2] * dA[0] - dT[0] * dA[2];
      const nz = dT[0] * dA[1] - dT[1] * dA[0];
      const [nnx, nny, nnz] = normalizeVec(nx, ny, nz);

      pedestalPart.pushVertex(x, y, z, nnx, nny, nnz, pedInfo.mat);
    }
  }

  for (let i = 0; i < pedRings; i += 1) {
    for (let j = 0; j < pedSectors; j += 1) {
      const row1 = i * (pedSectors + 1);
      const row2 = (i + 1) * (pedSectors + 1);
      pedestalPart.pushTriangle(row1 + j, row2 + j + 1, row1 + j + 1);
      pedestalPart.pushTriangle(row1 + j, row2 + j, row2 + j + 1);
    }
  }

  const capCenter = pedestalPart.pushVertex(0, yMin, 0, 0, -1, 0, 0.0);
  const capRingStart = pedestalPart.vertexCount();
  const capSegs = highDetail ? 48 : 24;
  for (let s = 0; s <= capSegs; s += 1) {
    const a = (s / capSegs) * Math.PI * 2.0;
    pedestalPart.pushVertex(Math.cos(a) * 1.48, yMin, Math.sin(a) * 1.48, 0, -1, 0, 0.0);
  }
  for (let s = 0; s < capSegs; s += 1) {
    pedestalPart.pushTriangle(capCenter, capRingStart + s, capRingStart + s + 1);
  }

  // 3. Faceted Brilliant Diamonds (Diamond Pave Bands)
  const addFacetedDiamond = (targetPart, cx, cy, cz, nx, ny, nz, size) => {
    const [ux, uy, uz] = normalizeVec(nx, ny, nz);
    const up = Math.abs(uy) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const tx = uy * up[2] - uz * up[1];
    const ty = uz * up[0] - ux * up[2];
    const tz = ux * up[1] - uy * up[0];
    const [t1x, t1y, t1z] = normalizeVec(tx, ty, tz);
    const t2x = uy * t1z - uz * t1y;
    const t2y = uz * t1x - ux * t1z;
    const t2z = ux * t1y - uy * t1x;

    const sides = 8;
    const tableR = size * 0.55;
    const crownR = size;
    const crownH = size * 0.42;

    const topCenter = targetPart.pushVertex(
      cx + ux * crownH,
      cy + uy * crownH,
      cz + uz * crownH,
      ux, uy, uz,
      2.0,
    );

    const tableVerts = [];
    const girdleVerts = [];
    for (let s = 0; s < sides; s += 1) {
      const ang = (s / sides) * Math.PI * 2.0;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);

      const [fnx, fny, fnz] = normalizeVec(
        ux * 0.72 + (t1x * ca + t2x * sa) * 0.68,
        uy * 0.72 + (t1y * ca + t2y * sa) * 0.68,
        uz * 0.72 + (t1z * ca + t2z * sa) * 0.68,
      );

      tableVerts.push(targetPart.pushVertex(
        cx + ux * crownH + (t1x * ca + t2x * sa) * tableR,
        cy + uy * crownH + (t1y * ca + t2y * sa) * tableR,
        cz + uz * crownH + (t1z * ca + t2z * sa) * tableR,
        fnx, fny, fnz,
        2.0,
      ));

      girdleVerts.push(targetPart.pushVertex(
        cx + (t1x * ca + t2x * sa) * crownR,
        cy + (t1y * ca + t2y * sa) * crownR,
        cz + (t1z * ca + t2z * sa) * crownR,
        fnx, fny, fnz,
        2.0,
      ));
    }

    for (let s = 0; s < sides; s += 1) {
      const next = (s + 1) % sides;
      targetPart.pushTriangle(topCenter, tableVerts[s], tableVerts[next]);
      targetPart.pushTriangle(tableVerts[s], girdleVerts[s], girdleVerts[next]);
      targetPart.pushTriangle(tableVerts[s], girdleVerts[next], tableVerts[next]);
    }
  };

  // A. Double spiral diamond band around the 24K gold sphere
  const ballDiamondCount = highDetail ? 150 : 36;
  for (let i = 0; i < ballDiamondCount; i += 1) {
    const k = i / ballDiamondCount;
    const theta = (k * 1.68 - 0.84) * (Math.PI * 0.5);
    const phi = k * Math.PI * 3.2;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);

    for (let row = -1; row <= 1; row += 2) {
      const pOffset = phi + row * 0.022;
      const r = ballR + 0.018;
      const nx = cosT * Math.cos(pOffset);
      const ny = sinT;
      const nz = cosT * Math.sin(pOffset);
      addFacetedDiamond(sphereDiamondsPart, nx * r, ballCenterY + ny * r, nz * r, nx, ny, nz, 0.022);
    }
  }

  // B. Diamond collar ring at neck-sphere junction
  const collarDiamonds = highDetail ? 64 : 20;
  for (let i = 0; i < collarDiamonds; i += 1) {
    const a = (i / collarDiamonds) * Math.PI * 2.0;
    const r = 0.64;
    addFacetedDiamond(
      pedestalDiamondsPart,
      Math.cos(a) * r,
      -0.50,
      Math.sin(a) * r,
      Math.cos(a) * 0.85,
      0.52,
      Math.sin(a) * 0.85,
      0.024,
    );
  }

  // C. Diamond ring on upper pedestal ridge
  const midRingDiamonds = highDetail ? 84 : 24;
  for (let i = 0; i < midRingDiamonds; i += 1) {
    const a = (i / midRingDiamonds) * Math.PI * 2.0;
    const tMid = 0.635;
    const yMid = yMin + tMid * (yMax - yMin);
    const rMid = getPedestalRadius(tMid, a).r + 0.012;
    addFacetedDiamond(
      pedestalDiamondsPart,
      Math.cos(a) * rMid,
      yMid,
      Math.sin(a) * rMid,
      Math.cos(a),
      0.15,
      Math.sin(a),
      0.023,
    );
  }

  // D. Spiral diamond band along lower pedestal chalice
  const baseSpiralCount = highDetail ? 90 : 24;
  for (let i = 0; i < baseSpiralCount; i += 1) {
    const k = i / baseSpiralCount;
    const t = 0.16 + k * 0.30;
    const y = yMin + t * (yMax - yMin);
    const a = k * Math.PI * 4.0;
    const info = getPedestalRadius(t, a);
    const r = info.r + 0.015;
    addFacetedDiamond(
      pedestalDiamondsPart,
      Math.cos(a) * r,
      y,
      Math.sin(a) * r,
      Math.cos(a) * 0.92,
      0.38,
      Math.sin(a) * 0.92,
      0.021,
    );
  }

  cachedMeshData = {
    highDetail,
    parts: [
      { name: 'PrestigeBallonDorSphereMesh', data: spherePart.build() },
      { name: 'PrestigeBallonDorPedestalMesh', data: pedestalPart.build() },
      { name: 'PrestigeBallonDorSphereDiamondsMesh', data: sphereDiamondsPart.build() },
      { name: 'PrestigeBallonDorPedestalDiamondsMesh', data: pedestalDiamondsPart.build() },
    ],
  };
  return cachedMeshData;
}

const VERTEX_SHADER = `
  attribute float aMatType;

  varying vec3 vLocalPos;
  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying float vMatType;

  void main() {
    vLocalPos = position;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    vMatType = aMatType;
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const FRAGMENT_SHADER = `
  precision highp float;

  varying vec3 vLocalPos;
  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying float vMatType;

  uniform vec3 uLightDir;
  uniform float uTime;
  uniform float uUnlocked;

  vec3 sampleStudioEnv(vec3 R) {
    float horizon = smoothstep(-0.18, 0.18, R.y);
    float topLight = pow(max(0.0, R.y), 2.8);
    float sideStrip1 = pow(max(0.0, cos(R.x * 5.0 + R.z * 3.0)), 12.0);
    float sideStrip2 = pow(max(0.0, sin(R.y * 8.0 - R.x * 4.0)), 10.0);
    float baseLum = mix(0.10, 0.36, horizon) + topLight * 0.48 + sideStrip1 * 0.38 + sideStrip2 * 0.20;
    return vec3(baseLum * 1.05, baseLum * 0.96, baseLum * 0.80);
  }

  void computeEngravingAndTexture(vec3 p, out float engraveMask, out float microGrain, out vec3 bumpOffset) {
    float angle = atan(p.z, p.x);

    float brush1 = sin(p.y * 260.0 + sin(angle * 16.0) * 1.5);
    float brush2 = cos(angle * 190.0 + p.y * 65.0);
    microGrain = brush1 * 0.5 + brush2 * 0.5;

    float scrollA = sin(angle * 24.0 + p.y * 22.0) * cos(angle * 12.0 - p.y * 34.0);
    float scrollB = sin(angle * 48.0 - p.y * 42.0 + sin(angle * 8.0) * 2.2);
    float filigree = smoothstep(0.62, 0.92, abs(scrollA)) * 0.65 + smoothstep(0.75, 0.96, scrollB) * 0.55;

    float bandPattern = smoothstep(0.4, 0.9, sin(angle * 64.0) * sin(p.y * 95.0));
    engraveMask = clamp(filigree * 0.75 + bandPattern * 0.25, 0.0, 1.0);

    float dA = cos(angle * 24.0 + p.y * 22.0) * 0.055 + cos(angle * 48.0 - p.y * 42.0) * 0.035 + brush2 * 0.014;
    float dY = sin(angle * 12.0 - p.y * 34.0) * 0.055 + brush1 * 0.016;
    vec3 tangentA = normalize(vec3(-p.z, 0.0, p.x) + vec3(0.0001));
    bumpOffset = tangentA * dA + vec3(0.0, dY, 0.0);
  }

  void main() {
    float engraveMask = 0.0;
    float microGrain = 0.0;
    vec3 bumpOffset = vec3(0.0);
    if (vMatType < 1.5 || (vMatType > 3.5 && vMatType < 4.5)) {
      computeEngravingAndTexture(vLocalPos, engraveMask, microGrain, bumpOffset);
    }

    vec3 N = normalize(vNormal + bumpOffset);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L1 = normalize(uLightDir);
    vec3 L2 = normalize(vec3(-uLightDir.x * 0.8, 0.45, -uLightDir.z * 0.9));

    vec3 R = reflect(-V, N);
    vec3 envColor = sampleStudioEnv(R);

    float NdotV = max(dot(N, V), 0.001);
    float fresnel = pow(1.0 - NdotV, 4.0);

    vec3 finalColor = vec3(0.0);

    if (uUnlocked < 0.5) {
      // Locked museum silhouette shading preserving the exact Prestige Ballon d'Or contour
      vec3 H1 = normalize(L1 + V);
      float diff1 = max(dot(N, L1), 0.0);
      float spec1 = pow(max(dot(N, H1), 0.0), 42.0) * 0.48;
      float rim = pow(1.0 - NdotV, 2.8) * 0.52;
      vec3 darkSteel = mix(vec3(0.09, 0.12, 0.18), vec3(0.18, 0.22, 0.30), step(1.5, vMatType));
      finalColor = darkSteel * (0.30 + diff1 * 0.65) + vec3(0.36, 0.46, 0.62) * (spec1 + rim);
    } else if (vMatType < 0.5) {
      // Material 0: Polished 24K Solid Gold with Renaissance engravings
      vec3 H1 = normalize(L1 + V);
      vec3 H2 = normalize(L2 + V);

      float diff1 = max(dot(N, L1), 0.0);
      float diff2 = max(dot(N, L2), 0.0);

      float spec1 = pow(max(dot(N, H1), 0.0), 96.0) * (1.55 - engraveMask * 0.45);
      float spec2 = pow(max(dot(N, H2), 0.0), 48.0) * 0.70;
      float broadSpec = pow(max(dot(N, H1), 0.0), 14.0) * 0.42;

      vec3 baseGold = vec3(1.00, 0.77, 0.24) * (1.0 + microGrain * 0.045);
      vec3 engravedGold = vec3(0.46, 0.31, 0.07);
      vec3 goldAlbedo = mix(baseGold, engravedGold, engraveMask * 0.68);
      vec3 goldSpecTint = vec3(1.00, 0.88, 0.52);

      vec3 diffuse = goldAlbedo * (0.14 + diff1 * 0.65 + diff2 * 0.30);
      vec3 reflection = envColor * goldAlbedo * (0.65 + fresnel * 0.55) * (1.0 - engraveMask * 0.35);

      finalColor = diffuse * 0.48 + reflection * 0.82 + goldSpecTint * (spec1 + spec2 + broadSpec);
    } else if (vMatType < 1.5) {
      // Material 1: Deep Antique / Bronze Gold for World Continents & Player Reliefs
      vec3 H1 = normalize(L1 + V);
      float diff1 = max(dot(N, L1), 0.0);
      float diff2 = max(dot(N, L2), 0.0);
      float spec1 = pow(max(dot(N, H1), 0.0), 44.0) * 0.85;
      float rim = pow(1.0 - NdotV, 2.5) * 0.48;

      vec3 antiqueGold = vec3(0.54, 0.37, 0.09) * (1.0 + microGrain * 0.06 - engraveMask * 0.28);
      vec3 rimTint = vec3(0.95, 0.74, 0.28);

      finalColor = antiqueGold * (0.18 + diff1 * 0.82 + diff2 * 0.35) +
                   envColor * antiqueGold * 0.38 +
                   rimTint * (spec1 + rim);
    } else if (vMatType < 2.5) {
      // Material 2: Crystal Clear Faceted Diamond Pave
      vec3 H1 = normalize(L1 + V);
      vec3 H2 = normalize(L2 + V);

      float facetSparkle1 = pow(max(dot(N, H1), 0.0), 180.0) * 3.4;
      float facetSparkle2 = pow(max(dot(N, H2), 0.0), 120.0) * 2.3;
      float internalFire = pow(max(0.0, sin(dot(N, V) * 28.0 + uTime * 2.5)), 16.0) * 1.45;

      float diff = max(dot(N, L1), 0.0) * 0.5 + 0.5;
      vec3 crystalEnv = vec3(dot(envColor, vec3(0.333))) * vec3(0.96, 0.98, 1.04);
      vec3 diamondBase = vec3(0.92, 0.94, 0.98) * diff + crystalEnv * 0.80;
      finalColor = diamondBase + vec3(facetSparkle1 + facetSparkle2 + internalFire);
    } else {
      // Material 4: Polished Black Onyx Neck with subtle Gold Inlay Engraving
      vec3 H1 = normalize(L1 + V);
      vec3 H2 = normalize(L2 + V);

      float diff1 = max(dot(N, L1), 0.0);
      float spec1 = pow(max(dot(N, H1), 0.0), 110.0) * 1.15;
      float spec2 = pow(max(dot(N, H2), 0.0), 54.0) * 0.45;
      float rim = pow(1.0 - NdotV, 3.2) * 0.28;

      vec3 onyxBase = vec3(0.018, 0.020, 0.024) * (1.0 + microGrain * 0.08);
      vec3 goldInlay = vec3(0.72, 0.52, 0.14) * engraveMask * 0.42;
      vec3 blackReflection = envColor * vec3(0.14, 0.15, 0.18) * (0.4 + fresnel * 0.8);

      finalColor = onyxBase * (0.3 + diff1 * 0.7) + goldInlay + blackReflection +
                   vec3(0.95, 0.88, 0.72) * (spec1 + spec2) + vec3(0.85, 0.68, 0.32) * rim;
    }

    // ACES Filmic Tone Mapping matching the Prestige Ballon d'Or studio look
    finalColor = (finalColor * (2.51 * finalColor + 0.03)) / (finalColor * (2.43 * finalColor + 0.59) + 0.14);
    gl_FragColor = vec4(clamp(finalColor, 0.0, 1.0), 1.0);
  }
`;

/**
 * Builds the High-Poly 24K Gold Prestige Ballon d'Or 3D sculpture:
 * - World map continents + Renaissance football player reliefs in antique bronze-gold
 * - Spiral fluting + procedural filigree micro-engravings
 * - Multi-stage fluted 24K gold pedestal with polished black onyx neck
 * - Faceted brilliant diamond pave bands with animated internal fire
 * Safe in Node.js (uses compact fallback geometry without DOM).
 */
export function buildPrestigeBallonDorMesh({ unlocked = true, scale = 0.46, lightAngleDeg = 42 } = {}) {
  const { parts } = buildCachedBallonDorMeshData();

  const lRad = (lightAngleDeg * Math.PI) / 180;
  const material = new THREE.ShaderMaterial({
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    uniforms: {
      uLightDir: { value: new THREE.Vector3(Math.sin(lRad) * 0.85, 0.68, Math.cos(lRad) * 0.85) },
      uTime: { value: 0.0 },
      uUnlocked: { value: unlocked ? 1.0 : 0.0 },
    },
    side: THREE.FrontSide,
    toneMapped: false,
  });

  const rootGroup = new THREE.Group();
  rootGroup.name = 'PrestigeBallonDorGroup';
  rootGroup.scale.setScalar(scale);

  const geometries = [];
  for (const part of parts) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(part.data.positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(part.data.normals, 3));
    geometry.setAttribute('aMatType', new THREE.BufferAttribute(part.data.matTypes, 1));
    geometry.setIndex(new THREE.BufferAttribute(part.data.indices, 1));
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    geometries.push(geometry);

    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = part.name;
    rootGroup.add(mesh);
  }

  return { mesh: rootGroup, geometries, geometry: geometries[0], material };
}
