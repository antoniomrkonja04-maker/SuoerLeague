function findTeam(league, teamId) {
  return league?.teams?.find((team) => team.id === teamId) || null;
}

export function getNextOpenMatchdayDate(league) {
  const currentDate = league?.gameSession?.currentDate || league?.currentDate;
  if (!currentDate) return null;
  const nextFixture = (league.schedule || [])
    .filter((fixture) => fixture && fixture.status !== 'completed' && fixture.date >= currentDate)
    .sort((a, b) => a.date.localeCompare(b.date) || (Number(a.round) || 0) - (Number(b.round) || 0))[0];
  return nextFixture?.date || null;
}

export function isTodaysHumanFixture(league, fixtureOrId) {
  const currentDate = league?.gameSession?.currentDate || league?.currentDate;
  const fixture = typeof fixtureOrId === 'string'
    ? (league?.schedule || []).find((entry) => entry?.id === fixtureOrId)
    : fixtureOrId;
  if (!currentDate || !fixture || fixture.date !== currentDate || fixture.status === 'completed') return false;
  return findTeam(league, fixture.homeId)?.managerType === 'human'
    && findTeam(league, fixture.awayId)?.managerType === 'human';
}

function emptyMatchday() {
  return {
    fixture: null,
    opponent: null,
    isToday: false,
    isHumanVsHuman: false,
    canSimulate: false,
    canOpenLobby: false,
  };
}

export function getMatchdayState(league, managerTeamId) {
  const currentDate = league?.gameSession?.currentDate || league?.currentDate;
  if (!league || !managerTeamId || !currentDate) return emptyMatchday();
  const team = findTeam(league, managerTeamId);
  if (!team) return emptyMatchday();

  const fixtures = (league.schedule || [])
    .filter((fixture) => (
      fixture
      && fixture.status !== 'completed'
      && fixture.date >= currentDate
      && (fixture.homeId === managerTeamId || fixture.awayId === managerTeamId)
    ))
    .sort((a, b) => a.date.localeCompare(b.date) || (Number(a.round) || 0) - (Number(b.round) || 0));

  const fixture = fixtures.find((entry) => entry.date === currentDate) || fixtures[0] || null;
  if (!fixture) return emptyMatchday();

  const isToday = fixture.date === currentDate;
  const homeTeam = findTeam(league, fixture.homeId);
  const awayTeam = findTeam(league, fixture.awayId);
  const isHumanVsHuman = homeTeam?.managerType === 'human' && awayTeam?.managerType === 'human';
  const opponentId = fixture.homeId === managerTeamId ? fixture.awayId : fixture.homeId;

  return {
    fixture,
    opponent: findTeam(league, opponentId),
    isToday,
    isHumanVsHuman,
    canSimulate: isToday && !isHumanVsHuman,
    canOpenLobby: isTodaysHumanFixture(league, fixture),
  };
}
