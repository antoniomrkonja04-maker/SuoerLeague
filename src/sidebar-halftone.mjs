// Exact uibrik Halftone WebGL2 shader background adapted as a zero-dependency ES module
// configured with the Super League obsidian / midnight-navy / royal-blue / neon-yellow palette.

export const VERT = /* glsl */ `#version 300 es
// one triangle that covers the whole canvas, no buffers needed
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

export const NOISE = /* glsl */ `
// 3D simplex noise by Ian McEwan, Ashima Arts, and Stefan Gustavson.
// Copyright (C) 2011 Ashima Arts. Copyright (C) 2011-2016 Stefan Gustavson.
// Distributed under the MIT License: https://github.com/stegu/webgl-noise
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}
`;

export const HEADER = /* glsl */ `#version 300 es
precision highp float;

uniform vec2 u_res;        // canvas size, device px
uniform float u_dpr;       // device px per css px
uniform float u_time;      // animation clock, seconds (already scaled by speed)
uniform float u_age;       // seconds of motion played since the surface first showed; large when still
uniform vec2 u_pointer;    // pointer position, device px, y up
uniform float u_pointerAmt; // 0..1, eased: how present the pointer is
uniform vec2 u_trail;      // a lazier point following u_pointer, device px, y up
uniform vec3 u_colors[6];  // palette, OKLab
uniform int u_count;       // palette size
uniform vec3 u_bg;         // page background, OKLab
uniform float u_dark;      // 0 light .. 1 dark, eased during a theme change
uniform float u_grain;     // film grain strength
uniform float u_grainSize; // grain speck size, device px
uniform vec3 u_ripples[3]; // click rings: position (device px, y up) and age (seconds)
uniform vec3 u_trailPts[16]; // the pointer's recent path, newest first: position and strength 0..1
uniform int u_trailCount;

out vec4 outColor;

// "Hash without Sine", Copyright (c) 2014 David Hoskins. MIT License:
// https://www.shadertoy.com/view/4djSRW
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

${NOISE}
vec3 oklabToLinear(vec3 c) {
  float l = c.x + 0.3963377774 * c.y + 0.2158037573 * c.z;
  float m = c.x - 0.1055613458 * c.y - 0.0638541728 * c.z;
  float s = c.x - 0.0894841775 * c.y - 1.2914855480 * c.z;
  l = l * l * l; m = m * m * m; s = s * s * s;
  return vec3(
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
  );
}

vec3 linearToSrgb(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

// mixes two OKLab colours in OKLCH: lightness and chroma blend straight, hue goes the short way
// round, so the middle of a mix stays as vivid as its ends instead of passing through grey
vec3 mixLch(vec3 a, vec3 b, float t) {
  float ca = length(a.yz);
  float cb = length(b.yz);
  float ha = atan(a.z, a.y);
  float hb = atan(b.z, b.y);
  // a near-grey has no real hue of its own: borrow the other colour's
  if (ca < 0.02) ha = hb;
  if (cb < 0.02) hb = ha;
  float dh = mod(hb - ha + 3.14159265, 6.2831853) - 3.14159265;
  float h = ha + dh * t;
  float c = mix(ca, cb, t);
  return vec3(mix(a.x, b.x, t), c * cos(h), c * sin(h));
}

// palette as a ramp, blended in OKLCH: 0 is the first colour, 1 the last
vec3 paletteRampLch(float x) {
  float f = clamp(x, 0.0, 1.0) * float(u_count - 1);
  int i = min(int(floor(f)), u_count - 2);
  return mixLch(u_colors[i], u_colors[i + 1], smoothstep(0.0, 1.0, f - float(i)));
}
`;

export const HALFTONE_SHADER = /* glsl */ `
uniform float u_cell;      // dot spacing, css px
uniform float u_dotSize;   // largest dot, as a share of the spacing
uniform float u_minDot;    // smallest dot, as a share of the largest
uniform float u_angle;     // grid angle, degrees
uniform float u_frequency; // size of the ribbons; higher is busier
uniform float u_flow;      // how much the ribbons curl
uniform float u_bandWidth; // thickness of the ribbons
uniform float u_contrast;  // tone contrast
uniform float u_glow;      // light spilling around bright dots
uniform float u_softness;  // blur on each dot's edge
uniform float u_fade;      // how much the dots fade out (see u_fadeFrom)
uniform float u_fadeFrom;  // 0 edges, 1 top, 2 bottom, 3 left, 4 right
uniform float u_radius;    // width of the pointer trail, css px
uniform float u_trailAmt;  // how strongly the trail lights the dots

float fbm(vec3 p) {
  return snoise(p) * 0.78 + snoise(p * 2.03 + 7.1) * 0.22;
}

// 0 dark .. 1 the middle of a ribbon of light
float toneAt(vec2 q, float t) {
  vec2 p = q * 0.55 * u_frequency;
  vec2 w = vec2(fbm(vec3(p * 0.5, t)), fbm(vec3(p * 0.5 + 5.2, t)));
  float n = fbm(vec3(p + w * u_flow * 0.7, t * 0.7));
  float bw = 0.2 * u_bandWidth;
  float v = exp(-n * n / (bw * bw));
  // broad swells so some ribbons burn brighter than others
  v *= 0.65 + 0.35 * (snoise(vec3(p * 0.35, t * 0.5)) * 0.5 + 0.5);
  return clamp((v - 0.5) * u_contrast + 0.5, 0.0, 1.0);
}

// 1 where dots stay, falling to 0 where they fade out
float fadeAt(vec2 uv) {
  float k;
  if (u_fadeFrom < 0.5) k = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)) * 2.0;
  else if (u_fadeFrom < 1.5) k = 1.0 - uv.y;
  else if (u_fadeFrom < 2.5) k = uv.y;
  else if (u_fadeFrom < 3.5) k = uv.x;
  else k = 1.0 - uv.x;
  return mix(1.0, smoothstep(0.0, 0.7, k), u_fade);
}

// The pointer's path as a liquid rather than a stroke: its edges are warped by slowly flowing noise,
// the tail spreads wider as it thins (like ink diffusing), and a soft threshold gives it a body, so
// it reads as a blob of ink with a feathered rim instead of a blurred line.
float liquidTrail(vec2 p, float R, float t) {
  vec2 q = p / (R * 2.4);
  p += vec2(snoise(vec3(q, t)), snoise(vec3(q + 7.3, t))) * R * 0.5;
  float best = 0.0;
  for (int i = 0; i < 15; i++) {
    if (i + 1 >= u_trailCount) break;
    vec3 a = u_trailPts[i];
    vec3 b = u_trailPts[i + 1];
    vec2 ab = b.xy - a.xy;
    float h = clamp(dot(p - a.xy, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0);
    float s = mix(a.z, b.z, h);
    float r = R * mix(1.2, 0.8, s);
    float d = length(p - a.xy - ab * h);
    best = max(best, exp(-d * d / (r * r)) * s);
  }
  if (u_trailCount == 1) {
    float d = length(p - u_trailPts[0].xy);
    best = exp(-d * d / (R * R)) * u_trailPts[0].z;
  }
  return mix(best, smoothstep(0.05, 0.8, best), 0.7);
}

vec3 shade(vec2 frag) {
  float t = u_time * 0.08;
  float a = radians(u_angle);
  mat2 rot = mat2(cos(a), sin(a), -sin(a), cos(a));
  float cs = u_cell * u_dpr;
  vec2 g = rot * frag / cs;
  vec2 cell = floor(g) + 0.5;
  vec2 center = transpose(rot) * (cell * cs);

  float tone = toneAt(center / u_res.y, t);
  float R = u_radius * u_dpr;
  float rest = exp(-pow(length(center - u_pointer) / R, 2.0));
  float trail = u_pointerAmt * max(liquidTrail(center, R, u_time * 0.5), rest * 0.6);
  tone = clamp(tone + trail * u_trailAmt, 0.0, 1.0);
  float fade = fadeAt(center / u_res);
  tone *= fade;

  // every dot stays on the grid; light makes it bigger and brighter
  float r = 0.5 * cs * u_dotSize * mix(u_minDot, 1.0, sqrt(tone)) * fade;
  float soft = 0.6 + u_softness * cs * 0.25;
  float d = length((g - cell) * cs);
  float m = 1.0 - smoothstep(r - soft, r + soft, d);

  vec3 bg = oklabToLinear(u_bg);
  vec3 dotColor = oklabToLinear(paletteRampLch(tone));
  // a faint glow between the brightest dots
  vec3 base = bg + dotColor * u_glow * 0.12 * tone * tone;
  return mix(base, dotColor, m);
}
`;

export const FOOTER = /* glsl */ `
void main() {
  vec3 c = linearToSrgb(shade(gl_FragCoord.xy));
  // grain, plus a touch of per-pixel dither so slow gradients never band
  c += (hash12(floor(gl_FragCoord.xy / u_grainSize)) - 0.5) * u_grain;
  c += (hash12(gl_FragCoord.xy + 17.0) - 0.5) * (1.5 / 255.0);
  outColor = vec4(c, 1.0);
}
`;

export const HALFTONE_FADES = Object.freeze({
  edges: 0,
  top: 1,
  bottom: 2,
  left: 3,
  right: 4,
});

// Super League dark-blue, obsidian-black, cool-silver neutral bridge (clean OKLCH ramp), and neon-yellow peaks
export const SUPER_LEAGUE_HALFTONE_CONFIG = Object.freeze({
  colors: ['#070e1f', '#11244d', '#1d4ed8', '#a9b0ba', '#d4f200', '#e8ff00'],
  background: '#03060d',
  spacing: 7,
  dotSize: 0.94,
  minDot: 0.28,
  angle: 0,
  frequency: 1.5,
  flow: 1.25,
  bandWidth: 1.02,
  contrast: 1.14,
  glow: 0.54,
  softness: 0,
  fade: 0.08,
  fadeFrom: 'right',
  speed: 0.85,
  seed: 0,
  grain: 0,
  grainSize: 1,
  animate: true,
  interactive: true,
  radius: 76,
  trailStrength: 0.88,
  trailLength: 0.95,
  follow: 0.55,
  maxDpr: 2,
  maxFps: 60,
});

const MAX_COLORS = 6;
const TRAIL = 16;
const QUALITY = [1, 0.75, 0.5];
const SLOW_FRAME = 1 / 48;
const WARM_UP = 0.75;

const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

const parseHex = (hex) => {
  let h = String(hex ?? '').trim().replace(/^#/, '');
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16);
  if (Number.isNaN(n)) return [0.5, 0.5, 0.5];
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

export function hexToOklab(hex) {
  const [r, g, b] = parseHex(hex).map(toLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

export function isDarkHex(hex) {
  return hexToOklab(hex)[0] < 0.6;
}

export function toLabArray(colors = SUPER_LEAGUE_HALFTONE_CONFIG.colors) {
  const list = (Array.isArray(colors) ? colors : []).filter(Boolean).slice(0, MAX_COLORS);
  if (list.length === 0) list.push('#2454b5');
  if (list.length === 1) list.push(list[0]);
  const data = new Float32Array(MAX_COLORS * 3);
  list.forEach((c, i) => data.set(hexToOklab(c), i * 3));
  return { data, count: list.length };
}

export function buildHalftoneFallback(colors = SUPER_LEAGUE_HALFTONE_CONFIG.colors, spacing = 7, background = '#03060d') {
  const dot = colors[1] ?? colors[0] ?? '#11244d';
  const radius = spacing * 0.2;
  return `radial-gradient(${dot} ${radius}px, transparent ${radius + 0.5}px) 0 0 / ${spacing}px ${spacing}px, ${background}`;
}

function compileShader(gl, type, src) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
    console.error(gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function createProgram(gl, vert, frag) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vert);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, frag);
  if (!vs || !fs) return null;
  const program = gl.createProgram();
  if (!program) return null;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
    console.error(gl.getProgramInfoLog(program));
    return null;
  }
  return program;
}

function linkProgram(gl, vert, frag, stale) {
  const ext = gl.getExtension('KHR_parallel_shader_compile');
  if (!ext) return Promise.resolve(createProgram(gl, vert, frag));
  const shaders = [
    [gl.VERTEX_SHADER, vert],
    [gl.FRAGMENT_SHADER, frag],
  ].map(([type, src]) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  });
  const program = gl.createProgram();
  for (const s of shaders) gl.attachShader(program, s);
  gl.linkProgram(program);
  return new Promise((resolve) => {
    const done = (ok) => {
      if (!ok && !gl.isContextLost()) {
        for (const s of shaders) {
          const log = gl.getShaderInfoLog(s);
          if (log) console.error(log);
        }
        console.error(gl.getProgramInfoLog(program));
      }
      for (const s of shaders) gl.deleteShader(s);
      if (!ok) gl.deleteProgram(program);
      resolve(ok ? program : null);
    };
    const poll = () => {
      if (stale?.() || gl.isContextLost()) return done(false);
      if (!gl.getProgramParameter(program, ext.COMPLETION_STATUS_KHR)) {
        requestAnimationFrame(poll);
        return;
      }
      done(Boolean(gl.getProgramParameter(program, gl.LINK_STATUS)));
    };
    poll();
  });
}

function isSoftwareWebGL(gl) {
  try {
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    if (!debugInfo) return false;
    const renderer = String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || '');
    return /swiftshader|llvmpipe|software|mesa offscreen|angle.*swiftshader/i.test(renderer);
  } catch {
    return false;
  }
}

const activeMounts = new WeakMap();

export function mountSidebarHalftone(box, overrides = {}) {
  if (!box) return null;
  const existing = activeMounts.get(box);
  if (existing) {
    existing.wake();
    return existing;
  }

  const config = { ...SUPER_LEAGUE_HALFTONE_CONFIG, ...overrides };
  const fallbackBg = buildHalftoneFallback(config.colors, config.spacing, config.background);
  box.style.setProperty('--sidebar-halftone-fallback', fallbackBg);
  box.classList.add('has-halftone-bg');

  if (!box.querySelector('.sidebar-halftone-scrim')) {
    const scrim = document.createElement('div');
    scrim.className = 'sidebar-halftone-scrim';
    scrim.setAttribute('aria-hidden', 'true');
    box.prepend(scrim);
  }

  const cv = document.createElement('canvas');
  cv.setAttribute('aria-hidden', 'true');
  cv.setAttribute('data-testid', 'sidebar-halftone-canvas');
  cv.className = 'sidebar-halftone-canvas';

  const context = cv.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'low-power',
  });

  if (!context) {
    box.dataset.halftoneFallback = 'true';
    const noopController = { wake() {}, dispose() {} };
    activeMounts.set(box, noopController);
    return noopController;
  }

  const gl = context;
  const softwareGl = isSoftwareWebGL(gl);
  const effectiveMaxDpr = softwareGl ? 1 : config.maxDpr;
  const effectiveMaxFps = softwareGl ? 15 : config.maxFps;
  const fragSource = HEADER + HALFTONE_SHADER + FOOTER;

  let dead = false;
  let program = null;
  let locs = new Map();
  let stopRun = null;
  let wakeRun = () => {};
  let updateColorsRun = (nextColors) => {
    if (!Array.isArray(nextColors) || !nextColors.length) return;
    config.colors = [...nextColors];
    const nextFallback = buildHalftoneFallback(config.colors, config.spacing, config.background);
    box.style.setProperty('--sidebar-halftone-fallback', nextFallback);
  };

  const loc = (name) => {
    if (!locs.has(name)) locs.set(name, gl.getUniformLocation(program, name));
    return locs.get(name);
  };

  const buildSync = () => {
    program = createProgram(gl, VERT, fragSource);
    locs = new Map();
    if (program) gl.useProgram(program);
    return Boolean(program);
  };

  const firstBuild = async () => {
    program = await linkProgram(gl, VERT, fragSource, () => dead);
    locs = new Map();
    if (program) gl.useProgram(program);
    return Boolean(program);
  };

  function run() {
    box.prepend(cv);
    box.dataset.halftoneReady = 'true';
    cv.dataset.halftoneReady = 'true';

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    let cssW = 1;
    let cssH = 1;
    let step = 0;
    let quality = QUALITY[0];
    let visible = true;
    let lost = false;
    let raf = 0;
    let last = 0;
    let due = 0;
    let time = 12;
    let age = 0;
    let judged = 0;
    let frames = 0;

    let palette = toLabArray(config.colors);
    const bgLab = hexToOklab(config.background);
    updateColorsRun = (nextColors) => {
      if (!Array.isArray(nextColors) || !nextColors.length) return;
      config.colors = [...nextColors];
      palette = toLabArray(config.colors);
      const nextFallback = buildHalftoneFallback(config.colors, config.spacing, config.background);
      box.style.setProperty('--sidebar-halftone-fallback', nextFallback);
      if (active()) {
        renderFrame();
        schedule();
      }
    };
    const pointer = { x: 0, y: 0, lx: 0, ly: 0, tx: 0, ty: 0, amt: 0, inside: false, seen: false };
    const ringData = new Float32Array(9).fill(-10);
    const path = [];
    const pathData = new Float32Array(TRAIL * 3);

    const resize = () => {
      const r = box.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return false;
      cssW = Math.max(1, r.width);
      cssH = Math.max(1, r.height);
      const dpr = Math.min(window.devicePixelRatio || 1, effectiveMaxDpr) * quality;
      const bw = Math.max(1, Math.round(cssW * dpr));
      const bh = Math.max(1, Math.round(cssH * dpr));
      if (cv.width !== bw || cv.height !== bh) {
        cv.width = bw;
        cv.height = bh;
      }
      return true;
    };

    const renderFrame = () => {
      if (lost || !program) return;
      if (cv.width < 2 || cv.height < 2) {
        if (!resize()) return;
      }
      const scale = cv.width / cssW;
      const now = performance.now() / 1000;
      pathData.fill(0);
      path.forEach((p, i) => {
        const a = Math.min(1, (now - p.t) / config.trailLength);
        pathData.set([p.x * scale, p.y * scale, 1 - a * a * (3 - 2 * a)], i * 3);
      });

      gl.viewport(0, 0, cv.width, cv.height);
      gl.uniform2f(loc('u_res'), cv.width, cv.height);
      gl.uniform1f(loc('u_dpr'), scale);
      gl.uniform1f(loc('u_time'), time + config.seed * 37.1);
      gl.uniform1f(loc('u_age'), config.animate && config.speed > 0 && !reduce.matches ? age : 1e4);
      gl.uniform2f(loc('u_pointer'), pointer.x * scale, pointer.y * scale);
      gl.uniform2f(loc('u_trail'), pointer.lx * scale, pointer.ly * scale);
      gl.uniform1f(loc('u_pointerAmt'), pointer.amt);
      gl.uniform3fv(loc('u_colors'), palette.data);
      gl.uniform1i(loc('u_count'), palette.count);
      gl.uniform3f(loc('u_bg'), bgLab[0], bgLab[1], bgLab[2]);
      gl.uniform1f(loc('u_dark'), 1);
      gl.uniform1f(loc('u_grain'), config.grain);
      gl.uniform1f(loc('u_grainSize'), Math.max(1, config.grainSize * scale));
      gl.uniform3fv(loc('u_ripples'), ringData);
      gl.uniform3fv(loc('u_trailPts'), pathData);
      gl.uniform1i(loc('u_trailCount'), path.length);

      gl.uniform1f(loc('u_cell'), config.spacing);
      gl.uniform1f(loc('u_dotSize'), config.dotSize);
      gl.uniform1f(loc('u_minDot'), config.minDot);
      gl.uniform1f(loc('u_angle'), config.angle);
      gl.uniform1f(loc('u_frequency'), config.frequency);
      gl.uniform1f(loc('u_flow'), config.flow);
      gl.uniform1f(loc('u_bandWidth'), config.bandWidth);
      gl.uniform1f(loc('u_contrast'), config.contrast);
      gl.uniform1f(loc('u_glow'), config.glow);
      gl.uniform1f(loc('u_softness'), config.softness);
      gl.uniform1f(loc('u_fade'), config.fade);
      gl.uniform1f(loc('u_fadeFrom'), HALFTONE_FADES[config.fadeFrom] ?? 0);
      gl.uniform1f(loc('u_radius'), config.radius);
      gl.uniform1f(loc('u_trailAmt'), config.trailStrength);

      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const isBoxShown = () => {
      if (document.body?.dataset?.state === 'title') return false;
      const r = box.getBoundingClientRect();
      return r.width > 1 && r.height > 1;
    };

    const active = () => visible && !document.hidden && !lost && isBoxShown();
    const schedule = () => {
      if (!raf && active()) raf = requestAnimationFrame(tick);
    };

    const ease = (from, to, rate, dt, snap) => {
      const v = from + (to - from) * (1 - Math.exp(-rate * dt));
      return Math.abs(to - v) < snap ? to : v;
    };

    function tick(now) {
      raf = 0;
      if (!active()) {
        last = 0;
        return;
      }
      const interval = 1000 / effectiveMaxFps;
      if (last && now < due - 2) {
        raf = requestAnimationFrame(tick);
        return;
      }
      due = last && now - due < interval ? due + interval : now + interval;
      const dt = last ? Math.min((now - last) / 1000, 0.1) : 0;
      last = now;

      const still = reduce.matches;
      const moving = config.animate && config.speed > 0 && !still;
      if (moving) {
        time += dt * config.speed;
        age += dt;
      }

      const amtTo = config.interactive && !still && pointer.inside ? 1 : 0;
      pointer.amt = ease(pointer.amt, amtTo, 3.5, dt, 0.002);
      const rate = 28 * Math.pow(1 / 9, Math.min(1, Math.max(0, config.follow)));
      pointer.x = ease(pointer.x, pointer.tx, rate, dt, 0.1);
      pointer.y = ease(pointer.y, pointer.ty, rate, dt, 0.1);
      pointer.lx = ease(pointer.lx, pointer.x, rate * 0.35, dt, 0.1);
      pointer.ly = ease(pointer.ly, pointer.y, rate * 0.35, dt, 0.1);

      const t = now / 1000;
      while (path.length && t - path[path.length - 1].t > config.trailLength) path.pop();
      if (pointer.amt > 0 && config.interactive && !still) {
        const head = path[0];
        if (!head || Math.hypot(head.x - pointer.x, head.y - pointer.y) > 6) {
          path.unshift({ x: pointer.x, y: pointer.y, t });
          if (path.length > TRAIL) path.pop();
        }
      }

      renderFrame();

      if (moving && dt > 0 && age > WARM_UP && step < QUALITY.length - 1) {
        judged += dt;
        frames += 1;
        if (judged >= 1) {
          if (judged / frames > Math.max(SLOW_FRAME, 1.25 / effectiveMaxFps)) {
            quality = QUALITY[++step];
            resize();
          }
          judged = 0;
          frames = 0;
        }
      }

      const settling =
        path.length > 0 ||
        pointer.amt !== amtTo ||
        (pointer.amt > 0 &&
          (pointer.x !== pointer.tx || pointer.y !== pointer.ty || pointer.lx !== pointer.x || pointer.ly !== pointer.y));
      if (moving || settling) schedule();
      else last = 0;
    }

    wakeRun = () => {
      if (resize()) renderFrame();
      if (!raf && active()) {
        last = 0;
        raf = requestAnimationFrame(tick);
      }
    };

    const onPointer = (e) => {
      if (!isBoxShown()) return;
      const r = box.getBoundingClientRect();
      pointer.tx = e.clientX - r.left;
      pointer.ty = r.bottom - e.clientY;
      pointer.inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (!pointer.seen || pointer.amt === 0) {
        pointer.x = pointer.lx = pointer.tx;
        pointer.y = pointer.ly = pointer.ty;
        pointer.seen = true;
      }
      if (config.interactive) schedule();
    };
    const onLeave = () => {
      pointer.inside = false;
      schedule();
    };
    const onVisibility = () => {
      last = 0;
      schedule();
    };

    const ro = new ResizeObserver(() => {
      if (resize()) {
        renderFrame();
        schedule();
      }
    });
    ro.observe(box);

    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      last = 0;
      if (visible && resize()) renderFrame();
      schedule();
    });
    io.observe(box);

    const stateObserver = new MutationObserver(() => {
      if (isBoxShown()) wakeRun();
    });
    if (document.body) {
      stateObserver.observe(document.body, { attributes: true, attributeFilter: ['data-state'] });
    }

    const onLost = (e) => {
      e.preventDefault();
      lost = true;
      cancelAnimationFrame(raf);
      raf = 0;
    };
    const onRestored = () => {
      lost = false;
      if (buildSync()) {
        resize();
        renderFrame();
        schedule();
      } else {
        cv.remove();
        box.dataset.halftoneFallback = 'true';
      }
    };

    window.addEventListener('pointermove', onPointer, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
    window.addEventListener('blur', onLeave);
    document.addEventListener('visibilitychange', onVisibility);
    reduce.addEventListener('change', onVisibility);
    cv.addEventListener('webglcontextlost', onLost);
    cv.addEventListener('webglcontextrestored', onRestored);

    if (resize()) {
      renderFrame();
    }
    schedule();

    return () => {
      cancelAnimationFrame(raf);
      wakeRun = () => {};
      ro.disconnect();
      io.disconnect();
      stateObserver.disconnect();
      window.removeEventListener('pointermove', onPointer);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('blur', onLeave);
      document.removeEventListener('visibilitychange', onVisibility);
      reduce.removeEventListener('change', onVisibility);
      cv.removeEventListener('webglcontextlost', onLost);
      cv.removeEventListener('webglcontextrestored', onRestored);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      cv.remove();
    };
  }

  void firstBuild().then((ok) => {
    if (dead) return;
    if (!ok) {
      box.dataset.halftoneFallback = 'true';
      return;
    }
    stopRun = run();
  });

  const controller = {
    wake() {
      wakeRun();
    },
    setColors(nextColors) {
      updateColorsRun(nextColors);
    },
    dispose() {
      dead = true;
      activeMounts.delete(box);
      if (stopRun) {
        stopRun();
      } else {
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      }
    },
  };

  activeMounts.set(box, controller);
  return controller;
}

export function wakeSidebarHalftone(rootEl = document) {
  const sidebar = rootEl?.querySelector?.('.sidebar');
  if (!sidebar) return null;
  return mountSidebarHalftone(sidebar);
}

export function updateSidebarHalftoneColors(colors, rootEl = document) {
  const sidebar = rootEl?.querySelector?.('.sidebar');
  if (!sidebar) return null;
  const ctrl = activeMounts.get(sidebar) || mountSidebarHalftone(sidebar, { colors });
  ctrl?.setColors?.(colors);
  return ctrl;
}
