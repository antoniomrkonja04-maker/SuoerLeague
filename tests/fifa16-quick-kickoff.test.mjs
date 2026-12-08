import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  applyQuickKickoff,
  buildClIniContent,
  computeBhHash,
  decodeChunkzip,
  encodeChunkzipV2,
  patchBootCommonFlowNav,
  patchMainFeFlowNav,
  resolveQuickMatchTeam,
  restoreQuickKickoff,
} from '../fifa16-broadcast-mod/scripts/quick-kickoff.mjs';
import {
  applyQuickKickoffForLobby,
  isFifa16ExePath,
  resolveLobbyFifa16Teams,
} from '../launcher/launcher-core.mjs';
import { createLauncherServer } from '../launcher/launcher-server.mjs';
import { createCareerServer } from '../src/career-server.mjs';
import {
  createMatchLobby,
  joinMatchLobbyByCode,
  toggleLobbyReady,
} from '../src/match-lobby-core.mjs';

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
  return new Promise((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
}

function buildSyntheticBigAndBh(entries) {
  // Build BIG4 archive
  const names = entries.map((e) => e.name);
  let headerSize = 16;
  for (const n of names) headerSize += 8 + Buffer.byteLength(n, 'utf8') + 1;
  const alignedHeader = Math.ceil(headerSize / 16) * 16;

  let curOffset = alignedHeader;
  const meta = entries.map((e) => {
    const offset = curOffset;
    const size = e.data.length;
    curOffset += Math.ceil(size / 16) * 16;
    return { ...e, offset, size };
  });

  const bigBuf = Buffer.alloc(curOffset);
  bigBuf.write('BIG4', 0, 'ascii');
  bigBuf.writeUInt32LE(curOffset, 4);
  bigBuf.writeUInt32BE(entries.length, 8);
  bigBuf.writeUInt32BE(headerSize, 12);

  let pos = 16;
  for (const m of meta) {
    bigBuf.writeUInt32BE(m.offset, pos);
    bigBuf.writeUInt32BE(m.size, pos + 4);
    pos += 8;
    bigBuf.write(m.name, pos, 'utf8');
    pos += Buffer.byteLength(m.name, 'utf8');
    bigBuf[pos++] = 0;
    m.data.copy(bigBuf, m.offset);
  }

  // Build ViV4 BH file
  const bhSize = 16 + entries.length * 20;
  const bhBuf = Buffer.alloc(bhSize);
  bhBuf.write('ViV4', 0, 'ascii');
  bhBuf.writeUInt32LE(bhSize, 4);
  bhBuf.writeUInt32BE(entries.length, 8);
  bhBuf.writeUInt32BE(bhSize, 12);
  for (let i = 0; i < meta.length; i += 1) {
    const off = 16 + i * 20;
    const m = meta[i];
    bhBuf.writeUInt32BE(m.offset, off);
    bhBuf.writeUInt32BE(m.size, off + 4);
    bhBuf.writeUInt32BE(m.uncompSize ?? m.size, off + 8);
    const hash = m.hidden ? 0n : computeBhHash(m.name);
    bhBuf.writeBigUInt64BE(hash, off + 12);
  }

  return { bigBuf, bhBuf };
}

const SAMPLE_BOOT_COMMON_NAV = `{
  "name": "bootCommonFlow",
  "initial": { "targets": ["esrbCheck"] },
  "states": [
    {
      "name": "esrbCheck",
      "transitions": [
        { "event": "true", "targets": ["esrb"] },
        { "event": "false", "targets": ["legal"] }
      ]
    },
    {
      "name": "legal",
      "transitions": [
        { "event": "advance", "cond": ["==", ".FIFA_PRESS", true], "targets": ["pressStart"] },
        { "event": "advance", "targets": ["introVideo"] }
      ]
    }
  ]
}`;

const SAMPLE_MAIN_FE_NAV = `{
  "name": "mainFeFlow",
  "initial": { "targets": ["demoCheck"] },
  "states": [
    {
      "states": [
        {
          "name": "SaveLoadActivityCheck",
          "type": "external",
          "file": "/saveLoadActivityCheck.nav",
          "outputs": { "out_advance": "mainMenuWithStadium" }
        },
        {
          "name": "mainMenuWithStadium",
          "states": [
            {
              "name": "idleOnMenu",
              "onEnter": [
                /* comment preserved safely by stripNavComments */
                ["loadViewModel", ["ScreenTimeoutViewModel", "FADE_MAIN_MENU"]]
              ]
            }
          ]
        }
      ],
      "transitions": [
        { "event": "KickOffLocalMatch", "targets": ["matchDayExhibitionFlow"] }
      ]
    }
  ]
}`;

test('resolveQuickMatchTeam resolves numeric IDs, club names, aliases, and league objects accurately', () => {
  assert.equal(resolveQuickMatchTeam(243).teamId, 243);
  assert.equal(resolveQuickMatchTeam('21').teamId, 21);
  assert.equal(resolveQuickMatchTeam('Real Madrid').teamId, 243);
  assert.equal(resolveQuickMatchTeam('FC Bayern').teamId, 21);
  assert.equal(resolveQuickMatchTeam('FC Barcelona').teamId, 241);
  assert.equal(resolveQuickMatchTeam('Man City').teamId, 10);
  assert.equal(resolveQuickMatchTeam('PSG').teamId, 73);
  assert.equal(resolveQuickMatchTeam('BVB').teamId, 22);
  assert.equal(resolveQuickMatchTeam('FC Arsenal').teamId, 1);

  const league = {
    teams: [
      { id: 'rm', name: 'Real Madrid' },
      { id: 'fcb', name: 'FC Bayern München' },
    ],
  };
  assert.equal(resolveQuickMatchTeam('rm', { league }).teamId, 243);
  assert.equal(resolveQuickMatchTeam('fcb', { league }).teamId, 21);
  assert.equal(resolveQuickMatchTeam({ id: 'custom', name: 'Custom Club', fifa16TeamId: 112172 }).teamId, 112172);
});

test('buildClIniContent generates verified FIFA 16 Aardvark keys for both kickoff and match modes', () => {
  const kickoffIni = buildClIniContent({
    homeTeamId: 243,
    awayTeamId: 21,
    homeTeamLabel: 'Real Madrid',
    awayTeamLabel: 'FC Bayern',
    halfLength: 6,
    difficulty: 3,
    startMode: 'kickoff',
    locale: 'eng,us',
    lobbyCode: 'SL-9999',
  });

  assert.match(kickoffIni, /QUICK_BOOTFLOW = 1/);
  assert.match(kickoffIni, /SKIP_BOOTFLOW = 0/);
  assert.doesNotMatch(kickoffIni, /;/, 'cl.ini must never contain semicolons (FIFA 16 Aardvark parser does not treat ; as comments and crashes with 0xC0000005)');
  assert.doesNotMatch(kickoffIni, /:/, 'cl.ini must never contain colons (FIFA 16 splits keys on : into section:key lookups)');
  assert.match(kickoffIni, /USE_LANGUAGE_SELECT = 0/);
  assert.match(kickoffIni, /DEFAULT_LANGUAGE = eng,us/);
  assert.match(kickoffIni, /\[FREE_ROAM_AUTOMATCH\]/);
  assert.match(kickoffIni, /ON = 0/);
  assert.match(kickoffIni, /HOME_TEAM_ID = 243/);
  assert.match(kickoffIni, /AWAY_TEAM_ID = 21/);
  assert.match(kickoffIni, /USE_HOME_STADIUM = 1/);
  assert.match(kickoffIni, /\[STREAMING_FIRST_GAME\]/);
  assert.match(kickoffIni, /HOMETEAMID = 243/);
  assert.match(kickoffIni, /AWAYTEAMID = 21/);

  const matchIni = buildClIniContent({
    homeTeamId: 241,
    awayTeamId: 10,
    stadiumId: 155,
    halfLength: 8,
    difficulty: 4,
    startMode: 'match',
    locale: 'ger,de',
  });
  assert.match(matchIni, /SKIP_BOOTFLOW = 1/);
  assert.match(matchIni, /ON = 1/);
  assert.match(matchIni, /ENABLED = 1/);
  assert.match(matchIni, /STADIUM_ID = 155/);
  assert.match(matchIni, /USE_HOME_STADIUM = 0/);
  assert.match(matchIni, /HALF_LENGTH = 8/);
  assert.match(matchIni, /DIFFICULTY = 4/);
  assert.match(matchIni, /\[REGIONALIZATION_GER_DE\]/);
});

test('NAV statechart patchers and chunkzip v2 codec produce valid, loop-safe JSON overrides', () => {
  const bootRes = patchBootCommonFlowNav(SAMPLE_BOOT_COMMON_NAV);
  assert.equal(bootRes.patchedEsrb, true);
  assert.equal(bootRes.patchedLegal, true);
  const bootParsed = JSON.parse(bootRes.patchedText);
  const legal = bootParsed.states.find((s) => s.name === 'legal');
  assert.equal(legal.transitions[1].targets[0], 'pressStart');

  const feRes = patchMainFeFlowNav(SAMPLE_MAIN_FE_NAV);
  assert.equal(feRes.patched, true);
  const feParsed = JSON.parse(feRes.patchedText);
  assert.equal(feParsed.let.superLeagueAutoKickOffDone, false);
  const idle = feParsed.states[0].states[1].states[0];
  assert.ok(JSON.stringify(idle.onEnter).includes('KickOffLocalMatch'));

  const encoded = encodeChunkzipV2(Buffer.from(feRes.patchedText, 'utf8'));
  assert.equal(encoded.subarray(0, 8).toString('ascii'), 'chunkzip');
  const decoded = decodeChunkzip(encoded).toString('utf8');
  assert.equal(decoded, feRes.patchedText);
});

test('applyQuickKickoff & restoreQuickKickoff safely backup/restore cl.ini and surgically preserve other BH mods', async () => {
  const tmpDir = await mkdtemp(path.join(repoRoot, '.tmp-quickmatch-'));
  const fifaDir = path.join(tmpDir, 'FIFA 16');
  const backupDir = path.join(tmpDir, 'backup');
  fs.mkdirSync(fifaDir, { recursive: true });

  try {
    // Seed a pre-existing user cl.ini and synthetic data_front_end + data_patch archives
    const origClIni = '; original user cl.ini\r\nMY_CUSTOM_FLAG = 1\r\n';
    await writeFile(path.join(fifaDir, 'cl.ini'), origClIni, 'utf8');

    const bootPacked = encodeChunkzipV2(Buffer.from(SAMPLE_BOOT_COMMON_NAV, 'utf8'));
    const fePacked = encodeChunkzipV2(Buffer.from(SAMPLE_MAIN_FE_NAV, 'utf8'));
    const hudOverlayData = Buffer.from('FAKE_HUD_OVERLAY_DATA');

    const frontEnd = buildSyntheticBigAndBh([
      // Simulate Broadcast HUD mod already hiding overlay_9002.big!
      { name: 'data/ui/game/overlays/overlay_9002.big', data: hudOverlayData, hidden: true },
      { name: 'data/ui/nav/bootcommonflow.nav', data: bootPacked, hidden: false },
    ]);
    await writeFile(path.join(fifaDir, 'data_front_end.big'), frontEnd.bigBuf);
    await writeFile(path.join(fifaDir, 'data_front_end.bh'), frontEnd.bhBuf);

    const patchArch = buildSyntheticBigAndBh([
      { name: 'data/ui/nav/mainfeflow.nav', data: fePacked, hidden: false },
    ]);
    await writeFile(path.join(fifaDir, 'data_patch.big'), patchArch.bigBuf);
    await writeFile(path.join(fifaDir, 'data_patch.bh'), patchArch.bhBuf);

    // Apply twice to confirm original cl.ini backup is never clobbered
    const res1 = applyQuickKickoff({
      fifaDir,
      backupDir,
      homeTeam: 'Real Madrid',
      awayTeam: 'FC Bayern',
      installNavSkip: true,
    });
    assert.equal(res1.ok, true);
    assert.equal(res1.home.teamId, 243);
    assert.equal(res1.away.teamId, 21);
    assert.equal(res1.installedNavFiles.length, 2);
    assert.equal(res1.bhPatches.length, 2);

    const res2 = applyQuickKickoff({
      fifaDir,
      backupDir,
      homeTeam: 'FC Barcelona',
      awayTeam: 'Man City',
      startMode: 'match',
      installNavSkip: true,
    });
    assert.equal(res2.home.teamId, 241);
    assert.equal(res2.away.teamId, 10);

    // Verify BH entries: both HUD overlay (index 0) and bootcommonflow.nav (index 1) are hidden (0n)
    const bhAfterApply = fs.readFileSync(path.join(fifaDir, 'data_front_end.bh'));
    assert.equal(bhAfterApply.readBigUInt64BE(16 + 0 * 20 + 12), 0n);
    assert.equal(bhAfterApply.readBigUInt64BE(16 + 1 * 20 + 12), 0n);

    // Restore: must restore original cl.ini, delete loose .nav files, restore ONLY nav hash, KEEP HUD overlay hidden!
    const restored = restoreQuickKickoff({ fifaDir, backupDir });
    assert.equal(restored.ok, true);
    assert.equal(restored.restoredClIni, true);
    assert.equal(restored.removedNavFiles.length, 2);
    assert.equal(restored.restoredBhEntries.length, 2);

    assert.equal(await readFile(path.join(fifaDir, 'cl.ini'), 'utf8'), origClIni);
    assert.equal(fs.existsSync(path.join(fifaDir, 'data', 'ui', 'nav', 'bootcommonflow.nav')), false);
    assert.equal(fs.existsSync(path.join(fifaDir, 'data', 'ui', 'nav', 'mainfeflow.nav')), false);

    const bhAfterRestore = fs.readFileSync(path.join(fifaDir, 'data_front_end.bh'));
    assert.equal(bhAfterRestore.readBigUInt64BE(16 + 0 * 20 + 12), 0n, 'Broadcast HUD hidden entry must remain hidden!');
    assert.equal(
      bhAfterRestore.readBigUInt64BE(16 + 1 * 20 + 12),
      computeBhHash('data/ui/nav/bootcommonflow.nav'),
      'bootcommonflow.nav hash must be restored exactly',
    );
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});

test('launcher POST /api/launch-match automatically writes FIFA 16 cl.ini for lobby teams and /api/quick-kickoff/restore cleans up', async () => {
  const tmpDir = await mkdtemp(path.join(repoRoot, '.tmp-quickmatch-launcher-'));
  const fakeFifaDir = path.join(tmpDir, 'FIFA 16');
  fs.mkdirSync(fakeFifaDir, { recursive: true });
  const fakeFifaExe = path.join(fakeFifaDir, 'fifa16.exe');
  await writeFile(fakeFifaExe, 'MZ');

  assert.equal(isFifa16ExePath(fakeFifaExe), true);

  let league = {
    name: 'Super League',
    season: '2026/27',
    currentDate: '2026-08-20',
    teams: [
      { id: 'real', name: 'Real Madrid', managerName: 'Admin', managerType: 'human' },
      { id: 'bayern', name: 'FC Bayern München', managerName: 'Jonas', managerType: 'human' },
    ],
    draft: { picks: [] },
    schedule: [{ id: 'fix-1', round: 1, date: '2026-08-20', homeId: 'real', awayId: 'bayern', status: 'scheduled' }],
    matchHistory: [],
    squads: {},
  };
  const created = createMatchLobby(league, {
    fixtureId: 'fix-1',
    creatorTeamId: 'real',
    hostSide: 'home',
    seed: 'qk-seed',
  });
  league = created.league;
  league = joinMatchLobbyByCode(league, created.lobby.code, 'bayern').league;
  league = toggleLobbyReady(league, created.lobby.id, 'real').league;
  league = toggleLobbyReady(league, created.lobby.id, 'bayern').league;

  const teamsResolved = resolveLobbyFifa16Teams({ league, lobby: created.lobby });
  assert.equal(teamsResolved.homeTeamId, 243);
  assert.equal(teamsResolved.awayTeamId, 21);

  const careerServer = createCareerServer({ statePath: path.join(tmpDir, 'webapp.json') });
  const webappPort = await listen(careerServer);
  const webappUrl = `http://127.0.0.1:${webappPort}`;

  await fetch(`${webappUrl}/api/state`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ expectedRevision: 0, state: { players: [], log: [], league } }),
  });

  const spawnCalls = [];
  let clIniAtSpawnTime = '';
  const launcherServer = createLauncherServer({
    configPath: path.join(tmpDir, 'config.json'),
    squadPacksDir: path.join(tmpDir, 'squad-packs'),
    token: 'test-qk-token-0123456789abcdef',
    spawnProcess: (exe) => {
      spawnCalls.push(exe);
      const clPath = path.join(path.dirname(exe), 'cl.ini');
      if (fs.existsSync(clPath)) {
        clIniAtSpawnTime = fs.readFileSync(clPath, 'utf8');
      }
      return { unref() {} };
    },
    pickExe: async () => ({ cancelled: true, exePath: '' }),
    registerProtocol: async () => ({ ok: true, protocolRegistered: true }),
    isProtocolRegistered: async () => false,
  });
  const launcherPort = await listen(launcherServer);
  const base = `http://127.0.0.1:${launcherPort}`;
  const headers = {
    'content-type': 'application/json',
    'x-launcher-token': 'test-qk-token-0123456789abcdef',
  };

  try {
    const cfgRes = await fetch(`${base}/api/config`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ exePath: fakeFifaExe, webappUrl, autoOpenParsec: false }),
    });
    assert.equal(cfgRes.status, 200);

    const launchRes = await fetch(`${base}/api/launch-match`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ lobbyCode: created.lobby.code, startMode: 'kickoff', quickKickoff: true }),
    });
    assert.equal(launchRes.status, 200);
    const launchJson = await launchRes.json();

    assert.equal(spawnCalls.length, 1);
    assert.equal(launchJson.quickKickoff.applied, true);
    assert.equal(launchJson.quickKickoff.home.teamId, 243);
    assert.equal(launchJson.quickKickoff.away.teamId, 21);

    // Confirm cl.ini was ALREADY written BEFORE fifa16.exe was spawned!
    assert.match(clIniAtSpawnTime, /HOME_TEAM_ID = 243/);
    assert.match(clIniAtSpawnTime, /AWAY_TEAM_ID = 21/);
    assert.match(clIniAtSpawnTime, /USE_LANGUAGE_SELECT = 0/);

    // Restore via API removes our generated cl.ini cleanly
    const restoreRes = await fetch(`${base}/api/quick-kickoff/restore`, {
      method: 'POST',
      headers,
      body: '{}',
    });
    assert.equal(restoreRes.status, 200);
    const restoreJson = await restoreRes.json();
    assert.equal(restoreJson.ok, true);
    assert.equal(restoreJson.restored.removedClIni, true);
    assert.equal(fs.existsSync(path.join(fakeFifaDir, 'cl.ini')), false);
  } finally {
    await closeServer(launcherServer);
    await closeServer(careerServer);
    await rm(tmpDir, { recursive: true, force: true });
  }
});

test('Launch-QuickMatch.ps1 has valid PowerShell syntax and zero emojis across all quick-kickoff files', async () => {
  const psPath = path.join(repoRoot, 'fifa16-broadcast-mod', 'Launch-QuickMatch.ps1');
  const scriptPath = path.join(repoRoot, 'fifa16-broadcast-mod', 'scripts', 'quick-kickoff.mjs');

  const emojiRe = /\p{Extended_Pictographic}/u;
  for (const filePath of [psPath, scriptPath]) {
    const content = await readFile(filePath, 'utf8');
    assert.equal(emojiRe.test(content), false, `Found emoji in ${path.basename(filePath)}`);
  }

  if (process.platform === 'win32') {
    const astCheck = `$err = $null; [System.Management.Automation.Language.Parser]::ParseFile('${psPath.replace(/'/g, "''")}', [ref]$null, [ref]$err) | Out-Null; if ($err.Count -gt 0) { throw ($err | Out-String) }`;
    execFileSync('powershell.exe', ['-NoProfile', '-Command', astCheck], { stdio: 'pipe' });
  }
});
