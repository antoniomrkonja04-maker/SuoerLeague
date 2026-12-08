import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import {
  BONUS_CATALOG,
  FACE2FACE_CONSENT_TTL_MS,
  acceptFaceToFaceOffer,
  calculateBonusPackageSummary,
  canStartFaceToFaceNegotiation,
  createFaceToFaceSession,
  evaluateActiveBonusClauses,
  getPendingFaceToFaceInviteForManager,
  normalizeBonuses,
  respondToFaceToFaceConsent,
  submitFaceToFaceOffer,
  toggleFaceToFacePaper,
  walkAwayFaceToFace,
} from '../src/face2face-core.mjs';
import {
  OFFICE_SCENE_IMAGE_PATH,
  renderActiveBonusClausesPanel,
  renderFaceToFaceEntryButton,
  renderFaceToFaceInviteIsland,
  renderFaceToFaceModal,
} from '../src/face2face-view.mjs';

function createBaseLeague() {
  return {
    name: 'Test Super League',
    season: '2026/27',
    currentDate: '2026-08-12',
    teams: [
      { id: 'club-2', name: 'Arsenal', managerName: 'Admin', managerType: 'human', budget: 180 },
      { id: 'club-19', name: 'Bayern München', managerName: 'CPU Bayern', managerType: 'cpu', budget: 140 },
      { id: 'club-7', name: 'Real Madrid', managerName: 'Human Rival', managerType: 'human', budget: 200 },
    ],
    draft: {
      picks: [
        { playerId: 'p-saka', playerName: 'Bukayo Saka', position: 'RW', rating: 88, age: 24, teamId: 'club-2', teamName: 'Arsenal' },
        { playerId: 'p-musiala', playerName: 'Jamal Musiala', position: 'CAM', rating: 89, age: 23, teamId: 'club-19', teamName: 'Bayern München' },
        { playerId: 'p-neuer', playerName: 'Manuel Neuer', position: 'GK', rating: 85, age: 34, teamId: 'club-19', teamName: 'Bayern München' },
        { playerId: 'p-vini', playerName: 'Vinicius Junior', position: 'LW', rating: 90, age: 25, teamId: 'club-7', teamName: 'Real Madrid' },
      ],
    },
    squads: {
      'club-19': { starters: { CAM: 'p-musiala', GK: 'p-neuer' } },
      'club-7': { starters: { LW: 'p-vini' } },
    },
    clubRelationships: {},
    contracts: {
      'p-musiala': { marketValue: 65 },
      'p-vini': { marketValue: 80 },
      'p-neuer': { marketValue: 18 },
    },
    playerStats: {},
    transfers: [],
    news: [],
  };
}

test('canStartFaceToFaceNegotiation enforces >= 65 relationship for CPU and always allows human-vs-human', () => {
  const league = createBaseLeague();

  // Default relationship (50) -> blocked against CPU
  const blockedDefault = canStartFaceToFaceNegotiation(league, 'club-2', 'club-19');
  assert.equal(blockedDefault.allowed, false);
  assert.equal(blockedDefault.relationshipScore, 50);
  assert.match(blockedDefault.reason, />= 65/);

  // Explicit relationship 64 -> still blocked against CPU
  league.clubRelationships['club-19::club-2'] = { score: 64 };
  const blocked64 = canStartFaceToFaceNegotiation(league, 'club-2', 'club-19');
  assert.equal(blocked64.allowed, false);
  const failedSession = createFaceToFaceSession(league, {
    buyerTeamId: 'club-2',
    sellerTeamId: 'club-19',
    playerId: 'p-musiala',
  });
  assert.ok(failedSession.error);

  // Relationship 65 via canonical club-relations key (`a__b`) -> unlocked against CPU
  delete league.clubRelationships['club-19::club-2'];
  league.clubRelationships['club-19__club-2'] = { score: 65 };
  const allowed65 = canStartFaceToFaceNegotiation(league, 'club-2', 'club-19');
  assert.equal(allowed65.allowed, true);
  assert.equal(allowed65.mode, 'human-vs-cpu');
  assert.equal(allowed65.relationshipTier, 'Gut');

  // Human-vs-human -> ALWAYS allowed even with hostile relationship (20), requires mutual consent
  league.clubRelationships['club-2|club-7'] = { score: 20 };
  const allowedHuman = canStartFaceToFaceNegotiation(league, 'club-2', 'club-7');
  assert.equal(allowedHuman.allowed, true);
  assert.equal(allowedHuman.requiresMutualConsent, true);
  assert.equal(allowedHuman.mode, 'human-vs-human');
  assert.equal(allowed65.requiresMutualConsent, false);
});

test('Human-vs-Human mutual consent flow: awaiting_consent, invite island, accept, decline, and 60s expiry', () => {
  let league = createBaseLeague();
  league.clubRelationships['club-2__club-7'] = { score: 5 };
  const startMs = 1_780_000_000_000;

  // 1. Creating a human-vs-human session starts in awaiting_consent with 60s TTL
  const created = createFaceToFaceSession(league, {
    buyerTeamId: 'club-2',
    sellerTeamId: 'club-7',
    playerId: 'p-vini',
    now: startMs,
  });
  assert.ok(!created.error);
  assert.equal(created.session.status, 'awaiting_consent');
  assert.equal(created.session.requiresMutualConsent, true);
  assert.deepEqual(created.session.consentApprovals, {
    'club-2': 'accepted',
    'club-7': 'pending',
  });
  assert.equal(created.session.consentExpiresAt, startMs + FACE2FACE_CONSENT_TTL_MS);
  league = created.league;

  // Offers are blocked until both managers consent
  const blockedOffer = submitFaceToFaceOffer(league, created.session.id, 'club-2', { baseFeeM: 80 });
  assert.ok(blockedOffer.error);

  // Pending invite is visible for seller (club-7), not for buyer (club-2)
  assert.equal(getPendingFaceToFaceInviteForManager(league, 'club-2', { now: startMs + 5_000 }), null);
  const invite = getPendingFaceToFaceInviteForManager(league, 'club-7', { now: startMs + 5_000 });
  assert.ok(invite);
  assert.equal(invite.id, created.session.id);

  // Floating invite island renders call-style notification with accept/decline hooks
  const islandHtml = renderFaceToFaceInviteIsland(league, 'club-7', { now: startMs + 5_000 });
  assert.ok(islandHtml.includes('data-f2f-invite-island'));
  assert.ok(islandHtml.includes('data-action="respond-f2f-consent"'));
  assert.ok(islandHtml.includes('data-decision="accept"'));
  assert.ok(islandHtml.includes('data-decision="decline"'));
  assert.equal(renderFaceToFaceInviteIsland(league, 'club-2', { now: startMs + 5_000 }), '');

  // Modal renders classy mutual consent lobby with Bereit / Wartet pills
  const lobbyHtml = renderFaceToFaceModal(league, created.session, { activeManagerTeamId: 'club-2', now: startMs + 5_000 });
  assert.ok(lobbyHtml.includes('data-f2f-consent-lobby'));
  assert.ok(lobbyHtml.includes('Warte auf Zustimmung beider Manager'));
  assert.ok(lobbyHtml.includes('Bereit'));
  assert.ok(lobbyHtml.includes('Wartet'));

  // 2. Seller accepts -> transitions cleanly to active!
  const acceptedConsent = respondToFaceToFaceConsent(league, created.session.id, 'club-7', 'accept', { now: startMs + 10_000 });
  assert.ok(!acceptedConsent.error);
  assert.equal(acceptedConsent.activated, true);
  assert.equal(acceptedConsent.session.status, 'active');
  assert.deepEqual(acceptedConsent.session.consentApprovals, {
    'club-2': 'accepted',
    'club-7': 'accepted',
  });
  assert.equal(getPendingFaceToFaceInviteForManager(acceptedConsent.league, 'club-7', { now: startMs + 12_000 }), null);

  // 3. Decline flow
  const created2 = createFaceToFaceSession(league, {
    buyerTeamId: 'club-2',
    sellerTeamId: 'club-7',
    playerId: 'p-vini',
    now: startMs,
    sessionId: 'f2f-decline-test',
  });
  const declined = respondToFaceToFaceConsent(created2.league, 'f2f-decline-test', 'club-7', 'decline', { now: startMs + 8_000 });
  assert.ok(!declined.error);
  assert.equal(declined.session.status, 'declined');

  // 4. Expiration flow (now > consentExpiresAt)
  const created3 = createFaceToFaceSession(league, {
    buyerTeamId: 'club-2',
    sellerTeamId: 'club-7',
    playerId: 'p-vini',
    now: startMs,
    sessionId: 'f2f-expire-test',
  });
  assert.equal(getPendingFaceToFaceInviteForManager(created3.league, 'club-7', { now: startMs + FACE2FACE_CONSENT_TTL_MS + 5_000 }), null);
  const expired = respondToFaceToFaceConsent(created3.league, 'f2f-expire-test', 'club-7', 'accept', { now: startMs + FACE2FACE_CONSENT_TTL_MS + 5_000 });
  assert.equal(expired.expired, true);
  assert.equal(expired.session.status, 'expired');
});

test('Human-vs-Human multi-turn negotiation enforces turns, counters, accepts and registers all 7 bonus clauses', () => {
  let league = createBaseLeague();
  const created = createFaceToFaceSession(league, {
    buyerTeamId: 'club-2',
    sellerTeamId: 'club-7',
    playerId: 'p-vini',
    skipConsent: true,
  });
  assert.ok(!created.error);
  league = created.league;
  const sessionId = created.session.id;
  assert.equal(created.session.turn, 'buyer');
  assert.equal(created.session.paperOpen, false);

  // Seller cannot act out of turn
  const wrongTurn = submitFaceToFaceOffer(league, sessionId, 'club-7', { baseFeeM: 90 });
  assert.ok(wrongTurn.error);

  // Toggle desk paper open
  const opened = toggleFaceToFacePaper(league, sessionId);
  assert.equal(opened.session.paperOpen, true);
  league = opened.league;

  // Buyer submits offer with all 7 bonus clauses
  const allSevenBonuses = {
    goalBonus: { threshold: 15, amountM: 3.0 },
    assistBonus: { threshold: 12, amountM: 2.0 },
    startsBonus: { threshold: 30, amountM: 2.5 },
    cleanSheetBonus: { threshold: 10, amountM: 1.5 },
    titleBonus: { amountM: 5.0 },
    qualificationBonus: { amountM: 3.5 },
    sellOnClausePct: 15,
  };
  const buyerTurn = submitFaceToFaceOffer(league, sessionId, 'club-2', {
    baseFeeM: 75,
    bonuses: allSevenBonuses,
    note: 'Starkes Grundpaket plus volle Leistungsboni',
  });
  assert.ok(!buyerTurn.error);
  assert.equal(buyerTurn.decision, 'pending_opponent');
  assert.equal(buyerTurn.session.turn, 'seller');
  assert.equal(buyerTurn.session.paperOpen, false);
  league = buyerTurn.league;

  // Seller counters with slightly higher base fee and keeps all 7 bonuses
  const sellerTurn = submitFaceToFaceOffer(league, sessionId, 'club-7', {
    baseFeeM: 82,
    bonuses: allSevenBonuses,
    note: '82 Mio. Basis plus eure 7 Klauseln und wir unterschreiben.',
  });
  assert.ok(!sellerTurn.error);
  assert.equal(sellerTurn.decision, 'pending_opponent');
  assert.equal(sellerTurn.session.turn, 'buyer');
  assert.equal(sellerTurn.session.round, 2);
  league = sellerTurn.league;

  // Seller cannot accept their own counteroffer
  const selfAccept = acceptFaceToFaceOffer(league, sessionId, 'club-7');
  assert.ok(selfAccept.error);

  // Buyer accepts seller's counteroffer
  const accepted = acceptFaceToFaceOffer(league, sessionId, 'club-2');
  assert.ok(!accepted.error);
  assert.equal(accepted.session.status, 'accepted');
  assert.equal(accepted.registeredClauses.length, 7);
  league = accepted.league;

  // Verify player moved, budgets updated, and all 7 bonus clauses stored
  const viniPick = league.draft.picks.find((p) => p.playerId === 'p-vini');
  assert.equal(viniPick.teamId, 'club-2');
  assert.equal(league.squads['club-7'].starters.LW, null);
  assert.equal(league.teams.find((t) => t.id === 'club-2').budget, 98);
  assert.equal(league.teams.find((t) => t.id === 'club-7').budget, 282);
  assert.equal(league.activeBonusClauses.length, 7);
});

test('Human-vs-CPU negotiation produces counteroffer, accepts fair package, and walks away on insult', () => {
  let league = createBaseLeague();
  league.clubRelationships['club-19::club-2'] = { score: 78 };

  // Session 1: realistic counteroffer then accept
  const s1 = createFaceToFaceSession(league, {
    buyerTeamId: 'club-2',
    sellerTeamId: 'club-19',
    playerId: 'p-musiala',
  });
  assert.ok(!s1.error);
  league = s1.league;

  // Moderate offer -> CPU responds with realistic counteroffer
  const r1 = submitFaceToFaceOffer(league, s1.session.id, 'club-2', {
    baseFeeM: 56,
    bonuses: { goalBonus: { threshold: 15, amountM: 3.0 } },
  });
  assert.ok(!r1.error);
  assert.equal(r1.decision, 'counter');
  assert.ok(r1.counterOffer.baseFeeM > 56);
  assert.equal(r1.session.turn, 'buyer');
  league = r1.league;

  // Buyer accepts CPU counteroffer
  const acc = acceptFaceToFaceOffer(league, s1.session.id, 'club-2');
  assert.ok(!acc.error);
  assert.equal(acc.session.status, 'accepted');
  assert.ok(acc.registeredClauses.length >= 1);
  league = acc.league;

  // Session 2: insulting lowball -> CPU walks away
  const s2 = createFaceToFaceSession(league, {
    buyerTeamId: 'club-2',
    sellerTeamId: 'club-19',
    playerId: 'p-neuer',
  });
  assert.ok(!s2.error);
  league = s2.league;
  // Submit insulting low offers until CPU walks away
  let latest = submitFaceToFaceOffer(league, s2.session.id, 'club-2', { baseFeeM: 3 });
  league = latest.league;
  if (latest.decision !== 'walked_away') {
    latest = submitFaceToFaceOffer(league, s2.session.id, 'club-2', { baseFeeM: 3 });
    league = latest.league;
  }
  assert.equal(latest.decision, 'walked_away');
  assert.equal(latest.session.status, 'walked_away');

  // Session 3: manual walkAwayFaceToFace
  league.clubRelationships['club-2::club-7'] = { score: 85 };
  const s3 = createFaceToFaceSession(league, {
    buyerTeamId: 'club-2',
    sellerTeamId: 'club-7',
    playerId: 'p-vini',
  });
  const walked = walkAwayFaceToFace(s3.league, s3.session.id, 'club-2');
  assert.ok(!walked.error);
  assert.equal(walked.session.status, 'walked_away');
});

test('evaluateActiveBonusClauses auto-pays goal, assist, starts, cleanSheet, title, qualification and sell-on clauses without double-paying', () => {
  let league = createBaseLeague();
  const created = createFaceToFaceSession(league, {
    buyerTeamId: 'club-2',
    sellerTeamId: 'club-7',
    playerId: 'p-vini',
    skipConsent: true,
  });
  league = created.league;

  const bonuses = {
    goalBonus: { threshold: 15, amountM: 3.0 },
    assistBonus: { threshold: 8, amountM: 2.0 },
    startsBonus: { threshold: 20, amountM: 2.5 },
    cleanSheetBonus: { threshold: 10, amountM: 1.5 },
    titleBonus: { amountM: 5.0 },
    qualificationBonus: { amountM: 3.5 },
    sellOnClausePct: 20,
  };

  const offer = submitFaceToFaceOffer(league, created.session.id, 'club-2', { baseFeeM: 80, bonuses });
  league = acceptFaceToFaceOffer(offer.league, created.session.id, 'club-7').league;

  const buyerBudgetAfterTransfer = league.teams.find((t) => t.id === 'club-2').budget; // 100
  const sellerBudgetAfterTransfer = league.teams.find((t) => t.id === 'club-7').budget; // 280

  // Mid-season stats: 8 goals (not yet 15), 9 assists (triggers!), 22 starts (triggers!), 10 clean sheets (triggers!)
  league.playerStats['p-vini'] = {
    playerId: 'p-vini',
    goals: 8,
    assists: 9,
    matches: 22,
    cleanSheets: 10,
  };

  const eval1 = evaluateActiveBonusClauses(league, { now: '2027-02-15T12:00:00Z' });
  assert.equal(eval1.triggered.length, 3);
  const types1 = eval1.triggered.map((c) => c.type).sort();
  assert.deepEqual(types1, ['assistBonus', 'cleanSheetBonus', 'startsBonus']);
  // Paid: 2.0 + 2.5 + 1.5 = 6.0 Mio
  assert.equal(eval1.league.teams.find((t) => t.id === 'club-2').budget, buyerBudgetAfterTransfer - 6.0);
  assert.equal(eval1.league.teams.find((t) => t.id === 'club-7').budget, sellerBudgetAfterTransfer + 6.0);
  assert.ok(eval1.league.news.some((n) => n.headline.includes('Bonus-Klausel ausgelöst')));

  // Calling again immediately must NOT double-pay!
  const evalRepeat = evaluateActiveBonusClauses(eval1.league, { now: '2027-02-16T12:00:00Z' });
  assert.equal(evalRepeat.triggered.length, 0);
  assert.equal(evalRepeat.league.teams.find((t) => t.id === 'club-2').budget, buyerBudgetAfterTransfer - 6.0);

  // End of season: 16 goals (triggers goalBonus!), Arsenal finishes 1st (triggers titleBonus & qualificationBonus!), and resells Vinicius for 100M (triggers 20% = 20M sellOn!)
  league = evalRepeat.league;
  league.playerStats['p-vini'].goals = 16;
  league.seasonCompleted = true;
  league.standings = [
    { teamId: 'club-2', points: 86 },
    { teamId: 'club-19', points: 80 },
  ];
  league.transfers.push({
    id: 'resale-vini',
    playerId: 'p-vini',
    sellerTeamId: 'club-2',
    buyerTeamId: 'club-19',
    fee: 100,
    at: '2027-07-02T12:00:00Z',
  });

  const eval2 = evaluateActiveBonusClauses(league, { now: '2027-07-03T12:00:00Z' });
  assert.equal(eval2.triggered.length, 4);
  const types2 = eval2.triggered.map((c) => c.type).sort();
  assert.deepEqual(types2, ['goalBonus', 'qualificationBonus', 'sellOnClausePct', 'titleBonus']);
  // Paid this round: 3.0 + 5.0 + 3.5 + 20.0 = 31.5 Mio (total 37.5 Mio across all 7 bonuses)
  assert.equal(eval2.league.teams.find((t) => t.id === 'club-2').budget, buyerBudgetAfterTransfer - 37.5);
  assert.equal(eval2.league.teams.find((t) => t.id === 'club-7').budget, sellerBudgetAfterTransfer + 37.5);
});

test('Cinematic office view renders scene, clickable desk paper, all 7 bonuses, and bonus tracker panel with zero emojis', () => {
  let league = createBaseLeague();
  league.clubRelationships['club-19::club-2'] = { score: 80 };
  const created = createFaceToFaceSession(league, {
    buyerTeamId: 'club-2',
    sellerTeamId: 'club-19',
    playerId: 'p-musiala',
  });
  league = toggleFaceToFacePaper(created.league, created.session.id, true).league;
  const session = league.faceToFaceSessions[0];

  const html = renderFaceToFaceModal(league, session, { activeManagerTeamId: 'club-2' });
  assert.ok(html.includes(OFFICE_SCENE_IMAGE_PATH), 'Office scene background path must be rendered');
  assert.ok(html.includes('data-action="toggle-f2f-paper"'), 'Clickable desk paper hook required');
  assert.ok(html.includes('f2f-paper-trail'), 'Desk paper border-trail glow layer required');
  assert.ok(html.includes('f2f-switch-track'), 'Toggle-switch pills required for bonus clauses');
  assert.ok(html.includes('f2f-package-bar'), 'Animated total package summary bar required');
  assert.ok(html.includes('data-action="submit-f2f-offer"'), 'Submit offer hook required');
  assert.ok(html.includes('data-action="walkaway-f2f"'), 'Walk-away hook required');
  assert.ok(html.includes('Angebot auf den Tisch legen'));
  for (const key of Object.keys(BONUS_CATALOG)) {
    assert.ok(html.includes(`data-clause-key="${key}"`), `Missing clause row for ${key}`);
  }

  // Entry button reflects gating
  const btnUnlocked = renderFaceToFaceEntryButton(league, 'club-2', 'club-19', 'p-musiala');
  assert.ok(btnUnlocked.includes('data-action="open-face2face"'));
  assert.ok(!btnUnlocked.includes('disabled'));

  // Active bonus tracker panel renders progress bar ("8 / 15 Tore -> +3,0 Mio. EUR")
  league.activeBonusClauses = [
    {
      id: 'c-1',
      type: 'goalBonus',
      label: 'Tor-Bonus',
      unit: 'Tore',
      threshold: 15,
      amountM: 3.0,
      playerId: 'p-musiala',
      playerName: 'Jamal Musiala',
      buyerTeamId: 'club-2',
      buyerTeamName: 'Arsenal',
      sellerTeamId: 'club-19',
      sellerTeamName: 'Bayern München',
      status: 'active',
      currentValue: 8,
    },
  ];
  league.playerStats['p-musiala'] = { goals: 8 };
  const panelHtml = renderActiveBonusClausesPanel(league, 'club-2');
  assert.ok(panelHtml.includes('8 / 15 Tore'));
  assert.ok(panelHtml.includes('3,0 Mio. EUR'));
  assert.ok(panelHtml.includes('f2f-progress-fill'));

  // Verify generated office scene image exists on disk
  const imageFullPath = path.resolve('public/assets/ui/office-negotiation-scene.jpg');
  assert.ok(fs.existsSync(imageFullPath), 'public/assets/ui/office-negotiation-scene.jpg must exist');

  // Verify zero emojis in our src files
  const emojiRegex = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  for (const rel of ['src/face2face-core.mjs', 'src/face2face-view.mjs']) {
    const content = fs.readFileSync(path.resolve(rel), 'utf8');
    assert.equal(emojiRegex.test(content), false, `Emoji found in ${rel}`);
  }

  // Bonus package valuation sanity check
  const summary = calculateBonusPackageSummary(normalizeBonuses({
    goalBonus: { threshold: 15, amountM: 3.0 },
    sellOnClausePct: 15,
  }), { baseFeeM: 50, playerRating: 88, playerPosition: 'ST', marketValueM: 60 });
  assert.equal(summary.totalPotentialPackageM, 53.0);
  assert.ok(summary.effectiveValuationM > 50.0);
});
