import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdtemp } from 'node:fs/promises';
import {
  createScoreConfirmationTracker,
  parseScoreFromOcrText,
} from '../launcher/ocr-score-detector.mjs';
import { createLauncherServer } from '../launcher/launcher-server.mjs';
import { createCareerServer } from '../src/career-server.mjs';
import { createMatchLobby, startLobbyMatch, toggleLobbyReady } from '../src/match-lobby-core.mjs';

test('parseScoreFromOcrText detects German FIFA 16 Vollzeit endscreen with team aliases', () => {
  const ocr = [
    'VOLLZEIT',
    'SPIELFAKTEN',
    'FC Bayern 3 - 1 Real Madrid',
    'Ballbesitz 54% - 46%',
    'Schüsse 14 - 8',
  ].join('\n');

  const res = parseScoreFromOcrText(ocr, {
    homeTeamName: 'FC Bayern München',
    awayTeamName: 'Real Madrid',
  });

  assert.equal(res.detected, true);
  assert.equal(res.homeScore, 3);
  assert.equal(res.awayScore, 1);
  assert.equal(res.confidence, 'high');
  assert.equal(res.swapped, false);
});

test('parseScoreFromOcrText detects English Full Time screen and swaps scores if away team is on left', () => {
  const ocr = [
    'FULL TIME',
    'MATCH FACTS',
    'PSG 2 : 4 Dortmund',
    'Shots 9 - 13',
  ].join('\n');

  const res = parseScoreFromOcrText(ocr, {
    homeTeamName: 'Borussia Dortmund',
    awayTeamName: 'Paris Saint-Germain',
  });

  assert.equal(res.detected, true);
  assert.equal(res.homeScore, 4);
  assert.equal(res.awayScore, 2);
  assert.equal(res.swapped, true);
  assert.equal(res.confidence, 'high');
});

test('parseScoreFromOcrText ignores live in-game HUD when endscreen keyword is missing', () => {
  const liveHud = [
    '23:14',
    'Real Madrid 1 - 0 FC Barcelona',
  ].join('\n');

  const res = parseScoreFromOcrText(liveHud, {
    homeTeamName: 'Real Madrid',
    awayTeamName: 'FC Barcelona',
    requireEndscreen: true,
  });

  assert.equal(res.detected, false);
  assert.equal(res.matchedEndscreen, false);
});

test('createScoreConfirmationTracker requires two consecutive identical detections before auto-submit', () => {
  const tracker = createScoreConfirmationTracker({ requiredMatches: 2 });
  const detA = { detected: true, homeScore: 2, awayScore: 1 };
  const detB = { detected: true, homeScore: 3, awayScore: 1 };

  assert.equal(tracker.record('lob-1', detA).confirmed, false);
  assert.equal(tracker.record('lob-1', detB).confirmed, false);
  assert.equal(tracker.record('lob-1', detB).confirmed, true);
});

test('launcher POST /api/scan-result automatically detects and submits score to WebApp without manual typing', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'sl-launcher-ocr-'));
  const statePath = path.join(dir, 'shared-state.json');
  const resultsPath = path.join(dir, 'results-autosave.json');
  const configPath = path.join(dir, 'launcher-config.json');

  const webappServer = createCareerServer({ statePath, resultsPath });
  const launcherServer = createLauncherServer({
    configPath,
    squadPacksDir: path.join(dir, 'squad-packs'),
    isProtocolRegistered: async () => true,
    captureScreenOcr: async () => ({
      ok: true,
      text: 'VOLLZEIT\nReal Madrid 3 - 2 FC Bayern\nSpielfakten',
    }),
  });

  try {
    await new Promise((resolve) => webappServer.listen(0, '127.0.0.1', resolve));
    const webappUrl = `http://127.0.0.1:${webappServer.address().port}`;

    // Seed league with an active LIVE lobby
    let league = {
      name: 'Super League',
      season: '2026/27',
      currentDate: '2026-08-15',
      teams: [
        { id: 'club-1', name: 'Real Madrid', managerType: 'human', managerName: 'Admin' },
        { id: 'club-2', name: 'FC Bayern München', managerType: 'human', managerName: 'Lukas' },
      ],
      schedule: [
        { id: 'fix-1', round: 1, date: '2026-08-15', homeId: 'club-1', awayId: 'club-2', status: 'scheduled' },
      ],
      matchLobbies: [],
    };
    const created = createMatchLobby(league, {
      fixtureId: 'fix-1',
      homeTeamId: 'club-1',
      awayTeamId: 'club-2',
      creatorTeamId: 'club-1',
    });
    league = created.league;
    league = toggleLobbyReady(league, created.lobby.id, 'club-1').league;
    league = toggleLobbyReady(league, created.lobby.id, 'club-2').league;
    league = startLobbyMatch(league, created.lobby.id, 'club-1').league;

    await fetch(`${webappUrl}/api/state`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ expectedRevision: 0, state: { players: [], league, log: [] } }),
    });

    await new Promise((resolve) => launcherServer.listen(0, '127.0.0.1', resolve));
    const launcherUrl = `http://127.0.0.1:${launcherServer.address().port}`;

    // Save webappUrl into launcher config
    const boot = await (await fetch(`${launcherUrl}/api/bootstrap`)).json();
    const headers = {
      'content-type': 'application/json',
      'x-launcher-token': boot.token,
    };
    await fetch(`${launcherUrl}/api/config`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ webappUrl, autoDetectResult: true }),
    });

    // Trigger OCR scan with autoSubmit
    const scanRes = await fetch(`${launcherUrl}/api/scan-result`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ autoSubmit: true }),
    });
    assert.equal(scanRes.status, 200);
    const scanJson = await scanRes.json();
    assert.equal(scanJson.ok, true);
    assert.equal(scanJson.detected, true);
    assert.equal(scanJson.homeScore, 3);
    assert.equal(scanJson.awayScore, 2);
    assert.equal(scanJson.submitted, true);
    assert.equal(scanJson.lobby.resultProposal.homeScore, 3);
    assert.equal(scanJson.lobby.resultProposal.awayScore, 2);
  } finally {
    const closeLauncher = launcherServer.listening ? new Promise((resolve) => launcherServer.close(resolve)) : Promise.resolve();
    const closeWebapp = webappServer.listening ? new Promise((resolve) => webappServer.close(resolve)) : Promise.resolve();
    launcherServer.closeAllConnections?.();
    webappServer.closeAllConnections?.();
    await Promise.all([closeLauncher, closeWebapp]);
  }
});
