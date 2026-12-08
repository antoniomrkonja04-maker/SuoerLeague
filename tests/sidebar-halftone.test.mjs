import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHalftoneFallback,
  FOOTER,
  HALFTONE_FADES,
  HALFTONE_SHADER,
  HEADER,
  hexToOklab,
  isDarkHex,
  mountSidebarHalftone,
  SUPER_LEAGUE_HALFTONE_CONFIG,
  toLabArray,
  VERT,
} from '../src/sidebar-halftone.mjs';

test('SUPER_LEAGUE_HALFTONE_CONFIG preserves Super League dark-blue, obsidian-black, and neon-yellow palette', () => {
  assert.equal(SUPER_LEAGUE_HALFTONE_CONFIG.background, '#03060d');
  assert.equal(isDarkHex(SUPER_LEAGUE_HALFTONE_CONFIG.background), true);
  assert.equal(SUPER_LEAGUE_HALFTONE_CONFIG.colors[0], '#070e1f');
  assert.equal(SUPER_LEAGUE_HALFTONE_CONFIG.colors.at(-1), '#e8ff00');
  assert.ok(SUPER_LEAGUE_HALFTONE_CONFIG.colors.length >= 4 && SUPER_LEAGUE_HALFTONE_CONFIG.colors.length <= 6);

  // Neutral silver bridge has chroma < 0.02 so OKLCH ramp transitions cleanly from royal blue to neon yellow
  const bridge = hexToOklab(SUPER_LEAGUE_HALFTONE_CONFIG.colors[3]);
  const bridgeChroma = Math.hypot(bridge[1], bridge[2]);
  assert.ok(bridgeChroma < 0.02, `Expected neutral bridge chroma < 0.02, got ${bridgeChroma}`);
});

test('toLabArray converts Super League hex colors to OKLab Float32Array and buildHalftoneFallback generates dot pattern', () => {
  const { data, count } = toLabArray(SUPER_LEAGUE_HALFTONE_CONFIG.colors);
  assert.equal(count, SUPER_LEAGUE_HALFTONE_CONFIG.colors.length);
  assert.equal(data.length, 18);
  assert.ok(data[0] >= 0 && data[0] <= 1);
  // Last color (#e8ff00) has high lightness
  const lastOffset = (count - 1) * 3;
  assert.ok(data[lastOffset] > 0.9, `Expected bright neon-yellow L > 0.9, got ${data[lastOffset]}`);

  const fallback = buildHalftoneFallback(SUPER_LEAGUE_HALFTONE_CONFIG.colors, 7, '#03060d');
  assert.match(fallback, /^radial-gradient\(#11244d 1\.4\d*px, transparent 1\.9\d*px\) 0 0 \/ 7px 7px, #03060d$/);
});

test('Halftone GLSL shaders include verbatim uibrik vertex, header, halftone shade, and footer routines', () => {
  assert.match(VERT, /#version 300 es/);
  assert.match(HEADER, /vec3 paletteRampLch\(float x\)/);
  assert.match(HEADER, /vec3 mixLch\(vec3 a, vec3 b, float t\)/);
  assert.match(HALFTONE_SHADER, /float toneAt\(vec2 q, float t\)/);
  assert.match(HALFTONE_SHADER, /float fadeAt\(vec2 uv\)/);
  assert.match(HALFTONE_SHADER, /float liquidTrail\(vec2 p, float R, float t\)/);
  assert.match(HALFTONE_SHADER, /vec3 shade\(vec2 frag\)/);
  assert.match(FOOTER, /outColor = vec4\(c, 1\.0\);/);
  assert.deepEqual(HALFTONE_FADES, { edges: 0, top: 1, bottom: 2, left: 3, right: 4 });
});

test('mountSidebarHalftone gracefully falls back when WebGL2 is unavailable', () => {
  const props = new Map();
  const classes = new Set();
  const prepended = [];
  const fakeBox = {
    dataset: {},
    style: { setProperty: (k, v) => props.set(k, v) },
    classList: { add: (c) => classes.add(c) },
    querySelector: () => null,
    prepend: (node) => prepended.push(node),
  };
  const originalDoc = globalThis.document;
  globalThis.document = {
    createElement: (tag) => ({
      tagName: tag.toUpperCase(),
      className: '',
      setAttribute() {},
      getContext: () => null,
    }),
  };
  try {
    const controller = mountSidebarHalftone(fakeBox);
    assert.ok(controller);
    assert.equal(fakeBox.dataset.halftoneFallback, 'true');
    assert.equal(classes.has('has-halftone-bg'), true);
    assert.ok(props.get('--sidebar-halftone-fallback')?.includes('radial-gradient'));
    assert.equal(prepended.length, 1);
  } finally {
    globalThis.document = originalDoc;
  }
});
