// Setup stage orchestrator for the SuperLeague launcher.
// Stages run in order and report plain-text status lines (no UI concerns here).

import { checkRemoteVersion, checkWebRelease, runUpdate, syncWebappFromGitHub } from './version-core.mjs';

export const STAGE_IDS = ['version', 'server', 'sync', 'ready'];

export const STAGE_LABELS = {
  version: 'Auto-Update',
  server: 'Server',
  sync: 'FIFA Sync',
  ready: 'Bereit',
};

// Any HTTP answer means "a webapp server occupies the port" — even when an
// older build without /api/version responds with 404/405. Only connection
// failures count as "not running".
function probeWebapp(webappUrl, fetchImpl, timeoutMs = 2500) {
  const fetchFn = fetchImpl || globalThis.fetch;
  return fetchFn(`${webappUrl.replace(/\/+$/, '')}/api/version`, {
    signal: AbortSignal.timeout(timeoutMs),
  }).then(
    (res) => res.json()
      .then((body) => ({ ok: res.ok, responded: true, status: res.status, body: res.ok ? body : null }))
      .catch(() => ({ ok: res.ok, responded: true, status: res.status, body: null })),
    (error) => ({ ok: false, responded: false, error: String(error?.message || error) }),
  );
}

async function waitForServer(webappUrl, fetchImpl, { timeoutMs = 20000, intervalMs = 400 } = {}) {
  const deadline = Date.now() + timeoutMs;
  let last = null;
  while (Date.now() < deadline) {
    last = await probeWebapp(webappUrl, fetchImpl);
    if (last.ok) return last;
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  return last || { ok: false, error: 'timeout' };
}

/**
 * Creates the stage runner. ctx provides:
 *  - repoDir: repository path (git + server code)
 *  - liveWebDir: optional writable directory for Git-less GitHub web updates
 *  - autoUpdateOnStart: pull Git / Web updates automatically during startup (default true)
 *  - webappUrl: configured webapp URL
 *  - exePath: configured FIFA 16 exe (optional)
 *  - onUpdateProgress: optional ({ percent, label }) progress callback
 *  - fetchImpl / spawnServer / registerProtocol: injectable for tests
 */
export function createStageRunner(ctx = {}) {
  const {
    repoDir = '',
    liveWebDir = '',
    autoUpdateOnStart = true,
    webappUrl = 'http://127.0.0.1:3000',
    exePath = '',
    onUpdateProgress = null,
    fetchImpl,
    spawnServer,
    registerProtocol,
    now = () => new Date().toISOString(),
  } = ctx;

  const state = {
    running: false,
    current: null,
    results: {},
  };

  async function runVersionStage() {
    if (repoDir) {
      const check = await checkRemoteVersion(repoDir, {});
      if (!check.ok) {
        return {
          ok: true,
          soft: true,
          line: 'Offline — Remote-Stand nicht prüfbar.',
          check,
        };
      }
      if (check.behind > 0 && autoUpdateOnStart) {
        onUpdateProgress?.({ percent: 8, label: `${check.behind} Update${check.behind === 1 ? '' : 's'} gefunden — lade automatisch…` });
        const upd = await runUpdate(repoDir, {
          autoStash: true,
          onProgress: (p) => onUpdateProgress?.(p),
        });
        if (upd.ok) {
          return {
            ok: true,
            soft: false,
            updated: true,
            behind: 0,
            line: `Auto-Update installiert (${check.local.hash} → ${upd.newHash || check.remoteHash}).`,
            check: {
              ...check,
              behind: 0,
              local: { ...check.local, hash: upd.newHash || check.remoteHash },
            },
            update: upd,
          };
        }
        return {
          ok: true,
          soft: true,
          behind: true,
          line: `Auto-Update übersprungen (${upd.error || upd.reason}) — ${check.behind} verfügbar.`,
          check,
          updateError: upd.error || upd.reason,
        };
      }
      const behind = check.behind > 0;
      return {
        ok: true,
        soft: !behind,
        behind,
        line: behind
          ? `${check.behind} Update${check.behind === 1 ? '' : 's'} verfügbar (${check.local.hash} → ${check.remoteHash}).`
          : `Aktuell (${check.local.hash}).`,
        check,
      };
    }

    if (liveWebDir) {
      const webCheck = await checkWebRelease({ liveWebDir, fetchImpl });
      if (!webCheck.ok) {
        return {
          ok: true,
          soft: true,
          line: webCheck.hasLocalWebapp && webCheck.localShort
            ? `Offline — nutze Web-Stand (${webCheck.localShort}).`
            : 'Offline — nutze paketierte Basis-Version.',
          check: webCheck,
        };
      }
      if (webCheck.behind > 0 && autoUpdateOnStart) {
        const synced = await syncWebappFromGitHub({
          liveWebDir,
          remoteMeta: webCheck,
          fetchImpl,
          onProgress: (p) => onUpdateProgress?.(p),
        });
        if (synced.ok) {
          return {
            ok: true,
            soft: false,
            updated: true,
            behind: 0,
            line: `Web-Update aktiv (${synced.shortSha}).`,
            check: { ...webCheck, behind: 0, localShort: synced.shortSha, localSha: synced.sha },
            update: synced,
          };
        }
        return {
          ok: true,
          soft: true,
          behind: true,
          line: `Web-Update fehlgeschlagen (${synced.error || synced.reason}).`,
          check: webCheck,
        };
      }
      return {
        ok: true,
        soft: !webCheck.behind,
        behind: webCheck.behind > 0,
        line: webCheck.behind > 0
          ? `Web-Update verfügbar (${webCheck.localShort} → ${webCheck.remoteShort}).`
          : `Web-Version aktuell (${webCheck.localShort}).`,
        check: webCheck,
      };
    }

    return {
      ok: true,
      soft: true,
      line: 'Kein Git-Repository — Versionsprüfung übersprungen.',
      check: { ok: false, reason: 'no-repo' },
    };
  }

  async function runServerStage() {
    const probe = await probeWebapp(webappUrl, fetchImpl);
    if (probe.responded) {
      return {
        ok: true,
        started: false,
        line: probe.ok ? 'Server läuft bereits.' : 'Server läuft bereits (ältere Server-Version).',
        body: probe.body,
      };
    }
    if (!repoDir && !liveWebDir) {
      return { ok: false, line: 'Server nicht erreichbar und kein Repository konfiguriert.' };
    }
    if (typeof spawnServer !== 'function') {
      return { ok: false, line: 'Server nicht erreichbar — kein Startmechanismus verfügbar.' };
    }
    const started = await spawnServer(repoDir || liveWebDir, webappUrl);
    if (!started?.ok) {
      // Port occupied by something that did not answer our probe: re-probe
      // once with a plain root request before giving up.
      const retry = await probeWebapp(webappUrl, fetchImpl, 1500);
      if (retry.responded) {
        return { ok: true, started: false, line: 'Server läuft bereits (fremder Prozess auf dem Port).', body: retry.body };
      }
      return { ok: false, line: `Serverstart fehlgeschlagen: ${started?.error || 'unbekannt'}` };
    }
    const ready = await waitForServer(webappUrl, fetchImpl);
    if (!ready.ok) {
      return { ok: false, line: 'Server gestartet, aber nicht erreichbar.' };
    }
    return { ok: true, started: true, line: 'Server gestartet und bereit.', body: ready.body };
  }

  async function runSyncStage() {
    const probe = await probeWebapp(webappUrl, fetchImpl);
    if (!probe.ok) {
      return { ok: false, line: 'Sync übersprungen — Server nicht erreichbar.' };
    }
    if (!exePath) {
      return { ok: true, soft: true, line: 'Keine Spiel-EXE konfiguriert — FIFA-Sync übersprungen.' };
    }
    const fetchFn = fetchImpl || globalThis.fetch;
    try {
      const res = await fetchFn(`${webappUrl.replace(/\/+$/, '')}/api/fifa16/sync-db`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ exePath }),
        signal: AbortSignal.timeout(30000),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        return { ok: true, soft: true, line: `FIFA-Sync melden: ${body?.error || `HTTP ${res.status}`}.` };
      }
      const triggerState = body?.trigger?.state || body?.trigger?.action || '';
      return {
        ok: true,
        line: triggerState ? `FIFA-16-Sync angestoßen (${triggerState}).` : 'FIFA-16-Sync angestoßen.',
        body,
      };
    } catch (error) {
      return { ok: true, soft: true, line: `FIFA-Sync nicht ausführbar: ${String(error?.message || error).slice(0, 80)}` };
    }
  }

  async function runReadyStage() {
    let protocolLine = 'Protokoll bereits registriert.';
    if (typeof registerProtocol === 'function') {
      const reg = await registerProtocol();
      protocolLine = reg?.ok === false ? `Protokoll-Registrierung: ${reg.error || 'fehlgeschlagen'}.` : 'superleague-Protokoll registriert.';
    }
    return { ok: true, line: protocolLine };
  }

  const stageFns = {
    version: runVersionStage,
    server: runServerStage,
    sync: runSyncStage,
    ready: runReadyStage,
  };

  return {
    state,
    async runAll(onProgress) {
      if (state.running) return state.results;
      state.running = true;
      state.results = {};
      try {
        for (const id of STAGE_IDS) {
          state.current = id;
          onProgress?.({ stage: id, status: 'running' });
          let result;
          try {
            result = await stageFns[id]();
          } catch (error) {
            result = { ok: false, line: String(error?.message || error).slice(0, 120) };
          }
          state.results[id] = { ...result, at: now() };
          onProgress?.({ stage: id, status: result.ok ? (result.soft ? 'soft' : 'done') : 'error', result: state.results[id] });
          if (!result.ok) break;
        }
      } finally {
        state.running = false;
        state.current = null;
      }
      return state.results;
    },
    async runUpdate(opts = {}) {
      if (repoDir) {
        return runUpdate(repoDir, opts);
      }
      if (liveWebDir) {
        return syncWebappFromGitHub({ liveWebDir, fetchImpl, ...opts });
      }
      return { ok: false, reason: 'no-repo', error: 'Kein Update-Ziel konfiguriert.' };
    },
  };
}