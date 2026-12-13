import test from 'node:test';
import assert from 'node:assert/strict';

import {
  checkRemoteVersion,
  formatVersionLine,
  readLocalVersion,
  runUpdate,
} from '../launcher/version-core.mjs';
import { createStageRunner, STAGE_IDS } from '../launcher/stages.mjs';

// A tiny fake git: commands are matched by their argument signature.
function makeFakeGit(script) {
  return async (_bin, args) => {
    const key = args.join(' ');
    if (!(key in script)) throw new Error(`unexpected git call: ${key}`);
    const entry = script[key];
    if (typeof entry === 'function') return entry(args);
    if (entry && entry.fail) throw new Error(entry.fail);
    return { stdout: entry || '' };
  };
}

test('readLocalVersion returns hash, date and dirty flag from git', async () => {
  const execImpl = makeFakeGit({
    'rev-parse --short HEAD': 'a1b2c3d',
    'show -s --format=%cI HEAD': '2026-12-01T10:00:00Z',
    'rev-parse --abbrev-ref HEAD': 'main',
    'status --porcelain': '',
  });
  const local = await readLocalVersion('repo', { execImpl });
  assert.equal(local.ok, true);
  assert.equal(local.hash, 'a1b2c3d');
  assert.equal(local.committedAt, '2026-12-01T10:00:00Z');
  assert.equal(local.branch, 'main');
  assert.equal(local.dirty, false);

  const dirtyExec = makeFakeGit({
    'rev-parse --short HEAD': 'a1b2c3d',
    'show -s --format=%cI HEAD': '2026-12-01T10:00:00Z',
    'rev-parse --abbrev-ref HEAD': 'main',
    'status --porcelain': ' M src/app.mjs\n',
  });
  const dirty = await readLocalVersion('repo', { execImpl: dirtyExec });
  assert.equal(dirty.dirty, true);
});

test('readLocalVersion degrades without repo or git', async () => {
  const noRepo = await readLocalVersion('');
  assert.equal(noRepo.ok, false);
  assert.equal(noRepo.reason, 'no-repo');

  const noGit = makeFakeGit({ 'rev-parse --short HEAD': { fail: 'git not found' } });
  const degraded = await readLocalVersion('repo', { execImpl: noGit });
  assert.equal(degraded.ok, false);
  assert.equal(degraded.reason, 'no-git');
});

test('checkRemoteVersion reports behind/ahead counts and offline degradation', async () => {
  const execImpl = makeFakeGit({
    'rev-parse --short HEAD': 'local1',
    'show -s --format=%cI HEAD': '2026-12-01T10:00:00Z',
    'rev-parse --abbrev-ref HEAD': 'main',
    'status --porcelain': '',
    'fetch origin main --quiet': '',
    'rev-list --count HEAD..origin/main': '3\n',
    'rev-list --count origin/main..HEAD': '0\n',
    'rev-parse --short origin/main': 'remote9\n',
  });
  const check = await checkRemoteVersion('repo', { execImpl });
  assert.equal(check.ok, true);
  assert.equal(check.behind, 3);
  assert.equal(check.ahead, 0);
  assert.equal(check.remoteHash, 'remote9');

  const offline = makeFakeGit({
    'rev-parse --short HEAD': 'local1',
    'show -s --format=%cI HEAD': '2026-12-01T10:00:00Z',
    'rev-parse --abbrev-ref HEAD': 'main',
    'status --porcelain': '',
    'fetch origin main --quiet': { fail: 'network down' },
  });
  const offlineCheck = await checkRemoteVersion('repo', { execImpl: offline });
  assert.equal(offlineCheck.ok, false);
  assert.equal(offlineCheck.reason, 'offline');
});

test('formatVersionLine renders human-readable status lines', () => {
  assert.match(formatVersionLine({ ok: false, reason: 'no-repo' }), /unbekannt/);
  assert.match(formatVersionLine({ ok: false, reason: 'offline' }), /Offline/);
  assert.match(
    formatVersionLine({ ok: true, local: { hash: 'aaa' }, remoteHash: 'bbb', behind: 2, ahead: 0 }),
    /2 Updates verfügbar/,
  );
  assert.match(formatVersionLine({ ok: true, local: { hash: 'aaa' }, remoteHash: 'aaa', behind: 0, ahead: 0 }), /aktuell/);
});

test('runUpdate refuses dirty worktrees and fast-forwards cleanly', async () => {
  const dirty = makeFakeGit({ 'status --porcelain': ' M x\n' });
  const refused = await runUpdate('repo', { execImpl: dirty });
  assert.equal(refused.ok, false);
  assert.equal(refused.reason, 'dirty');

  let pulled = false;
  const clean = makeFakeGit({
    'status --porcelain': '',
    'rev-parse HEAD:package-lock.json': 'lockA\n',
    'pull --ff-only origin main': (_args) => {
      pulled = true;
      return { stdout: 'Fast-forward\n' };
    },
    'rev-parse --short HEAD': 'new1\n',
  });
  const result = await runUpdate('repo', { execImpl: clean });
  assert.equal(pulled, true);
  assert.equal(result.ok, true);
  assert.equal(result.newHash, 'new1');
  assert.equal(result.lockChanged, false);
});

test('stage runner executes version → server → sync → ready in order with injected deps', async () => {
  const progress = [];
  const execImpl = makeFakeGit({
    'rev-parse --short HEAD': 'local1',
    'show -s --format=%cI HEAD': '2026-12-01T10:00:00Z',
    'rev-parse --abbrev-ref HEAD': 'main',
    'status --porcelain': '',
    'fetch origin main --quiet': '',
    'rev-list --count HEAD..origin/main': '0\n',
    'rev-list --count origin/main..HEAD': '0\n',
    'rev-parse --short origin/main': 'local1\n',
  });
  // Bypass the git layer by stubbing checkRemoteVersion through repoDir='':
  const runner = createStageRunner({
    repoDir: '',
    webappUrl: 'http://127.0.0.1:9',
    exePath: '',
    fetchImpl: async () => {
      throw new Error('connection refused');
    },
    spawnServer: async () => ({ ok: false, error: 'no repo in test' }),
    registerProtocol: async () => ({ ok: true }),
  });
  const results = await runner.runAll((p) => {
    if (p.status === 'running') progress.push(p.stage);
  });
  // Run stops after the failing server stage: version + server only.
  assert.deepEqual(progress, ['version', 'server']);
  assert.equal(results.version.ok, true);
  assert.equal(results.version.soft, true);
  assert.match(results.version.line, /Repository/);
  assert.equal(results.server.ok, false);
  // server stage failed → run stops before sync/ready
  assert.equal(results.sync, undefined);
  assert.equal(results.ready, undefined);
  void execImpl;
});

test('stage server + sync stages succeed against a healthy webapp', async () => {
  const calls = [];
  const runner = createStageRunner({
    repoDir: '',
    webappUrl: 'http://127.0.0.1:5',
    exePath: 'C:\\games\\fifa16.exe',
    fetchImpl: async (url, init) => {
      calls.push(`${init?.method || 'GET'} ${url}`);
      return {
        ok: true,
        status: 200,
        json: async () => ({ ok: true, synced: true }),
      };
    },
    registerProtocol: async () => ({ ok: true }),
  });
  const results = await runner.runAll(() => {});
  assert.equal(results.version.ok, true);
  assert.equal(results.server.ok, true);
  assert.equal(results.server.started, false);
  assert.equal(results.sync.ok, true);
  assert.equal(results.ready.ok, true);
  assert.ok(calls.some((c) => c.startsWith('POST http://127.0.0.1:5/api/fifa16/sync-db')));
});