// Version control core for the SuperLeague launcher:
// local git state vs. origin/main, plus a guarded fast-forward update runner.
// Every git interaction is injected so tests can run without a repository.

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const GIT_TIMEOUT_MS = 15000;

function runGit(cwd, args, execImpl) {
  const exec = execImpl || ((file, argv, options) => execFileAsync(file, argv, options));
  return exec('git', args, {
    cwd,
    timeout: GIT_TIMEOUT_MS,
    windowsHide: true,
    maxBuffer: 1024 * 1024,
    ...(execImpl ? {} : {
      env: {
        ...process.env,
        GIT_TERMINAL_PROMPT: '0',
        GCM_INTERACTIVE: 'never',
      },
    }),
  }).then(
    ({ stdout }) => ({ ok: true, stdout: String(stdout || '').trim() }),
    (error) => ({ ok: false, error: String(error?.message || error || 'git failed').slice(0, 200) }),
  );
}

/**
 * Reads the local version snapshot: short hash, commit date, branch.
 * Returns { ok: false } when git or the repository is unavailable
 * (foreign PCs without a clone degrade gracefully).
 */
export async function readLocalVersion(repoDir, { execImpl } = {}) {
  if (!repoDir || typeof repoDir !== 'string') {
    return { ok: false, reason: 'no-repo' };
  }
  const head = await runGit(repoDir, ['rev-parse', '--short', 'HEAD'], execImpl);
  if (!head.ok) return { ok: false, reason: 'no-git', error: head.error };
  const date = await runGit(repoDir, ['show', '-s', '--format=%cI', 'HEAD'], execImpl);
  const branch = await runGit(repoDir, ['rev-parse', '--abbrev-ref', 'HEAD'], execImpl);
  const dirty = await runGit(repoDir, ['status', '--porcelain'], execImpl);
  return {
    ok: true,
    hash: head.stdout,
    committedAt: date.ok ? date.stdout : null,
    branch: branch.ok ? branch.stdout : '',
    dirty: dirty.ok ? dirty.stdout.length > 0 : false,
  };
}

/**
 * Compares local HEAD with origin/main. Performs a quiet fetch first so the
 * comparison reflects the remote; offline machines degrade to { reachable: false }.
 */
export async function checkRemoteVersion(repoDir, { execImpl, fetchFirst = true } = {}) {
  if (!repoDir || typeof repoDir !== 'string') {
    return { ok: false, reason: 'no-repo' };
  }
  const local = await readLocalVersion(repoDir, { execImpl });
  if (!local.ok) return { ok: false, reason: local.reason, error: local.error };

  let fetched = { ok: true };
  if (fetchFirst) {
    fetched = await runGit(repoDir, ['fetch', 'origin', 'main', '--quiet'], execImpl);
    if (!fetched.ok) {
      return {
        ok: false,
        reason: 'offline',
        error: fetched.error,
        local,
      };
    }
  }

  const behind = await runGit(repoDir, ['rev-list', '--count', 'HEAD..origin/main'], execImpl);
  const ahead = await runGit(repoDir, ['rev-list', '--count', 'origin/main..HEAD'], execImpl);
  const remoteHead = await runGit(repoDir, ['rev-parse', '--short', 'origin/main'], execImpl);
  return {
    ok: true,
    local,
    remoteHash: remoteHead.ok ? remoteHead.stdout : '',
    behind: behind.ok ? Number(behind.stdout) || 0 : 0,
    ahead: ahead.ok ? Number(ahead.stdout) || 0 : 0,
  };
}

/**
 * Guarded auto-update: fast-forward pull only, then npm install when the
 * lockfile changed. Refuses to run on dirty worktrees to avoid clobbering.
 */
const RUNTIME_GENERATED_PATHS = [
  'fifa16-broadcast-mod/db-sync/superleague-db-plan.json',
];

function filterNonRuntimeStatusLines(stdout = '') {
  return String(stdout || '')
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => {
      if (!line.trim()) return false;
      const filePath = line.slice(3).trim().replace(/\\/g, '/');
      if (filePath.startsWith('.tmp-')) return false;
      if (RUNTIME_GENERATED_PATHS.some((p) => filePath === p || filePath.endsWith(`/${p}`))) return false;
      return true;
    });
}

export async function runUpdate(repoDir, { execImpl, npmExecImpl, autoStash = false, timeoutMs = 120000, onProgress = null } = {}) {
  if (!repoDir || typeof repoDir !== 'string') {
    return { ok: false, reason: 'no-repo' };
  }
  const emit = (percent, label) => {
    try { onProgress?.({ percent, label }); } catch { /* ignore */ }
  };
  emit(10, 'Prüfe lokalen Git-Stand…');
  const statusArgs = autoStash
    ? ['status', '--porcelain', '--untracked-files=no']
    : ['status', '--porcelain'];
  const status = await runGit(repoDir, statusArgs, execImpl);
  const allDirtyLines = status.ok ? String(status.stdout || '').split(/\r?\n/).filter((l) => l.trim()) : [];
  const realDirtyLines = filterNonRuntimeStatusLines(status.ok ? status.stdout : '');
  let stashed = false;
  if (realDirtyLines.length > 0) {
    if (!autoStash) {
      return { ok: false, reason: 'dirty', error: 'Lokale Änderungen vorhanden — Update verweigert.' };
    }
    emit(22, 'Sichere lokale Änderungen…');
    const stashRes = await runGit(repoDir, ['stash', 'push', '-m', 'sl-launcher-auto-update'], execImpl);
    if (!stashRes.ok) {
      return { ok: false, reason: 'dirty', error: `Lokale Änderungen konnten nicht gesichert werden: ${stashRes.error}` };
    }
    stashed = true;
  } else if (allDirtyLines.length > 0) {
    emit(22, 'Bereinige temporäre Runtime-Dateien…');
    // Only runtime-generated files (like superleague-db-plan.json) changed: reset them before ff-only pull
    await runGit(repoDir, ['checkout', '--', ...RUNTIME_GENERATED_PATHS], execImpl);
  }

  emit(40, 'Lade neue Commits von GitHub…');
  const lockBefore = await runGit(repoDir, ['rev-parse', 'HEAD:package-lock.json'], execImpl);
  const pull = await runGit(repoDir, ['pull', '--ff-only', 'origin', 'main'], execImpl);
  if (!pull.ok) {
    if (stashed) await runGit(repoDir, ['stash', 'pop'], execImpl);
    return { ok: false, reason: 'pull-failed', error: pull.error };
  }
  if (stashed) {
    emit(58, 'Stelle lokale Änderungen wieder her…');
    await runGit(repoDir, ['stash', 'pop'], execImpl);
  }

  let lockChanged = false;
  let npmResult = null;
  const lockAfter = await runGit(repoDir, ['rev-parse', 'HEAD:package-lock.json'], execImpl);
  if (lockBefore.ok && lockAfter.ok && lockBefore.stdout !== lockAfter.stdout) {
    lockChanged = true;
    emit(70, 'Installiere aktualisierte Pakete (npm install)…');
    const npmBin = npmExecImpl ? 'npm' : (process.platform === 'win32' ? 'npm.cmd' : 'npm');
    const npmExec = npmExecImpl || ((file, argv, options) => execFileAsync(file, argv, options));
    try {
      const { stdout } = await npmExec(npmBin, ['install', '--no-audit', '--no-fund'], {
        cwd: repoDir,
        timeout: timeoutMs,
        windowsHide: true,
        ...(npmExecImpl ? {} : { shell: process.platform === 'win32' }),
      });
      npmResult = { ok: true, output: String(stdout || '').slice(-400) };
    } catch (error) {
      npmResult = { ok: false, error: String(error?.message || error).slice(0, 200) };
    }
  }

  emit(85, 'Update heruntergeladen — prüfe neue Version…');
  const head = await runGit(repoDir, ['rev-parse', '--short', 'HEAD'], execImpl);
  return {
    ok: true,
    newHash: head.ok ? head.stdout : '',
    lockChanged,
    npm: npmResult,
    output: pull.stdout,
  };
}

/** Builds the display payload used by the launcher UI. */
export function formatVersionLine(check) {
  if (!check?.ok) {
    if (check?.reason === 'no-repo') return 'Version unbekannt — kein Git-Repository.';
    if (check?.reason === 'offline') return 'Offline — Remote-Stand nicht prüfbar.';
    return 'Version unbekannt.';
  }
  const local = check.local?.hash || '?';
  const remote = check.remoteHash || '?';
  if (check.behind > 0) return `${local} → ${remote} · ${check.behind} Update${check.behind === 1 ? '' : 's'} verfügbar`;
  if (check.ahead > 0) return `${local} · ${check.ahead} Commits ahead of origin`;
  return `${local} · aktuell`;
}