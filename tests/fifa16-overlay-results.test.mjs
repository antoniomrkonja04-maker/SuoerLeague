import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { EventEmitter } from 'node:events';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { createCareerServer } from '../src/career-server.mjs';
import {
  createMatchLobby,
  joinMatchLobbyByCode,
  startLobbyMatch,
  submitLobbyResult,
  toggleLobbyReady,
} from '../src/match-lobby-core.mjs';
import {
  BLACK_FRAME_FULLSCREEN_MARKER,
  NO_FIFA_WINDOW_MARKER,
  defaultCaptureScreenOcr,
  parseScoreFromOcrText,
} from '../launcher/ocr-score-detector.mjs';
import {
  ensureFifa16BorderlessConfig,
  syncSubmitLobbyResult,
} from '../launcher/launcher-core.mjs';
import { createLauncherServer } from '../launcher/launcher-server.mjs';

const execFileAsync = promisify(execFile);
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.removeListener('error', reject);
      resolve(server.address().port);
    });
  });
}

function closeServer(server) {
  return new Promise((resolve) => {
    if (!server?.listening) return resolve();
    server.closeAllConnections?.();
    server.close(() => resolve());
  });
}

function buildSeededLeague({ awayIsCpu = false, preSubmitBogus = false } = {}) {
  let league = {
    name: 'Super League',
    season: '2026/27',
    adminName: 'Admin',
    currentDate: '2026-08-15',
    teams: [
      { id: 'real', name: 'Real Madrid', managerName: 'Admin', managerType: 'human' },
      {
        id: 'mci',
        name: 'Manchester City',
        managerName: awayIsCpu ? 'CPU' : 'Lukas',
        managerType: awayIsCpu ? 'cpu' : 'human',
      },
    ],
    schedule: [
      { id: 'fix-1', round: 1, date: '2026-08-15', homeId: 'real', awayId: 'mci', status: 'scheduled' },
    ],
    matchHistory: [],
    squads: {},
    matchLobbies: [],
  };

  const created = createMatchLobby(league, {
    fixtureId: 'fix-1',
    creatorTeamId: 'real',
    hostSide: 'home',
    seed: 'fifa16-overlay-seed',
  });
  league = created.league;
  const lobbyId = created.lobby.id;

  if (!awayIsCpu) {
    league = joinMatchLobbyByCode(league, created.lobby.code, 'mci').league;
  }
  league = toggleLobbyReady(league, lobbyId, 'real').league;
  league = toggleLobbyReady(league, lobbyId, awayIsCpu ? 'real' : 'mci', awayIsCpu ? { sideOverride: 'away' } : {}).league;
  league = startLobbyMatch(league, lobbyId, 'real').league;

  if (preSubmitBogus) {
    league = submitLobbyResult(league, lobbyId, 'real', {
      homeScore: 23,
      awayScore: 11,
      scorersNote: 'Bogus old OCR from folder date',
      now: '2026-08-15T19:00:00.000Z',
    }).league;
  }

  return {
    league,
    lobby: league.matchLobbies.find((l) => l.id === lobbyId),
  };
}

// ============================================================================
// 1. OCR Hardening: Reject dates/paths/clocks, handle markers, parse EN/DE & split-line
// ============================================================================

test('parseScoreFromOcrText rejects folder date career-online-fu-ballkarriere-23-11-2026, paths, URLs, clocks, and >15 scores', () => {
  const bogusDesktopOcr = [
    'FULL TIME',
    'Real Madrid vs Manchester City',
    'career-online-fu-ballkarriere-23-11-2026-22-40-17',
    'C:\\Users\\anton\\Downloads\\career-online-fu-ballkarriere-23-11-2026-22-40-17',
    'http://127.0.0.1:3000',
    '23.11.2026 18:30',
    '90:00',
  ].join('\n');

  const res = parseScoreFromOcrText(bogusDesktopOcr, {
    homeTeamName: 'Real Madrid',
    awayTeamName: 'Manchester City',
    requireEndscreen: true,
  });
  assert.equal(res.detected, false);

  const dateOnly = parseScoreFromOcrText(
    'FULL TIME\nReal Madrid\nManchester City\n23-11-2026\n45:00\n12:05',
    { homeTeamName: 'Real Madrid', awayTeamName: 'Manchester City' },
  );
  assert.equal(dateOnly.detected, false);

  const unrealistic = parseScoreFromOcrText(
    'FULL TIME\nReal Madrid 23 - 11 Manchester City',
    { homeTeamName: 'Real Madrid', awayTeamName: 'Manchester City' },
  );
  assert.equal(unrealistic.detected, false);
});

test('parseScoreFromOcrText and defaultCaptureScreenOcr handle __NO_FIFA_WINDOW__ and __BLACK_FRAME_FULLSCREEN__ markers', async () => {
  const noWin = parseScoreFromOcrText(NO_FIFA_WINDOW_MARKER, {
    homeTeamName: 'Real Madrid',
    awayTeamName: 'Manchester City',
  });
  assert.equal(noWin.detected, false);
  assert.equal(noWin.waitingForFifa, true);
  assert.equal(noWin.fifaWindowDetected, false);
  assert.equal(noWin.fullscreenBlocked, false);

  const blackFrame = parseScoreFromOcrText(BLACK_FRAME_FULLSCREEN_MARKER, {
    homeTeamName: 'Real Madrid',
    awayTeamName: 'Manchester City',
  });
  assert.equal(blackFrame.detected, false);
  assert.equal(blackFrame.waitingForFifa, false);
  assert.equal(blackFrame.fifaWindowDetected, true);
  assert.equal(blackFrame.fullscreenBlocked, true);
  assert.match(blackFrame.reason, /Borderless/i);

  const calls = [];
  const capNoWin = await defaultCaptureScreenOcr({
    platform: 'win32',
    execFileImpl: async (bin, args) => {
      calls.push({ bin, args });
      return { stdout: `${NO_FIFA_WINDOW_MARKER}\r\n` };
    },
  });
  assert.equal(capNoWin.ok, true);
  assert.equal(capNoWin.waitingForFifa, true);
  assert.equal(capNoWin.fifaWindowDetected, false);
  assert.ok(calls[0].args.includes('-RequireFifaWindow'));

  const capBlack = await defaultCaptureScreenOcr({
    platform: 'win32',
    execFileImpl: async () => ({ stdout: BLACK_FRAME_FULLSCREEN_MARKER }),
  });
  assert.equal(capBlack.ok, true);
  assert.equal(capBlack.fullscreenBlocked, true);
  assert.equal(capBlack.fifaWindowDetected, true);
});

test('parseScoreFromOcrText parses English & German FIFA 16 Full-Time screens including split-line scoreboards', () => {
  // English FIFA 16 Full-Time with REMATCH / ADVANCE / PLAYER RATINGS / HIGHLIGHTS
  const enSplitDelimited = [
    'FT',
    'Real Madrid',
    '3 - 1',
    'Manchester City',
    'REMATCH',
    'ADVANCE',
    'PLAYER RATINGS',
    'HIGHLIGHTS',
    'Possession 52% - 48%',
    'Shots 15 - 9',
  ].join('\n');
  const r1 = parseScoreFromOcrText(enSplitDelimited, {
    homeTeamName: 'Real Madrid',
    awayTeamName: 'Manchester City',
  });
  assert.equal(r1.detected, true);
  assert.equal(r1.homeScore, 3);
  assert.equal(r1.awayScore, 1);
  assert.equal(r1.confidence, 'high');
  assert.equal(r1.swapped, false);

  // Split-line team + digit format (3-letter codes)
  const splitTeamLines = [
    'MATCH PERFORMANCE',
    'RMA 2',
    'MCI 1',
    'ADVANCE',
  ].join('\n');
  const r2 = parseScoreFromOcrText(splitTeamLines, {
    homeTeamName: 'Real Madrid',
    awayTeamName: 'Manchester City',
  });
  assert.equal(r2.detected, true);
  assert.equal(r2.homeScore, 2);
  assert.equal(r2.awayScore, 1);
  assert.equal(r2.confidence, 'high');

  // Split-line standalone digits between team names (German WEITER / RÜCKSPIEL)
  const deSplitDigits = [
    'WEITER',
    'RÜCKSPIEL',
    'SPIELERBEWERTUNGEN',
    'Real Madrid',
    '4',
    '2',
    'Manchester City',
  ].join('\n');
  const r3 = parseScoreFromOcrText(deSplitDigits, {
    homeTeamName: 'Real Madrid',
    awayTeamName: 'Manchester City',
  });
  assert.equal(r3.detected, true);
  assert.equal(r3.homeScore, 4);
  assert.equal(r3.awayScore, 2);
  assert.equal(r3.confidence, 'high');
});

// ============================================================================
// 2. Instant Finalization (H2H, CPU, and overwriting stuck result_pending)
// ============================================================================

test('syncSubmitLobbyResult immediately finalizes H2H, CPU, and stuck result_pending lobbies into table & matchHistory', async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'sl-instant-fin-'));
  const careerServer = createCareerServer({ statePath: path.join(tmpDir, 'state.json') });
  const port = await listen(careerServer);
  const webappUrl = `http://127.0.0.1:${port}`;

  try {
    // Case A: H2H lobby with default autoFinalize=true
    const h2h = buildSeededLeague({ awayIsCpu: false });
    await fetch(`${webappUrl}/api/state`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ expectedRevision: 0, state: { players: [], log: [], league: h2h.league } }),
    });

    const resA = await syncSubmitLobbyResult(webappUrl, {
      lobbyId: h2h.lobby.id,
      homeScore: 2,
      awayScore: 1,
      scorersNote: 'OCR Test H2H',
      managerTeamId: 'real',
    });
    assert.equal(resA.ok, true);
    assert.equal(resA.finalized, true);
    assert.equal(resA.lobby.status, 'completed');
    assert.deepEqual(resA.lobby.finalScore, { home: 2, away: 1 });
    assert.equal(resA.state.league.schedule[0].status, 'completed');
    assert.equal(resA.state.league.schedule[0].homeScore, 2);
    assert.equal(resA.state.league.schedule[0].awayScore, 1);
    assert.equal(resA.state.league.matchHistory.length, 1);

    // Case B: vs-CPU lobby with autoFinalize=true
    const cpu = buildSeededLeague({ awayIsCpu: true });
    const latest1 = await fetch(`${webappUrl}/api/state`).then((r) => r.json());
    await fetch(`${webappUrl}/api/state`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ expectedRevision: latest1.revision, state: { players: [], log: [], league: cpu.league } }),
    });

    const resB = await syncSubmitLobbyResult(webappUrl, {
      lobbyId: cpu.lobby.id,
      homeScore: 3,
      awayScore: 0,
      managerTeamId: 'real',
      autoFinalize: true,
    });
    assert.equal(resB.ok, true);
    assert.equal(resB.finalized, true);
    assert.equal(resB.lobby.status, 'completed');
    assert.equal(resB.state.league.schedule[0].homeScore, 3);
    assert.equal(resB.state.league.schedule[0].awayScore, 0);

    // Case C: Overwriting a stuck result_pending lobby (e.g. previous bogus 23:11)
    const stuck = buildSeededLeague({ awayIsCpu: false, preSubmitBogus: true });
    assert.equal(stuck.lobby.status, 'result_pending');
    assert.equal(stuck.lobby.resultProposal.homeScore, 23);
    const latest2 = await fetch(`${webappUrl}/api/state`).then((r) => r.json());
    await fetch(`${webappUrl}/api/state`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ expectedRevision: latest2.revision, state: { players: [], log: [], league: stuck.league } }),
    });

    const resC = await syncSubmitLobbyResult(webappUrl, {
      lobbyId: stuck.lobby.id,
      homeScore: 1,
      awayScore: 0,
      managerTeamId: 'real',
      autoFinalize: true,
    });
    assert.equal(resC.ok, true);
    assert.equal(resC.finalized, true);
    assert.equal(resC.lobby.status, 'completed');
    assert.deepEqual(resC.lobby.finalScore, { home: 1, away: 0 });
    assert.equal(resC.state.league.schedule[0].homeScore, 1);
    assert.equal(resC.state.league.schedule[0].awayScore, 0);
  } finally {
    await closeServer(careerServer);
    await rm(tmpDir, { recursive: true, force: true });
  }
});

// ============================================================================
// 3. ensureFifa16BorderlessConfig (temp dir only — never touches user Documents!)
// ============================================================================

test('ensureFifa16BorderlessConfig updates FULLSCREEN = 1 -> 0, creates one-time .bak, and preserves all other lines', async () => {
  const tmpDocs = await mkdtemp(path.join(os.tmpdir(), 'sl-fifa-docs-'));
  try {
    const fifaDir = path.join(tmpDocs, 'FIFA 16');
    await mkdir(fifaDir, { recursive: true });
    const iniPath = path.join(fifaDir, 'fifasetup.ini');
    const originalIni = [
      'AUDIO_MIX_MODE = 0',
      'CONFIG_APP_LOCALE = en-US',
      'FULLSCREEN = 1',
      'MSAA_LEVEL = 4',
      'RESOLUTIONHEIGHT = 1080',
      'RESOLUTIONWIDTH = 1920',
      'WAITFORVSYNC = 0',
      '',
    ].join('\r\n');
    await writeFile(iniPath, originalIni, 'utf8');

    const first = await ensureFifa16BorderlessConfig({ documentsDir: tmpDocs });
    assert.equal(first.ok, true);
    assert.equal(first.changed, true);
    assert.equal(first.alreadyBorderless, false);
    assert.equal(first.previousValue, '1');
    assert.equal(first.backupPath, `${iniPath}.bak`);

    const updated = await readFile(iniPath, 'utf8');
    assert.match(updated, /^FULLSCREEN = 0$/m);
    assert.match(updated, /^CONFIG_APP_LOCALE = en-US$/m);
    assert.match(updated, /^RESOLUTIONWIDTH = 1920$/m);
    assert.equal(updated.includes('\r\n'), true);

    const backup = await readFile(`${iniPath}.bak`, 'utf8');
    assert.equal(backup, originalIni);

    // Second call is idempotent and keeps original .bak intact
    const second = await ensureFifa16BorderlessConfig({ documentsDir: tmpDocs });
    assert.equal(second.ok, true);
    assert.equal(second.changed, false);
    assert.equal(second.alreadyBorderless, true);
    assert.equal(await readFile(`${iniPath}.bak`, 'utf8'), originalIni);
  } finally {
    await rm(tmpDocs, { recursive: true, force: true });
  }
});

// ============================================================================
// 4. Launcher Server Routes: /api/fifa16/borderless, /api/overlay/*, OCR Diagnostics & Watcher
// ============================================================================

test('launcher server exposes borderless, overlay start/stop/status, and resilient OCR watcher diagnostics', async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'sl-overlay-srv-'));
  const tmpDocs = path.join(tmpDir, 'docs');
  await mkdir(path.join(tmpDocs, 'FIFA 16'), { recursive: true });
  await writeFile(path.join(tmpDocs, 'FIFA 16', 'fifasetup.ini'), 'FULLSCREEN = 1\r\nRESOLUTIONWIDTH = 1920\r\n', 'utf8');
  const fakeFifaExe = path.join(tmpDir, 'fifa16.exe');
  await writeFile(fakeFifaExe, 'MZ');

  const careerServer = createCareerServer({ statePath: path.join(tmpDir, 'webapp-state.json') });
  const webappPort = await listen(careerServer);
  const webappUrl = `http://127.0.0.1:${webappPort}`;

  const seeded = buildSeededLeague({ awayIsCpu: false });
  await fetch(`${webappUrl}/api/state`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ expectedRevision: 0, state: { players: [], log: [], league: seeded.league } }),
  });

  const ocrFrames = [
    { ok: true, text: NO_FIFA_WINDOW_MARKER, waitingForFifa: true, fifaWindowDetected: false, fullscreenBlocked: false },
    { ok: true, text: BLACK_FRAME_FULLSCREEN_MARKER, waitingForFifa: false, fifaWindowDetected: true, fullscreenBlocked: true },
    { ok: true, text: 'FULL TIME\nReal Madrid 2 - 1 Manchester City\nREMATCH\nADVANCE', fifaWindowDetected: true, fullscreenBlocked: false },
  ];
  let ocrIdx = 0;

  let overlayKills = 0;
  const overlayCalls = [];
  const launcherServer = createLauncherServer({
    configPath: path.join(tmpDir, 'config.json'),
    squadPacksDir: path.join(tmpDir, 'squad-packs'),
    fifaDocumentsDir: tmpDocs,
    token: 'overlay-test-token-1234567890abcdef',
    isProtocolRegistered: async () => true,
    spawnProcess: () => ({ unref() {} }),
    captureScreenOcr: async () => ocrFrames[Math.min(ocrIdx++, ocrFrames.length - 1)],
    spawnOverlay: (opts) => {
      overlayCalls.push(opts);
      const proc = new EventEmitter();
      proc.pid = 42424;
      proc.kill = () => {
        overlayKills += 1;
        proc.emit('exit', 0);
      };
      return proc;
    },
  });

  const port = await listen(launcherServer);
  const base = `http://127.0.0.1:${port}`;
  const headers = {
    'content-type': 'application/json',
    'x-launcher-token': 'overlay-test-token-1234567890abcdef',
  };

  try {
    // Configure launcher
    await fetch(`${base}/api/config`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ webappUrl, exePath: fakeFifaExe, borderlessFullscreen: true, instantFinalizeResult: true }),
    });

    // CSRF check on new POST endpoints
    for (const route of ['/api/fifa16/borderless', '/api/overlay/start', '/api/overlay/stop']) {
      const noTok = await fetch(`${base}${route}`, { method: 'POST', body: '{}' });
      assert.equal(noTok.status, 403, `${route} must reject missing token`);
    }

    // Borderless endpoint updates temp fifasetup.ini
    const blRes = await fetch(`${base}/api/fifa16/borderless`, {
      method: 'POST',
      headers,
      body: '{}',
    }).then((r) => r.json());
    assert.equal(blRes.ok, true);
    assert.equal(blRes.borderless.changed, true);

    // Overlay start -> status -> stop
    const ovStart = await fetch(`${base}/api/overlay/start`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ hotkey: 'F9' }),
    }).then((r) => r.json());
    assert.equal(ovStart.ok, true);
    assert.equal(ovStart.overlay.running, true);
    assert.equal(ovStart.overlay.hotkey, 'F9');
    assert.equal(overlayCalls.length, 1);

    const ovStatus = await fetch(`${base}/api/overlay/status`).then((r) => r.json());
    assert.equal(ovStatus.ok, true);
    assert.equal(ovStatus.overlay.running, true);

    const ovStop = await fetch(`${base}/api/overlay/stop`, {
      method: 'POST',
      headers,
      body: '{}',
    }).then((r) => r.json());
    assert.equal(ovStop.ok, true);
    assert.equal(ovStop.overlay.running, false);
    assert.equal(overlayKills, 1);

    // OCR Scan 1: NO_FIFA_WINDOW -> diagnostic tracked, does not crash
    const scan1 = await fetch(`${base}/api/scan-result`, { method: 'POST', headers, body: '{}' }).then((r) => r.json());
    assert.equal(scan1.ok, true);
    assert.equal(scan1.detected, false);
    assert.equal(scan1.waitingForFifa, true);
    assert.equal(scan1.status.autoDetect.fifaWindowDetected, false);

    // OCR Scan 2: BLACK_FRAME_FULLSCREEN -> fullscreenBlocked warning tracked
    const scan2 = await fetch(`${base}/api/scan-result`, { method: 'POST', headers, body: '{}' }).then((r) => r.json());
    assert.equal(scan2.ok, true);
    assert.equal(scan2.detected, false);
    assert.equal(scan2.fullscreenBlocked, true);
    assert.equal(scan2.status.autoDetect.fullscreenBlocked, true);

    // OCR Scan 3: Valid Full-Time screen -> auto-submitted AND immediately finalized in WebApp!
    const scan3 = await fetch(`${base}/api/scan-result`, { method: 'POST', headers, body: '{}' }).then((r) => r.json());
    assert.equal(scan3.ok, true);
    assert.equal(scan3.detected, true);
    assert.equal(scan3.submitted, true);
    assert.equal(scan3.finalized, true);
    assert.equal(scan3.lobby.status, 'completed');
    assert.deepEqual(scan3.lobby.finalScore, { home: 2, away: 1 });

    const webappState = await fetch(`${webappUrl}/api/state`).then((r) => r.json());
    assert.equal(webappState.state.league.schedule[0].status, 'completed');
    assert.equal(webappState.state.league.schedule[0].homeScore, 2);
    assert.equal(webappState.state.league.schedule[0].awayScore, 1);
    assert.equal(webappState.state.league.matchHistory.length, 1);
  } finally {
    await closeServer(launcherServer);
    await closeServer(careerServer);
    await rm(tmpDir, { recursive: true, force: true });
  }
});

// ============================================================================
// 5. PowerShell Syntax Check & Zero-Emoji Audit
// ============================================================================

test('PowerShell AST parser validates screen-ocr.ps1 and ingame-overlay.ps1 with 0 syntax errors', async (t) => {
  if (process.platform !== 'win32') {
    t.skip('PowerShell AST parser test runs on Windows');
    return;
  }
  const scripts = [
    path.join(repoRoot, 'launcher', 'screen-ocr.ps1'),
    path.join(repoRoot, 'launcher', 'ingame-overlay.ps1'),
  ];
  for (const scriptPath of scripts) {
    const cmd = `$errs = $null; $null = [System.Management.Automation.Language.Parser]::ParseFile('${scriptPath.replace(/'/g, "''")}', [ref]$null, [ref]$errs); if ($errs.Count -gt 0) { $errs | ForEach-Object { [Console]::Error.WriteLine($_.Message) }; exit 1 }`;
    await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', cmd], {
      windowsHide: true,
      timeout: 15000,
    });
  }
});

test('all owned launcher overlay/OCR files contain zero emojis', async () => {
  const emojiRe = /\p{Extended_Pictographic}/u;
  const files = [
    'launcher/screen-ocr.ps1',
    'launcher/ingame-overlay.ps1',
    'launcher/Start-Overlay.cmd',
    'launcher/ocr-score-detector.mjs',
    'launcher/launcher-core.mjs',
    'launcher/launcher-server.mjs',
    'launcher/ui/index.html',
    'launcher/ui/app.js',
    'launcher/ui/styles.css',
    'tests/fifa16-overlay-results.test.mjs',
  ];
  for (const rel of files) {
    const content = await readFile(path.join(repoRoot, rel), 'utf8');
    assert.equal(emojiRe.test(content), false, `Found emoji in ${rel}`);
  }
});
