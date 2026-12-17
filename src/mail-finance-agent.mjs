// Mail App (Postfach), 2-Stage Player & Agent Negotiations, Static Signature Display, and FIFA 16 Finance Tab
import {
  calculatePlayerMarketValue,
  cancelCompetingNegotiationsForPlayerMutable,
  checkTransferSquadGuardrails,
  clearDepartedPlayerFromSquadMutable,
  computeOfferWaitWindow,
  creditSellerWageBudgetMutable,
  ensurePostTransferContractAndDynamics,
  evaluateCpuOfferResponse,
  evaluateTransferMarketPrice,
  executeSwapPlayerMoveMutable,
  formatDateDe,
  getAvailableTransferBudget,
  getTransferMarketPhase,
  getTransferWindowClosedError,
  isTransferWindowOpen,
  normalizeCanonicalPosition,
  pushUnifiedTransferInboxMessage,
} from './transfer-core.mjs';
import { adjustClubRelationship } from './club-relations-core.mjs';
import { renderOdometerCounter } from './react-bits-fx.mjs';
import { getPlayerContract, getPlayerScoutingReport } from './scouting-talent-core.mjs';
import { evaluateContractDemand } from './bidding-core.mjs';

const clone = (v) => structuredClone(v);
const fail = (league, error, extra = {}) => ({ ok: false, league, error, ...extra });

const MAX_MAIL_ITEMS = 80;

export function pruneMailItemsMutable(nextLeague, maxItems = MAX_MAIL_ITEMS) {
  if (!nextLeague || !Array.isArray(nextLeague.mailItems)) return;
  if (nextLeague.mailItems.length <= maxItems) return;
  const active = [];
  const resolved = [];
  for (const item of nextLeague.mailItems) {
    if (!item) continue;
    const st = String(item.status || '').toUpperCase();
    if (['PENDING', 'PENDING_RESPONSE', 'COUNTERED', 'AGENT_STAGE'].includes(st)) {
      active.push(item);
    } else {
      resolved.push(item);
    }
  }
  const keepResolvedCount = Math.max(0, maxItems - active.length);
  nextLeague.mailItems = [...active.slice(0, maxItems), ...resolved.slice(0, keepResolvedCount)];
}

function escapeHtml(value = '') {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[char]);
}

function hashStr(str = '') {
  const s = String(str);
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const AGENT_NAMES = [
  'Jorge Mendes-Silva',
  'Mino Raiola-Rossi',
  'Pini Zahavi-Stein',
  'Volker Struth-Berg',
  'Jonathan Barnett-Cole',
  'Rafaela Pimenta-Luz',
  'Fali Ramadani-Vuk',
  'Kia Joorabchian-Vane',
  'Pere Guardiola-Sol',
  'Ali Barat-Moreau',
];

const AGENT_STYLES = [
  { id: 'tough', label: 'Hartnaeckig', agency: 'Gestifute Elite', margin: 1.12, patienceDrop: 34 },
  { id: 'balanced', label: 'Ausgewogen', agency: 'Stellar Sports Group', margin: 1.04, patienceDrop: 25 },
  { id: 'loyal', label: 'Kooperativ', agency: 'ROOF International', margin: 0.98, patienceDrop: 18 },
];

export const SQUAD_ROLES = [
  { id: 'crucial', label: 'Schluesselspieler', minOvr: 86, wageMult: 1.0 },
  { id: 'important', label: 'Stammspieler', minOvr: 81, wageMult: 1.04 },
  { id: 'rotation', label: 'Rotationsspieler', minOvr: 75, wageMult: 1.1 },
  { id: 'prospect', label: 'Perspektivspieler', minOvr: 60, wageMult: 1.15 },
];

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function attachLeagueProp(leagueObj) {
  if (leagueObj && typeof leagueObj === 'object') {
    Object.defineProperty(leagueObj, 'league', {
      value: leagueObj,
      enumerable: false,
      configurable: true,
      writable: true,
    });
  }
  return leagueObj;
}

export function getPlayerAgentProfile(player, league) {
  const playerId = typeof player === 'string' ? player : player?.id || 'p-1';
  const contract = getPlayerContract(league, typeof player === 'object' && player ? player : { id: playerId });
  const pick = (league?.draft?.picks ?? []).find((p) => p.playerId === playerId);
  const rating = Number(player?.rating ?? pick?.rating ?? 80) || 80;
  const h = hashStr(`agent:${playerId}`);
  const agentName = AGENT_NAMES[h % AGENT_NAMES.length];
  const style = AGENT_STYLES[(h >>> 4) % AGENT_STYLES.length];
  const preferredRole = rating >= 86
    ? 'Schluesselspieler'
    : rating >= 81
      ? 'Stammspieler'
      : rating >= 76
        ? 'Rotationsspieler'
        : 'Perspektivspieler';

  const baseSalary = Math.max(1.2, Number((contract.salary || (contract.marketValue * 0.11) || 4.0).toFixed(1)));
  const targetSalary = Number((baseSalary * style.margin).toFixed(1));
  const targetBonus = Math.max(1.0, Number((targetSalary * 0.65).toFixed(1)));
  const targetYears = rating >= 87 ? 4 : 3;

  return {
    agentName,
    agency: style.agency,
    styleId: style.id,
    styleLabel: style.label,
    patienceDrop: style.patienceDrop,
    preferredRole,
    currentSalary: baseSalary,
    targetSalary,
    minAcceptableSalary: Number((targetSalary * 0.91).toFixed(1)),
    targetBonus,
    targetYears,
    marketValue: contract.marketValue || 25,
    yearsRemaining: contract.yearsRemaining ?? 2,
    contractUntil: contract.contractUntil || 2028,
  };
}

/**
 * Computes a club's FIFA 16 style Transfer Budget & Wage Budget state.
 */
export function getTeamFinanceSummary(league, teamId, players = []) {
  const team = (league?.teams ?? []).find((t) => t.id === teamId) || league?.teams?.[0];
  if (!team) {
    return {
      teamId: '',
      teamName: 'Verein',
      managerName: 'Manager',
      transferBudget: 150,
      committedWages: 0,
      freeWageBudget: 45,
      totalWageBudget: 45,
      totalDisposablePool: 195,
      AllocatablePool: 195,
      totalPool: 195,
      splitRatio: 77,
      rosterCount: 0,
      expiringCount: 0,
    };
  }

  const picks = (league?.draft?.picks ?? []).filter((p) => p.teamId === team.id);
  let committedWages = 0;
  let expiringCount = 0;

  for (const pick of picks) {
    const raw = (players ?? []).find((p) => p.id === pick.playerId) || {
      id: pick.playerId,
      name: pick.playerName,
      rating: pick.rating,
      position: pick.position,
    };
    const c = getPlayerContract(league, raw);
    committedWages += Number(c.salary) || 0;
    if (c.isExpiring) expiringCount += 1;
  }

  committedWages = Number(committedWages.toFixed(1));
  const transferBudget = Number(Number(team.budget ?? 150).toFixed(1));
  const freeWageBudget = Number(
    (Number.isFinite(team.freeWageBudget) ? team.freeWageBudget : Math.max(22, Math.round(transferBudget * 0.28))).toFixed(1),
  );
  const totalWageBudget = Number((committedWages + freeWageBudget).toFixed(1));
  const totalDisposablePool = Number((transferBudget + freeWageBudget).toFixed(1));
  const splitRatio = totalDisposablePool > 0
    ? Math.round((transferBudget / totalDisposablePool) * 100)
    : 75;

  return {
    teamId: team.id,
    teamName: team.name,
    managerName: team.managerName || team.name,
    transferBudget,
    committedWages,
    freeWageBudget,
    totalWageBudget,
    totalDisposablePool,
    AllocatablePool: totalDisposablePool,
    totalPool: totalDisposablePool,
    splitRatio: clamp(splitRatio, 5, 95),
    rosterCount: picks.length,
    expiringCount,
  };
}

/**
 * FIFA 16 Budget Slider adjustment: shifts disposable funds between Transfer Budget and Free Wage Budget.
 */
export function adjustTeamBudgetSplit(league, teamId, newTransferRatioPercent, players = []) {
  if (!league || !teamId) return fail(league, 'Kein gueltiges Team ausgewaehlt.');
  const next = clone(league);
  const team = (next.teams ?? []).find((t) => t.id === teamId);
  if (!team) return fail(league, 'Verein nicht gefunden.');

  const summaryBefore = getTeamFinanceSummary(next, teamId, players);
  const ratio = clamp(Number(newTransferRatioPercent) || 75, 10, 95) / 100;
  const pool = summaryBefore.totalDisposablePool;

  const nextTransferBudget = Number((pool * ratio).toFixed(1));
  const nextFreeWageBudget = Number(Math.max(2.0, pool - nextTransferBudget).toFixed(1));

  team.budget = nextTransferBudget;
  team.freeWageBudget = nextFreeWageBudget;
  team.budgetSplitRatio = Math.round(ratio * 100);

  const updatedSummary = getTeamFinanceSummary(next, teamId, players);
  return {
    league: next,
    finance: updatedSummary,
    summary: updatedSummary,
  };
}

/**
 * Marks a mail item as read when selected in the Postfach.
 */
export function markMailRead(league, mailId) {
  if (!league || !mailId) return league;
  const next = clone(league);
  for (const item of next.mailItems ?? []) {
    if (item.id === mailId) {
      item.unread = false;
      item.read = true;
    }
  }
  return next;
}

/**
 * Ensures initial Mail items exist for the active league so the Inbox is immediately rich and usable.
 */
export function ensureMailInboxInitialized(league, players = [], managerIdOrNow = '') {
  if (!league || !Array.isArray(league.teams) || !(league.draft?.picks?.length)) {
    return attachLeagueProp(league);
  }
  if (Array.isArray(league.mailItems) && league.mailItems.length > 0) {
    return attachLeagueProp(league);
  }

  const next = clone(league);
  next.mailItems = [];
  next.agentNegotiations ??= [];

  const isIsoTimestamp = String(managerIdOrNow).includes('T') && String(managerIdOrNow).includes(':');
  const now = isIsoTimestamp ? managerIdOrNow : new Date().toISOString();
  const preferredTeamId = !isIsoTimestamp && managerIdOrNow ? String(managerIdOrNow) : '';

  const humanTeams = next.teams.filter((t) => t.managerType === 'human');
  const cpuTeams = next.teams.filter((t) => t.managerType === 'cpu');
  const targetHuman = (preferredTeamId && next.teams.find((t) => t.id === preferredTeamId))
    || humanTeams[0]
    || next.teams[0];
  if (!targetHuman) return attachLeagueProp(next);

  const humanPicks = (next.draft?.picks ?? [])
    .filter((p) => p.teamId === targetHuman.id)
    .sort((a, b) => (b.rating || 80) - (a.rating || 80));

  for (let i = 0; i < Math.min(2, humanPicks.length, cpuTeams.length); i += 1) {
    const pick = humanPicks[i];
    const buyerCpu = cpuTeams[(i * 3) % cpuTeams.length];
    const mkt = calculatePlayerMarketValue({ rating: pick.rating || 82, position: pick.position || 'CM' });
    const fee = Math.max(15, Math.round(mkt * (i === 0 ? 1.05 : 0.96)));
    next.mailItems.push({
      id: `mail-init-${i + 1}-${pick.playerId}`,
      type: 'TRANSFER_OFFER',
      stage: 'CLUB_OFFER',
      senderTeamId: buyerCpu.id,
      senderTeamName: buyerCpu.name,
      senderManagerName: `${buyerCpu.name} Sportdirektion (CPU)`,
      fromTeamId: buyerCpu.id,
      fromTeamName: buyerCpu.name,
      recipientTeamId: targetHuman.id,
      recipientTeamName: targetHuman.name,
      toTeamId: targetHuman.id,
      toTeamName: targetHuman.name,
      sellerTeamId: targetHuman.id,
      sellerTeamName: targetHuman.name,
      buyerTeamId: buyerCpu.id,
      buyerTeamName: buyerCpu.name,
      playerId: pick.playerId,
      playerName: pick.playerName || pick.name,
      position: pick.position || 'CM',
      rating: pick.rating || 82,
      fee,
      marketValue: mkt,
      subject: `Offizielles Transferangebot: ${fee} Mio. € für ${pick.playerName}`,
      body: `Die Vereinsführung von ${buyerCpu.name} unterbreitet ${targetHuman.name} ein verbindliches schriftliches Angebot über ${fee} Mio. € für ${pick.playerName} (${pick.position || 'CM'} · OVR ${pick.rating || 82}). Bitte teilt uns eure Entscheidung direkt im Postfach mit.`,
      status: 'PENDING',
      unread: true,
      read: false,
      createdAt: now,
    });
  }

  return attachLeagueProp(next);
}

/**
 * Sends a written transfer offer via the Mail App (to CPU or Human manager).
 * Supports both:
 *  - sendMailTransferOffer(league, senderTeamId, { playerId, fee, message }, now)
 *  - sendMailTransferOffer(league, { fromTeamId, toTeamId, playerId, fee, note, players }, now)
 */
export function sendMailTransferOffer(league, senderOrOpts, maybeOpts = {}, now = new Date().toISOString()) {
  if (!league) return fail(league, 'Keine aktive Liga.');

  let senderTeamId = '';
  let playerId = '';
  let fee = 0;
  let message = '';
  let players = [];
  let forceDelayed = false;
  let immediate = false;
  let isSurplusOverride;
  let isStarOrWantedOverride;
  let contractYearsOverride;
  let seed = '';
  let swapPlayerId = '';
  let preAgreement = false;

  if (typeof senderOrOpts === 'object' && senderOrOpts !== null) {
    senderTeamId = senderOrOpts.fromTeamId || senderOrOpts.senderTeamId || '';
    playerId = senderOrOpts.playerId || '';
    fee = senderOrOpts.fee;
    message = senderOrOpts.note || senderOrOpts.message || '';
    players = senderOrOpts.players || [];
    forceDelayed = Boolean(senderOrOpts.forceDelayed);
    immediate = Boolean(senderOrOpts.immediate);
    isSurplusOverride = senderOrOpts.isSurplus;
    isStarOrWantedOverride = senderOrOpts.isStarOrWanted;
    contractYearsOverride = senderOrOpts.contractYearsRemaining;
    seed = String(senderOrOpts.seed || '');
    swapPlayerId = String(senderOrOpts.swapPlayerId || '').trim();
    preAgreement = Boolean(senderOrOpts.preAgreement);
    if (typeof maybeOpts === 'string') now = maybeOpts;
  } else {
    senderTeamId = String(senderOrOpts || '');
    playerId = maybeOpts?.playerId || '';
    fee = maybeOpts?.fee;
    message = maybeOpts?.message || maybeOpts?.note || '';
    players = maybeOpts?.players || [];
    forceDelayed = Boolean(maybeOpts?.forceDelayed);
    immediate = Boolean(maybeOpts?.immediate);
    isSurplusOverride = maybeOpts?.isSurplus;
    isStarOrWantedOverride = maybeOpts?.isStarOrWanted;
    contractYearsOverride = maybeOpts?.contractYearsRemaining;
    seed = String(maybeOpts?.seed || '');
    swapPlayerId = String(maybeOpts?.swapPlayerId || '').trim();
    preAgreement = Boolean(maybeOpts?.preAgreement);
  }

  if (!preAgreement && !isTransferWindowOpen(league)) {
    return fail(league, getTransferWindowClosedError(league), { windowClosed: true });
  }

  const pick = (league.draft?.picks ?? []).find((p) => p.playerId === playerId);
  if (!pick) return fail(league, 'Spieler steht bei keinem Liga-Verein unter Vertrag.');
  if (pick.teamId === senderTeamId) return fail(league, 'Dieser Spieler steht bereits in deinem eigenen Kader.');
  if (pick.onLoanFromTeamId) return fail(league, 'Für einen ausgeliehenen Spieler kann kein Direkttransfer-Angebot gesendet werden.');

  const cleanFee = Math.max(0, Math.round(Number(fee) || 0));
  if (!swapPlayerId && cleanFee < 1) {
    return fail(league, 'Bitte eine gültige Ablösesumme oder einen Tauschspieler angeben.');
  }
  const buyer = (league.teams ?? []).find((t) => t.id === senderTeamId);
  const seller = (league.teams ?? []).find((t) => t.id === pick.teamId);
  if (!buyer || !seller) return fail(league, 'Verhandlungspartner nicht gefunden.');

  const squadGuard = checkTransferSquadGuardrails(league, seller.id, buyer.id, { isSwap: Boolean(swapPlayerId) });
  if (!squadGuard.ok) {
    return fail(league, squadGuard.error);
  }

  let swapMeta = null;
  if (swapPlayerId) {
    if (swapPlayerId === playerId) return fail(league, 'Zielspieler und Tauschspieler dürfen nicht identisch sein.');
    const swapPick = (league.draft?.picks ?? []).find((p) => p.playerId === swapPlayerId);
    if (!swapPick || swapPick.teamId !== senderTeamId) {
      return fail(league, 'Der gewählte Tauschspieler steht nicht in deinem eigenen Kader.');
    }
    if (swapPick.onLoanFromTeamId) {
      return fail(league, 'Ein ausgeliehener Spieler kann nicht als Tauschspieler angeboten werden.');
    }
    const swapValueM = Math.round(calculatePlayerMarketValue({
      rating: swapPick.rating || 78,
      position: swapPick.position || 'CM',
      age: swapPick.age ?? null,
    }));
    swapMeta = {
      swapPlayerId,
      swapPlayerName: swapPick.playerName || swapPick.name || swapPlayerId,
      swapPlayerPosition: swapPick.position || 'CM',
      swapPlayerRating: Number(swapPick.rating) || 78,
      swapValueM,
    };
  }

  const availableBudget = getAvailableTransferBudget(league, buyer.id, { excludePlayerId: playerId });
  if (Number(buyer.budget ?? 150) < cleanFee || availableBudget < cleanFee) {
    return fail(league, `Dein verfügbares Transferbudget (${availableBudget} Mio. €; gesamt ${buyer.budget} Mio. €) reicht für dieses schriftliche Gebot (${cleanFee} Mio. €) nicht aus.`);
  }

  const next = clone(league);
  next.mailItems ??= [];
  const dateIso = String(next.currentDate || now || '2026-08-10').slice(0, 10);
  const phase = getTransferMarketPhase(dateIso);
  const sellerPicks = (next.draft?.picks ?? []).filter((p) => p.teamId === seller.id);
  const sellerRosterCount = sellerPicks.length;
  const canonicalPos = normalizeCanonicalPosition(pick.position || 'CM');
  const sellerPositionCount = Math.max(1, sellerPicks.filter((p) => normalizeCanonicalPosition(p.position || 'CM') === canonicalPos).length);
  const contract = getPlayerContract(next, { id: pick.playerId, name: pick.playerName, rating: pick.rating, position: pick.position });
  const contractYearsRemaining = Number.isFinite(contractYearsOverride) ? contractYearsOverride : contract.yearsRemaining;
  const isSurplus = typeof isSurplusOverride === 'boolean'
    ? isSurplusOverride
    : ((sellerPositionCount >= 4 && (pick.rating || 80) < 83) || (sellerRosterCount >= 24 && (pick.rating || 80) < 79));
  const isStarOrWanted = typeof isStarOrWantedOverride === 'boolean'
    ? isStarOrWantedOverride
    : ((pick.rating || 80) >= 85 || sellerPositionCount <= 1);

  const pricing = evaluateTransferMarketPrice({
    rating: pick.rating || 80,
    position: pick.position || 'CM',
    sellerRosterCount: Math.max(4, sellerRosterCount),
    sellerPositionCount,
    dateIso,
    contractYearsRemaining,
    isSurplus,
    isStarOrWanted,
  });
  const mkt = pricing.baseValue;
  const mailId = `mail-offer-${Date.now()}-${playerId}`;
  const blowoutThreshold = Math.round(mkt * 1.35);
  const effectiveBidValue = cleanFee + (swapMeta?.swapValueM || 0);
  const swapSuffix = swapMeta ? ` + Tauschspieler ${swapMeta.swapPlayerName} (~${swapMeta.swapValueM} Mio. €)` : '';

  // If seller is CPU:
  // - Outside Deadline Day (regular window): normal offers enter 1-3 matchdays (7-21 calendar days) 'pending_response' wait, secret by default!
  //   (Massive blowout/release-clause bids >= 1.35x market value without forceDelayed resolve immediately.)
  // - On Deadline Day: immediate response (within hours), low AI patience (max 1-2 rounds), Panik-Kauf / Notverkauf pricing!
  if (seller.managerType === 'cpu') {
    const useMultiWeekWait = !phase.isDeadlineDay && !immediate && (forceDelayed || effectiveBidValue < blowoutThreshold);

    if (useMultiWeekWait) {
      const waitInfo = computeOfferWaitWindow(`${seed || mailId}|${playerId}|${cleanFee}`, dateIso);
      const mailItem = {
        id: mailId,
        type: 'TRANSFER_OFFER',
        stage: 'CLUB_OFFER',
        senderTeamId: buyer.id,
        senderTeamName: buyer.name,
        senderManagerName: buyer.managerName || buyer.name,
        fromTeamId: buyer.id,
        fromTeamName: buyer.name,
        recipientTeamId: seller.id,
        recipientTeamName: seller.name,
        toTeamId: seller.id,
        toTeamName: seller.name,
        sellerTeamId: seller.id,
        sellerTeamName: seller.name,
        buyerTeamId: buyer.id,
        buyerTeamName: buyer.name,
        playerId: pick.playerId,
        playerName: pick.playerName || pick.name,
        position: pick.position || 'CM',
        rating: pick.rating || 80,
        fee: cleanFee,
        ...(swapMeta || {}),
        marketValue: mkt,
        askingPrice: pricing.adjustedValue,
        priceRegime: pricing.regime,
        priceRegimeLabel: pricing.regimeLabel,
        contractYearsRemaining,
        isSurplus,
        isStarOrWanted,
        status: 'pending_response',
        submittedDate: dateIso,
        respondAfterDate: waitInfo.respondAfterDate,
        waitDays: waitInfo.waitDays,
        waitMatchdays: waitInfo.waitMatchdays,
        isLeaked: false,
        leakedAt: null,
        patienceRemaining: phase.patienceMax,
        maxPatience: phase.patienceMax,
        negotiationRound: 1,
        rushCount: 0,
        note: message || '',
        subject: `Angebot eingereicht (${cleanFee} Mio. €${swapMeta ? ` + ${swapMeta.swapPlayerName}` : ''}): ${pick.playerName} · Antwort erwartet am ${formatDateDe(waitInfo.respondAfterDate)}`,
        body: message
          ? `${buyer.name} hat ${cleanFee} Mio. €${swapSuffix} für ${pick.playerName} an ${seller.name} übermittelt ("${message}"). Reguläres Fenster: Prüfung dauert ${waitInfo.waitMatchdays} Spieltag(e) (Antwort erwartet am ${formatDateDe(waitInfo.respondAfterDate)}). Status: Streng geheim.`
          : `${buyer.name} hat ein offizielles schriftliches Gebot über ${cleanFee} Mio. €${swapSuffix} für ${pick.playerName} (${pick.position || 'CM'} · OVR ${pick.rating || 80}) an ${seller.name} übermittelt. Reguläres Fenster: Antwort nach ${waitInfo.waitMatchdays} Spieltag(en) am ${formatDateDe(waitInfo.respondAfterDate)}. Verhandlung aktuell geheim.`,
        unread: false,
        read: true,
        createdAt: now,
      };
      next.mailItems.unshift(mailItem);
      pruneMailItemsMutable(next);
      if (buyer.managerType === 'human') {
        pushUnifiedTransferInboxMessage(next, {
          id: `inbox-mail-${mailItem.id}-pending_response`,
          category: 'TRANSFER',
          recipientTeamId: buyer.id,
          senderTeamId: seller.id,
          senderName: seller.name,
          title: mailItem.subject,
          body: mailItem.body,
          mailItemId: mailItem.id,
          negotiationId: mailItem.id,
          isRead: true,
          read: true,
          actions: ['OPEN_NEGOTIATIONS'],
          metadata: { mailItemId: mailItem.id, negotiationId: mailItem.id, playerId: pick.playerId, playerName: mailItem.playerName, fee: cleanFee, sellerTeamId: seller.id, buyerTeamId: buyer.id, status: 'pending_response' },
          createdAt: now,
        });
      }
      return {
        league: next,
        mailItem,
        decision: 'pending_response',
        respondAfterDate: waitInfo.respondAfterDate,
        waitDays: waitInfo.waitDays,
        waitMatchdays: waitInfo.waitMatchdays,
        isLeaked: false,
        patienceRemaining: phase.patienceMax,
        maxPatience: phase.patienceMax,
        priceRegime: pricing.regime,
        phase,
      };
    }

    const cpuEval = evaluateCpuOfferResponse({
      playerRating: pick.rating || 80,
      position: pick.position || 'CM',
      fee: effectiveBidValue,
      sellerRosterCount: Math.max(4, sellerRosterCount),
      sellerPositionCount,
      offerRound: phase.isDeadlineDay ? 1 : 2,
      requireMultiRound: false,
      dateIso: phase.isDeadlineDay ? dateIso : '',
      contractYearsRemaining,
      isSurplus,
      isStarOrWanted,
      patienceRemaining: phase.patienceMax,
    });

    if (cpuEval.decision === 'accept' || (!phase.isDeadlineDay && effectiveBidValue >= mkt)) {
      const agreedFee = cleanFee;
      const agentSession = createAgentNegotiationSession(next, {
        buyerTeamId: buyer.id,
        sellerTeamId: seller.id,
        playerId: pick.playerId,
        agreedFee,
        swapPlayerId: swapMeta?.swapPlayerId || '',
        swapPlayerName: swapMeta?.swapPlayerName || '',
        swapValueM: swapMeta?.swapValueM || 0,
        mode: 'TRANSFER',
        mailId,
        players,
        now,
      });
      next.agentNegotiations ??= [];
      if (!next.agentNegotiations.some((s) => s.id === agentSession.id)) {
        next.agentNegotiations.unshift(agentSession);
      }

      const mailItem = {
        id: mailId,
        type: 'AGENT_READY',
        stage: 'AGENT_NEGOTIATION',
        senderTeamId: seller.id,
        senderTeamName: seller.name,
        senderManagerName: `${seller.name} Vorstand (CPU)`,
        fromTeamId: seller.id,
        fromTeamName: seller.name,
        recipientTeamId: buyer.id,
        recipientTeamName: buyer.name,
        toTeamId: buyer.id,
        toTeamName: buyer.name,
        sellerTeamId: seller.id,
        sellerTeamName: seller.name,
        buyerTeamId: buyer.id,
        buyerTeamName: buyer.name,
        playerId: pick.playerId,
        playerName: pick.playerName || pick.name,
        position: pick.position || 'CM',
        rating: pick.rating || 80,
        fee: agreedFee,
        agreedFee,
        ...(swapMeta || {}),
        marketValue: mkt,
        askingPrice: pricing.adjustedValue,
        priceRegime: pricing.regime,
        priceRegimeLabel: pricing.regimeLabel,
        isDeadlineDay: phase.isDeadlineDay,
        isLeaked: phase.isDeadlineDay,
        leakedAt: phase.isDeadlineDay ? now : null,
        patienceRemaining: cpuEval.patienceRemaining ?? phase.patienceMax,
        maxPatience: phase.patienceMax,
        submittedDate: dateIso,
        respondAfterDate: dateIso,
        waitDays: 0,
        waitMatchdays: 0,
        rushCount: 0,
        agentSessionId: agentSession.id,
        subject: `Ablöse akzeptiert (${agreedFee} Mio. €${swapMeta ? ` + ${swapMeta.swapPlayerName}` : ''}): ${pick.playerName} bereit für Agenten-Verhandlung`,
        body: phase.isDeadlineDay
          ? `DEADLINE DAY SOFORT-ANTWORT: ${seller.name} akzeptiert euer Gebot über ${agreedFee} Mio. €${swapSuffix} (${pricing.regimeLabel}) für ${pick.playerName}. Stufe 2 sofort freigeschaltet: Verhandle jetzt schnell mit Berater ${agentSession.agentName}!`
          : `${seller.name} akzeptiert euer schriftliches Angebot über ${agreedFee} Mio. €${swapSuffix} für ${pick.playerName}. Stufe 2 ist jetzt freigeschaltet: Verhandle mit Berater ${agentSession.agentName} über Gehalt, Laufzeit und Vertragsunterschrift.`,
        status: 'AGENT_STAGE',
        unread: true,
        read: false,
        createdAt: now,
      };
      next.mailItems.unshift(mailItem);
      pruneMailItemsMutable(next);
      if (buyer.managerType === 'human') {
        pushUnifiedTransferInboxMessage(next, {
          id: `inbox-mail-${mailItem.id}-AGENT_STAGE`,
          category: 'TRANSFER',
          recipientTeamId: buyer.id,
          senderTeamId: seller.id,
          senderName: seller.name,
          title: mailItem.subject,
          body: mailItem.body,
          mailItemId: mailItem.id,
          negotiationId: agentSession.id,
          actions: ['OPEN_NEGOTIATIONS'],
          metadata: { mailItemId: mailItem.id, negotiationId: agentSession.id, agentSessionId: agentSession.id, playerId: pick.playerId, playerName: mailItem.playerName, fee: agreedFee, sellerTeamId: seller.id, buyerTeamId: buyer.id, status: 'AGENT_STAGE' },
          createdAt: now,
        });
      }
      return {
        league: next,
        mailItem,
        cpuReplyMail: mailItem,
        decision: 'accepted_to_agent',
        agentSession,
        stage2Session: agentSession,
        priceRegime: pricing.regime,
        phase,
      };
    }

    if (cpuEval.decision === 'decline') {
      const mailItem = {
        id: mailId,
        type: 'TRANSFER_OFFER',
        stage: 'CLUB_OFFER',
        senderTeamId: seller.id,
        senderTeamName: seller.name,
        senderManagerName: `${seller.name} Vorstand (CPU)`,
        fromTeamId: seller.id,
        fromTeamName: seller.name,
        recipientTeamId: buyer.id,
        recipientTeamName: buyer.name,
        toTeamId: buyer.id,
        toTeamName: buyer.name,
        sellerTeamId: seller.id,
        sellerTeamName: seller.name,
        buyerTeamId: buyer.id,
        buyerTeamName: buyer.name,
        playerId: pick.playerId,
        playerName: pick.playerName || pick.name,
        position: pick.position || 'CM',
        rating: pick.rating || 80,
        fee: cleanFee,
        ...(swapMeta || {}),
        marketValue: mkt,
        askingPrice: pricing.adjustedValue,
        priceRegime: pricing.regime,
        priceRegimeLabel: pricing.regimeLabel,
        isDeadlineDay: phase.isDeadlineDay,
        isLeaked: phase.isDeadlineDay,
        leakedAt: phase.isDeadlineDay ? now : null,
        patienceRemaining: 0,
        maxPatience: phase.patienceMax,
        submittedDate: dateIso,
        respondAfterDate: dateIso,
        waitDays: 0,
        waitMatchdays: 0,
        rushCount: 0,
        subject: `Sofort abgelehnt (${seller.name}): ${pick.playerName}`,
        body: `${seller.name} lehnt euer Gebot (${cleanFee} Mio. €${swapSuffix} · Forderung ca. ${pricing.adjustedValue} Mio. € / ${pricing.regimeLabel}) sofort ab: ${cpuEval.reason || 'Kein Interesse.'}`,
        status: 'DECLINED',
        unread: true,
        read: false,
        createdAt: now,
        resolvedAt: now,
      };
      next.mailItems.unshift(mailItem);
      pruneMailItemsMutable(next);
      if (buyer.managerType === 'human') {
        pushUnifiedTransferInboxMessage(next, {
          id: `inbox-mail-${mailItem.id}-DECLINED`,
          category: 'TRANSFER',
          recipientTeamId: buyer.id,
          senderTeamId: seller.id,
          senderName: seller.name,
          title: mailItem.subject,
          body: mailItem.body,
          mailItemId: mailItem.id,
          negotiationId: mailItem.id,
          resolved: true,
          status: 'DECLINED',
          actions: [],
          metadata: { mailItemId: mailItem.id, negotiationId: mailItem.id, playerId: pick.playerId, playerName: mailItem.playerName, fee: cleanFee, sellerTeamId: seller.id, buyerTeamId: buyer.id, status: 'DECLINED' },
          createdAt: now,
        });
      }
      return {
        league: next,
        mailItem,
        cpuReplyMail: mailItem,
        decision: 'declined',
        walkedAway: true,
        reason: cpuEval.reason,
        askingPrice: pricing.adjustedValue,
        priceRegime: pricing.regime,
        patienceRemaining: 0,
        maxPatience: phase.patienceMax,
        phase,
      };
    }

    const counterFee = Math.max(cleanFee + 2, Math.max(1, (cpuEval.counterFee || Math.round(pricing.adjustedValue * 1.05)) - (swapMeta?.swapValueM || 0)));
    const mailItem = {
      id: mailId,
      type: 'COUNTER_OFFER',
      stage: 'CLUB_OFFER',
      senderTeamId: seller.id,
      senderTeamName: seller.name,
      senderManagerName: `${seller.name} Sportdirektion (CPU)`,
      fromTeamId: seller.id,
      fromTeamName: seller.name,
      recipientTeamId: buyer.id,
      recipientTeamName: buyer.name,
      toTeamId: buyer.id,
      toTeamName: buyer.name,
      sellerTeamId: seller.id,
      sellerTeamName: seller.name,
      buyerTeamId: buyer.id,
      buyerTeamName: buyer.name,
      playerId: pick.playerId,
      playerName: pick.playerName || pick.name,
      position: pick.position || 'CM',
      rating: pick.rating || 80,
      fee: counterFee,
      previousFee: cleanFee,
      ...(swapMeta || {}),
      marketValue: mkt,
      askingPrice: pricing.adjustedValue,
      priceRegime: pricing.regime,
      priceRegimeLabel: pricing.regimeLabel,
      isDeadlineDay: phase.isDeadlineDay,
      isLeaked: phase.isDeadlineDay,
      leakedAt: phase.isDeadlineDay ? now : null,
      patienceRemaining: cpuEval.patienceRemaining ?? Math.max(1, phase.patienceMax - 1),
      maxPatience: phase.patienceMax,
      negotiationRound: 2,
      submittedDate: dateIso,
      respondAfterDate: dateIso,
      waitDays: 0,
      waitMatchdays: 0,
      rushCount: 0,
      subject: phase.isDeadlineDay
        ? `DEADLINE DAY Gegenangebot (${seller.name}): ${counterFee} Mio. € für ${pick.playerName}`
        : `Gegenangebot von ${seller.name}: ${counterFee} Mio. € für ${pick.playerName}`,
      body: phase.isDeadlineDay
        ? `DEADLINE DAY EILANTWORT: ${seller.name} fordert ${counterFee} Mio. €${swapSuffix} (${pricing.regimeLabel}) für ${pick.playerName}. Geduld extrem gering (${cpuEval.patienceRemaining ?? 1}/${phase.patienceMax}) — ein zu niedriges Gegengebot lässt den Deal sofort platzen!`
        : `${seller.name} hat euer schriftliches Gebot von ${cleanFee} Mio. €${swapSuffix} geprüft und fordert ${counterFee} Mio. € als fixe Ablösesumme für ${pick.playerName}. Bei Annahme startet sofort die Vertragsverhandlung mit dem Spielerberater.`,
      status: 'PENDING',
      unread: true,
      read: false,
      createdAt: now,
    };
    next.mailItems.unshift(mailItem);
    pruneMailItemsMutable(next);
    if (buyer.managerType === 'human') {
      pushUnifiedTransferInboxMessage(next, {
        id: `inbox-mail-${mailItem.id}-COUNTER`,
        category: 'TRANSFER',
        recipientTeamId: buyer.id,
        senderTeamId: seller.id,
        senderName: seller.name,
        title: mailItem.subject,
        body: mailItem.body,
        mailItemId: mailItem.id,
        negotiationId: mailItem.id,
        actions: ['OPEN_NEGOTIATIONS'],
        metadata: { mailItemId: mailItem.id, negotiationId: mailItem.id, playerId: pick.playerId, playerName: mailItem.playerName, fee: counterFee, sellerTeamId: seller.id, buyerTeamId: buyer.id, status: 'COUNTER_OFFER' },
        createdAt: now,
      });
    }
    return {
      league: next,
      mailItem,
      cpuReplyMail: mailItem,
      decision: 'counter',
      counterFee,
      patienceRemaining: mailItem.patienceRemaining,
      maxPatience: mailItem.maxPatience,
      priceRegime: pricing.regime,
      phase,
    };
  }

  // Human-to-Human written mail offer
  const waitInfo = computeOfferWaitWindow(`${seed || mailId}|${playerId}|${cleanFee}`, dateIso);
  const mailItem = {
    id: mailId,
    type: 'TRANSFER_OFFER',
    stage: 'CLUB_OFFER',
    senderTeamId: buyer.id,
    senderTeamName: buyer.name,
    senderManagerName: buyer.managerName || buyer.name,
    fromTeamId: buyer.id,
    fromTeamName: buyer.name,
    recipientTeamId: seller.id,
    recipientTeamName: seller.name,
    toTeamId: seller.id,
    toTeamName: seller.name,
    sellerTeamId: seller.id,
    sellerTeamName: seller.name,
    buyerTeamId: buyer.id,
    buyerTeamName: buyer.name,
    playerId: pick.playerId,
    playerName: pick.playerName || pick.name,
    position: pick.position || 'CM',
    rating: pick.rating || 80,
    fee: cleanFee,
    ...(swapMeta || {}),
    marketValue: mkt,
    askingPrice: pricing.adjustedValue,
    priceRegime: pricing.regime,
    priceRegimeLabel: pricing.regimeLabel,
    isDeadlineDay: phase.isDeadlineDay,
    isLeaked: phase.isDeadlineDay,
    leakedAt: phase.isDeadlineDay ? now : null,
    patienceRemaining: phase.patienceMax,
    maxPatience: phase.patienceMax,
    submittedDate: dateIso,
    respondAfterDate: waitInfo.respondAfterDate,
    waitDays: waitInfo.waitDays,
    waitMatchdays: waitInfo.waitMatchdays,
    rushCount: 0,
    subject: `Schriftliches Angebot von ${buyer.name}: ${cleanFee} Mio. €${swapMeta ? ` + ${swapMeta.swapPlayerName}` : ''} für ${pick.playerName}`,
    body: message
      ? `${buyer.managerName || buyer.name} (${buyer.name}) bietet ${cleanFee} Mio. €${swapSuffix} für ${pick.playerName}: "${message}"`
      : `${buyer.managerName || buyer.name} (${buyer.name}) hat ein offizielles schriftliches Transferangebot über ${cleanFee} Mio. €${swapSuffix} für ${pick.playerName} (${pick.position || 'CM'} · OVR ${pick.rating || 80}) eingereicht.`,
    status: 'PENDING',
    unread: true,
    read: false,
    createdAt: now,
  };
  next.mailItems.unshift(mailItem);
  pruneMailItemsMutable(next);
  if (seller.managerType === 'human') {
    pushUnifiedTransferInboxMessage(next, {
      id: `inbox-mail-${mailItem.id}-PENDING`,
      category: 'TRANSFER',
      recipientTeamId: seller.id,
      senderTeamId: buyer.id,
      senderName: `${buyer.name} (${buyer.managerName || buyer.name})`,
      title: mailItem.subject,
      body: mailItem.body,
      mailItemId: mailItem.id,
      negotiationId: mailItem.id,
      actions: ['OPEN_NEGOTIATIONS'],
      metadata: { mailItemId: mailItem.id, negotiationId: mailItem.id, playerId: pick.playerId, playerName: mailItem.playerName, fee: cleanFee, sellerTeamId: seller.id, buyerTeamId: buyer.id, status: 'PENDING' },
      createdAt: now,
    });
  }
  return { league: next, mailItem, decision: 'sent_to_human', phase };
}

/**
 * Responds to a Mail Transfer Offer (accept, counter, or decline).
 */
export function respondToMailOffer(league, mailId, actorTeamId, { decision, counterFee = 0, players = [] } = {}, now = new Date().toISOString()) {
  if (!league) return fail(league, 'Keine aktive Liga.');
  const next = clone(league);
  next.mailItems ??= [];
  next.agentNegotiations ??= [];
  const item = next.mailItems.find((m) => m.id === mailId);
  if (!item) return fail(league, 'Nachricht im Postfach nicht gefunden.');

  if (actorTeamId && actorTeamId !== item.buyerTeamId && actorTeamId !== item.sellerTeamId) {
    return fail(league, 'Du bist an dieser Transferverhandlung nicht beteiligt.');
  }

  const currentStatusUpper = String(item.status || 'PENDING').toUpperCase();
  if (['COMPLETED', 'DECLINED', 'OUTBID', 'EXPIRED', 'HIJACKED', 'ESCALATED_F2F', 'AGENT_STAGE'].includes(currentStatusUpper)) {
    return fail(league, 'Diese Transferverhandlung ist bereits abgeschlossen oder befindet sich schon in der nächsten Phase.');
  }

  item.unread = false;
  item.read = true;

  if (decision === 'decline') {
    item.status = 'DECLINED';
    item.resolvedAt = now;
    const otherId = actorTeamId === item.sellerTeamId ? item.buyerTeamId : item.sellerTeamId;
    const otherClub = (next.teams ?? []).find((t) => t.id === otherId);
    if (otherClub?.managerType === 'human') {
      pushUnifiedTransferInboxMessage(next, {
        id: `inbox-mail-${item.id}-DECLINED`,
        category: 'TRANSFER',
        recipientTeamId: otherId,
        senderTeamId: actorTeamId,
        senderName: (next.teams ?? []).find((t) => t.id === actorTeamId)?.name || 'Verein',
        title: `Angebot abgelehnt: ${item.playerName}`,
        body: `Das Transferangebot (${item.fee} Mio. EUR) für ${item.playerName} wurde abgelehnt.`,
        mailItemId: item.id,
        negotiationId: item.id,
        resolved: true,
        status: 'DECLINED',
        actions: [],
        metadata: { mailItemId: item.id, negotiationId: item.id, playerId: item.playerId, playerName: item.playerName, fee: item.fee, status: 'DECLINED' },
        createdAt: now,
      });
    }
    return { league: next, mailItem: item, decision: 'declined' };
  }

  if (decision === 'counter') {
    const newFee = Math.max(1, Math.round(Number(counterFee) || item.fee + 5));
    const otherTeamId = actorTeamId === item.sellerTeamId ? item.buyerTeamId : item.sellerTeamId;
    const otherTeam = (next.teams ?? []).find((t) => t.id === otherTeamId);
    const actorTeam = (next.teams ?? []).find((t) => t.id === actorTeamId);
    if (actorTeamId === item.buyerTeamId && actorTeam) {
      const availBudget = getAvailableTransferBudget(next, actorTeam.id, { excludeDealId: item.id, excludePlayerId: item.playerId });
      if (Number(actorTeam.budget ?? 150) < newFee || availBudget < newFee) {
        return fail(league, `Dein verfügbares Transferbudget (${availBudget} Mio. €) reicht für dieses Gegenangebot (${newFee} Mio. €) nicht aus.`);
      }
    }
    const dateIso = String(next.currentDate || now || '2026-08-10').slice(0, 10);
    const phase = getTransferMarketPhase(dateIso);

    if (otherTeam?.managerType === 'cpu') {
      const isHumanBuying = actorTeamId === item.buyerTeamId;
      const round = (Number(item.negotiationRound) || 1) + 1;
      const maxPatience = Number.isFinite(item.maxPatience) ? item.maxPatience : phase.patienceMax;
      const curPatience = Number.isFinite(item.patienceRemaining) ? item.patienceRemaining : maxPatience;
      if (isHumanBuying) {
        const sellerPicks = (next.draft?.picks ?? []).filter((p) => p.teamId === item.sellerTeamId);
        const cpuEval = evaluateCpuOfferResponse({
          playerRating: item.rating || 82,
          position: item.position || 'CM',
          fee: newFee,
          sellerRosterCount: Math.max(4, sellerPicks.length),
          offerRound: round,
          dateIso,
          contractYearsRemaining: item.contractYearsRemaining ?? null,
          isSurplus: Boolean(item.isSurplus),
          isStarOrWanted: Boolean(item.isStarOrWanted),
          patienceRemaining: curPatience,
        });
        item.negotiationRound = round;
        item.maxPatience = cpuEval.maxPatience ?? maxPatience;
        item.patienceRemaining = cpuEval.patienceRemaining ?? Math.max(0, curPatience - 1);
        if (cpuEval.decision === 'accept') {
          item.fee = newFee;
          // Fall through to accept at countered fee
        } else if (cpuEval.decision === 'decline') {
          item.status = 'DECLINED';
          item.patienceRemaining = 0;
          item.resolvedAt = now;
          item.body += ` — Update: ${otherTeam.name} bricht nach deinem Gegengebot (${newFee} Mio. €) ab: ${cpuEval.reason || 'Geduld erschöpft.'}`;
          return { league: next, mailItem: item, decision: 'cpu_declined_counter', walkedAway: true, patienceRemaining: 0 };
        } else {
          // Constructive CPU counteroffer
          item.previousFee = newFee;
          item.fee = cpuEval.counterFee;
          item.status = 'PENDING';
          item.type = 'COUNTER_OFFER';
          item.subject = `Gegenangebot von ${otherTeam.name} (Runde ${round}): ${cpuEval.counterFee} Mio. € für ${item.playerName}`;
          item.body = `${otherTeam.name} geht konstruktiv auf euer Angebot (${newFee} Mio. €) ein und fordert nun ${cpuEval.counterFee} Mio. € (${cpuEval.stageLabel || ''}).`;
          item.unread = true;
          item.read = false;
          return {
            league: next,
            mailItem: item,
            decision: 'counter_sent',
            counterFee: cpuEval.counterFee,
            patienceRemaining: item.patienceRemaining,
            maxPatience: item.maxPatience,
          };
        }
      } else {
        const mkt = item.marketValue || calculatePlayerMarketValue({ rating: item.rating || 82, position: item.position || 'CM' });
        const maxAcceptMult = phase.isDeadlineDay ? 1.32 : 1.18;
        if (newFee <= Math.round(mkt * maxAcceptMult)) {
          item.fee = newFee;
          // Fall through to accept at countered fee
        } else {
          item.status = 'DECLINED';
          item.patienceRemaining = 0;
          item.body += ` — Update: ${otherTeam.name} hat die Gegenforderung von ${newFee} Mio. € als zu hoch abgelehnt.`;
          return { league: next, mailItem: item, decision: 'cpu_declined_counter', walkedAway: true };
        }
      }
    } else {
      item.previousFee = item.fee;
      item.fee = newFee;
      item.senderTeamId = actorTeamId;
      item.senderTeamName = actorTeam?.name || '';
      item.senderManagerName = actorTeam?.managerName || actorTeam?.name || '';
      item.fromTeamId = actorTeamId;
      item.fromTeamName = actorTeam?.name || '';
      item.recipientTeamId = otherTeamId;
      item.recipientTeamName = otherTeam?.name || '';
      item.toTeamId = otherTeamId;
      item.toTeamName = otherTeam?.name || '';
      item.subject = `Gegenangebot (${newFee} Mio. €): ${item.playerName}`;
      item.body = `${actorTeam?.name || 'Verein'} sendet im Postfach ein Gegenangebot über ${newFee} Mio. € für ${item.playerName}.`;
      item.status = 'PENDING';
      item.unread = true;
      item.read = false;
      if (otherTeam?.managerType === 'human') {
        pushUnifiedTransferInboxMessage(next, {
          id: `inbox-mail-${item.id}-H2H-COUNTER-${newFee}`,
          category: 'TRANSFER',
          recipientTeamId: otherTeamId,
          senderTeamId: actorTeamId,
          senderName: actorTeam?.name || 'Verein',
          title: item.subject,
          body: item.body,
          mailItemId: item.id,
          negotiationId: item.id,
          actions: ['OPEN_NEGOTIATIONS'],
          metadata: { mailItemId: item.id, negotiationId: item.id, playerId: item.playerId, playerName: item.playerName, fee: newFee, sellerTeamId: item.sellerTeamId, buyerTeamId: item.buyerTeamId, status: 'COUNTER_OFFER' },
          createdAt: now,
        });
      }
      return { league: next, mailItem: item, decision: 'counter_sent' };
    }
  }

  // Decision === 'accept' (Stage 1 Club Fee Agreed!)
  if (decision === 'accept') {
    const recId = item.recipientTeamId || item.toTeamId;
    const sndId = item.senderTeamId || item.fromTeamId;
    if (actorTeamId && recId && sndId && actorTeamId === sndId && actorTeamId !== recId) {
      return fail(league, 'Du kannst dein eigenes offenes Angebot nicht selbst annehmen — warte auf die Antwort der Gegenseite.');
    }
    if (!item.preAgreement && !isTransferWindowOpen(next)) {
      return fail(league, getTransferWindowClosedError(next), { windowClosed: true });
    }
  }
  const seller = (next.teams ?? []).find((t) => t.id === item.sellerTeamId);
  const buyer = (next.teams ?? []).find((t) => t.id === item.buyerTeamId);
  const pick = (next.draft?.picks ?? []).find((p) => p.playerId === item.playerId && p.teamId === item.sellerTeamId);
  if (!seller || !buyer || !pick) {
    item.status = 'EXPIRED';
    return fail(league, 'Spieler gehört nicht mehr dem abgebenden Verein.');
  }
  if (pick.onLoanFromTeamId) {
    return fail(league, 'Ein ausgeliehener Spieler kann nicht direkt verkauft werden.');
  }
  const buyerAvail = getAvailableTransferBudget(next, buyer.id, { excludeDealId: item.id, excludePlayerId: item.playerId });
  if (Number.isFinite(buyer.budget) && (buyer.budget < Number(item.fee || 0) || buyerAvail < Number(item.fee || 0))) {
    return fail(league, `Das verfügbare Transferbudget von ${buyer.name} (${buyerAvail} Mio. €) reicht für die vereinbarte Ablöse (${item.fee} Mio. €) nicht mehr aus.`);
  }
  const squadGuard = checkTransferSquadGuardrails(next, seller.id, buyer.id, { isSwap: Boolean(item.swapPlayerId) });
  if (!squadGuard.ok) {
    return fail(league, squadGuard.error);
  }

  // If the BUYER is a human manager, Stage 2 (Agent Negotiation + Drawn Signature) is unlocked!
  if (buyer.managerType === 'human') {
    const agentSession = createAgentNegotiationSession(next, {
      buyerTeamId: buyer.id,
      sellerTeamId: seller.id,
      playerId: pick.playerId,
      agreedFee: item.fee,
      swapPlayerId: item.swapPlayerId || '',
      swapPlayerName: item.swapPlayerName || '',
      swapValueM: item.swapValueM || 0,
      mode: 'TRANSFER',
      mailId: item.id,
      players,
      now,
    });
    if (!next.agentNegotiations.some((s) => s.id === agentSession.id)) {
      next.agentNegotiations.unshift(agentSession);
    }
    item.status = 'AGENT_STAGE';
    item.stage = 'AGENT_NEGOTIATION';
    item.agreedFee = item.fee;
    item.agentSessionId = agentSession.id;
    item.subject = `Stufe 1 perfekt (${item.fee} Mio. €) — Jetzt mit Agent von ${item.playerName} verhandeln`;
    item.body = `Die Vereine ${seller.name} und ${buyer.name} haben sich auf ${item.fee} Mio. € Ablöse geeinigt. Führe jetzt Stufe 2 (Gehalt, Laufzeit & Unterschrift) mit Berater ${agentSession.agentName} durch!`;
    pushUnifiedTransferInboxMessage(next, {
      id: `inbox-mail-${item.id}-AGENT_STAGE`,
      category: 'TRANSFER',
      recipientTeamId: buyer.id,
      senderTeamId: seller.id,
      senderName: seller.name,
      title: item.subject,
      body: item.body,
      mailItemId: item.id,
      negotiationId: agentSession.id,
      actions: ['OPEN_NEGOTIATIONS'],
      metadata: { mailItemId: item.id, negotiationId: agentSession.id, agentSessionId: agentSession.id, playerId: item.playerId, playerName: item.playerName, fee: item.fee, sellerTeamId: seller.id, buyerTeamId: buyer.id, status: 'AGENT_STAGE' },
      createdAt: now,
    });
    return {
      league: next,
      mailItem: item,
      decision: 'stage2_agent_ready',
      stage2Ready: true,
      agentSession,
    };
  }

  // If the BUYER is a CPU club and the SELLER is human, unlock signature pad session to sign the release!
  const agentSession = createAgentNegotiationSession(next, {
    buyerTeamId: buyer.id,
    sellerTeamId: seller.id,
    playerId: pick.playerId,
    agreedFee: item.fee,
    swapPlayerId: item.swapPlayerId || '',
    swapPlayerName: item.swapPlayerName || '',
    swapValueM: item.swapValueM || 0,
    mode: 'CPU_BUY_RELEASE',
    mailId: item.id,
    players,
    now,
  });
  agentSession.status = 'AWAITING_SIGNATURE';
  if (!next.agentNegotiations.some((s) => s.id === agentSession.id)) {
    next.agentNegotiations.unshift(agentSession);
  }
  item.status = 'AGENT_STAGE';
  item.stage = 'AWAITING_SIGNATURE';
  item.agreedFee = item.fee;
  item.agentSessionId = agentSession.id;
  return {
    league: next,
    mailItem: item,
    decision: 'awaiting_seller_signature',
    stage2Ready: true,
    agentSession,
  };
}

/**
 * Creates a Stage 2 Player & Agent Negotiation Session (for a new transfer or a contract extension).
 * Returns a session object that ALSO carries non-enumerable .league and .session references so both
 * direct callers (`const s = createAgentNegotiationSession(...)`) and `{ league, session }` callers work!
 */
export function createAgentNegotiationSession(league, {
  buyerTeamId,
  sellerTeamId,
  playerId,
  agreedFee = 0,
  swapPlayerId = '',
  swapPlayerName = '',
  swapValueM = 0,
  mode = 'TRANSFER',
  mailId = '',
  players = [],
  now = new Date().toISOString(),
} = {}) {
  if (!league) return fail(league, 'Keine aktive Liga.');
  const normalizedMode = String(mode || 'TRANSFER').toUpperCase() === 'EXTENSION'
    ? 'EXTENSION'
    : String(mode || 'TRANSFER').toUpperCase() === 'CPU_BUY_RELEASE'
      ? 'CPU_BUY_RELEASE'
      : 'TRANSFER';

  const pick = (league?.draft?.picks ?? []).find((p) => p.playerId === playerId);
  const fromPool = (players ?? []).find((p) => p.id === playerId);
  const rawPlayer = {
    id: playerId,
    name: pick?.playerName || pick?.name || fromPool?.name || 'Spieler',
    position: pick?.position || fromPool?.position || 'CM',
    rating: Number(pick?.rating ?? fromPool?.rating) || 82,
  };
  const agent = getPlayerAgentProfile(rawPlayer, league);
  const buyer = (league?.teams ?? []).find((t) => t.id === buyerTeamId);
  const seller = (league?.teams ?? []).find((t) => t.id === sellerTeamId);

  const session = {
    id: `agent-neg-${Date.now()}-${playerId}`,
    mode: normalizedMode,
    mailId,
    playerId,
    playerName: rawPlayer.name,
    position: rawPlayer.position,
    rating: rawPlayer.rating,
    buyerTeamId,
    buyerTeamName: buyer?.name || '',
    sellerTeamId,
    sellerTeamName: seller?.name || '',
    agreedFee: Number(agreedFee) || 0,
    ...(swapPlayerId ? { swapPlayerId, swapPlayerName, swapValueM: Number(swapValueM) || 0 } : {}),
    agent,
    agentName: agent.agentName,
    agentStyle: agent.styleLabel,
    patience: 100,
    patienceDrop: agent.patienceDrop,
    demandedSalary: agent.targetSalary,
    minAcceptableSalary: agent.minAcceptableSalary,
    demandedYears: agent.targetYears,
    demandedBonus: agent.targetBonus,
    demandedRole: agent.preferredRole,
    offeredSalary: agent.targetSalary,
    offeredYears: agent.targetYears,
    offeredBonus: agent.targetBonus,
    offeredRole: agent.preferredRole,
    status: normalizedMode === 'CPU_BUY_RELEASE' ? 'AWAITING_SIGNATURE' : 'NEGOTIATING',
    agentFeedback: normalizedMode === 'CPU_BUY_RELEASE'
      ? `Verkauf an ${buyer?.name || 'CPU-Verein'} (${Number(agreedFee) || 0} Mio. EUR Abloese): Zeichne unten deine rechtskraeftige Unterschrift auf das Freigabe-Dokument.`
      : `Berater ${agent.agentName} (${agent.styleLabel} · ${agent.agency}): „Mein Klient ${rawPlayer.name} stellt sich ${agent.targetSalary} Mio. EUR Jahresgehalt, ${agent.targetYears} Jahre Laufzeit, ${agent.targetBonus} Mio. EUR Handgeld und die Rolle als ${agent.preferredRole} vor.“`,
    createdAt: now,
  };

  const next = clone(league);
  next.agentNegotiations ??= [];
  next.agentNegotiations.unshift(clone(session));

  Object.defineProperty(session, 'league', {
    value: next,
    enumerable: false,
    configurable: true,
  });
  Object.defineProperty(session, 'session', {
    value: session,
    enumerable: false,
    configurable: true,
  });

  return session;
}

/**
 * Evaluates a manager's contract proposal to the player's agent in Stage 2.
 */
export function submitAgentContractOffer(league, sessionId, {
  salary,
  years,
  signingBonus,
  squadRole,
  role,
  players = [],
} = {}, now = new Date().toISOString()) {
  if (!league) return fail(league, 'Keine aktive Liga.');
  const next = clone(league);
  next.agentNegotiations ??= [];
  const session = next.agentNegotiations.find((s) => s.id === sessionId);
  if (!session) return fail(league, 'Agenten-Verhandlung nicht gefunden.');
  if (session.status === 'WALKED_AWAY') return fail(league, 'Der Spielerberater hat die Verhandlungen bereits abgebrochen.');

  session.agent ??= getPlayerAgentProfile({ id: session.playerId, rating: session.rating, position: session.position }, next);

  const offeredSalary = Number(Number(salary || session.demandedSalary).toFixed(1));
  const offeredYears = clamp(Number(years) || 3, 1, 5);
  const offeredBonus = Number(Number(signingBonus ?? session.demandedBonus).toFixed(1));
  const offeredRole = String(squadRole || role || session.demandedRole || 'Stammspieler');

  const isExtension = String(session.mode).toUpperCase() === 'EXTENSION';
  const finance = getTeamFinanceSummary(next, session.buyerTeamId, players);
  const totalCashNeeded = (!isExtension ? (Number(session.agreedFee) || 0) : 0) + offeredBonus;
  if (finance.transferBudget < totalCashNeeded) {
    return fail(
      league,
      `Transferbudget (${finance.transferBudget} Mio. EUR) reicht nicht fuer Abloese + Handgeld (${totalCashNeeded.toFixed(1)} Mio. EUR). Verschiebe im Finanzen-Tab Budget mit dem FIFA 16 Regler!`,
    );
  }

  const netAdditionalWage = isExtension
    ? Math.max(0, offeredSalary - (getPlayerContract(next, { id: session.playerId, rating: session.rating })?.salary || 0))
    : offeredSalary;

  if (finance.freeWageBudget < netAdditionalWage) {
    return fail(
      league,
      `Freies Gehaltsbudget (${finance.freeWageBudget} Mio. EUR/J.) reicht nicht fuer dieses Gehalt (${offeredSalary} Mio. EUR/J.). Erhoehe das Gehaltsbudget ueber den FIFA 16 Regler im Finanzen-Tab!`,
    );
  }

  session.offeredSalary = offeredSalary;
  session.offeredYears = offeredYears;
  session.offeredBonus = offeredBonus;
  session.offeredRole = offeredRole;

  const demandEval = evaluateContractDemand(
    next,
    {
      id: session.playerId,
      name: session.playerName,
      position: session.position,
      rating: session.rating,
    },
    {
      salary: offeredSalary,
      signingBonus: offeredBonus,
      years: offeredYears,
      promisedRole: offeredRole,
    },
    session.buyerTeamId,
  );
  session.demandMood = demandEval.mood;
  session.demandMoodLabel = demandEval.moodLabel;
  session.demandScore = demandEval.score;
  session.demandMinThreshold = demandEval.minThreshold;
  session.trophyPrestigeBonus = demandEval.trophyPrestigeBonus;

  const bonusCompensation = (offeredBonus - session.demandedBonus) * 0.22;
  const effectiveSalary = offeredSalary + bonusCompensation;

  if (effectiveSalary >= session.minAcceptableSalary) {
    session.status = 'AWAITING_SIGNATURE';
    const prestigeCue = demandEval.trophyPrestigeBonus > 0
      ? ` (+${demandEval.trophyPrestigeBonus} Trophäen-Prestige)`
      : '';
    session.agentFeedback = `Berater ${session.agentName} [${demandEval.moodLabel}${prestigeCue}]: „Wir sind uns einig! ${session.playerName} akzeptiert ${offeredSalary} Mio. EUR/Jahr fuer ${offeredYears} Jahre (${offeredRole}). Zeichne jetzt deine Unterschrift unter den Vertrag!“`;
    session.updatedAt = now;
    return {
      league: next,
      session,
      accepted: true,
      decision: 'accept',
      mood: demandEval.mood,
      demand: demandEval,
    };
  }

  session.patience = Math.max(0, session.patience - (session.patienceDrop || 25));
  if (session.patience <= 0) {
    session.status = 'WALKED_AWAY';
    session.agentFeedback = `Berater ${session.agentName} [${demandEval.moodLabel}] bricht das Gespraech ab: „Dieses Gehaltsangebot liegt zu weit unter dem Marktwert meines Klienten!“`;
    return {
      league: next,
      session,
      accepted: false,
      walkedAway: true,
      decision: 'walk_away',
      mood: demandEval.mood,
      demand: demandEval,
    };
  }

  const nextCounterSalary = Number(Math.max(session.minAcceptableSalary, (session.demandedSalary + offeredSalary) / 2).toFixed(1));
  session.demandedSalary = nextCounterSalary;
  session.agentFeedback = `Berater ${session.agentName} [${demandEval.moodLabel} · Geduld ${session.patience}%]: „Zu niedrig! Komm uns auf mindestens ${nextCounterSalary} Mio. EUR/Jahr (oder mehr Handgeld) entgegen.“`;
  session.updatedAt = now;
  return {
    league: next,
    session,
    accepted: false,
    counterSalary: nextCounterSalary,
    decision: 'counter',
    mood: demandEval.mood,
    demand: demandEval,
  };
}

/**
 * Finalizes Stage 2 with the manager's static drawn signature!
 * Supports both:
 *  - finalizeAgentDealWithSignature(league, sessionId, managerTeamId, { svgPath, strokes, now })
 *  - finalizeAgentDealWithSignature(league, sessionId, { svgPath, strokes, signerName, players, now })
 */
export function finalizeAgentDealWithSignature(league, sessionId, managerTeamIdOrOpts, maybeOpts = {}) {
  if (!league) return fail(league, 'Keine aktive Liga.');

  let managerTeamId = '';
  let opts = maybeOpts || {};
  if (typeof managerTeamIdOrOpts === 'object' && managerTeamIdOrOpts !== null) {
    opts = managerTeamIdOrOpts;
    managerTeamId = opts.managerTeamId || '';
  } else {
    managerTeamId = String(managerTeamIdOrOpts || '');
  }

  const svgPath = opts.svgPath || '';
  const strokes = opts.strokes || [];
  const now = opts.now || new Date().toISOString();

  if (!svgPath || !String(svgPath).trim()) {
    return fail(league, 'Bitte zeichne zuerst deine Unterschrift auf das Unterschriften-Pad.');
  }

  const next = clone(league);
  next.agentNegotiations ??= [];
  const session = next.agentNegotiations.find((s) => s.id === sessionId);
  if (!session) return fail(league, 'Verhandlungssitzung nicht gefunden.');
  const sessionStatusUpper = String(session.status || '').toUpperCase();
  if (sessionStatusUpper === 'COMPLETED' || sessionStatusUpper === 'SIGNED') {
    return fail(league, 'Dieser Vertrag wurde bereits rechtskräftig unterzeichnet.');
  }
  if (sessionStatusUpper === 'WALKED_AWAY' || sessionStatusUpper === 'OUTBID') {
    return fail(league, 'Diese Berater-Verhandlung ist nicht mehr aktiv.');
  }

  const currentYear = Number(String(next.currentDate || '2026-08-01').slice(0, 4)) || 2026;
  const contractUntil = currentYear + (Number(session.offeredYears) || 3);
  const buyer = (next.teams ?? []).find((t) => t.id === session.buyerTeamId);
  const seller = (next.teams ?? []).find((t) => t.id === session.sellerTeamId);
  const signerTeam = (next.teams ?? []).find((t) => t.id === managerTeamId) || buyer || seller;
  const signerName = opts.signerName || signerTeam?.managerName || signerTeam?.name || 'Manager';

  if (String(session.mode).toUpperCase() === 'EXTENSION') {
    if (!buyer) return fail(league, 'Team nicht gefunden.');
    const extBonus = Number((session.offeredBonus || 0).toFixed(1));
    const currentBudget = Number(buyer.budget ?? 150);
    if (currentBudget < extBonus) {
      return fail(league, 'Nicht genug Transferbudget für diesen Abschluss.');
    }
    const prevSalary = Number(getPlayerContract(next, { id: session.playerId, rating: session.rating })?.salary || 0);
    const wageDelta = Math.max(0, Number(session.offeredSalary || 0) - prevSalary);
    const financeBefore = getTeamFinanceSummary(next, buyer.id, opts.players || []);
    buyer.budget = Number((currentBudget - extBonus).toFixed(1));
    buyer.freeWageBudget = Number(Math.max(0, financeBefore.freeWageBudget - wageDelta).toFixed(1));
    next.contracts ??= {};
    next.contracts[session.playerId] = {
      playerId: session.playerId,
      teamId: buyer.id,
      teamName: buyer.name,
      salary: session.offeredSalary,
      contractYears: session.offeredYears,
      yearsRemaining: session.offeredYears,
      contractUntil,
      squadRole: session.offeredRole,
      agentName: session.agentName,
      releaseClause: Math.round(session.offeredSalary * 12),
      signatureSvgPath: svgPath,
      signedByManager: signerName,
      extendedAt: now,
    };
    session.status = 'COMPLETED';
    session.mode = 'extension';
    session.signatureSvgPath = svgPath;

    const renewalTransfer = {
      callId: session.id,
      playerId: session.playerId,
      playerName: session.playerName,
      position: session.position,
      rating: session.rating,
      sellerTeamId: buyer.id,
      sellerTeamName: buyer.name,
      buyerTeamId: buyer.id,
      buyerTeamName: buyer.name,
      fee: session.offeredBonus || 0,
      salary: session.offeredSalary,
      contractYears: session.offeredYears,
      squadRole: session.offeredRole,
      agentName: session.agentName,
      isContractExtension: true,
      reason: `Vertragsverlängerung bis ${contractUntil} (${session.offeredSalary} Mio. EUR/J. · ${session.offeredRole})`,
      signedAt: now,
      signatureSvgPath: svgPath,
      signatures: [
        {
          managerTeamId: buyer.id,
          managerName: signerName,
          svgPath,
          pathData: svgPath,
          strokes,
          signedAt: now,
        },
      ],
      at: now,
    };
    next.transfers ??= [];
    next.transfers.push(renewalTransfer);
    return { ok: true, league: next, transfer: renewalTransfer, session };
  }

  // Mode: 'TRANSFER' or 'CPU_BUY_RELEASE' — enforce open transfer window!
  if (!isTransferWindowOpen(next)) {
    return fail(league, getTransferWindowClosedError(next), { windowClosed: true });
  }

  const pick = (next.draft?.picks ?? []).find((p) => p.playerId === session.playerId);
  if (!pick || !buyer || !seller) {
    return fail(league, 'Transfer konnte nicht abgeschlossen werden (Spieler oder Team nicht mehr verfügbar).');
  }
  if (pick.teamId !== seller.id) {
    return fail(league, 'Der Spieler gehört nicht mehr dem abgebenden Verein.');
  }
  if (pick.onLoanFromTeamId) {
    return fail(league, 'Ein ausgeliehener Spieler kann nicht direkt verkauft werden.');
  }

  const isTransferMode = String(session.mode).toUpperCase() === 'TRANSFER';
  const totalBuyerCost = Number((session.agreedFee + (isTransferMode ? (session.offeredBonus || 0) : 0)).toFixed(1));
  const currentBuyerBudget = Number(buyer.budget ?? 150);
  const availBuyerBudget = getAvailableTransferBudget(next, buyer.id, {
    excludeDealId: session.mailId || '',
    excludePlayerId: session.playerId,
  });
  if (currentBuyerBudget < totalBuyerCost || availBuyerBudget < totalBuyerCost) {
    return fail(league, `Nicht genug verfügbares Transferbudget für diesen Abschluss (${totalBuyerCost.toFixed(1)} Mio. EUR benötigt; verfügbar: ${availBuyerBudget.toFixed(1)} Mio. EUR).`);
  }

  const isSwap = Boolean(session.swapPlayerId);
  const squadGuard = checkTransferSquadGuardrails(next, seller.id, buyer.id, { isSwap });
  if (!squadGuard.ok) {
    return fail(league, squadGuard.error);
  }

  let swapResult = null;
  if (isSwap) {
    const swapPick = (next.draft?.picks ?? []).find((p) => p.playerId === session.swapPlayerId);
    if (!swapPick || swapPick.teamId !== buyer.id) {
      return fail(league, 'Der vereinbarte Tauschspieler steht nicht mehr im Kader des Käufers.');
    }
    if (swapPick.onLoanFromTeamId) {
      return fail(league, 'Ein ausgeliehener Spieler kann nicht als Tauschspieler transferiert werden.');
    }
  }

  const financeBefore = getTeamFinanceSummary(next, buyer.id, opts.players || []);
  creditSellerWageBudgetMutable(next, seller.id, pick.playerId, 100);
  buyer.budget = Number(Math.max(0, currentBuyerBudget - totalBuyerCost).toFixed(1));
  buyer.freeWageBudget = Number(Math.max(0, financeBefore.freeWageBudget - (Number(session.offeredSalary) || 0)).toFixed(1));
  seller.budget = Number((Number(seller.budget ?? 150) + session.agreedFee).toFixed(1));

  pick.previousTeamId = seller.id;
  pick.teamId = buyer.id;
  pick.teamName = buyer.name;
  pick.managerName = buyer.managerName || buyer.name;
  clearDepartedPlayerFromSquadMutable(next, seller.id, pick.playerId);

  if (isSwap) {
    swapResult = executeSwapPlayerMoveMutable(next, {
      swapPlayerId: session.swapPlayerId,
      fromTeamId: buyer.id,
      toTeamId: seller.id,
      now,
    });
    if (!swapResult.ok) {
      return fail(league, swapResult.error);
    }
  }

  ensurePostTransferContractAndDynamics(next, {
    playerId: session.playerId,
    buyerTeamId: buyer.id,
    fee: session.agreedFee + (swapResult?.swapValueM || 0),
    salary: session.offeredSalary,
    contractYears: session.offeredYears,
    squadRole: session.offeredRole,
    releaseClause: Math.round(Math.max(session.agreedFee * 1.35, (Number(session.offeredSalary) || 4) * 11)),
    now,
    morale: 82,
    deductWageBudget: false, // Already deducted exact agreed salary above
  });
  next.contracts[session.playerId] = {
    ...next.contracts[session.playerId],
    contractUntil,
    agentName: session.agentName,
    signatureSvgPath: svgPath,
    signedByManager: signerName,
    signedAt: now,
  };

  const dateIso = String(next.currentDate || now).slice(0, 10);
  const relRes = adjustClubRelationship(next, buyer.id, seller.id, 3, 'Transfer per Vertrag abgeschlossen', {
    now,
    currentDate: dateIso,
  });
  next.clubRelationships = relRes.league.clubRelationships;

  session.status = 'COMPLETED';
  session.signatureSvgPath = svgPath;

  for (const m of next.mailItems ?? []) {
    if (m.agentSessionId === session.id || m.id === session.mailId) {
      m.status = 'COMPLETED';
      m.stage = 'COMPLETED';
      m.signatureSvgPath = svgPath;
      m.resolvedAt = now;
    }
  }

  const swapText = swapResult ? ` + Tauschspieler ${swapResult.swapPlayerName}` : '';
  const transferRecord = {
    callId: session.id,
    channel: 'mail_agent',
    playerId: session.playerId,
    playerName: session.playerName,
    position: session.position,
    rating: session.rating,
    sellerTeamId: seller.id,
    sellerTeamName: seller.name,
    buyerTeamId: buyer.id,
    buyerTeamName: buyer.name,
    fee: session.agreedFee,
    ...(swapResult ? {
      isSwap: true,
      swapPlayerId: session.swapPlayerId,
      swapPlayerName: swapResult.swapPlayerName,
      swapValueM: swapResult.swapValueM,
    } : {}),
    salary: session.offeredSalary,
    contractYears: session.offeredYears,
    signingBonus: session.offeredBonus,
    squadRole: session.offeredRole,
    agentName: session.agentName,
    reason: `Vertrag bis ${contractUntil} (${session.offeredSalary} Mio. EUR/J. · ${session.offeredRole})${swapText}`,
    signedAt: now,
    signatureSvgPath: svgPath,
    signatures: [
      {
        managerTeamId: signerTeam?.id || buyer.id,
        managerName: signerName,
        svgPath,
        pathData: svgPath,
        strokes,
        signedAt: now,
      },
    ],
    at: now,
  };

  next.transfers ??= [];
  next.transfers.push(transferRecord);

  next.news ??= [];
  next.news.unshift({
    id: `news-agent-${session.id}`,
    date: dateIso,
    category: 'transfer',
    headline: `Deal perfekt: ${session.playerName} wechselt für ${Number(session.agreedFee).toFixed(1)} Mio. EUR${swapText} zu ${buyer.name}`,
    body: `${buyer.name} und ${seller.name} haben den Transfer von ${session.playerName} finalisiert (Vertrag bis ${contractUntil}, ${session.offeredSalary} Mio. EUR/J.).`,
    at: now,
  });

  if (buyer.managerType === 'human') {
    pushUnifiedTransferInboxMessage(next, {
      id: `inbox-agent-done-buyer-${session.id}`,
      category: 'TRANSFER',
      recipientTeamId: buyer.id,
      senderTeamId: seller.id,
      senderName: seller.name,
      title: `Transfer abgeschlossen: ${session.playerName} unterschreibt bei ${buyer.name}`,
      body: `${session.playerName} wechselt für ${Number(session.agreedFee).toFixed(1)} Mio. EUR${swapText} von ${seller.name} zu ${buyer.name} (${session.offeredSalary} Mio. EUR/J., bis ${contractUntil}). Vereinsbeziehung +3.`,
      mailItemId: session.mailId || '',
      negotiationId: session.id,
      resolved: true,
      status: 'COMPLETED',
      actions: [],
      metadata: { mailItemId: session.mailId || '', negotiationId: session.id, playerId: session.playerId, playerName: session.playerName, buyerTeamId: buyer.id, sellerTeamId: seller.id, fee: session.agreedFee },
      createdAt: now,
    });
  }
  if (seller.managerType === 'human') {
    pushUnifiedTransferInboxMessage(next, {
      id: `inbox-agent-done-seller-${session.id}`,
      category: 'TRANSFER',
      recipientTeamId: seller.id,
      senderTeamId: buyer.id,
      senderName: buyer.name,
      title: `Verkauf abgeschlossen: ${session.playerName} wechselt zu ${buyer.name}`,
      body: `${buyer.name} hat ${session.playerName} für ${Number(session.agreedFee).toFixed(1)} Mio. EUR${swapText} verpflichtet. Vereinsbeziehung +3.`,
      mailItemId: session.mailId || '',
      negotiationId: session.id,
      resolved: true,
      status: 'COMPLETED',
      actions: [],
      metadata: { mailItemId: session.mailId || '', negotiationId: session.id, playerId: session.playerId, playerName: session.playerName, buyerTeamId: buyer.id, sellerTeamId: seller.id, fee: session.agreedFee },
      createdAt: now,
    });
  }

  cancelCompetingNegotiationsForPlayerMutable(next, session.playerId, buyer.id, {
    now,
    winningChannel: 'mail_agent',
    winningId: session.id,
  });

  return { ok: true, league: next, transfer: transferRecord, session };
}

/**
 * Renders a static drawn signature box (Zero stroke replay animation — directly visible to all managers).
 * Supports both `renderStaticSignatureCard(transfer, league)` and `renderStaticSignatureCard(svgPath, signerLabel, clubLabel)`.
 */
export function renderStaticSignatureCard(signatureOrTransfer, signerOrLeague = 'Manager', clubLabel = '') {
  let pathStr = '';
  let signerName = typeof signerOrLeague === 'string' ? signerOrLeague : 'Manager';
  let clubName = clubLabel;

  if (typeof signatureOrTransfer === 'string') {
    pathStr = signatureOrTransfer;
  } else if (signatureOrTransfer && typeof signatureOrTransfer === 'object') {
    const firstSig = Array.isArray(signatureOrTransfer.signatures) ? signatureOrTransfer.signatures[0] : null;
    pathStr = signatureOrTransfer.signatureSvgPath
      || signatureOrTransfer.svgPath
      || signatureOrTransfer.pathData
      || firstSig?.svgPath
      || firstSig?.pathData
      || '';
    signerName = firstSig?.managerName
      || signatureOrTransfer.signedByManager
      || signatureOrTransfer.buyerTeamName
      || signerName;
    clubName = clubName
      || (signatureOrTransfer.sellerTeamName && signatureOrTransfer.buyerTeamName
        ? `${signatureOrTransfer.sellerTeamName} -> ${signatureOrTransfer.buyerTeamName}`
        : signatureOrTransfer.buyerTeamName || '');
  }

  if (!pathStr) {
    return `
      <div class="sl-static-sig-card is-unsigned">
        <div class="sl-static-sig-head">
          <span class="sl-static-sig-kicker">UNTERSCHRIFT AUSSTEHEND</span>
          <span class="sl-done-stamp-badge">OFFEN</span>
        </div>
        <div class="sl-static-sig-meta">
          <strong>${escapeHtml(signerName)}</strong>
          ${clubName ? `<span>${escapeHtml(clubName)}</span>` : ''}
        </div>
      </div>
    `;
  }
  return `
    <div class="sl-static-sig-card is-signed">
      <div class="sl-static-sig-head">
        <span class="sl-static-sig-kicker">ORIGINAL-UNTERSCHRIFT (STATISCH GESPEICHERT)</span>
        <span class="sl-done-stamp-badge">DONE</span>
      </div>
      <div class="sl-static-sig-viewport">
        <svg class="sl-static-sig-svg" viewBox="0 0 180 54" aria-label="Gezeichnete Vertragsunterschrift von ${escapeHtml(signerName)}">
          <path d="${escapeHtml(pathStr)}" fill="none" stroke="#e2c07c" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </div>
      <div class="sl-static-sig-meta">
        <strong>${escapeHtml(signerName)}</strong>
        ${clubName ? `<span>${escapeHtml(clubName)}</span>` : ''}
      </div>
    </div>
  `;
}

function clubMonogram(name = '') {
  const words = String(name || 'FC').trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0] || ''}${words[1][0] || ''}`.toUpperCase();
  }
  return String(words[0] || 'FC').slice(0, 2).toUpperCase();
}

/**
 * Renders the Mail App (Postfach) view for both Command Center and TransferHub.
 */
export function renderMailInboxView({
  league,
  players = [],
  activeManagerTeamId = '',
  selectedMailId = '',
  mailFilter = 'all',
  composeTargetTeamId = '',
  preselectedTargetTeamId = '',
  composePlayerId = '',
  preselectedPlayerId = '',
  embeddedInTransferHub = false,
} = {}) {
  if (!league) return '';
  const managerId = activeManagerTeamId || league.teams?.[0]?.id || '';
  const myTeam = (league.teams ?? []).find((t) => t.id === managerId) || league.teams?.[0];
  const finance = getTeamFinanceSummary(league, managerId, players);

  const allMails = (league.mailItems ?? []).filter((m) => {
    const recId = m.recipientTeamId || m.toTeamId;
    const sndId = m.senderTeamId || m.fromTeamId;
    return recId === managerId || sndId === managerId || m.buyerTeamId === managerId || m.sellerTeamId === managerId;
  });

  const openOffersCount = allMails.filter((m) => {
    const st = String(m.status || 'PENDING').toUpperCase();
    return st === 'PENDING' || st === 'PENDING_RESPONSE';
  }).length;
  const stage2ReadyCount = allMails.filter((m) => {
    const st = String(m.status || 'PENDING').toUpperCase();
    return st === 'AGENT_STAGE' || m.stage === 'AGENT_NEGOTIATION';
  }).length;
  const completedCount = allMails.filter((m) => String(m.status || '').toUpperCase() === 'COMPLETED').length;

  const filteredMails = allMails.filter((m) => {
    const st = String(m.status || 'PENDING').toUpperCase();
    if (mailFilter === 'Action' || mailFilter === 'offers') return st === 'PENDING' || st === 'PENDING_RESPONSE' || st === 'AGENT_STAGE';
    if (mailFilter === 'agent') return m.stage === 'AGENT_NEGOTIATION' || st === 'AGENT_STAGE';
    if (mailFilter === 'completed') return st === 'COMPLETED';
    return true;
  });

  const marketPhase = getTransferMarketPhase(league.currentDate || '');

  const activeMail = filteredMails.find((m) => m.id === selectedMailId) || filteredMails[0] || null;
  const unreadCount = allMails.filter((m) => (m.unread || !m.read) && (m.recipientTeamId || m.toTeamId) === managerId).length;

  const rivalTeams = (league.teams ?? []).filter((t) => t.id !== managerId);
  const desiredTargetId = composeTargetTeamId || preselectedTargetTeamId;
  const selectedTargetClubId = desiredTargetId && rivalTeams.some((t) => t.id === desiredTargetId)
    ? desiredTargetId
    : (rivalTeams[0]?.id || '');
  const selectedTargetClub = rivalTeams.find((t) => t.id === selectedTargetClubId) || rivalTeams[0] || null;

  const targetClubPicks = (league.draft?.picks ?? [])
    .filter((p) => p.teamId === selectedTargetClubId && !p.onLoanFromTeamId)
    .sort((a, b) => {
      const repA = getPlayerScoutingReport(league, managerId, { id: a.playerId, name: a.playerName, position: a.position, rating: a.rating });
      const repB = getPlayerScoutingReport(league, managerId, { id: b.playerId, name: b.playerName, position: b.position, rating: b.rating });
      if (repA.isFullyScouted !== repB.isFullyScouted) return repA.isFullyScouted ? -1 : 1;
      if (repA.isFullyScouted) return (Number(b.rating) || 80) - (Number(a.rating) || 80);
      return String(a.playerName || '').localeCompare(String(b.playerName || ''));
    });

  const desiredPlayerId = composePlayerId || preselectedPlayerId;
  const selectedComposePick = targetClubPicks.find((p) => p.playerId === desiredPlayerId) || targetClubPicks[0] || null;
  const selectedComposeRep = selectedComposePick
    ? getPlayerScoutingReport(league, managerId, {
        id: selectedComposePick.playerId,
        name: selectedComposePick.playerName,
        position: selectedComposePick.position,
        rating: selectedComposePick.rating,
      })
    : null;
  const suggestedFee = selectedComposePick
    ? (selectedComposeRep?.isFullyScouted
      ? calculatePlayerMarketValue({ rating: selectedComposePick.rating || 80, position: selectedComposePick.position || 'CM' })
      : 25)
    : 30;
  const composeAgentPreview = selectedComposePick && selectedComposeRep?.isFullyScouted
    ? getPlayerAgentProfile({ id: selectedComposePick.playerId, rating: selectedComposePick.rating, position: selectedComposePick.position }, league)
    : null;

  const mailListHtml = filteredMails.map((m) => {
    const isSelected = activeMail && activeMail.id === m.id;
    const st = String(m.status || 'PENDING').toUpperCase();
    const isUnread = Boolean(m.unread || m.read === false);
    const senderLabel = m.senderTeamName || m.fromTeamName || 'Liga-Verein';
    const monogram = clubMonogram(senderLabel);
    const isIncomingToMe = (m.recipientTeamId || m.toTeamId) === managerId;
    const directionLabel = isIncomingToMe ? 'Eingehend' : 'Gesendet';

    const stateClass = st === 'AGENT_STAGE'
      ? 'is-stage2'
      : st === 'COMPLETED'
        ? 'is-completed'
        : st === 'DECLINED' || st === 'HIJACKED'
          ? 'is-declined'
          : st === 'PENDING_RESPONSE'
            ? 'is-waiting'
            : 'is-pending';
    const stateText = st === 'AGENT_STAGE'
      ? 'Stufe 2 · Agent bereit'
      : st === 'COMPLETED'
        ? 'Vollzug · DONE'
        : st === 'HIJACKED'
          ? 'Gehijackt'
          : st === 'DECLINED'
            ? 'Abgelehnt'
            : st === 'PENDING_RESPONSE'
              ? `Wartet · ${m.respondAfterDate ? formatDateDe(m.respondAfterDate) : '1–3 ST'}`
              : 'Stufe 1 · Offen';

    const mailPlayerRep = getPlayerScoutingReport(league, managerId, {
      id: m.playerId,
      name: m.playerName,
      position: m.position,
      rating: m.rating,
    });
    const mailOvrDisplay = mailPlayerRep.isFullyScouted || m.sellerTeamId === managerId || st === 'COMPLETED'
      ? String(Number(m.rating) || 80)
      : mailPlayerRep.displayedOvr;
    const mkt = Number(m.marketValue || calculatePlayerMarketValue({ rating: m.rating || 80, position: m.position || 'CM' }));
    const mktDisplay = mailPlayerRep.isFullyScouted || m.sellerTeamId === managerId || st === 'COMPLETED'
      ? `MW ~${mkt.toLocaleString('de-DE')} Mio. €`
      : 'MW unbekannt';

    return `
      <button type="button" class="sl-mail-item ${isSelected ? 'is-selected is-active' : ''} ${isUnread ? 'is-unread' : ''} ${stateClass}" data-action="select-mail-item" data-mail-id="${escapeHtml(m.id)}">
        <div class="sl-mail-item-row">
          <div class="sl-mail-avatar ${isUnread ? 'has-unread' : ''}" aria-hidden="true">
            <span>${escapeHtml(monogram)}</span>
          </div>
          <div class="sl-mail-item-content">
            <div class="sl-mail-item-top">
              <span class="sl-mail-sender">${escapeHtml(senderLabel)} · <i>${directionLabel}</i></span>
              <span class="sl-mail-state-label ${stateClass}">${stateText}</span>
            </div>
            <div class="sl-mail-subject-row">
              <strong class="sl-mail-subject">${escapeHtml(m.playerName)}</strong>
              <span class="sl-mail-ovr-inline">${escapeHtml(m.position || 'CM')} · OVR ${escapeHtml(mailOvrDisplay)}</span>
            </div>
            <div class="sl-mail-preview">
              <span class="sl-mail-fee-inline">${Number(m.fee).toLocaleString('de-DE')} Mio. €</span>
              <span aria-hidden="true">·</span>
              <span>${escapeHtml(mktDisplay)}</span>
              <span aria-hidden="true">·</span>
              <span class="sl-mail-route-inline">${escapeHtml(m.sellerTeamName)} → ${escapeHtml(m.buyerTeamName)}</span>
            </div>
          </div>
        </div>
      </button>
    `;
  }).join('');

  let detailHtml = `
    <div class="sl-mail-empty-reader">
      <div class="sl-mail-empty-monogram">SL</div>
      <h3>Kein Transfer-Schreiben ausgewählt</h3>
      <p>Wähle links eine Nachricht aus dem Posteingang oder verfasse oben ein neues schriftliches Transferangebot an einen der 29 anderen Vereine.</p>
    </div>
  `;

  if (activeMail) {
    const st = String(activeMail.status || 'PENDING').toUpperCase();
    const recId = activeMail.recipientTeamId || activeMail.toTeamId;
    const isWaitingResponse = st === 'PENDING_RESPONSE';
    const isMyDecision = st === 'PENDING' && recId === managerId;
    const isAgentStage = st === 'AGENT_STAGE';
    const isCompleted = st === 'COMPLETED';
    const isDeclined = st === 'DECLINED' || st === 'HIJACKED';
    const mailMaxPatience = Number.isFinite(activeMail.maxPatience) ? activeMail.maxPatience : marketPhase.patienceMax;
    const mailPatience = Number.isFinite(activeMail.patienceRemaining) ? activeMail.patienceRemaining : mailMaxPatience;
    const mailIsLeaked = Boolean(activeMail.isLeaked);
    const mailRespondLabel = activeMail.respondAfterDate ? formatDateDe(activeMail.respondAfterDate) : '';
    const agentProfile = getPlayerAgentProfile({ id: activeMail.playerId, rating: activeMail.rating, position: activeMail.position }, league);
    const playerContract = getPlayerContract(league, { id: activeMail.playerId, name: activeMail.playerName, rating: activeMail.rating, position: activeMail.position });
    const senderDisplay = activeMail.senderManagerName || activeMail.senderName || activeMail.senderTeamName || activeMail.fromTeamName || 'Verein';
    const recipientDisplay = activeMail.recipientTeamName || activeMail.toTeamName || myTeam?.name || 'Verein';
    const counterpartyTeamId = activeMail.sellerTeamId === managerId ? activeMail.buyerTeamId : activeMail.sellerTeamId;
    const activeMailRep = getPlayerScoutingReport(league, managerId, {
      id: activeMail.playerId,
      name: activeMail.playerName,
      position: activeMail.position,
      rating: activeMail.rating,
    });
    const activePlayerKnown = activeMailRep.isFullyScouted || activeMail.sellerTeamId === managerId || isCompleted;
    const activeOvrDisplay = activePlayerKnown ? String(Number(activeMail.rating) || 80) : activeMailRep.displayedOvr;
    const mktVal = Number(activeMail.marketValue || calculatePlayerMarketValue({ rating: activeMail.rating || 80, position: activeMail.position || 'CM' })) || 25;
    const feeVal = Number(activeMail.fee) || mktVal;
    const diffPct = Math.round(((feeVal - mktVal) / Math.max(1, mktVal)) * 100);
    const diffLabel = diffPct > 0
      ? `+${diffPct}% über Marktwert`
      : diffPct < 0
        ? `${diffPct}% unter Marktwert`
        : 'Exakt auf Marktwert';
    const wageFitsBudget = agentProfile.targetSalary <= finance.freeWageBudget;

    const step1State = isAgentStage || isCompleted ? 'is-done' : isDeclined ? 'is-declined' : 'is-current';
    const step2State = isCompleted ? 'is-done' : isAgentStage ? 'is-current' : 'is-upcoming';
    const step3State = isCompleted ? 'is-done' : 'is-upcoming';

    detailHtml = `
      <div class="sl-mail-detail-card">
        <div class="sl-mail-pipeline" aria-label="2-Stufen Transfer-Fortschritt">
          <div class="sl-mail-pipe-step ${step1State}">
            <span class="sl-mail-pipe-index">01</span>
            <div class="sl-mail-pipe-copy">
              <strong>Stufe 1 · Vereins-Ablöse</strong>
              <small>${isAgentStage || isCompleted ? `Geeinigt auf ${feeVal.toLocaleString('de-DE')} Mio. €` : isDeclined ? 'Verhandlung beendet' : `Gebot: ${feeVal.toLocaleString('de-DE')} Mio. €`}</small>
            </div>
          </div>
          <div class="sl-mail-pipe-step ${step2State}">
            <span class="sl-mail-pipe-index">02</span>
            <div class="sl-mail-pipe-copy">
              <strong>Stufe 2 · Berater &amp; Gehalt</strong>
              <small>${isCompleted ? 'Vertrag ausgehandelt' : isAgentStage ? `Bereit: ${escapeHtml(agentProfile.agentName)}` : `Wartet auf Stufe 1`}</small>
            </div>
          </div>
          <div class="sl-mail-pipe-step ${step3State}">
            <span class="sl-mail-pipe-index">03</span>
            <div class="sl-mail-pipe-copy">
              <strong>Stufe 3 · Unterschrift &amp; Vollzug</strong>
              <small>${isCompleted ? 'Rechtskräftig unterzeichnet' : 'Signatur-Pad nach Einigung'}</small>
            </div>
          </div>
        </div>

        <div class="sl-mail-detail-head">
          <div class="sl-mail-letterhead-left">
            <div class="sl-mail-letter-crest" aria-hidden="true">${escapeHtml(clubMonogram(activeMail.senderTeamName || senderDisplay))}</div>
            <div>
              <span class="eyebrow">OFFIZIELLES TRANSFER-SCHREIBEN · ${escapeHtml(isCompleted ? 'VERTRAG UNTERZEICHNET' : isAgentStage ? 'STUFE 2 FREIGESCHALTET' : 'STUFE 1 VEREINSVERHANDLUNG')}</span>
              <h3>${escapeHtml(activeMail.subject)}</h3>
              <div class="sl-mail-correspondence-meta">
                <span>Von: <b>${escapeHtml(senderDisplay)}</b></span>
                <span aria-hidden="true">·</span>
                <span>An: <b>${escapeHtml(recipientDisplay)}</b></span>
                <span aria-hidden="true">·</span>
                <span>Transferroute: <b>${escapeHtml(activeMail.sellerTeamName)} → ${escapeHtml(activeMail.buyerTeamName)}</b></span>
              </div>
            </div>
          </div>
          <div class="sl-mail-offer-fee-box">
            <small>${isAgentStage || isCompleted ? 'VEREINBARTE ABLÖSE' : 'GEBOTENE ABLÖSE'}</small>
            <strong>${feeVal.toLocaleString('de-DE')} <span>Mio. €</span></strong>
            <div class="sl-mail-valuation-sub">
              ${activePlayerKnown ? `
                <span>MW ~${mktVal.toLocaleString('de-DE')} Mio. €</span>
                <span aria-hidden="true">·</span>
                <b class="${diffPct >= 0 ? 'is-plus' : 'is-minus'}">${diffLabel}</b>
              ` : `
                <span>MW nach vollständigem Scouting</span>
              `}
            </div>
          </div>
        </div>

        <div class="sl-mail-letter-sheet">
          <div class="sl-neg-telemetry-strip">
            <span class="sl-leak-pill ${mailIsLeaked ? 'is-leaked' : 'is-secret'}" data-leak-status="${mailIsLeaked ? 'leaked' : 'secret'}">
              ${mailIsLeaked ? 'NEWS DURCHGESICKERT · HIJACK-GEFAHR' : 'Geheim'}
            </span>
            <span class="sl-patience-pill" data-patience-meter="${mailPatience}/${mailMaxPatience}">
              Geduld: ${mailPatience}/${mailMaxPatience}
            </span>
            ${activeMail.priceRegimeLabel ? `<span class="sl-regime-pill">${escapeHtml(activeMail.priceRegimeLabel)}</span>` : ''}
            ${isWaitingResponse && mailRespondLabel ? `<span class="sl-wait-pill">Antwort erwartet am ${escapeHtml(mailRespondLabel)}</span>` : ''}
          </div>
          <p class="sl-mail-body-text">${escapeHtml(activeMail.body)}</p>
        </div>

        ${isWaitingResponse ? `
          <div class="sl-mail-decision-deck is-waiting-response" data-testid="mail-pending-response-box">
            <div class="sl-mail-decision-head">
              <div>
                <strong>Verhandlung läuft · Antwort erwartet am ${escapeHtml(mailRespondLabel || 'nächsten Spieltag')}</strong>
                <span>Reguläres Fenster: Der abgebende Verein prüft das Gebot über 1–3 Spieltage. Du kannst Druck machen und sofort eine Antwort erzwingen — das erhöht aber das Risiko eines News-Leaks (55–70%) und öffnet Rivalen das Hijack-Fenster.</span>
              </div>
            </div>
            <div class="sl-mail-action-buttons">
              <button type="button" class="button primary" data-action="rush-transfer-deal" data-deal-id="${escapeHtml(activeMail.id)}">
                Beschleunigen (Leak-Risiko)
              </button>
            </div>
          </div>
        ` : ''}

        <div class="sl-mail-dossier-grid">
          <div class="sl-mail-dossier-card">
            <div class="sl-mail-dossier-top">
              <div>
                <span class="sl-mail-dossier-kicker">01 · ZIELSPIELER &amp; VERTRAGSSTATUS</span>
                <h4>${escapeHtml(activeMail.playerName)}</h4>
              </div>
              <button type="button" class="button light small" data-action="open-pes-player" data-player-id="${escapeHtml(activeMail.playerId)}">
                FIFA 16 Profil &amp; Hexagon
              </button>
            </div>
            <div class="sl-mail-dossier-metrics">
              <div>
                <small>Position &amp; Stärke</small>
                <strong>${escapeHtml(activeMail.position || 'CM')} · OVR ${escapeHtml(activeOvrDisplay)}</strong>
              </div>
              <div>
                <small>Aktueller Vertrag</small>
                <strong>${activePlayerKnown ? `${Number(playerContract.salary).toFixed(1)} Mio. €/J. (bis ${playerContract.contractUntil})` : `Vertrag bis ${playerContract.contractUntil}`}</strong>
              </div>
              <div>
                <small>Ausstiegsklausel</small>
                <strong>${activePlayerKnown ? `${Number(playerContract.releaseClause).toLocaleString('de-DE')} Mio. €` : 'Nach Scouting sichtbar'}</strong>
              </div>
            </div>
          </div>

          <div class="sl-mail-dossier-card is-agent-dossier">
            <div class="sl-mail-dossier-top">
              <div>
                <span class="sl-mail-dossier-kicker">02 · SPIELERBERATER &amp; STUFE-2-FORDERUNG</span>
                <h4>${escapeHtml(agentProfile.agentName)}</h4>
              </div>
              <span class="sl-mail-agent-style">${escapeHtml(agentProfile.agency)} · ${escapeHtml(agentProfile.styleLabel)}</span>
            </div>
            <div class="sl-mail-dossier-metrics">
              <div>
                <small>Gehaltsvorstellung</small>
                <strong>~${agentProfile.targetSalary.toFixed(1)} Mio. € / Jahr</strong>
              </div>
              <div>
                <small>Wunschlaufzeit &amp; Rolle</small>
                <strong>${agentProfile.targetYears} Jahre · ${escapeHtml(agentProfile.preferredRole)}</strong>
              </div>
              <div>
                <small>Gehaltsbudget-Check</small>
                <strong class="${wageFitsBudget ? 'is-fit' : 'is-tight'}">${wageFitsBudget ? `Deckung frei (${finance.freeWageBudget}M/J.)` : `Budget knapp (${finance.freeWageBudget}M/J.)`}</strong>
              </div>
            </div>
          </div>
        </div>

        ${isMyDecision ? `
          <div class="sl-mail-decision-deck">
            <div class="sl-mail-decision-head">
              <div>
                <strong>Entscheidung · ${escapeHtml(myTeam?.name || 'Dein Verein')}</strong>
              </div>
            </div>
            <div class="sl-mail-action-buttons">
              <button type="button" class="button primary" data-action="mail-accept-offer" data-mail-id="${escapeHtml(activeMail.id)}">
                Ablöse (${feeVal.toLocaleString('de-DE')} Mio. €) annehmen &amp; Stufe 2 starten
              </button>

              <div class="sl-mail-counter-inline">
                <span class="sl-mail-counter-label">Gegenforderung (Mio. €)</span>
                <input type="number" id="mail-counter-fee-input" min="1" max="500" value="${Math.round(feeVal * 1.12)}" aria-label="Gegenangebot in Mio. EUR">
                <button type="button" class="sl-mail-bump-btn" data-action="bump-mail-counter-fee" data-fee="${Math.round(feeVal * 1.1)}">+10%</button>
                <button type="button" class="sl-mail-bump-btn" data-action="bump-mail-counter-fee" data-fee="${Math.round(feeVal * 1.2)}">+20%</button>
                <button type="button" class="button light small" data-action="mail-counter-offer" data-mail-id="${escapeHtml(activeMail.id)}">
                  Gegenangebot senden
                </button>
              </div>

              <div class="sl-mail-secondary-actions">
                ${counterpartyTeamId ? `
                  <button type="button" class="button light small" data-action="escalate-to-face2face" data-mail-id="${escapeHtml(activeMail.id)}" data-seller-team-id="${escapeHtml(activeMail.sellerTeamId || counterpartyTeamId)}" data-player-id="${escapeHtml(activeMail.playerId || '')}" title="Verhandlung direkt ins Face-to-Face Büro eskalieren">
                    Ins Büro (Face-to-Face)
                  </button>
                ` : ''}
                <button type="button" class="button light small" data-action="mail-decline-offer" data-mail-id="${escapeHtml(activeMail.id)}">
                  Ablehnen
                </button>
              </div>
            </div>
          </div>
        ` : ''}

        ${isAgentStage ? `
          <div class="sl-agent-agreed-banner">
            <div class="sl-agent-agreed-copy">
              <span class="eyebrow">STUFE 1 PERFEKT · VEREINS-EINIGUNG ÜBER ${feeVal.toLocaleString('de-DE')} MIO. €</span>
              <strong>Stufe 2 bereit: Verhandle jetzt mit Berater ${escapeHtml(agentProfile.agentName)} &amp; zeichne deine Unterschrift!</strong>
              <span>Einige dich mit ${escapeHtml(agentProfile.agentName)} (${escapeHtml(agentProfile.agency)}) über Jahresgehalt, Vertragslaufzeit und Handgeld. Danach unterschreibst du den Vertrag direkt auf dem Signatur-Pad.</span>
            </div>
            <div class="sl-agent-agreed-cta">
              <button type="button" class="button primary" data-action="open-agent-negotiation-modal" data-session-id="${escapeHtml(activeMail.agentSessionId || '')}" data-mail-id="${escapeHtml(activeMail.id)}">
                Stufe 2 öffnen: Mit Agent verhandeln &amp; unterschreiben
              </button>
            </div>
          </div>
        ` : ''}

        ${activeMail.signatureSvgPath ? `
          <div class="sl-mail-signed-footer">
            ${renderStaticSignatureCard(activeMail.signatureSvgPath, myTeam?.managerName || 'Manager', `${activeMail.sellerTeamName} → ${activeMail.buyerTeamName}`)}
          </div>
        ` : ''}
      </div>
    `;
  }

  return `
    <div class="sl-mail-workspace bee-mail-view">
      ${!embeddedInTransferHub ? `
        <header class="page-heading bee-page-header">
          <div class="bee-header-left">
            <div class="bee-header-title-row">
              <h1>Postfach · ${escapeHtml(myTeam?.name || 'Verein')}</h1>
              <span class="bee-context-pill${marketPhase.isDeadlineDay ? ' is-rose' : ''}">${marketPhase.isDeadlineDay ? 'Deadline Day' : escapeHtml(marketPhase.label)}</span>
            </div>
            <span class="bee-header-sub">SCHRIFTLICHE TRANSFERANGEBOTE &amp; STUFE-2 VERTRAGSVERHANDLUNGEN</span>
          </div>
          <div class="bee-header-right">
            <span class="bee-health-chip${openOffersCount + stage2ReadyCount > 0 ? ' is-gold' : ''}">
              <strong>${openOffersCount}</strong> offen · <strong>${stage2ReadyCount}</strong> Stufe 2
            </span>
            <div class="bee-segmented-nav" role="group" aria-label="Schnellnavigation">
              <button type="button" class="button light" data-view="transfers">TransferHub</button>
              <button type="button" class="button primary" data-view="finances">Finanzen &amp; Gehalt</button>
            </div>
          </div>
        </header>
      ` : ''}

      <div class="sl-market-phase-banner ${marketPhase.isDeadlineDay ? 'is-deadline-day' : 'is-regular'}" data-testid="${marketPhase.isDeadlineDay ? 'deadline-day-banner' : 'transfer-phase-banner'}" data-market-phase="${marketPhase.isDeadlineDay ? 'deadline-day' : (marketPhase.isOpen ? 'regular' : 'closed')}">
        <div class="sl-phase-banner-main">
          <strong class="sl-phase-banner-title">${marketPhase.isDeadlineDay ? 'DEADLINE DAY LIVE' : escapeHtml(marketPhase.label)}</strong>
          <div class="draft-sub">${escapeHtml(marketPhase.label)} · Antwortzeit: ${escapeHtml(marketPhase.responseTimeLabel)} · KI-Geduld: max. ${marketPhase.patienceMax} Runden</div>
        </div>
        <div class="draft-sub sl-phase-banner-note">
          ${marketPhase.isDeadlineDay
            ? 'Preise: Panik-Kauf (1.25x–1.55x) / Notverkauf (0.60x–0.80x) · Hijacking im Fokus leichter'
            : 'Preise: Regulärer Marktwert (0.95x–1.15x) · Hijacking erst nach News-Leak'}
        </div>
      </div>

      <div class="sl-mail-kpi-strip" role="region" aria-label="Postfach und Budget Kennzahlen">
        <div class="sl-mail-kpi-card">
          <small>POSTEINGANG</small>
          <strong>${allMails.length} Schreiben</strong>
          <span>${unreadCount > 0 ? `${unreadCount} ungelesen` : 'Alle gelesen'} · ${completedCount} abgeschlossen</span>
        </div>
        <div class="sl-mail-kpi-card">
          <small>OFFENE ENTSCHEIDUNGEN</small>
          <strong>${openOffersCount} ${openOffersCount === 1 ? 'Angebot' : 'Angebote'}</strong>
          <span>${stage2ReadyCount} in Stufe 2 (Berater &amp; Signatur)</span>
        </div>
        <div class="sl-mail-kpi-card">
          <small>TRANSFERBUDGET (STUFE 1)</small>
          <strong>${finance.transferBudget.toLocaleString('de-DE')} Mio. €</strong>
          <span>Für Ablösesummen &amp; Handgeld</span>
        </div>
        <div class="sl-mail-kpi-card">
          <small>FREIES GEHALTSBUDGET (STUFE 2)</small>
          <strong>${finance.freeWageBudget.toLocaleString('de-DE')} Mio. €/J.</strong>
          <span>Spielraum für Agenten-Verträge</span>
        </div>
      </div>

      <section class="panel sl-mail-compose-bar">
        <div class="sl-mail-compose-top">
          <div>
            <h2>Transferangebot senden</h2>
          </div>
          ${selectedComposePick ? `
            <div class="sl-mail-compose-target-preview">
              <span>Zielspieler: <b>${escapeHtml(selectedComposePick.playerName)}</b> (${escapeHtml(selectedComposePick.position || 'CM')} · OVR ${escapeHtml(selectedComposeRep?.isFullyScouted ? String(selectedComposePick.rating || 80) : (selectedComposeRep?.displayedOvr || '??'))})</span>
              <span aria-hidden="true">·</span>
              <span>Marktwert: <b>${selectedComposeRep?.isFullyScouted ? `~${suggestedFee} Mio. €` : 'Nach Scouting'}</b></span>
              ${composeAgentPreview ? `
                <span aria-hidden="true">·</span>
                <span>Berater: <b>${escapeHtml(composeAgentPreview.agentName)}</b> (~${composeAgentPreview.targetSalary} Mio. €/J.)</span>
              ` : `
                <span aria-hidden="true">·</span>
                <span>Scouting: <b>${escapeHtml(selectedComposeRep?.statusLabel || 'Ungescoutet')}</b></span>
              `}
              <span aria-hidden="true">·</span>
              <span>Empfänger: <b>${escapeHtml(selectedTargetClub?.name || '')}</b> (${selectedTargetClub?.managerType === 'human' ? 'Mensch' : 'CPU-Vorstand'})</span>
            </div>
          ` : ''}
        </div>

        <form id="mail-offer-compose-form" class="sl-mail-compose-grid">
          <div class="field">
            <label for="mail-target-team">Zielverein (CPU oder Mensch)</label>
            <select id="mail-target-team" name="toTeamId" data-mail-compose-club>
              ${rivalTeams.map((t) => `<option value="${escapeHtml(t.id)}" ${t.id === selectedTargetClubId ? 'selected' : ''}>${escapeHtml(t.name)} (${t.managerType === 'human' ? `Mensch: ${escapeHtml(t.managerName)}` : 'CPU'})</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="mail-target-player">Spieler auswählen</label>
            <select id="mail-target-player" name="playerId" data-mail-compose-player>
              ${targetClubPicks.map((p) => {
                const pRep = getPlayerScoutingReport(league, managerId, { id: p.playerId, name: p.playerName, position: p.position, rating: p.rating });
                if (pRep.isFullyScouted) {
                  const mv = calculatePlayerMarketValue({ rating: p.rating || 80, position: p.position || 'CM' });
                  return `<option value="${escapeHtml(p.playerId)}" ${p.playerId === selectedComposePick?.playerId ? 'selected' : ''}>${escapeHtml(p.playerName)} (${escapeHtml(p.position || 'CM')} · OVR ${p.rating || 80} · MW ~${mv}M)</option>`;
                }
                return `<option value="${escapeHtml(p.playerId)}" ${p.playerId === selectedComposePick?.playerId ? 'selected' : ''}>${escapeHtml(p.playerName)} (${escapeHtml(p.position || 'CM')} · OVR ${escapeHtml(pRep.displayedOvr)} · Ungescoutet)</option>`;
              }).join('')}
            </select>
          </div>
          <div class="field">
            <div class="sl-mail-fee-label-row">
              <label for="mail-offer-fee">Ablöse (Mio. €)</label>
              <div class="sl-mail-fee-presets">
                <button type="button" class="sl-mail-preset-chip" data-action="set-compose-mail-fee" data-fee="${suggestedFee}">MW (${suggestedFee}M)</button>
                <button type="button" class="sl-mail-preset-chip" data-action="set-compose-mail-fee" data-fee="${Math.round(suggestedFee * 1.1)}">+10%</button>
                <button type="button" class="sl-mail-preset-chip" data-action="set-compose-mail-fee" data-fee="${Math.round(suggestedFee * 1.2)}">+20%</button>
              </div>
            </div>
            <input id="mail-offer-fee" name="fee" type="number" min="1" max="500" value="${suggestedFee}" required>
          </div>
          <div class="field">
            <label for="mail-offer-note">Begleitnotiz (optional)</label>
            <input id="mail-offer-note" name="note" type="text" placeholder="z. B. Sofortige Stammplatzgarantie &amp; Top-Boni" maxlength="120">
          </div>
          <div class="field sl-mail-compose-submit-col">
            <button type="submit" class="button primary sl-mail-compose-submit">Schriftliches Gebot senden</button>
          </div>
        </form>
      </section>

      <div class="sl-mail-split-grid">
        <aside class="panel sl-mail-list-panel">
          <div class="sl-mail-list-header">
            <div>
              <h2>Posteingang &amp; Verlauf</h2>
              <small>${filteredMails.length} von ${allMails.length} Nachrichten angezeigt</small>
            </div>
            <div class="sl-mail-list-header-right">
              ${unreadCount > 0 ? `<button type="button" class="sl-mail-mark-read-btn" data-action="mark-all-mail-read">Alle gelesen (${unreadCount})</button>` : `<span class="sl-mail-all-read-label">0 ungelesen</span>`}
            </div>
          </div>

          <div class="sl-mail-segmented-filters" role="tablist" aria-label="Postfach Filter">
            <button type="button" class="sl-mail-filter-btn ${mailFilter === 'all' ? 'is-active' : ''}" data-action="set-mail-filter" data-filter="all">
              Alle <span>${allMails.length}</span>
            </button>
            <button type="button" class="sl-mail-filter-btn ${mailFilter === 'offers' ? 'is-active' : ''}" data-action="set-mail-filter" data-filter="offers">
              Offen <span>${openOffersCount + stage2ReadyCount}</span>
            </button>
            <button type="button" class="sl-mail-filter-btn ${mailFilter === 'agent' ? 'is-active' : ''}" data-action="set-mail-filter" data-filter="agent">
              Stufe 2 <span>${stage2ReadyCount}</span>
            </button>
            <button type="button" class="sl-mail-filter-btn ${mailFilter === 'completed' ? 'is-active' : ''}" data-action="set-mail-filter" data-filter="completed">
              Vollzug <span>${completedCount}</span>
            </button>
          </div>

          <div class="sl-mail-items-scroll">
            ${mailListHtml || '<div class="empty-state"><p>Keine Nachrichten in dieser Ansicht.</p></div>'}
          </div>
        </aside>

        <section class="panel sl-mail-reader-panel">
          ${detailHtml}
        </section>
      </div>
    </div>
  `;
}

/**
 * Computes active and triggered transfer bonus clause metrics for a club.
 */
export function getTeamBonusClausesMetrics(league, teamId) {
  const allClauses = Array.isArray(league?.activeBonusClauses) ? league.activeBonusClauses : [];
  const relevant = teamId
    ? allClauses.filter((c) => c.buyerTeamId === teamId || c.sellerTeamId === teamId)
    : allClauses;
  const activeClauses = relevant.filter((c) => c.status !== 'triggered');
  const triggeredClauses = relevant.filter((c) => c.status === 'triggered');
  const pendingVolume = Number(
    activeClauses.reduce((sum, c) => sum + (Number(c.amountM) || 0), 0).toFixed(1),
  );
  const paidVolume = Number(
    triggeredClauses.reduce((sum, c) => sum + (Number(c.paidAmountM || c.amountM) || 0), 0).toFixed(1),
  );
  return {
    totalCount: relevant.length,
    activeCount: activeClauses.length,
    triggeredCount: triggeredClauses.length,
    pendingVolume,
    paidVolume,
  };
}

/**
 * Renders the crisp two-tone Cobalt + Neon-Volt Transfer vs. Gehaltsbudget Split Bar.
 */
export function renderFinanceSplitBar({
  transferBudget = 0,
  freeWageBudget = 0,
  splitRatio = 75,
  compact = false,
  interactive = false,
  sliderId = 'fifa-budget-slider',
  min = 15,
  max = 95,
} = {}) {
  const ratio = clamp(Math.round(Number(splitRatio) || 75), 5, 95);
  const wagePct = 100 - ratio;
  const txText = Number(transferBudget || 0).toLocaleString('de-DE', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  const wageText = Number(freeWageBudget || 0).toLocaleString('de-DE', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });

  return `
    <div class="tf-split-bar-wrap ${compact ? 'is-compact' : ''} ${interactive ? 'is-interactive' : ''}" data-testid="finance-split-bar" data-split-ratio="${ratio}">
      <div class="tf-split-bar-labels">
        <span class="tf-split-label is-transfer">
          <i class="tf-split-dot is-cobalt" aria-hidden="true"></i>
          <span>Transfer</span>
          <strong class="tf-split-transfer-inline">${txText}M (${ratio}%)</strong>
        </span>
        <span class="tf-split-label is-wage">
          <strong class="tf-split-wage-inline">${wageText}M/J. (${wagePct}%)</strong>
          <span>Gehalt</span>
          <i class="tf-split-dot is-volt" aria-hidden="true"></i>
        </span>
      </div>
      <div class="tf-split-bar-track ${interactive ? 'is-interactive-track' : ''}" role="${interactive ? 'group' : 'img'}" aria-label="Budget-Aufteilung: ${ratio}% Transferbudget (${txText} Mio. €) und ${wagePct}% Gehaltsbudget (${wageText} Mio. €)">
        <div class="tf-split-seg is-transfer" style="width:${ratio}%"></div>
        <div class="tf-split-seg is-wage" style="width:${wagePct}%"></div>
        <span class="tf-split-thumb" style="left:${ratio}%" aria-hidden="true"></span>
        ${interactive ? `
          <input
            type="range"
            id="${escapeHtml(sliderId)}"
            class="tf-unified-range-overlay"
            min="${min}"
            max="${max}"
            step="1"
            value="${ratio}"
            aria-label="Budget-Regler zwischen Transferbudget und Gehaltsbudget"
          >
        ` : ''}
      </div>
    </div>
  `;
}

function classifyFinancePositionSector(pos = '') {
  const p = String(pos || '').toUpperCase();
  if (p === 'GK' || p === 'TW') return 'TW';
  if (['CB', 'LB', 'RB', 'LWB', 'RWB', 'IV', 'LV', 'RV'].includes(p)) return 'ABW';
  if (['ST', 'CF', 'LW', 'RW', 'LF', 'RF', 'MS', 'LA', 'RA'].includes(p)) return 'ANG';
  return 'MIT';
}

function buildFinanceChartsMarkup({
  league,
  managerId,
  finance,
  bonusMetrics,
  rosterContracts = [],
  previewTransfer = 0,
  previewFreeWage = 0,
}) {
  const fmtM = (val) => `${Number(val || 0).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} Mio. €`;
  const fmtSigned = (val) => `${Number(val) >= 0 ? '+' : ''}${Number(val || 0).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}M`;

  // --- CHART 1: Cashflow & Transfer-Bilanz (Interactive SVG Area + Bar Hybrid) ---
  const myTransfers = (league?.transfers ?? []).filter(
    (tx) => tx && (tx.buyerTeamId === managerId || tx.sellerTeamId === managerId),
  );
  let transferIn = 0;
  let transferOut = 0;
  const dealDeltas = [];
  for (const tx of myTransfers.slice(-6)) {
    const fee = Number(tx.fee ?? tx.agreedFee ?? tx.amount ?? 0) || 0;
    if (tx.sellerTeamId === managerId) {
      transferIn += fee;
      dealDeltas.push({ label: tx.playerName ? tx.playerName.split(' ').at(-1) : 'Verkauf', delta: fee, type: 'in' });
    } else if (tx.buyerTeamId === managerId) {
      transferOut += fee;
      dealDeltas.push({ label: tx.playerName ? tx.playerName.split(' ').at(-1) : 'Zugang', delta: -fee, type: 'out' });
    }
  }
  const netTransferBalance = Number((transferIn - transferOut).toFixed(1));
  const currentPool = Number(finance.totalDisposablePool || 150);
  const startPool = Number(Math.max(40, currentPool - netTransferBalance).toFixed(1));

  const cashflowPoints = [];
  if (dealDeltas.length >= 2) {
    let running = startPool;
    cashflowPoints.push({ label: 'Start', value: running, delta: 0 });
    for (const d of dealDeltas.slice(-4)) {
      running = Number(Math.max(15, running + d.delta).toFixed(1));
      cashflowPoints.push({ label: d.label.slice(0, 9), value: running, delta: d.delta });
    }
    cashflowPoints.push({ label: 'Aktuell', value: currentPool, delta: netTransferBalance });
  } else {
    const playedRounds = (league?.matchHistory ?? []).filter(
      (m) => m && (m.homeId === managerId || m.awayId === managerId),
    ).length;
    const matchdayBonus = Number(Math.min(18, playedRounds * 0.65).toFixed(1));
    cashflowPoints.push(
      { label: 'Saisonstart', value: Number(Math.max(30, currentPool - matchdayBonus - netTransferBalance).toFixed(1)), delta: 0 },
      { label: 'Sommer', value: Number(Math.max(30, currentPool - matchdayBonus * 0.5).toFixed(1)), delta: Number((netTransferBalance * 0.6).toFixed(1)) },
      { label: 'TV-Geld', value: Number(Math.max(30, currentPool - matchdayBonus * 0.2 + 4.5).toFixed(1)), delta: 4.5 },
      { label: 'Prämien', value: Number(Math.max(30, currentPool + 1.8).toFixed(1)), delta: 1.8 },
      { label: 'Aktuell', value: currentPool, delta: netTransferBalance },
    );
  }

  const cfValues = cashflowPoints.map((p) => p.value);
  const cfMin = Math.max(0, Math.min(...cfValues) - 18);
  const cfMax = Math.max(...cfValues) + 18;
  const cfRange = Math.max(10, cfMax - cfMin);
  const svgW = 320;
  const svgH = 136;
  const padX = 24;
  const padTop = 18;
  const padBot = 24;
  const plotW = svgW - padX * 2;
  const plotH = svgH - padTop - padBot;

  const cfCoords = cashflowPoints.map((pt, idx) => {
    const x = padX + (cashflowPoints.length > 1 ? (idx / (cashflowPoints.length - 1)) * plotW : plotW / 2);
    const y = padTop + plotH - ((pt.value - cfMin) / cfRange) * plotH;
    return { ...pt, x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
  });
  const cfLinePath = cfCoords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x} ${c.y}`).join(' ');
  const cfAreaPath = `${cfLinePath} L ${cfCoords[cfCoords.length - 1].x} ${padTop + plotH} L ${cfCoords[0].x} ${padTop + plotH} Z`;

  // --- CHART 2: Gehaltsverteilung nach Mannschaftsteil (Horizontal Segmented Bar Chart) ---
  const sectorDefs = [
    { key: 'ANG', label: 'Angriff', colorClass: 'is-lime' },
    { key: 'MIT', label: 'Mittelfeld', colorClass: 'is-gold' },
    { key: 'ABW', label: 'Abwehr', colorClass: 'is-cobalt' },
    { key: 'TW', label: 'Torwart', colorClass: 'is-ice' },
  ];
  const sectorBuckets = new Map(sectorDefs.map((d) => [d.key, { ...d, total: 0, count: 0, topPlayer: '', topSalary: 0 }]));
  for (const rc of rosterContracts) {
    const secKey = classifyFinancePositionSector(rc.position);
    const b = sectorBuckets.get(secKey);
    if (!b) continue;
    b.total = Number((b.total + rc.salary).toFixed(1));
    b.count += 1;
    if (rc.salary > b.topSalary) {
      b.topSalary = rc.salary;
      b.topPlayer = rc.name;
    }
  }
  const totalCommitted = Math.max(0.1, finance.committedWages || [...sectorBuckets.values()].reduce((s, b) => s + b.total, 0));
  const sectorRows = sectorDefs.map((d) => {
    const b = sectorBuckets.get(d.key);
    const pct = Math.round((b.total / totalCommitted) * 100);
    return { ...b, pct };
  });

  // --- CHART 3: Saison-Budget-Prognose (Projection Line & Area SVG Chart) ---
  const expiringRelief = Number(
    rosterContracts
      .filter((rc) => rc.isExpiring)
      .reduce((sum, rc) => sum + rc.salary, 0)
      .toFixed(1),
  );
  const pendingBonus = Number(bonusMetrics.pendingVolume || 0);
  const currentLiquid = Number((previewTransfer + previewFreeWage).toFixed(1));
  const winterProjected = Number(Math.max(8, currentLiquid - pendingBonus * 0.35 + 6.5).toFixed(1));
  const springProjected = Number(Math.max(8, winterProjected - pendingBonus * 0.45 + 9.0).toFixed(1));
  const seasonEndProjected = Number(Math.max(10, springProjected + expiringRelief * 0.65 + 14.0 - pendingBonus * 0.2).toFixed(1));

  const progPoints = [
    { label: 'Aktuell', value: currentLiquid, note: 'Verfügbarer Pool' },
    { label: 'Winter', value: winterProjected, note: 'inkl. TV-Rate & Boni' },
    { label: 'Rückrunde', value: springProjected, note: 'nach Rückrunden-Boni' },
    { label: 'Saisonende', value: seasonEndProjected, note: `inkl. +${expiringRelief}M ausl. Verträge` },
  ];
  const prValues = progPoints.map((p) => p.value);
  const prMin = Math.max(0, Math.min(...prValues) - 16);
  const prMax = Math.max(...prValues) + 16;
  const prRange = Math.max(10, prMax - prMin);
  const prCoords = progPoints.map((pt, idx) => {
    const x = padX + (idx / (progPoints.length - 1)) * plotW;
    const y = padTop + plotH - ((pt.value - prMin) / prRange) * plotH;
    return { ...pt, x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
  });
  const prLinePath = prCoords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x} ${c.y}`).join(' ');
  const prAreaPath = `${prLinePath} L ${prCoords[prCoords.length - 1].x} ${padTop + plotH} L ${prCoords[0].x} ${padTop + plotH} Z`;
  const progDelta = Number((seasonEndProjected - currentLiquid).toFixed(1));

  return `
    <div class="tf-charts-grid" data-testid="finance-analytics-charts" aria-label="Finanz-Analysen und Prognosen">
      <!-- Chart 1: Cashflow & Transfer-Bilanz -->
      <article class="panel tf-chart-card" data-spotlight-card="1" data-testid="finance-chart-cashflow">
        <header class="tf-chart-head">
          <div>
            <span class="tf-chart-kicker">CASHFLOW &amp; BILANZ</span>
            <h3>Transfer- &amp; Pool-Verlauf</h3>
          </div>
          <span class="tf-chart-delta ${netTransferBalance >= 0 ? 'is-pos' : 'is-neg'}">${fmtSigned(netTransferBalance)}</span>
        </header>

        <div class="tf-svg-chart-wrap">
          <svg class="tf-svg-chart" viewBox="0 0 ${svgW} ${svgH}" role="img" aria-label="Cashflow-Verlauf">
            <defs>
              <linearGradient id="tfCashflowGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#8fb0d4" stop-opacity="0.26"/>
                <stop offset="100%" stop-color="#8fb0d4" stop-opacity="0.01"/>
              </linearGradient>
            </defs>
            <line x1="${padX}" y1="${padTop}" x2="${svgW - padX}" y2="${padTop}" class="tf-grid-line"/>
            <line x1="${padX}" y1="${(padTop + padTop + plotH) / 2}" x2="${svgW - padX}" y2="${(padTop + padTop + plotH) / 2}" class="tf-grid-line"/>
            <line x1="${padX}" y1="${padTop + plotH}" x2="${svgW - padX}" y2="${padTop + plotH}" class="tf-grid-line"/>
            <path d="${cfAreaPath}" fill="url(#tfCashflowGrad)" class="tf-chart-area"/>
            <path d="${cfLinePath}" fill="none" stroke="#8fb0d4" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" class="tf-chart-line"/>
            ${cfCoords.map((pt) => `
              <g class="tf-chart-point" tabindex="0">
                <circle cx="${pt.x}" cy="${pt.y}" r="8" fill="transparent"/>
                <circle cx="${pt.x}" cy="${pt.y}" r="3.6" class="tf-chart-dot is-lime"/>
                <text x="${pt.x}" y="${svgH - 6}" text-anchor="middle" class="tf-axis-label">${escapeHtml(pt.label)}</text>
                <title>${escapeHtml(pt.label)}: ${fmtM(pt.value)}${pt.delta ? ` (${fmtSigned(pt.delta)})` : ''}</title>
              </g>
            `).join('')}
          </svg>
        </div>

        <footer class="tf-chart-foot">
          <span>Einnahmen <b>${transferIn.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}M</b></span>
          <span>Ausgaben <b>${transferOut.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}M</b></span>
          <span>Deals <b>${myTransfers.length}</b></span>
        </footer>
      </article>

      <!-- Chart 2: Gehaltsverteilung nach Mannschaftsteil -->
      <article class="panel tf-chart-card" data-spotlight-card="1" data-testid="finance-chart-wages">
        <header class="tf-chart-head">
          <div>
            <span class="tf-chart-kicker">GEHALTSSTRUKTUR</span>
            <h3>Etat nach Mannschaftsteil</h3>
          </div>
          <span class="tf-chart-delta is-neutral">${finance.committedWages.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}M/J.</span>
        </header>

        <div class="tf-sector-bars" role="list" aria-label="Gehaltsverteilung nach Mannschaftsteil">
          ${sectorRows.map((sec) => `
            <div class="tf-sector-row" role="listitem" title="${escapeHtml(sec.label)}: ${sec.total.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} Mio. €/J. (${sec.pct}% · ${sec.count} Profis${sec.topPlayer ? ` · Top: ${sec.topPlayer}` : ''})">
              <div class="tf-sector-meta">
                <span class="tf-sector-name">${escapeHtml(sec.label)} <small>${sec.count}</small></span>
                <strong class="tf-sector-val">${sec.total.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}M <em>${sec.pct}%</em></strong>
              </div>
              <div class="tf-sector-track">
                <div class="tf-sector-fill ${sec.colorClass}" style="width:${Math.max(sec.count > 0 ? 6 : 0, sec.pct)}%"></div>
              </div>
            </div>
          `).join('')}
        </div>

        <footer class="tf-chart-foot">
          <span>Kader <b>${finance.rosterCount} Profis</b></span>
          <span>Frei <b>${previewFreeWage.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}M/J.</b></span>
        </footer>
      </article>

      <!-- Chart 3: Saison-Budget-Prognose -->
      <article class="panel tf-chart-card" data-spotlight-card="1" data-testid="finance-chart-prognosis">
        <header class="tf-chart-head">
          <div>
            <span class="tf-chart-kicker">SAISON-PROGNOSE</span>
            <h3>Liquiditäts-Ausblick</h3>
          </div>
          <span class="tf-chart-delta ${progDelta >= 0 ? 'is-gold' : 'is-neg'}">${fmtSigned(progDelta)}</span>
        </header>

        <div class="tf-svg-chart-wrap">
          <svg class="tf-svg-chart" viewBox="0 0 ${svgW} ${svgH}" role="img" aria-label="Saison-Budget-Prognose">
            <defs>
              <linearGradient id="tfPrognosisGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#e2c07c" stop-opacity="0.26"/>
                <stop offset="100%" stop-color="#e2c07c" stop-opacity="0.01"/>
              </linearGradient>
            </defs>
            <line x1="${padX}" y1="${padTop}" x2="${svgW - padX}" y2="${padTop}" class="tf-grid-line"/>
            <line x1="${padX}" y1="${prCoords[0].y}" x2="${svgW - padX}" y2="${prCoords[0].y}" class="tf-baseline-dashed"/>
            <line x1="${padX}" y1="${padTop + plotH}" x2="${svgW - padX}" y2="${padTop + plotH}" class="tf-grid-line"/>
            <path d="${prAreaPath}" fill="url(#tfPrognosisGrad)" class="tf-chart-area"/>
            <path d="${prLinePath}" fill="none" stroke="#e2c07c" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" class="tf-chart-line"/>
            ${prCoords.map((pt) => `
              <g class="tf-chart-point" tabindex="0">
                <circle cx="${pt.x}" cy="${pt.y}" r="8" fill="transparent"/>
                <circle cx="${pt.x}" cy="${pt.y}" r="3.6" class="tf-chart-dot is-gold"/>
                <text x="${pt.x}" y="${Math.max(12, pt.y - 8)}" text-anchor="middle" class="tf-point-val">${Math.round(pt.value)}M</text>
                <text x="${pt.x}" y="${svgH - 6}" text-anchor="middle" class="tf-axis-label">${escapeHtml(pt.label)}</text>
                <title>${escapeHtml(pt.label)}: ${fmtM(pt.value)} (${escapeHtml(pt.note)})</title>
              </g>
            `).join('')}
          </svg>
        </div>

        <footer class="tf-chart-foot">
          <span>Ausl. Verträge <b>+${expiringRelief.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}M</b></span>
          <span>Offene Boni <b>-${pendingBonus.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}M</b></span>
        </footer>
      </article>
    </div>
  `;
}

/**
 * Renders the Broadcast-Editorial Finance & Wage Budget Management Tab ("Finanzen & Gehalt").
 */
export function renderFinanceTabView({
  league,
  players = [],
  activeManagerTeamId = '',
  previewSplitRatio = null,
} = {}) {
  if (!league) {
    return `
      <section class="panel empty-wide tf-empty-state">
        <h2>Finanzen &amp; Gehaltsbudget</h2>
        <p>Starte zuerst eure Super League im Liga-Setup, um Transferbudget, Gehaltsbudget, Budget-Split und Spielerverträge zu verwalten.</p>
        <button type="button" class="button primary" data-view="setup">Zum Liga-Setup</button>
      </section>
    `;
  }

  const managerId = activeManagerTeamId || league.teams?.[0]?.id || '';
  const finance = getTeamFinanceSummary(league, managerId, players);
  const bonusMetrics = getTeamBonusClausesMetrics(league, managerId);
  const currentRatio = previewSplitRatio !== null ? clamp(Number(previewSplitRatio), 10, 95) : finance.splitRatio;
  const previewTransfer = Number(((finance.totalDisposablePool * currentRatio) / 100).toFixed(1));
  const previewFreeWage = Number(Math.max(2.0, finance.totalDisposablePool - previewTransfer).toFixed(1));
  const previewTotalWage = Number((finance.committedWages + previewFreeWage).toFixed(1));
  const availableReserve = Number(Math.max(0, finance.totalDisposablePool - bonusMetrics.pendingVolume).toFixed(1));

  const myPicks = (league.draft?.picks ?? [])
    .filter((p) => p.teamId === managerId)
    .sort((a, b) => (b.rating || 80) - (a.rating || 80));

  const rosterContracts = myPicks.map((pick) => {
    const raw = (players ?? []).find((p) => p.id === pick.playerId) || {
      id: pick.playerId,
      name: pick.playerName,
      position: pick.position,
      rating: pick.rating,
    };
    const contract = getPlayerContract(league, raw);
    return {
      pick,
      raw,
      contract,
      id: pick.playerId,
      name: pick.playerName || raw.name,
      position: pick.position || 'CM',
      rating: Number(pick.rating) || 80,
      salary: Number(contract.salary) || 0,
      contractUntil: contract.contractUntil,
      isExpiring: Boolean(contract.isExpiring),
    };
  });

  const topEarners = [...rosterContracts]
    .sort((a, b) => b.salary - a.salary)
    .slice(0, 4);

  const avgSalary = myPicks.length > 0
    ? Number((finance.committedWages / myPicks.length).toFixed(1))
    : 0;

  const rosterRowsHtml = rosterContracts.map(({ pick, raw, contract }) => {
    const storedContract = league.contracts?.[pick.playerId] || {};
    const agent = getPlayerAgentProfile(raw, league);
    const roleLabel = storedContract.squadRole || agent.preferredRole;
    const sigHtml = storedContract.signatureSvgPath
      ? `<svg width="92" height="28" viewBox="0 0 180 54" class="tf-signature-mini"><path d="${escapeHtml(storedContract.signatureSvgPath)}" fill="none" stroke="#e2c07c" stroke-width="2.6" stroke-linecap="round"/></svg>`
      : '<span class="tf-muted-tag">Standard-Vertrag</span>';

    return `
      <tr>
        <td>
          <button type="button" class="pes-inline-player-trigger" data-action="open-pes-player" data-player-id="${escapeHtml(pick.playerId)}">
            <strong>${escapeHtml(pick.playerName || raw.name)}</strong>
          </button>
          <div class="tf-row-sub">Berater: ${escapeHtml(agent.agentName)} · ${escapeHtml(agent.styleLabel)}</div>
        </td>
        <td><span class="position-tag">${escapeHtml(pick.position || 'CM')}</span></td>
        <td class="tf-num-cell"><strong>${Number(pick.rating) || 80}</strong></td>
        <td><span class="pes-mode-pill">${escapeHtml(roleLabel)}</span></td>
        <td class="tf-num-cell"><strong>${Number(contract.salary).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} Mio. € / J.</strong></td>
        <td class="tf-num-cell">
          <span class="fm-contract-pill ${contract.isExpiring ? 'is-expiring' : 'is-safe'}">
            ${contract.yearsRemaining} J. (bis ${contract.contractUntil})
          </span>
        </td>
        <td>${sigHtml}</td>
        <td>
          <button type="button" class="button primary small" data-action="start-agent-extension" data-player-id="${escapeHtml(pick.playerId)}">
            Mit Agent verhandeln
          </button>
        </td>
      </tr>
    `;
  }).join('');

  const chartsMarkup = buildFinanceChartsMarkup({
    league,
    managerId,
    finance,
    bonusMetrics,
    rosterContracts,
    previewTransfer,
    previewFreeWage,
  });

  return `
    <section class="calendar-page finance-command-page tf-finance-page bee-finance-view" data-testid="finance-tab-view" aria-label="Finanzen und Gehaltsbudget">
      <header class="page-heading tf-page-head bee-page-header">
        <div class="bee-header-left">
          <div class="bee-header-title-row">
            <h1>Finanzen &amp; Gehalt · ${escapeHtml(finance.teamName)}</h1>
            <span class="bee-context-pill">${finance.rosterCount} Profis · ${finance.expiringCount} auslaufend</span>
          </div>
          <div class="eyebrow">CLUB-FINANZEN · LIQUIDITÄT, ETAT &amp; VERTRÄGE</div>
        </div>
        <div class="tf-head-actions bee-header-right">
          <span class="bee-health-chip is-gold">
            Pool <strong>${finance.totalDisposablePool.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}M</strong>
          </span>
          <div class="bee-segmented-nav" role="group" aria-label="Schnellnavigation">
            <button type="button" class="button light" data-view="mail">Postfach</button>
            <button type="button" class="button primary" data-view="transfers">TransferHub</button>
          </div>
        </div>
      </header>

      <div class="tf-kpi-grid" role="region" aria-label="Finanz-Kennzahlen">
        <article class="tf-kpi-tile is-cobalt" data-spotlight-card="1" data-motion-sheen="1" data-testid="finance-kpi-transfer">
          <span class="tf-kpi-sheen" aria-hidden="true"></span>
          <div class="tf-kpi-top">
            <span class="tf-kpi-kicker">Transferbudget</span>
            <span class="tf-kpi-pill is-cobalt">${currentRatio}%</span>
          </div>
          <div class="tf-kpi-value">
            ${renderOdometerCounter(previewTransfer, { id: 'finance-tx-budget', decimals: 1, suffix: ' Mio. €', size: 'xl', tone: 'gold' })}
          </div>
          <div class="tf-kpi-foot">Sofort verfügbar für Ablösen</div>
        </article>

        <article class="tf-kpi-tile is-volt" data-spotlight-card="1" data-motion-sheen="1" data-testid="finance-kpi-wage">
          <span class="tf-kpi-sheen" aria-hidden="true"></span>
          <div class="tf-kpi-top">
            <span class="tf-kpi-kicker">Gehaltsbudget</span>
            <span class="tf-kpi-pill is-volt">${100 - currentRatio}%</span>
          </div>
          <div class="tf-kpi-value">
            ${renderOdometerCounter(previewFreeWage, { id: 'finance-wage-budget', decimals: 1, suffix: ' Mio. €/J.', size: 'xl', tone: 'emerald' })}
          </div>
          <div class="tf-kpi-foot">Etat ${previewTotalWage.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}M · ${finance.rosterCount} Profis</div>
        </article>

        <article class="tf-kpi-tile is-cyan" data-spotlight-card="1" data-motion-sheen="1" data-testid="finance-kpi-reserve">
          <span class="tf-kpi-sheen" aria-hidden="true"></span>
          <div class="tf-kpi-top">
            <span class="tf-kpi-kicker">Verfügbare Reserve</span>
            <span class="tf-kpi-pill is-neutral">Netto</span>
          </div>
          <div class="tf-kpi-value">
            ${renderOdometerCounter(availableReserve, { id: 'finance-reserve', decimals: 1, suffix: ' Mio. €', size: 'lg', tone: 'neutral' })}
          </div>
          <div class="tf-kpi-foot">Pool ${finance.totalDisposablePool.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}M</div>
        </article>

        <article class="tf-kpi-tile is-amber" data-spotlight-card="1" data-motion-sheen="1" data-testid="finance-kpi-bonuses">
          <span class="tf-kpi-sheen" aria-hidden="true"></span>
          <div class="tf-kpi-top">
            <span class="tf-kpi-kicker">Aktive Bonusklauseln</span>
            <span class="tf-kpi-pill ${bonusMetrics.activeCount > 0 ? 'is-amber' : 'is-neutral'}">${bonusMetrics.triggeredCount} aktiv</span>
          </div>
          <div class="tf-kpi-value">
            <strong
              data-anim-count="${bonusMetrics.activeCount}"
              data-anim-decimals="0"
              data-anim-key="finance-bonuses">${bonusMetrics.activeCount}</strong>
            <span class="tf-kpi-sub-unit">(${bonusMetrics.pendingVolume.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} Mio. €)</span>
          </div>
          <div class="tf-kpi-foot">${bonusMetrics.activeCount > 0 ? `${bonusMetrics.paidVolume.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}M gezahlt` : 'Keine offenen Boni'}</div>
        </article>
      </div>

      <!-- 1 Unified Direct Balance-Slider (zero duplicate bar/slider, auto-commits on release) -->
      <section class="panel sl-fifa-budget-panel tf-split-panel tf-unified-slider-panel" data-spotlight-card="1">
        <div class="panel-header tf-panel-head">
          <div>
            <h2>Budget-Balance</h2>
            <span id="fifa-slider-live-status" class="tf-live-save-tag">Direktregler · Speichert sofort beim Loslassen</span>
          </div>
          <span id="fifa-slider-ratio-label" class="tf-ratio-badge">${currentRatio}% Transfer / ${100 - currentRatio}% Gehalt</span>
        </div>

        ${renderFinanceSplitBar({
          transferBudget: previewTransfer,
          freeWageBudget: previewFreeWage,
          splitRatio: currentRatio,
          compact: false,
          interactive: true,
          sliderId: 'fifa-budget-slider',
          min: 15,
          max: 95,
        })}

        <div class="tf-unified-slider-meta">
          <div class="tf-unified-side is-transfer">
            <span>TRANSFERBUDGET</span>
            <strong id="fifa-slider-tx-val">${previewTransfer.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} Mio. €</strong>
          </div>
          <div class="tf-unified-ticks" aria-hidden="true">
            <span>Mehr Gehalt</span>
            <span>Ausgewogen</span>
            <span>Mehr Transfer</span>
          </div>
          <div class="tf-unified-side is-wage">
            <span>GEHALTSBUDGET FREI</span>
            <strong id="fifa-slider-wage-val">${previewFreeWage.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} Mio. €/J.</strong>
          </div>
        </div>
        <button type="button" class="tf-hidden-apply-fallback" data-action="apply-fifa-budget-split" hidden aria-hidden="true">Übernehmen</button>
      </section>

      <!-- 3 Interactive OpenUI-Inspired Analytics Charts -->
      ${chartsMarkup}

      <div class="tf-structure-grid">
        <section class="panel tf-cashflow-card" data-spotlight-card="1">
          <div class="tf-card-head">
            <h3>Finanzstruktur &amp; Verpflichtungen</h3>
          </div>
          <div class="tf-hairline-list">
            <div class="tf-hairline-row">
              <span>Gesamtpool</span>
              <strong>${finance.totalDisposablePool.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} Mio. €</strong>
            </div>
            <div class="tf-hairline-row">
              <span>Kader-Gehälter</span>
              <strong>${finance.committedWages.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} Mio. €/J.</strong>
            </div>
            <div class="tf-hairline-row">
              <span>Ø Gehalt</span>
              <strong>${avgSalary.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} Mio. €/J.</strong>
            </div>
            <div class="tf-hairline-row">
              <span>Auslaufend (≤ 1 J.)</span>
              <strong class="${finance.expiringCount > 0 ? 'is-warn' : ''}">${finance.expiringCount} Profis</strong>
            </div>
            <div class="tf-hairline-row">
              <span>Offene Boni</span>
              <strong>${bonusMetrics.pendingVolume.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} Mio. €</strong>
            </div>
          </div>
        </section>

        <section class="panel tf-cashflow-card" data-spotlight-card="1">
          <div class="tf-card-head">
            <h3>Top-Verdiener im Kader</h3>
          </div>
          <div class="tf-hairline-list tf-scroll-surface is-compact-scroll">
            ${topEarners.length ? topEarners.map((earner, idx) => `
              <div class="tf-hairline-row">
                <div class="tf-earner-meta">
                  <span class="tf-earner-rank">0${idx + 1}</span>
                  <button type="button" class="pes-inline-player-trigger" data-action="open-pes-player" data-player-id="${escapeHtml(earner.id)}">
                    <span>${escapeHtml(earner.name)}</span>
                  </button>
                  <small>${escapeHtml(earner.position)} · OVR ${earner.rating}</small>
                </div>
                <strong>${earner.salary.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} Mio. €/J.</strong>
              </div>
            `).join('') : '<div class="tf-hairline-empty">Keine Verträge vorhanden.</div>'}
          </div>
        </section>
      </div>

      <section class="panel tf-payroll-panel">
        <div class="panel-header tf-panel-head">
          <div>
            <h2>Kader-Verträge (${myPicks.length})</h2>
          </div>
        </div>
        <div class="standings-scroll tf-scroll-surface">
          <table class="player-table fm-scouting-table tf-payroll-table">
            <thead>
              <tr>
                <th>Spieler &amp; Berater</th>
                <th>Pos</th>
                <th>OVR</th>
                <th>Kaderrolle</th>
                <th>Jahresgehalt</th>
                <th>Laufzeit</th>
                <th>Signatur</th>
                <th>Aktion</th>
              </tr>
            </thead>
            <tbody>
              ${rosterRowsHtml || '<tr><td colspan="8" class="empty-table">Noch keine Spieler im Kader.</td></tr>'}
            </tbody>
          </table>
        </div>
      </section>
    </section>
  `;
}

/**
 * Renders the Stage 2 Player & Agent Contract Negotiation + Static Signature Pad Modal.
 * Supports both `renderAgentNegotiationModal({ league, session, players })` and `renderAgentNegotiationModal(league, session)`.
 */
export function renderAgentNegotiationModal(leagueOrObj, maybeSession) {
  let league = leagueOrObj;
  let session = maybeSession;
  let players = [];
  if (leagueOrObj && typeof leagueOrObj === 'object' && 'session' in leagueOrObj) {
    league = leagueOrObj.league;
    session = leagueOrObj.session;
    players = leagueOrObj.players || [];
  }
  if (!league || !session) return '';
  const finance = getTeamFinanceSummary(league, session.buyerTeamId, players);
  const statusUpper = String(session.status || '').toUpperCase();
  const canSign = statusUpper === 'AWAITING_SIGNATURE' || statusUpper === 'AGREED';
  const walkedAway = statusUpper === 'WALKED_AWAY';
  const isExtension = String(session.mode || '').toUpperCase() === 'EXTENSION';
  const currentYear = Number(String(league?.currentDate || '2026-08-01').slice(0, 4)) || 2026;

  return `
    <div class="signing-backdrop" role="dialog" aria-modal="true" aria-label="Stufe 2 Spieler und Agenten Vertragsverhandlung">
      <section class="signing-modal sl-agent-modal bee-modal-shell bee-agent-modal">
        <div class="signing-modal-top">
          <span>SUPER LEAGUE · STUFE 2: SPIELER &amp; AGENTEN-VERHANDLUNG</span>
          <button type="button" class="signing-close" data-action="close-agent-modal" aria-label="Schliessen">×</button>
        </div>

        <h2>${isExtension ? `Vertragsverlaengerung: ${escapeHtml(session.playerName)}` : `Transfer-Stufe 2: ${escapeHtml(session.playerName)}`}</h2>
        <p class="signing-subtitle">
          ${isExtension
            ? `Verhandle mit Berater ${escapeHtml(session.agentName)} (${escapeHtml(session.agentStyle)}) ueber das neue Gehalt und zeichne deine Unterschrift.`
            : `Vereins-Abloese (${Number(session.agreedFee).toLocaleString('de-DE')} Mio. EUR an ${escapeHtml(session.sellerTeamName)}) ist vereinbart! Einigt euch jetzt mit Berater ${escapeHtml(session.agentName)} und unterschreibe den Vertrag.`}
        </p>

        <div class="sl-agent-header-strip">
          <div class="sl-agent-card">
            <small>SPIELER &amp; POS</small>
            <strong>${escapeHtml(session.playerName)} (${escapeHtml(session.position)} · OVR ${session.rating})</strong>
            <span>Zielverein: ${escapeHtml(session.buyerTeamName || finance.teamName)}</span>
          </div>
          <div class="sl-agent-card">
            <small>BERATER &amp; GEDULD</small>
            <strong>${escapeHtml(session.agentName)}</strong>
            <span>Stil: ${escapeHtml(session.agentStyle || 'Ausgewogen')} · Geduld: ${session.patience}%</span>
          </div>
          <div class="sl-agent-card">
            <small>VERFUEGBARES BUDGET (${escapeHtml(finance.teamName)})</small>
            <strong>Transfer: ${finance.transferBudget}M · Gehalt frei: ${finance.freeWageBudget}M/J.</strong>
            <span>Abloese Stufe 1: ${Number(session.agreedFee).toLocaleString('de-DE')} Mio. EUR</span>
          </div>
        </div>

        <div class="sl-agent-chat-box">
          <div class="sl-agent-chat-meta">
            <span>VERHANDLUNGSPROTOKOLL · ${escapeHtml(session.agentName)}</span>
            <strong>${canSign ? 'EINIGUNG ERZIELT — BEREIT ZUR UNTERSCHRIFT' : walkedAway ? 'ABGEBROCHEN' : 'VERHANDLUNG AKTIV'}</strong>
          </div>
          <p>${escapeHtml(session.agentFeedback)}</p>
        </div>

        ${!canSign && !walkedAway ? `
          <form id="agent-contract-offer-form" data-session-id="${escapeHtml(session.id)}" class="sl-agent-offer-grid">
            <div class="field">
              <label for="agent-offer-salary">Gebotenes Jahresgehalt (Mio. EUR / Jahr)</label>
              <input id="agent-offer-salary" name="salary" type="number" step="0.1" min="0.5" max="45" value="${session.offeredSalary}" required>
              <small class="draft-sub">Forderung: ${session.demandedSalary} Mio. EUR/J.</small>
            </div>
            <div class="field">
              <label for="agent-offer-years">Vertragslaufzeit (Jahre)</label>
              <select id="agent-offer-years" name="years">
                ${[1, 2, 3, 4, 5].map((yr) => `<option value="${yr}" ${Number(session.offeredYears) === yr ? 'selected' : ''}>${yr} ${yr === 1 ? 'Jahr' : 'Jahre'} (bis ${currentYear + yr})</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label for="agent-offer-bonus">Handgeld / Unterschriftsbonus (Mio. EUR)</label>
              <input id="agent-offer-bonus" name="signingBonus" type="number" step="0.5" min="0" max="80" value="${session.offeredBonus}" required>
              <small class="draft-sub">Wunsch: ${session.demandedBonus} Mio. EUR</small>
            </div>
            <div class="field">
              <label for="agent-offer-role">Zugesicherte Kaderrolle</label>
              <select id="agent-offer-role" name="role">
                ${SQUAD_ROLES.map((r) => `<option value="${escapeHtml(r.label)}" ${session.offeredRole === r.label ? 'selected' : ''}>${escapeHtml(r.label)}</option>`).join('')}
              </select>
            </div>
            <div class="sl-agent-form-footer">
              <button type="button" class="button light small" data-action="agent-open-finance-tab">FIFA 16 Budget-Regler oeffnen</button>
              <button type="submit" class="button primary">Vertragsangebot an Berater vorlegen</button>
            </div>
          </form>
        ` : ''}

        ${canSign ? `
          <div class="signature-pad-box sl-static-signature-pad">
            <div class="signature-pad-head">
              <strong>Vertragsunterschrift zeichnen (Sichtbar fuer alle Manager · Ohne Strich-Animation)</strong>
              <div class="sl-sig-head-actions">
                <button type="button" class="button light small" data-action="clear-agent-signature-pad">Feld leeren</button>
                <button type="button" class="button primary small" data-action="finalize-agent-signature" data-session-id="${escapeHtml(session.id)}">
                  Vertrag rechtskraeftig unterzeichnen &amp; DONE-Showreel starten
                </button>
              </div>
            </div>
            <canvas id="agent-signature-pad-canvas" width="360" height="108"></canvas>
            <small>Zeichne mit der Maus oder dem Finger deine Unterschrift. Alle anderen Spieler sehen exakt deine gezeichnete Unterschrift auf dem Vertrag.</small>
          </div>
        ` : ''}
      </section>
    </div>
  `;
}
