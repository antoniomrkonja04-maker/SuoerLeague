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

  if (typeof document !== 'undefined') {
    mountDropdownMenus(container);
    if (container !== document.body && document.body) {
      mountDropdownMenus(document.body);
    }
    ensureGlobalDropdownObserver();
  }
  return teardown;
}

const CHEVRON_SVG = '<svg class="rb-dd-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
const CHECK_SVG = '<svg class="rb-dd-check" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';

let activePortalState = null;
let globalDropdownObserver = null;

function closeActiveDropdownPortal({ immediate = false } = {}) {
  if (!activePortalState) return;
  const { menu, trigger, wrapper, cleanupListeners } = activePortalState;
  activePortalState = null;
  cleanupListeners();
  trigger?.setAttribute('aria-expanded', 'false');
  wrapper?.classList.remove('is-open');
  if (!menu) return;
  if (immediate) {
    menu.remove();
    return;
  }
  menu.classList.add('is-closing');
  window.setTimeout(() => menu.remove(), 220);
}

function getSelectedLabel(select) {
  if (!select) return 'Menu';
  const opt = select.selectedOptions?.[0] || select.options?.[select.selectedIndex] || select.options?.[0];
  return (opt?.textContent || opt?.label || 'Auswählen').trim() || 'Auswählen';
}

function wrapSelectValueProperty(select, onSync) {
  if (!select || select.dataset.rbValueHooked === '1') return;
  const protoDesc = typeof HTMLSelectElement !== 'undefined'
    ? Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')
    : null;
  if (!protoDesc?.get || !protoDesc?.set) return;
  select.dataset.rbValueHooked = '1';
  try {
    Object.defineProperty(select, 'value', {
      configurable: true,
      enumerable: true,
      get() {
        return protoDesc.get.call(this);
      },
      set(val) {
        protoDesc.set.call(this, val);
        onSync();
      },
    });
  } catch { /* ignore read-only */ }
}

function openDropdownForSelect(select, wrapper, trigger, onSync) {
  if (select.disabled) return;
  if (activePortalState?.select === select) {
    closeActiveDropdownPortal();
    return;
  }
  closeActiveDropdownPortal({ immediate: true });

  const menu = document.createElement('div');
  menu.className = 'rb-dd-menu';
  menu.setAttribute('role', 'listbox');
  const reduced = Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  if (reduced) menu.classList.add('is-reduced');

  const options = Array.from(select.options || []);
  const selectedVal = select.value;

  if (!options.length) {
    const empty = document.createElement('div');
    empty.className = 'rb-dd-empty';
    empty.textContent = 'Keine Optionen';
    menu.appendChild(empty);
  } else {
    options.forEach((opt, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rb-dd-item';
      btn.setAttribute('role', 'option');
      const isSelected = opt.value === selectedVal && opt.selected !== false;
      btn.setAttribute('aria-selected', isSelected ? 'true' : 'false');
      if (isSelected) btn.classList.add('is-selected');
      if (opt.disabled) {
        btn.disabled = true;
        btn.classList.add('is-disabled');
      }
      btn.style.setProperty('--rb-dd-idx', String(Math.min(idx, 12)));

      const icoSpan = document.createElement('span');
      icoSpan.className = 'rb-dd-item-ico';
      icoSpan.innerHTML = isSelected ? CHECK_SVG : '';

      const txtSpan = document.createElement('span');
      txtSpan.className = 'rb-dd-item-label';
      txtSpan.textContent = (opt.textContent || opt.label || '').trim();

      btn.append(icoSpan, txtSpan);
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (opt.disabled) return;
        select.value = opt.value;
        opt.selected = true;
        onSync();
        select.dispatchEvent(new Event('input', { bubbles: true }));
        select.dispatchEvent(new Event('change', { bubbles: true }));
        closeActiveDropdownPortal();
        trigger.focus({ preventScroll: true });
      });
      menu.appendChild(btn);
    });
  }

  document.body.appendChild(menu);

  const rect = trigger.getBoundingClientRect();
  const margin = 8;
  const menuWidth = Math.max(Math.round(rect.width), 192);
  const left = Math.max(margin, Math.min(window.innerWidth - menuWidth - margin, Math.round(rect.left)));
  menu.style.minWidth = `${menuWidth}px`;
  menu.style.maxWidth = `${Math.max(menuWidth, 340)}px`;
  menu.style.left = `${left}px`;

  const estHeight = Math.min(280, Math.max(52, options.length * 38 + 12));
  const spaceBelow = window.innerHeight - rect.bottom - margin;
  const spaceAbove = rect.top - margin;
  if (spaceBelow < estHeight && spaceAbove > spaceBelow) {
    menu.style.top = 'auto';
    menu.style.bottom = `${Math.round(window.innerHeight - rect.top + 6)}px`;
    menu.classList.add('is-above');
  } else {
    menu.style.top = `${Math.round(rect.bottom + 6)}px`;
    menu.style.bottom = 'auto';
  }

  wrapper.classList.add('is-open');
  trigger.setAttribute('aria-expanded', 'true');

  const onOutside = (ev) => {
    if (menu.contains(ev.target) || wrapper.contains(ev.target)) return;
    closeActiveDropdownPortal();
  };
  const onKeyDown = (ev) => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      closeActiveDropdownPortal();
      trigger.focus({ preventScroll: true });
    }
  };
  const onScrollOrResize = (ev) => {
    if (ev.type === 'scroll' && ev.target && menu.contains(ev.target)) return;
    closeActiveDropdownPortal({ immediate: true });
  };

  window.setTimeout(() => {
    document.addEventListener('pointerdown', onOutside, true);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onScrollOrResize, { passive: true });
    window.addEventListener('scroll', onScrollOrResize, true);
  }, 0);

  activePortalState = {
    select,
    menu,
    trigger,
    wrapper,
    cleanupListeners: () => {
      document.removeEventListener('pointerdown', onOutside, true);
      document.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('scroll', onScrollOrResize, true);
    },
  };
}

export function upgradeSelectElement(select) {
  if (!select || select.tagName !== 'SELECT' || typeof document === 'undefined') return null;
  if (select.multiple || select.hasAttribute('hidden') || select.dataset.rbNoDropdown === '1') return null;
  if (select.dataset.rbDropdownReady === '1') {
    const existingTrigger = select.nextElementSibling?.classList?.contains('rb-dd')
      ? select.nextElementSibling.querySelector('.rb-dd-trigger')
      : null;
    if (existingTrigger) {
      const lbl = existingTrigger.querySelector('.rb-dd-label');
      if (lbl) lbl.textContent = getSelectedLabel(select);
      existingTrigger.disabled = Boolean(select.disabled);
      return select.nextElementSibling;
    }
  }

  select.dataset.rbDropdownReady = '1';
  select.classList.add('rb-select-native');
  select.tabIndex = -1;

  const wrapper = document.createElement('div');
  wrapper.className = 'rb-dd';
  if (select.classList.contains('sd-filter-select')) wrapper.classList.add('rb-dd--compact');

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'rb-dd-trigger';
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.disabled = Boolean(select.disabled);

  const labelEl = document.createElement('span');
  labelEl.className = 'rb-dd-label';
  labelEl.textContent = getSelectedLabel(select);

  const chevWrap = document.createElement('span');
  chevWrap.className = 'rb-dd-chev-wrap';
  chevWrap.innerHTML = CHEVRON_SVG;

  trigger.append(labelEl, chevWrap);
  wrapper.appendChild(trigger);
  select.after(wrapper);

  const sync = () => {
    labelEl.textContent = getSelectedLabel(select);
    trigger.disabled = Boolean(select.disabled);
    wrapper.classList.toggle('is-disabled', Boolean(select.disabled));
    wrapper.hidden = Boolean(select.hidden);
  };

  trigger.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    openDropdownForSelect(select, wrapper, trigger, sync);
  });

  select.addEventListener('change', sync);
  wrapSelectValueProperty(select, sync);

  if (typeof MutationObserver !== 'undefined') {
    const obs = new MutationObserver(() => sync());
    obs.observe(select, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'hidden'] });
  }

  return wrapper;
}

export function mountDropdownMenus(root = typeof document !== 'undefined' ? document.body : null) {
  if (!root || typeof root.querySelectorAll !== 'function') return;
  const selects = Array.from(root.querySelectorAll('select'));
  for (const sel of selects) {
    upgradeSelectElement(sel);
  }
}

export function ensureGlobalDropdownObserver() {
  if (globalDropdownObserver || typeof document === 'undefined' || typeof MutationObserver === 'undefined' || !document.body) {
    return;
  }
  let scheduled = false;
  globalDropdownObserver = new MutationObserver((mutations) => {
    let sawRelevant = false;
    for (const m of mutations) {
      for (const node of m.addedNodes) {
        if (node.nodeType === 1 && (node.tagName === 'SELECT' || node.querySelector?.('select'))) {
          sawRelevant = true;
          break;
        }
      }
      if (sawRelevant) break;
    }
    if (!sawRelevant || scheduled) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      mountDropdownMenus(document.body);
    });
  });
  globalDropdownObserver.observe(document.body, { childList: true, subtree: true });
}

// ---------------------------------------------------------------------------
// Liquid Glass Sign-in FX (21st.dev LiquidGlassSignIn visual parity)
// ---------------------------------------------------------------------------
const lgsLastDropState = new Map();

export function renderLgsRollText(label = '') {
  const chars = Array.from(String(label ?? ''));
  const spans = chars
    .map((ch, idx) => `<span style="--i:${idx}">${ch === ' ' ? '&nbsp;' : esc(ch)}</span>`)
    .join('');
  return `<span class="lgs__roll" aria-hidden="true">${spans}</span><span class="sr-only">${esc(label)}</span>`;
}

function buildLensDisplacementMap(w, h, bezel = 20) {
  const r = 30;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="x" x1="0" x2="1"><stop offset="0" stop-color="#f00"/><stop offset="1" stop-color="#000"/></linearGradient><linearGradient id="y" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#00f"/><stop offset="1" stop-color="#000"/></linearGradient><filter id="b"><feGaussianBlur stdDeviation="${(bezel / 2.4).toFixed(2)}"/></filter></defs><rect width="${w}" height="${h}" fill="#000"/><rect width="${w}" height="${h}" rx="${r}" fill="url(#x)"/><rect width="${w}" height="${h}" rx="${r}" fill="url(#y)" style="mix-blend-mode:difference"/><rect x="${bezel}" y="${bezel}" width="${Math.max(1, w - bezel * 2)}" height="${Math.max(1, h - bezel * 2)}" rx="${r - 8}" fill="#808080" filter="url(#b)"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export function mountLiquidGlassSignIn(container, { stateKey = 'webapp-lgs' } = {}) {
  if (!container || typeof window === 'undefined' || typeof container.querySelectorAll !== 'function') {
    return () => {};
  }
  const panels = Array.from(container.querySelectorAll('.lgs__panel'));
  const cleanups = [];
  const reduced = Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const canRefract = typeof CSS !== 'undefined'
    && CSS.supports('backdrop-filter', 'url(#x) blur(1px)')
    && /Chrome\//.test(navigator.userAgent)
    && !/Edg\/|OPR\//.test(navigator.userAgent);

  for (const panel of panels) {
    // 1. Pointer rim light (--mx / --my)
    const onMove = (ev) => {
      const r = panel.getBoundingClientRect();
      if (!r.width || !r.height) return;
      panel.style.setProperty('--mx', `${(((ev.clientX - r.left) / r.width) * 100).toFixed(1)}%`);
      panel.style.setProperty('--my', `${(((ev.clientY - r.top) / r.height) * 100).toFixed(1)}%`);
    };
    panel.addEventListener('pointermove', onMove, { passive: true });
    cleanups.push(() => panel.removeEventListener('pointermove', onMove));

    // 2. Chromium SVG lens refraction rim
    if (canRefract && typeof ResizeObserver !== 'undefined') {
      const svgFilter = panel.querySelector('.lgs__defs filter');
      const feImg = svgFilter?.querySelector('feImage');
      if (svgFilter && feImg && svgFilter.id) {
        const applySize = () => {
          const w = Math.round(panel.offsetWidth);
          const h = Math.round(panel.offsetHeight);
          if (w < 40 || h < 40) return;
          svgFilter.setAttribute('width', String(w));
          svgFilter.setAttribute('height', String(h));
          feImg.setAttribute('width', String(w));
          feImg.setAttribute('height', String(h));
          feImg.setAttribute('href', buildLensDisplacementMap(w, h));
          panel.style.backdropFilter = `url(#${svgFilter.id}) blur(2px) saturate(1.6) brightness(1.04)`;
        };
        applySize();
        const ro = new ResizeObserver(applySize);
        ro.observe(panel);
        cleanups.push(() => ro.disconnect());
      }
    }

    // 3. Spring-animated glass droplet inside .lgs__modes
    const track = panel.querySelector('.lgs__modes');
    const drop = track?.querySelector('.lgs__drop');
    const buttons = track ? Array.from(track.querySelectorAll('.lgs__mode')) : [];
    const activeBtn = buttons.find((b) => b.classList.contains('is-active') || b.getAttribute('aria-checked') === 'true') || buttons[0];
    if (track && drop && activeBtn) {
      const tx = activeBtn.offsetLeft;
      const tw = activeBtn.offsetWidth;
      const prev = lgsLastDropState.get(stateKey);
      if (reduced || !prev || (Math.abs(prev.x - tx) < 1 && Math.abs(prev.w - tw) < 1)) {
        drop.style.width = `${tw}px`;
        drop.style.transform = `translateX(${tx}px) scale(1, 1)`;
        lgsLastDropState.set(stateKey, { x: tx, w: tw });
      } else {
        const s = { x: prev.x, w: prev.w, vx: 0, tx, tw, raf: 0 };
        const paint = () => {
          const v = Math.abs(s.vx);
          drop.style.width = `${s.w.toFixed(2)}px`;
          drop.style.transform = `translateX(${s.x.toFixed(2)}px) scale(${(1 + Math.min(0.22, v / 2600)).toFixed(3)}, ${(1 - Math.min(0.12, v / 4200)).toFixed(3)})`;
        };
        paint();
        let last = performance.now();
        const tick = (now) => {
          const dt = Math.min(0.032, (now - last) / 1000);
          last = now;
          s.vx += (-(s.x - s.tx) * 480 - s.vx * 28) * dt;
          s.x += s.vx * dt;
          s.w += (s.tw - s.w) * Math.min(1, dt * 14);
          paint();
          lgsLastDropState.set(stateKey, { x: s.x, w: s.w });
          if (Math.abs(s.x - s.tx) < 0.25 && Math.abs(s.vx) < 2) {
            drop.style.width = `${s.tw}px`;
            drop.style.transform = `translateX(${s.tx}px) scale(1, 1)`;
            lgsLastDropState.set(stateKey, { x: s.tx, w: s.tw });
            s.raf = 0;
            return;
          }
          s.raf = requestAnimationFrame(tick);
        };
        s.raf = requestAnimationFrame(tick);
        cleanups.push(() => { if (s.raf) cancelAnimationFrame(s.raf); });
      }
    }
  }

  return () => {
    for (const fn of cleanups) {
      try { fn(); } catch { /* ignore */ }
    }
  };
}

if (typeof document !== 'undefined') {
  queueMicrotask(() => {
    if (document.body) {
      mountDropdownMenus(document.body);
      ensureGlobalDropdownObserver();
    }
  });
}
