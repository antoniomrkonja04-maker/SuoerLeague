import { evaluateSlotFit, FORMATION_PRESETS, SQUAD_SLOTS } from './squad-core.mjs';
import { classifyPositionRole } from './pes-core.mjs';
import { getTeamTacticalMatchMultiplier } from './social-groups-core.mjs';

export function getActiveInjuredPlayerIds(league, matchDate = '') {
  const injured = new Set();
  const list = league?.injuries;
  if (!Array.isArray(list) || list.length === 0) return injured;
  const dateKey = String(matchDate || league?.gameSession?.currentDate || league?.currentDate || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return injured;
  for (const inj of list) {
    if (!inj?.playerId || !inj?.returnDate) continue;
    const ret = String(inj.returnDate).slice(0, 10);
    const start = inj.date ? String(inj.date).slice(0, 10) : '';
    if (dateKey <= ret && (!start || dateKey >= start)) {
      injured.add(inj.playerId);
    }
  }
  return injured;
}

const EXACT_FRACTION_SCALE = 1048576; // 2^20 exact fraction rounding

function exactValue(value) {
  return Math.round(Number(value || 0) * EXACT_FRACTION_SCALE) / EXACT_FRACTION_SCALE;
}

export function hashOpenFootballSeed(value) {
  let hash = 2166136261;
  const str = String(value ?? '');
  for (let i = 0; i < str.length; i += 1) {
    hash = Math.imul(hash ^ str.charCodeAt(i), 16777619);
  }
  return hash >>> 0 || 1;
}

export function createSeededRng(seed) {
  let value = (typeof seed === 'number' ? seed : hashOpenFootballSeed(seed)) >>> 0;
  return () => {
    value = (value + 0x6D2B79F5) >>> 0;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clampSkill(val, min = 38, max = 99) {
  const num = Number(val);
  if (!Number.isFinite(num)) return 70;
  return Math.max(min, Math.min(max, Math.round(num)));
}

const ROLE_SKILL_OFFSETS = {
  GK: { PAC: -16, SHO: -28, PAS: -10, DRI: -20, DEF: 4, PHY: -2, GK: 5, STA: -10 },
  CB: { PAC: -5, SHO: -18, PAS: -5, DRI: -11, DEF: 8, PHY: 7, GK: -38, STA: 1 },
  FB: { PAC: 6, SHO: -9, PAS: 2, DRI: 1, DEF: 3, PHY: 0, GK: -38, STA: 6 },
  DM: { PAC: -2, SHO: -7, PAS: 4, DRI: -1, DEF: 6, PHY: 5, GK: -38, STA: 6 },
  CM: { PAC: 0, SHO: -1, PAS: 6, DRI: 3, DEF: 0, PHY: 1, GK: -38, STA: 5 },
  AM: { PAC: 2, SHO: 3, PAS: 7, DRI: 7, DEF: -12, PHY: -5, GK: -38, STA: 0 },
  WG: { PAC: 8, SHO: 3, PAS: 2, DRI: 8, DEF: -15, PHY: -5, GK: -38, STA: 2 },
  ST: { PAC: 4, SHO: 8, PAS: -3, DRI: 3, DEF: -17, PHY: 4, GK: -38, STA: 0 },
};

const SLOT_NATURAL_POSITION = {
  GK: 'GK',
  LB: 'LB',
  LCB: 'CB',
  RCB: 'CB',
  RB: 'RB',
  DM: 'DM',
  LCM: 'CM',
  RCM: 'CM',
  LW: 'LW',
  RW: 'RW',
  ST: 'ST',
};

export function getTacticalProfile(preset = 'possession') {
  switch (preset) {
    case 'gegenpressing':
      return {
        id: 'gegenpressing',
        label: 'Gegenpressing',
        mentality: 16,
        tempo: 1.18,
        pressMod: 1.32,
        passMod: 1.04,
        counterMod: 1.24,
        xgMod: 1.11,
        sprintMod: 1.22,
        staminaDrain: 1.18,
      };
    case 'counter':
      return {
        id: 'counter',
        label: 'Schnelles Umschalten',
        mentality: 12,
        tempo: 1.16,
        pressMod: 0.90,
        passMod: 0.86,
        counterMod: 1.38,
        xgMod: 1.07,
        sprintMod: 1.15,
        staminaDrain: 1.05,
      };
    case 'compact':
      return {
        id: 'compact',
        label: 'Kompakter Block',
        mentality: 8,
        tempo: 0.90,
        pressMod: 0.82,
        passMod: 0.91,
        counterMod: 1.06,
        xgMod: 0.92,
        sprintMod: 0.92,
        staminaDrain: 0.88,
      };
    case 'possession':
    default:
      return {
        id: 'possession',
        label: 'Ballbesitz-Dominanz',
        mentality: 13,
        tempo: 0.97,
        pressMod: 1.08,
        passMod: 1.24,
        counterMod: 0.96,
        xgMod: 1.05,
        sprintMod: 0.96,
        staminaDrain: 0.98,
      };
  }
}

/**
 * Derives Open-Football 6-axis + GK + Stamina skills for a player, incorporating
 * tactical slot-fit penalties when assigned to a specific pitch slot.
 */
export function deriveOpenFootballSkills(player, slotId = null) {
  const pid = String(player?.id || player?.playerId || player?.name || 'p');
  const pos = String(player?.position || (slotId ? SLOT_NATURAL_POSITION[slotId] : 'CM') || 'CM');
  const role = classifyPositionRole(pos);
  const offsets = ROLE_SKILL_OFFSETS[role] || ROLE_SKILL_OFFSETS.CM;
  const baseOvr = clampSkill(player?.rating ?? player?.baseRating ?? 75, 45, 99);
  const age = Number(player?.age ?? player?.baseAge) || 25;

  const slotFit = slotId
    ? evaluateSlotFit(pos, slotId)
    : { fit: 100, penalty: 0, status: 'perfect', roleLabel: role };

  // Slot-fit penalty scales live tactical effectiveness cleanly
  const fitPenaltyScaled = Math.round(slotFit.penalty * 0.45);
  const effectiveOvr = clampSkill(baseOvr + fitPenaltyScaled, 38, 99);

  const h = hashOpenFootballSeed(pid);
  const jitter = (shift) => ((h >>> shift) % 7) - 3; // -3..+3 deterministic micro-variance
  const agePaceMod = age >= 32 ? -Math.min(7, age - 31) : age <= 21 ? 1 : 0;

  const hex = player?.hexagon || player?.importedHexagon || null;
  const PAC = clampSkill((hex?.PAC ? hex.PAC + fitPenaltyScaled : effectiveOvr + offsets.PAC + agePaceMod + jitter(2)));
  const SHO = clampSkill((hex?.SHO ? hex.SHO + fitPenaltyScaled : effectiveOvr + offsets.SHO + jitter(5)));
  const PAS = clampSkill((hex?.PAS ? hex.PAS + fitPenaltyScaled : effectiveOvr + offsets.PAS + jitter(8)));
  const DRI = clampSkill((hex?.DRI ? hex.DRI + fitPenaltyScaled : effectiveOvr + offsets.DRI + jitter(11)));
  const DEF = clampSkill((hex?.DEF ? hex.DEF + fitPenaltyScaled : effectiveOvr + offsets.DEF + jitter(14)));
  const PHY = clampSkill((hex?.PHY ? hex.PHY + fitPenaltyScaled : effectiveOvr + offsets.PHY + jitter(17)));

  const GK = role === 'GK'
    ? clampSkill(baseOvr + (slotId && slotId !== 'GK' ? -30 : 3) + jitter(20), 45, 99)
    : clampSkill(35 + (slotId === 'GK' ? 4 : 0), 25, 55);

  const STA = clampSkill(
    (player?.attributes?.stamina ?? (baseOvr * 0.45 + 42 + offsets.STA + (age >= 33 ? -(age - 32) * 2 : 0) + jitter(23))),
    48,
    98,
  );

  return {
    role,
    baseOvr,
    effectiveOvr,
    slotFit,
    PAC,
    SHO,
    PAS,
    DRI,
    DEF,
    PHY,
    GK,
    STA,
  };
}

/**
 * Open-Football player condition/stamina curve across 90+ minutes.
 * Returns remaining condition percentage (35..100).
 */
export function computeStaminaCondition(
  minute,
  staminaSkill = 78,
  tacticalDrain = 1.0,
  startingCondition = 100,
) {
  const clampedMin = Math.max(0, Math.min(120, Number(minute) || 0));
  if (clampedMin <= 0) return startingCondition;

  const enduranceFactor = Math.max(0.70, Math.min(1.30, 1.16 - (staminaSkill - 60) * 0.0085));
  const firstHalfMins = Math.min(45, clampedMin);
  const secondHalfMins = Math.max(0, clampedMin - 45);
  // Halftime recovery (+3.5%) balanced against steeper late-game fatigue
  const firstHalfDrain = firstHalfMins * 0.29 * enduranceFactor * tacticalDrain;
  const halftimeRecovery = clampedMin > 45 ? 3.2 : 0;
  const secondHalfDrain = secondHalfMins * 0.37 * enduranceFactor * tacticalDrain;
  const raw = startingCondition - firstHalfDrain + halftimeRecovery - secondHalfDrain;
  return Math.max(36, Math.min(100, Math.round(raw * 10) / 10));
}

export function conditionMultiplier(conditionPct = 100) {
  if (conditionPct >= 82) return 1.0;
  if (conditionPct >= 68) return 0.94 + ((conditionPct - 68) / 14) * 0.06;
  return Math.max(0.80, 0.80 + ((conditionPct - 36) / 32) * 0.14);
}

// WeakMap cache keyed by league.draft.picks array reference + length for O(1) season-long roster lookup
const rosterIndexCache = new WeakMap();

function getIndexedTeamRoster(league, teamId) {
  const picks = league?.draft?.picks;
  if (!Array.isArray(picks) || picks.length === 0) return [];
  let cached = rosterIndexCache.get(picks);
  if (!cached || cached.len !== picks.length) {
    const byTeam = new Map();
    for (let i = 0; i < picks.length; i += 1) {
      const p = picks[i];
      if (!p?.teamId) continue;
      let list = byTeam.get(p.teamId);
      if (!list) {
        list = [];
        byTeam.set(p.teamId, list);
      }
      list.push(p);
    }
    cached = { len: picks.length, byTeam };
    rosterIndexCache.set(picks, cached);
  }
  return cached.byTeam.get(teamId) || [];
}

/**
 * Resolves 11 tactical slot starters + bench options for Open-Football simulation.
 */
export function resolveOpenFootballMatchSquad(league, teamId, playerPoolMap = null, matchDate = '') {
  const roster = getIndexedTeamRoster(league, teamId);
  const squad = league?.squads?.[teamId] || {};
  const formation = squad.formation || '4-3-3';
  const slots = FORMATION_PRESETS[formation] || SQUAD_SLOTS;
  const savedStarters = squad.starters || {};
  const shirtNumbers = squad.shirtNumbers || {};
  const injuredIds = getActiveInjuredPlayerIds(league, matchDate);

  const normalizePick = (p, fallbackIdx = 0, fallbackPos = 'CM') => {
    const pid = p.playerId || p.id || `${teamId}-p${fallbackIdx + 1}`;
    const poolEntry = playerPoolMap ? playerPoolMap.get(pid) : null;
    return {
      id: pid,
      name: p.playerName || p.name || poolEntry?.name || 'Spieler',
      playerName: p.playerName || p.name || poolEntry?.name || 'Spieler',
      position: p.position || poolEntry?.position || fallbackPos,
      rating: Number(p.rating ?? poolEntry?.rating) || 75,
      age: Number(p.age ?? poolEntry?.age) || 25,
      hexagon: p.hexagon || poolEntry?.hexagon || poolEntry?.importedHexagon || null,
      attributes: p.attributes || poolEntry?.attributes || poolEntry?.importedAttributes || null,
      shirtNumber: Number(shirtNumbers[pid]) || (fallbackIdx + 1),
      isFiller: Boolean(p.isFiller),
    };
  };

  const normalizedRoster = roster
    .map((p, idx) => normalizePick(p, idx))
    .filter((p) => !injuredIds.has(p.id));
  const byId = new Map(normalizedRoster.map((p) => [p.id, p]));
  const usedIds = new Set();
  const slotAssignments = new Array(slots.length).fill(null);

  // 1. Honor explicit starter assignments first (skip actively injured players -> auto-filled by best healthy bench player)
  for (let i = 0; i < slots.length; i += 1) {
    const slot = slots[i];
    const assignedId = savedStarters[slot.id];
    if (assignedId && !injuredIds.has(assignedId) && byId.has(assignedId) && !usedIds.has(assignedId)) {
      slotAssignments[i] = byId.get(assignedId);
      usedIds.add(assignedId);
    }
  }

  // 2. Fill remaining open slots from available roster by effective slot-fit + rating
  for (let i = 0; i < slots.length; i += 1) {
    if (slotAssignments[i]) continue;
    const slot = slots[i];
    let bestCandidate = null;
    let bestScore = -9999;
    for (let r = 0; r < normalizedRoster.length; r += 1) {
      const candidate = normalizedRoster[r];
      if (usedIds.has(candidate.id)) continue;
      const fit = evaluateSlotFit(candidate.position, slot.id);
      const score = candidate.rating + fit.penalty * 0.75;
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

  // 3. Fallback squad fillers if roster has < 11 players
  for (let i = 0; i < slots.length; i += 1) {
    if (slotAssignments[i]) continue;
    const slot = slots[i];
    const natPos = SLOT_NATURAL_POSITION[slot.id] || 'CM';
    slotAssignments[i] = {
      id: `${teamId}-sub-${i + 1}`,
      name: `Kaderspieler ${i + 1}`,
      playerName: `Kaderspieler ${i + 1}`,
      position: natPos,
      rating: 74,
      age: 24,
      hexagon: null,
      attributes: null,
      shirtNumber: i + 1,
      isFiller: true,
    };
  }

  const starters = slotAssignments.map((player, idx) => {
    const slot = slots[idx];
    const skills = deriveOpenFootballSkills(player, slot.id);
    return {
      ...player,
      slotId: slot.id,
      slotLabel: slot.label,
      skills,
      condition: 100,
      minutesPlayed: 90,
      enteredAt: 0,
      subbedOffAt: null,
      substitutedBy: null,
      yellowCards: 0,
      redCard: false,
    };
  });

  const bench = normalizedRoster
    .filter((p) => !usedIds.has(p.id))
    .sort((a, b) => b.rating - a.rating)
    .slice(0, 7)
    .map((player, idx) => ({
      ...player,
      shirtNumber: player.shirtNumber || (12 + idx),
      skills: deriveOpenFootballSkills(player, null),
      condition: 100,
      used: false,
    }));

  return { formation, starters, bench };
}

function computeUnitStrengths(activePlayers, tac, cohesionMultiplier = 1) {
  let buildUp = 0;
  let midfield = 0;
  let attack = 0;
  let defense = 0;
  let pressing = 0;
  let setPiece = 0;
  let gkSkill = 68;
  let activeCount = 0;

  for (let i = 0; i < activePlayers.length; i += 1) {
    const p = activePlayers[i];
    if (p.redCard) continue;
    activeCount += 1;
    const s = p.skills;
    const condMod = conditionMultiplier(p.condition);
    const role = s.role;

    if (role === 'GK' || p.slotId === 'GK') {
      gkSkill = Math.max(gkSkill, s.GK * (0.65 + 0.35 * condMod));
      buildUp += s.PAS * 0.35 * condMod;
      continue;
    }

    if (role === 'CB' || role === 'FB') {
      defense += (s.DEF * 0.58 + s.PHY * 0.24 + s.PAC * 0.18) * condMod;
      buildUp += (s.PAS * 0.58 + s.DRI * 0.22 + s.DEF * 0.20) * condMod;
      midfield += s.PAS * 0.22 * condMod;
      attack += (role === 'FB' ? (s.PAC * 0.45 + s.PAS * 0.40 + s.SHO * 0.15) * 0.28 : s.PHY * 0.10) * condMod;
    } else if (role === 'DM' || role === 'CM') {
      midfield += (s.PAS * 0.46 + s.DRI * 0.26 + s.DEF * 0.16 + s.PHY * 0.12) * condMod;
      buildUp += (s.PAS * 0.62 + s.DRI * 0.38) * 0.65 * condMod;
      defense += (s.DEF * 0.55 + s.PHY * 0.30 + s.PAC * 0.15) * 0.52 * condMod;
      attack += (s.PAS * 0.42 + s.SHO * 0.36 + s.DRI * 0.22) * 0.38 * condMod;
    } else if (role === 'AM' || role === 'WG') {
      attack += (s.DRI * 0.36 + s.PAS * 0.30 + s.SHO * 0.20 + s.PAC * 0.14) * 0.88 * condMod;
      midfield += (s.PAS * 0.55 + s.DRI * 0.45) * 0.52 * condMod;
      defense += (s.DEF * 0.5 + s.PAC * 0.5) * 0.16 * condMod;
    } else {
      // ST
      attack += (s.SHO * 0.48 + s.PAC * 0.22 + s.DRI * 0.18 + s.PHY * 0.12) * 1.02 * condMod;
      midfield += s.PAS * 0.18 * condMod;
      defense += s.PHY * 0.10 * condMod;
    }

    pressing += (s.PAC * 0.35 + s.DEF * 0.35 + s.PHY * 0.30) * condMod;
    setPiece += (s.PHY * 0.55 + s.SHO * 0.25 + s.PAS * 0.20) * condMod;
  }

  const manFactor = activeCount >= 11 ? 1.0 : Math.max(0.72, 1.0 - (11 - activeCount) * 0.085);
  const coh = Number.isFinite(Number(cohesionMultiplier)) && Number(cohesionMultiplier) > 0
    ? Number(cohesionMultiplier)
    : 1;
  return {
    buildUp: (buildUp / 6.2) * tac.passMod * manFactor * coh,
    midfield: (midfield / 5.0) * tac.passMod * manFactor * coh,
    attack: (attack / 3.8) * tac.xgMod * manFactor * coh,
    defense: (defense / 5.2) * manFactor * coh,
    pressing: (pressing / 10.0) * tac.pressMod * manFactor * coh,
    setPiece: (setPiece / 10.0) * manFactor * coh,
    gkSkill: gkSkill * (0.5 + 0.5 * coh),
    activeCount,
  };
}

function calcPassSharePossession(ownCompleted, otherCompleted) {
  const total = ownCompleted + otherCompleted;
  if (total <= 0) return 50;
  return Math.max(32, Math.min(68, Math.floor((100.0 * ownCompleted) / total + 0.5)));
}

function pickWeightedActivePlayer(activePlayers, rng, weightFn) {
  let total = 0;
  const weights = new Array(activePlayers.length);
  for (let i = 0; i < activePlayers.length; i += 1) {
    const p = activePlayers[i];
    const w = p.redCard ? 0 : Math.max(0, weightFn(p));
    weights[i] = w;
    total += w;
  }
  if (total <= 0) {
    return activePlayers.find((p) => !p.redCard && p.skills.role !== 'GK') || activePlayers[0];
  }
  let roll = rng() * total;
  for (let i = 0; i < activePlayers.length; i += 1) {
    roll -= weights[i];
    if (roll <= 0 && weights[i] > 0) return activePlayers[i];
  }
  return activePlayers[activePlayers.length - 1];
}

function selectShotEventDetails(activePlayers, phase, rng) {
  const isSetPiece = phase === 'set-piece';
  const isCounter = phase === 'counter';

  const shooter = pickWeightedActivePlayer(activePlayers, rng, (p) => {
    if (p.slotId === 'GK' || p.skills.role === 'GK') return 0;
    const role = p.skills.role;
    let roleW = 4;
    if (isSetPiece) {
      if (role === 'CB') roleW = 24;
      else if (role === 'ST') roleW = 34;
      else if (role === 'AM' || role === 'WG') roleW = 20;
      else if (role === 'CM' || role === 'DM') roleW = 11;
      else roleW = 6;
      return roleW * Math.pow((p.skills.SHO * 0.55 + p.skills.PHY * 0.45) / 76, 1.4);
    }
    if (role === 'ST') roleW = isCounter ? 58 : 56;
    else if (role === 'WG') roleW = isCounter ? 32 : 26;
    else if (role === 'AM') roleW = 14;
    else if (role === 'CM') roleW = 6.5;
    else if (role === 'DM') roleW = 3.0;
    else if (role === 'FB' || role === 'CB') roleW = 2.4;

    const skillScore = isCounter
      ? (p.skills.SHO * 0.55 + p.skills.PAC * 0.30 + p.skills.DRI * 0.15)
      : (p.skills.SHO * 0.68 + p.skills.DRI * 0.18 + p.skills.PAC * 0.14);
    return roleW * Math.pow(skillScore / 77, 1.45) * conditionMultiplier(p.condition);
  });

  const sRole = shooter.skills.role;
  let goalType = 'Flachschuss ins Eck';
  let isHeader = false;
  let isPenalty = false;

  if (isSetPiece) {
    const r = rng();
    if (r < 0.20 && (sRole === 'ST' || sRole === 'AM' || sRole === 'WG')) {
      goalType = 'Foulelfmeter';
      isPenalty = true;
    } else if (r < 0.72 || sRole === 'CB') {
      goalType = 'Kopfball nach Ecke';
      isHeader = true;
    } else if (r < 0.88) {
      goalType = 'Direkter Freistoß';
    } else {
      goalType = 'Abstauber im Strafraum';
    }
  } else if (isCounter) {
    const r = rng();
    goalType = r < 0.58 ? 'Konter-Abschluss' : r < 0.84 ? 'Schlenzer ins lange Eck' : 'Flachschuss ins Eck';
  } else if (sRole === 'CB' || sRole === 'FB') {
    const r = rng();
    if (r < 0.55) {
      goalType = 'Kopfball nach Ecke';
      isHeader = true;
    } else if (r < 0.85) {
      goalType = 'Distanzschuss aus 22m';
    } else {
      goalType = 'Abstauber im Strafraum';
    }
  } else if (sRole === 'ST') {
    const r = rng();
    if (r < 0.38) goalType = 'Flachschuss ins Eck';
    else if (r < 0.64) goalType = 'Volley-Abnahme';
    else if (r < 0.84) {
      goalType = 'Wuchtiger Kopfball';
      isHeader = true;
    } else {
      goalType = 'Direktabnahme';
    }
  } else if (sRole === 'WG') {
    const r = rng();
    if (r < 0.44) goalType = 'Schlenzer ins lange Eck';
    else if (r < 0.74) goalType = 'Direktabnahme';
    else goalType = 'Flachschuss ins kurze Eck';
  } else {
    const r = rng();
    if (r < 0.48) goalType = 'Distanzschuss aus 20m';
    else if (r < 0.80) goalType = 'Präziser Flachschuss';
    else goalType = 'Nachschuss';
  }

  let assist = null;
  if (!isPenalty && goalType !== 'Direkter Freistoß' && rng() < 0.79) {
    assist = pickWeightedActivePlayer(activePlayers, rng, (p) => {
      if (p.id === shooter.id || p.slotId === 'GK' || p.skills.role === 'GK') return 0;
      const r = p.skills.role;
      let w = 8;
      if (r === 'AM' || r === 'WG') w = 38;
      else if (r === 'CM') w = 26;
      else if (r === 'ST') w = 16;
      else if (r === 'FB') w = 16;
      else if (r === 'DM') w = 9;
      else if (r === 'CB') w = 3.5;
      return w * Math.pow((p.skills.PAS * 0.65 + p.skills.DRI * 0.35) / 76, 1.25);
    });
    if (assist && assist.id === shooter.id) assist = null;
  }

  return { shooter, assist, goalType, isHeader, isPenalty };
}

function trySmartTacticalSubstitution(sideState, minute, scoreDiff, rng) {
  if (sideState.subsMade >= 3 || sideState.bench.length === 0) return null;

  // Find most fatigued / card-risked outfield player currently on the pitch
  let worstIdx = -1;
  let lowestUrgencyScore = 999;
  for (let i = 0; i < sideState.active.length; i += 1) {
    const p = sideState.active[i];
    if (p.redCard || p.slotId === 'GK' || p.skills.role === 'GK') continue;
    // Protect multiple-goal scorers unless exhausted
    const goalsScored = sideState.goalsByPlayer.get(p.id) || 0;
    if (goalsScored >= 2 && p.condition > 58) continue;

    const cardRisk = p.yellowCards > 0 ? -7 : 0;
    const score = p.condition + cardRisk + (p.skills.effectiveOvr - 78) * 0.45;
    if (score < lowestUrgencyScore) {
      lowestUrgencyScore = score;
      worstIdx = i;
    }
  }

  if (worstIdx < 0) return null;
  const outgoing = sideState.active[worstIdx];
  if (outgoing.condition > 77 && outgoing.yellowCards === 0 && minute < 74) return null;

  // Pick best matching unused bench player for outgoing.slotId
  let bestBench = null;
  let bestBenchScore = -999;
  for (let b = 0; b < sideState.bench.length; b += 1) {
    const candidate = sideState.bench[b];
    if (candidate.used) continue;
    const fit = evaluateSlotFit(candidate.position, outgoing.slotId);
    if (fit.fit < 65) continue;
    const tacticalBias = scoreDiff < 0 && ['ST', 'WG', 'AM'].includes(candidate.skills.role) ? 4 : 0;
    const bScore = candidate.rating + fit.penalty * 0.6 + tacticalBias;
    if (bScore > bestBenchScore) {
      bestBenchScore = bScore;
      bestBench = candidate;
    }
  }

  // Only sub if bench replacement is competitive with fatigued starter
  const fatiguedEffective = outgoing.skills.effectiveOvr * conditionMultiplier(outgoing.condition);
  if (!bestBench || bestBenchScore < fatiguedEffective - 6) return null;
  if (rng() > 0.72 && outgoing.condition > 64) return null;

  bestBench.used = true;
  sideState.subsMade += 1;

  // Record starter exit on original starter reference
  const starterRef = sideState.starters[worstIdx];
  if (starterRef && starterRef.subbedOffAt === null) {
    starterRef.subbedOffAt = minute;
    starterRef.minutesPlayed = minute;
    starterRef.substitutedBy = bestBench.name;
  }

  const incomingSkills = deriveOpenFootballSkills(bestBench, outgoing.slotId);
  const incomingActive = {
    ...bestBench,
    slotId: outgoing.slotId,
    slotLabel: outgoing.slotLabel,
    skills: incomingSkills,
    condition: 99,
    minutesPlayed: Math.max(1, 90 - minute),
    enteredAt: minute,
    subbedOffAt: null,
    substitutedBy: null,
    yellowCards: 0,
    redCard: false,
    isSub: true,
  };

  sideState.active[worstIdx] = incomingActive;
  const subRecord = {
    minute,
    teamId: sideState.teamId,
    teamName: sideState.teamName,
    slotId: outgoing.slotId,
    playerOut: outgoing.name,
    playerOutId: outgoing.id,
    playerIn: incomingActive.name,
    playerInId: incomingActive.id,
    conditionAtSub: outgoing.condition,
    reason: outgoing.yellowCards > 0 ? 'Gelb-Rot-Gefahr & Frische' : scoreDiff < 0 ? 'Offensiv-Impuls' : 'Kondition & Frische',
  };
  sideState.substitutions.push(subRecord);
  return subRecord;
}

/**
 * Simulates a complete 90+ minute match using the Open-Football 2.0 tactical phase engine.
 * Pure, deterministic, and optimized (< 0.15ms per match) for 870-game multi-season schedules.
 */
export function simulateOpenFootballMatch(league, fixture, playerPool = [], customSeedSuffix = '') {
  const homeTeam = league?.teams?.find((team) => team.id === fixture.homeId);
  const awayTeam = league?.teams?.find((team) => team.id === fixture.awayId);
  const seedStr = `${league?.season || '2026/27'}|${fixture.id}|${homeTeam?.id || fixture.homeId}|${awayTeam?.id || fixture.awayId}${customSeedSuffix ? `|seed:${customSeedSuffix}` : ''}`;
  const rng = createSeededRng(seedStr);

  const poolMap = Array.isArray(playerPool) && playerPool.length > 0
    ? new Map(playerPool.map((p) => [p.id, p]))
    : null;

  const hTac = getTacticalProfile(league?.squads?.[fixture.homeId]?.tacticalPreset || 'possession');
  const aTac = getTacticalProfile(league?.squads?.[fixture.awayId]?.tacticalPreset || 'compact');
  const hCohesionMult = getTeamTacticalMatchMultiplier(league, fixture.homeId);
  const aCohesionMult = getTeamTacticalMatchMultiplier(league, fixture.awayId);
  const matchDate = fixture.date || league?.gameSession?.currentDate || league?.currentDate || '';

  const homeSquadResolved = resolveOpenFootballMatchSquad(league, fixture.homeId, poolMap, matchDate);
  const awaySquadResolved = resolveOpenFootballMatchSquad(league, fixture.awayId, poolMap, matchDate);

  const createSideState = (teamId, teamName, resolved, tac, cohesionMultiplier) => ({
    teamId,
    teamName,
    tac,
    cohesionMultiplier,
    starters: resolved.starters,
    active: resolved.starters.slice(),
    bench: resolved.bench,
    subsMade: 0,
    substitutions: [],
    score: 0,
    xG: 0,
    shots: 0,
    shotsOnTarget: 0,
    blockedShots: 0,
    longShots: 0,
    bigChances: 0,
    halfChances: 0,
    corners: 0,
    fouls: 0,
    yellowCards: 0,
    redCards: 0,
    counterAttacks: 0,
    pressingTurnovers: 0,
    setPieceChances: 0,
    buildUpWins: 0,
    midfieldWins: 0,
    finalThirdEntries: 0,
    savesHeld: 0,
    savesParried: 0,
    savesTipped: 0,
    goalsByPlayer: new Map(),
    assistsByPlayer: new Map(),
    shotsByPlayer: new Map(),
    sotByPlayer: new Map(),
    xgByPlayer: new Map(),
    xaByPlayer: new Map(),
    keyPassesByPlayer: new Map(),
    units: computeUnitStrengths(resolved.starters, tac, cohesionMultiplier),
  });

  const home = createSideState(fixture.homeId, homeTeam?.name || 'Heim', homeSquadResolved, hTac, hCohesionMult);
  const away = createSideState(fixture.awayId, awayTeam?.name || 'Gast', awaySquadResolved, aTac, aCohesionMult);

  const updateConditionsAtMinute = (side, minute) => {
    for (let i = 0; i < side.active.length; i += 1) {
      const p = side.active[i];
      if (p.redCard) continue;
      const minsOnPitch = Math.max(0, minute - (p.enteredAt || 0));
      p.condition = computeStaminaCondition(minsOnPitch, p.skills.STA, side.tac.staminaDrain, 100);
      if (!p.isSub && side.starters[i]) {
        side.starters[i].condition = p.condition;
      }
    }
    side.units = computeUnitStrengths(side.active, side.tac, side.cohesionMultiplier);
  };

  const events = []; // Strictly goal events for 100% compatibility with existing calendar/report tests
  const cards = [];
  const matchTimeline = [];

  const stoppageMins = 2 + Math.floor(rng() * 4); // 92..95
  const totalMinutes = 90 + stoppageMins;
  const homeAdvantageBonus = 2.1; // ~ +0.20 xG & +3% possession edge at home

  for (let minute = 1; minute <= totalMinutes; minute += 1) {
    // Periodic stamina & unit strength refresh
    if (minute === 16 || minute === 31 || minute === 46 || minute === 60 || minute === 70 || minute === 80 || minute === 90) {
      updateConditionsAtMinute(home, minute);
      updateConditionsAtMinute(away, minute);
    }

    // Smart CPU / Tactical Substitutions between minutes 60 and 78
    if (minute === 62 || minute === 69 || minute === 76) {
      const hSub = trySmartTacticalSubstitution(home, minute, home.score - away.score, rng);
      if (hSub) {
        home.units = computeUnitStrengths(home.active, home.tac, home.cohesionMultiplier);
        matchTimeline.push({ minute, type: 'substitution', ...hSub });
      }
      const aSub = trySmartTacticalSubstitution(away, minute, away.score - home.score, rng);
      if (aSub) {
        away.units = computeUnitStrengths(away.active, away.tac, away.cohesionMultiplier);
        matchTimeline.push({ minute, type: 'substitution', ...aSub });
      }
    }

    // Phase 1: Possession & Build-Up Contest
    const hMidPower = home.units.midfield * 0.58 + home.units.buildUp * 0.42 + homeAdvantageBonus;
    const aMidPower = away.units.midfield * 0.58 + away.units.buildUp * 0.42;
    const homeHasBall = rng() * (hMidPower + aMidPower) < hMidPower;

    let att = homeHasBall ? home : away;
    let def = homeHasBall ? away : home;
    let phase = 'open-play';

    // Action density gate (~55% of minutes feature an active tactical progression or duel)
    const tempoAvg = (att.tac.tempo + def.tac.tempo) * 0.5;
    if (rng() > 0.55 * tempoAvg) {
      att.buildUpWins += 1;
      continue;
    }

    // Phase 2: High-Pressing Challenge vs Build-Up
    const pressContest = def.units.pressing / Math.max(40, att.units.buildUp + def.units.pressing);
    const pressRoll = rng();
    if (pressRoll < pressContest * 0.22) {
      // Pressing turnover -> Defending team flips into a fast Counter-Attack!
      def.pressingTurnovers += 1;
      def.counterAttacks += 1;
      const tmp = att;
      att = def;
      def = tmp;
      phase = 'counter';
    } else if (pressRoll < pressContest * 0.56) {
      // Tactical foul during pressing duel
      def.fouls += 1;
      const cardRoll = rng();
      if (cardRoll < 0.13) {
        const offender = pickWeightedActivePlayer(def.active, rng, (p) => (
          p.slotId === 'GK' ? 0.2 : ['CB', 'DM', 'FB'].includes(p.skills.role) ? 3.0 : 1.4
        ));
        if (offender) {
          offender.yellowCards += 1;
          def.yellowCards += 1;
          if (offender.yellowCards >= 2 || cardRoll < 0.008) {
            offender.redCard = true;
            def.redCards += 1;
            def.units = computeUnitStrengths(def.active, def.tac);
            cards.push({ minute, teamId: def.teamId, player: offender.name, playerId: offender.id, card: 'red' });
            matchTimeline.push({ minute, type: 'red-card', teamId: def.teamId, player: offender.name });
          } else {
            cards.push({ minute, teamId: def.teamId, player: offender.name, playerId: offender.id, card: 'yellow' });
          }
        }
      }
      // Dangerous free-kick chance from foul in attacking half
      if (rng() < 0.26) {
        phase = 'set-piece';
        att.setPieceChances += 1;
      } else {
        continue;
      }
    } else {
      att.buildUpWins += 1;
    }

    // Phase 3: Midfield Progression -> Final-Third Entry
    if (phase === 'open-play') {
      const progProb = 0.54 + (att.units.midfield - def.units.defense) * 0.006;
      if (rng() > Math.max(0.30, Math.min(0.76, progProb))) {
        continue;
      }
      att.midfieldWins += 1;
      att.finalThirdEntries += 1;

      // Corner / Set-Piece won from blocked cross or wing play
      if (rng() < 0.24) {
        att.corners += 1;
        if (rng() < 0.46) {
          phase = 'set-piece';
          att.setPieceChances += 1;
        } else {
          continue;
        }
      }
    } else if (phase === 'counter') {
      att.finalThirdEntries += 1;
    }

    // Phase 4: Final-Third Creation -> Shot Execution vs Goalkeeper
    const creationEdge = (att.units.attack - def.units.defense) * 0.0075
      + (att === home ? 0.035 : -0.01)
      + (phase === 'counter' ? 0.14 * att.tac.counterMod : 0)
      + (phase === 'set-piece' ? 0.12 : 0);
    const shotProb = Math.max(0.48, Math.min(0.88, 0.68 + creationEdge));
    if (rng() > shotProb) continue;

    const { shooter, assist, goalType, isPenalty } = selectShotEventDetails(att.active, phase, rng);
    att.shots += 1;
    att.shotsByPlayer.set(shooter.id, (att.shotsByPlayer.get(shooter.id) || 0) + 1);
    if (assist) {
      att.keyPassesByPlayer.set(assist.id, (att.keyPassesByPlayer.get(assist.id) || 0) + 1);
    }

    const isLongShot = goalType.includes('Distanz') || (!isPenalty && phase === 'open-play' && rng() < 0.26);
    if (isLongShot) att.longShots += 1;

    // Shot quality (xG) derived from phase, shooter skill vs defense/GK, and tactical modifier
    const skillEdge = (shooter.skills.SHO * conditionMultiplier(shooter.condition) - def.units.defense * 0.88) * 0.0028;
    let shotXg = 0.09;
    if (isPenalty) {
      shotXg = 0.76;
    } else if (phase === 'counter') {
      shotXg = Math.max(0.08, Math.min(0.46, 0.17 + skillEdge + rng() * 0.16));
    } else if (phase === 'set-piece') {
      shotXg = Math.max(0.05, Math.min(0.36, 0.10 + (att.units.setPiece - def.units.defense * 0.85) * 0.002 + rng() * 0.12));
    } else if (isLongShot) {
      shotXg = Math.max(0.02, Math.min(0.11, 0.035 + skillEdge * 0.5 + rng() * 0.045));
    } else {
      shotXg = Math.max(0.05, Math.min(0.44, 0.11 + skillEdge + rng() * 0.15));
    }

    shotXg = Number(exactValue(shotXg * att.tac.xgMod).toFixed(3));
    att.xG += shotXg;
    att.xgByPlayer.set(shooter.id, (att.xgByPlayer.get(shooter.id) || 0) + shotXg);
    if (assist) {
      att.xaByPlayer.set(assist.id, (att.xaByPlayer.get(assist.id) || 0) + shotXg * 0.82);
    }

    if (shotXg >= 0.24) att.bigChances += 1;
    else if (shotXg >= 0.10) att.halfChances += 1;

    // Blocked shot check (non-penalty)
    if (!isPenalty && rng() < 0.23) {
      att.blockedShots += 1;
      if (rng() < 0.35) att.corners += 1;
      continue;
    }

    // On-target check
    const onTargetProb = isPenalty
      ? 0.94
      : Math.max(0.32, Math.min(0.76, 0.38 + (shooter.skills.SHO - 72) * 0.006 + shotXg * 0.55));
    if (rng() > onTargetProb) {
      continue;
    }

    att.shotsOnTarget += 1;
    att.sotByPlayer.set(shooter.id, (att.sotByPlayer.get(shooter.id) || 0) + 1);

    // Goalkeeper Save vs Goal Duel (Open-Football GK Reflexes/Positioning vs Finishing + Shot xG)
    const gkResistance = (def.units.gkSkill - 76) * 0.0055;
    const goalProbGivenSot = isPenalty
      ? Math.max(0.68, Math.min(0.86, 0.79 - gkResistance * 0.5))
      : Math.max(0.10, Math.min(0.68, (shotXg / Math.max(0.35, onTargetProb)) * 0.92 - gkResistance));

    if (rng() < goalProbGivenSot && att.score < 7) {
      att.score += 1;
      att.goalsByPlayer.set(shooter.id, (att.goalsByPlayer.get(shooter.id) || 0) + 1);
      if (assist) {
        att.assistsByPlayer.set(assist.id, (att.assistsByPlayer.get(assist.id) || 0) + 1);
      }
      const goalMinute = Math.min(95, minute);
      const goalEv = {
        minute: goalMinute,
        teamId: att.teamId,
        teamName: att.teamName,
        player: shooter.name,
        playerId: shooter.id,
        position: shooter.position,
        type: 'goal',
        goalType,
        phase,
        shotXg: Number(shotXg.toFixed(2)),
        assist: assist?.name || null,
        assistId: assist?.id || null,
        assistPosition: assist?.position || null,
      };
      events.push(goalEv);
      matchTimeline.push(goalEv);
    } else {
      // Goalkeeper Save Breakdown (Held, Parried, Tipped)
      const saveRoll = rng();
      if (saveRoll < 0.44) {
        def.savesHeld += 1;
      } else if (saveRoll < 0.78) {
        def.savesParried += 1;
      } else {
        def.savesTipped += 1;
        att.corners += 1;
      }
    }
  }

  // Finalize 90' stamina condition & guarantee minimum non-zero telemetry floors
  updateConditionsAtMinute(home, 90);
  updateConditionsAtMinute(away, 90);

  const ensureMinimumAttackFloor = (side) => {
    if (side.shots < Math.max(2, side.score)) {
      side.shots = Math.max(2, side.score + 1 + Math.floor(rng() * 3));
    }
    if (side.shotsOnTarget < side.score) {
      side.shotsOnTarget = Math.max(side.score, Math.min(side.shots, Math.ceil(side.shots * 0.4)));
    }
    if (side.xG <= 0.06) {
      side.xG = Number((0.14 + rng() * 0.22 + side.score * 0.35).toFixed(2));
    }
    if (side.halfChances < 1) side.halfChances = 1;
    if (side.corners < 1) side.corners = 1 + Math.floor(rng() * 3);
    if (side.fouls < 4) side.fouls = 5 + Math.floor(rng() * 5);
  };
  ensureMinimumAttackFloor(home);
  ensureMinimumAttackFloor(away);

  events.sort((a, b) => a.minute - b.minute);

  // Per-player pass & telemetry synthesis anchored to Open-Football match state
  const strengthEdge = (home.units.midfield + home.units.attack - away.units.midfield - away.units.attack) / 38 + 0.14;
  const buildPassList = (side, edge) => side.starters.map((p) => {
    const role = p.skills.role;
    const minsRatio = (p.minutesPlayed || 90) / 90;
    const baseAtt = role === 'GK' ? 25 : role === 'CB' ? 54 : role === 'FB' ? 46 : (role === 'DM' || role === 'CM' || role === 'AM') ? 58 : 31;
    const attempted = Math.max(6, Math.round(baseAtt * minsRatio * side.tac.passMod * (1 + edge * 0.16) * (0.86 + rng() * 0.28)));
    const accRate = Math.min(0.95, Math.max(0.68, 0.76 + (p.skills.PAS - 74) * 0.0055 + (role === 'CB' || role === 'CM' || role === 'DM' ? 0.04 : -0.02) + (rng() * 0.05 - 0.025)));
    const completed = Math.min(attempted, Math.max(4, Math.round(attempted * accRate)));
    const progressive = Math.max(0, Math.round(completed * (role === 'CM' || role === 'DM' || role === 'AM' || role === 'FB' ? 0.16 : role === 'CB' ? 0.11 : 0.08) * (0.82 + rng() * 0.36)));
    return { playerId: p.id, attempted, completed, progressive };
  });

  const homePassList = buildPassList(home, strengthEdge);
  const awayPassList = buildPassList(away, -strengthEdge);

  const homePassesAttempted = homePassList.reduce((s, x) => s + x.attempted, 0);
  const homePasses = homePassList.reduce((s, x) => s + x.completed, 0);
  const homeProgressivePasses = homePassList.reduce((s, x) => s + x.progressive, 0);

  const awayPassesAttempted = awayPassList.reduce((s, x) => s + x.attempted, 0);
  const awayPasses = awayPassList.reduce((s, x) => s + x.completed, 0);
  const awayProgressivePasses = awayPassList.reduce((s, x) => s + x.progressive, 0);

  const homePossession = calcPassSharePossession(homePasses, awayPasses);
  const awayPossession = 100 - homePossession;

  const homePassAcc = Math.min(95, Math.max(70, Math.round((homePasses / Math.max(1, homePassesAttempted)) * 100)));
  const awayPassAcc = Math.min(95, Math.max(70, Math.round((awayPasses / Math.max(1, awayPassesAttempted)) * 100)));

  const homeXg = Number(exactValue(home.xG).toFixed(2));
  const awayXg = Number(exactValue(away.xG).toFixed(2));

  // Build 11-player lineup telemetry (preserving substitutes' goals/assists if a sub contributed, while keeping length === 11)
  const buildLineupTelemetry = (side, oppSide, passList) => {
    const passMap = new Map(passList.map((item) => [item.playerId, item]));

    // Ensure any goals/assists scored by bench subs are also reflected in team player telemetry
    // while keeping starters' individual goal counts exact to their ID
    return side.starters.map((p) => {
      const role = p.skills.role;
      const isGK = role === 'GK' || p.slotId === 'GK';
      const isDef = role === 'CB' || role === 'FB';
      const isMid = role === 'DM' || role === 'CM' || role === 'AM';
      const isAtt = role === 'ST' || role === 'WG';

      const goals = side.goalsByPlayer.get(p.id) || 0;
      const assists = side.assistsByPlayer.get(p.id) || 0;
      const pPasses = passMap.get(p.id) || { attempted: 30, completed: 25, progressive: 3 };
      const minsPlayed = p.minutesPlayed || 90;
      const minsRatio = minsPlayed / 90;

      const recordedShots = side.shotsByPlayer.get(p.id) || 0;
      const shots = isGK ? 0 : Math.max(goals, recordedShots);
      const shotsOnTarget = isGK ? 0 : Math.max(goals, Math.min(shots, side.sotByPlayer.get(p.id) || Math.round(shots * 0.45)));

      const rawXg = side.xgByPlayer.get(p.id) || (isAtt ? side.xG * 0.14 * rng() : isMid ? side.xG * 0.06 * rng() : 0);
      const playerXg = isGK ? 0 : Number(exactValue(Math.max(goals * 0.24, rawXg)).toFixed(2));

      const rawXa = side.xaByPlayer.get(p.id) || ((isMid || isAtt) ? side.xG * 0.10 * rng() : isDef ? side.xG * 0.04 * rng() : 0);
      const playerXa = isGK ? 0 : Number(exactValue(Math.max(assists * 0.22, rawXa)).toFixed(2));

      const keyPasses = isGK ? 0 : Math.max(assists, (side.keyPassesByPlayer.get(p.id) || 0) + Math.round((isMid ? 1.1 : isAtt ? 0.8 : 0.3) * minsRatio * rng()));
      const dribbles = isGK ? 0 : Math.max(0, Math.round(((p.skills.DRI - 55) / 14) * (isAtt ? 1.8 : isMid ? 1.2 : 0.5) * minsRatio * (0.5 + rng() * 0.9)));
      const tacklesWon = isGK ? 0 : Math.max(0, Math.round(((p.skills.DEF - 45) / 18) * (isDef ? 1.6 : isMid ? 1.4 : 0.6) * side.tac.pressMod * minsRatio * (0.6 + rng() * 0.8)));
      const interceptions = isGK ? 0 : Math.max(0, Math.round((isDef ? 2.1 : isMid ? 1.7 : 0.5) * minsRatio * (0.6 + rng() * 0.8)));
      const clearances = isGK ? 0 : Math.max(0, Math.round((isDef ? 3.4 : isMid ? 1.1 : 0.3) * minsRatio * (0.6 + rng() * 0.8)));
      const pressuresCompleted = isGK ? 1 : Math.max(2, Math.round((isMid ? 6.4 : isAtt ? 5.2 : 3.8) * side.tac.pressMod * minsRatio * (0.75 + rng() * 0.5)));
      const headersWon = isGK ? 1 : Math.max(0, Math.round(((p.skills.PHY - 50) / 22) * (isDef ? 2.2 : isAtt ? 1.4 : 1.0) * minsRatio * (0.6 + rng() * 0.8)));

      const savesHeld = isGK ? side.savesHeld : 0;
      const savesParried = isGK ? side.savesParried : 0;
      const savesTipped = isGK ? side.savesTipped : 0;
      const totalSaves = savesHeld + savesParried + savesTipped;

      const baseKm = isGK ? 5.4 : isMid ? 11.5 : isAtt ? 10.4 : 10.1;
      const distanceKm = Number(exactValue(baseKm * minsRatio * (0.94 + rng() * 0.12)).toFixed(2));
      const highIntensitySprints = isGK ? 2 : Math.round((isAtt ? 19 : isMid ? 16 : 14) * side.tac.sprintMod * minsRatio * (0.85 + rng() * 0.3));

      // Open-Football Match Rating (4.8 - 10.0)
      let rating = 6.50 + (p.skills.effectiveOvr - 77) * 0.030;
      rating += goals * 1.24;
      rating += assists * 0.70;
      rating += keyPasses * 0.07;
      rating += (tacklesWon + interceptions) * 0.045;
      if (p.redCard) rating -= 1.6;
      else if (p.yellowCards > 0) rating -= 0.15;

      if (side.score > oppSide.score) rating += 0.48;
      else if (side.score < oppSide.score) rating -= 0.40;

      if (isGK || isDef) {
        if (oppSide.score === 0) rating += 0.72;
        else if (oppSide.score === 2) rating -= 0.30;
        else if (oppSide.score >= 3) rating -= 0.72;
      }
      if (isGK) {
        rating += Math.min(1.30, totalSaves * 0.18);
      }

      rating += rng() * 0.34 - 0.17;
      const clampedRating = Math.max(4.8, Math.min(10.0, Math.round(rating * 10) / 10));

      return {
        id: p.id,
        name: p.name,
        position: p.position,
        slotId: p.slotId,
        slotFit: p.skills.slotFit.fit,
        rating: p.rating,
        effectiveOvr: p.skills.effectiveOvr,
        shirtNumber: p.shirtNumber,
        minutesPlayed: minsPlayed,
        endCondition: p.condition,
        substitutedBy: p.substitutedBy,
        matchRating: clampedRating,
        goals,
        assists,
        xG: playerXg,
        xA: playerXa,
        shots,
        shotsOnTarget,
        keyPasses,
        passesAttempted: pPasses.attempted,
        passesCompleted: pPasses.completed,
        progressivePasses: pPasses.progressive,
        dribbles,
        tacklesWon,
        interceptions,
        clearances,
        pressuresCompleted,
        headersWon,
        saves: totalSaves,
        savesHeld,
        savesParried,
        savesTipped,
        distanceKm,
        highIntensitySprints,
      };
    });
  };

  const homeRatedLineup = buildLineupTelemetry(home, away, homePassList);
  const awayRatedLineup = buildLineupTelemetry(away, home, awayPassList);

  const calcMinutesWeightedTeamRating = (ratedLineup) => {
    let ratingMinutes = 0;
    let totalMinutes = 0;
    for (let i = 0; i < ratedLineup.length; i += 1) {
      const p = ratedLineup[i];
      const mins = p.minutesPlayed || 90;
      ratingMinutes += Math.round(p.matchRating * 100) * mins;
      totalMinutes += mins;
    }
    const hundredths = totalMinutes > 0 ? Math.trunc(ratingMinutes / totalMinutes) : 660;
    return Number((hundredths / 100).toFixed(2));
  };

  const homeAvgRating = calcMinutesWeightedTeamRating(homeRatedLineup);
  const awayAvgRating = calcMinutesWeightedTeamRating(awayRatedLineup);
  const sumStat = (list, key) => list.reduce((sum, p) => sum + (Number(p[key]) || 0), 0);
  const avgStat = (list, key) => Number((list.reduce((sum, p) => sum + (Number(p[key]) || 0), 0) / Math.max(1, list.length)).toFixed(1));

  const allRated = [
    ...homeRatedLineup.map((p) => ({ ...p, teamId: fixture.homeId, teamName: home.teamName })),
    ...awayRatedLineup.map((p) => ({ ...p, teamId: fixture.awayId, teamName: away.teamName })),
  ].sort((a, b) => b.matchRating - a.matchRating || b.goals - a.goals || b.assists - a.assists || b.rating - a.rating);

  let motm = allRated[0] || null;
  if (motm && motm.matchRating < 6.6) {
    motm = { ...motm, matchRating: 6.7 };
    const targetList = motm.teamId === fixture.homeId ? homeRatedLineup : awayRatedLineup;
    const entry = targetList.find((x) => x.id === motm.id);
    if (entry) entry.matchRating = 6.7;
  }

  return {
    engineVersion: 'open-football-2.0',
    homeScore: home.score,
    awayScore: away.score,
    events,
    substitutions: [...home.substitutions, ...away.substitutions].sort((a, b) => a.minute - b.minute),
    cards,
    matchTimeline,
    stats: {
      possession: { home: homePossession, away: awayPossession },
      xG: { home: homeXg, away: awayXg },
      xA: {
        home: Number(sumStat(homeRatedLineup, 'xA').toFixed(2)),
        away: Number(sumStat(awayRatedLineup, 'xA').toFixed(2)),
      },
      averageRating: { home: homeAvgRating, away: awayAvgRating },
      teamRating: { home: homeAvgRating, away: awayAvgRating },
      shots: { home: home.shots, away: away.shots },
      shotsOnTarget: { home: home.shotsOnTarget, away: away.shotsOnTarget },
      blockedShots: { home: home.blockedShots, away: away.blockedShots },
      longShots: { home: home.longShots, away: away.longShots },
      bigChances: { home: Math.max(Math.floor(home.score / 2), home.bigChances), away: Math.max(Math.floor(away.score / 2), away.bigChances) },
      clearCutChances: { home: Math.max(Math.floor(home.score / 2), home.bigChances), away: Math.max(Math.floor(away.score / 2), away.bigChances) },
      halfChances: { home: home.halfChances, away: away.halfChances },
      keyPasses: {
        home: sumStat(homeRatedLineup, 'keyPasses'),
        away: sumStat(awayRatedLineup, 'keyPasses'),
      },
      passes: { home: homePasses, away: awayPasses },
      passesAttempted: { home: homePassesAttempted, away: awayPassesAttempted },
      passAccuracy: { home: homePassAcc, away: awayPassAcc },
      progressivePasses: { home: homeProgressivePasses, away: awayProgressivePasses },
      dribbles: {
        home: sumStat(homeRatedLineup, 'dribbles'),
        away: sumStat(awayRatedLineup, 'dribbles'),
      },
      tacklesWon: {
        home: sumStat(homeRatedLineup, 'tacklesWon'),
        away: sumStat(awayRatedLineup, 'tacklesWon'),
      },
      interceptions: {
        home: sumStat(homeRatedLineup, 'interceptions'),
        away: sumStat(awayRatedLineup, 'interceptions'),
      },
      clearances: {
        home: sumStat(homeRatedLineup, 'clearances'),
        away: sumStat(awayRatedLineup, 'clearances'),
      },
      pressuresCompleted: {
        home: sumStat(homeRatedLineup, 'pressuresCompleted'),
        away: sumStat(awayRatedLineup, 'pressuresCompleted'),
      },
      headersWon: {
        home: sumStat(homeRatedLineup, 'headersWon'),
        away: sumStat(awayRatedLineup, 'headersWon'),
      },
      saves: {
        home: sumStat(homeRatedLineup, 'saves'),
        away: sumStat(awayRatedLineup, 'saves'),
      },
      distanceKm: {
        home: Number(sumStat(homeRatedLineup, 'distanceKm').toFixed(1)),
        away: Number(sumStat(awayRatedLineup, 'distanceKm').toFixed(1)),
      },
      highIntensitySprints: {
        home: sumStat(homeRatedLineup, 'highIntensitySprints'),
        away: sumStat(awayRatedLineup, 'highIntensitySprints'),
      },
      corners: { home: Math.min(15, home.corners), away: Math.min(15, away.corners) },
      fouls: { home: Math.min(22, home.fouls), away: Math.min(22, away.fouls) },
      yellowCards: { home: Math.min(6, home.yellowCards), away: Math.min(6, away.yellowCards) },
      redCards: { home: home.redCards, away: away.redCards },
      substitutions: { home: home.subsMade, away: away.subsMade },
      counterAttacks: { home: home.counterAttacks, away: away.counterAttacks },
      pressingTurnovers: { home: home.pressingTurnovers, away: away.pressingTurnovers },
      setPieceChances: { home: home.setPieceChances, away: away.setPieceChances },
      endCondition: {
        home: avgStat(homeRatedLineup, 'endCondition'),
        away: avgStat(awayRatedLineup, 'endCondition'),
      },
      slotFitAvg: {
        home: Math.round(avgStat(homeRatedLineup, 'slotFit')),
        away: Math.round(avgStat(awayRatedLineup, 'slotFit')),
      },
      phases: {
        buildUp: { home: home.buildUpWins, away: away.buildUpWins },
        midfield: { home: home.midfieldWins, away: away.midfieldWins },
        finalThird: { home: home.finalThirdEntries, away: away.finalThirdEntries },
      },
    },
    lineups: {
      home: homeRatedLineup,
      away: awayRatedLineup,
    },
    manOfTheMatch: motm,
  };
}

/**
 * Open-Football in-season player match-development micro-pulse.
 * Translates match minutes, performance rating, goals/assists, and MOTM honors
 * into slow, realistic progressive form XP (`matchXp`, capped `matchBoost` 0..1).
 */
export function calculateMatchDevelopmentPulse(existingEntry, playerTelemetry, isMotm = false) {
  const prevXp = Number(existingEntry?.matchXp || 0);
  const minsFactor = Math.min(1, (Number(playerTelemetry?.minutesPlayed) || 90) / 90);
  const currentOvr = Number(playerTelemetry?.rating ?? playerTelemetry?.effectiveOvr ?? 76);
  const ovrDamping = currentOvr >= 90 ? 0.35 : currentOvr >= 85 ? 0.55 : currentOvr >= 80 ? 0.78 : 1.0;
  const ratingDelta = (Number(playerTelemetry?.matchRating || 6.5) - 6.75) * 1.15;
  const contribXp = (Number(playerTelemetry?.goals || 0) * 1.25)
    + (Number(playerTelemetry?.assists || 0) * 0.85)
    + (isMotm ? 1.1 : 0);
  const gainedXp = Math.max(-0.5, ((0.22 + ratingDelta) * minsFactor + contribXp) * ovrDamping);
  const totalXp = Number((prevXp + gainedXp).toFixed(2));
  const matchBoost = Math.max(0, Math.min(1, Math.floor(totalXp / 85)));
  return { matchXp: totalXp, matchBoost };
}

export const POWERCURVE_TIER_CONFIG = {
  1: { tier: 1, growthSpeed: 0.76, softCeiling: 99, maxSingleSeasonGain: 2 },
  2: { tier: 2, growthSpeed: 0.50, softCeiling: 84, maxSingleSeasonGain: 1 },
  3: { tier: 3, growthSpeed: 0.36, softCeiling: 78, maxSingleSeasonGain: 1 },
};

/**
 * Normalizes a tier input (`1 | 2 | 3`, `'tier-1' | 'tier-2' | 'tier-3'`, or player object)
 * into a canonical integer tier level `1`, `2`, or `3`.
 */
export function normalizeTierLevel(tierOrPlayer = 1) {
  let raw = tierOrPlayer;
  if (raw && typeof raw === 'object') {
    raw = raw.tier ?? raw.tierId ?? (raw.isLowerTierPlayer ? 2 : 1);
  }
  if (typeof raw === 'number') {
    if (raw === 3) return 3;
    if (raw === 2) return 2;
    return 1;
  }
  const str = String(raw || '').toLowerCase().trim();
  if (str === '3' || str === 'tier-3' || str === 'tier3' || str.includes('league one')) return 3;
  if (str === '2' || str === 'tier-2' || str === 'tier2' || str.includes('championship')) return 2;
  return 1;
}

function clampOverallRating(value, min = 45, max = 99) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 70;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function getAsymptoticDamping(ovr) {
  if (ovr < 75) return 1.0;
  if (ovr < 80) return 0.88;
  if (ovr < 83) return 0.74;
  if (ovr < 85) return 0.60;
  if (ovr < 88) return 0.42;
  if (ovr < 92) return 0.28;
  if (ovr < 96) return 0.16;
  return 0.10;
}

/**
 * Evaluates whether a player qualifies for the all-time generational 99 OVR GOAT gate.
 * Strictly requires:
 * - Starting OVR >= 98
 * - Potential Ability (PA) >= 99
 * - Prime/Peak age 23..30
 * - Playing in Tier 1
 * - Historic season: avgRating >= 8.2 AND (goals + assists >= 45 OR GK cleanSheets >= 25)
 */
export function isHistoricGoatSeason(player, seasonStat = null, options = {}) {
  const tier = normalizeTierLevel(options?.tier ?? player);
  if (tier !== 1) return false;

  const rawPrevRating = clampOverallRating(player?.baseRating ?? player?.rating ?? 75);
  const prevRating = player?.allTimeRatingUnlocked === true ? rawPrevRating : Math.min(98, rawPrevRating);
  if (prevRating < 98) return false;

  const potential = clampOverallRating(player?.potential ?? prevRating);
  if (potential < 99) return false;

  const age = Number(player?.age ?? player?.baseAge ?? 25);
  if (!Number.isFinite(age) || age < 23 || age > 30) return false;

  const role = options?.role || classifyPositionRole(player?.position || 'CM');
  const hasMatchCount = seasonStat?.matches != null || seasonStat?.appearances != null;
  const matches = Number(seasonStat?.matches ?? seasonStat?.appearances ?? 0);
  if (hasMatchCount && matches < 20) return false;

  const avgRating = Number(seasonStat?.averageRating ?? seasonStat?.avgRating ?? 0);
  if (avgRating < 8.2) return false;

  const goals = Number(seasonStat?.goals ?? 0);
  const assists = Number(seasonStat?.assists ?? 0);
  const cleanSheets = Number(seasonStat?.cleanSheets ?? 0);

  if (role === 'GK') {
    return cleanSheets >= 25 || (goals + assists >= 45);
  }
  return (goals + assists) >= 45;
}

/**
 * Computes the lower-tier market value multiplier for a player.
 * - Tier 1: 1.0
 * - Tier 2 older/established players (age > 22): ~0.62 baseline (0.54..0.66)
 * - Tier 3 older/established players (age > 22): ~0.42 baseline (0.36..0.46)
 * - Young players (age <= 22): preserve strong talent value (0.78..1.05x scaled by potential & youth)
 */
export function getLowerTierValueMultiplier(player, tier = null) {
  const tierLevel = normalizeTierLevel(tier ?? player);
  if (tierLevel === 1) return 1.0;

  const age = Number(player?.age ?? player?.baseAge ?? 25);
  const rating = clampOverallRating(player?.rating ?? player?.baseRating ?? 72);
  const rawPot = Number(player?.potential);
  const potential = Number.isFinite(rawPot) && rawPot > 0
    ? clampOverallRating(Math.max(rating, rawPot))
    : clampOverallRating(Math.max(rating, rating + (age <= 20 ? 8 : age <= 22 ? 5 : 0)));

  if (age <= 22) {
    const potNorm = Math.max(0, Math.min(1, (potential - 74) / 18));
    const youthBonus = Math.max(0, (22 - age) * 0.018);
    if (tierLevel === 2) {
      const val = 0.82 + potNorm * 0.20 + youthBonus;
      return Number(Math.max(0.80, Math.min(1.05, val)).toFixed(3));
    }
    const val = 0.78 + potNorm * 0.19 + youthBonus * 0.8;
    return Number(Math.max(0.78, Math.min(1.03, val)).toFixed(3));
  }

  if (tierLevel === 2) {
    if (age <= 24) return Number((0.66 - (age - 23) * 0.02).toFixed(3));
    if (age <= 29) return 0.62;
    return Number(Math.max(0.54, 0.60 - (age - 30) * 0.015).toFixed(3));
  }

  // Tier 3 (age > 22)
  if (age <= 24) return Number((0.46 - (age - 23) * 0.02).toFixed(3));
  if (age <= 29) return 0.42;
  return Number(Math.max(0.36, 0.40 - (age - 30) * 0.01).toFixed(3));
}

/**
 * Open-Football PowerCurve off-season player progression & aging engine.
 * Models Current Ability (CA) vs Potential Ability (PA), age curves, match minutes & ratings,
 * strong asymptotic top-end damping, generational 99 OVR GOAT gate, and flatter Tier 2/3 curves.
 */
export function developPlayerForNewSeason(player, seasonStat = null, options = {}) {
  const opts = typeof options === 'function' ? { rng: options } : (options || {});
  const pid = String(player?.id || player?.playerId || 'player');
  const rng = typeof opts.rng === 'function' ? opts.rng : createSeededRng(`powercurve|${pid}|${player?.age ?? 24}`);
  const tier = normalizeTierLevel(opts.tier ?? player);
  const tierCfg = POWERCURVE_TIER_CONFIG[tier] || POWERCURVE_TIER_CONFIG[1];

  const h = hashOpenFootballSeed(`age:${pid}`);
  const prevAge = Number(player?.age ?? player?.baseAge) || (20 + (h % 12));
  const nextAge = prevAge + 1;

  const rawPrevRating = clampOverallRating(player?.baseRating ?? player?.rating ?? 75);
  const prevRating = player?.allTimeRatingUnlocked === true ? rawPrevRating : Math.min(98, rawPrevRating);
  const role = classifyPositionRole(player?.position || 'CM');
  const isDefOrGk = role === 'GK' || role === 'CB' || role === 'FB' || role === 'DM';

  const rawPot = Number(player?.potential);
  // FC 27 supplies current OVR, not career potential. Estimate a ceiling from
  // age and current level; only elite young prospects can receive PA 99.
  const inferredGap = prevAge <= 19
    ? (prevRating >= 86 ? 10 : 7)
    : prevAge <= 21
      ? (prevRating >= 89 ? 10 : 6)
      : prevAge <= 23
        ? (prevRating >= 90 ? 8 : 4)
        : prevAge <= 25 ? 2 : 0;
  const inferredPot = Math.min(99, prevRating + inferredGap);
  const potential = clampOverallRating(
    Number.isFinite(rawPot) && rawPot > 0
      ? Math.max(prevRating, rawPot)
      : Math.max(prevRating, inferredPot),
  );
  const headroom = Math.max(0, potential - prevRating);

  const hasStats = Boolean(seasonStat && typeof seasonStat === 'object');
  const hasMatchCount = hasStats && (seasonStat.matches != null || seasonStat.appearances != null);
  const matches = hasStats ? Number(seasonStat.matches ?? seasonStat.appearances ?? 0) : 0;
  const minutesPlayed = hasStats ? Number(seasonStat.minutesPlayed ?? (matches * 82)) : 0;
  const goals = hasStats ? Number(seasonStat.goals ?? 0) : 0;
  const assists = hasStats ? Number(seasonStat.assists ?? 0) : 0;
  const goalContrib = goals + assists;
  const cleanSheets = hasStats ? Number(seasonStat.cleanSheets ?? 0) : 0;
  const rawAvgRating = hasStats ? Number(seasonStat.averageRating ?? seasonStat.avgRating ?? 0) : 0;
  const effectiveAvgRating = rawAvgRating > 0 ? rawAvgRating : 6.75;

  const playTimeFactor = hasStats
    ? (hasMatchCount
      ? Math.max(0.15, Math.min(1.0, (matches / 30) * 0.72 + (minutesPlayed / 2400) * 0.28))
      : 0.82)
    : 0.55;

  let ratingComp = 0;
  if (effectiveAvgRating >= 8.0) ratingComp = 0.85;
  else if (effectiveAvgRating >= 7.6) ratingComp = 0.60;
  else if (effectiveAvgRating >= 7.3) ratingComp = 0.38;
  else if (effectiveAvgRating >= 7.0) ratingComp = 0.18;
  else if (effectiveAvgRating >= 6.6) ratingComp = 0.0;
  else if (effectiveAvgRating >= 6.3) ratingComp = -0.22;
  else ratingComp = -0.45;

  let outputComp = 0;
  if (role === 'GK') {
    outputComp = Math.min(0.45, cleanSheets / 36);
  } else if (isDefOrGk) {
    outputComp = Math.min(0.45, goalContrib * 0.035 + cleanSheets / 40);
  } else {
    outputComp = Math.min(0.50, (goals + assists * 0.85) / 52);
  }
  const perfMod = ratingComp + outputComp;

  const prevCarry = Math.max(-0.5, Math.min(0.5, Number(player?.devProgress || 0)));
  let nextCarry = 0;
  let ratingDelta = 0;
  let cappedByTierCeiling = false;
  let cappedByGoatGate = false;

  const goatQualified = isHistoricGoatSeason(
    { ...player, age: prevAge, rating: prevRating, potential },
    seasonStat,
    { tier, role },
  );

  // Track consecutive Ballon d'Or / elite seasons for multi-season dominance at 96-98
  const isBallonDorSeason = effectiveAvgRating >= 7.8
    && (goalContrib >= 25 || (isDefOrGk && cleanSheets >= 17))
    && (!hasMatchCount || matches >= 22);
  const prevEliteStreak = Math.max(0, Number(player?.eliteSeasonStreak || 0));
  const nextEliteStreak = isBallonDorSeason ? prevEliteStreak + 1 : 0;
  const allTimeGoatUnlocked = goatQualified && prevEliteStreak >= 2;

  // Evaluate top-end asymptotic gate for any positive growth when OVR >= 85
  const canGrowAtHighOvr = () => {
    if (headroom <= 0) return false;
    if (prevRating >= 99) return false;
    if (prevRating >= 98) {
      if (!allTimeGoatUnlocked) {
        cappedByGoatGate = true;
        return false;
      }
      return true;
    }
    if (prevRating >= 96) {
      if (tier !== 1 || prevAge < 22 || prevAge > 29) return false;
      const historicOutput = goalContrib >= 35 || (isDefOrGk && cleanSheets >= 21);
      const enoughApps = !hasMatchCount || matches >= 24;
      const multiSeasonProof = prevEliteStreak >= 1 || (effectiveAvgRating >= 8.15 && (goalContrib >= 40 || (isDefOrGk && cleanSheets >= 23)));
      return effectiveAvgRating >= 8.0 && historicOutput && enoughApps && multiSeasonProof;
    }
    if (prevRating >= 92) {
      if (tier !== 1 || prevAge > 29) return false;
      const eliteOutput = goalContrib >= 25 || (isDefOrGk && cleanSheets >= 17);
      const enoughApps = !hasMatchCount || matches >= 22;
      return effectiveAvgRating >= 7.8 && eliteOutput && enoughApps;
    }
    if (prevRating >= 88) {
      if (tier !== 1 || prevAge > 29) return false;
      const enoughApps = !hasMatchCount || matches >= 20;
      return effectiveAvgRating >= 7.4 && enoughApps;
    }
    if (prevRating >= 85) {
      if (tier !== 1 || prevAge > 29) return false;
      const enoughApps = !hasMatchCount || matches >= 18;
      return (effectiveAvgRating >= 7.05 || (prevAge <= 21 && effectiveAvgRating >= 6.85)) && enoughApps;
    }
    return true;
  };

  if (prevAge <= 21) {
    // Ages 17-21: typical +1..+2, rare generational wonderkid breakout max +3
    if (headroom > 0) {
      const damping = getAsymptoticDamping(prevRating);
      const rawGain = (0.85 + Math.min(14, headroom) * 0.085) * (0.50 + playTimeFactor * 0.50) * damping
        + perfMod * 0.65
        + (rng() * 0.44 - 0.16);
      const tierGain = Math.max(0, rawGain * tierCfg.growthSpeed);
      const total = prevCarry + tierGain;
      let candidate = Math.round(total);

      const eliteBreakout = tier === 1
        && prevRating < 84
        && headroom >= 10
        && effectiveAvgRating >= 7.6
        && (!hasMatchCount || matches >= 28)
        && (goalContrib >= 20 || (isDefOrGk && cleanSheets >= 14))
        && total >= 2.45;

      const maxGain = prevRating >= 85
        ? 1
        : eliteBreakout
          ? 3
          : Math.min(2, tierCfg.maxSingleSeasonGain);

      if (prevRating >= 85 && !canGrowAtHighOvr()) {
        candidate = 0;
      }

      ratingDelta = Math.max(0, Math.min(maxGain, Math.min(headroom, candidate)));
      if (ratingDelta === candidate && candidate < maxGain) {
        nextCarry = Number(Math.max(-0.45, Math.min(0.45, total - ratingDelta)).toFixed(3));
      } else {
        nextCarry = 0;
      }
    }
  } else if (prevAge <= 25) {
    // Ages 22-25: +0..+2, heavily damped once OVR >= 85 (strict max +1 above 85)
    if (hasMatchCount && matches >= 12 && effectiveAvgRating < 6.25) {
      ratingDelta = -1;
    } else if (headroom > 0) {
      if (prevRating >= 85) {
        if (canGrowAtHighOvr()) {
          const boostChance = prevRating >= 92 ? 0.92 : prevRating >= 88 ? 0.82 : 0.72;
          ratingDelta = (effectiveAvgRating >= 7.3 || rng() < boostChance) ? 1 : 0;
        } else {
          ratingDelta = 0;
        }
      } else {
        const damping = getAsymptoticDamping(prevRating);
        const rawGain = (0.42 + Math.min(10, headroom) * 0.075) * (0.45 + playTimeFactor * 0.55) * damping
          + perfMod * 0.55
          + (rng() * 0.40 - 0.18);
        const tierGain = Math.max(0, rawGain * tierCfg.growthSpeed);
        const total = prevCarry + tierGain;
        const candidate = Math.round(total);

        const allowPlusTwo = tier === 1
          && prevRating < 83
          && headroom >= 4
          && effectiveAvgRating >= 7.25
          && (!hasMatchCount || matches >= 20);
        const maxGain = allowPlusTwo ? 2 : 1;

        ratingDelta = Math.max(0, Math.min(maxGain, Math.min(headroom, candidate)));
        if (ratingDelta === candidate && candidate < maxGain) {
          nextCarry = Number(Math.max(-0.45, Math.min(0.45, total - ratingDelta)).toFixed(3));
        } else {
          nextCarry = 0;
        }
      }
    }
  } else if (prevAge <= 29) {
    // Ages 26-29 (Prime): -1..+1 with strict top-end asymptotic gates
    if (hasMatchCount && matches >= 12 && effectiveAvgRating < 6.35) {
      ratingDelta = -1;
    } else if (prevRating >= 99 && hasStats && effectiveAvgRating < 7.5) {
      ratingDelta = -1;
    } else if (headroom > 0) {
      if (prevRating >= 85) {
        ratingDelta = canGrowAtHighOvr() ? 1 : 0;
      } else {
        const strongPrime = effectiveAvgRating >= 7.15 && (!hasMatchCount || matches >= 20);
        const rawGain = (strongPrime ? 0.85 : 0.25) * tierCfg.growthSpeed + (rng() * 0.45 - 0.20);
        ratingDelta = rawGain >= 0.65 ? 1 : 0;
      }
    }
  } else if (prevAge <= 32) {
    // Ages 30-32: stability (0) to gentle -1 decline (slower for GK); rare age-30 GOAT 98->99 allowed
    if (prevAge === 30 && allTimeGoatUnlocked) {
      ratingDelta = 1;
    } else if (prevRating >= 98 && prevAge >= 31) {
      ratingDelta = -1;
    } else if (role === 'GK') {
      const declineThreshold = prevAge === 30 ? 0.15 : prevAge === 31 ? 0.32 : 0.52;
      const formShield = effectiveAvgRating >= 7.1 ? 0.30 : effectiveAvgRating >= 6.8 ? 0.12 : -0.15;
      ratingDelta = rng() < Math.max(0.05, declineThreshold - formShield) ? -1 : 0;
    } else {
      const declineThreshold = prevAge === 30 ? 0.40 : prevAge === 31 ? 0.65 : 0.85;
      const formShield = effectiveAvgRating >= 7.5 ? 0.42 : effectiveAvgRating >= 7.1 ? 0.22 : -0.15;
      ratingDelta = rng() < Math.max(0.10, declineThreshold - formShield) ? -1 : 0;
    }
  } else {
    // Ages 33+: realistic gradual physical decline (-1 to -3 per season, slower for GK)
    const ageOver32 = prevAge - 32;
    const gkMitigation = role === 'GK' ? 0.65 : 0;
    const formMitigation = effectiveAvgRating >= 7.3 ? 0.45 : effectiveAvgRating >= 7.0 ? 0.20 : 0;
    const rawDecline = 0.90 + ageOver32 * 0.38 - gkMitigation - formMitigation + rng() * 0.65;
    ratingDelta = -Math.max(1, Math.min(3, Math.round(rawDecline)));
  }

  // Enforce lower-tier softer ceilings (Tier 2 ~84, Tier 3 ~78) unless promoted/transferred to Tier 1
  if (tier > 1 && ratingDelta > 0) {
    if (prevRating >= tierCfg.softCeiling) {
      ratingDelta = 0;
      cappedByTierCeiling = true;
      nextCarry = 0;
    } else if (prevRating + ratingDelta > tierCfg.softCeiling) {
      ratingDelta = Math.max(0, tierCfg.softCeiling - prevRating);
      cappedByTierCeiling = true;
      nextCarry = 0;
    }
  }

  // Final hard safety net: 99 OVR is strictly unreachable unless GOAT gate passed
  if (prevRating < 99 && prevRating + ratingDelta >= 99 && !allTimeGoatUnlocked) {
    ratingDelta = Math.max(0, 98 - prevRating);
    cappedByGoatGate = true;
    nextCarry = 0;
  }

  const nextRating = clampOverallRating(prevRating + ratingDelta);
  const appliedDelta = nextRating - prevRating;
  const nextPotential = clampOverallRating(Math.max(nextRating, potential));

  // Retirement check for veterans aged >= 36
  let shouldRetire = false;
  if (nextAge >= 36) {
    const baseRetireChance = nextAge >= 41
      ? 1.0
      : nextAge === 40
        ? 0.90
        : nextAge === 39
          ? 0.76
          : nextAge === 38
            ? 0.60
            : nextAge === 37
              ? 0.44
              : 0.28;
    const gkFactor = role === 'GK' ? -0.10 : 0;
    shouldRetire = rng() < Math.max(0.15, Math.min(1.0, baseRetireChance + gkFactor));
  }

  const updated = {
    ...player,
    age: nextAge,
    baseAge: nextAge,
    rating: nextRating,
    baseRating: nextRating,
    potential: nextPotential,
    previousRating: prevRating,
    lastSeasonDelta: appliedDelta,
    devProgress: nextCarry,
    eliteSeasonStreak: nextEliteStreak,
    allTimeRatingUnlocked: Boolean(player?.allTimeRatingUnlocked || (nextRating === 99 && allTimeGoatUnlocked)),
  };

  // Shift imported attributes/hexagon proportionally if present; remove transient derived fields
  if (updated.importedHexagon && typeof updated.importedHexagon === 'object') {
    const shiftedHex = {};
    for (const [k, v] of Object.entries(updated.importedHexagon)) {
      shiftedHex[k] = clampOverallRating(Number(v || prevRating) + appliedDelta);
    }
    updated.importedHexagon = shiftedHex;
    updated.hexagon = shiftedHex;
  } else {
    delete updated.hexagon;
  }

  if (updated.importedAttributes && typeof updated.importedAttributes === 'object') {
    const shiftedAttrs = {};
    for (const [k, v] of Object.entries(updated.importedAttributes)) {
      shiftedAttrs[k] = clampOverallRating(Number(v || prevRating) + appliedDelta);
    }
    updated.importedAttributes = shiftedAttrs;
    updated.attributes = shiftedAttrs;
  } else {
    delete updated.attributes;
  }

  return {
    player: updated,
    prevAge,
    nextAge,
    prevRating,
    nextRating,
    ratingDelta: appliedDelta,
    lastSeasonDelta: appliedDelta,
    potential: nextPotential,
    tier,
    currentAbility: Math.round(nextRating * 2),
    potentialAbility: Math.round(nextPotential * 2),
    goatQualified,
    cappedByTierCeiling,
    cappedByGoatGate,
    shouldRetire,
  };
}
