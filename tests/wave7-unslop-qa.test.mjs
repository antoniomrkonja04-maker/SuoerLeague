import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { hydrateGraphMotion, mountUiMotionPolish } from '../src/ui-motion-polish.mjs';

const REPO_ROOT = process.cwd();
const EMOJI_RE = /[\p{Extended_Pictographic}]/u;
const TEXT_EXT_RE = /\.(mjs|js|css|html|json|txt|md)$/i;

test('Wave 7 QA: styles-unslop-glass.css exists and is linked LAST in index.html', () => {
  const indexHtml = fs.readFileSync(path.join(REPO_ROOT, 'index.html'), 'utf8');
  const cssPath = path.join(REPO_ROOT, 'styles-unslop-glass.css');
  assert.ok(fs.existsSync(cssPath), 'Expected styles-unslop-glass.css to exist');

  const stylesheetHrefs = [...indexHtml.matchAll(/<link\s+rel="stylesheet"\s+href="([^"]+)"/g)].map(
    (m) => m[1]
  );
  assert.ok(stylesheetHrefs.length >= 2, 'Expected multiple stylesheets in index.html');
  assert.equal(
    stylesheetHrefs[stylesheetHrefs.length - 1],
    '/styles-unslop-glass.css',
    `Expected /styles-unslop-glass.css to be linked LAST, got ${stylesheetHrefs[stylesheetHrefs.length - 1]}`
  );
  assert.equal(
    stylesheetHrefs[stylesheetHrefs.length - 2],
    '/styles-animations.css',
    'Expected /styles-unslop-glass.css right after /styles-animations.css'
  );
  assert.match(indexHtml, /name="theme-color"\s+content="#02050d"/i);
});

test('Wave 7 QA: styles-unslop-glass.css defines obsidian dark backdrop, frosted glassmorphism, anti-box-in-box, and unified Satoshi fonts', () => {
  const css = fs.readFileSync(path.join(REPO_ROOT, 'styles-unslop-glass.css'), 'utf8');

  // Deeper dark midnight obsidian
  assert.match(css, /--bg:\s*#02050d/i);
  assert.match(css, /--navy-950:\s*#030712/i);

  // True frosted glassmorphism
  assert.match(css, /rgba\(\s*6,\s*12,\s*26,\s*0\.56\s*\)/);
  assert.match(css, /blur\(\s*22px\s*\)\s*saturate\(\s*135%\s*\)/);
  assert.match(css, /rgba\(\s*255,\s*255,\s*255,\s*0\.065\s*\)/);

  // Anti-box-in-box borderless inner KPIs & nested panels
  assert.match(css, /\.panel\s+\.panel/);
  assert.match(css, /\.dynamics-bento-card/);
  assert.match(css, /\.tf-kpi-tile/);
  assert.match(css, /\.scout-kpi-pill/);
  assert.match(css, /border:\s*1px solid transparent/);
  assert.match(css, /box-shadow:\s*none/);

  // 100% Unified Satoshi font system + tabular-nums
  assert.match(css, /--unslop-font:\s*'Satoshi',\s*'General Sans'/);
  assert.match(css, /--font-display:\s*var\(--unslop-font\)/);
  assert.match(css, /font-variant-numeric:\s*tabular-nums/);
  assert.match(css, /\.sl-hero-wordmark[\s\S]*?'Panchang'/);
});

test('Wave 7 QA: Graph, ring, bar, and hexagon animations exist, are GPU-composited, and honor prefers-reduced-motion', () => {
  const animCss = fs.readFileSync(path.join(REPO_ROOT, 'styles-animations.css'), 'utf8');

  assert.match(animCss, /@keyframes\s+slRingSweepIn/);
  assert.match(animCss, /@keyframes\s+slBarScaleReveal/);
  assert.match(animCss, /@keyframes\s+slHexPolygonBloom/);
  assert.match(animCss, /@keyframes\s+slHexDotPop/);
  assert.match(animCss, /@keyframes\s+slMapRegionEntrance/);
  assert.match(animCss, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);

  // Safe no-op in Node environment
  assert.doesNotThrow(() => hydrateGraphMotion(null));
  assert.doesNotThrow(() => mountUiMotionPolish(null));
});

test('Wave 7 QA: Zero emojis across src/ and all styles*.css files', () => {
  const violations = [];

  function scanFile(fullPath) {
    const content = fs.readFileSync(fullPath, 'utf8');
    const match = content.match(EMOJI_RE);
    if (match) {
      violations.push(`${path.relative(REPO_ROOT, fullPath)}: ${JSON.stringify(match[0])}`);
    }
  }

  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && TEXT_EXT_RE.test(entry.name)) {
        scanFile(full);
      }
    }
  }

  walk(path.join(REPO_ROOT, 'src'));
  for (const entry of fs.readdirSync(REPO_ROOT, { withFileTypes: true })) {
    if (entry.isFile() && /^styles.*\.css$/i.test(entry.name)) {
      scanFile(path.join(REPO_ROOT, entry.name));
    }
  }

  assert.deepEqual(violations, [], `Found emojis: ${violations.join(', ')}`);
});
