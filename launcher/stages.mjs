// Setup stage orchestrator for the SuperLeague launcher.
// Stages run in order and report plain-text status lines (no UI concerns here).

import { checkRemoteVersion, runUpdate } from './version-core.mjs';

export const STAGE_IDS = ['version', 'server', 'sync', 'ready'];

export const STAGE_LABELS = {
  version: 'Version',
  server: 'Server',
  sync: 'Sync',
  ready: 'Bereit',
};

function probeWebapp(webappUrl, fetchImpl, timeoutMs = 2500) {
  const fetchFn = fetchImpl || globalThis.fetch;
  return fetchFn(`${webappUrl.replace(/\/+$/, '')}/api/version`, {
    signal: AbortSignal.timeout(timeoutMs),
  }).then(
    (res) => (res.ok ? res.json().then((body) => ({ ok: true, body })) : { ok: false, status: res.status }),
    (error) => ({ ok: false, error: String(error?.message || error) }),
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
 *  - webappUrl: configured webapp URL
 *  - exePath: configured FIFA 16 exe (optional)
 *  - fetchImpl / spawnServer / registerProtocol: injectable for tests
 */
export function createStageRunner(ctx = {}) {
  const {
    repoDir = '',
    webappUrl = 'http://127.0.0.1:3000',
    exePath = '',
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
    const check = await checkRemoteVersion(repoDir, {});
    if (!check.ok) {
      return {
        ok: true,
        soft: true,
        line: check.reason === 'no-repo'
          ? 'Kein Git-Repository — Versionsprüfung übersprungen.'
          : 'Offline — Remote-Stand nicht prüfbar.',
        check,
      };
    }
    const behind = check.behind > 0;
    return {
      ok: true,
      soft: true,
      behind,
      line: behind
        ? `${check.behind} Update${check.behind === 1 ? '' : 's'} verfügbar (${check.local.hash} → ${check.remoteHash}).`
        : `Aktuell (${check.local.hash}).`,
      check,
    };
  }

  async function runServerStage() {
    const probe = await probeWebapp(webappUrl, fetchImpl);
    if (probe.ok) {
      return { ok: true, started: false, line: 'Server läuft bereits.', body: probe.body };
    }
    if (!repoDir) {
      return { ok: false, line: 'Server nicht erreichbar und kein Repository konfiguriert.' };
    }
    if (typeof spawnServer !== 'function') {
      return { ok: false, line: 'Server nicht erreichbar — kein Startmechanismus verfügbar.' };
    }
    const started = await spawnServer(repoDir, webappUrl);
    if (!started?.ok) {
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
    async runUpdate() {
      return runUpdate(repoDir, {});
    },
  };
}