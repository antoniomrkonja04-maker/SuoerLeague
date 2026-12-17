import { calculateMatchDevelopmentPulse, simulateOpenFootballMatch } from './open-football-sim.mjs';
import { advanceScoutingAssignments } from './scouting-talent-core.mjs';
import { advanceScoutContractsAndOffers } from './scouts-core.mjs';
import {
  canAdminSimulate,
  getHumanManagerTeams,
  isSimConsentApproved,
} from './sim-consent-core.mjs';

export const SEASON_START = '2026-08-01';

function addDays(isoDate, days) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function isValidIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function isDraftComplete(league, players = []) {
  if (league?.draft?.completed === true || (Array.isArray(league?.seasonHistory) && league.seasonHistory.length > 0)) {
    return true;
  }
  if (!players.length) return false;
  const picks = league?.draft?.picks ?? [];
  const teamCount = league?.teams?.length || league?.draft?.order?.length || league?.config?.teamCount || 30;
  const targetPicks = Math.min(players.length, Math.max(1, teamCount) * 30);
  const draftedIds = new Set(picks.map((pick) => pick.playerId));
  const validDraftedCount = players.filter((player) => draftedIds.has(player.id)).length;
  return validDraftedCount >= targetPicks;
}

export function buildSchedule(teams, startDate = SEASON_START, season = '2026/27') {
  if (!Array.isArray(teams) || teams.length < 4 || teams.length % 2 !== 0) return [];
  const teamIds = teams.map((team) => team?.id).filter(Boolean);
  if (teamIds.length !== teams.length || new Set(teamIds).size !== teams.length) return [];
  if (!isValidIsoDate(startDate)) return [];
  // Standard Berger tables for any even N >= 4 (M = N - 1): guarantees every club alternates H/A cleanly (max 2 consecutive H or A)
  const n = teamIds.length;
  const m = n - 1;
  const half = n / 2;
  const fixedId = teamIds[m];
  const ring = teamIds.slice(0, m);
  const firstLeg = [];
  for (let round = 0; round < m; round += 1) {
    const date = addDays(startDate, round * 4);
    const startIdx = (round * half) % m;
    // Pair 0: fixed team alternates Home/Away every round (odd rounds give ring team Home so max streak is strictly <= 2)
    const firstOpponent = ring[startIdx];
    const [pair0Home, pair0Away] = round % 2 === 1
      ? [firstOpponent, fixedId]
      : [fixedId, firstOpponent];
    firstLeg.push({
      id: `${season}-r${round + 1}-${pair0Home}-${pair0Away}`,
      round: round + 1,
      date,
      homeId: pair0Home,
      awayId: pair0Away,
      status: 'scheduled',
    });
    // Remaining pairs: Berger stride +half flips every ring team between a-side (Home) and b-side (Away) each round (max streak = 2)
    for (let k = 1; k < half; k += 1) {
      const homeId = ring[(startIdx + k) % m];
      const awayId = ring[(startIdx + m - k) % m];
      firstLeg.push({
        id: `${season}-r${round + 1}-${homeId}-${awayId}`,
        round: round + 1,
        date,
        homeId,
        awayId,
        status: 'scheduled',
      });
    }
  }
  const secondLeg = firstLeg.map((fixture) => {
    const round = fixture.round + m;
    const homeId = fixture.awayId;
    const awayId = fixture.homeId;
    return { id: `${season}-r${round}-${homeId}-${awayId}`, round, date: addDays(startDate, (round - 1) * 4), homeId, awayId, status: 'scheduled' };
  });
  return [...firstLeg, ...secondLeg];
}

export function ensureCalendar(league, startDate = SEASON_START) {
  if (!league || !Array.isArray(league.teams) || league.teams.length < 4 || league.teams.length % 2 !== 0) {
    return { error: 'Für den Kalender wird eine gerade Teamanzahl (mindestens 4 Teams) benötigt.' };
  }
  if (Array.isArray(league.schedule) && league.schedule.length) {
    if (league.currentHour === undefined || league.currentHour === null) {
      return {
        league: {
          ...league,
          currentHour: 6,
        },
      };
    }
    return { league };
  }
  const season = league.season || '2026/27';
  const schedule = buildSchedule(league.teams, startDate, season);
  if (!schedule.length) return { error: 'Der Spielplan konnte nicht erstellt werden.' };
  return {
    league: {
      ...league,
      schedule,
      currentDate: league.currentDate || addDays(schedule[0].date, -1),
      currentHour: league.currentHour ?? 6,
      matchHistory: league.matchHistory ?? [],
    },
  };
}

export function teamStrength(league, teamId) {
  const ratings = (league?.draft?.picks ?? [])
    .filter((pick) => pick.teamId === teamId)
    .map((pick) => Number(pick.rating))
    .filter((rating) => Number.isFinite(rating) && rating > 0);
  return ratings.length ? ratings.reduce((sum, value) => sum + value, 0) / ratings.length : 70;
}

export function simulateFixture(league, fixture, playerPool = [], customSeedSuffix = '') {
  return simulateOpenFootballMatch(league, fixture, playerPool, customSeedSuffix);
}

export function simulateFixtureMultiSeed(league, fixture, seedCount = 50) {
  const runs = Math.max(1, Math.min(200, Number(seedCount) || 50));
  let homeWins = 0;
  let draws = 0;
  let awayWins = 0;
  let homeGoalsSum = 0;
  let awayGoalsSum = 0;
  let homeXgSum = 0;
  let awayXgSum = 0;
  let homePossSum = 0;
  const scorerTotals = new Map();

  for (let s = 1; s <= runs; s += 1) {
    const sim = simulateFixture(league, fixture, [], `mc-${s}`);
    if (sim.homeScore > sim.awayScore) homeWins += 1;
    else if (sim.homeScore === sim.awayScore) draws += 1;
    else awayWins += 1;

    homeGoalsSum += sim.homeScore;
    awayGoalsSum += sim.awayScore;
    homeXgSum += sim.stats.xG.home;
    awayXgSum += sim.stats.xG.away;
    homePossSum += sim.stats.possession.home;

    for (const ev of sim.events) {
      if (ev.type === 'goal' && ev.player) {
        const key = `${ev.teamId}:${ev.player}`;
        const prev = scorerTotals.get(key) || { player: ev.player, teamId: ev.teamId, teamName: ev.teamName, position: ev.position, goals: 0 };
        prev.goals += 1;
        scorerTotals.set(key, prev);
      }
    }
  }

  const topScorers = [...scorerTotals.values()]
    .sort((a, b) => b.goals - a.goals)
    .slice(0, 6)
    .map((item) => ({
      ...item,
      goalsPerMatch: Number((item.goals / runs).toFixed(2)),
    }));

  return {
    runs,
    homeWins,
    draws,
    awayWins,
    homeWinPct: Math.round((homeWins / runs) * 100),
    drawPct: Math.round((draws / runs) * 100),
    awayWinPct: Math.round((awayWins / runs) * 100),
    avgHomeGoals: Number((homeGoalsSum / runs).toFixed(2)),
    avgAwayGoals: Number((awayGoalsSum / runs).toFixed(2)),
    avgHomeXg: Number((homeXgSum / runs).toFixed(2)),
    avgAwayXg: Number((awayXgSum / runs).toFixed(2)),
    avgHomePossession: Math.round(homePossSum / runs),
    avgAwayPossession: 100 - Math.round(homePossSum / runs),
    topScorers,
  };
}

export function isHumanVsHumanFixture(league, fixture) {
  if (!league || !fixture) return false;
  const home = league.teams?.find((team) => team.id === fixture.homeId);
  const away = league.teams?.find((team) => team.id === fixture.awayId);
  return home?.managerType === 'human' && away?.managerType === 'human';
}

export function hasDualHumanConsent(fixture) {
  if (!fixture) return false;
  if (fixture.humanConsentGranted) return true;
  const approvals = fixture.humanApprovals ?? {};
  return Boolean(approvals[fixture.homeId] && approvals[fixture.awayId]);
}

export function getBlockingHumanFixtures(league, upToDate = league?.currentDate) {
  if (!league?.schedule?.length || !upToDate) return [];
  return league.schedule.filter((fixture) => (
    fixture.date <= upToDate
    && fixture.status !== 'completed'
    && isHumanVsHumanFixture(league, fixture)
    && !hasDualHumanConsent(fixture)
  ));
}

export function approveHumanFixture(
  league,
  fixtureId,
  managerTeamId,
  { approveBoth = false, consentRequestId = '', now = new Date().toISOString() } = {},
) {
  if (!league?.schedule?.length) return { league, error: 'Kein Spielplan vorhanden.' };
  const fixture = league.schedule.find((entry) => entry.id === fixtureId);
  if (!fixture) return { league, error: 'Dieses Spiel wurde im Spielplan nicht gefunden.' };
  if (!isHumanVsHumanFixture(league, fixture)) {
    return { league, error: 'Nur Mensch-gegen-Mensch-Spiele benötigen eine Spieltags-Zustimmung.' };
  }
  const isParticipant = managerTeamId === fixture.homeId || managerTeamId === fixture.awayId;
  const hasApprovedConsent = isSimConsentApproved(league, {
    type: 'human-match',
    requestId: consentRequestId,
    fixtureId,
  });

  if (approveBoth) {
    if (!hasApprovedConsent) {
      return {
        league,
        error: 'Beide beteiligten Manager müssen diesem 1v1-Duell ausdrücklich zustimmen (60-Sekunden-Anfrage senden).',
        requiresSimConsent: true,
        consentType: 'human-match',
      };
    }
  } else if (!isParticipant) {
    return {
      league,
      error: 'Nur beteiligte Manager können ihre eigene Spieltags-Zustimmung für dieses Duell erteilen.',
    };
  }

  const next = structuredClone(league);
  const nextFixture = next.schedule.find((entry) => entry.id === fixtureId);
  nextFixture.humanApprovals = { ...(nextFixture.humanApprovals ?? {}) };

  if (approveBoth && hasApprovedConsent) {
    nextFixture.humanApprovals[nextFixture.homeId] = { approvedAt: now, by: nextFixture.homeId };
    nextFixture.humanApprovals[nextFixture.awayId] = { approvedAt: now, by: nextFixture.awayId };
  } else if (isParticipant) {
    if (nextFixture.humanApprovals[managerTeamId]) {
      delete nextFixture.humanApprovals[managerTeamId];
    } else {
      nextFixture.humanApprovals[managerTeamId] = { approvedAt: now, by: managerTeamId };
    }
  }

  nextFixture.humanConsentGranted = Boolean(
    nextFixture.humanApprovals[nextFixture.homeId] && nextFixture.humanApprovals[nextFixture.awayId],
  );
  return {
    league: next,
    fixture: nextFixture,
    humanConsentGranted: nextFixture.humanConsentGranted,
  };
}

function hasFixtureSimulationConsent(league, fixture, { consentRequestId = '', now = Date.now(), allowFullSeasonConsent = false } = {}) {
  if (hasDualHumanConsent(fixture)) return true;
  if (isSimConsentApproved(league, { type: 'human-match', requestId: consentRequestId, fixtureId: fixture.id, now })) {
    return true;
  }
  if (allowFullSeasonConsent && isSimConsentApproved(league, { type: 'full-season', requestId: consentRequestId, now })) {
    return true;
  }
  return false;
}

export function simulateConsentedHumanFixture(
  league,
  fixtureId,
  { actorTeamId, consentRequestId = '', now = Date.now(), playerPool = [] } = {},
) {
  if (!canAdminSimulate(league, actorTeamId)) {
    return {
      error: 'Nur der Liga-Admin darf Spiele simulieren.',
      unauthorized: true,
    };
  }
  if (!Array.isArray(league?.schedule) || !league.schedule.length) {
    return { error: 'Für diese Liga wurde noch kein Spielplan erstellt.' };
  }
  const target = league.schedule.find((entry) => entry.id === fixtureId);
  if (!target) return { error: 'Dieses Spiel wurde im Spielplan nicht gefunden.' };
  if (!isHumanVsHumanFixture(league, target)) {
    return { error: 'Dieses Spiel ist kein Mensch-gegen-Mensch-Duell.' };
  }
  if (target.status === 'completed') {
    return { error: 'Dieses Spiel wurde bereits abgeschlossen.' };
  }
  if (!hasFixtureSimulationConsent(league, target, { consentRequestId, now, allowFullSeasonConsent: true })) {
    return {
      error: 'Beide beteiligten Manager müssen innerhalb von 60 Sekunden zustimmen, bevor dieses 1v1-Duell simuliert werden darf.',
      requiresSimConsent: true,
      consentType: 'human-match',
      fixtureId: target.id,
    };
  }

  const next = structuredClone(league);
  next.matchHistory ??= [];
  const nextFixture = next.schedule.find((entry) => entry.id === fixtureId);
  const sim = simulateFixture(next, nextFixture, playerPool);
  const compactMotm = sim.manOfTheMatch ? {
    id: sim.manOfTheMatch.id,
    name: sim.manOfTheMatch.name,
    position: sim.manOfTheMatch.position,
    rating: sim.manOfTheMatch.rating,
    shirtNumber: sim.manOfTheMatch.shirtNumber,
    matchRating: sim.manOfTheMatch.matchRating,
    goals: sim.manOfTheMatch.goals || 0,
    assists: sim.manOfTheMatch.assists || 0,
    teamId: sim.manOfTheMatch.teamId,
    teamName: sim.manOfTheMatch.teamName,
  } : null;

  const result = {
    matchId: nextFixture.id,
    fixtureId: nextFixture.id,
    round: nextFixture.round,
    date: nextFixture.date,
    homeId: nextFixture.homeId,
    awayId: nextFixture.awayId,
    homeScore: sim.homeScore,
    awayScore: sim.awayScore,
    at: new Date(`${nextFixture.date}T12:00:00Z`).toISOString(),
    source: 'human-consent-simulation',
  };
  recordMatchToPlayerStats(next, sim, nextFixture);
  next.matchHistory = next.matchHistory.filter((match) => (match.matchId ?? match.fixtureId) !== nextFixture.id);
  next.matchHistory.push(result);

  nextFixture.status = 'completed';
  nextFixture.homeScore = sim.homeScore;
  nextFixture.awayScore = sim.awayScore;
  nextFixture.events = sim.events;
  nextFixture.stats = sim.stats;
  nextFixture.manOfTheMatch = compactMotm;
  nextFixture.syncedVia = 'human-consent-simulation';

  return {
    league: next,
    fixture: nextFixture,
    simulation: sim,
  };
}

export function getNextCalendarStepDate(league, targetDate) {
  if (!league?.currentDate) return targetDate;
  if (!isValidIsoDate(targetDate) || targetDate <= league.currentDate) return league.currentDate;
  const uncompletedToday = (league.schedule ?? []).some((f) => f.date === league.currentDate && f.status !== 'completed');
  if (uncompletedToday) return league.currentDate;
  const nextFixture = (league.schedule ?? []).find((f) => f.date > league.currentDate && f.date <= targetDate && f.status !== 'completed');
  if (nextFixture) return nextFixture.date;
  return addDays(league.currentDate, 1);
}

export function simulateThroughDate(league, targetDate, options = {}) {
  const {
    bypassHumanLock = false,
    isHost = false,
    actorTeamId = '',
    consentRequestId = '',
    enforceHumanConsent = false,
    allowFullSeasonConsent = false,
    now = Date.now(),
    playerPool = [],
  } = options;

  const hasActorCheck = Object.hasOwn(options, 'actorTeamId');
  if (hasActorCheck && !canAdminSimulate(league, actorTeamId)) {
    return {
      error: 'Nur der Liga-Admin darf Spieltage oder die Saison simulieren.',
      unauthorized: true,
    };
  }

  if (!isValidIsoDate(targetDate)) {
    return { error: 'Bitte wähle ein gültiges Kalenderdatum.' };
  }
  if (league?.currentDate && targetDate < league.currentDate) return { error: 'Das Zieldatum liegt vor dem aktuellen Kalenderstand.' };
  if (!Array.isArray(league?.schedule)) return { error: 'Für diese Liga wurde noch kein Spielplan erstellt.' };
  const finalDate = league.schedule.reduce((last, fixture) => (fixture.date > last ? fixture.date : last), '0000-00-00');
  if (targetDate > finalDate) return { error: 'Das Zieldatum liegt außerhalb der Saison.' };

  const strictHumanConsent = hasActorCheck || Boolean(enforceHumanConsent);
  const fullSeasonConsented = allowFullSeasonConsent
    && isSimConsentApproved(league, { type: 'full-season', requestId: consentRequestId, now });
  // When actorTeamId / enforceHumanConsent is used, even the Admin CANNOT silently bypass
  // human-vs-human fixtures without dual consent (or an approved full-season consent).
  const canBypass = strictHumanConsent
    ? fullSeasonConsented
    : Boolean(bypassHumanLock || isHost);

  const isFixtureBlocked = (fixture) => (
    fixture.status !== 'completed'
    && isHumanVsHumanFixture(league, fixture)
    && !hasFixtureSimulationConsent(league, fixture, {
      consentRequestId,
      now,
      allowFullSeasonConsent: fullSeasonConsented,
    })
  );

  if (!canBypass && league?.currentDate && targetDate > league.currentDate) {
    const existingBlockers = league.schedule.filter((fixture) => (
      fixture.date <= league.currentDate && isFixtureBlocked(fixture)
    ));
    if (existingBlockers.length > 0) {
      const firstBlocker = existingBlockers[0];
      const home = league.teams.find((t) => t.id === firstBlocker.homeId)?.name || firstBlocker.homeId;
      const away = league.teams.find((t) => t.id === firstBlocker.awayId)?.name || firstBlocker.awayId;
      return {
        error: `Simulations-Sperre am ${firstBlocker.date}: Das Mensch-gegen-Mensch-Duell ${home} vs ${away} (Spieltag ${firstBlocker.round}) muss zuerst gespielt oder von beiden Managern bestätigt werden.`,
        blockedByHumanMatch: true,
        stoppedAtDate: firstBlocker.date,
        blockingFixtures: existingBlockers,
      };
    }
  }

  let effectiveTargetDate = targetDate;
  let stoppedEarlyAtHumanGate = false;
  if (!canBypass) {
    const candidateDates = [...new Set(
      league.schedule
        .filter((f) => f.date <= targetDate && (!league.currentDate || f.date >= league.currentDate))
        .map((f) => f.date),
    )].sort();

    for (const dateKey of candidateDates) {
      const hasBlockingHumanOnDate = league.schedule.some((fixture) => (
        fixture.date === dateKey && isFixtureBlocked(fixture)
      ));
      if (hasBlockingHumanOnDate) {
        effectiveTargetDate = dateKey;
        if (dateKey < targetDate) {
          stoppedEarlyAtHumanGate = true;
        }
        break;
      }
    }
  }

  let next = structuredClone(league);
  const prevDate = isValidIsoDate(next.currentDate) ? next.currentDate : effectiveTargetDate;
  next.matchHistory ??= [];
  next.playerDynamics ??= {};
  const teamsById = new Map((next.teams ?? []).map((t) => [t.id, t]));
  const savedById = new Map(next.matchHistory.map((match) => [match.matchId ?? match.fixtureId, match]));
  let simulatedCount = 0;
  let humanPendingCount = 0;

  const trackSimulatedLineupDynamics = (lineup, sideTeamId) => {
    for (const p of lineup || []) {
      if (!p?.id || String(p.id).includes('-sub-')) continue;
      const existing = next.playerDynamics[p.id] || {
        playerId: p.id,
        teamId: sideTeamId,
        morale: Number(next.playerMorale?.[p.id]?.score ?? 74) || 74,
        gmTrust: 72,
        minutesPlayed: 0,
        appearances: 0,
        competitionAlert: false,
        transferListed: false,
      };
      existing.teamId = sideTeamId || existing.teamId;
      existing.minutesPlayed = Math.round((Number(existing.minutesPlayed) || 0) + (Number(p.minutesPlayed) || 90));
      existing.appearances = Math.max(
        (Number(existing.appearances) || 0) + 1,
        Number(next.playerStats?.[p.id]?.matches) || 0,
      );
      next.playerDynamics[p.id] = existing;
    }
  };

  next.schedule = next.schedule.map((fixture) => {
    if (fixture.date > effectiveTargetDate || fixture.status === 'completed') return fixture;
    if (savedById.has(fixture.id)) {
      const saved = savedById.get(fixture.id);
      return { ...fixture, status: 'completed', homeScore: saved.homeScore, awayScore: saved.awayScore };
    }
    const home = teamsById.get(fixture.homeId);
    const away = teamsById.get(fixture.awayId);
    const fixtureConsented = hasFixtureSimulationConsent(next, fixture, {
      consentRequestId,
      now,
      allowFullSeasonConsent: fullSeasonConsented,
    });
    if (!canBypass && home?.managerType === 'human' && away?.managerType === 'human' && !fixtureConsented) {
      if (fixture.status !== 'awaiting-human') humanPendingCount += 1;
      return { ...fixture, status: 'awaiting-human' };
    }
    const sim = simulateFixture(next, fixture, playerPool);
    const homeScore = sim.homeScore;
    const awayScore = sim.awayScore;
    const compactMotm = sim.manOfTheMatch ? {
      id: sim.manOfTheMatch.id,
      name: sim.manOfTheMatch.name,
      position: sim.manOfTheMatch.position,
      rating: sim.manOfTheMatch.rating,
      shirtNumber: sim.manOfTheMatch.shirtNumber,
      matchRating: sim.manOfTheMatch.matchRating,
      goals: sim.manOfTheMatch.goals || 0,
      assists: sim.manOfTheMatch.assists || 0,
      teamId: sim.manOfTheMatch.teamId,
      teamName: sim.manOfTheMatch.teamName,
    } : null;
    const result = {
      matchId: fixture.id,
      fixtureId: fixture.id,
      round: fixture.round,
      date: fixture.date,
      homeId: fixture.homeId,
      awayId: fixture.awayId,
      homeScore,
      awayScore,
      at: new Date(`${fixture.date}T12:00:00Z`).toISOString(),
      source: 'calendar-simulation',
    };
    recordMatchToPlayerStats(next, sim, fixture);
    trackSimulatedLineupDynamics(sim.lineups?.home, fixture.homeId);
    trackSimulatedLineupDynamics(sim.lineups?.away, fixture.awayId);
    next.matchHistory.push(result);
    savedById.set(fixture.id, result);
    simulatedCount += 1;
    return {
      ...fixture,
      status: 'completed',
      homeScore,
      awayScore,
      events: sim.events,
      stats: sim.stats,
      manOfTheMatch: compactMotm,
    };
  });

  // Advance scouting assignments & FM scout contract offers day-by-day across simulated calendar days
  const hasActiveScouting = Array.isArray(next.scoutingAssignments) && next.scoutingAssignments.some((a) => a?.status === 'active');
  const hasScoutContracts = Array.isArray(next.scoutOffers) && next.scoutOffers.some((o) => o?.status === 'pending');
  if (hasActiveScouting || hasScoutContracts || (Array.isArray(next.scouts) && next.scouts.length > 0)) {
    let cursor = prevDate;
    let safetyDays = 0;
    while (cursor <= effectiveTargetDate && safetyDays < 400) {
      if (hasActiveScouting) {
        const scoutRes = advanceScoutingAssignments(next, {
          currentDate: cursor,
          hoursAdvanced: 24,
          allPlayers: playerPool,
        });
        if (scoutRes?.league) next = scoutRes.league;
      }
      const contractRes = advanceScoutContractsAndOffers(next, { currentDate: cursor });
      if (contractRes?.league) next = contractRes.league;
      if (cursor === effectiveTargetDate) break;
      cursor = addDays(cursor, 1);
      safetyDays += 1;
    }
  }

  next.currentDate = effectiveTargetDate;
  if (next.gameSession && typeof next.gameSession === 'object') {
    next.gameSession = {
      ...next.gameSession,
      currentDate: effectiveTargetDate,
    };
  }
  const blockingFixtures = canBypass
    ? []
    : next.schedule.filter((fixture) => (
      fixture.date <= effectiveTargetDate
      && fixture.status !== 'completed'
      && isHumanVsHumanFixture(next, fixture)
      && !hasFixtureSimulationConsent(next, fixture, {
        consentRequestId,
        now,
        allowFullSeasonConsent: fullSeasonConsented,
      })
    ));
  return {
    league: next,
    summary: {
      simulatedCount,
      humanPendingCount,
      currentDate: effectiveTargetDate,
      requestedTargetDate: targetDate,
      blockedByHumanMatch: blockingFixtures.length > 0,
      stoppedEarlyAtHumanGate,
      stoppedAtDate: blockingFixtures.length > 0 ? blockingFixtures[0].date : null,
      blockingFixtures,
    },
  };
}

export function simulateEntireSeason(league, options = {}) {
  const {
    bypassHumanLock = false,
    isHost = false,
    actorTeamId = '',
    consentRequestId = '',
    now = Date.now(),
    playerPool = [],
  } = options;

  if (!Array.isArray(league?.schedule) || !league.schedule.length) {
    return { error: 'Für diese Liga wurde noch kein Spielplan erstellt.' };
  }

  const hasActorCheck = Object.hasOwn(options, 'actorTeamId');
  const finalDate = league.schedule.reduce((last, fixture) => (fixture.date > last ? fixture.date : last), '0000-00-00');

  if (hasActorCheck) {
    if (!canAdminSimulate(league, actorTeamId)) {
      return {
        error: 'Nur der Liga-Admin darf die gesamte Saison simulieren.',
        unauthorized: true,
      };
    }

    const humanTeams = getHumanManagerTeams(league);
    if (humanTeams.length > 1) {
      const approved = isSimConsentApproved(league, {
        type: 'full-season',
        requestId: consentRequestId,
        now,
      });
      if (!approved) {
        return {
          error: 'Für die Simulation der gesamten Saison müssen alle menschlichen Manager innerhalb von 60 Sekunden zustimmen.',
          requiresSimConsent: true,
          consentType: 'full-season',
        };
      }
    }

    return simulateThroughDate(league, finalDate, {
      actorTeamId,
      consentRequestId,
      allowFullSeasonConsent: true,
      bypassHumanLock: humanTeams.length <= 1,
      enforceHumanConsent: humanTeams.length > 1,
      now,
      playerPool,
    });
  }

  // Legacy path (without actorTeamId): still strictly requires explicit isHost: true
  if (!isHost) {
    return {
      error: 'Nur der Liga-Admin darf die gesamte Saison simulieren.',
      unauthorized: true,
    };
  }

  return simulateThroughDate(league, finalDate, {
    bypassHumanLock: bypassHumanLock || isHost,
    isHost: true,
    playerPool,
  });
}

export function recordHumanFixtureResult(
  league,
  fixtureId,
  homeScore,
  awayScore,
  { managerTeamId, allowOverwrite = false, bypassHostCheck = false, source = 'manual-human-match', now = new Date().toISOString() } = {},
) {
  const hostId = league?.teams?.find((team) => team.managerType === 'human')?.id;
  if (!bypassHostCheck && (!hostId || managerTeamId !== hostId)) return { league, error: 'Nur der Host darf Ergebnisse im Kalender eintragen.' };
  const fixture = league?.schedule?.find((entry) => entry.id === fixtureId);
  if (!fixture) return { league, error: 'Dieses Spiel wurde im Spielplan nicht gefunden.' };
  if (fixture.date > league.currentDate) return { league, error: 'Simuliere zuerst bis zu diesem Spieltag, bevor du das Ergebnis einträgst.' };
  const home = league.teams.find((team) => team.id === fixture.homeId);
  const away = league.teams.find((team) => team.id === fixture.awayId);
  if (home?.managerType !== 'human' || away?.managerType !== 'human') return { league, error: 'Nur Mensch-gegen-Mensch-Spiele werden hier manuell eingetragen.' };
  if (fixture.status === 'completed' && !allowOverwrite) {
    return { league, error: 'Dieses Ergebnis wurde bereits gespeichert. Nutze „Ergebnis bearbeiten“, um es ausdrücklich zu ändern.' };
  }
  const hScore = Number(homeScore);
  const aScore = Number(awayScore);
  if (![hScore, aScore].every((score) => Number.isInteger(score) && score >= 0 && score <= 99)) {
    return { league, error: 'Bitte gültige Tore zwischen 0 und 99 eintragen.' };
  }
  const wasCompleted = fixture.status === 'completed';
  const next = structuredClone(league);
  const nextFixture = next.schedule.find((entry) => entry.id === fixtureId);
  nextFixture.status = 'completed';
  nextFixture.homeScore = hScore;
  nextFixture.awayScore = aScore;
  nextFixture.syncedVia = source;
  if (wasCompleted) nextFixture.editedAt = now;
  next.matchHistory ??= [];
  next.matchHistory = next.matchHistory.filter((match) => (match.matchId ?? match.fixtureId) !== fixture.id);
  next.matchHistory.push({
    matchId: fixture.id,
    fixtureId: fixture.id,
    round: fixture.round,
    date: fixture.date,
    homeId: fixture.homeId,
    awayId: fixture.awayId,
    homeScore: hScore,
    awayScore: aScore,
    at: now,
    source: wasCompleted ? `${source}-edited` : source,
  });
  return { league: next, fixture: nextFixture, edited: wasCompleted };
}

export function recordMatchToPlayerStats(league, sim, fixture) {
  if (!league || !sim) return;
  league.playerStats ??= {};
  league.playerMatchStats ??= {};

  const processLineup = (lineup, teamId, oppScore) => {
    for (const player of (lineup || [])) {
      const pid = player.id || player.playerId;
      if (!pid) continue;
      const isMotm = sim.manOfTheMatch?.id === pid;
      const existing = league.playerStats[pid] || {
        playerId: pid,
        playerName: player.name || player.playerName || 'Spieler',
        teamId,
        position: player.position || 'CM',
        rating: Number(player.rating) || 75,
        shirtNumber: player.shirtNumber || 10,
        matches: 0,
        goals: 0,
        assists: 0,
        cleanSheets: 0,
        motmCount: 0,
        totalRating: 0,
        averageRating: 0,
      };

      existing.matches += 1;
      existing.goals += (player.goals || 0);
      existing.assists += (player.assists || 0);
      existing.totalRating = Number((existing.totalRating + (player.matchRating || 6.5)).toFixed(2));
      existing.averageRating = Number((existing.totalRating / existing.matches).toFixed(2));

      const pos = String(player.position || '').toUpperCase();
      const isDefOrGK = ['GK', 'TW', 'CB', 'IV', 'LB', 'RB', 'LWB', 'RWB'].some((t) => pos.includes(t));
      if (isDefOrGK && oppScore === 0) {
        existing.cleanSheets += 1;
      }
      if (isMotm) {
        existing.motmCount += 1;
      }

      league.playerStats[pid] = existing;

      // Track live in-season match development pulse for real-club players (skip temporary squad fillers)
      if (!String(pid).includes('-sub-')) {
        const prevDev = league.playerMatchStats[pid] || {
          appearances: 0,
          goals: 0,
          assists: 0,
          motmCount: 0,
          matchXp: 0,
          matchBoost: 0,
        };
        const pulse = calculateMatchDevelopmentPulse(prevDev, player, isMotm);
        league.playerMatchStats[pid] = {
          appearances: prevDev.appearances + 1,
          goals: prevDev.goals + (player.goals || 0),
          assists: prevDev.assists + (player.assists || 0),
          motmCount: prevDev.motmCount + (isMotm ? 1 : 0),
          matchXp: pulse.matchXp,
          matchBoost: pulse.matchBoost,
        };
      }
    }

    // Also credit substitute goals/assists from goal events if a bench player scored after coming on
    for (const ev of (sim.events || [])) {
      if (ev.teamId !== teamId) continue;
      if (ev.playerId && !(lineup || []).some((lp) => lp.id === ev.playerId)) {
        const subId = ev.playerId;
        const ex = league.playerStats[subId] || {
          playerId: subId,
          playerName: ev.player || 'Joker',
          teamId,
          position: ev.position || 'ST',
          rating: 78,
          shirtNumber: 14,
          matches: 0,
          goals: 0,
          assists: 0,
          cleanSheets: 0,
          motmCount: 0,
          totalRating: 0,
          averageRating: 0,
        };
        ex.matches += 1;
        ex.goals += 1;
        ex.totalRating = Number((ex.totalRating + 7.4).toFixed(2));
        ex.averageRating = Number((ex.totalRating / ex.matches).toFixed(2));
        league.playerStats[subId] = ex;
      }
    }
  };

  processLineup(sim.lineups?.home, fixture.homeId, sim.awayScore);
  processLineup(sim.lineups?.away, fixture.awayId, sim.homeScore);
}

export function getPlayerSeasonStats(league, playerId) {
  return league?.playerStats?.[playerId] || {
    playerId,
    matches: 0,
    goals: 0,
    assists: 0,
    cleanSheets: 0,
    motmCount: 0,
    averageRating: 0,
  };
}

export function getTopScorers(league, limit = 20) {
  const stats = Object.values(league?.playerStats ?? {});
  return stats
    .filter((p) => p.goals > 0)
    .sort((a, b) => b.goals - a.goals || b.assists - a.assists || b.averageRating - a.averageRating)
    .slice(0, limit);
}

export function getTopAssisters(league, limit = 20) {
  const stats = Object.values(league?.playerStats ?? {});
  return stats
    .filter((p) => p.assists > 0)
    .sort((a, b) => b.assists - a.assists || b.goals - a.goals || b.averageRating - a.averageRating)
    .slice(0, limit);
}

export function getTopRatedPlayers(league, limit = 20, minMatches = 2) {
  const stats = Object.values(league?.playerStats ?? {});
  return stats
    .filter((p) => p.matches >= minMatches)
    .sort((a, b) => b.averageRating - a.averageRating || b.goals - a.goals)
    .slice(0, limit);
}
