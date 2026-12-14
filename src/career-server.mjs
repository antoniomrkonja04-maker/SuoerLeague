import http from 'node:http';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSharedStateStore } from './shared-state.mjs';
import { createResultsAutosaveStore } from './results-autosave.mjs';
import { buildFifa16ModPackage } from './fifa16-export-core.mjs';
import { respondToFaceToFaceConsent } from './face2face-core.mjs';
import {
  clearClubCustomCrest,
  setClubCustomCrest,
} from './club-crests.mjs';
import { createOnlineTunnelManager } from './online-tunnel.mjs';
import {
  createAuthStore,
  extractAuthToken,
  generateInviteCode,
  safeCompareStrings,
} from './auth-store.mjs';
import {
  computeLeagueFifa16Fingerprint,
  DEFAULT_BACKUP_DIR,
  DEFAULT_FIFA16_DIR,
  DEFAULT_HASH_PATH,
  readLastSyncedFifa16Hash,
} from '../fifa16-broadcast-mod/scripts/sync-fifa16-db.mjs';
import {
  forceThroughNextHumanMatchday,
  handleInboxAction,
  isLeagueAdmin,
  processNextDaySync,
  processThroughNextMatchdaySync,
  queuePendingAction,
  setPlayerReadyState,
} from './multiplayer-sync-core.mjs';
import {
  CAREER_PHASES,
  advanceToSettings,
  advanceToTeamSelect,
  claimTeamInCareer,
  createCareerInLobby,
  inferCareerPhase,
  registerParticipantInLobby,
  startPreseasonAcquisition,
  updateCareerSettings,
} from './career-phase-core.mjs';
import {
  evaluatePreseasonBiddingDay,
  finishPreseasonBiddingToSeason,
  submitPreseasonBid,
  togglePreseasonReady,
  withdrawPreseasonBid,
} from './bidding-core.mjs';
import { normalizeLeagueConfig } from './league-core.mjs';
import { seedTeams } from './teams.mjs';

const CAREER_SERVER_STARTED_AT = new Date().toISOString();

const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mime = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf',
  '.wav': 'audio/wav', '.mp4': 'video/mp4', '.json': 'application/json; charset=utf-8',
};
export const MAX_BODY_BYTES = 32 * 1024 * 1024;
const PRESENCE_TTL_MS = 15_000;
const DEFAULT_AUTO_TIMER_INTERVAL_MS = 10_000;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function classifyInterfaceAddress(interfaceName = '', address = '') {
  const lower = String(interfaceName || '').toLowerCase();
  const ip = String(address || '').trim();
  if (/^169\.254\./.test(ip)) return { kind: 'Link-Local', priority: 90 };
  if (/(tailscale|zerotier|radmin|hamachi|wireguard|nordlynx|tun|tap|vpn)/i.test(lower)) {
    return { kind: 'VPN / Tunnel', priority: 10 };
  }
  if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(ip) || /^26\./.test(ip) || /^25\./.test(ip)) {
    return { kind: 'VPN / Tunnel', priority: 12 };
  }
  if (/(vethernet|wsl|docker|hyper-v|vmware|virtualbox|vboxnet|loopback)/i.test(lower)) {
    return { kind: 'Virtuell', priority: 80 };
  }
  if (/(wi-fi|wifi|wlan|ethernet|lan|en0|eth0)/i.test(lower)) {
    return { kind: 'LAN / WLAN', priority: 20 };
  }
  return { kind: 'LAN', priority: 30 };
}

export function sanitizeRoomCode(rawCode = '') {
  const cleaned = String(rawCode ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return cleaned || 'SUPER-LEAGUE-26';
}

export function collectNetworkInfo({
  port = 3000,
  host = '0.0.0.0',
  roomCode = 'SUPER-LEAGUE-26',
  onlineManagerIds = [],
  interfaces = null,
} = {}) {
  const safePort = Number.isInteger(Number(port)) && Number(port) > 0 ? Number(port) : 3000;
  const safeRoomCode = sanitizeRoomCode(roomCode);
  const rawIfaces = interfaces || os.networkInterfaces();
  const seenIps = new Set();
  const addresses = [];

  for (const [ifaceName, entries] of Object.entries(rawIfaces || {})) {
    for (const entry of entries || []) {
      if (!entry || entry.internal) continue;
      const isIpv4 = entry.family === 'IPv4' || entry.family === 4;
      if (!isIpv4 || !entry.address || seenIps.has(entry.address)) continue;
      seenIps.add(entry.address);
      const { kind, priority } = classifyInterfaceAddress(ifaceName, entry.address);
      const baseUrl = `http://${entry.address}:${safePort}`;
      const joinUrl = `${baseUrl}/?join=${encodeURIComponent(safeRoomCode)}`;
      addresses.push({
        interfaceName: ifaceName,
        address: entry.address,
        kind,
        priority,
        baseUrl,
        joinUrl,
      });
    }
  }

  addresses.sort((a, b) => a.priority - b.priority || a.address.localeCompare(b.address));

  const localUrl = `http://localhost:${safePort}`;
  const localJoinUrl = `${localUrl}/?join=${encodeURIComponent(safeRoomCode)}`;
  const primary = addresses[0] || null;
  const lanReady = host === '0.0.0.0' || host === '::' || (host !== '127.0.0.1' && host !== 'localhost');

  return {
    port: safePort,
    host: String(host || '0.0.0.0'),
    lanReady,
    roomCode: safeRoomCode,
    onlineManagerIds: Array.isArray(onlineManagerIds) ? [...onlineManagerIds] : [],
    onlineCount: Array.isArray(onlineManagerIds) ? onlineManagerIds.length : 0,
    localUrl,
    localJoinUrl,
    primaryBaseUrl: primary ? primary.baseUrl : localUrl,
    primaryJoinUrl: primary ? primary.joinUrl : localJoinUrl,
    addresses: addresses.map(({ priority: _p, ...rest }) => rest),
  };
}

export function applyClubBrandingToLeague(league, payload = {}) {
  if (!league || typeof league !== 'object' || !Array.isArray(league.teams)) {
    return { error: 'Keine aktive Liga gefunden.' };
  }
  const teamId = typeof payload.teamId === 'string' ? payload.teamId.trim() : '';
  if (!teamId) {
    return { error: 'teamId ist erforderlich.' };
  }
  const existingTeam = league.teams.find((t) => t && t.id === teamId);
  if (!existingTeam) {
    return { error: `Verein ${teamId} wurde in der aktiven Liga nicht gefunden.` };
  }

  let nextLeague = structuredClone(league);

  const crestInput = payload.customCrestUrl ?? payload.customCrestDataUrl;
  if (payload.clearCrest === true) {
    const cleared = clearClubCustomCrest(nextLeague, teamId);
    if (!cleared.ok) return { error: 'Vereinswappen konnte nicht zurückgesetzt werden.' };
    nextLeague = cleared.league;
  } else if (typeof crestInput === 'string' && crestInput.trim()) {
    const applied = setClubCustomCrest(nextLeague, teamId, crestInput);
    if (applied.error) return { error: applied.error };
    nextLeague = applied.league;
  }

  const team = nextLeague.teams.find((t) => t && t.id === teamId);
  if (!team) {
    return { error: `Verein ${teamId} konnte nicht aktualisiert werden.` };
  }

  let renamedTo = '';
  if (payload.name !== undefined) {
    const cleanName = String(payload.name ?? '').trim();
    if (cleanName.length < 2 || cleanName.length > 45) {
      return { error: 'Vereinsname muss zwischen 2 und 45 Zeichen lang sein.' };
    }
    if (cleanName !== team.name) {
      team.name = cleanName;
      renamedTo = cleanName;
    }
  }

  const rawCode = payload.shortName !== undefined ? payload.shortName : payload.code;
  if (rawCode !== undefined) {
    const cleanCode = String(rawCode ?? '').trim().toUpperCase();
    if (cleanCode) {
      if (!/^[A-Z0-9]{2,5}$/.test(cleanCode)) {
        return { error: 'Vereinskürzel darf nur 2–5 Buchstaben oder Ziffern enthalten.' };
      }
      team.code = cleanCode;
      team.shortName = cleanCode;
    }
  }

  if (payload.primaryColor !== undefined) {
    const c = String(payload.primaryColor ?? '').trim();
    if (c) {
      if (!HEX_COLOR_RE.test(c)) {
        return { error: 'Primärfarbe muss ein gültiger Hex-Farbcode sein (z. B. #E8FF00).' };
      }
      team.primaryColor = c.toUpperCase();
    }
  }

  if (payload.secondaryColor !== undefined) {
    const c = String(payload.secondaryColor ?? '').trim();
    if (c) {
      if (!HEX_COLOR_RE.test(c)) {
        return { error: 'Sekundärfarbe muss ein gültiger Hex-Farbcode sein (z. B. #0A1633).' };
      }
      team.secondaryColor = c.toUpperCase();
    }
  }

  if (renamedTo) {
    if (Array.isArray(nextLeague.draft?.picks)) {
      for (const pick of nextLeague.draft.picks) {
        if (pick && pick.teamId === teamId) pick.teamName = renamedTo;
      }
    }
    if (Array.isArray(nextLeague.matchLobbies)) {
      for (const lobby of nextLeague.matchLobbies) {
        if (!lobby) continue;
        if (lobby.homeTeamId === teamId) lobby.homeTeamName = renamedTo;
        if (lobby.awayTeamId === teamId) lobby.awayTeamName = renamedTo;
      }
    }
  }

  return { ok: true, league: nextLeague, team };
}

function sendJson(response, status, body, extraHeaders = {}) {
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    ...extraHeaders,
  });
  response.end(JSON.stringify(body));
}

function buildSessionCookie(token, request, { clear = false } = {}) {
  const isHttps = String(request.headers['x-forwarded-proto'] || '').toLowerCase() === 'https';
  const securePart = isHttps ? '; Secure' : '';
  if (clear) {
    return `sl_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${securePart}`;
  }
  return `sl_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000${securePart}`;
}

async function readJson(request) {
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw Object.assign(new Error('Request body too large.'), { status: 413 });
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw Object.assign(new Error('Invalid JSON body.'), { status: 400 }); }
}

function isLocalHostRequest(request) {
  if (request.headers['cf-connecting-ip'] || request.headers['x-forwarded-for'] || request.headers['x-real-ip']) {
    return false;
  }
  const remote = String(request.socket?.remoteAddress || '').toLowerCase();
  return remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1' || remote === '';
}

function getClaimedTeamForAccount(teams, account) {
  if (!account || !Array.isArray(teams)) return null;
  return teams.find((t) => t && t.ownerAccountId === account.id) || null;
}

function countHumanTeams(teams) {
  if (!Array.isArray(teams)) return 0;
  return teams.filter((t) => t && (t.managerType === 'human' || Boolean(t.ownerAccountId))).length;
}

function countFreeTeams(teams) {
  if (!Array.isArray(teams)) return 0;
  return teams.filter((t) => t && !t.ownerAccountId && t.managerType !== 'human').length;
}

function isTeamTakenForAccount(team, account, league, accounts = []) {
  if (!team) return { taken: true, isMine: false, ownerLabel: 'unbekannt' };
  if (team.ownerAccountId) {
    if (account && team.ownerAccountId === account.id) {
      return { taken: false, isMine: true, ownerLabel: account.username };
    }
    return {
      taken: true,
      isMine: false,
      ownerLabel: `@${team.ownerUsername || team.managerName || 'einem anderen Manager'}`,
    };
  }
  const otherAccount = (accounts || []).find(
    (a) => a && a.teamId === team.id && (!account || a.id !== account.id),
  );
  if (otherAccount) {
    return {
      taken: true,
      isMine: false,
      ownerLabel: `@${otherAccount.username}`,
    };
  }
  if (team.managerType === 'human') {
    if (!account) {
      return {
        taken: true,
        isMine: false,
        ownerLabel: team.managerName || 'einem anderen Manager',
      };
    }
    const mgrLower = String(team.managerName || '').trim().toLowerCase();
    const userLower = String(account.username || '').trim().toLowerCase();
    const adminLower = String(league?.adminName || '').trim().toLowerCase();
    const isAdminSlot = team.isAdmin === true
      || mgrLower === 'admin'
      || (Boolean(adminLower) && mgrLower === adminLower);
    if (isAdminSlot) {
      if (account.role === 'host') {
        return { taken: false, isMine: false, claimableSlot: true };
      }
      return {
        taken: true,
        isMine: false,
        ownerLabel: team.managerName || 'dem Liga-Host',
      };
    }
    if (mgrLower && mgrLower === userLower) {
      return { taken: false, isMine: false, claimableSlot: true };
    }
    return {
      taken: true,
      isMine: false,
      ownerLabel: team.managerName || 'einem anderen Manager',
    };
  }
  return { taken: false, isMine: false };
}

function isSameLeagueInstance(prevLeague, nextLeague) {
  if (!prevLeague || !nextLeague || typeof prevLeague !== 'object' || typeof nextLeague !== 'object') {
    return false;
  }
  if (prevLeague.id && nextLeague.id) {
    return prevLeague.id === nextLeague.id;
  }
  if (prevLeague.createdAt && nextLeague.createdAt) {
    return prevLeague.createdAt === nextLeague.createdAt;
  }
  const prevPicks = Array.isArray(prevLeague.draft?.picks) ? prevLeague.draft.picks.length : 0;
  const nextPicks = Array.isArray(nextLeague.draft?.picks) ? nextLeague.draft.picks.length : 0;
  if (prevPicks > 0 && nextPicks === 0) return false;
  const prevTeamIds = Array.isArray(prevLeague.teams) ? prevLeague.teams.map((t) => t?.id).filter(Boolean) : [];
  const nextTeamIds = Array.isArray(nextLeague.teams) ? nextLeague.teams.map((t) => t?.id).filter(Boolean) : [];
  if (prevTeamIds.length !== nextTeamIds.length) return false;
  return prevLeague.name === nextLeague.name && prevLeague.season === nextLeague.season;
}

function preserveTeamOwnershipOnSameLeague(prevLeague, nextState, { allowOwnerReassign = false } = {}) {
  const nextLeague = nextState?.league;
  if (!isSameLeagueInstance(prevLeague, nextLeague)) return nextState;
  const prevTeams = Array.isArray(prevLeague.teams) ? prevLeague.teams : [];
  const nextTeams = Array.isArray(nextLeague.teams) ? nextLeague.teams : [];
  const prevById = new Map(prevTeams.filter((t) => t && t.id).map((t) => [t.id, t]));
  let mutated = false;
  const patchedTeams = nextTeams.map((team) => {
    if (!team || !team.id) return team;
    const prevTeam = prevById.get(team.id);
    if (!prevTeam?.ownerAccountId) return team;
    if (!team.ownerAccountId || (!allowOwnerReassign && team.ownerAccountId !== prevTeam.ownerAccountId)) {
      mutated = true;
      return {
        ...team,
        managerType: 'human',
        managerName: (!team.managerName || /^CPU\b/i.test(String(team.managerName)))
          ? (prevTeam.managerName || prevTeam.ownerUsername || team.managerName)
          : team.managerName,
        ownerAccountId: prevTeam.ownerAccountId,
        ownerUsername: prevTeam.ownerUsername || prevTeam.managerName || '',
        ...(prevTeam.isAdmin === true ? { isAdmin: true } : {}),
      };
    }
    return team;
  });
  if (!mutated) return nextState;
  return {
    ...nextState,
    league: {
      ...nextLeague,
      teams: patchedTeams,
    },
  };
}

function buildTunnelPublicPayload(tunnelStatus, roomCode = 'SUPER-LEAGUE-26', leagueName = 'Super League') {
  const safeRoom = sanitizeRoomCode(roomCode);
  const publicUrl = tunnelStatus?.publicUrl || '';
  const publicJoinUrl = publicUrl ? `${publicUrl}/?join=${encodeURIComponent(safeRoom)}` : '';
  const inviteMessage = publicJoinUrl
    ? `${leagueName || 'Super League'} Online-Lobby ist LIVE!\nBrowser beitreten: ${publicJoinUrl}\nDesktop Launcher Server-URL: ${publicUrl}\nRaumcode: ${safeRoom}`
    : '';
  return {
    ...tunnelStatus,
    publicJoinUrl,
    inviteMessage,
  };
}

export function createCareerServer({
  root = defaultRoot,
  statePath = path.join(root, 'runtime-data', 'shared-state.json'),
  resultsPath = path.join(path.dirname(statePath), 'results-autosave.json'),
  authPath = path.join(path.dirname(statePath), 'accounts.json'),
  now = Date.now,
  enableAutoTimer = true,
  autoTimerIntervalMs = DEFAULT_AUTO_TIMER_INTERVAL_MS,
  autoSyncFifa16 = null,
  tunnelManager = null,
} = {}) {
  const absoluteRoot = path.resolve(root);
  const tunnel = tunnelManager || createOnlineTunnelManager({ root: absoluteRoot });
  const authStore = createAuthStore({
    filePath: authPath,
    now,
  });
  const runtimePath = path.resolve(absoluteRoot, 'runtime-data');
  const defaultStatePath = path.resolve(defaultRoot, 'runtime-data', 'shared-state.json');
  const fifa16AutoSyncEnabled = autoSyncFifa16 !== null
    ? Boolean(autoSyncFifa16)
    : (path.resolve(statePath) === defaultStatePath && process.env.DISABLE_AUTO_FIFA16_SYNC !== '1');
  const syncScriptPath = path.resolve(absoluteRoot, 'fifa16-broadcast-mod', 'scripts', 'sync-fifa16-db.mjs');
  const fifa16SyncStatus = {
    enabled: fifa16AutoSyncEnabled,
    syncing: false,
    queued: false,
    lastSyncedHash: readLastSyncedFifa16Hash(DEFAULT_HASH_PATH),
    lastSyncedAt: null,
    lastError: null,
  };

  function resolveConfiguredFifa16Dir() {
    try {
      const cfgPath = path.resolve(absoluteRoot, 'launcher', 'config.json');
      if (existsSync(cfgPath)) {
        const cfg = JSON.parse(readFileSync(cfgPath, 'utf8'));
        if (typeof cfg?.exePath === 'string' && cfg.exePath.trim()) {
          const dir = path.dirname(path.resolve(cfg.exePath.trim()));
          if (existsSync(dir)) return dir;
        }
      }
    } catch { /* fallback to default */ }
    return DEFAULT_FIFA16_DIR;
  }

  function isFifa16ProcessRunning() {
    return new Promise((resolve) => {
      if (process.platform !== 'win32') return resolve(false);
      execFile('tasklist.exe', ['/FI', 'IMAGENAME eq fifa16.exe', '/NH'], { windowsHide: true, timeout: 3000 }, (err, stdout = '') => {
        if (err) return resolve(false);
        resolve(/fifa16\.exe/i.test(String(stdout)));
      });
    });
  }

  function triggerFifa16DbSync(nextState, { force = false } = {}) {
    if (!fifa16AutoSyncEnabled && !force) return { started: false, reason: 'disabled' };
    const league = nextState?.league;
    const picksCount = Array.isArray(league?.draft?.picks) ? league.draft.picks.length : 0;
    const teamsCount = Array.isArray(league?.teams) ? league.teams.length : 0;
    if (!league || teamsCount < 2 || picksCount < 300) {
      return { started: false, reason: 'draft-incomplete' };
    }
    const fifaDir = resolveConfiguredFifa16Dir();
    if (!existsSync(syncScriptPath) || !existsSync(path.join(DEFAULT_BACKUP_DIR, 'fifa_ng_db.db')) || !existsSync(fifaDir)) {
      return { started: false, reason: 'fifa16-not-configured' };
    }
    const nextHash = computeLeagueFifa16Fingerprint(nextState);
    const diskHash = readLastSyncedFifa16Hash(DEFAULT_HASH_PATH);
    if (diskHash) fifa16SyncStatus.lastSyncedHash = diskHash;
    if (!force && nextHash && nextHash === fifa16SyncStatus.lastSyncedHash) {
      return { started: false, reason: 'already-synced', hash: nextHash };
    }
    if (fifa16SyncStatus.syncing) {
      fifa16SyncStatus.queued = true;
      return { started: false, queued: true, reason: 'already-syncing', hash: nextHash };
    }

    fifa16SyncStatus.syncing = true;
    fifa16SyncStatus.queued = false;
    fifa16SyncStatus.lastError = null;

    (async () => {
      try {
        if (!force && await isFifa16ProcessRunning()) {
          fifa16SyncStatus.lastError = 'FIFA 16 läuft aktuell — Sync erfolgt beim nächsten Match-Start.';
          return;
        }
        const args = [syncScriptPath, '--state-file', path.resolve(statePath), '--fifa-dir', fifaDir];
        if (!force) args.push('--if-changed');
        await new Promise((resolve, reject) => {
          execFile(process.execPath, args, { cwd: absoluteRoot, windowsHide: true, timeout: 120_000, maxBuffer: 4 * 1024 * 1024 }, (err, _out, stderr) => {
            if (err) reject(new Error(String(stderr || err.message || 'FIFA 16 Sync fehlgeschlagen.').trim()));
            else resolve();
          });
        });
        fifa16SyncStatus.lastSyncedHash = readLastSyncedFifa16Hash(DEFAULT_HASH_PATH) || nextHash;
        fifa16SyncStatus.lastSyncedAt = new Date().toISOString();
        fifa16SyncStatus.lastError = null;
      } catch (err) {
        fifa16SyncStatus.lastError = err?.message || 'FIFA 16 DB-Sync fehlgeschlagen.';
      } finally {
        fifa16SyncStatus.syncing = false;
        if (fifa16SyncStatus.queued) {
          fifa16SyncStatus.queued = false;
          try {
            const latest = await readStateSafe();
            if (latest?.state) triggerFifa16DbSync(latest.state, { force: false });
          } catch { /* ignore */ }
        }
      }
    })();

    return { started: true, hash: nextHash };
  }

  const store = createSharedStateStore(statePath);
  const resultsStore = createResultsAutosaveStore(resultsPath);
  const presence = new Map();
  const sseClients = new Set();
  let syncQueue = Promise.resolve();

  function broadcastSseEvent(eventName, payload = {}) {
    if (!sseClients.size) return;
    const wire = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const clientRes of [...sseClients]) {
      try {
        if (clientRes.writableEnded || clientRes.destroyed) {
          sseClients.delete(clientRes);
          continue;
        }
        clientRes.write(wire);
      } catch {
        sseClients.delete(clientRes);
      }
    }
  }

  async function resolveRequestAuth(request) {
    const token = extractAuthToken(request);
    const isLocal = isLocalHostRequest(request);
    const account = token ? await authStore.getSessionAccount(token) : null;
    return { token, account, isLocal };
  }

  async function readStateSafe() {
    let lastError = null;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      try {
        return await store.read();
      } catch (error) {
        lastError = error;
        const code = error?.code || '';
        const isTransient = code === 'ENOENT' || code === 'EPERM' || code === 'EBUSY' || code === 'EACCES' || error instanceof SyntaxError;
        if (!isTransient || attempt === 3) throw error;
        await new Promise((resolve) => setTimeout(resolve, 15 * (attempt + 1)));
      }
    }
    throw lastError;
  }

  function activePresence() {
    const threshold = now() - PRESENCE_TTL_MS;
    const managerIds = new Set();
    for (const [sessionId, value] of presence) {
      if (value.seenAt < threshold) presence.delete(sessionId);
      else managerIds.add(value.managerId);
    }
    return [...managerIds];
  }

  async function runAtomicLeagueMutation(mutator) {
    const operation = syncQueue.then(async () => {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const current = await readStateSafe();
        if (!current?.state?.league || typeof current.state.league !== 'object') {
          return { status: 404, body: { error: 'Keine aktive gespeicherte Liga gefunden.' } };
        }
        const playerPool = Array.isArray(current.state.players) ? current.state.players : [];
        const outcome = await mutator(current.state, { revision: current.revision, playerPool });
        if (outcome.skip) {
          return { status: outcome.status ?? 200, body: outcome.body ?? { skipped: true } };
        }
        if (outcome.error) {
          return {
            status: outcome.status ?? (outcome.locked ? 423 : outcome.unauthorized ? 403 : 400),
            body: outcome.body ?? {
              error: outcome.error,
              ...(outcome.locked ? { locked: true } : {}),
              ...(outcome.unauthorized ? { unauthorized: true } : {}),
            },
          };
        }

        const written = await store.write(outcome.nextState, current.revision);
        if (written.conflict) {
          if (attempt === 0) continue;
          return { status: 409, body: { error: 'revision_conflict', ...written.current } };
        }

        let autosaveMeta = {};
        if (outcome.syncResultsAutosave) {
          try {
            const autosave = await resultsStore.syncFromState(outcome.nextState, written.revision);
            autosaveMeta = {
              resultsAutosavedAt: autosave.snapshot.savedAt,
              resultsCount: autosave.snapshot.summary.totalResults,
            };
          } catch {
            // Do not block primary state persistence if secondary results snapshot fails
          }
        }

        if (outcome.reconcileAccounts) {
          await authStore.reconcileTeamsWithLeague(written.state?.league || null);
        }

        if (outcome.syncResultsAutosave || outcome.syncFifa16Db) {
          triggerFifa16DbSync(written.state);
        }

        broadcastSseEvent('state', {
          revision: written.revision,
          reason: outcome.eventReason || 'mutation',
          timestamp: now(),
        });

        return {
          status: outcome.status ?? 200,
          body: {
            revision: written.revision,
            state: written.state,
            ...autosaveMeta,
            ...(outcome.extra ?? {}),
          },
        };
      }
      return { status: 409, body: { error: 'revision_conflict' } };
    });

    syncQueue = operation.catch(() => {});
    return operation;
  }

  async function checkAutoTimer() {
    let current;
    try {
      current = await readStateSafe();
    } catch {
      return { triggered: false };
    }
    const league = current?.state?.league;
    if (!league) {
      return { triggered: false };
    }

    if (league.careerPhase === CAREER_PHASES.PRESEASON_BIDDING) {
      const pb = league.preseasonBidding;
      if (!pb || pb.completed || !Number.isFinite(Number(pb.phaseEndTime))) {
        return { triggered: false };
      }
      if (now() < Number(pb.phaseEndTime)) {
        return { triggered: false };
      }
      const res = await runAtomicLeagueMutation((state, { playerPool }) => {
        const latest = state?.league;
        const latestPb = latest?.preseasonBidding;
        if (
          !latest
          || latest.careerPhase !== CAREER_PHASES.PRESEASON_BIDDING
          || !latestPb
          || latestPb.completed
          || !Number.isFinite(Number(latestPb.phaseEndTime))
          || now() < Number(latestPb.phaseEndTime)
        ) {
          return { skip: true, body: { triggered: false } };
        }
        const evalRes = evaluatePreseasonBiddingDay(latest, {
          playerPool,
          now: now(),
          triggeredBy: 'TIMER',
        });
        if (!evalRes.ok) {
          return { error: evalRes.error };
        }
        return {
          nextState: { ...state, league: evalRes.league },
          syncResultsAutosave: false,
          eventReason: 'bidding_day_timer',
          extra: {
            triggered: true,
            bidding: {
              evaluated: true,
              triggeredBy: 'TIMER',
              recap: evalRes.recap,
            },
          },
        };
      });
      return { triggered: Boolean(res?.body?.triggered), response: res };
    }

    const gs = league.gameSession;
    if (!gs || gs.isSimulating || !Number.isFinite(Number(gs.phaseEndTime))) {
      return { triggered: false };
    }
    if (now() < Number(gs.phaseEndTime)) {
      return { triggered: false };
    }

    const res = await runAtomicLeagueMutation((state, { playerPool }) => {
      const latestGs = state?.league?.gameSession;
      if (!latestGs || latestGs.isSimulating || !Number.isFinite(Number(latestGs.phaseEndTime)) || now() < Number(latestGs.phaseEndTime)) {
        return { skip: true, body: { triggered: false } };
      }
      const syncRes = processNextDaySync(state.league, {
        triggeredBy: 'TIMER',
        playerPool,
        now: now(),
      });
      if (syncRes.error) {
        return { error: syncRes.error, locked: syncRes.locked };
      }
      return {
        nextState: { ...state, league: syncRes.league },
        syncResultsAutosave: true,
        extra: {
          triggered: true,
          sync: {
            synced: true,
            triggeredBy: 'TIMER',
            summary: syncRes.summary,
            dailyRecap: syncRes.dailyRecap,
          },
        },
      };
    });
    return { triggered: Boolean(res?.body?.triggered), response: res };
  }

  const server = http.createServer(async (request, response) => {
    let pathname;
    try { pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname); }
    catch { response.writeHead(400).end('Bad request'); return; }

    if (pathname === '/api/events' && request.method === 'GET') {
      try {
        const current = await readStateSafe();
        response.writeHead(200, {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-store',
          connection: 'keep-alive',
          'x-accel-buffering': 'no',
        });
        response.write(`event: connected\ndata: ${JSON.stringify({ revision: current?.revision || 0, onlineManagerIds: activePresence(), timestamp: now() })}\n\n`);
        sseClients.add(response);
        const ping = setInterval(() => {
          if (response.writableEnded || response.destroyed) {
            clearInterval(ping);
            sseClients.delete(response);
            return;
          }
          try { response.write(': ping\n\n'); }
          catch { clearInterval(ping); sseClients.delete(response); }
        }, 25_000);
        ping.unref?.();
        request.on('close', () => {
          clearInterval(ping);
          sseClients.delete(response);
        });
        return;
      } catch {
        return sendJson(response, 500, { error: 'Event-Stream konnte nicht gestartet werden.' });
      }
    }

    if (pathname === '/api/version' && request.method === 'GET') {
      return sendJson(response, 200, {
        ok: true,
        startedAt: CAREER_SERVER_STARTED_AT,
        node: process.version,
        platform: process.platform,
      });
    }
    if (pathname === '/api/state' && request.method === 'GET') {
      try { return sendJson(response, 200, await readStateSafe()); }
      catch { return sendJson(response, 500, { error: 'Shared state could not be read.' }); }
    }
    if (pathname === '/api/state' && request.method === 'PUT') {
      try {
        const body = await readJson(request);
        if (!Number.isInteger(body.expectedRevision) || body.expectedRevision < 0 || !body.state || typeof body.state !== 'object' || Array.isArray(body.state)) {
          return sendJson(response, 400, { error: 'Expected a state object and nonnegative expectedRevision.' });
        }
        const [{ account: sessionAccount, isLocal }, currentBefore] = await Promise.all([
          resolveRequestAuth(request),
          readStateSafe(),
        ]);
        const prevLeague = currentBefore?.state?.league || null;
        const incomingLeague = body.state?.league || null;
        const leagueChanged = Boolean(
          (!prevLeague && incomingLeague)
          || (prevLeague && !incomingLeague)
          || (prevLeague && incomingLeague && !isSameLeagueInstance(prevLeague, incomingLeague)),
        );
        const isResetOrReplace = Boolean(prevLeague && (!incomingLeague || !isSameLeagueInstance(prevLeague, incomingLeague)));
        if (isResetOrReplace) {
          if (sessionAccount && sessionAccount.role !== 'host') {
            return sendJson(response, 403, { error: 'Nur der Liga-Host darf eine neue Liga erstellen oder zurücksetzen.', unauthorized: true });
          }
          if (!sessionAccount && !isLocal) {
            const authSummary = await authStore.getSummary();
            if (authSummary.hasAnyAccounts) {
              return sendJson(response, 403, { error: 'Nur der Liga-Host darf eine neue Liga erstellen oder zurücksetzen.', unauthorized: true });
            }
          }
        }

        const allowOwnerReassign = Boolean(isLocal || sessionAccount?.role === 'host');
        const safeState = (prevLeague && incomingLeague)
          ? preserveTeamOwnershipOnSameLeague(prevLeague, body.state, { allowOwnerReassign })
          : body.state;

        const seasonChanged = Boolean(prevLeague && incomingLeague && prevLeague.season !== incomingLeague.season);
        const result = await store.write(safeState, body.expectedRevision);
        if (result.conflict) {
          return sendJson(response, 409, { error: 'revision_conflict', ...result.current });
        }
        if (leagueChanged || seasonChanged) {
          await authStore.reconcileTeamsWithLeague(result.state?.league || null);
        }
        let autosaveMeta = {};
        try {
          const autosave = await resultsStore.syncFromState(result.state, result.revision);
          autosaveMeta = {
            resultsAutosavedAt: autosave.snapshot.savedAt,
            resultsCount: autosave.snapshot.summary.totalResults,
          };
        } catch {
          // Do not block primary state persistence if secondary results snapshot fails
        }
        triggerFifa16DbSync(result.state);
        broadcastSseEvent('state', { revision: result.revision, reason: 'state_put', timestamp: now() });
        return sendJson(response, 200, { ...result, ...autosaveMeta });
      } catch (error) {
        return sendJson(response, error.status ?? 500, { error: error.status ? error.message : 'Shared state could not be written.' });
      }
    }

    if (pathname === '/api/sync/ready' && request.method === 'POST') {
      try {
        const body = await readJson(request);
        const { account, isLocal } = await resolveRequestAuth(request);
        const teamId = typeof body.teamId === 'string' ? body.teamId.trim() : '';
        if (!teamId) {
          return sendJson(response, 400, { error: 'teamId ist erforderlich.' });
        }
        if (!account && !isLocal) {
          const authSummary = await authStore.getSummary();
          if (authSummary.hasAnyAccounts) {
            return sendJson(response, 401, { error: 'Bitte melde dich zuerst an.', unauthorized: true });
          }
        }
        const isReady = body.ready !== false;
        const result = await runAtomicLeagueMutation((state, { playerPool }) => {
          if (account && account.role !== 'host') {
            const owned = getClaimedTeamForAccount(state.league.teams, account);
            if (!owned || owned.id !== teamId) {
              return {
                error: 'Du kannst nur den Bereit-Status deines eigenen Vereins ändern.',
                unauthorized: true,
                status: 403,
              };
            }
          }
          const res = setPlayerReadyState(state.league, teamId, isReady, {
            now: now(),
            autoSyncIfAllReady: true,
            playerPool,
          });
          if (res.error) {
            return { error: res.error, locked: res.locked };
          }
          return {
            nextState: { ...state, league: res.league },
            syncResultsAutosave: Boolean(res.synced),
            eventReason: res.synced ? 'sync_all_ready' : 'ready_toggle',
            extra: {
              sync: {
                readyCount: res.readyCount,
                totalHumans: res.totalHumans,
                allReady: res.allReady,
                synced: res.synced,
                summary: res.syncResult?.summary || null,
                dailyRecap: res.syncResult?.dailyRecap || null,
                completedTransfers: res.syncResult?.completedTransfers || [],
                simulatedMatches: res.syncResult?.simulatedMatches || [],
                moraleAlerts: res.syncResult?.moraleAlerts || [],
              },
            },
          };
        });
        return sendJson(response, result.status, result.body);
      } catch (error) {
        return sendJson(response, error.status ?? 500, { error: error.status ? error.message : 'Bereit-Status konnte nicht aktualisiert werden.' });
      }
    }

    if (pathname === '/api/sync/force-day' && request.method === 'POST') {
      try {
        const body = await readJson(request);
        const { account, isLocal } = await resolveRequestAuth(request);
        if (account && account.role !== 'host') {
          return sendJson(response, 403, { error: 'Nur der Liga-Host darf den Tag sofort simulieren.', unauthorized: true });
        }
        if (!account && !isLocal) {
          return sendJson(response, 403, { error: 'Nur der Liga-Host darf den Tag sofort simulieren.', unauthorized: true });
        }
        const actorTeamId = typeof body.actorTeamId === 'string' ? body.actorTeamId.trim() : '';
        if (!actorTeamId) {
          return sendJson(response, 403, { error: 'Nur ein Liga-Admin darf den Tag sofort simulieren.', unauthorized: true });
        }
        const result = await runAtomicLeagueMutation((state, { playerPool }) => {
          if (!isLeagueAdmin(state.league, actorTeamId)) {
            return {
              error: 'Nur ein Liga-Admin darf den Tag sofort simulieren.',
              unauthorized: true,
              status: 403,
            };
          }
          const res = processNextDaySync(state.league, {
            triggeredBy: 'ADMIN_FORCE',
            actorTeamId,
            playerPool,
            now: now(),
          });
          if (res.error) {
            return {
              error: res.error,
              unauthorized: res.unauthorized,
              locked: res.locked,
            };
          }
          return {
            nextState: { ...state, league: res.league },
            syncResultsAutosave: true,
            eventReason: 'sync_force_day',
            extra: {
              sync: {
                synced: true,
                triggeredBy: 'ADMIN_FORCE',
                summary: res.summary,
                dailyRecap: res.dailyRecap,
                completedTransfers: res.completedTransfers,
                simulatedMatches: res.simulatedMatches,
                moraleAlerts: res.moraleAlerts,
              },
            },
          };
        });
        return sendJson(response, result.status, result.body);
      } catch (error) {
        return sendJson(response, error.status ?? 500, { error: error.status ? error.message : 'Admin-Tagessimulation fehlgeschlagen.' });
      }
    }

    if (pathname === '/api/sync/force-through-next-matchday' && request.method === 'POST') {
      try {
        const body = await readJson(request);
        const { account, isLocal } = await resolveRequestAuth(request);
        if (account && account.role !== 'host') {
          return sendJson(response, 403, { error: 'Nur der Liga-Host darf bis zum nächsten Spieltag simulieren.', unauthorized: true });
        }
        if (!account && !isLocal) {
          return sendJson(response, 403, { error: 'Nur der Liga-Host darf bis zum nächsten Spieltag simulieren.', unauthorized: true });
        }
        const actorTeamId = typeof body.actorTeamId === 'string' ? body.actorTeamId.trim() : '';
        if (!actorTeamId) {
          return sendJson(response, 403, { error: 'Nur der Liga-Admin darf bis zum nächsten Spieltag simulieren.', unauthorized: true });
        }
        const result = await runAtomicLeagueMutation((state, { playerPool, revision }) => {
          if (!isLeagueAdmin(state.league, actorTeamId)) {
            return {
              error: 'Nur der Liga-Admin darf bis zum nächsten Spieltag simulieren.',
              unauthorized: true,
              status: 403,
            };
          }
          const res = processThroughNextMatchdaySync(state.league, {
            actorTeamId,
            playerPool,
            now: now(),
          });
          if (res.error) {
            return {
              error: res.error,
              unauthorized: res.unauthorized,
              locked: res.locked,
            };
          }

          const sync = {
            synced: Number(res.summary?.daysAdvanced) > 0,
            triggeredBy: 'ADMIN_FORCE',
            ...res.summary,
          };
          if (!sync.synced) {
            return {
              skip: true,
              body: { sync, state, revision },
            };
          }
          return {
            nextState: { ...state, league: res.league },
            syncResultsAutosave: true,
            eventReason: 'sync_next_matchday',
            extra: { sync },
          };
        });
        return sendJson(response, result.status, result.body);
      } catch (error) {
        return sendJson(response, error.status ?? 500, { error: error.status ? error.message : 'Admin-Vorlauf bis zum nächsten Spieltag fehlgeschlagen.' });
      }
    }

    if (pathname === '/api/sync/force-through-next-human-matchday' && request.method === 'POST') {
      try {
        const body = await readJson(request);
        const { account, isLocal } = await resolveRequestAuth(request);
        if ((account && account.role !== 'host') || (!account && !isLocal)) {
          return sendJson(response, 403, {
            ok: false,
            error: 'Nur der Liga-Host darf bis zum nächsten 1v1-Spieltag simulieren.',
            unauthorized: true,
          });
        }
        const actorTeamId = typeof body.actorTeamId === 'string' ? body.actorTeamId.trim() : '';
        if (!actorTeamId) {
          return sendJson(response, 403, {
            ok: false,
            error: 'Nur der Liga-Admin darf bis zum nächsten 1v1-Spieltag simulieren.',
            unauthorized: true,
          });
        }
        const parsedMaxDays = Number.isFinite(Number(body.maxDays)) && Number(body.maxDays) > 0
          ? Math.min(365, Math.floor(Number(body.maxDays)))
          : 365;
        const seedPrefix = typeof body.seedPrefix === 'string' ? body.seedPrefix.trim() : '';
        const result = await runAtomicLeagueMutation((state, { playerPool, revision }) => {
          if (!isLeagueAdmin(state.league, actorTeamId)) {
            return {
              error: 'Nur der Liga-Admin darf bis zum nächsten 1v1-Spieltag simulieren.',
              unauthorized: true,
              status: 403,
              body: {
                ok: false,
                error: 'Nur der Liga-Admin darf bis zum nächsten 1v1-Spieltag simulieren.',
                unauthorized: true,
              },
            };
          }
          const res = forceThroughNextHumanMatchday(state.league, {
            actorTeamId,
            maxDays: parsedMaxDays,
            seedPrefix,
            playerPool,
            now: now(),
          });
          if (!res.ok || res.error) {
            return {
              error: res.error || 'Admin-Vorlauf bis zum nächsten 1v1-Spieltag fehlgeschlagen.',
              unauthorized: res.unauthorized,
              locked: res.locked,
              status: res.locked ? 423 : res.unauthorized ? 403 : 400,
              body: {
                ok: false,
                error: res.error || 'Admin-Vorlauf bis zum nächsten 1v1-Spieltag fehlgeschlagen.',
                ...(res.locked ? { locked: true } : {}),
                ...(res.unauthorized ? { unauthorized: true } : {}),
                ...(res.noUpcomingHumanFixtures ? { noUpcomingHumanFixtures: true } : {}),
                daysAdvanced: 0,
                targetDate: res.targetDate ?? null,
                round: res.round ?? null,
                fixtures: Array.isArray(res.fixtures) ? res.fixtures : [],
                alreadyOnMatchday: false,
              },
            };
          }

          const sync = {
            synced: Number(res.daysAdvanced) > 0,
            triggeredBy: 'ADMIN_FORCE',
            ...(res.summary || {}),
          };
          if (res.alreadyOnMatchday || !sync.synced) {
            return {
              skip: true,
              body: {
                ok: true,
                state,
                revision,
                daysAdvanced: 0,
                targetDate: res.targetDate,
                round: res.round ?? null,
                fixtures: Array.isArray(res.fixtures) ? res.fixtures : [],
                alreadyOnMatchday: true,
                sync,
              },
            };
          }
          return {
            nextState: { ...state, league: res.league },
            syncResultsAutosave: true,
            eventReason: 'sync_next_human_matchday',
            extra: {
              ok: true,
              daysAdvanced: res.daysAdvanced,
              targetDate: res.targetDate,
              round: res.round ?? null,
              fixtures: Array.isArray(res.fixtures) ? res.fixtures : [],
              alreadyOnMatchday: false,
              sync,
            },
          };
        });
        return sendJson(response, result.status, result.body);
      } catch (error) {
        return sendJson(response, error.status ?? 500, {
          ok: false,
          error: error.status ? error.message : 'Admin-Vorlauf bis zum nächsten 1v1-Spieltag fehlgeschlagen.',
        });
      }
    }

    if (pathname === '/api/sync/queue-action' && request.method === 'POST') {
      try {
        const body = await readJson(request);
        const { account, isLocal } = await resolveRequestAuth(request);
        const actionObj = body?.action && typeof body.action === 'object' ? body.action : body;
        if (!actionObj || typeof actionObj !== 'object' || !actionObj.type) {
          return sendJson(response, 400, { error: 'Ein gültiges action-Objekt mit type ist erforderlich.' });
        }
        if (!account && !isLocal) {
          const authSummary = await authStore.getSummary();
          if (authSummary.hasAnyAccounts) {
            return sendJson(response, 401, { error: 'Bitte melde dich zuerst an.', unauthorized: true });
          }
        }
        const result = await runAtomicLeagueMutation((state) => {
          if (account && account.role !== 'host') {
            const owned = getClaimedTeamForAccount(state.league.teams, account);
            const targetActor = String(
              actionObj.actorTeamId || actionObj.buyerTeamId || actionObj.teamId || '',
            ).trim();
            if (!owned || !targetActor || targetActor !== owned.id) {
              return {
                error: 'Du kannst nur Aktionen für deinen eigenen Verein einreihen.',
                unauthorized: true,
                status: 403,
              };
            }
            if (actionObj.type === 'TRANSFER_BID' && actionObj.buyerTeamId && String(actionObj.buyerTeamId).trim() !== owned.id) {
              return {
                error: 'Du kannst nur Transferangebote für deinen eigenen Verein abgeben.',
                unauthorized: true,
                status: 403,
              };
            }
            if (actionObj.type === 'LINEUP_UPDATE' && actionObj.teamId && String(actionObj.teamId).trim() !== owned.id) {
              return {
                error: 'Du kannst nur die Aufstellung deines eigenen Vereins ändern.',
                unauthorized: true,
                status: 403,
              };
            }
          }
          const res = queuePendingAction(state.league, actionObj, { now: now() });
          if (res.error) {
            return {
              error: res.error,
              locked: res.locked,
              status: res.locked ? 423 : 400,
            };
          }
          return {
            nextState: { ...state, league: res.league },
            syncResultsAutosave: false,
            eventReason: 'queue_action',
            extra: { action: res.action },
          };
        });
        return sendJson(response, result.status, result.body);
      } catch (error) {
        return sendJson(response, error.status ?? 500, { error: error.status ? error.message : 'Aktion konnte nicht eingereiht werden.' });
      }
    }

    if (pathname === '/api/sync/inbox-action' && request.method === 'POST') {
      try {
        const body = await readJson(request);
        const { account, isLocal } = await resolveRequestAuth(request);
        const messageId = typeof body.messageId === 'string' ? body.messageId.trim() : '';
        const actorTeamId = typeof body.actorTeamId === 'string' ? body.actorTeamId.trim() : '';
        const rawActionType = typeof body.actionType === 'string' ? body.actionType.trim().toUpperCase() : 'MARK_READ';
        const actionType = rawActionType === 'SCOUTING' ? 'OPEN_SCOUTING' : (rawActionType || 'MARK_READ');
        const payload = body.payload && typeof body.payload === 'object' ? body.payload : {};
        if (!messageId) {
          return sendJson(response, 400, { error: 'messageId ist erforderlich.' });
        }
        if (!account && !isLocal) {
          const authSummary = await authStore.getSummary();
          if (authSummary.hasAnyAccounts) {
            return sendJson(response, 401, { error: 'Bitte melde dich zuerst an.', unauthorized: true });
          }
        }
        const result = await runAtomicLeagueMutation((state) => {
          if (account && account.role !== 'host') {
            const owned = getClaimedTeamForAccount(state.league.teams, account);
            if (!owned || !actorTeamId || actorTeamId !== owned.id) {
              return {
                error: 'Du kannst nur Postfach-Aktionen für deinen eigenen Verein ausführen.',
                unauthorized: true,
                status: 403,
              };
            }
          }
          const ts = now();
          const res = handleInboxAction(state.league, messageId, actorTeamId, actionType, payload, { now: ts });
          if (res.error) {
            return {
              error: res.error,
              locked: res.locked,
              unauthorized: res.unauthorized,
            };
          }
          let nextLeague = res.league;
          let f2fSessionId = String(
            res.f2fSessionId
            || payload.f2fSessionId
            || payload.sessionId
            || res.message?.meta?.f2fSessionId
            || res.message?.metadata?.f2fSessionId
            || '',
          ).trim();
          let f2fSession = null;
          let f2fActivated = false;
          let summary = res.summary || '';

          if ((actionType === 'ACCEPT_F2F_INVITE' || actionType === 'DECLINE_F2F_INVITE') && f2fSessionId) {
            const existingSession = (nextLeague.faceToFaceSessions ?? []).find((s) => s.id === f2fSessionId);
            if (existingSession && existingSession.status === 'awaiting_consent') {
              const decision = actionType === 'ACCEPT_F2F_INVITE' ? 'accept' : 'decline';
              const consentRes = respondToFaceToFaceConsent(nextLeague, f2fSessionId, actorTeamId, decision, ts);
              if (!consentRes.error && consentRes.league) {
                nextLeague = consentRes.league;
                f2fSession = consentRes.session || null;
                f2fActivated = Boolean(consentRes.activated);
                if (consentRes.expired) {
                  summary = 'Die Face-to-Face-Einladung ist abgelaufen.';
                } else if (f2fActivated) {
                  summary = 'Beide Manager haben zugestimmt — Face-to-Face-Büro gestartet!';
                }
              }
            } else if (existingSession) {
              if (actionType === 'ACCEPT_F2F_INVITE' && existingSession.status === 'negotiating') {
                existingSession.status = 'active';
              }
              f2fSession = existingSession;
              f2fActivated = existingSession.status === 'active';
            }
          }

          const navigateView = actionType === 'OPEN_SCOUTING'
            ? 'scouting'
            : actionType === 'OPEN_NEGOTIATIONS'
              ? 'transfers'
              : null;

          return {
            nextState: { ...state, league: nextLeague },
            syncResultsAutosave: false,
            extra: {
              result: {
                message: res.message,
                actionType: res.actionType || actionType,
                queuedAction: res.queuedAction || null,
                dynamics: res.dynamics || null,
                contract: res.contract || null,
                f2fSessionId: f2fSessionId || null,
                f2fSession,
                activated: f2fActivated,
                navigateView,
                rivalInterestMessage: res.rivalInterestMessage || null,
                summary,
              },
            },
          };
        });
        return sendJson(response, result.status, result.body);
      } catch (error) {
        return sendJson(response, error.status ?? 500, { error: error.status ? error.message : 'Postfach-Aktion konnte nicht ausgeführt werden.' });
      }
    }

    if (pathname === '/api/results' && request.method === 'GET') {
      try {
        let snapshot = await resultsStore.read();
        if (!snapshot.savedAt) {
          const current = await readStateSafe();
          if (current.state) {
            const synced = await resultsStore.syncFromState(current.state, current.revision);
            snapshot = synced.snapshot;
          }
        }
        const download = new URL(request.url, 'http://127.0.0.1').searchParams.get('download') === '1';
        if (download) {
          response.writeHead(200, {
            'content-type': 'application/json; charset=utf-8',
            'content-disposition': 'attachment; filename="super_league_results.json"',
            'cache-control': 'no-store',
          });
          response.end(JSON.stringify(snapshot, null, 2));
          return;
        }
        return sendJson(response, 200, snapshot);
      } catch {
        return sendJson(response, 500, { error: 'Gespeicherte Ergebnisse konnten nicht gelesen werden.' });
      }
    }
    if (pathname === '/api/career/export-package' && request.method === 'GET') {
      try {
        const current = await readStateSafe();
        const exportPackage = {
          exportVersion: '1.0',
          exportedAt: new Date().toISOString(),
          state: current.state || {},
          revision: current.revision || 0,
        };
        response.writeHead(200, {
          'content-type': 'application/json; charset=utf-8',
          'content-disposition': 'attachment; filename="super_league_career_save.json"',
          'cache-control': 'no-store',
        });
        response.end(JSON.stringify(exportPackage, null, 2));
        return;
      } catch {
        return sendJson(response, 500, { error: 'Karriere-Export fehlgeschlagen.' });
      }
    }
    if (pathname === '/api/auth/me' && request.method === 'GET') {
      try {
        const token = extractAuthToken(request);
        const [rawAccount, current] = await Promise.all([
          authStore.getSessionAccount(token),
          readStateSafe(),
        ]);
        const league = current?.state?.league || null;
        const reconciled = await authStore.reconcileTeamsWithLeague(league);
        const accountsList = reconciled.accounts;
        const account = rawAccount
          ? accountsList.find((a) => a && a.id === rawAccount.id) || rawAccount
          : null;
        const isLocal = isLocalHostRequest(request);
        const isHost = Boolean(account?.role === 'host');
        const teams = Array.isArray(league?.teams) ? league.teams : [];
        const claimedTeam = getClaimedTeamForAccount(teams, account);
        const humanCount = countHumanTeams(teams);
        const claimedCount = teams.filter((t) => t && Boolean(t.ownerAccountId)).length;
        const freeTeamsCount = countFreeTeams(teams);
        const roomCode = sanitizeRoomCode(league?.onlineLobby?.networkRoomName || 'SUPER-LEAGUE-26');
        return sendJson(response, 200, {
          ok: true,
          authenticated: Boolean(account),
          account: account ? { ...account, teamId: claimedTeam?.id || '' } : null,
          claimedTeam: claimedTeam
            ? {
              id: claimedTeam.id,
              name: claimedTeam.name,
              shortName: claimedTeam.shortName || claimedTeam.code || '',
              managerName: claimedTeam.managerName || '',
              customCrestUrl: claimedTeam.customCrestUrl || league?.customCrests?.[claimedTeam.id] || '',
            }
            : null,
          hasAnyAccounts: accountsList.length > 0,
          accountsCount: accountsList.length,
          accounts: (isLocal || isHost) ? accountsList : undefined,
          isLocalHostClient: isLocal,
          leagueInfo: {
            hasLeague: Boolean(league && (teams.length > 0 || league.careerPhase === CAREER_PHASES.LOBBY_JOIN || league.careerPhase === CAREER_PHASES.TEAM_SELECT)),
            leagueName: league?.name || '',
            season: league?.season || '',
            careerPhase: league ? inferCareerPhase(league, current?.state?.players || []) : CAREER_PHASES.LOBBY_JOIN,
            config: league?.config || null,
            lobbyParticipants: Array.isArray(league?.lobbyParticipants) ? league.lobbyParticipants : [],
            joinLocked: Boolean(league?.onlineLobby?.joinLocked),
            humanCount,
            claimedCount,
            freeTeamsCount,
            totalTeamsCount: teams.length,
            ...((isLocal || isHost) ? { inviteCode: roomCode } : {}),
          },
        });
      } catch (err) {
        return sendJson(response, 500, { ok: false, error: err?.message || 'Konto-Status konnte nicht geladen werden.' });
      }
    }
    if (pathname === '/api/auth/register' && request.method === 'POST') {
      try {
        const body = await readJson(request);
        const isLocal = isLocalHostRequest(request);
        const reg = await authStore.register({
          username: body.username,
          password: body.password,
          preferHost: isLocal,
        });
        if (!reg.ok) {
          return sendJson(response, reg.status || 400, { ok: false, error: reg.error });
        }
        return sendJson(
          response,
          201,
          { ok: true, account: reg.account, token: reg.token },
          { 'set-cookie': buildSessionCookie(reg.token, request) },
        );
      } catch (err) {
        return sendJson(response, err.status ?? 400, { ok: false, error: err.message });
      }
    }
    if (pathname === '/api/auth/login' && request.method === 'POST') {
      try {
        const body = await readJson(request);
        const logged = await authStore.login({
          username: body.username,
          password: body.password,
        });
        if (!logged.ok) {
          return sendJson(response, logged.status || 401, { ok: false, error: logged.error });
        }
        const current = await readStateSafe();
        const league = current?.state?.league || null;
        const reconciled = await authStore.reconcileTeamsWithLeague(league);
        const freshAccount = reconciled.accounts.find((a) => a && a.id === logged.account.id) || logged.account;
        return sendJson(
          response,
          200,
          { ok: true, account: freshAccount, token: logged.token },
          { 'set-cookie': buildSessionCookie(logged.token, request) },
        );
      } catch (err) {
        return sendJson(response, err.status ?? 400, { ok: false, error: err.message });
      }
    }
    if (pathname === '/api/auth/logout' && request.method === 'POST') {
      const token = extractAuthToken(request);
      await authStore.logout(token);
      return sendJson(
        response,
        200,
        { ok: true },
        { 'set-cookie': buildSessionCookie('', request, { clear: true }) },
      );
    }
    if (pathname === '/api/career/create' && request.method === 'POST') {
      try {
        const { account, isLocal } = await resolveRequestAuth(request);
        if ((account && account.role !== 'host') || (!account && !isLocal)) {
          return sendJson(response, 403, {
            ok: false,
            error: 'Nur der Liga-Host darf eine neue Karriere erstellen.',
            unauthorized: true,
          });
        }
        const body = await readJson(request);
        const operation = syncQueue.then(async () => {
          const current = await readStateSafe();
          const existingPlayers = Array.isArray(body.players)
            ? body.players
            : (Array.isArray(current?.state?.players) ? current.state.players : []);
          const existingLog = Array.isArray(current?.state?.log) ? current.state.log : [];
          const hostAccount = account || {
            id: 'local-host',
            username: String(body.hostName || body.adminName || 'Admin').trim() || 'Admin',
            role: 'host',
          };
          const inviteCode = body.generateRandom || body.generateInviteCode
            ? generateInviteCode()
            : (body.inviteCode ?? body.roomCode ?? 'SUPER-LEAGUE-26');
          const rawConfig = (body.config && typeof body.config === 'object') ? body.config : body;
          const league = createCareerInLobby({
            name: body.name,
            season: body.season,
            config: rawConfig,
            inviteCode,
            hostAccount,
            allTeams: Array.isArray(body.allTeams) && body.allTeams.length ? body.allTeams : seedTeams,
            initialPhase: body.initialPhase || CAREER_PHASES.LOBBY_JOIN,
            wonderkidIntakeCount: body.wonderkidIntakeCount ?? 16,
            now: now(),
          });
          const nextState = {
            ...(current?.state && typeof current.state === 'object' ? current.state : {}),
            league,
            players: existingPlayers,
            log: existingLog,
          };
          const written = await store.write(nextState, current?.revision ?? 0);
          if (written.conflict) {
            return { status: 409, body: { ok: false, error: 'revision_conflict', ...written.current } };
          }
          await authStore.reconcileTeamsWithLeague(written.state?.league || null);
          broadcastSseEvent('state', {
            revision: written.revision,
            reason: 'career_create',
            timestamp: now(),
          });
          return {
            status: 200,
            body: {
              ok: true,
              revision: written.revision,
              state: written.state,
              league: written.state.league,
              careerPhase: written.state.league.careerPhase,
              inviteCode: written.state.league.onlineLobby?.networkRoomName || '',
            },
          };
        });
        syncQueue = operation.catch(() => {});
        const result = await operation;
        return sendJson(response, result.status, result.body);
      } catch (err) {
        return sendJson(response, err.status ?? 400, { ok: false, error: err.message });
      }
    }
    if (pathname === '/api/career/advance-phase' && request.method === 'POST') {
      try {
        const { account, isLocal } = await resolveRequestAuth(request);
        if ((account && account.role !== 'host') || (!account && !isLocal)) {
          return sendJson(response, 403, {
            ok: false,
            error: 'Nur der Liga-Host darf die Karrierephase weiterschalten.',
            unauthorized: true,
          });
        }
        const body = await readJson(request);
        const target = String(body.to || '').trim().toUpperCase();
        const result = await runAtomicLeagueMutation((state) => {
          if (target === CAREER_PHASES.TEAM_SELECT) {
            const res = advanceToTeamSelect(state.league);
            if (!res.ok) return { error: res.error, status: 400 };
            return {
              nextState: { ...state, league: res.league },
              syncResultsAutosave: false,
              eventReason: 'phase_team_select',
              extra: {
                ok: true,
                careerPhase: res.league.careerPhase,
                league: res.league,
              },
            };
          }
          if (target === CAREER_PHASES.SETTINGS) {
            const res = advanceToSettings(state.league);
            if (!res.ok) return { error: res.error, status: 400 };
            return {
              nextState: { ...state, league: res.league },
              syncResultsAutosave: false,
              eventReason: 'phase_settings',
              extra: {
                ok: true,
                careerPhase: res.league.careerPhase,
                league: res.league,
              },
            };
          }
          if (
            target === 'PRESEASON'
            || target === CAREER_PHASES.PRESEASON_DRAFT
            || target === CAREER_PHASES.PRESEASON_BIDDING
          ) {
            const res = startPreseasonAcquisition(state.league, { now: now() });
            if (!res.ok) return { error: res.error, status: 400 };
            return {
              nextState: { ...state, league: res.league },
              syncResultsAutosave: false,
              reconcileAccounts: true,
              eventReason: 'phase_preseason',
              extra: {
                ok: true,
                careerPhase: res.league.careerPhase,
                league: res.league,
              },
            };
          }
          return { error: 'Ungültiges Phasenziel (erwartet TEAM_SELECT, SETTINGS oder PRESEASON).', status: 400 };
        });
        if (result.status !== 200) {
          return sendJson(response, result.status, { ok: false, ...(result.body || {}) });
        }
        return sendJson(response, 200, result.body);
      } catch (err) {
        return sendJson(response, err.status ?? 400, { ok: false, error: err.message });
      }
    }
    if (pathname === '/api/career/update-settings' && request.method === 'POST') {
      try {
        const { account, isLocal } = await resolveRequestAuth(request);
        if ((account && account.role !== 'host') || (!account && !isLocal)) {
          return sendJson(response, 403, {
            ok: false,
            error: 'Nur der Liga-Host darf die Liga-Einstellungen anpassen.',
            unauthorized: true,
          });
        }
        const body = await readJson(request);
        const result = await runAtomicLeagueMutation((state) => {
          const rawConfig = (body.config && typeof body.config === 'object') ? body.config : body;
          const res = updateCareerSettings(state.league, {
            name: body.name,
            season: body.season,
            inviteCode: body.inviteCode ?? body.roomCode,
            wonderkidIntakeCount: body.wonderkidIntakeCount,
            config: rawConfig,
          });
          if (!res.ok) return { error: res.error, status: 400 };
          return {
            nextState: { ...state, league: res.league },
            syncResultsAutosave: false,
            eventReason: 'career_settings',
            extra: {
              ok: true,
              careerPhase: res.league.careerPhase,
              config: res.league.config,
              league: res.league,
            },
          };
        });
        if (result.status !== 200) {
          return sendJson(response, result.status, { ok: false, ...(result.body || {}) });
        }
        return sendJson(response, 200, result.body);
      } catch (err) {
        return sendJson(response, err.status ?? 400, { ok: false, error: err.message });
      }
    }
    if (pathname === '/api/career/select-team' && request.method === 'POST') {
      try {
        const { token, account, isLocal } = await resolveRequestAuth(request);
        const body = await readJson(request);
        let effectiveAccount = account;
        if (!effectiveAccount) {
          if (!isLocal) {
            return sendJson(response, 401, { ok: false, error: 'Bitte melde dich zuerst an.' });
          }
          const [authSummary, currentState] = await Promise.all([
            authStore.getSummary(),
            readStateSafe(),
          ]);
          const hasLocalHostParticipant = (currentState?.state?.league?.lobbyParticipants ?? [])
            .some((p) => p && p.accountId === 'local-host');
          if (authSummary.hasAnyAccounts && !hasLocalHostParticipant) {
            return sendJson(response, 401, { ok: false, error: 'Bitte melde dich zuerst an.' });
          }
          effectiveAccount = {
            id: 'local-host',
            username: String(body.managerName || 'Admin').trim() || 'Admin',
            role: 'host',
          };
        }
        const teamId = typeof body.teamId === 'string' ? body.teamId.trim() : '';
        if (!teamId) {
          return sendJson(response, 400, { ok: false, error: 'Bitte wähle einen Verein aus.' });
        }
        const isHost = effectiveAccount.role === 'host';
        const providedCode = body.code !== undefined ? sanitizeRoomCode(body.code || '') : '';
        const branding = {};
        if (body.clubName !== undefined) branding.clubName = body.clubName;
        if (body.name !== undefined) branding.name = body.name;
        if (body.shortName !== undefined) branding.shortName = body.shortName;
        if (body.code !== undefined && body.teamShortName === undefined) {
          // Avoid treating invite `code` as club shortName unless explicitly requested
        }
        if (body.teamCode !== undefined) branding.code = body.teamCode;
        if (body.primaryColor !== undefined) branding.primaryColor = body.primaryColor;
        if (body.secondaryColor !== undefined) branding.secondaryColor = body.secondaryColor;
        if (body.customCrestUrl !== undefined) branding.customCrestUrl = body.customCrestUrl;
        if (body.customCrestDataUrl !== undefined) branding.customCrestDataUrl = body.customCrestDataUrl;
        if (body.clearCrest === true) branding.clearCrest = true;

        const result = await runAtomicLeagueMutation((state) => {
          const expectedCode = sanitizeRoomCode(state.league.onlineLobby?.networkRoomName || 'SUPER-LEAGUE-26');
          const alreadyParticipant = (state.league.lobbyParticipants || []).some(
            (p) => p && ((effectiveAccount.id && p.accountId === effectiveAccount.id)
              || String(p.username || '').toLowerCase() === String(effectiveAccount.username || '').toLowerCase()),
          );
          const alreadyOwned = (state.league.teams || []).some((t) => t && t.ownerAccountId === effectiveAccount.id);
          if (state.league.onlineLobby?.joinLocked && !isHost && !alreadyOwned && !alreadyParticipant) {
            return { error: 'Der Host hat neue Beitritte momentan gesperrt.', status: 403 };
          }
          if (!isHost && !alreadyParticipant && !alreadyOwned) {
            if (!providedCode || !safeCompareStrings(providedCode, expectedCode)) {
              return { error: 'Bitte gib zuerst einen gültigen Einladungs-Code ein.', status: 403 };
            }
          }
          const res = claimTeamInCareer(state.league, effectiveAccount, teamId, branding);
          if (!res.ok) {
            return { error: res.error, status: res.conflict ? 409 : 400 };
          }
          return {
            nextState: { ...state, league: res.league },
            syncResultsAutosave: false,
            reconcileAccounts: Boolean(account),
            eventReason: 'select_team',
            extra: {
              ok: true,
              team: res.team,
              careerPhase: res.league.careerPhase,
            },
          };
        });
        if (result.status !== 200) {
          return sendJson(response, result.status, { ok: false, ...(result.body || {}) });
        }
        const updatedAccount = token ? await authStore.getSessionAccount(token) : effectiveAccount;
        return sendJson(response, 200, {
          ...result.body,
          ok: true,
          account: updatedAccount || { ...effectiveAccount, teamId },
        });
      } catch (err) {
        return sendJson(response, err.status ?? 400, { ok: false, error: err.message });
      }
    }
    if (pathname === '/api/bidding/offer' && request.method === 'POST') {
      try {
        const body = await readJson(request);
        const { account, isLocal } = await resolveRequestAuth(request);
        if (!account && !isLocal) {
          const authSummary = await authStore.getSummary();
          if (authSummary.hasAnyAccounts) {
            return sendJson(response, 401, { ok: false, error: 'Bitte melde dich zuerst an.', unauthorized: true });
          }
        }
        const playerId = typeof body.playerId === 'string' ? body.playerId.trim() : '';
        const offerPayload = (body.offer && typeof body.offer === 'object') ? body.offer : body;
        const result = await runAtomicLeagueMutation((state, { playerPool }) => {
          let targetTeamId = typeof body.teamId === 'string' ? body.teamId.trim() : '';
          if (account && account.role !== 'host') {
            const owned = getClaimedTeamForAccount(state.league.teams, account);
            if (!owned || (targetTeamId && targetTeamId !== owned.id)) {
              return {
                error: 'Du kannst nur Gebote für deinen eigenen Verein abgeben.',
                unauthorized: true,
                status: 403,
              };
            }
            targetTeamId = owned.id;
          } else if (!targetTeamId) {
            const owned = account ? getClaimedTeamForAccount(state.league.teams, account) : null;
            targetTeamId = owned?.id || state.league.adminTeamId || '';
          }
          const res = submitPreseasonBid(state.league, targetTeamId, playerId, offerPayload, {
            playerPool,
            now: now(),
          });
          if (!res.ok) {
            return { error: res.error, status: 400 };
          }
          return {
            nextState: { ...state, league: res.league },
            syncResultsAutosave: false,
            eventReason: 'bidding_offer',
            extra: {
              ok: true,
              bid: res.bid,
              demand: res.demand,
              availableBudget: res.availableBudget,
            },
          };
        });
        if (result.status !== 200) {
          return sendJson(response, result.status, { ok: false, ...(result.body || {}) });
        }
        return sendJson(response, 200, result.body);
      } catch (err) {
        return sendJson(response, err.status ?? 400, { ok: false, error: err.message });
      }
    }
    if (pathname === '/api/bidding/withdraw' && request.method === 'POST') {
      try {
        const body = await readJson(request);
        const { account, isLocal } = await resolveRequestAuth(request);
        if (!account && !isLocal) {
          const authSummary = await authStore.getSummary();
          if (authSummary.hasAnyAccounts) {
            return sendJson(response, 401, { ok: false, error: 'Bitte melde dich zuerst an.', unauthorized: true });
          }
        }
        const playerId = typeof body.playerId === 'string' ? body.playerId.trim() : '';
        const result = await runAtomicLeagueMutation((state) => {
          let targetTeamId = typeof body.teamId === 'string' ? body.teamId.trim() : '';
          if (account && account.role !== 'host') {
            const owned = getClaimedTeamForAccount(state.league.teams, account);
            if (!owned || (targetTeamId && targetTeamId !== owned.id)) {
              return {
                error: 'Du kannst nur eigene Gebote zurückziehen.',
                unauthorized: true,
                status: 403,
              };
            }
            targetTeamId = owned.id;
          } else if (!targetTeamId) {
            const owned = account ? getClaimedTeamForAccount(state.league.teams, account) : null;
            targetTeamId = owned?.id || state.league.adminTeamId || '';
          }
          const res = withdrawPreseasonBid(state.league, targetTeamId, playerId);
          if (!res.ok) {
            return { error: res.error, status: 400 };
          }
          return {
            nextState: { ...state, league: res.league },
            syncResultsAutosave: false,
            eventReason: 'bidding_withdraw',
            extra: {
              ok: true,
              availableBudget: res.availableBudget,
            },
          };
        });
        if (result.status !== 200) {
          return sendJson(response, result.status, { ok: false, ...(result.body || {}) });
        }
        return sendJson(response, 200, result.body);
      } catch (err) {
        return sendJson(response, err.status ?? 400, { ok: false, error: err.message });
      }
    }
    if (pathname === '/api/bidding/ready' && request.method === 'POST') {
      try {
        const body = await readJson(request);
        const { account, isLocal } = await resolveRequestAuth(request);
        if (!account && !isLocal) {
          const authSummary = await authStore.getSummary();
          if (authSummary.hasAnyAccounts) {
            return sendJson(response, 401, { ok: false, error: 'Bitte melde dich zuerst an.', unauthorized: true });
          }
        }
        const ready = body.ready !== false;
        const result = await runAtomicLeagueMutation((state, { playerPool }) => {
          let targetTeamId = typeof body.teamId === 'string' ? body.teamId.trim() : '';
          if (account && account.role !== 'host') {
            const owned = getClaimedTeamForAccount(state.league.teams, account);
            if (!owned || (targetTeamId && targetTeamId !== owned.id)) {
              return {
                error: 'Du kannst nur den Bereit-Status deines eigenen Vereins ändern.',
                unauthorized: true,
                status: 403,
              };
            }
            targetTeamId = owned.id;
          } else if (!targetTeamId) {
            const owned = account ? getClaimedTeamForAccount(state.league.teams, account) : null;
            targetTeamId = owned?.id || state.league.adminTeamId || '';
          }
          const res = togglePreseasonReady(state.league, targetTeamId, ready);
          if (!res.ok) {
            return { error: res.error, status: 400 };
          }
          let nextLeague = res.league;
          let evaluated = false;
          let recap = null;
          if (res.allHumanReady) {
            const evalRes = evaluatePreseasonBiddingDay(nextLeague, {
              playerPool,
              now: now(),
              triggeredBy: 'ALL_READY',
            });
            if (!evalRes.ok) {
              return { error: evalRes.error, status: 400 };
            }
            nextLeague = evalRes.league;
            evaluated = true;
            recap = evalRes.recap;
          }
          return {
            nextState: { ...state, league: nextLeague },
            syncResultsAutosave: false,
            eventReason: evaluated ? 'bidding_all_ready' : 'bidding_ready_toggle',
            extra: {
              ok: true,
              readyTeamIds: res.readyTeamIds,
              allHumanReady: res.allHumanReady,
              evaluated,
              recap,
            },
          };
        });
        if (result.status !== 200) {
          return sendJson(response, result.status, { ok: false, ...(result.body || {}) });
        }
        return sendJson(response, 200, result.body);
      } catch (err) {
        return sendJson(response, err.status ?? 400, { ok: false, error: err.message });
      }
    }
    if (pathname === '/api/bidding/finish-preseason' && request.method === 'POST') {
      try {
        const { account, isLocal } = await resolveRequestAuth(request);
        if ((account && account.role !== 'host') || (!account && !isLocal)) {
          return sendJson(response, 403, {
            ok: false,
            error: 'Nur der Liga-Host darf das Pre-Season Bidding beenden und die Saison starten.',
            unauthorized: true,
          });
        }
        const result = await runAtomicLeagueMutation((state, { playerPool }) => {
          if (state.league.careerPhase && state.league.careerPhase !== CAREER_PHASES.PRESEASON_BIDDING) {
            return { error: 'Pre-Season Bidding ist in dieser Karrierephase nicht aktiv.', status: 400 };
          }
          const res = finishPreseasonBiddingToSeason(state.league, {
            playerPool,
            now: now(),
          });
          if (!res.ok) {
            return { error: res.error, status: 400 };
          }
          return {
            nextState: { ...state, league: res.league },
            syncResultsAutosave: true,
            syncFifa16Db: true,
            eventReason: 'bidding_finish_preseason',
            extra: {
              ok: true,
              careerPhase: res.league.careerPhase,
              autoFilledCount: res.autoFilledCount,
            },
          };
        });
        if (result.status !== 200) {
          return sendJson(response, result.status, { ok: false, ...(result.body || {}) });
        }
        return sendJson(response, 200, result.body);
      } catch (err) {
        return sendJson(response, err.status ?? 400, { ok: false, error: err.message });
      }
    }
    if (pathname === '/api/auth/verify-code' && request.method === 'POST') {
      try {
        const token = extractAuthToken(request);
        const account = await authStore.getSessionAccount(token);
        if (!account) {
          return sendJson(response, 401, { ok: false, error: 'Bitte melde dich zuerst an oder erstelle ein Manager-Konto.' });
        }
        const body = await readJson(request);
        let current = await readStateSafe();
        let league = current?.state?.league || null;
        const players = Array.isArray(current?.state?.players) ? current.state.players : [];
        const initialPhase = league ? inferCareerPhase(league, players) : null;
        const isPhaseLobbyOrSelect = initialPhase === CAREER_PHASES.LOBBY_JOIN || initialPhase === CAREER_PHASES.TEAM_SELECT;
        if (!league || (!isPhaseLobbyOrSelect && (!Array.isArray(league.teams) || !league.teams.length))) {
          return sendJson(response, 404, { ok: false, error: 'Der Host hat noch keine Liga erstellt.' });
        }
        let reconciled = await authStore.reconcileTeamsWithLeague(league);
        const expectedCode = sanitizeRoomCode(league.onlineLobby?.networkRoomName || 'SUPER-LEAGUE-26');
        const providedCode = sanitizeRoomCode(body.code || '');
        const isHost = account.role === 'host';
        const alreadyInTeams = (league.teams || []).some((t) => t && t.ownerAccountId === account.id);
        const alreadyInParticipants = (league.lobbyParticipants || []).some(
          (p) => p && ((account.id && p.accountId === account.id)
            || String(p.username || '').toLowerCase() === String(account.username || '').toLowerCase()),
        );
        if (league.onlineLobby?.joinLocked && !isHost && !alreadyInTeams && !alreadyInParticipants) {
          return sendJson(response, 403, { ok: false, error: 'Der Host hat neue Beitritte momentan gesperrt.' });
        }
        if (!isHost && !safeCompareStrings(providedCode, expectedCode)) {
          return sendJson(response, 403, { ok: false, error: 'Ungültiger Einladungs-Code! Bitte prüfe den Code vom Liga-Host.' });
        }

        let phase = initialPhase;
        if (isPhaseLobbyOrSelect && !alreadyInParticipants) {
          const regMut = await runAtomicLeagueMutation((state) => {
            const latestPhase = inferCareerPhase(state.league, state.players || []);
            if (latestPhase !== CAREER_PHASES.LOBBY_JOIN && latestPhase !== CAREER_PHASES.TEAM_SELECT) {
              return { skip: true, body: { league: state.league } };
            }
            const latestCode = sanitizeRoomCode(state.league.onlineLobby?.networkRoomName || 'SUPER-LEAGUE-26');
            const latestAlreadyTeams = (state.league.teams || []).some((t) => t && t.ownerAccountId === account.id);
            const latestAlreadyPart = (state.league.lobbyParticipants || []).some(
              (p) => p && ((account.id && p.accountId === account.id)
                || String(p.username || '').toLowerCase() === String(account.username || '').toLowerCase()),
            );
            if (state.league.onlineLobby?.joinLocked && !isHost && !latestAlreadyTeams && !latestAlreadyPart) {
              return { error: 'Der Host hat neue Beitritte momentan gesperrt.', status: 403 };
            }
            if (!isHost && !safeCompareStrings(providedCode, latestCode)) {
              return { error: 'Ungültiger Einladungs-Code! Bitte prüfe den Code vom Liga-Host.', status: 403 };
            }
            const regRes = registerParticipantInLobby(state.league, account, { now: now() });
            if (!regRes.ok) {
              return { error: regRes.error, status: 400 };
            }
            return {
              nextState: { ...state, league: regRes.league },
              syncResultsAutosave: false,
              eventReason: 'lobby_join',
              extra: { ok: true },
            };
          });
          if (regMut.status !== 200) {
            return sendJson(response, regMut.status, { ok: false, ...(regMut.body || {}) });
          }
          if (regMut.body?.state?.league) {
            league = regMut.body.state.league;
            phase = inferCareerPhase(league, regMut.body.state.players || []);
            reconciled = await authStore.reconcileTeamsWithLeague(league);
          }
        }

        const customCrests = league.customCrests && typeof league.customCrests === 'object' ? league.customCrests : {};
        const usePool = phase === CAREER_PHASES.LOBBY_JOIN || phase === CAREER_PHASES.TEAM_SELECT;
        const sourceTeams = usePool
          ? (Array.isArray(league.teamPool) && league.teamPool.length ? league.teamPool : seedTeams)
          : league.teams;
        const claimedById = new Map((league.teams || []).filter((t) => t && t.id).map((t) => [t.id, t]));

        const teams = sourceTeams.map((entry) => {
          const t = claimedById.get(entry.id) || entry;
          const status = usePool && !claimedById.has(entry.id)
            ? { taken: false, isMine: false }
            : isTeamTakenForAccount(t, account, league, reconciled.accounts);
          return {
            id: t.id,
            name: t.name,
            league: t.league || 'Super League',
            shortName: t.shortName || t.code || '',
            primaryColor: t.primaryColor || '',
            secondaryColor: t.secondaryColor || '',
            customCrestUrl: t.customCrestUrl || customCrests[t.id] || '',
            managerType: t.managerType || 'cpu',
            managerName: t.managerName || '',
            ownerAccountId: t.ownerAccountId || '',
            ownerUsername: t.ownerUsername || '',
            taken: status.taken,
            isMine: status.isMine,
          };
        });

        const cfg = normalizeLeagueConfig(league.config || {});
        const humanCount = countHumanTeams(league.teams);
        const freeTeamsCount = usePool
          ? Math.max(0, cfg.teamCount - humanCount)
          : countFreeTeams(league.teams);
        const claimableTeamsCount = usePool
          ? (freeTeamsCount > 0 ? teams.filter((t) => !t.taken).length : 0)
          : teams.filter((t) => !t.taken).length;

        return sendJson(response, 200, {
          ok: true,
          code: expectedCode,
          careerPhase: phase,
          config: cfg,
          lobbyParticipants: Array.isArray(league.lobbyParticipants) ? league.lobbyParticipants : [],
          leagueName: league.name || 'Super League',
          season: league.season || '2026/27',
          freeTeamsCount,
          claimableTeamsCount,
          humanCount,
          teams,
        });
      } catch (err) {
        return sendJson(response, err.status ?? 400, { ok: false, error: err.message });
      }
    }
    if (pathname === '/api/auth/join-league' && request.method === 'POST') {
      try {
        const token = extractAuthToken(request);
        const account = await authStore.getSessionAccount(token);
        if (!account) {
          return sendJson(response, 401, { ok: false, error: 'Bitte melde dich zuerst an oder erstelle ein Manager-Konto.' });
        }
        const body = await readJson(request);
        const teamId = typeof body.teamId === 'string' ? body.teamId.trim() : '';
        if (!teamId) {
          return sendJson(response, 400, { ok: false, error: 'Bitte wähle einen Verein aus.' });
        }
        const isHost = account.role === 'host';
        const providedCode = sanitizeRoomCode(body.code || '');

        const result = await runAtomicLeagueMutation(async (state) => {
          const reconciled = await authStore.reconcileTeamsWithLeague(state.league);
          const expectedCode = sanitizeRoomCode(state.league.onlineLobby?.networkRoomName || 'SUPER-LEAGUE-26');
          const phase = inferCareerPhase(state.league, state.players || []);
          const alreadyOwned = (state.league.teams || []).find((t) => t && t.ownerAccountId === account.id);
          const alreadyParticipant = (state.league.lobbyParticipants || []).some(
            (p) => p && ((account.id && p.accountId === account.id)
              || String(p.username || '').toLowerCase() === String(account.username || '').toLowerCase()),
          );
          if (state.league.onlineLobby?.joinLocked && !isHost && !alreadyOwned && !alreadyParticipant) {
            return { error: 'Der Host hat neue Beitritte momentan gesperrt.', status: 403 };
          }
          if (!isHost && !safeCompareStrings(providedCode, expectedCode)) {
            return { error: 'Ungültiger Einladungs-Code! Bitte prüfe den Code vom Liga-Host.', status: 403 };
          }

          if (phase === CAREER_PHASES.LOBBY_JOIN) {
            return {
              error: 'Die Teamwahl wurde vom Host noch nicht gestartet (aktuell: LOBBY_JOIN).',
              status: 409,
            };
          }

          if (phase === CAREER_PHASES.TEAM_SELECT) {
            const branding = {};
            if (body.clubName !== undefined) branding.clubName = body.clubName;
            if (body.name !== undefined) branding.name = body.name;
            if (body.shortName !== undefined) branding.shortName = body.shortName;
            if (body.primaryColor !== undefined) branding.primaryColor = body.primaryColor;
            if (body.secondaryColor !== undefined) branding.secondaryColor = body.secondaryColor;
            if (body.customCrestUrl !== undefined) branding.customCrestUrl = body.customCrestUrl;
            if (body.customCrestDataUrl !== undefined) branding.customCrestDataUrl = body.customCrestDataUrl;
            if (body.clearCrest === true) branding.clearCrest = true;

            const pool = Array.isArray(state.league.teamPool) && state.league.teamPool.length
              ? state.league.teamPool
              : seedTeams;
            if (!pool.some((t) => t && t.id === teamId)) {
              return { error: 'Ausgewählter Verein existiert nicht im Team-Pool.', status: 404 };
            }

            const claimedRes = claimTeamInCareer(state.league, account, teamId, branding);
            if (!claimedRes.ok) {
              return { error: claimedRes.error, status: claimedRes.conflict ? 409 : 400 };
            }
            return {
              nextState: { ...state, league: claimedRes.league },
              syncResultsAutosave: false,
              syncFifa16Db: false,
              reconcileAccounts: true,
              eventReason: 'join_league',
              extra: {
                ok: true,
                team: claimedRes.team,
                careerPhase: claimedRes.league.careerPhase,
              },
            };
          }

          const target = (state.league.teams || []).find((t) => t && t.id === teamId);
          if (!target) {
            return { error: 'Ausgewählter Verein existiert nicht in dieser Liga.', status: 404 };
          }
          const status = isTeamTakenForAccount(target, account, state.league, reconciled.accounts);
          if (status.taken) {
            return {
              error: `Dieser Verein gehört bereits ${status.ownerLabel || 'einem anderen Manager'}. Bitte wähle einen freien Verein.`,
              status: 409,
            };
          }

          let nextLeague = structuredClone(state.league);
          // Release any previous club owned by this same account if switching
          for (const t of nextLeague.teams) {
            if (t && t.ownerAccountId === account.id && t.id !== teamId) {
              delete t.ownerAccountId;
              delete t.ownerUsername;
              if (isHost && t.isAdmin === true) {
                delete t.isAdmin;
              }
              t.managerType = 'cpu';
              t.managerName = `CPU (${t.name})`;
            }
          }
          const claimed = nextLeague.teams.find((t) => t && t.id === teamId);
          claimed.managerType = 'human';
          claimed.managerName = account.username;
          claimed.ownerAccountId = account.id;
          claimed.ownerUsername = account.username;
          if (isHost) {
            claimed.isAdmin = true;
            nextLeague.adminTeamId = teamId;
            nextLeague.adminName = account.username;
            if (nextLeague.gameSession && typeof nextLeague.gameSession === 'object') {
              const prevAdmins = Array.isArray(nextLeague.gameSession.adminUserIds)
                ? nextLeague.gameSession.adminUserIds
                : [];
              nextLeague.gameSession.adminUserIds = [...new Set([...prevAdmins, teamId, account.username])];
            }
          }

          // Apply optional Club Branding (custom logo, name, short code, colors) right during setup!
          const hasBrandingInput = (
            body.clubName !== undefined
            || body.name !== undefined
            || body.shortName !== undefined
            || body.primaryColor !== undefined
            || body.secondaryColor !== undefined
            || body.customCrestUrl !== undefined
            || body.customCrestDataUrl !== undefined
            || body.clearCrest === true
          );
          if (hasBrandingInput) {
            const branded = applyClubBrandingToLeague(nextLeague, {
              teamId,
              ...(body.clubName !== undefined ? { name: body.clubName } : (body.name !== undefined ? { name: body.name } : {})),
              ...(body.shortName !== undefined ? { shortName: body.shortName } : {}),
              ...(body.primaryColor !== undefined ? { primaryColor: body.primaryColor } : {}),
              ...(body.secondaryColor !== undefined ? { secondaryColor: body.secondaryColor } : {}),
              ...(body.customCrestUrl !== undefined ? { customCrestUrl: body.customCrestUrl } : {}),
              ...(body.customCrestDataUrl !== undefined ? { customCrestDataUrl: body.customCrestDataUrl } : {}),
              ...(body.clearCrest === true ? { clearCrest: true } : {}),
            });
            if (branded.error) {
              return { error: branded.error, status: 400 };
            }
            nextLeague = branded.league;
          }

          const finalTeam = nextLeague.teams.find((t) => t && t.id === teamId);
          return {
            nextState: { ...state, league: nextLeague },
            syncResultsAutosave: false,
            syncFifa16Db: true,
            reconcileAccounts: true,
            eventReason: 'join_league',
            extra: { ok: true, team: finalTeam },
          };
        });

        if (result.status !== 200) {
          return sendJson(response, result.status, { ok: false, ...(result.body || {}) });
        }
        const updatedAccount = await authStore.getSessionAccount(token);
        return sendJson(response, 200, {
          ...result.body,
          ok: true,
          account: updatedAccount || { ...account, teamId },
        });
      } catch (err) {
        return sendJson(response, err.status ?? 400, { ok: false, error: err.message });
      }
    }
    if (pathname === '/api/network-info' && request.method === 'GET') {
      try {
        const token = extractAuthToken(request);
        const [sessionAccount, authSummary, current] = await Promise.all([
          authStore.getSessionAccount(token),
          authStore.getSummary(),
          readStateSafe(),
        ]);
        const league = current?.state?.league || null;
        const addr = server.address();
        const listeningPort = typeof addr === 'object' && addr?.port ? addr.port : Number(process.env.PORT || 3000);
        const listeningHost = typeof addr === 'object' && addr?.address ? addr.address : (process.env.HOST || '0.0.0.0');
        const isLocal = isLocalHostRequest(request);
        const canSeeSecrets = isLocal || sessionAccount?.role === 'host';
        const roomCode = sanitizeRoomCode(league?.onlineLobby?.networkRoomName || 'SUPER-LEAGUE-26');
        const info = collectNetworkInfo({
          port: listeningPort,
          host: listeningHost,
          roomCode: canSeeSecrets ? roomCode : 'LOCKED',
          onlineManagerIds: activePresence(),
        });
        const rawTunnelPayload = buildTunnelPublicPayload(tunnel.getStatus(), roomCode, league?.name || 'Super League');
        const tunnelPayload = canSeeSecrets
          ? rawTunnelPayload
          : {
            ...rawTunnelPayload,
            publicJoinUrl: '',
            inviteMessage: '',
          };
        const isPublicInternet = Boolean(tunnelPayload.status === 'online' && tunnelPayload.publicUrl);
        const humanTeams = Array.isArray(league?.teams)
          ? league.teams.filter((t) => t && t.managerType === 'human')
          : [];
        return sendJson(response, 200, {
          ok: true,
          ...info,
          roomCode: canSeeSecrets ? roomCode : '',
          joinLocked: Boolean(league?.onlineLobby?.joinLocked),
          isLocalHostClient: isLocal,
          isHost: Boolean(sessionAccount?.role === 'host'),
          isPublicInternet,
          primaryBaseUrl: isPublicInternet ? tunnelPayload.publicUrl : info.primaryBaseUrl,
          primaryJoinUrl: canSeeSecrets ? (isPublicInternet ? tunnelPayload.publicJoinUrl : info.primaryJoinUrl) : '',
          tunnel: tunnelPayload,
          hasLeague: Boolean(league && ((Array.isArray(league.teams) && league.teams.length > 0) || league.careerPhase === CAREER_PHASES.LOBBY_JOIN || league.careerPhase === CAREER_PHASES.TEAM_SELECT)),
          careerPhase: league ? inferCareerPhase(league, current?.state?.players || []) : CAREER_PHASES.LOBBY_JOIN,
          leagueName: league?.name || '',
          season: league?.season || '',
          humanTeamsCount: humanTeams.length,
          registeredAccountsCount: authSummary.accounts.length,
          accounts: canSeeSecrets ? authSummary.accounts : [],
          fifa16Sync: { ...fifa16SyncStatus },
        });
      } catch (err) {
        return sendJson(response, 500, { ok: false, error: err?.message || 'Netzwerk-Informationen konnten nicht ermittelt werden.' });
      }
    }
    if (pathname === '/api/online-tunnel/status' && request.method === 'GET') {
      try {
        const current = await readStateSafe();
        const league = current?.state?.league || null;
        const roomCode = league?.onlineLobby?.networkRoomName || 'SUPER-LEAGUE-26';
        return sendJson(response, 200, {
          ok: true,
          isLocalHostClient: isLocalHostRequest(request),
          tunnel: buildTunnelPublicPayload(tunnel.getStatus(), roomCode, league?.name || 'Super League'),
        });
      } catch (err) {
        return sendJson(response, 500, { ok: false, error: err?.message || 'Tunnel-Status konnte nicht geladen werden.' });
      }
    }
    if (pathname === '/api/online-tunnel/start' && request.method === 'POST') {
      if (!isLocalHostRequest(request)) {
        return sendJson(response, 403, { ok: false, error: 'Nur der Host-PC kann das Online-Internet-Hosting starten.' });
      }
      try {
        const body = await readJson(request);
        const current = await readStateSafe();
        const league = current?.state?.league || null;
        const roomCode = sanitizeRoomCode(body.roomCode || league?.onlineLobby?.networkRoomName || 'SUPER-LEAGUE-26');
        const addr = server.address();
        const listeningPort = typeof addr === 'object' && addr?.port ? addr.port : Number(process.env.PORT || 3000);
        const preferredProvider = typeof body.provider === 'string' && body.provider.trim() ? body.provider.trim() : 'auto';
        const started = await tunnel.start({ port: listeningPort, preferredProvider });
        const tunnelPayload = buildTunnelPublicPayload(started.tunnel || tunnel.getStatus(), roomCode, league?.name || 'Super League');
        if (!started.ok) {
          return sendJson(response, 500, {
            ok: false,
            error: started.error || 'Internet-Lobby konnte nicht gestartet werden.',
            tunnel: tunnelPayload,
          });
        }
        return sendJson(response, 200, {
          ok: true,
          alreadyRunning: Boolean(started.alreadyRunning),
          tunnel: tunnelPayload,
        });
      } catch (err) {
        return sendJson(response, err.status ?? 500, { ok: false, error: err?.message || 'Internet-Lobby konnte nicht gestartet werden.' });
      }
    }
    if (pathname === '/api/online-tunnel/stop' && request.method === 'POST') {
      if (!isLocalHostRequest(request)) {
        return sendJson(response, 403, { ok: false, error: 'Nur der Host-PC kann das Online-Internet-Hosting stoppen.' });
      }
      const stopped = tunnel.stop();
      return sendJson(response, 200, {
        ok: true,
        tunnel: buildTunnelPublicPayload(stopped),
      });
    }
    if (pathname === '/api/online-setup/room' && request.method === 'POST') {
      try {
        const token = extractAuthToken(request);
        const sessionAccount = await authStore.getSessionAccount(token);
        const canManageRoom = isLocalHostRequest(request) || sessionAccount?.role === 'host';
        if (!canManageRoom) {
          return sendJson(response, 403, { ok: false, error: 'Nur der Liga-Host darf den Einladungs-Code ändern.' });
        }
        const body = await readJson(request);
        const nextRoomCode = body.generateRandom
          ? generateInviteCode()
          : (body.roomCode !== undefined ? sanitizeRoomCode(body.roomCode) : '');
        const result = await runAtomicLeagueMutation((state) => {
          const nextLeague = structuredClone(state.league);
          const currentRoom = nextLeague.onlineLobby?.networkRoomName || 'SUPER-LEAGUE-26';
          const effectiveRoom = nextRoomCode || sanitizeRoomCode(currentRoom);
          nextLeague.onlineLobby = {
            ...(nextLeague.onlineLobby || {}),
            networkRoomName: effectiveRoom,
            ...(body.joinLocked !== undefined ? { joinLocked: Boolean(body.joinLocked) } : {}),
          };
          return {
            nextState: { ...state, league: nextLeague },
            syncResultsAutosave: false,
            extra: {
              ok: true,
              roomCode: effectiveRoom,
              joinLocked: Boolean(nextLeague.onlineLobby.joinLocked),
            },
          };
        });
        return sendJson(response, result.status, result.body);
      } catch (error) {
        return sendJson(response, error.status ?? 400, { ok: false, error: error.message });
      }
    }
    if (pathname === '/api/club-branding' && request.method === 'POST') {
      try {
        const body = await readJson(request);
        const { account, isLocal } = await resolveRequestAuth(request);
        if (!account && !isLocal) {
          return sendJson(response, 403, { ok: false, error: 'Nur angemeldete Manager dürfen ihr Vereins-Branding bearbeiten.' });
        }
        const result = await runAtomicLeagueMutation((state) => {
          if (account && account.role !== 'host') {
            const owned = getClaimedTeamForAccount(state.league.teams, account);
            const targetTeamId = typeof body.teamId === 'string' ? body.teamId.trim() : '';
            if (!owned || !targetTeamId || targetTeamId !== owned.id) {
              return {
                error: 'Du kannst nur das Branding deines eigenen Vereins bearbeiten.',
                unauthorized: true,
                status: 403,
              };
            }
          }
          const applied = applyClubBrandingToLeague(state.league, body);
          if (applied.error) {
            return { error: applied.error, status: 400 };
          }
          return {
            nextState: { ...state, league: applied.league },
            syncResultsAutosave: false,
            syncFifa16Db: true,
            eventReason: 'club_branding',
            extra: { ok: true, team: applied.team },
          };
        });
        return sendJson(response, result.status, result.body);
      } catch (error) {
        return sendJson(response, error.status ?? 400, { ok: false, error: error.message });
      }
    }
    if (pathname === '/api/fifa16/sync-status' && request.method === 'GET') {
      return sendJson(response, 200, { ok: true, status: { ...fifa16SyncStatus } });
    }
    if (pathname === '/api/fifa16/sync-db' && request.method === 'POST') {
      try {
        // Smart sync by default (only when the league fingerprint changed);
        // callers pass {"force": true} for an unconditional rebuild.
        let force = false;
        if ((request.headers['content-type'] || '').includes('application/json')) {
          try {
            const body = await readJson(request);
            force = Boolean(body?.force);
          } catch { /* empty or invalid body → smart sync */ }
        }
        const current = await readStateSafe();
        const trigger = triggerFifa16DbSync(current?.state, { force });
        return sendJson(response, 200, { ok: true, trigger, status: { ...fifa16SyncStatus } });
      } catch (err) {
        return sendJson(response, 500, { ok: false, error: err?.message || 'FIFA 16 Sync konnte nicht gestartet werden.' });
      }
    }
    if (pathname === '/api/career/export-fifa16' && request.method === 'GET') {
      try {
        const current = await readStateSafe();
        const league = current?.state?.league;
        const players = Array.isArray(current?.state?.players) ? current.state.players : [];
        if (!league) {
          return sendJson(response, 404, { error: 'Keine aktive Liga für den FIFA 16 Export gefunden.' });
        }
        const urlObj = new URL(request.url, 'http://127.0.0.1');
        const lobbyCode = urlObj.searchParams.get('lobby') || '';
        const lobby = lobbyCode
          ? (league.matchLobbies ?? []).find((l) => String(l.code || '').toUpperCase() === lobbyCode.toUpperCase()) || null
          : null;
        const pkg = buildFifa16ModPackage(league, players, { lobby });
        if (!pkg) {
          return sendJson(response, 500, { error: 'FIFA 16 Exportpaket konnte nicht erstellt werden.' });
        }
        const fileParam = String(urlObj.searchParams.get('file') || '').trim().toLowerCase();
        const fileMap = {
          teams: { filename: 'teams.txt', content: pkg.teamsTsv },
          players: { filename: 'players.txt', content: pkg.playersTsv },
          teamplayerlinks: { filename: 'teamplayerlinks.txt', content: pkg.teamPlayerLinksTsv },
          readme: { filename: 'README-FIFA16-MODDING.txt', content: pkg.readmeTxt },
        };
        if (fileParam && fileMap[fileParam]) {
          const picked = fileMap[fileParam];
          response.writeHead(200, {
            'content-type': 'text/plain; charset=utf-8',
            'content-disposition': `attachment; filename="${picked.filename}"`,
            'cache-control': 'no-store',
          });
          response.end(picked.content);
          return;
        }
        const download = urlObj.searchParams.get('download') === '1';
        if (download) {
          response.writeHead(200, {
            'content-type': 'application/json; charset=utf-8',
            'content-disposition': 'attachment; filename="super_league_fifa16_rdbm_pack.json"',
            'cache-control': 'no-store',
          });
          response.end(JSON.stringify(pkg, null, 2));
          return;
        }
        return sendJson(response, 200, pkg);
      } catch {
        return sendJson(response, 500, { error: 'FIFA 16 Export fehlgeschlagen.' });
      }
    }
    if (pathname === '/api/presence' && request.method === 'GET') {
      return sendJson(response, 200, { managerIds: activePresence() });
    }
    if (pathname === '/api/presence' && request.method === 'POST') {
      try {
        const body = await readJson(request);
        if (typeof body.sessionId !== 'string' || body.sessionId.length > 120 || typeof body.managerId !== 'string' || body.managerId.length > 120) {
          return sendJson(response, 400, { error: 'sessionId and managerId are required.' });
        }
        presence.set(body.sessionId, { managerId: body.managerId, seenAt: now() });
        broadcastSseEvent('presence', { managerIds: activePresence(), timestamp: now() });
        return sendJson(response, 200, { ok: true });
      } catch (error) {
        return sendJson(response, error.status ?? 400, { error: error.message });
      }
    }
    if (pathname === '/api/presence' && request.method === 'DELETE') {
      const sessionId = new URL(request.url, 'http://127.0.0.1').searchParams.get('sessionId');
      if (sessionId) {
        presence.delete(sessionId);
        broadcastSseEvent('presence', { managerIds: activePresence(), timestamp: now() });
      }
      return sendJson(response, 200, { ok: true });
    }

    const relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const target = path.resolve(absoluteRoot, relative);
    if (target === runtimePath || target.startsWith(`${runtimePath}${path.sep}`)) {
      response.writeHead(403).end('Forbidden');
      return;
    }
    if (!target.startsWith(`${absoluteRoot}${path.sep}`) && target !== absoluteRoot) {
      response.writeHead(403).end('Forbidden');
      return;
    }
    try {
      let fileTarget = target;
      let body;
      try {
        body = await readFile(fileTarget);
      } catch {
        const publicTarget = path.resolve(absoluteRoot, 'public', relative);
        if (!publicTarget.startsWith(`${absoluteRoot}${path.sep}`)) throw new Error('Forbidden');
        fileTarget = publicTarget;
        body = await readFile(fileTarget);
      }
      response.writeHead(200, { 'content-type': mime[path.extname(fileTarget)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
      response.end(body);
    } catch {
      response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Not found');
    }
  });

  if (enableAutoTimer) {
    const intervalMs = Math.max(250, Number(autoTimerIntervalMs) || DEFAULT_AUTO_TIMER_INTERVAL_MS);
    const timer = setInterval(() => {
      checkAutoTimer().catch(() => {});
    }, intervalMs);
    timer.unref?.();
    server.on('close', () => {
      clearInterval(timer);
    });
  }

  server.on('close', () => {
    for (const clientRes of [...sseClients]) {
      try { clientRes.end(); } catch { /* ignore */ }
    }
    sseClients.clear();
    tunnel.stop();
  });

  server.checkAutoTimer = checkAutoTimer;
  server.tunnelManager = tunnel;
  return server;
}
