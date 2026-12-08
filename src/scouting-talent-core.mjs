import { calculatePlayerMarketValue, normalizeCanonicalPosition } from './transfer-core.mjs';
import { derivePesProfile } from './pes-core.mjs';

const clone = (value) => structuredClone(value);
const fail = (league, error) => ({ league, error });

function hashSeed(input = '') {
  const str = String(input);
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const FIRST_NAMES = [
  'Matteo', 'Lukas', 'Kilian', 'Enzo', 'Thiago', 'Noah', 'Lamine', 'Kenan',
  'Arda', 'Xavi', 'Gabriel', 'Santi', 'Diogo', 'Gonçalo', 'Mikel', 'Jorrel',
  'Warren', 'Désiré', 'Nico', 'Aleksandar', 'Benjamin', 'Rayan', 'Savinho', 'Endrick',
  'Leny', 'Pau', 'Kobbie', 'Ethan', 'Geovany', 'Assane', 'Samu', 'Vitor',
  'Rodrigo', 'Valentin', 'Claudio', 'Franco', 'flipped', 'Luka', 'Martin', 'Oscar',
].filter((n) => n !== 'flipped');

const LAST_NAMES = [
  'Brenner', 'Moreira', 'Velázquez', 'Lindqvist', 'Kovač', 'Dubois', 'Santana', 'De Vries',
  'Almeida', 'Bianchi', 'Ribeiro', 'van den Berg', 'Hofer', 'Steiner', 'Yılmaz', 'Fernández',
  'Mastantuono', 'Echeverri', 'Quenda', 'Nwaneri', 'Baturina', 'Vušković', 'Bergvall', 'Ouédraogo',
  'Wanner', 'Bischof', 'Mora', 'Bouaddi', 'Doué', 'Bardghji', 'Hato', 'Moscardo',
];

const NATIONALITIES = [
  { code: 'DE', label: 'Deutschland', flag: 'DE' },
  { code: 'AT', label: 'Österreich', flag: 'AT' },
  { code: 'BR', label: 'Brasilien', flag: 'BR' },
  { code: 'FR', label: 'Frankreich', flag: 'FR' },
  { code: 'ES', label: 'Spanien', flag: 'ES' },
  { code: 'AR', label: 'Argentinien', flag: 'AR' },
  { code: 'PT', label: 'Portugal', flag: 'PT' },
  { code: 'NL', label: 'Niederlande', flag: 'NL' },
  { code: 'EN', label: 'England', flag: 'EN' },
  { code: 'HR', label: 'Kroatien', flag: 'HR' },
  { code: 'IT', label: 'Italien', flag: 'IT' },
  { code: 'TR', label: 'Türkei', flag: 'TR' },
];

const POSITIONS = ['ST', 'LW', 'RW', 'CM', 'DM', 'CB', 'LB', 'RB', 'GK'];

const TALENT_ARCHETYPES = {
  ST: ['Knipser-Wunderkind', 'Kompletter Mittelstürmer', 'Tiefenläufer'],
  LW: ['Inverser Edeltechniker', 'Explosiver Flügelstürmer', '1-gegen-1 Dribbler'],
  RW: ['Kreativer Rechtsaußen', 'Tempo-Dribbler', 'Raumdeuter'],
  CM: ['Box-to-Box Motor', 'Tiefen-Spielmacher', 'Kreativer Achter'],
  DM: ['Moderner Sechser', 'Balleroberer', 'Regista-Talent'],
  CB: ['Ballspielender IV', 'Athletischer Abwehrchef', 'Zweikampf-Monster'],
  LB: ['Offensiver Außenverteidiger', 'Moderner Schienenspieler'],
  RB: ['Dynamischer Rechtsverteidiger', 'Inverser Außenverteidiger'],
  GK: ['Mitspielender Torwart', 'Reflex-Talent'],
};

/**
 * Generates deterministic or seeded random young talents / regens (aged 16-20)
 * compatible with the PES 40-99 attribute engine and Free Agency pool.
 */
export function generateRandomTalents(count = 16, { seed = 'career-2026-talents', existingIds = new Set() } = {}) {
  const talents = [];
  const usedIds = new Set(existingIds);
  let cursor = 0;

  while (talents.length < count && cursor < count * 8) {
    cursor += 1;
    const h = hashSeed(`${seed}:talent:${cursor}`);
    const first = FIRST_NAMES[h % FIRST_NAMES.length];
    const last = LAST_NAMES[(h >>> 5) % LAST_NAMES.length];
    const nat = NATIONALITIES[(h >>> 10) % NATIONALITIES.length];
    const position = POSITIONS[(h >>> 14) % POSITIONS.length];
    const age = 16 + ((h >>> 18) % 5); // 16..20
    const baseRating = 68 + ((h >>> 21) % 13); // 68..80
    const potential = Math.min(96, Math.max(baseRating + 7, 83 + ((h >>> 25) % 13))); // 83..95
    const id = `talent-${seed.replace(/[^a-z0-9]/gi, '').slice(-8).toLowerCase()}-${cursor}`;
    if (usedIds.has(id)) continue;
    usedIds.add(id);

    const archetypes = TALENT_ARCHETYPES[position] || TALENT_ARCHETYPES.CM;
    const archetype = archetypes[(h >>> 7) % archetypes.length];
    const tierBadge = potential >= 91 ? 'Wunderkind' : potential >= 87 ? 'Top-Talent' : 'Rohdiamant';

    talents.push({
      id,
      name: `${first} ${last}`,
      club: 'Free Agent · Youth Academy',
      originClub: `${nat.label} U21 (${nat.code})`,
      nationality: nat.label,
      nationalityFlag: nat.code,
      position,
      age,
      rating: baseRating,
      potential,
      playingStyle: archetype,
      talentTier: tierBadge,
      isGeneratedTalent: true,
      ratingSource: 'FM Scout Regen',
    });
  }

  return talents;
}

function findLowerTierPlayerInLeague(league, playerId) {
  const tiers = league?.lowerTiers?.tiers;
  if (!tiers || !playerId) return null;
  for (const tierId of ['tier-2', 'tier-3']) {
    const tier = tiers[tierId];
    if (!tier?.rosters) continue;
    for (const team of tier.teams ?? []) {
      const roster = tier.rosters[team.id] ?? [];
      const found = roster.find((p) => p.id === playerId);
      if (found) {
        const tierNum = tierId === 'tier-2' ? 2 : 3;
        return {
          ...found,
          tier: tierNum,
          tierId,
          tierLabel: tierNum === 2 ? 'Tier 2 · Championship' : 'Tier 3 · League One',
          teamId: team.id,
          club: team.name,
          isLowerTierPlayer: true,
        };
      }
    }
  }
  return null;
}

/**
 * Computes or retrieves a player's contract details (salary, expiry year, release clause).
 */
export function getPlayerContract(league, player) {
  const playerId = typeof player === 'string' ? player : player?.id;
  const lowerMatch = findLowerTierPlayerInLeague(league, playerId);
  const rawPlayer = typeof player === 'object' && player
    ? (lowerMatch ? { ...lowerMatch, ...player, tier: player.tier ?? lowerMatch.tier, tierId: player.tierId ?? lowerMatch.tierId } : player)
    : (lowerMatch || { id: playerId, rating: 78, position: 'CM' });
  const pick = (league?.draft?.picks ?? []).find((entry) => entry.playerId === playerId);
  const stored = league?.contracts?.[playerId];

  const currentYear = Number(String(league?.currentDate || '2026-08-01').slice(0, 4)) || 2026;
  const rating = Number(rawPlayer.rating ?? pick?.rating) || 78;
  const position = rawPlayer.position || pick?.position || 'CM';
  const resolvedTier = rawPlayer.tier === 2 || rawPlayer.tierId === 'tier-2'
    ? 2
    : (rawPlayer.tier === 3 || rawPlayer.tierId === 'tier-3' ? 3 : 1);
  const marketValue = calculatePlayerMarketValue({
    rating,
    position,
    age: rawPlayer.age,
    potential: rawPlayer.potential,
    tier: resolvedTier,
    tierId: rawPlayer.tierId || null,
  });

  if (!pick && !stored?.teamId && (lowerMatch || rawPlayer.isLowerTierPlayer || resolvedTier > 1)) {
    const ltTeamId = rawPlayer.teamId || lowerMatch?.teamId || null;
    const ltTeamName = rawPlayer.club || lowerMatch?.club || (resolvedTier === 2 ? 'Tier 2 Club' : 'Tier 3 Club');
    const h = hashSeed(`${playerId}:${ltTeamId || 'lower-club'}`);
    const contractUntil = currentYear + 1 + (h % 4);
    const yearsRemaining = Math.max(0, contractUntil - currentYear);
    const salary = Math.max(0.4, Number((marketValue * (resolvedTier === 2 ? 0.08 : 0.065)).toFixed(1)));
    const releaseClause = Math.max(marketValue + 2, Math.round(marketValue * 1.35));
    const isExpiring = yearsRemaining <= 1;
    return {
      playerId,
      teamId: ltTeamId,
      teamName: ltTeamName,
      tier: resolvedTier,
      tierId: resolvedTier === 2 ? 'tier-2' : 'tier-3',
      isLowerTierPlayer: true,
      isFreeAgent: false,
      salary,
      signingBonus: 0,
      contractUntil,
      yearsRemaining,
      releaseClause,
      marketValue,
      statusLabel: isExpiring ? `Läuft ${contractUntil} aus` : `Vertrag bis ${contractUntil}`,
      isExpiring,
    };
  }

  if (!pick && !stored?.teamId) {
    const demandedSalary = Math.max(0.8, Number(((marketValue * 0.09) + (rawPlayer.isGeneratedTalent ? 0.4 : 0)).toFixed(1)));
    const signingBonus = Math.max(1, Math.round(marketValue * 0.22));
    return {
      playerId,
      teamId: null,
      teamName: 'Vereinslos (Free Agent)',
      isFreeAgent: true,
      salary: demandedSalary,
      signingBonus,
      contractUntil: null,
      yearsRemaining: 0,
      releaseClause: Math.round(marketValue * 1.45),
      marketValue,
      statusLabel: 'Ablösefrei verfügbar',
      isExpiring: false,
    };
  }

  const h = hashSeed(`${playerId}:${pick?.teamId || stored?.teamId || 'club'}`);
  const defaultUntil = currentYear + 1 + (h % 4); // 1 to 4 years left
  const contractUntil = stored?.contractUntil ?? defaultUntil;
  const yearsRemaining = Math.max(0, contractUntil - currentYear);
  const salary = stored?.salary ?? Math.max(1.0, Number((marketValue * 0.11).toFixed(1)));
  const releaseClause = stored?.releaseClause ?? Math.max(marketValue + 5, Math.round(marketValue * 1.45));
  const isExpiring = yearsRemaining <= 1;

  return {
    playerId,
    teamId: pick?.teamId || stored?.teamId,
    teamName: pick?.teamName || stored?.teamName || '',
    isFreeAgent: false,
    salary,
    signingBonus: 0,
    contractUntil,
    yearsRemaining,
    releaseClause,
    marketValue,
    statusLabel: isExpiring ? `Läuft ${contractUntil} aus` : `Vertrag bis ${contractUntil}`,
    isExpiring,
  };
}

function fogBand(val, spreadLow, spreadHigh, seedKey = '') {
  const n = Math.max(40, Math.min(99, Math.round(Number(val) || 70)));
  const h = hashSeed(seedKey);
  const low = Math.max(1, spreadLow + (h % 2));
  const high = Math.max(1, spreadHigh + ((h >>> 3) % 2));
  const shift = ((h >>> 5) % 3) - 1; // -1, 0, +1 so exact integer isn't always exact midpoint
  const min = Math.max(40, Math.min(n, n - low + (shift < 0 ? shift : 0)));
  const max = Math.min(99, Math.max(n, n + high + (shift > 0 ? shift : 0)));
  return {
    min,
    max,
    label: `${min}–${max}`,
    midpoint: Math.round((min + max) / 2),
  };
}

function resolveScoutForTeam(league, teamId, scoutId = '') {
  const ownScouts = (league?.scouts || []).filter((s) => s && s.clubId === teamId);
  if (!ownScouts.length) return null;
  if (scoutId) {
    const explicit = ownScouts.find((s) => s.id === scoutId);
    if (explicit) return explicit;
  }
  const busyScoutIds = new Set(
    (league?.scoutingAssignments || [])
      .filter((a) => a && a.teamId === teamId && a.status === 'active' && a.scoutId)
      .map((a) => a.scoutId),
  );
  const sorted = [...ownScouts].sort((a, b) => (Number(b.ovr) || 75) - (Number(a.ovr) || 75));
  return sorted.find((s) => !busyScoutIds.has(s.id)) || sorted[0] || null;
}

function resolvePlayerObjectForScouting(league, rawPlayer, allPlayers = []) {
  const rawId = typeof rawPlayer === 'string' ? rawPlayer : rawPlayer?.id;
  if (!rawId) return null;
  const lowerMatch = findLowerTierPlayerInLeague(league, rawId);
  if (typeof rawPlayer === 'object' && rawPlayer) {
    return lowerMatch
      ? {
          ...lowerMatch,
          ...rawPlayer,
          tier: rawPlayer.tier ?? lowerMatch.tier,
          tierId: rawPlayer.tierId ?? lowerMatch.tierId,
        }
      : rawPlayer;
  }
  const fromPool = (allPlayers || []).find((p) => p && p.id === rawId);
  if (fromPool) return fromPool;
  if (lowerMatch) return lowerMatch;
  const fromCustom = (league?.customPlayers || []).find((p) => p && p.id === rawId);
  if (fromCustom) return fromCustom;
  const pick = (league?.draft?.picks || []).find((entry) => entry.playerId === rawId);
  if (pick) {
    return {
      id: pick.playerId,
      name: pick.playerName || pick.name || rawId,
      position: pick.position || 'CM',
      rating: Number(pick.rating) || 76,
      age: pick.age,
      club: pick.teamName || '',
    };
  }
  return { id: rawId };
}

/**
 * Returns the active single-player scouting assignment for (managerTeamId, playerId), if any.
 */
export function getActivePlayerScoutingAssignment(league, managerTeamId, playerId) {
  if (!league || !playerId) return null;
  const teamId = managerTeamId || league.teams?.[0]?.id || 'host';
  return (league.scoutingAssignments || []).find(
    (a) => a && a.type === 'player' && a.teamId === teamId && a.playerId === playerId && a.status === 'active',
  ) || null;
}

/**
 * Estimates realistic single-player scouting duration in calendar days (7-14 days from 0%,
 * or 4-7 days to finish a 50% Vorbericht), based on tier/free-agent status and scout OVR.
 */
export function estimatePlayerScoutingDurationDays(
  league,
  managerTeamId,
  rawPlayer,
  { scoutId = '', currentLevel = 0 } = {},
) {
  const teamId = managerTeamId || league?.teams?.[0]?.id || 'host';
  const resolved = resolvePlayerObjectForScouting(league, rawPlayer) || {};
  const pick = (league?.draft?.picks || []).find((entry) => entry.playerId === resolved.id);
  const resolvedTier = resolved.tier === 2 || resolved.tierId === 'tier-2'
    ? 2
    : (resolved.tier === 3 || resolved.tierId === 'tier-3' ? 3 : 1);
  const isFreeAgent = !pick && !resolved.isLowerTierPlayer && resolvedTier === 1;

  let baseDays = 9;
  if (resolvedTier === 3) baseDays = 13;
  else if (resolvedTier === 2) baseDays = 11;
  else if (isFreeAgent || resolved.isGeneratedTalent) baseDays = 10;

  const scout = resolveScoutForTeam(league, teamId, scoutId);
  const scoutOvr = Number(scout?.ovr) || 78;
  if (scoutOvr >= 90) baseDays -= 2;
  else if (scoutOvr >= 84) baseDays -= 1;
  else if (scoutOvr <= 74) baseDays += 1;

  if (currentLevel >= 1) {
    return Math.max(4, Math.min(7, Math.ceil(baseDays / 2)));
  }
  return Math.max(7, Math.min(14, baseDays));
}

/**
 * Football Manager style scouting report & fog-of-war calculation.
 * - Own team players: always 100% scouted (level 2).
 * - Other players: strictly isolated per manager (`${teamId}:${playerId}`).
 *   Level 0 (0% Ungescoutet), Level 1 (50% Vorbericht — narrow ranges only, NO exact stats),
 *   Level 2 (100% Vollbericht — exact FIFA 16 stats, Hexagon & potential).
 */
export function getPlayerScoutingReport(league, managerTeamId, rawPlayer) {
  const resolvedRaw = resolvePlayerObjectForScouting(league, rawPlayer) || { id: typeof rawPlayer === 'string' ? rawPlayer : rawPlayer?.id };
  const pes = derivePesProfile(resolvedRaw, league);
  const contract = getPlayerContract(league, {
    ...pes,
    tier: resolvedRaw.tier,
    tierId: resolvedRaw.tierId,
    isLowerTierPlayer: resolvedRaw.isLowerTierPlayer,
    teamId: resolvedRaw.teamId,
  });
  const pick = (league?.draft?.picks ?? []).find((entry) => entry.playerId === pes.id);
  const ownerTeamId = pick?.teamId || null;

  const scopedTeamId = managerTeamId || league?.teams?.[0]?.id || 'host';
  const isOwnPlayer = Boolean(managerTeamId && ownerTeamId && ownerTeamId === managerTeamId);

  // STRICT multiplayer isolation: ONLY read manager-scoped key `${scopedTeamId}:${pes.id}` (never global fallback)
  const reportKey = `${scopedTeamId}:${pes.id}`;
  const storedReport = league?.scouting?.reports?.[reportKey] ?? null;
  const activeAssignment = isOwnPlayer ? null : getActivePlayerScoutingAssignment(league, scopedTeamId, pes.id);

  const resolvedTier = resolvedRaw.tier === 2 || resolvedRaw.tierId === 'tier-2'
    ? 2
    : (resolvedRaw.tier === 3 || resolvedRaw.tierId === 'tier-3' ? 3 : 1);
  const tierLabel = resolvedTier === 2
    ? 'Tier 2 · Championship'
    : (resolvedTier === 3 ? 'Tier 3 · League One' : 'Tier 1 · Super League');

  const level = isOwnPlayer ? 2 : Math.max(0, Math.min(2, Number(storedReport?.level) || 0));
  const progress = isOwnPlayer ? 100 : level >= 2 ? 100 : level === 1 ? 50 : 0;
  const isScoutingActive = Boolean(!isOwnPlayer && level < 2 && activeAssignment);
  const assignmentProgressPct = isOwnPlayer || level >= 2
    ? 100
    : isScoutingActive
      ? Math.max(0, Math.min(99, Number(activeAssignment.progressPct) || 0))
      : progress;
  const daysRemaining = isScoutingActive ? Math.max(0, Number(activeAssignment.daysRemaining) || 0) : 0;
  const estimatedDays = isOwnPlayer || level >= 2
    ? 0
    : estimatePlayerScoutingDurationDays(league, scopedTeamId, resolvedRaw, { currentLevel: level });
  const scoutName = activeAssignment?.scoutName || storedReport?.scoutName || '';
  const estimatedEndDate = activeAssignment?.estimatedEndDate || '';

  const h = hashSeed(`scout:${pes.id}`);
  const potential = resolvedRaw?.potential
    ? Number(resolvedRaw.potential)
    : Math.min(97, Math.max(pes.rating, pes.rating + (pes.age <= 21 ? 7 + (h % 6) : pes.age <= 25 ? 3 + (h % 4) : (h % 2))));

  // Grade calculation (A+, A, B+, B, C+)
  const scoreVal = Math.round(pes.rating * 0.65 + potential * 0.35);
  const grade = scoreVal >= 88 ? 'A+' : scoreVal >= 84 ? 'A' : scoreVal >= 80 ? 'B+' : scoreVal >= 75 ? 'B' : 'C+';

  const recommendation = scoreVal >= 88
    ? 'Weltklasse-Verstärkung · Sofort verpflichten'
    : scoreVal >= 84
      ? 'Stammspieler-Qualität für die K.-o.-Phase'
      : pes.age <= 21 && potential >= 84
        ? 'Hochkarätiges Zukunftstalent mit enormem Wertsteigerungspotenzial'
        : 'Solide Kaderoption für die Rotation';

  if (level >= 2) {
    return {
      playerId: pes.id,
      tier: resolvedTier,
      tierLabel,
      level: 2,
      progress: 100,
      statusLabel: isOwnPlayer ? 'Eigener Kader (100%)' : 'Vollständig gescoutet (100%)',
      isFullyScouted: true,
      isPartiallyScouted: true,
      isOwnPlayer,
      isScoutingActive: false,
      activeAssignment: null,
      assignmentProgressPct: 100,
      daysRemaining: 0,
      estimatedDays: 0,
      scoutName,
      estimatedEndDate: '',
      displayedOvr: `${pes.rating}`,
      exactOvr: pes.rating,
      displayedPotential: `${potential}`,
      exactPotential: potential,
      grade,
      recommendation,
      hexagonDisplay: {
        SHO: `${pes.hexagon.SHO}`,
        PAS: `${pes.hexagon.PAS}`,
        DRI: `${pes.hexagon.DRI}`,
        PAC: `${pes.hexagon.PAC}`,
        PHY: `${pes.hexagon.PHY}`,
        DEF: `${pes.hexagon.DEF}`,
      },
      hexagonMidpoints: {
        SHO: pes.hexagon.SHO,
        PAS: pes.hexagon.PAS,
        DRI: pes.hexagon.DRI,
        PAC: pes.hexagon.PAC,
        PHY: pes.hexagon.PHY,
        DEF: pes.hexagon.DEF,
      },
      contract,
      pesProfile: pes,
    };
  }

  if (level === 1) {
    const ovrBand = fogBand(pes.rating, 2, 2, `l1-ovr:${pes.id}`);
    const potBand = fogBand(potential, 2, 3, `l1-pot:${pes.id}`);
    const hexAxes = ['SHO', 'PAS', 'DRI', 'PAC', 'PHY', 'DEF'];
    const hexagonDisplay = {};
    const hexagonMidpoints = {};
    for (const axis of hexAxes) {
      const b = fogBand(pes.hexagon[axis], 3, 3, `l1-hex:${pes.id}:${axis}`);
      hexagonDisplay[axis] = b.label;
      hexagonMidpoints[axis] = b.midpoint;
    }
    const statusLabel = isScoutingActive
      ? `Vorbericht (50%) · Scout unterwegs (${assignmentProgressPct}% · noch ${daysRemaining} Tage)`
      : 'Vorbericht (50%)';
    return {
      playerId: pes.id,
      tier: resolvedTier,
      tierLabel,
      level: 1,
      progress: 50,
      statusLabel,
      isFullyScouted: false,
      isPartiallyScouted: true,
      isOwnPlayer: false,
      isScoutingActive,
      activeAssignment,
      assignmentProgressPct,
      daysRemaining,
      estimatedDays,
      scoutName,
      estimatedEndDate,
      displayedOvr: ovrBand.label,
      exactOvr: null,
      displayedPotential: potBand.label,
      exactPotential: null,
      grade: `${grade[0]}?`,
      recommendation: isScoutingActive
        ? `Vorbericht liegt vor · ${scoutName || 'Scout'} arbeitet am Abschlussbericht (${assignmentProgressPct}% · noch ${daysRemaining} Tage).`
        : 'Vorbericht liegt vor · Nur grobe Spannen bekannt. Für exakte FIFA-16-Einzelwerte Abschlussbericht anfordern.',
      hexagonDisplay,
      hexagonMidpoints,
      contract,
      pesProfile: pes,
    };
  }

  // Level 0: Unbekannt (0% Fog of War — ZERO exact stats leaked!)
  const ovrBand = fogBand(pes.rating, 4, 5, `l0-ovr:${pes.id}`);
  const potBand = fogBand(potential, 6, 5, `l0-pot:${pes.id}`);
  const shoBand = fogBand(pes.hexagon.SHO, 6, 6, `l0-hex:${pes.id}:SHO`);
  const driBand = fogBand(pes.hexagon.DRI, 6, 6, `l0-hex:${pes.id}:DRI`);
  const pacBand = fogBand(pes.hexagon.PAC, 6, 6, `l0-hex:${pes.id}:PAC`);

  const statusLabel = isScoutingActive
    ? `Scout unterwegs (${assignmentProgressPct}% · noch ${daysRemaining} Tage)`
    : 'Ungescoutet (0%)';

  return {
    playerId: pes.id,
    tier: resolvedTier,
    tierLabel,
    level: 0,
    progress: 0,
    statusLabel,
    isFullyScouted: false,
    isPartiallyScouted: false,
    isOwnPlayer: false,
    isScoutingActive,
    activeAssignment,
    assignmentProgressPct,
    daysRemaining,
    estimatedDays,
    scoutName,
    estimatedEndDate,
    displayedOvr: ovrBand.label,
    exactOvr: null,
    displayedPotential: potBand.label,
    exactPotential: null,
    grade: '??',
    recommendation: isScoutingActive
      ? `${scoutName || 'Scout'} beobachtet den Spieler vor Ort (${assignmentProgressPct}% · noch ${daysRemaining} Tage bis zum Vollbericht, Vorbericht ab 50%).`
      : `Noch kein Scout-Bericht vorhanden · Entsende einen Scout (${estimatedDays} Tage), um Vorbericht (50%) und alle FIFA-16-Werte (100%) freizuschalten.`,
    hexagonDisplay: {
      SHO: shoBand.label,
      PAS: '??',
      DRI: driBand.label,
      PAC: pacBand.label,
      PHY: '??',
      DEF: '??',
    },
    hexagonMidpoints: {
      SHO: 65,
      PAS: 65,
      DRI: 65,
      PAC: 65,
      PHY: 65,
      DEF: 65,
    },
    contract,
    pesProfile: pes,
  };
}

/**
 * Starts a realistic time-based single-player scouting assignment (7-14 days, or 4-7 days from 50%).
 * NEVER unlocks 50% or 100% stats immediately at Day 0!
 * Progresses strictly via calendar/multiplayer ticks (`advanceScoutingAssignments`):
 * - Day 0: 0% (Scout unterwegs)
 * - >= 50% progress: Level 1 Vorbericht (narrow ranges & rough grade, NO exact stats)
 * - 100% progress: Level 2 Vollbericht (all exact stats), strictly scoped to `${teamId}:${playerId}`.
 * Double-clicking while already in progress does NOT skip time or charge budget again.
 */
export function startPlayerScoutingAssignment(
  league,
  managerTeamId,
  rawPlayer,
  { scoutId = '', durationDays = null, currentDate = null, now = new Date().toISOString() } = {},
) {
  if (!league) return fail(league, 'Keine aktive Liga vorhanden.');
  const playerId = typeof rawPlayer === 'string' ? rawPlayer : rawPlayer?.id;
  if (!playerId) return fail(league, 'Ungültiger Spieler für das Scouting.');

  const teamId = managerTeamId || league.teams?.[0]?.id || 'host';
  const resolvedPlayer = resolvePlayerObjectForScouting(league, rawPlayer) || { id: playerId };

  // Own players are already 100% known
  const pick = (league.draft?.picks || []).find((entry) => entry.playerId === playerId);
  if (pick && pick.teamId === teamId) {
    const report = getPlayerScoutingReport(league, teamId, resolvedPlayer);
    return {
      league,
      report,
      assignment: null,
      started: false,
      alreadyInProgress: false,
      alreadyComplete: true,
      cost: 0,
      durationDays: 0,
      message: `${resolvedPlayer.name || 'Spieler'} steht bereits im eigenen Kader (100% bekannt).`,
    };
  }

  // Strictly read manager-scoped report only (NEVER global unprefixed key)
  const reportKey = `${teamId}:${playerId}`;
  const currentLevel = Number(league.scouting?.reports?.[reportKey]?.level) || 0;
  if (currentLevel >= 2) {
    const report = getPlayerScoutingReport(league, teamId, resolvedPlayer);
    return {
      league,
      report,
      assignment: null,
      started: false,
      alreadyInProgress: false,
      alreadyComplete: true,
      cost: 0,
      durationDays: 0,
      message: `${resolvedPlayer.name || report.pesProfile?.name || 'Spieler'} ist bereits vollständig (100%) gescoutet.`,
    };
  }

  // Idempotent guard: if scout is already en route for this player, NEVER skip time or deduct budget again!
  const existingAssignment = getActivePlayerScoutingAssignment(league, teamId, playerId);
  if (existingAssignment) {
    const report = getPlayerScoutingReport(league, teamId, resolvedPlayer);
    return {
      league,
      report,
      assignment: existingAssignment,
      started: false,
      alreadyInProgress: true,
      alreadyComplete: false,
      cost: 0,
      durationDays: existingAssignment.durationDays,
      message: `Scout bereits unterwegs (${existingAssignment.scoutName}) · Fortschritt ${existingAssignment.progressPct}% · noch ${existingAssignment.daysRemaining} Tage.`,
    };
  }

  const cost = 0.5;
  const teamCheck = (league.teams || []).find((t) => t.id === teamId);
  if (teamCheck && Number.isFinite(teamCheck.budget) && teamCheck.budget < cost) {
    return fail(league, `Nicht genügend Budget für den Scouting-Auftrag (${cost.toFixed(1).replace('.', ',')} Mio. € benötigt).`);
  }

  const next = clone(league);
  next.scouting ??= { reports: {}, shortlist: [] };
  next.scouting.reports ??= {};
  next.scoutingAssignments ??= [];
  next.scoutingRecommendations ??= {};
  next.scoutingRecommendations[teamId] ??= [];

  const team = (next.teams || []).find((t) => t.id === teamId);
  if (team && Number.isFinite(team.budget)) {
    team.budget = Number((team.budget - cost).toFixed(1));
  }

  const pes = derivePesProfile(resolvedPlayer, next);
  const contract = getPlayerContract(next, resolvedPlayer);
  const resolvedScout = resolveScoutForTeam(next, teamId, scoutId);
  const defaultDays = estimatePlayerScoutingDurationDays(next, teamId, resolvedPlayer, {
    scoutId: resolvedScout?.id || scoutId,
    currentLevel,
  });
  const minDays = currentLevel >= 1 ? 4 : 7;
  const maxDays = currentLevel >= 1 ? 7 : 14;
  const clampedDays = Math.max(minDays, Math.min(maxDays, Math.round(Number(durationDays) || defaultDays)));
  const startDate = String(currentDate || next.currentDate || '2026-08-01').slice(0, 10);
  const estimatedEndDate = addDaysIso(startDate, clampedDays);
  const resolvedRegionId = resolvePlayerScoutingRegion(resolvedPlayer) || 'dach';
  const regionObj = EUROPE_SCOUTING_REGIONS.find((r) => r.id === resolvedRegionId);
  const resolvedTier = resolvedPlayer.tier === 2 || resolvedPlayer.tierId === 'tier-2'
    ? 2
    : (resolvedPlayer.tier === 3 || resolvedPlayer.tierId === 'tier-3' ? 3 : 1);

  const playerName = resolvedPlayer.name || pes.name || playerId;
  const playerPosition = resolvedPlayer.position || pes.position || 'CM';
  const seqNum = next.scoutingAssignments.length + 1;

  const assignment = {
    id: `scout-player-${playerId}-${seqNum}-${hashSeed(`${teamId}:${playerId}:${startDate}:${seqNum}`).toString(36).slice(0, 5)}`,
    type: 'player',
    teamId,
    playerId,
    playerName,
    playerPosition,
    playerClub: pick?.teamName || resolvedPlayer.club || contract.teamName || 'Free Agent',
    playerTier: resolvedTier,
    regionId: resolvedRegionId,
    regionName: regionObj?.name || 'Einzel-Scouting',
    regionLabel: `Einzelspieler · ${playerName}`,
    positionGroup: normalizeScoutingPositionGroup(playerPosition),
    scoutId: resolvedScout?.id || '',
    scoutName: resolvedScout?.name || 'Club-Scouting-Netzwerk',
    scoutOvr: Number(resolvedScout?.ovr) || 78,
    durationDays: clampedDays,
    totalHours: clampedDays * 24,
    elapsedHours: 0,
    daysElapsed: 0,
    daysRemaining: clampedDays,
    progressPct: 0,
    startingLevel: currentLevel,
    startDate,
    estimatedEndDate,
    lastUpdatedDate: startDate,
    createdAt: now,
    status: 'active',
    discoveredPlayerIds: [],
    recommendedPlayers: [],
    milestonesReached: currentLevel >= 1 ? [50] : [],
  };

  next.scoutingAssignments.push(assignment);

  const report = getPlayerScoutingReport(next, teamId, resolvedPlayer);
  return {
    league: next,
    assignment,
    report,
    started: true,
    alreadyInProgress: false,
    alreadyComplete: false,
    cost,
    durationDays: clampedDays,
    message: `Scout ${assignment.scoutName} zu ${playerName} entsendet (${clampedDays} Tage · Vorbericht ab 50%, Vollbericht bei 100%).`,
  };
}

/**
 * Legacy entry point preserved for callers: ALWAYS starts a time-based single-player
 * scouting assignment (NEVER unlocks instant 50% or 100% stats at Day 0, even if `full: true` is passed!).
 */
export function scoutPlayer(league, managerTeamId, rawPlayer, options = {}) {
  return startPlayerScoutingAssignment(league, managerTeamId, rawPlayer, options);
}

/**
 * Toggles a player on the manager's Scouting Shortlist.
 */
export function toggleShortlistPlayer(league, managerTeamId, playerId) {
  if (!league || !playerId) return fail(league, 'Spieler konnte nicht zur Shortlist hinzugefügt werden.');
  const next = clone(league);
  next.scouting ??= { reports: {}, shortlist: [] };
  next.scouting.shortlist ??= [];
  const key = `${managerTeamId || 'host'}:${playerId}`;
  const idx = next.scouting.shortlist.indexOf(key);
  let added = false;
  if (idx >= 0) {
    next.scouting.shortlist.splice(idx, 1);
  } else {
    next.scouting.shortlist.push(key);
    added = true;
  }
  return { league: next, added };
}

export function isPlayerShortlisted(league, managerTeamId, playerId) {
  const list = league?.scouting?.shortlist ?? [];
  return list.includes(`${managerTeamId || 'host'}:${playerId}`);
}

/**
 * Extends a contract for a player currently owned by managerTeamId.
 */
export function extendPlayerContract(league, managerTeamId, rawPlayer, { additionalYears = 2, now = new Date().toISOString() } = {}) {
  if (!league) return fail(league, 'Keine aktive Liga.');
  const playerId = typeof rawPlayer === 'string' ? rawPlayer : rawPlayer?.id;
  const pick = (league.draft?.picks ?? []).find((entry) => entry.playerId === playerId);
  if (!pick || pick.teamId !== managerTeamId) {
    return fail(league, 'Du kannst nur Verträge von Spielern deines eigenen Vereins verlängern.');
  }

  const yearsToAdd = Math.max(1, Math.min(5, Number(additionalYears) || 2));
  const currentContract = getPlayerContract(league, typeof rawPlayer === 'object' ? rawPlayer : { id: playerId, rating: pick.rating, position: pick.position });
  const bonusCost = Math.max(1, Math.round(currentContract.salary * 0.6 * yearsToAdd));
  const next = clone(league);
  const team = next.teams?.find((t) => t.id === managerTeamId);
  if (!team) return fail(league, 'Team nicht gefunden.');
  if (Number.isFinite(team.budget) && team.budget < bonusCost) {
    return fail(league, `Nicht genügend Budget für das Handgeld der Vertragsverlängerung (${bonusCost} Mio. € benötigt).`);
  }

  if (Number.isFinite(team.budget)) {
    team.budget = Number((team.budget - bonusCost).toFixed(1));
  }
  next.contracts ??= {};
  const newUntil = Math.min(2033, (currentContract.contractUntil || 2027) + yearsToAdd);
  const newSalary = Number((currentContract.salary * 1.12).toFixed(1));
  const newClause = Math.round(currentContract.releaseClause * 1.15);

  next.contracts[playerId] = {
    playerId,
    teamId: managerTeamId,
    teamName: team.name,
    salary: newSalary,
    contractUntil: newUntil,
    releaseClause: newClause,
    extendedAt: now,
  };

  return {
    league: next,
    contract: getPlayerContract(next, typeof rawPlayer === 'object' ? rawPlayer : { id: playerId, rating: pick.rating, position: pick.position }),
    bonusCost,
  };
}

/**
 * Signs a Free Agent or generated Wonderkid directly to managerTeamId.
 */
export function signFreeAgent(league, managerTeamId, rawPlayer, { contractYears = 3, now = new Date().toISOString() } = {}) {
  if (!league || !rawPlayer?.id) return fail(league, 'Spieler konnte nicht verpflichtet werden.');
  const existingPick = (league.draft?.picks ?? []).find((entry) => entry.playerId === rawPlayer.id);
  if (existingPick) {
    return fail(league, `${rawPlayer.name} steht bereits bei ${existingPick.teamName} unter Vertrag.`);
  }

  const next = clone(league);
  const buyer = next.teams?.find((t) => t.id === managerTeamId);
  if (!buyer) return fail(league, 'Bitte wähle ein gültiges Manager-Team.');

  const contractInfo = getPlayerContract(next, rawPlayer);
  const signingFee = contractInfo.signingBonus;
  if (Number.isFinite(buyer.budget) && buyer.budget < signingFee) {
    return fail(league, `Das Budget von ${buyer.name} reicht nicht für das Handgeld (${signingFee} Mio. €).`);
  }

  if (Number.isFinite(buyer.budget)) {
    buyer.budget = Number((buyer.budget - signingFee).toFixed(1));
  }

  const currentYear = Number(String(next.currentDate || '2026-08-01').slice(0, 4)) || 2026;
  const years = Math.max(1, Math.min(5, Number(contractYears) || 3));
  const contractUntil = currentYear + years;

  next.draft ??= { order: [], picks: [] };
  next.draft.picks ??= [];
  next.draft.picks.push({
    playerId: rawPlayer.id,
    playerName: rawPlayer.name,
    position: normalizeCanonicalPosition(rawPlayer.position || 'CM'),
    rating: Number(rawPlayer.rating) || 75,
    teamId: buyer.id,
    teamName: buyer.name,
    managerName: buyer.managerName || buyer.name,
    number: next.draft.picks.length + 1,
    round: 0,
    signedViaFreeAgency: true,
    at: now,
  });

  next.contracts ??= {};
  next.contracts[rawPlayer.id] = {
    playerId: rawPlayer.id,
    teamId: buyer.id,
    teamName: buyer.name,
    salary: contractInfo.salary,
    contractUntil,
    releaseClause: contractInfo.releaseClause,
    signedAt: now,
  };

  // Automatically unlock 100% scouting report for the new signing
  next.scouting ??= { reports: {}, shortlist: [] };
  next.scouting.reports ??= {};
  next.scouting.reports[`${buyer.id}:${rawPlayer.id}`] = {
    playerId: rawPlayer.id,
    teamId: buyer.id,
    level: 2,
    progress: 100,
    updatedAt: now,
  };

  next.transfers ??= [];
  const transfer = {
    callId: `free-agent-${rawPlayer.id}-${Date.now()}`,
    playerId: rawPlayer.id,
    playerName: rawPlayer.name,
    position: rawPlayer.position || 'CM',
    rating: Number(rawPlayer.rating) || 75,
    sellerTeamId: 'free-agency',
    sellerTeamName: rawPlayer.isGeneratedTalent ? 'Free Agency · Jugendakademie' : 'Free Agency (Vereinslos)',
    buyerTeamId: buyer.id,
    buyerTeamName: buyer.name,
    fee: signingFee,
    reason: `Vertrag bis ${contractUntil} (${contractInfo.salary} Mio. €/Jahr · Handgeld ${signingFee} Mio. €)`,
    signedAt: now,
    signatures: [
      {
        managerTeamId: buyer.id,
        managerName: buyer.managerName || buyer.name,
        signedAt: now,
      },
    ],
    at: now,
  };
  next.transfers.push(transfer);

  return {
    league: next,
    transfer,
    contract: next.contracts[rawPlayer.id],
  };
}

/**
 * Releases a player from managerTeamId's roster into Free Agency.
 */
export function releasePlayerToFreeAgency(league, managerTeamId, playerId, now = new Date().toISOString()) {
  if (!league || !playerId) return fail(league, 'Ungültiger Spieler.');
  const idx = (league.draft?.picks ?? []).findIndex((entry) => entry.playerId === playerId && entry.teamId === managerTeamId);
  if (idx < 0) return fail(league, 'Dieser Spieler steht nicht im Kader deines Vereins.');

  const next = clone(league);
  const removedPick = next.draft.picks[idx];
  next.draft.picks.splice(idx, 1);

  if (next.squads?.[managerTeamId]?.starters) {
    for (const [slotId, starterId] of Object.entries(next.squads[managerTeamId].starters)) {
      if (starterId === playerId) next.squads[managerTeamId].starters[slotId] = null;
    }
  }
  if (next.contracts?.[playerId]) {
    delete next.contracts[playerId];
  }

  return {
    league: next,
    releasedPlayerName: removedPick.playerName || removedPick.name || playerId,
    at: now,
  };
}

// ---------------------------------------------------------------------------
// Realistic Multi-Week European Scouting Assignments Engine
// ---------------------------------------------------------------------------

export const EUROPE_SCOUTING_REGIONS = [
  {
    id: 'dach',
    name: 'DACH',
    label: 'DACH (DE / AT / CH)',
    subtitle: 'Bundesliga, Österreich & Schweiz',
    countries: ['DE', 'GER', 'AT', 'AUT', 'CH', 'SUI', 'Deutschland', 'Germany', 'Österreich', 'Austria', 'Schweiz', 'Switzerland'],
    clubKeywords: ['Bayern', 'Dortmund', 'Leipzig', 'Leverkusen', 'Frankfurt', 'Stuttgart', 'Salzburg', 'Basel', 'Zürich', 'Freiburg', 'Wolfsburg', 'Gladbach', 'Hoffenheim', 'Bremen', 'Mainz', 'Augsburg', 'Union Berlin', 'Sturm', 'Rapid', 'Young Boys', 'Schalke', 'Hamburg', 'Köln'],
    defaultDurationDays: 21,
    cx: 486,
    cy: 248,
    accent: '#38bdf8',
  },
  {
    id: 'uk',
    name: 'UK & Irland',
    label: 'UK & Irland',
    subtitle: 'Premier League, Championship & Schottland',
    countries: ['EN', 'ENG', 'GB', 'UK', 'SCO', 'WAL', 'IE', 'IRL', 'NIR', 'England', 'Schottland', 'Scotland', 'Wales', 'Irland', 'Ireland', 'Nordirland'],
    clubKeywords: ['Arsenal', 'Manchester', 'Liverpool', 'Chelsea', 'Tottenham', 'Newcastle', 'Aston Villa', 'Brighton', 'West Ham', 'Everton', 'Celtic', 'Rangers', 'Fulham', 'Brentford', 'Crystal Palace', 'Wolverhampton', 'Wolves', 'Nottingham', 'Leeds', 'Leicester', 'Sunderland', 'Burnley', 'Bournemouth', 'Southampton'],
    defaultDurationDays: 21,
    cx: 278,
    cy: 205,
    accent: '#60a5fa',
  },
  {
    id: 'iberia',
    name: 'Spanien',
    label: 'Spanien (Iberien)',
    subtitle: 'LaLiga & Segunda División',
    countries: ['ES', 'ESP', 'Spanien', 'Spain'],
    clubKeywords: ['Real Madrid', 'Barcelona', 'Atlético', 'Atletico', 'Sevilla', 'Valencia', 'Villarreal', 'Real Sociedad', 'Athletic', 'Bilbao', 'Betis', 'Girona', 'Celta', 'Osasuna', 'Mallorca', 'Getafe', 'Espanyol'],
    defaultDurationDays: 24,
    cx: 246,
    cy: 392,
    accent: '#f59e0b',
  },
  {
    id: 'portugal',
    name: 'Portugal',
    label: 'Portugal',
    subtitle: 'Liga Portugal & Talentschmieden',
    countries: ['PT', 'POR', 'Portugal'],
    clubKeywords: ['Benfica', 'Porto', 'Sporting', 'Braga', 'Guimarães', 'Guimaraes', 'Boavista', 'Famalicão', 'Rio Ave'],
    defaultDurationDays: 21,
    cx: 170,
    cy: 396,
    accent: '#10b981',
  },
  {
    id: 'italy',
    name: 'Italien',
    label: 'Italien',
    subtitle: 'Serie A, Serie B & Primavera',
    countries: ['IT', 'ITA', 'Italien', 'Italy'],
    clubKeywords: ['Inter', 'Milan', 'Juventus', 'Napoli', 'Roma', 'Lazio', 'Atalanta', 'Fiorentina', 'Bologna', 'Torino', 'Udinese', 'Genoa', 'Sassuolo', 'Como', 'Parma', 'Cagliari', 'Verona'],
    defaultDurationDays: 24,
    cx: 492,
    cy: 374,
    accent: '#34d399',
  },
  {
    id: 'france',
    name: 'Frankreich',
    label: 'Frankreich',
    subtitle: 'Ligue 1, Ligue 2 & Akademien',
    countries: ['FR', 'FRA', 'Frankreich', 'France'],
    clubKeywords: ['Paris', 'PSG', 'Marseille', 'Lyon', 'Monaco', 'Lille', 'Lens', 'Nice', 'Nizza', 'Rennes', 'Strasbourg', 'Nantes', 'Brest', 'Toulouse', 'Reims', 'Montpellier'],
    defaultDurationDays: 21,
    cx: 344,
    cy: 300,
    accent: '#818cf8',
  },
  {
    id: 'benelux',
    name: 'Benelux',
    label: 'Benelux (NL / BE)',
    subtitle: 'Eredivisie & Jupiler Pro League',
    countries: ['NL', 'NED', 'BE', 'BEL', 'LU', 'LUX', 'Niederlande', 'Netherlands', 'Holland', 'Belgien', 'Belgium', 'Luxemburg'],
    clubKeywords: ['Ajax', 'PSV', 'Feyenoord', 'AZ', 'Alkmaar', 'Twente', 'Utrecht', 'Brügge', 'Brugge', 'Anderlecht', 'Genk', 'Gent', 'Union SG', 'Antwerp', 'Standard'],
    defaultDurationDays: 18,
    cx: 382,
    cy: 224,
    accent: '#fb923c',
  },
  {
    id: 'nordics',
    name: 'Skandinavien',
    label: 'Skandinavien (Nordics)',
    subtitle: 'Dänemark, Schweden, Norwegen & Island',
    countries: ['DK', 'DEN', 'SE', 'SWE', 'NO', 'NOR', 'FI', 'FIN', 'IS', 'ISL', 'Dänemark', 'Denmark', 'Schweden', 'Sweden', 'Norwegen', 'Norway', 'Finnland', 'Finland', 'Island', 'Iceland'],
    clubKeywords: ['Kopenhagen', 'Copenhagen', 'Midtjylland', 'Brøndby', 'Malmö', 'Bodø', 'Bodo', 'Molde', 'Rosenborg', 'Nordsjælland', 'AIK', 'Djurgården'],
    defaultDurationDays: 28,
    cx: 516,
    cy: 112,
    accent: '#22d3ee',
  },
  {
    id: 'eastern',
    name: 'Osteuropa',
    label: 'Osteuropa',
    subtitle: 'Polen, Tschechien, Ukraine & Ungarn',
    countries: ['PL', 'POL', 'CZ', 'CZE', 'UA', 'UKR', 'HU', 'HUN', 'RO', 'ROU', 'SK', 'SVK', 'Polen', 'Poland', 'Tschechien', 'Czech', 'Ukraine', 'Ungarn', 'Hungary', 'Rumänien', 'Romania', 'Slowakei', 'Slovakia'],
    clubKeywords: ['Shakhtar', 'Dynamo', 'Slavia', 'Sparta', 'Prag', 'Legia', 'Lech', 'Ferencváros', 'Steaua', 'FCSB', 'Plzen', 'Pilsen', 'Raków', 'Cracovia'],
    defaultDurationDays: 28,
    cx: 650,
    cy: 238,
    accent: '#a78bfa',
  },
  {
    id: 'balkans',
    name: 'Balkan & Südost',
    label: 'Balkan & Südosteuropa',
    subtitle: 'Kroatien, Serbien, Griechenland & Türkei',
    countries: ['HR', 'CRO', 'RS', 'SRB', 'SI', 'SVN', 'GR', 'GRE', 'TR', 'TUR', 'BA', 'BIH', 'AL', 'ALB', 'BG', 'BGR', 'MK', 'ME', 'Kroatien', 'Croatia', 'Serbien', 'Serbia', 'Slowenien', 'Slovenia', 'Griechenland', 'Greece', 'Türkei', 'Turkey', 'Bosnien', 'Albanien'],
    clubKeywords: ['Dinamo Zagreb', 'Hajduk', 'Roter Stern', 'Crvena', 'Partizan', 'Olympiakos', 'Panathinaikos', 'PAOK', 'AEK', 'Galatasaray', 'Fenerbahçe', 'Fenerbahce', 'Beşiktaş', 'Besiktas', 'Trabzonspor', 'Rijeka'],
    defaultDurationDays: 28,
    cx: 632,
    cy: 368,
    accent: '#f43f5e',
  },
];

export const SCOUTING_POSITION_GROUPS = [
  { id: 'ALL', label: 'Alle', description: 'Alle Positionen' },
  { id: 'GK', label: 'GK', description: 'Torwart' },
  { id: 'IV', label: 'IV', description: 'Innenverteidigung' },
  { id: 'AV', label: 'AV', description: 'Außenverteidigung (LV / RV)' },
  { id: 'DM', label: 'DM', description: 'Defensives Mittelfeld' },
  { id: 'ZM', label: 'ZM', description: 'Zentrales Mittelfeld' },
  { id: 'OM', label: 'OM', description: 'Offensives Mittelfeld' },
  { id: 'WING', label: 'Flügel', description: 'Flügelspieler (LA / RA)' },
  { id: 'ST', label: 'ST', description: 'Mittelstürmer' },
];

function addDaysIso(isoDate = '2026-08-01', days = 0) {
  const base = new Date(`${String(isoDate || '2026-08-01').slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(base.getTime())) return '2026-08-01';
  base.setUTCDate(base.getUTCDate() + Math.round(days));
  return base.toISOString().slice(0, 10);
}

function diffDaysIso(fromIso, toIso) {
  const a = new Date(`${String(fromIso || '2026-08-01').slice(0, 10)}T12:00:00Z`);
  const b = new Date(`${String(toIso || '2026-08-01').slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return 0;
  return Math.max(0, Math.round((b.getTime() - a.getTime()) / (24 * 60 * 60 * 1000)));
}

export function normalizeScoutingPositionGroup(positionGroup = 'ALL') {
  const raw = String(positionGroup || 'ALL').trim().toUpperCase();
  if (!raw || raw === 'ALL' || raw === 'ALLE') return 'ALL';
  if (['GK', 'TW'].includes(raw)) return 'GK';
  if (['DEF', 'ABW', 'VERTEIDIGUNG', 'DEFENDER'].includes(raw)) return 'DEF';
  if (['IV', 'CB', 'DC'].includes(raw)) return 'IV';
  if (['AV', 'LB', 'RB', 'LWB', 'RWB', 'LV', 'RV', 'DL', 'DR'].includes(raw)) return 'AV';
  if (['DM', 'CDM', 'ZDM'].includes(raw)) return 'DM';
  if (['ZM', 'CM', 'MC', 'MID'].includes(raw)) return 'ZM';
  if (['OM', 'CAM', 'ZOM', 'AM', 'AMC'].includes(raw)) return 'OM';
  if (['WING', 'FLÜGEL', 'FLUEGEL', 'LW', 'RW', 'LM', 'RM', 'LA', 'RA', 'AML', 'AMR'].includes(raw)) return 'WING';
  if (['ST', 'CF', 'SS', 'MS', 'FW', 'ATT'].includes(raw)) return 'ST';
  return 'ALL';
}

export function matchesScoutingPositionGroup(playerPosition = '', positionGroup = 'ALL') {
  const group = normalizeScoutingPositionGroup(positionGroup);
  if (group === 'ALL') return true;
  const raw = String(playerPosition || '').toUpperCase();
  const tokens = raw.split(/[\s,/|-]+/).filter(Boolean);
  const hasAny = (list) => tokens.some((tok) => list.includes(tok));

  if (group === 'GK') return hasAny(['GK', 'TW']);
  if (group === 'DEF') return hasAny(['CB', 'IV', 'DC', 'LB', 'RB', 'LWB', 'RWB', 'LV', 'RV', 'DL', 'DR', 'AV', 'DEF']);
  if (group === 'IV') return hasAny(['CB', 'IV', 'DC']);
  if (group === 'AV') return hasAny(['LB', 'RB', 'LWB', 'RWB', 'LV', 'RV', 'DL', 'DR', 'AV']);
  if (group === 'DM') return hasAny(['DM', 'CDM', 'ZDM']);
  if (group === 'ZM') return hasAny(['CM', 'ZM', 'MC']);
  if (group === 'OM') return hasAny(['CAM', 'OM', 'ZOM', 'AM', 'AMC']);
  if (group === 'WING') return hasAny(['LW', 'RW', 'LM', 'RM', 'LA', 'RA', 'AML', 'AMR', 'WING']);
  if (group === 'ST') return hasAny(['ST', 'CF', 'SS', 'MS', 'FW']);
  return true;
}

export function resolvePlayerScoutingRegion(player) {
  if (!player) return null;
  if (player.scoutingRegionId && EUROPE_SCOUTING_REGIONS.some((r) => r.id === player.scoutingRegionId)) {
    return player.scoutingRegionId;
  }

  const natRaw = `${player.nationality || ''} ${player.nationalityFlag || ''} ${player.country || ''}`.trim().toLowerCase();
  const clubRaw = `${player.club || ''} ${player.teamName || ''} ${player.originClub || ''}`.trim().toLowerCase();

  // 1. Check club keywords first (a player playing in Bundesliga/LaLiga/Premier League is scouted in that league's region)
  if (clubRaw) {
    for (const region of EUROPE_SCOUTING_REGIONS) {
      if (region.clubKeywords.some((kw) => clubRaw.includes(kw.toLowerCase()))) {
        return region.id;
      }
    }
  }

  // 2. Check nationality / country tokens
  if (natRaw) {
    const natTokens = natRaw.split(/[\s,/()-]+/).filter(Boolean);
    for (const region of EUROPE_SCOUTING_REGIONS) {
      for (const c of region.countries) {
        const lc = c.toLowerCase();
        if (lc.length <= 3) {
          if (natTokens.includes(lc)) return region.id;
        } else if (natRaw.includes(lc)) {
          return region.id;
        }
      }
    }
  }

  return null;
}

function collectScoutingCandidatePool(league, allPlayers = []) {
  const byId = new Map();
  for (const p of allPlayers || []) {
    if (p?.id) byId.set(p.id, p);
  }
  const tiers = league?.lowerTiers?.tiers;
  if (tiers) {
    for (const tierId of ['tier-2', 'tier-3']) {
      const tier = tiers[tierId];
      if (!tier?.rosters) continue;
      const tierNum = tierId === 'tier-2' ? 2 : 3;
      for (const team of tier.teams ?? []) {
        for (const p of tier.rosters[team.id] ?? []) {
          if (!p?.id || byId.has(p.id)) continue;
          byId.set(p.id, {
            ...p,
            tier: tierNum,
            tierId,
            teamId: team.id,
            club: p.club || team.name,
            isLowerTierPlayer: true,
          });
        }
      }
    }
  }
  return Array.from(byId.values());
}

/**
 * Starts a slow, realistic multi-week European scouting mission (14-42 days).
 * Players are NEVER revealed immediately at day 0; they emerge gradually at 35%, 65%, and 100%.
 */
export function createScoutingAssignment(
  league,
  managerTeamId,
  {
    regionId,
    positionGroup = 'ALL',
    scoutId = '',
    durationDays = 21,
    currentDate,
  } = {},
) {
  if (!league) return fail(league, 'Keine aktive Liga vorhanden.');
  const teamId = managerTeamId || league.teams?.[0]?.id || 'host';
  const region = EUROPE_SCOUTING_REGIONS.find((r) => r.id === regionId);
  if (!region) {
    return fail(league, `Unbekannte europäische Scouting-Region: ${regionId || 'keine'}.`);
  }

  const clampedDays = Math.max(14, Math.min(42, Math.round(Number(durationDays) || region.defaultDurationDays || 21)));
  const normalizedPos = normalizeScoutingPositionGroup(positionGroup);
  const startDate = String(currentDate || league.currentDate || '2026-08-01').slice(0, 10);
  const estimatedEndDate = addDaysIso(startDate, clampedDays);

  const next = clone(league);
  next.scoutingAssignments ??= [];
  next.scoutingRecommendations ??= {};
  next.scoutingRecommendations[teamId] ??= [];

  const ownScouts = (next.scouts || []).filter((s) => s.clubId === teamId);
  const busyScoutIds = new Set(
    next.scoutingAssignments
      .filter((a) => a.teamId === teamId && a.status === 'active' && a.scoutId)
      .map((a) => a.scoutId),
  );
  const resolvedScout = (scoutId ? ownScouts.find((s) => s.id === scoutId) : null)
    || ownScouts.find((s) => !busyScoutIds.has(s.id))
    || ownScouts[0]
    || null;

  const seqNum = next.scoutingAssignments.length + 1;
  const assignment = {
    id: `scout-mission-${region.id}-${normalizedPos.toLowerCase()}-${seqNum}-${hashSeed(`${teamId}:${region.id}:${normalizedPos}:${startDate}:${seqNum}`).toString(36).slice(0, 5)}`,
    type: 'region',
    teamId,
    regionId: region.id,
    regionName: region.name,
    regionLabel: region.label,
    positionGroup: normalizedPos,
    scoutId: resolvedScout?.id || '',
    scoutName: resolvedScout?.name || 'Club-Scouting-Netzwerk',
    scoutOvr: Number(resolvedScout?.ovr) || 78,
    durationDays: clampedDays,
    totalHours: clampedDays * 24,
    elapsedHours: 0,
    daysElapsed: 0,
    daysRemaining: clampedDays,
    progressPct: 0,
    startDate,
    estimatedEndDate,
    lastUpdatedDate: startDate,
    status: 'active',
    discoveredPlayerIds: [],
    recommendedPlayers: [],
    milestonesReached: [],
  };

  next.scoutingAssignments.push(assignment);

  return {
    league: next,
    assignment,
  };
}

/**
 * Advances all active scouting assignments (both regional European missions and single-player assignments)
 * on every 6-hour / daily simulation tick.
 * - Regional missions (`type !== 'player'`): reveal matching players at 35% (L1), 65% (L2), 100% (L2).
 * - Single-player missions (`type === 'player'`): unlock 50% Vorbericht (L1) at >= 50% progress and
 *   100% Vollbericht (L2) at 100% progress, strictly isolated to `${teamId}:${playerId}`.
 */
export function advanceScoutingAssignments(
  league,
  {
    currentDate,
    hoursAdvanced,
    allPlayers = [],
  } = {},
) {
  if (!league) {
    return { league, newlyDiscovered: [], completedAssignments: [], updatedAssignments: [] };
  }

  const next = clone(league);
  next.scoutingAssignments ??= [];
  next.scoutingRecommendations ??= {};
  next.scouting ??= { reports: {}, shortlist: [] };
  next.scouting.reports ??= {};

  const activeAssignments = next.scoutingAssignments.filter((a) => a && a.status === 'active');
  if (!activeAssignments.length) {
    return { league: next, newlyDiscovered: [], completedAssignments: [], updatedAssignments: [] };
  }

  const pool = collectScoutingCandidatePool(next, allPlayers);
  const picksByPlayer = new Map((next.draft?.picks || []).map((pk) => [pk.playerId, pk]));
  const newlyDiscovered = [];
  const completedAssignments = [];
  const updatedAssignments = [];

  for (const assignment of activeAssignments) {
    const prevDate = assignment.lastUpdatedDate || assignment.startDate || next.currentDate || '2026-08-01';
    const nextDate = currentDate ? String(currentDate).slice(0, 10) : prevDate;
    let deltaHours = Number.isFinite(Number(hoursAdvanced)) ? Math.max(0, Number(hoursAdvanced)) : 6;
    if (hoursAdvanced === undefined && currentDate) {
      const dateDiffDays = diffDaysIso(prevDate, nextDate);
      deltaHours = dateDiffDays > 0 ? dateDiffDays * 24 : 6;
    }

    assignment.totalHours = Number(assignment.totalHours) || (Number(assignment.durationDays) || 21) * 24;
    assignment.elapsedHours = Math.min(assignment.totalHours, (Number(assignment.elapsedHours) || 0) + deltaHours);
    assignment.daysElapsed = Number((assignment.elapsedHours / 24).toFixed(2));
    assignment.daysRemaining = Math.max(0, Math.ceil((assignment.totalHours - assignment.elapsedHours) / 24));
    assignment.progressPct = Math.min(100, Math.floor((assignment.elapsedHours / assignment.totalHours) * 100));
    if (assignment.elapsedHours >= assignment.totalHours) {
      assignment.progressPct = 100;
      assignment.daysRemaining = 0;
    }
    assignment.lastUpdatedDate = currentDate
      ? nextDate
      : addDaysIso(assignment.startDate || prevDate, Math.floor(assignment.elapsedHours / 24));
    assignment.discoveredPlayerIds ??= [];
    assignment.recommendedPlayers ??= [];
    assignment.milestonesReached ??= [];

    const teamId = assignment.teamId;
    next.scoutingRecommendations[teamId] ??= [];

    // ---------------------------------------------------------------------
    // Single-Player Scouting Assignment (`type === 'player'`)
    // ---------------------------------------------------------------------
    if (assignment.type === 'player' && assignment.playerId) {
      const pid = assignment.playerId;
      const reportKey = `${teamId}:${pid}`;
      const existingLvl = Number(next.scouting.reports[reportKey]?.level) || 0;
      let highestReachedLvl = existingLvl;
      let milestoneHit = false;

      if (assignment.progressPct >= 50 && !assignment.milestonesReached.includes(50)) {
        assignment.milestonesReached.push(50);
        highestReachedLvl = Math.max(highestReachedLvl, 1);
        milestoneHit = true;
      }
      if (assignment.progressPct >= 100 && !assignment.milestonesReached.includes(100)) {
        assignment.milestonesReached.push(100);
        highestReachedLvl = 2;
        milestoneHit = true;
      }

      if (milestoneHit) {
        // Strictly manager-scoped report key ONLY — zero cross-manager leak!
        next.scouting.reports[reportKey] = {
          playerId: pid,
          teamId,
          level: highestReachedLvl,
          progress: highestReachedLvl >= 2 ? 100 : 50,
          scoutName: assignment.scoutName,
          assignmentId: assignment.id,
          updatedAt: assignment.lastUpdatedDate,
        };

        const resolvedPlayer = resolvePlayerObjectForScouting(next, pid, pool) || {
          id: pid,
          name: assignment.playerName || pid,
          position: assignment.playerPosition || 'CM',
          club: assignment.playerClub || 'Free Agent',
        };
        const report = getPlayerScoutingReport(next, teamId, resolvedPlayer);
        if (!assignment.discoveredPlayerIds.includes(pid)) {
          assignment.discoveredPlayerIds.push(pid);
        }

        const recEntry = {
          playerId: pid,
          playerName: resolvedPlayer.name || assignment.playerName || pid,
          position: resolvedPlayer.position || assignment.playerPosition || 'CM',
          age: Number(resolvedPlayer.age) || 22,
          rating: Number(resolvedPlayer.rating) || 75,
          potential: Number(resolvedPlayer.potential) || Math.min(95, (Number(resolvedPlayer.rating) || 75) + 4),
          displayedOvr: report.displayedOvr,
          displayedPotential: report.displayedPotential,
          nationality: resolvedPlayer.nationality || '',
          club: picksByPlayer.get(pid)?.teamName || resolvedPlayer.club || assignment.playerClub || 'Free Agent',
          regionId: assignment.regionId || resolvePlayerScoutingRegion(resolvedPlayer) || 'dach',
          regionLabel: assignment.regionLabel || `Einzelspieler · ${resolvedPlayer.name || pid}`,
          positionGroup: assignment.positionGroup || 'ALL',
          assignmentId: assignment.id,
          assignmentType: 'player',
          scoutName: assignment.scoutName,
          discoveredAt: assignment.lastUpdatedDate,
          vettedLevel: highestReachedLvl,
          progressPct: highestReachedLvl >= 2 ? 100 : 50,
          isFullyVetted: highestReachedLvl >= 2,
        };

        const aRecIdx = assignment.recommendedPlayers.findIndex((r) => r.playerId === pid);
        if (aRecIdx >= 0) assignment.recommendedPlayers[aRecIdx] = { ...assignment.recommendedPlayers[aRecIdx], ...recEntry };
        else assignment.recommendedPlayers.push(recEntry);

        const tRecIdx = next.scoutingRecommendations[teamId].findIndex((r) => r.playerId === pid);
        if (tRecIdx >= 0) next.scoutingRecommendations[teamId][tRecIdx] = { ...next.scoutingRecommendations[teamId][tRecIdx], ...recEntry };
        else next.scoutingRecommendations[teamId].push(recEntry);

        newlyDiscovered.push(recEntry);
      }

      if (assignment.progressPct >= 100) {
        assignment.status = 'completed';
        assignment.completedAt = assignment.lastUpdatedDate;
        assignment.daysRemaining = 0;
        completedAssignments.push(assignment);
      }
      updatedAssignments.push(assignment);
      continue;
    }

    // ---------------------------------------------------------------------
    // Regional European Scouting Assignment (`type !== 'player'`)
    // ---------------------------------------------------------------------
    const milestones = [
      { pct: 35, count: 1, level: 1 },
      { pct: 65, count: 2, level: 2 },
      { pct: 100, count: 2, level: 2 },
    ];

    for (const ms of milestones) {
      if (assignment.progressPct < ms.pct || assignment.milestonesReached.includes(ms.pct)) {
        continue;
      }
      assignment.milestonesReached.push(ms.pct);

      // Upgrade previously discovered players on this mission once we pass 65% or 100%
      if (ms.level >= 2) {
        for (const rec of assignment.recommendedPlayers) {
          rec.vettedLevel = 2;
          rec.progressPct = 100;
          rec.isFullyVetted = true;
          rec.displayedOvr = String(Number(rec.rating) || 75);
          const reportKey = `${teamId}:${rec.playerId}`;
          next.scouting.reports[reportKey] = {
            playerId: rec.playerId,
            teamId,
            level: 2,
            progress: 100,
            scoutName: assignment.scoutName,
            assignmentId: assignment.id,
            updatedAt: assignment.lastUpdatedDate,
          };
          const teamRec = next.scoutingRecommendations[teamId].find((r) => r.playerId === rec.playerId);
          if (teamRec) {
            teamRec.vettedLevel = 2;
            teamRec.progressPct = 100;
            teamRec.isFullyVetted = true;
            teamRec.displayedOvr = String(Number(teamRec.rating) || 75);
          }
        }
      }

      // Discover new matching players from the chosen European region & position
      const alreadyIds = new Set(assignment.discoveredPlayerIds);
      const matching = pool
        .filter((p) => {
          if (!p?.id || alreadyIds.has(p.id)) return false;
          const owner = picksByPlayer.get(p.id);
          if (owner && owner.teamId === teamId) return false;
          if (resolvePlayerScoutingRegion(p) !== assignment.regionId) return false;
          if (!matchesScoutingPositionGroup(p.position, assignment.positionGroup)) return false;
          return true;
        })
        .sort((a, b) => {
          const scoutBias = Math.max(0, (Number(assignment.scoutOvr) || 78) - 70) * 0.25;
          const scoreA = (Number(a.rating) || 72) * 0.55 + (Number(a.potential) || Number(a.rating) || 75) * 0.35 + ((hashSeed(`${assignment.id}:${a.id}`) % 12) - scoutBias);
          const scoreB = (Number(b.rating) || 72) * 0.55 + (Number(b.potential) || Number(b.rating) || 75) * 0.35 + ((hashSeed(`${assignment.id}:${b.id}`) % 12) - scoutBias);
          return scoreB - scoreA;
        });

      const toReveal = matching.slice(0, ms.count);
      for (const player of toReveal) {
        assignment.discoveredPlayerIds.push(player.id);
        const reportKey = `${teamId}:${player.id}`;
        const existingLvl = next.scouting.reports[reportKey]?.level ?? 0;
        const targetLvl = Math.max(existingLvl, ms.level);
        next.scouting.reports[reportKey] = {
          playerId: player.id,
          teamId,
          level: targetLvl,
          progress: targetLvl >= 2 ? 100 : 50,
          scoutName: assignment.scoutName,
          assignmentId: assignment.id,
          updatedAt: assignment.lastUpdatedDate,
        };

        const report = getPlayerScoutingReport(next, teamId, player);
        const recEntry = {
          playerId: player.id,
          playerName: player.name,
          position: player.position || 'CM',
          age: Number(player.age) || 22,
          rating: Number(player.rating) || 75,
          potential: Number(player.potential) || Math.min(95, (Number(player.rating) || 75) + 4),
          displayedOvr: report.displayedOvr,
          displayedPotential: report.displayedPotential,
          nationality: player.nationality || '',
          club: picksByPlayer.get(player.id)?.teamName || player.club || 'Free Agent',
          regionId: assignment.regionId,
          regionLabel: assignment.regionLabel,
          positionGroup: assignment.positionGroup,
          assignmentId: assignment.id,
          assignmentType: 'region',
          scoutName: assignment.scoutName,
          discoveredAt: assignment.lastUpdatedDate,
          vettedLevel: targetLvl,
          progressPct: targetLvl >= 2 ? 100 : 50,
          isFullyVetted: targetLvl >= 2,
        };

        assignment.recommendedPlayers.push(recEntry);
        const existingIdx = next.scoutingRecommendations[teamId].findIndex((r) => r.playerId === player.id);
        if (existingIdx >= 0) {
          next.scoutingRecommendations[teamId][existingIdx] = {
            ...next.scoutingRecommendations[teamId][existingIdx],
            ...recEntry,
          };
        } else {
          next.scoutingRecommendations[teamId].push(recEntry);
        }
        newlyDiscovered.push(recEntry);
      }
    }

    if (assignment.progressPct >= 100) {
      assignment.status = 'completed';
      assignment.completedAt = assignment.lastUpdatedDate;
      completedAssignments.push(assignment);
    }
    updatedAssignments.push(assignment);
  }

  return {
    league: next,
    newlyDiscovered,
    completedAssignments,
    updatedAssignments,
  };
}

/**
 * Cancels an active scouting assignment (regional or single-player) while keeping any already-unlocked reports.
 */
export function cancelScoutingAssignment(league, managerTeamId, assignmentId) {
  if (!league || !assignmentId) return fail(league, 'Ungültiger Scouting-Auftrag.');
  const next = clone(league);
  next.scoutingAssignments ??= [];
  const target = next.scoutingAssignments.find(
    (a) => a.id === assignmentId && (!managerTeamId || a.teamId === managerTeamId),
  );
  if (!target) return fail(league, 'Scouting-Auftrag nicht gefunden.');
  target.status = 'cancelled';
  target.daysRemaining = 0;
  return {
    league: next,
    cancelledAssignment: target,
  };
}

/**
 * Returns vetted scouting recommendations for managerTeamId (from European scouting missions
 * and/or completed single-player scouting reports). Never dumps unscouted players.
 */
export function getScoutingRecommendations(league, managerTeamId, allPlayers = [], { includeManualScouted = true } = {}) {
  if (!league) return [];
  const teamId = managerTeamId || league.teams?.[0]?.id || 'host';
  const pool = collectScoutingCandidatePool(league, allPlayers);
  const byId = new Map(pool.map((p) => [p.id, p]));
  const picksByPlayer = new Map((league.draft?.picks || []).map((pk) => [pk.playerId, pk]));

  const recMap = new Map();

  // 1. Players discovered by regional or single-player scouting assignments
  const storedRecs = league.scoutingRecommendations?.[teamId] || [];
  for (const rec of storedRecs) {
    if (!rec?.playerId) continue;
    const owner = picksByPlayer.get(rec.playerId);
    if (owner && owner.teamId === teamId) continue;
    const player = byId.get(rec.playerId) || {
      id: rec.playerId,
      name: rec.playerName,
      position: rec.position,
      age: rec.age,
      rating: rec.rating,
      potential: rec.potential,
      nationality: rec.nationality,
      club: rec.club,
    };
    const report = getPlayerScoutingReport(league, teamId, player);
    recMap.set(rec.playerId, {
      ...rec,
      displayedOvr: report.displayedOvr,
      displayedPotential: report.displayedPotential,
      player,
      report,
      regionId: rec.regionId || resolvePlayerScoutingRegion(player) || 'dach',
      isFullyVetted: Boolean(rec.isFullyVetted || report.isFullyScouted),
      vettedLevel: Math.max(Number(rec.vettedLevel) || 0, report.level || 0),
    });
  }

  // 2. Also include players explicitly scouted by the manager (level >= 1) strictly scoped to `${teamId}:`
  if (includeManualScouted && league.scouting?.reports) {
    const prefix = `${teamId}:`;
    for (const [key, entry] of Object.entries(league.scouting.reports)) {
      if (!key.startsWith(prefix)) continue;
      if (!entry || (entry.level ?? 0) < 1) continue;
      const pid = entry.playerId || key.slice(prefix.length);
      if (!pid || recMap.has(pid)) continue;
      const owner = picksByPlayer.get(pid);
      if (owner && owner.teamId === teamId) continue;
      const player = byId.get(pid);
      if (!player) continue;
      const report = getPlayerScoutingReport(league, teamId, player);
      const regionId = resolvePlayerScoutingRegion(player) || 'dach';
      const regionObj = EUROPE_SCOUTING_REGIONS.find((r) => r.id === regionId);
      recMap.set(pid, {
        playerId: pid,
        playerName: player.name,
        position: player.position || 'CM',
        age: Number(player.age) || 22,
        rating: Number(player.rating) || 75,
        potential: Number(player.potential) || Number(player.rating) || 75,
        displayedOvr: report.displayedOvr,
        displayedPotential: report.displayedPotential,
        nationality: player.nationality || '',
        club: owner?.teamName || player.club || 'Free Agent',
        regionId,
        regionLabel: regionObj?.label || 'Europa',
        assignmentId: entry.assignmentId || '',
        scoutName: entry.scoutName || 'Einzel-Scouting',
        discoveredAt: entry.updatedAt || league.currentDate || '2026-08-01',
        vettedLevel: report.level,
        progressPct: report.progress,
        isFullyVetted: report.isFullyScouted,
        player,
        report,
      });
    }
  }

  return Array.from(recMap.values()).sort((a, b) => {
    if (a.isFullyVetted !== b.isFullyVetted) return a.isFullyVetted ? -1 : 1;
    return (Number(b.player?.rating ?? b.rating) || 0) - (Number(a.player?.rating ?? a.rating) || 0);
  });
}
