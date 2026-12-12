import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { seedTeams } from '../src/teams.mjs';
import {
  approveHumanFixture,
  buildSchedule,
  simulateConsentedHumanFixture,
  simulateEntireSeason,
  simulateThroughDate,
} from '../src/calendar-core.mjs';
import { renderCalendarView } from '../src/calendar-view.mjs';
import {
  SIM_CONSENT_TIMEOUT_MS,
  canAdminSimulate,
  createSimConsentRequest,
  expireStaleSimConsent,
  getActiveSimConsentForManager,
  isSimConsentApproved,
  renderSimConsentCallIsland,
  respondToSimConsent,
} from '../src/sim-consent-core.mjs';
import {
  buildLiveMatchLeagueContextForTier,
  ensureLeagueTiers,
  ensurePromotionPlayoffs,
  getPromotionPlayoffMatch,
  getTierStandings,
  recordPromotionPlayoffMatch,
  resolveSeasonPromotionRelegation,
  simulateAllLowerTiersSeason,
  simulateLowerTiersThroughDate,
  simulatePromotionPlayoffs,
} from '../src/tiers-core.mjs';
import { renderTiersView } from '../src/tiers-view.mjs';
import { advanceToNextSeason } from '../src/season-progression-core.mjs';
import {
  SHOWREEL_DURATION,
  buildShowreelFrameSvg,
  getDealDoneAct,
  renderDealDoneStage,
} from '../src/deal-done-showreel.mjs';
import {
  canHijackDeal,
  diffCalendarDays,
  evaluateTransferMarketPrice,
  getTransferMarketPhase,
  hijackTransferDeal,
  processPendingTransferResponses,
  rushTransferNegotiation,
} from '../src/transfer-core.mjs';
import {
  renderMailInboxView,
  sendMailTransferOffer,
} from '../src/mail-finance-agent.mjs';
import {
  renderCommandTransferHubView,
  renderTransferMarketPhaseBanner,
} from '../src/transfer-hub-view.mjs';
import {
  createKnockoutBracket,
  ensureKnockoutBracket,
  findKnockoutMatch,
  simulateEntireKnockout,
} from '../src/knockout-core.mjs';
import { renderKnockoutView } from '../src/knockout-view.mjs';
import {
  applyLiveMatchToKnockout,
  createLiveMatchSession,
  finishLiveMatchInstantly,
  setLiveMatchViewMode,
  stepLiveMatchMinute,
  stepPenaltyKick,
} from '../src/live-match-engine.mjs';
import { renderLiveMatchOverlay } from '../src/live-match-view.mjs';

function buildWave3League({ humanIndices = [0, 1], currentDate = '2026-08-05' } = {}) {
  const humanSet = new Set(humanIndices);
  const teams = seedTeams.map((t, idx) => ({
    ...t,
    managerType: humanSet.has(idx) ? 'human' : 'cpu',
    managerName: humanSet.has(idx)
      ? (idx === humanIndices[0] ? 'Admin' : `Manager ${idx + 1}`)
      : `CPU ${idx + 1}`,
    isLeagueHost: idx === humanIndices[0],
    budget: 260,
  }));

  const positions = ['GK', 'LB', 'CB', 'CB', 'RB', 'DM', 'CM', 'CM', 'LW', 'RW', 'ST', 'ST', 'CM', 'CB', 'GK', 'LW', 'RB', 'ST'];
  const players = [];
  const picks = [];
  const contracts = {};

  for (let t = 0; t < teams.length; t += 1) {
    const team = teams[t];
    const clubTierBoost = Math.max(0, 9 - Math.floor(t / 4));
    for (let i = 0; i < positions.length; i += 1) {
      const pid = `${team.id}-p${i + 1}`;
      const pos = positions[i];
      const rating = Math.min(93, (i < 11 ? 78 : 73) + clubTierBoost);
      const age = 20 + (i % 9);
      const playerName = `${team.name.split(' ')[0]} Star ${i + 1}`;
      players.push({
        id: pid,
        name: playerName,
        club: team.name,
        position: pos,
        age,
        baseAge: age,
        rating,
        baseRating: rating,
        potential: Math.min(95, rating + 3),
        shirtNumber: i + 1,
      });
      picks.push({
        playerId: pid,
        id: pid,
        playerName,
        name: playerName,
        position: pos,
        rating,
        age,
        shirtNumber: i + 1,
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
        contractUntil: 2029,
        yearsRemaining: i === 15 ? 1 : 3,
        releaseClause: 65,
      };
    }
  }

  return {
    league: {
      name: 'Super League',
      season: '2026/27',
      currentDate,
      adminName: 'Admin',
      teams,
      draft: { order: teams.map((t) => t.id), picks, completed: true },
      contracts,
      squads: {},
      schedule: buildSchedule(teams, '2026-08-01', '2026/27'),
      matchHistory: [],
      playerStats: {},
      mailItems: [],
      calls: [],
      pendingDeals: [],
      agentNegotiations: [],
      transfers: [],
      news: [],
      seasonHistory: [],
    },
    players,
  };
}

test('Wave 3 E2E 1: Strict Admin-Only lock + 60s Call-Style Consent expiry, unanimous approval, and 1v1 fixture simulation', () => {
  const { league, players } = buildWave3League({ humanIndices: [0, 1], currentDate: '2026-07-31' });
  const adminTeam = league.teams[0];
  const peerTeam = league.teams[1];
  const t0 = 1_750_000_000_000;

  // Strict Admin-only permissions
  assert.equal(canAdminSimulate(league, adminTeam.id), true);
  assert.equal(canAdminSimulate(league, peerTeam.id), false);

  const nonAdminStep = simulateThroughDate(league, '2026-08-05', { actorTeamId: peerTeam.id, isHost: true });
  assert.equal(nonAdminStep.unauthorized, true);
  assert.ok(nonAdminStep.error);

  const nonAdminFullSeason = simulateEntireSeason(league, { actorTeamId: peerTeam.id, isHost: true });
  assert.equal(nonAdminFullSeason.unauthorized, true);

  // Calendar view gates sim controls strictly for non-admin
  const peerCalendarHtml = renderCalendarView({
    league,
    selectedDate: '2026-08-05',
    canAdvance: true,
    activeManagerTeamId: peerTeam.id,
  });
  assert.match(peerCalendarHtml, /disabled/);
  const adminCalendarHtml = renderCalendarView({
    league,
    selectedDate: '2026-08-05',
    canAdvance: true,
    activeManagerTeamId: adminTeam.id,
  });
  assert.match(adminCalendarHtml, /data-action="simulate-entire-season"/);
  assert.match(adminCalendarHtml, /60s/);

  // Admin cannot unilaterally simulate entire season in a 2-human league
  const blockedFull = simulateEntireSeason(league, { actorTeamId: adminTeam.id, now: t0 });
  assert.equal(blockedFull.requiresSimConsent, true);

  // 1) Test 60s Consent Expiry on human-vs-human fixture
  const hvhFixture = league.schedule.find(
    (f) => (f.homeId === adminTeam.id && f.awayId === peerTeam.id)
      || (f.homeId === peerTeam.id && f.awayId === adminTeam.id),
  );
  assert.ok(hvhFixture, 'Expected at least one human-vs-human fixture');

  // Unilateral approveBoth without approved consent must fail
  const blockedUnilateral = approveHumanFixture(league, hvhFixture.id, adminTeam.id, { approveBoth: true, now: t0 });
  assert.equal(blockedUnilateral.requiresSimConsent, true);

  const hvhReq = createSimConsentRequest(league, {
    type: 'human-match',
    actorTeamId: adminTeam.id,
    fixtureId: hvhFixture.id,
    now: t0,
  });
  assert.equal(hvhReq.allAccepted, false);
  assert.equal(hvhReq.request.expiresAt, t0 + SIM_CONSENT_TIMEOUT_MS);

  // Render Call-Style Consent Island for peer manager at t0 + 15s (45s remaining)
  const islandHtml = renderSimConsentCallIsland(hvhReq.league, peerTeam.id, { now: t0 + 15_000 });
  assert.match(islandHtml, /data-testid="sim-consent-call-island"/);
  assert.match(islandHtml, /data-action="respond-sim-consent"/);
  assert.match(islandHtml, /45s/);

  // Expire after 60s -> peer response must fail with expired
  const expiredState = expireStaleSimConsent(hvhReq.league, { now: t0 + SIM_CONSENT_TIMEOUT_MS + 100 });
  assert.equal(expiredState.expired, true);
  assert.equal(isSimConsentApproved(expiredState.league, { type: 'human-match', fixtureId: hvhFixture.id, now: t0 + 61_000 }), false);

  // 2) Re-request 1v1 consent and accept within 60s -> unlocks simulateConsentedHumanFixture
  const hvhReq2 = createSimConsentRequest(expiredState.league, {
    type: 'human-match',
    actorTeamId: adminTeam.id,
    fixtureId: hvhFixture.id,
    now: t0 + 70_000,
  });
  const acceptedHvh = respondToSimConsent(hvhReq2.league, hvhReq2.request.id, peerTeam.id, 'accept', { now: t0 + 80_000 });
  assert.equal(acceptedHvh.allAccepted, true);

  const simHvh = simulateConsentedHumanFixture(acceptedHvh.league, hvhFixture.id, {
    actorTeamId: adminTeam.id,
    consentRequestId: hvhReq2.request.id,
    now: t0 + 82_000,
    playerPool: players,
  });
  assert.equal(simHvh.error, undefined);
  assert.equal(simHvh.fixture.status, 'completed');

  // 3) Full-season 60s consent -> peer accepts -> simulateEntireSeason succeeds across all 870 games
  const fullReq = createSimConsentRequest(simHvh.league, {
    type: 'full-season',
    actorTeamId: adminTeam.id,
    now: t0 + 100_000,
  });
  const activePeer = getActiveSimConsentForManager(fullReq.league, peerTeam.id, { now: t0 + 110_000 });
  assert.equal(activePeer.remainingSeconds, 50);
  assert.equal(activePeer.needsMyResponse, true);

  const fullAccepted = respondToSimConsent(fullReq.league, fullReq.request.id, peerTeam.id, 'accept', { now: t0 + 112_000 });
  assert.equal(fullAccepted.allAccepted, true);
  assert.equal(isSimConsentApproved(fullAccepted.league, { type: 'full-season', requestId: fullReq.request.id, now: t0 + 113_000 }), true);

  const seasonRes = simulateEntireSeason(fullAccepted.league, {
    actorTeamId: adminTeam.id,
    consentRequestId: fullReq.request.id,
    now: t0 + 115_000,
    playerPool: players,
  });
  assert.equal(seasonRes.error, undefined);
  assert.equal(seasonRes.league.matchHistory.length, 870);
});

test('Wave 3 E2E 2: Multi-Tier Pyramid (Tier 1/2/3), Aufstiegsspiele Live-Ticker, and Multi-Season Promotion/Relegation Rollover', () => {
  const { league: baseLeague, players } = buildWave3League({ humanIndices: [0, 1], currentDate: '2026-07-31' });
  const adminTeam = baseLeague.teams[0];
  const peerTeam = baseLeague.teams[1];

  // Initialize Tier 2 & Tier 3
  const tiered = ensureLeagueTiers(baseLeague);
  assert.equal(tiered.initialized, true);
  assert.equal(tiered.league.lowerTiers.tiers['tier-2'].teams.length, 20);
  assert.equal(tiered.league.lowerTiers.tiers['tier-3'].teams.length, 20);
  assert.equal(tiered.league.lowerTiers.tiers['tier-2'].hasKnockoutPhase, false);
  assert.equal(tiered.league.lowerTiers.tiers['tier-3'].hasKnockoutPhase, false);

  // Mid-season lower tier sync with calendar date
  const midSim = simulateLowerTiersThroughDate(tiered.league, '2026-11-15');
  assert.ok(midSim.simulatedCount > 0);

  // Complete Tier 1 (via approved consent) + Tier 2 & Tier 3 full seasons
  const t0 = 1_760_000_000_000;
  const req = createSimConsentRequest(midSim.league, { type: 'full-season', actorTeamId: adminTeam.id, now: t0 });
  const acc = respondToSimConsent(req.league, req.request.id, peerTeam.id, 'accept', { now: t0 + 5_000 });
  const t1Done = simulateEntireSeason(acc.league, {
    actorTeamId: adminTeam.id,
    consentRequestId: req.request.id,
    now: t0 + 6_000,
    playerPool: players,
  });
  assert.equal(t1Done.error, undefined);

  const lowerDone = simulateAllLowerTiersSeason(t1Done.league);
  let league = lowerDone.league;

  // Prepare Aufstiegsspiele for Tier 2 and play Semifinal 1 via Open-Football Live-Ticker
  const ensuredPo2 = ensurePromotionPlayoffs(league, 'tier-2');
  assert.equal(ensuredPo2.error, undefined);
  league = ensuredPo2.league;
  const sf1Id = ensuredPo2.promotionPlayoffs.semifinals[0].id;
  const sf1 = getPromotionPlayoffMatch(league, 'tier-2', sf1Id);
  assert.ok(sf1);

  const tier2Context = buildLiveMatchLeagueContextForTier(league, 'tier-2');
  assert.equal(tier2Context.league.teams.length, 20);
  assert.equal(tier2Context.players.length, 520);

  const promoSession = createLiveMatchSession(tier2Context.league, null, {
    mode: 'promotion-playoff',
    promotionMatch: sf1,
    seedSuffix: 'wave3-promo-live',
  });
  assert.equal(promoSession.isKnockout, true);
  finishLiveMatchInstantly(promoSession);
  assert.equal(promoSession.phase, 'fulltime');
  assert.ok(
    promoSession.home.score !== promoSession.away.score
    || (promoSession.penaltyShootout && promoSession.penaltyShootout.winnerTeamId),
    'Promotion playoff live match must always decide a winner',
  );

  const recordedSf1 = recordPromotionPlayoffMatch(
    league,
    'tier-2',
    sf1.id,
    promoSession.home.score,
    promoSession.away.score,
    {
      penaltyScore: promoSession.penaltyShootout?.winnerTeamId
        ? { home: promoSession.penaltyShootout.homeScore, away: promoSession.penaltyShootout.awayScore }
        : null,
      extraTime: promoSession.wentToExtraTime,
    },
  );
  assert.equal(recordedSf1.error, undefined);
  league = recordedSf1.league;

  // Finish remaining Tier 2 & Tier 3 promotion playoffs
  const po2 = simulatePromotionPlayoffs(league, 'tier-2');
  assert.equal(po2.error, undefined);
  assert.ok(po2.winner?.teamId);
  const po3 = simulatePromotionPlayoffs(po2.league, 'tier-3');
  assert.equal(po3.error, undefined);
  assert.ok(po3.winner?.teamId);
  league = po3.league;

  // Render Tiers view for Admin vs Non-Admin
  const tiersHtmlHost = renderTiersView(league, { selectedTierId: 'tier-2', isHost: true });
  assert.match(tiersHtmlHost, /Super League 2/);
  assert.match(tiersHtmlHost, /Aufstiegsspiele/);
  assert.match(tiersHtmlHost, /tier-3/);

  const summary = resolveSeasonPromotionRelegation(league);
  assert.equal(summary.ready, true);
  assert.equal(summary.tier1Relegated.length, 3);
  assert.equal(summary.tier2Promoted.length, 3);
  assert.equal(summary.tier2Relegated.length, 3);
  assert.equal(summary.tier3Promoted.length, 3);

  // Also finish Tier 1 K.O. so advanceToNextSeason runs cleanly
  const koDone = simulateEntireKnockout(createKnockoutBracket(league).league);
  const rolled = advanceToNextSeason(koDone.league, players, { isHost: true });
  assert.equal(rolled.error, undefined);
  assert.equal(rolled.league.season, '2027/28');
  assert.equal(rolled.league.teams.length, 30);
  assert.equal(rolled.league.lowerTiers.tiers['tier-2'].teams.length, 20);
  assert.equal(rolled.league.lowerTiers.tiers['tier-3'].teams.length, 20);
  assert.ok(rolled.league.teams.some((t) => t.id === adminTeam.id && t.managerType === 'human'));
  assert.ok(rolled.league.teams.some((t) => t.id === peerTeam.id && t.managerType === 'human'));
  assert.ok(rolled.league.seasonHistory.at(-1)?.promotionRelegation);
  const t2Rows = getTierStandings(rolled.league, 'tier-2');
  assert.equal(t2Rows.length, 20);
});

test('Wave 3 E2E 3: Deal Done 4-Act Broadcast Reveal, 90+ Holo Prism, Cutouts, Loop Parity & Stylesheet Wiring', () => {
  const indexHtml = fs.readFileSync(path.resolve('index.html'), 'utf8');
  assert.match(indexHtml, /href="\/styles-deal-done\.css"/, 'index.html must link /styles-deal-done.css');
  assert.ok(fs.existsSync(path.resolve('styles-deal-done.css')));

  const starPlayer = { id: 'p-mbappe', name: 'Kylian Mbappé', position: 'ST', rating: 92, age: 27, club: 'Real Madrid' };
  const regularPlayer = { id: 'p-solid', name: 'Lukas Klostermann', position: 'CB', rating: 81, age: 29, club: 'RB Leipzig' };
  const deal = {
    playerId: starPlayer.id,
    playerName: starPlayer.name,
    fee: 145,
    salary: 18.5,
    contractYears: 5,
    contractUntil: 2031,
    buyerTeamName: 'FC Arsenal',
    sellerTeamName: 'Real Madrid',
    signaturePath: 'M 10 40 C 30 10, 70 60, 120 25',
  };

  // All 4 acts partition [0, 1]
  assert.equal(getDealDoneAct(0.1).act, 1);
  assert.equal(getDealDoneAct(0.4).act, 2);
  assert.equal(getDealDoneAct(0.7).act, 3);
  assert.equal(getDealDoneAct(0.95).act, 4);

  // 90+ star receives Holo Prism; 81 OVR regular does not
  const starStageHtml = renderDealDoneStage(deal, starPlayer, {
    progress: 0.96,
    fromTeam: { id: 'real', name: 'Real Madrid' },
    toTeam: { id: 'arsenal', name: 'FC Arsenal' },
  });
  assert.match(starStageHtml, /is-holo-90/);
  assert.match(starStageHtml, /DEAL DONE/);
  assert.match(starStageHtml, /145/);

  const regStageHtml = renderDealDoneStage({ ...deal, playerName: regularPlayer.name, fee: 24 }, regularPlayer, {
    progress: 0.96,
  });
  assert.doesNotMatch(regStageHtml, /is-holo-90/);
  assert.match(regStageHtml, /DEAL DONE/);

  // 15.0s seamless loop parity
  const frameStart = buildShowreelFrameSvg(0, { playerName: starPlayer.name, fee: 145, buyerTeamName: 'FC Arsenal' });
  const frameEnd = buildShowreelFrameSvg(SHOWREEL_DURATION, { playerName: starPlayer.name, fee: 145, buyerTeamName: 'FC Arsenal' });
  assert.equal(frameStart, frameEnd);
});

test('Wave 3 E2E 4: Regular Window vs Deadline Day Negotiations, Multi-Week Wait, Rush Leak & Strict Leak-Gated Hijacking', () => {
  const { league: baseLeague } = buildWave3League({ humanIndices: [0, 1], currentDate: '2026-08-05' });
  const buyer = baseLeague.teams[0];
  const rivalHuman = baseLeague.teams[1];
  const cpuSeller = baseLeague.teams[2];
  const targetPick = baseLeague.draft.picks.find((p) => p.teamId === cpuSeller.id && p.position === 'CM');
  assert.ok(targetPick);

  // 1) Regular window: 1-3 matchdays wait (7-21 days), secret (not leaked), high AI patience
  const regPhase = getTransferMarketPhase(baseLeague.currentDate);
  assert.equal(regPhase.isOpen, true);
  assert.equal(regPhase.isDeadlineDay, false);
  assert.equal(regPhase.patienceMax, 4);

  const sentReg = sendMailTransferOffer(baseLeague, {
    fromTeamId: buyer.id,
    toTeamId: cpuSeller.id,
    playerId: targetPick.playerId,
    fee: 48,
    message: 'Faires Sommerangebot',
  });
  assert.equal(sentReg.error, undefined);
  assert.equal(sentReg.mailItem.status, 'pending_response');
  assert.equal(sentReg.mailItem.isLeaked, false);
  const waitDays = diffCalendarDays('2026-08-05', sentReg.mailItem.respondAfterDate);
  assert.ok(waitDays >= 7 && waitDays <= 21, `Expected 7-21 wait days, got ${waitDays}`);

  // Leak-gated hijacking MUST block un-leaked regular-window deal
  assert.equal(canHijackDeal(sentReg.mailItem, '2026-08-05').allowed, false);
  const blockedHijack = hijackTransferDeal(sentReg.league, rivalHuman.id, sentReg.mailItem.id, { customFee: 60 });
  assert.ok(blockedHijack.error);
  assert.match(blockedHijack.error, /geheim|Hijacking/i);

  // Rushing cuts wait immediately and with low leakRoll triggers news leak -> unlocks Hijack!
  const rushed = rushTransferNegotiation(sentReg.league, sentReg.mailItem.id, buyer.id, { leakRoll: 0.05 });
  assert.equal(rushed.error, undefined);
  assert.equal(rushed.didLeak, true);
  assert.equal(rushed.isLeaked, true);
  assert.ok(rushed.league.news.some((n) => n.type === 'transfer-leak'));

  // Now rival CAN hijack the leaked deal!
  const leakedDeal = rushed.league.mailItems.find((m) => m.id === sentReg.mailItem.id);
  assert.equal(canHijackDeal(leakedDeal, '2026-08-05').allowed, true);
  const allowedHijack = hijackTransferDeal(rushed.league, rivalHuman.id, leakedDeal.id, { customFee: 65 });
  assert.equal(allowedHijack.error, undefined);

  // 2) Calendar advance resolves pending offers automatically via processPendingTransferResponses
  const targetPick2 = baseLeague.draft.picks.find((p) => p.teamId === cpuSeller.id && p.position === 'ST');
  const sentWait = sendMailTransferOffer(baseLeague, {
    fromTeamId: buyer.id,
    toTeamId: cpuSeller.id,
    playerId: targetPick2.playerId,
    fee: 52,
    message: 'Angebot auf Zeit',
  });
  assert.equal(sentWait.mailItem.status, 'pending_response');
  const processed = processPendingTransferResponses(sentWait.league, sentWait.mailItem.respondAfterDate, { leakRoll: 0.99 });
  assert.ok(processed.resolvedDeals.length >= 1);
  const resolvedItem = processed.league.mailItems.find((m) => m.id === sentWait.mailItem.id);
  assert.notEqual(resolvedItem.status, 'pending_response');

  // 3) Deadline Day (Aug 31): immediate response, volatile pricing, low patience (2), open hijacking + UI Banner
  const ddLeague = { ...sentReg.league, currentDate: '2026-08-31' };
  const ddPhase = getTransferMarketPhase(ddLeague.currentDate);
  assert.equal(ddPhase.isDeadlineDay, true);
  assert.equal(ddPhase.patienceMax, 2);

  const panicPrice = evaluateTransferMarketPrice({
    rating: 90,
    position: 'ST',
    sellerRosterCount: 22,
    sellerPositionCount: 2,
    dateIso: '2026-08-31',
    contractYearsRemaining: 4,
    isStarOrWanted: true,
  });
  const fireSalePrice = evaluateTransferMarketPrice({
    rating: 76,
    position: 'CM',
    sellerRosterCount: 28,
    sellerPositionCount: 6,
    dateIso: '2026-08-31',
    contractYearsRemaining: 1,
    isSurplus: true,
  });
  assert.ok(panicPrice.multiplier >= 1.25 && panicPrice.multiplier <= 1.55);
  assert.ok(fireSalePrice.multiplier >= 0.60 && fireSalePrice.multiplier <= 0.80);

  // Un-leaked deal IS hijackable on Deadline Day
  assert.equal(canHijackDeal(sentReg.mailItem, '2026-08-31').allowed, true);

  // UI Rendering (Banner, Mail Inbox, TransferHub Negotiations)
  const bannerHtml = renderTransferMarketPhaseBanner(ddLeague);
  assert.match(bannerHtml, /DEADLINE DAY LIVE/i);

  const mailHtml = renderMailInboxView({
    league: ddLeague,
    players: [],
    activeManagerTeamId: buyer.id,
    selectedMailId: sentReg.mailItem.id,
  });
  assert.match(mailHtml, /DEADLINE DAY LIVE/i);
  assert.match(mailHtml, /data-action="rush-transfer-deal"/);

  const hubHtml = renderCommandTransferHubView({
    league: ddLeague,
    players: [],
    activeManagerTeamId: buyer.id,
    expandedWidget: 'negotiations',
  });
  assert.match(hubHtml, /DEADLINE DAY LIVE/i);
});

test('Wave 3 E2E 5: Open-Football K.O. Live-Ticker (90 -> Extra Time -> Penalty Shootout -> Bracket Advancement)', () => {
  const { league: baseLeague, players } = buildWave3League({ humanIndices: [0], currentDate: '2026-07-31' });
  const adminTeam = baseLeague.teams[0];
  const fullSeason = simulateEntireSeason(baseLeague, { actorTeamId: adminTeam.id, playerPool: players });
  assert.equal(fullSeason.error, undefined);

  const ensuredKo = ensureKnockoutBracket(fullSeason.league);
  assert.equal(ensuredKo.error, undefined);
  const league = ensuredKo.league;

  // Verify Knockout View renders prominent Live-Ticker buttons on open Play-off matches
  const koHtml = renderKnockoutView({ league, canControl: true });
  assert.match(koHtml, /data-action="open-ko-live-match"/);
  assert.match(koHtml, /Live-Ticker spielen/);

  const po1 = findKnockoutMatch(league, 'po-1');
  assert.ok(po1);
  const session = createLiveMatchSession(league, null, {
    mode: 'knockout',
    knockoutMatch: po1,
    seedSuffix: 'wave3-ko-e2e',
  });
  assert.equal(session.mode, 'knockout');
  assert.equal(session.isKnockout, true);

  // Drive cleanly to 90' tie -> Extra Time -> 120' tie -> Penalty Shootout
  while (
    session.phase === 'pre-match'
    || session.phase === 'first-half'
    || session.phase === 'halftime'
    || (session.phase === 'second-half' && session.minute < 90 + session.addedTime - 1)
  ) {
    stepLiveMatchMinute(session);
  }
  session.home.score = 1;
  session.away.score = 1;
  stepLiveMatchMinute(session);
  if (session.phase === 'fulltime') {
    session.phase = 'second-half';
    session.minute = 90 + session.addedTime - 1;
    session.home.score = 1;
    session.away.score = 1;
    stepLiveMatchMinute(session);
  }
  assert.equal(session.phase, 'extra-time-break');
  assert.equal(session.wentToExtraTime, true);

  stepLiveMatchMinute(session);
  assert.equal(session.phase, 'extra-time-1');
  assert.equal(session.home.maxSubs, 6);

  while (
    session.phase === 'extra-time-1'
    || session.phase === 'extra-time-halftime'
    || (session.phase === 'extra-time-2' && session.minute < 120 + session.extraTimeAdded2 - 1)
  ) {
    stepLiveMatchMinute(session);
  }
  session.home.score = 2;
  session.away.score = 2;
  stepLiveMatchMinute(session);
  if (session.phase === 'fulltime' && !session.wentToPenalties) {
    session.phase = 'extra-time-2';
    session.minute = 120 + session.extraTimeAdded2 - 1;
    session.home.score = 2;
    session.away.score = 2;
    stepLiveMatchMinute(session);
  }
  assert.equal(session.phase, 'penalties');
  assert.equal(session.wentToPenalties, true);

  // Step 2 kicks and inspect live broadcast ticker + penalty strip UI
  stepPenaltyKick(session);
  stepPenaltyKick(session);
  setLiveMatchViewMode(session, 'split');
  const liveModalHtml = renderLiveMatchOverlay(session, { controlledSide: 'home' });
  assert.match(liveModalHtml, /data-testid="live-penalty-shootout"/);
  assert.match(liveModalHtml, /data-testid="live-ticker-stream"/);
  assert.match(liveModalHtml, /live-match-pitch-canvas/);

  // Finish shootout and apply to UEFA K.O. bracket -> winner advances to Achtelfinale!
  finishLiveMatchInstantly(session);
  assert.equal(session.phase, 'fulltime');
  assert.equal(session.decidedBy, 'penalties');

  const applied = applyLiveMatchToKnockout(league, session);
  assert.equal(applied.error, undefined);
  const updatedPo1 = findKnockoutMatch(applied.league, 'po-1');
  assert.equal(updatedPo1.status, 'completed');
  assert.equal(updatedPo1.winnerTeamId, session.winnerTeamId);
  assert.ok(updatedPo1.penaltyScore);
  const r16Matches = [
    ...(applied.league.knockout.r16 ?? []),
    ...(applied.league.knockout.rounds?.r16 ?? []),
  ];
  const r16Match = r16Matches.find((m) => m.away?.teamId === updatedPo1.winnerTeamId || m.home?.teamId === updatedPo1.winnerTeamId);
  assert.ok(r16Match, 'Play-off shootout winner must advance into Achtelfinale');
});
