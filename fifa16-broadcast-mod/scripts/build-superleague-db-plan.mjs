#!/usr/bin/env node
/**
 * Super League -> FIFA 16 Live Database & Locale Plan Builder
 *
 * Fetches the live career state from http://127.0.0.1:3000/api/state (or a local JSON file via --state-file),
 * matches all 30 Super League clubs and their exact current career rosters against the untouched
 * original FIFA 16 database index (fifa16-original-index.json), and outputs:
 *   fifa16-broadcast-mod/db-sync/superleague-db-plan.json
 *
 * Safety invariants enforced:
 * - Zero modifications to originals/db-backup/*, fifa16.exe, *.dll, *.bin, or runtime-data/shared-state.json.
 * - All 30 Super League clubs are placed cleanly into leagueid=76 (SUPER LEAGUE, countryid=211).
 * - Original leagueid=76 teams (26 Rest of World clubs) are relocated cleanly to leagueid=384 (Rest of World)
 *   so leagueteamlinks maintains its exact 673-row 1-to-1 bijection with teams and ZERO leagues become empty.
 * - Every career player is matched by authentic EA/FIFA 16 playerid or normalized name first (preserving
 *   authentic FIFA 16 starheads/appearances), and newer/custom players are deterministically allocated safe
 *   reusable male non-international donor playerid slots (keeping every non-SL club at >= 20 players and >= 2 GKs).
 * - All attributes, ratings, IDs, nameids, jersey numbers, positions, and birthdates are strictly clamped
 *   to fifa_ng_db-meta.xml valid bit-ranges.
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  derivePesProfile,
  resolveCurrentClubMap,
  computeSeasonProgressContext,
} from '../../src/pes-core.mjs';
import {
  getTeamRoster,
  getTeamSquad,
  resolveTeamShirtNumbers,
  SQUAD_SLOTS,
} from '../../src/squad-core.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MOD_ROOT = path.resolve(__dirname, '..');
const DEFAULT_INDEX_PATH = path.join(MOD_ROOT, 'db-sync', 'fifa16-original-index.json');
const DEFAULT_OUT_PATH = path.join(MOD_ROOT, 'db-sync', 'superleague-db-plan.json');
const DEFAULT_STATE_URL = 'http://127.0.0.1:3000/api/state';
const EXPORT_INDEX_PS1 = path.join(__dirname, 'export-fifa16-index.ps1');
const SYSWOW64_POWERSHELL = 'C:\\Windows\\SysWOW64\\WindowsPowerShell\\v1.0\\powershell.exe';

export const SUPER_LEAGUE_ID = 76;
export const SUPER_LEAGUE_COUNTRY_ID = 211;
export const DISPLACED_ROW_LEAGUE_ID = 384;
export const DISPLACED_ROW_COUNTRY_ID = 216;
export const FREE_AGENTS_TEAM_ID = 111592;
export const GENERIC_COMMENTARY_ID = 900000;
export const MIN_NON_SL_TEAM_PLAYERS = 20;
export const MIN_NON_SL_TEAM_GKS = 2;

/**
 * Verified FIFA 16 teamid lookup for all 70 clubs across Tier 1, Tier 2, and Tier 3 + German/English aliases.
 * Every single teamid has been verified directly against untouched fifa_ng_db.db (673 teams).
 */
export const VERIFIED_FIFA16_TEAM_IDS = Object.freeze({
  // Tier 1 (30 Super League clubs)
  'manchester city': 10,
  'arsenal': 1,
  'fc arsenal': 1,
  'liverpool': 9,
  'fc liverpool': 9,
  'chelsea': 5,
  'fc chelsea': 5,
  'manchester united': 11,
  'tottenham hotspur': 18,
  'real madrid': 243,
  'real madrid cf': 243,
  'fc barcelona': 241,
  'barcelona': 241,
  'atletico madrid': 240,
  'atletico de madrid': 240,
  'athletic club': 448,
  'athletic club de bilbao': 448,
  'athletic bilbao': 448,
  'real sociedad': 457,
  'villarreal cf': 483,
  'villarreal': 483,
  'inter mailand': 44,
  'inter': 44,
  'inter milan': 44,
  'ac mailand': 47,
  'milan': 47,
  'ac milan': 47,
  'juventus turin': 45,
  'juventus': 45,
  'ssc neapel': 48,
  'napoli': 48,
  'as rom': 52,
  'roma': 52,
  'as roma': 52,
  'atalanta bergamo': 39,
  'atalanta': 39,
  'bayern munchen': 21,
  'fc bayern munchen': 21,
  'fc bayern': 21,
  'bayern munich': 21,
  'borussia dortmund': 22,
  'bayer 04 leverkusen': 32,
  'bayer leverkusen': 32,
  'rb leipzig': 112172,
  'vfb stuttgart': 36,
  'eintracht frankfurt': 1824,
  'paris saint germain': 73,
  'olympique marseille': 219,
  'olympique de marseille': 219,
  'as monaco': 69,
  'losc lille': 65,
  'lille osc': 65,
  'olympique lyonnais': 66,
  'ogc nizza': 72,
  'ogc nice': 72,
  // Tier 2 (20 Championship clubs)
  'aston villa': 2,
  'newcastle united': 13,
  'brighton hove albion': 1808,
  'west ham united': 19,
  'real betis': 449,
  'real betis balompie': 449,
  'sevilla fc': 481,
  'fc valencia': 461,
  'valencia cf': 461,
  'girona fc': 110062,
  'girona': 110062,
  'lazio rom': 46,
  'lazio': 46,
  'ac florenz': 110374,
  'fiorentina': 110374,
  'fc bologna': 189,
  'bologna': 189,
  'sc freiburg': 25,
  'vfl wolfsburg': 175,
  'tsg hoffenheim': 10029,
  '1899 hoffenheim': 10029,
  'borussia monchengladbach': 23,
  'borussia m gladbach': 23,
  'stade rennes': 74,
  'stade rennais': 74,
  'rc lens': 64,
  'racing club de lens': 64,
  'benfica lissabon': 234,
  'sl benfica': 234,
  'fc porto': 236,
  'ajax amsterdam': 245,
  'ajax': 245,
  // Tier 3 (20 League One clubs)
  'crystal palace': 1799,
  'fulham fc': 144,
  'fulham': 144,
  'brentford fc': 1925,
  'brentford': 1925,
  'nottingham forest': 14,
  'celta vigo': 450,
  'rc celta de vigo': 450,
  'ca osasuna': 479,
  'osasuna': 479,
  'rcd mallorca': 453,
  'mallorca': 453,
  'fc turin': 54,
  'torino': 54,
  'udinese calcio': 55,
  'udinese': 55,
  'cfc genua': 110556,
  'genoa': 110556,
  '1 fsv mainz 05': 169,
  'mainz 05': 169,
  'sv werder bremen': 38,
  'werder bremen': 38,
  '1 fc union berlin': 1831,
  'union berlin': 1831,
  'fc augsburg': 100409,
  'rc strassburg': 68,
  'rc strasbourg': 68,
  'fc toulouse': 1809,
  'toulouse fc': 1809,
  'sporting lissabon': 237,
  'sporting cp': 237,
  'psv eindhoven': 247,
  'psv': 247,
  'feyenoord rotterdam': 246,
  'feyenoord': 246,
  'celtic glasgow': 78,
  'celtic': 78,
});

/**
 * Super League internal rival pairs so Kick-Off defaults Away team to a fellow Super League club.
 */
const SUPER_LEAGUE_RIVALS = Object.freeze({
  10: 11,      // Man City <-> Man United
  11: 10,      // Man United <-> Man City
  1: 18,       // Arsenal <-> Tottenham
  18: 1,       // Tottenham <-> Arsenal
  9: 11,       // Liverpool <-> Man United
  5: 1,        // Chelsea <-> Arsenal
  243: 241,    // Real Madrid <-> FC Barcelona
  241: 243,    // FC Barcelona <-> Real Madrid
  240: 243,    // Atletico <-> Real Madrid
  448: 457,    // Athletic Club <-> Real Sociedad
  457: 448,    // Real Sociedad <-> Athletic Club
  483: 448,    // Villarreal <-> Athletic Club
  44: 47,      // Inter <-> Milan
  47: 44,      // Milan <-> Inter
  45: 44,      // Juventus <-> Inter
  48: 45,      // Napoli <-> Juventus
  52: 48,      // Roma <-> Napoli
  39: 47,      // Atalanta <-> Milan
  21: 22,      // Bayern <-> Dortmund
  22: 21,      // Dortmund <-> Bayern
  32: 21,      // Leverkusen <-> Bayern
  112172: 22,  // RB Leipzig <-> Dortmund
  36: 21,      // VfB Stuttgart <-> Bayern
  1824: 36,    // Frankfurt <-> VfB Stuttgart
  73: 219,     // PSG <-> Marseille
  219: 73,     // Marseille <-> PSG
  69: 72,      // Monaco <-> Nice
  72: 69,      // Nice <-> Monaco
  65: 66,      // Lille <-> Lyon
  66: 219,     // Lyon <-> Marseille
});

/**
 * Complete FIFA 16 position token map including EA FC, German, and Football Manager (FM26) codes.
 */
const POSITION_TOKEN_TO_FIFA16 = Object.freeze({
  GK: 0,
  TW: 0,
  SW: 1,
  RWB: 2,
  WBR: 2,
  RB: 3,
  RV: 3,
  DR: 3,
  RCB: 4,
  CB: 5,
  IV: 5,
  DC: 5,
  LCB: 6,
  LB: 7,
  LV: 7,
  DL: 7,
  LWB: 8,
  WBL: 8,
  RDM: 9,
  CDM: 10,
  DM: 10,
  DMC: 10,
  ZDM: 10,
  LDM: 11,
  RM: 12,
  MR: 12,
  RCM: 13,
  CM: 14,
  ZM: 14,
  MC: 14,
  LCM: 15,
  LM: 16,
  ML: 16,
  RAM: 17,
  CAM: 18,
  AM: 18,
  AMC: 18,
  OM: 18,
  ZOM: 18,
  LAM: 19,
  RF: 20,
  CF: 21,
  SS: 21,
  HS: 21,
  LF: 22,
  RW: 23,
  RA: 23,
  AMR: 23,
  RS: 24,
  ST: 25,
  STC: 25,
  MS: 25,
  FW: 25,
  LS: 26,
  LW: 27,
  LA: 27,
  AML: 27,
});

/**
 * Maps squad-core formation slot IDs (SQUAD_SLOTS) into FIFA 16 formation slot indices 0..10
 * matching the generic FIFA 16 formations table entries (4-3-3=9, 4-2-3-1=4, 4-4-2=16, 3-5-2=27).
 */
const FORMATION_SLOT_ORDER = Object.freeze({
  '4-3-3': ['GK', 'RB', 'RCB', 'LCB', 'LB', 'DM', 'RCM', 'LCM', 'RW', 'ST', 'LW'],
  '4-2-3-1': ['GK', 'RB', 'RCB', 'LCB', 'LB', 'RCM', 'LCM', 'RW', 'LW', 'DM', 'ST'],
  '4-4-2': ['GK', 'RB', 'RCB', 'LCB', 'LB', 'RW', 'RCM', 'LCM', 'LW', 'ST', 'DM'],
  '3-5-2': ['GK', 'RCB', 'LCB', 'LB', 'RCM', 'LCM', 'RB', 'LW', 'DM', 'ST', 'RW'],
});

const FALLBACK_FORMATIONS = Object.freeze({
  '4-3-3': {
    formationid: 9,
    formationaudioid: 6,
    positions: [0, 3, 4, 6, 7, 10, 13, 15, 23, 25, 27],
    offsets: [
      { x: 0.5, y: 0.08 }, { x: 0.9, y: 0.2 }, { x: 0.65, y: 0.15 }, { x: 0.35, y: 0.15 }, { x: 0.1, y: 0.2 },
      { x: 0.5, y: 0.38 }, { x: 0.73, y: 0.5 }, { x: 0.28, y: 0.5 },
      { x: 0.9, y: 0.85 }, { x: 0.5, y: 0.9 }, { x: 0.1, y: 0.85 },
    ],
  },
  '4-2-3-1': {
    formationid: 4,
    formationaudioid: 14,
    positions: [0, 3, 4, 6, 7, 9, 11, 12, 16, 18, 25],
    offsets: [
      { x: 0.5, y: 0.08 }, { x: 0.9, y: 0.2 }, { x: 0.65, y: 0.15 }, { x: 0.35, y: 0.15 }, { x: 0.1, y: 0.2 },
      { x: 0.67, y: 0.38 }, { x: 0.32, y: 0.38 }, { x: 0.9, y: 0.54 }, { x: 0.09, y: 0.56 }, { x: 0.5, y: 0.66 },
      { x: 0.5, y: 0.9 },
    ],
  },
  '4-4-2': {
    formationid: 16,
    formationaudioid: 10,
    positions: [0, 3, 4, 6, 7, 12, 13, 15, 16, 24, 26],
    offsets: [
      { x: 0.5, y: 0.08 }, { x: 0.9, y: 0.2 }, { x: 0.65, y: 0.15 }, { x: 0.35, y: 0.15 }, { x: 0.1, y: 0.2 },
      { x: 0.92, y: 0.53 }, { x: 0.68, y: 0.48 }, { x: 0.33, y: 0.48 }, { x: 0.08, y: 0.53 },
      { x: 0.68, y: 0.87 }, { x: 0.33, y: 0.87 },
    ],
  },
  '3-5-2': {
    formationid: 27,
    formationaudioid: 1,
    positions: [0, 4, 5, 6, 9, 11, 12, 16, 18, 24, 26],
    offsets: [
      { x: 0.5, y: 0.08 }, { x: 0.7, y: 0.15 }, { x: 0.5, y: 0.15 }, { x: 0.3, y: 0.15 },
      { x: 0.65, y: 0.38 }, { x: 0.35, y: 0.38 }, { x: 0.92, y: 0.53 }, { x: 0.08, y: 0.53 },
      { x: 0.5, y: 0.62 }, { x: 0.68, y: 0.87 }, { x: 0.33, y: 0.87 },
    ],
  },
});

const NATION_ALIASES = Object.freeze({
  deutschland: 'germany',
  frankreich: 'france',
  italien: 'italy',
  spanien: 'spain',
  niederlande: 'holland',
  netherlands: 'holland',
  schweiz: 'switzerland',
  osterreich: 'austria',
  belgien: 'belgium',
  brasilien: 'brazil',
  argentinien: 'argentina',
  polen: 'poland',
  schweden: 'sweden',
  norwegen: 'norway',
  danemark: 'denmark',
  kroatien: 'croatia',
  serbien: 'serbia',
  turkei: 'turkey',
  turkiye: 'turkey',
  griechenland: 'greece',
  tschechien: 'czech republic',
  ungarn: 'hungary',
  rumanien: 'romania',
  schottland: 'scotland',
  irland: 'republic of ireland',
  ireland: 'republic of ireland',
  nordirland: 'northern ireland',
  kolumbien: 'colombia',
  mexiko: 'mexico',
  marokko: 'morocco',
  agypten: 'egypt',
  algerien: 'algeria',
  kamerun: 'cameroon',
  elfenbeinkuste: 'ivory coast',
  'cote d ivoire': 'ivory coast',
  'dr congo': 'congo dr',
  'democratic republic of the congo': 'congo dr',
  usa: 'united states',
  'south korea': 'korea republic',
  'korea republic': 'korea republic',
  'bosnia and herzegovina': 'bosnia herzegovina',
  'bosnia herzegovina': 'bosnia herzegovina',
  'czechia': 'czech republic',
  'cape verde': 'cape verde islands',
  'republic of korea': 'korea republic',
  'russia': 'russia',
  'russland': 'russia',
  'slowakei': 'slovakia',
  'slowenien': 'slovenia',
  'kanada': 'canada',
  'australien': 'australia',
  'neuseeland': 'new zealand',
  'sudafrika': 'south africa',
  'saudi arabien': 'saudi arabia',
  'vereinigtes konigreich': 'england',
});

const SURNAME_PREFIXES = new Set([
  'van', 'von', 'de', 'del', 'della', 'da', 'di', 'do', 'dos', 'das', 'du',
  'la', 'le', 'el', 'al', 'st', 'st.', 'san', 'santa', 'ten', 'ter', 'der', 'den',
]);

export function normalizeText(value = '') {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/ø/gi, 'o')
    .replace(/ł/gi, 'l')
    .replace(/đ/gi, 'd')
    .replace(/æ/gi, 'ae')
    .replace(/œ/gi, 'oe')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function clampInt(value, min, max, fallback = min) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function fnv1a(text = '') {
  let h = 2166136261;
  const s = String(text);
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function detOffset(seed, salt, span = 2) {
  return (fnv1a(`${seed}:${salt}`) % (span * 2 + 1)) - span;
}

/**
 * Converts a YYYY-MM-DD date to FIFA 16's Gregorian day integer (1582-10-14 = 0).
 * Verified: 1985-02-05 (Ronaldo) = 146942, 1987-06-24 (Messi) = 147811, 1992-05-11 (Courtois) = 149594.
 */
export function toFifa16BirthdateInt(year, month = 6, day = 15) {
  const epochMs = Date.UTC(1582, 9, 14);
  const targetMs = Date.UTC(year, Math.max(0, month - 1), Math.max(1, Math.min(28, day)));
  const days = Math.round((targetMs - epochMs) / 86400000);
  return clampInt(days, 100000, 1048575, 149000);
}

function computeBirthdateForCareerAge(age, seed) {
  // FIFA 16 base calendar year is 2015; map career age (17..40) onto 1975..1998 so in-game age matches career age
  const clampedAge = clampInt(age, 17, 40, 24);
  const birthYear = clampInt(2015 - clampedAge, 1975, 1998, 1991);
  const h = fnv1a(`${seed}:bdate`);
  const month = 1 + (h % 12);
  const day = 1 + ((h >>> 4) % 28);
  return toFifa16BirthdateInt(birthYear, month, day);
}

/**
 * Parses primary & secondary FIFA 16 positions from career/FM26 position strings.
 * Returns { pos1, pos2, pos3, pos4, validTokens }.
 */
export function parseFifa16Positions(rawPosition = '', fallbackPos = 14) {
  const raw = String(rawPosition || '').toUpperCase().trim();
  const tokens = raw.split(/[\s,/|;-]+/).filter(Boolean);
  const mapped = [];
  for (const tok of tokens) {
    if (Object.hasOwn(POSITION_TOKEN_TO_FIFA16, tok)) {
      const code = POSITION_TOKEN_TO_FIFA16[tok];
      if (!mapped.includes(code)) mapped.push(code);
    }
  }
  if (!mapped.length) {
    return {
      pos1: clampInt(fallbackPos, 0, 27, 14),
      pos2: -1,
      pos3: -1,
      pos4: -1,
      validTokens: false,
    };
  }
  return {
    pos1: mapped[0],
    pos2: mapped[1] ?? -1,
    pos3: mapped[2] ?? -1,
    pos4: mapped[3] ?? -1,
    validTokens: true,
  };
}

function positionCodeToRole(posCode) {
  if (posCode === 0) return 'GK';
  if (posCode === 1 || posCode === 4 || posCode === 5 || posCode === 6) return 'CB';
  if (posCode === 2 || posCode === 3 || posCode === 7 || posCode === 8) return 'FB';
  if (posCode === 9 || posCode === 10 || posCode === 11) return 'DM';
  if (posCode === 13 || posCode === 14 || posCode === 15) return 'CM';
  if (posCode === 17 || posCode === 18 || posCode === 19) return 'AM';
  if (posCode === 12 || posCode === 16 || posCode === 23 || posCode === 27) return 'WG';
  return 'ST';
}

/**
 * Splits a career player display name into FIFA 16 (firstName, lastName, commonName, jerseyName).
 */
export function splitPlayerNameForFifa16(rawName = '') {
  const cleaned = String(rawName || 'Player').replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    return { firstName: '', lastName: 'Player', commonName: 'Player', jerseyName: 'Player' };
  }
  const parts = cleaned.split(' ').filter(Boolean);
  if (parts.length === 1) {
    const single = parts[0].slice(0, 30);
    return {
      firstName: '',
      lastName: single,
      commonName: single,
      jerseyName: single.slice(0, 16),
    };
  }

  let splitIdx = 1;
  if (parts.length >= 3) {
    const secondLower = normalizeText(parts[1]);
    const penultimateLower = normalizeText(parts[parts.length - 2]);
    if (SURNAME_PREFIXES.has(secondLower)) {
      splitIdx = 1;
    } else if (SURNAME_PREFIXES.has(penultimateLower)) {
      splitIdx = parts.length - 2;
    } else {
      splitIdx = 1;
    }
  }

  const firstName = parts.slice(0, splitIdx).join(' ').slice(0, 30);
  const lastName = parts.slice(splitIdx).join(' ').slice(0, 30);
  let jerseyCandidate;
  if (normalizeText(lastName) === 'junior' || normalizeText(lastName) === 'jr') {
    jerseyCandidate = `${firstName.slice(0, 12)} Jr.`.slice(0, 16);
  } else {
    jerseyCandidate = lastName.length <= 16 ? lastName : parts[parts.length - 1].slice(0, 16);
  }

  return {
    firstName,
    lastName,
    commonName: '',
    jerseyName: jerseyCandidate,
  };
}

/**
 * Derives all 33 FIFA 16 gameplay attributes (clamped strictly to 1..99) from career player data.
 */
export function deriveFifa16Attributes(fullPlayer, pesProfile, pos1) {
  const isGK = pos1 === 0;
  const ovr = clampInt(fullPlayer.rating ?? pesProfile?.rating ?? 75, 40, 99, 75);
  const role = positionCodeToRole(pos1);
  const seed = fullPlayer.id || fullPlayer.name || 'p';
  const impAttr = fullPlayer.importedAttributes || fullPlayer.attributes || {};
  const impHex = fullPlayer.importedHexagon || fullPlayer.hexagon || {};
  const pesAttr = pesProfile?.attributes || {};
  const pesHex = pesProfile?.hexagon || {};

  const numOr = (val, fallback) => (Number.isFinite(Number(val)) && Number(val) > 0 ? Number(val) : fallback);
  const c99 = (val) => clampInt(val, 1, 99, 50);

  if (isGK) {
    // EA SPORTS FC GK hexagon maps: PAC=DIV, SHO=HAN, PAS=KIC, DRI=REF, DEF=SPD, PHY=POS
    const hasEaGkHex = Number.isFinite(Number(fullPlayer.importedHexagon?.PAC))
      && Number(fullPlayer.importedHexagon?.PAC) >= 55;

    const gkdiving = c99(hasEaGkHex ? impHex.PAC : ovr + detOffset(seed, 'gkdiv', 2));
    const gkhandling = c99(hasEaGkHex ? impHex.SHO : ovr - 1 + detOffset(seed, 'gkhan', 2));
    const gkkicking = c99(hasEaGkHex ? impHex.PAS : ovr - 4 + detOffset(seed, 'gkkic', 3));
    const gkreflexes = c99(hasEaGkHex ? impHex.DRI : ovr + 1 + detOffset(seed, 'gkref', 2));
    const gkpositioning = c99(hasEaGkHex ? impHex.PHY : ovr + detOffset(seed, 'gkpos', 2));
    const gkSpd = hasEaGkHex ? numOr(impHex.DEF, 45) : 45;

    return {
      acceleration: c99(numOr(impAttr.acceleration, gkSpd - 2)),
      sprintspeed: c99(numOr(impAttr.speed, gkSpd + 2)),
      agility: c99(clampInt(gkSpd + 6 + detOffset(seed, 'agi', 3), 25, 72, 48)),
      balance: c99(clampInt(46 + detOffset(seed, 'bal', 5), 25, 70, 46)),
      jumping: c99(clampInt(ovr - 12 + detOffset(seed, 'jmp', 4), 45, 88, 66)),
      stamina: c99(numOr(impAttr.stamina, 36 + detOffset(seed, 'sta', 4))),
      strength: c99(numOr(impAttr.physicalContact, 66 + detOffset(seed, 'str', 5))),
      reactions: c99(clampInt(ovr - 2 + detOffset(seed, 'rea', 2), 50, 96, ovr - 2)),
      aggression: c99(clampInt(30 + detOffset(seed, 'agg', 6), 15, 55, 30)),
      interceptions: c99(numOr(impAttr.defensiveAwareness, 20 + detOffset(seed, 'int', 4))),
      positioning: c99(clampInt(14 + detOffset(seed, 'pos', 4), 5, 30, 14)),
      vision: c99(clampInt(Math.round(gkkicking * 0.55) + detOffset(seed, 'vis', 4), 20, 68, 40)),
      ballcontrol: c99(numOr(impAttr.ballControl, 22 + detOffset(seed, 'bc', 4))),
      crossing: c99(clampInt(15 + detOffset(seed, 'cro', 4), 8, 30, 15)),
      dribbling: c99(numOr(impAttr.dribbling, 14 + detOffset(seed, 'dri', 4))),
      finishing: c99(numOr(impAttr.finishing, 13 + detOffset(seed, 'fin', 3))),
      freekickaccuracy: c99(clampInt(14 + detOffset(seed, 'fka', 4), 8, 30, 14)),
      headingaccuracy: c99(clampInt(15 + detOffset(seed, 'hea', 4), 8, 30, 15)),
      longpassing: c99(numOr(impAttr.loftedPass, Math.round(gkkicking * 0.52))),
      shortpassing: c99(numOr(impAttr.lowPass, Math.round(gkkicking * 0.48))),
      marking: c99(clampInt(15 + detOffset(seed, 'mrk', 4), 8, 30, 15)),
      shotpower: c99(numOr(impAttr.kickingPower, Math.round(gkkicking * 0.65))),
      longshots: c99(clampInt(14 + detOffset(seed, 'lsh', 4), 8, 30, 14)),
      standingtackle: c99(numOr(impAttr.ballWinning, 16 + detOffset(seed, 'stt', 4))),
      slidingtackle: c99(clampInt(14 + detOffset(seed, 'slt', 4), 8, 28, 14)),
      volleys: c99(clampInt(14 + detOffset(seed, 'vol', 4), 8, 28, 14)),
      curve: c99(clampInt(16 + detOffset(seed, 'cur', 4), 8, 30, 16)),
      penalties: c99(clampInt(20 + detOffset(seed, 'pen', 5), 10, 40, 20)),
      gkdiving,
      gkhandling,
      gkkicking,
      gkpositioning,
      gkreflexes,
    };
  }

  // Outfield player attributes
  const hexPac = numOr(impHex.PAC, numOr(pesHex.PAC, ovr));
  const hexSho = numOr(impHex.SHO, numOr(pesHex.SHO, ovr - 4));
  const hexPas = numOr(impHex.PAS, numOr(pesHex.PAS, ovr - 2));
  const hexDri = numOr(impHex.DRI, numOr(pesHex.DRI, ovr - 2));
  const hexDef = numOr(impHex.DEF, numOr(pesHex.DEF, role === 'CB' || role === 'DM' || role === 'FB' ? ovr : 42));
  const hexPhy = numOr(impHex.PHY, numOr(pesHex.PHY, ovr - 4));

  const acceleration = c99(numOr(impAttr.acceleration, numOr(pesAttr.acceleration, hexPac)));
  const sprintspeed = c99(numOr(impAttr.speed, numOr(pesAttr.speed, hexPac)));
  const finishing = c99(numOr(impAttr.finishing, numOr(pesAttr.finishing, hexSho)));
  const shotpower = c99(numOr(impAttr.kickingPower, numOr(pesAttr.kickingPower, hexSho + 2)));
  const dribbling = c99(numOr(impAttr.dribbling, numOr(pesAttr.dribbling, hexDri)));
  const ballcontrol = c99(numOr(impAttr.ballControl, numOr(pesAttr.ballControl, hexDri)));
  const shortpassing = c99(numOr(impAttr.lowPass, numOr(pesAttr.lowPass, hexPas + 2)));
  const longpassing = c99(numOr(impAttr.loftedPass, numOr(pesAttr.loftedPass, hexPas - 1)));
  const stamina = c99(numOr(impAttr.stamina, numOr(pesAttr.stamina, hexPhy + 2)));
  const strength = c99(numOr(impAttr.physicalContact, numOr(pesAttr.physicalContact, hexPhy)));
  const interceptions = c99(numOr(impAttr.defensiveAwareness, numOr(pesAttr.defensiveAwareness, hexDef)));
  const standingtackle = c99(numOr(impAttr.ballWinning, numOr(pesAttr.ballWinning, hexDef)));

  const wingBonus = (role === 'WG' || role === 'FB') ? 4 : 0;
  const aerialBonus = (role === 'CB' || role === 'ST') ? 5 : -4;
  const attBonus = (role === 'ST' || role === 'WG' || role === 'AM') ? 3 : -3;

  return {
    acceleration,
    sprintspeed,
    agility: c99(hexDri * 0.55 + hexPac * 0.45 + detOffset(seed, 'agi', 3)),
    balance: c99(numOr(pesAttr.balance, hexDri * 0.6 + hexPac * 0.4) + detOffset(seed, 'bal', 2)),
    jumping: c99(numOr(pesAttr.jump, hexPhy * 0.7 + ovr * 0.3) + detOffset(seed, 'jmp', 3)),
    stamina,
    strength,
    reactions: c99(ovr * 0.8 + hexDri * 0.2 + detOffset(seed, 'rea', 2)),
    aggression: c99(numOr(pesAttr.aggression, hexPhy * 0.55 + hexDef * 0.45) + detOffset(seed, 'agg', 3)),
    interceptions,
    positioning: c99(
      role === 'CB'
        ? Math.min(72, hexSho * 0.6 + ovr * 0.3)
        : Math.max(40, hexSho * 0.45 + ovr * 0.55 + attBonus + detOffset(seed, 'pos', 2)),
    ),
    vision: c99(hexPas * 0.65 + shortpassing * 0.35 + detOffset(seed, 'vis', 2)),
    ballcontrol,
    crossing: c99(hexPas * 0.6 + longpassing * 0.4 + wingBonus + detOffset(seed, 'cro', 3)),
    dribbling,
    finishing,
    freekickaccuracy: c99(hexPas * 0.5 + hexSho * 0.5 - 4 + detOffset(seed, 'fka', 5)),
    headingaccuracy: c99(
      role === 'CB' || role === 'ST'
        ? (hexPhy * 0.45 + ovr * 0.55 + aerialBonus + detOffset(seed, 'hea', 3))
        : (hexPhy * 0.4 + hexSho * 0.4 + 10 + detOffset(seed, 'hea', 4)),
    ),
    longpassing,
    shortpassing,
    marking: c99(interceptions * 0.55 + standingtackle * 0.45 + detOffset(seed, 'mrk', 2)),
    shotpower,
    longshots: c99(hexSho * 0.62 + shotpower * 0.38 - 1 + detOffset(seed, 'lsh', 3)),
    standingtackle,
    slidingtackle: c99(Math.max(12, standingtackle - 3 + detOffset(seed, 'slt', 2))),
    volleys: c99(hexSho * 0.55 + finishing * 0.45 - 2 + detOffset(seed, 'vol', 3)),
    curve: c99(hexPas * 0.55 + hexDri * 0.45 + wingBonus - 2 + detOffset(seed, 'cur', 4)),
    penalties: c99(hexSho * 0.5 + finishing * 0.5 - 3 + detOffset(seed, 'pen', 4)),
    gkdiving: c99(9 + (fnv1a(`${seed}:gkd`) % 8)),
    gkhandling: c99(9 + (fnv1a(`${seed}:gkh`) % 8)),
    gkkicking: c99(9 + (fnv1a(`${seed}:gkk`) % 8)),
    gkpositioning: c99(9 + (fnv1a(`${seed}:gkp`) % 8)),
    gkreflexes: c99(9 + (fnv1a(`${seed}:gkr`) % 8)),
  };
}

function resolveNationId(rawNationality, nationByNorm, fallbackNationId = 14) {
  if (!rawNationality) return fallbackNationId;
  const norm = normalizeText(rawNationality);
  if (nationByNorm.has(norm)) return nationByNorm.get(norm);
  const aliased = NATION_ALIASES[norm];
  if (aliased && nationByNorm.has(aliased)) return nationByNorm.get(aliased);
  return fallbackNationId;
}

function evaluateFifaPosFit(posCode, slotId) {
  if (slotId === 'GK') return posCode === 0 ? 100 : -60;
  if (posCode === 0) return -60;
  switch (slotId) {
    case 'LB':
      if (posCode === 7 || posCode === 8) return 100;
      if (posCode === 5 || posCode === 6 || posCode === 4) return 78;
      if (posCode === 3 || posCode === 2) return 74;
      if (posCode === 16 || posCode === 27) return 68;
      if (posCode === 10 || posCode === 11) return 66;
      return 45;
    case 'RB':
      if (posCode === 3 || posCode === 2) return 100;
      if (posCode === 5 || posCode === 4 || posCode === 6) return 78;
      if (posCode === 7 || posCode === 8) return 74;
      if (posCode === 12 || posCode === 23) return 68;
      if (posCode === 10 || posCode === 9) return 66;
      return 45;
    case 'LCB':
    case 'RCB':
      if (posCode === 4 || posCode === 5 || posCode === 6 || posCode === 1) return 100;
      if (posCode === 9 || posCode === 10 || posCode === 11) return 82;
      if (posCode === 3 || posCode === 7 || posCode === 2 || posCode === 8) return 76;
      return 40;
    case 'DM':
      if (posCode === 9 || posCode === 10 || posCode === 11) return 100;
      if (posCode === 13 || posCode === 14 || posCode === 15) return 88;
      if (posCode === 4 || posCode === 5 || posCode === 6) return 78;
      if (posCode === 17 || posCode === 18 || posCode === 19) return 74;
      return 45;
    case 'LCM':
    case 'RCM':
      if (posCode === 13 || posCode === 14 || posCode === 15) return 100;
      if (posCode === 17 || posCode === 18 || posCode === 19) return 94;
      if (posCode === 9 || posCode === 10 || posCode === 11) return 88;
      if (posCode === 12 || posCode === 16 || posCode === 23 || posCode === 27) return 76;
      return 45;
    case 'LW':
      if (posCode === 27 || posCode === 16) return 100;
      if (posCode === 23 || posCode === 12) return 86;
      if (posCode === 17 || posCode === 18 || posCode === 19 || posCode === 21 || posCode === 22) return 84;
      if (posCode === 24 || posCode === 25 || posCode === 26) return 80;
      if (posCode === 13 || posCode === 14 || posCode === 15) return 70;
      return 42;
    case 'RW':
      if (posCode === 23 || posCode === 12) return 100;
      if (posCode === 27 || posCode === 16) return 86;
      if (posCode === 17 || posCode === 18 || posCode === 19 || posCode === 20 || posCode === 21) return 84;
      if (posCode === 24 || posCode === 25 || posCode === 26) return 80;
      if (posCode === 13 || posCode === 14 || posCode === 15) return 70;
      return 42;
    case 'ST':
      if (posCode === 24 || posCode === 25 || posCode === 26 || posCode === 21) return 100;
      if (posCode === 20 || posCode === 22 || posCode === 23 || posCode === 27) return 84;
      if (posCode === 17 || posCode === 18 || posCode === 19) return 78;
      return 38;
    default:
      return 60;
  }
}

function buildStartingLineup(rosterEntries, savedSquad) {
  const formation = FORMATION_SLOT_ORDER[savedSquad?.formation] ? savedSquad.formation : '4-3-3';
  const rosterByCareerId = new Map(rosterEntries.map((e) => [e.careerPlayerId, e]));
  const assignedBySlot = {};
  const usedCareerIds = new Set();

  // 1. Honor valid user-saved starters first
  for (const slot of SQUAD_SLOTS) {
    const savedId = savedSquad?.starters?.[slot.id];
    if (savedId && rosterByCareerId.has(savedId) && !usedCareerIds.has(savedId)) {
      assignedBySlot[slot.id] = rosterByCareerId.get(savedId);
      usedCareerIds.add(savedId);
    }
  }

  // 2a. Fill GK first ONLY if a natural GK exists on the roster (never steal a 90-OVR star striker into goal!)
  if (!assignedBySlot.GK) {
    const naturalGks = rosterEntries
      .filter((e) => !usedCareerIds.has(e.careerPlayerId) && (e.preferredposition1 === 0 || e.preferredposition2 === 0))
      .sort((a, b) => {
        const aPrim = a.preferredposition1 === 0 ? 1 : 0;
        const bPrim = b.preferredposition1 === 0 ? 1 : 0;
        if (bPrim !== aPrim) return bPrim - aPrim;
        return b.overallrating - a.overallrating || a.playerid - b.playerid;
      });
    if (naturalGks.length > 0) {
      assignedBySlot.GK = naturalGks[0];
      usedCareerIds.add(naturalGks[0].careerPlayerId);
    }
  }

  // 2b. Fill all 10 outfield slots deterministically by natural fit + overall rating
  const outfieldPrioritySlots = ['ST', 'LW', 'RW', 'LB', 'RB', 'LCB', 'RCB', 'DM', 'LCM', 'RCM'];
  for (const slotId of outfieldPrioritySlots) {
    if (assignedBySlot[slotId]) continue;
    const candidates = rosterEntries.filter((e) => !usedCareerIds.has(e.careerPlayerId));
    if (!candidates.length) break;
    candidates.sort((a, b) => {
      const aFit = Math.max(
        evaluateFifaPosFit(a.preferredposition1, slotId),
        a.preferredposition2 >= 0 ? evaluateFifaPosFit(a.preferredposition2, slotId) - 4 : -100,
      );
      const bFit = Math.max(
        evaluateFifaPosFit(b.preferredposition1, slotId),
        b.preferredposition2 >= 0 ? evaluateFifaPosFit(b.preferredposition2, slotId) - 4 : -100,
      );
      const aScore = a.overallrating + (aFit - 100) * 0.45;
      const bScore = b.overallrating + (bFit - 100) * 0.45;
      if (Math.abs(bScore - aScore) > 0.001) return bScore - aScore;
      if (b.overallrating !== a.overallrating) return b.overallrating - a.overallrating;
      return a.playerid - b.playerid;
    });
    assignedBySlot[slotId] = candidates[0];
    usedCareerIds.add(candidates[0].careerPlayerId);
  }

  // 2c. If club has zero natural GKs in roster, assign best spare non-starter as emergency GK (preserving top 10 outfield stars)
  if (!assignedBySlot.GK) {
    const spareCandidates = rosterEntries
      .filter((e) => !usedCareerIds.has(e.careerPlayerId))
      .sort((a, b) => {
        const aScore = (a.height || 180) * 0.5 + (a.attributes?.jumping || 60) * 0.3 + (a.attributes?.reactions || 60) * 0.2 - a.overallrating * 0.4;
        const bScore = (b.height || 180) * 0.5 + (b.attributes?.jumping || 60) * 0.3 + (b.attributes?.reactions || 60) * 0.2 - b.overallrating * 0.4;
        return bScore - aScore || a.playerid - b.playerid;
      });
    if (spareCandidates.length > 0) {
      assignedBySlot.GK = spareCandidates[0];
      usedCareerIds.add(spareCandidates[0].careerPlayerId);
    }
  }

  const slotOrder = FORMATION_SLOT_ORDER[formation];
  const startersOrdered = slotOrder.map((slotId) => assignedBySlot[slotId]).filter(Boolean);

  // Remaining players -> bench (7) + reserves
  const remaining = rosterEntries.filter((e) => !usedCareerIds.has(e.careerPlayerId));
  const backupGks = remaining.filter((e) => e.preferredposition1 === 0).sort((a, b) => b.overallrating - a.overallrating);
  const outfieldRem = remaining.filter((e) => e.preferredposition1 !== 0).sort((a, b) => b.overallrating - a.overallrating || a.playerid - b.playerid);

  const bench = [];
  if (backupGks.length > 0) bench.push(backupGks[0]);
  for (const p of outfieldRem) {
    if (bench.length >= 7) break;
    bench.push(p);
  }
  const benchIds = new Set(bench.map((e) => e.careerPlayerId));
  const reserves = remaining
    .filter((e) => !benchIds.has(e.careerPlayerId))
    .sort((a, b) => b.overallrating - a.overallrating || a.playerid - b.playerid);

  return {
    formation,
    startersOrdered,
    bench,
    reserves,
  };
}

function extractEaCandidateId(player) {
  const candidates = [player?.fc27PlayerId, player?.fifaId, player?.sourcePlayerId];
  for (const raw of candidates) {
    const direct = Number(raw || 0);
    if (Number.isInteger(direct) && direct >= 1 && direct <= 300000) {
      return direct;
    }
  }
  const idMatch = String(player?.id || '').match(/(?:fc|fm26)-(\d+)$/i);
  if (idMatch) {
    const parsed = Number(idMatch[1]);
    if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 300000) {
      return parsed;
    }
  }
  return null;
}

function nameOverlapScore(careerName, origPlayer) {
  const cNorm = normalizeText(careerName);
  const fullNorm = normalizeText(`${origPlayer.firstName || ''} ${origPlayer.lastName || ''}`);
  const cnNorm = normalizeText(origPlayer.commonName || '');
  const lnNorm = normalizeText(origPlayer.lastName || '');
  if (!cNorm) return 0;
  if (cNorm === fullNorm || (cnNorm && cNorm === cnNorm)) return 100;
  if (lnNorm && lnNorm.length >= 3 && (cNorm.includes(lnNorm) || lnNorm.includes(cNorm))) return 80;
  const cTokens = cNorm.split(' ').filter((t) => t.length >= 3);
  const oTokens = new Set(`${fullNorm} ${cnNorm}`.split(' ').filter((t) => t.length >= 3));
  let hits = 0;
  for (const t of cTokens) {
    if (oTokens.has(t)) hits += 1;
  }
  return hits > 0 ? 50 + hits * 15 : 0;
}

export function resolveSuperLeagueTeamId(team, validTeamsById, usedTeamIds = new Set()) {
  const isAvailable = (tid) => validTeamsById.has(tid) && !usedTeamIds.has(tid);
  if (Number.isInteger(team?.fifa16TeamId) && isAvailable(team.fifa16TeamId)) {
    return team.fifa16TeamId;
  }
  const norm = normalizeText(team?.name || '');
  const mapped = VERIFIED_FIFA16_TEAM_IDS[norm];
  if (mapped && isAvailable(mapped)) {
    return mapped;
  }

  // Exact normalized name match against origIndex.teams (prefer club leagues over international/special)
  const excludedLeagues = new Set([78, 2136, 382, 383, 384, 111, 2000, 2028]);
  for (const [tid, tObj] of validTeamsById.entries()) {
    if (!isAvailable(tid) || excludedLeagues.has(tObj.leagueid)) continue;
    if (normalizeText(tObj.teamname) === norm) return tid;
  }

  // Token-overlap / substring fallback against origIndex.teams so any future promoted club resolves cleanly
  const stopWords = new Set(['fc', 'cf', 'sc', 'sv', 'ac', 'as', 'rc', 'rcd', 'ca', 'vfb', 'vfl', 'rb', 'ogc', 'losc', 'ssc', 'sl', 'tsg', 'fsv', 'cfc', 'de', 'club', 'united', 'city', 'real', 'sporting']);
  const tokens = norm.split(' ').filter((w) => w.length >= 3 && !stopWords.has(w));
  let bestTid = null;
  let bestScore = 0;
  for (const [tid, tObj] of validTeamsById.entries()) {
    if (!isAvailable(tid) || excludedLeagues.has(tObj.leagueid)) continue;
    const tNorm = normalizeText(tObj.teamname);
    if (!tNorm) continue;
    let score = 0;
    if (tNorm.includes(norm) || norm.includes(tNorm)) score += 60;
    for (const tok of tokens) {
      if (tNorm.includes(tok)) score += 35;
    }
    if (score > bestScore) {
      bestScore = score;
      bestTid = tid;
    }
  }
  if (bestTid !== null && bestScore >= 35) {
    return bestTid;
  }

  throw new Error(`Could not resolve valid FIFA 16 teamid for Super League club: "${team?.name}" (${team?.id})`);
}

/**
 * Pure, deterministic Super League DB Plan builder.
 * Takes live career state ({ league, players }) + fifa16-original-index JSON object.
 */
export function buildSuperLeagueDbPlan(rawState, origIndex) {
  const state = rawState?.state || rawState;
  const league = state?.league;
  const playerPool = Array.isArray(state?.players) ? state.players : [];

  if (!league || !Array.isArray(league.teams) || league.teams.length === 0) {
    throw new Error('Invalid career state: missing league.teams');
  }
  if (!origIndex || !Array.isArray(origIndex.players) || !Array.isArray(origIndex.teams)) {
    throw new Error('Invalid FIFA 16 original index JSON');
  }

  // 1. Build lookup tables from original FIFA 16 DB index
  const origTeamsById = new Map(origIndex.teams.map((t) => [t.teamid, t]));
  const origPlayersById = new Map(origIndex.players.map((p) => [p.playerid, p]));
  const nationByNorm = new Map();
  for (const n of origIndex.nations || []) {
    nationByNorm.set(normalizeText(n.nationname), n.nationid);
  }

  // Existing playernames lookup (case-sensitive exact match first)
  const existingNameToId = new Map();
  for (const pn of origIndex.playernames || []) {
    if (!existingNameToId.has(pn.name)) {
      existingNameToId.set(pn.name, pn.nameid);
    }
  }
  let nextNameId = (origIndex.meta?.maxNameId ?? 24859) + 1;
  const playernamesRangeHigh = origIndex.meta?.playernamesRangeHigh ?? 28999;
  const newPlayerNames = [];

  function resolveOrAllocateNameId(nameStr) {
    const cleaned = String(nameStr || '').trim().slice(0, 30);
    if (!cleaned) return 0;
    if (existingNameToId.has(cleaned)) {
      return existingNameToId.get(cleaned);
    }
    if (nextNameId > playernamesRangeHigh) {
      throw new Error(`playernames budget exceeded: nextNameId=${nextNameId} > rangeHigh=${playernamesRangeHigh}`);
    }
    const id = nextNameId;
    nextNameId += 1;
    existingNameToId.set(cleaned, id);
    newPlayerNames.push({
      nameid: id,
      name: cleaned,
      commentaryid: GENERIC_COMMENTARY_ID,
    });
    return id;
  }

  // Index male FIFA 16 players by normalized full name and common name
  const origMaleByName = new Map();
  for (const op of origIndex.players) {
    if (op.gender !== 0) continue;
    const keys = new Set();
    const full = normalizeText(`${op.firstName || ''} ${op.lastName || ''}`);
    if (full) keys.add(full);
    const cn = normalizeText(op.commonName || '');
    if (cn) keys.add(cn);
    for (const k of keys) {
      if (!origMaleByName.has(k)) origMaleByName.set(k, []);
      origMaleByName.get(k).push(op);
    }
  }
  for (const list of origMaleByName.values()) {
    list.sort((a, b) => b.overallrating - a.overallrating || a.playerid - b.playerid);
  }

  // 2. Resolve ALL Super League teams -> verified FIFA 16 teamids
  const usedTeamIds = new Set();
  const slTeams = league.teams.map((team) => {
    const fifaTeamId = resolveSuperLeagueTeamId(team, origTeamsById, usedTeamIds);
    usedTeamIds.add(fifaTeamId);
    const origTeam = origTeamsById.get(fifaTeamId);
    return {
      careerTeamId: team.id,
      careerTeamName: team.name,
      managerType: team.managerType || 'cpu',
      managerName: team.managerName || 'CPU',
      budget: Number(team.budget ?? 100),
      fifaTeamId,
      origTeamName: origTeam.teamname,
      origLeagueId: origTeam.leagueid,
    };
  });

  const slTeamIdSet = new Set(slTeams.map((t) => t.fifaTeamId));
  if (slTeamIdSet.size !== slTeams.length) {
    throw new Error('Duplicate FIFA 16 teamid detected across Super League clubs');
  }

  // 3. Collect ALL current Super League career players across all 30 teams.
  //    Key uniqueness by (teamId, careerPlayerId) so season-rollover Tier-2 overlap players
  //    remain on BOTH teams (preventing squad depletion) while receiving distinct FIFA 16 playerids!
  const clubMap = resolveCurrentClubMap(league);
  const progress = computeSeasonProgressContext(league);
  const poolById = new Map(playerPool.map((p) => [p.id, p]));
  const careerPlayersAll = [];
  const seenRosterKeys = new Set();
  const seenGlobalCareerIds = new Set();
  let duplicateCareerPlayersCloned = 0;

  for (const teamMeta of slTeams) {
    const rawRoster = getTeamRoster(league, teamMeta.careerTeamId, playerPool);
    const shirtNumbers = resolveTeamShirtNumbers(league, teamMeta.careerTeamId, rawRoster);
    for (const entry of rawRoster) {
      const rosterKey = `${teamMeta.careerTeamId}::${entry.id}`;
      if (seenRosterKeys.has(rosterKey)) {
        continue; // Deduplicate identical player appearing twice on the same team
      }
      seenRosterKeys.add(rosterKey);
      const isCrossTeamDuplicate = seenGlobalCareerIds.has(entry.id);
      if (isCrossTeamDuplicate) duplicateCareerPlayersCloned += 1;
      seenGlobalCareerIds.add(entry.id);

      const merged = { ...(poolById.get(entry.id) || {}), ...entry };
      const pesProfile = derivePesProfile(merged, league, clubMap, progress);
      careerPlayersAll.push({
        rosterKey,
        isCrossTeamDuplicate,
        teamMeta,
        careerPlayer: merged,
        pesProfile,
        shirtNumber: clampInt(shirtNumbers[entry.id] ?? pesProfile?.shirtNumber ?? 99, 1, 99, 99),
      });
    }
  }

  // 4. Pass 1 & 2: Match real FIFA 16 players (by EA ID first, then normalized name)
  //    Keyed by rosterKey so cross-team duplicate careerPlayerIds never collide on the same FIFA 16 playerid!
  const claimedFifaPlayerIds = new Set();
  const matchAssignments = new Map(); // rosterKey -> { fifaPlayerId, matchType, origPlayer }

  // Pass 1: Exact EA/FIFA 16 playerid match (verify gender=0 and reasonable name overlap)
  for (const item of careerPlayersAll) {
    if (item.isCrossTeamDuplicate) continue; // Second occurrence always gets a fresh distinct donor slot
    const candId = extractEaCandidateId(item.careerPlayer);
    if (!candId || claimedFifaPlayerIds.has(candId)) continue;
    const orig = origPlayersById.get(candId);
    if (!orig || orig.gender !== 0) continue;
    if (nameOverlapScore(item.careerPlayer.name, orig) >= 50) {
      claimedFifaPlayerIds.add(candId);
      matchAssignments.set(item.rosterKey, {
        fifaPlayerId: candId,
        matchType: 'fifa16_id',
        origPlayer: orig,
      });
    }
  }

  // Pass 2: Strict normalized full-name match against unclaimed male FIFA 16 players.
  // Skip any career player whose EA/FC27 ID exceeds FIFA 16 maxPlayerId (they debuted AFTER FIFA 16 -> avoid homonym collisions!).
  const origMaxPid = origIndex.meta?.maxPlayerId ?? 230917;
  for (const item of careerPlayersAll) {
    if (item.isCrossTeamDuplicate) continue;
    if (matchAssignments.has(item.rosterKey)) continue;
    const knownEaId = extractEaCandidateId(item.careerPlayer);
    if (knownEaId && knownEaId > origMaxPid) continue; // Guaranteed post-FIFA-16 player (e.g. Rodri, Enzo, Pau Torres, Reece James)
    if (String(item.careerPlayer.id || '').startsWith('t2-')) continue; // Generated tier-2 / fictional talent

    const norm = normalizeText(item.careerPlayer.name);
    const words = norm.split(' ').filter(Boolean);
    const careerPos = parseFifa16Positions(item.careerPlayer.position, -1);
    const careerNat = item.careerPlayer.nationality
      ? resolveNationId(item.careerPlayer.nationality, nationByNorm, -1)
      : -1;
    const candidates = origMaleByName.get(norm);
    if (!candidates) continue;

    const chosen = candidates.find((op) => {
      if (claimedFifaPlayerIds.has(op.playerid)) return false;
      // Single-word names require GK/outfield + nationality confirmation to avoid false homonyms (e.g. Pepe, Rodri, Gabriel)
      if (words.length < 2) {
        if (careerNat <= 0 || op.nationality !== careerNat) return false;
      }
      if (careerNat > 0 && op.nationality !== careerNat) return false;
      if (careerPos.validTokens && ((careerPos.pos1 === 0) !== (op.preferredposition1 === 0))) return false;
      return true;
    });
    if (chosen) {
      claimedFifaPlayerIds.add(chosen.playerid);
      matchAssignments.set(item.rosterKey, {
        fifaPlayerId: chosen.playerid,
        matchType: 'fifa16_name',
        origPlayer: chosen,
      });
    }
  }

  // 5. Track TRUE remaining player/GK counts on ALL non-SL clubs using allTeamIds (handles shared All-Star squads accurately)
  const remainingCountByTeam = new Map();
  const remainingGkByTeam = new Map();
  for (const op of origIndex.players) {
    if (claimedFifaPlayerIds.has(op.playerid)) continue;
    const tids = Array.isArray(op.allTeamIds) && op.allTeamIds.length ? op.allTeamIds : (op.clubTeamId > 0 ? [op.clubTeamId] : []);
    for (const tid of tids) {
      if (slTeamIdSet.has(tid)) continue;
      remainingCountByTeam.set(tid, (remainingCountByTeam.get(tid) || 0) + 1);
      if (op.preferredposition1 === 0) {
        remainingGkByTeam.set(tid, (remainingGkByTeam.get(tid) || 0) + 1);
      }
    }
  }

  // 6. Build deterministic, crash-safe donor pool for newer/custom players
  //    Priority 1: Unmatched male non-international players from Free Agents (111592)
  //    Priority 2: Unmatched male non-international players displaced from our 30 SL clubs
  //    Priority 3: Low-rated male non-international surplus players from non-SL clubs (keeping >= 20 players & >= 2 GKs)
  const donorTier1 = [];
  const donorTier2 = [];
  const donorTier3 = [];

  for (const op of origIndex.players) {
    if (op.gender !== 0) continue;
    if (op.isInternational) continue;
    if (claimedFifaPlayerIds.has(op.playerid)) continue;
    if (op.playerid < 1 || op.playerid > 300000) continue;

    if (op.clubTeamId === FREE_AGENTS_TEAM_ID) {
      donorTier1.push(op);
    } else if (slTeamIdSet.has(op.clubTeamId)) {
      donorTier2.push(op);
    } else if (op.clubTeamId > 0 && op.clubLeagueId !== 78 && op.clubLeagueId !== 2136) {
      donorTier3.push(op);
    }
  }

  const donorSort = (a, b) => {
    // Prefer generic heads first (headclasscode=1, hashighqualityhead=0), then lowest OVR, then playerid
    const aGen = (a.headclasscode === 1 && a.hashighqualityhead === 0) ? 0 : 1;
    const bGen = (b.headclasscode === 1 && b.hashighqualityhead === 0) ? 0 : 1;
    if (aGen !== bGen) return aGen - bGen;
    if (a.overallrating !== b.overallrating) return a.overallrating - b.overallrating;
    return a.playerid - b.playerid;
  };
  donorTier1.sort(donorSort);
  donorTier2.sort(donorSort);
  donorTier3.sort(donorSort);

  let tier1Idx = 0;
  let tier2Idx = 0;
  let tier3Idx = 0;
  const donorStats = { fromFreeAgents: 0, fromDisplacedSl: 0, fromNonSlSurplus: 0 };

  function allocateDonorSlot() {
    while (tier1Idx < donorTier1.length) {
      const cand = donorTier1[tier1Idx++];
      if (!claimedFifaPlayerIds.has(cand.playerid)) {
        claimedFifaPlayerIds.add(cand.playerid);
        donorStats.fromFreeAgents += 1;
        return cand;
      }
    }
    while (tier2Idx < donorTier2.length) {
      const cand = donorTier2[tier2Idx++];
      if (!claimedFifaPlayerIds.has(cand.playerid)) {
        claimedFifaPlayerIds.add(cand.playerid);
        donorStats.fromDisplacedSl += 1;
        return cand;
      }
    }
    while (tier3Idx < donorTier3.length) {
      const cand = donorTier3[tier3Idx++];
      if (claimedFifaPlayerIds.has(cand.playerid)) continue;
      const teamCnt = remainingCountByTeam.get(cand.clubTeamId) || 0;
      const gkCnt = remainingGkByTeam.get(cand.clubTeamId) || 0;
      if (teamCnt <= MIN_NON_SL_TEAM_PLAYERS) continue;
      if (cand.preferredposition1 === 0 && gkCnt <= MIN_NON_SL_TEAM_GKS) continue;
      claimedFifaPlayerIds.add(cand.playerid);
      remainingCountByTeam.set(cand.clubTeamId, teamCnt - 1);
      if (cand.preferredposition1 === 0) remainingGkByTeam.set(cand.clubTeamId, gkCnt - 1);
      donorStats.fromNonSlSurplus += 1;
      return cand;
    }
    throw new Error('Exhausted safe FIFA 16 donor playerid slots');
  }

  for (const item of careerPlayersAll) {
    if (matchAssignments.has(item.rosterKey)) continue;
    const donor = allocateDonorSlot();
    matchAssignments.set(item.rosterKey, {
      fifaPlayerId: donor.playerid,
      matchType: 'reallocated_slot',
      origPlayer: donor,
    });
  }

  // 7. Build complete player update records (names, positions, attributes, physical/age metadata)
  const playerPlanByRosterKey = new Map();
  const playersUpdates = [];
  const matchCounts = { fifa16_id: 0, fifa16_name: 0, reallocated_slot: 0 };

  for (const item of careerPlayersAll) {
    const { rosterKey, careerPlayer, pesProfile, teamMeta, shirtNumber } = item;
    const match = matchAssignments.get(rosterKey);
    matchCounts[match.matchType] += 1;
    const orig = match.origPlayer;
    const isRealMatch = match.matchType === 'fifa16_id' || match.matchType === 'fifa16_name';

    const fallbackPos = isRealMatch ? orig.preferredposition1 : 14;
    const posParsed = parseFifa16Positions(careerPlayer.position, fallbackPos);
    const pos1 = posParsed.pos1;
    const pos2 = posParsed.pos2;
    const pos3 = posParsed.pos3;
    const pos4 = posParsed.pos4;

    const overallrating = clampInt(careerPlayer.rating ?? pesProfile?.rating ?? 75, 40, 99, 75);
    const potential = clampInt(
      Math.max(overallrating, careerPlayer.potential ?? pesProfile?.potential ?? overallrating + 2),
      overallrating,
      99,
      overallrating,
    );

    const attrs = deriveFifa16Attributes(careerPlayer, pesProfile, pos1);
    const age = clampInt(careerPlayer.age ?? pesProfile?.age ?? 24, 17, 40, 24);
    const birthdate = computeBirthdateForCareerAge(age, careerPlayer.id || careerPlayer.name);
    const nationality = resolveNationId(
      careerPlayer.nationality,
      nationByNorm,
      isRealMatch ? orig.nationality : 14,
    );

    const footStr = normalizeText(pesProfile?.foot || careerPlayer.foot || '');
    const preferredfoot = footStr.includes('link') || footStr.includes('left') ? 2 : 1;
    const skillMovesStars = clampInt(pesProfile?.skillMoves ?? (pos1 === 0 ? 1 : 3), 1, 5, 3);
    const skillmoves = clampInt(skillMovesStars - 1, 0, 4, 2); // FIFA 16 stores 0..4
    const weakfootabilitytypecode = clampInt(pesProfile?.weakFoot ?? 3, 1, 5, 3);

    const role = positionCodeToRole(pos1);
    const attackingworkrate = (role === 'ST' || role === 'WG' || role === 'AM') ? 2 : (role === 'GK' || role === 'CB' ? 0 : 1);
    const defensiveworkrate = (role === 'CB' || role === 'DM' || role === 'FB') ? 2 : (role === 'ST' || role === 'GK' ? 0 : 1);

    let firstName;
    let lastName;
    let commonName;
    let jerseyName;
    let firstnameid;
    let lastnameid;
    let commonnameid;
    let playerjerseynameid;

    if (isRealMatch) {
      // Keep authentic FIFA 16 name IDs & commentary for verified real FIFA 16 players
      firstnameid = orig.firstnameid;
      lastnameid = orig.lastnameid;
      commonnameid = orig.commonnameid;
      playerjerseynameid = orig.playerjerseynameid;
      firstName = orig.firstName;
      lastName = orig.lastName;
      commonName = orig.commonName;
      jerseyName = orig.jerseyName;
    } else {
      const split = splitPlayerNameForFifa16(careerPlayer.name);
      firstName = split.firstName;
      lastName = split.lastName;
      commonName = split.commonName;
      jerseyName = split.jerseyName;
      firstnameid = resolveOrAllocateNameId(firstName);
      lastnameid = resolveOrAllocateNameId(lastName);
      commonnameid = resolveOrAllocateNameId(commonName);
      playerjerseynameid = resolveOrAllocateNameId(jerseyName);
    }

    // Sensible physical dimensions for reallocated slots (matched players preserve authentic height/weight)
    const defaultHeightByRole = { GK: 190, CB: 187, ST: 183, DM: 181, CM: 179, FB: 178, AM: 177, WG: 176 };
    const defaultWeightByRole = { GK: 84, CB: 81, ST: 78, DM: 76, CM: 74, FB: 73, AM: 71, WG: 71 };
    const height = isRealMatch
      ? orig.height
      : clampInt((defaultHeightByRole[role] || 180) + detOffset(careerPlayer.id, 'ht', 5), 165, 202, 180);
    const weight = isRealMatch
      ? orig.weight
      : clampInt((defaultWeightByRole[role] || 75) + detOffset(careerPlayer.id, 'wt', 5), 62, 96, 75);

    const record = {
      careerPlayerId: careerPlayer.id,
      careerName: careerPlayer.name,
      careerPosition: careerPlayer.position || '',
      teamid: teamMeta.fifaTeamId,
      careerTeamId: teamMeta.careerTeamId,
      playerid: match.fifaPlayerId,
      matchType: match.matchType,
      preserveAppearance: isRealMatch,
      headclasscode: isRealMatch ? orig.headclasscode : 1,
      hashighqualityhead: isRealMatch ? orig.hashighqualityhead : 0,
      firstnameid,
      lastnameid,
      commonnameid,
      playerjerseynameid,
      firstName,
      lastName,
      commonName,
      jerseyName,
      overallrating,
      potential,
      preferredposition1: pos1,
      preferredposition2: pos2,
      preferredposition3: pos3,
      preferredposition4: pos4,
      nationality,
      age,
      birthdate,
      height,
      weight,
      preferredfoot,
      skillmoves,
      weakfootabilitytypecode,
      attackingworkrate,
      defensiveworkrate,
      internationalrep: overallrating >= 88 ? 5 : overallrating >= 83 ? 4 : overallrating >= 78 ? 3 : overallrating >= 73 ? 2 : 1,
      shirtNumber,
      attributes: attrs,
    };

    playerPlanByRosterKey.set(rosterKey, record);
    playersUpdates.push(record);
  }

  // 8. Build teamplayerlinks, default_teamsheets, and recalculated teams ratings for all 30 SL clubs
  const teamsPlan = [];
  const teamPlayerLinksPlan = [];
  const defaultTeamSheetsPlan = [];

  const rosterByTeamId = new Map();
  for (const p of playersUpdates) {
    if (!rosterByTeamId.has(p.teamid)) rosterByTeamId.set(p.teamid, []);
    rosterByTeamId.get(p.teamid).push(p);
  }

  for (let idx = 0; idx < slTeams.length; idx += 1) {
    const teamMeta = slTeams[idx];
    const roster = rosterByTeamId.get(teamMeta.fifaTeamId) || [];
    const savedSquad = getTeamSquad(league, teamMeta.careerTeamId);
    const lineup = buildStartingLineup(roster, savedSquad);
    const formSpec = origIndex.formations?.[lineup.formation] || FALLBACK_FORMATIONS[lineup.formation] || FALLBACK_FORMATIONS['4-3-3'];

    // Build teamplayerlinks entries for this club (unique jersey numbers 1..99 guaranteed)
    const usedJerseys = new Set();
    const allocateJersey = (preferred) => {
      const p = clampInt(preferred, 1, 99, 99);
      if (!usedJerseys.has(p)) {
        usedJerseys.add(p);
        return p;
      }
      for (let n = 1; n <= 99; n += 1) {
        if (!usedJerseys.has(n)) {
          usedJerseys.add(n);
          return n;
        }
      }
      return 99;
    };

    const sheetPlayerIds = [];

    // 11 Starters (slots 0..10)
    for (let s = 0; s < lineup.startersOrdered.length; s += 1) {
      const p = lineup.startersOrdered[s];
      const posCode = formSpec.positions[s] ?? p.preferredposition1;
      const jerseynumber = allocateJersey(p.shirtNumber);
      p.shirtNumber = jerseynumber;
      sheetPlayerIds.push(p.playerid);
      teamPlayerLinksPlan.push({
        teamid: teamMeta.fifaTeamId,
        playerid: p.playerid,
        position: posCode,
        jerseynumber,
      });
    }

    // 7 Bench players (slots 11..17, position=28)
    for (const p of lineup.bench) {
      const jerseynumber = allocateJersey(p.shirtNumber);
      p.shirtNumber = jerseynumber;
      sheetPlayerIds.push(p.playerid);
      teamPlayerLinksPlan.push({
        teamid: teamMeta.fifaTeamId,
        playerid: p.playerid,
        position: 28,
        jerseynumber,
      });
    }

    // Reserves (slots 18+, position=29)
    for (const p of lineup.reserves) {
      const jerseynumber = allocateJersey(p.shirtNumber);
      p.shirtNumber = jerseynumber;
      sheetPlayerIds.push(p.playerid);
      teamPlayerLinksPlan.push({
        teamid: teamMeta.fifaTeamId,
        playerid: p.playerid,
        position: 29,
        jerseynumber,
      });
    }

    // Pad default_teamsheets playerid0..51 to exactly 52 slots (-1 for empty slots)
    const padded52 = [];
    for (let s = 0; s < 52; s += 1) {
      padded52.push(s < sheetPlayerIds.length ? sheetPlayerIds[s] : -1);
    }

    // Set-piece takers & captain strictly from starting XI
    const starters = lineup.startersOrdered;
    const outfieldStarters = starters.slice(1);
    const pickBest = (list, scoreFn) => {
      const pool = list.length ? list : starters;
      return [...pool].sort((a, b) => scoreFn(b) - scoreFn(a) || b.overallrating - a.overallrating)[0]?.playerid ?? starters[0].playerid;
    };

    const captainid = pickBest(starters, (p) => p.overallrating * 2 + Math.min(35, p.age));
    const penaltytakerid = pickBest(outfieldStarters, (p) => p.attributes.penalties * 2 + p.attributes.finishing);
    const freekicktakerid = pickBest(outfieldStarters, (p) => p.attributes.freekickaccuracy * 2 + p.attributes.curve);
    const leftfreekicktakerid = freekicktakerid;
    const rightfreekicktakerid = freekicktakerid;
    const longkicktakerid = pickBest(outfieldStarters, (p) => p.attributes.shotpower + p.attributes.longpassing);
    const leftcornerkicktakerid = pickBest(outfieldStarters, (p) => p.attributes.crossing * 2 + p.attributes.curve);
    const rightcornerkicktakerid = pickBest(outfieldStarters, (p) => p.attributes.crossing * 2 + p.attributes.curve + (p.preferredfoot === 2 ? 4 : 0));

    // Recalculate team ratings from starting XI
    const attGroup = starters.filter((p) => ['ST', 'WG', 'AM'].includes(positionCodeToRole(p.preferredposition1)));
    const midGroup = starters.filter((p) => ['CM', 'DM', 'AM'].includes(positionCodeToRole(p.preferredposition1)));
    const defGroup = starters.filter((p) => ['GK', 'CB', 'FB'].includes(positionCodeToRole(p.preferredposition1)));
    const avgOvr = (arr, fb) => (arr.length ? clampInt(arr.reduce((s, p) => s + p.overallrating, 0) / arr.length, 40, 99, fb) : fb);

    const overallrating = avgOvr(starters, 78);
    const attackrating = avgOvr(attGroup, overallrating);
    const midfieldrating = avgOvr(midGroup, overallrating);
    const defenserating = avgOvr(defGroup, overallrating);

    const preferredRival = SUPER_LEAGUE_RIVALS[teamMeta.fifaTeamId];
    const rivalteam = (preferredRival && slTeamIdSet.has(preferredRival) && preferredRival !== teamMeta.fifaTeamId)
      ? preferredRival
      : slTeams[(idx + 1) % slTeams.length].fifaTeamId;

    teamsPlan.push({
      careerTeamId: teamMeta.careerTeamId,
      careerTeamName: teamMeta.careerTeamName,
      teamid: teamMeta.fifaTeamId,
      origTeamName: teamMeta.origTeamName,
      origLeagueId: teamMeta.origLeagueId,
      targetLeagueId: SUPER_LEAGUE_ID,
      tablePosition: idx + 1,
      managerType: teamMeta.managerType,
      managerName: teamMeta.managerName,
      formation: lineup.formation,
      rosterCount: roster.length,
      overallrating,
      attackrating,
      midfieldrating,
      defenserating,
      transferbudget: clampInt(Math.round(teamMeta.budget * 1_000_000), 0, 500_000_000, 100_000_000),
      rivalteam,
      captainid,
      penaltytakerid,
      freekicktakerid,
      leftfreekicktakerid,
      rightfreekicktakerid,
      longkicktakerid,
      leftcornerkicktakerid,
      rightcornerkicktakerid,
    });

    defaultTeamSheetsPlan.push({
      teamid: teamMeta.fifaTeamId,
      formation: lineup.formation,
      formationaudioid: formSpec.formationaudioid,
      positions: formSpec.positions,
      offsets: formSpec.offsets,
      playerids: padded52,
      captainid,
      penaltytakerid,
      freekicktakerid,
      leftfreekicktakerid,
      rightfreekicktakerid,
      longkicktakerid,
      leftcornerkicktakerid,
      rightcornerkicktakerid,
    });
  }

  // 9. Verify non-SL clubs & original leagues safety
  const displacedRowTeams = origIndex.teams
    .filter((t) => t.leagueid === SUPER_LEAGUE_ID && !slTeamIdSet.has(t.teamid))
    .map((t, i) => ({
      teamid: t.teamid,
      teamname: t.teamname,
      origLeagueId: SUPER_LEAGUE_ID,
      targetLeagueId: DISPLACED_ROW_LEAGUE_ID,
      tablePosition: i + 1,
    }));

  // Verify every original league still has remaining teams (zero empty leagues)
  const affectedSourceLeagues = {};
  for (const t of slTeams) {
    if (!affectedSourceLeagues[t.origLeagueId]) {
      const origCount = origIndex.teams.filter((ot) => ot.leagueid === t.origLeagueId).length;
      affectedSourceLeagues[t.origLeagueId] = { leagueid: t.origLeagueId, original: origCount, moved: 0, remaining: origCount };
    }
    affectedSourceLeagues[t.origLeagueId].moved += 1;
    affectedSourceLeagues[t.origLeagueId].remaining -= 1;
  }
  for (const info of Object.values(affectedSourceLeagues)) {
    if (info.remaining <= 0) {
      throw new Error(`Safety check failed: league ${info.leagueid} would become empty!`);
    }
  }

  // Check if any non-SL club dropped below 18 players due to real FIFA 16 players moving into SL
  // (and prepare backfill assignments from unused displaced SL players if ever needed!)
  const unusedDisplacedSlPlayers = donorTier2.filter((op) => !claimedFifaPlayerIds.has(op.playerid));
  const nonSlBackfills = [];
  let minNonSlClubPlayers = 999;
  for (const t of origIndex.teams) {
    if (slTeamIdSet.has(t.teamid)) continue;
    if (t.playerCount === 0) continue; // e.g., World XI (111072), OTP Generics, Create Player
    if (t.leagueid === 78 || t.leagueid === 2136 || t.leagueid === 382 || t.leagueid === 383 || t.leagueid === 111) continue;
    let cnt = remainingCountByTeam.get(t.teamid) || 0;
    while (cnt < 18 && unusedDisplacedSlPlayers.length > 0) {
      const fill = unusedDisplacedSlPlayers.shift();
      claimedFifaPlayerIds.add(fill.playerid);
      nonSlBackfills.push({
        teamid: t.teamid,
        playerid: fill.playerid,
        position: 29,
        jerseynumber: 99 - (18 - cnt),
      });
      cnt += 1;
      remainingCountByTeam.set(t.teamid, cnt);
    }
    if (cnt < minNonSlClubPlayers) minNonSlClubPlayers = cnt;
  }

  // 10. Build exact LanguageStrings updates for eng_us.db & ger_de.db
  const buildLocaleUpdates = (lang) => {
    const src = origIndex.localeStrings?.[lang] || {};
    const restOfWorldLabel = lang === 'ger_de' ? 'Rest der Welt' : 'Rest of World';
    const entries = [
      // SUPER LEAGUE leagueid=76 + countryid=211
      { stringid: 'LeagueName_76', newText: 'SUPER LEAGUE' },
      { stringid: 'LeagueName_Abbr15_76', newText: 'SUPER LEAGUE' },
      { stringid: 'NationName_211', newText: 'SUPER LEAGUE' },
      { stringid: 'NationName_211_abbr_15', newText: 'SUPER LEAGUE' },
      // Relocated original Rest of World clubs -> leagueid=384, countryid=216
      { stringid: 'LeagueName_384', newText: restOfWorldLabel },
      { stringid: 'LeagueName_Abbr15_384', newText: restOfWorldLabel },
      { stringid: 'NationName_216', newText: restOfWorldLabel },
      { stringid: 'NationName_216_abbr_15', newText: restOfWorldLabel },
      // Scoreboard banner & Friendly match labels -> SUPER LEAGUE
      { stringid: 'TrophyName_15', newText: 'SUPER LEAGUE' },
      { stringid: 'TrophyName_Abbr15_15', newText: 'SUPER LEAGUE' },
      { stringid: 'TROPHYNAME_ABBR15_2028', newText: 'SUPER LEAGUE' },
      { stringid: 'MatchType1', newText: 'SUPER LEAGUE' },
      { stringid: 'MatchType25', newText: 'SUPER LEAGUE' },
      { stringid: 'MatchTypeFriendly', newText: 'SUPER LEAGUE' },
      { stringid: 'Friendly', newText: 'SUPER LEAGUE' },
      { stringid: 'CLUB_MATCH_CHALLENGE', newText: 'SUPER LEAGUE' },
      { stringid: 'CLUBS_FRIENDLY_MATCH', newText: 'SUPER LEAGUE' },
      { stringid: 'MatchTypeOnlineFriendlies', newText: 'SUPER LEAGUE' },
    ];
    return entries.map((e) => {
      const orig = src[e.stringid];
      if (!orig) {
        throw new Error(`Missing verified locale key "${e.stringid}" in ${lang}`);
      }
      return {
        stringid: e.stringid,
        hashid: orig.hashid,
        originalText: orig.originalText,
        newText: e.newText,
      };
    });
  };

  // Displaced 2015 players from SL clubs who are neither matched nor reused -> move cleanly to Free Agents (111592)
  const displacedToFreeAgents = [];
  for (const op of origIndex.players) {
    if (!slTeamIdSet.has(op.clubTeamId)) continue;
    if (claimedFifaPlayerIds.has(op.playerid)) continue;
    displacedToFreeAgents.push({
      playerid: op.playerid,
      origTeamId: op.clubTeamId,
      targetTeamId: FREE_AGENTS_TEAM_ID,
    });
  }

  return {
    schema: 'superleague-fifa16-db-plan-v1',
    generatedAt: new Date().toISOString(),
    careerMeta: {
      leagueName: league.name || 'Super League',
      season: league.season || '2026/27',
      currentDate: league.currentDate || '2026-08-01',
      teamsCount: teamsPlan.length,
      playersCount: playersUpdates.length,
      teamPlayerLinksCount: teamPlayerLinksPlan.length,
    },
    schemaConstraints: {
      playersRangeHigh: origIndex.meta?.playersRangeHigh ?? 300000,
      playernamesRangeHigh,
      origMaxNameId: origIndex.meta?.maxNameId ?? 24859,
      newMaxNameId: nextNameId - 1,
      teamplayerlinksRangeHigh: origIndex.meta?.teamplayerlinksRangeHigh ?? 300000,
      leagueteamlinksRangeHigh: origIndex.meta?.leagueteamlinksRangeHigh ?? 3000,
      skillmovesRange: [0, 4],
      weakfootRange: [1, 5],
      attributeRange: [1, 99],
      preferredFootMap: { right: 1, left: 2 },
      commentaryIdDefault: GENERIC_COMMENTARY_ID,
      teamsheetsNote: 'teamsheets has 800 empty user slots (teamid=0) in untouched DB; Kick-Off loads lineups from default_teamsheets + teamplayerlinks + teams.',
    },
    leagueConfig: {
      superLeagueId: SUPER_LEAGUE_ID,
      superLeagueName: 'SUPER LEAGUE',
      superLeagueCountryId: SUPER_LEAGUE_COUNTRY_ID,
      superLeagueLevel: 1,
      superLeagueTopTier: 1,
      displacedRowLeagueId: DISPLACED_ROW_LEAGUE_ID,
      displacedRowCountryId: DISPLACED_ROW_COUNTRY_ID,
      displacedRowName: 'Rest of World',
      superLeagueTeamIds: teamsPlan.map((t) => t.teamid),
      displacedRowTeams,
      affectedSourceLeagues: Object.values(affectedSourceLeagues),
    },
    stats: {
      teamsMapped: teamsPlan.length,
      totalCareerPlayers: playersUpdates.length,
      matchedByFifa16Id: matchCounts.fifa16_id,
      matchedByFifa16Name: matchCounts.fifa16_name,
      reallocatedDonorSlots: matchCounts.reallocated_slot,
      duplicateCareerPlayersCloned,
      donorBreakdown: donorStats,
      newPlayerNamesAdded: newPlayerNames.length,
      displacedSlPlayersToFreeAgents: displacedToFreeAgents.length,
      nonSlBackfillsApplied: nonSlBackfills.length,
      minNonSlClubPlayersRemaining: minNonSlClubPlayers,
    },
    newPlayerNames,
    teams: teamsPlan,
    players: playersUpdates,
    teamPlayerLinks: teamPlayerLinksPlan,
    defaultTeamSheets: defaultTeamSheetsPlan,
    nonSlBackfills,
    displacedToFreeAgents,
    localeUpdates: {
      eng_us: buildLocaleUpdates('eng_us'),
      ger_de: buildLocaleUpdates('ger_de'),
    },
  };
}

function ensureOriginalIndex(indexPath) {
  if (fs.existsSync(indexPath)) {
    return JSON.parse(fs.readFileSync(indexPath, 'utf8'));
  }
  execFileSync(
    SYSWOW64_POWERSHELL,
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', EXPORT_INDEX_PS1, '-OutPath', indexPath],
    { stdio: 'inherit' },
  );
  return JSON.parse(fs.readFileSync(indexPath, 'utf8'));
}

const DEFAULT_SHARED_STATE_PATH = path.resolve(MOD_ROOT, '..', 'runtime-data', 'shared-state.json');

async function loadCareerState({ stateUrl, stateFile }) {
  if (stateFile) {
    return JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  }
  try {
    const res = await fetch(stateUrl, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.json();
  } catch (err) {
    if (fs.existsSync(DEFAULT_SHARED_STATE_PATH)) {
      console.warn(`Live API ${stateUrl} unavailable (${err.message}); falling back read-only to ${DEFAULT_SHARED_STATE_PATH}`);
      return JSON.parse(fs.readFileSync(DEFAULT_SHARED_STATE_PATH, 'utf8'));
    }
    throw new Error(`Failed to fetch career state from ${stateUrl}: ${err.message}`);
  }
}

function parseCliArgs(argv) {
  const opts = {
    stateUrl: DEFAULT_STATE_URL,
    stateFile: '',
    indexPath: DEFAULT_INDEX_PATH,
    outPath: DEFAULT_OUT_PATH,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--state-url' && argv[i + 1]) opts.stateUrl = argv[++i];
    else if (arg === '--state-file' && argv[i + 1]) opts.stateFile = path.resolve(argv[++i]);
    else if (arg === '--index' && argv[i + 1]) opts.indexPath = path.resolve(argv[++i]);
    else if (arg === '--out' && argv[i + 1]) opts.outPath = path.resolve(argv[++i]);
  }
  return opts;
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  const origIndex = ensureOriginalIndex(opts.indexPath);
  const rawState = await loadCareerState(opts);
  const plan = buildSuperLeagueDbPlan(rawState, origIndex);

  fs.mkdirSync(path.dirname(opts.outPath), { recursive: true });
  fs.writeFileSync(opts.outPath, `${JSON.stringify(plan, null, 2)}\n`, 'utf8');

  console.log(`Wrote Super League DB plan: ${opts.outPath}`);
  console.log(`League: leagueid=${plan.leagueConfig.superLeagueId} (${plan.leagueConfig.superLeagueName}), countryid=${plan.leagueConfig.superLeagueCountryId}`);
  console.log(`Teams: ${plan.stats.teamsMapped} | Players: ${plan.stats.totalCareerPlayers} (ID match=${plan.stats.matchedByFifa16Id}, Name match=${plan.stats.matchedByFifa16Name}, Reallocated=${plan.stats.reallocatedDonorSlots})`);
  console.log(`Donors: FA=${plan.stats.donorBreakdown.fromFreeAgents}, DisplacedSL=${plan.stats.donorBreakdown.fromDisplacedSl}, NonSLSurplus=${plan.stats.donorBreakdown.fromNonSlSurplus}`);
  console.log(`New playernames: ${plan.stats.newPlayerNamesAdded} (maxNameId=${plan.schemaConstraints.newMaxNameId} / ${plan.schemaConstraints.playernamesRangeHigh})`);
  console.log(`Min non-SL club players remaining: ${plan.stats.minNonSlClubPlayersRemaining} (backfills=${plan.stats.nonSlBackfillsApplied})`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  main().catch((err) => {
    console.error(`ERROR: ${err.message}`);
    process.exit(1);
  });
}
