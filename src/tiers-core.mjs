import { createSeededRng, deriveOpenFootballSkills, hashOpenFootballSeed } from './open-football-sim.mjs';
import {
  calculatePlayerMarketValue,
  cancelCompetingNegotiationsForPlayerMutable,
  checkTransferSquadGuardrails,
  ensurePostTransferContractAndDynamics,
  getAvailableTransferBudget,
  isTransferWindowOpen,
  normalizeCanonicalPosition,
  pushUnifiedTransferInboxMessage,
  rankTeamsFromResults,
} from './transfer-core.mjs';
import { classifyPositionRole } from './pes-core.mjs';

export const TIER_IDS = ['tier-1', 'tier-2', 'tier-3'];
export const LOWER_TIER_IDS = ['tier-2', 'tier-3'];
export const LOWER_TIER_SQUAD_SIZE = 26;

export function getTierConfig(league) {
  const rawTeamCount = league?.teams?.length || league?.config?.teamCount || 30;
  const teamCount = Math.max(4, Math.min(30, Number(rawTeamCount) || 30));
  const rawTier = league?.config?.tierCount;
  const tierCount = rawTier !== undefined && rawTier !== null && rawTier !== '' && Number.isFinite(Number(rawTier))
    ? Math.max(1, Math.min(3, Math.round(Number(rawTier))))
    : 3;
  const hasExplicitConfig = Boolean(
    league?.config && (league.config.teamCount !== undefined || league.config.tierCount !== undefined),
  );
  const relegationCount = tierCount >= 2
    ? (hasExplicitConfig || teamCount >= 8 ? Math.min(3, Math.max(1, Math.floor(teamCount / 8))) : 3)
    : 0;
  return { teamCount, tierCount, relegationCount };
}

export function getActiveLowerTierIds(league) {
  const { tierCount } = getTierConfig(league);
  if (tierCount === 1) return [];
  if (tierCount === 2) return ['tier-2'];
  return ['tier-2', 'tier-3'];
}

export const TIER_CONFIGS = {
  'tier-1': {
    id: 'tier-1',
    level: 1,
    name: 'Super League',
    shortName: 'Tier 1',
    tabLabel: 'Tier 1 · Super League',
    subtitle: 'Europäische Top-Liga · 30 Teams · UEFA K.-o.-Phase',
    teamCount: 30,
    rounds: 58,
    hasKnockoutPhase: true,
    hasPromotionPlayoffs: false,
    directPromotionCount: 0,
    playoffSpots: 0,
    relegationCount: 3,
    ovrRange: [76, 97],
  },
  'tier-2': {
    id: 'tier-2',
    level: 2,
    name: 'Super League 2 · Championship',
    shortName: 'Tier 2',
    tabLabel: 'Tier 2 · 20 Teams',
    subtitle: 'Championship · 20 Teams · Aufstiegsspiele (keine K.-o.-Phase)',
    teamCount: 20,
    rounds: 38,
    hasKnockoutPhase: false,
    hasPromotionPlayoffs: true,
    directPromotionCount: 2,
    playoffSpots: 4,
    relegationCount: 3,
    ovrRange: [71, 81],
    baseBudget: 76,
  },
  'tier-3': {
    id: 'tier-3',
    level: 3,
    name: 'Super League 3 · League One',
    shortName: 'Tier 3',
    tabLabel: 'Tier 3 · 20 Teams',
    subtitle: 'League One · 20 Teams · Aufstiegsspiele (keine K.-o.-Phase)',
    teamCount: 20,
    rounds: 38,
    hasKnockoutPhase: false,
    hasPromotionPlayoffs: true,
    directPromotionCount: 2,
    playoffSpots: 4,
    relegationCount: 3,
    ovrRange: [63, 73],
    baseBudget: 38,
  },
};

// 20 distinct European clubs for Tier 2 (none overlap with src/teams.mjs)
export const TIER_2_CLUBS = [
  ['eng', 'Aston Villa', 'England', 'AVL', '#7c2d12', 79],
  ['eng', 'Newcastle United', 'England', 'NEW', '#e2e8f0', 79],
  ['eng', 'Brighton & Hove Albion', 'England', 'BHA', '#38bdf8', 77],
  ['eng', 'West Ham United', 'England', 'WHU', '#be123c', 76],
  ['esp', 'Real Betis', 'Spanien', 'BET', '#22c55e', 77],
  ['esp', 'Sevilla FC', 'Spanien', 'SEV', '#ef4444', 76],
  ['esp', 'FC Valencia', 'Spanien', 'VAL', '#f97316', 75],
  ['esp', 'Girona FC', 'Spanien', 'GIR', '#dc2626', 76],
  ['ita', 'Lazio Rom', 'Italien', 'LAZ', '#60a5fa', 78],
  ['ita', 'AC Florenz', 'Italien', 'FIO', '#a855f7', 77],
  ['ita', 'FC Bologna', 'Italien', 'BOL', '#ef4444', 76],
  ['ger', 'SC Freiburg', 'Deutschland', 'SCF', '#ef4444', 76],
  ['ger', 'VfL Wolfsburg', 'Deutschland', 'WOB', '#22c55e', 75],
  ['ger', 'TSG Hoffenheim', 'Deutschland', 'TSG', '#2563eb', 74],
  ['ger', 'Borussia Mönchengladbach', 'Deutschland', 'BMG', '#10b981', 75],
  ['fra', 'Stade Rennes', 'Frankreich', 'REN', '#dc2626', 75],
  ['fra', 'RC Lens', 'Frankreich', 'RCL', '#eab308', 76],
  ['por', 'Benfica Lissabon', 'Portugal', 'SLB', '#ef4444', 79],
  ['por', 'FC Porto', 'Portugal', 'FCP', '#3b82f6', 78],
  ['ned', 'Ajax Amsterdam', 'Niederlande', 'AJA', '#f43f5e', 77],
].map(([country, name, league, code, accentColor, baseStrength], index) => ({
  id: `t2-club-${index + 1}`,
  country,
  name,
  league,
  code,
  accentColor,
  baseStrength,
  tierId: 'tier-2',
  managerType: 'cpu',
  managerName: `CPU ${code}`,
  budget: 66 + (index % 5) * 6,
  custom: false,
}));

// 20 distinct European clubs for Tier 3 (none overlap with Tier 1 or Tier 2)
export const TIER_3_CLUBS = [
  ['eng', 'Crystal Palace', 'England', 'CRY', '#3b82f6', 70],
  ['eng', 'Fulham FC', 'England', 'FUL', '#e2e8f0', 70],
  ['eng', 'Brentford FC', 'England', 'BRE', '#ef4444', 69],
  ['eng', 'Nottingham Forest', 'England', 'NFO', '#dc2626', 69],
  ['esp', 'Celta Vigo', 'Spanien', 'CEL', '#38bdf8', 68],
  ['esp', 'CA Osasuna', 'Spanien', 'OSA', '#b91c1c', 67],
  ['esp', 'RCD Mallorca', 'Spanien', 'MLL', '#ef4444', 67],
  ['ita', 'FC Turin', 'Italien', 'TOR', '#991b1b', 68],
  ['ita', 'Udinese Calcio', 'Italien', 'UDI', '#cbd5e1', 67],
  ['ita', 'CFC Genua', 'Italien', 'GEN', '#e11d48', 66],
  ['ger', '1. FSV Mainz 05', 'Deutschland', 'M05', '#ef4444', 68],
  ['ger', 'SV Werder Bremen', 'Deutschland', 'SVW', '#16a34a', 68],
  ['ger', '1. FC Union Berlin', 'Deutschland', 'FCU', '#dc2626', 67],
  ['ger', 'FC Augsburg', 'Deutschland', 'FCA', '#22c55e', 66],
  ['fra', 'RC Straßburg', 'Frankreich', 'RCS', '#2563eb', 67],
  ['fra', 'FC Toulouse', 'Frankreich', 'TFC', '#9333ea', 66],
  ['por', 'Sporting Lissabon', 'Portugal', 'SCP', '#16a34a', 71],
  ['ned', 'PSV Eindhoven', 'Niederlande', 'PSV', '#ef4444', 71],
  ['ned', 'Feyenoord Rotterdam', 'Niederlande', 'FEY', '#f43f5e', 70],
  ['sco', 'Celtic Glasgow', 'Schottland', 'CLT', '#22c55e', 69],
].map(([country, name, league, code, accentColor, baseStrength], index) => ({
  id: `t3-club-${index + 1}`,
  country,
  name,
  league,
  code,
  accentColor,
  baseStrength,
  tierId: 'tier-3',
  managerType: 'cpu',
  managerName: `CPU ${code}`,
  budget: 30 + (index % 5) * 4,
  custom: false,
}));

const SQUAD_POSITION_TEMPLATE = [
  'GK', 'GK', 'GK',
  'LB', 'LB', 'CB', 'CB', 'CB', 'CB', 'RB', 'RB',
  'DM', 'DM', 'CM', 'CM', 'CM', 'CAM', 'CAM',
  'LW', 'LW', 'RW', 'RW', 'ST', 'ST', 'CB', 'CM',
];

const PLAYING_STYLES_BY_POS = {
  GK: ['Mitspielender Torwart', 'Linien-Torwart'],
  CB: ['Ballspielender IV', 'Zweikampfstarker IV'],
  LB: ['Offensiver Außenverteidiger', 'Schienenspieler'],
  RB: ['Dynamischer Außenverteidiger', 'Inverser Außenverteidiger'],
  DM: ['Sechser-Anker', 'Tiefer Spielmacher'],
  CM: ['Box-to-Box Motor', 'Ballverteiler'],
  CAM: ['Kreativer Spielmacher', 'Schattenstürmer'],
  LW: ['Inverser Flügelstürmer', 'Tempo-Dribbler'],
  RW: ['Flügel-Playmaker', 'Linien-Flitzer'],
  ST: ['Strafraum-Knipser', 'Kompletter Mittelstürmer'],
};

const NAME_POOLS = {
  eng: {
    nation: 'England',
    flag: 'EN',
    first: ['Callum', 'Declan', 'Mason', 'Kieran', 'Morgan', 'Ollie', 'Harvey', 'Jacob', 'Lewis', 'Reece', 'Tyrick', 'Adam', 'Ben', 'Sam', 'Jack', 'Luke'],
    last: ['Watkins', 'Ramsey', 'Mitchell', 'Gordon', 'Bowen', 'Burn', 'Ward', 'Cresswell', 'Guehi', 'Eze', 'Wharton', 'Livramento', 'Hall', 'Barnes', 'Miley', 'Palmer'],
  },
  esp: {
    nation: 'Spanien',
    flag: 'ES',
    first: ['Isco', 'Borja', 'Sergio', 'Ayoze', 'Miguel', 'Pau', 'Javi', 'Carlos', 'Hugo', 'Alvaro', 'Pablo', 'Raul', 'Marc', 'Iker', 'Diego', 'Alex'],
    last: ['Ruibal', 'Fornals', 'Cardoso', 'Roca', 'Guerra', 'Duro', 'Gaya', 'Navas', 'Salas', 'Gutierrez', 'Herrera', 'Mingueza', 'Beltran', 'Torro', 'Muriqi', 'Morlanes'],
  },
  ita: {
    nation: 'Italien',
    flag: 'IT',
    first: ['Mattia', 'Nicolo', 'Riccardo', 'Lorenzo', 'Andrea', 'Marco', 'Matteo', 'Davide', 'Luca', 'Federico', 'Simone', 'Giacomo', 'Alessandro', 'Pietro', 'Samuele', 'Filippo'],
    last: ['Zaccagni', 'Rovella', 'Orsolini', 'Calafiori', 'Biraghi', 'Mandragora', 'Fabbian', 'Bellanova', 'Ricci', 'Buongiorno', 'Lucca', 'Pinamonti', 'Frendrup', 'Bani', 'Cataldi', 'Casale'],
  },
  ger: {
    nation: 'Deutschland',
    flag: 'DE',
    first: ['Maximilian', 'Jonas', 'Lukas', 'Niklas', 'Florian', 'Robin', 'Philipp', 'Tim', 'Kevin', 'Jan', 'Anton', 'Marco', 'Marvin', 'Julian', 'Tom', 'Felix'],
    last: ['Eggestein', 'Lienhart', 'Grifo', 'Arnold', 'Baku', 'Stach', 'Kramaric', 'Weigl', 'Kleindienst', 'Burkardt', 'Amiri', 'Stage', 'Ducksch', 'Trimmel', 'Doekhi', 'Maier'],
  },
  fra: {
    nation: 'Frankreich',
    flag: 'FR',
    first: ['Baptiste', 'Adrien', 'Florian', 'Jonathan', 'Quentin', 'Enzo', 'Benjamin', 'Romain', 'Julien', 'Mathieu', 'Kevin', 'Thibaut', 'Lucas', 'Malo', 'Maxime', 'Hugo'],
    last: ['Santamaria', 'Truffert', 'Kalimuendo', 'Sotoca', 'Thomasson', 'Danso', 'Medina', 'Gradit', 'Diarra', 'Emegha', 'Restes', 'Sierro', 'Nicolaisen', 'Bourigeaud', 'Gouiri', 'Frankowski'],
  },
  por: {
    nation: 'Portugal',
    flag: 'PT',
    first: ['Tiago', 'Diogo', 'Goncalo', 'Joao', 'Pedro', 'Rafael', 'Nuno', 'Ruben', 'Andre', 'Tomas', 'Vasco', 'Francisco', 'Duarte', 'Henrique', 'Miguel', 'Afonso'],
    last: ['Silva', 'Araujo', 'Florentino', 'Barreiro', 'Costa', 'Varela', 'Galeno', 'Moura', 'Inacio', 'Trincao', 'Pote', 'Quenda', 'Braganca', 'Martins', 'Ferreira', 'Tavares'],
  },
  ned: {
    nation: 'Niederlande',
    flag: 'NL',
    first: ['Kenneth', 'Brian', 'Jorrel', 'Steven', 'Joey', 'Jerdy', 'Luuk', 'Quinten', 'Lutsharel', 'Mats', 'Sven', 'Daan', 'Sem', 'Tijjani', 'Wout', 'Mees'],
    last: ['Taylor', 'Brobbey', 'Berghuis', 'Hato', 'Veerman', 'Schouten', 'Bakayoko', 'Timber', 'Wieffer', 'Hancko', 'Hartman', 'Geertruida', 'Stengs', 'Rensch', 'Pasveer', 'Boscagli'],
  },
  sco: {
    nation: 'Schottland',
    flag: 'SC',
    first: ['Callum', 'Greg', 'Liam', 'Alistair', 'Kieran', 'Ryan', 'Stuart', 'Scott', 'Lewis', 'Craig', 'Ross', 'Fraser', 'Jamie', 'David', 'Ewan', 'Ben'],
    last: ['McGregor', 'Taylor', 'Scales', 'Johnston', 'Forrest', 'Ralston', 'Turnbull', 'Christie', 'Ferguson', 'Hendry', 'Armstrong', 'Tierney', 'McGinn', 'Dykes', 'Adams', 'Souttar'],
  },
};

const INTERNATIONAL_POOL_KEYS = ['eng', 'esp', 'ita', 'ger', 'fra', 'por', 'ned'];

function addDays(isoDate, days) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function parseStartYear(seasonLabel = '2026/27') {
  const match = String(seasonLabel || '2026/27').match(/(\d{4})/);
  return match ? Number(match[1]) : 2026;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function defaultStartDateForLeague(league) {
  if (Array.isArray(league?.schedule) && league.schedule.length > 0 && league.schedule[0]?.date) {
    return String(league.schedule[0].date).slice(0, 10);
  }
  const startYear = parseStartYear(league?.season || '2026/27');
  return `${startYear}-08-01`;
}

/**
 * Generates a deterministic 26-player squad for a lower-tier European club.
 * Tier 2: OVR 71-81, Tier 3: OVR 63-73, ages 17-34 with exciting U21 prospects.
 */
export function generateTierClubRoster(team, tierId = 'tier-2', season = '2026/27') {
  const cfg = TIER_CONFIGS[tierId] || TIER_CONFIGS['tier-2'];
  const [minOvr, maxOvr] = cfg.ovrRange || [71, 81];
  const tierLevel = tierId === 'tier-3' ? 3 : 2;
  const tierLabel = tierLevel === 2 ? 'Tier 2 · Championship' : 'Tier 3 · League One';
  const rng = createSeededRng(`tier-roster|${tierId}|${team.id}|${season}`);
  const homePoolKey = NAME_POOLS[team.country] ? team.country : 'ger';
  const clubStrengthBase = Number.isFinite(Number(team.baseStrength))
    ? clamp(Number(team.baseStrength), minOvr + 1, maxOvr - 1)
    : Math.round((minOvr + maxOvr) / 2);

  const usedNames = new Set();
  const roster = [];

  // Primary starter indices within the 26-position template:
  // 1 GK (0), 4 DEF (LB 3, CB 5, CB 6, RB 9), 3 MID (DM 11, CM 13, CM 14), 3 ATT (LW 18, RW 20, ST 22)
  const starterIndices = new Set([0, 3, 5, 6, 9, 11, 13, 14, 18, 20, 22]);
  // Dedicated U21 academy / high-potential prospect slots (guaranteed exciting young gems per club)
  const u21ProspectIndices = new Set([2, 8, 16, 19, 21, 23, 24, 25]);

  for (let i = 0; i < LOWER_TIER_SQUAD_SIZE; i += 1) {
    const position = SQUAD_POSITION_TEMPLATE[i];
    const isStarter = starterIndices.has(i);
    const isProspectSlot = u21ProspectIndices.has(i);

    // 55% domestic nationality, 45% European/international
    const poolKey = rng() < 0.55
      ? homePoolKey
      : INTERNATIONAL_POOL_KEYS[Math.floor(rng() * INTERNATIONAL_POOL_KEYS.length)];
    const pool = NAME_POOLS[poolKey] || NAME_POOLS.ger;

    let fullName = '';
    for (let attempt = 0; attempt < 25; attempt += 1) {
      const first = pool.first[Math.floor(rng() * pool.first.length)];
      const last = pool.last[Math.floor(rng() * pool.last.length)];
      const candidate = `${first} ${last}`;
      if (!usedNames.has(candidate)) {
        fullName = candidate;
        break;
      }
    }
    if (!fullName) {
      fullName = `${pool.first[i % pool.first.length]} ${pool.last[(i * 3 + 1) % pool.last.length]}`;
    }
    usedNames.add(fullName);

    // Realistic age distribution: 17-34 with exciting U21 prospects in dedicated slots
    let age;
    if (isProspectSlot) {
      age = 17 + Math.floor(rng() * 5); // 17-21
    } else {
      const ageRoll = rng();
      if (ageRoll < 0.14) age = 18 + Math.floor(rng() * 3); // 18-20
      else if (ageRoll < 0.78) age = 21 + Math.floor(rng() * 9); // 21-29
      else age = 30 + Math.floor(rng() * 5); // 30-34
    }

    // OVR strictly inside tier's realistic window
    const spread = isStarter
      ? (rng() * 4.2 - 1.2)
      : isProspectSlot
        ? (rng() * 3.4 - 3.0)
        : (rng() * 3.8 - 3.6);
    const rating = clamp(Math.round(clubStrengthBase + spread), minOvr, maxOvr);
    const potBoost = age <= 19
      ? (9 + Math.floor(rng() * 7))
      : age <= 21
        ? (6 + Math.floor(rng() * 6))
        : age <= 23
          ? (3 + Math.floor(rng() * 4))
          : age <= 26
            ? Math.floor(rng() * 2)
            : 0;
    const potential = clamp(Math.max(rating, rating + potBoost), rating, tierLevel === 2 ? 91 : 86);

    const styles = PLAYING_STYLES_BY_POS[position] || PLAYING_STYLES_BY_POS.CM;
    const playingStyle = styles[Math.floor(rng() * styles.length)];
    const shirtNumber = i === 0 ? 1 : i === 1 ? 13 : i === 2 ? 25 : (i < 13 ? i : i + 1);

    roster.push({
      id: `${team.id}-p${i + 1}`,
      name: fullName,
      club: team.name,
      teamId: team.id,
      position,
      age,
      baseAge: age,
      rating,
      baseRating: rating,
      potential,
      nationality: pool.nation,
      nationalityFlag: pool.flag,
      playingStyle,
      shirtNumber,
      tier: tierLevel,
      tierId,
      tierLabel,
      isLowerTierPlayer: true,
      ratingSource: `${cfg.shortName} Squad`,
    });
  }

  return roster;
}

/**
 * Builds a complete 38-round double round-robin schedule (380 matches) for a 20-team tier.
 * Uses the Berger rotation table so every club meets every other club once home & once away.
 */
export function buildTierSchedule(teams, startDate = '2026-08-01', season = '2026/27', tierId = 'tier-2') {
  if (!Array.isArray(teams) || teams.length !== 20) return [];
  const ids = teams.map((t) => t.id);
  if (new Set(ids).size !== 20) return [];

  const rotation = [...ids];
  const halfRounds = rotation.length - 1; // 19
  const matchesPerRound = rotation.length / 2; // 10
  const firstLeg = [];

  for (let round = 0; round < halfRounds; round += 1) {
    const date = addDays(startDate, round * 6);
    for (let pair = 0; pair < matchesPerRound; pair += 1) {
      let homeId = rotation[pair];
      let awayId = rotation[rotation.length - 1 - pair];
      if ((round + pair) % 2 === 1) {
        [homeId, awayId] = [awayId, homeId];
      }
      firstLeg.push({
        id: `${tierId}-${season}-r${round + 1}-${homeId}-${awayId}`,
        tierId,
        round: round + 1,
        date,
        homeId,
        awayId,
        status: 'scheduled',
      });
    }
    rotation.splice(1, 0, rotation.pop());
  }

  const secondLeg = firstLeg.map((fixture) => {
    const round = fixture.round + halfRounds;
    const homeId = fixture.awayId;
    const awayId = fixture.homeId;
    return {
      id: `${tierId}-${season}-r${round}-${homeId}-${awayId}`,
      tierId,
      round,
      date: addDays(startDate, (round - 1) * 6),
      homeId,
      awayId,
      status: 'scheduled',
    };
  });

  return [...firstLeg, ...secondLeg];
}

function buildInitialTierState(tierId, clubSeeds, season, startDate) {
  const cfg = TIER_CONFIGS[tierId];
  const teams = clubSeeds.map((club) => ({
    ...structuredClone(club),
    tierId,
  }));
  const rosters = {};
  for (const team of teams) {
    rosters[team.id] = generateTierClubRoster(team, tierId, season);
  }
  const schedule = buildTierSchedule(teams, startDate, season, tierId);
  return {
    id: tierId,
    level: cfg.level,
    name: cfg.name,
    shortName: cfg.shortName,
    season,
    startDate,
    hasKnockoutPhase: false,
    knockout: null,
    teams,
    rosters,
    schedule,
    matchHistory: [],
    playerStats: {},
    promotionPlayoffs: null,
    lastSimulatedDate: null,
  };
}

/**
 * Idempotently initializes `league.lowerTiers` (Tier 2 & Tier 3 teams, 20-player rosters,
 * 38-round schedules, standings support, and promotionPlayoffs slots) without touching
 * existing Tier 1 `league.teams`, `league.draft`, or `league.schedule`.
 */
export function ensureLeagueTiers(league, { startDate = null } = {}) {
  if (!league || typeof league !== 'object') {
    return { league, lowerTiers: null, initialized: false };
  }

  const { tierCount } = getTierConfig(league);
  const activeLowerIds = getActiveLowerTierIds(league);
  if (tierCount === 1 || activeLowerIds.length === 0) {
    if (!league.lowerTiers) {
      return { league, lowerTiers: null, initialized: false };
    }
    return {
      league: { ...league, lowerTiers: null },
      lowerTiers: null,
      initialized: false,
    };
  }

  const existingTiers = league.lowerTiers?.tiers;
  const hasTier2 = Array.isArray(existingTiers?.['tier-2']?.teams) && existingTiers['tier-2'].teams.length === 20;
  const hasTier3 = tierCount >= 3 && Array.isArray(existingTiers?.['tier-3']?.teams) && existingTiers['tier-3'].teams.length === 20;
  const extraTier3Present = tierCount < 3 && Boolean(existingTiers?.['tier-3']);

  if (!extraTier3Present && hasTier2 && (tierCount < 3 || hasTier3)) {
    const allValid = activeLowerIds.every((tid) => {
      const t = existingTiers[tid];
      const scheduleValid = Array.isArray(t?.schedule) && t.schedule.length === 380;
      const rosterValid = t.teams.every((team) => Array.isArray(t.rosters?.[team.id]) && t.rosters[team.id].length >= LOWER_TIER_SQUAD_SIZE);
      return scheduleValid && rosterValid && t.hasKnockoutPhase === false;
    });
    if (allValid) {
      return { league, lowerTiers: league.lowerTiers, initialized: false };
    }
  }

  const next = structuredClone(league);
  const season = next.season || '2026/27';
  const resolvedStartDate = startDate || defaultStartDateForLeague(next);

  const builtTiers = {
    'tier-2': hasTier2
      ? {
        ...next.lowerTiers.tiers['tier-2'],
        hasKnockoutPhase: false,
        knockout: null,
        schedule: Array.isArray(next.lowerTiers.tiers['tier-2'].schedule) && next.lowerTiers.tiers['tier-2'].schedule.length === 380
          ? next.lowerTiers.tiers['tier-2'].schedule
          : buildTierSchedule(next.lowerTiers.tiers['tier-2'].teams, resolvedStartDate, season, 'tier-2'),
      }
      : buildInitialTierState('tier-2', TIER_2_CLUBS, season, resolvedStartDate),
  };

  if (tierCount >= 3) {
    builtTiers['tier-3'] = hasTier3
      ? {
        ...next.lowerTiers.tiers['tier-3'],
        hasKnockoutPhase: false,
        knockout: null,
        schedule: Array.isArray(next.lowerTiers.tiers['tier-3'].schedule) && next.lowerTiers.tiers['tier-3'].schedule.length === 380
          ? next.lowerTiers.tiers['tier-3'].schedule
          : buildTierSchedule(next.lowerTiers.tiers['tier-3'].teams, resolvedStartDate, season, 'tier-3'),
      }
      : buildInitialTierState('tier-3', TIER_3_CLUBS, season, resolvedStartDate);
  }

  next.lowerTiers = {
    season,
    tiers: builtTiers,
  };

  // Collect all Tier-1 playerIds (draft.picks) so ensureLeagueTiers NEVER clones/regenerates a player already bought into Tier 1!
  const tier1PickIds = new Set(
    (next.draft?.picks ?? [])
      .map((pk) => String(pk?.playerId || ''))
      .filter(Boolean),
  );
  const globalTakenIds = new Set(tier1PickIds);
  for (const tierId of activeLowerIds) {
    const tier = next.lowerTiers.tiers[tierId];
    for (const rosterList of Object.values(tier?.rosters || {})) {
      if (!Array.isArray(rosterList)) continue;
      for (const p of rosterList) {
        if (p?.id && !tier1PickIds.has(String(p.id))) {
          globalTakenIds.add(String(p.id));
        }
      }
    }
  }

  const fallbackPositions = ['GK', 'CB', 'LB', 'RB', 'DM', 'CM', 'CAM', 'LW', 'RW', 'ST'];

  // Guarantee rosters & playerStats exist for every team without ever cloning Tier 1 picks
  for (const tierId of activeLowerIds) {
    const tier = next.lowerTiers.tiers[tierId];
    tier.rosters ??= {};
    tier.matchHistory ??= [];
    tier.playerStats ??= {};
    tier.knockout = null;
    tier.hasKnockoutPhase = false;
    for (const team of tier.teams) {
      if (Array.isArray(tier.rosters[team.id])) {
        // Strip any accidental duplicates already owned in Tier 1 draft.picks
        tier.rosters[team.id] = tier.rosters[team.id].filter((p) => p?.id && !tier1PickIds.has(String(p.id)));
      }
      if (!Array.isArray(tier.rosters[team.id]) || tier.rosters[team.id].length === 0) {
        const fresh = generateTierClubRoster(team, tierId, season)
          .filter((player) => !globalTakenIds.has(String(player?.id || '')));
        for (const p of fresh) globalTakenIds.add(String(p.id));
        while (fresh.length < LOWER_TIER_SQUAD_SIZE) {
          const fallbackPos = fallbackPositions[fresh.length % fallbackPositions.length];
          const youth = createYouthReplacementForClub(team, tierId, fallbackPos, [...fresh, ...Array.from(globalTakenIds, (id) => ({ id }))], season);
          globalTakenIds.add(String(youth.id));
          fresh.push(youth);
        }
        tier.rosters[team.id] = fresh;
      } else if (tier.rosters[team.id].length < LOWER_TIER_SQUAD_SIZE) {
        const existingIds = new Set([
          ...globalTakenIds,
          ...tier.rosters[team.id].map((player) => String(player?.id || '')),
        ]);
        const needed = LOWER_TIER_SQUAD_SIZE - tier.rosters[team.id].length;
        const additions = generateTierClubRoster(team, tierId, season)
          .filter((player) => player?.id && !existingIds.has(String(player.id)))
          .slice(0, needed);
        for (const p of additions) {
          existingIds.add(String(p.id));
          globalTakenIds.add(String(p.id));
        }
        const combined = [...tier.rosters[team.id], ...additions];
        while (combined.length < LOWER_TIER_SQUAD_SIZE) {
          const fallbackPos = fallbackPositions[combined.length % fallbackPositions.length];
          const youth = createYouthReplacementForClub(team, tierId, fallbackPos, [...combined, ...Array.from(existingIds, (id) => ({ id }))], season);
          existingIds.add(String(youth.id));
          globalTakenIds.add(String(youth.id));
          combined.push(youth);
        }
        tier.rosters[team.id] = combined;
      }
    }
  }

  return { league: next, lowerTiers: next.lowerTiers, initialized: true };
}

/**
 * Computes Open-Football sector/overall team strength for a lower-tier club from its roster.
 */
export function getLowerTierTeamStrength(tier, teamId) {
  const roster = tier?.rosters?.[teamId] ?? [];
  if (!roster.length) {
    const team = tier?.teams?.find((t) => t.id === teamId);
    return Number(team?.baseStrength) || (tier?.id === 'tier-3' ? 68 : 76);
  }
  const sorted = [...roster].sort((a, b) => (Number(b.rating) || 70) - (Number(a.rating) || 70));
  const bestEleven = sorted.slice(0, Math.min(11, sorted.length));
  let total = 0;
  for (const p of bestEleven) {
    const skills = deriveOpenFootballSkills(p);
    total += skills.effectiveOvr;
  }
  return Number((total / bestEleven.length).toFixed(2));
}

function getTier1TeamAvgOvr(league, teamId) {
  const picks = (league?.draft?.picks ?? []).filter((p) => p.teamId === teamId);
  if (!picks.length) return 78;
  const ratings = picks.map((p) => Number(p.rating)).filter((r) => Number.isFinite(r) && r > 0);
  if (!ratings.length) return 78;
  return Number((ratings.reduce((sum, r) => sum + r, 0) / ratings.length).toFixed(1));
}

function samplePoissonGoals(lambda, rng) {
  const clampedLambda = clamp(lambda, 0.25, 3.6);
  const threshold = Math.exp(-clampedLambda);
  let k = 0;
  let p = 1;
  while (k < 6) {
    p *= rng();
    if (p <= threshold) break;
    k += 1;
  }
  return k;
}

function selectMatchLineup(roster, rng) {
  if (!Array.isArray(roster) || !roster.length) return { starters: [], subs: [], appeared: [], startingGk: null };
  const byRating = [...roster].sort((a, b) => (Number(b.rating) || 70) - (Number(a.rating) || 70));
  const gks = byRating.filter((p) => classifyPositionRole(p.position || 'CM') === 'GK');
  const outfield = byRating.filter((p) => classifyPositionRole(p.position || 'CM') !== 'GK');
  const startingGk = gks[0] || byRating[0];
  const outfieldPool = outfield.filter((p) => p.id !== startingGk?.id);
  const starters = [startingGk, ...outfieldPool.slice(0, 10)].filter(Boolean);
  const starterIds = new Set(starters.map((p) => p.id));
  const bench = byRating.filter((p) => !starterIds.has(p.id) && classifyPositionRole(p.position || 'CM') !== 'GK');
  const subs = [];
  const benchCopy = [...bench];
  for (let s = 0; s < Math.min(3, benchCopy.length); s += 1) {
    const pickIdx = Math.floor(rng() * Math.min(6, benchCopy.length));
    subs.push(benchCopy.splice(pickIdx, 1)[0]);
  }
  return { starters, subs, appeared: [...starters, ...subs], startingGk };
}

function pickGoalEventsFromRoster(lineup, count, rng) {
  const pool = Array.isArray(lineup) && lineup.length ? lineup : [];
  if (!count || !pool.length) return { scorers: [], assists: [] };

  const goalWeights = pool.map((p) => {
    const role = classifyPositionRole(p.position || 'CM');
    if (role === 'ST') return 4.4;
    if (role === 'WG' || role === 'AM') return 2.7;
    if (role === 'CM') return 1.4;
    if (role === 'DM' || role === 'FB') return 0.7;
    if (role === 'CB') return 0.45;
    return 0.03;
  });
  const totalGoalWeight = goalWeights.reduce((a, b) => a + b, 0);

  const assistWeights = pool.map((p) => {
    const role = classifyPositionRole(p.position || 'CM');
    if (role === 'AM' || role === 'WG') return 3.6;
    if (role === 'CM') return 2.8;
    if (role === 'FB') return 2.1;
    if (role === 'ST') return 1.7;
    if (role === 'DM') return 1.3;
    if (role === 'CB') return 0.35;
    return 0.05;
  });

  const scorers = [];
  const assists = [];

  for (let g = 0; g < count; g += 1) {
    let pickRoll = rng() * totalGoalWeight;
    let scorer = pool[0];
    for (let i = 0; i < pool.length; i += 1) {
      pickRoll -= goalWeights[i];
      if (pickRoll <= 0) {
        scorer = pool[i];
        break;
      }
    }
    const minute = clamp(Math.floor(4 + rng() * 86), 1, 90);
    let assister = null;
    if (pool.length > 1 && rng() < 0.76) {
      let totalA = 0;
      for (let i = 0; i < pool.length; i += 1) {
        if (pool[i].id !== scorer.id) totalA += assistWeights[i];
      }
      if (totalA > 0) {
        let aRoll = rng() * totalA;
        for (let i = 0; i < pool.length; i += 1) {
          if (pool[i].id === scorer.id) continue;
          aRoll -= assistWeights[i];
          if (aRoll <= 0) {
            assister = pool[i];
            break;
          }
        }
      }
    }

    scorers.push({
      playerId: scorer.id,
      playerName: scorer.name,
      position: scorer.position,
      minute,
      assistPlayerId: assister?.id || null,
      assistPlayerName: assister?.name || null,
    });
    if (assister) {
      assists.push({
        playerId: assister.id,
        playerName: assister.name,
        position: assister.position,
        minute,
        forPlayerId: scorer.id,
      });
    }
  }

  return {
    scorers: scorers.sort((a, b) => a.minute - b.minute),
    assists: assists.sort((a, b) => a.minute - b.minute),
  };
}

function buildTeamMatchPerformances({ teamId, lineup, scorers, assists, goalsFor, goalsAgainst, rng }) {
  const goalCounts = new Map();
  const assistCounts = new Map();
  for (const s of scorers) goalCounts.set(s.playerId, (goalCounts.get(s.playerId) || 0) + 1);
  for (const a of assists) assistCounts.set(a.playerId, (assistCounts.get(a.playerId) || 0) + 1);

  const isWin = goalsFor > goalsAgainst;
  const isLoss = goalsFor < goalsAgainst;
  const isCleanSheet = goalsAgainst === 0;
  const starterIds = new Set(lineup.starters.map((p) => p.id));

  return lineup.appeared.map((p) => {
    const goals = goalCounts.get(p.id) || 0;
    const ast = assistCounts.get(p.id) || 0;
    const role = classifyPositionRole(p.position || 'CM');
    const cleanSheet = isCleanSheet && lineup.startingGk?.id === p.id ? 1 : 0;
    const defCleanBonus = isCleanSheet && (role === 'GK' || role === 'CB' || role === 'FB') && starterIds.has(p.id) ? 0.42 : 0;
    const base = 6.35 + ((Number(p.rating) || 72) - 70) * 0.025 + (rng() - 0.5) * 0.85;
    const resultAdj = isWin ? 0.32 : isLoss ? -0.28 : 0.04;
    const rating = Number(clamp(base + resultAdj + goals * 0.68 + ast * 0.46 + defCleanBonus, 5.2, 9.6).toFixed(2));
    return {
      playerId: p.id,
      playerName: p.name,
      teamId,
      position: p.position,
      goals,
      assists: ast,
      cleanSheet,
      rating,
    };
  });
}

export function applyLowerTierMatchStats(tier, matchResult) {
  if (!tier || !matchResult) return;
  tier.playerStats ??= {};
  const perfs = Array.isArray(matchResult.playerPerformances) ? matchResult.playerPerformances : [];
  for (const perf of perfs) {
    if (!perf?.playerId) continue;
    const existing = tier.playerStats[perf.playerId] || {
      playerId: perf.playerId,
      playerName: perf.playerName || perf.playerId,
      teamId: perf.teamId,
      position: perf.position || 'CM',
      appearances: 0,
      goals: 0,
      assists: 0,
      cleanSheets: 0,
      ratingSum: 0,
      avgRating: 0,
    };
    existing.appearances += 1;
    existing.goals += Number(perf.goals) || 0;
    existing.assists += Number(perf.assists) || 0;
    existing.cleanSheets += Number(perf.cleanSheet) || 0;
    existing.ratingSum = Number((existing.ratingSum + (Number(perf.rating) || 6.6)).toFixed(2));
    existing.avgRating = Number((existing.ratingSum / existing.appearances).toFixed(2));
    tier.playerStats[perf.playerId] = existing;
  }
}

/**
 * Simulates a single lower-tier match using Open-Football team strength,
 * tracking goalscorers, assisters, goalkeeper clean sheets, appearances, and match ratings.
 */
export function simulateLowerTierMatch(tier, fixture, season = '2026/27', { knockoutTiebreak = false, seedSuffix = '' } = {}) {
  const homeStrength = getLowerTierTeamStrength(tier, fixture.homeId);
  const awayStrength = getLowerTierTeamStrength(tier, fixture.awayId);
  const diff = (homeStrength - awayStrength) / 10;
  const rng = createSeededRng(`${season}|${tier.id}|${fixture.id}|${fixture.homeId}|${fixture.awayId}|${seedSuffix}`);

  const homeLambda = clamp(1.38 + diff * 0.42 + (rng() - 0.5) * 0.28, 0.35, 3.2);
  const awayLambda = clamp(1.12 - diff * 0.40 + (rng() - 0.5) * 0.28, 0.30, 3.0);

  let homeScore = samplePoissonGoals(homeLambda, rng);
  let awayScore = samplePoissonGoals(awayLambda, rng);
  let penaltyScore = null;
  let extraTime = false;

  if (knockoutTiebreak && homeScore === awayScore) {
    extraTime = true;
    const etHome = rng() < clamp(0.26 + diff * 0.06, 0.1, 0.45) ? 1 : 0;
    const etAway = rng() < clamp(0.24 - diff * 0.06, 0.1, 0.42) ? 1 : 0;
    homeScore += etHome;
    awayScore += etAway;

    if (homeScore === awayScore) {
      // Penalty shootout
      let penHome = 3 + Math.floor(rng() * 3); // 3..5
      let penAway = 3 + Math.floor(rng() * 3);
      if (penHome === penAway) {
        if (rng() + diff * 0.08 >= 0.48) penHome += 1;
        else penAway += 1;
      }
      penaltyScore = { home: penHome, away: penAway };
    }
  }

  const homeRoster = tier?.rosters?.[fixture.homeId] ?? [];
  const awayRoster = tier?.rosters?.[fixture.awayId] ?? [];
  const homeLineup = selectMatchLineup(homeRoster, rng);
  const awayLineup = selectMatchLineup(awayRoster, rng);

  const homeEvents = pickGoalEventsFromRoster(homeLineup.appeared, homeScore, rng);
  const awayEvents = pickGoalEventsFromRoster(awayLineup.appeared, awayScore, rng);
  const homePossession = clamp(Math.round(50 + diff * 4.5 + (rng() - 0.5) * 10), 34, 66);

  const playerPerformances = [
    ...buildTeamMatchPerformances({
      teamId: fixture.homeId,
      lineup: homeLineup,
      scorers: homeEvents.scorers,
      assists: homeEvents.assists,
      goalsFor: homeScore,
      goalsAgainst: awayScore,
      rng,
    }),
    ...buildTeamMatchPerformances({
      teamId: fixture.awayId,
      lineup: awayLineup,
      scorers: awayEvents.scorers,
      assists: awayEvents.assists,
      goalsFor: awayScore,
      goalsAgainst: homeScore,
      rng,
    }),
  ];

  return {
    fixtureId: fixture.id,
    tierId: tier.id,
    round: fixture.round ?? null,
    date: fixture.date,
    homeId: fixture.homeId,
    awayId: fixture.awayId,
    homeScore,
    awayScore,
    extraTime,
    penaltyScore,
    engineVersion: 'open-football-2.0-tier',
    stats: {
      xG: {
        home: Number((homeLambda * (0.85 + rng() * 0.3)).toFixed(2)),
        away: Number((awayLambda * (0.85 + rng() * 0.3)).toFixed(2)),
      },
      possession: { home: homePossession, away: 100 - homePossession },
    },
    scorers: { home: homeEvents.scorers, away: awayEvents.scorers },
    assists: { home: homeEvents.assists, away: awayEvents.assists },
    playerPerformances,
  };
}

/**
 * Computes standings for Tier 1, Tier 2, or Tier 3 with explicit zone metadata:
 * - Tier 1: 'direct-knockout' (#1-#8), 'playoff' (#9-#24), 'safe' (#25-#27), 'relegate' (#28-#30)
 * - Tier 2 & Tier 3: 'promote-direct' (#1-#2), 'promote-playoff' (#3-#6), 'safe' (#7-#17), 'relegate' (#18-#20)
 */
export function getTierStandings(league, tierId = 'tier-2') {
  if (!league) return [];
  const { tierCount, relegationCount } = getTierConfig(league);

  if (tierId === 'tier-1') {
    const teams = league.teams ?? [];
    const ranked = rankTeamsFromResults(teams, league.matchHistory ?? []);
    const teamMap = new Map(teams.map((t) => [t.id, t]));
    const total = ranked.length;
    const relStart = relegationCount > 0 ? Math.max(1, total - relegationCount + 1) : total + 1;
    const hasPlayoffs = total >= 24;
    const directCut = total >= 24 ? 8 : total >= 16 ? 16 : 8;

    return ranked.map((row) => {
      const team = teamMap.get(row.teamId);
      const squadCount = (league.draft?.picks ?? []).filter((p) => p.teamId === row.teamId).length;
      const avgOvr = getTier1TeamAvgOvr(league, row.teamId);
      let zone = 'safe';
      let zoneLabel = 'Klassenerhalt';
      if (relegationCount > 0 && row.rank >= relStart) {
        zone = 'relegate';
        zoneLabel = 'Abstieg in Tier 2';
      } else if (row.rank <= directCut) {
        zone = 'direct-knockout';
        zoneLabel = total < 16 ? 'Viertelfinale (Direkt)' : 'Achtelfinale (Direkt)';
      } else if (hasPlayoffs && row.rank <= 24) {
        zone = 'playoff';
        zoneLabel = 'K.-o.-Play-offs';
      }
      return {
        ...row,
        tierId: 'tier-1',
        country: team?.country || '',
        league: team?.league || '',
        squadCount,
        avgOvr,
        zone,
        zoneLabel,
      };
    });
  }

  if (!getActiveLowerTierIds(league).includes(tierId)) return [];
  const ensured = ensureLeagueTiers(league).league;
  const tier = ensured?.lowerTiers?.tiers?.[tierId];
  if (!tier) return [];

  const ranked = rankTeamsFromResults(tier.teams ?? [], tier.matchHistory ?? []);
  const teamMap = new Map((tier.teams ?? []).map((t) => [t.id, t]));
  const total = ranked.length;
  const hasTierRelegation = tierId === 'tier-3' || tierCount >= 3;
  const relStart = hasTierRelegation ? Math.max(1, total - 2) : total + 1; // #18-#20 for 20 teams when Tier 3 exists
  const directPromoCut = tierId === 'tier-2' && relegationCount < 3 ? relegationCount : 2;
  const hasPromoPlayoffs = tierId === 'tier-3' || relegationCount >= 3;

  return ranked.map((row) => {
    const team = teamMap.get(row.teamId);
    const roster = tier.rosters?.[row.teamId] ?? [];
    const avgOvr = roster.length
      ? Number((roster.reduce((sum, p) => sum + (Number(p.rating) || 70), 0) / roster.length).toFixed(1))
      : Number(team?.baseStrength) || 70;

    let zone = 'safe';
    let zoneLabel = 'Klassenerhalt';
    if (row.rank <= directPromoCut) {
      zone = 'promote-direct';
      zoneLabel = tierId === 'tier-2' ? 'Direktaufstieg in Tier 1' : 'Direktaufstieg in Tier 2';
    } else if (hasPromoPlayoffs && row.rank <= 6) {
      zone = 'promote-playoff';
      zoneLabel = 'Aufstiegsspiele';
    } else if (hasTierRelegation && row.rank >= relStart) {
      zone = 'relegate';
      zoneLabel = tierId === 'tier-2' ? 'Abstieg in Tier 3' : 'Abstiegszone';
    }

    return {
      ...row,
      tierId,
      country: team?.country || '',
      league: team?.league || '',
      code: team?.code || '',
      accentColor: team?.accentColor || '#38bdf8',
      squadCount: roster.length,
      avgOvr,
      zone,
      zoneLabel,
    };
  });
}

export function isLowerTierRegularSeasonComplete(league, tierId) {
  const tier = league?.lowerTiers?.tiers?.[tierId];
  if (!tier || !Array.isArray(tier.schedule) || tier.schedule.length === 0) return false;
  return tier.schedule.every((f) => f.status === 'completed');
}

export function getLowerTierProgress(league, tierId) {
  const tier = league?.lowerTiers?.tiers?.[tierId];
  const total = Array.isArray(tier?.schedule) && tier.schedule.length > 0 ? tier.schedule.length : 380;
  const completed = Array.isArray(tier?.schedule)
    ? tier.schedule.filter((f) => f.status === 'completed').length
    : 0;
  const currentRound = Math.min(38, completed > 0 ? Math.ceil(completed / 10) : 1);
  const percent = total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : 0;
  return { completed, total, currentRound, maxRounds: 38, percent, isComplete: completed >= total };
}

function buildSeedEntry(row) {
  return {
    teamId: row.teamId,
    teamName: row.teamName,
    seed: row.rank,
    points: row.points,
    goalDifference: row.goalDifference,
    code: row.code || '',
    accentColor: row.accentColor || '#38bdf8',
  };
}

function createPromotionPlayoffsBracket(tier, standings, season) {
  const lastRoundDate = tier.schedule?.length
    ? tier.schedule[tier.schedule.length - 1].date
    : addDays(tier.startDate || '2026-08-01', 222);
  const sfDate = addDays(lastRoundDate, 3);
  const finalDate = addDays(lastRoundDate, 6);

  const directPromoted = standings.slice(0, 2).map(buildSeedEntry);
  const seed3 = buildSeedEntry(standings[2]);
  const seed4 = buildSeedEntry(standings[3]);
  const seed5 = buildSeedEntry(standings[4]);
  const seed6 = buildSeedEntry(standings[5]);

  return {
    tierId: tier.id,
    season,
    sfDate,
    finalDate,
    directPromoted,
    completed: false,
    winner: null,
    runnerUp: null,
    semifinals: [
      {
        id: `${tier.id}-po-sf-1`,
        tierId: tier.id,
        round: 'sf',
        label: 'Halbfinale 1 (#3 vs #6)',
        date: sfDate,
        home: seed3,
        away: seed6,
        homeId: seed3.teamId,
        awayId: seed6.teamId,
        homeScore: null,
        awayScore: null,
        penaltyScore: null,
        extraTime: false,
        winnerTeamId: null,
        winnerTeamName: null,
        status: 'scheduled',
      },
      {
        id: `${tier.id}-po-sf-2`,
        tierId: tier.id,
        round: 'sf',
        label: 'Halbfinale 2 (#4 vs #5)',
        date: sfDate,
        home: seed4,
        away: seed5,
        homeId: seed4.teamId,
        awayId: seed5.teamId,
        homeScore: null,
        awayScore: null,
        penaltyScore: null,
        extraTime: false,
        winnerTeamId: null,
        winnerTeamName: null,
        status: 'scheduled',
      },
    ],
    final: {
      id: `${tier.id}-po-final`,
      tierId: tier.id,
      round: 'final',
      label: 'Aufstiegs-Finale',
      date: finalDate,
      home: null,
      away: null,
      homeId: null,
      awayId: null,
      homeScore: null,
      awayScore: null,
      penaltyScore: null,
      extraTime: false,
      winnerTeamId: null,
      winnerTeamName: null,
      status: 'pending',
    },
  };
}

/**
 * Ensures the Aufstiegsspiele bracket (#3 vs #6, #4 vs #5, Final) exists for a lower tier
 * once its 38-round regular season is completed.
 */
export function ensurePromotionPlayoffs(league, tierId = 'tier-2', { allowIncomplete = false } = {}) {
  if (!getActiveLowerTierIds(league).includes(tierId)) {
    return { league, promotionPlayoffs: null, error: 'Aufstiegsspiele gibt es nur für aktive Unterligen.' };
  }
  const ensured = ensureLeagueTiers(league).league;
  const tier = ensured.lowerTiers.tiers[tierId];
  if (!allowIncomplete && !isLowerTierRegularSeasonComplete(ensured, tierId)) {
    return {
      league: ensured,
      promotionPlayoffs: null,
      locked: true,
      error: `Die Aufstiegsspiele für ${tier.name} starten erst nach Abschluss aller 38 Spieltage.`,
    };
  }
  if (tier.promotionPlayoffs && Array.isArray(tier.promotionPlayoffs.semifinals) && tier.promotionPlayoffs.final) {
    // Guard against stale bracket whose participants overlap with final Top-2 direct promoted clubs
    const currentStandings = getTierStandings(ensured, tierId);
    const directTop2Ids = new Set(currentStandings.slice(0, 2).map((r) => r.teamId));
    const poTeamIds = [
      ...(tier.promotionPlayoffs.semifinals ?? []).flatMap((m) => [m.homeId, m.awayId]),
      tier.promotionPlayoffs.winner?.teamId,
    ].filter(Boolean);
    const hasOverlapWithDirect = !tier.promotionPlayoffs.completed && poTeamIds.some((id) => directTop2Ids.has(id));
    if (!hasOverlapWithDirect) {
      return { league: ensured, promotionPlayoffs: tier.promotionPlayoffs };
    }
  }

  const next = structuredClone(ensured);
  const nextTier = next.lowerTiers.tiers[tierId];
  const standings = getTierStandings(next, tierId);
  nextTier.promotionPlayoffs = createPromotionPlayoffsBracket(nextTier, standings, next.season || '2026/27');
  return { league: next, promotionPlayoffs: nextTier.promotionPlayoffs };
}

function findPlayoffMatch(playoffs, matchId) {
  if (!playoffs) return null;
  const sf = (playoffs.semifinals ?? []).find((m) => m.id === matchId);
  if (sf) return sf;
  if (playoffs.final?.id === matchId) return playoffs.final;
  return null;
}

/**
 * Records the result of a single Aufstiegsspiele match (from Live-Ticker or manual completion),
 * advancing winners to the Aufstiegs-Finale and crowning the 3rd promoted club.
 */
export function recordPromotionPlayoffMatch(
  league,
  tierId,
  matchId,
  homeScore,
  awayScore,
  { penaltyScore = null, extraTime = false } = {},
) {
  if (!getActiveLowerTierIds(league).includes(tierId)) {
    return { league, error: 'Ungültige Liga-Stufe für Aufstiegsspiele.' };
  }
  const ensured = ensurePromotionPlayoffs(league, tierId, { allowIncomplete: true });
  if (ensured.error || !ensured.promotionPlayoffs) {
    return { league, error: ensured.error || 'Aufstiegsspiele sind noch nicht erstellt.' };
  }

  const hScore = Number(homeScore);
  const aScore = Number(awayScore);
  if (!Number.isInteger(hScore) || !Number.isInteger(aScore) || hScore < 0 || aScore < 0) {
    return { league, error: 'Ungültiges Ergebnis für das Aufstiegsspiel.' };
  }

  const next = structuredClone(ensured.league);
  const playoffs = next.lowerTiers.tiers[tierId].promotionPlayoffs;
  const match = findPlayoffMatch(playoffs, matchId);
  if (!match) {
    return { league, error: `Aufstiegsspiel ${matchId} nicht gefunden.` };
  }
  if (!match.home || !match.away) {
    return { league, error: 'Für dieses Aufstiegsspiel stehen noch nicht beide Teilnehmer fest.' };
  }

  let winnerEntry = null;
  let loserEntry = null;
  let resolvedPen = null;

  if (hScore > aScore) {
    winnerEntry = match.home;
    loserEntry = match.away;
  } else if (aScore > hScore) {
    winnerEntry = match.away;
    loserEntry = match.home;
  } else if (
    penaltyScore
    && Number.isInteger(Number(penaltyScore.home))
    && Number.isInteger(Number(penaltyScore.away))
    && Number(penaltyScore.home) !== Number(penaltyScore.away)
  ) {
    resolvedPen = { home: Number(penaltyScore.home), away: Number(penaltyScore.away) };
    winnerEntry = resolvedPen.home > resolvedPen.away ? match.home : match.away;
    loserEntry = resolvedPen.home > resolvedPen.away ? match.away : match.home;
  } else {
    return {
      league,
      error: 'Unentschieden in Aufstiegsspielen nicht möglich — Verlängerung oder Elfmeterschießen erforderlich.',
    };
  }

  match.homeScore = hScore;
  match.awayScore = aScore;
  match.extraTime = Boolean(extraTime || resolvedPen);
  match.penaltyScore = resolvedPen;
  match.winnerTeamId = winnerEntry.teamId;
  match.winnerTeamName = winnerEntry.teamName;
  match.status = 'completed';

  if (match.round === 'sf') {
    const isSf1 = playoffs.semifinals[0]?.id === match.id;
    if (isSf1) {
      playoffs.final.home = { ...winnerEntry };
      playoffs.final.homeId = winnerEntry.teamId;
    } else {
      playoffs.final.away = { ...winnerEntry };
      playoffs.final.awayId = winnerEntry.teamId;
    }
    if (playoffs.final.home && playoffs.final.away && playoffs.final.status !== 'completed') {
      playoffs.final.status = 'scheduled';
    }
  } else if (match.round === 'final') {
    playoffs.winner = { ...winnerEntry };
    playoffs.runnerUp = { ...loserEntry };
    playoffs.completed = true;
  }

  return {
    league: next,
    match,
    promotionPlayoffs: playoffs,
    winner: playoffs.winner,
  };
}

/**
 * Simulates all open Aufstiegsspiele (SF1, SF2, Final) for a lower tier.
 */
export function simulatePromotionPlayoffs(league, tierId = 'tier-2', { allowIncomplete = false } = {}) {
  if (!getActiveLowerTierIds(league).includes(tierId)) {
    return { league, error: 'Aufstiegsspiele existieren nur für aktive Unterligen.' };
  }
  const ensured = ensurePromotionPlayoffs(league, tierId, { allowIncomplete });
  if (ensured.error) return ensured;

  let current = ensured.league;
  const simulatedMatches = [];

  for (const sfIndex of [0, 1]) {
    const tier = current.lowerTiers.tiers[tierId];
    const sf = tier.promotionPlayoffs.semifinals[sfIndex];
    if (sf && sf.status !== 'completed' && sf.home && sf.away) {
      const sim = simulateLowerTierMatch(tier, sf, current.season || '2026/27', {
        knockoutTiebreak: true,
        seedSuffix: `playoff-sf-${sfIndex + 1}`,
      });
      const recorded = recordPromotionPlayoffMatch(
        current,
        tierId,
        sf.id,
        sim.homeScore,
        sim.awayScore,
        { penaltyScore: sim.penaltyScore, extraTime: sim.extraTime },
      );
      if (recorded.error) return recorded;
      current = recorded.league;
      simulatedMatches.push(recorded.match);
    }
  }

  const tierBeforeFinal = current.lowerTiers.tiers[tierId];
  const finalMatch = tierBeforeFinal.promotionPlayoffs.final;
  if (finalMatch && finalMatch.status !== 'completed' && finalMatch.home && finalMatch.away) {
    const sim = simulateLowerTierMatch(tierBeforeFinal, finalMatch, current.season || '2026/27', {
      knockoutTiebreak: true,
      seedSuffix: 'playoff-final',
    });
    const recorded = recordPromotionPlayoffMatch(
      current,
      tierId,
      finalMatch.id,
      sim.homeScore,
      sim.awayScore,
      { penaltyScore: sim.penaltyScore, extraTime: sim.extraTime },
    );
    if (recorded.error) return recorded;
    current = recorded.league;
    simulatedMatches.push(recorded.match);
  }

  const finalPlayoffs = current.lowerTiers.tiers[tierId].promotionPlayoffs;
  return {
    league: current,
    promotionPlayoffs: finalPlayoffs,
    winner: finalPlayoffs.winner,
    simulatedMatches,
  };
}

/**
 * Simulates all Tier 2 & Tier 3 fixtures up to `targetDate`, and creates/simulates
 * their Aufstiegsspiele once the 38-round regular season concludes.
 */
export function simulateLowerTiersThroughDate(league, targetDate, { mutateInPlace = false } = {}) {
  if (!league || !targetDate) {
    return { league, simulatedCount: 0, byTier: {} };
  }
  const activeLowerIds = getActiveLowerTierIds(league);
  if (activeLowerIds.length === 0) {
    return { league, simulatedCount: 0, byTier: {} };
  }
  const isoTarget = String(targetDate).slice(0, 10);
  const hasExistingTiers = Boolean(
    league.lowerTiers?.tiers
    && activeLowerIds.every((tid) => league.lowerTiers.tiers[tid] && Array.isArray(league.lowerTiers.tiers[tid].schedule)),
  );
  if (hasExistingTiers) {
    let needsWork = false;
    for (const tid of activeLowerIds) {
      const tier = league.lowerTiers.tiers[tid];
      if (tier.schedule.some((f) => f && f.status !== 'completed' && f.date <= isoTarget)) {
        needsWork = true;
        break;
      }
      if (tier.schedule.every((f) => f && f.status === 'completed')) {
        if (!tier.promotionPlayoffs || (!tier.promotionPlayoffs.completed && isoTarget >= tier.promotionPlayoffs.finalDate)) {
          needsWork = true;
          break;
        }
      }
    }
    if (!needsWork) {
      const byTier = {};
      for (const tid of activeLowerIds) {
        const tier = league.lowerTiers.tiers[tid];
        if (mutateInPlace) tier.lastSimulatedDate = isoTarget;
        byTier[tid] = {
          simulated: 0,
          completedFixtures: tier.schedule.filter((f) => f.status === 'completed').length,
          totalFixtures: tier.schedule.length,
          playoffsCompleted: Boolean(tier.promotionPlayoffs?.completed),
        };
      }
      return { league, simulatedCount: 0, byTier };
    }
  }
  let next = hasExistingTiers
    ? (mutateInPlace ? league : structuredClone(league))
    : structuredClone(ensureLeagueTiers(league).league);
  const season = next.season || '2026/27';
  let simulatedCount = 0;
  const byTier = {};

  for (const tierId of activeLowerIds) {
    const tier = next.lowerTiers.tiers[tierId];
    let tierSimCount = 0;

    for (const fixture of tier.schedule) {
      if (fixture.status === 'completed') continue;
      if (fixture.date <= isoTarget) {
        const result = simulateLowerTierMatch(tier, fixture, season);
        fixture.status = 'completed';
        fixture.homeScore = result.homeScore;
        fixture.awayScore = result.awayScore;
        tier.matchHistory.push(result);
        applyLowerTierMatchStats(tier, result);
        tierSimCount += 1;
        simulatedCount += 1;
      }
    }

    tier.lastSimulatedDate = isoTarget;

    if (tier.schedule.every((f) => f.status === 'completed')) {
      if (!tier.promotionPlayoffs) {
        const standings = getTierStandings(next, tierId);
        tier.promotionPlayoffs = createPromotionPlayoffsBracket(tier, standings, season);
      }
      if (!tier.promotionPlayoffs.completed && isoTarget >= tier.promotionPlayoffs.finalDate) {
        const simPo = simulatePromotionPlayoffs(next, tierId);
        if (!simPo.error && simPo.league) {
          next = simPo.league;
        }
      }
    }

    byTier[tierId] = {
      simulated: tierSimCount,
      completedFixtures: next.lowerTiers.tiers[tierId].schedule.filter((f) => f.status === 'completed').length,
      totalFixtures: next.lowerTiers.tiers[tierId].schedule.length,
      playoffsCompleted: Boolean(next.lowerTiers.tiers[tierId].promotionPlayoffs?.completed),
    };
  }

  return { league: next, simulatedCount, byTier };
}

/**
 * Simulates the entire 38-round regular season + Aufstiegsspiele for both Tier 2 and Tier 3.
 */
export function simulateAllLowerTiersSeason(league) {
  if (!league) return { league, simulatedCount: 0, byTier: {} };
  const activeLowerIds = getActiveLowerTierIds(league);
  if (activeLowerIds.length === 0) return { league, simulatedCount: 0, byTier: {} };
  const ensured = ensureLeagueTiers(league);
  let next = structuredClone(ensured.league);
  const season = next.season || '2026/27';
  let simulatedCount = 0;
  const byTier = {};

  for (const tierId of activeLowerIds) {
    const tier = next.lowerTiers.tiers[tierId];
    let tierSimCount = 0;

    for (const fixture of tier.schedule) {
      if (fixture.status === 'completed') continue;
      const result = simulateLowerTierMatch(tier, fixture, season);
      fixture.status = 'completed';
      fixture.homeScore = result.homeScore;
      fixture.awayScore = result.awayScore;
      tier.matchHistory.push(result);
      applyLowerTierMatchStats(tier, result);
      tierSimCount += 1;
      simulatedCount += 1;
    }

    const lastDate = tier.schedule[tier.schedule.length - 1]?.date || null;
    tier.lastSimulatedDate = lastDate;

    const poSim = simulatePromotionPlayoffs(next, tierId);
    if (!poSim.error && poSim.league) {
      next = poSim.league;
    }

    byTier[tierId] = {
      simulated: tierSimCount,
      completedFixtures: next.lowerTiers.tiers[tierId].schedule.length,
      totalFixtures: next.lowerTiers.tiers[tierId].schedule.length,
      playoffsCompleted: Boolean(next.lowerTiers.tiers[tierId].promotionPlayoffs?.completed),
      playoffWinner: next.lowerTiers.tiers[tierId].promotionPlayoffs?.winner || null,
    };
  }

  return { league: next, simulatedCount, byTier };
}

/**
 * Looks up an Aufstiegsspiele match by tierId & matchId.
 */
export function getPromotionPlayoffMatch(league, tierId, matchId) {
  const playoffs = league?.lowerTiers?.tiers?.[tierId]?.promotionPlayoffs;
  return findPlayoffMatch(playoffs, matchId);
}

/**
 * Builds a Live-Ticker-compatible league & players context for a lower tier so
 * `createLiveMatchSession` can run Tier 2 / Tier 3 Aufstiegsspiele natively.
 */
export function buildLiveMatchLeagueContextForTier(league, tierId) {
  const ensured = ensureLeagueTiers(league).league;
  const tier = ensured?.lowerTiers?.tiers?.[tierId];
  if (!tier) return null;

  const players = [];
  const picks = [];
  let pickNum = 0;

  for (const team of tier.teams) {
    const roster = tier.rosters?.[team.id] ?? [];
    for (const p of roster) {
      pickNum += 1;
      players.push(p);
      picks.push({
        playerId: p.id,
        playerName: p.name,
        position: p.position,
        rating: p.rating,
        age: p.age,
        teamId: team.id,
        teamName: team.name,
        managerName: team.managerName || team.name,
        number: pickNum,
        round: Math.ceil(pickNum / 20),
      });
    }
  }

  return {
    league: {
      name: tier.name,
      season: ensured.season || '2026/27',
      currentDate: ensured.currentDate,
      teams: tier.teams,
      draft: { order: tier.teams.map((t) => t.id), picks, completed: true },
      squads: {},
      matchHistory: tier.matchHistory ?? [],
      playerStats: {},
    },
    players,
  };
}

function summarizeMovementEntry(row, { via = 'table', fromTier = '', toTier = '' } = {}) {
  return {
    teamId: row.teamId,
    teamName: row.teamName,
    rank: row.rank ?? row.seed ?? null,
    points: row.points ?? 0,
    goalDifference: row.goalDifference ?? 0,
    via,
    fromTier,
    toTier,
  };
}

/**
 * Resolves exact 3 relegated & 3 promoted clubs between Tier 1 <-> Tier 2 and Tier 2 <-> Tier 3.
 * Lower tiers promote #1 (direct), #2 (direct), and the Aufstiegsspiele winner (#3-#6 playoff).
 */
export function resolveSeasonPromotionRelegation(league) {
  const { teamCount, tierCount, relegationCount } = getTierConfig(league);
  const ensured = ensureLeagueTiers(league).league;
  const tier1Standings = getTierStandings(ensured, 'tier-1');

  if (tierCount === 1) {
    return {
      season: ensured.season || '2026/27',
      ready: tier1Standings.length >= teamCount,
      tier1Relegated: [],
      tier2Promoted: [],
      tier2Relegated: [],
      tier3Promoted: [],
      tier3RelegationZone: [],
      tier2PlayoffWinner: null,
      tier3PlayoffWinner: null,
    };
  }

  const tier2Standings = getTierStandings(ensured, 'tier-2');
  const t2Playoffs = ensured.lowerTiers?.tiers?.['tier-2']?.promotionPlayoffs;

  const tier1Relegated = tier1Standings
    .slice(-relegationCount)
    .map((row) => summarizeMovementEntry(row, { via: 'relegation', fromTier: 'tier-1', toTier: 'tier-2' }));

  const buildPromotedThree = (standings, playoffs, fromTier, toTier) => {
    const directRows = standings.slice(0, 2);
    const directIds = new Set(directRows.map((r) => r.teamId));
    const promoted = directRows.map((row) => summarizeMovementEntry(row, { via: 'direct', fromTier, toTier }));

    // Strictly ensure 3rd promoted club is NEVER a duplicate of Top-2 direct promoted clubs
    const winner = playoffs?.winner;
    if (winner && winner.teamId && !directIds.has(winner.teamId)) {
      promoted.push(summarizeMovementEntry(winner, { via: 'aufstiegsspiele', fromTier, toTier }));
    } else {
      const runnerUp = playoffs?.runnerUp;
      if (runnerUp && runnerUp.teamId && !directIds.has(runnerUp.teamId)) {
        promoted.push(summarizeMovementEntry(runnerUp, { via: 'aufstiegsspiele', fromTier, toTier }));
      } else {
        const nextEligible = standings.find((row) => !directIds.has(row.teamId));
        if (nextEligible) {
          promoted.push(summarizeMovementEntry(nextEligible, { via: playoffs?.completed ? 'aufstiegsspiele' : 'projected-playoff', fromTier, toTier }));
        }
      }
    }
    return promoted;
  };

  const tier2Promoted = relegationCount >= 3
    ? buildPromotedThree(tier2Standings, t2Playoffs, 'tier-2', 'tier-1')
    : tier2Standings
      .slice(0, relegationCount)
      .map((row) => summarizeMovementEntry(row, { via: 'direct', fromTier: 'tier-2', toTier: 'tier-1' }));

  if (tierCount === 2) {
    const ready = Boolean(
      tier1Standings.length >= teamCount
      && isLowerTierRegularSeasonComplete(ensured, 'tier-2')
      && (relegationCount < 3 || t2Playoffs?.completed),
    );
    return {
      season: ensured.season || '2026/27',
      ready,
      tier1Relegated,
      tier2Promoted,
      tier2Relegated: [],
      tier3Promoted: [],
      tier3RelegationZone: [],
      tier2PlayoffWinner: t2Playoffs?.winner ? { ...t2Playoffs.winner } : null,
      tier3PlayoffWinner: null,
    };
  }

  const tier3Standings = getTierStandings(ensured, 'tier-3');
  const t3Playoffs = ensured.lowerTiers.tiers['tier-3'].promotionPlayoffs;

  const tier2Relegated = tier2Standings
    .slice(-3)
    .map((row) => summarizeMovementEntry(row, { via: 'relegation', fromTier: 'tier-2', toTier: 'tier-3' }));

  const tier3Promoted = buildPromotedThree(tier3Standings, t3Playoffs, 'tier-3', 'tier-2');

  const tier3RelegationZone = tier3Standings
    .slice(-3)
    .map((row) => summarizeMovementEntry(row, { via: 'relegation-zone', fromTier: 'tier-3', toTier: 'tier-3' }));

  const ready = Boolean(
    tier1Standings.length >= teamCount
    && isLowerTierRegularSeasonComplete(ensured, 'tier-2')
    && isLowerTierRegularSeasonComplete(ensured, 'tier-3')
    && t2Playoffs?.completed
    && t3Playoffs?.completed,
  );

  return {
    season: ensured.season || '2026/27',
    ready,
    tier1Relegated,
    tier2Promoted,
    tier2Relegated,
    tier3Promoted,
    tier3RelegationZone,
    tier2PlayoffWinner: t2Playoffs?.winner ? { ...t2Playoffs.winner } : null,
    tier3PlayoffWinner: t3Playoffs?.winner ? { ...t3Playoffs.winner } : null,
  };
}

function resolveTierPlayerStats(tier, playerId) {
  const stored = tier?.playerStats?.[playerId];
  if (stored) {
    return {
      appearances: Number(stored.appearances) || 0,
      goals: Number(stored.goals) || 0,
      assists: Number(stored.assists) || 0,
      cleanSheets: Number(stored.cleanSheets) || 0,
      avgRating: Number(stored.avgRating) || 0,
    };
  }
  return { appearances: 0, goals: 0, assists: 0, cleanSheets: 0, avgRating: 0 };
}

function buildEnrichedLowerTierPlayer(player, team, tierId, tier) {
  const tierLevel = tierId === 'tier-3' ? 3 : 2;
  const tierLabel = tierLevel === 2 ? 'Tier 2 · Championship' : 'Tier 3 · League One';
  const stats = resolveTierPlayerStats(tier, player.id);
  const marketValue = calculatePlayerMarketValue({
    rating: player.rating,
    position: player.position,
    age: player.age,
    potential: player.potential,
    tier: tierLevel,
    tierId,
  });
  return {
    ...player,
    tier: tierLevel,
    tierId,
    tierLabel,
    teamId: team.id,
    club: team.name,
    clubCode: team.code || '',
    clubAccentColor: team.accentColor || '#38bdf8',
    isLowerTierPlayer: true,
    marketValue,
    stats,
  };
}

/**
 * Returns every player across all 40 Tier 2 and Tier 3 clubs, enriched with
 * tier metadata, lower-tier market value (preserving young-talent value), and season stats.
 */
export function getAllLowerTierPlayers(league) {
  if (!league) return [];
  const activeLowerIds = getActiveLowerTierIds(league);
  if (activeLowerIds.length === 0) return [];
  const ensured = ensureLeagueTiers(league).league;
  const result = [];
  for (const tierId of activeLowerIds) {
    const tier = ensured?.lowerTiers?.tiers?.[tierId];
    if (!tier) continue;
    for (const team of tier.teams ?? []) {
      const roster = tier.rosters?.[team.id] ?? [];
      for (const player of roster) {
        result.push(buildEnrichedLowerTierPlayer(player, team, tierId, tier));
      }
    }
  }
  return result;
}

/**
 * Returns full detail for a Tier 2 or Tier 3 club: standings row, zone,
 * 26-player squad with season stats & market values, top scorers/assisters/GKs,
 * and recent/upcoming fixtures.
 */
export function getLowerTierClubDetail(league, teamId) {
  if (!league || !teamId) return null;
  const activeLowerIds = getActiveLowerTierIds(league);
  if (activeLowerIds.length === 0) return null;
  const ensured = ensureLeagueTiers(league).league;

  for (const tierId of activeLowerIds) {
    const tier = ensured?.lowerTiers?.tiers?.[tierId];
    if (!tier) continue;
    const team = (tier.teams ?? []).find((t) => t.id === teamId);
    if (!team) continue;

    const cfg = TIER_CONFIGS[tierId] || TIER_CONFIGS['tier-2'];
    const tierLevel = tierId === 'tier-3' ? 3 : 2;
    const tierLabel = tierLevel === 2 ? 'Tier 2 · Championship' : 'Tier 3 · League One';
    const standings = getTierStandings(ensured, tierId);
    const standingsRow = standings.find((r) => r.teamId === teamId) || {
      teamId: team.id,
      teamName: team.name,
      rank: 1,
      played: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      goalsFor: 0,
      goalsAgainst: 0,
      goalDifference: 0,
      points: 0,
      form: [],
      zone: 'safe',
      zoneLabel: 'Klassenerhalt',
    };

    const teamMap = new Map((tier.teams ?? []).map((t) => [t.id, t]));
    const rawRoster = tier.rosters?.[teamId] ?? [];
    const squad = rawRoster.map((p) => buildEnrichedLowerTierPlayer(p, team, tierId, tier));

    const avgOvr = squad.length
      ? Number((squad.reduce((sum, p) => sum + (Number(p.rating) || 70), 0) / squad.length).toFixed(1))
      : Number(team.baseStrength) || 70;

    const recentMatches = (tier.matchHistory ?? [])
      .filter((m) => m.homeId === teamId || m.awayId === teamId)
      .slice(-6)
      .reverse()
      .map((m) => {
        const isHome = m.homeId === teamId;
        const oppId = isHome ? m.awayId : m.homeId;
        const opp = teamMap.get(oppId);
        const myScore = isHome ? m.homeScore : m.awayScore;
        const oppScore = isHome ? m.awayScore : m.homeScore;
        const outcome = myScore > oppScore ? 'S' : myScore < oppScore ? 'N' : 'U';
        return {
          fixtureId: m.fixtureId,
          round: m.round,
          date: m.date,
          isHome,
          opponentId: oppId,
          opponentName: opp?.name || oppId,
          homeScore: m.homeScore,
          awayScore: m.awayScore,
          myScore,
          oppScore,
          outcome,
          scorers: isHome ? (m.scorers?.home ?? []) : (m.scorers?.away ?? []),
        };
      });

    const upcomingMatches = (tier.schedule ?? [])
      .filter((f) => f.status !== 'completed' && (f.homeId === teamId || f.awayId === teamId))
      .slice(0, 5)
      .map((f) => {
        const isHome = f.homeId === teamId;
        const oppId = isHome ? f.awayId : f.homeId;
        const opp = teamMap.get(oppId);
        return {
          fixtureId: f.id,
          round: f.round,
          date: f.date,
          isHome,
          opponentId: oppId,
          opponentName: opp?.name || oppId,
        };
      });

    const topScorers = [...squad]
      .sort((a, b) => (b.stats.goals - a.stats.goals) || (b.stats.assists - a.stats.assists) || (b.stats.avgRating - a.stats.avgRating) || (b.rating - a.rating))
      .slice(0, 5);

    const topAssisters = [...squad]
      .sort((a, b) => (b.stats.assists - a.stats.assists) || (b.stats.goals - a.stats.goals) || (b.stats.avgRating - a.stats.avgRating))
      .slice(0, 5);

    const topGoalkeepers = squad
      .filter((p) => classifyPositionRole(p.position) === 'GK')
      .sort((a, b) => (b.stats.cleanSheets - a.stats.cleanSheets) || (b.stats.appearances - a.stats.appearances) || (b.rating - a.rating));

    return {
      team,
      tierId,
      tier: tierLevel,
      tierName: cfg.name,
      tierLabel,
      rank: standingsRow.rank,
      zone: standingsRow.zone,
      zoneLabel: standingsRow.zoneLabel,
      standingsRow,
      avgOvr,
      squadCount: squad.length,
      squad,
      recentMatches,
      upcomingMatches,
      topScorers,
      topAssisters,
      topGoalkeepers,
    };
  }

  return null;
}

function createYouthReplacementForClub(team, tierId, position, existingRoster, season = '2026/27') {
  const cfg = TIER_CONFIGS[tierId] || TIER_CONFIGS['tier-2'];
  const [minOvr] = cfg.ovrRange || [71, 81];
  const tierLevel = tierId === 'tier-3' ? 3 : 2;
  const tierLabel = tierLevel === 2 ? 'Tier 2 · Championship' : 'Tier 3 · League One';
  const rng = createSeededRng(`youth-repl|${tierId}|${team.id}|${season}|${existingRoster.length}|${position}`);
  const poolKey = NAME_POOLS[team.country] ? team.country : 'ger';
  const pool = NAME_POOLS[poolKey] || NAME_POOLS.ger;
  const used = new Set(existingRoster.map((p) => p.name));
  let fullName = `${pool.first[Math.floor(rng() * pool.first.length)]} ${pool.last[Math.floor(rng() * pool.last.length)]}`;
  for (let i = 0; i < 15 && used.has(fullName); i += 1) {
    fullName = `${pool.first[Math.floor(rng() * pool.first.length)]} ${pool.last[Math.floor(rng() * pool.last.length)]}`;
  }
  const age = 17 + Math.floor(rng() * 3); // 17-19
  const rating = minOvr + Math.floor(rng() * 3);
  const potential = clamp(rating + 8 + Math.floor(rng() * 6), rating, tierLevel === 2 ? 87 : 83);
  const styles = PLAYING_STYLES_BY_POS[position] || PLAYING_STYLES_BY_POS.CM;
  const suffix = Date.now().toString(36).slice(-4) + Math.floor(rng() * 999);

  return {
    id: `${team.id}-youth-${suffix}`,
    name: fullName,
    club: team.name,
    teamId: team.id,
    position: position || 'CM',
    age,
    baseAge: age,
    rating,
    baseRating: rating,
    potential,
    nationality: pool.nation,
    nationalityFlag: pool.flag,
    playingStyle: styles[Math.floor(rng() * styles.length)],
    shirtNumber: 28 + (existingRoster.length % 12),
    tier: tierLevel,
    tierId,
    tierLabel,
    isLowerTierPlayer: true,
    ratingSource: `${cfg.shortName} Youth`,
  };
}

/**
 * Transfers a player from their Tier 2 or Tier 3 club onto a Tier 1 buyer club:
 * - Removes the player from their Tier 2/3 club (auto-signing a youth replacement if squad drops below 18)
 * - Registers the player on `buyerTeamId` in Tier 1 (`draft.picks`, `contracts`, `customPlayers`, `transfers`)
 * - Updates club budgets and unlocks 100% scouting report for the buyer.
 */
export function transferLowerTierPlayerToTier1(
  league,
  playerId,
  buyerTeamId,
  fee = null,
  { now = new Date().toISOString(), contractYears = 4 } = {},
) {
  if (!league || !playerId || !buyerTeamId) {
    return { league, error: 'Ungültige Parameter für den Lower-Tier-Transfer.' };
  }

  const ensured = league?.lowerTiers?.tiers
    ? league
    : ensureLeagueTiers(league).league;
  const next = structuredClone(ensured);
  const currentDate = next.gameSession?.currentDate || next.currentDate || '';
  if (currentDate && !isTransferWindowOpen(currentDate)) {
    return {
      league,
      error: 'Das Transferfenster ist geschlossen. Unterliga-Transfers können nur im Sommer- (1. Juli–31. August) oder Winterfenster (1.–31. Januar) abgeschlossen werden.',
      windowClosed: true,
    };
  }
  const buyer = (next.teams ?? []).find((t) => t.id === buyerTeamId);
  if (!buyer) {
    return { league, error: 'Käufer-Verein in Tier 1 nicht gefunden.' };
  }

  let foundTierId = null;
  let foundTeam = null;
  let foundIndex = -1;
  let foundPlayer = null;

  for (const tierId of getActiveLowerTierIds(next)) {
    const tier = next.lowerTiers?.tiers?.[tierId];
    if (!tier) continue;
    for (const team of tier.teams ?? []) {
      const roster = tier.rosters?.[team.id] ?? [];
      const idx = roster.findIndex((p) => p.id === playerId);
      if (idx >= 0) {
        foundTierId = tierId;
        foundTeam = team;
        foundIndex = idx;
        foundPlayer = roster[idx];
        break;
      }
    }
    if (foundPlayer) break;
  }

  if (!foundPlayer || !foundTeam || !foundTierId) {
    return { league, error: 'Spieler wurde in keinem Tier-2- oder Tier-3-Verein gefunden.' };
  }

  const tierLevel = foundTierId === 'tier-3' ? 3 : 2;
  const computedLowerVal = calculatePlayerMarketValue({
    rating: foundPlayer.rating,
    position: foundPlayer.position,
    age: foundPlayer.age,
    potential: foundPlayer.potential,
    tier: tierLevel,
    tierId: foundTierId,
  });
  const computedTier1Val = calculatePlayerMarketValue({
    rating: foundPlayer.rating,
    position: foundPlayer.position,
    age: foundPlayer.age,
    potential: foundPlayer.potential,
    tier: 1,
    tierId: 'tier-1',
  });
  // Lower-tier talents should never cost more than their Tier 1 equivalent
  const cappedLowerVal = Math.min(computedLowerVal, computedTier1Val);
  const resolvedFee = fee === null || fee === undefined ? cappedLowerVal : Number(fee);

  if (!Number.isFinite(resolvedFee) || resolvedFee < 0) {
    return { league, error: 'Ungültige Ablösesumme für den Transfer.' };
  }
  const availableBudget = getAvailableTransferBudget(next, buyerTeamId, { excludePlayerId: playerId });
  if (Number.isFinite(buyer.budget) && (buyer.budget < resolvedFee || availableBudget < resolvedFee)) {
    return {
      league,
      error: `Verfügbares Budget von ${buyer.name} (${availableBudget} Mio. €; gesamt ${buyer.budget} Mio. €) reicht nicht für ${resolvedFee} Mio. € Ablöse.`,
    };
  }
  const squadGuard = checkTransferSquadGuardrails(next, null, buyerTeamId);
  if (!squadGuard.ok) {
    return { league, error: squadGuard.error };
  }

  // 1. Remove player from lower-tier club roster
  const sellerRoster = next.lowerTiers.tiers[foundTierId].rosters[foundTeam.id];
  sellerRoster.splice(foundIndex, 1);

  // Auto-sign youth replacement if seller squad drops below 18
  let replacementYouth = null;
  if (sellerRoster.length < 18) {
    replacementYouth = createYouthReplacementForClub(
      foundTeam,
      foundTierId,
      foundPlayer.position,
      sellerRoster,
      next.season || '2026/27',
    );
    sellerRoster.push(replacementYouth);
  }

  // 2. Update budgets
  if (Number.isFinite(buyer.budget)) {
    buyer.budget = Number((buyer.budget - resolvedFee).toFixed(1));
  }
  if (Number.isFinite(foundTeam.budget)) {
    foundTeam.budget = Number((foundTeam.budget + resolvedFee).toFixed(1));
  }

  // 3. Register player onto buyerTeamId in Tier 1
  const transferredPlayer = {
    ...foundPlayer,
    club: buyer.name,
    teamId: buyer.id,
    tier: 1,
    tierId: 'tier-1',
    tierLabel: 'Tier 1 · Super League',
    isLowerTierPlayer: false,
    boughtFromTierId: foundTierId,
    boughtFromClub: foundTeam.name,
  };

  next.draft ??= { order: [], picks: [] };
  next.draft.picks ??= [];
  const existingPickIdx = next.draft.picks.findIndex((p) => p.playerId === foundPlayer.id);
  const newPick = {
    playerId: foundPlayer.id,
    playerName: foundPlayer.name,
    position: normalizeCanonicalPosition(foundPlayer.position || 'CM'),
    rating: Number(foundPlayer.rating) || 74,
    age: Number(foundPlayer.age) || 22,
    potential: Number(foundPlayer.potential) || Number(foundPlayer.rating) || 74,
    nationality: foundPlayer.nationality || 'Europa',
    club: buyer.name,
    teamId: buyer.id,
    teamName: buyer.name,
    managerName: buyer.managerName || buyer.name,
    number: next.draft.picks.length + 1,
    round: 0,
    boughtFromLowerTier: foundTierId,
    at: now,
  };
  if (existingPickIdx >= 0) {
    next.draft.picks[existingPickIdx] = newPick;
  } else {
    next.draft.picks.push(newPick);
  }

  // Persist player profile on league so it survives save/reload in Tier 1 player pools
  next.customPlayers ??= [];
  const customIdx = next.customPlayers.findIndex((p) => p.id === transferredPlayer.id);
  if (customIdx >= 0) next.customPlayers[customIdx] = transferredPlayer;
  else next.customPlayers.push(transferredPlayer);

  // Contract, dynamics, morale & buyer-scoped 100% Scouting unlock (ZERO cross-manager global leak!)
  const currentYear = Number(String(next.currentDate || '2026-08-01').slice(0, 4)) || 2026;
  const years = Math.max(1, Math.min(5, Number(contractYears) || 4));
  const salary = Math.max(0.8, Number((resolvedFee * 0.09).toFixed(1)));
  const releaseClause = Math.max(resolvedFee + 5, Math.round(resolvedFee * 1.5));
  ensurePostTransferContractAndDynamics(next, {
    playerId: foundPlayer.id,
    buyerTeamId: buyer.id,
    fee: resolvedFee,
    salary,
    contractYears: years,
    releaseClause,
    now,
    morale: 84,
    deductWageBudget: true,
  });

  next.scouting ??= { reports: {}, shortlist: [] };
  next.scouting.reports ??= {};
  const scoutEntry = {
    playerId: foundPlayer.id,
    teamId: buyer.id,
    level: 2,
    progress: 100,
    updatedAt: now,
  };
  next.scouting.reports[`${buyer.id}:${foundPlayer.id}`] = scoutEntry;

  next.transfers ??= [];
  const transferId = `lower-tier-${foundTierId}-${foundPlayer.id}-${Date.now()}`;
  const transfer = {
    id: transferId,
    callId: transferId,
    channel: 'lower_tier',
    playerId: foundPlayer.id,
    playerName: foundPlayer.name,
    position: foundPlayer.position || 'CM',
    rating: Number(foundPlayer.rating) || 74,
    sellerTeamId: foundTeam.id,
    sellerTeamName: `${foundTeam.name} (${tierLevel === 2 ? 'Tier 2' : 'Tier 3'})`,
    buyerTeamId: buyer.id,
    buyerTeamName: buyer.name,
    fee: resolvedFee,
    salary,
    contractYears: years,
    fromTierId: foundTierId,
    reason: `Scouting-Transfer aus ${tierLevel === 2 ? 'Tier 2' : 'Tier 3'} · Vertrag bis ${currentYear + years}`,
    signedAt: now,
    signatures: [
      {
        managerTeamId: buyer.id,
        managerName: buyer.managerName || buyer.name,
        signedAt: now,
      },
    ],
    at: now,
  };
  next.transfers.push(transfer);

  const dateIso = String(next.currentDate || now).slice(0, 10);
  next.news ??= [];
  next.news.unshift({
    id: `news-lt-${transferId}`,
    date: dateIso,
    category: 'transfer',
    headline: `Unterliga-Deal perfekt: ${foundPlayer.name} wechselt für ${resolvedFee.toFixed(1)} Mio. EUR zu ${buyer.name}`,
    body: `${buyer.name} verpflichtet ${foundPlayer.name} (${foundPlayer.position || 'CM'}) von ${foundTeam.name} (${tierLevel === 2 ? 'Tier 2' : 'Tier 3'}) für ${resolvedFee.toFixed(1)} Mio. EUR.`,
    at: now,
  });

  if (buyer.managerType === 'human') {
    pushUnifiedTransferInboxMessage(next, {
      id: `inbox-lt-buyer-${transferId}`,
      category: 'TRANSFER',
      recipientTeamId: buyer.id,
      senderTeamId: foundTeam.id,
      senderName: foundTeam.name,
      title: `Unterliga-Transfer perfekt: ${foundPlayer.name} unterschreibt bei ${buyer.name}`,
      body: `${foundPlayer.name} wechselt für ${resolvedFee.toFixed(1)} Mio. EUR von ${foundTeam.name} (${tierLevel === 2 ? 'Tier 2' : 'Tier 3'}) in deinen Kader (${salary.toFixed(1)} Mio. EUR/J., bis ${currentYear + years}).`,
      resolved: true,
      status: 'COMPLETED',
      metadata: { playerId: foundPlayer.id, playerName: foundPlayer.name, buyerTeamId: buyer.id, sellerTeamId: foundTeam.id, fee: resolvedFee, channel: 'lower_tier' },
      createdAt: now,
    });
  }

  cancelCompetingNegotiationsForPlayerMutable(next, foundPlayer.id, buyer.id, {
    now,
    winningChannel: 'lower_tier',
    winningId: transferId,
  });

  return {
    league: next,
    transfer,
    player: transferredPlayer,
    sellerTeam: foundTeam,
    buyerTeam: buyer,
    fee: resolvedFee,
    replacementYouth,
  };
}
