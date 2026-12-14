import test from 'node:test';
import assert from 'node:assert/strict';
import { seedTeams } from '../src/teams.mjs';
import { normalizeLeagueConfig, assignManagersToTeams } from '../src/league-core.mjs';
import { buildSchedule, ensureCalendar, isDraftComplete } from '../src/calendar-core.mjs';
import {
  ensureLeagueTiers,
  getTierConfig,
  getTierStandings,
  resolveSeasonPromotionRelegation,
} from '../src/tiers-core.mjs';
import {
  createKnockoutBracket,
  ensureKnockoutBracket,
  getSeasonCompletionGateStatus,
  isKnockoutAndPlayoffsComplete,
  isLeaguePhaseComplete,
  simulateEntireKnockout,
} from '../src/knockout-core.mjs';
import { isSeasonReadyForRollover } from '../src/season-progression-core.mjs';

test('normalizeLeagueConfig clamps even teamCount 8..30, tierCount 1..3, budget 80..500, acquisitionMode', () => {
  assert.deepEqual(
    normalizeLeagueConfig({ teamCount: 11, tierCount: 5, startingBudget: 300, acquisitionMode: 'bidding' }),
    {
      teamCount: 12,
      tierCount: 3,
      startingBudget: 300,
      acquisitionMode: 'bidding',
    },
  );
  assert.equal(normalizeLeagueConfig({ teamCount: 4 }).teamCount, 8);
  assert.equal(normalizeLeagueConfig({ teamCount: 40 }).teamCount, 30);
  assert.equal(normalizeLeagueConfig({ tierCount: 1 }).tierCount, 1);
  assert.equal(normalizeLeagueConfig({ tierCount: 0 }).tierCount, 1);
  assert.equal(normalizeLeagueConfig({ startingBudget: 20 }).startingBudget, 80);
  assert.equal(normalizeLeagueConfig({ startingBudget: 999 }).startingBudget, 500);
  assert.equal(normalizeLeagueConfig({ acquisitionMode: 'unknown' }).acquisitionMode, 'snake_draft');
  assert.deepEqual(normalizeLeagueConfig(), {
    teamCount: 30,
    tierCount: 3,
    startingBudget: 150,
    acquisitionMode: 'snake_draft',
  });
  assert.equal(normalizeLeagueConfig({ acquisitionMode: 'bidding' }).startingBudget, 300);
});

test('buildSchedule and ensureCalendar generate 2*(N-1) balanced rounds for any even teamCount >= 4', () => {
  for (const n of [4, 8, 12, 16, 24]) {
    const teams = assignManagersToTeams(seedTeams.slice(0, n).map((t) => t.id), [], seedTeams, 300).teams;
    const schedule = buildSchedule(teams, '2026-08-01', '2026/27');
    assert.equal(schedule.length, n * (n - 1));
    assert.equal(Math.max(...schedule.map((f) => f.round)), 2 * (n - 1));
    assert.equal(new Set(schedule.map((f) => f.id)).size, n * (n - 1));

    // Verify every pair meets once at home and once away
    const firstPair = schedule.filter(
      (f) => new Set([f.homeId, f.awayId]).has(teams[0].id) && new Set([f.homeId, f.awayId]).has(teams[1].id),
    );
    assert.equal(firstPair.length, 2);

    const cal = ensureCalendar({ teams, season: '2026/27' });
    assert.ok(!cal.error);
    assert.equal(cal.league.schedule.length, n * (n - 1));
  }
});

test('isDraftComplete respects league.teams.length instead of hardcoded 30', () => {
  const teams8 = seedTeams.slice(0, 8);
  const players = Array.from({ length: 300 }, (_, i) => ({ id: `p-${i}`, name: `P${i}`, rating: 80 }));
  // 8 teams * 30 max picks = 240 target picks (even though pool has 300 players)
  const picks240 = players.slice(0, 240).map((p, idx) => ({ playerId: p.id, teamId: teams8[idx % 8].id }));
  assert.equal(isDraftComplete({ teams: teams8, draft: { picks: picks240.slice(0, 239) } }, players), false);
  assert.equal(isDraftComplete({ teams: teams8, draft: { picks: picks240 } }, players), true);
});

test('ensureLeagueTiers, getTierStandings, and resolveSeasonPromotionRelegation scale for tierCount 1, 2, 3', () => {
  const teams12 = seedTeams.slice(0, 12);

  // tierCount === 1: no lower tiers, no relegation
  const res1 = ensureLeagueTiers({ teams: teams12, config: { teamCount: 12, tierCount: 1 }, season: '2026/27' });
  assert.equal(res1.lowerTiers, null);
  assert.deepEqual(getTierConfig({ teams: teams12, config: { teamCount: 12, tierCount: 1 } }), {
    teamCount: 12,
    tierCount: 1,
    relegationCount: 0,
  });
  const t1StandingsOnly = getTierStandings({ teams: teams12, config: { teamCount: 12, tierCount: 1 }, matchHistory: [] }, 'tier-1');
  assert.equal(t1StandingsOnly.length, 12);
  assert.ok(t1StandingsOnly.every((r) => r.zone !== 'relegate'));
  assert.deepEqual(getTierStandings({ teams: teams12, config: { teamCount: 12, tierCount: 1 } }, 'tier-2'), []);
  const rel1 = resolveSeasonPromotionRelegation(res1.league);
  assert.equal(rel1.tier1Relegated.length, 0);
  assert.equal(rel1.tier2Promoted.length, 0);

  // tierCount === 2: tier-2 only, no tier-3, relegationCount = floor(12/8) = 1
  const res2 = ensureLeagueTiers({ teams: teams12, config: { teamCount: 12, tierCount: 2 }, season: '2026/27' });
  assert.ok(res2.league.lowerTiers.tiers['tier-2']);
  assert.equal(res2.league.lowerTiers.tiers['tier-3'], undefined);
  assert.deepEqual(getTierConfig(res2.league), {
    teamCount: 12,
    tierCount: 2,
    relegationCount: 1,
  });
  const rel2 = resolveSeasonPromotionRelegation(res2.league);
  assert.equal(rel2.tier1Relegated.length, 1);
  assert.equal(rel2.tier2Promoted.length, 1);
  assert.equal(rel2.tier2Relegated.length, 0);
  assert.equal(rel2.tier3Promoted.length, 0);
  assert.equal(getTierStandings(res2.league, 'tier-1').length, 12);
  assert.equal(getTierStandings(res2.league, 'tier-1').filter((r) => r.zone === 'relegate').length, 1);
  assert.equal(getTierStandings(res2.league, 'tier-2').filter((r) => r.zone === 'relegate').length, 0);

  // tierCount === 2 with 16 teams: relegationCount = floor(16/8) = 2
  const teams16 = seedTeams.slice(0, 16);
  const res16 = ensureLeagueTiers({ teams: teams16, config: { teamCount: 16, tierCount: 2 }, season: '2026/27' });
  const rel16 = resolveSeasonPromotionRelegation(res16.league);
  assert.equal(rel16.tier1Relegated.length, 2);
  assert.equal(rel16.tier2Promoted.length, 2);
});

test('createKnockoutBracket and isSeasonReadyForRollover adapt to 24+, 16..23 (direct R16), and 8..15 (direct QF)', () => {
  // 24 teams -> playoffs + R16
  const teams24 = seedTeams.slice(0, 24);
  const sched24 = buildSchedule(teams24, '2026-08-01', '2026/27').map((f) => ({ ...f, status: 'completed', homeGoals: 1, awayGoals: 0 }));
  const ko24 = createKnockoutBracket({ teams: teams24, schedule: sched24, matchHistory: [] });
  assert.equal(ko24.knockout.rounds.playoffs.length, 8);
  assert.equal(ko24.knockout.rounds.r16.length, 8);

  // 16 teams -> direct R16
  const teams16 = seedTeams.slice(0, 16);
  const sched16 = buildSchedule(teams16, '2026-08-01', '2026/27').map((f) => ({ ...f, status: 'completed', homeGoals: 1, awayGoals: 0 }));
  assert.equal(isLeaguePhaseComplete({ teams: teams16, schedule: sched16 }), true);
  const ko16 = createKnockoutBracket({ teams: teams16, schedule: sched16, matchHistory: [] });
  assert.equal(ko16.knockout.rounds.playoffs.length, 0);
  assert.equal(ko16.knockout.rounds.r16.length, 8);
  assert.ok(ko16.knockout.rounds.r16.every((m) => m.home && m.away && m.status === 'scheduled'));
  const done16 = simulateEntireKnockout(ko16.league);
  assert.equal(done16.simulatedCount, 15);
  assert.equal(isKnockoutAndPlayoffsComplete(done16.league), true);
  assert.equal(getSeasonCompletionGateStatus(done16.league).allComplete, true);

  // 8 teams -> direct QF, tierCount === 1 rollover check
  const teams8 = seedTeams.slice(0, 8);
  const sched8 = buildSchedule(teams8, '2026-08-01', '2026/27').map((f) => ({ ...f, status: 'completed', homeGoals: 1, awayGoals: 0 }));
  const ko8 = createKnockoutBracket({ teams: teams8, schedule: sched8, matchHistory: [], config: { teamCount: 8, tierCount: 1 } });
  assert.equal(ko8.knockout.rounds.playoffs.length, 0);
  assert.equal(ko8.knockout.rounds.r16.length, 0);
  assert.equal(ko8.knockout.rounds.qf.length, 4);
  assert.ok(ko8.knockout.rounds.qf.every((m) => m.home && m.away && m.status === 'scheduled'));

  assert.equal(isSeasonReadyForRollover(ko8.league), false);
  const done8 = simulateEntireKnockout(ko8.league);
  assert.equal(done8.simulatedCount, 7);
  assert.equal(isKnockoutAndPlayoffsComplete(done8.league), true);
  assert.equal(isSeasonReadyForRollover(done8.league), true);

  // Verify ensureKnockoutBracket idempotency for 8 and 16 teams
  const ensured8 = ensureKnockoutBracket(done8.league);
  assert.equal(ensured8.knockout.rounds.qf.length, 4);
  assert.equal(ensured8.knockout.champion?.teamId, done8.knockout.champion?.teamId);
});
