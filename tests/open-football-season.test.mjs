import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeStaminaCondition,
  deriveOpenFootballSkills,
  simulateOpenFootballMatch,
} from '../src/open-football-sim.mjs';
import {
  advanceToNextSeason,
  evolvePlayerForNextSeason,
  generateSeasonYouthIntake,
  isSeasonReadyForRollover,
} from '../src/season-progression-core.mjs';
import { buildSchedule, isDraftComplete, simulateEntireSeason } from '../src/calendar-core.mjs';
import { renderCalendarView, renderHallOfFamePanel } from '../src/calendar-view.mjs';
import { isTransferWindowOpen } from '../src/transfer-core.mjs';
import { completeSeasonForRollover } from './helpers/complete-season-for-rollover.mjs';

function build30Teams() {
  return Array.from({ length: 30 }, (_, idx) => ({
    id: `t${idx + 1}`,
    name: `Club ${idx + 1}`,
    managerType: idx === 0 ? 'human' : 'cpu',
    managerName: idx === 0 ? 'Admin' : `CPU ${idx + 1}`,
    budget: 150,
  }));
}

function buildTestLeagueWithRosters() {
  const teams = build30Teams();
  const players = [];
  const picks = [];
  const contracts = {};
  const positions = ['GK', 'LB', 'CB', 'CB', 'RB', 'DM', 'CM', 'CM', 'LW', 'RW', 'ST', 'ST', 'CM', 'CB', 'GK'];

  for (const team of teams) {
    for (let i = 0; i < 15; i += 1) {
      const pid = `${team.id}-p${i + 1}`;
      const pos = positions[i];
      const age = i === 0 ? 19 : i === 14 ? 38 : (22 + (i % 9));
      const rating = i < 11 ? 82 : 76;
      const potential = age <= 21 ? 91 : rating + 2;
      players.push({
        id: pid,
        name: `${team.name} Player ${i + 1}`,
        club: team.name,
        position: pos,
        age,
        baseAge: age,
        rating,
        baseRating: rating,
        potential,
      });
      picks.push({
        playerId: pid,
        playerName: `${team.name} Player ${i + 1}`,
        position: pos,
        rating,
        age,
        teamId: team.id,
        teamName: team.name,
        managerName: team.managerName,
        number: picks.length + 1,
        round: i + 1,
      });
      contracts[pid] = {
        playerId: pid,
        teamId: team.id,
        teamName: team.name,
        salary: 5.0,
        contractUntil: i === 12 ? 2027 : 2029, // 1 player per team expires after 2026/27
        yearsRemaining: i === 12 ? 1 : 3,
        releaseClause: 60,
      };
    }
  }

  const schedule = buildSchedule(teams, '2026-08-01', '2026/27');
  return {
    league: {
      name: 'Super League',
      season: '2026/27',
      currentDate: '2026-07-31',
      adminName: 'Admin',
      teams,
      draft: { order: teams.map((t) => t.id), picks },
      contracts,
      squads: {},
      schedule,
      matchHistory: [],
      playerStats: {},
    },
    players,
  };
}

test('Open-Football skills apply slot-fit penalties and stamina condition drains realistically over 90 minutes', () => {
  const naturalSt = deriveOpenFootballSkills({ id: 'st-1', position: 'ST', rating: 88, age: 24 }, 'ST');
  const outOfPosGk = deriveOpenFootballSkills({ id: 'st-1', position: 'ST', rating: 88, age: 24 }, 'GK');

  assert.equal(naturalSt.slotFit.fit, 100);
  assert.ok(naturalSt.SHO > naturalSt.DEF, 'Striker SHO should exceed DEF');
  assert.ok(outOfPosGk.effectiveOvr < naturalSt.effectiveOvr - 15, 'Out-of-position striker in GK suffers severe slot-fit penalty');

  const cond0 = computeStaminaCondition(0, 82, 1.0, 100);
  const cond45 = computeStaminaCondition(45, 82, 1.0, 100);
  const cond90HighPress = computeStaminaCondition(90, 75, 1.18, 100);
  const cond90Compact = computeStaminaCondition(90, 88, 0.88, 100);

  assert.equal(cond0, 100);
  assert.ok(cond45 < 95 && cond45 > 78);
  assert.ok(cond90HighPress < cond90Compact, 'High-pressing low-stamina player drains faster than compact high-stamina player');
  assert.ok(cond90HighPress >= 36 && cond90Compact <= 100);
});

test('Open-Football match engine produces tactical phases, substitutions when bench exists, and fast 870-match season simulation', () => {
  const { league, players } = buildTestLeagueWithRosters();
  const sampleFixture = league.schedule[0];
  const match = simulateOpenFootballMatch(league, sampleFixture, players);

  assert.equal(match.engineVersion, 'open-football-2.0');
  assert.equal(match.lineups.home.length, 11);
  assert.equal(match.lineups.away.length, 11);
  assert.ok(match.stats.phases.buildUp.home + match.stats.phases.buildUp.away > 0);
  assert.ok(match.stats.endCondition.home > 50 && match.stats.endCondition.home < 98);
  assert.ok(Array.isArray(match.substitutions));

  const startMs = performance.now();
  const fullSeason = simulateEntireSeason(league, { isHost: true });
  const elapsedMs = performance.now() - startMs;

  assert.equal(fullSeason.error, undefined);
  assert.equal(fullSeason.league.matchHistory.length, 870);
  assert.ok(elapsedMs < 1200, `Expected 870 Open-Football matches under 1200ms, took ${elapsedMs.toFixed(1)}ms`);
});

test('isSeasonReadyForRollover and advanceToNextSeason enforce host permissions and incomplete-season guards', () => {
  const { league, players } = buildTestLeagueWithRosters();
  assert.equal(isSeasonReadyForRollover(league), false);

  const premature = advanceToNextSeason(league, players, { isHost: true });
  assert.ok(premature.error);

  const completed = completeSeasonForRollover(league, { playerPool: players }).league;
  assert.equal(isSeasonReadyForRollover(completed), true);

  const nonHost = advanceToNextSeason(completed, players, { isHost: false });
  assert.equal(nonHost.error, 'Nur der Liga-Host darf die nächste Saison starten.');
});

test('Open-Football player evolution grows U23 high-potential prospects and declines 31+ veterans', () => {
  const rng = () => 0.5;
  const wonderkid = { id: 'u19-star', name: 'Young Star', position: 'ST', age: 19, rating: 76, potential: 91 };
  const veteran = { id: 'vet-34', name: 'Old Pro', position: 'CB', age: 34, rating: 84, potential: 84 };

  const evolvedKid = evolvePlayerForNextSeason(wonderkid, { matches: 34, goals: 18, assists: 7, averageRating: 7.5 }, rng);
  const evolvedVet = evolvePlayerForNextSeason(veteran, { matches: 20, goals: 0, assists: 0, averageRating: 6.6 }, rng);

  assert.equal(evolvedKid.nextAge, 20);
  assert.ok(evolvedKid.ratingDelta >= 1 && evolvedKid.ratingDelta <= 4, `Expected U23 growth +1..+4, got ${evolvedKid.ratingDelta}`);
  assert.equal(evolvedVet.nextAge, 35);
  assert.ok(evolvedVet.ratingDelta <= -1 && evolvedVet.ratingDelta >= -3, `Expected veteran decline -1..-3, got ${evolvedVet.ratingDelta}`);

  const intake = generateSeasonYouthIntake('2027/28', { seed: 'test-intake' });
  assert.ok(intake.length >= 18 && intake.length <= 24);
  assert.ok(intake.every((p) => p.age >= 17 && p.age <= 19 && p.potential > p.rating && p.isGeneratedTalent));
});

test('multi-season career rollover progresses cleanly across 2026/27 -> 2027/28 -> 2028/29 with Hall of Fame, contracts, budgets, and Youth Intake', () => {
  const { league: initialLeague, players: initialPlayers } = buildTestLeagueWithRosters();

  // Season 1: 2026/27
  const s1Done = completeSeasonForRollover(initialLeague, { playerPool: initialPlayers }).league;
  const roll1 = advanceToNextSeason(s1Done, initialPlayers, { isHost: true, seed: 's1-roll' });
  assert.equal(roll1.error, undefined);
  assert.equal(roll1.league.season, '2027/28');
  assert.equal(roll1.league.draft.completed, true);
  assert.equal(isDraftComplete(roll1.league, [...roll1.players, ...Array.from({ length: 600 }, (_, i) => ({ id: `extra-pool-${i}` }))]), true);
  assert.equal(roll1.league.currentDate, '2027-07-01');
  assert.equal(isTransferWindowOpen(roll1.league.currentDate), true);
  assert.equal(roll1.league.schedule.length, 870);
  assert.equal(roll1.league.schedule[0].date, '2027-08-01');
  assert.equal(roll1.league.matchHistory.length, 0);
  assert.equal(roll1.league.knockout, null);
  assert.equal(roll1.league.seasonHistory.length, 1);
  assert.equal(roll1.league.seasonHistory[0].season, '2026/27');
  assert.ok(roll1.league.seasonHistory[0].leagueChampion?.teamName);
  assert.ok(roll1.league.seasonHistory[0].knockoutChampion?.teamName);
  assert.ok(roll1.league.seasonHistory[0].topScorer?.playerName);
  assert.equal(roll1.league.seasonHistory[0].standingsTop4.length, 4);

  // Prize money boosted club budgets above starting 150M
  assert.ok(roll1.league.teams.every((t) => t.budget > 150));

  // Youth intake added 18..24 U17-U19 regens, and no team dropped below 14 players
  assert.ok(roll1.summary.youthIntakeCount >= 18 && roll1.summary.youthIntakeCount <= 24);
  for (const team of roll1.league.teams) {
    const teamPicks = roll1.league.draft.picks.filter((p) => p.teamId === team.id);
    assert.ok(teamPicks.length >= 14, `Team ${team.id} should retain >= 14 playable squad members, got ${teamPicks.length}`);
  }

  // Season 2: 2027/28 -> 2028/29
  const s2Done = completeSeasonForRollover(roll1.league, { playerPool: roll1.players }).league;
  const completeCalHtml = renderCalendarView({ league: s2Done, selectedDate: s2Done.currentDate, canAdvance: true });
  assert.match(completeCalHtml, /data-action="advance-next-season"/);
  assert.match(completeCalHtml, /Hall of Fame/);
  assert.match(completeCalHtml, /2026\/27/);

  const roll2 = advanceToNextSeason(s2Done, roll1.players, { isHost: true, seed: 's2-roll' });
  assert.equal(roll2.error, undefined);
  assert.equal(roll2.league.season, '2028/29');
  assert.equal(roll2.league.currentDate, '2028-07-01');
  assert.equal(roll2.league.schedule[0].date, '2028-08-01');
  assert.equal(roll2.league.seasonHistory.length, 2);
  assert.deepEqual(roll2.league.seasonHistory.map((h) => h.season), ['2026/27', '2027/28']);

  const hofHtml = renderHallOfFamePanel(roll2.league);
  assert.match(hofHtml, /2026\/27/);
  assert.match(hofHtml, /2027\/28/);
});
