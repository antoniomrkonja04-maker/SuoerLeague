// Career Phase State Machine, Lobby Join, Team Select & Phase-Gated Navigation
// 100% Browser + Node ESM safe (zero node:* imports, zero emojis).

import { isDraftComplete } from './calendar-core.mjs';
import { initPreseasonBidding } from './bidding-core.mjs';
import { clearClubCustomCrest, setClubCustomCrest } from './club-crests.mjs';
import { normalizeLeagueConfig, shuffle } from './league-core.mjs';
import { seedTeams } from './teams.mjs';

export const CAREER_PHASES = Object.freeze({
  LOBBY_JOIN: 'LOBBY_JOIN',
  TEAM_SELECT: 'TEAM_SELECT',
  SETTINGS: 'SETTINGS',
  PRESEASON_DRAFT: 'PRESEASON_DRAFT',
  PRESEASON_BIDDING: 'PRESEASON_BIDDING',
  SEASON: 'SEASON',
});

export function isSetupWizardPhase(phase) {
  return phase === CAREER_PHASES.LOBBY_JOIN
    || phase === CAREER_PHASES.TEAM_SELECT
    || phase === CAREER_PHASES.SETTINGS;
}

const VALID_CAREER_PHASES = new Set(Object.values(CAREER_PHASES));
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

const clone = (value) => (typeof structuredClone === 'function'
  ? structuredClone(value)
  : JSON.parse(JSON.stringify(value)));

function normalizeNowMs(now) {
  if (typeof now === 'number' && Number.isFinite(now)) return now;
  if (typeof now === 'string') {
    const parsed = Date.parse(now);
    if (Number.isFinite(parsed)) return parsed;
  }
  return Date.now();
}

function sanitizeRoomCodeLocal(rawCode = '') {
  const cleaned = String(rawCode ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return cleaned || 'SUPER-LEAGUE-26';
}

/**
 * Infers the active career phase, preserving backward compatibility for legacy saves
 * that lack an explicit `league.careerPhase`.
 */
export function inferCareerPhase(league, players = []) {
  if (!league || typeof league !== 'object') {
    return CAREER_PHASES.LOBBY_JOIN;
  }
  if (typeof league.careerPhase === 'string' && VALID_CAREER_PHASES.has(league.careerPhase)) {
    if (
      league.careerPhase === CAREER_PHASES.PRESEASON_DRAFT
      && (league.draft?.completed === true || isDraftComplete(league, players))
    ) {
      return CAREER_PHASES.SEASON;
    }
    return league.careerPhase;
  }
  return isDraftComplete(league, players)
    ? CAREER_PHASES.SEASON
    : CAREER_PHASES.PRESEASON_DRAFT;
}

/**
 * Returns the exact Set of allowed sidebar view keys for the current career phase.
 */
export function getAllowedViewsForPhase(league, players = []) {
  const phase = inferCareerPhase(league, players);
  const { tierCount } = normalizeLeagueConfig(league?.config || {});

  switch (phase) {
    case CAREER_PHASES.LOBBY_JOIN:
    case CAREER_PHASES.TEAM_SELECT:
    case CAREER_PHASES.SETTINGS:
      return new Set(['lobby']);
    case CAREER_PHASES.PRESEASON_DRAFT:
      return new Set(['draft', 'squad', 'finances', 'lobby']);
    case CAREER_PHASES.PRESEASON_BIDDING:
      return new Set(['bidding', 'squad', 'finances', 'lobby']);
    case CAREER_PHASES.SEASON:
    default:
      return new Set([
        'overview',
        'calendar',
        'lobby',
        'knockout',
        'squad',
        'dynamics',
        'finances',
        'trophies',
        'transfers',
        'free-agency',
        'scouting',
        'mail',
        'news',
        'table',
        'log',
        'club',
        ...(tierCount > 1 ? ['tiers'] : []),
      ]);
  }
}

function buildParticipantRecord(account, nowIso, existingTeamId = '', ready = false) {
  return {
    accountId: String(account?.id || account?.accountId || '').trim(),
    username: String(account?.username || 'Manager').trim() || 'Manager',
    role: account?.role === 'host' ? 'host' : 'member',
    joinedAt: nowIso,
    teamId: existingTeamId,
    ready: Boolean(ready && existingTeamId),
  };
}

function findParticipantIndex(participants = [], account = {}) {
  const accId = String(account?.id || account?.accountId || '').trim();
  const userLower = String(account?.username || '').trim().toLowerCase();
  return participants.findIndex((p) => {
    if (!p) return false;
    if (accId && p.accountId) return p.accountId === accId;
    return Boolean(userLower) && String(p.username || '').trim().toLowerCase() === userLower;
  });
}

function isTeamOwnedByAccount(team, account) {
  if (!team || !account) return false;
  const accId = String(account.id || account.accountId || '').trim();
  if (accId && team.ownerAccountId) {
    return team.ownerAccountId === accId;
  }
  const userLower = String(account.username || '').trim().toLowerCase();
  if (!userLower) return false;
  const ownerLower = String(team.ownerUsername || team.managerName || '').trim().toLowerCase();
  return Boolean(ownerLower) && ownerLower === userLower;
}

/**
 * Creates a new career in `LOBBY_JOIN` phase with normalized host configuration,
 * a 30-club selectable `teamPool`, and the host registered in `lobbyParticipants`.
 */
export function createCareerInLobby({
  name = 'Super League',
  season = '2026/27',
  config = {},
  inviteCode = 'SUPER-LEAGUE-26',
  hostAccount = null,
  allTeams = seedTeams,
  initialPhase = CAREER_PHASES.LOBBY_JOIN,
  wonderkidIntakeCount = 16,
  now = Date.now(),
} = {}) {
  const nowMs = normalizeNowMs(now);
  const nowIso = new Date(nowMs).toISOString();
  const normalizedConfig = normalizeLeagueConfig(config);
  const cleanInviteCode = sanitizeRoomCodeLocal(inviteCode);
  const poolSource = Array.isArray(allTeams) && allTeams.length ? allTeams : seedTeams;
  const teamPool = clone(poolSource);
  const resolvedInitialPhase = initialPhase === CAREER_PHASES.TEAM_SELECT
    ? CAREER_PHASES.TEAM_SELECT
    : CAREER_PHASES.LOBBY_JOIN;

  const lobbyParticipants = [];
  if (hostAccount && (hostAccount.id || hostAccount.username)) {
    lobbyParticipants.push(
      buildParticipantRecord(
        { ...hostAccount, role: hostAccount.role || 'host' },
        nowIso,
      ),
    );
  }

  return {
    id: `league-${nowMs}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: nowIso,
    name: String(name || 'Super League').trim() || 'Super League',
    season: String(season || '2026/27').trim() || '2026/27',
    careerPhase: resolvedInitialPhase,
    config: normalizedConfig,
    wonderkidIntakeCount: Math.max(4, Math.min(32, Number(wonderkidIntakeCount) || 16)),
    adminName: String(hostAccount?.username || 'Admin').trim() || 'Admin',
    adminTeamId: '',
    onlineLobby: {
      networkRoomName: cleanInviteCode,
      joinLocked: false,
    },
    lobbyParticipants,
    teamPool,
    teams: [],
    draft: {
      order: [],
      picks: [],
    },
    schedule: [],
    matchHistory: [],
    matchLobbies: [],
    customCrests: {},
    customPlayers: [],
    pendingActions: [],
    inboxMessages: [],
    playerDynamics: {},
    playerMorale: {},
    contracts: {},
  };
}

/**
 * Registers or updates a joined participant inside `league.lobbyParticipants`
 * during `LOBBY_JOIN` or `TEAM_SELECT`.
 */
export function registerParticipantInLobby(league, account, { now = Date.now() } = {}) {
  if (!league || typeof league !== 'object') {
    return { ok: false, league, error: 'Keine aktive Liga vorhanden.' };
  }
  const phase = inferCareerPhase(league);
  if (phase !== CAREER_PHASES.LOBBY_JOIN && phase !== CAREER_PHASES.TEAM_SELECT) {
    return { ok: false, league, error: 'Lobby-Beitritt ist nach Beginn der Pre-Season nicht mehr über diesen Schritt möglich.' };
  }
  if (!account || (!account.id && !account.username)) {
    return { ok: false, league, error: 'Ungültiges Manager-Konto.' };
  }

  const next = clone(league);
  next.lobbyParticipants = Array.isArray(next.lobbyParticipants) ? next.lobbyParticipants : [];
  const nowIso = new Date(normalizeNowMs(now)).toISOString();
  const existingIdx = findParticipantIndex(next.lobbyParticipants, account);
  const ownedTeam = (next.teams ?? []).find((t) => isTeamOwnedByAccount(t, account));

  if (existingIdx >= 0) {
    const prev = next.lobbyParticipants[existingIdx];
    next.lobbyParticipants[existingIdx] = {
      ...prev,
      accountId: String(account.id || prev.accountId || '').trim(),
      username: String(account.username || prev.username || 'Manager').trim(),
      role: account.role === 'host' ? 'host' : (prev.role === 'host' ? 'host' : 'member'),
      teamId: ownedTeam?.id || prev.teamId || '',
    };
    return { ok: true, league: next, participant: next.lobbyParticipants[existingIdx] };
  }

  const participant = buildParticipantRecord(account, nowIso, ownedTeam?.id || '');
  next.lobbyParticipants.push(participant);
  return { ok: true, league: next, participant };
}

/**
 * Advances the career from `LOBBY_JOIN` to `TEAM_SELECT`.
 */
export function advanceToTeamSelect(league) {
  if (!league || typeof league !== 'object') {
    return { ok: false, league, error: 'Keine aktive Liga vorhanden.' };
  }
  const phase = inferCareerPhase(league);
  if (phase !== CAREER_PHASES.LOBBY_JOIN) {
    return { ok: false, league, error: 'Karriere befindet sich nicht in der Beitrittsphase (LOBBY_JOIN).' };
  }
  const next = clone(league);
  if (!Array.isArray(next.teamPool) || !next.teamPool.length) {
    next.teamPool = clone(seedTeams);
  }
  next.careerPhase = CAREER_PHASES.TEAM_SELECT;
  return { ok: true, league: next };
}

/**
 * Advances the career from `TEAM_SELECT` to `SETTINGS` (host configures teams, tiers, budget).
 */
export function advanceToSettings(league) {
  if (!league || typeof league !== 'object') {
    return { ok: false, league, error: 'Keine aktive Liga vorhanden.' };
  }
  const phase = inferCareerPhase(league);
  if (phase !== CAREER_PHASES.TEAM_SELECT) {
    return { ok: false, league, error: 'Einstellungen können nur nach der Teamwahl (TEAM_SELECT) geöffnet werden.' };
  }
  const next = clone(league);
  next.careerPhase = CAREER_PHASES.SETTINGS;
  return { ok: true, league: next };
}

/**
 * Updates host-controlled league settings during `SETTINGS` (or `LOBBY_JOIN`/`TEAM_SELECT`)
 * and synchronizes claimed team budgets.
 */
export function updateCareerSettings(league, {
  name,
  season,
  config = {},
  inviteCode,
  wonderkidIntakeCount,
} = {}) {
  if (!league || typeof league !== 'object') {
    return { ok: false, league, error: 'Keine aktive Liga vorhanden.' };
  }
  const phase = inferCareerPhase(league);
  if (!isSetupWizardPhase(phase)) {
    return { ok: false, league, error: 'Liga-Einstellungen können nur während des Setups geändert werden.' };
  }

  const next = clone(league);
  const mergedConfig = normalizeLeagueConfig({
    ...(next.config || {}),
    ...(config && typeof config === 'object' ? config : {}),
  });
  const humanCount = (next.teams ?? []).filter((t) => t && t.managerType === 'human').length;
  if (mergedConfig.teamCount < humanCount) {
    const minEven = Math.min(30, humanCount % 2 === 0 ? humanCount : humanCount + 1);
    mergedConfig.teamCount = Math.max(8, minEven);
  }
  next.config = mergedConfig;

  if (typeof name === 'string' && name.trim()) {
    next.name = name.trim().slice(0, 64);
  }
  if (typeof season === 'string' && season.trim()) {
    next.season = season.trim().slice(0, 20);
  }
  if (wonderkidIntakeCount !== undefined && Number.isFinite(Number(wonderkidIntakeCount))) {
    next.wonderkidIntakeCount = Math.max(4, Math.min(32, Math.round(Number(wonderkidIntakeCount))));
  }
  if (typeof inviteCode === 'string' && inviteCode.trim()) {
    next.onlineLobby = {
      ...(next.onlineLobby || {}),
      networkRoomName: sanitizeRoomCodeLocal(inviteCode),
    };
  }
  for (const team of next.teams ?? []) {
    if (team) {
      team.budget = mergedConfig.startingBudget;
    }
  }
  return { ok: true, league: next };
}

function applyInlineTeamBranding(league, teamId, branding = {}) {
  let next = clone(league);
  const crestInput = branding.customCrestUrl ?? branding.customCrestDataUrl;
  if (branding.clearCrest === true) {
    const cleared = clearClubCustomCrest(next, teamId);
    if (!cleared.ok) return { ok: false, error: 'Vereinswappen konnte nicht zurückgesetzt werden.' };
    next = cleared.league;
  } else if (typeof crestInput === 'string' && crestInput.trim()) {
    const applied = setClubCustomCrest(next, teamId, crestInput);
    if (applied.error) return { ok: false, error: applied.error };
    next = applied.league;
  }

  const team = (next.teams ?? []).find((t) => t && t.id === teamId);
  if (!team) return { ok: false, error: 'Ausgewählter Verein nicht gefunden.' };

  const rawName = branding.clubName !== undefined ? branding.clubName : branding.name;
  if (rawName !== undefined) {
    const cleanName = String(rawName ?? '').trim();
    if (cleanName.length < 2 || cleanName.length > 45) {
      return { ok: false, error: 'Vereinsname muss zwischen 2 und 45 Zeichen lang sein.' };
    }
    team.name = cleanName;
  }

  const rawCode = branding.shortName !== undefined ? branding.shortName : branding.code;
  if (rawCode !== undefined) {
    const cleanCode = String(rawCode ?? '').trim().toUpperCase();
    if (cleanCode) {
      if (!/^[A-Z0-9]{2,5}$/.test(cleanCode)) {
        return { ok: false, error: 'Vereinskürzel darf nur 2–5 Buchstaben oder Ziffern enthalten.' };
      }
      team.code = cleanCode;
      team.shortName = cleanCode;
    }
  }

  if (branding.primaryColor !== undefined) {
    const c = String(branding.primaryColor ?? '').trim();
    if (c) {
      if (!HEX_COLOR_RE.test(c)) {
        return { ok: false, error: 'Primärfarbe muss ein gültiger Hex-Farbcode sein (z. B. #E8FF00).' };
      }
      team.primaryColor = c.toUpperCase();
    }
  }

  if (branding.secondaryColor !== undefined) {
    const c = String(branding.secondaryColor ?? '').trim();
    if (c) {
      if (!HEX_COLOR_RE.test(c)) {
        return { ok: false, error: 'Sekundärfarbe muss ein gültiger Hex-Farbcode sein (z. B. #0A1633).' };
      }
      team.secondaryColor = c.toUpperCase();
    }
  }

  return { ok: true, league: next, team };
}

/**
 * Claims or switches a club from `teamPool` during `TEAM_SELECT`, preventing club theft,
 * enforcing `config.teamCount`, and applying optional club branding.
 */
export function claimTeamInCareer(league, account, teamId, branding = {}) {
  if (!league || typeof league !== 'object') {
    return { ok: false, league, error: 'Keine aktive Liga vorhanden.' };
  }
  const phase = inferCareerPhase(league);
  if (phase !== CAREER_PHASES.TEAM_SELECT) {
    return { ok: false, league, error: 'Teamwahl ist nur in der Phase TEAM_SELECT möglich.' };
  }
  if (!account || (!account.id && !account.username)) {
    return { ok: false, league, error: 'Ungültiges Manager-Konto.' };
  }
  const cleanTeamId = String(teamId || '').trim();
  if (!cleanTeamId) {
    return { ok: false, league, error: 'Bitte wähle einen Verein aus.' };
  }

  const pool = Array.isArray(league.teamPool) && league.teamPool.length ? league.teamPool : seedTeams;
  const poolTeam = pool.find((t) => t && t.id === cleanTeamId);
  if (!poolTeam) {
    return { ok: false, league, error: 'Ausgewählter Verein existiert nicht im Team-Pool.' };
  }

  const cfg = normalizeLeagueConfig(league.config || {});
  const currentTeams = Array.isArray(league.teams) ? league.teams : [];
  const existingTarget = currentTeams.find((t) => t && t.id === cleanTeamId);

  if (existingTarget && !isTeamOwnedByAccount(existingTarget, account)) {
    return {
      ok: false,
      conflict: true,
      league,
      error: `Dieser Verein gehört bereits @${existingTarget.ownerUsername || existingTarget.managerName || 'einem anderen Manager'}.`,
    };
  }

  const previousMine = currentTeams.find((t) => isTeamOwnedByAccount(t, account));
  if (!previousMine && currentTeams.length >= cfg.teamCount) {
    return {
      ok: false,
      conflict: true,
      league,
      error: `Maximale Teamanzahl (${cfg.teamCount}) bereits durch menschliche Manager belegt.`,
    };
  }

  let next = clone(league);
  next.teams = Array.isArray(next.teams) ? next.teams : [];

  // Release previously claimed club if switching to a different club
  if (previousMine && previousMine.id !== cleanTeamId) {
    if (next.customCrests && typeof next.customCrests === 'object') {
      delete next.customCrests[previousMine.id];
    }
    next.teams = next.teams.filter((t) => t && t.id !== previousMine.id);
  }

  const isHost = account.role === 'host';
  const username = String(account.username || 'Manager').trim() || 'Manager';
  const accId = String(account.id || account.accountId || '').trim();

  const existingIdx = next.teams.findIndex((t) => t && t.id === cleanTeamId);
  const baseClaimedTeam = {
    ...clone(poolTeam),
    managerType: 'human',
    managerName: username,
    ...(accId ? { ownerAccountId: accId } : {}),
    ownerUsername: username,
    budget: cfg.startingBudget,
    ...(isHost ? { isAdmin: true } : {}),
  };

  if (existingIdx >= 0) {
    next.teams[existingIdx] = { ...next.teams[existingIdx], ...baseClaimedTeam };
  } else {
    next.teams.push(baseClaimedTeam);
  }

  if (isHost) {
    next.adminTeamId = cleanTeamId;
    next.adminName = username;
  }

  // Ensure participant entry is registered, linked to this teamId, and marked ready when confirmed
  next.lobbyParticipants = Array.isArray(next.lobbyParticipants) ? next.lobbyParticipants : [];
  const partIdx = findParticipantIndex(next.lobbyParticipants, account);
  if (partIdx >= 0) {
    next.lobbyParticipants[partIdx] = {
      ...next.lobbyParticipants[partIdx],
      teamId: cleanTeamId,
      ready: true,
    };
  } else {
    next.lobbyParticipants.push(buildParticipantRecord(account, new Date().toISOString(), cleanTeamId, true));
  }

  if (branding && typeof branding === 'object' && Object.keys(branding).length > 0) {
    const branded = applyInlineTeamBranding(next, cleanTeamId, branding);
    if (!branded.ok) {
      return { ok: false, league, error: branded.error };
    }
    next = branded.league;
  }

  const finalTeam = next.teams.find((t) => t && t.id === cleanTeamId);
  return { ok: true, league: next, team: finalTeam };
}

/**
 * Transitions `TEAM_SELECT` -> `PRESEASON_BIDDING` or `PRESEASON_DRAFT`:
 * fills remaining `config.teamCount - humanCount` slots with CPU teams from `teamPool`
 * using `config.startingBudget`, and initializes either Bidding or shuffled Snake Draft order.
 */
export function startPreseasonAcquisition(league, { now = Date.now(), random = Math.random } = {}) {
  if (!league || typeof league !== 'object') {
    return { ok: false, league, error: 'Keine aktive Liga vorhanden.' };
  }
  const phase = inferCareerPhase(league);
  if (phase !== CAREER_PHASES.TEAM_SELECT && phase !== CAREER_PHASES.SETTINGS) {
    return { ok: false, league, error: 'Pre-Season kann nur aus der Teamwahl oder den Einstellungen gestartet werden.' };
  }

  const cfg = normalizeLeagueConfig(league.config || {});
  const pool = Array.isArray(league.teamPool) && league.teamPool.length ? league.teamPool : seedTeams;

  let next = clone(league);
  next.config = cfg;
  const claimedTeams = [];
  const seenIds = new Set();

  for (const t of next.teams ?? []) {
    if (!t || !t.id || seenIds.has(t.id)) continue;
    seenIds.add(t.id);
    claimedTeams.push({
      ...t,
      managerType: t.managerType === 'cpu' ? 'cpu' : 'human',
      budget: cfg.startingBudget,
    });
  }

  const slotsNeeded = Math.max(0, cfg.teamCount - claimedTeams.length);
  const availableCpuPool = pool.filter((t) => t && t.id && !seenIds.has(t.id));
  const cpuTeams = [];

  for (let idx = 0; idx < slotsNeeded; idx += 1) {
    const src = availableCpuPool[idx] || {
      id: `cpu-club-${idx + 1}`,
      country: 'ger',
      name: `Super League Club ${idx + 1}`,
      league: 'Super League',
      custom: true,
    };
    seenIds.add(src.id);
    cpuTeams.push({
      ...clone(src),
      managerType: 'cpu',
      managerName: `CPU ${idx + 1}`,
      budget: cfg.startingBudget,
    });
  }

  next.teams = [...claimedTeams.slice(0, cfg.teamCount), ...cpuTeams].slice(0, cfg.teamCount);

  if (!next.adminTeamId) {
    const adminTeam = next.teams.find((t) => t.isAdmin) || next.teams.find((t) => t.managerType === 'human');
    if (adminTeam) {
      next.adminTeamId = adminTeam.id;
      next.adminName = adminTeam.managerName || next.adminName || 'Admin';
    }
  }

  if (cfg.acquisitionMode === 'bidding') {
    next = initPreseasonBidding(next, { now, startingBudget: cfg.startingBudget });
    return { ok: true, league: next };
  }

  next.careerPhase = CAREER_PHASES.PRESEASON_DRAFT;
  next.draft = {
    order: shuffle(next.teams.map((t) => t.id), random),
    picks: [],
  };
  return { ok: true, league: next };
}
