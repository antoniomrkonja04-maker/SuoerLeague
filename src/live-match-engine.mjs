import { evaluateSlotFit, FORMATION_PRESETS, getTeamRoster, getTeamSquad, SQUAD_SLOTS } from './squad-core.mjs';
import {
  computeStaminaCondition,
  conditionMultiplier,
  createSeededRng,
  deriveOpenFootballSkills,
  getActiveInjuredPlayerIds,
  getTacticalProfile,
  hashOpenFootballSeed,
} from './open-football-sim.mjs';
import { getTeamTacticalMatchMultiplier } from './social-groups-core.mjs';
import { recordMatchToPlayerStats } from './calendar-core.mjs';
import { recordKnockoutMatchScore } from './knockout-core.mjs';

export const LIVE_MENTALITIES = {
  defensive: { id: 'defensive', label: 'Defensiv', attackMod: 0.84, defenseMod: 1.16, drainMod: 0.90, lineShift: -8 },
  balanced: { id: 'balanced', label: 'Ausgeglichen', attackMod: 1.00, defenseMod: 1.00, drainMod: 1.00, lineShift: 0 },
  attacking: { id: 'attacking', label: 'Offensiv', attackMod: 1.15, defenseMod: 0.91, drainMod: 1.10, lineShift: 8 },
  'all-out': { id: 'all-out', label: 'Alles nach vorn', attackMod: 1.30, defenseMod: 0.80, drainMod: 1.24, lineShift: 15 },
};

const BASE_COORDS_HOME = {
  GK: { x: 7, y: 50 },
  LB: { x: 22, y: 16 },
  LCB: { x: 20, y: 38 },
  RCB: { x: 20, y: 62 },
  RB: { x: 22, y: 84 },
  DM: { x: 35, y: 50 },
  LCM: { x: 43, y: 30 },
  RCM: { x: 43, y: 70 },
  LW: { x: 60, y: 18 },
  RW: { x: 60, y: 82 },
  ST: { x: 66, y: 50 },
};

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function findTeamAcrossLeagueAndTiers(league, teamId, fallbackName = '') {
  if (!teamId) return { id: 'tbd', name: fallbackName || 'Team', managerType: 'cpu', rating: 74 };
  const direct = (league?.teams ?? []).find((t) => t.id === teamId);
  if (direct) return direct;

  // Search lower-tier leagues (Tier 2 / Tier 3) for Aufstiegsspiele
  const tierSources = [
    ...(league?.lowerTiers?.tiers?.['tier-2']?.teams ?? []),
    ...(league?.lowerTiers?.tiers?.['tier-3']?.teams ?? []),
    ...(league?.tiers?.tier2?.teams ?? []),
    ...(league?.tiers?.tier3?.teams ?? []),
    ...(league?.tiers?.divisions ? Object.values(league.tiers.divisions).flatMap((d) => d?.teams ?? []) : []),
  ];
  const fromTier = tierSources.find((t) => t.id === teamId);
  if (fromTier) {
    return {
      ...fromTier,
      managerType: fromTier.managerType || 'cpu',
      managerName: fromTier.managerName || 'CPU',
    };
  }
  return {
    id: teamId,
    name: fallbackName || teamId,
    managerType: 'cpu',
    managerName: 'CPU',
    rating: 74,
  };
}

function resolveSlotPitchCoordHome(slot) {
  if (!slot) return { x: 42, y: 50 };
  if (slot.id === 'GK') return { x: 7, y: 50 };
  if (Number.isFinite(Number(slot.x)) && Number.isFinite(Number(slot.y))) {
    // Convert vertical squad-core coords (y: 88=own goal -> 19=attack, x: 15..85=left..right) to horizontal live pitch
    return {
      x: clamp(Math.round(86 - Number(slot.y) * 0.85), 14, 72),
      y: clamp(Math.round(Number(slot.x)), 12, 88),
    };
  }
  return BASE_COORDS_HOME[slot.id] || { x: 42, y: 50 };
}

function buildLineupEntities(league, team, side, playerPool = [], matchDate = '') {
  const teamId = team.id;
  const squad = getTeamSquad(league, teamId);
  const roster = getTeamRoster(league, teamId, playerPool);
  const formation = squad.formation || '4-3-3';
  const slots = FORMATION_PRESETS[formation] || SQUAD_SLOTS;
  const poolById = new Map((playerPool ?? []).map((p) => [p.id, p]));
  const injuredIds = getActiveInjuredPlayerIds(league, matchDate);
  const healthyRoster = roster.filter((p) => p && p.id && !injuredIds.has(p.id));
  const byId = new Map(healthyRoster.map((p) => [p.id, p]));
  const shirtNumbers = squad.shirtNumbers || {};
  const baseTeamOvr = clamp(Number(team.rating || team.overall || 74), 60, 92);

  const slotAssignments = new Array(slots.length).fill(null);
  const usedIds = new Set();

  // Pass 1: Honor manager's explicit squad.starters[slot.id] (object map) or squad.slots[slot.id], skipping injured players
  for (let i = 0; i < slots.length; i += 1) {
    const slot = slots[i];
    const fromSlots = squad.slots?.[slot.id];
    const fromStartersMap = squad.starters && !Array.isArray(squad.starters)
      ? squad.starters[slot.id]
      : (Array.isArray(squad.starters) ? squad.starters[i] : null);
    const rawAssigned = fromSlots || fromStartersMap || null;
    const assignedId = typeof rawAssigned === 'string'
      ? rawAssigned
      : (rawAssigned?.id || rawAssigned?.playerId || '');
    if (assignedId && !injuredIds.has(assignedId) && !usedIds.has(assignedId)) {
      const candidate = byId.get(assignedId) || poolById.get(assignedId) || (typeof rawAssigned === 'object' ? rawAssigned : null);
      if (candidate) {
        slotAssignments[i] = candidate;
        usedIds.add(assignedId);
      }
    }
  }

  // Pass 2: Auto-fill any empty or injured slots with best healthy unassigned roster player by slot-fit + rating (never put field player in GK!)
  for (let i = 0; i < slots.length; i += 1) {
    if (slotAssignments[i]) continue;
    const slot = slots[i];
    let bestCandidate = null;
    let bestScore = -9999;
    for (const candidate of healthyRoster) {
      if (usedIds.has(candidate.id)) continue;
      const fit = evaluateSlotFit(candidate.position, slot.id);
      const score = (Number(candidate.rating) || baseTeamOvr) + fit.penalty * 0.85;
      if (score > bestScore) {
        bestScore = score;
        bestCandidate = candidate;
      }
    }
    if (bestCandidate) {
      slotAssignments[i] = bestCandidate;
      usedIds.add(bestCandidate.id);
    }
  }

  const starters = slots.map((slot, i) => {
    const assigned = slotAssignments[i];
    const basePlayer = assigned ? { ...(poolById.get(assigned.id) || {}), ...assigned } : null;
    const fallbackName = `${team.name || (side === 'home' ? 'Heim' : 'Gast')} ${slot.label}`;
    const player = basePlayer || {
      id: `${teamId}-auto-${slot.id}`,
      name: fallbackName,
      position: slot.id === 'GK' ? 'GK' : slot.id,
      rating: clamp(baseTeamOvr + ((i % 3) - 1), 60, 92),
      shirtNumber: i + 1,
    };
    const skills = deriveOpenFootballSkills(player, slot.id);
    const base = resolveSlotPitchCoordHome(slot);
    const homeX = side === 'home' ? base.x : 100 - base.x;
    const homeY = side === 'home' ? base.y : 100 - base.y;

    return {
      id: player.id,
      name: player.name || player.playerName || fallbackName,
      shortName: String(player.name || player.playerName || fallbackName).split(' ').slice(-1)[0],
      position: player.position || slot.id,
      slotId: slot.id,
      shirtNumber: Number(shirtNumbers[player.id] ?? player.shirtNumber) || i + 1,
      rating: Number(player.rating) || baseTeamOvr,
      skills,
      condition: 100,
      enteredAt: 0,
      matchRating: 6.5,
      goals: 0,
      assists: 0,
      shots: 0,
      yellowCard: false,
      redCard: false,
      baseX: homeX,
      baseY: homeY,
      x: homeX,
      y: homeY,
    };
  });

  const seenBench = new Set();
  const bench = [...(squad.bench ?? []), ...healthyRoster]
    .filter((p) => p && p.id && !injuredIds.has(p.id) && !usedIds.has(p.id) && !seenBench.has(p.id) && (seenBench.add(p.id), true))
    .slice(0, 7)
    .map((p, idx) => {
      const full = { ...(poolById.get(p.id) || {}), ...p };
      const skills = deriveOpenFootballSkills(full, null);
      return {
        id: full.id,
        name: full.name || full.playerName || `Bank ${idx + 1}`,
        shortName: String(full.name || full.playerName || `Bank ${idx + 1}`).split(' ').slice(-1)[0],
        position: full.position || 'CM',
        shirtNumber: Number(shirtNumbers[full.id] ?? full.shirtNumber) || 12 + idx,
        rating: Number(full.rating) || Math.max(60, baseTeamOvr - 2),
        skills,
        condition: 100,
      };
    });

  // Ensure lower-tier teams without draft picks still have 5 bench subs
  if (bench.length === 0) {
    const fallbackBenchPositions = ['CB', 'CM', 'CM', 'LW', 'ST'];
    for (let idx = 0; idx < fallbackBenchPositions.length; idx += 1) {
      const pos = fallbackBenchPositions[idx];
      const fallback = {
        id: `${teamId}-bench-${idx + 1}`,
        name: `${team.name || 'Bank'} Joker ${idx + 1}`,
        shortName: `Joker ${idx + 1}`,
        position: pos,
        shirtNumber: 12 + idx,
        rating: clamp(baseTeamOvr - 2, 58, 90),
      };
      bench.push({
        ...fallback,
        skills: deriveOpenFootballSkills(fallback, null),
        condition: 100,
      });
    }
  }

  return {
    formation,
    tacticalPreset: squad.tacticalPreset || 'possession',
    cohesionMultiplier: getTeamTacticalMatchMultiplier(league, teamId),
    starters,
    bench,
  };
}

function teamSectorRatings(sideState) {
  const active = sideState.starters.filter((p) => !p.redCard);
  if (!active.length) return { att: 50, mid: 50, def: 50, gk: 50, press: 50, buildUp: 50, avgCond: 60 };
  const ment = LIVE_MENTALITIES[sideState.mentality] || LIVE_MENTALITIES.balanced;
  const tac = getTacticalProfile(sideState.preset);
  const coh = Number.isFinite(Number(sideState.cohesionMultiplier)) && Number(sideState.cohesionMultiplier) > 0
    ? Number(sideState.cohesionMultiplier)
    : 1;
  const formationSlots = FORMATION_PRESETS[sideState.formation] || SQUAD_SLOTS;
  const slotYById = new Map(formationSlots.map((s) => [s.id, Number(s.y)]));

  let attSum = 0; let attN = 0;
  let midSum = 0; let midN = 0;
  let defSum = 0; let defN = 0;
  let pressSum = 0; let pressN = 0;
  let buildUpSum = 0; let buildUpN = 0;
  let gkRating = 70;
  let condSum = 0;

  for (const p of active) {
    const mult = conditionMultiplier(p.condition);
    condSum += p.condition;
    const slotY = slotYById.get(p.slotId);
    if (p.slotId === 'GK') {
      gkRating = (p.skills.GK * 0.8 + p.skills.DEF * 0.2) * mult * (0.5 + 0.5 * coh);
      buildUpSum += p.skills.PAS * 0.5 * mult;
      buildUpN += 0.5;
    } else if (Number.isFinite(slotY) ? slotY <= 34 : ['ST', 'LW', 'RW'].includes(p.slotId)) {
      attSum += (p.skills.SHO * 0.42 + p.skills.DRI * 0.30 + p.skills.PAC * 0.28) * mult;
      attN += 1;
      pressSum += (p.skills.PAC * 0.5 + p.skills.PHY * 0.3 + p.skills.DEF * 0.2) * mult;
      pressN += 1;
    } else if (Number.isFinite(slotY) ? slotY <= 62 : ['DM', 'LCM', 'RCM'].includes(p.slotId)) {
      midSum += (p.skills.PAS * 0.40 + p.skills.DRI * 0.25 + p.skills.DEF * 0.20 + p.skills.PHY * 0.15) * mult;
      midN += 1;
      buildUpSum += (p.skills.PAS * 0.65 + p.skills.DRI * 0.35) * mult;
      buildUpN += 1;
      pressSum += (p.skills.DEF * 0.4 + p.skills.PAC * 0.3 + p.skills.PHY * 0.3) * mult;
      pressN += 1;
    } else {
      defSum += (p.skills.DEF * 0.50 + p.skills.PHY * 0.25 + p.skills.PAC * 0.25) * mult;
      defN += 1;
      buildUpSum += (p.skills.PAS * 0.6 + p.skills.DEF * 0.4) * mult;
      buildUpN += 1;
      pressSum += (p.skills.DEF * 0.45 + p.skills.PHY * 0.35 + p.skills.PAC * 0.20) * mult;
      pressN += 1;
    }
  }

  const manAdvantage = active.length / 11;
  return {
    att: (attN ? attSum / attN : 70) * ment.attackMod * tac.xgMod * manAdvantage * coh,
    mid: (midN ? midSum / midN : 70) * tac.passMod * manAdvantage * coh,
    def: (defN ? defSum / defN : 70) * ment.defenseMod * tac.pressMod * manAdvantage * coh,
    press: (pressN ? pressSum / pressN : 70) * tac.pressMod * manAdvantage * coh,
    buildUp: (buildUpN ? buildUpSum / buildUpN : 70) * tac.passMod * manAdvantage * coh,
    gk: gkRating,
    avgCond: Math.round(condSum / active.length),
  };
}

function pickWeightedPlayer(players, weightFn, rng) {
  const eligible = players.filter((p) => !p.redCard);
  if (!eligible.length) return players[0] || null;
  let total = 0;
  const weights = eligible.map((p) => {
    const w = Math.max(0.1, Number(weightFn(p)) || 1);
    total += w;
    return w;
  });
  let r = rng() * total;
  for (let i = 0; i < eligible.length; i += 1) {
    r -= weights[i];
    if (r <= 0) return eligible[i];
  }
  return eligible[eligible.length - 1];
}

function updatePitchPositions(session, attackingSide, zoneX, rng) {
  const homeMent = LIVE_MENTALITIES[session.home.mentality] || LIVE_MENTALITIES.balanced;
  const awayMent = LIVE_MENTALITIES[session.away.mentality] || LIVE_MENTALITIES.balanced;
  const ballX = clamp(zoneX, 6, 94);
  const ballY = clamp(16 + rng() * 68, 12, 88);

  const shiftTeam = (sideState, isHome, isAttacking, ment) => {
    const dir = isHome ? 1 : -1;
    const attackPush = isAttacking ? 12 : -8;
    const ballPull = (ballX - 50) * 0.34;
    for (const p of sideState.starters) {
      if (p.redCard) {
        p.x = isHome ? 4 : 96;
        p.y = 97;
        continue;
      }
      if (p.slotId === 'GK') {
        p.x = isHome ? clamp(6 + (ballX - 20) * 0.08, 4, 14) : clamp(94 - (80 - ballX) * 0.08, 86, 96);
        p.y = clamp(50 + (ballY - 50) * 0.25, 36, 64);
        continue;
      }
      const jitterX = (rng() - 0.5) * 9;
      const jitterY = (rng() - 0.5) * 11;
      p.x = clamp(p.baseX + dir * (attackPush + ment.lineShift * 0.55) + ballPull + jitterX, 10, 90);
      p.y = clamp(p.baseY + (ballY - 50) * 0.22 + jitterY, 8, 92);
    }
  };

  shiftTeam(session.home, true, attackingSide === 'home', homeMent);
  shiftTeam(session.away, false, attackingSide === 'away', awayMent);

  const activeSide = session[attackingSide];
  let closest = activeSide.starters[activeSide.starters.length - 1];
  let bestDist = Infinity;
  for (const p of activeSide.starters) {
    if (p.redCard || p.slotId === 'GK') continue;
    const d = Math.hypot(p.x - ballX, p.y - ballY);
    if (d < bestDist) {
      bestDist = d;
      closest = p;
    }
  }

  session.ball = {
    x: ballX,
    y: ballY,
    ownerSide: attackingSide,
    carrierName: closest?.shortName || '',
    carrierId: closest?.id || '',
    arc: {
      fromX: session.ball?.x ?? 50,
      fromY: session.ball?.y ?? 50,
      toX: ballX,
      toY: ballY,
      peakZ: 1.4 + rng() * 1.8,
      kind: 'pass',
      step: session.stepCount || 0,
    },
  };
}

const VALID_VIEW_MODES = ['auto-3d', '3d', 'split', 'ticker', '2d', 'pitch'];

function createDefaultHighlight3D() {
  return {
    active: false,
    kind: null,
    minute: 0,
    title: '',
    subtitle: '',
    side: null,
    targetX: 50,
    targetY: 50,
    triggeredAtStep: 0,
    expiresAtStep: 0,
  };
}

function triggerHighlight3D(session, {
  kind,
  minute,
  title,
  subtitle = '',
  side = null,
  targetX = 50,
  targetY = 50,
  durationSteps = 4,
} = {}) {
  if (!session || !kind) return;
  const step = Number(session.stepCount) || 0;
  session.highlight3D = {
    active: true,
    kind,
    minute: Number(minute) || session.minute || 0,
    title: String(title || ''),
    subtitle: String(subtitle || ''),
    side,
    targetX: clamp(Number(targetX) || 50, 0, 100),
    targetY: clamp(Number(targetY) || 50, 0, 100),
    triggeredAtStep: step,
    expiresAtStep: step + Math.max(1, Number(durationSteps) || 4),
  };
}

function refreshHighlight3DExpiry(session) {
  if (!session?.highlight3D?.active) return;
  if ((session.stepCount || 0) >= (session.highlight3D.expiresAtStep || 0)) {
    session.highlight3D.active = false;
  }
}

export function shouldShow3DStage(session) {
  if (!session) return false;
  if (session.viewMode === '3d') return true;
  if (session.viewMode === 'auto-3d') {
    return Boolean(session.highlight3D?.active);
  }
  return false;
}

function buildPenaltyOrder(sideState) {
  const active = sideState.starters.filter((p) => !p.redCard);
  const outfield = active
    .filter((p) => p.slotId !== 'GK')
    .sort((a, b) => {
      const scoreA = (a.skills?.SHO ?? 70) * 0.65 + (a.rating ?? 70) * 0.25 + (a.condition ?? 80) * 0.1;
      const scoreB = (b.skills?.SHO ?? 70) * 0.65 + (b.rating ?? 70) * 0.25 + (b.condition ?? 80) * 0.1;
      return scoreB - scoreA;
    });
  const keeper = active.find((p) => p.slotId === 'GK');
  return keeper ? [...outfield, keeper] : outfield;
}

function initPenaltyShootout(session) {
  const homeOrder = buildPenaltyOrder(session.home);
  const awayOrder = buildPenaltyOrder(session.away);
  session.wentToPenalties = true;
  session.phase = 'penalties';
  session.ball = { x: 88, y: 50, ownerSide: 'home', carrierName: homeOrder[0]?.shortName || '', carrierId: homeOrder[0]?.id || '' };
  session.penaltyShootout = {
    active: true,
    completed: false,
    round: 1,
    nextSide: 'home',
    homeScore: 0,
    awayScore: 0,
    homeTaken: 0,
    awayTaken: 0,
    kicks: [],
    homeOrder: homeOrder.map((p) => ({
      id: p.id,
      name: p.name,
      shortName: p.shortName,
      sho: p.skills?.SHO ?? 72,
      condition: p.condition ?? 75,
    })),
    awayOrder: awayOrder.map((p) => ({
      id: p.id,
      name: p.name,
      shortName: p.shortName,
      sho: p.skills?.SHO ?? 72,
      condition: p.condition ?? 75,
    })),
    winnerSide: null,
    winnerTeamId: null,
  };
  session.commentary.unshift({
    minute: 120,
    type: 'whistle',
    tag: 'ELFMETERSCHIESSEN',
    side: 'neutral',
    text: `120' — Keine Entscheidung nach Verlängerung (${session.home.score}:${session.away.score})! Es geht ins ELFMETERSCHIESSEN!`,
  });
  triggerHighlight3D(session, {
    kind: 'penalty',
    minute: 120,
    title: 'ELFMETERSCHIESSEN',
    subtitle: `${session.home.teamName} vs. ${session.away.teamName}`,
    side: 'home',
    targetX: 88,
    targetY: 50,
    durationSteps: 5,
  });
  session.lastAudioEvent = { type: 'whistle', step: session.stepCount, minute: 120 };
}

function checkPenaltyShootoutWinner(po) {
  if (po.homeTaken <= 5 && po.awayTaken <= 5) {
    const homeRemaining = 5 - po.homeTaken;
    const awayRemaining = 5 - po.awayTaken;
    if (po.homeScore > po.awayScore + awayRemaining) return 'home';
    if (po.awayScore > po.homeScore + homeRemaining) return 'away';
    if (po.homeTaken === 5 && po.awayTaken === 5 && po.homeScore !== po.awayScore) {
      return po.homeScore > po.awayScore ? 'home' : 'away';
    }
    return null;
  }
  // Sudden death (6th round onward): decided when both sides have taken equal kicks and scores differ
  if (po.homeTaken === po.awayTaken && po.homeScore !== po.awayScore) {
    return po.homeScore > po.awayScore ? 'home' : 'away';
  }
  return null;
}

export function stepPenaltyKick(session) {
  if (!session || session.phase !== 'penalties' || !session.penaltyShootout?.active) return session;

  session.lastGoalFlash = null;
  session.stepCount += 1;
  const rng = createSeededRng((session.seed ^ Math.imul(session.stepCount, 2654435761)) >>> 0);
  const po = session.penaltyShootout;

  const side = po.nextSide;
  const defSide = side === 'home' ? 'away' : 'home';
  const attTeam = session[side];
  const defTeam = session[defSide];
  const order = side === 'home' ? po.homeOrder : po.awayOrder;
  const takenIdx = side === 'home' ? po.homeTaken : po.awayTaken;
  const takerEntry = order[takenIdx % Math.max(1, order.length)] || {
    id: `${attTeam.teamId}-pen-${takenIdx + 1}`,
    name: `${attTeam.teamName} Schütze`,
    shortName: 'Schütze',
    sho: 74,
    condition: 70,
  };
  const shooterEntity = attTeam.starters.find((p) => p.id === takerEntry.id) || null;
  const keeper = defTeam.starters.find((p) => p.slotId === 'GK' && !p.redCard) || defTeam.starters[0];
  const keeperSkill = keeper?.skills?.GK ?? 74;
  const shooterSkill = takerEntry.sho ?? shooterEntity?.skills?.SHO ?? 74;
  const shooterCond = takerEntry.condition ?? shooterEntity?.condition ?? 72;

  // Open-Football SHO vs GK penalty conversion model
  const convertProb = clamp(
    0.76 + (shooterSkill - 75) * 0.0048 - (keeperSkill - 75) * 0.0042 - (100 - shooterCond) * 0.001,
    0.52,
    0.91,
  );
  const scored = rng() < convertProb;

  const kickNumber = po.kicks.length + 1;
  const round = Math.floor((kickNumber - 1) / 2) + 1;

  if (side === 'home') {
    po.homeTaken += 1;
    if (scored) po.homeScore += 1;
  } else {
    po.awayTaken += 1;
    if (scored) po.awayScore += 1;
  }

  if (shooterEntity) {
    shooterEntity.matchRating = clamp(shooterEntity.matchRating + (scored ? 0.35 : -0.45), 4.0, 10.0);
  }
  if (keeper && !scored) {
    keeper.matchRating = clamp(keeper.matchRating + 0.55, 4.0, 10.0);
  }

  const kickRecord = {
    kickNumber,
    round,
    side,
    teamId: attTeam.teamId,
    teamName: attTeam.teamName,
    playerId: takerEntry.id,
    player: takerEntry.name,
    shortName: takerEntry.shortName,
    shooterSkill: Math.round(shooterSkill),
    keeperName: keeper?.name || 'Torwart',
    keeperSkill: Math.round(keeperSkill),
    scored,
    homeScore: po.homeScore,
    awayScore: po.awayScore,
  };
  po.kicks.push(kickRecord);

  // Move ball to penalty spot / goal line
  const penStartX = side === 'home' ? 88 : 12;
  const penTargetX = side === 'home' ? 98 : 2;
  const penTargetY = scored ? (rng() < 0.5 ? 43 : 57) : 50;
  session.ball = {
    x: side === 'home' ? 92 : 8,
    y: penTargetY,
    ownerSide: side,
    carrierName: takerEntry.shortName,
    carrierId: takerEntry.id,
    arc: {
      fromX: penStartX,
      fromY: 50,
      toX: penTargetX,
      toY: penTargetY,
      peakZ: scored ? 2.1 : 1.6,
      kind: 'penalty',
      step: session.stepCount,
    },
  };

  triggerHighlight3D(session, {
    kind: 'penalty',
    minute: 120,
    title: scored ? `ELFMETER-TOR! ${takerEntry.shortName}` : `ELFMETER! ${keeper?.shortName || 'Torwart'}`,
    subtitle: `${attTeam.teamName} (${po.homeScore}:${po.awayScore} i.E.)`,
    side,
    targetX: side === 'home' ? 92 : 8,
    targetY: penTargetY,
    durationSteps: 4,
  });
  session.lastAudioEvent = {
    type: scored ? 'goal' : 'chance',
    step: session.stepCount,
    minute: 120,
  };

  if (scored) {
    session.commentary.unshift({
      minute: 120,
      type: 'penalty-goal',
      tag: `ELFMETER #${kickNumber}`,
      side,
      text: `TREFFER im Elfmeterschießen! ${takerEntry.name} (${attTeam.teamName}, SHO ${Math.round(shooterSkill)}) lässt ${keeper?.name || 'dem Torwart'} keine Chance — ${po.homeScore}:${po.awayScore} i.E.!`,
    });
  } else {
    const saved = rng() < 0.72;
    session.commentary.unshift({
      minute: 120,
      type: 'penalty-miss',
      tag: `ELFMETER #${kickNumber}`,
      side: defSide,
      text: saved
        ? `GEHALTEN! ${keeper?.name || 'Torwart'} (${defTeam.teamName}, GK ${Math.round(keeperSkill)}) pariert den Elfmeter von ${takerEntry.name}! Weiterhin ${po.homeScore}:${po.awayScore} i.E.!`
        : `VERSCHOSSEN! ${takerEntry.name} (${attTeam.teamName}) setzt den Strafstoß an den Pfosten! Stand: ${po.homeScore}:${po.awayScore} i.E.!`,
    });
  }

  const winnerSide = checkPenaltyShootoutWinner(po);
  if (winnerSide) {
    const winnerTeam = session[winnerSide];
    po.active = false;
    po.completed = true;
    po.winnerSide = winnerSide;
    po.winnerTeamId = winnerTeam.teamId;
    session.winnerSide = winnerSide;
    session.winnerTeamId = winnerTeam.teamId;
    session.decidedBy = 'penalties';
    session.phase = 'fulltime';
    session.manOfTheMatch = computeManOfTheMatch(session);
    session.commentary.unshift({
      minute: 120,
      type: 'whistle',
      tag: 'ENTSCHEIDUNG',
      side: winnerSide,
      text: `ENTSCHEIDUNG IM ELFMETERSCHIESSEN! ${winnerTeam.teamName} gewinnt ${po.homeScore}:${po.awayScore} i.E. (nach ${session.home.score}:${session.away.score} n.V.)${session.manOfTheMatch ? ` · MOTM: ${session.manOfTheMatch.name} (${session.manOfTheMatch.matchRating})` : ''}!`,
    });
  } else {
    po.nextSide = side === 'home' ? 'away' : 'home';
    po.round = Math.floor(po.kicks.length / 2) + 1;
  }

  if (session.commentary.length > 80) {
    session.commentary = session.commentary.slice(0, 80);
  }
  return session;
}

export function createLiveMatchSession(
  league,
  fixture,
  {
    playerPool = [],
    seedSuffix = '',
    mode = '',
    isKnockout = false,
    knockoutMatch = null,
    promotionMatch = null,
    competitionLabel = '',
  } = {},
) {
  const resolvedMode = mode || (knockoutMatch ? 'knockout' : promotionMatch ? 'promotion-playoff' : isKnockout ? 'knockout' : 'league');
  const knockoutMode = Boolean(isKnockout || resolvedMode === 'knockout' || resolvedMode === 'promotion-playoff');

  const baseFixture = fixture || {};
  const homeId = baseFixture.homeId || knockoutMatch?.home?.teamId || promotionMatch?.homeId || promotionMatch?.home?.teamId;
  const awayId = baseFixture.awayId || knockoutMatch?.away?.teamId || promotionMatch?.awayId || promotionMatch?.away?.teamId;
  const homeFallbackName = baseFixture.homeName || knockoutMatch?.home?.teamName || promotionMatch?.homeName || promotionMatch?.home?.teamName || 'Heimteam';
  const awayFallbackName = baseFixture.awayName || knockoutMatch?.away?.teamName || promotionMatch?.awayName || promotionMatch?.away?.teamName || 'Gastteam';
  const fixtureId = baseFixture.id || knockoutMatch?.id || promotionMatch?.id || `live-${homeId}-${awayId}`;

  const homeTeam = findTeamAcrossLeagueAndTiers(league, homeId, homeFallbackName);
  const awayTeam = findTeamAcrossLeagueAndTiers(league, awayId, awayFallbackName);

  const matchDate = baseFixture.date || league?.gameSession?.currentDate || league?.currentDate || '';
  const homeLineup = buildLineupEntities(league, homeTeam, 'home', playerPool, matchDate);
  const awayLineup = buildLineupEntities(league, awayTeam, 'away', playerPool, matchDate);

  const seedStr = `live-${resolvedMode}-${league?.season || '2026/27'}-${fixtureId}-${seedSuffix || Date.now()}`;
  const seed = hashOpenFootballSeed(seedStr);
  const rng = createSeededRng(seed);
  const addedTime = 2 + Math.floor(rng() * 4); // 2..5 min
  const extraTimeAdded1 = 1 + Math.floor(rng() * 2); // 1..2 min
  const extraTimeAdded2 = 1 + Math.floor(rng() * 2); // 1..2 min

  const defaultCompLabel = competitionLabel
    || knockoutMatch?.roundLabel
    || (resolvedMode === 'promotion-playoff' ? (promotionMatch?.label || 'Aufstiegsspiel') : resolvedMode === 'knockout' ? 'K.-O.-PHASE' : `Spieltag ${baseFixture.round || 1}`);

  const session = {
    fixtureId,
    mode: resolvedMode,
    isKnockout: knockoutMode,
    knockoutMatchId: knockoutMatch?.id || (resolvedMode === 'knockout' ? fixtureId : null),
    promotionMatchId: promotionMatch?.id || (resolvedMode === 'promotion-playoff' ? fixtureId : null),
    competitionLabel: defaultCompLabel,
    round: Number(baseFixture.round) || 1,
    date: baseFixture.date || league?.currentDate || '',
    seed,
    stepCount: 0,
    minute: 0,
    addedTime,
    extraTimeAdded1,
    extraTimeAdded2,
    phase: 'pre-match', // 'pre-match' | 'first-half' | 'halftime' | 'second-half' | 'extra-time-break' | 'extra-time-1' | 'extra-time-halftime' | 'extra-time-2' | 'penalties' | 'fulltime'
    paused: false,
    speed: 2,
    viewMode: knockoutMode ? 'ticker' : 'auto-3d', // 'auto-3d' | '3d' | 'split' | 'ticker' | '2d'
    highlight3D: createDefaultHighlight3D(),
    lastAudioEvent: null,
    wentToExtraTime: false,
    wentToPenalties: false,
    decidedBy: null,
    winnerSide: null,
    winnerTeamId: null,
    penaltyShootout: null,
    momentum: 0, // -100 (away) to +100 (home)
    momentumHistory: [{ minute: 0, value: 0 }],
    home: {
      teamId: homeTeam.id,
      teamName: homeTeam.name,
      managerName: homeTeam.managerName || homeTeam.name,
      isHuman: homeTeam.managerType === 'human',
      formation: homeLineup.formation,
      preset: homeLineup.tacticalPreset,
      cohesionMultiplier: homeLineup.cohesionMultiplier,
      mentality: 'balanced',
      score: 0,
      subsUsed: 0,
      maxSubs: 5,
      starters: homeLineup.starters,
      bench: homeLineup.bench,
    },
    away: {
      teamId: awayTeam.id,
      teamName: awayTeam.name,
      managerName: awayTeam.managerName || awayTeam.name,
      isHuman: awayTeam.managerType === 'human',
      formation: awayLineup.formation,
      preset: awayLineup.tacticalPreset,
      cohesionMultiplier: awayLineup.cohesionMultiplier,
      mentality: 'balanced',
      score: 0,
      subsUsed: 0,
      maxSubs: 5,
      starters: awayLineup.starters,
      bench: awayLineup.bench,
    },
    ball: { x: 50, y: 50, ownerSide: 'home', carrierName: '', carrierId: '' },
    stats: {
      possessionTicks: { home: 1, away: 1 },
      possession: { home: 50, away: 50 },
      shots: { home: 0, away: 0 },
      shotsOnTarget: { home: 0, away: 0 },
      xG: { home: 0, away: 0 },
      corners: { home: 0, away: 0 },
      fouls: { home: 0, away: 0 },
      saves: { home: 0, away: 0 },
      yellowCards: { home: 0, away: 0 },
      redCards: { home: 0, away: 0 },
      counterAttacks: { home: 0, away: 0 },
      pressingTurnovers: { home: 0, away: 0 },
    },
    events: [],
    commentary: [
      {
        minute: 0,
        type: 'info',
        tag: knockoutMode ? 'K.O.-ANSTOSS' : 'ANSTOSS',
        side: 'neutral',
        text: knockoutMode
          ? `${defaultCompLabel}: ${homeTeam.name} trifft auf ${awayTeam.name} — K.-o.-Modus (Verlängerung & Elfmeterschießen bei Remis)!`
          : `Anstoß bereit: ${homeTeam.name} empfängt ${awayTeam.name} (Spieltag ${baseFixture.round || 1}).`,
      },
    ],
    lastGoalFlash: null,
    manOfTheMatch: null,
    committedToLeague: false,
  };

  return session;
}

export function setLiveMatchViewMode(session, viewMode) {
  if (!session) return { ok: false };
  if (!VALID_VIEW_MODES.includes(viewMode)) return { ok: false };
  session.viewMode = viewMode;
  return { ok: true, viewMode };
}

export function setLiveMatchTactic(session, side, { mentality, preset } = {}) {
  if (!session || (side !== 'home' && side !== 'away')) return { ok: false, error: 'Ungültige Seite.' };
  const team = session[side];
  const changes = [];
  if (mentality && LIVE_MENTALITIES[mentality] && team.mentality !== mentality) {
    team.mentality = mentality;
    changes.push(`Mentalität: ${LIVE_MENTALITIES[mentality].label}`);
  }
  if (preset && ['possession', 'gegenpressing', 'counter', 'compact'].includes(preset) && team.preset !== preset) {
    team.preset = preset;
    changes.push(`Stil: ${getTacticalProfile(preset).label}`);
  }
  if (changes.length) {
    session.commentary.unshift({
      minute: session.minute,
      type: 'tactic',
      tag: 'TAKTIK',
      side,
      text: `Taktik-Anpassung ${team.teamName}: ${changes.join(' · ')}.`,
    });
  }
  return { ok: true, changes };
}

export function makeLiveSubstitution(session, side, outPlayerId, inPlayerId) {
  if (!session || (side !== 'home' && side !== 'away')) return { ok: false, error: 'Ungültige Seite.' };
  if (session.phase === 'fulltime' || session.phase === 'penalties') {
    return { ok: false, error: 'Auswechslungen sind in dieser Phase nicht mehr möglich.' };
  }
  const team = session[side];
  if (team.subsUsed >= team.maxSubs) {
    return { ok: false, error: `Wechselkontingent (${team.maxSubs}) bereits ausgeschöpft.` };
  }
  const outIdx = team.starters.findIndex((p) => p.id === outPlayerId);
  const inIdx = team.bench.findIndex((p) => p.id === inPlayerId);
  if (outIdx < 0 || inIdx < 0) {
    return { ok: false, error: 'Spieler für Auswechslung nicht gefunden.' };
  }
  const outPlayer = team.starters[outIdx];
  if (outPlayer.redCard) {
    return { ok: false, error: 'Ein vom Platz gestellter Spieler kann nicht ausgewechselt werden.' };
  }
  const inPlayer = team.bench.splice(inIdx, 1)[0];
  const freshEntity = {
    ...inPlayer,
    slotId: outPlayer.slotId,
    skills: deriveOpenFootballSkills(inPlayer, outPlayer.slotId),
    condition: 100,
    enteredAt: session.minute,
    matchRating: 6.5,
    goals: 0,
    assists: 0,
    shots: 0,
    yellowCard: false,
    redCard: false,
    baseX: outPlayer.baseX,
    baseY: outPlayer.baseY,
    x: outPlayer.x,
    y: outPlayer.y,
  };
  team.starters[outIdx] = freshEntity;
  team.subsUsed += 1;
  session.commentary.unshift({
    minute: session.minute,
    type: 'sub',
    tag: 'WECHSEL',
    side,
    text: `Wechsel ${team.teamName}: ${freshEntity.name} (100% Kondition) kommt für ${outPlayer.name}.`,
  });
  return { ok: true, outPlayer, inPlayer: freshEntity };
}

function maybeAutoSubstituteCpu(session, side, rng) {
  const team = session[side];
  const maxCpuSubs = session.wentToExtraTime ? 5 : 3;
  if (team.isHuman || team.subsUsed >= maxCpuSubs || !team.bench.length) return;
  if (session.minute < 58 || session.minute % 9 !== 0) return;
  const tired = [...team.starters]
    .filter((p) => !p.redCard && p.slotId !== 'GK' && p.condition < 74)
    .sort((a, b) => a.condition - b.condition)[0];
  if (!tired) return;
  const sub = team.bench.find((b) => b.position !== 'GK') || team.bench[0];
  if (!sub || rng() > 0.65) return;
  makeLiveSubstitution(session, side, tired.id, sub.id);
}

function computeManOfTheMatch(session) {
  let best = null;
  for (const side of ['home', 'away']) {
    const team = session[side];
    for (const p of team.starters) {
      if (!best || p.matchRating > best.matchRating) {
        best = {
          id: p.id,
          name: p.name,
          position: p.position,
          rating: p.rating,
          shirtNumber: p.shirtNumber,
          matchRating: Math.round(p.matchRating * 10) / 10,
          goals: p.goals,
          assists: p.assists,
          teamId: team.teamId,
          teamName: team.teamName,
        };
      }
    }
  }
  return best;
}

function finalizeRegularOrExtraTimeMatch(session, decidedBy) {
  session.phase = 'fulltime';
  session.decidedBy = decidedBy;
  if (session.home.score > session.away.score) {
    session.winnerSide = 'home';
    session.winnerTeamId = session.home.teamId;
  } else if (session.away.score > session.home.score) {
    session.winnerSide = 'away';
    session.winnerTeamId = session.away.teamId;
  } else {
    session.winnerSide = null;
    session.winnerTeamId = null;
  }
  session.manOfTheMatch = computeManOfTheMatch(session);
  const suffix = decidedBy === 'extra-time' ? ' n.V.' : '';
  session.commentary.unshift({
    minute: session.minute,
    type: 'whistle',
    tag: 'ABPFIFF',
    side: 'neutral',
    text: `ABPFIFF! Endstand: ${session.home.teamName} ${session.home.score} : ${session.away.score}${suffix} ${session.away.teamName}${session.manOfTheMatch ? ` · MOTM: ${session.manOfTheMatch.name} (${session.manOfTheMatch.matchRating})` : ''}.`,
  });
  session.lastAudioEvent = { type: 'whistle', step: session.stepCount, minute: session.minute };
}

export function stepLiveMatchMinute(session) {
  if (!session || session.phase === 'fulltime') return session;

  if (session.phase === 'penalties') {
    return stepPenaltyKick(session);
  }

  session.lastGoalFlash = null;
  session.lastAudioEvent = null;
  session.stepCount += 1;
  refreshHighlight3DExpiry(session);
  const rng = createSeededRng((session.seed ^ Math.imul(session.stepCount, 2654435761)) >>> 0);

  if (session.phase === 'pre-match') {
    session.phase = 'first-half';
    session.lastAudioEvent = { type: 'whistle', step: session.stepCount, minute: 1 };
    session.commentary.unshift({
      minute: 1,
      type: 'whistle',
      tag: 'ANPFIFF',
      side: 'neutral',
      text: `Anpfiff! ${session.home.teamName} eröffnet die Partie.`,
    });
  } else if (session.phase === 'halftime') {
    session.phase = 'second-half';
    session.commentary.unshift({
      minute: 46,
      type: 'whistle',
      tag: '2. HALBZEIT',
      side: 'neutral',
      text: 'Wiederanpfiff zur 2. Halbzeit!',
    });
  } else if (session.phase === 'extra-time-break') {
    session.phase = 'extra-time-1';
    session.wentToExtraTime = true;
    session.minute = 90;
    // UEFA/FIFA knockout rule: +1 extra substitution in Extra Time
    session.home.maxSubs = Math.max(session.home.maxSubs, 6);
    session.away.maxSubs = Math.max(session.away.maxSubs, 6);
    for (const side of ['home', 'away']) {
      for (const p of session[side].starters) {
        if (!p.redCard) p.condition = clamp(p.condition + 4.0, 36, 100);
      }
    }
    session.commentary.unshift({
      minute: 91,
      type: 'whistle',
      tag: 'VERLÄNGERUNG',
      side: 'neutral',
      text: `Anpfiff zur 1. Halbzeit der Verlängerung! Beide Teams erhalten einen zusätzlichen 6. Wechsel.`,
    });
  } else if (session.phase === 'extra-time-halftime') {
    session.phase = 'extra-time-2';
    session.minute = 105;
    session.commentary.unshift({
      minute: 106,
      type: 'whistle',
      tag: '2. HZ VERL.',
      side: 'neutral',
      text: 'Seitenwechsel beendet — die letzten 15 Minuten vor einem möglichen Elfmeterschießen laufen!',
    });
  }

  session.minute += 1;
  const m = session.minute;

  // Drain stamina for all active players using Open-Football stamina curve
  for (const side of ['home', 'away']) {
    const team = session[side];
    const tac = getTacticalProfile(team.preset);
    const ment = LIVE_MENTALITIES[team.mentality] || LIVE_MENTALITIES.balanced;
    const drain = tac.staminaDrain * ment.drainMod;
    for (const p of team.starters) {
      if (p.redCard) continue;
      const minsOnPitch = Math.max(1, m - (p.enteredAt || 0));
      p.condition = computeStaminaCondition(minsOnPitch, p.skills.STA, drain, 100);
    }
  }

  maybeAutoSubstituteCpu(session, 'home', rng);
  maybeAutoSubstituteCpu(session, 'away', rng);

  const homeR = teamSectorRatings(session.home);
  const awayR = teamSectorRatings(session.away);

  // Possession roll
  const homeMidShare = clamp(0.5 + (homeR.mid - awayR.mid) * 0.0085 + 0.025, 0.28, 0.72);
  let attackingSide = rng() < homeMidShare ? 'home' : 'away';
  let defendingSide = attackingSide === 'home' ? 'away' : 'home';
  session.stats.possessionTicks[attackingSide] += 1;
  const totalTicks = session.stats.possessionTicks.home + session.stats.possessionTicks.away;
  session.stats.possession.home = Math.round((session.stats.possessionTicks.home / totalTicks) * 100);
  session.stats.possession.away = 100 - session.stats.possession.home;

  let attTeam = session[attackingSide];
  let defTeam = session[defendingSide];
  let attRatings = attackingSide === 'home' ? homeR : awayR;
  let defRatings = defendingSide === 'home' ? homeR : awayR;
  let attTac = getTacticalProfile(attTeam.preset);
  let triggeredCounter = false;

  // Open-Football Pressing Turnover -> Counter-Attack Flip
  const pressRatio = defRatings.press / Math.max(40, attRatings.buildUp + defRatings.press);
  if (rng() < pressRatio * 0.19) {
    session.stats.pressingTurnovers[defendingSide] += 1;
    session.stats.counterAttacks[defendingSide] += 1;
    // Flip possession into a dangerous counter-attack
    const prevDef = defendingSide;
    defendingSide = attackingSide;
    attackingSide = prevDef;
    attTeam = session[attackingSide];
    defTeam = session[defendingSide];
    attRatings = attackingSide === 'home' ? homeR : awayR;
    defRatings = defendingSide === 'home' ? homeR : awayR;
    attTac = getTacticalProfile(attTeam.preset);
    triggeredCounter = true;

    if (rng() < 0.38) {
      const presser = pickWeightedPlayer(
        attTeam.starters.filter((p) => p.slotId !== 'GK'),
        (p) => (['DM', 'LCM', 'RCM', 'LW', 'RW'].includes(p.slotId) ? 2.6 : 1.0),
        rng,
      );
      session.commentary.unshift({
        minute: m,
        type: 'pressing',
        tag: 'PRESSING',
        side: attackingSide,
        text: `Ballgewinn durch hohes Pressing! ${presser?.name || attTeam.teamName} schaltet blitzschnell für ${attTeam.teamName} um.`,
      });
    }
  }

  // Update live momentum (-100..+100)
  const dirSign = attackingSide === 'home' ? 1 : -1;
  const baseMomentumDelta = dirSign * (triggeredCounter ? 10 : 4.5);
  session.momentum = clamp(Math.round(session.momentum * 0.86 + baseMomentumDelta), -100, 100);

  // Move players & ball along pitch
  const progressX = attackingSide === 'home'
    ? 48 + rng() * 40
    : 52 - rng() * 40;
  updatePitchPositions(session, attackingSide, progressX, rng);

  if (triggeredCounter) {
    triggerHighlight3D(session, {
      kind: 'counter',
      minute: m,
      title: `KONTER · ${attTeam.teamName}`,
      subtitle: 'Blitzschnelles Umschaltspiel',
      side: attackingSide,
      targetX: session.ball.x,
      targetY: session.ball.y,
      durationSteps: 3,
    });
  }

  // Chance creation roll (~24% per minute; boosted on counter-attack turnovers)
  const advantage = (attRatings.att + attRatings.mid * 0.45) - (defRatings.def + defRatings.mid * 0.35);
  const counterBoost = triggeredCounter ? 0.14 : 0;
  const chanceProb = clamp(0.215 + advantage * 0.0024 + counterBoost, 0.10, 0.48);

  if (rng() < chanceProb) {
    const shooter = pickWeightedPlayer(
      attTeam.starters,
      (p) => (p.slotId === 'ST' ? 5.2 : ['LW', 'RW'].includes(p.slotId) ? 3.8 : ['LCM', 'RCM'].includes(p.slotId) ? 2.2 : p.slotId === 'GK' ? 0.01 : 0.9) * (p.skills.SHO / 75),
      rng,
    );
    const assister = pickWeightedPlayer(
      attTeam.starters.filter((p) => p.id !== shooter?.id && p.slotId !== 'GK'),
      (p) => (['LCM', 'RCM', 'LW', 'RW'].includes(p.slotId) ? 3.5 : 1.4) * (p.skills.PAS / 75),
      rng,
    );
    const keeper = defTeam.starters.find((p) => p.slotId === 'GK') || defTeam.starters[0];

    const phaseRoll = rng();
    const attackPhase = triggeredCounter || phaseRoll < 0.22 * attTac.counterMod
      ? 'counter'
      : phaseRoll < 0.38
        ? 'set-piece'
        : 'open-play';
    if (attackPhase === 'counter' && !triggeredCounter) {
      session.stats.counterAttacks[attackingSide] += 1;
    }

    const xgShot = clamp(
      0.06 + rng() * 0.24 + advantage * 0.0018 + (attackPhase === 'counter' ? 0.04 : 0),
      0.03,
      0.62,
    );
    const xgRounded = Math.round(xgShot * 100) / 100;
    session.stats.shots[attackingSide] += 1;
    session.stats.xG[attackingSide] = Math.round((session.stats.xG[attackingSide] + xgShot) * 100) / 100;
    if (shooter) shooter.shots += 1;

    session.momentum = clamp(Math.round(session.momentum + dirSign * (8 + xgShot * 22)), -100, 100);

    // Position ball near goal
    const shotFromX = session.ball.x;
    const shotFromY = session.ball.y;
    session.ball.x = attackingSide === 'home' ? 91 : 9;
    session.ball.y = 42 + rng() * 16;
    session.ball.arc = {
      fromX: shotFromX,
      fromY: shotFromY,
      toX: attackingSide === 'home' ? 98 : 2,
      toY: session.ball.y,
      peakZ: 2.2 + rng() * 1.6,
      kind: 'shot',
      step: session.stepCount,
    };

    const onTargetProb = clamp(0.42 + ((shooter?.skills?.SHO ?? 75) - 70) * 0.006, 0.28, 0.70);
    if (rng() < onTargetProb) {
      session.stats.shotsOnTarget[attackingSide] += 1;
      const gkFactor = ((keeper?.skills?.GK ?? 75) - 72) * 0.0045;
      const goalProb = clamp(xgShot * 1.18 - gkFactor, 0.07, 0.58);

      if (rng() < goalProb) {
        attTeam.score += 1;
        if (shooter) {
          shooter.goals += 1;
          shooter.matchRating = clamp(shooter.matchRating + 1.1, 4.5, 10.0);
        }
        const hasAssist = assister && rng() < 0.74;
        if (hasAssist) {
          assister.assists += 1;
          assister.matchRating = clamp(assister.matchRating + 0.55, 4.5, 10.0);
        }
        if (keeper) keeper.matchRating = clamp(keeper.matchRating - 0.25, 4.5, 10.0);

        session.momentum = clamp(Math.round(session.momentum + dirSign * 26), -100, 100);

        const event = {
          minute: m,
          teamId: attTeam.teamId,
          teamName: attTeam.teamName,
          playerId: shooter?.id || '',
          player: shooter?.name || 'Stürmer',
          assistId: hasAssist ? assister.id : '',
          assist: hasAssist ? assister.name : '',
          type: 'goal',
          phase: attackPhase,
          xG: xgRounded,
        };
        session.events.push(event);
        session.lastGoalFlash = {
          minute: m,
          side: attackingSide,
          teamName: attTeam.teamName,
          scorer: event.player,
          assist: event.assist,
          scoreText: `${session.home.score} : ${session.away.score}`,
          xG: xgRounded,
        };
        const phaseLabel = attackPhase === 'counter'
          ? ' nach blitzschnellem Konter'
          : attackPhase === 'set-piece'
            ? ' nach einem Standard'
            : '';
        session.commentary.unshift({
          minute: m,
          type: 'goal',
          tag: 'TOR',
          xG: xgRounded,
          side: attackingSide,
          text: `TOR für ${attTeam.teamName}! ${event.player} trifft${phaseLabel}${event.assist ? ` (Vorlage: ${event.assist})` : ''} — ${session.home.score}:${session.away.score}!`,
        });
        session.ball.arc = {
          fromX: shotFromX,
          fromY: shotFromY,
          toX: attackingSide === 'home' ? 99 : 1,
          toY: clamp(46 + rng() * 8, 44, 56),
          peakZ: 2.6 + rng() * 1.4,
          kind: 'goal',
          step: session.stepCount,
        };
        triggerHighlight3D(session, {
          kind: 'goal',
          minute: m,
          title: `TOR! ${event.player}`,
          subtitle: `${attTeam.teamName} · ${session.home.score}:${session.away.score}`,
          side: attackingSide,
          targetX: attackingSide === 'home' ? 95 : 5,
          targetY: session.ball.y,
          durationSteps: 5,
        });
        session.lastAudioEvent = { type: 'goal', step: session.stepCount, minute: m };
      } else {
        session.stats.saves[defendingSide] += 1;
        if (keeper) keeper.matchRating = clamp(keeper.matchRating + 0.25, 4.5, 10.0);
        if (rng() < 0.45) session.stats.corners[attackingSide] += 1;
        if (xgShot >= 0.16) {
          triggerHighlight3D(session, {
            kind: 'chance',
            minute: m,
            title: `GROSSCHANCE · ${shooter?.shortName || attTeam.teamName}`,
            subtitle: `Parade ${keeper?.shortName || 'Torwart'} (xG ${xgRounded.toFixed(2)})`,
            side: attackingSide,
            targetX: attackingSide === 'home' ? 91 : 9,
            targetY: session.ball.y,
            durationSteps: 3,
          });
          session.lastAudioEvent = { type: 'chance', step: session.stepCount, minute: m };
        }
        if (xgShot >= 0.19) {
          session.commentary.unshift({
            minute: m,
            type: 'chance',
            tag: 'GROSSCHANCE',
            xG: xgRounded,
            side: attackingSide,
            text: `Glanzparade von ${keeper?.name || 'dem Torwart'}! ${shooter?.name || 'Angreifer'} verpasst das Tor nur knapp.`,
          });
        }
      }
    } else if (rng() < 0.28) {
      session.stats.corners[attackingSide] += 1;
    }
  } else if (rng() < 0.085) {
    // Foul / card roll
    session.stats.fouls[defendingSide] += 1;
    if (rng() < 0.24) {
      const fouler = pickWeightedPlayer(
        defTeam.starters.filter((p) => p.slotId !== 'GK'),
        (p) => (['DM', 'LCB', 'RCB', 'LB', 'RB'].includes(p.slotId) ? 2.8 : 1.0),
        rng,
      );
      if (fouler && !fouler.redCard) {
        if (fouler.yellowCard && rng() < 0.25) {
          fouler.redCard = true;
          fouler.matchRating = clamp(fouler.matchRating - 1.2, 3.5, 10.0);
          session.stats.redCards[defendingSide] += 1;
          session.commentary.unshift({
            minute: m,
            type: 'card-red',
            tag: 'GELB-ROT',
            side: defendingSide,
            text: `GELB-ROT! ${fouler.name} (${defTeam.teamName}) muss vom Platz!`,
          });
          session.lastAudioEvent = { type: 'card', step: session.stepCount, minute: m };
        } else if (!fouler.yellowCard) {
          fouler.yellowCard = true;
          fouler.matchRating = clamp(fouler.matchRating - 0.15, 4.0, 10.0);
          session.stats.yellowCards[defendingSide] += 1;
          session.commentary.unshift({
            minute: m,
            type: 'card-yellow',
            tag: 'GELBE KARTE',
            side: defendingSide,
            text: `Gelbe Karte für ${fouler.name} (${defTeam.teamName}) nach taktischem Foul.`,
          });
          session.lastAudioEvent = { type: 'card', step: session.stepCount, minute: m };
        }
      }
    }
  }

  if (m % 3 === 0 || session.lastGoalFlash) {
    session.momentumHistory.push({ minute: m, value: session.momentum });
    if (session.momentumHistory.length > 50) {
      session.momentumHistory = session.momentumHistory.slice(-50);
    }
  }

  // Keep commentary bounded
  if (session.commentary.length > 80) {
    session.commentary = session.commentary.slice(0, 80);
  }

  // Phase transitions: Halftime -> Fulltime -> Extra Time -> Penalties
  if (m === 45 && session.phase === 'first-half') {
    session.phase = 'halftime';
    session.ball = { x: 50, y: 50, ownerSide: 'home', carrierName: '', carrierId: '' };
    session.lastAudioEvent = { type: 'whistle', step: session.stepCount, minute: 45 };
    session.commentary.unshift({
      minute: 45,
      type: 'whistle',
      tag: 'HALBZEIT',
      side: 'neutral',
      text: `Halbzeitpfiff! Stand: ${session.home.teamName} ${session.home.score} : ${session.away.score} ${session.away.teamName}.`,
    });
  } else if (session.phase === 'second-half' && m >= 90 + session.addedTime) {
    if (session.isKnockout && session.home.score === session.away.score) {
      session.phase = 'extra-time-break';
      session.wentToExtraTime = true;
      session.ball = { x: 50, y: 50, ownerSide: 'home', carrierName: '', carrierId: '' };
      session.commentary.unshift({
        minute: m,
        type: 'whistle',
        tag: 'VERLÄNGERUNG',
        side: 'neutral',
        text: `Nach 90 Minuten steht es ${session.home.score}:${session.away.score}! Im K.-o.-Modus folgt nun die VERLÄNGERUNG (2x15 Min.)!`,
      });
    } else {
      const decidedBy = session.home.score === session.away.score ? 'draw' : 'regular';
      finalizeRegularOrExtraTimeMatch(session, decidedBy);
    }
  } else if (session.phase === 'extra-time-1' && m >= 105 + session.extraTimeAdded1) {
    session.phase = 'extra-time-halftime';
    session.ball = { x: 50, y: 50, ownerSide: 'home', carrierName: '', carrierId: '' };
    session.commentary.unshift({
      minute: 105,
      type: 'whistle',
      tag: 'HZ VERLÄNGERUNG',
      side: 'neutral',
      text: `Pause in der Verlängerung! Spielstand: ${session.home.teamName} ${session.home.score} : ${session.away.score} ${session.away.teamName}.`,
    });
  } else if (session.phase === 'extra-time-2' && m >= 120 + session.extraTimeAdded2) {
    session.minute = 120;
    if (session.home.score !== session.away.score) {
      finalizeRegularOrExtraTimeMatch(session, 'extra-time');
    } else {
      initPenaltyShootout(session);
    }
  }

  return session;
}

export function finishLiveMatchInstantly(session) {
  if (!session) return session;
  let guard = 0;
  while (session.phase !== 'fulltime' && guard < 280) {
    stepLiveMatchMinute(session);
    guard += 1;
  }
  return session;
}

export function buildLiveMatchStatsSummary(session) {
  const homeAvgCond = Math.round(
    session.home.starters.reduce((sum, p) => sum + p.condition, 0) / Math.max(1, session.home.starters.length),
  );
  const awayAvgCond = Math.round(
    session.away.starters.reduce((sum, p) => sum + p.condition, 0) / Math.max(1, session.away.starters.length),
  );
  return {
    possession: { ...session.stats.possession },
    shots: { ...session.stats.shots },
    shotsOnTarget: { ...session.stats.shotsOnTarget },
    xG: {
      home: Number(session.stats.xG.home.toFixed(2)),
      away: Number(session.stats.xG.away.toFixed(2)),
    },
    corners: { ...session.stats.corners },
    fouls: { ...session.stats.fouls },
    saves: { ...session.stats.saves },
    yellowCards: { ...session.stats.yellowCards },
    redCards: { ...session.stats.redCards },
    counterAttacks: { ...session.stats.counterAttacks },
    pressingTurnovers: { ...session.stats.pressingTurnovers },
    endCondition: { home: homeAvgCond, away: awayAvgCond },
    substitutions: { home: session.home.subsUsed, away: session.away.subsUsed },
    wentToExtraTime: Boolean(session.wentToExtraTime),
    wentToPenalties: Boolean(session.wentToPenalties),
    decidedBy: session.decidedBy || 'regular',
  };
}

export function applyLiveMatchToKnockout(league, session) {
  if (!league || !session) return { league, error: 'Ungültige K.-o.-Live-Sitzung.' };
  if (session.phase !== 'fulltime') {
    finishLiveMatchInstantly(session);
  }
  const matchId = session.knockoutMatchId || session.fixtureId;
  const penaltyScore = session.wentToPenalties && session.penaltyShootout
    ? {
        home: session.penaltyShootout.homeScore,
        away: session.penaltyShootout.awayScore,
        kicks: session.penaltyShootout.kicks,
      }
    : null;

  const res = recordKnockoutMatchScore(league, matchId, session.home.score, session.away.score, {
    penaltyScore,
    extraTime: Boolean(session.wentToExtraTime),
    liveStats: buildLiveMatchStatsSummary(session),
    events: session.events,
    manOfTheMatch: session.manOfTheMatch || computeManOfTheMatch(session),
    syncedVia: 'Open-Football Live-Ticker',
  });
  if (res.error) return res;
  session.committedToLeague = true;
  return res;
}

export function applyLiveMatchToLeague(league, session) {
  if (!league || !session) return { league, error: 'Ungültige Live-Match-Sitzung.' };
  if (session.phase !== 'fulltime') {
    finishLiveMatchInstantly(session);
  }

  const next = structuredClone(league);
  const idx = (next.schedule ?? []).findIndex((f) => f.id === session.fixtureId);
  if (idx < 0) return { league, error: 'Spiel im Saisonkalender nicht gefunden.' };

  const fixture = next.schedule[idx];
  const motm = session.manOfTheMatch || computeManOfTheMatch(session);
  const stats = buildLiveMatchStatsSummary(session);

  const totalMins = Math.max(90, Number(session.minute) || 90);
  const mapLiveLineup = (starters) => (starters || []).map((p) => ({
    id: p.id,
    name: p.name,
    position: p.position,
    rating: p.rating,
    shirtNumber: p.shirtNumber,
    matchRating: Math.round((Number(p.matchRating) || 6.5) * 10) / 10,
    goals: Number(p.goals) || 0,
    assists: Number(p.assists) || 0,
    minutesPlayed: Math.max(1, totalMins - (Number(p.enteredAt) || 0)),
  }));

  const homeMapped = mapLiveLineup(session.home.starters);
  const awayMapped = mapLiveLineup(session.away.starters);

  const simCompat = {
    homeScore: session.home.score,
    awayScore: session.away.score,
    events: session.events,
    stats,
    manOfTheMatch: motm,
    lineups: {
      home: homeMapped,
      away: awayMapped,
    },
    homeLineup: homeMapped,
    awayLineup: awayMapped,
  };

  const completedFixture = {
    ...fixture,
    status: 'completed',
    homeScore: session.home.score,
    awayScore: session.away.score,
    events: session.events,
    stats,
    manOfTheMatch: motm,
    syncedVia: 'In-Game Simulation',
    editedAt: new Date().toISOString(),
  };

  next.schedule[idx] = completedFixture;
  next.matchHistory ??= [];
  next.matchHistory = next.matchHistory.filter((m) => (m.matchId ?? m.fixtureId) !== fixture.id);
  next.matchHistory.push({
    matchId: fixture.id,
    fixtureId: fixture.id,
    round: fixture.round,
    date: fixture.date,
    homeId: fixture.homeId,
    awayId: fixture.awayId,
    homeScore: session.home.score,
    awayScore: session.away.score,
    at: new Date().toISOString(),
    source: 'in-game-live-simulation',
  });

  recordMatchToPlayerStats(next, simCompat, completedFixture);

  // Keep playerDynamics minutesPlayed & appearances aligned after live matches
  next.playerDynamics ??= {};
  const syncLiveSideDynamics = (mappedLineup, sideTeamId) => {
    for (const p of mappedLineup) {
      if (!p?.id || String(p.id).includes('-auto-')) continue;
      const existing = next.playerDynamics[p.id] || {
        playerId: p.id,
        teamId: sideTeamId,
        morale: Number(next.playerMorale?.[p.id]?.score ?? 74) || 74,
        gmTrust: 72,
        minutesPlayed: 0,
        appearances: 0,
        competitionAlert: false,
        transferListed: false,
      };
      existing.teamId = sideTeamId || existing.teamId;
      existing.minutesPlayed = Math.round((Number(existing.minutesPlayed) || 0) + (Number(p.minutesPlayed) || 90));
      existing.appearances = Math.max(
        (Number(existing.appearances) || 0) + 1,
        Number(next.playerStats?.[p.id]?.matches) || 0,
      );
      next.playerDynamics[p.id] = existing;
    }
  };
  syncLiveSideDynamics(homeMapped, fixture.homeId);
  syncLiveSideDynamics(awayMapped, fixture.awayId);

  session.committedToLeague = true;

  return { league: next, fixture: completedFixture };
}
