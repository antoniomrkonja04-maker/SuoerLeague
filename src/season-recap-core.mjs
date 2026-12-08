import { getTopAssisters, getTopRatedPlayers, getTopScorers } from './calendar-core.mjs';
import { getNextSeasonLabel, isSeasonReadyForRollover } from './season-progression-core.mjs';
import { getHumanManagerTeams } from './sim-consent-core.mjs';
import {
  ensureLeagueTiers,
  getTierStandings,
  resolveSeasonPromotionRelegation,
} from './tiers-core.mjs';
import { rankTeamsFromResults } from './transfer-core.mjs';

export const SEASON_RECAP_STAGES = Object.freeze([
  Object.freeze({
    id: 'welcome',
    index: 0,
    kicker: 'OFFIZIELLE GALA',
    title: 'Willkommen im Season Recap',
    shortLabel: 'Gala',
  }),
  Object.freeze({
    id: 'promoted-tier2',
    index: 1,
    kicker: 'AUFSTIEG · TIER 3 IN TIER 2',
    title: 'Aufsteiger in Tier 2',
    shortLabel: 'Tier 2',
  }),
  Object.freeze({
    id: 'promoted-tier1',
    index: 2,
    kicker: 'AUFSTIEG · TIER 2 IN TIER 1',
    title: 'Aufsteiger in die Super League',
    shortLabel: 'Super League',
  }),
  Object.freeze({
    id: 'assists-cleansheets',
    index: 3,
    kicker: 'SPIELMACHER & RÜCKHALT',
    title: 'Vorlagengeber & Goldener Handschuh',
    shortLabel: 'Assists & GK',
  }),
  Object.freeze({
    id: 'most-improved-team',
    index: 4,
    kicker: 'ÜBERRASCHUNGSTEAM DER SAISON',
    title: 'Most Improved Team',
    shortLabel: 'Top-Team',
  }),
  Object.freeze({
    id: 'most-improved-player',
    index: 5,
    kicker: 'DURCHBRUCH DER SAISON',
    title: 'Most Improved Player',
    shortLabel: 'Breakout',
  }),
  Object.freeze({
    id: 'top-scorer',
    index: 6,
    kicker: 'GOLDENER SCHUH · GOLDEN BOOT',
    title: 'Torschützenkönig',
    shortLabel: 'Torjäger',
  }),
  Object.freeze({
    id: 'champions',
    index: 7,
    kicker: 'TITELTRÄGER DER SAISON',
    title: 'Champions',
    shortLabel: 'Champions',
  }),
  Object.freeze({
    id: 'ballon-dor',
    index: 8,
    kicker: 'GRAND FINALE · WELTFUSSBALLER',
    title: "BALLON D'OR",
    shortLabel: "Ballon d'Or",
  }),
]);

export const VALID_GATE_STAGES = Object.freeze(['enter-recap', 'next-season']);

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function round1(value) {
  return Number((Number(value) || 0).toFixed(1));
}

function round2(value) {
  return Number((Number(value) || 0).toFixed(2));
}

function slugify(value = '') {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'item';
}

function isGoalkeeperPosition(position = '') {
  const pos = String(position || '').trim().toUpperCase();
  return pos === 'GK' || pos === 'TW' || pos.startsWith('GK') || pos.startsWith('TW');
}

function isDefenderPosition(position = '') {
  const pos = String(position || '').trim().toUpperCase();
  return ['CB', 'IV', 'LB', 'RB', 'LWB', 'RWB', 'LV', 'RV'].some((token) => pos.includes(token));
}

function isAttackerPosition(position = '') {
  const pos = String(position || '').trim().toUpperCase();
  return ['ST', 'CF', 'LW', 'RW', 'SS', 'MS'].some((token) => pos.includes(token));
}

function normalizeStage(stage = 'enter-recap') {
  return stage === 'next-season' ? 'next-season' : 'enter-recap';
}

function buildPlayerLookup(league, players = []) {
  const byId = new Map();
  for (const player of (Array.isArray(players) ? players : [])) {
    if (!player?.id) continue;
    byId.set(String(player.id), { ...player });
  }

  for (const pick of (league?.draft?.picks ?? [])) {
    if (!pick?.playerId) continue;
    const pid = String(pick.playerId);
    const existing = byId.get(pid) || {};
    byId.set(pid, {
      ...existing,
      id: pid,
      name: existing.name || pick.playerName || pid,
      position: existing.position || pick.position || 'CM',
      rating: Number(existing.rating ?? pick.rating) || 75,
      baseRating: Number(existing.baseRating ?? pick.baseRating ?? pick.rating ?? existing.rating) || 75,
      age: Number(existing.age ?? pick.age) || 24,
      potential: Number(existing.potential ?? pick.potential) || Math.max(Number(existing.rating ?? pick.rating) || 75, 80),
      teamId: pick.teamId || existing.teamId || '',
      teamName: pick.teamName || existing.teamName || existing.club || '',
      club: pick.teamName || existing.club || '',
      shirtNumber: existing.shirtNumber || pick.shirtNumber || pick.number || 10,
    });
  }

  for (const [tierId, tier] of Object.entries(league?.lowerTiers?.tiers ?? {})) {
    const teamsById = new Map((tier?.teams ?? []).map((team) => [team.id, team]));
    for (const [teamId, roster] of Object.entries(tier?.rosters ?? {})) {
      const team = teamsById.get(teamId);
      for (const player of (Array.isArray(roster) ? roster : [])) {
        if (!player?.id) continue;
        const pid = String(player.id);
        const existing = byId.get(pid) || {};
        byId.set(pid, {
          ...existing,
          ...player,
          id: pid,
          teamId,
          teamName: team?.name || player.teamName || player.club || '',
          club: team?.name || player.club || '',
          tierId,
        });
      }
    }
  }

  const teamsMap = new Map((league?.teams ?? []).map((t) => [t.id, t]));
  for (const [pid, stat] of Object.entries(league?.playerStats ?? {})) {
    if (!pid || !stat) continue;
    const existing = byId.get(pid) || {};
    const team = teamsMap.get(stat.teamId || existing.teamId);
    byId.set(pid, {
      ...existing,
      id: pid,
      name: existing.name || stat.playerName || pid,
      position: existing.position || stat.position || 'CM',
      rating: Number(existing.rating ?? stat.rating) || 75,
      baseRating: Number(existing.baseRating ?? existing.rating ?? stat.rating) || 75,
      age: Number(existing.age) || 24,
      potential: Number(existing.potential) || Math.max(Number(existing.rating ?? stat.rating) || 75, 80),
      teamId: existing.teamId || stat.teamId || '',
      teamName: existing.teamName || team?.name || existing.club || '',
      club: existing.club || team?.name || '',
      shirtNumber: existing.shirtNumber || stat.shirtNumber || 10,
    });
  }

  return byId;
}

function buildAllTierAwardLeague(league) {
  const lowerTiers = Object.values(league?.lowerTiers?.tiers ?? {});
  const lowerTeams = lowerTiers.flatMap((tier) => tier?.teams ?? []);
  const lowerPlayerStats = {};
  for (const tier of lowerTiers) {
    for (const [playerId, stat] of Object.entries(tier?.playerStats ?? {})) {
      lowerPlayerStats[playerId] = {
        ...stat,
        playerId: String(stat?.playerId || playerId),
        matches: Number(stat?.appearances) || 0,
        averageRating: Number(stat?.avgRating) || 0,
      };
    }
  }

  return {
    ...league,
    teams: [...(league?.teams ?? []), ...lowerTeams],
    playerStats: { ...(league?.playerStats ?? {}), ...lowerPlayerStats },
    schedule: [
      ...(league?.schedule ?? []),
      ...lowerTiers.flatMap((tier) => tier?.schedule ?? []),
    ],
    matchHistory: [
      ...(league?.matchHistory ?? []),
      ...lowerTiers.flatMap((tier) => tier?.matchHistory ?? []),
    ],
  };
}

function getAllCompletedMatches(league) {
  const byKey = new Map();

  for (const match of (league?.matchHistory ?? [])) {
    if (!match || !match.homeId || !match.awayId) continue;
    if (!Number.isFinite(Number(match.homeScore)) || !Number.isFinite(Number(match.awayScore))) continue;
    const key = String(match.fixtureId || match.matchId || `${match.round || 0}:${match.homeId}:${match.awayId}`);
    byKey.set(key, {
      id: key,
      homeId: match.homeId,
      awayId: match.awayId,
      homeScore: Number(match.homeScore),
      awayScore: Number(match.awayScore),
      round: Number(match.round) || 0,
      date: match.date || '',
    });
  }

  for (const fixture of (league?.schedule ?? [])) {
    if (!fixture || fixture.status !== 'completed') continue;
    if (!Number.isFinite(Number(fixture.homeScore)) || !Number.isFinite(Number(fixture.awayScore))) continue;
    const key = String(fixture.id || `${fixture.round || 0}:${fixture.homeId}:${fixture.awayId}`);
    if (!byKey.has(key)) {
      byKey.set(key, {
        id: key,
        homeId: fixture.homeId,
        awayId: fixture.awayId,
        homeScore: Number(fixture.homeScore),
        awayScore: Number(fixture.awayScore),
        round: Number(fixture.round) || 0,
        date: fixture.date || '',
      });
    }
  }

  return [...byKey.values()];
}

function enrichTeamMeta(teamId, teamsMap, fallbackName = '') {
  const team = teamsMap.get(teamId) || null;
  return {
    teamId: team?.id || teamId || '',
    teamName: team?.name || fallbackName || teamId || 'Unbekannt',
    code: team?.code || String(team?.name || fallbackName || 'SL').slice(0, 3).toUpperCase(),
    accentColor: team?.accentColor || '#ffd700',
    country: team?.country || '',
    managerName: team?.managerName || '',
    managerType: team?.managerType || 'cpu',
  };
}

function enrichPlayerAwardEntry(pid, stat, playerLookup, teamsMap) {
  const base = playerLookup.get(String(pid)) || {};
  const teamId = stat?.teamId || base.teamId || '';
  const team = teamsMap.get(teamId);
  const rating = Number(base.rating ?? stat?.rating) || 75;
  const baseRating = Number(base.baseRating ?? rating) || rating;
  const matches = Number(stat?.matches || 0);
  const goals = Number(stat?.goals || 0);
  const assists = Number(stat?.assists || 0);
  const cleanSheets = Number(stat?.cleanSheets || 0);
  const motmCount = Number(stat?.motmCount || 0);
  const averageRating = Number(stat?.averageRating || 0);

  return {
    ...base,
    id: String(pid || base.id || 'player-unknown'),
    playerId: String(pid || base.id || 'player-unknown'),
    name: base.name || stat?.playerName || 'Spieler',
    playerName: base.name || stat?.playerName || 'Spieler',
    position: base.position || stat?.position || 'CM',
    rating,
    baseRating,
    age: Number(base.age) || 24,
    potential: Number(base.potential) || Math.max(rating, 80),
    nationality: base.nationality || '',
    teamId,
    teamName: team?.name || base.teamName || base.club || 'Super League',
    teamCode: team?.code || String(team?.name || base.teamName || 'SL').slice(0, 3).toUpperCase(),
    teamAccent: team?.accentColor || '#ffd700',
    club: team?.name || base.teamName || base.club || 'Super League',
    matches,
    goals,
    assists,
    cleanSheets,
    motmCount,
    averageRating,
    isHolo90: rating >= 90,
  };
}

function buildPromotionCards(entries, standings, tierTeams, fromLabel, toLabel) {
  const standingsByTeam = new Map((standings ?? []).map((row) => [row.teamId, row]));
  const teamsById = new Map((tierTeams ?? []).map((t) => [t.id, t]));

  return (entries ?? []).map((entry, idx) => {
    const row = standingsByTeam.get(entry.teamId) || {};
    const team = teamsById.get(entry.teamId) || {};
    const via = entry.via || (idx === 0 ? 'direct' : idx === 1 ? 'direct' : 'aufstiegsspiele');
    let badge = 'AUFSTIEGSSPIELE-SIEGER';
    let slotLabel = 'Playoff-Sieger';
    if (via === 'direct' && idx === 0) {
      badge = 'MEISTER · DIREKTAUFSTIEG';
      slotLabel = 'Platz 1 · Direkt';
    } else if (via === 'direct') {
      badge = 'VIZEMEISTER · DIREKTAUFSTIEG';
      slotLabel = 'Platz 2 · Direkt';
    } else if (via === 'projected-playoff') {
      badge = 'PLAYOFF-AUFSTEIGER';
      slotLabel = 'Aufstiegsspiele';
    }

    return {
      order: idx + 1,
      teamId: entry.teamId,
      teamName: entry.teamName || team.name || entry.teamId,
      code: team.code || String(entry.teamName || 'CLB').slice(0, 3).toUpperCase(),
      accentColor: team.accentColor || (idx === 0 ? '#ffd700' : '#e8ff00'),
      country: team.country || '',
      league: team.league || '',
      rank: Number(row.rank ?? entry.rank ?? (idx + 1)),
      points: Number(row.points ?? entry.points ?? 0),
      wins: Number(row.wins ?? 0),
      draws: Number(row.draws ?? 0),
      losses: Number(row.losses ?? 0),
      goalsFor: Number(row.goalsFor ?? 0),
      goalsAgainst: Number(row.goalsAgainst ?? 0),
      goalDifference: Number(row.goalDifference ?? entry.goalDifference ?? 0),
      via,
      badge,
      slotLabel,
      fromLabel,
      toLabel,
    };
  });
}

function computeGoldenGloveLeaderboard(league, completedMatches, playerLookup, teamsMap) {
  const teamCleanSheets = new Map();
  const teamMatches = new Map();
  const teamGoalsAgainst = new Map();

  for (const team of (league?.teams ?? [])) {
    teamCleanSheets.set(team.id, 0);
    teamMatches.set(team.id, 0);
    teamGoalsAgainst.set(team.id, 0);
  }

  for (const m of completedMatches) {
    teamMatches.set(m.homeId, (teamMatches.get(m.homeId) || 0) + 1);
    teamMatches.set(m.awayId, (teamMatches.get(m.awayId) || 0) + 1);
    teamGoalsAgainst.set(m.homeId, (teamGoalsAgainst.get(m.homeId) || 0) + m.awayScore);
    teamGoalsAgainst.set(m.awayId, (teamGoalsAgainst.get(m.awayId) || 0) + m.homeScore);
    if (m.awayScore === 0) {
      teamCleanSheets.set(m.homeId, (teamCleanSheets.get(m.homeId) || 0) + 1);
    }
    if (m.homeScore === 0) {
      teamCleanSheets.set(m.awayId, (teamCleanSheets.get(m.awayId) || 0) + 1);
    }
  }

  // Collect all goalkeepers from playerStats, draft picks, and squads
  const gkIdsByTeam = new Map();
  const allGkIds = new Set();

  for (const [pid, stat] of Object.entries(league?.playerStats ?? {})) {
    if (isGoalkeeperPosition(stat?.position || playerLookup.get(pid)?.position)) {
      allGkIds.add(pid);
      const tid = stat?.teamId || playerLookup.get(pid)?.teamId || '';
      if (tid) {
        if (!gkIdsByTeam.has(tid)) gkIdsByTeam.set(tid, []);
        gkIdsByTeam.get(tid).push(pid);
      }
    }
  }

  for (const pick of (league?.draft?.picks ?? [])) {
    const pid = String(pick?.playerId || '');
    if (!pid) continue;
    if (isGoalkeeperPosition(pick.position || playerLookup.get(pid)?.position)) {
      allGkIds.add(pid);
      if (pick.teamId) {
        if (!gkIdsByTeam.has(pick.teamId)) gkIdsByTeam.set(pick.teamId, []);
        if (!gkIdsByTeam.get(pick.teamId).includes(pid)) {
          gkIdsByTeam.get(pick.teamId).push(pid);
        }
      }
    }
  }

  // Determine each team's primary starter GK (from squad starters, appearances, or highest OVR)
  const primaryGkByTeam = new Map();
  for (const [tid, ids] of gkIdsByTeam.entries()) {
    const squadGk = league?.squads?.[tid]?.starters?.GK || league?.squads?.[tid]?.starters?.gk || '';
    if (squadGk && ids.includes(squadGk)) {
      primaryGkByTeam.set(tid, squadGk);
      continue;
    }
    const sorted = [...ids].sort((a, b) => {
      const sa = league?.playerStats?.[a];
      const sb = league?.playerStats?.[b];
      const mDiff = (Number(sb?.matches) || 0) - (Number(sa?.matches) || 0);
      if (mDiff !== 0) return mDiff;
      const ra = Number(playerLookup.get(a)?.rating ?? sa?.rating) || 70;
      const rb = Number(playerLookup.get(b)?.rating ?? sb?.rating) || 70;
      return rb - ra;
    });
    if (sorted[0]) primaryGkByTeam.set(tid, sorted[0]);
  }

  const candidates = [];
  for (const pid of allGkIds) {
    const stat = league?.playerStats?.[pid] || null;
    const entry = enrichPlayerAwardEntry(pid, stat, playerLookup, teamsMap);
    const tid = entry.teamId;
    const tMatches = teamMatches.get(tid) || 0;
    const tCleanSheets = teamCleanSheets.get(tid) || 0;
    const tConceded = teamGoalsAgainst.get(tid) || 0;
    const isPrimaryGk = Boolean(tid && primaryGkByTeam.get(tid) === pid);

    const recordedCleanSheets = Number(stat?.cleanSheets || 0);
    const appearances = Number(stat?.matches || 0);
    let derivedCleanSheets = recordedCleanSheets;

    if (tCleanSheets > 0) {
      if (appearances > 0 && tMatches > 0) {
        const share = clamp(appearances / tMatches, 0, 1);
        const fixtureBased = Math.round(tCleanSheets * share);
        // Trust explicit stat if populated; otherwise derive from fixture 0-conceded matches * GK share
        derivedCleanSheets = recordedCleanSheets > 0
          ? Math.min(appearances, Math.max(recordedCleanSheets, Math.round((recordedCleanSheets + fixtureBased) / 2)))
          : Math.min(appearances, fixtureBased);
      } else if (isPrimaryGk && appearances === 0) {
        // Fixtures were completed (e.g. manual results) without lineups recorded
        derivedCleanSheets = tCleanSheets;
      }
    }

    const effectiveMatches = appearances > 0 ? appearances : (isPrimaryGk ? tMatches : 0);
    const concededPerMatch = effectiveMatches > 0
      ? round2((tConceded * (tMatches > 0 ? clamp(effectiveMatches / tMatches, 0, 1) : 1)) / effectiveMatches)
      : 0;
    const cleanSheetRate = effectiveMatches > 0
      ? Math.round((derivedCleanSheets / effectiveMatches) * 100)
      : 0;

    candidates.push({
      ...entry,
      matches: effectiveMatches,
      cleanSheets: derivedCleanSheets,
      teamCleanSheets: tCleanSheets,
      goalsConcededPerMatch: concededPerMatch,
      cleanSheetRate,
      isPrimaryGk,
    });
  }

  // Fallback if league has no GKs in rosters at all
  if (candidates.length === 0) {
    for (const p of playerLookup.values()) {
      if (isGoalkeeperPosition(p.position)) {
        const tid = p.teamId || '';
        const tClean = teamCleanSheets.get(tid) || 0;
        const tM = teamMatches.get(tid) || 0;
        candidates.push({
          ...enrichPlayerAwardEntry(p.id, null, playerLookup, teamsMap),
          matches: tM,
          cleanSheets: tClean,
          teamCleanSheets: tClean,
          goalsConcededPerMatch: tM > 0 ? round2((teamGoalsAgainst.get(tid) || 0) / tM) : 0,
          cleanSheetRate: tM > 0 ? Math.round((tClean / tM) * 100) : 0,
          isPrimaryGk: true,
        });
      }
    }
  }

  candidates.sort((a, b) => (
    b.cleanSheets - a.cleanSheets
    || b.cleanSheetRate - a.cleanSheetRate
    || (a.goalsConcededPerMatch || 99) - (b.goalsConcededPerMatch || 99)
    || b.averageRating - a.averageRating
    || b.rating - a.rating
  ));

  return candidates.slice(0, 5);
}

function computeMostImprovedTeam(league, standings, playerLookup, teamsMap) {
  if (!standings.length) {
    return { winner: null, candidates: [] };
  }

  const ovrsByTeam = new Map();
  for (const team of (league?.teams ?? [])) {
    ovrsByTeam.set(team.id, []);
  }

  for (const pick of (league?.draft?.picks ?? [])) {
    if (!pick?.teamId) continue;
    const p = playerLookup.get(String(pick.playerId));
    const preOvr = Number(p?.baseRating ?? pick.baseRating ?? pick.rating ?? p?.rating) || 75;
    if (!ovrsByTeam.has(pick.teamId)) ovrsByTeam.set(pick.teamId, []);
    ovrsByTeam.get(pick.teamId).push(preOvr);
  }

  for (const tier of Object.values(league?.lowerTiers?.tiers ?? {})) {
    for (const team of (tier?.teams ?? [])) {
      const rosterRatings = (tier?.rosters?.[team.id] ?? [])
        .map((player) => Number(player?.baseRating ?? player?.rating) || 0)
        .filter((rating) => rating > 0);
      if (rosterRatings.length) ovrsByTeam.set(team.id, rosterRatings);
    }
  }

  const rosterExpectations = standings.map((row) => {
    const team = teamsMap.get(row.teamId);
    const list = (ovrsByTeam.get(row.teamId) || []).slice().sort((a, b) => b - a);
    const core = list.slice(0, 16);
    const avgOvr = core.length
      ? round2(core.reduce((sum, v) => sum + v, 0) / core.length)
      : Number(team?.baseStrength || 76);
    return {
      teamId: row.teamId,
      avgOvr,
    };
  });

  // Higher preseason OVR = higher expected rank (#1 = strongest roster)
  const expectedOrder = [...rosterExpectations].sort((a, b) => b.avgOvr - a.avgOvr || a.teamId.localeCompare(b.teamId));
  const expectedRankByTeam = new Map();
  const avgOvrByTeam = new Map();
  expectedOrder.forEach((item, idx) => {
    expectedRankByTeam.set(item.teamId, idx + 1);
    avgOvrByTeam.set(item.teamId, item.avgOvr);
  });

  const pointsValues = standings.map((row) => Number(row.points) || 0);
  const maxPoints = pointsValues.length ? Math.max(...pointsValues) : 0;
  const minPoints = pointsValues.length ? Math.min(...pointsValues) : 0;
  const ovrValues = rosterExpectations.map((r) => r.avgOvr);
  const maxOvr = ovrValues.length ? Math.max(...ovrValues) : 85;
  const minOvr = ovrValues.length ? Math.min(...ovrValues) : 70;
  const ovrSpan = Math.max(0.5, maxOvr - minOvr);
  const leagueAvgOvr = ovrValues.length
    ? ovrValues.reduce((sum, v) => sum + v, 0) / ovrValues.length
    : 78;

  const candidates = standings.map((row) => {
    const expectedRank = expectedRankByTeam.get(row.teamId) || row.rank;
    const actualRank = Number(row.rank) || 1;
    const rankDelta = expectedRank - actualRank;
    const rosterOvr = avgOvrByTeam.get(row.teamId) || 76;
    const normalizedOvr = clamp((rosterOvr - minOvr) / ovrSpan, 0, 1);
    const ovrExpectedPoints = minPoints + normalizedOvr * (maxPoints - minPoints);
    const rankExpectedPoints = pointsValues[expectedRank - 1] ?? row.points;
    // Blend OVR-proportional expectation (75%) with ordinal rank expectation (25%)
    const expectedPoints = ovrExpectedPoints * 0.75 + rankExpectedPoints * 0.25;
    const pointsOverExpected = round1((Number(row.points) || 0) - expectedPoints);
    const underdogBonus = Math.max(0, leagueAvgOvr - rosterOvr) * (rankDelta > 0 ? 1.15 : 0.2);
    const topFinishBonus = actualRank <= 4 ? 3 : actualRank <= 10 ? 1.5 : 0;
    const improvementScore = round2(rankDelta * 2.2 + pointsOverExpected * 1.15 + underdogBonus + topFinishBonus);
    const meta = enrichTeamMeta(row.teamId, teamsMap, row.teamName);

    return {
      ...meta,
      expectedRank,
      actualRank,
      rankDelta,
      rosterOvr,
      points: Number(row.points) || 0,
      expectedPoints: round1(expectedPoints),
      pointsOverExpected,
      wins: Number(row.wins) || 0,
      draws: Number(row.draws) || 0,
      losses: Number(row.losses) || 0,
      goalsFor: Number(row.goalsFor) || 0,
      goalsAgainst: Number(row.goalsAgainst) || 0,
      goalDifference: Number(row.goalDifference) || 0,
      improvementScore,
    };
  });

  candidates.sort((a, b) => (
    b.improvementScore - a.improvementScore
    || b.rankDelta - a.rankDelta
    || b.pointsOverExpected - a.pointsOverExpected
    || b.points - a.points
    || b.goalDifference - a.goalDifference
  ));

  return {
    winner: candidates[0] || null,
    candidates: candidates.slice(0, 3),
  };
}

function computeOverallMostImprovedTeam(league, topStandings, tier2Standings, tier3Standings, playerLookup, teamsMap) {
  const allCandidates = [
    ...computeMostImprovedTeam(league, topStandings, playerLookup, teamsMap).candidates,
    ...computeMostImprovedTeam(league, tier2Standings, playerLookup, teamsMap).candidates,
    ...computeMostImprovedTeam(league, tier3Standings, playerLookup, teamsMap).candidates,
  ];
  allCandidates.sort((a, b) => (
    b.improvementScore - a.improvementScore
    || b.rankDelta - a.rankDelta
    || b.pointsOverExpected - a.pointsOverExpected
    || b.points - a.points
    || b.goalDifference - a.goalDifference
  ));
  return {
    winner: allCandidates[0] || null,
    candidates: allCandidates.slice(0, 3),
  };
}

function computeMostImprovedPlayer(league, playerLookup, teamsMap) {
  const candidateIds = new Set([
    ...Object.keys(league?.playerStats ?? {}),
    ...Object.keys(league?.playerMatchStats ?? {}),
    ...(league?.draft?.picks ?? []).map((pk) => String(pk.playerId)),
  ]);

  const candidates = [];
  for (const pid of candidateIds) {
    if (!pid || pid.includes('-sub-')) continue;
    const stat = league?.playerStats?.[pid] || null;
    const matchDev = league?.playerMatchStats?.[pid] || null;
    const entry = enrichPlayerAwardEntry(pid, stat, playerLookup, teamsMap);

    const explicitDelta = Math.max(0, entry.rating - entry.baseRating);
    const matchBoost = Math.max(0, Number(matchDev?.matchBoost || 0));
    const matches = entry.matches;
    const avg = entry.averageRating || 0;
    const ga = entry.goals + entry.assists;

    // Derive breakout OVR delta cleanly from real matchBoost / rating change or season performance
    let ratingDelta = Math.max(explicitDelta, Math.round(matchBoost));
    if (ratingDelta === 0 && matches > 0) {
      const perfGrowth = (Math.max(0, avg - 7.0) * 1.4) + (ga * 0.035) + (entry.cleanSheets * 0.025) + (entry.age <= 23 ? 0.35 : entry.age <= 26 ? 0.15 : 0);
      ratingDelta = perfGrowth >= 0.75 ? 1 : 0;
    } else if (ratingDelta === 0 && matches === 0) {
      ratingDelta = entry.age <= 22 && entry.potential - entry.rating >= 8 ? 1 : 0;
    }
    const previousRating = Math.max(50, entry.rating - (explicitDelta > 0 ? explicitDelta : 0));
    const projectedRating = explicitDelta > 0 ? entry.rating : Math.min(98, entry.rating + ratingDelta);
    const displayPrevious = explicitDelta > 0 ? previousRating : entry.baseRating;
    const displayCurrent = explicitDelta > 0 ? entry.rating : projectedRating;

    const youthBonus = entry.age <= 21 ? 11 : entry.age <= 23 ? 8 : entry.age <= 25 ? 4 : 0;
    const underdogBonus = Math.max(0, 86 - displayPrevious) * 0.7;
    const playBonus = matches > 0 ? Math.min(18, matches * 0.45) : 0;
    const breakoutScore = round2(
      (ratingDelta * 14)
      + (matchBoost * 9)
      + (Math.max(0, avg - 6.4) * 22)
      + (entry.goals * 1.4)
      + (entry.assists * 1.25)
      + (entry.motmCount * 3.5)
      + youthBonus
      + underdogBonus
      + playBonus
    );

    candidates.push({
      ...entry,
      previousRating: displayPrevious,
      currentRating: displayCurrent,
      ratingDelta,
      matchBoost: round2(matchBoost),
      breakoutScore,
    });
  }

  candidates.sort((a, b) => (
    b.breakoutScore - a.breakoutScore
    || b.ratingDelta - a.ratingDelta
    || b.averageRating - a.averageRating
    || (b.goals + b.assists) - (a.goals + a.assists)
    || b.rating - a.rating
  ));

  return {
    winner: candidates[0] || null,
    candidates: candidates.slice(0, 3),
  };
}

function computeTopScorerAward(league, playerLookup, teamsMap) {
  const rawTop = getTopScorers(league, 6);
  let list = rawTop.map((stat) => {
    const entry = enrichPlayerAwardEntry(stat.playerId, stat, playerLookup, teamsMap);
    const goalsPerMatch = entry.matches > 0 ? round2(entry.goals / entry.matches) : 0;
    const xG = Number.isFinite(Number(stat.xG))
      ? round1(stat.xG)
      : round1(entry.goals * 0.87 + Math.min(entry.matches, 58) * 0.04);
    return {
      ...entry,
      goalsPerMatch,
      xG,
    };
  });

  if (list.length === 0) {
    const attackers = [...playerLookup.values()]
      .filter((p) => p.teamId)
      .sort((a, b) => (
        (isAttackerPosition(b.position) ? 1 : 0) - (isAttackerPosition(a.position) ? 1 : 0)
        || (Number(b.rating) || 0) - (Number(a.rating) || 0)
      ))
      .slice(0, 5);
    list = attackers.map((p) => ({
      ...enrichPlayerAwardEntry(p.id, league?.playerStats?.[p.id] || null, playerLookup, teamsMap),
      goalsPerMatch: 0,
      xG: 0,
    }));
  }

  return {
    winner: list[0] || null,
    leaderboard: list.slice(0, 5),
  };
}

function computeTopAssistsAward(league, playerLookup, teamsMap) {
  const rawTop = getTopAssisters(league, 6);
  let list = rawTop.map((stat) => {
    const entry = enrichPlayerAwardEntry(stat.playerId, stat, playerLookup, teamsMap);
    const assistsPerMatch = entry.matches > 0 ? round2(entry.assists / entry.matches) : 0;
    return {
      ...entry,
      assistsPerMatch,
    };
  });

  if (list.length === 0) {
    const creators = [...playerLookup.values()]
      .filter((p) => p.teamId)
      .sort((a, b) => (Number(b.rating) || 0) - (Number(a.rating) || 0))
      .slice(0, 5);
    list = creators.map((p) => ({
      ...enrichPlayerAwardEntry(p.id, league?.playerStats?.[p.id] || null, playerLookup, teamsMap),
      assistsPerMatch: 0,
    }));
  }

  return {
    winner: list[0] || null,
    leaderboard: list.slice(0, 5),
  };
}

function computeBallonDorAward(league, playerLookup, teamsMap, standings, knockoutChampion, goldenGloveWinner) {
  const leagueChampionId = standings[0]?.teamId || '';
  const koChampionId = knockoutChampion?.teamId || '';
  const top4Ids = new Set(standings.slice(0, 4).map((r) => r.teamId));

  const candidateIds = new Set([
    ...Object.keys(league?.playerStats ?? {}),
    ...(league?.draft?.picks ?? []).map((pk) => String(pk.playerId)),
  ]);

  const scored = [];
  for (const pid of candidateIds) {
    if (!pid || pid.includes('-sub-')) continue;
    const stat = league?.playerStats?.[pid] || null;
    const entry = enrichPlayerAwardEntry(pid, stat, playerLookup, teamsMap);
    const isGk = isGoalkeeperPosition(entry.position);
    const isDef = isDefenderPosition(entry.position);

    const trophiesWon = [];
    let teamGloryBonus = 0;
    if (entry.teamId && entry.teamId === leagueChampionId) {
      teamGloryBonus += 18;
      trophiesWon.push('Super League Meister');
    }
    if (entry.teamId && entry.teamId === koChampionId) {
      teamGloryBonus += 15;
      trophiesWon.push('K.-o.-Phase Champion');
    }
    if (entry.teamId && top4Ids.has(entry.teamId) && teamGloryBonus === 0) {
      teamGloryBonus += 8;
    }

    const csCount = goldenGloveWinner?.playerId === entry.playerId
      ? Math.max(entry.cleanSheets, goldenGloveWinner.cleanSheets || 0)
      : entry.cleanSheets;

    const avgContribution = entry.matches > 0
      ? Math.max(0, entry.averageRating - 6.0) * 34
      : Math.max(0, entry.rating - 75) * 1.1;
    const attackingContribution = entry.goals * 3.1 + entry.assists * 2.5;
    const defensiveContribution = (isGk || isDef) ? csCount * 1.9 : 0;
    const motmContribution = entry.motmCount * 5.5;
    const prestigeOvr = entry.rating * 1.45;
    const appearanceFactor = entry.matches > 0 ? Math.min(12, entry.matches * 0.22) : 0;

    const ballonDorScore = round2(
      avgContribution
      + attackingContribution
      + defensiveContribution
      + motmContribution
      + prestigeOvr
      + teamGloryBonus
      + appearanceFactor
    );

    scored.push({
      ...entry,
      cleanSheets: csCount,
      ballonDorScore,
      trophiesWonThisSeason: trophiesWon,
    });
  }

  // Fallback to top rated / highest OVR player pool if league has no picks
  if (scored.length === 0) {
    const fallbackPool = getTopRatedPlayers(league, 3, 1);
    for (const st of fallbackPool) {
      scored.push({
        ...enrichPlayerAwardEntry(st.playerId, st, playerLookup, teamsMap),
        ballonDorScore: round2((st.averageRating || 7.2) * 25),
        trophiesWonThisSeason: [],
      });
    }
  }

  scored.sort((a, b) => (
    b.ballonDorScore - a.ballonDorScore
    || (b.goals + b.assists) - (a.goals + a.assists)
    || b.averageRating - a.averageRating
    || b.rating - a.rating
  ));

  const finalistsRaw = scored.slice(0, 3);
  const totalTopScore = finalistsRaw.reduce((sum, item) => sum + Math.max(1, item.ballonDorScore), 0) || 1;
  const finalists = finalistsRaw.map((item, idx) => {
    const rawShare = (Math.max(1, item.ballonDorScore) / totalTopScore) * 100;
    // Slightly accentuate podium spread so votes look like authentic Ballon d'Or polling
    const weightedShare = idx === 0 ? rawShare * 1.16 : idx === 1 ? rawShare * 0.96 : rawShare * 0.88;
    return {
      ...item,
      podiumRank: idx + 1,
      _weighted: weightedShare,
    };
  });

  const weightSum = finalists.reduce((s, f) => s + f._weighted, 0) || 1;
  let assignedPct = 0;
  const normalizedFinalists = finalists.map((f, idx) => {
    const pct = idx === finalists.length - 1
      ? Math.max(1, 100 - assignedPct)
      : Math.max(1, Math.round((f._weighted / weightSum) * 100));
    assignedPct += pct;
    const { _weighted, ...rest } = f;
    return {
      ...rest,
      voteSharePct: pct,
    };
  });

  return {
    winner: normalizedFinalists[0] || null,
    finalists: normalizedFinalists,
  };
}

/**
 * Computes the complete 9-stage Season Recap Gala dataset from the finished season.
 * Gracefully falls back when match/player stats are sparse.
 */
export function buildSeasonRecapData(league, players = []) {
  const safeLeague = league || {};
  const season = safeLeague.season || '2026/27';
  const nextSeason = getNextSeasonLabel(season);
  const ensured = ensureLeagueTiers(safeLeague).league;
  const awardLeague = buildAllTierAwardLeague(ensured);
  const teamsMap = new Map((awardLeague.teams ?? []).map((t) => [t.id, t]));
  const playerLookup = buildPlayerLookup(awardLeague, players);
  const completedMatches = getAllCompletedMatches(awardLeague);
  const standings = rankTeamsFromResults(safeLeague.teams ?? [], safeLeague.matchHistory ?? []);
  const promotionRelegation = resolveSeasonPromotionRelegation(ensured);

  const tier2 = ensured?.lowerTiers?.tiers?.['tier-2'];
  const tier3 = ensured?.lowerTiers?.tiers?.['tier-3'];
  const tier2Standings = getTierStandings(ensured, 'tier-2');
  const tier3Standings = getTierStandings(ensured, 'tier-3');

  const promotedToTier2 = buildPromotionCards(
    promotionRelegation.tier3Promoted,
    tier3Standings,
    tier3?.teams ?? [],
    'Tier 3 · League One',
    'Tier 2 · Championship',
  );

  const promotedToTier1 = buildPromotionCards(
    promotionRelegation.tier2Promoted,
    tier2Standings,
    tier2?.teams ?? [],
    'Tier 2 · Championship',
    'Tier 1 · Super League',
  );

  const assistsAward = computeTopAssistsAward(awardLeague, playerLookup, teamsMap);
  const goldenGloveList = computeGoldenGloveLeaderboard(awardLeague, completedMatches, playerLookup, teamsMap);
  const mostImprovedTeam = computeOverallMostImprovedTeam(awardLeague, standings, tier2Standings, tier3Standings, playerLookup, teamsMap);
  const mostImprovedPlayer = computeMostImprovedPlayer(awardLeague, playerLookup, teamsMap);
  const topScorer = computeTopScorerAward(awardLeague, playerLookup, teamsMap);

  const leagueChampRow = standings[0] || null;
  const runnerUpRow = standings[1] || null;
  const superLeagueChampion = leagueChampRow
    ? {
      ...enrichTeamMeta(leagueChampRow.teamId, teamsMap, leagueChampRow.teamName),
      rank: 1,
      points: leagueChampRow.points,
      wins: leagueChampRow.wins,
      draws: leagueChampRow.draws,
      losses: leagueChampRow.losses,
      goalsFor: leagueChampRow.goalsFor,
      goalsAgainst: leagueChampRow.goalsAgainst,
      goalDifference: leagueChampRow.goalDifference,
    }
    : null;

  const runnerUp = runnerUpRow
    ? {
      ...enrichTeamMeta(runnerUpRow.teamId, teamsMap, runnerUpRow.teamName),
      rank: 2,
      points: runnerUpRow.points,
      goalDifference: runnerUpRow.goalDifference,
    }
    : null;

  const rawKoChamp = safeLeague.knockout?.champion || null;
  const knockoutChampion = rawKoChamp
    ? {
      ...enrichTeamMeta(rawKoChamp.teamId, teamsMap, rawKoChamp.teamName),
      seed: rawKoChamp.seed ?? null,
      runnerUpTeamId: rawKoChamp.runnerUpTeamId || '',
      runnerUpTeamName: rawKoChamp.runnerUpTeamName || '',
      isProjected: false,
    }
    : (superLeagueChampion
      ? {
        ...superLeagueChampion,
        seed: 1,
        runnerUpTeamId: runnerUp?.teamId || '',
        runnerUpTeamName: runnerUp?.teamName || '',
        isProjected: true,
      }
      : null);

  const isDoubleWinner = Boolean(
    superLeagueChampion
    && knockoutChampion
    && !knockoutChampion.isProjected
    && superLeagueChampion.teamId === knockoutChampion.teamId
  );

  const ballonDor = computeBallonDorAward(
    awardLeague,
    playerLookup,
    teamsMap,
    standings,
    knockoutChampion,
    goldenGloveList[0] || null,
  );

  const totalGoals = completedMatches.reduce((sum, m) => sum + m.homeScore + m.awayScore, 0);
  const totalMatches = completedMatches.length;
  const avgGoalsPerMatch = totalMatches > 0 ? round2(totalGoals / totalMatches) : 0;
  const humanCount = getHumanManagerTeams(safeLeague).length;

  const stages = SEASON_RECAP_STAGES.map((stage) => ({
    ...stage,
    season,
  }));

  return {
    season,
    nextSeason,
    leagueName: safeLeague.name || 'Super League',
    generatedAt: new Date().toISOString(),
    stages,
    stageOrder: SEASON_RECAP_STAGES.map((s) => s.id),
    welcome: {
      season,
      nextSeason,
      kicker: `SAISON ${season} · OFFIZIELLE GALA`,
      headline: 'Willkommen im Season Recap',
      subtitle: 'Die großen Aufsteiger, Durchstarter, Champions und der prestigeträchtige Ballon d\'Or der Saison.',
      stats: {
        matchesPlayed: totalMatches,
        totalGoals,
        avgGoalsPerMatch,
        humanManagers: humanCount,
        totalClubs: (safeLeague.teams?.length || 30) + (tier2?.teams?.length || 20) + (tier3?.teams?.length || 20),
      },
    },
    promotedTier2: {
      fromTier: 'tier-3',
      toTier: 'tier-2',
      title: 'Aufsteiger in Tier 2',
      subtitle: 'Direktaufsteiger #1 & #2 sowie der dramatische Sieger der Aufstiegsspiele aus Tier 3.',
      teams: promotedToTier2,
      playoffWinner: promotionRelegation.tier3PlayoffWinner || null,
      relegatedDown: promotionRelegation.tier2Relegated || [],
    },
    promotedTier1: {
      fromTier: 'tier-2',
      toTier: 'tier-1',
      title: 'Aufsteiger in die Super League',
      subtitle: 'Die drei neuen Herausforderer für die höchste europäische Spielklasse.',
      teams: promotedToTier1,
      playoffWinner: promotionRelegation.tier2PlayoffWinner || null,
      relegatedFromTier1: promotionRelegation.tier1Relegated || [],
    },
    assistsCleanSheets: {
      topAssister: assistsAward.winner,
      topAssisters: assistsAward.leaderboard,
      goldenGlove: goldenGloveList[0] || null,
      topCleanSheets: goldenGloveList,
    },
    mostImprovedTeam,
    mostImprovedPlayer,
    topScorer,
    champions: {
      superLeagueChampion,
      runnerUp,
      knockoutChampion,
      isDoubleWinner,
      standingsTop4: standings.slice(0, 4).map((row) => ({
        ...enrichTeamMeta(row.teamId, teamsMap, row.teamName),
        rank: row.rank,
        points: row.points,
        wins: row.wins,
        draws: row.draws,
        losses: row.losses,
        goalsFor: row.goalsFor,
        goalsAgainst: row.goalsAgainst,
        goalDifference: row.goalDifference,
      })),
    },
    ballonDor,
  };
}

/**
 * Extracts permanent trophy cabinet records from a Season Recap dataset for `league.trophyCabinet[]`.
 */
export function extractSeasonTrophyRecords(recapData, league = null, { awardedAt = new Date().toISOString() } = {}) {
  const data = recapData || (league ? buildSeasonRecapData(league) : null);
  if (!data) return [];

  const season = data.season || league?.season || '2026/27';
  const seasonSlug = slugify(season);
  const records = [];

  const pushRecord = ({
    type,
    title,
    winnerTeamId = '',
    winnerTeamName = '',
    winnerPlayerId = '',
    winnerPlayerName = '',
    statLine = '',
    suffix = '',
  }) => {
    if (!winnerTeamId && !winnerPlayerId) return;
    const idTail = slugify(suffix || winnerPlayerId || winnerTeamId || title);
    records.push({
      id: `trophy-${seasonSlug}-${type}-${idTail}`,
      type,
      title,
      season,
      winnerTeamId: String(winnerTeamId || ''),
      winnerTeamName: String(winnerTeamName || ''),
      winnerPlayerId: String(winnerPlayerId || ''),
      winnerPlayerName: String(winnerPlayerName || ''),
      statLine: String(statLine || ''),
      awardedAt,
    });
  };

  // 1. Super League Champion
  const slChamp = data.champions?.superLeagueChampion;
  if (slChamp) {
    pushRecord({
      type: 'super-league',
      title: 'Super League Meisterschale',
      winnerTeamId: slChamp.teamId,
      winnerTeamName: slChamp.teamName,
      statLine: `${slChamp.points} Pkt · ${slChamp.wins}S ${slChamp.draws}U ${slChamp.losses}N · TD ${slChamp.goalDifference >= 0 ? `+${slChamp.goalDifference}` : slChamp.goalDifference}`,
      suffix: slChamp.teamId,
    });
  }

  // 2. Knockout Champion
  const koChamp = data.champions?.knockoutChampion;
  if (koChamp && !koChamp.isProjected) {
    pushRecord({
      type: 'knockout',
      title: 'Champions K.-o.-Pokal',
      winnerTeamId: koChamp.teamId,
      winnerTeamName: koChamp.teamName,
      statLine: koChamp.runnerUpTeamName
        ? `Finalsieg gegen ${koChamp.runnerUpTeamName}`
        : `K.-o.-Phase Sieger ${season}`,
      suffix: koChamp.teamId,
    });
  }

  // 3. Ballon d'Or
  const bdWinner = data.ballonDor?.winner;
  if (bdWinner) {
    pushRecord({
      type: 'ballon-dor',
      title: "Ballon d'Or",
      winnerTeamId: bdWinner.teamId,
      winnerTeamName: bdWinner.teamName,
      winnerPlayerId: bdWinner.playerId,
      winnerPlayerName: bdWinner.playerName,
      statLine: `${bdWinner.goals} Tore · ${bdWinner.assists} Vorlagen · Ø ${bdWinner.averageRating ? bdWinner.averageRating.toFixed(2) : '—'} · ${bdWinner.voteSharePct || 0}% Stimmen`,
      suffix: bdWinner.playerId,
    });
  }

  // 4. Golden Boot (Top Scorer)
  const scorer = data.topScorer?.winner;
  if (scorer) {
    pushRecord({
      type: 'golden-boot',
      title: 'Goldener Schuh · Torschützenkönig',
      winnerTeamId: scorer.teamId,
      winnerTeamName: scorer.teamName,
      winnerPlayerId: scorer.playerId,
      winnerPlayerName: scorer.playerName,
      statLine: `${scorer.goals} Tore in ${scorer.matches} Spielen · ${scorer.xG ?? 0} xG`,
      suffix: scorer.playerId,
    });
  }

  // 5. Top Assists
  const assister = data.assistsCleanSheets?.topAssister;
  if (assister) {
    pushRecord({
      type: 'top-assists',
      title: 'Bester Vorlagengeber',
      winnerTeamId: assister.teamId,
      winnerTeamName: assister.teamName,
      winnerPlayerId: assister.playerId,
      winnerPlayerName: assister.playerName,
      statLine: `${assister.assists} Vorlagen in ${assister.matches} Spielen`,
      suffix: assister.playerId,
    });
  }

  // 6. Golden Glove
  const glove = data.assistsCleanSheets?.goldenGlove;
  if (glove) {
    pushRecord({
      type: 'golden-glove',
      title: 'Goldener Handschuh',
      winnerTeamId: glove.teamId,
      winnerTeamName: glove.teamName,
      winnerPlayerId: glove.playerId,
      winnerPlayerName: glove.playerName,
      statLine: `${glove.cleanSheets} Zu-Null-Spiele in ${glove.matches} Einsätzen`,
      suffix: glove.playerId,
    });
  }

  // 7. Most Improved Team
  const improvedTeam = data.mostImprovedTeam?.winner;
  if (improvedTeam) {
    pushRecord({
      type: 'most-improved-team',
      title: 'Most Improved Team',
      winnerTeamId: improvedTeam.teamId,
      winnerTeamName: improvedTeam.teamName,
      statLine: `Platz #${improvedTeam.actualRank} (erwartet #${improvedTeam.expectedRank}) · ${improvedTeam.points} Pkt`,
      suffix: improvedTeam.teamId,
    });
  }

  // 8. Promotions (Tier 2 -> Tier 1 & Tier 3 -> Tier 2 champions + playoff winners)
  for (const club of (data.promotedTier1?.teams ?? [])) {
    pushRecord({
      type: 'promotion',
      title: club.via === 'aufstiegsspiele'
        ? 'Aufstieg in die Super League (Aufstiegsspiele)'
        : club.order === 1
          ? 'Tier-2-Meister · Aufstieg in die Super League'
          : 'Aufstieg in die Super League',
      winnerTeamId: club.teamId,
      winnerTeamName: club.teamName,
      statLine: `${club.points} Pkt · ${club.badge}`,
      suffix: `t1-${club.teamId}`,
    });
  }

  const tier3Champ = data.promotedTier2?.teams?.[0];
  if (tier3Champ) {
    pushRecord({
      type: 'promotion',
      title: 'Tier-3-Meister · Aufstieg in Tier 2',
      winnerTeamId: tier3Champ.teamId,
      winnerTeamName: tier3Champ.teamName,
      statLine: `${tier3Champ.points} Pkt · ${tier3Champ.badge}`,
      suffix: `t2-${tier3Champ.teamId}`,
    });
  }

  return records;
}

/**
 * Pure helper to merge extracted trophy records into `league.trophyCabinet[]` without duplicates.
 */
export function mergeSeasonTrophyRecords(league, records = []) {
  if (!league) return league;
  const next = structuredClone(league);
  const existing = Array.isArray(next.trophyCabinet) ? next.trophyCabinet : [];
  const byId = new Map(existing.map((r) => [r.id, r]));
  for (const record of (Array.isArray(records) ? records : [])) {
    if (!record?.id) continue;
    byId.set(record.id, { ...record });
  }
  next.trophyCabinet = [...byId.values()];
  return next;
}

/**
 * Returns the full two-stage all-human Ready Gate status for a league and active manager.
 */
export function getSeasonRecapGateStatus(league, managerTeamId = '') {
  const season = league?.season || '2026/27';
  const humanTeams = getHumanManagerTeams(league);
  const humanTeamIds = humanTeams.map((t) => t.id);

  const storedGate = league?.seasonRecapGate && league.seasonRecapGate.season === season
    ? league.seasonRecapGate
    : null;

  const isOpen = Boolean(league?.activeSeasonRecap?.open && (!league.activeSeasonRecap.season || league.activeSeasonRecap.season === season));

  const enterMap = {};
  const nextMap = {};
  for (const tid of humanTeamIds) {
    enterMap[tid] = Boolean(storedGate?.stages?.['enter-recap']?.readyByTeamId?.[tid]);
    nextMap[tid] = Boolean(storedGate?.stages?.['next-season']?.readyByTeamId?.[tid]);
  }

  const enterReadyIds = humanTeamIds.filter((tid) => enterMap[tid]);
  const nextReadyIds = humanTeamIds.filter((tid) => nextMap[tid]);
  const totalHumans = humanTeamIds.length;

  const enterRecap = {
    stage: 'enter-recap',
    readyByTeamId: enterMap,
    readyTeamIds: enterReadyIds,
    readyCount: enterReadyIds.length,
    totalRequired: totalHumans,
    allReady: totalHumans > 0 && enterReadyIds.length === totalHumans,
    myReady: Boolean(managerTeamId && enterMap[managerTeamId]),
  };

  const nextSeason = {
    stage: 'next-season',
    readyByTeamId: nextMap,
    readyTeamIds: nextReadyIds,
    readyCount: nextReadyIds.length,
    totalRequired: totalHumans,
    allReady: totalHumans > 0 && nextReadyIds.length === totalHumans,
    myReady: Boolean(managerTeamId && nextMap[managerTeamId]),
  };

  const activeStage = storedGate?.stage
    ? normalizeStage(storedGate.stage)
    : (isOpen ? 'next-season' : 'enter-recap');
  const activeStageInfo = activeStage === 'next-season' ? nextSeason : enterRecap;

  return {
    season,
    stage: activeStage,
    isInitialized: Boolean(storedGate),
    isOpen,
    stepIndex: Number(league?.activeSeasonRecap?.stepIndex || 0),
    humanTeamIds,
    totalHumans,
    enterRecap,
    nextSeason,
    readyCount: activeStageInfo.readyCount,
    totalRequired: activeStageInfo.totalRequired,
    allReady: activeStageInfo.allReady,
    myReady: activeStageInfo.myReady,
    readyForRecap: enterRecap.allReady || isOpen,
    readyForNextSeason: nextSeason.allReady,
    managers: humanTeams.map((team) => {
      const words = String(team.name || 'SL').trim().split(/\s+/).filter(Boolean);
      const derivedCode = words.length >= 2 && words[0].length <= 3
        ? (words[0].slice(0, 2) + words[1].slice(0, 1)).toUpperCase()
        : String(team.name || 'SL').replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase();
      return {
        teamId: team.id,
        teamName: team.name,
        code: (team.code && team.code.trim().length >= 2) ? team.code.trim().toUpperCase() : (derivedCode || 'SL'),
        managerName: team.managerName || team.name,
        enterRecapReady: Boolean(enterMap[team.id]),
        nextSeasonReady: Boolean(nextMap[team.id]),
      };
    }),
  };
}

function ensureGateStructure(nextLeague, stage, actorTeamId, now) {
  const season = nextLeague.season || '2026/27';
  const humanTeamIds = getHumanManagerTeams(nextLeague).map((t) => t.id);

  if (!nextLeague.seasonRecapGate || nextLeague.seasonRecapGate.season !== season) {
    nextLeague.seasonRecapGate = {
      id: `recap-gate-${slugify(season)}`,
      season,
      stage: normalizeStage(stage),
      createdByTeamId: actorTeamId || '',
      createdAt: now,
      updatedAt: now,
      requiredTeamIds: humanTeamIds,
      stages: {
        'enter-recap': { readyByTeamId: {}, completedAt: null },
        'next-season': { readyByTeamId: {}, completedAt: null },
      },
    };
  } else {
    nextLeague.seasonRecapGate.requiredTeamIds = humanTeamIds;
    nextLeague.seasonRecapGate.stage = normalizeStage(stage);
    nextLeague.seasonRecapGate.updatedAt = now;
    nextLeague.seasonRecapGate.stages ??= {
      'enter-recap': { readyByTeamId: {}, completedAt: null },
      'next-season': { readyByTeamId: {}, completedAt: null },
    };
    nextLeague.seasonRecapGate.stages['enter-recap'] ??= { readyByTeamId: {}, completedAt: null };
    nextLeague.seasonRecapGate.stages['next-season'] ??= { readyByTeamId: {}, completedAt: null };
  }

  return nextLeague.seasonRecapGate;
}

/**
 * Initializes (or transitions) the 2-stage Season Recap All-Human Ready Gate.
 * If `actorTeamId` is a human manager and `markActorReady` is true (default when actorTeamId provided),
 * that manager is immediately marked ready for `stage`.
 */
export function createSeasonRecapGate(
  league,
  {
    stage = 'enter-recap',
    actorTeamId = '',
    markActorReady = Boolean(actorTeamId),
    players = [],
    now = new Date().toISOString(),
  } = {},
) {
  if (!league) {
    return { league, error: 'Keine aktive Liga vorhanden.' };
  }
  if (!VALID_GATE_STAGES.includes(stage)) {
    return { league, error: 'Ungültige Season-Recap-Phase (nur enter-recap oder next-season).' };
  }
  if (!isSeasonReadyForRollover(league)) {
    return { league, error: 'Der Season Recap wird erst nach Abschluss der Ligaspiele, der K.-o.-Phase und beider Aufstiegsspiele freigeschaltet.' };
  }

  const humanTeams = getHumanManagerTeams(league);
  if (!humanTeams.length) {
    return { league, error: 'Keine menschlichen Manager in dieser Liga gefunden.' };
  }
  const humanIds = humanTeams.map((t) => t.id);

  if (actorTeamId && !humanIds.includes(actorTeamId)) {
    return { league, error: 'Nur menschliche Manager können den Season-Recap-Status setzen.' };
  }

  const next = structuredClone(league);
  const gate = ensureGateStructure(next, stage, actorTeamId, now);

  if (actorTeamId && markActorReady) {
    gate.stages[stage].readyByTeamId[actorTeamId] = now;
  }

  let openedRecap = false;
  let status = getSeasonRecapGateStatus(next, actorTeamId);

  if (stage === 'enter-recap' && status.enterRecap.allReady) {
    gate.stages['enter-recap'].completedAt = now;
    gate.stage = 'next-season';
    const recapData = buildSeasonRecapData(next, players);
    next.activeSeasonRecap = {
      open: true,
      season: next.season || '2026/27',
      openedAt: now,
      stepIndex: 0,
      data: recapData,
    };
    const trophies = extractSeasonTrophyRecords(recapData, next, { awardedAt: now });
    const merged = mergeSeasonTrophyRecords(next, trophies);
    next.trophyCabinet = merged.trophyCabinet;
    openedRecap = true;
    status = getSeasonRecapGateStatus(next, actorTeamId);
  } else if (stage === 'next-season' && status.nextSeason.allReady) {
    gate.stages['next-season'].completedAt = now;
    status = getSeasonRecapGateStatus(next, actorTeamId);
  }

  return {
    league: next,
    gate: next.seasonRecapGate,
    status,
    openedRecap,
    readyForRecap: status.readyForRecap,
    readyForNextSeason: status.readyForNextSeason,
  };
}

/**
 * Toggles (or sets) a human manager's Ready state for `'enter-recap'` or `'next-season'`.
 * - Stage 1 (`'enter-recap'`): Once ALL human managers are ready, opens `league.activeSeasonRecap` synchronously.
 * - Stage 2 (`'next-season'`): Once ALL human managers are ready, returns `readyForNextSeason: true`.
 */
export function toggleSeasonRecapReady(
  league,
  managerTeamId,
  {
    stage = 'enter-recap',
    ready = null,
    players = [],
    now = new Date().toISOString(),
  } = {},
) {
  if (!league) {
    return { league, error: 'Keine aktive Liga vorhanden.' };
  }
  if (!VALID_GATE_STAGES.includes(stage)) {
    return { league, error: 'Ungültige Season-Recap-Phase (nur enter-recap oder next-season).' };
  }
  if (!isSeasonReadyForRollover(league)) {
    return { league, error: 'Der Season Recap wird erst nach Abschluss der Ligaspiele, der K.-o.-Phase und beider Aufstiegsspiele freigeschaltet.' };
  }

  const humanTeams = getHumanManagerTeams(league);
  const humanIds = humanTeams.map((t) => t.id);
  if (!humanIds.length) {
    return { league, error: 'Keine menschlichen Manager in dieser Liga gefunden.' };
  }
  if (!managerTeamId || !humanIds.includes(managerTeamId)) {
    return { league, error: 'Nur menschliche Manager dieser Liga können sich bereit melden.' };
  }

  const next = structuredClone(league);
  const gate = ensureGateStructure(next, stage, managerTeamId, now);
  const stageBucket = gate.stages[stage];
  const wasReady = Boolean(stageBucket.readyByTeamId[managerTeamId]);
  const nextReady = typeof ready === 'boolean' ? ready : !wasReady;

  if (nextReady) {
    stageBucket.readyByTeamId[managerTeamId] = now;
  } else {
    delete stageBucket.readyByTeamId[managerTeamId];
    stageBucket.completedAt = null;
  }

  let openedRecap = false;
  let status = getSeasonRecapGateStatus(next, managerTeamId);

  if (stage === 'enter-recap' && status.enterRecap.allReady) {
    stageBucket.completedAt = now;
    gate.stage = 'next-season';
    const recapData = next.activeSeasonRecap?.data && next.activeSeasonRecap?.season === (next.season || '2026/27')
      ? next.activeSeasonRecap.data
      : buildSeasonRecapData(next, players);
    next.activeSeasonRecap = {
      open: true,
      season: next.season || '2026/27',
      openedAt: next.activeSeasonRecap?.openedAt || now,
      stepIndex: Number(next.activeSeasonRecap?.stepIndex || 0),
      data: recapData,
    };
    const trophies = extractSeasonTrophyRecords(recapData, next, { awardedAt: now });
    const merged = mergeSeasonTrophyRecords(next, trophies);
    next.trophyCabinet = merged.trophyCabinet;
    openedRecap = true;
    status = getSeasonRecapGateStatus(next, managerTeamId);
  } else if (stage === 'next-season' && status.nextSeason.allReady) {
    stageBucket.completedAt = now;
    status = getSeasonRecapGateStatus(next, managerTeamId);
  }

  return {
    league: next,
    gate: next.seasonRecapGate,
    status,
    isReady: nextReady,
    openedRecap,
    readyForRecap: status.readyForRecap,
    readyForNextSeason: status.readyForNextSeason,
  };
}

/**
 * Pure helper to update the current ceremony step index (`0..8`) on `league.activeSeasonRecap`.
 */
export function setSeasonRecapStep(league, stepIndex = 0) {
  if (!league?.activeSeasonRecap) return league;
  const next = structuredClone(league);
  next.activeSeasonRecap.stepIndex = clamp(Math.round(Number(stepIndex) || 0), 0, SEASON_RECAP_STAGES.length - 1);
  return next;
}

/**
 * Pure helper to reset/clear Season Recap gate & overlay after advancing to the next season.
 */
export function clearSeasonRecapState(league) {
  if (!league) return league;
  const next = structuredClone(league);
  delete next.activeSeasonRecap;
  delete next.seasonRecapGate;
  return next;
}
