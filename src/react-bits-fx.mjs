// React Bits inspired interactive UI effects (vanilla ESM, zero dependencies, Node-safe, zero emojis)
// Components adapted from reactbits.dev:
// - Blur Text (staggered word blur-to-sharp reveal)
// - Tilted Card + Glare Hover (3D perspective tilt + dynamic sheen)
// - Spotlight Card (mouse-tracking radial spotlight glow)
// - Shiny Text (metallic light sweep)
// - Star Border (orbiting luminous border glow)
// - Aurora Background (ambient midnight-gold & cobalt glow)

const activeCleanups = new WeakMap();
const lastCounterValues = new Map();

function esc(value = '') {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[ch]);
}

function formatCounterString(value, decimals = 0) {
  const num = Number.isFinite(Number(value)) ? Number(value) : 0;
  const fixed = Math.max(0, Math.min(2, Number(decimals) || 0));
  return num.toFixed(fixed);
}

function buildDigitDrumsHtml(formattedStr) {
  const chars = String(formattedStr).split('');
  let placeIdx = 0;
  return chars.map((ch) => {
    if (ch >= '0' && ch <= '9') {
      const digit = Number(ch);
      const idx = placeIdx++;
      return `<span class="rb-counter-digit" style="--rb-digit:${digit};--rb-place:${idx}" aria-hidden="true"><span class="rb-counter-track"><span>0</span><span>1</span><span>2</span><span>3</span><span>4</span><span>5</span><span>6</span><span>7</span><span>8</span><span>9</span></span></span>`;
    }
    return `<span class="rb-counter-sep" aria-hidden="true">${esc(ch)}</span>`;
  }).join('');
}

/**
 * Renders a React Bits Pricing-style Odometer Counter with rolling 0-9 digit drums,
 * top/bottom gradient fade masks, and smooth value transitions across renders.
 */
export function renderOdometerCounter(value, {
  id = '',
  decimals = 0,
  prefix = '',
  suffix = '',
  size = 'lg', // 'sm' | 'md' | 'lg' | 'xl'
  tone = 'gold', // 'gold' | 'emerald' | 'neutral'
  className = '',
  testId = '',
} = {}) {
  const num = Number.isFinite(Number(value)) ? Number(value) : 0;
  const dec = Math.max(0, Math.min(2, Number(decimals) || 0));
  const formatted = formatCounterString(num, dec);
  const fullLabel = `${prefix}${formatted}${suffix}`;
  return `
    <span
      class="rb-counter rb-counter--${esc(size)} rb-counter--${esc(tone)} ${esc(className)}"
      data-rb-counter="1"
      ${id ? `data-rb-counter-id="${esc(id)}"` : ''}
      data-rb-value="${esc(formatted)}"
      data-rb-decimals="${dec}"
      ${prefix ? `data-rb-prefix="${esc(prefix)}"` : ''}
      ${suffix ? `data-rb-suffix="${esc(suffix)}"` : ''}
      ${testId ? `data-testid="${esc(testId)}"` : ''}
      aria-label="${esc(fullLabel)}"
    >
      <span class="sr-only">${esc(fullLabel)}</span>
      ${prefix ? `<span class="rb-counter-affix is-prefix" aria-hidden="true">${esc(prefix)}</span>` : ''}
      <span class="rb-counter-window" aria-hidden="true">${buildDigitDrumsHtml(formatted)}</span>
      ${suffix ? `<span class="rb-counter-affix is-suffix" aria-hidden="true">${esc(suffix)}</span>` : ''}
    </span>
  `.trim();
}

/**
 * Smoothly rolls an existing DOM odometer counter element to a new numeric value.
 */
export function updateOdometerCounter(el, nextValue) {
  if (!el || typeof el.querySelector !== 'function') return;
  const dec = Number(el.dataset.rbDecimals) || 0;
  const formatted = formatCounterString(nextValue, dec);
  const prevFormatted = el.dataset.rbValue || formatted;
  const prefix = el.dataset.rbPrefix || '';
  const suffix = el.dataset.rbSuffix || '';
  const fullLabel = `${prefix}${formatted}${suffix}`;

  el.dataset.rbValue = formatted;
  el.setAttribute('aria-label', fullLabel);
  const sr = el.querySelector('.sr-only');
  if (sr) sr.textContent = fullLabel;

  const key = el.dataset.rbCounterId;
  if (key) lastCounterValues.set(key, formatted);

  const win = el.querySelector('.rb-counter-window');
  if (!win) return;

  if (prevFormatted.length !== formatted.length) {
    win.innerHTML = buildDigitDrumsHtml(formatted);
    return;
  }

  const digits = Array.from(win.querySelectorAll('.rb-counter-digit'));
  let dIdx = 0;
  for (const ch of formatted) {
    if (ch >= '0' && ch <= '9') {
      const node = digits[dIdx++];
      if (node) node.style.setProperty('--rb-digit', ch);
    }
  }
}

export function hydrateOdometerCounters(container) {
  if (!container || typeof window === 'undefined' || typeof container.querySelectorAll !== 'function') return;
  const reduced = Boolean(
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const nodes = Array.from(container.querySelectorAll('[data-rb-counter="1"]'));
  for (const el of nodes) {
    const key = el.dataset.rbCounterId;
    const target = el.dataset.rbValue || '0';
    if (!key) continue;
    const prev = lastCounterValues.get(key);
    lastCounterValues.set(key, target);
    if (reduced || !prev || prev === target || prev.length !== target.length) continue;

    // Start drums at previous digits on frame 0, then roll smoothly to target digits on next frame
    const win = el.querySelector('.rb-counter-window');
    if (!win) continue;
    const digits = Array.from(win.querySelectorAll('.rb-counter-digit'));
    let dIdx = 0;
    for (const ch of prev) {
      if (ch >= '0' && ch <= '9') {
        const node = digits[dIdx++];
        if (node) {
          node.classList.add('is-rb-instant');
          node.style.setProperty('--rb-digit', ch);
        }
      }
    }
    // Force layout flush then roll to target
    void win.offsetHeight;
    let tIdx = 0;
    for (const ch of target) {
      if (ch >= '0' && ch <= '9') {
        const node = digits[tIdx++];
        if (node) {
          node.classList.remove('is-rb-instant');
          node.style.setProperty('--rb-digit', ch);
        }
      }
    }
  }
}

/**
 * Renders a React Bits BlurText heading with per-word staggered blur-to-sharp reveal.
 */
export function renderBlurText(text = '', { className = '' } = {}) {
  const words = String(text ?? '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '';
  const inner = words
    .map((word, idx) => `<span class="rb-blur-word" style="--rb-word-idx:${idx}">${esc(word)}</span>`)
    .join(' ');
  return `<span class="rb-blur-text ${esc(className)}">${inner}</span>`;
}

export function unmountReactBitsFx(container) {
  if (!container) return;
  const cleanup = activeCleanups.get(container);
  if (cleanup) {
    cleanup();
    activeCleanups.delete(container);
  }
}

/**
 * Attaches lightweight pointer-tracking 3D tilt, glare, and radial spotlight
 * to elements marked with `[data-rb-tilt]` and `[data-rb-spotlight]`.
 * Zero idle rAF loops; honors `prefers-reduced-motion: reduce`.
 */
export function mountReactBitsFx(container) {
  if (!container || typeof window === 'undefined' || typeof container.querySelectorAll !== 'function') {
    return () => {};
  }
  unmountReactBitsFx(container);

  const reduced = Boolean(
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  hydrateOdometerCounters(container);
  if (reduced) {
    return () => {};
  }

  const cleanups = [];

  // 1. Tilted Card + Glare Hover ([data-rb-tilt])
  const tiltCards = Array.from(container.querySelectorAll('[data-rb-tilt]'));
  for (const card of tiltCards) {
    const maxTilt = Number(card.dataset.rbTiltMax) || 7;
    const onMove = (event) => {
      if (card.disabled) return;
      const rect = card.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const px = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
      const py = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
      const rotateY = ((px - 0.5) * 2 * maxTilt).toFixed(2);
      const rotateX = ((0.5 - py) * 2 * maxTilt).toFixed(2);
      card.style.setProperty('--rb-rx', `${rotateX}deg`);
      card.style.setProperty('--rb-ry', `${rotateY}deg`);
      card.style.setProperty('--rb-mx', `${(px * 100).toFixed(1)}%`);
      card.style.setProperty('--rb-my', `${(py * 100).toFixed(1)}%`);
      card.classList.add('is-rb-tilting');
    };
    const onLeave = () => {
      card.style.setProperty('--rb-rx', '0deg');
      card.style.setProperty('--rb-ry', '0deg');
      card.classList.remove('is-rb-tilting');
    };
    card.addEventListener('pointermove', onMove, { passive: true });
    card.addEventListener('pointerleave', onLeave, { passive: true });
    cleanups.push(() => {
      card.removeEventListener('pointermove', onMove);
      card.removeEventListener('pointerleave', onLeave);
    });
  }

  // 2. Spotlight Cards ([data-rb-spotlight])
  const spotlightCards = Array.from(container.querySelectorAll('[data-rb-spotlight]'));
  for (const el of spotlightCards) {
    const onMove = (event) => {
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const x = Math.round(event.clientX - rect.left);
      const y = Math.round(event.clientY - rect.top);
      el.style.setProperty('--rb-spot-x', `${x}px`);
      el.style.setProperty('--rb-spot-y', `${y}px`);
      el.classList.add('is-rb-spot-active');
    };
    const onLeave = () => {
      el.classList.remove('is-rb-spot-active');
    };
    el.addEventListener('pointermove', onMove, { passive: true });
    el.addEventListener('pointerleave', onLeave, { passive: true });
    cleanups.push(() => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerleave', onLeave);
    });
  }

  const teardown = () => {
    for (const fn of cleanups) {
      try { fn(); } catch { /* ignore */ }
    }
  };
  activeCleanups.set(container, teardown);
  return teardown;
}
