import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLocalStorageCandidates,
  compactLeagueForStorage,
  compactStateForServer,
  writeLocalStorageState,
} from '../src/state-storage.mjs';
import { buildSchedule, simulateEntireSeason } from '../src/calendar-core.mjs';
import { simulateEntireKnockout } from '../src/knockout-core.mjs';
import { derivePesProfile, syncPlayersWithLeague } from '../src/pes-core.mjs';

test('compactStateForServer strips derived PES attributes while keeping derivePesProfile identical', () => {
  const league = {
    name: 'Super League',
    season: '2026/27',
    currentDate: '2026-09-01',
    teams: [
      { id: 'club-1', name: 'FC Arsenal', managerName: 'Admin', managerType: 'human' },
    ],
    draft: {
      picks: [{ playerId: 'fm26-85139014', playerName: 'Kylian Mbappé', teamId: 'club-1', teamName: 'FC Arsenal', number: 1, round: 1 }],
    },
    transfers: [],
    squads: { 'club-1': { shirtNumbers: { 'fm26-85139014': 9 } } },
    matchHistory: [],
    schedule: [],
  };
  const rawPlayers = [
    { id: 'fm26-85139014', name: 'Kylian Mbappé', club: 'R. Madrid', position: 'ST', rating: 97, sourcePlayerId: '85139014' },
    { id: 'talent-seed-1', name: 'Noah Brenner', club: 'Free Agent', position: 'CM', age: 17, rating: 74, potential: 91, isGeneratedTalent: true, playingStyle: 'Box-to-Box Motor' },
  ];
  const bloatedPlayers = syncPlayersWithLeague(rawPlayers, league);
  assert.ok(bloatedPlayers[0].attributes);
  assert.ok(bloatedPlayers[0].hexagon);

  const compacted = compactStateForServer({ players: bloatedPlayers, league, log: [] });
  assert.equal(compacted.players[0].attributes, undefined);
  assert.equal(compacted.players[0].hexagon, undefined);
  assert.equal(compacted.players[0].rating, 97);
  assert.equal(compacted.players[1].isGeneratedTalent, true);
  assert.equal(compacted.players[1].potential, 91);

  const rehydrated = syncPlayersWithLeague(compacted.players, compacted.league);
  assert.deepEqual(rehydrated[0].attributes, bloatedPlayers[0].attributes);
  assert.deepEqual(rehydrated[0].hexagon, bloatedPlayers[0].hexagon);
  assert.equal(rehydrated[0].shirtNumber, 9);
  assert.deepEqual(derivePesProfile(compacted.players[1], compacted.league), bloatedPlayers[1]);
});

test('full 870-match season + knockout compacts dramatically without duplicating lineups or matchHistory telemetry', () => {
  const teams = Array.from({ length: 30 }, (_, idx) => ({
    id: `t-${idx + 1}`,
    name: `Club ${idx + 1}`,
    managerType: idx === 0 ? 'human' : 'cpu',
    managerName: idx === 0 ? 'Admin' : `CPU ${idx}`,
  }));
  const schedule = buildSchedule(teams, '2026-08-01');
  const baseLeague = {
    name: 'Super League',
    season: '2026/27',
    teams,
    draft: { order: teams.map((t) => t.id), picks: [] },
    schedule,
    currentDate: '2026-07-31',
    matchHistory: [],
  };
  const sim = simulateEntireSeason(baseLeague, { bypassHumanLock: true, isHost: true });
  assert.equal(sim.error, undefined);
  assert.equal(sim.league.matchHistory.length, 870);
  assert.equal(sim.league.matchHistory[0].lineups, undefined);
  assert.equal(sim.league.matchHistory[0].stats, undefined);
  assert.equal(sim.league.schedule[0].lineups, undefined);

  const ko = simulateEntireKnockout(sim.league);
  assert.equal(ko.error, undefined);
  const serverJson = JSON.stringify(compactStateForServer({ players: [], league: ko.league, log: [] }));
  assert.ok(serverJson.length < 3_000_000, `Expected full season server JSON < 3MB, got ${serverJson.length}`);

  const candidates = buildLocalStorageCandidates({ players: [], league: ko.league, log: [] });
  const smallestJson = JSON.stringify(candidates.at(-1).payload);
  assert.ok(smallestJson.length < 500_000, `Expected emergency localStorage JSON < 500KB, got ${smallestJson.length}`);
});

test('writeLocalStorageState falls back progressively on QuotaExceededError and never throws', () => {
  const players = Array.from({ length: 1800 }, (_, i) => ({
    id: `fm26-${i + 1}`,
    name: `Player ${i + 1}`,
    club: 'FC Test',
    position: 'CM',
    rating: 80,
    attributes: { finishing: 80, dribbling: 80, lowPass: 80, speed: 80 },
    hexagon: { SHO: 80, DRI: 80, PAS: 80, PAC: 80, PHY: 80, DEF: 80 },
  }));
  const state = {
    players,
    league: {
      name: 'Super League',
      news: Array.from({ length: 80 }, (_, i) => ({ id: `n-${i}`, text: 'X'.repeat(500) })),
      schedule: Array.from({ length: 200 }, (_, i) => ({
        id: `m-${i}`,
        round: 1,
        date: '2026-08-01',
        homeId: 't1',
        awayId: 't2',
        status: 'completed',
        homeScore: 1,
        awayScore: 0,
        stats: { possession: { home: 50, away: 50 }, xG: { home: 1.1, away: 0.4 } },
        events: [{ minute: 10, player: 'Player 1', type: 'goal' }],
      })),
      matchHistory: [],
    },
    log: Array.from({ length: 100 }, (_, i) => ({ action: 'log', detail: `entry-${i}` })),
  };

  const stored = new Map();
  const cappedStorage = (maxChars) => ({
    setItem(key, value) {
      if (value.length > maxChars) {
        const err = new Error(`Failed to execute 'setItem' on 'Storage': Setting the value of '${key}' exceeded the quota.`);
        err.name = 'QuotaExceededError';
        throw err;
      }
      stored.set(key, value);
    },
  });

  // Tight cap forces fallback past compact-base + compact-schedule-stats into omit-static-csv-players or minimal
  const res = writeLocalStorageState(cappedStorage(180_000), 'career-key', state);
  assert.equal(res.ok, true);
  assert.ok(res.bytes <= 180_000);
  const parsed = JSON.parse(stored.get('career-key'));
  assert.equal(parsed.league.name, 'Super League');

  // Zero cap must never throw QuotaExceededError
  const zeroRes = writeLocalStorageState(cappedStorage(0), 'career-key', state);
  assert.equal(zeroRes.ok, false);
  assert.equal(zeroRes.tier, 'none');
});
