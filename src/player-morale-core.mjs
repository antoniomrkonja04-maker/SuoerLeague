// Player Satisfaction & Morale System with Media Escalation and Incoming Rival Offers
import { evaluateSlotFit, getTeamRoster, getTeamSquad } from './squad-core.mjs';
import { calculatePlayerMarketValue } from './transfer-core.mjs';

const clone = (value) => structuredClone(value);
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export const MORALE_STATUSES = Object.freeze([
  { id: 'ecstatic', label: 'Begeistert', minScore: 82 },
  { id: 'happy', label: 'Zufrieden', minScore: 65 },
  { id: 'neutral', label: 'Neutral', minScore: 45 },
  { id: 'unhappy', label: 'Unzufrieden', minScore: 26 },
  { id: 'very-unhappy', label: 'Sehr unzufrieden', minScore: 0 },
]);

export const DEFAULT_MORALE_SCORE = 74;
export const MEDIA_ESCALATION_THRESHOLD = 25;
export const OUT_OF_POSITION_FIT_THRESHOLD = 65;
// ~0.5% per weekly tick => ~2% per month (calibrated to 1-3% per month, never spammy)
export const RARE_PERSONAL_EVENT_RATE_PER_TICK = 0.0055;

const COUNTRY_NAME_TO_CODE = {
  england: 'eng',
  eng: 'eng',
  'united kingdom': 'eng',
  uk: 'eng',
  großbritannien: 'eng',
  grossbritannien: 'eng',
  wales: 'eng',
  scotland: 'sco',
  schottland: 'sco',
  spain: 'esp',
  spanien: 'esp',
  esp: 'esp',
  italy: 'ita',
  italien: 'ita',
  ita: 'ita',
  germany: 'ger',
  deutschland: 'ger',
  ger: 'ger',
  austria: 'ger',
  österreich: 'ger',
  oesterreich: 'ger',
  switzerland: 'ger',
  schweiz: 'ger',
  france: 'fra',
  frankreich: 'fra',
  fra: 'fra',
  belgium: 'fra',
  belgien: 'fra',
  portugal: 'por',
  por: 'por',
  netherlands: 'ned',
  niederlande: 'ned',
  holland: 'ned',
  ned: 'ned',
  brazil: 'bra',
  brasilien: 'bra',
  argentina: 'arg',
  argentinien: 'arg',
  colombia: 'col',
  kolumbien: 'col',
  uruguay: 'uru',
  norway: 'nor',
  norwegen: 'nor',
  sweden: 'swe',
  schweden: 'swe',
  denmark: 'den',
  dänemark: 'den',
  poland: 'pol',
  polen: 'pol',
  croatia: 'cro',
  kroatien: 'cro',
  serbia: 'srb',
  serbien: 'srb',
  turkey: 'tur',
  türkei: 'tur',
  morocco: 'mar',
  marokko: 'mar',
  egypt: 'egy',
  ägypten: 'egy',
  nigeria: 'nga',
  senegal: 'sen',
  japan: 'jpn',
  'south korea': 'kor',
  südkorea: 'kor',
  usa: 'usa',
  'united states': 'usa',
  canada: 'can',
  kanada: 'can',
};

function hashString(input = '') {
  const s = String(input);
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function deterministicFloat(seed = '') {
  return (hashString(seed) % 100000) / 100000;
}

function normalizeCountryCode(value = '') {
  const key = String(value ?? '').trim().toLowerCase();
  if (!key) return '';
  return COUNTRY_NAME_TO_CODE[key] || key.slice(0, 3);
}

function addDaysIso(dateIso = '', days = 14) {
  const base = /^\d{4}-\d{2}-\d{2}/.test(String(dateIso))
    ? new Date(`${String(dateIso).slice(0, 10)}T12:00:00Z`)
    : new Date();
  if (Number.isNaN(base.getTime())) return '';
  base.setUTCDate(base.getUTCDate() + Number(days || 0));
  return base.toISOString().slice(0, 10);
}

function daysBetweenIso(startIso = '', endIso = '') {
  const s = String(startIso || '').slice(0, 10);
  const e = String(endIso || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || !/^\d{4}-\d{2}-\d{2}$/.test(e)) return null;
  const startMs = Date.parse(`${s}T12:00:00Z`);
  const endMs = Date.parse(`${e}T12:00:00Z`);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return null;
  return Math.round((endMs - startMs) / 86_400_000);
}

export const SIGNING_GRACE_PERIOD_DAYS = 14;

export function isPlayerInSigningGracePeriod(league, playerId, currentDate = '') {
  if (!league || !playerId) return false;
  const dateKey = String(currentDate || league.gameSession?.currentDate || league.currentDate || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return false;
  const dyn = league.playerDynamics?.[playerId];
  const morale = league.playerMorale?.[playerId];
  const contract = league.contracts?.[playerId];
  const joinedRaw = dyn?.joinedAtDate || morale?.joinedAtDate || contract?.joinedAtDate || contract?.signedAt || '';
  const joinedIso = String(joinedRaw || '').slice(0, 10);
  const diff = daysBetweenIso(joinedIso, dateKey);
  if (diff === null) return false;
  return diff >= 0 && diff < SIGNING_GRACE_PERIOD_DAYS;
}

function resolveTeamCountryCode(team) {
  if (!team) return '';
  return normalizeCountryCode(team.country || team.league || '');
}

export function isForeignPlayerForTeam(player, team) {
  const teamCode = resolveTeamCountryCode(team);
  const playerCode = normalizeCountryCode(player?.nationality || player?.nation || player?.country || '');
  if (!teamCode || !playerCode) return false;
  return teamCode !== playerCode;
}

export function getMoraleStatus(score = DEFAULT_MORALE_SCORE) {
  const s = clamp(Math.round(Number(score ?? DEFAULT_MORALE_SCORE)), 0, 100);
  for (const tier of MORALE_STATUSES) {
    if (s >= tier.minScore) return tier.label;
  }
  return 'Sehr unzufrieden';
}

export function createDefaultPlayerMorale(playerId, teamId = '', initialScore = DEFAULT_MORALE_SCORE) {
  const score = clamp(Math.round(Number(initialScore ?? DEFAULT_MORALE_SCORE)), 0, 100);
  return {
    playerId: String(playerId || ''),
    teamId: String(teamId || ''),
    score,
    status: getMoraleStatus(score),
    reasons: [],
    mediaEscalated: false,
    mediaEscalatedAt: null,
    homesick: false,
    contractUnhappy: false,
    newChallengeWanted: false,
    transferListed: false,
    outOfPositionMatches: 0,
    benchStreak: 0,
    promisedPlaytimeUntil: null,
    onCompassionateLeaveUntil: null,
    lastEvaluatedDate: null,
    lastFit: null,
    lastSlotId: null,
  };
}

export function getPlayerMorale(league, playerId, teamId = '') {
  const existing = league?.playerMorale?.[playerId];
  if (!existing) return createDefaultPlayerMorale(playerId, teamId);
  const score = clamp(Math.round(Number(existing.score ?? DEFAULT_MORALE_SCORE)), 0, 100);
  return {
    ...createDefaultPlayerMorale(playerId, existing.teamId || teamId, score),
    ...existing,
    playerId: String(existing.playerId || playerId),
    teamId: String(existing.teamId || teamId),
    score,
    status: getMoraleStatus(score),
    reasons: Array.isArray(existing.reasons) ? [...existing.reasons] : [],
    mediaEscalated: Boolean(existing.mediaEscalated),
    homesick: Boolean(existing.homesick),
    contractUnhappy: Boolean(existing.contractUnhappy),
    newChallengeWanted: Boolean(existing.newChallengeWanted),
    transferListed: Boolean(existing.transferListed),
    outOfPositionMatches: Math.max(0, Number(existing.outOfPositionMatches) || 0),
    benchStreak: Math.max(0, Number(existing.benchStreak) || 0),
  };
}

function uniqueReasons(reasons = []) {
  const seen = new Set();
  const out = [];
  for (const r of reasons) {
    const clean = String(r ?? '').trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out.slice(0, 6);
}

function buildRivalOffersForUnhappyPlayer(league, sellerTeam, player, { currentDate = '', maxOffers = 2 } = {}) {
  const allTeams = Array.isArray(league?.teams) ? league.teams : [];
  const cpuRivals = allTeams.filter((t) => t.id !== sellerTeam.id && t.managerType === 'cpu');
  const fallbackRivals = allTeams.filter((t) => t.id !== sellerTeam.id);
  const candidates = cpuRivals.length > 0 ? cpuRivals : fallbackRivals;
  if (candidates.length === 0) return [];

  const dateKey = String(currentDate || league?.currentDate || '2026-09-01').slice(0, 10);
  const seed = hashString(`rival-offers:${player.id}:${sellerTeam.id}:${dateKey}`);
  const offerCount = Math.min(candidates.length, maxOffers === 1 ? 1 : (seed % 2 === 0 ? 2 : 1));

  // Deterministically rank candidate clubs by budget + hash spread
  const ranked = [...candidates].sort((a, b) => {
    const aScore = (Number(a.budget) || 100) + (hashString(`${a.id}:${player.id}`) % 60);
    const bScore = (Number(b.budget) || 100) + (hashString(`${b.id}:${player.id}`) % 60);
    return bScore - aScore;
  });

  const marketValue = calculatePlayerMarketValue({
    rating: Number(player.rating) || 80,
    position: player.position || 'CM',
    age: player.age ?? null,
    potential: player.potential ?? null,
  });

  const nowIso = /^\d{4}-\d{2}-\d{2}/.test(dateKey) ? `${dateKey}T14:30:00Z` : new Date().toISOString();
  const offers = [];

  for (let i = 0; i < offerCount; i += 1) {
    const buyer = ranked[i];
    if (!buyer) continue;
    // Unhappy players attract opportunistic 86% - 102% market-value bids
    const factor = i === 0 ? 0.94 + ((seed % 9) * 0.01) : 0.86 + (((seed >>> 4) % 8) * 0.01);
    const fee = Math.max(8, Math.round(marketValue * factor));
    const offerId = `unhappy-offer-${player.id}-${buyer.id}-${dateKey.replace(/[^0-9]/g, '')}`;

    offers.push({
      id: offerId,
      type: 'TRANSFER_OFFER',
      stage: 'CLUB_OFFER',
      source: 'morale-escalation',
      senderTeamId: buyer.id,
      senderTeamName: buyer.name,
      senderManagerName: `${buyer.name} Sportdirektion (CPU)`,
      fromTeamId: buyer.id,
      fromTeamName: buyer.name,
      recipientTeamId: sellerTeam.id,
      recipientTeamName: sellerTeam.name,
      toTeamId: sellerTeam.id,
      toTeamName: sellerTeam.name,
      sellerTeamId: sellerTeam.id,
      sellerTeamName: sellerTeam.name,
      buyerTeamId: buyer.id,
      buyerTeamName: buyer.name,
      playerId: player.id,
      playerName: player.name || player.playerName || 'Spieler',
      position: player.position || 'CM',
      rating: Number(player.rating) || 80,
      fee,
      marketValue,
      subject: `Krisen-Angebot: ${fee} Mio. EUR für ${player.name || player.playerName} (${buyer.name})`,
      body: `Nach den jüngsten Medienberichten über Unzufriedenheit in der Kabine von ${sellerTeam.name} unterbreitet ${buyer.name} ein offizielles Transferangebot über ${fee} Mio. EUR für ${player.name || player.playerName} (${player.position || 'CM'}, OVR ${player.rating || 80}).`,
      status: 'PENDING',
      unread: true,
      read: false,
      createdAt: nowIso,
    });
  }

  return offers;
}

function triggerMediaEscalationIfNeeded(nextLeague, team, player, record, currentDate) {
  if (record.score > MEDIA_ESCALATION_THRESHOLD || record.mediaEscalated) {
    return { escalated: false, newsItem: null, rivalOffers: [] };
  }

  const dateKey = String(currentDate || nextLeague?.currentDate || '2026-09-01').slice(0, 10);
  const createdAt = /^\d{4}-\d{2}-\d{2}/.test(dateKey) ? `${dateKey}T12:00:00Z` : new Date().toISOString();
  const playerName = player.name || player.playerName || 'Spieler';
  const mainReason = record.reasons[0] || 'anhaltende Unzufriedenheit im Verein';

  record.mediaEscalated = true;
  record.mediaEscalatedAt = dateKey;

  nextLeague.news ??= [];
  const newsId = `morale-media-${player.id}-${dateKey.replace(/[^0-9]/g, '')}`;
  const newsItem = {
    id: newsId,
    type: 'morale-crisis',
    category: 'all',
    authorName: 'Kicker Kabinen-Radar',
    authorHandle: '@kabinen_radar',
    authorAvatar: 'KR',
    verified: true,
    badge: 'KABINEN-KRISE',
    teamId: team.id,
    teamIds: [team.id],
    playerId: player.id,
    playerName,
    createdAt,
    text: `Unruhe in der Kabine: ${playerName} (${team.name}) wendet sich an die Medien! Grund: ${mainReason}. Mehrere Rivalen sollen bereits ein Angebot vorbereiten.`,
  };

  if (!nextLeague.news.some((item) => item.id === newsId)) {
    nextLeague.news.unshift(newsItem);
  }

  const rivalOffers = buildRivalOffersForUnhappyPlayer(nextLeague, team, player, {
    currentDate: dateKey,
    maxOffers: 2,
  });

  nextLeague.unhappyTransferOffers ??= [];
  nextLeague.mailItems ??= [];

  for (const offer of rivalOffers) {
    if (!nextLeague.unhappyTransferOffers.some((o) => o.id === offer.id)) {
      nextLeague.unhappyTransferOffers.unshift(offer);
    }
    if (!nextLeague.mailItems.some((m) => m.id === offer.id)) {
      nextLeague.mailItems.unshift(offer);
    }
  }
  if (nextLeague.unhappyTransferOffers.length > 60) {
    nextLeague.unhappyTransferOffers = nextLeague.unhappyTransferOffers.slice(0, 60);
  }
  if (nextLeague.mailItems.length > 80) {
    nextLeague.mailItems = nextLeague.mailItems.slice(0, 80);
  }

  return { escalated: true, newsItem, rivalOffers };
}

/**
 * Adjusts a single player's morale score immutably (used by solidarity backlash, talks, events).
 */
export function adjustPlayerMorale(league, playerId, delta, {
  teamId = '',
  reason = '',
  currentDate = '',
  allPlayers = [],
} = {}) {
  if (!league || !playerId) {
    return { league, morale: null, escalated: false, newsItem: null, rivalOffers: [] };
  }

  const next = clone(league);
  next.playerMorale ??= {};

  const pick = (next.draft?.picks ?? []).find((p) => p.playerId === playerId);
  const resolvedTeamId = teamId || pick?.teamId || next.playerMorale[playerId]?.teamId || '';
  const team = (next.teams ?? []).find((t) => t.id === resolvedTeamId) || { id: resolvedTeamId, name: resolvedTeamId || 'Verein' };
  const poolPlayer = allPlayers.find((p) => p.id === playerId) || {};
  const player = {
    ...poolPlayer,
    ...(pick || {}),
    id: playerId,
    name: pick?.playerName || pick?.name || poolPlayer.name || 'Spieler',
    position: pick?.position || poolPlayer.position || 'CM',
    rating: Number(pick?.rating ?? poolPlayer.rating ?? 80) || 80,
  };

  const record = getPlayerMorale(next, playerId, resolvedTeamId);
  record.score = clamp(Math.round(record.score + Number(delta || 0)), 0, 100);
  record.status = getMoraleStatus(record.score);
  if (reason) {
    record.reasons = uniqueReasons([reason, ...record.reasons]);
  }
  if (currentDate) {
    record.lastEvaluatedDate = String(currentDate).slice(0, 10);
  }

  const escalation = triggerMediaEscalationIfNeeded(next, team, player, record, currentDate);
  next.playerMorale[playerId] = record;

  return {
    league: next,
    morale: record,
    escalated: escalation.escalated,
    newsItem: escalation.newsItem,
    rivalOffers: escalation.rivalOffers,
  };
}

/**
 * Evaluates morale for all players on a team for one tick (matchday or periodic 6h/weekly update).
 */
export function evaluateTeamMoraleTick(league, teamId, {
  currentDate = '',
  allPlayers = [],
  randomFn = null,
  personalEventRate = RARE_PERSONAL_EVENT_RATE_PER_TICK,
  isMatchday = true,
  mutateInPlace = false,
} = {}) {
  if (!league || !teamId) {
    return { league, teamId, evaluations: [], escalatedPlayers: [], newOffers: [], newsItems: [] };
  }

  const next = mutateInPlace ? league : clone(league);
  next.playerMorale ??= {};
  const team = (next.teams ?? []).find((t) => t.id === teamId);
  if (!team) {
    return { league, teamId, evaluations: [], escalatedPlayers: [], newOffers: [], newsItems: [] };
  }

  const dateKey = String(currentDate || next.currentDate || '2026-09-01').slice(0, 10);
  const monthKey = dateKey.slice(0, 7);
  const roster = getTeamRoster(next, teamId, allPlayers);
  const squad = getTeamSquad(next, teamId);

  const starterSlotByPlayerId = new Map();
  for (const [slotId, pid] of Object.entries(squad.starters ?? {})) {
    if (pid) starterSlotByPlayerId.set(pid, slotId);
  }

  // Determine top-tier OVR threshold for this squad (high-OVR players expect playing time)
  const sortedRatings = roster
    .map((p) => Number(p.rating) || 75)
    .sort((a, b) => b - a);
  const squadKeyThreshold = Math.min(80, sortedRatings[Math.min(11, Math.max(0, sortedRatings.length - 1))] || 78);

  // Track whether this team already had a rare personal event this month (never spammy!)
  next.moraleMeta ??= {};
  next.moraleMeta[teamId] ??= { lastPersonalEventMonth: '' };
  let personalEventTriggeredThisTick = next.moraleMeta[teamId].lastPersonalEventMonth === monthKey;

  const evaluations = [];
  const escalatedPlayers = [];
  const newOffers = [];
  const newsItems = [];

  for (const player of roster) {
    const record = getPlayerMorale(next, player.id, teamId);
    const activeReasons = [];
    let delta = 0;

    const rating = Number(player.rating) || 75;
    const assignedSlot = starterSlotByPlayerId.get(player.id) || null;
    const isOnLeave = Boolean(record.onCompassionateLeaveUntil && dateKey <= record.onCompassionateLeaveUntil);
    const hasPlaytimePromise = Boolean(record.promisedPlaytimeUntil && dateKey <= record.promisedPlaytimeUntil);
    const inGracePeriod = isPlayerInSigningGracePeriod(next, player.id, dateKey);

    if (isMatchday) {
      if (assignedSlot) {
        record.benchStreak = 0;
        const fitInfo = evaluateSlotFit(player.position, assignedSlot);
        record.lastSlotId = assignedSlot;
        record.lastFit = fitInfo.fit;

        if (fitInfo.fit < OUT_OF_POSITION_FIT_THRESHOLD) {
          record.outOfPositionMatches += 1;
          const severityDrop = fitInfo.fit <= 20 ? 15 : fitInfo.fit <= 45 ? 11 : 8;
          const streakPenalty = record.outOfPositionMatches >= 2 ? 4 : 0;
          delta -= (severityDrop + streakPenalty);
          activeReasons.push(
            `Spielt positionsfremd auf ${assignedSlot} (${fitInfo.fit}% Fit, ${record.outOfPositionMatches}x)`
          );
        } else {
          record.outOfPositionMatches = Math.max(0, record.outOfPositionMatches - 1);
          delta += fitInfo.fit >= 90 ? 3 : 1;
          if (hasPlaytimePromise) {
            delta += 4;
            activeReasons.push('Spielzeit-Versprechen eingehalten');
          }
        }
      } else {
        record.lastSlotId = null;
        record.lastFit = null;

        if (!isOnLeave && !inGracePeriod) {
          record.benchStreak += 1;
          const expectsStart = rating >= 80 || (rating >= squadKeyThreshold && rating >= 74);
          if (expectsStart) {
            if (record.benchStreak >= 2) {
              const benchDrop = rating >= 85 || record.benchStreak >= 4 ? 11 : 7;
              delta -= benchDrop;
              activeReasons.push(`Zu wenig Spielzeit (${record.benchStreak} Spiele in Folge auf der Bank)`);
            }
            if (hasPlaytimePromise && record.benchStreak >= 2) {
              delta -= 8;
              activeReasons.push('Spielzeit-Versprechen nicht eingehalten');
            }
          } else if (record.benchStreak >= 6) {
            delta -= 2;
            activeReasons.push('Wartet seit Wochen auf Einsatzzeit');
          }
        } else if (isOnLeave) {
          activeReasons.push('Auf vereinbartem Heimaturlaub');
        }
      }
    }

    // Ongoing personal event effects (only on matchdays so non-matchdays never spam-drain morale)
    if (isMatchday) {
      if (record.homesick) {
        delta -= 3;
        activeReasons.push('Heimweh: Vermisst Heimat und Familie');
      }
      if (record.contractUnhappy) {
        delta -= 2;
        activeReasons.push('Vertragsunzufriedenheit: Fordert angepasste Konditionen');
      }
      if (record.newChallengeWanted) {
        delta -= 2;
        activeReasons.push('Neuer Impuls gesucht: Wünscht sich eine neue Herausforderung');
      }
    }

    // Rare personal events (calibrated ~1-3% per month, max 1 per team per month)
    if (isMatchday && !inGracePeriod && !personalEventTriggeredThisTick && !record.homesick && !record.contractUnhappy && !record.newChallengeWanted) {
      const roll = typeof randomFn === 'function'
        ? Number(randomFn(player, team, dateKey))
        : deterministicFloat(`personal-event:${teamId}:${player.id}:${dateKey}`);

      if (roll >= 0 && roll < personalEventRate) {
        const typeRoll = typeof randomFn === 'function'
          ? deterministicFloat(`personal-type:${player.id}:${dateKey}`)
          : deterministicFloat(`personal-type:${player.id}:${dateKey}:${roll}`);
        const foreign = isForeignPlayerForTeam(player, team);

        if (foreign && typeRoll < 0.5) {
          record.homesick = true;
          delta -= 12;
          activeReasons.push('Heimweh: Vermisst Heimat und Familie');
        } else if (typeRoll < 0.78) {
          record.contractUnhappy = true;
          delta -= 10;
          activeReasons.push('Vertragsunzufriedenheit: Fordert angepasste Konditionen');
        } else {
          record.newChallengeWanted = true;
          delta -= 9;
          activeReasons.push('Neuer Impuls gesucht: Wünscht sich eine neue Herausforderung');
        }

        personalEventTriggeredThisTick = true;
        next.moraleMeta[teamId].lastPersonalEventMonth = monthKey;
      }
    }

    record.score = clamp(Math.round(record.score + delta), 0, 100);
    record.status = getMoraleStatus(record.score);
    record.lastEvaluatedDate = dateKey;

    if (activeReasons.length > 0) {
      record.reasons = uniqueReasons(activeReasons);
    } else if (record.score >= 65) {
      record.reasons = [];
    }

    const escalation = (!inGracePeriod && isMatchday)
      ? triggerMediaEscalationIfNeeded(next, team, player, record, dateKey)
      : { escalated: false, newsItem: null, rivalOffers: [] };
    if (escalation.escalated) {
      escalatedPlayers.push({ playerId: player.id, playerName: player.name, teamId, score: record.score });
      if (escalation.newsItem) newsItems.push(escalation.newsItem);
      newOffers.push(...escalation.rivalOffers);
    }

    next.playerMorale[player.id] = record;
    evaluations.push(record);
  }

  return {
    league: next,
    teamId,
    evaluations,
    escalatedPlayers,
    newOffers,
    newsItems,
  };
}

/**
 * Evaluates morale ticks across all teams in the league.
 */
export function evaluateAllTeamsMorale(league, {
  currentDate = '',
  allPlayers = [],
  randomFn = null,
  personalEventRate = RARE_PERSONAL_EVENT_RATE_PER_TICK,
  playedTeamIds = null,
  mutateInPlace = false,
} = {}) {
  if (!league || !Array.isArray(league.teams)) {
    return { league, teamReports: {}, escalatedPlayers: [], newOffers: [], newsItems: [] };
  }

  const playedSet = playedTeamIds instanceof Set
    ? playedTeamIds
    : (Array.isArray(playedTeamIds) ? new Set(playedTeamIds) : null);

  let current = mutateInPlace ? league : clone(league);
  const teamReports = {};
  const escalatedPlayers = [];
  const newOffers = [];
  const newsItems = [];

  for (const team of current.teams) {
    const isMatchday = playedSet ? playedSet.has(team.id) : true;
    const res = evaluateTeamMoraleTick(current, team.id, {
      currentDate,
      allPlayers,
      randomFn,
      personalEventRate,
      isMatchday,
      mutateInPlace: true,
    });
    current = res.league;
    teamReports[team.id] = res.evaluations;
    escalatedPlayers.push(...res.escalatedPlayers);
    newOffers.push(...res.newOffers);
    newsItems.push(...res.newsItems);
  }

  return {
    league: current,
    teamReports,
    escalatedPlayers,
    newOffers,
    newsItems,
  };
}

/**
 * Resolves a manager-to-player morale talk ('promise-playtime', 'grant-leave', 'sell-player', 'reassure').
 */
export function resolvePlayerMoraleTalk(league, teamId, playerId, action, {
  currentDate = '',
  allPlayers = [],
} = {}) {
  if (!league || !teamId || !playerId) {
    return { league, error: 'Ungültiger Spieler oder Verein.' };
  }

  const next = clone(league);
  next.playerMorale ??= {};
  const team = (next.teams ?? []).find((t) => t.id === teamId);
  if (!team) {
    return { league, error: 'Verein nicht gefunden.' };
  }

  const roster = getTeamRoster(next, teamId, allPlayers);
  const player = roster.find((p) => p.id === playerId);
  if (!player) {
    return { league, error: 'Spieler gehört nicht zum Kader.' };
  }

  const dateKey = String(currentDate || next.currentDate || '2026-09-01').slice(0, 10);
  const record = getPlayerMorale(next, playerId, teamId);
  let summary = '';
  let generatedOffers = [];

  switch (action) {
    case 'promise-playtime': {
      record.score = clamp(record.score + 16, 0, 100);
      record.benchStreak = 0;
      record.promisedPlaytimeUntil = addDaysIso(dateKey, 28);
      record.reasons = uniqueReasons([
        'Spielzeit-Versprechen erhalten (gültig 4 Wochen)',
        ...record.reasons.filter((r) => !r.includes('Zu wenig Spielzeit') && !r.includes('Bank')),
      ]);
      if (record.score >= 40) record.mediaEscalated = false;
      summary = `${player.name} akzeptiert das Spielzeit-Versprechen. Moral steigt auf ${record.score}.`;
      break;
    }
    case 'grant-leave': {
      record.homesick = false;
      record.onCompassionateLeaveUntil = addDaysIso(dateKey, 14);
      record.score = clamp(record.score + 22, 0, 100);
      record.reasons = uniqueReasons([
        'Heimaturlaub gewährt: Fühlt sich vom Verein unterstützt',
        ...record.reasons.filter((r) => !r.includes('Heimweh')),
      ]);
      if (record.score >= 40) record.mediaEscalated = false;
      summary = `${player.name} bedankt sich für den Heimaturlaub. Heimweh behoben, Moral steigt auf ${record.score}.`;
      break;
    }
    case 'sell-player': {
      record.transferListed = true;
      record.newChallengeWanted = false;
      record.score = clamp(record.score + 10, 0, 100);
      record.reasons = uniqueReasons([
        'Freigabe erteilt: Wechselwunsch wird respektiert',
        ...record.reasons,
      ]);

      const existingPending = (next.unhappyTransferOffers ?? []).some(
        (o) => o.playerId === playerId && o.sellerTeamId === teamId && o.status === 'PENDING'
      );
      if (!existingPending) {
        generatedOffers = buildRivalOffersForUnhappyPlayer(next, team, player, {
          currentDate: dateKey,
          maxOffers: 1,
        });
        next.unhappyTransferOffers ??= [];
        next.mailItems ??= [];
        for (const offer of generatedOffers) {
          next.unhappyTransferOffers.unshift(offer);
          next.mailItems.unshift(offer);
        }
        if (next.unhappyTransferOffers.length > 60) {
          next.unhappyTransferOffers = next.unhappyTransferOffers.slice(0, 60);
        }
        if (next.mailItems.length > 80) {
          next.mailItems = next.mailItems.slice(0, 80);
        }
      }
      summary = `${player.name} wurde auf die Transferliste gesetzt. ${generatedOffers.length ? 'Ein erstes Angebot liegt im Postfach.' : 'Interessenten sind informiert.'}`;
      break;
    }
    case 'reassure': {
      record.score = clamp(record.score + 8, 0, 100);
      if (record.score >= 45) record.mediaEscalated = false;
      summary = `Einzelgespräch mit ${player.name} geführt. Moral steigt auf ${record.score}.`;
      break;
    }
    default:
      return { league, error: `Unbekannte Gesprächsaktion: ${action}` };
  }

  record.status = getMoraleStatus(record.score);
  record.lastEvaluatedDate = dateKey;
  next.playerMorale[playerId] = record;

  return {
    league: next,
    morale: record,
    action,
    summary,
    generatedOffers,
  };
}

/**
 * Returns a convenient morale overview for a team (used by dynamics-view.mjs).
 */
export function getTeamMoraleOverview(league, teamId, allPlayers = []) {
  const roster = getTeamRoster(league, teamId, allPlayers);
  const players = roster.map((player) => {
    const morale = getPlayerMorale(league, player.id, teamId);
    return {
      ...player,
      morale,
    };
  });

  const avgScore = players.length
    ? Math.round(players.reduce((sum, p) => sum + p.morale.score, 0) / players.length)
    : DEFAULT_MORALE_SCORE;

  const unhappyPlayers = players
    .filter((p) => p.morale.score <= 44 || p.morale.mediaEscalated || p.morale.homesick || p.morale.outOfPositionMatches > 0)
    .sort((a, b) => a.morale.score - b.morale.score);

  const mediaEscalatedPlayers = players.filter((p) => p.morale.mediaEscalated);
  const homesickPlayers = players.filter((p) => p.morale.homesick);
  const outOfPositionPlayers = players.filter((p) => p.morale.outOfPositionMatches > 0);
  const incomingOffers = (league?.unhappyTransferOffers ?? []).filter(
    (o) => o.sellerTeamId === teamId && o.status === 'PENDING'
  );

  return {
    teamId,
    averageScore: avgScore,
    status: getMoraleStatus(avgScore),
    players,
    unhappyPlayers,
    mediaEscalatedPlayers,
    homesickPlayers,
    outOfPositionPlayers,
    incomingOffers,
  };
}
