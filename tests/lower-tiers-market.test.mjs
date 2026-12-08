import test from 'node:test';
import assert from 'node:assert/strict';
import { seedTeams } from '../src/teams.mjs';
import { buildSchedule } from '../src/calendar-core.mjs';
import {
  ensureLeagueTiers,
  getAllLowerTierPlayers,
  getLowerTierClubDetail,
  LOWER_TIER_SQUAD_SIZE,
  simulateLowerTiersThroughDate,
  transferLowerTierPlayerToTier1,
} from '../src/tiers-core.mjs';
import { renderLowerTierClubView, renderTiersView } from '../src/tiers-view.mjs';
import { calculatePlayerMarketValue } from '../src/transfer-core.mjs';
import {
  advanceScoutingAssignments,
  getPlayerContract,
  getPlayerScoutingReport,
  scoutPlayer,
} from '../src/scouting-talent-core.mjs';
import { renderCommandTransferHubView } from '../src/transfer-hub-view.mjs';

function createTestLeague() {
  const teams = seedTeams.map((t, idx) => ({
    ...t,
    managerType: idx === 0 ? 'human' : 'cpu',
    managerName: idx === 0 ? 'Admin' : `CPU ${idx + 1}`,
    budget: 220,
  }));
  const picks = [];
  const players = [];
  for (let i = 0; i < 6; i += 1) {
    const team = teams[i];
    const pid = `t1-p-${i + 1}`;
    const p = {
      id: pid,
      name: `Tier1 Star ${i + 1}`,
      position: ['ST', 'CM', 'CB', 'LW', 'RW', 'GK'][i],
      rating: 85,
      age: 26,
      potential: 87,
      club: team.name,
    };
    players.push(p);
    picks.push({
      playerId: pid,
      playerName: p.name,
      position: p.position,
      rating: p.rating,
      age: p.age,
      teamId: team.id,
      teamName: team.name,
      managerName: team.managerName,
      number: i + 1,
      round: 1,
    });
  }

  return {
    league: {
      name: 'Super League',
      season: '2026/27',
      currentDate: '2026-08-10',
      adminName: 'Admin',
      teams,
      draft: { order: teams.map((t) => t.id), picks, completed: true },
      contracts: {},
      squads: {},
      scouting: { reports: {}, shortlist: [] },
      schedule: buildSchedule(teams, '2026-08-01', '2026/27'),
      matchHistory: [],
      playerStats: {},
      transfers: [],
      calls: [],
      mailItems: [],
      pendingDeals: [],
    },
    players,
  };
}

test('Lower tiers generate 26-player squads (1040 total) with balanced positions and U21 high-potential gems', () => {
  const { league } = createTestLeague();
  const ensured = ensureLeagueTiers(league).league;

  assert.equal(LOWER_TIER_SQUAD_SIZE, 26);
  const allLower = getAllLowerTierPlayers(ensured);
  assert.equal(allLower.length, 40 * 26, 'Expected 40 lower-tier clubs x 26 players = 1040 players');

  for (const tierId of ['tier-2', 'tier-3']) {
    const tier = ensured.lowerTiers.tiers[tierId];
    for (const club of tier.teams) {
      const roster = tier.rosters[club.id];
      assert.equal(roster.length, 26);
      const gkCount = roster.filter((p) => p.position === 'GK').length;
      const defCount = roster.filter((p) => ['LB', 'CB', 'RB'].includes(p.position)).length;
      const midCount = roster.filter((p) => ['DM', 'CM', 'CAM'].includes(p.position)).length;
      const fwdCount = roster.filter((p) => ['LW', 'RW', 'ST'].includes(p.position)).length;
      assert.ok(gkCount >= 2 && gkCount <= 3, `Expected 2-3 GKs, got ${gkCount}`);
      assert.equal(defCount, 9);
      assert.equal(midCount, 8);
      assert.equal(fwdCount, 6);

      const u21Prospects = roster.filter((p) => p.age <= 21 && p.potential >= p.rating + 6);
      assert.ok(u21Prospects.length >= 4, `Expected >= 4 high-potential U21 prospects at ${club.name}, got ${u21Prospects.length}`);
    }
  }
});

test('Lower-tier pricing is cheaper than Tier 1 for older/average players while U22 young talents retain strong value', () => {
  const t1Vet = calculatePlayerMarketValue({ rating: 75, position: 'CM', age: 28, potential: 75, tier: 1 });
  const t2Vet = calculatePlayerMarketValue({ rating: 75, position: 'CM', age: 28, potential: 75, tier: 2 });
  const t3Vet = calculatePlayerMarketValue({ rating: 75, position: 'CM', age: 28, potential: 75, tier: 3 });

  assert.ok(t2Vet < t1Vet, `Tier 2 veteran (${t2Vet}M) must be cheaper than Tier 1 (${t1Vet}M)`);
  assert.ok(t3Vet < t2Vet, `Tier 3 veteran (${t3Vet}M) must be cheaper than Tier 2 (${t2Vet}M)`);
  assert.ok(t2Vet / t1Vet >= 0.50 && t2Vet / t1Vet <= 0.70, `Expected Tier 2 ~0.60x, got ${(t2Vet / t1Vet).toFixed(2)}`);
  assert.ok(t3Vet / t1Vet >= 0.32 && t3Vet / t1Vet <= 0.52, `Expected Tier 3 ~0.42x, got ${(t3Vet / t1Vet).toFixed(2)}`);

  const t2YoungGem = calculatePlayerMarketValue({ rating: 75, position: 'ST', age: 19, potential: 88, tier: 2 });
  const t3YoungGem = calculatePlayerMarketValue({ rating: 71, position: 'LW', age: 18, potential: 85, tier: 3 });
  const t3OlderSameOvr = calculatePlayerMarketValue({ rating: 71, position: 'LW', age: 29, potential: 71, tier: 3 });

  assert.ok(t2YoungGem > t2Vet * 1.5, `Tier 2 U22 wonderkid (${t2YoungGem}M) must preserve strong value vs veteran (${t2Vet}M)`);
  assert.ok(t3YoungGem > t3OlderSameOvr * 2.0, `Tier 3 U22 wonderkid (${t3YoungGem}M) must preserve strong value vs veteran (${t3OlderSameOvr}M)`);
});

test('Simultaneous Tier 2 & Tier 3 simulation populates player goals, assists, clean sheets, ratings, and clickable club detail view', () => {
  const { league } = createTestLeague();
  const sim = simulateLowerTiersThroughDate(league, '2026-11-20');
  assert.ok(sim.simulatedCount > 100);

  const clubId = sim.league.lowerTiers.tiers['tier-2'].teams[0].id;
  const detail = getLowerTierClubDetail(sim.league, clubId);
  assert.ok(detail);
  assert.equal(detail.squad.length, 26);
  assert.ok(detail.recentMatches.length > 0);
  assert.ok(detail.upcomingMatches.length > 0);

  const totalApps = detail.squad.reduce((sum, p) => sum + p.stats.appearances, 0);
  const totalGoals = detail.squad.reduce((sum, p) => sum + p.stats.goals, 0);
  const totalAssists = detail.squad.reduce((sum, p) => sum + p.stats.assists, 0);
  const ratedPlayers = detail.squad.filter((p) => p.stats.avgRating > 0);

  assert.ok(totalApps > 0, 'Expected recorded player appearances');
  assert.ok(totalGoals > 0, 'Expected recorded player goals');
  assert.ok(totalAssists > 0, 'Expected recorded player assists');
  assert.ok(ratedPlayers.length >= 11, 'Expected recorded match ratings');

  // Table renders clickable open-tier-club buttons
  const tableHtml = renderTiersView(sim.league, { selectedTierId: 'tier-2', isHost: true });
  assert.match(tableHtml, /data-action="open-tier-club"/);

  // Clicking a club opens Lower-Tier Club Page with Scouten + Kaufen buttons and zero emojis
  const clubHtml = renderLowerTierClubView(sim.league, clubId, { activeManagerTeamId: sim.league.teams[0].id });
  assert.match(clubHtml, /data-testid="lower-tier-club-view"/);
  assert.match(clubHtml, /data-action="scout-tier-player"/);
  assert.match(clubHtml, /data-action="buy-tier-player"/);
  assert.match(clubHtml, /Top-Torschützen/);
  assert.match(clubHtml, /Clean Sheets/);
  assert.equal(/[\p{Extended_Pictographic}]/u.test(clubHtml), false, 'Zero emojis in lower-tier club view');
});

test('Lower-tier scouting, TransferHub Tier-Filter, and buying a player into Tier 1 (with youth replacement < 18) work end-to-end', () => {
  const { league: baseLeague, players } = createTestLeague();
  let league = ensureLeagueTiers(baseLeague).league;
  const buyerTeamId = league.teams[0].id;
  const initialBudget = league.teams[0].budget;

  const t3Club = league.lowerTiers.tiers['tier-3'].teams[0];
  const targetPlayer = getAllLowerTierPlayers(league).find((p) => p.teamId === t3Club.id && p.age <= 21);
  assert.ok(targetPlayer, 'Expected a U21 prospect in Tier 3 club');

  // Contract recognizes lower-tier club (not Free Agent)
  const contractBefore = getPlayerContract(league, targetPlayer);
  assert.equal(contractBefore.isFreeAgent, false);
  assert.equal(contractBefore.teamId, t3Club.id);
  assert.equal(contractBefore.tier, 3);

  // Scouting fog-of-war -> time-based single-player mission on lower-tier player (0% -> 50% -> 100%)
  const fogReport = getPlayerScoutingReport(league, buyerTeamId, targetPlayer);
  assert.equal(fogReport.isFullyScouted, false);
  assert.equal(fogReport.tier, 3);

  const startedScout = scoutPlayer(league, buyerTeamId, targetPlayer.id, { full: true });
  assert.equal(startedScout.error, undefined);
  assert.equal(startedScout.started, true);
  assert.equal(startedScout.report.isFullyScouted, false, 'Tier-3 scout click must NOT unlock instant 100% stats at Day 0');
  assert.equal(startedScout.report.isScoutingActive, true);
  assert.ok(startedScout.durationDays >= 7 && startedScout.durationDays <= 14);
  league = startedScout.league;

  // Lower-tier club view displays active scouting progress instead of instant unlock
  const activeClubHtml = renderLowerTierClubView(league, t3Club.id, { activeManagerTeamId: buyerTeamId });
  assert.match(activeClubHtml, /Unterwegs/);

  // Advance calendar days -> reaches 100% Vollbericht for buyerTeamId ONLY
  const completedScout = advanceScoutingAssignments(league, {
    hoursAdvanced: startedScout.durationDays * 24,
    allPlayers: players,
  });
  league = completedScout.league;
  const fullLtReport = getPlayerScoutingReport(league, buyerTeamId, targetPlayer);
  assert.equal(fullLtReport.isFullyScouted, true);
  assert.equal(fullLtReport.displayedOvr, String(targetPlayer.rating));

  // Another manager MUST NOT see buyerTeamId's Tier-3 scouting report
  const rivalTeamId = league.teams[1].id;
  const rivalLtReport = getPlayerScoutingReport(league, rivalTeamId, targetPlayer);
  assert.equal(rivalLtReport.isFullyScouted, false);
  assert.equal(rivalLtReport.level, 0);

  // TransferHub renders Tier filter & Tier 3 player cards
  const hubHtml = renderCommandTransferHubView({
    league,
    players,
    activeManagerTeamId: buyerTeamId,
    marketTab: 'market',
    tierFilter: 'tier-3',
  });
  assert.match(hubHtml, /data-testid="transfer-tier-filter"/);
  assert.match(hubHtml, /Alle Ligen/);
  assert.match(hubHtml, /Tier 2/);
  assert.match(hubHtml, /Tier 3/);
  assert.match(hubHtml, /data-action="buy-tier-player"/);

  // Buy lower-tier player into Tier 1
  const bought = transferLowerTierPlayerToTier1(league, targetPlayer.id, buyerTeamId, targetPlayer.marketValue);
  assert.equal(bought.error, undefined);
  league = bought.league;

  // Player removed from Tier 3 club and registered on Tier 1 buyer
  const sellerRosterAfter = league.lowerTiers.tiers['tier-3'].rosters[t3Club.id];
  assert.equal(sellerRosterAfter.some((p) => p.id === targetPlayer.id), false);
  assert.equal(sellerRosterAfter.length, 25);
  assert.equal(league.draft.picks.some((pk) => pk.playerId === targetPlayer.id && pk.teamId === buyerTeamId), true);
  assert.ok(league.customPlayers.some((p) => p.id === targetPlayer.id && p.teamId === buyerTeamId));
  assert.ok(league.teams[0].budget < initialBudget);

  // Verify auto youth replacement when seller squad drops below 18
  league.lowerTiers.tiers['tier-3'].rosters[t3Club.id] = sellerRosterAfter.slice(0, 18);
  const nextTarget = league.lowerTiers.tiers['tier-3'].rosters[t3Club.id][0];
  const boughtWithRepl = transferLowerTierPlayerToTier1(league, nextTarget.id, buyerTeamId, 5);
  assert.equal(boughtWithRepl.error, undefined);
  assert.ok(boughtWithRepl.replacementYouth, 'Expected automatic youth replacement when squad drops below 18');
  assert.equal(boughtWithRepl.league.lowerTiers.tiers['tier-3'].rosters[t3Club.id].length, 18);
});
