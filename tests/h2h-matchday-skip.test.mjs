import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';

import {
  ensureGameSession,
  findNextHumanVsHumanMatchday,
  forceThroughNextHumanMatchday,
} from '../src/multiplayer-sync-core.mjs';
import {
  renderAdminForceModal,
  renderMultiplayerSyncBar,
} from '../src/multiplayer-inbox-view.mjs';
import { createCareerServer } from '../src/career-server.mjs';

function buildH2HLeague({ currentDate = '2026-08-10', schedule = [], extra = {} } = {}) {
  const teams = [
    {
      id: 'club-arsenal',
      name: 'Arsenal',
      country: 'eng',
      league: 'England',
      managerType: 'human',
      managerName: 'HostAdmin',
      budget: 230,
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
      budget: 250,
      prestige: 95,
      tier: 1,
    },
    {
      id: 'club-inter',
      name: 'Inter Mailand',
      country: 'ita',
      league: 'Italien',
      managerType: 'cpu',
      managerName: 'CPU Inter',
      budget: 190,
      prestige: 86,
      tier: 1,
    },
    {
      id: 'club-bvb',
      name: 'Borussia Dortmund',
      country: 'ger',
      league: 'Deutschland',
      managerType: 'cpu',
      managerName: 'CPU BVB',
      budget: 170,
      prestige: 84,
      tier: 1,
    },
  ];

  const players = [
    { id: 'p-a-gk', name: 'David Raya', position: 'GK', rating: 85, age: 30, nationality: 'Spanien' },
    { id: 'p-a-cb', name: 'William Saliba', position: 'CB', rating: 88, age: 25, nationality: 'Frankreich' },
    { id: 'p-a-cm', name: 'Martin Odegaard', position: 'CM', rating: 89, age: 27, nationality: 'Norwegen' },
    { id: 'p-a-st', name: 'Bukayo Saka', position: 'RW', rating: 88, age: 25, nationality: 'England' },
    { id: 'p-r-gk', name: 'Thibaut Courtois', position: 'GK', rating: 89, age: 33, nationality: 'Belgien' },
    { id: 'p-r-cb', name: 'Antonio Ruediger', position: 'CB', rating: 87, age: 32, nationality: 'Deutschland' },
    { id: 'p-r-cm', name: 'Jude Bellingham', position: 'CM', rating: 90, age: 23, nationality: 'England' },
    { id: 'p-r-st', name: 'Kylian Mbappe', position: 'ST', rating: 92, age: 27, nationality: 'Frankreich' },
    { id: 'p-i-gk', name: 'Yann Sommer', position: 'GK', rating: 85, age: 36, nationality: 'Schweiz' },
    { id: 'p-i-cb', name: 'Alessandro Bastoni', position: 'CB', rating: 88, age: 27, nationality: 'Italien' },
    { id: 'p-i-cm', name: 'Nicolo Barella', position: 'CM', rating: 87, age: 29, nationality: 'Italien' },
    { id: 'p-i-st', name: 'Lautaro Martinez', position: 'ST', rating: 89, age: 28, nationality: 'Argentinien' },
    { id: 'p-d-gk', name: 'Gregor Kobel', position: 'GK', rating: 87, age: 28, nationality: 'Schweiz' },
    { id: 'p-d-cb', name: 'Nico Schlotterbeck', position: 'CB', rating: 85, age: 26, nationality: 'Deutschland' },
    { id: 'p-d-cm', name: 'Julian Brandt', position: 'CM', rating: 84, age: 30, nationality: 'Deutschland' },
    { id: 'p-d-st', name: 'Serhou Guirassy', position: 'ST', rating: 85, age: 30, nationality: 'Guinea' },
  ];

  const clubMap = { a: teams[0], r: teams[1], i: teams[2], d: teams[3] };
  const picks = players.map((p, idx) => {
    const team = clubMap[p.id.split('-')[1]];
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

  const league = {
    name: 'H2H Skip Super League',
    season: '2026/27',
    adminName: 'HostAdmin',
    currentDate,
    currentHour: 9,
    teams,
    draft: { picks },
    schedule,
    matchHistory: [],
    squads: {},
    contracts: {},
    playerStats: {},
    news: [],
    mailItems: [],
    ...extra,
  };

  return {
    league: ensureGameSession(league, { now: 1_760_600_000_000 }).league,
    players,
  };
}

test('findNextHumanVsHumanMatchday ignores CPU/Human-vs-CPU/completed matches and supports league + knockout fixtures', () => {
  const { league } = buildH2HLeague({
    currentDate: '2026-08-10',
    schedule: [
      { id: 'past-h2h', round: 1, date: '2026-08-08', homeId: 'club-arsenal', awayId: 'club-real', status: 'scheduled' },
      { id: 'done-h2h', round: 2, date: '2026-08-10', homeId: 'club-arsenal', awayId: 'club-real', status: 'completed' },
      { id: 'cpu-only', round: 3, date: '2026-08-11', homeId: 'club-inter', awayId: 'club-bvb', status: 'scheduled' },
      { id: 'human-vs-cpu', round: 4, date: '2026-08-13', homeId: 'club-arsenal', awayId: 'club-inter', status: 'scheduled' },
      { id: 'played-flag-h2h', round: 5, date: '2026-08-14', homeId: 'club-real', awayId: 'club-arsenal', status: 'scheduled', played: true },
      { id: 'next-h2h', round: 6, date: '2026-08-16', homeId: 'club-arsenal', awayId: 'club-real', status: 'scheduled' },
      { id: 'later-h2h', round: 10, date: '2026-08-25', homeId: 'club-real', awayId: 'club-arsenal', status: 'scheduled' },
    ],
  });

  const found = findNextHumanVsHumanMatchday(league);
  assert.ok(found);
  assert.equal(found.date, '2026-08-16');
  assert.equal(found.round, 6);
  assert.equal(found.fixtures.length, 1);
  assert.equal(found.fixtures[0].id, 'next-h2h');
  assert.equal(found.fixtures[0].homeName, 'Arsenal');
  assert.equal(found.fixtures[0].awayName, 'Real Madrid');

  // Dated knockout H2H fixture earlier than league fixture must also be discovered
  league.knockout = {
    rounds: {
      qf: [
        {
          id: 'ko-qf-1',
          round: 'qf',
          roundLabel: 'VIERTELFINALE',
          date: '2026-08-15',
          home: { teamId: 'club-real', teamName: 'Real Madrid' },
          away: { teamId: 'club-arsenal', teamName: 'Arsenal' },
          status: 'scheduled',
          winnerTeamId: null,
        },
      ],
    },
  };
  const foundKo = findNextHumanVsHumanMatchday(league);
  assert.ok(foundKo);
  assert.equal(foundKo.date, '2026-08-15');
  assert.equal(foundKo.fixtures[0].id, 'ko-qf-1');
  assert.equal(foundKo.fixtures[0].competition, 'knockout');
});

test('forceThroughNextHumanMatchday skips CPU-only and Human-vs-CPU matchdays and stops BEFORE the H2H matchday', () => {
  const { league, players } = buildH2HLeague({
    currentDate: '2026-08-10',
    schedule: [
      { id: 'md-cpu-1', round: 1, date: '2026-08-11', homeId: 'club-inter', awayId: 'club-bvb', status: 'scheduled' },
      { id: 'md-hvc-1', round: 2, date: '2026-08-13', homeId: 'club-arsenal', awayId: 'club-inter', status: 'scheduled' },
      { id: 'md-hvc-2', round: 2, date: '2026-08-13', homeId: 'club-real', awayId: 'club-bvb', status: 'scheduled' },
      { id: 'md-h2h-target', round: 3, date: '2026-08-16', homeId: 'club-arsenal', awayId: 'club-real', status: 'scheduled' },
      { id: 'md-h2h-side', round: 3, date: '2026-08-16', homeId: 'club-inter', awayId: 'club-bvb', status: 'scheduled' },
    ],
  });

  const res = forceThroughNextHumanMatchday(league, {
    actorTeamId: 'club-arsenal',
    playerPool: players,
    now: 1_760_600_000_000,
  });

  assert.equal(res.ok, true);
  assert.equal(res.alreadyOnMatchday, false);
  assert.equal(res.daysAdvanced, 6);
  assert.equal(res.targetDate, '2026-08-16');
  assert.equal(res.fixtures.length, 1);
  assert.equal(res.fixtures[0].id, 'md-h2h-target');
  assert.equal(res.league.currentDate, '2026-08-16');
  assert.equal(res.league.gameSession.currentDate, '2026-08-16');

  // All intermediate CPU-only and Human-vs-CPU fixtures were simulated
  assert.equal(res.league.schedule.find((f) => f.id === 'md-cpu-1').status, 'completed');
  assert.equal(res.league.schedule.find((f) => f.id === 'md-hvc-1').status, 'completed');
  assert.equal(res.league.schedule.find((f) => f.id === 'md-hvc-2').status, 'completed');
  assert.equal(res.summary.simulatedMatchesCount, 3);

  // Target Human-vs-Human matchday remains UNPLAYED!
  assert.equal(res.league.schedule.find((f) => f.id === 'md-h2h-target').status, 'scheduled');
  assert.equal(res.league.schedule.find((f) => f.id === 'md-h2h-side').status, 'scheduled');
  assert.equal(res.league.matchHistory.some((m) => m.fixtureId === 'md-h2h-target'), false);
});

test('forceThroughNextHumanMatchday advances 0 days when already on an H2H matchday and preserves the unplayed match', () => {
  const { league, players } = buildH2HLeague({
    currentDate: '2026-08-16',
    schedule: [
      { id: 'md-h2h-today', round: 3, date: '2026-08-16', homeId: 'club-arsenal', awayId: 'club-real', status: 'scheduled' },
    ],
  });

  const res = forceThroughNextHumanMatchday(league, {
    actorTeamId: 'club-arsenal',
    playerPool: players,
    now: 1_760_600_000_000,
  });

  assert.equal(res.ok, true);
  assert.equal(res.alreadyOnMatchday, true);
  assert.equal(res.daysAdvanced, 0);
  assert.equal(res.targetDate, '2026-08-16');
  assert.equal(res.fixtures.length, 1);
  assert.equal(res.fixtures[0].id, 'md-h2h-today');
  assert.equal(res.league, league);
  assert.equal(res.league.schedule[0].status, 'scheduled');
});

test('forceThroughNextHumanMatchday returns safe non-destructive errors for no H2H left, non-admin, and maxDays cap', () => {
  const { league, players } = buildH2HLeague({
    currentDate: '2026-08-10',
    schedule: [
      { id: 'md-hvc-only', round: 1, date: '2026-08-12', homeId: 'club-arsenal', awayId: 'club-inter', status: 'scheduled' },
      { id: 'md-h2h-done', round: 2, date: '2026-08-14', homeId: 'club-arsenal', awayId: 'club-real', status: 'completed' },
    ],
  });

  // 1. No H2H left
  const noneRes = forceThroughNextHumanMatchday(league, {
    actorTeamId: 'club-arsenal',
    playerPool: players,
  });
  assert.equal(noneRes.ok, false);
  assert.equal(noneRes.noUpcomingHumanFixtures, true);
  assert.match(noneRes.error, /Kein offener Spieltag zwischen echten Spielern/);
  assert.equal(noneRes.league, league);
  assert.equal(league.currentDate, '2026-08-10');

  // 2. Non-admin rejected
  const nonAdminRes = forceThroughNextHumanMatchday(league, {
    actorTeamId: 'club-real',
    playerPool: players,
  });
  assert.equal(nonAdminRes.ok, false);
  assert.equal(nonAdminRes.unauthorized, true);
  assert.equal(nonAdminRes.league, league);

  // 3. maxDays safety cap
  const farLeague = buildH2HLeague({
    currentDate: '2026-08-10',
    schedule: [
      { id: 'md-h2h-far', round: 20, date: '2026-09-20', homeId: 'club-arsenal', awayId: 'club-real', status: 'scheduled' },
    ],
  }).league;
  const capRes = forceThroughNextHumanMatchday(farLeague, {
    actorTeamId: 'club-arsenal',
    maxDays: 10,
    playerPool: players,
  });
  assert.equal(capRes.ok, false);
  assert.match(capRes.error, /mehr als 10 Tage/);
  assert.equal(capRes.league, farLeague);
  assert.equal(farLeague.currentDate, '2026-08-10');
});

test('POST /api/sync/force-through-next-human-matchday works end-to-end with admin check, skip, alreadyOnMatchday, no-H2H, and 423 lock', async () => {
  const dir = await mkdtemp(path.join(process.cwd(), '.tmp-h2h-skip-server-'));
  const server = createCareerServer({
    statePath: path.join(dir, 'shared-state.json'),
    resultsPath: path.join(dir, 'results-autosave.json'),
    now: () => 1_760_600_000_000,
    enableAutoTimer: false,
  });

  try {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    const endpoint = `${base}/api/sync/force-through-next-human-matchday`;

    const { league, players } = buildH2HLeague({
      currentDate: '2026-08-10',
      schedule: [
        { id: 'api-cpu-1', round: 1, date: '2026-08-11', homeId: 'club-inter', awayId: 'club-bvb', status: 'scheduled' },
        { id: 'api-hvc-1', round: 2, date: '2026-08-13', homeId: 'club-arsenal', awayId: 'club-inter', status: 'scheduled' },
        { id: 'api-h2h-1', round: 3, date: '2026-08-15', homeId: 'club-arsenal', awayId: 'club-real', status: 'scheduled' },
      ],
    });

    const seedRes = await fetch(`${base}/api/state`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ expectedRevision: 0, state: { league, players } }),
    });
    assert.equal(seedRes.status, 200);
    const seeded = await seedRes.json();

    // 1. Non-admin rejected (403)
    const denied = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ actorTeamId: 'club-real' }),
    });
    assert.equal(denied.status, 403);
    const deniedBody = await denied.json();
    assert.equal(deniedBody.ok, false);
    assert.equal(deniedBody.unauthorized, true);

    // 2. Admin skips across CPU + Human-vs-CPU matchdays and stops on H2H matchday
    const skipRes = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ actorTeamId: 'club-arsenal' }),
    });
    assert.equal(skipRes.status, 200);
    const skipBody = await skipRes.json();
    assert.equal(skipBody.ok, true);
    assert.equal(skipBody.alreadyOnMatchday, false);
    assert.equal(skipBody.daysAdvanced, 5);
    assert.equal(skipBody.targetDate, '2026-08-15');
    assert.equal(skipBody.fixtures.length, 1);
    assert.equal(skipBody.fixtures[0].id, 'api-h2h-1');
    assert.ok(skipBody.revision > seeded.revision);
    assert.equal(skipBody.state.league.currentDate, '2026-08-15');
    assert.equal(skipBody.state.league.schedule.find((f) => f.id === 'api-cpu-1').status, 'completed');
    assert.equal(skipBody.state.league.schedule.find((f) => f.id === 'api-hvc-1').status, 'completed');
    assert.equal(skipBody.state.league.schedule.find((f) => f.id === 'api-h2h-1').status, 'scheduled');

    // 3. Already on H2H matchday -> 200 alreadyOnMatchday: true, 0 days advanced, no revision bump
    const alreadyRes = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ actorTeamId: 'club-arsenal' }),
    });
    assert.equal(alreadyRes.status, 200);
    const alreadyBody = await alreadyRes.json();
    assert.equal(alreadyBody.ok, true);
    assert.equal(alreadyBody.alreadyOnMatchday, true);
    assert.equal(alreadyBody.daysAdvanced, 0);
    assert.equal(alreadyBody.revision, skipBody.revision);
    assert.equal(alreadyBody.state.league.schedule.find((f) => f.id === 'api-h2h-1').status, 'scheduled');

    // 4. Mark H2H match completed -> calling endpoint returns 400 non-destructive error
    const completedState = structuredClone(skipBody.state);
    completedState.league.schedule.find((f) => f.id === 'api-h2h-1').status = 'completed';
    const updateRes = await fetch(`${base}/api/state`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ expectedRevision: skipBody.revision, state: completedState }),
    });
    assert.equal(updateRes.status, 200);
    const updated = await updateRes.json();

    const noMoreRes = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ actorTeamId: 'club-arsenal' }),
    });
    assert.equal(noMoreRes.status, 400);
    const noMoreBody = await noMoreRes.json();
    assert.equal(noMoreBody.ok, false);
    assert.equal(noMoreBody.noUpcomingHumanFixtures, true);

    // 5. Locked session returns 423
    const lockedState = structuredClone(updated.state);
    lockedState.league.gameSession.isSimulating = true;
    const lockPut = await fetch(`${base}/api/state`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ expectedRevision: updated.revision, state: lockedState }),
    });
    assert.equal(lockPut.status, 200);

    const lockedRes = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ actorTeamId: 'club-arsenal' }),
    });
    assert.equal(lockedRes.status, 423);
  } finally {
    await new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
    await rm(dir, { recursive: true, force: true });
  }
});

test('Sync Bar and Admin Force Modal render the 1v1 matchday skip control with next matchup & date', () => {
  const { league } = buildH2HLeague({
    currentDate: '2026-08-10',
    schedule: [
      { id: 'ui-hvc', round: 1, date: '2026-08-12', homeId: 'club-arsenal', awayId: 'club-inter', status: 'scheduled' },
      { id: 'ui-h2h', round: 2, date: '2027-01-08', homeId: 'club-arsenal', awayId: 'club-real', status: 'scheduled' },
    ],
  });

  // Admin sees H2H skip button in Sync Bar with Arsenal vs. Real Madrid and German date 08.01.2027
  const adminBar = renderMultiplayerSyncBar(league, {
    activeManagerTeamId: 'club-arsenal',
    isAdmin: true,
    now: 1_760_600_000_000,
  });
  assert.match(adminBar, /data-action="admin-force-next-human-matchday"/);
  assert.match(adminBar, /Bis zum nächsten 1v1-Spieltag/);
  assert.match(adminBar, /Arsenal vs\. Real Madrid/);
  assert.match(adminBar, /08\.01\.2027/);

  // Non-admin does NOT see the admin H2H skip button
  const guestBar = renderMultiplayerSyncBar(league, {
    activeManagerTeamId: 'club-real',
    isAdmin: false,
    now: 1_760_600_000_000,
  });
  assert.doesNotMatch(guestBar, /data-action="admin-force-next-human-matchday"/);

  // Admin Force Modal renders both next-matchday and next-human-matchday controls
  const modalHtml = renderAdminForceModal(league, { open: true });
  assert.match(modalHtml, /data-action="confirm-admin-force-next-matchday"/);
  assert.match(modalHtml, /data-action="confirm-admin-force-next-human-matchday"/);
  assert.match(modalHtml, /Arsenal vs\. Real Madrid/);
  assert.match(modalHtml, /08\.01\.2027/);

  // When already on the H2H matchday, the button is disabled
  const todayLeague = buildH2HLeague({
    currentDate: '2027-01-08',
    schedule: [
      { id: 'ui-h2h', round: 2, date: '2027-01-08', homeId: 'club-arsenal', awayId: 'club-real', status: 'scheduled' },
    ],
  }).league;
  const todayModal = renderAdminForceModal(todayLeague, { open: true });
  assert.match(todayModal, /data-action="confirm-admin-force-next-human-matchday"[^>]*disabled/);
  assert.match(todayModal, /Heute spielbereit: Arsenal vs\. Real Madrid/);
});
