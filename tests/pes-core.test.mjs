import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateTeamPesStrength,
  derivePesProfile,
  syncPlayersWithLeague,
} from '../src/pes-core.mjs';
import {
  renderPesHexagonSvg,
  renderPesPlayerModal,
} from '../src/pes-view.mjs';

function makeSampleLeague() {
  return {
    name: 'Super League',
    season: '2026/27',
    currentDate: '2026-08-01',
    teams: [
      { id: 'real-madrid', name: 'Real Madrid', managerName: 'Admin', managerType: 'human' },
      { id: 'bayern', name: 'FC Bayern', managerName: 'CPU 1', managerType: 'cpu' },
    ],
    draft: {
      order: ['real-madrid', 'bayern'],
      picks: [
        { playerId: 'p-mbappe', playerName: 'Kylian Mbappé', position: 'ST', rating: 92, teamId: 'real-madrid', teamName: 'Real Madrid', number: 1 },
        { playerId: 'p-musiala', playerName: 'Jamal Musiala', position: 'AM', rating: 89, teamId: 'bayern', teamName: 'FC Bayern', number: 2 },
        { playerId: 'p-saliba', playerName: 'William Saliba', position: 'CB', rating: 88, teamId: 'real-madrid', teamName: 'Real Madrid', number: 3 },
      ],
    },
    transfers: [],
    matchHistory: [],
    schedule: [],
  };
}

const samplePlayers = [
  { id: 'p-mbappe', name: 'Kylian Mbappé', club: 'Real Madrid CF', position: 'ST', rating: 92, potential: 95, age: 27 },
  { id: 'p-musiala', name: 'Jamal Musiala', club: 'FC Bayern München', position: 'AM', rating: 89, potential: 95, age: 22 },
  { id: 'p-saliba', name: 'William Saliba', club: 'Arsenal FC', position: 'CB', rating: 88, potential: 92, age: 24 },
];

test('derivePesProfile generates 40-99 single attributes and 6-axis Hexagon by position', () => {
  const league = makeSampleLeague();
  const striker = derivePesProfile(samplePlayers[0], league);
  const defender = derivePesProfile(samplePlayers[2], league);

  for (const key of ['SHO', 'DRI', 'PAS', 'PAC', 'PHY', 'DEF']) {
    assert.ok(striker.hexagon[key] >= 40 && striker.hexagon[key] <= 99, `Striker ${key} out of 40-99 range`);
    assert.ok(defender.hexagon[key] >= 40 && defender.hexagon[key] <= 99, `Defender ${key} out of 40-99 range`);
  }

  assert.ok(striker.hexagon.SHO > defender.hexagon.SHO, 'Striker should have higher SHO than CB');
  assert.ok(defender.hexagon.DEF > striker.hexagon.DEF, 'CB should have higher DEF than Striker');
  assert.ok(striker.attributes.finishing >= 85);
  assert.ok(defender.attributes.defensiveAwareness >= 85);
  assert.equal(striker.currentClub, 'Real Madrid');
  assert.equal(defender.originClub, 'Arsenal FC');
  assert.equal(defender.currentClub, 'Real Madrid');
});

test('syncPlayersWithLeague updates club, age, and evolved OVR after transfers and calendar progression', () => {
  const league = makeSampleLeague();
  league.transfers.push({
    callId: 'call-1',
    playerId: 'p-musiala',
    playerName: 'Jamal Musiala',
    position: 'AM',
    rating: 89,
    sellerTeamId: 'bayern',
    sellerTeamName: 'FC Bayern',
    buyerTeamId: 'real-madrid',
    buyerTeamName: 'Real Madrid',
    fee: 110,
    signedAt: '2026-08-15T12:00:00Z',
  });
  league.draft.picks[1].teamId = 'real-madrid';
  league.draft.picks[1].teamName = 'Real Madrid';
  league.currentDate = '2027-08-15';

  const synced = syncPlayersWithLeague(samplePlayers, league);
  const musiala = synced.find((p) => p.id === 'p-musiala');
  assert.equal(musiala.currentClub, 'Real Madrid');
  assert.equal(musiala.age, 23);
  assert.ok(musiala.rating >= 89);
});

test('calculateTeamPesStrength, renderPesHexagonSvg and renderPesPlayerModal render cleanly', () => {
  const league = makeSampleLeague();
  const strength = calculateTeamPesStrength('real-madrid', league, samplePlayers);
  assert.equal(strength.teamId, 'real-madrid');
  assert.ok(strength.overall >= 80);

  const profile = derivePesProfile(samplePlayers[0], league);
  const svg = renderPesHexagonSvg(profile.hexagon);
  assert.match(svg, /<svg/);

  const modal = renderPesPlayerModal(samplePlayers[0], league, { activeManagerTeamId: 'real-madrid' });
  assert.match(modal, /Kylian Mbappé/);
});
