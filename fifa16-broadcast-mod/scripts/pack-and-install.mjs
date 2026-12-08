#!/usr/bin/env node
/**
 * FIFA 16 Broadcast HUD Mod — RX3 / DDS / BIGF / BIG4 / Chunkzip Packer & Safe Mod Installer
 *
 * Supports:
 * - Pure Node.js PNG decoder (RGBA8888, all PNG filter modes & color types)
 * - Alpha-weighted bilinear/box mipmap chain generator (prevents dark halo fringes)
 * - High-quality DXT5 (dual-mode 8-level + 6-level{0,255} alpha + PCA/LS color),
 *   DXT1 (opaque 4-color & 1-bit alpha), DXT3, and A8R8G8B8/BGRA8888 encoders & decoders
 * - Exact DDS header-preserving injector (with full mipmap chain)
 * - Exact RX3l / RX3b injector (updates every mipmap level in-place preserving strides/alignment)
 * - Exact BIGF / BIG4 parser & repacker (preserves magic, L286 footer, 64-byte alignment, trailer)
 * - Exact EA chunkzip v1 & v2 codec (verified byte-for-byte against FifaLibrary16.dll)
 * - Safe .bh backup (never overwrites existing backups) & idempotent external-file registration
 *   via 64-bit DJB2 hash hiding + companion .big index lookup + FifaLibrary16.dll verification
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const MOD_ROOT = path.resolve(__dirname, '..');
export const DEFAULT_FIFA16_DIR = 'D:\\OnlineCareer\\FIFA 16';
export const FIFA_LIBRARY_DLL = 'C:\\Program Files (x86)\\Fifa Master\\Creation Master 16\\FifaLibrary16.dll';
export const POWERSHELL_X86 = 'C:\\Windows\\SysWOW64\\WindowsPowerShell\\v1.0\\powershell.exe';

// ============================================================================
// 1. Utilities & 64-bit DJB2 BH Hash
// ============================================================================

export function normalizeGamePath(p) {
  return String(p || '').replace(/\\/g, '/').replace(/^\/+/, '');
}

export function alignUp(val, align) {
  if (align <= 1) return val;
  const rem = val % align;
  return rem === 0 ? val : val + (align - rem);
}

export function computeBhHash(filePath) {
  const s = normalizeGamePath(filePath);
  let h = 5381n;
  for (let i = 0; i < s.length; i++) {
    h = (h * 33n + BigInt(s.charCodeAt(i))) & 0xffffffffffffffffn;
  }
  return h;
}

export function sha256Hex(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

// ============================================================================
// 2. Pure Node.js PNG Decoder (RGBA8888)
// ============================================================================

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

export function decodePng(buf) {
  if (buf.length < 33 || buf.readUInt32BE(0) !== 0x89504e47 || buf.readUInt32BE(4) !== 0x0d0a1a0a) {
    throw new Error('Invalid PNG signature');
  }
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  let plte = null;
  let trns = null;
  const idatChunks = [];

  let pos = 8;
  while (pos + 8 <= buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.subarray(pos + 4, pos + 8).toString('ascii');
    const dataStart = pos + 8;
    const dataEnd = dataStart + len;
    if (dataEnd + 4 > buf.length) throw new Error(`Truncated PNG chunk ${type}`);
    const chunkData = buf.subarray(dataStart, dataEnd);
    pos = dataEnd + 4;

    if (type === 'IHDR') {
      width = chunkData.readUInt32BE(0);
      height = chunkData.readUInt32BE(4);
      bitDepth = chunkData[8];
      colorType = chunkData[9];
      interlace = chunkData[12];
      if (interlace !== 0) throw new Error('Interlaced PNG is not supported');
    } else if (type === 'PLTE') {
      plte = chunkData;
    } else if (type === 'tRNS') {
      trns = chunkData;
    } else if (type === 'IDAT') {
      idatChunks.push(chunkData);
    } else if (type === 'IEND') {
      break;
    }
  }

  if (width <= 0 || height <= 0) throw new Error('Missing or invalid PNG IHDR');
  if (bitDepth !== 8 && bitDepth !== 16) {
    throw new Error(`Unsupported PNG bitDepth=${bitDepth} (only 8 and 16 supported)`);
  }

  const channelsByType = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
  const channels = channelsByType[colorType];
  if (!channels) throw new Error(`Unsupported PNG colorType=${colorType}`);

  const bytesPerSample = bitDepth === 16 ? 2 : 1;
  const bpp = channels * bytesPerSample;
  const stride = width * bpp;
  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  if (raw.length < height * (stride + 1)) {
    throw new Error(`PNG IDAT too short: got ${raw.length}, need ${height * (stride + 1)}`);
  }

  const recon = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const srcRow = y * (stride + 1) + 1;
    const dstRow = y * stride;
    const prevRow = (y - 1) * stride;

    for (let x = 0; x < stride; x++) {
      const fByte = raw[srcRow + x];
      const a = x >= bpp ? recon[dstRow + x - bpp] : 0;
      const b = y > 0 ? recon[prevRow + x] : 0;
      const c = x >= bpp && y > 0 ? recon[prevRow + x - bpp] : 0;
      let val = fByte;
      if (filter === 1) val = (fByte + a) & 0xff;
      else if (filter === 2) val = (fByte + b) & 0xff;
      else if (filter === 3) val = (fByte + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) val = (fByte + paethPredictor(a, b, c)) & 0xff;
      else if (filter !== 0) throw new Error(`Unknown PNG filter type ${filter}`);
      recon[dstRow + x] = val;
    }
  }

  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const si = (y * width + x) * bpp;
      const di = (y * width + x) * 4;
      if (colorType === 6) {
        rgba[di] = recon[si];
        rgba[di + 1] = recon[si + bytesPerSample];
        rgba[di + 2] = recon[si + 2 * bytesPerSample];
        rgba[di + 3] = recon[si + 3 * bytesPerSample];
      } else if (colorType === 2) {
        rgba[di] = recon[si];
        rgba[di + 1] = recon[si + bytesPerSample];
        rgba[di + 2] = recon[si + 2 * bytesPerSample];
        rgba[di + 3] = 255;
      } else if (colorType === 4) {
        const g = recon[si];
        rgba[di] = g;
        rgba[di + 1] = g;
        rgba[di + 2] = g;
        rgba[di + 3] = recon[si + bytesPerSample];
      } else if (colorType === 0) {
        const g = recon[si];
        rgba[di] = g;
        rgba[di + 1] = g;
        rgba[di + 2] = g;
        rgba[di + 3] = 255;
      } else if (colorType === 3) {
        if (!plte) throw new Error('Indexed PNG missing PLTE');
        const idx = recon[si];
        rgba[di] = plte[idx * 3] ?? 0;
        rgba[di + 1] = plte[idx * 3 + 1] ?? 0;
        rgba[di + 2] = plte[idx * 3 + 2] ?? 0;
        rgba[di + 3] = trns && idx < trns.length ? trns[idx] : 255;
      }
    }
  }

  return { width, height, data: rgba };
}

// ============================================================================
// 3. Alpha-Weighted Mipmap Downsampler
// ============================================================================

export function downsampleRgba2x(rgba, width, height) {
  const nw = Math.max(1, width >> 1);
  const nh = Math.max(1, height >> 1);
  const out = new Uint8Array(nw * nh * 4);

  for (let y = 0; y < nh; y++) {
    const sy0 = Math.min(y * 2, height - 1);
    const sy1 = Math.min(y * 2 + 1, height - 1);
    for (let x = 0; x < nw; x++) {
      const sx0 = Math.min(x * 2, width - 1);
      const sx1 = Math.min(x * 2 + 1, width - 1);
      const coords = [
        (sy0 * width + sx0) * 4,
        (sy0 * width + sx1) * 4,
        (sy1 * width + sx0) * 4,
        (sy1 * width + sx1) * 4,
      ];
      let sumA = 0;
      let sumRA = 0;
      let sumGA = 0;
      let sumBA = 0;
      let rawR = 0;
      let rawG = 0;
      let rawB = 0;
      for (let k = 0; k < 4; k++) {
        const o = coords[k];
        const r = rgba[o];
        const g = rgba[o + 1];
        const b = rgba[o + 2];
        const a = rgba[o + 3];
        sumA += a;
        sumRA += r * a;
        sumGA += g * a;
        sumBA += b * a;
        rawR += r;
        rawG += g;
        rawB += b;
      }
      const di = (y * nw + x) * 4;
      if (sumA > 0) {
        out[di] = Math.round(sumRA / sumA);
        out[di + 1] = Math.round(sumGA / sumA);
        out[di + 2] = Math.round(sumBA / sumA);
      } else {
        out[di] = Math.round(rawR / 4);
        out[di + 1] = Math.round(rawG / 4);
        out[di + 2] = Math.round(rawB / 4);
      }
      out[di + 3] = Math.round(sumA / 4);
    }
  }
  return { width: nw, height: nh, data: out };
}

export function buildMipChain(rgba, width, height, mipCount) {
  const levels = [{ width, height, data: rgba }];
  let cur = levels[0];
  for (let m = 1; m < mipCount; m++) {
    cur = downsampleRgba2x(cur.data, cur.width, cur.height);
    levels.push(cur);
  }
  return levels;
}

// ============================================================================
// 4. High-Quality DXT1 / DXT3 / DXT5 / A8R8G8B8 Encoders & Decoders
// ============================================================================

function clampByte(v) {
  return v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v);
}

function rgb888To565(r, g, b) {
  const r5 = (clampByte(r) * 31 + 127) / 255 | 0;
  const g6 = (clampByte(g) * 63 + 127) / 255 | 0;
  const b5 = (clampByte(b) * 31 + 127) / 255 | 0;
  return (r5 << 11) | (g6 << 5) | b5;
}

function rgb565To888(c, out, offset = 0) {
  const r5 = (c >> 11) & 0x1f;
  const g6 = (c >> 5) & 0x3f;
  const b5 = c & 0x1f;
  out[offset] = (r5 << 3) | (r5 >> 2);
  out[offset + 1] = (g6 << 2) | (g6 >> 4);
  out[offset + 2] = (b5 << 3) | (b5 >> 2);
}

function extractBlock4x4(rgba, width, height, bx, by, blockOut) {
  let k = 0;
  for (let py = 0; py < 4; py++) {
    const sy = Math.min(by + py, height - 1);
    for (let px = 0; px < 4; px++) {
      const sx = Math.min(bx + px, width - 1);
      const si = (sy * width + sx) * 4;
      blockOut[k++] = rgba[si];
      blockOut[k++] = rgba[si + 1];
      blockOut[k++] = rgba[si + 2];
      blockOut[k++] = rgba[si + 3];
    }
  }
}

function encodeColorBlock(block, outBuf, outOff, dxt1AlphaMode) {
  // Collect pixels participating in color endpoint fitting
  const pts = [];
  let hasTransparent = false;
  for (let i = 0; i < 16; i++) {
    const a = block[i * 4 + 3];
    if (dxt1AlphaMode) {
      if (a < 128) {
        hasTransparent = true;
        continue;
      }
      pts.push(i);
    } else {
      if (a > 0) pts.push(i);
    }
  }

  if (pts.length === 0) {
    // Fully transparent block
    if (dxt1AlphaMode && hasTransparent) {
      outBuf.writeUInt16LE(0, outOff);
      outBuf.writeUInt16LE(0, outOff + 2);
      outBuf.writeUInt32LE(0xffffffff, outOff + 4);
    } else {
      outBuf.writeUInt16LE(0, outOff);
      outBuf.writeUInt16LE(0, outOff + 2);
      outBuf.writeUInt32LE(0, outOff + 4);
    }
    return;
  }

  // Mean & covariance for principal axis
  let mr = 0, mg = 0, mb = 0;
  for (let k = 0; k < pts.length; k++) {
    const p = pts[k] * 4;
    mr += block[p];
    mg += block[p + 1];
    mb += block[p + 2];
  }
  const invN = 1 / pts.length;
  mr *= invN;
  mg *= invN;
  mb *= invN;

  let covRR = 0, covRG = 0, covRB = 0, covGG = 0, covGB = 0, covBB = 0;
  let minR = 255, minG = 255, minB = 255, maxR = 0, maxG = 0, maxB = 0;
  for (let k = 0; k < pts.length; k++) {
    const p = pts[k] * 4;
    const r = block[p], g = block[p + 1], b = block[p + 2];
    if (r < minR) minR = r; if (r > maxR) maxR = r;
    if (g < minG) minG = g; if (g > maxG) maxG = g;
    if (b < minB) minB = b; if (b > maxB) maxB = b;
    const dr = r - mr, dg = g - mg, db = b - mb;
    covRR += dr * dr; covRG += dr * dg; covRB += dr * db;
    covGG += dg * dg; covGB += dg * db; covBB += db * db;
  }

  // Power iteration for dominant eigenvector (4 iterations)
  let ax = maxR - minR;
  let ay = maxG - minG;
  let az = maxB - minB;
  if (ax === 0 && ay === 0 && az === 0) {
    // Solid color block!
    const c = rgb888To565(minR, minG, minB);
    if (dxt1AlphaMode && hasTransparent) {
      outBuf.writeUInt16LE(c, outOff);
      outBuf.writeUInt16LE(c, outOff + 2);
      let mask = 0;
      for (let i = 0; i < 16; i++) {
        const idx = block[i * 4 + 3] < 128 ? 3 : 0;
        mask |= idx << (i * 2);
      }
      outBuf.writeUInt32LE(mask >>> 0, outOff + 4);
    } else {
      outBuf.writeUInt16LE(c, outOff);
      outBuf.writeUInt16LE(c, outOff + 2);
      outBuf.writeUInt32LE(0, outOff + 4);
    }
    return;
  }

  for (let iter = 0; iter < 4; iter++) {
    const nx = covRR * ax + covRG * ay + covRB * az;
    const ny = covRG * ax + covGG * ay + covGB * az;
    const nz = covRB * ax + covGB * ay + covBB * az;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-6) break;
    ax = nx / len;
    ay = ny / len;
    az = nz / len;
  }

  // Project onto principal axis to pick initial endpoints
  let minProj = Infinity, maxProj = -Infinity;
  let minIdx = pts[0], maxIdx = pts[0];
  for (let k = 0; k < pts.length; k++) {
    const p = pts[k] * 4;
    const proj = (block[p] - mr) * ax + (block[p + 1] - mg) * ay + (block[p + 2] - mb) * az;
    if (proj < minProj) { minProj = proj; minIdx = pts[k]; }
    if (proj > maxProj) { maxProj = proj; maxIdx = pts[k]; }
  }

  let r0 = block[maxIdx * 4], g0 = block[maxIdx * 4 + 1], b0 = block[maxIdx * 4 + 2];
  let r1 = block[minIdx * 4], g1 = block[minIdx * 4 + 1], b1 = block[minIdx * 4 + 2];

  const use3Color = dxt1AlphaMode && hasTransparent;

  function evalPalette(c0, c1) {
    const pal = new Uint8Array(12);
    rgb565To888(c0, pal, 0);
    rgb565To888(c1, pal, 3);
    if (use3Color) {
      pal[6] = (pal[0] + pal[3]) >> 1;
      pal[7] = (pal[1] + pal[4]) >> 1;
      pal[8] = (pal[2] + pal[5]) >> 1;
    } else {
      pal[6] = ((2 * pal[0] + pal[3] + 1) / 3) | 0;
      pal[7] = ((2 * pal[1] + pal[4] + 1) / 3) | 0;
      pal[8] = ((2 * pal[2] + pal[5] + 1) / 3) | 0;
      pal[9] = ((pal[0] + 2 * pal[3] + 1) / 3) | 0;
      pal[10] = ((pal[1] + 2 * pal[4] + 1) / 3) | 0;
      pal[11] = ((pal[2] + 2 * pal[5] + 1) / 3) | 0;
    }
    const maxColors = use3Color ? 3 : 4;
    let totalErr = 0;
    let mask = 0;
    const indices = new Uint8Array(16);

    for (let i = 0; i < 16; i++) {
      const p = i * 4;
      if (use3Color && block[p + 3] < 128) {
        indices[i] = 3;
        mask |= 3 << (i * 2);
        continue;
      }
      const r = block[p], g = block[p + 1], b = block[p + 2];
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let j = 0; j < maxColors; j++) {
        const dr = r - pal[j * 3];
        const dg = g - pal[j * 3 + 1];
        const db = b - pal[j * 3 + 2];
        // Perceptual RGB weights (slightly favor green/red luminance accuracy)
        const d = dr * dr * 3 + dg * dg * 6 + db * db * 1;
        if (d < bestDist) {
          bestDist = d;
          bestIdx = j;
        }
      }
      indices[i] = bestIdx;
      mask |= bestIdx << (i * 2);
      if (block[p + 3] > 0) totalErr += bestDist;
    }
    return { err: totalErr, mask: mask >>> 0, indices };
  }

  function orderEndpoints(a, b) {
    if (use3Color) {
      return a <= b ? [a, b] : [b, a];
    }
    if (a < b) return [b, a];
    return [a, b];
  }

  let [bestC0, bestC1] = orderEndpoints(rgb888To565(r0, g0, b0), rgb888To565(r1, g1, b1));
  if (!use3Color && bestC0 === bestC1) {
    // Same 565 value: all indices map to 0
    outBuf.writeUInt16LE(bestC0, outOff);
    outBuf.writeUInt16LE(bestC1, outOff + 2);
    outBuf.writeUInt32LE(0, outOff + 4);
    return;
  }

  let bestRes = evalPalette(bestC0, bestC1);

  // 2 passes of least-squares endpoint refinement
  const wTable = use3Color ? [1, 0, 0.5] : [1, 0, 2 / 3, 1 / 3];
  for (let pass = 0; pass < 2; pass++) {
    let aa = 0, ab = 0, bb = 0;
    let xr = 0, xg = 0, xb = 0, yr = 0, yg = 0, yb = 0;
    for (let k = 0; k < pts.length; k++) {
      const idx = pts[k];
      const ci = bestRes.indices[idx];
      if (ci >= wTable.length) continue;
      const w0 = wTable[ci];
      const w1 = 1 - w0;
      aa += w0 * w0;
      ab += w0 * w1;
      bb += w1 * w1;
      const p = idx * 4;
      xr += w0 * block[p]; xg += w0 * block[p + 1]; xb += w0 * block[p + 2];
      yr += w1 * block[p]; yg += w1 * block[p + 1]; yb += w1 * block[p + 2];
    }
    const det = aa * bb - ab * ab;
    if (Math.abs(det) < 1e-6) break;
    const invDet = 1 / det;
    const nr0 = (bb * xr - ab * yr) * invDet;
    const ng0 = (bb * xg - ab * yg) * invDet;
    const nb0 = (bb * xb - ab * yb) * invDet;
    const nr1 = (aa * yr - ab * xr) * invDet;
    const ng1 = (aa * yg - ab * xg) * invDet;
    const nb1 = (aa * yb - ab * xb) * invDet;

    const [cand0, cand1] = orderEndpoints(rgb888To565(nr0, ng0, nb0), rgb888To565(nr1, ng1, nb1));
    if (!use3Color && cand0 === cand1) continue;
    const candRes = evalPalette(cand0, cand1);
    if (candRes.err < bestRes.err) {
      bestC0 = cand0;
      bestC1 = cand1;
      bestRes = candRes;
    } else {
      break;
    }
  }

  outBuf.writeUInt16LE(bestC0, outOff);
  outBuf.writeUInt16LE(bestC1, outOff + 2);
  outBuf.writeUInt32LE(bestRes.mask, outOff + 4);
}

function encodeDxt5AlphaBlock(block, outBuf, outOff) {
  let minA = 255, maxA = 0;
  let minInner = 255, maxInner = 0;
  let hasExtreme0 = false, hasExtreme255 = false;

  for (let i = 0; i < 16; i++) {
    const a = block[i * 4 + 3];
    if (a < minA) minA = a;
    if (a > maxA) maxA = a;
    if (a === 0) hasExtreme0 = true;
    else if (a === 255) hasExtreme255 = true;
    else {
      if (a < minInner) minInner = a;
      if (a > maxInner) maxInner = a;
    }
  }

  // Constant alpha fast path
  if (minA === maxA) {
    outBuf[outOff] = maxA;
    outBuf[outOff + 1] = maxA;
    outBuf.fill(0, outOff + 2, outOff + 8);
    return;
  }

  function evalAlpha(a0, a1) {
    const pal = new Uint8Array(8);
    pal[0] = a0;
    pal[1] = a1;
    if (a0 > a1) {
      pal[2] = Math.floor((6 * a0 + 1 * a1) / 7);
      pal[3] = Math.floor((5 * a0 + 2 * a1) / 7);
      pal[4] = Math.floor((4 * a0 + 3 * a1) / 7);
      pal[5] = Math.floor((3 * a0 + 4 * a1) / 7);
      pal[6] = Math.floor((2 * a0 + 5 * a1) / 7);
      pal[7] = Math.floor((1 * a0 + 6 * a1) / 7);
    } else {
      pal[2] = Math.floor((4 * a0 + 1 * a1) / 5);
      pal[3] = Math.floor((3 * a0 + 2 * a1) / 5);
      pal[4] = Math.floor((2 * a0 + 3 * a1) / 5);
      pal[5] = Math.floor((1 * a0 + 4 * a1) / 5);
      pal[6] = 0;
      pal[7] = 255;
    }
    let err = 0;
    let bits = 0n;
    for (let i = 0; i < 16; i++) {
      const a = block[i * 4 + 3];
      let bestIdx = 0;
      let bestD = 999999;
      for (let j = 0; j < 8; j++) {
        const d = Math.abs(a - pal[j]);
        if (d < bestD) {
          bestD = d;
          bestIdx = j;
          if (d === 0) break;
        }
      }
      err += bestD * bestD;
      bits |= BigInt(bestIdx) << BigInt(i * 3);
    }
    return { a0, a1, err, bits };
  }

  // Mode 0: 8 interpolated levels (a0 > a1)
  let best = evalAlpha(maxA, minA);

  // Mode 1: 6 interpolated levels + exact 0 & 255 (a0 <= a1)
  if ((hasExtreme0 || hasExtreme255) && minInner <= maxInner) {
    const m1 = evalAlpha(minInner, maxInner);
    if (m1.err < best.err) best = m1;
  } else if (hasExtreme0 && hasExtreme255) {
    const m1 = evalAlpha(0, 255);
    if (m1.err < best.err) best = m1;
  }

  outBuf[outOff] = best.a0;
  outBuf[outOff + 1] = best.a1;
  for (let b = 0; b < 6; b++) {
    outBuf[outOff + 2 + b] = Number((best.bits >> BigInt(b * 8)) & 0xffn);
  }
}

function encodeDxt3AlphaBlock(block, outBuf, outOff) {
  for (let row = 0; row < 4; row++) {
    let rowBits = 0;
    for (let col = 0; col < 4; col++) {
      const a4 = Math.round((block[(row * 4 + col) * 4 + 3] * 15) / 255) & 0xf;
      rowBits |= a4 << (col * 4);
    }
    outBuf.writeUInt16LE(rowBits, outOff + row * 2);
  }
}

export function encodeDxt1(rgba, width, height) {
  const bw = Math.max(1, Math.ceil(width / 4));
  const bh = Math.max(1, Math.ceil(height / 4));
  const out = Buffer.alloc(bw * bh * 8);
  const block = new Uint8Array(64);
  let off = 0;
  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      extractBlock4x4(rgba, width, height, bx * 4, by * 4, block);
      encodeColorBlock(block, out, off, true);
      off += 8;
    }
  }
  return out;
}

export function encodeDxt3(rgba, width, height) {
  const bw = Math.max(1, Math.ceil(width / 4));
  const bh = Math.max(1, Math.ceil(height / 4));
  const out = Buffer.alloc(bw * bh * 16);
  const block = new Uint8Array(64);
  let off = 0;
  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      extractBlock4x4(rgba, width, height, bx * 4, by * 4, block);
      encodeDxt3AlphaBlock(block, out, off);
      encodeColorBlock(block, out, off + 8, false);
      off += 16;
    }
  }
  return out;
}

export function encodeDxt5(rgba, width, height) {
  const bw = Math.max(1, Math.ceil(width / 4));
  const bh = Math.max(1, Math.ceil(height / 4));
  const out = Buffer.alloc(bw * bh * 16);
  const block = new Uint8Array(64);
  let off = 0;
  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      extractBlock4x4(rgba, width, height, bx * 4, by * 4, block);
      encodeDxt5AlphaBlock(block, out, off);
      encodeColorBlock(block, out, off + 8, false);
      off += 16;
    }
  }
  return out;
}

export function encodeBgra8888(rgba, width, height) {
  const out = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const si = i * 4;
    out[si] = rgba[si + 2];     // B
    out[si + 1] = rgba[si + 1]; // G
    out[si + 2] = rgba[si];     // R
    out[si + 3] = rgba[si + 3]; // A
  }
  return out;
}

export function decodeDxt5(buf, width, height) {
  const bw = Math.max(1, Math.ceil(width / 4));
  const bh = Math.max(1, Math.ceil(height / 4));
  const out = new Uint8Array(width * height * 4);
  const pal = new Uint8Array(12);
  const aPal = new Uint8Array(8);
  let off = 0;

  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      const a0 = buf[off];
      const a1 = buf[off + 1];
      aPal[0] = a0;
      aPal[1] = a1;
      if (a0 > a1) {
        aPal[2] = Math.floor((6 * a0 + 1 * a1) / 7);
        aPal[3] = Math.floor((5 * a0 + 2 * a1) / 7);
        aPal[4] = Math.floor((4 * a0 + 3 * a1) / 7);
        aPal[5] = Math.floor((3 * a0 + 4 * a1) / 7);
        aPal[6] = Math.floor((2 * a0 + 5 * a1) / 7);
        aPal[7] = Math.floor((1 * a0 + 6 * a1) / 7);
      } else {
        aPal[2] = Math.floor((4 * a0 + 1 * a1) / 5);
        aPal[3] = Math.floor((3 * a0 + 2 * a1) / 5);
        aPal[4] = Math.floor((2 * a0 + 3 * a1) / 5);
        aPal[5] = Math.floor((1 * a0 + 4 * a1) / 5);
        aPal[6] = 0;
        aPal[7] = 255;
      }
      let aBits = 0n;
      for (let b = 0; b < 6; b++) aBits |= BigInt(buf[off + 2 + b]) << BigInt(b * 8);

      const c0 = buf.readUInt16LE(off + 8);
      const c1 = buf.readUInt16LE(off + 10);
      const cBits = buf.readUInt32LE(off + 12);
      rgb565To888(c0, pal, 0);
      rgb565To888(c1, pal, 3);
      pal[6] = ((2 * pal[0] + pal[3] + 1) / 3) | 0;
      pal[7] = ((2 * pal[1] + pal[4] + 1) / 3) | 0;
      pal[8] = ((2 * pal[2] + pal[5] + 1) / 3) | 0;
      pal[9] = ((pal[0] + 2 * pal[3] + 1) / 3) | 0;
      pal[10] = ((pal[1] + 2 * pal[4] + 1) / 3) | 0;
      pal[11] = ((pal[2] + 2 * pal[5] + 1) / 3) | 0;

      for (let py = 0; py < 4; py++) {
        const y = by * 4 + py;
        if (y >= height) continue;
        for (let px = 0; px < 4; px++) {
          const x = bx * 4 + px;
          if (x >= width) continue;
          const idx = py * 4 + px;
          const ci = (cBits >>> (idx * 2)) & 3;
          const ai = Number((aBits >> BigInt(idx * 3)) & 7n);
          const di = (y * width + x) * 4;
          out[di] = pal[ci * 3];
          out[di + 1] = pal[ci * 3 + 1];
          out[di + 2] = pal[ci * 3 + 2];
          out[di + 3] = aPal[ai];
        }
      }
      off += 16;
    }
  }
  return out;
}

export function decodeDxt1(buf, width, height) {
  const bw = Math.max(1, Math.ceil(width / 4));
  const bh = Math.max(1, Math.ceil(height / 4));
  const out = new Uint8Array(width * height * 4);
  const pal = new Uint8Array(16);
  let off = 0;

  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      const c0 = buf.readUInt16LE(off);
      const c1 = buf.readUInt16LE(off + 2);
      const cBits = buf.readUInt32LE(off + 4);
      rgb565To888(c0, pal, 0); pal[3] = 255;
      rgb565To888(c1, pal, 4); pal[7] = 255;
      if (c0 > c1) {
        pal[8] = ((2 * pal[0] + pal[4] + 1) / 3) | 0;
        pal[9] = ((2 * pal[1] + pal[5] + 1) / 3) | 0;
        pal[10] = ((2 * pal[2] + pal[6] + 1) / 3) | 0;
        pal[11] = 255;
        pal[12] = ((pal[0] + 2 * pal[4] + 1) / 3) | 0;
        pal[13] = ((pal[1] + 2 * pal[5] + 1) / 3) | 0;
        pal[14] = ((pal[2] + 2 * pal[6] + 1) / 3) | 0;
        pal[15] = 255;
      } else {
        pal[8] = (pal[0] + pal[4]) >> 1;
        pal[9] = (pal[1] + pal[5]) >> 1;
        pal[10] = (pal[2] + pal[6]) >> 1;
        pal[11] = 255;
        pal[12] = 0; pal[13] = 0; pal[14] = 0; pal[15] = 0;
      }
      for (let py = 0; py < 4; py++) {
        const y = by * 4 + py;
        if (y >= height) continue;
        for (let px = 0; px < 4; px++) {
          const x = bx * 4 + px;
          if (x >= width) continue;
          const ci = (cBits >>> ((py * 4 + px) * 2)) & 3;
          const di = (y * width + x) * 4;
          out[di] = pal[ci * 4];
          out[di + 1] = pal[ci * 4 + 1];
          out[di + 2] = pal[ci * 4 + 2];
          out[di + 3] = pal[ci * 4 + 3];
        }
      }
      off += 8;
    }
  }
  return out;
}

export function encodePixelFormat(format, rgba, width, height) {
  const f = String(format).toUpperCase();
  if (f === 'DXT5') return encodeDxt5(rgba, width, height);
  if (f === 'DXT1') return encodeDxt1(rgba, width, height);
  if (f === 'DXT3') return encodeDxt3(rgba, width, height);
  if (f === 'A8R8G8B8' || f === 'ARGB8888' || f === 'BGRA8888') return encodeBgra8888(rgba, width, height);
  throw new Error(`Unsupported texture encoding format: ${format}`);
}

export function computeRgbaRmse(a, b) {
  if (a.length !== b.length) return Infinity;
  let sum = 0;
  let count = 0;
  for (let i = 0; i < a.length; i += 4) {
    const da = a[i + 3] - b[i + 3];
    sum += da * da;
    count++;
    if (a[i + 3] > 0 || b[i + 3] > 0) {
      const dr = a[i] - b[i];
      const dg = a[i + 1] - b[i + 1];
      const db = a[i + 2] - b[i + 2];
      sum += dr * dr + dg * dg + db * db;
      count += 3;
    }
  }
  return count > 0 ? Math.sqrt(sum / count) : 0;
}

// ============================================================================
// 5. DDS & RX3 Binary Injectors
// ============================================================================

export function parseDdsHeader(buf) {
  if (buf.length < 128 || buf.subarray(0, 4).toString('ascii') !== 'DDS ') {
    throw new Error('Invalid DDS magic');
  }
  const height = buf.readUInt32LE(12);
  const width = buf.readUInt32LE(16);
  const pitchOrLinearSize = buf.readUInt32LE(20);
  const mipMapCount = buf.readUInt32LE(28);
  const pfFlags = buf.readUInt32LE(80);
  const fourCC = buf.subarray(84, 88).toString('ascii');
  const rgbBitCount = buf.readUInt32LE(88);
  const rMask = buf.readUInt32LE(92);
  const gMask = buf.readUInt32LE(96);
  const bMask = buf.readUInt32LE(100);
  const aMask = buf.readUInt32LE(104);

  let format = 'UNKNOWN';
  if (pfFlags & 0x4) {
    format = fourCC;
  } else if ((pfFlags & 0x40) && rgbBitCount === 32) {
    format = 'A8R8G8B8';
  }
  return { width, height, pitchOrLinearSize, mipMapCount, pfFlags, fourCC, rgbBitCount, rMask, gMask, bMask, aMask, format };
}

export function injectPngIntoDds(origDdsBuf, pngObj) {
  const hdr = parseDdsHeader(origDdsBuf);
  if (pngObj.width !== hdr.width || pngObj.height !== hdr.height) {
    throw new Error(`DDS dimension mismatch: PNG is ${pngObj.width}x${pngObj.height}, DDS expects ${hdr.width}x${hdr.height}`);
  }
  const mipCount = Math.max(1, hdr.mipMapCount);
  const mips = buildMipChain(pngObj.data, pngObj.width, pngObj.height, mipCount);
  const parts = [Buffer.from(origDdsBuf.subarray(0, 128))];
  let encodedTotal = 0;

  for (let m = 0; m < mips.length; m++) {
    const lvl = mips[m];
    const encoded = encodePixelFormat(hdr.format, lvl.data, lvl.width, lvl.height);
    parts.push(encoded);
    encodedTotal += encoded.length;
  }

  const expectedPayload = origDdsBuf.length - 128;
  if (encodedTotal !== expectedPayload) {
    throw new Error(
      `DDS payload size mismatch for ${hdr.width}x${hdr.height} ${hdr.format} mips=${mipCount}: encoded=${encodedTotal}, orig=${expectedPayload}`,
    );
  }

  const out = Buffer.concat(parts);
  let rmse = null;
  if (hdr.format === 'DXT5') {
    const rt = decodeDxt5(out.subarray(128, 128 + encodeDxt5(mips[0].data, mips[0].width, mips[0].height).length), hdr.width, hdr.height);
    rmse = Number(computeRgbaRmse(pngObj.data, rt).toFixed(2));
  } else if (hdr.format === 'DXT1') {
    const rt = decodeDxt1(out.subarray(128), hdr.width, hdr.height);
    rmse = Number(computeRgbaRmse(pngObj.data, rt).toFixed(2));
  } else if (hdr.format === 'A8R8G8B8') {
    rmse = 0;
  }
  return { buffer: out, width: hdr.width, height: hdr.height, format: hdr.format, mipCount, rmse };
}

const RX3_IMAGE_TYPES = {
  0: 'DXT1',
  1: 'DXT3',
  2: 'DXT5',
  3: 'A8R8G8B8',
};

export function parseRx3(buf) {
  const magic = buf.subarray(0, 4).toString('ascii');
  if (magic !== 'RX3l' && magic !== 'RX3b') {
    throw new Error(`Invalid RX3 magic: ${JSON.stringify(magic)}`);
  }
  const le = magic === 'RX3l';
  const rU32 = (o) => (le ? buf.readUInt32LE(o) : buf.readUInt32BE(o));
  const rU16 = (o) => (le ? buf.readUInt16LE(o) : buf.readUInt16BE(o));

  const version = rU32(4);
  const fileSize = rU32(8);
  const numSections = rU32(12);
  const sections = [];
  const textures = [];
  let texIdx = 0;

  for (let i = 0; i < numSections; i++) {
    const so = 16 + i * 16;
    const sig = rU32(so);
    const offset = rU32(so + 4);
    const size = rU32(so + 8);
    sections.push({ index: i, sig, offset, size });

    // Texture section signature in FIFA 16 RX3
    if (sig === 0x7a0b60da) {
      const tFileSize = rU32(offset);
      const imageType = buf[offset + 5];
      const width = rU16(offset + 8);
      const height = rU16(offset + 10);
      const nMipMaps = rU16(offset + 14);
      textures.push({
        textureIndex: texIdx++,
        sectionIndex: i,
        offset,
        size,
        fileSize: tFileSize,
        imageType,
        format: RX3_IMAGE_TYPES[imageType] || `UNKNOWN_${imageType}`,
        width,
        height,
        nMipMaps,
      });
    }
  }
  return { magic, le, version, fileSize, numSections, sections, textures };
}

export function injectPngIntoRx3(origRx3Buf, textureIndex, pngObj, expectedOffset = null) {
  const parsed = parseRx3(origRx3Buf);
  let tex = parsed.textures.find((t) => t.textureIndex === textureIndex);
  if (!tex && expectedOffset != null) {
    tex = parsed.textures.find((t) => t.offset === expectedOffset);
  }
  if (!tex) {
    throw new Error(`RX3 textureIndex=${textureIndex} not found (total textures: ${parsed.textures.length})`);
  }
  if (pngObj.width !== tex.width || pngObj.height !== tex.height) {
    throw new Error(`RX3[${tex.textureIndex}] dimension mismatch: PNG is ${pngObj.width}x${pngObj.height}, RX3 expects ${tex.width}x${tex.height}`);
  }
  if (!RX3_IMAGE_TYPES[tex.imageType]) {
    throw new Error(`RX3[${tex.textureIndex}] unsupported imageType=${tex.imageType}`);
  }

  const out = Buffer.from(origRx3Buf);
  const rU32 = (o) => (parsed.le ? out.readUInt32LE(o) : out.readUInt32BE(o));
  const mips = buildMipChain(pngObj.data, pngObj.width, pngObj.height, Math.max(1, tex.nMipMaps));

  let cur = tex.offset + 16; // right after 16-byte Rx3ImageHeader
  const sectionEnd = tex.offset + tex.size;
  let mip0Buf = null;

  for (let m = 0; m < mips.length; m++) {
    if (cur + 16 > sectionEnd) {
      throw new Error(`RX3[${tex.textureIndex}] mip ${m} header exceeds section end`);
    }
    const stride = rU32(cur);
    const blockRows = rU32(cur + 4);
    const mipDataSize = rU32(cur + 8);
    cur += 16;

    const lvl = mips[m];
    const encoded = encodePixelFormat(tex.format, lvl.data, lvl.width, lvl.height);
    if (encoded.length > mipDataSize) {
      throw new Error(
        `RX3[${tex.textureIndex}] mip ${m} (${lvl.width}x${lvl.height} ${tex.format}) encoded=${encoded.length} > slot=${mipDataSize} (stride=${stride}, rows=${blockRows})`,
      );
    }
    if (cur + mipDataSize > sectionEnd) {
      throw new Error(`RX3[${tex.textureIndex}] mip ${m} data exceeds section end`);
    }
    // Zero any trailing alignment bytes inside the mip slot, then copy encoded bytes
    out.fill(0, cur, cur + mipDataSize);
    encoded.copy(out, cur);
    if (m === 0) mip0Buf = encoded;
    cur += mipDataSize;
  }

  let rmse = null;
  if (mip0Buf && tex.format === 'DXT5') {
    rmse = Number(computeRgbaRmse(pngObj.data, decodeDxt5(mip0Buf, tex.width, tex.height)).toFixed(2));
  } else if (mip0Buf && tex.format === 'DXT1') {
    rmse = Number(computeRgbaRmse(pngObj.data, decodeDxt1(mip0Buf, tex.width, tex.height)).toFixed(2));
  } else if (mip0Buf && tex.format === 'A8R8G8B8') {
    rmse = 0;
  }
  return {
    buffer: out,
    textureIndex: tex.textureIndex,
    offset: tex.offset,
    width: tex.width,
    height: tex.height,
    format: tex.format,
    mipCount: mips.length,
    rmse,
  };
}

// ============================================================================
// 6. Chunkzip v1 / v2 & BIGF / BIG4 Archive Codec
// ============================================================================

export function isChunkzip(buf) {
  return buf.length >= 24 && buf.subarray(0, 8).toString('ascii') === 'chunkzip';
}

export function decodeChunkzip(buf) {
  if (!isChunkzip(buf)) {
    return { compressed: false, version: 0, chunkSize: 0, align: 0, data: buf };
  }
  const version = buf.readUInt32BE(8);
  const uncompSize = buf.readUInt32BE(12);
  const chunkSize = buf.readUInt32BE(16);
  const numChunks = buf.readUInt32BE(20);
  const align = version >= 2 ? buf.readUInt32BE(24) : 1;
  let pos = version >= 2 ? 32 : 24;
  const parts = [];

  for (let c = 0; c < numChunks; c++) {
    if (version >= 2 && align > 1) {
      const payloadPos = alignUp(pos + 8, align);
      pos = payloadPos - 8;
    }
    if (pos + 8 > buf.length) throw new Error(`Truncated chunkzip header at chunk ${c}`);
    const cSize = buf.readUInt32BE(pos);
    const cFlag = buf.readUInt32BE(pos + 4);
    pos += 8;
    if (pos + cSize > buf.length) throw new Error(`Truncated chunkzip payload at chunk ${c}`);
    const payload = buf.subarray(pos, pos + cSize);
    const dec = cFlag === 1 ? zlib.inflateRawSync(payload) : Buffer.from(payload);
    parts.push(dec);
    pos += cSize;
  }

  const out = Buffer.concat(parts);
  if (out.length !== uncompSize) {
    throw new Error(`Chunkzip size mismatch: decoded ${out.length}, header declared ${uncompSize}`);
  }
  return { compressed: true, version, chunkSize, align, numChunks, data: out };
}

export function encodeChunkzip2(uncompBuf, chunkSize = 0x2d000, align = 16) {
  const numChunks = Math.max(1, Math.ceil(uncompBuf.length / chunkSize));
  const header = Buffer.alloc(32);
  header.write('chunkzip', 0, 'ascii');
  header.writeUInt32BE(2, 8);
  header.writeUInt32BE(uncompBuf.length, 12);
  header.writeUInt32BE(chunkSize, 16);
  header.writeUInt32BE(numChunks, 20);
  header.writeUInt32BE(align, 24);
  header.writeUInt32BE(0, 28);

  const outParts = [header];
  let curPos = 32;
  for (let c = 0; c < numChunks; c++) {
    const start = c * chunkSize;
    const end = Math.min(start + chunkSize, uncompBuf.length);
    const slice = uncompBuf.subarray(start, end);
    const deflated = zlib.deflateRawSync(slice, { level: 6 });
    const useCompressed = deflated.length < slice.length;
    const payload = useCompressed ? deflated : slice;

    if (align > 1) {
      const payloadPos = alignUp(curPos + 8, align);
      const padLen = payloadPos - 8 - curPos;
      if (padLen > 0) {
        outParts.push(Buffer.alloc(padLen));
        curPos += padLen;
      }
    }
    const cHdr = Buffer.alloc(8);
    cHdr.writeUInt32BE(payload.length, 0);
    cHdr.writeUInt32BE(useCompressed ? 1 : 0, 4);
    outParts.push(cHdr, payload);
    curPos += 8 + payload.length;
  }
  return Buffer.concat(outParts);
}

export function encodeChunkzip1(uncompBuf, chunkSize = 0x20000) {
  const numChunks = Math.max(1, Math.ceil(uncompBuf.length / chunkSize));
  const header = Buffer.alloc(24);
  header.write('chunkzip', 0, 'ascii');
  header.writeUInt32BE(1, 8);
  header.writeUInt32BE(uncompBuf.length, 12);
  header.writeUInt32BE(chunkSize, 16);
  header.writeUInt32BE(numChunks, 20);

  const outParts = [header];
  for (let c = 0; c < numChunks; c++) {
    const slice = uncompBuf.subarray(c * chunkSize, Math.min((c + 1) * chunkSize, uncompBuf.length));
    const deflated = zlib.deflateRawSync(slice, { level: 6 });
    const useCompressed = deflated.length < slice.length;
    const payload = useCompressed ? deflated : slice;
    const cHdr = Buffer.alloc(8);
    cHdr.writeUInt32BE(payload.length, 0);
    cHdr.writeUInt32BE(useCompressed ? 1 : 0, 4);
    outParts.push(cHdr, payload);
  }
  return Buffer.concat(outParts);
}

export function isBigArchive(buf) {
  if (buf.length < 16) return false;
  const m = buf.subarray(0, 4).toString('ascii');
  return m === 'BIGF' || m === 'BIG4';
}

export function parseBigArchive(buf) {
  if (!isBigArchive(buf)) {
    throw new Error(`Not a BIGF/BIG4 archive (magic=${JSON.stringify(buf.subarray(0, 4).toString('ascii'))})`);
  }
  const magic = buf.subarray(0, 4).toString('ascii');
  const declaredFileSize = buf.readUInt32LE(4);
  const numFiles = buf.readUInt32BE(8);
  const headerSize = buf.readUInt32BE(12);

  let pos = 16;
  const entries = [];
  for (let i = 0; i < numFiles; i++) {
    const offset = buf.readUInt32BE(pos);
    const size = buf.readUInt32BE(pos + 4);
    pos += 8;
    const zero = buf.indexOf(0, pos);
    if (zero < 0) throw new Error(`Unterminated BIG entry name at index ${i}`);
    const name = buf.subarray(pos, zero).toString('ascii');
    pos = zero + 1;
    entries.push({
      index: i,
      name,
      offset,
      size,
      data: Buffer.from(buf.subarray(offset, offset + size)),
    });
  }

  // Preserve EA header footer bytes (e.g. L286\x15\x05\x00\x00) between end of names and headerSize
  const headerFooter = headerSize > pos ? Buffer.from(buf.subarray(pos, headerSize)) : Buffer.alloc(0);

  // Detect alignment from non-zero offsets (64 for BIGF UI overlays, 32/64 for BIG4)
  let alignment = 64;
  for (const cand of [64, 32, 16, 4, 1]) {
    if (entries.every((e) => e.offset % cand === 0)) {
      alignment = cand;
      break;
    }
  }

  // Preserve optional trailing bytes after declaredFileSize (e.g. EA 16-byte watermark on BIGF)
  const trailingFooter = declaredFileSize < buf.length && declaredFileSize > headerSize
    ? Buffer.from(buf.subarray(declaredFileSize))
    : Buffer.alloc(0);

  return { magic, declaredFileSize, numFiles, headerSize, headerFooter, alignment, trailingFooter, entries };
}

export function repackBigArchive(parsed) {
  const { magic, headerFooter, alignment, trailingFooter, entries } = parsed;

  // Build directory table first (offsets filled in once data positions are calculated)
  let dirLen = 16;
  for (const e of entries) {
    dirLen += 8 + Buffer.byteLength(e.name, 'ascii') + 1;
  }
  const headerSize = dirLen + headerFooter.length;
  const firstDataOffset = alignUp(headerSize, alignment);

  const offsets = new Array(entries.length);
  let curPos = firstDataOffset;
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    curPos = alignUp(curPos, alignment);
    offsets[i] = curPos;
    curPos += e.data.length;
  }

  // EA BIGF pads file body to 4-byte boundary before trailing 16-byte watermark (matching original 917350 -> 917352)
  const bodyEnd = trailingFooter.length > 0 ? alignUp(curPos, 4) : curPos;
  const totalSize = bodyEnd + trailingFooter.length;
  const out = Buffer.alloc(totalSize);

  out.write(magic, 0, 'ascii');
  out.writeUInt32LE(bodyEnd, 4);
  out.writeUInt32BE(entries.length, 8);
  out.writeUInt32BE(headerSize, 12);

  let pos = 16;
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    out.writeUInt32BE(offsets[i], pos);
    out.writeUInt32BE(e.data.length, pos + 4);
    pos += 8;
    out.write(e.name, pos, 'ascii');
    pos += Buffer.byteLength(e.name, 'ascii');
    out[pos++] = 0;
  }
  if (headerFooter.length > 0) {
    headerFooter.copy(out, pos);
  }
  for (let i = 0; i < entries.length; i++) {
    if (entries[i].data.length > 0) {
      entries[i].data.copy(out, offsets[i]);
    }
  }
  if (trailingFooter.length > 0) {
    trailingFooter.copy(out, bodyEnd);
  }
  return out;
}

// ============================================================================
// 7. Read-Only Directory Indexer for Top-Level FIFA 16 .big Archives
// ============================================================================

export function readBigDirectoryNames(bigFilePath) {
  const fd = fs.openSync(bigFilePath, 'r');
  try {
    const peek = Buffer.alloc(16);
    fs.readSync(fd, peek, 0, 16, 0);
    const magic = peek.subarray(0, 4).toString('ascii');
    if (magic !== 'BIG4' && magic !== 'BIGF') {
      throw new Error(`${bigFilePath} is not BIG4/BIGF (${magic})`);
    }
    const numFiles = peek.readUInt32BE(8);
    const headerSize = peek.readUInt32BE(12);
    const dirBuf = Buffer.alloc(headerSize);
    fs.readSync(fd, dirBuf, 0, headerSize, 0);

    let pos = 16;
    const map = new Map();
    const list = [];
    for (let i = 0; i < numFiles; i++) {
      const offset = dirBuf.readUInt32BE(pos);
      const size = dirBuf.readUInt32BE(pos + 4);
      pos += 8;
      const zero = dirBuf.indexOf(0, pos);
      const name = dirBuf.subarray(pos, zero).toString('ascii');
      pos = zero + 1;
      const norm = normalizeGamePath(name);
      const entry = { index: i, offset, size, name: norm };
      map.set(norm.toLowerCase(), entry);
      list.push(entry);
    }
    return { magic, numFiles, headerSize, map, list };
  } finally {
    fs.closeSync(fd);
  }
}

export function extractRawFromTopBig(bigFilePath, relGamePath) {
  const dir = readBigDirectoryNames(bigFilePath);
  const entry = dir.map.get(normalizeGamePath(relGamePath).toLowerCase());
  if (!entry) return null;
  const fd = fs.openSync(bigFilePath, 'r');
  try {
    const out = Buffer.alloc(entry.size);
    fs.readSync(fd, out, 0, entry.size, entry.offset);
    return { entry, raw: out };
  } finally {
    fs.closeSync(fd);
  }
}

// ============================================================================
// 8. Safe .bh Backup & External-File Registration (with Read-Back Verification)
// ============================================================================

export function parseBhFile(buf) {
  if (buf.length < 16 || buf.subarray(0, 4).toString('ascii') !== 'ViV4') {
    throw new Error('Invalid BH magic (expected ViV4)');
  }
  const fileSizeLE = buf.readUInt32LE(4);
  const numFiles = buf.readUInt32BE(8);
  const fileSizeBE = buf.readUInt32BE(12);
  if (16 + numFiles * 20 !== buf.length) {
    throw new Error(`BH size mismatch: length=${buf.length}, expected 16 + ${numFiles}*20 = ${16 + numFiles * 20}`);
  }
  const entries = new Array(numFiles);
  for (let i = 0; i < numFiles; i++) {
    const off = 16 + i * 20;
    entries[i] = {
      index: i,
      start: buf.readUInt32BE(off),
      size: buf.readUInt32BE(off + 4),
      uncompSize: buf.readUInt32BE(off + 8),
      hash: buf.readBigUInt64BE(off + 12),
    };
  }
  return { fileSizeLE, fileSizeBE, numFiles, entries };
}

export function locateArchiveForPaths(fifaDir, relPaths) {
  const bhFiles = fs
    .readdirSync(fifaDir)
    .filter((f) => f.toLowerCase().endsWith('.bh'))
    .sort();

  const remaining = new Set(relPaths.map((p) => normalizeGamePath(p).toLowerCase()));
  const byArchive = new Map(); // bhName -> { bhPath, bigPath, matches: [{ relPath, index, offset, size }] }

  // Prioritize data_front_end.bh first since UI overlays live there
  bhFiles.sort((a, b) => {
    const prio = (n) => (n === 'data_front_end.bh' ? 0 : n.startsWith('data_graphic') ? 1 : n === 'data_patch.bh' ? 2 : 3);
    return prio(a) - prio(b) || a.localeCompare(b);
  });

  for (const bhName of bhFiles) {
    if (remaining.size === 0) break;
    const bigName = bhName.replace(/\.bh$/i, '.big');
    const bigPath = path.join(fifaDir, bigName);
    const bhPath = path.join(fifaDir, bhName);
    if (!fs.existsSync(bigPath)) continue;

    let dir;
    try {
      dir = readBigDirectoryNames(bigPath);
    } catch {
      continue;
    }

    for (const relLower of [...remaining]) {
      const hit = dir.map.get(relLower);
      if (hit) {
        if (!byArchive.has(bhName)) {
          byArchive.set(bhName, { bhName, bhPath, bigName, bigPath, numFiles: dir.numFiles, matches: [] });
        }
        byArchive.get(bhName).matches.push(hit);
        remaining.delete(relLower);
      }
    }
  }

  return { byArchive, unresolved: [...remaining] };
}

export function registerLooseFilesInBh(fifaDir, relPaths, backupDir) {
  fs.mkdirSync(backupDir, { recursive: true });
  const { byArchive, unresolved } = locateArchiveForPaths(fifaDir, relPaths);
  const results = [];

  for (const [bhName, info] of byArchive.entries()) {
    // CRITICAL SAFETY RULE 1: Backup untouched original .bh BEFORE modifying! NEVER overwrite existing backup!
    const backupPath = path.join(backupDir, bhName);
    if (!fs.existsSync(backupPath)) {
      fs.copyFileSync(info.bhPath, backupPath);
    }

    const origBuf = fs.readFileSync(info.bhPath);
    const parsed = parseBhFile(origBuf);
    if (parsed.numFiles !== info.numFiles) {
      throw new Error(`${bhName} entry count (${parsed.numFiles}) != ${info.bigName} (${info.numFiles})`);
    }

    const updated = Buffer.from(origBuf);
    const hiddenIndices = [];
    for (const m of info.matches) {
      const bhEntry = parsed.entries[m.index];
      if (bhEntry.start !== m.offset || bhEntry.size !== m.size) {
        throw new Error(
          `${bhName}[${m.index}] mismatch with ${info.bigName} for ${m.name}: bh=(${bhEntry.start},${bhEntry.size}) vs big=(${m.offset},${m.size})`,
        );
      }
      const expectedHash = computeBhHash(m.name);
      if (bhEntry.hash !== 0n && bhEntry.hash !== expectedHash) {
        throw new Error(
          `${bhName}[${m.index}] unexpected hash 0x${bhEntry.hash.toString(16)} for ${m.name} (expected 0x${expectedHash.toString(16)})`,
        );
      }
      // Mark external by zeroing the 8-byte hash (identical to FifaLibrary.BhFile.Hide())
      const hashOff = 16 + m.index * 20 + 12;
      updated.writeBigUInt64BE(0n, hashOff);
      hiddenIndices.push({ index: m.index, name: m.name, wasAlreadyHidden: bhEntry.hash === 0n });
    }

    // Write updated .bh
    fs.writeFileSync(info.bhPath, updated);

    // Strict read-back verification!
    const verifyBuf = fs.readFileSync(info.bhPath);
    const verifyParsed = parseBhFile(verifyBuf);
    if (verifyBuf.length !== origBuf.length || verifyParsed.numFiles !== parsed.numFiles) {
      throw new Error(`Read-back verification failed: ${bhName} size or entry count changed!`);
    }
    const targetIdxSet = new Set(hiddenIndices.map((h) => h.index));
    let intactOthers = 0;
    for (let i = 0; i < verifyParsed.numFiles; i++) {
      if (targetIdxSet.has(i)) {
        if (verifyParsed.entries[i].hash !== 0n) {
          throw new Error(`Read-back verification failed: ${bhName}[${i}] hash was not zeroed!`);
        }
      } else {
        const off = 16 + i * 20;
        if (Buffer.compare(origBuf.subarray(off, off + 20), verifyBuf.subarray(off, off + 20)) !== 0) {
          throw new Error(`Read-back verification failed: non-target entry ${bhName}[${i}] was mutated!`);
        }
        intactOthers++;
      }
    }

    results.push({
      bhName,
      bhPath: info.bhPath,
      backupPath,
      totalEntries: verifyParsed.numFiles,
      intactOthers,
      hiddenEntries: hiddenIndices,
    });
  }

  return { results, unresolved };
}

// ============================================================================
// 9. Optional Independent Verification via FifaLibrary16.dll (x86 PowerShell)
// ============================================================================

export function verifyWithFifaLibrary16(packedFiles, bhResults) {
  if (!fs.existsSync(FIFA_LIBRARY_DLL) || !fs.existsSync(POWERSHELL_X86)) {
    return { available: false, reason: 'FifaLibrary16.dll or 32-bit PowerShell not found' };
  }
  const tmpScript = path.join(MOD_ROOT, 'mod-output', '.verify-fifalib.ps1');
  const fileSpecs = packedFiles.map((f) => ({
    path: f.livePath || f.modOutputPath,
    innerFiles: f.replacedInnerFiles || [],
    isRx3Standalone: Boolean(f.isRx3Standalone),
  }));
  const bhSpecs = (bhResults || []).map((b) => ({
    bhPath: b.bhPath,
    expectedNFiles: b.totalEntries,
    hiddenIndices: b.hiddenEntries.map((h) => h.index),
  }));

  const psCode = `
$ErrorActionPreference = 'Stop'
[System.Reflection.Assembly]::LoadFrom('${FIFA_LIBRARY_DLL.replace(/'/g, "''")}') | Out-Null
$fileSpecs = '${JSON.stringify(fileSpecs).replace(/'/g, "''")}' | ConvertFrom-Json
$bhSpecs = '${JSON.stringify(bhSpecs).replace(/'/g, "''")}' | ConvertFrom-Json

foreach ($fs in $fileSpecs) {
  $p = $fs.path
  $ff = New-Object FifaLibrary.FifaFile($p, $false)
  $workPath = $p
  $tmpOut = $null
  if ($ff.IsCompressed) {
    $tmpOut = [System.IO.Path]::GetTempFileName()
    $os = [System.IO.File]::Create($tmpOut)
    $ok = $ff.Decompress($os)
    $os.Close()
    if (-not $ok) { throw "FifaLibrary16 failed to decompress $p" }
    $workPath = $tmpOut
  }
  try {
    if ($fs.isRx3Standalone) {
      $rx3 = New-Object FifaLibrary.Rx3File
      if (-not $rx3.Load($workPath)) { throw "FifaLibrary16 failed to load RX3 $p" }
      foreach ($im in $rx3.Images) {
        $bmp = $im.GetBitmap(0)
        if ($null -eq $bmp) { throw "FifaLibrary16 returned null bitmap for RX3 $p" }
        $bmp.Dispose()
      }
      Write-Output "OK_RX3: $p images=$($rx3.Images.Length)"
    } else {
      $big = New-Object FifaLibrary.FifaBigFile($workPath)
      if ($big.NFiles -le 0) { throw "FifaLibrary16 read 0 inner files from $p" }
      foreach ($innerName in $fs.innerFiles) {
        $idx = $big.GetArchivedFileIndex($innerName, $false)
        if ($idx -lt 0) { $idx = $big.GetArchivedFileIndex($innerName, $true) }
        if ($idx -lt 0) { throw "Inner file '$innerName' not found in $p" }
        $inf = $big.GetArchivedFile($idx)
        if ($inf.IsDds()) {
          $dds = New-Object FifaLibrary.DdsFile($inf)
          $bmp = $dds.GetBitmap()
          if ($null -eq $bmp) { throw "FifaLibrary16 DdsFile.GetBitmap() null for $p :: $innerName" }
          $bmp.Dispose()
        } else {
          $rx3 = New-Object FifaLibrary.Rx3File
          if ($rx3.Load($inf)) {
            foreach ($im in $rx3.Images) {
              $bmp = $im.GetBitmap(0)
              if ($null -eq $bmp) { throw "FifaLibrary16 Rx3Image.GetBitmap(0) null for $p :: $innerName" }
              $bmp.Dispose()
            }
          }
        }
      }
      Write-Output "OK_BIG: $p comp=$($ff.CompressionMode) innerFiles=$($big.NFiles) verified=$($fs.innerFiles.Count)"
    }
  } finally {
    if ($tmpOut -and (Test-Path $tmpOut)) { Remove-Item $tmpOut -Force -ErrorAction SilentlyContinue }
  }
}

foreach ($bs in $bhSpecs) {
  $bh = New-Object FifaLibrary.BhFile($bs.bhPath)
  if ($bh.NFiles -ne $bs.expectedNFiles) {
    throw "BH NFiles mismatch for $($bs.bhPath): $($bh.NFiles) != $($bs.expectedNFiles)"
  }
  foreach ($idx in $bs.hiddenIndices) {
    if (-not $bh.IsHidden([int]$idx)) {
      throw "BH entry $idx NOT hidden in $($bs.bhPath)!"
    }
  }
  Write-Output "OK_BH: $($bs.bhPath) nFiles=$($bh.NFiles) hiddenVerified=$($bs.hiddenIndices.Count)"
}
`;
  fs.mkdirSync(path.dirname(tmpScript), { recursive: true });
  fs.writeFileSync(tmpScript, psCode, 'utf8');
  try {
    const out = execFileSync(POWERSHELL_X86, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', tmpScript], {
      encoding: 'utf8',
      timeout: 60000,
    });
    return { available: true, ok: true, output: out.trim().split(/\r?\n/) };
  } finally {
    fs.rmSync(tmpScript, { force: true });
  }
}

// ============================================================================
// 10. Manifest + Textures-Map Loader & End-to-End Pack + Install Pipeline
// ============================================================================

function resolveModPath(p, baseDir = MOD_ROOT) {
  if (!p) return '';
  if (path.isAbsolute(p)) return p;
  const fromBase = path.resolve(baseDir, p);
  if (fs.existsSync(fromBase)) return fromBase;
  const fromMod = path.resolve(MOD_ROOT, p);
  if (fs.existsSync(fromMod)) return fromMod;
  const fromRepo = path.resolve(MOD_ROOT, '..', p);
  if (fs.existsSync(fromRepo)) return fromRepo;
  return fromBase;
}

function loadMappingEntries(manifestPath, texturesMapPath) {
  const manifest = fs.existsSync(manifestPath)
    ? JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
    : null;
  const texMap = JSON.parse(fs.readFileSync(texturesMapPath, 'utf8'));

  // Build manifest lookup index by id / key / previewPng / bigPath+innerFile
  const manifestList = Array.isArray(manifest)
    ? manifest
    : Array.isArray(manifest?.textures)
      ? manifest.textures
      : Array.isArray(manifest?.entries)
        ? manifest.entries
        : Array.isArray(manifest?.targets)
          ? manifest.targets
          : [];

  const byId = new Map();
  const byKey = new Map();
  for (const m of manifestList) {
    if (m.id != null) byId.set(String(m.id), m);
    if (m.key != null) byId.set(String(m.key), m);
    if (m.name != null) byId.set(String(m.name), m);
    const bp = normalizeGamePath(m.bigPath || m.archivePath || m.sourceBig || '');
    const inf = String(m.innerFile ?? m.innerName ?? m.ddsFile ?? m.rx3File ?? '');
    const rxIdx = m.rx3TextureIndex ?? m.textureIndex ?? 0;
    if (bp) byKey.set(`${bp.toLowerCase()}::${inf.toLowerCase()}::${rxIdx}`, m);
  }

  const rawEntries = Array.isArray(texMap)
    ? texMap
    : Array.isArray(texMap?.mappings)
      ? texMap.mappings
      : Array.isArray(texMap?.textures)
        ? texMap.textures
        : Array.isArray(texMap?.entries)
          ? texMap.entries
          : Object.entries(texMap || {}).map(([k, v]) => (typeof v === 'string' ? { id: k, customPng: v } : { id: k, ...v }));

  const resolved = [];
  for (const item of rawEntries) {
    if (item.skip || item.enabled === false) continue;
    const itemBp = normalizeGamePath(item.bigPath || item.archivePath || item.targetBig || '');
    const itemInf = String(item.innerFile ?? item.innerName ?? '');
    const itemRx = item.rx3TextureIndex ?? item.textureIndex ?? 0;
    const ref =
      (item.manifestId != null && byId.get(String(item.manifestId))) ||
      (item.id != null && byId.get(String(item.id))) ||
      (item.targetId != null && byId.get(String(item.targetId))) ||
      (item.name != null && byId.get(String(item.name))) ||
      (itemBp && byKey.get(`${itemBp.toLowerCase()}::${itemInf.toLowerCase()}::${itemRx}`)) ||
      null;

    const cleanItem = Object.fromEntries(Object.entries(item).filter(([, v]) => v !== undefined && v !== null));
    const merged = { ...(ref || {}), ...cleanItem };
    const bigPath = normalizeGamePath(merged.bigPath || merged.archivePath || merged.targetBig || merged.sourceBig || '');
    const innerFile = merged.innerFile != null ? String(merged.innerFile) : (merged.innerName != null ? String(merged.innerName) : '');
    const rx3TextureIndex = merged.rx3TextureIndex ?? merged.textureIndex ?? null;
    const rx3TextureOffset = merged.rx3TextureOffset ?? merged.textureOffset ?? null;
    const customPngRaw = merged.customPng || merged.pngPath || merged.customTexture || merged.file || merged.outputPng || merged.path;
    const customPng = resolveModPath(customPngRaw, path.dirname(texturesMapPath));

    if (!bigPath) {
      throw new Error(`textures-map entry missing bigPath: ${JSON.stringify(item)}`);
    }
    if (!customPng || !fs.existsSync(customPng)) {
      throw new Error(`Custom PNG not found: ${customPngRaw} (resolved: ${customPng})`);
    }
    resolved.push({
      id: merged.id || merged.role || `${bigPath}::${innerFile}`,
      role: merged.role || '',
      bigPath,
      innerFile,
      rx3TextureIndex,
      rx3TextureOffset,
      expectedWidth: merged.width ?? null,
      expectedHeight: merged.height ?? null,
      expectedFormat: merged.format ?? null,
      customPng,
      sourceArchive: merged.sourceArchive || null,
    });
  }
  return resolved;
}

function findOriginalContainerBytes(bigPath, originalsDir, fifaDir) {
  const norm = normalizeGamePath(bigPath);
  // 1. Check originals/<relPath>
  const origCandidate = path.join(originalsDir, norm);
  if (fs.existsSync(origCandidate)) {
    const raw = fs.readFileSync(origCandidate);
    if (isChunkzip(raw)) {
      return { raw, source: origCandidate, originalCompression: 'chunkzip' };
    }
    // If originals/ stored an already-decompressed BIGF/RX3, check top-level FIFA 16 archive to see
    // whether the native game entry was chunkzip v2 (so we re-wrap cleanly in chunkzip v2!).
    const topMeta = inspectTopLevelCompression(fifaDir, norm);
    return { raw, source: origCandidate, originalCompression: topMeta.mode, topChunkSize: topMeta.chunkSize, topAlign: topMeta.align };
  }

  // 2. Fallback: extract read-only directly from FIFA 16 top-level .big archive & save untouched to originals/
  const { byArchive } = locateArchiveForPaths(fifaDir, [norm]);
  for (const info of byArchive.values()) {
    const extracted = extractRawFromTopBig(info.bigPath, norm);
    if (extracted) {
      fs.mkdirSync(path.dirname(origCandidate), { recursive: true });
      fs.writeFileSync(origCandidate, extracted.raw);
      return { raw: extracted.raw, source: `${info.bigName} -> ${origCandidate}`, originalCompression: isChunkzip(extracted.raw) ? 'chunkzip' : 'none' };
    }
  }
  throw new Error(`Original asset not found in originals/ or FIFA 16 archives: ${norm}`);
}

function inspectTopLevelCompression(fifaDir, normPath) {
  if (!fs.existsSync(fifaDir)) return { mode: 'chunkzip2', chunkSize: 0x2d000, align: 16 };
  const { byArchive } = locateArchiveForPaths(fifaDir, [normPath]);
  for (const info of byArchive.values()) {
    const ex = extractRawFromTopBig(info.bigPath, normPath);
    if (ex && isChunkzip(ex.raw)) {
      const version = ex.raw.readUInt32BE(8);
      const chunkSize = ex.raw.readUInt32BE(16);
      const align = version >= 2 ? ex.raw.readUInt32BE(24) : 1;
      return { mode: version >= 2 ? 'chunkzip2' : 'chunkzip1', chunkSize, align };
    }
    if (ex) return { mode: 'none', chunkSize: 0, align: 1 };
  }
  return { mode: 'none', chunkSize: 0, align: 1 };
}

export function packSingleContainer({ bigPath, items, originalsDir, modOutputDir, fifaDir, installLive }) {
  const normBigPath = normalizeGamePath(bigPath);
  const origInfo = findOriginalContainerBytes(normBigPath, originalsDir, fifaDir);

  let compMeta = { compressed: false, version: 0, chunkSize: 0x2d000, align: 16 };
  let workBuf = origInfo.raw;
  if (isChunkzip(workBuf)) {
    const dec = decodeChunkzip(workBuf);
    compMeta = { compressed: true, version: dec.version, chunkSize: dec.chunkSize, align: dec.align };
    workBuf = dec.data;
  } else if (origInfo.originalCompression === 'chunkzip2') {
    compMeta = { compressed: true, version: 2, chunkSize: origInfo.topChunkSize || 0x2d000, align: origInfo.topAlign || 16 };
  } else if (origInfo.originalCompression === 'chunkzip1') {
    compMeta = { compressed: true, version: 1, chunkSize: origInfo.topChunkSize || 0x20000, align: 1 };
  }

  const textureReports = [];
  const replacedInnerFiles = new Set();
  let finalUncompBuf;
  let isRx3Standalone = false;

  if (isBigArchive(workBuf)) {
    const parsedBig = parseBigArchive(workBuf);
    for (const item of items) {
      const pngObj = decodePng(fs.readFileSync(item.customPng));
      const targetName = String(item.innerFile);
      const entry = parsedBig.entries.find(
        (e) => e.name === targetName || e.name.toLowerCase() === targetName.toLowerCase(),
      );
      if (!entry) {
        throw new Error(`Inner file "${targetName}" not found inside ${normBigPath}`);
      }

      const magic4 = entry.data.subarray(0, 4).toString('ascii');
      if (magic4 === 'DDS ') {
        const res = injectPngIntoDds(entry.data, pngObj);
        entry.data = res.buffer;
        replacedInnerFiles.add(entry.name);
        textureReports.push({
          id: item.id,
          role: item.role,
          innerFile: entry.name,
          kind: 'DDS',
          width: res.width,
          height: res.height,
          format: res.format,
          mipCount: res.mipCount,
          rmse: res.rmse,
          customPng: item.customPng,
        });
      } else if (magic4 === 'RX3l' || magic4 === 'RX3b') {
        const idx = item.rx3TextureIndex ?? 0;
        const res = injectPngIntoRx3(entry.data, idx, pngObj, item.rx3TextureOffset);
        entry.data = res.buffer;
        replacedInnerFiles.add(entry.name);
        textureReports.push({
          id: item.id,
          role: item.role,
          innerFile: entry.name,
          kind: 'RX3',
          rx3TextureIndex: res.textureIndex,
          width: res.width,
          height: res.height,
          format: res.format,
          mipCount: res.mipCount,
          rmse: res.rmse,
          customPng: item.customPng,
        });
      } else {
        throw new Error(`Inner file "${entry.name}" in ${normBigPath} has unsupported magic ${JSON.stringify(magic4)}`);
      }
    }
    finalUncompBuf = repackBigArchive(parsedBig);
  } else if (workBuf.subarray(0, 4).toString('ascii') === 'RX3l' || workBuf.subarray(0, 4).toString('ascii') === 'RX3b') {
    isRx3Standalone = true;
    let rx3Buf = workBuf;
    for (const item of items) {
      const pngObj = decodePng(fs.readFileSync(item.customPng));
      const idx = item.rx3TextureIndex ?? 0;
      const res = injectPngIntoRx3(rx3Buf, idx, pngObj, item.rx3TextureOffset);
      rx3Buf = res.buffer;
      textureReports.push({
        id: item.id,
        role: item.role,
        innerFile: '(standalone RX3)',
        kind: 'RX3',
        rx3TextureIndex: res.textureIndex,
        width: res.width,
        height: res.height,
        format: res.format,
        mipCount: res.mipCount,
        rmse: res.rmse,
        customPng: item.customPng,
      });
    }
    finalUncompBuf = rx3Buf;
  } else if (workBuf.subarray(0, 4).toString('ascii') === 'DDS ') {
    let ddsBuf = workBuf;
    for (const item of items) {
      const pngObj = decodePng(fs.readFileSync(item.customPng));
      const res = injectPngIntoDds(ddsBuf, pngObj);
      ddsBuf = res.buffer;
      textureReports.push({
        id: item.id,
        role: item.role,
        innerFile: '(standalone DDS)',
        kind: 'DDS',
        width: res.width,
        height: res.height,
        format: res.format,
        mipCount: res.mipCount,
        rmse: res.rmse,
        customPng: item.customPng,
      });
    }
    finalUncompBuf = ddsBuf;
  } else {
    throw new Error(`Unsupported container format for ${normBigPath}`);
  }

  // Re-wrap in exact original compression envelope
  let finalOutBuf;
  let compressionLabel = 'none';
  if (compMeta.compressed && compMeta.version >= 2) {
    finalOutBuf = encodeChunkzip2(finalUncompBuf, compMeta.chunkSize || 0x2d000, compMeta.align || 16);
    compressionLabel = 'chunkzip2';
  } else if (compMeta.compressed && compMeta.version === 1) {
    finalOutBuf = encodeChunkzip1(finalUncompBuf, compMeta.chunkSize || 0x20000);
    compressionLabel = 'chunkzip1';
  } else {
    finalOutBuf = finalUncompBuf;
  }

  // Self-verify round-trip in Node.js before writing to disk!
  const rtCheck = isChunkzip(finalOutBuf) ? decodeChunkzip(finalOutBuf).data : finalOutBuf;
  if (Buffer.compare(rtCheck, finalUncompBuf) !== 0) {
    throw new Error(`Self-check chunkzip round-trip mismatch for ${normBigPath}`);
  }
  if (!isRx3Standalone && isBigArchive(rtCheck)) {
    const rtBig = parseBigArchive(rtCheck);
    if (rtBig.numFiles <= 0) throw new Error(`Self-check BIG parse returned 0 entries for ${normBigPath}`);
  }

  // Write standalone backup copy into fifa16-broadcast-mod/mod-output/<relPath>
  const modOutputPath = path.join(modOutputDir, normBigPath);
  fs.mkdirSync(path.dirname(modOutputPath), { recursive: true });
  fs.writeFileSync(modOutputPath, finalOutBuf);

  // Write live loose copy into D:\OnlineCareer\FIFA 16\<relPath>
  let livePath = null;
  if (installLive) {
    livePath = path.join(fifaDir, normBigPath);
    fs.mkdirSync(path.dirname(livePath), { recursive: true });
    fs.writeFileSync(livePath, finalOutBuf);
  }

  return {
    relPath: normBigPath,
    modOutputPath,
    livePath,
    compression: compressionLabel,
    uncompressedSize: finalUncompBuf.length,
    finalSize: finalOutBuf.length,
    sha256: sha256Hex(finalOutBuf),
    isRx3Standalone,
    replacedInnerFiles: [...replacedInnerFiles],
    textures: textureReports,
  };
}

export function runPackAndInstall({
  modRoot = MOD_ROOT,
  fifaDir = DEFAULT_FIFA16_DIR,
  manifestPath = path.join(modRoot, 'manifest.json'),
  texturesMapPath = path.join(modRoot, 'custom-textures', 'textures-map.json'),
  installLive = true,
  verifyFifaLib = true,
} = {}) {
  const originalsDir = path.join(modRoot, 'originals');
  const bhBackupDir = path.join(originalsDir, 'bh-backup');
  const modOutputDir = path.join(modRoot, 'mod-output');

  const mappings = loadMappingEntries(manifestPath, texturesMapPath);
  if (mappings.length === 0) {
    throw new Error('No texture mappings found in textures-map.json');
  }

  // Group mappings by target container file (bigPath)
  const grouped = new Map();
  for (const m of mappings) {
    const key = m.bigPath.toLowerCase();
    if (!grouped.has(key)) grouped.set(key, { bigPath: m.bigPath, items: [] });
    grouped.get(key).items.push(m);
  }

  const packedFiles = [];
  for (const group of grouped.values()) {
    const res = packSingleContainer({
      bigPath: group.bigPath,
      items: group.items,
      originalsDir,
      modOutputDir,
      fifaDir,
      installLive,
    });
    packedFiles.push(res);
  }

  // Register loose files in affected .bh files (with backup first!)
  let bhRegistration = null;
  if (installLive) {
    bhRegistration = registerLooseFilesInBh(
      fifaDir,
      packedFiles.map((f) => f.relPath),
      bhBackupDir,
    );
    if (bhRegistration.unresolved.length > 0) {
      throw new Error(`Could not locate .bh entries for: ${bhRegistration.unresolved.join(', ')}`);
    }
  }

  // Independent FifaLibrary16.dll verification!
  let fifaLibVerification = { available: false };
  if (verifyFifaLib) {
    fifaLibVerification = verifyWithFifaLibrary16(packedFiles, bhRegistration?.results || []);
  }

  // Persist installed-files manifest inside mod-output/ for Install-Mod.ps1 & Uninstall-Mod.ps1
  const installManifest = {
    generatedAt: new Date().toISOString(),
    fifaDir,
    files: packedFiles.map((f) => ({
      relPath: f.relPath,
      compression: f.compression,
      uncompressedSize: f.uncompressedSize,
      finalSize: f.finalSize,
      sha256: f.sha256,
      replacedCount: f.textures.length,
      textures: f.textures.map((t) => ({
        id: t.id,
        role: t.role,
        innerFile: t.innerFile,
        kind: t.kind,
        width: t.width,
        height: t.height,
        format: t.format,
        mipCount: t.mipCount,
        rmse: t.rmse,
      })),
    })),
    bhFiles: (bhRegistration?.results || []).map((b) => ({
      bhName: b.bhName,
      totalEntries: b.totalEntries,
      hiddenEntries: b.hiddenEntries,
    })),
    fifaLibVerified: Boolean(fifaLibVerification.ok),
  };
  fs.mkdirSync(modOutputDir, { recursive: true });
  fs.writeFileSync(path.join(modOutputDir, 'installed-files.json'), JSON.stringify(installManifest, null, 2), 'utf8');

  return { packedFiles, bhRegistration, fifaLibVerification, installManifest };
}

// ============================================================================
// CLI Entrypoint
// ============================================================================

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const args = process.argv.slice(2);
  let fifaDir = DEFAULT_FIFA16_DIR;
  let installLive = true;
  let verifyFifaLib = true;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--fifa-dir' && args[i + 1]) fifaDir = args[++i];
    else if (args[i] === '--pack-only') installLive = false;
    else if (args[i] === '--no-fifalib') verifyFifaLib = false;
  }

  try {
    const result = runPackAndInstall({ fifaDir, installLive, verifyFifaLib });
    console.log('=== FIFA 16 Broadcast Mod Pack & Install Complete ===');
    for (const f of result.packedFiles) {
      console.log(`  [PACKED] ${f.relPath} (${f.compression}, ${f.uncompressedSize} -> ${f.finalSize} B, ${f.textures.length} textures)`);
      for (const t of f.textures) {
        console.log(`    - ${t.innerFile} [${t.kind} ${t.width}x${t.height} ${t.format} mips=${t.mipCount} rmse=${t.rmse}]`);
      }
    }
    if (result.bhRegistration) {
      for (const b of result.bhRegistration.results) {
        console.log(`  [BH] ${b.bhName}: ${b.hiddenEntries.length} external hidden, ${b.intactOthers}/${b.totalEntries} intact (backup: ${b.backupPath})`);
      }
    }
    if (result.fifaLibVerification?.available) {
      console.log('  [FifaLibrary16.dll Verification]:');
      for (const line of result.fifaLibVerification.output || []) {
        console.log(`    ${line}`);
      }
    }
  } catch (err) {
    console.error('[ERROR]', err.message);
    process.exit(1);
  }
}
