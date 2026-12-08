#!/usr/bin/env node
/**
 * FIFA 16 Broadcast Overlay & Replay Texture Extractor
 * READ-ONLY against D:\OnlineCareer\FIFA 16.
 *
 * Extracts untouched original .big / .rx3 / .fsh files to:
 *   fifa16-broadcast-mod/originals/<relative-fifa-path>
 * Unpacks decompressed inner BIGF / RX3 contents to:
 *   fifa16-broadcast-mod/extracted/unpacked/<slug>/
 * Decodes every DDS (DXT1/DXT3/DXT5/A8R8G8B8) and RX3 texture into RGBA PNGs:
 *   fifa16-broadcast-mod/extracted/previews/<slug>/
 * Generates labeled checkerboard contact sheets for fast visual inspection,
 * and saves raw structural metadata to:
 *   fifa16-broadcast-mod/extracted/extraction-index.json
 */

import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MOD_ROOT = path.resolve(__dirname, '..');
const FIFA_DIR = process.env.FIFA16_DIR || 'D:\\OnlineCareer\\FIFA 16';

const ORIGINALS_DIR = path.join(MOD_ROOT, 'originals');
const EXTRACTED_DIR = path.join(MOD_ROOT, 'extracted');
const UNPACKED_DIR = path.join(EXTRACTED_DIR, 'unpacked');
const PREVIEWS_DIR = path.join(EXTRACTED_DIR, 'previews');
const SHEETS_DIR = path.join(EXTRACTED_DIR, 'previews', '_sheets');

// Target assets to extract untouched from FIFA 16 archives (READ-ONLY)
const TARGETS = [
  // === EA Default / Generic Broadcast (Series 9xxx + overlaycomponents_9) ===
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/globalcomponents/overlaycomponents_9/overlaycomponents_9.big', series: '9xxx-EA-Default', role: 'shared-components-atlas' },
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/overlays/overlay_9002.big', series: '9xxx-EA-Default', role: 'scorebug-live' },
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/overlays/overlay_9001.big', series: '9xxx-EA-Default', role: 'player-nib-left' },
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/overlays/overlay_9003.big', series: '9xxx-EA-Default', role: 'penalty-shootout' },
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/overlays/overlay_9004.big', series: '9xxx-EA-Default', role: 'ea-live-watermark' },
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/overlays/overlay_9009.big', series: '9xxx-EA-Default', role: 'player-nib-right' },
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/overlays/overlay_9012.big', series: '9xxx-EA-Default', role: 'goal-lower-third' },
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/overlays/overlay_9013.big', series: '9xxx-EA-Default', role: 'booking-card-lower-third' },
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/overlays/overlay_9015.big', series: '9xxx-EA-Default', role: 'match-summary-halftime' },
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/overlays/overlay_9018.big', series: '9xxx-EA-Default', role: 'starting-xi-lineup' },
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/overlays/overlay_9020.big', series: '9xxx-EA-Default', role: 'match-officials' },
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/overlays/overlay_9021.big', series: '9xxx-EA-Default', role: 'substitution-lower-third' },
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/overlays/overlay_9024.big', series: '9xxx-EA-Default', role: 'player-to-watch-dual' },
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/overlays/overlay_9025.big', series: '9xxx-EA-Default', role: 'player-to-watch-stats' },
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/overlays/overlay_9026.big', series: '9xxx-EA-Default', role: 'player-to-watch-table' },
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/overlays/overlay_9027.big', series: '9xxx-EA-Default', role: 'player-to-watch-dual-stat' },
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/overlays/overlay_9028.big', series: '9xxx-EA-Default', role: 'player-to-watch-dual-table' },
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/overlays/overlay_9029.big', series: '9xxx-EA-Default', role: 'dropdown-ptw-single' },
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/overlays/overlay_9032.big', series: '9xxx-EA-Default', role: 'ptw-small-table' },
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/overlays/overlay_9034.big', series: '9xxx-EA-Default', role: 'transfer-rumor' },
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/overlays/overlay_9035.big', series: '9xxx-EA-Default', role: 'dropdown-stats' },
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/overlays/overlay_9039.big', series: '9xxx-EA-Default', role: 'overlay-9039-emblem' },
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/overlays/overlay_9042.big', series: '9xxx-EA-Default', role: 'match-intro-fixture' },
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/overlays/overlay_9043.big', series: '9xxx-EA-Default', role: 'style-manager-stats' },
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/overlays/overlay_9045.big', series: '9xxx-EA-Default', role: 'league-standings' },
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/overlays/overlay_9072.big', series: '9xxx-EA-Default', role: 'scorebug-dropdown-card-injury' },
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/overlays/overlay_9075.big', series: '9xxx-EA-Default', role: 'goal-score-update-banner' },
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/overlays/overlay_9093.big', series: '9xxx-EA-Default', role: 'overlay-9093-score-states' },
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/overlays/overlay_9098.big', series: '9xxx-EA-Default', role: 'goal-line-tech' },
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/overlays/overlay_9101.big', series: '9xxx-EA-Default', role: 'next-fixture' },
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/overlays/overlay_9102.big', series: '9xxx-EA-Default', role: 'scrolling-lineup' },
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/overlays/overlay_9103.big', series: '9xxx-EA-Default', role: 'player-highlight' },
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/overlays/overlay_9106.big', series: '9xxx-EA-Default', role: 'substitution-banner' },
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/overlays/overlay_9110.big', series: '9xxx-EA-Default', role: 'team-talking-points-single' },
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/overlays/overlay_9111.big', series: '9xxx-EA-Default', role: 'team-talking-points-dual' },
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/overlays/overlay_9116.big', series: '9xxx-EA-Default', role: 'hud-player-bar-left' },
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/overlays/overlay_9117.big', series: '9xxx-EA-Default', role: 'hud-player-bar-right' },

  // === FUT Broadcast (Series 8xxx — shares overlaycomponents_9) ===
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/overlays/overlay_8002.big', series: '8xxx-FUT', role: 'scorebug-live-fut' },
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/overlays/overlay_8018.big', series: '8xxx-FUT', role: 'starting-xi-fut' },

  // === EPL (Series 6xxx) & Bundesliga (Series 7xxx) Scorebugs & Watermark (for reference / optional coverage) ===
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/overlays/overlay_6002.big', series: '6xxx-EPL', role: 'scorebug-live-epl' },
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/overlays/overlay_7002.big', series: '7xxx-Bundesliga', role: 'scorebug-live-bundesliga' },
  { sourceBig: 'data_front_end.big', relPath: 'data/ui/game/overlays/overlay_7004.big', series: '7xxx-Bundesliga', role: 'tv-watermark-bundesliga' },

  // === Reference metadata & watermark ===
  { sourceBig: 'data_front_end.big', relPath: 'data/bcdata/overlays/overlays.xml', series: 'metadata', role: 'overlay-definitions-xml' },
  { sourceBig: 'data_front_end.big', relPath: 'data/movies/watermark.fsh', series: 'broadcast', role: 'movie-watermark-fsh' },

  // === 3D Replay Wipes, League Logos & Presentation HUD (RX3 in data_graphic2.big) ===
  { sourceBig: 'data_graphic2.big', relPath: 'data/sceneassets/wipe3d/wipe_0_10_textures.rx3', series: 'rx3-wipe3d', role: 'replay-wipe-3d-main' },
  { sourceBig: 'data_graphic2.big', relPath: 'data/sceneassets/wipe3d/wipe_0_1_textures.rx3', series: 'rx3-wipe3d', role: 'replay-wipe-3d-alt' },
  { sourceBig: 'data_graphic2.big', relPath: 'data/sceneassets/leaguelogo/leaguelogo_53_textures.rx3', series: 'rx3-leaguelogo', role: 'replay-leaguelogo-53' },
  { sourceBig: 'data_graphic2.big', relPath: 'data/sceneassets/leaguelogo/leaguelogo_666_textures.rx3', series: 'rx3-leaguelogo', role: 'replay-leaguelogo-666' },
  { sourceBig: 'data_graphic2.big', relPath: 'data/sceneassets/leaguelogo/leaguelogo_667_textures.rx3', series: 'rx3-leaguelogo', role: 'replay-leaguelogo-667' },
  { sourceBig: 'data_graphic2.big', relPath: 'data/sceneassets/presentation/fe_0.rx3', series: 'rx3-presentation', role: 'ingame-radar' },
  { sourceBig: 'data_graphic2.big', relPath: 'data/sceneassets/presentation/fe_1.rx3', series: 'rx3-presentation', role: 'ingame-shot-power-bar' },
  { sourceBig: 'data_graphic2.big', relPath: 'data/sceneassets/presentation/presentation_0.rx3', series: 'rx3-presentation', role: 'ingame-player-indicator' },
];

// ============================================================================
// 1. BIG4 / BIGF Reader & Chunkzip v2 Decompressor
// ============================================================================
const bigIndexCache = new Map();

function getBigIndex(bigFilePath) {
  if (bigIndexCache.has(bigFilePath)) return bigIndexCache.get(bigFilePath);
  const fd = fs.openSync(bigFilePath, 'r');
  try {
    const hdr = Buffer.alloc(16);
    fs.readSync(fd, hdr, 0, 16, 0);
    const magic = hdr.toString('ascii', 0, 4);
    if (magic !== 'BIG4' && magic !== 'BIGF') {
      throw new Error(`Unsupported archive magic ${magic} in ${bigFilePath}`);
    }
    const numFiles = hdr.readUInt32BE(8);
    const headerSize = hdr.readUInt32BE(12);
    const table = Buffer.alloc(headerSize);
    fs.readSync(fd, table, 0, headerSize, 0);
    const map = new Map();
    let pos = 16;
    for (let i = 0; i < numFiles; i++) {
      const offset = table.readUInt32BE(pos);
      const size = table.readUInt32BE(pos + 4);
      pos += 8;
      let end = pos;
      while (end < headerSize && table[end] !== 0) end++;
      const name = table.toString('utf8', pos, end);
      pos = end + 1;
      map.set(name.toLowerCase(), { name, offset, size, index: i });
    }
    bigIndexCache.set(bigFilePath, map);
    return map;
  } finally {
    fs.closeSync(fd);
  }
}

function readBigEntry(bigFilePath, entry) {
  const fd = fs.openSync(bigFilePath, 'r');
  try {
    const buf = Buffer.alloc(entry.size);
    fs.readSync(fd, buf, 0, entry.size, entry.offset);
    return buf;
  } finally {
    fs.closeSync(fd);
  }
}

export function decompressChunkzip(buf) {
  if (buf.length < 32 || buf.toString('ascii', 0, 8) !== 'chunkzip') {
    return { isChunkzip: false, data: buf };
  }
  const version = buf.readUInt32BE(8);
  const uncompSize = buf.readUInt32BE(12);
  const maxChunkSize = buf.readUInt32BE(16);
  const numChunks = buf.readUInt32BE(20);
  const alignment = buf.readUInt32BE(24) || 16;
  const flags = buf.readUInt32BE(28);
  const out = [];
  let pos = 32;
  for (let i = 0; i < numChunks; i++) {
    const dataStart = Math.ceil((pos + 8) / alignment) * alignment;
    const hdrStart = dataStart - 8;
    const compSize = buf.readUInt32BE(hdrStart);
    const isCompressed = buf.readUInt32BE(hdrStart + 4);
    const raw = buf.subarray(dataStart, dataStart + compSize);
    if (isCompressed === 1) {
      out.push(zlib.inflateRawSync(raw));
    } else if (isCompressed === 0) {
      out.push(raw);
    } else {
      throw new Error(`Unknown chunkzip chunk flag ${isCompressed} at chunk ${i}`);
    }
    pos = dataStart + compSize;
  }
  const data = Buffer.concat(out);
  if (data.length !== uncompSize) {
    throw new Error(`chunkzip size mismatch: got ${data.length}, expected ${uncompSize}`);
  }
  return {
    isChunkzip: true,
    meta: { version, uncompSize, maxChunkSize, numChunks, alignment, flags },
    data,
  };
}

export function parseInnerBig(buf) {
  if (buf.length < 16) return null;
  const magic = buf.toString('ascii', 0, 4);
  if (magic !== 'BIGF' && magic !== 'BIG4') return null;
  const archiveSize = buf.readUInt32LE(4);
  const numFiles = buf.readUInt32BE(8);
  const headerSize = buf.readUInt32BE(12);
  const entries = [];
  let pos = 16;
  for (let i = 0; i < numFiles; i++) {
    const offset = buf.readUInt32BE(pos);
    const size = buf.readUInt32BE(pos + 4);
    pos += 8;
    let end = pos;
    while (end < headerSize && buf[end] !== 0) end++;
    const name = buf.toString('utf8', pos, end);
    pos = end + 1;
    entries.push({
      index: i,
      name,
      offset,
      size,
      data: buf.subarray(offset, offset + size),
    });
  }
  return { magic, archiveSize, numFiles, headerSize, entries };
}

// ============================================================================
// 2. DXT1 / DXT3 / DXT5 / A8R8G8B8 Decoders
// ============================================================================
function rgb565ToRgb888(c) {
  const r = ((c >> 11) & 0x1f);
  const g = ((c >> 5) & 0x3f);
  const b = (c & 0x1f);
  return [
    (r << 3) | (r >> 2),
    (g << 2) | (g >> 4),
    (b << 3) | (b >> 2),
  ];
}

function decodeDxt1(src, width, height) {
  const out = Buffer.alloc(width * height * 4);
  const bw = Math.max(1, Math.ceil(width / 4));
  const bh = Math.max(1, Math.ceil(height / 4));
  let offset = 0;
  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      const c0 = src.readUInt16LE(offset);
      const c1 = src.readUInt16LE(offset + 2);
      const bits = src.readUInt32LE(offset + 4);
      offset += 8;
      const [r0, g0, b0] = rgb565ToRgb888(c0);
      const [r1, g1, b1] = rgb565ToRgb888(c1);
      const colors = [
        [r0, g0, b0, 255],
        [r1, g1, b1, 255],
        [0, 0, 0, 255],
        [0, 0, 0, 255],
      ];
      if (c0 > c1) {
        colors[2] = [Math.round((2 * r0 + r1) / 3), Math.round((2 * g0 + g1) / 3), Math.round((2 * b0 + b1) / 3), 255];
        colors[3] = [Math.round((r0 + 2 * r1) / 3), Math.round((g0 + 2 * g1) / 3), Math.round((b0 + 2 * b1) / 3), 255];
      } else {
        colors[2] = [(r0 + r1) >> 1, (g0 + g1) >> 1, (b0 + b1) >> 1, 255];
        colors[3] = [0, 0, 0, 0];
      }
      for (let py = 0; py < 4; py++) {
        const y = by * 4 + py;
        if (y >= height) continue;
        for (let px = 0; px < 4; px++) {
          const x = bx * 4 + px;
          if (x >= width) continue;
          const idx = (bits >>> ((py * 4 + px) * 2)) & 3;
          const dst = (y * width + x) * 4;
          const col = colors[idx];
          out[dst] = col[0];
          out[dst + 1] = col[1];
          out[dst + 2] = col[2];
          out[dst + 3] = col[3];
        }
      }
    }
  }
  return out;
}

function decodeDxt3(src, width, height) {
  const out = Buffer.alloc(width * height * 4);
  const bw = Math.max(1, Math.ceil(width / 4));
  const bh = Math.max(1, Math.ceil(height / 4));
  let offset = 0;
  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      const alphaOff = offset;
      const c0 = src.readUInt16LE(offset + 8);
      const c1 = src.readUInt16LE(offset + 10);
      const bits = src.readUInt32LE(offset + 12);
      offset += 16;
      const [r0, g0, b0] = rgb565ToRgb888(c0);
      const [r1, g1, b1] = rgb565ToRgb888(c1);
      const colors = [
        [r0, g0, b0],
        [r1, g1, b1],
        [Math.round((2 * r0 + r1) / 3), Math.round((2 * g0 + g1) / 3), Math.round((2 * b0 + b1) / 3)],
        [Math.round((r0 + 2 * r1) / 3), Math.round((g0 + 2 * g1) / 3), Math.round((b0 + 2 * b1) / 3)],
      ];
      for (let py = 0; py < 4; py++) {
        const y = by * 4 + py;
        if (y >= height) continue;
        const rowAlpha = src.readUInt16LE(alphaOff + py * 2);
        for (let px = 0; px < 4; px++) {
          const x = bx * 4 + px;
          if (x >= width) continue;
          const a4 = (rowAlpha >>> (px * 4)) & 0xf;
          const a = (a4 << 4) | a4;
          const idx = (bits >>> ((py * 4 + px) * 2)) & 3;
          const dst = (y * width + x) * 4;
          out[dst] = colors[idx][0];
          out[dst + 1] = colors[idx][1];
          out[dst + 2] = colors[idx][2];
          out[dst + 3] = a;
        }
      }
    }
  }
  return out;
}

function decodeDxt5(src, width, height) {
  const out = Buffer.alloc(width * height * 4);
  const bw = Math.max(1, Math.ceil(width / 4));
  const bh = Math.max(1, Math.ceil(height / 4));
  let offset = 0;
  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      const a0 = src[offset];
      const a1 = src[offset + 1];
      // 48-bit alpha lookup table (6 bytes LE)
      const ab0 = src[offset + 2] | (src[offset + 3] << 8) | (src[offset + 4] << 16);
      const ab1 = src[offset + 5] | (src[offset + 6] << 8) | (src[offset + 7] << 16);
      const alphas = [a0, a1, 0, 0, 0, 0, 0, 0];
      if (a0 > a1) {
        alphas[2] = Math.round((6 * a0 + 1 * a1) / 7);
        alphas[3] = Math.round((5 * a0 + 2 * a1) / 7);
        alphas[4] = Math.round((4 * a0 + 3 * a1) / 7);
        alphas[5] = Math.round((3 * a0 + 4 * a1) / 7);
        alphas[6] = Math.round((2 * a0 + 5 * a1) / 7);
        alphas[7] = Math.round((1 * a0 + 6 * a1) / 7);
      } else {
        alphas[2] = Math.round((4 * a0 + 1 * a1) / 5);
        alphas[3] = Math.round((3 * a0 + 2 * a1) / 5);
        alphas[4] = Math.round((2 * a0 + 3 * a1) / 5);
        alphas[5] = Math.round((1 * a0 + 4 * a1) / 5);
        alphas[6] = 0;
        alphas[7] = 255;
      }

      const c0 = src.readUInt16LE(offset + 8);
      const c1 = src.readUInt16LE(offset + 10);
      const bits = src.readUInt32LE(offset + 12);
      offset += 16;
      const [r0, g0, b0] = rgb565ToRgb888(c0);
      const [r1, g1, b1] = rgb565ToRgb888(c1);
      const colors = [
        [r0, g0, b0],
        [r1, g1, b1],
        [Math.round((2 * r0 + r1) / 3), Math.round((2 * g0 + g1) / 3), Math.round((2 * b0 + b1) / 3)],
        [Math.round((r0 + 2 * r1) / 3), Math.round((g0 + 2 * g1) / 3), Math.round((b0 + 2 * b1) / 3)],
      ];

      for (let py = 0; py < 4; py++) {
        const y = by * 4 + py;
        if (y >= height) continue;
        for (let px = 0; px < 4; px++) {
          const x = bx * 4 + px;
          if (x >= width) continue;
          const pixIdx = py * 4 + px;
          const aIdx = pixIdx < 8 ? ((ab0 >>> (pixIdx * 3)) & 7) : ((ab1 >>> ((pixIdx - 8) * 3)) & 7);
          const cIdx = (bits >>> (pixIdx * 2)) & 3;
          const dst = (y * width + x) * 4;
          out[dst] = colors[cIdx][0];
          out[dst + 1] = colors[cIdx][1];
          out[dst + 2] = colors[cIdx][2];
          out[dst + 3] = alphas[aIdx];
        }
      }
    }
  }
  return out;
}

function decodeA8R8G8B8(src, width, height) {
  // Windows/DirectX A8R8G8B8 stored in memory as B, G, R, A
  const out = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const s = i * 4;
    out[s] = src[s + 2];     // R
    out[s + 1] = src[s + 1]; // G
    out[s + 2] = src[s];     // B
    out[s + 3] = src[s + 3]; // A
  }
  return out;
}

function decodeDds(buf) {
  if (buf.length < 128 || buf.toString('ascii', 0, 4) !== 'DDS ') {
    throw new Error('Not a valid DDS buffer');
  }
  const height = buf.readUInt32LE(12);
  const width = buf.readUInt32LE(16);
  const mipLevels = buf.readUInt32LE(28) || 1;
  const fourCC = buf.toString('ascii', 84, 88).replace(/\0/g, '');
  const rgbBitCount = buf.readUInt32LE(88);
  const rMask = buf.readUInt32LE(92);
  const aMask = buf.readUInt32LE(104);
  const pixelData = buf.subarray(128);
  let format;
  let rgba;
  if (fourCC === 'DXT1') {
    format = 'DXT1';
    rgba = decodeDxt1(pixelData, width, height);
  } else if (fourCC === 'DXT3') {
    format = 'DXT3';
    rgba = decodeDxt3(pixelData, width, height);
  } else if (fourCC === 'DXT5') {
    format = 'DXT5';
    rgba = decodeDxt5(pixelData, width, height);
  } else if (!fourCC && rgbBitCount === 32 && rMask === 0x00ff0000) {
    format = 'A8R8G8B8';
    rgba = decodeA8R8G8B8(pixelData, width, height);
  } else if (!fourCC && rgbBitCount === 32 && rMask === 0x000000ff) {
    format = 'A8B8G8R8';
    rgba = Buffer.from(pixelData.subarray(0, width * height * 4));
  } else {
    throw new Error(`Unsupported DDS format: fourCC="${fourCC}" bpp=${rgbBitCount} rMask=0x${rMask.toString(16)} aMask=0x${aMask.toString(16)}`);
  }
  return { width, height, format, mipLevels, dataSize: buf.length, pixelDataOffset: 128, pixelDataSize: pixelData.length, rgba };
}

const RX3_IMAGE_TYPES = {
  0: 'DXT1',
  1: 'DXT3',
  2: 'DXT5',
  3: 'A8R8G8B8',
  4: 'GREY8',
  5: 'GREY8ALFA8',
  7: 'DC_XY_NORMAL_MAP',
};

function parseAndDecodeRx3(buf) {
  const magic = buf.toString('ascii', 0, 4);
  if (magic !== 'RX3l') throw new Error(`Unsupported RX3 magic ${magic}`);
  const version = buf.readUInt32LE(4);
  const totalSize = buf.readUInt32LE(8);
  const numSections = buf.readUInt32LE(12);
  const sections = [];
  for (let i = 0; i < numSections; i++) {
    const p = 16 + i * 16;
    sections.push({
      sectionIndex: i,
      sig: buf.readUInt32LE(p),
      offset: buf.readUInt32LE(p + 4),
      size: buf.readUInt32LE(p + 8),
    });
  }
  // Parse name table (0x4c9b9eb2)
  const names = [];
  const nameSec = sections.find(s => s.sig === 0x4c9b9eb2);
  if (nameSec) {
    const nb = buf.subarray(nameSec.offset, nameSec.offset + nameSec.size);
    // RX3 name table: count(4) at offset 4? Let's extract clean null-terminated names safely
    const matches = nb.toString('latin1').match(/[A-Za-z0-9_.-]{2,}/g) || [];
    for (const m of matches) names.push(m);
  }
  const texSecs = sections.filter(s => s.sig === 0x7a0b60da);
  const textures = [];
  for (let i = 0; i < texSecs.length; i++) {
    const s = texSecs[i];
    const tb = buf.subarray(s.offset, s.offset + s.size);
    const dimType = tb[4];
    const fmtCode = tb[5];
    const format = RX3_IMAGE_TYPES[fmtCode] || `UNKNOWN_${fmtCode}`;
    const width = tb.readUInt16LE(8);
    const height = tb.readUInt16LE(10);
    const depth = tb.readUInt16LE(12);
    const mipLevels = tb.readUInt16LE(14);
    // Mip 0 header at offset 16: rowPitch(4), numRows(4), mipByteSize(4), pad(4), pixel data at offset 32
    const mip0RowPitch = tb.readUInt32LE(16);
    const mip0NumRows = tb.readUInt32LE(20);
    const mip0Size = tb.readUInt32LE(24);
    const mip0Data = tb.subarray(32, 32 + mip0Size);
    let rgba = null;
    if (format === 'DXT1') rgba = decodeDxt1(mip0Data, width, height);
    else if (format === 'DXT3') rgba = decodeDxt3(mip0Data, width, height);
    else if (format === 'DXT5') rgba = decodeDxt5(mip0Data, width, height);
    else if (format === 'A8R8G8B8') rgba = decodeA8R8G8B8(mip0Data, width, height);
    textures.push({
      rx3TextureIndex: i,
      rx3SectionIndex: s.sectionIndex,
      rx3TextureOffset: s.offset,
      rx3SectionSize: s.size,
      name: names[i] || `tex_${i}`,
      dimType,
      format,
      formatCode: fmtCode,
      width,
      height,
      depth,
      mipLevels,
      mip0RowPitch,
      mip0NumRows,
      mip0Size,
      dataSize: s.size,
      rgba,
    });
  }
  return { magic, version, totalSize, numSections, textures };
}

function decodeFsh(buf) {
  if (buf.toString('ascii', 0, 4) !== 'SHPI') return null;
  const numImages = buf.readUInt32LE(8);
  const tag = buf.toString('ascii', 16, 20);
  const imgOff = buf.readUInt32LE(20);
  const recType = buf[imgOff];
  const width = buf.readUInt16LE(imgOff + 4);
  const height = buf.readUInt16LE(imgOff + 6);
  const pixelData = buf.subarray(imgOff + 16);
  let format = `FSH_0x${recType.toString(16)}`;
  let rgba = null;
  if (recType === 0x7d) {
    format = 'A8R8G8B8';
    rgba = decodeA8R8G8B8(pixelData, width, height);
  } else if (recType === 0x7b) {
    // 8-bit paletted or DXT or 32-bit? Check remaining size!
    if (pixelData.length >= width * height * 4) {
      format = 'A8R8G8B8';
      rgba = decodeA8R8G8B8(pixelData, width, height);
    } else if (pixelData.length >= width * height) {
      // Wait: 0x7b in EA FSH is 8-bit indexed palette (usually followed by 0x24/0x2A palette) OR 0x61=DXT3 / 0x62=DXT5 / 0x7b=8-bit
      // Check actual size: 4944 bytes total, 64x64 = 4096 pixels! So 1 byte/pixel + 256*3 or 256*4 palette = 4944!
      // Wait: 4944 - 32 - 16 - 4096 = 800 -> let's handle 8-bit grayscale/indexed safely
      format = 'INDEXED8_OR_PALETTE';
      rgba = Buffer.alloc(width * height * 4);
      const palOff = imgOff + 16 + width * height;
      const hasPal = palOff + 16 + 256 * 3 <= buf.length;
      if (hasPal && (buf[palOff] === 0x24 || buf[palOff] === 0x2a || buf[palOff] === 0x22)) {
        const palType = buf[palOff];
        const palStart = palOff + 16;
        const bpp = palType === 0x2a ? 4 : 3;
        for (let i = 0; i < width * height; i++) {
          const idx = pixelData[i];
          const p = palStart + idx * bpp;
          rgba[i * 4] = bpp === 4 ? buf[p + 2] : buf[p];
          rgba[i * 4 + 1] = buf[p + 1];
          rgba[i * 4 + 2] = bpp === 4 ? buf[p] : buf[p + 2];
          rgba[i * 4 + 3] = bpp === 4 ? buf[p + 3] : 255;
        }
      } else {
        // 0x7b in FSH is actually 8-bit paletted or 8-bit alpha; render as grayscale
        for (let i = 0; i < width * height; i++) {
          const v = pixelData[i];
          rgba[i * 4] = v; rgba[i * 4 + 1] = v; rgba[i * 4 + 2] = v; rgba[i * 4 + 3] = 255;
        }
      }
    }
  }
  return { numImages, tag, recType, width, height, format, rgba };
}

// ============================================================================
// 3. Minimal Zero-Dependency PNG Encoder (RGBA8888)
// ============================================================================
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
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

export function encodePng(rgba, width, height) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

// ============================================================================
// 4. Pixel Analysis (Bounding Boxes, Alpha Stats, Color/Tint Classification)
// ============================================================================
function analyzePixels(rgba, width, height) {
  let minX = width, minY = height, maxX = -1, maxY = -1;
  let visMinX = width, visMinY = height, visMaxX = -1, visMaxY = -1;
  let nonZeroAlpha = 0;
  let opaqueCount = 0;
  let sumR = 0, sumG = 0, sumB = 0, sumSat = 0, weightSum = 0;
  const total = width * height;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2], a = rgba[i + 3];
      if (a > 0) {
        nonZeroAlpha++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        const w = a / 255;
        sumR += r * w;
        sumG += g * w;
        sumB += b * w;
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
        sumSat += (mx - mn) * w;
        weightSum += w;
      }
      if (a >= 16) {
        if (x < visMinX) visMinX = x;
        if (x > visMaxX) visMaxX = x;
        if (y < visMinY) visMinY = y;
        if (y > visMaxY) visMaxY = y;
      }
      if (a >= 240) opaqueCount++;
    }
  }

  const bbox = maxX >= minX
    ? { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 }
    : { x: 0, y: 0, w: 0, h: 0 };
  const visibleBbox = visMaxX >= visMinX
    ? { x: visMinX, y: visMinY, w: visMaxX - visMinX + 1, h: visMaxY - visMinY + 1 }
    : { x: 0, y: 0, w: 0, h: 0 };

  const avgR = weightSum > 0 ? Math.round(sumR / weightSum) : 0;
  const avgG = weightSum > 0 ? Math.round(sumG / weightSum) : 0;
  const avgB = weightSum > 0 ? Math.round(sumB / weightSum) : 0;
  const avgChroma = weightSum > 0 ? +(sumSat / weightSum).toFixed(1) : 0;
  const isGrayscale = avgChroma < 10;
  const isLikelyTintablePlate = isGrayscale && avgR >= 180;

  return {
    bbox,
    visibleBbox,
    alphaCoveragePct: +((nonZeroAlpha / total) * 100).toFixed(1),
    opaquePct: +((opaqueCount / total) * 100).toFixed(1),
    avgRgb: [avgR, avgG, avgB],
    avgChroma,
    isGrayscale,
    isLikelyTintablePlate,
  };
}

// ============================================================================
// 5. Labeled Contact Sheet Renderer (5x7 bitmap font, dark checkerboard bg)
// ============================================================================
const FONT5X7 = {
  '0': ['01110','10001','10011','10101','11001','10001','01110'],
  '1': ['00100','01100','00100','00100','00100','00100','01110'],
  '2': ['01110','10001','00001','00110','01000','10000','11111'],
  '3': ['11110','00001','00001','01110','00001','00001','11110'],
  '4': ['00010','00110','01010','10010','11111','00010','00010'],
  '5': ['11111','10000','11110','00001','00001','10001','01110'],
  '6': ['01110','10000','11110','10001','10001','10001','01110'],
  '7': ['11111','00001','00010','00100','01000','01000','01000'],
  '8': ['01110','10001','10001','01110','10001','10001','01110'],
  '9': ['01110','10001','10001','01111','00001','00001','01110'],
  'A': ['01110','10001','10001','11111','10001','10001','10001'],
  'B': ['11110','10001','10001','11110','10001','10001','11110'],
  'C': ['01110','10001','10000','10000','10000','10001','01110'],
  'D': ['11100','10010','10001','10001','10001','10010','11100'],
  'E': ['11111','10000','10000','11110','10000','10000','11111'],
  'F': ['11111','10000','10000','11110','10000','10000','10000'],
  'G': ['01110','10001','10000','10111','10001','10001','01110'],
  'H': ['10001','10001','10001','11111','10001','10001','10001'],
  'I': ['01110','00100','00100','00100','00100','00100','01110'],
  'J': ['00111','00010','00010','00010','10010','10010','01100'],
  'K': ['10001','10010','10100','11000','10100','10010','10001'],
  'L': ['10000','10000','10000','10000','10000','10000','11111'],
  'M': ['10001','11011','10101','10101','10001','10001','10001'],
  'N': ['10001','11001','10101','10011','10001','10001','10001'],
  'O': ['01110','10001','10001','10001','10001','10001','01110'],
  'P': ['11110','10001','10001','11110','10000','10000','10000'],
  'Q': ['01110','10001','10001','10001','10101','10010','01101'],
  'R': ['11110','10001','10001','11110','10100','10010','10001'],
  'S': ['01111','10000','10000','01110','00001','00001','11110'],
  'T': ['11111','00100','00100','00100','00100','00100','00100'],
  'U': ['10001','10001','10001','10001','10001','10001','01110'],
  'V': ['10001','10001','10001','10001','10001','01010','00100'],
  'W': ['10001','10001','10001','10101','10101','11011','10001'],
  'X': ['10001','10001','01010','00100','01010','10001','10001'],
  'Y': ['10001','10001','01010','00100','00100','00100','00100'],
  'Z': ['11111','00001','00010','00100','01000','10000','11111'],
  ' ': ['00000','00000','00000','00000','00000','00000','00000'],
  '-': ['00000','00000','00000','11111','00000','00000','00000'],
  '_': ['00000','00000','00000','00000','00000','00000','11111'],
  ':': ['00000','00100','00100','00000','00100','00100','00000'],
  '.': ['00000','00000','00000','00000','00000','01100','01100'],
  '#': ['01010','11111','01010','01010','11111','01010','00000'],
  '/': ['00001','00010','00010','00100','01000','01000','10000'],
  '(': ['00010','00100','01000','01000','01000','00100','00010'],
  ')': ['01000','00100','00010','00010','00010','00100','01000'],
};

function drawText(buf, W, H, x0, y0, text, color = [232, 255, 0, 255]) {
  const s = text.toUpperCase();
  let cx = x0;
  for (const ch of s) {
    const g = FONT5X7[ch] || FONT5X7[' '];
    for (let ry = 0; ry < 7; ry++) {
      const y = y0 + ry;
      if (y < 0 || y >= H) continue;
      for (let rx = 0; rx < 5; rx++) {
        if (g[ry][rx] === '1') {
          const x = cx + rx;
          if (x < 0 || x >= W) continue;
          const p = (y * W + x) * 4;
          buf[p] = color[0]; buf[p + 1] = color[1]; buf[p + 2] = color[2]; buf[p + 3] = color[3];
        }
      }
    }
    cx += 6;
  }
}

function renderContactSheet(items, outPath, title, maxWidth = 1400) {
  if (!items.length) return;
  const PAD = 12;
  const HEADER_H = 28;
  const LABEL_H = 14;
  // Flow layout rows
  const rows = [];
  let curRow = [];
  let curX = PAD;
  let curH = 0;

  for (const it of items) {
    // Scale down very tall/wide textures only if > 256 so sheets stay super crisp & readable
    const scale = Math.min(1, 256 / Math.max(it.width, it.height));
    const dw = Math.max(32, Math.round(it.width * scale));
    const dh = Math.max(32, Math.round(it.height * scale));
    const boxW = Math.max(dw, it.label.length * 6 + 6);
    const boxH = dh + LABEL_H + 6;
    if (curRow.length > 0 && curX + boxW + PAD > maxWidth) {
      rows.push({ items: curRow, height: curH });
      curRow = [];
      curX = PAD;
      curH = 0;
    }
    curRow.push({ ...it, x: curX, dw, dh, boxW, boxH });
    curX += boxW + PAD;
    if (boxH > curH) curH = boxH;
  }
  if (curRow.length) rows.push({ items: curRow, height: curH });

  const sheetW = Math.min(maxWidth, Math.max(420, ...rows.map(r => {
    const last = r.items[r.items.length - 1];
    return last.x + last.boxW + PAD;
  })));
  const sheetH = HEADER_H + PAD + rows.reduce((s, r) => s + r.height + PAD, 0);

  const canvas = Buffer.alloc(sheetW * sheetH * 4);
  // Dark slate background (#101622)
  for (let i = 0; i < sheetW * sheetH; i++) {
    canvas[i * 4] = 16; canvas[i * 4 + 1] = 22; canvas[i * 4 + 2] = 34; canvas[i * 4 + 3] = 255;
  }
  drawText(canvas, sheetW, sheetH, PAD, 10, title, [232, 255, 0, 255]);

  let ry = HEADER_H + PAD;
  for (const row of rows) {
    for (const it of row.items) {
      // Label
      drawText(canvas, sheetW, sheetH, it.x, ry, it.label, [220, 232, 255, 255]);
      const imgY = ry + LABEL_H;
      // Draw magenta/slate checkerboard behind texture so white & dark pixels BOTH stand out!
      for (let y = 0; y < it.dh; y++) {
        for (let x = 0; x < it.dw; x++) {
          const chk = (((x >> 3) + (y >> 3)) & 1) === 0;
          const bgR = chk ? 46 : 66;
          const bgG = chk ? 34 : 52;
          const bgB = chk ? 58 : 80;
          const sx = Math.min(it.width - 1, Math.floor((x / it.dw) * it.width));
          const sy = Math.min(it.height - 1, Math.floor((y / it.dh) * it.height));
          const sp = (sy * it.width + sx) * 4;
          const sr = it.rgba[sp], sg = it.rgba[sp + 1], sb = it.rgba[sp + 2], sa = it.rgba[sp + 3] / 255;
          const dp = ((imgY + y) * sheetW + (it.x + x)) * 4;
          canvas[dp] = Math.round(sr * sa + bgR * (1 - sa));
          canvas[dp + 1] = Math.round(sg * sa + bgG * (1 - sa));
          canvas[dp + 2] = Math.round(sb * sa + bgB * (1 - sa));
          canvas[dp + 3] = 255;
        }
      }
      // Subtle 1px border around tile
      const borderCol = it.isGrayscale ? [90, 180, 255, 255] : [232, 255, 0, 255];
      for (let x = -1; x <= it.dw; x++) {
        for (const by of [imgY - 1, imgY + it.dh]) {
          const bx = it.x + x;
          if (bx >= 0 && bx < sheetW && by >= 0 && by < sheetH) {
            const dp = (by * sheetW + bx) * 4;
            canvas[dp] = borderCol[0]; canvas[dp + 1] = borderCol[1]; canvas[dp + 2] = borderCol[2]; canvas[dp + 3] = 255;
          }
        }
      }
      for (let y = 0; y < it.dh; y++) {
        for (const bx of [it.x - 1, it.x + it.dw]) {
          const by = imgY + y;
          if (bx >= 0 && bx < sheetW && by >= 0 && by < sheetH) {
            const dp = (by * sheetW + bx) * 4;
            canvas[dp] = borderCol[0]; canvas[dp + 1] = borderCol[1]; canvas[dp + 2] = borderCol[2]; canvas[dp + 3] = 255;
          }
        }
      }
    }
    ry += row.height + PAD;
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  safeWriteFile(outPath, encodePng(canvas, sheetW, sheetH));
}

// ============================================================================
// 6. Main Extraction Pipeline
// ============================================================================
function ensureDir(d) {
  fs.mkdirSync(d, { recursive: true });
}

function safeWriteFile(filePath, data) {
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
  try {
    if (fs.existsSync(filePath)) {
      const existing = fs.readFileSync(filePath);
      if (existing.equals(buf)) return;
    }
  } catch {}
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      fs.writeFileSync(filePath, buf);
      return;
    } catch (err) {
      if (attempt === 4) throw err;
      const waitUntil = Date.now() + 30 * (attempt + 1);
      while (Date.now() < waitUntil) {}
    }
  }
}

function main() {
  console.log(`FIFA 16 Source (READ-ONLY): ${FIFA_DIR}`);
  console.log(`Mod Workspace Root:         ${MOD_ROOT}`);
  ensureDir(ORIGINALS_DIR);
  ensureDir(UNPACKED_DIR);
  ensureDir(PREVIEWS_DIR);
  ensureDir(SHEETS_DIR);

  const summary = {
    generatedAt: new Date().toISOString(),
    fifaDir: FIFA_DIR,
    archives: [],
    totalTexturesDecoded: 0,
  };

  const sheetGroups = {
    overlay_9002: [],
    overlay_8002: [],
    overlay_6002_7002_7004: [],
    overlaycomponents_9_part1: [],
    overlaycomponents_9_part2: [],
    overlay_9xxx_key: [],
    rx3_wipes_logos_hud: [],
  };

  for (const target of TARGETS) {
    const srcBigPath = path.join(FIFA_DIR, target.sourceBig);
    const idx = getBigIndex(srcBigPath);
    const entry = idx.get(target.relPath.toLowerCase());
    if (!entry) {
      console.warn(`MISSING in ${target.sourceBig}: ${target.relPath}`);
      continue;
    }

    // 1. Save untouched original file
    const origOutPath = path.join(ORIGINALS_DIR, ...target.relPath.split('/'));
    ensureDir(path.dirname(origOutPath));
    const rawBuf = readBigEntry(srcBigPath, entry);
    safeWriteFile(origOutPath, rawBuf);

    // 2. Decompress chunkzip if present
    const decomp = decompressChunkzip(rawBuf);
    const slug = path.basename(target.relPath).replace(/\.[^.]+$/, '');
    const unpackDir = path.join(UNPACKED_DIR, slug);
    const previewDir = path.join(PREVIEWS_DIR, slug);
    ensureDir(unpackDir);

    const archiveRec = {
      sourceBig: target.sourceBig,
      bigPath: target.relPath,
      series: target.series,
      role: target.role,
      originalPath: path.relative(MOD_ROOT, origOutPath).replace(/\\/g, '/'),
      compressedSize: rawBuf.length,
      isChunkzip: decomp.isChunkzip,
      chunkzipMeta: decomp.meta || null,
      uncompressedSize: decomp.data.length,
      containerType: null,
      innerFileCount: 0,
      textures: [],
    };

    // Save decompressed payload for non-BIG or XML/FSH inspection
    const ext = path.extname(target.relPath).toLowerCase();
    if (ext === '.xml') {
      archiveRec.containerType = 'XML';
      safeWriteFile(path.join(unpackDir, path.basename(target.relPath)), decomp.data);
    } else if (ext === '.fsh') {
      archiveRec.containerType = 'FSH';
      safeWriteFile(path.join(unpackDir, path.basename(target.relPath)), decomp.data);
      const fsh = decodeFsh(decomp.data);
      if (fsh && fsh.rgba) {
        ensureDir(previewDir);
        const pngPath = path.join(previewDir, `${slug}_${fsh.tag}.png`);
        safeWriteFile(pngPath, encodePng(fsh.rgba, fsh.width, fsh.height));
        const px = analyzePixels(fsh.rgba, fsh.width, fsh.height);
        archiveRec.textures.push({
          innerFile: fsh.tag,
          rx3TextureIndex: 0,
          rx3TextureOffset: 0,
          width: fsh.width,
          height: fsh.height,
          format: fsh.format,
          mipLevels: 1,
          dataSize: decomp.data.length,
          previewPng: path.relative(MOD_ROOT, pngPath).replace(/\\/g, '/'),
          ...px,
        });
        summary.totalTexturesDecoded++;
        sheetGroups.rx3_wipes_logos_hud.push({
          label: `WM:${fsh.width}X${fsh.height}`,
          width: fsh.width,
          height: fsh.height,
          rgba: fsh.rgba,
          isGrayscale: px.isGrayscale,
        });
      }
    } else if (ext === '.rx3') {
      archiveRec.containerType = 'RX3l';
      safeWriteFile(path.join(unpackDir, path.basename(target.relPath)), decomp.data);
      const rx3 = parseAndDecodeRx3(decomp.data);
      archiveRec.innerFileCount = rx3.numSections;
      if (rx3.textures.length > 0) ensureDir(previewDir);
      for (const tex of rx3.textures) {
        let previewRel = null;
        let px = null;
        if (tex.rgba) {
          const safeName = tex.name.replace(/[^A-Za-z0-9_.-]/g, '_');
          const pngPath = path.join(previewDir, `tex_${String(tex.rx3TextureIndex).padStart(2, '0')}_${safeName}_${tex.width}x${tex.height}.png`);
          safeWriteFile(pngPath, encodePng(tex.rgba, tex.width, tex.height));
          previewRel = path.relative(MOD_ROOT, pngPath).replace(/\\/g, '/');
          px = analyzePixels(tex.rgba, tex.width, tex.height);
          summary.totalTexturesDecoded++;
          // Add key wipes / leaguelogos / shotpower / radar previews to sheet
          if (slug.startsWith('wipe_') || slug.startsWith('leaguelogo_') || slug === 'fe_1' || slug === 'presentation_0' || (slug === 'fe_0' && tex.rx3TextureIndex < 4)) {
            sheetGroups.rx3_wipes_logos_hud.push({
              label: `${slug.slice(0, 10)}#${tex.rx3TextureIndex}:${tex.width}X${tex.height}`,
              width: tex.width,
              height: tex.height,
              rgba: tex.rgba,
              isGrayscale: px.isGrayscale,
            });
          }
        }
        archiveRec.textures.push({
          innerFile: tex.name,
          rx3TextureIndex: tex.rx3TextureIndex,
          rx3SectionIndex: tex.rx3SectionIndex,
          rx3TextureOffset: tex.rx3TextureOffset,
          width: tex.width,
          height: tex.height,
          format: tex.format,
          mipLevels: tex.mipLevels,
          dataSize: tex.dataSize,
          mip0Size: tex.mip0Size,
          previewPng: previewRel,
          ...(px || {}),
        });
      }
    } else {
      // BIGF Apt/UI bundle
      const inner = parseInnerBig(decomp.data);
      if (!inner) {
        archiveRec.containerType = 'RAW';
        safeWriteFile(path.join(unpackDir, `${slug}.bin`), decomp.data);
      } else {
        archiveRec.containerType = inner.magic;
        archiveRec.innerFileCount = inner.numFiles;
        safeWriteFile(path.join(unpackDir, `${slug}_uncompressed.big`), decomp.data);

        for (const f of inner.entries) {
          const isDds = f.data.length >= 128 && f.data.toString('ascii', 0, 4) === 'DDS ';
          const outName = isDds ? `${f.name}.dds` : f.name;
          if (f.size > 0) {
            safeWriteFile(path.join(unpackDir, outName), f.data);
          }
          if (isDds) {
            ensureDir(previewDir);
            const dds = decodeDds(f.data);
            const pngPath = path.join(previewDir, `dds_${f.name}_${dds.width}x${dds.height}.png`);
            safeWriteFile(pngPath, encodePng(dds.rgba, dds.width, dds.height));
            const px = analyzePixels(dds.rgba, dds.width, dds.height);
            const previewRel = path.relative(MOD_ROOT, pngPath).replace(/\\/g, '/');
            archiveRec.textures.push({
              innerFile: f.name,
              innerEntryIndex: f.index,
              innerOffset: f.offset,
              rx3TextureIndex: null,
              rx3TextureOffset: null,
              width: dds.width,
              height: dds.height,
              format: dds.format,
              mipLevels: dds.mipLevels,
              dataSize: dds.dataSize,
              previewPng: previewRel,
              ...px,
            });
            summary.totalTexturesDecoded++;

            const sheetTile = {
              label: `${slug === 'overlaycomponents_9' ? '' : slug.replace('overlay_', '') + ':'}#${f.name} ${dds.width}X${dds.height}`,
              width: dds.width,
              height: dds.height,
              rgba: dds.rgba,
              isGrayscale: px.isGrayscale,
            };
            if (slug === 'overlay_9002') sheetGroups.overlay_9002.push(sheetTile);
            else if (slug === 'overlay_8002') sheetGroups.overlay_8002.push(sheetTile);
            else if (slug === 'overlay_6002' || slug === 'overlay_7002' || slug === 'overlay_7004') sheetGroups.overlay_6002_7002_7004.push(sheetTile);
            else if (slug === 'overlaycomponents_9') {
              if (sheetGroups.overlaycomponents_9_part1.length < 61) sheetGroups.overlaycomponents_9_part1.push(sheetTile);
              else sheetGroups.overlaycomponents_9_part2.push(sheetTile);
            } else if (['overlay_9001', 'overlay_9003', 'overlay_9009', 'overlay_9018', 'overlay_9039', 'overlay_9042', 'overlay_9043', 'overlay_9072', 'overlay_9075', 'overlay_9098', 'overlay_9106', 'overlay_9116'].includes(slug)) {
              sheetGroups.overlay_9xxx_key.push(sheetTile);
            }
          }
        }
      }
    }

    summary.archives.push(archiveRec);
    console.log(`Extracted ${target.relPath} -> ${archiveRec.containerType} (${archiveRec.textures.length} textures)`);
  }

  // Render contact sheets
  renderContactSheet(sheetGroups.overlay_9002, path.join(SHEETS_DIR, 'SHEET_overlay_9002_scorebug.png'), 'OVERLAY_9002 (EA DEFAULT LIVE SCOREBUG) - 25 DDS');
  renderContactSheet(sheetGroups.overlay_8002, path.join(SHEETS_DIR, 'SHEET_overlay_8002_fut_scorebug.png'), 'OVERLAY_8002 (FUT LIVE SCOREBUG) - 20 DDS');
  renderContactSheet(sheetGroups.overlay_6002_7002_7004, path.join(SHEETS_DIR, 'SHEET_overlay_6002_7002_7004.png'), 'OVERLAY_6002 (EPL) + 7002/7004 (BUNDESLIGA)');
  renderContactSheet(sheetGroups.overlaycomponents_9_part1, path.join(SHEETS_DIR, 'SHEET_overlaycomponents_9_part1.png'), 'OVERLAYCOMPONENTS_9 (SHARED EA HUD ATLAS PART 1/2)');
  renderContactSheet(sheetGroups.overlaycomponents_9_part2, path.join(SHEETS_DIR, 'SHEET_overlaycomponents_9_part2.png'), 'OVERLAYCOMPONENTS_9 (SHARED EA HUD ATLAS PART 2/2)');
  renderContactSheet(sheetGroups.overlay_9xxx_key, path.join(SHEETS_DIR, 'SHEET_overlay_9xxx_key.png'), 'KEY 9XXX OVERLAYS (9001/9003/9018/9039/9042/9072/9075/9098/9106/9116)');
  renderContactSheet(sheetGroups.rx3_wipes_logos_hud, path.join(SHEETS_DIR, 'SHEET_rx3_wipes_logos_hud.png'), 'RX3 REPLAY WIPES + LEAGUE LOGOS + SHOTPOWER + RADAR + WATERMARK');

  const indexPath = path.join(EXTRACTED_DIR, 'extraction-index.json');
  fs.writeFileSync(indexPath, JSON.stringify(summary, null, 2));

  const manifest = buildManifest(summary);
  const manifestPath = path.join(MOD_ROOT, 'manifest.json');
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));

  console.log(`\nDONE! Decoded ${summary.totalTexturesDecoded} textures across ${summary.archives.length} archives.`);
  console.log(`Index written to:    ${indexPath}`);
  console.log(`Manifest written to: ${manifestPath} (${manifest.targets.length} documented target textures)`);
  console.log(`Contact sheets:      ${SHEETS_DIR}`);
}

// ============================================================================
// 7. Curated Role & Design Annotation Builder -> manifest.json
// ============================================================================
const TEXTURE_ROLES = {
  // === overlay_9002.big (EA Default / Generic / Kick-Off / Career Live Scorebug) ===
  'overlay_9002': {
    '2':  { priority: 'high',     role: 'scorebug-outer-shadow-bar',       tint: 'overlay-composited-glass', note: '128x32 subtle dark outer shadow/glass rim bar (vis x=17..127); deepen into midnight obsidian shadow with subtle cobalt glow.' },
    '7':  { priority: 'critical', role: 'scorebug-left-slant-glass-cap',   tint: 'overlay-composited-glass', note: '32x32 slanted dark glass left end-cap with diagonal bevel; preserve exact diagonal alpha mask, style obsidian glass + cobalt/volt rim.' },
    '8':  { priority: 'critical', role: 'scorebug-center-glass-bar',       tint: 'overlay-composited-glass', note: '32x32 horizontally tiled dark glass scorebug bar with bottom metallic rim; dark obsidian (#02050d->#071226) + crisp cobalt/volt bottom edge.' },
    '15': { priority: 'critical', role: 'scorebug-team-bar-backing-tile',  tint: 'tint-plate-base',          note: '32x32 flat translucent backing plate for team/score bar (tinted by ApplyColor); keep full coverage, rich cobalt-slate glass tone.' },
    '16': { priority: 'critical', role: 'scorebug-team-bar-slant-cap',     tint: 'tint-plate-base',          note: '32x32 slanted diagonal left/right cap matching #15; MUST preserve exact diagonal alpha mask.' },
    '19': { priority: 'high',     role: 'scorebug-top-edge-bevel-a',       tint: 'overlay-composited-glass', note: '32x32 top 3px opaque edge highlight strip (y=0..2); crisp Electric Volt (#e8ff00) or cobalt-ice top trim line.' },
    '20': { priority: 'high',     role: 'scorebug-top-edge-bevel-b',       tint: 'overlay-composited-glass', note: '32x32 top 3px opaque edge highlight strip (y=0..2); match #19 trim.' },
    '23': { priority: 'critical', role: 'scorebug-clock-slant-cap',        tint: 'tint-plate-base',          note: '32x64 tall slanted diagonal cap for clock/score separator; preserve exact diagonal alpha mask.' },
    '24': { priority: 'critical', role: 'scorebug-clock-backing-plate',    tint: 'tint-plate-base',          note: '32x32 solid backing plate for clock/score box; deep obsidian-cobalt glass so white clock digits pop cleanly.' },
    '27': { priority: 'high',     role: 'scorebug-left-edge-glow',         tint: 'overlay-composited-glass', note: '32x32 soft left-edge horizontal glow (x=0..13); frosted cobalt-ice specular shimmer.' },
    '28': { priority: 'high',     role: 'scorebug-top-glass-sheen',        tint: 'overlay-composited-glass', note: '32x32 top frosted glass highlight (y=0..11); subtle #38bdf8 specular frost.' },
    '31': { priority: 'high',     role: 'scorebug-diagonal-divider-slash', tint: 'overlay-composited-glass', note: '32x32 dark slanted slash divider between score/clock zones; obsidian bevel with thin cobalt/volt accent.' },
    '32': { priority: 'critical', role: 'scorebug-right-slant-glass-plate',tint: 'overlay-composited-glass', note: '64x32 dark slanted glass plate (x=2..63); midnight obsidian + cobalt diagonal facet matching reference.' },
    '34': { priority: 'medium',   role: 'scorebug-1px-top-hairline',       tint: 'overlay-composited-glass', note: '32x32 1px top hairline (y=0); crisp #38bdf8 / #e8ff00 1px rim.' },
    '42': { priority: 'high',     role: 'scorebug-specular-sweep',         tint: 'overlay-composited-glass', note: '128x32 animated/layered specular sweep (x=0..111); sleek icy cobalt-white glass sheen.' },
    '46': { priority: 'critical', role: 'scorebug-solid-accent-bar',       tint: 'tint-plate-base',          note: '32x32 solid opaque fill bar (extra time / league / team accent backing); obsidian-cobalt glass.' },
    '47': { priority: 'critical', role: 'scorebug-solid-accent-slant-cap', tint: 'tint-plate-base',          note: '32x32 opaque slanted end-cap for #46; preserve exact diagonal alpha mask.' },
    '50': { priority: 'high',     role: 'scorebug-translucent-glass-fill', tint: 'overlay-composited-glass', note: '32x32 translucent glass overlay tile; midnight cobalt glass tint.' },
    '51': { priority: 'high',     role: 'scorebug-translucent-slant-cap-a',tint: 'overlay-composited-glass', note: '32x32 translucent slanted bevel cap; preserve exact diagonal alpha mask.' },
    '52': { priority: 'high',     role: 'scorebug-translucent-slant-cap-b',tint: 'overlay-composited-glass', note: '32x32 translucent slanted bevel cap; preserve exact diagonal alpha mask.' },
    '55': { priority: 'critical', role: 'scorebug-added-time-dropdown-bar',tint: 'overlay-composited-glass', note: '32x64 two-zone dropdown/added-time plate (crisp top rim + dark lower bar); dark obsidian glass + Electric Volt (#e8ff00) 2px top accent line!' },
    '56': { priority: 'critical', role: 'scorebug-added-time-slant-cap',   tint: 'overlay-composited-glass', note: '32x64 matching slanted cap for #55; preserve diagonal alpha + crisp volt top rim.' },
    '60': { priority: 'high',     role: 'scorebug-radial-corner-glow',     tint: 'overlay-composited-glass', note: '32x32 curved specular arc highlight; electric ice-blue (#38bdf8) lens rim.' },
    '79': { priority: 'critical', role: 'scorebug-accent-ribbon-direct',   tint: 'direct-color',             note: '64x64 DIRECT-COLORED diagonal ribbon cap (vanilla gold/amber); transform into Midnight Cobalt (#0f2964->#1d4ed8) + Electric Volt (#e8ff00) razor trim! Preserve exact diagonal silhouette.' },
    '86': { priority: 'high',     role: 'scorebug-specular-glare-lens',    tint: 'direct-color',             note: '64x64 radial top-left glossy lens sheen; crisp cool cobalt-white (#e0f2fe) glass specular instead of warm yellow.' },
  },

  // === overlay_8002.big (FUT Live Scorebug) ===
  'overlay_8002': {
    '2':  { priority: 'high',     role: 'fut-scorebug-outer-shadow',       tint: 'overlay-composited-glass', note: 'Same role as 9002:#2.' },
    '7':  { priority: 'high',     role: 'fut-scorebug-left-slant-cap',     tint: 'overlay-composited-glass', note: 'Same role as 9002:#7.' },
    '8':  { priority: 'high',     role: 'fut-scorebug-center-glass-bar',   tint: 'overlay-composited-glass', note: 'Same role as 9002:#8.' },
    '15': { priority: 'high',     role: 'fut-scorebug-team-backing-tile',  tint: 'tint-plate-base',          note: 'Same role as 9002:#15.' },
    '16': { priority: 'high',     role: 'fut-scorebug-team-slant-cap',     tint: 'tint-plate-base',          note: 'Same role as 9002:#16.' },
    '19': { priority: 'high',     role: 'fut-scorebug-top-edge-a',         tint: 'overlay-composited-glass', note: 'Same role as 9002:#19.' },
    '20': { priority: 'high',     role: 'fut-scorebug-top-edge-b',         tint: 'overlay-composited-glass', note: 'Same role as 9002:#20.' },
    '23': { priority: 'high',     role: 'fut-scorebug-clock-slant-cap',    tint: 'tint-plate-base',          note: 'Same role as 9002:#23.' },
    '24': { priority: 'high',     role: 'fut-scorebug-clock-backing',      tint: 'tint-plate-base',          note: 'Same role as 9002:#24.' },
    '27': { priority: 'critical', role: 'fut-scorebug-bottom-glow-direct', tint: 'direct-color',             note: '128x32 DIRECT-COLORED bottom glow (vanilla gold); replace with Midnight Cobalt + Electric Volt glow.' },
    '30': { priority: 'high',     role: 'fut-scorebug-left-glow',          tint: 'overlay-composited-glass', note: 'Same role as 9002:#27.' },
    '33': { priority: 'high',     role: 'fut-scorebug-diagonal-divider',   tint: 'overlay-composited-glass', note: 'Same role as 9002:#31.' },
    '34': { priority: 'high',     role: 'fut-scorebug-right-slant-plate',  tint: 'overlay-composited-glass', note: 'Same role as 9002:#32.' },
    '36': { priority: 'medium',   role: 'fut-scorebug-1px-hairline',       tint: 'overlay-composited-glass', note: 'Same role as 9002:#34.' },
    '44': { priority: 'high',     role: 'fut-scorebug-specular-sweep',     tint: 'overlay-composited-glass', note: 'Same role as 9002:#42.' },
    '48': { priority: 'high',     role: 'fut-scorebug-dark-backing',       tint: 'direct-color',             note: '32x32 solid dark gray backing -> deep obsidian (#040b18).' },
    '49': { priority: 'critical', role: 'fut-scorebug-accent-strip',       tint: 'direct-color',             note: '32x32 vanilla pale yellow strip -> deep Midnight Cobalt (#0f2964) with volt edge.' },
    '50': { priority: 'critical', role: 'fut-scorebug-trapezoid-header',   tint: 'direct-color',             note: '128x32 DIRECT-COLORED gold trapezoid header -> Obsidian Glass + Cobalt diagonal sweep + Volt top/bottom rim! Preserve exact trapezoid alpha mask.' },
    '71': { priority: 'critical', role: 'fut-scorebug-accent-ribbon',      tint: 'direct-color',             note: '64x64 DIRECT-COLORED ribbon (same as 9002:#79) -> Cobalt + Volt.' },
    '79': { priority: 'high',     role: 'fut-scorebug-specular-glare',     tint: 'direct-color',             note: '64x64 radial glare (same as 9002:#86) -> cool cobalt-white sheen.' },
  },

  // === overlay_6002.big (Barclays Premier League Scorebug — DIRECT COLOR!) ===
  'overlay_6002': {
    '5':  { priority: 'critical', role: 'epl-scorebug-logo-chrome-cap',    tint: 'direct-color', note: '128x64 curved left chrome header cap (vis x=0..73); style as Obsidian Glass curved cap with Cobalt specular rim + subtle Volt accent. Preserve exact silhouette!' },
    '11': { priority: 'critical', role: 'epl-scorebug-main-bar-center',    tint: 'direct-color', note: '64x32 DIRECT-COLORED navy metallic main bar -> Obsidian Glass (#02050d->#0f2964) + top frosted specular + 1px bottom Volt/Cobalt rim.' },
    '12': { priority: 'critical', role: 'epl-scorebug-main-bar-curve-in',  tint: 'direct-color', note: '32x32 curved inner end-cap for #11; match exact alpha mask & gradient.' },
    '13': { priority: 'critical', role: 'epl-scorebug-main-bar-curve-out', tint: 'direct-color', note: '64x32 curved outer end-cap for #11; match exact alpha mask & glossy cobalt bevel.' },
    '16': { priority: 'critical', role: 'epl-scorebug-addedtime-bar',      tint: 'direct-color', note: '64x32 DIRECT-COLORED red added-time bar -> Deep Obsidian (#060e1f) with crisp Electric Volt (#e8ff00) 2px top/bottom highlight rails (keeps white text readable!).' },
    '17': { priority: 'critical', role: 'epl-scorebug-addedtime-curve-in', tint: 'direct-color', note: '32x32 inner curved cap for #16; preserve exact alpha mask.' },
    '18': { priority: 'critical', role: 'epl-scorebug-addedtime-curve-out',tint: 'direct-color', note: '64x32 outer curved cap for #16; preserve exact alpha mask.' },
    '21': { priority: 'high',     role: 'epl-scorebug-score-cap-left',     tint: 'direct-color', note: '32x64 white/chrome curved left cap -> frosted Obsidian-Cobalt glass cap (dark enough for dark/light score text? Wait: EPL uses dark text on white scorebox! Keep bright icy frosted silver-blue #dbeafe->#93c5fd or dark-rimmed glass so dark score text stays legible!).' },
    '23': { priority: 'high',     role: 'epl-scorebug-score-cap-right',    tint: 'direct-color', note: '32x64 curved right cap matching #21; keep bright icy frosted silver-cobalt glass for dark EPL score digits!' },
    '26': { priority: 'high',     role: 'epl-scorebug-score-plate-center', tint: 'direct-color', note: '64x64 metallic score center plate (EPL renders dark digits over this plate -> use frosted cool ice-silver #e2e8f0->#cbd5e1 with cobalt bevel + subtle volt bottom line!).' },
    '29': { priority: 'critical', role: 'epl-scorebug-clock-plate-left',   tint: 'direct-color', note: '32x64 navy top + light blue bottom clock plate cap -> Obsidian Cobalt top + icy cobalt-silver bottom.' },
    '30': { priority: 'critical', role: 'epl-scorebug-clock-plate-center', tint: 'direct-color', note: '32x64 tiled clock plate matching #29.' },
    '50': { priority: 'medium',   role: 'epl-scorebug-specular-wing',      tint: 'direct-color', note: '32x64 curved specular wing -> cool cobalt specular highlight.' },
    '53': { priority: 'medium',   role: 'epl-scorebug-corner-bevel',       tint: 'direct-color', note: '32x32 corner bevel -> cobalt-obsidian rim.' },
  },

  // === overlay_7002.big (Bundesliga Scorebug — DIRECT COLOR!) ===
  'overlay_7002': {
    '2':  { priority: 'critical', role: 'bl-scorebug-team-plate-cap',      tint: 'direct-color', note: '32x64 light metallic team bar cap (vis y=0..38; BL uses dark text on light team bar -> use cool frosted ice-glass #e2e8f0->#cbd5e1 with cobalt specular rim!).' },
    '3':  { priority: 'critical', role: 'bl-scorebug-team-plate-stretch',  tint: 'direct-color', note: '32x64 light metallic team bar tile (vis y=0..38); match #2 frosted ice-glass.' },
    '4':  { priority: 'critical', role: 'bl-scorebug-dark-endcap',         tint: 'direct-color', note: '32x64 dark end-cap (vis y=2..36) -> deep Obsidian Glass (#02050d) with cobalt rim.' },
    '9':  { priority: 'critical', role: 'bl-scorebug-clock-plate-cap',     tint: 'direct-color', note: '32x64 dark glossy clock/score cap (vis y=0..38) -> Midnight Obsidian Glass (#040b18->#0f2964) + crisp specular top.' },
    '10': { priority: 'critical', role: 'bl-scorebug-clock-plate-stretch', tint: 'direct-color', note: '32x64 dark glossy clock/score bar tile (vis y=0..38); match #9 with subtle cobalt-volt rim.' },
    '31': { priority: 'critical', role: 'bl-scorebug-red-accent-left',     tint: 'direct-color', note: '32x32 DIRECT-COLORED Bundesliga red block -> Midnight Cobalt (#1d4ed8->#0f2964) with razor Electric Volt (#e8ff00) accent bar!' },
    '32': { priority: 'critical', role: 'bl-scorebug-red-accent-right',    tint: 'direct-color', note: '32x32 DIRECT-COLORED Bundesliga red block -> match #31 Midnight Cobalt + Volt edge!' },
    '45': { priority: 'high',     role: 'bl-scorebug-divider-bevel',       tint: 'direct-color', note: '32x32 vertical bevel divider (vis x=1..14) -> sleek cobalt-steel divider.' },
    '48': { priority: 'medium',   role: 'bl-scorebug-shadow-tile',         tint: 'direct-color', note: '32x32 drop shadow tile -> deep midnight shadow.' },
    '57': { priority: 'critical', role: 'bl-scorebug-crest-disk',          tint: 'direct-color', note: '128x128 DIRECT-COLORED circular emblem disk (vanilla Bundesliga shield) -> Obsidian Glass & Cobalt SUPER LEAGUE circular crest with Electric Volt (#e8ff00) ring & "SL" monogram! Preserve exact circular alpha mask.' },
    '65': { priority: 'high',     role: 'bl-scorebug-radial-glow',         tint: 'direct-color', note: '32x32 radial flare -> crisp #38bdf8 / #e8ff00 broadcast glow.' },
  },

  // === overlay_7004.big (Top-Right TV Broadcast Watermark) ===
  'overlay_7004': {
    '2': { priority: 'critical', role: 'tv-broadcast-watermark-bug', tint: 'direct-color', note: '128x128 semi-transparent top-right TV broadcast watermark (vis x=1..108, y=1..91) -> crisp translucent white/ice + Electric Volt accent "SUPER LEAGUE" / "SL LIVE" TV broadcast bug!' },
  },

  // === overlay_9001.big & overlay_9009.big (Bottom-Left & Bottom-Right Player Name-In-Box HUD) ===
  'overlay_9001': {
    '2':  { priority: 'high',     role: 'player-nib-left-cap',             tint: 'direct-color', note: '32x64 dark slanted glass left cap (vis x=4..31, y=3..57) -> Obsidian Glass + Midnight Cobalt rim.' },
    '3':  { priority: 'high',     role: 'player-nib-center-plate',         tint: 'direct-color', note: '64x64 dark slanted glass nameplate (vis x=0..59, y=3..57) -> Obsidian Glass (#02050d->#071226) + cobalt diagonal sweep + 1px Volt bottom trim.' },
    '4':  { priority: 'high',     role: 'player-nib-right-cap',            tint: 'direct-color', note: '32x64 dark glass stretch/cap (vis y=3..57) -> match #3.' },
    '25': { priority: 'high',     role: 'player-nib-slanted-card',         tint: 'direct-color', note: '128x64 slanted glass card plate (vis x=4..83, y=3..57) -> Obsidian Glass + Cobalt sheen + Volt rim.' },
    '27': { priority: 'high',     role: 'player-nib-stamina-bar-green',    tint: 'direct-color', note: '128x64 diagonal stamina/good fill -> Electric Volt-Emerald (#e8ff00 -> #22c55e) broadcast glow.' },
    '30': { priority: 'high',     role: 'player-nib-stamina-bar-red',      tint: 'direct-color', note: '128x64 diagonal low-stamina/alert fill -> crisp broadcast crimson (#ef4444) with obsidian sheen.' },
  },
  'overlay_9009': {
    '2':  { priority: 'high',     role: 'player-nib-right-cap-a',          tint: 'direct-color', note: 'Identical layout to overlay_9001:#2.' },
    '3':  { priority: 'high',     role: 'player-nib-right-center-plate',   tint: 'direct-color', note: 'Identical layout to overlay_9001:#3.' },
    '4':  { priority: 'high',     role: 'player-nib-right-cap-b',          tint: 'direct-color', note: 'Identical layout to overlay_9001:#4.' },
    '25': { priority: 'high',     role: 'player-nib-right-slanted-card',   tint: 'direct-color', note: 'Identical layout to overlay_9001:#25.' },
    '27': { priority: 'high',     role: 'player-nib-right-stamina-green',  tint: 'direct-color', note: 'Identical layout to overlay_9001:#27.' },
    '30': { priority: 'high',     role: 'player-nib-right-stamina-red',    tint: 'direct-color', note: 'Identical layout to overlay_9001:#30.' },
  },

  // === overlay_9075.big (Goal / Score Update Banner) ===
  'overlay_9075': {
    '17': { priority: 'critical', role: 'goal-update-banner-plate',        tint: 'overlay-composited-glass', note: '256x64 wide slanted broadcast goal banner plate (vis center x=75..180, subtle wings across 0..255) -> Obsidian Glass + Midnight Cobalt diagonal chevrons + razor Electric Volt (#e8ff00) border! Keep text center dark.' },
    '18': { priority: 'high',     role: 'goal-update-banner-cap-left',     tint: 'overlay-composited-glass', note: '32x32 dark left end-cap -> Obsidian Cobalt glass.' },
    '19': { priority: 'high',     role: 'goal-update-banner-cap-right',    tint: 'overlay-composited-glass', note: '32x32 dark tile -> Obsidian Cobalt glass.' },
  },

  // === overlay_9003.big (Penalty Shootout Scorebug) ===
  'overlay_9003': {
    '32': { priority: 'critical', role: 'penalty-shootout-header-ribbon',  tint: 'direct-color', note: '128x32 DIRECT-COLORED gold trapezoid header (same shape as 8002:#50) -> Obsidian Glass + Midnight Cobalt sweep + Volt accent!' },
    '29': { priority: 'high',     role: 'penalty-shootout-bar-tile',       tint: 'overlay-composited-glass', note: '32x64 same two-tone bar as 9002:#55.' },
    '30': { priority: 'high',     role: 'penalty-shootout-slant-cap',      tint: 'overlay-composited-glass', note: '32x64 same slanted cap as 9002:#56.' },
    '39': { priority: 'medium',   role: 'penalty-miss-orb',                tint: 'direct-color', note: '32x32 glossy red miss indicator orb (vis x=2..23, y=2..23).' },
    '42': { priority: 'medium',   role: 'penalty-score-orb',               tint: 'direct-color', note: '32x32 glossy green/volt goal indicator orb (vis x=2..23, y=2..23).' },
  },

  // === overlay_9098.big (Goal Line Technology) ===
  'overlay_9098': {
    '6':  { priority: 'high',     role: 'goalline-tech-banner-bg',         tint: 'direct-color', note: '256x64 wide slanted metallic plate -> Obsidian Glass + Midnight Cobalt sweep + Volt top accent.' },
    '12': { priority: 'high',     role: 'goalline-tech-banner-plate',      tint: 'direct-color', note: '256x64 dark brushed bevel plate -> Deep Obsidian Glass (#02050d->#0f2964) with crisp specular top edge.' },
    '18': { priority: 'medium',   role: 'goalline-tech-specular-overlay',  tint: 'overlay-composited-glass', note: '256x64 diagonal sheen overlay -> cool cobalt specular.' },
  },

  // === overlay_9106.big (Substitution Banner) ===
  'overlay_9106': {
    '12': { priority: 'high',     role: 'substitution-off-red-banner',     tint: 'direct-color', note: '512x64 horizontal red sub-off gradient bar -> Obsidian Glass with subtle crimson-rose right sweep.' },
    '18': { priority: 'high',     role: 'substitution-on-green-banner',    tint: 'direct-color', note: '512x64 horizontal green sub-on gradient bar -> Obsidian Glass with crisp Electric Volt-emerald (#e8ff00/#22c55e) right sweep.' },
    '23': { priority: 'high',     role: 'substitution-secondary-banner',   tint: 'direct-color', note: '256x64 sub bar -> Obsidian Glass with crimson/cobalt broadcast glow.' },
  },

  // === overlaycomponents_9.big (Master Shared Lower-Third / Goal / Card / Sub / Stats Atlas) ===
  'overlaycomponents_9': {
    '95':  { priority: 'critical', role: 'lower-third-ea-sports-badge',       tint: 'direct-color', note: '128x32 "EA SPORTS" broadcast badge (vis full 128x32) -> crisp "SUPER LEAGUE" Obsidian/Ice + Volt badge! High visibility on lower-thirds!' },
    '97':  { priority: 'critical', role: 'lower-third-fut-header-strip',      tint: 'direct-color', note: '256x32 "FIFA 16 ULTIMATE TEAM" strip -> "SUPER LEAGUE" Cobalt/Obsidian header strip with Electric Volt accent!' },
    '319': { priority: 'critical', role: 'lower-third-wide-brand-banner',     tint: 'direct-color', note: '512x64 wide trapezoid "FIFA 16 ULTIMATE TEAM" banner -> "SUPER LEAGUE" Obsidian Glass + Cobalt diagonal facet + Electric Volt trim! Preserve trapezoid silhouette!' },
    '321': { priority: 'critical', role: 'lower-third-emblem-trapezoid',      tint: 'direct-color', note: '256x64 "FUT 16" trapezoid badge -> "SUPER LEAGUE" / "SL" Obsidian-Cobalt-Volt emblem! Preserve trapezoid alpha.' },
    '44':  { priority: 'critical', role: 'lower-third-gold-swoosh-ribbon',    tint: 'direct-color', note: '256x64 curved gold swoosh ribbon (vis y=0..51) -> Midnight Cobalt (#1d4ed8) + Electric Volt (#e8ff00) sleek broadcast swoosh! Preserve exact curve alpha.' },
    '60':  { priority: 'critical', role: 'lower-third-gold-bar-plate',        tint: 'direct-color', note: '128x32 slanted gold bar plate -> Obsidian-Cobalt glossy glass plate + Electric Volt 2px accent.' },
    '124': { priority: 'critical', role: 'lower-third-gold-stretch-a',        tint: 'direct-color', note: '256x32 metallic gold stretch bar -> Midnight Cobalt (#0f2964->#1d4ed8) glass bar with subtle Volt highlight.' },
    '126': { priority: 'critical', role: 'lower-third-gold-stretch-b',        tint: 'direct-color', note: '256x32 metallic gold stretch bar -> match #124.' },
    '129': { priority: 'high',     role: 'lower-third-gold-slant-cap',        tint: 'direct-color', note: '32x64 slanted gold end-cap -> match #124 Cobalt/Obsidian.' },
    '156': { priority: 'critical', role: 'crest-housing-glass-ring',          tint: 'overlay-composited-glass', note: '128x128 circular glass team crest housing -> dark obsidian ring with frosted cobalt rim & subtle Volt specular glint.' },
    '158': { priority: 'critical', role: 'crest-housing-gold-disk',           tint: 'direct-color', note: '128x128 circular gold disk behind crest -> Obsidian Glass + Midnight Cobalt radial metallic disk + Volt rim!' },
    '162': { priority: 'high',     role: 'crest-housing-dark-core',           tint: 'direct-color', note: '128x128 circular obsidian backing disk -> pure deep #02050d with subtle radial cobalt rim.' },
    '191': { priority: 'high',     role: 'lower-third-gold-bevel-corner',     tint: 'direct-color', note: '128x128 gold/dark diagonal split corner -> Obsidian Glass + Midnight Cobalt top bevel + Volt divider line.' },
    '291': { priority: 'critical', role: 'lower-third-wide-gold-swoosh',      tint: 'direct-color', note: '512x64 wide curved gold swoosh -> Midnight Cobalt + Electric Volt (#e8ff00) razor broadcast sweep! Preserve exact curve alpha.' },
    '395': { priority: 'critical', role: 'lower-third-gold-card-plate',       tint: 'direct-color', note: '128x64 solid gold highlight plate -> Obsidian-Cobalt glass plate with Volt top/bottom border (dark center keeps text legible!).' },
    '40':  { priority: 'critical', role: 'lower-third-swoosh-ribbon-gray',    tint: 'overlay-composited-glass', note: '256x32 curved broadcast ribbon across Goal/Card/Sub lower-thirds -> Cobalt-Ice glass sweep with crisp Electric Volt edge!' },
    '54':  { priority: 'high',     role: 'lower-third-swoosh-specular',       tint: 'overlay-composited-glass', note: '256x32 translucent diagonal swoosh highlight -> cool #38bdf8 specular.' },
    '57':  { priority: 'critical', role: 'scoreline-bar-main-plate',          tint: 'overlay-composited-glass', note: '128x32 slanted scoreline main plate (used by Goal/Booking/Sub/MatchSummary) -> Obsidian Glass (#040b18->#0f2964) with crisp top specular!' },
    '64':  { priority: 'high',     role: 'scoreline-bar-glass-sheen',         tint: 'overlay-composited-glass', note: '128x32 glossy glass sheen overlay for scoreline bar -> frosted cobalt-white specular.' },
    '67':  { priority: 'high',     role: 'scoreline-bar-top-shadow',          tint: 'overlay-composited-glass', note: '128x32 dark top edge shadow bar -> deep obsidian (#02050d) with thin cobalt rim.' },
    '75':  { priority: 'critical', role: 'scoreline-info-bottom-bg',          tint: 'overlay-composited-glass', note: '128x32 slanted dark lower-third background plate -> deep Obsidian Glass (#030816->#091a3a) for crisp white text contrast!' },
    '78':  { priority: 'high',     role: 'scoreline-info-edge-frame',         tint: 'overlay-composited-glass', note: '128x32 slanted edge border -> cobalt-ice & thin Electric Volt highlight.' },
    '89':  { priority: 'high',     role: 'scoreline-info-accent-plate',       tint: 'direct-color',             note: '128x32 cool slate-blue slanted lower-third plate -> Midnight Cobalt glass (#0f2964->#1d4ed8) + Volt 1px underline.' },
    '113': { priority: 'high',     role: 'lower-third-mid-bar-a',             tint: 'overlay-composited-glass', note: '128x32 horizontal lower-third translucent bar -> Obsidian Cobalt glass.' },
    '116': { priority: 'high',     role: 'lower-third-mid-bar-b',             tint: 'overlay-composited-glass', note: '128x32 horizontal lower-third bar with bevel -> Obsidian Cobalt glass.' },
    '135': { priority: 'high',     role: 'lower-third-sub-bar-a',             tint: 'overlay-composited-glass', note: '128x32 dark lower-third bar -> Obsidian Glass.' },
    '138': { priority: 'high',     role: 'lower-third-sub-bar-b',             tint: 'overlay-composited-glass', note: '128x32 dark lower-third bar -> Obsidian Glass.' },
    '173': { priority: 'high',     role: 'lower-third-top-volt-glow-bar',     tint: 'direct-color',             note: '128x32 top glow edge bar -> crisp Electric Volt (#e8ff00) + Cobalt specular rim!' },
    '184': { priority: 'high',     role: 'lower-third-split-panel-corner',    tint: 'overlay-composited-glass', note: '128x128 slanted white-bordered dark panel corner -> Obsidian Glass + Electric Volt diagonal edge!' },
    '214': { priority: 'high',     role: 'lower-third-upper-swoosh-white',    tint: 'overlay-composited-glass', note: '256x32 crisp upper curved accent swoosh -> icy cobalt-white + subtle Volt tip.' },
    '217': { priority: 'high',     role: 'lower-third-upper-swoosh-glass',    tint: 'overlay-composited-glass', note: '256x32 frosted glass swoosh backing -> Midnight Cobalt glass.' },
    '228': { priority: 'high',     role: 'stats-panel-large-glass-bg',        tint: 'overlay-composited-glass', note: '128x256 large stats/standings/lineup panel glass backdrop -> deep Obsidian Glass (#02050d->#0a1d44) gradient.' },
    '235': { priority: 'high',     role: 'stats-panel-header-bar',            tint: 'overlay-composited-glass', note: '256x32 horizontal header bar -> Midnight Cobalt glass.' },
    '247': { priority: 'high',     role: 'stats-panel-dark-strip',            tint: 'overlay-composited-glass', note: '128x32 dark obsidian strip with rim -> #02050d + cobalt rim.' },
    '269': { priority: 'high',     role: 'stats-panel-row-bar',               tint: 'overlay-composited-glass', note: '128x32 row highlight bar -> dark cobalt translucent glass.' },
    '285': { priority: 'high',     role: 'lower-third-thin-accent-arc',       tint: 'overlay-composited-glass', note: '256x32 razor-thin curved highlight arc -> crisp Electric Volt (#e8ff00) broadcast streak!' },
    '288': { priority: 'high',     role: 'lower-third-bold-accent-arc',       tint: 'overlay-composited-glass', note: '256x64 bold curved accent ribbon -> Midnight Cobalt + Volt edge highlight.' },
    '313': { priority: 'medium',   role: 'lower-third-corner-bevel-cap',      tint: 'overlay-composited-glass', note: '64x64 curved white corner accent -> Cobalt-Ice glass.' },
    '316': { priority: 'high',     role: 'lower-third-diagonal-glass-plate',  tint: 'overlay-composited-glass', note: '128x64 frosted diagonal glass plate -> Midnight Cobalt obsidian glass.' },
    '344': { priority: 'high',     role: 'lower-third-top-highlight-plate',   tint: 'overlay-composited-glass', note: '128x32 dark plate with crisp top highlight -> Obsidian Glass + Volt/Ice top edge.' },
    '347': { priority: 'high',     role: 'lower-third-bar-backing',           tint: 'overlay-composited-glass', note: '128x32 dark translucent bar -> Obsidian Cobalt glass.' },
    '352': { priority: 'high',     role: 'lower-third-wide-dark-bar',         tint: 'overlay-composited-glass', note: '256x32 wide dark bar -> deep Obsidian Glass (#02050d->#071226) + subtle cobalt edge.' },
    '365': { priority: 'high',     role: 'lower-third-wide-bevel-bar',        tint: 'overlay-composited-glass', note: '256x32 wide dark glass bar with specular top -> Obsidian Cobalt glass.' },
    '402': { priority: 'high',     role: 'lower-third-wide-shadow-bar',       tint: 'overlay-composited-glass', note: '256x32 wide shadow/dark backdrop -> deep Obsidian.' },
  },

  // === RX3 3D Replay Wipes & In-Game Presentation HUD (data_graphic2.big) ===
  'wipe_0_10_textures': {
    'glow_color':   { priority: 'critical', role: 'replay-wipe-3d-lens-flare',  tint: 'direct-color', note: '128x128 DXT5 (8 mips!) 3D Replay Wipe diagonal lens flare -> Midnight Cobalt (#1d4ed8/#38bdf8) + Electric Volt (#e8ff00) broadcast flash! MUST regenerate all 8 mips.' },
    'ringgray':     { priority: 'critical', role: 'replay-wipe-3d-ring-metal',  tint: 'direct-color', note: '64x64 DXT1 (7 mips!) metallic 3D wipe ring -> Obsidian Cobalt anodized steel with Electric Volt accent band! MUST regenerate all 7 mips.' },
    'filament':     { priority: 'critical', role: 'replay-wipe-3d-light-streak',tint: 'direct-color', note: '64x32 DXT5 (1 mip) glowing wipe light filament -> Electric Volt (#e8ff00) core + cyan-cobalt halo!' },
    'dust':         { priority: 'high',     role: 'replay-wipe-3d-particles',   tint: 'direct-color', note: '64x64 DXT5 (7 mips!) bokeh dust particles -> icy Cobalt (#38bdf8) + subtle Volt sparks! MUST regenerate all 7 mips.' },
    'ballwhite':    { priority: 'high',     role: 'replay-wipe-3d-ball-shell',  tint: 'direct-color', note: '32x32 DXT1 (6 mips!) 3D wipe sphere surface -> sleek Midnight Cobalt metallic!' },
  },
  'wipe_0_1_textures': {
    'glow_color':   { priority: 'critical', role: 'replay-wipe-3d-alt-flare',   tint: 'direct-color', note: '128x128 DXT5 (8 mips!) alt 3D Replay Wipe flare -> match wipe_0_10_textures:glow_color! MUST regenerate all 8 mips.' },
  },
  'fe_1': {
    'shotpowerbar_0': { priority: 'critical', role: 'shot-power-bar-frame-home',   tint: 'direct-color', note: '256x16 A8R8G8B8 (1 mip) left-aligned shot power bar glass frame (vis x=1..233, y=0..14) -> Obsidian Glass + Cobalt metallic rim + crisp Volt end tick! Preserve exact inner transparent cutout!' },
    'shotpowerbar_4': { priority: 'critical', role: 'shot-power-bar-frame-away',   tint: 'direct-color', note: '256x16 A8R8G8B8 (1 mip) right-aligned mirrored shot power bar frame (vis x=22..254, y=0..14) -> mirror of shotpowerbar_0! Preserve exact cutout!' },
    'shotpowerbar_6': { priority: 'high',     role: 'shot-power-bar-compact-left', tint: 'direct-color', note: '256x16 A8R8G8B8 (1 mip) compact left power bar frame (vis x=1..169, y=0..14) -> match Obsidian/Cobalt style!' },
    'shotpowerbar_7': { priority: 'high',     role: 'shot-power-bar-compact-right',tint: 'direct-color', note: '256x16 A8R8G8B8 (1 mip) compact right power bar frame (vis x=6..174, y=0..14) -> match Obsidian/Cobalt style!' },
    'shotpowerbar_1': { priority: 'high',     role: 'shot-power-fill-low',         tint: 'direct-color', note: '8x8 A8R8G8B8 (vis y=0..5) power meter fill -> Midnight Cobalt (#38bdf8) -> Electric Volt (#e8ff00) gradient.' },
    'shotpowerbar_2': { priority: 'high',     role: 'shot-power-fill-mid',         tint: 'direct-color', note: '8x8 A8R8G8B8 (vis y=0..5) power meter fill -> Electric Volt (#e8ff00) bright energy bar.' },
    'shotpowerbar_3': { priority: 'high',     role: 'shot-power-fill-high',        tint: 'direct-color', note: '8x8 A8R8G8B8 (vis y=0..5) power meter fill -> Electric Volt -> amber/crimson overdrive.' },
  },
  'fe_0': {
    'radar_00': { priority: 'high', role: 'radar-pitch-2d-wide',    tint: 'direct-color', note: '256x128 DXT5 (1 mip) 2D radar pitch (vis x=31..226, y=6..123) -> translucent Obsidian Glass pitch with crisp Cobalt/Ice pitch lines & subtle Volt center circle!' },
    'radar_01': { priority: 'high', role: 'radar-pitch-3d-wide',    tint: 'direct-color', note: '256x128 DXT5 (1 mip) perspective 3D radar pitch (vis x=11..246, y=4..124) -> match radar_00!' },
    'radar_02': { priority: 'high', role: 'radar-pitch-2d-tall',    tint: 'direct-color', note: '256x256 DXT5 (1 mip) vertical 2D radar pitch (vis x=70..187, y=29..224) -> match radar_00!' },
    'radar_03': { priority: 'high', role: 'radar-pitch-3d-tall',    tint: 'direct-color', note: '256x256 DXT5 (1 mip) vertical 3D radar pitch (vis x=47..210, y=40..219) -> match radar_00!' },
    'radar_23': { priority: 'medium', role: 'radar-pitch-2d-wide-b',tint: 'direct-color', note: '256x128 DXT5 (1 mip) alternate 2D wide radar (vis x=36..221, y=9..119) -> match radar_00.' },
    'radar_24': { priority: 'medium', role: 'radar-pitch-3d-wide-b',tint: 'direct-color', note: '256x128 DXT5 (1 mip) alternate 3D wide radar (vis x=18..241, y=7..121) -> match radar_01.' },
    'radar_25': { priority: 'medium', role: 'radar-pitch-2d-tall-b',tint: 'direct-color', note: '256x256 DXT5 (1 mip) alternate 2D tall radar (vis x=73..183, y=34..219) -> match radar_02.' },
    'radar_26': { priority: 'medium', role: 'radar-pitch-3d-tall-b',tint: 'direct-color', note: '256x256 DXT5 (1 mip) alternate 3D tall radar (vis x=51..206, y=44..215) -> match radar_03.' },
  },
};

function buildManifest(summary) {
  const tierMap = {
    overlay_9002: 1,
    overlay_8002: 1,
    overlay_6002: 1,
    overlay_7002: 1,
    overlay_7004: 1,
    overlaycomponents_9: 1,
    overlay_9001: 2,
    overlay_9009: 2,
    overlay_9075: 2,
    overlay_9003: 2,
    overlay_9098: 2,
    overlay_9106: 2,
    wipe_0_10_textures: 3,
    wipe_0_1_textures: 3,
    fe_1: 3,
    fe_0: 3,
  };

  const targets = [];
  for (const arch of summary.archives) {
    const slug = path.basename(arch.bigPath).replace(/\.[^.]+$/, '');
    const tier = tierMap[slug];
    if (!tier) continue;
    const roleMap = TEXTURE_ROLES[slug] || {};
    const bhFile = arch.sourceBig.replace(/\.big$/i, '.bh');

    for (const tex of arch.textures) {
      const key = String(tex.innerFile);
      const spec = roleMap[key];
      // For overlaycomponents_9 / overlay_9003 / fe_0 / wipe_*, only include curated target textures in primary targets list (all 400 remain in extracted/extraction-index.json)
      if (!spec) continue;
      targets.push({
        id: `${slug}__${key}`,
        tier,
        priority: spec.priority,
        series: arch.series,
        sourceBig: arch.sourceBig,
        bhFile,
        bigPath: arch.bigPath,
        originalPath: arch.originalPath,
        containerType: arch.containerType,
        isChunkzip: arch.isChunkzip,
        chunkzipMeta: arch.chunkzipMeta,
        innerFile: tex.innerFile,
        innerEntryIndex: tex.innerEntryIndex ?? null,
        innerOffset: tex.innerOffset ?? null,
        rx3TextureIndex: tex.rx3TextureIndex ?? null,
        rx3SectionIndex: tex.rx3SectionIndex ?? null,
        rx3TextureOffset: tex.rx3TextureOffset ?? null,
        width: tex.width,
        height: tex.height,
        format: tex.format,
        mipLevels: tex.mipLevels,
        dataSize: tex.dataSize,
        role: spec.role,
        tintingBehavior: spec.tint,
        previewPng: tex.previewPng,
        originalUnpackedFile: arch.containerType === 'RX3l'
          ? `extracted/unpacked/${slug}/${path.basename(arch.bigPath)}`
          : `extracted/unpacked/${slug}/${tex.innerFile}.dds`,
        pixelBounds: {
          bbox: tex.bbox,
          visibleBbox: tex.visibleBbox,
          alphaCoveragePct: tex.alphaCoveragePct,
          opaquePct: tex.opaquePct,
          avgRgb: tex.avgRgb,
          isGrayscale: tex.isGrayscale,
        },
        designNote: spec.note,
      });
    }
  }

  return {
    version: '1.0.0',
    generatedAt: summary.generatedAt,
    fifaDir: summary.fifaDir,
    modRoot: 'fifa16-broadcast-mod',
    totalExtractedArchives: summary.archives.length,
    totalDecodedTextures: summary.totalTexturesDecoded,
    totalModTargetTextures: targets.length,
    affectedBhFiles: ['data_front_end.bh', 'data_graphic2.bh'],
    overlaySeriesMapping: {
      '9xxx': {
        name: 'EA Sports Default / Generic Broadcast',
        sharedAtlas: 'data/ui/game/globalcomponents/overlaycomponents_9/overlaycomponents_9.big',
        scorebug: 'data/ui/game/overlays/overlay_9002.big',
        usedIn: 'Kick-Off, Friendlies, Career Mode (non-EPL/non-Bundesliga, incl. La Liga, Serie A, Ligue 1, Champions Cup, Cups, Internationals), Online Friendlies. Also supplies shared lower-third components to 8xxx.',
        note: 'Lower-thirds (overlay_9012 Goal, 9013 Card, 9015 Half/Full-Time, 9020 Officials, 9021 Subs, 9073/9074 Dropdowns) contain 0 DDS internally and pull ALL their textures from overlaycomponents_9.big! overlay_9004 (ea_live_watermark) is pure vector Apt (0 DDS).',
      },
      '8xxx': {
        name: 'FIFA Ultimate Team (FUT)',
        sharedAtlas: 'data/ui/game/globalcomponents/overlaycomponents_9/overlaycomponents_9.big',
        scorebug: 'data/ui/game/overlays/overlay_8002.big',
        usedIn: 'FUT matches (13 override .big files; shares overlaycomponents_9.big).',
      },
      '6xxx': {
        name: 'Barclays Premier League (EPL)',
        sharedAtlas: 'data/ui/game/globalcomponents/overlaycomponents_6/overlaycomponents_6.big',
        scorebug: 'data/ui/game/overlays/overlay_6002.big',
        usedIn: 'Premier League matches (including Kick-Off matches between two EPL clubs!).',
      },
      '7xxx': {
        name: 'Bundesliga',
        sharedAtlas: 'data/ui/game/globalcomponents/overlaycomponents_7/overlaycomponents_7.big',
        scorebug: 'data/ui/game/overlays/overlay_7002.big',
        tvWatermark: 'data/ui/game/overlays/overlay_7004.big',
        usedIn: 'Bundesliga matches (including Kick-Off matches between two Bundesliga clubs!).',
      },
    },
    tintSystemNote: 'CRITICAL FOR @f16-designer: In overlay_9002 and overlaycomponents_9, FIFA 16 runs ColorUtil.HexToTransform / Color.setTransform on mcTint sub-clips (e.g. Default 0x64131a24, France, Spain, Italy), while compositing semi-transparent glossy glass/bevel/specular DDS layers ON TOP and rendering direct-color banners/ribbons directly. Every target texture is tagged with tintingBehavior ("direct-color", "overlay-composited-glass", or "tint-plate-base"). ALWAYS preserve the exact alpha silhouette mask (pixelBounds.bbox / visibleBbox) and never paint bright yellow behind white text zones. Note: in overlay_6002 (#21/#23/#26) and overlay_7002 (#2/#3), FIFA 16 draws dark text on light metallic plates, so keep those specific light plates cool frosted ice-silver (#e2e8f0->#cbd5e1) with cobalt/volt edges for 100% legibility!',
    contactSheets: {
      overlay_9002_scorebug: 'extracted/previews/_sheets/SHEET_overlay_9002_scorebug.png',
      overlay_8002_fut_scorebug: 'extracted/previews/_sheets/SHEET_overlay_8002_fut_scorebug.png',
      overlay_6002_7002_7004: 'extracted/previews/_sheets/SHEET_overlay_6002_7002_7004.png',
      overlaycomponents_9_part1: 'extracted/previews/_sheets/SHEET_overlaycomponents_9_part1.png',
      overlaycomponents_9_part2: 'extracted/previews/_sheets/SHEET_overlaycomponents_9_part2.png',
      overlay_9xxx_key: 'extracted/previews/_sheets/SHEET_overlay_9xxx_key.png',
      rx3_wipes_logos_hud: 'extracted/previews/_sheets/SHEET_rx3_wipes_logos_hud.png',
    },
    binarySpecs: {
      chunkzipV2: {
        headerSize: 32,
        magic: 'chunkzip',
        endianness: 'big-endian',
        fields: 'magic(8), version(4=2), uncompSize(4), maxChunkSize(4: 0x2d000 for UI .big, 0x40000 for .rx3), numChunks(4), alignment(4=16), flags(4=0)',
        chunkLayout: 'Starting at pos=32, for each chunk i: dataStart = ceil((pos + 8) / alignment) * alignment; write 8-byte header at dataStart - 8: [BE uint32 compSize, BE uint32 isCompressed (1=raw deflate zlib.deflateRawSync, 0=uncompressed)]; write chunk payload at dataStart; pos = dataStart + compSize. Zero-pad gaps.',
        verified: true,
      },
      innerBigf: {
        magic: 'BIGF',
        headerFields: 'magic(4="BIGF"), archiveSize(4 LE), numFiles(4 BE), headerSize(4 BE)',
        entryFields: 'offset(4 BE), size(4 BE), null-terminated ASCII name',
        ddsNotes: 'All UI overlay textures inside BIGF are standard 128-byte-header DDS files (DXT5 or A8R8G8B8), mipLevels=1, stored uncompressed inside BIGF, then the entire BIGF is chunkzip v2 compressed.',
      },
      rx3lV4: {
        magic: 'RX3l',
        endianness: 'little-endian',
        headerFields: 'magic(4="RX3l"), version(4=4), totalSize(4), numSections(4), then numSections x 16-byte descriptors [sig(4), offset(4), size(4), pad(4=0)]',
        textureSectionSig: '0x7a0b60da',
        nameSectionSig: '0x4c9b9eb2',
        imageDirSig: '0x6bd085dc',
        textureHeader: '16 bytes: sectionSize(4), dimType(1: 1=2D, 3=Cube), formatCode(1: 0=DXT1, 1=DXT3, 2=DXT5, 3=A8R8G8B8), unk(2=1), width(2), height(2), depth(2=1), mipLevels(2). Followed by mipLevels blocks of [16-byte mip header: rowPitch(4), numRows(4), mipByteSize(4), pad(4=0)] + mipByteSize pixel bytes, padded to 16-byte boundary.',
        mipmapWarning: 'wipe_0_10_textures.rx3 and wipe_0_1_textures.rx3 have mipLevels=6..8! MUST regenerate every mip level (or use FifaLibrary16.dll Rx3Image.SetBitmap which generates full mipmaps cleanly!).',
      },
      bhFile: {
        magic: 'ViV4',
        headerFields: 'magic(4="ViV4"), fileSize(4 LE), numFiles(4 BE), headerSize(4 BE)',
        entrySize: 20,
        entryFields: 'offset(4 BE), compSize(4 BE), uncompSize(4 BE), hash(8 bytes)',
        externalHideRule: 'Verified via FifaLibrary.BhFile.Hide(relPath): zeroes the 8-byte hash (00-00-00-00-00-00-00-00) at entry 16 + idx*20, leaving offset/size and all other entries 100% untouched. FIFA 16 then loads the loose file from D:\\OnlineCareer\\FIFA 16\\<relPath>.',
      },
      fifaLibrary16DotNet: {
        dllPath: 'C:\\Program Files (x86)\\Fifa Master\\Creation Master 16\\FifaLibrary16.dll',
        architecture: 'X86 (32-bit .NET CLR v4.0.30319) — MUST invoke via C:\\Windows\\SysWOW64\\WindowsPowerShell\\v1.0\\powershell.exe',
        verifiedClasses: {
          'FifaLibrary.BhFile': [
            'ctor(String fileName)',
            'Int32 GetArchivedFileIndex(String fileName)',
            'Boolean Hide(String fileName)',
            'Boolean IsHidden(Int32 fileIndex)',
            'Boolean Restore(String fileName, Int32 fileIndex)',
            'Void Regenerate(String bigFileName, Boolean hideExternalFiles)',
            'Boolean Save()',
          ],
          'FifaLibrary.Rx3File': [
            'Boolean Load(String fileName)',
            'Rx3Image[] Images',
            'Boolean ReplaceBitmaps(Bitmap[] bitmaps)',
            'Boolean Save(String fileName, Boolean saveBitmaps, Boolean saveVertex)',
          ],
          'FifaLibrary.Rx3Image': [
            'Rx3ImageHeader Header (Width, Height, ImageType, NMipMaps, FileSize)',
            'Bitmap GetBitmap()',
            'Boolean SetBitmap(Bitmap bitmap)',
          ],
          'FifaLibrary.DdsFile': [
            'Boolean Load(String fileName)',
            'Bitmap GetBitmap()',
            'Void ReplaceBitmap(Bitmap bitmap)',
            'Boolean Save(String fileName)',
          ],
          'FifaLibrary.FifaBigFile': [
            'ctor(String fileName)',
            'FifaFileHeader[] Headers',
            'Void ImportReplacingFile(String path, Int32 fileIndex)',
            'Void Save()',
          ],
        },
        enums: {
          EImageType: { DXT1: 0, DXT3: 1, DXT5: 2, A8R8G8B8: 3 },
          ECompressionMode: { None: 0, Compressed_10FB: 1, Chunkzip: 2, Chunkzip2: 3, Chunkref: 4, Chunkref2: 5, EASF: 6, Chunklzma: 7 },
        },
      },
    },
    targets,
  };
}

main();
