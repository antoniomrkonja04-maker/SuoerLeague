import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CLUB_RELATIONSHIP_DEFAULT,
  FACE_TO_FACE_THRESHOLD,
  adjustClubRelationship,
  applyUntouchableBidPenalty,
  getClubRelationship,
  getClubRelationshipPairKey,
  getTeamClubRelationships,
  hasPriorClubInquiry,
  inquireClubAboutPlayer,
  inquirePlayerInterest,
  isPlayerUntouchable,
} from '../src/club-relations-core.mjs';
import {
  createCall,
  evaluateCpuOfferResponse,
  respondToCall,
  submitOffer,
} from '../src/transfer-core.mjs';

function buildClubRelationsLeague() {
  const teams = [
    { id: 'arsenal', name: 'FC Arsenal', managerName: 'Admin', managerType: 'human', budget: 300, tier: 1 },
    { id: 'bayern', name: 'Bayern Muenchen', managerName: 'CPU Bayern', managerType: 'cpu', budget: 280, tier: 1, captainId: 'p-kimmich' },
    { id: 'tier3club', name: 'SV Unterliga', managerName: 'CPU Tier3', managerType: 'cpu', budget: 25, tier: 3 },
  ];

  const picks = [
    // Arsenal (strong buyer)
    { playerId: 'p-saka', playerName: 'Bukayo Saka', position: 'RW', rating: 89, teamId: 'arsenal' },
    { playerId: 'p-ode', playerName: 'Martin Oedegaard', position: 'CM', rating: 88, teamId: 'arsenal' },
    { playerId: 'p-saliba', playerName: 'William Saliba', position: 'CB', rating: 89, teamId: 'arsenal' },
    { playerId: 'p-rice', playerName: 'Declan Rice', position: 'DM', rating: 87, teamId: 'arsenal' },
    { playerId: 'p-raya', playerName: 'David Raya', position: 'GK', rating: 85, teamId: 'arsenal' },
    // Bayern (seller with top-3 stars, captain, regular starters, unhappy player, and reserve/surplus)
    { playerId: 'p-kane', playerName: 'Harry Kane', position: 'ST', rating: 92, teamId: 'bayern', morale: 85, appearances: 20 },
    { playerId: 'p-musiala', playerName: 'Jamal Musiala', position: 'CM', rating: 90, teamId: 'bayern', morale: 82, appearances: 19 },
    { playerId: 'p-olise', playerName: 'Michael Olise', position: 'RW', rating: 87, teamId: 'bayern', morale: 78, appearances: 18 },
    { playerId: 'p-kimmich', playerName: 'Joshua Kimmich', position: 'DM', rating: 86, teamId: 'bayern', morale: 80, appearances: 20, isCaptain: true },
    { playerId: 'p-upamecano', playerName: 'Dayot Upamecano', position: 'CB', rating: 84, teamId: 'bayern', morale: 74, appearances: 17 },
    { playerId: 'p-davies', playerName: 'Alphonso Davies', position: 'LB', rating: 83, teamId: 'bayern', morale: 72, appearances: 16 },
    { playerId: 'p-neuer', playerName: 'Manuel Neuer', position: 'GK', rating: 83, teamId: 'bayern', morale: 75, appearances: 15 },
    { playerId: 'p-gnabry', playerName: 'Serge Gnabry', position: 'LW', rating: 82, teamId: 'bayern', morale: 32, unhappy: true, appearances: 12 },
    { playerId: 'p-reserve-cm', playerName: 'Bayern Reserve CM', position: 'CM', rating: 75, teamId: 'bayern', morale: 62, squadRole: 'reserve', appearances: 2 },
    // Tier 3 club (weak club with stacked RW competition)
    { playerId: 'p-t3-rw1', playerName: 'Tier3 RW 1', position: 'RW', rating: 93, teamId: 'tier3club' },
    { playerId: 'p-t3-rw2', playerName: 'Tier3 RW 2', position: 'RW', rating: 91, teamId: 'tier3club' },
    { playerId: 'p-t3-gk', playerName: 'Tier3 GK', position: 'GK', rating: 64, teamId: 'tier3club' },
    { playerId: 'p-t3-cb', playerName: 'Tier3 CB', position: 'CB', rating: 65, teamId: 'tier3club' },
    { playerId: 'p-t3-st', playerName: 'Tier3 ST', position: 'ST', rating: 66, teamId: 'tier3club' },
  ];

  return {
    name: 'Club Relations Test League',
    season: '2026/27',
    currentDate: '2026-08-10',
    teams,
    draft: { order: teams.map((t) => t.id), picks },
    squads: {
      bayern: {
        captainId: 'p-kimmich',
        starters: {
          gk: 'p-neuer',
          lb: 'p-davies',
          cb1: 'p-upamecano',
          dm: 'p-kimmich',
          cm1: 'p-musiala',
          rw: 'p-olise',
          lw: 'p-gnabry',
          st: 'p-kane',
        },
      },
    },
    clubRelationships: {},
    transferInquiries: [],
    calls: [],
    transfers: [],
  };
}

test('symmetric club relationships clamp 0..100, compute all 5 tiers, and unlock Face-to-Face at >= 65', () => {
  let league = buildClubRelationsLeague();
  const keyAB = getClubRelationshipPairKey('arsenal', 'bayern');
  const keyBA = getClubRelationshipPairKey('bayern', 'arsenal');
  assert.equal(keyAB, keyBA);
  assert.equal(keyAB, 'arsenal__bayern');

  const initial = getClubRelationship(league, 'arsenal', 'bayern');
  assert.equal(initial.score, CLUB_RELATIONSHIP_DEFAULT);
  assert.equal(initial.tier, 'Neutral');
  assert.equal(initial.canFaceToFace, false);
  assert.equal(initial.priceMod, 1.0);
  assert.equal(initial.patienceMod, 0);

  // Raise to 64 -> still Neutral, Face-to-Face locked
  ({ league } = adjustClubRelationship(league, 'arsenal', 'bayern', 14, 'Gutes Vorgespraech'));
  assert.equal(getClubRelationship(league, 'bayern', 'arsenal').score, 64);
  assert.equal(getClubRelationship(league, 'bayern', 'arsenal').canFaceToFace, false);

  // Raise by +1 -> 65 unlocks Face-to-Face & Gut tier (-6% priceMod, +1 patience)
  ({ league } = adjustClubRelationship(league, 'bayern', 'arsenal', 1, 'Freundschaftsspiel'));
  const goodRel = getClubRelationship(league, 'arsenal', 'bayern');
  assert.equal(goodRel.score, FACE_TO_FACE_THRESHOLD);
  assert.equal(goodRel.tier, 'Gut');
  assert.equal(goodRel.canFaceToFace, true);
  assert.equal(goodRel.priceMod, 0.94);
  assert.equal(goodRel.patienceMod, 1);

  // Raise to 100 (clamped) -> Ausgezeichnet (-14% priceMod, +1 patience)
  ({ league } = adjustClubRelationship(league, 'arsenal', 'bayern', 80, 'Partnerklub-Abkommen'));
  const excRel = getClubRelationship(league, 'arsenal', 'bayern');
  assert.equal(excRel.score, 100);
  assert.equal(excRel.tier, 'Ausgezeichnet');
  assert.equal(excRel.canFaceToFace, true);
  assert.equal(excRel.priceMod, 0.86);
  assert.equal(excRel.patienceMod, 1);

  // Drop to 30 -> Angespannt (+15% priceMod, -1 patience)
  ({ league } = adjustClubRelationship(league, 'arsenal', 'bayern', -70, 'Gescheiterter Deal'));
  const tenseRel = getClubRelationship(league, 'arsenal', 'bayern');
  assert.equal(tenseRel.score, 30);
  assert.equal(tenseRel.tier, 'Angespannt');
  assert.equal(tenseRel.canFaceToFace, false);
  assert.equal(tenseRel.priceMod, 1.15);
  assert.equal(tenseRel.patienceMod, -1);

  // Drop below 0 (clamped to 0) -> Verfeindet (+25% priceMod, -1 patience)
  ({ league } = adjustClubRelationship(league, 'arsenal', 'bayern', -50, 'Abwerbe-Skandal'));
  const hostileRel = getClubRelationship(league, 'arsenal', 'bayern');
  assert.equal(hostileRel.score, 0);
  assert.equal(hostileRel.tier, 'Verfeindet');
  assert.equal(hostileRel.canFaceToFace, false);
  assert.equal(hostileRel.priceMod, 1.25);
  assert.equal(hostileRel.patienceMod, -1);
  assert.equal(hostileRel.history.length, 5);

  const list = getTeamClubRelationships(league, 'arsenal');
  assert.equal(list.length, 2);
});

test('isPlayerUntouchable identifies top-3 starters and captain, and bidding without inquiry triggers -18..-25 penalty', () => {
  let league = buildClubRelationsLeague();

  // Top-3 stars & captain are untouchable
  assert.equal(isPlayerUntouchable(league, 'p-kane', 'bayern'), true);
  assert.equal(isPlayerUntouchable(league, 'p-musiala', 'bayern'), true);
  assert.equal(isPlayerUntouchable(league, 'p-olise', 'bayern'), true);
  assert.equal(isPlayerUntouchable(league, 'p-kimmich', 'bayern'), true);

  // Regular #5 starter, unhappy player, and reserve are NOT untouchable
  assert.equal(isPlayerUntouchable(league, 'p-upamecano', 'bayern'), false);
  assert.equal(isPlayerUntouchable(league, 'p-gnabry', 'bayern'), false);
  assert.equal(isPlayerUntouchable(league, 'p-reserve-cm', 'bayern'), false);

  // Submit direct bid on untouchable Harry Kane WITHOUT prior club inquiry
  assert.equal(hasPriorClubInquiry(league, 'arsenal', 'bayern', 'p-kane'), false);
  ({ league } = createCall(league, 'arsenal', 'bayern', { callId: 'call-kane', now: '2026-08-10T10:00:00Z' }));
  ({ league } = respondToCall(league, 'call-kane', 'bayern', 'accept', '2026-08-10T10:01:00Z'));

  const bidRes = submitOffer(league, 'call-kane', 'arsenal', { playerId: 'p-kane', fee: 120 }, '2026-08-10T10:02:00Z');
  assert.equal(bidRes.error, undefined);
  assert.ok(bidRes.relationshipPenalty?.applied, 'Expected untouchable bid penalty without prior inquiry');
  assert.ok(
    bidRes.relationshipPenalty.delta <= -18 && bidRes.relationshipPenalty.delta >= -25,
    `Expected penalty in [-25, -18], got ${bidRes.relationshipPenalty.delta}`,
  );
  const afterScore = getClubRelationship(bidRes.league, 'arsenal', 'bayern').score;
  assert.equal(afterScore, 50 + bidRes.relationshipPenalty.delta);

  // Now inquire first for Musiala, then bid -> NO penalty!
  let league2 = buildClubRelationsLeague();
  const inq = inquireClubAboutPlayer(league2, 'arsenal', 'bayern', 'p-musiala', { currentDate: '2026-08-10' });
  league2 = inq.league;
  assert.equal(hasPriorClubInquiry(league2, 'arsenal', 'bayern', 'p-musiala'), true);
  const noPen = applyUntouchableBidPenalty(league2, 'arsenal', 'bayern', 'p-musiala');
  assert.equal(noPen.applied, false);
  assert.equal(noPen.delta, 0);
  assert.equal(getClubRelationship(noPen.league, 'arsenal', 'bayern').score, 50);
});

test('inquireClubAboutPlayer returns Nein for untouchables, > marketValue normally, and < marketValue for unhappy/unimportant players', () => {
  let league = buildClubRelationsLeague();

  // 1. Untouchable star -> Nein
  const kaneInq = inquireClubAboutPlayer(league, 'arsenal', 'bayern', 'p-kane', { currentDate: '2026-08-10' });
  assert.equal(kaneInq.willing, false);
  assert.equal(kaneInq.answer, 'Nein');
  assert.equal(kaneInq.reason, 'Unverkäuflich / Schlüsselspieler');
  assert.equal(kaneInq.minAskingPrice, null);
  assert.equal(hasPriorClubInquiry(kaneInq.league, 'arsenal', 'bayern', 'p-kane'), true);

  // 2. Normal regular starter (Upamecano) -> Ja, far ABOVE marketValue (1.35x - 1.75x)
  const normalInq = inquireClubAboutPlayer(league, 'arsenal', 'bayern', 'p-upamecano', { currentDate: '2026-08-10' });
  assert.equal(normalInq.willing, true);
  assert.equal(normalInq.answer, 'Ja');
  assert.ok(normalInq.minAskingPrice > normalInq.marketValue, 'Normal asking price must exceed marketValue');
  const normalRatio = normalInq.minAskingPrice / normalInq.marketValue;
  assert.ok(normalRatio >= 1.34 && normalRatio <= 1.76, `Expected 1.35x-1.75x ratio, got ${normalRatio.toFixed(2)}`);

  // High club relationship eases normal asking price (still above market value)
  const { league: friendlyLeague } = adjustClubRelationship(league, 'arsenal', 'bayern', 40, 'Top-Beziehung');
  const friendlyInq = inquireClubAboutPlayer(friendlyLeague, 'arsenal', 'bayern', 'p-upamecano', { currentDate: '2026-08-10' });
  assert.ok(friendlyInq.minAskingPrice < normalInq.minAskingPrice, 'High relationship should ease asking price');
  assert.ok(friendlyInq.minAskingPrice > friendlyInq.marketValue, 'Still above market value for happy regular');

  // 3. Unhappy player (Gnabry, morale 32) -> Ja, BELOW marketValue (0.65x - 0.90x)
  const unhappyInq = inquireClubAboutPlayer(league, 'arsenal', 'bayern', 'p-gnabry', { currentDate: '2026-08-10' });
  assert.equal(unhappyInq.willing, true);
  assert.equal(unhappyInq.answer, 'Ja');
  assert.ok(unhappyInq.minAskingPrice < unhappyInq.marketValue, 'Unhappy player asking price must be BELOW marketValue');
  const unhappyRatio = unhappyInq.minAskingPrice / unhappyInq.marketValue;
  assert.ok(unhappyRatio >= 0.63 && unhappyRatio <= 0.92, `Expected 0.65x-0.90x ratio, got ${unhappyRatio.toFixed(2)}`);

  // 4. Squad-unimportant reserve player -> Ja, BELOW marketValue (0.65x - 0.90x)
  const reserveInq = inquireClubAboutPlayer(league, 'arsenal', 'bayern', 'p-reserve-cm', { currentDate: '2026-08-10' });
  assert.equal(reserveInq.willing, true);
  assert.equal(reserveInq.answer, 'Ja');
  assert.ok(reserveInq.minAskingPrice < reserveInq.marketValue, 'Reserve player asking price must be BELOW marketValue');
});

test('inquirePlayerInterest reflects buyer club strength, unhappiness, and playing time outlook', () => {
  const league = buildClubRelationsLeague();

  // Unhappy player (Gnabry) inquired by strong top club (Arsenal) with open LW spot -> Begeistert / Interessiert
  const eager = inquirePlayerInterest(league, 'arsenal', 'p-gnabry');
  assert.equal(eager.interested, true);
  assert.ok(['Begeistert', 'Interessiert'].includes(eager.level), `Expected positive level, got ${eager.level}`);
  assert.ok(eager.score >= 70, `Expected high interest score, got ${eager.score}`);
  assert.ok(eager.reasons.length >= 2);

  // Happy star (Olise, RW 87) inquired by weak Tier 3 club with 2 stronger RWs -> Kein Interesse / Skeptisch
  const reluctant = inquirePlayerInterest(league, 'tier3club', 'p-olise');
  assert.equal(reluctant.interested, false);
  assert.ok(['Kein Interesse', 'Skeptisch'].includes(reluctant.level), `Expected reluctant level, got ${reluctant.level}`);
  assert.ok(reluctant.score < 50, `Expected low interest score, got ${reluctant.score}`);
});

test('evaluateCpuOfferResponse applies club relationship priceMod and patienceMod cleanly', () => {
  const neutralEval = evaluateCpuOfferResponse({
    playerRating: 85,
    position: 'CM',
    fee: 30,
    sellerRosterCount: 16,
    sellerPositionCount: 2,
    offerRound: 1,
    dateIso: '2026-08-10',
    relationshipScore: 50,
  });

  const excellentEval = evaluateCpuOfferResponse({
    playerRating: 85,
    position: 'CM',
    fee: 30,
    sellerRosterCount: 16,
    sellerPositionCount: 2,
    offerRound: 1,
    dateIso: '2026-08-10',
    relationshipScore: 88,
  });

  const hostileEval = evaluateCpuOfferResponse({
    playerRating: 85,
    position: 'CM',
    fee: 30,
    sellerRosterCount: 16,
    sellerPositionCount: 2,
    offerRound: 1,
    dateIso: '2026-08-10',
    relationshipScore: 15,
  });

  assert.ok(excellentEval.askingPrice < neutralEval.askingPrice, 'Excellent relationship must lower askingPrice');
  assert.ok(hostileEval.askingPrice > neutralEval.askingPrice, 'Hostile relationship must raise askingPrice');
  assert.equal(excellentEval.maxPatience, neutralEval.maxPatience + 1, 'Excellent relationship adds +1 patience');
  assert.equal(hostileEval.maxPatience, neutralEval.maxPatience - 1, 'Hostile relationship lowers patience by -1');
});
