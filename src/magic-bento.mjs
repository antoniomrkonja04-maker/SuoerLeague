const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const STAGGER = 65;
const TILT = 4.5;
const MAGNET = 4;

const activeBentoCleanups = new WeakMap();

export function unmountMagicBento(root) {
  if (!root) return;
  const cleanup = activeBentoCleanups.get(root);
  if (cleanup) {
    cleanup();
    activeBentoCleanups.delete(root);
  }
}

export function mountMagicBento(root, options = {}) {
  if (!root || typeof window === 'undefined') return () => {};
  unmountMagicBento(root);

  const settings = {
    enableBorderGlow: options.enableBorderGlow ?? true,
    enableSpotlight: options.enableSpotlight ?? true,
    spotlightRadius: Math.max(80, Number(options.spotlightRadius) || 320),
    enableTilt: options.enableTilt ?? false,
    enableMagnetism: options.enableMagnetism ?? false,
    clickEffect: options.clickEffect ?? true,
    intro: options.intro ?? true,
    disableAnimations: options.disableAnimations ?? false,
  };

  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const motion = !settings.disableAnimations && !reduced;

  if (motion) root.dataset.motion = '';
  else delete root.dataset.motion;

  const cells = Array.from(root.querySelectorAll('.magic-bento__cell'));
  const cards = cells.map((cell) => cell.querySelector('.magic-bento__card'));

  const pointer = { x: -1e5, y: -1e5, inside: false, down: -1 };
  const light = { x: -1e5, y: -1e5, near: 0, ready: false };
  const wave = { x: 0, y: 0, t: -1, duration: 0.95, reach: 820 };
  const states = cards.map(() => ({
    hot: 0,
    rx: 0,
    ry: 0,
    tx: 0,
    ty: 0,
    vrx: 0,
    vry: 0,
    vtx: 0,
    vty: 0,
    press: 1,
    vpress: 0,
    active: false,
    written: {},
  }));

  let rects = [];
  let bounds = null;
  let dirty = true;
  let raf = 0;
  let last = 0;
  let visible = true;
  let introTimer = 0;

  const write = (el, st, name, value) => {
    if (st.written[name] === value) return;
    st.written[name] = value;
    el.style.setProperty(name, value);
  };

  const measure = () => {
    dirty = false;
    bounds = root.getBoundingClientRect();
    rects = cells.map((cell) => (cell ? cell.getBoundingClientRect() : null));
  };

  const startWave = (x, y, duration) => {
    if (!motion || !bounds) return;
    wave.x = x;
    wave.y = y;
    wave.t = 0;
    wave.duration = duration;
    wave.reach =
      Math.max(
        Math.hypot(x - bounds.left, y - bounds.top),
        Math.hypot(x - bounds.right, y - bounds.top),
        Math.hypot(x - bounds.left, y - bounds.bottom),
        Math.hypot(x - bounds.right, y - bounds.bottom),
      ) + 140;
  };

  const frame = (now) => {
    raf = 0;
    const dt = Math.min(0.05, (now - last) / 1000 || 0);
    last = now;
    if (dirty) measure();
    let busy = false;

    const margin = settings.spotlightRadius * 0.5;
    const near =
      pointer.inside &&
      bounds &&
      pointer.x > bounds.left - margin &&
      pointer.x < bounds.right + margin &&
      pointer.y > bounds.top - margin &&
      pointer.y < bounds.bottom + margin
        ? 1
        : 0;

    if (!light.ready && near) {
      light.x = pointer.x;
      light.y = pointer.y;
      light.ready = true;
    }

    const follow = 1 - Math.exp(-dt / 0.05);
    light.x += (pointer.x - light.x) * follow;
    light.y += (pointer.y - light.y) * follow;
    const fade = 1 - Math.exp(-dt / (near > light.near ? 0.12 : 0.38));
    light.near += (near - light.near) * fade;
    if (Math.abs(near - light.near) < 0.002) light.near = near;
    else busy = true;
    if (Math.abs(pointer.x - light.x) + Math.abs(pointer.y - light.y) > 0.3) busy = true;

    let waveRadius = 0;
    let waveAlpha = 0;
    if (wave.t >= 0) {
      wave.t += dt;
      const progress = Math.min(1, wave.t / wave.duration);
      waveRadius = wave.reach * (1 - Math.pow(1 - progress, 2.2));
      waveAlpha = Math.pow(1 - progress, 1.3);
      if (progress >= 1) {
        wave.t = -1;
        waveAlpha = 0;
      } else {
        busy = true;
      }
    }

    cards.forEach((card, index) => {
      const rect = rects[index];
      if (!card || !rect) return;
      const st = states[index];
      const lx = light.x - rect.left;
      const ly = light.y - rect.top;
      const px = pointer.x - rect.left;
      const py = pointer.y - rect.top;
      const inside = pointer.inside && px >= 0 && py >= 0 && px <= rect.width && py <= rect.height;

      if (inside !== st.active) {
        st.active = inside;
        if (inside) card.dataset.active = '';
        else delete card.dataset.active;
      }

      const hotTarget = inside && settings.enableSpotlight ? 1 : 0;
      st.hot += (hotTarget - st.hot) * (1 - Math.exp(-dt / (hotTarget > st.hot ? 0.14 : 0.3)));
      if (Math.abs(hotTarget - st.hot) < 0.002) st.hot = hotTarget;
      else busy = true;

      const u = clamp(px / Math.max(1, rect.width), 0, 1) - 0.5;
      const v = clamp(py / Math.max(1, rect.height), 0, 1) - 0.5;
      const tilt = inside && settings.enableTilt && motion;
      const magnet = inside && settings.enableMagnetism && motion;
      const targets = [
        tilt ? -v * 2 * TILT : 0,
        tilt ? u * 2 * TILT : 0,
        magnet ? u * 2 * MAGNET : 0,
        magnet ? v * 2 * MAGNET : 0,
      ];
      const keys = [
        ['rx', 'vrx'],
        ['ry', 'vry'],
        ['tx', 'vtx'],
        ['ty', 'vty'],
      ];
      const steps = Math.max(1, Math.ceil(dt / (1 / 180)));
      const h = dt / steps;
      keys.forEach(([key, vel], k) => {
        for (let step = 0; step < steps; step += 1) {
          st[vel] += (170 * (targets[k] - st[key]) - 20 * st[vel]) * h;
          st[key] += st[vel] * h;
        }
        if (Math.abs(targets[k] - st[key]) < 0.002 && Math.abs(st[vel]) < 0.01) {
          st[key] = targets[k];
          st[vel] = 0;
        } else {
          busy = true;
        }
      });

      const pressTarget = pointer.down === index && settings.clickEffect && motion ? 0.988 : 1;
      for (let step = 0; step < steps; step += 1) {
        st.vpress += (420 * (pressTarget - st.press) - 28 * st.vpress) * h;
        st.press += st.vpress * h;
      }
      if (Math.abs(pressTarget - st.press) < 0.0002 && Math.abs(st.vpress) < 0.001) {
        st.press = pressTarget;
        st.vpress = 0;
      } else {
        busy = true;
      }

      write(card, st, '--mb-x', `${lx.toFixed(1)}px`);
      write(card, st, '--mb-y', `${ly.toFixed(1)}px`);
      write(card, st, '--mb-near', (settings.enableBorderGlow ? light.near : 0).toFixed(3));
      write(card, st, '--mb-hot', st.hot.toFixed(3));
      write(card, st, '--mb-rx', `${st.rx.toFixed(3)}deg`);
      write(card, st, '--mb-ry', `${st.ry.toFixed(3)}deg`);
      write(card, st, '--mb-tx', `${st.tx.toFixed(2)}px`);
      write(card, st, '--mb-ty', `${st.ty.toFixed(2)}px`);
      write(card, st, '--mb-press', st.press.toFixed(4));
      write(card, st, '--mb-wx', `${(wave.x - rect.left).toFixed(1)}px`);
      write(card, st, '--mb-wy', `${(wave.y - rect.top).toFixed(1)}px`);
      write(card, st, '--mb-wr', `${waveRadius.toFixed(1)}px`);
      write(card, st, '--mb-wa', waveAlpha.toFixed(3));
    });

    if (busy && visible) raf = requestAnimationFrame(frame);
  };

  const wake = () => {
    if (raf || !visible) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  };

  const cardIndex = (target) => {
    if (!(target instanceof Element)) return -1;
    const card = target.closest('.magic-bento__card');
    return card instanceof HTMLElement ? cards.indexOf(card) : -1;
  };

  const onPointerMove = (event) => {
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pointer.inside = true;
    wake();
  };

  const onPointerOut = (event) => {
    if (event.relatedTarget) return;
    pointer.inside = false;
    pointer.down = -1;
    wake();
  };

  const onPointerDown = (event) => {
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pointer.inside = true;
    pointer.down = cardIndex(event.target);
    wake();
  };

  const release = () => {
    if (pointer.down < 0) return;
    pointer.down = -1;
    wake();
  };

  const onClick = (event) => {
    const idx = cardIndex(event.target);
    if (idx < 0 || !settings.clickEffect) return;
    if (dirty) measure();
    const card = cards[idx];
    if (!card) return;
    const rect = card.getBoundingClientRect();
    const x = event.detail === 0 ? rect.left + rect.width / 2 : event.clientX;
    const y = event.detail === 0 ? rect.top + rect.height / 2 : event.clientY;
    startWave(x, y, 0.95);
    wake();
  };

  const onScroll = () => {
    dirty = true;
    wake();
  };

  // Immediate staggered reveal
  cells.forEach((cell, index) => {
    cell.style.setProperty('--mb-delay', `${motion && settings.intro ? index * STAGGER : 0}ms`);
    cell.dataset.state = 'in';
  });

  if (motion && settings.intro) {
    measure();
    introTimer = window.setTimeout(() => {
      if (bounds) startWave(bounds.left, bounds.top, 1.35);
      wake();
    }, 180);
  }

  let resizeObserver = null;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => {
      dirty = true;
      wake();
    });
    resizeObserver.observe(root);
  }

  let visibilityObserver = null;
  if (typeof IntersectionObserver !== 'undefined') {
    visibilityObserver = new IntersectionObserver((entries) => {
      visible = entries.some((entry) => entry.isIntersecting);
      if (visible) {
        dirty = true;
        wake();
      }
    });
    visibilityObserver.observe(root);
  }

  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pointerdown', onPointerDown, { passive: true });
  window.addEventListener('pointerup', release, { passive: true });
  window.addEventListener('pointercancel', release, { passive: true });
  window.addEventListener('scroll', onScroll, { passive: true, capture: true });
  window.addEventListener('resize', onScroll, { passive: true });
  document.addEventListener('pointerout', onPointerOut);
  root.addEventListener('click', onClick);

  const cleanup = () => {
    cancelAnimationFrame(raf);
    window.clearTimeout(introTimer);
    resizeObserver?.disconnect();
    visibilityObserver?.disconnect();
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointerup', release);
    window.removeEventListener('pointercancel', release);
    window.removeEventListener('scroll', onScroll, { capture: true });
    window.removeEventListener('resize', onScroll);
    document.removeEventListener('pointerout', onPointerOut);
    root.removeEventListener('click', onClick);
  };

  activeBentoCleanups.set(root, cleanup);
  return cleanup;
}

export function mountAllMagicBentos(container = document) {
  if (!container) return [];
  const grids = Array.from(container.querySelectorAll('[data-magic-bento]'));
  return grids.map((grid) =>
    mountMagicBento(grid, {
      enableBorderGlow: true,
      enableSpotlight: true,
      spotlightRadius: Number(grid.dataset.spotlightRadius) || 320,
      clickEffect: true,
      intro: grid.dataset.intro !== 'false',
    }),
  );
}
