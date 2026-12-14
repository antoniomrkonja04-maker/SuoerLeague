import test from 'node:test';
import assert from 'node:assert/strict';

import { seedTeams } from '../src/teams.mjs';
import { getClubTrophyPrestigeBonus } from '../src/trophy-hall-core.mjs';
import {
  BIDDING_DAY_DURATION_MS,
  evaluateContractDemand,
  evaluatePreseasonBiddingDay,
  finishPreseasonBiddingToSeason,
  getBiddingAvailableBudget,
  initPreseasonBidding,
  submitPreseasonBid,
  togglePreseasonReady,
  withdrawPreseasonBid,
} from '../src/bidding-core.mjs';
import {
  ensureGameSession,
  processNextDaySync,
  queuePendingAction,
} from '../src/multiplayer-sync-core.mjs';
import {
  createAgentNegotiationSession,
  submitAgentContractOffer,
} from '../src/mail-finance-agent.mjs';

function buildBiddingPool() {
  return [
    { id: 'fa-star-1', name: 'Florian Wirtz', position: 'CM', rating: 90, age: 23, potential: 94 },
    { id: 'fa-star-2', name: 'Nico Williams', position: 'LW', rating: 86, age: 24, potential: 90 },
    { id: 'fa-gk-1', name: 'Gregor Kobel', position: 'GK', rating: 87, age: 28, potential: 88 },
    { id: 'fa-cb-1', name: 'Marc Guehi', position: 'CB', rating: 83, age: 26, potential: 86 },
    { id: 'fa-st-1', name: 'Benjamin Sesko', position: 'ST', rating: 82, age: 23, potential: 89 },
    { id: 'fa-cm-2', name: 'Kobbie Mainoo', position: 'CM', rating: 79, age: 21, potential: 88 },
    { id: 'fa-rb-1', name: 'Malo Gusto', position: 'RB', rating: 80, age: 23, potential: 86 },
    { id: 'fa-lb-1', name: 'Alejandro Balde', position: 'LB', rating: 82, age: 22, potential: 88 },
    { id: 'fa-dm-1', name: 'Joao Neves', position: 'DM', rating: 83, age: 21, potential: 90 },
    { id: 'fa-rw-1', name: 'Takefusa Kubo', position: 'RW', rating: 81, age: 25, potential: 85 },
    { id: 'fa-low-1', name: 'Jonas Young', position: 'CB', rating: 71, age: 19, potential: 81 },
    { id: 'fa-low-2', name: 'Timo Reserve', position: 'CM', rating: 70, age: 20, potential: 79 },
    { id: 'fa-low-3', name: 'Lukas Keeper', position: 'GK', rating: 69, age: 19, potential: 78 },
  ];
}

function buildPreseasonLeague({ humanCount = 2 } = {}) {
  const teams = seedTeams.map((t, idx) => ({
    ...t,
    managerType: idx < humanCount ? 'human' : 'cpu',
    managerName: idx < humanCount ? (idx === 0 ? 'HostAdmin' : `Manager ${idx + 1}`) : `CPU ${idx + 1}`,
    budget: 300,
    baseStrength: 80,
  }));
  return {
    name: 'Bidding Super League',
    season: '2026/27',
    adminName: 'HostAdmin',
    currentDate: '2026-07-10',
    config: {
      teamCount: 30,
      tierCount: 3,
      startingBudget: 300,
      acquisitionMode: 'bidding',
    },
    teams,
    draft: { order: teams.map((t) => t.id), picks: [] },
    contracts: {},
    playerDynamics: {},
    trophyHall: {},
    inboxMessages: [],
  };
}

test('getClubTrophyPrestigeBonus calculates capped bonus from league.trophyHall[teamId]', () => {
  const league = {
    trophyHall: {
      'club-rich': [
        { trophyId: 'league_cup', season: '2026/27' },
        { trophyId: 'ko_trophy', season: '2026/27' },
        { trophyId: 'double_crown', season: '2026/27' },
        { trophyId: 'ballon_dor', season: '2026/27' },
        { trophyId: 'golden_boot', season: '2026/27' },
        { trophyId: 'golden_glove', season: '2026/27' },
        { trophyId: 'playmaker_star', season: '2026/27' },
      ],
      'club-one': [
        { trophyId: 'league_cup', season: '2026/27' },
      ],
    },
  };

  assert.equal(getClubTrophyPrestigeBonus(league, 'club-none'), 0);
  assert.equal(getClubTrophyPrestigeBonus(league, 'club-one'), 2); // 500 / 250 = 2
  assert.equal(getClubTrophyPrestigeBonus(league, 'club-rich'), 12); // capped at 12
});

test('initPreseasonBidding, submitPreseasonBid, and withdrawPreseasonBid enforce atomic budget reservations', () => {
  const pool = buildBiddingPool();
  const t0 = 1_760_000_000_000;
  let league = initPreseasonBidding(buildPreseasonLeague(), { now: t0 });

  assert.equal(BIDDING_DAY_DURATION_MS, 3600_000);
  assert.equal(league.careerPhase, 'PRESEASON_BIDDING');
  assert.equal(league.preseasonBidding.day, 1);
  assert.equal(league.preseasonBidding.phaseEndTime, t0 + 3600_000);
  assert.deepEqual(league.preseasonBidding.readyTeamIds, []);
  assert.deepEqual(league.preseasonBidding.offers, []);

  const team1 = league.teams[0].id;
  assert.equal(league.teams[0].budget, 300);
  assert.equal(getBiddingAvailableBudget(league, team1), 300);

  // Submit first bid: 20 signingBonus + 10 salary = 30 reserved
  const bid1 = submitPreseasonBid(league, team1, 'fa-star-1', {
    salary: 10,
    signingBonus: 20,
    years: 4,
    promisedRole: 'Schlüsselspieler',
  }, { playerPool: pool, now: t0 + 1000 });
  assert.equal(bid1.ok, true);
  league = bid1.league;
  assert.equal(getBiddingAvailableBudget(league, team1), 270);

  // Update same player's bid to 15 signingBonus + 10 salary = 25 reserved -> replaces prior 30 cleanly!
  const bid1Update = submitPreseasonBid(league, team1, 'fa-star-1', {
    salary: 10,
    signingBonus: 15,
    years: 4,
    promisedRole: 'Schlüsselspieler',
  }, { playerPool: pool, now: t0 + 2000 });
  assert.equal(bid1Update.ok, true);
  league = bid1Update.league;
  assert.equal(league.preseasonBidding.offers.length, 1);
  assert.equal(getBiddingAvailableBudget(league, team1), 275);

  // Exceeding remaining 275M fails atomically without mutating league
  const overBid = submitPreseasonBid(league, team1, 'fa-star-2', {
    salary: 20,
    signingBonus: 260,
    years: 3,
    promisedRole: 'Schlüsselspieler',
  }, { playerPool: pool, now: t0 + 3000 });
  assert.equal(overBid.ok, false);
  assert.ok(overBid.error);
  assert.equal(getBiddingAvailableBudget(overBid.league, team1), 275);

  // Withdraw frees reserved 25M back to 300M
  const withdrawn = withdrawPreseasonBid(league, team1, 'fa-star-1');
  assert.equal(withdrawn.ok, true);
  assert.equal(getBiddingAvailableBudget(withdrawn.league, team1), 300);
  assert.equal(withdrawn.league.preseasonBidding.offers.length, 0);
});

test('evaluateContractDemand reflects moods, bidderCount, and Trophy Hall prestige bonus', () => {
  const pool = buildBiddingPool();
  const star = pool[0]; // Wirtz OVR 90
  let league = initPreseasonBidding(buildPreseasonLeague(), { now: 1_760_000_000_000 });
  const teamA = league.teams[0].id;
  const teamB = league.teams[1].id;

  // Give teamA 3 major trophies -> prestige bonus
  league.trophyHall[teamA] = [
    { trophyId: 'league_cup', season: '2025/26' },
    { trophyId: 'ko_trophy', season: '2025/26' },
    { trophyId: 'double_crown', season: '2025/26' },
  ];

  const lowOffer = evaluateContractDemand(league, star, {
    salary: 1.5,
    signingBonus: 0,
    years: 2,
    promisedRole: 'Rotation',
  }, teamB);
  assert.equal(lowOffer.mood, 'BELOW_FLOOR');
  assert.equal(lowOffer.meetsMinimum, false);

  const fairOffer = evaluateContractDemand(league, star, {
    salary: 6.2,
    signingBonus: 2.0,
    years: 4,
    promisedRole: 'Schlüsselspieler',
  }, teamB);
  assert.ok(['NEGOTIABLE', 'ATTRACTION'].includes(fairOffer.mood));
  assert.equal(fairOffer.meetsMinimum, true);

  const strongOfferNoTrophies = evaluateContractDemand(league, star, {
    salary: 11.0,
    signingBonus: 8.0,
    years: 4,
    promisedRole: 'Schlüsselspieler',
  }, teamB);
  const strongOfferWithTrophies = evaluateContractDemand(league, star, {
    salary: 11.0,
    signingBonus: 8.0,
    years: 4,
    promisedRole: 'Schlüsselspieler',
  }, teamA);

  assert.equal(strongOfferWithTrophies.mood, 'ATTRACTION');
  assert.ok(strongOfferWithTrophies.trophyPrestigeBonus > 0);
  assert.ok(strongOfferWithTrophies.score > strongOfferNoTrophies.score);

  // Bidder count increases when teams submit offers
  league = submitPreseasonBid(league, teamA, star.id, {
    salary: 11.0,
    signingBonus: 8.0,
    years: 4,
    promisedRole: 'Schlüsselspieler',
  }, { playerPool: pool }).league;
  league = submitPreseasonBid(league, teamB, star.id, {
    salary: 10.5,
    signingBonus: 7.0,
    years: 4,
    promisedRole: 'Schlüsselspieler',
  }, { playerPool: pool }).league;

  const afterBids = evaluateContractDemand(league, star, {
    salary: 11.0,
    signingBonus: 8.0,
    years: 4,
    promisedRole: 'Schlüsselspieler',
  }, teamA);
  assert.equal(afterBids.bidderCount, 2);
});

test('togglePreseasonReady & evaluatePreseasonBiddingDay resolve contested bids, trophy bonus tie-breakers, OUTBID, and rejections', () => {
  const pool = buildBiddingPool();
  const t0 = 1_760_000_000_000;
  let league = initPreseasonBidding(buildPreseasonLeague({ humanCount: 2 }), { now: t0 });
  const teamA = league.teams[0].id;
  const teamB = league.teams[1].id;

  // Give teamA trophy prestige so identical package beats teamB cleanly
  league.trophyHall[teamA] = [
    { trophyId: 'league_cup', season: '2025/26' },
    { trophyId: 'ko_trophy', season: '2025/26' },
  ];

  // Both bid identically on Wirtz (fa-star-1) -> teamA must win due to Trophy Hall prestige!
  league = submitPreseasonBid(league, teamA, 'fa-star-1', {
    salary: 12,
    signingBonus: 10,
    years: 4,
    promisedRole: 'Schlüsselspieler',
  }, { playerPool: pool, now: t0 + 100 }).league;
  league = submitPreseasonBid(league, teamB, 'fa-star-1', {
    salary: 12,
    signingBonus: 10,
    years: 4,
    promisedRole: 'Schlüsselspieler',
  }, { playerPool: pool, now: t0 + 200 }).league;

  // teamB also submits an insultingly low bid on Kobel (fa-gk-1) -> must be rejected below threshold
  league = submitPreseasonBid(league, teamB, 'fa-gk-1', {
    salary: 0.8,
    signingBonus: 0,
    years: 1,
    promisedRole: 'Perspektivspieler',
  }, { playerPool: pool, now: t0 + 300 }).league;

  // Ready check
  const r1 = togglePreseasonReady(league, teamA, true);
  assert.equal(r1.ok, true);
  assert.equal(r1.allHumanReady, false);
  const r2 = togglePreseasonReady(r1.league, teamB, true);
  assert.equal(r2.ok, true);
  assert.equal(r2.allHumanReady, true);

  const t1 = t0 + 50_000;
  const evalRes = evaluatePreseasonBiddingDay(r2.league, {
    playerPool: pool,
    now: t1,
    triggeredBy: 'ALL_READY',
  });
  assert.equal(evalRes.ok, true);
  league = evalRes.league;

  // Wirtz signed to teamA with acquiredVia: 'bidding' and 22M deducted (10 bonus + 12 salary)
  const wirtzPick = league.draft.picks.find((p) => p.playerId === 'fa-star-1');
  assert.ok(wirtzPick);
  assert.equal(wirtzPick.teamId, teamA);
  assert.equal(wirtzPick.acquiredVia, 'bidding');
  assert.equal(league.teams.find((t) => t.id === teamA).budget, 278);
  assert.equal(league.contracts['fa-star-1'].salary, 12);
  assert.equal(league.playerDynamics['fa-star-1'].promisedRole, 'Schlüsselspieler');

  // teamB lost Wirtz (OUTBID) and Kobel was rejected -> teamB's 300M budget is fully released!
  assert.equal(league.teams.find((t) => t.id === teamB).budget, 300);
  assert.equal(getBiddingAvailableBudget(league, teamB), 300);
  assert.ok(evalRes.recap.outbid.some((o) => o.teamId === teamB && o.playerId === 'fa-star-1' && o.reason === 'OUTBID'));
  assert.ok(evalRes.recap.rejected.some((r) => r.teamId === teamB && r.playerId === 'fa-gk-1' && r.reason === 'BELOW_THRESHOLD'));

  // Day advanced & timer/ready reset
  assert.equal(league.preseasonBidding.day, 2);
  assert.deepEqual(league.preseasonBidding.readyTeamIds, []);
  assert.deepEqual(league.preseasonBidding.offers, []);
  assert.equal(league.preseasonBidding.phaseEndTime, t1 + BIDDING_DAY_DURATION_MS);
});

test('finishPreseasonBiddingToSeason fills < 14 squads even at 0 budget, initializes freeWageBudget & calendar/tiers', () => {
  const pool = buildBiddingPool();
  const t0 = 1_760_000_000_000;
  let league = initPreseasonBidding(buildPreseasonLeague({ humanCount: 1 }), { now: t0 });
  // Set team[0] to 0 budget and team[1] to 200 budget with 0 players
  league.teams[0].budget = 0;
  league.teams[1].budget = 200;

  const finished = finishPreseasonBiddingToSeason(league, { playerPool: pool, now: t0 + 10_000 });
  assert.equal(finished.ok, true);
  league = finished.league;

  assert.equal(league.careerPhase, 'SEASON');
  assert.ok(finished.autoFilledCount >= 30 * 14);
  assert.ok(Array.isArray(league.schedule) && league.schedule.length > 0);
  assert.ok(league.lowerTiers?.tiers?.['tier-2']);

  const team0Picks = league.draft.picks.filter((p) => p.teamId === league.teams[0].id);
  assert.equal(team0Picks.length, 14);
  assert.equal(league.teams[0].budget, 0);
  assert.equal(league.teams[0].freeWageBudget, 15); // Math.max(15, 0)
  assert.equal(league.teams[1].budget, 200);
  assert.equal(league.teams[1].freeWageBudget, 40); // Math.round(200 * 0.20)

  // Also verify finishPreseasonBiddingToSeason with scaled 12-team / 1-tier config
  const teams12 = seedTeams.slice(0, 12).map((t, idx) => ({
    ...t,
    managerType: idx === 0 ? 'human' : 'cpu',
    managerName: idx === 0 ? 'HostAdmin' : `CPU ${idx}`,
    budget: 120,
  }));
  const scaledInit = initPreseasonBidding({
    name: 'Scaled 12 Bidding',
    season: '2026/27',
    config: { teamCount: 12, tierCount: 1, startingBudget: 120, acquisitionMode: 'bidding' },
    teams: teams12,
    draft: { order: teams12.map((t) => t.id), picks: [] },
  }, { now: t0 });
  const scaledDone = finishPreseasonBiddingToSeason(scaledInit, { playerPool: pool, now: t0 + 10_000 });
  assert.equal(scaledDone.ok, true);
  assert.equal(scaledDone.league.careerPhase, 'SEASON');
  assert.equal(scaledDone.league.schedule.length, 12 * 11);
  assert.equal(scaledDone.league.lowerTiers ?? null, null);
  assert.equal(scaledDone.league.teams[0].freeWageBudget, 24);
});

test('Season FREE_AGENT_BID works year-round, reserves funds atomically, includes trophy prestige, and resolves CPU competition in processNextDaySync', () => {
  const pool = buildBiddingPool();
  const t0 = 1_760_500_000_000;
  let league = initPreseasonBidding(buildPreseasonLeague({ humanCount: 1 }), { now: t0 });
  const finished = finishPreseasonBiddingToSeason(league, { playerPool: pool, now: t0 });
  assert.equal(finished.ok, true);
  league = finished.league;

  // Force closed transfer window date (October 15) — Free Agency MUST still work year-round!
  league.currentDate = '2026-10-15';
  league = ensureGameSession(league, { now: t0 }).league;
  const humanId = league.teams[0].id;
  league.teams[0].budget = 50;
  league.teams[0].freeWageBudget = 16;

  // Give human club Trophy Hall prestige to help win contested star
  league.trophyHall[humanId] = [
    { trophyId: 'league_cup', season: '2025/26' },
    { trophyId: 'ko_trophy', season: '2025/26' },
    { trophyId: 'double_crown', season: '2025/26' },
  ];

  // Queue first Free Agent bid: 10M signingBonus, 10M salary
  const q1 = queuePendingAction(league, {
    type: 'FREE_AGENT_BID',
    buyerTeamId: humanId,
    playerId: 'fa-star-1',
    salary: 10,
    signingBonus: 10,
    years: 4,
    promisedRole: 'Schlüsselspieler',
    playerPool: pool,
  }, { now: t0 + 100 });
  assert.equal(q1.error, undefined);
  league = q1.league;

  // Second queued bid exceeding remaining freeWageBudget (16 - 10 = 6) must fail atomically!
  const qOverWage = queuePendingAction(league, {
    type: 'FREE_AGENT_BID',
    buyerTeamId: humanId,
    playerId: 'fa-star-2',
    salary: 8,
    signingBonus: 5,
    years: 3,
    promisedRole: 'Schlüsselspieler',
    playerPool: pool,
  }, { now: t0 + 200 });
  assert.ok(qOverWage.error);

  // Second queued bid exceeding remaining transferBudget (50 - 10 = 40) must fail atomically!
  const qOverBonus = queuePendingAction(league, {
    type: 'FREE_AGENT_BID',
    buyerTeamId: humanId,
    playerId: 'fa-star-2',
    salary: 4,
    signingBonus: 45,
    years: 3,
    promisedRole: 'Wichtig',
    playerPool: pool,
  }, { now: t0 + 300 });
  assert.ok(qOverBonus.error);

  // Valid second bid within remaining budgets (4M salary <= 6, 5M bonus <= 40) succeeds
  const q2 = queuePendingAction(league, {
    type: 'FREE_AGENT_BID',
    buyerTeamId: humanId,
    playerId: 'fa-star-2',
    salary: 4,
    signingBonus: 5,
    years: 3,
    promisedRole: 'Schlüsselspieler',
    playerPool: pool,
  }, { now: t0 + 400 });
  assert.equal(q2.error, undefined);
  league = q2.league;

  // Process daily sync -> human + CPU Free Agent offers resolve!
  const syncRes = processNextDaySync(league, {
    triggeredBy: 'ADMIN_FORCE',
    actorTeamId: humanId,
    playerPool: pool,
    now: t0 + 1000,
  });
  assert.equal(syncRes.error, undefined);
  league = syncRes.league;

  const wirtzPick = league.draft.picks.find((p) => p.playerId === 'fa-star-1');
  assert.ok(wirtzPick, 'Contested free agent Wirtz should be signed during closed transfer window');
  assert.equal(wirtzPick.teamId, humanId);
  assert.equal(league.contracts['fa-star-1'].acquiredVia, 'free-agency');

  // At least one CPU club should also have signed a free agent on the same day
  const cpuFaSignings = (league.transfers ?? []).filter(
    (tr) => tr.source === 'free-agency-sync' && tr.buyerTeamId !== humanId,
  );
  assert.ok(cpuFaSignings.length >= 1, 'Expected daily CPU Free Agent activity in processNextDaySync');

  // Verify human budget & freeWageBudget deducted properly
  const humanTeamAfter = league.teams.find((t) => t.id === humanId);
  assert.ok(humanTeamAfter.budget <= 40);
  assert.ok(humanTeamAfter.freeWageBudget <= 6);
});

test('submitAgentContractOffer exposes aligned evaluateContractDemand mood and trophy prestige cues', () => {
  const pool = buildBiddingPool();
  const league = buildPreseasonLeague({ humanCount: 1 });
  league.careerPhase = 'SEASON';
  const buyerId = league.teams[0].id;
  const sellerId = league.teams[1].id;
  league.teams[0].freeWageBudget = 50;
  league.trophyHall[buyerId] = [{ trophyId: 'league_cup', season: '2025/26' }];
  league.draft.picks.push({
    playerId: 'fa-star-2',
    playerName: 'Nico Williams',
    position: 'LW',
    rating: 86,
    teamId: sellerId,
    teamName: league.teams[1].name,
  });

  const created = createAgentNegotiationSession(league, {
    buyerTeamId: buyerId,
    sellerTeamId: sellerId,
    playerId: 'fa-star-2',
    agreedFee: 45,
    players: pool,
  });

  const offerRes = submitAgentContractOffer(created.league, created.session.id, {
    salary: created.session.demandedSalary + 2,
    signingBonus: created.session.demandedBonus + 2,
    years: 4,
    role: 'Schluesselspieler',
    players: pool,
  });

  assert.equal(offerRes.accepted, true);
  assert.ok(['ATTRACTION', 'NEGOTIABLE'].includes(offerRes.mood));
  assert.equal(offerRes.session.demandMood, offerRes.mood);
  assert.ok(offerRes.session.trophyPrestigeBonus > 0);
});
