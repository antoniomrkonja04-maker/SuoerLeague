import {
  adjustClubRelationship,
  applyUntouchableBidPenalty,
  getClubRelationship,
  getClubRelationshipFromScore,
} from './club-relations-core.mjs';

const clone = (value) => structuredClone(value);
const fail = (league, error) => ({ league, error });
const teamFor = (league, teamId) => league.teams?.find((team) => team.id === teamId);
const isParticipant = (call, teamId) => call.callerTeamId === teamId || call.targetTeamId === teamId;

export function isTransferParty(transfer, managerTeamId) {
  if (!managerTeamId) return false;
  const hasBuyer = Boolean(transfer?.buyerTeamId);
  const hasSeller = Boolean(transfer?.sellerTeamId);
  if (!hasBuyer && !hasSeller) return true;
  return transfer?.buyerTeamId === managerTeamId || transfer?.sellerTeamId === managerTeamId;
}

function findCall(league, callId) {
  return league.calls?.find((call) => call.id === callId);
}

export function createCall(league, callerTeamId, targetTeamId, { now = new Date().toISOString(), callId = globalThis.crypto?.randomUUID?.() ?? `call-${Date.now()}-${Math.random()}` } = {}) {
  if (!league || !teamFor(league, callerTeamId) || !teamFor(league, targetTeamId)) return fail(league, 'Unbekanntes Manager-Team.');
  if (callerTeamId === targetTeamId) return fail(league, 'Du kannst dein eigenes Team nicht anrufen.');
  const calls = league.calls ?? [];
  if (calls.some((call) => isParticipant(call, callerTeamId) && isParticipant(call, targetTeamId) && ['ringing', 'negotiating'].includes(call.status))) {
    return fail(league, 'Zwischen diesen Teams läuft bereits ein Anruf.');
  }
  const next = clone(league);
  const caller = teamFor(next, callerTeamId);
  const target = teamFor(next, targetTeamId);
  next.calls ??= [];
  next.calls.push({
    id: callId,
    callerTeamId,
    callerTeamName: caller.name,
    callerManagerName: caller.managerName || caller.name,
    targetTeamId,
    targetTeamName: target.name,
    targetManagerName: target.managerName || target.name,
    status: 'ringing',
    createdAt: now,
    offers: [],
  });
  return { league: next, call: next.calls.at(-1) };
}

export function respondToCall(league, callId, managerTeamId, decision, now = new Date().toISOString()) {
  const call = findCall(league, callId);
  if (!call || (decision === 'hangup' ? !['ringing', 'negotiating'].includes(call.status) : call.status !== 'ringing')) return fail(league, 'Dieser Anruf ist nicht mehr aktiv.');
  if (decision === 'accept' || decision === 'decline') {
    if (managerTeamId !== call.targetTeamId) return fail(league, 'Nur der angerufene Manager kann antworten.');
  } else if (decision === 'hangup') {
    if (!isParticipant(call, managerTeamId)) return fail(league, 'Du bist an diesem Anruf nicht beteiligt.');
  } else return fail(league, 'Unbekannte Anrufaktion.');
  const next = clone(league);
  const nextCall = findCall(next, callId);
  nextCall.status = decision === 'accept' ? 'negotiating' : decision === 'decline' ? 'declined' : 'ended';
  if (decision === 'accept') nextCall.acceptedAt = now;
  nextCall.updatedAt = now;
  return { league: next, call: nextCall };
}

export function submitOffer(league, callId, managerTeamId, { playerId, fee, delayed = false, seed = '' }, now = new Date().toISOString()) {
  const call = findCall(league, callId);
  if (!call || call.status !== 'negotiating') return fail(league, 'Es gibt keinen aktiven Verhandlungsraum.');
  if (!isParticipant(call, managerTeamId)) return fail(league, 'Du bist an dieser Verhandlung nicht beteiligt.');
  if (!Number.isFinite(fee) || fee < 0) return fail(league, 'Die Ablöse muss eine positive Zahl oder null sein.');
  const picks = league.draft?.picks ?? [];
  const pick = picks.find((entry) => entry.playerId === playerId);
  if (!pick) return fail(league, 'Dieser Spieler ist nicht im Kaderpool.');
  if (pick.onLoanFromTeamId) return fail(league, 'Für einen ausgeliehenen Spieler kann kein Direkttransfer verhandelt werden.');
  const otherTeamId = managerTeamId === call.callerTeamId ? call.targetTeamId : call.callerTeamId;
  if (pick.teamId !== managerTeamId && pick.teamId !== otherTeamId) return fail(league, 'Der Spieler gehört keinem der beiden Verhandlungsteams.');
  const priorIndex = (call.offers?.length ?? 0) - 1;
  const prior = priorIndex >= 0 ? call.offers[priorIndex] : null;
  if ((prior?.status === 'pending' || prior?.status === 'pending_response') && prior.fromTeamId === managerTeamId) {
    return fail(league, 'Warte auf die Antwort auf dein offenes Angebot.');
  }

  const next = clone(league);
  const nextCall = findCall(next, callId);
  const nextPick = next.draft.picks.find((entry) => entry.playerId === playerId);
  const sellerTeamId = nextPick.teamId;
  const buyerTeamId = sellerTeamId === call.callerTeamId ? call.targetTeamId : call.callerTeamId;
  const seller = teamFor(next, sellerTeamId);
  const buyer = teamFor(next, buyerTeamId);
  const otherTeam = teamFor(next, otherTeamId);
  const actorTeam = teamFor(next, managerTeamId);
  const availBuyerBudget = getAvailableTransferBudget(league, buyerTeamId, { excludePlayerId: playerId });
  if (Number.isFinite(buyer?.budget) && (buyer.budget < fee || availBuyerBudget < fee)) {
    return fail(league, `Das verfügbare Budget des kaufenden Teams (${availBuyerBudget.toFixed(1)} Mio. EUR) reicht für dieses Angebot nicht aus.`);
  }
  if (prior?.status === 'pending' || prior?.status === 'pending_response') nextCall.offers[priorIndex].status = 'countered';

  const dateIso = normalizeDateIso(next.currentDate || now);
  const phase = getTransferMarketPhase(dateIso);
  let relationshipPenalty = null;
  if (managerTeamId === buyerTeamId && buyerTeamId !== sellerTeamId) {
    const penaltyRes = applyUntouchableBidPenalty(next, buyerTeamId, sellerTeamId, playerId, {
      now,
      currentDate: dateIso,
    });
    if (penaltyRes.applied) {
      next.clubRelationships = penaltyRes.league.clubRelationships;
      relationshipPenalty = {
        applied: true,
        delta: penaltyRes.delta,
        previousScore: penaltyRes.previousScore,
        newScore: penaltyRes.newScore,
        reason: penaltyRes.reason,
        relationship: penaltyRes.relationship,
      };
    }
  }
  const clubRelationship = getClubRelationship(next, buyerTeamId, sellerTeamId);
  const isCpuTargetFromHuman = actorTeam?.managerType !== 'cpu' && otherTeam?.managerType === 'cpu';
  const useDelayedWait = Boolean(delayed) || (isCpuTargetFromHuman && !phase.isDeadlineDay && Boolean(next.currentDate));
  const offerId = `${callId}-offer-${(nextCall.offers?.length ?? 0) + 1}`;
  const waitInfo = useDelayedWait
    ? computeOfferWaitWindow(`${seed || offerId}|${playerId}|${fee}`, dateIso)
    : { waitDays: 0, waitMatchdays: 0, respondAfterDate: dateIso };

  const maxPatience = Number.isFinite(nextCall.maxPatience)
    ? nextCall.maxPatience
    : Math.max(1, phase.patienceMax + (clubRelationship.patienceMod || 0));
  const patienceRemaining = Number.isFinite(nextCall.patienceRemaining)
    ? nextCall.patienceRemaining
    : maxPatience;
  const isLeaked = Boolean(nextCall.isLeaked || phase.isDeadlineDay);

  nextCall.offers ??= [];
  nextCall.isLeaked = isLeaked;
  if (isLeaked && !nextCall.leakedAt) nextCall.leakedAt = now;
  nextCall.maxPatience = maxPatience;
  nextCall.patienceRemaining = patienceRemaining;
  nextCall.rushCount = Number(nextCall.rushCount) || 0;
  nextCall.marketPhase = phase.isDeadlineDay ? 'deadline-day' : (phase.isOpen ? 'regular' : 'closed');
  if (useDelayedWait) {
    nextCall.respondAfterDate = waitInfo.respondAfterDate;
    nextCall.waitDays = waitInfo.waitDays;
    nextCall.waitMatchdays = waitInfo.waitMatchdays;
  }

  nextCall.offers.push({
    id: offerId,
    fromTeamId: managerTeamId,
    fromManagerName: actorTeam?.managerName || actorTeam?.name,
    sellerTeamId,
    buyerTeamId,
    playerId,
    playerName: nextPick.playerName || nextPick.name,
    position: nextPick.position || 'CM',
    rating: Number(nextPick.rating) || 80,
    fee,
    status: useDelayedWait ? 'pending_response' : 'pending',
    submittedDate: dateIso,
    respondAfterDate: waitInfo.respondAfterDate,
    waitDays: waitInfo.waitDays,
    waitMatchdays: waitInfo.waitMatchdays,
    isLeaked,
    leakedAt: isLeaked ? (nextCall.leakedAt || now) : null,
    patienceRemaining,
    maxPatience,
    rushCount: nextCall.rushCount,
    clubRelationship,
    ...(relationshipPenalty ? { relationshipPenalty } : {}),
    createdAt: now,
  });
  nextCall.updatedAt = now;
  return {
    league: next,
    call: nextCall,
    offer: nextCall.offers.at(-1),
    sellerName: seller?.name,
    buyerName: buyer?.name,
    phase,
    clubRelationship,
    relationshipPenalty,
  };
}

export function declineOffer(league, callId, managerTeamId, now = new Date().toISOString()) {
  const call = findCall(league, callId);
  const offer = call?.offers?.at(-1);
  if (!call || call.status !== 'negotiating' || !offer || !['pending', 'pending_response'].includes(offer.status)) return fail(league, 'Es gibt kein offenes Angebot.');
  if (!isParticipant(call, managerTeamId) || offer.fromTeamId === managerTeamId) return fail(league, 'Nur die Gegenseite kann dieses Angebot ablehnen.');
  const next = clone(league);
  const nextCall = findCall(next, callId);
  nextCall.offers.at(-1).status = 'rejected';
  nextCall.status = 'ended';
  nextCall.updatedAt = now;
  return { league: next, call: nextCall };
}

function normalizeDateIso(dateValue) {
  if (!dateValue) return '2026-08-10';
  const iso = String(dateValue).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : '2026-08-10';
}

function parseUtcDate(dateIso) {
  const iso = normalizeDateIso(dateIso);
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  const d = Number(iso.slice(8, 10));
  return Date.UTC(y, m - 1, d);
}

export function addCalendarDays(dateIso, days = 0) {
  const utcMs = parseUtcDate(dateIso) + Math.round(Number(days) || 0) * 86400000;
  return new Date(utcMs).toISOString().slice(0, 10);
}

export function diffCalendarDays(fromIso, toIso) {
  return Math.round((parseUtcDate(toIso) - parseUtcDate(fromIso)) / 86400000);
}

export function formatDateDe(dateIso) {
  const iso = normalizeDateIso(dateIso);
  return `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
}

export function isTransferWindowOpen(dateOrLeague) {
  if (!dateOrLeague) return true;
  const rawDate = typeof dateOrLeague === 'object'
    ? (dateOrLeague.currentDate || dateOrLeague.gameSession?.currentDate || '')
    : dateOrLeague;
  if (!rawDate) return true;
  const iso = String(rawDate).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const month = Number(iso.slice(5, 7));
  const day = Number(iso.slice(8, 10));
  if (day < 1 || day > 31) return false;
  return month === 1 || month === 7 || month === 8;
}

export function getTransferWindowClosedError(dateOrLeague) {
  const rawDate = typeof dateOrLeague === 'object' && dateOrLeague !== null
    ? (dateOrLeague.currentDate || dateOrLeague.gameSession?.currentDate || '')
    : String(dateOrLeague || '');
  const iso = String(rawDate).slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    const year = Number(iso.slice(0, 4));
    const month = Number(iso.slice(5, 7));
    if (month >= 2 && month <= 6) {
      return `Transferfenster geschlossen (${formatDateDe(iso)}). Sofortige Transfers sind erst wieder ab 01.07.${year} im Sommerfenster (1. Juli–31. August) möglich.`;
    }
    if (month >= 9 && month <= 12) {
      return `Transferfenster geschlossen (${formatDateDe(iso)}). Sofortige Transfers sind erst wieder ab 01.01.${year + 1} im Winterfenster (1.–31. Januar) möglich.`;
    }
  }
  return 'Transferfenster geschlossen. Sofortige Transfers können nur im Sommerfenster (1. Juli–31. August) oder Winterfenster (1.–31. Januar) abgeschlossen werden.';
}

export const MIN_SQUAD_SIZE = 16;
export const MAX_CPU_SQUAD_SIZE = 30;

function findTeamAcrossTiers(league, teamId) {
  if (!league || !teamId) return null;
  const direct = (league.teams ?? []).find((t) => t.id === teamId);
  if (direct) return direct;
  const tiers = league.lowerTiers?.tiers;
  if (tiers && typeof tiers === 'object') {
    for (const tier of Object.values(tiers)) {
      const found = (tier?.teams ?? []).find((t) => t.id === teamId);
      if (found) return found;
    }
  }
  return null;
}

const round1Transfer = (value) => Math.round((Number(value) || 0) * 10) / 10;

export function getTransferBudgetBreakdown(league, teamId, {
  excludeDealId = '',
  excludeSessionId = '',
  excludeBidId = '',
  excludePlayerId = '',
} = {}) {
  const team = findTeamAcrossTiers(league, teamId);
  const totalBudget = round1Transfer(Math.max(0, Number(team?.budget ?? 0)));
  if (!league || !teamId || !team) {
    return { totalBudget, reservedBudget: 0, availableBudget: totalBudget, commitments: [] };
  }

  // Deduplicate active commitments per target playerId across channels (taking highest fee per player)
  const perPlayer = new Map();
  const registerCommitment = (playerId, fee, channel, refId) => {
    const cleanFee = round1Transfer(Math.max(0, Number(fee) || 0));
    if (cleanFee <= 0) return;
    const key = playerId || `${channel}:${refId}`;
    if (excludePlayerId && playerId === excludePlayerId) return;
    const prev = perPlayer.get(key);
    if (!prev || cleanFee > prev.fee) {
      perPlayer.set(key, { playerId: key, fee: cleanFee, channel, refId });
    }
  };

  for (const bid of league.openBids ?? []) {
    if (!bid || bid.buyerTeamId !== teamId) continue;
    if (excludeBidId && bid.id === excludeBidId) continue;
    const st = String(bid.status || '').toUpperCase();
    if (['OPEN', 'COUNTERED', 'ACCEPTED_PENDING_RESOLUTION'].includes(st)) {
      registerCommitment(bid.playerId, bid.fee ?? bid.amount ?? 0, 'openBid', bid.id);
    }
  }

  for (const action of league.pendingActions ?? []) {
    if (!action || String(action.type || '').toUpperCase() !== 'TRANSFER_BID') continue;
    const actorId = action.actorTeamId || action.buyerTeamId || action.teamId || '';
    if (actorId !== teamId) continue;
    if (excludeBidId && action.id === excludeBidId) continue;
    const st = String(action.status || 'QUEUED').toUpperCase();
    if (['QUEUED', 'PENDING'].includes(st)) {
      const p = action.payload || action;
      registerCommitment(p.playerId, p.fee ?? p.amount ?? 0, 'pendingAction', action.id);
    }
  }

  for (const mail of league.mailItems ?? []) {
    if (!mail || mail.buyerTeamId !== teamId) continue;
    if (excludeDealId && mail.id === excludeDealId) continue;
    const st = String(mail.status || '').toUpperCase();
    if (['PENDING', 'PENDING_RESPONSE', 'COUNTERED', 'AGENT_STAGE'].includes(st)) {
      registerCommitment(mail.playerId, mail.agreedFee ?? mail.fee ?? 0, 'mail', mail.id);
    }
  }

  for (const session of league.faceToFaceSessions ?? []) {
    if (!session || session.buyerTeamId !== teamId) continue;
    if (excludeSessionId && session.id === excludeSessionId) continue;
    if (['active', 'awaiting_consent'].includes(session.status)) {
      const fee = session.currentOffer?.baseFeeM ?? (session.status === 'awaiting_consent' ? session.draftOffer?.baseFeeM : 0) ?? 0;
      registerCommitment(session.playerId, fee, 'face2face', session.id);
    }
  }

  const commitments = [...perPlayer.values()];
  const reservedBudget = round1Transfer(commitments.reduce((sum, item) => sum + item.fee, 0));
  const availableBudget = round1Transfer(Math.max(0, totalBudget - reservedBudget));

  return {
    totalBudget,
    reservedBudget,
    availableBudget,
    commitments,
  };
}

export function getAvailableTransferBudget(league, teamId, opts = {}) {
  return getTransferBudgetBreakdown(league, teamId, opts).availableBudget;
}

export function checkTransferSquadGuardrails(league, sellerTeamId, buyerTeamId, {
  isSwap = false,
  strictMinSquad = false,
} = {}) {
  if (!league) return { ok: true };
  if (isSwap) return { ok: true, isSwap: true };
  const picks = league.draft?.picks ?? [];
  const sellerCount = sellerTeamId ? picks.filter((p) => p.teamId === sellerTeamId).length : 0;
  const buyerCount = buyerTeamId ? picks.filter((p) => p.teamId === buyerTeamId).length : 0;

  // Enforce MIN_SQUAD_SIZE (16) on full leagues / teams with >= 16 players (without breaking tiny 2-player unit fixtures)
  const countsByTeam = new Map();
  let maxRosterSize = 0;
  for (const p of picks) {
    if (!p?.teamId) continue;
    const c = (countsByTeam.get(p.teamId) || 0) + 1;
    countsByTeam.set(p.teamId, c);
    if (c > maxRosterSize) maxRosterSize = c;
  }
  const enforceMin = strictMinSquad || maxRosterSize >= MIN_SQUAD_SIZE || (league.teams?.length ?? 0) >= 12;

  if (sellerTeamId && enforceMin && sellerCount <= MIN_SQUAD_SIZE) {
    const sellerTeam = findTeamAcrossTiers(league, sellerTeamId);
    return {
      ok: false,
      code: 'MIN_SQUAD_SIZE',
      error: `Kader-Limit erreicht: ${sellerTeam?.name || 'Der abgebende Verein'} darf nicht unter ${MIN_SQUAD_SIZE} Spieler fallen (aktuell ${sellerCount}).`,
    };
  }

  const buyerTeam = findTeamAcrossTiers(league, buyerTeamId);
  if (buyerTeam && buyerTeam.managerType === 'cpu' && buyerCount >= MAX_CPU_SQUAD_SIZE) {
    return {
      ok: false,
      code: 'MAX_CPU_SQUAD_SIZE',
      error: `Kader-Obergrenze erreicht: ${buyerTeam.name} (CPU) hat bereits das Maximum von ${MAX_CPU_SQUAD_SIZE} Spielern erreicht.`,
    };
  }

  return { ok: true, sellerCount, buyerCount };
}

export function pushUnifiedTransferInboxMessage(nextLeague, msg = {}) {
  if (!nextLeague || !msg) return null;
  nextLeague.inboxMessages ??= [];
  const recipientTeamId = msg.recipientTeamId || msg.teamId || msg.toTeamId || '';
  if (!recipientTeamId) return null;

  const nowIso = msg.createdAt || new Date().toISOString();
  const dateIso = String(msg.date || nextLeague.currentDate || nowIso).slice(0, 10);
  const entry = {
    id: msg.id || `inbox-tx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    category: msg.category || 'TRANSFER',
    date: dateIso,
    recipientTeamId,
    teamId: recipientTeamId,
    senderTeamId: msg.senderTeamId || null,
    senderName: msg.senderName || 'Transferkammer',
    title: msg.title || msg.subject || 'Transfer-Update',
    subject: msg.subject || msg.title || 'Transfer-Update',
    body: msg.body || '',
    isRead: Boolean(msg.isRead ?? false),
    read: Boolean(msg.read ?? msg.isRead ?? false),
    unread: !(msg.isRead ?? msg.read ?? false),
    resolved: Boolean(msg.resolved ?? false),
    isResolved: Boolean(msg.isResolved ?? msg.resolved ?? false),
    status: msg.status || (msg.resolved ? 'RESOLVED' : 'OPEN'),
    actions: Array.isArray(msg.actions) ? msg.actions : [],
    ...(msg.f2fSessionId ? { f2fSessionId: msg.f2fSessionId } : {}),
    ...(msg.mailItemId ? { mailItemId: msg.mailItemId } : {}),
    ...(msg.negotiationId ? { negotiationId: msg.negotiationId } : {}),
    metadata: {
      ...(msg.metadata || {}),
      ...(msg.f2fSessionId ? { f2fSessionId: msg.f2fSessionId } : {}),
      ...(msg.mailItemId ? { mailItemId: msg.mailItemId } : {}),
      ...(msg.negotiationId ? { negotiationId: msg.negotiationId } : {}),
    },
    createdAt: nowIso,
  };

  const existingIdx = nextLeague.inboxMessages.findIndex((m) => m.id === entry.id);
  if (existingIdx >= 0) {
    nextLeague.inboxMessages[existingIdx] = entry;
  } else {
    nextLeague.inboxMessages.unshift(entry);
  }

  // Per-club retention (keep up to 60 messages per club, never evict unresolved TRANSFER/MORALE)
  const MAX_PER_CLUB = 60;
  const clubIndexes = [];
  for (let i = 0; i < nextLeague.inboxMessages.length; i += 1) {
    const m = nextLeague.inboxMessages[i];
    if ((m?.recipientTeamId || m?.teamId) === recipientTeamId) {
      clubIndexes.push(i);
    }
  }
  if (clubIndexes.length > MAX_PER_CLUB) {
    let overflow = clubIndexes.length - MAX_PER_CLUB;
    const toRemove = new Set();
    for (let k = clubIndexes.length - 1; k >= 0 && overflow > 0; k -= 1) {
      const idx = clubIndexes[k];
      const item = nextLeague.inboxMessages[idx];
      const isProtected = ['TRANSFER', 'MORALE'].includes(String(item?.category || '').toUpperCase())
        && !item?.resolved && !item?.isResolved && String(item?.status || 'OPEN').toUpperCase() === 'OPEN';
      if (!isProtected) {
        toRemove.add(idx);
        overflow -= 1;
      }
    }
    if (toRemove.size > 0) {
      nextLeague.inboxMessages = nextLeague.inboxMessages.filter((_, idx) => !toRemove.has(idx));
    }
  }

  return entry;
}

export function creditSellerWageBudgetMutable(nextLeague, sellerTeamId, playerId, sharePct = 100) {
  if (!nextLeague || !sellerTeamId || !playerId) return 0;
  const seller = findTeamAcrossTiers(nextLeague, sellerTeamId);
  if (!seller || !Number.isFinite(seller.freeWageBudget)) return 0;
  const existingSalary = Number(nextLeague.contracts?.[playerId]?.salary);
  if (!Number.isFinite(existingSalary) || existingSalary <= 0) return 0;
  const clampedShare = Math.max(0, Math.min(100, Number(sharePct) || 0)) / 100;
  const credit = round1Transfer(existingSalary * clampedShare);
  if (credit > 0) {
    seller.freeWageBudget = round1Transfer(seller.freeWageBudget + credit);
  }
  return credit;
}

export function clearDepartedPlayerFromSquadMutable(nextLeague, sellerTeamId, playerId) {
  if (!nextLeague?.squads?.[sellerTeamId] || !playerId) return;
  const squad = nextLeague.squads[sellerTeamId];
  if (squad.starters && typeof squad.starters === 'object') {
    for (const [slotId, starterId] of Object.entries(squad.starters)) {
      if (starterId === playerId) {
        squad.starters[slotId] = null;
      }
    }
  }
  if (squad.shirtNumbers && typeof squad.shirtNumbers === 'object' && playerId in squad.shirtNumbers) {
    delete squad.shirtNumbers[playerId];
  }
}

export function ensurePostTransferContractAndDynamics(nextLeague, {
  playerId,
  buyerTeamId,
  fee = 0,
  salary = null,
  contractYears = null,
  squadRole = '',
  releaseClause = null,
  now = new Date().toISOString(),
  onLoanFromTeamId = null,
  onLoanFromTeamName = '',
  loanOptionFee = 0,
  loanWageSharePct = 100,
  loanReturnSeason = null,
  morale = 82,
  deductWageBudget = true,
} = {}) {
  if (!nextLeague || !playerId || !buyerTeamId) return null;
  const pick = (nextLeague.draft?.picks ?? []).find((p) => p.playerId === playerId);
  const buyer = findTeamAcrossTiers(nextLeague, buyerTeamId);
  const rating = Number(pick?.rating) || 80;
  const currentDateIso = String(nextLeague.currentDate || now || '2026-08-01').slice(0, 10);
  const currentYear = Number(currentDateIso.slice(0, 4)) || 2026;
  const existingContract = nextLeague.contracts?.[playerId] || {};

  const derivedSalary = Number.isFinite(Number(salary)) && Number(salary) > 0
    ? round1Transfer(Number(salary))
    : (Number.isFinite(Number(existingContract.salary)) && Number(existingContract.salary) > 0
      ? round1Transfer(Number(existingContract.salary) * 1.08)
      : round1Transfer(Math.max(1.2, ((rating - 68) * 0.48) + 1.4)));
  const years = Number.isFinite(Number(contractYears)) && Number(contractYears) >= 1
    ? Math.min(5, Math.max(1, Math.round(Number(contractYears))))
    : (rating >= 86 ? 4 : 3);
  const role = squadRole || (rating >= 86 ? 'Schlüsselspieler' : rating >= 81 ? 'Wichtig' : rating >= 76 ? 'Rotation' : 'Perspektivspieler');
  const mv = Number(existingContract.marketValue) || calculatePlayerMarketValue({
    rating,
    position: pick?.position || 'CM',
    age: pick?.age ?? null,
  });
  const computedReleaseClause = Number.isFinite(Number(releaseClause)) && Number(releaseClause) > 0
    ? Math.round(Number(releaseClause))
    : Math.round(Math.max(mv * 1.45, Number(fee) * 1.35, derivedSalary * 11));

  nextLeague.contracts ??= {};
  const nextContract = {
    ...existingContract,
    playerId,
    teamId: buyerTeamId,
    teamName: buyer?.name || '',
    salary: derivedSalary,
    contractYears: onLoanFromTeamId ? 1 : years,
    yearsRemaining: onLoanFromTeamId ? 1 : years,
    contractUntil: onLoanFromTeamId ? currentYear + 1 : currentYear + years,
    marketValue: mv,
    squadRole: role,
    releaseClause: onLoanFromTeamId ? (existingContract.releaseClause || computedReleaseClause) : computedReleaseClause,
    signedAt: now,
  };
  if (onLoanFromTeamId) {
    nextContract.isLoan = true;
    nextContract.onLoanFromTeamId = onLoanFromTeamId;
    nextContract.onLoanFromTeamName = onLoanFromTeamName;
    nextContract.loanOptionFee = round1Transfer(loanOptionFee);
    nextContract.loanWageSharePct = Math.max(20, Math.min(100, Math.round(Number(loanWageSharePct) || 70)));
    nextContract.loanReturnSeason = loanReturnSeason;
  } else {
    delete nextContract.isLoan;
    delete nextContract.onLoanFromTeamId;
    delete nextContract.onLoanFromTeamName;
    delete nextContract.loanOptionFee;
    delete nextContract.loanWageSharePct;
    delete nextContract.loanReturnSeason;
  }
  nextLeague.contracts[playerId] = nextContract;

  if (deductWageBudget && buyer && Number.isFinite(buyer.freeWageBudget)) {
    const effectiveWageImpact = onLoanFromTeamId
      ? derivedSalary * ((nextContract.loanWageSharePct || 70) / 100)
      : derivedSalary;
    buyer.freeWageBudget = round1Transfer(Math.max(0, buyer.freeWageBudget - effectiveWageImpact));
  }

  const expectedShare = role === 'Schlüsselspieler' ? 0.75 : role === 'Wichtig' ? 0.55 : role === 'Rotation' ? 0.30 : 0.10;
  nextLeague.playerDynamics ??= {};
  nextLeague.playerDynamics[playerId] = {
    ...(nextLeague.playerDynamics[playerId] || {}),
    playerId,
    teamId: buyerTeamId,
    morale,
    gmTrust: 75,
    promisedRole: role,
    expectedMinutesShare: expectedShare,
    minutesPlayed: 0,
    appearances: 0,
    benchStreak: 0,
    transferListed: false,
    competitionAlert: false,
    joinedAtDate: currentDateIso,
    updatedAt: now,
  };

  nextLeague.playerMorale ??= {};
  nextLeague.playerMorale[playerId] = {
    ...(nextLeague.playerMorale[playerId] || {}),
    playerId,
    teamId: buyerTeamId,
    morale,
    score: morale,
    status: 'happy',
    unhappy: false,
    wantsToLeave: false,
    transferListed: false,
    benchStreak: 0,
    joinedAtDate: currentDateIso,
    updatedAt: now,
  };

  if (Array.isArray(nextLeague.transferList)) {
    nextLeague.transferList = nextLeague.transferList.filter((id) => id !== playerId);
  }

  return nextContract;
}

export function cancelCompetingNegotiationsForPlayerMutable(nextLeague, playerId, winningBuyerId, {
  now = new Date().toISOString(),
  winningChannel = '',
  winningId = '',
} = {}) {
  const cancelled = [];
  if (!nextLeague || !playerId) return { cancelledCount: 0, cancelled };

  const winnerTeam = findTeamAcrossTiers(nextLeague, winningBuyerId);
  const pick = (nextLeague.draft?.picks ?? []).find((p) => p.playerId === playerId);
  const playerName = pick?.playerName || pick?.name || playerId;
  const notifiedBuyers = new Set();

  const notifyOutbidBuyer = (buyerTeamId, channelLabel) => {
    if (!buyerTeamId || buyerTeamId === winningBuyerId || notifiedBuyers.has(buyerTeamId)) return;
    const team = findTeamAcrossTiers(nextLeague, buyerTeamId);
    if (!team || team.managerType !== 'human') return;
    notifiedBuyers.add(buyerTeamId);
    pushUnifiedTransferInboxMessage(nextLeague, {
      id: `inbox-outbid-${playerId}-${buyerTeamId}-${String(now).slice(0, 10)}`,
      category: 'TRANSFER',
      recipientTeamId: buyerTeamId,
      senderTeamId: winningBuyerId || null,
      senderName: 'Transferkammer',
      title: `Überboten: ${playerName} wechselt zu ${winnerTeam?.name || 'einem Konkurrenten'}`,
      body: `Deine offene Verhandlung (${channelLabel}) für ${playerName} wurde automatisch als OUTBID geschlossen, da ${winnerTeam?.name || 'ein anderer Verein'} den Transfer abgeschlossen hat.`,
      resolved: true,
      status: 'OUTBID',
      actions: [],
      metadata: { playerId, playerName, winningBuyerId, status: 'OUTBID' },
      createdAt: now,
    });
  };

  // 1. Mail items
  for (const mail of nextLeague.mailItems ?? []) {
    if (!mail || mail.playerId !== playerId) continue;
    if (winningId && mail.id === winningId) continue;
    const st = String(mail.status || '').toUpperCase();
    if (['COMPLETED', 'DECLINED', 'EXPIRED', 'OUTBID', 'HIJACKED', 'ESCALATED_F2F'].includes(st)) continue;
    mail.status = 'OUTBID';
    mail.resolvedAt = now;
    mail.unread = false;
    mail.read = true;
    mail.body = `${mail.body || ''} — Verhandlung beendet (OUTBID): ${playerName} hat bei ${winnerTeam?.name || 'einem anderen Verein'} unterschrieben.`;
    cancelled.push({ channel: 'mail', id: mail.id, buyerTeamId: mail.buyerTeamId });
    notifyOutbidBuyer(mail.buyerTeamId, 'Schriftliches Angebot');
  }

  // 2. Agent negotiations
  for (const neg of nextLeague.agentNegotiations ?? []) {
    if (!neg || neg.playerId !== playerId) continue;
    if (winningId && neg.id === winningId) continue;
    const st = String(neg.status || '').toUpperCase();
    if (['COMPLETED', 'WALKED_AWAY', 'OUTBID', 'SIGNED'].includes(st)) continue;
    neg.status = 'OUTBID';
    neg.updatedAt = now;
    cancelled.push({ channel: 'agent', id: neg.id, buyerTeamId: neg.buyerTeamId });
    notifyOutbidBuyer(neg.buyerTeamId, 'Berater-Verhandlung');
  }

  // 3. Calls
  for (const call of nextLeague.calls ?? []) {
    if (!call || !['ringing', 'negotiating'].includes(call.status)) continue;
    if (winningId && call.id === winningId) continue;
    const lastOffer = call.offers?.at(-1);
    const matchesPlayer = lastOffer?.playerId === playerId || call.playerId === playerId;
    if (!matchesPlayer) continue;
    call.status = 'ended';
    call.reason = 'OUTBID';
    call.updatedAt = now;
    if (lastOffer && ['pending', 'pending_response'].includes(lastOffer.status)) {
      lastOffer.status = 'outbid';
    }
    cancelled.push({ channel: 'call', id: call.id, buyerTeamId: lastOffer?.buyerTeamId || call.callerTeamId });
    notifyOutbidBuyer(lastOffer?.buyerTeamId || call.callerTeamId, 'Live-Verhandlung');
  }

  // 4. Face-to-Face sessions
  for (const session of nextLeague.faceToFaceSessions ?? []) {
    if (!session || session.playerId !== playerId) continue;
    if (winningId && session.id === winningId) continue;
    if (!['active', 'awaiting_consent'].includes(session.status)) continue;
    session.status = 'outbid';
    session.paperOpen = false;
    session.updatedAt = now;
    session.lastExecutiveLine = `Verhandlung beendet: ${playerName} hat bereits bei ${winnerTeam?.name || 'einem anderen Verein'} unterschrieben.`;
    cancelled.push({ channel: 'face2face', id: session.id, buyerTeamId: session.buyerTeamId });
    notifyOutbidBuyer(session.buyerTeamId, 'Face-to-Face Büro');
  }

  // 5. Open bids (multiplayer-sync)
  for (const bid of nextLeague.openBids ?? []) {
    if (!bid || bid.playerId !== playerId) continue;
    if (winningId && bid.id === winningId) continue;
    const st = String(bid.status || '').toUpperCase();
    if (!['OPEN', 'COUNTERED', 'ACCEPTED_PENDING_RESOLUTION'].includes(st)) continue;
    bid.status = 'OUTBID';
    bid.resolvedAt = now;
    cancelled.push({ channel: 'openBid', id: bid.id, buyerTeamId: bid.buyerTeamId });
    notifyOutbidBuyer(bid.buyerTeamId, 'Transfergebot');
  }

  // 6. Pending actions (multiplayer-sync)
  for (const action of nextLeague.pendingActions ?? []) {
    if (!action || String(action.type || '').toUpperCase() !== 'TRANSFER_BID') continue;
    const p = action.payload || action;
    if (p.playerId !== playerId) continue;
    if (winningId && action.id === winningId) continue;
    const st = String(action.status || 'QUEUED').toUpperCase();
    if (!['QUEUED', 'PENDING'].includes(st)) continue;
    action.status = 'OUTBID';
    action.resolvedAt = now;
    cancelled.push({ channel: 'pendingAction', id: action.id, buyerTeamId: action.actorTeamId || p.buyerTeamId });
    notifyOutbidBuyer(action.actorTeamId || p.buyerTeamId, 'Vorgemerktes Gebot');
  }

  // 7. Pending rival deals (hijack radar)
  if (Array.isArray(nextLeague.pendingDeals)) {
    const before = nextLeague.pendingDeals.length;
    nextLeague.pendingDeals = nextLeague.pendingDeals.filter((d) => d.playerId !== playerId);
    if (nextLeague.pendingDeals.length < before) {
      cancelled.push({ channel: 'pendingDeal', id: playerId });
    }
  }

  // 8. Resolve open TRANSFER inbox messages for competing bids on this player
  for (const inbox of nextLeague.inboxMessages ?? []) {
    if (!inbox || String(inbox.category || '').toUpperCase() !== 'TRANSFER') continue;
    const metaPid = inbox.metadata?.playerId || inbox.playerId;
    if (metaPid !== playerId) continue;
    if (inbox.resolved || inbox.isResolved) continue;
    if (winningId && (inbox.metadata?.f2fSessionId === winningId || inbox.metadata?.mailItemId === winningId || inbox.metadata?.bidId === winningId)) {
      continue;
    }
    inbox.resolved = true;
    inbox.isResolved = true;
    inbox.status = 'OUTBID';
    inbox.resolvedAction = 'OUTBID';
    inbox.resolvedAt = now;
    inbox.actions = [];
  }

  return { cancelledCount: cancelled.length, cancelled, winningChannel };
}

export function cancelCompetingNegotiationsForPlayer(league, playerId, winningBuyerId, opts = {}) {
  if (!league || !playerId) return { league, cancelledCount: 0, cancelled: [] };
  const next = clone(league);
  const res = cancelCompetingNegotiationsForPlayerMutable(next, playerId, winningBuyerId, opts);
  return { league: next, ...res };
}

export function executeSwapPlayerMoveMutable(nextLeague, {
  swapPlayerId,
  fromTeamId,
  toTeamId,
  now = new Date().toISOString(),
} = {}) {
  if (!nextLeague || !swapPlayerId || !fromTeamId || !toTeamId || fromTeamId === toTeamId) {
    return { ok: false, error: 'Ungültiger Tauschspieler.' };
  }
  const swapPick = (nextLeague.draft?.picks ?? []).find((p) => p.playerId === swapPlayerId);
  if (!swapPick || swapPick.teamId !== fromTeamId) {
    return { ok: false, error: 'Der gewählte Tauschspieler gehört nicht mehr dem abgebenden Kader.' };
  }
  if (swapPick.onLoanFromTeamId) {
    return { ok: false, error: 'Ein ausgeliehener Spieler kann nicht als Tauschspieler transferiert werden.' };
  }
  const toTeam = findTeamAcrossTiers(nextLeague, toTeamId);
  if (!toTeam) {
    return { ok: false, error: 'Zielverein für Tauschspieler nicht gefunden.' };
  }

  creditSellerWageBudgetMutable(nextLeague, fromTeamId, swapPlayerId, 100);
  swapPick.previousTeamId = fromTeamId;
  swapPick.teamId = toTeam.id;
  swapPick.teamName = toTeam.name;
  swapPick.managerName = toTeam.managerName || toTeam.name;
  clearDepartedPlayerFromSquadMutable(nextLeague, fromTeamId, swapPlayerId);

  const swapValueM = round1Transfer(calculatePlayerMarketValue({
    rating: Number(swapPick.rating) || 78,
    position: swapPick.position || 'CM',
    age: swapPick.age ?? null,
  }));

  ensurePostTransferContractAndDynamics(nextLeague, {
    playerId: swapPlayerId,
    buyerTeamId: toTeam.id,
    fee: swapValueM,
    now,
    morale: 78,
    deductWageBudget: true,
  });

  cancelCompetingNegotiationsForPlayerMutable(nextLeague, swapPlayerId, toTeam.id, {
    now,
    winningChannel: 'swap',
  });

  return {
    ok: true,
    swapPick,
    swapValueM,
    swapPlayerName: swapPick.playerName || swapPick.name || swapPlayerId,
  };
}

function computeNextSeasonLabel(seasonLabel = '2026/27') {
  const m = String(seasonLabel || '').match(/^(\d{4})\/(\d{2})$/);
  if (m) {
    const startYear = Number(m[1]) + 1;
    const endShort = String((startYear + 1) % 100).padStart(2, '0');
    return `${startYear}/${endShort}`;
  }
  return '2027/28';
}

export function triggerReleaseClause(league, {
  buyerTeamId,
  playerId,
  now = new Date().toISOString(),
} = {}) {
  if (!league || !buyerTeamId || !playerId) {
    return { ok: false, league, error: 'Ungültige Anfrage für Ausstiegsklausel.' };
  }
  if (!isTransferWindowOpen(league)) {
    return { ok: false, league, error: getTransferWindowClosedError(league), windowClosed: true };
  }

  const pick = (league.draft?.picks ?? []).find((p) => p.playerId === playerId);
  if (!pick) return { ok: false, league, error: 'Spieler steht bei keinem Liga-Verein unter Vertrag.' };
  if (pick.teamId === buyerTeamId) return { ok: false, league, error: 'Dieser Spieler gehört bereits zu deinem Kader.' };
  if (pick.onLoanFromTeamId) return { ok: false, league, error: 'Für einen ausgeliehenen Spieler kann keine Ausstiegsklausel gezogen werden.' };

  const contract = league.contracts?.[playerId];
  const clauseFee = round1Transfer(Number(contract?.releaseClause || 0));
  if (!Number.isFinite(clauseFee) || clauseFee <= 0) {
    return { ok: false, league, error: 'Dieser Spieler besitzt keine aktive Ausstiegsklausel.' };
  }

  const buyer = findTeamAcrossTiers(league, buyerTeamId);
  const seller = findTeamAcrossTiers(league, pick.teamId);
  if (!buyer || !seller) return { ok: false, league, error: 'Beteiligter Verein nicht gefunden.' };

  const availableBudget = getAvailableTransferBudget(league, buyerTeamId, { excludePlayerId: playerId });
  if (Number.isFinite(buyer.budget) && (buyer.budget < clauseFee || availableBudget < clauseFee)) {
    return {
      ok: false,
      league,
      error: `Nicht genug Transferbudget für die Ausstiegsklausel (${clauseFee.toFixed(1)} Mio. EUR; verfügbar: ${availableBudget.toFixed(1)} Mio. EUR).`,
    };
  }

  const guardrails = checkTransferSquadGuardrails(league, seller.id, buyer.id);
  if (!guardrails.ok) {
    return { ok: false, league, error: guardrails.error };
  }

  const next = clone(league);
  const nextPick = next.draft.picks.find((p) => p.playerId === playerId);
  const nextBuyer = findTeamAcrossTiers(next, buyerTeamId);
  const nextSeller = findTeamAcrossTiers(next, seller.id);
  const dateIso = String(next.currentDate || now).slice(0, 10);

  if (Number.isFinite(nextBuyer.budget)) nextBuyer.budget = round1Transfer(Math.max(0, nextBuyer.budget - clauseFee));
  if (Number.isFinite(nextSeller.budget)) nextSeller.budget = round1Transfer(nextSeller.budget + clauseFee);
  creditSellerWageBudgetMutable(next, nextSeller.id, playerId, 100);

  nextPick.previousTeamId = nextSeller.id;
  nextPick.teamId = nextBuyer.id;
  nextPick.teamName = nextBuyer.name;
  nextPick.managerName = nextBuyer.managerName || nextBuyer.name;
  clearDepartedPlayerFromSquadMutable(next, nextSeller.id, playerId);

  const newContract = ensurePostTransferContractAndDynamics(next, {
    playerId,
    buyerTeamId: nextBuyer.id,
    fee: clauseFee,
    now,
    morale: 84,
  });

  const relRes = adjustClubRelationship(next, nextBuyer.id, nextSeller.id, -4, `Ausstiegsklausel für ${nextPick.playerName || playerId} gezogen`, {
    now,
    currentDate: dateIso,
  });
  next.clubRelationships = relRes.league.clubRelationships;

  const transferId = `rc-tr-${playerId}-${Date.now()}`;
  const transfer = {
    id: transferId,
    callId: transferId,
    channel: 'release_clause',
    isReleaseClause: true,
    playerId,
    playerName: nextPick.playerName || nextPick.name || playerId,
    position: nextPick.position || 'CM',
    rating: Number(nextPick.rating) || 80,
    sellerTeamId: nextSeller.id,
    sellerTeamName: nextSeller.name,
    buyerTeamId: nextBuyer.id,
    buyerTeamName: nextBuyer.name,
    fee: clauseFee,
    salary: newContract?.salary || 4.0,
    contractYears: newContract?.contractYears || 4,
    reason: `Ausstiegsklausel gezogen (${clauseFee.toFixed(1)} Mio. EUR)`,
    signedAt: now,
    at: now,
  };
  next.transfers ??= [];
  next.transfers.push(transfer);

  next.news ??= [];
  next.news.unshift({
    id: `news-rc-${transferId}`,
    date: dateIso,
    category: 'transfer',
    headline: `Ausstiegsklausel gezogen: ${transfer.playerName} wechselt für ${clauseFee.toFixed(1)} Mio. EUR zu ${nextBuyer.name}`,
    body: `${nextBuyer.name} hat die vertraglich festgelegte Ausstiegsklausel über ${clauseFee.toFixed(1)} Mio. EUR gezogen und ${transfer.playerName} von ${nextSeller.name} losgeeist.`,
    at: now,
  });

  if (nextSeller.managerType === 'human') {
    pushUnifiedTransferInboxMessage(next, {
      id: `inbox-rc-seller-${transferId}`,
      category: 'TRANSFER',
      recipientTeamId: nextSeller.id,
      senderTeamId: nextBuyer.id,
      senderName: nextBuyer.name,
      title: `Ausstiegsklausel gezogen: ${transfer.playerName} verlässt ${nextSeller.name}`,
      body: `${nextBuyer.name} hat die Ausstiegsklausel über ${clauseFee.toFixed(1)} Mio. EUR für ${transfer.playerName} aktiviert. Die Ablöse wurde eurem Transferbudget gutgeschrieben (Vereinsbeziehung -4).`,
      resolved: true,
      status: 'COMPLETED',
      metadata: { playerId, playerName: transfer.playerName, buyerTeamId: nextBuyer.id, sellerTeamId: nextSeller.id, fee: clauseFee, channel: 'release_clause' },
      createdAt: now,
    });
  }
  if (nextBuyer.managerType === 'human') {
    pushUnifiedTransferInboxMessage(next, {
      id: `inbox-rc-buyer-${transferId}`,
      category: 'TRANSFER',
      recipientTeamId: nextBuyer.id,
      senderTeamId: nextSeller.id,
      senderName: 'Transferkammer',
      title: `Transfer perfekt (Ausstiegsklausel): ${transfer.playerName} unterschreibt!`,
      body: `${transfer.playerName} wechselt per Ausstiegsklausel (${clauseFee.toFixed(1)} Mio. EUR) von ${nextSeller.name} zu ${nextBuyer.name}. Vertrag über ${newContract?.contractYears || 4} Jahre (${(newContract?.salary || 4).toFixed(1)} Mio. EUR/J.) hinterlegt.`,
      resolved: true,
      status: 'COMPLETED',
      metadata: { playerId, playerName: transfer.playerName, buyerTeamId: nextBuyer.id, sellerTeamId: nextSeller.id, fee: clauseFee, channel: 'release_clause' },
      createdAt: now,
    });
  }

  cancelCompetingNegotiationsForPlayerMutable(next, playerId, nextBuyer.id, {
    now,
    winningChannel: 'release_clause',
    winningId: transferId,
  });

  return {
    ok: true,
    league: next,
    transfer,
    releaseClause: clauseFee,
    contract: newContract,
    relationship: relRes.relationship,
  };
}

export function createLoanTransfer(league, {
  borrowerTeamId,
  playerId,
  loanFee = 0,
  optionToBuyFee = 0,
  wageSharePct = 70,
  now = new Date().toISOString(),
} = {}) {
  if (!league || !borrowerTeamId || !playerId) {
    return { ok: false, league, error: 'Ungültige Leih-Anfrage.' };
  }
  if (!isTransferWindowOpen(league)) {
    return { ok: false, league, error: getTransferWindowClosedError(league), windowClosed: true };
  }

  const pick = (league.draft?.picks ?? []).find((p) => p.playerId === playerId);
  if (!pick) return { ok: false, league, error: 'Spieler nicht im Kaderpool gefunden.' };
  if (pick.teamId === borrowerTeamId) return { ok: false, league, error: 'Du kannst keinen eigenen Spieler ausleihen.' };
  if (pick.onLoanFromTeamId) return { ok: false, league, error: 'Dieser Spieler ist bereits ausgeliehen.' };

  const borrower = findTeamAcrossTiers(league, borrowerTeamId);
  const lender = findTeamAcrossTiers(league, pick.teamId);
  if (!borrower || !lender) return { ok: false, league, error: 'Beteiligter Verein nicht gefunden.' };

  const cleanLoanFee = round1Transfer(Math.max(0, Number(loanFee) || 0));
  const cleanOptionFee = round1Transfer(Math.max(0, Number(optionToBuyFee) || 0));
  const cleanWageShare = Math.max(20, Math.min(100, Math.round(Number(wageSharePct) || 70)));

  const availableBudget = getAvailableTransferBudget(league, borrowerTeamId, { excludePlayerId: playerId });
  if (Number.isFinite(borrower.budget) && (borrower.budget < cleanLoanFee || availableBudget < cleanLoanFee)) {
    return {
      ok: false,
      league,
      error: `Nicht genug Transferbudget für die Leihgebühr (${cleanLoanFee.toFixed(1)} Mio. EUR; verfügbar: ${availableBudget.toFixed(1)} Mio. EUR).`,
    };
  }

  const guardrails = checkTransferSquadGuardrails(league, lender.id, borrower.id);
  if (!guardrails.ok) {
    return { ok: false, league, error: guardrails.error };
  }

  const next = clone(league);
  const nextPick = next.draft.picks.find((p) => p.playerId === playerId);
  const nextBorrower = findTeamAcrossTiers(next, borrowerTeamId);
  const nextLender = findTeamAcrossTiers(next, lender.id);
  const dateIso = String(next.currentDate || now).slice(0, 10);
  const loanReturnSeason = computeNextSeasonLabel(next.season || '2026/27');

  if (Number.isFinite(nextBorrower.budget)) nextBorrower.budget = round1Transfer(Math.max(0, nextBorrower.budget - cleanLoanFee));
  if (Number.isFinite(nextLender.budget)) nextLender.budget = round1Transfer(nextLender.budget + cleanLoanFee);
  creditSellerWageBudgetMutable(next, nextLender.id, playerId, cleanWageShare);

  nextPick.previousTeamId = nextLender.id;
  nextPick.teamId = nextBorrower.id;
  nextPick.teamName = nextBorrower.name;
  nextPick.managerName = nextBorrower.managerName || nextBorrower.name;
  nextPick.isLoan = true;
  nextPick.onLoanFromTeamId = nextLender.id;
  nextPick.onLoanFromTeamName = nextLender.name;
  nextPick.loanFee = cleanLoanFee;
  nextPick.loanOptionFee = cleanOptionFee;
  nextPick.loanWageSharePct = cleanWageShare;
  nextPick.loanReturnSeason = loanReturnSeason;
  clearDepartedPlayerFromSquadMutable(next, nextLender.id, playerId);

  const loanContract = ensurePostTransferContractAndDynamics(next, {
    playerId,
    buyerTeamId: nextBorrower.id,
    fee: cleanLoanFee,
    now,
    onLoanFromTeamId: nextLender.id,
    onLoanFromTeamName: nextLender.name,
    loanOptionFee: cleanOptionFee,
    loanWageSharePct: cleanWageShare,
    loanReturnSeason,
    morale: 80,
  });

  const relRes = adjustClubRelationship(next, nextBorrower.id, nextLender.id, 2, `Leihgeschäft für ${nextPick.playerName || playerId} abgeschlossen`, {
    now,
    currentDate: dateIso,
  });
  next.clubRelationships = relRes.league.clubRelationships;

  const transferId = `loan-tr-${playerId}-${Date.now()}`;
  const loan = {
    id: transferId,
    playerId,
    playerName: nextPick.playerName || nextPick.name || playerId,
    borrowerTeamId: nextBorrower.id,
    borrowerTeamName: nextBorrower.name,
    onLoanFromTeamId: nextLender.id,
    onLoanFromTeamName: nextLender.name,
    loanFee: cleanLoanFee,
    loanOptionFee: cleanOptionFee,
    wageSharePct: cleanWageShare,
    loanReturnSeason,
    createdAt: now,
  };

  const transfer = {
    id: transferId,
    callId: transferId,
    channel: 'loan',
    isLoan: true,
    playerId,
    playerName: loan.playerName,
    position: nextPick.position || 'CM',
    rating: Number(nextPick.rating) || 80,
    sellerTeamId: nextLender.id,
    sellerTeamName: nextLender.name,
    buyerTeamId: nextBorrower.id,
    buyerTeamName: nextBorrower.name,
    fee: cleanLoanFee,
    loanOptionFee: cleanOptionFee,
    wageSharePct: cleanWageShare,
    loanReturnSeason,
    reason: `1-Saison-Leihe (Rückkehr ${loanReturnSeason}, Gehalt ${cleanWageShare}%${cleanOptionFee > 0 ? `, Kaufoption ${cleanOptionFee.toFixed(1)} Mio. EUR` : ''})`,
    signedAt: now,
    at: now,
  };
  next.transfers ??= [];
  next.transfers.push(transfer);

  next.news ??= [];
  next.news.unshift({
    id: `news-loan-${transferId}`,
    date: dateIso,
    category: 'transfer',
    headline: `Leihgeschäft perfekt: ${loan.playerName} auf Leihbasis zu ${nextBorrower.name}`,
    body: `${nextBorrower.name} leiht ${loan.playerName} für eine Saison von ${nextLender.name} aus (Leihgebühr: ${cleanLoanFee.toFixed(1)} Mio. EUR, Gehaltsanteil: ${cleanWageShare}%${cleanOptionFee > 0 ? `, Kaufoption: ${cleanOptionFee.toFixed(1)} Mio. EUR` : ''}).`,
    at: now,
  });

  if (nextBorrower.managerType === 'human') {
    pushUnifiedTransferInboxMessage(next, {
      id: `inbox-loan-buyer-${transferId}`,
      category: 'TRANSFER',
      recipientTeamId: nextBorrower.id,
      senderTeamId: nextLender.id,
      senderName: nextLender.name,
      title: `Leihe abgeschlossen: ${loan.playerName} verstärkt ${nextBorrower.name}`,
      body: `${loan.playerName} wechselt auf Leihbasis bis ${loanReturnSeason} von ${nextLender.name} zu euch (Gebühr ${cleanLoanFee.toFixed(1)} Mio. EUR, Gehalt ${cleanWageShare}%${cleanOptionFee > 0 ? `, Kaufoption ${cleanOptionFee.toFixed(1)} Mio. EUR` : ''}).`,
      resolved: true,
      status: 'COMPLETED',
      metadata: { playerId, playerName: loan.playerName, buyerTeamId: nextBorrower.id, sellerTeamId: nextLender.id, fee: cleanLoanFee, channel: 'loan' },
      createdAt: now,
    });
  }
  if (nextLender.managerType === 'human') {
    pushUnifiedTransferInboxMessage(next, {
      id: `inbox-loan-seller-${transferId}`,
      category: 'TRANSFER',
      recipientTeamId: nextLender.id,
      senderTeamId: nextBorrower.id,
      senderName: nextBorrower.name,
      title: `Spieler verliehen: ${loan.playerName} an ${nextBorrower.name}`,
      body: `${loan.playerName} spielt bis ${loanReturnSeason} auf Leihbasis bei ${nextBorrower.name} (Gebühr ${cleanLoanFee.toFixed(1)} Mio. EUR, Gehaltsanteil ${cleanWageShare}%).`,
      resolved: true,
      status: 'COMPLETED',
      metadata: { playerId, playerName: loan.playerName, buyerTeamId: nextBorrower.id, sellerTeamId: nextLender.id, fee: cleanLoanFee, channel: 'loan' },
      createdAt: now,
    });
  }

  cancelCompetingNegotiationsForPlayerMutable(next, playerId, nextBorrower.id, {
    now,
    winningChannel: 'loan',
    winningId: transferId,
  });

  return {
    ok: true,
    league: next,
    transfer,
    loan,
    contract: loanContract,
    relationship: relRes.relationship,
  };
}

export function getTransferMarketPhase(dateIso) {
  const raw = String(dateIso || '').trim();
  if (!raw) {
    return {
      isOpen: true,
      isDeadlineDay: false,
      windowName: 'Sommerfenster',
      daysRemaining: 20,
      hoursRemaining: 480,
      closeDate: '2026-08-31',
      label: 'Sommerfenster geöffnet · Reguläre Phase',
      patienceMax: 4,
      priceMode: 'regular',
      responseTimeLabel: '1–3 Spieltage (7–21 Tage)',
      competitionRiskLabel: 'Hoch über Zeit · Hijacking erst nach News-Leak',
    };
  }
  const iso = raw.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    return {
      isOpen: false,
      isDeadlineDay: false,
      windowName: 'Geschlossen',
      daysRemaining: 0,
      hoursRemaining: 0,
      closeDate: null,
      label: 'Transferfenster geschlossen',
      patienceMax: 4,
      priceMode: 'closed',
      responseTimeLabel: '1–3 Spieltage (Vorverhandlung)',
      competitionRiskLabel: 'Hijacking erst nach News-Leak',
    };
  }

  const year = Number(iso.slice(0, 4));
  const month = Number(iso.slice(5, 7));
  const day = Number(iso.slice(8, 10));
  const isSummer = month === 7 || month === 8;
  const isWinter = month === 1;
  const isOpen = isSummer || isWinter;

  if (!isOpen) {
    return {
      isOpen: false,
      isDeadlineDay: false,
      windowName: 'Geschlossen',
      daysRemaining: 0,
      hoursRemaining: 0,
      closeDate: null,
      label: 'Transferfenster geschlossen (Vorverhandlungen möglich)',
      patienceMax: 4,
      priceMode: 'closed',
      responseTimeLabel: '1–3 Spieltage (Vorverhandlung)',
      competitionRiskLabel: 'Hijacking erst nach News-Leak',
    };
  }

  const windowName = isSummer ? 'Sommerfenster' : 'Winterfenster';
  const closeDate = isSummer ? `${year}-08-31` : `${year}-01-31`;
  const daysRemaining = Math.max(1, diffCalendarDays(iso, closeDate) + 1);
  const isDeadlineDay = (month === 8 && (day === 30 || day === 31)) || (month === 1 && (day === 30 || day === 31));

  let hoursRemaining = daysRemaining * 24;
  if (isDeadlineDay) {
    const timeMatch = raw.match(/T(\d{2}):/);
    const hourOfDay = timeMatch ? Math.min(23, Math.max(0, Number(timeMatch[1]))) : null;
    if (day === 30) {
      hoursRemaining = hourOfDay !== null ? Math.max(25, 48 - hourOfDay) : 48;
    } else {
      hoursRemaining = hourOfDay !== null ? Math.max(1, 24 - hourOfDay) : 18;
    }
  }

  if (isDeadlineDay) {
    return {
      isOpen: true,
      isDeadlineDay: true,
      windowName,
      daysRemaining,
      hoursRemaining,
      closeDate,
      label: `DEADLINE DAY LIVE · ${windowName} (${hoursRemaining}h verbleibend)`,
      patienceMax: 2,
      priceMode: 'deadline_volatile',
      responseTimeLabel: 'Sofort bis wenige Stunden',
      competitionRiskLabel: 'Geringer bei schnellem Abschluss · Hijacking im Fokus leichter',
    };
  }

  return {
    isOpen: true,
    isDeadlineDay: false,
    windowName,
    daysRemaining,
    hoursRemaining,
    closeDate,
    label: `${windowName} geöffnet · ${daysRemaining} Tage bis Deadline Day`,
    patienceMax: 4,
    priceMode: 'regular',
    responseTimeLabel: '1–3 Spieltage (7–21 Tage)',
    competitionRiskLabel: 'Hoch über Zeit · Hijacking erst nach News-Leak',
  };
}

export function computeOfferWaitWindow(seedText = '', dateIso = '2026-08-10') {
  const iso = normalizeDateIso(dateIso);
  const phase = getTransferMarketPhase(iso);
  if (phase.isDeadlineDay) {
    return {
      waitDays: 0,
      waitMatchdays: 0,
      respondAfterDate: iso,
    };
  }
  const h = deterministicHash(`wait|${seedText}|${iso}`);
  // 1–3 Spieltage = 7–21 calendar days
  const rawWaitDays = 7 + (h % 15);
  let waitDays = rawWaitDays;
  if (phase.isOpen && phase.closeDate) {
    const daysToClose = Math.max(1, diffCalendarDays(iso, phase.closeDate));
    if (daysToClose >= 7) {
      waitDays = Math.min(rawWaitDays, daysToClose);
    } else {
      waitDays = Math.max(1, daysToClose);
    }
  }
  const waitMatchdays = Math.max(1, Math.min(3, Math.ceil(waitDays / 7)));
  return {
    waitDays,
    waitMatchdays,
    respondAfterDate: addCalendarDays(iso, waitDays),
  };
}

export function acceptOffer(league, callId, managerTeamId, now = new Date().toISOString(), signatureMeta = null) {
  const call = findCall(league, callId);
  const offer = call?.offers?.at(-1);
  if (!call || call.status !== 'negotiating' || !offer || offer.status !== 'pending') return fail(league, 'Es gibt kein offenes Angebot.');
  if (!isParticipant(call, managerTeamId) || offer.fromTeamId === managerTeamId) return fail(league, 'Nur die Gegenseite kann dieses Angebot annehmen.');
  if (league?.currentDate && !isTransferWindowOpen(league)) {
    return fail(league, getTransferWindowClosedError(league));
  }
  const pick = league.draft?.picks?.find((entry) => entry.playerId === offer.playerId);
  if (!pick || pick.teamId !== offer.sellerTeamId) return fail(league, 'Der Spieler gehört nicht mehr dem verkaufenden Team.');
  if (pick.onLoanFromTeamId) return fail(league, 'Ein ausgeliehener Spieler kann nicht direkt verkauft werden.');
  const seller = teamFor(league, offer.sellerTeamId);
  const buyer = teamFor(league, offer.buyerTeamId);
  const availBuyerBudget = getAvailableTransferBudget(league, offer.buyerTeamId, { excludePlayerId: offer.playerId });
  if (!seller || !buyer || (Number.isFinite(buyer.budget) && (buyer.budget < offer.fee || availBuyerBudget < offer.fee))) {
    return fail(league, 'Das verfügbare Budget reicht nicht mehr für diesen Transfer.');
  }
  const squadGuard = checkTransferSquadGuardrails(league, seller.id, buyer.id);
  if (!squadGuard.ok) return fail(league, squadGuard.error);

  const next = clone(league);
  const nextCall = findCall(next, callId);
  const nextOffer = nextCall.offers.at(-1);
  const nextPick = next.draft.picks.find((entry) => entry.playerId === offer.playerId);
  const nextSeller = teamFor(next, offer.sellerTeamId);
  const nextBuyer = teamFor(next, offer.buyerTeamId);
  creditSellerWageBudgetMutable(next, nextSeller.id, nextPick.playerId, 100);
  nextPick.previousTeamId = nextPick.teamId;
  nextPick.teamId = nextBuyer.id;
  nextPick.teamName = nextBuyer.name;
  nextPick.managerName = nextBuyer.managerName || nextBuyer.name;
  clearDepartedPlayerFromSquadMutable(next, nextSeller.id, nextPick.playerId);
  if (Number.isFinite(nextBuyer.budget)) nextBuyer.budget = round1Transfer(Math.max(0, nextBuyer.budget - offer.fee));
  if (Number.isFinite(nextSeller.budget)) nextSeller.budget = round1Transfer(nextSeller.budget + offer.fee);
  nextOffer.status = 'accepted';
  nextCall.status = 'completed';
  nextCall.updatedAt = now;
  const savedSignatures = nextCall.customSignatures ?? {};
  if (signatureMeta && typeof signatureMeta === 'object') {
    savedSignatures[managerTeamId] = {
      ...(savedSignatures[managerTeamId] || {}),
      ...signatureMeta,
    };
  }
  next.transfers ??= [];
  next.transfers.push({
    callId,
    playerId: nextPick.playerId,
    playerName: nextPick.playerName || nextPick.name,
    position: nextPick.position || offer.position || 'CM',
    rating: nextPick.rating || offer.rating || 80,
    sellerTeamId: nextSeller.id,
    sellerTeamName: nextSeller.name,
    buyerTeamId: nextBuyer.id,
    buyerTeamName: nextBuyer.name,
    fee: offer.fee,
    reason: offer.reason || nextCall.reason || '',
    signedAt: now,
    signatures: [nextSeller, nextBuyer].map((team) => {
      const custom = savedSignatures[team.id];
      return {
        managerTeamId: team.id,
        managerName: team.managerName || team.name,
        signedAt: now,
        ...(custom?.pathData ? { pathData: custom.pathData } : {}),
        ...(Array.isArray(custom?.strokes) ? { strokes: custom.strokes } : {}),
        ...(Number.isFinite(custom?.durationMs) ? { durationMs: custom.durationMs } : {}),
      };
    }),
    at: now,
  });
  const boostedRel = adjustClubRelationship(next, nextBuyer.id, nextSeller.id, 3, 'Erfolgreicher Transfer abgeschlossen', {
    now,
    currentDate: next.currentDate || '',
  });
  next.clubRelationships = boostedRel.league.clubRelationships;
  ensurePostTransferContractAndDynamics(next, {
    playerId: nextPick.playerId,
    buyerTeamId: nextBuyer.id,
    fee: offer.fee,
    now,
    morale: 82,
  });
  cancelCompetingNegotiationsForPlayerMutable(next, nextPick.playerId, nextBuyer.id, {
    now,
    winningChannel: 'call',
    winningId: callId,
  });
  if (nextBuyer.managerType === 'human') {
    pushUnifiedTransferInboxMessage(next, {
      id: `inbox-call-done-buyer-${callId}`,
      category: 'TRANSFER',
      recipientTeamId: nextBuyer.id,
      senderTeamId: nextSeller.id,
      senderName: nextSeller.name,
      title: `Transfer abgeschlossen: ${nextPick.playerName || nextPick.name} wechselt zu ${nextBuyer.name}`,
      body: `${nextPick.playerName || nextPick.name} wechselt für ${Number(offer.fee).toFixed(1)} Mio. EUR von ${nextSeller.name} zu ${nextBuyer.name}.`,
      resolved: true,
      status: 'COMPLETED',
      metadata: { playerId: nextPick.playerId, playerName: nextPick.playerName || nextPick.name, buyerTeamId: nextBuyer.id, sellerTeamId: nextSeller.id, fee: offer.fee },
      createdAt: now,
    });
  }
  if (nextSeller.managerType === 'human') {
    pushUnifiedTransferInboxMessage(next, {
      id: `inbox-call-done-seller-${callId}`,
      category: 'TRANSFER',
      recipientTeamId: nextSeller.id,
      senderTeamId: nextBuyer.id,
      senderName: nextBuyer.name,
      title: `Verkauf abgeschlossen: ${nextPick.playerName || nextPick.name} wechselt zu ${nextBuyer.name}`,
      body: `${nextBuyer.name} hat ${nextPick.playerName || nextPick.name} für ${Number(offer.fee).toFixed(1)} Mio. EUR verpflichtet.`,
      resolved: true,
      status: 'COMPLETED',
      metadata: { playerId: nextPick.playerId, playerName: nextPick.playerName || nextPick.name, buyerTeamId: nextBuyer.id, sellerTeamId: nextSeller.id, fee: offer.fee },
      createdAt: now,
    });
  }
  return { league: next, call: nextCall, transfer: next.transfers.at(-1) };
}

export function recordCallSignature(league, callId, managerTeamId, signatureData = {}) {
  const call = findCall(league, callId);
  if (!call) return fail(league, 'Anruf nicht gefunden.');
  const next = clone(league);
  const nextCall = findCall(next, callId);
  const svgPath = String(signatureData.svgPath || signatureData.pathData || '');
  nextCall.customSignatures ??= {};
  nextCall.customSignatures[managerTeamId] = {
    svgPath,
    pathData: svgPath,
    strokes: Array.isArray(signatureData.strokes) ? signatureData.strokes : [],
    durationMs: Number(signatureData.durationMs) || 1200,
    recordedAt: signatureData.signedAt || signatureData.recordedAt || new Date().toISOString(),
  };
  return { league: next, call: nextCall };
}

export function recordManagerSignature(league, callId, managerTeamId, signatureData = {}) {
  const next = clone(league);
  const transfer = (next.transfers ?? []).find((t) => (
    t.callId === callId
    || t.id === callId
    || t.sessionId === callId
    || t.faceToFaceSessionId === callId
  ));
  const nextCall = findCall(next, callId);
  if (!transfer && !nextCall) return fail(league, 'Transfer oder Anruf nicht gefunden.');
  const svgPath = String(signatureData.svgPath || signatureData.pathData || '');
  const strokes = Array.isArray(signatureData.strokes) ? signatureData.strokes : [];
  const signedAt = signatureData.signedAt || signatureData.recordedAt || new Date().toISOString();

  if (nextCall) {
    nextCall.customSignatures ??= {};
    nextCall.customSignatures[managerTeamId] = {
      svgPath,
      pathData: svgPath,
      strokes,
      durationMs: Number(signatureData.durationMs) || 1200,
      recordedAt: signedAt,
    };
  }

  if (transfer) {
    transfer.signatures ??= [];
    const existing = transfer.signatures.find((s) => s.managerTeamId === managerTeamId);
    if (existing) {
      existing.svgPath = svgPath;
      existing.pathData = svgPath;
      existing.strokes = strokes;
      existing.signedAt = signedAt;
    } else {
      const team = (next.teams ?? []).find((t) => t.id === managerTeamId);
      transfer.signatures.push({
        managerTeamId,
        managerName: team?.managerName || team?.name || managerTeamId,
        svgPath,
        pathData: svgPath,
        strokes,
        signedAt,
      });
    }
  }

  return { league: next, transfer, call: nextCall };
}

export function rankTeamsFromResults(teams, results = []) {
  const table = new Map(teams.map((team) => [team.id, {
    teamId: team.id,
    teamName: team.name,
    managerName: team.managerName || team.name,
    managerType: team.managerType || 'cpu',
    played: 0,
    wins: 0,
    draws: 0,
    losses: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    goalDifference: 0,
    points: 0,
    form: [],
  }]));
  for (const result of results) {
    if (!result || result.type === 'online-friendly' || result.isFriendly === true) continue;
    const home = table.get(result.homeId);
    const away = table.get(result.awayId);
    const homeScore = Number(result.homeScore ?? result.result?.home);
    const awayScore = Number(result.awayScore ?? result.result?.away);
    if (!home || !away || home === away || !Number.isInteger(homeScore) || !Number.isInteger(awayScore) || homeScore < 0 || awayScore < 0) continue;
    home.played += 1; away.played += 1;
    home.goalsFor += homeScore; home.goalsAgainst += awayScore;
    away.goalsFor += awayScore; away.goalsAgainst += homeScore;
    home.goalDifference = home.goalsFor - home.goalsAgainst;
    away.goalDifference = away.goalsFor - away.goalsAgainst;
    if (homeScore > awayScore) {
      home.wins += 1; away.losses += 1; home.points += 3;
      home.form.push('S'); away.form.push('N');
    } else if (homeScore < awayScore) {
      away.wins += 1; home.losses += 1; away.points += 3;
      home.form.push('N'); away.form.push('S');
    } else {
      home.draws += 1; away.draws += 1; home.points += 1; away.points += 1;
      home.form.push('U'); away.form.push('U');
    }
  }
  return [...table.values()]
    .map((row) => ({ ...row, form: row.form.slice(-5) }))
    .sort((a, b) => b.points - a.points || b.goalDifference - a.goalDifference || b.goalsFor - a.goalsFor || a.teamId.localeCompare(b.teamId))
    .map((row, index) => {
      const rank = index + 1;
      const qualification = rank <= 8 ? 'direct-knockout' : rank <= 24 ? 'playoff' : 'eliminated';
      return { ...row, rank, qualification };
    });
}

export function rosterNeedForTeam(league, teamId, targetSize = 18) {
  const count = (league.draft?.picks ?? []).filter((pick) => pick.teamId === teamId).length;
  return Math.max(0, Math.min(1, (targetSize - count) / targetSize));
}

export function cpuAnswersCall({ rank, teamCount, rosterNeed, budget, teamStrength, randomValue }) {
  if (!Number.isInteger(rank) || !Number.isInteger(teamCount) || teamCount < 1 || rank < 1 || rank > teamCount) return false;
  const urgency = teamCount === 1 ? 0 : (rank - 1) / (teamCount - 1);
  const need = Math.max(0, Math.min(1, Number(rosterNeed) || 0));
  const budgetFactor = Number.isFinite(budget) ? Math.max(-0.15, Math.min(0.15, (budget - 50) / 500)) : 0;
  const strengthFactor = Number.isFinite(teamStrength) && teamStrength > 0 ? Math.max(-0.15, Math.min(0.15, (82 - teamStrength) / 80)) : 0;
  const chance = Math.max(0.05, Math.min(0.95, 0.15 + 0.5 * urgency + 0.25 * need + budgetFactor + strengthFactor));
  return Number(randomValue) >= 0 && Number(randomValue) < chance;
}

export function normalizeCanonicalPosition(rawPosition = 'CM') {
  const raw = String(rawPosition || 'CM').toUpperCase().trim();
  const firstToken = raw.split(/[,/]/)[0].trim();
  if (firstToken === 'GK' || firstToken === 'TW') return 'GK';
  if (['CB', 'DC', 'IV', 'D (C)', 'D (LC)', 'D (RC)', 'D (RLC)'].includes(firstToken)) return 'CB';
  if (['LB', 'DL', 'LWB', 'LV', 'D (L)', 'WB (L)', 'D/WB (L)'].includes(firstToken)) return 'LB';
  if (['RB', 'DR', 'RWB', 'RV', 'D (R)', 'WB (R)', 'D/WB (R)', 'D (RL)'].includes(firstToken)) return 'RB';
  if (['DM', 'DMC', 'CDM', 'ZDM'].includes(firstToken) || firstToken.startsWith('DM')) return 'DM';
  if (['LW', 'AML', 'LM', 'LF', 'AM (L)', 'M (L)', 'AM (RL)'].includes(firstToken)) return 'LW';
  if (['RW', 'AMR', 'RM', 'RF', 'AM (R)', 'M (R)'].includes(firstToken)) return 'RW';
  if (['ST', 'CF', 'MS', 'ST (C)'].includes(firstToken) || raw.includes('ST')) return 'ST';
  return 'CM';
}

export const POSITION_TARGETS = {
  GK: 2,
  CB: 4,
  LB: 2,
  RB: 2,
  DM: 2,
  CM: 4,
  LW: 2,
  RW: 2,
  ST: 2,
};

export function getTierValuationMultiplier({
  rating = 80,
  age = null,
  potential = null,
  tier = 1,
  tierId = null,
} = {}) {
  const resolvedTier = tier === 2 || tierId === 'tier-2'
    ? 2
    : (tier === 3 || tierId === 'tier-3' ? 3 : 1);
  if (resolvedTier === 1) {
    return { tier: 1, multiplier: 1.0, youthPotentialBonus: 0, isYoungTalent: false };
  }
  const clamped = Math.max(60, Math.min(99, Number(rating) || 72));
  const baseTierMult = resolvedTier === 2 ? 0.60 : 0.42;
  const numericAge = Number(age);
  const numericPot = Number(potential);
  const isYoungTalent = Number.isFinite(numericAge) && numericAge > 0 && numericAge <= 22;

  if (!isYoungTalent) {
    return { tier: resolvedTier, multiplier: baseTierMult, youthPotentialBonus: 0, isYoungTalent: false };
  }

  const potGap = Number.isFinite(numericPot) ? Math.max(0, numericPot - clamped) : 6;
  const youthMultiplier = resolvedTier === 2
    ? Math.min(1.05, Number((0.84 + potGap * 0.02).toFixed(3)))
    : Math.min(0.95, Number((0.76 + potGap * 0.018).toFixed(3)));
  const youthPotentialBonus = potGap >= 5
    ? Math.round((potGap - 4) * (resolvedTier === 2 ? 1.35 : 1.05))
    : 0;

  return {
    tier: resolvedTier,
    multiplier: Math.max(baseTierMult, youthMultiplier),
    youthPotentialBonus,
    isYoungTalent: true,
  };
}

export function calculatePlayerMarketValue({
  rating = 80,
  position = 'CM',
  age = null,
  potential = null,
  tier = 1,
  tierId = null,
  sellerRosterCount = 15,
  sellerPositionCount = 2,
  dateIso = '',
  contractYearsRemaining = null,
  isSurplus = false,
  isStarOrWanted = false,
} = {}) {
  const clamped = Math.max(60, Math.min(99, Number(rating) || 80));
  const baseValuation = Math.max(8, Math.round((clamped - 62) * 1.6));
  // Elite tier bonus so top stars (85+) are sold at significantly higher fees
  const eliteBonus = clamped >= 85 ? Math.round(Math.pow(clamped - 83, 1.48) * 1.8) : 0;
  const posGroup = normalizeCanonicalPosition(position);
  const attackerBonus = ['ST', 'RW', 'LW'].includes(posGroup) && clamped >= 82 ? 4 : 0;
  const scarcityMultiplier = (sellerRosterCount < 8 || sellerPositionCount <= 1) ? 1.15 : 1;
  let baseValue = Math.max(8, Math.round((baseValuation + eliteBonus + attackerBonus) * scarcityMultiplier));

  const tierInfo = getTierValuationMultiplier({ rating: clamped, age, potential, tier, tierId });
  if (tierInfo.tier > 1) {
    const floorVal = tierInfo.isYoungTalent ? 4 : (tierInfo.tier === 3 ? 2 : 3);
    baseValue = Math.max(floorVal, Math.round(baseValue * tierInfo.multiplier) + tierInfo.youthPotentialBonus);
  }

  if (!dateIso) return baseValue;
  const phase = getTransferMarketPhase(dateIso);
  if (!phase.isDeadlineDay) return baseValue;
  return evaluateTransferMarketPrice({
    rating: clamped,
    position: posGroup,
    sellerRosterCount,
    sellerPositionCount,
    dateIso,
    contractYearsRemaining,
    isSurplus,
    isStarOrWanted,
    baseValueOverride: baseValue,
  }).adjustedValue;
}

export function evaluateTransferMarketPrice({
  rating = 80,
  position = 'CM',
  sellerRosterCount = 15,
  sellerPositionCount = 2,
  dateIso = '',
  contractYearsRemaining = null,
  isSurplus = false,
  isStarOrWanted = false,
  baseValueOverride = null,
} = {}) {
  const clamped = Math.max(60, Math.min(99, Number(rating) || 80));
  const baseValue = Number.isFinite(baseValueOverride)
    ? baseValueOverride
    : calculatePlayerMarketValue({
        rating: clamped,
        position,
        sellerRosterCount,
        sellerPositionCount,
      });

  const phase = getTransferMarketPhase(dateIso);
  const expiringContract = Number.isFinite(contractYearsRemaining) && contractYearsRemaining <= 1;
  const surplusSignal = Boolean(isSurplus)
    || expiringContract
    || (sellerPositionCount >= 4 && clamped < 83)
    || (sellerRosterCount >= 24 && clamped < 79);
  const starSignal = Boolean(isStarOrWanted) || clamped >= 84 || sellerPositionCount <= 2;

  if (!phase.isDeadlineDay) {
    // Regular window: ~0.95x - 1.15x regular market value
    let multiplier = 1.0;
    if (surplusSignal && !isStarOrWanted) multiplier = 0.95;
    else if (starSignal && clamped >= 88) multiplier = 1.12;
    else if (starSignal) multiplier = 1.06;
    const adjustedValue = Math.max(6, Math.round(baseValue * multiplier));
    return {
      baseValue,
      adjustedValue,
      multiplier,
      regime: 'regular',
      regimeLabel: 'Regulärer Marktwert',
      isDeadlineDay: false,
    };
  }

  // Deadline Day: Panik-Kauf (1.25x - 1.55x) or Notverkauf (0.60x - 0.80x)
  if (surplusSignal && !isStarOrWanted) {
    let multiplier = 0.74;
    if (expiringContract && isSurplus) multiplier = 0.64;
    else if (expiringContract) multiplier = 0.68;
    else if (isSurplus) multiplier = 0.72;
    const adjustedValue = Math.max(5, Math.round(baseValue * multiplier));
    return {
      baseValue,
      adjustedValue,
      multiplier,
      regime: 'fire_sale',
      regimeLabel: 'Notverkauf (Deadline Day)',
      isDeadlineDay: true,
    };
  }

  let multiplier = 1.32;
  if (clamped >= 90 || (isStarOrWanted && sellerPositionCount <= 1)) multiplier = 1.50;
  else if (clamped >= 87 || isStarOrWanted) multiplier = 1.40;
  else if (clamped >= 84) multiplier = 1.32;
  else multiplier = 1.26;
  const adjustedValue = Math.max(10, Math.round(baseValue * multiplier));
  return {
    baseValue,
    adjustedValue,
    multiplier,
    regime: 'panic_buy',
    regimeLabel: 'Panik-Kauf (Deadline Day)',
    isDeadlineDay: true,
  };
}

export function evaluateCpuOfferResponse({
  playerRating = 80,
  position = 'CM',
  fee = 0,
  sellerRosterCount = 10,
  sellerPositionCount = 2,
  offerRound = 1,
  requireMultiRound = false,
  dateIso = '',
  contractYearsRemaining = null,
  isSurplus = false,
  isStarOrWanted = false,
  patienceRemaining = null,
  clubRelationship = null,
  relationshipScore = null,
  league = null,
  buyerTeamId = '',
  sellerTeamId = '',
} = {}) {
  if (sellerRosterCount <= 3) {
    return { decision: 'decline', reason: 'Kader zu klein für einen Verkauf' };
  }

  let resolvedRel = null;
  if (clubRelationship && typeof clubRelationship === 'object' && Number.isFinite(Number(clubRelationship.priceMod))) {
    resolvedRel = clubRelationship;
  } else if (relationshipScore !== null && relationshipScore !== undefined && Number.isFinite(Number(relationshipScore))) {
    resolvedRel = getClubRelationshipFromScore(Number(relationshipScore));
  } else if (league && buyerTeamId && sellerTeamId) {
    resolvedRel = getClubRelationship(league, buyerTeamId, sellerTeamId);
  }
  const relPriceMod = resolvedRel ? resolvedRel.priceMod : 1.0;
  const relPatienceMod = resolvedRel ? (resolvedRel.patienceMod || 0) : 0;
  const relMeta = resolvedRel ? { clubRelationship: resolvedRel } : {};

  if (dateIso) {
    const phase = getTransferMarketPhase(dateIso);
    const pricing = evaluateTransferMarketPrice({
      rating: playerRating,
      position,
      sellerRosterCount,
      sellerPositionCount,
      dateIso,
      contractYearsRemaining,
      isSurplus,
      isStarOrWanted,
    });
    const askingPrice = relPriceMod !== 1.0
      ? Math.max(1, Math.round(pricing.adjustedValue * relPriceMod))
      : pricing.adjustedValue;
    const maxPatience = Math.max(1, phase.patienceMax + relPatienceMod);
    const currentPatience = Number.isFinite(patienceRemaining)
      ? Math.max(0, Math.round(patienceRemaining))
      : Math.max(0, maxPatience - Math.max(0, offerRound - 1));

    if (phase.isDeadlineDay) {
      if (fee >= askingPrice) {
        return {
          decision: 'accept',
          askingPrice,
          baseMarketValue: pricing.baseValue,
          priceRegime: pricing.regime,
          priceRegimeLabel: pricing.regimeLabel,
          patienceRemaining: currentPatience,
          maxPatience,
          isDeadlineDay: true,
          stageLabel: `Deadline Day Sofort-Einigung (${pricing.regimeLabel})`,
          ...relMeta,
        };
      }
      // Deadline Day: Low AI patience (max 1-2 rounds), instant collapse on lowball bids (< 80% asking)
      if (fee < askingPrice * 0.80 || offerRound >= 2 || currentPatience <= 1) {
        return {
          decision: 'decline',
          askingPrice,
          baseMarketValue: pricing.baseValue,
          priceRegime: pricing.regime,
          priceRegimeLabel: pricing.regimeLabel,
          patienceRemaining: 0,
          maxPatience,
          isDeadlineDay: true,
          walkedAway: true,
          reason: fee < askingPrice * 0.80
            ? 'Deadline Day: Zu niedriges Gebot — Verein bricht Verhandlungen sofort ab!'
            : 'Deadline Day: Geduld der KI erschöpft (max. 1–2 Runden) — Deal geplatzt!',
          ...relMeta,
        };
      }
      const counterFee = Math.max(askingPrice, Math.round(fee + Math.max(2, (askingPrice - fee) * 0.85)));
      return {
        decision: 'counter',
        counterFee,
        askingPrice,
        baseMarketValue: pricing.baseValue,
        priceRegime: pricing.regime,
        priceRegimeLabel: pricing.regimeLabel,
        patienceRemaining: Math.max(1, currentPatience - 1),
        maxPatience,
        isDeadlineDay: true,
        stageLabel: `Deadline Day · Letzte Chance (${pricing.regimeLabel} · Geduld: 1/${maxPatience})`,
        ...relMeta,
      };
    }

    // Outside Deadline Day: High AI patience (4-5 rounds), constructive counteroffers
    const blowoutPrice = Math.round(askingPrice * 1.25);
    if (fee >= blowoutPrice || (fee >= askingPrice && (!requireMultiRound || offerRound >= 2))) {
      return {
        decision: 'accept',
        askingPrice,
        baseMarketValue: pricing.baseValue,
        priceRegime: pricing.regime,
        priceRegimeLabel: pricing.regimeLabel,
        patienceRemaining: currentPatience,
        maxPatience,
        isDeadlineDay: false,
        stageLabel: fee >= blowoutPrice
          ? 'Sofort-Freigabe durch Top-Gebot'
          : `Einigung erzielt (Runde ${offerRound}/${maxPatience})`,
        ...relMeta,
      };
    }

    const nextPatience = Math.max(0, currentPatience - 1);
    const maxRoundsLimit = Math.max(2, maxPatience + 1);
    if (currentPatience <= 0 || offerRound >= maxRoundsLimit || (offerRound >= 3 && fee < askingPrice * 0.45)) {
      return {
        decision: 'decline',
        askingPrice,
        baseMarketValue: pricing.baseValue,
        priceRegime: pricing.regime,
        priceRegimeLabel: pricing.regimeLabel,
        patienceRemaining: 0,
        maxPatience,
        isDeadlineDay: false,
        walkedAway: true,
        reason: 'Geduld der KI nach mehreren Verhandlungsrunden erschöpft.',
        ...relMeta,
      };
    }

    const roundGapFactor = Math.max(0.35, 0.72 - (offerRound - 1) * 0.12);
    const constructiveCounter = Math.max(
      askingPrice,
      Math.round(Number(fee || 0) + Math.max(2, (askingPrice - Number(fee || 0)) * roundGapFactor)),
    );
    return {
      decision: 'counter',
      counterFee: constructiveCounter,
      askingPrice,
      baseMarketValue: pricing.baseValue,
      priceRegime: pricing.regime,
      priceRegimeLabel: pricing.regimeLabel,
      patienceRemaining: nextPatience,
      maxPatience,
      isDeadlineDay: false,
      stageLabel: `Runde ${offerRound}/${maxPatience} · Konstruktives Gegenangebot (Geduld: ${nextPatience}/${maxPatience})`,
      ...relMeta,
    };
  }

  // Legacy default path (no dateIso supplied) — preserves existing unit tests 100%
  const baseAsking = calculatePlayerMarketValue({
    rating: playerRating,
    position,
    sellerRosterCount,
    sellerPositionCount,
  });
  const askingPrice = relPriceMod !== 1.0 ? Math.max(1, Math.round(baseAsking * relPriceMod)) : baseAsking;

  if (requireMultiRound && offerRound === 1) {
    const blowoutPrice = Math.round(askingPrice * 1.25);
    if (fee >= blowoutPrice) {
      return {
        decision: 'accept',
        askingPrice,
        stageLabel: 'Sofort-Freigabe durch Ausstiegsklausel-Gebot',
        ...relMeta,
      };
    }
    const targetCounter = Math.max(askingPrice + 3, Math.round(askingPrice * 1.1), Math.round((askingPrice + Number(fee || 0)) * 0.6));
    return {
      decision: 'counter',
      counterFee: targetCounter,
      askingPrice,
      stageLabel: 'Runde 1/3 · Verein fordert höhere Ablöse & Weiterverkaufsbonus (Hijack-Fenster offen)',
      ...relMeta,
    };
  }

  if (requireMultiRound && offerRound === 2 && fee < askingPrice) {
    if (fee < askingPrice * 0.5) {
      return { decision: 'decline', askingPrice, reason: 'Angebot deutlich unter Marktwert', ...relMeta };
    }
    const round2Counter = Math.max(askingPrice, Math.round((askingPrice + Number(fee || 0)) / 2));
    return {
      decision: 'counter',
      counterFee: round2Counter,
      askingPrice,
      stageLabel: 'Runde 2/3 · Letztes Gegenangebot vor Vorvertrag',
      ...relMeta,
    };
  }

  if (fee >= askingPrice) {
    return { decision: 'accept', askingPrice, ...relMeta };
  }
  if (fee < askingPrice * 0.45 && offerRound >= 2) {
    return { decision: 'decline', askingPrice, ...relMeta };
  }
  const counterFee = Math.max(askingPrice, Math.round((askingPrice + Number(fee || 0)) / 2));
  return { decision: 'counter', counterFee: Math.max(askingPrice, counterFee), askingPrice, ...relMeta };
}

export function analyzeTeamPositionNeeds(league, teamId, players = []) {
  const playerMap = new Map((players ?? []).map((p) => [p.id, p]));
  const teamPicks = (league?.draft?.picks ?? []).filter((pick) => pick.teamId === teamId);
  const counts = Object.fromEntries(Object.keys(POSITION_TARGETS).map((pos) => [pos, 0]));
  const bestRatingByPos = Object.fromEntries(Object.keys(POSITION_TARGETS).map((pos) => [pos, 0]));
  const playersByPos = Object.fromEntries(Object.keys(POSITION_TARGETS).map((pos) => [pos, []]));

  for (const pick of teamPicks) {
    const rawPos = pick.position || playerMap.get(pick.playerId)?.position || 'CM';
    const pos = normalizeCanonicalPosition(rawPos);
    const rating = Number(pick.rating ?? playerMap.get(pick.playerId)?.rating ?? 75);
    counts[pos] = (counts[pos] || 0) + 1;
    if (rating > (bestRatingByPos[pos] || 0)) bestRatingByPos[pos] = rating;
    playersByPos[pos].push({ ...pick, canonicalPosition: pos, rating });
  }

  for (const pos of Object.keys(playersByPos)) {
    playersByPos[pos].sort((a, b) => b.rating - a.rating);
  }

  const missingPositions = Object.entries(POSITION_TARGETS)
    .map(([pos, target]) => {
      const count = counts[pos] || 0;
      const deficit = Math.max(0, target - count);
      const bestOvr = bestRatingByPos[pos] || 0;
      // Highest urgency when a position has 0 players (especially GK), then when below target depth, then weakest starter OVR
      const gkCritical = pos === 'GK' && count === 0 ? 50 : 0;
      const urgencyScore = (count === 0 ? 100 : 0) + gkCritical + deficit * 25 + Math.max(0, 88 - bestOvr);
      return { position: pos, count, target, deficit, bestOvr, urgencyScore };
    })
    .filter((entry) => entry.deficit > 0 || entry.bestOvr < 86)
    .sort((a, b) => b.urgencyScore - a.urgencyScore || a.position.localeCompare(b.position));

  const surplusPositions = Object.entries(POSITION_TARGETS)
    .map(([pos, target]) => ({
      position: pos,
      count: counts[pos] || 0,
      target,
      surplus: (counts[pos] || 0) - target,
      players: playersByPos[pos] || [],
    }))
    .filter((entry) => entry.count >= 2)
    .sort((a, b) => b.surplus - a.surplus || b.count - a.count);

  return {
    rosterSize: teamPicks.length,
    counts,
    bestRatingByPos,
    playersByPos,
    missingPositions,
    surplusPositions,
  };
}

function deterministicHash(seedText = '') {
  let hash = 2166136261;
  for (const ch of String(seedText)) {
    hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
  }
  return hash >>> 0 || 1;
}

export function simulateCpuTransferMarketStep(league, {
  players = [],
  seed = '',
  maxCpuToCpuDeals = 2,
  targetHumanTeamId = '',
  allowOutsideWindow = false,
  now = new Date().toISOString(),
} = {}) {
  if (!league || !Array.isArray(league.teams) || !(league.draft?.picks?.length)) {
    return { league, cpuTransfers: [], incomingCall: null };
  }
  const next = clone(league);
  next.calls ??= [];
  next.transfers ??= [];
  const windowOpen = isTransferWindowOpen(next.currentDate || '2026-08-01');
  const stepSeed = deterministicHash(`${seed}|${next.currentDate || '2026-08-01'}|${next.transfers.length}|${next.calls.length}`);

  const cpuTeams = next.teams.filter((t) => t.managerType === 'cpu');
  const cpuTransfers = [];

  // 1. Realistic CPU-to-CPU Transfers (finalized inside an open transfer window or manual test trigger)
  if ((windowOpen || allowOutsideWindow) && cpuTeams.length >= 2 && maxCpuToCpuDeals > 0) {
    const analysisByTeam = new Map(cpuTeams.map((team) => [team.id, analyzeTeamPositionNeeds(next, team.id, players)]));
    const buyers = [...cpuTeams]
      .filter((team) => (team.budget ?? 150) >= 18)
      .sort((a, b) => {
        const needA = analysisByTeam.get(a.id)?.missingPositions[0]?.urgencyScore ?? 0;
        const needB = analysisByTeam.get(b.id)?.missingPositions[0]?.urgencyScore ?? 0;
        return needB - needA || a.id.localeCompare(b.id);
      });

    const rotatedOffset = stepSeed % Math.max(1, buyers.length);
    const orderedBuyers = [...buyers.slice(rotatedOffset), ...buyers.slice(0, rotatedOffset)];
    const movedPlayerIds = new Set();

    for (const buyer of orderedBuyers) {
      if (cpuTransfers.length >= maxCpuToCpuDeals) break;
      const buyerNeeds = analyzeTeamPositionNeeds(next, buyer.id, players);
      let bestCandidate = null;
      let matchedNeed = null;

      for (const need of buyerNeeds.missingPositions) {
        const neededPos = need.position;
        for (const seller of cpuTeams) {
          if (seller.id === buyer.id) continue;
          const guard = checkTransferSquadGuardrails(next, seller.id, buyer.id);
          if (!guard.ok) continue;
          const sellerAnalysis = analyzeTeamPositionNeeds(next, seller.id, players);
          if (sellerAnalysis.rosterSize <= 11) continue;
          const posGroupPlayers = sellerAnalysis.playersByPos[neededPos] || [];
          if (posGroupPlayers.length < 2 && sellerAnalysis.rosterSize < 20) continue;
          const candidates = posGroupPlayers.length >= 2 ? posGroupPlayers.slice(1) : posGroupPlayers;
          for (const candidate of candidates) {
            if (movedPlayerIds.has(candidate.playerId)) continue;
            if (candidate.onLoanFromTeamId) continue;
            if (need.deficit === 0 && candidate.rating < need.bestOvr) continue;
            const fee = calculatePlayerMarketValue({
              rating: candidate.rating,
              position: neededPos,
              sellerRosterCount: sellerAnalysis.rosterSize,
              sellerPositionCount: posGroupPlayers.length,
            });
            if ((buyer.budget ?? 150) < fee) continue;
            if (!bestCandidate || candidate.rating > bestCandidate.candidate.rating) {
              bestCandidate = { seller, sellerAnalysis, candidate, fee, neededPos, posCount: posGroupPlayers.length };
              matchedNeed = need;
            }
          }
        }
        if (bestCandidate) break;
      }

      if (bestCandidate && matchedNeed) {
        const topNeed = matchedNeed;
        const { seller, candidate, fee, neededPos } = bestCandidate;
        const pickInDraft = next.draft.picks.find((p) => p.playerId === candidate.playerId);
        if (!pickInDraft || pickInDraft.onLoanFromTeamId) continue;
        creditSellerWageBudgetMutable(next, seller.id, pickInDraft.playerId, 100);
        pickInDraft.previousTeamId = seller.id;
        pickInDraft.teamId = buyer.id;
        pickInDraft.teamName = buyer.name;
        pickInDraft.managerName = buyer.managerName || buyer.name;
        pickInDraft.position = pickInDraft.position || neededPos;
        clearDepartedPlayerFromSquadMutable(next, seller.id, pickInDraft.playerId);

        buyer.budget = round1Transfer(Math.max(0, Number(buyer.budget ?? 150) - fee));
        seller.budget = round1Transfer(Number(seller.budget ?? 150) + fee);
        movedPlayerIds.add(pickInDraft.playerId);

        const reason = topNeed.count === 0
          ? `Vakante Position ${neededPos} geschlossen (OVR ${candidate.rating})`
          : `Kader-Upgrade auf ${neededPos} (OVR ${candidate.rating} · Marktwert ${fee} Mio.)`;

        const transferRecord = {
          callId: `cpu-deal-${next.currentDate || '2026'}-${pickInDraft.playerId}-${next.transfers.length + 1}`,
          playerId: pickInDraft.playerId,
          playerName: pickInDraft.playerName || pickInDraft.name,
          position: neededPos,
          rating: candidate.rating,
          sellerTeamId: seller.id,
          sellerTeamName: seller.name,
          buyerTeamId: buyer.id,
          buyerTeamName: buyer.name,
          fee,
          isCpuToCpu: true,
          reason,
          signedAt: now,
          signatures: [seller, buyer].map((team) => ({
            managerTeamId: team.id,
            managerName: team.managerName || team.name,
            signedAt: now,
          })),
          at: now,
        };
        next.transfers.push(transferRecord);
        ensurePostTransferContractAndDynamics(next, {
          playerId: pickInDraft.playerId,
          buyerTeamId: buyer.id,
          fee,
          now,
          morale: 80,
        });
        cancelCompetingNegotiationsForPlayerMutable(next, pickInDraft.playerId, buyer.id, {
          now,
          winningChannel: 'cpu_transfer',
          winningId: transferRecord.callId,
        });
        cpuTransfers.push(transferRecord);
      }
    }
  }

  // 2. Realistic CPU-to-Human Incoming Call & Offer (so the phone vibrates, pops open, and shows the Call Screen)
  const humanTeam = (targetHumanTeamId && next.teams.find((t) => t.id === targetHumanTeamId))
    || next.teams.find((t) => t.managerType === 'human');
  let incomingCall = null;

  if (humanTeam && cpuTeams.length > 0) {
    const existingRinging = next.calls.find(
      (c) => c.targetTeamId === humanTeam.id && c.status === 'ringing',
    );
    if (existingRinging) {
      incomingCall = existingRinging;
    } else {
      const hasActiveNegotiating = next.calls.some(
        (c) => isParticipant(c, humanTeam.id) && c.status === 'negotiating',
      );
      if (!hasActiveNegotiating || allowOutsideWindow) {
        if (allowOutsideWindow && hasActiveNegotiating) {
          for (const c of next.calls) {
            if (isParticipant(c, humanTeam.id) && c.status === 'negotiating') {
              c.status = 'ended';
              c.updatedAt = now;
            }
          }
        }
        const humanNeeds = analyzeTeamPositionNeeds(next, humanTeam.id, players);
        const cpuIndex = stepSeed % cpuTeams.length;
        const orderedCpu = [...cpuTeams.slice(cpuIndex), ...cpuTeams.slice(0, cpuIndex)];

        for (const cpuTeam of orderedCpu) {
          if ((cpuTeam.budget ?? 150) < 15) continue;
          const cpuNeeds = analyzeTeamPositionNeeds(next, cpuTeam.id, players);
          const wantedPos = cpuNeeds.missingPositions[0]?.position || 'ST';
          // Look for a player on the human team matching CPU's missing position, or human's top tradable player
          const humanCandidates = (humanNeeds.playersByPos[wantedPos]?.length
            ? humanNeeds.playersByPos[wantedPos]
            : Object.values(humanNeeds.playersByPos).flat()
          )
            .filter((p) => !p.onLoanFromTeamId)
            .sort((a, b) => b.rating - a.rating);

          const targetPick = humanCandidates[0];
          if (!targetPick) continue;
          const posCount = (humanNeeds.playersByPos[targetPick.canonicalPosition] || []).length;
          const fairFee = calculatePlayerMarketValue({
            rating: targetPick.rating,
            position: targetPick.canonicalPosition,
            sellerRosterCount: humanNeeds.rosterSize,
            sellerPositionCount: posCount,
          });
          const offerFee = Math.min(Number(cpuTeam.budget ?? 150), Math.max(10, fairFee));
          const callId = `cpu-call-${Date.now()}-${cpuTeam.id}-${humanTeam.id}`;
          const reason = cpuNeeds.counts[targetPick.canonicalPosition] === 0
            ? `${cpuTeam.name} sucht dringend Verstärkung auf ${targetPick.canonicalPosition} (OVR ${targetPick.rating})`
            : `${cpuTeam.name} bietet ${offerFee} Mio. € für Top-Spieler ${targetPick.playerName} (${targetPick.canonicalPosition} · OVR ${targetPick.rating})`;

          const newCall = {
            id: callId,
            callerTeamId: cpuTeam.id,
            callerTeamName: cpuTeam.name,
            callerManagerName: cpuTeam.managerName || cpuTeam.name,
            targetTeamId: humanTeam.id,
            targetTeamName: humanTeam.name,
            targetManagerName: humanTeam.managerName || humanTeam.name,
            status: 'ringing',
            initiatedByCpu: true,
            negotiationRound: 1,
            maxRounds: 3,
            reason,
            createdAt: now,
            offers: [
              {
                id: `${callId}-offer-1`,
                fromTeamId: cpuTeam.id,
                fromManagerName: cpuTeam.managerName || cpuTeam.name,
                sellerTeamId: humanTeam.id,
                buyerTeamId: cpuTeam.id,
                playerId: targetPick.playerId,
                playerName: targetPick.playerName || targetPick.name,
                position: targetPick.canonicalPosition,
                rating: targetPick.rating,
                fee: offerFee,
                reason,
                status: 'pending',
                createdAt: now,
              },
            ],
          };
          next.calls.push(newCall);
          incomingCall = newCall;
          break;
        }
      }
    }
  }

  const withHijacks = ensureHijackableDeals(next, players, { seed: `${seed}-hijack`, now });
  return { league: withHijacks.league, cpuTransfers, incomingCall, hijackableDeals: withHijacks.league.pendingDeals ?? [] };
}

const HIJACK_STAGES = [
  { round: 1, label: 'Runde 1/3 · Sondierung & Erstgebot' },
  { round: 2, label: 'Runde 2/3 · Ablöse-Poker & Klauseln' },
  { round: 3, label: 'Runde 3/3 · Medizincheck & Vorvertrag (Letzte Hijack-Chance)' },
];

export function ensureHijackableDeals(league, players = [], { seed = '', now = new Date().toISOString(), advanceExisting = false } = {}) {
  if (!league || !Array.isArray(league.teams) || !(league.draft?.picks?.length)) {
    return { league, deals: [] };
  }
  const next = clone(league);
  next.pendingDeals ??= [];

  const picksByPlayer = new Map((next.draft.picks ?? []).map((p) => [p.playerId, p]));
  const teamsById = new Map((next.teams ?? []).map((t) => [t.id, t]));

  // Keep only valid deals where the player still belongs to sellerTeamId
  const validExisting = [];
  for (const deal of next.pendingDeals) {
    const currentPick = picksByPlayer.get(deal.playerId);
    if (!currentPick || currentPick.teamId !== deal.sellerTeamId) continue;
    if (advanceExisting) {
      const nextRound = Math.min(3, (Number(deal.round) || 1) + 1);
      const stageMeta = HIJACK_STAGES.find((s) => s.round === nextRound) || HIJACK_STAGES[1];
      validExisting.push({
        ...deal,
        round: nextRound,
        stageLabel: stageMeta.label,
        updatedAt: now,
      });
    } else {
      validExisting.push(deal);
    }
  }

  next.pendingDeals = validExisting;

  const targetDealCount = 5;
  if (next.pendingDeals.length >= targetDealCount) {
    return { league: next, deals: next.pendingDeals };
  }

  const hSeed = deterministicHash(`${seed}|${next.currentDate || '2026-08-01'}|${next.pendingDeals.length}|${next.transfers?.length || 0}`);
  const usedPlayerIds = new Set(next.pendingDeals.map((d) => d.playerId));
  const topPicks = [...(next.draft.picks ?? [])]
    .filter((p) => (Number(p.rating) || 75) >= 79 && !usedPlayerIds.has(p.playerId))
    .sort((a, b) => (b.rating || 78) - (a.rating || 78));

  const allTeams = next.teams ?? [];
  let cursor = 0;

  while (next.pendingDeals.length < targetDealCount && cursor < topPicks.length && allTeams.length >= 2) {
    const idx = (hSeed + cursor * 7) % topPicks.length;
    cursor += 1;
    const pick = topPicks[idx];
    if (!pick || usedPlayerIds.has(pick.playerId)) continue;
    const seller = teamsById.get(pick.teamId);
    if (!seller) continue;
    const possibleBuyers = allTeams.filter((t) => t.id !== seller.id && (Number(t.budget ?? 150) >= 25));
    if (!possibleBuyers.length) continue;
    const buyer = possibleBuyers[(hSeed + cursor * 3) % possibleBuyers.length];
    const pos = normalizeCanonicalPosition(pick.position || 'CM');
    const marketValue = calculatePlayerMarketValue({ rating: pick.rating || 82, position: pos });
    const currentFee = Math.max(12, Math.round(marketValue * (0.94 + ((cursor % 3) * 0.04))));
    const hijackFee = Math.max(currentFee + 3, Math.round(currentFee * 1.1));
    const round = 1 + ((hSeed + cursor) % 3); // 1, 2, or 3
    const stageMeta = HIJACK_STAGES.find((s) => s.round === round) || HIJACK_STAGES[1];

    usedPlayerIds.add(pick.playerId);
    const dateIso = normalizeDateIso(next.currentDate || now);
    const phase = getTransferMarketPhase(dateIso);
    const dealIndex = next.pendingDeals.length;
    // First 3 radar deals (and all Deadline Day deals) represent leaked transfer rumors; extra deals in full leagues start secret
    const isLeaked = phase.isDeadlineDay || allTeams.length <= 3 || dealIndex < 3;
    next.pendingDeals.push({
      id: `hijack-deal-${pick.playerId}-${round}`,
      playerId: pick.playerId,
      playerName: pick.playerName || pick.name,
      position: pos,
      rating: Number(pick.rating) || 82,
      sellerTeamId: seller.id,
      sellerTeamName: seller.name,
      buyerTeamId: buyer.id,
      buyerTeamName: buyer.name,
      currentFee,
      hijackFee: phase.isDeadlineDay ? Math.max(currentFee + 2, Math.round(currentFee * 1.06)) : hijackFee,
      minHijackFee: phase.isDeadlineDay ? Math.max(currentFee + 2, Math.round(currentFee * 1.06)) : hijackFee,
      marketValue,
      round,
      maxRounds: phase.isDeadlineDay ? 2 : 4,
      patienceRemaining: phase.isDeadlineDay ? 2 : 4,
      maxPatience: phase.isDeadlineDay ? 2 : 4,
      isLeaked,
      leakedAt: isLeaked ? now : null,
      stageLabel: stageMeta.label,
      status: 'open',
      createdAt: now,
    });
  }

  return { league: next, deals: next.pendingDeals };
}

export function canHijackDeal(deal, dateIso = '') {
  if (!deal) {
    return {
      allowed: false,
      isDeadlineDay: false,
      reason: 'Diese Transferverhandlung ist bereits abgeschlossen oder nicht mehr verfügbar.',
    };
  }
  const phase = getTransferMarketPhase(dateIso);
  if (phase.isDeadlineDay) {
    return {
      allowed: true,
      isDeadlineDay: true,
      reason: 'Deadline Day: Deal steht im Medienfokus — Hijacking sofort möglich.',
    };
  }
  if (!deal.isLeaked) {
    return {
      allowed: false,
      isDeadlineDay: false,
      reason: 'Dieser Transfer ist noch geheim — Hijacking ist erst möglich, sobald Transfer-News durchsickern oder am Deadline Day.',
    };
  }
  return {
    allowed: true,
    isDeadlineDay: false,
    reason: 'Transfer-News durchgesickert — Hijacking freigeschaltet.',
  };
}

function buildTransferLeakNewsItem(deal, { dateIso, now, isRushLeak = false } = {}) {
  const fee = Number(deal.fee ?? deal.currentFee ?? 0);
  const feeText = fee.toLocaleString('de-DE');
  const buyerName = deal.buyerTeamName || 'Interessent';
  const sellerName = deal.sellerTeamName || 'Abgebender Verein';
  const playerName = deal.playerName || 'Transferziel';
  const id = `transfer-leak-${deal.id || deal.playerId}-${dateIso}${isRushLeak ? '-rush' : ''}`;
  return {
    id,
    type: 'transfer-leak',
    category: 'transfers',
    authorName: 'Fabrizio Career · Transfer-Leak',
    authorHandle: '@career_transferdesk',
    authorAvatar: 'TL',
    verified: true,
    badge: isRushLeak ? 'EILMELDUNG · DRUCK-LEAK' : 'TRANSFER-GERÜCHT · LEAK',
    dealId: deal.id,
    playerId: deal.playerId,
    playerName,
    sellerTeamId: deal.sellerTeamId,
    sellerTeamName: sellerName,
    buyerTeamId: deal.buyerTeamId,
    buyerTeamName: buyerName,
    fee,
    isRushLeak,
    createdAt: now,
    teamIds: [deal.sellerTeamId, deal.buyerTeamId].filter(Boolean),
    likes: [],
    reposts: [],
    comments: [],
    text: isRushLeak
      ? `EXKLUSIV-LEAK: ${buyerName} macht Druck im Poker um ${playerName} (${sellerName}, ${feeText} Mio. EUR)! Durch die Eile sind Details durchgesickert — Rivalen können den Deal jetzt hijacken! #TransferLeak #HijackAlarm`
      : `TRANSFER-LEAK: Geheime Gespräche zwischen ${buyerName} und ${sellerName} über ${playerName} (${feeText} Mio. EUR) sind durchgesickert! Andere Vereine prüfen nun ein Hijack-Gebot. #TransferLeak #Gerüchte`,
  };
}

function registerLeakedDealForHijack(league, deal, now) {
  league.pendingDeals ??= [];
  const existing = league.pendingDeals.find((d) => d.sourceMailId === deal.id || (d.playerId === deal.playerId && d.buyerTeamId === deal.buyerTeamId));
  if (existing) {
    existing.isLeaked = true;
    existing.leakedAt ||= now;
    existing.currentFee = Number(deal.fee ?? existing.currentFee ?? 25);
    return existing;
  }
  const currentFee = Math.max(5, Number(deal.fee ?? deal.currentFee ?? 25));
  const phase = getTransferMarketPhase(league.currentDate || now);
  const hijackFee = phase.isDeadlineDay
    ? Math.max(currentFee + 2, Math.round(currentFee * 1.06))
    : Math.max(currentFee + 3, Math.round(currentFee * 1.1));
  const entry = {
    id: `leaked-${deal.id || deal.playerId}`,
    sourceMailId: deal.id || null,
    playerId: deal.playerId,
    playerName: deal.playerName || 'Spieler',
    position: normalizeCanonicalPosition(deal.position || 'CM'),
    rating: Number(deal.rating) || 80,
    sellerTeamId: deal.sellerTeamId,
    sellerTeamName: deal.sellerTeamName || teamFor(league, deal.sellerTeamId)?.name || 'Verein',
    buyerTeamId: deal.buyerTeamId,
    buyerTeamName: deal.buyerTeamName || teamFor(league, deal.buyerTeamId)?.name || 'Verein',
    currentFee,
    hijackFee,
    minHijackFee: hijackFee,
    marketValue: Number(deal.marketValue) || currentFee,
    round: Number(deal.negotiationRound) || 1,
    maxRounds: phase.patienceMax,
    patienceRemaining: Number.isFinite(deal.patienceRemaining) ? deal.patienceRemaining : phase.patienceMax,
    maxPatience: Number.isFinite(deal.maxPatience) ? deal.maxPatience : phase.patienceMax,
    isLeaked: true,
    leakedAt: deal.leakedAt || now,
    stageLabel: 'NEWS DURCHGESICKERT · Hijack-Fenster geöffnet',
    status: 'open',
    createdAt: now,
  };
  league.pendingDeals.unshift(entry);
  return entry;
}

function createInlineStage2AgentSession(league, {
  buyerTeamId,
  sellerTeamId,
  playerId,
  playerName,
  position = 'CM',
  rating = 80,
  agreedFee = 25,
  mailId = '',
  now = new Date().toISOString(),
}) {
  const buyer = teamFor(league, buyerTeamId);
  const seller = teamFor(league, sellerTeamId);
  const h = deterministicHash(`agent:${playerId}`);
  const agentNames = [
    'Jorge Mendes-Silva',
    'Mino Raiola-Rossi',
    'Pini Zahavi-Stein',
    'Volker Struth-Berg',
    'Jonathan Barnett-Cole',
    'Rafaela Pimenta-Luz',
  ];
  const agentName = agentNames[h % agentNames.length];
  const baseSalary = Math.max(1.5, Number(((Math.max(10, Number(agreedFee) || 25) * 0.11)).toFixed(1)));
  const targetSalary = Number((baseSalary * 1.05).toFixed(1));
  const targetBonus = Math.max(1.0, Number((targetSalary * 0.65).toFixed(1)));
  const targetYears = rating >= 87 ? 4 : 3;
  const preferredRole = rating >= 86
    ? 'Schluesselspieler'
    : rating >= 81
      ? 'Stammspieler'
      : rating >= 76
        ? 'Rotationsspieler'
        : 'Perspektivspieler';

  return {
    id: `agent-neg-${Date.now()}-${playerId}`,
    mode: 'TRANSFER',
    mailId,
    playerId,
    playerName,
    position,
    rating,
    buyerTeamId,
    buyerTeamName: buyer?.name || '',
    sellerTeamId,
    sellerTeamName: seller?.name || '',
    agreedFee: Number(agreedFee) || 0,
    agentName,
    agentStyle: 'Ausgewogen',
    patience: 100,
    patienceDrop: 25,
    demandedSalary: targetSalary,
    minAcceptableSalary: Number((targetSalary * 0.91).toFixed(1)),
    demandedYears: targetYears,
    demandedBonus: targetBonus,
    demandedRole: preferredRole,
    offeredSalary: targetSalary,
    offeredYears: targetYears,
    offeredBonus: targetBonus,
    offeredRole: preferredRole,
    status: 'NEGOTIATING',
    agentFeedback: `Berater ${agentName}: „Mein Klient ${playerName} stellt sich ${targetSalary} Mio. EUR Jahresgehalt, ${targetYears} Jahre Laufzeit und die Rolle als ${preferredRole} vor.“`,
    createdAt: now,
  };
}

function getSellerPlayerContext(league, sellerTeamId, playerId, fallbackPosition = 'CM', fallbackRating = 80) {
  const picks = (league?.draft?.picks ?? []).filter((p) => p.teamId === sellerTeamId);
  const pos = normalizeCanonicalPosition(fallbackPosition);
  const sellerPositionCount = picks.filter((p) => normalizeCanonicalPosition(p.position || 'CM') === pos).length;
  const storedContract = league?.contracts?.[playerId];
  const currentYear = Number(String(league?.currentDate || '2026-08-10').slice(0, 4)) || 2026;
  const contractYearsRemaining = Number.isFinite(storedContract?.yearsRemaining)
    ? storedContract.yearsRemaining
    : (Number.isFinite(storedContract?.contractUntil) ? Math.max(0, storedContract.contractUntil - currentYear) : null);
  const isSurplus = (sellerPositionCount >= 4 && fallbackRating < 83) || (picks.length >= 24 && fallbackRating < 79);
  const isStarOrWanted = fallbackRating >= 85 || sellerPositionCount <= 1;
  return {
    sellerRosterCount: Math.max(4, picks.length),
    sellerPositionCount: Math.max(1, sellerPositionCount),
    contractYearsRemaining,
    isSurplus,
    isStarOrWanted,
  };
}

export function processPendingTransferResponses(league, currentDate, {
  now = new Date().toISOString(),
  seed = '',
  leakRoll = null,
  onlyDealId = '',
} = {}) {
  if (!league) {
    return { league, resolvedDeals: [], leakedDeals: [], phase: getTransferMarketPhase(currentDate) };
  }
  const next = clone(league);
  const dateIso = normalizeDateIso(currentDate || next.currentDate || now);
  const phase = getTransferMarketPhase(dateIso);
  next.news ??= [];
  next.mailItems ??= [];
  next.calls ??= [];
  next.pendingDeals ??= [];
  next.agentNegotiations ??= [];

  const resolvedDeals = [];
  const leakedDeals = [];

  const rollUnit = (key) => {
    if (Number.isFinite(leakRoll)) return Math.max(0, Math.min(1, Number(leakRoll)));
    return deterministicHash(`${seed}|${dateIso}|${key}`) / 4294967296;
  };

  const pushNewsOnce = (newsItem) => {
    if (!next.news.some((entry) => entry.id === newsItem.id)) {
      next.news.unshift(newsItem);
      next.news = next.news.slice(0, 150);
    }
  };

  // 1. Process pending_response written mail offers
  for (const mail of next.mailItems) {
    if (onlyDealId && mail.id !== onlyDealId) continue;
    if (String(mail.status || '').toLowerCase() !== 'pending_response') continue;

    // Organic leak chance during multi-week wait
    if (!mail.isLeaked) {
      const submittedIso = normalizeDateIso(mail.submittedDate || mail.createdAt || dateIso);
      const daysWaited = Math.max(1, diffCalendarDays(submittedIso, dateIso));
      const organicLeakChance = phase.isDeadlineDay
        ? 0.85
        : Math.min(0.65, 0.14 + daysWaited * 0.035);
      if (rollUnit(`mail-leak:${mail.id}`) < organicLeakChance) {
        mail.isLeaked = true;
        mail.leakedAt = now;
        const newsItem = buildTransferLeakNewsItem(mail, { dateIso, now, isRushLeak: false });
        pushNewsOnce(newsItem);
        registerLeakedDealForHijack(next, mail, now);
        leakedDeals.push({ dealId: mail.id, kind: 'mail', playerName: mail.playerName, newsItem });
        const leakBuyer = teamFor(next, mail.buyerTeamId);
        if (leakBuyer?.managerType === 'human') {
          pushUnifiedTransferInboxMessage(next, {
            id: `inbox-mail-${mail.id}-leaked`,
            category: 'TRANSFER',
            recipientTeamId: leakBuyer.id,
            senderTeamId: mail.sellerTeamId,
            senderName: 'Transfer-Presse',
            title: `Transfer-Leak: Verhandlung über ${mail.playerName} durchgesickert`,
            body: `Die Medien berichten über euer Angebot (${mail.fee} Mio. EUR) für ${mail.playerName}. Rivalen können jetzt ein Hijack-Gebot abgeben!`,
            mailItemId: mail.id,
            negotiationId: mail.id,
            actions: ['OPEN_NEGOTIATIONS'],
            metadata: { mailItemId: mail.id, negotiationId: mail.id, playerId: mail.playerId, playerName: mail.playerName, fee: mail.fee, sellerTeamId: mail.sellerTeamId, buyerTeamId: mail.buyerTeamId, status: 'LEAKED' },
            createdAt: now,
          });
        }
      }
    }

    const respondAfter = normalizeDateIso(mail.respondAfterDate || dateIso);
    const dueNow = dateIso >= respondAfter || phase.isDeadlineDay;
    if (!dueNow) continue;

    const seller = teamFor(next, mail.sellerTeamId);
    const buyer = teamFor(next, mail.buyerTeamId);
    if (!seller || !buyer) continue;
    if (seller.managerType !== 'cpu') {
      // Human-to-human pending response becomes actionable PENDING
      mail.status = 'PENDING';
      mail.unread = true;
      mail.read = false;
      mail.respondedDate = dateIso;
      resolvedDeals.push({ dealId: mail.id, kind: 'mail', decision: 'ready_for_human', mailItem: mail });
      continue;
    }

    const ctx = getSellerPlayerContext(next, seller.id, mail.playerId, mail.position, Number(mail.rating) || 80);
    const clubRel = getClubRelationship(next, buyer.id, seller.id);
    const swapBonusVal = Number(mail.swapValueM) || 0;
    const cpuEval = evaluateCpuOfferResponse({
      playerRating: Number(mail.rating) || 80,
      position: mail.position || 'CM',
      fee: (Number(mail.fee) || 0) + swapBonusVal,
      sellerRosterCount: ctx.sellerRosterCount,
      sellerPositionCount: ctx.sellerPositionCount,
      offerRound: Number(mail.negotiationRound) || 1,
      requireMultiRound: false,
      dateIso,
      contractYearsRemaining: mail.contractYearsRemaining ?? ctx.contractYearsRemaining,
      isSurplus: mail.isSurplus ?? ctx.isSurplus,
      isStarOrWanted: mail.isStarOrWanted ?? ctx.isStarOrWanted,
      patienceRemaining: Number.isFinite(mail.patienceRemaining) ? mail.patienceRemaining : Math.max(1, phase.patienceMax + (clubRel.patienceMod || 0)),
      clubRelationship: clubRel,
    });

    mail.priceRegime = cpuEval.priceRegime || mail.priceRegime || 'regular';
    mail.priceRegimeLabel = cpuEval.priceRegimeLabel || mail.priceRegimeLabel || 'Regulärer Marktwert';
    mail.respondedDate = dateIso;

    if (cpuEval.decision === 'accept') {
      const agreedFee = Number(mail.fee) || 0;
      const agentSession = createInlineStage2AgentSession(next, {
        buyerTeamId: buyer.id,
        sellerTeamId: seller.id,
        playerId: mail.playerId,
        playerName: mail.playerName,
        position: mail.position || 'CM',
        rating: Number(mail.rating) || 80,
        agreedFee,
        mailId: mail.id,
        now,
      });
      if (mail.swapPlayerId) {
        agentSession.swapPlayerId = mail.swapPlayerId;
        agentSession.swapPlayerName = mail.swapPlayerName || '';
        agentSession.swapValueM = swapBonusVal;
      }
      next.agentNegotiations.unshift(agentSession);
      mail.status = 'AGENT_STAGE';
      mail.stage = 'AGENT_NEGOTIATION';
      mail.type = 'AGENT_READY';
      mail.agreedFee = agreedFee;
      mail.agentSessionId = agentSession.id;
      mail.senderTeamId = seller.id;
      mail.senderTeamName = seller.name;
      mail.senderManagerName = `${seller.name} Vorstand (CPU)`;
      mail.fromTeamId = seller.id;
      mail.fromTeamName = seller.name;
      mail.recipientTeamId = buyer.id;
      mail.recipientTeamName = buyer.name;
      mail.toTeamId = buyer.id;
      mail.toTeamName = buyer.name;
      mail.patienceRemaining = cpuEval.patienceRemaining ?? mail.patienceRemaining;
      mail.subject = `Ablöse akzeptiert (${agreedFee} Mio. €): ${mail.playerName} bereit für Agenten-Verhandlung`;
      mail.body = `${seller.name} akzeptiert euer Angebot über ${agreedFee} Mio. € für ${mail.playerName}. Stufe 2 ist jetzt freigeschaltet: Verhandle mit Berater ${agentSession.agentName} über Gehalt und Unterschrift.`;
      mail.unread = true;
      mail.read = false;
      if (buyer.managerType === 'human') {
        pushUnifiedTransferInboxMessage(next, {
          id: `inbox-mail-${mail.id}-AGENT_STAGE`,
          category: 'TRANSFER',
          recipientTeamId: buyer.id,
          senderTeamId: seller.id,
          senderName: seller.name,
          title: mail.subject,
          body: mail.body,
          mailItemId: mail.id,
          negotiationId: agentSession.id,
          actions: ['OPEN_NEGOTIATIONS'],
          metadata: { mailItemId: mail.id, negotiationId: agentSession.id, agentSessionId: agentSession.id, playerId: mail.playerId, playerName: mail.playerName, fee: agreedFee, sellerTeamId: seller.id, buyerTeamId: buyer.id, status: 'AGENT_STAGE' },
          createdAt: now,
        });
      }
      resolvedDeals.push({
        dealId: mail.id,
        kind: 'mail',
        decision: 'accept',
        fee: agreedFee,
        playerName: mail.playerName,
        mailItem: mail,
        stage2Session: agentSession,
      });
    } else if (cpuEval.decision === 'counter') {
      const counterFee = Math.max(Number(mail.fee || 0) + 1, Math.max(1, (Number(cpuEval.counterFee) || Number(mail.fee || 20) + 3) - Math.round(swapBonusVal)));
      mail.previousFee = mail.fee;
      mail.fee = counterFee;
      mail.status = 'PENDING';
      mail.type = 'COUNTER_OFFER';
      mail.stage = 'CLUB_OFFER';
      mail.senderTeamId = seller.id;
      mail.senderTeamName = seller.name;
      mail.senderManagerName = `${seller.name} Sportdirektion (CPU)`;
      mail.fromTeamId = seller.id;
      mail.fromTeamName = seller.name;
      mail.recipientTeamId = buyer.id;
      mail.recipientTeamName = buyer.name;
      mail.toTeamId = buyer.id;
      mail.toTeamName = buyer.name;
      mail.patienceRemaining = cpuEval.patienceRemaining ?? Math.max(0, (mail.patienceRemaining ?? phase.patienceMax) - 1);
      mail.maxPatience = cpuEval.maxPatience ?? mail.maxPatience ?? phase.patienceMax;
      mail.negotiationRound = (Number(mail.negotiationRound) || 1) + 1;
      mail.subject = `Gegenangebot von ${seller.name}: ${counterFee} Mio. € für ${mail.playerName}`;
      mail.body = `${seller.name} antwortet nach Prüfung eures Gebots (${mail.previousFee} Mio. €) mit einem konstruktiven Gegenangebot über ${counterFee} Mio. € für ${mail.playerName} (${cpuEval.stageLabel || ''}).`;
      mail.unread = true;
      mail.read = false;
      if (buyer.managerType === 'human') {
        pushUnifiedTransferInboxMessage(next, {
          id: `inbox-mail-${mail.id}-COUNTER-${mail.negotiationRound}`,
          category: 'TRANSFER',
          recipientTeamId: buyer.id,
          senderTeamId: seller.id,
          senderName: seller.name,
          title: mail.subject,
          body: mail.body,
          mailItemId: mail.id,
          negotiationId: mail.id,
          actions: ['OPEN_NEGOTIATIONS'],
          metadata: { mailItemId: mail.id, negotiationId: mail.id, playerId: mail.playerId, playerName: mail.playerName, fee: counterFee, sellerTeamId: seller.id, buyerTeamId: buyer.id, status: 'COUNTER_OFFER' },
          createdAt: now,
        });
      }
      resolvedDeals.push({
        dealId: mail.id,
        kind: 'mail',
        decision: 'counter',
        counterFee,
        patienceRemaining: mail.patienceRemaining,
        playerName: mail.playerName,
        mailItem: mail,
      });
    } else {
      mail.status = 'DECLINED';
      mail.patienceRemaining = 0;
      mail.resolvedAt = now;
      mail.senderTeamId = seller.id;
      mail.senderTeamName = seller.name;
      mail.fromTeamId = seller.id;
      mail.fromTeamName = seller.name;
      mail.recipientTeamId = buyer.id;
      mail.recipientTeamName = buyer.name;
      mail.toTeamId = buyer.id;
      mail.toTeamName = buyer.name;
      mail.subject = `Abgelehnt von ${seller.name}: ${mail.playerName}`;
      mail.body = `${seller.name} lehnt das Angebot über ${mail.fee} Mio. € für ${mail.playerName} ab: ${cpuEval.reason || 'Keine Einigung möglich.'}`;
      mail.unread = true;
      mail.read = false;
      if (buyer.managerType === 'human') {
        pushUnifiedTransferInboxMessage(next, {
          id: `inbox-mail-${mail.id}-DECLINED`,
          category: 'TRANSFER',
          recipientTeamId: buyer.id,
          senderTeamId: seller.id,
          senderName: seller.name,
          title: mail.subject,
          body: mail.body,
          mailItemId: mail.id,
          negotiationId: mail.id,
          resolved: true,
          status: 'DECLINED',
          actions: [],
          metadata: { mailItemId: mail.id, negotiationId: mail.id, playerId: mail.playerId, playerName: mail.playerName, fee: mail.fee, sellerTeamId: seller.id, buyerTeamId: buyer.id, status: 'DECLINED' },
          createdAt: now,
        });
      }
      resolvedDeals.push({
        dealId: mail.id,
        kind: 'mail',
        decision: 'decline',
        reason: cpuEval.reason,
        playerName: mail.playerName,
        mailItem: mail,
      });
    }
  }

  // 2. Process pending_response call offers
  for (const call of next.calls) {
    if (call.status !== 'negotiating') continue;
    const lastOffer = call.offers?.at(-1);
    if (!lastOffer || lastOffer.status !== 'pending_response') continue;
    if (onlyDealId && call.id !== onlyDealId && lastOffer.id !== onlyDealId) continue;

    if (!call.isLeaked && !lastOffer.isLeaked) {
      const submittedIso = normalizeDateIso(lastOffer.submittedDate || lastOffer.createdAt || dateIso);
      const daysWaited = Math.max(1, diffCalendarDays(submittedIso, dateIso));
      const organicLeakChance = phase.isDeadlineDay
        ? 0.85
        : Math.min(0.65, 0.14 + daysWaited * 0.035);
      if (rollUnit(`call-leak:${call.id}:${lastOffer.id}`) < organicLeakChance) {
        call.isLeaked = true;
        call.leakedAt = now;
        lastOffer.isLeaked = true;
        lastOffer.leakedAt = now;
        const newsItem = buildTransferLeakNewsItem({
          id: call.id,
          playerId: lastOffer.playerId,
          playerName: lastOffer.playerName,
          sellerTeamId: lastOffer.sellerTeamId,
          sellerTeamName: teamFor(next, lastOffer.sellerTeamId)?.name || '',
          buyerTeamId: lastOffer.buyerTeamId,
          buyerTeamName: teamFor(next, lastOffer.buyerTeamId)?.name || '',
          fee: lastOffer.fee,
        }, { dateIso, now, isRushLeak: false });
        pushNewsOnce(newsItem);
        registerLeakedDealForHijack(next, {
          id: call.id,
          playerId: lastOffer.playerId,
          playerName: lastOffer.playerName,
          position: lastOffer.position,
          rating: lastOffer.rating,
          sellerTeamId: lastOffer.sellerTeamId,
          sellerTeamName: teamFor(next, lastOffer.sellerTeamId)?.name || '',
          buyerTeamId: lastOffer.buyerTeamId,
          buyerTeamName: teamFor(next, lastOffer.buyerTeamId)?.name || '',
          fee: lastOffer.fee,
          isLeaked: true,
          leakedAt: now,
        }, now);
        leakedDeals.push({ dealId: call.id, kind: 'call', playerName: lastOffer.playerName, newsItem });
      }
    }

    const respondAfter = normalizeDateIso(lastOffer.respondAfterDate || dateIso);
    if (dateIso < respondAfter && !phase.isDeadlineDay) continue;

    const otherTeamId = lastOffer.fromTeamId === call.callerTeamId ? call.targetTeamId : call.callerTeamId;
    const otherTeam = teamFor(next, otherTeamId);
    if (!otherTeam || otherTeam.managerType !== 'cpu') {
      lastOffer.status = 'pending';
      resolvedDeals.push({ dealId: call.id, kind: 'call', decision: 'ready_for_human', call });
      continue;
    }

    const ctx = getSellerPlayerContext(next, lastOffer.sellerTeamId, lastOffer.playerId, lastOffer.position, Number(lastOffer.rating) || 80);
    const round = Math.max(1, call.offers.filter((o) => o.fromTeamId === lastOffer.fromTeamId).length);
    const clubRel = getClubRelationship(next, lastOffer.buyerTeamId, lastOffer.sellerTeamId);
    const cpuEval = evaluateCpuOfferResponse({
      playerRating: Number(lastOffer.rating) || 80,
      position: lastOffer.position || 'CM',
      fee: Number(lastOffer.fee) || 0,
      sellerRosterCount: ctx.sellerRosterCount,
      sellerPositionCount: ctx.sellerPositionCount,
      offerRound: round,
      requireMultiRound: false,
      dateIso,
      contractYearsRemaining: ctx.contractYearsRemaining,
      isSurplus: ctx.isSurplus,
      isStarOrWanted: ctx.isStarOrWanted,
      patienceRemaining: Number.isFinite(call.patienceRemaining) ? call.patienceRemaining : Math.max(1, phase.patienceMax + (clubRel.patienceMod || 0)),
      clubRelationship: clubRel,
    });

    call.patienceRemaining = cpuEval.patienceRemaining ?? call.patienceRemaining;
    call.maxPatience = cpuEval.maxPatience ?? phase.patienceMax;
    call.updatedAt = now;

    if (cpuEval.decision === 'accept') {
      lastOffer.status = 'pending';
      lastOffer.cpuDecision = 'accept';
      call.cpuAccepted = true;
      resolvedDeals.push({ dealId: call.id, kind: 'call', decision: 'accept', fee: lastOffer.fee, call });
    } else if (cpuEval.decision === 'counter') {
      lastOffer.status = 'countered';
      const counterOffer = {
        id: `${call.id}-offer-${call.offers.length + 1}`,
        fromTeamId: otherTeam.id,
        fromManagerName: otherTeam.managerName || otherTeam.name,
        sellerTeamId: lastOffer.sellerTeamId,
        buyerTeamId: lastOffer.buyerTeamId,
        playerId: lastOffer.playerId,
        playerName: lastOffer.playerName,
        position: lastOffer.position,
        rating: lastOffer.rating,
        fee: cpuEval.counterFee,
        status: 'pending',
        isLeaked: Boolean(call.isLeaked),
        patienceRemaining: call.patienceRemaining,
        maxPatience: call.maxPatience,
        reason: cpuEval.stageLabel || 'Konstruktives Gegenangebot',
        createdAt: now,
      };
      call.offers.push(counterOffer);
      resolvedDeals.push({ dealId: call.id, kind: 'call', decision: 'counter', counterFee: cpuEval.counterFee, call });
    } else {
      lastOffer.status = 'rejected';
      call.status = 'ended';
      call.patienceRemaining = 0;
      call.reason = cpuEval.reason || 'Verhandlung abgebrochen';
      resolvedDeals.push({ dealId: call.id, kind: 'call', decision: 'decline', reason: cpuEval.reason, call });
    }
  }

  // 3. Organic leaks on secret pendingDeals (rival deals)
  if (!onlyDealId) {
    for (const deal of next.pendingDeals) {
      if (deal.isLeaked) continue;
      const organicChance = phase.isDeadlineDay ? 1.0 : 0.25;
      if (rollUnit(`pending-leak:${deal.id}`) < organicChance) {
        deal.isLeaked = true;
        deal.leakedAt = now;
        deal.stageLabel = phase.isDeadlineDay
          ? 'DEADLINE DAY FOKUS · Hijack sofort möglich'
          : 'NEWS DURCHGESICKERT · Hijack-Fenster geöffnet';
        const newsItem = buildTransferLeakNewsItem(deal, { dateIso, now, isRushLeak: false });
        pushNewsOnce(newsItem);
        leakedDeals.push({ dealId: deal.id, kind: 'pendingDeal', playerName: deal.playerName, newsItem });
      }
    }
  }

  return { league: next, resolvedDeals, leakedDeals, phase };
}

export function rushTransferNegotiation(league, dealId, actorTeamId = '', {
  now = new Date().toISOString(),
  seed = '',
  leakRoll = null,
} = {}) {
  if (!league || !dealId) return fail(league, 'Ungültige Verhandlung zum Beschleunigen.');
  const next = clone(league);
  const dateIso = normalizeDateIso(next.currentDate || now);
  next.news ??= [];
  next.mailItems ??= [];
  next.calls ??= [];
  next.pendingDeals ??= [];

  const mail = next.mailItems.find((m) => m.id === dealId);
  const call = !mail ? next.calls.find((c) => c.id === dealId || c.offers?.some((o) => o.id === dealId)) : null;

  if (!mail && !call) {
    return fail(league, 'Offene Verhandlung nicht gefunden.');
  }

  if (mail) {
    if (String(mail.status || '').toLowerCase() !== 'pending_response') {
      return fail(league, 'Diese Verhandlung wartet aktuell nicht auf eine Antwort.');
    }
    if (actorTeamId && mail.buyerTeamId !== actorTeamId && mail.sellerTeamId !== actorTeamId) {
      return fail(league, 'Du bist an dieser Verhandlung nicht beteiligt.');
    }
    mail.rushCount = (Number(mail.rushCount) || 0) + 1;
    // Rush significantly increases News-Leak probability: 55% on 1st rush, 70% on 2nd+ rush (within 45-70% spec)
    const leakChance = Math.min(0.70, 0.55 + (mail.rushCount - 1) * 0.15);
    const roll = Number.isFinite(leakRoll)
      ? Math.max(0, Math.min(1, Number(leakRoll)))
      : deterministicHash(`${seed}|rush|${mail.id}|${mail.rushCount}|${dateIso}`) / 4294967296;

    let didLeak = false;
    let newsItem = null;
    if (!mail.isLeaked && roll < leakChance) {
      mail.isLeaked = true;
      mail.leakedAt = now;
      mail.leakedByRush = true;
      didLeak = true;
      newsItem = buildTransferLeakNewsItem(mail, { dateIso, now, isRushLeak: true });
      if (!next.news.some((entry) => entry.id === newsItem.id)) {
        next.news.unshift(newsItem);
        next.news = next.news.slice(0, 150);
      }
      registerLeakedDealForHijack(next, mail, now);
      const rushBuyer = teamFor(next, mail.buyerTeamId);
      if (rushBuyer?.managerType === 'human') {
        pushUnifiedTransferInboxMessage(next, {
          id: `inbox-mail-${mail.id}-rush-leak`,
          category: 'TRANSFER',
          recipientTeamId: rushBuyer.id,
          senderTeamId: mail.sellerTeamId,
          senderName: 'Transfer-Presse',
          title: `Eil-Leak: Beschleunigter Deal (${mail.playerName}) an Presse durchgesickert`,
          body: `Durch das Beschleunigen der Verhandlung über ${mail.playerName} (${mail.fee} Mio. EUR) wurden Details geleakt. Rivalen können nun mitbieten!`,
          mailItemId: mail.id,
          negotiationId: mail.id,
          actions: ['OPEN_NEGOTIATIONS'],
          metadata: { mailItemId: mail.id, negotiationId: mail.id, playerId: mail.playerId, playerName: mail.playerName, fee: mail.fee, sellerTeamId: mail.sellerTeamId, buyerTeamId: mail.buyerTeamId, status: 'LEAKED' },
          createdAt: now,
        });
      }
    }

    // Cut wait time immediately so seller responds right now
    mail.respondAfterDate = dateIso;
    mail.waitDays = 0;
    mail.waitMatchdays = 0;

    const processed = processPendingTransferResponses(next, dateIso, {
      now,
      seed: `${seed}-rush-resolve`,
      leakRoll: 1, // Already rolled rush leak above
      onlyDealId: mail.id,
    });
    const resolved = processed.resolvedDeals.find((d) => d.dealId === mail.id);
    const updatedMail = processed.league.mailItems.find((m) => m.id === mail.id);

    return {
      league: processed.league,
      deal: updatedMail,
      mailItem: updatedMail,
      decision: resolved?.decision || 'resolved',
      stage2Session: resolved?.stage2Session || null,
      counterFee: resolved?.counterFee || null,
      didLeak,
      isLeaked: Boolean(updatedMail?.isLeaked),
      leakChance,
      rushCount: updatedMail?.rushCount || mail.rushCount,
      newsItem,
    };
  }

  // Call-based rush
  const lastOffer = call.offers?.at(-1);
  if (!lastOffer || !['pending_response', 'pending'].includes(lastOffer.status)) {
    return fail(league, 'Diese Verhandlung wartet aktuell nicht auf eine Antwort.');
  }
  if (actorTeamId && !isParticipant(call, actorTeamId)) {
    return fail(league, 'Du bist an dieser Verhandlung nicht beteiligt.');
  }
  // Ensure processPendingTransferResponses picks up the offer even if status was already 'pending'
  if (lastOffer.status === 'pending' && !call.cpuAccepted) {
    lastOffer.status = 'pending_response';
  }
  call.rushCount = (Number(call.rushCount) || 0) + 1;
  lastOffer.rushCount = call.rushCount;
  const leakChance = Math.min(0.70, 0.55 + (call.rushCount - 1) * 0.15);
  const roll = Number.isFinite(leakRoll)
    ? Math.max(0, Math.min(1, Number(leakRoll)))
    : deterministicHash(`${seed}|rush|${call.id}|${call.rushCount}|${dateIso}`) / 4294967296;

  let didLeak = false;
  let newsItem = null;
  if (!call.isLeaked && roll < leakChance) {
    call.isLeaked = true;
    call.leakedAt = now;
    call.leakedByRush = true;
    lastOffer.isLeaked = true;
    lastOffer.leakedAt = now;
    didLeak = true;
    newsItem = buildTransferLeakNewsItem({
      id: call.id,
      playerId: lastOffer.playerId,
      playerName: lastOffer.playerName,
      sellerTeamId: lastOffer.sellerTeamId,
      sellerTeamName: teamFor(next, lastOffer.sellerTeamId)?.name || '',
      buyerTeamId: lastOffer.buyerTeamId,
      buyerTeamName: teamFor(next, lastOffer.buyerTeamId)?.name || '',
      fee: lastOffer.fee,
    }, { dateIso, now, isRushLeak: true });
    if (!next.news.some((entry) => entry.id === newsItem.id)) {
      next.news.unshift(newsItem);
      next.news = next.news.slice(0, 150);
    }
    registerLeakedDealForHijack(next, {
      id: call.id,
      playerId: lastOffer.playerId,
      playerName: lastOffer.playerName,
      position: lastOffer.position,
      rating: lastOffer.rating,
      sellerTeamId: lastOffer.sellerTeamId,
      sellerTeamName: teamFor(next, lastOffer.sellerTeamId)?.name || '',
      buyerTeamId: lastOffer.buyerTeamId,
      buyerTeamName: teamFor(next, lastOffer.buyerTeamId)?.name || '',
      fee: lastOffer.fee,
      isLeaked: true,
      leakedAt: now,
    }, now);
  }

  lastOffer.respondAfterDate = dateIso;
  lastOffer.waitDays = 0;
  lastOffer.waitMatchdays = 0;
  call.respondAfterDate = dateIso;

  const processed = processPendingTransferResponses(next, dateIso, {
    now,
    seed: `${seed}-rush-resolve`,
    leakRoll: 1,
    onlyDealId: call.id,
  });
  const resolved = processed.resolvedDeals.find((d) => d.dealId === call.id);
  const updatedCall = processed.league.calls.find((c) => c.id === call.id);

  return {
    league: processed.league,
    deal: updatedCall,
    call: updatedCall,
    decision: resolved?.decision || 'resolved',
    counterFee: resolved?.counterFee || null,
    didLeak,
    isLeaked: Boolean(updatedCall?.isLeaked),
    leakChance,
    rushCount: updatedCall?.rushCount || call.rushCount,
    newsItem,
  };
}

export function hijackTransferDeal(league, hijackerTeamId, dealId, { customFee = 0, now = new Date().toISOString() } = {}) {
  if (!league || !hijackerTeamId || !dealId) return fail(league, 'Ungültige Hijack-Anfrage.');
  const pendingDeal = (league.pendingDeals ?? []).find((d) => d.id === dealId || d.playerId === dealId || d.sourceMailId === dealId);
  const mailDeal = !pendingDeal
    ? (league.mailItems ?? []).find((m) => m.id === dealId && ['pending_response', 'pending', 'agent_stage'].includes(String(m.status || '').toLowerCase()))
    : null;
  const callDeal = !pendingDeal && !mailDeal
    ? (league.calls ?? []).find((c) => (
      ['ringing', 'negotiating'].includes(c.status)
      && (c.id === dealId || (c.offers ?? []).some((o) => o.id === dealId))
    ))
    : null;
  const callLastOffer = callDeal?.offers?.at(-1) || null;

  const deal = pendingDeal || (mailDeal ? {
    id: mailDeal.id,
    sourceMailId: mailDeal.id,
    playerId: mailDeal.playerId,
    playerName: mailDeal.playerName,
    position: mailDeal.position || 'CM',
    rating: Number(mailDeal.rating) || 80,
    sellerTeamId: mailDeal.sellerTeamId,
    sellerTeamName: mailDeal.sellerTeamName,
    buyerTeamId: mailDeal.buyerTeamId,
    buyerTeamName: mailDeal.buyerTeamName,
    currentFee: Number(mailDeal.fee) || 25,
    hijackFee: Math.max((Number(mailDeal.fee) || 25) + 3, Math.round((Number(mailDeal.fee) || 25) * 1.1)),
    isLeaked: Boolean(mailDeal.isLeaked),
    leakedAt: mailDeal.leakedAt || null,
  } : (callDeal && callLastOffer ? {
    id: callDeal.id,
    sourceCallId: callDeal.id,
    playerId: callLastOffer.playerId,
    playerName: callLastOffer.playerName,
    position: callLastOffer.position || 'CM',
    rating: Number(callLastOffer.rating) || 80,
    sellerTeamId: callLastOffer.sellerTeamId,
    sellerTeamName: teamFor(league, callLastOffer.sellerTeamId)?.name || callDeal.targetTeamName || '',
    buyerTeamId: callLastOffer.buyerTeamId,
    buyerTeamName: teamFor(league, callLastOffer.buyerTeamId)?.name || callDeal.callerTeamName || '',
    currentFee: Number(callLastOffer.fee) || 25,
    hijackFee: Math.max((Number(callLastOffer.fee) || 25) + 3, Math.round((Number(callLastOffer.fee) || 25) * 1.1)),
    isLeaked: Boolean(callDeal.isLeaked || callLastOffer.isLeaked),
    leakedAt: callDeal.leakedAt || callLastOffer.leakedAt || null,
  } : null));

  if (!deal) return fail(league, 'Diese Transferverhandlung ist bereits abgeschlossen oder nicht mehr verfügbar.');
  if (deal.sellerTeamId === hijackerTeamId) {
    return fail(league, 'Dieser Spieler steht bereits bei deinem eigenen Verein unter Vertrag.');
  }
  if (deal.buyerTeamId === hijackerTeamId) {
    return fail(league, 'Dein Verein führt diese Verhandlung bereits an.');
  }

  // Strict Leak-Gated Hijacking check (allowed only if leaked OR on Deadline Day)
  const hijackCheck = canHijackDeal(deal, league.currentDate);
  if (!hijackCheck.allowed) {
    return fail(league, hijackCheck.reason);
  }

  const hijacker = teamFor(league, hijackerTeamId);
  const seller = teamFor(league, deal.sellerTeamId);
  if (!hijacker || !seller) return fail(league, 'Verhandlungsteam nicht gefunden.');

  const deadlineDiscountedMin = hijackCheck.isDeadlineDay
    ? Math.max((deal.currentFee || 20) + 2, Math.round((deal.currentFee || 20) * 1.06))
    : (deal.hijackFee || ((deal.currentFee || 20) + 3));
  const requiredFee = Math.max(deadlineDiscountedMin, Number(customFee) || 0);
  const availHijackerBudget = getAvailableTransferBudget(league, hijackerTeamId, { excludePlayerId: deal.playerId });
  if (Number.isFinite(hijacker.budget) && (hijacker.budget < requiredFee || availHijackerBudget < requiredFee)) {
    return fail(league, `Dein verfügbares Budget (${availHijackerBudget.toFixed(1)} Mio. €; gesamt ${hijacker.budget} Mio. €) reicht nicht für das Hijack-Gebot von ${requiredFee} Mio. €.`);
  }

  const next = clone(league);
  next.pendingDeals = (next.pendingDeals ?? []).filter((d) => d.id !== deal.id && d.sourceMailId !== deal.id);
  if (mailDeal) {
    const targetMail = (next.mailItems ?? []).find((m) => m.id === mailDeal.id);
    if (targetMail) {
      targetMail.status = 'HIJACKED';
      targetMail.hijackedByTeamId = hijacker.id;
      targetMail.hijackedByTeamName = hijacker.name;
      targetMail.updatedAt = now;
    }
  }
  next.calls ??= [];

  // Close or reuse any existing call between hijacker and seller
  let activeCall = next.calls.find(
    (c) => isParticipant(c, hijackerTeamId) && isParticipant(c, seller.id) && ['ringing', 'negotiating'].includes(c.status),
  );

  const callId = activeCall?.id || `hijack-call-${Date.now()}-${hijackerTeamId}-${seller.id}`;
  const hijackReason = `TRANSFER-HIJACK: ${hijacker.name} überbietet ${deal.buyerTeamName} (${deal.currentFee} Mio. €) mit ${requiredFee} Mio. € für ${deal.playerName}!`;

  if (!activeCall) {
    activeCall = {
      id: callId,
      callerTeamId: hijacker.id,
      callerTeamName: hijacker.name,
      callerManagerName: hijacker.managerName || hijacker.name,
      targetTeamId: seller.id,
      targetTeamName: seller.name,
      targetManagerName: seller.managerName || seller.name,
      status: 'negotiating',
      acceptedAt: now,
      updatedAt: now,
      createdAt: now,
      isHijack: true,
      isLeaked: true,
      leakedAt: deal.leakedAt || now,
      isDeadlineDay: hijackCheck.isDeadlineDay,
      hijackedFromTeamId: deal.buyerTeamId,
      hijackedFromTeamName: deal.buyerTeamName,
      previousBidFee: deal.currentFee,
      negotiationRound: 2,
      maxRounds: hijackCheck.isDeadlineDay ? 2 : 4,
      patienceRemaining: hijackCheck.isDeadlineDay ? 2 : 3,
      maxPatience: hijackCheck.isDeadlineDay ? 2 : 4,
      reason: hijackReason,
      offers: [],
    };
    next.calls.push(activeCall);
  } else {
    activeCall.status = 'negotiating';
    activeCall.acceptedAt ||= now;
    activeCall.updatedAt = now;
    activeCall.isHijack = true;
    activeCall.isLeaked = true;
    activeCall.leakedAt ||= deal.leakedAt || now;
    activeCall.isDeadlineDay = hijackCheck.isDeadlineDay;
    activeCall.hijackedFromTeamId = deal.buyerTeamId;
    activeCall.hijackedFromTeamName = deal.buyerTeamName;
    activeCall.previousBidFee = deal.currentFee;
    activeCall.negotiationRound = Math.max(2, (activeCall.offers?.length || 1) + 1);
    activeCall.reason = hijackReason;
  }

  activeCall.offers.push({
    id: `${callId}-offer-${activeCall.offers.length + 1}`,
    fromTeamId: hijacker.id,
    fromManagerName: hijacker.managerName || hijacker.name,
    sellerTeamId: seller.id,
    buyerTeamId: hijacker.id,
    playerId: deal.playerId,
    playerName: deal.playerName,
    position: deal.position,
    rating: deal.rating,
    fee: requiredFee,
    isHijackOffer: true,
    isLeaked: true,
    isDeadlineDay: hijackCheck.isDeadlineDay,
    hijackedFromTeamName: deal.buyerTeamName,
    reason: hijackReason,
    status: 'pending',
    createdAt: now,
  });

  return {
    league: next,
    call: activeCall,
    offer: activeCall.offers.at(-1),
    hijackedDeal: deal,
    hijackFee: requiredFee,
    isDeadlineDay: hijackCheck.isDeadlineDay,
  };
}

export function triggerRivalHijackOnCall(league, callId, { seed = '', now = new Date().toISOString() } = {}) {
  const call = findCall(league, callId);
  const lastOffer = call?.offers?.at(-1);
  if (!call || call.status !== 'negotiating' || !lastOffer) return { league, competingBid: null };

  const phase = getTransferMarketPhase(league.currentDate || '');
  if (call.isLeaked === false && !phase.isDeadlineDay) {
    return {
      league,
      competingBid: null,
      blockedBySecrecy: true,
      reason: 'Dieser Transfer ist noch geheim — Hijacking ist erst möglich, sobald Transfer-News durchsickern oder am Deadline Day.',
    };
  }

  const next = clone(league);
  const nextCall = findCall(next, callId);
  const offer = nextCall.offers.at(-1);
  const h = deterministicHash(`${seed}|${callId}|${offer.playerId}|${offer.fee}`);

  const rivalCandidates = (next.teams ?? []).filter(
    (t) => t.id !== offer.sellerTeamId && t.id !== offer.buyerTeamId && (Number(t.budget ?? 150) >= offer.fee + 8),
  );
  if (!rivalCandidates.length) return { league: next, competingBid: null };

  const rival = rivalCandidates[h % rivalCandidates.length];
  const rivalBidFee = Math.min(Number(rival.budget ?? 150), Math.max(offer.fee + 4, Math.round(offer.fee * 1.1)));

  const competingBid = {
    id: `competing-${callId}-${Date.now()}`,
    rivalTeamId: rival.id,
    rivalTeamName: rival.name,
    rivalManagerName: rival.managerName || rival.name,
    playerId: offer.playerId,
    playerName: offer.playerName,
    fee: rivalBidFee,
    outbidFee: rivalBidFee + 3,
    createdAt: now,
    status: 'active',
  };

  nextCall.competingBid = competingBid;
  nextCall.updatedAt = now;
  return { league: next, call: nextCall, competingBid };
}

export function resolveCompetingHijack(league, callId, managerTeamId, decision = 'outbid', now = new Date().toISOString()) {
  const call = findCall(league, callId);
  if (!call || !call.competingBid) return fail(league, 'Kein aktives Konkurrenz-Gebot vorhanden.');
  const competing = call.competingBid;
  const lastOffer = call.offers?.at(-1);
  if (!lastOffer) return fail(league, 'Kein Basisangebot vorhanden.');

  const next = clone(league);
  const nextCall = findCall(next, callId);

  if (decision === 'concede') {
    // Rival completes the hijack transfer (respecting window, squad guardrails & starter cleanup)
    const pick = next.draft?.picks?.find((p) => p.playerId === competing.playerId);
    const seller = teamFor(next, lastOffer.sellerTeamId);
    const rivalBuyer = teamFor(next, competing.rivalTeamId);
    const windowOpen = !next.currentDate || isTransferWindowOpen(next);
    const guardOk = seller && rivalBuyer ? checkTransferSquadGuardrails(next, seller.id, rivalBuyer.id).ok : false;
    if (pick && !pick.onLoanFromTeamId && pick.teamId === seller?.id && seller && rivalBuyer && windowOpen && guardOk && (Number(rivalBuyer.budget ?? 150) >= competing.fee)) {
      creditSellerWageBudgetMutable(next, seller.id, pick.playerId, 100);
      pick.previousTeamId = seller.id;
      pick.teamId = rivalBuyer.id;
      pick.teamName = rivalBuyer.name;
      pick.managerName = rivalBuyer.managerName || rivalBuyer.name;
      clearDepartedPlayerFromSquadMutable(next, seller.id, pick.playerId);
      rivalBuyer.budget = round1Transfer(Math.max(0, Number(rivalBuyer.budget ?? 150) - competing.fee));
      seller.budget = round1Transfer(Number(seller.budget ?? 150) + competing.fee);
      next.transfers ??= [];
      next.transfers.push({
        callId: `${callId}-hijacked-by-${rivalBuyer.id}`,
        playerId: pick.playerId,
        playerName: pick.playerName || pick.name,
        position: pick.position || 'CM',
        rating: pick.rating || 82,
        sellerTeamId: seller.id,
        sellerTeamName: seller.name,
        buyerTeamId: rivalBuyer.id,
        buyerTeamName: rivalBuyer.name,
        fee: competing.fee,
        isHijack: true,
        hijackedFromTeamName: teamFor(next, lastOffer.buyerTeamId)?.name || '',
        reason: `TRANSFER-HIJACK: ${rivalBuyer.name} sticht ${teamFor(next, lastOffer.buyerTeamId)?.name || 'Konkurrent'} mit ${competing.fee} Mio. € aus!`,
        signedAt: now,
        signatures: [seller, rivalBuyer].map((t) => ({ managerTeamId: t.id, managerName: t.managerName || t.name, signedAt: now })),
        at: now,
      });
      ensurePostTransferContractAndDynamics(next, {
        playerId: pick.playerId,
        buyerTeamId: rivalBuyer.id,
        fee: competing.fee,
        now,
        morale: 82,
      });
      cancelCompetingNegotiationsForPlayerMutable(next, pick.playerId, rivalBuyer.id, {
        now,
        winningChannel: 'hijack',
        winningId: callId,
      });
    }
    nextCall.competingBid.status = 'won-by-rival';
    nextCall.status = 'ended';
    nextCall.updatedAt = now;
    return { league: next, call: nextCall, hijackedByRival: true, rivalTransfer: next.transfers?.at(-1) };
  }

  // Manager outbids the rival hijack attempt!
  const buyer = teamFor(next, lastOffer.buyerTeamId);
  const outbidFee = competing.outbidFee || (competing.fee + 3);
  const availOutbidBudget = getAvailableTransferBudget(next, lastOffer.buyerTeamId, { excludePlayerId: lastOffer.playerId });
  if (Number.isFinite(buyer?.budget) && (buyer.budget < outbidFee || availOutbidBudget < outbidFee)) {
    return fail(league, `Dein verfügbares Budget (${availOutbidBudget.toFixed(1)} Mio. €) reicht nicht aus, um das Hijack-Gebot von ${competing.rivalTeamName} (${outbidFee} Mio. €) zu überbieten.`);
  }

  nextCall.competingBid = null;
  if (nextCall.offers.length) {
    nextCall.offers.at(-1).status = 'countered';
  }
  nextCall.offers.push({
    id: `${callId}-offer-${nextCall.offers.length + 1}`,
    fromTeamId: managerTeamId,
    fromManagerName: teamFor(next, managerTeamId)?.managerName || teamFor(next, managerTeamId)?.name,
    sellerTeamId: lastOffer.sellerTeamId,
    buyerTeamId: lastOffer.buyerTeamId,
    playerId: lastOffer.playerId,
    playerName: lastOffer.playerName,
    position: lastOffer.position || 'CM',
    rating: lastOffer.rating || 82,
    fee: outbidFee,
    reason: `Konkurrenz-Hijack von ${competing.rivalTeamName} (${competing.fee} Mio. €) erfolgreich mit ${outbidFee} Mio. € abgewehrt!`,
    status: 'pending',
    createdAt: now,
  });
  nextCall.updatedAt = now;
  return { league: next, call: nextCall, offer: nextCall.offers.at(-1), outbidFee, hijackedByRival: false };
}



