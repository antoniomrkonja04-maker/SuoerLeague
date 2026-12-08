import test from 'node:test';
import assert from 'node:assert/strict';
import { isTransferParty } from '../src/transfer-core.mjs';

test('only the buyer and seller can view a deal signature prompt', () => {
  const transfer = { buyerTeamId: 'club-real', sellerTeamId: 'club-bayern' };

  assert.equal(isTransferParty(transfer, 'club-real'), true);
  assert.equal(isTransferParty(transfer, 'club-bayern'), true);
  assert.equal(isTransferParty(transfer, 'club-arsenal'), false);
  assert.equal(isTransferParty(transfer, ''), false);
});

test('legacy deals without team ids stay visible to avoid hiding old signature records', () => {
  assert.equal(isTransferParty({ playerName: 'Legacy Player' }, 'club-real'), true);
});
