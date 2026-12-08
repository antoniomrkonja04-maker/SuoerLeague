import { calculateTeamPesStrength } from './pes-core.mjs';
import { isLeagueHost } from './squad-core.mjs';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function clone(value) {
  return structuredClone(value);
}

function fail(league, error) {
  return { league, error };
}

function getLowerTierCollection(league) {
  if (Array.isArray(league?.lowerTiers)) return league.lowerTiers;
  if (league?.lowerTiers?.tiers && typeof league.lowerTiers.tiers === 'object') {
    return Object.values(league.lowerTiers.tiers).filter(Boolean);
  }
  return [];
}

function collectAllLeagueTeams(league) {
  const byId = new Map();
  for (const team of (league?.teams || [])) {
    if (team?.id && !byId.has(team.id)) byId.set(team.id, team);
  }
  for (const tier of getLowerTierCollection(league)) {
    for (const team of (tier?.teams || [])) {
      if (team?.id && !byId.has(team.id)) byId.set(team.id, team);
    }
  }
  return [...byId.values()];
}

function findTeamInLeague(league, teamId) {
  if (!teamId) return null;
  return collectAllLeagueTeams(league).find((t) => t.id === teamId) || null;
}

function isCpuTeam(league, teamId) {
  const team = findTeamInLeague(league, teamId);
  return Boolean(team && team.managerType !== 'human');
}

function findFixtureInLeague(league, fixtureId) {
  if (!league || !fixtureId) return null;
  const direct = (league.schedule || []).find((f) => f.id === fixtureId);
  if (direct) return direct;
  for (const tier of getLowerTierCollection(league)) {
    const found = (tier?.schedule || []).find((f) => f.id === fixtureId);
    if (found) return found;
  }
  if (league.knockout?.rounds && typeof league.knockout.rounds === 'object') {
    for (const roundMatches of Object.values(league.knockout.rounds)) {
      if (!Array.isArray(roundMatches)) continue;
      const found = roundMatches.find((f) => f && f.id === fixtureId);
      if (found) return found;
    }
  }
  const cupLists = [
    league.cup?.schedule,
    league.cup?.matches,
    league.knockout?.matches,
  ];
  for (const list of cupLists) {
    if (!Array.isArray(list)) continue;
    const found = list.find((f) => f && f.id === fixtureId);
    if (found) return found;
  }
  return null;
}

export function isLobbyPlayable(league, lobbyOrFixtureId) {
  if (!league || !lobbyOrFixtureId) return false;
  if (typeof lobbyOrFixtureId === 'string') {
    const lobby = getLobbyList(league).find((l) => l.id === lobbyOrFixtureId);
    if (lobby) return isLobbyPlayable(league, lobby);
    const fixture = findFixtureInLeague(league, lobbyOrFixtureId);
    return Boolean(fixture && fixture.status !== 'completed');
  }
  if (typeof lobbyOrFixtureId === 'object') {
    if (lobbyOrFixtureId.status === 'completed') return false;
    if (!lobbyOrFixtureId.fixtureId || lobbyOrFixtureId.isFriendly === true) return true;
    const fixture = findFixtureInLeague(league, lobbyOrFixtureId.fixtureId);
    return Boolean(fixture && fixture.status !== 'completed');
  }
  return false;
}

export function normalizeLobbyCode(raw = '') {
  const cleaned = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!cleaned) return '';
  const body = cleaned.startsWith('SL') && cleaned.length > 4 ? cleaned.slice(2) : cleaned;
  const trimmed = body.slice(0, 6);
  return trimmed ? `SL-${trimmed}` : '';
}

export function generateLobbyCode(existingCodes = [], seed = '') {
  const taken = new Set((existingCodes || []).map((c) => normalizeLobbyCode(c)));
  if (seed) {
    let h = 2166136261;
    const str = String(seed);
    for (let i = 0; i < str.length; i += 1) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    for (let attempt = 0; attempt < 20; attempt += 1) {
      let body = '';
      let x = (h + attempt * 7919) >>> 0;
      for (let k = 0; k < 4; k += 1) {
        body += CODE_ALPHABET[x % CODE_ALPHABET.length];
        x = Math.imul(x ^ (x >>> 13), 1664525) >>> 0;
      }
      const candidate = `SL-${body}`;
      if (!taken.has(candidate)) return candidate;
    }
  }
  for (let attempt = 0; attempt < 50; attempt += 1) {
    let body = '';
    for (let k = 0; k < 4; k += 1) {
      body += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
    }
    const candidate = `SL-${body}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `SL-${Date.now().toString(36).slice(-4).toUpperCase()}`;
}

export function sanitizeExternalUrl(raw = '', { allowParsec = false, allowDiscord = false } = {}) {
  const value = String(raw || '').trim();
  if (!value) return '';
  const lower = value.toLowerCase();
  if (lower.startsWith('https://') || lower.startsWith('http://')) return value;
  if (allowParsec && lower.startsWith('parsec://')) return value;
  if (allowDiscord && lower.startsWith('discord://')) return value;
  return null;
}

export function parseSpectatorEmbed(rawUrl = '', hostname = 'localhost') {
  const safe = sanitizeExternalUrl(rawUrl, { allowParsec: true, allowDiscord: true });
  if (!safe) return null;
  try {
    const parsed = new URL(safe);
    const host = parsed.hostname.toLowerCase();

    if (host === 'youtu.be' || host.endsWith('youtube.com')) {
      let videoId = '';
      if (host === 'youtu.be') {
        videoId = parsed.pathname.replace(/^\/+/, '').split('/')[0];
      } else if (parsed.pathname.startsWith('/live/')) {
        videoId = parsed.pathname.split('/')[2] || '';
      } else if (parsed.pathname.startsWith('/embed/')) {
        videoId = parsed.pathname.split('/')[2] || '';
      } else {
        videoId = parsed.searchParams.get('v') || '';
      }
      if (/^[A-Za-z0-9_-]{6,20}$/.test(videoId)) {
        return {
          provider: 'youtube',
          label: 'YouTube Live',
          embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=0&rel=0`,
          externalUrl: safe,
        };
      }
    }

    if (host.endsWith('twitch.tv')) {
      const channel = parsed.pathname.replace(/^\/+/, '').split('/')[0];
      if (/^[A-Za-z0-9_]{2,32}$/.test(channel)) {
        const parent = hostname || 'localhost';
        return {
          provider: 'twitch',
          label: `Twitch · ${channel}`,
          embedUrl: `https://player.twitch.tv/?channel=${encodeURIComponent(channel)}&parent=${encodeURIComponent(parent)}`,
          externalUrl: safe,
        };
      }
    }

    if (host.includes('discord.gg') || host.includes('discord.com') || parsed.protocol === 'discord:') {
      return {
        provider: 'discord',
        label: 'Discord Go Live',
        embedUrl: '',
        externalUrl: safe,
      };
    }

    if (host.includes('parsec.app') || parsed.protocol === 'parsec:') {
      return {
        provider: 'parsec',
        label: 'Parsec Zuschauer-Link',
        embedUrl: '',
        externalUrl: safe,
      };
    }

    return {
      provider: 'external',
      label: 'Externer Livestream',
      embedUrl: '',
      externalUrl: safe,
    };
  } catch {
    return null;
  }
}

export function getManagerRoleInLobby(lobby, managerTeamId) {
  if (!lobby || !managerTeamId) return 'none';
  if (lobby.homeTeamId === managerTeamId || lobby.guestControllers?.home === managerTeamId) return 'home';
  if (lobby.awayTeamId === managerTeamId || lobby.guestControllers?.away === managerTeamId) return 'away';
  if ((lobby.spectatorIds || []).includes(managerTeamId)) return 'spectator';
  return 'none';
}

export function getLobbyList(league) {
  return Array.isArray(league?.matchLobbies) ? league.matchLobbies : [];
}

export function findLobbyForFixture(league, fixtureId) {
  if (!fixtureId) return null;
  return getLobbyList(league).find((l) => l.fixtureId === fixtureId && l.status !== 'completed')
    || getLobbyList(league).find((l) => l.fixtureId === fixtureId)
    || null;
}

export function createMatchLobby(league, {
  fixtureId = '',
  homeTeamId = '',
  awayTeamId = '',
  creatorTeamId = '',
  hostSide = 'home',
  parsecLink = '',
  spectatorUrl = '',
  now = new Date().toISOString(),
  seed = '',
} = {}) {
  if (!league || !Array.isArray(league.teams)) return fail(league, 'Keine aktive Liga vorhanden.');

  let fixture = null;
  if (fixtureId) {
    fixture = findFixtureInLeague(league, fixtureId);
    if (!fixture) return fail(league, 'Der ausgewählte Spieltermin wurde nicht gefunden.');
    if (fixture.status === 'completed') {
      return fail(league, 'Dieses Spiel wurde bereits abgeschlossen.');
    }
  }
  const isFriendly = !fixture;
  const resolvedHomeId = fixture?.homeId || homeTeamId;
  const resolvedAwayId = fixture?.awayId || awayTeamId;

  if (!resolvedHomeId || !resolvedAwayId || resolvedHomeId === resolvedAwayId) {
    return fail(league, 'Bitte zwei unterschiedliche Teams für die Online-Lobby auswählen.');
  }

  const homeTeam = findTeamInLeague(league, resolvedHomeId);
  const awayTeam = findTeamInLeague(league, resolvedAwayId);
  if (!homeTeam || !awayTeam) return fail(league, 'Ausgewählte Teams wurden in der Liga nicht gefunden.');

  const existingOpen = fixture
    ? getLobbyList(league).find((l) => l.fixtureId === fixture.id && l.status !== 'completed')
    : null;
  if (existingOpen) {
    const next = clone(league);
    const lobby = next.matchLobbies.find((l) => l.id === existingOpen.id);
    if (creatorTeamId === lobby.homeTeamId) lobby.joined.home = true;
    else if (creatorTeamId === lobby.awayTeamId) lobby.joined.away = true;
    else if (creatorTeamId && !lobby.spectatorIds.includes(creatorTeamId)) lobby.spectatorIds.push(creatorTeamId);
    lobby.updatedAt = now;
    return { league: next, lobby, reused: true };
  }

  const cleanParsec = sanitizeExternalUrl(parsecLink, { allowParsec: true });
  if (parsecLink && cleanParsec === null) return fail(league, 'Ungültiger Parsec-Link (https:// oder parsec://).');
  const cleanSpec = sanitizeExternalUrl(spectatorUrl, { allowParsec: true, allowDiscord: true });
  if (spectatorUrl && cleanSpec === null) return fail(league, 'Ungültiger Zuschauer-Link (https:// oder discord://).');

  const next = clone(league);
  next.matchLobbies ??= [];
  const code = generateLobbyCode(next.matchLobbies.map((l) => l.code), seed);
  const chosenHostSide = hostSide === 'away' ? 'away' : 'home';

  const lobby = {
    id: `lobby-${code.toLowerCase()}-${Date.now().toString(36)}`,
    code,
    isFriendly,
    fixtureId: fixture?.id || '',
    round: fixture?.round ?? null,
    date: fixture?.date || league.currentDate || '',
    homeTeamId: homeTeam.id,
    homeTeamName: homeTeam.name,
    homeManagerName: homeTeam.managerName || homeTeam.name,
    awayTeamId: awayTeam.id,
    awayTeamName: awayTeam.name,
    awayManagerName: awayTeam.managerName || awayTeam.name,
    hostSide: chosenHostSide,
    hostTeamId: chosenHostSide === 'away' ? awayTeam.id : homeTeam.id,
    parsecLink: cleanParsec || '',
    spectatorUrl: cleanSpec || '',
    spectatorIds: creatorTeamId && creatorTeamId !== homeTeam.id && creatorTeamId !== awayTeam.id ? [creatorTeamId] : [],
    guestControllers: {},
    joined: {
      home: creatorTeamId === homeTeam.id,
      away: creatorTeamId === awayTeam.id,
    },
    ready: {
      home: false,
      away: false,
    },
    status: 'open',
    resultProposal: null,
    disputeNote: '',
    createdAt: now,
    updatedAt: now,
    completedAt: null,
  };

  next.matchLobbies.unshift(lobby);
  next.matchLobbies = next.matchLobbies.slice(0, 40);
  return { league: next, lobby, reused: false };
}

export function joinMatchLobbyByCode(league, rawCode, managerTeamId, { now = new Date().toISOString() } = {}) {
  if (!league) return fail(league, 'Keine aktive Liga vorhanden.');
  const code = normalizeLobbyCode(rawCode);
  if (!code) return fail(league, 'Bitte gib einen gültigen Raumcode ein (z. B. SL-7K3Q).');
  const existing = getLobbyList(league).find((l) => normalizeLobbyCode(l.code) === code);
  if (!existing) return fail(league, `Keine Online-Lobby mit dem Code ${code} gefunden.`);
  if (!isLobbyPlayable(league, existing)) {
    return fail(league, 'Diese Online-Lobby ist bereits abgeschlossen oder nicht mehr spielbar.');
  }

  const next = clone(league);
  const lobby = next.matchLobbies.find((l) => l.id === existing.id);
  lobby.guestControllers ??= {};
  let joinedAs = 'spectator';

  if (managerTeamId === lobby.homeTeamId || lobby.guestControllers.home === managerTeamId) {
    lobby.joined.home = true;
    joinedAs = 'home';
  } else if (managerTeamId === lobby.awayTeamId || lobby.guestControllers.away === managerTeamId) {
    lobby.joined.away = true;
    joinedAs = 'away';
  } else if (managerTeamId && isCpuTeam(league, lobby.awayTeamId) && !lobby.guestControllers.away) {
    lobby.guestControllers.away = managerTeamId;
    lobby.joined.away = true;
    joinedAs = 'away';
  } else if (managerTeamId && isCpuTeam(league, lobby.homeTeamId) && !lobby.guestControllers.home) {
    lobby.guestControllers.home = managerTeamId;
    lobby.joined.home = true;
    joinedAs = 'home';
  } else if (managerTeamId) {
    lobby.spectatorIds ??= [];
    if (!lobby.spectatorIds.includes(managerTeamId)) {
      lobby.spectatorIds.push(managerTeamId);
    }
    joinedAs = 'spectator';
  }

  lobby.updatedAt = now;
  return { league: next, lobby, joinedAs };
}

export function joinMatchLobbyAsSpectator(league, lobbyId, managerTeamId, { now = new Date().toISOString() } = {}) {
  if (!league) return fail(league, 'Keine aktive Liga vorhanden.');
  const existing = getLobbyList(league).find((l) => l.id === lobbyId);
  if (!existing) return fail(league, 'Online-Lobby nicht gefunden.');
  const next = clone(league);
  const lobby = next.matchLobbies.find((l) => l.id === lobbyId);
  if (managerTeamId && managerTeamId !== lobby.homeTeamId && managerTeamId !== lobby.awayTeamId) {
    lobby.spectatorIds ??= [];
    if (!lobby.spectatorIds.includes(managerTeamId)) lobby.spectatorIds.push(managerTeamId);
  }
  lobby.updatedAt = now;
  return { league: next, lobby };
}

export function leaveMatchLobby(league, lobbyId, managerTeamId, { now = new Date().toISOString() } = {}) {
  if (!league) return fail(league, 'Keine aktive Liga vorhanden.');
  const existing = getLobbyList(league).find((l) => l.id === lobbyId);
  if (!existing) return fail(league, 'Online-Lobby nicht gefunden.');
  const next = clone(league);
  const lobby = next.matchLobbies.find((l) => l.id === lobbyId);

  const role = getManagerRoleInLobby(lobby, managerTeamId);
  if (role === 'home') {
    lobby.joined.home = false;
    lobby.ready.home = false;
    if (lobby.guestControllers?.home === managerTeamId) delete lobby.guestControllers.home;
    if (lobby.status === 'ready') lobby.status = 'open';
  } else if (role === 'away') {
    lobby.joined.away = false;
    lobby.ready.away = false;
    if (lobby.guestControllers?.away === managerTeamId) delete lobby.guestControllers.away;
    if (lobby.status === 'ready') lobby.status = 'open';
  } else {
    lobby.spectatorIds = (lobby.spectatorIds || []).filter((id) => id !== managerTeamId);
  }
  lobby.updatedAt = now;
  return { league: next, lobby };
}

export function setLobbyHostSide(league, lobbyId, hostSide, actorTeamId, { now = new Date().toISOString() } = {}) {
  if (!league) return fail(league, 'Keine aktive Liga vorhanden.');
  const existing = getLobbyList(league).find((l) => l.id === lobbyId);
  if (!existing) return fail(league, 'Online-Lobby nicht gefunden.');
  if (existing.status === 'completed') return fail(league, 'Beendete Lobbies können nicht mehr geändert werden.');

  const actorRole = getManagerRoleInLobby(existing, actorTeamId);
  const isParticipant = actorRole === 'home' || actorRole === 'away';
  if (actorTeamId && !isParticipant && !isLeagueHost(league, actorTeamId)) {
    return fail(league, 'Nur Heim, Gast oder der Liga-Host dürfen den Match-Host wechseln.');
  }

  const side = hostSide === 'away' ? 'away' : 'home';
  const next = clone(league);
  const lobby = next.matchLobbies.find((l) => l.id === lobbyId);
  lobby.hostSide = side;
  lobby.hostTeamId = side === 'away' ? lobby.awayTeamId : lobby.homeTeamId;
  lobby.updatedAt = now;
  return { league: next, lobby };
}

export function updateLobbyLinks(league, lobbyId, { parsecLink, spectatorUrl } = {}, actorTeamId = '', { now = new Date().toISOString() } = {}) {
  if (!league) return fail(league, 'Keine aktive Liga vorhanden.');
  const existing = getLobbyList(league).find((l) => l.id === lobbyId);
  if (!existing) return fail(league, 'Online-Lobby nicht gefunden.');

  const actorRole = getManagerRoleInLobby(existing, actorTeamId);
  const isParticipant = actorRole === 'home' || actorRole === 'away';
  if (actorTeamId && !isParticipant && !isLeagueHost(league, actorTeamId)) {
    return fail(league, 'Nur Teilnehmer oder Liga-Host dürfen Links aktualisieren.');
  }

  const next = clone(league);
  const lobby = next.matchLobbies.find((l) => l.id === lobbyId);

  if (parsecLink !== undefined) {
    const clean = sanitizeExternalUrl(parsecLink, { allowParsec: true });
    if (parsecLink && clean === null) return fail(league, 'Parsec-Link muss mit https:// oder parsec:// beginnen.');
    lobby.parsecLink = clean || '';
  }

  if (spectatorUrl !== undefined) {
    const clean = sanitizeExternalUrl(spectatorUrl, { allowParsec: true, allowDiscord: true });
    if (spectatorUrl && clean === null) return fail(league, 'Zuschauer-Link muss mit https://, http://, discord:// oder parsec:// beginnen.');
    lobby.spectatorUrl = clean || '';
  }

  lobby.updatedAt = now;
  return { league: next, lobby };
}

export function toggleLobbyReady(league, lobbyId, managerTeamId, { sideOverride = '', now = new Date().toISOString() } = {}) {
  if (!league) return fail(league, 'Keine aktive Liga vorhanden.');
  const existing = getLobbyList(league).find((l) => l.id === lobbyId);
  if (!existing) return fail(league, 'Online-Lobby nicht gefunden.');
  if (existing.status === 'completed') return fail(league, 'Dieses Match ist bereits abgeschlossen.');
  if (!isLobbyPlayable(league, existing)) {
    return fail(league, 'Diese Online-Lobby ist bereits abgeschlossen oder nicht mehr spielbar.');
  }

  const role = getManagerRoleInLobby(existing, managerTeamId);
  let side = '';
  if (sideOverride === 'home' || sideOverride === 'away') {
    const overrideTeamId = sideOverride === 'home' ? existing.homeTeamId : existing.awayTeamId;
    const isOtherParticipant = (sideOverride === 'home' && role === 'away') || (sideOverride === 'away' && role === 'home');
    const canOverride = isLeagueHost(league, managerTeamId)
      || role === sideOverride
      || (isCpuTeam(league, overrideTeamId) && isOtherParticipant);
    if (!canOverride) return fail(league, 'Du kannst nur deinen eigenen Bereit-Status umschalten.');
    side = sideOverride;
  } else if (role === 'home' || role === 'away') {
    side = role;
  } else {
    return fail(league, 'Zuschauer können keinen Bereit-Status setzen.');
  }

  const next = clone(league);
  const lobby = next.matchLobbies.find((l) => l.id === lobbyId);
  lobby.joined[side] = true;
  lobby.ready[side] = !lobby.ready[side];
  if (lobby.status === 'open' || lobby.status === 'ready') {
    lobby.status = lobby.ready.home && lobby.ready.away ? 'ready' : 'open';
  }
  lobby.updatedAt = now;
  return { league: next, lobby, bothReady: lobby.ready.home && lobby.ready.away };
}

export function startLobbyMatch(league, lobbyId, actorTeamId, { now = new Date().toISOString() } = {}) {
  if (!league) return fail(league, 'Keine aktive Liga vorhanden.');
  const existing = getLobbyList(league).find((l) => l.id === lobbyId);
  if (!existing) return fail(league, 'Online-Lobby nicht gefunden.');
  if (existing.status === 'completed') return fail(league, 'Dieses Match ist bereits abgeschlossen.');
  if (!isLobbyPlayable(league, existing)) {
    return fail(league, 'Diese Online-Lobby ist bereits abgeschlossen oder nicht mehr spielbar.');
  }
  if (!existing.ready.home || !existing.ready.away) {
    return fail(league, 'Beide Manager müssen zuerst auf „Bereit“ drücken.');
  }

  const actorRole = getManagerRoleInLobby(existing, actorTeamId);
  const isParticipant = actorRole === 'home' || actorRole === 'away';
  if (actorTeamId && !isParticipant && !isLeagueHost(league, actorTeamId)) {
    return fail(league, 'Nur Teilnehmer oder Liga-Host dürfen das Match starten.');
  }

  const next = clone(league);
  const lobby = next.matchLobbies.find((l) => l.id === lobbyId);
  lobby.status = 'live';
  lobby.startedAt = now;
  lobby.updatedAt = now;
  return { league: next, lobby };
}

function commitCompletedLobbyResult(nextLeague, lobby, homeScore, awayScore, now, sourceLabel) {
  lobby.status = 'completed';
  lobby.completedAt = now;
  lobby.updatedAt = now;
  lobby.disputeNote = '';
  lobby.finalScore = { home: homeScore, away: awayScore };

  const isFriendly = Boolean(lobby.isFriendly || !lobby.fixtureId);
  const recordId = lobby.fixtureId || lobby.id;
  let updatedFixture = null;
  if (!isFriendly && lobby.fixtureId) {
    const fixture = findFixtureInLeague(nextLeague, lobby.fixtureId);
    if (fixture) {
      fixture.status = 'completed';
      fixture.homeScore = homeScore;
      fixture.awayScore = awayScore;
      fixture.syncedVia = sourceLabel;
      if (lobby.scorersNote) fixture.scorersNote = lobby.scorersNote;
      updatedFixture = fixture;
    }

    // Credit match minutes & appearances to both sides' starting XIs in playerDynamics
    nextLeague.playerDynamics ??= {};
    for (const sideTeamId of [lobby.homeTeamId, lobby.awayTeamId]) {
      if (!sideTeamId) continue;
      const startersMap = nextLeague.squads?.[sideTeamId]?.starters;
      const starterIds = startersMap && typeof startersMap === 'object'
        ? Object.values(startersMap).filter(Boolean)
        : (nextLeague.draft?.picks || []).filter((p) => p.teamId === sideTeamId).slice(0, 11).map((p) => p.playerId);
      for (const pid of starterIds) {
        if (!pid) continue;
        const existing = nextLeague.playerDynamics[pid] || {
          playerId: pid,
          teamId: sideTeamId,
          morale: Number(nextLeague.playerMorale?.[pid]?.score ?? 74) || 74,
          gmTrust: 72,
          minutesPlayed: 0,
          appearances: 0,
          competitionAlert: false,
          transferListed: false,
        };
        existing.teamId = sideTeamId;
        existing.minutesPlayed = Math.round((Number(existing.minutesPlayed) || 0) + 90);
        existing.appearances = (Number(existing.appearances) || 0) + 1;
        nextLeague.playerDynamics[pid] = existing;
      }
    }
  }

  nextLeague.matchHistory ??= [];
  nextLeague.matchHistory = nextLeague.matchHistory.filter((entry) => (entry.matchId ?? entry.fixtureId) !== recordId);
  nextLeague.matchHistory.push({
    matchId: recordId,
    ...(isFriendly ? { type: 'online-friendly', isFriendly: true } : { fixtureId: lobby.fixtureId }),
    ...(lobby.round !== null && lobby.round !== undefined ? { round: lobby.round } : {}),
    date: lobby.date || nextLeague.currentDate || now.slice(0, 10),
    homeId: lobby.homeTeamId,
    awayId: lobby.awayTeamId,
    homeScore,
    awayScore,
    ...(lobby.scorersNote ? { scorersNote: lobby.scorersNote } : {}),
    at: now,
    source: sourceLabel,
  });

  return updatedFixture;
}

export function submitLobbyResult(league, lobbyId, managerTeamId, {
  homeScore,
  awayScore,
  scorersNote = '',
  now = new Date().toISOString(),
} = {}) {
  if (!league) return fail(league, 'Keine aktive Liga vorhanden.');
  const existing = getLobbyList(league).find((l) => l.id === lobbyId);
  if (!existing) return fail(league, 'Online-Lobby nicht gefunden.');
  if (existing.status === 'completed') return fail(league, 'Dieses Match wurde bereits bestätigt und gespeichert.');
  if (!isLobbyPlayable(league, existing)) {
    return fail(league, 'Diese Online-Lobby ist bereits abgeschlossen oder nicht mehr spielbar.');
  }

  const h = Number(homeScore);
  const a = Number(awayScore);
  if (!Number.isInteger(h) || !Number.isInteger(a) || h < 0 || h > 99 || a < 0 || a > 99) {
    return fail(league, 'Bitte gültige Tore zwischen 0 und 99 eintragen.');
  }

  const role = getManagerRoleInLobby(existing, managerTeamId);
  const side = role === 'home' || role === 'away' ? role : (isLeagueHost(league, managerTeamId) ? 'home' : '');
  if (!side) return fail(league, 'Nur Heim- oder Gast-Manager dürfen ein Ergebnis einreichen.');

  const next = clone(league);
  const lobby = next.matchLobbies.find((l) => l.id === lobbyId);
  const submitterTeam = findTeamInLeague(next, managerTeamId);
  const submitterName = submitterTeam?.managerName || submitterTeam?.name || 'Manager';

  // If opponent already submitted the EXACT SAME score -> auto-confirm!
  const prev = lobby.resultProposal;
  if (prev && prev.submittedByTeamId !== managerTeamId && prev.homeScore === h && prev.awayScore === a) {
    prev.confirmedBy.home = true;
    prev.confirmedBy.away = true;
    if (scorersNote && !prev.scorersNote) prev.scorersNote = String(scorersNote).trim().slice(0, 240);
    const fixture = commitCompletedLobbyResult(next, lobby, h, a, now, 'Online-Lobby (Bestätigt)');
    return { league: next, lobby, finalized: true, fixture };
  }

  lobby.resultProposal = {
    homeScore: h,
    awayScore: a,
    scorersNote: String(scorersNote || '').trim().slice(0, 240),
    submittedByTeamId: managerTeamId,
    submittedByName: submitterName,
    submittedAt: now,
    confirmedBy: {
      home: side === 'home',
      away: side === 'away',
    },
  };
  lobby.status = 'result_pending';
  lobby.disputeNote = '';
  lobby.updatedAt = now;

  return { league: next, lobby, finalized: false };
}

export function confirmLobbyResult(league, lobbyId, managerTeamId, { now = new Date().toISOString() } = {}) {
  if (!league) return fail(league, 'Keine aktive Liga vorhanden.');
  const existing = getLobbyList(league).find((l) => l.id === lobbyId);
  if (!existing) return fail(league, 'Online-Lobby nicht gefunden.');
  if (!isLobbyPlayable(league, existing)) {
    return fail(league, 'Diese Online-Lobby ist bereits abgeschlossen oder nicht mehr spielbar.');
  }
  if (!existing.resultProposal) return fail(league, 'Es liegt noch kein Ergebnis-Vorschlag zum Bestätigen vor.');
  if (existing.status === 'completed') return fail(league, 'Das Ergebnis wurde bereits bestätigt.');

  const role = getManagerRoleInLobby(existing, managerTeamId);
  const side = role === 'home' || role === 'away' ? role : '';
  const hostOverride = isLeagueHost(league, managerTeamId) && !side;
  if (!side && !hostOverride) return fail(league, 'Nur der gegnerische Manager oder der Liga-Host darf bestätigen.');

  const otherSide = side === 'home' ? 'away' : 'home';
  const otherTeamId = otherSide === 'home' ? existing.homeTeamId : existing.awayTeamId;
  const otherIsUncontrolledCpu = Boolean(side && isCpuTeam(league, otherTeamId) && !existing.guestControllers?.[otherSide]);

  if (side && existing.resultProposal.confirmedBy?.[side] && !isLeagueHost(league, managerTeamId) && !otherIsUncontrolledCpu) {
    return fail(league, 'Warte auf die Bestätigung deines Gegners.');
  }

  const next = clone(league);
  const lobby = next.matchLobbies.find((l) => l.id === lobbyId);
  lobby.resultProposal.confirmedBy.home = true;
  lobby.resultProposal.confirmedBy.away = true;

  const { homeScore, awayScore } = lobby.resultProposal;
  const fixture = commitCompletedLobbyResult(
    next,
    lobby,
    homeScore,
    awayScore,
    now,
    hostOverride ? 'Online-Lobby (Host bestätigt)' : 'Online-Lobby (Doppelt bestätigt)',
  );
  return { league: next, lobby, finalized: true, fixture };
}

export function disputeLobbyResult(league, lobbyId, managerTeamId, reason = '', { now = new Date().toISOString() } = {}) {
  if (!league) return fail(league, 'Keine aktive Liga vorhanden.');
  const existing = getLobbyList(league).find((l) => l.id === lobbyId);
  if (!existing) return fail(league, 'Online-Lobby nicht gefunden.');
  if (!isLobbyPlayable(league, existing)) {
    return fail(league, 'Diese Online-Lobby ist bereits abgeschlossen oder nicht mehr spielbar.');
  }
  if (!existing.resultProposal) return fail(league, 'Kein offener Ergebnis-Vorschlag zum Anfechten vorhanden.');
  const role = getManagerRoleInLobby(existing, managerTeamId);
  if (role !== 'home' && role !== 'away') {
    return fail(league, 'Nur Heim- oder Gast-Manager dürfen ein Ergebnis anfechten.');
  }

  const next = clone(league);
  const lobby = next.matchLobbies.find((l) => l.id === lobbyId);
  lobby.status = 'disputed';
  lobby.disputeNote = String(reason || 'Abweichendes Ergebnis gemeldet — Liga-Host prüft.').trim().slice(0, 240);
  lobby.updatedAt = now;
  return { league: next, lobby };
}

export function resolveDisputedLobby(league, lobbyId, hostTeamId, {
  homeScore,
  awayScore,
  now = new Date().toISOString(),
} = {}) {
  if (!league) return fail(league, 'Keine aktive Liga vorhanden.');
  if (!isLeagueHost(league, hostTeamId)) return fail(league, 'Nur der Liga-Host darf strittige Ergebnisse entscheiden.');
  const existing = getLobbyList(league).find((l) => l.id === lobbyId);
  if (!existing) return fail(league, 'Online-Lobby nicht gefunden.');
  if (!isLobbyPlayable(league, existing)) {
    return fail(league, 'Diese Online-Lobby ist bereits abgeschlossen oder nicht mehr spielbar.');
  }

  const h = Number(homeScore);
  const a = Number(awayScore);
  if (!Number.isInteger(h) || !Number.isInteger(a) || h < 0 || h > 99 || a < 0 || a > 99) {
    return fail(league, 'Bitte gültige Tore zwischen 0 und 99 eintragen.');
  }

  const next = clone(league);
  const lobby = next.matchLobbies.find((l) => l.id === lobbyId);
  lobby.resultProposal = {
    homeScore: h,
    awayScore: a,
    scorersNote: lobby.resultProposal?.scorersNote || '',
    submittedByTeamId: hostTeamId,
    submittedByName: next.adminName || 'Liga-Host',
    submittedAt: now,
    confirmedBy: { home: true, away: true },
  };
  const fixture = commitCompletedLobbyResult(next, lobby, h, a, now, 'Online-Lobby (Host-Entscheid)');
  return { league: next, lobby, finalized: true, fixture };
}

export function buildLauncherDeepLink(lobby, managerTeamId = '', serverOrigin = 'http://127.0.0.1:3000') {
  if (!lobby) return '';
  const role = managerTeamId === lobby.hostTeamId
    ? 'host'
    : (managerTeamId === lobby.homeTeamId || managerTeamId === lobby.awayTeamId)
      ? 'guest'
      : 'spectator';
  const params = new URLSearchParams({
    code: lobby.code,
    lobbyId: lobby.id,
    role,
    home: lobby.homeTeamId,
    away: lobby.awayTeamId,
    server: serverOrigin,
  });
  return `superleague://launch?${params.toString()}`;
}

export function buildMatchSquadPackage(league, lobby, players = []) {
  if (!league || !lobby) return null;
  const home = calculateTeamPesStrength(lobby.homeTeamId, league, players);
  const away = calculateTeamPesStrength(lobby.awayTeamId, league, players);
  const mapTeam = (s) => ({
    teamId: s.teamId,
    teamName: s.teamName,
    managerName: s.managerName,
    formation: s.formation,
    tacticalPreset: s.tacticalPreset?.id || 'gegenpressing',
    overall: s.overall,
    starters: (s.lineup || []).map(({ slot, player }) => ({
      slot: slot.id,
      playerId: player?.id || null,
      name: player?.name || null,
      position: player?.position || slot.id,
      rating: player?.rating || null,
      shirtNumber: player ? (s.shirtNumbers?.[player.id] || player.shirtNumber || null) : null,
    })),
    bench: (s.benchPlayers || []).slice(0, 12).map((p) => ({
      playerId: p.id,
      name: p.name,
      position: p.position,
      rating: p.rating,
      shirtNumber: s.shirtNumbers?.[p.id] || p.shirtNumber || null,
    })),
  });

  return {
    schema: 'super-league-match-pack-v1',
    generatedAt: new Date().toISOString(),
    lobbyCode: lobby.code,
    fixtureId: lobby.fixtureId || null,
    round: lobby.round,
    hostSide: lobby.hostSide,
    home: mapTeam(home),
    away: mapTeam(away),
  };
}
