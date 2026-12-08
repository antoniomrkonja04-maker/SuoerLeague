import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSchedule,
  ensureCalendar,
} from '../src/calendar-core.mjs';
import * as timeSimCore from '../src/time-sim-core.mjs';
import {
  DEFAULT_PHASE_DURATION_MS,
  ensureGameSession,
  isLeagueAdmin,
  processNextDaySync,
  setPlayerReadyState,
} from '../src/multiplayer-sync-core.mjs';

function buildLeague({ humanIndices = [0], currentDate = '2026-08-01', currentHour = 9 } = {}) {
  const humanSet = new Set(humanIndices);
  const teams = Array.from({ length: 30 }, (_, index) => ({
    id: `t${index + 1}`,
    name: `Club ${index + 1}`,
    managerType: humanSet.has(index) ? 'human' : 'cpu',
    managerName: humanSet.has(index) ? (index === humanIndices[0] ? 'Admin' : `Manager ${index + 1}`) : `CPU ${index + 1}`,
  }));
  return {
    season: '2026/27',
    adminName: 'Admin',
    teams,
    draft: { picks: [] },
    schedule: buildSchedule(teams, '2026-08-01', '2026/27'),
    currentDate,
    currentHour,
    matchHistory: [],
  };
}

test('time-sim-core removes legacy 6h advance button and keeps clean German date/countdown helpers', () => {
  assert.equal(timeSimCore.advanceCareerBy6Hours, undefined, 'advanceCareerBy6Hours must be removed');
  assert.equal(timeSimCore.renderFmContinueButton, undefined, 'renderFmContinueButton must be removed');

  assert.equal(timeSimCore.formatGermanDate('2026-08-15'), '15.08.2026');
  assert.equal(
    timeSimCore.formatCareerClock({ currentDate: '2026-08-15', currentHour: 12 }),
    'Sa., 15.08.2026 \u00B7 12:00',
  );
  assert.equal(
    timeSimCore.formatClockCompact({ currentDate: '2026-08-15', currentHour: 9 }),
    '15.08.2026 \u00B7 09:00',
  );
  assert.equal(timeSimCore.formatCountdownMmSs(DEFAULT_PHASE_DURATION_MS), '60:00');
  assert.equal(timeSimCore.formatCountdownMmSs(90_000), '01:30');
  assert.equal(timeSimCore.formatCountdownMmSs(0), '00:00');
  assert.equal(timeSimCore.addIsoDays('2026-08-31', 1), '2026-09-01');
});

test('ensureCalendar and ensureGameSession initialize dates cleanly without mutating original league', () => {
  const teams = Array.from({ length: 30 }, (_, index) => ({
    id: `t${index + 1}`,
    name: `Team ${index + 1}`,
    managerType: index === 0 ? 'human' : 'cpu',
    managerName: index === 0 ? 'Admin' : `CPU ${index + 1}`,
  }));

  const fresh = ensureCalendar({ season: '2026/27', teams });
  assert.equal(fresh.error, undefined);
  assert.equal(fresh.league.currentDate, '2026-07-31');

  const sessionRes = ensureGameSession(fresh.league, { now: 1_760_000_000_000 });
  assert.equal(sessionRes.gameSession.currentDate, '2026-07-31');
  assert.equal(sessionRes.gameSession.phaseDurationMs, DEFAULT_PHASE_DURATION_MS);
  assert.equal(fresh.league.gameSession, undefined, 'Original league object must remain immutable');
});

test('processNextDaySync advances day synchronously, simulates all 15 fixtures on matchday, and resets clock to 09:00', () => {
  const league = buildLeague({ humanIndices: [0, 29], currentDate: '2026-08-01', currentHour: 9 });

  const s1 = processNextDaySync(league, {
    triggeredBy: 'ALL_READY',
    now: 1_760_000_000_000,
  });
  assert.equal(s1.error, undefined);
  assert.equal(s1.summary.previousDate, '2026-08-01');
  assert.equal(s1.summary.currentDate, '2026-08-02');
  assert.equal(s1.summary.simulatedMatchesCount, 15, 'All 15 round-1 fixtures including human-vs-human must simulate');
  assert.equal(s1.league.currentDate, '2026-08-02');
  assert.equal(s1.league.currentHour, 9);
  assert.equal(s1.league.matchHistory.length, 15);
  assert.equal(league.currentDate, '2026-08-01', 'Original league must not be mutated');

  // Day 2 has no Tier 1 fixtures -> advances cleanly to 2026-08-03
  const s2 = processNextDaySync(s1.league, {
    triggeredBy: 'TIMER',
    now: 1_760_003_600_000,
  });
  assert.equal(s2.error, undefined);
  assert.equal(s2.summary.simulatedMatchesCount, 0);
  assert.equal(s2.league.currentDate, '2026-08-03');
  assert.equal(s2.league.gameSession.dayNumber, 3);
});

test('ADMIN_FORCE enforces strict Liga-Admin permission while ALL_READY works for all human managers', () => {
  const league = buildLeague({ humanIndices: [0, 1, 29], currentDate: '2026-08-02', currentHour: 9 });

  assert.equal(isLeagueAdmin(league, 't1'), true);
  assert.equal(isLeagueAdmin(league, 't2'), false);

  const nonAdmin = processNextDaySync(league, { triggeredBy: 'ADMIN_FORCE', actorTeamId: 't2' });
  assert.ok(nonAdmin.error);
  assert.equal(nonAdmin.unauthorized, true);

  const emptyActor = processNextDaySync(league, { triggeredBy: 'ADMIN_FORCE', actorTeamId: '' });
  assert.ok(emptyActor.error);
  assert.equal(emptyActor.unauthorized, true);

  const adminOk = processNextDaySync(league, { triggeredBy: 'ADMIN_FORCE', actorTeamId: 't1' });
  assert.equal(adminOk.error, undefined);
  assert.equal(adminOk.league.currentDate, '2026-08-03');

  // All 3 humans ready triggers automatic ALL_READY sync
  const r1 = setPlayerReadyState(league, 't1', true, { autoSyncIfAllReady: true });
  const r2 = setPlayerReadyState(r1.league, 't2', true, { autoSyncIfAllReady: true });
  assert.equal(r2.synced, false);
  const r3 = setPlayerReadyState(r2.league, 't30', true, { autoSyncIfAllReady: true });
  assert.equal(r3.synced, true);
  assert.equal(r3.league.currentDate, '2026-08-03');
});
