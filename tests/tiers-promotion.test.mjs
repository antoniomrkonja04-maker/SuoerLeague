import test from 'node:test';
import assert from 'node:assert/strict';
import { seedTeams } from '../src/teams.mjs';
import { buildSchedule, simulateEntireSeason } from '../src/calendar-core.mjs';
import { advanceToNextSeason } from '../src/season-progression-core.mjs';
import {
  buildLiveMatchLeagueContextForTier,
  ensureLeagueTiers,
  ensurePromotionPlayoffs,
  getPromotionPlayoffMatch,
  getTierStandings,
  LOWER_TIER_SQUAD_SIZE,
  recordPromotionPlayoffMatch,
  resolveSeasonPromotionRelegation,
  simulateAllLowerTiersSeason,
  simulateLowerTiersThroughDate,
  simulatePromotionPlayoffs,
  TIER_2_CLUBS,
  TIER_3_CLUBS,
} from '../src/tiers-core.mjs';
import { renderTiersView } from '../src/tiers-view.mjs';
import { completeSeasonForRollover } from './helpers/complete-season-for-rollover.mjs';

function buildFull30TeamLeague({ humanIndex = 0 } = {}) {
  const teams = seedTeams.map((t, idx) => ({
    ...t,
    managerType: idx === humanIndex ? 'human' : 'cpu',
    managerName: idx === humanIndex ? 'Admin' : `CPU ${idx + 1}`,
    budget: 150,
  }));

  const positions = ['GK', 'LB', 'CB', 'CB', 'RB', 'DM', 'CM', 'CM', 'LW', 'RW', 'ST', 'ST', 'CM', 'CB', 'GK', 'LW'];
  const players = [];
  const picks = [];
  const contracts = {};

  for (let t = 0; t < teams.length; t += 1) {
    const team = teams[t];
    // Give clubs differentiated OVR so standings are well-spread
    const clubTierBoost = Math.max(0, 8 - Math.floor(t / 4));
    for (let i = 0; i < 16; i += 1) {
      const pid = `${team.id}-p${i + 1}`;
      const pos = positions[i];
      const rating = Math.min(92, (i < 11 ? 77 : 72) + clubTierBoost);
      const age = 20 + (i % 10);
      players.push({
        id: pid,
        name: `${team.name} Pro ${i + 1}`,
        club: team.name,
        position: pos,
        age,
        baseAge: age,
        rating,
        baseRating: rating,
        potential: Math.min(94, rating + 3),
      });
      picks.push({
        playerId: pid,
        playerName: `${team.name} Pro ${i + 1}`,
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
        salary: 4.5,
        contractUntil: 2029,
        yearsRemaining: 3,
        releaseClause: 55,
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

test('ensureLeagueTiers initializes 40 distinct European clubs, 800 realistic players, 38-round schedules, and zero K.O. phase for Tier 2 & Tier 3', () => {
  const { league } = buildFull30TeamLeague();
  const originalPickCount = league.draft.picks.length;
  const originalTeamIds = league.teams.map((t) => t.id);

  const first = ensureLeagueTiers(league);
  assert.equal(first.initialized, true);

  // Idempotent on second call
  const second = ensureLeagueTiers(first.league);
  assert.equal(second.initialized, false);

  // Tier 1 teams and Snake Draft picks are completely untouched
  assert.deepEqual(first.league.teams.map((t) => t.id), originalTeamIds);
  assert.equal(first.league.draft.picks.length, originalPickCount);

  const tier2 = first.league.lowerTiers.tiers['tier-2'];
  const tier3 = first.league.lowerTiers.tiers['tier-3'];

  assert.equal(tier2.teams.length, 20);
  assert.equal(tier3.teams.length, 20);
  assert.equal(tier2.hasKnockoutPhase, false);
  assert.equal(tier2.knockout, null);
  assert.equal(tier3.hasKnockoutPhase, false);
  assert.equal(tier3.knockout, null);

  // All 70 clubs across Tier 1, Tier 2, Tier 3 have distinct IDs and names
  const allClubs = [...first.league.teams, ...tier2.teams, ...tier3.teams];
  assert.equal(new Set(allClubs.map((c) => c.id)).size, 70);
  assert.equal(new Set(allClubs.map((c) => c.name.toLowerCase())).size, 70);

  // 26-player realistic squads per club
  for (const club of tier2.teams) {
    const roster = tier2.rosters[club.id];
    assert.equal(roster.length, LOWER_TIER_SQUAD_SIZE);
    for (const p of roster) {
      assert.ok(p.rating >= 71 && p.rating <= 81, `Tier 2 OVR out of range: ${p.rating}`);
      assert.ok(p.age >= 17 && p.age <= 34);
      assert.ok(p.position && p.nationality && p.name);
    }
  }
  for (const club of tier3.teams) {
    const roster = tier3.rosters[club.id];
    assert.equal(roster.length, LOWER_TIER_SQUAD_SIZE);
    for (const p of roster) {
      assert.ok(p.rating >= 63 && p.rating <= 73, `Tier 3 OVR out of range: ${p.rating}`);
      assert.ok(p.age >= 17 && p.age <= 34);
      assert.ok(p.position && p.nationality && p.name);
    }
  }

  // 38 rounds x 10 matches = 380 fixtures per lower tier, double round-robin
  for (const tier of [tier2, tier3]) {
    assert.equal(tier.schedule.length, 380);
    const rounds = new Set(tier.schedule.map((f) => f.round));
    assert.equal(rounds.size, 38);
    const pairKeys = new Set(tier.schedule.map((f) => `${f.homeId}>${f.awayId}`));
    assert.equal(pairKeys.size, 380, 'Every ordered pair (home>away) must occur exactly once');
  }
});

test('getTierStandings marks explicit promote-direct, promote-playoff, safe, and relegate zones across all 3 tiers', () => {
  const { league } = buildFull30TeamLeague();
  const ensured = ensureLeagueTiers(league).league;

  const t1 = getTierStandings(ensured, 'tier-1');
  assert.equal(t1.length, 30);
  assert.equal(t1[0].zone, 'direct-knockout');
  assert.equal(t1[7].zone, 'direct-knockout');
  assert.equal(t1[8].zone, 'playoff');
  assert.equal(t1[23].zone, 'playoff');
  assert.equal(t1[24].zone, 'safe');
  assert.equal(t1[26].zone, 'safe');
  assert.equal(t1[27].zone, 'relegate');
  assert.equal(t1[28].zone, 'relegate');
  assert.equal(t1[29].zone, 'relegate');

  for (const tierId of ['tier-2', 'tier-3']) {
    const rows = getTierStandings(ensured, tierId);
    assert.equal(rows.length, 20);
    assert.equal(rows[0].zone, 'promote-direct');
    assert.equal(rows[1].zone, 'promote-direct');
    assert.equal(rows[2].zone, 'promote-playoff');
    assert.equal(rows[5].zone, 'promote-playoff');
    assert.equal(rows[6].zone, 'safe');
    assert.equal(rows[16].zone, 'safe');
    assert.equal(rows[17].zone, 'relegate');
    assert.equal(rows[18].zone, 'relegate');
    assert.equal(rows[19].zone, 'relegate');
    assert.ok(rows.every((r) => r.squadCount === LOWER_TIER_SQUAD_SIZE));
  }
});

test('simulateLowerTiersThroughDate, Aufstiegsspiele live-ticker recording, penalty tiebreakers, and simulatePromotionPlayoffs work cleanly', () => {
  const { league } = buildFull30TeamLeague();
  const midSim = simulateLowerTiersThroughDate(league, '2026-10-15');
  assert.ok(midSim.simulatedCount > 0);
  assert.ok(midSim.byTier['tier-2'].completedFixtures > 0 && midSim.byTier['tier-2'].completedFixtures < 380);
  assert.equal(midSim.league.lowerTiers.tiers['tier-2'].promotionPlayoffs, null);

  // Simulate right up to the end of Round 38 (before playoff final date)
  const lastRegDate = midSim.league.lowerTiers.tiers['tier-2'].schedule.at(-1).date;
  const regDone = simulateLowerTiersThroughDate(midSim.league, lastRegDate);
  assert.equal(regDone.byTier['tier-2'].completedFixtures, 380);
  assert.equal(regDone.byTier['tier-3'].completedFixtures, 380);

  const poReady = ensurePromotionPlayoffs(regDone.league, 'tier-2');
  assert.equal(poReady.error, undefined);
  assert.equal(poReady.promotionPlayoffs.semifinals.length, 2);
  assert.equal(poReady.promotionPlayoffs.semifinals[0].home.seed, 3);
  assert.equal(poReady.promotionPlayoffs.semifinals[0].away.seed, 6);
  assert.equal(poReady.promotionPlayoffs.semifinals[1].home.seed, 4);
  assert.equal(poReady.promotionPlayoffs.semifinals[1].away.seed, 5);
  assert.equal(poReady.promotionPlayoffs.final.status, 'pending');

  // Verify Live-Ticker context helper
  const liveCtx = buildLiveMatchLeagueContextForTier(poReady.league, 'tier-2');
  assert.equal(liveCtx.league.teams.length, 20);
  assert.equal(liveCtx.players.length, 20 * LOWER_TIER_SQUAD_SIZE);
  assert.ok(getPromotionPlayoffMatch(poReady.league, 'tier-2', 'tier-2-po-sf-1'));

  // Reject unresolved draw in Aufstiegsspiele
  const drawErr = recordPromotionPlayoffMatch(poReady.league, 'tier-2', 'tier-2-po-sf-1', 1, 1);
  assert.ok(drawErr.error);

  // Record SF1 via penalty shootout (Live-Ticker completion)
  const sf1Res = recordPromotionPlayoffMatch(poReady.league, 'tier-2', 'tier-2-po-sf-1', 2, 2, {
    penaltyScore: { home: 5, away: 4 },
    extraTime: true,
  });
  assert.equal(sf1Res.error, undefined);
  assert.equal(sf1Res.match.winnerTeamId, poReady.promotionPlayoffs.semifinals[0].home.teamId);
  assert.equal(sf1Res.promotionPlayoffs.final.homeId, sf1Res.match.winnerTeamId);

  // Record SF2 via away win (#5 beats #4)
  const sf2Res = recordPromotionPlayoffMatch(sf1Res.league, 'tier-2', 'tier-2-po-sf-2', 0, 2);
  assert.equal(sf2Res.error, undefined);
  assert.equal(sf2Res.promotionPlayoffs.final.status, 'scheduled');
  assert.equal(sf2Res.promotionPlayoffs.final.awayId, poReady.promotionPlayoffs.semifinals[1].away.teamId);

  // Finish Final with simulatePromotionPlayoffs
  const finSim = simulatePromotionPlayoffs(sf2Res.league, 'tier-2');
  assert.equal(finSim.error, undefined);
  assert.equal(finSim.promotionPlayoffs.completed, true);
  assert.ok(finSim.winner?.teamId);
  assert.ok(
    [sf1Res.match.winnerTeamId, sf2Res.match.winnerTeamId].includes(finSim.winner.teamId),
    'Playoff winner must be one of the two SF winners',
  );
});

test('multi-season rollover swaps exact Top 3 promoted & Bottom 3 relegated clubs across Tier 1/2/3 while preserving human managers and archiving seasonHistory', () => {
  const { league: initialLeague, players: initialPlayers } = buildFull30TeamLeague({ humanIndex: 0 });
  const withTiers = ensureLeagueTiers(initialLeague).league;

  // Complete Tier 1 (870 matches) + Tier 2 (380 + Aufstiegsspiele) + Tier 3 (380 + Aufstiegsspiele)
  const allDone = completeSeasonForRollover(withTiers, { playerPool: initialPlayers }).league;

  const promoRel = resolveSeasonPromotionRelegation(allDone);
  assert.equal(promoRel.ready, true);
  assert.equal(promoRel.tier1Relegated.length, 3);
  assert.equal(promoRel.tier2Promoted.length, 3);
  assert.equal(promoRel.tier2Relegated.length, 3);
  assert.equal(promoRel.tier3Promoted.length, 3);

  // Verify #1, #2 direct + Aufstiegsspiele winner for both Tier 2 & Tier 3
  const t2Table = getTierStandings(allDone, 'tier-2');
  const t2Winner = allDone.lowerTiers.tiers['tier-2'].promotionPlayoffs.winner;
  assert.deepEqual(
    promoRel.tier2Promoted.map((c) => c.teamId),
    [t2Table[0].teamId, t2Table[1].teamId, t2Winner.teamId],
  );
  assert.deepEqual(
    promoRel.tier2Relegated.map((c) => c.teamId),
    t2Table.slice(-3).map((c) => c.teamId),
  );

  const t3Table = getTierStandings(allDone, 'tier-3');
  const t3Winner = allDone.lowerTiers.tiers['tier-3'].promotionPlayoffs.winner;
  assert.deepEqual(
    promoRel.tier3Promoted.map((c) => c.teamId),
    [t3Table[0].teamId, t3Table[1].teamId, t3Winner.teamId],
  );

  // Rollover Season 1 -> Season 2
  const roll1 = advanceToNextSeason(allDone, initialPlayers, { isHost: true, seed: 'tiers-s1' });
  assert.equal(roll1.error, undefined);
  assert.equal(roll1.league.season, '2027/28');

  const s2Tier1Ids = new Set(roll1.league.teams.map((t) => t.id));
  const s2Tier2Ids = new Set(roll1.league.lowerTiers.tiers['tier-2'].teams.map((t) => t.id));
  const s2Tier3Ids = new Set(roll1.league.lowerTiers.tiers['tier-3'].teams.map((t) => t.id));

  assert.equal(s2Tier1Ids.size, 30);
  assert.equal(s2Tier2Ids.size, 20);
  assert.equal(s2Tier3Ids.size, 20);
  assert.equal(new Set([...s2Tier1Ids, ...s2Tier2Ids, ...s2Tier3Ids]).size, 70);

  // Exact swaps verified!
  for (const rel of promoRel.tier1Relegated) {
    assert.equal(s2Tier1Ids.has(rel.teamId), false, `${rel.teamName} should relegate out of Tier 1`);
    assert.equal(s2Tier2Ids.has(rel.teamId), true, `${rel.teamName} should appear in Tier 2`);
  }
  for (const prom of promoRel.tier2Promoted) {
    assert.equal(s2Tier1Ids.has(prom.teamId), true, `${prom.teamName} should promote into Tier 1`);
    assert.equal(s2Tier2Ids.has(prom.teamId), false, `${prom.teamName} should leave Tier 2`);
    const promotedPicks = roll1.league.draft.picks.filter((p) => p.teamId === prom.teamId);
    assert.ok(promotedPicks.length >= 14, `Promoted club ${prom.teamName} must have >= 14 Tier 1 picks`);
  }
  for (const rel of promoRel.tier2Relegated) {
    assert.equal(s2Tier3Ids.has(rel.teamId), true, `${rel.teamName} should relegate into Tier 3`);
  }
  for (const prom of promoRel.tier3Promoted) {
    assert.equal(s2Tier2Ids.has(prom.teamId), true, `${prom.teamName} should promote into Tier 2`);
  }

  // Human manager is preserved in Tier 1
  const humanManagersS2 = roll1.league.teams.filter((t) => t.managerType === 'human');
  assert.equal(humanManagersS2.length, 1);
  assert.equal(humanManagersS2[0].managerName, 'Admin');

  // Season history archived promotion/relegation summary
  const archived = roll1.league.seasonHistory[0];
  assert.equal(archived.promotionRelegation.tier1Relegated.length, 3);
  assert.equal(archived.promotionRelegation.tier2Promoted.length, 3);
  assert.equal(archived.promotionRelegation.tier2Relegated.length, 3);
  assert.equal(archived.promotionRelegation.tier3Promoted.length, 3);

  // Fresh Season 2 schedules for all 3 tiers & zero K.O. phase on lower tiers
  assert.equal(roll1.league.schedule.length, 870);
  assert.equal(roll1.league.lowerTiers.tiers['tier-2'].schedule.length, 380);
  assert.equal(roll1.league.lowerTiers.tiers['tier-3'].schedule.length, 380);
  assert.equal(roll1.league.lowerTiers.tiers['tier-2'].matchHistory.length, 0);
  assert.equal(roll1.league.lowerTiers.tiers['tier-2'].promotionPlayoffs, null);
  assert.equal(roll1.league.lowerTiers.tiers['tier-2'].knockout, null);

  // Season 2 -> Season 3 consecutive rollover works cleanly too!
  const s2Done = completeSeasonForRollover(roll1.league, { playerPool: roll1.players }).league;
  const roll2 = advanceToNextSeason(s2Done, roll1.players, { isHost: true, seed: 'tiers-s2' });
  assert.equal(roll2.error, undefined);
  assert.equal(roll2.league.season, '2028/29');
  assert.equal(roll2.league.seasonHistory.length, 2);
  assert.equal(roll2.league.teams.length, 30);
  assert.equal(roll2.league.lowerTiers.tiers['tier-2'].teams.length, 20);
  assert.equal(roll2.league.lowerTiers.tiers['tier-3'].teams.length, 20);
  assert.equal(roll2.league.teams.filter((t) => t.managerType === 'human').length, 1);
});

test('renderTiersView renders all 3 tier tabs, color-coded zones, squad counts, Aufstiegsspiele bracket & Live-Ticker buttons with zero emojis', () => {
  const { league } = buildFull30TeamLeague();
  const ensured = ensureLeagueTiers(league).league;

  // Before regular season finishes
  const htmlMid = renderTiersView(ensured, { selectedTierId: 'tier-2', isHost: true });
  assert.match(htmlMid, /Tier 1 · Super League/);
  assert.match(htmlMid, /Tier 2 · 20 Teams/);
  assert.match(htmlMid, /Tier 3 · 20 Teams/);
  assert.match(htmlMid, /is-zone-promote-direct/);
  assert.match(htmlMid, /is-zone-promote-playoff/);
  assert.match(htmlMid, /is-zone-relegate/);
  assert.match(htmlMid, /26 Spieler/);
  assert.match(htmlMid, /data-action="simulate-promotion-playoffs"/);
  assert.match(htmlMid, /KEINE K\.-O\.-PHASE/);

  // After Round 38 finishes -> Aufstiegsspiele Live-Ticker buttons appear
  const lastDate = ensured.lowerTiers.tiers['tier-2'].schedule.at(-1).date;
  const regDone = simulateLowerTiersThroughDate(ensured, lastDate).league;
  const htmlPlayoffs = renderTiersView(regDone, { selectedTierId: 'tier-2', isHost: true });
  assert.match(htmlPlayoffs, /data-action="open-promotion-live-match"/);
  assert.match(htmlPlayoffs, /Live-Ticker spielen/);
  assert.match(htmlPlayoffs, /Halbfinale 1 \(#3 vs #6\)/);
  assert.match(htmlPlayoffs, /Halbfinale 2 \(#4 vs #5\)/);
  assert.match(htmlPlayoffs, /Aufstiegs-Finale/);

  // Tier 1 & Tier 3 views render cleanly
  const htmlT1 = renderTiersView(regDone, { selectedTierId: 'tier-1', isHost: true });
  assert.match(htmlT1, /Abstieg in Tier 2/);
  const htmlT3 = renderTiersView(regDone, { selectedTierId: 'tier-3', isHost: false });
  assert.match(htmlT3, /Super League 3 · League One/);

  // Zero emojis in rendered HTML
  const emojiRegex = /[\p{Extended_Pictographic}]/u;
  assert.equal(emojiRegex.test(htmlMid), false);
  assert.equal(emojiRegex.test(htmlPlayoffs), false);
  assert.equal(emojiRegex.test(htmlT1), false);
  assert.equal(emojiRegex.test(htmlT3), false);
});

test('advanceToNextSeason preserves human manager seat in Tier 1 even if their club finishes in Tier 1 relegation spots (#28-#30)', () => {
  const { league: initialLeague, players: initialPlayers } = buildFull30TeamLeague({ humanIndex: 29 });
  const withTiers = ensureLeagueTiers(initialLeague).league;
  const allDone = completeSeasonForRollover(withTiers, { playerPool: initialPlayers }).league;

  // Force the human team (club-30) to finish #30 by making all its matches 0-5 losses
  const humanTeamId = allDone.teams[29].id;
  for (const m of allDone.matchHistory) {
    if (m.homeId === humanTeamId) {
      m.homeScore = 0;
      m.awayScore = 5;
    } else if (m.awayId === humanTeamId) {
      m.homeScore = 5;
      m.awayScore = 0;
    }
  }

  const standingsBefore = getTierStandings(allDone, 'tier-1');
  assert.equal(standingsBefore[29].teamId, humanTeamId);
  assert.equal(standingsBefore[29].zone, 'relegate');

  const roll = advanceToNextSeason(allDone, initialPlayers, { isHost: true, seed: 'human-rel-test' });
  assert.equal(roll.error, undefined);

  // Club-30 relegated cleanly into Tier 2
  assert.equal(roll.league.teams.some((t) => t.id === humanTeamId), false);
  assert.equal(roll.league.lowerTiers.tiers['tier-2'].teams.some((t) => t.id === humanTeamId), true);

  // Human manager 'Admin' is preserved in Tier 1 on the top promoted Tier 2 club
  const humansInT1 = roll.league.teams.filter((t) => t.managerType === 'human');
  assert.equal(humansInT1.length, 1);
  assert.equal(humansInT1[0].managerName, 'Admin');
  assert.equal(roll.summary.promotionRelegation.reassignedHumanManagers.length, 1);
  assert.equal(roll.summary.promotionRelegation.reassignedHumanManagers[0].fromTeamId, humanTeamId);
  assert.equal(roll.summary.promotionRelegation.reassignedHumanManagers[0].toTeamId, humansInT1[0].id);
});
