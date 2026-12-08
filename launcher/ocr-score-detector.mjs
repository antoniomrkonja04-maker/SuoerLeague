import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const launcherDir = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_OCR_SCRIPT = path.join(launcherDir, 'screen-ocr.ps1');

export const NO_FIFA_WINDOW_MARKER = '__NO_FIFA_WINDOW__';
export const BLACK_FRAME_FULLSCREEN_MARKER = '__BLACK_FRAME_FULLSCREEN__';
export const DEFAULT_MAX_SOCCER_GOALS = 15;

const ENDSCREEN_PATTERNS = [
  /\bVOLLZEIT\b/i,
  /\bSPIELENDE\b/i,
  /\bENDSTAND\b/i,
  /\bSPIELFAKTEN\b/i,
  /\bWEITER\b/i,
  /\bR[UÜ]CKSPIEL\b/i,
  /\bSPIELERBEWERTUNGEN\b/i,
  /\bSPIELLEISTUNG\b/i,
  /\bFULL\s*TIME\b/i,
  /\bFT\b/i,
  /\bMATCH\s*FACTS\b/i,
  /\bFINAL\s*SCORE\b/i,
  /\bREMATCH\b/i,
  /\bADVANCE\b/i,
  /\bPLAYER\s*RATINGS\b/i,
  /\bMATCH\s*PERFORMANCE\b/i,
  /\bHIGHLIGHTS\b/i,
  /\bEND\s*MATCH\b/i,
  /\bMATCH\s*REPORT\b/i,
  /\bERGEBNIS\b/i,
  /\bNACH\s+VERL[AÄ]NGERUNG\b/i,
  /\bELFMETERSCHIE[Sß]EN\b/i,
  /\bPENALTIES\b/i,
  /\bEXTRA\s*TIME\b/i,
  /\bPOST[\s-]*MATCH\b/i,
  /\bSPIELBERICHT\b/i,
  /\bSPIELZUSAMMENFASSUNG\b/i,
  /\bMATCH\s*HIGHLIGHTS\b/i,
  /\bSPIELER\s+DES\s+SPIELS\b/i,
  /\bMAN\s+OF\s+THE\s+MATCH\b/i,
];

const NOISE_LINE_PATTERNS = [
  /(?:https?:\/\/|file:\/\/|superleague:\/\/|www\.)/i,
  /(?:^|\s)[A-Za-z]:\\/,
  /\\(?:users|downloads|documents|program files|windows)\\/i,
  /career-online|fu-?ballkarriere|127\.0\.0\.1|localhost:\d|visual studio code/i,
];

const STAT_LINE_PATTERNS = /\b(schusse|schüsse|shots|torschusse|torschüsse|ecken|corners|fouls|abseits|offsides|passe|pässe|passes|pass\s*accuracy|tackles|zweikampfe|zweikämpfe|ballbesitz|possession|paraden|saves|xg|yellow\s*cards|red\s*cards|gelbe\s*karten|rote\s*karten|player\s*ratings|spielerbewertungen)\b/i;

const CLUB_STOPWORDS = new Set([
  'fc', 'cf', 'sc', 'sv', 'ac', 'as', 'ss', 'ssc', 'rb', 'rc', 'rcd', 'ud', 'cd',
  'ogc', 'losc', 'olympique', 'sporting', 'club', 'clube', 'de', 'del', 'la', 'le',
  'les', 'st', 'saint', 'san', 'real', 'athletic', 'atletico', 'borussia', 'eintracht',
  'bayer', 'vfb', 'vfl', 'tsg', 'fsv', 'tsv', '04', '05', '09', '1899', '1909',
  'united', 'city', 'hotspur', 'albion', 'rovers', 'wanderers', 'calcio',
]);

const KNOWN_TEAM_ALIASES = {
  'fc bayern munchen': ['bayern', 'fc bayern', 'bayern munchen', 'bayern munich', 'fcb'],
  'real madrid': ['real madrid', 'r madrid', 'madrid', 'rma'],
  'fc barcelona': ['barcelona', 'fc barcelona', 'barca', 'fcb'],
  'atletico madrid': ['atletico', 'atletico madrid', 'atl madrid', 'atm'],
  'paris saint germain': ['paris', 'psg', 'paris sg', 'paris saint germain'],
  'manchester city': ['man city', 'manchester city', 'mci'],
  'manchester united': ['man utd', 'man united', 'manchester utd', 'manchester united', 'mun'],
  'tottenham hotspur': ['tottenham', 'spurs', 'tot'],
  'borussia dortmund': ['dortmund', 'bvb', 'borussia dortmund'],
  'bayer 04 leverkusen': ['leverkusen', 'bayer 04', 'bayer leverkusen', 'b04'],
  'rb leipzig': ['leipzig', 'rb leipzig', 'rbl'],
  'eintracht frankfurt': ['frankfurt', 'eintracht', 'sge'],
  'inter mailand': ['inter', 'inter mailand', 'inter milan', 'internazionale'],
  'ac mailand': ['milan', 'ac milan', 'ac mailand'],
  'juventus turin': ['juventus', 'juve', 'piemonte'],
  'ssc neapel': ['neapel', 'napoli', 'ssc napoli'],
  'atalanta bergamo': ['atalanta', 'bergamo'],
  'as rom': ['as rom', 'roma', 'as roma'],
  'olympique marseille': ['marseille', 'om'],
  'olympique lyonnais': ['lyon', 'ol', 'olympique lyon'],
  'as monaco': ['monaco', 'asm'],
  'losc lille': ['lille', 'losc'],
  'ogc nizza': ['nizza', 'nice', 'ogc nice'],
  'arsenal': ['arsenal', 'ars'],
  'fc arsenal': ['arsenal', 'fc arsenal', 'ars'],
  'liverpool': ['liverpool', 'liv'],
  'chelsea': ['chelsea', 'che'],
  'newcastle united': ['newcastle', 'newcastle utd', 'new'],
  'aston villa': ['aston villa', 'villa', 'avl'],
  'athletic club': ['athletic', 'bilbao', 'athletic bilbao', 'athletic club'],
  'fc porto': ['porto', 'fcp'],
  'benfica lissabon': ['benfica', 'slb'],
};

export function normalizeOcrText(raw = '') {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function buildTeamSearchAliases(teamName = '') {
  const norm = normalizeOcrText(teamName);
  if (!norm) return [];
  const aliases = new Set([norm]);
  if (KNOWN_TEAM_ALIASES[norm]) {
    for (const a of KNOWN_TEAM_ALIASES[norm]) aliases.add(a);
  }
  const tokens = norm.split(' ').filter((t) => t.length >= 3);
  for (const token of tokens) {
    if (!CLUB_STOPWORDS.has(token) && token.length >= 4) {
      aliases.add(token);
    }
  }
  if (tokens.length >= 2) {
    aliases.add(tokens.slice(0, 2).join(' '));
    aliases.add(tokens.slice(-2).join(' '));
  }
  return [...aliases].sort((a, b) => b.length - a.length);
}

function findTeamPosition(normalizedText, teamName) {
  const aliases = buildTeamSearchAliases(teamName);
  for (const alias of aliases) {
    const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?:^|\\s)${escaped}(?:\\s|$)`, 'i');
    const match = re.exec(normalizedText);
    if (match) {
      return { matched: true, index: match.index, alias };
    }
  }
  return { matched: false, index: -1, alias: '' };
}

function lineMatchesTeam(line, aliases) {
  if (!aliases.length) return false;
  const nl = normalizeOcrText(line);
  if (!nl) return false;
  for (const alias of aliases) {
    const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`(?:^|\\s)${escaped}(?:\\s|$)`, 'i').test(nl)) {
      return true;
    }
  }
  return false;
}

function isReasonableGoalCount(n, maxScore = DEFAULT_MAX_SOCCER_GOALS) {
  return Number.isInteger(n) && n >= 0 && n <= maxScore;
}

function isLeadingZeroArtifact(rawToken) {
  return typeof rawToken === 'string' && /^0\d+$/.test(rawToken);
}

function isNoiseLine(line) {
  if (!line) return true;
  if (/%/.test(line)) return true;
  if (STAT_LINE_PATTERNS.test(line)) return true;
  return NOISE_LINE_PATTERNS.some((re) => re.test(line));
}

function sanitizeLineForScoreExtraction(line) {
  let cleaned = String(line || '');
  // Strip ISO timestamps like 2026-11-23T22:40:17 or 2026-11-23 22:40
  cleaned = cleaned.replace(/(?<!\d)\d{4}[-./]\d{1,2}[-./]\d{1,2}[T\s]\d{1,2}:\d{2}(?::\d{2})?(?!\d)/g, ' ');
  // Strip dates and 3-part hyphen/dot/slash sequences like 23-11-2026, 22-40-17, 23.11.2026, 11/23/26
  cleaned = cleaned.replace(/(?<!\d)\d{1,4}\s*[-./–—]\s*\d{1,2}\s*[-./–—]\s*\d{1,4}(?!\d)/g, ' ');
  // Strip compact clock times like 90:00, 45:00, 23:14, 18:30, 02:05, 45+2:00
  cleaned = cleaned.replace(/(?<!\d)\d{1,3}(?:\+\d{1,2})?:\d{2}(?::\d{2})?(?!\d)/g, ' ');
  // Strip player ratings like 8.4 or 7,9
  cleaned = cleaned.replace(/(?<!\d)\d{1,2}[.,]\d{1,2}(?!\d)/g, ' ');
  // Strip goal minute markers like 22' or 90+2'
  cleaned = cleaned.replace(/(?<!\d)\d{1,3}(?:\+\d{1,2})?\s*['’]/g, ' ');
  return cleaned.replace(/\s+/g, ' ').trim();
}

function extractSingleTeamLineScore(cleanedLine, aliases, maxScore) {
  if (!cleanedLine || !aliases.length || !lineMatchesTeam(cleanedLine, aliases)) return null;
  // Strip matched team tokens? Check trailing or leading standalone score digit on that line
  const trailing = /^(.*?\p{L})\s+(\d{1,2})$/u.exec(cleanedLine);
  if (trailing && !isLeadingZeroArtifact(trailing[2])) {
    const val = Number(trailing[2]);
    if (isReasonableGoalCount(val, maxScore) && lineMatchesTeam(trailing[1], aliases)) {
      return val;
    }
  }
  const leading = /^(\d{1,2})\s+(\p{L}.*)$/u.exec(cleanedLine);
  if (leading && !isLeadingZeroArtifact(leading[1])) {
    const val = Number(leading[1]);
    if (isReasonableGoalCount(val, maxScore) && lineMatchesTeam(leading[2], aliases)) {
      return val;
    }
  }
  return null;
}

function extractScoreCandidates(rawText, { homeTeamName = '', awayTeamName = '', maxScore = DEFAULT_MAX_SOCCER_GOALS } = {}) {
  const rawLines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const lines = rawLines.map((rawLine, index) => ({
    index,
    raw: rawLine,
    noise: isNoiseLine(rawLine),
    cleaned: isNoiseLine(rawLine) ? '' : sanitizeLineForScoreExtraction(rawLine),
  }));

  const candidates = [];

  // 1. Explicit "X - Y" or "X : Y" patterns (most common on FIFA Full Time / Match Facts)
  for (const entry of lines) {
    if (entry.noise || !entry.cleaned) continue;
    const line = entry.cleaned;
    const re = /(?:^|[^\d])(\d{1,2})\s*[:\-–—]\s*(\d{1,2})(?:[^\d]|$)/g;
    let match;
    while ((match = re.exec(line)) !== null) {
      if (isLeadingZeroArtifact(match[1]) || isLeadingZeroArtifact(match[2])) continue;
      const left = Number(match[1]);
      const right = Number(match[2]);
      if (!isReasonableGoalCount(left, maxScore) || !isReasonableGoalCount(right, maxScore)) continue;
      candidates.push({
        left,
        right,
        lineIndex: entry.index,
        line: entry.raw,
        kind: 'delimited',
      });
    }
  }

  // 2. Fallback: "<TeamA> <digit> <digit> <TeamB>" on a single scoreboard line
  if (candidates.length === 0) {
    for (const entry of lines) {
      if (entry.noise || !entry.cleaned) continue;
      const line = entry.cleaned;
      const m = /\b([A-Za-zÄÖÜäöüß]{2,})\s+(\d{1,2})\s+(\d{1,2})\s+([A-Za-zÄÖÜäöüß]{2,})\b/.exec(line);
      if (m && !isLeadingZeroArtifact(m[2]) && !isLeadingZeroArtifact(m[3])) {
        const left = Number(m[2]);
        const right = Number(m[3]);
        if (isReasonableGoalCount(left, maxScore) && isReasonableGoalCount(right, maxScore)) {
          candidates.push({
            left,
            right,
            lineIndex: entry.index,
            line: entry.raw,
            kind: 'spaced',
          });
        }
      }
    }
  }

  // 3. Fallback: Split-line FIFA 16 scoreboard layouts
  if (candidates.length === 0 && (homeTeamName || awayTeamName)) {
    const homeAliases = buildTeamSearchAliases(homeTeamName);
    const awayAliases = buildTeamSearchAliases(awayTeamName);

    // 3a. Team + digit on adjacent lines (e.g. "Real Madrid 3" / "Manchester City 1" or "RMA 2" / "MCI 1")
    const homeScoreLines = [];
    const awayScoreLines = [];
    for (const entry of lines) {
      if (entry.noise || !entry.cleaned) continue;
      const hs = extractSingleTeamLineScore(entry.cleaned, homeAliases, maxScore);
      if (hs !== null) homeScoreLines.push({ entry, score: hs });
      const as = extractSingleTeamLineScore(entry.cleaned, awayAliases, maxScore);
      if (as !== null) awayScoreLines.push({ entry, score: as });
    }

    for (const hItem of homeScoreLines) {
      for (const aItem of awayScoreLines) {
        if (hItem.entry.index === aItem.entry.index) continue;
        if (Math.abs(hItem.entry.index - aItem.entry.index) <= 4) {
          const homeFirst = hItem.entry.index < aItem.entry.index;
          candidates.push({
            left: homeFirst ? hItem.score : aItem.score,
            right: homeFirst ? aItem.score : hItem.score,
            explicitHomeScore: hItem.score,
            explicitAwayScore: aItem.score,
            lineIndex: Math.min(hItem.entry.index, aItem.entry.index),
            line: homeFirst ? `${hItem.entry.raw} | ${aItem.entry.raw}` : `${aItem.entry.raw} | ${hItem.entry.raw}`,
            kind: 'split-team-lines',
          });
          break;
        }
      }
      if (candidates.length > 0) break;
    }

    // 3b. Standalone digit lines adjacent to or between team name lines (e.g. "Real Madrid\n3\n1\nManchester City")
    if (candidates.length === 0) {
      const homeLine = lines.find((e) => !e.noise && lineMatchesTeam(e.cleaned, homeAliases));
      const awayLine = lines.find((e) => !e.noise && e.index !== homeLine?.index && lineMatchesTeam(e.cleaned, awayAliases));
      if (homeLine && awayLine) {
        const minIdx = Math.max(0, Math.min(homeLine.index, awayLine.index) - 1);
        const maxIdx = Math.min(lines.length - 1, Math.max(homeLine.index, awayLine.index) + 2);
        const digitEntries = [];
        for (let i = minIdx; i <= maxIdx; i += 1) {
          const e = lines[i];
          if (e.noise || !e.cleaned) continue;
          const dm = /^(\d{1,2})$/.exec(e.cleaned);
          if (dm && !isLeadingZeroArtifact(dm[1])) {
            const val = Number(dm[1]);
            if (isReasonableGoalCount(val, maxScore)) {
              digitEntries.push({ index: e.index, val, raw: e.raw });
            }
          }
        }
        if (digitEntries.length >= 2) {
          const first = digitEntries[0];
          const second = digitEntries[1];
          candidates.push({
            left: first.val,
            right: second.val,
            lineIndex: first.index,
            line: `${homeLine.raw} ${first.val} - ${second.val} ${awayLine.raw}`,
            kind: 'split-digit-lines',
          });
        }
      }
    }
  }

  return candidates;
}

export function parseScoreFromOcrText(
  rawText,
  { homeTeamName = '', awayTeamName = '', requireEndscreen = true, maxScore = DEFAULT_MAX_SOCCER_GOALS } = {},
) {
  const text = String(rawText || '').trim();
  if (!text) {
    return {
      detected: false,
      reason: 'Kein Text auf dem Bildschirm erkannt.',
    };
  }

  if (text === NO_FIFA_WINDOW_MARKER || text.includes(NO_FIFA_WINDOW_MARKER)) {
    return {
      detected: false,
      waitingForFifa: true,
      fifaWindowDetected: false,
      fullscreenBlocked: false,
      reason: 'Warte auf FIFA 16-Fenster (Spiel läuft noch nicht oder ist minimiert).',
    };
  }

  if (text === BLACK_FRAME_FULLSCREEN_MARKER || text.includes(BLACK_FRAME_FULLSCREEN_MARKER)) {
    return {
      detected: false,
      waitingForFifa: false,
      fifaWindowDetected: true,
      fullscreenBlocked: true,
      reason: 'Schwarzes Bild erkannt (DirectX Exklusiv-Vollbild blockiert OCR) — bitte Borderless Vollbild aktivieren.',
    };
  }

  const nonNoiseText = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !NOISE_LINE_PATTERNS.some((re) => re.test(l)))
    .join('\n');

  if (!nonNoiseText) {
    return {
      detected: false,
      matchedEndscreen: false,
      reason: 'Nur Fenster-/Pfad-Text erkannt — warte auf FIFA 16-Spielende.',
    };
  }

  const matchedEndscreen = ENDSCREEN_PATTERNS.some((re) => re.test(nonNoiseText));
  if (requireEndscreen && !matchedEndscreen) {
    return {
      detected: false,
      matchedEndscreen: false,
      reason: 'Kein Spielende-Bildschirm (Vollzeit / Spielfakten / Full Time) erkannt.',
    };
  }

  const normalized = normalizeOcrText(nonNoiseText);
  const homeMatch = findTeamPosition(normalized, homeTeamName);
  const awayMatch = findTeamPosition(normalized, awayTeamName);
  const candidates = extractScoreCandidates(nonNoiseText, { homeTeamName, awayTeamName, maxScore });

  if (!candidates.length) {
    return {
      detected: false,
      matchedEndscreen,
      matchedHome: homeMatch.matched,
      matchedAway: awayMatch.matched,
      reason: 'Kein eindeutiges Spielergebnis im erkannten Text gefunden.',
    };
  }

  // Prefer candidate on a line containing at least one team name, else first top-of-screen candidate
  let chosen = candidates[0];
  if (homeTeamName || awayTeamName) {
    const homeAliases = buildTeamSearchAliases(homeTeamName);
    const awayAliases = buildTeamSearchAliases(awayTeamName);
    const bothTeamsLine = candidates.find((c) => lineMatchesTeam(c.line, homeAliases) && lineMatchesTeam(c.line, awayAliases));
    const oneTeamLine = candidates.find((c) => lineMatchesTeam(c.line, homeAliases) || lineMatchesTeam(c.line, awayAliases));
    if (bothTeamsLine) chosen = bothTeamsLine;
    else if (oneTeamLine) chosen = oneTeamLine;
  }

  // Detect if away team appears before home team on screen (swap scores accordingly)
  let swapped = false;
  let homeScore;
  let awayScore;
  if (Number.isInteger(chosen.explicitHomeScore) && Number.isInteger(chosen.explicitAwayScore)) {
    homeScore = chosen.explicitHomeScore;
    awayScore = chosen.explicitAwayScore;
    swapped = chosen.left === awayScore && chosen.right === homeScore && homeScore !== awayScore;
  } else {
    const lineNorm = normalizeOcrText(chosen.line);
    const lineHome = findTeamPosition(lineNorm, homeTeamName);
    const lineAway = findTeamPosition(lineNorm, awayTeamName);
    if (lineHome.matched && lineAway.matched) {
      swapped = lineAway.index < lineHome.index;
    } else if (homeMatch.matched && awayMatch.matched && awayMatch.index < homeMatch.index) {
      swapped = true;
    }
    homeScore = swapped ? chosen.right : chosen.left;
    awayScore = swapped ? chosen.left : chosen.right;
  }

  let confidence = 'low';
  if (matchedEndscreen && homeMatch.matched && awayMatch.matched) {
    confidence = 'high';
  } else if (matchedEndscreen && (homeMatch.matched || awayMatch.matched)) {
    confidence = 'medium';
  } else if (homeMatch.matched && awayMatch.matched) {
    confidence = 'medium';
  }

  // Require at least one team match if team names were provided to avoid false positives on random screens
  if ((homeTeamName || awayTeamName) && !homeMatch.matched && !awayMatch.matched) {
    return {
      detected: false,
      matchedEndscreen,
      matchedHome: false,
      matchedAway: false,
      reason: 'Die Teams der aktiven Lobby wurden auf dem Bildschirm nicht erkannt.',
    };
  }

  return {
    detected: true,
    homeScore,
    awayScore,
    confidence,
    matchedEndscreen,
    matchedHome: homeMatch.matched,
    matchedAway: awayMatch.matched,
    swapped,
    rawSnippet: chosen.line.slice(0, 120),
  };
}

export function createScoreConfirmationTracker({ requiredMatches = 2 } = {}) {
  let lastKey = '';
  let streak = 0;
  let lastLobbyId = '';

  return {
    reset() {
      lastKey = '';
      streak = 0;
      lastLobbyId = '';
    },
    record(lobbyId, detection) {
      if (!detection || !detection.detected) {
        lastKey = '';
        streak = 0;
        return { confirmed: false, streak: 0 };
      }
      const key = `${lobbyId}:${detection.homeScore}:${detection.awayScore}`;
      if (lobbyId !== lastLobbyId || key !== lastKey) {
        lastLobbyId = lobbyId;
        lastKey = key;
        streak = 1;
      } else {
        streak += 1;
      }
      return {
        confirmed: streak >= requiredMatches,
        streak,
        requiredMatches,
      };
    },
  };
}

export async function defaultCaptureScreenOcr({
  imagePath = '',
  requireFifaWindow = true,
  platform = process.platform,
  execFileImpl = execFileAsync,
  scriptPath = DEFAULT_OCR_SCRIPT,
  timeoutMs = 8000,
} = {}) {
  if (platform !== 'win32') {
    return { ok: false, text: '', error: 'Automatische Bildschirm-OCR wird nur unter Windows unterstützt.' };
  }
  const args = [
    '-NoProfile',
    '-NonInteractive',
    '-ExecutionPolicy',
    'Bypass',
    '-File',
    scriptPath,
  ];
  if (imagePath) {
    args.push('-ImagePath', path.resolve(imagePath));
  } else if (requireFifaWindow === false) {
    args.push('-RequireFifaWindow:$false');
  } else {
    args.push('-RequireFifaWindow');
  }
  try {
    const { stdout = '' } = await execFileImpl('powershell.exe', args, {
      windowsHide: true,
      timeout: timeoutMs,
      maxBuffer: 1024 * 1024,
    });
    const text = String(stdout || '').trim();
    if (text === NO_FIFA_WINDOW_MARKER || text.includes(NO_FIFA_WINDOW_MARKER)) {
      return {
        ok: true,
        text: NO_FIFA_WINDOW_MARKER,
        waitingForFifa: true,
        fifaWindowDetected: false,
        fullscreenBlocked: false,
        reason: 'Warte auf FIFA 16-Fenster (Spiel läuft noch nicht oder ist minimiert).',
      };
    }
    if (text === BLACK_FRAME_FULLSCREEN_MARKER || text.includes(BLACK_FRAME_FULLSCREEN_MARKER)) {
      return {
        ok: true,
        text: BLACK_FRAME_FULLSCREEN_MARKER,
        waitingForFifa: false,
        fifaWindowDetected: true,
        fullscreenBlocked: true,
        reason: 'Schwarzes Bild erkannt (DirectX Exklusiv-Vollbild blockiert OCR) — bitte Borderless Vollbild aktivieren.',
      };
    }
    return {
      ok: true,
      text,
      waitingForFifa: false,
      fifaWindowDetected: imagePath ? undefined : true,
      fullscreenBlocked: false,
    };
  } catch (error) {
    return {
      ok: false,
      text: '',
      error: error?.message || 'Bildschirm-OCR fehlgeschlagen.',
    };
  }
}
