#!/usr/bin/env node
/**
 * SUPER LEAGUE Obsidian Glass Broadcast HUD Texture Generator for FIFA 16
 *
 * Reads fifa16-broadcast-mod/manifest.json + every extracted preview PNG,
 * renders pixel-for-pixel exact-dimension RGBA PNG replacements into
 * fifa16-broadcast-mod/custom-textures/ using a hybrid dual engine:
 *   1. Engine A (Headless Chrome SVG-to-Canvas): crisp supersampled vector art
 *      for bespoke SUPER LEAGUE logos, emblems, trapezoid banners, TV watermark,
 *      crest medallions, diagonal wings, penalty orbs, and goal banners.
 *   2. Engine B (Exact-Alpha Obsidian Glass Material Shaders): 9-slice-continuous
 *      luminance-aware RGBA shading preserving exact original alpha silhouettes
 *      and Apt UV clamping for scorebugs, lower-thirds, player NIBs, wipes,
 *      tactical radars, and shot power bars.
 *
 * Also writes:
 *   - fifa16-broadcast-mod/custom-textures/textures-map.json
 *   - fifa16-broadcast-mod/custom-textures/COMPARISON_SHEET.png
 *   - fifa16-broadcast-mod/custom-textures/_sheets/SHEET_CUSTOM_*.png
 */

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import zlib from "node:zlib";
import net from "node:net";
import { spawn } from "node:child_process";

const WORKSPACE = process.cwd();
const MOD_ROOT = path.join(WORKSPACE, "fifa16-broadcast-mod");
const MANIFEST_PATH = path.join(MOD_ROOT, "manifest.json");
const CUSTOM_ROOT = path.join(MOD_ROOT, "custom-textures");
const SHEETS_DIR = path.join(CUSTOM_ROOT, "_sheets");
const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

// ---------------------------------------------------------------------------
// Palette: SUPER LEAGUE Obsidian Glass (matching reference + Volt accents)
// ---------------------------------------------------------------------------
const PAL = {
  obsDeep: [2, 5, 13],       // #02050d
  obsCore: [5, 12, 26],      // #050c1a
  obsSlate: [8, 20, 43],     // #08142b
  cobaltDark: [12, 32, 82],  // #0c2052
  cobaltMid: [19, 54, 136],  // #133688
  cobaltBright: [29, 78, 216], // #1d4ed8
  cobaltGlow: [56, 189, 248],  // #38bdf8
  iceSpec: [219, 234, 254],  // #dbeafe
  iceWhite: [244, 249, 255], // #f4f9ff
  volt: [232, 255, 0],       // #e8ff00
  voltSoft: [200, 230, 24],
  emerald: [34, 197, 94],    // #22c55e
  crimson: [239, 68, 68],    // #ef4444
  crimsonDeep: [153, 27, 27],
  amber: [249, 115, 22],     // #f97316
  lightSilverHi: [242, 248, 255],
  lightSilverMid: [216, 230, 246],
  lightSilverLo: [182, 204, 230],
};

// ---------------------------------------------------------------------------
// Pure-Node PNG Codec (RGBA 8-bit)
// ---------------------------------------------------------------------------
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const body = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crcBuf]);
}

function encodePng(w, h, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = w * 4;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (stride + 1)] = 0; // filter None
    const srcOff = y * stride;
    raw.set(rgba.subarray(srcOff, srcOff + stride), y * (stride + 1) + 1);
  }
  const idat = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    sig,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function decodePngBuffer(buf) {
  let pos = 8;
  let w = 0, h = 0, colorType = 6;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString("ascii", pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === "IHDR") {
      w = data.readUInt32BE(0);
      h = data.readUInt32BE(4);
      colorType = data[9];
    } else if (type === "IDAT") {
      idat.push(data);
    }
    pos += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 4 ? 2 : 1;
  const stride = w * bpp;
  const out = new Uint8Array(w * h * 4);
  const prev = new Uint8Array(stride);
  const cur = new Uint8Array(stride);
  let rp = 0;
  for (let y = 0; y < h; y++) {
    const f = raw[rp++];
    for (let i = 0; i < stride; i++) {
      const x = raw[rp++];
      const a = i >= bpp ? cur[i - bpp] : 0;
      const b = prev[i];
      const c = i >= bpp ? prev[i - bpp] : 0;
      let v = x;
      if (f === 1) v = (x + a) & 255;
      else if (f === 2) v = (x + b) & 255;
      else if (f === 3) v = (x + ((a + b) >> 1)) & 255;
      else if (f === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        const pr = (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c);
        v = (x + pr) & 255;
      }
      cur[i] = v;
    }
    for (let x = 0; x < w; x++) {
      const di = (y * w + x) * 4;
      const si = x * bpp;
      if (bpp === 4) {
        out[di] = cur[si]; out[di + 1] = cur[si + 1]; out[di + 2] = cur[si + 2]; out[di + 3] = cur[si + 3];
      } else if (bpp === 3) {
        out[di] = cur[si]; out[di + 1] = cur[si + 1]; out[di + 2] = cur[si + 2]; out[di + 3] = 255;
      } else if (bpp === 2) {
        out[di] = out[di + 1] = out[di + 2] = cur[si]; out[di + 3] = cur[si + 1];
      } else {
        out[di] = out[di + 1] = out[di + 2] = cur[si]; out[di + 3] = 255;
      }
    }
    prev.set(cur);
  }
  return { w, h, rgba: out };
}

function writeFileSafe(filePath, data) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      fs.writeFileSync(filePath, data);
      return;
    } catch (err) {
      if (attempt === 4) throw err;
      const start = Date.now();
      while (Date.now() - start < 40 * (attempt + 1)) {}
    }
  }
}

function decodePngFile(filePath) {
  return decodePngBuffer(fs.readFileSync(filePath));
}

// ---------------------------------------------------------------------------
// Math / Color Utilities
// ---------------------------------------------------------------------------
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const clamp255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

function mixRgb(c1, c2, t) {
  const k = clamp01(t);
  return [
    lerp(c1[0], c2[0], k),
    lerp(c1[1], c2[1], k),
    lerp(c1[2], c2[2], k),
  ];
}

function sampleGradient(stops, t) {
  const k = clamp01(t);
  if (k <= stops[0][0]) return stops[0][1].slice();
  for (let i = 1; i < stops.length; i++) {
    if (k <= stops[i][0]) {
      const localT = (k - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]);
      return mixRgb(stops[i - 1][1], stops[i][1], localT);
    }
  }
  return stops[stops.length - 1][1].slice();
}

function luma(r, g, b) {
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

/**
 * Detect Apt POT edge-clamp active region (activeW, activeH) from original image.
 */
function detectActiveRect(img) {
  const { w, h, rgba } = img;
  let activeH = h;
  for (let y = h - 2; y >= 0; y--) {
    let diff = 0;
    for (let x = 0; x < w; x++) {
      const i1 = (y * w + x) * 4, i2 = ((h - 1) * w + x) * 4;
      diff += Math.abs(rgba[i1] - rgba[i2]) + Math.abs(rgba[i1 + 1] - rgba[i2 + 1]) +
        Math.abs(rgba[i1 + 2] - rgba[i2 + 2]) + Math.abs(rgba[i1 + 3] - rgba[i2 + 3]);
    }
    if (diff / (w * 4) > 1.5) { activeH = y + 1; break; }
  }
  let activeW = w;
  for (let x = w - 2; x >= 0; x--) {
    let diff = 0;
    for (let y = 0; y < activeH; y++) {
      const i1 = (y * w + x) * 4, i2 = (y * w + (w - 1)) * 4;
      diff += Math.abs(rgba[i1] - rgba[i2]) + Math.abs(rgba[i1 + 1] - rgba[i2 + 1]) +
        Math.abs(rgba[i1 + 2] - rgba[i2 + 2]) + Math.abs(rgba[i1 + 3] - rgba[i2 + 3]);
    }
    if (diff / (activeH * 4) > 1.5) { activeW = x + 1; break; }
  }
  return { activeW, activeH };
}

/**
 * Edge-clamp pixels outside (activeW, activeH) using last active row/column.
 */
function applyEdgeClamp(rgba, w, h, activeW, activeH) {
  for (let y = 0; y < activeH; y++) {
    const srcX = Math.max(0, activeW - 1);
    const si = (y * w + srcX) * 4;
    for (let x = activeW; x < w; x++) {
      const di = (y * w + x) * 4;
      rgba[di] = rgba[si];
      rgba[di + 1] = rgba[si + 1];
      rgba[di + 2] = rgba[si + 2];
      rgba[di + 3] = rgba[si + 3];
    }
  }
  const srcY = Math.max(0, activeH - 1);
  for (let y = activeH; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const si = (srcY * w + x) * 4;
      const di = (y * w + x) * 4;
      rgba[di] = rgba[si];
      rgba[di + 1] = rgba[si + 1];
      rgba[di + 2] = rgba[si + 2];
      rgba[di + 3] = rgba[si + 3];
    }
  }
}

/**
 * Clean transparent RGB values to prevent bright DXT5 bilinear edge fringes.
 */
function sanitizeTransparentRgb(rgba, w, h, fillRgb = PAL.obsDeep) {
  for (let i = 0; i < w * h * 4; i += 4) {
    if (rgba[i + 3] === 0) {
      rgba[i] = fillRgb[0];
      rgba[i + 1] = fillRgb[1];
      rgba[i + 2] = fillRgb[2];
    }
  }
}

// ---------------------------------------------------------------------------
// Engine A: Headless Chrome Persistent SVG -> Exact RGBA PNG Renderer
// ---------------------------------------------------------------------------
function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
    srv.on("error", reject);
  });
}

class ChromeSvgRenderer {
  constructor() {
    this.proc = null;
    this.ws = null;
    this.userDataDir = null;
    this.nextId = 1;
    this.pending = new Map();
  }

  async start() {
    const port = await getFreePort();
    this.userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "f16-svg-chrome-"));
    this.proc = spawn(CHROME_PATH, [
      "--headless=new",
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${this.userDataDir}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-extensions",
      "--disable-sync",
      "--disable-background-networking",
      "--hide-scrollbars",
      "about:blank",
    ], { stdio: "ignore" });

    let wsUrl = null;
    for (let attempt = 0; attempt < 60; attempt++) {
      try {
        const res = await fetch(`http://127.0.0.1:${port}/json/list`);
        const pages = await res.json();
        const target = pages.find((p) => p.type === "page" && p.webSocketDebuggerUrl);
        if (target) {
          wsUrl = target.webSocketDebuggerUrl;
          break;
        }
      } catch {
        // waiting for Chrome
      }
      await new Promise((r) => setTimeout(r, 150));
    }
    if (!wsUrl) throw new Error("Failed to connect to headless Chrome CDP");

    this.ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => {
      this.ws.addEventListener("open", resolve, { once: true });
      this.ws.addEventListener("error", reject, { once: true });
    });
    this.ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(ev.data.toString());
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    });
    await this.cdp("Runtime.enable");
  }

  cdp(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  /**
   * Renders an SVG string onto a transparent supersampled canvas in Chrome and
   * returns exact { w, h, rgba } decoded PNG pixels.
   */
  async renderSvg(svgString, w, h, supersample = 2) {
    const expr = `(async () => {
      const svg = ${JSON.stringify(svgString)};
      const W = ${w}, H = ${h}, SS = ${supersample};
      const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      try {
        const img = new Image();
        img.width = W * SS;
        img.height = H * SS;
        await new Promise((res, rej) => {
          img.onload = res;
          img.onerror = (e) => rej(new Error('SVG image load failed'));
          img.src = url;
        });
        const hi = document.createElement('canvas');
        hi.width = W * SS;
        hi.height = H * SS;
        const hctx = hi.getContext('2d');
        hctx.clearRect(0, 0, hi.width, hi.height);
        hctx.imageSmoothingEnabled = true;
        hctx.imageSmoothingQuality = 'high';
        hctx.drawImage(img, 0, 0, hi.width, hi.height);

        const out = document.createElement('canvas');
        out.width = W;
        out.height = H;
        const octx = out.getContext('2d');
        octx.clearRect(0, 0, W, H);
        octx.imageSmoothingEnabled = true;
        octx.imageSmoothingQuality = 'high';
        octx.drawImage(hi, 0, 0, W, H);
        return out.toDataURL('image/png');
      } finally {
        URL.revokeObjectURL(url);
      }
    })()`;

    const res = await this.cdp("Runtime.evaluate", {
      expression: expr,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error("SVG render error: " + JSON.stringify(res.exceptionDetails));
    }
    const dataUrl = res.result.value;
    const b64 = dataUrl.replace(/^data:image\/png;base64,/, "");
    return decodePngBuffer(Buffer.from(b64, "base64"));
  }

  /**
   * Renders an HTML page with embedded PNGs directly to a PNG buffer (for comparison sheets).
   */
  async renderHtmlToPng(htmlString, w, h) {
    await this.cdp("Emulation.setDeviceMetricsOverride", {
      width: w,
      height: h,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await this.cdp("Emulation.setDefaultBackgroundColorOverride", {
      color: { r: 6, g: 11, b: 22, a: 1 },
    });
    const b64Html = Buffer.from(htmlString, "utf8").toString("base64");
    await this.cdp("Page.enable");
    const loadPromise = new Promise((resolve) => {
      const handler = (ev) => {
        const msg = JSON.parse(ev.data.toString());
        if (msg.method === "Page.loadEventFired") {
          this.ws.removeEventListener("message", handler);
          resolve();
        }
      };
      this.ws.addEventListener("message", handler);
    });
    await this.cdp("Page.navigate", { url: `data:text/html;base64,${b64Html}` });
    await loadPromise;
    await new Promise((r) => setTimeout(r, 150));
    const shot = await this.cdp("Page.captureScreenshot", {
      format: "png",
      fromSurface: true,
    });
    return Buffer.from(shot.data, "base64");
  }

  async stop() {
    try { if (this.ws) this.ws.close(); } catch {}
    try { if (this.proc) this.proc.kill(); } catch {}
    await new Promise((r) => setTimeout(r, 200));
    try {
      if (this.userDataDir && fs.existsSync(this.userDataDir)) {
        fs.rmSync(this.userDataDir, { recursive: true, force: true });
      }
    } catch {}
  }
}

// ---------------------------------------------------------------------------
// Engine A: Bespoke SUPER LEAGUE SVG Generators (Hero Assets)
// ---------------------------------------------------------------------------
const SVG_DEFS_COMMON = `
  <linearGradient id="obsBody" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#0b1a38"/>
    <stop offset="44%" stop-color="#040b18"/>
    <stop offset="100%" stop-color="#02050d"/>
  </linearGradient>
  <linearGradient id="cobaltFacetL" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0%" stop-color="#1d4ed8"/>
    <stop offset="55%" stop-color="#0f2964"/>
    <stop offset="100%" stop-color="#050e24"/>
  </linearGradient>
  <linearGradient id="cobaltFacetR" x1="1" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#1d4ed8"/>
    <stop offset="55%" stop-color="#0f2964"/>
    <stop offset="100%" stop-color="#050e24"/>
  </linearGradient>
  <linearGradient id="glassArc" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#e0f2fe" stop-opacity="0.32"/>
    <stop offset="55%" stop-color="#38bdf8" stop-opacity="0.09"/>
    <stop offset="100%" stop-color="#38bdf8" stop-opacity="0"/>
  </linearGradient>
  <linearGradient id="voltBar" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0%" stop-color="#38bdf8"/>
    <stop offset="18%" stop-color="#e8ff00"/>
    <stop offset="82%" stop-color="#e8ff00"/>
    <stop offset="100%" stop-color="#38bdf8"/>
  </linearGradient>
  <linearGradient id="iceText" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#ffffff"/>
    <stop offset="65%" stop-color="#e2eeff"/>
    <stop offset="100%" stop-color="#b6d0f4"/>
  </linearGradient>
  <filter id="textShadow" x="-10%" y="-20%" width="120%" height="150%">
    <feDropShadow dx="0" dy="1" stdDeviation="1" flood-color="#02050d" flood-opacity="0.95"/>
  </filter>
  <filter id="voltGlow" x="-20%" y="-20%" width="140%" height="140%">
    <feDropShadow dx="0" dy="0" stdDeviation="1.4" flood-color="#e8ff00" flood-opacity="0.55"/>
  </filter>
`;

const HERO_SVG_BUILDERS = {
  // 1. overlaycomponents_9:#95 (128x32, active 127x18, clamp y=18..31) — replaces "EA SPORTS"
  overlaycomponents_9__95: () => ({
    mode: "clamp-box",
    activeW: 127,
    activeH: 18,
    supersample: 4,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="32" viewBox="0 0 128 32">
      <defs>${SVG_DEFS_COMMON}</defs>
      <!-- Strictly inside y=1..16 so row 17 is transparent (zero clamp streaks!) -->
      <g filter="url(#textShadow)">
        <!-- Crisp Electric Volt + Cobalt micro chevron emblem -->
        <polygon points="3,3 9,3 6,14.5 2,14.5" fill="#e8ff00"/>
        <polygon points="10.5,3 13.8,3 10.8,14.5 7.5,14.5" fill="#38bdf8"/>
        <!-- SUPER LEAGUE crisp condensed wordmark with tight balanced kerning -->
        <text x="18" y="13.8" font-family="Bahnschrift, 'Arial Narrow', sans-serif"
              font-weight="800" font-stretch="condensed" font-size="14.2"
              letter-spacing="1.1"><tspan fill="url(#iceText)">SUPER </tspan><tspan fill="#e8ff00">LEAGUE</tspan></text>
      </g>
    </svg>`,
  }),

  // 2. overlaycomponents_9:#97 (256x32, active 255x16, clamp y=16..31) — replaces "FIFA 16 ULTIMATE TEAM"
  overlaycomponents_9__97: () => ({
    mode: "clamp-box",
    activeW: 255,
    activeH: 16,
    supersample: 4,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="32" viewBox="0 0 256 32">
      <defs>${SVG_DEFS_COMMON}</defs>
      <g filter="url(#textShadow)">
        <!-- Left SL Electric Volt crest block (kept above y=13 so row 15 is 100% transparent!) -->
        <polygon points="5,1 38,1 34,12.5 1,12.5" fill="#071530" stroke="#38bdf8" stroke-width="0.9"/>
        <polygon points="1.4,11.2 34.4,11.2 34,12.5 1,12.5" fill="#e8ff00"/>
        <text x="19.5" y="10.2" text-anchor="middle" font-family="Bahnschrift, sans-serif"
              font-weight="900" font-size="10.6" letter-spacing="0.9" fill="#e8ff00">SL</text>
        <!-- Divider slash -->
        <polygon points="44,1.5 48,1.5 44,12.4 40,12.4" fill="#e8ff00"/>
        <!-- Wide-tracked SUPER LEAGUE BROADCAST title -->
        <text x="55" y="11.6" font-family="Bahnschrift, 'Arial Narrow', sans-serif"
              font-weight="800" font-stretch="condensed" font-size="13.2"
              letter-spacing="2.8"><tspan fill="url(#iceText)">SUPER </tspan><tspan fill="#e8ff00">LEAGUE</tspan></text>
        <!-- Subtle right accent bar -->
        <rect x="206" y="5.6" width="44" height="2.2" rx="1.1" fill="url(#voltBar)"/>
      </g>
    </svg>`,
  }),

  // 3. overlaycomponents_9:#319 (512x64, active 419x45) — wide trapezoid "SUPER LEAGUE" banner
  overlaycomponents_9__319: () => ({
    mode: "trapezoid-clamp",
    activeW: 419,
    activeH: 45,
    supersample: 2,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="64" viewBox="0 0 512 64">
      <defs>${SVG_DEFS_COMMON}</defs>
      <!-- Full Obsidian Glass base -->
      <rect x="0" y="0" width="424" height="46" fill="url(#obsBody)"/>
      <!-- Left & Right Midnight Cobalt diagonal broadcast facets (reference aesthetic!) -->
      <polygon points="0,0 132,0 162,46 0,46" fill="url(#cobaltFacetL)"/>
      <polygon points="94,0 128,0 158,46 124,46" fill="#1d4ed8" opacity="0.32"/>
      <polygon points="292,0 424,0 424,46 262,46" fill="url(#cobaltFacetR)"/>
      <polygon points="296,0 330,0 300,46 266,46" fill="#1d4ed8" opacity="0.32"/>
      <!-- Curved glossy upper broadcast glass sheen -->
      <path d="M0,0 L424,0 L424,18 Q212,26 0,18 Z" fill="url(#glassArc)"/>
      <!-- Top ice-blue specular rim -->
      <rect x="10" y="0.5" width="404" height="1.5" fill="#7dd3fc" opacity="0.85"/>
      <!-- Bottom razor Electric Volt accent rail with 2px dark obsidian lip below so Apt clamp stays dark cobalt! -->
      <rect x="26" y="39.8" width="372" height="2.4" fill="url(#voltBar)"/>
      <rect x="0" y="42.5" width="424" height="3.5" fill="#040b18"/>
      <!-- Crisp centered SUPER LEAGUE lockup -->
      <g filter="url(#textShadow)">
        <polygon points="78,11 88,11 81,32 71,32" fill="#e8ff00"/>
        <polygon points="91,11 96,11 89,32 84,32" fill="#38bdf8"/>
        <text x="218" y="30" text-anchor="middle" font-family="Bahnschrift, 'Arial Narrow', sans-serif"
              font-weight="800" font-stretch="condensed" font-size="25.5"
              letter-spacing="4.2" fill="url(#iceText)">SUPER LEAGUE</text>
        <polygon points="342,11 347,11 340,32 335,32" fill="#38bdf8"/>
        <polygon points="350,11 360,11 353,32 343,32" fill="#e8ff00"/>
      </g>
    </svg>`,
  }),

  // 4. overlaycomponents_9:#321 (256x64, active 207x44) — trapezoid "SL" emblem
  overlaycomponents_9__321: () => ({
    mode: "trapezoid-clamp",
    activeW: 207,
    activeH: 44,
    supersample: 2,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="64" viewBox="0 0 256 64">
      <defs>${SVG_DEFS_COMMON}</defs>
      <rect x="0" y="0" width="212" height="45" fill="url(#obsBody)"/>
      <!-- Twin cobalt facets -->
      <polygon points="0,0 64,0 82,45 0,45" fill="url(#cobaltFacetL)"/>
      <polygon points="146,0 212,0 212,45 128,45" fill="url(#cobaltFacetR)"/>
      <!-- Curved upper glass sheen -->
      <path d="M0,0 L212,0 L212,18 Q106,25 0,18 Z" fill="url(#glassArc)"/>
      <rect x="0" y="0.5" width="212" height="1.5" fill="#7dd3fc" opacity="0.85"/>
      <!-- Volt rail slightly above bottom edge so clamped glow stays deep obsidian-cobalt -->
      <rect x="16" y="39" width="176" height="2.2" fill="url(#voltBar)"/>
      <rect x="0" y="41.5" width="212" height="3.5" fill="#040b18"/>
      <!-- Bold SL monogram + SUPER LEAGUE tag -->
      <g filter="url(#textShadow)">
        <polygon points="44,9 52,9 46,31 38,31" fill="#e8ff00"/>
        <text x="103" y="27.5" text-anchor="middle" font-family="Bahnschrift, sans-serif"
              font-weight="900" font-size="24" letter-spacing="3.5" fill="url(#iceText)">SL</text>
        <text x="104" y="36.6" text-anchor="middle" font-family="Bahnschrift, sans-serif"
              font-weight="700" font-size="7.2" letter-spacing="2.4" fill="#e8ff00">SUPER LEAGUE</text>
        <polygon points="159,9 167,9 161,31 153,31" fill="#38bdf8"/>
      </g>
    </svg>`,
  }),

  // 5. overlay_7002:#57 (128x128) — SUPER LEAGUE Starball (replaces Bundesliga Meisterschale)
  overlay_7002__57: () => {
    const starballPath = path.join(WORKSPACE, "src", "assets", "images", "regenerated_image_1794491182381.png");
    const starballDataUri = `data:image/png;base64,${fs.readFileSync(starballPath).toString("base64")}`;
    return {
      mode: "exact-alpha",
      supersample: 2,
      svg: `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
        <defs>
          <radialGradient id="starballRimShade" cx="50%" cy="50%" r="50%">
            <stop offset="86%" stop-color="#020612" stop-opacity="0"/>
            <stop offset="96%" stop-color="#040c1f" stop-opacity="0.35"/>
            <stop offset="100%" stop-color="#02050d" stop-opacity="0.82"/>
          </radialGradient>
        </defs>
        <rect width="128" height="128" fill="#030916"/>
        <!-- Tight halo-free crop of the official Super League Starball (367..653 x 382..644) mapped edge-to-edge into a perfect 128x128 sphere -->
        <svg x="-1.5" y="-1.5" width="131" height="131" viewBox="367 382 286 262" preserveAspectRatio="none">
          <image href="${starballDataUri}" x="0" y="0" width="1024" height="1024"/>
        </svg>
        <!-- Subtle obsidian anti-halo perimeter blend -->
        <circle cx="64" cy="64" r="64" fill="url(#starballRimShade)"/>
      </svg>`,
    };
  },

  // 6. overlay_7004:#2 (128x128, active 109x92, clamp y=92..127) — Top-Right TV Broadcast Watermark
  overlay_7004__2: () => ({
    mode: "clamp-box",
    activeW: 109,
    activeH: 92,
    supersample: 2,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
      <defs>${SVG_DEFS_COMMON}</defs>
      <!-- Strictly inside x=2..106, y=2..88 so row 91 & col 108 are transparent! -->
      <g opacity="0.86">
        <!-- Frosted dark-obsidian broadcast glass bug pill -->
        <rect x="5" y="6" width="98" height="58" rx="9" fill="#040b18" fill-opacity="0.62"
              stroke="#dbeafe" stroke-opacity="0.72" stroke-width="1.8"/>
        <!-- Cobalt diagonal corner facet inside bug -->
        <clipPath id="bugClip"><rect x="6" y="7" width="96" height="56" rx="8"/></clipPath>
        <g clip-path="url(#bugClip)">
          <polygon points="6,7 38,7 22,63 6,63" fill="#1d4ed8" fill-opacity="0.45"/>
          <polygon points="80,7 102,7 102,63 68,63" fill="#1d4ed8" fill-opacity="0.32"/>
          <path d="M6,7 L102,7 L102,29 Q54,36 6,29 Z" fill="#f0f9ff" fill-opacity="0.16"/>
        </g>
        <!-- Electric Volt live dot + slash -->
        <circle cx="89" cy="18" r="4.2" fill="#e8ff00" filter="url(#voltGlow)"/>
        <polygon points="15,49 24,49 30,21 21,21" fill="#e8ff00"/>
        <!-- Crisp SL monogram -->
        <text x="58" y="47" text-anchor="middle" font-family="Bahnschrift, sans-serif"
              font-weight="900" font-size="34" letter-spacing="1.5" fill="#f8fafc"
              filter="url(#textShadow)">SL</text>
        <!-- SUPER LEAGUE crisp TV subtitle below pill -->
        <rect x="5" y="67" width="98" height="1.8" rx="0.9" fill="url(#voltBar)"/>
        <text x="54" y="83" text-anchor="middle" font-family="Bahnschrift, 'Arial Narrow', sans-serif"
              font-weight="800" font-stretch="condensed" font-size="14.2"
              letter-spacing="1.3" fill="#f1f5f9" filter="url(#textShadow)">SUPER LEAGUE</text>
      </g>
    </svg>`,
  }),

  // 7. overlaycomponents_9:#158 (128x128) — Crest Housing Gold Disk -> Obsidian Cobalt Radial Medallion + Volt Rim
  overlaycomponents_9__158: () => ({
    mode: "exact-alpha",
    supersample: 2,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
      <defs>
        ${SVG_DEFS_COMMON}
        <radialGradient id="medCore" cx="42%" cy="35%" r="65%">
          <stop offset="0%" stop-color="#1d4ed8"/>
          <stop offset="48%" stop-color="#0c2052"/>
          <stop offset="82%" stop-color="#050d20"/>
          <stop offset="100%" stop-color="#02050d"/>
        </radialGradient>
        <linearGradient id="medRing" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#dbeafe"/>
          <stop offset="35%" stop-color="#38bdf8"/>
          <stop offset="70%" stop-color="#0f2964"/>
          <stop offset="100%" stop-color="#7dd3fc"/>
        </linearGradient>
      </defs>
      <circle cx="64" cy="64" r="63" fill="#061228"/>
      <circle cx="64" cy="64" r="59" fill="none" stroke="url(#medRing)" stroke-width="5"/>
      <circle cx="64" cy="64" r="52.5" fill="none" stroke="#e8ff00" stroke-width="2.2" opacity="0.92"/>
      <circle cx="64" cy="64" r="50" fill="url(#medCore)"/>
      <clipPath id="mClip"><circle cx="64" cy="64" r="50"/></clipPath>
      <g clip-path="url(#mClip)">
        <ellipse cx="52" cy="30" rx="48" ry="30" fill="#e0f2fe" opacity="0.22"/>
        <path d="M10,75 Q64,95 118,65 L118,120 L10,120 Z" fill="#02050d" opacity="0.52"/>
      </g>
    </svg>`,
  }),

  // 8. overlaycomponents_9:#156 (128x128) — Crest Housing Glass Ring
  overlaycomponents_9__156: () => ({
    mode: "exact-alpha",
    supersample: 2,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
      <defs>
        <linearGradient id="gRing" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#e0f2fe"/>
          <stop offset="32%" stop-color="#38bdf8"/>
          <stop offset="68%" stop-color="#0c2052"/>
          <stop offset="100%" stop-color="#e8ff00"/>
        </linearGradient>
      </defs>
      <circle cx="64" cy="64" r="62" fill="#050d20"/>
      <circle cx="64" cy="64" r="55" fill="none" stroke="url(#gRing)" stroke-width="5"/>
      <circle cx="64" cy="64" r="48" fill="#030816"/>
      <ellipse cx="64" cy="32" rx="44" ry="22" fill="#bae6fd" opacity="0.25"/>
    </svg>`,
  }),

  // 9. overlaycomponents_9:#162 (128x128) — Crest Housing Dark Core
  overlaycomponents_9__162: () => ({
    mode: "exact-alpha",
    supersample: 2,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
      <defs>
        <radialGradient id="dc" cx="50%" cy="42%" r="58%">
          <stop offset="0%" stop-color="#071530"/>
          <stop offset="72%" stop-color="#030814"/>
          <stop offset="100%" stop-color="#02050d"/>
        </radialGradient>
      </defs>
      <circle cx="64" cy="64" r="63" fill="url(#dc)"/>
      <circle cx="64" cy="64" r="59" fill="none" stroke="#1d4ed8" stroke-width="2" opacity="0.7"/>
    </svg>`,
  }),

  // 10. overlay_8002:#50 & overlay_9003:#32 (128x32) — Next-Level 3D Liquid-Glass Faceted Center Bar
  overlay_8002__50: () => ({
    mode: "exact-alpha",
    supersample: 3,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="32" viewBox="0 0 128 32">
      <defs>
        ${SVG_DEFS_COMMON}
        <linearGradient id="lg8002Obs" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#1c2a44"/>
          <stop offset="43%" stop-color="#0a1324"/>
          <stop offset="48%" stop-color="#040812"/>
          <stop offset="86%" stop-color="#060f22"/>
          <stop offset="100%" stop-color="#0e244c"/>
        </linearGradient>
        <linearGradient id="lg8002Sapphire" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#4e9eff"/>
          <stop offset="18%" stop-color="#2872e8"/>
          <stop offset="44%" stop-color="#1448b8"/>
          <stop offset="48%" stop-color="#071e58"/>
          <stop offset="82%" stop-color="#051644"/>
          <stop offset="100%" stop-color="#1e64dc"/>
        </linearGradient>
        <linearGradient id="lg8002ChromeTop" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#90c2ff" stop-opacity="0.78"/>
          <stop offset="28%" stop-color="#dceeff" stop-opacity="0.96"/>
          <stop offset="50%" stop-color="#ffffff" stop-opacity="1"/>
          <stop offset="72%" stop-color="#dceeff" stop-opacity="0.96"/>
          <stop offset="100%" stop-color="#90c2ff" stop-opacity="0.78"/>
        </linearGradient>
        <linearGradient id="lg8002BevelLine" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#e8f5ff" stop-opacity="0.95"/>
          <stop offset="46%" stop-color="#6cb8ff" stop-opacity="0.82"/>
          <stop offset="100%" stop-color="#3484f5" stop-opacity="0.72"/>
        </linearGradient>
      </defs>
      <!-- Sculpted Obsidian Liquid-Glass Core -->
      <rect x="0" y="0" width="128" height="32" fill="url(#lg8002Obs)"/>
      <!-- Symmetrical Multi-Faceted Electric-Sapphire Crystal Wings -->
      <polygon points="0,0 41,0 53,32 0,32" fill="url(#lg8002Sapphire)"/>
      <polygon points="0,0 24,0 16,32 0,32" fill="#3a8cff" opacity="0.22"/>
      <polygon points="87,0 128,0 128,32 75,32" fill="url(#lg8002Sapphire)"/>
      <polygon points="104,0 128,0 128,32 112,32" fill="#3a8cff" opacity="0.22"/>
      <!-- Razor Diagonal Chrome-Sapphire Inner Bevels Separating Obsidian & Sapphire -->
      <line x1="41" y1="0" x2="53" y2="32" stroke="url(#lg8002BevelLine)" stroke-width="1.6"/>
      <line x1="87" y1="0" x2="75" y2="32" stroke="url(#lg8002BevelLine)" stroke-width="1.6"/>
      <!-- Curved Liquid-Glass Upper Dome Reflection Arc -->
      <path d="M0,0 L128,0 L128,13.2 Q64,16.8 0,13.2 Z" fill="#e6f4ff" opacity="0.22"/>
      <!-- Razor Chrome-Ice Top Hairline & Sapphire Bounce Bottom Bezel -->
      <rect x="0" y="0.3" width="128" height="1.5" fill="url(#lg8002ChromeTop)"/>
      <rect x="4" y="29.8" width="120" height="1.8" fill="#70b4ff" opacity="0.85"/>
    </svg>`,
  }),
  overlay_9003__32: () => HERO_SVG_BUILDERS.overlay_8002__50(),

  // 11. overlay_9002:#79 & overlay_8002:#71 (64x64, active 56x36) — Frosted Crystal Glass Right Badge Wing
  // Alpha silhouette runs diagonally from (0,0)-(42,0) down to (14,35)-(56,35); specular bevels follow exact slant!
  overlay_9002__79: () => ({
    mode: "cap-clamp",
    activeW: 56,
    activeH: 36,
    supersample: 3,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
      <defs>
        ${SVG_DEFS_COMMON}
        <linearGradient id="crystalGlassTop" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#c4dcfa"/>
          <stop offset="22%" stop-color="#6c94c8"/>
          <stop offset="45%" stop-color="#305082"/>
          <stop offset="49%" stop-color="#112242"/>
          <stop offset="80%" stop-color="#09152e"/>
          <stop offset="100%" stop-color="#1e4c94"/>
        </linearGradient>
        <linearGradient id="crystalSlantGlow" x1="0" y1="0.35" x2="1" y2="0">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="0.98"/>
          <stop offset="24%" stop-color="#d4eaff" stop-opacity="0.68"/>
          <stop offset="65%" stop-color="#6eb2ff" stop-opacity="0.16"/>
          <stop offset="100%" stop-color="#38bdf8" stop-opacity="0"/>
        </linearGradient>
        <linearGradient id="crystalPrism" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#eef6ff" stop-opacity="0.34"/>
          <stop offset="48%" stop-color="#7ec4ff" stop-opacity="0.14"/>
          <stop offset="100%" stop-color="#0b1a38" stop-opacity="0.22"/>
        </linearGradient>
        <linearGradient id="crystalBottomBounce" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#dceeff" stop-opacity="0.92"/>
          <stop offset="45%" stop-color="#5caaff" stop-opacity="0.88"/>
          <stop offset="100%" stop-color="#2c76e8" stop-opacity="0.72"/>
        </linearGradient>
      </defs>
      <!-- Frosted Crystal Sapphire-Ice Glass Body -->
      <rect x="0" y="0" width="58" height="38" fill="url(#crystalGlassTop)"/>
      <!-- Multi-Faceted Diagonal Optical Crystal Refraction Planes -->
      <polygon points="0,0 39,0 29,17 7,17" fill="#eef6ff" opacity="0.24"/>
      <polygon points="15,0 43,0 57,35 33,35" fill="url(#crystalPrism)"/>
      <polygon points="24,0 44,0 50,17 31,17" fill="#b8dcff" opacity="0.18"/>
      <!-- Subtle Super League Micro-Shimmer Refraction Hairlines -->
      <line x1="18" y1="1" x2="32" y2="34" stroke="#8cd4ff" stroke-width="0.9" opacity="0.46"/>
      <line x1="20.2" y1="1" x2="34.2" y2="34" stroke="#e8ff00" stroke-width="0.65" opacity="0.28"/>
      <!-- Slanted Chrome-White Specular Light Pillar Following Exact Left Contour (0,0 -> 14,35) -->
      <polygon points="0,0 13,0 27,35 14,35" fill="url(#crystalSlantGlow)"/>
      <polygon points="0,0 2.6,0 16.6,35 14,35" fill="#ffffff" opacity="0.96"/>
      <!-- Slanted Outer Right Chrome-Sapphire Rim (42,0 -> 56,35) -->
      <polygon points="39.5,0 42.5,0 56.5,35 53.5,35" fill="#90c8ff" opacity="0.62"/>
      <!-- Razor Chrome-Ice Top Hairline & Sapphire Bounce Bottom Bezel -->
      <rect x="0" y="0" width="56" height="1.8" fill="#eef6ff" opacity="0.98"/>
      <rect x="0" y="1.8" width="56" height="1.0" fill="#8cc4ff" opacity="0.42"/>
      <rect x="0" y="32.8" width="56" height="2.0" fill="url(#crystalBottomBounce)"/>
      <!-- Deep Dark-Sapphire Clamp Lip at y=35 so rows 36..63 stay clean dark sapphire -->
      <rect x="0" y="34.8" width="58" height="3.2" fill="#08142b"/>
    </svg>`,
  }),
  overlay_8002__71: () => HERO_SVG_BUILDERS.overlay_9002__79(),

  // 12. overlay_9075:#17 (256x64, active 192x34) — Goal Update Broadcast Banner Plate
  overlay_9075__17: () => ({
    mode: "cap-clamp",
    activeW: 256,
    activeH: 34,
    supersample: 2,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="64" viewBox="0 0 256 64">
      <defs>${SVG_DEFS_COMMON}</defs>
      <!-- Deep dark obsidian center keeps GOAL white text 100% crisp -->
      <rect x="0" y="0" width="256" height="35" fill="url(#obsBody)"/>
      <!-- Midnight Cobalt diagonal broadcast wing facets -->
      <polygon points="0,0 82,0 95,34 0,34" fill="url(#cobaltFacetL)"/>
      <polygon points="174,0 256,0 256,34 161,34" fill="url(#cobaltFacetR)"/>
      <!-- Glossy top glass sheen -->
      <path d="M0,0 L256,0 L256,13 Q128,18 0,13 Z" fill="url(#glassArc)"/>
      <!-- Razor Electric Volt chevron divider rails matching original slanted lines -->
      <line x1="77" y1="0" x2="89" y2="32" stroke="#e8ff00" stroke-width="2.5"/>
      <line x1="179" y1="0" x2="167" y2="32" stroke="#e8ff00" stroke-width="2.5"/>
      <!-- Crisp top/bottom specular trim + dark obsidian base lip so clamp rows stay deep obsidian -->
      <rect x="75" y="0" width="106" height="1.5" fill="#7dd3fc" opacity="0.9"/>
      <rect x="88" y="29.8" width="80" height="2" fill="url(#voltBar)"/>
      <rect x="0" y="32" width="256" height="3" fill="#040b18"/>
    </svg>`,
  }),

  // 13. overlaycomponents_9:#395 (128x64) — Solid Highlight Card Plate (Dark Center + Cobalt Facets + Volt Rails)
  overlaycomponents_9__395: () => ({
    mode: "exact-alpha",
    supersample: 2,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="64" viewBox="0 0 128 64">
      <defs>${SVG_DEFS_COMMON}</defs>
      <rect x="0" y="0" width="128" height="64" fill="url(#obsBody)"/>
      <polygon points="0,0 38,0 22,64 0,64" fill="url(#cobaltFacetL)" opacity="0.9"/>
      <polygon points="106,0 128,0 128,64 90,64" fill="url(#cobaltFacetR)" opacity="0.9"/>
      <path d="M0,0 L128,0 L128,24 Q64,32 0,24 Z" fill="url(#glassArc)"/>
      <!-- Razor Electric Volt top & bottom accent borders -->
      <rect x="0" y="0" width="128" height="2.4" fill="url(#voltBar)"/>
      <rect x="0" y="61.6" width="128" height="2.4" fill="url(#voltBar)"/>
    </svg>`,
  }),

  // 14. overlay_9003:#39 (32x32, vis 2,2,22x22) — Penalty Miss Glossy Crimson Orb
  overlay_9003__39: () => ({
    mode: "exact-alpha",
    supersample: 4,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
      <defs>
        <radialGradient id="redOrb" cx="38%" cy="32%" r="65%">
          <stop offset="0%" stop-color="#ff8a8a"/>
          <stop offset="35%" stop-color="#ef4444"/>
          <stop offset="78%" stop-color="#991b1b"/>
          <stop offset="100%" stop-color="#2b060a"/>
        </radialGradient>
      </defs>
      <circle cx="13" cy="13" r="11" fill="url(#redOrb)"/>
      <ellipse cx="11.5" cy="8.5" rx="6" ry="3.5" fill="#ffffff" opacity="0.45"/>
      <circle cx="13" cy="13" r="10.2" fill="none" stroke="#fca5a5" stroke-width="0.9" opacity="0.6"/>
    </svg>`,
  }),

  // 15. overlay_9003:#42 (32x32, vis 2,2,22x22) — Penalty Goal Glossy Volt-Emerald Orb
  overlay_9003__42: () => ({
    mode: "exact-alpha",
    supersample: 4,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
      <defs>
        <radialGradient id="voltOrb" cx="38%" cy="32%" r="65%">
          <stop offset="0%" stop-color="#f7ff8c"/>
          <stop offset="35%" stop-color="#c8f514"/>
          <stop offset="75%" stop-color="#16a34a"/>
          <stop offset="100%" stop-color="#052e16"/>
        </radialGradient>
      </defs>
      <circle cx="13" cy="13" r="11" fill="url(#voltOrb)"/>
      <ellipse cx="11.5" cy="8.5" rx="6" ry="3.5" fill="#ffffff" opacity="0.5"/>
      <circle cx="13" cy="13" r="10.2" fill="none" stroke="#e8ff00" stroke-width="1" opacity="0.8"/>
    </svg>`,
  }),
};

// ---------------------------------------------------------------------------
// Engine B: Exact-Alpha Luminance-Preserving Obsidian Glass Material Shaders
// ---------------------------------------------------------------------------
function shadePixels(orig, shaderFn, opts = {}) {
  const { w, h, rgba } = orig;
  const out = new Uint8Array(w * h * 4);
  const opaqueOnly = Boolean(opts.opaqueOnly);
  const activeRect = opts.respectActiveRect ? detectActiveRect(orig) : { activeW: w, activeH: h };
  const effW = Math.max(1, activeRect.activeW);
  const effH = Math.max(1, activeRect.activeH);

  for (let y = 0; y < h; y++) {
    const ny = Math.min(1, y / Math.max(1, effH - 1));
    for (let x = 0; x < w; x++) {
      const nx = Math.min(1, x / Math.max(1, effW - 1));
      const idx = (y * w + x) * 4;
      const r = rgba[idx], g = rgba[idx + 1], b = rgba[idx + 2], a = rgba[idx + 3];
      if (!opaqueOnly && a === 0) {
        const bg = opts.transparentFill || PAL.obsDeep;
        out[idx] = bg[0]; out[idx + 1] = bg[1]; out[idx + 2] = bg[2]; out[idx + 3] = 0;
        continue;
      }
      const res = shaderFn(x, y, nx, ny, r, g, b, a, w, h, effW, effH);
      out[idx] = clamp255(res[0]);
      out[idx + 1] = clamp255(res[1]);
      out[idx + 2] = clamp255(res[2]);
      out[idx + 3] = opaqueOnly ? 255 : clamp255(res.length > 3 ? res[3] : a);
    }
  }
  return { w, h, rgba: out };
}

/**
 * Standard SUPER LEAGUE Obsidian Glass vertical curve (matches reference scoreboard):
 * crisp top specular rim -> glossy upper glass reflection -> deep obsidian-cobalt body -> bottom hairline.
 */
function obsidianGlassTone(nx, ny, lum, cfg = {}) {
  const cobaltBoost = cfg.cobaltBoost ?? 0.32;
  const diag = clamp01(nx * 0.75 + ny * 0.25);
  // Base obsidian-to-cobalt gradient
  let col = mixRgb(PAL.obsDeep, PAL.obsSlate, 0.35 + lum * 0.65);
  // Midnight cobalt diagonal broadcast sweep
  const sweep = smoothstep(0.15, 0.85, diag) * cobaltBoost * (0.45 + 0.55 * lum);
  col = mixRgb(col, PAL.cobaltBright, sweep);
  // Curved glossy glass upper sheen (top 42% of plate, just like reference PNG!)
  if (ny < 0.44) {
    const sheen = (1 - ny / 0.44) * (cfg.sheenStrength ?? 0.28);
    col = mixRgb(col, PAL.iceSpec, sheen);
  }
  // Crisp specular glint on bright pixels from original bevel
  if (lum > 0.72 && cfg.preserveSpecular !== false) {
    const sp = smoothstep(0.72, 0.98, lum) * (cfg.specularStrength ?? 0.62);
    col = mixRgb(col, PAL.cobaltGlow, sp * 0.65);
    col = mixRgb(col, PAL.iceWhite, sp * 0.35);
  }
  return col;
}

/**
 * Gold-to-Midnight-Cobalt + Electric Volt metallic shader (for direct-color gold ribbons/bars).
 */
function goldToCobaltVoltTone(nx, ny, lum, cfg = {}) {
  const grad = [
    [0.0, PAL.obsDeep],
    [0.24, PAL.cobaltDark],
    [0.52, PAL.cobaltMid],
    [0.76, PAL.cobaltBright],
    [0.91, PAL.cobaltGlow],
    [1.0, PAL.iceWhite],
  ];
  let col = sampleGradient(grad, clamp01(lum * (cfg.lumScale ?? 1.05)));
  // Upper glossy arc sheen
  if (ny < 0.42) {
    col = mixRgb(col, PAL.iceSpec, (1 - ny / 0.42) * 0.22);
  }
  // Optional razor Electric Volt accent on highest highlight ridge or edge
  if (cfg.voltCrest && lum > cfg.voltCrest) {
    const vt = smoothstep(cfg.voltCrest, 0.98, lum) * (cfg.voltStrength ?? 0.85);
    col = mixRgb(col, PAL.volt, vt);
  }
  if (cfg.voltTopPx && ny <= cfg.voltTopPx) {
    col = mixRgb(col, PAL.volt, 0.95);
  }
  if (cfg.voltBottomPx && ny >= 1 - cfg.voltBottomPx) {
    col = mixRgb(col, PAL.volt, 0.95);
  }
  return col;
}

/**
 * Frosted light ice-silver glass (ONLY for EPL 6002:#21/#23/#26 & BL 7002:#2/#3 dark text plates!).
 */
function frostedLightIcePlate(nx, ny, lum, cfg = {}) {
  let col;
  if (ny < 0.42) {
    col = mixRgb(PAL.lightSilverHi, PAL.lightSilverMid, ny / 0.42);
  } else {
    col = mixRgb(PAL.lightSilverMid, PAL.lightSilverLo, (ny - 0.42) / 0.58);
  }
  // Preserve subtle original shading/bevel contrast without ever darkening below high-contrast ice
  const shade = 0.84 + 0.16 * clamp01(lum);
  col = [col[0] * shade, col[1] * shade, col[2] * shade];
  // Crisp cobalt top edge & optional bottom volt/cobalt accent
  if (ny < 0.055) col = mixRgb(col, PAL.cobaltBright, 0.65);
  if (cfg.voltBottom && ny > 0.92) col = mixRgb(col, PAL.volt, 0.85);
  else if (ny > 0.93) col = mixRgb(col, PAL.cobaltMid, 0.55);
  return col;
}

// ---------------------------------------------------------------------------
// Liquid-Glass 3D Rounded Capsule Helpers (matches user's reference scoreboard)
// ---------------------------------------------------------------------------
const LG_CHROME_HI = [232, 244, 255];
const LG_CHROME_MID = [148, 188, 242];
const LG_CHROME_LO = [66, 98, 148];
const LG_OBS_TOP = [36, 44, 58];
const LG_OBS_MID = [12, 16, 24];
const LG_OBS_BOT = [5, 7, 12];
const LG_SAPPHIRE_HI = [38, 102, 212];
const LG_SAPPHIRE_MID = [15, 52, 134];
const LG_SAPPHIRE_LO = [4, 15, 42];
const LG_SLATE_TOP = [96, 114, 142];
const LG_SLATE_MID = [52, 66, 90];
const LG_SLATE_BOT = [26, 35, 52];

function liquidGlassFill(ny, variant = "obsidian") {
  let c;
  if (variant === "sapphire") {
    c = ny < 0.46
      ? mixRgb(LG_SAPPHIRE_HI, LG_SAPPHIRE_MID, ny / 0.46)
      : mixRgb([8, 30, 84], LG_SAPPHIRE_LO, (ny - 0.46) / 0.54);
    // Crisp curved upper liquid-glass gloss dome
    if (ny < 0.45) {
      const dome = Math.pow(1 - ny / 0.45, 1.35) * 0.28 + 0.06;
      c = mixRgb(c, LG_CHROME_HI, dome);
    } else if (ny > 0.84) {
      // Subtle sapphire bottom bounce light
      c = mixRgb(c, [46, 108, 212], ((ny - 0.84) / 0.16) * 0.24);
    }
  } else if (variant === "slate") {
    // Raised frosted metallic-slate inset score box
    c = ny < 0.46
      ? mixRgb(LG_SLATE_TOP, LG_SLATE_MID, ny / 0.46)
      : mixRgb([36, 48, 68], LG_SLATE_BOT, (ny - 0.46) / 0.54);
    if (ny < 0.44) {
      c = mixRgb(c, LG_CHROME_HI, Math.pow(1 - ny / 0.44, 1.4) * 0.24 + 0.05);
    }
  } else if (variant === "tint-sapphire") {
    // Bright cool sapphire-ice tint base so FIFA ColorTransform multiplication stays vibrant blue
    c = ny < 0.46
      ? mixRgb([210, 232, 255], [122, 174, 248], ny / 0.46)
      : mixRgb([76, 132, 224], [38, 82, 178], (ny - 0.46) / 0.54);
  } else {
    // Glossy dark obsidian charcoal liquid-glass (Clock capsule)
    c = ny < 0.46
      ? mixRgb(LG_OBS_TOP, LG_OBS_MID, ny / 0.46)
      : mixRgb([8, 11, 17], LG_OBS_BOT, (ny - 0.46) / 0.54);
    if (ny < 0.45) {
      const dome = Math.pow(1 - ny / 0.45, 1.25) * 0.30 + 0.05;
      c = mixRgb(c, LG_CHROME_HI, dome);
    } else if (ny > 0.86) {
      c = mixRgb(c, [58, 78, 110], ((ny - 0.86) / 0.14) * 0.22);
    }
  }
  return c;
}

/**
 * Generates a smooth 3D beveled rounded capsule end-cap using an anti-aliased SDF.
 * - side='right': x=0 is inner straight seam, x=capW-1 is outer rounded pill curve (used by #7, #16, #23, #47, #52, #56)
 * - side='left':  x=w-1 is inner straight seam, x=w-capW is outer rounded pill curve (used by #51)
 */
function renderRoundedCapsuleCap(orig, {
  variant = "obsidian",
  side = "right",
  capW = 16,
  yTop = 0,
  yBot = null,
  radius = 8.5,
  baseAlpha = 242,
  rimStrength = 1.0,
} = {}) {
  const { w, h } = orig;
  const bottomY = yBot === null ? h - 1 : yBot;
  const spanH = Math.max(4, bottomY - yTop);
  const r = Math.min(radius, spanH * 0.46, capW - 2);
  const out = new Uint8Array(w * h * 4);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      if (y < yTop || y > bottomY) {
        out[idx] = 4; out[idx + 1] = 8; out[idx + 2] = 18; out[idx + 3] = 0;
        continue;
      }
      // Local coordinate lx in [0..capW-1] where lx=0 is inner seam and lx=capW-1 is outer pill edge
      const lx = side === "right" ? x : (w - 1 - x);
      const ly = y - yTop;
      const ny = ly / spanH;

      // Signed distance to rounded right-side capsule (open/flat on lx <= 0)
      const cx = capW - 1 - r;
      const cyTop = r;
      const cyBot = spanH - r;
      let sdf;
      if (lx <= cx) {
        sdf = Math.max(-ly, ly - spanH);
      } else if (ly < cyTop) {
        sdf = Math.hypot(lx - cx, ly - cyTop) - r;
      } else if (ly > cyBot) {
        sdf = Math.hypot(lx - cx, ly - cyBot) - r;
      } else {
        sdf = lx - (capW - 1);
      }

      const cov = clamp01(0.65 - sdf / 1.15);
      if (cov <= 0.004) {
        out[idx] = 4; out[idx + 1] = 8; out[idx + 2] = 18; out[idx + 3] = 0;
        continue;
      }

      let col = liquidGlassFill(ny, variant);

      // Subtle inner drop-shadow darkening right at the outer 0.8px contour
      const distIn = -sdf;
      if (distIn < 0.9) {
        col = mixRgb(col, [4, 7, 14], (1 - distIn / 0.9) * 0.55);
      }
      // Crisp 3D metallic-ice bevel rim (brightest along top & upper-outer curve!)
      if (distIn >= 0.4 && distIn <= 2.3) {
        const rimProfile = Math.sin(clamp01((distIn - 0.4) / 1.9) * Math.PI);
        const topBoost = ny < 0.35 ? 1.0 : ny > 0.72 ? 0.65 : 0.45;
        const rimColor = ny < 0.38 ? LG_CHROME_HI : mixRgb(LG_CHROME_MID, LG_CHROME_LO, (ny - 0.38) / 0.62);
        col = mixRgb(col, rimColor, rimProfile * topBoost * 0.86 * rimStrength);
      }

      out[idx] = clamp255(col[0]);
      out[idx + 1] = clamp255(col[1]);
      out[idx + 2] = clamp255(col[2]);
      out[idx + 3] = clamp255(cov * baseAlpha);
    }
  }
  sanitizeTransparentRgb(out, w, h, [4, 8, 18]);
  return { w, h, rgba: out, customAlpha: true };
}

/**
 * Generates a matching stretched horizontal liquid-glass bar segment (seamless with renderRoundedCapsuleCap).
 */
function renderLiquidGlassBar(orig, {
  variant = "obsidian",
  yTop = 0,
  yBot = null,
  baseAlpha = 242,
  rimStrength = 1.0,
} = {}) {
  const { w, h } = orig;
  const bottomY = yBot === null ? h - 1 : yBot;
  const spanH = Math.max(4, bottomY - yTop);
  const out = new Uint8Array(w * h * 4);

  for (let y = 0; y < h; y++) {
    const inBand = y >= yTop && y <= bottomY;
    const ly = y - yTop;
    const ny = clamp01(ly / spanH);
    const distIn = Math.min(ly, spanH - ly);
    let col = liquidGlassFill(ny, variant);
    if (distIn < 0.9) {
      col = mixRgb(col, [4, 7, 14], (1 - distIn / 0.9) * 0.50);
    }
    if (distIn >= 0.4 && distIn <= 2.3) {
      const rimProfile = Math.sin(clamp01((distIn - 0.4) / 1.9) * Math.PI);
      const topBoost = ny < 0.35 ? 1.0 : 0.68;
      const rimColor = ny < 0.38 ? LG_CHROME_HI : LG_CHROME_MID;
      col = mixRgb(col, rimColor, rimProfile * topBoost * 0.86 * rimStrength);
    }
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      if (!inBand) {
        out[idx] = 4; out[idx + 1] = 8; out[idx + 2] = 18; out[idx + 3] = 0;
      } else {
        out[idx] = clamp255(col[0]);
        out[idx + 1] = clamp255(col[1]);
        out[idx + 2] = clamp255(col[2]);
        out[idx + 3] = clamp255(baseAlpha);
      }
    }
  }
  return { w, h, rgba: out, customAlpha: true };
}

// ---------------------------------------------------------------------------
// Per-Target Recipe Dispatcher (Covers ALL 162 targets in manifest.json!)
// ---------------------------------------------------------------------------
function shadeTargetEngineB(target, orig) {
  const id = target.id;
  const role = target.role;

  // --- 1. SCOREBUGS 9002 (EA Default / Super League) & 8002 (FUT) — NEXT-LEVEL 3D LIQUID-GLASS ---
  // NOTE: Exact .geo UV rules decoded from overlay_9002 & overlay_8002 binary submeshes:
  //   - 4x4 flat tiles (#15, #24, #46, #50, and 8002:#15, #24, #48) MUST be 100% uniform flat RGB
  //     (zero vertical gradient or top/bottom borders, because FIFA stretches rows y=0..3 over 36px!).
  //   - Slant caps (#7, #16, #23, #31, #47, #51, #52, #55, #56) MUST preserve exact original alpha
  //     silhouettes so seams align pixel-perfectly with zero double-caps or overhanging corners!
  //   - GEO #3 draws #2 TWICE per half (sub[0,1] + sub[2,3]), mirrored at u=127 (center) -> u=0 (outer wing),
  //     v=0..23; we compensate stored alpha with a = 1 - sqrt(1 - A_eff) for exact sculpted liquid-glass density!
  if (id === "overlay_9002__2" || id === "overlay_8002__2") {
    const { w, h } = orig;
    const out = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
      const yClamp = Math.min(y, 22);
      const ny = yClamp / 22;
      // Sculpted trapezoid crown capsule flaring gently outward toward bottom seam
      // u=127 is dead center behind "SUPER LEAGUE"; u=0 is far outer wing tip
      const uCapsuleEdge = 54 - ny * 13.5;
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const centerDist = (w - 1 - x) / (w - 1); // 0 at dead center, 1 at outer tip

        // Smooth capsule mask + sleek feathered translucent glass wings (u=20..uCapsuleEdge)
        const inCapsule = smoothstep(uCapsuleEdge - 1.8, uCapsuleEdge + 1.8, x);
        const wingFade = smoothstep(20, uCapsuleEdge + 1.0, x);
        const wingCurve = Math.pow(wingFade, 1.85);

        // Target effective alpha (after FIFA's 2-pass GEO #3 composite)
        let effAlpha = inCapsule * 0.90 + (1 - inCapsule) * wingCurve * 0.34;
        // Subtle vertical rounding at very top edge & clean feather past v=22
        if (y === 0) effAlpha *= 0.96;
        if (y === 23) effAlpha *= 0.42;
        else if (y >= 24) effAlpha = 0;

        // Convert target effective alpha to single-pass stored alpha: 1 - (1 - a)^2 = effAlpha
        const aNorm = effAlpha <= 0.002 ? 0 : (1 - Math.sqrt(Math.max(0, 1 - clamp01(effAlpha))));
        if (aNorm <= 0.004) {
          out[idx] = 4; out[idx + 1] = 10; out[idx + 2] = 24; out[idx + 3] = 0;
          continue;
        }

        // Base sculpted Obsidian-Sapphire Liquid-Glass vertical meniscus
        let col;
        if (ny < 0.46) {
          col = mixRgb([18, 34, 68], [7, 15, 34], ny / 0.46);
          const dome = Math.pow(1 - ny / 0.46, 1.35) * 0.24 + 0.04;
          col = mixRgb(col, [216, 236, 255], dome * (0.35 + 0.65 * inCapsule));
        } else {
          col = mixRgb([4, 9, 22], [8, 22, 54], (ny - 0.46) / 0.54);
        }

        // Luminous royal-sapphire center aura glowing smoothly behind "SUPER LEAGUE" text
        const auraX = Math.exp(-Math.pow(centerDist / 0.34, 2));
        const auraY = Math.exp(-Math.pow((ny - 0.56) / 0.46, 2));
        const aura = auraX * auraY;
        col = mixRgb(col, [28, 96, 236], aura * 0.48);
        col = mixRgb(col, [72, 154, 255], aura * aura * 0.24);

        // Secondary diagonal glass facet glint inside the shoulder of the crown capsule
        const innerFacet = uCapsuleEdge + 11.5;
        const facetBand = Math.exp(-Math.pow((x - innerFacet) / 2.2, 2)) * inCapsule;
        col = mixRgb(col, [118, 184, 255], facetBand * (ny < 0.55 ? 0.24 : 0.10));

        // Crisp slanted chrome-sapphire shoulder bevel right along uCapsuleEdge
        const shoulderDist = Math.abs(x - uCapsuleEdge);
        if (shoulderDist < 2.2 && y <= 22) {
          const bevel = Math.exp(-Math.pow(shoulderDist / 0.95, 2));
          const bevelCol = ny < 0.45 ? [184, 222, 255] : [64, 138, 248];
          col = mixRgb(col, bevelCol, bevel * 0.76);
        }

        // Razor chrome-ice top hairline strictly bounded inside the beveled crown corners (zero wing whisker!)
        const topReach = smoothstep(uCapsuleEdge - 1.2, uCapsuleEdge + 2.2, x);
        if (y === 0) {
          const topCol = mixRgb([120, 180, 252], [242, 250, 255], 0.35 + 0.65 * auraX);
          col = mixRgb(col, topCol, 0.94 * topReach);
        } else if (y === 1) {
          const subCol = mixRgb([72, 138, 238], [190, 226, 255], 0.25 + 0.75 * auraX);
          col = mixRgb(col, subCol, 0.48 * topReach);
        }

        // Bottom docking seam: subtle luminous sapphire edge at y=20..21 + deep obsidian base at y=22
        if (y === 20 || y === 21) {
          col = mixRgb(col, [58, 138, 248], (y === 21 ? 0.22 : 0.14) * inCapsule);
        } else if (y >= 22) {
          col = mixRgb(col, [3, 8, 20], 0.55);
        }

        out[idx] = clamp255(col[0]);
        out[idx + 1] = clamp255(col[1]);
        out[idx + 2] = clamp255(col[2]);
        out[idx + 3] = clamp255(aNorm * 255);
      }
    }
    sanitizeTransparentRgb(out, w, h, [4, 10, 24]);
    return { w, h, rgba: out, customAlpha: true };
  }
  // Small overlay / added-time pill (#7 cap + #8 bar — GEO #9 samples v=0..28!)
  if (id === "overlay_9002__7" || id === "overlay_8002__7" ||
      id === "overlay_9002__8" || id === "overlay_8002__8") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      const ly = clamp01(y / 27);
      let c;
      if (ly < 0.44) {
        c = mixRgb([52, 130, 245], [22, 74, 186], ly / 0.44);
        const dome = Math.pow(1 - ly / 0.44, 1.35) * 0.32 + 0.06;
        c = mixRgb(c, LG_CHROME_HI, dome);
      } else {
        c = mixRgb([7, 28, 86], [4, 16, 52], (ly - 0.44) / 0.56);
        if (ly > 0.76) {
          c = mixRgb(c, [58, 142, 252], Math.pow((ly - 0.76) / 0.24, 1.4) * 0.42);
        }
      }
      if (y === 0) c = mixRgb(c, [242, 250, 255], 0.84);
      else if (y === 1) c = mixRgb(c, [170, 214, 255], 0.42);
      else if (y >= 25 && y <= 27) c = mixRgb(c, [156, 206, 255], y === 26 ? 0.65 : 0.36);
      return [c[0], c[1], c[2], a];
    });
  }
  // Symmetrical 3D Multi-Faceted Liquid-Glass Team Wings + Obsidian V-Chevron (#32 in 9002, #34 in 8002)
  // Placed by GEO #33 on BOTH left (-165..-53) and right (+53..+165) wings with NO runtime ColorTransform!
  // Outer slanted edge runs from u=63.2 (y=0) down to u=54.0 (y=31), matching #23 & #31 pixel-perfectly!
  if (id === "overlay_9002__32" || id === "overlay_8002__34") {
    const { w, h } = orig;
    const out = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
      const ny = y / (h - 1);
      // Outer slanted boundary matching GEO #33 sub[2,3] (#31) so zero blue corner overhangs outside the bar!
      const uOuter = (w - 0.8) - ny * 9.2;
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const nx = x / (w - 1);
        const outerCov = clamp01((uOuter - x) / 1.35);
        if (outerCov <= 0.004) {
          out[idx] = 4; out[idx + 1] = 10; out[idx + 2] = 24; out[idx + 3] = 0;
          continue;
        }
        // Curved optical liquid-glass meniscus horizon arching subtly upward toward outer crest wing
        const horizon = 0.45 - nx * 0.065;

        // 1. Deep Piano-Gloss Obsidian V-Chevron (inner section adjacent to platinum-ice score plate)
        let obsCol;
        if (ny < horizon) {
          obsCol = mixRgb([34, 44, 62], [11, 16, 28], ny / horizon);
          const obsDome = Math.pow(1 - ny / horizon, 1.3) * 0.28 + 0.04;
          obsCol = mixRgb(obsCol, [224, 238, 255], obsDome);
        } else {
          obsCol = mixRgb([5, 8, 15], [3, 6, 13], (ny - horizon) / (1 - horizon));
          if (ny > 0.80) {
            obsCol = mixRgb(obsCol, [30, 52, 92], Math.pow((ny - 0.80) / 0.20, 1.3) * 0.34);
          }
        }
        // Subtle 1.5px inner shadow right next to the score plate edge (x=0..1)
        if (x < 2) {
          obsCol = mixRgb(obsCol, [2, 4, 10], (1 - x / 2) * 0.48);
        }

        // 2. Multi-Faceted Electric-Sapphire Liquid-Glass Crystal Wing
        let sapCol;
        if (ny < horizon) {
          sapCol = mixRgb([56, 136, 248], [20, 74, 192], ny / horizon);
          // Sculpted curved studio overhead specular arc
          const topArc = Math.pow(1 - ny / horizon, 1.32) * 0.36 + 0.06;
          const arcBell = 0.72 + 0.28 * Math.exp(-Math.pow((nx - 0.56) / 0.32, 2));
          sapCol = mixRgb(sapCol, [234, 246, 255], topArc * arcBell);
        } else {
          // Sharp liquid-glass refraction drop into deep royal midnight sapphire
          const loT = clamp01((ny - horizon) / (1 - horizon));
          sapCol = mixRgb([7, 29, 92], [3, 14, 48], Math.pow(loT, 0.85));
          // Crisp internal glass horizon glow just below meniscus
          if (loT < 0.14) {
            sapCol = mixRgb(sapCol, [26, 86, 206], (1 - loT / 0.14) * 0.28);
          }
        }

        // Intersecting Crystal Prism Facet 1 (opposite diagonal cut across mid-wing, echoing reference!)
        const facet1Edge = 31.5 + ny * 9.5;
        const facet1Mask = smoothstep(facet1Edge - 1.4, facet1Edge + 1.4, x);
        sapCol = mixRgb(sapCol, ny < horizon ? [74, 154, 255] : [18, 66, 178], facet1Mask * 0.20);
        // Subtle crisp optical refraction line along Facet 1 cut
        const f1Line = Math.exp(-Math.pow((x - facet1Edge) / 0.95, 2));
        sapCol = mixRgb(sapCol, [148, 208, 255], f1Line * (ny < horizon ? 0.28 : 0.15));

        // Intersecting Crystal Prism Facet 2 (outer diagonal plane framing the club badge)
        const facet2Edge = 50.5 - ny * 8.5;
        const facet2Mask = smoothstep(facet2Edge - 1.4, facet2Edge + 1.4, x);
        sapCol = mixRgb(sapCol, ny < horizon ? [28, 92, 218] : [6, 24, 78], facet2Mask * 0.24);

        // Luminous sapphire studio aura behind club crest & team name
        const crestAura = Math.exp(-Math.pow((nx - 0.66) / 0.28, 2)) * Math.exp(-Math.pow((ny - 0.48) / 0.42, 2));
        sapCol = mixRgb(sapCol, [68, 148, 255], crestAura * 0.22);

        // Bottom electric-sapphire internal caustics bounce glow (reference signature!)
        if (ny > 0.76) {
          const bT = Math.pow((ny - 0.76) / 0.24, 1.45);
          sapCol = mixRgb(sapCol, [62, 152, 255], bT * 0.48);
        }

        // 3. Diagonal Obsidian V-Chevron Cut + Razor Metallic Inner Bevel
        const vEdge = 22.0 - ny * 12.2;
        const vBlend = smoothstep(vEdge - 1.1, vEdge + 1.1, x);
        let col = mixRgb(obsCol, sapCol, vBlend);

        // Crisp dark optical recess immediately on the obsidian side of the V-cut
        const recessDist = vEdge - 1.6 - x;
        if (Math.abs(recessDist) < 1.5) {
          col = mixRgb(col, [2, 5, 14], Math.exp(-Math.pow(recessDist / 0.85, 2)) * 0.55);
        }
        // Razor chrome-sapphire crystal bevel separating obsidian chevron from sapphire crystal wing
        const bevelDist = Math.abs(x - vEdge);
        if (bevelDist < 2.2) {
          const bevelPeak = Math.exp(-Math.pow(bevelDist / 0.82, 2));
          const bevelColor = ny < horizon
            ? mixRgb([214, 238, 255], [116, 188, 255], ny / horizon)
            : mixRgb([72, 152, 255], [142, 206, 255], clamp01((ny - 0.65) / 0.35));
          col = mixRgb(col, bevelColor, bevelPeak * 0.76);
        }

        // Subtle outer slant inner contour right before #31 bezel
        const distOuter = uOuter - x;
        if (distOuter < 2.0) {
          const edgeBlend = clamp01(1 - distOuter / 2.0);
          col = mixRgb(col, ny < 0.45 ? [146, 202, 255] : [36, 102, 224], edgeBlend * 0.38);
        }

        // Sleek polished chrome-ice top rim & crisp sapphire-chrome lower bounce rim
        if (y === 0) {
          const topHighlight = 0.72 + 0.20 * Math.exp(-Math.pow((nx - 0.52) / 0.35, 2));
          col = mixRgb(col, [240, 249, 255], topHighlight);
        } else if (y === 1) {
          col = mixRgb(col, [172, 214, 255], 0.38);
        } else if (y === h - 2) {
          col = mixRgb(col, [76, 160, 255], 0.24 * vBlend);
        } else if (y === h - 1) {
          col = mixRgb(col, [158, 210, 255], 0.56);
        }

        out[idx] = clamp255(col[0]);
        out[idx + 1] = clamp255(col[1]);
        out[idx + 2] = clamp255(col[2]);
        out[idx + 3] = clamp255(outerCov * 246);
      }
    }
    sanitizeTransparentRgb(out, w, h, [4, 10, 24]);
    return { w, h, rgba: out, customAlpha: true };
  }
  // Runtime-Tinted Clock & Base Bar (#15 is 4x4 FLAT tile! #16 preserves exact slant cap!)
  // FIFA multiplies #15/#16 by dark charcoal for Clock (02:54), so uniform cool-ice neutral stays crisp & seamless!
  if (id === "overlay_9002__15" || id === "overlay_8002__15" ||
      id === "overlay_9002__16" || id === "overlay_8002__16") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => [232, 240, 252, a]);
  }
  // Main Wide Scoreboard Backing Bar (#24 is 4x4 FLAT tile! #23 preserves exact slant cap!)
  // Deep obsidian-slate merges seamlessly into the inner dark V-chevron behind the score box!
  if (id === "overlay_9002__24" || id === "overlay_8002__24") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => [7, 11, 20, a]);
  }
  if (id === "overlay_9002__23" || id === "overlay_8002__23") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      const ly = clamp01(y / 35);
      let c = ly < 0.42
        ? mixRgb([52, 128, 242], [18, 68, 182], ly / 0.42)
        : mixRgb([7, 26, 82], [4, 15, 48], (ly - 0.42) / 0.58);
      if (ly < 0.42) c = mixRgb(c, [226, 242, 255], Math.pow(1 - ly / 0.42, 1.35) * 0.28);
      else if (ly > 0.78) c = mixRgb(c, [58, 144, 252], Math.pow((ly - 0.78) / 0.22, 1.4) * 0.40);
      if (y === 0) c = mixRgb(c, [238, 248, 255], 0.72);
      return [c[0], c[1], c[2], a];
    });
  }
  // Center Score Box Behind Dark '0 - 0' Digits (#46 is 4x4 FLAT tile! #47 preserves exact diagonal slant!)
  // Refined machined platinum-ice frosted glass (#c4d6ec) with razor chrome top bevel & dark sapphire bottom groove on #47!
  if (id === "overlay_9002__46") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => [196, 214, 236, a]);
  }
  if (id === "overlay_9002__47") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      let c = [196, 214, 236];
      // Slanted outer contour runs from x=15 (y=0) to x=2 (y=31)
      const slantX = 15.2 - (y / 31) * 13.0;
      const distSlant = slantX - x;
      // Subtle machined platinum bevel catchlight along diagonal outer edge
      if (distSlant >= 0.3 && distSlant <= 2.6 && x >= 1) {
        const edgeSpec = Math.exp(-Math.pow((distSlant - 1.2) / 0.75, 2));
        c = mixRgb(c, [244, 250, 255], edgeSpec * 0.52);
      } else if (distSlant < 0.5) {
        c = mixRgb(c, [118, 150, 192], 0.42);
      }
      // Razor chrome-ice top bevel
      if (y === 0) c = mixRgb(c, [248, 252, 255], 0.86);
      else if (y === 1) c = mixRgb(c, [232, 244, 255], 0.44);
      // Dark sapphire inner bottom groove anchoring the machined plate corner
      else if (y === 29) c = mixRgb(c, [126, 158, 200], 0.32);
      else if (y === 30) c = mixRgb(c, [58, 98, 158], 0.62);
      else if (y === 31) c = mixRgb(c, [20, 50, 108], 0.84);
      return [c[0], c[1], c[2], a];
    });
  }
  // Left-Half Translucent Glass Sheen Over Score Box (#50 is 4x4 FLAT tile! #51/#52 preserve exact slant!)
  // Keep ultra-subtle cool platinum-ice glass reflection (14% of original alpha <= 25%) so NOTHING cuts across '-'!
  if (id === "overlay_9002__50" || id === "overlay_9002__51" || id === "overlay_9002__52") {
    return {
      ...shadePixels(orig, (x, y, nx, ny, r, g, b, a) => [234, 245, 255, Math.round(a * 0.14)]),
      customAlpha: true,
    };
  }
  // Bottom 3px Metallic Glass Bezel Under Clock & Scoreboard (#19/#20 — GEO #21 & GEO #33 sub[4] at y=36..40)
  // Machined chrome-sapphire glass rim -> electric royal sapphire core -> deep obsidian shadow lip!
  if (id === "overlay_9002__19" || id === "overlay_8002__19" ||
      id === "overlay_9002__20" || id === "overlay_8002__20") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      const isCap = id.endsWith("__19");
      let c;
      if (y === 0) {
        c = isCap && x === 0 ? [124, 178, 246] : [188, 224, 255];
      } else if (y === 1) {
        c = [34, 100, 224];
      } else {
        c = [5, 13, 32];
      }
      return [c[0], c[1], c[2], a];
    });
  }
  // 1px top hairline -> crisp polished chrome-ice rim across center score plate
  if (id === "overlay_9002__34" || id === "overlay_8002__36") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => [230, 244, 255, a]);
  }
  // Outer Slanted Diagonal Glass End-Caps (#31 in 9002, #33 in 8002 — GEO #33 sub[2,3,5,6] at far left & far right!)
  // NOTE: GEO #33 tiles #31 TWICE vertically (sub[2] y=0..19 + sub[3] y=19..39, both v=0..18!),
  // so keep luminance vertically continuous across y=0..18 for ONE seamless chrome-sapphire diagonal blade!
  if (id === "overlay_9002__31" || id === "overlay_8002__33") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      const l = luma(r, g, b);
      const ly = clamp01(y / 18);
      // Diagonal bevel spine runs continuously from x=7.4 at y=0 down to x=0.8 at y=18
      const spineX = 7.4 - ly * 6.6;
      const spinePeak = Math.exp(-Math.pow((x - spineX) / 1.35, 2));
      let c = mixRgb([18, 58, 152], [96, 170, 250], 0.34 + l * 0.42);
      // Uniformly seamless brushed specular highlight ridge along the diagonal bevel spine
      c = mixRgb(c, [196, 228, 255], spinePeak * 0.68);
      return [c[0], c[1], c[2], a];
    });
  }
  // Layered Specular Liquid-Glass Reflections (top curved sheen #28, diagonal shards #27/#30, sweep #42/#44, corner #60, lens #86/#79)
  if (id === "overlay_9002__28") {
    // Full-width upper liquid-glass dome sheen (GEO #29 sub[0,1], v=0..17.6)
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      const ly = clamp01(y / 16);
      let c;
      if (y <= 1) c = [246, 251, 255];
      else if (ly < 0.44) c = mixRgb([230, 244, 255], [182, 220, 255], ly / 0.44);
      else c = mixRgb([146, 200, 255], [88, 156, 248], (ly - 0.44) / 0.56);
      return [c[0], c[1], c[2], a];
    });
  }
  if (id === "overlay_9002__27" || id === "overlay_8002__30") {
    // Diagonal prismatic liquid-glass reflection bands across wings & score area
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      const lx = clamp01(x / 13);
      const l = luma(r, g, b);
      const c = lx < 0.35
        ? mixRgb([244, 251, 255], [184, 224, 255], lx / 0.35)
        : mixRgb([152, 208, 255], [76, 150, 248], ((lx - 0.35) / 0.65) * 0.8 + (1 - l) * 0.2);
      return [c[0], c[1], c[2], a];
    });
  }
  if (id === "overlay_9002__42" || id === "overlay_8002__44") {
    // Sweeping horizontal chrome-ice -> electric sapphire broadcast highlight flash
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      let c;
      if (nx < 0.18) c = mixRgb([248, 253, 255], [208, 236, 255], nx / 0.18);
      else if (nx < 0.55) c = mixRgb([208, 236, 255], [104, 184, 255], (nx - 0.18) / 0.37);
      else c = mixRgb([104, 184, 255], [38, 108, 242], (nx - 0.55) / 0.45);
      return [c[0], c[1], c[2], a];
    });
  }
  if (id === "overlay_9002__60") {
    // Symmetrical curved corner specular rim flare
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      const l = luma(r, g, b);
      const c = l > 0.62
        ? mixRgb([164, 214, 255], [246, 252, 255], (l - 0.62) / 0.38)
        : mixRgb([68, 148, 250], [164, 214, 255], l / 0.62);
      return [c[0], c[1], c[2], a];
    });
  }
  if (id === "overlay_9002__86" || id === "overlay_8002__79") {
    // Radial 4-quadrant broadcast anamorphic sapphire-ice lens glare
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      const dist = clamp01(Math.hypot(nx, ny));
      let c;
      if (dist < 0.26) c = mixRgb([250, 253, 255], [192, 230, 255], dist / 0.26);
      else if (dist < 0.62) c = mixRgb([192, 230, 255], [88, 172, 255], (dist - 0.26) / 0.36);
      else c = mixRgb([88, 172, 255], [32, 98, 232], (dist - 0.62) / 0.38);
      return [c[0], c[1], c[2], a];
    });
  }
  // Dropdown Accent Plate Behind Score Box (#55 bar + #56 cap — GEO #57 samples v=0..36!)
  // Preserve EXACT original alpha; keep y=32..35 deep dark sapphire so NO bright tab pokes under '0 - 0'!
  if (id === "overlay_9002__55" || id === "overlay_9003__29" ||
      id === "overlay_9002__56" || id === "overlay_9003__30") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      if (y < 32) {
        const c = y <= 1 ? [146, 190, 245] : [7, 18, 46];
        return [c[0], c[1], c[2], a];
      }
      if (y <= 35) {
        return [7, 20, 52, a];
      }
      const ly = clamp01((y - 36) / 27);
      let c;
      if (ly < 0.44) {
        c = mixRgb([52, 128, 244], [20, 72, 184], ly / 0.44);
        c = mixRgb(c, [230, 244, 255], Math.pow(1 - ly / 0.44, 1.35) * 0.30 + 0.05);
      } else {
        c = mixRgb([7, 28, 86], [4, 15, 48], (ly - 0.44) / 0.56);
        if (ly > 0.76) c = mixRgb(c, [62, 148, 255], Math.pow((ly - 0.76) / 0.24, 1.4) * 0.44);
      }
      if (y === 36) c = mixRgb(c, [224, 242, 255], 0.58);
      if (y === 63) c = mixRgb(c, [164, 212, 255], 0.62);
      return [c[0], c[1], c[2], a];
    });
  }
  // FUT 8002 specific direct-color elements (matching next-level 3D liquid-glass sapphire-cobalt + chrome-ice)
  if (id === "overlay_8002__27") {
    // Mirrored bottom glow (8002 GEO #28: u=0 is center, u=125 is outer edge)
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      const centerGlow = Math.exp(-Math.pow(nx / 0.55, 2));
      let c = mixRgb([28, 92, 224], [116, 188, 255], centerGlow * 0.58);
      if (ny > 0.76) {
        c = mixRgb(c, [218, 238, 255], ((ny - 0.76) / 0.24) * (0.45 + 0.45 * centerGlow));
      }
      return [c[0], c[1], c[2], a];
    });
  }
  if (id === "overlay_8002__48") {
    // 4x4 flat tile on FUT score box -> MUST remain 100% uniform flat RGB!
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => [56, 74, 104, a]);
  }
  if (id === "overlay_8002__49") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      let c = y === 0 ? [224, 242, 255] : y === 1 ? [86, 162, 252] : liquidGlassFill(ny, "sapphire");
      return [c[0], c[1], c[2], a];
    });
  }

  // --- 2. EPL SCOREBUG (overlay_6002) — LIQUID-GLASS OBSIDIAN + SAPPHIRE-COBALT ---
  if (id === "overlay_6002__5") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      const l = luma(r, g, b);
      let c = mixRgb(liquidGlassFill(ny, "sapphire"), liquidGlassFill(ny, "obsidian"), 0.32);
      if (l > 0.55) c = mixRgb(c, LG_CHROME_HI, (l - 0.55) * 0.9);
      if (y <= 1) c = mixRgb(c, LG_CHROME_HI, 0.92);
      if (y >= 30 && y <= 32) c = mixRgb(c, LG_CHROME_MID, 0.78);
      return [c[0], c[1], c[2], a];
    }, { respectActiveRect: true });
  }
  if (id === "overlay_6002__11" || id === "overlay_6002__12" || id === "overlay_6002__13") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      const l = luma(r, g, b);
      let c = liquidGlassFill(ny, "sapphire");
      if (l > 0.58) c = mixRgb(c, LG_CHROME_HI, smoothstep(0.58, 0.96, l) * 0.72);
      if (y <= 1) c = mixRgb(c, LG_CHROME_HI, 0.88);
      if (y >= 30) c = mixRgb(c, LG_CHROME_MID, 0.74);
      return [c[0], c[1], c[2], a];
    });
  }
  if (id === "overlay_6002__16" || id === "overlay_6002__17" || id === "overlay_6002__18") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      let c = liquidGlassFill(ny, "sapphire");
      if (y <= 1) c = mixRgb(c, LG_CHROME_HI, 0.88);
      if (y >= 30) c = mixRgb(c, LG_CHROME_MID, 0.72);
      return [c[0], c[1], c[2], a];
    });
  }
  // EPL light score plates (DARK TEXT -> Frosted Chrome-Ice Glass!)
  if (id === "overlay_6002__21" || id === "overlay_6002__23" || id === "overlay_6002__26") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      const l = luma(r, g, b);
      const c = frostedLightIcePlate(nx, ny, l, { voltBottom: false });
      return [c[0], c[1], c[2], a];
    }, { respectActiveRect: true, transparentFill: PAL.lightSilverMid });
  }
  if (id === "overlay_6002__29" || id === "overlay_6002__30") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      const l = luma(r, g, b);
      if (y < 30) {
        let c = liquidGlassFill(y / 29, "obsidian");
        if (y <= 1) c = mixRgb(c, LG_CHROME_HI, 0.88);
        return [c[0], c[1], c[2], a];
      }
      if (y >= 30 && y <= 31) return [LG_CHROME_MID[0], LG_CHROME_MID[1], LG_CHROME_MID[2], a];
      const ly = (y - 32) / 31;
      const c = mixRgb([228, 240, 255], [192, 214, 242], ly * 0.65 + (1 - l) * 0.2);
      return [c[0], c[1], c[2], a];
    });
  }
  if (id === "overlay_6002__50" || id === "overlay_6002__53") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      const l = luma(r, g, b);
      const c = mixRgb(LG_CHROME_MID, LG_CHROME_HI, smoothstep(0.2, 0.9, l));
      return [c[0], c[1], c[2], a];
    });
  }

  // --- 3. BUNDESLIGA SCOREBUG (overlay_7002) — LIQUID-GLASS OBSIDIAN + SAPPHIRE-COBALT ---
  if (id === "overlay_7002__2" || id === "overlay_7002__3") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      const l = luma(r, g, b);
      const c = frostedLightIcePlate(nx, ny, l, { voltBottom: false });
      return [c[0], c[1], c[2], a];
    }, { respectActiveRect: true, transparentFill: PAL.lightSilverMid });
  }
  if (id === "overlay_7002__4") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      let c = liquidGlassFill(ny, "obsidian");
      if (x <= 1 || y <= 1) c = mixRgb(c, LG_CHROME_HI, 0.82);
      return [c[0], c[1], c[2], a];
    }, { respectActiveRect: true });
  }
  if (id === "overlay_7002__9" || id === "overlay_7002__10") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      let c = liquidGlassFill(ny, "obsidian");
      if (y <= 1) c = mixRgb(c, LG_CHROME_HI, 0.88);
      if (y >= 36 && y <= 38) c = mixRgb(c, LG_CHROME_MID, 0.78);
      return [c[0], c[1], c[2], a];
    }, { respectActiveRect: true });
  }
  if (id === "overlay_7002__31" || id === "overlay_7002__32") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      let c = liquidGlassFill(ny, "sapphire");
      if ((id === "overlay_7002__31" && x <= 1) || (id === "overlay_7002__32" && x >= 30)) {
        c = LG_CHROME_HI;
      }
      return [c[0], c[1], c[2], a];
    });
  }
  if (id === "overlay_7002__45") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      const l = luma(r, g, b);
      const c = mixRgb(LG_SAPPHIRE_LO, LG_CHROME_MID, smoothstep(0.15, 0.85, l));
      return [c[0], c[1], c[2], a];
    });
  }
  if (id === "overlay_7002__48") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => [LG_OBS_BOT[0], LG_OBS_BOT[1], LG_OBS_BOT[2], a]);
  }
  if (id === "overlay_7002__65") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      const dist = Math.hypot(nx - 0.5, ny - 0.5) * 2;
      const c = dist < 0.35 ? mixRgb(LG_CHROME_HI, LG_CHROME_MID, dist / 0.35) : mixRgb(LG_CHROME_MID, LG_SAPPHIRE_HI, clamp01((dist - 0.35) / 0.65));
      return [c[0], c[1], c[2], a];
    });
  }

  // --- 4. SHARED LOWER-THIRDS ATLAS (overlaycomponents_9) ---
  // Curved gold swooshes -> Midnight Cobalt + sleek Electric Volt specular rim sweep!
  if (id === "overlaycomponents_9__44" || id === "overlaycomponents_9__291") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      const l = luma(r, g, b);
      const c = goldToCobaltVoltTone(nx, ny, l, {
        lumScale: 1.04,
        voltCrest: id === "overlaycomponents_9__44" ? 0.84 : 0.78,
        voltStrength: id === "overlaycomponents_9__44" ? 0.78 : 0.90,
      });
      return [c[0], c[1], c[2], a];
    });
  }
  // Curved gray swoosh ribbon #40 -> Cobalt-Ice glass sweep + Volt top glint
  if (id === "overlaycomponents_9__40") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      const l = luma(r, g, b);
      let c = mixRgb(PAL.cobaltDark, PAL.cobaltGlow, smoothstep(0.15, 0.9, l));
      if (l > 0.72) c = mixRgb(c, PAL.volt, smoothstep(0.72, 0.95, l) * 0.72);
      return [c[0], c[1], c[2], a];
    });
  }
  // Razor thin highlight arc #285 -> Electric Volt broadcast streak!
  if (id === "overlaycomponents_9__285") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      const c = a > 180 ? PAL.volt : mixRgb(PAL.cobaltGlow, PAL.volt, a / 180);
      return [c[0], c[1], c[2], a];
    });
  }
  // Bold curved accent arc #288 -> Midnight Cobalt + Volt leading edge!
  if (id === "overlaycomponents_9__288") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      let c = mixRgb(PAL.cobaltBright, PAL.cobaltGlow, nx * 0.7 + (1 - ny) * 0.3);
      if (ny < 0.25 && a > 160) c = mixRgb(c, PAL.volt, 0.85);
      return [c[0], c[1], c[2], a];
    });
  }
  // Top volt glow edge bar #173
  if (id === "overlaycomponents_9__173") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      const c = y <= 5 ? mixRgb(PAL.volt, PAL.iceWhite, 0.2) : PAL.cobaltGlow;
      return [c[0], c[1], c[2], a];
    });
  }
  // Gold slanted bars, metallic stretch bars, slant cap, bevel corner (#60, #124, #126, #129, #191)
  if (id === "overlaycomponents_9__60" || id === "overlaycomponents_9__124" ||
      id === "overlaycomponents_9__126" || id === "overlaycomponents_9__129" ||
      id === "overlaycomponents_9__191") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      const l = luma(r, g, b);
      // Dark enough for white text legibility while preserving rich cobalt metallic sweep + Volt trim
      let c = goldToCobaltVoltTone(nx, ny, l * 0.72, {
        lumScale: 0.95,
        voltTopPx: id === "overlaycomponents_9__129" ? 0 : 0.065,
        voltBottomPx: id === "overlaycomponents_9__60" ? 0.075 : 0,
      });
      if (id === "overlaycomponents_9__191" && y >= 58 && y <= 63) {
        c = mixRgb(c, PAL.volt, 0.85);
      }
      return [c[0], c[1], c[2], a];
    });
  }
  // Accent slate-blue plate #89
  if (id === "overlaycomponents_9__89") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      const l = luma(r, g, b);
      let c = mixRgb(PAL.cobaltDark, PAL.cobaltBright, 0.35 + 0.55 * l);
      if (ny < 0.4) c = mixRgb(c, PAL.iceSpec, (1 - ny / 0.4) * 0.24);
      if (y >= 27 && y <= 29) c = PAL.volt;
      return [c[0], c[1], c[2], a];
    });
  }
  // Translucent glossy specular overlays (#54, #64, #214, #217, #313)
  if (id === "overlaycomponents_9__54" || id === "overlaycomponents_9__64" ||
      id === "overlaycomponents_9__214" || id === "overlaycomponents_9__217" ||
      id === "overlaycomponents_9__313") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      const l = luma(r, g, b);
      let c = mixRgb(PAL.cobaltGlow, PAL.iceWhite, 0.35 + 0.65 * l);
      if (id === "overlaycomponents_9__214" && nx > 0.78) {
        c = mixRgb(c, PAL.volt, smoothstep(0.78, 0.98, nx) * 0.75);
      }
      return [c[0], c[1], c[2], a];
    });
  }
  // Edge frames & split panel corners with Volt/Cobalt accent (#78, #184, #344)
  if (id === "overlaycomponents_9__78" || id === "overlaycomponents_9__184" || id === "overlaycomponents_9__344") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      const l = luma(r, g, b);
      if (l > 0.62) {
        const c = mixRgb(PAL.cobaltGlow, PAL.volt, smoothstep(0.62, 0.95, l) * 0.85);
        return [c[0], c[1], c[2], a];
      }
      const c = obsidianGlassTone(nx, ny, l, { cobaltBoost: 0.4, sheenStrength: 0.24 });
      return [c[0], c[1], c[2], a];
    });
  }
  // All remaining overlaycomponents_9 Obsidian Glass structural plates & bars
  if (id.startsWith("overlaycomponents_9__")) {
    const isShadow = id.endsWith("__67") || id.endsWith("__247") || id.endsWith("__352") || id.endsWith("__402");
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      const l = luma(r, g, b);
      if (isShadow) {
        const c = ny < 0.08 ? mixRgb(PAL.obsDeep, PAL.cobaltBright, 0.55) : PAL.obsDeep;
        return [c[0], c[1], c[2], a];
      }
      let c = obsidianGlassTone(nx, ny, l, {
        cobaltBoost: id.endsWith("__235") || id.endsWith("__57") ? 0.52 : 0.38,
        sheenStrength: 0.26,
      });
      if (y <= 1 && a > 60) c = mixRgb(c, PAL.cobaltGlow, 0.65);
      return [c[0], c[1], c[2], a];
    });
  }

  // --- 5. TIER 2 MATCH OVERLAYS (9001, 9009, 9075, 9098, 9106) ---
  // Player NIBs (9001 & 9009)
  if (id.startsWith("overlay_9001__") || id.startsWith("overlay_9009__")) {
    if (id.endsWith("__27")) {
      // Stamina green -> luminous Electric Volt -> Broadcast Emerald
      return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
        const c = mixRgb(PAL.emerald, PAL.volt, smoothstep(0.15, 0.9, nx * 0.7 + (1 - ny) * 0.3));
        return [c[0], c[1], c[2], a];
      });
    }
    if (id.endsWith("__30")) {
      // Stamina red -> crisp Broadcast Crimson with obsidian sheen
      return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
        const c = mixRgb(PAL.crimsonDeep, PAL.crimson, 0.35 + 0.65 * (1 - ny));
        return [c[0], c[1], c[2], a];
      });
    }
    // Nameplate glass cards (#2, #3, #4, #25)
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      const l = luma(r, g, b);
      let c = obsidianGlassTone(nx, ny, l, { cobaltBoost: 0.48, sheenStrength: 0.28 });
      if (y >= 3 && y <= 5) c = mixRgb(c, PAL.cobaltGlow, 0.72);
      if (y >= 55 && y <= 57) c = mixRgb(c, PAL.volt, 0.85);
      return [c[0], c[1], c[2], a];
    });
  }
  // Goal banner caps (9075:#18/#19)
  if (id === "overlay_9075__18" || id === "overlay_9075__19") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      const l = luma(r, g, b);
      let c = obsidianGlassTone(nx, ny, l, { cobaltBoost: 0.5, sheenStrength: 0.25 });
      if (y <= 1) c = mixRgb(c, PAL.cobaltGlow, 0.7);
      if (y >= 30) c = mixRgb(c, PAL.volt, 0.7);
      return [c[0], c[1], c[2], a];
    });
  }
  // Goal-Line Tech (9098:#6, #12, #18)
  if (id === "overlay_9098__6" || id === "overlay_9098__12") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      const l = luma(r, g, b);
      let c = obsidianGlassTone(nx, ny, l, { cobaltBoost: 0.54, sheenStrength: 0.3 });
      if (y <= 2) c = mixRgb(PAL.volt, PAL.cobaltGlow, nx);
      if (y >= 61) c = mixRgb(c, PAL.cobaltGlow, 0.65);
      return [c[0], c[1], c[2], a];
    });
  }
  if (id === "overlay_9098__18") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      const l = luma(r, g, b);
      const c = mixRgb(PAL.cobaltGlow, PAL.iceWhite, 0.3 + 0.7 * l);
      return [c[0], c[1], c[2], a];
    });
  }
  // Substitution banners (9106:#12 off-red, #18 on-green, #23 secondary)
  if (id === "overlay_9106__12" || id === "overlay_9106__23") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      const sweep = smoothstep(0.2, 0.92, nx);
      let c = mixRgb(PAL.obsDeep, PAL.crimsonDeep, sweep * 0.72);
      c = mixRgb(c, PAL.crimson, smoothstep(0.55, 1.0, nx) * 0.58);
      if (ny < 0.35) c = mixRgb(c, PAL.iceSpec, (1 - ny / 0.35) * 0.16);
      if (y <= 1) c = mixRgb(c, PAL.crimson, 0.8);
      return [c[0], c[1], c[2], a];
    });
  }
  if (id === "overlay_9106__18") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      const sweep = smoothstep(0.18, 0.88, nx);
      let c = mixRgb(PAL.obsDeep, [12, 82, 46], sweep * 0.75);
      c = mixRgb(c, PAL.emerald, smoothstep(0.45, 0.85, nx) * 0.55);
      c = mixRgb(c, PAL.volt, smoothstep(0.75, 1.0, nx) * 0.72);
      if (ny < 0.35) c = mixRgb(c, PAL.iceSpec, (1 - ny / 0.35) * 0.16);
      if (y <= 1) c = mixRgb(c, PAL.volt, 0.8);
      return [c[0], c[1], c[2], a];
    });
  }

  // --- 6. TIER 3 RX3: 3D REPLAY WIPES (wipe_0_10 & wipe_0_1) ---
  if (id === "wipe_0_10_textures__ballwhite") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b) => {
      const l = luma(r, g, b);
      const c = mixRgb(PAL.cobaltDark, PAL.cobaltGlow, smoothstep(0.15, 0.92, l));
      return [c[0], c[1], c[2], 255];
    }, { opaqueOnly: true });
  }
  if (id === "wipe_0_10_textures__ringgray") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b) => {
      const l = luma(r, g, b);
      // Brushed Obsidian-Cobalt anodized ring steel + crisp Electric Volt racing stripe!
      let c = mixRgb(PAL.obsDeep, PAL.cobaltBright, smoothstep(0.08, 0.75, l));
      if (l > 0.65) c = mixRgb(c, PAL.iceSpec, smoothstep(0.65, 0.98, l) * 0.65);
      if (y >= 29 && y <= 33 && x < 56) c = mixRgb(PAL.volt, PAL.iceWhite, y === 31 ? 0.35 : 0);
      return [c[0], c[1], c[2], 255];
    }, { opaqueOnly: true });
  }
  if (id === "wipe_0_10_textures__dust") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      // Icy Cobalt bokeh dust + Volt micro-sparks on upper-right clusters
      const isVoltSpark = (nx > 0.45 && ny < 0.55) || (nx < 0.35 && ny > 0.65);
      const c = isVoltSpark ? mixRgb(PAL.cobaltGlow, PAL.volt, 0.78) : mixRgb(PAL.cobaltBright, PAL.iceWhite, 0.6);
      return [c[0], c[1], c[2], a];
    });
  }
  if (id === "wipe_0_10_textures__glow_color" || id === "wipe_0_1_textures__glow_color") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      // Dramatic diagonal replay flare: Volt core near origin (bottom-left) -> Cyan -> Midnight Cobalt rays
      const dist = Math.hypot(nx, 1 - ny);
      let c;
      if (dist < 0.22) c = mixRgb(PAL.iceWhite, PAL.volt, dist / 0.22);
      else if (dist < 0.52) c = mixRgb(PAL.volt, PAL.cobaltGlow, (dist - 0.22) / 0.30);
      else c = mixRgb(PAL.cobaltGlow, PAL.cobaltBright, clamp01((dist - 0.52) / 0.48));
      return [c[0], c[1], c[2], a];
    });
  }
  if (id === "wipe_0_10_textures__filament") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      const l = luma(r, g, b);
      // Bright Volt core filament + cyan-cobalt halo
      const c = a > 160 ? mixRgb(PAL.volt, PAL.iceWhite, smoothstep(0.75, 1, l) * 0.45) : mixRgb(PAL.cobaltBright, PAL.cobaltGlow, a / 160);
      return [c[0], c[1], c[2], a];
    });
  }

  // --- 7. TIER 3 RX3: TACTICAL RADAR (fe_0: 8 pitch variants) ---
  if (id.startsWith("fe_0__radar_")) {
    const vb = target.pixelBounds.visibleBbox;
    const cx = vb.x + vb.w * 0.5;
    const cy = vb.y + vb.h * 0.5;
    const pitchMinDim = Math.min(vb.w, vb.h);
    const is3d = role.includes("3d");
    const centerCircleR = pitchMinDim * (is3d ? 0.22 : 0.21);

    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      const l = luma(r, g, b);
      // Separate pitch surface (dark gray l < 0.36) from pitch lines (bright l >= 0.36)
      const lineMask = smoothstep(0.28, 0.58, l);
      // Translucent Obsidian-Cobalt glass pitch field
      const fieldCol = mixRgb(PAL.obsCore, PAL.cobaltDark, 0.28 + 0.35 * (1 - ny));
      // Check proximity to center circle/spot for subtle Electric Volt accent
      const dx = (x - cx) / (is3d && vb.w > vb.h ? 1.15 : 1.0);
      const dy = (y - cy) / (is3d && vb.h > vb.w ? 1.15 : 1.0);
      const dist = Math.hypot(dx, dy);
      const nearCenter = dist < centerCircleR;
      const lineCol = nearCenter
        ? mixRgb(PAL.cobaltGlow, PAL.volt, 0.78)
        : mixRgb(PAL.cobaltGlow, PAL.iceWhite, 0.65);

      const c = mixRgb(fieldCol, lineCol, lineMask);
      return [c[0], c[1], c[2], a];
    });
  }

  // --- 8. TIER 3 RX3: SHOT POWER BAR (fe_1: 4 frames + 3 fill tiles) ---
  if (id === "fe_1__shotpowerbar_0" || id === "fe_1__shotpowerbar_4" ||
      id === "fe_1__shotpowerbar_6" || id === "fe_1__shotpowerbar_7") {
    const vb = target.pixelBounds.visibleBbox;
    const isRightAligned = id.endsWith("_4") || id.endsWith("_7");
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      const l = luma(r, g, b);
      // Preserve exact transparent inner cutout & outer shadow alpha!
      let c = obsidianGlassTone(nx, ny, l, { cobaltBoost: 0.55, sheenStrength: 0.32, specularStrength: 0.65 });
      // Crisp Electric Volt outer end-cap accent tick (outside the meter cutout!)
      const nearTip = isRightAligned ? (x >= vb.x + vb.w - 8 && x <= vb.x + vb.w - 2) : (x >= vb.x + 2 && x <= vb.x + 8);
      if (nearTip && y >= 2 && y <= 12 && a > 120) {
        c = mixRgb(c, PAL.volt, 0.85);
      }
      if (y <= 1 && a > 100) c = mixRgb(c, PAL.cobaltGlow, 0.75);
      return [c[0], c[1], c[2], a];
    });
  }
  if (id === "fe_1__shotpowerbar_1") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      // Low power fill -> Midnight Cobalt -> Electric Cyan gloss
      const c = ny < 0.45 ? mixRgb(PAL.iceWhite, PAL.cobaltGlow, ny / 0.45) : mixRgb(PAL.cobaltGlow, PAL.cobaltBright, (ny - 0.45) / 0.55);
      return [c[0], c[1], c[2], a];
    });
  }
  if (id === "fe_1__shotpowerbar_2") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      // Mid power fill -> luminous Electric Volt energy bar!
      const c = ny < 0.45 ? mixRgb([252, 255, 170], PAL.volt, ny / 0.45) : mixRgb(PAL.volt, [168, 196, 0], (ny - 0.45) / 0.55);
      return [c[0], c[1], c[2], a];
    });
  }
  if (id === "fe_1__shotpowerbar_3") {
    return shadePixels(orig, (x, y, nx, ny, r, g, b, a) => {
      // High/overdrive power fill -> Electric Volt -> Amber -> Crimson overdrive!
      const c = ny < 0.35 ? mixRgb(PAL.volt, PAL.amber, ny / 0.35) : mixRgb(PAL.amber, PAL.crimson, (ny - 0.35) / 0.65);
      return [c[0], c[1], c[2], a];
    });
  }

  throw new Error(`Unhandled manifest target ID: ${id}`);
}

// ---------------------------------------------------------------------------
// Sheet & Comparison Collage Generators (via Headless Chrome HTML -> PNG)
// ---------------------------------------------------------------------------
function fileToDataUri(filePath) {
  return "data:image/png;base64," + fs.readFileSync(filePath).toString("base64");
}

async function buildComparisonSheet(chrome, manifest, mapEntries) {
  const byId = new Map(mapEntries.map((e) => [e.id, e]));
  const sections = [
    {
      title: "SCOREBUGS (9002 EA DEFAULT / 8002 FUT / 6002 EPL / 7002 BUNDESLIGA)",
      items: [
        { id: "overlay_9002__8", label: "9002:#8 Main Glass Bar" },
        { id: "overlay_9002__79", label: "9002:#79 Diagonal Wing" },
        { id: "overlay_9002__55", label: "9002:#55 Added Time" },
        { id: "overlay_8002__50", label: "8002:#50 FUT Header" },
        { id: "overlay_6002__11", label: "6002:#11 EPL Bar" },
        { id: "overlay_6002__16", label: "6002:#16 EPL Added Time" },
        { id: "overlay_6002__26", label: "6002:#26 EPL Score Plate" },
        { id: "overlay_7002__31", label: "7002:#31 BL Accent" },
        { id: "overlay_7002__9", label: "7002:#9 BL Clock Glass" },
        { id: "overlay_7002__57", label: "7002:#57 SL Starball" },
      ],
    },
    {
      title: "SUPER LEAGUE HERO BRANDING, LOWER-THIRDS & TV BROADCAST BUG",
      items: [
        { id: "overlaycomponents_9__319", label: "Comp:#319 Wide Brand Banner (512x64)", wide: true },
        { id: "overlaycomponents_9__321", label: "Comp:#321 Emblem Trapezoid (256x64)" },
        { id: "overlaycomponents_9__95", label: "Comp:#95 Broadcast Badge (128x32)" },
        { id: "overlaycomponents_9__97", label: "Comp:#97 Header Strip (256x32)" },
        { id: "overlay_7004__2", label: "7004:#2 Top-Right TV Bug (128x128)" },
        { id: "overlaycomponents_9__158", label: "Comp:#158 Crest Medallion (128x128)" },
        { id: "overlaycomponents_9__44", label: "Comp:#44 Lower-Third Swoosh" },
        { id: "overlaycomponents_9__291", label: "Comp:#291 Wide Swoosh (512x64)", wide: true },
        { id: "overlaycomponents_9__395", label: "Comp:#395 Highlight Card Plate" },
        { id: "overlay_9075__17", label: "9075:#17 Goal Update Banner" },
      ],
    },
    {
      title: "MATCH EVENTS, 3D REPLAY WIPES, TACTICAL RADAR & SHOT POWER BAR",
      items: [
        { id: "overlay_9001__25", label: "9001:#25 Player NIB Card" },
        { id: "overlay_9001__27", label: "9001:#27 Stamina Volt-Green" },
        { id: "overlay_9106__18", label: "9106:#18 Sub-On Banner", wide: true },
        { id: "overlay_9003__42", label: "9003:#42 Penalty Goal Orb" },
        { id: "overlay_9003__39", label: "9003:#39 Penalty Miss Orb" },
        { id: "wipe_0_10_textures__glow_color", label: "Wipe 3D Lens Flare (8 mips)" },
        { id: "wipe_0_10_textures__ringgray", label: "Wipe 3D Metal Ring (7 mips)" },
        { id: "wipe_0_10_textures__filament", label: "Wipe 3D Light Filament" },
        { id: "fe_0__radar_00", label: "FE_0 Tactical Radar Pitch" },
        { id: "fe_1__shotpowerbar_0", label: "FE_1 Shot Power Bar Frame", wide: true },
      ],
    },
  ];

  const cardHtml = (item) => {
    const e = byId.get(item.id);
    if (!e) return "";
    const origUri = fileToDataUri(path.join(MOD_ROOT, e.originalPreviewPng));
    const custUri = fileToDataUri(path.join(MOD_ROOT, e.customPng));
    return `
      <div class="card ${item.wide ? "wide" : ""}">
        <div class="card-title">
          <span>${item.label}</span>
          <span class="dim">${e.width}x${e.height} · ${e.format}</span>
        </div>
        <div class="pair">
          <div class="box">
            <div class="tag before">VANILLA</div>
            <div class="checker"><img src="${origUri}" /></div>
          </div>
          <div class="arrow">→</div>
          <div class="box after-box">
            <div class="tag after">SUPER LEAGUE</div>
            <div class="checker"><img src="${custUri}" /></div>
          </div>
        </div>
      </div>`;
  };

  const html = `<!doctype html>
  <html><head><meta charset="utf-8"><style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      width: 1760px; background: #040814; color: #f1f5f9;
      font-family: Bahnschrift, 'Segoe UI', sans-serif;
      padding: 26px 30px 32px;
    }
    .header {
      display: flex; justify-content: space-between; align-items: center;
      border-bottom: 2px solid #1d4ed8; padding-bottom: 14px; margin-bottom: 20px;
      position: relative;
    }
    .header::after {
      content: ''; position: absolute; left: 0; bottom: -2px; width: 320px; height: 2px;
      background: #e8ff00;
    }
    .brand { display: flex; align-items: center; gap: 14px; }
    .pill {
      background: linear-gradient(135deg, #0b1c44, #030917);
      border: 1px solid #38bdf8; border-bottom: 2px solid #e8ff00;
      padding: 6px 14px; font-size: 20px; font-weight: 800; letter-spacing: 2px;
      color: #e8ff00; border-radius: 6px;
    }
    h1 { font-size: 24px; letter-spacing: 2px; color: #f8fafc; }
    .meta { font-size: 13px; color: #94a3b8; letter-spacing: 0.8px; text-align: right; }
    .meta strong { color: #e8ff00; }
    .section { margin-bottom: 22px; }
    .sec-title {
      font-size: 13px; font-weight: 700; letter-spacing: 2px; color: #38bdf8;
      margin-bottom: 10px; display: flex; align-items: center; gap: 8px;
    }
    .sec-title::before {
      content: ''; width: 10px; height: 10px; background: #e8ff00;
      transform: skewX(-18deg); display: inline-block;
    }
    .grid {
      display: grid; grid-template-columns: repeat(5, 1fr); gap: 12px;
    }
    .card {
      background: linear-gradient(180deg, #0a1428, #050a16);
      border: 1px solid #1e3a6e; border-radius: 8px; padding: 9px;
    }
    .card.wide { grid-column: span 2; }
    .card-title {
      display: flex; justify-content: space-between; align-items: center;
      font-size: 11.5px; color: #e2e8f0; margin-bottom: 7px; font-weight: 700;
    }
    .dim { font-size: 10px; color: #7dd3fc; font-weight: 400; }
    .pair { display: flex; align-items: center; gap: 6px; }
    .box { flex: 1; display: flex; flex-direction: column; gap: 3px; min-width: 0; }
    .tag { font-size: 9px; letter-spacing: 1.2px; font-weight: 700; }
    .tag.before { color: #94a3b8; }
    .tag.after { color: #e8ff00; }
    .arrow { color: #38bdf8; font-weight: 800; font-size: 15px; }
    .checker {
      height: 76px; border-radius: 5px; border: 1px solid #1e293b;
      background-image:
        linear-gradient(45deg, #161d2e 25%, transparent 25%),
        linear-gradient(-45deg, #161d2e 25%, transparent 25%),
        linear-gradient(45deg, transparent 75%, #161d2e 75%),
        linear-gradient(-45deg, transparent 75%, #161d2e 75%);
      background-size: 12px 12px;
      background-position: 0 0, 0 6px, 6px -6px, -6px 0;
      background-color: #0e1422;
      display: flex; align-items: center; justify-content: center;
      padding: 5px; overflow: hidden;
    }
    .after-box .checker { border-color: #1d4ed8; }
    .checker img {
      max-width: 100%; max-height: 100%; object-fit: contain;
      image-rendering: auto;
    }
  </style></head><body>
    <div class="header">
      <div class="brand">
        <div class="pill">SL</div>
        <div>
          <h1>FIFA 16 · SUPER LEAGUE OBSIDIAN GLASS BROADCAST HUD</h1>
          <div style="font-size:12px;color:#7dd3fc;letter-spacing:1.4px;margin-top:2px;">
            BEFORE (VANILLA FIFA 16) vs. AFTER (OBSIDIAN GLASS + MIDNIGHT COBALT + ELECTRIC VOLT #E8FF00)
          </div>
        </div>
      </div>
      <div class="meta">
        <div><strong>${mapEntries.length} / ${manifest.targets.length}</strong> CUSTOM TEXTURES VERIFIED</div>
        <div>16 ARCHIVES · EXACT PIXEL DIMENSIONS &amp; ALPHA MASKS</div>
      </div>
    </div>
    ${sections.map((s) => `
      <div class="section">
        <div class="sec-title">${s.title}</div>
        <div class="grid">${s.items.map(cardHtml).join("")}</div>
      </div>
    `).join("")}
  </body></html>`;

  const buf = await chrome.renderHtmlToPng(html, 1760, 1440);
  const outPath = path.join(CUSTOM_ROOT, "COMPARISON_SHEET.png");
  writeFileSafe(outPath, buf);
  return outPath;
}

async function buildCustomContactSheet(chrome, title, entries, outFile) {
  const cols = 8;
  const rows = Math.ceil(entries.length / cols);
  const height = Math.max(300, 92 + rows * 116);
  const html = `<!doctype html>
  <html><head><meta charset="utf-8"><style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { width: 1600px; background: #050a16; color: #f1f5f9; font-family: Bahnschrift, sans-serif; padding: 18px 22px; }
    h2 { font-size: 16px; letter-spacing: 2px; color: #e8ff00; margin-bottom: 14px; border-bottom: 1px solid #1d4ed8; padding-bottom: 8px; }
    .grid { display: grid; grid-template-columns: repeat(${cols}, 1fr); gap: 10px; }
    .tile { background: #0a1428; border: 1px solid #1d3b72; border-radius: 6px; padding: 6px; }
    .lbl { font-size: 10px; color: #bae6fd; margin-bottom: 4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .sub { font-size: 9px; color: #94a3b8; margin-bottom: 4px; }
    .chk {
      height: 64px; border-radius: 4px;
      background-image:
        linear-gradient(45deg, #172033 25%, transparent 25%),
        linear-gradient(-45deg, #172033 25%, transparent 25%),
        linear-gradient(45deg, transparent 75%, #172033 75%),
        linear-gradient(-45deg, transparent 75%, #172033 75%);
      background-size: 10px 10px;
      background-position: 0 0, 0 5px, 5px -5px, -5px 0;
      background-color: #0e1422;
      display: flex; align-items: center; justify-content: center; padding: 4px;
    }
    .chk img { max-width: 100%; max-height: 100%; object-fit: contain; }
  </style></head><body>
    <h2>${title} (${entries.length} CUSTOM TEXTURES)</h2>
    <div class="grid">
      ${entries.map((e) => `
        <div class="tile">
          <div class="lbl">${e.id}</div>
          <div class="sub">${e.width}x${e.height} · ${e.engine}</div>
          <div class="chk"><img src="${fileToDataUri(path.join(MOD_ROOT, e.customPng))}" /></div>
        </div>
      `).join("")}
    </div>
  </body></html>`;
  const buf = await chrome.renderHtmlToPng(html, 1600, height);
  writeFileSafe(outFile, buf);
}

// ---------------------------------------------------------------------------
// Main Pipeline
// ---------------------------------------------------------------------------
async function main() {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
  fs.mkdirSync(CUSTOM_ROOT, { recursive: true });
  fs.mkdirSync(SHEETS_DIR, { recursive: true });

  const chrome = new ChromeSvgRenderer();
  console.log("[render-hud] Launching headless Chrome SVG engine...");
  await chrome.start();

  const mapEntries = [];
  let svgCount = 0;
  let shaderCount = 0;

  try {
    for (const t of manifest.targets) {
      const origPath = path.join(MOD_ROOT, t.previewPng);
      const orig = decodePngFile(origPath);
      if (orig.w !== t.width || orig.h !== t.height) {
        throw new Error(`Dimension mismatch on original ${t.id}: expected ${t.width}x${t.height}, got ${orig.w}x${orig.h}`);
      }

      let rendered;
      let engine;
      let alphaPreserved = true;

      if (HERO_SVG_BUILDERS[t.id]) {
        engine = "svg-chrome";
        svgCount++;
        const spec = HERO_SVG_BUILDERS[t.id]();
        const svgImg = await chrome.renderSvg(spec.svg, t.width, t.height, spec.supersample || 2);
        const outRgba = new Uint8Array(svgImg.rgba);

        if (spec.mode === "exact-alpha") {
          for (let i = 0; i < t.width * t.height * 4; i += 4) {
            outRgba[i + 3] = orig.rgba[i + 3];
          }
          sanitizeTransparentRgb(outRgba, t.width, t.height, PAL.obsDeep);
        } else if (spec.mode === "trapezoid-clamp" || spec.mode === "cap-clamp") {
          const aw = spec.activeW, ah = spec.activeH;
          applyEdgeClamp(outRgba, t.width, t.height, aw, ah);
          for (let i = 0; i < t.width * t.height * 4; i += 4) {
            outRgba[i + 3] = orig.rgba[i + 3];
          }
          sanitizeTransparentRgb(outRgba, t.width, t.height, PAL.obsDeep);
        } else if (spec.mode === "clamp-box") {
          // Bespoke wordmark/watermark inside active UV box; zero outer 1px clamp border so padding is 100% transparent
          for (let x = 0; x < t.width; x++) outRgba[((spec.activeH - 1) * t.width + x) * 4 + 3] = 0;
          for (let y = 0; y < t.height; y++) outRgba[(y * t.width + (spec.activeW - 1)) * 4 + 3] = 0;
          applyEdgeClamp(outRgba, t.width, t.height, spec.activeW, spec.activeH);
          sanitizeTransparentRgb(outRgba, t.width, t.height, PAL.obsDeep);
          alphaPreserved = false; // intentional replacement silhouette inside exact active UV box
        }
        rendered = { w: t.width, h: t.height, rgba: outRgba };
      } else {
        engine = "rgba-shader";
        shaderCount++;
        rendered = shadeTargetEngineB(t, orig);
        if (rendered.customAlpha) {
          alphaPreserved = false;
        }
      }

      // Strict verification
      if (rendered.w !== t.width || rendered.h !== t.height || rendered.rgba.length !== t.width * t.height * 4) {
        throw new Error(`Output dimension mismatch for ${t.id}`);
      }
      let nonZeroAlpha = 0;
      let maxAlphaDiff = 0;
      for (let i = 3; i < rendered.rgba.length; i += 4) {
        if (rendered.rgba[i] > 0) nonZeroAlpha++;
        const d = Math.abs(rendered.rgba[i] - orig.rgba[i]);
        if (d > maxAlphaDiff) maxAlphaDiff = d;
      }
      if (nonZeroAlpha === 0) throw new Error(`Generated blank texture for ${t.id}`);
      if (alphaPreserved && t.format !== "DXT1" && maxAlphaDiff > 0) {
        throw new Error(`Alpha mask drift detected on ${t.id} (maxDiff=${maxAlphaDiff})`);
      }

      // Mirror extracted/previews/<archive>/<filename> inside custom-textures/
      const relPreview = t.previewPng.replace(/^extracted\/previews\//, "");
      const customRel = `custom-textures/${relPreview}`;
      const customAbs = path.join(MOD_ROOT, customRel);
      fs.mkdirSync(path.dirname(customAbs), { recursive: true });
      writeFileSafe(customAbs, encodePng(rendered.w, rendered.h, rendered.rgba));

      mapEntries.push({
        id: t.id,
        tier: t.tier,
        priority: t.priority,
        series: t.series,
        role: t.role,
        sourceBig: t.sourceBig,
        bhFile: t.bhFile,
        bigPath: t.bigPath,
        originalPath: t.originalPath,
        containerType: t.containerType,
        isChunkzip: t.isChunkzip,
        innerFile: t.innerFile,
        innerEntryIndex: t.innerEntryIndex,
        rx3TextureIndex: t.rx3TextureIndex,
        rx3SectionIndex: t.rx3SectionIndex,
        width: t.width,
        height: t.height,
        format: t.format,
        mipLevels: t.mipLevels,
        tintingBehavior: t.tintingBehavior,
        originalPreviewPng: t.previewPng,
        customPng: customRel,
        customPngAbs: customAbs,
        engine,
        verified: {
          exactDimensions: true,
          alphaMaskMode: alphaPreserved ? (t.format === "DXT1" ? "opaque-dxt1" : "pixel-exact") : "active-uv-clamped-logo",
          maxAlphaDiff: alphaPreserved && t.format !== "DXT1" ? maxAlphaDiff : null,
          nonEmptyPixels: nonZeroAlpha,
        },
      });
    }

    // Write textures-map.json
    const mapPath = path.join(CUSTOM_ROOT, "textures-map.json");
    writeFileSafe(mapPath, JSON.stringify({
      version: "1.0.0",
      theme: "SUPER LEAGUE Obsidian Glass",
      palette: {
        obsidian: ["#02050d", "#050c1a", "#08142b"],
        midnightCobalt: ["#0c2052", "#133688", "#1d4ed8", "#38bdf8"],
        electricVolt: "#e8ff00",
        frostedLightIce: ["#f2f8ff", "#d8e6f6", "#b6cce6"],
      },
      generatedAt: new Date().toISOString(),
      totalTargets: manifest.targets.length,
      totalGenerated: mapEntries.length,
      svgHeroCount: svgCount,
      rgbaShaderCount: shaderCount,
      affectedBhFiles: manifest.affectedBhFiles,
      entries: mapEntries,
    }, null, 2));

    console.log(`[render-hud] Generated ${mapEntries.length} textures (${svgCount} SVG heroes, ${shaderCount} exact-alpha shaders).`);
    console.log("[render-hud] Rendering COMPARISON_SHEET.png & full custom review sheets...");

    await buildComparisonSheet(chrome, manifest, mapEntries);

    // Build 4 complete custom review contact sheets covering ALL 162 textures
    await buildCustomContactSheet(
      chrome,
      "CUSTOM SCOREBUGS — 9002 / 8002 / 6002 / 7002 / 7004",
      mapEntries.filter((e) => /^overlay_(9002|8002|6002|7002|7004)__/.test(e.id)),
      path.join(SHEETS_DIR, "SHEET_CUSTOM_SCOREBUGS.png"),
    );
    await buildCustomContactSheet(
      chrome,
      "CUSTOM SHARED LOWER-THIRDS — OVERLAYCOMPONENTS_9",
      mapEntries.filter((e) => e.id.startsWith("overlaycomponents_9__")),
      path.join(SHEETS_DIR, "SHEET_CUSTOM_COMPONENTS9.png"),
    );
    await buildCustomContactSheet(
      chrome,
      "CUSTOM MATCH OVERLAYS — 9001 / 9003 / 9009 / 9075 / 9098 / 9106",
      mapEntries.filter((e) => /^overlay_(9001|9003|9009|9075|9098|9106)__/.test(e.id)),
      path.join(SHEETS_DIR, "SHEET_CUSTOM_MATCH_OVERLAYS.png"),
    );
    await buildCustomContactSheet(
      chrome,
      "CUSTOM RX3 3D REPLAY WIPES, RADAR & SHOT POWER BAR",
      mapEntries.filter((e) => /^(wipe_|fe_0|fe_1)/.test(e.id)),
      path.join(SHEETS_DIR, "SHEET_CUSTOM_RX3_WIPES_RADAR_POWER.png"),
    );

    console.log("[render-hud] Done! Map written to fifa16-broadcast-mod/custom-textures/textures-map.json");
  } finally {
    await chrome.stop();
  }
}

main().catch((err) => {
  console.error("[render-hud] FATAL:", err);
  process.exit(1);
});
