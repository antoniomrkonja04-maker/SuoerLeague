import test from 'node:test';
import assert from 'node:assert/strict';
import { renderMatchLobbyView } from '../src/match-lobby-view.mjs';

const teams = [
  { id: 'real', name: 'Real Madrid', managerName: 'Admin', managerType: 'human' },
  { id: 'bayern', name: 'FC Bayern', managerName: 'Lukas', managerType: 'human' },
  { id: 'cpu', name: 'CPU Club', managerName: 'CPU', managerType: 'cpu' },
];

function makeLeague(currentDate) {
  return {
    currentDate,
    teams,
    schedule: [{ id: 'fixture', date: '2026-08-13', homeId: 'real', awayId: 'bayern', round: 2, status: 'scheduled' }],
    matchLobbies: [],
    matchHistory: [],
  };
}

test('lobby page always offers free 1v1 creation and all open 1v1 league fixtures regardless of date', () => {
  const futureHtml = renderMatchLobbyView({ league: makeLeague('2026-08-10'), activeManagerTeamId: 'real' });
  assert.match(futureHtml, /data-lobby-create-form="1"/);
  assert.match(futureHtml, /Freies 1v1-Match erstellen/);
  assert.match(futureHtml, /data-action="create-match-lobby-fixture" data-fixture-id="fixture"/);
  assert.doesNotMatch(futureHtml, /Lobbies gibt es nur für das heutige offene Manager-Duell/);

  const todayHtml = renderMatchLobbyView({ league: makeLeague('2026-08-13'), activeManagerTeamId: 'real' });
  assert.match(todayHtml, /data-lobby-create-form="1"/);
  assert.match(todayHtml, /HEUTE/);
  assert.match(todayHtml, /data-action="create-match-lobby-fixture" data-fixture-id="fixture"/);
  assert.match(todayHtml, /startet kein FIFA-Online-Spiel/);
});

test('lobby page offers active manager next CPU fixture as 1v1 lobby and hides completed fixtures', () => {
  const cpuLeague = makeLeague('2026-08-13');
  cpuLeague.teams = teams.map((t) => (t.id === 'bayern' ? { ...t, managerType: 'cpu' } : { ...t }));
  const cpuHtml = renderMatchLobbyView({ league: cpuLeague, activeManagerTeamId: 'real' });
  assert.match(cpuHtml, /Dein nächstes Ligaspiel/);
  assert.match(cpuHtml, /data-action="create-match-lobby-fixture" data-fixture-id="fixture"/);

  const completedLeague = makeLeague('2026-08-13');
  completedLeague.schedule[0].status = 'completed';
  assert.doesNotMatch(renderMatchLobbyView({ league: completedLeague, activeManagerTeamId: 'real' }), /data-action="create-match-lobby-fixture"/);
});
