import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTransferBidAction } from '../src/multiplayer-ui-core.mjs';
import { queuePendingAction } from '../src/multiplayer-sync-core.mjs';

test('transfer composer creates a validated action accepted by the daily queue', () => {
  const action = buildTransferBidAction('club-real', {
    sellerTeamId: 'club-bayern',
    playerId: 'p-b-lw',
    fee: '45',
    salary: '9',
    promisedRole: 'Wichtig',
  });

  assert.deepEqual(action, {
    type: 'TRANSFER_BID',
    buyerTeamId: 'club-real',
    sellerTeamId: 'club-bayern',
    playerId: 'p-b-lw',
    fee: 45,
    salary: 9,
    promisedRole: 'Wichtig',
  });

  const teams = [
    { id: 'club-real', name: 'Real Madrid', managerType: 'human', budget: 240 },
    { id: 'club-bayern', name: 'FC Bayern', managerType: 'human', budget: 220 },
  ];
  const league = {
    teams,
    currentDate: '2026-08-10',
    draft: { picks: [{ playerId: 'p-b-lw', playerName: 'Serge Gnabry', position: 'LW', rating: 86, teamId: 'club-bayern' }] },
  };
  const queued = queuePendingAction(league, action, { now: 1_760_400_000_000 });
  assert.equal(queued.error, undefined);
  assert.equal(queued.league.pendingActions[0].playerName, 'Serge Gnabry');
  assert.equal(queued.league.pendingActions[0].status, 'QUEUED');
});

test('transfer composer rejects an empty manager identity before posting', () => {
  assert.throws(() => buildTransferBidAction('', {
    sellerTeamId: 'club-bayern', playerId: 'p-b-lw', fee: 45, salary: 9, promisedRole: 'Wichtig',
  }), /Manager/);
});
