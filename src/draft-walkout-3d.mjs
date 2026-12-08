// FIFA 21 Cinematic 3D Stadium Tunnel Walkout Scene (Three.js — Pass 2 Polish)
// Ultra-fast consolidated Lambert/Basic pipeline (<500ms first frame on SwiftShader, ~3ms/frame),
// sculpted ribbed concrete club tunnel, metallic gunmetal blast doors, razor-crisp twin pyro
// floor flare fountains, sleek UEFA broadcast LED ribbon, and floodlit 3-tier stadium bowl.
import * as THREE from 'three';

export const DEFAULT_WALKOUT_TIMELINE_MS = Object.freeze({
  doors: 1450,
  flares: 2550,
  nation: 2850,
  position: 4150,
  club: 5450,
  reveal: 6800,
  settle: 9200,
});

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function clamp01(value) {
  return clamp(value, 0, 1);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / Math.max(1e-5, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function easeOutCubic(t) {
  const k = clamp01(t);
  return 1 - ((1 - k) ** 3);
}

function easeInOutCubic(t) {
  const k = clamp01(t);
  return k < 0.5 ? 4 * k * k * k : 1 - (((-2 * k + 2) ** 3) / 2);
}

function easeOutQuart(t) {
  const k = clamp01(t);
  return 1 - ((1 - k) ** 4);
}

function parseColorValue(value, fallbackHex = 0x38bdf8) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return new THREE.Color(value);
  }
  const str = String(value || '').trim();
  if (/^#?[0-9a-fA-F]{6}$/.test(str)) {
    const hex = str.startsWith('#') ? str.slice(1) : str;
    return new THREE.Color(Number.parseInt(hex, 16));
  }
  return new THREE.Color(fallbackHex);
}

function colorToCss(color, alpha = 1) {
  const r = Math.round(clamp01(color.r) * 255);
  const g = Math.round(clamp01(color.g) * 255);
  const b = Math.round(clamp01(color.b) * 255);
  if (alpha >= 0.999) return `rgb(${r},${g},${b})`;
  return `rgba(${r},${g},${b},${clamp01(alpha).toFixed(3)})`;
}

function createSeededRng(seed = 0x2026f1fa) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

function isSoftwareWebGLRenderer(renderer) {
  try {
    const gl = renderer.getContext();
    if (!gl) return false;
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(
      dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || '',
    ).toLowerCase();
    return /swiftshader|llvmpipe|softpipe|mesa offscreen|microsoft basic render|software/.test(name);
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ Procedural Baked Textures (Ultra-Fast) */

function createWetFloorTexture(clubPrimary, clubDeep, tierAccent) {
  const w = 256;
  const h = 256;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const rng = createSeededRng(104729);

  // Symmetrical brushed wet obsidian concrete runway
  const baseGrad = ctx.createLinearGradient(0, 0, w, 0);
  baseGrad.addColorStop(0.0, '#0a1222');
  baseGrad.addColorStop(0.2, '#132038');
  baseGrad.addColorStop(0.5, '#192946');
  baseGrad.addColorStop(0.8, '#132038');
  baseGrad.addColorStop(1.0, '#0a1222');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle symmetrical longitudinal wet club & gold sheen
  const sheen = ctx.createLinearGradient(0, 0, w, 0);
  sheen.addColorStop(0.0, 'rgba(0,0,0,0)');
  sheen.addColorStop(0.26, colorToCss(clubPrimary, 0.12));
  sheen.addColorStop(0.5, colorToCss(tierAccent, 0.1));
  sheen.addColorStop(0.74, colorToCss(clubPrimary, 0.12));
  sheen.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, w, h);

  // Mirrored damp puddle patches
  for (let i = 0; i < 14; i += 1) {
    const px = 28 + rng() * (w * 0.42);
    const py = rng() * h;
    const rad = 26 + rng() * 52;
    const bright = rng() > 0.45;
    for (const mx of [px, w - px]) {
      const grad = ctx.createRadialGradient(mx, py, 2, mx, py, rad);
      grad.addColorStop(0, bright ? colorToCss(clubDeep, 0.34) : 'rgba(4, 8, 16, 0.36)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(mx - rad, py - rad, rad * 2, rad * 2);
    }
  }

  // Longitudinal brushed wet-asphalt streaks
  for (let i = 0; i < 240; i += 1) {
    const x = rng() * w;
    const y = rng() * h;
    const len = 14 + rng() * 44;
    ctx.fillStyle = rng() > 0.48 ? 'rgba(185, 212, 250, 0.055)' : 'rgba(3, 6, 14, 0.18)';
    ctx.fillRect(x, y, 1.3, len);
  }

  // Architectural concrete expansion joints
  ctx.fillStyle = 'rgba(4, 8, 18, 0.65)';
  ctx.fillRect(0, 0, w, 2);
  ctx.fillRect(0, 128, w, 2);
  ctx.fillStyle = 'rgba(160, 192, 240, 0.1)';
  ctx.fillRect(0, 2, w, 1.5);
  ctx.fillRect(0, 130, w, 1.5);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 10);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createArchitecturalWallTexture(clubPrimary, clubDeep, tierAccent) {
  const w = 256;
  const h = 256;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const rng = createSeededRng(33921);

  // Sculpted slate-concrete wall bays with baked vertical cove illumination
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0.0, '#1f304f');
  bg.addColorStop(0.32, '#2d4268');
  bg.addColorStop(0.68, '#213352');
  bg.addColorStop(1.0, '#121d33');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const wash = ctx.createLinearGradient(0, 0, 0, h);
  wash.addColorStop(0.0, colorToCss(clubPrimary, 0.2));
  wash.addColorStop(0.45, colorToCss(clubDeep, 0.25));
  wash.addColorStop(0.85, colorToCss(clubPrimary, 0.14));
  wash.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, w, h);

  // Horizontal cast-concrete architectural formwork grooves
  for (let y = 0; y < h; y += 16) {
    const isMajor = y % 64 === 0;
    ctx.fillStyle = isMajor ? 'rgba(4, 8, 18, 0.78)' : 'rgba(6, 12, 24, 0.34)';
    ctx.fillRect(0, y, w, isMajor ? 3 : 1.5);
    ctx.fillStyle = isMajor ? 'rgba(185, 214, 255, 0.22)' : 'rgba(170, 200, 245, 0.08)';
    ctx.fillRect(0, y + (isMajor ? 3 : 1.5), w, 1.5);
  }

  // Recessed bay panel framing & anodized fastener rivets
  for (let x = 0; x < w; x += 128) {
    ctx.fillStyle = 'rgba(4, 8, 16, 0.85)';
    ctx.fillRect(x, 0, 5, h);
    ctx.fillStyle = 'rgba(180, 212, 255, 0.22)';
    ctx.fillRect(x + 5, 0, 2, h);

    ctx.fillStyle = 'rgba(12, 20, 38, 0.42)';
    ctx.fillRect(x + 14, 24, 100, h - 52);
    ctx.strokeStyle = 'rgba(175, 208, 255, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x + 14, 24, 100, h - 52);

    ctx.fillStyle = colorToCss(tierAccent, 0.32);
    ctx.fillRect(x + 16, Math.round(h * 0.56), 96, 2.5);

    for (let y = 38; y < h - 24; y += 54) {
      ctx.fillStyle = 'rgba(215, 232, 255, 0.34)';
      ctx.beginPath();
      ctx.arc(x + 10, y, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  for (let i = 0; i < 240; i += 1) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(215, 232, 255, 0.04)' : 'rgba(3, 6, 14, 0.08)';
    ctx.fillRect(rng() * w, rng() * h, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createBlastDoorTexture(clubPrimary, clubAccent, tierAccent) {
  const w = 256;
  const h = 512;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const rng = createSeededRng(77113);

  // Machined brushed titanium-gunmetal steel blast door leaf with baked sheen
  const plateGrad = ctx.createLinearGradient(0, 0, w, h);
  plateGrad.addColorStop(0.0, '#324566');
  plateGrad.addColorStop(0.35, '#465e85');
  plateGrad.addColorStop(0.68, '#2f4160');
  plateGrad.addColorStop(1.0, '#22314b');
  ctx.fillStyle = plateGrad;
  ctx.fillRect(0, 0, w, h);

  // Diagonal metallic sheen highlight across armor plate
  const gloss = ctx.createLinearGradient(0, 0, w, h * 0.65);
  gloss.addColorStop(0.0, 'rgba(255,255,255,0)');
  gloss.addColorStop(0.46, 'rgba(215,234,255,0.14)');
  gloss.addColorStop(0.54, 'rgba(255,255,255,0.03)');
  gloss.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = gloss;
  ctx.fillRect(0, 0, w, h);

  // Horizontal brushed steel grain
  for (let i = 0; i < 380; i += 1) {
    const x = rng() * w;
    const y = rng() * h;
    const len = 24 + rng() * 90;
    ctx.fillStyle = rng() > 0.45 ? 'rgba(225, 240, 255, 0.09)' : 'rgba(8, 14, 26, 0.14)';
    ctx.fillRect(x, y, len, 1.4);
  }

  // Outer raised armored perimeter flange + recessed bevel
  ctx.strokeStyle = 'rgba(220, 236, 255, 0.42)';
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 12, w - 20, h - 24);
  ctx.strokeStyle = 'rgba(8, 13, 24, 0.85)';
  ctx.lineWidth = 5;
  ctx.strokeRect(18, 22, w - 36, h - 44);

  // Upper & lower armored recessed bays with machined flutes
  for (const [ry, rh] of [[38, 120], [354, 120]]) {
    const bayGrad = ctx.createLinearGradient(0, ry, 0, ry + rh);
    bayGrad.addColorStop(0, '#1d2b44');
    bayGrad.addColorStop(0.5, '#2d4060');
    bayGrad.addColorStop(1, '#233450');
    ctx.fillStyle = bayGrad;
    ctx.fillRect(26, ry, w - 52, rh);
    ctx.strokeStyle = 'rgba(195, 220, 255, 0.3)';
    ctx.lineWidth = 2;
    ctx.strokeRect(26, ry, w - 52, rh);

    for (let fx = 40; fx < w - 36; fx += 18) {
      ctx.fillStyle = 'rgba(8, 13, 24, 0.36)';
      ctx.fillRect(fx, ry + 8, 5, rh - 16);
      ctx.fillStyle = 'rgba(210, 230, 255, 0.16)';
      ctx.fillRect(fx + 5, ry + 8, 2, rh - 16);
    }
  }

  // Center embossed diagonal architectural chevron armor band
  ctx.save();
  ctx.beginPath();
  ctx.rect(24, 180, w - 48, 152);
  ctx.clip();
  ctx.fillStyle = '#1b2942';
  ctx.fillRect(24, 180, w - 48, 152);
  for (let x = -96; x < w + 96; x += 28) {
    ctx.fillStyle = '#3b5278';
    ctx.beginPath();
    ctx.moveTo(x, 180);
    ctx.lineTo(x + 12, 180);
    ctx.lineTo(x - 18, 332);
    ctx.lineTo(x - 30, 332);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(225, 240, 255, 0.28)';
    ctx.beginPath();
    ctx.moveTo(x + 12, 180);
    ctx.lineTo(x + 14.5, 180);
    ctx.lineTo(x - 15.5, 332);
    ctx.lineTo(x - 18, 332);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Crisp luminous club-primary & tier-accent horizontal inlay rails
  ctx.fillStyle = colorToCss(clubPrimary, 0.92);
  ctx.fillRect(24, 173, w - 48, 6);
  ctx.fillStyle = colorToCss(tierAccent, 0.9);
  ctx.fillRect(24, 333, w - 48, 5);
  ctx.fillStyle = colorToCss(clubAccent, 0.65);
  ctx.fillRect(24, 253, w - 48, 4);

  // Perimeter machined rivets
  for (let ry = 36; ry <= h - 36; ry += 54) {
    for (const rx of [22, w - 22]) {
      ctx.fillStyle = 'rgba(7, 12, 22, 0.85)';
      ctx.beginPath();
      ctx.arc(rx, ry, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(225, 240, 255, 0.65)';
      ctx.beginPath();
      ctx.arc(rx - 0.8, ry - 0.8, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createPerimeterRibbonTexture(clubPrimary, clubSecondary, clubAccent, tierAccent) {
  // Sleek UEFA / EA Sports FC broadcast LED perimeter ribbon (correctly oriented for BackSide cylinder!)
  const w = 1024;
  const h = 128;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  // Deep luminous club-colored gradient wave bed
  const bg = ctx.createLinearGradient(0, 0, w, 0);
  bg.addColorStop(0.0, '#071022');
  bg.addColorStop(0.18, colorToCss(clubSecondary, 0.95));
  bg.addColorStop(0.45, colorToCss(clubPrimary, 0.88));
  bg.addColorStop(0.68, colorToCss(clubSecondary, 0.96));
  bg.addColorStop(0.88, colorToCss(clubPrimary, 0.78));
  bg.addColorStop(1.0, '#071022');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const vShade = ctx.createLinearGradient(0, 0, 0, h);
  vShade.addColorStop(0.0, 'rgba(3, 7, 16, 0.55)');
  vShade.addColorStop(0.35, 'rgba(3, 7, 16, 0.14)');
  vShade.addColorStop(0.65, 'rgba(3, 7, 16, 0.14)');
  vShade.addColorStop(1.0, 'rgba(3, 7, 16, 0.65)');
  ctx.fillStyle = vShade;
  ctx.fillRect(0, 0, w, h);

  // Luminous horizontal kinetic broadcast light ribbons
  ctx.save();
  ctx.lineWidth = 4;
  ctx.strokeStyle = colorToCss(clubAccent, 0.82);
  ctx.beginPath();
  for (let x = 0; x <= w; x += 16) {
    const y = h * 0.52 + Math.sin((x / w) * Math.PI * 4) * 20;
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  ctx.lineWidth = 2.5;
  ctx.strokeStyle = colorToCss(tierAccent, 0.72);
  ctx.beginPath();
  for (let x = 0; x <= w; x += 16) {
    const y = h * 0.48 + Math.cos((x / w) * Math.PI * 4 + 0.9) * 18;
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.restore();

  for (const cx of [140, 512, 884]) {
    const halo = ctx.createRadialGradient(cx, h * 0.5, 4, cx, h * 0.5, 110);
    halo.addColorStop(0, colorToCss(clubAccent, 0.44));
    halo.addColorStop(0.5, colorToCss(clubPrimary, 0.22));
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(cx - 110, 0, 220, h);
  }

  // Crisp broadcast wordmarks & metallic diamond dividers
  ctx.fillStyle = 'rgba(248, 250, 252, 0.9)';
  ctx.font = '800 34px "Satoshi", "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('SUPER LEAGUE', 256, h * 0.52);
  ctx.fillText('WALKOUT LIVE', 768, h * 0.52);

  for (const dx of [64, 448, 576, 960]) {
    ctx.fillStyle = colorToCss(tierAccent, 0.94);
    ctx.beginPath();
    ctx.moveTo(dx, h * 0.5 - 11);
    ctx.lineTo(dx + 11, h * 0.5);
    ctx.lineTo(dx, h * 0.5 + 11);
    ctx.lineTo(dx - 11, h * 0.5);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = colorToCss(clubAccent, 0.8);
    ctx.fillRect(dx - 38, h * 0.5 - 1.5, 22, 3);
    ctx.fillRect(dx + 16, h * 0.5 - 1.5, 22, 3);
  }

  ctx.fillStyle = colorToCss(tierAccent, 0.96);
  ctx.fillRect(0, 0, w, 5);
  ctx.fillStyle = colorToCss(clubAccent, 0.92);
  ctx.fillRect(0, h - 5, w, 5);

  ctx.fillStyle = 'rgba(2, 6, 16, 0.22)';
  for (let y = 0; y < h; y += 4) {
    ctx.fillRect(0, y, w, 1.3);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  // Negative X repeat un-mirrors text when viewed on the inside (BackSide) of the stadium cylinder!
  tex.repeat.set(-3.5, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createTierSeatingTexture(clubPrimary, clubAccent, tierAccent) {
  const w = 512;
  const h = 192;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const rng = createSeededRng(55891);

  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0.0, '#122140');
  bg.addColorStop(0.55, '#192d54');
  bg.addColorStop(1.0, '#0e1a33');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const rows = 12;
  const rowH = h / rows;
  for (let r = 0; r < rows; r += 1) {
    const y = r * rowH;
    ctx.fillStyle = 'rgba(140, 178, 240, 0.2)';
    ctx.fillRect(0, y, w, 2);
    ctx.fillStyle = 'rgba(4, 9, 20, 0.65)';
    ctx.fillRect(0, y + rowH - 2.5, w, 2.5);

    for (let x = 2; x < w; x += 8) {
      const pick = rng();
      if (pick < 0.13) {
        ctx.fillStyle = colorToCss(clubPrimary, 0.65);
      } else if (pick < 0.18) {
        ctx.fillStyle = colorToCss(clubAccent, 0.5);
      } else if (pick < 0.21) {
        ctx.fillStyle = colorToCss(tierAccent, 0.4);
      } else {
        const lum = 28 + Math.floor(rng() * 32);
        ctx.fillStyle = `rgb(${lum},${lum + 11},${lum + 30})`;
      }
      const headH = rowH * (0.45 + rng() * 0.25);
      ctx.fillRect(x, y + rowH - headH - 2, 5.5, headH);
    }
  }

  // Stadium concrete stair aisles & recessed vomitories
  for (let x = 64; x < w; x += 128) {
    ctx.fillStyle = '#070e1d';
    ctx.fillRect(x - 6, 0, 12, h);
    ctx.fillStyle = 'rgba(220, 236, 255, 0.36)';
    for (let sy = 6; sy < h; sy += 16) {
      ctx.fillRect(x - 5, sy, 2, 4.5);
      ctx.fillRect(x + 3, sy, 2, 4.5);
    }
    ctx.fillStyle = '#040814';
    ctx.fillRect(x - 14, Math.round(h * 0.42), 28, 28);
    ctx.fillStyle = colorToCss(clubAccent, 0.42);
    ctx.fillRect(x - 14, Math.round(h * 0.42), 28, 2.5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(6, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createNightPitchTexture() {
  const w = 128;
  const h = 128;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#061914';
  ctx.fillRect(0, 0, w, h);
  const stripes = 10;
  const stripeH = h / stripes;
  for (let i = 0; i < stripes; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? '#09231b' : '#051712';
    ctx.fillRect(0, i * stripeH, w, stripeH);
  }

  ctx.strokeStyle = 'rgba(220, 240, 235, 0.18)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(10, 10, w - 20, h - 20);
  ctx.beginPath();
  ctx.moveTo(10, h * 0.5);
  ctx.lineTo(w - 10, h * 0.5);
  ctx.stroke();

  const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, 16, w * 0.5, h * 0.5, w * 0.52);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(2,6,18,0.88)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createFeatheredBeamTexture() {
  // Fast 64x128 Gaussian-feathered volumetric light shaft (bilinear-filtered silky smooth!)
  const w = 64;
  const h = 128;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(w, h);
  const data = img.data;

  for (let y = 0; y < h; y += 1) {
    const v = y / (h - 1);
    const topFade = smoothstep(0.0, 0.08, v);
    const lenFade = (1 - smoothstep(0.08, 1.0, v)) ** 1.18;
    const vert = topFade * lenFade;

    for (let x = 0; x < w; x += 1) {
      const u = x / (w - 1);
      const dist = Math.abs(u - 0.5) * 2;
      const sigma = lerp(0.34, 0.48, v);
      const gauss = Math.exp(-((dist / sigma) ** 2) * 1.55);
      const edgeKill = 1 - smoothstep(0.64, 0.98, dist);
      const wisp = 0.9 + 0.1 * Math.sin(u * 18.0 + v * 4.5);
      const alpha = clamp01(vert * gauss * edgeKill * wisp);

      const idx = (y * w + x) * 4;
      data[idx] = 255;
      data[idx + 1] = 255;
      data[idx + 2] = 255;
      data[idx + 3] = Math.round(alpha * 255);
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function createPyroPlumeTexture() {
  // Delicate glittering cold-spark fountain plume (fine golden filament streaks, NOT a solid white blob!)
  const w = 128;
  const h = 256;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const rng = createSeededRng(88421);

  // Controlled warm incandescent nozzle core at bottom center
  const coreGrad = ctx.createRadialGradient(w * 0.5, h * 0.9, 1, w * 0.5, h * 0.78, h * 0.34);
  coreGrad.addColorStop(0.0, 'rgba(255,255,245,0.95)');
  coreGrad.addColorStop(0.22, 'rgba(255,226,145,0.52)');
  coreGrad.addColorStop(0.58, 'rgba(255,175,65,0.12)');
  coreGrad.addColorStop(1.0, 'rgba(0,0,0,0.0)');
  ctx.fillStyle = coreGrad;
  ctx.fillRect(0, 0, w, h);

  // Fine razor-sharp upward cold-spark spray trajectories
  for (let i = 0; i < 82; i += 1) {
    const spread = (rng() - 0.5) * 1.18;
    const len = h * (0.24 + rng() * 0.68);
    const x0 = w * 0.5 + (rng() - 0.5) * 8;
    const y0 = h - 4 - rng() * 14;
    const x1 = x0 + spread * (w * 0.44);
    const y1 = Math.max(8, y0 - len);
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0.0, 'rgba(255,252,235,0.85)');
    g.addColorStop(0.35, 'rgba(255,220,125,0.5)');
    g.addColorStop(0.75, 'rgba(255,170,60,0.18)');
    g.addColorStop(1.0, 'rgba(255,140,40,0.0)');
    ctx.strokeStyle = g;
    ctx.lineWidth = 0.8 + rng() * 1.4;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(lerp(x0, x1, 0.42), lerp(y0, y1, 0.6), x1, y1);
    ctx.stroke();

    // Crisp bright spark tip dot at the end of trajectory
    ctx.fillStyle = 'rgba(255,248,220,0.75)';
    ctx.beginPath();
    ctx.arc(x1, y1, 1.1 + rng() * 1.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // Smooth oval radial feather mask so plane borders never show
  ctx.globalCompositeOperation = 'destination-in';
  const mask = ctx.createRadialGradient(w * 0.5, h * 0.64, 8, w * 0.5, h * 0.64, w * 0.5);
  mask.addColorStop(0.0, 'rgba(255,255,255,1)');
  mask.addColorStop(0.68, 'rgba(255,255,255,0.8)');
  mask.addColorStop(1.0, 'rgba(255,255,255,0)');
  ctx.fillStyle = mask;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function createCrispSparkTexture() {
  // Razor-sharp incandescent spark star core (NOT a giant fuzzy bokeh ball!)
  const size = 64;
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d');

  // Tight glowing molten core
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 26);
  grad.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  grad.addColorStop(0.14, 'rgba(255,250,225,0.92)');
  grad.addColorStop(0.32, 'rgba(255,215,120,0.36)');
  grad.addColorStop(0.6, 'rgba(255,170,60,0.08)');
  grad.addColorStop(1.0, 'rgba(0,0,0,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle crisp 4-point spark glint cross
  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  ctx.fillRect(31, 14, 2, 36);
  ctx.fillRect(14, 31, 36, 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function createSoftHaloTexture() {
  const size = 64;
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0.0, 'rgba(255,255,255,0.85)');
  grad.addColorStop(0.3, 'rgba(255,255,255,0.4)');
  grad.addColorStop(0.65, 'rgba(255,255,255,0.1)');
  grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function createAnamorphicFlareTexture() {
  const w = 128;
  const h = 64;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  const core = ctx.createRadialGradient(64, 32, 0, 64, 32, 24);
  core.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  core.addColorStop(0.24, 'rgba(235,246,255,0.75)');
  core.addColorStop(0.6, 'rgba(180,220,255,0.18)');
  core.addColorStop(1.0, 'rgba(0,0,0,0.0)');
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, w, h);

  const streak = ctx.createLinearGradient(0, 32, w, 32);
  streak.addColorStop(0.0, 'rgba(180,220,255,0)');
  streak.addColorStop(0.3, 'rgba(215,238,255,0.28)');
  streak.addColorStop(0.5, 'rgba(255,255,255,0.95)');
  streak.addColorStop(0.7, 'rgba(215,238,255,0.28)');
  streak.addColorStop(1.0, 'rgba(180,220,255,0)');
  ctx.fillStyle = streak;
  ctx.fillRect(0, 29, w, 6);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function createSkyBackdropTexture(clubDeep) {
  const w = 32;
  const h = 128;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, '#020612');
  grad.addColorStop(0.45, '#040c21');
  grad.addColorStop(0.72, colorToCss(clubDeep.clone().lerp(new THREE.Color(0x0b1c3d), 0.55), 1));
  grad.addColorStop(0.9, '#061129');
  grad.addColorStop(1.0, '#020612');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/* ------------------------------------------------------------------ Geometry Helpers */

function createTaperedBeamGeometry(topWidth, bottomWidth, height) {
  const geom = new THREE.BufferGeometry();
  const hwTop = topWidth * 0.5;
  const hwBot = bottomWidth * 0.5;
  const positions = new Float32Array([
    -hwTop, 0, 0,
     hwTop, 0, 0,
    -hwBot, -height, 0,
     hwBot, -height, 0,
  ]);
  const uvs = new Float32Array([
    0, 1,
    1, 1,
    0, 0,
    1, 0,
  ]);
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geom.setIndex([0, 2, 1, 1, 2, 3]);
  geom.computeVertexNormals();
  return geom;
}

/* ------------------------------------------------------------------ Main Scene Factory */

export function createWalkout3DScene(mountEl, {
  tier = {},
  clubTheme = {},
  isPickOne = false,
  timelineMs = DEFAULT_WALKOUT_TIMELINE_MS,
} = {}) {
  if (!mountEl || typeof document === 'undefined') return null;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
  } catch {
    return null;
  }

  const isSoftware = isSoftwareWebGLRenderer(renderer);

  const T = {
    ...DEFAULT_WALKOUT_TIMELINE_MS,
    ...(timelineMs && typeof timelineMs === 'object' ? timelineMs : {}),
  };
  const doorsSec = T.doors / 1000;
  const flaresSec = T.flares / 1000;
  const nationSec = T.nation / 1000;
  const posSec = T.position / 1000;
  const clubSec = T.club / 1000;
  const revealSec = T.reveal / 1000;
  const settleSec = T.settle / 1000;

  const isFranchise = Boolean(isPickOne || tier?.id === 'franchise-pick1');
  const isWonderkid = tier?.id === 'wonderkid';
  const tierIntensity = clamp(Number(tier?.intensity) || (isFranchise ? 1.08 : 0.94), 0.72, 1.25);

  const accentColor = parseColorValue(tier?.accentHex ?? tier?.accent, 0xf5d061);
  const secondaryColor = parseColorValue(tier?.secondaryHex ?? tier?.secondary, 0x38bdf8);
  const flareLeftColor = parseColorValue(tier?.flareLeftHex, accentColor.getHex());
  const flareRightColor = parseColorValue(tier?.flareRightHex, secondaryColor.getHex());

  const themeObj = typeof clubTheme === 'string'
    ? { primary: clubTheme, accent: clubTheme }
    : (clubTheme || {});
  const clubPrimary = parseColorValue(themeObj.primary, 0x2563eb);
  const clubSecondary = parseColorValue(themeObj.secondary, 0x0e1f47);
  const clubAccent = parseColorValue(themeObj.accent, accentColor.getHex());
  const clubDeep = parseColorValue(themeObj.deep, 0x0a1936);
  const clubPeak = parseColorValue(themeObj.peak, 0xf8fafc);

  const disposables = [];
  const track = (obj) => {
    if (obj) disposables.push(obj);
    return obj;
  };

  const width = mountEl.clientWidth || globalThis.innerWidth || 1440;
  const height = mountEl.clientHeight || globalThis.innerHeight || 900;
  renderer.setPixelRatio(isSoftware ? 1 : Math.min(1.75, globalThis.devicePixelRatio || 1));
  renderer.setSize(width, height);
  renderer.setClearColor(0x020612, 1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  mountEl.innerHTML = '';
  mountEl.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x020612);
  scene.fog = new THREE.FogExp2(0x030816, 0.0066);

  const camera = new THREE.PerspectiveCamera(53, width / Math.max(1, height), 0.1, 185);
  camera.position.set(0, 0.36, 14.2);
  camera.lookAt(0, 0.44, -34);

  // Ultra-fast procedural textures
  const floorTex = track(createWetFloorTexture(clubPrimary, clubDeep, accentColor));
  const wallTex = track(createArchitecturalWallTexture(clubPrimary, clubDeep, accentColor));
  const doorTex = track(createBlastDoorTexture(clubPrimary, clubAccent, accentColor));
  const ribbonTex = track(createPerimeterRibbonTexture(clubPrimary, clubSecondary, clubAccent, accentColor));
  const tierSeatTex = track(createTierSeatingTexture(clubPrimary, clubAccent, accentColor));
  const pitchTex = track(createNightPitchTexture());
  const beamTex = track(createFeatheredBeamTexture());
  const pyroPlumeTex = track(createPyroPlumeTexture());
  const sparkTex = track(createCrispSparkTexture());
  const softHaloTex = track(createSoftHaloTexture());
  const anamorphicTex = track(createAnamorphicFlareTexture());
  const skyTex = track(createSkyBackdropTexture(clubDeep));

  /* ------------------------------------------------------------------ Ultra-Fast Symmetric Lighting Rig (3 Lights!) */
  const hemiLight = new THREE.HemisphereLight(0x7ca2e0, 0x162440, 1.55);
  scene.add(hemiLight);

  // Strictly centered overhead key (100% symmetrical, zero right-floor specular smear!)
  const stadiumKeyLight = new THREE.DirectionalLight(0xfff5e4, 1.25);
  stadiumKeyLight.position.set(0, 28, -14);
  scene.add(stadiumKeyLight);

  // Traveling tunnel-to-stage hero accent light (centered on x = 0)
  const heroFollowLight = new THREE.PointLight(accentColor.getHex(), 3.2, 34, 1.35);
  heroFollowLight.position.set(0, 2.5, 6);
  scene.add(heroFollowLight);

  /* ------------------------------------------------------------------ Consolidated Lambert Shaders (Only 2 Lit Permutations!) */
  const tunnelFloorMat = track(new THREE.MeshLambertMaterial({
    map: floorTex,
    emissive: 0x091224,
    emissiveIntensity: 0.42,
  }));

  const apronMat = track(new THREE.MeshLambertMaterial({
    color: 0x101c34,
    map: floorTex,
    emissive: 0x071022,
    emissiveIntensity: 0.35,
  }));

  const pitchMat = track(new THREE.MeshLambertMaterial({
    map: pitchTex,
    emissive: 0x061611,
    emissiveIntensity: 0.45,
  }));

  const tunnelWallMat = track(new THREE.MeshLambertMaterial({
    map: wallTex,
    emissive: 0x1a2c4d,
    emissiveIntensity: 0.68,
  }));

  const doorSteelMat = track(new THREE.MeshLambertMaterial({
    map: doorTex,
    emissive: 0x1a2a45,
    emissiveIntensity: 0.52,
  }));

  const tierSeatMat = track(new THREE.MeshLambertMaterial({
    map: tierSeatTex,
    emissive: 0x15274a,
    emissiveIntensity: 0.65,
    side: THREE.BackSide,
  }));

  const structuralMetalMat = track(new THREE.MeshLambertMaterial({
    color: 0x2b3e5e,
    emissive: 0x111d33,
    emissiveIntensity: 0.58,
  }));

  const darkSteelMat = track(new THREE.MeshLambertMaterial({
    color: 0x1b2942,
    emissive: 0x0c1528,
    emissiveIntensity: 0.52,
  }));

  const brushedTrimMat = track(new THREE.MeshLambertMaterial({
    color: 0x42597e,
    emissive: 0x1b2b47,
    emissiveIntensity: 0.62,
  }));

  /* ------------------------------------------------------------------ 1. Night Sky Dome */
  const skyDomeGeo = track(new THREE.SphereGeometry(135, 24, 14));
  const skyDomeMat = track(new THREE.MeshBasicMaterial({
    map: skyTex,
    side: THREE.BackSide,
    fog: false,
    depthWrite: false,
  }));
  const skyDome = new THREE.Mesh(skyDomeGeo, skyDomeMat);
  skyDome.position.set(0, 4, -30);
  scene.add(skyDome);

  /* ------------------------------------------------------------------ 2. Tunnel Floor & Architectural Corridor (z = 16 -> -20.5) */
  const tunnelFloorGeo = track(new THREE.PlaneGeometry(10.8, 39.5));
  const tunnelFloor = new THREE.Mesh(tunnelFloorGeo, tunnelFloorMat);
  tunnelFloor.rotation.x = -Math.PI / 2;
  tunnelFloor.position.set(0, -2.0, -1.5);
  scene.add(tunnelFloor);

  const apronGeo = track(new THREE.PlaneGeometry(96, 26));
  const apronMesh = new THREE.Mesh(apronGeo, apronMat);
  apronMesh.rotation.x = -Math.PI / 2;
  apronMesh.position.set(0, -2.01, -33.2);
  scene.add(apronMesh);

  const pitchGeo = track(new THREE.PlaneGeometry(110, 60));
  const pitchMesh = new THREE.Mesh(pitchGeo, pitchMat);
  pitchMesh.rotation.x = -Math.PI / 2;
  pitchMesh.position.set(0, -2.04, -71.0);
  scene.add(pitchMesh);

  const sideWallGeo = track(new THREE.BoxGeometry(0.4, 6.4, 37.5));
  const leftOuterWall = new THREE.Mesh(sideWallGeo, tunnelWallMat);
  leftOuterWall.position.set(-5.05, 1.2, -2.0);
  const rightOuterWall = new THREE.Mesh(sideWallGeo, tunnelWallMat);
  rightOuterWall.position.set(5.05, 1.2, -2.0);
  scene.add(leftOuterWall, rightOuterWall);

  const ceilingDeckGeo = track(new THREE.BoxGeometry(10.6, 0.35, 37.5));
  const ceilingDeck = new THREE.Mesh(ceilingDeckGeo, darkSteelMat);
  ceilingDeck.position.set(0, 4.45, -2.0);
  scene.add(ceilingDeck);

  // Lower baseboard curbs + continuous club LED floor-edge strips + soft reflections
  const curbGeo = track(new THREE.BoxGeometry(0.48, 0.52, 37.2));
  const leftCurb = new THREE.Mesh(curbGeo, structuralMetalMat);
  leftCurb.position.set(-4.62, -1.74, -2.0);
  const rightCurb = new THREE.Mesh(curbGeo, structuralMetalMat);
  rightCurb.position.set(4.62, -1.74, -2.0);
  scene.add(leftCurb, rightCurb);

  const baseLedGeo = track(new THREE.BoxGeometry(0.06, 0.065, 36.8));
  const baseLedMat = track(new THREE.MeshBasicMaterial({
    color: clubPrimary,
    transparent: true,
    opacity: 0.9,
  }));
  const sideReflGeo = track(new THREE.PlaneGeometry(1.25, 36.6));
  const sideReflMat = track(new THREE.MeshBasicMaterial({
    map: softHaloTex,
    color: clubPrimary,
    transparent: true,
    opacity: 0.24,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  for (const bx of [-4.36, 4.36]) {
    const strip = new THREE.Mesh(baseLedGeo, baseLedMat);
    strip.position.set(bx, -1.5, -2.0);
    scene.add(strip);

    const refl = new THREE.Mesh(sideReflGeo, sideReflMat);
    refl.rotation.x = -Math.PI / 2;
    refl.position.set(bx * 0.84, -1.986, -2.0);
    scene.add(refl);
  }

  // Sleek recessed stadium runway edge guide lines (NO yellow highway road dashes!)
  const guideRailGeo = track(new THREE.PlaneGeometry(0.07, 36.6));
  const guideRailMat = track(new THREE.MeshBasicMaterial({
    color: accentColor,
    transparent: true,
    opacity: 0.68,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  const guideGlowGeo = track(new THREE.PlaneGeometry(0.55, 36.6));
  const guideGlowMat = track(new THREE.MeshBasicMaterial({
    color: clubPrimary,
    transparent: true,
    opacity: 0.16,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  for (const rx of [-1.52, 1.52]) {
    const rail = new THREE.Mesh(guideRailGeo, guideRailMat);
    rail.rotation.x = -Math.PI / 2;
    rail.position.set(rx, -1.984, -2.0);
    scene.add(rail);

    const glow = new THREE.Mesh(guideGlowGeo, guideGlowMat);
    glow.rotation.x = -Math.PI / 2;
    glow.position.set(rx, -1.987, -2.0);
    scene.add(glow);
  }

  // Subtle architectural stadium floor chevron light markers along runway
  const chevBarGeo = track(new THREE.PlaneGeometry(0.55, 0.065));
  const chevMat = track(new THREE.MeshBasicMaterial({
    color: clubAccent,
    transparent: true,
    opacity: 0.3,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  for (let i = 0; i < 10; i += 1) {
    const cz = 11.5 - i * 3.1;
    const cL = new THREE.Mesh(chevBarGeo, chevMat);
    cL.rotation.x = -Math.PI / 2;
    cL.rotation.z = -0.45;
    cL.position.set(-0.22, -1.985, cz);
    const cR = new THREE.Mesh(chevBarGeo, chevMat);
    cR.rotation.x = -Math.PI / 2;
    cR.rotation.z = 0.45;
    cR.position.set(0.22, -1.985, cz);
    scene.add(cL, cR);
  }

  // 12 Sculpted 3D Portal Arch Frames + Recessed Wall Bays + Overhead X-Braced Steel Ceiling Trusses
  const archCount = 12;
  const archFrames = [];
  const archPillarGeo = track(new THREE.BoxGeometry(0.46, 5.4, 0.5));
  const archPilasterGeo = track(new THREE.BoxGeometry(0.28, 5.8, 0.82));
  const archHaunchGeo = track(new THREE.BoxGeometry(1.22, 0.38, 0.48));
  const archLintelGeo = track(new THREE.BoxGeometry(7.9, 0.4, 0.5));
  const archTrimCapGeo = track(new THREE.BoxGeometry(0.14, 5.1, 0.54));
  const ledVertGeo = track(new THREE.BoxGeometry(0.085, 4.72, 0.095));
  const ledHaunchGeo = track(new THREE.BoxGeometry(1.06, 0.085, 0.095));
  const ledTopGeo = track(new THREE.BoxGeometry(7.05, 0.085, 0.095));
  const floorReflGeo = track(new THREE.PlaneGeometry(7.4, 2.8));
  const trussChordGeo = track(new THREE.BoxGeometry(0.15, 0.15, 3.85));
  const downlightGeo = track(new THREE.BoxGeometry(2.4, 0.07, 0.28));
  const sconceGeo = track(new THREE.BoxGeometry(0.055, 2.1, 0.085));
  const wallBayInsetGeo = track(new THREE.BoxGeometry(0.08, 3.1, 2.15));
  const wallBayMat = track(new THREE.MeshLambertMaterial({
    color: clubDeep.clone().lerp(new THREE.Color(0x213559), 0.65),
    emissive: clubPrimary.clone().multiplyScalar(0.24),
    emissiveIntensity: 0.72,
  }));

  for (let i = 0; i < archCount; i += 1) {
    const z = 14.0 - i * 3.0;
    const grp = new THREE.Group();
    grp.position.z = z;

    const pilL = new THREE.Mesh(archPilasterGeo, darkSteelMat);
    pilL.position.set(-4.72, 1.0, 0);
    const pilR = new THREE.Mesh(archPilasterGeo, darkSteelMat);
    pilR.position.set(4.72, 1.0, 0);
    grp.add(pilL, pilR);

    const colL = new THREE.Mesh(archPillarGeo, structuralMetalMat);
    colL.position.set(-4.35, 0.72, 0);
    const colR = new THREE.Mesh(archPillarGeo, structuralMetalMat);
    colR.position.set(4.35, 0.72, 0);

    const trimL = new THREE.Mesh(archTrimCapGeo, brushedTrimMat);
    trimL.position.set(-4.08, 0.65, 0.02);
    const trimR = new THREE.Mesh(archTrimCapGeo, brushedTrimMat);
    trimR.position.set(4.08, 0.65, 0.02);

    const haunchL = new THREE.Mesh(archHaunchGeo, structuralMetalMat);
    haunchL.position.set(-3.84, 3.44, 0);
    haunchL.rotation.z = Math.PI / 4;
    const haunchR = new THREE.Mesh(archHaunchGeo, structuralMetalMat);
    haunchR.position.set(3.84, 3.44, 0);
    haunchR.rotation.z = -Math.PI / 4;

    const lintel = new THREE.Mesh(archLintelGeo, structuralMetalMat);
    lintel.position.set(0, 3.86, 0);
    grp.add(colL, colR, trimL, trimR, haunchL, haunchR, lintel);

    const isAccentArch = i % 3 === 1 || i === archCount - 1;
    const isClubAccentArch = i % 3 === 2;
    const baseLedColor = isAccentArch
      ? accentColor
      : (isClubAccentArch ? clubAccent : clubPrimary);
    const ledMat = track(new THREE.MeshBasicMaterial({
      color: baseLedColor,
      transparent: true,
      opacity: 0.88,
    }));

    const lL = new THREE.Mesh(ledVertGeo, ledMat);
    lL.position.set(-4.02, 0.56, 0.16);
    const lR = new THREE.Mesh(ledVertGeo, ledMat);
    lR.position.set(4.02, 0.56, 0.16);
    const lHL = new THREE.Mesh(ledHaunchGeo, ledMat);
    lHL.position.set(-3.65, 3.26, 0.16);
    lHL.rotation.z = Math.PI / 4;
    const lHR = new THREE.Mesh(ledHaunchGeo, ledMat);
    lHR.position.set(3.65, 3.26, 0.16);
    lHR.rotation.z = -Math.PI / 4;
    const lT = new THREE.Mesh(ledTopGeo, ledMat);
    lT.position.set(0, 3.63, 0.16);
    grp.add(lL, lR, lHL, lHR, lT);

    // Soft feathered wet-floor specular reflection pool
    const reflPoolMat = track(new THREE.MeshBasicMaterial({
      map: softHaloTex,
      color: baseLedColor,
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    const reflPool = new THREE.Mesh(floorReflGeo, reflPoolMat);
    reflPool.rotation.x = -Math.PI / 2;
    reflPool.position.set(0, -1.983, 0.12);
    grp.add(reflPool);

    if (i < archCount - 1) {
      const bayZ = -1.5;
      const trussA = new THREE.Mesh(trussChordGeo, brushedTrimMat);
      trussA.position.set(-1.38, 4.04, bayZ);
      trussA.rotation.y = 0.64;
      const trussB = new THREE.Mesh(trussChordGeo, brushedTrimMat);
      trussB.position.set(1.38, 4.04, bayZ);
      trussB.rotation.y = -0.64;
      const trussC = new THREE.Mesh(trussChordGeo, structuralMetalMat);
      trussC.position.set(-1.38, 4.16, bayZ);
      trussC.rotation.y = -0.64;
      const trussD = new THREE.Mesh(trussChordGeo, structuralMetalMat);
      trussD.position.set(1.38, 4.16, bayZ);
      trussD.rotation.y = 0.64;
      grp.add(trussA, trussB, trussC, trussD);

      const dlMat = track(new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? clubPrimary.clone().lerp(new THREE.Color(0xcbd5e1), 0.45) : accentColor,
        transparent: true,
        opacity: 0.34,
      }));
      const dl = new THREE.Mesh(downlightGeo, dlMat);
      dl.position.set(0, 4.3, bayZ);
      grp.add(dl);

      const bayL = new THREE.Mesh(wallBayInsetGeo, wallBayMat);
      bayL.position.set(-4.8, 0.85, bayZ);
      const bayR = new THREE.Mesh(wallBayInsetGeo, wallBayMat);
      bayR.position.set(4.8, 0.85, bayZ);
      grp.add(bayL, bayR);

      const scMat = track(new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? clubPrimary : clubAccent,
        transparent: true,
        opacity: 0.55,
      }));
      const scL = new THREE.Mesh(sconceGeo, scMat);
      scL.position.set(-4.73, 0.9, bayZ);
      const scR = new THREE.Mesh(sconceGeo, scMat);
      scR.position.set(4.73, 0.9, bayZ);
      grp.add(scL, scR);
    }

    scene.add(grp);
    archFrames.push({
      grp,
      ledMat,
      reflPoolMat,
      index: i,
      z,
    });
  }

  // Soft overhead volumetric tunnel light haze pools
  const tunnelPoolGeo = track(createTaperedBeamGeometry(2.2, 5.8, 5.8));
  const tunnelPools = [];
  for (let i = 0; i < 6; i += 1) {
    const pz = 11.0 - i * 5.6;
    const poolColor = i % 2 === 0 ? clubPrimary.clone().lerp(new THREE.Color(0xdbeafe), 0.56) : accentColor;
    const poolMat = track(new THREE.MeshBasicMaterial({
      map: beamTex,
      color: poolColor,
      transparent: true,
      opacity: 0.115,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    }));
    const pool = new THREE.Mesh(tunnelPoolGeo, poolMat);
    pool.position.set(0, 4.18, pz);
    scene.add(pool);
    tunnelPools.push({ mesh: pool, mat: poolMat, z: pz });
  }

  // Subtle floating tunnel dust motes
  const dustCount = 200;
  const dustBase = new Float32Array(dustCount * 3);
  const dustPos = new Float32Array(dustCount * 3);
  const dustColors = new Float32Array(dustCount * 3);
  const dustPhases = new Float32Array(dustCount);
  const dustRng = createSeededRng(42429);
  const cDustWarm = accentColor.clone().lerp(new THREE.Color(0xffffff), 0.55);
  const cDustCool = clubPrimary.clone().lerp(new THREE.Color(0xdbeafe), 0.65);

  for (let i = 0; i < dustCount; i += 1) {
    const dx = (dustRng() - 0.5) * 7.8;
    const dy = -1.6 + dustRng() * 5.2;
    const dz = -19.2 + dustRng() * 33.5;
    dustBase[i * 3] = dx;
    dustBase[i * 3 + 1] = dy;
    dustBase[i * 3 + 2] = dz;
    dustPos[i * 3] = dx;
    dustPos[i * 3 + 1] = dy;
    dustPos[i * 3 + 2] = dz;
    dustPhases[i] = dustRng() * Math.PI * 2;
    const col = dustRng() > 0.45 ? cDustCool : cDustWarm;
    dustColors[i * 3] = col.r;
    dustColors[i * 3 + 1] = col.g;
    dustColors[i * 3 + 2] = col.b;
  }
  const dustGeo = track(new THREE.BufferGeometry());
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  dustGeo.setAttribute('color', new THREE.BufferAttribute(dustColors, 3));
  const dustMat = track(new THREE.PointsMaterial({
    size: 0.13,
    map: softHaloTex,
    vertexColors: true,
    transparent: true,
    opacity: 0.5,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  dustPoints.frustumCulled = false;
  scene.add(dustPoints);

  /* ------------------------------------------------------------------ 3. Heavy Gunmetal 3D Double Blast Doors (z = -20.5) */
  const doorSeamGlowMat = track(new THREE.MeshBasicMaterial({
    color: accentColor,
    transparent: true,
    opacity: 0.58,
  }));
  const latchLedMat = track(new THREE.MeshBasicMaterial({
    color: clubAccent,
    transparent: true,
    opacity: 0.96,
  }));

  const doorSlabGeo = track(new THREE.BoxGeometry(4.55, 6.2, 0.42));
  const doorHBeamGeo = track(new THREE.BoxGeometry(4.2, 0.24, 0.54));
  const doorFrameTopGeo = track(new THREE.BoxGeometry(4.55, 0.3, 0.56));
  const doorChamferGeo = track(new THREE.BoxGeometry(0.22, 6.18, 0.5));
  const doorSeamStripGeo = track(new THREE.BoxGeometry(0.065, 6.1, 0.52));
  const latchHousingGeo = track(new THREE.BoxGeometry(0.76, 0.38, 0.6));
  const latchBoltGeo = track(new THREE.BoxGeometry(0.52, 0.18, 0.58));
  const latchStripGeo = track(new THREE.BoxGeometry(0.56, 0.08, 0.62));

  const bulkheadGeoL = track(new THREE.BoxGeometry(2.6, 8.6, 1.1));
  const bulkheadL = new THREE.Mesh(bulkheadGeoL, darkSteelMat);
  bulkheadL.position.set(-5.7, 2.0, -20.5);
  const bulkheadR = new THREE.Mesh(bulkheadGeoL, darkSteelMat);
  bulkheadR.position.set(5.7, 2.0, -20.5);
  const bulkheadTopGeo = track(new THREE.BoxGeometry(14.0, 2.2, 1.1));
  const bulkheadTop = new THREE.Mesh(bulkheadTopGeo, darkSteelMat);
  bulkheadTop.position.set(0, 5.15, -20.5);
  scene.add(bulkheadL, bulkheadR, bulkheadTop);

  const hydraulicLatches = [];
  const buildBlastDoor = (sideDir) => {
    const grp = new THREE.Group();
    const slab = new THREE.Mesh(doorSlabGeo, doorSteelMat);
    grp.add(slab);

    const topCap = new THREE.Mesh(doorFrameTopGeo, brushedTrimMat);
    topCap.position.set(0, 2.95, 0);
    const botCap = new THREE.Mesh(doorFrameTopGeo, brushedTrimMat);
    botCap.position.set(0, -2.95, 0);
    grp.add(topCap, botCap);

    for (const yOff of [-2.05, -0.78, 0.78, 2.05]) {
      const beam = new THREE.Mesh(doorHBeamGeo, brushedTrimMat);
      beam.position.set(sideDir * 0.06, yOff, 0.02);
      grp.add(beam);
    }

    const chamfer = new THREE.Mesh(doorChamferGeo, structuralMetalMat);
    chamfer.position.set(-sideDir * 2.2, 0, 0.03);
    grp.add(chamfer);

    const seamEdge = new THREE.Mesh(doorSeamStripGeo, doorSeamGlowMat);
    seamEdge.position.set(-sideDir * 2.27, 0, 0.05);
    grp.add(seamEdge);

    for (const ly of [-1.42, 1.42]) {
      const housing = new THREE.Mesh(latchHousingGeo, brushedTrimMat);
      housing.position.set(-sideDir * 1.68, ly, 0.06);
      grp.add(housing);

      const boltGrp = new THREE.Group();
      const baseBoltX = -sideDir * 2.04;
      boltGrp.position.set(baseBoltX, ly, 0.08);
      const bolt = new THREE.Mesh(latchBoltGeo, structuralMetalMat);
      const led = new THREE.Mesh(latchStripGeo, latchLedMat);
      boltGrp.add(bolt, led);
      grp.add(boltGrp);
      hydraulicLatches.push({ boltGrp, baseX: baseBoltX, sideDir });
    }

    grp.position.set(sideDir * 2.28, 1.05, -20.5);
    scene.add(grp);
    return grp;
  };
  const leftDoor = buildBlastDoor(-1);
  const rightDoor = buildBlastDoor(1);

  // Tight golden seam crack right before unsealing (1.15s -> 1.85s)
  const crackGeo = track(new THREE.PlaneGeometry(0.32, 6.1));
  const crackMat = track(new THREE.MeshBasicMaterial({
    map: softHaloTex,
    color: accentColor.clone().lerp(new THREE.Color(0xfff4c2), 0.45),
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  const crackPlane = new THREE.Mesh(crackGeo, crackMat);
  crackPlane.position.set(0, 1.05, -20.76);
  scene.add(crackPlane);

  // Clean diagonal golden/club god-ray breach shafts fanning through the opening doors
  const breachShaftGeo = track(createTaperedBeamGeometry(1.1, 7.6, 13.8));
  const breachShafts = [];
  for (const cfg of [
    { x: -1.15, rotZ: 0.25, col: accentColor },
    { x: 1.15, rotZ: -0.25, col: clubAccent.clone().lerp(accentColor, 0.5) },
  ]) {
    const sm = track(new THREE.MeshBasicMaterial({
      map: beamTex,
      color: cfg.col,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    const mesh = new THREE.Mesh(breachShaftGeo, sm);
    mesh.position.set(cfg.x, 4.3, -21.6);
    mesh.rotation.z = cfg.rotZ;
    scene.add(mesh);
    breachShafts.push({ mesh, mat: sm });
  }

  /* ------------------------------------------------------------------ 4. Floodlit 3-Tier Stadium Bowl (z = -24 -> -86) */
  const stadiumGroup = new THREE.Group();
  stadiumGroup.position.set(0, 0, -24);
  scene.add(stadiumGroup);

  const bowlArcLength = Math.PI * 1.16;
  const bowlArcStart = Math.PI - bowlArcLength * 0.5;

  // Curved Illuminated Broadcast LED Perimeter Ribbon Board (un-mirrored!)
  const ribbonRadius = 40.5;
  const ribbonGeo = track(new THREE.CylinderGeometry(
    ribbonRadius,
    ribbonRadius,
    2.05,
    56,
    1,
    true,
    bowlArcStart,
    bowlArcLength,
  ));
  const ribbonMat = track(new THREE.MeshBasicMaterial({
    map: ribbonTex,
    side: THREE.BackSide,
    fog: false,
  }));
  const ribbonMesh = new THREE.Mesh(ribbonGeo, ribbonMat);
  ribbonMesh.position.y = -0.95;
  stadiumGroup.add(ribbonMesh);

  const ribbonFloorGeo = track(new THREE.RingGeometry(
    ribbonRadius - 3.8,
    ribbonRadius - 0.1,
    56,
    1,
    Math.PI * 0.5 - bowlArcLength * 0.5,
    bowlArcLength,
  ));
  const ribbonFloorMat = track(new THREE.MeshBasicMaterial({
    color: clubPrimary,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.24,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  const ribbonFloorGlow = new THREE.Mesh(ribbonFloorGeo, ribbonFloorMat);
  ribbonFloorGlow.rotation.x = -Math.PI / 2;
  ribbonFloorGlow.position.y = -1.96;
  stadiumGroup.add(ribbonFloorGlow);

  // 3 Visibly Lit Stepped Curved Stadium Tiers + Illuminated Fascia Trim
  const fasciaDarkMat = track(new THREE.MeshLambertMaterial({
    color: 0x16243d,
    emissive: 0x0b1528,
    emissiveIntensity: 0.65,
    side: THREE.BackSide,
  }));
  const tierConfigs = [
    { rBot: 41.2, rTop: 46.2, yBot: 0.05, h: 4.3, fasciaColor: clubAccent },
    { rBot: 46.5, rTop: 51.8, yBot: 4.95, h: 4.9, fasciaColor: clubPrimary },
    { rBot: 52.1, rTop: 57.6, yBot: 10.45, h: 5.1, fasciaColor: accentColor },
  ];
  for (const cfg of tierConfigs) {
    const standGeo = track(new THREE.CylinderGeometry(
      cfg.rTop,
      cfg.rBot,
      cfg.h,
      56,
      1,
      true,
      bowlArcStart,
      bowlArcLength,
    ));
    const standMesh = new THREE.Mesh(standGeo, tierSeatMat);
    standMesh.position.y = cfg.yBot + cfg.h * 0.5;
    stadiumGroup.add(standMesh);

    const fasciaGeo = track(new THREE.CylinderGeometry(
      cfg.rBot - 0.14,
      cfg.rBot - 0.14,
      0.64,
      56,
      1,
      true,
      bowlArcStart,
      bowlArcLength,
    ));
    const fasciaDark = new THREE.Mesh(fasciaGeo, fasciaDarkMat);
    fasciaDark.position.y = cfg.yBot - 0.28;
    stadiumGroup.add(fasciaDark);

    const ledGeo = track(new THREE.CylinderGeometry(
      cfg.rBot - 0.24,
      cfg.rBot - 0.24,
      0.16,
      56,
      1,
      true,
      bowlArcStart,
      bowlArcLength,
    ));
    const ledMat = track(new THREE.MeshBasicMaterial({
      color: cfg.fasciaColor,
      side: THREE.BackSide,
      transparent: true,
      opacity: 0.8,
      fog: false,
    }));
    const ledStrip = new THREE.Mesh(ledGeo, ledMat);
    ledStrip.position.y = cfg.yBot - 0.16;
    stadiumGroup.add(ledStrip);
  }

  const upperWallGeo = track(new THREE.CylinderGeometry(
    58.4,
    58.4,
    18.2,
    48,
    1,
    true,
    bowlArcStart - 0.14,
    bowlArcLength + 0.28,
  ));
  const upperWallMat = track(new THREE.MeshBasicMaterial({
    color: 0x060d1f,
    side: THREE.BackSide,
  }));
  const upperWall = new THREE.Mesh(upperWallGeo, upperWallMat);
  upperWall.position.y = 8.4;
  stadiumGroup.add(upperWall);

  // Stadium Cantilever Roof Truss Ring + 18 Radial Steel Ribs (roofY = 17.4)
  const roofOuterRadius = 58.6;
  const roofInnerRadius = 43.2;
  const roofY = 17.4;
  const roofRingMat = track(new THREE.MeshLambertMaterial({
    color: 0x223452,
    emissive: 0x101c34,
    emissiveIntensity: 0.72,
    side: THREE.DoubleSide,
  }));
  const roofDeckGeo = track(new THREE.RingGeometry(
    roofInnerRadius,
    roofOuterRadius,
    56,
    1,
    Math.PI * 0.5 - bowlArcLength * 0.5,
    bowlArcLength,
  ));
  const roofDeck = new THREE.Mesh(roofDeckGeo, roofRingMat);
  roofDeck.rotation.x = -Math.PI / 2;
  roofDeck.position.y = roofY;
  stadiumGroup.add(roofDeck);

  const roofLipGeo = track(new THREE.TorusGeometry(
    roofInnerRadius,
    0.44,
    8,
    56,
    bowlArcLength,
  ));
  const roofLip = new THREE.Mesh(roofLipGeo, brushedTrimMat);
  roofLip.rotation.x = Math.PI / 2;
  roofLip.rotation.z = Math.PI * 1.5 - bowlArcLength * 0.5;
  roofLip.position.y = roofY - 0.32;
  stadiumGroup.add(roofLip);

  const ribGeo = track(new THREE.BoxGeometry(0.55, 0.85, roofOuterRadius - roofInnerRadius + 1.4));
  for (let i = 0; i < 18; i += 1) {
    const frac = i / 17;
    const ang = bowlArcStart + frac * bowlArcLength;
    const midR = (roofInnerRadius + roofOuterRadius) * 0.5;
    const rib = new THREE.Mesh(ribGeo, brushedTrimMat);
    rib.position.set(Math.sin(ang) * midR, roofY - 0.25, Math.cos(ang) * midR);
    rib.rotation.y = ang;
    stadiumGroup.add(rib);
  }

  // 8 Bright Roof Floodlight Clusters + Dramatic Soft Feathered Volumetric Spotlight Shafts
  const floodlightCount = 8;
  const floodHousingGeo = track(new THREE.BoxGeometry(3.4, 0.82, 0.9));
  const floodEmitterGeo = track(new THREE.PlaneGeometry(3.05, 0.56));
  const floodBeams = [];
  const floodSprites = [];
  const beamGeo = track(createTaperedBeamGeometry(3.2, 20.5, 44.0));

  const floodArcLength = Math.PI * 0.68;
  const floodArcStart = Math.PI - floodArcLength * 0.5;

  for (let i = 0; i < floodlightCount; i += 1) {
    const frac = (i + 0.5) / floodlightCount;
    const ang = floodArcStart + frac * floodArcLength;
    const fx = Math.sin(ang) * (roofInnerRadius - 0.5);
    const fy = roofY - 0.72;
    const fz = -24 + Math.cos(ang) * (roofInnerRadius - 0.5);

    const housing = new THREE.Mesh(floodHousingGeo, brushedTrimMat);
    housing.position.set(fx, fy, fz);
    housing.lookAt(0, -1.5, -33);
    scene.add(housing);

    const isOuterClub = i === 0 || i === floodlightCount - 1 || i === 1 || i === floodlightCount - 2;
    const isInnerGold = i === 2 || i === 5;
    const beamTint = isInnerGold
      ? accentColor.clone().lerp(new THREE.Color(0xfffbeb), 0.45)
      : (isOuterClub
        ? clubPrimary.clone().lerp(new THREE.Color(0xdbeafe), 0.48)
        : new THREE.Color(0xedf6ff));

    const emitterMat = track(new THREE.MeshBasicMaterial({
      color: 0xffffff,
      fog: false,
    }));
    const emitter = new THREE.Mesh(floodEmitterGeo, emitterMat);
    emitter.position.set(0, -0.05, 0.46);
    housing.add(emitter);

    const flareMat = track(new THREE.SpriteMaterial({
      map: anamorphicTex,
      color: beamTint,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }));
    const flareSprite = new THREE.Sprite(flareMat);
    flareSprite.position.set(fx, fy - 0.12, fz + 0.85);
    flareSprite.scale.set(13.5, 6.0, 1);
    scene.add(flareSprite);
    floodSprites.push({ sprite: flareSprite, mat: flareMat, index: i });

    // Soft Feathered Volumetric Spotlight Shaft (Gaussian alpha card -> ZERO hard edges!)
    const beamPivot = new THREE.Group();
    beamPivot.position.set(fx, fy - 0.25, fz);

    const crossBias = i % 2 === 0 ? 6.2 : -6.2;
    const targetX = lerp(-10, 10, frac) * 0.42 + crossBias;
    const targetY = -2.5;
    const targetZ = -33.5 + Math.abs(frac - 0.5) * 4.5;

    const bMat = track(new THREE.MeshBasicMaterial({
      map: beamTex,
      color: beamTint,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }));
    const beamCard = new THREE.Mesh(beamGeo, bMat);
    beamPivot.add(beamCard);
    scene.add(beamPivot);

    floodBeams.push({
      pivot: beamPivot,
      card: beamCard,
      mat: bMat,
      origin: new THREE.Vector3(fx, fy - 0.25, fz),
      baseTarget: new THREE.Vector3(targetX, targetY, targetZ),
      baseOpacity: isInnerGold ? 0.24 : (isOuterClub ? 0.19 : 0.175),
      index: i,
    });
  }

  // 600 Twinkling Stadium Crowd Camera Flashes seated inside the 3 tiers
  const crowdCount = 600;
  const crowdPos = new Float32Array(crowdCount * 3);
  const crowdBaseCol = new Float32Array(crowdCount * 3);
  const crowdCurCol = new Float32Array(crowdCount * 3);
  const crowdMeta = new Float32Array(crowdCount * 3);
  const crowdRng = createSeededRng(918273);
  const cFlashWhite = new THREE.Color(0xffffff);
  const cFlashWarm = accentColor.clone().lerp(cFlashWhite, 0.55);
  const cFlashClub = clubAccent.clone().lerp(cFlashWhite, 0.4);

  for (let i = 0; i < crowdCount; i += 1) {
    const tIdx = i % 3;
    const cfg = tierConfigs[tIdx];
    const hFrac = crowdRng();
    const ang = bowlArcStart + 0.03 + crowdRng() * (bowlArcLength - 0.06);
    const r = lerp(cfg.rBot, cfg.rTop, hFrac) - 0.42;
    const y = cfg.yBot + hFrac * cfg.h + 0.15;
    crowdPos[i * 3] = Math.sin(ang) * r;
    crowdPos[i * 3 + 1] = y;
    crowdPos[i * 3 + 2] = -24 + Math.cos(ang) * r;

    const cPick = crowdRng();
    const col = cPick < 0.66 ? cFlashWhite : (cPick < 0.86 ? cFlashWarm : cFlashClub);
    crowdBaseCol[i * 3] = col.r;
    crowdBaseCol[i * 3 + 1] = col.g;
    crowdBaseCol[i * 3 + 2] = col.b;
    crowdCurCol[i * 3] = col.r;
    crowdCurCol[i * 3 + 1] = col.g;
    crowdCurCol[i * 3 + 2] = col.b;

    crowdMeta[i * 3] = crowdRng() * Math.PI * 2;
    crowdMeta[i * 3 + 1] = 1.6 + crowdRng() * 3.8;
    crowdMeta[i * 3 + 2] = crowdRng() < 0.42 ? 1 : 0;
  }
  const crowdGeo = track(new THREE.BufferGeometry());
  crowdGeo.setAttribute('position', new THREE.BufferAttribute(crowdPos, 3));
  crowdGeo.setAttribute('color', new THREE.BufferAttribute(crowdCurCol, 3));
  const crowdMat = track(new THREE.PointsMaterial({
    size: 0.58,
    map: sparkTex,
    vertexColors: true,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  }));
  const crowdPoints = new THREE.Points(crowdGeo, crowdMat);
  crowdPoints.frustumCulled = false;
  scene.add(crowdPoints);

  /* ------------------------------------------------------------------ 5. Walkout Stage Pedestal (0, -2.0, -33) */
  const stageZ = -33.0;
  const stageGroup = new THREE.Group();
  stageGroup.position.set(0, -2.0, stageZ);
  scene.add(stageGroup);

  const pedBaseMat = track(new THREE.MeshLambertMaterial({
    color: 0x1a2842,
    emissive: 0x0a1326,
    emissiveIntensity: 0.52,
  }));
  const pedDeckMat = track(new THREE.MeshLambertMaterial({
    color: 0x0f1a2f,
    emissive: 0x071022,
    emissiveIntensity: 0.42,
  }));

  const pedLowerGeo = track(new THREE.CylinderGeometry(6.35, 6.85, 0.18, 56));
  const pedLower = new THREE.Mesh(pedLowerGeo, pedBaseMat);
  pedLower.position.y = 0.09;
  stageGroup.add(pedLower);

  const pedMidGeo = track(new THREE.CylinderGeometry(5.55, 5.95, 0.14, 56));
  const pedMid = new THREE.Mesh(pedMidGeo, brushedTrimMat);
  pedMid.position.y = 0.23;
  stageGroup.add(pedMid);

  const pedTopGeo = track(new THREE.CylinderGeometry(5.15, 5.35, 0.08, 56));
  const pedTop = new THREE.Mesh(pedTopGeo, pedDeckMat);
  pedTop.position.y = 0.32;
  stageGroup.add(pedTop);

  // Concentric beveled LED rings
  const pedRingOuterGeo = track(new THREE.RingGeometry(5.96, 6.22, 64));
  const pedRingOuterMat = track(new THREE.MeshBasicMaterial({
    color: accentColor,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  const pedRingOuter = new THREE.Mesh(pedRingOuterGeo, pedRingOuterMat);
  pedRingOuter.rotation.x = -Math.PI / 2;
  pedRingOuter.position.y = 0.19;
  stageGroup.add(pedRingOuter);

  const pedArcGroup = new THREE.Group();
  pedArcGroup.position.y = 0.368;
  const arcSegGeo = track(new THREE.RingGeometry(4.85, 5.05, 24, 1, 0, Math.PI * 0.28));
  const arcSegMat = track(new THREE.MeshBasicMaterial({
    color: clubAccent,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  for (let i = 0; i < 4; i += 1) {
    const seg = new THREE.Mesh(arcSegGeo, arcSegMat);
    seg.rotation.x = -Math.PI / 2;
    seg.rotation.z = (i * Math.PI) / 2;
    pedArcGroup.add(seg);
  }
  stageGroup.add(pedArcGroup);

  const pedRingMidGeo = track(new THREE.RingGeometry(3.85, 4.02, 64));
  const pedRingMidMat = track(new THREE.MeshBasicMaterial({
    color: clubPrimary,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.84,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  const pedRingMid = new THREE.Mesh(pedRingMidGeo, pedRingMidMat);
  pedRingMid.rotation.x = -Math.PI / 2;
  pedRingMid.position.y = 0.366;
  stageGroup.add(pedRingMid);

  const pedRingInnerGeo = track(new THREE.RingGeometry(2.35, 2.46, 56));
  const pedRingInnerMat = track(new THREE.MeshBasicMaterial({
    color: isFranchise ? 0xffffff : accentColor,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.68,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  const pedRingInner = new THREE.Mesh(pedRingInnerGeo, pedRingInnerMat);
  pedRingInner.rotation.x = -Math.PI / 2;
  pedRingInner.position.y = 0.367;
  stageGroup.add(pedRingInner);

  const pedFloorGlowGeo = track(new THREE.PlaneGeometry(18.5, 18.5));
  const pedFloorGlowMat = track(new THREE.MeshBasicMaterial({
    map: softHaloTex,
    color: clubPrimary.clone().lerp(accentColor, 0.45),
    transparent: true,
    opacity: 0.32,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  const pedFloorGlow = new THREE.Mesh(pedFloorGlowGeo, pedFloorGlowMat);
  pedFloorGlow.rotation.x = -Math.PI / 2;
  pedFloorGlow.position.y = 0.025;
  stageGroup.add(pedFloorGlow);

  // Razor-crisp Double Plasma Shockwave Rings on Hero Card Slam (t = 6.80s)
  const shockCoreGeo = track(new THREE.RingGeometry(0.88, 1.14, 64));
  const shockCoreMat = track(new THREE.MeshBasicMaterial({
    color: accentColor,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  const shockCore = new THREE.Mesh(shockCoreGeo, shockCoreMat);
  shockCore.rotation.x = -Math.PI / 2;
  shockCore.position.y = 0.39;
  stageGroup.add(shockCore);

  const shockHaloGeo = track(new THREE.RingGeometry(0.8, 0.9, 64));
  const shockHaloMat = track(new THREE.MeshBasicMaterial({
    color: clubAccent,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  const shockHalo = new THREE.Mesh(shockHaloGeo, shockHaloMat);
  shockHalo.rotation.x = -Math.PI / 2;
  shockHalo.position.y = 0.38;
  stageGroup.add(shockHalo);

  // Physical Twin Pyro Floor Flare Cannons at (x = ±5.0, z = -31.8) + Crisp Cold-Spark Plumes
  const cannonBaseGeo = track(new THREE.BoxGeometry(0.76, 0.36, 0.76));
  const cannonNozzleGeo = track(new THREE.CylinderGeometry(0.17, 0.23, 0.28, 16));
  const plumePlaneGeo = track(new THREE.PlaneGeometry(3.0, 7.2));
  const floorBounceGlowGeo = track(new THREE.PlaneGeometry(5.2, 5.2));
  const cannonGlowSprites = [];
  const cannonPlumes = [];
  const cannonFloorGlows = [];

  for (const cx of [-5.0, 5.0]) {
    const isLeft = cx < 0;
    const fCol = isLeft ? flareLeftColor : flareRightColor;

    const cannonGrp = new THREE.Group();
    cannonGrp.position.set(cx, -1.82, -31.8);
    const cBase = new THREE.Mesh(cannonBaseGeo, brushedTrimMat);
    const cNozzle = new THREE.Mesh(cannonNozzleGeo, darkSteelMat);
    cNozzle.position.y = 0.25;
    cannonGrp.add(cBase, cNozzle);
    scene.add(cannonGrp);

    // Controlled glowing nozzle core
    const nMat = track(new THREE.SpriteMaterial({
      map: sparkTex,
      color: fCol.clone().lerp(new THREE.Color(0xffe9a8), 0.3),
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    const nSprite = new THREE.Sprite(nMat);
    nSprite.position.set(cx, -1.35, -31.8);
    nSprite.scale.set(1.7, 2.2, 1);
    scene.add(nSprite);
    cannonGlowSprites.push({ sprite: nSprite, mat: nMat });

    // Delicate glittering cold-spark filament plumes (richly tinted, NEVER blown-out white!)
    const plumeGrp = new THREE.Group();
    plumeGrp.position.set(cx, 1.85, -31.8);
    plumeGrp.rotation.z = isLeft ? -0.055 : 0.055;
    const pMat = track(new THREE.MeshBasicMaterial({
      map: pyroPlumeTex,
      color: fCol,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    const pCardA = new THREE.Mesh(plumePlaneGeo, pMat);
    pCardA.rotation.y = 0.22;
    const pCardB = new THREE.Mesh(plumePlaneGeo, pMat);
    pCardB.rotation.y = -0.58;
    plumeGrp.add(pCardA, pCardB);
    scene.add(plumeGrp);
    cannonPlumes.push({ grp: plumeGrp, mat: pMat, isLeft });

    // Symmetrical warm floor pyro reflection pool beneath each cannon
    const fgMat = track(new THREE.MeshBasicMaterial({
      map: softHaloTex,
      color: fCol,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    const fgMesh = new THREE.Mesh(floorBounceGlowGeo, fgMat);
    fgMesh.rotation.x = -Math.PI / 2;
    fgMesh.position.set(cx, -1.97, -31.8);
    scene.add(fgMesh);
    cannonFloorGlows.push({ mat: fgMat });
  }

  /* ------------------------------------------------------------------ 6. Razor-Crisp Un-Culled Pyro & Steam Particle Systems */
  const pyroMax = 960;
  const pyroPos = new Float32Array(pyroMax * 3);
  const pyroCol = new Float32Array(pyroMax * 3);
  const pyroPool = Array.from({ length: pyroMax }, () => ({
    active: false,
    x: 0,
    y: -999,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    age: 0,
    life: 1,
    gravity: 10.6,
    drag: 0.36,
    bounce: 0.38,
    r0: 1,
    g0: 1,
    b0: 1,
    r1: 1,
    g1: 0.72,
    b1: 0.22,
  }));
  for (let i = 0; i < pyroMax; i += 1) pyroPos[i * 3 + 1] = -999;

  const pyroGeo = track(new THREE.BufferGeometry());
  pyroGeo.setAttribute('position', new THREE.BufferAttribute(pyroPos, 3));
  pyroGeo.setAttribute('color', new THREE.BufferAttribute(pyroCol, 3));
  const pyroMat = track(new THREE.PointsMaterial({
    size: 0.36,
    map: sparkTex,
    vertexColors: true,
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  const pyroPoints = new THREE.Points(pyroGeo, pyroMat);
  pyroPoints.frustumCulled = false;
  scene.add(pyroPoints);

  const steamMax = 110;
  const steamPos = new Float32Array(steamMax * 3);
  const steamCol = new Float32Array(steamMax * 3);
  const steamPool = Array.from({ length: steamMax }, () => ({
    active: false,
    x: 0,
    y: -999,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    age: 0,
    life: 1,
  }));
  for (let i = 0; i < steamMax; i += 1) steamPos[i * 3 + 1] = -999;

  const steamGeo = track(new THREE.BufferGeometry());
  steamGeo.setAttribute('position', new THREE.BufferAttribute(steamPos, 3));
  steamGeo.setAttribute('color', new THREE.BufferAttribute(steamCol, 3));
  const steamMat = track(new THREE.PointsMaterial({
    size: 2.15,
    map: softHaloTex,
    vertexColors: true,
    transparent: true,
    opacity: 0.28,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  const steamPoints = new THREE.Points(steamGeo, steamMat);
  steamPoints.frustumCulled = false;
  scene.add(steamPoints);

  const cWhiteHot = new THREE.Color(0xfffcf0);
  const cGoldCore = new THREE.Color(0xffd76b);
  const cDeepAmber = new THREE.Color(0xea580c);
  const cEmeraldHot = new THREE.Color(0x34d399);
  const cSteamTint = clubPrimary.clone().lerp(new THREE.Color(0xe2efff), 0.72);

  let pyroCursor = 0;
  let steamCursor = 0;
  let revealBurstFired = false;
  let lastSec = 0;
  let simRng = createSeededRng(0x57a1d10);

  const spawnSpark = ({
    x, y, z, vx, vy, vz, life,
    gravity = 10.6,
    drag = 0.36,
    bounce = 0.38,
    startColor = cWhiteHot,
    endColor = flareLeftColor,
  }) => {
    const p = pyroPool[pyroCursor];
    pyroCursor = (pyroCursor + 1) % pyroMax;
    p.active = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.age = 0;
    p.life = life;
    p.gravity = gravity;
    p.drag = drag;
    p.bounce = bounce;
    p.r0 = startColor.r;
    p.g0 = startColor.g;
    p.b0 = startColor.b;
    p.r1 = endColor.r;
    p.g1 = endColor.g;
    p.b1 = endColor.b;
  };

  const spawnSteam = (x, y, z, vx, vy, vz, life) => {
    const s = steamPool[steamCursor];
    steamCursor = (steamCursor + 1) % steamMax;
    s.active = true;
    s.x = x;
    s.y = y;
    s.z = z;
    s.vx = vx;
    s.vy = vy;
    s.vz = vz;
    s.age = 0;
    s.life = life;
  };

  const stepParticles = (sec, dt) => {
    // 1. Blast Door Opening Pressurized Steam & Hydraulic Seam Sparks (1.45s -> 2.38s)
    if (sec >= doorsSec && sec <= doorsSec + 0.92) {
      const doorRaw = clamp01((sec - doorsSec) / Math.max(0.25, nationSec - doorsSec));
      const openHalfGap = lerp(0.15, 2.8, easeOutCubic(doorRaw));
      const doorSteamCount = Math.max(1, Math.round(58 * dt));
      for (let i = 0; i < doorSteamCount; i += 1) {
        const side = simRng() > 0.5 ? 1 : -1;
        const seamY = -1.7 + simRng() * 5.0;
        spawnSteam(
          side * (openHalfGap * 0.94 + (simRng() - 0.5) * 0.25),
          seamY,
          -20.15 + simRng() * 0.25,
          -side * (0.7 + simRng() * 1.4),
          (simRng() - 0.3) * 1.0,
          1.4 + simRng() * 2.2,
          0.44 + simRng() * 0.36,
        );
      }
      if (sec <= doorsSec + 0.72) {
        const doorSparkCount = Math.max(1, Math.round(54 * dt));
        for (let i = 0; i < doorSparkCount; i += 1) {
          const side = simRng() > 0.5 ? 1 : -1;
          const latchY = simRng() > 0.5 ? 2.45 : -0.35;
          spawnSpark({
            x: side * (openHalfGap * 0.98 + (simRng() - 0.5) * 0.16),
            y: latchY + (simRng() - 0.5) * 0.25,
            z: -20.1,
            vx: -side * (0.8 + simRng() * 1.8),
            vy: 0.6 + simRng() * 2.6,
            vz: 0.8 + simRng() * 2.2,
            life: 0.34 + simRng() * 0.34,
            gravity: 10.4,
            drag: 0.55,
            bounce: 0.36,
            startColor: cWhiteHot,
            endColor: accentColor,
          });
        }
      }
    }

    // 2. Twin Roaring FIFA 21 Cold-Spark Floor Flare Fountains (x = ±5.0, z = -31.8, t = 2.55s -> 7.95s)
    const flareEndSec = Math.max(revealSec + 1.15, 7.95);
    if (sec >= flaresSec && sec <= flareEndSec) {
      const nearReveal = Math.abs(sec - revealSec) < 0.75 ? 1.42 : 1.0;
      const nearClue = (
        Math.abs(sec - nationSec) < 0.45
        || Math.abs(sec - posSec) < 0.45
        || Math.abs(sec - clubSec) < 0.45
      ) ? 1.22 : 1.0;
      const tailFade = sec > flareEndSec - 0.8 ? clamp01((flareEndSec - sec) / 0.8) : 1.0;
      const rate = 380 * tierIntensity * nearReveal * nearClue * tailFade;
      const count = Math.max(2, Math.round(rate * dt));

      for (let i = 0; i < count; i += 1) {
        const isLeft = (i % 2) === 0;
        const baseX = isLeft ? -5.0 : 5.0;
        const isCoreJet = simRng() < 0.38;
        const sideColor = isLeft ? flareLeftColor : flareRightColor;
        const mixClub = simRng() < 0.25
          ? clubAccent
          : (isWonderkid && simRng() < 0.42 ? cEmeraldHot : sideColor);
        const startCol = isCoreJet ? cWhiteHot : cGoldCore;
        const endCol = isCoreJet ? mixClub : (simRng() > 0.3 ? mixClub : cDeepAmber);

        // Fan naturally outward & slightly inward with realistic ballistic velocity spread
        const inwardBias = isLeft ? 0.52 : -0.52;
        const spreadX = isCoreJet ? 1.35 : 3.6;
        const vy = isCoreJet ? (10.8 + simRng() * 5.2) : (7.4 + simRng() * 6.0);

        spawnSpark({
          x: baseX + (simRng() - 0.5) * 0.26,
          y: -1.6,
          z: -31.8 + (simRng() - 0.5) * 0.26,
          vx: inwardBias + (simRng() - 0.5) * spreadX,
          vy,
          vz: (simRng() - 0.5) * (isCoreJet ? 1.2 : 2.6),
          life: isCoreJet ? (0.52 + simRng() * 0.44) : (0.78 + simRng() * 0.72),
          gravity: isCoreJet ? 11.2 : 10.2,
          drag: 0.34,
          bounce: 0.44,
          startColor: startCol,
          endColor: endCol,
        });
      }
    }

    // 3. Hero Card Slam Celebratory Radial Spark Cascade Ring (t = 6.80s — bursts around card perimeter!)
    if (!revealBurstFired && sec >= revealSec) {
      revealBurstFired = true;
      const burstCount = isFranchise ? 240 : 200;
      for (let i = 0; i < burstCount; i += 1) {
        const ang = (i / burstCount) * Math.PI * 2 + (simRng() - 0.5) * 0.22;
        const ringR = 2.1 + simRng() * 1.1;
        const spd = 5.4 + simRng() * 8.6;
        const endCol = i % 3 === 0 ? clubAccent : (i % 3 === 1 ? accentColor : clubPeak);
        spawnSpark({
          x: Math.cos(ang) * ringR * 0.82,
          y: 0.95 + Math.sin(ang) * ringR,
          z: -32.6 + (simRng() - 0.5) * 0.8,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd * 0.85 + 2.8,
          vz: (simRng() - 0.5) * 3.8,
          life: 0.95 + simRng() * 1.1,
          gravity: 8.6,
          drag: 0.46,
          bounce: 0.44,
          startColor: cGoldCore,
          endColor: endCol,
        });
      }
    }

    // 4. Gentle Rising Celebratory Embers in Reveal / Settle Phase
    if (sec >= revealSec + 0.4) {
      const emberProb = (sec >= settleSec ? 44 : 28) * dt;
      let toSpawn = Math.floor(emberProb);
      if (simRng() < (emberProb - toSpawn)) toSpawn += 1;
      for (let i = 0; i < toSpawn; i += 1) {
        const eCol = simRng() < 0.5 ? accentColor : (simRng() < 0.5 ? clubAccent : secondaryColor);
        spawnSpark({
          x: (simRng() - 0.5) * 17.5,
          y: -1.88,
          z: -29.0 - simRng() * 10.0,
          vx: (simRng() - 0.5) * 0.75,
          vy: 1.5 + simRng() * 2.4,
          vz: (simRng() - 0.5) * 0.65,
          life: 2.3 + simRng() * 1.8,
          gravity: -0.25,
          drag: 0.16,
          bounce: 0.0,
          startColor: eCol,
          endColor: cDeepAmber,
        });
      }
    }

    // Integrate spark pool
    for (let i = 0; i < pyroMax; i += 1) {
      const p = pyroPool[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        pyroPos[i * 3 + 1] = -999;
        continue;
      }
      const damp = Math.max(0, 1 - p.drag * dt);
      p.vx *= damp;
      p.vz *= damp;
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      if (p.y < -1.93 && p.gravity > 0) {
        p.y = -1.93;
        p.vy = Math.abs(p.vy) * p.bounce;
        p.vx *= 0.86;
        p.vz *= 0.86;
      }

      const lifeT = clamp01(p.age / p.life);
      const fade = 1 - smoothstep(0.58, 1.0, lifeT);
      const colorT = smoothstep(0.05, 0.45, lifeT);

      pyroPos[i * 3] = p.x;
      pyroPos[i * 3 + 1] = p.y;
      pyroPos[i * 3 + 2] = p.z;

      pyroCol[i * 3] = lerp(p.r0, p.r1, colorT) * fade;
      pyroCol[i * 3 + 1] = lerp(p.g0, p.g1, colorT) * fade;
      pyroCol[i * 3 + 2] = lerp(p.b0, p.b1, colorT) * fade;
    }

    // Integrate steam pool
    for (let i = 0; i < steamMax; i += 1) {
      const s = steamPool[i];
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= s.life) {
        s.active = false;
        steamPos[i * 3 + 1] = -999;
        continue;
      }
      const damp = Math.max(0, 1 - 1.7 * dt);
      s.vx *= damp;
      s.vy = s.vy * damp + 0.72 * dt;
      s.vz *= damp;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;

      const lifeT = clamp01(s.age / s.life);
      const alpha = Math.sin(lifeT * Math.PI) * 0.88;
      steamPos[i * 3] = s.x;
      steamPos[i * 3 + 1] = s.y;
      steamPos[i * 3 + 2] = s.z;
      steamCol[i * 3] = cSteamTint.r * alpha;
      steamCol[i * 3 + 1] = cSteamTint.g * alpha;
      steamCol[i * 3 + 2] = cSteamTint.b * alpha;
    }

    pyroGeo.attributes.position.needsUpdate = true;
    pyroGeo.attributes.color.needsUpdate = true;
    steamGeo.attributes.position.needsUpdate = true;
    steamGeo.attributes.color.needsUpdate = true;
  };

  const resetAndSimulateTo = (targetSec) => {
    for (let i = 0; i < pyroMax; i += 1) {
      pyroPool[i].active = false;
      pyroPos[i * 3 + 1] = -999;
    }
    for (let i = 0; i < steamMax; i += 1) {
      steamPool[i].active = false;
      steamPos[i * 3 + 1] = -999;
    }
    pyroCursor = 0;
    steamCursor = 0;
    revealBurstFired = false;
    simRng = createSeededRng(0x57a1d10);

    const step = 1 / 45;
    let startSim = 0;
    if (targetSec > 2.6) {
      startSim = Math.max(0, targetSec - 2.4);
      if (startSim > revealSec + 0.05) {
        revealBurstFired = true;
      }
    }
    for (let s = startSim; s < targetSec; s += step) {
      stepParticles(s, Math.min(step, targetSec - s));
    }
    lastSec = targetSec;
  };

  const _beamTarget = new THREE.Vector3();
  const _beamAxis = new THREE.Vector3();
  const _toCam = new THREE.Vector3();
  const _beamRight = new THREE.Vector3();
  const _beamFwd = new THREE.Vector3();
  const _beamMat4 = new THREE.Matrix4();

  const onResize = () => {
    const w = mountEl.clientWidth || globalThis.innerWidth || 1440;
    const h = mountEl.clientHeight || globalThis.innerHeight || 900;
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };
  globalThis.addEventListener?.('resize', onResize);

  return {
    update(elapsedMs) {
      const sec = Math.max(0, (Number(elapsedMs) || 0) / 1000);
      if (sec < lastSec || (sec - lastSec) > 2.5) {
        resetAndSimulateTo(sec);
      } else if (sec > lastSec) {
        const delta = sec - lastSec;
        const substeps = clamp(Math.ceil(delta / 0.035), 1, 12);
        const subDt = delta / substeps;
        for (let i = 1; i <= substeps; i += 1) {
          stepParticles(lastSec + subDt * i, subDt);
        }
        lastSec = sec;
      }

      /* -------------------------------------------- A. Camera Choreography */
      let camX = 0;
      let camY = 0.36;
      let camZ = 14.2;
      let lookY = 0.44;
      let lookZ = -35.0;
      let fov = 53;

      if (sec < doorsSec) {
        const k = easeInOutCubic(sec / Math.max(0.1, doorsSec));
        camZ = lerp(14.2, -6.5, k);
        camY = 0.36 + Math.sin(sec * 5.8) * 0.03 * (1 - k * 0.4);
        camX = Math.sin(sec * 2.4) * 0.03;
        lookY = 0.52;
        lookZ = -28.0;
        fov = 53;
      } else if (sec < nationSec) {
        const k = easeInOutCubic((sec - doorsSec) / Math.max(0.1, nationSec - doorsSec));
        camZ = lerp(-6.5, -21.0, k);
        camY = lerp(0.36, 0.58, k);
        camX = Math.sin(sec * 1.6) * 0.04;
        lookY = lerp(0.52, 1.18, k);
        lookZ = lerp(-28.0, -39.0, k);
        fov = lerp(53, 59.0, k);
      } else if (sec < revealSec) {
        const k = easeOutCubic((sec - nationSec) / Math.max(0.1, revealSec - nationSec));
        camZ = lerp(-21.0, -23.1, k);
        camY = lerp(0.58, 0.72, k) + Math.sin(sec * 1.05) * 0.04;
        camX = Math.sin((sec - nationSec) * 0.68) * 0.28;
        lookY = lerp(1.18, 1.32, k);
        lookZ = -39.5;
        fov = 59.0;
      } else {
        const rk = easeOutCubic((sec - revealSec) / Math.max(0.1, settleSec - revealSec));
        const slamElapsed = sec - revealSec;
        const slamPunch = slamElapsed < 0.42
          ? Math.sin((slamElapsed / 0.42) * Math.PI) * 0.26 * (1 - slamElapsed / 0.42)
          : 0;
        const shakeAmp = slamElapsed < 0.34 ? (1 - slamElapsed / 0.34) * 0.08 : 0;
        const shakeX = shakeAmp * Math.sin(slamElapsed * 68.0);
        const shakeY = shakeAmp * Math.cos(slamElapsed * 53.0);

        camZ = lerp(-23.1, -23.8, rk) - slamPunch;
        camY = lerp(0.72, 0.66, rk) + Math.sin(sec * 0.5) * 0.055 + shakeY;
        camX = Math.sin((sec - nationSec) * 0.45) * 0.44 + shakeX;
        lookY = 1.24;
        lookZ = -39.5;
        fov = lerp(59.0, 59.8, rk);
      }

      if (Math.abs(camera.fov - fov) > 0.02) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
      camera.position.set(camX, camY, camZ);
      camera.lookAt(0, lookY, lookZ);

      /* -------------------------------------------- B. Tunnel Arches, Dust & Overhead Pools */
      const tunnelPresence = 1 - smoothstep(doorsSec + 0.95, nationSec + 0.55, sec);
      for (const arch of archFrames) {
        const chase = 0.5 + 0.5 * Math.sin(sec * 7.8 - arch.index * 0.62);
        const distAhead = camZ - arch.z;
        const proximityBoost = distAhead > -1 && distAhead < 14
          ? (1 - Math.abs(distAhead - 5.5) / 8.5) * 0.24
          : 0;
        arch.ledMat.opacity = clamp(0.5 + chase * 0.46 + proximityBoost, 0.28, 1.0);
        arch.reflPoolMat.opacity = (0.1 + chase * 0.14) * (0.4 + 0.6 * tunnelPresence);
      }
      sideReflMat.opacity = 0.2 * (0.35 + 0.65 * tunnelPresence);

      const arenaReveal = smoothstep(doorsSec + 0.05, nationSec + 0.15, sec);
      const revealSurge = sec >= revealSec
        ? 1 + 0.3 * (1 - smoothstep(revealSec, revealSec + 1.4, sec))
        : 1;

      // Single dynamic hero light smoothly transitions from leading tunnel illumination -> arena stage key
      heroFollowLight.position.set(
        0,
        lerp(2.4, 7.2, arenaReveal),
        lerp(clamp(camZ - 6.2, -18.5, 12.5), -33.2, arenaReveal),
      );
      heroFollowLight.intensity = lerp(3.4, 4.4 * revealSurge, arenaReveal);

      for (let i = 0; i < tunnelPools.length; i += 1) {
        const tp = tunnelPools[i];
        tp.mat.opacity = (0.1 + 0.03 * Math.sin(sec * 2.4 + i)) * tunnelPresence;
      }

      if (tunnelPresence > 0.02) {
        dustMat.opacity = 0.48 * tunnelPresence;
        for (let i = 0; i < dustCount; i += 1) {
          const ph = dustPhases[i];
          dustPos[i * 3] = dustBase[i * 3] + Math.sin(sec * 0.7 + ph) * 0.14;
          dustPos[i * 3 + 1] = dustBase[i * 3 + 1] + Math.cos(sec * 0.55 + ph * 1.3) * 0.1;
          dustPos[i * 3 + 2] = dustBase[i * 3 + 2] + Math.sin(sec * 0.4 + ph * 0.7) * 0.08;
        }
        dustGeo.attributes.position.needsUpdate = true;
      } else {
        dustMat.opacity = 0;
      }

      /* -------------------------------------------- C. Blast Doors, Latches & Architectural Golden Breach Shafts */
      const seamBuild = smoothstep(doorsSec - 0.34, doorsSec + 0.04, sec);
      const latchRetract = easeOutCubic((sec - (doorsSec - 0.14)) / 0.26);
      const doorRaw = clamp01((sec - doorsSec) / Math.max(0.25, nationSec - doorsSec));
      const doorOpen = lerp(easeInOutCubic(doorRaw), easeOutCubic(doorRaw), 0.42);

      for (const l of hydraulicLatches) {
        l.boltGrp.position.x = l.baseX + l.sideDir * latchRetract * 0.46;
      }
      latchLedMat.color.copy(clubAccent).lerp(cWhiteHot, latchRetract * 0.78);

      leftDoor.position.x = -2.28 - doorOpen * 5.25;
      rightDoor.position.x = 2.28 + doorOpen * 5.25;
      leftDoor.rotation.y = doorOpen * 0.26;
      rightDoor.rotation.y = -doorOpen * 0.26;

      doorSeamGlowMat.opacity = 0.64 + seamBuild * 0.36;

      const crackEnv = (0.28 * smoothstep(0.4, 1.0, sec) + 0.72 * seamBuild)
        * (1 - smoothstep(doorsSec + 0.22, doorsSec + 0.52, sec));
      crackMat.opacity = crackEnv * 0.78;

      const shaftEnv = smoothstep(doorsSec - 0.02, doorsSec + 0.35, sec)
        * (1 - smoothstep(doorsSec + 0.85, nationSec + 0.15, sec));
      for (const bs of breachShafts) {
        bs.mat.opacity = shaftEnv * 0.18;
      }

      /* -------------------------------------------- D. Stadium Bowl, LED Ribbon, Crowd Flashes & Feathered Beams */
      ribbonTex.offset.x = (sec * 0.055) % 1;
      ribbonFloorMat.opacity = (0.14 + arenaReveal * 0.16) * revealSurge;

      for (let i = 0; i < floodBeams.length; i += 1) {
        const fb = floodBeams[i];
        const swaySpeed = sec >= settleSec ? 0.55 : 1.05;
        const swayAmp = sec >= settleSec ? 4.4 : 3.6;
        const swayX = Math.sin(sec * swaySpeed + i * 1.15) * swayAmp;
        const swayZ = Math.cos(sec * (swaySpeed * 0.78) + i * 0.85) * 2.2;

        _beamTarget.set(
          fb.baseTarget.x + swayX,
          fb.baseTarget.y,
          fb.baseTarget.z + swayZ,
        );
        _beamAxis.subVectors(fb.origin, _beamTarget).normalize();
        _toCam.subVectors(camera.position, fb.origin).normalize();
        _beamRight.crossVectors(_toCam, _beamAxis);
        if (_beamRight.lengthSq() < 1e-4) _beamRight.set(1, 0, 0);
        _beamRight.normalize();
        _beamFwd.crossVectors(_beamRight, _beamAxis).normalize();
        _beamMat4.makeBasis(_beamRight, _beamAxis, _beamFwd);
        fb.pivot.quaternion.setFromRotationMatrix(_beamMat4);

        const shimmer = 0.88 + 0.12 * Math.sin(sec * 2.1 + i * 1.7);
        fb.mat.opacity = arenaReveal * fb.baseOpacity * shimmer * (isFranchise ? 1.14 : 1.0);
      }

      for (let i = 0; i < floodSprites.length; i += 1) {
        const fs = floodSprites[i];
        const pulse = 0.86 + 0.14 * Math.sin(sec * 2.6 + i * 1.3);
        fs.mat.opacity = arenaReveal * 0.86 * pulse * revealSurge;
      }

      crowdMat.opacity = arenaReveal * 0.94;
      if (arenaReveal > 0.02) {
        const excitement = sec >= revealSec ? 1.35 : 1.0;
        for (let i = 0; i < crowdCount; i += 1) {
          const ph = crowdMeta[i * 3];
          const spd = crowdMeta[i * 3 + 1];
          const isShutter = crowdMeta[i * 3 + 2] > 0.5;
          const wave = 0.5 + 0.5 * Math.sin(sec * spd * excitement + ph);
          const lum = isShutter
            ? (0.1 + (wave ** 14) * 1.0)
            : (0.15 + (wave ** 4) * 0.44);
          crowdCurCol[i * 3] = crowdBaseCol[i * 3] * lum;
          crowdCurCol[i * 3 + 1] = crowdBaseCol[i * 3 + 1] * lum;
          crowdCurCol[i * 3 + 2] = crowdBaseCol[i * 3 + 2] * lum;
        }
        crowdGeo.attributes.color.needsUpdate = true;
      }

      /* -------------------------------------------- E. Walkout Pedestal, Twin Pyro Plumes & Shockwave */
      pedArcGroup.rotation.y = sec * 0.38;
      pedRingOuterMat.opacity = 0.68 + arenaReveal * 0.28 * (0.85 + 0.15 * Math.sin(sec * 3.5));
      pedFloorGlowMat.opacity = (0.18 + arenaReveal * 0.22) * revealSurge;

      const flareEndSec = Math.max(revealSec + 1.15, 7.95);
      const flareActive = sec >= flaresSec && sec <= flareEndSec;
      const flareEnv = flareActive
        ? smoothstep(flaresSec, flaresSec + 0.16, sec) * (1 - smoothstep(flareEndSec - 0.65, flareEndSec, sec))
        : 0;
      const flickerL = 0.84 + 0.16 * Math.sin(sec * 37.0) * Math.cos(sec * 23.0);
      const flickerR = 0.84 + 0.16 * Math.cos(sec * 31.0) * Math.sin(sec * 19.0);
      const revealFlareBoost = Math.abs(sec - revealSec) < 0.7 ? 1.2 : 1.0;

      cannonGlowSprites[0].mat.opacity = clamp01(flareEnv * 0.68 * flickerL * revealFlareBoost);
      cannonGlowSprites[1].mat.opacity = clamp01(flareEnv * 0.68 * flickerR * revealFlareBoost);
      cannonGlowSprites[0].sprite.scale.set(
        1.5 + flareEnv * 0.45 * flickerL,
        2.0 + flareEnv * 0.85 * flickerL,
        1,
      );
      cannonGlowSprites[1].sprite.scale.set(
        1.5 + flareEnv * 0.45 * flickerR,
        2.0 + flareEnv * 0.85 * flickerR,
        1,
      );

      // Richly tinted cold-spark vertical plumes (NEVER washed-out pure white!)
      cannonPlumes[0].mat.opacity = clamp01(flareEnv * 0.46 * flickerL * revealFlareBoost);
      cannonPlumes[1].mat.opacity = clamp01(flareEnv * 0.46 * flickerR * revealFlareBoost);
      cannonPlumes[0].grp.scale.set(
        0.92 + flareEnv * 0.15 * flickerL,
        0.78 + flareEnv * 0.36 * flickerL * revealFlareBoost,
        1,
      );
      cannonPlumes[1].grp.scale.set(
        0.92 + flareEnv * 0.15 * flickerR,
        0.78 + flareEnv * 0.36 * flickerR * revealFlareBoost,
        1,
      );
      cannonFloorGlows[0].mat.opacity = clamp01(flareEnv * 0.56 * flickerL);
      cannonFloorGlows[1].mat.opacity = clamp01(flareEnv * 0.56 * flickerR);

      // Razor-crisp expanding 3D floor shockwave ring on Hero Card Slam (t = 6.80s -> 8.05s)
      if (sec >= revealSec && sec <= revealSec + 1.25) {
        const sk = easeOutQuart((sec - revealSec) / 1.12);
        const sScale = 1.0 + sk * 12.2;
        shockCore.scale.set(sScale, sScale, 1);
        shockCoreMat.opacity = (1 - sk) * 0.96;

        const hk = easeOutCubic((sec - revealSec) / 1.25);
        const hScale = 1.0 + hk * 14.4;
        shockHalo.scale.set(hScale, hScale, 1);
        shockHaloMat.opacity = (1 - hk) * 0.66;
      } else {
        shockCoreMat.opacity = 0;
        shockHaloMat.opacity = 0;
      }

      renderer.render(scene, camera);
    },

    destroy() {
      globalThis.removeEventListener?.('resize', onResize);
      for (const item of disposables) {
        try {
          item.dispose?.();
        } catch {
          // Ignore disposal errors during teardown
        }
      }
      disposables.length = 0;
      try {
        renderer.dispose();
        renderer.forceContextLoss?.();
        renderer.domElement?.remove();
      } catch {
        // Ignore context loss errors
      }
    },
  };
}
