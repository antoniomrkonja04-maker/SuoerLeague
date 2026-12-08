const DEFAULT_SOFT_LOCAL_STORAGE_LIMIT = 1_500_000;

function compactPlayerForStorage(player) {
  if (!player || typeof player !== 'object') return player;
  const baseClub = player.originClub || player.club || '';
  const baseRating = player.baseRating ?? player.rating ?? 0;
  const baseAge = player.baseAge ?? player.age;
  const compacted = {
    id: player.id,
    name: player.name,
    club: baseClub,
    position: player.position || '',
    rating: baseRating,
  };
  if (player.coach) compacted.coach = player.coach;
  if (player.ratingSource) compacted.ratingSource = player.ratingSource;
  if (player.fc27PlayerId) compacted.fc27PlayerId = player.fc27PlayerId;
  if (player.allTimeRatingUnlocked) compacted.allTimeRatingUnlocked = true;
  if (player.ratingSnapshotDate) compacted.ratingSnapshotDate = player.ratingSnapshotDate;
  if (player.sourcePlayerId) compacted.sourcePlayerId = player.sourcePlayerId;
  if (Array.isArray(player.alternatePositions) && player.alternatePositions.length) compacted.alternatePositions = player.alternatePositions;
  if (player.potential !== undefined && player.potential !== null) {
    compacted.potential = player.potential;
  }
  if (player.nationality) compacted.nationality = player.nationality;
  if (player.nationalityFlag) compacted.nationalityFlag = player.nationalityFlag;
  if (baseAge !== undefined && baseAge !== null && Number.isFinite(Number(baseAge))) {
    compacted.age = Number(baseAge);
  }
  if (player.talentTier) compacted.talentTier = player.talentTier;
  if (player.isGeneratedTalent) compacted.isGeneratedTalent = true;
  if (player.isGeneratedTalent && player.playingStyle) compacted.playingStyle = player.playingStyle;
  if (player.importedFoot) {
    compacted.foot = player.importedFoot;
    compacted.importedFoot = player.importedFoot;
  }
  if (player.importedPlayingStyle) {
    compacted.playingStyle = player.importedPlayingStyle;
    compacted.importedPlayingStyle = player.importedPlayingStyle;
  }
  if (player.importedHexagon) {
    compacted.hexagon = player.importedHexagon;
    compacted.importedHexagon = player.importedHexagon;
  }
  if (player.importedAttributes) {
    compacted.attributes = player.importedAttributes;
    compacted.importedAttributes = player.importedAttributes;
  }
  return compacted;
}

function compactManOfTheMatch(motm) {
  if (!motm || typeof motm !== 'object') return null;
  return {
    id: motm.id,
    name: motm.name,
    position: motm.position,
    rating: motm.rating,
    shirtNumber: motm.shirtNumber,
    matchRating: motm.matchRating,
    goals: motm.goals || 0,
    assists: motm.assists || 0,
    teamId: motm.teamId,
    teamName: motm.teamName,
  };
}

function compactMatchHistoryEntry(entry) {
  if (!entry || typeof entry !== 'object') return entry;
  return {
    ...(entry.matchId ? { matchId: entry.matchId } : {}),
    ...(entry.fixtureId ? { fixtureId: entry.fixtureId } : {}),
    ...(entry.round !== undefined ? { round: entry.round } : {}),
    ...(entry.date ? { date: entry.date } : {}),
    ...(entry.type ? { type: entry.type } : {}),
    ...(entry.isFriendly ? { isFriendly: true } : {}),
    ...(entry.competition ? { competition: entry.competition } : {}),
    homeId: entry.homeId,
    awayId: entry.awayId,
    homeScore: entry.homeScore,
    awayScore: entry.awayScore,
    ...(entry.at ? { at: entry.at } : {}),
    ...(entry.source ? { source: entry.source } : {}),
  };
}

function compactScheduleFixture(fixture, { stripStats = false, stripEvents = false } = {}) {
  if (!fixture || typeof fixture !== 'object') return fixture;
  const base = {
    id: fixture.id,
    round: fixture.round,
    date: fixture.date,
    homeId: fixture.homeId,
    awayId: fixture.awayId,
    status: fixture.status,
  };
  if (fixture.homeScore !== undefined) base.homeScore = fixture.homeScore;
  if (fixture.awayScore !== undefined) base.awayScore = fixture.awayScore;
  if (fixture.humanConsentGranted) base.humanConsentGranted = fixture.humanConsentGranted;
  if (fixture.humanApprovals) base.humanApprovals = fixture.humanApprovals;
  if (fixture.syncedVia) base.syncedVia = fixture.syncedVia;
  if (fixture.editedAt) base.editedAt = fixture.editedAt;
  if (!stripEvents && Array.isArray(fixture.events) && fixture.events.length) {
    base.events = fixture.events;
  }
  if (!stripStats && fixture.stats) {
    base.stats = fixture.stats;
  }
  if (!stripEvents && fixture.manOfTheMatch) {
    base.manOfTheMatch = compactManOfTheMatch(fixture.manOfTheMatch);
  }
  return base;
}

function isStaticCsvPlayer(player) {
  return Boolean(
    player
    && typeof player.id === 'string'
    && player.id.startsWith('fm26-')
    && !player.isGeneratedTalent
    && !player.importedAttributes
    && !player.importedHexagon,
  );
}

const ACTIVE_MAIL_STATUSES = new Set([
  'pending',
  'pending_response',
  'open',
  'counter',
  'negotiating',
  'accepted',
  'agent_stage',
  'awaiting_signature',
]);

function capPreservingActive(items, limit, isActiveFn) {
  if (!Array.isArray(items) || limit === null || limit === undefined || items.length <= limit) {
    return items;
  }
  const active = [];
  const rest = [];
  for (const item of items) {
    if (isActiveFn(item)) active.push(item);
    else rest.push(item);
  }
  if (active.length >= limit) {
    return active.slice(0, limit);
  }
  return [...active, ...rest.slice(0, limit - active.length)];
}

export function compactLeagueForStorage(
  league,
  {
    stripStats = false,
    stripEvents = false,
    newsLimit = null,
    mailLimit = 80,
    unhappyOffersLimit = 60,
    callsLimit = null,
  } = {},
) {
  if (!league || typeof league !== 'object') return league;
  const next = { ...league };
  if (Array.isArray(league.matchHistory)) {
    next.matchHistory = league.matchHistory.map(compactMatchHistoryEntry);
  }
  if (Array.isArray(league.schedule)) {
    next.schedule = league.schedule.map((fixture) => compactScheduleFixture(fixture, { stripStats, stripEvents }));
  }
  if (newsLimit !== null && Array.isArray(league.news)) {
    next.news = league.news.slice(0, newsLimit);
  }
  if (mailLimit !== null && Array.isArray(league.mailItems)) {
    next.mailItems = capPreservingActive(
      league.mailItems,
      mailLimit,
      (item) => {
        const status = String(item?.status || '').trim().toLowerCase();
        return ACTIVE_MAIL_STATUSES.has(status) && item?.source !== 'morale-escalation';
      },
    );
  }
  if (unhappyOffersLimit !== null && Array.isArray(league.unhappyTransferOffers)) {
    next.unhappyTransferOffers = capPreservingActive(
      league.unhappyTransferOffers,
      unhappyOffersLimit,
      (offer) => {
        const status = String(offer?.status || '').trim().toLowerCase();
        return status === 'pending' || status === 'open';
      },
    );
  }
  if (callsLimit !== null && Array.isArray(league.calls)) {
    next.calls = league.calls.slice(-callsLimit);
  }
  return next;
}

export function compactStateForServer(state) {
  const source = state && typeof state === 'object' ? state : { players: [], league: null, log: [] };
  return {
    players: Array.isArray(source.players) ? source.players.map(compactPlayerForStorage) : [],
    league: compactLeagueForStorage(source.league ?? null),
    log: Array.isArray(source.log) ? source.log.slice(0, 200) : [],
    ...(source.playerPoolSource ? { playerPoolSource: source.playerPoolSource } : {}),
  };
}

export function buildLocalStorageCandidates(state) {
  const source = state && typeof state === 'object' ? state : { players: [], league: null, log: [] };
  const compactPlayers = Array.isArray(source.players) ? source.players.map(compactPlayerForStorage) : [];
  const dynamicPlayersOnly = compactPlayers.filter((player) => !isStaticCsvPlayer(player));
  const rawLog = Array.isArray(source.log) ? source.log : [];

  return [
    {
      tier: 'compact-base',
      payload: {
        players: compactPlayers,
        league: compactLeagueForStorage(source.league ?? null),
        log: rawLog.slice(0, 200),
        ...(source.playerPoolSource ? { playerPoolSource: source.playerPoolSource } : {}),
      },
    },
    {
      tier: 'compact-schedule-stats',
      payload: {
        players: compactPlayers,
        league: compactLeagueForStorage(source.league ?? null, {
          stripStats: true,
          newsLimit: 60,
        }),
        log: rawLog.slice(0, 60),
        ...(source.playerPoolSource ? { playerPoolSource: source.playerPoolSource } : {}),
      },
    },
    {
      tier: 'omit-static-csv-players',
      payload: {
        players: dynamicPlayersOnly,
        league: compactLeagueForStorage(source.league ?? null, {
          stripStats: true,
          newsLimit: 40,
        }),
        log: rawLog.slice(0, 40),
        ...(source.playerPoolSource ? { playerPoolSource: source.playerPoolSource } : {}),
      },
    },
    {
      tier: 'minimal-telemetry',
      payload: {
        players: dynamicPlayersOnly,
        league: compactLeagueForStorage(source.league ?? null, {
          stripStats: true,
          stripEvents: true,
          newsLimit: 20,
          mailLimit: 25,
          callsLimit: 20,
        }),
        log: rawLog.slice(0, 20),
        ...(source.playerPoolSource ? { playerPoolSource: source.playerPoolSource } : {}),
      },
    },
    {
      tier: 'emergency',
      payload: {
        players: dynamicPlayersOnly,
        league: compactLeagueForStorage(source.league ?? null, {
          stripStats: true,
          stripEvents: true,
          newsLimit: 5,
          mailLimit: 10,
          callsLimit: 10,
        }),
        log: [],
        ...(source.playerPoolSource ? { playerPoolSource: source.playerPoolSource } : {}),
      },
    },
  ];
}

export function writeLocalStorageState(
  storage,
  key,
  state,
  { softLimit = DEFAULT_SOFT_LOCAL_STORAGE_LIMIT } = {},
) {
  if (!storage || typeof storage.setItem !== 'function') {
    return { ok: false, tier: 'none', bytes: 0 };
  }
  const candidates = buildLocalStorageCandidates(state);
  let lastError = null;

  for (let index = 0; index < candidates.length; index += 1) {
    const candidate = candidates[index];
    const json = JSON.stringify(candidate.payload);
    if (index === 0 && json.length > softLimit) {
      continue;
    }
    try {
      storage.setItem(key, json);
      return { ok: true, tier: candidate.tier, bytes: json.length };
    } catch (error) {
      lastError = error;
    }
  }

  return { ok: false, tier: 'none', bytes: 0, error: lastError };
}
