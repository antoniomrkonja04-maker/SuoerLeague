import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { renderCollectorPlayerCard, isHolo90Rating, mountSuperdesignUI } from '../src/superdesign-ui.mjs';
import { renderToppsFlipCard } from '../src/transfer-hub-view.mjs';
import { renderSquadView } from '../src/squad-view.mjs';
import { renderClubPageView } from '../src/club-page-view.mjs';
import { renderCalendarView } from '../src/calendar-view.mjs';
import { SQUAD_SLOTS } from '../src/squad-core.mjs';
import {
  extractPlayerIds,
  getPlayerFaceCandidates,
  renderPlayerPortrait,
  wirePlayerFaceFallbacks,
} from '../src/player-faces.mjs';
import { buildSchedule, simulateEntireSeason } from '../src/calendar-core.mjs';
import { completeSeasonForRollover } from './helpers/complete-season-for-rollover.mjs';
import { advanceToNextSeason, isSeasonReadyForRollover } from '../src/season-progression-core.mjs';

test('renderCollectorPlayerCard applies is-holo-90 only to scouted OVR >= 90 players in grid and compact variants', () => {
  assert.equal(isHolo90Rating(90), true);
  assert.equal(isHolo90Rating(97), true);
  assert.equal(isHolo90Rating(89), false);

  const mbappeGrid = renderCollectorPlayerCard({
    id: 'fm26-85139014',
    name: 'Kylian Mbappe',
    position: 'ST',
    rating: 97,
    club: 'Real Madrid',
    age: 27,
  });
  assert.match(mbappeGrid, /class="[^"]*sd-collector-card[^"]*is-holo-90/);
  assert.match(mbappeGrid, /data-holo-card="1"/);
  assert.doesNotMatch(mbappeGrid, /90\+ HOLO ICON/, 'holo hint badge retired on request');
  assert.match(mbappeGrid, /sl-player-portrait-img/);

  const sakaCompact = renderCollectorPlayerCard(
    {
      id: 'fm26-28122642',
      name: 'Bukayo Saka',
      position: 'RW',
      rating: 90,
      club: 'Arsenal',
    },
    { variant: 'compact' },
  );
  assert.match(sakaCompact, /class="[^"]*sd-collector-card is-compact is-holo-90/);
  assert.match(sakaCompact, /data-holo-card="1"/);
  assert.match(sakaCompact, /90\+ HOLO/);

  const odegaardGrid = renderCollectorPlayerCard({
    id: 'fm26-53095137',
    name: 'Martin Odegaard',
    position: 'CAM',
    rating: 89,
    club: 'Arsenal',
  });
  assert.doesNotMatch(odegaardGrid, /is-holo-90/);
  assert.doesNotMatch(odegaardGrid, /data-holo-card="1"/);
  assert.doesNotMatch(odegaardGrid, /90\+ HOLO ICON/);

  const foggedIcon = renderCollectorPlayerCard(
    {
      id: 'fm26-29179241',
      name: 'Erling Haaland',
      position: 'ST',
      rating: 92,
      club: 'Manchester City',
    },
    { isFullyScouted: false, displayedOvr: '87-94' },
  );
  assert.doesNotMatch(foggedIcon, /is-holo-90/);
  assert.doesNotMatch(foggedIcon, /data-holo-card="1"/);

  // Safe Node no-op for pointer controller
  const dispose = mountSuperdesignUI(null);
  assert.equal(typeof dispose, 'function');
});

test('renderToppsFlipCard applies is-holo-90 and cutout portrait for scouted 90+ OVR and omits holo below 90 or under Fog of War', () => {
  const holoTopps = renderToppsFlipCard({
    id: 'fm26-28049320',
    name: 'Harry Kane',
    clubName: 'FC Bayern',
    position: 'ST',
    rawRating: 94,
    displayedOvr: '94',
    isFullyScouted: true,
    age: 32,
  });
  assert.match(holoTopps, /class="[^"]*topps-flip-card[^"]*is-holo-90/);
  assert.match(holoTopps, /data-holo-card="1"/);
  assert.doesNotMatch(holoTopps, /90\+ HOLO ICON/, 'holo hint badge retired on request');
  assert.match(holoTopps, /sl-player-portrait-img/);

  const sub90Topps = renderToppsFlipCard({
    id: 'fm26-49039004',
    name: 'William Saliba',
    clubName: 'Arsenal',
    position: 'CB',
    rawRating: 88,
    displayedOvr: '88',
    isFullyScouted: true,
    age: 25,
  });
  assert.doesNotMatch(sub90Topps, /is-holo-90/);
  assert.doesNotMatch(sub90Topps, /data-holo-card="1"/);
  assert.match(sub90Topps, /sl-player-portrait-img/);

  const foggedTopps = renderToppsFlipCard({
    id: 'fm26-67217524',
    name: 'Rodri',
    clubName: 'Manchester City',
    position: 'CDM',
    rawRating: 90,
    displayedOvr: '86–92',
    isFullyScouted: false,
    age: 29,
  });
  assert.doesNotMatch(foggedTopps, /is-holo-90/);
  assert.doesNotMatch(foggedTopps, /data-holo-card="1"/);
});

test('renderSquadView renders fullscreen FUT pitch and bench cards without chemistry and applies is-holo-90 exclusively to OVR >= 90', () => {
  const html = renderSquadView({
    team: { id: 'real', name: 'Real Madrid' },
    roster: [
      { id: 'fm26-85139014', name: 'Kylian Mbappe', position: 'ST', rating: 97 },
      { id: 'fm26-18026122', name: 'Thibaut Courtois', position: 'GK', rating: 89 },
      { id: 'fm26-29232937', name: 'Jude Bellingham', position: 'CM', rating: 90 },
      { id: 'fm26-48042326', name: 'Aurelien Tchouameni', position: 'CDM', rating: 85 },
    ],
    squad: {
      formation: '4-3-3',
      starters: { ST: 'fm26-85139014', GK: 'fm26-18026122' },
    },
    slots: SQUAD_SLOTS,
    canEdit: true,
  });

  // 11 pitch slots + 2 bench players
  assert.equal((html.match(/class="squad-slot /g) ?? []).length, 11);
  assert.equal((html.match(/data-fut-flip="1"/g) ?? []).length, 4);

  // Exactly 2 players have OVR >= 90 (Mbappe 97 on pitch, Bellingham 90 on bench)
  const holoMatches = html.match(/data-holo-card="1"/g) ?? [];
  assert.equal(holoMatches.length, 2);
  assert.match(html, /is-holo-90/);

  // Courtois (89) and Tchouameni (85) get gold-rare, NOT is-holo-90
  assert.equal((html.match(/is-gold-rare/g) ?? []).length, 2);

  // Cutout portraits rendered for all 4 players
  assert.equal((html.match(/class="sl-player-portrait-img"/g) ?? []).length, 4);

  // "Ohne Chemie" requirement: zero chemistry links or chemistry KPIs
  assert.doesNotMatch(html, /Team-Chemie/i);
  assert.doesNotMatch(html, /fut-chem-line/i);
  assert.doesNotMatch(html, /Chemie-Linien/i);
});

test('renderClubPageView showcases collector cards with cutout portraits and is-holo-90 for 90+ stars', () => {
  const league = {
    season: '2026/27',
    teams: [{ id: 'bayern', name: 'FC Bayern', managerName: 'Host', managerType: 'human', budget: 180 }],
    draft: {
      picks: [
        { playerId: 'fm26-28049320', playerName: 'Harry Kane', position: 'ST', rating: 94, teamId: 'bayern', teamName: 'FC Bayern' },
        { playerId: 'fm26-28124579', playerName: 'Jamal Musiala', position: 'CAM', rating: 89, teamId: 'bayern', teamName: 'FC Bayern' },
      ],
    },
    schedule: [],
    matchHistory: [],
  };
  const pool = [
    { id: 'fm26-28049320', name: 'Harry Kane', position: 'ST', rating: 94, club: 'FC Bayern' },
    { id: 'fm26-28124579', name: 'Jamal Musiala', position: 'CAM', rating: 89, club: 'FC Bayern' },
  ];

  const overviewHtml = renderClubPageView({ league, teamId: 'bayern', activeTab: 'overview', playerPool: pool });
  assert.match(overviewHtml, /is-holo-90/);
  assert.match(overviewHtml, /sl-player-portrait-img/);

  const rosterHtml = renderClubPageView({ league, teamId: 'bayern', activeTab: 'roster', playerPool: pool });
  assert.equal((rosterHtml.match(/data-collector-card="1"/g) ?? []).length, 2);
  assert.equal((rosterHtml.match(/data-holo-card="1"/g) ?? []).length, 1);
});

test('renderPlayerPortrait renders cutout img + SVG bust fallback safely with strict HTML escaping and blocks unsafe schemes', () => {
  const ids = extractPlayerIds({ id: 'fm26-85139014', name: 'Kylian Mbappé' });
  assert.equal(ids.fmUid, '85139014');
  assert.equal(ids.normalizedName, 'kylian mbappe');

  const eaIds = extractPlayerIds({ id: 'fm26-fc-231443', name: 'Ousmane Dembélé' });
  assert.equal(eaIds.eaId, '231443');

  const candidates = getPlayerFaceCandidates({
    id: 'fm26-85139014',
    name: 'Kylian Mbappé',
    faceUrl: 'javascript:alert(1)',
  });
  assert.ok(candidates.length >= 2);
  assert.ok(candidates.some((u) => u.includes('face_85139014.png')));
  assert.ok(candidates.some((u) => u.includes('231747.png')));
  assert.ok(candidates.every((u) => u.startsWith('https://') || u.startsWith('/assets/faces/')));

  const xssHtml = renderPlayerPortrait(
    {
      id: 'fm26-29179241',
      name: '<script>alert("xss")</script>',
      faceUrl: 'https://sortitoutsi.b-cdn.net/uploads/face/face_29179241.png" onerror="alert(1)',
    },
    {
      className: 'custom-cls" onclick="alert(2)',
      size: 88,
      alt: '<img src=x onerror=alert(3)>',
    },
  );

  assert.match(xssHtml, /class="sl-player-portrait custom-cls&quot; onclick=&quot;alert\(2\)"/);
  assert.match(xssHtml, /style="--portrait-size:88px"/);
  assert.match(xssHtml, /class="sl-player-portrait-img"/);
  assert.match(xssHtml, /class="sl-player-portrait-fallback"/);
  assert.match(xssHtml, /alt="&lt;img src=x onerror=alert\(3\)&gt;"/);
  assert.doesNotMatch(xssHtml, /<script>/);
  assert.doesNotMatch(xssHtml, /" onclick="alert/);
  assert.doesNotMatch(xssHtml, /" onerror="alert/);

  // Generated wonderkid without external ID renders clean fallback state
  const regenHtml = renderPlayerPortrait({
    id: 'youth-2027-01',
    name: 'Matteo Brenner',
    isGeneratedTalent: true,
  });
  assert.match(regenHtml, /sl-player-portrait is-fallback/);
  assert.doesNotMatch(regenHtml, /sl-player-portrait-img/);
  assert.match(regenHtml, /sl-player-portrait-fallback/);

  // Safe no-op in Node when document is absent
  assert.equal(wirePlayerFaceFallbacks(null), false);
});

test('advanceToNextSeason completes two consecutive multi-season rollovers (2026/27 -> 2027/28 -> 2028/29) with Hall of Fame, aging, development, and fresh schedules', () => {
  const teams = Array.from({ length: 30 }, (_, idx) => ({
    id: `club-${idx + 1}`,
    name: `Club ${idx + 1}`,
    managerName: idx === 0 ? 'HostManager' : `CPU ${idx + 1}`,
    managerType: idx === 0 ? 'human' : 'cpu',
    budget: 150,
  }));

  const positions = ['GK', 'LB', 'CB', 'CB', 'RB', 'DM', 'CM', 'CM', 'LW', 'ST', 'RW', 'GK', 'CB', 'CM', 'ST', 'RW'];
  const players = [];
  const picks = [];

  for (let t = 0; t < teams.length; t += 1) {
    for (let s = 0; s < 16; s += 1) {
      const pid = `p-${t + 1}-${s + 1}`;
      const isYoungStar = t === 0 && s === 9;
      const isVeteran = t === 0 && s === 15;
      const player = {
        id: pid,
        name: isYoungStar ? 'Wonderkid Striker' : isVeteran ? 'Veteran Legend' : `Player ${t + 1}-${s + 1}`,
        position: positions[s],
        rating: isYoungStar ? 82 : isVeteran ? 85 : 75 + (s % 8),
        potential: isYoungStar ? 93 : 85,
        age: isYoungStar ? 19 : isVeteran ? 34 : 24 + (s % 5),
        club: teams[t].name,
      };
      players.push(player);
      picks.push({
        playerId: player.id,
        playerName: player.name,
        position: player.position,
        rating: player.rating,
        age: player.age,
        teamId: teams[t].id,
        teamName: teams[t].name,
        managerName: teams[t].managerName,
        number: picks.length + 1,
        round: s + 1,
      });
    }
  }

  let currentPlayers = structuredClone(players);
  let currentLeague = {
    name: 'Super League',
    season: '2026/27',
    adminName: 'HostManager',
    currentDate: '2026-07-31',
    teams,
    draft: { order: teams.map((t) => t.id), picks },
    schedule: buildSchedule(teams, '2026-08-01', '2026/27'),
    matchHistory: [],
    squads: {},
    contracts: {},
  };

  assert.equal(isSeasonReadyForRollover(currentLeague), false);
  const premature = advanceToNextSeason(currentLeague, currentPlayers, { isHost: true });
  assert.ok(premature.error);

  // Simulate full 2026/27 season (870 matches)
  const simS1 = completeSeasonForRollover(currentLeague, { playerPool: currentPlayers });
  assert.equal(simS1.error, undefined);
  currentLeague = simS1.league;
  assert.equal(isSeasonReadyForRollover(currentLeague), true);

  // Calendar view exposes advance-next-season CTA once regular season finishes
  const readyCalHtml = renderCalendarView({
    league: currentLeague,
    activeManager: teams[0],
    isHost: true,
    playerPool: currentPlayers,
  });
  assert.match(readyCalHtml, /data-action="advance-next-season"/);

  // Non-host cannot trigger rollover
  const blockedNonHost = advanceToNextSeason(currentLeague, currentPlayers, { isHost: false });
  assert.match(blockedNonHost.error, /Host/i);

  // Rollover 1: 2026/27 -> 2027/28
  const roll1 = advanceToNextSeason(currentLeague, currentPlayers, { isHost: true, seed: 'rollover-s1' });
  assert.equal(roll1.error, undefined);
  assert.equal(roll1.league.season, '2027/28');
  assert.equal(roll1.league.currentDate, '2027-07-01');
  assert.equal(roll1.league.schedule.length, 870);
  assert.equal(roll1.league.schedule[0].date, '2027-08-01');
  assert.equal(roll1.league.matchHistory.length, 0);
  assert.equal(roll1.league.seasonHistory.length, 1);
  assert.equal(roll1.league.seasonHistory[0].season, '2026/27');
  assert.ok(roll1.league.seasonHistory[0].leagueChampion?.teamName);
  assert.ok(roll1.league.seasonHistory[0].knockoutChampion?.teamName);
  assert.ok(roll1.league.seasonHistory[0].topScorer?.playerName);
  assert.ok(roll1.summary.youthIntakeCount >= 18 && roll1.summary.youthIntakeCount <= 24);

  const wonderkidAfterS1 = roll1.players.find((p) => p.id === 'p-1-10');
  assert.ok(wonderkidAfterS1);
  assert.equal(wonderkidAfterS1.age, 20);
  assert.ok(wonderkidAfterS1.rating > 82, `Expected U23 high-potential wonderkid to grow above 82, got ${wonderkidAfterS1.rating}`);

  // Simulate full 2027/28 season (870 matches) and Rollover 2: 2027/28 -> 2028/29
  const simS2 = completeSeasonForRollover(roll1.league, { playerPool: roll1.players });
  assert.equal(simS2.error, undefined);
  assert.equal(simS2.league.matchHistory.length, 870);
  assert.equal(isSeasonReadyForRollover(simS2.league), true);

  const roll2 = advanceToNextSeason(simS2.league, roll1.players, { isHost: true, seed: 'rollover-s2' });
  assert.equal(roll2.error, undefined);
  assert.equal(roll2.league.season, '2028/29');
  assert.equal(roll2.league.currentDate, '2028-07-01');
  assert.equal(roll2.league.schedule.length, 870);
  assert.equal(roll2.league.schedule[0].date, '2028-08-01');
  assert.equal(roll2.league.matchHistory.length, 0);
  assert.equal(roll2.league.seasonHistory.length, 2);
  assert.deepEqual(
    roll2.league.seasonHistory.map((h) => h.season),
    ['2026/27', '2027/28'],
  );

  const wonderkidAfterS2 = roll2.players.find((p) => p.id === 'p-1-10');
  assert.ok(wonderkidAfterS2);
  assert.equal(wonderkidAfterS2.age, 21);
  assert.ok(wonderkidAfterS2.rating >= wonderkidAfterS1.rating);

  // Every club still maintains at least 14 playable roster picks across 2 full off-seasons
  for (const team of roll2.league.teams) {
    const count = roll2.league.draft.picks.filter((pk) => pk.teamId === team.id).length;
    assert.ok(count >= 14, `Expected ${team.id} to retain >= 14 players after 2 seasons, got ${count}`);
  }

  // Calendar view renders Hall of Fame entries for both archived seasons
  const s3CalHtml = renderCalendarView({
    league: roll2.league,
    activeManager: roll2.league.teams[0],
    isHost: true,
    playerPool: roll2.players,
  });
  assert.match(s3CalHtml, /2026\/27/);
  assert.match(s3CalHtml, /2027\/28/);
});

test('index.html links Superdesign and FUT SquadHub stylesheets and defines 90+ holo & cutout portrait rules', async () => {
  const [indexHtml, superCss, futCss] = await Promise.all([
    readFile(new URL('../index.html', import.meta.url), 'utf8'),
    readFile(new URL('../styles-superdesign.css', import.meta.url), 'utf8'),
    readFile(new URL('../styles-fut-squad.css', import.meta.url), 'utf8'),
  ]);

  assert.match(indexHtml, /href="\/styles-superdesign\.css"/);
  assert.match(indexHtml, /href="\/styles-fut-squad\.css"/);
  assert.match(superCss, /\.is-holo-90/);
  assert.match(superCss, /\.sl-player-portrait-img/);
  assert.match(superCss, /\.sl-player-portrait\.is-fallback/);
  assert.match(futCss, /\.fut-card\.is-holo-90/);
});
