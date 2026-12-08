import test from 'node:test';
import assert from 'node:assert/strict';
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
  approveHumanFixture,
  buildSchedule,
  simulateConsentedHumanFixture,
  simulateEntireSeason,
  simulateThroughDate,
} from '../src/calendar-core.mjs';
import { renderCalendarView } from '../src/calendar-view.mjs';

function buildMultiHumanLeague(humanIndices = [0, 1, 29]) {
  const humanSet = new Set(humanIndices);
  const teams = Array.from({ length: 30 }, (_, index) => ({
    id: `t${index + 1}`,
    name: `Club ${index + 1}`,
    managerType: humanSet.has(index) ? 'human' : 'cpu',
    managerName: humanSet.has(index) ? (index === humanIndices[0] ? 'Admin' : `Spieler ${index + 1}`) : `CPU ${index + 1}`,
  }));
  return {
    season: '2026/27',
    adminName: 'Admin',
    teams,
    draft: { picks: [] },
    schedule: buildSchedule(teams, '2026-08-01', '2026/27'),
    currentDate: '2026-07-31',
    matchHistory: [],
  };
}

test('canAdminSimulate strictly allows only the League Admin (first human manager)', () => {
  const league = buildMultiHumanLeague([0, 1, 29]);
  assert.equal(canAdminSimulate(league, 't1'), true);
  assert.equal(canAdminSimulate(league, 't2'), false);
  assert.equal(canAdminSimulate(league, 't30'), false);
  assert.equal(canAdminSimulate(league, 't5'), false);
  assert.equal(canAdminSimulate(league, ''), false);
  assert.equal(canAdminSimulate(null, 't1'), false);
});

test('non-admin managers are strictly rejected by simulateThroughDate, simulateEntireSeason, and full-season consent creation', () => {
  const league = buildMultiHumanLeague([0, 1, 29]);

  // Non-admin simulateThroughDate with actorTeamId is rejected even if isHost/bypassHumanLock are passed
  const stepRes = simulateThroughDate(league, '2026-08-01', { actorTeamId: 't2', isHost: true, bypassHumanLock: true });
  assert.ok(stepRes.error);
  assert.equal(stepRes.unauthorized, true);

  // Empty actorTeamId is also rejected when actorTeamId is checked
  const emptyActorRes = simulateThroughDate(league, '2026-08-01', { actorTeamId: '' });
  assert.ok(emptyActorRes.error);
  assert.equal(emptyActorRes.unauthorized, true);

  // Non-admin simulateEntireSeason is rejected
  const seasonNonAdmin = simulateEntireSeason(league, { actorTeamId: 't2' });
  assert.ok(seasonNonAdmin.error);
  assert.equal(seasonNonAdmin.unauthorized, true);

  // Default simulateEntireSeason without isHost: true is rejected (no longer defaults to isHost=true)
  const seasonNoOptions = simulateEntireSeason(league);
  assert.ok(seasonNoOptions.error);
  assert.equal(seasonNoOptions.unauthorized, true);

  // Non-admin cannot create full-season consent request
  const consentRes = createSimConsentRequest(league, { type: 'full-season', actorTeamId: 't2', now: 1_000_000 });
  assert.ok(consentRes.error);
  assert.equal(consentRes.unauthorized, true);
});

test('full-season consent requires ALL human managers within 60 seconds and solo admin is immediately approved', () => {
  assert.equal(SIM_CONSENT_TIMEOUT_MS, 60_000);

  // Solo human league: admin immediately approved
  const soloLeague = buildMultiHumanLeague([0]);
  const soloReq = createSimConsentRequest(soloLeague, { type: 'full-season', actorTeamId: 't1', now: 5_000 });
  assert.equal(soloReq.error, undefined);
  assert.equal(soloReq.allAccepted, true);
  assert.equal(soloReq.request.status, 'approved');
  const soloSim = simulateEntireSeason(soloReq.league, { actorTeamId: 't1', consentRequestId: soloReq.request.id, now: 6_000 });
  assert.equal(soloSim.error, undefined);
  assert.equal(soloSim.league.matchHistory.length, 870);

  // Multi-human league (3 humans: t1 admin, t2, t30)
  const multiLeague = buildMultiHumanLeague([0, 1, 29]);
  const t0 = 1_700_000_000_000;

  // Admin cannot run simulateEntireSeason without all-human consent
  const blockedSeason = simulateEntireSeason(multiLeague, { actorTeamId: 't1', now: t0 });
  assert.ok(blockedSeason.error);
  assert.equal(blockedSeason.requiresSimConsent, true);

  // Admin initiates 60s full-season consent request -> Admin auto-accepted, others pending
  const created = createSimConsentRequest(multiLeague, { type: 'full-season', actorTeamId: 't1', now: t0 });
  assert.equal(created.error, undefined);
  assert.equal(created.allAccepted, false);
  assert.equal(created.request.status, 'pending');
  assert.equal(created.request.expiresAt, t0 + 60_000);
  assert.deepEqual(created.request.requiredTeamIds, ['t1', 't2', 't30']);
  assert.equal(created.request.approvals.t1, 'accepted');
  assert.equal(created.request.approvals.t2, 'pending');
  assert.equal(created.request.approvals.t30, 'pending');

  // Check active consent view for t2 after 12 seconds (48s left)
  const activeForT2 = getActiveSimConsentForManager(created.league, 't2', { now: t0 + 12_000 });
  assert.ok(activeForT2);
  assert.equal(activeForT2.remainingSeconds, 48);
  assert.equal(activeForT2.needsMyResponse, true);
  assert.equal(activeForT2.acceptedCount, 1);
  assert.equal(activeForT2.totalRequired, 3);

  // Call-style Dynamic Island renders countdown, progress pills, and accept/decline buttons
  const islandHtml = renderSimConsentCallIsland(created.league, 't2', { now: t0 + 12_000 });
  assert.match(islandHtml, /sim-consent-call-island/);
  assert.match(islandHtml, /48s/);
  assert.match(islandHtml, /data-action="respond-sim-consent"/);
  assert.match(islandHtml, /data-decision="accept"/);
  assert.match(islandHtml, /data-decision="decline"/);
  assert.match(islandHtml, /Annehmen/);
  assert.match(islandHtml, /Ablehnen/);

  // t2 accepts -> still pending waiting for t30
  const afterT2 = respondToSimConsent(created.league, created.request.id, 't2', 'accept', { now: t0 + 20_000 });
  assert.equal(afterT2.error, undefined);
  assert.equal(afterT2.status, 'pending');
  assert.equal(afterT2.allAccepted, false);
  assert.equal(isSimConsentApproved(afterT2.league, { type: 'full-season', requestId: created.request.id }), false);

  // Still cannot simulate entire season until t30 accepts
  const stillBlocked = simulateEntireSeason(afterT2.league, { actorTeamId: 't1', consentRequestId: created.request.id, now: t0 + 25_000 });
  assert.ok(stillBlocked.error);
  assert.equal(stillBlocked.requiresSimConsent, true);

  // t30 accepts within 60s -> status becomes approved!
  const afterT30 = respondToSimConsent(afterT2.league, created.request.id, 't30', 'accept', { now: t0 + 40_000 });
  assert.equal(afterT30.error, undefined);
  assert.equal(afterT30.status, 'approved');
  assert.equal(afterT30.allAccepted, true);
  assert.equal(isSimConsentApproved(afterT30.league, { type: 'full-season', requestId: created.request.id }), true);

  // Now Admin executes full season simulation and completes all 870 fixtures!
  const fullSim = simulateEntireSeason(afterT30.league, { actorTeamId: 't1', consentRequestId: created.request.id, now: t0 + 41_000 });
  assert.equal(fullSim.error, undefined);
  assert.equal(fullSim.league.matchHistory.length, 870);
  assert.ok(fullSim.league.schedule.every((f) => f.status === 'completed'));
});

test('single decline immediately cancels a pending consent request', () => {
  const league = buildMultiHumanLeague([0, 1, 29]);
  const t0 = 1_700_000_000_000;
  const created = createSimConsentRequest(league, { type: 'full-season', actorTeamId: 't1', now: t0 });

  const declined = respondToSimConsent(created.league, created.request.id, 't2', 'decline', { now: t0 + 15_000 });
  assert.equal(declined.error, undefined);
  assert.equal(declined.status, 'declined');
  assert.equal(declined.request.approvals.t2, 'declined');

  // Subsequent responses are rejected because the request is already declined
  const lateAccept = respondToSimConsent(declined.league, created.request.id, 't30', 'accept', { now: t0 + 18_000 });
  assert.ok(lateAccept.error);

  // Active consent banner is no longer shown
  assert.equal(getActiveSimConsentForManager(declined.league, 't30', { now: t0 + 18_000 }), null);
  assert.equal(renderSimConsentCallIsland(declined.league, 't30', { now: t0 + 18_000 }), '');

  // Full season sim remains blocked
  const simRes = simulateEntireSeason(declined.league, { actorTeamId: 't1', consentRequestId: created.request.id, now: t0 + 20_000 });
  assert.ok(simRes.error);
  assert.equal(simRes.requiresSimConsent, true);
});

test('60-second consent request expires cleanly at now + 61_000', () => {
  const league = buildMultiHumanLeague([0, 1, 29]);
  const t0 = 1_700_000_000_000;
  const created = createSimConsentRequest(league, { type: 'full-season', actorTeamId: 't1', now: t0 });

  // Before expiry (at +59s) it is still active
  const beforeExpiry = expireStaleSimConsent(created.league, { now: t0 + 59_000 });
  assert.equal(beforeExpiry.expired, false);
  assert.equal(beforeExpiry.request.status, 'pending');

  // At +61_000 it expires via expireStaleSimConsent
  const expired = expireStaleSimConsent(created.league, { now: t0 + 61_000 });
  assert.equal(expired.expired, true);
  assert.equal(expired.request.status, 'expired');

  // Responding after expiry (+61_000) also transitions to expired and returns an error
  const lateRespond = respondToSimConsent(created.league, created.request.id, 't2', 'accept', { now: t0 + 61_000 });
  assert.ok(lateRespond.error);
  assert.equal(lateRespond.expired, true);
  assert.equal(lateRespond.request.status, 'expired');

  // getActiveSimConsentForManager returns null after expiry
  assert.equal(getActiveSimConsentForManager(created.league, 't2', { now: t0 + 61_000 }), null);
});

test('human-vs-human fixture requires mandatory dual consent even when Admin tries to simulate', () => {
  const league = buildMultiHumanLeague([0, 1, 29]);
  const t0 = 1_700_000_000_000;

  // On 2026-08-01, t1 (human Admin) vs t30 (human) is scheduled in round 1
  const hvhFixture = league.schedule.find((f) => f.date === '2026-08-01' && ((f.homeId === 't1' && f.awayId === 't30') || (f.homeId === 't30' && f.awayId === 't1')));
  assert.ok(hvhFixture, 'Expected t1 vs t30 human fixture on round 1');

  // Admin CANNOT silently bypass human-vs-human fixture even with bypassHumanLock: true & isHost: true when actorTeamId is enforced
  const adminAttempt = simulateThroughDate(league, '2026-08-09', {
    actorTeamId: 't1',
    isHost: true,
    bypassHumanLock: true,
    now: t0,
  });
  assert.equal(adminAttempt.error, undefined);
  assert.equal(adminAttempt.league.currentDate, '2026-08-01');
  assert.equal(adminAttempt.summary.blockedByHumanMatch, true);
  assert.equal(adminAttempt.summary.stoppedEarlyAtHumanGate, true);
  const stillOpen = adminAttempt.league.schedule.find((f) => f.id === hvhFixture.id);
  assert.equal(stillOpen.status, 'awaiting-human');

  // Admin cannot unilaterally forge dual approval via approveBoth: true
  const forgedBoth = approveHumanFixture(adminAttempt.league, hvhFixture.id, 't1', { approveBoth: true });
  assert.ok(forgedBoth.error);
  assert.equal(forgedBoth.requiresSimConsent, true);

  // Admin cannot directly simulate the human fixture without both parties consenting
  const unconsentedDirect = simulateConsentedHumanFixture(adminAttempt.league, hvhFixture.id, { actorTeamId: 't1', now: t0 });
  assert.ok(unconsentedDirect.error);
  assert.equal(unconsentedDirect.requiresSimConsent, true);

  // Create 60s human-match consent request from t1 -> t1 accepted, t30 pending
  const reqRes = createSimConsentRequest(adminAttempt.league, {
    type: 'human-match',
    actorTeamId: 't1',
    fixtureId: hvhFixture.id,
    now: t0,
  });
  assert.equal(reqRes.error, undefined);
  assert.equal(reqRes.request.status, 'pending');
  assert.deepEqual(reqRes.request.requiredTeamIds.sort(), ['t1', 't30']);
  assert.equal(reqRes.request.approvals.t1, 'accepted');
  assert.equal(reqRes.request.approvals.t30, 'pending');

  // Uninvolved 3rd human manager (t2) is NOT shown this 1v1 call island and cannot vote
  assert.equal(getActiveSimConsentForManager(reqRes.league, 't2', { now: t0 + 5_000 }), null);
  const unauthorizedVote = respondToSimConsent(reqRes.league, reqRes.request.id, 't2', 'accept', { now: t0 + 5_000 });
  assert.ok(unauthorizedVote.error);

  // Opponent t30 accepts within 60s -> approved & fixture unlocked
  const accepted = respondToSimConsent(reqRes.league, reqRes.request.id, 't30', 'accept', { now: t0 + 10_000 });
  assert.equal(accepted.error, undefined);
  assert.equal(accepted.status, 'approved');
  assert.equal(accepted.allAccepted, true);

  // Non-admin still cannot trigger the simulation even after consent!
  const nonAdminSim = simulateConsentedHumanFixture(accepted.league, hvhFixture.id, {
    actorTeamId: 't30',
    consentRequestId: reqRes.request.id,
    now: t0 + 11_000,
  });
  assert.ok(nonAdminSim.error);
  assert.equal(nonAdminSim.unauthorized, true);

  // Admin CAN now simulate past 2026-08-01 cleanly (or simulate the consented fixture directly)
  const unlocked = simulateThroughDate(accepted.league, '2026-08-05', {
    actorTeamId: 't1',
    consentRequestId: reqRes.request.id,
    now: t0 + 12_000,
  });
  assert.equal(unlocked.error, undefined);
  const completedFixture = unlocked.league.schedule.find((f) => f.id === hvhFixture.id);
  assert.equal(completedFixture.status, 'completed');
  assert.equal(typeof completedFixture.homeScore, 'number');
  assert.equal(typeof completedFixture.awayScore, 'number');
});

test('renderCalendarView enforces strict admin lock and renders 60s consent UI on human fixtures and full-season controls', () => {
  const league = buildMultiHumanLeague([0, 1, 29]);

  // Non-admin cannot unlock controls even if canAdvance: true was passed alongside non-admin activeManagerTeamId
  const nonAdminHtml = renderCalendarView({
    league,
    selectedDate: '2026-08-01',
    canAdvance: true,
    activeManagerTeamId: 't2',
  });
  assert.match(nonAdminHtml, /NUR LIGA-ADMIN SIMULIERT/);
  assert.doesNotMatch(nonAdminHtml, /data-action="simulate-calendar"/);
  assert.match(nonAdminHtml, /Tagesfortschritt.*Synchronisationsleiste/);
  assert.doesNotMatch(nonAdminHtml, /data-action="simulate-entire-season"/);

  // Admin sees full-season button noting admin + all-players 60s consent, plus 60s consent button on 1v1 fixtures
  const adminHtml = renderCalendarView({
    league,
    selectedDate: '2026-08-01',
    canAdvance: true,
    activeManagerTeamId: 't1',
  });
  assert.match(adminHtml, /data-action="request-human-match-sim-consent"/);
  assert.match(adminHtml, /Sim-Anfrage senden \(60s\)/);
  assert.match(adminHtml, /Ganze Saison simulieren/);
  assert.match(adminHtml, /Admin \+ (Zustimmung )?alle(r)? 3 Spieler/);
  assert.doesNotMatch(adminHtml, /data-action="approve-human-fixture-both"/);
});
