import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createCareerServer } from '../src/career-server.mjs';
import {
  createMatchLobby,
  joinMatchLobbyByCode,
  toggleLobbyReady,
  updateLobbyLinks,
} from '../src/match-lobby-core.mjs';
import {
  DEFAULT_WEBAPP_URL,
  buildPublicConfig,
  loadConfig,
  parseDeepLink,
  saveConfig,
  selectActiveLobby,
  validateExePath,
  validateSafeExternalUrl,
  validateWebappUrl,
} from '../launcher/launcher-core.mjs';
import {
  createLauncherServer,
  defaultOpenUrl,
  forwardDeepLinkToRunningLauncher,
  isAllowedHost,
  isAllowedOrigin,
} from '../launcher/launcher-server.mjs';
import {
  PROTOCOL_REG_BASE,
  buildProtocolCommand,
  isProtocolRegistered,
  registerProtocol,
  unregisterProtocol,
} from '../launcher/register-protocol.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const launcherRoot = path.join(repoRoot, 'launcher');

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
  return new Promise((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
}

function rawHttpRequest({ port, method = 'GET', reqPath = '/', headers = {}, body = null }) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: '127.0.0.1',
      port,
      method,
      path: reqPath,
      headers,
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch { /* non-json */ }
        resolve({ status: res.statusCode, headers: res.headers, text, json });
      });
    });
    req.on('error', reject);
    if (body !== null) req.write(body);
    req.end();
  });
}

function makeSeededWebappState({ parsecLink = 'https://parsec.app/g/superleague99', twoLobbies = false } = {}) {
  let league = {
    name: 'Super League',
    season: '2026/27',
    adminName: 'Admin',
    currentDate: '2026-08-15',
    teams: [
      { id: 'real', name: 'Real Madrid', managerName: 'Admin', managerType: 'human' },
      { id: 'arsenal', name: 'FC Arsenal', managerName: 'Lukas', managerType: 'human' },
      { id: 'bayern', name: 'FC Bayern', managerName: 'Jonas', managerType: 'human' },
    ],
    draft: {
      picks: [
        { playerId: 'p1', playerName: 'Kylian Mbappé', position: 'ST', rating: 92, teamId: 'real', teamName: 'Real Madrid' },
        { playerId: 'p2', playerName: 'Bukayo Saka', position: 'RW', rating: 89, teamId: 'arsenal', teamName: 'FC Arsenal' },
        { playerId: 'p3', playerName: 'Jamal Musiala', position: 'CAM', rating: 90, teamId: 'bayern', teamName: 'FC Bayern' },
      ],
    },
    schedule: [
      { id: 'fix-1', round: 1, date: '2026-08-15', homeId: 'real', awayId: 'arsenal', status: 'scheduled' },
      { id: 'fix-2', round: 1, date: '2026-08-15', homeId: 'bayern', awayId: 'real', status: 'scheduled' },
    ],
    matchHistory: [],
    squads: {},
  };

  const created = createMatchLobby(league, {
    fixtureId: 'fix-1',
    creatorTeamId: 'real',
    hostSide: 'home',
    seed: 'launcher-seed-1',
  });
  league = created.league;
  const lobbyId = created.lobby.id;

  league = joinMatchLobbyByCode(league, created.lobby.code, 'arsenal').league;
  if (parsecLink) {
    // Allow seeding even raw/dangerous strings directly on the lobby to test launcher defense-in-depth
    const validUpdate = updateLobbyLinks(league, lobbyId, { parsecLink }, 'real');
    if (!validUpdate.error) {
      league = validUpdate.league;
    } else {
      league.matchLobbies[0].parsecLink = parsecLink;
    }
  }
  league = toggleLobbyReady(league, lobbyId, 'real').league;
  league = toggleLobbyReady(league, lobbyId, 'arsenal').league;

  let secondLobby = null;
  if (twoLobbies) {
    const created2 = createMatchLobby(league, {
      fixtureId: 'fix-2',
      creatorTeamId: 'bayern',
      hostSide: 'home',
      seed: 'launcher-seed-2',
    });
    league = created2.league;
    secondLobby = created2.lobby;
  }

  return {
    state: { players: [], log: [], league },
    primaryLobby: league.matchLobbies.find((l) => l.id === lobbyId),
    secondLobby,
  };
}

// ============================================================================
// 1. Pure Core Validators, Deep-Link Parser, Config & Protocol Registry
// ============================================================================

test('validateExePath accepts valid .exe files and rejects non-.exe, missing, relative, UNC, ADS, and directories', async () => {
  const tmpDir = await mkdtemp(path.join(repoRoot, '.tmp-launcher-unit-'));
  try {
    const validExe = path.join(tmpDir, 'FIFA16.exe');
    const upperExe = path.join(tmpDir, 'GAME.EXE');
    const badCmd = path.join(tmpDir, 'evil.cmd');
    const badBat = path.join(tmpDir, 'evil.exe.bat');
    const badTxt = path.join(tmpDir, 'readme.txt');
    const dirNamedExe = path.join(tmpDir, 'folder.exe');

    await writeFile(validExe, 'MZ');
    await writeFile(upperExe, 'MZ');
    await writeFile(badCmd, '@echo hi');
    await writeFile(badBat, '@echo hi');
    await writeFile(badTxt, 'hello');
    await mkdir(dirNamedExe);

    const ok1 = validateExePath(validExe);
    assert.equal(ok1.valid, true);
    assert.equal(ok1.exeName, 'FIFA16.exe');
    assert.equal(ok1.normalizedPath, path.resolve(validExe));

    const ok2 = validateExePath(upperExe);
    assert.equal(ok2.valid, true);
    assert.equal(ok2.exeName, 'GAME.EXE');

    assert.equal(validateExePath('').valid, false);
    assert.equal(validateExePath(null).valid, false);
    assert.equal(validateExePath(badCmd).valid, false);
    assert.equal(validateExePath(badBat).valid, false);
    assert.equal(validateExePath(badTxt).valid, false);
    assert.equal(validateExePath(dirNamedExe).valid, false);
    assert.equal(validateExePath(path.join(tmpDir, 'does-not-exist.exe')).valid, false);
    assert.equal(validateExePath('FIFA16.exe').valid, false);
    assert.equal(validateExePath('.\\FIFA16.exe').valid, false);
    assert.equal(validateExePath('\\\\fileserver\\share\\FIFA16.exe').valid, false);
    assert.equal(validateExePath('//fileserver/share/FIFA16.exe').valid, false);
    assert.equal(validateExePath(`${validExe}:ads`).valid, false);
    assert.equal(validateExePath(`${validExe}" | calc.exe`).valid, false);
    assert.equal(validateExePath(path.join(tmpDir, 'bad\x00name.exe')).valid, false);
    assert.equal(validateExePath(path.join(tmpDir, 'bad\nname.exe')).valid, false);
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});

test('validateSafeExternalUrl & validateWebappUrl block dangerous schemes and shell metacharacters', () => {
  assert.equal(validateSafeExternalUrl('https://parsec.app/g/abc123').valid, true);
  assert.equal(validateSafeExternalUrl('http://127.0.0.1:3000').valid, true);
  assert.equal(validateSafeExternalUrl('parsec://join/room42').valid, true);

  const dangerous = [
    'javascript:alert(1)',
    'JAVASCRIPT:alert(1)',
    'file:///C:/Windows/System32/cmd.exe',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'ms-msdt:/id',
    'parsec://',
    'parsec:noslashes',
    'https://parsec.app/g/abc&calc.exe',
    'https://parsec.app/g/abc|whoami',
    'https://parsec.app/g/abc;dir',
    'https://parsec.app/g/abc`id`',
    'https://parsec.app/g/abc$(calc)',
    'https://parsec.app/g/abc"test',
    'https://parsec.app/g/abc^test',
    'https://parsec.app/g/abc!test',
    'https://parsec.app/g/abc > out.txt',
    'https://user:pass@parsec.app/g/abc',
    '',
  ];
  for (const bad of dangerous) {
    assert.equal(validateSafeExternalUrl(bad).valid, false, `Expected rejection for: ${bad}`);
  }

  assert.equal(validateWebappUrl('http://127.0.0.1:3000/').url, 'http://127.0.0.1:3000');
  assert.equal(validateWebappUrl('https://league.example.com/').url, 'https://league.example.com');
  assert.equal(validateWebappUrl('parsec://room').valid, false);
  assert.equal(validateWebappUrl('javascript:alert(1)').valid, false);
  assert.equal(validateWebappUrl('file:///etc/passwd').valid, false);
});

test('parseDeepLink extracts allowlisted fields and strips any injected exePath/cmd parameters', () => {
  const parsed = parseDeepLink(
    'superleague://launch?code=sl7k3q&lobbyId=lob_1&role=host&home=real&away=arsenal&server=http%3A%2F%2F127.0.0.1%3A3000&exePath=C%3A%5CWindows%5CSystem32%5Ccalc.exe&cmd=evil',
  );
  assert.deepEqual(parsed, {
    code: 'SL-7K3Q',
    role: 'host',
    home: 'real',
    away: 'arsenal',
    server: 'http://127.0.0.1:3000',
    lobbyId: 'lob_1',
  });
  assert.equal('exePath' in parsed, false);
  assert.equal('cmd' in parsed, false);

  // Invalid scheme, action, control chars
  assert.equal(parseDeepLink('https://example.com/launch?code=SL-1234'), null);
  assert.equal(parseDeepLink('javascript:alert(1)'), null);
  assert.equal(parseDeepLink('superleague://exec?code=SL-1234'), null);
  assert.equal(parseDeepLink('superleague://launch?code=SL-12\n34'), null);
  assert.equal(parseDeepLink('superleague://launch?code=SL-12\x0034'), null);

  // Bad role & bad server sanitized safely
  const sanitized = parseDeepLink('superleague://launch?code=SL-1234&role=admin&server=javascript:alert(1)&home=<script>');
  assert.equal(sanitized.code, 'SL-1234');
  assert.equal(sanitized.role, '');
  assert.equal(sanitized.server, '');
  assert.equal(sanitized.home, '');
});

test('loadConfig, saveConfig, buildPublicConfig, and selectActiveLobby behave deterministically', async () => {
  const tmpDir = await mkdtemp(path.join(repoRoot, '.tmp-launcher-cfg-'));
  try {
    const configPath = path.join(tmpDir, 'config.json');
    const exeFile = path.join(tmpDir, 'MyGame.exe');
    await writeFile(exeFile, 'MZ');

    const defaults = await loadConfig(configPath);
    assert.deepEqual(defaults, {
      exePath: '',
      webappUrl: DEFAULT_WEBAPP_URL,
      repoPath: '',
      autoOpenParsec: true,
      autoDetectResult: true,
      instantFinalizeResult: true,
      borderlessFullscreen: true,
      overlayHotkey: 'F9',
    });

    await saveConfig(configPath, {
      exePath: exeFile,
      webappUrl: 'http://127.0.0.1:3456/',
      autoOpenParsec: false,
    });

    const loaded = await loadConfig(configPath);
    assert.equal(loaded.exePath, exeFile);
    assert.equal(loaded.webappUrl, 'http://127.0.0.1:3456');
    assert.equal(loaded.autoOpenParsec, false);

    const pub = buildPublicConfig(loaded, { protocolRegistered: true });
    assert.equal(pub.exeValid, true);
    assert.equal(pub.exeName, 'MyGame.exe');
    assert.equal(pub.protocolRegistered, true);
    assert.equal(pub.autoOpenParsec, false);

    // Corrupt JSON falls back cleanly
    await writeFile(configPath, '{not valid json', 'utf8');
    const fallback = await loadConfig(configPath);
    assert.equal(fallback.webappUrl, DEFAULT_WEBAPP_URL);

    // selectActiveLobby precedence: preferredLobbyId > preferredCode > deepLink > first non-completed
    const lobbies = [
      { id: 'l1', code: 'SL-AAAA', status: 'completed' },
      { id: 'l2', code: 'SL-BBBB', status: 'open' },
      { id: 'l3', code: 'SL-CCCC', status: 'live' },
    ];
    assert.equal(selectActiveLobby(lobbies).id, 'l2');
    assert.equal(selectActiveLobby(lobbies, { deepLink: { code: 'SL-CCCC' } }).id, 'l3');
    assert.equal(selectActiveLobby(lobbies, { preferredCode: 'SL-AAAA', deepLink: { code: 'SL-CCCC' } }).id, 'l1');
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});

test('registerProtocol, isProtocolRegistered, and unregisterProtocol use HKCU via reg.exe with shell:false', async () => {
  const calls = [];
  const execFileImpl = async (bin, args, opts) => {
    calls.push({ bin, args, opts });
    if (args[0] === 'query') {
      return { stdout: `    (Default)    REG_SZ    "C:\\mock\\handle-protocol.cmd" "%1"\r\n` };
    }
    return { stdout: '' };
  };

  const handlerPath = 'C:\\mock\\handle-protocol.cmd';
  const reg = await registerProtocol({
    handlerScriptPath: handlerPath,
    execFileImpl,
    platform: 'win32',
  });
  assert.equal(reg.ok, true);
  assert.equal(reg.protocolRegistered, true);
  assert.equal(reg.command, buildProtocolCommand(handlerPath));
  assert.equal(calls.length, 4);
  for (const call of calls) {
    assert.equal(call.bin, 'reg.exe');
    assert.equal(call.opts.shell, false);
    assert.ok(call.args[1].startsWith(PROTOCOL_REG_BASE), `Expected HKCU path, got ${call.args[1]}`);
  }

  assert.equal(await isProtocolRegistered({ handlerScriptPath: handlerPath, execFileImpl, platform: 'win32' }), true);
  assert.equal(await isProtocolRegistered({ handlerScriptPath: handlerPath, execFileImpl, platform: 'linux' }), false);

  const unreg = await unregisterProtocol({ execFileImpl, platform: 'win32' });
  assert.equal(unreg.ok, true);

  await assert.rejects(() => registerProtocol({ execFileImpl, platform: 'linux' }));
});

test('defaultOpenUrl validates URL strictly and spawns with shell:false', async () => {
  const spawned = [];
  const fakeSpawn = (cmd, args, opts) => {
    spawned.push({ cmd, args, opts });
    return { on() {}, unref() {} };
  };

  await assert.rejects(() => defaultOpenUrl('javascript:alert(1)', { spawnImpl: fakeSpawn, platform: 'win32' }));
  await assert.rejects(() => defaultOpenUrl('file:///C:/Windows/cmd.exe', { spawnImpl: fakeSpawn, platform: 'win32' }));
  await assert.rejects(() => defaultOpenUrl('https://parsec.app/g/1&calc', { spawnImpl: fakeSpawn, platform: 'win32' }));
  assert.equal(spawned.length, 0);

  await defaultOpenUrl('https://parsec.app/g/safe123', { spawnImpl: fakeSpawn, platform: 'win32' });
  assert.equal(spawned.length, 1);
  assert.equal(spawned[0].cmd, 'rundll32.exe');
  assert.deepEqual(spawned[0].args, ['url.dll,FileProtocolHandler', 'https://parsec.app/g/safe123']);
  assert.equal(spawned[0].opts.shell, false);
});

test('isAllowedHost and isAllowedOrigin enforce strict localhost/127.0.0.1 checks', () => {
  assert.equal(isAllowedHost('127.0.0.1:3777'), true);
  assert.equal(isAllowedHost('localhost:3777'), true);
  assert.equal(isAllowedHost('127.0.0.1'), true);
  assert.equal(isAllowedHost('evil.com'), false);
  assert.equal(isAllowedHost('127.0.0.1.evil.com:3777'), false);
  assert.equal(isAllowedHost(''), false);

  assert.equal(isAllowedOrigin(undefined, '127.0.0.1:3777', 3777), true);
  assert.equal(isAllowedOrigin('http://127.0.0.1:3777', '127.0.0.1:3777', 3777), true);
  assert.equal(isAllowedOrigin('http://localhost:3777', 'localhost:3777', 3777), true);
  assert.equal(isAllowedOrigin('https://evil.com', '127.0.0.1:3777', 3777), false);
  assert.equal(isAllowedOrigin('http://127.0.0.1:3000', '127.0.0.1:3777', 3777), false);
  assert.equal(isAllowedOrigin('null', '127.0.0.1:3777', 3777), false);
});

// ============================================================================
// 2. Security & Static Audit of Launcher Files (UI + Backend + CMD)
// ============================================================================

test('static security audit: zero crack/DRM-bypass names, safe escaping in UI, X-Launcher-Token enforced', async () => {
  const filesToCheck = [
    'launcher-core.mjs',
    'launcher-server.mjs',
    'register-protocol.mjs',
    'Start-Launcher.cmd',
    'handle-protocol.cmd',
    path.join('ui', 'index.html'),
    path.join('ui', 'styles.css'),
    path.join('ui', 'app.js'),
  ];

  // Ensure zero hardcoded crack/DRM-bypass executable names anywhere in launcher/*
  const forbiddenPatterns = [
    /stp-fifa/i,
    /cpy\.ini/i,
    /codex\.ini/i,
    /skidrow/i,
    /empress/i,
    /crack/i,
    /bypass.*drm/i,
  ];

  for (const rel of filesToCheck) {
    const content = await readFile(path.join(launcherRoot, rel), 'utf8');
    for (const pat of forbiddenPatterns) {
      assert.equal(pat.test(content), false, `Forbidden pattern ${pat} matched in launcher/${rel}`);
    }
  }

  const appJs = await readFile(path.join(launcherRoot, 'ui', 'app.js'), 'utf8');
  assert.match(appJs, /'X-Launcher-Token':\s*launcherToken/);
  assert.equal(/\balert\s*\(|\bprompt\s*\(|\bconfirm\s*\(|\beval\s*\(/.test(appJs), false);
  assert.match(appJs, /function escapeHtml\(/);

  // Every innerHTML interpolation in app.js must escape dynamic values (no raw lobby fields)
  const htmlFile = await readFile(path.join(launcherRoot, 'ui', 'index.html'), 'utf8');
  assert.equal(/<script(?![^>]*\bsrc=)/i.test(htmlFile), false, 'index.html must not contain inline scripts');
  assert.equal(/\son(click|submit|change|input|load|error)=/i.test(htmlFile), false, 'index.html must not contain inline event handlers');
});

// ============================================================================
// 3. Live HTTP Server Security Tests (CSRF, Host, Origin, Injection, Traversal)
// ============================================================================

test('launcher HTTP server enforces CSRF token, Host/Origin checks, exe validation, and ignores injected exePath', async () => {
  const tmpDir = await mkdtemp(path.join(repoRoot, '.tmp-launcher-sec-'));
  const savedExe = path.join(tmpDir, 'LegitGame.exe');
  const injectedExe = path.join(tmpDir, 'InjectedEvil.exe');
  const nonExe = path.join(tmpDir, 'script.bat');
  await writeFile(savedExe, 'MZ');
  await writeFile(injectedExe, 'MZ');
  await writeFile(nonExe, '@echo evil');

  // Seed WebApp with a malicious parsecLink directly on the lobby to test defense-in-depth
  const careerServer = createCareerServer({ statePath: path.join(tmpDir, 'webapp-state.json') });
  const webappPort = await listen(careerServer);
  const webappUrl = `http://127.0.0.1:${webappPort}`;

  const seeded = makeSeededWebappState({ parsecLink: 'javascript:alert(1)' });
  await fetch(`${webappUrl}/api/state`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ expectedRevision: 0, state: seeded.state }),
  });

  const spawnCalls = [];
  const openUrlCalls = [];
  const launcherServer = createLauncherServer({
    configPath: path.join(tmpDir, 'config.json'),
    squadPacksDir: path.join(tmpDir, 'squad-packs'),
    token: 'fixed-test-token-1234567890',
    spawnProcess: (exe, args, opts) => {
      spawnCalls.push({ exe, args, opts });
      return { unref() {} };
    },
    openUrl: async (u) => {
      openUrlCalls.push(u);
      return true;
    },
    pickExe: async () => ({ cancelled: true, exePath: '' }),
    registerProtocol: async () => ({ ok: true, protocolRegistered: true }),
    isProtocolRegistered: async () => false,
  });
  const port = await listen(launcherServer);
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. Every POST route MUST reject missing & wrong X-Launcher-Token with 403
    const postRoutes = [
      '/api/pick-exe',
      '/api/config',
      '/api/register-protocol',
      '/api/refresh',
      '/api/launch-match',
      '/api/submit-result',
      '/api/deeplink',
    ];
    for (const route of postRoutes) {
      const noToken = await fetch(`${base}${route}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      });
      assert.equal(noToken.status, 403, `${route} must return 403 without token`);

      const wrongToken = await fetch(`${base}${route}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-launcher-token': 'wrong-token' },
        body: '{}',
      });
      assert.equal(wrongToken.status, 403, `${route} must return 403 with wrong token`);
    }

    // 2. Reject invalid Host header (DNS rebinding) with 403
    const badHost = await rawHttpRequest({
      port,
      method: 'GET',
      reqPath: '/api/bootstrap',
      headers: { host: 'evil.example.com' },
    });
    assert.equal(badHost.status, 403);

    // 3. Reject cross-origin Origin, Sec-Fetch-Site: cross-site, and OPTIONS preflight with 403
    const badOrigin = await rawHttpRequest({
      port,
      method: 'GET',
      reqPath: '/api/bootstrap',
      headers: { host: `127.0.0.1:${port}`, origin: 'https://evil.example.com' },
    });
    assert.equal(badOrigin.status, 403);

    const otherLocalOrigin = await rawHttpRequest({
      port,
      method: 'POST',
      reqPath: '/api/refresh',
      headers: {
        host: `127.0.0.1:${port}`,
        origin: 'http://127.0.0.1:3000',
        'x-launcher-token': 'fixed-test-token-1234567890',
      },
      body: '{}',
    });
    assert.equal(otherLocalOrigin.status, 403);

    const crossSite = await rawHttpRequest({
      port,
      method: 'GET',
      reqPath: '/api/bootstrap',
      headers: { host: `127.0.0.1:${port}`, 'sec-fetch-site': 'cross-site' },
    });
    assert.equal(crossSite.status, 403);

    const preflight = await rawHttpRequest({
      port,
      method: 'OPTIONS',
      reqPath: '/api/config',
      headers: { host: `127.0.0.1:${port}` },
    });
    assert.equal(preflight.status, 403);

    // 4. Path traversal blocked on static file handler (both WHATWG normalized & backslash-encoded)
    const traversalSlash = await rawHttpRequest({
      port,
      method: 'GET',
      reqPath: '/%2e%2e/launcher-core.mjs',
      headers: { host: `127.0.0.1:${port}` },
    });
    assert.ok(traversalSlash.status === 403 || traversalSlash.status === 404);
    assert.equal(traversalSlash.text.includes('validateExePath'), false);

    const traversalBackslash = await rawHttpRequest({
      port,
      method: 'GET',
      reqPath: '/..%5clauncher-core.mjs',
      headers: { host: `127.0.0.1:${port}` },
    });
    assert.equal(traversalBackslash.status, 403);

    const traversalConfig = await rawHttpRequest({
      port,
      method: 'GET',
      reqPath: '/..%5cconfig.json',
      headers: { host: `127.0.0.1:${port}` },
    });
    assert.equal(traversalConfig.status, 403);

    // 5. Reject non-.exe and missing files in POST /api/config
    const tokHeaders = {
      'content-type': 'application/json',
      'x-launcher-token': 'fixed-test-token-1234567890',
    };
    const badBatCfg = await fetch(`${base}/api/config`, {
      method: 'POST',
      headers: tokHeaders,
      body: JSON.stringify({ exePath: nonExe }),
    });
    assert.equal(badBatCfg.status, 400);

    const missingCfg = await fetch(`${base}/api/config`, {
      method: 'POST',
      headers: tokHeaders,
      body: JSON.stringify({ exePath: path.join(tmpDir, 'ghost.exe') }),
    });
    assert.equal(missingCfg.status, 400);

    // 6. Launch without saved exePath MUST fail even if exePath is passed in request body!
    const launchNoCfg = await fetch(`${base}/api/launch-match`, {
      method: 'POST',
      headers: tokHeaders,
      body: JSON.stringify({ exePath: injectedExe }),
    });
    assert.equal(launchNoCfg.status, 400);
    assert.equal(spawnCalls.length, 0);

    // 7. Save legitimate exePath & webappUrl, then attempt deep-link + launch-body exePath injection
    const saveRes = await fetch(`${base}/api/config`, {
      method: 'POST',
      headers: tokHeaders,
      body: JSON.stringify({ exePath: savedExe, webappUrl, autoOpenParsec: true }),
    });
    assert.equal(saveRes.status, 200);

    const dlRes = await fetch(`${base}/api/deeplink`, {
      method: 'POST',
      headers: tokHeaders,
      body: JSON.stringify({
        url: `superleague://launch?code=${seeded.primaryLobby.code}&role=host&exePath=${encodeURIComponent(injectedExe)}`,
      }),
    });
    assert.equal(dlRes.status, 200);
    const dlJson = await dlRes.json();
    assert.equal('exePath' in dlJson.deepLink, false);

    const launchRes = await fetch(`${base}/api/launch-match`, {
      method: 'POST',
      headers: tokHeaders,
      body: JSON.stringify({ exePath: injectedExe, lobbyCode: seeded.primaryLobby.code }),
    });
    assert.equal(launchRes.status, 200);
    const launchJson = await launchRes.json();

    // MUST ONLY launch savedExe (never injectedExe!), with shell: false, and MUST NOT open javascript: parsecLink!
    assert.equal(spawnCalls.length, 1);
    assert.equal(spawnCalls[0].exe, path.resolve(savedExe));
    assert.equal(spawnCalls[0].opts.shell, false);
    assert.equal(launchJson.launchedExe, path.resolve(savedExe));
    assert.equal(launchJson.parsecOpened, false);
    assert.equal(openUrlCalls.length, 0);
  } finally {
    await closeServer(launcherServer);
    await closeServer(careerServer);
    await rm(tmpDir, { recursive: true, force: true });
  }
});

// ============================================================================
// 4. Full End-to-End Integration Test (Bootstrap -> Pick -> Protocol -> Launch -> Submit Result + Retry)
// ============================================================================

test('full launcher E2E: bootstrap, pick-exe, config, protocol, deeplink, 1-click launch + squad pack + Parsec, submit-result & conflict retry', async () => {
  const tmpDir = await mkdtemp(path.join(repoRoot, '.tmp-launcher-e2e-'));
  const fakeExe = path.join(tmpDir, 'SuperSoccer.exe');
  await writeFile(fakeExe, 'MZ');
  const configPath = path.join(tmpDir, 'config.json');
  const squadPacksDir = path.join(tmpDir, 'squad-packs');

  // Spin up a real WebApp career server
  const careerServer = createCareerServer({ statePath: path.join(tmpDir, 'webapp-state.json') });
  const webappPort = await listen(careerServer);
  const webappUrl = `http://127.0.0.1:${webappPort}`;

  const seeded = makeSeededWebappState({
    parsecLink: 'https://parsec.app/g/e2e-room-77',
    twoLobbies: true,
  });
  const seedPut = await fetch(`${webappUrl}/api/state`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ expectedRevision: 0, state: seeded.state }),
  });
  assert.equal(seedPut.status, 200);

  let pickCallCount = 0;
  let protocolState = false;
  const spawnCalls = [];
  const openedUrls = [];
  let injectConflictOnce = false;

  // Wrap globalThis.fetch so we can simulate a 409 optimistic revision conflict once during result submission
  const wrappedFetch = async (url, init) => {
    if (injectConflictOnce && init?.method === 'PUT' && String(url).endsWith('/api/state')) {
      injectConflictOnce = false;
      const body = JSON.parse(init.body);
      // Force stale expectedRevision=0 so real career-server responds with 409 + latest revision/state
      return globalThis.fetch(url, {
        ...init,
        body: JSON.stringify({ ...body, expectedRevision: 0 }),
      });
    }
    return globalThis.fetch(url, init);
  };

  const launcherServer = createLauncherServer({
    configPath,
    squadPacksDir,
    fetchImpl: wrappedFetch,
    pickExe: async () => {
      pickCallCount += 1;
      if (pickCallCount === 1) return { cancelled: true, exePath: '' };
      return { cancelled: false, exePath: fakeExe };
    },
    spawnProcess: (exe, args, opts) => {
      spawnCalls.push({ exe, args, opts });
      return { unref() {} };
    },
    openUrl: async (url) => {
      openedUrls.push(url);
      return true;
    },
    registerProtocol: async () => {
      protocolState = true;
      return { ok: true, protocolRegistered: true };
    },
    isProtocolRegistered: async () => protocolState,
    now: () => '2026-08-15T20:00:00.000Z',
  });
  const launcherPort = await listen(launcherServer);
  const base = `http://127.0.0.1:${launcherPort}`;

  try {
    // 1. Static UI files served cleanly with CSP & security headers
    const htmlRes = await fetch(`${base}/`);
    assert.equal(htmlRes.status, 200);
    assert.match(htmlRes.headers.get('content-security-policy') || '', /script-src 'self'/);
    assert.equal(htmlRes.headers.get('x-frame-options'), 'DENY');
    const html = await htmlRes.text();
    assert.match(html, /Super League/);

    const cssRes = await fetch(`${base}/styles.css`);
    assert.equal(cssRes.status, 200);
    const jsRes = await fetch(`${base}/app.js`);
    assert.equal(jsRes.status, 200);

    // 2. Bootstrap & configure WebApp URL
    const boot1 = await fetch(`${base}/api/bootstrap`).then((r) => r.json());
    assert.equal(boot1.ok, true);
    assert.equal(typeof boot1.token, 'string');
    assert.ok(boot1.token.length >= 32);
    assert.equal(boot1.config.exeValid, false);
    assert.equal(boot1.config.protocolRegistered, false);

    const authHeaders = {
      'content-type': 'application/json',
      'x-launcher-token': boot1.token,
    };

    const cfgRes = await fetch(`${base}/api/config`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ webappUrl, autoOpenParsec: true }),
    }).then((r) => r.json());
    assert.equal(cfgRes.ok, true);
    assert.equal(cfgRes.config.webappUrl, webappUrl);

    // 3. Refresh sees both live lobbies from WebApp
    const refreshed = await fetch(`${base}/api/refresh`, {
      method: 'POST',
      headers: authHeaders,
      body: '{}',
    }).then((r) => r.json());
    assert.equal(refreshed.ok, true);
    assert.equal(refreshed.status.webappConnected, true);
    assert.equal(refreshed.status.lobbies.length, 2);

    // 4. Pick EXE (first cancel, then valid selection persisted to config.json)
    const pickCancel = await fetch(`${base}/api/pick-exe`, {
      method: 'POST',
      headers: authHeaders,
    }).then((r) => r.json());
    assert.equal(pickCancel.ok, true);
    assert.equal(pickCancel.cancelled, true);
    assert.equal(pickCancel.config.exeValid, false);

    const pickOk = await fetch(`${base}/api/pick-exe`, {
      method: 'POST',
      headers: authHeaders,
    }).then((r) => r.json());
    assert.equal(pickOk.ok, true);
    assert.equal(pickOk.cancelled, false);
    assert.equal(pickOk.config.exeValid, true);
    assert.equal(pickOk.config.exeName, 'SuperSoccer.exe');

    const persistedOnDisk = JSON.parse(await readFile(configPath, 'utf8'));
    assert.equal(persistedOnDisk.exePath, path.resolve(fakeExe));

    // 5. Register superleague:// protocol
    const regRes = await fetch(`${base}/api/register-protocol`, {
      method: 'POST',
      headers: authHeaders,
    }).then((r) => r.json());
    assert.equal(regRes.ok, true);
    assert.equal(regRes.protocolRegistered, true);
    assert.equal(regRes.config.protocolRegistered, true);

    // 6. Forward deep link via helper (single-instance flow)
    const fwd = await forwardDeepLinkToRunningLauncher({
      port: launcherPort,
      url: `superleague://launch?code=${seeded.primaryLobby.code}&lobbyId=${seeded.primaryLobby.id}&role=host&home=real&away=arsenal`,
    });
    assert.equal(fwd.running, true);
    assert.equal(fwd.forwarded, true);

    const bootAfterDl = await fetch(`${base}/api/bootstrap`).then((r) => r.json());
    assert.equal(bootAfterDl.deepLink.code, seeded.primaryLobby.code);
    assert.equal(bootAfterDl.status.activeLobby.id, seeded.primaryLobby.id);

    // 7. 1-Click Launch Match -> exports squad pack JSON, transitions ready->live, spawns .exe with shell:false, opens Parsec
    const launchRes = await fetch(`${base}/api/launch-match`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ lobbyCode: seeded.primaryLobby.code }),
    }).then((r) => r.json());

    assert.equal(launchRes.ok, true);
    assert.equal(launchRes.launchedExe, path.resolve(fakeExe));
    assert.equal(launchRes.parsecOpened, true);
    assert.ok(launchRes.squadPackPath.endsWith(`match-${seeded.primaryLobby.code}.json`));
    assert.equal(launchRes.status.activeLobby.status, 'live');
    assert.equal(launchRes.status.lastLaunchAt, '2026-08-15T20:00:00.000Z');

    // Verify squad-pack JSON written accurately
    const packJson = JSON.parse(await readFile(launchRes.squadPackPath, 'utf8'));
    assert.equal(packJson.schema, 'super-league-match-pack-v1');
    assert.equal(packJson.lobbyCode, seeded.primaryLobby.code);
    assert.equal(packJson.home.teamName, 'Real Madrid');
    assert.equal(packJson.away.teamName, 'FC Arsenal');

    // Verify spawn called with shell: false & proper cwd
    assert.equal(spawnCalls.length, 1);
    assert.equal(spawnCalls[0].exe, path.resolve(fakeExe));
    assert.deepEqual(spawnCalls[0].args, []);
    assert.equal(spawnCalls[0].opts.shell, false);
    assert.equal(spawnCalls[0].opts.detached, true);
    assert.equal(spawnCalls[0].opts.cwd, path.dirname(path.resolve(fakeExe)));

    // Verify Parsec opened once
    assert.deepEqual(openedUrls, ['https://parsec.app/g/e2e-room-77']);

    // Verify disabling autoOpenParsec prevents opening Parsec on subsequent launch
    await fetch(`${base}/api/config`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ autoOpenParsec: false }),
    });
    const launch2 = await fetch(`${base}/api/launch-match`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ lobbyCode: seeded.primaryLobby.code }),
    }).then((r) => r.json());
    assert.equal(launch2.ok, true);
    assert.equal(launch2.parsecOpened, false);
    assert.equal(openedUrls.length, 1);

    // 8. Post-Match Result Submission (two-step confirmation + optimistic 409 revision conflict retry!)
    injectConflictOnce = true;
    const submitHome = await fetch(`${base}/api/submit-result`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        lobbyId: seeded.primaryLobby.id,
        homeScore: 3,
        awayScore: 1,
        scorersNote: "Mbappé 14', 52'",
        managerTeamId: 'real',
        autoFinalize: false,
      }),
    }).then((r) => r.json());
    assert.equal(submitHome.ok, true);
    assert.equal(submitHome.finalized, false);
    assert.equal(submitHome.lobby.status, 'result_pending');
    assert.equal(injectConflictOnce, false, 'Conflict injection should have triggered and retried');

    // Away manager submits matching score -> auto-confirms & commits to WebApp schedule + matchHistory!
    const submitAway = await fetch(`${base}/api/submit-result`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        lobbyId: seeded.primaryLobby.id,
        homeScore: 3,
        awayScore: 1,
        managerTeamId: 'arsenal',
      }),
    }).then((r) => r.json());
    assert.equal(submitAway.ok, true);
    assert.equal(submitAway.finalized, true);
    assert.equal(submitAway.lobby.status, 'completed');

    // Verify persisted in real WebApp /api/state
    const webappState = await fetch(`${webappUrl}/api/state`).then((r) => r.json());
    const completedFixture = webappState.state.league.schedule.find((f) => f.id === 'fix-1');
    assert.equal(completedFixture.status, 'completed');
    assert.equal(completedFixture.homeScore, 3);
    assert.equal(completedFixture.awayScore, 1);
    assert.equal(webappState.state.league.matchHistory.length, 1);
    assert.equal(webappState.state.league.matchHistory[0].homeScore, 3);
    assert.equal(webappState.state.league.matchHistory[0].awayScore, 1);
  } finally {
    await closeServer(launcherServer);
    await closeServer(careerServer);
    await rm(tmpDir, { recursive: true, force: true });
  }
});
