/**
 * Continuous Thermal Pitch Heatmap Canvas Renderer
 * Renders a broadcast-grade smooth Gaussian thermal field with isothermal contour rings
 * for both the fullscreen horizontal 45-degree tactical pitch and compact bento previews.
 */

const instances = new WeakMap();

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Maps normalized urgency [0..1] to the house thermal palette (Metal & Glass):
 * calm steel blue -> champagne gold -> muted crimson. Urgency stays readable
 * without neon greens/limes breaking the accent discipline.
 *   0.00 -> Deep steel blue (#28405f)
 *   0.44 -> Warm champagne (#c4a86e)
 *   0.62 -> Champagne gold (#e2c07c)
 *   0.85+ -> Muted crimson (#d64454)
 */
function sampleThermalRgb(u) {
  const stops = [
    { t: 0.0, r: 26, g: 44, b: 72 },     // calm deep steel
    { t: 0.3, r: 74, g: 106, b: 146 },   // steel blue
    { t: 0.52, r: 150, g: 128, b: 86 },  // dark champagne
    { t: 0.68, r: 203, g: 168, b: 104 }, // champagne gold
    { t: 0.82, r: 214, g: 122, b: 84 },  // muted amber red
    { t: 0.93, r: 214, g: 68, b: 84 },   // muted crimson hotspot
    { t: 1.0, r: 240, g: 110, b: 128 },  // bright critical core
  ];
  const x = clamp(u, 0, 1);
  for (let i = 0; i < stops.length - 1; i += 1) {
    const a = stops[i];
    const b = stops[i + 1];
    if (x <= b.t) {
      const k = (x - a.t) / Math.max(0.0001, b.t - a.t);
      return [
        Math.round(lerp(a.r, b.r, k)),
        Math.round(lerp(a.g, b.g, k)),
        Math.round(lerp(a.b, b.b, k)),
      ];
    }
  }
  return [240, 110, 128];
}

function drawPitchHeatmap(canvas, slots, options = {}) {
  const rect = canvas.getBoundingClientRect();
  const cssW = Math.max(160, Math.round(canvas.clientWidth || canvas.parentElement?.clientWidth || rect.width || 960));
  const cssH = Math.max(100, Math.round(canvas.clientHeight || canvas.parentElement?.clientHeight || rect.height || 540));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);

  // Subtle horizontal pitch stripes in obsidian/steel glass tones
  const stripeCount = options.compact ? 8 : 14;
  const stripeW = cssW / stripeCount;
  for (let i = 0; i < stripeCount; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(16, 24, 44, 0.5)' : 'rgba(8, 13, 26, 0.55)';
    ctx.fillRect(i * stripeW, 0, stripeW + 0.5, cssH);
  }

  if (!Array.isArray(slots) || !slots.length) {
    ctx.restore();
    return;
  }

  // Smooth continuous thermal scalar field -> upscaled with high-quality smoothing
  const gridW = options.compact ? 120 : 240;
  const gridH = Math.max(72, Math.round((gridW * cssH) / Math.max(1, cssW)));
  const off = document.createElement('canvas');
  off.width = gridW;
  off.height = gridH;
  const octx = off.getContext('2d');
  if (!octx) {
    ctx.restore();
    return;
  }

  const img = octx.createImageData(gridW, gridH);
  const data = img.data;
  const aspect = gridW / Math.max(1, gridH);

  // Pre-calculate wide overlapping Gaussian thermal kernels for all 11 tactical positions
  const kernels = slots.map((slot) => {
    const u = clamp((Number(slot.urgency) || 20) / 100, 0.06, 1);
    const sx = clamp((Number(slot.hx ?? slot.x) || 50) / 100, 0.05, 0.95);
    const sy = clamp((Number(slot.hy ?? slot.y) || 50) / 100, 0.05, 0.95);
    // Broad organic thermal spread so neighboring zones merge like a real broadcast heatmap
    const sigma = options.compact ? (0.13 + u * 0.06) : (0.132 + u * 0.072);
    const inv2Sigma2 = 1 / (2 * sigma * sigma);
    return { sx, sy, u, inv2Sigma2 };
  });

  for (let py = 0; py < gridH; py += 1) {
    const ny = (py + 0.5) / gridH;
    for (let px = 0; px < gridW; px += 1) {
      const nx = (px + 0.5) / gridW;
      let weightSum = 0;
      let weightedUrgency = 0;
      let peakKernel = 0;
      let hotBoost = 0;

      for (let i = 0; i < kernels.length; i += 1) {
        const k = kernels[i];
        const dx = (nx - k.sx) * (aspect * 0.66);
        const dy = ny - k.sy;
        const g = Math.exp(-(dx * dx + dy * dy) * k.inv2Sigma2);
        if (g > 0.0015) {
          // Critical & high-need zones radiate stronger thermal energy in overlapping regions
          const pull = g * (0.76 + k.u * 1.15);
          weightSum += pull;
          weightedUrgency += pull * k.u;
          if (g > peakKernel) peakKernel = g;
          if (k.u >= 0.48) {
            hotBoost = Math.max(hotBoost, g * k.u);
          }
        }
      }

      const idx = py * gridW + px;
      if (weightSum > 0.01) {
        const avgU = clamp(weightedUrgency / weightSum, 0, 1);
        // Smooth organic thermal saturation so adjacent zones melt together into real contours
        const coverage = clamp(1 - Math.exp(-weightSum * 1.42), 0, 1);
        const temp = clamp(avgU * 0.82 + hotBoost * 0.32 + peakKernel * avgU * 0.14, 0, 1);
        const [r, g, b] = sampleThermalRgb(temp);

        // Crisp multi-level isothermal contour rings (broadcast sports-analytics heatmap look)
        let contourBoost = 0;
        if (!options.compact && coverage > 0.2) {
          const levels = [0.28, 0.44, 0.6, 0.76, 0.89];
          for (let li = 0; li < levels.length; li += 1) {
            const dist = Math.abs(coverage - levels[li]);
            if (dist < 0.014) {
              contourBoost = Math.max(contourBoost, (1 - dist / 0.014) * 0.34);
            }
          }
        }

        const alpha = clamp((coverage * (0.68 + temp * 0.3)) + contourBoost * 0.38, 0, 0.94);

        const p4 = idx * 4;
        data[p4] = Math.min(255, Math.round(r + contourBoost * 85));
        data[p4 + 1] = Math.min(255, Math.round(g + contourBoost * 85));
        data[p4 + 2] = Math.min(255, Math.round(b + contourBoost * 75));
        data[p4 + 3] = Math.round(alpha * 255);
      }
    }
  }

  octx.putImageData(img, 0, 0);

  // Draw smoothly upscaled continuous thermal map with rich luminous bloom
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.globalCompositeOperation = 'screen';
  ctx.drawImage(off, 0, 0, cssW, cssH);

  // Second subtle feathered pass for silky continuous thermal cohesion
  ctx.globalAlpha = 0.52;
  ctx.drawImage(off, 0, 0, cssW, cssH);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';

  // Soft edge vignette so the pitch sits naturally on the dark obsidian stage
  const vig = ctx.createRadialGradient(
    cssW * 0.5,
    cssH * 0.5,
    Math.min(cssW, cssH) * 0.3,
    cssW * 0.5,
    cssH * 0.5,
    Math.max(cssW, cssH) * 0.76
  );
  vig.addColorStop(0, 'rgba(3, 8, 22, 0)');
  vig.addColorStop(1, 'rgba(2, 6, 18, 0.42)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, cssW, cssH);

  ctx.restore();
}

export function mountAllPitchHeatmaps(root = document) {
  const canvases = root.querySelectorAll('canvas[data-pitch-heatmap-canvas]');
  canvases.forEach((canvas) => {
    const prev = instances.get(canvas);
    if (prev) {
      prev.dispose();
      instances.delete(canvas);
    }

    let slots = [];
    try {
      slots = JSON.parse(canvas.dataset.heatSlots || '[]');
    } catch {
      slots = [];
    }
    const compact = canvas.dataset.heatCompact === '1';

    const renderNow = () => drawPitchHeatmap(canvas, slots, { compact });
    renderNow();

    let ro = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => renderNow());
      ro.observe(canvas.parentElement || canvas);
    }

    instances.set(canvas, {
      renderNow,
      dispose: () => {
        if (ro) ro.disconnect();
      },
    });
  });
}
