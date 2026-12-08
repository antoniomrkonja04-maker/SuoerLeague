/**
 * SUPER LEAGUE — Interactive UI Motion Polish Controller
 * - Single batched rAF pointer sheen on primary buttons, Multiplayer Sync Next-Day button, and panel headers
 * - Smooth eased numeric counter interpolation for [data-anim-count] elements
 * - Crisp view entrance trigger without persistent transforms (zero position: fixed breakage)
 * - 100% idempotent, safe Node no-op, zero idle rAF drain, full prefers-reduced-motion support
 */

const SHEEN_SELECTOR = [
  '.button.primary',
  '.mp-sync-next-btn',
  '[data-action="toggle-next-day-ready"]',
  '.panel > header',
  '.panel-header',
  '.widget-card',
  '[data-motion-sheen]',
].join(', ');

const GRAPH_BAR_SELECTOR = [
  '.tf-split-seg',
  '.scout-progress-fill',
  '.scouting-progress-fill',
  '.assignment-progress-fill',
  '[data-scouting-progress]',
  '.dynamics-progress-fill',
  '.dynamics-segmented-bar > span',
  '.lm-momentum-fill',
  '.lm-stat-fill',
  '.lm-cond-bar > i',
  '.pes-attr-bar-fill',
  '.fut-stat-bar-fill',
  '.sfc-stat-bar > i',
  '.sfc-stat-bar > span',
  '.stat-bar-fill',
  '.scout-heatmap-slot-bar',
  '.sl-graph-bar',
  '[data-anim-bar]',
].join(', ');

const GRAPH_STAGGER_GROUPS = [
  { selector: GRAPH_BAR_SELECTOR, maxIdx: 14 },
  { selector: '.pes-hex-dot', maxIdx: 6 },
  { selector: '.scout-map-region, .scouting-map-region, .eu-map-region', maxIdx: 12 },
  { selector: '.sp-heat-core', maxIdx: 12 },
];

const RING_ARC_SELECTOR = '.dynamics-ring-arc, .sl-ring-arc, [data-anim-ring]';
const COUNTER_SELECTOR = '[data-anim-count], [data-anim-rollup], .dynamics-ring-score';
const PURE_NUMBER_REGEX = /^-?\d+(?:[.,]\d+)?$/;

const mountedDocs = new WeakSet();
const hydratedGraphNodes = new WeakSet();
const elementLastCount = new WeakMap();
const keyedLastCount = new Map();
const viewTransitionTimers = new WeakMap();

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function isReducedMotion() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return Boolean(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

function parseCounterNumber(raw) {
  if (raw === null || raw === undefined) return NaN;
  const cleaned = String(raw).trim().replace(/\s+/g, '').replace(',', '.');
  const match = cleaned.match(/-?\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : NaN;
}

function detectDecimals(raw) {
  const match = String(raw ?? '').trim().match(/[.,](\d+)/);
  return match ? Math.min(2, match[1].length) : 0;
}

function formatCounterValue(value, { decimals = 0, prefix = '', suffix = '', locale = 'de-DE' }) {
  const formatted = decimals > 0
    ? value.toLocaleString(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
    : Math.round(value).toLocaleString(locale);
  return `${prefix}${formatted}${suffix}`;
}

const activeTweens = new Map();
let counterRafId = 0;

function tickCounterTweens(now) {
  counterRafId = 0;
  let remaining = 0;

  for (const [el, tween] of activeTweens.entries()) {
    if (!el || !el.isConnected) {
      activeTweens.delete(el);
      continue;
    }

    const elapsed = Math.max(0, now - tween.startTime);
    const t = clamp(elapsed / tween.duration, 0, 1);
    const eased = 1 - Math.pow(1 - t, 3);
    const current = tween.from + (tween.to - tween.from) * eased;

    el.textContent = formatCounterValue(current, tween.format);

    if (t >= 1) {
      el.textContent = formatCounterValue(tween.to, tween.format);
      el.classList?.remove('sl-count-updating');
      activeTweens.delete(el);
    } else {
      remaining += 1;
    }
  }

  if (remaining > 0 && typeof requestAnimationFrame === 'function') {
    counterRafId = requestAnimationFrame(tickCounterTweens);
  }
}

/**
 * Hydrates newly rendered graph, ring, bar, hexagon radar, map, and heatmap elements
 * with staggered --graph-idx delays and SVG ring sweep variables.
 * Pure CSS animation trigger — zero rAF loops, 100% idempotent, safe Node no-op.
 */
export function hydrateGraphMotion(root = typeof document !== 'undefined' ? document : null) {
  if (!root || typeof window === 'undefined' || typeof root.querySelectorAll !== 'function') {
    return 0;
  }

  let hydratedCount = 0;

  for (const group of GRAPH_STAGGER_GROUPS) {
    const nodes = root.querySelectorAll(group.selector);
    let idx = 0;
    nodes.forEach((el) => {
      if (!el || typeof el !== 'object') return;
      if (hydratedGraphNodes.has(el)) return;
      hydratedGraphNodes.add(el);
      if (el.style && typeof el.style.setProperty === 'function') {
        el.style.setProperty('--graph-idx', String(Math.min(idx, group.maxIdx)));
      }
      idx += 1;
      hydratedCount += 1;
    });
  }

  const ringNodes = root.querySelectorAll(RING_ARC_SELECTOR);
  ringNodes.forEach((el) => {
    if (!el || typeof el !== 'object' || hydratedGraphNodes.has(el)) return;
    hydratedGraphNodes.add(el);
    if (el.style && typeof el.style.setProperty === 'function') {
      const existingCirc = typeof el.style.getPropertyValue === 'function'
        ? el.style.getPropertyValue('--ring-circ').trim()
        : '';
      const existingOffset = typeof el.style.getPropertyValue === 'function'
        ? el.style.getPropertyValue('--ring-offset').trim()
        : '';

      if (!existingCirc) {
        const dashArray = el.getAttribute?.('stroke-dasharray');
        const circ = parseCounterNumber(dashArray);
        if (Number.isFinite(circ) && circ > 0) {
          el.style.setProperty('--ring-circ', String(circ));
        }
      }
      if (!existingOffset) {
        const dashOffset = el.getAttribute?.('stroke-dashoffset');
        const offset = parseCounterNumber(dashOffset);
        if (Number.isFinite(offset) && offset >= 0) {
          el.style.setProperty('--ring-offset', String(offset));
        }
      }
    }
    hydratedCount += 1;
  });

  return hydratedCount;
}

/**
 * Smoothly animates [data-anim-count], [data-anim-rollup], and pure-numeric KPI digits
 * inside `root` whenever they mount (for roll-up targets) or change value.
 * Safe no-op in Node or when prefers-reduced-motion is active; zero idle rAF drain.
 */
export function animateNumericCounters(root = typeof document !== 'undefined' ? document : null) {
  if (!root || typeof window === 'undefined' || typeof root.querySelectorAll !== 'function') {
    return 0;
  }

  const reduced = isReducedMotion();
  const nodes = root.querySelectorAll(COUNTER_SELECTOR);
  let animatedCount = 0;

  nodes.forEach((el) => {
    const rawAttr = el.getAttribute?.('data-anim-count');
    const isExplicitCount = rawAttr !== null && rawAttr !== undefined;
    const isRollup = !isExplicitCount;

    if (isRollup) {
      const textVal = String(el.textContent ?? '').trim();
      if (!PURE_NUMBER_REGEX.test(textVal)) return;
    }

    const rawSource = isExplicitCount && rawAttr !== '' ? rawAttr : el.textContent;
    const target = parseCounterNumber(rawSource);
    if (!Number.isFinite(target)) return;

    const key = el.getAttribute?.('data-anim-key') || '';
    const prefix = el.getAttribute?.('data-anim-prefix') ?? '';
    const suffix = el.getAttribute?.('data-anim-suffix') ?? '';
    const decimalsAttr = el.getAttribute?.('data-anim-decimals');
    const decimals = decimalsAttr !== null && decimalsAttr !== undefined && decimalsAttr !== ''
      ? Math.max(0, Math.min(2, Number(decimalsAttr) || 0))
      : detectDecimals(rawSource);

    let prev = key && keyedLastCount.has(key)
      ? keyedLastCount.get(key)
      : elementLastCount.get(el);

    if (prev === undefined) {
      const fromAttr = el.getAttribute?.('data-anim-from');
      if (fromAttr !== null && fromAttr !== undefined && fromAttr !== '') {
        const parsedFrom = parseCounterNumber(fromAttr);
        if (Number.isFinite(parsedFrom)) prev = parsedFrom;
      } else if (isRollup) {
        prev = 0;
      }
    }

    elementLastCount.set(el, target);
    if (key) {
      keyedLastCount.set(key, target);
      if (keyedLastCount.size > 200) {
        const firstKey = keyedLastCount.keys().next().value;
        keyedLastCount.delete(firstKey);
      }
    }

    const format = { decimals, prefix, suffix };

    if (prev === undefined || prev === target || reduced || typeof requestAnimationFrame !== 'function') {
      el.textContent = formatCounterValue(target, format);
      return;
    }

    const duration = Math.min(540, Math.max(240, Math.abs(target - prev) > 100 ? 460 : 340));
    el.classList?.add('sl-count-updating');
    activeTweens.set(el, {
      from: prev,
      to: target,
      startTime: typeof performance !== 'undefined' ? performance.now() : Date.now(),
      duration,
      format,
    });
    animatedCount += 1;
  });

  if (animatedCount > 0 && !counterRafId && typeof requestAnimationFrame === 'function') {
    counterRafId = requestAnimationFrame(tickCounterTweens);
  }

  return animatedCount;
}

/**
 * Triggers a crisp GPU-composited spring entrance on a view container.
 * Automatically removes the entrance class on animationend (with fallback timer)
 * so no persistent transform ever breaks position: fixed modals/overlays.
 */
export function triggerViewTransition(container) {
  if (!container || typeof window === 'undefined' || !container.classList) {
    return false;
  }
  if (isReducedMotion()) {
    container.classList.remove('sl-view-entering');
    return false;
  }

  const existingTimer = viewTransitionTimers.get(container);
  if (existingTimer) {
    clearTimeout(existingTimer);
    viewTransitionTimers.delete(container);
  }

  const cleanup = () => {
    container.classList?.remove('sl-view-entering');
    const t = viewTransitionTimers.get(container);
    if (t) {
      clearTimeout(t);
      viewTransitionTimers.delete(container);
    }
  };

  const applyEnter = () => {
    container.classList.add('sl-view-entering');
    const onEnd = (ev) => {
      if (ev && ev.animationName && ev.animationName !== 'slViewSpringEnter') return;
      container.removeEventListener?.('animationend', onEnd);
      cleanup();
    };
    container.addEventListener?.('animationend', onEnd, { passive: true });
    const fallbackId = setTimeout(() => {
      container.removeEventListener?.('animationend', onEnd);
      cleanup();
    }, 460);
    viewTransitionTimers.set(container, fallbackId);
  };

  if (container.classList.contains('sl-view-entering')) {
    container.classList.remove('sl-view-entering');
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(applyEnter);
    } else {
      applyEnter();
    }
  } else {
    applyEnter();
  }

  return true;
}

/**
 * Mounts cohesive UI micro-motion polish (idempotent per document, safe Node no-op, zero idle rAF).
 * - Batched single-frame pointer sheen on primary buttons, Multiplayer Sync Next-Day button, and panel headers
 * - Staggered --graph-idx & SVG ring hydration for all graphs, bars, rings, radar & heatmaps
 * - Smooth numeric counter interpolation on [data-anim-count], [data-anim-rollup] & KPI digits
 */
export function mountUiMotionPolish(root = typeof document !== 'undefined' ? document : null) {
  if (!root || typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  // Hydrate newly rendered graphs/bars/rings and check for updated numeric counters on every render()
  hydrateGraphMotion(root);
  animateNumericCounters(root);

  const doc = root.nodeType === 9 ? root : (root.ownerDocument || document);
  if (mountedDocs.has(doc)) {
    return () => {};
  }
  mountedDocs.add(doc);

  let activeTarget = null;
  let pendingEvent = null;
  let pointerRafId = 0;

  const clearTarget = (el) => {
    if (!el || !el.style) return;
    el.style.setProperty('--sl-sheen-active', '0');
  };

  const flushPointerFrame = () => {
    pointerRafId = 0;
    const ev = pendingEvent;
    pendingEvent = null;
    if (!ev || isReducedMotion()) return;

    const targetNode = ev.target;
    const matched = typeof targetNode?.closest === 'function'
      ? targetNode.closest(SHEEN_SELECTOR)
      : null;

    if (activeTarget && activeTarget !== matched) {
      clearTarget(activeTarget);
      activeTarget = null;
    }

    if (!matched || matched.disabled) return;

    const rect = matched.getBoundingClientRect?.();
    if (!rect || !rect.width || !rect.height) return;

    activeTarget = matched;
    const px = clamp((ev.clientX - rect.left) / rect.width, 0, 1);
    const py = clamp((ev.clientY - rect.top) / rect.height, 0, 1);

    matched.style.setProperty('--sl-sheen-x', `${(px * 100).toFixed(1)}%`);
    matched.style.setProperty('--sl-sheen-y', `${(py * 100).toFixed(1)}%`);
    matched.style.setProperty('--sl-sheen-active', '1');
  };

  const onPointerMove = (ev) => {
    if (ev.pointerType && ev.pointerType !== 'mouse' && ev.pointerType !== 'pen') return;
    pendingEvent = ev;
    if (!pointerRafId && typeof requestAnimationFrame === 'function') {
      pointerRafId = requestAnimationFrame(flushPointerFrame);
    }
  };

  const onPointerOut = (ev) => {
    if (!ev.relatedTarget && activeTarget) {
      clearTarget(activeTarget);
      activeTarget = null;
    }
  };

  doc.addEventListener('pointermove', onPointerMove, { passive: true });
  doc.addEventListener('pointerout', onPointerOut, { passive: true });

  return () => {
    if (pointerRafId && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(pointerRafId);
      pointerRafId = 0;
    }
    if (counterRafId && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(counterRafId);
      counterRafId = 0;
    }
    activeTweens.clear();
    clearTarget(activeTarget);
    activeTarget = null;
    doc.removeEventListener('pointermove', onPointerMove);
    doc.removeEventListener('pointerout', onPointerOut);
    mountedDocs.delete(doc);
  };
}
