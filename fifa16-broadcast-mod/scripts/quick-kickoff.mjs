#!/usr/bin/env node
/**
 * FIFA 16 Instant Kick-Off & Team Pre-Selection Configurator
 *
 * STRICT SAFETY BOUNDARY:
 * - NEVER modifies binary executables (fifa16.exe, *.dll, *.bin).
 * - Uses ONLY documented FIFA 16 configuration files:
 *     1) cl.ini (Aardvark config loaded natively by LoadAArdvarkFiles in fifa16.exe)
 *     2) Optional data/ui/nav/bootcommonflow.nav & data/ui/nav/mainfeflow.nav JSON statecharts
 *        (with surgical per-entry .bh hash hide/restore that preserves other mods like Broadcast HUD).
 *
 * CLI examples:
 *   node fifa16-broadcast-mod/scripts/quick-kickoff.mjs --home 243 --away 21
 *   node fifa16-broadcast-mod/scripts/quick-kickoff.mjs --home "Real Madrid" --away "FC Bayern" --mode kickoff --nav-skip
 *   node fifa16-broadcast-mod/scripts/quick-kickoff.mjs --home 243 --away 21 --mode match --half-length 6
 *   node fifa16-broadcast-mod/scripts/quick-kickoff.mjs --restore
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { FIFA16_TEAM_IDS, resolveFifa16TeamId } from '../../src/fifa16-export-core.mjs';

// Dual-environment module path: real ESM uses import.meta.url; when this
// module is inlined into an esbuild CJS bundle, import.meta.url is gone and
// the CJS wrapper's module.filename stands in (no crash at module init).
const __filename = (typeof module !== 'undefined' && module && typeof module.filename === 'string')
  ? module.filename
  : fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MOD_ROOT = path.resolve(__dirname, '..');

export const DEFAULT_FIFA16_DIR = 'D:\\SuperLeague\\FIFA 16';
export const DEFAULT_BACKUP_DIR = path.join(MOD_ROOT, 'quickmatch-backup');
export const DEFAULT_LOCALE = 'eng,us';

/**
 * Common shorthand / German / English aliases for Super League clubs.
 * Normalized via normalizeLookupKey() before lookup.
 */
export const CLUB_ALIASES = Object.freeze({
  'real': 243,
  'real madrid cf': 243,
  'rma': 243,
  'barca': 241,
  'barcelona': 241,
  'fcb': 21,
  'bayern': 21,
  'fc bayern': 21,
  'bayern munchen': 21,
  'bayern munich': 21,
  'fc bayern munich': 21,
  'atletico': 240,
  'atleti': 240,
  'bvb': 22,
  'dortmund': 22,
  'leverkusen': 32,
  'bayer leverkusen': 32,
  'leipzig': 112172,
  'frankfurt': 1824,
  'sge': 1824,
  'man city': 10,
  'mancity': 10,
  'city': 10,
  'man united': 11,
  'man utd': 11,
  'manchester utd': 11,
  'fc arsenal': 1,
  'gunners': 1,
  'fc chelsea': 5,
  'fc liverpool': 9,
  'tottenham': 18,
  'spurs': 18,
  'newcastle': 13,
  'villa': 2,
  'psg': 73,
  'paris': 73,
  'paris sg': 73,
  'marseille': 219,
  'om': 219,
  'lyon': 66,
  'ol': 66,
  'monaco': 69,
  'lille': 65,
  'nizza': 72,
  'nice': 72,
  'ogc nice': 72,
  'inter': 44,
  'inter milan': 44,
  'ac milan': 47,
  'milan': 47,
  'juve': 45,
  'juventus': 45,
  'napoli': 48,
  'neapel': 48,
  'atalanta': 39,
  'roma': 52,
  'as roma': 52,
  'bilbao': 448,
  'athletic bilbao': 448,
  'porto': 236,
  'benfica': 234,
  'sl benfica': 234,
});

const TEAM_NAME_BY_ID = (() => {
  const map = new Map();
  for (const [name, id] of Object.entries(FIFA16_TEAM_IDS)) {
    if (!map.has(id)) {
      map.set(id, name.replace(/\b\w/g, (c) => c.toUpperCase()));
    }
  }
  return map;
})();

function normalizeLookupKey(value = '') {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

/**
 * Resolves a numeric FIFA 16 team ID, Super League club object, or club name/alias.
 * Returns { teamId, label, source }.
 */
export function resolveQuickMatchTeam(input, { league = null, fallbackIndex = 0 } = {}) {
  if (typeof input === 'number' && Number.isInteger(input) && input > 0) {
    return {
      teamId: input,
      label: TEAM_NAME_BY_ID.get(input) || `Team #${input}`,
      source: 'numeric',
    };
  }

  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (/^\d+$/.test(trimmed)) {
      const numericId = Number(trimmed);
      if (numericId > 0) {
        return {
          teamId: numericId,
          label: TEAM_NAME_BY_ID.get(numericId) || `Team #${numericId}`,
          source: 'numeric-string',
        };
      }
    }

    if (league && Array.isArray(league.teams)) {
      const norm = normalizeLookupKey(trimmed);
      const matched = league.teams.find(
        (t) => t.id === trimmed || normalizeLookupKey(t.name) === norm || normalizeLookupKey(t.id) === norm,
      );
      if (matched) {
        return {
          teamId: resolveFifa16TeamId(matched, fallbackIndex),
          label: matched.name || trimmed,
          source: 'league-team',
        };
      }
    }

    const norm = normalizeLookupKey(trimmed);
    if (Object.hasOwn(FIFA16_TEAM_IDS, norm)) {
      return {
        teamId: FIFA16_TEAM_IDS[norm],
        label: trimmed,
        source: 'fifa16-map',
      };
    }
    if (Object.hasOwn(CLUB_ALIASES, norm)) {
      const id = CLUB_ALIASES[norm];
      return {
        teamId: id,
        label: TEAM_NAME_BY_ID.get(id) || trimmed,
        source: 'alias',
      };
    }

    // Partial substring match against canonical FIFA16_TEAM_IDS
    for (const [key, id] of Object.entries(FIFA16_TEAM_IDS)) {
      if (norm.length >= 4 && (key.includes(norm) || norm.includes(key))) {
        return {
          teamId: id,
          label: trimmed,
          source: 'fuzzy-map',
        };
      }
    }

    return {
      teamId: resolveFifa16TeamId({ id: trimmed, name: trimmed }, fallbackIndex),
      label: trimmed || `Team #${fallbackIndex + 1}`,
      source: 'fallback-hash',
    };
  }

  if (input && typeof input === 'object') {
    if (Number.isInteger(input.fifa16TeamId) && input.fifa16TeamId > 0) {
      return {
        teamId: input.fifa16TeamId,
        label: input.name || input.teamName || TEAM_NAME_BY_ID.get(input.fifa16TeamId) || `Team #${input.fifa16TeamId}`,
        source: 'team-object-explicit',
      };
    }
    const nameKey = normalizeLookupKey(input.name || input.teamName || '');
    if (Object.hasOwn(FIFA16_TEAM_IDS, nameKey)) {
      return {
        teamId: FIFA16_TEAM_IDS[nameKey],
        label: input.name || input.teamName,
        source: 'team-object-map',
      };
    }
    if (Object.hasOwn(CLUB_ALIASES, nameKey)) {
      return {
        teamId: CLUB_ALIASES[nameKey],
        label: input.name || input.teamName,
        source: 'team-object-alias',
      };
    }
    return {
      teamId: resolveFifa16TeamId(input, fallbackIndex),
      label: input.name || input.teamName || input.id || `Team #${fallbackIndex + 1}`,
      source: 'team-object-resolver',
    };
  }

  throw new Error('Invalid team specification: expected numeric FIFA 16 ID, club name, or team object.');
}

/**
 * Generates verified FIFA 16 PC cl.ini content using ONLY keys confirmed in fifa16.exe.
 *
 * Modes:
 * - 'kickoff' (default): Fast bootflow (QUICK_BOOTFLOW=1, skips language select),
 *   keeps SKIP_BOOTFLOW=0 so the game enters Kick-Off (and does NOT lock into Practice Arena),
 *   and records HOME_TEAM_ID / AWAY_TEAM_ID in FREE_ROAM_AUTOMATCH (disabled) + STREAMING_FIRST_GAME.
 * - 'match': Enables SKIP_BOOTFLOW=1 + FREE_ROAM_AUTOMATCH (ON=1, ENABLED=1) with exact
 *   HOME_TEAM_ID / AWAY_TEAM_ID / STADIUM_ID / HALF_LENGTH / DIFFICULTY for direct 11v11 launch.
 */
export function buildClIniContent({
  homeTeamId,
  awayTeamId,
  homeTeamLabel = '',
  awayTeamLabel = '',
  stadiumId = 0,
  halfLength = 6,
  difficulty = 3,
  skipBootflow = true,
  startMode = 'kickoff',
  locale = DEFAULT_LOCALE,
  lobbyCode = '',
} = {}) {
  const mode = startMode === 'match' ? 'match' : 'kickoff';
  const safeHome = clampInt(homeTeamId, 1, 999999, 243);
  const safeAway = clampInt(awayTeamId, 1, 999999, 21);
  const safeHalf = clampInt(halfLength, 2, 20, 6);
  const safeDiff = clampInt(difficulty, 0, 5, 3);
  const safeStadium = clampInt(stadiumId, 0, 9999, 0);
  const safeLocale = /^[a-z]{3},[a-z]{2}$/i.test(String(locale || '').trim())
    ? String(locale).trim().toLowerCase()
    : DEFAULT_LOCALE;
  const regSection = `REGIONALIZATION_${safeLocale.replace(',', '_').toUpperCase()}`;

  const isDirectMatch = mode === 'match';
  const enableSkipBootflow = isDirectMatch && Boolean(skipBootflow);
  const enableQuickBootflow = Boolean(skipBootflow);

  // IMPORTANT: FIFA 16's native Aardvark cl.ini parser does NOT recognize ';' as a comment
  // character and splits keys on ':' (concatenating ';' lines up to the first '=' into a
  // bogus section:key lookup that crashes fifa16.exe with 0xC0000005). Emit ONLY clean
  // [SECTION] headers and KEY = VALUE assignments with zero ';' comments and zero ':'.
  const lines = [
    `QUICK_BOOTFLOW = ${enableQuickBootflow ? 1 : 0}`,
    `SKIP_BOOTFLOW = ${enableSkipBootflow ? 1 : 0}`,
    `HALF_LENGTH = ${safeHalf}`,
    `AI_SETTING_HALFLENGTH = ${safeHalf}`,
    '',
    '[LOCALE]',
    'USE_LANGUAGE_SELECT = 0',
    `DEFAULT_LANGUAGE = ${safeLocale}`,
    '',
    `[${regSection}]`,
    'NO_LANGUAGE_SELECT = 1',
    '',
    '[FREE_ROAM_AUTOMATCH]',
    `ON = ${isDirectMatch ? 1 : 0}`,
    `ENABLED = ${isDirectMatch ? 1 : 0}`,
    `HOME_TEAM_ID = ${safeHome}`,
    `AWAY_TEAM_ID = ${safeAway}`,
    `USE_HOME_STADIUM = ${safeStadium > 0 ? 0 : 1}`,
    ...(safeStadium > 0 ? [`STADIUM_ID = ${safeStadium}`] : []),
    `HALF_LENGTH = ${safeHalf}`,
    `DIFFICULTY = ${safeDiff}`,
    'CYCLETEAMS = 0',
    '',
    '[STREAMING_FIRST_GAME]',
    `HOMETEAMID = ${safeHome}`,
    `AWAYTEAMID = ${safeAway}`,
    '',
  ];

  return `${lines.join('\r\n')}`;
}

// ============================================================================
// FIFA 16 .nav JSON Statechart Patchers (bootcommonflow.nav & mainfeflow.nav)
// ============================================================================

/**
 * Strips C-style block comments (/* ... *\/) used in FIFA 16 .nav JSON files
 * while preserving strings verbatim so standard JSON.parse() succeeds.
 */
export function stripNavComments(navText) {
  let out = '';
  let inString = false;
  let escape = false;
  for (let i = 0; i < navText.length; i += 1) {
    const ch = navText[i];
    const next = navText[i + 1];
    if (inString) {
      out += ch;
      if (escape) {
        escape = false;
      } else if (ch === '\\') {
        escape = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < navText.length && !(navText[i] === '*' && navText[i + 1] === '/')) {
        i += 1;
      }
      i += 1; // skip '/'
      continue;
    }
    out += ch;
  }
  return out;
}

/**
 * Patches bootcommonflow.nav so FIFA 16 skips the ESRB rating screen and intro video,
 * transitioning directly from legal -> pressStart (identical to EA's built-in FIFA_PRESS branch)
 * while still loading Personal Settings & controller profile cleanly.
 */
export function patchBootCommonFlowNav(rawNavText) {
  const clean = stripNavComments(rawNavText);
  const data = JSON.parse(clean);
  if (data.name !== 'bootCommonFlow' || !Array.isArray(data.states)) {
    throw new Error('Unexpected bootcommonflow.nav structure.');
  }

  let patchedEsrb = false;
  let patchedLegal = false;

  for (const state of data.states) {
    if (state.name === 'esrbCheck' && Array.isArray(state.transitions)) {
      for (const tr of state.transitions) {
        if (tr.event === 'true' && Array.isArray(tr.targets) && tr.targets[0] === 'esrb') {
          tr.targets = ['legal'];
          patchedEsrb = true;
        }
      }
    }
    if (state.name === 'legal' && Array.isArray(state.transitions)) {
      for (const tr of state.transitions) {
        if (tr.event === 'advance' && !tr.cond && Array.isArray(tr.targets) && tr.targets[0] === 'introVideo') {
          tr.targets = ['pressStart'];
          patchedLegal = true;
        }
      }
    }
  }

  if (!patchedLegal) {
    throw new Error('Could not locate legal -> introVideo transition in bootcommonflow.nav.');
  }

  return {
    patchedText: `${JSON.stringify(data, null, '\t')}\r\n`,
    patchedEsrb,
    patchedLegal,
  };
}

/**
 * Patches mainfeflow.nav so that on the FIRST arrival at mainMenuWithStadium,
 * FIFA 16 automatically fires KickOffLocalMatch -> matchDayExhibitionFlow (Kick-Off).
 * Uses a one-shot state flag (autoKickOffDone) so pressing Back from Kick-Off returns
 * cleanly to the Main Menu without looping!
 */
export function patchMainFeFlowNav(rawNavText) {
  const clean = stripNavComments(rawNavText);
  const data = JSON.parse(clean);
  if (data.name !== 'mainFeFlow' || !Array.isArray(data.states)) {
    throw new Error('Unexpected mainfeflow.nav structure.');
  }

  let patched = false;

  // Locate the main menu container state that holds SaveLoadActivityCheck & mainMenuWithStadium
  for (const topState of data.states) {
    if (!Array.isArray(topState.states)) continue;
    const saveCheck = topState.states.find((s) => s.name === 'SaveLoadActivityCheck');
    const mainMenuWithStadium = topState.states.find((s) => s.name === 'mainMenuWithStadium');
    if (saveCheck && mainMenuWithStadium) {
      // Add one-shot auto-kickoff check right inside mainMenuWithStadium's initial idleOnMenu
      // after MainHubViewModel and FluxHub are loaded so KickOffLocalMatch executes cleanly.
      const idleOnMenu = Array.isArray(mainMenuWithStadium.states)
        ? mainMenuWithStadium.states.find((s) => s.name === 'idleOnMenu')
        : null;
      if (!idleOnMenu) {
        throw new Error('Could not locate idleOnMenu inside mainMenuWithStadium in mainfeflow.nav.');
      }

      if (!data.let || typeof data.let !== 'object') {
        data.let = {};
      }
      data.let.superLeagueAutoKickOffDone = false;

      if (!Array.isArray(idleOnMenu.onEnter)) {
        idleOnMenu.onEnter = [];
      }
      idleOnMenu.onEnter.push([
        'if',
        [
          ['==', '.superLeagueAutoKickOffDone', false],
          [
            ['set', ['superLeagueAutoKickOffDone', true]],
            ['invoke', ['KickOffLocalMatch']],
          ],
          [],
        ],
      ]);
      patched = true;
      break;
    }
  }

  if (!patched) {
    throw new Error('Could not locate SaveLoadActivityCheck/mainMenuWithStadium in mainfeflow.nav.');
  }

  return {
    patchedText: `${JSON.stringify(data, null, '\t')}\r\n`,
    patched,
  };
}

// ============================================================================
// Minimal BIG4/chunkzip/BH Helpers (Self-Contained, Surgical Per-Entry Restore)
// ============================================================================

export function computeBhHash(filePath) {
  const s = String(filePath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  let h = 5381n;
  for (let i = 0; i < s.length; i += 1) {
    h = (h * 33n + BigInt(s.charCodeAt(i))) & 0xffffffffffffffffn;
  }
  return h;
}

export function encodeChunkzipV2(plainBuf, chunkSize = 0x2d000, align = 16) {
  const chunks = [];
  for (let off = 0; off < plainBuf.length; off += chunkSize) {
    const slice = plainBuf.subarray(off, Math.min(off + chunkSize, plainBuf.length));
    const deflated = zlib.deflateRawSync(slice, { level: 6 });
    if (deflated.length < slice.length) {
      chunks.push({ data: deflated, compressed: 1 });
    } else {
      chunks.push({ data: slice, compressed: 0 });
    }
  }
  if (chunks.length === 0) {
    chunks.push({ data: Buffer.alloc(0), compressed: 0 });
  }

  const parts = [];
  const hdr = Buffer.alloc(32);
  hdr.write('chunkzip', 0, 'ascii');
  hdr.writeUInt32BE(2, 8);
  hdr.writeUInt32BE(plainBuf.length, 12);
  hdr.writeUInt32BE(chunkSize, 16);
  hdr.writeUInt32BE(chunks.length, 20);
  hdr.writeUInt32BE(align, 24);
  hdr.writeUInt32BE(0, 28);
  parts.push(hdr);
  let pos = 32;

  for (const ch of chunks) {
    const dataStart = Math.ceil((pos + 8) / align) * align;
    const padLen = dataStart - 8 - pos;
    if (padLen > 0) parts.push(Buffer.alloc(padLen));
    const chHdr = Buffer.alloc(8);
    chHdr.writeUInt32BE(ch.data.length, 0);
    chHdr.writeUInt32BE(ch.compressed, 4);
    parts.push(chHdr, ch.data);
    pos = dataStart + ch.data.length;
  }

  return Buffer.concat(parts);
}

export function decodeChunkzip(buf) {
  if (buf.length < 32 || buf.subarray(0, 8).toString('ascii') !== 'chunkzip') {
    return buf;
  }
  const numChunks = buf.readUInt32BE(20);
  const align = buf.readUInt32BE(24) || 16;
  const out = [];
  let pos = 32;
  for (let i = 0; i < numChunks; i += 1) {
    const dataStart = Math.ceil((pos + 8) / align) * align;
    const compSize = buf.readUInt32BE(dataStart - 8);
    const isComp = buf.readUInt32BE(dataStart - 4);
    const raw = buf.subarray(dataStart, dataStart + compSize);
    out.push(isComp === 1 ? zlib.inflateRawSync(raw) : raw);
    pos = dataStart + compSize;
  }
  return Buffer.concat(out);
}

function readBigEntry(bigPath, relPath) {
  if (!fs.existsSync(bigPath)) return null;
  const fd = fs.openSync(bigPath, 'r');
  try {
    const hdr = Buffer.alloc(16);
    fs.readSync(fd, hdr, 0, 16, 0);
    const magic = hdr.toString('ascii', 0, 4);
    if (magic !== 'BIG4' && magic !== 'BIGF') return null;
    const numFiles = hdr.readUInt32BE(8);
    const headerSize = hdr.readUInt32BE(12);
    const table = Buffer.alloc(headerSize);
    fs.readSync(fd, table, 0, headerSize, 0);
    const targetLower = relPath.replace(/\\/g, '/').toLowerCase();
    let pos = 16;
    for (let i = 0; i < numFiles; i += 1) {
      const offset = table.readUInt32BE(pos);
      const size = table.readUInt32BE(pos + 4);
      pos += 8;
      let end = pos;
      while (end < headerSize && table[end] !== 0) end += 1;
      const name = table.toString('utf8', pos, end).replace(/\\/g, '/');
      pos = end + 1;
      if (name.toLowerCase() === targetLower) {
        const raw = Buffer.alloc(size);
        fs.readSync(fd, raw, 0, size, offset);
        return { index: i, name, offset, size, raw };
      }
    }
    return null;
  } finally {
    fs.closeSync(fd);
  }
}

function setBhEntryHash(bhPath, entryIndex, newHashBigInt) {
  const buf = fs.readFileSync(bhPath);
  if (buf.length < 16 || buf.subarray(0, 4).toString('ascii') !== 'ViV4') {
    throw new Error(`Invalid BH header in ${bhPath}`);
  }
  const numFiles = buf.readUInt32BE(8);
  if (entryIndex < 0 || entryIndex >= numFiles) {
    throw new Error(`BH entry index ${entryIndex} out of range (0..${numFiles - 1}) in ${bhPath}`);
  }
  const hashOff = 16 + entryIndex * 20 + 12;
  const prevHash = buf.readBigUInt64BE(hashOff);
  buf.writeBigUInt64BE(newHashBigInt, hashOff);
  fs.writeFileSync(bhPath, buf);
  return prevHash;
}

// ============================================================================
// Main Apply & Restore API
// ============================================================================

const NAV_OVERRIDES = [
  {
    relPath: 'data/ui/nav/bootcommonflow.nav',
    sourceBig: 'data_front_end.big',
    bhArchives: ['data_front_end.bh'],
    patcher: patchBootCommonFlowNav,
  },
  {
    relPath: 'data/ui/nav/mainfeflow.nav',
    sourceBig: 'data_patch.big',
    fallbackBig: 'data_front_end.big',
    bhArchives: ['data_patch.bh', 'data_front_end.bh'],
    patcher: patchMainFeFlowNav,
  },
];

function getStateFilePath(backupDir) {
  return path.join(backupDir, 'quickmatch-state.json');
}

function loadBackupState(backupDir) {
  const statePath = getStateFilePath(backupDir);
  if (!fs.existsSync(statePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(statePath, 'utf8'));
  } catch {
    return null;
  }
}

/**
 * Applies FIFA 16 quick-kickoff configuration (cl.ini + optional .nav boot/kickoff skip).
 * Safely backs up any pre-existing cl.ini and records exact .bh entry hashes for clean restore.
 */
export function applyQuickKickoff({
  fifaDir = DEFAULT_FIFA16_DIR,
  backupDir = DEFAULT_BACKUP_DIR,
  homeTeamId,
  awayTeamId,
  homeTeam = null,
  awayTeam = null,
  league = null,
  stadiumId = 0,
  halfLength = 6,
  difficulty = 3,
  skipBootflow = true,
  startMode = 'kickoff',
  locale = DEFAULT_LOCALE,
  lobbyCode = '',
  installNavSkip = false,
  dryRun = false,
} = {}) {
  const resolvedFifaDir = path.resolve(fifaDir);
  if (!dryRun && !fs.existsSync(resolvedFifaDir)) {
    throw new Error(`FIFA 16 directory not found: ${resolvedFifaDir}`);
  }

  const homeResolved = resolveQuickMatchTeam(homeTeamId ?? homeTeam, { league, fallbackIndex: 0 });
  const awayResolved = resolveQuickMatchTeam(awayTeamId ?? awayTeam, { league, fallbackIndex: 1 });
  const mode = startMode === 'match' ? 'match' : 'kickoff';

  const clIniContent = buildClIniContent({
    homeTeamId: homeResolved.teamId,
    awayTeamId: awayResolved.teamId,
    homeTeamLabel: homeResolved.label,
    awayTeamLabel: awayResolved.label,
    stadiumId,
    halfLength,
    difficulty,
    skipBootflow,
    startMode: mode,
    locale,
    lobbyCode,
  });

  const clIniPath = path.join(resolvedFifaDir, 'cl.ini');
  const installedNavFiles = [];
  const bhPatches = [];

  if (!dryRun) {
    fs.mkdirSync(backupDir, { recursive: true });
    const existingState = loadBackupState(backupDir) || {
      fifaDir: resolvedFifaDir,
      clIniExistedBefore: null,
      clIniBackupPath: null,
      bhPatches: [],
      installedNavFiles: [],
    };

    // Backup original cl.ini only once (never overwrite original user backup!)
    if (existingState.clIniExistedBefore === null) {
      if (fs.existsSync(clIniPath)) {
        const clBackup = path.join(backupDir, 'cl.ini.orig');
        fs.copyFileSync(clIniPath, clBackup);
        existingState.clIniExistedBefore = true;
        existingState.clIniBackupPath = clBackup;
      } else {
        existingState.clIniExistedBefore = false;
        existingState.clIniBackupPath = null;
      }
    }

    fs.writeFileSync(clIniPath, clIniContent, 'utf8');

    // Optional .nav statechart overrides (skip ESRB + intro video + auto-enter Kick-Off)
    if (installNavSkip) {
      for (const spec of NAV_OVERRIDES) {
        const primaryBigPath = path.join(resolvedFifaDir, spec.sourceBig);
        const fallbackBigPath = spec.fallbackBig ? path.join(resolvedFifaDir, spec.fallbackBig) : '';
        const found = readBigEntry(primaryBigPath, spec.relPath)
          || (fallbackBigPath ? readBigEntry(fallbackBigPath, spec.relPath) : null);
        if (!found) continue;

        const plainNav = decodeChunkzip(found.raw).toString('utf8');
        const patched = spec.patcher(plainNav);
        const packedNav = encodeChunkzipV2(Buffer.from(patched.patchedText, 'utf8'));

        const liveNavPath = path.join(resolvedFifaDir, ...spec.relPath.split('/'));
        fs.mkdirSync(path.dirname(liveNavPath), { recursive: true });
        fs.writeFileSync(liveNavPath, packedNav);
        installedNavFiles.push(liveNavPath);

        if (!existingState.installedNavFiles.includes(liveNavPath)) {
          existingState.installedNavFiles.push(liveNavPath);
        }

        // Surgically zero ONLY this .nav entry's hash in each matching .bh archive
        for (const bhName of spec.bhArchives) {
          const bhPath = path.join(resolvedFifaDir, bhName);
          const bigPath = path.join(resolvedFifaDir, bhName.replace(/\.bh$/i, '.big'));
          if (!fs.existsSync(bhPath) || !fs.existsSync(bigPath)) continue;
          const entryInArchive = readBigEntry(bigPath, spec.relPath);
          if (!entryInArchive) continue;

          const prevHash = setBhEntryHash(bhPath, entryInArchive.index, 0n);
          const alreadyTracked = existingState.bhPatches.some(
            (p) => p.bhPath === bhPath && p.entryIndex === entryInArchive.index,
          );
          if (!alreadyTracked) {
            const origHash = prevHash === 0n ? computeBhHash(spec.relPath) : prevHash;
            existingState.bhPatches.push({
              bhName,
              bhPath,
              relPath: spec.relPath,
              entryIndex: entryInArchive.index,
              originalHashHex: origHash.toString(16),
            });
          }
          bhPatches.push({ bhName, relPath: spec.relPath, entryIndex: entryInArchive.index });
        }
      }
    }

    existingState.lastAppliedAt = new Date().toISOString();
    existingState.lastMatchup = {
      homeTeamId: homeResolved.teamId,
      homeTeamLabel: homeResolved.label,
      awayTeamId: awayResolved.teamId,
      awayTeamLabel: awayResolved.label,
      startMode: mode,
      lobbyCode: lobbyCode || null,
    };
    fs.writeFileSync(getStateFilePath(backupDir), `${JSON.stringify(existingState, null, 2)}\n`, 'utf8');
  }

  return {
    ok: true,
    dryRun: Boolean(dryRun),
    fifaDir: resolvedFifaDir,
    clIniPath,
    clIniContent,
    startMode: mode,
    home: homeResolved,
    away: awayResolved,
    settings: {
      stadiumId: clampInt(stadiumId, 0, 9999, 0),
      halfLength: clampInt(halfLength, 2, 20, 6),
      difficulty: clampInt(difficulty, 0, 5, 3),
      skipBootflow: Boolean(skipBootflow),
      locale,
      installNavSkip: Boolean(installNavSkip),
    },
    installedNavFiles,
    bhPatches,
    nativeSupport: {
      clIniLoadedNatively: true,
      languageSelectSkipped: true,
      fastBootflowEnabled: Boolean(skipBootflow),
      autoEnterKickOffViaNav: Boolean(installNavSkip),
      directAutoMatchEnabled: mode === 'match',
      teamIdsWrittenToClIni: true,
    },
    limitations: [
      mode === 'kickoff'
        ? 'Retail FIFA 16 PC Kick-Off SelectTeam UI initializes default teams from Personal Settings 1 (Favorite Team) + fifa_ng_db.db (rivalteam), not cl.ini. With --nav-skip, FIFA 16 skips ESRB/intro video and jumps straight to Kick-Off; select the highlighted matchup teams there.'
        : 'FREE_ROAM_AUTOMATCH with SKIP_BOOTFLOW=1 is EA internal AutoMatch (GameModeAutoMatch). In retail PC builds it can launch directly into 11v11 with the exact HOME_TEAM_ID/AWAY_TEAM_ID, though controller side assignment may start CPU-vs-CPU (use Pause -> Select Sides) or be gated by retail build flags.',
    ],
  };
}

/**
 * Restores FIFA 16 to its exact pre-quickmatch state:
 * - Restores original cl.ini (or deletes generated cl.ini if none existed).
 * - Removes any loose .nav overrides installed by quick-kickoff.
 * - Restores ONLY the exact .nav 8-byte hashes in .bh archives (preserving other mods like Broadcast HUD!).
 */
export function restoreQuickKickoff({
  fifaDir = DEFAULT_FIFA16_DIR,
  backupDir = DEFAULT_BACKUP_DIR,
} = {}) {
  const resolvedFifaDir = path.resolve(fifaDir);
  const statePath = getStateFilePath(backupDir);
  const state = loadBackupState(backupDir);

  if (!state) {
    // Best-effort cleanup if cl.ini has our generated header
    const clIniPath = path.join(resolvedFifaDir, 'cl.ini');
    let removedClIni = false;
    if (fs.existsSync(clIniPath)) {
      const content = fs.readFileSync(clIniPath, 'utf8');
      if (content.startsWith('; Super League FIFA 16 Quick-Match Configuration')) {
        fs.rmSync(clIniPath, { force: true });
        removedClIni = true;
      }
    }
    return {
      ok: true,
      hadBackupState: false,
      restoredClIni: false,
      removedClIni,
      removedNavFiles: [],
      restoredBhEntries: [],
    };
  }

  const clIniPath = path.join(resolvedFifaDir, 'cl.ini');
  let restoredClIni = false;
  let removedClIni = false;

  if (state.clIniExistedBefore && state.clIniBackupPath && fs.existsSync(state.clIniBackupPath)) {
    fs.copyFileSync(state.clIniBackupPath, clIniPath);
    fs.rmSync(state.clIniBackupPath, { force: true });
    restoredClIni = true;
  } else if (state.clIniExistedBefore === false && fs.existsSync(clIniPath)) {
    fs.rmSync(clIniPath, { force: true });
    removedClIni = true;
  }

  const removedNavFiles = [];
  for (const navPath of state.installedNavFiles || []) {
    if (fs.existsSync(navPath)) {
      fs.rmSync(navPath, { force: true });
      removedNavFiles.push(navPath);
    }
  }

  const restoredBhEntries = [];
  for (const patch of state.bhPatches || []) {
    if (patch.bhPath && fs.existsSync(patch.bhPath) && patch.originalHashHex) {
      const origHash = BigInt(`0x${patch.originalHashHex}`);
      setBhEntryHash(patch.bhPath, patch.entryIndex, origHash);
      restoredBhEntries.push({
        bhName: patch.bhName,
        relPath: patch.relPath,
        entryIndex: patch.entryIndex,
      });
    }
  }

  if (fs.existsSync(statePath)) {
    fs.rmSync(statePath, { force: true });
  }

  return {
    ok: true,
    hadBackupState: true,
    restoredClIni,
    removedClIni,
    removedNavFiles,
    restoredBhEntries,
  };
}

// ============================================================================
// CLI Entrypoint
// ============================================================================

export function parseQuickKickoffArgs(argv) {
  const opts = {
    fifaDir: process.env.FIFA16_DIR || DEFAULT_FIFA16_DIR,
    backupDir: DEFAULT_BACKUP_DIR,
    home: null,
    away: null,
    stadiumId: 0,
    halfLength: 6,
    difficulty: 3,
    startMode: 'kickoff',
    locale: DEFAULT_LOCALE,
    lobbyCode: '',
    skipBootflow: true,
    installNavSkip: false,
    restore: false,
    dryRun: false,
    json: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if ((arg === '--home' || arg === '-h') && next !== undefined) {
      opts.home = next;
      i += 1;
    } else if ((arg === '--away' || arg === '-a') && next !== undefined) {
      opts.away = next;
      i += 1;
    } else if (arg === '--fifa-dir' && next !== undefined) {
      opts.fifaDir = next;
      i += 1;
    } else if (arg === '--backup-dir' && next !== undefined) {
      opts.backupDir = next;
      i += 1;
    } else if (arg === '--mode' && next !== undefined) {
      opts.startMode = next;
      i += 1;
    } else if (arg === '--stadium' && next !== undefined) {
      opts.stadiumId = Number(next);
      i += 1;
    } else if (arg === '--half-length' && next !== undefined) {
      opts.halfLength = Number(next);
      i += 1;
    } else if (arg === '--difficulty' && next !== undefined) {
      opts.difficulty = Number(next);
      i += 1;
    } else if (arg === '--locale' && next !== undefined) {
      opts.locale = next;
      i += 1;
    } else if (arg === '--lobby' && next !== undefined) {
      opts.lobbyCode = next;
      i += 1;
    } else if (arg === '--nav-skip') {
      opts.installNavSkip = true;
    } else if (arg === '--no-skip-bootflow') {
      opts.skipBootflow = false;
    } else if (arg === '--restore') {
      opts.restore = true;
    } else if (arg === '--dry-run') {
      opts.dryRun = true;
    } else if (arg === '--json') {
      opts.json = true;
    }
  }
  return opts;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const opts = parseQuickKickoffArgs(process.argv.slice(2));
  try {
    if (opts.restore) {
      const res = restoreQuickKickoff({ fifaDir: opts.fifaDir, backupDir: opts.backupDir });
      if (opts.json) {
        console.log(JSON.stringify(res, null, 2));
      } else {
        console.log('FIFA 16 Quick-Match restored:', JSON.stringify(res));
      }
      process.exit(0);
    }

    if (!opts.home || !opts.away) {
      console.error('Usage: node quick-kickoff.mjs --home <TeamOrId> --away <TeamOrId> [--mode kickoff|match] [--nav-skip] [--half-length 6] [--difficulty 3] [--stadium 0] [--restore]');
      process.exit(1);
    }

    const result = applyQuickKickoff({
      fifaDir: opts.fifaDir,
      backupDir: opts.backupDir,
      homeTeam: opts.home,
      awayTeam: opts.away,
      stadiumId: opts.stadiumId,
      halfLength: opts.halfLength,
      difficulty: opts.difficulty,
      skipBootflow: opts.skipBootflow,
      startMode: opts.startMode,
      locale: opts.locale,
      lobbyCode: opts.lobbyCode,
      installNavSkip: opts.installNavSkip,
      dryRun: opts.dryRun,
    });

    if (opts.json) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(`FIFA 16 Quick-Match configured (${result.startMode}):`);
      console.log(`  Home: ${result.home.label} (FIFA 16 ID: ${result.home.teamId})`);
      console.log(`  Away: ${result.away.label} (FIFA 16 ID: ${result.away.teamId})`);
      console.log(`  cl.ini: ${result.clIniPath}${result.dryRun ? ' [DRY RUN]' : ''}`);
      if (result.installedNavFiles.length > 0) {
        console.log(`  NAV overrides: ${result.installedNavFiles.join(', ')}`);
      }
      for (const note of result.limitations) {
        console.log(`  Note: ${note}`);
      }
    }
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  }
}
