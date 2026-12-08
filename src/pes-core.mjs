import {
  getFormationSlots,
  getTeamRoster,
  getTeamSquad,
  resolveTeamShirtNumbers,
  SQUAD_SLOTS,
  TACTICAL_PRESETS,
} from './squad-core.mjs';

export const PES_HEXAGON_AXES = [
  { key: 'SHO', label: 'SCH', fullLabel: 'Schuss (SHO)' },
  { key: 'DRI', label: 'DRI', fullLabel: 'Dribbling (DRI)' },
  { key: 'PAS', label: 'PAS', fullLabel: 'Passen (PAS)' },
  { key: 'PAC', label: 'TEM', fullLabel: 'Tempo (PAC)' },
  { key: 'PHY', label: 'PHY', fullLabel: 'Physis (PHY)' },
  { key: 'DEF', label: 'DEF', fullLabel: 'Defensive (DEF)' },
];

export const PES_ATTRIBUTE_GROUPS = [
  {
    id: 'attack',
    title: 'Angriff & Abschluss',
    stats: [
      { key: 'offensiveAwareness', label: 'Offensivbewusstsein' },
      { key: 'finishing', label: 'Abschluss' },
      { key: 'kickingPower', label: 'Schusskraft' },
      { key: 'placeKicking', label: 'Standards' },
      { key: 'curl', label: 'Effet' },
    ],
  },
  {
    id: 'technique',
    title: 'Dribbling & Passspiel',
    stats: [
      { key: 'ballControl', label: 'Ballkontrolle' },
      { key: 'dribbling', label: 'Dribbling' },
      { key: 'tightPossession', label: 'Enge Ballführung' },
      { key: 'lowPass', label: 'Flachpass' },
      { key: 'loftedPass', label: 'Hoher Pass' },
    ],
  },
  {
    id: 'athletics',
    title: 'Athletik & Physis',
    stats: [
      { key: 'speed', label: 'Geschwindigkeit' },
      { key: 'acceleration', label: 'Antritt' },
      { key: 'stamina', label: 'Ausdauer' },
      { key: 'balance', label: 'Balance' },
      { key: 'physicalContact', label: 'Körperkontakt' },
      { key: 'jump', label: 'Sprungkraft' },
      { key: 'heading', label: 'Kopfball' },
    ],
  },
  {
    id: 'defense',
    title: 'Defensive & Torwart',
    stats: [
      { key: 'defensiveAwareness', label: 'Defensivbewusstsein' },
      { key: 'ballWinning', label: 'Balleroberung' },
      { key: 'aggression', label: 'Aggressivität' },
      { key: 'gkAwareness', label: 'TW-Bewusstsein' },
      { key: 'gkReflexes', label: 'TW-Reflexe' },
    ],
  },
];

function clampPesStat(value) {
  return Math.max(40, Math.min(99, Math.round(Number(value) || 40)));
}

function clampFifaStat(value) {
  return Math.max(1, Math.min(99, Math.round(Number(value) || 50)));
}

function hashString(input = '') {
  let hash = 2166136261;
  const text = String(input);
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function hashOffset(seed, salt, span = 4) {
  const mixed = hashString(`${seed}:${salt}`);
  return (mixed % (span * 2 + 1)) - span;
}

export function getPesStatTier(value) {
  const num = clampPesStat(value);
  if (num >= 90) return 'tier-90';
  if (num >= 80) return 'tier-80';
  if (num >= 70) return 'tier-70';
  return 'tier-60';
}

export function classifyPositionRole(position = '') {
  const raw = String(position || 'CM').toUpperCase();
  const primary = raw.split(/[,/]/)[0].trim();
  if (primary === 'GK' || primary === 'TW') return 'GK';
  if (['CB', 'IV', 'DC', 'SW'].includes(primary)) return 'CB';
  if (['LB', 'RB', 'LWB', 'RWB', 'LV', 'RV', 'DL', 'DR', 'WBL', 'WBR'].includes(primary)) return 'FB';
  if (['DM', 'CDM', 'ZDM', 'DMC'].includes(primary)) return 'DM';
  if (['AM', 'CAM', 'ZOM', 'AMC'].includes(primary)) return 'AM';
  if (['LW', 'RW', 'LM', 'RM', 'LA', 'RA', 'AML', 'AMR', 'ML', 'MR'].includes(primary)) return 'WG';
  if (['ST', 'CF', 'SS', 'MS', 'STC', 'FW'].includes(primary)) return 'ST';
  return 'CM';
}

const ROLE_PLAYING_STYLES = {
  GK: ['Offensiv-Torwart', 'Defensiv-Torwart'],
  CB: ['Spielaufbau', 'Zerstörer', 'Zusätzlicher Angreifer'],
  FB: ['Offensiver Außenverteidiger', 'Defensiver Außenverteidiger', 'Außenbahn-Spezialist'],
  DM: ['Anker', 'Zerstörer', 'Orchestrator'],
  CM: ['Box-to-Box', 'Orchestrator', 'Lückenläufer'],
  AM: ['Kreativer Spielmacher', 'Lückenläufer', 'Klassische Nr. 10'],
  WG: ['Flügelflitzer', 'Schlitzohr', 'Kreativer Spielmacher'],
  ST: ['Knipser', 'Zielspieler', 'Täuscher'],
};

const ROLE_WEIGHTS = {
  GK: {
    SHO: -28, DRI: -22, PAS: -12, PAC: -16, PHY: -4, DEF: 6,
    offensiveAwareness: -28, finishing: -34, kickingPower: -4, placeKicking: -24, curl: -28,
    ballControl: -20, dribbling: -26, tightPossession: -22, lowPass: -10, loftedPass: -6,
    speed: -18, acceleration: -14, stamina: -16, balance: -8, physicalContact: -2, jump: 4, heading: -24,
    defensiveAwareness: -12, ballWinning: -18, aggression: -10, gkAwareness: 8, gkReflexes: 9,
  },
  CB: {
    SHO: -18, DRI: -12, PAS: -6, PAC: -5, PHY: 6, DEF: 8,
    offensiveAwareness: -16, finishing: -22, kickingPower: -4, placeKicking: -18, curl: -18,
    ballControl: -8, dribbling: -14, tightPossession: -10, lowPass: -4, loftedPass: -4,
    speed: -4, acceleration: -6, stamina: 1, balance: -4, physicalContact: 8, jump: 7, heading: 7,
    defensiveAwareness: 8, ballWinning: 8, aggression: 7, gkAwareness: -40, gkReflexes: -40,
  },
  FB: {
    SHO: -10, DRI: -1, PAS: 1, PAC: 6, PHY: -1, DEF: 2,
    offensiveAwareness: -4, finishing: -14, kickingPower: -2, placeKicking: -6, curl: 1,
    ballControl: 0, dribbling: 1, tightPossession: -1, lowPass: 1, loftedPass: 3,
    speed: 6, acceleration: 6, stamina: 6, balance: 2, physicalContact: -2, jump: -1, heading: -4,
    defensiveAwareness: 2, ballWinning: 3, aggression: 2, gkAwareness: -40, gkReflexes: -40,
  },
  DM: {
    SHO: -8, DRI: -3, PAS: 3, PAC: -3, PHY: 4, DEF: 5,
    offensiveAwareness: -6, finishing: -12, kickingPower: 2, placeKicking: -4, curl: -4,
    ballControl: 1, dribbling: -3, tightPossession: 1, lowPass: 5, loftedPass: 4,
    speed: -3, acceleration: -3, stamina: 6, balance: 0, physicalContact: 4, jump: 1, heading: 1,
    defensiveAwareness: 6, ballWinning: 6, aggression: 5, gkAwareness: -40, gkReflexes: -40,
  },
  CM: {
    SHO: -2, DRI: 2, PAS: 5, PAC: -1, PHY: 0, DEF: -2,
    offensiveAwareness: 1, finishing: -4, kickingPower: 2, placeKicking: 1, curl: 1,
    ballControl: 4, dribbling: 2, tightPossession: 4, lowPass: 6, loftedPass: 5,
    speed: -1, acceleration: 0, stamina: 5, balance: 2, physicalContact: 0, jump: -2, heading: -4,
    defensiveAwareness: -1, ballWinning: -1, aggression: 0, gkAwareness: -40, gkReflexes: -40,
  },
  AM: {
    SHO: 2, DRI: 6, PAS: 6, PAC: 1, PHY: -6, DEF: -14,
    offensiveAwareness: 5, finishing: 2, kickingPower: 1, placeKicking: 5, curl: 5,
    ballControl: 7, dribbling: 6, tightPossession: 7, lowPass: 7, loftedPass: 5,
    speed: 1, acceleration: 3, stamina: 0, balance: 6, physicalContact: -7, jump: -6, heading: -10,
    defensiveAwareness: -14, ballWinning: -14, aggression: -10, gkAwareness: -40, gkReflexes: -40,
  },
  WG: {
    SHO: 2, DRI: 7, PAS: 1, PAC: 8, PHY: -6, DEF: -16,
    offensiveAwareness: 5, finishing: 3, kickingPower: 1, placeKicking: 1, curl: 5,
    ballControl: 6, dribbling: 8, tightPossession: 6, lowPass: 2, loftedPass: 2,
    speed: 8, acceleration: 9, stamina: 2, balance: 7, physicalContact: -7, jump: -4, heading: -8,
    defensiveAwareness: -16, ballWinning: -16, aggression: -12, gkAwareness: -40, gkReflexes: -40,
  },
  ST: {
    SHO: 7, DRI: 2, PAS: -4, PAC: 4, PHY: 3, DEF: -18,
    offensiveAwareness: 8, finishing: 8, kickingPower: 6, placeKicking: -2, curl: 2,
    ballControl: 3, dribbling: 2, tightPossession: 2, lowPass: -3, loftedPass: -6,
    speed: 4, acceleration: 5, stamina: 0, balance: 1, physicalContact: 4, jump: 4, heading: 5,
    defensiveAwareness: -18, ballWinning: -18, aggression: -6, gkAwareness: -40, gkReflexes: -40,
  },
};

export function resolveCurrentClubMap(league) {
  const clubByPlayerId = new Map();
  if (!league) return clubByPlayerId;
  const teamsById = new Map((league.teams ?? []).map((team) => [team.id, team]));
  for (const pick of league.draft?.picks ?? []) {
    const team = teamsById.get(pick.teamId);
    clubByPlayerId.set(pick.playerId, {
      teamId: pick.teamId,
      clubName: team?.name || pick.teamName || 'Liga-Verein',
      managerName: team?.managerName || pick.managerName || 'CPU',
      acquiredVia: `Draft Pick #${pick.number || 1}`,
    });
  }
  for (const transfer of league.transfers ?? []) {
    if (!transfer?.playerId || !transfer?.buyerTeamId) continue;
    const buyer = teamsById.get(transfer.buyerTeamId);
    clubByPlayerId.set(transfer.playerId, {
      teamId: transfer.buyerTeamId,
      clubName: buyer?.name || transfer.buyerTeamName || 'Neuer Verein',
      managerName: buyer?.managerName || 'Manager',
      acquiredVia: `Transfer (${Number(transfer.fee || 0).toLocaleString('de-DE')} Mio. €)`,
    });
  }
  return clubByPlayerId;
}

export function computeSeasonProgressContext(league) {
  if (!league) {
    return { yearOffset: 0, playedMatchesCount: 0, matchdaysCompleted: 0 };
  }
  const baseYear = 2026;
  const dateStr = String(league.currentDate || '2026-08-01');
  const parsedYear = Number(dateStr.slice(0, 4)) || baseYear;
  const parsedMonth = Number(dateStr.slice(5, 7)) || 8;
  const schedulePlayed = (league.schedule ?? []).filter((fixture) => fixture.played || fixture.status === 'completed').length;
  const historyPlayed = (league.matchHistory ?? []).length;
  const playedMatchesCount = Math.max(schedulePlayed, historyPlayed);
  const matchdaysCompleted = Math.floor(playedMatchesCount / 15);
  return {
    yearOffset: Math.max(0, parsedYear - baseYear - (parsedMonth < 7 ? 1 : 0)),
    playedMatchesCount,
    matchdaysCompleted,
  };
}

export function derivePesProfile(player, league = null, precomputedClubMap = null, precomputedContext = null) {
  if (!player) return null;
  const seed = player.id || player.name || 'player';
  const role = classifyPositionRole(player.position);
  const weights = ROLE_WEIGHTS[role] || ROLE_WEIGHTS.CM;
  const clubMap = precomputedClubMap || resolveCurrentClubMap(league);
  const progress = precomputedContext || computeSeasonProgressContext(league);

  const originClub = player.originClub || player.club || 'Freier Verein';
  const activeAssignment = clubMap.get(player.id);
  const currentClub = activeAssignment?.clubName || (league?.draft?.picks?.length ? 'Freier Spieler (Pool)' : originClub);
  const currentTeamId = activeAssignment?.teamId || '';
  const acquiredVia = activeAssignment?.acquiredVia || (player.isGeneratedTalent ? 'Jugendakademie / Wunderkind' : 'Stammverein (Datenbank)');

  const baseAge = Number(player.baseAge ?? player.age) || (20 + (hashString(`${seed}:age`) % 13));
  const currentAge = Math.min(42, baseAge + progress.yearOffset);

  const sourceRating = clampPesStat(player.baseRating ?? player.rating ?? 78);
  const baseRating = player.allTimeRatingUnlocked === true && sourceRating >= 99 ? 99 : Math.min(98, sourceRating);
  const rawPotential = Math.min(98, clampPesStat(player.potential ?? Math.max(baseRating, baseRating + (baseAge <= 23 ? 6 : baseAge <= 26 ? 3 : 1))));

  // Check recorded match performance stats & attribute upgrades
  const matchStatEntry = league?.playerMatchStats?.[player.id] || null;
  const seasonGoals = Number(matchStatEntry?.goals || 0);
  const seasonAssists = Number(matchStatEntry?.assists || 0);
  const seasonApps = Number(matchStatEntry?.appearances || 0);
  const motmCount = Number(matchStatEntry?.motmCount || 0);
  const matchXp = Math.max(0, Number(matchStatEntry?.matchXp || 0));
  const matchBoost = Math.min(1, Math.floor(matchXp / 85));

  let ratingDelta = 0;
  const hasPlayedMostOfSeason = seasonApps >= 24;
  if (baseRating < 98 && rawPotential > baseRating && hasPlayedMostOfSeason) {
    const developmentThreshold = currentAge <= 21 ? 80 : currentAge <= 23 ? 110 : currentAge <= 25 ? 140 : Infinity;
    if (matchXp >= developmentThreshold) ratingDelta = 1;
  }

  const effectiveRating = Math.min(98, clampPesStat(baseRating + ratingDelta));
  const pesId = Number(player.pesId || player.sourcePlayerId) || (100000 + (hashString(seed) % 899999));
  const fifaId = Number(player.fifaId) || (180000 + (hashString(`fifa:${seed}`) % 89999));
  const foot = player.importedFoot || player.foot || (hashString(`${seed}:foot`) % 4 === 0 ? 'Links' : 'Rechts');
  const styleOptions = ROLE_PLAYING_STYLES[role] || ROLE_PLAYING_STYLES.CM;
  const playingStyle = player.importedPlayingStyle || styleOptions[hashString(`${seed}:style`) % styleOptions.length];

  const existingAttrs = player.importedAttributes || {};
  const computeAttr = (key, span = 3) => {
    if (Number.isFinite(Number(existingAttrs[key])) && Number(existingAttrs[key]) >= 40) {
      return clampPesStat(Number(existingAttrs[key]) + ratingDelta);
    }
    const baseOffset = weights[key] ?? 0;
    const ageSpeedMod = (key === 'speed' || key === 'acceleration' || key === 'stamina') && currentAge >= 32
      ? -(currentAge - 31)
      : 0;
    return clampPesStat(effectiveRating + baseOffset + ageSpeedMod + hashOffset(seed, key, span));
  };

  const attributes = {
    offensiveAwareness: computeAttr('offensiveAwareness'),
    finishing: computeAttr('finishing'),
    kickingPower: computeAttr('kickingPower'),
    placeKicking: computeAttr('placeKicking', 5),
    curl: computeAttr('curl', 4),
    ballControl: computeAttr('ballControl'),
    dribbling: computeAttr('dribbling'),
    tightPossession: computeAttr('tightPossession'),
    lowPass: computeAttr('lowPass'),
    loftedPass: computeAttr('loftedPass'),
    speed: computeAttr('speed'),
    acceleration: computeAttr('acceleration'),
    stamina: computeAttr('stamina'),
    balance: computeAttr('balance'),
    physicalContact: computeAttr('physicalContact'),
    jump: computeAttr('jump', 4),
    heading: computeAttr('heading', 4),
    defensiveAwareness: computeAttr('defensiveAwareness'),
    ballWinning: computeAttr('ballWinning'),
    aggression: computeAttr('aggression', 4),
    gkAwareness: role === 'GK' ? computeAttr('gkAwareness', 2) : 40,
    gkReflexes: role === 'GK' ? computeAttr('gkReflexes', 2) : 40,
  };

  const existingHex = player.importedHexagon || {};
  const hexagon = {
    SHO: Number.isFinite(Number(existingHex.SHO))
      ? clampPesStat(Number(existingHex.SHO) + ratingDelta)
      : clampPesStat(Math.round(attributes.finishing * 0.45 + attributes.kickingPower * 0.3 + attributes.offensiveAwareness * 0.25)),
    DRI: Number.isFinite(Number(existingHex.DRI))
      ? clampPesStat(Number(existingHex.DRI) + ratingDelta)
      : clampPesStat(Math.round(attributes.dribbling * 0.45 + attributes.ballControl * 0.3 + attributes.tightPossession * 0.25)),
    PAS: Number.isFinite(Number(existingHex.PAS))
      ? clampPesStat(Number(existingHex.PAS) + ratingDelta)
      : clampPesStat(Math.round(attributes.lowPass * 0.52 + attributes.loftedPass * 0.33 + attributes.curl * 0.15)),
    PAC: Number.isFinite(Number(existingHex.PAC))
      ? clampPesStat(Number(existingHex.PAC) + ratingDelta)
      : clampPesStat(Math.round(attributes.speed * 0.52 + attributes.acceleration * 0.48)),
    PHY: Number.isFinite(Number(existingHex.PHY))
      ? clampPesStat(Number(existingHex.PHY) + ratingDelta)
      : clampPesStat(Math.round(attributes.physicalContact * 0.45 + attributes.stamina * 0.35 + attributes.jump * 0.2)),
    DEF: Number.isFinite(Number(existingHex.DEF))
      ? clampPesStat(Number(existingHex.DEF) + ratingDelta)
      : (role === 'GK'
        ? clampPesStat(Math.round(attributes.gkAwareness * 0.5 + attributes.gkReflexes * 0.5))
        : clampPesStat(Math.round(attributes.defensiveAwareness * 0.48 + attributes.ballWinning * 0.37 + attributes.aggression * 0.15))),
  };

  const skillMoves = role === 'GK'
    ? 1
    : Math.max(2, Math.min(5, Math.round((hexagon.DRI - 52) / 10) + 1));
  const weakFoot = Math.max(2, Math.min(5, 3 + (hashString(`${seed}:wf`) % 3) - (role === 'GK' ? 1 : 0)));
  const savedShirt = currentTeamId ? league?.squads?.[currentTeamId]?.shirtNumbers?.[player.id] : null;
  const shirtNumber = Number(savedShirt || player.shirtNumber) || (1 + (hashString(`${seed}:shirt`) % 29));

  return {
    ...player,
    pesId,
    fifaId,
    originClub,
    currentClub,
    currentTeamId,
    acquiredVia,
    baseAge,
    age: currentAge,
    baseRating,
    rating: effectiveRating,
    ratingDelta,
    matchBoost,
    seasonGoals,
    seasonAssists,
    seasonApps,
    motmCount,
    potential: Math.max(effectiveRating, rawPotential),
    foot,
    skillMoves,
    weakFoot,
    shirtNumber,
    playingStyle,
    role,
    hexagon,
    attributes,
  };
}

export function syncPlayersWithLeague(players = [], league = null) {
  const clubMap = resolveCurrentClubMap(league);
  const progress = computeSeasonProgressContext(league);
  return (players ?? []).map((player) => derivePesProfile(player, league, clubMap, progress));
}


export function calculateTeamPesStrength(teamId, league, players = []) {
  const team = league?.teams?.find((entry) => entry.id === teamId) || { id: teamId, name: 'Team', managerName: 'CPU' };
  const rawRoster = getTeamRoster(league, teamId, players);
  const clubMap = resolveCurrentClubMap(league);
  const progress = computeSeasonProgressContext(league);
  const shirtMap = resolveTeamShirtNumbers(league, teamId, rawRoster);
  const enrichedRoster = rawRoster.map((player) => {
    const profile = derivePesProfile(player, league, clubMap, progress);
    return {
      ...profile,
      shirtNumber: shirtMap[player.id] || profile.shirtNumber,
    };
  });

  const squad = getTeamSquad(league, teamId);
  const formationSlots = getFormationSlots(squad.formation || '4-3-3');
  const tacticalPresetObj = TACTICAL_PRESETS.find((p) => p.id === (squad.tacticalPreset || 'gegenpressing')) || TACTICAL_PRESETS[0];

  if (!enrichedRoster.length) {
    return {
      teamId: team.id,
      teamName: team.name,
      managerName: team.managerName || 'CPU',
      formation: squad.formation || '4-3-3',
      tacticalPreset: tacticalPresetObj,
      overall: 76,
      attack: 76,
      midfield: 76,
      defense: 76,
      teamSpirit: 78,
      avgAge: 25.0,
      rosterCount: 0,
      starPlayers: [],
      lineup: formationSlots.map((slot) => ({ slot, player: null })),
      benchPlayers: [],
      shirtNumbers: {},
    };
  }

  const playersById = new Map(enrichedRoster.map((player) => [player.id, player]));
  const usedIds = new Set();

  const lineup = formationSlots.map((slot) => {
    const assignedId = squad.starters?.[slot.id];
    if (assignedId && playersById.has(assignedId) && !usedIds.has(assignedId)) {
      usedIds.add(assignedId);
      return { slot, player: playersById.get(assignedId) };
    }
    return { slot, player: null };
  });

  const targetRoleForSlot = (slotId) => {
    if (slotId === 'GK') return ['GK'];
    if (slotId.startsWith('CB') || slotId === 'LCB' || slotId === 'RCB') return ['CB', 'DM', 'FB'];
    if (slotId === 'LB' || slotId === 'RB') return ['FB', 'CB', 'DM', 'WG'];
    if (slotId.startsWith('CM') || slotId === 'LCM' || slotId === 'RCM' || slotId === 'DM') return ['CM', 'DM', 'AM'];
    if (slotId === 'LW' || slotId === 'RW') return ['WG', 'AM', 'ST'];
    return ['ST', 'WG', 'AM'];
  };

  for (const entry of lineup) {
    if (entry.player) continue;
    const preferredRoles = targetRoleForSlot(entry.slot.id);
    const candidates = enrichedRoster
      .filter((player) => !usedIds.has(player.id))
      .sort((a, b) => {
        const aRoleIdx = preferredRoles.indexOf(a.role);
        const bRoleIdx = preferredRoles.indexOf(b.role);
        const aBonus = aRoleIdx >= 0 ? (10 - aRoleIdx * 3) : 0;
        const bBonus = bRoleIdx >= 0 ? (10 - bRoleIdx * 3) : 0;
        return (b.rating + bBonus) - (a.rating + aBonus);
      });
    if (candidates[0]) {
      entry.player = candidates[0];
      usedIds.add(candidates[0].id);
    }
  }

  const activeStarters = lineup.map((entry) => entry.player).filter(Boolean);
  const benchPlayers = enrichedRoster.filter((player) => !usedIds.has(player.id));
  const sample = activeStarters.length >= 7 ? activeStarters : enrichedRoster.slice(0, 11);

  const attackers = sample.filter((player) => ['ST', 'WG', 'AM'].includes(player.role));
  const midfielders = sample.filter((player) => ['CM', 'DM', 'AM'].includes(player.role));
  const defenders = sample.filter((player) => ['CB', 'FB', 'GK'].includes(player.role));

  const avgRating = (list, fallback) => (list.length
    ? Math.round(list.reduce((sum, player) => sum + (Number(player.rating) || 78), 0) / list.length)
    : fallback);

  const overall = avgRating(sample, 78);
  const attack = avgRating(attackers, overall);
  const midfield = avgRating(midfielders, overall);
  const defense = avgRating(defenders, overall);
  const avgAge = Number((enrichedRoster.reduce((sum, p) => sum + (Number(p.age) || 25), 0) / enrichedRoster.length).toFixed(1));

  const assignedStarterCount = Object.values(squad.starters ?? {}).filter(Boolean).length;
  const teamSpirit = Math.min(99, Math.max(76, 82 + Math.round(assignedStarterCount * 1.1) + Math.min(5, progress.matchdaysCompleted)));

  const starPlayers = [...enrichedRoster]
    .sort((a, b) => b.rating - a.rating || b.hexagon.SHO - a.hexagon.SHO)
    .slice(0, 3);

  return {
    teamId: team.id,
    teamName: team.name,
    managerName: team.managerName || 'CPU',
    formation: squad.formation || '4-3-3',
    tacticalPreset: tacticalPresetObj,
    overall,
    attack,
    midfield,
    defense,
    teamSpirit,
    avgAge,
    rosterCount: enrichedRoster.length,
    starPlayers,
    lineup,
    benchPlayers,
    shirtNumbers: shirtMap,
  };
}
