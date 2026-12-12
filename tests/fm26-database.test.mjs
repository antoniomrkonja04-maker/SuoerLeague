import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseRosterCsv } from '../src/league-core.mjs';

test('bundled FC27 calibrated database has 1800 unique real players with realistic peak 91 OVR and zero 99 OVR inflation', async () => {
  const csv = await readFile(new URL('../data/fm26-top-players.csv', import.meta.url), 'utf8');
  const players = parseRosterCsv(csv);

  assert.equal(players.length, 1800);
  assert.equal(new Set(players.map((player) => player.sourcePlayerId)).size, 1800);
  assert.ok(players.every((player) => player.ratingSource === 'FMB ABI' && player.rating >= 70 && player.rating <= 91));
  assert.ok(players.some((player) => player.name === 'Kylian Mbappé' && player.rating === 91));
  assert.ok(players.some((player) => player.name === 'Erling Haaland' && player.rating === 91));
  assert.ok(players.some((player) => player.name === 'Lamine Yamal' && player.rating === 90));
  assert.ok(players.every((player) => player.rating < 92), 'No player may start >= 92 OVR at career start');
  assert.ok(players.length >= 30 * 30);
});
