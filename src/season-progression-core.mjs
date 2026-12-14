import { buildSchedule, getTopAssisters, getTopRatedPlayers, getTopScorers } from './calendar-core.mjs';
import { getNextKnockoutRoundKey } from './knockout-core.mjs';
import { appendNewsEvent } from './news-core.mjs';
import { autoFillStartingEleven } from './squad-core.mjs';
import { calculatePlayerMarketValue, normalizeCanonicalPosition, rankTeamsFromResults } from './transfer-core.mjs';
import {
  createSeededRng,
  developPlayerForNewSeason,
  getLowerTierValueMultiplier,
  hashOpenFootballSeed,
  isHistoricGoatSeason,
  normalizeTierLevel,
} from './open-football-sim.mjs';

export {
  developPlayerForNewSeason,
  getLowerTierValueMultiplier,
  isHistoricGoatSeason,
  normalizeTierLevel,
};
import { classifyPositionRole } from './pes-core.mjs';
import {
  buildTierSchedule,
  getActiveLowerTierIds,
  LOWER_TIER_IDS,
  LOWER_TIER_SQUAD_SIZE,
  resolveSeasonPromotionRelegation,
} from './tiers-core.mjs';

const MIN_PLAYABLE_SQUAD_SIZE = 14;

const YOUTH_FIRST_NAMES = [
  'Matteo', 'Lukas', 'Kilian', 'Enzo', 'Thiago', 'Noah', 'Lamine', 'Kenan',
  'Arda', 'Xavi', 'Gabriel', 'Santi', 'Diogo', 'Gonçalo', 'Mikel', 'Jorrel',
  'Warren', 'Désiré', 'Nico', 'Aleksandar', 'Benjamin', 'Rayan', 'Leny', 'Pau',
  'Kobbie', 'Ethan', 'Samu', 'Vitor', 'Rodrigo', 'Valentin', 'Claudio', 'Franco',
  'Luka', 'Martin', 'Oscar', 'Rafael', 'Julian', 'Elias', 'Hugo', 'Leo',
];

const YOUTH_LAST_NAMES = [
  'Brenner', 'Moreira', 'Velázquez', 'Lindqvist', 'Kovač', 'Dubois', 'Santana', 'De Vries',
  'Almeida', 'Bianchi', 'Ribeiro', 'van den Berg', 'Hofer', 'Steiner', 'Yılmaz', 'Fernández',
  'Mastantuono', 'Echeverri', 'Quenda', 'Nwaneri', 'Baturina', 'Vušković', 'Bergvall', 'Ouédraogo',
  'Wanner', 'Bischof', 'Mora', 'Bouaddi', 'Doué', 'Hato', 'Moscardo', 'Silva',
];

const YOUTH_NATIONS = [
  { code: 'DE', label: 'Deutschland' },
  { code: 'AT', label: 'Österreich' },
  { code: 'ES', label: 'Spanien' },
  { code: 'FR', label: 'Frankreich' },
  { code: 'BR', label: 'Brasilien' },
  { code: 'AR', label: 'Argentinien' },
  { code: 'PT', label: 'Portugal' },
  { code: 'NL', label: 'Niederlande' },
  { code: 'EN', label: 'England' },
  { code: 'IT', label: 'Italien' },
  { code: 'HR', label: 'Kroatien' },
  { code: 'TR', label: 'Türkei' },
];

const YOUTH_POSITIONS = ['GK', 'CB', 'CB', 'LB', 'RB', 'DM', 'CM', 'CM', 'LW', 'RW', 'ST', 'ST'];

const YOUTH_ARCHETYPES = {
  GK: ['Mitspielender Torwart', 'Reflex-Wunderkind'],
  CB: ['Ballspielender IV', 'Athletischer Abwehrchef'],
  LB: ['Moderner Schienenspieler', 'Offensiver Außenverteidiger'],
  RB: ['Dynamischer Rechtsverteidiger', 'Inverser Außenverteidiger'],
  DM: ['Regista-Talent', 'Zweikampf-Anker'],
  CM: ['Box-to-Box Motor', 'Kreativer Achter'],
  LW: ['Inverser Edeltechniker', 'Explosiver Flügelstürmer'],
  RW: ['Tempo-Dribbler', 'Kreativer Rechtsaußen'],
  ST: ['Knipser-Wunderkind', 'Kompletter Mittelstürmer'],
};

function clampRating(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 70;
  return Math.max(45, Math.min(99, Math.round(num)));
}

export function parseSeasonYears(seasonLabel = '2026/27') {
  const raw = String(seasonLabel || '2026/27').trim();
  const match = raw.match(/(\d{4})/);
  const startYear = match ? Number(match[1]) : 2026;
  const endYear = startYear + 1;
  return { startYear, endYear };
}

export function formatSeasonLabel(startYear) {
  const sy = Number(startYear) || 2026;
  const eyShort = String((sy + 1) % 100).padStart(2, '0');
  return `${sy}/${eyShort}`;
}

export function getNextSeasonLabel(seasonLabel = '2026/27') {
  const { startYear } = parseSeasonYears(seasonLabel);
  return formatSeasonLabel(startYear + 1);
}

/**
 * Returns true only after the top division, knockout phase, lower-tier seasons,
 * and both promotion playoffs have all been completed.
 */
export function isSeasonReadyForRollover(league) {
  if (!league || !Array.isArray(league.schedule) || league.schedule.length === 0) {
    return false;
  }
  if (!league.schedule.every((fixture) => fixture.status === 'completed')) return false;

  const teamCount = league.teams?.length ?? 0;
  if (teamCount >= 8) {
    const knockout = league.knockout;
    const finalMatches = knockout?.rounds?.final;
    const requiredRoundKeys = teamCount >= 24
      ? ['playoffs', 'r16', 'qf', 'sf', 'final']
      : teamCount >= 16
        ? ['r16', 'qf', 'sf', 'final']
        : ['qf', 'sf', 'final'];
    const allRounds = requiredRoundKeys.flatMap((key) => knockout?.rounds?.[key] ?? []);
    if (!knockout?.champion?.teamId || !Array.isArray(finalMatches) || finalMatches.length === 0) return false;
    if (allRounds.length === 0 || allRounds.some((match) => match.status !== 'completed') || getNextKnockoutRoundKey(knockout)) return false;
  }

  for (const tierId of getActiveLowerTierIds(league)) {
    const tier = league.lowerTiers?.tiers?.[tierId];
    if (!Array.isArray(tier?.schedule) || tier.schedule.length === 0) return false;
    if (!tier.schedule.every((fixture) => fixture.status === 'completed')) return false;
    if (!tier.promotionPlayoffs?.completed || tier.promotionPlayoffs.final?.status !== 'completed') return false;
  }

  return true;
}

function calculateTeamPrizeMoney(rank, totalTeams, knockout) {
  // Base Super League table merit payout (12.0M .. 45.0M €)
  const clampedRank = Math.max(1, Math.min(totalTeams || 30, Number(rank) || 30));
  let tablePrize = 12;
  if (clampedRank === 1) tablePrize = 45;
  else if (clampedRank === 2) tablePrize = 40;
  else if (clampedRank === 3) tablePrize = 37;
  else if (clampedRank === 4) tablePrize = 35;
  else if (clampedRank <= 8) tablePrize = 34 - (clampedRank - 5) * 1.2;
  else if (clampedRank <= 16) tablePrize = 27 - (clampedRank - 9) * 0.8;
  else if (clampedRank <= 24) tablePrize = 20 - (clampedRank - 17) * 0.5;
  else tablePrize = 15 - (clampedRank - 25) * 0.5;

  return Number(tablePrize.toFixed(1));
}

function collectKnockoutBonuses(knockout) {
  const bonuses = new Map();
  if (!knockout) return bonuses;
  const addBonus = (teamId, amount) => {
    if (!teamId) return;
    bonuses.set(teamId, Number(((bonuses.get(teamId) || 0) + amount).toFixed(1)));
  };

  for (const m of knockout.rounds?.sf ?? []) {
    if (m.home?.teamId) addBonus(m.home.teamId, 4);
    if (m.away?.teamId) addBonus(m.away.teamId, 4);
  }
  if (knockout.champion?.runnerUpTeamId) {
    addBonus(knockout.champion.runnerUpTeamId, 6);
  }
  if (knockout.champion?.teamId) {
    addBonus(knockout.champion.teamId, 14);
  }
  return bonuses;
}

/**
 * Open-Football PowerCurve off-season player progression & aging curve.
 * Delegates to `developPlayerForNewSeason` with asymptotic top-end damping,
 * generational 99 OVR GOAT gate, and flatter Tier 2/3 progression curves.
 */
export function evolvePlayerForNextSeason(player, seasonStat, rng, options = {}) {
  const opts = typeof options === 'object' && options !== null ? options : {};
  return developPlayerForNewSeason(player, seasonStat, {
    ...opts,
    rng: typeof rng === 'function' ? rng : opts.rng,
  });
}

function getPlayerEvolutionRng(seasonLabel, playerId, seed = '') {
  return createSeededRng(`evo|${seasonLabel || '2026/27'}|${playerId}|${seed}`);
}

function calcTopElevenAvgOvr(ratings = []) {
  if (!Array.isArray(ratings) || ratings.length === 0) return 75;
  const sorted = [...ratings].sort((a, b) => b - a);
  const slice = sorted.slice(0, Math.min(11, sorted.length));
  const sum = slice.reduce((acc, val) => acc + (Number(val) || 75), 0);
  return Number((sum / slice.length).toFixed(2));
}

/**
 * Pure, deterministic end-of-season development & team-improvement preview.
 * Used by Season Recap awards (Most Improved Player & Most Improved Team) before
 * `advanceToNextSeason` executes, and matches the exact deltas applied on rollover.
 */
export function computeSeasonDevelopmentPreview(league, players = [], { seed = '' } = {}) {
  const prevSeasonLabel = league?.season || '2026/27';
  const nextSeasonLabel = getNextSeasonLabel(prevSeasonLabel);
  const teams = Array.isArray(league?.teams) ? league.teams : [];
  const teamsMap = new Map(teams.map((t) => [t.id, t]));
  const picks = Array.isArray(league?.draft?.picks) ? league.draft.picks : [];
  const pickByPlayerId = new Map(picks.map((p) => [p.playerId, p]));
  const playersById = new Map((Array.isArray(players) ? players : []).map((p) => [p.id, p]));
  const playerStats = league?.playerStats || {};

  const seenIds = new Set();
  const playerDeltas = [];
  const playerDeltaById = {};

  // Track old & new top-11 ratings per Tier 1 team
  const teamOldRatings = new Map(teams.map((t) => [t.id, []]));
  const teamNewRatings = new Map(teams.map((t) => [t.id, []]));

  const evaluateCandidate = (rawPlayer, teamId, teamName, tierLevel, statOverride = null) => {
    const pid = String(rawPlayer?.id || rawPlayer?.playerId || '');
    if (!pid || seenIds.has(pid)) return;
    seenIds.add(pid);

    const stat = statOverride || playerStats[pid] || null;
    const rng = getPlayerEvolutionRng(prevSeasonLabel, pid, seed);
    const evo = evolvePlayerForNextSeason(rawPlayer, stat, rng, { tier: tierLevel });

    const entry = {
      playerId: pid,
      playerName: rawPlayer.name || rawPlayer.playerName || pid,
      teamId: teamId || null,
      teamName: teamName || rawPlayer.club || 'Vereinslos',
      position: rawPlayer.position || 'CM',
      age: evo.prevAge,
      nextAge: evo.nextAge,
      oldRating: evo.prevRating,
      newRating: evo.nextRating,
      ratingDelta: evo.ratingDelta,
      lastSeasonDelta: evo.ratingDelta,
      potential: evo.potential,
      tier: evo.tier,
      matches: Number(stat?.matches ?? stat?.appearances ?? 0),
      goals: Number(stat?.goals ?? 0),
      assists: Number(stat?.assists ?? 0),
      cleanSheets: Number(stat?.cleanSheets ?? 0),
      averageRating: Number(stat?.averageRating ?? stat?.avgRating ?? 0),
      isBreakout: evo.ratingDelta >= 2,
      goatQualified: Boolean(evo.goatQualified),
      shouldRetire: Boolean(evo.shouldRetire),
    };

    playerDeltas.push(entry);
    playerDeltaById[pid] = entry;

    if (tierLevel === 1 && teamId && teamOldRatings.has(teamId)) {
      teamOldRatings.get(teamId).push(evo.prevRating);
      if (!evo.shouldRetire) {
        teamNewRatings.get(teamId).push(evo.nextRating);
      }
    }
  };

  // 1. Evaluate all drafted Tier 1 roster players first
  for (const pick of picks) {
    const full = playersById.get(pick.playerId);
    const team = teamsMap.get(pick.teamId);
    const merged = full
      ? {
        ...full,
        rating: Number(full.rating ?? pick.rating ?? 75),
        age: Number(full.age ?? pick.age ?? 25),
        position: full.position || pick.position || 'CM',
      }
      : {
        id: pick.playerId,
        name: pick.playerName || pick.name || pick.playerId,
        position: pick.position || 'CM',
        rating: Number(pick.rating ?? 75),
        age: Number(pick.age ?? 25),
        club: pick.teamName || team?.name || '',
      };
    evaluateCandidate(merged, pick.teamId, team?.name || pick.teamName || '', 1);
  }

  // 2. Evaluate remaining pool players (free agents / un-drafted)
  for (const rawPlayer of (Array.isArray(players) ? players : [])) {
    if (!rawPlayer?.id || seenIds.has(rawPlayer.id)) continue;
    const ownerPick = pickByPlayerId.get(rawPlayer.id);
    const tierLevel = ownerPick ? 1 : normalizeTierLevel(rawPlayer);
    evaluateCandidate(
      rawPlayer,
      ownerPick?.teamId || rawPlayer.teamId || null,
      ownerPick?.teamName || rawPlayer.club || 'Vereinslos',
      tierLevel,
    );
  }

  // 3. Evaluate active Lower-Tier (Tier 2 & Tier 3) players if present
  for (const tierId of getActiveLowerTierIds(league)) {
    const tierObj = league?.lowerTiers?.tiers?.[tierId];
    if (!tierObj) continue;
    const tierLevel = normalizeTierLevel(tierId);
    for (const club of tierObj.teams ?? []) {
      const roster = tierObj.rosters?.[club.id] ?? [];
      for (const rawP of roster) {
        const lowerStat = tierObj.playerStats?.[rawP.id] || null;
        evaluateCandidate(rawP, club.id, club.name, tierLevel, lowerStat);
      }
    }
  }

  playerDeltas.sort((a, b) => (
    b.ratingDelta - a.ratingDelta
    || b.averageRating - a.averageRating
    || (b.goals + b.assists) - (a.goals + a.assists)
    || a.age - b.age
    || b.newRating - a.newRating
  ));

  // Compute Tier 1 team expected rank (by pre-evolution starting-XI OVR) vs actual standings rank
  const standings = rankTeamsFromResults(teams, league?.matchHistory ?? []);
  const standingByTeamId = new Map(standings.map((row) => [row.teamId, row]));

  const oldOvrEntries = teams.map((team) => ({
    teamId: team.id,
    oldAvgOvr: calcTopElevenAvgOvr(teamOldRatings.get(team.id)),
    newAvgOvr: calcTopElevenAvgOvr(teamNewRatings.get(team.id)),
  }));
  const sortedByPreseasonOvr = [...oldOvrEntries].sort(
    (a, b) => b.oldAvgOvr - a.oldAvgOvr || a.teamId.localeCompare(b.teamId),
  );
  const expectedRankByTeamId = new Map(sortedByPreseasonOvr.map((entry, idx) => [entry.teamId, idx + 1]));
  const ovrByTeamId = new Map(oldOvrEntries.map((entry) => [entry.teamId, entry]));

  const teamDeltas = teams.map((team, idx) => {
    const standing = standingByTeamId.get(team.id);
    const ovrInfo = ovrByTeamId.get(team.id) || { oldAvgOvr: 75, newAvgOvr: 75 };
    const actualRank = standing?.rank || (idx + 1);
    const expectedRank = expectedRankByTeamId.get(team.id) || (idx + 1);
    const previousSeasonRank = Number.isFinite(Number(team.lastSeasonRank))
      ? Number(team.lastSeasonRank)
      : expectedRank;
    const rankDelta = expectedRank - actualRank;
    const seasonToSeasonRankDelta = previousSeasonRank - actualRank;
    const ovrDelta = Number((ovrInfo.newAvgOvr - ovrInfo.oldAvgOvr).toFixed(2));
    const improvementScore = Number((
      rankDelta * 1.4
      + ovrDelta * 3.0
      + (seasonToSeasonRankDelta !== rankDelta ? seasonToSeasonRankDelta * 0.4 : 0)
    ).toFixed(2));

    return {
      teamId: team.id,
      teamName: team.name,
      managerName: team.managerName || team.name,
      actualRank,
      expectedRank,
      previousSeasonRank,
      rankDelta,
      seasonToSeasonRankDelta,
      oldAvgOvr: ovrInfo.oldAvgOvr,
      newAvgOvr: ovrInfo.newAvgOvr,
      ovrDelta,
      points: standing?.points ?? 0,
      goalDifference: standing?.goalDifference ?? 0,
      improvementScore,
    };
  });

  teamDeltas.sort((a, b) => (
    b.improvementScore - a.improvementScore
    || b.rankDelta - a.rankDelta
    || b.ovrDelta - a.ovrDelta
    || b.points - a.points
    || b.goalDifference - a.goalDifference
  ));

  const teamDeltaById = Object.fromEntries(teamDeltas.map((td) => [td.teamId, td]));

  // Select Most Improved Player (prefer active Tier 1 players who played meaningful minutes)
  const tier1Active = playerDeltas.filter((p) => p.tier === 1 && p.teamId && !p.shouldRetire);
  const playedCandidates = tier1Active.filter((p) => p.matches >= 8);
  const mipPool = playedCandidates.length > 0
    ? playedCandidates
    : tier1Active.length > 0
      ? tier1Active
      : playerDeltas.filter((p) => !p.shouldRetire);

  const mostImprovedPlayer = mipPool.length > 0
    ? [...mipPool].sort((a, b) => {
      const scoreA = a.ratingDelta * 10 + Math.max(0, a.averageRating - 6.5) * 4 + (a.goals + a.assists) * 0.25 + (a.age <= 23 ? 1.5 : 0);
      const scoreB = b.ratingDelta * 10 + Math.max(0, b.averageRating - 6.5) * 4 + (b.goals + b.assists) * 0.25 + (b.age <= 23 ? 1.5 : 0);
      return b.ratingDelta - a.ratingDelta || scoreB - scoreA || b.averageRating - a.averageRating;
    })[0]
    : null;

  const mostImprovedTeam = teamDeltas[0] || null;

  return {
    season: prevSeasonLabel,
    nextSeason: nextSeasonLabel,
    playerDeltas,
    playerDeltaById,
    teamDeltas,
    teamDeltaById,
    mostImprovedPlayer,
    mostImprovedTeam,
  };
}

/**
 * Generates an Open-Football Youth Intake / Regen class of 18–24 U17–U19 prospects.
 */
export function generateSeasonYouthIntake(seasonLabel, { seed = '', existingIds = new Set(), count = null } = {}) {
  const rng = createSeededRng(`youth-intake|${seasonLabel}|${seed}`);
  const targetCount = count !== null
    ? Math.max(1, Number(count))
    : 18 + Math.floor(rng() * 7); // 18..24

  const usedIds = new Set(existingIds);
  const seasonSlug = String(seasonLabel || '2027-28').replace(/[^a-z0-9]/gi, '').toLowerCase();
  const intake = [];
  let attempt = 0;

  while (intake.length < targetCount && attempt < targetCount * 6) {
    attempt += 1;
    const id = `regen-${seasonSlug}-${attempt}`;
    if (usedIds.has(id)) continue;
    usedIds.add(id);

    const first = YOUTH_FIRST_NAMES[Math.floor(rng() * YOUTH_FIRST_NAMES.length)];
    const last = YOUTH_LAST_NAMES[Math.floor(rng() * YOUTH_LAST_NAMES.length)];
    const nat = YOUTH_NATIONS[Math.floor(rng() * YOUTH_NATIONS.length)];
    // Guarantee balanced position distribution across the class
    const position = attempt <= YOUTH_POSITIONS.length
      ? YOUTH_POSITIONS[attempt - 1]
      : YOUTH_POSITIONS[Math.floor(rng() * YOUTH_POSITIONS.length)];
    const age = 17 + Math.floor(rng() * 3); // 17..19 (U17–U19)

    const isGenerational = rng() < 0.14;
    const rating = isGenerational
      ? 74 + Math.floor(rng() * 6) // 74..79
      : 66 + Math.floor(rng() * 10); // 66..75
    const potential = isGenerational
      ? 90 + Math.floor(rng() * 6) // 90..95
      : Math.max(rating + 8, 81 + Math.floor(rng() * 10)); // 81..90

    const styles = YOUTH_ARCHETYPES[position] || YOUTH_ARCHETYPES.CM;
    const playingStyle = styles[Math.floor(rng() * styles.length)];
    const talentTier = potential >= 90 ? 'Wunderkind' : potential >= 86 ? 'Top-Talent' : 'Rohdiamant';

    intake.push({
      id,
      name: `${first} ${last}`,
      club: 'Free Agent · Youth Academy',
      originClub: `${nat.label} U19 (${nat.code})`,
      nationality: nat.label,
      nationalityFlag: nat.code,
      position,
      age,
      baseAge: age,
      rating,
      baseRating: rating,
      potential,
      playingStyle,
      talentTier,
      intakeSeason: seasonLabel,
      isGeneratedTalent: true,
      ratingSource: 'Open-Football Youth Intake',
    });
  }

  return intake;
}

function createAcademyPromotionReplacement(team, retiredPosition, seasonLabel, index, rng, existingIds) {
  const pos = normalizeCanonicalPosition(retiredPosition || 'CM');
  const first = YOUTH_FIRST_NAMES[Math.floor(rng() * YOUTH_FIRST_NAMES.length)];
  const last = YOUTH_LAST_NAMES[Math.floor(rng() * YOUTH_LAST_NAMES.length)];
  const nat = YOUTH_NATIONS[Math.floor(rng() * YOUTH_NATIONS.length)];
  const seasonSlug = String(seasonLabel).replace(/[^a-z0-9]/gi, '').toLowerCase();
  let id = `academy-${team.id}-${seasonSlug}-${index}`;
  let suffix = 1;
  while (existingIds.has(id)) {
    suffix += 1;
    id = `academy-${team.id}-${seasonSlug}-${index}-${suffix}`;
  }
  existingIds.add(id);

  const age = 17 + Math.floor(rng() * 2); // 17..18
  const rating = 69 + Math.floor(rng() * 7); // 69..75
  const potential = 83 + Math.floor(rng() * 9); // 83..91
  const styles = YOUTH_ARCHETYPES[pos] || YOUTH_ARCHETYPES.CM;

  return {
    id,
    name: `${first} ${last}`,
    club: team.name,
    originClub: `${team.name} U19`,
    nationality: nat.label,
    nationalityFlag: nat.code,
    position: pos,
    age,
    baseAge: age,
    rating,
    baseRating: rating,
    potential,
    playingStyle: styles[0],
    talentTier: potential >= 88 ? 'Top-Talent' : 'Rohdiamant',
    intakeSeason: seasonLabel,
    isGeneratedTalent: true,
    ratingSource: 'Academy Promotion',
  };
}

/**
 * Advances the Online Career from the completed season into the next season:
 * 1. Validates host permission & completed regular season.
 * 2. Auto-completes Knockout Bracket if not yet simulated so KO champion is preserved.
 * 3. Archives season into `league.seasonHistory` (Hall of Fame).
 * 4. Distributes Super League & Knockout prize money into `team.budget`.
 * 5. Ages & evolves all players (+1 year, U23 growth, prime form, veteran decline, 36+ retirements + academy cover).
 * 6. Decrements contract years, releases expired contracts to Free Agency (with <14 emergency 1-year extension).
 * 7. Generates 18–24 new U17–U19 Youth Intake regens into `players`.
 * 8. Increments `league.season` (`2026/27` -> `2027/28`), sets `currentDate` to `YYYY-07-01`, builds fresh 58-round schedule (`YYYY-08-01`), and resets seasonal trackers.
 */
export function advanceToNextSeason(league, players = [], { isHost = true, seed = '', now = new Date().toISOString() } = {}) {
  if (!isHost) {
    return {
      league,
      players,
      error: 'Nur der Liga-Host darf die nächste Saison starten.',
    };
  }
  if (!isSeasonReadyForRollover(league)) {
    return {
      league,
      players,
      error: 'Saisonwechsel gesperrt: Beende zuerst alle Ligaspiele, die K.-o.-Phase sowie die Aufstiegsspiele in Tier 2 und Tier 3.',
    };
  }

  let nextLeague = structuredClone(league);
  const workingPlayers = Array.isArray(players) ? structuredClone(players) : [];

  const prevSeasonLabel = nextLeague.season || '2026/27';
  const { startYear: prevStartYear } = parseSeasonYears(prevSeasonLabel);
  const nextStartYear = prevStartYear + 1;
  const nextSeasonLabel = formatSeasonLabel(nextStartYear);
  const rng = createSeededRng(`rollover|${prevSeasonLabel}->${nextSeasonLabel}|${seed}`);

  const standings = rankTeamsFromResults(nextLeague.teams ?? [], nextLeague.matchHistory ?? []);
  const promotionRelegation = resolveSeasonPromotionRelegation(nextLeague);

  const teamsMap = new Map((nextLeague.teams ?? []).map((t) => [t.id, t]));
  const leagueChampRow = standings[0] || null;
  const koChampion = nextLeague.knockout?.champion
    ? { ...nextLeague.knockout.champion }
    : (leagueChampRow
      ? {
        teamId: leagueChampRow.teamId,
        teamName: leagueChampRow.teamName,
        seed: 1,
        runnerUpTeamId: standings[1]?.teamId || null,
        runnerUpTeamName: standings[1]?.teamName || null,
      }
      : null);

  const topScorers = getTopScorers(nextLeague, 5);
  const topAssisters = getTopAssisters(nextLeague, 5);
  const topRated = getTopRatedPlayers(nextLeague, 5, 1);
  const devPreview = computeSeasonDevelopmentPreview(nextLeague, workingPlayers, { seed });

  // 2. Archive completed season into Hall of Fame (`league.seasonHistory`)
  const archiveEntry = {
    season: prevSeasonLabel,
    leagueChampion: leagueChampRow
      ? {
        teamId: leagueChampRow.teamId,
        teamName: leagueChampRow.teamName,
        managerName: leagueChampRow.managerName,
        points: leagueChampRow.points,
        wins: leagueChampRow.wins,
        draws: leagueChampRow.draws,
        losses: leagueChampRow.losses,
        goalsFor: leagueChampRow.goalsFor,
        goalsAgainst: leagueChampRow.goalsAgainst,
        goalDifference: leagueChampRow.goalDifference,
      }
      : null,
    knockoutChampion: koChampion,
    topScorer: topScorers[0]
      ? {
        playerId: topScorers[0].playerId,
        playerName: topScorers[0].playerName,
        teamId: topScorers[0].teamId,
        teamName: teamsMap.get(topScorers[0].teamId)?.name || '',
        goals: topScorers[0].goals,
        assists: topScorers[0].assists,
        matches: topScorers[0].matches,
        averageRating: topScorers[0].averageRating,
      }
      : null,
    topAssister: topAssisters[0]
      ? {
        playerId: topAssisters[0].playerId,
        playerName: topAssisters[0].playerName,
        teamId: topAssisters[0].teamId,
        teamName: teamsMap.get(topAssisters[0].teamId)?.name || '',
        assists: topAssisters[0].assists,
        goals: topAssisters[0].goals,
        matches: topAssisters[0].matches,
        averageRating: topAssisters[0].averageRating,
      }
      : null,
    bestPlayer: topRated[0]
      ? {
        playerId: topRated[0].playerId,
        playerName: topRated[0].playerName,
        teamId: topRated[0].teamId,
        teamName: teamsMap.get(topRated[0].teamId)?.name || '',
        averageRating: topRated[0].averageRating,
      }
      : null,
    mostImprovedPlayer: devPreview.mostImprovedPlayer
      ? { ...devPreview.mostImprovedPlayer }
      : null,
    mostImprovedTeam: devPreview.mostImprovedTeam
      ? { ...devPreview.mostImprovedTeam }
      : null,
    standingsTop4: standings.slice(0, 4).map((row) => ({
      rank: row.rank,
      teamId: row.teamId,
      teamName: row.teamName,
      managerName: row.managerName,
      points: row.points,
      goalDifference: row.goalDifference,
      goalsFor: row.goalsFor,
      goalsAgainst: row.goalsAgainst,
    })),
    promotionRelegation: {
      tier1Relegated: promotionRelegation.tier1Relegated,
      tier2Promoted: promotionRelegation.tier2Promoted,
      tier2Relegated: promotionRelegation.tier2Relegated,
      tier3Promoted: promotionRelegation.tier3Promoted,
      tier3RelegationZone: promotionRelegation.tier3RelegationZone,
      tier2PlayoffWinner: promotionRelegation.tier2PlayoffWinner,
      tier3PlayoffWinner: promotionRelegation.tier3PlayoffWinner,
      reassignedHumanManagers: [],
    },
    completedAt: now,
  };

  // Ensure Ballon d'Or in seasonHistory matches trophyCabinet when already awarded for this season
  const existingBallon = (nextLeague.trophyCabinet ?? []).find(
    (t) => t?.type === 'ballon-dor' && String(t?.season || '') === String(prevSeasonLabel),
  );
  if (existingBallon) {
    archiveEntry.ballonDor = {
      playerId: existingBallon.winnerPlayerId || existingBallon.playerId || archiveEntry.bestPlayer?.playerId || '',
      playerName: existingBallon.winnerPlayerName || existingBallon.playerName || archiveEntry.bestPlayer?.playerName || '',
      teamId: existingBallon.winnerTeamId || existingBallon.teamId || archiveEntry.bestPlayer?.teamId || '',
      teamName: existingBallon.winnerTeamName || existingBallon.teamName || archiveEntry.bestPlayer?.teamName || '',
      averageRating: archiveEntry.bestPlayer?.averageRating || 0,
    };
  } else if (archiveEntry.bestPlayer) {
    archiveEntry.ballonDor = { ...archiveEntry.bestPlayer };
  }

  nextLeague.seasonHistory = [...(nextLeague.seasonHistory ?? []), archiveEntry];

  // 3. Distribute Super League & Knockout Prize Money & Persist Per-Team Season Deltas
  const koBonuses = collectKnockoutBonuses(nextLeague.knockout);
  const rankByTeam = new Map(standings.map((r) => [r.teamId, r.rank]));
  const prizeDistribution = [];
  let prizeMoneyTotal = 0;

  for (const team of nextLeague.teams ?? []) {
    const rank = rankByTeam.get(team.id) || (nextLeague.teams?.length || 30);
    const teamDelta = devPreview.teamDeltaById[team.id] || null;
    if (teamDelta) {
      team.lastSeasonOvrDelta = teamDelta.ovrDelta;
      team.lastSeasonRankDelta = teamDelta.rankDelta;
      team.lastSeasonRank = teamDelta.actualRank;
      team.lastSeasonExpectedRank = teamDelta.expectedRank;
    }
    const leaguePrize = calculateTeamPrizeMoney(rank, nextLeague.teams.length, nextLeague.knockout);
    const koPrize = koBonuses.get(team.id) || 0;
    const totalPrize = Number((leaguePrize + koPrize).toFixed(1));
    team.budget = Number((Number(team.budget ?? 150) + totalPrize).toFixed(1));
    prizeMoneyTotal = Number((prizeMoneyTotal + totalPrize).toFixed(1));
    prizeDistribution.push({
      teamId: team.id,
      teamName: team.name,
      rank,
      leaguePrize,
      koPrize,
      totalPrize,
      newBudget: team.budget,
    });
  }

  // 4. Open-Football Player Aging, Development, Regression & Retirements
  nextLeague.draft ??= { order: (nextLeague.teams ?? []).map((t) => t.id), picks: [], completed: true };
  nextLeague.draft.completed = true;
  nextLeague.draft.picks ??= [];
  nextLeague.contracts ??= {};

  const pickByPlayerId = new Map(nextLeague.draft.picks.map((p) => [p.playerId, p]));
  const existingIds = new Set([
    ...workingPlayers.map((p) => p.id),
    ...nextLeague.draft.picks.map((p) => p.playerId),
  ]);

  const evolvedPlayers = [];
  const evolvedMap = new Map();
  const retirements = [];
  const retiredIds = new Set();
  const academyPromotions = [];
  let grownCount = 0;
  let declinedCount = 0;

  for (const rawPlayer of workingPlayers) {
    const ownerPick = pickByPlayerId.get(rawPlayer.id);
    const stat = nextLeague.playerStats?.[rawPlayer.id] || null;
    const tierLevel = ownerPick ? 1 : normalizeTierLevel(rawPlayer);
    const playerRng = getPlayerEvolutionRng(prevSeasonLabel, rawPlayer.id, seed);
    const evo = evolvePlayerForNextSeason(rawPlayer, stat, playerRng, { tier: tierLevel });
    if (evo.shouldRetire) {
      retiredIds.add(rawPlayer.id);
      retirements.push({
        playerId: rawPlayer.id,
        playerName: rawPlayer.name,
        age: evo.nextAge,
        position: rawPlayer.position || 'CM',
        finalRating: evo.prevRating,
        teamId: ownerPick?.teamId || null,
        teamName: ownerPick?.teamName || rawPlayer.club || 'Vereinslos',
      });
      continue;
    }

    if (evo.ratingDelta > 0) grownCount += 1;
    else if (evo.ratingDelta < 0) declinedCount += 1;

    evolvedPlayers.push(evo.player);
    evolvedMap.set(evo.player.id, evo.player);
  }

  // Also evolve any drafted pick whose player wasn't in `players` array
  const survivingPicks = [];
  for (const pick of nextLeague.draft.picks) {
    if (retiredIds.has(pick.playerId)) continue;
    if (evolvedMap.has(pick.playerId)) {
      const ep = evolvedMap.get(pick.playerId);
      survivingPicks.push({
        ...pick,
        rating: ep.rating,
        age: ep.age,
        lastSeasonDelta: ep.lastSeasonDelta ?? 0,
      });
    } else {
      const stat = nextLeague.playerStats?.[pick.playerId] || null;
      const playerRng = getPlayerEvolutionRng(prevSeasonLabel, pick.playerId, seed);
      const evo = evolvePlayerForNextSeason(
        { id: pick.playerId, name: pick.playerName, position: pick.position, rating: pick.rating, age: pick.age },
        stat,
        playerRng,
        { tier: 1 },
      );
      if (evo.shouldRetire) {
        retiredIds.add(pick.playerId);
        retirements.push({
          playerId: pick.playerId,
          playerName: pick.playerName || pick.playerId,
          age: evo.nextAge,
          position: pick.position || 'CM',
          finalRating: evo.prevRating,
          teamId: pick.teamId,
          teamName: pick.teamName || '',
        });
        continue;
      }
      if (evo.ratingDelta > 0) grownCount += 1;
      else if (evo.ratingDelta < 0) declinedCount += 1;
      survivingPicks.push({
        ...pick,
        rating: evo.player.rating,
        age: evo.player.age,
        lastSeasonDelta: evo.ratingDelta,
      });
    }
  }
  nextLeague.draft.picks = survivingPicks;

  // Age & evolve league.customPlayers alongside draft.picks so custom/transfer players never drift in age or OVR
  if (Array.isArray(nextLeague.customPlayers) && nextLeague.customPlayers.length > 0) {
    const survivingPickById = new Map(survivingPicks.map((p) => [p.playerId, p]));
    const evolvedCustomPlayers = [];
    for (const cp of nextLeague.customPlayers) {
      if (!cp?.id || retiredIds.has(cp.id)) continue;
      const fromEvolved = evolvedMap.get(cp.id);
      const fromPick = survivingPickById.get(cp.id);
      if (fromEvolved) {
        evolvedCustomPlayers.push({
          ...cp,
          age: fromEvolved.age,
          baseAge: fromEvolved.age,
          rating: fromEvolved.rating,
          baseRating: fromEvolved.rating,
          lastSeasonDelta: fromEvolved.lastSeasonDelta ?? 0,
        });
      } else if (fromPick) {
        evolvedCustomPlayers.push({
          ...cp,
          age: fromPick.age ?? cp.age,
          baseAge: fromPick.age ?? cp.age,
          rating: fromPick.rating ?? cp.rating,
          baseRating: fromPick.rating ?? cp.rating,
          lastSeasonDelta: fromPick.lastSeasonDelta ?? 0,
        });
      } else {
        const stat = nextLeague.playerStats?.[cp.id] || null;
        const playerRng = getPlayerEvolutionRng(prevSeasonLabel, cp.id, seed);
        const evo = evolvePlayerForNextSeason(cp, stat, playerRng, { tier: 1 });
        if (!evo.shouldRetire) {
          evolvedCustomPlayers.push({
            ...evo.player,
            baseAge: evo.player.age,
            baseRating: evo.player.rating,
          });
        }
      }
    }
    nextLeague.customPlayers = evolvedCustomPlayers;
  }

  // Return expired 1-season loans (onLoanFromTeamId) back to their parent clubs before contract countdown
  for (const pick of nextLeague.draft.picks) {
    if (!pick?.onLoanFromTeamId) continue;
    if (pick.loanReturnSeason && pick.loanReturnSeason > nextSeasonLabel) continue;
    const parentTeam = teamsMap.get(pick.onLoanFromTeamId);
    const prevBorrowerId = pick.teamId;
    if (nextLeague.squads?.[prevBorrowerId]?.starters) {
      for (const [slotId, sid] of Object.entries(nextLeague.squads[prevBorrowerId].starters)) {
        if (sid === pick.playerId) nextLeague.squads[prevBorrowerId].starters[slotId] = '';
      }
    }
    if (parentTeam) {
      pick.teamId = parentTeam.id;
      pick.teamName = parentTeam.name;
      pick.managerName = parentTeam.managerName || parentTeam.name;
      if (nextLeague.contracts?.[pick.playerId]) {
        nextLeague.contracts[pick.playerId].teamId = parentTeam.id;
        nextLeague.contracts[pick.playerId].teamName = parentTeam.name;
        delete nextLeague.contracts[pick.playerId].onLoanFromTeamId;
        delete nextLeague.contracts[pick.playerId].loanOptionFee;
        delete nextLeague.contracts[pick.playerId].loanReturnSeason;
      }
      const cp = (nextLeague.customPlayers ?? []).find((p) => p.id === pick.playerId);
      if (cp) {
        cp.teamId = parentTeam.id;
        cp.club = parentTeam.name;
        delete cp.onLoanFromTeamId;
      }
    }
    delete pick.onLoanFromTeamId;
    delete pick.loanOptionFee;
    delete pick.loanReturnSeason;
    delete pick.loanWageSharePct;
  }

  // Clean retired players from starters & contracts, and auto-promote academy youth if squad < MIN_PLAYABLE_SQUAD_SIZE
  for (const retiredId of retiredIds) {
    delete nextLeague.contracts[retiredId];
    for (const squad of Object.values(nextLeague.squads ?? {})) {
      if (squad?.starters) {
        for (const [slotId, sid] of Object.entries(squad.starters)) {
          if (sid === retiredId) squad.starters[slotId] = '';
        }
      }
    }
  }

  for (const ret of retirements) {
    if (!ret.teamId) continue;
    const team = teamsMap.get(ret.teamId);
    if (!team) continue;
    const teamPickCount = nextLeague.draft.picks.filter((p) => p.teamId === ret.teamId).length;
    if (teamPickCount < MIN_PLAYABLE_SQUAD_SIZE) {
      const grad = createAcademyPromotionReplacement(
        team,
        ret.position,
        nextSeasonLabel,
        academyPromotions.length + 1,
        rng,
        existingIds,
      );
      evolvedPlayers.push(grad);
      evolvedMap.set(grad.id, grad);
      nextLeague.draft.picks.push({
        playerId: grad.id,
        playerName: grad.name,
        position: grad.position,
        rating: grad.rating,
        age: grad.age,
        teamId: team.id,
        teamName: team.name,
        managerName: team.managerName || team.name,
        number: nextLeague.draft.picks.length + 1,
        round: 0,
        promotedFromAcademy: true,
        at: now,
      });
      const mv = calculatePlayerMarketValue({ rating: grad.rating, position: grad.position });
      nextLeague.contracts[grad.id] = {
        playerId: grad.id,
        teamId: team.id,
        teamName: team.name,
        salary: Math.max(0.8, Number((mv * 0.09).toFixed(1))),
        contractUntil: nextStartYear + 3,
        yearsRemaining: 3,
        releaseClause: Math.round(mv * 1.5),
        signedAt: now,
      };
      academyPromotions.push({
        playerId: grad.id,
        playerName: grad.name,
        position: grad.position,
        rating: grad.rating,
        potential: grad.potential,
        teamId: team.id,
        teamName: team.name,
        replacedPlayerName: ret.playerName,
      });
    }
  }

  nextLeague.retiredPlayers = [...(nextLeague.retiredPlayers ?? []), ...retirements];

  // 5. Contracts Countdown & Free-Agency Release (with <14 emergency 1-year extension)
  const rosterCounts = new Map();
  for (const pick of nextLeague.draft.picks) {
    rosterCounts.set(pick.teamId, (rosterCounts.get(pick.teamId) || 0) + 1);
  }

  // Process lower-rated players first so emergency extensions preserve key players if near 14-player floor
  const picksOrderedForContracts = [...nextLeague.draft.picks].sort((a, b) => (Number(a.rating) || 75) - (Number(b.rating) || 75));
  const releasedPlayerIds = new Set();
  const expiredFreeAgents = [];
  const emergencyExtensions = [];

  for (const pick of picksOrderedForContracts) {
    const pid = pick.playerId;
    const stored = nextLeague.contracts[pid];
    const h = hashOpenFootballSeed(`${pid}:${pick.teamId || 'club'}`);

    let prevYearsRemaining;
    if (stored && Number.isFinite(Number(stored.yearsRemaining))) {
      prevYearsRemaining = Number(stored.yearsRemaining);
    } else if (stored && Number.isFinite(Number(stored.contractUntil))) {
      prevYearsRemaining = Number(stored.contractUntil) - prevStartYear;
    } else {
      prevYearsRemaining = 1 + (h % 4); // Matches scouting-talent-core default 1..4 years
    }

    const newYearsRemaining = prevYearsRemaining - 1;
    const playerObj = evolvedMap.get(pid);
    const rating = Number(playerObj?.rating ?? pick.rating) || 75;
    const pos = playerObj?.position || pick.position || 'CM';
    const marketValue = calculatePlayerMarketValue({ rating, position: pos });
    const salary = stored?.salary ?? Math.max(1.0, Number((marketValue * 0.11).toFixed(1)));
    const releaseClause = stored?.releaseClause ?? Math.max(marketValue + 5, Math.round(marketValue * 1.45));

    if (newYearsRemaining <= 0) {
      const currentCount = rosterCounts.get(pick.teamId) || 0;
      if (currentCount - 1 < MIN_PLAYABLE_SQUAD_SIZE) {
        // Emergency 1-year contract extension keeps club >= 14 playable squad
        nextLeague.contracts[pid] = {
          playerId: pid,
          teamId: pick.teamId,
          teamName: pick.teamName || teamsMap.get(pick.teamId)?.name || '',
          salary,
          contractUntil: nextStartYear + 1,
          yearsRemaining: 1,
          releaseClause,
          emergencyExtension: true,
          extendedAt: now,
        };
        emergencyExtensions.push({
          playerId: pid,
          playerName: pick.playerName || playerObj?.name || pid,
          teamId: pick.teamId,
          teamName: pick.teamName || teamsMap.get(pick.teamId)?.name || '',
          rating,
        });
      } else {
        // Release expired contract to Free Agency
        releasedPlayerIds.add(pid);
        rosterCounts.set(pick.teamId, currentCount - 1);
        delete nextLeague.contracts[pid];
        if (playerObj) {
          playerObj.club = 'Free Agent';
        }
        if (nextLeague.squads?.[pick.teamId]?.starters) {
          for (const [slotId, sid] of Object.entries(nextLeague.squads[pick.teamId].starters)) {
            if (sid === pid) nextLeague.squads[pick.teamId].starters[slotId] = '';
          }
        }
        expiredFreeAgents.push({
          playerId: pid,
          playerName: pick.playerName || playerObj?.name || pid,
          previousTeamId: pick.teamId,
          previousTeamName: pick.teamName || teamsMap.get(pick.teamId)?.name || '',
          position: pos,
          rating,
        });
      }
    } else {
      nextLeague.contracts[pid] = {
        ...stored,
        playerId: pid,
        teamId: pick.teamId,
        teamName: pick.teamName || teamsMap.get(pick.teamId)?.name || '',
        salary,
        contractUntil: nextStartYear + newYearsRemaining,
        yearsRemaining: newYearsRemaining,
        releaseClause,
      };
    }
  }

  if (releasedPlayerIds.size > 0) {
    nextLeague.draft.picks = nextLeague.draft.picks.filter((p) => !releasedPlayerIds.has(p.playerId));
  }

  // 6. Generate fresh Youth Intake / Regen Class (18..24 new U17–U19 prospects)
  const youthIntake = generateSeasonYouthIntake(nextSeasonLabel, {
    seed: `${seed}|${nextLeague.seasonHistory.length}`,
    existingIds,
  });
  const finalPlayers = [...evolvedPlayers, ...youthIntake];

  // 6b. Evolve active Lower-Tier (Tier 2 & Tier 3) rosters without double-aging players already evolved above
  for (const tierId of getActiveLowerTierIds(nextLeague)) {
    const tier = nextLeague.lowerTiers?.tiers?.[tierId];
    if (!tier) continue;
    tier.rosters ??= {};
    for (const team of tier.teams ?? []) {
      const currentRoster = tier.rosters[team.id] ?? [];
      const nextRoster = [];
      for (const rawP of currentRoster) {
        if (retiredIds.has(rawP.id)) {
          const grad = createAcademyPromotionReplacement(team, rawP.position, nextSeasonLabel, nextRoster.length + 1, rng, existingIds);
          grad.teamId = team.id;
          grad.tierId = tierId;
          grad.isLowerTierPlayer = true;
          nextRoster.push(grad);
          continue;
        }
        if (evolvedMap.has(rawP.id)) {
          const alreadyEvolved = evolvedMap.get(rawP.id);
          nextRoster.push({ ...alreadyEvolved, club: team.name, teamId: team.id, tierId });
          continue;
        }
        const lowerStat = tier.playerStats?.[rawP.id] || null;
        const lowerRng = getPlayerEvolutionRng(prevSeasonLabel, rawP.id, seed);
        const evo = evolvePlayerForNextSeason(rawP, lowerStat, lowerRng, { tier: tierId });
        if (evo.shouldRetire) {
          retiredIds.add(rawP.id);
          const grad = createAcademyPromotionReplacement(team, rawP.position, nextSeasonLabel, nextRoster.length + 1, rng, existingIds);
          grad.teamId = team.id;
          grad.tierId = tierId;
          grad.isLowerTierPlayer = true;
          nextRoster.push(grad);
        } else {
          const updatedLower = { ...evo.player, club: team.name, teamId: team.id, tierId };
          evolvedMap.set(updatedLower.id, updatedLower);
          nextRoster.push(updatedLower);
        }
      }
      while (nextRoster.length < LOWER_TIER_SQUAD_SIZE) {
        const pos = YOUTH_POSITIONS[nextRoster.length % YOUTH_POSITIONS.length];
        const grad = createAcademyPromotionReplacement(team, pos, nextSeasonLabel, nextRoster.length + 1, rng, existingIds);
        grad.teamId = team.id;
        grad.tierId = tierId;
        grad.isLowerTierPlayer = true;
        nextRoster.push(grad);
      }
      tier.rosters[team.id] = nextRoster;
    }
  }

  // 6c. Execute Promotion & Relegation Club Swaps (Tier 1 <-> Tier 2 and optionally Tier 2 <-> Tier 3)
  const tier2 = nextLeague.lowerTiers?.tiers?.['tier-2'];
  const tier3 = nextLeague.lowerTiers?.tiers?.['tier-3'];
  const reassignedHumanManagers = [];
  const hasTier1Tier2Swap = Boolean(
    tier2
    && promotionRelegation.tier1Relegated.length > 0
    && promotionRelegation.tier1Relegated.length === promotionRelegation.tier2Promoted.length,
  );
  const hasTier2Tier3Swap = Boolean(
    tier2 && tier3
    && promotionRelegation.tier2Relegated.length > 0
    && promotionRelegation.tier2Relegated.length === promotionRelegation.tier3Promoted.length,
  );

  if (hasTier1Tier2Swap) {
    const t1RelIds = new Set(promotionRelegation.tier1Relegated.map((e) => e.teamId));
    const t2PromIds = new Set(promotionRelegation.tier2Promoted.map((e) => e.teamId));
    const t2RelIds = new Set(promotionRelegation.tier2Relegated.map((e) => e.teamId));
    const t3PromIds = new Set(promotionRelegation.tier3Promoted.map((e) => e.teamId));

    const finalPlayersIndexById = new Map(finalPlayers.map((p, idx) => [p.id, idx]));
    const upsertFinalPlayer = (playerObj) => {
      if (finalPlayersIndexById.has(playerObj.id)) {
        finalPlayers[finalPlayersIndexById.get(playerObj.id)] = {
          ...finalPlayers[finalPlayersIndexById.get(playerObj.id)],
          ...playerObj,
        };
      } else {
        finalPlayersIndexById.set(playerObj.id, finalPlayers.length);
        finalPlayers.push(playerObj);
      }
    };

    // Preserve any human managers whose club finished in Tier 1 relegation spots (#28-#30)
    const displacedHumans = [];
    const remainingTier1 = [];
    const relegatedToTier2 = [];

    for (const team of nextLeague.teams) {
      if (!t1RelIds.has(team.id)) {
        remainingTier1.push({ ...team, tierId: 'tier-1' });
        continue;
      }
      if (team.managerType === 'human') {
        displacedHumans.push({
          managerName: team.managerName || nextLeague.adminName || 'Admin',
          previousTeamId: team.id,
          previousTeamName: team.name,
          ownerAccountId: team.ownerAccountId || '',
          ownerUsername: team.ownerUsername || '',
          isAdmin: team.isAdmin === true || nextLeague.adminTeamId === team.id,
        });
      }
      // Move Tier 1 relegated club's picks into Tier 2 roster
      const clubPicks = nextLeague.draft.picks.filter((p) => p.teamId === team.id);
      const t2Roster = clubPicks.map((pk) => {
        const full = evolvedMap.get(pk.playerId) || {
          id: pk.playerId,
          name: pk.playerName || pk.playerId,
          position: pk.position || 'CM',
          rating: Number(pk.rating) || 74,
          baseRating: Number(pk.rating) || 74,
          age: Number(pk.age) || 25,
          baseAge: Number(pk.age) || 25,
          potential: Math.max(Number(pk.rating) || 74, 78),
        };
        const updated = { ...full, club: team.name, teamId: team.id, tierId: 'tier-2' };
        upsertFinalPlayer(updated);
        delete nextLeague.contracts[pk.playerId];
        return updated;
      });
      while (t2Roster.length < LOWER_TIER_SQUAD_SIZE) {
        const pos = YOUTH_POSITIONS[t2Roster.length % YOUTH_POSITIONS.length];
        const grad = createAcademyPromotionReplacement(team, pos, nextSeasonLabel, t2Roster.length + 1, rng, existingIds);
        grad.teamId = team.id;
        grad.tierId = 'tier-2';
        grad.isLowerTierPlayer = true;
        t2Roster.push(grad);
      }
      tier2.rosters[team.id] = t2Roster;
      if (nextLeague.squads?.[team.id]) {
        delete nextLeague.squads[team.id];
      }
      const {
        ownerAccountId: _relOwnerId,
        ownerUsername: _relOwnerUser,
        isAdmin: _relIsAdmin,
        ...relegatedBase
      } = team;
      relegatedToTier2.push({
        ...relegatedBase,
        tierId: 'tier-2',
        managerType: 'cpu',
        managerName: `CPU ${team.code || team.name.slice(0, 3).toUpperCase()}`,
        budget: Number(Math.min(98, Math.max(58, Number(team.budget) || 76)).toFixed(1)),
      });
    }

    // Remove relegated Tier 1 clubs' picks from Tier 1 active draft pool
    nextLeague.draft.picks = nextLeague.draft.picks.filter((p) => !t1RelIds.has(p.teamId));

    // Order promoted Tier 2 clubs cleanly (#1, #2, Aufstiegsspiele winner)
    const tier2TeamsById = new Map(tier2.teams.map((t) => [t.id, t]));
    const promotedToTier1 = [];
    for (const promEntry of promotionRelegation.tier2Promoted) {
      const baseClub = tier2TeamsById.get(promEntry.teamId);
      if (!baseClub) continue;
      const assignedHuman = displacedHumans.shift() || null;
      const promotedClub = {
        ...baseClub,
        tierId: 'tier-1',
        managerType: assignedHuman ? 'human' : 'cpu',
        managerName: assignedHuman ? assignedHuman.managerName : (baseClub.managerName || `CPU ${baseClub.code || baseClub.name.slice(0, 3).toUpperCase()}`),
        budget: Number(Math.max(162, Number(baseClub.budget || 75) + 88).toFixed(1)),
        ...(assignedHuman?.ownerAccountId ? { ownerAccountId: assignedHuman.ownerAccountId } : {}),
        ...(assignedHuman?.ownerUsername ? { ownerUsername: assignedHuman.ownerUsername } : {}),
        ...(assignedHuman?.isAdmin ? { isAdmin: true } : {}),
      };
      if (assignedHuman) {
        if (assignedHuman.isAdmin) {
          nextLeague.adminTeamId = promotedClub.id;
          if (nextLeague.gameSession && Array.isArray(nextLeague.gameSession.adminUserIds)) {
            nextLeague.gameSession.adminUserIds = [
              ...new Set([
                ...nextLeague.gameSession.adminUserIds.filter((id) => id !== assignedHuman.previousTeamId),
                promotedClub.id,
                assignedHuman.managerName,
              ]),
            ];
          }
        }
        reassignedHumanManagers.push({
          managerName: assignedHuman.managerName,
          fromTeamId: assignedHuman.previousTeamId,
          fromTeamName: assignedHuman.previousTeamName,
          toTeamId: promotedClub.id,
          toTeamName: promotedClub.name,
          ...(assignedHuman.ownerAccountId ? { ownerAccountId: assignedHuman.ownerAccountId } : {}),
        });
      }

      const clubRoster = [...(tier2.rosters[baseClub.id] ?? [])];
      while (clubRoster.length < MIN_PLAYABLE_SQUAD_SIZE) {
        const pos = YOUTH_POSITIONS[clubRoster.length % YOUTH_POSITIONS.length];
        const grad = createAcademyPromotionReplacement(promotedClub, pos, nextSeasonLabel, clubRoster.length + 1, rng, existingIds);
        grad.teamId = promotedClub.id;
        grad.tierId = 'tier-1';
        clubRoster.push(grad);
      }

      const existingTier1PickIds = new Set(nextLeague.draft.picks.map((pk) => String(pk?.playerId || '')));
      for (const p of clubRoster) {
        if (!p?.id || existingTier1PickIds.has(String(p.id))) {
          continue;
        }
        existingTier1PickIds.add(String(p.id));
        const promotedPlayer = {
          ...p,
          club: promotedClub.name,
          teamId: promotedClub.id,
          tierId: 'tier-1',
          isLowerTierPlayer: false,
        };
        upsertFinalPlayer(promotedPlayer);
        nextLeague.draft.picks.push({
          playerId: promotedPlayer.id,
          playerName: promotedPlayer.name,
          position: promotedPlayer.position,
          rating: promotedPlayer.rating,
          age: promotedPlayer.age,
          teamId: promotedClub.id,
          teamName: promotedClub.name,
          managerName: promotedClub.managerName,
          number: nextLeague.draft.picks.length + 1,
          round: 0,
          promotedFromTier2: true,
          at: now,
        });
        const mv = calculatePlayerMarketValue({ rating: promotedPlayer.rating, position: promotedPlayer.position });
        const yearsRem = 2 + (hashOpenFootballSeed(`promo-con:${promotedPlayer.id}`) % 3);
        nextLeague.contracts[promotedPlayer.id] = {
          playerId: promotedPlayer.id,
          teamId: promotedClub.id,
          teamName: promotedClub.name,
          salary: Math.max(0.9, Number((mv * 0.10).toFixed(1))),
          contractUntil: nextStartYear + yearsRem,
          yearsRemaining: yearsRem,
          releaseClause: Math.max(mv + 5, Math.round(mv * 1.45)),
          signedAt: now,
        };
      }
      delete tier2.rosters[baseClub.id];
      promotedToTier1.push(promotedClub);
    }

    // Swap Tier 2 <-> Tier 3 when Tier 3 is active
    const remainingTier2 = [];
    const relegatedToTier3 = [];
    for (const club of tier2.teams) {
      if (t2PromIds.has(club.id)) continue;
      if (hasTier2Tier3Swap && t2RelIds.has(club.id)) {
        const roster = (tier2.rosters[club.id] ?? []).map((p) => ({ ...p, tierId: 'tier-3' }));
        tier3.rosters[club.id] = roster;
        delete tier2.rosters[club.id];
        relegatedToTier3.push({
          ...club,
          tierId: 'tier-3',
          budget: Number(Math.min(54, Math.max(28, Number(club.budget) || 38)).toFixed(1)),
        });
      } else {
        remainingTier2.push({ ...club, tierId: 'tier-2' });
      }
    }

    const remainingTier3 = [];
    const promotedToTier2 = [];
    if (hasTier2Tier3Swap) {
      for (const club of tier3.teams) {
        if (t3PromIds.has(club.id)) {
          const roster = (tier3.rosters[club.id] ?? []).map((p) => ({ ...p, tierId: 'tier-2' }));
          tier2.rosters[club.id] = roster;
          delete tier3.rosters[club.id];
          promotedToTier2.push({
            ...club,
            tierId: 'tier-2',
            budget: Number(Math.max(58, Number(club.budget || 36) + 22).toFixed(1)),
          });
        } else {
          remainingTier3.push({ ...club, tierId: 'tier-3' });
        }
      }
    }

    nextLeague.teams = [...remainingTier1, ...promotedToTier1];
    nextLeague.draft.order = nextLeague.teams.map((t) => t.id);
    tier2.teams = [...remainingTier2, ...relegatedToTier2, ...promotedToTier2];
    if (hasTier2Tier3Swap) {
      tier3.teams = [...remainingTier3, ...relegatedToTier3];
    }
    archiveEntry.promotionRelegation.reassignedHumanManagers = reassignedHumanManagers;
    promotionRelegation.reassignedHumanManagers = reassignedHumanManagers;
  }

  // Re-fill starting XIs for any club that had a retirement, contract departure, or just promoted to Tier 1
  for (const team of nextLeague.teams ?? []) {
    const currentStarters = Object.values(nextLeague.squads?.[team.id]?.starters ?? {}).filter(Boolean);
    if (currentStarters.length < 11) {
      const refilled = autoFillStartingEleven(nextLeague, team.id, finalPlayers);
      if (!refilled.error && refilled.league) {
        nextLeague = refilled.league;
      }
    }
  }

  // 7. Reset Season Competition for New Season (`YYYY-07-01` Summer Transfer Window + Schedules for all 3 tiers)
  const newSeasonStartDate = `${nextStartYear}-08-01`;
  const newSummerWindowDate = `${nextStartYear}-07-01`;
  const freshSchedule = buildSchedule(nextLeague.teams ?? [], newSeasonStartDate, nextSeasonLabel);

  nextLeague.season = nextSeasonLabel;
  nextLeague.currentDate = newSummerWindowDate;
  nextLeague.schedule = freshSchedule;
  nextLeague.matchHistory = [];
  nextLeague.playerStats = {};
  nextLeague.playerMatchStats = {};
  nextLeague.knockout = null;
  nextLeague.matchLobbies = [];
  nextLeague.pendingDeals = [];
  // Prune Season-N stale transfer/mail/bid/call/injury clutter on rollover
  nextLeague.mailItems = [];
  nextLeague.unhappyTransferOffers = [];
  nextLeague.openBids = [];
  nextLeague.pendingActions = [];
  nextLeague.calls = [];
  nextLeague.faceToFaceSessions = [];
  nextLeague.injuries = [];
  nextLeague.inboxMessages = [];
  // Clear stale Season Recap & Consent caches from completed season
  nextLeague.activeSeasonRecap = null;
  nextLeague.seasonRecapGate = null;
  nextLeague.activeSimConsent = null;
  // Reset playerMorale cleanly for the new season
  if (nextLeague.playerMorale && typeof nextLeague.playerMorale === 'object') {
    for (const entry of Object.values(nextLeague.playerMorale)) {
      if (!entry || typeof entry !== 'object') continue;
      entry.score = 75;
      entry.status = 'Zufrieden';
      entry.mediaEscalated = false;
      entry.mediaEscalatedAt = null;
      entry.outOfPositionMatches = 0;
      entry.benchStreak = 0;
      entry.promisedPlaytimeUntil = null;
      entry.reasons = [];
    }
  }
  // Reset playerDynamics cleanly for the new season (morale -> 75, gmTrust -> 72, minutesPlayed/appearances/benchStreak -> 0, clear broken promises)
  if (nextLeague.playerDynamics && typeof nextLeague.playerDynamics === 'object') {
    for (const dyn of Object.values(nextLeague.playerDynamics)) {
      if (!dyn || typeof dyn !== 'object') continue;
      dyn.morale = 75;
      dyn.gmTrust = 72;
      dyn.minutesPlayed = 0;
      dyn.appearances = 0;
      dyn.benchStreak = 0;
      dyn.promisedPlaytimeUntil = null;
      dyn.competitionAlert = false;
      dyn.lastComplaintDate = null;
    }
  }
  // Increment socialGroups.seasonsAtClub for all players and clear previous season's conflicts
  if (nextLeague.socialGroups && typeof nextLeague.socialGroups === 'object') {
    for (const teamGroup of Object.values(nextLeague.socialGroups)) {
      if (!teamGroup || typeof teamGroup !== 'object') continue;
      teamGroup.recentConflicts = [];
      if (teamGroup.players && typeof teamGroup.players === 'object') {
        for (const pSocial of Object.values(teamGroup.players)) {
          if (!pSocial || typeof pSocial !== 'object') continue;
          pSocial.seasonsAtClub = (Number(pSocial.seasonsAtClub) || 0) + 1;
        }
      }
    }
  }
  if (nextLeague.gameSession && typeof nextLeague.gameSession === 'object') {
    nextLeague.gameSession.currentDate = newSummerWindowDate;
    nextLeague.gameSession.readyPlayers = [];
    nextLeague.gameSession.isSimulating = false;
  }

  if (nextLeague.lowerTiers?.tiers) {
    nextLeague.lowerTiers.season = nextSeasonLabel;
    for (const tierId of getActiveLowerTierIds(nextLeague)) {
      const tier = nextLeague.lowerTiers.tiers[tierId];
      if (!tier) continue;
      tier.season = nextSeasonLabel;
      tier.startDate = newSeasonStartDate;
      tier.hasKnockoutPhase = false;
      tier.knockout = null;
      tier.schedule = buildTierSchedule(tier.teams, newSeasonStartDate, nextSeasonLabel, tierId);
      tier.matchHistory = [];
      tier.promotionPlayoffs = null;
      tier.lastSimulatedDate = null;
    }
  }

  // 8. Append official Season-Launch News Event
  const champText = archiveEntry.leagueChampion
    ? `Titelverteidiger ${archiveEntry.leagueChampion.teamName} (${archiveEntry.leagueChampion.points} Pkt)`
    : `Die ${nextLeague.teams?.length || 30} Top-Clubs`;
  const promotedT1Names = promotionRelegation.tier2Promoted.map((c) => c.teamName).join(', ');
  const promoText = promotedT1Names ? ` Neu in Tier 1 aufgestiegen: ${promotedT1Names}.` : '';
  nextLeague = appendNewsEvent(nextLeague, {
    id: `season-launch-${nextSeasonLabel.replace('/', '-')}`,
    type: 'transfer-window',
    title: `Saison ${nextSeasonLabel} offiziell eröffnet!`,
    text: `Willkommen zur Saison ${nextSeasonLabel}! ${champText} eröffnet die neue Spielzeit.${promoText} Alle Verträge & Spielerwerte wurden aktualisiert, ${youthIntake.length} neue U19-Talente stehen im Scouting-Pool bereit und das Sommer-Transferfenster ist ab sofort geöffnet! #SuperLeague #Saisonstart`,
    createdAt: `${newSummerWindowDate}T08:00:00Z`,
  });

  return {
    league: nextLeague,
    players: finalPlayers,
    summary: {
      previousSeason: prevSeasonLabel,
      newSeason: nextSeasonLabel,
      currentDate: newSummerWindowDate,
      seasonStartDate: newSeasonStartDate,
      scheduleFixturesCount: freshSchedule.length,
      archive: archiveEntry,
      promotionRelegation: archiveEntry.promotionRelegation,
      mostImprovedPlayer: devPreview.mostImprovedPlayer,
      mostImprovedTeam: devPreview.mostImprovedTeam,
      teamDeltas: devPreview.teamDeltas,
      developedCount: evolvedPlayers.length,
      grownCount,
      declinedCount,
      retirements,
      academyPromotions,
      youthIntake,
      youthIntakeCount: youthIntake.length,
      expiredFreeAgents,
      emergencyExtensions,
      prizeMoneyTotal,
      prizeDistribution,
    },
  };
}
