import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdtemp, readFile } from 'node:fs/promises';
import { createResultsAutosaveStore, extractResultsSnapshot } from '../src/results-autosave.mjs';
import { createCareerServer } from '../src/career-server.mjs';

function makeSampleState() {
  return {
    players: [],
    log: [],
    league: {
      name: 'Super League',
      season: '2026/27',
      currentDate: '2026-08-22',
      teams: [
        { id: 'club-1', name: 'Real Madrid' },
        { id: 'club-2', name: 'FC Bayern München' },
      ],
      schedule: [
        {
          id: 'fix-1',
          round: 1,
          date: '2026-08-15',
          homeId: 'club-1',
          awayId: 'club-2',
          status: 'completed',
          homeScore: 3,
          awayScore: 1,
          syncedVia: 'Manuell',
          manOfTheMatch: { name: 'Kylian Mbappé' },
        },
        {
          id: 'fix-2',
          round: 2,
          date: '2026-08-22',
          homeId: 'club-2',
          awayId: 'club-1',
          status: 'scheduled',
        },
      ],
      knockout: {
        rounds: {
          final: [
            {
              id: 'final-1',
              status: 'completed',
              home: { teamId: 'club-1', teamName: 'Real Madrid' },
              away: { teamId: 'club-2', teamName: 'FC Bayern München' },
              homeScore: 2,
              awayScore: 1,
              winner: { teamId: 'club-1', teamName: 'Real Madrid' },
            },
          ],
        },
        champion: { teamId: 'club-1', teamName: 'Real Madrid' },
      },
      matchLobbies: [
        {
          id: 'lob-1',
          code: 'SL-9999',
          fixtureId: 'fix-1',
          round: 1,
          homeTeamId: 'club-1',
          homeTeamName: 'Real Madrid',
          awayTeamId: 'club-2',
          awayTeamName: 'FC Bayern München',
          status: 'completed',
          finalScore: { home: 3, away: 1 },
          completedAt: '2026-08-15T19:00:00.000Z',
        },
      ],
      seasonHistory: [
        {
          season: '2025/26',
          leagueChampion: { teamId: 'club-1', teamName: 'Real Madrid', points: 112 },
        },
      ],
    },
  };
}

test('extractResultsSnapshot extracts completed league, knockout, lobby and season results', () => {
  const snapshot = extractResultsSnapshot(makeSampleState(), {
    revision: 4,
    savedAt: '2026-11-25T15:00:00.000Z',
  });

  assert.equal(snapshot.revision, 4);
  assert.equal(snapshot.season, '2026/27');
  assert.equal(snapshot.summary.totalLeagueResults, 1);
  assert.equal(snapshot.summary.totalKnockoutResults, 1);
  assert.equal(snapshot.summary.totalLobbyResults, 1);
  assert.equal(snapshot.summary.completedSeasons, 1);
  assert.equal(snapshot.summary.totalResults, 3);
  assert.equal(snapshot.leagueResults[0].homeName, 'Real Madrid');
  assert.equal(snapshot.leagueResults[0].awayName, 'FC Bayern München');
  assert.equal(snapshot.leagueResults[0].manOfTheMatch, 'Kylian Mbappé');
  assert.equal(snapshot.knockoutChampion.teamName, 'Real Madrid');
});

test('createResultsAutosaveStore writes atomically and skips unchanged writes', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'sl-results-autosave-'));
  const filePath = path.join(dir, 'results-autosave.json');
  const store = createResultsAutosaveStore(filePath, { now: () => '2026-11-25T15:10:00.000Z' });

  const sample = makeSampleState();
  const first = await store.syncFromState(sample, 1);
  assert.equal(first.written, true);
  assert.equal(first.snapshot.summary.totalResults, 3);

  const onDisk = JSON.parse(await readFile(filePath, 'utf8'));
  assert.equal(onDisk.leagueResults[0].homeScore, 3);
  assert.equal(onDisk.leagueResults[0].awayScore, 1);

  const second = await store.syncFromState(sample, 2);
  assert.equal(second.written, false);

  sample.league.schedule[1].status = 'completed';
  sample.league.schedule[1].homeScore = 2;
  sample.league.schedule[1].awayScore = 2;
  const third = await store.syncFromState(sample, 3);
  assert.equal(third.written, true);
  assert.equal(third.snapshot.summary.totalLeagueResults, 2);
});

test('career server automatically persists results-autosave.json on PUT /api/state and serves GET /api/results', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'sl-career-results-'));
  const statePath = path.join(dir, 'shared-state.json');
  const resultsPath = path.join(dir, 'results-autosave.json');
  const server = createCareerServer({ statePath, resultsPath });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const putRes = await fetch(`${baseUrl}/api/state`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ expectedRevision: 0, state: makeSampleState() }),
    });
    assert.equal(putRes.status, 200);
    const putJson = await putRes.json();
    assert.equal(putJson.revision, 1);
    assert.equal(putJson.resultsCount, 3);
    assert.ok(putJson.resultsAutosavedAt);

    const diskResults = JSON.parse(await readFile(resultsPath, 'utf8'));
    assert.equal(diskResults.summary.totalResults, 3);

    const getRes = await fetch(`${baseUrl}/api/results`);
    assert.equal(getRes.status, 200);
    const getJson = await getRes.json();
    assert.equal(getJson.summary.totalLeagueResults, 1);
    assert.equal(getJson.leagueResults[0].homeScore, 3);

    const dlRes = await fetch(`${baseUrl}/api/results?download=1`);
    assert.equal(dlRes.status, 200);
    assert.match(dlRes.headers.get('content-disposition') || '', /super_league_results\.json/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
