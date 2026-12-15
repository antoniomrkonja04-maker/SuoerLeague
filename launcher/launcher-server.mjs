import http from 'node:http';
import crypto from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getLobbyList, normalizeLobbyCode } from '../src/match-lobby-core.mjs';
import { validateAndNormalizeCrestDataUrl } from '../src/club-crests.mjs';
import {
  computeLeagueFifa16Fingerprint,
  DEFAULT_BACKUP_DIR,
  DEFAULT_HASH_PATH,
  readLastSyncedFifa16Hash,
} from '../fifa16-broadcast-mod/scripts/sync-fifa16-db.mjs';
import {
  applyQuickKickoffForLobby,
  buildAndWriteSquadPack,
  buildPublicConfig,
  DEFAULT_LAUNCHER_PORT,
  ensureFifa16BorderlessConfig,
  fetchWebappState,
  isFifa16ExePath,
  loadConfig,
  parseDeepLink,
  restoreQuickKickoffForExe,
  sanitizeOverlayHotkey,
  saveConfig,
  selectActiveLobby,
  syncStartLobbyMatch,
  syncSubmitLobbyResult,
  validateExePath,
  validateSafeExternalUrl,
  validateWebappUrl,
} from './launcher-core.mjs';
import {
  isProtocolRegistered as defaultIsProtocolRegistered,
  registerProtocol as defaultRegisterProtocol,
} from './register-protocol.mjs';
import {
  createScoreConfirmationTracker,
  defaultCaptureScreenOcr,
  parseScoreFromOcrText,
} from './ocr-score-detector.mjs';

const execFileAsync = promisify(execFile);
const rawLauncherDir = path.dirname(fileURLToPath(import.meta.url));
const launcherDir = path.basename(rawLauncherDir) === 'dist-bundle'
  ? path.resolve(rawLauncherDir, '..')
  : rawLauncherDir;
const DEFAULT_OVERLAY_SCRIPT = existsSync(path.join(rawLauncherDir, 'ingame-overlay.ps1'))
  ? path.join(rawLauncherDir, 'ingame-overlay.ps1')
  : path.join(launcherDir, 'ingame-overlay.ps1');
const MAX_BODY_BYTES = 512 * 1024;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

const SECURITY_HEADERS = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
};

const HTML_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
].join('; ');

export function isAllowedHost(hostHeader) {
  if (typeof hostHeader !== 'string' || !hostHeader.trim()) return false;
  const match = /^(127\.0\.0\.1|localhost)(?::(\d{1,5}))?$/.exec(hostHeader.trim().toLowerCase());
  if (!match) return false;
  if (match[2]) {
    const port = Number(match[2]);
    if (port < 1 || port > 65535) return false;
  }
  return true;
}

export function isAllowedOrigin(originHeader, hostHeader, listeningPort = null) {
  if (originHeader === undefined) return true;
  if (typeof originHeader !== 'string' || !originHeader.trim()) return false;
  let parsed;
  try {
    parsed = new URL(originHeader);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:') return false;
  const hostname = parsed.hostname.toLowerCase();
  if (hostname !== '127.0.0.1' && hostname !== 'localhost') return false;
  if (parsed.username || parsed.password) return false;
  const originPort = parsed.port ? Number(parsed.port) : 80;
  if (listeningPort && originPort !== Number(listeningPort)) return false;
  if (hostHeader && parsed.host.toLowerCase() !== String(hostHeader).trim().toLowerCase()) {
    return false;
  }
  return true;
}

function tokensEqual(expected, actual) {
  if (typeof expected !== 'string' || typeof actual !== 'string' || !expected || !actual) return false;
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(actual, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function sendJson(response, status, body) {
  response.writeHead(status, {
    ...SECURITY_HEADERS,
    'content-type': 'application/json; charset=utf-8',
  });
  response.end(JSON.stringify(body));
}

async function readJsonBody(request) {
  let totalBytes = 0;
  const chunks = [];
  for await (const chunk of request) {
    totalBytes += chunk.length;
    if (totalBytes > MAX_BODY_BYTES) {
      throw Object.assign(new Error('Anfrage-Body ist zu groß.'), { status: 413 });
    }
    chunks.push(chunk);
  }
  const rawText = Buffer.concat(chunks).toString('utf8').trim();
  if (!rawText) return {};
  try {
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw Object.assign(new Error('JSON-Body muss ein Objekt sein.'), { status: 400 });
    }
    return parsed;
  } catch (err) {
    if (err.status) throw err;
    throw Object.assign(new Error('Ungültiger JSON-Body.'), { status: 400 });
  }
}

export async function defaultPickExe({ platform = process.platform, execFileImpl = execFileAsync } = {}) {
  if (platform !== 'win32') {
    return { cancelled: true, error: 'Nativer Datei-Dialog wird nur unter Windows unterstützt.' };
  }
  const psScript = [
    'Add-Type -AssemblyName System.Windows.Forms',
    '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
    '$owner = New-Object System.Windows.Forms.Form',
    '$owner.TopMost = $true',
    '$owner.StartPosition = [System.Windows.Forms.FormStartPosition]::CenterScreen',
    '$dialog = New-Object System.Windows.Forms.OpenFileDialog',
    "$dialog.Title = 'Super League - FIFA 16 Spiel-EXE wählen'",
    "$dialog.Filter = 'FIFA 16 / Spiel-Executable (*.exe)|*.exe'",
    '$dialog.CheckFileExists = $true',
    '$dialog.Multiselect = $false',
    '$res = $dialog.ShowDialog($owner)',
    '$owner.Dispose()',
    'if ($res -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($dialog.FileName) }',
  ].join('; ');

  const { stdout = '' } = await execFileImpl(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-STA', '-Command', psScript],
    { windowsHide: true, shell: false, timeout: 180_000 },
  );
  const selected = String(stdout).trim();
  if (!selected) return { cancelled: true, exePath: '' };
  return { cancelled: false, exePath: selected };
}

export function defaultSpawnProcess(exePath, args = [], options = {}) {
  const child = spawn(exePath, args, {
    cwd: options.cwd || path.dirname(exePath),
    detached: true,
    stdio: 'ignore',
    shell: false,
    windowsHide: false,
  });
  child.on('error', () => {});
  child.unref();
  return child;
}

export async function defaultOpenUrl(rawUrl, { spawnImpl = spawn, platform = process.platform } = {}) {
  const check = validateSafeExternalUrl(rawUrl, { allowParsec: true });
  if (!check.valid) {
    throw new Error(check.error);
  }
  if (platform === 'win32') {
    const child = spawnImpl('rundll32.exe', ['url.dll,FileProtocolHandler', check.url], {
      detached: true,
      stdio: 'ignore',
      shell: false,
      windowsHide: true,
    });
    child?.on?.('error', () => {});
    child?.unref?.();
    return true;
  }
  const opener = platform === 'darwin' ? 'open' : 'xdg-open';
  const child = spawnImpl(opener, [check.url], {
    detached: true,
    stdio: 'ignore',
    shell: false,
  });
  child?.on?.('error', () => {});
  child?.unref?.();
  return true;
}

export function findAppBrowser({ existsSyncImpl = existsSync, env = process.env } = {}) {
  const localAppData = env.LOCALAPPDATA || '';
  const candidates = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    ...(localAppData ? [
      path.join(localAppData, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(localAppData, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    ] : []),
  ];
  return candidates.find((candidate) => existsSyncImpl(candidate)) || null;
}

export async function openAppWindow(url, { spawnImpl = spawn, openUrlImpl = defaultOpenUrl, existsSyncImpl = existsSync } = {}) {
  const browserExe = process.platform === 'win32' ? findAppBrowser({ existsSyncImpl }) : null;
  if (browserExe) {
    const child = spawnImpl(browserExe, [`--app=${url}`, '--window-size=980,720'], {
      detached: true,
      stdio: 'ignore',
      shell: false,
      windowsHide: false,
    });
    child?.on?.('error', () => {});
    child?.unref?.();
    return { opened: true, mode: 'app', browserExe };
  }
  await openUrlImpl(url);
  return { opened: true, mode: 'browser', browserExe: null };
}

export async function forwardDeepLinkToRunningLauncher({
  port = DEFAULT_LAUNCHER_PORT,
  url = '',
  fetchImpl = globalThis.fetch,
  timeoutMs = 1500,
} = {}) {
  const base = `http://127.0.0.1:${port}`;
  try {
    const bootRes = await fetchImpl(`${base}/api/bootstrap`, {
      method: 'GET',
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!bootRes.ok) return { running: false };
    const boot = await bootRes.json();
    if (!boot?.ok || typeof boot?.token !== 'string') return { running: false };

    if (!url) return { running: true, forwarded: false };

    const postRes = await fetchImpl(`${base}/api/deeplink`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-launcher-token': boot.token,
      },
      body: JSON.stringify({ url }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    return { running: true, forwarded: postRes.ok, status: postRes.status };
  } catch {
    return { running: false };
  }
}

function normalizePickExeResult(result) {
  if (result === null || result === undefined || result === '') {
    return { cancelled: true, exePath: '' };
  }
  if (typeof result === 'string') {
    const trimmed = result.trim();
    return { cancelled: !trimmed, exePath: trimmed };
  }
  if (typeof result === 'object') {
    if (result.cancelled) return { cancelled: true, exePath: '' };
    const picked = String(result.exePath ?? result.path ?? '').trim();
    return { cancelled: !picked, exePath: picked };
  }
  return { cancelled: true, exePath: '' };
}

export function defaultSpawnOverlay({
  webappUrl,
  hotkey = 'F9',
  opacity = 0.96,
  watchFifaBorderless = true,
  startVisible = false,
  scriptPath = DEFAULT_OVERLAY_SCRIPT,
  platform = process.platform,
  spawnImpl = spawn,
} = {}) {
  if (platform !== 'win32') {
    throw new Error('Das FIFA 16 In-Game Overlay wird nur unter Windows unterstützt.');
  }
  const urlCheck = validateWebappUrl(webappUrl);
  if (!urlCheck.valid) {
    throw new Error(urlCheck.error);
  }
  const safeHotkey = sanitizeOverlayHotkey(hotkey);
  const clampedOpacity = Number.isFinite(Number(opacity))
    ? Math.min(1, Math.max(0.5, Number(opacity)))
    : 0.96;

  const args = [
    '-NoProfile',
    '-ExecutionPolicy',
    'Bypass',
    '-WindowStyle',
    'Hidden',
    '-File',
    scriptPath,
    '-WebappUrl',
    urlCheck.url,
    '-Hotkey',
    safeHotkey,
    '-Opacity',
    String(clampedOpacity),
  ];
  if (watchFifaBorderless) args.push('-WatchFifaBorderless');
  if (startVisible) args.push('-StartVisible');

  const child = spawnImpl('powershell.exe', args, {
    cwd: launcherDir,
    detached: false,
    stdio: 'ignore',
    shell: false,
    windowsHide: true,
  });
  return child;
}

export function createLauncherServer({
  configPath = path.join(launcherDir, 'config.json'),
  uiDir = path.join(launcherDir, 'ui'),
  squadPacksDir = path.join(launcherDir, 'squad-packs'),
  quickKickoffBackupDir = null,
  fifaDocumentsDir = null,
  initialDeepLink = null,
  token = crypto.randomBytes(32).toString('hex'),
  fetchImpl = globalThis.fetch,
  pickExe = defaultPickExe,
  spawnProcess = defaultSpawnProcess,
  openUrl = defaultOpenUrl,
  registerProtocol = defaultRegisterProtocol,
  isProtocolRegistered = defaultIsProtocolRegistered,
  captureScreenOcr = defaultCaptureScreenOcr,
  ensureBorderless = ensureFifa16BorderlessConfig,
  spawnOverlay = defaultSpawnOverlay,
  autoWatchIntervalMs = 4500,
  now = () => new Date().toISOString(),
} = {}) {
  const resolvedUiDir = path.resolve(uiDir);
  let configCache = null;
  let protocolRegisteredCache = null;
  let deepLink = typeof initialDeepLink === 'string'
    ? parseDeepLink(initialDeepLink)
    : (initialDeepLink && typeof initialDeepLink === 'object' ? initialDeepLink : null);
  let preferredLobbyCode = deepLink?.code || '';
  let preferredLobbyId = deepLink?.lobbyId || '';
  let lastLaunchAt = null;
  let lastSquadPackPath = null;
  let lastWebappState = null;
  let lastNetworkInfo = null;
  const ocrTracker = createScoreConfirmationTracker({ requiredMatches: 2 });
  const autoSubmittedLobbies = new Set();
  let autoWatchTimer = null;
  let autoScanInFlight = false;
  const autoDetectState = {
    watching: false,
    lastScanAt: null,
    lastDetected: null,
    lastSubmitted: null,
    lastError: null,
    fifaWindowDetected: null,
    fullscreenBlocked: false,
    lastReason: null,
    lastSnippet: '',
  };
  let overlayProcess = null;
  const overlayState = {
    running: false,
    pid: null,
    hotkey: 'F9',
    webappUrl: '',
    startedAt: null,
    lastError: null,
  };

  function stopOverlayProcess() {
    if (overlayProcess) {
      try {
        overlayProcess.kill?.();
      } catch {
        // Ignore already-exited overlay process
      }
      overlayProcess = null;
    }
    overlayState.running = false;
    overlayState.pid = null;
  }

  async function ensureConfig() {
    if (!configCache) {
      configCache = await loadConfig(configPath);
    }
    return configCache;
  }

  async function checkProtocolRegistered(force = false) {
    if (protocolRegisteredCache === null || force) {
      try {
        protocolRegisteredCache = Boolean(await isProtocolRegistered());
      } catch {
        protocolRegisteredCache = false;
      }
    }
    return protocolRegisteredCache;
  }

  async function getPublicConfig(forceProtocolCheck = false) {
    const cfg = await ensureConfig();
    const reg = await checkProtocolRegistered(forceProtocolCheck);
    return buildPublicConfig(cfg, { protocolRegistered: reg });
  }

  function buildLeagueSummary(state) {
    const league = state?.league;
    if (!league || !Array.isArray(league.teams) || !league.teams.length) {
      return {
        hasLeague: false,
        leagueName: '',
        season: '',
        roomCode: 'SUPER-LEAGUE-26',
        teams: [],
      };
    }
    const customCrests = league.customCrests && typeof league.customCrests === 'object' ? league.customCrests : {};
    return {
      hasLeague: true,
      leagueName: String(league.name || 'Super League'),
      season: String(league.season || '2026/27'),
      roomCode: String(league.onlineLobby?.networkRoomName || 'SUPER-LEAGUE-26'),
      teams: league.teams.map((t) => ({
        id: String(t.id || ''),
        name: String(t.name || ''),
        shortName: String(t.shortName || t.code || ''),
        managerName: String(t.managerName || ''),
        managerType: t.managerType === 'human' ? 'human' : 'cpu',
        primaryColor: String(t.primaryColor || ''),
        secondaryColor: String(t.secondaryColor || ''),
        customCrestUrl: String(t.customCrestUrl || customCrests[t.id] || ''),
      })),
    };
  }

  function buildStatusObject({ webappConnected, webappUrl, state, serverError = null, networkInfo = lastNetworkInfo }) {
    const lobbies = getLobbyList(state?.league);
    const activeLobby = selectActiveLobby(lobbies, {
      preferredCode: preferredLobbyCode,
      preferredLobbyId,
      deepLink,
    });
    return {
      webappConnected: Boolean(webappConnected),
      webappUrl,
      activeLobby,
      lobbies,
      leagueSummary: buildLeagueSummary(state),
      networkInfo: webappConnected ? (networkInfo || null) : null,
      lastLaunchAt,
      lastSquadPackPath,
      serverError: serverError || null,
      autoDetect: { ...autoDetectState },
      overlay: { ...overlayState },
    };
  }

  function stopAutoResultWatcher() {
    if (autoWatchTimer) {
      clearInterval(autoWatchTimer);
      autoWatchTimer = null;
    }
    autoDetectState.watching = false;
  }

  async function runOcrScan({ lobbyId = '', managerTeamId = '', autoSubmit = true, requireStability = false, requireEndscreen = true } = {}) {
    const cfg = await ensureConfig();
    const refreshed = await refreshStatus({ timeoutMs: 3000 });
    const lobbies = refreshed.status.lobbies || [];
    const targetLobby = (lobbyId ? lobbies.find((l) => l.id === lobbyId || normalizeLobbyCode(l.code) === normalizeLobbyCode(lobbyId)) : null)
      || refreshed.status.activeLobby;

    if (!targetLobby) {
      return { ok: false, statusCode: 404, detected: false, error: 'Keine aktive Online-Lobby gefunden.', status: refreshed.status };
    }
    if (targetLobby.status === 'completed') {
      stopAutoResultWatcher();
      return { ok: true, detected: false, alreadyCompleted: true, lobby: targetLobby, status: refreshed.status };
    }

    const capture = await captureScreenOcr();
    autoDetectState.lastScanAt = now();
    if (!capture?.ok) {
      autoDetectState.lastError = capture?.error || 'Bildschirm-OCR fehlgeschlagen.';
      autoDetectState.lastReason = autoDetectState.lastError;
      return {
        ok: false,
        statusCode: 500,
        detected: false,
        error: autoDetectState.lastError,
        status: buildStatusObject({
          webappConnected: refreshed.status.webappConnected,
          webappUrl: cfg.webappUrl,
          state: refreshed.state,
          serverError: refreshed.status.serverError,
        }),
      };
    }

    autoDetectState.lastError = null;
    const detection = parseScoreFromOcrText(capture.text, {
      homeTeamName: targetLobby.homeTeamName,
      awayTeamName: targetLobby.awayTeamName,
      requireEndscreen,
    });

    const waitingForFifa = Boolean(capture.waitingForFifa || detection.waitingForFifa);
    const fullscreenBlocked = Boolean(capture.fullscreenBlocked || detection.fullscreenBlocked);
    if (waitingForFifa) {
      autoDetectState.fifaWindowDetected = false;
      autoDetectState.fullscreenBlocked = false;
      autoDetectState.lastSnippet = '';
    } else if (fullscreenBlocked) {
      autoDetectState.fifaWindowDetected = true;
      autoDetectState.fullscreenBlocked = true;
      autoDetectState.lastSnippet = '';
    } else {
      autoDetectState.fifaWindowDetected = capture.fifaWindowDetected !== undefined ? Boolean(capture.fifaWindowDetected) : true;
      autoDetectState.fullscreenBlocked = false;
      autoDetectState.lastSnippet = String(capture.text || '').replace(/\s+/g, ' ').trim().slice(0, 140);
    }

    if (!detection.detected) {
      autoDetectState.lastReason = detection.reason || capture.reason || 'Noch kein Spielende erkannt.';
      if (requireStability) ocrTracker.record(targetLobby.id, detection);
      return {
        ok: true,
        detected: false,
        waitingForFifa,
        fifaWindowDetected: autoDetectState.fifaWindowDetected,
        fullscreenBlocked,
        reason: autoDetectState.lastReason,
        status: buildStatusObject({
          webappConnected: refreshed.status.webappConnected,
          webappUrl: cfg.webappUrl,
          state: refreshed.state,
          serverError: refreshed.status.serverError,
        }),
      };
    }

    autoDetectState.lastReason = `Ergebnis ${detection.homeScore} : ${detection.awayScore} erkannt.`;
    autoDetectState.lastDetected = {
      lobbyId: targetLobby.id,
      homeScore: detection.homeScore,
      awayScore: detection.awayScore,
      confidence: detection.confidence,
      at: now(),
    };

    if (requireStability) {
      const check = ocrTracker.record(targetLobby.id, detection);
      if (!check.confirmed) {
        return {
          ok: true,
          detected: true,
          confirmed: false,
          streak: check.streak,
          homeScore: detection.homeScore,
          awayScore: detection.awayScore,
          confidence: detection.confidence,
          fifaWindowDetected: autoDetectState.fifaWindowDetected,
          fullscreenBlocked: false,
          status: buildStatusObject({
            webappConnected: refreshed.status.webappConnected,
            webappUrl: cfg.webappUrl,
            state: refreshed.state,
            serverError: refreshed.status.serverError,
          }),
        };
      }
    }

    let submitted = false;
    let finalized = false;
    let nextLobby = targetLobby;
    let nextStatus = buildStatusObject({
      webappConnected: refreshed.status.webappConnected,
      webappUrl: cfg.webappUrl,
      state: refreshed.state,
      serverError: refreshed.status.serverError,
    });
    let submitError = null;

    const submissionKey = `${targetLobby.id}:${detection.homeScore}:${detection.awayScore}`;
    if (autoSubmit && !autoSubmittedLobbies.has(submissionKey)) {
      const submitRes = await syncSubmitLobbyResult(
        cfg.webappUrl,
        {
          lobbyId: targetLobby.id,
          homeScore: detection.homeScore,
          awayScore: detection.awayScore,
          scorersNote: 'Automatisch per Bildschirm-OCR erkannt',
          managerTeamId,
          deepLink,
          autoFinalize: cfg.instantFinalizeResult !== false,
        },
        { fetchImpl, now },
      );
      if (submitRes.ok) {
        submitted = true;
        finalized = Boolean(submitRes.finalized);
        nextLobby = submitRes.lobby;
        lastWebappState = submitRes.state;
        autoSubmittedLobbies.add(submissionKey);
        autoDetectState.lastSubmitted = {
          lobbyId: targetLobby.id,
          homeScore: detection.homeScore,
          awayScore: detection.awayScore,
          finalized,
          at: now(),
        };
        autoDetectState.lastReason = finalized
          ? `Endstand ${detection.homeScore} : ${detection.awayScore} in Tabelle gespeichert.`
          : `Endstand ${detection.homeScore} : ${detection.awayScore} gesendet (wartet auf Bestätigung).`;
        ocrTracker.reset();
        // Only stop watching once the match is actually finalized!
        if (finalized) {
          stopAutoResultWatcher();
        }
        nextStatus = buildStatusObject({
          webappConnected: true,
          webappUrl: cfg.webappUrl,
          state: submitRes.state,
          serverError: null,
        });
      } else {
        submitError = submitRes.error || 'Automatisches Speichern fehlgeschlagen.';
        autoDetectState.lastError = submitError;
        autoDetectState.lastReason = submitError;
      }
    }

    return {
      ok: true,
      detected: true,
      confirmed: true,
      homeScore: detection.homeScore,
      awayScore: detection.awayScore,
      confidence: detection.confidence,
      swapped: Boolean(detection.swapped),
      fifaWindowDetected: autoDetectState.fifaWindowDetected,
      fullscreenBlocked: false,
      submitted,
      finalized,
      ...(submitError ? { submitError } : {}),
      lobby: nextLobby,
      status: nextStatus,
    };
  }

  function startAutoResultWatcher() {
    if (autoWatchTimer) return;
    autoDetectState.watching = true;
    autoWatchTimer = setInterval(async () => {
      if (autoScanInFlight) return;
      autoScanInFlight = true;
      try {
        const cfg = await ensureConfig();
        if (!cfg.autoDetectResult) {
          stopAutoResultWatcher();
          return;
        }
        await runOcrScan({ autoSubmit: true, requireStability: true, requireEndscreen: true });
      } catch {
        // Ignore transient errors during background scan
      } finally {
        autoScanInFlight = false;
      }
    }, autoWatchIntervalMs);
    autoWatchTimer.unref?.();
  }

  async function fetchWebappNetworkInfo(webappUrl, { timeoutMs = 2000 } = {}) {
    try {
      const base = String(webappUrl || '').replace(/\/+$/, '');
      if (!base) return null;
      const res = await fetchImpl(`${base}/api/network-info`, {
        method: 'GET',
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) return null;
      const data = await res.json();
      return data && data.ok ? data : null;
    } catch {
      return null;
    }
  }

  async function refreshStatus({ timeoutMs = 3000 } = {}) {
    const cfg = await ensureConfig();
    const fetched = await fetchWebappState(cfg.webappUrl, { fetchImpl, timeoutMs });
    if (!fetched.ok) {
      lastWebappState = null;
      lastNetworkInfo = null;
      return {
        state: null,
        status: buildStatusObject({
          webappConnected: false,
          webappUrl: cfg.webappUrl,
          state: null,
          serverError: fetched.error,
          networkInfo: null,
        }),
      };
    }
    lastWebappState = fetched.state;
    lastNetworkInfo = await fetchWebappNetworkInfo(cfg.webappUrl, { timeoutMs: Math.min(timeoutMs, 2000) });
    return {
      state: fetched.state,
      status: buildStatusObject({
        webappConnected: true,
        webappUrl: cfg.webappUrl,
        state: fetched.state,
        serverError: null,
        networkInfo: lastNetworkInfo,
      }),
    };
  }

  const server = http.createServer(async (request, response) => {
    const listeningPort = server.address()?.port || null;
    const hostHeader = request.headers.host;

    if (!isAllowedHost(hostHeader)) {
      return sendJson(response, 403, { ok: false, error: 'Ungültiger Host-Header.' });
    }

    const originHeader = request.headers.origin;
    if (!isAllowedOrigin(originHeader, hostHeader, listeningPort)) {
      return sendJson(response, 403, { ok: false, error: 'Cross-Origin-Anfrage blockiert.' });
    }

    const secFetchSite = String(request.headers['sec-fetch-site'] || '').toLowerCase();
    if (secFetchSite === 'cross-site') {
      return sendJson(response, 403, { ok: false, error: 'Cross-Site-Anfrage blockiert.' });
    }

    if (request.method === 'OPTIONS') {
      return sendJson(response, 403, { ok: false, error: 'CORS-Preflight ist nicht erlaubt.' });
    }

    let pathname;
    try {
      pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
    } catch {
      return sendJson(response, 400, { ok: false, error: 'Ungültige Anfrage-URL.' });
    }

    // All mutating POST routes require valid X-Launcher-Token
    if (request.method === 'POST') {
      const providedToken = request.headers['x-launcher-token'];
      if (!tokensEqual(token, Array.isArray(providedToken) ? providedToken[0] : providedToken)) {
        return sendJson(response, 403, { ok: false, error: 'Ungültiges oder fehlendes X-Launcher-Token.' });
      }
    }

    // --- API ROUTES ---
    if (pathname === '/api/bootstrap' && request.method === 'GET') {
      const [publicConfig, refreshed] = await Promise.all([
        getPublicConfig(true),
        refreshStatus({ timeoutMs: 2500 }),
      ]);
      return sendJson(response, 200, {
        ok: true,
        token,
        config: publicConfig,
        deepLink,
        status: refreshed.status,
      });
    }

    if (pathname === '/api/pick-exe' && request.method === 'POST') {
      try {
        const picked = normalizePickExeResult(await pickExe());
        if (picked.cancelled) {
          return sendJson(response, 200, {
            ok: true,
            cancelled: true,
            config: await getPublicConfig(),
          });
        }
        const validation = validateExePath(picked.exePath);
        if (!validation.valid) {
          return sendJson(response, 400, {
            ok: false,
            cancelled: false,
            error: validation.error,
            config: await getPublicConfig(),
          });
        }
        const cfg = await ensureConfig();
        configCache = await saveConfig(configPath, { ...cfg, exePath: validation.normalizedPath });
        return sendJson(response, 200, {
          ok: true,
          cancelled: false,
          config: await getPublicConfig(),
        });
      } catch (error) {
        return sendJson(response, 500, {
          ok: false,
          error: error?.message || 'Datei-Auswahl fehlgeschlagen.',
          config: await getPublicConfig(),
        });
      }
    }

    if (pathname === '/api/config' && request.method === 'POST') {
      let body;
      try {
        body = await readJsonBody(request);
      } catch (err) {
        return sendJson(response, err.status || 400, { ok: false, error: err.message });
      }

      const cfg = await ensureConfig();
      const next = { ...cfg };

      if (body.exePath !== undefined) {
        if (typeof body.exePath !== 'string') {
          return sendJson(response, 400, { ok: false, error: 'exePath muss eine Zeichenkette sein.' });
        }
        const trimmedExe = body.exePath.trim();
        if (!trimmedExe) {
          next.exePath = '';
        } else {
          const check = validateExePath(trimmedExe);
          if (!check.valid) {
            return sendJson(response, 400, { ok: false, error: check.error });
          }
          next.exePath = check.normalizedPath;
        }
      }

      if (body.webappUrl !== undefined) {
        const check = validateWebappUrl(body.webappUrl);
        if (!check.valid) {
          return sendJson(response, 400, { ok: false, error: check.error });
        }
        next.webappUrl = check.url;
      }

      if (body.autoOpenParsec !== undefined) {
        next.autoOpenParsec = Boolean(body.autoOpenParsec);
      }

      if (body.autoDetectResult !== undefined) {
        next.autoDetectResult = Boolean(body.autoDetectResult);
        if (!next.autoDetectResult) {
          stopAutoResultWatcher();
        }
      }

      if (body.instantFinalizeResult !== undefined) {
        next.instantFinalizeResult = Boolean(body.instantFinalizeResult);
      }

      if (body.borderlessFullscreen !== undefined) {
        next.borderlessFullscreen = Boolean(body.borderlessFullscreen);
      }

      if (body.overlayHotkey !== undefined) {
        next.overlayHotkey = sanitizeOverlayHotkey(body.overlayHotkey);
      }

      configCache = await saveConfig(configPath, next);
      return sendJson(response, 200, {
        ok: true,
        config: await getPublicConfig(),
      });
    }

    if (pathname === '/api/register-protocol' && request.method === 'POST') {
      try {
        const regResult = await registerProtocol();
        const registered = regResult === true || Boolean(regResult?.protocolRegistered ?? regResult?.ok ?? true);
        protocolRegisteredCache = registered;
        return sendJson(response, 200, {
          ok: true,
          protocolRegistered: registered,
          config: await getPublicConfig(),
        });
      } catch (error) {
        protocolRegisteredCache = false;
        return sendJson(response, 500, {
          ok: false,
          protocolRegistered: false,
          error: error?.message || 'Registrierung von superleague:// fehlgeschlagen.',
          config: await getPublicConfig(),
        });
      }
    }

    if (pathname === '/api/refresh' && request.method === 'POST') {
      let body;
      try {
        body = await readJsonBody(request);
      } catch (err) {
        return sendJson(response, err.status || 400, { ok: false, error: err.message });
      }
      if (typeof body.lobbyCode === 'string' && body.lobbyCode.trim()) {
        preferredLobbyCode = normalizeLobbyCode(body.lobbyCode);
        preferredLobbyId = '';
      } else if (typeof body.lobbyId === 'string' && body.lobbyId.trim()) {
        preferredLobbyId = body.lobbyId.trim();
        preferredLobbyCode = '';
      }
      const refreshed = await refreshStatus();
      return sendJson(response, 200, { ok: true, status: refreshed.status, deepLink });
    }

    if (pathname === '/api/launch-match' && request.method === 'POST') {
      let body;
      try {
        body = await readJsonBody(request);
      } catch (err) {
        return sendJson(response, err.status || 400, { ok: false, error: err.message });
      }

      // SECURITY: NEVER accept exePath from request body or deep link! ONLY use saved config.exePath.
      const cfg = await ensureConfig();
      const exeValidation = validateExePath(cfg.exePath);
      if (!exeValidation.valid) {
        return sendJson(response, 400, {
          ok: false,
          error: exeValidation.error,
        });
      }

      if (typeof body.lobbyCode === 'string' && body.lobbyCode.trim()) {
        preferredLobbyCode = normalizeLobbyCode(body.lobbyCode);
        preferredLobbyId = '';
      } else if (typeof body.lobbyId === 'string' && body.lobbyId.trim()) {
        preferredLobbyId = body.lobbyId.trim();
        preferredLobbyCode = '';
      }

      let refreshed = await refreshStatus({ timeoutMs: 3000 });
      let activeLobby = refreshed.status.activeLobby;
      let squadPackPath = null;
      let quickKickoff = null;
      const effectiveQuickBackupDir = quickKickoffBackupDir || path.join(squadPacksDir, 'quickmatch-backup');

      if (refreshed.state?.league && activeLobby) {
        try {
          const packResult = await buildAndWriteSquadPack({
            league: refreshed.state.league,
            lobby: activeLobby,
            players: refreshed.state.players || [],
            squadPacksDir,
          });
          if (packResult?.squadPackPath) {
            squadPackPath = packResult.squadPackPath;
            lastSquadPackPath = squadPackPath;
          }
        } catch {
          // Non-fatal: still allow launching game even if squad pack export fails
        }

        // Automatically write crash-free FIFA 16 cl.ini + optional .nav Kick-Off skip for active lobby teams
        if (body.quickKickoff !== false) {
          try {
            quickKickoff = applyQuickKickoffForLobby({
              league: refreshed.state.league,
              lobby: activeLobby,
              exePath: exeValidation.normalizedPath,
              backupDir: effectiveQuickBackupDir,
              startMode: body.startMode === 'kickoff' ? 'kickoff' : 'match',
              halfLength: body.halfLength,
              difficulty: body.difficulty,
              stadiumId: body.stadiumId,
              skipBootflow: body.skipBootflow !== false,
              installNavSkip: body.installNavSkip !== false,
              locale: typeof body.locale === 'string' ? body.locale : undefined,
              force: true,
            });
          } catch (err) {
            quickKickoff = { applied: false, error: err?.message || 'Quick-Kickoff Konfiguration fehlgeschlagen.' };
          }
        } else {
          quickKickoff = { applied: false, skipped: true, reason: 'Quick-Kickoff deaktiviert (Standard-Start ohne cl.ini).' };
        }

        // Opportunistically mark lobby LIVE in WebApp if both managers are ready
        if (activeLobby.status === 'ready' && activeLobby.ready?.home && activeLobby.ready?.away) {
          const started = await syncStartLobbyMatch(
            cfg.webappUrl,
            activeLobby.id,
            activeLobby.hostTeamId || activeLobby.homeTeamId,
            { fetchImpl, now },
          );
          if (started.ok && started.state) {
            lastWebappState = started.state;
            refreshed = {
              state: started.state,
              status: buildStatusObject({
                webappConnected: true,
                webappUrl: cfg.webappUrl,
                state: started.state,
                serverError: null,
              }),
            };
            activeLobby = refreshed.status.activeLobby;
          }
        }
      }

      let fifa16DbSync = null;
      const syncScriptPath = path.resolve(launcherDir, '..', 'fifa16-broadcast-mod', 'scripts', 'sync-fifa16-db.mjs');
      const shouldSyncFifa16Db = body.syncFifa16Db !== false
        && spawnProcess === defaultSpawnProcess
        && isFifa16ExePath(exeValidation.normalizedPath)
        && refreshed.state?.league
        && (refreshed.state.league.draft?.picks?.length || 0) >= 300
        && existsSync(syncScriptPath)
        && existsSync(path.join(DEFAULT_BACKUP_DIR, 'fifa_ng_db.db'));

      if (shouldSyncFifa16Db) {
        const currentHash = computeLeagueFifa16Fingerprint(refreshed.state);
        const lastSyncedHash = readLastSyncedFifa16Hash(DEFAULT_HASH_PATH);
        if (currentHash && currentHash === lastSyncedHash) {
          fifa16DbSync = { synced: false, skipped: true, reason: 'already-synced', hash: currentHash };
        } else {
          try {
            const fifaDir = path.dirname(exeValidation.normalizedPath);
            await execFileAsync(
              process.execPath,
              [syncScriptPath, '--fifa-dir', fifaDir, '--state-url', `${cfg.webappUrl}/api/state`, '--if-changed'],
              {
                cwd: path.resolve(launcherDir, '..'),
                env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
                windowsHide: true,
                timeout: 120_000,
                maxBuffer: 4 * 1024 * 1024,
              },
            );
            fifa16DbSync = { synced: true, skipped: false, hash: currentHash };
          } catch (err) {
            fifa16DbSync = { synced: false, error: err?.message || 'FIFA 16 Datenbank-Sync fehlgeschlagen.' };
          }
        }
      }

      let borderlessConfig = null;
      if (cfg.borderlessFullscreen && (isFifa16ExePath(exeValidation.normalizedPath) || fifaDocumentsDir)) {
        try {
          borderlessConfig = await ensureBorderless(fifaDocumentsDir ? { documentsDir: fifaDocumentsDir } : {});
        } catch (err) {
          borderlessConfig = { ok: false, error: err?.message || 'Borderless-Konfiguration fehlgeschlagen.' };
        }
      }

      try {
        const child = await spawnProcess(exeValidation.normalizedPath, [], {
          cwd: path.dirname(exeValidation.normalizedPath),
          detached: true,
          stdio: 'ignore',
          shell: false,
        });
        child?.unref?.();
      } catch (error) {
        return sendJson(response, 500, {
          ok: false,
          error: error?.message || 'Spiel-EXE konnte nicht gestartet werden.',
        });
      }

      let parsecOpened = false;
      if (cfg.autoOpenParsec && activeLobby?.parsecLink) {
        const parsecCheck = validateSafeExternalUrl(activeLobby.parsecLink, { allowParsec: true });
        if (parsecCheck.valid) {
          try {
            await openUrl(parsecCheck.url);
            parsecOpened = true;
          } catch {
            parsecOpened = false;
          }
        }
      }

      lastLaunchAt = now();
      if (cfg.autoDetectResult && activeLobby && activeLobby.status !== 'completed') {
        startAutoResultWatcher();
      }
      const finalStatus = {
        ...refreshed.status,
        lastLaunchAt,
        lastSquadPackPath,
        autoDetect: { ...autoDetectState },
        overlay: { ...overlayState },
      };

      return sendJson(response, 200, {
        ok: true,
        launchedExe: exeValidation.normalizedPath,
        squadPackPath,
        quickKickoff,
        fifa16DbSync,
        borderlessConfig,
        parsecOpened,
        autoDetectWatching: autoDetectState.watching,
        status: finalStatus,
      });
    }

    if (pathname === '/api/online-tunnel/start' && request.method === 'POST') {
      let body;
      try {
        body = await readJsonBody(request);
      } catch (err) {
        return sendJson(response, err.status || 400, { ok: false, error: err.message });
      }
      const cfg = await ensureConfig();
      const base = String(cfg.webappUrl || '').replace(/\/+$/, '');
      try {
        const res = await fetchImpl(`${base}/api/online-tunnel/start`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            accept: 'application/json',
          },
          body: JSON.stringify(body || {}),
          signal: AbortSignal.timeout(25_000),
        });
        const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
        const refreshed = await refreshStatus({ timeoutMs: 2500 });
        return sendJson(response, res.ok ? 200 : (res.status || 502), {
          ok: Boolean(res.ok && data?.ok !== false),
          tunnel: data?.tunnel || null,
          ...(res.ok ? {} : { error: data?.error || 'Internet-Lobby konnte nicht gestartet werden.' }),
          status: refreshed.status,
        });
      } catch (err) {
        return sendJson(response, 502, {
          ok: false,
          error: `Online-Server nicht erreichbar (${err?.message || 'Netzwerkfehler'}).`,
        });
      }
    }

    if (pathname === '/api/online-tunnel/stop' && request.method === 'POST') {
      const cfg = await ensureConfig();
      const base = String(cfg.webappUrl || '').replace(/\/+$/, '');
      try {
        const res = await fetchImpl(`${base}/api/online-tunnel/stop`, {
          method: 'POST',
          headers: { accept: 'application/json' },
          signal: AbortSignal.timeout(6000),
        });
        const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
        const refreshed = await refreshStatus({ timeoutMs: 2500 });
        return sendJson(response, res.ok ? 200 : (res.status || 502), {
          ok: Boolean(res.ok && data?.ok !== false),
          tunnel: data?.tunnel || null,
          ...(res.ok ? {} : { error: data?.error || 'Internet-Lobby konnte nicht gestoppt werden.' }),
          status: refreshed.status,
        });
      } catch (err) {
        return sendJson(response, 502, {
          ok: false,
          error: `Online-Server nicht erreichbar (${err?.message || 'Netzwerkfehler'}).`,
        });
      }
    }

    if (pathname === '/api/fifa16/sync-db' && request.method === 'POST') {
      const cfg = await ensureConfig();
      const base = String(cfg.webappUrl || '').replace(/\/+$/, '');
      try {
        const res = await fetchImpl(`${base}/api/fifa16/sync-db`, {
          method: 'POST',
          headers: { accept: 'application/json' },
          signal: AbortSignal.timeout(8000),
        });
        const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
        const refreshed = await refreshStatus({ timeoutMs: 2500 });
        return sendJson(response, res.ok ? 200 : (res.status || 502), {
          ok: Boolean(res.ok && data?.ok !== false),
          trigger: data?.trigger || null,
          syncStatus: data?.status || null,
          ...(res.ok ? {} : { error: data?.error || 'FIFA 16 DB-Sync fehlgeschlagen.' }),
          status: refreshed.status,
        });
      } catch (err) {
        return sendJson(response, 502, {
          ok: false,
          error: `WebApp für FIFA 16 DB-Sync nicht erreichbar (${err?.message || 'Netzwerkfehler'}).`,
        });
      }
    }

    if (pathname === '/api/club-branding' && request.method === 'POST') {
      let body;
      try {
        body = await readJsonBody(request);
      } catch (err) {
        return sendJson(response, err.status || 400, { ok: false, error: err.message });
      }
      const teamId = typeof body.teamId === 'string' ? body.teamId.trim() : '';
      if (!teamId) {
        return sendJson(response, 400, { ok: false, error: 'Bitte wähle zuerst einen Verein aus.' });
      }
      const crestInput = body.customCrestUrl ?? body.customCrestDataUrl;
      const forwardPayload = { teamId };
      if (body.name !== undefined) forwardPayload.name = String(body.name).trim();
      if (body.shortName !== undefined || body.code !== undefined) {
        forwardPayload.shortName = String(body.shortName ?? body.code ?? '').trim().toUpperCase();
      }
      if (body.primaryColor !== undefined) forwardPayload.primaryColor = String(body.primaryColor).trim();
      if (body.secondaryColor !== undefined) forwardPayload.secondaryColor = String(body.secondaryColor).trim();
      if (body.clearCrest === true) {
        forwardPayload.clearCrest = true;
      } else if (typeof crestInput === 'string' && crestInput.trim()) {
        const checked = validateAndNormalizeCrestDataUrl(crestInput);
        if (!checked.valid || !checked.dataUrl) {
          return sendJson(response, 400, { ok: false, error: checked.error || 'Ungültige Logo-Datei.' });
        }
        forwardPayload.customCrestUrl = checked.dataUrl;
      }

      const cfg = await ensureConfig();
      const base = String(cfg.webappUrl || '').replace(/\/+$/, '');
      try {
        const res = await fetchImpl(`${base}/api/club-branding`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            accept: 'application/json',
          },
          body: JSON.stringify(forwardPayload),
          signal: AbortSignal.timeout(8000),
        });
        const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
        if (!res.ok || data?.ok === false) {
          return sendJson(response, res.status || 400, {
            ok: false,
            error: data?.error || 'Vereins-Branding konnte auf dem Online-Server nicht gespeichert werden.',
          });
        }
        const refreshed = await refreshStatus({ timeoutMs: 2500 });
        return sendJson(response, 200, {
          ok: true,
          team: data.team || null,
          revision: data.revision ?? null,
          status: refreshed.status,
        });
      } catch (err) {
        return sendJson(response, 502, {
          ok: false,
          error: `Online-Server nicht erreichbar (${err?.message || 'Netzwerkfehler'}).`,
        });
      }
    }

    if (pathname === '/api/fifa16/borderless' && request.method === 'POST') {
      let body;
      try {
        body = await readJsonBody(request);
      } catch (err) {
        return sendJson(response, err.status || 400, { ok: false, error: err.message });
      }
      try {
        const result = await ensureBorderless(fifaDocumentsDir ? { documentsDir: fifaDocumentsDir } : {});
        if (body.saveConfig !== false) {
          const cfg = await ensureConfig();
          configCache = await saveConfig(configPath, { ...cfg, borderlessFullscreen: true });
        }
        return sendJson(response, result?.ok ? 200 : 404, {
          ok: Boolean(result?.ok),
          borderless: result,
          ...(result?.ok ? {} : { error: result?.error || 'fifasetup.ini nicht gefunden.' }),
          config: await getPublicConfig(),
        });
      } catch (err) {
        return sendJson(response, 500, {
          ok: false,
          error: err?.message || 'Borderless-Konfiguration fehlgeschlagen.',
          config: await getPublicConfig(),
        });
      }
    }

    if (pathname === '/api/overlay/status' && request.method === 'GET') {
      return sendJson(response, 200, {
        ok: true,
        overlay: { ...overlayState },
      });
    }

    if (pathname === '/api/overlay/start' && request.method === 'POST') {
      let body;
      try {
        body = await readJsonBody(request);
      } catch (err) {
        return sendJson(response, err.status || 400, { ok: false, error: err.message });
      }

      const cfg = await ensureConfig();
      const targetUrl = typeof body.webappUrl === 'string' && body.webappUrl.trim()
        ? body.webappUrl.trim()
        : cfg.webappUrl;
      const urlCheck = validateWebappUrl(targetUrl);
      if (!urlCheck.valid) {
        return sendJson(response, 400, { ok: false, error: urlCheck.error });
      }
      const hotkey = sanitizeOverlayHotkey(body.hotkey || cfg.overlayHotkey);

      if (overlayProcess && overlayState.running) {
        return sendJson(response, 200, {
          ok: true,
          alreadyRunning: true,
          overlay: { ...overlayState },
        });
      }

      try {
        const child = await spawnOverlay({
          webappUrl: urlCheck.url,
          hotkey,
          opacity: body.opacity ?? 0.96,
          watchFifaBorderless: body.watchFifaBorderless !== false && cfg.borderlessFullscreen !== false,
          startVisible: Boolean(body.startVisible),
        });
        overlayProcess = child;
        overlayState.running = true;
        overlayState.pid = Number.isInteger(child?.pid) ? child.pid : null;
        overlayState.hotkey = hotkey;
        overlayState.webappUrl = urlCheck.url;
        overlayState.startedAt = now();
        overlayState.lastError = null;

        child?.on?.('exit', () => {
          if (overlayProcess === child) {
            overlayProcess = null;
            overlayState.running = false;
            overlayState.pid = null;
          }
        });
        child?.on?.('error', (err) => {
          if (overlayProcess === child) {
            overlayProcess = null;
            overlayState.running = false;
            overlayState.pid = null;
            overlayState.lastError = err?.message || 'Overlay-Prozessfehler.';
          }
        });

        return sendJson(response, 200, {
          ok: true,
          overlay: { ...overlayState },
        });
      } catch (err) {
        overlayState.running = false;
        overlayState.pid = null;
        overlayState.lastError = err?.message || 'In-Game Overlay konnte nicht gestartet werden.';
        return sendJson(response, 500, {
          ok: false,
          error: overlayState.lastError,
          overlay: { ...overlayState },
        });
      }
    }

    if (pathname === '/api/overlay/stop' && request.method === 'POST') {
      stopOverlayProcess();
      return sendJson(response, 200, {
        ok: true,
        stopped: true,
        overlay: { ...overlayState },
      });
    }

    if (pathname === '/api/quick-kickoff/restore' && request.method === 'POST') {
      const cfg = await ensureConfig();
      const exeValidation = validateExePath(cfg.exePath);
      if (!exeValidation.valid) {
        return sendJson(response, 400, { ok: false, error: exeValidation.error });
      }
      const effectiveQuickBackupDir = quickKickoffBackupDir || path.join(squadPacksDir, 'quickmatch-backup');
      try {
        const restored = restoreQuickKickoffForExe({
          exePath: exeValidation.normalizedPath,
          backupDir: effectiveQuickBackupDir,
        });
        return sendJson(response, 200, { ok: true, restored });
      } catch (err) {
        return sendJson(response, 500, {
          ok: false,
          error: err?.message || 'Quick-Kickoff Wiederherstellung fehlgeschlagen.',
        });
      }
    }

    if (pathname === '/api/scan-result' && request.method === 'POST') {
      let body;
      try {
        body = await readJsonBody(request);
      } catch (err) {
        return sendJson(response, err.status || 400, { ok: false, error: err.message });
      }
      const scan = await runOcrScan({
        lobbyId: typeof body.lobbyId === 'string' ? body.lobbyId : '',
        managerTeamId: typeof body.managerTeamId === 'string' ? body.managerTeamId : '',
        autoSubmit: body.autoSubmit !== false,
        requireStability: false,
        requireEndscreen: body.requireEndscreen !== false,
      });
      return sendJson(response, scan.statusCode || (scan.ok ? 200 : 400), scan);
    }

    if (pathname === '/api/submit-result' && request.method === 'POST') {
      let body;
      try {
        body = await readJsonBody(request);
      } catch (err) {
        return sendJson(response, err.status || 400, { ok: false, error: err.message });
      }

      const cfg = await ensureConfig();
      const autoFinalize = body.autoFinalize !== undefined
        ? Boolean(body.autoFinalize)
        : cfg.instantFinalizeResult !== false;
      const submitted = await syncSubmitLobbyResult(
        cfg.webappUrl,
        {
          lobbyId: body.lobbyId,
          homeScore: body.homeScore,
          awayScore: body.awayScore,
          scorersNote: body.scorersNote,
          managerTeamId: body.managerTeamId,
          deepLink,
          autoFinalize,
        },
        { fetchImpl, now },
      );

      if (!submitted.ok) {
        return sendJson(response, submitted.statusCode || 400, {
          ok: false,
          error: submitted.error,
        });
      }

      if (submitted.finalized) {
        stopAutoResultWatcher();
      }

      lastWebappState = submitted.state;
      const status = buildStatusObject({
        webappConnected: true,
        webappUrl: cfg.webappUrl,
        state: submitted.state,
        serverError: null,
      });

      return sendJson(response, 200, {
        ok: true,
        finalized: submitted.finalized,
        lobby: submitted.lobby,
        fixture: submitted.fixture || null,
        status,
      });
    }

    if (pathname === '/api/deeplink' && request.method === 'POST') {
      let body;
      try {
        body = await readJsonBody(request);
      } catch (err) {
        return sendJson(response, err.status || 400, { ok: false, error: err.message });
      }

      const parsed = parseDeepLink(body.url);
      if (!parsed) {
        return sendJson(response, 400, { ok: false, error: 'Ungültiger superleague:// Deep-Link.' });
      }

      deepLink = parsed;
      if (parsed.lobbyId) {
        preferredLobbyId = parsed.lobbyId;
        preferredLobbyCode = '';
      } else if (parsed.code) {
        preferredLobbyCode = parsed.code;
        preferredLobbyId = '';
      }

      const refreshed = await refreshStatus({ timeoutMs: 2500 });
      return sendJson(response, 200, {
        ok: true,
        deepLink,
        status: refreshed.status,
      });
    }

    if (pathname.startsWith('/api/')) {
      return sendJson(response, 404, { ok: false, error: 'API-Endpunkt nicht gefunden.' });
    }

    // --- STATIC UI FILES (launcher/ui/*) ---
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return sendJson(response, 405, { ok: false, error: 'Methode nicht erlaubt.' });
    }

    const relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const rawUrl = String(request.url || '');
    if (
      relative.includes('\\') ||
      /%5c/i.test(rawUrl) ||
      /(^|[\\/])\.\.([\\/]|$)/.test(relative)
    ) {
      response.writeHead(403, { ...SECURITY_HEADERS, 'content-type': 'text/plain; charset=utf-8' });
      response.end('Forbidden');
      return;
    }
    const targetFile = path.resolve(resolvedUiDir, relative);
    if (!targetFile.startsWith(`${resolvedUiDir}${path.sep}`)) {
      response.writeHead(403, { ...SECURITY_HEADERS, 'content-type': 'text/plain; charset=utf-8' });
      response.end('Forbidden');
      return;
    }

    try {
      const data = await readFile(targetFile);
      const ext = path.extname(targetFile).toLowerCase();
      const headers = {
        ...SECURITY_HEADERS,
        'content-type': MIME_TYPES[ext] || 'application/octet-stream',
        ...(ext === '.html' ? { 'content-security-policy': HTML_CSP } : {}),
      };
      response.writeHead(200, headers);
      if (request.method === 'HEAD') {
        response.end();
      } else {
        response.end(data);
      }
    } catch {
      response.writeHead(404, { ...SECURITY_HEADERS, 'content-type': 'text/plain; charset=utf-8' });
      response.end('Not found');
    }
  });

  server.on('close', () => {
    stopAutoResultWatcher();
    stopOverlayProcess();
  });
  server.launcherToken = token;
  return server;
}

function parseCliArgs(argv, env = process.env) {
  let port = Number(env.LAUNCHER_PORT || DEFAULT_LAUNCHER_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) port = DEFAULT_LAUNCHER_PORT;
  let shouldOpen = false;
  let deepLinkUrl = '';

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--open') {
      shouldOpen = true;
    } else if (arg === '--url-env') {
      if (typeof env.LAUNCHER_DEEPLINK_URL === 'string' && env.LAUNCHER_DEEPLINK_URL.trim()) {
        deepLinkUrl = env.LAUNCHER_DEEPLINK_URL.trim();
      }
    } else if (arg === '--port' && argv[i + 1]) {
      const parsedPort = Number(argv[i + 1]);
      if (Number.isInteger(parsedPort) && parsedPort >= 1 && parsedPort <= 65535) {
        port = parsedPort;
      }
      i += 1;
    } else if (arg.startsWith('--port=')) {
      const parsedPort = Number(arg.slice('--port='.length));
      if (Number.isInteger(parsedPort) && parsedPort >= 1 && parsedPort <= 65535) {
        port = parsedPort;
      }
    } else if (arg === '--url' && argv[i + 1]) {
      deepLinkUrl = argv[i + 1];
      i += 1;
    } else if (arg.startsWith('--url=')) {
      deepLinkUrl = arg.slice('--url='.length);
    } else if (arg.toLowerCase().startsWith('superleague://')) {
      deepLinkUrl = arg;
    }
  }
  return { port, shouldOpen, deepLinkUrl };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  (async () => {
    const { port, shouldOpen, deepLinkUrl } = parseCliArgs(process.argv.slice(2));
    const launcherUrl = `http://127.0.0.1:${port}`;

    // Single-instance check: if launcher is already running, forward deep link & open UI window
    const existing = await forwardDeepLinkToRunningLauncher({ port, url: deepLinkUrl });
    if (existing.running) {
      if (shouldOpen) {
        await openAppWindow(launcherUrl);
      }
      console.log(deepLinkUrl
        ? `Deep-Link an laufenden Super League Launcher (${launcherUrl}) weitergeleitet.`
        : `Super League Launcher läuft bereits auf ${launcherUrl}.`);
      process.exit(0);
    }

    const server = createLauncherServer({ initialDeepLink: deepLinkUrl || null });
    server.listen(port, '127.0.0.1', async () => {
      console.log(`Super League Desktop Launcher aktiv unter ${launcherUrl}`);
      if (shouldOpen) {
        try {
          await openAppWindow(launcherUrl);
        } catch (err) {
          console.error('Launcher-Fenster konnte nicht automatisch geöffnet werden:', err?.message || err);
        }
      }
    });
  })();
}
