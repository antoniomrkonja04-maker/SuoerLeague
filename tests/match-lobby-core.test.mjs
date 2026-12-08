import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLauncherDeepLink,
  buildMatchSquadPackage,
  confirmLobbyResult,
  createMatchLobby,
  disputeLobbyResult,
  isLobbyPlayable,
  joinMatchLobbyByCode,
  normalizeLobbyCode,
  parseSpectatorEmbed,
  resolveDisputedLobby,
  setLobbyHostSide,
  startLobbyMatch,
  submitLobbyResult,
  toggleLobbyReady,
  updateLobbyLinks,
} from '../src/match-lobby-core.mjs';

function makeLeague() {
  return {
    name: 'Super League',
    season: '2026/27',
    adminName: 'Admin',
    currentDate: '2026-08-12',
    teams: [
      { id: 'real', name: 'Real Madrid', managerName: 'Admin', managerType: 'human' },
      { id: 'arsenal', name: 'FC Arsenal', managerName: 'Lukas', managerType: 'human' },
      { id: 'bayern', name: 'FC Bayern', managerName: 'Jonas', managerType: 'human' },
    ],
    draft: {
      picks: [
        { playerId: 'p1', playerName: 'Kylian Mbappé', position: 'ST', rating: 92, teamId: 'real', teamName: 'Real Madrid' },
        { playerId: 'p2', playerName: 'Bukayo Saka', position: 'RW', rating: 89, teamId: 'arsenal', teamName: 'FC Arsenal' },
      ],
    },
    schedule: [
      { id: 'fix-1', round: 1, date: '2026-08-12', homeId: 'real', awayId: 'arsenal', status: 'scheduled' },
    ],
    matchHistory: [],
    squads: {},
  };
}

test('full Online-Lobby lifecycle: create -> code join -> spectator -> host swap -> ready -> live -> dual-confirmed result', () => {
  let league = makeLeague();

  const created = createMatchLobby(league, {
    fixtureId: 'fix-1',
    creatorTeamId: 'real',
    hostSide: 'home',
    seed: 'test-seed-1',
  });
  assert.equal(created.error, undefined);
  assert.match(created.lobby.code, /^SL-[A-Z2-9]{4}$/);
  assert.equal(created.lobby.joined.home, true);
  assert.equal(created.lobby.joined.away, false);
  league = created.league;
  const lobbyId = created.lobby.id;
  const code = created.lobby.code;

  // Away manager joins using lowercase/unformatted code
  const awayJoin = joinMatchLobbyByCode(league, code.toLowerCase().replace('-', ''), 'arsenal');
  assert.equal(awayJoin.error, undefined);
  assert.equal(awayJoin.joinedAs, 'away');
  assert.equal(awayJoin.lobby.joined.away, true);
  league = awayJoin.league;

  // Third manager joins using same code -> automatically becomes spectator
  const specJoin = joinMatchLobbyByCode(league, code, 'bayern');
  assert.equal(specJoin.error, undefined);
  assert.equal(specJoin.joinedAs, 'spectator');
  assert.deepEqual(specJoin.lobby.spectatorIds, ['bayern']);
  league = specJoin.league;

  // Swap host to away (better upload) + set Parsec & YouTube spectator link
  const swapped = setLobbyHostSide(league, lobbyId, 'away', 'real');
  assert.equal(swapped.error, undefined);
  assert.equal(swapped.lobby.hostSide, 'away');
  assert.equal(swapped.lobby.hostTeamId, 'arsenal');
  league = swapped.league;

  const linked = updateLobbyLinks(league, lobbyId, {
    parsecLink: 'https://parsec.app/g/abc123',
    spectatorUrl: 'https://youtu.be/dQw4w9WgXcQ',
  }, 'arsenal');
  assert.equal(linked.error, undefined);
  league = linked.league;

  const embed = parseSpectatorEmbed(linked.lobby.spectatorUrl, '127.0.0.1');
  assert.equal(embed.provider, 'youtube');
  assert.match(embed.embedUrl, /youtube-nocookie\.com\/embed\/dQw4w9WgXcQ/);

  // Cannot start before both are ready
  const earlyStart = startLobbyMatch(league, lobbyId, 'arsenal');
  assert.ok(earlyStart.error);

  // Ready check
  const r1 = toggleLobbyReady(league, lobbyId, 'real');
  assert.equal(r1.bothReady, false);
  league = r1.league;

  const r2 = toggleLobbyReady(league, lobbyId, 'arsenal');
  assert.equal(r2.bothReady, true);
  assert.equal(r2.lobby.status, 'ready');
  league = r2.league;

  // Start match -> live
  const started = startLobbyMatch(league, lobbyId, 'arsenal');
  assert.equal(started.error, undefined);
  assert.equal(started.lobby.status, 'live');
  league = started.league;

  // Launcher deep link & squad pack
  const deepLink = buildLauncherDeepLink(started.lobby, 'arsenal', 'http://127.0.0.1:3000');
  assert.match(deepLink, /^superleague:\/\/launch\?/);
  assert.match(deepLink, /role=host/);

  const pack = buildMatchSquadPackage(league, started.lobby, []);
  assert.equal(pack.schema, 'super-league-match-pack-v1');
  assert.equal(pack.hostSide, 'away');
  assert.equal(pack.home.teamName, 'Real Madrid');

  // Home submits result -> result_pending
  const sub = submitLobbyResult(league, lobbyId, 'real', { homeScore: 3, awayScore: 2, scorersNote: 'Mbappé 2x' });
  assert.equal(sub.error, undefined);
  assert.equal(sub.finalized, false);
  assert.equal(sub.lobby.status, 'result_pending');
  league = sub.league;

  // Away confirms -> completed + persisted to schedule & matchHistory
  const conf = confirmLobbyResult(league, lobbyId, 'arsenal');
  assert.equal(conf.error, undefined);
  assert.equal(conf.finalized, true);
  assert.equal(conf.lobby.status, 'completed');
  assert.equal(conf.league.schedule[0].status, 'completed');
  assert.equal(conf.league.schedule[0].homeScore, 3);
  assert.equal(conf.league.schedule[0].awayScore, 2);
  assert.equal(conf.league.matchHistory.length, 1);
});

test('free 1v1 online-friendly lobby can be created, played, and completed on any day without touching schedule', () => {
  const baseLeague = makeLeague();
  baseLeague.lowerTiers = [
    {
      tier: 2,
      name: '2. Liga',
      teams: [{ id: 'hsv', name: 'Hamburger SV', managerName: 'CPU', managerType: 'cpu' }],
      schedule: [],
    },
  ];
  const created = createMatchLobby(baseLeague, {
    homeTeamId: 'real',
    awayTeamId: 'arsenal',
    creatorTeamId: 'real',
    parsecLink: 'https://parsec.app/g/free1v1',
    seed: 'free-1v1',
  });
  assert.equal(created.error, undefined);
  assert.equal(created.lobby.isFriendly, true);
  assert.equal(created.lobby.fixtureId, '');
  assert.equal(created.lobby.round, null);
  assert.equal(isLobbyPlayable(created.league, created.lobby), true);

  let league = created.league;
  const lobbyId = created.lobby.id;
  const joined = joinMatchLobbyByCode(league, created.lobby.code, 'arsenal');
  assert.equal(joined.error, undefined);
  assert.equal(joined.joinedAs, 'away');
  league = joined.league;

  league = toggleLobbyReady(league, lobbyId, 'real').league;
  league = toggleLobbyReady(league, lobbyId, 'arsenal').league;
  const started = startLobbyMatch(league, lobbyId, 'real');
  assert.equal(started.error, undefined);
  assert.equal(started.lobby.status, 'live');
  league = started.league;

  league = submitLobbyResult(league, lobbyId, 'real', { homeScore: 2, awayScore: 1 }).league;
  const confirmed = confirmLobbyResult(league, lobbyId, 'arsenal');
  assert.equal(confirmed.error, undefined);
  assert.equal(confirmed.finalized, true);
  assert.equal(confirmed.lobby.status, 'completed');
  assert.equal(isLobbyPlayable(confirmed.league, confirmed.lobby), false);
  assert.equal(confirmed.league.schedule[0].status, 'scheduled');
  assert.equal(confirmed.league.matchHistory.length, 1);
  assert.equal(confirmed.league.matchHistory[0].type, 'online-friendly');
  assert.equal(confirmed.league.matchHistory[0].homeScore, 2);
  assert.equal(confirmed.league.matchHistory[0].awayScore, 1);

  // Cross-tier friendly also works
  const crossTier = createMatchLobby(baseLeague, {
    homeTeamId: 'real',
    awayTeamId: 'hsv',
    creatorTeamId: 'real',
  });
  assert.equal(crossTier.error, undefined);
  assert.equal(crossTier.lobby.awayTeamName, 'Hamburger SV');
});

test('upcoming 1v1 league fixture and human-vs-CPU official fixture can be played 1v1 online anytime, while completed fixtures stay blocked', () => {
  // Upcoming fixture (date != currentDate)
  const futureLeague = makeLeague();
  futureLeague.schedule[0].date = '2026-08-20';
  const futureCreated = createMatchLobby(futureLeague, { fixtureId: 'fix-1', creatorTeamId: 'real' });
  assert.equal(futureCreated.error, undefined);
  assert.equal(isLobbyPlayable(futureCreated.league, futureCreated.lobby), true);
  let fl = joinMatchLobbyByCode(futureCreated.league, futureCreated.lobby.code, 'arsenal').league;
  fl = toggleLobbyReady(fl, futureCreated.lobby.id, 'real').league;
  fl = toggleLobbyReady(fl, futureCreated.lobby.id, 'arsenal').league;
  fl = startLobbyMatch(fl, futureCreated.lobby.id, 'real').league;
  fl = submitLobbyResult(fl, futureCreated.lobby.id, 'real', { homeScore: 1, awayScore: 0 }).league;
  const futureDone = confirmLobbyResult(fl, futureCreated.lobby.id, 'arsenal');
  assert.equal(futureDone.error, undefined);
  assert.equal(futureDone.league.schedule[0].status, 'completed');
  assert.equal(futureDone.league.schedule[0].homeScore, 1);

  // Human-vs-CPU official fixture where a friend joins by code to control the CPU side
  const cpuLeague = makeLeague();
  cpuLeague.teams.find((team) => team.id === 'arsenal').managerType = 'cpu';
  const cpuCreated = createMatchLobby(cpuLeague, { fixtureId: 'fix-1', creatorTeamId: 'real' });
  assert.equal(cpuCreated.error, undefined);
  const friendJoin = joinMatchLobbyByCode(cpuCreated.league, cpuCreated.lobby.code, 'bayern');
  assert.equal(friendJoin.error, undefined);
  assert.equal(friendJoin.joinedAs, 'away');
  let cl = friendJoin.league;
  cl = toggleLobbyReady(cl, cpuCreated.lobby.id, 'real').league;
  cl = toggleLobbyReady(cl, cpuCreated.lobby.id, 'bayern').league;
  const cpuStarted = startLobbyMatch(cl, cpuCreated.lobby.id, 'real');
  assert.equal(cpuStarted.error, undefined);
  cl = submitLobbyResult(cpuStarted.league, cpuCreated.lobby.id, 'real', { homeScore: 4, awayScore: 2 }).league;
  const cpuDone = confirmLobbyResult(cl, cpuCreated.lobby.id, 'bayern');
  assert.equal(cpuDone.error, undefined);
  assert.equal(cpuDone.league.schedule[0].status, 'completed');
  assert.equal(cpuDone.league.schedule[0].homeScore, 4);
  assert.equal(cpuDone.league.schedule[0].awayScore, 2);

  // Completed fixture cannot open a new lobby or accept actions
  const completedLeague = makeLeague();
  completedLeague.schedule[0].status = 'completed';
  assert.ok(createMatchLobby(completedLeague, { fixtureId: 'fix-1', creatorTeamId: 'real' }).error);
  assert.ok(joinMatchLobbyByCode(cpuDone.league, cpuCreated.lobby.code, 'bayern').error);
});

test('disputed result can be resolved by league host and rejects invalid URLs', () => {
  let league = makeLeague();
  const created = createMatchLobby(league, { fixtureId: 'fix-1', creatorTeamId: 'real', seed: 'disp-1' });
  league = created.league;
  const lobbyId = created.lobby.id;

  const badUrl = updateLobbyLinks(league, lobbyId, { parsecLink: 'javascript:alert(1)' }, 'real');
  assert.ok(badUrl.error);

  const sub = submitLobbyResult(league, lobbyId, 'real', { homeScore: 4, awayScore: 0 });
  league = sub.league;

  const disp = disputeLobbyResult(league, lobbyId, 'arsenal', 'Es stand 2:2');
  assert.equal(disp.lobby.status, 'disputed');
  league = disp.league;

  // Non-host cannot resolve
  const nonHost = resolveDisputedLobby(league, lobbyId, 'arsenal', { homeScore: 2, awayScore: 2 });
  assert.ok(nonHost.error);

  // Host resolves
  const resolved = resolveDisputedLobby(league, lobbyId, 'real', { homeScore: 2, awayScore: 2 });
  assert.equal(resolved.error, undefined);
  assert.equal(resolved.lobby.status, 'completed');
  assert.equal(resolved.league.schedule[0].homeScore, 2);
  assert.equal(resolved.league.schedule[0].awayScore, 2);
  assert.equal(normalizeLobbyCode('sl7k3q'), 'SL-7K3Q');
});
