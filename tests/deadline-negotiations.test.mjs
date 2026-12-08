import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canHijackDeal,
  createCall,
  diffCalendarDays,
  evaluateCpuOfferResponse,
  evaluateTransferMarketPrice,
  formatDateDe,
  getTransferMarketPhase,
  hijackTransferDeal,
  processPendingTransferResponses,
  respondToCall,
  rushTransferNegotiation,
  submitOffer,
  triggerRivalHijackOnCall,
} from '../src/transfer-core.mjs';
import {
  renderMailInboxView,
  respondToMailOffer,
  sendMailTransferOffer,
} from '../src/mail-finance-agent.mjs';
import {
  renderCommandTransferHubView,
  renderTransferMarketPhaseBanner,
} from '../src/transfer-hub-view.mjs';

function buildNegotiationLeague(currentDate = '2026-08-05') {
  const teams = [
    { id: 'arsenal', name: 'FC Arsenal', managerName: 'Admin', managerType: 'human', budget: 250 },
    { id: 'bayern', name: 'Bayern München', managerName: 'CPU Bayern', managerType: 'cpu', budget: 240 },
    { id: 'real', name: 'Real Madrid', managerName: 'CPU Real', managerType: 'cpu', budget: 260 },
    { id: 'inter', name: 'Inter Mailand', managerName: 'CPU Inter', managerType: 'cpu', budget: 200 },
  ];

  const picks = [
    // Arsenal squad
    { playerId: 'p-saka', playerName: 'Bukayo Saka', position: 'RW', rating: 88, teamId: 'arsenal', teamName: 'FC Arsenal' },
    { playerId: 'p-ode', playerName: 'Martin Ödegaard', position: 'CM', rating: 87, teamId: 'arsenal', teamName: 'FC Arsenal' },
    // Bayern squad (enough roster size so CPU can sell)
    { playerId: 'p-musiala', playerName: 'Jamal Musiala', position: 'CM', rating: 89, teamId: 'bayern', teamName: 'Bayern München' },
    { playerId: 'p-kimmich', playerName: 'Joshua Kimmich', position: 'DM', rating: 86, teamId: 'bayern', teamName: 'Bayern München' },
    { playerId: 'p-cm-surplus-1', playerName: 'Bayern Reserve 1', position: 'CM', rating: 77, teamId: 'bayern', teamName: 'Bayern München' },
    { playerId: 'p-cm-surplus-2', playerName: 'Bayern Reserve 2', position: 'CM', rating: 78, teamId: 'bayern', teamName: 'Bayern München' },
    { playerId: 'p-cm-surplus-3', playerName: 'Bayern Reserve 3', position: 'CM', rating: 79, teamId: 'bayern', teamName: 'Bayern München' },
    { playerId: 'p-cm-surplus-4', playerName: 'Bayern Reserve 4', position: 'CM', rating: 76, teamId: 'bayern', teamName: 'Bayern München' },
    { playerId: 'p-gk-bay', playerName: 'Manuel Neuer', position: 'GK', rating: 86, teamId: 'bayern', teamName: 'Bayern München' },
    { playerId: 'p-st-bay', playerName: 'Harry Kane', position: 'ST', rating: 91, teamId: 'bayern', teamName: 'Bayern München' },
    // Real squad
    { playerId: 'p-bellingham', playerName: 'Jude Bellingham', position: 'CM', rating: 90, teamId: 'real', teamName: 'Real Madrid' },
    { playerId: 'p-vini', playerName: 'Vinicius Junior', position: 'LW', rating: 91, teamId: 'real', teamName: 'Real Madrid' },
    { playerId: 'p-real-cb1', playerName: 'Antonio Rüdiger', position: 'CB', rating: 87, teamId: 'real', teamName: 'Real Madrid' },
    { playerId: 'p-real-gk', playerName: 'Thibaut Courtois', position: 'GK', rating: 89, teamId: 'real', teamName: 'Real Madrid' },
    { playerId: 'p-real-cm2', playerName: 'Real Reserve CM', position: 'CM', rating: 78, teamId: 'real', teamName: 'Real Madrid' },
  ];

  return {
    name: 'Deadline Day Test League',
    season: '2026/27',
    currentDate,
    teams,
    draft: { order: teams.map((t) => t.id), picks },
    contracts: {
      'p-cm-surplus-4': {
        playerId: 'p-cm-surplus-4',
        teamId: 'bayern',
        salary: 3.2,
        yearsRemaining: 1,
        contractUntil: 2027,
      },
      'p-musiala': {
        playerId: 'p-musiala',
        teamId: 'bayern',
        salary: 12.0,
        yearsRemaining: 4,
        contractUntil: 2030,
      },
    },
    squads: {},
    mailItems: [],
    calls: [],
    pendingDeals: [],
    agentNegotiations: [],
    transfers: [],
    news: [],
  };
}

test('getTransferMarketPhase detects regular windows, Summer/Winter Deadline Days (Aug 30-31 & Jan 30-31), and closed windows', () => {
  const regSummer = getTransferMarketPhase('2026-08-05');
  assert.equal(regSummer.isOpen, true);
  assert.equal(regSummer.isDeadlineDay, false);
  assert.equal(regSummer.windowName, 'Sommerfenster');
  assert.equal(regSummer.patienceMax, 4);
  assert.equal(regSummer.priceMode, 'regular');
  assert.ok(regSummer.daysRemaining > 20);

  const summerDd1 = getTransferMarketPhase('2026-08-30');
  assert.equal(summerDd1.isOpen, true);
  assert.equal(summerDd1.isDeadlineDay, true);
  assert.equal(summerDd1.patienceMax, 2);
  assert.equal(summerDd1.priceMode, 'deadline_volatile');
  assert.equal(summerDd1.hoursRemaining, 48);
  assert.match(summerDd1.label, /DEADLINE DAY LIVE/i);

  const summerDd2 = getTransferMarketPhase('2026-08-31T18:00:00Z');
  assert.equal(summerDd2.isOpen, true);
  assert.equal(summerDd2.isDeadlineDay, true);
  assert.equal(summerDd2.hoursRemaining, 6);

  const winterDd1 = getTransferMarketPhase('2027-01-30');
  const winterDd2 = getTransferMarketPhase('2027-01-31');
  assert.equal(winterDd1.isDeadlineDay, true);
  assert.equal(winterDd2.isDeadlineDay, true);
  assert.equal(winterDd1.windowName, 'Winterfenster');

  const closed = getTransferMarketPhase('2026-10-15');
  assert.equal(closed.isOpen, false);
  assert.equal(closed.isDeadlineDay, false);
  assert.equal(closed.daysRemaining, 0);
});

test('Regular window offers stay pending_response for 1-3 matchdays (7-21 days) and resolve via processPendingTransferResponses', () => {
  const league = buildNegotiationLeague('2026-08-05');

  // Submit a realistic offer (~1.05x market value) for Kimmich outside Deadline Day
  const sent = sendMailTransferOffer(league, {
    fromTeamId: 'arsenal',
    toTeamId: 'bayern',
    playerId: 'p-kimmich',
    fee: 52,
    note: 'Konstruktives Erstgebot',
    seed: 'reg-wait-1',
  });
  assert.equal(sent.error, undefined);
  assert.equal(sent.decision, 'pending_response');
  assert.equal(sent.mailItem.status, 'pending_response');
  assert.equal(sent.mailItem.isLeaked, false);
  assert.equal(sent.mailItem.patienceRemaining, 4);
  assert.equal(sent.mailItem.rushCount, 0);

  const waitDays = diffCalendarDays('2026-08-05', sent.mailItem.respondAfterDate);
  assert.ok(waitDays >= 7 && waitDays <= 21, `Expected 7-21 calendar days wait, got ${waitDays}`);
  assert.ok(sent.mailItem.waitMatchdays >= 1 && sent.mailItem.waitMatchdays <= 3);

  // Advancing only 3 days (before respondAfterDate) must NOT resolve the offer yet
  const earlyTick = processPendingTransferResponses(sent.league, '2026-08-08', { leakRoll: 0.99 });
  assert.equal(earlyTick.resolvedDeals.length, 0);
  assert.equal(earlyTick.league.mailItems[0].status, 'pending_response');
  assert.equal(earlyTick.league.mailItems[0].isLeaked, false);

  // Organic leak during multi-week wait marks deal leaked and appends transfer-leak news
  const leakTick = processPendingTransferResponses(earlyTick.league, '2026-08-10', { leakRoll: 0.05 });
  assert.equal(leakTick.leakedDeals.length, 1);
  assert.equal(leakTick.league.mailItems[0].isLeaked, true);
  assert.ok(leakTick.league.mailItems[0].leakedAt);
  const leakNews = leakTick.league.news.find((n) => n.type === 'transfer-leak');
  assert.ok(leakNews, 'Expected transfer-leak news item in league.news');
  assert.match(leakNews.text, /Kimmich/i);

  // Advancing to respondAfterDate resolves the offer
  const dueTick = processPendingTransferResponses(leakTick.league, sent.mailItem.respondAfterDate, { leakRoll: 0.99 });
  assert.equal(dueTick.resolvedDeals.length, 1);
  assert.notEqual(dueTick.league.mailItems[0].status, 'pending_response');
  assert.ok(['AGENT_STAGE', 'PENDING'].includes(dueTick.league.mailItems[0].status));
});

test('Regular window AI has high patience (4-5 constructive rounds) vs Deadline Day low patience (1-2 rounds & instant collapse on lowballs)', () => {
  // Outside Deadline Day: lowball/below-asking offer gets constructive counteroffer across multiple rounds
  const regR1 = evaluateCpuOfferResponse({
    playerRating: 86,
    position: 'CM',
    fee: 32,
    sellerRosterCount: 16,
    sellerPositionCount: 2,
    offerRound: 1,
    dateIso: '2026-08-10',
    patienceRemaining: 4,
  });
  assert.equal(regR1.decision, 'counter');
  assert.equal(regR1.maxPatience, 4);
  assert.equal(regR1.patienceRemaining, 3);

  const regR3 = evaluateCpuOfferResponse({
    playerRating: 86,
    position: 'CM',
    fee: 38,
    sellerRosterCount: 16,
    sellerPositionCount: 2,
    offerRound: 3,
    dateIso: '2026-08-15',
    patienceRemaining: 2,
  });
  assert.equal(regR3.decision, 'counter');
  assert.equal(regR3.patienceRemaining, 1);

  // On Deadline Day: lowball bid collapses INSTANTLY!
  const ddLowball = evaluateCpuOfferResponse({
    playerRating: 86,
    position: 'CM',
    fee: 32,
    sellerRosterCount: 16,
    sellerPositionCount: 2,
    offerRound: 1,
    dateIso: '2026-08-31',
    patienceRemaining: 2,
  });
  assert.equal(ddLowball.decision, 'decline');
  assert.equal(ddLowball.walkedAway, true);
  assert.equal(ddLowball.maxPatience, 2);
  assert.equal(ddLowball.patienceRemaining, 0);

  // On Deadline Day: close bid gets 1 last chance counter, then round 2 under-offer collapses
  const ddClose = evaluateCpuOfferResponse({
    playerRating: 86,
    position: 'CM',
    fee: Math.round(ddLowball.askingPrice * 0.88),
    sellerRosterCount: 16,
    sellerPositionCount: 2,
    offerRound: 1,
    dateIso: '2026-08-31',
    patienceRemaining: 2,
  });
  assert.equal(ddClose.decision, 'counter');
  assert.equal(ddClose.patienceRemaining, 1);

  const ddRound2Under = evaluateCpuOfferResponse({
    playerRating: 86,
    position: 'CM',
    fee: Math.round(ddLowball.askingPrice * 0.90),
    sellerRosterCount: 16,
    sellerPositionCount: 2,
    offerRound: 2,
    dateIso: '2026-08-31',
    patienceRemaining: 1,
  });
  assert.equal(ddRound2Under.decision, 'decline');
  assert.equal(ddRound2Under.walkedAway, true);
});

test('Deadline Day pricing contrasts Panik-Kauf (1.25x-1.55x) for stars with Notverkauf (0.60x-0.80x) for surplus/expiring players', () => {
  // Regular window stays near 0.95x - 1.15x
  const regStar = evaluateTransferMarketPrice({
    rating: 89,
    position: 'CM',
    sellerRosterCount: 16,
    sellerPositionCount: 2,
    dateIso: '2026-08-12',
    isStarOrWanted: true,
  });
  assert.equal(regStar.regime, 'regular');
  assert.ok(regStar.multiplier >= 0.95 && regStar.multiplier <= 1.15, `Regular mult=${regStar.multiplier}`);

  // Deadline Day Panik-Kauf for star
  const ddStar = evaluateTransferMarketPrice({
    rating: 89,
    position: 'CM',
    sellerRosterCount: 16,
    sellerPositionCount: 2,
    dateIso: '2026-08-31',
    isStarOrWanted: true,
  });
  assert.equal(ddStar.regime, 'panic_buy');
  assert.ok(ddStar.multiplier >= 1.25 && ddStar.multiplier <= 1.55, `Panic mult=${ddStar.multiplier}`);
  assert.ok(ddStar.adjustedValue > regStar.adjustedValue);

  // Deadline Day Notverkauf for surplus/expiring player
  const ddFireSale = evaluateTransferMarketPrice({
    rating: 76,
    position: 'CM',
    sellerRosterCount: 22,
    sellerPositionCount: 5,
    dateIso: '2026-08-31',
    contractYearsRemaining: 1,
    isSurplus: true,
  });
  assert.equal(ddFireSale.regime, 'fire_sale');
  assert.ok(ddFireSale.multiplier >= 0.60 && ddFireSale.multiplier <= 0.80, `FireSale mult=${ddFireSale.multiplier}`);
  assert.ok(ddFireSale.adjustedValue < ddFireSale.baseValue);

  // End-to-end Deadline Day mail offer responds IMMEDIATELY (no pending_response wait!)
  const ddLeague = buildNegotiationLeague('2026-08-31');
  const fireSaleOffer = sendMailTransferOffer(ddLeague, {
    fromTeamId: 'arsenal',
    toTeamId: 'bayern',
    playerId: 'p-cm-surplus-4',
    fee: ddFireSale.adjustedValue + 1,
  });
  assert.equal(fireSaleOffer.error, undefined);
  assert.equal(fireSaleOffer.decision, 'accepted_to_agent');
  assert.equal(fireSaleOffer.priceRegime, 'fire_sale');
  assert.ok(fireSaleOffer.stage2Session, 'Deadline Day fire-sale deal should accept immediately');

  // Deadline Day lowball for star Musiala collapses immediately
  const panicLowball = sendMailTransferOffer(ddLeague, {
    fromTeamId: 'arsenal',
    toTeamId: 'bayern',
    playerId: 'p-musiala',
    fee: 55, // Below 80% of Panik-Kauf asking price
  });
  assert.equal(panicLowball.decision, 'declined');
  assert.equal(panicLowball.walkedAway, true);
  assert.equal(panicLowball.priceRegime, 'panic_buy');
});

test('rushTransferNegotiation cuts wait time immediately and triggers high leak probability (~45-70%) with news & hijack opening', () => {
  const league = buildNegotiationLeague('2026-08-06');
  const sent = sendMailTransferOffer(league, {
    fromTeamId: 'arsenal',
    toTeamId: 'bayern',
    playerId: 'p-kimmich',
    fee: 48,
    seed: 'rush-test-1',
  });
  assert.equal(sent.mailItem.status, 'pending_response');
  assert.equal(sent.mailItem.isLeaked, false);

  // Rush with leakRoll=0.20 (below 55% leak chance) -> MUST leak & publish news & respond immediately
  const rushedLeak = rushTransferNegotiation(sent.league, sent.mailItem.id, 'arsenal', { leakRoll: 0.20 });
  assert.equal(rushedLeak.error, undefined);
  assert.ok(rushedLeak.leakChance >= 0.45 && rushedLeak.leakChance <= 0.70, `Leak chance=${rushedLeak.leakChance}`);
  assert.equal(rushedLeak.didLeak, true);
  assert.equal(rushedLeak.isLeaked, true);
  assert.equal(rushedLeak.rushCount, 1);
  assert.notEqual(rushedLeak.mailItem.status, 'pending_response', 'Rush must resolve wait immediately');
  assert.ok(rushedLeak.newsItem && rushedLeak.newsItem.type === 'transfer-leak');
  assert.ok(rushedLeak.league.news.some((n) => n.type === 'transfer-leak'));

  // Rival (Real Madrid) can now hijack the leaked deal!
  const rivalHijack = hijackTransferDeal(rushedLeak.league, 'real', sent.mailItem.id, { customFee: 60 });
  assert.equal(rivalHijack.error, undefined, `Hijack on leaked deal should succeed: ${rivalHijack.error}`);
  assert.equal(rivalHijack.call.isHijack, true);

  // Rush with leakRoll=0.90 (above 55% leak chance) -> stays secret while still resolving wait immediately
  const rushedQuiet = rushTransferNegotiation(sent.league, sent.mailItem.id, 'arsenal', { leakRoll: 0.90 });
  assert.equal(rushedQuiet.error, undefined);
  assert.equal(rushedQuiet.didLeak, false);
  assert.equal(rushedQuiet.isLeaked, false);
  assert.notEqual(rushedQuiet.mailItem.status, 'pending_response');
});

test('Leak-gated hijacking strictly blocks hijacks on non-leaked deals outside Deadline Day, but allows them after leak or on Deadline Day', () => {
  // 1. Secret deal outside Deadline Day -> STRICTLY BLOCKED
  const regularLeague = buildNegotiationLeague('2026-08-12');
  const secretDeal = {
    id: 'secret-deal-bellingham',
    playerId: 'p-bellingham',
    playerName: 'Jude Bellingham',
    position: 'CM',
    rating: 90,
    sellerTeamId: 'real',
    sellerTeamName: 'Real Madrid',
    buyerTeamId: 'bayern',
    buyerTeamName: 'Bayern München',
    currentFee: 85,
    hijackFee: 94,
    isLeaked: false,
    status: 'open',
  };
  regularLeague.pendingDeals.push(secretDeal);

  const checkBlocked = canHijackDeal(secretDeal, '2026-08-12');
  assert.equal(checkBlocked.allowed, false);
  assert.match(checkBlocked.reason, /noch geheim/i);

  const blockedAttempt = hijackTransferDeal(regularLeague, 'arsenal', secretDeal.id, { customFee: 95 });
  assert.ok(blockedAttempt.error, 'Hijacking a secret deal outside Deadline Day must fail');
  assert.equal(
    blockedAttempt.error,
    'Dieser Transfer ist noch geheim — Hijacking ist erst möglich, sobald Transfer-News durchsickern oder am Deadline Day.',
  );

  // 2. Once news leaks -> ALLOWED outside Deadline Day
  const leakedLeague = structuredClone(regularLeague);
  leakedLeague.pendingDeals[0].isLeaked = true;
  leakedLeague.pendingDeals[0].leakedAt = '2026-08-14T12:00:00Z';

  const checkLeaked = canHijackDeal(leakedLeague.pendingDeals[0], '2026-08-14');
  assert.equal(checkLeaked.allowed, true);
  const allowedLeaked = hijackTransferDeal(leakedLeague, 'arsenal', secretDeal.id, { customFee: 95 });
  assert.equal(allowedLeaked.error, undefined);
  assert.equal(allowedLeaked.call.isHijack, true);
  assert.equal(allowedLeaked.call.isLeaked, true);

  // 3. On Deadline Day -> ALLOWED even if not previously leaked!
  const ddLeague = structuredClone(regularLeague);
  ddLeague.currentDate = '2026-08-31';
  const checkDd = canHijackDeal(ddLeague.pendingDeals[0], '2026-08-31');
  assert.equal(checkDd.allowed, true);
  assert.equal(checkDd.isDeadlineDay, true);

  const allowedDd = hijackTransferDeal(ddLeague, 'arsenal', secretDeal.id, { customFee: 92 });
  assert.equal(allowedDd.error, undefined);
  assert.equal(allowedDd.isDeadlineDay, true);
  assert.equal(allowedDd.call.isHijack, true);

  // 4. Secret call outside Deadline Day also blocks triggerRivalHijackOnCall
  let callLeague = buildNegotiationLeague('2026-08-12');
  ({ league: callLeague } = createCall(callLeague, 'arsenal', 'bayern', { callId: 'call-secret-1' }));
  ({ league: callLeague } = respondToCall(callLeague, 'call-secret-1', 'bayern', 'accept'));
  const callOffer = submitOffer(callLeague, 'call-secret-1', 'arsenal', { playerId: 'p-kimmich', fee: 45 });
  assert.equal(callOffer.offer.status, 'pending_response');
  assert.equal(callOffer.call.isLeaked, false);
  const blockedRival = triggerRivalHijackOnCall(callOffer.league, 'call-secret-1', { seed: 's1' });
  assert.equal(blockedRival.competingBid, null);
  assert.equal(blockedRival.blockedBySecrecy, true);
});

test('TransferHub & Mail UI render Deadline Day banner, pending wait date, leak badges, patience meter, and rush button without breaking heatmap', () => {
  const regLeague = buildNegotiationLeague('2026-08-06');
  const sent = sendMailTransferOffer(regLeague, {
    fromTeamId: 'arsenal',
    toTeamId: 'bayern',
    playerId: 'p-kimmich',
    fee: 48,
    seed: 'ui-test-1',
  });
  const leagueWithPending = sent.league;
  leagueWithPending.pendingDeals.push({
    id: 'secret-rival-1',
    playerId: 'p-bellingham',
    playerName: 'Jude Bellingham',
    position: 'CM',
    rating: 90,
    sellerTeamId: 'real',
    sellerTeamName: 'Real Madrid',
    buyerTeamId: 'bayern',
    buyerTeamName: 'Bayern München',
    currentFee: 85,
    hijackFee: 94,
    isLeaked: false,
    status: 'open',
  });

  // Regular window TransferHub Negotiations view
  const negHtml = renderCommandTransferHubView({
    league: leagueWithPending,
    players: [],
    activeManagerTeamId: 'arsenal',
    expandedWidget: 'negotiations',
    negSubTab: 'player-transfer',
    selectedNegId: sent.mailItem.id,
  });
  assert.ok(negHtml.includes('data-testid="transfer-phase-banner"'));
  assert.ok(negHtml.includes(`Antwort erwartet am ${formatDateDe(sent.mailItem.respondAfterDate)}`));
  assert.ok(negHtml.includes('Geheim'));
  assert.ok(negHtml.includes('Geduld: 4/4'));
  assert.ok(negHtml.includes('data-action="rush-transfer-deal"'));
  assert.ok(negHtml.includes('Beschleunigen (Leak-Risiko)'));
  assert.ok(negHtml.includes('data-hijack-allowed="0"'), 'Secret rival deal must render locked in UI');

  // Mail Inbox also renders pending wait + rush button + patience + leak badge
  const mailHtml = renderMailInboxView({
    league: leagueWithPending,
    players: [],
    activeManagerTeamId: 'arsenal',
    selectedMailId: sent.mailItem.id,
  });
  assert.ok(mailHtml.includes('data-action="rush-transfer-deal"'));
  assert.ok(mailHtml.includes('Geduld: 4/4'));

  // After leak, UI shows NEWS DURCHGESICKERT badge
  const leaked = structuredClone(leagueWithPending);
  leaked.mailItems[0].isLeaked = true;
  const leakedNegHtml = renderCommandTransferHubView({
    league: leaked,
    players: [],
    activeManagerTeamId: 'arsenal',
    expandedWidget: 'negotiations',
    negSubTab: 'player-transfer',
    selectedNegId: sent.mailItem.id,
  });
  assert.ok(leakedNegHtml.includes('NEWS DURCHGESICKERT · HIJACK-GEFAHR'));

  // Deadline Day banner glows and shows Panik-Kauf / Notverkauf
  const ddLeague = buildNegotiationLeague('2026-08-31');
  const ddBannerHtml = renderTransferMarketPhaseBanner(ddLeague);
  assert.ok(ddBannerHtml.includes('data-testid="deadline-day-banner"'));
  assert.ok(ddBannerHtml.includes('DEADLINE DAY LIVE'));
  assert.ok(ddBannerHtml.includes('Panik-Kauf'));
  assert.ok(ddBannerHtml.includes('Notverkauf'));

  // Multi-round counter in regular window preserves high patience
  const resolved = processPendingTransferResponses(leagueWithPending, sent.mailItem.respondAfterDate, { leakRoll: 0.99 });
  const counterItem = resolved.league.mailItems[0];
  if (counterItem.status === 'PENDING') {
    const resp = respondToMailOffer(resolved.league, counterItem.id, 'arsenal', { decision: 'counter', counterFee: counterItem.fee - 3 });
    assert.equal(resp.error, undefined);
    assert.ok(['counter_sent', 'stage2_agent_ready'].includes(resp.decision));
  }
});
