import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import {
  evaluatePreseasonBiddingDay,
  initPreseasonBidding,
  submitPreseasonBid,
} from '../src/bidding-core.mjs';
import {
  renderCareerWaitingLobby,
  renderFreeAgencyView,
  renderPreseasonBiddingView,
} from '../src/bidding-view.mjs';
import {
  advanceToTeamSelect,
  CAREER_PHASES,
  claimTeamInCareer,
  createCareerInLobby,
  registerParticipantInLobby,
  startPreseasonAcquisition,
} from '../src/career-phase-core.mjs';
import { queuePendingAction } from '../src/multiplayer-sync-core.mjs';
import { seedTeams } from '../src/teams.mjs';

const REPO_ROOT = process.cwd();
const EMOJI_RE = /[\p{Extended_Pictographic}]/u;

function buildSamplePool() {
  return [
    { id: 'p-mbappe', name: 'Kylian Mbappé', position: 'ST', rating: 91, age: 27, potential: 92, nationality: 'Frankreich', club: 'Real Madrid' },
    { id: 'p-wirtz', name: 'Florian Wirtz', position: 'CAM', rating: 89, age: 23, potential: 93, nationality: 'Deutschland', club: 'Bayer Leverkusen' },
    { id: 'p-donnarumma', name: 'Gianluigi Donnarumma', position: 'GK', rating: 89, age: 27, potential: 90, nationality: 'Italien', club: 'PSG' },
    { id: 'p-wonderkid', name: 'Max Mustermann', position: 'CM', rating: 74, age: 18, potential: 88, nationality: 'Deutschland', club: 'Nachwuchs', isGeneratedTalent: true },
  ];
}

function buildBiddingLeagueFixture(nowMs = 1_760_000_000_000) {
  let league = createCareerInLobby({
    name: 'Test Bidding League',
    season: '2026/27',
    config: { teamCount: 8, tierCount: 2, startingBudget: 300, acquisitionMode: 'bidding' },
    inviteCode: 'BID-2026',
    hostAccount: { id: 'acc-host', username: 'Antonio', role: 'host' },
    allTeams: seedTeams,
    now: nowMs,
  });
  league = advanceToTeamSelect(league).league;
  league = claimTeamInCareer(league, { id: 'acc-host', username: 'Antonio', role: 'host' }, 'club-7').league;
  league = claimTeamInCareer(league, { id: 'acc-guest', username: 'Lukas', role: 'member' }, 'club-19').league;
  league = startPreseasonAcquisition(league, { now: nowMs }).league;
  return league;
}

test('renderPreseasonBiddingView renders 300M budget, 1h timer, hidden rival sums, mood badge, recap & host CTA', () => {
  const nowMs = 1_760_000_000_000;
  const pool = buildSamplePool();
  let league = buildBiddingLeagueFixture(nowMs);

  const initialHtml = renderPreseasonBiddingView({
    league,
    players: pool,
    activeManagerTeamId: 'club-7',
    selectedPlayerId: 'p-mbappe',
    nowMs: nowMs + 1000,
  });

  assert.ok(initialHtml.includes('bidding-grid'));
  assert.ok(initialHtml.includes('bidding-header-strip'));
  assert.ok(initialHtml.includes('bidding-card'));
  assert.ok(initialHtml.includes('300.0 Mio. €'));
  assert.ok(initialHtml.includes('59:59'));
  assert.ok(initialHtml.includes('Tag abschließen / Bereit'));
  assert.ok(initialHtml.includes('Pre-Season beenden &amp; Saison starten'));
  assert.ok(initialHtml.includes('name="salary"'));
  assert.ok(initialHtml.includes('name="signingBonus"'));
  assert.ok(initialHtml.includes('name="years"'));
  assert.ok(initialHtml.includes('name="promisedRole"'));
  assert.ok(initialHtml.includes('name="releaseClause"'));
  assert.ok(initialHtml.includes('bidding-mood-badge'));

  // Rival submits secret high bid (19.7 + 14.3)
  league = submitPreseasonBid(league, 'club-19', 'p-mbappe', {
    salary: 19.7,
    signingBonus: 14.3,
    years: 4,
    promisedRole: 'Schlüsselspieler',
  }, { playerPool: pool, now: nowMs + 2000 }).league;

  // Host submits bid (8.5 + 2.5 = 11.0 reserved -> 289.0 remaining)
  league = submitPreseasonBid(league, 'club-7', 'p-wirtz', {
    salary: 8.5,
    signingBonus: 2.5,
    years: 4,
    promisedRole: 'Wichtig',
  }, { playerPool: pool, now: nowMs + 3000 }).league;

  const activeHtml = renderPreseasonBiddingView({
    league,
    players: pool,
    activeManagerTeamId: 'club-7',
    selectedPlayerId: 'p-mbappe',
    nowMs: nowMs + 5000,
  });

  assert.ok(activeHtml.includes('289.0 Mio. €'), 'Available budget should subtract 11.0M reserved');
  assert.ok(activeHtml.includes('1 interessierte Vereine'), 'Should show bidder count');
  assert.ok(activeHtml.includes('data-action="withdraw-bidding-offer"'));
  assert.equal(activeHtml.includes('19.7'), false, 'Must NEVER leak rival euro salary');
  assert.equal(activeHtml.includes('14.3'), false, 'Must NEVER leak rival euro signingBonus');

  // Non-host view hides Host finish-preseason CTA
  const guestHtml = renderPreseasonBiddingView({
    league,
    players: pool,
    activeManagerTeamId: 'club-19',
    selectedPlayerId: 'p-mbappe',
    nowMs: nowMs + 5000,
  });
  assert.equal(guestHtml.includes('data-action="finish-preseason-bidding"'), false);

  // Evaluate day and verify recap renders cleanly
  const evaluated = evaluatePreseasonBiddingDay(league, {
    playerPool: pool,
    now: nowMs + 3600_000,
    triggeredBy: 'TIMER',
  });
  const afterDayHtml = renderPreseasonBiddingView({
    league: evaluated.league,
    players: pool,
    activeManagerTeamId: 'club-7',
    nowMs: nowMs + 3600_000,
  });
  assert.ok(afterDayHtml.includes('Tag 1 Auswertung'));
});

test('renderFreeAgencyView renders uncontracted players, wonderkids, filters, Season budgets and queued bids', () => {
  const pool = buildSamplePool();
  let league = {
    id: 'fa-league',
    name: 'Free Agency League',
    season: '2026/27',
    careerPhase: CAREER_PHASES.SEASON,
    currentDate: '2026-09-10',
    teams: [
      { id: 'club-7', name: 'Real Madrid', managerType: 'human', managerName: 'Antonio', budget: 120, freeWageBudget: 30, isAdmin: true },
    ],
    draft: {
      order: ['club-7'],
      picks: [
        { playerId: 'p-mbappe', playerName: 'Kylian Mbappé', position: 'ST', rating: 91, teamId: 'club-7', teamName: 'Real Madrid' },
      ],
      completed: true,
    },
    pendingActions: [],
    contracts: {},
  };

  league = queuePendingAction(league, {
    type: 'FREE_AGENT_BID',
    buyerTeamId: 'club-7',
    playerId: 'p-wirtz',
    salary: 6.5,
    signingBonus: 4.5,
    years: 4,
    promisedRole: 'Schlüsselspieler',
    playerPool: pool,
  }).league;

  const html = renderFreeAgencyView({
    league,
    players: pool,
    activeManagerTeamId: 'club-7',
    filter: 'all',
    searchQuery: '',
    selectedPlayerId: 'p-wonderkid',
  });

  assert.ok(html.includes('data-testid="free-agency-view"'));
  assert.ok(html.includes('Max Mustermann'));
  assert.ok(html.includes('Wunderkind'));
  assert.equal(html.includes('Kylian Mbappé'), false, 'Already-contracted players must not appear in Free Agency');
  assert.ok(html.includes('115.5 Mio. €'), 'Transfer budget should reflect 120 - 4.5 queued bonus');
  assert.ok(html.includes('23.5 Mio. €/J.'), 'Wage budget should reflect 30 - 6.5 queued salary');
  assert.ok(html.includes('data-action="cancel-free-agent-bid"'));
  assert.ok(html.includes('id="free-agency-offer-form"'));

  const gkOnlyHtml = renderFreeAgencyView({
    league,
    players: pool,
    activeManagerTeamId: 'club-7',
    filter: 'GK',
  });
  const poolSlice = gkOnlyHtml.slice(
    gkOnlyHtml.indexOf('data-testid="fa-pool-panel"'),
    gkOnlyHtml.indexOf('data-testid="fa-offer-panel"'),
  );
  assert.ok(poolSlice.includes('Gianluigi Donnarumma'));
  assert.equal(poolSlice.includes('Florian Wirtz'), false);
});

test('renderCareerWaitingLobby renders invite code, joined participants, team claims, and host step CTA', () => {
  let league = createCareerInLobby({
    name: 'Waiting Room League',
    season: '2026/27',
    config: { teamCount: 12, tierCount: 2, startingBudget: 300, acquisitionMode: 'bidding' },
    inviteCode: 'JOIN-888',
    hostAccount: { id: 'acc-host', username: 'Antonio', role: 'host' },
    allTeams: seedTeams,
  });
  league = registerParticipantInLobby(league, { id: 'acc-guest', username: 'Lukas', role: 'member' }).league;

  const hostLobbyHtml = renderCareerWaitingLobby({
    league,
    authState: { authenticated: true, account: { id: 'acc-host', username: 'Antonio', role: 'host' }, isLocalHostClient: true },
    networkInfo: { tunnel: { status: 'online', publicUrl: 'https://test.trycloudflare.com' } },
  });
  assert.ok(hostLobbyHtml.includes('JOIN-888'));
  assert.ok(hostLobbyHtml.includes('@Antonio'));
  assert.ok(hostLobbyHtml.includes('@Lukas'));
  assert.ok(hostLobbyHtml.includes('data-action="advance-career-phase"'));
  assert.ok(hostLobbyHtml.includes('data-to="TEAM_SELECT"'));
  assert.ok(hostLobbyHtml.includes('https://test.trycloudflare.com/?join=JOIN-888'));

  const guestLobbyHtml = renderCareerWaitingLobby({
    league,
    authState: { authenticated: true, account: { id: 'acc-guest', username: 'Lukas', role: 'member' }, isLocalHostClient: false },
  });
  assert.equal(guestLobbyHtml.includes('data-action="advance-career-phase"'), false, 'Non-host must not see phase-advance CTA');
});

test('Dead phone-view is removed, index.html & app.mjs phase-gating and cohesion wiring are intact, zero emojis', () => {
  assert.equal(fs.existsSync(path.join(REPO_ROOT, 'src/phone-view.mjs')), false, 'src/phone-view.mjs must be deleted');

  const indexHtml = fs.readFileSync(path.join(REPO_ROOT, 'index.html'), 'utf8');
  assert.ok(indexHtml.includes('data-view="bidding"'));
  assert.ok(indexHtml.includes('data-view="free-agency"'));
  assert.equal(indexHtml.includes('phone-shell-root'), false);

  const appSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/app.mjs'), 'utf8');
  for (const requiredToken of [
    'syncSidebarPhaseVisibility',
    'getAllowedViewsForPhase',
    'inferCareerPhase',
    'renderPreseasonBiddingView',
    'renderFreeAgencyView',
    'renderCareerWaitingLobby',
    'advance-career-phase',
    'club-start-offer',
    'club-start-face2face',
    'pes-negotiate-contract',
    'pes-dressing-room-talk',
    'pes-toggle-transfer-list',
    'pes-make-offer',
    'renderTeamMoraleCohesionBadge',
    "'scouts'",
  ]) {
    assert.ok(appSrc.includes(requiredToken), `Expected ${requiredToken} in src/app.mjs`);
  }

  for (const deadToken of [
    'phoneOpen',
    'phoneFullscreen',
    'openPhoneApp',
    'renderPhoneShell',
    'phone-shell-root',
  ]) {
    assert.equal(appSrc.includes(deadToken), false, `Dead phone token ${deadToken} should be removed from src/app.mjs`);
  }

  for (const file of [
    'src/bidding-view.mjs',
    'src/app.mjs',
    'index.html',
    'tests/phase-navigation-and-bidding-ui.test.mjs',
  ]) {
    const content = fs.readFileSync(path.join(REPO_ROOT, file), 'utf8');
    assert.equal(EMOJI_RE.test(content), false, `Expected zero emojis in ${file}`);
  }
});
