// Native ESM port of WarpCarousel (Louis Studios) adapted to Super League dark-blue/black/neon-yellow aesthetic.

const DEFAULT_FONT = '"Satoshi", "General Sans", system-ui, -apple-system, sans-serif';

// Super League unified color meshes (dark blue, obsidian black, neon yellow/lime)
export const SUPER_LEAGUE_WARP_MESHES = {
  cobaltNeon: [
    '#04112c', '#061a42', '#0a255c', '#081b44', '#05112c', '#030816',
    '#05173b', '#0b2c70', '#1242a6', '#1652cc', '#0d2e75', '#040c21',
    '#041433', '#0e368a', '#1d5be0', '#2563eb', '#1842a6', '#061129',
    '#030b1f', '#071c4a', '#1444ad', '#2563eb', '#5f87b8', '#0e2861',
    '#03091a', '#06183b', '#0d317a', '#1954cc', '#a8874e', '#cfa963',
    '#020612', '#04122e', '#082257', '#113a8c', '#b89a5e', '#e2c07c',
    '#02050d', '#030a1c', '#051436', '#092459', '#8a6f3e', '#d9b878',
  ],
  obsidianVolt: [
    '#02050d', '#040c1f', '#07183a', '#0a2252', '#051129', '#020610',
    '#030a1a', '#071a3f', '#0f3073', '#1544a3', '#0b214d', '#030816',
    '#040e24', '#0b2761', '#1444ad', '#1d5be0', '#1e429f', '#050f26',
    '#030917', '#091f4d', '#113b94', '#1a4fd1', '#a8874e', '#f0d49a',
    '#020611', '#07183b', '#0c2c6e', '#31507c', '#cfa963', '#e2c07c',
    '#02040a', '#040e24', '#092252', '#223754', '#b89a5e', '#e9cf9d',
    '#010308', '#020817', '#051330', '#0a214a', '#6b5530', '#a8874e',
  ],
  midnightCyan: [
    '#030a1c', '#051636', '#09275c', '#0d3680', '#08204d', '#030c1f',
    '#04122e', '#0a2d6e', '#1246a6', '#1c5ed4', '#113b8c', '#051430',
    '#030d24', '#0b327a', '#1754c2', '#2673eb', '#1b50b8', '#071b40',
    '#02091a', '#082459', '#1346a8', '#2268e0', '#8fb0d4', '#154699',
    '#020714', '#061a42', '#0f3685', '#1b55bf', '#7fa3c9', '#bfd3e8',
    '#01050f', '#04122e', '#092459', '#123e91', '#5f87b8', '#a9c4de',
    '#01030a', '#020a1c', '#051738', '#09265c', '#1d4ed8', '#7fa3c9',
  ],
  neonPitch: [
    '#030917', '#05122b', '#08204a', '#0b2b63', '#071c40', '#020712',
    '#040e24', '#092352', '#103b85', '#154db0', '#0f3373', '#040d21',
    '#041129', '#0b2a63', '#1549a6', '#1e5fd4', '#3d5a80', '#7fa3c9',
    '#030c1f', '#08204d', '#123c8a', '#35517a', '#b89a5e', '#e2c07c',
    '#020817', '#06183b', '#0e3070', '#4a6b94', '#d9b878', '#ecd9ac',
    '#020510', '#041029', '#08204d', '#28405f', '#8a6f3e', '#cfa963',
    '#01030a', '#02091a', '#04122e', '#09224d', '#3e5408', '#89a800',
  ],
};

const CW = 256;
const CH = 320;
const CR = 12;
const FOCAL = 734.103;
const G = {
  qA: 0.46401,
  XLA: 165.774,
  zA: 35.354,
  psiA: 1.44638,
  a1: 1.31454,
  a2: 1.10948,
  qB: 0.74999,
  XB: 204.525,
  ZB: 355.405,
  bB: 0.69311,
  bE: 0.04614,
  vC: 203.134,
  aC: 229.260,
  kB: 0.01087,
  bP: 0.99129,
  qPR: 1.01828,
  bPL: 1.00920,
  qPL: 1.07139,
};

function poseAt(q0) {
  let q = q0;
  if (Math.abs(q) < 1) q -= G.kB * Math.sin(Math.PI * q) ** 2;
  const s = q < 0 ? -1 : 1;
  const a = Math.abs(q);
  const half = CW / 2;
  if (a <= G.qA) {
    const t = a / G.qA;
    const xl = -half + (G.XLA + half) * Math.pow(t, G.a1);
    const zl = G.zA * t ** 4;
    const psi = G.psiA * Math.pow(t, G.a2);
    return [s * (xl + half * Math.cos(psi)), zl + half * Math.sin(psi), s * psi];
  }
  const dXL = ((G.XLA + half) * G.a1) / G.qA;
  const dZL = (G.zA * 4) / G.qA;
  const dps = (G.psiA * G.a2) / G.qA;
  let Hx;
  let Hz;
  if (a <= G.qB) {
    const L = G.qB - G.qA;
    const t = (a - G.qA) / L;
    const hx = G.XLA + CW * Math.cos(G.psiA);
    const hz = G.zA + CW * Math.sin(G.psiA);
    const dhx = dXL - CW * Math.sin(G.psiA) * dps;
    const dhz = dZL + CW * Math.cos(G.psiA) * dps;
    const h00 = 2 * t ** 3 - 3 * t ** 2 + 1;
    const h10 = t ** 3 - 2 * t ** 2 + t;
    const h01 = -2 * t ** 3 + 3 * t ** 2;
    const h11 = t ** 3 - t ** 2;
    Hx = h00 * hx + h10 * L * dhx * G.bB + h01 * G.XB + h11 * L * G.vC * G.bE;
    Hz = h00 * hz + h10 * L * dhz * G.bB + h01 * G.ZB;
  } else {
    const d = a - G.qB;
    Hx = G.XB + G.vC * d + G.aC * d * d;
    Hz = G.ZB;
  }
  const qP = s < 0 ? G.qPL : G.qPR;
  const bP = s < 0 ? G.bPL : G.bP;
  const LP = qP - G.qA;
  const tp = Math.min(1, (a - G.qA) / LP);
  const psi =
    (2 * tp ** 3 - 3 * tp ** 2 + 1) * G.psiA +
    (tp ** 3 - 2 * tp ** 2 + tp) * LP * dps * bP +
    (-2 * tp ** 3 + 3 * tp ** 2) * Math.PI;
  return [s * (Hx - half * Math.cos(psi)), Hz - half * Math.sin(psi), s * psi];
}

const TK = [0, 3, 6, 8, 10, 11, 12, 13, 14, 16, 18, 21, 25, 30, 36, 45, 55, 70, 88, 110];
const TB = [0, 0.02175, 0.12069, 0.22549, 0.35493, 0.43254, 0.51436, 0.5952, 0.6751, 0.83199, 0.9709, 1.12669, 1.27958, 1.40975, 1.53561, 1.68385, 1.79183, 1.89191, 1.95233, 2];
const DRIFT = 0.06511;
const STEP_FRAMES = 110;

const SLOPES = (() => {
  const n = TK.length;
  const h = TK.slice(1).map((x, i) => x - TK[i]);
  const dl = h.map((hi, i) => (TB[i + 1] - TB[i]) / hi);
  const d = new Array(n).fill(0);
  for (let k = 1; k < n - 1; k += 1) {
    if (dl[k - 1] * dl[k] <= 0) d[k] = 0;
    else {
      const w1 = 2 * h[k] + h[k - 1];
      const w2 = h[k] + 2 * h[k - 1];
      d[k] = (w1 + w2) / (w1 / dl[k - 1] + w2 / dl[k]);
    }
  }
  const v = (dl[0] + dl[n - 2]) / 2;
  d[0] = v;
  d[n - 1] = v;
  return d;
})();

function spin(frames) {
  if (frames <= 0) return 0;
  if (frames >= STEP_FRAMES) return 1;
  let i = 0;
  while (i < TK.length - 2 && frames > TK[i + 1]) i += 1;
  const h = TK[i + 1] - TK[i];
  const t = (frames - TK[i]) / h;
  const h00 = 2 * t ** 3 - 3 * t ** 2 + 1;
  const h10 = t ** 3 - 2 * t ** 2 + t;
  const h01 = -2 * t ** 3 + 3 * t ** 2;
  const h11 = t ** 3 - t ** 2;
  return (h00 * TB[i] + h10 * h * SLOPES[i] + h01 * TB[i + 1] + h11 * h * SLOPES[i + 1]) / 2;
}

function spinN(frames, n) {
  if (n <= STEP_FRAMES + 0.5) return spin((frames * STEP_FRAMES) / Math.max(1, n));
  const knee = 80;
  if (frames <= knee) return spin(frames);
  return spin(knee + ((frames - knee) * (STEP_FRAMES - knee)) / (n - knee));
}

function parseColor(c, fallback = [6, 16, 40]) {
  const s = (c || '').trim();
  let m = /^#([0-9a-f]{3,8})$/i.exec(s);
  if (m) {
    let h = m[1];
    if (h.length <= 4) h = h.split('').map((x) => x + x).join('');
    const n = parseInt(h.slice(0, 6), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  m = /^rgba?\(([^)]+)\)$/i.exec(s);
  if (m) {
    const p = m[1].split(/[ ,/]+/).filter(Boolean).map((x) => parseFloat(x));
    return [p[0] || 0, p[1] || 0, p[2] || 0];
  }
  return fallback;
}

function rgba(c, a) {
  return `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})`;
}

function bspline(t, out) {
  const it = 1 - t;
  out[0] = (it * it * it) / 6;
  out[1] = (3 * t * t * t - 6 * t * t + 4) / 6;
  out[2] = (-3 * t * t * t + 3 * t * t + 3 * t + 1) / 6;
  out[3] = (t * t * t) / 6;
}

function meshGrid(mesh) {
  const src = Array.isArray(mesh) && mesh.length ? mesh : SUPER_LEAGUE_WARP_MESHES.cobaltNeon;
  const cols = src.map((c) => parseColor(c));
  const out = [];
  for (let j = 0; j < 7; j += 1) {
    for (let i = 0; i < 6; i += 1) {
      if (cols.length === 42) out.push(cols[j * 6 + i]);
      else {
        const k = Math.min(cols.length - 1, Math.round(((j * 6 + i) / 41) * (cols.length - 1)));
        out.push(cols[k]);
      }
    }
  }
  return out;
}

function paintMesh(ctx, w, h, mesh) {
  const grid = meshGrid(mesh);
  const img = ctx.createImageData(w, h);
  const d = img.data;
  const wx = new Float32Array(w * 4);
  const ix = new Int32Array(w * 4);
  const tmp = [0, 0, 0, 0];
  for (let x = 0; x < w; x += 1) {
    const u = ((x + 0.5) / w) * 5;
    const i = Math.floor(u);
    bspline(u - i, tmp);
    for (let k = 0; k < 4; k += 1) {
      wx[x * 4 + k] = tmp[k];
      ix[x * 4 + k] = Math.min(5, Math.max(0, i - 1 + k));
    }
  }
  const row = new Float32Array(6 * 3);
  let seed = 1234567;
  for (let y = 0; y < h; y += 1) {
    const v = ((y + 0.5) / h) * 6;
    const j = Math.floor(v);
    bspline(v - j, tmp);
    row.fill(0);
    for (let k = 0; k < 4; k += 1) {
      const jj = Math.min(6, Math.max(0, j - 1 + k));
      const wy = tmp[k];
      for (let i = 0; i < 6; i += 1) {
        const c = grid[jj * 6 + i];
        row[i * 3] += c[0] * wy;
        row[i * 3 + 1] += c[1] * wy;
        row[i * 3 + 2] += c[2] * wy;
      }
    }
    for (let x = 0; x < w; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let k = 0; k < 4; k += 1) {
        const wgt = wx[x * 4 + k];
        const i3 = ix[x * 4 + k] * 3;
        r += row[i3] * wgt;
        g += row[i3 + 1] * wgt;
        b += row[i3 + 2] * wgt;
      }
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const n = (seed / 0x7fffffff - 0.5) * 1.4;
      const o = (y * w + x) * 4;
      d[o] = r + n;
      d[o + 1] = g + n;
      d[o + 2] = b + n;
      d[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

function fontStr(weight, px, family) {
  return `${weight} ${px}px ${family}`;
}

function sizeForCap(ctx, weight, family, cap, sample = '0') {
  ctx.font = fontStr(weight, 100, family);
  const m = ctx.measureText(sample);
  const asc = m.actualBoundingBoxAscent || 71;
  return (cap / asc) * 100;
}

function paintCard(cv, card, family) {
  const w = cv.width;
  const h = cv.height;
  const ctx = cv.getContext('2d');
  if (!ctx) return;
  const k = w / CW;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  paintMesh(ctx, w, h, card.mesh);
  ctx.setTransform(k, 0, 0, k, 0, 0);
  ctx.textBaseline = 'alphabetic';

  const white = [244, 248, 255];
  const accent = parseColor(card.accent || '#e2c07c');

  // Subtle top highlight rim inside card
  ctx.strokeStyle = 'rgba(226, 192, 124, 0.22)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(1, 1, CW - 2, CH - 2, CR);
  ctx.stroke();

  // Title & footer
  const small = sizeForCap(ctx, 500, family, 8.8, 'H');
  ctx.font = fontStr(600, small, family);
  ctx.fillStyle = rgba(white, 0.92);
  const lines = String(card.title || '').split('\n');
  lines.slice(0, 2).forEach((ln, i) => ctx.fillText(ln, 18, 36 + i * 15));

  if (card.footer) {
    ctx.font = fontStr(500, sizeForCap(ctx, 500, family, 7.2, 'H'), family);
    ctx.fillStyle = rgba(white, 0.86);
    ctx.fillText(card.footer, 18, 296);
  }

  // Numeral sizing (auto-shrink slightly for longer strings like "150,0")
  const value = String(card.value ?? '');
  const baseCap = value.length >= 5 ? 36 : value.length >= 4 ? 42 : 48;
  const big = sizeForCap(ctx, 700, family, baseCap);
  const unitPx = big * 0.34;
  ctx.font = fontStr(700, big, family);
  const vw = ctx.measureText(value).width;
  ctx.font = fontStr(600, unitPx, family);
  const uw = card.unit ? ctx.measureText(card.unit).width + 5 : 0;
  const detail = card.detail || 'none';
  const centre = detail === 'wave' ? 118 : detail === 'cross' ? 114 : 128;
  const x0 = Math.max(16, centre - (vw + uw) / 2 + (detail === 'cross' ? uw / 2 : 0));
  const n0 = parseColor((card.numeral && card.numeral[0]) || '#e2c07c');
  const n1 = parseColor((card.numeral && card.numeral[1]) || '#ffffff');
  const grad = ctx.createLinearGradient(x0, 0, x0 + Math.max(20, vw), 0);
  grad.addColorStop(0, rgba(n0, 1));
  grad.addColorStop(1, rgba(n1, 1));

  // Decorative data detail
  if (detail === 'ring') {
    const cx0 = 128;
    const cy0 = 158;
    for (let i = 0; i < 116; i += 1) {
      const a = (i / 116) * Math.PI * 2 - Math.PI / 2;
      const seedLen = 0.5 + 0.5 * Math.sin(i * 12.9898) * Math.sin(i * 4.1414 + 1.3);
      const top = 0.5 + 0.5 * Math.cos(a + Math.PI / 2);
      const len = 4 + 4.5 * Math.abs(seedLen) + 2 * top;
      const fade = 0.24 + 0.56 * top * top;
      ctx.strokeStyle = rgba(accent, fade);
      ctx.lineWidth = 1.0 + 0.7 * top;
      const r1 = 68;
      ctx.beginPath();
      ctx.moveTo(cx0 + Math.cos(a) * r1, cy0 + Math.sin(a) * r1);
      ctx.lineTo(cx0 + Math.cos(a) * (r1 + len), cy0 + Math.sin(a) * (r1 + len));
      ctx.stroke();
    }
  } else if (detail === 'slider') {
    const pct = Math.max(0, Math.min(100, Number(card.sliderPct ?? parseFloat(value)) || 65)) / 100;
    const xa = 22;
    const xb = 234;
    const y = 204;
    const kx = xa + 5 + (xb - xa - 10) * pct;
    const lg = ctx.createLinearGradient(xa, 0, xb, 0);
    lg.addColorStop(0, rgba(accent, 0.2));
    lg.addColorStop(Math.max(0.02, (kx - xa) / (xb - xa)), rgba(accent, 0.92));
    lg.addColorStop(1, rgba(accent, 0.3));
    ctx.fillStyle = lg;
    ctx.fillRect(xa, y - 1, xb - xa, 2);
    ctx.save();
    ctx.shadowColor = rgba(accent, 0.95);
    ctx.shadowBlur = 10 * k;
    ctx.fillStyle = '#e2c07c';
    ctx.beginPath();
    ctx.arc(kx, y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    const lab = card.labels || [];
    const lpx = sizeForCap(ctx, 500, family, 6, 'H');
    ctx.font = fontStr(500, lpx, family);
    ctx.fillStyle = rgba(white, 0.72);
    if (lab[0]) ctx.fillText(lab[0], 20, 222);
    if (lab[1]) {
      ctx.textAlign = 'right';
      ctx.fillText(lab[1], 234, 222);
      ctx.textAlign = 'left';
    }
  } else if (detail === 'wave') {
    for (let i = 0; i < 48; i += 1) {
      const x = 32 + i * 4;
      const r1 = Math.abs(Math.sin(i * 1.65 + 0.5) * Math.cos(i * 0.48));
      const hh = 2 + 8 * r1;
      const mark = i === 24 || i === 25;
      ctx.fillStyle = mark ? rgba(accent, 0.98) : rgba(white, 0.28);
      ctx.fillRect(x, 214 - (mark ? 10 : hh), mark ? 2 : 1.2, mark ? 20 : hh * 2);
    }
  } else if (detail === 'cross') {
    ctx.fillStyle = rgba(white, 0.22);
    ctx.fillRect(114, 70, 0.9, 176);
    ctx.fillRect(16, 158, 224, 0.9);
    const lab = card.labels || [];
    if (lab[0]) {
      ctx.font = fontStr(600, 9.5, family);
      const tw = ctx.measureText(lab[0]).width;
      const px = 236 - tw - 12;
      ctx.fillStyle = 'rgba(226, 192, 124, 0.16)';
      ctx.beginPath();
      ctx.roundRect(px, 24, tw + 12, 18, 5);
      ctx.fill();
      ctx.fillStyle = '#e2c07c';
      ctx.fillText(lab[0], px + 6, 36.5);
    }
  }

  // Main numeral
  ctx.save();
  ctx.shadowColor = rgba(n0, 0.35);
  ctx.shadowBlur = 12 * k;
  ctx.font = fontStr(700, big, family);
  ctx.fillStyle = grad;
  ctx.fillText(value, x0, 182);
  if (card.unit) {
    ctx.font = fontStr(600, unitPx, family);
    ctx.fillStyle = rgba(n1, 0.95);
    ctx.fillText(card.unit, x0 + vw + 5, 182 - baseCap * 0.56);
  }
  ctx.restore();
}

function glowShape(pose) {
  const [px, pz, ps] = pose;
  const c = Math.cos(ps);
  const sn = Math.sin(ps);
  if (c <= 0.02) return [0, 1, 0];
  const A = px;
  const B = FOCAL + pz;
  const tNear = B - 0.5 * CW * Math.abs(sn);
  let m = 0;
  let mx = 0;
  let mxx = 0;
  for (let u = -360; u <= 360; u += 4) {
    const h = Math.exp(-((Math.abs(u - 9) / 138) ** 4));
    if (h < 0.003) continue;
    const k = u / 1.8 / FOCAL;
    const den = sn * k - c;
    if (Math.abs(den) < 1e-4) continue;
    const s = (A - B * k) / den;
    const t = B + s * sn;
    if (t < 4) continue;
    if ((u / 1.8 / FOCAL) * t * sn - t * c >= 0) continue;
    const dsdk = (B * c - A * sn) / (den * den);
    const soft = Math.min(Math.abs(dsdk / FOCAL) * 2.2, 40) + 0.5;
    const cov = Math.max(0, Math.min(1, (CW * 0.5 - Math.abs(s)) / soft + 0.5));
    if (cov <= 0) continue;
    const near = Math.min(1, FOCAL / t);
    const rel = Math.exp(-((Math.max(t - tNear, 0) / 36) ** 1.5));
    const w = cov * near * near * rel * c * h;
    m += w;
    mx += w * u;
    mxx += w * u * u;
  }
  if (m < 0.5) return [0, 1, 0];
  const mu = mx / m;
  const sd = Math.sqrt(Math.max(1, mxx / m - mu * mu));
  const r = Math.max(6, sd / 0.581);
  return [mu, r, (m * 4) / (1.813 * r)];
}

const VERT = `#version 300 es
in vec2 aPos;
void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;
precision highp sampler2DArray;
uniform sampler2DArray uTex;
uniform vec2 uRes;
uniform float uUnit;
uniform vec4 uPose[8];
uniform vec3 uGlowCol[8];
uniform vec3 uGlowShape[8];
uniform vec3 uBg;
uniform float uWarp;
uniform float uMix;
out vec4 outColor;

const float F = ${FOCAL.toFixed(2)};
const float CW = ${CW.toFixed(1)};
const float CH = ${CH.toFixed(1)};
const float CR = ${CR.toFixed(1)};

float lensH(float a){
  if (a <= 232.0) return a;
  float k[9] = float[9](232.0, 238.0, 245.0, 253.0, 262.0, 275.0, 295.0, 325.0, 360.0);
  float d[9] = float[9](1.1759, 1.0671, 1.0156, 1.0965, 0.6487, 0.2700, -0.1991, -0.4782, -0.0318);
  float s = 232.0;
  for (int i = 0; i < 8; i++){
    if (a <= k[i]) break;
    float x = min(a, k[i+1]);
    float t = (x - k[i]) / (k[i+1] - k[i]);
    s += (x - k[i]) * mix(1.0, mix(d[i], d[i+1], t * 0.5), uWarp);
  }
  if (a > 360.0) s += (a - 360.0) * mix(1.0, d[8], uWarp);
  return s;
}
float lensS(float a){
  float t = clamp((a - 262.0) / 93.0, 0.0, 2.0);
  return 1.0 + uWarp * (0.42 * pow(t, 1.5) + 0.045 * smoothstep(320.0, 360.0, a));
}
float sdRound(vec2 p, vec2 b, float r){
  vec2 q = abs(p) - b + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}
vec4 shadeCard(vec4 pose, vec2 ps, float fx, float fy, out float depth){
  depth = 1e9;
  if (pose.w < 0.0) return vec4(0.0);
  float k = ps.x / F;
  float c = cos(pose.z), sn = sin(pose.z);
  float den = sn * k - c;
  if (abs(den) < 1e-5) return vec4(0.0);
  float A = pose.x, B = F + pose.y;
  float s = (A - B * k) / den;
  float t = B + s * sn;
  if (t < 4.0) return vec4(0.0);
  float y = t * ps.y / F;
  float dsdk = (B * c - A * sn) / (den * den);
  float fs = min(abs(dsdk / F) * fx, 48.0);
  float fyc = min(t / F * fy, 48.0);
  vec2 p = vec2(s, y);
  float d = sdRound(p, vec2(CW, CH) * 0.5, CR);
  vec2 q = abs(p) - vec2(CW, CH) * 0.5 + CR;
  vec2 n = q.x > q.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  if (q.x > 0.0 && q.y > 0.0) n = normalize(q);
  float fp = length(vec2(fs * n.x, fyc * n.y)) + 1e-4;
  if (d > fp) return vec4(0.0);
  float cov = clamp(0.5 - d / fp, 0.0, 1.0);
  if (cov <= 0.0) return vec4(0.0);
  vec2 uv = vec2(s / CW + 0.5, 0.5 - y / CH);
  vec4 tex = textureGrad(uTex, vec3(uv, pose.w), vec2(fs / CW, 0.0), vec2(0.0, fyc / CH));
  depth = t;
  return vec4(tex.rgb, 1.0) * cov;
}
vec4 scene(vec2 ps, float fx, float fy, int base){
  vec4 col[4];
  float dep[4];
  for (int i = 0; i < 4; i++) col[i] = shadeCard(uPose[base + i], ps, fx, fy, dep[i]);
  for (int i = 0; i < 3; i++)
    for (int j = 0; j < 3; j++)
      if (j < 3 - i && dep[j] > dep[j+1]) {
        float td = dep[j]; dep[j] = dep[j+1]; dep[j+1] = td;
        vec4 tc = col[j]; col[j] = col[j+1]; col[j+1] = tc;
      }
  vec4 acc = vec4(0.0);
  for (int i = 0; i < 4; i++) acc += (1.0 - acc.a) * col[i];
  return acc;
}
vec4 glowAt(vec2 pu, float halfH, int base){
  vec4 sum = vec4(0.0);
  float gH = min(halfH, 288.0);
  float dy = min(abs((gH - 11.0) - pu.y), abs(pu.y + (gH - 12.0)));
  if (dy > 42.0) return sum;
  for (int i = 0; i < 4; i++){
    vec3 sh = uGlowShape[base + i];
    if (sh.z <= 0.0) continue;
    float E = exp(-pow(abs(pu.x - sh.x) / sh.y, 4.0));
    if (E < 0.002) continue;
    float v = exp(-pow(dy / (18.5 * (0.45 + 0.55 * sqrt(E))), 3.0));
    float w = sh.z * E * v;
    sum += vec4(uGlowCol[base + i] * w, w);
  }
  return sum;
}
vec3 stage(vec2 pu, float halfH, int base){
  vec4 g = glowAt(pu, halfH, base);
  if (g.a <= 0.0) return uBg;
  float I = clamp(g.a, 0.0, 1.0);
  vec3 col = g.rgb / max(0.0001, g.a);
  return mix(uBg, col, I * 0.42);
}
vec3 render(vec2 pu, float halfH, int base){
  float au = min(abs(pu.x), 360.0);
  float px = 1.0 / uUnit;
  vec3 bg = stage(pu, halfH, base);
  if (au < 236.0 || uWarp <= 0.0) {
    vec4 c = scene(pu, px, px, base);
    return c.rgb + (1.0 - c.a) * bg;
  }
  float e = 0.064 * uWarp * smoothstep(275.0, 360.0, au);
  float S0 = lensS(au);
  float sg = pu.x < 0.0 ? -1.0 : 1.0;
  float blur = 1.0 + 30.0 * pow(smoothstep(240.0, 340.0, au), 1.5) * uWarp;
  float fyb = 1.0 + 15.0 * smoothstep(280.0, 352.0, au) * uWarp;
  float gain = 1.0 + 0.14 * smoothstep(285.0, 350.0, au) * uWarp;
  vec3 acc;
  for (int ch = 0; ch < 3; ch++){
    float off = uWarp * (ch == 0 ? -18.5 : (ch == 1 ? 0.0 : 11.2));
    float h = lensH(au) + off * smoothstep(289.8, 344.9, au);
    float h0 = lensH(au - 0.5) + off * smoothstep(289.8, 344.9, au - 0.5);
    float h1 = lensH(au + 0.5) + off * smoothstep(289.8, 344.9, au + 0.5);
    float fx = px * max(abs(h1 - h0), 0.02) * blur;
    float S = S0 * (ch == 0 ? 1.0 + e : (ch == 1 ? 1.0 : 1.0 - e));
    vec4 c = scene(vec2(sg * h, pu.y / S), fx, px / S * fyb, base);
    c.rgb = min(c.rgb * gain, vec3(c.a));
    acc[ch] = (c.rgb + (1.0 - c.a) * bg)[ch];
  }
  return acc;
}
void main(){
  vec2 fc = gl_FragCoord.xy;
  vec2 pu = (fc - 0.5 * uRes) / uUnit;
  float halfH = 0.5 * uRes.y / uUnit;
  vec3 col = render(pu, halfH, 0);
  if (uMix > 0.0) col = mix(col, render(pu, halfH, 4), uMix);
  outColor = vec4(col, 1.0);
}`;

let cachedSoftwareGl = null;

function isSoftwareWebGL() {
  if (cachedSoftwareGl !== null) return cachedSoftwareGl;
  try {
    const probe = document.createElement('canvas');
    probe.width = 2;
    probe.height = 2;
    const gl = probe.getContext('webgl2');
    if (!gl) {
      cachedSoftwareGl = true;
      return true;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (!ext) {
      cachedSoftwareGl = false;
      return false;
    }
    const renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
    cachedSoftwareGl = /SwiftShader|llvmpipe|Software|Mesa OffScreen|Basic Render/i.test(renderer);
    return cachedSoftwareGl;
  } catch {
    cachedSoftwareGl = true;
    return true;
  }
}

function createGL(canvas) {
  // Probe on a separate canvas FIRST so we never lock the main canvas to WebGL2 before 2D fallback!
  if (isSoftwareWebGL()) return null;
  const gl = canvas.getContext('webgl2', {
    antialias: false,
    alpha: false,
    premultipliedAlpha: false,
    preserveDrawingBuffer: true,
  });
  if (!gl) return null;
  const sh = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) return null;
    return s;
  };
  const vs = sh(gl.VERTEX_SHADER, VERT);
  const fs = sh(gl.FRAGMENT_SHADER, FRAG);
  if (!vs || !fs) return null;
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.bindAttribLocation(prog, 0, 'aPos');
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const tex = gl.createTexture();
  const loc = {};
  for (const n of ['uTex', 'uRes', 'uUnit', 'uPose', 'uGlowCol', 'uGlowShape', 'uBg', 'uWarp', 'uMix']) {
    loc[n] = gl.getUniformLocation(prog, n);
  }
  return { gl, prog, tex, loc, layers: 0, texW: 0 };
}

function uploadCards(st, canvases) {
  const { gl, tex } = st;
  const w = canvases[0].width;
  const h = canvases[0].height;
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
  gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, w, h, canvases.length, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  canvases.forEach((cv, i) => {
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, w, h, 1, gl.RGBA, gl.UNSIGNED_BYTE, cv);
  });
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  st.layers = canvases.length;
  st.texW = w;
}

function drawFallback(ctx, w, h, unit, poses, canvases, bg, glows) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const gH = Math.min(h / 2 / unit, 288);
  for (const p of poses) {
    if (p.layer < 0) continue;
    const [mu, r, amp] = glowShape(p.pose);
    const a = Math.min(1, amp) * 0.45;
    if (a < 0.01) continue;
    const rx = r * 1.35 * unit;
    const col = glows[p.layer] || [226, 192, 124];
    const rgb = `${col[0]}, ${col[1]}, ${col[2]}`;
    for (const yy of [h / 2 - (gH - 11) * unit, h / 2 + (gH - 12) * unit]) {
      ctx.save();
      ctx.translate(w / 2 + mu * unit, yy);
      ctx.scale(1, Math.max(0.05, (20 * unit) / Math.max(1, rx)));
      const rg = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      rg.addColorStop(0, `rgba(${rgb}, ${a})`);
      rg.addColorStop(0.55, `rgba(${rgb}, ${a * 0.45})`);
      rg.addColorStop(1, `rgba(${rgb}, 0)`);
      ctx.fillStyle = rg;
      ctx.fillRect(-rx, -rx, rx * 2, rx * 2);
      ctx.restore();
    }
  }

  const proj = (X, Zb, Y) => {
    const D = FOCAL + Zb;
    return [w / 2 + ((X * FOCAL) / D) * unit, h / 2 - ((Y * FOCAL) / D) * unit];
  };
  const items = poses
    .filter((p) => p.layer >= 0)
    .map((p) => ({ ...p, depth: p.pose[1] }))
    .sort((a, b) => b.depth - a.depth);
  const strips = 24;
  const eps = 1.5 / Math.max(unit, 0.25);
  const half = CW / 2;
  const edgeY = (sv) => {
    const dx = Math.abs(sv) - (half - CR);
    if (dx <= 0) return CH / 2;
    return CH / 2 - CR + Math.sqrt(Math.max(0, CR * CR - Math.min(dx, CR) ** 2));
  };

  for (const it of items) {
    const [cx, zb, psi] = it.pose;
    const cv = canvases[it.layer];
    if (!cv) continue;
    const tpu = cv.width / CW;
    const cs = Math.cos(psi);
    const sn = Math.sin(psi);
    const at = (sv, y) => proj(cx + sv * cs, zb + sv * sn, y);
    for (let i = 0; i < strips; i += 1) {
      const s0 = -half + (CW * i) / strips - (i > 0 ? eps : 0);
      const s1 = -half + (CW * (i + 1)) / strips + (i < strips - 1 ? eps : 0);
      if (FOCAL + zb + s0 * sn < 10 || FOCAL + zb + s1 * sn < 10) continue;
      const n = Math.abs(s0) > half - CR - 1 || Math.abs(s1) > half - CR - 1 ? 5 : 1;
      ctx.save();
      ctx.beginPath();
      for (let k = 0; k <= n; k += 1) {
        const sv = Math.max(-half, Math.min(half, s0 + ((s1 - s0) * k) / n));
        const pt = at(sv, edgeY(sv));
        if (k === 0) ctx.moveTo(pt[0], pt[1]);
        else ctx.lineTo(pt[0], pt[1]);
      }
      for (let k = n; k >= 0; k -= 1) {
        const sv = Math.max(-half, Math.min(half, s0 + ((s1 - s0) * k) / n));
        const pt = at(sv, -edgeY(sv));
        ctx.lineTo(pt[0], pt[1]);
      }
      ctx.closePath();
      ctx.clip();
      const sm = (s0 + s1) / 2;
      const tl = at(s0, CH / 2);
      const tr = at(s1, CH / 2);
      const mt = at(sm, CH / 2);
      const mb = at(sm, -CH / 2);
      const sx0 = (s0 + half) * tpu;
      const sw = (s1 - s0) * tpu;
      const ov = 1.025;
      const a = (tr[0] - tl[0]) / sw;
      const b = (tr[1] - tl[1]) / sw;
      const c = ((mb[0] - mt[0]) / cv.height) * ov;
      const d = ((mb[1] - mt[1]) / cv.height) * ov;
      const smx = (sm + half) * tpu;
      const ox = (mt[0] + mb[0]) / 2 - a * smx - c * (cv.height / 2);
      const oy = (mt[1] + mb[1]) / 2 - b * smx - d * (cv.height / 2);
      ctx.setTransform(a, b, c, d, ox, oy);
      const x0 = Math.max(0, sx0 - 1);
      const x1 = Math.min(cv.width, sx0 + sw + 1);
      ctx.drawImage(cv, x0, 0, x1 - x0, cv.height, x0, 0, x1 - x0, cv.height);
      ctx.restore();
    }
  }
}

const mod = (a, n) => ((a % n) + n) % n;
const activeCarousels = new WeakMap();

export function unmountWarpCarousel(container) {
  const dispose = activeCarousels.get(container);
  if (dispose) {
    dispose();
    activeCarousels.delete(container);
  }
}

export function mountWarpCarousel(container, options = {}) {
  if (!container || typeof window === 'undefined') return () => {};
  unmountWarpCarousel(container);

  const srcCards = Array.isArray(options.cards) && options.cards.length ? options.cards : [];
  if (!srcCards.length) return () => {};

  const list = [];
  while (list.length < 4) list.push(...srcCards);
  const N = list.length;
  const realCount = srcCards.length;
  const background = options.background || '#040917';
  const warpStrength = options.warp ?? 0.9;
  const autoplay = options.autoplay ?? true;
  const interval = Math.max(1.2, Number(options.interval) || 3.8);
  const step = Math.max(1, Math.round(Number(options.step) || 1));
  const font = options.font || DEFAULT_FONT;

  let canvas = container.querySelector('canvas.warp-carousel-canvas');
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.className = 'warp-carousel-canvas';
    container.prepend(canvas);
  }

  let gls = createGL(canvas);
  let ctx2d = null;
  if (!gls) {
    ctx2d = canvas.getContext('2d');
    if (!ctx2d) {
      // Fresh canvas if an earlier mount locked the old canvas context
      const fresh = document.createElement('canvas');
      fresh.className = 'warp-carousel-canvas';
      canvas.replaceWith(fresh);
      canvas = fresh;
      ctx2d = canvas.getContext('2d');
    }
  }
  if (!gls && !ctx2d) return () => {};

  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const texW = gls ? 384 : 320;
  const texH = Math.round((texW * CH) / CW);

  const cardCanvases = list.map((card) => {
    const cv = document.createElement('canvas');
    cv.width = texW;
    cv.height = texH;
    paintCard(cv, card, font);
    return cv;
  });
  const cardGlows = list.map((card) => parseColor(card.glow || '#1d4ed8'));
  const bgCol = parseColor(background);

  if (gls) uploadCards(gls, cardCanvases);

  const state = {
    P: 0,
    from: 0,
    to: 0,
    t0: performance.now() / 1000,
    n: STEP_FRAMES,
    v: 0,
    mode: 'rest',
    nextAuto: performance.now() / 1000 + interval,
    dragX: 0,
    dragP: 0,
    downX: 0,
    moved: false,
    visible: true,
    raf: 0,
    disposed: false,
  };

  let cw = 1;
  let ch = 1;
  let unit = 1;

  const resize = () => {
    const rect = container.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, gls ? 1.5 : 1.5);
    cw = Math.max(1, Math.round(rect.width * dpr));
    ch = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    unit = Math.min(cw / 500, ch / 340);
  };

  const buildPoses = (P) => {
    const center = Math.round(P);
    const out = [];
    for (let d = -1; d <= 2; d += 1) {
      const idx = center + d;
      const q = idx - P;
      const layer = mod(idx, N);
      out.push({ pose: poseAt(q), layer });
    }
    return out;
  };

  const draw = () => {
    if (state.disposed) return;
    const poses = buildPoses(state.P);
    if (gls) {
      const { gl, prog, tex, loc } = gls;
      gl.viewport(0, 0, cw, ch);
      gl.useProgram(prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
      gl.uniform1i(loc.uTex, 0);
      gl.uniform2f(loc.uRes, cw, ch);
      gl.uniform1f(loc.uUnit, unit);
      gl.uniform3f(loc.uBg, bgCol[0] / 255, bgCol[1] / 255, bgCol[2] / 255);
      gl.uniform1f(loc.uWarp, warpStrength);
      gl.uniform1f(loc.uMix, 0);

      const poseArr = new Float32Array(8 * 4).fill(-1);
      const glowArr = new Float32Array(8 * 3);
      const shapeArr = new Float32Array(8 * 3);
      poses.forEach((p, i) => {
        poseArr[i * 4] = p.pose[0];
        poseArr[i * 4 + 1] = p.pose[1];
        poseArr[i * 4 + 2] = p.pose[2];
        poseArr[i * 4 + 3] = p.layer;
        const gc = cardGlows[p.layer] || [29, 78, 216];
        glowArr[i * 3] = gc[0] / 255;
        glowArr[i * 3 + 1] = gc[1] / 255;
        glowArr[i * 3 + 2] = gc[2] / 255;
        const sh = glowShape(p.pose);
        shapeArr[i * 3] = sh[0];
        shapeArr[i * 3 + 1] = sh[1];
        shapeArr[i * 3 + 2] = sh[2];
      });
      gl.uniform4fv(loc.uPose, poseArr);
      gl.uniform3fv(loc.uGlowCol, glowArr);
      gl.uniform3fv(loc.uGlowShape, shapeArr);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    } else if (ctx2d) {
      drawFallback(ctx2d, cw, ch, unit, poses, cardCanvases, background, cardGlows);
    }
    container.dataset.activeCard = String(mod(Math.round(state.P), realCount));
  };

  const spinTo = (delta) => {
    const now = performance.now() / 1000;
    const base = Math.round(state.P - DRIFT) + delta;
    state.from = state.P;
    state.to = base + DRIFT;
    state.t0 = now;
    state.n = STEP_FRAMES;
    state.mode = 'spin';
    state.nextAuto = now + interval;
    kick();
  };

  let lastFrameAt = 0;
  const tick = (ms) => {
    state.raf = 0;
    if (state.disposed || !state.visible) return;
    const now = ms / 1000;
    const dt = lastFrameAt ? Math.min(0.05, now - lastFrameAt) : 1 / 60;
    lastFrameAt = now;

    let keepGoing = false;
    if (state.mode === 'spin') {
      const frames = (now - state.t0) * 30;
      const frac = spinN(frames, state.n);
      state.P = state.from + (state.to - state.from) * frac;
      if (frames >= state.n) {
        state.P = Math.round(state.to);
        state.mode = 'rest';
      } else {
        keepGoing = true;
      }
    } else if (state.mode === 'spring') {
      const diff = state.to - state.P;
      state.v += (95 * diff - 16 * state.v) * dt;
      state.P += state.v * dt;
      if (Math.abs(diff) < 0.002 && Math.abs(state.v) < 0.01) {
        state.P = state.to;
        state.v = 0;
        state.mode = 'rest';
      } else {
        keepGoing = true;
      }
    } else if (state.mode === 'drag') {
      keepGoing = true;
    } else if (autoplay && !reduced && gls) {
      if (now >= state.nextAuto) {
        spinTo(step);
        keepGoing = true;
      } else {
        // Gentle idle tick check via timeout rather than busy 60fps loop
        setTimeout(() => {
          if (!state.disposed && state.visible && state.mode === 'rest') kick();
        }, Math.max(120, (state.nextAuto - now) * 1000));
      }
    }

    draw();
    if (keepGoing) {
      state.raf = requestAnimationFrame(tick);
    }
  };

  function kick() {
    if (state.raf || state.disposed || !state.visible) return;
    lastFrameAt = 0;
    state.raf = requestAnimationFrame(tick);
  }

  const onPointerDown = (e) => {
    if (e.button !== 0) return;
    state.mode = 'drag';
    state.downX = e.clientX;
    state.dragX = e.clientX;
    state.dragP = state.P;
    state.moved = false;
    kick();
  };

  const onPointerMove = (e) => {
    if (state.mode !== 'drag') return;
    const dx = e.clientX - state.downX;
    if (Math.abs(dx) > 6) state.moved = true;
    state.P = state.dragP - dx / Math.max(140, container.clientWidth * 0.44);
    state.dragX = e.clientX;
    draw();
  };

  const onPointerUp = () => {
    if (state.mode !== 'drag') return;
    state.to = Math.round(state.P);
    state.mode = 'spring';
    state.nextAuto = performance.now() / 1000 + interval;
    kick();
  };

  const onPrevClick = (e) => {
    e.stopPropagation();
    spinTo(-1);
  };
  const onNextClick = (e) => {
    e.stopPropagation();
    spinTo(1);
  };

  const prevBtn = container.querySelector('[data-warp-prev]');
  const nextBtn = container.querySelector('[data-warp-next]');
  prevBtn?.addEventListener('click', onPrevClick);
  nextBtn?.addEventListener('click', onNextClick);

  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pointerup', onPointerUp, { passive: true });

  let resizeObserver = null;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => {
      resize();
      draw();
    });
    resizeObserver.observe(container);
  }

  let visObserver = null;
  if (typeof IntersectionObserver !== 'undefined') {
    visObserver = new IntersectionObserver((entries) => {
      state.visible = entries.some((entry) => entry.isIntersecting);
      if (state.visible) {
        resize();
        draw();
        if (autoplay && gls && !reduced) kick();
      }
    });
    visObserver.observe(container);
  }

  resize();
  draw();
  if (autoplay && gls && !reduced) {
    state.nextAuto = performance.now() / 1000 + interval;
    kick();
  }

  const dispose = () => {
    state.disposed = true;
    cancelAnimationFrame(state.raf);
    resizeObserver?.disconnect();
    visObserver?.disconnect();
    prevBtn?.removeEventListener('click', onPrevClick);
    nextBtn?.removeEventListener('click', onNextClick);
    canvas.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    if (gls) {
      gls.gl.deleteTexture(gls.tex);
      gls.gl.deleteProgram(gls.prog);
      gls = null;
    }
  };

  activeCarousels.set(container, dispose);
  return dispose;
}

export function mountAllWarpCarousels(root = document) {
  if (!root) return [];
  const hosts = Array.from(root.querySelectorAll('[data-warp-carousel]'));
  return hosts.map((host) => {
    let cards = [];
    try {
      cards = JSON.parse(host.dataset.warpCards || '[]');
    } catch {
      cards = [];
    }
    return mountWarpCarousel(host, {
      cards,
      background: host.dataset.warpBg || '#040917',
      autoplay: host.dataset.warpAutoplay !== 'false',
      interval: Number(host.dataset.warpInterval) || 3.8,
      step: Number(host.dataset.warpStep) || 1,
    });
  });
}
