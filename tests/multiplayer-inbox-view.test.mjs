import test from 'node:test';
import assert from 'node:assert/strict';
import { renderAdminForceModal, renderFmInboxView } from '../src/multiplayer-inbox-view.mjs';

const teams = [
  { id: 'real', name: 'Real Madrid', managerName: 'Admin', managerType: 'human' },
  { id: 'bayern', name: 'FC Bayern', managerName: 'Lukas', managerType: 'human' },
];

function makeLeague(currentDate, fixtureDate = '2026-08-13') {
  return {
    currentDate,
    gameSession: { currentDate, phaseEndTime: Date.parse('2026-08-10T10:00:00Z'), readyPlayers: [] },
    teams,
    pendingActions: [],
    schedule: [{ id: 'next', date: fixtureDate, homeId: 'real', awayId: 'bayern', round: 2, status: 'scheduled' }],
  };
}

test('admin confirmation offers one-day and next-matchday actions with the exact destination date', () => {
  const html = renderAdminForceModal(makeLeague('2026-08-10'), { open: true });

  assert.match(html, /data-action="confirm-admin-force-day"/);
  assert.match(html, /data-action="confirm-admin-force-next-matchday"/);
  assert.match(html, /2026-08-13/);
  assert.match(html, /Ziel-Spieltag 2026-08-13 bleibt offen/);
});

test('admin fast-forward choice is disabled if the current date is already a matchday', () => {
  const html = renderAdminForceModal(makeLeague('2026-08-13'), { open: true });
  assert.match(html, /data-action="confirm-admin-force-next-matchday"[^>]*disabled/);
  assert.match(html, /Bereits am nächsten offenen Spieltag/);
});

test('admin fast-forward choice is disabled when no unfinished fixture remains', () => {
  const league = makeLeague('2026-08-10');
  league.schedule[0].status = 'completed';
  const html = renderAdminForceModal(league, { open: true });
  assert.match(html, /data-action="confirm-admin-force-next-matchday"[^>]*disabled/);
  assert.match(html, /Keine offenen Spieltage mehr/);
});

test('inbox transfer composer masks unscouted rival OVR and market value under Fog-of-War', () => {
  const league = {
    ...makeLeague('2026-08-10'),
    draft: {
      picks: [
        { playerId: 'p-secret', playerName: 'Secret Star', position: 'ST', rating: 93, teamId: 'bayern', teamName: 'FC Bayern' },
        { playerId: 'p-known', playerName: 'Scouted Mid', position: 'CM', rating: 86, teamId: 'bayern', teamName: 'FC Bayern' },
      ],
    },
    scouting: {
      reports: {
        'real:p-known': { level: 2, progress: 100 },
      },
    },
    inboxMessages: [],
  };
  const players = [
    { id: 'p-secret', name: 'Secret Star', position: 'ST', rating: 93, age: 23 },
    { id: 'p-known', name: 'Scouted Mid', position: 'CM', rating: 86, age: 25 },
  ];
  const html = renderFmInboxView({
    league,
    players,
    activeManagerTeamId: 'real',
    composeClubId: 'bayern',
    composePlayerId: 'p-secret',
  });
  assert.match(html, /Secret Star \(ST · OVR \?\? · ungescoutet\)/);
  assert.doesNotMatch(html, /OVR 93/);
  assert.match(html, /Scouted Mid \(CM · OVR 86/);
});
