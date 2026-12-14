import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { seedTeams } from '../src/teams.mjs';
import {
  CAREER_PHASES,
  advanceToTeamSelect,
  claimTeamInCareer,
  createCareerInLobby,
  getAllowedViewsForPhase,
  inferCareerPhase,
  registerParticipantInLobby,
  startPreseasonAcquisition,
} from '../src/career-phase-core.mjs';
import { getBiddingAvailableBudget } from '../src/bidding-core.mjs';
import { createCareerServer } from '../src/career-server.mjs';

const VALID_1X1_PNG_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

function makeSamplePlayers(count = 40) {
  const positions = ['GK', 'CB', 'LB', 'RB', 'DM', 'CM', 'CAM', 'LW', 'RW', 'ST'];
  return Array.from({ length: count }, (_, idx) => ({
    id: `p-${idx + 1}`,
    name: `Star Player ${idx + 1}`,
    position: positions[idx % positions.length],
    rating: Math.max(70, 91 - Math.floor(idx / 3)),
    age: 20 + (idx % 12),
    potential: Math.min(95, 84 + (idx % 10)),
    nationality: 'Deutschland',
    club: 'Free Agent',
  }));
}

test('createCareerInLobby initializes LOBBY_JOIN with normalized config, host participant, and 30-team pool', () => {
  const host = { id: 'acc-host', username: 'Antonio', role: 'host' };
  const league = createCareerInLobby({
    name: 'Test Super League',
    season: '2026/27',
    config: { teamCount: 12, tierCount: 2, acquisitionMode: 'bidding' },
    inviteCode: 'sl-phase-26',
    hostAccount: host,
    allTeams: seedTeams,
    now: 1_700_000_000_000,
  });

  assert.equal(league.careerPhase, CAREER_PHASES.LOBBY_JOIN);
  assert.deepEqual(league.config, {
    teamCount: 12,
    tierCount: 2,
    startingBudget: 300,
    acquisitionMode: 'bidding',
  });
  assert.equal(league.onlineLobby.networkRoomName, 'SL-PHASE-26');
  assert.equal(league.teamPool.length, 30);
  assert.equal(league.teams.length, 0);
  assert.equal(league.draft.order.length, 0);
  assert.equal(league.draft.picks.length, 0);
  assert.equal(league.lobbyParticipants.length, 1);
  assert.equal(league.lobbyParticipants[0].username, 'Antonio');
  assert.equal(league.lobbyParticipants[0].role, 'host');
});

test('registerParticipantInLobby, advanceToTeamSelect, claimTeamInCareer, and startPreseasonAcquisition flow cleanly', () => {
  const host = { id: 'acc-host', username: 'Antonio', role: 'host' };
  const guest1 = { id: 'acc-g1', username: 'Lukas', role: 'member' };
  const guest2 = { id: 'acc-g2', username: 'Marco', role: 'member' };

  let league = createCareerInLobby({
    config: { teamCount: 12, tierCount: 2, startingBudget: 300, acquisitionMode: 'bidding' },
    hostAccount: host,
    allTeams: seedTeams,
  });

  const reg1 = registerParticipantInLobby(league, guest1);
  assert.equal(reg1.ok, true);
  league = reg1.league;
  assert.equal(league.lobbyParticipants.length, 2);

  // Deduplicate repeated registration
  const reg1Again = registerParticipantInLobby(league, guest1);
  assert.equal(reg1Again.ok, true);
  assert.equal(reg1Again.league.lobbyParticipants.length, 2);

  // Cannot claim team while still in LOBBY_JOIN
  const earlyClaim = claimTeamInCareer(league, host, 'club-7');
  assert.equal(earlyClaim.ok, false);

  const adv = advanceToTeamSelect(league);
  assert.equal(adv.ok, true);
  league = adv.league;
  assert.equal(league.careerPhase, CAREER_PHASES.TEAM_SELECT);

  // Late joiner can still register in TEAM_SELECT
  const reg2 = registerParticipantInLobby(league, guest2);
  assert.equal(reg2.ok, true);
  league = reg2.league;
  assert.equal(league.lobbyParticipants.length, 3);

  // Host claims club-7 with custom branding
  const hostClaim = claimTeamInCareer(league, host, 'club-7', {
    clubName: 'Real Galacticos',
    shortName: 'RGA',
    primaryColor: '#112233',
    secondaryColor: '#FFFFFF',
    customCrestUrl: VALID_1X1_PNG_DATA_URL,
  });
  assert.equal(hostClaim.ok, true);
  league = hostClaim.league;
  assert.equal(hostClaim.team.name, 'Real Galacticos');
  assert.equal(hostClaim.team.shortName, 'RGA');
  assert.equal(league.customCrests['club-7'], VALID_1X1_PNG_DATA_URL);

  // Guest1 cannot steal host's club-7
  const stealRes = claimTeamInCareer(league, guest1, 'club-7');
  assert.equal(stealRes.ok, false);
  assert.equal(stealRes.conflict, true);

  // Guest1 picks club-19, then switches to club-20 cleanly
  const g1Pick1 = claimTeamInCareer(league, guest1, 'club-19');
  assert.equal(g1Pick1.ok, true);
  league = g1Pick1.league;
  assert.equal(league.teams.length, 2);

  const g1Switch = claimTeamInCareer(league, guest1, 'club-20');
  assert.equal(g1Switch.ok, true);
  league = g1Switch.league;
  assert.equal(league.teams.length, 2);
  assert.equal(league.teams.some((t) => t.id === 'club-19'), false);
  assert.equal(league.teams.some((t) => t.id === 'club-20'), true);

  // Now club-19 is free again for Guest2
  const g2Pick = claimTeamInCareer(league, guest2, 'club-19');
  assert.equal(g2Pick.ok, true);
  league = g2Pick.league;
  assert.equal(league.teams.length, 3);

  // Start Pre-Season Bidding -> fills remaining 9 slots with CPU clubs at 300M budget
  const preRes = startPreseasonAcquisition(league, { now: 1_700_000_000_000 });
  assert.equal(preRes.ok, true);
  league = preRes.league;
  assert.equal(league.careerPhase, CAREER_PHASES.PRESEASON_BIDDING);
  assert.equal(league.teams.length, 12);
  assert.equal(league.teams.filter((t) => t.managerType === 'human').length, 3);
  assert.equal(league.teams.filter((t) => t.managerType === 'cpu').length, 9);
  assert.ok(league.teams.every((t) => t.budget === 300));
  assert.equal(league.preseasonBidding.day, 1);
  assert.equal(league.preseasonBidding.phaseEndTime, 1_700_000_000_000 + 3600_000);
});

test('claimTeamInCareer enforces max config.teamCount unique human clubs while still allowing club switch', () => {
  const host = { id: 'h1', username: 'Host', role: 'host' };
  let league = createCareerInLobby({
    config: { teamCount: 8, tierCount: 1, acquisitionMode: 'snake_draft', startingBudget: 150 },
    hostAccount: host,
    allTeams: seedTeams,
  });
  league = advanceToTeamSelect(league).league;

  for (let i = 0; i < 8; i += 1) {
    const acc = i === 0 ? host : { id: `u-${i}`, username: `Mgr${i}`, role: 'member' };
    const res = claimTeamInCareer(league, acc, seedTeams[i].id);
    assert.equal(res.ok, true);
    league = res.league;
  }
  assert.equal(league.teams.length, 8);

  // 9th human cannot exceed teamCount = 8
  const ninth = claimTeamInCareer(league, { id: 'u-9', username: 'Mgr9', role: 'member' }, seedTeams[10].id);
  assert.equal(ninth.ok, false);
  assert.equal(ninth.conflict, true);

  // Existing manager CAN switch to an unclaimed club from the 30-team pool
  const sw = claimTeamInCareer(league, host, seedTeams[15].id);
  assert.equal(sw.ok, true);
  assert.equal(sw.league.teams.length, 8);
  assert.equal(sw.league.teams.some((t) => t.id === seedTeams[15].id), true);

  // Snake draft start initializes shuffled draft.order
  const draftRes = startPreseasonAcquisition(sw.league);
  assert.equal(draftRes.ok, true);
  assert.equal(draftRes.league.careerPhase, CAREER_PHASES.PRESEASON_DRAFT);
  assert.equal(draftRes.league.draft.order.length, 8);
});

test('getAllowedViewsForPhase and inferCareerPhase enforce phase gating and legacy compatibility', () => {
  const lobbyViews = getAllowedViewsForPhase({ careerPhase: CAREER_PHASES.LOBBY_JOIN });
  assert.deepEqual([...lobbyViews].sort(), ['lobby']);

  const selectViews = getAllowedViewsForPhase({ careerPhase: CAREER_PHASES.TEAM_SELECT });
  assert.deepEqual([...selectViews].sort(), ['lobby']);

  const settingsViews = getAllowedViewsForPhase({ careerPhase: CAREER_PHASES.SETTINGS });
  assert.deepEqual([...settingsViews].sort(), ['lobby']);

  const draftViews = getAllowedViewsForPhase({ careerPhase: CAREER_PHASES.PRESEASON_DRAFT });
  assert.equal(draftViews.has('draft'), true);
  assert.equal(draftViews.has('bidding'), false);
  assert.equal(draftViews.has('calendar'), false);
  assert.equal(draftViews.has('table'), false);
  assert.equal(draftViews.has('free-agency'), false);
  assert.equal(draftViews.has('tiers'), false);

  const biddingViews = getAllowedViewsForPhase({ careerPhase: CAREER_PHASES.PRESEASON_BIDDING });
  assert.equal(biddingViews.has('bidding'), true);
  assert.equal(biddingViews.has('draft'), false);
  assert.equal(biddingViews.has('calendar'), false);
  assert.equal(biddingViews.has('free-agency'), false);

  const season1Tier = getAllowedViewsForPhase({
    careerPhase: CAREER_PHASES.SEASON,
    config: { teamCount: 12, tierCount: 1 },
  });
  assert.equal(season1Tier.has('free-agency'), true);
  assert.equal(season1Tier.has('calendar'), true);
  assert.equal(season1Tier.has('tiers'), false);
  assert.equal(season1Tier.has('draft'), false);
  assert.equal(season1Tier.has('bidding'), false);

  const season2Tier = getAllowedViewsForPhase({
    careerPhase: CAREER_PHASES.SEASON,
    config: { teamCount: 12, tierCount: 2 },
  });
  assert.equal(season2Tier.has('tiers'), true);

  // Legacy inference without league.careerPhase
  const samplePlayers = makeSamplePlayers(30);
  const legacyIncomplete = {
    teams: seedTeams.slice(0, 30),
    draft: { order: seedTeams.map((t) => t.id), picks: [{ playerId: 'p-1', teamId: 'club-1' }] },
  };
  assert.equal(inferCareerPhase(legacyIncomplete, samplePlayers), CAREER_PHASES.PRESEASON_DRAFT);

  const legacyComplete = {
    teams: seedTeams.slice(0, 30),
    draft: {
      order: seedTeams.map((t) => t.id),
      picks: samplePlayers.map((p, idx) => ({ playerId: p.id, teamId: seedTeams[idx % 30].id })),
    },
  };
  assert.equal(inferCareerPhase(legacyComplete, samplePlayers), CAREER_PHASES.SEASON);
});

test('Career Server HTTP E2E: Career Creation -> Lobby Join -> Team Select -> Pre-Season Bidding (Budget/Ready/1h Timer) -> Season', async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'sl-career-phase-http-'));
  const statePath = path.join(tmpDir, 'shared-state.json');
  let fakeNow = 1_700_000_000_000;

  const server = createCareerServer({
    statePath,
    now: () => fakeNow,
    enableAutoTimer: false,
    autoSyncFifa16: false,
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const samplePlayers = makeSamplePlayers(45);

  try {
    // 1. Register host (localhost) and remote guest
    const hostReg = await (await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'HostBoss', password: 'host-password' }),
    })).json();
    assert.equal(hostReg.account.role, 'host');
    const hostToken = hostReg.token;

    const guestReg = await (await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.42' },
      body: JSON.stringify({ username: 'GuestManager', password: 'guest-password' }),
    })).json();
    assert.equal(guestReg.account.role, 'member');
    const guestToken = guestReg.token;

    // 2. Non-host member cannot create career
    const memberCreateRes = await fetch(`${base}/api/career/create`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${guestToken}`,
        'x-forwarded-for': '198.51.100.42',
      },
      body: JSON.stringify({ name: 'Hacked League' }),
    });
    assert.equal(memberCreateRes.status, 403);

    // 3. Host creates 8-team, 1-tier, 300M Bidding career -> LOBBY_JOIN
    const createRes = await fetch(`${base}/api/career/create`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${hostToken}` },
      body: JSON.stringify({
        name: 'Phase Test League',
        season: '2026/27',
        inviteCode: 'PHASE-88',
        config: { teamCount: 8, tierCount: 1, startingBudget: 300, acquisitionMode: 'bidding' },
        players: samplePlayers,
      }),
    });
    assert.equal(createRes.status, 200);
    const created = await createRes.json();
    assert.equal(created.ok, true);
    assert.equal(created.careerPhase, CAREER_PHASES.LOBBY_JOIN);
    assert.equal(created.inviteCode, 'PHASE-88');

    // 4. Guest verifies invite code -> registered in lobbyParticipants, sees LOBBY_JOIN & 30-team pool
    const verifyRes = await fetch(`${base}/api/auth/verify-code`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${guestToken}`,
        'x-forwarded-for': '198.51.100.42',
      },
      body: JSON.stringify({ code: 'PHASE-88' }),
    });
    assert.equal(verifyRes.status, 200);
    const verified = await verifyRes.json();
    assert.equal(verified.ok, true);
    assert.equal(verified.careerPhase, CAREER_PHASES.LOBBY_JOIN);
    assert.equal(verified.config.teamCount, 8);
    assert.equal(verified.teams.length, 30);
    assert.equal(verified.lobbyParticipants.length, 2);

    // Guest cannot claim a team yet while in LOBBY_JOIN
    const earlyJoin = await fetch(`${base}/api/auth/join-league`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${guestToken}`,
        'x-forwarded-for': '198.51.100.42',
      },
      body: JSON.stringify({ code: 'PHASE-88', teamId: 'club-19' }),
    });
    assert.equal(earlyJoin.status, 409);

    // 5. Non-host cannot advance phase
    const memberAdvance = await fetch(`${base}/api/career/advance-phase`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${guestToken}`,
        'x-forwarded-for': '198.51.100.42',
      },
      body: JSON.stringify({ to: 'TEAM_SELECT' }),
    });
    assert.equal(memberAdvance.status, 403);

    // Host advances to TEAM_SELECT
    const toSelectRes = await fetch(`${base}/api/career/advance-phase`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${hostToken}` },
      body: JSON.stringify({ to: 'TEAM_SELECT' }),
    });
    assert.equal(toSelectRes.status, 200);
    const toSelect = await toSelectRes.json();
    assert.equal(toSelect.careerPhase, CAREER_PHASES.TEAM_SELECT);

    // 6. Host picks club-7 via /api/career/select-team
    const hostSelectRes = await fetch(`${base}/api/career/select-team`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${hostToken}` },
      body: JSON.stringify({
        teamId: 'club-7',
        clubName: 'Madrid Royale',
        shortName: 'MDR',
        primaryColor: '#1E293B',
      }),
    });
    assert.equal(hostSelectRes.status, 200);
    const hostSelect = await hostSelectRes.json();
    assert.equal(hostSelect.team.name, 'Madrid Royale');
    assert.equal(hostSelect.account.teamId, 'club-7');

    // Guest cannot steal club-7
    const stealSelectRes = await fetch(`${base}/api/career/select-team`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${guestToken}`,
        'x-forwarded-for': '198.51.100.42',
      },
      body: JSON.stringify({ teamId: 'club-7' }),
    });
    assert.equal(stealSelectRes.status, 409);

    // Guest picks club-19 via /api/auth/join-league during TEAM_SELECT
    const guestJoinRes = await fetch(`${base}/api/auth/join-league`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${guestToken}`,
        'x-forwarded-for': '198.51.100.42',
      },
      body: JSON.stringify({
        code: 'PHASE-88',
        teamId: 'club-19',
        clubName: 'Guest FC',
        shortName: 'GFC',
      }),
    });
    assert.equal(guestJoinRes.status, 200);
    const guestJoin = await guestJoinRes.json();
    assert.equal(guestJoin.team.name, 'Guest FC');
    assert.equal(guestJoin.account.teamId, 'club-19');

    // 7. Host starts Pre-Season Bidding -> 8 teams (2 human + 6 CPU), 300M budget each
    const startPreRes = await fetch(`${base}/api/career/advance-phase`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${hostToken}` },
      body: JSON.stringify({ to: 'PRESEASON' }),
    });
    assert.equal(startPreRes.status, 200);
    const startPre = await startPreRes.json();
    assert.equal(startPre.careerPhase, CAREER_PHASES.PRESEASON_BIDDING);
    assert.equal(startPre.league.teams.length, 8);
    assert.equal(startPre.league.preseasonBidding.day, 1);
    assert.equal(startPre.league.preseasonBidding.phaseEndTime, fakeNow + 3600_000);

    // 8. Bidding offers + atomic budget reservation + withdraw + spoof protection
    const spoofOfferRes = await fetch(`${base}/api/bidding/offer`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${guestToken}`,
        'x-forwarded-for': '198.51.100.42',
      },
      body: JSON.stringify({
        teamId: 'club-7',
        playerId: 'p-1',
        salary: 10,
        signingBonus: 10,
        years: 3,
        promisedRole: 'Schlüsselspieler',
      }),
    });
    assert.equal(spoofOfferRes.status, 403);

    const hostOffer1 = await (await fetch(`${base}/api/bidding/offer`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${hostToken}` },
      body: JSON.stringify({
        teamId: 'club-7',
        playerId: 'p-1',
        salary: 120,
        signingBonus: 100,
        years: 4,
        promisedRole: 'Schlüsselspieler',
      }),
    })).json();
    assert.equal(hostOffer1.ok, true);
    assert.equal(hostOffer1.availableBudget, 80);

    // Budget overflow attempt (> remaining 80M) must fail atomically
    const overBudgetRes = await fetch(`${base}/api/bidding/offer`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${hostToken}` },
      body: JSON.stringify({
        teamId: 'club-7',
        playerId: 'p-2',
        salary: 50,
        signingBonus: 40,
        years: 3,
        promisedRole: 'Schlüsselspieler',
      }),
    });
    assert.equal(overBudgetRes.status, 400);

    // Withdraw p-1 bid -> restores full 300M budget
    const withdrawRes = await (await fetch(`${base}/api/bidding/withdraw`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${hostToken}` },
      body: JSON.stringify({ teamId: 'club-7', playerId: 'p-1' }),
    })).json();
    assert.equal(withdrawRes.ok, true);
    assert.equal(withdrawRes.availableBudget, 300);

    // Submit realistic competing bids for Day 1
    const hostBidFinal = await (await fetch(`${base}/api/bidding/offer`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${hostToken}` },
      body: JSON.stringify({
        teamId: 'club-7',
        playerId: 'p-1',
        salary: 15,
        signingBonus: 10,
        years: 4,
        promisedRole: 'Schlüsselspieler',
      }),
    })).json();
    assert.equal(hostBidFinal.ok, true);

    const guestBid = await (await fetch(`${base}/api/bidding/offer`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${guestToken}`,
        'x-forwarded-for': '198.51.100.42',
      },
      body: JSON.stringify({
        teamId: 'club-19',
        playerId: 'p-1',
        salary: 8,
        signingBonus: 4,
        years: 3,
        promisedRole: 'Wichtig',
      }),
    })).json();
    assert.equal(guestBid.ok, true);

    // 9. Ready-check: Host ready -> not evaluated yet; Guest ready -> allHumanReady -> Day 1 resolves!
    const hostReady = await (await fetch(`${base}/api/bidding/ready`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${hostToken}` },
      body: JSON.stringify({ teamId: 'club-7', ready: true }),
    })).json();
    assert.equal(hostReady.ok, true);
    assert.equal(hostReady.allHumanReady, false);
    assert.equal(hostReady.evaluated, false);

    const guestReady = await (await fetch(`${base}/api/bidding/ready`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${guestToken}`,
        'x-forwarded-for': '198.51.100.42',
      },
      body: JSON.stringify({ teamId: 'club-19', ready: true }),
    })).json();
    assert.equal(guestReady.ok, true);
    assert.equal(guestReady.allHumanReady, true);
    assert.equal(guestReady.evaluated, true);
    assert.equal(guestReady.state.league.preseasonBidding.day, 2);

    const p1Win = guestReady.recap.won.find((w) => w.playerId === 'p-1');
    assert.ok(p1Win);
    assert.equal(p1Win.teamId, 'club-7');
    assert.equal(getBiddingAvailableBudget(guestReady.state.league, 'club-7'), 275);
    assert.equal(getBiddingAvailableBudget(guestReady.state.league, 'club-19'), 300);

    // 10. 1-hour server timer auto-evaluates Day 2 when phaseEndTime elapses and emits SSE 'state'
    const ac = new AbortController();
    const sseRes = await fetch(`${base}/api/events`, { signal: ac.signal });
    const reader = sseRes.body.getReader();
    const helloChunk = new TextDecoder().decode((await reader.read()).value);
    assert.match(helloChunk, /event: connected/);

    // Not expired yet
    const earlyTick = await server.checkAutoTimer();
    assert.equal(earlyTick.triggered, false);

    // Advance 1 hour + 1 second
    fakeNow += 3600_000 + 1000;
    const timerTick = await server.checkAutoTimer();
    assert.equal(timerTick.triggered, true);
    assert.equal(timerTick.response.body.bidding.triggeredBy, 'TIMER');
    assert.equal(timerTick.response.body.state.league.preseasonBidding.day, 3);

    const sseChunk = new TextDecoder().decode((await reader.read()).value);
    assert.match(sseChunk, /event: state/);
    ac.abort();

    // 11. Finish Pre-Season Bidding -> SEASON (host only)
    const memberFinish = await fetch(`${base}/api/bidding/finish-preseason`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${guestToken}`,
        'x-forwarded-for': '198.51.100.42',
      },
      body: JSON.stringify({}),
    });
    assert.equal(memberFinish.status, 403);

    const finishRes = await fetch(`${base}/api/bidding/finish-preseason`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${hostToken}` },
      body: JSON.stringify({}),
    });
    assert.equal(finishRes.status, 200);
    const finished = await finishRes.json();
    assert.equal(finished.ok, true);
    assert.equal(finished.careerPhase, CAREER_PHASES.SEASON);
    assert.equal(finished.state.league.schedule.length, 8 * 7);
    assert.equal(finished.state.league.lowerTiers, undefined);
    for (const t of finished.state.league.teams) {
      const squadSize = finished.state.league.draft.picks.filter((p) => p.teamId === t.id).length;
      assert.ok(squadSize >= 14, `Expected >= 14 players for ${t.id}, got ${squadSize}`);
      assert.ok(t.freeWageBudget >= 15);
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await rm(tmpDir, { recursive: true, force: true });
  }
});
