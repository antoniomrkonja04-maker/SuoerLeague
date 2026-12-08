import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  applyClubBrandingToLeague,
  collectNetworkInfo,
  createCareerServer,
  sanitizeRoomCode,
} from '../src/career-server.mjs';
import {
  createAuthStore,
  generateInviteCode,
} from '../src/auth-store.mjs';
import {
  createOnlineTunnelManager,
  extractPublicTunnelUrl,
} from '../src/online-tunnel.mjs';
import { createLauncherServer } from '../launcher/launcher-server.mjs';

const VALID_1X1_PNG_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

function makeFakeProcess({ emitStderr = '', emitStdout = '', delayMs = 15, exitCode = null } = {}) {
  const proc = new EventEmitter();
  proc.pid = 42424;
  proc.stdout = new EventEmitter();
  proc.stderr = new EventEmitter();
  proc.killed = false;
  proc.kill = () => {
    proc.killed = true;
    proc.emit('exit', 0);
  };
  setTimeout(() => {
    if (proc.killed) return;
    if (emitStderr) proc.stderr.emit('data', Buffer.from(emitStderr));
    if (emitStdout) proc.stdout.emit('data', Buffer.from(emitStdout));
    if (exitCode !== null) proc.emit('exit', exitCode);
  }, delayMs);
  return proc;
}

function createSampleState() {
  return {
    league: {
      name: 'Super League',
      season: '2026/27',
      adminName: 'Antonio',
      onlineLobby: { networkRoomName: 'SUPER-LEAGUE-26' },
      teams: [
        { id: 'club-7', name: 'Real Madrid', managerType: 'human', managerName: 'Antonio', budget: 150 },
        { id: 'club-19', name: 'Bayern München', managerType: 'human', managerName: 'Lukas', budget: 150 },
      ],
      draft: {
        order: ['club-7', 'club-19'],
        picks: [
          { playerId: 'p-1', playerName: 'Jude Bellingham', teamId: 'club-7', teamName: 'Real Madrid', rating: 91 },
        ],
      },
      matchLobbies: [
        {
          id: 'lobby-1',
          code: 'SL-2026',
          homeTeamId: 'club-7',
          homeTeamName: 'Real Madrid',
          awayTeamId: 'club-19',
          awayTeamName: 'Bayern München',
          status: 'open',
        },
      ],
    },
    players: [],
    log: [],
  };
}

test('extractPublicTunnelUrl extracts Cloudflare and localhost.run HTTPS URLs safely', () => {
  assert.equal(
    extractPublicTunnelUrl('INF |  https://golden-stadium-cup.trycloudflare.com  |'),
    'https://golden-stadium-cup.trycloudflare.com',
  );
  assert.equal(
    extractPublicTunnelUrl('tunneled with tls termination, https://abc123def456.lhr.life'),
    'https://abc123def456.lhr.life',
  );
  assert.equal(extractPublicTunnelUrl('http://insecure.trycloudflare.com'), '');
  assert.equal(extractPublicTunnelUrl('no url here'), '');
});

test('createOnlineTunnelManager starts Cloudflare tunnel, is idempotent, and stops cleanly', async () => {
  let spawnedCount = 0;
  let lastProc = null;
  const manager = createOnlineTunnelManager({
    resolveCloudflared: async () => 'cloudflared.exe',
    resolveSsh: async () => '',
    spawnImpl: (_cmd, args) => {
      spawnedCount += 1;
      assert.ok(args.includes('http://127.0.0.1:3000'));
      lastProc = makeFakeProcess({
        emitStderr: '2026-12-06T21:00:00Z INF +-----------------------------------+\n|  https://super-league-live.trycloudflare.com  |\n',
      });
      return lastProc;
    },
  });

  const started = await manager.start({ port: 3000 });
  assert.equal(started.ok, true);
  assert.equal(started.tunnel.status, 'online');
  assert.equal(started.tunnel.provider, 'cloudflared');
  assert.equal(started.tunnel.publicUrl, 'https://super-league-live.trycloudflare.com');
  assert.equal(spawnedCount, 1);

  const second = await manager.start({ port: 3000 });
  assert.equal(second.ok, true);
  assert.equal(second.alreadyRunning, true);
  assert.equal(spawnedCount, 1);

  const stopped = manager.stop();
  assert.equal(stopped.status, 'idle');
  assert.equal(stopped.publicUrl, '');
  assert.equal(lastProc.killed, true);
});

test('createOnlineTunnelManager falls back to localhost.run SSH when cloudflared fails', async () => {
  const manager = createOnlineTunnelManager({
    resolveCloudflared: async () => '',
    downloadCloudflared: async () => ({ ok: false, error: 'offline' }),
    resolveSsh: async () => 'ssh.exe',
    spawnImpl: (cmd, args) => {
      assert.equal(cmd, 'ssh.exe');
      assert.ok(args.includes('nokey@localhost.run'));
      return makeFakeProcess({
        emitStdout: 'authenticated as anonymous\nhttps://fallback99.lhr.life tunneled with tls\n',
      });
    },
  });

  const started = await manager.start({ port: 3000 });
  assert.equal(started.ok, true);
  assert.equal(started.tunnel.provider, 'localhost.run');
  assert.equal(started.tunnel.publicUrl, 'https://fallback99.lhr.life');
  manager.stop();
});

test('collectNetworkInfo classifies VPN/LAN ahead of virtual interfaces and builds join links', () => {
  const info = collectNetworkInfo({
    port: 3000,
    host: '0.0.0.0',
    roomCode: 'my room 26!',
    onlineManagerIds: ['club-7', 'club-19'],
    interfaces: {
      'vEthernet (WSL)': [{ family: 'IPv4', internal: false, address: '172.24.0.1' }],
      'Wi-Fi': [{ family: 'IPv4', internal: false, address: '192.168.1.42' }],
      Tailscale: [{ family: 'IPv4', internal: false, address: '100.88.12.5' }],
      Loopback: [{ family: 'IPv4', internal: true, address: '127.0.0.1' }],
    },
  });

  assert.equal(info.roomCode, 'MY-ROOM-26');
  assert.equal(info.onlineCount, 2);
  assert.equal(info.lanReady, true);
  assert.equal(info.addresses.length, 3);
  assert.equal(info.addresses[0].address, '100.88.12.5');
  assert.equal(info.addresses[0].kind, 'VPN / Tunnel');
  assert.equal(info.addresses[1].address, '192.168.1.42');
  assert.equal(info.primaryJoinUrl, 'http://100.88.12.5:3000/?join=MY-ROOM-26');
  assert.equal(sanitizeRoomCode('   '), 'SUPER-LEAGUE-26');
});

test('applyClubBrandingToLeague validates crests, rejects XSS/SVG, and syncs team renames', () => {
  const sample = createSampleState();

  const xssRejected = applyClubBrandingToLeague(sample.league, {
    teamId: 'club-7',
    customCrestUrl: 'data:image/svg+xml;base64,PHN2Zz48c2NyaXB0PmFsZXJ0KDEpPC9zY3JpcHQ+PC9zdmc+',
  });
  assert.ok(xssRejected.error);

  const okRes = applyClubBrandingToLeague(sample.league, {
    teamId: 'club-7',
    name: 'Galacticos FC',
    shortName: 'GAL',
    primaryColor: '#e8ff00',
    secondaryColor: '#030816',
    customCrestUrl: VALID_1X1_PNG_DATA_URL,
  });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.team.name, 'Galacticos FC');
  assert.equal(okRes.team.shortName, 'GAL');
  assert.equal(okRes.team.primaryColor, '#E8FF00');
  assert.equal(okRes.team.secondaryColor, '#030816');
  assert.equal(okRes.team.customCrestUrl, VALID_1X1_PNG_DATA_URL);
  assert.equal(okRes.league.customCrests['club-7'], VALID_1X1_PNG_DATA_URL);
  assert.equal(okRes.league.draft.picks[0].teamName, 'Galacticos FC');
  assert.equal(okRes.league.matchLobbies[0].homeTeamName, 'Galacticos FC');
});

test('Career Server + Launcher Server end-to-end online hosting & club branding proxy', async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'sl-online-setup-'));
  const statePath = path.join(tmpDir, 'shared-state.json');
  const launcherConfigPath = path.join(tmpDir, 'launcher-config.json');

  const fakeTunnel = createOnlineTunnelManager({
    resolveCloudflared: async () => 'cloudflared.exe',
    spawnImpl: () => makeFakeProcess({
      emitStderr: 'INF https://esl-test-lobby.trycloudflare.com\n',
    }),
  });

  const careerServer = createCareerServer({
    statePath,
    enableAutoTimer: false,
    autoSyncFifa16: false,
    tunnelManager: fakeTunnel,
  });

  await new Promise((resolve) => careerServer.listen(0, '127.0.0.1', resolve));
  const careerPort = careerServer.address().port;
  const careerBase = `http://127.0.0.1:${careerPort}`;

  const launcherServer = createLauncherServer({
    configPath: launcherConfigPath,
    squadPacksDir: path.join(tmpDir, 'packs'),
    isProtocolRegistered: async () => true,
  });
  await new Promise((resolve) => launcherServer.listen(0, '127.0.0.1', resolve));
  const launcherPort = launcherServer.address().port;
  const launcherBase = `http://127.0.0.1:${launcherPort}`;

  try {
    // Seed state into Career Server
    const putRes = await fetch(`${careerBase}/api/state`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ expectedRevision: 0, state: createSampleState() }),
    });
    assert.equal(putRes.status, 200);

    // Remote proxied client CANNOT start/stop the host tunnel
    const remoteStart = await fetch(`${careerBase}/api/online-tunnel/start`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': '203.0.113.55',
      },
      body: JSON.stringify({}),
    });
    assert.equal(remoteStart.status, 403);

    // Bootstrap launcher and point it to our test Career Server
    const bootRes = await fetch(`${launcherBase}/api/bootstrap`);
    assert.equal(bootRes.status, 200);
    const boot = await bootRes.json();
    assert.equal(boot.ok, true);
    const token = boot.token;

    const cfgRes = await fetch(`${launcherBase}/api/config`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-launcher-token': token },
      body: JSON.stringify({ webappUrl: careerBase }),
    });
    assert.equal(cfgRes.status, 200);

    // Start Internet Lobby Tunnel via Launcher proxy (CSRF protected!)
    const unauthTunnel = await fetch(`${launcherBase}/api/online-tunnel/start`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(unauthTunnel.status, 403);

    const startTunnelRes = await fetch(`${launcherBase}/api/online-tunnel/start`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-launcher-token': token },
      body: JSON.stringify({}),
    });
    assert.equal(startTunnelRes.status, 200);
    const startTunnelBody = await startTunnelRes.json();
    assert.equal(startTunnelBody.ok, true);
    assert.equal(startTunnelBody.tunnel.publicUrl, 'https://esl-test-lobby.trycloudflare.com');
    assert.equal(startTunnelBody.tunnel.publicJoinUrl, 'https://esl-test-lobby.trycloudflare.com/?join=SUPER-LEAGUE-26');
    assert.equal(startTunnelBody.status.networkInfo.isPublicInternet, true);
    assert.equal(startTunnelBody.status.leagueSummary.teams.length, 2);

    // Upload custom club logo & branding via Launcher proxy
    const badLogoRes = await fetch(`${launcherBase}/api/club-branding`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-launcher-token': token },
      body: JSON.stringify({
        teamId: 'club-19',
        customCrestUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
      }),
    });
    assert.equal(badLogoRes.status, 400);

    const goodBrandRes = await fetch(`${launcherBase}/api/club-branding`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-launcher-token': token },
      body: JSON.stringify({
        teamId: 'club-19',
        name: 'FC Bavaria Online',
        shortName: 'BAV',
        primaryColor: '#DC052D',
        secondaryColor: '#FFFFFF',
        customCrestUrl: VALID_1X1_PNG_DATA_URL,
      }),
    });
    assert.equal(goodBrandRes.status, 200);
    const goodBrandBody = await goodBrandRes.json();
    assert.equal(goodBrandBody.ok, true);
    assert.equal(goodBrandBody.team.name, 'FC Bavaria Online');
    assert.equal(goodBrandBody.team.customCrestUrl, VALID_1X1_PNG_DATA_URL);

    // Update room code via WebApp endpoint
    const roomRes = await fetch(`${careerBase}/api/online-setup/room`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ roomCode: 'freunde-cup-27' }),
    });
    assert.equal(roomRes.status, 200);
    const roomBody = await roomRes.json();
    assert.equal(roomBody.roomCode, 'FREUNDE-CUP-27');

    // Stop tunnel via Launcher proxy
    const stopRes = await fetch(`${launcherBase}/api/online-tunnel/stop`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-launcher-token': token },
      body: JSON.stringify({}),
    });
    assert.equal(stopRes.status, 200);
    const stopBody = await stopRes.json();
    assert.equal(stopBody.tunnel.status, 'idle');
  } finally {
    await new Promise((resolve) => launcherServer.close(resolve));
    await new Promise((resolve) => careerServer.close(resolve));
    await rm(tmpDir, { recursive: true, force: true });
  }
});

test('Auth Store hashes passwords with scrypt, prevents duplicates, and manages sessions', async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'sl-auth-store-'));
  const authPath = path.join(tmpDir, 'accounts.json');
  const store = createAuthStore({ filePath: authPath });

  try {
    assert.match(generateInviteCode(), /^SL-[A-Z0-9]{4}-[A-Z0-9]{2}$/);

    const reg = await store.register({ username: 'Antonio', password: 'super-secret-password', preferHost: true });
    assert.equal(reg.ok, true);
    assert.equal(reg.account.role, 'host');
    assert.ok(reg.token.startsWith('sl_sess_'));

    // Plaintext password MUST NEVER appear in accounts.json on disk
    const rawDisk = await readFile(authPath, 'utf8');
    assert.equal(rawDisk.includes('super-secret-password'), false);

    // Duplicate username blocked case-insensitively
    const dup = await store.register({ username: 'antonio', password: 'other-password' });
    assert.equal(dup.ok, false);
    assert.equal(dup.status, 409);

    // Wrong password rejected
    const badLogin = await store.login({ username: 'Antonio', password: 'wrong' });
    assert.equal(badLogin.ok, false);
    assert.equal(badLogin.status, 401);

    // Valid login & session lookup
    const goodLogin = await store.login({ username: 'Antonio', password: 'super-secret-password' });
    assert.equal(goodLogin.ok, true);
    const resolved = await store.getSessionAccount(goodLogin.token);
    assert.equal(resolved.username, 'Antonio');

    // Logout invalidates token
    await store.logout(goodLogin.token);
    assert.equal(await store.getSessionAccount(goodLogin.token), null);
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});

test('Online Setup Account + Invite-Code Verification + Club Ownership Lock E2E', async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'sl-online-auth-e2e-'));
  const statePath = path.join(tmpDir, 'shared-state.json');

  const server = createCareerServer({
    statePath,
    enableAutoTimer: false,
    autoSyncFifa16: false,
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    // Seed active league
    const putRes = await fetch(`${base}/api/state`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ expectedRevision: 0, state: createSampleState() }),
    });
    assert.equal(putRes.status, 200);

    // 1. Host registers on localhost -> gets host role
    const hostRegRes = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'Antonio', password: 'hostpass123' }),
    });
    assert.equal(hostRegRes.status, 201);
    const hostReg = await hostRegRes.json();
    assert.equal(hostReg.account.role, 'host');
    const hostToken = hostReg.token;

    // 2. Host generates random secret invite code
    const codeGenRes = await fetch(`${base}/api/online-setup/room`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${hostToken}` },
      body: JSON.stringify({ generateRandom: true }),
    });
    assert.equal(codeGenRes.status, 200);
    const codeGen = await codeGenRes.json();
    assert.match(codeGen.roomCode, /^SL-[A-Z0-9]{4}-[A-Z0-9]{2}$/);
    const secretCode = codeGen.roomCode;

    // 3. Host claims club-7
    const hostClaimRes = await fetch(`${base}/api/auth/join-league`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${hostToken}` },
      body: JSON.stringify({ code: secretCode, teamId: 'club-7' }),
    });
    assert.equal(hostClaimRes.status, 200);

    // 4. Unauthenticated remote friend CANNOT see secret invite code via /api/network-info
    const remoteNetRes = await fetch(`${base}/api/network-info`, {
      headers: { 'x-forwarded-for': '203.0.113.88' },
    });
    const remoteNet = await remoteNetRes.json();
    assert.equal(remoteNet.roomCode, '');
    assert.equal(remoteNet.primaryJoinUrl, '');

    // 5. Remote friend registers -> gets member role
    const friendRegRes = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.88' },
      body: JSON.stringify({ username: 'Lukas', password: 'friendpass' }),
    });
    assert.equal(friendRegRes.status, 201);
    const friendReg = await friendRegRes.json();
    assert.equal(friendReg.account.role, 'member');
    const friendToken = friendReg.token;

    // 6. Remote friend with WRONG code is rejected with 403
    const badCodeRes = await fetch(`${base}/api/auth/verify-code`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${friendToken}`,
        'x-forwarded-for': '203.0.113.88',
      },
      body: JSON.stringify({ code: 'WRONG-CODE' }),
    });
    assert.equal(badCodeRes.status, 403);

    // 7. Remote friend with VALID code sees club-7 taken by @Antonio and club-19 free
    const goodCodeRes = await fetch(`${base}/api/auth/verify-code`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${friendToken}`,
        'x-forwarded-for': '203.0.113.88',
      },
      body: JSON.stringify({ code: secretCode }),
    });
    assert.equal(goodCodeRes.status, 200);
    const goodCode = await goodCodeRes.json();
    const club7 = goodCode.teams.find((t) => t.id === 'club-7');
    const club19 = goodCode.teams.find((t) => t.id === 'club-19');
    assert.equal(club7.taken, true);
    assert.equal(club7.ownerUsername, 'Antonio');
    assert.equal(club19.taken, false);

    // 8. Remote friend CANNOT steal Antonio's club-7 (409 Conflict)
    const stealRes = await fetch(`${base}/api/auth/join-league`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${friendToken}`,
        'x-forwarded-for': '203.0.113.88',
      },
      body: JSON.stringify({ code: secretCode, teamId: 'club-7' }),
    });
    assert.equal(stealRes.status, 409);

    // 9. Remote friend claims free club-19 + uploads custom club logo & name right in Step 3
    const joinOkRes = await fetch(`${base}/api/auth/join-league`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${friendToken}`,
        'x-forwarded-for': '203.0.113.88',
      },
      body: JSON.stringify({
        code: secretCode,
        teamId: 'club-19',
        clubName: 'Lukas United',
        shortName: 'LUK',
        primaryColor: '#E8FF00',
        secondaryColor: '#030816',
        customCrestUrl: VALID_1X1_PNG_DATA_URL,
      }),
    });
    assert.equal(joinOkRes.status, 200);
    const joinOk = await joinOkRes.json();
    assert.equal(joinOk.team.name, 'Lukas United');
    assert.equal(joinOk.team.ownerUsername, 'Lukas');
    assert.equal(joinOk.team.customCrestUrl, VALID_1X1_PNG_DATA_URL);
    assert.equal(joinOk.account.teamId, 'club-19');

    // 10. Remote member CANNOT change room code (403)
    const memberRoomRes = await fetch(`${base}/api/online-setup/room`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${friendToken}`,
        'x-forwarded-for': '203.0.113.88',
      },
      body: JSON.stringify({ roomCode: 'HACKED' }),
    });
    assert.equal(memberRoomRes.status, 403);

    // 11. Host locks joins -> 3rd user cannot join even with valid code
    const lockRes = await fetch(`${base}/api/online-setup/room`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${hostToken}` },
      body: JSON.stringify({ joinLocked: true }),
    });
    assert.equal(lockRes.status, 200);
    const thirdReg = await (await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.99' },
      body: JSON.stringify({ username: 'Marco', password: 'pass1234' }),
    })).json();
    const lockedVerify = await fetch(`${base}/api/auth/verify-code`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${thirdReg.token}`,
        'x-forwarded-for': '203.0.113.99',
      },
      body: JSON.stringify({ code: secretCode }),
    });
    assert.equal(lockedVerify.status, 403);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await rm(tmpDir, { recursive: true, force: true });
  }
});

test('Auth ownership integrity: no duplicate teamId, accurate freeTeamsCount, role isolation, and SSE state events', async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'sl-auth-integrity-'));
  const statePath = path.join(tmpDir, 'shared-state.json');

  const server = createCareerServer({
    statePath,
    enableAutoTimer: false,
    autoSyncFifa16: false,
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  const build30TeamLeague = (id, createdAt) => ({
    league: {
      id,
      createdAt,
      name: 'Super League',
      season: '2026/27',
      adminName: 'Admin',
      onlineLobby: { networkRoomName: 'SL-TEST-4P' },
      teams: Array.from({ length: 30 }, (_, idx) => {
        const clubId = `club-${idx + 1}`;
        if (idx === 0) return { id: clubId, name: 'Club 1', managerType: 'human', managerName: 'Admin', budget: 150 };
        if (idx === 1) return { id: clubId, name: 'Club 2', managerType: 'human', managerName: 'Manager 2', budget: 150 };
        return { id: clubId, name: `Club ${idx + 1}`, managerType: 'cpu', managerName: `CPU ${idx}`, budget: 150 };
      }),
      draft: { order: [], picks: [] },
      schedule: [],
    },
    players: [],
    log: [],
  });

  try {
    // Seed 30-team league with 2 human slots (club-1 Admin, club-2 Manager 2) and 28 CPU teams
    const put1 = await fetch(`${base}/api/state`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ expectedRevision: 0, state: build30TeamLeague('league-1', '2026-07-01T09:00:00Z') }),
    });
    assert.equal(put1.status, 200);

    // 1. Remote guest registering BEFORE host MUST get role "member", NOT "host"
    const earlyGuestRes = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '192.168.0.50' },
      body: JSON.stringify({ username: 'EarlyGuest', password: 'password123' }),
    });
    assert.equal(earlyGuestRes.status, 201);
    const earlyGuest = await earlyGuestRes.json();
    assert.equal(earlyGuest.account.role, 'member');

    // 2. Local host registering AFTER early guest STILL gets role "host"
    const hostRes = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'HostLokal', password: 'hostpassword' }),
    });
    assert.equal(hostRes.status, 201);
    const host = await hostRes.json();
    assert.equal(host.account.role, 'host');

    // 3. /api/auth/me MUST report freeTeamsCount: 28 (NOT 30!) when humanCount: 2
    const meRes = await fetch(`${base}/api/auth/me`, {
      headers: { authorization: `Bearer ${host.token}` },
    });
    const me = await meRes.json();
    assert.equal(me.leagueInfo.totalTeamsCount, 30);
    assert.equal(me.leagueInfo.humanCount, 2);
    assert.equal(me.leagueInfo.freeTeamsCount, 28);
    assert.equal(me.claimedTeam, null);

    // 4. Remote guest CANNOT steal Host's unclaimed Admin slot (club-1) or Manager 2 slot (club-2)
    const stealAdmin = await fetch(`${base}/api/auth/join-league`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${earlyGuest.token}`,
        'x-forwarded-for': '192.168.0.50',
      },
      body: JSON.stringify({ code: 'SL-TEST-4P', teamId: 'club-1' }),
    });
    assert.equal(stealAdmin.status, 409);

    const stealMgr2 = await fetch(`${base}/api/auth/join-league`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${earlyGuest.token}`,
        'x-forwarded-for': '192.168.0.50',
      },
      body: JSON.stringify({ code: 'SL-TEST-4P', teamId: 'club-2' }),
    });
    assert.equal(stealMgr2.status, 409);

    // 5. Host claims club-1, EarlyGuest claims free CPU club-3
    const hostJoin = await fetch(`${base}/api/auth/join-league`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${host.token}` },
      body: JSON.stringify({ code: 'SL-TEST-4P', teamId: 'club-1' }),
    });
    assert.equal(hostJoin.status, 200);

    const guestJoin = await fetch(`${base}/api/auth/join-league`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${earlyGuest.token}`,
        'x-forwarded-for': '192.168.0.50',
      },
      body: JSON.stringify({ code: 'SL-TEST-4P', teamId: 'club-3' }),
    });
    assert.equal(guestJoin.status, 200);

    // Verify counts updated: 3 human teams, 27 free teams
    const meAfterClaim = await (await fetch(`${base}/api/auth/me`, {
      headers: { authorization: `Bearer ${earlyGuest.token}`, 'x-forwarded-for': '192.168.0.50' },
    })).json();
    assert.equal(meAfterClaim.leagueInfo.humanCount, 3);
    assert.equal(meAfterClaim.leagueInfo.freeTeamsCount, 27);
    assert.equal(meAfterClaim.claimedTeam.id, 'club-3');

    // 6. Same-league PUT /api/state that omits ownerAccountId MUST preserve ownership
    const currentStatePayload = await (await fetch(`${base}/api/state`)).json();
    const strippedState = structuredClone(currentStatePayload.state);
    delete strippedState.league.teams[0].ownerAccountId;
    delete strippedState.league.teams[2].ownerAccountId;
    const putSame = await fetch(`${base}/api/state`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${earlyGuest.token}`, 'x-forwarded-for': '192.168.0.50' },
      body: JSON.stringify({ expectedRevision: currentStatePayload.revision, state: strippedState }),
    });
    assert.equal(putSame.status, 200);
    const afterSame = await putSame.json();
    assert.equal(afterSame.state.league.teams[0].ownerAccountId, host.account.id);
    assert.equal(afterSame.state.league.teams[2].ownerAccountId, earlyGuest.account.id);

    // 7. Member CANNOT spoof host actorTeamId on /api/sync/force-day or toggle ready for host's team or brand host's team
    const spoofForceDay = await fetch(`${base}/api/sync/force-day`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${earlyGuest.token}`,
        'x-forwarded-for': '192.168.0.50',
      },
      body: JSON.stringify({ actorTeamId: 'club-1' }),
    });
    assert.equal(spoofForceDay.status, 403);

    const spoofReady = await fetch(`${base}/api/sync/ready`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${earlyGuest.token}`,
        'x-forwarded-for': '192.168.0.50',
      },
      body: JSON.stringify({ teamId: 'club-1', ready: true }),
    });
    assert.equal(spoofReady.status, 403);

    const spoofBrand = await fetch(`${base}/api/club-branding`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${earlyGuest.token}`,
        'x-forwarded-for': '192.168.0.50',
      },
      body: JSON.stringify({ teamId: 'club-1', name: 'Hacked FC' }),
    });
    assert.equal(spoofBrand.status, 403);

    // 8. Member CANNOT reset league via PUT /api/state (403)
    const memberReset = await fetch(`${base}/api/state`, {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${earlyGuest.token}`,
        'x-forwarded-for': '192.168.0.50',
      },
      body: JSON.stringify({ expectedRevision: afterSame.revision, state: build30TeamLeague('league-hack', '2026-07-02T09:00:00Z') }),
    });
    assert.equal(memberReset.status, 403);

    // 9. SSE /api/events delivers connected + live state event when Host creates a new league (which also reconciles accounts)
    const ac = new AbortController();
    const sseRes = await fetch(`${base}/api/events`, { signal: ac.signal });
    assert.equal(sseRes.status, 200);
    const reader = sseRes.body.getReader();
    const firstChunk = new TextDecoder().decode((await reader.read()).value);
    assert.match(firstChunk, /event: connected/);

    const hostReset = await fetch(`${base}/api/state`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${host.token}` },
      body: JSON.stringify({ expectedRevision: afterSame.revision, state: build30TeamLeague('league-2', '2026-07-03T09:00:00Z') }),
    });
    assert.equal(hostReset.status, 200);
    const secondChunk = new TextDecoder().decode((await reader.read()).value);
    assert.match(secondChunk, /event: state/);
    ac.abort();

    // After league reset, stale account teamIds are reconciled cleanly to '' (no ghost duplicate teamIds!)
    const guestMeAfterReset = await (await fetch(`${base}/api/auth/me`, {
      headers: { authorization: `Bearer ${earlyGuest.token}`, 'x-forwarded-for': '192.168.0.50' },
    })).json();
    assert.equal(guestMeAfterReset.claimedTeam, null);
    assert.equal(guestMeAfterReset.account.teamId, '');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await rm(tmpDir, { recursive: true, force: true });
  }
});
