import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  animateNumericCounters,
  hydrateGraphMotion,
  mountUiMotionPolish,
  triggerViewTransition,
} from '../src/ui-motion-polish.mjs';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const CSS_PATH = path.join(ROOT_DIR, 'styles-animations.css');
const JS_PATH = path.join(ROOT_DIR, 'src', 'ui-motion-polish.mjs');

const EMOJI_REGEX = /[\p{Extended_Pictographic}\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

test('styles-animations.css exists and covers all cohesive Super League motion systems', () => {
  assert.equal(fs.existsSync(CSS_PATH), true, 'styles-animations.css must exist');
  const css = fs.readFileSync(CSS_PATH, 'utf8');

  // Palette cohesion
  assert.match(css, /#030816/i, 'Obsidian palette token present');
  assert.match(css, /#0b2252/i, 'Cobalt palette token present');
  assert.match(css, /#e8ff00/i, 'Electric volt palette token present');

  // View entrance, stagger & cards
  assert.match(css, /\.view-root\.sl-view-entering\s*>\s*\*/);
  assert.match(css, /\.sl-anim-stagger\s*>\s*\*/);
  assert.match(css, /\.sd-collector-card/);
  assert.match(css, /\.panel/);
  assert.match(css, /\.widget-card/);

  // Multiplayer Sync Next-Day button
  assert.match(css, /\.mp-sync-next-btn/);
  assert.match(css, /\[data-action="toggle-next-day-ready"\]/);

  // Europe Scouting Map & progress shimmer
  assert.match(css, /select-scouting-region/);
  assert.match(css, /slProgressShimmer/);

  // Transparent Broadcast Scoreboard & 3D Highlight badge
  assert.match(css, /slBroadcastSlideDown/);
  assert.match(css, /slHighlightBadgePulse/);

  // Kerngruppen & Morale pills + media alert pulse
  assert.match(css, /\.morale-pill/);
  assert.match(css, /\.media-alert-pill/);
  assert.match(css, /slMediaAlertRing/);

  // Reduced motion media query
  assert.match(css, /@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)/);
  assert.match(css, /animation:\s*none\s*!important/);
});

test('styles-animations.css strictly uses GPU-composited properties in @keyframes', () => {
  const css = fs.readFileSync(CSS_PATH, 'utf8');
  const keyframeBlocks = [...css.matchAll(/@keyframes\s+[\w-]+\s*\{([\s\S]*?\n\})/g)];
  assert.ok(keyframeBlocks.length >= 6, 'Expected at least 6 keyframe definitions');

  const forbiddenProps = /\b(width|height|top|left|right|bottom|margin|padding|box-shadow|background-position)\s*:/i;
  for (const match of keyframeBlocks) {
    assert.equal(
      forbiddenProps.test(match[1]),
      false,
      `Layout-thrashing property found inside keyframe:\n${match[0]}`,
    );
  }
});

test('styles-animations.css prevents position: fixed breakage on .view-root overlays', () => {
  const css = fs.readFileSync(CSS_PATH, 'utf8');

  // Must never set transform/filter/perspective/will-change directly on .view-root
  assert.equal(
    /\.view-root\s*\{[^}]*\b(transform|perspective|filter|will-change)\s*:/i.test(css),
    false,
    '.view-root itself must never establish a containing block that traps position: fixed overlays',
  );

  // View entrance must exclude dialogs/modals/fixed overlays and end cleanly in transform: none with backwards fill
  assert.match(css, /:not\(\[role="dialog"\]\)/);
  assert.match(css, /:not\(\[data-fixed-overlay\]\)/);
  assert.match(css, /animation:\s*slViewSpringEnter[^;]*backwards/);
  assert.match(css, /@keyframes\s+slViewSpringEnter[\s\S]*?100%\s*\{[^}]*transform:\s*none/i);
});

test('zero emojis in styles-animations.css and src/ui-motion-polish.mjs', () => {
  const css = fs.readFileSync(CSS_PATH, 'utf8');
  const js = fs.readFileSync(JS_PATH, 'utf8');
  assert.equal(EMOJI_REGEX.test(css), false, 'styles-animations.css must contain zero emojis');
  assert.equal(EMOJI_REGEX.test(js), false, 'src/ui-motion-polish.mjs must contain zero emojis');
});

test('mountUiMotionPolish, triggerViewTransition, and animateNumericCounters are safe Node no-ops', () => {
  const cleanup1 = mountUiMotionPolish();
  assert.equal(typeof cleanup1, 'function');
  cleanup1();

  const cleanup2 = mountUiMotionPolish(null);
  assert.equal(typeof cleanup2, 'function');
  cleanup2();

  assert.equal(triggerViewTransition(null), false);
  assert.equal(triggerViewTransition({}), false);
  assert.equal(animateNumericCounters(null), 0);
});

test('mountUiMotionPolish and triggerViewTransition work cleanly in a mocked browser DOM with zero idle rAF', () => {
  const listeners = new Map();
  const rafQueue = [];
  let nextRafId = 1;

  const mockStyleProps = new Map();
  const mockButton = {
    disabled: false,
    style: {
      setProperty(k, v) { mockStyleProps.set(k, v); },
    },
    getBoundingClientRect() {
      return { left: 100, top: 50, width: 200, height: 40 };
    },
    closest() {
      return mockButton;
    },
  };

  const mockDoc = {
    nodeType: 9,
    querySelectorAll() { return []; },
    addEventListener(type, fn) {
      listeners.set(type, (listeners.get(type) || []).concat(fn));
    },
    removeEventListener(type, fn) {
      listeners.set(type, (listeners.get(type) || []).filter((f) => f !== fn));
    },
  };

  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCancelRaf = globalThis.cancelAnimationFrame;

  try {
    globalThis.window = {
      matchMedia: () => ({ matches: false }),
    };
    globalThis.document = mockDoc;
    globalThis.requestAnimationFrame = (cb) => {
      const id = nextRafId++;
      rafQueue.push({ id, cb });
      return id;
    };
    globalThis.cancelAnimationFrame = (id) => {
      const idx = rafQueue.findIndex((item) => item.id === id);
      if (idx >= 0) rafQueue.splice(idx, 1);
    };

    // Mount twice to verify idempotency
    const cleanup = mountUiMotionPolish(mockDoc);
    const secondCleanup = mountUiMotionPolish(mockDoc);
    assert.equal(typeof secondCleanup, 'function');
    assert.equal((listeners.get('pointermove') || []).length, 1, 'Listener must be idempotent');
    assert.equal(rafQueue.length, 0, 'Zero idle rAF on mount');

    // Trigger two rapid pointermoves -> batched into 1 rAF
    const moveHandler = listeners.get('pointermove')[0];
    moveHandler({ pointerType: 'mouse', target: mockButton, clientX: 150, clientY: 60 });
    moveHandler({ pointerType: 'mouse', target: mockButton, clientX: 200, clientY: 70 });
    assert.equal(rafQueue.length, 1, 'Pointer updates must batch into a single rAF');

    // Flush the single rAF -> sets sheen vars and schedules NO further idle rAF
    const frame = rafQueue.shift();
    frame.cb(16);
    assert.equal(mockStyleProps.get('--sl-sheen-x'), '50.0%');
    assert.equal(mockStyleProps.get('--sl-sheen-y'), '50.0%');
    assert.equal(mockStyleProps.get('--sl-sheen-active'), '1');
    assert.equal(rafQueue.length, 0, 'Zero idle rAF after pointer flush');

    // triggerViewTransition adds class and cleans up on animationend
    const classes = new Set();
    const elListeners = new Map();
    const viewEl = {
      classList: {
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        contains: (c) => classes.has(c),
      },
      addEventListener: (t, fn) => elListeners.set(t, fn),
      removeEventListener: (t) => elListeners.delete(t),
    };

    const triggered = triggerViewTransition(viewEl);
    assert.equal(triggered, true);
    assert.equal(classes.has('sl-view-entering'), true);
    elListeners.get('animationend')({ animationName: 'slViewSpringEnter' });
    assert.equal(classes.has('sl-view-entering'), false, 'Entrance class cleaned up after animationend');

    cleanup();
    assert.equal((listeners.get('pointermove') || []).length, 0, 'Cleanup removes pointermove listener');
  } finally {
    globalThis.window = prevWindow;
    globalThis.document = prevDocument;
    globalThis.requestAnimationFrame = prevRaf;
    globalThis.cancelAnimationFrame = prevCancelRaf;
  }
});

test('animateNumericCounters smoothly tweens updated [data-anim-count] values and stops rAF cleanly', () => {
  const rafQueue = [];
  let nextRafId = 1;
  const classes = new Set();

  let attrVal = '100';
  const counterEl = {
    isConnected: true,
    textContent: '100',
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
    },
    getAttribute(name) {
      if (name === 'data-anim-count') return attrVal;
      if (name === 'data-anim-key') return 'test-budget';
      if (name === 'data-anim-prefix') return '';
      if (name === 'data-anim-suffix') return ' Mio.';
      return null;
    },
  };

  const mockRoot = {
    querySelectorAll: () => [counterEl],
  };

  const prevWindow = globalThis.window;
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCancelRaf = globalThis.cancelAnimationFrame;

  try {
    globalThis.window = { matchMedia: () => ({ matches: false }) };
    globalThis.requestAnimationFrame = (cb) => {
      const id = nextRafId++;
      rafQueue.push({ id, cb });
      return id;
    };
    globalThis.cancelAnimationFrame = (id) => {
      const idx = rafQueue.findIndex((item) => item.id === id);
      if (idx >= 0) rafQueue.splice(idx, 1);
    };

    // First render records baseline (no tween yet)
    assert.equal(animateNumericCounters(mockRoot), 0);
    assert.equal(rafQueue.length, 0);

    // Value changes -> starts tween
    attrVal = '250';
    assert.equal(animateNumericCounters(mockRoot), 1);
    assert.equal(classes.has('sl-count-updating'), true);
    assert.equal(rafQueue.length, 1);

    // Advance past duration -> finishes cleanly with zero remaining rAF
    const frame = rafQueue.shift();
    frame.cb(performance.now() + 1000);
    assert.equal(counterEl.textContent, '250 Mio.');
    assert.equal(classes.has('sl-count-updating'), false);
    assert.equal(rafQueue.length, 0, 'rAF loop stops immediately after tween finishes');
  } finally {
    globalThis.window = prevWindow;
    globalThis.requestAnimationFrame = prevRaf;
    globalThis.cancelAnimationFrame = prevCancelRaf;
  }
});

test('styles-animations.css defines GPU-composited graph, ring, bar, hexagon radar & heatmap animations with reduced-motion disable', () => {
  const css = fs.readFileSync(CSS_PATH, 'utf8');

  // New cinematic graph/chart keyframes
  for (const kf of [
    'slRingSweepIn',
    'slRingCenterReveal',
    'slBarScaleReveal',
    'slBarScaleRevealRight',
    'slHexPolygonBloom',
    'slHexDotPop',
    'slMapRegionEntrance',
    'slHeatCoreBloom',
    'slHeatAuraFade',
  ]) {
    assert.match(css, new RegExp(`@keyframes\\s+${kf}\\b`), `Expected @keyframes ${kf}`);
  }

  // Radial rings, horizontal bars, split charts, hexagon radar, scouting map & heatmap selectors
  assert.match(css, /\.dynamics-ring-arc/);
  assert.match(css, /stroke-dashoffset:\s*var\(--ring-circ/);
  assert.match(css, /\.tf-split-seg\.is-transfer/);
  assert.match(css, /\.tf-split-seg\.is-wage/);
  assert.match(css, /\.scout-progress-fill/);
  assert.match(css, /\.dynamics-progress-fill/);
  assert.match(css, /\.lm-momentum-fill/);
  assert.match(css, /\.lm-stat-fill/);
  assert.match(css, /\.lm-cond-bar\s*>\s*i/);
  assert.match(css, /\.pes-attr-bar-fill/);
  assert.match(css, /\.fut-stat-bar-fill/);
  assert.match(css, /\.pes-hex-data-polygon/);
  assert.match(css, /\.pes-hex-dot/);
  assert.match(css, /\.scout-map-region/);
  assert.match(css, /\.sp-heat-core/);
  assert.match(css, /\.sp-heat-aura/);
  assert.match(css, /scaleX\(0\)/);
  assert.match(css, /transform-origin:\s*left center/);

  // Reduced-motion block must cover the new graph/ring/bar/radar/heatmap selectors
  const reducedIdx = css.indexOf('@media (prefers-reduced-motion: reduce)');
  assert.ok(reducedIdx > 0, 'Expected prefers-reduced-motion media query');
  const reducedBlock = css.slice(reducedIdx);
  for (const sel of [
    '.dynamics-ring-arc',
    '.tf-split-seg.is-transfer',
    '.pes-attr-bar-fill',
    '.pes-hex-data-polygon',
    '.pes-hex-dot',
    '.scout-map-region',
    '.sp-heat-core',
  ]) {
    assert.ok(
      reducedBlock.includes(sel),
      `prefers-reduced-motion block must disable animation on ${sel}`,
    );
  }
});

test('hydrateGraphMotion assigns staggered --graph-idx, hydrates SVG rings idempotently, and rolls up KPI digits cleanly', () => {
  assert.equal(hydrateGraphMotion(null), 0, 'Safe Node no-op when root is null');

  const rafQueue = [];
  let nextRafId = 1;

  const makeMockEl = (attrs = {}) => {
    const styleMap = new Map();
    const classes = new Set();
    return {
      isConnected: true,
      textContent: attrs.textContent ?? '',
      _styleMap: styleMap,
      _classes: classes,
      style: {
        setProperty(k, v) { styleMap.set(k, v); },
        getPropertyValue(k) { return styleMap.get(k) || ''; },
      },
      classList: {
        add(c) { classes.add(c); },
        remove(c) { classes.delete(c); },
      },
      getAttribute(name) {
        return Object.prototype.hasOwnProperty.call(attrs, name) ? attrs[name] : null;
      },
    };
  };

  const bars = [makeMockEl(), makeMockEl(), makeMockEl()];
  const hexDots = [makeMockEl(), makeMockEl()];
  const ringArc = makeMockEl({ 'stroke-dasharray': '301.59', 'stroke-dashoffset': '60.32' });
  const kpiScore = makeMockEl({ textContent: '84' });

  const mockRoot = {
    querySelectorAll(selector) {
      if (selector.includes('.pes-attr-bar-fill')) return bars;
      if (selector === '.pes-hex-dot') return hexDots;
      if (selector.includes('.dynamics-ring-arc')) return [ringArc];
      if (selector.includes('.dynamics-ring-score')) return [kpiScore];
      return [];
    },
  };

  const prevWindow = globalThis.window;
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCancelRaf = globalThis.cancelAnimationFrame;

  try {
    globalThis.window = { matchMedia: () => ({ matches: false }) };
    globalThis.requestAnimationFrame = (cb) => {
      const id = nextRafId++;
      rafQueue.push({ id, cb });
      return id;
    };
    globalThis.cancelAnimationFrame = (id) => {
      const idx = rafQueue.findIndex((item) => item.id === id);
      if (idx >= 0) rafQueue.splice(idx, 1);
    };

    const firstCount = hydrateGraphMotion(mockRoot);
    assert.equal(firstCount, 6, 'Hydrates 3 bars + 2 hex dots + 1 ring arc');
    assert.equal(bars[0]._styleMap.get('--graph-idx'), '0');
    assert.equal(bars[1]._styleMap.get('--graph-idx'), '1');
    assert.equal(bars[2]._styleMap.get('--graph-idx'), '2');
    assert.equal(hexDots[0]._styleMap.get('--graph-idx'), '0');
    assert.equal(hexDots[1]._styleMap.get('--graph-idx'), '1');
    assert.equal(ringArc._styleMap.get('--ring-circ'), '301.59');
    assert.equal(ringArc._styleMap.get('--ring-offset'), '60.32');
    assert.equal(rafQueue.length, 0, 'hydrateGraphMotion uses zero rAF loops');

    // Second pass on same DOM nodes is 100% idempotent
    assert.equal(hydrateGraphMotion(mockRoot), 0);

    // Pure-numeric KPI score rolls up from 0 -> 84 and stops rAF cleanly
    assert.equal(animateNumericCounters(mockRoot), 1);
    assert.equal(rafQueue.length, 1);
    const frame = rafQueue.shift();
    frame.cb(performance.now() + 1000);
    assert.equal(kpiScore.textContent, '84');
    assert.equal(rafQueue.length, 0, 'Zero idle rAF after KPI roll-up completes');
  } finally {
    globalThis.window = prevWindow;
    globalThis.requestAnimationFrame = prevRaf;
    globalThis.cancelAnimationFrame = prevCancelRaf;
  }
});
