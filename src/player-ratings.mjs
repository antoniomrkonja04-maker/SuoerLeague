function normalizeIdentity(value = '') {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function ratingFor(player, fallback = 75) {
  const value = Number(player?.rating ?? fallback);
  return Number.isFinite(value) ? Math.max(45, Math.min(98, Math.round(value))) : fallback;
}

function capPlayerOvr(player, preserve99 = Boolean(player?.allTimeRatingUnlocked)) {
  if (!player || typeof player !== 'object' || preserve99) return { player, changed: false };
  const next = { ...player };
  let changed = false;
  for (const key of ['rating', 'baseRating']) {
    const value = Number(next[key]);
    if (Number.isFinite(value) && value > 98) {
      next[key] = 98;
      changed = true;
    }
  }
  return { player: changed ? next : player, changed };
}

/** Clamp old accidental 99 OVR values while preserving explicitly unlocked GOATs. */
export function capUnqualifiedOverallRatings(state) {
  const source = state && typeof state === 'object' ? state : { players: [], league: null, log: [] };
  let changedCount = 0;
  const players = (Array.isArray(source.players) ? source.players : []).map((player) => {
    const capped = capPlayerOvr(player);
    if (capped.changed) changedCount += 1;
    return capped.player;
  });
  const playerById = new Map(players.filter((player) => player?.id).map((player) => [String(player.id), player]));
  let league = source.league;
  if (league && typeof league === 'object') {
    const nextLeague = { ...league };
    let leagueChanged = false;
    if (Array.isArray(league.draft?.picks)) {
      let picksChanged = false;
      const picks = league.draft.picks.map((pick) => {
        const player = playerById.get(String(pick?.playerId || ''));
        const capped = capPlayerOvr(pick, Boolean(pick?.allTimeRatingUnlocked || player?.allTimeRatingUnlocked));
        if (!capped.changed) return pick;
        picksChanged = true;
        changedCount += 1;
        return capped.player;
      });
      if (picksChanged) {
        nextLeague.draft = { ...league.draft, picks };
        leagueChanged = true;
      }
    }
    if (league.playerStats && typeof league.playerStats === 'object') {
      let statsChanged = false;
      const playerStats = { ...league.playerStats };
      for (const [playerId, stat] of Object.entries(playerStats)) {
        const capped = capPlayerOvr(stat, Boolean(stat?.allTimeRatingUnlocked || playerById.get(String(playerId))?.allTimeRatingUnlocked));
        if (!capped.changed) continue;
        playerStats[playerId] = capped.player;
        statsChanged = true;
        changedCount += 1;
      }
      if (statsChanged) {
        nextLeague.playerStats = playerStats;
        leagueChanged = true;
      }
    }
    if (league.lowerTiers?.tiers) {
      let tiersChanged = false;
      const tiers = { ...league.lowerTiers.tiers };
      for (const [tierId, tier] of Object.entries(tiers)) {
        let rostersChanged = false;
        const rosters = { ...(tier?.rosters ?? {}) };
        for (const [teamId, roster] of Object.entries(rosters)) {
          if (!Array.isArray(roster)) continue;
          let teamChanged = false;
          const cappedRoster = roster.map((player) => {
            const capped = capPlayerOvr(player);
            if (capped.changed) {
              changedCount += 1;
              teamChanged = true;
            }
            return capped.player;
          });
          if (teamChanged) {
            rosters[teamId] = cappedRoster;
            rostersChanged = true;
          }
        }
        if (rostersChanged) {
          tiers[tierId] = { ...tier, rosters };
          tiersChanged = true;
        }
      }
      if (tiersChanged) {
        nextLeague.lowerTiers = { ...league.lowerTiers, tiers };
        leagueChanged = true;
      }
    }
    if (leagueChanged) league = nextLeague;
  }

  if (!changedCount) return { state: source, changedCount: 0 };
  return { state: { ...source, players, league }, changedCount };
}

function chooseOfficialMatch(player, officialByName, officialByNameClub) {
  const nameKey = normalizeIdentity(player?.name);
  if (!nameKey) return null;
  const clubKey = normalizeIdentity(player?.club || player?.originClub);
  const sameClub = officialByNameClub.get(`${nameKey}|${clubKey}`) || [];
  if (sameClub.length === 1) return sameClub[0];
  const sameName = officialByName.get(nameKey) || [];
  return sameName.length === 1 ? sameName[0] : null;
}

/**
 * Reconciles saved FM shortlist records against the EA FC 27 default snapshot
 * while retaining player IDs used by drafts, contracts, and match history.
 */
export function reconcileLegacyRatingsToFc27(state, officialPlayers = [], legacyPlayers = []) {
  const source = state && typeof state === 'object' ? state : { players: [], league: null, log: [] };
  const currentPlayers = Array.isArray(source.players) ? source.players : [];
  const legacyIds = new Set(currentPlayers.filter((player) => player?.ratingSource === 'FMB ABI').map((player) => player.id));
  if (!legacyIds.size) return { state: source, changedCount: 0, fc27Matched: 0, legacyFallbacks: 0 };

  const officialByName = new Map();
  const officialByNameClub = new Map();
  for (const player of officialPlayers) {
    const nameKey = normalizeIdentity(player?.name);
    if (!nameKey) continue;
    const byName = officialByName.get(nameKey) || [];
    byName.push(player);
    officialByName.set(nameKey, byName);

    const clubKey = normalizeIdentity(player?.club);
    const key = `${nameKey}|${clubKey}`;
    const byNameAndClub = officialByNameClub.get(key) || [];
    byNameAndClub.push(player);
    officialByNameClub.set(key, byNameAndClub);
  }

  const legacyBySourceId = new Map(legacyPlayers
    .filter((player) => player?.sourcePlayerId)
    .map((player) => [String(player.sourcePlayerId), player]));
  const changedById = new Map();
  let fc27Matched = 0;
  let legacyFallbacks = 0;

  const migratedPlayers = currentPlayers.map((player) => {
    if (!legacyIds.has(player?.id)) return player;
    const official = chooseOfficialMatch(player, officialByName, officialByNameClub);
    const legacy = legacyBySourceId.get(String(player.sourcePlayerId || ''));
    const baselineRating = ratingFor(official || legacy || player);
    const isMatched = Boolean(official);
    if (isMatched) fc27Matched += 1;
    else legacyFallbacks += 1;

    const migrated = {
      ...player,
      ...(isMatched ? {
        name: official.name || player.name,
        club: official.club || player.club,
        position: official.position || player.position,
        ...(official.age ? { age: official.age, baseAge: official.age } : {}),
        ...(official.nationality ? { nationality: official.nationality } : {}),
        ...(official.hexagon ? { hexagon: official.hexagon, importedHexagon: official.hexagon } : {}),
        ...(official.attributes ? { attributes: official.attributes, importedAttributes: official.attributes } : {}),
        fc27PlayerId: official.sourcePlayerId || '',
        ratingSource: official.ratingSource || 'EA SPORTS FC 27 official base ratings',
        ratingSnapshotDate: official.ratingSnapshotDate || '2026-11-26',
      } : {
        ratingSource: 'FM26 shortlist fallback · baseline restored',
      }),
      rating: baselineRating,
      baseRating: baselineRating,
    };
    if (Number.isFinite(Number(migrated.potential))) {
      migrated.potential = Math.min(98, Math.max(baselineRating, Number(migrated.potential)));
    }
    if (isMatched && official.potential == null) delete migrated.potential;
    changedById.set(migrated.id, migrated);
    return migrated;
  });

  const league = source.league && typeof source.league === 'object'
    ? structuredClone(source.league)
    : source.league;
  if (league) {
    if (Array.isArray(league.draft?.picks)) {
      league.draft.picks = league.draft.picks.map((pick) => {
        const player = changedById.get(pick.playerId);
        if (!player) return pick;
        return {
          ...pick,
          playerName: player.name || pick.playerName,
          position: player.position || pick.position,
          rating: player.rating,
          baseRating: player.rating,
          ...(player.age ? { age: player.age } : {}),
        };
      });
    }
    for (const [playerId, player] of changedById) {
      if (league.playerStats?.[playerId]) {
        league.playerStats[playerId] = {
          ...league.playerStats[playerId],
          rating: player.rating,
          ...(player.position ? { position: player.position } : {}),
          ...(player.name ? { playerName: player.name } : {}),
        };
      }
      if (league.playerMatchStats?.[playerId]) {
        league.playerMatchStats[playerId] = {
          ...league.playerMatchStats[playerId],
          matchBoost: 0,
          matchXp: 0,
        };
      }
    }
  }

  return {
    state: {
      ...source,
      players: migratedPlayers,
      league,
      playerPoolSource: 'EA SPORTS FC 27 ratings with legacy fallback',
    },
    changedCount: changedById.size,
    fc27Matched,
    legacyFallbacks,
  };
}
