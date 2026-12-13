/**
 * Topps-Style 3D Physics FlipCard Controller
 * Ported directly from React Bits FlipCard spring/drag/tilt/glare physics
 * into zero-dependency vanilla ESM with on-demand rAF sleep for crisp performance.
 */

const activeControllers = new WeakMap();

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function mountSingleToppsFlipCard(root, options = {}) {
  const inner = root.querySelector('.topps-flip-inner');
  if (!inner) return null;

  const frontGlare = root.querySelector('.topps-glare.is-front');
  const backGlare = root.querySelector('.topps-glare.is-back');
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  const cfg = {
    stiffness: Number(options.stiffness) || 170,
    damping: Number(options.damping) || 20,
    tiltMax: Number(options.tiltMax) || 12,
    hoverScale: Number(options.hoverScale) || 1.03,
    glareOpacity: Number(options.glareOpacity) || 0.24,
    onFlipChange: typeof options.onFlipChange === 'function' ? options.onFlipChange : null,
  };

  let isFlipped = root.classList.contains('is-flipped');
  let flipAngle = isFlipped ? 180 : 0;
  let flipVel = 0;
  let flipTarget = flipAngle;

  let tiltX = 0;
  let tiltY = 0;
  let targetTiltX = 0;
  let targetTiltY = 0;

  let scale = 1;
  let targetScale = 1;

  let glareX = 50;
  let glareY = 30;
  let glareAlpha = 0;
  let targetGlareAlpha = 0;

  let dragging = false;
  let pointerId = null;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragStartAngle = 0;
  let dragMoved = false;
  let lastDragX = 0;
  let lastDragTime = 0;
  let flickVelocity = 0;

  let raf = 0;
  let lastFrame = 0;

  function syncClasses(flipped) {
    root.classList.toggle('is-flipped', flipped);
    root.setAttribute('aria-pressed', flipped ? 'true' : 'false');
  }

  function applyTransform() {
    const showBack = Math.abs(((flipAngle % 360) + 360) % 360 - 180) < 90;
    root.classList.toggle('is-showing-back', showBack);

    const rotY = flipAngle + (showBack ? -tiltY : tiltY);
    const rotX = tiltX;
    inner.style.transform = `scale(${scale.toFixed(4)}) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg)`;

    const glareBg = `radial-gradient(circle at ${glareX.toFixed(1)}% ${glareY.toFixed(1)}%, rgba(255,255,255,${(glareAlpha * 1.15).toFixed(3)}) 0%, rgba(226,192,124,${(glareAlpha * 0.35).toFixed(3)}) 28%, transparent 66%)`;
    if (frontGlare) frontGlare.style.background = glareBg;
    if (backGlare) backGlare.style.background = glareBg;
  }

  function wake() {
    if (raf) return;
    lastFrame = performance.now();
    raf = requestAnimationFrame(tick);
  }

  function tick(now) {
    raf = 0;
    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000));
    lastFrame = now;

    if (reduced) {
      flipAngle = flipTarget;
      flipVel = 0;
      tiltX = 0;
      tiltY = 0;
      scale = 1;
      glareAlpha = 0;
      applyTransform();
      return;
    }

    if (!dragging) {
      const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
      const h = dt / steps;
      for (let i = 0; i < steps; i += 1) {
        const force = cfg.stiffness * (flipTarget - flipAngle) - cfg.damping * flipVel;
        flipVel += force * h;
        flipAngle += flipVel * h;
      }
    }

    const follow = 1 - Math.exp(-dt * 14);
    tiltX += (targetTiltX - tiltX) * follow;
    tiltY += (targetTiltY - tiltY) * follow;
    scale += (targetScale - scale) * follow;
    glareAlpha += (targetGlareAlpha - glareAlpha) * follow;

    const settled =
      !dragging &&
      Math.abs(flipTarget - flipAngle) < 0.08 &&
      Math.abs(flipVel) < 0.08 &&
      Math.abs(targetTiltX - tiltX) < 0.04 &&
      Math.abs(targetTiltY - tiltY) < 0.04 &&
      Math.abs(targetScale - scale) < 0.001 &&
      Math.abs(targetGlareAlpha - glareAlpha) < 0.005;

    if (settled) {
      flipAngle = flipTarget;
      flipVel = 0;
      tiltX = targetTiltX;
      tiltY = targetTiltY;
      scale = targetScale;
      glareAlpha = targetGlareAlpha;
    }

    applyTransform();

    if (!settled) {
      raf = requestAnimationFrame(tick);
    }
  }

  function setFlipped(nextFlipped, { notify = true } = {}) {
    isFlipped = Boolean(nextFlipped);
    flipTarget = isFlipped ? 180 : 0;
    syncClasses(isFlipped);
    if (notify && cfg.onFlipChange) {
      cfg.onFlipChange(root.dataset.cardPlayerId || '', isFlipped);
    }
    wake();
  }

  function isInteractiveChild(target) {
    return Boolean(target?.closest?.('button, a, input, select, textarea, label'));
  }

  function onPointerDown(e) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (isInteractiveChild(e.target)) return;
    dragging = true;
    pointerId = e.pointerId;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    lastDragX = e.clientX;
    lastDragTime = performance.now();
    dragStartAngle = flipAngle;
    dragMoved = false;
    flickVelocity = 0;
    targetScale = cfg.hoverScale;
    try {
      root.setPointerCapture(pointerId);
    } catch {
      // ignore if capture fails
    }
    wake();
  }

  function onPointerMove(e) {
    const rect = root.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const nx = clamp(((e.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
    const ny = clamp(((e.clientY - rect.top) / rect.height) * 2 - 1, -1, 1);

    glareX = clamp(((e.clientX - rect.left) / rect.width) * 100, 0, 100);
    glareY = clamp(((e.clientY - rect.top) / rect.height) * 100, 0, 100);
    targetGlareAlpha = cfg.glareOpacity;

    if (dragging && e.pointerId === pointerId) {
      const dx = e.clientX - dragStartX;
      const dy = e.clientY - dragStartY;
      if (!dragMoved && Math.hypot(dx, dy) > 8) {
        dragMoved = true;
      }
      if (dragMoved) {
        const dragDist = Math.max(140, rect.width);
        const now = performance.now();
        const dtMs = Math.max(4, now - lastDragTime);
        const instantVel = ((e.clientX - lastDragX) / dragDist) * 180 / (dtMs / 1000);
        flickVelocity = flickVelocity * 0.5 + instantVel * 0.5;
        lastDragX = e.clientX;
        lastDragTime = now;

        flipAngle = clamp(dragStartAngle + (dx / dragDist) * 180, -35, 215);
        targetTiltX = -ny * (cfg.tiltMax * 0.45);
        targetTiltY = 0;
        applyTransform();
      }
      return;
    }

    if (e.pointerType === 'mouse') {
      targetTiltX = -ny * cfg.tiltMax;
      targetTiltY = nx * cfg.tiltMax;
      targetScale = cfg.hoverScale;
      wake();
    }
  }

  function onPointerUp(e) {
    if (!dragging || e.pointerId !== pointerId) return;
    dragging = false;
    try {
      if (root.hasPointerCapture(pointerId)) root.releasePointerCapture(pointerId);
    } catch {
      // ignore
    }
    pointerId = null;

    if (!dragMoved) {
      setFlipped(!isFlipped);
    } else {
      const projected = flipAngle + flickVelocity * 0.16;
      const next = projected >= 90;
      flipVel = clamp(flickVelocity, -520, 520);
      setFlipped(next);
    }
  }

  function onPointerLeave(e) {
    if (dragging && e.pointerId === pointerId) return;
    targetTiltX = 0;
    targetTiltY = 0;
    targetScale = 1;
    targetGlareAlpha = 0;
    wake();
  }

  function onKeyDown(e) {
    if (isInteractiveChild(e.target)) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setFlipped(!isFlipped);
    }
  }

  root.addEventListener('pointerdown', onPointerDown);
  root.addEventListener('pointermove', onPointerMove);
  root.addEventListener('pointerup', onPointerUp);
  root.addEventListener('pointercancel', onPointerUp);
  root.addEventListener('pointerleave', onPointerLeave);
  root.addEventListener('keydown', onKeyDown);

  syncClasses(isFlipped);
  applyTransform();

  return {
    toggle: () => setFlipped(!isFlipped),
    setFlipped,
    dispose: () => {
      cancelAnimationFrame(raf);
      root.removeEventListener('pointerdown', onPointerDown);
      root.removeEventListener('pointermove', onPointerMove);
      root.removeEventListener('pointerup', onPointerUp);
      root.removeEventListener('pointercancel', onPointerUp);
      root.removeEventListener('pointerleave', onPointerLeave);
      root.removeEventListener('keydown', onKeyDown);
    },
  };
}

export function mountAllToppsFlipCards(root = document, options = {}) {
  const cards = root.querySelectorAll('[data-topps-flip-card]');
  cards.forEach((card) => {
    const prev = activeControllers.get(card);
    if (prev) {
      prev.dispose();
      activeControllers.delete(card);
    }
    const ctrl = mountSingleToppsFlipCard(card, options);
    if (ctrl) activeControllers.set(card, ctrl);
  });
}

export function toggleToppsFlipCard(cardEl) {
  const ctrl = activeControllers.get(cardEl);
  if (ctrl) {
    ctrl.toggle();
    return true;
  }
  return false;
}
