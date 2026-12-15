// Version control core for the SuperLeague launcher:
// local git state vs. origin/main, guarded fast-forward update runner,
// plus Git-less GitHub web-release auto-updater for portable launcher PCs.
// Every git/network interaction is injectable so tests can run offline.

import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { gunzipSync } from 'node:zlib';

const execFileAsync = promisify(execFile);

const GIT_TIMEOUT_MS = 15000;
const WEB_TIMEOUT_MS = 25000;

export const DEFAULT_GITHUB_REPO = 'antoniomrkonja04-maker/SuoerLeague';
export const DEFAULT_GITHUB_BRANCH = 'main';
export const WEB_RELEASE_MARKER_FILE = '.web-release.json';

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
  const local = check.local?.hash || check.localShort || '?';
  const remote = check.remoteHash || check.remoteShort || '?';
  if (check.behind > 0) return `${local} → ${remote} · ${check.behind} Update${check.behind === 1 ? '' : 's'} verfügbar`;
  if (check.ahead > 0) return `${local} · ${check.ahead} Commits ahead of origin`;
  return `${local} · aktuell`;
}

function isAllowedWebSyncRelativePath(relPath) {
  const norm = String(relPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (!norm || norm.includes('..') || norm.startsWith('/')) return false;
  if (norm === 'index.html' || norm === 'package.json') return true;
  if (/^styles[^/]*\.css$/i.test(norm)) return true;
  if (norm.startsWith('src/')) return true;
  if (norm.startsWith('assets/')) return true;
  if (norm.startsWith('data/')) return true;
  if (norm.startsWith('public/assets/aistudio/')) return true;
  return false;
}

function parseOctal(buf, start, len) {
  const raw = buf.subarray(start, start + len).toString('utf8').replace(/\0.*$/, '').trim();
  if (!raw) return 0;
  const parsed = Number.parseInt(raw, 8);
  return Number.isFinite(parsed) ? parsed : 0;
}

function parseTarString(buf, start, len) {
  return buf.subarray(start, start + len).toString('utf8').replace(/\0.*$/, '');
}

function parsePaxRecords(dataBuf) {
  const text = dataBuf.toString('utf8');
  const records = {};
  let idx = 0;
  while (idx < text.length) {
    const spaceIdx = text.indexOf(' ', idx);
    if (spaceIdx === -1) break;
    const len = Number.parseInt(text.slice(idx, spaceIdx), 10);
    if (!Number.isFinite(len) || len <= 0) break;
    const record = text.slice(spaceIdx + 1, idx + len);
    const eqIdx = record.indexOf('=');
    if (eqIdx > 0) {
      const key = record.slice(0, eqIdx);
      const val = record.slice(eqIdx + 1).replace(/\n$/, '');
      records[key] = val;
    }
    idx += len;
  }
  return records;
}

/**
 * Extracts allowed WebApp files from a gzip-compressed tar buffer into targetDir.
 * Strips GitHub's single top-level `<repo>-<ref>/` folder automatically.
 */
export async function extractWebappTarGz(gzBuffer, targetDir) {
  const tarBuf = gunzipSync(Buffer.isBuffer(gzBuffer) ? gzBuffer : Buffer.from(gzBuffer));
  const resolvedTarget = path.resolve(targetDir);
  await mkdir(resolvedTarget, { recursive: true });

  let offset = 0;
  let paxNextPath = '';
  let gnuLongName = '';
  let extractedCount = 0;
  let rootPrefix = null;

  while (offset + 512 <= tarBuf.length) {
    const header = tarBuf.subarray(offset, offset + 512);
    offset += 512;
    if (header.every((b) => b === 0)) break;

    const rawName = parseTarString(header, 0, 100);
    const size = parseOctal(header, 124, 12);
    const typeFlag = String.fromCharCode(header[156] || 48);
    const prefix = parseTarString(header, 345, 155);

    const dataStart = offset;
    const dataEnd = dataStart + size;
    const paddedBlocks = Math.ceil(size / 512) * 512;
    offset += paddedBlocks;
    if (dataEnd > tarBuf.length) break;

    const payload = tarBuf.subarray(dataStart, dataEnd);

    if (typeFlag === 'x') {
      const pax = parsePaxRecords(payload);
      if (pax.path) paxNextPath = pax.path;
      continue;
    }
    if (typeFlag === 'g') {
      // Global PAX header (e.g. GitHub's `pax_global_header` comment=<sha>)
      continue;
    }
    if (typeFlag === 'L') {
      gnuLongName = payload.toString('utf8').replace(/\0.*$/, '');
      continue;
    }

    let entryName = paxNextPath || gnuLongName || (prefix ? `${prefix}/${rawName}` : rawName);
    paxNextPath = '';
    gnuLongName = '';

    entryName = entryName.replace(/\\/g, '/').replace(/^\.\//, '');
    if (!entryName || entryName === 'pax_global_header') continue;

    // Detect single top-level GitHub archive prefix (e.g. `SuoerLeague-main/...`)
    const slashIdx = entryName.indexOf('/');
    if (slashIdx > 0) {
      const firstSeg = entryName.slice(0, slashIdx);
      if (rootPrefix === null) {
        rootPrefix = firstSeg;
      }
      if (rootPrefix && entryName.startsWith(`${rootPrefix}/`)) {
        entryName = entryName.slice(rootPrefix.length + 1);
      }
    }

    if (!entryName || typeFlag === '5' || entryName.endsWith('/')) continue;
    if (typeFlag !== '0' && typeFlag !== '\0' && typeFlag !== '7') continue;
    if (!isAllowedWebSyncRelativePath(entryName)) continue;

    const outPath = path.resolve(resolvedTarget, entryName);
    if (!outPath.startsWith(`${resolvedTarget}${path.sep}`)) continue;
    await mkdir(path.dirname(outPath), { recursive: true });
    await writeFile(outPath, payload);
    extractedCount += 1;
  }

  return { extractedCount };
}

export async function readWebReleaseMarker(liveWebDir) {
  if (!liveWebDir || typeof liveWebDir !== 'string') return null;
  const markerPath = path.join(liveWebDir, WEB_RELEASE_MARKER_FILE);
  if (!existsSync(markerPath)) return null;
  try {
    const parsed = JSON.parse(await readFile(markerPath, 'utf8'));
    if (!parsed || typeof parsed !== 'object') return null;
    const sha = typeof parsed.sha === 'string' ? parsed.sha.trim() : '';
    const shortSha = typeof parsed.shortSha === 'string' ? parsed.shortSha.trim() : sha.slice(0, 7);
    const hasCoreFiles = existsSync(path.join(liveWebDir, 'index.html'))
      && existsSync(path.join(liveWebDir, 'src', 'career-server.mjs'));
    return {
      sha,
      shortSha,
      committedAt: parsed.committedAt || null,
      message: parsed.message || '',
      updatedAt: parsed.updatedAt || null,
      hasCoreFiles,
    };
  } catch {
    return null;
  }
}

/**
 * Checks latest commit SHA on GitHub main for Git-less launcher installations.
 */
export async function checkWebRelease({
  liveWebDir = '',
  githubRepo = DEFAULT_GITHUB_REPO,
  branch = DEFAULT_GITHUB_BRANCH,
  fetchImpl = globalThis.fetch,
  timeoutMs = 7000,
} = {}) {
  const local = await readWebReleaseMarker(liveWebDir);
  const localSha = local?.sha || '';
  const localShort = local?.shortSha || (localSha ? localSha.slice(0, 7) : '');

  if (typeof fetchImpl !== 'function') {
    return { ok: false, mode: 'web', reason: 'offline', localSha, localShort, hasLocalWebapp: Boolean(local?.hasCoreFiles) };
  }

  const apiUrl = `https://api.github.com/repos/${githubRepo}/commits/${encodeURIComponent(branch)}`;
  try {
    const res = await fetchImpl(apiUrl, {
      method: 'GET',
      headers: {
        accept: 'application/vnd.github+json',
        'user-agent': 'SuperLeagueLauncher/2.0',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      return {
        ok: false,
        mode: 'web',
        reason: 'offline',
        status: res.status,
        localSha,
        localShort,
        hasLocalWebapp: Boolean(local?.hasCoreFiles),
      };
    }
    const payload = await res.json();
    const remoteSha = String(payload?.sha || '').trim();
    if (!remoteSha) {
      return {
        ok: false,
        mode: 'web',
        reason: 'invalid-response',
        localSha,
        localShort,
        hasLocalWebapp: Boolean(local?.hasCoreFiles),
      };
    }
    const remoteShort = remoteSha.slice(0, 7);
    const message = String(payload?.commit?.message || '').split(/\r?\n/)[0].slice(0, 120);
    const committedAt = payload?.commit?.committer?.date || payload?.commit?.author?.date || null;
    const isUpToDate = Boolean(local?.hasCoreFiles && localSha && localSha === remoteSha);

    return {
      ok: true,
      mode: 'web',
      localSha,
      localShort: localShort || 'paketiert',
      remoteSha,
      remoteShort,
      local: { hash: localShort || 'paketiert', committedAt: local?.committedAt || null, branch },
      remoteHash: remoteShort,
      behind: isUpToDate ? 0 : 1,
      ahead: 0,
      message,
      committedAt,
      hasLocalWebapp: Boolean(local?.hasCoreFiles),
    };
  } catch (error) {
    return {
      ok: false,
      mode: 'web',
      reason: 'offline',
      error: String(error?.message || error).slice(0, 160),
      localSha,
      localShort,
      hasLocalWebapp: Boolean(local?.hasCoreFiles),
    };
  }
}

/**
 * Downloads the latest GitHub main tarball and extracts it atomically into liveWebDir.
 */
export async function syncWebappFromGitHub({
  liveWebDir,
  githubRepo = DEFAULT_GITHUB_REPO,
  branch = DEFAULT_GITHUB_BRANCH,
  tarballUrl = '',
  remoteMeta = null,
  fetchImpl = globalThis.fetch,
  timeoutMs = WEB_TIMEOUT_MS,
  onProgress = null,
} = {}) {
  if (!liveWebDir || typeof liveWebDir !== 'string') {
    return { ok: false, reason: 'no-target', error: 'Kein Zielverzeichnis für Web-Update angegeben.' };
  }
  const emit = (percent, label) => {
    try { onProgress?.({ percent, label }); } catch { /* ignore */ }
  };

  emit(8, 'Prüfe Web-Update auf GitHub…');
  let meta = remoteMeta;
  if (!meta?.remoteSha) {
    const checked = await checkWebRelease({ liveWebDir, githubRepo, branch, fetchImpl });
    if (checked.ok) {
      meta = checked;
    }
  }

  emit(24, 'Lade neueste Super-League-Dateien herunter…');
  const dlUrl = tarballUrl || `https://codeload.github.com/${githubRepo}/tar.gz/refs/heads/${encodeURIComponent(branch)}`;
  let gzBuffer;
  try {
    const res = await fetchImpl(dlUrl, {
      method: 'GET',
      headers: { 'user-agent': 'SuperLeagueLauncher/2.0' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      return { ok: false, reason: 'download-failed', error: `GitHub-Download fehlgeschlagen (HTTP ${res.status}).` };
    }
    gzBuffer = Buffer.from(await res.arrayBuffer());
  } catch (error) {
    return { ok: false, reason: 'offline', error: `Web-Update nicht erreichbar: ${String(error?.message || error).slice(0, 140)}` };
  }

  emit(62, 'Entpacke Web-App & Spielmodule…');
  const resolvedLiveDir = path.resolve(liveWebDir);
  const stagingDir = path.resolve(path.dirname(resolvedLiveDir), `.sl-webapp-staging-${process.pid}-${Date.now()}`);
  try {
    await rm(stagingDir, { recursive: true, force: true });
    const { extractedCount } = await extractWebappTarGz(gzBuffer, stagingDir);
    if (extractedCount === 0 || !existsSync(path.join(stagingDir, 'index.html')) || !existsSync(path.join(stagingDir, 'src', 'career-server.mjs'))) {
      await rm(stagingDir, { recursive: true, force: true });
      return { ok: false, reason: 'invalid-archive', error: 'Heruntergeladenes Paket enthält keine gültige Web-App.' };
    }

    emit(84, 'Aktiviere aktualisierte Web-App…');
    const shortSha = meta?.remoteShort || (meta?.remoteSha ? meta.remoteSha.slice(0, 7) : 'web');
    const marker = {
      sha: meta?.remoteSha || shortSha,
      shortSha,
      committedAt: meta?.committedAt || null,
      message: meta?.message || '',
      updatedAt: new Date().toISOString(),
    };
    await writeFile(path.join(stagingDir, WEB_RELEASE_MARKER_FILE), `${JSON.stringify(marker, null, 2)}\n`, 'utf8');

    await mkdir(path.dirname(resolvedLiveDir), { recursive: true });
    const prevBackup = path.resolve(path.dirname(resolvedLiveDir), `.sl-webapp-prev-${process.pid}-${Date.now()}`);
    if (existsSync(resolvedLiveDir)) {
      await rename(resolvedLiveDir, prevBackup);
    }
    await rename(stagingDir, resolvedLiveDir);
    await rm(prevBackup, { recursive: true, force: true }).catch(() => {});

    emit(95, `Web-Update aktiv (${shortSha})…`);
    return {
      ok: true,
      mode: 'web',
      newHash: shortSha,
      sha: marker.sha,
      shortSha,
      extractedCount,
      lockChanged: false,
    };
  } catch (error) {
    await rm(stagingDir, { recursive: true, force: true }).catch(() => {});
    return { ok: false, reason: 'extract-failed', error: String(error?.message || error).slice(0, 160) };
  }
}