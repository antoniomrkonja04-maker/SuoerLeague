// FIFA 16 (Ignite Engine) RDBM 16 / Creation Master 16 Squad & Database Export
import { calculateTeamPesStrength, derivePesProfile } from './pes-core.mjs';
import { getTeamRoster, getTeamSquad, resolveTeamShirtNumbers, SQUAD_SLOTS } from './squad-core.mjs';

/**
 * Authentic FIFA 16 teamid mapping for the 30 Super League clubs (Ignite fifa_ng_db.db).
 * Clubs outside this map receive deterministic custom IDs starting at 190001.
 */
export const FIFA16_TEAM_IDS = Object.freeze({
  // Tier 1 (30 Super League clubs + German/English aliases)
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
 * FIFA 16 preferredposition1 numeric IDs (fifa_ng_db.db standard).
 */
export const FIFA16_POSITION_IDS = Object.freeze({
  GK: 0,
  TW: 0,
  SW: 1,
  RWB: 2,
  RB: 3,
  RV: 3,
  RCB: 4,
  CB: 5,
  IV: 5,
  LCB: 6,
  LB: 7,
  LV: 7,
  LWB: 8,
  RDM: 9,
  CDM: 10,
  DM: 10,
  ZDM: 10,
  LDM: 11,
  RM: 12,
  RCM: 13,
  CM: 14,
  ZM: 14,
  LCM: 15,
  LM: 16,
  RAM: 17,
  CAM: 18,
  OM: 18,
  ZOM: 18,
  LAM: 19,
  RF: 20,
  CF: 21,
  LF: 22,
  RW: 23,
  RA: 23,
  RS: 24,
  ST: 25,
  MS: 25,
  LS: 26,
  LW: 27,
  LA: 27,
  SUB: 28,
  RES: 29,
});

const SLOT_TO_FIFA16_POS = Object.freeze({
  GK: 0,
  RB: 3,
  RCB: 4,
  LCB: 6,
  LB: 7,
  DM: 10,
  RCM: 13,
  LCM: 15,
  RW: 23,
  ST: 25,
  LW: 27,
});

function normalizeKey(value = '') {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function hashId(seed = '') {
  const s = String(seed || '');
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function sanitizeTsvCell(value = '') {
  return String(value ?? '').replace(/[\t\r\n]+/g, ' ').trim();
}

function toTsv(headers, rows) {
  const lines = [headers.join('\t')];
  for (const row of rows) {
    lines.push(headers.map((col) => sanitizeTsvCell(row[col])).join('\t'));
  }
  return `${lines.join('\n')}\n`;
}

export function resolveFifa16TeamId(team, fallbackIndex = 0) {
  if (!team) return 190001 + fallbackIndex;
  if (Number.isInteger(team.fifa16TeamId) && team.fifa16TeamId > 0) {
    return team.fifa16TeamId;
  }
  const key = normalizeKey(team.name || team.teamName || '');
  if (FIFA16_TEAM_IDS[key]) return FIFA16_TEAM_IDS[key];
  return 190001 + (hashId(team.id || key || String(fallbackIndex)) % 9000);
}

export function resolveFifa16PositionId(position = 'CM') {
  const tokens = String(position || 'CM')
    .toUpperCase()
    .split(/[\s,/|-]+/)
    .filter(Boolean);
  for (const token of tokens) {
    if (Object.hasOwn(FIFA16_POSITION_IDS, token)) {
      return FIFA16_POSITION_IDS[token];
    }
  }
  return FIFA16_POSITION_IDS.CM;
}

export function resolveFifa16PlayerId(player, profile = null) {
  const rawId = Number(player?.fifaId || profile?.fifaId);
  if (Number.isInteger(rawId) && rawId >= 1000 && rawId <= 9999999) {
    return rawId;
  }
  return 250000 + (hashId(player?.id || player?.playerId || player?.name || 'p') % 450000);
}

/**
 * Builds a complete FIFA 16 RDBM 16 / Creation Master 16 (CM16) tab-delimited database package
 * for either the full 30-team Super League or a specific 2-team Match Lobby.
 */
export function buildFifa16ModPackage(league, players = [], { lobby = null } = {}) {
  if (!league || !Array.isArray(league.teams)) return null;

  const targetTeams = lobby
    ? league.teams.filter((t) => t.id === lobby.homeTeamId || t.id === lobby.awayTeamId)
    : league.teams;

  const teamsRows = [];
  const playersRows = [];
  const linksRows = [];
  const seenPlayerIds = new Set();
  const fifaIdByCareerId = new Map();
  const poolById = new Map((players || []).map((p) => [p.id, p]));
  let artificialKey = 1;

  const allocateUniqueFifaPlayerId = (careerId, fullPlayer, profile) => {
    const key = String(careerId || '');
    if (key && fifaIdByCareerId.has(key)) {
      return fifaIdByCareerId.get(key);
    }
    let candidate = resolveFifa16PlayerId(fullPlayer, profile);
    let probe = 0;
    while (seenPlayerIds.has(candidate)) {
      probe += 1;
      candidate = 350000 + ((hashId(`${key}:${fullPlayer?.name || ''}:col-${probe}`) + probe * 7919) % 600000);
    }
    if (key) fifaIdByCareerId.set(key, candidate);
    return candidate;
  };

  for (let tIdx = 0; tIdx < targetTeams.length; tIdx += 1) {
    const team = targetTeams[tIdx];
    const fifaTeamId = resolveFifa16TeamId(team, tIdx);
    const strength = calculateTeamPesStrength(team.id, league, players);
    const roster = getTeamRoster(league, team.id, players);
    const squad = getTeamSquad(league, team.id);
    const shirtNumbers = resolveTeamShirtNumbers(league, team.id, roster);

    const budgetEur = Math.max(0, Math.round((Number(team.budget ?? 100) || 100) * 1_000_000));
    teamsRows.push({
      teamid: fifaTeamId,
      teamname: team.name,
      overallrating: strength?.overall || 78,
      attackrating: strength?.attack || strength?.overall || 78,
      midfieldrating: strength?.midfield || strength?.overall || 78,
      defencerating: strength?.defense || strength?.overall || 78,
      transferbudget: budgetEur,
      formation: squad?.formation || '4-3-3',
      managername: team.managerName || team.name,
    });

    const starterSlotByPlayerId = new Map();
    for (const slot of SQUAD_SLOTS) {
      const pid = squad?.starters?.[slot.id];
      if (pid) starterSlotByPlayerId.set(pid, slot.id);
    }

    let subCount = 0;
    const sortedRoster = [...roster].sort((a, b) => {
      const aStarter = starterSlotByPlayerId.has(a.id) ? 1 : 0;
      const bStarter = starterSlotByPlayerId.has(b.id) ? 1 : 0;
      if (aStarter !== bStarter) return bStarter - aStarter;
      return (Number(b.rating) || 0) - (Number(a.rating) || 0);
    });

    for (const entry of sortedRoster) {
      const fullPlayer = { ...(poolById.get(entry.id) || {}), ...entry };
      const profile = derivePesProfile(fullPlayer, league);
      const fifaPlayerId = allocateUniqueFifaPlayerId(entry.id, fullPlayer, profile);
      const attrs = profile?.attributes || {};

      if (!seenPlayerIds.has(fifaPlayerId)) {
        seenPlayerIds.add(fifaPlayerId);
        const ovr = Math.max(40, Math.min(99, Math.round(Number(fullPlayer.rating || profile?.overall || 75))));
        const pot = Math.max(ovr, Math.min(99, Math.round(Number(fullPlayer.potential || ovr + 2))));
        playersRows.push({
          playerid: fifaPlayerId,
          playername: fullPlayer.name || 'Spieler',
          overallrating: ovr,
          potential: pot,
          preferredposition1: resolveFifa16PositionId(fullPlayer.position),
          age: Math.max(16, Math.min(45, Math.round(Number(fullPlayer.age || 24)))),
          finishing: attrs.finishing ?? ovr,
          shotpower: attrs.kickingPower ?? ovr,
          dribbling: attrs.dribbling ?? ovr,
          ballcontrol: attrs.ballControl ?? ovr,
          shortpassing: attrs.lowPass ?? ovr,
          longpassing: attrs.loftedPass ?? ovr,
          sprintspeed: attrs.speed ?? ovr,
          acceleration: attrs.acceleration ?? ovr,
          stamina: attrs.stamina ?? ovr,
          strength: attrs.physicalContact ?? ovr,
          standingtackle: attrs.ballWinning ?? ovr,
          interceptions: attrs.defensiveAwareness ?? ovr,
          gkdiving: attrs.gkAwareness ?? 15,
          gkreflexes: attrs.gkReflexes ?? 15,
        });
      }

      const starterSlot = starterSlotByPlayerId.get(entry.id);
      let linkPos;
      if (starterSlot) {
        linkPos = SLOT_TO_FIFA16_POS[starterSlot] ?? resolveFifa16PositionId(fullPlayer.position);
      } else if (subCount < 7) {
        linkPos = FIFA16_POSITION_IDS.SUB;
        subCount += 1;
      } else {
        linkPos = FIFA16_POSITION_IDS.RES;
      }

      const jersey = Number(shirtNumbers?.[entry.id] || fullPlayer.shirtNumber || 99);
      linksRows.push({
        teamid: fifaTeamId,
        playerid: fifaPlayerId,
        position: linkPos,
        jerseynumber: Math.max(1, Math.min(99, jersey)),
        artificialkey: artificialKey,
      });
      artificialKey += 1;
    }
  }

  const teamsHeaders = [
    'teamid', 'teamname', 'overallrating', 'attackrating', 'midfieldrating',
    'defencerating', 'transferbudget', 'formation', 'managername',
  ];
  const playersHeaders = [
    'playerid', 'playername', 'overallrating', 'potential', 'preferredposition1', 'age',
    'finishing', 'shotpower', 'dribbling', 'ballcontrol', 'shortpassing', 'longpassing',
    'sprintspeed', 'acceleration', 'stamina', 'strength', 'standingtackle', 'interceptions',
    'gkdiving', 'gkreflexes',
  ];
  const linksHeaders = ['teamid', 'playerid', 'position', 'jerseynumber', 'artificialkey'];

  const teamsTsv = toTsv(teamsHeaders, teamsRows);
  const playersTsv = toTsv(playersHeaders, playersRows);
  const teamPlayerLinksTsv = toTsv(linksHeaders, linksRows);

  const scopeLabel = lobby
    ? `Match-Lobby ${lobby.code} (${targetTeams.map((t) => t.name).join(' vs. ')})`
    : `Komplette Super League (${targetTeams.length} Vereine, Saison ${league.season || '2026/27'})`;

  const readmeTxt = [
    'SUPER LEAGUE ONLINE-KARRIERE — FIFA 16 MODDING / RDBM 16 EXPORT',
    '===============================================================',
    `Umfang: ${scopeLabel}`,
    `Ingame-Datum: ${league.currentDate || '2026-08-01'}`,
    `Vereine: ${teamsRows.length} | Spieler: ${playersRows.length} | Kader-Verknuepfungen: ${linksRows.length}`,
    '',
    'SCHNELLANLEITUNG (RDBM 16 / Creation Master 16):',
    '1. Erstelle vor dem Import ein Backup von FIFA 16\\data\\db\\fifa_ng_db.db (bzw. deiner Squads-Datei in Dokumente\\FIFA 16\\settings\\).',
    '2. Oeffne deine FIFA 16 Datenbank (fifa_ng_db.db oder Squads-File) mit RDBM 16 (Revolution DB Master).',
    '3. Importiere die Tab-getrennten Tabellen:',
    '   - teams.txt           -> Vereinswerte, Formation & Budgets',
    '   - players.txt         -> Spieler-OVR, Potenzial, Position & Einzelattribute (1-99)',
    '   - teamplayerlinks.txt -> Aktuelle Startelf (Position 0-27), Bank (28) & Reserve (29) inkl. Rueckennummern',
    '4. Speichere die DB in RDBM 16, regeneriere ggf. mit Creation Master 16 / File Master 15.',
    '5. Starte FIFA 16 ueber den Super League Desktop-Launcher (Auto-OCR erkennt den Endstand automatisch).',
    '',
  ].join('\n');

  const meta = {
    schema: 'super-league-fifa16-rdbm-v1',
    game: 'FIFA 16',
    engine: 'Ignite',
    season: league.season || '2026/27',
    currentDate: league.currentDate || '2026-08-01',
    lobbyCode: lobby?.code || null,
    teamsCount: teamsRows.length,
    playersCount: playersRows.length,
    linksCount: linksRows.length,
    generatedAt: new Date().toISOString(),
  };

  return {
    meta,
    teamsTsv,
    playersTsv,
    teamPlayerLinksTsv,
    readmeTxt,
    files: {
      'teams.txt': teamsTsv,
      'players.txt': playersTsv,
      'teamplayerlinks.txt': teamPlayerLinksTsv,
      'README-FIFA16-MODDING.txt': readmeTxt,
    },
  };
}
