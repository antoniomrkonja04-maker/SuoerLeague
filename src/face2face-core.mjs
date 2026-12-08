// Realistic Turn-Based Face-to-Face Office Negotiations & Trackable Football Bonus Clauses
// 100% Browser + Node ESM safe (zero node:* imports, zero emojis).

import {
  calculatePlayerMarketValue,
  cancelCompetingNegotiationsForPlayerMutable,
  checkTransferSquadGuardrails,
  clearDepartedPlayerFromSquadMutable,
  creditSellerWageBudgetMutable,
  ensurePostTransferContractAndDynamics,
  executeSwapPlayerMoveMutable,
  getAvailableTransferBudget,
  getTransferMarketPhase,
  getTransferWindowClosedError,
  isTransferWindowOpen,
  pushUnifiedTransferInboxMessage,
} from './transfer-core.mjs';
import { adjustClubRelationship } from './club-relations-core.mjs';

const clone = (value) => (typeof structuredClone === 'function'
  ? structuredClone(value)
  : JSON.parse(JSON.stringify(value)));

const fail = (league, error, extra = {}) => ({ league, error, ...extra });

const round1 = (value) => Math.round((Number(value) || 0) * 10) / 10;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export const FACE2FACE_MIN_RELATIONSHIP = 65;
export const FACE2FACE_DEFAULT_MAX_ROUNDS = 6;
export const FACE2FACE_CONSENT_TTL_MS = 24 * 60 * 60 * 1000;

function toTimestampMs(now) {
  if (typeof now === 'number' && Number.isFinite(now)) return now;
  if (typeof now === 'string') {
    const parsed = Date.parse(now);
    if (Number.isFinite(parsed)) return parsed;
  }
  return Date.now();
}

function toIsoTimestamp(now) {
  if (typeof now === 'string' && Number.isFinite(Date.parse(now))) return now;
  return new Date(toTimestampMs(now)).toISOString();
}

export const BONUS_CATALOG = Object.freeze({
  goalBonus: Object.freeze({
    id: 'goalBonus',
    label: 'Tor-Bonus',
    shortLabel: 'Tore',
    statKey: 'goals',
    kind: 'threshold',
    thresholds: Object.freeze([10, 15, 20]),
    defaultThreshold: 15,
    defaultAmountM: 2.5,
    maxAmountM: 25,
    unit: 'Tore',
    description: 'Automatische Auszahlung, sobald der Spieler die vereinbarte Tor-Marke erreicht.',
  }),
  assistBonus: Object.freeze({
    id: 'assistBonus',
    label: 'Vorlagen-Bonus',
    shortLabel: 'Assists',
    statKey: 'assists',
    kind: 'threshold',
    thresholds: Object.freeze([8, 12, 15]),
    defaultThreshold: 12,
    defaultAmountM: 2.0,
    maxAmountM: 20,
    unit: 'Vorlagen',
    description: 'Automatische Auszahlung, sobald der Spieler die vereinbarte Vorlagen-Marke erreicht.',
  }),
  startsBonus: Object.freeze({
    id: 'startsBonus',
    label: 'Startelf-/Einsatz-Bonus',
    shortLabel: 'Einsätze',
    statKey: 'matches',
    kind: 'threshold',
    thresholds: Object.freeze([20, 30, 50]),
    defaultThreshold: 30,
    defaultAmountM: 3.0,
    maxAmountM: 25,
    unit: 'Einsätze',
    description: 'Automatische Auszahlung nach Erreichen der vereinbarten Startelf- oder Pflichtspieleinsätze.',
  }),
  cleanSheetBonus: Object.freeze({
    id: 'cleanSheetBonus',
    label: 'Zu-Null-Bonus (TW/IV)',
    shortLabel: 'Zu Null',
    statKey: 'cleanSheets',
    kind: 'threshold',
    thresholds: Object.freeze([10, 15]),
    defaultThreshold: 10,
    defaultAmountM: 2.0,
    maxAmountM: 15,
    unit: 'Zu-Null-Spiele',
    positions: Object.freeze(['GK', 'TW', 'CB', 'IV', 'LB', 'RB', 'LV', 'RV']),
    description: 'Defensiv-Prämie für Torhüter und Verteidiger bei Erreichen der Zu-Null-Marke.',
  }),
  titleBonus: Object.freeze({
    id: 'titleBonus',
    label: 'Meister-/Titel-Bonus',
    shortLabel: 'Meistertitel',
    statKey: 'title',
    kind: 'achievement',
    defaultAmountM: 5.0,
    maxAmountM: 35,
    unit: 'Titel',
    description: 'Prämie bei Gewinn der Meisterschaft mit dem neuen Verein.',
  }),
  qualificationBonus: Object.freeze({
    id: 'qualificationBonus',
    label: 'Top-8 / Champions-Quali-Bonus',
    shortLabel: 'Top-8 Quali',
    statKey: 'qualification',
    kind: 'achievement',
    defaultAmountM: 3.5,
    maxAmountM: 25,
    unit: 'Top-8',
    description: 'Prämie bei Qualifikation für die Top 8 / Champions-Runde.',
  }),
  sellOnClausePct: Object.freeze({
    id: 'sellOnClausePct',
    label: 'Weiterverkaufsbeteiligung (%)',
    shortLabel: 'Weiterverkauf',
    statKey: 'sellOn',
    kind: 'percent',
    options: Object.freeze([0, 10, 15, 20, 25]),
    defaultPct: 0,
    unit: '%',
    description: 'Prozentuale Beteiligung des abgebenden Vereins an der Ablöse beim nächsten Weiterverkauf.',
  }),
});

export const BONUS_ORDER = Object.freeze([
  'goalBonus',
  'assistBonus',
  'startsBonus',
  'cleanSheetBonus',
  'titleBonus',
  'qualificationBonus',
  'sellOnClausePct',
]);

function deterministicHash(text = '') {
  const s = String(text);
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function findTeam(league, teamId) {
  if (!league || !teamId) return null;
  const top = (league.teams ?? []).find((t) => t.id === teamId);
  if (top) return top;
  const tiers = league.lowerTiers?.tiers;
  if (tiers && typeof tiers === 'object') {
    for (const tier of Object.values(tiers)) {
      const found = (tier?.teams ?? []).find((t) => t.id === teamId);
      if (found) return found;
    }
  }
  return null;
}

function findPick(league, playerId) {
  return (league?.draft?.picks ?? []).find((p) => p.playerId === playerId) || null;
}

function relationshipTierForScore(score) {
  if (score >= 80) return 'Ausgezeichnet';
  if (score >= 65) return 'Gut';
  if (score >= 35) return 'Neutral';
  if (score >= 20) return 'Angespannt';
  return 'Verfeindet';
}

function relationshipPriceModForScore(score) {
  if (score >= 80) return -0.14;
  if (score >= 65) return -0.06;
  if (score < 20) return 0.25;
  if (score < 35) return 0.15;
  return 0;
}

/**
 * Reads club-to-club relationship score from `league.clubRelationships` in a format-resilient way
 * so it stays 100% compatible with `club-relations-core.mjs` (`a__b` canonical key).
 */
export function readClubRelationship(league, teamAId, teamBId) {
  const relMap = league?.clubRelationships;
  let record = null;
  if (relMap && typeof relMap === 'object' && teamAId && teamBId) {
    const sorted = [String(teamAId), String(teamBId)].sort();
    const candidates = [
      `${sorted[0]}__${sorted[1]}`,
      `${sorted[0]}::${sorted[1]}`,
      `${sorted[0]}|${sorted[1]}`,
      `${sorted[0]}:${sorted[1]}`,
      `${sorted[0]}-${sorted[1]}`,
      `${teamAId}__${teamBId}`,
      `${teamBId}__${teamAId}`,
      `${teamAId}::${teamBId}`,
      `${teamBId}::${teamAId}`,
      `${teamAId}|${teamBId}`,
      `${teamBId}|${teamAId}`,
    ];
    for (const key of candidates) {
      if (relMap[key] !== undefined) {
        record = relMap[key];
        break;
      }
    }
    if (!record && relMap[teamAId] && typeof relMap[teamAId] === 'object' && relMap[teamAId][teamBId] !== undefined) {
      record = relMap[teamAId][teamBId];
    } else if (!record && relMap[teamBId] && typeof relMap[teamBId] === 'object' && relMap[teamBId][teamAId] !== undefined) {
      record = relMap[teamBId][teamAId];
    }
  }

  const rawScore = typeof record === 'number'
    ? record
    : (record && Number.isFinite(Number(record.score)) ? Number(record.score) : 50);
  const score = clamp(Math.round(rawScore), 0, 100);
  return {
    score,
    tier: relationshipTierForScore(score),
    canFaceToFace: score >= FACE2FACE_MIN_RELATIONSHIP,
    priceMod: relationshipPriceModForScore(score),
  };
}

/**
 * Gate check for Face-to-Face Office Negotiations:
 * Allowed ONLY if both clubs are human managers OR CPU seller club relationship >= 65.
 */
export function canStartFaceToFaceNegotiation(league, buyerTeamId, sellerTeamId) {
  if (!league || !buyerTeamId || !sellerTeamId) {
    return {
      allowed: false,
      requiresMutualConsent: false,
      mode: 'invalid',
      relationshipScore: 50,
      relationshipTier: 'Neutral',
      reason: 'Ungültige Vereinsauswahl für persönliche Büro-Verhandlungen.',
    };
  }
  if (buyerTeamId === sellerTeamId) {
    return {
      allowed: false,
      requiresMutualConsent: false,
      mode: 'invalid',
      relationshipScore: 100,
      relationshipTier: 'Ausgezeichnet',
      reason: 'Verhandlungen mit dem eigenen Verein sind nicht möglich.',
    };
  }

  const buyer = findTeam(league, buyerTeamId);
  const seller = findTeam(league, sellerTeamId);
  if (!buyer || !seller) {
    return {
      allowed: false,
      requiresMutualConsent: false,
      mode: 'invalid',
      relationshipScore: 50,
      relationshipTier: 'Neutral',
      reason: 'Mindestens ein beteiligter Verein wurde nicht gefunden.',
    };
  }

  const rel = readClubRelationship(league, buyerTeamId, sellerTeamId);
  const bothHuman = buyer.managerType === 'human' && seller.managerType === 'human';
  if (bothHuman) {
    return {
      allowed: true,
      requiresMutualConsent: true,
      mode: 'human-vs-human',
      relationshipScore: rel.score,
      relationshipTier: rel.tier,
      priceMod: rel.priceMod,
      reason: 'Direkte Büro-Verhandlung zwischen zwei menschlichen Managern (beidseitige Zustimmung erforderlich).',
    };
  }

  if (rel.score >= FACE2FACE_MIN_RELATIONSHIP) {
    return {
      allowed: true,
      requiresMutualConsent: false,
      mode: 'human-vs-cpu',
      relationshipScore: rel.score,
      relationshipTier: rel.tier,
      priceMod: rel.priceMod,
      reason: `Gute Vereinsbeziehungen (${rel.score}/100) erlauben persönliche Gespräche im Büro.`,
    };
  }

  return {
    allowed: false,
    requiresMutualConsent: false,
    mode: 'human-vs-cpu',
    relationshipScore: rel.score,
    relationshipTier: rel.tier,
    priceMod: rel.priceMod,
    reason: 'Persönliche Büro-Verhandlungen erfordern gute Vereinsbeziehungen (>= 65) oder einen menschlichen Gegenüber.',
  };
}

/**
 * Normalizes and validates all 7 trackable football bonus clauses.
 */
export function normalizeBonuses(rawBonuses = {}) {
  const input = rawBonuses && typeof rawBonuses === 'object' ? rawBonuses : {};
  const normalized = {};

  for (const key of ['goalBonus', 'assistBonus', 'startsBonus', 'cleanSheetBonus']) {
    const def = BONUS_CATALOG[key];
    const raw = input[key];
    if (raw && typeof raw === 'object' && Number(raw.amountM) > 0) {
      const requestedThreshold = Number(raw.threshold);
      const threshold = def.thresholds.includes(requestedThreshold)
        ? requestedThreshold
        : def.defaultThreshold;
      const amountM = round1(clamp(Number(raw.amountM), 0.5, def.maxAmountM));
      normalized[key] = { threshold, amountM };
    }
  }

  for (const key of ['titleBonus', 'qualificationBonus']) {
    const def = BONUS_CATALOG[key];
    const raw = input[key];
    const amountRaw = typeof raw === 'number' ? raw : Number(raw?.amountM);
    if (Number.isFinite(amountRaw) && amountRaw > 0) {
      normalized[key] = { amountM: round1(clamp(amountRaw, 0.5, def.maxAmountM)) };
    }
  }

  const rawSellOn = Number(input.sellOnClausePct ?? 0);
  const validSellOn = BONUS_CATALOG.sellOnClausePct.options.includes(rawSellOn) ? rawSellOn : 0;
  normalized.sellOnClausePct = validSellOn;

  return normalized;
}

function isAttackerPosition(pos = '') {
  return ['ST', 'CF', 'LW', 'RW', 'LF', 'RF', 'CAM', 'OM', 'MS'].includes(String(pos).toUpperCase());
}

function isDefenderOrGkPosition(pos = '') {
  return ['GK', 'TW', 'CB', 'IV', 'LB', 'RB', 'LV', 'RV', 'LWB', 'RWB'].includes(String(pos).toUpperCase());
}

/**
 * Evaluates cash sum and probability-weighted CPU valuation of a bonus package.
 */
export function calculateBonusPackageSummary(bonuses = {}, { baseFeeM = 0, playerRating = 80, playerPosition = 'CM', marketValueM = 30 } = {}) {
  const norm = normalizeBonuses(bonuses);
  const base = round1(Math.max(0, Number(baseFeeM) || 0));
  const ratingFactor = clamp((Number(playerRating) - 70) / 25, 0.25, 1.15);
  let maxCashBonusM = 0;
  let weightedBonusValueM = 0;
  let activeCount = 0;

  if (norm.goalBonus) {
    activeCount += 1;
    maxCashBonusM += norm.goalBonus.amountM;
    const thresholdFactor = norm.goalBonus.threshold === 10 ? 0.72 : norm.goalBonus.threshold === 15 ? 0.56 : 0.40;
    const posMult = isAttackerPosition(playerPosition) ? 1.0 : isDefenderOrGkPosition(playerPosition) ? 0.25 : 0.62;
    weightedBonusValueM += norm.goalBonus.amountM * thresholdFactor * posMult * clamp(ratingFactor + 0.15, 0.5, 1.05);
  }

  if (norm.assistBonus) {
    activeCount += 1;
    maxCashBonusM += norm.assistBonus.amountM;
    const thresholdFactor = norm.assistBonus.threshold === 8 ? 0.70 : norm.assistBonus.threshold === 12 ? 0.52 : 0.38;
    const posMult = isDefenderOrGkPosition(playerPosition) ? 0.35 : 0.92;
    weightedBonusValueM += norm.assistBonus.amountM * thresholdFactor * posMult;
  }

  if (norm.startsBonus) {
    activeCount += 1;
    maxCashBonusM += norm.startsBonus.amountM;
    const thresholdFactor = norm.startsBonus.threshold === 20 ? 0.82 : norm.startsBonus.threshold === 30 ? 0.68 : 0.48;
    weightedBonusValueM += norm.startsBonus.amountM * thresholdFactor;
  }

  if (norm.cleanSheetBonus) {
    activeCount += 1;
    maxCashBonusM += norm.cleanSheetBonus.amountM;
    const thresholdFactor = norm.cleanSheetBonus.threshold === 10 ? 0.70 : 0.50;
    const posMult = isDefenderOrGkPosition(playerPosition) ? 1.0 : 0.30;
    weightedBonusValueM += norm.cleanSheetBonus.amountM * thresholdFactor * posMult;
  }

  if (norm.titleBonus) {
    activeCount += 1;
    maxCashBonusM += norm.titleBonus.amountM;
    weightedBonusValueM += norm.titleBonus.amountM * 0.34;
  }

  if (norm.qualificationBonus) {
    activeCount += 1;
    maxCashBonusM += norm.qualificationBonus.amountM;
    weightedBonusValueM += norm.qualificationBonus.amountM * 0.58;
  }

  if (norm.sellOnClausePct > 0) {
    activeCount += 1;
    const referenceValue = Math.max(10, Number(marketValueM) || base || 25);
    // Sell-on clause is valued as an expected future resale percentage discounted for uncertainty
    weightedBonusValueM += referenceValue * (norm.sellOnClausePct / 100) * 0.32;
  }

  maxCashBonusM = round1(maxCashBonusM);
  weightedBonusValueM = round1(weightedBonusValueM);

  return {
    bonuses: norm,
    activeCount,
    baseFeeM: base,
    maxCashBonusM,
    weightedBonusValueM,
    totalPotentialPackageM: round1(base + maxCashBonusM),
    effectiveValuationM: round1(base + weightedBonusValueM),
  };
}

function resolvePlayerValuation(league, pick, allPlayers = []) {
  const richPlayer = (allPlayers ?? []).find((p) => p.id === pick.playerId) || {
    id: pick.playerId,
    name: pick.playerName || pick.name,
    position: pick.position || 'CM',
    rating: Number(pick.rating) || 80,
    age: Number(pick.age) || 24,
  };
  const contract = league?.contracts?.[pick.playerId];
  const rawMv = Number(contract?.marketValue) || calculatePlayerMarketValue({
    rating: Number(richPlayer.rating ?? pick.rating ?? 80),
    age: Number(richPlayer.age ?? pick.age ?? 24),
    position: richPlayer.position || pick.position || 'CM',
  });
  return {
    richPlayer,
    marketValueM: round1(Math.max(4, rawMv || 25)),
  };
}

function resolveSwapPlayerDetails(league, buyerTeamId, swapPlayerId, targetPlayerId, allPlayers = []) {
  const cleanId = String(swapPlayerId || '').trim();
  if (!cleanId) return null;
  if (cleanId === targetPlayerId) return { error: 'Zielspieler und Tauschspieler dürfen nicht identisch sein.' };
  const swapPick = findPick(league, cleanId);
  if (!swapPick || swapPick.teamId !== buyerTeamId) {
    return { error: 'Der gewählte Tauschspieler steht nicht in deinem Kader.' };
  }
  if (swapPick.onLoanFromTeamId) {
    return { error: 'Ein ausgeliehener Spieler kann nicht als Tauschspieler angeboten werden.' };
  }
  const { richPlayer, marketValueM } = resolvePlayerValuation(league, swapPick, allPlayers);
  return {
    swapPlayerId: cleanId,
    swapPlayerName: swapPick.playerName || richPlayer.name || cleanId,
    swapPlayerPosition: swapPick.position || richPlayer.position || 'CM',
    swapPlayerRating: Number(swapPick.rating ?? richPlayer.rating ?? 78),
    swapValueM: marketValueM,
  };
}

/**
 * Creates a new Turn-Based Face-to-Face Office Negotiation session in `league.faceToFaceSessions[]`.
 */
export function createFaceToFaceSession(
  league,
  {
    buyerTeamId,
    sellerTeamId,
    playerId,
    initialOffer = {},
    allPlayers = [],
    now = Date.now(),
    skipConsent = false,
    allowPreAgreement = false,
    sourceMailId = '',
    isLeaked = false,
    leakedAt = null,
    initialPatience = null,
    sessionId = globalThis.crypto?.randomUUID?.() ?? `f2f-${Date.now()}-${deterministicHash(`${buyerTeamId}|${sellerTeamId}|${playerId}|${now}`)}`,
  } = {},
) {
  if (!allowPreAgreement && !isTransferWindowOpen(league)) {
    return fail(league, getTransferWindowClosedError(league), { windowClosed: true });
  }

  const gate = canStartFaceToFaceNegotiation(league, buyerTeamId, sellerTeamId);
  if (!gate.allowed) {
    return fail(league, gate.reason, { gate });
  }

  const pick = findPick(league, playerId);
  if (!pick || pick.teamId !== sellerTeamId) {
    return fail(league, 'Der gewählte Spieler steht nicht im Kader des abgebenden Vereins.', { gate });
  }
  if (pick.onLoanFromTeamId) {
    return fail(league, 'Für einen ausgeliehenen Spieler kann keine Büro-Verhandlung gestartet werden.', { gate });
  }

  const swapInfo = initialOffer?.swapPlayerId
    ? resolveSwapPlayerDetails(league, buyerTeamId, initialOffer.swapPlayerId, playerId, allPlayers)
    : null;
  if (swapInfo?.error) {
    return fail(league, swapInfo.error, { gate });
  }

  const next = clone(league);
  const buyer = findTeam(next, buyerTeamId);
  const seller = findTeam(next, sellerTeamId);
  const { richPlayer, marketValueM } = resolvePlayerValuation(next, pick, allPlayers);
  const nowMs = toTimestampMs(now);
  const nowIso = toIsoTimestamp(now);
  const marketPhase = getTransferMarketPhase(next.currentDate || '');
  const isDeadlineDay = Boolean(marketPhase.isDeadlineDay);

  // Seller valuation starts above market value, eased by strong club relationships, raised on Deadline Day
  const deadlineMarkup = isDeadlineDay ? 0.12 : 0;
  const baseMarkup = 1.18 + gate.priceMod + deadlineMarkup;
  const sellerTargetM = round1(Math.max(marketValueM * 0.92, marketValueM * baseMarkup));
  const sellerMinAcceptableM = round1(Math.max(marketValueM * 0.85, sellerTargetM * 0.88));
  const baseMaxPatience = isDeadlineDay ? 2 : (gate.relationshipScore >= 82 ? 5 : 4);
  const maxPatience = baseMaxPatience;
  const startPatience = initialPatience !== null && initialPatience !== undefined && Number.isFinite(Number(initialPatience))
    ? clamp(Math.round(Number(initialPatience)), 1, maxPatience)
    : maxPatience;
  const maxRounds = isDeadlineDay ? 3 : FACE2FACE_DEFAULT_MAX_ROUNDS;

  const rawInitFee = initialOffer?.baseFeeM ?? initialOffer?.baseFee ?? initialOffer?.fee;
  const initBaseFeeM = Number.isFinite(Number(rawInitFee)) && Number(rawInitFee) > 0
    ? round1(Number(rawInitFee))
    : round1(Math.min(Number.isFinite(buyer?.budget) ? buyer.budget : sellerTargetM, marketValueM));
  const initBonuses = normalizeBonuses(initialOffer?.bonuses || {});

  const isHumanVsHuman = gate.mode === 'human-vs-human';
  const awaitingConsent = isHumanVsHuman && !skipConsent;
  const consentApprovals = isHumanVsHuman
    ? {
        [buyerTeamId]: 'accepted',
        [sellerTeamId]: awaitingConsent ? 'pending' : 'accepted',
      }
    : null;
  const consentExpiresAt = awaitingConsent ? nowMs + FACE2FACE_CONSENT_TTL_MS : null;

  const openingDialogue = awaitingConsent
    ? `Einladung an ${seller.name} (${seller.managerName || seller.name}) gesendet. Das Büro-Gespräch startet, sobald beide Manager zugestimmt haben.`
    : isHumanVsHuman
      ? `Willkommen im Büro von ${seller.name}. ${seller.managerName || seller.name} erwartet Ihren ersten schriftlichen Entwurf auf dem Tisch.`
      : isDeadlineDay
        ? `DEADLINE DAY: Wir haben kaum Zeit für ${pick.playerName || richPlayer.name}! Unsere Vorstellung liegt bei ${sellerTargetM.toFixed(1)} Mio. EUR — maximal ${maxRounds} Runden, keine Spielchen.`
        : `Nehmen Sie Platz. Aufgrund unserer guten Beziehungen (${gate.relationshipScore}/100) sprechen wir direkt über ${pick.playerName || richPlayer.name}. Unsere Vorstellung liegt bei rund ${sellerTargetM.toFixed(1)} Mio. EUR.`;

  next.faceToFaceSessions ??= [];
  const session = {
    id: sessionId,
    buyerTeamId,
    buyerTeamName: buyer.name,
    buyerManagerName: buyer.managerName || buyer.name,
    sellerTeamId,
    sellerTeamName: seller.name,
    sellerManagerName: seller.managerName || seller.name,
    mode: gate.mode,
    requiresMutualConsent: Boolean(gate.requiresMutualConsent),
    consentApprovals,
    consentExpiresAt,
    playerId,
    playerName: pick.playerName || richPlayer.name || 'Spieler',
    playerPosition: pick.position || richPlayer.position || 'CM',
    playerRating: Number(pick.rating ?? richPlayer.rating ?? 80),
    playerAge: Number(richPlayer.age ?? pick.age ?? 24),
    marketValueM,
    sellerTargetM,
    sellerMinAcceptableM,
    relationshipScore: gate.relationshipScore,
    relationshipTier: gate.relationshipTier,
    isDeadlineDay,
    marketPhase: isDeadlineDay ? 'deadline-day' : (marketPhase.isOpen ? 'regular' : 'closed'),
    isLeaked: Boolean(isLeaked || isDeadlineDay),
    leakedAt: (isLeaked || isDeadlineDay) ? (leakedAt || nowIso) : null,
    ...(sourceMailId ? { sourceMailId } : {}),
    turn: 'buyer',
    round: 1,
    maxRounds,
    patience: startPatience,
    maxPatience,
    mood: isDeadlineDay ? 'skeptisch' : 'ruhig',
    status: awaitingConsent ? 'awaiting_consent' : 'active',
    paperOpen: false,
    currentOffer: null,
    draftOffer: {
      baseFeeM: initBaseFeeM,
      bonuses: initBonuses,
      note: String(initialOffer?.note || ''),
      ...(swapInfo ? swapInfo : {}),
    },
    lastExecutiveLine: openingDialogue,
    history: [
      {
        round: 0,
        actorTeamId: awaitingConsent ? buyerTeamId : sellerTeamId,
        actorRole: awaitingConsent ? 'buyer' : 'seller',
        actorName: awaitingConsent ? buyer.name : seller.name,
        type: awaitingConsent ? 'consent_request' : 'opening',
        baseFeeM: awaitingConsent ? initBaseFeeM : sellerTargetM,
        bonuses: normalizeBonuses({}),
        totalPotentialPackageM: awaitingConsent ? initBaseFeeM : sellerTargetM,
        dialogue: openingDialogue,
        at: nowIso,
      },
    ],
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  next.faceToFaceSessions.push(session);

  // Push actionable FM Inbox notification for H2H Face-to-Face invitation
  if (awaitingConsent && seller.managerType === 'human') {
    pushUnifiedTransferInboxMessage(next, {
      id: `inbox-f2f-invite-${session.id}`,
      category: 'TRANSFER',
      recipientTeamId: sellerTeamId,
      senderTeamId: buyerTeamId,
      senderName: `${buyer.name} (${buyer.managerName || buyer.name})`,
      title: `Büro-Einladung (Face-to-Face): ${buyer.name} für ${session.playerName}`,
      body: `${buyer.managerName || buyer.name} (${buyer.name}) lädt dich zu einer persönlichen Büro-Verhandlung über ${session.playerName} (${session.playerPosition} · OVR ${session.playerRating}, Richtwert ${initBaseFeeM.toFixed(1)} Mio. EUR) ein. Die Einladung ist 24 Stunden gültig.`,
      f2fSessionId: session.id,
      negotiationId: session.id,
      actions: ['ACCEPT_F2F_INVITE', 'DECLINE_F2F_INVITE'],
      metadata: {
        f2fSessionId: session.id,
        negotiationId: session.id,
        playerId: session.playerId,
        playerName: session.playerName,
        buyerTeamId,
        sellerTeamId,
        fee: initBaseFeeM,
        sourceMailId: sourceMailId || null,
      },
      createdAt: nowIso,
    });
  }

  return { league: next, session, gate };
}

/**
 * Responds to a Human-vs-Human Face-to-Face mutual consent invitation ('accept' | 'decline').
 * Automatically transitions to 'active' once both buyer and seller have accepted, or 'expired' if timed out.
 */
export function respondToFaceToFaceConsent(
  league,
  sessionId,
  managerTeamId,
  decision,
  { now = Date.now() } = {},
) {
  const existing = (league?.faceToFaceSessions ?? []).find((s) => s.id === sessionId);
  if (!existing) return fail(league, 'Verhandlungssitzung nicht gefunden.');
  if (managerTeamId !== existing.buyerTeamId && managerTeamId !== existing.sellerTeamId) {
    return fail(league, 'Du bist an dieser Büro-Verhandlung nicht beteiligt.');
  }
  if (existing.status !== 'awaiting_consent') {
    return fail(league, 'Diese Büro-Einladung wartet nicht mehr auf Zustimmung.', { session: existing });
  }

  const next = clone(league);
  const session = next.faceToFaceSessions.find((s) => s.id === sessionId);
  const nowMs = toTimestampMs(now);
  const nowIso = toIsoTimestamp(now);

  const resolveInviteInbox = (statusLabel, actionCode) => {
    for (const msg of next.inboxMessages ?? []) {
      if (msg.id === `inbox-f2f-invite-${session.id}` || msg.f2fSessionId === session.id || msg.metadata?.f2fSessionId === session.id) {
        msg.resolved = true;
        msg.isResolved = true;
        msg.status = statusLabel;
        msg.resolvedAction = actionCode;
        msg.resolvedAt = nowIso;
        msg.actions = [];
      }
    }
  };

  if (Number.isFinite(session.consentExpiresAt) && nowMs > session.consentExpiresAt) {
    const expiredLine = 'Die Einladung zum persönlichen Büro-Gespräch ist abgelaufen.';
    session.status = 'expired';
    session.updatedAt = nowIso;
    session.lastExecutiveLine = expiredLine;
    session.history.push({
      round: 0,
      actorTeamId: managerTeamId,
      actorRole: managerTeamId === session.buyerTeamId ? 'buyer' : 'seller',
      actorName: findTeam(next, managerTeamId)?.name || managerTeamId,
      type: 'consent_expired',
      baseFeeM: 0,
      bonuses: normalizeBonuses({}),
      totalPotentialPackageM: 0,
      dialogue: expiredLine,
      at: nowIso,
    });
    resolveInviteInbox('EXPIRED', 'EXPIRED');
    return { league: next, session, decision: 'expired', expired: true, activated: false };
  }

  if (decision !== 'accept' && decision !== 'decline') {
    return fail(league, 'Ungültige Entscheidung für die Büro-Einladung.');
  }

  session.consentApprovals ??= {
    [session.buyerTeamId]: 'accepted',
    [session.sellerTeamId]: 'pending',
  };

  const actor = findTeam(next, managerTeamId);
  const actorRole = managerTeamId === session.buyerTeamId ? 'buyer' : 'seller';

  if (decision === 'decline') {
    const declineLine = `${actor?.name || managerTeamId} hat die Einladung zum persönlichen Büro-Gespräch abgelehnt.`;
    session.consentApprovals[managerTeamId] = 'declined';
    session.status = 'declined';
    session.updatedAt = nowIso;
    session.lastExecutiveLine = declineLine;
    session.history.push({
      round: 0,
      actorTeamId: managerTeamId,
      actorRole,
      actorName: actor?.name || managerTeamId,
      type: 'consent_declined',
      baseFeeM: 0,
      bonuses: normalizeBonuses({}),
      totalPotentialPackageM: 0,
      dialogue: declineLine,
      at: nowIso,
    });
    resolveInviteInbox('DECLINED', 'DECLINE_F2F_INVITE');
    const otherTeamId = managerTeamId === session.buyerTeamId ? session.sellerTeamId : session.buyerTeamId;
    const otherTeam = findTeam(next, otherTeamId);
    if (otherTeam?.managerType === 'human') {
      pushUnifiedTransferInboxMessage(next, {
        id: `inbox-f2f-declined-${session.id}`,
        category: 'TRANSFER',
        recipientTeamId: otherTeamId,
        senderTeamId: managerTeamId,
        senderName: actor?.name || managerTeamId,
        title: `Büro-Einladung abgelehnt: ${session.playerName}`,
        body: declineLine,
        f2fSessionId: session.id,
        negotiationId: session.id,
        resolved: true,
        status: 'DECLINED',
        actions: [],
        metadata: { f2fSessionId: session.id, playerId: session.playerId, playerName: session.playerName },
        createdAt: nowIso,
      });
    }
    return { league: next, session, decision: 'declined', activated: false };
  }

  session.consentApprovals[managerTeamId] = 'accepted';
  session.updatedAt = nowIso;

  const bothAccepted = session.consentApprovals[session.buyerTeamId] === 'accepted'
    && session.consentApprovals[session.sellerTeamId] === 'accepted';

  if (bothAccepted) {
    const seller = findTeam(next, session.sellerTeamId);
    const buyer = findTeam(next, session.buyerTeamId);
    const activeLine = `Beide Manager haben zugestimmt. Willkommen im Büro von ${seller?.name || session.sellerTeamName}. ${session.buyerTeamName} legt den ersten Entwurf auf den Tisch.`;
    session.status = 'active';
    session.lastExecutiveLine = activeLine;
    session.history.push({
      round: 0,
      actorTeamId: managerTeamId,
      actorRole,
      actorName: actor?.name || managerTeamId,
      type: 'consent_accepted',
      baseFeeM: session.draftOffer?.baseFeeM ?? session.marketValueM ?? 0,
      bonuses: normalizeBonuses({}),
      totalPotentialPackageM: session.draftOffer?.baseFeeM ?? session.marketValueM ?? 0,
      dialogue: activeLine,
      at: nowIso,
    });
    resolveInviteInbox('ACCEPTED', 'ACCEPT_F2F_INVITE');
    if (buyer?.managerType === 'human') {
      pushUnifiedTransferInboxMessage(next, {
        id: `inbox-f2f-active-${session.id}`,
        category: 'TRANSFER',
        recipientTeamId: buyer.id,
        senderTeamId: session.sellerTeamId,
        senderName: seller?.name || session.sellerTeamName,
        title: `Büro-Gespräch gestartet: ${session.playerName}`,
        body: activeLine,
        f2fSessionId: session.id,
        negotiationId: session.id,
        actions: ['OPEN_NEGOTIATIONS'],
        metadata: { f2fSessionId: session.id, negotiationId: session.id, playerId: session.playerId, playerName: session.playerName },
        createdAt: nowIso,
      });
    }
    return { league: next, session, decision: 'accepted', activated: true };
  }

  return { league: next, session, decision: 'pending', activated: false };
}

/**
 * Returns the latest active (non-expired) Face-to-Face invitation waiting for `managerTeamId` to respond.
 */
export function getPendingFaceToFaceInviteForManager(league, managerTeamId, { now = Date.now() } = {}) {
  if (!league || !managerTeamId || !Array.isArray(league.faceToFaceSessions)) return null;
  const nowMs = toTimestampMs(now);
  for (let i = league.faceToFaceSessions.length - 1; i >= 0; i -= 1) {
    const session = league.faceToFaceSessions[i];
    if (!session || session.status !== 'awaiting_consent' || session.mode !== 'human-vs-human') continue;
    if (session.consentApprovals?.[managerTeamId] !== 'pending') continue;
    if (Number.isFinite(session.consentExpiresAt) && nowMs > session.consentExpiresAt) continue;
    return {
      ...session,
      remainingMs: Number.isFinite(session.consentExpiresAt)
        ? Math.max(0, session.consentExpiresAt - nowMs)
        : FACE2FACE_CONSENT_TTL_MS,
    };
  }
  return null;
}

/**
 * Toggles the foreground physical contract paper sheet open/closed.
 */
export function toggleFaceToFacePaper(league, sessionId, forceOpen = null) {
  const existing = (league?.faceToFaceSessions ?? []).find((s) => s.id === sessionId);
  if (!existing) return fail(league, 'Verhandlungssitzung nicht gefunden.');
  const next = clone(league);
  const session = next.faceToFaceSessions.find((s) => s.id === sessionId);
  session.paperOpen = typeof forceOpen === 'boolean' ? forceOpen : !session.paperOpen;
  return { league: next, session };
}

function buildActiveBonusClausesFromOffer(session, offer, transferId, now) {
  const bonuses = normalizeBonuses(offer.bonuses || {});
  const clauses = [];
  const baseMeta = {
    transferId,
    sessionId: session.id,
    playerId: session.playerId,
    playerName: session.playerName,
    playerPosition: session.playerPosition,
    buyerTeamId: session.buyerTeamId,
    buyerTeamName: session.buyerTeamName,
    sellerTeamId: session.sellerTeamId,
    sellerTeamName: session.sellerTeamName,
    status: 'active',
    currentValue: 0,
    triggeredAt: null,
    paidAmountM: 0,
    createdAt: now,
  };

  for (const key of ['goalBonus', 'assistBonus', 'startsBonus', 'cleanSheetBonus']) {
    if (bonuses[key]) {
      const def = BONUS_CATALOG[key];
      clauses.push({
        id: `${transferId}-${key}`,
        type: key,
        label: def.label,
        unit: def.unit,
        statKey: def.statKey,
        threshold: bonuses[key].threshold,
        amountM: bonuses[key].amountM,
        pct: null,
        ...baseMeta,
      });
    }
  }

  for (const key of ['titleBonus', 'qualificationBonus']) {
    if (bonuses[key]) {
      const def = BONUS_CATALOG[key];
      clauses.push({
        id: `${transferId}-${key}`,
        type: key,
        label: def.label,
        unit: def.unit,
        statKey: def.statKey,
        threshold: 1,
        amountM: bonuses[key].amountM,
        pct: null,
        ...baseMeta,
      });
    }
  }

  if (bonuses.sellOnClausePct > 0) {
    const def = BONUS_CATALOG.sellOnClausePct;
    clauses.push({
      id: `${transferId}-sellOnClausePct`,
      type: 'sellOnClausePct',
      label: def.label,
      unit: def.unit,
      statKey: def.statKey,
      threshold: null,
      amountM: 0,
      pct: bonuses.sellOnClausePct,
      ...baseMeta,
    });
  }

  return clauses;
}

function finalizeFaceToFaceTransfer(nextLeague, session, acceptedOffer, now) {
  if (!isTransferWindowOpen(nextLeague)) {
    return { error: getTransferWindowClosedError(nextLeague) };
  }

  const pick = findPick(nextLeague, session.playerId);
  const buyer = findTeam(nextLeague, session.buyerTeamId);
  const seller = findTeam(nextLeague, session.sellerTeamId);

  if (!pick || pick.teamId !== session.sellerTeamId) {
    return { error: 'Der Spieler steht nicht mehr beim abgebenden Verein unter Vertrag.' };
  }
  if (pick.onLoanFromTeamId) {
    return { error: 'Ein ausgeliehener Spieler kann nicht direkt verkauft werden.' };
  }
  const baseFeeM = round1(acceptedOffer.baseFeeM);
  const availBudget = getAvailableTransferBudget(nextLeague, buyer?.id, {
    excludeSessionId: session.id,
    excludePlayerId: session.playerId,
  });
  if (Number.isFinite(buyer?.budget) && (buyer.budget < baseFeeM || availBudget < baseFeeM)) {
    return { error: `Das verfügbare Transferbudget des Käufers (${availBudget.toFixed(1)} Mio. EUR) reicht für die Basis-Ablöse (${baseFeeM.toFixed(1)} Mio. EUR) nicht aus.` };
  }

  const swapPlayerId = acceptedOffer.swapPlayerId || '';
  const isSwap = Boolean(swapPlayerId);
  const squadGuard = checkTransferSquadGuardrails(nextLeague, seller.id, buyer.id, { isSwap });
  if (!squadGuard.ok) {
    return { error: squadGuard.error };
  }

  let swapResult = null;
  if (isSwap) {
    const swapPick = findPick(nextLeague, swapPlayerId);
    if (!swapPick || swapPick.teamId !== buyer.id) {
      return { error: 'Der vereinbarte Tauschspieler steht nicht mehr im Kader des Käufers.' };
    }
    if (swapPick.onLoanFromTeamId) {
      return { error: 'Ein ausgeliehener Spieler kann nicht als Tauschspieler transferiert werden.' };
    }
  }

  creditSellerWageBudgetMutable(nextLeague, seller.id, pick.playerId, 100);
  pick.previousTeamId = pick.teamId;
  pick.teamId = buyer.id;
  pick.teamName = buyer.name;
  pick.managerName = buyer.managerName || buyer.name;
  clearDepartedPlayerFromSquadMutable(nextLeague, seller.id, pick.playerId);

  if (Number.isFinite(buyer.budget)) buyer.budget = round1(Math.max(0, buyer.budget - baseFeeM));
  if (Number.isFinite(seller.budget)) seller.budget = round1(seller.budget + baseFeeM);

  if (isSwap) {
    swapResult = executeSwapPlayerMoveMutable(nextLeague, {
      swapPlayerId,
      fromTeamId: buyer.id,
      toTeamId: seller.id,
      now,
    });
    if (!swapResult.ok) {
      return { error: swapResult.error };
    }
  }

  const contract = ensurePostTransferContractAndDynamics(nextLeague, {
    playerId: session.playerId,
    buyerTeamId: buyer.id,
    fee: baseFeeM + (swapResult?.swapValueM || 0),
    now,
    morale: 82,
  });

  const dateIso = String(nextLeague.currentDate || now).slice(0, 10);
  const relAdjusted = adjustClubRelationship(nextLeague, buyer.id, seller.id, 3, 'Face-to-Face Transfer abgeschlossen', {
    now,
    currentDate: dateIso,
  });
  nextLeague.clubRelationships = relAdjusted.league.clubRelationships;

  const summary = calculateBonusPackageSummary(acceptedOffer.bonuses, {
    baseFeeM,
    playerRating: session.playerRating,
    playerPosition: session.playerPosition,
    marketValueM: session.marketValueM,
  });

  const transferId = `f2f-tr-${session.id}-${Date.now()}`;
  nextLeague.transfers ??= [];
  const transfer = {
    id: transferId,
    callId: transferId,
    sessionId: session.id,
    faceToFaceSessionId: session.id,
    channel: 'face2face',
    playerId: session.playerId,
    playerName: session.playerName,
    position: session.playerPosition,
    rating: session.playerRating,
    sellerTeamId: seller.id,
    sellerTeamName: seller.name,
    buyerTeamId: buyer.id,
    buyerTeamName: buyer.name,
    fee: baseFeeM,
    ...(swapResult ? {
      isSwap: true,
      swapPlayerId,
      swapPlayerName: swapResult.swapPlayerName,
      swapValueM: swapResult.swapValueM,
    } : {}),
    salary: contract?.salary || 4.0,
    contractYears: contract?.contractYears || 3,
    maxBonusM: summary.maxCashBonusM,
    totalPotentialPackageM: summary.totalPotentialPackageM,
    bonuses: summary.bonuses,
    signedAt: now,
    at: now,
  };
  nextLeague.transfers.push(transfer);

  const registeredClauses = buildActiveBonusClausesFromOffer(session, acceptedOffer, transferId, now);
  nextLeague.activeBonusClauses ??= [];
  nextLeague.activeBonusClauses.push(...registeredClauses);

  const swapText = swapResult ? ` + Tauschspieler ${swapResult.swapPlayerName}` : '';
  const summaryBody = summary.activeCount > 0
    ? `${buyer.name} und ${seller.name} einigten sich am Verhandlungstisch auf ${baseFeeM.toFixed(1)} Mio. EUR Basis-Ablöse${swapText} plus ${summary.activeCount} Bonusklauseln (Gesamtpaket bis ${summary.totalPotentialPackageM.toFixed(1)} Mio. EUR).`
    : `${buyer.name} und ${seller.name} einigten sich am Verhandlungstisch auf ${baseFeeM.toFixed(1)} Mio. EUR${swapText} ohne zusätzliche Klauseln.`;

  nextLeague.news ??= [];
  nextLeague.news.unshift({
    id: `news-f2f-${transferId}`,
    date: dateIso,
    category: 'transfer',
    headline: `Handschlag im Büro: ${session.playerName} wechselt für ${baseFeeM.toFixed(1)} Mio. EUR${swapText} zu ${buyer.name}`,
    body: summaryBody,
    at: now,
  });

  if (buyer.managerType === 'human') {
    pushUnifiedTransferInboxMessage(nextLeague, {
      id: `inbox-f2f-done-buyer-${transferId}`,
      category: 'TRANSFER',
      recipientTeamId: buyer.id,
      senderTeamId: seller.id,
      senderName: seller.name,
      title: `Face-to-Face Vollzug: ${session.playerName} unterschreibt bei ${buyer.name}`,
      body: `${summaryBody} Vertrag über ${contract?.contractYears || 3} Jahre (${(contract?.salary || 4).toFixed(1)} Mio. EUR/J.) hinterlegt · Vereinsbeziehung +3.`,
      f2fSessionId: session.id,
      negotiationId: session.id,
      resolved: true,
      status: 'COMPLETED',
      actions: [],
      metadata: { f2fSessionId: session.id, transferId, playerId: session.playerId, playerName: session.playerName, buyerTeamId: buyer.id, sellerTeamId: seller.id, fee: baseFeeM },
      createdAt: now,
    });
  }
  if (seller.managerType === 'human') {
    pushUnifiedTransferInboxMessage(nextLeague, {
      id: `inbox-f2f-done-seller-${transferId}`,
      category: 'TRANSFER',
      recipientTeamId: seller.id,
      senderTeamId: buyer.id,
      senderName: buyer.name,
      title: `Face-to-Face Verkauf: ${session.playerName} wechselt zu ${buyer.name}`,
      body: `${summaryBody} Vereinsbeziehung +3.`,
      f2fSessionId: session.id,
      negotiationId: session.id,
      resolved: true,
      status: 'COMPLETED',
      actions: [],
      metadata: { f2fSessionId: session.id, transferId, playerId: session.playerId, playerName: session.playerName, buyerTeamId: buyer.id, sellerTeamId: seller.id, fee: baseFeeM },
      createdAt: now,
    });
  }

  if (session.sourceMailId) {
    const srcMail = (nextLeague.mailItems ?? []).find((m) => m.id === session.sourceMailId);
    if (srcMail) {
      srcMail.status = 'COMPLETED';
      srcMail.stage = 'COMPLETED';
      srcMail.resolvedAt = now;
    }
  }

  session.status = 'accepted';
  session.mood = 'begeistert';
  session.paperOpen = false;
  session.updatedAt = now;
  session.finalTransferId = transferId;

  cancelCompetingNegotiationsForPlayerMutable(nextLeague, session.playerId, buyer.id, {
    now,
    winningChannel: 'face2face',
    winningId: session.id,
  });

  return { transfer, registeredClauses, contract, swapResult };
}

function buildCpuCounterOffer(session, buyerOffer, buyerSummary) {
  const stepRatio = clamp(0.45 + (session.round * 0.08), 0.45, 0.78);
  const gap = Math.max(1, session.sellerTargetM - buyerSummary.effectiveValuationM);
  const rawCounterBase = Math.max(
    session.sellerMinAcceptableM * 0.88,
    buyerOffer.baseFeeM + gap * stepRatio * 0.72,
  );
  const counterBaseFeeM = round1(Math.min(session.sellerTargetM, Math.max(buyerOffer.baseFeeM + 1.0, rawCounterBase)));

  const counterBonuses = normalizeBonuses(buyerOffer.bonuses || {});
  // CPU tactically adds or bumps a position-fitting bonus clause to bridge the remaining gap
  if (isDefenderOrGkPosition(session.playerPosition)) {
    if (!counterBonuses.cleanSheetBonus) {
      counterBonuses.cleanSheetBonus = { threshold: 10, amountM: 2.5 };
    }
  } else if (isAttackerPosition(session.playerPosition)) {
    if (!counterBonuses.goalBonus) {
      counterBonuses.goalBonus = { threshold: 15, amountM: 3.0 };
    }
  } else if (!counterBonuses.startsBonus) {
    counterBonuses.startsBonus = { threshold: 30, amountM: 2.5 };
  }

  if (session.playerAge <= 23 && (!counterBonuses.sellOnClausePct || counterBonuses.sellOnClausePct < 10)) {
    counterBonuses.sellOnClausePct = 10;
  } else if (!counterBonuses.qualificationBonus && gap > 4) {
    counterBonuses.qualificationBonus = { amountM: 3.0 };
  }

  const counterSummary = calculateBonusPackageSummary(counterBonuses, {
    baseFeeM: counterBaseFeeM,
    playerRating: session.playerRating,
    playerPosition: session.playerPosition,
    marketValueM: session.marketValueM,
  });

  return {
    baseFeeM: counterBaseFeeM,
    bonuses: counterSummary.bonuses,
    maxCashBonusM: counterSummary.maxCashBonusM,
    totalPotentialPackageM: counterSummary.totalPotentialPackageM,
    effectiveValuationM: counterSummary.effectiveValuationM,
  };
}

/**
 * Submits a turn-based offer or counteroffer during a Face-to-Face Office session.
 */
export function submitFaceToFaceOffer(
  league,
  sessionId,
  actorTeamId,
  { baseFeeM, baseFee, fee, bonuses = {}, note = '', swapPlayerId = '', allPlayers = [] } = {},
  now = new Date().toISOString(),
) {
  if (!isTransferWindowOpen(league)) {
    return fail(league, getTransferWindowClosedError(league), { windowClosed: true });
  }
  const existing = (league?.faceToFaceSessions ?? []).find((s) => s.id === sessionId);
  if (!existing) return fail(league, 'Verhandlungssitzung nicht gefunden.');
  if (existing.status === 'awaiting_consent') {
    return fail(league, 'Beide Manager müssen dem persönlichen Büro-Gespräch erst zustimmen.');
  }
  if (existing.status !== 'active') return fail(league, 'Diese Büro-Verhandlung ist bereits beendet.');

  const expectedTeamId = existing.turn === 'buyer' ? existing.buyerTeamId : existing.sellerTeamId;
  if (actorTeamId !== expectedTeamId) {
    return fail(league, 'Du bist in dieser Runde nicht am Zug.');
  }

  const rawBase = baseFeeM ?? baseFee ?? fee;
  if (rawBase === undefined || rawBase === null || rawBase === '' || !Number.isFinite(Number(rawBase)) || Number(rawBase) < 0) {
    return fail(league, 'Bitte eine gültige Basis-Ablöse in Mio. EUR angeben.');
  }
  const numericBase = round1(Number(rawBase));

  const effectiveSwapId = swapPlayerId || (actorTeamId === existing.sellerTeamId ? (existing.currentOffer?.swapPlayerId || '') : '');
  const swapInfo = effectiveSwapId
    ? resolveSwapPlayerDetails(league, existing.buyerTeamId, effectiveSwapId, existing.playerId, allPlayers)
    : null;
  if (swapInfo?.error) {
    return fail(league, swapInfo.error);
  }

  const next = clone(league);
  const session = next.faceToFaceSessions.find((s) => s.id === sessionId);
  const buyer = findTeam(next, session.buyerTeamId);
  const seller = findTeam(next, session.sellerTeamId);
  const actorRole = actorTeamId === session.buyerTeamId ? 'buyer' : 'seller';

  if (actorRole === 'buyer' && Number.isFinite(buyer?.budget)) {
    const avail = getAvailableTransferBudget(next, buyer.id, { excludeSessionId: session.id, excludePlayerId: session.playerId });
    if (buyer.budget < numericBase || avail < numericBase) {
      return fail(league, `Dein verfügbares Transferbudget (${avail.toFixed(1)} Mio. EUR) reicht für diese Basis-Ablöse nicht aus.`);
    }
  }

  const summary = calculateBonusPackageSummary(bonuses, {
    baseFeeM: numericBase,
    playerRating: session.playerRating,
    playerPosition: session.playerPosition,
    marketValueM: session.marketValueM,
  });
  const swapValueM = swapInfo?.swapValueM || 0;
  const effectiveValuationWithSwapM = round1(summary.effectiveValuationM + swapValueM);

  const actorOffer = {
    fromTeamId: actorTeamId,
    fromRole: actorRole,
    actorName: actorRole === 'buyer' ? buyer.name : seller.name,
    baseFeeM: numericBase,
    bonuses: summary.bonuses,
    maxCashBonusM: summary.maxCashBonusM,
    weightedBonusValueM: summary.weightedBonusValueM,
    totalPotentialPackageM: round1(summary.totalPotentialPackageM + swapValueM),
    effectiveValuationM: effectiveValuationWithSwapM,
    ...(swapInfo ? swapInfo : {}),
    note: String(note || '').trim(),
    at: now,
  };

  const swapDialogue = swapInfo ? ` + Tauschspieler ${swapInfo.swapPlayerName} (~${swapValueM.toFixed(1)} Mio. EUR)` : '';
  session.history.push({
    round: session.round,
    actorTeamId,
    actorRole,
    actorName: actorOffer.actorName,
    type: session.currentOffer ? 'counteroffer' : 'offer',
    baseFeeM: numericBase,
    bonuses: summary.bonuses,
    maxCashBonusM: summary.maxCashBonusM,
    totalPotentialPackageM: actorOffer.totalPotentialPackageM,
    ...(swapInfo ? { swapPlayerId: swapInfo.swapPlayerId, swapPlayerName: swapInfo.swapPlayerName, swapValueM } : {}),
    note: actorOffer.note,
    dialogue: actorOffer.note || `Angebot auf dem Tisch: ${numericBase.toFixed(1)} Mio. EUR Basis${swapDialogue}${summary.maxCashBonusM > 0 ? ` + bis zu ${summary.maxCashBonusM.toFixed(1)} Mio. EUR Boni` : ''}.`,
    at: now,
  });

  session.currentOffer = actorOffer;
  session.draftOffer = { baseFeeM: numericBase, bonuses: summary.bonuses, note: '', ...(swapInfo ? swapInfo : {}) };
  session.paperOpen = false;
  session.updatedAt = now;

  // Human-vs-Human: clean turn handoff to the opposing human manager
  if (session.mode === 'human-vs-human') {
    const nextTurn = actorRole === 'buyer' ? 'seller' : 'buyer';
    if (actorRole === 'seller') {
      session.round = Math.min(session.maxRounds, session.round + 1);
    }
    session.turn = nextTurn;
    const waitingTeam = nextTurn === 'buyer' ? buyer : seller;
    session.lastExecutiveLine = `${actorOffer.actorName} hat ${numericBase.toFixed(1)} Mio. EUR${swapDialogue} (Gesamtpaket ${actorOffer.totalPotentialPackageM.toFixed(1)} Mio. EUR) vorgelegt. ${waitingTeam.name} ist am Zug.`;
    return {
      league: next,
      session,
      decision: 'pending_opponent',
      offer: actorOffer,
    };
  }

  // Human-vs-CPU: opposing club director evaluates base + swap + weighted bonus value + club relationship
  const ratio = effectiveValuationWithSwapM / Math.max(1, session.sellerMinAcceptableM);
  const baseFloorMet = (numericBase + swapValueM) >= session.sellerMinAcceptableM * 0.72;

  // 1. Accept if valuation meets seller minimum and cash+swap floor is respectable
  if (ratio >= 1.0 && baseFloorMet) {
    const finalized = finalizeFaceToFaceTransfer(next, session, actorOffer, now);
    if (finalized.error) return fail(league, finalized.error);
    const acceptLine = `Abgemacht! ${numericBase.toFixed(1)} Mio. EUR sofort${swapDialogue} und die Leistungsboni passen für ${seller.name}. Willkommen beim Handschlag.`;
    session.lastExecutiveLine = acceptLine;
    session.history.push({
      round: session.round,
      actorTeamId: session.sellerTeamId,
      actorRole: 'seller',
      actorName: seller.name,
      type: 'accept',
      baseFeeM: numericBase,
      bonuses: summary.bonuses,
      totalPotentialPackageM: actorOffer.totalPotentialPackageM,
      dialogue: acceptLine,
      at: now,
    });
    return {
      league: next,
      session,
      decision: 'accepted',
      transfer: finalized.transfer,
      registeredClauses: finalized.registeredClauses,
      contract: finalized.contract,
    };
  }

  // 2. Insulting lowball or patience / rounds exhausted -> CPU walks away
  const isInsulting = ratio < (session.isDeadlineDay ? 0.72 : 0.62);
  const patienceDrop = isInsulting ? 2 : (ratio < 0.82 ? 1 : (session.round >= 3 || session.isDeadlineDay ? 1 : 0));
  session.patience = Math.max(0, session.patience - patienceDrop);

  if (isInsulting && session.patience <= 1 || session.patience <= 0 || session.round >= session.maxRounds) {
    const walkLine = isInsulting
      ? `Bei ${numericBase.toFixed(1)} Mio. EUR verschwenden wir nur unsere Zeit. Wir beenden dieses Gespräch.`
      : `Wir kommen heute nicht mehr zusammen. ${seller.name} zieht sich vom Verhandlungstisch zurück.`;
    session.status = 'walked_away';
    session.mood = 'verärgert';
    session.lastExecutiveLine = walkLine;
    session.history.push({
      round: session.round,
      actorTeamId: session.sellerTeamId,
      actorRole: 'seller',
      actorName: seller.name,
      type: 'walked_away',
      baseFeeM: numericBase,
      bonuses: summary.bonuses,
      totalPotentialPackageM: actorOffer.totalPotentialPackageM,
      dialogue: walkLine,
      at: now,
    });
    return {
      league: next,
      session,
      decision: 'walked_away',
    };
  }

  // 3. Realistic CPU counteroffer
  const counter = buildCpuCounterOffer(session, actorOffer, { ...summary, effectiveValuationM: effectiveValuationWithSwapM });
  session.round = Math.min(session.maxRounds, session.round + 1);
  session.mood = ratio >= 0.88 ? 'offen' : (ratio >= 0.75 ? 'ruhig' : 'skeptisch');
  const counterLine = ratio >= 0.88
    ? `Wir sind nah beieinander. Mit ${counter.baseFeeM.toFixed(1)} Mio. EUR Basis${swapDialogue} und diesen Bonusklauseln (Gesamt ${round1(counter.totalPotentialPackageM + swapValueM).toFixed(1)} Mio. EUR) unterschreiben wir sofort.`
    : `Das reicht uns noch nicht. ${seller.name} schlägt ${counter.baseFeeM.toFixed(1)} Mio. EUR Basis${swapDialogue} plus leistungsbezogene Boni vor (Gesamtpaket ${round1(counter.totalPotentialPackageM + swapValueM).toFixed(1)} Mio. EUR).`;

  const cpuOffer = {
    fromTeamId: session.sellerTeamId,
    fromRole: 'seller',
    actorName: seller.name,
    baseFeeM: counter.baseFeeM,
    bonuses: counter.bonuses,
    maxCashBonusM: counter.maxCashBonusM,
    totalPotentialPackageM: round1(counter.totalPotentialPackageM + swapValueM),
    effectiveValuationM: round1(counter.effectiveValuationM + swapValueM),
    ...(swapInfo ? swapInfo : {}),
    note: '',
    at: now,
  };

  session.currentOffer = cpuOffer;
  session.draftOffer = {
    baseFeeM: counter.baseFeeM,
    bonuses: counter.bonuses,
    note: '',
    ...(swapInfo ? swapInfo : {}),
  };
  session.lastExecutiveLine = counterLine;
  session.turn = 'buyer';
  session.history.push({
    round: session.round,
    actorTeamId: session.sellerTeamId,
    actorRole: 'seller',
    actorName: seller.name,
    type: 'counteroffer',
    baseFeeM: counter.baseFeeM,
    bonuses: counter.bonuses,
    maxCashBonusM: counter.maxCashBonusM,
    totalPotentialPackageM: cpuOffer.totalPotentialPackageM,
    dialogue: counterLine,
    at: now,
  });

  return {
    league: next,
    session,
    decision: 'counter',
    counterOffer: cpuOffer,
  };
}

/**
 * Accepts the current offer on the table (works for both human-vs-human and accepting a CPU counteroffer).
 */
export function acceptFaceToFaceOffer(league, sessionId, actorTeamId, now = new Date().toISOString()) {
  if (!isTransferWindowOpen(league)) {
    return fail(league, getTransferWindowClosedError(league), { windowClosed: true });
  }
  const existing = (league?.faceToFaceSessions ?? []).find((s) => s.id === sessionId);
  if (!existing) return fail(league, 'Verhandlungssitzung nicht gefunden.');
  if (existing.status === 'awaiting_consent') {
    return fail(league, 'Beide Manager müssen dem persönlichen Büro-Gespräch erst zustimmen.');
  }
  if (existing.status !== 'active') return fail(league, 'Diese Büro-Verhandlung ist nicht mehr aktiv.');
  if (!existing.currentOffer) return fail(league, 'Es liegt noch kein Angebot auf dem Tisch.');
  if (actorTeamId !== existing.buyerTeamId && actorTeamId !== existing.sellerTeamId) {
    return fail(league, 'Du bist an dieser Büro-Verhandlung nicht beteiligt.');
  }
  if (existing.currentOffer.fromTeamId === actorTeamId) {
    return fail(league, 'Du kannst dein eigenes Angebot nicht annehmen.');
  }

  const next = clone(league);
  const session = next.faceToFaceSessions.find((s) => s.id === sessionId);
  const finalized = finalizeFaceToFaceTransfer(next, session, session.currentOffer, now);
  if (finalized.error) return fail(league, finalized.error);

  const actorTeam = findTeam(next, actorTeamId);
  const acceptLine = `${actorTeam?.name || actorTeamId} nimmt das Angebot über ${session.currentOffer.baseFeeM.toFixed(1)} Mio. EUR Basis an. Transfer abgeschlossen.`;
  session.lastExecutiveLine = acceptLine;
  session.history.push({
    round: session.round,
    actorTeamId,
    actorRole: actorTeamId === session.buyerTeamId ? 'buyer' : 'seller',
    actorName: actorTeam?.name || actorTeamId,
    type: 'accept',
    baseFeeM: session.currentOffer.baseFeeM,
    bonuses: session.currentOffer.bonuses,
    totalPotentialPackageM: session.currentOffer.totalPotentialPackageM,
    dialogue: acceptLine,
    at: now,
  });

  return {
    league: next,
    session,
    transfer: finalized.transfer,
    registeredClauses: finalized.registeredClauses,
    contract: finalized.contract,
  };
}

export const acceptFaceToFaceDeal = acceptFaceToFaceOffer;

/**
 * Escalates an active multi-day written transfer negotiation (`mailItem`) straight into
 * a Face-to-Face Executive Office session (inheriting player, clubs, fee, leak status & patience).
 */
export function escalateMailDealToFaceToFace(
  league,
  mailItemId,
  buyerTeamId,
  { allPlayers = [], now = Date.now(), skipConsent = false } = {},
) {
  if (!league || !mailItemId) {
    return fail(league, 'Ungültige Verhandlung für den Wechsel ins Büro.');
  }
  if (!isTransferWindowOpen(league)) {
    return fail(league, getTransferWindowClosedError(league), { windowClosed: true });
  }

  const mail = (league.mailItems ?? []).find((m) => m.id === mailItemId);
  if (!mail) {
    return fail(league, 'Schriftliche Verhandlung nicht gefunden.');
  }
  const st = String(mail.status || '').toUpperCase();
  if (!['PENDING', 'PENDING_RESPONSE', 'COUNTERED', 'AGENT_STAGE'].includes(st)) {
    return fail(league, 'Diese Verhandlung ist bereits abgeschlossen und kann nicht mehr ins Büro eskaliert werden.');
  }
  const effectiveBuyerId = buyerTeamId || mail.buyerTeamId;
  if (effectiveBuyerId !== mail.buyerTeamId && effectiveBuyerId !== mail.sellerTeamId) {
    return fail(league, 'Du bist an dieser Verhandlung nicht beteiligt.');
  }

  const created = createFaceToFaceSession(league, {
    buyerTeamId: mail.buyerTeamId,
    sellerTeamId: mail.sellerTeamId,
    playerId: mail.playerId,
    initialOffer: {
      baseFeeM: Number(mail.agreedFee ?? mail.fee) || 0,
      swapPlayerId: mail.swapPlayerId || '',
      note: mail.note || '',
    },
    allPlayers,
    now,
    skipConsent,
    sourceMailId: mail.id,
    isLeaked: Boolean(mail.isLeaked),
    leakedAt: mail.leakedAt || null,
    initialPatience: Number.isFinite(mail.patienceRemaining) ? mail.patienceRemaining : null,
  });

  if (created.error) {
    return created;
  }

  const next = created.league;
  const updatedMail = (next.mailItems ?? []).find((m) => m.id === mail.id);
  if (updatedMail) {
    updatedMail.status = 'ESCALATED_F2F';
    updatedMail.escalatedToFaceToFaceSessionId = created.session.id;
    updatedMail.updatedAt = toIsoTimestamp(now);
  }

  return {
    ok: true,
    league: next,
    session: created.session,
    mailItem: updatedMail,
    gate: created.gate,
  };
}

/**
 * Walks away from the negotiation table cleanly.
 */
export function walkAwayFaceToFace(league, sessionId, actorTeamId, now = new Date().toISOString()) {
  const existing = (league?.faceToFaceSessions ?? []).find((s) => s.id === sessionId);
  if (!existing) return fail(league, 'Verhandlungssitzung nicht gefunden.');
  if (existing.status !== 'active' && existing.status !== 'awaiting_consent') {
    return fail(league, 'Diese Büro-Verhandlung ist bereits beendet.');
  }
  if (actorTeamId !== existing.buyerTeamId && actorTeamId !== existing.sellerTeamId) {
    return fail(league, 'Du bist an dieser Büro-Verhandlung nicht beteiligt.');
  }

  const next = clone(league);
  const session = next.faceToFaceSessions.find((s) => s.id === sessionId);
  const actorTeam = findTeam(next, actorTeamId);
  const line = `${actorTeam?.name || actorTeamId} hat die Verhandlungen am Tisch beendet.`;

  session.status = 'walked_away';
  session.mood = 'verärgert';
  session.paperOpen = false;
  session.lastExecutiveLine = line;
  session.updatedAt = now;
  session.history.push({
    round: session.round,
    actorTeamId,
    actorRole: actorTeamId === session.buyerTeamId ? 'buyer' : 'seller',
    actorName: actorTeam?.name || actorTeamId,
    type: 'walked_away',
    baseFeeM: session.currentOffer?.baseFeeM ?? 0,
    bonuses: session.currentOffer?.bonuses ?? normalizeBonuses({}),
    totalPotentialPackageM: session.currentOffer?.totalPotentialPackageM ?? 0,
    dialogue: line,
    at: now,
  });

  return { league: next, session };
}

function getBuyerSeasonRank(league, teamId) {
  if (Array.isArray(league?.standings) && league.standings.length > 0) {
    const idx = league.standings.findIndex((row) => (row.teamId || row.id) === teamId);
    if (idx >= 0) return idx + 1;
  }
  const fixtures = league?.fixtures ?? [];
  if (fixtures.length > 0 && fixtures.some((f) => f.played)) {
    const table = new Map();
    for (const t of (league.teams ?? [])) {
      table.set(t.id, { id: t.id, pts: 0, gd: 0, gf: 0 });
    }
    for (const f of fixtures) {
      if (!f.played || !Number.isFinite(f.homeScore) || !Number.isFinite(f.awayScore)) continue;
      const h = table.get(f.homeId);
      const a = table.get(f.awayId);
      if (!h || !a) continue;
      h.gf += f.homeScore;
      a.gf += f.awayScore;
      h.gd += f.homeScore - f.awayScore;
      a.gd += f.awayScore - f.homeScore;
      if (f.homeScore > f.awayScore) h.pts += 3;
      else if (f.awayScore > f.homeScore) a.pts += 3;
      else {
        h.pts += 1;
        a.pts += 1;
      }
    }
    const sorted = [...table.values()].sort((x, y) => y.pts - x.pts || y.gd - x.gd || y.gf - x.gf);
    const idx = sorted.findIndex((row) => row.id === teamId);
    if (idx >= 0) return idx + 1;
  }
  return null;
}

function isSeasonConcluded(league) {
  if (league?.seasonCompleted || league?.seasonFinished || league?.championTeamId || league?.seasonChampionTeamId) {
    return true;
  }
  const fixtures = league?.fixtures ?? [];
  return fixtures.length > 0 && fixtures.every((f) => f.played);
}

/**
 * Evaluates all active transfer bonus clauses against live player stats, season titles/rankings,
 * and subsequent resale transfers. Automatically pays triggered bonuses from buyer to seller
 * and logs them in `clause.triggeredAt` and `league.news`.
 */
export function evaluateActiveBonusClauses(league, { now = new Date().toISOString() } = {}) {
  if (!league || !Array.isArray(league.activeBonusClauses) || league.activeBonusClauses.length === 0) {
    return { league, triggered: [] };
  }

  const next = clone(league);
  const triggered = [];
  const concluded = isSeasonConcluded(next);
  const championId = next.championTeamId
    || next.seasonChampionTeamId
    || next.seasonRecap?.champions?.tier1?.teamId
    || null;

  for (const clause of next.activeBonusClauses) {
    if (!clause || clause.status === 'triggered' || clause.triggeredAt) continue;

    const stats = next.playerStats?.[clause.playerId] || {
      goals: 0,
      assists: 0,
      matches: 0,
      starts: 0,
      cleanSheets: 0,
    };

    let shouldTrigger = false;
    let payoutM = round1(clause.amountM);
    let triggerDetail = '';

    if (clause.type === 'goalBonus') {
      const current = Number(stats.goals) || 0;
      clause.currentValue = current;
      if (current >= clause.threshold) {
        shouldTrigger = true;
        triggerDetail = `${current} Tore (Ziel: ${clause.threshold})`;
      }
    } else if (clause.type === 'assistBonus') {
      const current = Number(stats.assists) || 0;
      clause.currentValue = current;
      if (current >= clause.threshold) {
        shouldTrigger = true;
        triggerDetail = `${current} Vorlagen (Ziel: ${clause.threshold})`;
      }
    } else if (clause.type === 'startsBonus') {
      const current = Number(stats.starts ?? stats.matches) || 0;
      clause.currentValue = current;
      if (current >= clause.threshold) {
        shouldTrigger = true;
        triggerDetail = `${current} Einsätze (Ziel: ${clause.threshold})`;
      }
    } else if (clause.type === 'cleanSheetBonus') {
      const current = Number(stats.cleanSheets) || 0;
      clause.currentValue = current;
      if (current >= clause.threshold) {
        shouldTrigger = true;
        triggerDetail = `${current} Zu-Null-Spiele (Ziel: ${clause.threshold})`;
      }
    } else if (clause.type === 'titleBonus') {
      const rank = getBuyerSeasonRank(next, clause.buyerTeamId);
      const isChamp = championId === clause.buyerTeamId || (concluded && rank === 1);
      clause.currentValue = isChamp ? 1 : 0;
      if (isChamp) {
        shouldTrigger = true;
        triggerDetail = 'Meistertitel gewonnen';
      }
    } else if (clause.type === 'qualificationBonus') {
      const rank = getBuyerSeasonRank(next, clause.buyerTeamId);
      const qualified = (Array.isArray(next.qualifiedTeamIds) && next.qualifiedTeamIds.includes(clause.buyerTeamId))
        || (concluded && rank !== null && rank <= 8);
      clause.currentValue = qualified ? 1 : 0;
      if (qualified) {
        shouldTrigger = true;
        triggerDetail = rank ? `Top-8 Qualifikation (Platz ${rank})` : 'Top-8 / Champions-Qualifikation erreicht';
      }
    } else if (clause.type === 'sellOnClausePct' && Number(clause.pct) > 0) {
      const resale = (next.transfers ?? []).find(
        (tr) => tr.playerId === clause.playerId
          && tr.sellerTeamId === clause.buyerTeamId
          && tr.id !== clause.transferId
          && String(tr.at || '') >= String(clause.createdAt || ''),
      );
      if (resale && Number(resale.fee) > 0) {
        payoutM = round1(Number(resale.fee) * (Number(clause.pct) / 100));
        clause.currentValue = Number(clause.pct);
        shouldTrigger = payoutM > 0;
        triggerDetail = `${clause.pct}% Weiterverkaufsbeteiligung an ${Number(resale.fee).toFixed(1)} Mio. EUR`;
      }
    }

    if (shouldTrigger && payoutM > 0) {
      const buyer = findTeam(next, clause.buyerTeamId);
      const seller = findTeam(next, clause.sellerTeamId);
      let paidNowM = payoutM;
      let deferredM = 0;
      if (buyer && Number.isFinite(buyer.budget)) {
        if (buyer.budget >= payoutM) {
          buyer.budget = round1(buyer.budget - payoutM);
        } else {
          paidNowM = round1(Math.max(0, buyer.budget));
          deferredM = round1(Math.max(0, payoutM - paidNowM));
          buyer.budget = 0;
          buyer.deferredBonusDebt = round1((Number(buyer.deferredBonusDebt) || 0) + deferredM);
        }
      }
      if (seller && Number.isFinite(seller.budget)) {
        seller.budget = round1(seller.budget + paidNowM);
      }

      clause.status = 'triggered';
      clause.triggeredAt = now;
      clause.paidAmountM = paidNowM;
      if (deferredM > 0) clause.deferredAmountM = deferredM;
      clause.triggerDetail = triggerDetail;

      next.news ??= [];
      next.news.unshift({
        id: `news-bonus-${clause.id}`,
        date: String(next.currentDate || now).slice(0, 10),
        category: 'finance',
        headline: `Bonus-Klausel ausgelöst: ${clause.playerName} (${payoutM.toFixed(1)} Mio. EUR)`,
        body: deferredM > 0
          ? `${clause.buyerTeamName} zahlt ${paidNowM.toFixed(1)} Mio. EUR sofort an ${clause.sellerTeamName} (${deferredM.toFixed(1)} Mio. EUR gestundet; ${clause.label}: ${triggerDetail}).`
          : `${clause.buyerTeamName} zahlt ${paidNowM.toFixed(1)} Mio. EUR an ${clause.sellerTeamName} (${clause.label}: ${triggerDetail}).`,
        at: now,
      });

      triggered.push({
        ...clause,
        payoutM: paidNowM,
        deferredM,
      });
    }
  }

  return { league: next, triggered };
}
