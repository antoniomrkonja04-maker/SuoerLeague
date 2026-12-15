import { copyFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { existsSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  buildMatchSquadPackage,
  confirmLobbyResult,
  getLobbyList,
  normalizeLobbyCode,
  startLobbyMatch,
  submitLobbyResult,
} from '../src/match-lobby-core.mjs';
import { isLeagueHost } from '../src/squad-core.mjs';
import { buildFifa16ModPackage, resolveFifa16TeamId } from '../src/fifa16-export-core.mjs';
import {
  applyQuickKickoff,
  restoreQuickKickoff,
} from '../fifa16-broadcast-mod/scripts/quick-kickoff.mjs';

export const DEFAULT_WEBAPP_URL = 'http://127.0.0.1:3000';
export const DEFAULT_LAUNCHER_PORT = 3777;
export const DEFAULT_OVERLAY_HOTKEY = 'F9';

const VALID_OVERLAY_HOTKEYS = new Set([
  'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12',
]);

export function sanitizeOverlayHotkey(raw = DEFAULT_OVERLAY_HOTKEY) {
  if (typeof raw !== 'string') return DEFAULT_OVERLAY_HOTKEY;
  const upper = raw.trim().toUpperCase();
  return VALID_OVERLAY_HOTKEYS.has(upper) ? upper : DEFAULT_OVERLAY_HOTKEY;
}

export const DEFAULT_CONFIG = Object.freeze({
  exePath: '',
  webappUrl: DEFAULT_WEBAPP_URL,
  repoPath: '',
  autoOpenParsec: true,
  autoDetectResult: true,
  instantFinalizeResult: true,
  borderlessFullscreen: true,
  overlayHotkey: DEFAULT_OVERLAY_HOTKEY,
});

const CONTROL_OR_INVALID_PATH_RE = /[\x00-\x1f\x7f"<>|]/;
const DANGEROUS_URL_CHARS_RE = /[\x00-\x1f\x7f"'`<>|&;$\\^!\r\n\t ]/;
const SAFE_ID_RE = /^[A-Za-z0-9_-]{1,80}$/;
const ALLOWED_ROLES = new Set(['host', 'guest', 'spectator']);

export function validateExePath(rawPath) {
  if (typeof rawPath !== 'string') {
    return { valid: false, error: 'Spiel-EXE-Pfad muss eine Zeichenkette sein.' };
  }
  const cleaned = rawPath.trim();
  if (!cleaned) {
    return { valid: false, error: 'Bitte wähle zuerst eine Spiel-.exe aus.' };
  }
  if (CONTROL_OR_INVALID_PATH_RE.test(cleaned)) {
    return { valid: false, error: 'Der Pfad enthält unzulässige Zeichen.' };
  }
  if (cleaned.startsWith('\\\\') || cleaned.startsWith('//')) {
    return { valid: false, error: 'Netzwerk-Pfade (UNC) sind aus Sicherheitsgründen nicht erlaubt.' };
  }
  if (!path.isAbsolute(cleaned)) {
    return { valid: false, error: 'Bitte gib einen vollständigen absoluten Pfad zu einer .exe-Datei an.' };
  }
  // Block NTFS alternate data streams (colon after drive letter)
  const colonSearchStart = /^[A-Za-z]:/.test(cleaned) ? 2 : 0;
  if (cleaned.slice(colonSearchStart).includes(':')) {
    return { valid: false, error: 'Ungültiger Dateipfad.' };
  }
  if (!cleaned.toLowerCase().endsWith('.exe')) {
    return { valid: false, error: 'Es sind ausschließlich ausführbare .exe-Dateien erlaubt.' };
  }

  const normalizedPath = path.resolve(cleaned);
  if (!normalizedPath.toLowerCase().endsWith('.exe') || path.extname(normalizedPath).toLowerCase() !== '.exe') {
    return { valid: false, error: 'Es sind ausschließlich ausführbare .exe-Dateien erlaubt.' };
  }

  let stats;
  try {
    stats = statSync(normalizedPath);
  } catch {
    return { valid: false, error: 'Die angegebene .exe-Datei wurde auf diesem PC nicht gefunden.' };
  }
  if (!stats.isFile()) {
    return { valid: false, error: 'Der gewählte Pfad zeigt auf keine gültige Datei.' };
  }

  return {
    valid: true,
    normalizedPath,
    exeName: path.basename(normalizedPath),
  };
}

export function validateWebappUrl(rawUrl) {
  if (typeof rawUrl !== 'string') {
    return { valid: false, error: 'WebApp-URL muss eine Zeichenkette sein.' };
  }
  const cleaned = rawUrl.trim();
  if (!cleaned) {
    return { valid: false, error: 'Bitte gib eine gültige WebApp-URL an (z. B. http://127.0.0.1:3000).' };
  }
  if (DANGEROUS_URL_CHARS_RE.test(cleaned)) {
    return { valid: false, error: 'WebApp-URL enthält unzulässige Zeichen.' };
  }
  let parsed;
  try {
    parsed = new URL(cleaned);
  } catch {
    return { valid: false, error: 'Ungültige WebApp-URL.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { valid: false, error: 'WebApp-URL muss mit http:// oder https:// beginnen.' };
  }
  if (!parsed.hostname) {
    return { valid: false, error: 'WebApp-URL benötigt einen gültigen Hostnamen.' };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, error: 'Zugangsdaten in der URL sind nicht erlaubt.' };
  }
  const normalizedPathname = parsed.pathname.replace(/\/+$/, '');
  const normalizedUrl = `${parsed.origin}${normalizedPathname}`;
  return { valid: true, url: normalizedUrl };
}

export function validateSafeExternalUrl(rawUrl, { allowParsec = true } = {}) {
  if (typeof rawUrl !== 'string') {
    return { valid: false, error: 'URL muss eine Zeichenkette sein.' };
  }
  const cleaned = rawUrl.trim();
  if (!cleaned) {
    return { valid: false, error: 'Leere URL.' };
  }
  if (cleaned.length > 2048) {
    return { valid: false, error: 'URL ist zu lang.' };
  }
  if (DANGEROUS_URL_CHARS_RE.test(cleaned)) {
    return { valid: false, error: 'URL enthält unzulässige Zeichen oder Shell-Metazeichen.' };
  }

  let parsed;
  try {
    parsed = new URL(cleaned);
  } catch {
    return { valid: false, error: 'Ungültiges URL-Format.' };
  }

  const proto = parsed.protocol.toLowerCase();
  const isHttp = proto === 'https:' || proto === 'http:';
  const isParsec = allowParsec && proto === 'parsec:';

  if (!isHttp && !isParsec) {
    return { valid: false, error: 'Nur https://, http:// oder parsec:// Links sind erlaubt.' };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, error: 'Zugangsdaten in externen Links sind nicht erlaubt.' };
  }
  if (isHttp && !parsed.hostname) {
    return { valid: false, error: 'Externer Link benötigt einen gültigen Hostnamen.' };
  }
  if (isParsec && (!cleaned.toLowerCase().startsWith('parsec://') || cleaned.length <= 'parsec://'.length)) {
    return { valid: false, error: 'Ungültiger parsec:// Link.' };
  }

  return { valid: true, url: cleaned };
}

function sanitizeSafeId(value, maxLen = 64) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > maxLen) return '';
  return SAFE_ID_RE.test(trimmed) ? trimmed : '';
}

export function parseDeepLink(rawUrl) {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048 || /[\x00-\x1f\x7f]/.test(trimmed)) return null;

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol.toLowerCase() !== 'superleague:') return null;

  const hostAction = (parsed.hostname || '').toLowerCase();
  const pathAction = parsed.pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
  const action = hostAction || pathAction;
  if (action && action !== 'launch') return null;

  const code = normalizeLobbyCode(parsed.searchParams.get('code') || '');
  const lobbyId = sanitizeSafeId(parsed.searchParams.get('lobbyId') || '', 80);
  const rawRole = String(parsed.searchParams.get('role') || '').trim().toLowerCase();
  const role = ALLOWED_ROLES.has(rawRole) ? rawRole : '';
  const home = sanitizeSafeId(parsed.searchParams.get('home') || '', 64);
  const away = sanitizeSafeId(parsed.searchParams.get('away') || '', 64);

  const rawServer = parsed.searchParams.get('server') || '';
  const serverCheck = rawServer ? validateWebappUrl(rawServer) : { valid: false };
  const server = serverCheck.valid ? serverCheck.url : '';

  // Strictly allowlisted fields only — NEVER accept exePath/exe/cmd/args from deep links!
  return {
    code,
    role,
    home,
    away,
    server,
    ...(lobbyId ? { lobbyId } : {}),
  };
}

export async function loadConfig(configPath) {
  try {
    const raw = JSON.parse(await readFile(configPath, 'utf8'));
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ...DEFAULT_CONFIG };
    }
    const exePath = typeof raw.exePath === 'string' ? raw.exePath.trim() : '';
    const urlCheck = typeof raw.webappUrl === 'string' ? validateWebappUrl(raw.webappUrl) : { valid: false };
    const cfg = {
      exePath,
      webappUrl: urlCheck.valid ? urlCheck.url : DEFAULT_WEBAPP_URL,
      repoPath: typeof raw.repoPath === 'string' ? raw.repoPath.trim() : '',
      autoOpenParsec: raw.autoOpenParsec !== false,
      autoDetectResult: raw.autoDetectResult !== false,
      instantFinalizeResult: raw.instantFinalizeResult !== false,
      borderlessFullscreen: raw.borderlessFullscreen !== false,
      overlayHotkey: sanitizeOverlayHotkey(raw.overlayHotkey),
    };
    if (raw.autoUpdateOnStart === false) {
      cfg.autoUpdateOnStart = false;
    }
    return cfg;
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export async function saveConfig(configPath, nextConfig) {
  const urlCheck = validateWebappUrl(nextConfig?.webappUrl || DEFAULT_WEBAPP_URL);
  const normalized = {
    exePath: typeof nextConfig?.exePath === 'string' ? nextConfig.exePath.trim() : '',
    webappUrl: urlCheck.valid ? urlCheck.url : DEFAULT_WEBAPP_URL,
    repoPath: typeof nextConfig?.repoPath === 'string' ? nextConfig.repoPath.trim() : '',
    autoOpenParsec: nextConfig?.autoOpenParsec !== false,
    autoDetectResult: nextConfig?.autoDetectResult !== false,
    instantFinalizeResult: nextConfig?.instantFinalizeResult !== false,
    borderlessFullscreen: nextConfig?.borderlessFullscreen !== false,
    overlayHotkey: sanitizeOverlayHotkey(nextConfig?.overlayHotkey),
  };
  if (nextConfig?.autoUpdateOnStart === false) {
    normalized.autoUpdateOnStart = false;
  }
  await mkdir(path.dirname(configPath), { recursive: true });
  const tempPath = `${configPath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`;
  await writeFile(tempPath, `${JSON.stringify(normalized, null, 2)}\n`, 'utf8');
  await rename(tempPath, configPath);
  return normalized;
}

export function buildPublicConfig(config, { protocolRegistered = false } = {}) {
  const exePath = typeof config?.exePath === 'string' ? config.exePath.trim() : '';
  const exeCheck = exePath ? validateExePath(exePath) : { valid: false };
  return {
    exePath,
    exeName: exeCheck.valid ? exeCheck.exeName : (exePath ? path.basename(exePath) : ''),
    exeValid: Boolean(exePath && exeCheck.valid),
    webappUrl: config?.webappUrl || DEFAULT_WEBAPP_URL,
    repoPath: typeof config?.repoPath === 'string' ? config.repoPath.trim() : '',
    protocolRegistered: Boolean(protocolRegistered),
    autoOpenParsec: config?.autoOpenParsec !== false,
    autoDetectResult: config?.autoDetectResult !== false,
    instantFinalizeResult: config?.instantFinalizeResult !== false,
    borderlessFullscreen: config?.borderlessFullscreen !== false,
    autoUpdateOnStart: config?.autoUpdateOnStart !== false,
    overlayHotkey: sanitizeOverlayHotkey(config?.overlayHotkey),
  };
}

export function selectActiveLobby(lobbies, { preferredCode = '', preferredLobbyId = '', deepLink = null } = {}) {
  const list = Array.isArray(lobbies) ? lobbies : [];
  if (!list.length) return null;

  if (preferredLobbyId) {
    const byId = list.find((l) => l.id === preferredLobbyId);
    if (byId) return byId;
  }
  const normPrefCode = normalizeLobbyCode(preferredCode);
  if (normPrefCode) {
    const byCode = list.find((l) => normalizeLobbyCode(l.code) === normPrefCode);
    if (byCode) return byCode;
  }
  if (deepLink?.lobbyId) {
    const byDeepId = list.find((l) => l.id === deepLink.lobbyId);
    if (byDeepId) return byDeepId;
  }
  const normDeepCode = normalizeLobbyCode(deepLink?.code || '');
  if (normDeepCode) {
    const byDeepCode = list.find((l) => normalizeLobbyCode(l.code) === normDeepCode);
    if (byDeepCode) return byDeepCode;
  }
  return list.find((l) => l.status !== 'completed') || list[0] || null;
}

export async function buildAndWriteSquadPack({ league, lobby, players = [], squadPacksDir }) {
  if (!league || !lobby) return null;
  const squadPack = buildMatchSquadPackage(league, lobby, Array.isArray(players) ? players : []);
  if (!squadPack) return null;

  const safeCode = normalizeLobbyCode(lobby.code || '').replace(/[^A-Z0-9-]/g, '') || 'ACTIVE';
  const resolvedDir = path.resolve(squadPacksDir);
  const targetPath = path.resolve(resolvedDir, `match-${safeCode}.json`);
  if (!targetPath.startsWith(`${resolvedDir}${path.sep}`)) {
    throw new Error('Ungültiger Squad-Paket-Pfad.');
  }

  await mkdir(resolvedDir, { recursive: true });
  const tempPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tempPath, `${JSON.stringify(squadPack, null, 2)}\n`, 'utf8');
  await rename(tempPath, targetPath);

  // Also write FIFA 16 RDBM 16 / Creation Master 16 tab-delimited DB export tables
  const fifa16Dir = path.resolve(resolvedDir, `fifa16-${safeCode}`);
  let fifa16ExportDir = '';
  const fifa16Pkg = buildFifa16ModPackage(league, Array.isArray(players) ? players : [], { lobby });
  if (fifa16Pkg && fifa16Dir.startsWith(`${resolvedDir}${path.sep}`)) {
    await mkdir(fifa16Dir, { recursive: true });
    for (const [filename, content] of Object.entries(fifa16Pkg.files)) {
      const fPath = path.resolve(fifa16Dir, filename);
      if (!fPath.startsWith(`${fifa16Dir}${path.sep}`)) continue;
      await writeFile(fPath, content, 'utf8');
    }
    fifa16ExportDir = fifa16Dir;
  }

  return { squadPackPath: targetPath, squadPack, fifa16ExportDir, fifa16Meta: fifa16Pkg?.meta || null };
}

export function isFifa16ExePath(exePath) {
  if (typeof exePath !== 'string' || !exePath.trim()) return false;
  const resolved = path.resolve(exePath.trim());
  const base = path.basename(resolved).toLowerCase();
  if (base === 'fifa16.exe' || base === 'fifa16_demo.exe') return true;
  const dir = path.dirname(resolved);
  return existsSync(path.join(dir, 'data_ini.big')) || existsSync(path.join(dir, 'data_front_end.big'));
}

export function resolveLobbyFifa16Teams({ league = null, lobby = null } = {}) {
  const teams = Array.isArray(league?.teams) ? league.teams : [];
  const homeObj = teams.find((t) => t.id === lobby?.homeTeamId)
    || (lobby?.homeTeamName ? { id: lobby.homeTeamId || 'home', name: lobby.homeTeamName } : null);
  const awayObj = teams.find((t) => t.id === lobby?.awayTeamId)
    || (lobby?.awayTeamName ? { id: lobby.awayTeamId || 'away', name: lobby.awayTeamName } : null);

  if (!homeObj || !awayObj) return null;

  return {
    homeTeamId: resolveFifa16TeamId(homeObj, 0),
    awayTeamId: resolveFifa16TeamId(awayObj, 1),
    homeTeamName: homeObj.name || lobby?.homeTeamName || String(homeObj.id),
    awayTeamName: awayObj.name || lobby?.awayTeamName || String(awayObj.id),
  };
}

export function applyQuickKickoffForLobby({
  league = null,
  lobby = null,
  exePath = '',
  backupDir,
  startMode = 'kickoff',
  halfLength = 6,
  difficulty = 3,
  stadiumId = 0,
  skipBootflow = true,
  installNavSkip = false,
  locale,
  force = false,
} = {}) {
  if (!exePath || typeof exePath !== 'string') {
    return { applied: false, reason: 'missing-exe' };
  }
  if (!force && !isFifa16ExePath(exePath)) {
    return { applied: false, reason: 'not-fifa16' };
  }
  const resolved = resolveLobbyFifa16Teams({ league, lobby });
  if (!resolved) {
    return { applied: false, reason: 'missing-lobby-teams' };
  }
  const fifaDir = path.dirname(path.resolve(exePath));
  const result = applyQuickKickoff({
    fifaDir,
    ...(backupDir ? { backupDir } : {}),
    homeTeamId: resolved.homeTeamId,
    awayTeamId: resolved.awayTeamId,
    homeTeam: resolved.homeTeamName,
    awayTeam: resolved.awayTeamName,
    league,
    lobbyCode: lobby?.code || '',
    startMode,
    halfLength,
    difficulty,
    stadiumId,
    skipBootflow,
    installNavSkip,
    ...(locale ? { locale } : {}),
  });
  return {
    applied: true,
    ...result,
  };
}

export async function ensureFifa16BorderlessConfig({
  documentsDir = path.join(os.homedir(), 'Documents'),
  fifaFolderName = 'FIFA 16',
  iniPath = '',
} = {}) {
  const targetIniPath = iniPath
    ? path.resolve(iniPath)
    : path.join(path.resolve(documentsDir), fifaFolderName, 'fifasetup.ini');

  if (!existsSync(targetIniPath)) {
    return {
      ok: false,
      exists: false,
      changed: false,
      alreadyBorderless: false,
      iniPath: targetIniPath,
      backupPath: null,
      error: `FIFA 16 fifasetup.ini nicht gefunden (${targetIniPath}).`,
    };
  }

  const raw = await readFile(targetIniPath, 'utf8');
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const fullscreenRe = /^([ \t]*FULLSCREEN[ \t]*=[ \t]*)([^\r\n]*)$/im;
  const match = fullscreenRe.exec(raw);
  const backupPath = `${targetIniPath}.bak`;

  if (match && match[2].trim() === '0') {
    return {
      ok: true,
      exists: true,
      changed: false,
      alreadyBorderless: true,
      previousValue: '0',
      iniPath: targetIniPath,
      backupPath: existsSync(backupPath) ? backupPath : null,
    };
  }

  if (!existsSync(backupPath)) {
    await copyFile(targetIniPath, backupPath);
  }

  const previousValue = match ? match[2].trim() : null;
  let updated;
  if (match) {
    updated = raw.replace(fullscreenRe, '$10');
  } else {
    const suffix = raw.endsWith('\n') || raw.length === 0 ? '' : eol;
    updated = `${raw}${suffix}FULLSCREEN = 0${eol}`;
  }

  const tempPath = `${targetIniPath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`;
  await writeFile(tempPath, updated, 'utf8');
  await rename(tempPath, targetIniPath);

  return {
    ok: true,
    exists: true,
    changed: true,
    alreadyBorderless: false,
    previousValue,
    iniPath: targetIniPath,
    backupPath,
  };
}

export function restoreQuickKickoffForExe({ exePath = '', backupDir } = {}) {
  if (!exePath || typeof exePath !== 'string') {
    return { ok: false, error: 'Spiel-EXE-Pfad fehlt.' };
  }
  const fifaDir = path.dirname(path.resolve(exePath));
  return restoreQuickKickoff({
    fifaDir,
    ...(backupDir ? { backupDir } : {}),
  });
}

export async function fetchWebappState(webappUrl, { fetchImpl = globalThis.fetch, timeoutMs = 4000 } = {}) {
  const urlCheck = validateWebappUrl(webappUrl);
  if (!urlCheck.valid) {
    return { ok: false, error: urlCheck.error };
  }
  try {
    const response = await fetchImpl(`${urlCheck.url}/api/state`, {
      method: 'GET',
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      return { ok: false, error: `WebApp antwortet mit HTTP ${response.status}.` };
    }
    const payload = await response.json();
    return {
      ok: true,
      revision: Number.isInteger(payload?.revision) ? payload.revision : 0,
      state: payload?.state && typeof payload.state === 'object' ? payload.state : null,
    };
  } catch (error) {
    const message = error?.name === 'TimeoutError'
      ? 'Zeitüberschreitung beim Verbinden zur WebApp.'
      : 'WebApp nicht erreichbar (läuft der Server auf dem konfigurierten Port?).';
    return { ok: false, error: message };
  }
}

export async function mutateWebappStateWithRetry(
  webappUrl,
  mutatorFn,
  { fetchImpl = globalThis.fetch, maxRetries = 4, timeoutMs = 4000 } = {},
) {
  const urlCheck = validateWebappUrl(webappUrl);
  if (!urlCheck.valid) {
    return { ok: false, statusCode: 400, error: urlCheck.error };
  }

  let current = null;
  for (let attempt = 0; attempt < maxRetries; attempt += 1) {
    if (!current) {
      const fetched = await fetchWebappState(urlCheck.url, { fetchImpl, timeoutMs });
      if (!fetched.ok) {
        return { ok: false, statusCode: 502, error: fetched.error };
      }
      current = fetched;
    }

    if (!current.state || !current.state.league) {
      return { ok: false, statusCode: 400, error: 'Keine aktive Liga in der WebApp gefunden.' };
    }

    const mutation = mutatorFn(current.state);
    if (mutation?.error) {
      return { ok: false, statusCode: 400, error: mutation.error };
    }

    const nextState = {
      ...current.state,
      league: mutation.league,
    };

    let putResponse;
    try {
      putResponse = await fetchImpl(`${urlCheck.url}/api/state`, {
        method: 'PUT',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify({
          expectedRevision: current.revision,
          state: nextState,
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      return { ok: false, statusCode: 502, error: 'Speichern an die WebApp fehlgeschlagen (Verbindung unterbrochen).' };
    }

    let payload = null;
    try {
      payload = await putResponse.json();
    } catch {
      payload = null;
    }

    if (putResponse.status === 409) {
      if (payload && Number.isInteger(payload.revision) && payload.state) {
        current = { ok: true, revision: payload.revision, state: payload.state };
      } else {
        current = null;
      }
      continue;
    }

    if (!putResponse.ok) {
      return {
        ok: false,
        statusCode: putResponse.status,
        error: payload?.error || `WebApp lehnte die Aktualisierung ab (HTTP ${putResponse.status}).`,
      };
    }

    return {
      ok: true,
      revision: payload?.revision ?? current.revision + 1,
      state: payload?.state ?? nextState,
      mutation,
    };
  }

  return {
    ok: false,
    statusCode: 409,
    error: 'Speicherkonflikt in der WebApp — bitte noch einmal versuchen.',
  };
}

export async function syncStartLobbyMatch(
  webappUrl,
  lobbyId,
  actorTeamId = '',
  { fetchImpl = globalThis.fetch, now = () => new Date().toISOString(), maxRetries = 4, timeoutMs = 4000 } = {},
) {
  if (!lobbyId || typeof lobbyId !== 'string') {
    return { ok: false, statusCode: 400, error: 'Ungültige Lobby-ID.' };
  }
  const res = await mutateWebappStateWithRetry(
    webappUrl,
    (state) => {
      const lobby = getLobbyList(state.league).find((l) => l.id === lobbyId);
      if (!lobby) return { league: state.league, error: 'Online-Lobby nicht gefunden.' };
      const actor = actorTeamId || lobby.hostTeamId || lobby.homeTeamId;
      return startLobbyMatch(state.league, lobby.id, actor, { now: now() });
    },
    { fetchImpl, maxRetries, timeoutMs },
  );
  if (!res.ok) return res;
  return {
    ok: true,
    lobby: res.mutation.lobby,
    state: res.state,
    revision: res.revision,
  };
}

function resolveSubmitManagerTeamId(lobby, managerTeamId, deepLink) {
  if (typeof managerTeamId === 'string' && managerTeamId.trim()) {
    return managerTeamId.trim();
  }
  if (deepLink && lobby) {
    const matchesLobby = (deepLink.lobbyId && deepLink.lobbyId === lobby.id)
      || (deepLink.code && normalizeLobbyCode(deepLink.code) === normalizeLobbyCode(lobby.code));
    if (matchesLobby) {
      if (deepLink.role === 'host') {
        return lobby.hostTeamId || (lobby.hostSide === 'away' ? lobby.awayTeamId : lobby.homeTeamId);
      }
      if (deepLink.role === 'guest') {
        return lobby.hostSide === 'away' ? lobby.homeTeamId : lobby.awayTeamId;
      }
    }
  }
  return lobby?.hostTeamId || lobby?.homeTeamId || '';
}

function resolveConfirmActor(league, lobby, submitActorTeamId) {
  const confirmedBy = lobby?.resultProposal?.confirmedBy || {};
  if (confirmedBy.home && !confirmedBy.away) {
    return lobby.guestControllers?.away || lobby.awayTeamId || submitActorTeamId;
  }
  if (confirmedBy.away && !confirmedBy.home) {
    return lobby.guestControllers?.home || lobby.homeTeamId || submitActorTeamId;
  }
  const leagueHostTeam = (league?.teams || []).find((t) => t?.id && isLeagueHost(league, t.id));
  if (leagueHostTeam?.id) return leagueHostTeam.id;
  return lobby?.hostTeamId || lobby?.homeTeamId || submitActorTeamId;
}

export async function syncSubmitLobbyResult(
  webappUrl,
  {
    lobbyId,
    homeScore,
    awayScore,
    scorersNote = '',
    managerTeamId = '',
    deepLink = null,
    autoFinalize = true,
  } = {},
  { fetchImpl = globalThis.fetch, now = () => new Date().toISOString(), maxRetries = 4, timeoutMs = 4000 } = {},
) {
  if (!lobbyId || typeof lobbyId !== 'string') {
    return { ok: false, statusCode: 400, error: 'Bitte wähle eine aktive Lobby aus.' };
  }
  if (
    homeScore === '' || homeScore === null || homeScore === undefined
    || awayScore === '' || awayScore === null || awayScore === undefined
  ) {
    return { ok: false, statusCode: 400, error: 'Bitte gültige Tore zwischen 0 und 99 eintragen.' };
  }
  const h = Number(homeScore);
  const a = Number(awayScore);
  if (!Number.isInteger(h) || !Number.isInteger(a) || h < 0 || h > 99 || a < 0 || a > 99) {
    return { ok: false, statusCode: 400, error: 'Bitte gültige Tore zwischen 0 und 99 eintragen.' };
  }

  const res = await mutateWebappStateWithRetry(
    webappUrl,
    (state) => {
      const lobbies = getLobbyList(state.league);
      const normCode = normalizeLobbyCode(lobbyId);
      const lobby = lobbies.find((l) => l.id === lobbyId)
        || (normCode ? lobbies.find((l) => normalizeLobbyCode(l.code) === normCode) : null);
      if (!lobby) return { league: state.league, error: 'Online-Lobby nicht gefunden.' };
      const effectiveTeamId = resolveSubmitManagerTeamId(lobby, managerTeamId, deepLink);
      const ts = now();
      const step1 = submitLobbyResult(state.league, lobby.id, effectiveTeamId, {
        homeScore: h,
        awayScore: a,
        scorersNote: String(scorersNote || '').trim().slice(0, 240),
        now: ts,
      });
      if (step1?.error || step1.finalized || !autoFinalize) {
        return step1;
      }

      const confirmActor = resolveConfirmActor(step1.league, step1.lobby, effectiveTeamId);
      let step2 = confirmLobbyResult(step1.league, step1.lobby.id, confirmActor, { now: ts });
      if (step2?.error) {
        const leagueHostTeam = (step1.league?.teams || []).find((t) => t?.id && isLeagueHost(step1.league, t.id));
        if (leagueHostTeam?.id && leagueHostTeam.id !== confirmActor) {
          step2 = confirmLobbyResult(step1.league, step1.lobby.id, leagueHostTeam.id, { now: ts });
        }
      }
      if (step2?.error) {
        return step1;
      }
      return {
        league: step2.league,
        lobby: step2.lobby,
        finalized: true,
        fixture: step2.fixture || null,
      };
    },
    { fetchImpl, maxRetries, timeoutMs },
  );

  if (!res.ok) return res;
  return {
    ok: true,
    finalized: Boolean(res.mutation.finalized),
    lobby: res.mutation.lobby,
    fixture: res.mutation.fixture || null,
    state: res.state,
    revision: res.revision,
  };
}
