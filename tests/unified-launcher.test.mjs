import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

import {
  checkWebRelease,
  extractWebappTarGz,
  readWebReleaseMarker,
  syncWebappFromGitHub,
} from '../launcher/version-core.mjs';
import { createStageRunner } from '../launcher/stages.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeTarEntry(filePath, contentText, typeFlag = '0') {
  const payload = Buffer.from(contentText, 'utf8');
  const header = Buffer.alloc(512, 0);
  Buffer.from(filePath, 'utf8').copy(header, 0, 0, 100);
  Buffer.from('0000644\0', 'utf8').copy(header, 100);
  Buffer.from('0000000\0', 'utf8').copy(header, 108);
  Buffer.from('0000000\0', 'utf8').copy(header, 116);
  const sizeOctal = payload.length.toString(8).padStart(11, '0') + '\0';
  Buffer.from(sizeOctal, 'utf8').copy(header, 124);
  Buffer.from('14712345670\0', 'utf8').copy(header, 136);
  header.fill(32, 148, 156); // spaces for checksum computation
  header[156] = typeFlag.charCodeAt(0);
  Buffer.from('ustar\0', 'utf8').copy(header, 257);
  Buffer.from('00', 'utf8').copy(header, 263);

  let sum = 0;
  for (let i = 0; i < 512; i += 1) sum += header[i];
  const chk = sum.toString(8).padStart(6, '0') + '\0 ';
  Buffer.from(chk, 'utf8').copy(header, 148);

  const padLen = (512 - (payload.length % 512)) % 512;
  return Buffer.concat([header, payload, Buffer.alloc(padLen, 0)]);
}

function buildTestTarGz(entries) {
  const blocks = entries.map(([name, text, flag]) => makeTarEntry(name, text, flag));
  blocks.push(Buffer.alloc(1024, 0));
  return gzipSync(Buffer.concat(blocks));
}

test('extractWebappTarGz extracts allowed webapp files and skips disallowed/traversal paths', async () => {
  const tmpDir = await mkdtemp(path.join(repoRoot, '.tmp-tar-test-'));
  try {
    const gz = buildTestTarGz([
      ['SuoerLeague-main/index.html', '<!doctype html><title>SL</title>'],
      ['SuoerLeague-main/styles-unslop-glass.css', 'body { color: #fff; }'],
      ['SuoerLeague-main/src/career-server.mjs', 'export function createCareerServer() {}'],
      ['SuoerLeague-main/tests/ignored.test.mjs', 'should not extract'],
      ['SuoerLeague-main/../escape.txt', 'must never escape'],
    ]);
    const res = await extractWebappTarGz(gz, tmpDir);
    assert.equal(res.extractedCount, 3);
    assert.equal(existsSync(path.join(tmpDir, 'index.html')), true);
    assert.equal(existsSync(path.join(tmpDir, 'styles-unslop-glass.css')), true);
    assert.equal(existsSync(path.join(tmpDir, 'src', 'career-server.mjs')), true);
    assert.equal(existsSync(path.join(tmpDir, 'tests', 'ignored.test.mjs')), false);
    assert.equal(existsSync(path.resolve(tmpDir, '..', 'escape.txt')), false);
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});

test('checkWebRelease and syncWebappFromGitHub auto-sync web build with progress & offline fallback', async () => {
  const tmpDir = await mkdtemp(path.join(repoRoot, '.tmp-web-sync-'));
  const liveDir = path.join(tmpDir, 'webapp-live');
  try {
    const remoteSha = 'abc1234567890def0001112223334445556667778';
    const gz = buildTestTarGz([
      ['SuoerLeague-main/index.html', '<!doctype html><h1>SuperLeague</h1>'],
      ['SuoerLeague-main/src/career-server.mjs', 'export const VER = 2;'],
    ]);
    const fetchMock = async (url) => {
      if (url.includes('/commits/')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            sha: remoteSha,
            commit: { message: 'feat: unified launcher', committer: { date: '2026-12-15T14:00:00Z' } },
          }),
        };
      }
      if (url.includes('/tar.gz/')) {
        return {
          ok: true,
          status: 200,
          arrayBuffer: async () => gz,
        };
      }
      throw new Error(`unexpected url ${url}`);
    };

    const before = await checkWebRelease({ liveWebDir: liveDir, fetchImpl: fetchMock });
    assert.equal(before.ok, true);
    assert.equal(before.behind, 1);

    const pcts = [];
    const synced = await syncWebappFromGitHub({
      liveWebDir: liveDir,
      fetchImpl: fetchMock,
      onProgress: (p) => pcts.push(p.percent),
    });
    assert.equal(synced.ok, true);
    assert.equal(synced.shortSha, 'abc1234');
    assert.ok(pcts.some((p) => p >= 80));

    const marker = await readWebReleaseMarker(liveDir);
    assert.equal(marker.sha, remoteSha);
    assert.equal(marker.hasCoreFiles, true);

    const after = await checkWebRelease({ liveWebDir: liveDir, fetchImpl: fetchMock });
    assert.equal(after.ok, true);
    assert.equal(after.behind, 0);

    // Offline fallback remembers local release
    const offline = await checkWebRelease({
      liveWebDir: liveDir,
      fetchImpl: async () => { throw new Error('offline'); },
    });
    assert.equal(offline.ok, false);
    assert.equal(offline.reason, 'offline');
    assert.equal(offline.hasLocalWebapp, true);
    assert.equal(offline.localShort, 'abc1234');
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});

test('stage runner automatically runs web auto-update on startup before launching server', async () => {
  const tmpDir = await mkdtemp(path.join(repoRoot, '.tmp-stage-auto-'));
  const liveDir = path.join(tmpDir, 'webapp-live');
  try {
    const remoteSha = 'def9876543210000111122223333444455556666';
    const gz = buildTestTarGz([
      ['SuoerLeague-main/index.html', '<!doctype html><h1>SL Live</h1>'],
      ['SuoerLeague-main/src/career-server.mjs', 'export const LIVE = true;'],
    ]);
    let serverReady = false;
    let spawnedDir = '';

    const fetchMock = async (url) => {
      if (url.includes('/commits/')) {
        return { ok: true, status: 200, json: async () => ({ sha: remoteSha, commit: { message: 'update' } }) };
      }
      if (url.includes('/tar.gz/')) {
        return { ok: true, status: 200, arrayBuffer: async () => gz };
      }
      if (url.endsWith('/api/version')) {
        if (!serverReady) throw new Error('not up yet');
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
      }
      throw new Error(`unexpected ${url}`);
    };

    const runner = createStageRunner({
      repoDir: '',
      liveWebDir: liveDir,
      autoUpdateOnStart: true,
      webappUrl: 'http://127.0.0.1:3999',
      fetchImpl: fetchMock,
      spawnServer: async (dir) => {
        spawnedDir = dir;
        serverReady = true;
        return { ok: true };
      },
      registerProtocol: async () => ({ ok: true }),
    });

    const results = await runner.runAll(() => {});
    assert.equal(results.version.ok, true);
    assert.equal(results.version.updated, true);
    assert.equal(results.server.ok, true);
    assert.equal(results.server.started, true);
    assert.equal(spawnedDir, liveDir);
    assert.equal(results.ready.ok, true);
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});

test('Unified Epic Launcher UI exposes all 5 views, auth modal, match controls, and contains zero emojis', async () => {
  const html = await readFile(path.join(repoRoot, 'launcher', 'electron-ui', 'index.html'), 'utf8');
  const css = await readFile(path.join(repoRoot, 'launcher', 'electron-ui', 'styles.css'), 'utf8');
  const js = await readFile(path.join(repoRoot, 'launcher', 'electron-ui', 'app.js'), 'utf8');
  const mainJs = await readFile(path.join(repoRoot, 'launcher', 'electron', 'main.mjs'), 'utf8');
  const preloadJs = await readFile(path.join(repoRoot, 'launcher', 'electron', 'preload.mjs'), 'utf8');

  for (const nav of ['data-nav="home"', 'data-nav="karriere"', 'data-nav="match"', 'data-nav="updates"', 'data-nav="settings"']) {
    assert.ok(html.includes(nav), `Missing nav tab ${nav}`);
  }
  assert.ok(html.includes('id="webapp-viewport"'), 'Missing embedded webapp viewport');
  assert.ok(html.includes('id="auth-modal"'), 'Missing manager login modal');
  assert.ok(html.includes('lgs__panel') && html.includes('lgs__drop'), 'Missing Liquid Glass Sign-in panel & spring droplet');
  assert.ok(html.includes('id="btn-match-launch"'), 'Missing match launch CTA');
  assert.ok(html.includes('sl-switch'), 'Missing custom switch UI');
  assert.ok(css.includes('.rb-dd-menu'), 'Missing Glass Blur DropdownMenu styles');
  assert.ok(js.includes('mountLauncherDropdowns'), 'Missing DropdownMenu hydration in launcher');
  assert.equal(js.includes('/api/launch-direct'), false, 'Must use /api/launch-match instead of non-existent /api/launch-direct');
  assert.ok(js.includes('/api/launch-match'), 'Must call /api/launch-match for match and direct launch');
  assert.ok(css.includes('.sl-scroll-pane'), 'Missing scrollable view pane rule');
  assert.ok(mainJs.includes('mainWindow.maximize()'), 'Main window should launch maximized');
  assert.ok(mainJs.includes('WebContentsView'), 'Main process must embed Career WebApp via WebContentsView');
  assert.ok(preloadJs.includes('matchRequest'), 'Preload must expose Match Control bridge');

  // Zero emojis across unified launcher UI/main files
  const emojiRe = /\p{Extended_Pictographic}/u;
  for (const [label, src] of [['index.html', html], ['styles.css', css], ['app.js', js], ['main.mjs', mainJs], ['preload.mjs', preloadJs]]) {
    assert.equal(emojiRe.test(src), false, `Found emoji in ${label}`);
  }
});
