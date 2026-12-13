import {
  evaluateSlotFit,
  getFormationSlots,
  getTeamRoster,
  getTeamSquad,
} from './squad-core.mjs';
import {
  getPlayerContract,
  getPlayerScoutingReport,
} from './scouting-talent-core.mjs';
import { derivePesProfile } from './pes-core.mjs';

function estimateMarketFee(rating = 78, age = 24, isYouth = false) {
  const ovr = Math.max(60, Math.min(96, Number(rating) || 75));
  const base = Math.max(2, Math.round(Math.pow(Math.max(1, ovr - 64), 1.65) * 0.42));
  const ageFactor = age <= 20 ? 1.28 : age <= 24 ? 1.15 : age >= 32 ? 0.58 : age >= 29 ? 0.78 : 1.0;
  const raw = Math.max(1.5, base * ageFactor * (isYouth ? 0.85 : 1));
  return Number(raw.toFixed(1));
}

function getPlayerAge(player = {}) {
  const explicit = Number(player.age);
  if (Number.isFinite(explicit) && explicit >= 15 && explicit <= 45) return explicit;
  // Deterministic age 19..33 from player id when dataset omits age
  let h = 0;
  const str = String(player.id || player.name || 'p');
  for (let i = 0; i < str.length; i += 1) h = (h * 31 + str.charCodeAt(i)) | 0;
  return 19 + (Math.abs(h) % 15);
}

export function toHorizontalPitchPoint(slot = {}) {
  const x = Number(slot.x ?? 50);
  const y = Number(slot.y ?? 50);
  // Horizontal tactical pitch: GK on the LEFT (hx ~ 12%), ST on the RIGHT (hx ~ 79%)
  // Left flank (LB/LW) near top (hy ~ 18%), right flank (RB/RW) near bottom (hy ~ 82%)
  const hx = Math.max(8, Math.min(92, Number((100 - y).toFixed(1))));
  const hy = Math.max(11, Math.min(89, Number(x.toFixed(1))));
  return { hx, hy };
}

export function urgencyToHeatMeta(urgency = 0) {
  const score = Math.max(0, Math.min(100, Math.round(Number(urgency) || 0)));
  // House palette: muted crimson (critical) -> muted amber (high) -> champagne gold (medium) -> steel (optimal)
  if (score >= 74) {
    return {
      severity: 'critical',
      label: 'Akuter Handlungsbedarf',
      shortLabel: 'KRITISCH',
      hex: '#d64454',
      glowRgba: 'rgba(214, 68, 84, 0.7)',
      bgRgba: 'rgba(153, 27, 27, 0.3)',
      borderRgba: 'rgba(224, 92, 116, 0.8)',
    };
  }
  if (score >= 54) {
    return {
      severity: 'high',
      label: 'Verstärkung empfohlen',
      shortLabel: 'HOCH',
      hex: '#d98a5f',
      glowRgba: 'rgba(217, 138, 95, 0.6)',
      bgRgba: 'rgba(180, 83, 9, 0.24)',
      borderRgba: 'rgba(217, 138, 95, 0.78)',
    };
  }
  if (score >= 34) {
    return {
      severity: 'medium',
      label: 'Beobachten / Breite prüfen',
      shortLabel: 'MITTEL',
      hex: '#e2c07c',
      glowRgba: 'rgba(226, 192, 124, 0.5)',
      bgRgba: 'rgba(226, 192, 124, 0.14)',
      borderRgba: 'rgba(226, 192, 124, 0.6)',
    };
  }
  return {
    severity: 'optimal',
    label: 'Stark besetzt',
    shortLabel: 'STABIL',
    hex: '#8fb0d4',
    glowRgba: 'rgba(143, 176, 212, 0.45)',
    bgRgba: 'rgba(71, 105, 145, 0.18)',
    borderRgba: 'rgba(143, 176, 212, 0.6)',
  };
}

function buildScoutTargetCard(league, managerTeamId, player, ownerPick, slotId, youthOnly) {
  const report = getPlayerScoutingReport(league, managerTeamId, player);
  const contract = getPlayerContract(league, player);
  const profile = derivePesProfile(player, league);
  const age = getPlayerAge(player);
  const potential = Number(player.potential) || Math.min(95, (Number(player.rating) || 75) + Math.max(0, 24 - age));
  const fit = evaluateSlotFit(player.position, slotId);
  const isFreeAgent = !ownerPick;
  const clubName = ownerPick ? ownerPick.teamName : (player.isGeneratedTalent ? 'Akademie / Freies Talent' : 'Vereinslos (Free Agent)');
  const clubId = ownerPick ? ownerPick.teamId : '';
  const estimatedFee = isFreeAgent ? 0 : estimateMarketFee(player.rating, age, youthOnly);

  const hex = profile.hexagon || {
    SHO: 72,
    PAS: 74,
    DRI: 75,
    DEF: 62,
    PHY: 70,
    PAC: 78,
  };

  // Fog-of-war safe back stats: exact numbers + exact bar widths ONLY when 100% scouted;
  // neutral/fogged bar widths when unscouted (0%) or preliminary (50%) so CSS bar widths NEVER leak hidden ratings.
  const barValFor = (axisKey, exactVal) => {
    if (report.isFullyScouted) return Math.max(40, Math.min(99, Math.round(Number(exactVal) || 70)));
    if (report.level === 1) return Number(report.hexagonMidpoints?.[axisKey]) || 68;
    return 48;
  };

  const backStats = [
    { key: 'PAC', label: 'Tempo', value: report.hexagonDisplay?.PAC ?? '??', raw: barValFor('PAC', hex.PAC ?? hex.SPD ?? hex.speed ?? 75) },
    { key: 'SHO', label: 'Schuss', value: report.hexagonDisplay?.SHO ?? '??', raw: barValFor('SHO', hex.SHO ?? hex.shooting ?? 72) },
    { key: 'PAS', label: 'Passen', value: report.hexagonDisplay?.PAS ?? '??', raw: barValFor('PAS', hex.PAS ?? hex.passing ?? 74) },
    { key: 'DRI', label: 'Dribbling', value: report.hexagonDisplay?.DRI ?? '??', raw: barValFor('DRI', hex.DRI ?? hex.dribbling ?? 75) },
    { key: 'DEF', label: 'Defensive', value: report.hexagonDisplay?.DEF ?? '??', raw: barValFor('DEF', hex.DEF ?? hex.defending ?? 64) },
    { key: 'PHY', label: 'Physis', value: report.hexagonDisplay?.PHY ?? '??', raw: barValFor('PHY', hex.PHY ?? hex.physical ?? 71) },
  ];

  return {
    id: player.id,
    name: player.name,
    position: player.position || slotId,
    age,
    nationality: player.nationality || profile.nationality || 'International',
    shirtNumber: Number(player.shirtNumber || player.jerseyNumber) || (7 + (Math.abs(String(player.id || player.name || '').split('').reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) | 0, 0)) % 24)),
    playingStyle: player.playingStyle || profile.playingStyle || 'Allrounder',
    talentTier: player.talentTier || (potential >= 88 ? 'Wunderkind' : 'Top-Talent'),
    isGeneratedTalent: Boolean(player.isGeneratedTalent),
    isFreeAgent,
    clubId,
    clubName,
    fitScore: fit.fit,
    fitRoleLabel: fit.roleLabel,
    // Front card data
    displayedOvr: report.displayedOvr,
    displayedPotential: report.displayedPotential,
    isFullyScouted: report.isFullyScouted,
    isPartiallyScouted: report.isPartiallyScouted,
    isScoutingActive: report.isScoutingActive,
    assignmentProgressPct: report.assignmentProgressPct,
    daysRemaining: report.daysRemaining,
    estimatedDays: report.estimatedDays,
    scoutName: report.scoutName,
    scoutingStatusLabel: report.statusLabel,
    scoutingLevel: report.level,
    scoutingProgress: report.progress,
    scoutingGrade: report.grade,
    // Back card data
    backStats,
    preferredFoot: profile.preferredFoot || 'Rechts',
    estimatedFee,
    salary: contract.salary,
    contractUntil: contract.contractUntil,
    yearsRemaining: contract.yearsRemaining,
    rawRating: report.isFullyScouted ? (Number(player.rating) || 75) : null,
    rawPotential: report.isFullyScouted ? potential : null,
  };
}

export function analyzeSquadPlanningHeatmap(league, teamId, players = [], options = {}) {
  const youthOnly = Boolean(options.youthOnly);
  const squad = getTeamSquad(league, teamId);
  const formation = squad.formation || '4-3-3';
  const slotsDef = getFormationSlots(formation);
  const roster = getTeamRoster(league, teamId, players);

  // Compute team baseline OVR for relative comparison
  const rosterRatings = roster.map((p) => Number(p.rating) || 75);
  const teamAvgOvr = rosterRatings.length
    ? Number((rosterRatings.reduce((a, b) => a + b, 0) / rosterRatings.length).toFixed(1))
    : 80;
  const targetBenchmark = youthOnly ? 78 : Math.max(82, Math.min(88, Math.round(teamAvgOvr + 2)));

  // Index ownership of all players
  const picksByPlayerId = new Map((league?.draft?.picks || []).map((pk) => [pk.playerId, pk]));
  const combinedPool = [];
  const seenIds = new Set();

  for (const p of players || []) {
    if (!p?.id || seenIds.has(p.id)) continue;
    seenIds.add(p.id);
    combinedPool.push(p);
  }
  for (const pk of league?.draft?.picks || []) {
    if (!pk?.playerId || seenIds.has(pk.playerId)) continue;
    seenIds.add(pk.playerId);
    combinedPool.push({
      id: pk.playerId,
      name: pk.playerName || 'Spieler',
      position: pk.position || 'CM',
      rating: pk.rating || 76,
      club: pk.teamName,
    });
  }

  // External candidates (not already in manager's own team)
  const externalCandidates = combinedPool.filter((p) => {
    const owner = picksByPlayerId.get(p.id);
    if (owner && owner.teamId === teamId) return false;
    if (youthOnly) {
      const age = getPlayerAge(p);
      return Boolean(p.isGeneratedTalent) || age <= 21;
    }
    return true;
  });

  const usedFallbackIds = new Set();
  const analyzedSlots = slotsDef.map((slot) => {
    let assignedPlayer = null;
    if (!youthOnly) {
      const starterId = squad.starters?.[slot.id];
      if (starterId) {
        assignedPlayer = roster.find((p) => p.id === starterId) || null;
      }
      if (!assignedPlayer) {
        assignedPlayer = roster
          .filter((p) => !usedFallbackIds.has(p.id))
          .sort((a, b) => {
            const aScore = (Number(a.rating) || 75) + evaluateSlotFit(a.position, slot.id).penalty;
            const bScore = (Number(b.rating) || 75) + evaluateSlotFit(b.position, slot.id).penalty;
            return bScore - aScore;
          })[0] || null;
        if (assignedPlayer) usedFallbackIds.add(assignedPlayer.id);
      }
    } else {
      // Youth mode: look for best U22/talent in own roster that fits this position naturally
      const youthMatches = roster
        .filter((p) => (Boolean(p.isGeneratedTalent) || getPlayerAge(p) <= 21) && evaluateSlotFit(p.position, slot.id).fit >= 80)
        .sort((a, b) => (Number(b.potential) || Number(b.rating) || 72) - (Number(a.potential) || Number(a.rating) || 72));
      assignedPlayer = youthMatches[0] || null;
    }

    // Count natural backups in own roster
    const naturalDepth = roster.filter((p) => {
      if (assignedPlayer && p.id === assignedPlayer.id) return false;
      if (youthOnly && !(Boolean(p.isGeneratedTalent) || getPlayerAge(p) <= 21)) return false;
      return evaluateSlotFit(p.position, slot.id).fit >= 84;
    }).length;

    const reasons = [];
    let urgency = 18;

    if (!assignedPlayer) {
      urgency = youthOnly ? 88 : 95;
      reasons.push(youthOnly ? 'Kein U21-Nachwuchsspieler auf dieser Position' : 'Position aktuell unbesetzt');
    } else {
      const fit = evaluateSlotFit(assignedPlayer.position, slot.id);
      const ovr = Number(assignedPlayer.rating) || 75;
      const age = getPlayerAge(assignedPlayer);
      const contract = getPlayerContract(league, assignedPlayer);
      const effectiveOvr = ovr + fit.penalty;

      if (fit.fit < 80) {
        urgency += 28;
        reasons.push(`Positionsfremd besetzt (${assignedPlayer.position || 'N/A'})`);
      } else if (fit.fit < 95) {
        urgency += 10;
        reasons.push(`Nebenposition (${assignedPlayer.position || 'N/A'})`);
      }

      if (effectiveOvr < targetBenchmark) {
        const diff = targetBenchmark - effectiveOvr;
        urgency += Math.min(44, Math.round(diff * 4.8));
        reasons.push(`Unter Ziel-Niveau (${ovr} OVR vs. Ziel ${targetBenchmark})`);
      }

      if (!youthOnly && age >= 32) {
        urgency += 20;
        reasons.push(`Nachfolge planen (${age} Jahre)`);
      } else if (!youthOnly && age >= 29) {
        urgency += 9;
        reasons.push(`Erfahrenes Profil (${age} Jahre)`);
      }

      if (contract.yearsRemaining <= 1) {
        urgency += 15;
        reasons.push(`Vertrag läuft bald aus (${contract.contractUntil})`);
      }

      if (naturalDepth === 0) {
        urgency += 12;
        reasons.push(youthOnly ? 'Keine weitere Jugend-Reserve' : 'Kein direkter Ersatzspieler im Kader');
      }

      if (!reasons.length) {
        reasons.push(youthOnly ? `Starkes Eigengewächs (${ovr} OVR)` : `Top-Besetzung (${ovr} OVR · ${naturalDepth} Backup)`);
      }
    }

    urgency = Math.max(8, Math.min(98, Math.round(urgency)));
    const heat = urgencyToHeatMeta(urgency);

    // Rank recommended targets for this exact slot
    const targetCandidates = externalCandidates
      .map((p) => {
        const fit = evaluateSlotFit(p.position, slot.id);
        return { p, fit };
      })
      .filter(({ fit }) => fit.fit >= 82)
      .sort((a, b) => {
        if (youthOnly) {
          const aScore = (Number(a.p.potential) || Number(a.p.rating) || 74) * 1.15 + a.fit.fit * 0.25 + (a.p.isGeneratedTalent ? 6 : 0);
          const bScore = (Number(b.p.potential) || Number(b.p.rating) || 74) * 1.15 + b.fit.fit * 0.25 + (b.p.isGeneratedTalent ? 6 : 0);
          return bScore - aScore;
        }
        const aScore = (Number(a.p.rating) || 74) + a.fit.fit * 0.3;
        const bScore = (Number(b.p.rating) || 74) + b.fit.fit * 0.3;
        return bScore - aScore;
      })
      .slice(0, 8)
      .map(({ p }) => buildScoutTargetCard(league, teamId, p, picksByPlayerId.get(p.id), slot.id, youthOnly));

    const { hx, hy } = toHorizontalPitchPoint(slot);
    const scoutedCount = targetCandidates.filter((t) => t.scoutingLevel >= 1 || t.isFullyScouted).length;
    const fullyScoutedCount = targetCandidates.filter((t) => t.isFullyScouted).length;

    return {
      slotId: slot.id,
      label: slot.label.trim(),
      x: slot.x,
      y: slot.y,
      hx,
      hy,
      urgency,
      ...heat,
      reasons,
      naturalDepth,
      scoutedCount,
      fullyScoutedCount,
      totalTargetsCount: targetCandidates.length,
      currentPlayer: assignedPlayer
        ? {
            id: assignedPlayer.id,
            name: assignedPlayer.name,
            position: assignedPlayer.position,
            rating: Number(assignedPlayer.rating) || 75,
            age: getPlayerAge(assignedPlayer),
            potential: Number(assignedPlayer.potential) || Number(assignedPlayer.rating) || 75,
            fit: evaluateSlotFit(assignedPlayer.position, slot.id).fit,
          }
        : null,
      recommendedTargets: targetCandidates,
    };
  });

  const sortedByUrgency = [...analyzedSlots].sort((a, b) => b.urgency - a.urgency);
  const criticalSlots = analyzedSlots.filter((s) => s.urgency >= 54);
  const avgUrgency = analyzedSlots.reduce((sum, s) => sum + s.urgency, 0) / Math.max(1, analyzedSlots.length);
  const overallReadiness = Math.max(10, Math.min(99, Math.round(100 - avgUrgency * 0.85)));

  const starterOvrs = analyzedSlots.filter((s) => s.currentPlayer).map((s) => s.currentPlayer.rating);
  const avgStarterOvr = starterOvrs.length
    ? Number((starterOvrs.reduce((a, b) => a + b, 0) / starterOvrs.length).toFixed(1))
    : 0;

  // Global scouted counts for this club (STRICTLY scoped to `${teamId}:` — zero cross-manager leak!)
  const rawReports = league?.scouting?.reports || {};
  const uniqueScoutedByPlayer = new Map();
  const teamPrefix = `${teamId || 'host'}:`;
  for (const [key, entry] of Object.entries(rawReports)) {
    if (!entry || typeof entry !== 'object') continue;
    if (!key.startsWith(teamPrefix)) continue;
    const pid = entry.playerId || key.slice(teamPrefix.length);
    const prev = uniqueScoutedByPlayer.get(pid);
    if (!prev || (Number(entry.level) || 0) > (Number(prev.level) || 0)) {
      uniqueScoutedByPlayer.set(pid, entry);
    }
  }
  const scoutEntries = [...uniqueScoutedByPlayer.values()];
  const totalScoutedPlayers = scoutEntries.filter((e) => (Number(e?.progress) || 0) > 0 || (Number(e?.level) || 0) >= 1).length;
  const fullyScoutedPlayers = scoutEntries.filter((e) => (Number(e?.level) || 0) >= 2 || (Number(e?.progress) || 0) >= 100).length;

  const uniqueTargetMap = new Map();
  for (const s of analyzedSlots) {
    for (const t of s.recommendedTargets || []) {
      if (!uniqueTargetMap.has(t.id)) uniqueTargetMap.set(t.id, t);
    }
  }
  const uniqueTargets = [...uniqueTargetMap.values()];
  const poolTotalTargets = uniqueTargets.length;
  const poolScoutedCount = uniqueTargets.filter((t) => t.scoutingLevel >= 1 || t.isFullyScouted).length;
  const poolFullyScoutedCount = uniqueTargets.filter((t) => t.isFullyScouted).length;

  return {
    formation,
    youthOnly,
    overallReadiness,
    avgStarterOvr,
    targetBenchmark,
    criticalCount: criticalSlots.length,
    totalScoutedPlayers,
    fullyScoutedPlayers,
    poolScoutedCount,
    poolFullyScoutedCount,
    poolTotalTargets,
    topNeedSlotId: sortedByUrgency[0]?.slotId || 'ST',
    topNeeds: sortedByUrgency.slice(0, 3),
    slots: analyzedSlots,
  };
}
