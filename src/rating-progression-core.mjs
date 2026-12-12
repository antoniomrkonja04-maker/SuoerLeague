/**
 * Open-Football Inspired Player Rating Progression & Pricing Engine
 * Reference architecture: https://github.com/ZOXEXIVO/open-football
 *
 * Key principles:
 * - Calibrated to EA FC 27 base ratings (peak starting OVR = 91, zero 99s at career start).
 * - Slow, organic fractional ability progression (currentAbilityFloat) tracked per player.
 * - Age curve: youth growth (16–23), prime plateau (24–28), late prime (29–31), aging decline (32+).
 * - Asymptotic elite resistance above 88 OVR so 99 OVR is virtually impossible and reserved
 *   strictly for an unprecedented multi-season generational GOAT (multiple Ballon d'Ors, elite G+A & avg rating).
 * - League Tier multiplier: Tier 1 (1.0x), Tier 2 (0.62x), Tier 3 (0.42x) — flatter lower-tier growth.
 * - Lower-tier pricing: 35–55% cheaper overall, with strong youth value floor for U22 gems.
 */

export const FC27_PEAK_START_OVR = 91;

export const TIER_GROWTH_MULTIPLIER = {
  1: 1.0,
  2: 0.62,
  3: 0.42,
};

export const TIER_PRICE_DISCOUNT = {
  1: 1.0,
  2: 0.62, // ~38% cheaper than Tier 1
  3: 0.46, // ~54% cheaper than Tier 1
};

/**
 * Curated EA FC 27 realistic starting OVR overrides (peak = 91).
 * Keys are normalized lowercase player names.
 */
export const FC27_RATING_OVERRIDES = new Map([
  ['kylian mbappe', 91],
  ['kylian mbappé', 91],
  ['erling haaland', 91],
  ['rodri', 90],
  ['lamine yamal', 90],
  ['mohamed salah', 90],
  ['ousmane dembele', 90],
  ['ousmane dembélé', 90],
  ['masour dembele', 88],
  ['masour dembélé', 88],
  ['harry kane', 90],
  ['jude bellingham', 90],
  ['vinicius junior', 89],
  ['vinícius júnior', 89],
  ['vinicius jr', 89],
  ['vini jr.', 89],
  ['pedri', 89],
  ['thibaut courtois', 89],
  ['virgil van dijk', 89],
  ['alisson', 89],
  ['alisson becker', 89],
  ['bukayo saka', 89],
  ['florian wirtz', 89],
  ['vitinha', 89],
  ['federico valverde', 88],
  ['william saliba', 88],
  ['raphinha', 88],
  ['cole palmer', 88],
  ['jamal musiala', 88],
  ['declan rice', 88],
  ['lautaro martinez', 88],
  ['lautaro martínez', 88],
  ['joshua kimmich', 88],
  ['achraf hakimi', 88],
  ['bruno fernandes', 88],
  ['gianluigi donnarumma', 88],
  ['jan oblak', 88],
  ['martin odegaard', 88],
  ['martin ødegaard', 88],
  ['michael olise', 87],
  ['khvicha kvaratskhelia', 87],
  ['gabriel', 87],
  ['gabriel magalhaes', 87],
  ['julian alvarez', 87],
  ['julián álvarez', 87],
  ['alexander isak', 87],
  ['phil foden', 87],
  ['philip foden', 87],
  ['ruben dias', 87],
  ['rúben dias', 87],
  ['kevin de bruyne', 87],
  ['lionel messi', 87],
  ['alessandro bastoni', 87],
  ['nicolo barella', 87],
  ['nicolò barella', 87],
  ['robert lewandowski', 87],
  ['viktor gyokeres', 87],
  ['viktor gyökeres', 87],
  ['david raya', 87],
  ['gregor kobel', 87],
  ['marc-andre ter stegen', 87],
  ['marc-andré ter stegen', 87],
  ['alexis mac allister', 87],
  ['moises caicedo', 87],
  ['moisés caicedo', 87],
  ['nuno mendes', 86],
  ['joao neves', 86],
  ['joão neves', 86],
  ['pau cubarsi', 85],
  ['pau cubarsí', 85],
  ['desire doue', 85],
  ['désiré doué', 85],
  ['ryan gravenberch', 86],
  ['tijjani reijnders', 86],
  ['nico williams', 86],
  ['rodrygo', 86],
  ['trent alexander-arnold', 86],
  ['josko gvardiol', 86],
  ['joško gvardiol', 86],
  ['cristiano ronaldo', 85],
]);

export function normalizeNameKey(name = '') {
  return String(name || '').trim().toLowerCase();
}

/**
 * Calibrates any legacy/inflated starting rating into realistic EA FC 27 bounds (60..91).
 */
export function calibrateFc27StartingRating(rawRating, playerName = '') {
  const key = normalizeNameKey(playerName);
  if (FC27_RATING_OVERRIDES.has(key)) {
    return FC27_RATING_OVERRIDES.get(key);
  }
  const n = Number(rawRating);
  if (!Number.isFinite(n)) return 75;
  if (n >= 94) return 90;
  if (n === 93) return 89;
  if (n === 92) return 89;
  if (n === 91) return 88;
  if (n === 90) return 88;
  if (n === 89) return 87;
  if (n === 88) return 86;
  if (n === 87) return 86;
  if (n === 86) return 85;
  if (n === 85) return 84;
  return Math.max(58, Math.min(FC27_PEAK_START_OVR, Math.round(n)));
}

/**
 * Deterministic player age helper (17..35) when age isn't explicitly set.
 */
export function resolvePlayerAge(player = {}, yearOffset = 0) {
  const baseAge = Number(player?.baseAge ?? player?.age);
  if (Number.isFinite(baseAge) && baseAge >= 15 && baseAge <= 44) {
    return Math.min(44, Math.round(baseAge + yearOffset));
  }
  const seedStr = String(player?.id || player?.name || 'player');
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i += 1) {
    h = Math.imul(h ^ seedStr.charCodeAt(i), 16777619);
  }
  const derived = 19 + ((h >>> 0) % 13); // 19..31
  return Math.min(44, derived + yearOffset);
}

/**
 * Computes asymptotic resistance factor for OVR gains above 86.
 * Guarantees 99 OVR is virtually impossible for normal players and requires
 * multi-season generational GOAT dominance.
 */
export function computeEliteCeilingResistance(currentOvrFloat = 75, { ballonDorWins = 0, historicSeason = false } = {}) {
  if (currentOvrFloat < 84) return 1.0;
  if (currentOvrFloat < 87) return 0.72;
  if (currentOvrFloat < 89) return 0.48;
  if (currentOvrFloat < 91) return 0.28;
  if (currentOvrFloat < 93) return 0.14;
  if (currentOvrFloat < 95) return 0.06;
  // 95+ requires Ballon d'Or pedigree; 97–99 requires historic multi-season GOAT achievements
  if (currentOvrFloat < 97) {
    return ballonDorWins >= 1 || historicSeason ? 0.035 : 0.008;
  }
  if (currentOvrFloat < 98.5) {
    return ballonDorWins >= 2 && historicSeason ? 0.02 : 0.002;
  }
  return ballonDorWins >= 3 && historicSeason ? 0.012 : 0;
}

/**
 * Open-Football age progression curve (returns baseline annual growth rate before resistance/tier).
 * Positive values indicate growth capacity, negative values indicate physical/aging decline.
 */
export function getAgeCurveFactor(age = 24) {
  const a = Number(age) || 24;
  if (a <= 18) return 1.35;
  if (a <= 20) return 1.18;
  if (a <= 22) return 0.92;
  if (a <= 24) return 0.62;
  if (a <= 27) return 0.24; // Prime plateau — very slow fine-tuning
  if (a <= 29) return 0.02;
  if (a <= 31) return -0.32;
  if (a <= 33) return -0.82;
  if (a <= 35) return -1.35;
  return -1.85;
}

/**
 * Ensures the progression registry exists on `league` and returns a player's progression entry.
 */
export function ensurePlayerProgressionRecord(league, player, { tier = 1 } = {}) {
  if (!league || !player?.id) return null;
  league.playerProgression ??= {};
  const pid = player.id;
  if (!league.playerProgression[pid]) {
    const startRating = Math.min(91, Math.max(55, Number(player.baseRating ?? player.rating) || 75));
    const age = resolvePlayerAge(player, 0);
    const defaultPot = Math.min(
      95,
      Math.max(startRating, startRating + (age <= 20 ? 8 : age <= 23 ? 5 : age <= 26 ? 2 : 0)),
    );
    league.playerProgression[pid] = {
      playerId: pid,
      baseRating: startRating,
      seasonStartRating: startRating,
      currentAbilityFloat: startRating,
      potential: Math.min(96, Math.max(startRating, Number(player.potential) || defaultPot)),
      tier: Number(player.tier || tier || 1),
      seasonalDelta: 0,
      careerDelta: 0,
      peakRating: startRating,
      matchesLogged: 0,
      ballonDorWins: 0,
      lastUpdatedSeason: league.season || '2026/27',
    };
  }
  return league.playerProgression[pid];
}

/**
 * Logs a single played match into the Open-Football fractional progression system.
 * Designed so a single match only moves ability by ~0.005 to ~0.045 points
 * (so a 58-match season yields realistic +0 to +2 OVR max for most players, NEVER +1 per goal!).
 */
export function recordMatchProgressionStep(
  league,
  player,
  {
    matchRating = 6.6,
    minutesPlayed = 90,
    goals = 0,
    assists = 0,
    cleanSheet = false,
    motm = false,
    tier = 1,
    yearOffset = 0,
  } = {},
) {
  if (!league || !player?.id) return null;
  const rec = ensurePlayerProgressionRecord(league, player, { tier });
  if (!rec) return null;

  const effectiveTier = Number(tier || rec.tier || player.tier || 1);
  rec.tier = effectiveTier;
  const tierMult = TIER_GROWTH_MULTIPLIER[effectiveTier] ?? 1.0;
  const age = resolvePlayerAge(player, yearOffset);
  const ageCurve = getAgeCurveFactor(age);
  const minsFactor = Math.max(0.15, Math.min(1.0, (Number(minutesPlayed) || 90) / 90));

  // Performance index centered around 6.75 average match rating
  const perfScore = ((Number(matchRating) || 6.6) - 6.72) * 0.55
    + Math.min(3, Number(goals) || 0) * 0.085
    + Math.min(3, Number(assists) || 0) * 0.06
    + (cleanSheet ? 0.06 : 0)
    + (motm ? 0.11 : 0);

  let rawStep = 0;
  if (ageCurve >= 0) {
    // Development / Prime window
    const potHeadroom = Math.max(0.15, (rec.potential - rec.currentAbilityFloat) / 10);
    const baseTraining = ageCurve * 0.014 * Math.min(1.25, potHeadroom);
    const matchImpact = perfScore * (age <= 23 ? 0.022 : 0.012);
    rawStep = (baseTraining + matchImpact) * minsFactor * tierMult;
    // Cap per-match growth so one hat-trick NEVER gives +1 OVR instantly
    rawStep = Math.max(-0.028, Math.min(0.048, rawStep));
  } else {
    // Aging phase (30+): great form slows decline, poor form accelerates it gently
    const baseDecay = ageCurve * 0.015;
    const formMitigation = Math.max(-0.018, Math.min(0.018, perfScore * 0.012));
    rawStep = (baseDecay + formMitigation) * minsFactor;
  }

  // Apply asymptotic ceiling resistance on positive gains
  if (rawStep > 0) {
    const historicSeason = (Number(matchRating) || 6.6) >= 8.2 && ((Number(goals) || 0) + (Number(assists) || 0) >= 2);
    const resistance = computeEliteCeilingResistance(rec.currentAbilityFloat, {
      ballonDorWins: rec.ballonDorWins || 0,
      historicSeason,
    });
    rawStep *= resistance;
    // Hard ceiling above potential unless generational Ballon d'Or form
    if (rec.currentAbilityFloat >= rec.potential && rec.ballonDorWins < 1) {
      rawStep *= 0.15;
    }
  }

  const maxAllowed = rec.ballonDorWins >= 3 ? 99 : rec.ballonDorWins >= 2 ? 97 : rec.ballonDorWins >= 1 ? 95 : 94;
  const nextAbility = Math.max(52, Math.min(maxAllowed, rec.currentAbilityFloat + rawStep));
  rec.currentAbilityFloat = Number(nextAbility.toFixed(4));
  rec.matchesLogged = (rec.matchesLogged || 0) + 1;

  const roundedNow = Math.round(rec.currentAbilityFloat);
  rec.seasonalDelta = Number((rec.currentAbilityFloat - (rec.seasonStartRating ?? rec.baseRating)).toFixed(2));
  rec.careerDelta = Number((rec.currentAbilityFloat - rec.baseRating).toFixed(2));
  rec.peakRating = Math.max(rec.peakRating || rec.baseRating, roundedNow);

  return rec;
}

/**
 * Computes effective current OVR for a player using Open-Football fractional progression.
 * Guarantees slow, realistic rating evolution (never runaway +6/+10 in one season).
 */
export function computeEffectiveOpenFootballRating(player, league = null, { yearOffset = 0, tier = 1 } = {}) {
  const baseRating = Math.max(52, Math.min(95, Number(player?.baseRating ?? player?.rating) || 75));
  const rec = league?.playerProgression?.[player?.id];
  if (rec && Number.isFinite(rec.currentAbilityFloat)) {
    return Math.max(52, Math.min(99, Math.round(rec.currentAbilityFloat)));
  }

  // Fallback deterministic slow curve when no per-match progression entries exist yet
  const matchStats = league?.playerStats?.[player?.id] || league?.playerMatchStats?.[player?.id] || null;
  const matches = Number(matchStats?.matches ?? matchStats?.appearances ?? 0);
  const avgRating = Number(matchStats?.averageRating || 6.8);
  const goals = Number(matchStats?.goals || 0);
  const assists = Number(matchStats?.assists || 0);
  const age = resolvePlayerAge(player, yearOffset);
  const effectiveTier = Number(player?.tier || tier || 1);
  const tierMult = TIER_GROWTH_MULTIPLIER[effectiveTier] ?? 1.0;

  if (matches === 0 && yearOffset === 0) {
    return baseRating;
  }

  const seasonFraction = Math.min(1.5, matches / 50 + yearOffset * 0.65);
  const ageCurve = getAgeCurveFactor(age);
  const pot = Math.min(95, Number(player?.potential) || baseRating + (age <= 22 ? 6 : 2));
  const perfBonus = matches > 0
    ? ((avgRating - 6.8) * 0.85 + Math.min(1.2, (goals + assists * 0.7) / Math.max(10, matches) * 0.9))
    : 0;

  let rawDelta = 0;
  if (ageCurve >= 0) {
    const headroom = Math.max(0.15, (pot - baseRating) / 8);
    rawDelta = (ageCurve * 0.95 * Math.min(1.25, headroom) + perfBonus * 0.45) * seasonFraction * tierMult;
    rawDelta = Math.max(-0.8, Math.min(2.4 * Math.max(1, yearOffset || 1), rawDelta));
    rawDelta *= computeEliteCeilingResistance(baseRating, { ballonDorWins: 0, historicSeason: avgRating >= 8.2 });
    // U23 wonderkids with high potential headroom (pot - base >= 4) earn organic +1 over a full season
    if (age <= 23 && yearOffset >= 1 && (pot - baseRating) >= 4 && baseRating < 91 && rawDelta < 0.65) {
      rawDelta = 0.7;
    }
  } else {
    rawDelta = (ageCurve * 0.9 + Math.min(0.4, perfBonus * 0.25)) * seasonFraction;
  }

  // Never jump straight to 99 from fallback calculation
  return Math.max(52, Math.min(94, Math.round(baseRating + rawDelta)));
}

/**
 * Off-season Open-Football aging, development consolidation, and seasonal delta reset.
 * Called once when rolling over to a new season.
 */
export function applyOffSeasonProgressionRollover(league, players = [], { ballonDorWinnerId = null } = {}) {
  if (!league) return { updatedCount: 0, risers: [], fallers: [] };
  league.playerProgression ??= {};
  const risers = [];
  const fallers = [];
  let updatedCount = 0;

  const allTargets = new Map();
  for (const p of players || []) {
    if (p?.id) allTargets.set(p.id, p);
  }
  for (const pk of league.draft?.picks || []) {
    if (pk?.playerId && !allTargets.has(pk.playerId)) {
      allTargets.set(pk.playerId, {
        id: pk.playerId,
        name: pk.playerName || 'Spieler',
        rating: pk.rating || 75,
        position: pk.position || 'CM',
        tier: 1,
      });
    }
  }
  for (const tierKey of ['tier2', 'tier3']) {
    const tierObj = league.lowerTiers?.[tierKey];
    if (!tierObj) continue;
    for (const club of tierObj.teams || []) {
      for (const p of club.roster || []) {
        if (p?.id) allTargets.set(p.id, { ...p, tier: tierObj.tier });
      }
    }
  }

  for (const [pid, player] of allTargets.entries()) {
    const tier = Number(player.tier || 1);
    const rec = ensurePlayerProgressionRecord(league, player, { tier });
    if (!rec) continue;

    if (ballonDorWinnerId && pid === ballonDorWinnerId) {
      rec.ballonDorWins = (rec.ballonDorWins || 0) + 1;
      // Generational Ballon d'Or prestige nudge (still subject to asymptotic ceiling!)
      const resistance = computeEliteCeilingResistance(rec.currentAbilityFloat, {
        ballonDorWins: rec.ballonDorWins,
        historicSeason: true,
      });
      rec.currentAbilityFloat = Number(
        Math.min(99, rec.currentAbilityFloat + Math.max(0.15, 0.85 * Math.max(0.12, resistance))).toFixed(4),
      );
    }

    // Age player by +1 year
    const prevAge = resolvePlayerAge(player, 0);
    const nextAge = Math.min(44, prevAge + 1);
    if (typeof player === 'object') {
      player.age = nextAge;
      player.baseAge = nextAge;
    }

    // Off-season natural training/aging tick for players with few or many games
    const ageCurve = getAgeCurveFactor(nextAge);
    const tierMult = TIER_GROWTH_MULTIPLIER[tier] ?? 1.0;
    let offSeasonTick = 0;
    if (ageCurve > 0.2 && rec.currentAbilityFloat < rec.potential) {
      const resistance = computeEliteCeilingResistance(rec.currentAbilityFloat, { ballonDorWins: rec.ballonDorWins || 0 });
      offSeasonTick = Math.min(0.65, ageCurve * 0.28 * tierMult * resistance);
    } else if (ageCurve < -0.2) {
      offSeasonTick = ageCurve * 0.45;
    }

    const maxCap = rec.ballonDorWins >= 3 ? 99 : rec.ballonDorWins >= 2 ? 97 : rec.ballonDorWins >= 1 ? 95 : 94;
    rec.currentAbilityFloat = Number(Math.max(52, Math.min(maxCap, rec.currentAbilityFloat + offSeasonTick)).toFixed(4));

    const prevRounded = Math.round(rec.seasonStartRating ?? rec.baseRating);
    const nextRounded = Math.round(rec.currentAbilityFloat);
    const delta = nextRounded - prevRounded;

    // Sync rounded rating back to draft picks & lower tier rosters
    const draftPick = (league.draft?.picks || []).find((pk) => pk.playerId === pid);
    if (draftPick) {
      draftPick.rating = nextRounded;
    }
    if (typeof player === 'object' && !player.isFrozenCsv) {
      player.rating = nextRounded;
    }

    if (delta > 0) risers.push({ playerId: pid, name: player.name, from: prevRounded, to: nextRounded, delta });
    if (delta < 0) fallers.push({ playerId: pid, name: player.name, from: prevRounded, to: nextRounded, delta });

    // Prepare new season baseline
    rec.seasonStartRating = rec.currentAbilityFloat;
    rec.seasonalDelta = 0;
    rec.careerDelta = Number((rec.currentAbilityFloat - rec.baseRating).toFixed(2));
    rec.peakRating = Math.max(rec.peakRating || nextRounded, nextRounded);
    updatedCount += 1;
  }

  return { updatedCount, risers, fallers };
}

/**
 * Calculates realistic transfer market value in € (integer) with lower-tier discount
 * and strong youth talent floor so young Tier 2/3 gems remain valuable investments.
 */
export function calculateTierAwareMarketValue(player = {}, { tier = 1 } = {}) {
  const ovr = Math.max(55, Math.min(99, Number(player?.rating) || 74));
  const age = resolvePlayerAge(player, 0);
  const potential = Math.max(ovr, Number(player?.potential) || (age <= 21 ? ovr + 8 : ovr + 2));
  const effectiveTier = Number(player?.tier || tier || 1);

  // Base curve matching realistic modern transfer fees (€1M .. €165M)
  let baseEur = 1_200_000;
  if (ovr >= 90) baseEur = 115_000_000 + (ovr - 90) * 20_000_000;
  else if (ovr >= 86) baseEur = 68_000_000 + (ovr - 86) * 11_500_000;
  else if (ovr >= 82) baseEur = 36_000_000 + (ovr - 82) * 8_000_000;
  else if (ovr >= 78) baseEur = 18_000_000 + (ovr - 78) * 4_500_000;
  else if (ovr >= 74) baseEur = 8_000_000 + (ovr - 74) * 2_500_000;
  else if (ovr >= 70) baseEur = 3_500_000 + (ovr - 70) * 1_100_000;
  else baseEur = Math.max(850_000, 1_100_000 + (ovr - 62) * 320_000);

  // Age multiplier
  let ageMult = 1.0;
  if (age <= 19) ageMult = 1.38;
  else if (age <= 21) ageMult = 1.28;
  else if (age <= 24) ageMult = 1.15;
  else if (age <= 27) ageMult = 1.0;
  else if (age <= 29) ageMult = 0.84;
  else if (age <= 31) ageMult = 0.64;
  else if (age <= 33) ageMult = 0.44;
  else ageMult = 0.28;

  // Potential upside premium for U23 players
  const upside = Math.max(0, potential - ovr);
  const upsideBonusEur = age <= 22 ? upside * (effectiveTier === 1 ? 2_200_000 : effectiveTier === 2 ? 1_450_000 : 1_050_000) : 0;

  // Lower-tier discount (cheaper overall, but youth retain stronger floor & value)
  const rawTierDiscount = TIER_PRICE_DISCOUNT[effectiveTier] ?? 1.0;
  const effectiveTierMult = age <= 21
    ? Math.min(0.88, rawTierDiscount + 0.18) // U21 gems in Tier 2/3 still command meaningful fees
    : rawTierDiscount;

  const computed = Math.round((baseEur * ageMult * effectiveTierMult + upsideBonusEur) / 100_000) * 100_000;
  // Minimum value floor for U21 lower-tier talents so they always have value
  const youthFloor = age <= 21 ? (effectiveTier === 2 ? 4_500_000 : effectiveTier === 3 ? 2_500_000 : 6_000_000) : 500_000;
  return Math.max(youthFloor, Math.min(220_000_000, computed));
}

/**
 * Sanitizes any existing persisted league state that suffered from the legacy 99 OVR bug.
 * Recalibrates absurdly inflated ratings (> 92 in Season 1) cleanly back to FC 27 realistic levels.
 */
export function sanitizeInflatedLeagueRatings(league, players = []) {
  if (!league) return false;
  if (league.fc27RatingsCalibrated === true) return false;

  const playerById = new Map((players || []).map((p) => [p.id, p]));
  let fixedAny = false;

  for (const pk of league.draft?.picks || []) {
    const raw = Number(pk.rating) || 75;
    const poolPlayer = playerById.get(pk.playerId);
    const calibrated = poolPlayer
      ? calibrateFc27StartingRating(poolPlayer.baseRating ?? poolPlayer.rating ?? raw, poolPlayer.name || pk.playerName)
      : calibrateFc27StartingRating(raw, pk.playerName);
    if (raw > 91 || raw !== calibrated) {
      pk.rating = calibrated;
      fixedAny = true;
    }
  }

  // Clamp legacy runaway matchBoost in playerMatchStats
  if (league.playerMatchStats && typeof league.playerMatchStats === 'object') {
    for (const stat of Object.values(league.playerMatchStats)) {
      if (stat && Number(stat.matchBoost) > 1) {
        stat.matchBoost = Math.min(1, Number(stat.matchBoost));
        fixedAny = true;
      }
    }
  }

  league.fc27RatingsCalibrated = true;
  return fixedAny;
}
