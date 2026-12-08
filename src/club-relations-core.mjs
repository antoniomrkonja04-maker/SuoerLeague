import {
  calculatePlayerMarketValue,
  normalizeCanonicalPosition,
} from './transfer-core.mjs';

const clone = (value) => structuredClone(value);

export const CLUB_RELATIONSHIP_DEFAULT = 50;
export const FACE_TO_FACE_THRESHOLD = 65;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function getClubRelationshipPairKey(teamAId, teamBId) {
  const a = String(teamAId || '').trim();
  const b = String(teamBId || '').trim();
  if (!a || !b) return '';
  return a < b ? `${a}__${b}` : `${b}__${a}`;
}

export function getClubRelationshipFromScore(rawScore = CLUB_RELATIONSHIP_DEFAULT, pairKey = '', history = []) {
  const score = clamp(Math.round(Number.isFinite(Number(rawScore)) ? Number(rawScore) : CLUB_RELATIONSHIP_DEFAULT), 0, 100);
  let tier = 'Neutral';
  let priceMod = 1.0;
  let patienceMod = 0;

  if (score < 20) {
    tier = 'Verfeindet';
    priceMod = 1.25;
    patienceMod = -1;
  } else if (score < 35) {
    tier = 'Angespannt';
    priceMod = 1.15;
    patienceMod = -1;
  } else if (score < 65) {
    tier = 'Neutral';
    priceMod = 1.0;
    patienceMod = 0;
  } else if (score < 80) {
    tier = 'Gut';
    priceMod = 0.94;
    patienceMod = 1;
  } else {
    tier = 'Ausgezeichnet';
    priceMod = 0.86;
    patienceMod = 1;
  }

  return {
    pairKey,
    score,
    tier,
    canFaceToFace: score >= FACE_TO_FACE_THRESHOLD,
    priceMod,
    patienceMod,
    history: Array.isArray(history) ? history : [],
  };
}

function findRawRelationshipEntry(relMap, a, b, pairKey) {
  if (!relMap || typeof relMap !== 'object') return undefined;
  if (relMap[pairKey] !== undefined) return relMap[pairKey];
  const sorted = a < b ? [a, b] : [b, a];
  const legacyKeys = [
    `${sorted[0]}::${sorted[1]}`,
    `${sorted[1]}::${sorted[0]}`,
    `${sorted[0]}|${sorted[1]}`,
    `${sorted[1]}|${sorted[0]}`,
    `${sorted[0]}:${sorted[1]}`,
    `${sorted[1]}:${sorted[0]}`,
    `${a}__${b}`,
    `${b}__${a}`,
  ];
  for (const k of legacyKeys) {
    if (relMap[k] !== undefined) return relMap[k];
  }
  return undefined;
}

export function getClubRelationship(league, teamAId, teamBId) {
  const a = String(teamAId || '').trim();
  const b = String(teamBId || '').trim();
  if (!a || !b) {
    return getClubRelationshipFromScore(CLUB_RELATIONSHIP_DEFAULT, '', []);
  }
  if (a === b) {
    return {
      pairKey: `${a}__${a}`,
      score: 100,
      tier: 'Ausgezeichnet',
      canFaceToFace: false,
      priceMod: 1.0,
      patienceMod: 0,
      history: [],
    };
  }
  const pairKey = getClubRelationshipPairKey(a, b);
  const rawEntry = findRawRelationshipEntry(league?.clubRelationships, a, b, pairKey);
  if (typeof rawEntry === 'number') {
    return getClubRelationshipFromScore(rawEntry, pairKey, []);
  }
  if (rawEntry && typeof rawEntry === 'object') {
    return getClubRelationshipFromScore(
      Number.isFinite(Number(rawEntry.score)) ? Number(rawEntry.score) : CLUB_RELATIONSHIP_DEFAULT,
      pairKey,
      rawEntry.history || [],
    );
  }
  return getClubRelationshipFromScore(CLUB_RELATIONSHIP_DEFAULT, pairKey, []);
}

export function adjustClubRelationship(league, teamAId, teamBId, delta, reason = '', {
  now = new Date().toISOString(),
  currentDate = '',
} = {}) {
  const a = String(teamAId || '').trim();
  const b = String(teamBId || '').trim();
  if (!league || !a || !b || a === b) {
    const rel = getClubRelationship(league, a, b);
    return {
      league,
      pairKey: rel.pairKey,
      score: rel.score,
      previousScore: rel.score,
      delta: 0,
      relationship: rel,
    };
  }

  const next = clone(league);
  next.clubRelationships ??= {};
  const pairKey = getClubRelationshipPairKey(a, b);
  const existing = findRawRelationshipEntry(next.clubRelationships, a, b, pairKey);
  const previousScore = typeof existing === 'number'
    ? clamp(Math.round(existing), 0, 100)
    : (existing && Number.isFinite(Number(existing.score))
      ? clamp(Math.round(Number(existing.score)), 0, 100)
      : CLUB_RELATIONSHIP_DEFAULT);
  const existingHistory = existing && Array.isArray(existing.history) ? existing.history : [];

  const requestedDelta = Math.round(Number(delta) || 0);
  const newScore = clamp(previousScore + requestedDelta, 0, 100);
  const appliedDelta = newScore - previousScore;
  const sortedIds = a < b ? [a, b] : [b, a];

  const normalizedReason = typeof reason === 'object' && reason !== null
    ? String(reason.reason || reason.message || reason.label || '').trim()
    : String(reason || '').trim();

  const historyEntry = {
    delta: appliedDelta,
    requestedDelta,
    scoreBefore: previousScore,
    scoreAfter: newScore,
    reason: normalizedReason || (appliedDelta >= 0 ? 'Positive Gespräche' : 'Spannungen zwischen Vereinen'),
    date: String(currentDate || next.currentDate || '').slice(0, 10),
    at: now,
  };

  next.clubRelationships[pairKey] = {
    pairKey,
    teamIds: sortedIds,
    score: newScore,
    history: [...existingHistory, historyEntry].slice(-50),
  };

  const relationship = getClubRelationship(next, a, b);
  return {
    league: next,
    pairKey,
    score: newScore,
    previousScore,
    delta: appliedDelta,
    relationship,
  };
}

export function getTeamClubRelationships(league, teamId) {
  const id = String(teamId || '').trim();
  if (!league || !id || !Array.isArray(league.teams)) return [];
  return league.teams
    .filter((team) => team && team.id !== id)
    .map((team) => {
      const rel = getClubRelationship(league, id, team.id);
      return {
        teamId: team.id,
        teamName: team.name || team.id,
        ...rel,
      };
    });
}

function resolvePlayerMoraleEntry(league, playerId) {
  if (!league || !playerId) return null;
  if (league.playerMorale && typeof league.playerMorale === 'object') {
    if (league.playerMorale[playerId]) return league.playerMorale[playerId];
  }
  if (league.morale && typeof league.morale === 'object') {
    if (league.morale[playerId]) return league.morale[playerId];
  }
  return null;
}

function isPlayerMarkedUnhappy(league, playerObj, playerId) {
  const moraleEntry = resolvePlayerMoraleEntry(league, playerId);
  const explicitUnhappy = Boolean(
    playerObj?.unhappy
    || playerObj?.isUnhappy
    || playerObj?.wantsToLeave
    || moraleEntry?.unhappy
    || moraleEntry?.isUnhappy
    || moraleEntry?.wantsToLeave
    || String(moraleEntry?.status || '').toLowerCase() === 'unhappy'
    || String(moraleEntry?.tier || '').toLowerCase() === 'unhappy'
    || String(moraleEntry?.mood || '').toLowerCase() === 'unhappy',
  );
  if (explicitUnhappy) return true;

  const numericMorale = [
    playerObj?.morale,
    moraleEntry?.morale,
    moraleEntry?.score,
  ].find((v) => v !== null && v !== undefined && Number.isFinite(Number(v)));

  if (numericMorale !== undefined && Number(numericMorale) <= 40) {
    return true;
  }
  return false;
}

function getNumericPlayerMorale(league, playerObj, playerId) {
  const moraleEntry = resolvePlayerMoraleEntry(league, playerId);
  const candidate = [
    playerObj?.morale,
    moraleEntry?.morale,
    moraleEntry?.score,
  ].find((v) => v !== null && v !== undefined && Number.isFinite(Number(v)));
  if (candidate !== undefined) return clamp(Number(candidate), 0, 100);
  if (isPlayerMarkedUnhappy(league, playerObj, playerId)) return 30;
  return 70;
}

function isPlayerTransferListed(league, playerObj, playerId) {
  if (playerObj?.transferListed || playerObj?.isTransferListed) return true;
  if (Array.isArray(league?.transferList) && league.transferList.includes(playerId)) return true;
  return false;
}

function resolveMergedPlayer(league, playerOrId, allPlayers = []) {
  const playerId = typeof playerOrId === 'string'
    ? playerOrId
    : String(playerOrId?.playerId || playerOrId?.id || '').trim();
  const pick = (league?.draft?.picks ?? []).find((entry) => entry.playerId === playerId);
  const catalog = (allPlayers ?? []).find((entry) => (entry.id || entry.playerId) === playerId);
  const direct = typeof playerOrId === 'object' && playerOrId !== null ? playerOrId : {};
  const merged = {
    ...(catalog || {}),
    ...(pick || {}),
    ...direct,
    id: playerId,
    playerId,
  };
  merged.playerName = merged.playerName || merged.name || playerId;
  merged.name = merged.name || merged.playerName || playerId;
  merged.rating = Number(merged.rating ?? merged.ovr ?? 78);
  merged.position = merged.position || 'CM';
  return merged;
}

function getTeamRosterPlayers(league, teamId, allPlayers = []) {
  const catalogById = new Map((allPlayers ?? []).map((p) => [p.id || p.playerId, p]));
  const picks = (league?.draft?.picks ?? []).filter((entry) => entry.teamId === teamId);
  return picks.map((pick) => {
    const cat = catalogById.get(pick.playerId) || {};
    return {
      ...cat,
      ...pick,
      id: pick.playerId,
      playerId: pick.playerId,
      rating: Number(pick.rating ?? cat.rating ?? 78),
      position: pick.position || cat.position || 'CM',
    };
  });
}

function isPlayerCaptain(league, playerObj, sellerTeamId, playerId) {
  if (playerObj?.isCaptain || playerObj?.captain) return true;
  const squad = league?.squads?.[sellerTeamId];
  if (squad?.captainId === playerId || squad?.captain === playerId) return true;
  const team = (league?.teams ?? []).find((t) => t.id === sellerTeamId);
  if (team?.captainId === playerId || team?.captain === playerId) return true;
  return false;
}

function getStarterIdSet(league, teamId) {
  const startersObj = league?.squads?.[teamId]?.starters;
  if (!startersObj || typeof startersObj !== 'object') return new Set();
  return new Set(Object.values(startersObj).filter(Boolean));
}

function isPlayerSquadUnimportant(league, playerObj, sellerTeamId, allPlayers = []) {
  const playerId = playerObj.playerId || playerObj.id;
  if (isPlayerTransferListed(league, playerObj, playerId)) return true;
  if (playerObj.isSurplus || playerObj.surplus) return true;

  const role = String(playerObj.squadRole || playerObj.role || '').toLowerCase();
  if (['reserve', 'bench', 'fringe', 'surplus', 'not_needed'].includes(role)) return true;

  if (playerObj.appearances !== undefined && playerObj.appearances !== null && Number.isFinite(Number(playerObj.appearances))) {
    if (Number(playerObj.appearances) <= 3) return true;
  }

  const roster = getTeamRosterPlayers(league, sellerTeamId, allPlayers);
  const starterSet = getStarterIdSet(league, sellerTeamId);
  if (starterSet.size >= 7 && !starterSet.has(playerId)) {
    return true;
  }

  if (roster.length > 11) {
    const sorted = [...roster].sort((a, b) => b.rating - a.rating || String(a.playerId).localeCompare(String(b.playerId)));
    const rankIndex = sorted.findIndex((entry) => entry.playerId === playerId);
    if (rankIndex >= 11) return true;
  }

  const canonicalPos = normalizeCanonicalPosition(playerObj.position);
  const samePos = roster
    .filter((entry) => normalizeCanonicalPosition(entry.position) === canonicalPos)
    .sort((a, b) => b.rating - a.rating || String(a.playerId).localeCompare(String(b.playerId)));
  const posIndex = samePos.findIndex((entry) => entry.playerId === playerId);
  if (samePos.length >= 3 && posIndex >= 2) {
    return true;
  }

  return false;
}

export function isPlayerUntouchable(league, player, sellerTeamId, { allPlayers = [] } = {}) {
  if (!league || !player || !sellerTeamId) return false;
  const merged = resolveMergedPlayer(league, player, allPlayers);
  const playerId = merged.playerId;
  if (!playerId) return false;

  // Unhappy or transfer-listed players are NEVER untouchable
  if (isPlayerMarkedUnhappy(league, merged, playerId)) return false;
  if (isPlayerTransferListed(league, merged, playerId)) return false;

  if (merged.untouchable === true) return true;

  // Club captain is untouchable (when happy and not listed)
  if (isPlayerCaptain(league, merged, sellerTeamId, playerId)) return true;

  // Top-3 highest OVR starter on seller's squad
  const roster = getTeamRosterPlayers(league, sellerTeamId, allPlayers);
  if (roster.length === 0) return false;

  const starterSet = getStarterIdSet(league, sellerTeamId);
  if (starterSet.size >= 3 && !starterSet.has(playerId)) {
    return false;
  }

  const sorted = [...roster].sort((a, b) => b.rating - a.rating || String(a.playerId).localeCompare(String(b.playerId)));
  const top3 = sorted.slice(0, 3);
  return top3.some((entry) => entry.playerId === playerId);
}

export function hasPriorClubInquiry(league, buyerTeamId, sellerTeamId, playerId) {
  const inquiries = league?.transferInquiries;
  if (!Array.isArray(inquiries) || inquiries.length === 0) return false;
  return inquiries.some((entry) => (
    (entry.type === 'club' || !entry.type)
    && entry.buyerTeamId === buyerTeamId
    && entry.sellerTeamId === sellerTeamId
    && entry.playerId === playerId
  ));
}

export function applyUntouchableBidPenalty(league, buyerTeamId, sellerTeamId, playerId, {
  allPlayers = [],
  now = new Date().toISOString(),
  currentDate = '',
} = {}) {
  if (!league || !buyerTeamId || !sellerTeamId || !playerId || buyerTeamId === sellerTeamId) {
    return {
      league,
      applied: false,
      delta: 0,
      previousScore: getClubRelationship(league, buyerTeamId, sellerTeamId).score,
      newScore: getClubRelationship(league, buyerTeamId, sellerTeamId).score,
      reason: '',
      relationship: getClubRelationship(league, buyerTeamId, sellerTeamId),
    };
  }

  const merged = resolveMergedPlayer(league, playerId, allPlayers);
  const untouchable = isPlayerUntouchable(league, merged, sellerTeamId, { allPlayers });
  const hadInquiry = hasPriorClubInquiry(league, buyerTeamId, sellerTeamId, playerId);

  if (!untouchable || hadInquiry) {
    const rel = getClubRelationship(league, buyerTeamId, sellerTeamId);
    return {
      league,
      applied: false,
      delta: 0,
      previousScore: rel.score,
      newScore: rel.score,
      reason: '',
      relationship: rel,
    };
  }

  const isCap = isPlayerCaptain(league, merged, sellerTeamId, playerId);
  const penaltyDelta = isCap ? -25 : (merged.rating >= 88 ? -22 : -18);
  const reason = `Direktes Gebot ohne vorherige Vereinsanfrage für unverkäuflichen Schlüsselspieler (${merged.playerName})`;
  const adjusted = adjustClubRelationship(league, buyerTeamId, sellerTeamId, penaltyDelta, reason, {
    now,
    currentDate: currentDate || league.currentDate || '',
  });

  return {
    league: adjusted.league,
    applied: true,
    delta: adjusted.delta,
    requestedDelta: penaltyDelta,
    previousScore: adjusted.previousScore,
    newScore: adjusted.score,
    reason,
    playerName: merged.playerName,
    relationship: adjusted.relationship,
  };
}

export function inquireClubAboutPlayer(league, buyerTeamId, sellerTeamId, playerId, {
  allPlayers = [],
  currentDate = '',
  now = new Date().toISOString(),
} = {}) {
  if (!league || !buyerTeamId || !sellerTeamId || !playerId) {
    return { league, error: 'Ungültige Vereinsanfrage.' };
  }
  if (buyerTeamId === sellerTeamId) {
    return { league, error: 'Du kannst keinen eigenen Spieler anfragen.' };
  }

  const next = clone(league);
  next.transferInquiries ??= [];
  const merged = resolveMergedPlayer(next, playerId, allPlayers);
  const dateIso = String(currentDate || next.currentDate || now).slice(0, 10);
  const relationship = getClubRelationship(next, buyerTeamId, sellerTeamId);

  const roster = getTeamRosterPlayers(next, sellerTeamId, allPlayers);
  const canonicalPos = normalizeCanonicalPosition(merged.position);
  const sellerPositionCount = Math.max(1, roster.filter((p) => normalizeCanonicalPosition(p.position) === canonicalPos).length);
  const sellerTeam = (next.teams ?? []).find((t) => t.id === sellerTeamId);

  const marketValue = calculatePlayerMarketValue({
    rating: merged.rating,
    position: canonicalPos,
    age: merged.age ?? null,
    potential: merged.potential ?? null,
    tier: sellerTeam?.tier ?? 1,
    tierId: sellerTeam?.tierId ?? null,
    sellerRosterCount: Math.max(1, roster.length || 15),
    sellerPositionCount,
  });

  const unhappy = isPlayerMarkedUnhappy(next, merged, playerId);
  const unimportant = isPlayerSquadUnimportant(next, merged, sellerTeamId, allPlayers);
  const untouchable = isPlayerUntouchable(next, merged, sellerTeamId, { allPlayers });

  let willing = true;
  let answer = 'Ja';
  let reason = 'Verein ist grundsätzlich gesprächsbereit.';
  let minAskingPrice = null;
  let priceTagLabel = '';

  if (untouchable) {
    willing = false;
    answer = 'Nein';
    reason = 'Unverkäuflich / Schlüsselspieler';
    minAskingPrice = null;
    priceTagLabel = 'Unverkäuflich';
  } else if (unhappy || unimportant) {
    // Unhappy or squad-unimportant: drops BELOW market value (0.65x - 0.90x)
    const morale = getNumericPlayerMorale(next, merged, playerId);
    let mult = 0.82;
    if (unhappy && unimportant) {
      mult = 0.68;
      reason = 'Spieler ist unzufrieden und spielt sportlich kaum eine Rolle — Verein gibt Rabatt.';
      priceTagLabel = 'Unter Marktwert (Unzufrieden & Reserve)';
    } else if (unhappy) {
      mult = morale <= 25 ? 0.68 : 0.74;
      reason = 'Spieler ist unzufrieden und drängt auf einen Wechsel — Verein senkt Forderung unter Marktwert.';
      priceTagLabel = 'Unter Marktwert (Unzufrieden)';
    } else {
      mult = 0.82;
      reason = 'Spieler ist im Kader entbehrlich (Reserve/Überangebot) — Verein verkauft unter Marktwert.';
      priceTagLabel = 'Unter Marktwert (Kader-Reserve)';
    }

    // Slight club relationship adjustment, strictly clamped to [0.65, 0.90]
    if (relationship.score >= 80) mult -= 0.04;
    else if (relationship.score >= 65) mult -= 0.02;
    else if (relationship.score < 20) mult += 0.06;
    else if (relationship.score < 35) mult += 0.04;

    mult = clamp(mult, 0.65, 0.90);
    minAskingPrice = marketValue > 1
      ? Math.max(1, Math.min(marketValue - 1, Math.round(marketValue * mult)))
      : 1;
  } else {
    // Normal player: far above actual market value (1.35x - 1.75x), eased by high club relationship
    let mult = 1.55;
    if (merged.rating >= 86) mult += 0.08;
    else if (merged.rating >= 82) mult += 0.04;
    if (Number.isFinite(Number(merged.age)) && Number(merged.age) > 0 && Number(merged.age) <= 23) {
      mult += 0.05;
    }

    if (relationship.score >= 80) mult -= 0.14;
    else if (relationship.score >= 65) mult -= 0.08;
    else if (relationship.score < 20) mult += 0.14;
    else if (relationship.score < 35) mult += 0.08;

    mult = clamp(mult, 1.35, 1.75);
    minAskingPrice = Math.max(marketValue + 1, Math.round(marketValue * mult));
    reason = relationship.score >= 65
      ? 'Verein verlangt deutlichen Aufschlag über Marktwert, kommt euch dank guter Beziehung aber leicht entgegen.'
      : 'Verein will Leistungsträger nur weit über Marktwert ziehen lassen.';
    priceTagLabel = 'Weit über Marktwert';
  }

  const inquiry = {
    id: `inq-club-${buyerTeamId}-${sellerTeamId}-${playerId}-${next.transferInquiries.length + 1}`,
    type: 'club',
    buyerTeamId,
    sellerTeamId,
    playerId,
    playerName: merged.playerName,
    willing,
    answer,
    reason,
    minAskingPrice,
    marketValue,
    priceTagLabel,
    relationshipScore: relationship.score,
    date: dateIso,
    at: now,
  };
  next.transferInquiries.push(inquiry);

  return {
    league: next,
    inquiry,
    willing,
    answer,
    reason,
    minAskingPrice,
    marketValue,
    priceTagLabel,
    relationship,
  };
}

function computeTeamStrength(league, teamId, allPlayers = []) {
  const roster = getTeamRosterPlayers(league, teamId, allPlayers);
  if (roster.length === 0) {
    const team = (league?.teams ?? []).find((t) => t.id === teamId);
    if (Number.isFinite(Number(team?.strength))) return Number(team.strength);
    const tier = team?.tier === 2 || team?.tierId === 'tier-2' ? 2 : (team?.tier === 3 || team?.tierId === 'tier-3' ? 3 : 1);
    return tier === 1 ? 80 : (tier === 2 ? 72 : 65);
  }
  const top11 = [...roster].sort((a, b) => b.rating - a.rating).slice(0, 11);
  return top11.reduce((sum, p) => sum + p.rating, 0) / top11.length;
}

function resolveTeamTier(team) {
  if (!team) return 1;
  if (team.tier === 3 || team.tierId === 'tier-3') return 3;
  if (team.tier === 2 || team.tierId === 'tier-2') return 2;
  return 1;
}

export function inquirePlayerInterest(league, buyerTeamId, playerId, {
  allPlayers = [],
  currentDate = '',
  now = new Date().toISOString(),
} = {}) {
  if (!league || !buyerTeamId || !playerId) {
    return { league, error: 'Ungültige Spieleranfrage.' };
  }

  const next = clone(league);
  next.transferInquiries ??= [];
  const merged = resolveMergedPlayer(next, playerId, allPlayers);
  const sellerTeamId = merged.teamId || '';
  if (sellerTeamId && sellerTeamId === buyerTeamId) {
    return { league, error: 'Dieser Spieler spielt bereits in deinem Verein.' };
  }

  const buyerTeam = (next.teams ?? []).find((t) => t.id === buyerTeamId);
  const sellerTeam = sellerTeamId ? (next.teams ?? []).find((t) => t.id === sellerTeamId) : null;

  let score = 48;
  const reasons = [];

  // 1. Buyer club tier & strength vs current club
  const buyerTier = resolveTeamTier(buyerTeam);
  const sellerTier = resolveTeamTier(sellerTeam);
  const buyerStrength = computeTeamStrength(next, buyerTeamId, allPlayers);
  const sellerStrength = sellerTeamId ? computeTeamStrength(next, sellerTeamId, allPlayers) : 74;
  const strengthDiff = buyerStrength - sellerStrength;

  if (buyerTier < sellerTier) {
    score += 18;
    reasons.push('Aufstieg in eine höhere Liga-Stufe sehr reizvoll');
  } else if (buyerTier > sellerTier) {
    score -= 22;
    reasons.push('Wechsel in eine niedrigere Liga-Stufe wenig attraktiv');
  }

  if (strengthDiff >= 4) {
    score += 16;
    reasons.push(`${buyerTeam?.name || 'Interessent'} bietet deutlich höhere sportliche Qualität`);
  } else if (strengthDiff >= 1) {
    score += 8;
    reasons.push('Sportliches Projekt wirkt überzeugend');
  } else if (strengthDiff <= -5) {
    score -= 16;
    reasons.push('Aktueller Verein sportlich deutlich stärker aufgestellt');
  } else if (strengthDiff <= -2) {
    score -= 8;
    reasons.push('Leichter sportlicher Rückschritt im Vergleich zum aktuellen Klub');
  }

  // 2. Player unhappiness / morale
  const unhappy = isPlayerMarkedUnhappy(next, merged, playerId);
  const morale = getNumericPlayerMorale(next, merged, playerId);
  if (unhappy) {
    const boost = morale <= 25 ? 34 : 26;
    score += boost;
    reasons.push('Spieler ist aktuell unzufrieden und möchte unbedingt wechseln');
  } else if (morale >= 82 && sellerTeamId && isPlayerUntouchable(next, merged, sellerTeamId, { allPlayers })) {
    score -= 12;
    reasons.push('Fühlt sich als Schlüsselspieler beim aktuellen Verein sehr wohl');
  }

  // 3. Playing time outlook at buyer club
  const buyerRoster = getTeamRosterPlayers(next, buyerTeamId, allPlayers);
  const canonicalPos = normalizeCanonicalPosition(merged.position);
  const buyerSamePos = buyerRoster
    .filter((p) => normalizeCanonicalPosition(p.position) === canonicalPos)
    .sort((a, b) => b.rating - a.rating);
  const strongerAtBuyer = buyerSamePos.filter((p) => p.rating > merged.rating).length;

  if (strongerAtBuyer === 0) {
    score += 15;
    reasons.push(`Klare Stammplatz-Perspektive auf Position ${canonicalPos}`);
  } else if (strongerAtBuyer === 1) {
    score += 5;
    reasons.push('Gute Einsatzchancen im Kampf um die Startelf');
  } else {
    score -= 14;
    reasons.push(`Starke Konkurrenz auf ${canonicalPos} — Spielzeit ungewiss`);
  }

  if (sellerTeamId && isPlayerSquadUnimportant(next, merged, sellerTeamId, allPlayers)) {
    score += 12;
    reasons.push('Aktuell wenig Einsatzzeit — offen für einen Neuanfang');
  }

  score = clamp(Math.round(score), 0, 100);

  let level = 'Skeptisch';
  let interested = false;
  if (score >= 75) {
    level = 'Begeistert';
    interested = true;
  } else if (score >= 50) {
    level = 'Interessiert';
    interested = true;
  } else if (score >= 30) {
    level = 'Skeptisch';
    interested = false;
  } else {
    level = 'Kein Interesse';
    interested = false;
  }

  const dateIso = String(currentDate || next.currentDate || now).slice(0, 10);
  const inquiry = {
    id: `inq-player-${buyerTeamId}-${playerId}-${next.transferInquiries.length + 1}`,
    type: 'player',
    buyerTeamId,
    sellerTeamId,
    playerId,
    playerName: merged.playerName,
    interested,
    level,
    score,
    reasons,
    date: dateIso,
    at: now,
  };
  next.transferInquiries.push(inquiry);

  return {
    league: next,
    inquiry,
    interested,
    level,
    score,
    reasons,
  };
}
