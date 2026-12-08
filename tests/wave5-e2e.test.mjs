import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import {
  advanceScoutingAssignments,
  createScoutingAssignment,
  getScoutingRecommendations,
} from '../src/scouting-talent-core.mjs';
import { renderScoutingDashboardView } from '../src/scouting-dashboard-view.mjs';
import { renderCommandTransferHubView } from '../src/transfer-hub-view.mjs';
import { ensureCalendar } from '../src/calendar-core.mjs';
import { processNextDaySync } from '../src/multiplayer-sync-core.mjs';
import {
  applyLiveMatchToLeague,
  createLiveMatchSession,
  setLiveMatchViewMode,
  shouldShow3DStage,
  stepLiveMatchMinute,
} from '../src/live-match-engine.mjs';
import { renderLiveMatchOverlay } from '../src/live-match-view.mjs';
import { mountLiveMatch3D, unmountLiveMatch3D, updateLiveMatch3D } from '../src/live-match-3d.mjs';
import {
  setMatchAtmosphereMuted,
  startMatchAtmosphere,
  stopMatchAtmosphere,
  triggerCrowdEvent,
} from '../src/live-match-audio.mjs';
import {
  adjustClubRelationship,
  getClubRelationship,
  inquireClubAboutPlayer,
  inquirePlayerInterest,
  isPlayerUntouchable,
} from '../src/club-relations-core.mjs';
import { createCall, respondToCall, submitOffer } from '../src/transfer-core.mjs';
import {
  acceptFaceToFaceOffer,
  canStartFaceToFaceNegotiation,
  createFaceToFaceSession,
  evaluateActiveBonusClauses,
  submitFaceToFaceOffer,
  toggleFaceToFacePaper,
} from '../src/face2face-core.mjs';
import { renderActiveBonusClausesPanel, renderFaceToFaceModal } from '../src/face2face-view.mjs';
import { evaluateAllTeamsMorale, getPlayerMorale } from '../src/player-morale-core.mjs';
import {
  createMentoringGroup,
  enrollLanguageCourse,
  ensureTeamSocialGroups,
  getTeamCohesionSummary,
  handleCoreGroupConflict,
  tickSocialGroups,
} from '../src/social-groups-core.mjs';
import { renderDynamicsView } from '../src/dynamics-view.mjs';

function buildIntegratedWave5League() {
  const teams = [
    { id: 'arsenal', name: 'FC Arsenal', country: 'eng', league: 'England', managerName: 'Admin', managerType: 'human', budget: 250, tier: 1 },
    { id: 'bayern', name: 'Bayern Muenchen', country: 'ger', league: 'Deutschland', managerName: 'CPU Bayern', managerType: 'cpu', budget: 240, tier: 1, captainId: 'p-kimmich' },
    { id: 'real', name: 'Real Madrid', country: 'esp', league: 'Spanien', managerName: 'CPU Real', managerType: 'cpu', budget: 260, tier: 1 },
    { id: 'inter', name: 'Inter Mailand', country: 'ita', league: 'Italien', managerName: 'CPU Inter', managerType: 'cpu', budget: 190, tier: 1 },
  ];

  const allPlayers = [
    // Arsenal (Human) - 11 starters + 4 bench (including star & 2 young foreign players)
    { id: 'p-a-gk', name: 'David Raya', position: 'GK', rating: 86, potential: 87, age: 30, nationality: 'Spain', club: 'FC Arsenal' },
    { id: 'p-a-lb', name: 'Riccardo Calafiori', position: 'LB', rating: 83, potential: 88, age: 24, nationality: 'Italy', club: 'FC Arsenal' },
    { id: 'p-a-cb1', name: 'William Saliba', position: 'CB', rating: 89, potential: 92, age: 25, nationality: 'France', club: 'FC Arsenal' },
    { id: 'p-a-cb2', name: 'Gabriel Magalhaes', position: 'CB', rating: 88, potential: 89, age: 28, nationality: 'Brazil', club: 'FC Arsenal' },
    { id: 'p-a-rb', name: 'Ben White', position: 'RB', rating: 85, potential: 86, age: 28, nationality: 'England', club: 'FC Arsenal' },
    { id: 'p-a-dm', name: 'Declan Rice', position: 'DM', rating: 89, potential: 90, age: 27, nationality: 'England', club: 'FC Arsenal' },
    { id: 'p-a-cm1', name: 'Martin Odegaard', position: 'CM', rating: 89, potential: 90, age: 27, nationality: 'Norway', club: 'FC Arsenal' },
    { id: 'p-a-cm2', name: 'Mikel Merino', position: 'CM', rating: 84, potential: 85, age: 29, nationality: 'Spain', club: 'FC Arsenal' },
    { id: 'p-a-lw', name: 'Gabriel Martinelli', position: 'LW', rating: 85, potential: 89, age: 25, nationality: 'Brazil', club: 'FC Arsenal' },
    { id: 'p-a-st', name: 'Kai Havertz', position: 'ST', rating: 86, potential: 88, age: 27, nationality: 'Deutschland', club: 'FC Arsenal' },
    { id: 'p-a-rw', name: 'Bukayo Saka', position: 'RW', rating: 90, potential: 93, age: 24, nationality: 'England', club: 'FC Arsenal' },
    // Arsenal Bench
    { id: 'p-a-bench-star', name: 'Eberechi Eze', position: 'CAM', rating: 87, potential: 88, age: 27, nationality: 'England', club: 'FC Arsenal' },
    { id: 'p-a-youth-jp', name: 'Takehiro Youth', position: 'CB', rating: 77, potential: 86, age: 20, nationality: 'Japan', club: 'FC Arsenal' },
    { id: 'p-a-youth-br', name: 'Estevao Youth', position: 'RW', rating: 78, potential: 89, age: 19, nationality: 'Brazil', club: 'FC Arsenal' },

    // Bayern (CPU) - stars, captain, unhappy winger, reserve
    { id: 'p-b-gk', name: 'Manuel Neuer', position: 'GK', rating: 85, potential: 85, age: 35, nationality: 'Deutschland', club: 'Bayern Muenchen' },
    { id: 'p-b-lb', name: 'Alphonso Davies', position: 'LB', rating: 84, potential: 87, age: 25, nationality: 'Canada', club: 'Bayern Muenchen' },
    { id: 'p-b-cb1', name: 'Dayot Upamecano', position: 'CB', rating: 85, potential: 87, age: 27, nationality: 'Frankreich', club: 'Bayern Muenchen' },
    { id: 'p-b-cb2', name: 'Jonathan Tah', position: 'CB', rating: 84, potential: 85, age: 29, nationality: 'Deutschland', club: 'Bayern Muenchen' },
    { id: 'p-b-rb', name: 'Konrad Laimer', position: 'RB', rating: 82, potential: 83, age: 28, nationality: 'Oesterreich', club: 'Bayern Muenchen' },
    { id: 'p-b-dm', name: 'Joshua Kimmich', position: 'DM', rating: 88, potential: 88, age: 30, nationality: 'Deutschland', club: 'Bayern Muenchen' },
    { id: 'p-b-cm1', name: 'Jamal Musiala', position: 'CM', rating: 90, potential: 94, age: 23, nationality: 'Deutschland', club: 'Bayern Muenchen' },
    { id: 'p-b-cm2', name: 'Aleksandar Pavlovic', position: 'CM', rating: 82, potential: 89, age: 22, nationality: 'Deutschland', club: 'Bayern Muenchen' },
    { id: 'p-b-lw', name: 'Serge Gnabry', position: 'LW', rating: 82, potential: 82, age: 30, nationality: 'Deutschland', club: 'Bayern Muenchen' },
    { id: 'p-b-st', name: 'Harry Kane', position: 'ST', rating: 92, potential: 92, age: 32, nationality: 'England', club: 'Bayern Muenchen' },
    { id: 'p-b-rw', name: 'Michael Olise', position: 'RW', rating: 87, potential: 91, age: 24, nationality: 'Frankreich', club: 'Bayern Muenchen' },
    { id: 'p-b-res', name: 'Maximilian Beier', position: 'ST', rating: 81, potential: 88, age: 23, nationality: 'Deutschland', club: 'Bayern Muenchen' },

    // Unassigned DACH Strikers for slow Europe scouting discovery
    { id: 'p-dach-st-1', name: 'Jonathan Burkardt', position: 'ST', rating: 82, potential: 86, age: 25, nationality: 'Deutschland', club: 'Mainz 05' },
    { id: 'p-dach-st-2', name: 'Karim Konate', position: 'ST', rating: 79, potential: 87, age: 22, nationality: 'Oesterreich', club: 'RB Salzburg' },
    { id: 'p-dach-st-3', name: 'Lukas Brenner', position: 'ST', rating: 77, potential: 89, age: 19, nationality: 'Schweiz', club: 'FC Basel' },

    // Real & Inter baseline players so calendar & sim work
    { id: 'p-r-st', name: 'Kylian Mbappe', position: 'ST', rating: 92, potential: 93, age: 27, nationality: 'Frankreich', club: 'Real Madrid' },
    { id: 'p-r-cm', name: 'Jude Bellingham', position: 'CM', rating: 90, potential: 93, age: 23, nationality: 'England', club: 'Real Madrid' },
    { id: 'p-i-st', name: 'Lautaro Martinez', position: 'ST', rating: 89, potential: 90, age: 28, nationality: 'Argentina', club: 'Inter Mailand' },
    { id: 'p-i-cb', name: 'Alessandro Bastoni', position: 'CB', rating: 88, potential: 90, age: 27, nationality: 'Italien', club: 'Inter Mailand' },
  ];

  const picks = [
    ...allPlayers.slice(0, 14).map((p) => ({
      playerId: p.id, playerName: p.name, position: p.position, rating: p.rating, age: p.age, nationality: p.nationality, teamId: 'arsenal', teamName: 'FC Arsenal',
    })),
    ...allPlayers.slice(14, 26).map((p) => ({
      playerId: p.id, playerName: p.name, position: p.position, rating: p.rating, age: p.age, nationality: p.nationality, teamId: 'bayern', teamName: 'Bayern Muenchen',
      morale: p.id === 'p-b-lw' ? 30 : 78,
      unhappy: p.id === 'p-b-lw',
      appearances: p.id === 'p-b-res' ? 1 : 18,
      squadRole: p.id === 'p-b-res' ? 'reserve' : 'starter',
      isCaptain: p.id === 'p-b-dm',
    })),
    { playerId: 'p-r-st', playerName: 'Kylian Mbappe', position: 'ST', rating: 92, age: 27, nationality: 'Frankreich', teamId: 'real', teamName: 'Real Madrid' },
    { playerId: 'p-r-cm', playerName: 'Jude Bellingham', position: 'CM', rating: 90, age: 23, nationality: 'England', teamId: 'real', teamName: 'Real Madrid' },
    { playerId: 'p-i-st', playerName: 'Lautaro Martinez', position: 'ST', rating: 89, age: 28, nationality: 'Argentina', teamId: 'inter', teamName: 'Inter Mailand' },
    { playerId: 'p-i-cb', playerName: 'Alessandro Bastoni', position: 'CB', rating: 88, age: 27, nationality: 'Italien', teamId: 'inter', teamName: 'Inter Mailand' },
  ];

  let league = {
    name: 'Wave 5 E2E Super League',
    season: '2026/27',
    currentDate: '2026-08-10',
    currentHour: 6,
    adminName: 'Admin',
    teams,
    draft: { order: teams.map((t) => t.id), picks },
    squads: {
      arsenal: {
        formation: '4-3-3',
        starters: {
          GK: 'p-a-gk', LB: 'p-a-lb', LCB: 'p-a-cb1', RCB: 'p-a-cb2', RB: 'p-a-rb',
          DM: 'p-a-dm', LCM: 'p-a-cm1', RCM: 'p-a-cm2', LW: 'p-a-lw', ST: 'p-a-st', RW: 'p-a-rw',
        },
      },
      bayern: {
        formation: '4-3-3',
        captainId: 'p-b-dm',
        starters: {
          GK: 'p-b-gk', LB: 'p-b-lb', LCB: 'p-b-cb1', RCB: 'p-b-cb2', RB: 'p-b-rb',
          DM: 'p-b-dm', LCM: 'p-b-cm1', RCM: 'p-b-cm2', LW: 'p-b-lw', ST: 'p-b-st', RW: 'p-b-rw',
        },
      },
    },
    scouting: { reports: {}, shortlist: [], assignments: [] },
    clubRelationships: {},
    transferInquiries: [],
    faceToFaceSessions: [],
    activeBonusClauses: [],
    contracts: {
      'p-b-cm1': { marketValue: 75 },
      'p-b-st': { marketValue: 90 },
      'p-b-lw': { marketValue: 35 },
      'p-b-res': { marketValue: 22 },
    },
    playerStats: {},
    calls: [],
    transfers: [],
    mailItems: [],
    news: [],
    matchHistory: [],
    schedule: [
      { id: 'fx-e2e-1', round: 1, date: '2026-08-12', homeId: 'arsenal', awayId: 'bayern', status: 'scheduled' },
      { id: 'fx-e2e-2', round: 1, date: '2026-08-12', homeId: 'real', awayId: 'inter', status: 'scheduled' },
    ],
  };

  return { league, allPlayers };
}

test('Wave 5 E2E [1+2]: Europe Scouting Map + Multiplayer Daily Sync reveals players over weeks into TransferHub', () => {
  let { league, allPlayers } = buildIntegratedWave5League();

  // Day 0: start 14-day DACH ST assignment
  const created = createScoutingAssignment(league, 'arsenal', {
    regionId: 'dach',
    positionGroup: 'ST',
    durationDays: 14,
    currentDate: league.currentDate,
  });
  assert.equal(created.error, undefined);
  league = created.league;

  // Day 0 must reveal 0 players
  assert.equal(getScoutingRecommendations(league, 'arsenal', allPlayers).length, 0);
  const scoutingHtmlDay0 = renderScoutingDashboardView({
    league,
    players: allPlayers,
    activeManagerTeamId: 'arsenal',
  });
  assert.ok(scoutingHtmlDay0.includes('dach'), 'Scouting dashboard should render Europe map regions');
  assert.ok(scoutingHtmlDay0.includes('0%'), 'Day 0 assignment starts at 0%');

  // Advance 14 days via synchronous daily progression (processNextDaySync runs 24h scouting, matches, morale & social ticks)
  let totalSimulated = 0;
  let daysSynced = 0;
  for (let day = 0; day < 14; day += 1) {
    const res = processNextDaySync(league, {
      triggeredBy: 'ADMIN_FORCE',
      actorTeamId: 'arsenal',
      playerPool: allPlayers,
      now: 1_760_000_000_000 + day * 86_400_000,
    });
    assert.equal(res.error, undefined);
    league = res.league;
    daysSynced += 1;
    totalSimulated += res.summary?.simulatedMatchesCount || 0;
  }

  assert.equal(daysSynced, 14, '14 daily sync steps must advance 14 full days');
  assert.ok(totalSimulated >= 2, 'Scheduled matchday within the 14 days must be simulated');

  // After 14 days, scouting assignment completes and DACH ST players appear in TransferHub recommendations
  const recs = getScoutingRecommendations(league, 'arsenal', allPlayers);
  assert.ok(recs.length >= 2, `Expected >= 2 scouted DACH strikers after 14 days, got ${recs.length}`);
  assert.ok(recs.every((p) => p.position === 'ST'));

  const transferHubHtml = renderCommandTransferHubView({
    league,
    players: allPlayers,
    activeManagerTeamId: 'arsenal',
  });
  assert.ok(
    recs.some((p) => transferHubHtml.includes(`data-player-id="${p.playerId}"`)),
    'Revealed scouted players must show up in TransferHub recommendations',
  );
});

test('Wave 5 E2E [3]: 3D Match Highlight trigger + Transparent Broadcast Scoreboard + Fan Atmosphere audio', () => {
  const { league, allPlayers } = buildIntegratedWave5League();
  const fixture = {
    id: 'fx-e2e-1',
    round: 1,
    date: league.currentDate,
    homeId: 'arsenal',
    awayId: 'bayern',
    status: 'scheduled',
  };

  let session = createLiveMatchSession(league, fixture, allPlayers, { viewMode: 'auto-3d' });
  assert.equal(session.viewMode, 'auto-3d');

  // Force a 3D highlight trigger and verify shouldShow3DStage switches cleanly
  session.highlight3D = { active: true, type: 'goal', remainingTicks: 5, label: 'TOR CHANCE' };
  assert.equal(shouldShow3DStage(session), true);

  // Advance a few minutes and verify overlay renders transparent scoreboard image
  stepLiveMatchMinute(session);
  const overlayHtml = renderLiveMatchOverlay(session, league);
  assert.ok(
    overlayHtml.includes('data-testid="live-broadcast-scoreboard"') || overlayHtml.includes('/assets/ui/broadcast-scoreboard.png'),
    'Broadcast scoreboard must be rendered',
  );
  assert.ok(
    fs.existsSync(path.resolve('public/assets/ui/broadcast-scoreboard.png')),
    'Transparent broadcast-scoreboard.png asset must exist on disk',
  );

  // Safe Node no-ops for 3D WebGL & WebAudio atmosphere
  assert.doesNotThrow(() => {
    mountLiveMatch3D(null, session);
    updateLiveMatch3D(null, session);
    unmountLiveMatch3D(null);
    startMatchAtmosphere();
    triggerCrowdEvent('goal');
    setMatchAtmosphereMuted(true);
    stopMatchAtmosphere();
  });

  // Switch to explicit 2D and back to 3D
  setLiveMatchViewMode(session, '2d');
  assert.equal(shouldShow3DStage(session), false);
  setLiveMatchViewMode(session, '3d');
  assert.equal(shouldShow3DStage(session), true);

  // Apply match result to league cleanly
  session.phase = 'fulltime';
  session.minute = 90;
  session.home.score = 2;
  session.away.score = 1;
  const applied = applyLiveMatchToLeague(league, session);
  assert.equal(applied.error, undefined);
  assert.ok(Array.isArray(applied.league.matchHistory));
});

test('Wave 5 E2E [4+5]: Club Relations + Untouchable Penalty + Inquiries -> Face-to-Face Office + Bonus Clause Payout', () => {
  let { league, allPlayers } = buildIntegratedWave5League();

  // 1. Default relationship (50) blocks CPU Face-to-Face
  assert.equal(getClubRelationship(league, 'arsenal', 'bayern').score, 50);
  assert.equal(canStartFaceToFaceNegotiation(league, 'arsenal', 'bayern').allowed, false);

  // 2. Untouchable check on Harry Kane & un-asked bid triggers sharp relationship penalty (-18..-25)
  const kane = allPlayers.find((p) => p.id === 'p-b-st');
  assert.equal(isPlayerUntouchable(league, kane, 'bayern'), true);

  const callRes = createCall(league, 'arsenal', 'bayern', {
    callId: 'call-e2e-kane',
    now: '2026-08-10T10:00:00Z',
  });
  league = callRes.league;
  const acceptedCall = respondToCall(league, 'call-e2e-kane', 'bayern', 'accept', '2026-08-10T10:01:00Z');
  league = acceptedCall.league;
  const unaskedBid = submitOffer(league, 'call-e2e-kane', 'arsenal', {
    fee: 95,
    playerId: 'p-b-st',
    playerName: kane.name,
  }, '2026-08-10T10:02:00Z');
  assert.ok(unaskedBid.relationshipPenalty, 'Direct bid on untouchable without prior inquiry must trigger penalty');
  league = unaskedBid.league;
  assert.ok(getClubRelationship(league, 'arsenal', 'bayern').score <= 32);

  // 3. Club & Player Inquiries: Nein for untouchable, < marketValue for unhappy Gnabry, > marketValue for normal starter
  const inqKane = inquireClubAboutPlayer(league, 'arsenal', 'bayern', 'p-b-st', { allPlayers, currentDate: league.currentDate });
  assert.equal(inqKane.willing, false);
  assert.equal(inqKane.answer, 'Nein');

  const inqGnabry = inquireClubAboutPlayer(league, 'arsenal', 'bayern', 'p-b-lw', { allPlayers, currentDate: league.currentDate });
  assert.equal(inqGnabry.willing, true);
  assert.ok(inqGnabry.minAskingPrice < inqGnabry.marketValue, 'Unhappy player asking price must drop below market value');
  league = inqGnabry.league;

  const inqDavies = inquireClubAboutPlayer(league, 'arsenal', 'bayern', 'p-b-lb', { allPlayers, currentDate: league.currentDate });
  assert.equal(inqDavies.willing, true);
  assert.ok(inqDavies.minAskingPrice > inqDavies.marketValue, 'Normal starter asking price must exceed market value');
  league = inqDavies.league;

  const playerInterest = inquirePlayerInterest(league, 'arsenal', 'p-b-lw', { allPlayers });
  assert.equal(playerInterest.interested, true);
  assert.ok(['Begeistert', 'Interessiert'].includes(playerInterest.level));

  // 4. Improve relationship to >= 65 -> unlocks Face-to-Face Office negotiation
  league = adjustClubRelationship(league, 'arsenal', 'bayern', 45, 'Strategische Kooperation').league;
  assert.ok(getClubRelationship(league, 'arsenal', 'bayern').score >= 65);
  assert.equal(canStartFaceToFaceNegotiation(league, 'arsenal', 'bayern').allowed, true);

  // 5. Open Face-to-Face session for Serge Gnabry, toggle desk paper, submit fair offer with Goal Bonus
  const f2fCreated = createFaceToFaceSession(league, {
    buyerTeamId: 'arsenal',
    sellerTeamId: 'bayern',
    playerId: 'p-b-lw',
  });
  assert.equal(f2fCreated.error, undefined);
  league = f2fCreated.league;
  const sessionId = f2fCreated.session.id;

  const toggled = toggleFaceToFacePaper(league, sessionId);
  league = toggled.league;
  assert.equal(toggled.session.paperOpen, true);

  const modalHtml = renderFaceToFaceModal(league, toggled.session, { activeManagerTeamId: 'arsenal', allPlayers });
  assert.ok(modalHtml.includes('/assets/ui/office-negotiation-scene.jpg'));
  assert.ok(modalHtml.includes('data-action="toggle-f2f-paper"'));
  assert.ok(modalHtml.includes('data-action="submit-f2f-offer"'));

  const offerRes = submitFaceToFaceOffer(league, sessionId, 'arsenal', {
    baseFeeM: 42,
    bonuses: { goalBonus: { threshold: 10, amountM: 3.0 } },
    note: 'Sofortiger Abschluss mit Torbonus',
  });
  assert.equal(offerRes.error, undefined);
  league = offerRes.league;

  // If CPU countered instead of instant-accepting, buyer accepts CPU's counteroffer
  if (offerRes.session.status === 'active') {
    const accRes = acceptFaceToFaceOffer(league, sessionId, 'arsenal');
    assert.equal(accRes.error, undefined);
    league = accRes.league;
  }

  assert.ok((league.activeBonusClauses || []).length >= 1, 'Accepted F2F deal must register active bonus clauses');

  // 6. Trigger goal bonus milestone & verify automatic payout without double-paying
  const bayernBefore = league.teams.find((t) => t.id === 'bayern').budget;
  league.playerStats['p-b-lw'] = { goals: 12, assists: 4, starts: 15, cleanSheets: 0 };
  const payout1 = evaluateActiveBonusClauses(league);
  league = payout1.league;
  assert.ok(payout1.triggered.length >= 1, 'Goal bonus clause should trigger once 12 >= 10 goals');
  const bayernAfter1 = league.teams.find((t) => t.id === 'bayern').budget;
  assert.ok(bayernAfter1 > bayernBefore, 'Seller budget must increase by bonus payout');

  const payout2 = evaluateActiveBonusClauses(league);
  assert.equal(payout2.triggered.length, 0, 'Paid bonus clause must never double-pay');

  const bonusPanelHtml = renderActiveBonusClausesPanel(league, 'arsenal');
  assert.ok(bonusPanelHtml.includes('Serge Gnabry') || bonusPanelHtml.includes('Bonus'));
});

test('Wave 5 E2E [6+7]: Player Morale Media Escalation + Rival Offers + FM26 Kerngruppen Mentoring, Language & Solidarity', () => {
  let { league, allPlayers } = buildIntegratedWave5League();

  // Put ST Kai Havertz in GK (out of position) to trigger morale collapse
  league.squads.arsenal.starters.GK = 'p-a-st';
  league.squads.arsenal.starters.ST = 'p-a-gk';

  for (let week = 1; week <= 6; week += 1) {
    const tick = evaluateAllTeamsMorale(league, {
      currentDate: `2026-09-${String(week * 4).padStart(2, '0')}`,
      allPlayers,
      randomFn: () => 0.99,
    });
    league = tick.league;
  }

  const havertzMorale = getPlayerMorale(league, 'p-a-st', 'arsenal');
  assert.ok(havertzMorale.score <= 45, `Out-of-position Havertz morale should drop sharply, got ${havertzMorale.score}`);

  // Force crisis threshold <= 25 to verify media escalation + rival offers
  league.playerMorale['p-a-st'].score = 20;
  const crisisTick = evaluateAllTeamsMorale(league, {
    currentDate: '2026-10-05',
    allPlayers,
    randomFn: () => 0.99,
  });
  league = crisisTick.league;
  assert.ok(
    (league.news || []).some((n) => (n.text || n.headline || n.title || n.body || '').includes('Havertz')),
    'Morale <= 25 must trigger a media escalation news article',
  );
  assert.ok(
    (league.mailItems || []).some((m) => (m.subject || m.body || m.text || '').includes('Havertz')),
    'Morale <= 25 must attract incoming rival CPU transfer offers in mail inbox',
  );

  // FM26 Kerngruppen: create 3-player Mentoring pod (1 Kerngruppe mentor + 2 young mentees)
  league = ensureTeamSocialGroups(league, 'arsenal', allPlayers).league;
  const socialEntries = Object.entries(league.socialGroups.arsenal.players);
  const coreIds = socialEntries.filter(([, entry]) => entry.group === 'core').map(([id]) => id);
  const nonCoreIds = socialEntries.filter(([, entry]) => entry.group !== 'core').map(([id]) => id);
  const coreLeaderId = coreIds[0];
  assert.ok(coreLeaderId, 'Arsenal must have at least one Kerngruppe leader');
  assert.ok(nonCoreIds.length >= 2, 'Arsenal must have at least two non-core mentees');

  const podRes = createMentoringGroup(league, 'arsenal', {
    mentorId: coreLeaderId,
    menteeIds: [nonCoreIds[0], nonCoreIds[1]],
    allPlayers,
  });
  assert.equal(podRes.error, undefined);
  league = podRes.league;

  // Language course for foreign youth player
  league.socialGroups.arsenal.players['p-a-youth-jp'].languageBarrier = true;
  const langRes = enrollLanguageCourse(league, 'arsenal', 'p-a-youth-jp', { allPlayers });
  assert.equal(langRes.error, undefined);
  league = langRes.league;

  // Tick social groups 28 days to complete language course & advance mentoring bond
  const ticked = tickSocialGroups(league, 'arsenal', { daysPassed: 28, allPlayers });
  league = ticked.league;
  assert.ok(ticked.coursesCompleted.includes('p-a-youth-jp'), 'Language course should complete after 28 days');
  assert.equal(league.socialGroups.arsenal.players['p-a-youth-jp'].languageBarrier, false);

  // Solidarity backlash when mistreating a Kerngruppe leader
  const secondCoreId = coreIds[1];
  const secondCoreBefore = secondCoreId ? getPlayerMorale(league, secondCoreId, 'arsenal').score : null;
  const conflictRes = handleCoreGroupConflict(league, 'arsenal', coreLeaderId, { reason: 'benched', allPlayers });
  league = conflictRes.league;
  if (secondCoreId && secondCoreBefore !== null) {
    const secondCoreAfter = getPlayerMorale(league, secondCoreId, 'arsenal').score;
    assert.ok(secondCoreAfter < secondCoreBefore, 'Kerngruppe solidarity backlash must lower fellow core leaders morale');
  }

  // Render Kabine & Kerngruppen view cleanly with zero emojis
  const dynamicsHtml = renderDynamicsView(league, allPlayers, 'arsenal');
  assert.ok(dynamicsHtml.includes('Kerngruppe'));
  assert.ok(dynamicsHtml.includes('Mentoring'));
  assert.ok(dynamicsHtml.includes('Sprachkurs'));
});
