import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';

import {
  DEFAULT_PHASE_DURATION_MS,
  INBOX_CATEGORIES,
  PROMISED_ROLES,
  ensureGameSession,
  getPlayerDynamics,
  getUnreadInboxCount,
  handleInboxAction,
  isLeagueAdmin,
  processNextDaySync,
  processThroughNextMatchdaySync,
  queuePendingAction,
  setPlayerReadyState,
} from '../src/multiplayer-sync-core.mjs';
import { createCareerServer } from '../src/career-server.mjs';
import { createMentoringGroup, enrollLanguageCourse, ensureTeamSocialGroups } from '../src/social-groups-core.mjs';

function buildSyncTestLeague({
  currentDate = '2026-08-10',
  withMatchToday = true,
  adminOnThirdTeam = false,
} = {}) {
  const teams = [
    {
      id: 'club-bayern',
      name: 'FC Bayern',
      country: 'ger',
      league: 'Deutschland',
      managerType: 'human',
      managerName: adminOnThirdTeam ? 'Max' : 'HostAdmin',
      budget: 220,
      prestige: 90,
      tier: 1,
    },
    {
      id: 'club-real',
      name: 'Real Madrid',
      country: 'esp',
      league: 'Spanien',
      managerType: 'human',
      managerName: 'Lukas',
      budget: 240,
      prestige: 94,
      tier: 1,
    },
    {
      id: 'club-city',
      name: 'Manchester City',
      country: 'eng',
      league: 'England',
      managerType: adminOnThirdTeam ? 'human' : 'cpu',
      managerName: adminOnThirdTeam ? 'HostAdmin' : 'CPU City',
      budget: 260,
      prestige: 92,
      tier: 1,
    },
    {
      id: 'club-inter',
      name: 'Inter Mailand',
      country: 'ita',
      league: 'Italien',
      managerType: 'cpu',
      managerName: 'CPU Inter',
      budget: 180,
      prestige: 84,
      tier: 1,
    },
  ];

  const players = [
    // Bayern
    { id: 'p-b-gk', name: 'Manuel Neuer', position: 'GK', rating: 86, age: 35, nationality: 'Deutschland' },
    { id: 'p-b-cb', name: 'Dayot Upamecano', position: 'CB', rating: 85, age: 27, nationality: 'Frankreich' },
    { id: 'p-b-cm', name: 'Joshua Kimmich', position: 'CM', rating: 88, age: 30, nationality: 'Deutschland' },
    { id: 'p-b-st', name: 'Harry Kane', position: 'ST', rating: 91, age: 32, nationality: 'England' },
    { id: 'p-b-st2', name: 'Mathys Tel', position: 'ST', rating: 80, age: 21, nationality: 'Frankreich' },
    { id: 'p-b-lw', name: 'Serge Gnabry', position: 'LW', rating: 83, age: 30, nationality: 'Deutschland' },
    { id: 'p-b-jp', name: 'Hiroki Ito', position: 'CB', rating: 81, age: 26, nationality: 'Japan' },
    // Real
    { id: 'p-r-gk', name: 'Thibaut Courtois', position: 'GK', rating: 89, age: 33, nationality: 'Belgien' },
    { id: 'p-r-cb', name: 'Antonio Ruediger', position: 'CB', rating: 87, age: 32, nationality: 'Deutschland' },
    { id: 'p-r-cm', name: 'Jude Bellingham', position: 'CM', rating: 90, age: 23, nationality: 'England' },
    { id: 'p-r-st', name: 'Kylian Mbappe', position: 'ST', rating: 92, age: 27, nationality: 'Frankreich' },
    // City
    { id: 'p-c-gk', name: 'Ederson', position: 'GK', rating: 87, age: 32, nationality: 'Brasilien' },
    { id: 'p-c-cm', name: 'Rodri', position: 'DM', rating: 91, age: 29, nationality: 'Spanien' },
    { id: 'p-c-st', name: 'Erling Haaland', position: 'ST', rating: 92, age: 26, nationality: 'Norwegen' },
    { id: 'p-c-rw', name: 'Phil Foden', position: 'RW', rating: 88, age: 26, nationality: 'England' },
    // Inter (CPU target players for bidding)
    { id: 'p-i-gk', name: 'Yann Sommer', position: 'GK', rating: 85, age: 36, nationality: 'Schweiz' },
    { id: 'p-i-cb', name: 'Alessandro Bastoni', position: 'CB', rating: 88, age: 27, nationality: 'Italien' },
    { id: 'p-i-cm', name: 'Nicolo Barella', position: 'CM', rating: 87, age: 29, nationality: 'Italien' },
    { id: 'p-i-st', name: 'Lautaro Martinez', position: 'ST', rating: 89, age: 28, nationality: 'Argentinien' },
    { id: 'p-i-st2', name: 'Marcus Thuram', position: 'ST', rating: 84, age: 28, nationality: 'Frankreich' },
    { id: 'p-i-cm2', name: 'Davide Frattesi', position: 'CM', rating: 82, age: 26, nationality: 'Italien' },
  ];

  const clubMap = {
    b: teams[0],
    r: teams[1],
    c: teams[2],
    i: teams[3],
  };

  const picks = players.map((p, idx) => {
    const key = p.id.split('-')[1];
    const team = clubMap[key];
    return {
      playerId: p.id,
      playerName: p.name,
      position: p.position,
      rating: p.rating,
      age: p.age,
      nationality: p.nationality,
      teamId: team.id,
      teamName: team.name,
      managerName: team.managerName,
      number: idx + 1,
    };
  });

  const schedule = withMatchToday
    ? [
        // Human vs Human match today (must NOT stall in synchronous daily progression!)
        { id: 'fx-sync-1', round: 1, date: currentDate, homeId: 'club-bayern', awayId: 'club-real', status: 'scheduled' },
        { id: 'fx-sync-2', round: 1, date: currentDate, homeId: 'club-city', awayId: 'club-inter', status: 'scheduled' },
      ]
    : [];

  return {
    league: {
      name: 'Online Sync Super League',
      season: '2026/27',
      adminName: 'HostAdmin',
      currentDate,
      currentHour: 9,
      teams,
      draft: { order: teams.map((t) => t.id), picks },
      squads: {
        'club-bayern': {
          formation: '4-3-3',
          starters: { GK: 'p-b-gk', LCB: 'p-b-cb', LCM: 'p-b-cm', ST: 'p-b-st', LW: 'p-b-lw' },
        },
        'club-real': {
          formation: '4-3-3',
          starters: { GK: 'p-r-gk', LCB: 'p-r-cb', LCM: 'p-r-cm', ST: 'p-r-st' },
        },
      },
      contracts: {},
      playerStats: {},
      transfers: [],
      mailItems: [],
      news: [],
      matchHistory: [],
      schedule,
    },
    players,
  };
}

test('ensureGameSession initializes 60-min phase schema and resolves adminName even when admin is not teams[0]', () => {
  assert.equal(DEFAULT_PHASE_DURATION_MS, 60 * 60 * 1000);
  assert.deepEqual(PROMISED_ROLES, ['Schlüsselspieler', 'Wichtig', 'Rotation', 'Perspektivspieler']);
  assert.deepEqual(INBOX_CATEGORIES, ['TRANSFER', 'MORALE', 'MATCH_REPORT', 'DAILY_RECAP', 'SCOUTING', 'CONTRACTS']);

  const { league } = buildSyncTestLeague({ adminOnThirdTeam: true });
  const nowMs = 1_760_000_000_000;
  const { league: ensured, gameSession } = ensureGameSession(league, { now: nowMs });

  assert.equal(gameSession.currentDate, '2026-08-10');
  assert.equal(gameSession.phaseDurationMs, DEFAULT_PHASE_DURATION_MS);
  assert.equal(gameSession.phaseStartedAt, nowMs);
  assert.equal(gameSession.phaseEndTime, nowMs + DEFAULT_PHASE_DURATION_MS);
  assert.deepEqual(gameSession.readyPlayers, []);
  assert.equal(gameSession.isSimulating, false);
  assert.equal(gameSession.dayNumber, 1);
  assert.ok(Array.isArray(ensured.pendingActions));
  assert.ok(Array.isArray(ensured.inboxMessages));
  assert.equal(typeof ensured.playerDynamics, 'object');

  // Club 3 (club-city) has managerName === 'HostAdmin', Club 1 (teams[0]) does NOT
  assert.equal(isLeagueAdmin(ensured, 'club-city'), true);
  assert.equal(isLeagueAdmin(ensured, 'club-bayern'), false);
  assert.equal(isLeagueAdmin(ensured, 'club-real'), false);
});

test('setPlayerReadyState toggles ready players, triggers ALL_READY sync, and blocks when isSimulating', () => {
  const { league, players } = buildSyncTestLeague();
  const t0 = 1_760_000_000_000;

  // 1/2 ready
  const r1 = setPlayerReadyState(league, 'club-bayern', true, { now: t0, autoSyncIfAllReady: true, playerPool: players });
  assert.equal(r1.error, undefined);
  assert.equal(r1.readyCount, 1);
  assert.equal(r1.totalHumans, 2);
  assert.equal(r1.allReady, false);
  assert.equal(r1.synced, false);
  assert.deepEqual(r1.league.gameSession.readyPlayers, ['club-bayern']);

  // Cancel ready -> 0/2
  const rCancel = setPlayerReadyState(r1.league, 'club-bayern', false, { now: t0 + 5000, autoSyncIfAllReady: true, playerPool: players });
  assert.equal(rCancel.readyCount, 0);
  assert.deepEqual(rCancel.league.gameSession.readyPlayers, []);

  // Re-ready 1/2 then 2/2 -> triggers automatic ALL_READY sync!
  const rAgain = setPlayerReadyState(rCancel.league, 'club-bayern', true, { now: t0 + 10_000, autoSyncIfAllReady: true, playerPool: players });
  const r2 = setPlayerReadyState(rAgain.league, 'club-real', true, { now: t0 + 20_000, autoSyncIfAllReady: true, playerPool: players });
  assert.equal(r2.error, undefined);
  assert.equal(r2.allReady, true);
  assert.equal(r2.synced, true);
  assert.equal(r2.league.currentDate, '2026-08-11');
  assert.equal(r2.league.gameSession.currentDate, '2026-08-11');
  assert.equal(r2.league.gameSession.dayNumber, 2);
  assert.deepEqual(r2.league.gameSession.readyPlayers, []);
  assert.equal(r2.league.gameSession.lastSyncTriggeredBy, 'ALL_READY');
  assert.equal(r2.league.gameSession.phaseEndTime, t0 + 20_000 + DEFAULT_PHASE_DURATION_MS);

  // Simulating lock blocks ready toggle, queue action, and re-entrant sync
  const lockedLeague = structuredClone(r2.league);
  lockedLeague.gameSession.isSimulating = true;
  const blockedReady = setPlayerReadyState(lockedLeague, 'club-bayern', true);
  assert.equal(blockedReady.locked, true);
  assert.ok(blockedReady.error);

  const blockedQueue = queuePendingAction(lockedLeague, {
    type: 'LINEUP_UPDATE',
    actorTeamId: 'club-bayern',
    teamId: 'club-bayern',
    formation: '4-2-3-1',
  });
  assert.equal(blockedQueue.locked, true);
  assert.ok(blockedQueue.error);

  const blockedSync = processNextDaySync(lockedLeague, { triggeredBy: 'TIMER' });
  assert.equal(blockedSync.locked, true);
  assert.ok(blockedSync.error);
});

test('ADMIN_FORCE enforces strict Liga-Admin rights, rejects non-admin, and writes ADMIN_FORCE notice into DAILY_RECAP', () => {
  const { league, players } = buildSyncTestLeague({ adminOnThirdTeam: true });
  const t0 = 1_760_100_000_000;

  // Non-admin (club-bayern, even though teams[0]) MUST be rejected
  const denied = processNextDaySync(league, {
    triggeredBy: 'ADMIN_FORCE',
    actorTeamId: 'club-bayern',
    playerPool: players,
    now: t0,
  });
  assert.equal(denied.unauthorized, true);
  assert.ok(denied.error);

  // True Liga-Admin (club-city via adminName: 'HostAdmin') succeeds
  const forced = processNextDaySync(league, {
    triggeredBy: 'ADMIN_FORCE',
    actorTeamId: 'club-city',
    playerPool: players,
    now: t0,
  });
  assert.equal(forced.error, undefined);
  assert.equal(forced.league.currentDate, '2026-08-11');
  assert.equal(forced.league.gameSession.lastSyncTriggeredBy, 'ADMIN_FORCE');
  assert.equal(forced.dailyRecap.triggeredBy, 'ADMIN_FORCE');
  assert.match(forced.dailyRecap.triggerNotice, /HostAdmin/);
  assert.match(forced.dailyRecap.triggerNotice, /sofort/i);

  // Every human manager receives the DAILY_RECAP with Admin-Force notice
  for (const humanId of ['club-bayern', 'club-real', 'club-city']) {
    const recapMsg = forced.league.inboxMessages.find(
      (m) => m.category === 'DAILY_RECAP' && m.recipientTeamId === humanId,
    );
    assert.ok(recapMsg, `Expected DAILY_RECAP inbox message for ${humanId}`);
    assert.match(recapMsg.body, /HostAdmin/);
    assert.equal(recapMsg.isRead, false);
  }
});

test('admin fast-forward rejects a non-admin without changing the league', () => {
  const { league, players } = buildSyncTestLeague({ adminOnThirdTeam: true, withMatchToday: false });
  league.schedule = [{ id: 'next', date: '2026-08-14', round: 2, homeId: 'club-bayern', awayId: 'club-real', status: 'scheduled' }];

  const result = processThroughNextMatchdaySync(league, {
    actorTeamId: 'club-real',
    playerPool: players,
    now: 1_760_100_000_000,
  });

  assert.equal(result.unauthorized, true);
  assert.equal(result.league, league);
  assert.equal(league.currentDate, '2026-08-10');
});

test('admin fast-forward is a no-op when the current date is already an open matchday', () => {
  const { league, players } = buildSyncTestLeague({ adminOnThirdTeam: true });

  const result = processThroughNextMatchdaySync(league, {
    actorTeamId: 'club-city',
    playerPool: players,
    now: 1_760_100_000_000,
  });

  assert.equal(result.error, undefined);
  assert.equal(result.summary.targetDate, '2026-08-10');
  assert.equal(result.summary.daysAdvanced, 0);
  assert.equal(result.league, league);
  assert.equal(league.schedule[0].status, 'scheduled');
});

test('admin fast-forward leaves a league without unfinished fixtures unchanged', () => {
  const { league, players } = buildSyncTestLeague({ adminOnThirdTeam: true, withMatchToday: false });
  league.schedule = [{ id: 'done', date: '2026-08-10', round: 1, homeId: 'club-bayern', awayId: 'club-real', status: 'completed', homeScore: 1, awayScore: 0 }];

  const result = processThroughNextMatchdaySync(league, {
    actorTeamId: 'club-city',
    playerPool: players,
    now: 1_760_100_000_000,
  });

  assert.equal(result.error, undefined);
  assert.equal(result.summary.targetDate, null);
  assert.equal(result.summary.daysAdvanced, 0);
  assert.equal(result.summary.noUpcomingFixtures, true);
  assert.equal(result.league, league);
});

test('admin fast-forward synchronizes every intermediate day and stops before the next matchday', () => {
  const { league, players } = buildSyncTestLeague({ adminOnThirdTeam: true, withMatchToday: false });
  league.schedule = [
    { id: 'next-human-day', date: '2026-08-13', round: 2, homeId: 'club-bayern', awayId: 'club-real', status: 'scheduled' },
  ];
  league.pendingActions = [{
    id: 'lineup-once', type: 'LINEUP_UPDATE', status: 'QUEUED', actorTeamId: 'club-city', teamId: 'club-city',
    formation: '4-2-3-1', tactic: 'counter', starters: { ST: 'p-c-st' },
  }];

  const result = processThroughNextMatchdaySync(league, {
    actorTeamId: 'club-city',
    playerPool: players,
    now: 1_760_100_000_000,
  });

  assert.equal(result.error, undefined);
  assert.equal(result.summary.targetDate, '2026-08-13');
  assert.equal(result.summary.daysAdvanced, 3);
  assert.equal(result.summary.simulatedMatchesCount, 0);
  assert.equal(result.summary.completedTransfersCount, 0);
  assert.equal(result.league.currentDate, '2026-08-13');
  assert.equal(result.league.gameSession.dayNumber, 4);
  assert.equal(result.league.schedule.find((fixture) => fixture.id === 'next-human-day').status, 'scheduled');
  assert.equal(result.league.matchHistory.some((match) => match.fixtureId === 'next-human-day'), false);
  assert.equal(result.league.squads['club-city'].formation, '4-2-3-1');
});

test('force-through-next-matchday endpoint is admin-only, atomic, and leaves the target fixture open', async () => {
  const dir = await mkdtemp(path.join(process.cwd(), '.tmp-mp-next-matchday-server-'));
  const server = createCareerServer({
    statePath: path.join(dir, 'shared-state.json'),
    resultsPath: path.join(dir, 'results-autosave.json'),
    now: () => 1_760_600_000_000,
    enableAutoTimer: false,
  });

  try {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    const { league, players } = buildSyncTestLeague({ currentDate: '2026-08-10', withMatchToday: false, adminOnThirdTeam: true });
    league.schedule = [
      { id: 'target-human', date: '2026-08-13', round: 2, homeId: 'club-bayern', awayId: 'club-real', status: 'scheduled' },
    ];
    const initialized = ensureGameSession(league, { now: 1_760_600_000_000 }).league;
    const seedResponse = await fetch(`${base}/api/state`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ expectedRevision: 0, state: { league: initialized, players } }),
    });
    assert.equal(seedResponse.status, 200);
    const seeded = await seedResponse.json();

    const endpoint = `${base}/api/sync/force-through-next-matchday`;
    const deniedResponse = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ actorTeamId: 'club-real' }),
    });
    assert.equal(deniedResponse.status, 403);
    const afterDenied = await fetch(`${base}/api/state`).then((response) => response.json());
    assert.equal(afterDenied.revision, seeded.revision);
    assert.equal(afterDenied.state.league.currentDate, '2026-08-10');

    const adminResponse = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ actorTeamId: 'club-city' }),
    });
    assert.equal(adminResponse.status, 200);
    const adminResult = await adminResponse.json();
    assert.equal(adminResult.sync.targetDate, '2026-08-13');
    assert.equal(adminResult.sync.daysAdvanced, 3);
    assert.equal(adminResult.sync.dailySyncCount, 3);
    assert.equal(adminResult.state.league.currentDate, '2026-08-13');
    assert.equal(adminResult.state.league.schedule.find((fixture) => fixture.id === 'target-human').status, 'scheduled');

    const lockedState = structuredClone(adminResult.state);
    lockedState.league.gameSession.isSimulating = true;
    const lockSeed = await fetch(`${base}/api/state`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ expectedRevision: adminResult.revision, state: lockedState }),
    });
    assert.equal(lockSeed.status, 200);
    const lockedResponse = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ actorTeamId: 'club-city' }),
    });
    assert.equal(lockedResponse.status, 423);
    const afterLock = await fetch(`${base}/api/state`).then((response) => response.json());
    assert.equal(afterLock.state.league.currentDate, '2026-08-13');
    assert.equal(afterLock.state.league.schedule.find((fixture) => fixture.id === 'target-human').status, 'scheduled');
  } finally {
    await new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
    await rm(dir, { recursive: true, force: true });
  }
});

test('TIMER trigger advances day, simulates human-vs-human matchday without stalling, creates MATCH_REPORTs, and ticks social groups', () => {
  let { league, players } = buildSyncTestLeague({ currentDate: '2026-08-10', withMatchToday: true });

  // Enroll Hiroki Ito in language course and create a mentoring pod to verify tickSocialGroups runs!
  league = ensureTeamSocialGroups(league, 'club-bayern', players).league;
  league.socialGroups['club-bayern'].players['p-b-jp'].languageBarrier = true;
  league.socialGroups['club-bayern'].players['p-b-jp'].languageCourseProgress = 0;
  const langRes = enrollLanguageCourse(league, 'club-bayern', 'p-b-jp', { allPlayers: players });
  assert.equal(langRes.error, undefined);
  league = langRes.league;
  const progBefore = league.socialGroups['club-bayern'].players['p-b-jp'].languageCourseProgress;

  const coreEntries = Object.values(league.socialGroups['club-bayern'].players).filter((p) => p.group === 'core');
  const otherEntries = Object.values(league.socialGroups['club-bayern'].players).filter((p) => p.playerId !== coreEntries[0]?.playerId);
  if (coreEntries[0] && otherEntries.length >= 2) {
    const podRes = createMentoringGroup(league, 'club-bayern', {
      mentorId: coreEntries[0].playerId,
      menteeIds: [otherEntries[0].playerId, otherEntries[1].playerId],
      allPlayers: players,
    });
    if (!podRes.error) league = podRes.league;
  }

  const synced = processNextDaySync(league, {
    triggeredBy: 'TIMER',
    playerPool: players,
    now: 1_760_200_000_000,
  });
  assert.equal(synced.error, undefined);
  assert.equal(synced.summary.triggeredBy, 'TIMER');
  assert.equal(synced.simulatedMatches.length, 2, 'Both Tier 1 fixtures including human-vs-human must simulate cleanly');
  assert.equal(synced.league.schedule.every((f) => f.status === 'completed'), true);

  // Match report inbox messages sent to both human managers (Bayern and Real)
  const bayernReport = synced.league.inboxMessages.find(
    (m) => m.category === 'MATCH_REPORT' && m.recipientTeamId === 'club-bayern',
  );
  const realReport = synced.league.inboxMessages.find(
    (m) => m.category === 'MATCH_REPORT' && m.recipientTeamId === 'club-real',
  );
  assert.ok(bayernReport, 'Bayern must receive MATCH_REPORT');
  assert.ok(realReport, 'Real must receive MATCH_REPORT');
  assert.equal(bayernReport.meta.fixtureId, 'fx-sync-1');
  assert.ok(Array.isArray(bayernReport.meta.scorers));
  assert.ok(Array.isArray(bayernReport.meta.cards));
  assert.ok(Array.isArray(bayernReport.meta.injuries));

  // Verify social groups advanced (no longer frozen!)
  const progAfter = synced.league.socialGroups['club-bayern'].players['p-b-jp'].languageCourseProgress;
  assert.ok(progAfter > progBefore, `Expected language course progress to rise from ${progBefore}, got ${progAfter}`);
  assert.equal(synced.league.socialGroups['club-bayern'].lastTickDate, '2026-08-10');
});

test('PendingActions queue validates bids, applies LINEUP_UPDATE, and resolves multi-bidder conflict via weighted package score', () => {
  let { league, players } = buildSyncTestLeague({ withMatchToday: false });

  // Invalid role rejected
  const badRole = queuePendingAction(league, {
    type: 'TRANSFER_BID',
    buyerTeamId: 'club-bayern',
    sellerTeamId: 'club-inter',
    playerId: 'p-i-st2',
    fee: 50,
    salary: 8,
    promisedRole: 'Bankdruecker',
  });
  assert.ok(badRole.error);

  // Over-budget bid rejected
  const overBudget = queuePendingAction(league, {
    type: 'TRANSFER_BID',
    buyerTeamId: 'club-bayern',
    sellerTeamId: 'club-inter',
    playerId: 'p-i-st2',
    fee: 999,
    salary: 12,
    promisedRole: 'Schlüsselspieler',
  });
  assert.ok(overBudget.error);

  // Queue LINEUP_UPDATE for Bayern
  const lineupQueued = queuePendingAction(league, {
    type: 'LINEUP_UPDATE',
    actorTeamId: 'club-bayern',
    teamId: 'club-bayern',
    formation: '4-2-3-1',
    tactic: 'gegenpressing',
    starters: { GK: 'p-b-gk', LCB: 'p-b-cb', LCM: 'p-b-cm', ST: 'p-b-st' },
  });
  assert.equal(lineupQueued.error, undefined);
  league = lineupQueued.league;

  // Competitive multi-bidder conflict for CPU striker Marcus Thuram (p-i-st2, OVR 84):
  // Real bids high fee (70M) but weak salary (5M) and Rotation role.
  // Bayern bids fair fee (68M) with MUCH better salary (14M) and Schlüsselspieler role -> Bayern MUST win!
  const realBid = queuePendingAction(league, {
    type: 'TRANSFER_BID',
    buyerTeamId: 'club-real',
    sellerTeamId: 'club-inter',
    playerId: 'p-i-st2',
    fee: 70,
    salary: 5,
    promisedRole: 'Rotation',
  });
  assert.equal(realBid.error, undefined);
  league = realBid.league;

  const bayernBid = queuePendingAction(league, {
    type: 'TRANSFER_BID',
    buyerTeamId: 'club-bayern',
    sellerTeamId: 'club-inter',
    playerId: 'p-i-st2',
    fee: 68,
    salary: 14,
    promisedRole: 'Schlüsselspieler',
  });
  assert.equal(bayernBid.error, undefined);
  league = bayernBid.league;

  const bayernBudgetBefore = league.teams.find((t) => t.id === 'club-bayern').budget;
  const realBudgetBefore = league.teams.find((t) => t.id === 'club-real').budget;
  const kaneDynBefore = getPlayerDynamics(league, 'p-b-st', 'club-bayern');

  const synced = processNextDaySync(league, {
    triggeredBy: 'ALL_READY',
    playerPool: players,
    now: 1_760_300_000_000,
  });
  assert.equal(synced.error, undefined);

  // Verify LINEUP_UPDATE applied
  assert.equal(synced.league.squads['club-bayern'].formation, '4-2-3-1');
  assert.equal(synced.league.squads['club-bayern'].tacticalPreset, 'gegenpressing');

  // Verify Bayern won Marcus Thuram
  assert.equal(synced.completedTransfers.length, 1);
  assert.equal(synced.completedTransfers[0].buyerTeamId, 'club-bayern');
  assert.equal(synced.completedTransfers[0].playerId, 'p-i-st2');
  const thuramPick = synced.league.draft.picks.find((p) => p.playerId === 'p-i-st2');
  assert.equal(thuramPick.teamId, 'club-bayern');
  assert.equal(synced.league.contracts['p-i-st2'].promisedRole, 'Schlüsselspieler');
  assert.equal(synced.league.contracts['p-i-st2'].salary, 14);
  assert.equal(synced.league.teams.find((t) => t.id === 'club-bayern').budget, bayernBudgetBefore - 68);
  assert.equal(synced.league.teams.find((t) => t.id === 'club-real').budget, realBudgetBefore);

  // Verify newly signed player's PlayerDynamics initialized & customPlayers synced
  const thuramDyn = getPlayerDynamics(synced.league, 'p-i-st2', 'club-bayern');
  assert.equal(thuramDyn.promisedRole, 'Schlüsselspieler');
  assert.equal(thuramDyn.gmTrust, 78);
  assert.ok(synced.league.customPlayers.some((p) => p.id === 'p-i-st2' && p.teamId === 'club-bayern'));

  // Verify losing bidder (Real) received outbid rejection inbox message naming Bayern
  const outbidMsg = synced.league.inboxMessages.find(
    (m) => m.category === 'TRANSFER' && m.recipientTeamId === 'club-real' && m.meta?.outbid === true,
  );
  assert.ok(outbidMsg, 'Losing bidder must receive outbid rejection inbox message');
  assert.match(outbidMsg.body, /FC Bayern/);
  assert.match(outbidMsg.body, /Schlüsselspieler/);

  // Verify Competition Unhappiness hit incumbent Bayern ST (Harry Kane): morale -10, gmTrust -8!
  const kaneDynAfter = getPlayerDynamics(synced.league, 'p-b-st', 'club-bayern');
  assert.equal(kaneDynAfter.competitionAlert, true);
  assert.ok(kaneDynAfter.gmTrust <= kaneDynBefore.gmTrust - 8, `Expected Kane gmTrust to drop by >=8 from ${kaneDynBefore.gmTrust}, got ${kaneDynAfter.gmTrust}`);
  assert.ok(kaneDynAfter.morale < kaneDynBefore.morale, `Expected Kane morale to drop from ${kaneDynBefore.morale}, got ${kaneDynAfter.morale}`);
});

test('Human-to-Human TRANSFER_BID delivers interactive TRANSFER inbox message and resolves via handleInboxAction', () => {
  let { league, players } = buildSyncTestLeague({ withMatchToday: false });

  // Day 1: Real bids for Bayern player Serge Gnabry (p-b-lw)
  const bidRes = queuePendingAction(league, {
    type: 'TRANSFER_BID',
    buyerTeamId: 'club-real',
    sellerTeamId: 'club-bayern',
    playerId: 'p-b-lw',
    fee: 45,
    salary: 9,
    promisedRole: 'Wichtig',
  });
  assert.equal(bidRes.error, undefined);

  const day1 = processNextDaySync(bidRes.league, { triggeredBy: 'ALL_READY', playerPool: players, now: 1_760_400_000_000 });
  assert.equal(day1.error, undefined);
  assert.equal(day1.completedTransfers.length, 0, 'Human seller must get a chance to accept/reject first');

  const offerMsg = day1.league.inboxMessages.find(
    (m) => m.category === 'TRANSFER' && m.recipientTeamId === 'club-bayern' && m.meta?.playerId === 'p-b-lw',
  );
  assert.ok(offerMsg, 'Human seller must receive interactive TRANSFER offer in inbox');
  assert.deepEqual(offerMsg.actions, ['ACCEPT', 'REJECT', 'NEGOTIATE']);

  // Day 2: Bayern accepts via handleInboxAction -> queues TRANSFER_RESPONSE
  const accRes = handleInboxAction(day1.league, offerMsg.id, 'club-bayern', 'ACCEPT', {}, { now: 1_760_401_000_000 });
  assert.equal(accRes.error, undefined);
  assert.equal(accRes.queuedAction.type, 'TRANSFER_RESPONSE');
  assert.equal(accRes.queuedAction.decision, 'ACCEPT');
  assert.equal(accRes.message.resolved, true);

  // Sync Day 2 -> transfer executes!
  const day2 = processNextDaySync(accRes.league, { triggeredBy: 'ALL_READY', playerPool: players, now: 1_760_402_000_000 });
  assert.equal(day2.error, undefined);
  assert.equal(day2.completedTransfers.length, 1);
  assert.equal(day2.league.draft.picks.find((p) => p.playerId === 'p-b-lw').teamId, 'club-real');
});

test('PlayerDynamics underplay drops gmTrust/morale, triggers deduped <40 complaint, and supports PROMISE_PLAYTIME & TRANSFER_LIST', () => {
  let { league, players } = buildSyncTestLeague({ withMatchToday: true });

  // Simulate 5 completed matches for Bayern where Mathys Tel (promised Schlüsselspieler) barely played
  league.matchHistory = Array.from({ length: 5 }, (_, i) => ({
    matchId: `prev-${i + 1}`,
    round: i + 1,
    date: `2026-08-0${i + 1}`,
    homeId: 'club-bayern',
    awayId: 'club-inter',
    homeScore: 2,
    awayScore: 1,
  }));
  league.playerDynamics = {
    'p-b-st2': {
      playerId: 'p-b-st2',
      teamId: 'club-bayern',
      morale: 42,
      gmTrust: 44,
      promisedRole: 'Schlüsselspieler',
      minutesPlayed: 30,
      appearances: 1,
      expectedMinutesShare: 0.75,
      competitionAlert: false,
      joinedAtDate: '2026-07-01',
    },
  };

  const day1 = processNextDaySync(league, { triggeredBy: 'ALL_READY', playerPool: players, now: 1_760_500_000_000 });
  const telDyn1 = getPlayerDynamics(day1.league, 'p-b-st2', 'club-bayern');
  assert.ok(telDyn1.gmTrust < 40, `Expected Tel gmTrust < 40 after underplay, got ${telDyn1.gmTrust}`);
  assert.ok(telDyn1.morale < 40, `Expected Tel morale < 40 after underplay, got ${telDyn1.morale}`);

  const moraleMsgs1 = day1.league.inboxMessages.filter(
    (m) => m.category === 'MORALE' && m.recipientTeamId === 'club-bayern' && m.meta?.playerId === 'p-b-st2',
  );
  assert.equal(moraleMsgs1.length, 1, 'Low morale/gmTrust must generate interactive MORALE complaint');
  assert.deepEqual(moraleMsgs1[0].actions, ['PROMISE_PLAYTIME', 'TRANSFER_LIST']);

  // Next day (1 day later): complaint MUST be deduped within 7 days!
  const day2 = processNextDaySync(day1.league, { triggeredBy: 'ALL_READY', playerPool: players, now: 1_760_501_000_000 });
  const moraleMsgs2 = day2.league.inboxMessages.filter(
    (m) => m.category === 'MORALE' && m.recipientTeamId === 'club-bayern' && m.meta?.playerId === 'p-b-st2',
  );
  assert.equal(moraleMsgs2.length, 1, 'Duplicate morale complaint must be deduped within 7 days');

  // Test PROMISE_PLAYTIME action
  const beforePromise = getPlayerDynamics(day1.league, 'p-b-st2', 'club-bayern');
  const promiseRes = handleInboxAction(day1.league, moraleMsgs1[0].id, 'club-bayern', 'PROMISE_PLAYTIME', {}, { now: 1_760_502_000_000 });
  assert.equal(promiseRes.error, undefined);
  assert.equal(promiseRes.dynamics.morale, beforePromise.morale + 12);
  assert.equal(promiseRes.dynamics.gmTrust, beforePromise.gmTrust + 10);
  assert.ok(promiseRes.dynamics.promisedPlaytimeUntil);
  assert.equal(promiseRes.message.resolved, true);

  // Test TRANSFER_LIST action on a fresh branch -> sets transferListed & triggers rival interest!
  const listRes = handleInboxAction(day1.league, moraleMsgs1[0].id, 'club-bayern', 'TRANSFER_LIST', {}, { now: 1_760_503_000_000 });
  assert.equal(listRes.error, undefined);
  assert.equal(listRes.dynamics.transferListed, true);
  assert.ok(listRes.rivalInterestMessage, 'Transfer listing must trigger incoming rival interest message');
  assert.equal(listRes.rivalInterestMessage.category, 'TRANSFER');

  // Test getUnreadInboxCount (counts ONLY inboxMessages, ignoring legacy mailItems) and MARK_READ
  const withLegacy = structuredClone(day1.league);
  const unreadInboxOnly = getUnreadInboxCount(withLegacy, 'club-bayern');
  withLegacy.mailItems.push({ id: 'legacy-m1', recipientTeamId: 'club-bayern', unread: true, read: false });
  const unreadBefore = getUnreadInboxCount(withLegacy, 'club-bayern');
  assert.equal(unreadBefore, unreadInboxOnly, 'Legacy mailItems must not inflate FM Inbox unread badge');
  assert.ok(unreadBefore >= 1);
  const readRes = handleInboxAction(withLegacy, moraleMsgs1[0].id, 'club-bayern', 'MARK_READ');
  assert.equal(getUnreadInboxCount(readRes.league, 'club-bayern'), unreadBefore - 1);
});

test('Career server serves /api/sync/* endpoints, enforces admin & 423 lock, runs auto-timer, and accepts >8MB payloads without 413', async () => {
  const dir = await mkdtemp(path.join(process.cwd(), '.tmp-mp-sync-server-'));
  let mockNow = 1_760_600_000_000;
  const server = createCareerServer({
    statePath: path.join(dir, 'shared-state.json'),
    now: () => mockNow,
    enableAutoTimer: true,
    autoTimerIntervalMs: 60_000,
  });

  try {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    const { league, players } = buildSyncTestLeague({ currentDate: '2026-08-10', withMatchToday: true, adminOnThirdTeam: true });
    const initialized = ensureGameSession(league, { now: mockNow }).league;

    // 1. Seed state via PUT /api/state
    const seedResp = await fetch(`${base}/api/state`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ expectedRevision: 0, state: { league: initialized, players } }),
    });
    assert.equal(seedResp.status, 200);

    // 2. Test >8MB payload (~10MB) accepted without HTTP 413!
    const largeBlob = 'x'.repeat(10 * 1024 * 1024);
    const bigResp = await fetch(`${base}/api/state`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        expectedRevision: 1,
        state: { league: initialized, players, largeDebugNote: largeBlob },
      }),
    });
    const bigPayloadResponse = await bigResp.json();
    assert.equal(bigResp.status, 200, `Payloads > 8MB (up to 32MB) must succeed without HTTP 413: ${JSON.stringify(bigPayloadResponse).slice(0, 500)}`);

    // Reset back to lean state for sync endpoint tests
    const leanResp = await fetch(`${base}/api/state`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ expectedRevision: 2, state: { league: initialized, players } }),
    });
    assert.equal(leanResp.status, 200);

    // 3. POST /api/sync/queue-action
    const queueResp = await fetch(`${base}/api/sync/queue-action`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        action: {
          type: 'TRANSFER_BID',
          buyerTeamId: 'club-bayern',
          sellerTeamId: 'club-inter',
          playerId: 'p-i-cm2',
          fee: 55,
          salary: 8,
          promisedRole: 'Wichtig',
        },
      }),
    });
    assert.equal(queueResp.status, 200);
    const queueBody = await queueResp.json();
    assert.equal(queueBody.action.type, 'TRANSFER_BID');
    assert.equal(queueBody.state.league.pendingActions.length, 1);

    // 4. POST /api/sync/ready (1/3 human managers)
    const readyResp = await fetch(`${base}/api/sync/ready`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ teamId: 'club-bayern', ready: true }),
    });
    assert.equal(readyResp.status, 200);
    const readyBody = await readyResp.json();
    assert.equal(readyBody.sync.readyCount, 1);
    assert.equal(readyBody.sync.totalHumans, 3);
    assert.equal(readyBody.sync.synced, false);

    // 5. POST /api/sync/force-day rejected for non-admin (403)
    const nonAdminForce = await fetch(`${base}/api/sync/force-day`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ actorTeamId: 'club-bayern' }),
    });
    assert.equal(nonAdminForce.status, 403);

    // 6. POST /api/sync/force-day succeeds for admin (club-city)
    const adminForce = await fetch(`${base}/api/sync/force-day`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ actorTeamId: 'club-city' }),
    });
    assert.equal(adminForce.status, 200);
    const forceBody = await adminForce.json();
    assert.equal(forceBody.sync.synced, true);
    assert.equal(forceBody.sync.triggeredBy, 'ADMIN_FORCE');
    assert.equal(forceBody.state.league.currentDate, '2026-08-11');
    assert.ok(forceBody.resultsCount >= 2, 'Results autosave must sync after daily matches');

    // 7. POST /api/sync/inbox-action marks a DAILY_RECAP message read
    const recapMsg = forceBody.state.league.inboxMessages.find(
      (m) => m.category === 'DAILY_RECAP' && m.recipientTeamId === 'club-bayern',
    );
    assert.ok(recapMsg);
    const inboxResp = await fetch(`${base}/api/sync/inbox-action`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        messageId: recapMsg.id,
        actorTeamId: 'club-bayern',
        actionType: 'MARK_READ',
      }),
    });
    assert.equal(inboxResp.status, 200);
    const inboxBody = await inboxResp.json();
    assert.equal(inboxBody.result.message.isRead, true);

    // 8. Auto-timer triggers TIMER sync when mockNow passes phaseEndTime
    mockNow = inboxBody.state.league.gameSession.phaseEndTime + 5_000;
    const timerResult = await server.checkAutoTimer();
    assert.equal(timerResult.triggered, true);
    const afterTimerState = await fetch(`${base}/api/state`).then((r) => r.json());
    assert.equal(afterTimerState.state.league.currentDate, '2026-08-12');
    assert.equal(afterTimerState.state.league.gameSession.lastSyncTriggeredBy, 'TIMER');

    // 9. Verify 423 Locked when isSimulating is true on POST /api/sync/queue-action
    const simState = structuredClone(afterTimerState.state);
    simState.league.gameSession.isSimulating = true;
    await fetch(`${base}/api/state`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ expectedRevision: afterTimerState.revision, state: simState }),
    });
    const lockedResp = await fetch(`${base}/api/sync/queue-action`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        action: { type: 'LINEUP_UPDATE', actorTeamId: 'club-bayern', teamId: 'club-bayern', formation: '4-4-2' },
      }),
    });
    assert.equal(lockedResp.status, 423);
  } finally {
    await new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
    await rm(dir, { recursive: true, force: true });
  }
});
