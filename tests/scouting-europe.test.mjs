import assert from 'node:assert/strict';
import test from 'node:test';
import {
  EUROPE_SCOUTING_REGIONS,
  advanceScoutingAssignments,
  cancelScoutingAssignment,
  createScoutingAssignment,
  getScoutingRecommendations,
  resolvePlayerScoutingRegion,
  startPlayerScoutingAssignment,
} from '../src/scouting-talent-core.mjs';
import { renderScoutingDashboardView } from '../src/scouting-dashboard-view.mjs';
import { renderCommandTransferHubView } from '../src/transfer-hub-view.mjs';

function buildEuropeScoutingFixture() {
  const teams = [
    { id: 'arsenal', name: 'FC Arsenal', managerName: 'Coach', managerType: 'human', budget: 180 },
    { id: 'bayern', name: 'Bayern München', managerName: 'CPU 1', managerType: 'cpu', budget: 180 },
    { id: 'real', name: 'Real Madrid', managerName: 'CPU 2', managerType: 'cpu', budget: 190 },
  ];

  const allPlayers = [
    // Own player (must never be recommended back to Arsenal)
    { id: 'p-own-st', name: 'Kai Havertz', position: 'ST', rating: 85, potential: 86, age: 27, nationality: 'Deutschland', club: 'FC Arsenal' },
    // DACH Strikers (matching region 'dach' + position 'ST')
    { id: 'p-dach-st-1', name: 'Maximilian Beier', position: 'ST', rating: 81, potential: 88, age: 23, nationality: 'Deutschland', club: 'Borussia Dortmund' },
    { id: 'p-dach-st-2', name: 'Karim Konaté', position: 'ST', rating: 79, potential: 87, age: 22, nationality: 'Österreich', club: 'RB Salzburg' },
    { id: 'p-dach-st-3', name: 'Jonathan Burkardt', position: 'ST', rating: 82, potential: 86, age: 25, nationality: 'Deutschland', club: 'Mainz 05' },
    { id: 'p-dach-st-4', name: 'Niclas Füllkrug', position: 'ST', rating: 83, potential: 83, age: 32, nationality: 'Deutschland', club: 'VfB Stuttgart' },
    { id: 'p-dach-st-5', name: 'Lukas Brenner', position: 'ST', rating: 76, potential: 89, age: 19, nationality: 'Schweiz', club: 'FC Basel' },
    // DACH non-striker (should NOT match 'ST' assignment)
    { id: 'p-dach-gk-1', name: 'Gregor Kobel', position: 'GK', rating: 88, potential: 89, age: 28, nationality: 'Schweiz', club: 'Borussia Dortmund' },
    // Iberia striker (should NOT match 'dach' assignment)
    { id: 'p-es-st-1', name: 'Samu Omorodion', position: 'ST', rating: 80, potential: 89, age: 22, nationality: 'Spanien', club: 'Atlético Madrid' },
    // Portugal winger
    { id: 'p-pt-rw-1', name: 'Geovany Quenda', position: 'RW', rating: 78, potential: 91, age: 19, nationality: 'Portugal', club: 'Sporting Lissabon' },
    // Italy CB
    { id: 'p-it-cb-1', name: 'Alessandro Bastoni', position: 'CB', rating: 88, potential: 90, age: 27, nationality: 'Italien', club: 'Inter Mailand' },
    // France CM
    { id: 'p-fr-cm-1', name: 'Warren Zaïre-Emery', position: 'CM', rating: 84, potential: 92, age: 20, nationality: 'Frankreich', club: 'Paris Saint-Germain' },
  ];

  const league = {
    name: 'Europe Scouting Test League',
    season: '2026/27',
    currentDate: '2026-08-01',
    adminName: 'Coach',
    teams,
    draft: {
      order: teams.map((t) => t.id),
      picks: [
        { playerId: 'p-own-st', playerName: 'Kai Havertz', position: 'ST', rating: 85, teamId: 'arsenal', teamName: 'FC Arsenal' },
        { playerId: 'p-dach-st-1', playerName: 'Maximilian Beier', position: 'ST', rating: 81, teamId: 'bayern', teamName: 'Bayern München' },
        { playerId: 'p-es-st-1', playerName: 'Samu Omorodion', position: 'ST', rating: 80, teamId: 'real', teamName: 'Real Madrid' },
      ],
    },
    squads: {},
    scouting: { reports: {}, shortlist: [] },
    contracts: {},
    transfers: [],
    calls: [],
    mailItems: [],
    pendingDeals: [],
    agentNegotiations: [],
  };

  return { league, allPlayers, teamId: 'arsenal' };
}

test('EUROPE_SCOUTING_REGIONS defines all 10 clickable European regions and maps players accurately', () => {
  const expectedIds = ['dach', 'uk', 'iberia', 'italy', 'france', 'benelux', 'nordics', 'eastern', 'balkans', 'portugal'];
  const actualIds = EUROPE_SCOUTING_REGIONS.map((r) => r.id);
  assert.equal(EUROPE_SCOUTING_REGIONS.length, 10);
  for (const id of expectedIds) {
    assert.ok(actualIds.includes(id), `Missing European scouting region: ${id}`);
  }

  assert.equal(resolvePlayerScoutingRegion({ nationality: 'Deutschland', club: 'Bayern München' }), 'dach');
  assert.equal(resolvePlayerScoutingRegion({ nationality: 'England', club: 'Chelsea' }), 'uk');
  assert.equal(resolvePlayerScoutingRegion({ nationality: 'Spanien', club: 'Real Madrid' }), 'iberia');
  assert.equal(resolvePlayerScoutingRegion({ nationality: 'Portugal', club: 'Benfica' }), 'portugal');
  assert.equal(resolvePlayerScoutingRegion({ nationality: 'Italien', club: 'Inter Mailand' }), 'italy');
  assert.equal(resolvePlayerScoutingRegion({ nationality: 'Frankreich', club: 'PSG' }), 'france');
  assert.equal(resolvePlayerScoutingRegion({ nationality: 'Niederlande', club: 'Ajax' }), 'benelux');
  assert.equal(resolvePlayerScoutingRegion({ nationality: 'Schweden', club: 'Malmö FF' }), 'nordics');
  assert.equal(resolvePlayerScoutingRegion({ nationality: 'Polen', club: 'Legia' }), 'eastern');
  assert.equal(resolvePlayerScoutingRegion({ nationality: 'Kroatien', club: 'Dinamo Zagreb' }), 'balkans');
});

test('Slow European scouting reveals 0 players at day 0 and gradually uncovers matching players at 35%, 65%, and 100%', () => {
  const { league: baseLeague, allPlayers, teamId } = buildEuropeScoutingFixture();

  // Day 0: create 21-day DACH ST scouting assignment
  const created = createScoutingAssignment(baseLeague, teamId, {
    regionId: 'dach',
    positionGroup: 'ST',
    durationDays: 21,
    currentDate: '2026-08-01',
  });
  assert.equal(created.error, undefined);
  let league = created.league;
  assert.equal(created.assignment.durationDays, 21);
  assert.equal(created.assignment.progressPct, 0);
  assert.equal(created.assignment.discoveredPlayerIds.length, 0);
  assert.equal(created.assignment.recommendedPlayers.length, 0);

  // Day 0: 0 recommendations and TransferHub shows CTA instead of dumping unscouted players
  assert.equal(getScoutingRecommendations(league, teamId, allPlayers).length, 0);
  const emptyHubHtml = renderCommandTransferHubView({
    league,
    players: allPlayers,
    activeManagerTeamId: teamId,
  });
  assert.ok(emptyHubHtml.includes('data-recommendations-only="1"'));
  assert.ok(emptyHubHtml.includes('Scouting-Aufträge im Scouting-Tab starten'));
  assert.ok(!emptyHubHtml.includes('Geovany Quenda'), 'Unscouted players must NOT be dumped into TransferHub');

  // Advance 3 days (12 x 6h ticks = 72h -> ~14% progress): still 0 players revealed
  for (let i = 0; i < 12; i += 1) {
    const step = advanceScoutingAssignments(league, { hoursAdvanced: 6, allPlayers });
    league = step.league;
  }
  assert.ok(league.scoutingAssignments[0].progressPct < 35);
  assert.equal(league.scoutingAssignments[0].discoveredPlayerIds.length, 0);
  assert.equal(getScoutingRecommendations(league, teamId, allPlayers).length, 0);

  // Advance +5 days (total 8 days = 192h -> ~38% progress): crosses 35% milestone -> first DACH ST revealed
  const mid1 = advanceScoutingAssignments(league, {
    currentDate: '2026-08-09',
    hoursAdvanced: 5 * 24,
    allPlayers,
  });
  league = mid1.league;
  assert.ok(league.scoutingAssignments[0].progressPct >= 35 && league.scoutingAssignments[0].progressPct < 65);
  assert.ok(mid1.newlyDiscovered.length >= 1, 'Expected initial player discovery after crossing 35%');
  for (const rec of mid1.newlyDiscovered) {
    assert.equal(rec.regionId, 'dach');
    assert.equal(rec.position, 'ST');
    assert.notEqual(rec.playerId, 'p-own-st');
  }

  // Advance +6 days (total 14 days = 336h -> ~66% progress): crosses 65% milestone -> more DACH STs vetted to 100%
  const mid2 = advanceScoutingAssignments(league, {
    currentDate: '2026-08-15',
    hoursAdvanced: 6 * 24,
    allPlayers,
  });
  league = mid2.league;
  assert.ok(league.scoutingAssignments[0].progressPct >= 65 && league.scoutingAssignments[0].progressPct < 100);
  assert.ok(league.scoutingAssignments[0].discoveredPlayerIds.length >= 2);
  assert.ok(league.scoutingRecommendations[teamId].some((r) => r.isFullyVetted === true));

  // Advance +7 days (total 21 days = 504h -> 100% progress): completes assignment
  const done = advanceScoutingAssignments(league, {
    currentDate: '2026-08-22',
    hoursAdvanced: 7 * 24,
    allPlayers,
  });
  league = done.league;
  assert.equal(league.scoutingAssignments[0].progressPct, 100);
  assert.equal(league.scoutingAssignments[0].status, 'completed');
  assert.equal(done.completedAssignments.length, 1);

  const finalRecs = getScoutingRecommendations(league, teamId, allPlayers);
  assert.ok(finalRecs.length >= 3, `Expected at least 3 vetted DACH ST recommendations, got ${finalRecs.length}`);
  for (const rec of finalRecs) {
    assert.equal(rec.regionId, 'dach');
    assert.equal(rec.isFullyVetted, true);
    assert.notEqual(rec.playerId, 'p-es-st-1');
    assert.notEqual(rec.playerId, 'p-dach-gk-1');
  }

  // TransferHub now renders the discovered scouting recommendations
  const populatedHubHtml = renderCommandTransferHubView({
    league,
    players: allPlayers,
    activeManagerTeamId: teamId,
  });
  const topRec = finalRecs[0];
  const topLastName = topRec.playerName.split(' ').at(-1);
  assert.ok(
    populatedHubHtml.includes(`data-player-id="${topRec.playerId}"`) && populatedHubHtml.includes(topLastName),
    'TransferHub should show vetted scouting recommendation',
  );
  assert.ok(!populatedHubHtml.includes('data-player-id="p-pt-rw-1"'), 'Unscouted Portugal winger must remain hidden in TransferHub');
});

test('cancelScoutingAssignment cancels an active mission cleanly', () => {
  const { league: baseLeague, teamId } = buildEuropeScoutingFixture();
  const created = createScoutingAssignment(baseLeague, teamId, {
    regionId: 'iberia',
    positionGroup: 'ST',
    durationDays: 28,
    currentDate: '2026-08-01',
  });
  const cancelled = cancelScoutingAssignment(created.league, teamId, created.assignment.id);
  assert.equal(cancelled.error, undefined);
  assert.equal(cancelled.cancelledAssignment.status, 'cancelled');
  assert.equal(cancelled.league.scoutingAssignments[0].status, 'cancelled');
});

test('renderScoutingDashboardView renders interactive Europe SVG map, position selector, mission tracker, and 45-degree Position Heatmap', () => {
  const { league: baseLeague, allPlayers, teamId } = buildEuropeScoutingFixture();
  const created = createScoutingAssignment(baseLeague, teamId, {
    regionId: 'france',
    positionGroup: 'ZM',
    durationDays: 21,
    currentDate: '2026-08-01',
  });

  const mapHtml = renderScoutingDashboardView(created.league, allPlayers, {
    activeManagerTeamId: teamId,
    selectedRegionId: 'france',
    selectedPositionGroup: 'ZM',
    subTab: 'map',
  });

  assert.ok(mapHtml.includes('data-testid="scouting-dashboard-view"'));
  assert.ok(mapHtml.includes('data-testid="europe-scouting-map"'));
  assert.ok(mapHtml.includes('<svg'));
  for (const reg of EUROPE_SCOUTING_REGIONS) {
    assert.ok(
      mapHtml.includes(`data-action="select-scouting-region"`) && mapHtml.includes(`data-region-id="${reg.id}"`),
      `Expected clickable hotspot for region ${reg.id}`,
    );
  }
  for (const posLabel of ['Alle', 'GK', 'IV', 'AV', 'DM', 'ZM', 'OM', 'Flügel', 'ST']) {
    assert.ok(mapHtml.includes(posLabel), `Expected position selector option: ${posLabel}`);
  }
  assert.ok(mapHtml.includes('data-action="start-scouting-assignment"'));
  assert.ok(mapHtml.includes('Scout-Auftrag starten (2–6 Wochen)'));
  assert.ok(mapHtml.includes('data-testid="active-scouting-assignments"'));
  assert.ok(mapHtml.includes('data-testid="scouting-position-heatmap"'));
  assert.ok(mapHtml.includes('data-pitch-heatmap-canvas="1"'));
  assert.ok(mapHtml.includes('data-anim-count='), 'Expected animated KPI counters in hero command strip');
  assert.ok(mapHtml.includes('scout-segmented-tabs'), 'Expected Motion Primitives segmented tab bar');
  // World map scrapped per user request — calm region board replaces it.
  assert.ok(!mapHtml.includes('scout-radar-backdrop'), 'Radar backdrop retired with the world map');
  assert.ok(!mapHtml.includes('scout-map-region-trail'), 'Map border-trail retired with the world map');
  assert.ok(!mapHtml.includes('scout-active-pulse-ring'), 'Map pulse ring retired with the world map');
  assert.ok(mapHtml.includes('scout-region-card'), 'Expected calm region board rows');
  assert.ok(mapHtml.includes('35% Vorbericht') && mapHtml.includes('65% Empfehlung') && mapHtml.includes('100% Abschluss'));

  const heatmapTabHtml = renderScoutingDashboardView(created.league, allPlayers, {
    activeManagerTeamId: teamId,
    selectedSlotId: 'ST',
    subTab: 'heatmap',
  });
  assert.ok(heatmapTabHtml.includes('data-testid="scouting-position-heatmap"'));
  assert.ok(heatmapTabHtml.includes('data-pitch-heatmap-canvas="1"'));
  assert.ok(heatmapTabHtml.includes('data-action="scout-position-on-map"'));
  assert.ok(heatmapTabHtml.includes('data-active-tab="heatmap"'));

  // Active single-player scouting mission also renders cleanly in the dashboard with 50% / 100% milestones
  const singleRes = startPlayerScoutingAssignment(created.league, teamId, allPlayers[1], { currentDate: '2026-08-01' });
  assert.equal(singleRes.error, undefined);
  assert.equal(singleRes.started, true);
  const withSingleHtml = renderScoutingDashboardView(singleRes.league, allPlayers, {
    activeManagerTeamId: teamId,
    selectedRegionId: 'france',
    subTab: 'map',
  });
  assert.ok(withSingleHtml.includes('data-assignment-type="player"'));
  assert.ok(withSingleHtml.includes('Maximilian Beier'));
  assert.ok(withSingleHtml.includes('50% Vorbericht') && withSingleHtml.includes('100% Vollbericht'));
  assert.equal(/[\p{Extended_Pictographic}]/u.test(withSingleHtml), false, 'Zero emojis in scouting dashboard');
});
