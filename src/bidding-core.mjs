// Pre-Season Daily Contract Bidding & Shared Contract Demand Engine
// 100% Browser + Node ESM safe (zero node:* imports, zero emojis).

import { ensureCalendar, teamStrength } from './calendar-core.mjs';
import { getMoraleStatus, DEFAULT_MORALE_SCORE } from './player-morale-core.mjs';
import { ensureLeagueTiers } from './tiers-core.mjs';
import {
  analyzeTeamPositionNeeds,
  calculatePlayerMarketValue,
  normalizeCanonicalPosition,
} from './transfer-core.mjs';
import { getClubTrophyPrestigeBonus } from './trophy-hall-core.mjs';

export const BIDDING_DAY_DURATION_MS = 3600_000;
export const MIN_PRESEASON_SQUAD_SIZE = 14;
export const MAX_BIDDING_SQUAD_SIZE = 30;

export const BIDDING_PROMISED_ROLES = Object.freeze([
  'Schlüsselspieler',
  'Wichtig',
  'Rotation',
  'Perspektivspieler',
]);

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

const ACADEMY_POSITIONS = Object.freeze([
  'GK', 'CB', 'CB', 'LB', 'RB', 'DM', 'CM', 'CM', 'LW', 'RW', 'ST', 'CB', 'CM', 'ST',
]);

const ACADEMY_FIRST_NAMES = Object.freeze([
  'Lukas', 'Jonas', 'Noah', 'Matteo', 'Leon', 'Elias', 'Fabian', 'Julian', 'Tim', 'Nico', 'Moritz', 'Felix',
]);

const ACADEMY_LAST_NAMES = Object.freeze([
  'Weber', 'Keller', 'Bauer', 'Hoffmann', 'Wagner', 'Becker', 'Richter', 'Schulz', 'Klein', 'Wolf', 'Neumann', 'Schwarz',
]);

const clone = (value) => (typeof structuredClone === 'function'
  ? structuredClone(value)
  : JSON.parse(JSON.stringify(value)));

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const round1 = (value) => Math.round((Number(value) || 0) * 10) / 10;
const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;
const isFiniteNum = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));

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

/**
 * Normalizes any role alias (`Schluesselspieler`, `Stammspieler`, `key`, etc.)
 * into one of the four canonical roles.
 */
export function normalizeBiddingRole(rawRole) {
  const clean = String(rawRole || '').trim();
  if (!clean) return '';
  if (BIDDING_PROMISED_ROLES.includes(clean)) return clean;
  const lower = clean.toLowerCase();
  if (lower === 'schluesselspieler' || lower === 'schlüsselspieler' || lower === 'crucial' || lower === 'key') {
    return 'Schlüsselspieler';
  }
  if (lower === 'wichtig' || lower === 'stammspieler' || lower === 'important' || lower === 'starter') {
    return 'Wichtig';
  }
  if (lower === 'rotation' || lower === 'rotationsspieler') {
    return 'Rotation';
  }
  if (lower === 'perspektivspieler' || lower === 'prospect' || lower === 'youth') {
    return 'Perspektivspieler';
  }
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
  return (league?.teams ?? []).find((t) => t && t.id === teamId) || null;
}

function resolvePlayerFromPools(league, playerId, playerPool = []) {
  if (!playerId) return null;
  const inPool = (playerPool ?? []).find((p) => p && p.id === playerId);
  if (inPool) return inPool;
  const inCustom = (league?.customPlayers ?? []).find((p) => p && p.id === playerId);
  if (inCustom) return inCustom;
  const inFreeAgents = (league?.freeAgents ?? []).find((p) => p && p.id === playerId);
  if (inFreeAgents) return inFreeAgents;
  return null;
}

function collectUncontractedPool(league, playerPool = []) {
  const contractedIds = new Set((league?.draft?.picks ?? []).map((p) => p?.playerId).filter(Boolean));
  const byId = new Map();
  for (const list of [playerPool, league?.freeAgents, league?.customPlayers]) {
    if (!Array.isArray(list)) continue;
    for (const p of list) {
      if (!p?.id || contractedIds.has(p.id) || byId.has(p.id)) continue;
      if (p.teamId && contractedIds.has(p.id)) continue;
      byId.set(p.id, p);
    }
  }
  return [...byId.values()];
}

function syncPlayerContractAndDynamicsMutable(next, {
  player,
  team,
  salary,
  signingBonus,
  years,
  promisedRole,
  releaseClause,
  acquiredVia,
  syncDate,
  nowIso,
  roundNumber = 0,
}) {
  const currentYear = Number(String(syncDate || '2026-08-01').slice(0, 4)) || 2026;
  const rating = Number(player.rating) || 76;
  const pos = normalizeCanonicalPosition(player.position || 'CM');
  const mv = calculatePlayerMarketValue({
    rating,
    position: pos,
    age: player.age ?? null,
    potential: player.potential ?? null,
  });

  next.draft ??= { order: [], picks: [] };
  next.draft.picks ??= [];
  next.draft.picks.push({
    playerId: player.id,
    playerName: player.name,
    position: player.position || pos,
    rating,
    ...(player.age ? { age: player.age } : {}),
    ...(player.nationality ? { nationality: player.nationality } : {}),
    teamId: team.id,
    teamName: team.name,
    managerName: team.managerName || team.name,
    number: next.draft.picks.length + 1,
    round: roundNumber,
    acquiredVia,
    ...(acquiredVia === 'free-agency' ? { signedViaFreeAgency: true } : {}),
    at: nowIso,
  });

  const resolvedClause = isFiniteNum(releaseClause) && Number(releaseClause) > 0
    ? Math.round(Number(releaseClause))
    : Math.round(Math.max(mv * 1.45, salary * 11 + signingBonus * 2));

  next.contracts ??= {};
  next.contracts[player.id] = {
    playerId: player.id,
    teamId: team.id,
    teamName: team.name,
    salary: round1(salary),
    signingBonus: round1(signingBonus),
    contractYears: years,
    yearsRemaining: years,
    contractUntil: currentYear + years,
    marketValue: mv,
    squadRole: promisedRole,
    promisedRole,
    releaseClause: resolvedClause,
    acquiredVia,
    joinedAtDate: syncDate,
    signedAt: nowIso,
  };

  const expectedMinutesShare = ROLE_EXPECTED_SHARE[promisedRole] ?? 0.55;
  next.playerDynamics ??= {};
  next.playerDynamics[player.id] = {
    playerId: player.id,
    teamId: team.id,
    morale: 82,
    gmTrust: 78,
    promisedRole,
    expectedMinutesShare,
    minutesPlayed: 0,
    appearances: 0,
    benchStreak: 0,
    competitionAlert: false,
    transferListed: false,
    promisedPlaytimeUntil: null,
    lastComplaintDate: null,
    joinedAtDate: syncDate,
    updatedAt: nowIso,
  };

  next.playerMorale ??= {};
  next.playerMorale[player.id] = {
    playerId: player.id,
    teamId: team.id,
    morale: 82,
    score: 82,
    status: getMoraleStatus(82),
    unhappy: false,
    wantsToLeave: false,
    transferListed: false,
    benchStreak: 0,
    joinedAtDate: syncDate,
    lastEvaluatedDate: syncDate,
    updatedAt: nowIso,
  };

  next.customPlayers ??= [];
  const cpIdx = next.customPlayers.findIndex((p) => p && p.id === player.id);
  const syncedProfile = {
    ...player,
    id: player.id,
    name: player.name,
    position: player.position || pos,
    rating,
    club: team.name,
    teamId: team.id,
    promisedRole,
  };
  if (cpIdx >= 0) next.customPlayers[cpIdx] = syncedProfile;
  else next.customPlayers.push(syncedProfile);

  if (Array.isArray(next.freeAgents)) {
    next.freeAgents = next.freeAgents.filter((fa) => fa && fa.id !== player.id);
  }
}

function pushBiddingInboxMutable(league, msg) {
  league.inboxMessages ??= [];
  const idx = league.inboxMessages.findIndex((m) => m && m.id === msg.id);
  if (idx >= 0) league.inboxMessages[idx] = msg;
  else league.inboxMessages.unshift(msg);
  if (league.inboxMessages.length > 180) {
    league.inboxMessages = league.inboxMessages.slice(0, 180);
  }
}

/**
 * Initializes `league.preseasonBidding` for Day 1 with a 1-hour timer and clean offers/ready state.
 */
export function initPreseasonBidding(league, { now = Date.now(), startingBudget = null } = {}) {
  if (!league || typeof league !== 'object') return league;
  const next = clone(league);
  const nowMs = normalizeNowMs(now);
  const hasExplicitStartBudget = isFiniteNum(startingBudget);
  const fallbackBudget = hasExplicitStartBudget
    ? round1(Math.max(0, Number(startingBudget)))
    : (isFiniteNum(next.config?.startingBudget) ? round1(Number(next.config.startingBudget)) : 300);

  next.teams = (next.teams ?? []).map((team) => ({
    ...team,
    budget: hasExplicitStartBudget
      ? fallbackBudget
      : (isFiniteNum(team.budget) ? round1(Number(team.budget)) : fallbackBudget),
  }));

  next.careerPhase = 'PRESEASON_BIDDING';
  next.draft ??= { order: (next.teams ?? []).map((t) => t.id), picks: [] };
  next.draft.picks ??= [];
  next.contracts ??= {};
  next.playerDynamics ??= {};
  next.playerMorale ??= {};
  next.inboxMessages ??= [];

  next.preseasonBidding = {
    day: 1,
    phaseDurationMs: BIDDING_DAY_DURATION_MS,
    phaseStartedAt: nowMs,
    phaseEndTime: nowMs + BIDDING_DAY_DURATION_MS,
    readyTeamIds: [],
    offers: [],
    history: [],
    lastRecap: null,
    completed: false,
  };

  return next;
}

/**
 * Returns remaining uncommitted budget for `teamId` during Pre-Season Bidding
 * (`team.budget - sum(signingBonus + salary)` across active offers).
 */
export function getBiddingAvailableBudget(league, teamId, { excludePlayerId = '' } = {}) {
  const team = findTeam(league, teamId);
  if (!team) return 0;
  const totalBudget = round1(Math.max(0, Number(team.budget ?? 0)));
  const offers = league?.preseasonBidding?.offers ?? [];
  let reserved = 0;
  for (const offer of offers) {
    if (!offer || offer.teamId !== teamId) continue;
    if (offer.status && offer.status !== 'ACTIVE') continue;
    if (excludePlayerId && offer.playerId === excludePlayerId) continue;
    const cost = Number.isFinite(Number(offer.reservedCost))
      ? Number(offer.reservedCost)
      : ((Number(offer.signingBonus) || 0) + (Number(offer.salary) || 0));
    reserved += Math.max(0, cost);
  }
  return round1(Math.max(0, totalBudget - reserved));
}

/**
 * Computes transparent baseline contract expectations for a player.
 */
export function getPlayerDemandProfile(league, player) {
  const rating = clamp(Number(player?.rating) || 78, 55, 99);
  const marketValue = calculatePlayerMarketValue({
    rating,
    position: player?.position || 'CM',
    age: player?.age ?? null,
    potential: player?.potential ?? null,
  });
  const age = isFiniteNum(player?.age) ? Number(player.age) : NaN;
  const potential = isFiniteNum(player?.potential) ? Number(player.potential) : NaN;
  const potentialGap = Number.isFinite(potential) ? Math.max(0, potential - rating) : 0;
  const youthPremium = (Number.isFinite(age) && age <= 22 && potentialGap >= 6) ? 0.6 : 0;

  const targetSalary = round1(Math.max(0.8, marketValue * 0.105 + youthPremium));
  const targetBonus = round1(Math.max(0.5, targetSalary * 0.6));
  const preferredYears = rating >= 86 ? 4 : (Number.isFinite(age) && age >= 32 ? 2 : 3);
  const preferredRole = defaultRoleForRating(rating);
  const minSalaryEstimate = round1(Math.max(0.6, targetSalary * 0.72));

  return {
    rating,
    marketValue,
    targetSalary,
    targetBonus,
    preferredYears,
    preferredRole,
    minSalaryEstimate,
  };
}

/**
 * Counts active competing teams bidding on `playerId` without exposing rivals' euro figures.
 */
export function getBidderCountForPlayer(league, playerId) {
  if (!league || !playerId) return 0;
  const teams = new Set();
  for (const offer of league?.preseasonBidding?.offers ?? []) {
    if (offer && offer.playerId === playerId && (!offer.status || offer.status === 'ACTIVE')) {
      if (offer.teamId) teams.add(offer.teamId);
    }
  }
  for (const act of league?.pendingActions ?? []) {
    if (act && act.type === 'FREE_AGENT_BID' && act.status === 'QUEUED' && act.playerId === playerId) {
      const tid = act.buyerTeamId || act.teamId || act.actorTeamId;
      if (tid) teams.add(tid);
    }
  }
  return teams.size;
}

function computeTeamPrestigeForBidding(league, teamId) {
  const trophyPrestigeBonus = teamId ? getClubTrophyPrestigeBonus(league, teamId) : 0;
  const team = teamId ? findTeam(league, teamId) : null;
  if (!team) {
    return { clubPrestigeScore: 65, trophyPrestigeBonus: 0 };
  }

  let basePrestige;
  if (Number.isFinite(Number(team.prestige))) {
    basePrestige = clamp(Math.round(Number(team.prestige)), 10, 100);
  } else {
    const str = Number.isFinite(Number(team.baseStrength))
      ? Number(team.baseStrength)
      : teamStrength(league, teamId);
    const picks = (league?.draft?.picks ?? [])
      .filter((p) => p.teamId === teamId)
      .map((p) => Number(p.rating) || 0)
      .sort((a, b) => b - a);
    const topStars = picks.slice(0, 3);
    const avgTopStars = topStars.length
      ? topStars.reduce((sum, r) => sum + r, 0) / topStars.length
      : 76;
    const starBonus = Math.max(0, (avgTopStars - 80) * 0.65);
    basePrestige = clamp(Math.round((str - 56) * 2.1 + starBonus), 42, 92);
  }

  return {
    clubPrestigeScore: clamp(Math.round(basePrestige + trophyPrestigeBonus), 40, 100),
    trophyPrestigeBonus,
  };
}

/**
 * Evaluates a structured contract package (`salary`, `signingBonus`, `years`, `promisedRole`, `releaseClause`)
 * against the player's expectations, club depth, and Trophy Hall prestige bonus.
 */
export function evaluateContractDemand(league, player, offer = {}, teamId = '') {
  const demand = getPlayerDemandProfile(league, player);
  const salary = Math.max(0, Number(offer?.salary) || 0);
  const signingBonus = Math.max(0, Number(offer?.signingBonus ?? offer?.bonus) || 0);
  const years = clamp(Math.round(Number(offer?.years ?? offer?.contractYears) || demand.preferredYears), 1, 5);
  const offeredRole = normalizeBiddingRole(offer?.promisedRole ?? offer?.squadRole ?? offer?.role) || demand.preferredRole;
  const releaseClause = offer?.releaseClause !== undefined && offer?.releaseClause !== null && offer?.releaseClause !== ''
    ? Number(offer.releaseClause)
    : null;

  const annualizedOffer = salary + (signingBonus / years);
  const annualizedTarget = demand.targetSalary + (demand.targetBonus / demand.preferredYears);
  const financialRatio = annualizedOffer / Math.max(0.5, annualizedTarget);

  const financialScore = financialRatio >= 1.0
    ? clamp(65 + (financialRatio - 1.0) * 70, 65, 100)
    : clamp(65 * Math.pow(Math.max(0, financialRatio), 1.35), 0, 65);

  const idealRoleScore = ROLE_SCORE[demand.preferredRole] ?? 78;
  const offeredRoleScore = ROLE_SCORE[offeredRole] ?? 52;
  const posGroup = normalizeCanonicalPosition(player?.position || 'CM');
  const teamPicks = teamId
    ? (league?.draft?.picks ?? []).filter((p) => p.teamId === teamId)
    : [];
  const samePosIncumbents = teamPicks.filter(
    (p) => p.playerId !== player?.id && normalizeCanonicalPosition(p.position || 'CM') === posGroup,
  );
  const strongerAtPos = samePosIncumbents.filter((p) => (Number(p.rating) || 75) >= demand.rating + 2).length;

  let roleScore;
  if (offeredRoleScore >= idealRoleScore) {
    roleScore = 90 + (samePosIncumbents.length === 0 ? 8 : 0);
  } else if (offeredRoleScore >= idealRoleScore - 26) {
    roleScore = 58;
  } else {
    roleScore = 24;
  }
  if (offeredRole === 'Schlüsselspieler' && strongerAtPos > 0) {
    roleScore = Math.max(40, roleScore - Math.min(18, strongerAtPos * 8));
  }
  roleScore = clamp(roleScore, 15, 100);

  const { clubPrestigeScore, trophyPrestigeBonus } = computeTeamPrestigeForBidding(league, teamId);

  const yearDiff = Math.abs(years - demand.preferredYears);
  let stabilityScore = 82 - (yearDiff * 8);
  if (Number.isFinite(releaseClause) && releaseClause > 0) {
    if (releaseClause <= demand.marketValue * 1.45) stabilityScore += 10;
    else if (releaseClause > demand.marketValue * 2.4) stabilityScore -= 8;
  }
  stabilityScore = clamp(stabilityScore, 40, 100);

  const score = round2(
    (financialScore * 0.45)
    + (roleScore * 0.30)
    + (clubPrestigeScore * 0.15)
    + (stabilityScore * 0.10),
  );

  const prestigeThresholdReduction = Math.min(6, (trophyPrestigeBonus * 0.5) + Math.max(0, (clubPrestigeScore - 72) * 0.08));
  const ratingFloor = demand.rating >= 86 ? 60 : (demand.rating >= 80 ? 57 : 54);
  const minThreshold = round2(Math.max(46, ratingFloor - prestigeThresholdReduction));
  const minFinancialRatio = Math.max(0.58, 0.70 - (trophyPrestigeBonus * 0.008));

  const meetsMinimum = score >= minThreshold && financialRatio >= minFinancialRatio && salary > 0;

  let mood = 'NEGOTIABLE';
  let moodLabel = 'Verhandelbar';
  let feedback = `Berater-Einschätzung: Verhandelbares Paket (${round1(salary)} Mio. EUR/J., ${years} J., ${offeredRole}).`;

  if (!meetsMinimum) {
    mood = 'BELOW_FLOOR';
    moodLabel = 'Unter Schmerzgrenze';
    feedback = financialRatio < minFinancialRatio
      ? `Angebot unter Schmerzgrenze: Gehalt/Handgeld deutlich unter Markterwartung (~${demand.targetSalary} Mio. EUR/J.).`
      : `Angebot unter Schmerzgrenze: Rolle (${offeredRole}) oder Gesamtpaket überzeugt den Spieler nicht.`;
  } else if (score >= minThreshold + 14 && financialRatio >= 0.95) {
    mood = 'ATTRACTION';
    moodLabel = 'Sofort attraktiv';
    feedback = trophyPrestigeBonus > 0
      ? `Sofort attraktiv! Starkes Paket und Vereins-Prestige (+${trophyPrestigeBonus} Trophäen-Bonus) überzeugen.`
      : 'Sofort attraktiv! Das Gesamtpaket erfüllt die Vorstellungen des Spielers voll.';
  }

  const bidderCount = getBidderCountForPlayer(league, player?.id);

  return {
    score,
    minThreshold,
    mood,
    moodLabel,
    bidderCount,
    meetsMinimum,
    trophyPrestigeBonus,
    clubPrestigeScore,
    targetSalary: demand.targetSalary,
    targetBonus: demand.targetBonus,
    preferredYears: demand.preferredYears,
    preferredRole: demand.preferredRole,
    minSalaryEstimate: demand.minSalaryEstimate,
    breakdown: {
      financialScore: round2(financialScore),
      roleScore: round2(roleScore),
      clubPrestigeScore: round2(clubPrestigeScore),
      stabilityScore: round2(stabilityScore),
    },
    feedback,
  };
}

/**
 * Submits or updates a Pre-Season Bidding offer for `teamId` on `playerId`,
 * reserving `signingBonus + salary` atomically against `getBiddingAvailableBudget`.
 */
export function submitPreseasonBid(league, teamId, playerId, offer = {}, { playerPool = [], now = Date.now() } = {}) {
  if (!league || typeof league !== 'object') {
    return { ok: false, league, error: 'Keine aktive Liga vorhanden.' };
  }
  if (league.careerPhase && league.careerPhase !== 'PRESEASON_BIDDING') {
    return { ok: false, league, error: 'Pre-Season Bidding ist in dieser Karrierephase nicht aktiv.' };
  }
  if (!league.preseasonBidding || typeof league.preseasonBidding !== 'object') {
    return { ok: false, league, error: 'Pre-Season Bidding wurde noch nicht initialisiert.' };
  }

  const team = findTeam(league, teamId);
  if (!team) {
    return { ok: false, league, error: 'Verein nicht gefunden.' };
  }
  if (!playerId) {
    return { ok: false, league, error: 'Ungültige Spieler-ID.' };
  }

  const alreadySigned = (league.draft?.picks ?? []).find((p) => p.playerId === playerId);
  if (alreadySigned) {
    return { ok: false, league, error: `${alreadySigned.playerName || playerId} steht bereits bei ${alreadySigned.teamName} unter Vertrag.` };
  }

  const player = resolvePlayerFromPools(league, playerId, playerPool);
  if (!player) {
    return { ok: false, league, error: 'Spieler wurde im verfügbaren Spielerpool nicht gefunden.' };
  }

  const currentRosterSize = (league.draft?.picks ?? []).filter((p) => p.teamId === teamId).length;
  if (currentRosterSize >= MAX_BIDDING_SQUAD_SIZE) {
    return { ok: false, league, error: `Kader-Obergrenze von ${MAX_BIDDING_SQUAD_SIZE} Spielern erreicht.` };
  }

  const salary = round1(Number(offer?.salary));
  const signingBonus = round1(Number(offer?.signingBonus ?? 0));
  const yearsRaw = Number(offer?.years ?? 3);
  const years = Number.isFinite(yearsRaw) ? clamp(Math.round(yearsRaw), 1, 5) : 3;
  const rawRole = offer?.promisedRole ?? offer?.squadRole ?? offer?.role;
  const promisedRole = rawRole !== undefined && rawRole !== ''
    ? normalizeBiddingRole(rawRole)
    : 'Wichtig';
  const releaseClause = offer?.releaseClause !== undefined && offer?.releaseClause !== null && offer?.releaseClause !== ''
    ? Math.round(Number(offer.releaseClause))
    : null;

  if (!Number.isFinite(salary) || salary <= 0) {
    return { ok: false, league, error: 'Bitte ein gültiges Jahresgehalt (> 0 Mio. EUR) angeben.' };
  }
  if (!Number.isFinite(signingBonus) || signingBonus < 0) {
    return { ok: false, league, error: 'Handgeld darf nicht negativ sein.' };
  }
  if (!promisedRole) {
    return { ok: false, league, error: `Ungültige Kaderrolle. Erlaubt: ${BIDDING_PROMISED_ROLES.join(', ')}.` };
  }
  if (releaseClause !== null && (!Number.isFinite(releaseClause) || releaseClause <= 0)) {
    return { ok: false, league, error: 'Ausstiegsklausel muss positiv sein oder leer bleiben.' };
  }

  const reservedCost = round1(signingBonus + salary);
  const availableBudget = getBiddingAvailableBudget(league, teamId, { excludePlayerId: playerId });
  if (reservedCost > availableBudget) {
    return {
      ok: false,
      league,
      error: `Verfügbares Bidding-Budget (${availableBudget} Mio. EUR) reicht für Handgeld + 1. Jahresgehalt (${reservedCost} Mio. EUR) nicht aus.`,
    };
  }

  const next = clone(league);
  const nowMs = normalizeNowMs(now);
  next.preseasonBidding.offers = (next.preseasonBidding.offers ?? []).filter(
    (o) => !(o && o.teamId === teamId && o.playerId === playerId),
  );

  const bid = {
    id: `bid-pre-${teamId}-${playerId}-${nowMs}`,
    teamId,
    teamName: team.name,
    playerId,
    playerName: player.name,
    position: player.position || 'CM',
    rating: Number(player.rating) || 78,
    salary,
    signingBonus,
    years,
    promisedRole,
    releaseClause,
    reservedCost,
    status: 'ACTIVE',
    day: Number(next.preseasonBidding.day) || 1,
    submittedAt: new Date(nowMs).toISOString(),
  };

  next.preseasonBidding.offers.push(bid);
  const demand = evaluateContractDemand(next, player, bid, teamId);

  return {
    ok: true,
    league: next,
    bid,
    demand,
    availableBudget: getBiddingAvailableBudget(next, teamId),
  };
}

/**
 * Withdraws an active Pre-Season Bidding offer and frees its reserved funds.
 */
export function withdrawPreseasonBid(league, teamId, playerId) {
  if (!league?.preseasonBidding) {
    return { ok: false, league, error: 'Pre-Season Bidding ist nicht aktiv.' };
  }
  const existing = (league.preseasonBidding.offers ?? []).find(
    (o) => o && o.teamId === teamId && o.playerId === playerId && (!o.status || o.status === 'ACTIVE'),
  );
  if (!existing) {
    return { ok: false, league, error: 'Kein aktives Angebot für diesen Spieler gefunden.' };
  }

  const next = clone(league);
  next.preseasonBidding.offers = (next.preseasonBidding.offers ?? []).filter(
    (o) => !(o && o.teamId === teamId && o.playerId === playerId),
  );

  return {
    ok: true,
    league: next,
    availableBudget: getBiddingAvailableBudget(next, teamId),
  };
}

/**
 * Toggles a human manager's ready flag for the current Pre-Season Bidding day.
 */
export function togglePreseasonReady(league, teamId, ready = true) {
  if (!league?.preseasonBidding) {
    return { ok: false, league, allHumanReady: false, error: 'Pre-Season Bidding ist nicht aktiv.' };
  }
  const humanTeams = (league.teams ?? []).filter((t) => t?.managerType === 'human');
  const humanIds = new Set(humanTeams.map((t) => t.id));
  if (!teamId || !humanIds.has(teamId)) {
    return {
      ok: false,
      league,
      allHumanReady: false,
      error: 'Nur ein aktiver menschlicher Verein kann Bereit melden.',
    };
  }

  const next = clone(league);
  const readySet = new Set(
    (next.preseasonBidding.readyTeamIds ?? []).filter((id) => humanIds.has(id)),
  );
  if (ready) readySet.add(teamId);
  else readySet.delete(teamId);

  next.preseasonBidding.readyTeamIds = [...readySet];
  const allHumanReady = humanTeams.length > 0 && next.preseasonBidding.readyTeamIds.length >= humanTeams.length;

  return {
    ok: true,
    league: next,
    readyTeamIds: next.preseasonBidding.readyTeamIds,
    allHumanReady,
  };
}

function generateCpuPreseasonBidsMutable(next, { playerPool = [], nowMs = Date.now(), day = 1 } = {}) {
  const uncontracted = collectUncontractedPool(next, playerPool);
  if (!uncontracted.length) return;

  const existingOffers = next.preseasonBidding.offers ?? [];
  const humanBidPlayerIds = new Set(
    existingOffers
      .filter((o) => {
        const t = findTeam(next, o.teamId);
        return t?.managerType === 'human' && (!o.status || o.status === 'ACTIVE');
      })
      .map((o) => o.playerId),
  );

  const cpuTeams = (next.teams ?? []).filter((t) => t?.managerType === 'cpu');
  const nowIso = new Date(nowMs).toISOString();

  for (const cpu of cpuTeams) {
    const rosterCount = (next.draft?.picks ?? []).filter((p) => p.teamId === cpu.id).length;
    if (rosterCount >= 24) continue;

    const alreadyActiveCount = existingOffers.filter(
      (o) => o.teamId === cpu.id && (!o.status || o.status === 'ACTIVE'),
    ).length;
    const maxDailyBids = rosterCount < 8 ? 3 : 2;
    if (alreadyActiveCount >= maxDailyBids) continue;

    let availBudget = getBiddingAvailableBudget(next, cpu.id);
    if (availBudget < 3) continue;

    const needs = analyzeTeamPositionNeeds(next, cpu.id, playerPool);
    const neededPositions = new Set((needs.missingPositions ?? []).slice(0, 4).map((m) => m.position));
    const slotsLeft = Math.max(1, MIN_PRESEASON_SQUAD_SIZE - rosterCount);
    const budgetPerSlot = Math.max(4, availBudget / Math.max(2, slotsLeft));

    const candidates = uncontracted
      .filter((p) => {
        if (existingOffers.some((o) => o.teamId === cpu.id && o.playerId === p.id)) return false;
        const demand = getPlayerDemandProfile(next, p);
        const minPackageCost = demand.targetSalary * 0.85 + demand.targetBonus * 0.6;
        return minPackageCost <= Math.min(availBudget, budgetPerSlot * 1.9);
      })
      .sort((a, b) => {
        const aNeed = neededPositions.has(normalizeCanonicalPosition(a.position || 'CM')) ? 1 : 0;
        const bNeed = neededPositions.has(normalizeCanonicalPosition(b.position || 'CM')) ? 1 : 0;
        if (aNeed !== bNeed) return bNeed - aNeed;
        const aContested = humanBidPlayerIds.has(a.id) ? 1 : 0;
        const bContested = humanBidPlayerIds.has(b.id) ? 1 : 0;
        const aRating = Number(a.rating) || 75;
        const bRating = Number(b.rating) || 75;
        const hA = (hashString(`${cpu.id}:${a.id}:d${day}`) % 9) + (aContested * 3);
        const hB = (hashString(`${cpu.id}:${b.id}:d${day}`) % 9) + (bContested * 3);
        return (bRating + hB) - (aRating + hA);
      });

    let added = alreadyActiveCount;
    for (const player of candidates) {
      if (added >= maxDailyBids || availBudget < 3) break;
      const demand = getPlayerDemandProfile(next, player);
      const h = hashString(`cpu-offer:${cpu.id}:${player.id}:d${day}`);
      const mult = 0.94 + ((h % 20) / 100); // 0.94 .. 1.13
      const salary = round1(Math.max(0.8, demand.targetSalary * mult));
      const signingBonus = round1(Math.max(0.5, demand.targetBonus * (0.85 + ((h >>> 5) % 25) / 100)));
      const reservedCost = round1(salary + signingBonus);
      if (reservedCost > availBudget || reservedCost > budgetPerSlot * 2.1) continue;

      const candidateOffer = {
        id: `bid-pre-${cpu.id}-${player.id}-${nowMs}`,
        teamId: cpu.id,
        teamName: cpu.name,
        playerId: player.id,
        playerName: player.name,
        position: player.position || 'CM',
        rating: Number(player.rating) || 78,
        salary,
        signingBonus,
        years: demand.preferredYears,
        promisedRole: demand.preferredRole,
        releaseClause: null,
        reservedCost,
        status: 'ACTIVE',
        day,
        submittedAt: nowIso,
      };
      const evalRes = evaluateContractDemand(next, player, candidateOffer, cpu.id);
      if (!evalRes.meetsMinimum) continue;

      next.preseasonBidding.offers.push(candidateOffer);
      availBudget = round1(availBudget - reservedCost);
      added += 1;
    }
  }
}

/**
 * Evaluates a Pre-Season Bidding day:
 * 1. Generates sensible CPU bids
 * 2. Filters below-threshold offers and ranks valid offers by `evaluateContractDemand`
 * 3. Deducts `signingBonus + salary` for winners, creates contracts + `playerDynamics`, records `OUTBID` & rejections
 * 4. Advances `day`, resets `readyTeamIds = []` and `phaseEndTime = now + BIDDING_DAY_DURATION_MS`.
 */
export function evaluatePreseasonBiddingDay(league, { playerPool = [], now = Date.now(), triggeredBy = 'TIMER' } = {}) {
  if (!league?.preseasonBidding) {
    return { ok: false, league, error: 'Pre-Season Bidding ist nicht aktiv.' };
  }

  const next = clone(league);
  const nowMs = normalizeNowMs(now);
  const nowIso = new Date(nowMs).toISOString();
  const syncDate = String(next.currentDate || next.gameSession?.currentDate || '2026-07-15').slice(0, 10);
  const day = Number(next.preseasonBidding.day) || 1;
  const humanIds = new Set((next.teams ?? []).filter((t) => t?.managerType === 'human').map((t) => t.id));

  generateCpuPreseasonBidsMutable(next, { playerPool, nowMs, day });

  const activeOffers = (next.preseasonBidding.offers ?? []).filter((o) => o && (!o.status || o.status === 'ACTIVE'));
  const offersByPlayer = new Map();
  for (const offer of activeOffers) {
    if (!offersByPlayer.has(offer.playerId)) offersByPlayer.set(offer.playerId, []);
    offersByPlayer.get(offer.playerId).push(offer);
  }

  const recap = {
    day,
    triggeredBy,
    evaluatedAt: nowIso,
    won: [],
    outbid: [],
    rejected: [],
  };

  for (const [playerId, offers] of offersByPlayer.entries()) {
    const existingPick = (next.draft?.picks ?? []).find((p) => p.playerId === playerId);
    const player = resolvePlayerFromPools(next, playerId, playerPool) || {
      id: playerId,
      name: offers[0]?.playerName || playerId,
      position: offers[0]?.position || 'CM',
      rating: Number(offers[0]?.rating) || 78,
    };

    if (existingPick) {
      for (const offer of offers) {
        recap.rejected.push({
          playerId,
          playerName: player.name,
          teamId: offer.teamId,
          teamName: offer.teamName,
          reason: 'ALREADY_SIGNED',
          feedback: `${player.name} wurde bereits verpflichtet.`,
        });
      }
      continue;
    }

    const validCandidates = [];
    for (const offer of offers) {
      const team = findTeam(next, offer.teamId);
      const rosterCount = (next.draft?.picks ?? []).filter((p) => p.teamId === offer.teamId).length;
      const reservedCost = round1((Number(offer.signingBonus) || 0) + (Number(offer.salary) || 0));

      if (!team || rosterCount >= MAX_BIDDING_SQUAD_SIZE) {
        recap.rejected.push({
          playerId,
          playerName: player.name,
          teamId: offer.teamId,
          teamName: offer.teamName,
          reason: 'SQUAD_FULL',
          feedback: 'Maximale Kadergröße erreicht.',
        });
        continue;
      }

      if (Number(team.budget ?? 0) < reservedCost) {
        recap.rejected.push({
          playerId,
          playerName: player.name,
          teamId: offer.teamId,
          teamName: offer.teamName,
          reason: 'INSUFFICIENT_BUDGET',
          feedback: 'Verfügbares Budget nicht ausreichend.',
        });
        continue;
      }

      const evalRes = evaluateContractDemand(next, player, offer, offer.teamId);
      if (!evalRes.meetsMinimum) {
        recap.rejected.push({
          playerId,
          playerName: player.name,
          teamId: offer.teamId,
          teamName: offer.teamName,
          score: evalRes.score,
          minThreshold: evalRes.minThreshold,
          mood: evalRes.mood,
          reason: 'BELOW_THRESHOLD',
          feedback: evalRes.feedback,
        });
        if (humanIds.has(offer.teamId)) {
          pushBiddingInboxMutable(next, {
            id: `inbox-bidding-rej-d${day}-${offer.teamId}-${playerId}`,
            category: 'CONTRACTS',
            recipientTeamId: offer.teamId,
            senderName: `${player.name} · Spielerberater`,
            title: `Bidding-Absage (Tag ${day}): ${player.name} lehnt Angebot ab`,
            body: `${player.name} (${player.position || 'CM'}, OVR ${player.rating || 78}) hat dein Angebot über ${offer.salary} Mio. EUR/J. + ${offer.signingBonus} Mio. EUR Handgeld abgelehnt: ${evalRes.feedback}`,
            date: syncDate,
            createdAt: nowIso,
            isRead: false,
            resolved: true,
            actions: [],
            meta: {
              day,
              playerId,
              playerName: player.name,
              reason: 'BELOW_THRESHOLD',
              score: evalRes.score,
              minThreshold: evalRes.minThreshold,
            },
          });
        }
        continue;
      }

      validCandidates.push({ offer, evalRes, reservedCost });
    }

    if (!validCandidates.length) continue;

    validCandidates.sort((a, b) => (
      b.evalRes.score - a.evalRes.score
      || (b.offer.salary + b.offer.signingBonus / b.offer.years) - (a.offer.salary + a.offer.signingBonus / a.offer.years)
      || b.offer.signingBonus - a.offer.signingBonus
      || a.offer.teamId.localeCompare(b.offer.teamId)
    ));

    const winner = validCandidates[0];
    const losers = validCandidates.slice(1);
    const winnerTeam = findTeam(next, winner.offer.teamId);

    winnerTeam.budget = round1(Math.max(0, Number(winnerTeam.budget ?? 0) - winner.reservedCost));

    syncPlayerContractAndDynamicsMutable(next, {
      player,
      team: winnerTeam,
      salary: winner.offer.salary,
      signingBonus: winner.offer.signingBonus,
      years: winner.offer.years,
      promisedRole: winner.offer.promisedRole,
      releaseClause: winner.offer.releaseClause,
      acquiredVia: 'bidding',
      syncDate,
      nowIso,
      roundNumber: day,
    });

    recap.won.push({
      playerId,
      playerName: player.name,
      position: player.position || 'CM',
      rating: Number(player.rating) || 78,
      teamId: winnerTeam.id,
      teamName: winnerTeam.name,
      salary: winner.offer.salary,
      signingBonus: winner.offer.signingBonus,
      years: winner.offer.years,
      promisedRole: winner.offer.promisedRole,
      reservedCost: winner.reservedCost,
      score: winner.evalRes.score,
      competingBidders: validCandidates.length,
    });

    if (humanIds.has(winnerTeam.id)) {
      pushBiddingInboxMutable(next, {
        id: `inbox-bidding-won-d${day}-${winnerTeam.id}-${playerId}`,
        category: 'CONTRACTS',
        recipientTeamId: winnerTeam.id,
        senderName: 'Pre-Season Bidding Büro',
        title: `Zuschlag erhalten (Tag ${day}): ${player.name} unterschreibt!`,
        body: `${player.name} (${player.position || 'CM'}, OVR ${player.rating || 78}) wechselt per Pre-Season Bidding zu ${winnerTeam.name}. Kosten: ${winner.reservedCost} Mio. EUR (${winner.offer.signingBonus} Mio. Handgeld + ${winner.offer.salary} Mio. 1. Jahresgehalt, ${winner.offer.years} Jahre, Rolle "${winner.offer.promisedRole}").`,
        date: syncDate,
        createdAt: nowIso,
        isRead: false,
        resolved: true,
        actions: [],
        meta: {
          day,
          playerId,
          playerName: player.name,
          teamId: winnerTeam.id,
          reservedCost: winner.reservedCost,
          score: winner.evalRes.score,
          status: 'WON',
        },
      });
    }

    for (const loser of losers) {
      recap.outbid.push({
        playerId,
        playerName: player.name,
        teamId: loser.offer.teamId,
        teamName: loser.offer.teamName,
        winnerTeamId: winnerTeam.id,
        winnerTeamName: winnerTeam.name,
        offeredScore: loser.evalRes.score,
        winningScore: winner.evalRes.score,
        releasedBudget: loser.reservedCost,
        reason: 'OUTBID',
      });
      if (humanIds.has(loser.offer.teamId)) {
        pushBiddingInboxMutable(next, {
          id: `inbox-bidding-outbid-d${day}-${loser.offer.teamId}-${playerId}`,
          category: 'CONTRACTS',
          recipientTeamId: loser.offer.teamId,
          senderName: `${player.name} · Spielerberater`,
          title: `Überboten (Tag ${day}): ${player.name} geht zu ${winnerTeam.name}`,
          body: `${player.name} entschied sich für das Gesamtpaket von ${winnerTeam.name} (Wertung ${winner.evalRes.score} vs. dein Paket ${loser.evalRes.score}). Deine reservierten ${loser.reservedCost} Mio. EUR wurden wieder freigegeben.`,
          date: syncDate,
          createdAt: nowIso,
          isRead: false,
          resolved: true,
          actions: [],
          meta: {
            day,
            playerId,
            playerName: player.name,
            winnerTeamId: winnerTeam.id,
            winnerTeamName: winnerTeam.name,
            reason: 'OUTBID',
            releasedBudget: loser.reservedCost,
          },
        });
      }
    }
  }

  next.preseasonBidding.history = [recap, ...(next.preseasonBidding.history ?? [])].slice(0, 30);
  next.preseasonBidding.day = day + 1;
  next.preseasonBidding.offers = [];
  next.preseasonBidding.readyTeamIds = [];
  next.preseasonBidding.phaseStartedAt = nowMs;
  next.preseasonBidding.phaseEndTime = nowMs + (Number(next.preseasonBidding.phaseDurationMs) || BIDDING_DAY_DURATION_MS);
  next.preseasonBidding.lastTriggeredBy = triggeredBy;
  next.preseasonBidding.lastRecap = recap;

  return {
    ok: true,
    league: next,
    recap,
  };
}

function createAcademyFillPlayer(team, index, preferredPos) {
  const h = hashString(`academy-fill:${team.id}:${index}:${preferredPos}`);
  const first = ACADEMY_FIRST_NAMES[h % ACADEMY_FIRST_NAMES.length];
  const last = ACADEMY_LAST_NAMES[(h >>> 4) % ACADEMY_LAST_NAMES.length];
  const rating = 66 + (h % 6); // 66..71
  const age = 18 + ((h >>> 8) % 3); // 18..20
  const potential = Math.min(82, rating + 6 + ((h >>> 11) % 6));
  return {
    id: `acad-${team.id}-${index}-${h.toString(36).slice(0, 5)}`,
    name: `${first} ${last}`,
    club: team.name,
    nationality: 'Deutschland',
    position: preferredPos,
    age,
    rating,
    potential,
    isAcademyFill: true,
  };
}

/**
 * Transitions a Pre-Season Bidding career into `SEASON`:
 * - Free minimum-wage/academy squad fill up to `14` players per club (even at 0 budget)
 * - Preserves remaining `team.budget` as Season transfer budget
 * - Sets `freeWageBudget = Math.max(15, Math.round(remainingBudget * 0.20))`
 * - Initializes `ensureCalendar` and `ensureLeagueTiers`
 * - Sets `careerPhase = 'SEASON'`.
 */
export function finishPreseasonBiddingToSeason(league, { playerPool = [], now = Date.now() } = {}) {
  if (!league || typeof league !== 'object') {
    return { ok: false, league, autoFilledCount: 0, error: 'Keine aktive Liga vorhanden.' };
  }

  let next = clone(league);
  const nowMs = normalizeNowMs(now);
  const nowIso = new Date(nowMs).toISOString();
  const syncDate = String(next.currentDate || '2026-08-01').slice(0, 10);

  next.draft ??= { order: (next.teams ?? []).map((t) => t.id), picks: [] };
  next.draft.picks ??= [];
  next.contracts ??= {};
  next.playerDynamics ??= {};
  next.playerMorale ??= {};

  const uncontractedLowRated = collectUncontractedPool(next, playerPool)
    .filter((p) => (Number(p.rating) || 75) <= 75)
    .sort((a, b) => (Number(a.rating) || 75) - (Number(b.rating) || 75) || String(a.id).localeCompare(String(b.id)));
  let poolCursor = 0;
  let autoFilledCount = 0;

  for (const team of next.teams ?? []) {
    const teamPicks = next.draft.picks.filter((p) => p.teamId === team.id);
    let currentCount = teamPicks.length;
    let hasGk = teamPicks.some((p) => normalizeCanonicalPosition(p.position || '') === 'GK');

    let fillIdx = 1;
    while (currentCount < MIN_PRESEASON_SQUAD_SIZE) {
      const targetPos = !hasGk ? 'GK' : ACADEMY_POSITIONS[(currentCount + fillIdx) % ACADEMY_POSITIONS.length];
      let fillPlayer = null;

      if (targetPos === 'GK') {
        const gkIdx = uncontractedLowRated.findIndex(
          (p, idx) => idx >= poolCursor && normalizeCanonicalPosition(p.position || '') === 'GK',
        );
        if (gkIdx >= 0) {
          fillPlayer = uncontractedLowRated.splice(gkIdx, 1)[0];
        }
      } else if (poolCursor < uncontractedLowRated.length) {
        fillPlayer = uncontractedLowRated[poolCursor];
        poolCursor += 1;
      }

      if (!fillPlayer) {
        fillPlayer = createAcademyFillPlayer(team, fillIdx, targetPos);
      }

      syncPlayerContractAndDynamicsMutable(next, {
        player: fillPlayer,
        team,
        salary: 0.5,
        signingBonus: 0,
        years: 2,
        promisedRole: 'Perspektivspieler',
        releaseClause: null,
        acquiredVia: 'academy-fill',
        syncDate,
        nowIso,
        roundNumber: 0,
      });

      if (normalizeCanonicalPosition(fillPlayer.position || '') === 'GK') hasGk = true;
      currentCount += 1;
      fillIdx += 1;
      autoFilledCount += 1;
    }

    const remainingBudget = round1(Math.max(0, Number(team.budget ?? 0)));
    team.budget = remainingBudget;
    team.freeWageBudget = Math.max(15, Math.round(remainingBudget * 0.20));
  }

  next.draft.completed = true;
  if (next.preseasonBidding && typeof next.preseasonBidding === 'object') {
    next.preseasonBidding.offers = [];
    next.preseasonBidding.readyTeamIds = [];
    next.preseasonBidding.completed = true;
    next.preseasonBidding.finishedAt = nowIso;
  }
  next.careerPhase = 'SEASON';

  const calRes = ensureCalendar(next);
  if (calRes?.error) {
    return { ok: false, league: next, autoFilledCount, error: calRes.error };
  }
  if (calRes?.league) next = calRes.league;

  const tierRes = ensureLeagueTiers(next);
  if (tierRes?.league) next = tierRes.league;

  return {
    ok: true,
    league: next,
    autoFilledCount,
  };
}
