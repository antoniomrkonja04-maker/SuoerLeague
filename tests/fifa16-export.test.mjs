import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  buildFifa16ModPackage,
  FIFA16_POSITION_IDS,
  FIFA16_TEAM_IDS,
  resolveFifa16PositionId,
  resolveFifa16TeamId,
} from '../src/fifa16-export-core.mjs';
import { createCareerServer } from '../src/career-server.mjs';
import { buildAndWriteSquadPack } from '../launcher/launcher-core.mjs';

function makeSampleLeague() {
  const teams = [
    { id: 'club-7', name: 'Real Madrid', managerName: 'Admin', managerType: 'human', budget: 140 },
    { id: 'club-2', name: 'FC Bayern München', managerName: 'Max', managerType: 'human', budget: 125 },
  ];
  const players = [
    { id: 'p-1', name: 'Kylian Mbappe', position: 'ST', rating: 91, potential: 94, age: 27, fifaId: 231747 },
    { id: 'p-2', name: 'Thibaut Courtois', position: 'GK', rating: 89, potential: 89, age: 33, fifaId: 192119 },
    { id: 'p-3', name: 'Harry Kane', position: 'ST', rating: 90, potential: 90, age: 32, fifaId: 202126 },
  ];
  const league = {
    id: 'sl-f16',
    name: 'Super League',
    season: '2026/27',
    currentDate: '2026-08-01',
    teams,
    draft: {
      completed: true,
      order: ['club-7', 'club-2'],
      picks: [
        { playerId: 'p-1', playerName: 'Kylian Mbappe', position: 'ST', rating: 91, teamId: 'club-7', teamName: 'Real Madrid' },
        { playerId: 'p-2', playerName: 'Thibaut Courtois', position: 'GK', rating: 89, teamId: 'club-7', teamName: 'Real Madrid' },
        { playerId: 'p-3', playerName: 'Harry Kane', position: 'ST', rating: 90, teamId: 'club-2', teamName: 'FC Bayern München' },
      ],
    },
    squads: {
      'club-7': { formation: '4-3-3', starters: { GK: 'p-2', ST: 'p-1' } },
      'club-2': { formation: '4-2-3-1', starters: { ST: 'p-3' } },
    },
    matchLobbies: [
      {
        id: 'lobby-1',
        code: 'SL-F16A',
        fixtureId: 'fix-1',
        round: 1,
        hostSide: 'home',
        homeTeamId: 'club-7',
        awayTeamId: 'club-2',
        status: 'ready',
      },
    ],
  };
  return { league, players };
}

test('FIFA 16 Export maps authentic Ignite teamids, positions, and generates RDBM 16 TSV tables', () => {
  const { league, players } = makeSampleLeague();
  assert.equal(resolveFifa16TeamId(league.teams[0]), FIFA16_TEAM_IDS['real madrid']);
  assert.equal(resolveFifa16TeamId(league.teams[1]), FIFA16_TEAM_IDS['fc bayern munchen']);
  assert.equal(resolveFifa16PositionId('GK'), FIFA16_POSITION_IDS.GK);
  assert.equal(resolveFifa16PositionId('ST'), FIFA16_POSITION_IDS.ST);
  assert.equal(resolveFifa16PositionId('CB'), FIFA16_POSITION_IDS.CB);

  const pkg = buildFifa16ModPackage(league, players);
  assert.ok(pkg);
  assert.equal(pkg.meta.game, 'FIFA 16');
  assert.equal(pkg.meta.engine, 'Ignite');
  assert.equal(pkg.meta.teamsCount, 2);
  assert.equal(pkg.meta.playersCount, 3);
  assert.equal(pkg.meta.linksCount, 3);

  assert.match(pkg.teamsTsv, /^teamid\tteamname\toverallrating/m);
  assert.match(pkg.teamsTsv, /243\tReal Madrid/);
  assert.match(pkg.teamsTsv, /21\tFC Bayern München/);
  assert.match(pkg.playersTsv, /231747\tKylian Mbappe\t91\t94\t25/);
  assert.match(pkg.teamPlayerLinksTsv, /243\t231747\t25\t/);
  assert.match(pkg.readmeTxt, /RDBM 16/);
});

test('Launcher buildAndWriteSquadPack writes both JSON pack and FIFA 16 RDBM folder', async () => {
  const { league, players } = makeSampleLeague();
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sl-f16-pack-'));
  try {
    const res = await buildAndWriteSquadPack({
      league,
      lobby: league.matchLobbies[0],
      players,
      squadPacksDir: tmpDir,
    });
    assert.ok(res.squadPackPath.endsWith('match-SL-F16A.json'));
    assert.ok(res.fifa16ExportDir.endsWith('fifa16-SL-F16A'));
    const files = await fs.readdir(res.fifa16ExportDir);
    assert.ok(files.includes('teams.txt'));
    assert.ok(files.includes('players.txt'));
    assert.ok(files.includes('teamplayerlinks.txt'));
    assert.ok(files.includes('README-FIFA16-MODDING.txt'));
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('Server GET /api/career/export-fifa16 serves JSON package and individual RDBM TSV files', async () => {
  const { league, players } = makeSampleLeague();
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sl-f16-srv-'));
  const statePath = path.join(tmpDir, 'shared-state.json');
  await fs.writeFile(statePath, JSON.stringify({ revision: 1, state: { league, players } }), 'utf8');

  const server = createCareerServer({ statePath, enableAutoTimer: false });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const jsonRes = await fetch(`${base}/api/career/export-fifa16`);
    assert.equal(jsonRes.status, 200);
    const jsonBody = await jsonRes.json();
    assert.equal(jsonBody.meta.game, 'FIFA 16');
    assert.equal(jsonBody.meta.teamsCount, 2);

    const tsvRes = await fetch(`${base}/api/career/export-fifa16?file=players`);
    assert.equal(tsvRes.status, 200);
    const tsvText = await tsvRes.text();
    assert.match(tsvText, /Kylian Mbappe/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
