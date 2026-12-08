import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

function indexTeams(league) {
  const map = new Map();
  for (const team of league?.teams ?? []) {
    if (team?.id) map.set(team.id, team.name || team.id);
  }
  return map;
}

function extractLeagueResults(league, teamNames) {
  const schedule = Array.isArray(league?.schedule) ? league.schedule : [];
  const results = [];
  for (const fixture of schedule) {
    if (!fixture || fixture.status !== 'completed') continue;
    if (!Number.isFinite(Number(fixture.homeScore)) || !Number.isFinite(Number(fixture.awayScore))) continue;
    results.push({
      id: fixture.id || '',
      round: Number(fixture.round) || 0,
      date: fixture.date || '',
      homeId: fixture.homeId || '',
      homeName: teamNames.get(fixture.homeId) || fixture.homeId || '',
      awayId: fixture.awayId || '',
      awayName: teamNames.get(fixture.awayId) || fixture.awayId || '',
      homeScore: Number(fixture.homeScore),
      awayScore: Number(fixture.awayScore),
      source: fixture.syncedVia || 'Simulation',
      ...(fixture.editedAt ? { editedAt: fixture.editedAt } : {}),
      ...(fixture.manOfTheMatch?.name ? { manOfTheMatch: fixture.manOfTheMatch.name } : {}),
    });
  }
  return results;
}

function extractKnockoutResults(league) {
  const ko = league?.knockout;
  if (!ko || typeof ko !== 'object') return { matches: [], champion: null };
  const matches = [];
  const roundOrder = ['playoffs', 'r16', 'qf', 'sf', 'final'];
  for (const roundKey of roundOrder) {
    const roundMatches = Array.isArray(ko.rounds?.[roundKey])
      ? ko.rounds[roundKey]
      : (Array.isArray(ko[roundKey]) ? ko[roundKey] : []);
    for (const match of roundMatches) {
      if (!match || match.status !== 'completed') continue;
      if (!Number.isFinite(Number(match.homeScore)) || !Number.isFinite(Number(match.awayScore))) continue;
      matches.push({
        id: match.id || '',
        round: roundKey,
        homeId: match.home?.teamId || match.homeId || '',
        homeName: match.home?.teamName || match.homeName || '',
        awayId: match.away?.teamId || match.awayId || '',
        awayName: match.away?.teamName || match.awayName || '',
        homeScore: Number(match.homeScore),
        awayScore: Number(match.awayScore),
        winnerId: match.winner?.teamId || match.winnerId || '',
        winnerName: match.winner?.teamName || match.winnerName || '',
      });
    }
  }
  const champion = ko.champion
    ? {
        teamId: ko.champion.teamId || '',
        teamName: ko.champion.teamName || '',
      }
    : null;
  return { matches, champion };
}

function extractLobbyResults(league) {
  const lobbies = Array.isArray(league?.matchLobbies) ? league.matchLobbies : [];
  const results = [];
  for (const lobby of lobbies) {
    if (!lobby || lobby.status !== 'completed' || !lobby.finalScore) continue;
    results.push({
      id: lobby.id || '',
      code: lobby.code || '',
      fixtureId: lobby.fixtureId || '',
      round: Number(lobby.round) || 0,
      homeTeamId: lobby.homeTeamId || '',
      homeTeamName: lobby.homeTeamName || '',
      awayTeamId: lobby.awayTeamId || '',
      awayTeamName: lobby.awayTeamName || '',
      homeScore: Number(lobby.finalScore.home),
      awayScore: Number(lobby.finalScore.away),
      completedAt: lobby.completedAt || '',
    });
  }
  return results;
}

export function extractResultsSnapshot(state, { revision = 0, savedAt = new Date().toISOString() } = {}) {
  const league = state?.league && typeof state.league === 'object' ? state.league : null;
  const teamNames = indexTeams(league);
  const leagueResults = extractLeagueResults(league, teamNames);
  const knockout = extractKnockoutResults(league);
  const lobbyResults = extractLobbyResults(league);
  const seasonHistory = Array.isArray(league?.seasonHistory) ? league.seasonHistory : [];

  return {
    version: '1.0',
    savedAt,
    revision: Number(revision) || 0,
    leagueName: league?.name || 'Super League',
    season: league?.season || '',
    currentDate: league?.currentDate || '',
    summary: {
      totalLeagueResults: leagueResults.length,
      totalKnockoutResults: knockout.matches.length,
      totalLobbyResults: lobbyResults.length,
      completedSeasons: seasonHistory.length,
      totalResults: leagueResults.length + knockout.matches.length + lobbyResults.length,
    },
    leagueResults,
    knockoutResults: knockout.matches,
    knockoutChampion: knockout.champion,
    lobbyResults,
    seasonHistory,
  };
}

function buildResultsFingerprint(snapshot) {
  return JSON.stringify({
    leagueName: snapshot.leagueName,
    season: snapshot.season,
    leagueResults: snapshot.leagueResults,
    knockoutResults: snapshot.knockoutResults,
    knockoutChampion: snapshot.knockoutChampion,
    lobbyResults: snapshot.lobbyResults,
    seasonHistory: snapshot.seasonHistory,
  });
}

export function createResultsAutosaveStore(filePath, { now = () => new Date().toISOString() } = {}) {
  let writes = Promise.resolve();
  let lastFingerprint = null;

  async function read() {
    try {
      const parsed = JSON.parse(await readFile(filePath, 'utf8'));
      if (!parsed || typeof parsed !== 'object') {
        throw new Error('Results autosave file has an invalid structure.');
      }
      return parsed;
    } catch (error) {
      if (error.code === 'ENOENT') {
        return extractResultsSnapshot(null, { revision: 0, savedAt: '' });
      }
      throw error;
    }
  }

  function syncFromState(state, revision = 0) {
    const operation = writes.then(async () => {
      const snapshot = extractResultsSnapshot(state, { revision, savedAt: now() });
      const fingerprint = buildResultsFingerprint(snapshot);

      if (lastFingerprint === null) {
        try {
          const existing = await read();
          if (existing.savedAt) {
            lastFingerprint = buildResultsFingerprint(existing);
            if (lastFingerprint === fingerprint) {
              return { written: false, snapshot: existing };
            }
          }
        } catch {
          // Overwrite corrupted file cleanly
        }
      } else if (lastFingerprint === fingerprint) {
        return { written: false, snapshot };
      }

      await mkdir(path.dirname(filePath), { recursive: true });
      const temporary = `${filePath}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
      await writeFile(temporary, JSON.stringify(snapshot, null, 2), { encoding: 'utf8', mode: 0o600 });
      await rename(temporary, filePath);
      lastFingerprint = fingerprint;
      return { written: true, snapshot };
    });
    writes = operation.catch(() => {});
    return operation;
  }

  return { read, syncFromState };
}
