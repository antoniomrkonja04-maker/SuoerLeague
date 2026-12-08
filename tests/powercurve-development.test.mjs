import test from 'node:test';
import assert from 'node:assert/strict';
import {
  developPlayerForNewSeason,
  getLowerTierValueMultiplier,
  isHistoricGoatSeason,
  normalizeTierLevel,
} from '../src/open-football-sim.mjs';
import {
  advanceToNextSeason,
  computeSeasonDevelopmentPreview,
  evolvePlayerForNextSeason,
} from '../src/season-progression-core.mjs';
import { buildSchedule, simulateEntireSeason } from '../src/calendar-core.mjs';
import { completeSeasonForRollover } from './helpers/complete-season-for-rollover.mjs';

function buildLeagueForDevelopmentTests() {
  const teams = Array.from({ length: 30 }, (_, idx) => ({
    id: `club-${idx + 1}`,
    name: `Club ${idx + 1}`,
    managerType: idx === 0 ? 'human' : 'cpu',
    managerName: idx === 0 ? 'Admin' : `CPU ${idx + 1}`,
    budget: 150,
  }));

  const positions = ['GK', 'LB', 'CB', 'CB', 'RB', 'DM', 'CM', 'CM', 'LW', 'RW', 'ST', 'ST', 'CM', 'CB', 'GK'];
  const players = [];
  const picks = [];
  const contracts = {};

  for (let t = 0; t < teams.length; t += 1) {
    const team = teams[t];
    const baseClubOvr = 74 + Math.max(0, 12 - Math.floor(t / 3));
    for (let i = 0; i < 15; i += 1) {
      const pid = `${team.id}-p${i + 1}`;
      const pos = positions[i];
      const age = i === 10 ? 19 : i === 14 ? 36 : (22 + (i % 8));
      const rating = Math.min(91, i < 11 ? baseClubOvr : baseClubOvr - 4);
      const potential = age <= 21 ? Math.min(94, rating + 10) : Math.min(93, rating + 2);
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
        salary: 4.0,
        contractUntil: 2029,
        yearsRemaining: 3,
        releaseClause: 50,
      };
    }
  }

  return {
    league: {
      name: 'Super League',
      season: '2026/27',
      currentDate: '2026-07-31',
      adminName: 'Admin',
      teams,
      draft: { order: teams.map((t) => t.id), picks, completed: true },
      contracts,
      squads: {},
      schedule: buildSchedule(teams, '2026-08-01', '2026/27'),
      matchHistory: [],
      playerStats: {},
    },
    players,
  };
}

test('Slow multi-season PowerCurve: an 80 OVR 20yo does NOT hit 95+ in 3 seasons and never jumps +4/+5/+6 in one season', () => {
  const rng = () => 0.55;
  let player = {
    id: 'prospect-80',
    name: 'Florian Wirtz',
    position: 'AM',
    age: 20,
    rating: 80,
    potential: 96,
  };

  const stat = { matches: 34, goals: 14, assists: 11, averageRating: 7.45 };
  const deltas = [];
  for (let s = 0; s < 3; s += 1) {
    const evo = developPlayerForNewSeason(player, stat, { rng, tier: 1 });
    deltas.push(evo.ratingDelta);
    assert.ok(evo.ratingDelta >= 0 && evo.ratingDelta <= 3, `Single-season delta must be <= 3, got ${evo.ratingDelta}`);
    player = evo.player;
  }

  assert.equal(player.age, 23);
  assert.ok(player.rating >= 83 && player.rating <= 88, `Expected realistic 3-season climb to 83-88, got ${player.rating} (deltas=${deltas.join(',')})`);
  assert.ok(player.rating < 95, `80 OVR 20yo must NEVER hit 95+ in 3 seasons, got ${player.rating}`);
});

test('Ages 17-21 typical +1..+2 with rare +3 generational breakout, and Ages 22-25 capped at +1 once OVR >= 85', () => {
  const rng = () => 0.6;

  // Typical U20 solid season -> +1 or +2
  const normalKid = { id: 'kid-normal', name: 'Normal U20', position: 'CM', age: 19, rating: 74, potential: 86 };
  const normalRes = developPlayerForNewSeason(normalKid, { matches: 26, goals: 4, assists: 6, averageRating: 7.05 }, { rng, tier: 1 });
  assert.ok(normalRes.ratingDelta >= 1 && normalRes.ratingDelta <= 2, `Expected +1..+2, got ${normalRes.ratingDelta}`);

  // Rare generational wonderkid breakout -> max +3, never +4/+5
  const prodigy = { id: 'kid-prodigy', name: 'Lamine Prodigy', position: 'RW', age: 18, rating: 75, potential: 94, devProgress: 0.4 };
  const breakoutRes = developPlayerForNewSeason(
    prodigy,
    { matches: 36, goals: 22, assists: 15, averageRating: 7.95 },
    { rng: () => 0.95, tier: 1 },
  );
  assert.equal(breakoutRes.ratingDelta, 3, `Expected rare generational breakout +3, got ${breakoutRes.ratingDelta}`);
  assert.ok(breakoutRes.ratingDelta <= 3);

  // Ages 22-25 with OVR >= 85: heavily damped to max +1 per season
  const star23 = { id: 'star-86', name: 'Peak Rising Star', position: 'ST', age: 23, rating: 86, potential: 94 };
  const star23Res = developPlayerForNewSeason(
    star23,
    { matches: 36, goals: 26, assists: 10, averageRating: 7.75 },
    { rng: () => 0.95, tier: 1 },
  );
  assert.ok(star23Res.ratingDelta >= 0 && star23Res.ratingDelta <= 1, `OVR >= 85 must be max +1/season, got ${star23Res.ratingDelta}`);
});

test('Top-end asymptotic gates & 99 OVR generational GOAT exclusivity', () => {
  const rng = () => 0.9;

  // 88-91 needs 7.4+ avg rating
  const p89 = { id: 'p89', position: 'CM', age: 26, rating: 89, potential: 93 };
  const p89Low = developPlayerForNewSeason(p89, { matches: 34, goals: 6, assists: 8, averageRating: 7.20 }, { rng, tier: 1 });
  const p89High = developPlayerForNewSeason(p89, { matches: 34, goals: 10, assists: 12, averageRating: 7.55 }, { rng, tier: 1 });
  assert.equal(p89Low.ratingDelta, 0, '89 OVR with 7.20 avg must not grow');
  assert.equal(p89High.ratingDelta, 1, '89 OVR with 7.55 avg earns +1');

  // 92-95 superstar does NOT casually hit 99; needs Ballon d'Or 7.8+ & 25+ G+A just for +1
  let p95 = { id: 'p95', position: 'ST', age: 25, rating: 95, potential: 99 };
  const p95Good = developPlayerForNewSeason(p95, { matches: 36, goals: 18, assists: 5, averageRating: 7.65 }, { rng, tier: 1 });
  assert.equal(p95Good.nextRating, 95, '95 OVR with 7.65 avg & 23 G+A must stay 95');

  // Even 3 straight Ballon d'Or seasons from 95 cannot casually jump straight to 99
  for (let s = 0; s < 3; s += 1) {
    const res = developPlayerForNewSeason(p95, { matches: 36, goals: 24, assists: 10, averageRating: 7.92 }, { rng, tier: 1 });
    p95 = res.player;
  }
  assert.ok(p95.rating < 99, `95 OVR superstar must NOT casually reach 99, got ${p95.rating}`);

  // 98 OVR with mortal/great (non-historic) season is HARD-CAPPED below 99
  const p98 = { id: 'p98', position: 'ST', age: 27, rating: 98, potential: 99 };
  const p98NonHistoric = developPlayerForNewSeason(
    p98,
    { matches: 36, goals: 26, assists: 12, averageRating: 8.05 }, // < 8.2 and < 45 G+A
    { rng, tier: 1 },
  );
  assert.equal(p98NonHistoric.goatQualified, false);
  assert.equal(p98NonHistoric.cappedByGoatGate, true);
  assert.equal(p98NonHistoric.nextRating, 98);

  // 98 OVR with PA < 99 cannot reach 99 even with historic numbers
  const p98LowPa = { id: 'p98-pa98', position: 'ST', age: 27, rating: 98, potential: 98 };
  const p98LowPaRes = developPlayerForNewSeason(
    p98LowPa,
    { matches: 38, goals: 35, assists: 15, averageRating: 8.40 },
    { rng, tier: 1 },
  );
  assert.equal(p98LowPaRes.nextRating, 98);

  // 98 OVR outside age 23..30 (e.g. 21 or 31) cannot reach 99
  const p98TooYoung = developPlayerForNewSeason(
    { ...p98, age: 21 },
    { matches: 38, goals: 35, assists: 15, averageRating: 8.40 },
    { rng, tier: 1 },
  );
  const p98TooOld = developPlayerForNewSeason(
    { ...p98, age: 31 },
    { matches: 38, goals: 35, assists: 15, averageRating: 8.40 },
    { rng, tier: 1 },
  );
  assert.ok(p98TooYoung.nextRating <= 98);
  assert.ok(p98TooOld.nextRating <= 98);

  // ONLY 98 OVR + PA 99 + age 23..30 + all-time historic season reaches 99 OVR!
  const goatOutfield = developPlayerForNewSeason(
    { ...p98, eliteSeasonStreak: 2 },
    { matches: 38, goals: 32, assists: 16, averageRating: 8.32 },
    { rng, tier: 1 },
  );
  assert.equal(goatOutfield.goatQualified, true);
  assert.equal(goatOutfield.nextRating, 99);
  assert.equal(goatOutfield.ratingDelta, 1);

  // Historic GK season (25+ clean sheets, avgRating >= 8.2) also unlocks 99 OVR
  const goatGk = developPlayerForNewSeason(
    { id: 'gk-98', position: 'GK', age: 28, rating: 98, potential: 99, eliteSeasonStreak: 2 },
    { matches: 38, goals: 0, assists: 0, cleanSheets: 26, averageRating: 8.25 },
    { rng, tier: 1 },
  );
  assert.equal(isHistoricGoatSeason({ position: 'GK', age: 28, rating: 98, potential: 99 }, { matches: 38, cleanSheets: 26, averageRating: 8.25 }), true);
  assert.equal(goatGk.goatQualified, true);
  assert.equal(goatGk.nextRating, 99);
});

test('Ages 30-32 show stability to gentle -1 and Ages 33+ decline -1..-3 (slower for GK)', () => {
  const rng = () => 0.5;
  const outfield31 = developPlayerForNewSeason(
    { id: 'cm-31', position: 'CM', age: 31, rating: 85, potential: 85 },
    { matches: 30, goals: 4, assists: 5, averageRating: 6.9 },
    { rng, tier: 1 },
  );
  const gk31 = developPlayerForNewSeason(
    { id: 'gk-31', position: 'GK', age: 31, rating: 85, potential: 85 },
    { matches: 32, cleanSheets: 14, averageRating: 7.0 },
    { rng, tier: 1 },
  );
  assert.ok(outfield31.ratingDelta >= -1 && outfield31.ratingDelta <= 0);
  assert.equal(gk31.ratingDelta, 0, '31yo GK in solid form stays stable');

  const outfield35 = developPlayerForNewSeason(
    { id: 'st-35', position: 'ST', age: 35, rating: 84, potential: 84 },
    { matches: 22, goals: 6, assists: 2, averageRating: 6.5 },
    { rng, tier: 1 },
  );
  const gk35 = developPlayerForNewSeason(
    { id: 'gk-35', position: 'GK', age: 35, rating: 84, potential: 84 },
    { matches: 30, cleanSheets: 12, averageRating: 7.05 },
    { rng, tier: 1 },
  );
  assert.ok(outfield35.ratingDelta <= -1 && outfield35.ratingDelta >= -3);
  assert.ok(gk35.ratingDelta <= -1 && gk35.ratingDelta >= -2);
  assert.ok(gk35.ratingDelta >= outfield35.ratingDelta, 'GK declines slower than outfield veteran');
});

test('Lower-tier flatter curves: Tier 2 (~65%, soft cap 84) & Tier 3 (~50%, soft cap 78) grow slower than Tier 1', () => {
  assert.equal(normalizeTierLevel('tier-1'), 1);
  assert.equal(normalizeTierLevel('tier-2'), 2);
  assert.equal(normalizeTierLevel('tier-3'), 3);

  const runFourSeasons = (tier) => {
    let p = { id: `prospect-t${tier}`, position: 'CM', age: 18, rating: 69, potential: 91 };
    const stat = { matches: 32, goals: 7, assists: 8, averageRating: 7.25 };
    for (let s = 0; s < 4; s += 1) {
      const res = developPlayerForNewSeason(p, stat, { rng: () => 0.5, tier });
      p = res.player;
    }
    return p.rating - 69;
  };

  const t1Gain = runFourSeasons(1);
  const t2Gain = runFourSeasons(2);
  const t3Gain = runFourSeasons(3);

  assert.ok(t1Gain > t2Gain, `Tier 1 gain (${t1Gain}) must exceed Tier 2 gain (${t2Gain})`);
  assert.ok(t2Gain >= t3Gain, `Tier 2 gain (${t2Gain}) must not trail Tier 3 gain (${t3Gain})`);
  assert.ok(t3Gain >= 2, `Tier 3 youngster still develops steadily (${t3Gain})`);

  // Soft ceiling enforcement: Tier 2 ~84, Tier 3 ~78 unless promoted/transferred to Tier 1
  const t2Capped = developPlayerForNewSeason(
    { id: 't2-cap', position: 'ST', age: 20, rating: 84, potential: 92 },
    { matches: 34, goals: 20, assists: 8, averageRating: 7.5 },
    { rng: () => 0.8, tier: 2 },
  );
  assert.equal(t2Capped.nextRating, 84);
  assert.equal(t2Capped.cappedByTierCeiling, true);

  const t2PromotedToT1 = developPlayerForNewSeason(
    { id: 't2-cap', position: 'ST', age: 20, rating: 84, potential: 92 },
    { matches: 34, goals: 20, assists: 8, averageRating: 7.5 },
    { rng: () => 0.8, tier: 1 },
  );
  assert.ok(t2PromotedToT1.nextRating > 84, 'Same player grows past 84 once in Tier 1');

  const t3Capped = developPlayerForNewSeason(
    { id: 't3-cap', position: 'LW', age: 19, rating: 78, potential: 89 },
    { matches: 34, goals: 15, assists: 10, averageRating: 7.4 },
    { rng: () => 0.8, tier: 3 },
  );
  assert.equal(t3Capped.nextRating, 78);
  assert.equal(t3Capped.cappedByTierCeiling, true);
});

test('getLowerTierValueMultiplier discounts older lower-tier players while preserving strong value for U22 gems', () => {
  assert.equal(getLowerTierValueMultiplier({ age: 26, rating: 84, potential: 84 }, 1), 1.0);

  const olderT2 = getLowerTierValueMultiplier({ age: 26, rating: 76, potential: 76 }, 2);
  const olderT3 = getLowerTierValueMultiplier({ age: 26, rating: 69, potential: 69 }, 3);
  assert.ok(olderT2 >= 0.58 && olderT2 <= 0.66, `Expected ~0.62 Tier 2 baseline, got ${olderT2}`);
  assert.ok(olderT3 >= 0.38 && olderT3 <= 0.46, `Expected ~0.42 Tier 3 baseline, got ${olderT3}`);

  const youngModT2 = getLowerTierValueMultiplier({ age: 21, rating: 74, potential: 80 }, 2);
  const youngGemT2 = getLowerTierValueMultiplier({ age: 19, rating: 75, potential: 91 }, 2);
  const youngGemT3 = getLowerTierValueMultiplier({ age: 18, rating: 70, potential: 90 }, 3);
  const youngAvgT3 = getLowerTierValueMultiplier({ age: 22, rating: 68, potential: 74 }, 3);

  assert.ok(youngModT2 >= 0.78 && youngModT2 <= 1.05, `Expected 0.78-1.05, got ${youngModT2}`);
  assert.ok(youngGemT2 >= 0.95 && youngGemT2 <= 1.05, `Expected high value for Tier 2 gem, got ${youngGemT2}`);
  assert.ok(youngGemT3 >= 0.92 && youngGemT3 <= 1.05, `Expected high value for Tier 3 gem, got ${youngGemT3}`);
  assert.ok(youngAvgT3 >= 0.78 && youngAvgT3 <= 0.90, `Expected 0.78-0.90, got ${youngAvgT3}`);
  assert.ok(youngGemT2 > youngModT2 && youngModT2 > olderT2);
  assert.ok(youngGemT3 > youngAvgT3 && youngAvgT3 > olderT3);
});

test('computeSeasonDevelopmentPreview and advanceToNextSeason track identical per-player lastSeasonDelta and per-team deltas for Season Recap awards', () => {
  const { league, players } = buildLeagueForDevelopmentTests();
  const completed = completeSeasonForRollover(league, { playerPool: players }).league;
  const snapshotBefore = JSON.stringify(completed.teams.map((t) => t.budget));

  const preview = computeSeasonDevelopmentPreview(completed, players, { seed: 'recap-parity' });
  assert.equal(JSON.stringify(completed.teams.map((t) => t.budget)), snapshotBefore, 'Preview must not mutate league');
  assert.ok(preview.playerDeltas.length >= 450);
  assert.equal(preview.teamDeltas.length, 30);
  assert.ok(preview.mostImprovedPlayer && typeof preview.mostImprovedPlayer.ratingDelta === 'number');
  assert.ok(preview.mostImprovedTeam && typeof preview.mostImprovedTeam.rankDelta === 'number');
  assert.ok(typeof preview.mostImprovedTeam.ovrDelta === 'number');

  // Verify parity between preview and actual advanceToNextSeason rollover
  const rolled = advanceToNextSeason(completed, players, { isHost: true, seed: 'recap-parity' });
  assert.equal(rolled.error, undefined);

  // Evolved players store exact lastSeasonDelta matching preview
  const mipId = preview.mostImprovedPlayer.playerId;
  const rolledMip = rolled.players.find((p) => p.id === mipId);
  assert.ok(rolledMip, 'Most improved player should exist in rolled players');
  assert.equal(rolledMip.lastSeasonDelta, preview.mostImprovedPlayer.ratingDelta);
  assert.equal(rolledMip.rating - rolledMip.previousRating, rolledMip.lastSeasonDelta);

  // Staying Tier 1 teams carry exact lastSeasonOvrDelta & lastSeasonRankDelta
  const stayingTeam = rolled.league.teams.find((t) => preview.teamDeltaById[t.id]);
  assert.ok(stayingTeam);
  assert.equal(stayingTeam.lastSeasonOvrDelta, preview.teamDeltaById[stayingTeam.id].ovrDelta);
  assert.equal(stayingTeam.lastSeasonRankDelta, preview.teamDeltaById[stayingTeam.id].rankDelta);

  // Season history and summary archive Most Improved Player & Team
  const archived = rolled.league.seasonHistory.at(-1);
  assert.equal(archived.mostImprovedPlayer.playerId, preview.mostImprovedPlayer.playerId);
  assert.equal(archived.mostImprovedTeam.teamId, preview.mostImprovedTeam.teamId);
  assert.equal(rolled.summary.mostImprovedPlayer.playerId, preview.mostImprovedPlayer.playerId);
  assert.equal(rolled.summary.mostImprovedTeam.teamId, preview.mostImprovedTeam.teamId);

  // Backward-compatible wrapper evolvePlayerForNextSeason works with tier option
  const wrapped = evolvePlayerForNextSeason(
    { id: 'wrap-1', position: 'ST', age: 19, rating: 75, potential: 90 },
    { matches: 30, goals: 14, assists: 6, averageRating: 7.4 },
    () => 0.5,
    { tier: 2 },
  );
  assert.equal(wrapped.tier, 2);
  assert.equal(wrapped.lastSeasonDelta, wrapped.ratingDelta);
});
