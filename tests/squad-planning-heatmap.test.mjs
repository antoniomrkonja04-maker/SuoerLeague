import test from 'node:test';
import assert from 'node:assert/strict';
import { advanceScoutingAssignments, scoutPlayer } from '../src/scouting-talent-core.mjs';
import {
  analyzeSquadPlanningHeatmap,
  toHorizontalPitchPoint,
} from '../src/squad-planning-core.mjs';
import { renderCommandTransferHubView } from '../src/transfer-hub-view.mjs';

function buildDraftedLeague() {
  const positions = ['GK', 'LB', 'CB', 'CB', 'RB', 'CDM', 'CM', 'CM', 'LW', 'ST', 'RW'];
  const players = [];
  const picks = [];
  const teams = [
    { id: 'arsenal', name: 'FC Arsenal', managerName: 'Coach', managerType: 'human', budget: 180 },
    { id: 'bayern', name: 'Bayern München', managerName: 'CPU 1', managerType: 'cpu', budget: 170 },
    { id: 'real', name: 'Real Madrid', managerName: 'CPU 2', managerType: 'cpu', budget: 190 },
  ];

  for (let i = 0; i < 44; i += 1) {
    const pos = positions[i % positions.length];
    const team = teams[i % teams.length];
    const p = {
      id: `p-hm-${i + 1}`,
      name: `Player ${pos} ${i + 1}`,
      position: pos,
      rating: 76 + (i % 15),
      age: i % 3 === 0 ? 19 : 25 + (i % 7),
      potential: 84 + (i % 10),
      nationality: i % 2 === 0 ? 'Deutschland' : 'Spanien',
      club: team.name,
    };
    players.push(p);
    picks.push({
      playerId: p.id,
      playerName: p.name,
      position: p.position,
      rating: p.rating,
      age: p.age,
      teamId: team.id,
      teamName: team.name,
    });
  }

  const league = {
    name: 'Heatmap Test League',
    season: '2026/27',
    currentDate: '2026-08-12',
    adminName: 'Coach',
    teams,
    draft: { order: teams.map((t) => t.id), picks },
    squads: {},
    scouting: {},
    contracts: {},
    mailItems: [],
    calls: [],
    pendingDeals: [],
    agentNegotiations: [],
  };
  return { league, players, teamId: 'arsenal' };
}

test('toHorizontalPitchPoint maps vertical formation coords into horizontal GK-left to ST-right coordinates', () => {
  const gk = toHorizontalPitchPoint({ x: 50, y: 88 });
  const st = toHorizontalPitchPoint({ x: 50, y: 21 });
  const lw = toHorizontalPitchPoint({ x: 20, y: 27 });
  const rw = toHorizontalPitchPoint({ x: 80, y: 27 });

  assert.ok(gk.hx < 20, `GK should be on the left edge, got hx=${gk.hx}`);
  assert.ok(st.hx > 70, `ST should be on the right edge, got hx=${st.hx}`);
  assert.equal(gk.hy, 50);
  assert.equal(st.hy, 50);
  assert.ok(lw.hy < rw.hy, `LW (hy=${lw.hy}) should be above RW (hy=${rw.hy})`);
});

test('analyzeSquadPlanningHeatmap computes horizontal coords and tracks live scouted counts per slot and globally', () => {
  const { league, players, teamId } = buildDraftedLeague();
  const before = analyzeSquadPlanningHeatmap(league, teamId, players, { youthOnly: false });

  assert.equal(before.slots.length, 11);
  assert.equal(before.totalScoutedPlayers, 0);
  assert.equal(before.fullyScoutedPlayers, 0);
  assert.ok(before.poolTotalTargets > 0);

  const stSlot = before.slots.find((s) => s.slotId === 'ST');
  assert.ok(stSlot, 'ST slot should exist');
  assert.ok(stSlot.hx > 70, 'ST slot should have horizontal hx > 70');
  assert.ok(stSlot.recommendedTargets.length > 0, 'ST should have external target recommendations');

  const firstTarget = stSlot.recommendedTargets[0];
  assert.equal(firstTarget.rawRating, null, 'Unscouted target must not expose rawRating');
  assert.ok(firstTarget.backStats.every((st) => st.raw === 48), 'Unscouted bar widths must be neutral (48), never leaking exact stats');

  const rawPlayer = players.find((p) => p.id === firstTarget.id);
  const scoutRes = scoutPlayer(league, teamId, rawPlayer, { full: true });
  assert.ok(!scoutRes.error, `Scouting should succeed: ${scoutRes.error}`);
  assert.equal(scoutRes.started, true);
  assert.equal(scoutRes.report.isFullyScouted, false, 'Day 0 scouting must NOT immediately complete');

  // Day 0: active mission visible, still 0 fully scouted
  const day0 = analyzeSquadPlanningHeatmap(scoutRes.league, teamId, players, { youthOnly: false });
  assert.equal(day0.fullyScoutedPlayers, 0);
  const day0StTarget = day0.slots.find((s) => s.slotId === 'ST').recommendedTargets.find((t) => t.id === firstTarget.id);
  assert.equal(day0StTarget.isScoutingActive, true);

  // Advance full duration -> completes to 100%
  const completed = advanceScoutingAssignments(scoutRes.league, {
    hoursAdvanced: scoutRes.durationDays * 24,
    allPlayers: players,
  });
  const after = analyzeSquadPlanningHeatmap(completed.league, teamId, players, { youthOnly: false });
  const afterSt = after.slots.find((s) => s.slotId === 'ST');

  assert.equal(after.totalScoutedPlayers, 1);
  assert.equal(after.fullyScoutedPlayers, 1);
  assert.equal(afterSt.fullyScoutedCount, 1);
  assert.ok(after.poolFullyScoutedCount >= 1);
});

test('renderCommandTransferHubView shows ONLY fullscreen 45-degree pitch heatmap without cards or WarpShowcase until a position is clicked', () => {
  const { league, players, teamId } = buildDraftedLeague();

  // State 1: Fullscreen Squad Planning Pitch (positionOverlayOpen = false)
  const pitchHtml = renderCommandTransferHubView({
    league,
    players,
    activeManagerTeamId: teamId,
    expandedWidget: 'squad-planning',
    positionOverlayOpen: false,
  });

  assert.ok(pitchHtml.includes('data-testid="fullscreen-heatmap-stage"'), 'Should render 45-degree fullscreen heatmap stage');
  assert.ok(pitchHtml.includes('data-pitch-heatmap-canvas="1"'), 'Should include continuous thermal heatmap canvas');
  assert.ok(pitchHtml.includes('data-testid="pitch-scouted-counter"'), 'Should display scouted player counter on pitch');
  assert.ok(!pitchHtml.includes('data-topps-flip-card="1"'), 'Must NOT render Topps cards before clicking a position');
  assert.ok(!pitchHtml.includes('Warp-Showcase'), 'Must NOT render WarpShowcase');

  // State 2: Fullscreen Position Scouting Overlay (positionOverlayOpen = true)
  const overlayHtml = renderCommandTransferHubView({
    league,
    players,
    activeManagerTeamId: teamId,
    expandedWidget: 'squad-planning',
    selectedSlotId: 'ST',
    positionOverlayOpen: true,
  });

  assert.ok(overlayHtml.includes('data-testid="position-scouting-fullscreen"'), 'Should render fullscreen position scouting overlay');
  assert.ok(overlayHtml.includes('data-topps-flip-card="1"'), 'Should render Topps 3D FlipCards when position is clicked');
  assert.ok(overlayHtml.includes('data-testid="position-scouted-counter"'), 'Should display position scouted counter');
  assert.ok(overlayHtml.includes('Zurück zum Spielfeld'), 'Should include back-to-pitch navigation button');
  assert.ok(!overlayHtml.includes('Warp-Showcase'), 'Must NOT render WarpShowcase inside position scouting view');
});
