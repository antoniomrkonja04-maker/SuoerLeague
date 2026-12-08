import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { seedTeams } from '../src/teams.mjs';
import { autoDraftAllPicks } from '../src/league-core.mjs';
import { buildSchedule, ensureCalendar, simulateThroughDate } from '../src/calendar-core.mjs';
import { compactLeagueForStorage } from '../src/state-storage.mjs';
import {
  isTransferWindowOpen,
  rankTeamsFromResults,
} from '../src/transfer-core.mjs';
import * as face2faceCore from '../src/face2face-core.mjs';
import * as mailFinanceAgent from '../src/mail-finance-agent.mjs';
import * as transferCore from '../src/transfer-core.mjs';
import { getClubRelationship } from '../src/club-relations-core.mjs';
import {
  ensureGameSession,
  getPlayerDynamics,
  getUnreadInboxCount,
  handleInboxAction,
  processNextDaySync,
  queuePendingAction,
} from '../src/multiplayer-sync-core.mjs';
import {
  applyLiveMatchToLeague,
  createLiveMatchSession,
  finishLiveMatchInstantly,
} from '../src/live-match-engine.mjs';
import {
  ensureTeamSocialGroups,
  getTeamCohesionSummary,
} from '../src/social-groups-core.mjs';
import { createScoutingAssignment } from '../src/scouting-talent-core.mjs';
import { ensureLeagueScoutsInitialized } from '../src/scouts-core.mjs';
import {
  ensureLeagueTiers,
  transferLowerTierPlayerToTier1,
} from '../src/tiers-core.mjs';
import { advanceToNextSeason } from '../src/season-progression-core.mjs';
import {
  confirmLobbyResult,
  createMatchLobby,
  joinMatchLobbyByCode,
  startLobbyMatch,
  submitLobbyResult,
  toggleLobbyReady,
} from '../src/match-lobby-core.mjs';
import {
  buildFifa16ModPackage,
  resolveFifa16TeamId,
} from '../src/fifa16-export-core.mjs';
import { completeSeasonForRollover } from './helpers/complete-season-for-rollover.mjs';

const REPO_ROOT = process.cwd();
const EMOJI_RE = /[\p{Extended_Pictographic}]/u;

function buildSquadPicks(team, count = 18, baseRating = 82) {
  const positions = [
    'GK', 'LB', 'CB', 'CB', 'RB', 'DM', 'CM', 'CM', 'LW', 'RW', 'ST',
    'GK', 'CB', 'RB', 'DM', 'CM', 'LW', 'ST', 'CB', 'CM',
  ];
  const nationalities = ['Deutschland', 'Spanien', 'England', 'Frankreich', 'Brasilien', 'Italien'];
  const players = [];
  const picks = [];
  const contracts = {};
  const starters = {};
  const starterSlots = ['GK', 'LB', 'CB1', 'CB2', 'RB', 'DM', 'CM1', 'CM2', 'LW', 'RW', 'ST'];

  for (let i = 0; i < count; i += 1) {
    const pid = `${team.id}-p${i + 1}`;
    const pos = positions[i % positions.length];
    const rating = Math.min(92, Math.max(72, baseRating - Math.floor(i / 4)));
    const age = 20 + (i % 10);
    const nationality = nationalities[i % nationalities.length];
    const name = `${team.name} Player ${i + 1}`;

    players.push({
      id: pid,
      name,
      club: team.name,
      position: pos,
      rating,
      baseRating: rating,
      potential: Math.min(95, rating + 3),
      age,
      baseAge: age,
      nationality,
    });

    picks.push({
      playerId: pid,
      playerName: name,
      position: pos,
      rating,
      age,
      nationality,
      teamId: team.id,
      teamName: team.name,
      managerName: team.managerName,
      number: i + 1,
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
      marketValue: 40,
      promisedRole: i < 4 ? 'Schlüsselspieler' : i < 11 ? 'Wichtig' : 'Rotation',
    };

    if (i < 11) {
      starters[starterSlots[i]] = pid;
    }
  }

  return {
    players,
    picks,
    contracts,
    squad: {
      formation: '4-3-3',
      tactic: 'gegenpressing',
      starters,
    },
  };
}

function buildCompact4ClubLeague({ currentDate = '2026-08-12' } = {}) {
  const teams = [
    { id: 'club-real', name: 'Real Madrid', country: 'esp', league: 'Spanien', managerName: 'Admin', managerType: 'human', budget: 220, freeWageBudget: 45, prestige: 94, tier: 1 },
    { id: 'club-bayern', name: 'FC Bayern München', country: 'ger', league: 'Deutschland', managerName: 'Max', managerType: 'human', budget: 200, freeWageBudget: 40, prestige: 91, tier: 1 },
    { id: 'club-barca', name: 'FC Barcelona', country: 'esp', league: 'Spanien', managerName: 'Lukas', managerType: 'human', budget: 190, freeWageBudget: 38, prestige: 90, tier: 1 },
    { id: 'club-city', name: 'Manchester City', country: 'eng', league: 'England', managerName: 'CPU City', managerType: 'cpu', budget: 240, freeWageBudget: 50, prestige: 92, tier: 1 },
  ];

  const players = [];
  const picks = [];
  const contracts = {};
  const squads = {};

  for (const team of teams) {
    const built = buildSquadPicks(team, 18, 84);
    players.push(...built.players);
    picks.push(...built.picks);
    Object.assign(contracts, built.contracts);
    squads[team.id] = built.squad;
  }

  let league = {
    id: 'w8-league',
    name: 'Wave 8 QA League',
    season: '2026/27',
    currentDate,
    adminName: 'Admin',
    adminTeamId: 'club-real',
    teams,
    draft: {
      order: teams.map((t) => t.id),
      picks,
      completed: true,
    },
    contracts,
    squads,
    schedule: [
      { id: 'w8-r1-1', round: 1, date: '2026-08-05', homeId: 'club-real', awayId: 'club-city', status: 'scheduled' },
      { id: 'w8-r1-2', round: 1, date: '2026-08-05', homeId: 'club-bayern', awayId: 'club-barca', status: 'scheduled' },
      { id: 'w8-r2-1', round: 2, date: '2026-08-09', homeId: 'club-real', awayId: 'club-bayern', status: 'scheduled' },
      { id: 'w8-r2-2', round: 2, date: '2026-08-09', homeId: 'club-barca', awayId: 'club-city', status: 'scheduled' },
    ],
    matchHistory: [],
    playerStats: {},
    clubRelationships: {},
    mailItems: [],
    inboxMessages: [],
    openBids: [],
    calls: [],
    transfers: [],
    faceToFaceSessions: [],
    injuries: [],
    news: [],
  };

  const ensuredCal = ensureCalendar(league);
  if (ensuredCal?.league) league = ensuredCal.league;
  const ensuredSession = ensureGameSession(league);
  if (ensuredSession?.league) league = ensuredSession.league;
  return { league, players };
}

test('Wave 8: Free 1v1 Friendly never alters rankTeamsFromResults even after compactLeagueForStorage round-trip', () => {
  const { league } = buildCompact4ClubLeague({ currentDate: '2026-08-12' });

  // 1. Direct matchHistory friendly entries + storage round-trip
  league.matchHistory.push(
    {
      matchId: 'friendly-1',
      type: 'online-friendly',
      isFriendly: true,
      date: '2026-08-12',
      homeId: 'club-real',
      awayId: 'club-barca',
      homeScore: 4,
      awayScore: 1,
    },
    {
      matchId: 'friendly-2',
      type: 'online-friendly',
      date: '2026-08-12',
      homeId: 'club-bayern',
      awayId: 'club-city',
      homeScore: 2,
      awayScore: 0,
    },
  );

  const tableBeforeCompact = rankTeamsFromResults(league.teams, league.matchHistory);
  for (const row of tableBeforeCompact) {
    assert.equal(row.played, 0, `Friendly must not count as played for ${row.teamId}`);
    assert.equal(row.points, 0, `Friendly must not award league points for ${row.teamId}`);
  }

  const compacted = compactLeagueForStorage(league);
  const keptEntry = compacted.matchHistory.find((m) => m.matchId === 'friendly-1');
  assert.ok(keptEntry, 'Compacted matchHistory should keep friendly entry');
  assert.equal(keptEntry.type, 'online-friendly', 'compactLeagueForStorage must preserve entry.type');

  const tableAfterCompact = rankTeamsFromResults(compacted.teams, compacted.matchHistory);
  for (const row of tableAfterCompact) {
    assert.equal(row.played, 0, `Compacted friendly must not pollute standings for ${row.teamId}`);
    assert.equal(row.points, 0, `Compacted friendly must not award points for ${row.teamId}`);
  }

  // 2. End-to-end Free 1v1 Lobby completion -> rankTeamsFromResults untouched
  let lobbyLeague = buildCompact4ClubLeague({ currentDate: '2026-08-12' }).league;
  const created = createMatchLobby(lobbyLeague, {
    homeTeamId: 'club-real',
    awayTeamId: 'club-barca',
    creatorTeamId: 'club-real',
    creatorManagerName: 'Admin',
  });
  assert.equal(created.error, undefined);
  lobbyLeague = created.league;
  const joined = joinMatchLobbyByCode(lobbyLeague, created.lobby.code, {
    teamId: 'club-barca',
    managerName: 'Lukas',
  });
  assert.equal(joined.error, undefined);
  lobbyLeague = joined.league;
  lobbyLeague = toggleLobbyReady(lobbyLeague, created.lobby.id, 'club-real', true).league;
  lobbyLeague = toggleLobbyReady(lobbyLeague, created.lobby.id, 'club-barca', true).league;
  lobbyLeague = startLobbyMatch(lobbyLeague, created.lobby.id, 'club-real').league;
  lobbyLeague = submitLobbyResult(lobbyLeague, created.lobby.id, 'club-real', { homeScore: 3, awayScore: 2 }).league;
  const confirmed = confirmLobbyResult(lobbyLeague, created.lobby.id, 'club-barca');
  assert.equal(confirmed.error, undefined);

  const compactedLobbyLeague = compactLeagueForStorage(confirmed.league);
  const standingsAfterFriendlyLobby = rankTeamsFromResults(compactedLobbyLeague.teams, compactedLobbyLeague.matchHistory);
  for (const row of standingsAfterFriendlyLobby) {
    assert.equal(row.played, 0, `Completed online-friendly lobby must not count in standings (${row.teamId})`);
    assert.equal(row.points, 0);
  }
});

test('Wave 8: Closed transfer window blocks Face-to-Face, Sync TRANSFER_BID, Mail offers, Agent signature, and Lower-Tier transfers', () => {
  const { league: baseLeague, players } = buildCompact4ClubLeague({ currentDate: '2026-10-15' });
  let league = ensureLeagueTiers(baseLeague).league;
  league.currentDate = '2026-10-15';
  league.clubRelationships['club-city__club-real'] = { score: 80 };

  assert.equal(isTransferWindowOpen(league), false, 'October 15 must be outside open transfer windows');

  // 1. Face-to-Face blocked
  const f2f = face2faceCore.createFaceToFaceSession(league, {
    buyerTeamId: 'club-real',
    sellerTeamId: 'club-city',
    playerId: 'club-city-p11',
  });
  assert.ok(f2f.error, 'Face-to-Face must be blocked when transfer window is closed');

  // 2. Sync TRANSFER_BID blocked
  const syncBid = queuePendingAction(league, 'club-real', 'TRANSFER_BID', {
    playerId: 'club-city-p11',
    targetTeamId: 'club-city',
    fee: 45,
    promisedRole: 'Schlüsselspieler',
  });
  assert.ok(syncBid.error, 'Sync TRANSFER_BID must be blocked when transfer window is closed');

  // 3. Mail offer blocked
  const mailOffer = mailFinanceAgent.sendMailTransferOffer(league, {
    fromTeamId: 'club-real',
    playerId: 'club-city-p11',
    fee: 45,
    players,
  });
  assert.ok(mailOffer.error, 'Mail transfer offer must be blocked when transfer window is closed');

  // 4. Agent signature blocked when window closed
  const agentSessionRes = mailFinanceAgent.createAgentNegotiationSession(league, {
    buyerTeamId: 'club-real',
    sellerTeamId: 'club-city',
    playerId: 'club-city-p11',
    agreedFee: 45,
    players,
  });
  if (!agentSessionRes.error && agentSessionRes.session) {
    const l2 = agentSessionRes.league;
    const contractRes = mailFinanceAgent.submitAgentContractOffer(l2, agentSessionRes.session.id, {
      salary: 7,
      years: 4,
      role: 'key',
      releaseClause: 80,
    });
    const l3 = contractRes.league || l2;
    const finalized = mailFinanceAgent.finalizeAgentDealWithSignature(l3, agentSessionRes.session.id, 'club-real', {
      signatureDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      players,
    });
    assert.ok(finalized.error || finalized.ok === false, 'Agent signature finalization must be blocked when window is closed');
  }

  // 5. Lower-Tier transfer blocked when window closed
  const tier2Team = league.lowerTiers.tiers['tier-2'].teams[0];
  const tier2Player = league.lowerTiers.tiers['tier-2'].rosters[tier2Team.id][0];
  const ltRes = transferLowerTierPlayerToTier1(league, tier2Player.id, 'club-real', 10);
  assert.ok(ltRes.error, 'Lower-tier transfer must be blocked when transfer window is closed');
  assert.match(ltRes.error, /Transferfenster/i);
});

test('Wave 8: Money-printer exploit blocked in finalizeAgentDealWithSignature when budget is insufficient', () => {
  const { league, players } = buildCompact4ClubLeague({ currentDate: '2026-08-12' });
  const buyer = league.teams.find((t) => t.id === 'club-real');
  const seller = league.teams.find((t) => t.id === 'club-city');
  buyer.budget = 10;
  const sellerBudgetBefore = seller.budget;

  const created = mailFinanceAgent.createAgentNegotiationSession(league, {
    buyerTeamId: 'club-real',
    sellerTeamId: 'club-city',
    playerId: 'club-city-p11',
    agreedFee: 60,
    players,
  });
  assert.equal(created.error, undefined);
  let next = created.league;

  const submitted = mailFinanceAgent.submitAgentContractOffer(next, created.session.id, {
    salary: 8,
    years: 4,
    role: 'key',
    releaseClause: 95,
  });
  next = submitted.league || next;
  // Ensure session is accepted/ready for signature to specifically test the finalization guard
  const sess = (next.agentNegotiations || []).find((s) => s.id === created.session.id);
  if (sess && sess.status !== 'agreed') {
    sess.status = 'agreed';
    sess.agreedContract = { salary: 8, years: 4, role: 'key', releaseClause: 95, signingBonus: 2 };
  }

  const finalized = mailFinanceAgent.finalizeAgentDealWithSignature(next, created.session.id, 'club-real', {
    signatureDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
    players,
  });
  assert.ok(finalized.ok === false || Boolean(finalized.error), 'Must reject signing when buyer budget < agreed fee');
  const outLeague = finalized.league || next;
  assert.equal(outLeague.teams.find((t) => t.id === 'club-real').budget, 10, 'Buyer budget must remain 10 (not clamped to 0)');
  assert.equal(outLeague.teams.find((t) => t.id === 'club-city').budget, sellerBudgetBefore, 'Seller must not receive phantom funds');
  const pick = outLeague.draft.picks.find((p) => p.playerId === 'club-city-p11');
  assert.equal(pick.teamId, 'club-city', 'Player must stay at selling club when buyer cannot afford deal');
});

test('Wave 8: Face-to-Face completion creates contract, updates clubRelationships, pushes inboxMessages, and cancels competing bids/mails', () => {
  const { league: initLeague } = buildCompact4ClubLeague({ currentDate: '2026-08-12' });
  let league = initLeague;
  league.clubRelationships['club-city__club-real'] = { score: 70 };
  delete league.contracts['club-city-p11'];

  // Seed competing openBid & mailItem from rival club-bayern for the same player
  league.openBids.push({
    id: 'bid-competing-1',
    playerId: 'club-city-p11',
    buyerTeamId: 'club-bayern',
    sellerTeamId: 'club-city',
    fee: 44,
    status: 'OPEN',
  });
  league.mailItems.push({
    id: 'mail-competing-1',
    type: 'transfer-offer',
    playerId: 'club-city-p11',
    buyerTeamId: 'club-bayern',
    sellerTeamId: 'club-city',
    fee: 44,
    status: 'pending',
  });

  // Verify H2H F2F TTL is 24h and pushes inbox invite
  assert.equal(face2faceCore.FACE2FACE_CONSENT_TTL_MS, 24 * 60 * 60 * 1000, 'H2H F2F consent TTL must be 24 hours');
  const h2hInvite = face2faceCore.createFaceToFaceSession(league, {
    buyerTeamId: 'club-real',
    sellerTeamId: 'club-bayern',
    playerId: 'club-bayern-p11',
    now: Date.now(),
  });
  assert.equal(h2hInvite.error, undefined);
  const inviteMsg = (h2hInvite.league.inboxMessages || []).find(
    (m) => m.recipientTeamId === 'club-bayern' && (m.f2fSessionId === h2hInvite.session.id || (m.actions || []).includes('ACCEPT_F2F_INVITE'))
  );
  assert.ok(inviteMsg, 'H2H F2F invite must create an actionable inbox message for the target human manager');

  // Now complete CPU Face-to-Face deal cleanly
  const created = face2faceCore.createFaceToFaceSession(league, {
    buyerTeamId: 'club-real',
    sellerTeamId: 'club-city',
    playerId: 'club-city-p11',
  });
  assert.equal(created.error, undefined);
  league = created.league;

  const offered = face2faceCore.submitFaceToFaceOffer(league, created.session.id, 'club-real', {
    baseFeeM: 85,
    bonuses: [],
  });
  assert.equal(offered.error, undefined);
  league = offered.league;

  const sessAfter = league.faceToFaceSessions.find((s) => s.id === created.session.id);
  if (sessAfter && sessAfter.status !== 'accepted' && sessAfter.status !== 'completed') {
    const accepted = face2faceCore.acceptFaceToFaceOffer(league, created.session.id, 'club-real');
    assert.equal(accepted.error, undefined);
    league = accepted.league;
  }

  // Player transferred
  const movedPick = league.draft.picks.find((p) => p.playerId === 'club-city-p11');
  assert.equal(movedPick.teamId, 'club-real', 'Face-to-Face completion must move player to buyer');

  // Contract created
  const contract = league.contracts['club-city-p11'];
  assert.ok(contract, 'Face-to-Face completion must create league.contracts[playerId]');
  assert.equal(contract.teamId, 'club-real');
  assert.ok(Number(contract.salary) > 0, 'Created contract must include positive salary');

  // Club relationship updated (+3 -> >= 73)
  const relAfter = getClubRelationship(league, 'club-real', 'club-city');
  const relScore = typeof relAfter === 'number' ? relAfter : relAfter?.score;
  assert.ok(relScore >= 73, `Expected club relationship >= 73 after F2F deal, got ${relScore}`);

  // Inbox summary pushed for buyer
  const f2fInbox = (league.inboxMessages || []).find(
    (m) => m.recipientTeamId === 'club-real' && m.category === 'TRANSFER'
  );
  assert.ok(f2fInbox, 'Face-to-Face completion must push a TRANSFER summary into league.inboxMessages');

  // Competing bids and mails cancelled/outbid
  const compBid = league.openBids.find((b) => b.id === 'bid-competing-1');
  assert.notEqual(compBid.status, 'OPEN', 'Competing openBid must be cancelled/OUTBID');
  const compMail = league.mailItems.find((m) => m.id === 'mail-competing-1');
  assert.notEqual(compMail.status, 'pending', 'Competing mailItem must be cancelled/OUTBID');
});

test('Wave 8: Multi-day Mail offers mirror into league.inboxMessages and escalate cleanly into Face-to-Face', () => {
  const { league: initLeague, players } = buildCompact4ClubLeague({ currentDate: '2026-08-12' });
  let league = initLeague;
  league.clubRelationships['club-city__club-real'] = { score: 72 };

  const sent = mailFinanceAgent.sendMailTransferOffer(league, {
    fromTeamId: 'club-real',
    playerId: 'club-city-p10',
    fee: 48,
    players,
  });
  assert.equal(sent.error, undefined);
  league = sent.league;

  const mailItem = sent.mailItem || league.mailItems.find((m) => m.playerId === 'club-city-p10');
  assert.ok(mailItem, 'sendMailTransferOffer must create a mailItem');

  const mirroredInbox = (league.inboxMessages || []).find(
    (m) => m.mailItemId === mailItem.id || (m.recipientTeamId === 'club-real' && m.category === 'TRANSFER')
  );
  assert.ok(mirroredInbox, 'Multi-day mail offer must mirror into league.inboxMessages');

  assert.equal(typeof face2faceCore.escalateMailDealToFaceToFace, 'function', 'escalateMailDealToFaceToFace must be exported');
  const escalated = face2faceCore.escalateMailDealToFaceToFace(league, mailItem.id, 'club-real', { now: Date.now() });
  assert.equal(escalated.error, undefined, `Escalation failed: ${escalated.error}`);
  assert.ok(escalated.session, 'Escalating mail deal must return an active Face-to-Face session');
  assert.equal(escalated.session.playerId, 'club-city-p10');
  assert.equal(escalated.session.buyerTeamId, 'club-real');
  assert.equal(escalated.session.sellerTeamId, 'club-city');
});

test('Wave 8: Release Clause, Player+Cash Swap, and Loan deals work end-to-end', () => {
  const { league: baseLeague, players } = buildCompact4ClubLeague({ currentDate: '2026-08-12' });

  // 1. Release Clause
  assert.equal(typeof transferCore.triggerReleaseClause, 'function', 'triggerReleaseClause must be exported from transfer-core.mjs');
  let rcLeague = structuredClone(baseLeague);
  rcLeague.clubRelationships['club-bayern__club-real'] = { score: 60 };
  rcLeague.contracts['club-bayern-p10'].releaseClause = 50;
  const rcRes = transferCore.triggerReleaseClause(rcLeague, {
    buyerTeamId: 'club-real',
    playerId: 'club-bayern-p10',
    now: Date.now(),
  });
  assert.equal(rcRes.error, undefined, `Release clause failed: ${rcRes.error}`);
  rcLeague = rcRes.league;
  const relAfterRc = getClubRelationship(rcLeague, 'club-real', 'club-bayern');
  const relRcScore = typeof relAfterRc === 'number' ? relAfterRc : relAfterRc?.score;
  assert.ok(relRcScore <= 56, `Triggering release clause should apply -4 club relation penalty, got ${relRcScore}`);
  const sellerNotif = (rcLeague.inboxMessages || []).find((m) => m.recipientTeamId === 'club-bayern' && m.category === 'TRANSFER');
  assert.ok(sellerNotif, 'Triggering release clause must notify seller in league.inboxMessages');

  // 2. Player + Cash Swap via Face-to-Face
  let swapLeague = structuredClone(baseLeague);
  swapLeague.clubRelationships['club-city__club-real'] = { score: 75 };
  const swapSession = face2faceCore.createFaceToFaceSession(swapLeague, {
    buyerTeamId: 'club-real',
    sellerTeamId: 'club-city',
    playerId: 'club-city-p9',
    swapPlayerId: 'club-real-p14',
  });
  assert.equal(swapSession.error, undefined, `Swap F2F create failed: ${swapSession.error}`);
  swapLeague = swapSession.league;
  const swapOffer = face2faceCore.submitFaceToFaceOffer(swapLeague, swapSession.session.id, 'club-real', {
    baseFeeM: 65,
    swapPlayerId: 'club-real-p14',
    bonuses: [],
  });
  assert.equal(swapOffer.error, undefined, `Swap F2F offer failed: ${swapOffer.error}`);
  swapLeague = swapOffer.league;
  const sCheck = swapLeague.faceToFaceSessions.find((s) => s.id === swapSession.session.id);
  if (sCheck && sCheck.status !== 'accepted' && sCheck.status !== 'completed') {
    const acc = face2faceCore.acceptFaceToFaceOffer(swapLeague, swapSession.session.id, 'club-real');
    assert.equal(acc.error, undefined);
    swapLeague = acc.league;
  }
  assert.equal(swapLeague.draft.picks.find((p) => p.playerId === 'club-city-p9').teamId, 'club-real', 'Target player must move to buyer');
  assert.equal(swapLeague.draft.picks.find((p) => p.playerId === 'club-real-p14').teamId, 'club-city', 'Swap player must move to seller');

  // 3. Loan deal
  assert.equal(typeof transferCore.createLoanTransfer, 'function', 'createLoanTransfer must be exported from transfer-core.mjs');
  let loanLeague = structuredClone(baseLeague);
  const loanRes = transferCore.createLoanTransfer(loanLeague, {
    borrowerTeamId: 'club-real',
    playerId: 'club-city-p15',
    loanFee: 4,
    optionToBuyFee: 28,
    wageSharePct: 70,
    now: Date.now(),
  });
  assert.equal(loanRes.error, undefined, `Loan transfer failed: ${loanRes.error}`);
  loanLeague = loanRes.league;
  const loanedPick = loanLeague.draft.picks.find((p) => p.playerId === 'club-city-p15');
  assert.equal(loanedPick.teamId, 'club-real', 'Loaned player must play for borrower');
  assert.equal(loanedPick.onLoanFromTeamId, 'club-city', 'Loaned player must record onLoanFromTeamId');
  assert.equal(Number(loanedPick.loanOptionFee), 28, 'Loan option fee must be stored');
  assert.ok(players.length > 0);
});

test('Wave 8: Morale/benchStreak does not tick on non-matchdays, simulateThroughDate syncs session/dynamics/scouting, and getUnreadInboxCount has 0 phantom mismatch', () => {
  const { league: initLeague, players } = buildCompact4ClubLeague({ currentDate: '2026-08-01' });
  let league = initLeague;

  // Find a date where club-real has NO fixture
  const scheduledDates = new Set(
    league.schedule.filter((f) => f.homeId === 'club-real' || f.awayId === 'club-real').map((f) => f.date)
  );
  let nonMatchDate = '2026-08-02';
  for (let d = 2; d <= 20; d += 1) {
    const candidate = `2026-08-${String(d).padStart(2, '0')}`;
    if (!scheduledDates.has(candidate)) {
      nonMatchDate = candidate;
      break;
    }
  }

  league.currentDate = nonMatchDate;
  league.gameSession.currentDate = nonMatchDate;
  // Seed a benched player (p15 is not in starters) with known morale & benchStreak
  const benchedId = 'club-real-p15';
  league.playerDynamics = {
    [benchedId]: {
      playerId: benchedId,
      teamId: 'club-real',
      morale: 76,
      gmTrust: 74,
      promisedRole: 'Wichtig',
      benchStreak: 0,
      minutesPlayed: 0,
      appearances: 0,
      joinedAtDate: '2026-07-01',
    },
  };

  const syncRes = processNextDaySync(league, { force: true, playerPool: players });
  assert.equal(syncRes.error, undefined);
  const dynAfterNonMatch = getPlayerDynamics(syncRes.league, benchedId);
  assert.equal(dynAfterNonMatch.benchStreak || 0, 0, 'benchStreak must NOT increment on a non-matchday');
  assert.ok(dynAfterNonMatch.morale >= 76, `Playtime morale must NOT drop on non-matchday (got ${dynAfterNonMatch.morale})`);

  // Test simulateThroughDate syncing gameSession.currentDate + playerDynamics.minutesPlayed + scouting
  let simLeague = buildCompact4ClubLeague({ currentDate: '2026-08-01' }).league;
  simLeague = ensureLeagueScoutsInitialized(simLeague).league || simLeague;
  const createdScout = createScoutingAssignment(simLeague, 'club-real', {
    regionId: 'dach',
    positionFilter: 'ST',
  });
  if (!createdScout.error && createdScout.league) {
    simLeague = createdScout.league;
  }

  // Pick a target date strictly past the first scheduled matchday
  const firstMatchDate = [...simLeague.schedule].sort((a, b) => a.date.localeCompare(b.date))[0].date;
  const targetDate = firstMatchDate <= '2026-08-04' ? '2026-08-06' : firstMatchDate;
  const simOut = simulateThroughDate(simLeague, targetDate, { isHost: true, playerPool: players });
  assert.equal(simOut.error, undefined);
  assert.equal(simOut.league.gameSession.currentDate, simOut.league.currentDate, 'simulateThroughDate must sync gameSession.currentDate');

  const playedStarterDyn = getPlayerDynamics(simOut.league, 'club-real-p1');
  assert.ok((playedStarterDyn?.minutesPlayed || 0) > 0, 'simulateThroughDate must sync playerDynamics.minutesPlayed for starters');

  if (simOut.league.scoutingAssignments?.length) {
    const assignment = simOut.league.scoutingAssignments[0];
    assert.ok((assignment.progressPct || assignment.progress || assignment.daysElapsed || 0) > 0, 'simulateThroughDate must advance scouting assignments');
  }

  // Verify getUnreadInboxCount ignores unread mailItems and matches inboxMessages ONLY
  const badgeLeague = buildCompact4ClubLeague({ currentDate: '2026-08-12' }).league;
  badgeLeague.inboxMessages = [
    { id: 'i1', recipientTeamId: 'club-real', category: 'TRANSFER', isRead: false, subject: 'A' },
    { id: 'i2', recipientTeamId: 'club-real', category: 'DAILY_RECAP', isRead: true, subject: 'B' },
    { id: 'i3', recipientTeamId: 'club-bayern', category: 'TRANSFER', isRead: false, subject: 'C' },
  ];
  badgeLeague.mailItems = [
    { id: 'm1', buyerTeamId: 'club-real', sellerTeamId: 'club-city', read: false, unread: true, status: 'pending' },
    { id: 'm2', buyerTeamId: 'club-real', sellerTeamId: 'club-city', read: false, unread: true, status: 'pending' },
    { id: 'm3', buyerTeamId: 'club-real', sellerTeamId: 'club-city', read: false, unread: true, status: 'pending' },
  ];
  assert.equal(getUnreadInboxCount(badgeLeague, 'club-real'), 1, 'getUnreadInboxCount must count ONLY unread league.inboxMessages (0 phantom mailItems badge)');
});

test('Wave 8: Live Match Engine respects exact starting XI (GK never field player), respects injuries, applies tacticalMatchMultiplier, and records 22-player stats + matchXp', () => {
  let { league } = buildCompact4ClubLeague({ currentDate: '2026-08-15' });
  league = ensureTeamSocialGroups(league, 'club-real').league;
  league = ensureTeamSocialGroups(league, 'club-bayern').league;

  // Verify fresh Snake-Draft cohesion is calibrated (~55-62, NOT ~30 shattered)
  const cohesion = getTeamCohesionSummary(league, 'club-real');
  assert.ok(cohesion.cohesionScore >= 50, `Fresh draft cohesion should be >= 50, got ${cohesion.cohesionScore}`);
  assert.ok(Number.isFinite(cohesion.tacticalMatchMultiplier), 'Cohesion summary must expose tacticalMatchMultiplier');

  // Injure starting striker club-real-p11 on match date
  league.injuries = [
    {
      id: 'inj-1',
      playerId: 'club-real-p11',
      teamId: 'club-real',
      type: 'Bänderdehnung',
      startDate: '2026-08-10',
      returnDate: '2026-08-25',
    },
  ];

  const fixture = {
    id: 'fix-w8-live',
    round: 1,
    date: '2026-08-15',
    homeId: 'club-real',
    awayId: 'club-bayern',
    status: 'scheduled',
  };
  league.schedule.push(fixture);

  const session = createLiveMatchSession(league, fixture, { seedSuffix: 'w8-live' });
  assert.equal(session.home.starters.length, 11);
  assert.equal(session.away.starters.length, 11);

  // GK slot MUST be the configured GK (club-real-p1 / club-bayern-p1), NEVER a field player
  const homeGk = session.home.starters.find((p) => p.role === 'GK' || p.slot === 'GK') || session.home.starters[0];
  const awayGk = session.away.starters.find((p) => p.role === 'GK' || p.slot === 'GK') || session.away.starters[0];
  assert.equal(homeGk.id, 'club-real-p1', `Home GK must be configured GK club-real-p1, got ${homeGk.id} (${homeGk.position})`);
  assert.equal(awayGk.id, 'club-bayern-p1', `Away GK must be configured GK club-bayern-p1, got ${awayGk.id} (${awayGk.position})`);

  // Injured player club-real-p11 MUST NOT start
  const injuredStarter = session.home.starters.find((p) => p.id === 'club-real-p11');
  assert.equal(injuredStarter, undefined, 'Actively injured player must be excluded from live match starting XI');

  // Verify tacticalMatchMultiplier is recorded/applied on session
  assert.ok(
    Number.isFinite(session.home.tacticalMatchMultiplier) || Number.isFinite(session.home.cohesionMultiplier) || session.home.tacticalMultiplier !== undefined,
    'Live match session must integrate tacticalMatchMultiplier from social groups'
  );

  // Finish & apply -> all 22 starters recorded in league.playerStats, playerMatchStats (matchXp), and playerDynamics
  finishLiveMatchInstantly(session);
  const applied = applyLiveMatchToLeague(league, session);
  assert.equal(applied.error, undefined);
  const recordedIds = Object.keys(applied.league.playerStats || {}).filter(
    (pid) => (applied.league.playerStats[pid]?.matches || 0) >= 1
  );
  assert.ok(recordedIds.length >= 22, `Expected at least 22 players recorded in playerStats, got ${recordedIds.length}`);
  const samplePid = session.home.starters[0].id;
  const sampleMatchStat = applied.league.playerMatchStats?.[samplePid];
  assert.ok(sampleMatchStat && (sampleMatchStat.appearances || 0) >= 1, 'Recorded starter must exist in playerMatchStats');
  assert.ok(Number.isFinite(sampleMatchStat.matchXp) && sampleMatchStat.matchXp > 0, 'Recorded starter must have positive matchXp');
  const sampleDyn = applied.league.playerDynamics?.[samplePid];
  assert.ok((sampleDyn?.minutesPlayed || 0) > 0, 'Recorded starter must have minutesPlayed > 0 in playerDynamics');
});

test('Wave 8: handleCoreGroupConflict triggers when a core group player is transfer-listed', () => {
  let { league } = buildCompact4ClubLeague({ currentDate: '2026-08-12' });
  league = ensureTeamSocialGroups(league, 'club-real').league;

  // Find a core player in club-real
  const sg = league.socialGroups['club-real'];
  const coreEntry = Object.values(sg.members || sg.players || {}).find((m) => m.group === 'core' || m.tier === 'core');
  const corePlayerId = coreEntry?.playerId || 'club-real-p1';
  if (!coreEntry && sg.members?.[corePlayerId]) {
    sg.members[corePlayerId].group = 'core';
  }
  const conflictsBefore = (sg.recentConflicts || []).length;

  league.inboxMessages.push({
    id: 'msg-morale-core-1',
    category: 'MORALE',
    recipientTeamId: 'club-real',
    isRead: false,
    resolved: false,
    actions: ['PROMISE_PLAYTIME', 'TRANSFER_LIST'],
    meta: { playerId: corePlayerId },
  });

  const listed = handleInboxAction(league, 'msg-morale-core-1', 'club-real', 'TRANSFER_LIST', {}, { now: Date.now() });
  assert.equal(listed.error, undefined, `TRANSFER_LIST failed: ${listed.error}`);

  const sgAfter = listed.league.socialGroups['club-real'];
  const conflictsAfter = (sgAfter.recentConflicts || []).length;
  assert.ok(conflictsAfter > conflictsBefore, `Expected handleCoreGroupConflict to record a conflict when transfer-listing core player ${corePlayerId}`);
});

test('Wave 8: Season 1 -> Season 2 rollover resets playerDynamics, ages customPlayers, preserves Tier-2 age, prunes stale state, returns loans, and creates ZERO Tier-2 clones', () => {
  const teams = seedTeams.map((t, idx) => ({
    ...t,
    managerType: idx < 2 ? 'human' : 'cpu',
    managerName: idx === 0 ? 'Admin' : idx === 1 ? 'Max' : `CPU ${idx + 1}`,
    budget: 160,
    freeWageBudget: 35,
  }));

  const players = [];
  const picks = [];
  const contracts = {};
  for (let t = 0; t < teams.length; t += 1) {
    const built = buildSquadPicks(teams[t], 16, 80 + Math.max(0, 6 - Math.floor(t / 5)));
    players.push(...built.players);
    picks.push(...built.picks);
    Object.assign(contracts, built.contracts);
  }

  let league = {
    name: 'Wave 8 Rollover League',
    season: '2026/27',
    currentDate: '2026-08-10',
    adminName: 'Admin',
    teams,
    draft: { order: teams.map((t) => t.id), picks, completed: true },
    contracts,
    squads: {},
    schedule: buildSchedule(teams, '2026-08-01', '2026/27'),
    matchHistory: [],
    playerStats: {},
    customPlayers: [
      { id: 'custom-wk-1', name: 'Talent Custom', position: 'ST', rating: 78, potential: 90, age: 19, teamId: teams[0].id },
    ],
    openBids: [{ id: 'stale-bid-1', status: 'REJECTED', playerId: picks[0].playerId, buyerTeamId: teams[1].id, sellerTeamId: teams[0].id }],
    mailItems: [{ id: 'stale-mail-1', status: 'rejected', playerId: picks[0].playerId, buyerTeamId: teams[1].id, sellerTeamId: teams[0].id }],
    injuries: [{ id: 'stale-inj-1', playerId: picks[0].playerId, teamId: teams[0].id, returnDate: '2026-09-01' }],
    playerDynamics: {
      [picks[0].playerId]: {
        playerId: picks[0].playerId,
        teamId: teams[0].id,
        morale: 42,
        gmTrust: 45,
        minutesPlayed: 2400,
        appearances: 30,
        benchStreak: 5,
      },
    },
  };

  league = ensureLeagueTiers(league).league;

  // Sign a Tier-2 player into Tier 1 during open summer window and test compactLeagueForStorage preserves age
  const t2Team = league.lowerTiers.tiers['tier-2'].teams[0];
  const t2Player = league.lowerTiers.tiers['tier-2'].rosters[t2Team.id][0];
  const origT2Age = Number(t2Player.age);
  const t2Signed = transferLowerTierPlayerToTier1(league, t2Player.id, teams[0].id, 10);
  assert.equal(t2Signed.error, undefined, `Tier-2 signing failed: ${t2Signed.error}`);
  league = t2Signed.league;

  const compactedPick = compactLeagueForStorage(league).draft.picks.find((p) => p.playerId === t2Player.id);
  assert.equal(compactedPick.age, origT2Age, 'compactLeagueForStorage must NOT strip age from Tier-2 signings');

  // Seed a 1-season loan to verify return on rollover
  const loanPick = league.draft.picks.find((p) => p.teamId === teams[1].id);
  loanPick.onLoanFromTeamId = teams[2].id;
  loanPick.loanReturnSeason = '2027/28';

  // Complete full season & advance to Season 2
  const completed = completeSeasonForRollover(league, { playerPool: players });
  assert.equal(completed.error, undefined, `completeSeasonForRollover failed: ${completed.error}`);

  const rolled = advanceToNextSeason(completed.league, { playerPool: players });
  assert.equal(rolled.error, undefined, `advanceToNextSeason failed: ${rolled.error}`);
  let s2League = rolled.league;

  // 1. playerDynamics reset
  const dynAfter = s2League.playerDynamics?.[picks[0].playerId];
  if (dynAfter) {
    assert.equal(dynAfter.minutesPlayed || 0, 0, 'Rollover must reset minutesPlayed to 0');
    assert.equal(dynAfter.appearances || 0, 0, 'Rollover must reset appearances to 0');
    assert.equal(dynAfter.benchStreak || 0, 0, 'Rollover must reset benchStreak to 0');
    assert.ok((dynAfter.morale ?? 75) >= 70, `Rollover must reset morale near 75, got ${dynAfter.morale}`);
  }

  // 2. customPlayers aged by +1
  const agedCustom = (s2League.customPlayers || []).find((p) => p.id === 'custom-wk-1');
  assert.ok(agedCustom, 'customPlayers entry should persist into Season 2');
  assert.equal(agedCustom.age, 20, `customPlayers age must advance from 19 to 20, got ${agedCustom.age}`);

  // 3. Stale bids, mails, injuries pruned
  assert.equal((s2League.openBids || []).some((b) => b.id === 'stale-bid-1'), false, 'Stale openBids must be pruned');
  assert.equal((s2League.mailItems || []).some((m) => m.id === 'stale-mail-1'), false, 'Stale mailItems must be pruned');
  assert.equal((s2League.injuries || []).some((i) => i.id === 'stale-inj-1'), false, 'Expired injuries must be pruned');

  // 4. Loan player returned
  const returnedLoan = s2League.draft.picks.find((p) => p.playerId === loanPick.playerId);
  if (returnedLoan) {
    assert.equal(returnedLoan.teamId, teams[2].id, 'Expired 1-season loan must return to parent club');
    assert.equal(returnedLoan.onLoanFromTeamId, undefined, 'onLoanFromTeamId must be cleared after return');
  }

  // 5. Re-running ensureLeagueTiers creates ZERO Tier-2 player clones across Tier 1 & Lower Tiers
  s2League = ensureLeagueTiers(s2League).league;
  const tier1Ids = new Set(s2League.draft.picks.map((p) => p.playerId));
  const lowerTierDuplicates = [];
  for (const tier of Object.values(s2League.lowerTiers?.tiers || {})) {
    for (const [clubId, roster] of Object.entries(tier.rosters || {})) {
      for (const p of (roster || [])) {
        if (tier1Ids.has(p.id)) {
          lowerTierDuplicates.push(`${p.id} (${clubId})`);
        }
      }
    }
  }
  assert.deepEqual(lowerTierDuplicates, [], `Found Tier-2 player clones already in Tier 1: ${lowerTierDuplicates.join(', ')}`);
});

test('Wave 8: autoDraftAllPicks caps GKs <= 3, Berger schedule alternates H/A cleanly, every human club gets starter scout, and FIFA 16 export has 0 fifaId collisions', () => {
  // 1. autoDraftAllPicks GK cap <= 3
  const draftTeams = seedTeams.slice(0, 6).map((t, i) => ({
    ...t,
    managerType: i < 2 ? 'human' : 'cpu',
    managerName: i < 2 ? `Human ${i + 1}` : `CPU ${i + 1}`,
    budget: 150,
  }));
  const draftPool = [];
  // Intentionally flood top ratings with 30 elite GKs to prove GK cap holds!
  for (let g = 0; g < 30; g += 1) {
    draftPool.push({ id: `gk-${g}`, name: `Top Keeper ${g}`, position: 'GK', rating: 95 - (g % 5), age: 26 });
  }
  const outfieldPos = ['LB', 'CB', 'CB', 'RB', 'DM', 'CM', 'CM', 'LW', 'RW', 'ST'];
  for (let i = 0; i < 210; i += 1) {
    draftPool.push({
      id: `of-${i}`,
      name: `Outfield ${i}`,
      position: outfieldPos[i % outfieldPos.length],
      rating: 85 - (i % 12),
      age: 22 + (i % 8),
    });
  }
  const order = draftTeams.map((t) => t.id);
  const picks = autoDraftAllPicks(draftTeams, order, [], draftPool);
  for (const t of draftTeams) {
    const gks = picks.filter((p) => p.teamId === t.id && p.position === 'GK');
    assert.ok(gks.length <= 3, `Team ${t.name} drafted ${gks.length} GKs (expected <= 3)`);
  }

  // 2. Every human club gets a starter scout
  const draftLeague = {
    name: 'GK Cap Test',
    season: '2026/27',
    teams: draftTeams,
    draft: { order, picks, completed: true },
  };
  const scoutedLeague = ensureLeagueScoutsInitialized(draftLeague).league || draftLeague;
  for (const humanTeam of draftTeams.filter((t) => t.managerType === 'human')) {
    const teamScouts = (scoutedLeague.scouts || []).filter((s) => (s.clubId || s.teamId) === humanTeam.id);
    assert.ok(teamScouts.length >= 1, `Every human club must receive a starter scout (${humanTeam.name} had 0)`);
  }

  // 3. Berger schedule H/A alternation (no extreme 5+ streaks)
  const fullSchedule = buildSchedule(seedTeams, '2026-08-01', '2026/27');
  for (const team of seedTeams) {
    const teamFixtures = fullSchedule
      .filter((f) => f.homeId === team.id || f.awayId === team.id)
      .sort((a, b) => a.round - b.round);
    let streak = 0;
    let lastSide = null;
    let maxStreak = 0;
    for (const f of teamFixtures) {
      const side = f.homeId === team.id ? 'H' : 'A';
      if (side === lastSide) streak += 1;
      else {
        streak = 1;
        lastSide = side;
      }
      if (streak > maxStreak) maxStreak = streak;
    }
    assert.ok(maxStreak <= 3, `Club ${team.name} had ${maxStreak} consecutive ${lastSide} fixtures (expected <= 3)`);
  }

  // 4. FIFA 16 export maps Bayern (21) & Girona (110062) with 0 fifaId collisions
  assert.equal(resolveFifa16TeamId({ name: 'Bayern München' }), 21);
  assert.equal(resolveFifa16TeamId({ name: 'Bayern Munchen' }), 21);
  assert.equal(resolveFifa16TeamId({ name: 'Girona FC' }), 110062);

  const { league: f16League, players: f16Players } = buildCompact4ClubLeague({ currentDate: '2026-08-12' });
  // Add a regen & custom player with colliding/missing fifaIds
  f16Players.push(
    { id: 'regen-202728-1', name: 'Leo Fernandez', position: 'ST', rating: 79, potential: 94, age: 17 },
    { id: 'regen-202728-2', name: 'Mateo Silva', position: 'CM', rating: 78, potential: 92, age: 18 },
  );
  f16League.draft.picks.push(
    { playerId: 'regen-202728-1', playerName: 'Leo Fernandez', position: 'ST', rating: 79, teamId: 'club-bayern', teamName: 'FC Bayern München' },
    { playerId: 'regen-202728-2', playerName: 'Mateo Silva', position: 'CM', rating: 78, teamId: 'club-real', teamName: 'Real Madrid' },
  );

  const pkg = buildFifa16ModPackage(f16League, f16Players);
  const playerLines = pkg.playersTsv.trim().split('\n').slice(1);
  const seenPlayerIds = new Set();
  const collisions = [];
  for (const line of playerLines) {
    const fid = line.split('\t')[0];
    if (seenPlayerIds.has(fid)) collisions.push(fid);
    seenPlayerIds.add(fid);
  }
  assert.deepEqual(collisions, [], `FIFA 16 players.txt has duplicate fifaIds: ${collisions.join(', ')}`);
});

test('Wave 8: Zero production debug/cheat buttons, 3D trophy attribute fix, and zero emojis across project', () => {
  const appSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/app.mjs'), 'utf8');
  const hubSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/transfer-hub-view.mjs'), 'utf8');
  const trophy3dSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/trophy-hall-3d.mjs'), 'utf8');

  assert.equal(appSrc.includes('test-face2face-demo'), false, 'src/app.mjs must not contain test-face2face-demo');
  assert.equal(appSrc.includes('FACE2FACE TESTEN'), false, 'src/app.mjs must not contain FACE2FACE TESTEN');
  assert.equal(appSrc.includes('TRANSFER-ANRUF TESTEN'), false, 'src/app.mjs must not contain TRANSFER-ANRUF TESTEN');
  assert.equal(hubSrc.includes('test-face2face-demo'), false, 'src/transfer-hub-view.mjs must not contain test-face2face-demo');

  assert.match(trophy3dSrc, /getAttribute\??\.\(\s*['"]data-trophy-3d-type['"]\s*\)/, "src/trophy-hall-3d.mjs must read getAttribute('data-trophy-3d-type')");

  // Zero emojis in wave8 test file itself and index.html
  const selfSrc = fs.readFileSync(path.join(REPO_ROOT, 'tests/wave8-integration-fixes.test.mjs'), 'utf8');
  const indexHtml = fs.readFileSync(path.join(REPO_ROOT, 'index.html'), 'utf8');
  assert.equal(EMOJI_RE.test(selfSrc), false, 'wave8-integration-fixes.test.mjs must contain zero emojis');
  assert.equal(EMOJI_RE.test(indexHtml), false, 'index.html must contain zero emojis');
});
