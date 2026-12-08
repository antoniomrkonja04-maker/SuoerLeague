import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeScoutEconomics,
  ensureLeagueScoutsInitialized,
  getScoutDisplayInfo,
  getTeamScoutSummary,
  hireFreeScout,
  offerScoutRetentionContract,
  poachScoutFromClub,
  triggerRivalScoutPoachInterest,
} from '../src/scouts-core.mjs';
import {
  analyzeSquadPlanningHeatmap,
  urgencyToHeatMeta,
} from '../src/squad-planning-core.mjs';
import { generateRandomTalents } from '../src/scouting-talent-core.mjs';

function createLeagueFixture() {
  return {
    name: 'Super League Test',
    season: '2026/27',
    currentDate: '2026-08-12',
    adminName: 'Admin',
    teams: [
      { id: 'arsenal', name: 'Arsenal', managerName: 'Admin', managerType: 'human', budget: 180 },
      { id: 'bayern', name: 'Bayern München', managerName: 'CPU 1', managerType: 'cpu', budget: 160 },
      { id: 'real', name: 'Real Madrid', managerName: 'CPU 2', managerType: 'cpu', budget: 190 },
    ],
    draft: {
      order: ['arsenal', 'bayern', 'real'],
      picks: [
        { playerId: 'p-gk', playerName: 'David Raya', position: 'GK', rating: 86, age: 29, teamId: 'arsenal', teamName: 'Arsenal' },
        { playerId: 'p-rw', playerName: 'Bukayo Saka', position: 'RW', rating: 89, age: 24, teamId: 'arsenal', teamName: 'Arsenal' },
        { playerId: 'p-st-weak', playerName: 'Backup Striker', position: 'ST', rating: 72, age: 33, teamId: 'arsenal', teamName: 'Arsenal' },
        { playerId: 'p-st-star', playerName: 'Harry Kane', position: 'ST', rating: 91, age: 31, teamId: 'bayern', teamName: 'Bayern München' },
        { playerId: 'p-cm-star', playerName: 'Jude Bellingham', position: 'CM', rating: 90, age: 21, teamId: 'real', teamName: 'Real Madrid' },
        { playerId: 'p-cb-star', playerName: 'Antonio Rüdiger', position: 'CB', rating: 88, age: 31, teamId: 'real', teamName: 'Real Madrid' },
      ],
    },
    squads: {
      arsenal: {
        formation: '4-3-3',
        starters: {
          GK: 'p-gk',
          RW: 'p-rw',
          ST: 'p-st-weak',
        },
      },
    },
    scouting: {},
    contracts: {},
    transfers: [],
    calls: [],
  };
}

test('Scouts pool creates unique scouts with fog-of-war OVR hidden until hired', () => {
  const league0 = createLeagueFixture();
  const { league, scouts } = ensureLeagueScoutsInitialized(league0);

  // Zero duplicate scout IDs or names
  const idSet = new Set(scouts.map((s) => s.id));
  const nameSet = new Set(scouts.map((s) => s.name));
  assert.equal(idSet.size, scouts.length);
  assert.equal(nameSet.size, scouts.length);
  assert.ok(scouts.length >= 40);

  // Find a free agent scout and verify fog-of-war hides exact OVR
  const freeScout = scouts.find((s) => !s.clubId);
  assert.ok(freeScout, 'Expected at least one free agent scout');
  const beforeInfo = getScoutDisplayInfo(league, 'arsenal', freeScout);
  assert.equal(beforeInfo.exactOvrKnown, false);
  assert.equal(beforeInfo.exactOvr, null);
  assert.match(beforeInfo.displayedOvr, /^\d+–\d+$/);

  // Higher OVR scouts cost more than lower OVR scouts
  const lowEcon = computeScoutEconomics(72);
  const highEcon = computeScoutEconomics(92);
  assert.ok(highEcon.hireFee > lowEcon.hireFee * 3);
  assert.ok(highEcon.annualSalary > lowEcon.annualSalary * 2);

  // Hire the free scout -> exact OVR is now revealed & scout belongs uniquely to arsenal
  const econ = computeScoutEconomics(freeScout);
  const hired = hireFreeScout(league, 'arsenal', freeScout.id, {
    offeredSalary: econ.annualSalary + 0.2,
    contractYears: 3,
  });
  assert.ok(!hired.error);
  assert.equal(hired.revealedOvr, freeScout.ovr);
  const hiredScout = hired.league.scouts.find((s) => s.id === freeScout.id);
  assert.equal(hiredScout.clubId, 'arsenal');

  const afterInfo = getScoutDisplayInfo(hired.league, 'arsenal', hiredScout);
  assert.equal(afterInfo.exactOvrKnown, true);
  assert.equal(afterInfo.displayedOvr, String(freeScout.ovr));

  // Late-joining human club in multiplayer also receives a starter scout when ensureLeagueScoutsInitialized runs
  const withLateHuman = structuredClone(hired.league);
  withLateHuman.teams.push({ id: 'chelsea', name: 'FC Chelsea', managerName: 'Player 2', managerType: 'human', budget: 150 });
  const ensuredLate = ensureLeagueScoutsInitialized(withLateHuman);
  assert.ok(
    ensuredLate.scouts.some((s) => s.clubId === 'chelsea'),
    'Late-joining multiplayer human club must receive a starter scout',
  );
});

test('Poaching employed scouts is difficult, triggers rival retention defense, and allows own retention contracts', () => {
  let { league } = ensureLeagueScoutsInitialized(createLeagueFixture());
  const rivalScout = league.scouts.find((s) => s.clubId && s.clubId !== 'arsenal');
  assert.ok(rivalScout, 'Expected a scout employed by a rival club');
  const prevClubId = rivalScout.clubId;

  // Lowball poaching offer gets blocked and rival club raises their scout salary & retention level
  const failedPoach = poachScoutFromClub(league, 'arsenal', rivalScout.id, {
    buyoutFee: 1.0,
    offeredSalary: (rivalScout.salary || 1) * 1.05,
    contractYears: 3,
  });
  assert.ok(!failedPoach.error);
  assert.equal(failedPoach.poached, false);
  assert.equal(failedPoach.rivalRetained, true);
  league = failedPoach.league;

  const defendedScout = league.scouts.find((s) => s.id === rivalScout.id);
  assert.equal(defendedScout.clubId, prevClubId);
  assert.ok(defendedScout.retentionLevel >= 2);

  // Strong decisive poaching offer succeeds and moves scout uniquely (no duplicate)
  const strongOffer = poachScoutFromClub(league, 'arsenal', rivalScout.id, {
    buyoutFee: failedPoach.requiredBuyout * 1.45,
    offeredSalary: failedPoach.requiredSalary * 1.35,
    contractYears: 4,
  });
  assert.ok(!strongOffer.error);
  assert.equal(strongOffer.poached, true);
  league = strongOffer.league;

  const matches = league.scouts.filter((s) => s.id === rivalScout.id);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].clubId, 'arsenal');

  // Trigger rival poach alert on own scout, then secure them with a better retention contract
  const alertRes = triggerRivalScoutPoachInterest(league, 'arsenal');
  assert.ok(alertRes.interest);
  league = alertRes.league;

  const summaryBefore = getTeamScoutSummary(league, 'arsenal');
  assert.ok(summaryBefore.poachAlerts.length >= 1);

  const retained = offerScoutRetentionContract(league, 'arsenal', alertRes.scout.id, {
    newSalary: alertRes.scout.salary + 0.8,
    additionalYears: 2,
  });
  assert.ok(!retained.error);
  assert.ok(retained.scout.retentionLevel > alertRes.scout.retentionLevel);
  assert.equal(retained.scout.poachInterest, null);
});

test('Squad planning heatmap marks missing/weak positions red and strong positions green, with Senior & Youth targets', () => {
  const league = createLeagueFixture();
  const talents = generateRandomTalents(12, { seed: 'youth-heatmap-test' });
  const players = [
    { id: 'p-gk', name: 'David Raya', position: 'GK', rating: 86, age: 29, club: 'Arsenal' },
    { id: 'p-rw', name: 'Bukayo Saka', position: 'RW', rating: 89, age: 24, club: 'Arsenal' },
    { id: 'p-st-weak', name: 'Backup Striker', position: 'ST', rating: 72, age: 33, club: 'Arsenal' },
    { id: 'p-st-star', name: 'Harry Kane', position: 'ST', rating: 91, age: 31, club: 'Bayern München' },
    { id: 'p-cm-star', name: 'Jude Bellingham', position: 'CM', rating: 90, age: 21, club: 'Real Madrid' },
    { id: 'p-cb-star', name: 'Antonio Rüdiger', position: 'CB', rating: 88, age: 31, club: 'Real Madrid' },
    ...talents,
  ];

  const seniorHeatmap = analyzeSquadPlanningHeatmap(league, 'arsenal', players, { youthOnly: false });
  assert.equal(seniorHeatmap.slots.length, 11);

  const rwSlot = seniorHeatmap.slots.find((s) => s.slotId === 'RW');
  const stSlot = seniorHeatmap.slots.find((s) => s.slotId === 'ST');
  const lbSlot = seniorHeatmap.slots.find((s) => s.slotId === 'LB');

  assert.ok(rwSlot.urgency < stSlot.urgency, 'Strong 89 OVR RW should have much lower urgency than aging 72 OVR ST');
  assert.ok(stSlot.urgency >= 70, `Aging 72 OVR ST should be urgent, got ${stSlot.urgency}`);
  assert.equal(urgencyToHeatMeta(lbSlot.urgency).severity, 'critical');
  assert.ok(stSlot.recommendedTargets.length > 0, 'ST slot should suggest striker targets');
  assert.equal(stSlot.recommendedTargets[0].backStats.length, 6, 'Flip card back should expose 6 core stat rows');

  const youthHeatmap = analyzeSquadPlanningHeatmap(league, 'arsenal', players, { youthOnly: true });
  assert.equal(youthHeatmap.youthOnly, true);
  assert.equal(youthHeatmap.slots.length, 11);
  const youthTargetsTotal = youthHeatmap.slots.reduce((sum, s) => sum + s.recommendedTargets.length, 0);
  assert.ok(youthTargetsTotal > 0, 'Youth heatmap should recommend generated wonderkids/U21 players');
  for (const slot of youthHeatmap.slots) {
    for (const target of slot.recommendedTargets) {
      assert.ok(target.age <= 21 || target.isGeneratedTalent, `Youth target ${target.name} must be U21/wonderkid`);
    }
  }
});
