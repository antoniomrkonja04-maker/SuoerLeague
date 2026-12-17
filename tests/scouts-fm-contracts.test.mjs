import test from 'node:test';
import assert from 'node:assert/strict';

import {
  advanceScoutContractsAndOffers,
  computeScoutEconomics,
  ensureLeagueScoutsInitialized,
  submitScoutContractOffer,
} from '../src/scouts-core.mjs';
import { renderScoutsNetworkPanel } from '../src/transfer-hub-view.mjs';
import { collectImportantNotifications } from '../src/notifications-core.mjs';
import { getAllowedViewsForPhase, inferCareerPhase } from '../src/career-phase-core.mjs';

function makeScoutLeague() {
  return ensureLeagueScoutsInitialized({
    name: 'Super League',
    currentDate: '2026-08-10',
    teams: [
      { id: 'club-1', name: 'FC Bayern', managerType: 'human', budget: 150, prestige: 90 },
      { id: 'club-2', name: 'Real Madrid', managerType: 'human', budget: 180, prestige: 92 },
      { id: 'club-3', name: 'Arsenal', managerType: 'cpu', budget: 140, prestige: 85 },
    ],
  }).league;
}

test('submitScoutContractOffer queues next-day decision and resolves highest bid on next day', () => {
  const league = makeScoutLeague();
  const freeScout = league.scouts.find((s) => !s.clubId);
  assert.ok(freeScout);
  const econ = computeScoutEconomics(freeScout);

  const bid1 = submitScoutContractOffer(league, 'club-1', freeScout.id, {
    role: 'regional',
    offeredSalary: econ.annualSalary * 1.05,
    contractYears: 3,
    signingBonus: 0.2,
  });
  assert.ok(!bid1.error);
  assert.equal(bid1.offer.resolvesOnDate, '2026-08-11');
  // Still free until next day!
  assert.equal(bid1.league.scouts.find((s) => s.id === freeScout.id).clubId, null);

  const bid2 = submitScoutContractOffer(bid1.league, 'club-2', freeScout.id, {
    role: 'chief',
    offeredSalary: econ.annualSalary * 1.5,
    contractYears: 4,
    signingBonus: 0.8,
  });
  assert.ok(!bid2.error);

  const resolved = advanceScoutContractsAndOffers(bid2.league, {
    currentDate: '2026-08-11',
    allowCpuPoaching: false,
  });
  const updatedScout = resolved.league.scouts.find((s) => s.id === freeScout.id);
  assert.equal(updatedScout.clubId, 'club-2');
  assert.equal(resolved.league.scoutOffers.length, 0);
  assert.ok(resolved.league.scoutOfferHistory.some((h) => h.teamId === 'club-1' && h.status === 'outbid'));
});

test('poaching sets poachInterest, allows counter-offer retention, or steals scout next day', () => {
  const league = makeScoutLeague();
  const club1Scout = league.scouts.find((s) => s.clubId === 'club-1');
  assert.ok(club1Scout);
  const econ = computeScoutEconomics(club1Scout);

  // Rival submits poach offer
  const poach = submitScoutContractOffer(league, 'club-2', club1Scout.id, {
    role: 'chief',
    offeredSalary: econ.poachSalaryThreshold * 1.25,
    buyoutFee: econ.buyoutFee * 1.2,
    contractYears: 4,
  });
  assert.ok(!poach.error);
  assert.ok(poach.league.scouts.find((s) => s.id === club1Scout.id).poachInterest);

  // Notification surfaces poach alert
  const alerts = collectImportantNotifications(poach.league, [], 'club-1');
  assert.ok(alerts.some((a) => a.kicker === 'ABWERBE-ALARM'));

  // Case 1: Uncountered -> stolen on next day and seller receives buyout
  const beforeSellerBudget = poach.league.teams.find((t) => t.id === 'club-1').budget;
  const stolen = advanceScoutContractsAndOffers(poach.league, {
    currentDate: '2026-08-11',
    allowCpuPoaching: false,
  });
  assert.equal(stolen.league.scouts.find((s) => s.id === club1Scout.id).clubId, 'club-2');
  assert.ok(stolen.league.teams.find((t) => t.id === 'club-1').budget > beforeSellerBudget);

  // Case 2: Counter-offer retains scout
  const counter = submitScoutContractOffer(poach.league, 'club-1', club1Scout.id, {
    role: 'chief',
    offeredSalary: econ.poachSalaryThreshold * 1.4,
    contractYears: 4,
    signingBonus: 1.0,
    releaseClause: 'protected',
  });
  assert.ok(!counter.error);
  const retained = advanceScoutContractsAndOffers(counter.league, {
    currentDate: '2026-08-11',
    allowCpuPoaching: false,
  });
  assert.equal(retained.league.scouts.find((s) => s.id === club1Scout.id).clubId, 'club-1');
  assert.equal(retained.league.scouts.find((s) => s.id === club1Scout.id).poachInterest, null);
});

test('renderScoutsNetworkPanel renders 3 tabs, pending strip, and FM contract modal', () => {
  const league = makeScoutLeague();
  const freeScout = league.scouts.find((s) => !s.clubId);
  const withBid = submitScoutContractOffer(league, 'club-1', freeScout.id, {
    role: 'regional',
    offeredSalary: 1.5,
    contractYears: 3,
  }).league;

  const html = renderScoutsNetworkPanel({
    league: withBid,
    activeManagerTeamId: 'club-1',
    scoutScope: 'free',
    scoutContractModal: { scoutId: freeScout.id, mode: 'hire' },
  });

  assert.ok(html.includes('In meinem Verein'));
  assert.ok(html.includes('Arbeitslos'));
  assert.ok(html.includes('Unter Vertrag bei anderen Teams'));
  assert.ok(html.includes('data-testid="scouts-pending-offers"'));
  assert.ok(html.includes('data-testid="scout-contract-modal"'));
  assert.ok(html.includes('data-scout-contract-form'));
});

test('inferCareerPhase transitions PRESEASON_DRAFT to SEASON and unlocks season tabs when draft is completed', () => {
  const league = {
    name: 'Super League',
    careerPhase: 'PRESEASON_DRAFT',
    teams: [{ id: 'club-1', name: 'FC Bayern', managerType: 'human' }],
    draft: { completed: true, picks: [] },
    config: { tierCount: 3 },
  };
  assert.equal(inferCareerPhase(league, []), 'SEASON');
  const allowed = getAllowedViewsForPhase(league, []);
  for (const view of ['overview', 'calendar', 'transfers', 'scouting', 'news', 'table', 'mail']) {
    assert.ok(allowed.has(view), `Expected ${view} to be unlocked in SEASON`);
  }
});
