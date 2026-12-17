// Multiplayer Synchronous Daily Progression Engine (FM Online + NBA 2K MyNBA Online)
// 100% Browser + Node ESM safe (zero node:* imports, zero emojis).

import {
  SEASON_START,
  recordMatchToPlayerStats,
  simulateFixture,
  teamStrength,
} from './calendar-core.mjs';
import { canAdminSimulate, getHumanManagerTeams } from './sim-consent-core.mjs';
import { getTeamRoster, resolveLeagueAdminTeam } from './squad-core.mjs';
import { getNextOpenMatchdayDate } from './matchday-core.mjs';
import {
  calculatePlayerMarketValue,
  diffCalendarDays,
  evaluateCpuOfferResponse,
  isTransferWindowOpen,
  normalizeCanonicalPosition,
  processPendingTransferResponses,
} from './transfer-core.mjs';
import { adjustClubRelationship } from './club-relations-core.mjs';
import { getClubTrophyPrestigeBonus } from './trophy-hall-core.mjs';
import {
  evaluateContractDemand,
  getPlayerDemandProfile,
  normalizeBiddingRole,
} from './bidding-core.mjs';
import { getTeamFinanceSummary } from './mail-finance-agent.mjs';
import { analyzeTeamPositionNeeds } from './transfer-core.mjs';
import { simulateLowerTiersThroughDate } from './tiers-core.mjs';
import { advanceScoutingAssignments } from './scouting-talent-core.mjs';
import { advanceScoutContractsAndOffers } from './scouts-core.mjs';
import { evaluateActiveBonusClauses } from './face2face-core.mjs';
import {
  DEFAULT_MORALE_SCORE,
  evaluateAllTeamsMorale,
  getMoraleStatus,
  getPlayerMorale,
  isPlayerInSigningGracePeriod,
} from './player-morale-core.mjs';
import { handleCoreGroupConflict, tickAllSocialGroupsMutable, tickSocialGroups } from './social-groups-core.mjs';
import { addIsoDays, formatGermanDate, isValidIsoDate } from './time-sim-core.mjs';

export const DEFAULT_PHASE_DURATION_MS = 60 * 60 * 1000;
export const MAX_INBOX_MESSAGES_PER_CLUB = 60;
export const MIN_SELLER_SQUAD_SIZE = 16;
export const MAX_CPU_BUYER_SQUAD_SIZE = 30;

export const PROMISED_ROLES = Object.freeze([
  'Schlüsselspieler',
  'Wichtig',
  'Rotation',
  'Perspektivspieler',
]);

export const INBOX_CATEGORIES = Object.freeze([
  'TRANSFER',
  'MORALE',
  'MATCH_REPORT',
  'DAILY_RECAP',
  'SCOUTING',
  'CONTRACTS',
]);

const VALID_SYNC_TRIGGERS = Object.freeze(['TIMER', 'ALL_READY', 'ADMIN_FORCE']);

const ROLE_SCORE = Object.freeze({
  'Schlüsselspieler': 100,
  'Wichtig': 78,
  'Rotation': 52,
  'Perspektivspieler': 30,
});

const ROLE_EXPECTED_SHARE = Object.freeze({
  'Schlüsselspieler': 0.75,
  'Wichtig': 0.55,
  'Rotation': 0.30,
  'Perspektivspieler': 0.10,
});

const INJURY_TYPES = Object.freeze([
  { label: 'Muskelzerrung', days: 7 },
  { label: 'Oberschenkelprellung', days: 4 },
  { label: 'Sprunggelenksdehnung', days: 10 },
  { label: 'Wadenprobleme', days: 5 },
]);

const clone = (value) => (typeof structuredClone === 'function'
  ? structuredClone(value)
  : JSON.parse(JSON.stringify(value)));

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const round1 = (value) => Math.round((Number(value) || 0) * 10) / 10;

function normalizeNowMs(now) {
  if (typeof now === 'number' && Number.isFinite(now)) return now;
  if (typeof now === 'string') {
    const parsed = Date.parse(now);
    if (Number.isFinite(parsed)) return parsed;
  }
  return Date.now();
}

function hashString(input = '') {
  const s = String(input);
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function normalizePromisedRole(rawRole) {
  const clean = String(rawRole || '').trim();
  if (!clean) return '';
  if (PROMISED_ROLES.includes(clean)) return clean;
  const lower = clean.toLowerCase();
  if (lower === 'schluesselspieler' || lower === 'schlüsselspieler' || lower === 'crucial') return 'Schlüsselspieler';
  if (lower === 'wichtig' || lower === 'stammspieler' || lower === 'important') return 'Wichtig';
  if (lower === 'rotation' || lower === 'rotationsspieler') return 'Rotation';
  if (lower === 'perspektivspieler' || lower === 'prospect') return 'Perspektivspieler';
  return '';
}

function defaultRoleForRating(rating = 78) {
  const r = Number(rating) || 78;
  if (r >= 85) return 'Schlüsselspieler';
  if (r >= 80) return 'Wichtig';
  if (r >= 74) return 'Rotation';
  return 'Perspektivspieler';
}

function findTeam(league, teamId) {
  return (league?.teams ?? []).find((t) => t.id === teamId) || null;
}

function findPick(league, playerId) {
  return (league?.draft?.picks ?? []).find((p) => p.playerId === playerId) || null;
}

function resolveAdminUserIds(league) {
  const result = [];
  const seen = new Set();
  const pushUnique = (val) => {
    const s = String(val || '').trim();
    if (!s) return;
    const key = s.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(s);
    }
  };

  if (Array.isArray(league?.gameSession?.adminUserIds)) {
    for (const entry of league.gameSession.adminUserIds) pushUnique(entry);
  }
  const primaryAdmin = resolveLeagueAdminTeam(league);
  if (primaryAdmin) {
    pushUnique(primaryAdmin.id);
    if (primaryAdmin.managerName) pushUnique(primaryAdmin.managerName);
  }
  if (league?.adminTeamId) pushUnique(league.adminTeamId);
  if (league?.adminName) pushUnique(league.adminName);
  for (const team of league?.teams ?? []) {
    if (team?.isAdmin === true) {
      pushUnique(team.id);
      if (team.managerName) pushUnique(team.managerName);
    }
  }
  return result;
}

function isProtectedInboxMessage(msg) {
  if (!msg || typeof msg !== 'object') return false;
  if (msg.resolved) return false;
  const hasActions = Array.isArray(msg.actions) && msg.actions.length > 0;
  return hasActions && (msg.category === 'TRANSFER' || msg.category === 'MORALE');
}

function inboxPrunePriority(msg) {
  // Lower score = pruned first when a club exceeds MAX_INBOX_MESSAGES_PER_CLUB
  if (!msg) return 0;
  if (isProtectedInboxMessage(msg)) return 100;
  const cat = String(msg.category || '');
  const isRead = Boolean(msg.isRead);
  if (cat === 'DAILY_RECAP') return isRead ? 10 : 25;
  if (cat === 'MATCH_REPORT') return isRead ? 15 : 30;
  if (cat === 'SCOUTING' || cat === 'CONTRACTS') return isRead ? 20 : 45;
  if (msg.resolved) return isRead ? 18 : 35;
  return isRead ? 40 : 60;
}

export function pruneInboxMessagesForClubs(messages, maxPerClub = MAX_INBOX_MESSAGES_PER_CLUB) {
  if (!Array.isArray(messages) || messages.length === 0) return [];
  const cap = Math.max(10, Number(maxPerClub) || MAX_INBOX_MESSAGES_PER_CLUB);
  const byClub = new Map();
  for (let i = 0; i < messages.length; i += 1) {
    const msg = messages[i];
    const key = String(msg?.recipientTeamId || '__global__');
    if (!byClub.has(key)) byClub.set(key, []);
    byClub.get(key).push({ msg, idx: i });
  }

  const keepIndices = new Set();
  for (const entries of byClub.values()) {
    if (entries.length <= cap) {
      for (const e of entries) keepIndices.add(e.idx);
      continue;
    }
    const protectedEntries = [];
    const evictableEntries = [];
    for (const e of entries) {
      if (isProtectedInboxMessage(e.msg)) protectedEntries.push(e);
      else evictableEntries.push(e);
    }
    for (const e of protectedEntries) keepIndices.add(e.idx);

    const remainingSlots = Math.max(0, cap - protectedEntries.length);
    if (remainingSlots > 0) {
      // Keep highest priority and newest (lower idx = newer since unshifted)
      evictableEntries.sort((a, b) => {
        const prioDiff = inboxPrunePriority(b.msg) - inboxPrunePriority(a.msg);
        if (prioDiff !== 0) return prioDiff;
        return a.idx - b.idx;
      });
      for (let i = 0; i < Math.min(remainingSlots, evictableEntries.length); i += 1) {
        keepIndices.add(evictableEntries[i].idx);
      }
    }
  }

  return messages.filter((_, idx) => keepIndices.has(idx));
}

function pushInboxMessageMutable(league, msg) {
  league.inboxMessages ??= [];
  const idx = league.inboxMessages.findIndex((m) => m.id === msg.id);
  if (idx >= 0) {
    league.inboxMessages[idx] = msg;
  } else {
    league.inboxMessages.unshift(msg);
  }
  league.inboxMessages = pruneInboxMessagesForClubs(league.inboxMessages, MAX_INBOX_MESSAGES_PER_CLUB);
}

function computeClubPrestigeScore(league, teamId) {
  const team = findTeam(league, teamId);
  if (!team) return 60;
  const trophyBonus = getClubTrophyPrestigeBonus(league, teamId);
  if (Number.isFinite(Number(team.prestige))) {
    return clamp(Math.round(Number(team.prestige) + trophyBonus), 10, 100);
  }
  const str = Number.isFinite(Number(team.baseStrength))
    ? Number(team.baseStrength)
    : teamStrength(league, teamId);
  const budgetBonus = Math.min(18, Math.max(0, (Number(team.budget) || 100) / 18));
  return clamp(Math.round((str - 58) * 2.4 + budgetBonus + trophyBonus), 40, 100);
}

function computePackageScore(league, candidate, maxSalary) {
  const safeMaxSalary = Math.max(1, Number(maxSalary) || 1);
  const salaryScore = clamp((Number(candidate.salary) / safeMaxSalary) * 100, 0, 100);
  const roleScore = ROLE_SCORE[candidate.promisedRole] ?? 52;
  const clubPrestigeScore = computeClubPrestigeScore(league, candidate.buyerTeamId);
  const totalScore = Number((salaryScore * 0.45 + roleScore * 0.35 + clubPrestigeScore * 0.20).toFixed(2));
  return {
    salaryScore: Number(salaryScore.toFixed(2)),
    roleScore,
    clubPrestigeScore,
    totalScore,
  };
}

function countCompletedTeamMatches(league, teamId) {
  if (!league || !teamId) return 0;
  const fromSchedule = (league.schedule ?? []).filter(
    (f) => f && f.status === 'completed' && (f.homeId === teamId || f.awayId === teamId),
  ).length;
  const fromHistory = (league.matchHistory ?? []).filter(
    (m) => m && (m.homeId === teamId || m.awayId === teamId),
  ).length;
  return Math.max(fromSchedule, fromHistory);
}

function syncDynamicsToMoraleMutable(league, playerId, teamId, dyn, currentDate) {
  league.playerMorale ??= {};
  const existing = getPlayerMorale(league, playerId, teamId);
  existing.teamId = teamId || existing.teamId;
  existing.score = clamp(Math.round(dyn.morale), 0, 100);
  existing.status = getMoraleStatus(existing.score);
  existing.transferListed = Boolean(dyn.transferListed);
  if (dyn.promisedPlaytimeUntil) {
    existing.promisedPlaytimeUntil = dyn.promisedPlaytimeUntil;
  }
  if (dyn.joinedAtDate) {
    existing.joinedAtDate = dyn.joinedAtDate;
  }
  if (currentDate) existing.lastEvaluatedDate = currentDate;
  league.playerMorale[playerId] = existing;
}

function createRivalInterestForListedPlayerMutable(league, sellerTeam, player, { syncDate, nowIso }) {
  const rivals = (league.teams ?? []).filter((t) => t.id !== sellerTeam.id && t.managerType === 'cpu');
  const fallback = (league.teams ?? []).filter((t) => t.id !== sellerTeam.id);
  const pool = rivals.length ? rivals : fallback;
  if (!pool.length) return null;

  const h = hashString(`listed-interest:${player.id}:${sellerTeam.id}:${syncDate}`);
  const buyer = pool[h % pool.length];
  const marketValue = calculatePlayerMarketValue({
    rating: Number(player.rating) || 80,
    position: player.position || 'CM',
    age: player.age ?? null,
    potential: player.potential ?? null,
  });
  const fee = Math.max(6, Math.round(marketValue * 0.92));
  const salary = Math.max(1.2, round1(marketValue * 0.10));
  const promisedRole = defaultRoleForRating(player.rating);
  const bidId = `bid-listed-${buyer.id}-${player.id}-${syncDate.replace(/[^0-9]/g, '')}`;

  league.openBids ??= [];
  if (league.openBids.some((b) => b.id === bidId && b.status === 'OPEN')) {
    return null;
  }

  const bid = {
    id: bidId,
    buyerTeamId: buyer.id,
    buyerTeamName: buyer.name,
    sellerTeamId: sellerTeam.id,
    sellerTeamName: sellerTeam.name,
    playerId: player.id,
    playerName: player.name || player.playerName || player.id,
    position: player.position || 'CM',
    rating: Number(player.rating) || 80,
    fee,
    salary,
    promisedRole,
    status: 'OPEN',
    waitingOnTeamId: sellerTeam.id,
    round: 1,
    source: 'transfer-list-interest',
    createdDate: syncDate,
    createdAt: nowIso,
  };
  league.openBids.push(bid);

  const inboxMsg = {
    id: `inbox-transfer-listed-${bidId}`,
    category: 'TRANSFER',
    recipientTeamId: sellerTeam.id,
    senderTeamId: buyer.id,
    senderName: `${buyer.name} (Transferanfrage)`,
    title: `Interesse an ${bid.playerName}: ${fee} Mio. EUR von ${buyer.name}`,
    body: `${buyer.name} reagiert auf die Transferlistung von ${bid.playerName} (${bid.position}, OVR ${bid.rating}) und bietet ${fee} Mio. EUR Ablöse sowie ${salary} Mio. EUR Gehalt (${promisedRole}).`,
    date: syncDate,
    createdAt: nowIso,
    isRead: false,
    resolved: false,
    actions: ['ACCEPT', 'REJECT', 'NEGOTIATE'],
    meta: {
      bidId: bid.id,
      buyerTeamId: buyer.id,
      buyerTeamName: buyer.name,
      sellerTeamId: sellerTeam.id,
      sellerTeamName: sellerTeam.name,
      playerId: bid.playerId,
      playerName: bid.playerName,
      position: bid.position,
      rating: bid.rating,
      fee,
      salary,
      promisedRole,
      source: 'transfer-list-interest',
    },
  };
  pushInboxMessageMutable(league, inboxMsg);
  return inboxMsg;
}

/**
 * Ensures `league.gameSession`, `pendingActions`, `playerDynamics`, `inboxMessages`, and `openBids` exist and are normalized.
 */
export function ensureGameSession(league, { now = Date.now() } = {}) {
  if (!league || typeof league !== 'object') {
    return { league: null, gameSession: null };
  }

  const next = clone(league);
  const nowMs = normalizeNowMs(now);
  const existing = next.gameSession && typeof next.gameSession === 'object' ? next.gameSession : {};

  const currentDate = isValidIsoDate(existing.currentDate)
    ? existing.currentDate
    : (isValidIsoDate(next.currentDate) ? next.currentDate : SEASON_START);

  const phaseDurationMs = Number.isFinite(Number(existing.phaseDurationMs)) && Number(existing.phaseDurationMs) > 0
    ? Number(existing.phaseDurationMs)
    : DEFAULT_PHASE_DURATION_MS;

  const phaseStartedAt = Number.isFinite(Number(existing.phaseStartedAt))
    ? Number(existing.phaseStartedAt)
    : nowMs;

  const phaseEndTime = Number.isFinite(Number(existing.phaseEndTime))
    ? Number(existing.phaseEndTime)
    : phaseStartedAt + phaseDurationMs;

  const humanIds = new Set(getHumanManagerTeams(next).map((t) => t.id));
  const rawReady = Array.isArray(existing.readyPlayers) ? existing.readyPlayers : [];
  const readyPlayers = [...new Set(
    rawReady
      .map((id) => String(id || '').trim())
      .filter((id) => id && (humanIds.size === 0 || humanIds.has(id))),
  )];

  const adminUserIds = resolveAdminUserIds(next);

  next.currentDate = currentDate;
  if (next.currentHour === undefined || next.currentHour === null) {
    next.currentHour = 9;
  }

  next.gameSession = {
    currentDate,
    phaseDurationMs,
    phaseStartedAt,
    phaseEndTime,
    readyPlayers,
    adminUserIds,
    isSimulating: Boolean(existing.isSimulating),
    dayNumber: Number.isInteger(existing.dayNumber) && existing.dayNumber >= 1 ? existing.dayNumber : 1,
    lastSyncTriggeredBy: existing.lastSyncTriggeredBy || null,
    lastSyncAt: existing.lastSyncAt || null,
    lastDailyRecap: existing.lastDailyRecap || null,
  };

  next.pendingActions = Array.isArray(next.pendingActions) ? next.pendingActions : [];
  next.playerDynamics = (next.playerDynamics && typeof next.playerDynamics === 'object' && !Array.isArray(next.playerDynamics))
    ? next.playerDynamics
    : {};
  next.inboxMessages = Array.isArray(next.inboxMessages) ? next.inboxMessages : [];
  next.openBids = Array.isArray(next.openBids) ? next.openBids : [];

  return { league: next, gameSession: next.gameSession };
}

/**
 * Checks whether `managerTeamId` (or manager name) has Liga-Admin privileges.
 */
export function isLeagueAdmin(league, managerTeamId) {
  if (!league || !managerTeamId) return false;
  if (canAdminSimulate(league, managerTeamId)) return true;

  const needle = String(managerTeamId).trim().toLowerCase();
  const team = findTeam(league, managerTeamId);
  if (team?.isAdmin === true) return true;

  const adminIds = Array.isArray(league?.gameSession?.adminUserIds)
    ? league.gameSession.adminUserIds.map((v) => String(v || '').trim().toLowerCase()).filter(Boolean)
    : [];

  if (adminIds.includes(needle)) return true;
  if (team?.managerName && adminIds.includes(String(team.managerName).trim().toLowerCase())) {
    return true;
  }
  return false;
}

/**
 * Toggles a human manager's ready state for the next daily sync.
 * If `autoSyncIfAllReady` is true and all humans are ready, immediately executes `processNextDaySync`.
 */
export function setPlayerReadyState(
  league,
  teamId,
  isReady = true,
  { now = Date.now(), autoSyncIfAllReady = false, playerPool = [] } = {},
) {
  if (!league || typeof league !== 'object') {
    return {
      league,
      error: 'Keine aktive Liga vorhanden.',
      readyCount: 0,
      totalHumans: 0,
      allReady: false,
      synced: false,
      syncResult: null,
    };
  }

  const ensured = ensureGameSession(league, { now });
  const next = ensured.league;
  const humans = getHumanManagerTeams(next);
  const humanIds = new Set(humans.map((t) => t.id));
  const totalHumans = humans.length;

  if (!teamId || !humanIds.has(teamId)) {
    const currentReady = next.gameSession.readyPlayers.length;
    return {
      league: next,
      error: 'Nur ein menschlicher Manager dieser Liga kann den Bereit-Status ändern.',
      readyCount: currentReady,
      totalHumans,
      allReady: false,
      synced: false,
      syncResult: null,
    };
  }

  if (next.gameSession.isSimulating) {
    const currentReady = next.gameSession.readyPlayers.length;
    return {
      league: next,
      error: 'Die Tagessimulation läuft bereits. Bitte kurz warten.',
      locked: true,
      readyCount: currentReady,
      totalHumans,
      allReady: false,
      synced: false,
      syncResult: null,
    };
  }

  const readySet = new Set(next.gameSession.readyPlayers);
  if (isReady) {
    readySet.add(teamId);
  } else {
    readySet.delete(teamId);
  }
  next.gameSession.readyPlayers = [...readySet].filter((id) => humanIds.has(id));

  const readyCount = next.gameSession.readyPlayers.length;
  const allReady = totalHumans > 0 && readyCount >= totalHumans;

  if (autoSyncIfAllReady && allReady) {
    const syncResult = processNextDaySync(next, {
      triggeredBy: 'ALL_READY',
      actorTeamId: teamId,
      playerPool,
      now,
    });
    if (syncResult.error) {
      return {
        league: next,
        error: syncResult.error,
        readyCount,
        totalHumans,
        allReady,
        synced: false,
        syncResult,
      };
    }
    return {
      league: syncResult.league,
      readyCount,
      totalHumans,
      allReady: true,
      synced: true,
      syncResult,
    };
  }

  return {
    league: next,
    readyCount,
    totalHumans,
    allReady,
    synced: false,
    syncResult: null,
  };
}

/**
 * Queues a player action (`TRANSFER_BID`, `TRANSFER_RESPONSE`, `LINEUP_UPDATE`) for execution at the next daily sync.
 */
export function queuePendingAction(league, action, { now = Date.now() } = {}) {
  if (!league || typeof league !== 'object') {
    return { league, error: 'Keine aktive Liga vorhanden.' };
  }

  const ensured = ensureGameSession(league, { now });
  const next = ensured.league;

  if (next.gameSession.isSimulating) {
    return {
      league: next,
      error: 'Aktionen sind während der laufenden Tagessimulation gesperrt.',
      locked: true,
    };
  }

  if (!action || typeof action !== 'object' || !action.type) {
    return { league: next, error: 'Ungültige Aktion für die Warteschlange.' };
  }

  const nowMs = normalizeNowMs(now);
  const nowIso = new Date(nowMs).toISOString();
  const seq = next.pendingActions.length + 1;

  if (action.type === 'TRANSFER_BID') {
    const syncDateNow = next.gameSession?.currentDate || next.currentDate || '';
    if (syncDateNow && !isTransferWindowOpen(syncDateNow)) {
      return {
        league: next,
        error: 'Das Transferfenster ist geschlossen. Neue Transfergebote sind nur vom 1. Juli–31. August und 1.–31. Januar möglich.',
        windowClosed: true,
      };
    }

    const buyerTeamId = String(action.buyerTeamId || action.actorTeamId || '').trim();
    const sellerTeamId = String(action.sellerTeamId || '').trim();
    const playerId = String(action.playerId || '').trim();
    const fee = Number(action.fee);
    const promisedRole = normalizePromisedRole(action.promisedRole);

    const buyer = findTeam(next, buyerTeamId);
    const seller = findTeam(next, sellerTeamId);
    if (!buyer || !seller) {
      return { league: next, error: 'Käufer- oder Verkäuferverein wurde nicht gefunden.' };
    }
    if (buyerTeamId === sellerTeamId) {
      return { league: next, error: 'Du kannst kein Transferangebot für deinen eigenen Verein abgeben.' };
    }

    const pick = findPick(next, playerId);
    if (!pick || pick.teamId !== sellerTeamId) {
      return { league: next, error: 'Der gewählte Spieler steht nicht im Kader des Zielvereins.' };
    }

    if (!Number.isFinite(fee) || fee < 0) {
      return { league: next, error: 'Bitte eine gültige Ablösesumme (>= 0 Mio. EUR) angeben.' };
    }
    if (Number.isFinite(buyer.budget) && fee > buyer.budget) {
      return { league: next, error: `Das Budget (${buyer.budget} Mio. EUR) reicht für ${fee} Mio. EUR nicht aus.` };
    }

    if (!promisedRole) {
      return {
        league: next,
        error: `Ungültige Kaderrolle. Erlaubt: ${PROMISED_ROLES.join(', ')}.`,
      };
    }

    const rawSalary = action.salary !== undefined && action.salary !== null && action.salary !== ''
      ? Number(action.salary)
      : Math.max(1, round1(Math.max(10, fee) * 0.09));
    if (!Number.isFinite(rawSalary) || rawSalary <= 0) {
      return { league: next, error: 'Bitte ein gültiges Jahresgehalt (> 0 Mio. EUR) angeben.' };
    }

    const entry = {
      id: action.id || `act-bid-${buyerTeamId}-${playerId}-${nowMs}-${seq}`,
      type: 'TRANSFER_BID',
      status: 'QUEUED',
      actorTeamId: buyerTeamId,
      buyerTeamId,
      buyerTeamName: buyer.name,
      sellerTeamId,
      sellerTeamName: seller.name,
      playerId,
      playerName: pick.playerName || pick.name || playerId,
      position: pick.position || 'CM',
      rating: Number(pick.rating) || 80,
      fee: round1(fee),
      salary: round1(rawSalary),
      promisedRole,
      queuedAt: nowIso,
      queuedDate: next.gameSession.currentDate,
    };

    next.pendingActions = next.pendingActions.filter(
      (a) => !(a.status === 'QUEUED' && a.type === 'TRANSFER_BID' && a.buyerTeamId === buyerTeamId && a.playerId === playerId),
    );
    next.pendingActions.push(entry);
    return { league: next, action: entry };
  }

  if (action.type === 'TRANSFER_RESPONSE') {
    const actorTeamId = String(action.actorTeamId || '').trim();
    const decision = String(action.decision || '').trim().toUpperCase();
    const inboxMessageId = String(action.inboxMessageId || '').trim();
    const bidId = String(action.bidId || '').trim();

    if (!actorTeamId || !findTeam(next, actorTeamId)) {
      return { league: next, error: 'Gültiger handelnder Verein erforderlich.' };
    }
    if (!['ACCEPT', 'REJECT', 'COUNTER'].includes(decision)) {
      return { league: next, error: 'Ungültige Transfer-Antwort (erlaubt: ACCEPT, REJECT, COUNTER).' };
    }
    if (!bidId && !inboxMessageId) {
      return { league: next, error: 'Bid-ID oder Postfach-Nachricht erforderlich.' };
    }

    let counterFee = null;
    let counterSalary = null;
    let promisedRole = '';
    if (decision === 'COUNTER') {
      const openBid = next.openBids.find((b) => b.id === bidId);
      counterFee = Number.isFinite(Number(action.counterFee)) && Number(action.counterFee) >= 0
        ? round1(Number(action.counterFee))
        : round1(Math.max(1, (Number(openBid?.fee) || 20) * 1.15));
      counterSalary = Number.isFinite(Number(action.counterSalary)) && Number(action.counterSalary) > 0
        ? round1(Number(action.counterSalary))
        : round1(Number(openBid?.salary) || 4);
      promisedRole = normalizePromisedRole(action.promisedRole) || openBid?.promisedRole || 'Wichtig';
    }

    const entry = {
      id: action.id || `act-resp-${actorTeamId}-${bidId || inboxMessageId}-${nowMs}-${seq}`,
      type: 'TRANSFER_RESPONSE',
      status: 'QUEUED',
      actorTeamId,
      inboxMessageId,
      bidId,
      decision,
      counterFee,
      counterSalary,
      promisedRole,
      queuedAt: nowIso,
      queuedDate: next.gameSession.currentDate,
    };

    next.pendingActions = next.pendingActions.filter(
      (a) => !(a.status === 'QUEUED' && a.type === 'TRANSFER_RESPONSE' && a.actorTeamId === actorTeamId && bidId && a.bidId === bidId),
    );
    next.pendingActions.push(entry);
    return { league: next, action: entry };
  }

  if (action.type === 'LINEUP_UPDATE') {
    const teamId = String(action.teamId || action.actorTeamId || '').trim();
    const actorTeamId = String(action.actorTeamId || teamId).trim();
    if (!teamId || !findTeam(next, teamId)) {
      return { league: next, error: 'Verein für Aufstellungs-Update nicht gefunden.' };
    }

    const entry = {
      id: action.id || `act-lineup-${teamId}-${nowMs}-${seq}`,
      type: 'LINEUP_UPDATE',
      status: 'QUEUED',
      actorTeamId,
      teamId,
      formation: String(action.formation || '').trim() || undefined,
      tactic: String(action.tactic || action.tacticalPreset || '').trim() || undefined,
      starters: (action.starters && typeof action.starters === 'object' && !Array.isArray(action.starters))
        ? { ...action.starters }
        : undefined,
      queuedAt: nowIso,
      queuedDate: next.gameSession.currentDate,
    };

    next.pendingActions = next.pendingActions.filter(
      (a) => !(a.status === 'QUEUED' && a.type === 'LINEUP_UPDATE' && a.teamId === teamId),
    );
    next.pendingActions.push(entry);
    return { league: next, action: entry };
  }

  if (action.type === 'FREE_AGENT_BID') {
    if (next.careerPhase && next.careerPhase !== 'SEASON') {
      return { league: next, error: 'Free-Agent-Angebote sind nur während der laufenden Saison möglich.' };
    }

    const buyerTeamId = String(action.buyerTeamId || action.teamId || action.actorTeamId || '').trim();
    const playerId = String(action.playerId || '').trim();
    const buyer = findTeam(next, buyerTeamId);
    if (!buyer) {
      return { league: next, error: 'Käuferverein wurde nicht gefunden.' };
    }
    if (!playerId) {
      return { league: next, error: 'Bitte einen gültigen Free Agent auswählen.' };
    }
    if (findPick(next, playerId)) {
      return { league: next, error: 'Dieser Spieler steht bereits bei einem Verein unter Vertrag.' };
    }

    const salary = round1(Number(action.salary));
    const signingBonus = round1(Number(action.signingBonus ?? 0));
    const yearsRaw = Number(action.years ?? 3);
    const years = Number.isFinite(yearsRaw) ? clamp(Math.round(yearsRaw), 1, 5) : 3;
    const rawRole = action.promisedRole ?? action.squadRole ?? action.role;
    const promisedRole = rawRole !== undefined && rawRole !== ''
      ? normalizeBiddingRole(rawRole)
      : 'Wichtig';
    const releaseClause = action.releaseClause !== undefined && action.releaseClause !== null && action.releaseClause !== ''
      ? Math.round(Number(action.releaseClause))
      : null;

    if (!Number.isFinite(salary) || salary <= 0) {
      return { league: next, error: 'Bitte ein gültiges Jahresgehalt (> 0 Mio. EUR) angeben.' };
    }
    if (!Number.isFinite(signingBonus) || signingBonus < 0) {
      return { league: next, error: 'Handgeld darf nicht negativ sein.' };
    }
    if (!promisedRole) {
      return {
        league: next,
        error: `Ungültige Kaderrolle. Erlaubt: ${PROMISED_ROLES.join(', ')}.`,
      };
    }

    const finance = getTeamFinanceSummary(next, buyerTeamId, action.playerPool || []);
    let reservedFaBonus = 0;
    let reservedFaSalary = 0;
    for (const queued of next.pendingActions ?? []) {
      if (!queued || queued.status !== 'QUEUED' || queued.type !== 'FREE_AGENT_BID') continue;
      if (queued.buyerTeamId !== buyerTeamId || queued.playerId === playerId) continue;
      reservedFaBonus += Math.max(0, Number(queued.signingBonus) || 0);
      reservedFaSalary += Math.max(0, Number(queued.salary) || 0);
    }

    const availableTransferBudget = round1(Math.max(0, finance.transferBudget - reservedFaBonus));
    const availableWageBudget = round1(Math.max(0, finance.freeWageBudget - reservedFaSalary));

    if (signingBonus > availableTransferBudget) {
      return {
        league: next,
        error: `Verfügbares Transferbudget (${availableTransferBudget} Mio. EUR) reicht für Handgeld (${signingBonus} Mio. EUR) nicht aus.`,
      };
    }
    if (salary > availableWageBudget) {
      return {
        league: next,
        error: `Freies Gehaltsbudget (${availableWageBudget} Mio. EUR/J.) reicht für dieses Gehalt (${salary} Mio. EUR/J.) nicht aus.`,
      };
    }

    const poolPlayer = (action.playerPool || next.freeAgents || next.customPlayers || []).find((p) => p && p.id === playerId)
      || (next.freeAgents ?? []).find((p) => p && p.id === playerId)
      || (next.customPlayers ?? []).find((p) => p && p.id === playerId)
      || {};

    const entry = {
      id: action.id || `act-fa-${buyerTeamId}-${playerId}-${nowMs}-${seq}`,
      type: 'FREE_AGENT_BID',
      status: 'QUEUED',
      actorTeamId: buyerTeamId,
      buyerTeamId,
      buyerTeamName: buyer.name,
      playerId,
      playerName: action.playerName || poolPlayer.name || playerId,
      position: action.position || poolPlayer.position || 'CM',
      rating: Number(action.rating ?? poolPlayer.rating) || 78,
      age: action.age ?? poolPlayer.age ?? null,
      potential: action.potential ?? poolPlayer.potential ?? null,
      salary,
      signingBonus,
      years,
      promisedRole,
      releaseClause,
      queuedAt: nowIso,
      queuedDate: next.gameSession.currentDate,
    };

    next.pendingActions = next.pendingActions.filter(
      (a) => !(a.status === 'QUEUED' && a.type === 'FREE_AGENT_BID' && a.buyerTeamId === buyerTeamId && a.playerId === playerId),
    );
    next.pendingActions.push(entry);
    return { league: next, action: entry };
  }

  return { league: next, error: `Unbekannter Aktionstyp: ${action.type}` };
}

/**
 * Returns normalized PlayerDynamics (morale, GM-Trust, promisedRole, appearances, minutesPlayed, competitionAlert).
 */
export function getPlayerDynamics(league, playerId, teamId = '') {
  const pid = String(playerId || '');
  const pick = findPick(league, pid);
  const stored = league?.playerDynamics?.[pid] || null;
  const moraleRec = league?.playerMorale?.[pid] || null;
  const contract = league?.contracts?.[pid] || null;
  const stats = league?.playerStats?.[pid] || null;

  const resolvedTeamId = String(teamId || stored?.teamId || pick?.teamId || moraleRec?.teamId || '');
  const rating = Number(pick?.rating) || 78;
  const promisedRole = normalizePromisedRole(stored?.promisedRole || contract?.promisedRole)
    || defaultRoleForRating(rating);

  const appearances = Math.max(
    Number(stored?.appearances) || 0,
    Number(stats?.matches) || 0,
  );
  const minutesPlayed = Number.isFinite(Number(stored?.minutesPlayed))
    ? Math.max(0, Math.round(Number(stored.minutesPlayed)))
    : appearances * 78;

  const morale = clamp(
    Math.round(
      Number.isFinite(Number(stored?.morale))
        ? Number(stored.morale)
        : (Number.isFinite(Number(moraleRec?.score)) ? Number(moraleRec.score) : DEFAULT_MORALE_SCORE),
    ),
    0,
    100,
  );

  const gmTrust = clamp(
    Math.round(Number.isFinite(Number(stored?.gmTrust)) ? Number(stored.gmTrust) : 72),
    0,
    100,
  );

  return {
    playerId: pid,
    teamId: resolvedTeamId,
    morale,
    gmTrust,
    promisedRole,
    minutesPlayed,
    appearances,
    expectedMinutesShare: ROLE_EXPECTED_SHARE[promisedRole] ?? 0.30,
    competitionAlert: Boolean(stored?.competitionAlert),
    transferListed: Boolean(stored?.transferListed || moraleRec?.transferListed),
    promisedPlaytimeUntil: stored?.promisedPlaytimeUntil || moraleRec?.promisedPlaytimeUntil || null,
    lastComplaintDate: stored?.lastComplaintDate || null,
    joinedAtDate: stored?.joinedAtDate || moraleRec?.joinedAtDate || contract?.joinedAtDate || (contract?.signedAt ? String(contract.signedAt).slice(0, 10) : null),
  };
}

/**
 * Handles reading or executing interactive FM-Inbox actions (`MARK_READ`, `ACCEPT`, `REJECT`, `NEGOTIATE`, `PROMISE_PLAYTIME`, `TRANSFER_LIST`).
 */
export function handleInboxAction(
  league,
  messageId,
  actorTeamId,
  actionType,
  payload = {},
  { now = Date.now() } = {},
) {
  if (!league || typeof league !== 'object') {
    return { league, error: 'Keine aktive Liga vorhanden.' };
  }

  const ensured = ensureGameSession(league, { now });
  const next = ensured.league;
  const nowMs = normalizeNowMs(now);
  const nowIso = new Date(nowMs).toISOString();
  const normalizedAction = String(actionType || 'MARK_READ').trim().toUpperCase();

  const msg = next.inboxMessages.find((m) => m.id === messageId);
  if (!msg) {
    // Graceful fallback for legacy mailItems when marking as read
    const legacy = (next.mailItems ?? []).find((m) => m.id === messageId);
    if (legacy && normalizedAction === 'MARK_READ') {
      legacy.unread = false;
      legacy.read = true;
      return {
        league: next,
        message: legacy,
        actionType: 'MARK_READ',
        summary: 'Nachricht als gelesen markiert.',
      };
    }
    return { league: next, error: 'Nachricht im Postfach nicht gefunden.' };
  }

  if (msg.recipientTeamId && actorTeamId && msg.recipientTeamId !== actorTeamId) {
    return { league: next, error: 'Diese Nachricht gehört zu einem anderen Verein.', unauthorized: true };
  }

  msg.isRead = true;
  msg.readAt = msg.readAt || nowIso;

  if (normalizedAction === 'MARK_READ') {
    return {
      league: next,
      message: msg,
      actionType: 'MARK_READ',
      summary: 'Nachricht als gelesen markiert.',
    };
  }

  if (msg.resolved) {
    return { league: next, message: msg, error: 'Diese Postfach-Nachricht wurde bereits bearbeitet.' };
  }

  if (Array.isArray(msg.actions) && msg.actions.length > 0 && !msg.actions.includes(normalizedAction)) {
    return { league: next, message: msg, error: `Aktion ${normalizedAction} ist für diese Nachricht nicht verfügbar.` };
  }

  if (['ACCEPT', 'REJECT', 'NEGOTIATE'].includes(normalizedAction)) {
    const decision = normalizedAction === 'NEGOTIATE' ? 'COUNTER' : normalizedAction;
    const bidId = String(payload.bidId || msg.meta?.bidId || '').trim();
    const queued = queuePendingAction(
      next,
      {
        type: 'TRANSFER_RESPONSE',
        actorTeamId: actorTeamId || msg.recipientTeamId,
        inboxMessageId: msg.id,
        bidId,
        decision,
        counterFee: payload.counterFee,
        counterSalary: payload.counterSalary,
        promisedRole: payload.promisedRole,
      },
      { now: nowMs },
    );

    if (queued.error) {
      return {
        league: next,
        message: msg,
        error: queued.error,
        locked: Boolean(queued.locked),
      };
    }

    const updatedLeague = queued.league;
    const updatedMsg = updatedLeague.inboxMessages.find((m) => m.id === messageId);
    updatedMsg.isRead = true;
    updatedMsg.resolved = true;
    updatedMsg.resolvedAction = normalizedAction;
    updatedMsg.resolvedAt = nowIso;
    updatedMsg.resolutionLabel = normalizedAction === 'ACCEPT'
      ? 'Angenommen (für Tagessync eingereiht)'
      : normalizedAction === 'REJECT'
        ? 'Abgelehnt (für Tagessync eingereiht)'
        : 'Gegenangebot eingereiht';

    return {
      league: updatedLeague,
      message: updatedMsg,
      actionType: normalizedAction,
      queuedAction: queued.action,
      summary: updatedMsg.resolutionLabel,
    };
  }

  if (normalizedAction === 'PROMISE_PLAYTIME') {
    const playerId = String(payload.playerId || msg.meta?.playerId || '').trim();
    if (!playerId) {
      return { league: next, message: msg, error: 'Kein Spieler mit dieser Moral-Nachricht verknüpft.' };
    }
    const teamId = actorTeamId || msg.recipientTeamId || msg.meta?.teamId || '';
    const currentDate = next.gameSession.currentDate;
    const dyn = getPlayerDynamics(next, playerId, teamId);
    dyn.morale = clamp(dyn.morale + 12, 0, 100);
    dyn.gmTrust = clamp(dyn.gmTrust + 10, 0, 100);
    dyn.promisedPlaytimeUntil = addIsoDays(currentDate, 28);
    dyn.competitionAlert = false;

    next.playerDynamics[playerId] = dyn;
    syncDynamicsToMoraleMutable(next, playerId, teamId, dyn, currentDate);

    msg.resolved = true;
    msg.resolvedAction = 'PROMISE_PLAYTIME';
    msg.resolvedAt = nowIso;
    msg.resolutionLabel = `Spielzeit versprochen (Moral ${dyn.morale}, GM-Trust ${dyn.gmTrust})`;

    return {
      league: next,
      message: msg,
      actionType: 'PROMISE_PLAYTIME',
      dynamics: dyn,
      summary: msg.resolutionLabel,
    };
  }

  if (normalizedAction === 'TRANSFER_LIST') {
    const playerId = String(payload.playerId || msg.meta?.playerId || '').trim();
    if (!playerId) {
      return { league: next, message: msg, error: 'Kein Spieler mit dieser Moral-Nachricht verknüpft.' };
    }
    const teamId = actorTeamId || msg.recipientTeamId || msg.meta?.teamId || '';
    const currentDate = next.gameSession.currentDate;
    const dyn = getPlayerDynamics(next, playerId, teamId);
    dyn.transferListed = true;
    dyn.morale = clamp(dyn.morale + 6, 0, 100);
    next.playerDynamics[playerId] = dyn;
    syncDynamicsToMoraleMutable(next, playerId, teamId, dyn, currentDate);

    // Wire Kerngruppen-Solidarität when a core social-group player is transfer-listed
    let coreGroupConflict = null;
    if (teamId) {
      const conflictRes = handleCoreGroupConflict(next, teamId, playerId, 'transfer-listed-unfairly', {
        currentDate,
        allPlayers: [],
      });
      if (conflictRes?.solidarityBacklash && conflictRes.league) {
        next.socialGroups = conflictRes.league.socialGroups;
        next.playerMorale = conflictRes.league.playerMorale;
        if (Array.isArray(conflictRes.league.news)) next.news = conflictRes.league.news;
        for (const affectedId of conflictRes.affectedPlayerIds || []) {
          const affectedMorale = next.playerMorale?.[affectedId];
          if (affectedMorale && Number.isFinite(Number(affectedMorale.score))) {
            const affectedDyn = getPlayerDynamics(next, affectedId, teamId);
            affectedDyn.morale = clamp(Math.round(affectedMorale.score), 0, 100);
            next.playerDynamics[affectedId] = affectedDyn;
          }
        }
        coreGroupConflict = {
          solidarityBacklash: true,
          affectedPlayerIds: conflictRes.affectedPlayerIds,
          moraleDrop: conflictRes.moraleDrop,
        };
      }
    }

    const sellerTeam = findTeam(next, teamId);
    const pick = findPick(next, playerId);
    const playerObj = pick
      ? { id: playerId, name: pick.playerName || pick.name || playerId, position: pick.position || 'CM', rating: pick.rating || 80, age: pick.age }
      : { id: playerId, name: msg.meta?.playerName || playerId, position: msg.meta?.position || 'CM', rating: msg.meta?.rating || 80 };

    const rivalInterestMessage = sellerTeam
      ? createRivalInterestForListedPlayerMutable(next, sellerTeam, playerObj, { syncDate: currentDate, nowIso })
      : null;

    msg.resolved = true;
    msg.resolvedAction = 'TRANSFER_LIST';
    msg.resolvedAt = nowIso;
    msg.resolutionLabel = rivalInterestMessage
      ? 'Auf Transferliste gesetzt (Interesse eingegangen)'
      : 'Auf Transferliste gesetzt';

    return {
      league: next,
      message: msg,
      actionType: 'TRANSFER_LIST',
      dynamics: getPlayerDynamics(next, playerId, teamId),
      rivalInterestMessage,
      coreGroupConflict,
      summary: msg.resolutionLabel,
    };
  }

  if (normalizedAction === 'RENEW_CONTRACT') {
    const playerId = String(payload.playerId || msg.meta?.playerId || '').trim();
    if (!playerId) {
      return { league: next, message: msg, error: 'Kein Spieler mit dieser Vertragsnachricht verknüpft.' };
    }
    const teamId = actorTeamId || msg.recipientTeamId || msg.meta?.teamId || '';
    const currentDate = next.gameSession.currentDate;
    const currentYear = Number(String(currentDate || '2026-08-01').slice(0, 4)) || 2026;
    const pick = findPick(next, playerId);
    const team = findTeam(next, teamId);
    next.contracts ??= {};
    const existingContract = next.contracts[playerId] || {};
    const prevSalary = Number(existingContract.salary || msg.meta?.salary || 4);
    const nextSalary = round1(Math.max(1.2, prevSalary * 1.10));
    const addedYears = Math.max(2, Math.min(5, Number(payload.years) || 3));
    const nextYears = Math.max(addedYears, (Number(existingContract.yearsRemaining) || 0) + addedYears);
    next.contracts[playerId] = {
      ...existingContract,
      playerId,
      teamId: teamId || existingContract.teamId || pick?.teamId || '',
      teamName: team?.name || existingContract.teamName || pick?.teamName || '',
      salary: nextSalary,
      yearsRemaining: nextYears,
      contractUntil: currentYear + nextYears,
      signedAt: nowIso,
    };
    const dyn = getPlayerDynamics(next, playerId, teamId);
    dyn.morale = clamp(dyn.morale + 8, 0, 100);
    dyn.gmTrust = clamp(dyn.gmTrust + 6, 0, 100);
    next.playerDynamics[playerId] = dyn;
    syncDynamicsToMoraleMutable(next, playerId, teamId, dyn, currentDate);

    msg.resolved = true;
    msg.resolvedAction = 'RENEW_CONTRACT';
    msg.resolvedAt = nowIso;
    msg.resolutionLabel = `Vertrag verlängert (${nextYears} Jahre, ${nextSalary} Mio. EUR/Jahr)`;

    return {
      league: next,
      message: msg,
      actionType: 'RENEW_CONTRACT',
      contract: next.contracts[playerId],
      dynamics: dyn,
      summary: msg.resolutionLabel,
    };
  }

  if (normalizedAction === 'ACCEPT_F2F_INVITE' || normalizedAction === 'DECLINE_F2F_INVITE') {
    const f2fSessionId = String(
      payload.f2fSessionId || payload.sessionId || msg.meta?.f2fSessionId || msg.metadata?.f2fSessionId || '',
    ).trim();
    msg.resolved = true;
    msg.resolvedAction = normalizedAction;
    msg.resolvedAt = nowIso;
    msg.resolutionLabel = normalizedAction === 'ACCEPT_F2F_INVITE'
      ? 'Face-to-Face-Einladung angenommen'
      : 'Face-to-Face-Einladung abgelehnt';
    if (f2fSessionId && Array.isArray(next.faceToFaceSessions)) {
      const sess = next.faceToFaceSessions.find((s) => s.id === f2fSessionId);
      if (sess) {
        if (normalizedAction === 'ACCEPT_F2F_INVITE') {
          sess.consentStatus = 'accepted';
          if (sess.status === 'awaiting-consent') sess.status = 'negotiating';
        } else {
          sess.consentStatus = 'declined';
          sess.status = 'cancelled';
        }
        sess.updatedAt = nowIso;
      }
    }
    return {
      league: next,
      message: msg,
      actionType: normalizedAction,
      f2fSessionId,
      summary: msg.resolutionLabel,
    };
  }

  if (normalizedAction === 'OPEN_SCOUTING' || normalizedAction === 'OPEN_NEGOTIATIONS') {
    msg.isRead = true;
    return {
      league: next,
      message: msg,
      actionType: normalizedAction,
      summary: normalizedAction === 'OPEN_SCOUTING' ? 'Scouting-Bericht geöffnet.' : 'Verhandlung geöffnet.',
    };
  }

  return { league: next, message: msg, error: `Unbekannte Postfach-Aktion: ${normalizedAction}` };
}

/**
 * Counts unread inbox messages for `teamId` strictly from `league.inboxMessages` (matching renderFmInboxView).
 */
export function getUnreadInboxCount(league, teamId) {
  if (!league || !teamId) return 0;
  let count = 0;

  for (const msg of league.inboxMessages ?? []) {
    if (!msg || msg.recipientTeamId !== teamId) continue;
    if (!msg.isRead) count += 1;
  }

  return count;
}

/**
 * Master atomic daily progression engine (FM Online + NBA 2K MyNBA Online).
 * Executes: Lock -> Pending Queue & Competitive Transfers -> Matchday/Tiers/Scouting/Social -> Morale & GM-Trust -> Daily Recap -> Reset.
 */
export function processNextDaySync(
  league,
  { triggeredBy = 'ALL_READY', actorTeamId = '', playerPool = [], now = Date.now(), mutateInPlace = false } = {},
) {
  if (!league || typeof league !== 'object') {
    return { league, error: 'Keine aktive Liga vorhanden.' };
  }

  if (!VALID_SYNC_TRIGGERS.includes(triggeredBy)) {
    return { league, error: `Ungültiger Sync-Auslöser: ${triggeredBy}` };
  }

  if (triggeredBy === 'ADMIN_FORCE' && !isLeagueAdmin(league, actorTeamId)) {
    return {
      league,
      error: 'Nur ein Liga-Admin darf den Tag sofort simulieren.',
      unauthorized: true,
    };
  }

  let next = (mutateInPlace && league.gameSession && isValidIsoDate(league.gameSession.currentDate))
    ? league
    : ensureGameSession(league, { now }).league;

  if (next.gameSession.isSimulating) {
    return {
      league: next,
      error: 'Tagessimulation läuft bereits.',
      locked: true,
    };
  }

  const nowMs = normalizeNowMs(now);
  const nowIso = new Date(nowMs).toISOString();
  const syncDate = next.gameSession.currentDate;
  const currentYear = Number(syncDate.slice(0, 4)) || 2026;
  const humanTeams = getHumanManagerTeams(next);
  const humanIdSet = new Set(humanTeams.map((t) => t.id));
  const actorTeam = findTeam(next, actorTeamId) || resolveLeagueAdminTeam(next);

  // Step 1: Lock session
  next.gameSession.isSimulating = true;

  const completedTransfers = [];
  const simulatedMatches = [];
  const moraleAlerts = [];

  try {
    // =========================================================================
    // Step 2: Queue & Transfers
    // =========================================================================
    const queuedActions = (next.pendingActions ?? []).filter((a) => a && a.status === 'QUEUED');
    const acceptedDealsPool = [];

    // 2a. Apply queued LINEUP_UPDATE actions
    for (const act of queuedActions) {
      if (act.type !== 'LINEUP_UPDATE') continue;
      const teamId = act.teamId;
      if (!findTeam(next, teamId)) {
        act.status = 'FAILED';
        continue;
      }
      next.squads ??= {};
      next.squads[teamId] ??= { formation: '4-3-3', starters: {} };
      if (act.formation) next.squads[teamId].formation = act.formation;
      if (act.tactic) next.squads[teamId].tacticalPreset = act.tactic;
      if (act.starters && typeof act.starters === 'object') {
        const rosterIds = new Set(getTeamRoster(next, teamId, playerPool).map((p) => p.id));
        const cleaned = {};
        const used = new Set();
        for (const [slotId, pid] of Object.entries(act.starters)) {
          if (pid && (rosterIds.size === 0 || rosterIds.has(pid)) && !used.has(pid)) {
            cleaned[slotId] = pid;
            used.add(pid);
          } else {
            cleaned[slotId] = '';
          }
        }
        next.squads[teamId].starters = {
          ...(next.squads[teamId].starters || {}),
          ...cleaned,
        };
      }
      act.status = 'APPLIED';
      act.processedAt = nowIso;
    }

    // 2b. Evaluate queued TRANSFER_RESPONSE actions
    for (const act of queuedActions) {
      if (act.type !== 'TRANSFER_RESPONSE') continue;
      const bid = next.openBids.find(
        (b) => (act.bidId && b.id === act.bidId) || (act.inboxMessageId && b.inboxMessageId === act.inboxMessageId),
      );
      if (!bid || bid.status !== 'OPEN') {
        act.status = 'EXPIRED';
        act.processedAt = nowIso;
        continue;
      }

      const buyer = findTeam(next, bid.buyerTeamId);
      const seller = findTeam(next, bid.sellerTeamId);
      const otherTeamId = act.actorTeamId === bid.sellerTeamId ? bid.buyerTeamId : bid.sellerTeamId;
      const otherTeam = findTeam(next, otherTeamId);
      const actorClub = findTeam(next, act.actorTeamId);

      if (act.decision === 'ACCEPT') {
        if (!isTransferWindowOpen(syncDate)) {
          bid.status = 'FAILED';
          bid.failReason = 'Transferfenster geschlossen';
          for (const recipientId of [bid.buyerTeamId, bid.sellerTeamId]) {
            if (!recipientId || !humanIdSet.has(recipientId)) continue;
            pushInboxMessageMutable(next, {
              id: `inbox-transfer-closed-${bid.id}-${recipientId}-${syncDate}`,
              category: 'TRANSFER',
              recipientTeamId: recipientId,
              senderName: 'Transferkommission',
              title: `Transfer gescheitert: Transferfenster für ${bid.playerName} geschlossen`,
              body: `Die Einigung über ${bid.fee} Mio. EUR für ${bid.playerName} konnte nicht vollzogen werden, da das Transferfenster am ${formatGermanDate(syncDate)} geschlossen ist.`,
              date: syncDate,
              createdAt: nowIso,
              isRead: false,
              resolved: true,
              actions: [],
              meta: { bidId: bid.id, playerId: bid.playerId, playerName: bid.playerName, fee: bid.fee, status: 'FAILED', reason: 'WINDOW_CLOSED' },
            });
          }
        } else {
          bid.status = 'ACCEPTED_PENDING_RESOLUTION';
          acceptedDealsPool.push({
            bidId: bid.id,
            buyerTeamId: bid.buyerTeamId,
            sellerTeamId: bid.sellerTeamId,
            playerId: bid.playerId,
            playerName: bid.playerName,
            position: bid.position,
            rating: bid.rating,
            fee: Number(bid.fee),
            salary: Number(bid.salary),
            promisedRole: normalizePromisedRole(bid.promisedRole) || 'Wichtig',
            source: 'human-accepted',
          });
        }
      } else if (act.decision === 'REJECT') {
        bid.status = 'REJECTED';
        if (otherTeam && humanIdSet.has(otherTeam.id)) {
          pushInboxMessageMutable(next, {
            id: `inbox-transfer-rej-${bid.id}-${syncDate}`,
            category: 'TRANSFER',
            recipientTeamId: otherTeam.id,
            senderTeamId: act.actorTeamId,
            senderName: actorClub?.name || 'Verein',
            title: `Angebot für ${bid.playerName} abgelehnt`,
            body: `${actorClub?.name || 'Die Gegenseite'} hat das Angebot über ${bid.fee} Mio. EUR für ${bid.playerName} abgelehnt.`,
            date: syncDate,
            createdAt: nowIso,
            isRead: false,
            resolved: true,
            actions: [],
            meta: { bidId: bid.id, playerId: bid.playerId, playerName: bid.playerName, fee: bid.fee, decision: 'REJECT' },
          });
        }
      } else if (act.decision === 'COUNTER') {
        const counterFee = Number.isFinite(Number(act.counterFee)) ? round1(act.counterFee) : round1(bid.fee * 1.15);
        const counterSalary = Number.isFinite(Number(act.counterSalary)) && Number(act.counterSalary) > 0
          ? round1(act.counterSalary)
          : round1(bid.salary);
        const counterRole = normalizePromisedRole(act.promisedRole) || bid.promisedRole || 'Wichtig';

        bid.fee = counterFee;
        bid.salary = counterSalary;
        bid.promisedRole = counterRole;
        bid.round = (Number(bid.round) || 1) + 1;
        bid.waitingOnTeamId = otherTeamId;

        if (otherTeam?.managerType === 'cpu') {
          const sellerRoster = getTeamRoster(next, bid.sellerTeamId, playerPool);
          const posGroup = normalizeCanonicalPosition(bid.position || 'CM');
          const sellerPosCount = sellerRoster.filter((p) => normalizeCanonicalPosition(p.position) === posGroup).length;
          const cpuEval = evaluateCpuOfferResponse({
            playerRating: Number(bid.rating) || 80,
            position: bid.position || 'CM',
            fee: counterFee,
            sellerRosterCount: Math.max(10, sellerRoster.length),
            sellerPositionCount: Math.max(1, sellerPosCount),
            offerRound: bid.round,
            requireMultiRound: false,
            dateIso: syncDate,
            league: next,
            buyerTeamId: bid.buyerTeamId,
            sellerTeamId: bid.sellerTeamId,
          });
          if (cpuEval.decision === 'accept') {
            bid.status = 'ACCEPTED_PENDING_RESOLUTION';
            acceptedDealsPool.push({
              bidId: bid.id,
              buyerTeamId: bid.buyerTeamId,
              sellerTeamId: bid.sellerTeamId,
              playerId: bid.playerId,
              playerName: bid.playerName,
              position: bid.position,
              rating: bid.rating,
              fee: counterFee,
              salary: counterSalary,
              promisedRole: counterRole,
              source: 'cpu-counter-accepted',
            });
          } else {
            bid.status = 'REJECTED';
            if (humanIdSet.has(act.actorTeamId)) {
              pushInboxMessageMutable(next, {
                id: `inbox-transfer-cpu-rej-${bid.id}-${bid.round}-${syncDate}`,
                category: 'TRANSFER',
                recipientTeamId: act.actorTeamId,
                senderTeamId: otherTeam.id,
                senderName: otherTeam.name,
                title: `Nachverhandlung für ${bid.playerName} gescheitert`,
                body: `${otherTeam.name} lehnt das Gegenangebot über ${counterFee} Mio. EUR für ${bid.playerName} ab (${cpuEval.reason || 'keine Einigung'}).`,
                date: syncDate,
                createdAt: nowIso,
                isRead: false,
                resolved: true,
                actions: [],
                meta: { bidId: bid.id, playerId: bid.playerId, playerName: bid.playerName, fee: counterFee },
              });
            }
          }
        } else if (otherTeam && humanIdSet.has(otherTeam.id)) {
          const msgId = `inbox-transfer-counter-${bid.id}-r${bid.round}-${syncDate}`;
          bid.inboxMessageId = msgId;
          pushInboxMessageMutable(next, {
            id: msgId,
            category: 'TRANSFER',
            recipientTeamId: otherTeam.id,
            senderTeamId: act.actorTeamId,
            senderName: `${actorClub?.name || 'Verein'} (Gegenangebot)`,
            title: `Gegenangebot für ${bid.playerName}: ${counterFee} Mio. EUR`,
            body: `${actorClub?.name || 'Die Gegenseite'} schlägt neue Konditionen für ${bid.playerName} vor: ${counterFee} Mio. EUR Ablöse, ${counterSalary} Mio. EUR Gehalt (${counterRole}).`,
            date: syncDate,
            createdAt: nowIso,
            isRead: false,
            resolved: false,
            actions: ['ACCEPT', 'REJECT', 'NEGOTIATE'],
            meta: {
              bidId: bid.id,
              buyerTeamId: buyer?.id || bid.buyerTeamId,
              buyerTeamName: buyer?.name || bid.buyerTeamName,
              sellerTeamId: seller?.id || bid.sellerTeamId,
              sellerTeamName: seller?.name || bid.sellerTeamName,
              playerId: bid.playerId,
              playerName: bid.playerName,
              position: bid.position,
              rating: bid.rating,
              fee: counterFee,
              salary: counterSalary,
              promisedRole: counterRole,
              isCounter: true,
            },
          });
        }
      }

      act.status = 'PROCESSED';
      act.processedAt = nowIso;
    }

    // 2c. Evaluate queued TRANSFER_BID actions
    for (const act of queuedActions) {
      if (act.type !== 'TRANSFER_BID') continue;
      const buyer = findTeam(next, act.buyerTeamId);
      const seller = findTeam(next, act.sellerTeamId);
      const pick = findPick(next, act.playerId);

      if (!isTransferWindowOpen(syncDate)) {
        act.status = 'FAILED';
        act.processedAt = nowIso;
        if (buyer && humanIdSet.has(buyer.id)) {
          pushInboxMessageMutable(next, {
            id: `inbox-transfer-window-closed-${act.id}`,
            category: 'TRANSFER',
            recipientTeamId: buyer.id,
            senderName: 'Transferkommission',
            title: `Gebot für ${act.playerName} abgelehnt (Fenster geschlossen)`,
            body: `Das Transferfenster ist am ${formatGermanDate(syncDate)} geschlossen. Gebote können erst im Sommer- (Juli/August) oder Winterfenster (Januar) verarbeitet werden.`,
            date: syncDate,
            createdAt: nowIso,
            isRead: false,
            resolved: true,
            actions: [],
            meta: { playerId: act.playerId, playerName: act.playerName, fee: act.fee, status: 'FAILED', reason: 'WINDOW_CLOSED' },
          });
        }
        continue;
      }

      if (!buyer || !seller || !pick || pick.teamId !== act.sellerTeamId) {
        act.status = 'FAILED';
        act.processedAt = nowIso;
        if (buyer && humanIdSet.has(buyer.id)) {
          pushInboxMessageMutable(next, {
            id: `inbox-transfer-invalid-${act.id}`,
            category: 'TRANSFER',
            recipientTeamId: buyer.id,
            senderName: 'Transferkommission',
            title: `Gebot für ${act.playerName} ungültig`,
            body: `${act.playerName} gehört nicht mehr zum Kader von ${seller?.name || act.sellerTeamId}.`,
            date: syncDate,
            createdAt: nowIso,
            isRead: false,
            resolved: true,
            actions: [],
            meta: { playerId: act.playerId, playerName: act.playerName, fee: act.fee },
          });
        }
        continue;
      }

      if (Number.isFinite(buyer.budget) && buyer.budget < act.fee) {
        act.status = 'FAILED';
        act.processedAt = nowIso;
        if (humanIdSet.has(buyer.id)) {
          pushInboxMessageMutable(next, {
            id: `inbox-transfer-budget-${act.id}`,
            category: 'TRANSFER',
            recipientTeamId: buyer.id,
            senderName: 'Finanzabteilung',
            title: `Budget für ${act.playerName} nicht ausreichend`,
            body: `Das eingereihte Gebot über ${act.fee} Mio. EUR für ${act.playerName} übersteigt das aktuelle Budget (${buyer.budget} Mio. EUR).`,
            date: syncDate,
            createdAt: nowIso,
            isRead: false,
            resolved: true,
            actions: [],
            meta: { playerId: act.playerId, playerName: act.playerName, fee: act.fee },
          });
        }
        continue;
      }

      const bidId = `bid-${act.id}`;
      if (seller.managerType === 'cpu') {
        const sellerRoster = getTeamRoster(next, seller.id, playerPool);
        const posGroup = normalizeCanonicalPosition(pick.position || act.position || 'CM');
        const sellerPosCount = sellerRoster.filter((p) => normalizeCanonicalPosition(p.position) === posGroup).length;
        const playerDyn = getPlayerDynamics(next, act.playerId, seller.id);
        const fairValue = calculatePlayerMarketValue({
          rating: Number(pick.rating) || 80,
          position: pick.position || 'CM',
          sellerRosterCount: Math.max(10, sellerRoster.length),
          sellerPositionCount: Math.max(1, sellerPosCount),
        });
        const cpuEval = evaluateCpuOfferResponse({
          playerRating: Number(pick.rating) || 80,
          position: pick.position || 'CM',
          fee: act.fee,
          sellerRosterCount: Math.max(10, sellerRoster.length),
          sellerPositionCount: Math.max(1, sellerPosCount),
          offerRound: 1,
          requireMultiRound: false,
          dateIso: syncDate,
          isSurplus: Boolean(playerDyn.transferListed || playerDyn.morale <= 40),
          league: next,
          buyerTeamId: buyer.id,
          sellerTeamId: seller.id,
        });

        const acceptedByDiscount = (playerDyn.transferListed || playerDyn.morale <= 40) && act.fee >= Math.round(fairValue * 0.85);
        if (cpuEval.decision === 'accept' || acceptedByDiscount) {
          acceptedDealsPool.push({
            bidId,
            buyerTeamId: buyer.id,
            sellerTeamId: seller.id,
            playerId: act.playerId,
            playerName: pick.playerName || pick.name || act.playerName,
            position: pick.position || act.position || 'CM',
            rating: Number(pick.rating) || Number(act.rating) || 80,
            fee: act.fee,
            salary: act.salary,
            promisedRole: act.promisedRole,
            source: 'cpu-accepted',
          });
        } else if (cpuEval.decision === 'counter') {
          const counterFee = Number(cpuEval.counterFee) || Math.round(Math.max(act.fee + 4, fairValue * 1.08));
          const msgId = `inbox-transfer-cpu-counter-${bidId}`;
          next.openBids.push({
            id: bidId,
            inboxMessageId: msgId,
            buyerTeamId: buyer.id,
            buyerTeamName: buyer.name,
            sellerTeamId: seller.id,
            sellerTeamName: seller.name,
            playerId: act.playerId,
            playerName: pick.playerName || pick.name || act.playerName,
            position: pick.position || act.position || 'CM',
            rating: Number(pick.rating) || 80,
            fee: counterFee,
            salary: act.salary,
            promisedRole: act.promisedRole,
            status: 'OPEN',
            waitingOnTeamId: buyer.id,
            round: 2,
            createdDate: syncDate,
            createdAt: nowIso,
          });
          if (humanIdSet.has(buyer.id)) {
            pushInboxMessageMutable(next, {
              id: msgId,
              category: 'TRANSFER',
              recipientTeamId: buyer.id,
              senderTeamId: seller.id,
              senderName: `${seller.name} (Sportdirektion)`,
              title: `Gegenangebot für ${pick.playerName || act.playerName}: ${counterFee} Mio. EUR`,
              body: `${seller.name} hält ${act.fee} Mio. EUR für zu niedrig und fordert ${counterFee} Mio. EUR Ablöse für ${pick.playerName || act.playerName} (${pick.position || 'CM'}, OVR ${pick.rating || 80}).`,
              date: syncDate,
              createdAt: nowIso,
              isRead: false,
              resolved: false,
              actions: ['ACCEPT', 'REJECT', 'NEGOTIATE'],
              meta: {
                bidId,
                buyerTeamId: buyer.id,
                buyerTeamName: buyer.name,
                sellerTeamId: seller.id,
                sellerTeamName: seller.name,
                playerId: act.playerId,
                playerName: pick.playerName || act.playerName,
                position: pick.position || 'CM',
                rating: Number(pick.rating) || 80,
                fee: counterFee,
                originalFee: act.fee,
                salary: act.salary,
                promisedRole: act.promisedRole,
                askingPrice: cpuEval.askingPrice || counterFee,
                isCounter: true,
              },
            });
          }
        } else {
          if (humanIdSet.has(buyer.id)) {
            pushInboxMessageMutable(next, {
              id: `inbox-transfer-cpu-decline-${bidId}`,
              category: 'TRANSFER',
              recipientTeamId: buyer.id,
              senderTeamId: seller.id,
              senderName: `${seller.name} (Sportdirektion)`,
              title: `Angebot für ${pick.playerName || act.playerName} abgelehnt`,
              body: `${seller.name} hat dein Angebot über ${act.fee} Mio. EUR für ${pick.playerName || act.playerName} abgelehnt. Grund: ${cpuEval.reason || 'Forderung deutlich höher'}.`,
              date: syncDate,
              createdAt: nowIso,
              isRead: false,
              resolved: true,
              actions: [],
              meta: {
                bidId,
                buyerTeamId: buyer.id,
                sellerTeamId: seller.id,
                playerId: act.playerId,
                playerName: pick.playerName || act.playerName,
                fee: act.fee,
                askingPrice: cpuEval.askingPrice || fairValue,
                decision: 'REJECT',
              },
            });
          }
        }
      } else {
        // Target is a human club: create openBid + deliver interactive TRANSFER message to seller
        const msgId = `inbox-transfer-offer-${bidId}`;
        next.openBids.push({
          id: bidId,
          inboxMessageId: msgId,
          buyerTeamId: buyer.id,
          buyerTeamName: buyer.name,
          sellerTeamId: seller.id,
          sellerTeamName: seller.name,
          playerId: act.playerId,
          playerName: pick.playerName || pick.name || act.playerName,
          position: pick.position || act.position || 'CM',
          rating: Number(pick.rating) || 80,
          fee: act.fee,
          salary: act.salary,
          promisedRole: act.promisedRole,
          status: 'OPEN',
          waitingOnTeamId: seller.id,
          round: 1,
          createdDate: syncDate,
          createdAt: nowIso,
        });

        pushInboxMessageMutable(next, {
          id: msgId,
          category: 'TRANSFER',
          recipientTeamId: seller.id,
          senderTeamId: buyer.id,
          senderName: `${buyer.name} (${buyer.managerName || buyer.name})`,
          title: `Transferangebot für ${pick.playerName || act.playerName}: ${act.fee} Mio. EUR`,
          body: `${buyer.name} bietet ${act.fee} Mio. EUR Ablöse für ${pick.playerName || act.playerName} (${pick.position || 'CM'}, OVR ${pick.rating || 80}). Dem Spieler wurden ${act.salary} Mio. EUR Gehalt und die Rolle "${act.promisedRole}" in Aussicht gestellt.`,
          date: syncDate,
          createdAt: nowIso,
          isRead: false,
          resolved: false,
          actions: ['ACCEPT', 'REJECT', 'NEGOTIATE'],
          meta: {
            bidId,
            buyerTeamId: buyer.id,
            buyerTeamName: buyer.name,
            sellerTeamId: seller.id,
            sellerTeamName: seller.name,
            playerId: act.playerId,
            playerName: pick.playerName || act.playerName,
            position: pick.position || 'CM',
            rating: Number(pick.rating) || 80,
            fee: act.fee,
            salary: act.salary,
            promisedRole: act.promisedRole,
          },
        });
      }

      act.status = 'PROCESSED';
      act.processedAt = nowIso;
    }

    // 2d. Competitive Multi-Bidder Conflict Resolution
    const dealsByPlayer = new Map();
    for (const deal of acceptedDealsPool) {
      if (!dealsByPlayer.has(deal.playerId)) dealsByPlayer.set(deal.playerId, []);
      dealsByPlayer.get(deal.playerId).push(deal);
    }

    const poolById = new Map((playerPool ?? []).map((p) => [p.id, p]));

    const failAcceptedDealMutable = (deal, reasonCode, reasonText) => {
      const ob = next.openBids.find((b) => b.id === deal.bidId);
      if (ob && ob.status !== 'COMPLETED' && ob.status !== 'REJECTED') {
        ob.status = 'FAILED';
        ob.failReason = reasonText;
        ob.failedAt = nowIso;
      }
      const buyerTeam = findTeam(next, deal.buyerTeamId);
      const sellerTeam = findTeam(next, deal.sellerTeamId);
      const pName = deal.playerName || pickNameFallback(next, deal.playerId);
      const recipients = [
        { teamId: deal.buyerTeamId, role: 'buyer' },
        { teamId: deal.sellerTeamId, role: 'seller' },
      ];
      for (const rec of recipients) {
        if (!rec.teamId || !humanIdSet.has(rec.teamId)) continue;
        pushInboxMessageMutable(next, {
          id: `inbox-transfer-failed-${deal.bidId}-${rec.teamId}-${syncDate}`,
          category: 'TRANSFER',
          recipientTeamId: rec.teamId,
          senderName: 'Transferkommission',
          title: `Transfer geplatzt: ${pName} (${buyerTeam?.name || deal.buyerTeamId})`,
          body: `Der vereinbarte Transfer von ${pName} (${sellerTeam?.name || deal.sellerTeamId} -> ${buyerTeam?.name || deal.buyerTeamId}, ${deal.fee} Mio. EUR) konnte nicht abgeschlossen werden: ${reasonText}`,
          date: syncDate,
          createdAt: nowIso,
          isRead: false,
          resolved: true,
          actions: [],
          meta: {
            bidId: deal.bidId,
            playerId: deal.playerId,
            playerName: pName,
            buyerTeamId: deal.buyerTeamId,
            sellerTeamId: deal.sellerTeamId,
            fee: deal.fee,
            status: 'FAILED',
            reason: reasonCode,
          },
        });
      }
    };

    const pickNameFallback = (lg, pid) => findPick(lg, pid)?.playerName || pid;

    for (const [playerId, candidatesRaw] of dealsByPlayer.entries()) {
      const pick = findPick(next, playerId);
      if (!pick) {
        for (const deal of candidatesRaw) {
          failAcceptedDealMutable(deal, 'PLAYER_MISSING', 'Spieler ist nicht mehr im Ligapool verfügbar.');
        }
        continue;
      }

      const validCandidates = [];
      for (const deal of candidatesRaw) {
        const buyer = findTeam(next, deal.buyerTeamId);
        const seller = findTeam(next, deal.sellerTeamId);
        if (!buyer || !seller || pick.teamId !== seller.id) {
          failAcceptedDealMutable(deal, 'OWNERSHIP_CHANGED', 'Der Spieler gehört nicht mehr dem abgebenden Verein.');
          continue;
        }
        if (!isTransferWindowOpen(syncDate)) {
          failAcceptedDealMutable(deal, 'WINDOW_CLOSED', `Das Transferfenster ist am ${formatGermanDate(syncDate)} geschlossen.`);
          continue;
        }
        if (Number.isFinite(buyer.budget) && buyer.budget < deal.fee) {
          failAcceptedDealMutable(
            deal,
            'INSUFFICIENT_BUDGET',
            `${buyer.name} verfügt nur über ${buyer.budget} Mio. EUR Budget (benötigt: ${deal.fee} Mio. EUR).`,
          );
          continue;
        }
        const sellerSquadCount = (next.draft?.picks ?? []).filter((p) => p.teamId === seller.id).length;
        const enforceSellerMin = sellerSquadCount >= 11 || (next.teams?.length ?? 0) >= 10;
        if (enforceSellerMin && sellerSquadCount - 1 < MIN_SELLER_SQUAD_SIZE) {
          failAcceptedDealMutable(
            deal,
            'MIN_SQUAD_SIZE',
            `${seller.name} darf den Mindestkader von ${MIN_SELLER_SQUAD_SIZE} Spielern nicht unterschreiten (aktuell ${sellerSquadCount} Spieler).`,
          );
          continue;
        }
        const buyerSquadCount = (next.draft?.picks ?? []).filter((p) => p.teamId === buyer.id).length;
        if (buyer.managerType === 'cpu' && buyerSquadCount >= MAX_CPU_BUYER_SQUAD_SIZE) {
          failAcceptedDealMutable(
            deal,
            'MAX_CPU_SQUAD_SIZE',
            `${buyer.name} hat das maximale CPU-Kaderlimit von ${MAX_CPU_BUYER_SQUAD_SIZE} Spielern erreicht.`,
          );
          continue;
        }
        validCandidates.push(deal);
      }
      if (!validCandidates.length) continue;

      const maxSalary = Math.max(...validCandidates.map((c) => Number(c.salary) || 1), 1);
      const scored = validCandidates
        .map((deal) => {
          const scoreParts = computePackageScore(next, deal, maxSalary);
          return {
            ...deal,
            ...scoreParts,
          };
        })
        .sort((a, b) => (
          b.totalScore - a.totalScore
          || b.fee - a.fee
          || b.salary - a.salary
          || a.buyerTeamId.localeCompare(b.buyerTeamId)
        ));

      const winner = scored[0];
      const losers = scored.slice(1);
      const winnerBuyer = findTeam(next, winner.buyerTeamId);
      const seller = findTeam(next, winner.sellerTeamId);

      // Execute winning transfer
      if (Number.isFinite(winnerBuyer.budget)) {
        winnerBuyer.budget = round1(winnerBuyer.budget - winner.fee);
      }
      if (Number.isFinite(seller.budget)) {
        seller.budget = round1(seller.budget + winner.fee);
      }

      pick.previousTeamId = pick.teamId;
      pick.teamId = winnerBuyer.id;
      pick.teamName = winnerBuyer.name;
      pick.managerName = winnerBuyer.managerName || winnerBuyer.name;

      // Remove from seller's starting XI if present
      if (next.squads?.[seller.id]?.starters) {
        for (const [slotId, starterId] of Object.entries(next.squads[seller.id].starters)) {
          if (starterId === playerId) next.squads[seller.id].starters[slotId] = '';
        }
      }

      // Contract with promisedRole + joinedAtDate
      next.contracts ??= {};
      next.contracts[playerId] = {
        playerId,
        teamId: winnerBuyer.id,
        teamName: winnerBuyer.name,
        salary: round1(winner.salary),
        promisedRole: winner.promisedRole,
        contractUntil: currentYear + 4,
        yearsRemaining: 4,
        releaseClause: Math.max(Math.round(winner.fee + 5), Math.round(winner.fee * 1.45)),
        signedAt: nowIso,
        joinedAtDate: syncDate,
      };

      // Initialize PlayerDynamics (gmTrust: 78, morale: 82, 14-day grace period via joinedAtDate)
      const prevDyn = getPlayerDynamics(next, playerId, seller.id);
      const newDyn = {
        playerId,
        teamId: winnerBuyer.id,
        morale: 82,
        gmTrust: 78,
        promisedRole: winner.promisedRole,
        minutesPlayed: prevDyn.minutesPlayed,
        appearances: prevDyn.appearances,
        expectedMinutesShare: ROLE_EXPECTED_SHARE[winner.promisedRole] ?? 0.55,
        competitionAlert: false,
        transferListed: false,
        promisedPlaytimeUntil: null,
        lastComplaintDate: null,
        joinedAtDate: syncDate,
      };
      next.playerDynamics[playerId] = newDyn;
      syncDynamicsToMoraleMutable(next, playerId, winnerBuyer.id, newDyn, syncDate);

      // Update Club Relationship (+3) between buyer and seller
      const relUpdate = adjustClubRelationship(
        next,
        winnerBuyer.id,
        seller.id,
        3,
        `Transfer abgeschlossen: ${pick.playerName || winner.playerName}`,
        { now: nowIso, currentDate: syncDate },
      );
      if (relUpdate?.league?.clubRelationships) {
        next.clubRelationships = relUpdate.league.clubRelationships;
      }

      // Sync customPlayers so profile survives reloads cleanly
      next.customPlayers ??= [];
      const baseProfile = poolById.get(playerId)
        || next.customPlayers.find((p) => p.id === playerId)
        || {};
      const syncedProfile = {
        ...baseProfile,
        id: playerId,
        name: pick.playerName || pick.name || baseProfile.name || winner.playerName,
        position: pick.position || baseProfile.position || winner.position || 'CM',
        rating: Number(pick.rating ?? baseProfile.rating ?? winner.rating) || 80,
        club: winnerBuyer.name,
        teamId: winnerBuyer.id,
        promisedRole: winner.promisedRole,
      };
      const cpIdx = next.customPlayers.findIndex((p) => p.id === playerId);
      if (cpIdx >= 0) next.customPlayers[cpIdx] = syncedProfile;
      else next.customPlayers.push(syncedProfile);

      // Record completed transfer
      next.transfers ??= [];
      const transferRecord = {
        id: `tr-sync-${playerId}-${nowMs}`,
        callId: winner.bidId,
        playerId,
        playerName: syncedProfile.name,
        position: syncedProfile.position,
        rating: syncedProfile.rating,
        sellerTeamId: seller.id,
        sellerTeamName: seller.name,
        buyerTeamId: winnerBuyer.id,
        buyerTeamName: winnerBuyer.name,
        fee: round1(winner.fee),
        salary: round1(winner.salary),
        promisedRole: winner.promisedRole,
        packageScore: winner.totalScore,
        competingBidders: scored.length,
        source: 'multiplayer-sync',
        at: nowIso,
        date: syncDate,
      };
      next.transfers.push(transferRecord);
      completedTransfers.push(transferRecord);

      // Close competing open bids and cross-channel negotiations for this player
      for (const ob of next.openBids) {
        if (ob.playerId === playerId && ob.status !== 'REJECTED' && ob.status !== 'FAILED') {
          ob.status = ob.id === winner.bidId ? 'COMPLETED' : 'OUTBID';
        }
      }
      for (const mail of next.mailItems ?? []) {
        if (mail && mail.playerId === playerId && mail.buyerTeamId !== winnerBuyer.id) {
          const st = String(mail.status || '').toLowerCase();
          if (['pending', 'pending_response', 'open', 'counter', 'negotiating'].includes(st)) {
            mail.status = 'outbid';
          }
        }
      }
      for (const call of next.calls ?? []) {
        if (call && call.playerId === playerId && call.status === 'negotiating') {
          call.status = 'cancelled';
        }
      }
      for (const sess of next.faceToFaceSessions ?? []) {
        if (sess && sess.playerId === playerId && ['awaiting_consent', 'awaiting-consent', 'active', 'negotiating', 'counter'].includes(sess.status)) {
          sess.status = 'cancelled';
        }
      }

      // Notify winner (if human)
      if (humanIdSet.has(winnerBuyer.id)) {
        pushInboxMessageMutable(next, {
          id: `inbox-transfer-done-buyer-${transferRecord.id}`,
          category: 'TRANSFER',
          recipientTeamId: winnerBuyer.id,
          senderTeamId: seller.id,
          senderName: `${seller.name} · Transferbüro`,
          title: `Transfer abgeschlossen: ${syncedProfile.name} unterschreibt!`,
          body: `${syncedProfile.name} (${syncedProfile.position}, OVR ${syncedProfile.rating}) wechselt für ${transferRecord.fee} Mio. EUR von ${seller.name} zu ${winnerBuyer.name}. Vertrag: ${transferRecord.salary} Mio. EUR Gehalt, Rolle "${transferRecord.promisedRole}".${losers.length ? ` Dein Gesamtpaket (${winner.totalScore} Pkt.) setzte sich gegen ${losers.length} Mitbewerber durch.` : ''}`,
          date: syncDate,
          createdAt: nowIso,
          isRead: false,
          resolved: true,
          actions: [],
          meta: {
            transferId: transferRecord.id,
            playerId,
            playerName: syncedProfile.name,
            position: syncedProfile.position,
            rating: syncedProfile.rating,
            buyerTeamId: winnerBuyer.id,
            buyerTeamName: winnerBuyer.name,
            sellerTeamId: seller.id,
            sellerTeamName: seller.name,
            fee: transferRecord.fee,
            salary: transferRecord.salary,
            promisedRole: transferRecord.promisedRole,
            packageScore: winner.totalScore,
            status: 'COMPLETED',
          },
        });
      }

      // Notify seller (if human)
      if (humanIdSet.has(seller.id)) {
        pushInboxMessageMutable(next, {
          id: `inbox-transfer-done-seller-${transferRecord.id}`,
          category: 'TRANSFER',
          recipientTeamId: seller.id,
          senderTeamId: winnerBuyer.id,
          senderName: `${winnerBuyer.name} · Transferbüro`,
          title: `Verkauf bestätigt: ${syncedProfile.name} zu ${winnerBuyer.name}`,
          body: `${syncedProfile.name} wechselt für ${transferRecord.fee} Mio. EUR zu ${winnerBuyer.name}. Die Ablösesumme wurde dem Vereinsbudget gutgeschrieben.`,
          date: syncDate,
          createdAt: nowIso,
          isRead: false,
          resolved: true,
          actions: [],
          meta: {
            transferId: transferRecord.id,
            playerId,
            playerName: syncedProfile.name,
            buyerTeamId: winnerBuyer.id,
            buyerTeamName: winnerBuyer.name,
            sellerTeamId: seller.id,
            sellerTeamName: seller.name,
            fee: transferRecord.fee,
            status: 'SOLD',
          },
        });
      }

      // Notify losing bidders with clear explanation of winning package
      for (const loser of losers) {
        if (!humanIdSet.has(loser.buyerTeamId)) continue;
        pushInboxMessageMutable(next, {
          id: `inbox-transfer-outbid-${loser.bidId}-${nowMs}`,
          category: 'TRANSFER',
          recipientTeamId: loser.buyerTeamId,
          senderName: `${syncedProfile.name} · Spielerberater`,
          title: `Transfer-Absage: ${syncedProfile.name} entscheidet sich für ${winnerBuyer.name}`,
          body: `Trotz Einigung mit ${seller.name} entschied sich ${syncedProfile.name} für das attraktivere Gesamtpaket von ${winnerBuyer.name} (${winner.salary} Mio. EUR Gehalt, Rolle "${winner.promisedRole}", Gesamtwertung ${winner.totalScore} vs. dein Angebot ${loser.totalScore}).`,
          date: syncDate,
          createdAt: nowIso,
          isRead: false,
          resolved: true,
          actions: [],
          meta: {
            bidId: loser.bidId,
            playerId,
            playerName: syncedProfile.name,
            winnerTeamId: winnerBuyer.id,
            winnerTeamName: winnerBuyer.name,
            winnerSalary: winner.salary,
            winnerRole: winner.promisedRole,
            winnerScore: winner.totalScore,
            loserSalary: loser.salary,
            loserRole: loser.promisedRole,
            loserScore: loser.totalScore,
            outbid: true,
          },
        });
      }
    }

    // 2d-fa. Season Free Agency Daily Resolution (human FREE_AGENT_BID + daily CPU offers)
    const queuedFaActions = queuedActions.filter((a) => a.type === 'FREE_AGENT_BID');
    const contractedIdsForFa = new Set((next.draft?.picks ?? []).map((p) => p?.playerId).filter(Boolean));
    const uncontractedFaById = new Map();
    for (const list of [playerPool, next.freeAgents, next.customPlayers]) {
      if (!Array.isArray(list)) continue;
      for (const p of list) {
        if (!p?.id || contractedIdsForFa.has(p.id) || uncontractedFaById.has(p.id)) continue;
        uncontractedFaById.set(p.id, p);
      }
    }
    const uncontractedFaPool = [...uncontractedFaById.values()];
    const runFreeAgencyStep = queuedFaActions.length > 0
      || (next.careerPhase === 'SEASON' && uncontractedFaPool.length > 0)
      || (Array.isArray(next.freeAgents) && next.freeAgents.length > 0);

    if (runFreeAgencyStep) {
      const faBidsByPlayer = new Map();
      const pushFaCandidate = (cand) => {
        if (!faBidsByPlayer.has(cand.playerId)) faBidsByPlayer.set(cand.playerId, []);
        const list = faBidsByPlayer.get(cand.playerId);
        const existingIdx = list.findIndex((x) => x.buyerTeamId === cand.buyerTeamId);
        if (existingIdx >= 0) list[existingIdx] = cand;
        else list.push(cand);
      };

      for (const act of queuedFaActions) {
        if (!uncontractedFaById.has(act.playerId)) {
          uncontractedFaById.set(act.playerId, {
            id: act.playerId,
            name: act.playerName || act.playerId,
            position: act.position || 'CM',
            rating: Number(act.rating) || 78,
            age: act.age ?? null,
            potential: act.potential ?? null,
          });
        }
        pushFaCandidate({
          action: act,
          buyerTeamId: act.buyerTeamId,
          playerId: act.playerId,
          salary: Number(act.salary) || 1,
          signingBonus: Number(act.signingBonus) || 0,
          years: Number(act.years) || 3,
          promisedRole: normalizeBiddingRole(act.promisedRole) || 'Wichtig',
          releaseClause: act.releaseClause ?? null,
          isHuman: true,
        });
      }

      // Generate daily CPU Free Agent offers
      if (uncontractedFaPool.length > 0) {
        const contestedIds = new Set(queuedFaActions.map((a) => a.playerId));
        const cpuTeams = (next.teams ?? []).filter((t) => t && t.managerType === 'cpu');
        let cpuBidsPlaced = 0;

        for (const cpu of cpuTeams) {
          if (cpuBidsPlaced >= 4 && contestedIds.size === 0) break;
          const rosterCount = (next.draft?.picks ?? []).filter((p) => p.teamId === cpu.id).length;
          if (rosterCount >= MAX_CPU_BUYER_SQUAD_SIZE) continue;
          const cpuFinance = getTeamFinanceSummary(next, cpu.id, playerPool);
          if (cpuFinance.freeWageBudget < 1.0) continue;

          const needs = analyzeTeamPositionNeeds(next, cpu.id, playerPool);
          const neededPos = new Set((needs.missingPositions ?? []).slice(0, 4).map((m) => m.position));

          const sortedTargets = [...uncontractedFaPool]
            .filter((p) => {
              const demand = getPlayerDemandProfile(next, p);
              const bonusNeed = Math.min(demand.targetBonus, cpuFinance.transferBudget);
              return demand.targetSalary * 0.85 <= cpuFinance.freeWageBudget && bonusNeed >= 0;
            })
            .sort((a, b) => {
              const aContested = contestedIds.has(a.id) ? 1 : 0;
              const bContested = contestedIds.has(b.id) ? 1 : 0;
              const aNeed = neededPos.has(normalizeCanonicalPosition(a.position || 'CM')) ? 1 : 0;
              const bNeed = neededPos.has(normalizeCanonicalPosition(b.position || 'CM')) ? 1 : 0;
              const aScore = (Number(a.rating) || 75) + (aNeed * 6) + (aContested * 8) + (hashString(`${syncDate}:${cpu.id}:${a.id}`) % 7);
              const bScore = (Number(b.rating) || 75) + (bNeed * 6) + (bContested * 8) + (hashString(`${syncDate}:${cpu.id}:${b.id}`) % 7);
              return bScore - aScore;
            });

          const target = sortedTargets[0];
          if (!target) continue;

          // On non-contested days, throttle CPU teams to ~1/3 active per day so Free Agency stays gradual
          const isContested = contestedIds.has(target.id);
          if (!isContested && (hashString(`fa-active:${syncDate}:${cpu.id}`) % 3) !== 0 && rosterCount >= 16) {
            continue;
          }

          const demand = getPlayerDemandProfile(next, target);
          const h = hashString(`fa-cpu:${syncDate}:${cpu.id}:${target.id}`);
          const salary = round1(Math.min(cpuFinance.freeWageBudget, Math.max(0.8, demand.targetSalary * (0.95 + (h % 18) / 100))));
          const signingBonus = round1(Math.min(cpuFinance.transferBudget, Math.max(0, demand.targetBonus * (0.8 + ((h >>> 4) % 30) / 100))));
          const cpuOffer = {
            buyerTeamId: cpu.id,
            playerId: target.id,
            salary,
            signingBonus,
            years: demand.preferredYears,
            promisedRole: demand.preferredRole,
            releaseClause: null,
            isHuman: false,
          };
          const evalRes = evaluateContractDemand(next, target, cpuOffer, cpu.id);
          if (!evalRes.meetsMinimum) continue;

          pushFaCandidate(cpuOffer);
          cpuBidsPlaced += 1;
        }
      }

      for (const [playerId, candidates] of faBidsByPlayer.entries()) {
        const player = uncontractedFaById.get(playerId) || {
          id: playerId,
          name: candidates[0]?.action?.playerName || playerId,
          position: candidates[0]?.action?.position || 'CM',
          rating: Number(candidates[0]?.action?.rating) || 78,
        };

        if (findPick(next, playerId)) {
          for (const c of candidates) {
            if (c.action) {
              c.action.status = 'FAILED';
              c.action.processedAt = nowIso;
            }
          }
          continue;
        }

        const validCandidates = [];
        for (const cand of candidates) {
          const buyer = findTeam(next, cand.buyerTeamId);
          const rosterCount = (next.draft?.picks ?? []).filter((p) => p.teamId === cand.buyerTeamId).length;
          const finance = getTeamFinanceSummary(next, cand.buyerTeamId, playerPool);

          if (!buyer || rosterCount >= MAX_CPU_BUYER_SQUAD_SIZE) {
            if (cand.action) {
              cand.action.status = 'FAILED';
              cand.action.processedAt = nowIso;
            }
            continue;
          }
          if (finance.transferBudget < cand.signingBonus || finance.freeWageBudget < cand.salary) {
            if (cand.action) {
              cand.action.status = 'FAILED';
              cand.action.processedAt = nowIso;
            }
            if (humanIdSet.has(buyer.id)) {
              pushInboxMessageMutable(next, {
                id: `inbox-fa-budget-${buyer.id}-${playerId}-${syncDate}`,
                category: 'CONTRACTS',
                recipientTeamId: buyer.id,
                senderName: 'Finanzabteilung',
                title: `Free-Agent-Gebot gescheitert: ${player.name}`,
                body: `Das Transfer- oder Gehaltsbudget von ${buyer.name} reicht für ${player.name} (${cand.signingBonus} Mio. Handgeld, ${cand.salary} Mio. Gehalt) nicht mehr aus.`,
                date: syncDate,
                createdAt: nowIso,
                isRead: false,
                resolved: true,
                actions: [],
                meta: { playerId, playerName: player.name, status: 'FAILED', reason: 'INSUFFICIENT_BUDGET' },
              });
            }
            continue;
          }

          const evalRes = evaluateContractDemand(next, player, cand, buyer.id);
          if (!evalRes.meetsMinimum) {
            if (cand.action) {
              cand.action.status = 'FAILED';
              cand.action.processedAt = nowIso;
            }
            if (humanIdSet.has(buyer.id)) {
              pushInboxMessageMutable(next, {
                id: `inbox-fa-rejected-${buyer.id}-${playerId}-${syncDate}`,
                category: 'CONTRACTS',
                recipientTeamId: buyer.id,
                senderName: `${player.name} · Spielerberater`,
                title: `Free-Agent-Absage: ${player.name} lehnt Angebot ab`,
                body: `${player.name} hat dein Angebot (${cand.salary} Mio. EUR/J., ${cand.signingBonus} Mio. Handgeld, Rolle "${cand.promisedRole}") abgelehnt: ${evalRes.feedback}`,
                date: syncDate,
                createdAt: nowIso,
                isRead: false,
                resolved: true,
                actions: [],
                meta: { playerId, playerName: player.name, score: evalRes.score, minThreshold: evalRes.minThreshold, status: 'REJECTED' },
              });
            }
            continue;
          }

          validCandidates.push({ ...cand, evalRes });
        }

        if (!validCandidates.length) continue;

        validCandidates.sort((a, b) => (
          b.evalRes.score - a.evalRes.score
          || (b.salary + b.signingBonus / b.years) - (a.salary + a.signingBonus / a.years)
          || b.signingBonus - a.signingBonus
          || a.buyerTeamId.localeCompare(b.buyerTeamId)
        ));

        const winner = validCandidates[0];
        const losers = validCandidates.slice(1);
        const winnerBuyer = findTeam(next, winner.buyerTeamId);
        const winnerFinanceBefore = getTeamFinanceSummary(next, winnerBuyer.id, playerPool);

        if (Number.isFinite(winnerBuyer.budget)) {
          winnerBuyer.budget = round1(Math.max(0, winnerBuyer.budget - winner.signingBonus));
        }
        winnerBuyer.freeWageBudget = round1(Math.max(0, winnerFinanceBefore.freeWageBudget - winner.salary));

        next.draft ??= { order: [], picks: [] };
        next.draft.picks ??= [];
        next.draft.picks.push({
          playerId,
          playerName: player.name,
          position: player.position || 'CM',
          rating: Number(player.rating) || 78,
          ...(player.age ? { age: player.age } : {}),
          ...(player.nationality ? { nationality: player.nationality } : {}),
          teamId: winnerBuyer.id,
          teamName: winnerBuyer.name,
          managerName: winnerBuyer.managerName || winnerBuyer.name,
          number: next.draft.picks.length + 1,
          round: 0,
          signedViaFreeAgency: true,
          acquiredVia: 'free-agency',
          at: nowIso,
        });

        const mv = calculatePlayerMarketValue({
          rating: Number(player.rating) || 78,
          position: player.position || 'CM',
          age: player.age ?? null,
          potential: player.potential ?? null,
        });
        const resolvedClause = Number.isFinite(Number(winner.releaseClause)) && Number(winner.releaseClause) > 0
          ? Math.round(Number(winner.releaseClause))
          : Math.round(Math.max(mv * 1.45, winner.salary * 11 + winner.signingBonus * 2));

        next.contracts ??= {};
        next.contracts[playerId] = {
          playerId,
          teamId: winnerBuyer.id,
          teamName: winnerBuyer.name,
          salary: round1(winner.salary),
          signingBonus: round1(winner.signingBonus),
          contractYears: winner.years,
          yearsRemaining: winner.years,
          contractUntil: currentYear + winner.years,
          marketValue: mv,
          squadRole: winner.promisedRole,
          promisedRole: winner.promisedRole,
          releaseClause: resolvedClause,
          acquiredVia: 'free-agency',
          joinedAtDate: syncDate,
          signedAt: nowIso,
        };

        const newDyn = {
          playerId,
          teamId: winnerBuyer.id,
          morale: 82,
          gmTrust: 78,
          promisedRole: winner.promisedRole,
          minutesPlayed: 0,
          appearances: 0,
          expectedMinutesShare: ROLE_EXPECTED_SHARE[winner.promisedRole] ?? 0.55,
          competitionAlert: false,
          transferListed: false,
          promisedPlaytimeUntil: null,
          lastComplaintDate: null,
          joinedAtDate: syncDate,
        };
        next.playerDynamics[playerId] = newDyn;
        syncDynamicsToMoraleMutable(next, playerId, winnerBuyer.id, newDyn, syncDate);

        next.customPlayers ??= [];
        const syncedProfile = {
          ...player,
          id: playerId,
          name: player.name,
          position: player.position || 'CM',
          rating: Number(player.rating) || 78,
          club: winnerBuyer.name,
          teamId: winnerBuyer.id,
          promisedRole: winner.promisedRole,
        };
        const cpIdx = next.customPlayers.findIndex((p) => p && p.id === playerId);
        if (cpIdx >= 0) next.customPlayers[cpIdx] = syncedProfile;
        else next.customPlayers.push(syncedProfile);

        if (Array.isArray(next.freeAgents)) {
          next.freeAgents = next.freeAgents.filter((fa) => fa && fa.id !== playerId);
        }

        next.transfers ??= [];
        const faTransferRecord = {
          id: `tr-fa-${playerId}-${nowMs}`,
          playerId,
          playerName: player.name,
          position: player.position || 'CM',
          rating: Number(player.rating) || 78,
          sellerTeamId: 'free-agency',
          sellerTeamName: 'Free Agency (Vereinslos)',
          buyerTeamId: winnerBuyer.id,
          buyerTeamName: winnerBuyer.name,
          fee: round1(winner.signingBonus),
          salary: round1(winner.salary),
          promisedRole: winner.promisedRole,
          packageScore: winner.evalRes.score,
          competingBidders: validCandidates.length,
          source: 'free-agency-sync',
          at: nowIso,
          date: syncDate,
        };
        next.transfers.push(faTransferRecord);
        completedTransfers.push(faTransferRecord);

        if (winner.action) {
          winner.action.status = 'PROCESSED';
          winner.action.processedAt = nowIso;
        }
        if (humanIdSet.has(winnerBuyer.id)) {
          pushInboxMessageMutable(next, {
            id: `inbox-fa-won-${faTransferRecord.id}`,
            category: 'CONTRACTS',
            recipientTeamId: winnerBuyer.id,
            senderName: 'Free Agency Büro',
            title: `Free-Agent-Verpflichtung: ${player.name} unterschreibt!`,
            body: `${player.name} (${player.position || 'CM'}, OVR ${player.rating || 78}) wechselt ablösefrei zu ${winnerBuyer.name}. Vertrag: ${winner.salary} Mio. EUR/J., ${winner.signingBonus} Mio. EUR Handgeld, ${winner.years} Jahre, Rolle "${winner.promisedRole}".`,
            date: syncDate,
            createdAt: nowIso,
            isRead: false,
            resolved: true,
            actions: [],
            meta: {
              transferId: faTransferRecord.id,
              playerId,
              playerName: player.name,
              buyerTeamId: winnerBuyer.id,
              fee: winner.signingBonus,
              salary: winner.salary,
              packageScore: winner.evalRes.score,
              status: 'COMPLETED',
            },
          });
        }

        for (const loser of losers) {
          if (loser.action) {
            loser.action.status = 'PROCESSED';
            loser.action.processedAt = nowIso;
          }
          if (!humanIdSet.has(loser.buyerTeamId)) continue;
          pushInboxMessageMutable(next, {
            id: `inbox-fa-outbid-${loser.buyerTeamId}-${playerId}-${nowMs}`,
            category: 'CONTRACTS',
            recipientTeamId: loser.buyerTeamId,
            senderName: `${player.name} · Spielerberater`,
            title: `Free-Agent-Absage: ${player.name} entscheidet sich für ${winnerBuyer.name}`,
            body: `${player.name} hat sich für das Gesamtpaket von ${winnerBuyer.name} entschieden (Wertung ${winner.evalRes.score} vs. dein Angebot ${loser.evalRes.score}).`,
            date: syncDate,
            createdAt: nowIso,
            isRead: false,
            resolved: true,
            actions: [],
            meta: {
              playerId,
              playerName: player.name,
              winnerTeamId: winnerBuyer.id,
              winnerTeamName: winnerBuyer.name,
              winnerScore: winner.evalRes.score,
              loserScore: loser.evalRes.score,
              outbid: true,
            },
          });
        }
      }
    }

    // 2e. Legacy delayed transfer responses & active bonus clauses (skip cloning when nothing pending)
    const hasPendingTransferResponses = (next.mailItems ?? []).some((m) => m && m.status === 'pending_response')
      || (next.calls ?? []).some((c) => c && c.status === 'pending_response');
    if (hasPendingTransferResponses) {
      const pendingRespRes = processPendingTransferResponses(next, syncDate, { now: nowIso });
      if (pendingRespRes?.league) next = pendingRespRes.league;
    }

    let triggeredBonuses = [];
    const hasActiveBonuses = (next.activeBonusClauses ?? []).some((c) => c && c.status !== 'triggered' && !c.triggeredAt);
    if (hasActiveBonuses) {
      const bonusRes = evaluateActiveBonusClauses(next, { now: nowIso });
      if (bonusRes?.league) next = bonusRes.league;
      triggeredBonuses = bonusRes?.triggered || [];
    }

    // Clear processed queued actions
    next.pendingActions = [];

    // =========================================================================
    // Step 3: Simulate Current Date Matches, Lower Tiers, Scouting & Social
    // =========================================================================
    const playersPlayedToday = new Set();
    const teamsPlayedToday = new Set();
    next.matchHistory ??= [];
    next.injuries ??= [];

    if (Array.isArray(next.schedule) && next.schedule.length > 0) {
      const savedIds = new Set(next.matchHistory.map((m) => m.matchId ?? m.fixtureId));

      next.schedule = next.schedule.map((fixture) => {
        if (!fixture || fixture.date !== syncDate || fixture.status === 'completed') {
          return fixture;
        }

        const sim = simulateFixture(next, fixture, playerPool);
        const homeTeam = findTeam(next, fixture.homeId);
        const awayTeam = findTeam(next, fixture.awayId);

        const compactMotm = sim.manOfTheMatch ? {
          id: sim.manOfTheMatch.id,
          name: sim.manOfTheMatch.name,
          position: sim.manOfTheMatch.position,
          rating: sim.manOfTheMatch.rating,
          shirtNumber: sim.manOfTheMatch.shirtNumber,
          matchRating: sim.manOfTheMatch.matchRating,
          goals: sim.manOfTheMatch.goals || 0,
          assists: sim.manOfTheMatch.assists || 0,
          teamId: sim.manOfTheMatch.teamId,
          teamName: sim.manOfTheMatch.teamName,
        } : null;

        recordMatchToPlayerStats(next, sim, fixture);

        if (!savedIds.has(fixture.id)) {
          next.matchHistory.push({
            matchId: fixture.id,
            fixtureId: fixture.id,
            round: fixture.round,
            date: fixture.date,
            homeId: fixture.homeId,
            awayId: fixture.awayId,
            homeScore: sim.homeScore,
            awayScore: sim.awayScore,
            at: new Date(`${fixture.date}T18:00:00Z`).toISOString(),
            source: 'multiplayer-daily-sync',
          });
          savedIds.add(fixture.id);
        }

        teamsPlayedToday.add(fixture.homeId);
        teamsPlayedToday.add(fixture.awayId);

        // Record minutes played & appearances in playerDynamics
        const trackSideMinutes = (lineup, sideTeamId) => {
          for (const p of lineup || []) {
            if (!p?.id || String(p.id).includes('-sub-')) continue;
            playersPlayedToday.add(p.id);
            const dyn = getPlayerDynamics(next, p.id, sideTeamId);
            dyn.minutesPlayed = Math.round((dyn.minutesPlayed || 0) + (Number(p.minutesPlayed) || 90));
            dyn.appearances = Math.max((dyn.appearances || 0) + 1, Number(next.playerStats?.[p.id]?.matches) || 0);
            next.playerDynamics[p.id] = dyn;
          }
        };
        trackSideMinutes(sim.lineups?.home, fixture.homeId);
        trackSideMinutes(sim.lineups?.away, fixture.awayId);

        // Lightweight realistic injury roll (~3.5% per match)
        const injuries = [];
        const allStarters = [
          ...(sim.lineups?.home || []).map((p) => ({ ...p, teamId: fixture.homeId, teamName: homeTeam?.name || fixture.homeId })),
          ...(sim.lineups?.away || []).map((p) => ({ ...p, teamId: fixture.awayId, teamName: awayTeam?.name || fixture.awayId })),
        ].filter((p) => p?.id && !String(p.id).includes('-sub-'));

        if (allStarters.length > 0) {
          const injHash = hashString(`injury:${fixture.id}:${syncDate}`);
          if ((injHash % 1000) < 35) {
            const victim = allStarters[(injHash >>> 5) % allStarters.length];
            const injType = INJURY_TYPES[(injHash >>> 11) % INJURY_TYPES.length];
            const injury = {
              playerId: victim.id,
              playerName: victim.name,
              teamId: victim.teamId,
              teamName: victim.teamName,
              type: injType.label,
              daysOut: injType.days,
              returnDate: addIsoDays(syncDate, injType.days),
              date: syncDate,
            };
            injuries.push(injury);
            next.injuries.unshift(injury);
            next.injuries = next.injuries.slice(0, 60);
          }
        }

        const scorers = (sim.events || [])
          .filter((ev) => ev.type === 'goal')
          .map((ev) => ({
            minute: ev.minute,
            playerId: ev.playerId || '',
            playerName: ev.player || 'Torschütze',
            teamId: ev.teamId,
            teamName: ev.teamName || '',
            assist: ev.assist || null,
          }));

        const cards = (sim.cards || []).map((c) => ({
          minute: c.minute,
          type: c.type || c.card || 'yellow',
          playerId: c.playerId || '',
          playerName: c.player || c.playerName || 'Spieler',
          teamId: c.teamId,
        }));

        const matchReport = {
          fixtureId: fixture.id,
          round: fixture.round,
          date: syncDate,
          homeId: fixture.homeId,
          homeName: homeTeam?.name || fixture.homeId,
          awayId: fixture.awayId,
          awayName: awayTeam?.name || fixture.awayId,
          homeScore: sim.homeScore,
          awayScore: sim.awayScore,
          scorers,
          cards,
          injuries,
          manOfTheMatch: compactMotm,
          stats: {
            possession: sim.stats?.possession || null,
            xG: sim.stats?.xG || null,
            shots: sim.stats?.shots || null,
          },
          lineupMinutes: {
            home: (sim.lineups?.home || []).map((p) => ({
              playerId: p.id,
              name: p.name,
              minutesPlayed: p.minutesPlayed || 90,
              matchRating: p.matchRating || 6.5,
            })),
            away: (sim.lineups?.away || []).map((p) => ({
              playerId: p.id,
              name: p.name,
              minutesPlayed: p.minutesPlayed || 90,
              matchRating: p.matchRating || 6.5,
            })),
          },
        };

        simulatedMatches.push(matchReport);

        // Send MATCH_REPORT inbox message to participating human managers
        const scorerLine = scorers.length
          ? `Tore: ${scorers.map((s) => `${s.playerName} (${s.minute}.)`).join(', ')}.`
          : 'Keine Tore in einer umkämpften Partie.';
        const cardLine = cards.length ? ` Karten: ${cards.length}.` : '';
        const injLine = injuries.length
          ? ` Verletzung: ${injuries.map((i) => `${i.playerName} (${i.type}, ca. ${i.daysOut} Tage)`).join(', ')}.`
          : '';
        const motmLine = compactMotm ? ` Spieler des Spiels: ${compactMotm.name} (${compactMotm.matchRating}).` : '';

        for (const participantId of [fixture.homeId, fixture.awayId]) {
          if (!humanIdSet.has(participantId)) continue;
          pushInboxMessageMutable(next, {
            id: `inbox-match-${fixture.id}-${participantId}`,
            category: 'MATCH_REPORT',
            recipientTeamId: participantId,
            senderName: 'Co-Trainer & Spielanalyse',
            title: `Spielbericht: ${matchReport.homeName} ${matchReport.homeScore}:${matchReport.awayScore} ${matchReport.awayName}`,
            body: `Spieltag ${fixture.round} (${formatGermanDate(syncDate)}): ${matchReport.homeName} ${matchReport.homeScore}:${matchReport.awayScore} ${matchReport.awayName}. ${scorerLine}${cardLine}${injLine}${motmLine}`,
            date: syncDate,
            createdAt: nowIso,
            isRead: false,
            resolved: false,
            actions: [],
            meta: matchReport,
          });
        }

        return {
          ...fixture,
          status: 'completed',
          homeScore: sim.homeScore,
          awayScore: sim.awayScore,
          events: sim.events,
          stats: sim.stats,
          manOfTheMatch: compactMotm,
          syncedVia: 'multiplayer-daily-sync',
        };
      });
    }

    // 3b. Simulate Lower Tiers through syncDate (zero-clone in-place & fast no-op on non-matchdays)
    let lowerTierSimulatedCount = 0;
    const lowerRes = simulateLowerTiersThroughDate(next, syncDate, { mutateInPlace: true });
    if (lowerRes?.league) {
      next = lowerRes.league;
      lowerTierSimulatedCount = lowerRes.simulatedCount || 0;
    }

    const scoutContractRes = advanceScoutContractsAndOffers(next, { currentDate: syncDate });
    if (scoutContractRes?.league) next = scoutContractRes.league;

    // 3c. Advance Scouting Assignments by 24h & send SCOUTING inbox alerts on 35%/65%/100% discoveries
    let newlyScouted = [];
    const hasActiveScouts = (next.scoutingAssignments ?? []).some((a) => a && a.status === 'active');
    if (hasActiveScouts) {
      const scoutRes = advanceScoutingAssignments(next, {
        currentDate: syncDate,
        hoursAdvanced: 24,
        allPlayers: playerPool,
      });
      if (scoutRes?.league) next = scoutRes.league;
      newlyScouted = scoutRes?.newlyDiscovered || [];
    }
    if (newlyScouted.length > 0) {
      const assignmentTeamMap = new Map(
        (next.scoutingAssignments || []).map((a) => [a.id, a]),
      );
      const discoveriesByTeam = new Map();
      for (const rec of newlyScouted) {
        const assignment = assignmentTeamMap.get(rec.assignmentId);
        const teamId = assignment?.teamId || '';
        if (!teamId || !humanIdSet.has(teamId)) continue;
        if (!discoveriesByTeam.has(teamId)) discoveriesByTeam.set(teamId, []);
        discoveriesByTeam.get(teamId).push({ ...rec, progressPct: assignment?.progressPct || rec.progressPct || 35 });
      }
      for (const [teamId, items] of discoveriesByTeam.entries()) {
        const first = items[0];
        const previewNames = items.slice(0, 3).map((i) => {
          const fullyVetted = Boolean(i.isFullyVetted || (Number(i.progressPct) || 0) >= 100);
          const shownOvr = i.displayedOvr || (fullyVetted ? i.rating : '??');
          return `${i.playerName} (${i.position}, OVR ${shownOvr})`;
        }).join(', ');
        pushInboxMessageMutable(next, {
          id: `inbox-scouting-${teamId}-${first.assignmentId || 'mission'}-${syncDate}`,
          category: 'SCOUTING',
          recipientTeamId: teamId,
          senderName: first.scoutName ? `${first.scoutName} · Scouting` : 'Scouting-Abteilung',
          title: `Scouting-Bericht (${first.regionLabel || 'Europa'}): ${items.length} neue Empfehlung${items.length === 1 ? '' : 'en'}`,
          body: `Deine Scouting-Mission in ${first.regionLabel || 'Europa'} (${first.progressPct || 35}% Fortschritt) hat neue Spieler entdeckt: ${previewNames}.`,
          date: syncDate,
          createdAt: nowIso,
          isRead: false,
          resolved: false,
          actions: ['OPEN_SCOUTING'],
          meta: {
            assignmentId: first.assignmentId || '',
            regionLabel: first.regionLabel || '',
            scoutName: first.scoutName || '',
            count: items.length,
            discoveries: items.slice(0, 6).map((i) => {
              const fullyVetted = Boolean(i.isFullyVetted || (Number(i.progressPct) || 0) >= 100);
              return {
                playerId: i.playerId,
                playerName: i.playerName,
                position: i.position,
                displayedOvr: i.displayedOvr || (fullyVetted ? String(i.rating ?? '') : '??'),
                rating: fullyVetted ? i.rating : null,
                potential: fullyVetted ? i.potential : null,
                isFullyVetted: fullyVetted,
              };
            }),
          },
        });
      }
    }

    // 3d. Tick Social Groups by 1 day for EVERY team in one zero-clone pass!
    tickAllSocialGroupsMutable(next, {
      daysPassed: 1,
      currentDate: syncDate,
      allPlayers: playerPool,
    });

    // =========================================================================
    // Step 4: Morale & GM-Trust Dynamics
    // =========================================================================

    // 4a. Pre-sync existing playerDynamics morale into playerMorale before legacy morale tick
    next.playerMorale ??= {};
    for (const [pid, dyn] of Object.entries(next.playerDynamics)) {
      if (dyn && Number.isFinite(Number(dyn.morale))) {
        syncDynamicsToMoraleMutable(next, pid, dyn.teamId || '', dyn, syncDate);
      }
    }

    // Run team morale evaluation in-place (zero per-team 4MB clones!)
    const moraleRes = evaluateAllTeamsMorale(next, {
      currentDate: syncDate,
      allPlayers: playerPool,
      playedTeamIds: teamsPlayedToday,
      mutateInPlace: true,
    });
    if (moraleRes?.league) next = moraleRes.league;

    // Mirror any incoming rival offers triggered by media escalation into new FM inboxMessages
    for (const offer of moraleRes?.newOffers || []) {
      if (!offer || !humanIdSet.has(offer.sellerTeamId)) continue;
      const bidId = `bid-esc-${offer.id}`;
      const existingBid = next.openBids.some((b) => b.id === bidId);
      if (!existingBid) {
        const salary = Math.max(1.5, round1((Number(offer.marketValue) || 30) * 0.11));
        const role = defaultRoleForRating(offer.rating);
        next.openBids.push({
          id: bidId,
          buyerTeamId: offer.buyerTeamId,
          buyerTeamName: offer.buyerTeamName,
          sellerTeamId: offer.sellerTeamId,
          sellerTeamName: offer.sellerTeamName,
          playerId: offer.playerId,
          playerName: offer.playerName,
          position: offer.position || 'CM',
          rating: Number(offer.rating) || 80,
          fee: Number(offer.fee) || 20,
          salary,
          promisedRole: role,
          status: 'OPEN',
          waitingOnTeamId: offer.sellerTeamId,
          round: 1,
          source: 'morale-escalation',
          createdDate: syncDate,
          createdAt: nowIso,
        });
        pushInboxMessageMutable(next, {
          id: `inbox-esc-${offer.id}`,
          category: 'TRANSFER',
          recipientTeamId: offer.sellerTeamId,
          senderTeamId: offer.buyerTeamId,
          senderName: `${offer.buyerTeamName} (Krisen-Angebot)`,
          title: offer.subject || `Krisen-Angebot für ${offer.playerName}: ${offer.fee} Mio. EUR`,
          body: offer.body || `${offer.buyerTeamName} nutzt die Kabinen-Unruhe und bietet ${offer.fee} Mio. EUR für ${offer.playerName}.`,
          date: syncDate,
          createdAt: nowIso,
          isRead: false,
          resolved: false,
          actions: ['ACCEPT', 'REJECT', 'NEGOTIATE'],
          meta: {
            bidId,
            buyerTeamId: offer.buyerTeamId,
            buyerTeamName: offer.buyerTeamName,
            sellerTeamId: offer.sellerTeamId,
            sellerTeamName: offer.sellerTeamName,
            playerId: offer.playerId,
            playerName: offer.playerName,
            position: offer.position || 'CM',
            rating: Number(offer.rating) || 80,
            fee: Number(offer.fee) || 20,
            salary,
            promisedRole: role,
            source: 'morale-escalation',
          },
        });
      }
    }

    // 4b. Sync playerMorale back into playerDynamics & evaluate promisedRole vs minutes share
    for (const team of next.teams ?? []) {
      const roster = getTeamRoster(next, team.id, playerPool);
      if (!roster.length) continue;
      const teamMatches = countCompletedTeamMatches(next, team.id);
      const teamPlayed = teamsPlayedToday.has(team.id);

      for (const player of roster) {
        const dyn = getPlayerDynamics(next, player.id, team.id);
        const moraleRecord = next.playerMorale?.[player.id];
        if (moraleRecord && Number.isFinite(Number(moraleRecord.score))) {
          dyn.morale = clamp(Math.round(moraleRecord.score), 0, 100);
        }

        // Compare actual playing time share against promisedRole ONLY on actual matchdays for that club (and outside 14-day grace period!)
        const inGracePeriod = isPlayerInSigningGracePeriod(next, player.id, syncDate);
        if (teamMatches > 0 && teamPlayed && !inGracePeriod) {
          const maxPossibleMinutes = teamMatches * 90;
          const actualShare = maxPossibleMinutes > 0
            ? clamp(dyn.minutesPlayed / maxPossibleMinutes, 0, 1)
            : 0;
          const expectedShare = ROLE_EXPECTED_SHARE[dyn.promisedRole] ?? 0.30;
          const gap = expectedShare - actualShare;

          if (gap > 0.15) {
            const heavyDrop = dyn.promisedRole === 'Schlüsselspieler' || gap >= 0.35;
            dyn.gmTrust = clamp(dyn.gmTrust - (heavyDrop ? 8 : 5), 0, 100);
            dyn.morale = clamp(dyn.morale - (heavyDrop ? 6 : 4), 0, 100);
            if (dyn.promisedPlaytimeUntil && syncDate <= dyn.promisedPlaytimeUntil && !playersPlayedToday.has(player.id)) {
              dyn.gmTrust = clamp(dyn.gmTrust - 4, 0, 100);
              const conflictRes = handleCoreGroupConflict(next, team.id, player.id, 'broken-promise', {
                currentDate: syncDate,
                allPlayers: playerPool,
              });
              if (conflictRes?.solidarityBacklash && conflictRes.league) {
                next.socialGroups = conflictRes.league.socialGroups;
                next.playerMorale = conflictRes.league.playerMorale;
                if (Array.isArray(conflictRes.league.news)) next.news = conflictRes.league.news;
              }
            }
          } else if (actualShare >= expectedShare) {
            dyn.gmTrust = clamp(dyn.gmTrust + 2, 0, 100);
            dyn.morale = clamp(dyn.morale + 1, 0, 100);
          }
        }

        next.playerDynamics[player.id] = dyn;
        syncDynamicsToMoraleMutable(next, player.id, team.id, dyn, syncDate);
      }
    }

    // 4c. Competition Unhappiness: arrival today on same canonical position (fee >= 18 or rating >= incumbent.rating - 2)
    for (const tr of completedTransfers) {
      const arrivalPos = normalizeCanonicalPosition(tr.position || 'CM');
      const arrivalRating = Number(tr.rating) || 80;
      const arrivalFee = Number(tr.fee) || 0;
      const buyerRoster = getTeamRoster(next, tr.buyerTeamId, playerPool);

      for (const incumbent of buyerRoster) {
        if (incumbent.id === tr.playerId) continue;
        const incPos = normalizeCanonicalPosition(incumbent.position || 'CM');
        const incRating = Number(incumbent.rating) || 75;
        if (incPos === arrivalPos && (arrivalFee >= 18 || arrivalRating >= incRating - 2)) {
          const dyn = getPlayerDynamics(next, incumbent.id, tr.buyerTeamId);
          dyn.morale = clamp(dyn.morale - 10, 0, 100);
          dyn.gmTrust = clamp(dyn.gmTrust - 8, 0, 100);
          dyn.competitionAlert = true;
          next.playerDynamics[incumbent.id] = dyn;
          syncDynamicsToMoraleMutable(next, incumbent.id, tr.buyerTeamId, dyn, syncDate);
        }
      }
    }

    // 4d. Generate interactive MORALE inbox messages for human club players with morale < 40 OR gmTrust < 40 (7-day dedupe)
    const unhappyStarsSummary = [];
    for (const humanTeam of humanTeams) {
      const roster = getTeamRoster(next, humanTeam.id, playerPool);
      for (const player of roster) {
        const dyn = getPlayerDynamics(next, player.id, humanTeam.id);
        if (dyn.morale >= 40 && dyn.gmTrust >= 40) continue;
        if (isPlayerInSigningGracePeriod(next, player.id, syncDate)) continue;

        unhappyStarsSummary.push({
          playerId: player.id,
          playerName: player.name,
          teamId: humanTeam.id,
          teamName: humanTeam.name,
          position: player.position || 'CM',
          rating: Number(player.rating) || 78,
          morale: dyn.morale,
          gmTrust: dyn.gmTrust,
          promisedRole: dyn.promisedRole,
        });

        const recentlyComplained = Boolean(
          dyn.lastComplaintDate && diffCalendarDays(dyn.lastComplaintDate, syncDate) < 7,
        );
        if (recentlyComplained) continue;

        dyn.lastComplaintDate = syncDate;
        next.playerDynamics[player.id] = dyn;

        const reasonText = dyn.competitionAlert
          ? `Nach der jüngsten Verpflichtung auf der Position ${player.position || 'CM'} fürchtet ${player.name} um seinen Platz im Team.`
          : `${player.name} ist unzufrieden mit der aktuellen Einsatzzeit im Vergleich zur versprochenen Rolle "${dyn.promisedRole}".`;

        const moraleActions = dyn.transferListed
          ? ['PROMISE_PLAYTIME']
          : ['PROMISE_PLAYTIME', 'TRANSFER_LIST'];

        const alertMsg = {
          id: `inbox-morale-${humanTeam.id}-${player.id}-${syncDate}`,
          category: 'MORALE',
          recipientTeamId: humanTeam.id,
          senderName: `${player.name} (${player.position || 'CM'})`,
          title: dyn.competitionAlert
            ? `Konkurrenzdruck: ${player.name} fordert ein Gespräch`
            : `Unzufriedenheit: ${player.name} sucht das Gespräch`,
          body: `${reasonText} Aktuelle Werte — Moral: ${dyn.morale}/100, GM-Vertrauen: ${dyn.gmTrust}/100 (Einsätze: ${dyn.appearances}, Minuten: ${dyn.minutesPlayed}).`,
          date: syncDate,
          createdAt: nowIso,
          isRead: false,
          resolved: false,
          actions: moraleActions,
          meta: {
            playerId: player.id,
            playerName: player.name,
            position: player.position || 'CM',
            rating: Number(player.rating) || 78,
            teamId: humanTeam.id,
            teamName: humanTeam.name,
            morale: dyn.morale,
            gmTrust: dyn.gmTrust,
            promisedRole: dyn.promisedRole,
            minutesPlayed: dyn.minutesPlayed,
            appearances: dyn.appearances,
            expectedMinutesShare: dyn.expectedMinutesShare,
            competitionAlert: dyn.competitionAlert,
          },
        };
        pushInboxMessageMutable(next, alertMsg);
        moraleAlerts.push(alertMsg);
      }
    }

    // 4e. End-of-season CONTRACTS expiry warnings (April/May) for human club players with <= 1 season remaining
    const syncMonth = Number(String(syncDate || '').slice(5, 7)) || 0;
    const syncMonthKey = String(syncDate || '').slice(0, 7);
    if (syncMonth === 4 || syncMonth === 5) {
      for (const humanTeam of humanTeams) {
        const roster = getTeamRoster(next, humanTeam.id, playerPool);
        for (const player of roster) {
          const contract = next.contracts?.[player.id];
          if (!contract) continue;
          const yearsLeft = Number(contract.yearsRemaining);
          const expiresSoon = (Number.isFinite(yearsLeft) && yearsLeft <= 1)
            || (Number.isFinite(Number(contract.contractUntil)) && Number(contract.contractUntil) <= currentYear);
          if (!expiresSoon) continue;
          const warnId = `inbox-contract-warn-${humanTeam.id}-${player.id}-${syncMonthKey}`;
          if ((next.inboxMessages || []).some((m) => m.id === warnId)) continue;
          pushInboxMessageMutable(next, {
            id: warnId,
            category: 'CONTRACTS',
            recipientTeamId: humanTeam.id,
            senderName: 'Vertragsabteilung',
            title: `Vertrag läuft aus: ${player.name} (${player.position || 'CM'}, OVR ${player.rating || 78})`,
            body: `Der Vertrag von ${player.name} läuft zum Saisonende ab (${Math.max(0, Number.isFinite(yearsLeft) ? yearsLeft : 1)} Saison Restlaufzeit, Gehalt ${contract.salary || 4} Mio. EUR). Ohne Verlängerung verlässt der Spieler den Verein beim Saisonwechsel ablösefrei.`,
            date: syncDate,
            createdAt: nowIso,
            isRead: false,
            resolved: false,
            actions: ['RENEW_CONTRACT'],
            meta: {
              playerId: player.id,
              playerName: player.name,
              position: player.position || 'CM',
              rating: Number(player.rating) || 78,
              teamId: humanTeam.id,
              teamName: humanTeam.name,
              yearsRemaining: Number.isFinite(yearsLeft) ? yearsLeft : 1,
              salary: Number(contract.salary) || 4,
            },
          });
        }
      }
    }

    // =========================================================================
    // Step 5: Daily Recap & World News
    // =========================================================================
    const nextDate = addIsoDays(syncDate, 1);
    const adminDisplayName = actorTeam?.managerName || actorTeam?.name || next.adminName || 'Liga-Admin';
    const triggerNotice = triggeredBy === 'ADMIN_FORCE'
      ? `Der Tag wurde von Liga-Admin ${adminDisplayName} sofort für alle Manager simuliert.`
      : triggeredBy === 'TIMER'
        ? 'Auto-Timer: Die 60-Minuten-Phase ist abgelaufen und der nächste Tag wurde automatisch gestartet.'
        : 'Alle Manager bereit: Alle menschlichen Manager haben bestätigt und den Tag synchron fortgesetzt.';

    const topTransfers = [...completedTransfers]
      .sort((a, b) => (Number(b.fee) || 0) - (Number(a.fee) || 0))
      .slice(0, 6)
      .map((t) => ({
        playerId: t.playerId,
        playerName: t.playerName,
        position: t.position,
        rating: t.rating,
        fromTeamName: t.sellerTeamName,
        toTeamName: t.buyerTeamName,
        fee: t.fee,
        salary: t.salary,
        promisedRole: t.promisedRole,
      }));

    const matchHighlights = simulatedMatches.slice(0, 15).map((m) => ({
      fixtureId: m.fixtureId,
      round: m.round,
      homeName: m.homeName,
      awayName: m.awayName,
      homeScore: m.homeScore,
      awayScore: m.awayScore,
    }));

    const dailyRecap = {
      date: syncDate,
      nextDate,
      dayNumber: next.gameSession.dayNumber,
      triggeredBy,
      triggeredByName: triggeredBy === 'TIMER' ? 'Auto-Timer' : adminDisplayName,
      triggerNotice,
      topTransfers,
      matches: matchHighlights,
      simulatedMatchesCount: simulatedMatches.length,
      lowerTierMatchesCount: lowerTierSimulatedCount,
      unhappyStars: unhappyStarsSummary.slice(0, 8),
      bonusClausesTriggered: triggeredBonuses.length,
      scoutingDiscoveriesCount: newlyScouted.length,
    };

    const recapBodyParts = [triggerNotice];
    if (topTransfers.length > 0) {
      recapBodyParts.push(
        `Top-Transfers: ${topTransfers.slice(0, 3).map((t) => `${t.playerName} (${t.fromTeamName} -> ${t.toTeamName}, ${t.fee} Mio. EUR)`).join('; ')}.`,
      );
    } else {
      recapBodyParts.push('Transfers: Heute wurden keine abgeschlossenen Transfers vermeldet.');
    }
    if (matchHighlights.length > 0) {
      recapBodyParts.push(
        `Spieltag (${matchHighlights.length} Partien): ${matchHighlights.slice(0, 4).map((m) => `${m.homeName} ${m.homeScore}:${m.awayScore} ${m.awayName}`).join(' | ')}.`,
      );
    } else {
      recapBodyParts.push('Spielplan: Heute standen keine Tier-1-Pflichtspiele an.');
    }
    if (unhappyStarsSummary.length > 0) {
      recapBodyParts.push(
        `Kabinen-Radar: ${unhappyStarsSummary.slice(0, 3).map((u) => `${u.playerName} (${u.teamName}, Moral ${u.morale}/Trust ${u.gmTrust})`).join(', ')}.`,
      );
    }
    if (newlyScouted.length > 0) {
      recapBodyParts.push(
        `Scouting: ${newlyScouted.length} neue Spielerempfehlung${newlyScouted.length === 1 ? '' : 'en'} im Postfach.`,
      );
    }

    const recapBody = recapBodyParts.join(' ');
    const recapTitle = triggeredBy === 'ADMIN_FORCE'
      ? `Tages-Recap ${formatGermanDate(syncDate)} (Admin-Sofortstart)`
      : `Tages-Recap ${formatGermanDate(syncDate)}`;

    for (const humanTeam of humanTeams) {
      pushInboxMessageMutable(next, {
        id: `inbox-recap-${humanTeam.id}-${syncDate}-d${next.gameSession.dayNumber}`,
        category: 'DAILY_RECAP',
        recipientTeamId: humanTeam.id,
        senderName: 'Super League Tagesbericht',
        title: recapTitle,
        body: recapBody,
        date: syncDate,
        createdAt: nowIso,
        isRead: false,
        resolved: false,
        actions: [],
        meta: dailyRecap,
      });
    }

    next.news ??= [];
    const newsId = `news-daily-recap-${syncDate}-d${next.gameSession.dayNumber}`;
    if (!next.news.some((n) => n.id === newsId)) {
      next.news.unshift({
        id: newsId,
        type: 'daily-recap',
        category: 'all',
        authorName: 'Super League Live-Desk',
        authorHandle: '@superleague_sync',
        authorAvatar: 'SL',
        verified: true,
        badge: triggeredBy === 'ADMIN_FORCE' ? 'ADMIN-SYNC' : 'TAGES-RECAP',
        date: syncDate,
        createdAt: nowIso,
        headline: recapTitle,
        text: recapBody,
      });
      next.news = next.news.slice(0, 150);
    }

    // =========================================================================
    // Step 6: Reset for Next Day
    // =========================================================================
    next.currentDate = nextDate;
    next.currentHour = 9;
    next.gameSession = {
      ...next.gameSession,
      currentDate: nextDate,
      readyPlayers: [],
      isSimulating: false,
      phaseStartedAt: nowMs,
      phaseEndTime: nowMs + next.gameSession.phaseDurationMs,
      dayNumber: (Number(next.gameSession.dayNumber) || 1) + 1,
      lastSyncTriggeredBy: triggeredBy,
      lastSyncAt: nowIso,
      lastDailyRecap: dailyRecap,
    };

    const summary = {
      previousDate: syncDate,
      currentDate: nextDate,
      dayNumber: next.gameSession.dayNumber,
      triggeredBy,
      completedTransfersCount: completedTransfers.length,
      simulatedMatchesCount: simulatedMatches.length,
      lowerTierMatchesCount: lowerTierSimulatedCount,
      moraleAlertsCount: moraleAlerts.length,
      triggerNotice,
    };

    return {
      league: next,
      summary,
      dailyRecap,
      completedTransfers,
      simulatedMatches,
      moraleAlerts,
    };
  } catch (err) {
    next.gameSession.isSimulating = false;
    return {
      league: next,
      error: err?.message || 'Fehler während der Tagessimulation.',
    };
  }
}

export function processThroughNextMatchdaySync(
  league,
  { actorTeamId = '', playerPool = [], now = Date.now() } = {},
) {
  if (!league || typeof league !== 'object') {
    return { league, error: 'Keine aktive Liga vorhanden.' };
  }
  if (!isLeagueAdmin(league, actorTeamId)) {
    return {
      league,
      error: 'Nur der Liga-Admin darf bis zum nächsten Spieltag simulieren.',
      unauthorized: true,
    };
  }

  const ensured = ensureGameSession(league, { now }).league;
  if (ensured.gameSession.isSimulating) {
    return { league, error: 'Tagessimulation läuft bereits.', locked: true };
  }

  const startDate = ensured.gameSession.currentDate;
  const targetDate = getNextOpenMatchdayDate(ensured);

  if (!targetDate) {
    return {
      league,
      summary: {
        targetDate: null,
        daysAdvanced: 0,
        dailySyncCount: 0,
        completedTransfersCount: 0,
        simulatedMatchesCount: 0,
        lowerTierMatchesCount: 0,
        finalDailyRecap: null,
        noUpcomingFixtures: true,
      },
    };
  }

  if (targetDate === startDate) {
    return {
      league,
      summary: {
        targetDate,
        daysAdvanced: 0,
        dailySyncCount: 0,
        completedTransfersCount: 0,
        simulatedMatchesCount: 0,
        lowerTierMatchesCount: 0,
        finalDailyRecap: null,
        noUpcomingFixtures: false,
      },
    };
  }

  let next = ensured;
  let daysAdvanced = 0;
  let completedTransfersCount = 0;
  let simulatedMatchesCount = 0;
  let lowerTierMatchesCount = 0;
  let finalDailyRecap = null;

  while (true) {
    const currentDate = next.gameSession?.currentDate || next.currentDate || startDate;
    if (currentDate >= targetDate) break;
    if (daysAdvanced >= 366) {
      return { league, error: 'Der nächste Spieltag liegt mehr als 366 Tage entfernt.' };
    }

    const result = processNextDaySync(next, {
      triggeredBy: 'ADMIN_FORCE',
      actorTeamId,
      playerPool,
      now,
      mutateInPlace: true,
    });
    if (result.error) {
      return {
        league,
        error: result.error,
        unauthorized: result.unauthorized,
        locked: result.locked,
      };
    }

    const updatedDate = result.league?.gameSession?.currentDate || result.league?.currentDate;
    if (!updatedDate || updatedDate <= currentDate) {
      return { league, error: 'Die Tages-Synchronisierung hat das Datum nicht weitergesetzt.' };
    }

    next = result.league;
    daysAdvanced += 1;
    completedTransfersCount += Number(result.summary?.completedTransfersCount) || 0;
    simulatedMatchesCount += Number(result.summary?.simulatedMatchesCount) || 0;
    lowerTierMatchesCount += Number(result.summary?.lowerTierMatchesCount) || 0;
    finalDailyRecap = result.dailyRecap || null;
  }

  return {
    league: next,
    summary: {
      targetDate,
      daysAdvanced,
      dailySyncCount: daysAdvanced,
      completedTransfersCount,
      simulatedMatchesCount,
      lowerTierMatchesCount,
      finalDailyRecap,
      noUpcomingFixtures: false,
    },
  };
}

function isFixtureAlreadyPlayed(fixture) {
  if (!fixture || typeof fixture !== 'object') return true;
  const status = String(fixture.status || '').trim().toLowerCase();
  if (status === 'completed' || status === 'played' || status === 'finished') return true;
  if (fixture.played === true) return true;
  return false;
}

function extractFixtureTeamIds(fixture) {
  const homeId = String(fixture?.homeId || fixture?.homeTeamId || fixture?.home?.teamId || '').trim();
  const awayId = String(fixture?.awayId || fixture?.awayTeamId || fixture?.away?.teamId || '').trim();
  return { homeId, awayId };
}

/**
 * Finds the earliest upcoming unplayed matchday (>= currentDate) featuring at least one
 * Human-vs-Human fixture across the league schedule and any dated knockout/cup fixtures.
 * Returns `{ date, round, fixtures }` or `null`.
 */
export function findNextHumanVsHumanMatchday(league) {
  if (!league || typeof league !== 'object') return null;

  const currentDate = String(league.gameSession?.currentDate || league.currentDate || '').trim();
  if (!isValidIsoDate(currentDate)) return null;

  const teams = Array.isArray(league.teams) ? league.teams : [];
  const teamsById = new Map(teams.map((t) => [t.id, t]));
  const humanIds = new Set(teams.filter((t) => t?.managerType === 'human').map((t) => t.id));
  if (humanIds.size < 2) return null;

  const candidates = [];
  const seenKeys = new Set();

  const pushCandidate = (fixture, { competition = 'league', fallbackRound = null } = {}) => {
    if (!fixture || typeof fixture !== 'object') return;
    if (isFixtureAlreadyPlayed(fixture)) return;
    if (fixture.winnerTeamId) return;
    const date = String(fixture.date || '').trim();
    if (!isValidIsoDate(date) || date < currentDate) return;

    const { homeId, awayId } = extractFixtureTeamIds(fixture);
    if (!homeId || !awayId || homeId === awayId) return;
    if (!humanIds.has(homeId) || !humanIds.has(awayId)) return;

    const id = String(fixture.id || `${competition}-${date}-${homeId}-${awayId}`);
    const dedupeKey = `${competition}:${id}:${date}:${homeId}:${awayId}`;
    if (seenKeys.has(dedupeKey)) return;
    seenKeys.add(dedupeKey);

    const homeTeam = teamsById.get(homeId);
    const awayTeam = teamsById.get(awayId);
    candidates.push({
      id,
      date,
      round: fixture.round ?? fallbackRound,
      roundLabel: fixture.roundLabel || null,
      homeId,
      awayId,
      homeName: homeTeam?.name || fixture.homeName || fixture.home?.teamName || homeId,
      awayName: awayTeam?.name || fixture.awayName || fixture.away?.teamName || awayId,
      competition: fixture.competition || competition,
      status: fixture.status || 'scheduled',
    });
  };

  for (const fixture of Array.isArray(league.schedule) ? league.schedule : []) {
    pushCandidate(fixture, { competition: fixture?.competition || 'league' });
  }

  if (league.knockout?.rounds && typeof league.knockout.rounds === 'object') {
    for (const [roundKey, matches] of Object.entries(league.knockout.rounds)) {
      if (!Array.isArray(matches)) continue;
      for (const match of matches) {
        pushCandidate(match, {
          competition: 'knockout',
          fallbackRound: match?.roundLabel || match?.round || roundKey,
        });
      }
    }
  }

  const cupSources = [
    league.cupSchedule,
    league.cupFixtures,
    league.cup?.schedule,
    league.cup?.fixtures,
  ];
  for (const list of cupSources) {
    if (!Array.isArray(list)) continue;
    for (const fixture of list) {
      pushCandidate(fixture, { competition: fixture?.competition || 'cup' });
    }
  }

  if (!candidates.length) return null;

  candidates.sort((a, b) => {
    const dateCmp = a.date.localeCompare(b.date);
    if (dateCmp !== 0) return dateCmp;
    const roundA = Number.isFinite(Number(a.round)) ? Number(a.round) : 9999;
    const roundB = Number.isFinite(Number(b.round)) ? Number(b.round) : 9999;
    if (roundA !== roundB) return roundA - roundB;
    return String(a.id).localeCompare(String(b.id));
  });

  const targetDate = candidates[0].date;
  const fixtures = candidates.filter((entry) => entry.date === targetDate);

  return {
    date: targetDate,
    round: fixtures[0]?.round ?? null,
    fixtures,
  };
}

/**
 * Admin-only fast-forward through CPU-only and Human-vs-CPU days until the earliest
 * upcoming Human-vs-Human matchday, stopping BEFORE simulating that matchday.
 */
export function forceThroughNextHumanMatchday(
  league,
  { actorTeamId = '', maxDays = 365, seedPrefix = '', playerPool = [], now = Date.now() } = {},
) {
  void seedPrefix;

  if (!league || typeof league !== 'object') {
    return { ok: false, league, error: 'Keine aktive Liga vorhanden.' };
  }
  if (!isLeagueAdmin(league, actorTeamId)) {
    return {
      ok: false,
      league,
      error: 'Nur der Liga-Admin darf bis zum nächsten 1v1-Spieltag simulieren.',
      unauthorized: true,
    };
  }

  const ensured = ensureGameSession(league, { now }).league;
  if (ensured.gameSession.isSimulating) {
    return {
      ok: false,
      league,
      error: 'Tagessimulation läuft bereits.',
      locked: true,
    };
  }

  const startDate = ensured.gameSession.currentDate;
  const nextH2H = findNextHumanVsHumanMatchday(ensured);

  if (!nextH2H) {
    return {
      ok: false,
      league,
      error: 'Kein offener Spieltag zwischen echten Spielern mehr in dieser Saison.',
      noUpcomingHumanFixtures: true,
      alreadyOnMatchday: false,
      daysAdvanced: 0,
      targetDate: null,
      round: null,
      fixtures: [],
    };
  }

  const targetDate = nextH2H.date;
  if (targetDate === startDate) {
    const summary = {
      targetDate,
      round: nextH2H.round,
      fixtures: nextH2H.fixtures,
      alreadyOnMatchday: true,
      daysAdvanced: 0,
      dailySyncCount: 0,
      completedTransfersCount: 0,
      simulatedMatchesCount: 0,
      lowerTierMatchesCount: 0,
      finalDailyRecap: null,
      noUpcomingHumanFixtures: false,
    };
    return {
      ok: true,
      alreadyOnMatchday: true,
      daysAdvanced: 0,
      targetDate,
      round: nextH2H.round,
      fixtures: nextH2H.fixtures,
      league,
      summary,
    };
  }

  const safeMaxDays = Number.isFinite(Number(maxDays)) && Number(maxDays) > 0
    ? Math.floor(Number(maxDays))
    : 365;
  const calendarGap = diffCalendarDays(startDate, targetDate);
  if (calendarGap > safeMaxDays) {
    return {
      ok: false,
      league,
      error: `Der nächste 1v1-Spieltag (${formatGermanDate(targetDate)}) liegt mehr als ${safeMaxDays} Tage entfernt.`,
      alreadyOnMatchday: false,
      daysAdvanced: 0,
      targetDate,
      round: nextH2H.round,
      fixtures: nextH2H.fixtures,
    };
  }

  let cur = ensured;
  let daysAdvanced = 0;
  let completedTransfersCount = 0;
  let simulatedMatchesCount = 0;
  let lowerTierMatchesCount = 0;
  let finalDailyRecap = null;
  const baseNowMs = normalizeNowMs(now);

  while (true) {
    const currentDate = cur.gameSession?.currentDate || cur.currentDate || startDate;
    if (currentDate >= targetDate) break;
    if (daysAdvanced >= safeMaxDays) {
      return {
        ok: false,
        league,
        error: `Sicherheitslimit (${safeMaxDays} Tage) vor dem 1v1-Spieltag ${formatGermanDate(targetDate)} erreicht.`,
        alreadyOnMatchday: false,
        daysAdvanced: 0,
        targetDate,
        round: nextH2H.round,
        fixtures: nextH2H.fixtures,
      };
    }

    const result = processNextDaySync(cur, {
      triggeredBy: 'ADMIN_FORCE',
      actorTeamId,
      playerPool,
      now: baseNowMs + daysAdvanced,
      mutateInPlace: true,
    });
    if (result.error) {
      return {
        ok: false,
        league,
        error: result.error,
        unauthorized: result.unauthorized,
        locked: result.locked,
      };
    }

    const updatedDate = result.league?.gameSession?.currentDate || result.league?.currentDate;
    if (!updatedDate || updatedDate <= currentDate) {
      return {
        ok: false,
        league,
        error: 'Die Tages-Synchronisierung hat das Datum nicht weitergesetzt.',
      };
    }

    cur = result.league;
    daysAdvanced += 1;
    completedTransfersCount += Number(result.summary?.completedTransfersCount) || 0;
    simulatedMatchesCount += Number(result.summary?.simulatedMatchesCount) || 0;
    lowerTierMatchesCount += Number(result.summary?.lowerTierMatchesCount) || 0;
    finalDailyRecap = result.dailyRecap || null;
  }

  const refreshedH2H = findNextHumanVsHumanMatchday(cur);
  const fixtures = refreshedH2H?.date === targetDate ? refreshedH2H.fixtures : nextH2H.fixtures;
  const summary = {
    targetDate,
    round: nextH2H.round,
    fixtures,
    alreadyOnMatchday: false,
    daysAdvanced,
    dailySyncCount: daysAdvanced,
    completedTransfersCount,
    simulatedMatchesCount,
    lowerTierMatchesCount,
    finalDailyRecap,
    noUpcomingHumanFixtures: false,
  };

  return {
    ok: true,
    alreadyOnMatchday: false,
    daysAdvanced,
    targetDate,
    round: nextH2H.round,
    fixtures,
    league: cur,
    summary,
  };
}
