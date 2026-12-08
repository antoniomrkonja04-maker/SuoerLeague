import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  buildSeasonRecapData,
  clearSeasonRecapState,
  createSeasonRecapGate,
  extractSeasonTrophyRecords,
  getSeasonRecapGateStatus,
  mergeSeasonTrophyRecords,
  SEASON_RECAP_STAGES,
  setSeasonRecapStep,
  toggleSeasonRecapReady,
} from '../src/season-recap-core.mjs';
import {
  renderSeasonRecapGateBanner,
  renderSeasonRecapOverlay,
} from '../src/season-recap-view.mjs';
import {
  mountBallonDor3D,
  renderBallonDorFallbackSvg,
  unmountAllBallonDor3D,
  unmountBallonDor3D,
} from '../src/ballon-dor-3d.mjs';
import { ensureLeagueTiers, simulateAllLowerTiersSeason } from '../src/tiers-core.mjs';

function buildFixtureLeague() {
  const teams = [
    { id: 't-arsenal', name: 'Arsenal', code: 'ARS', country: 'eng', accentColor: '#ef4444', managerName: 'Admin', managerType: 'human', budget: 160 },
    { id: 't-bayern', name: 'Bayern München', code: 'FCB', country: 'ger', accentColor: '#dc2626', managerName: 'Lukas', managerType: 'human', budget: 165 },
    { id: 't-real', name: 'Real Madrid', code: 'RMA', country: 'esp', accentColor: '#f8fafc', managerName: 'CPU 1', managerType: 'cpu', budget: 180 },
    { id: 't-underdog', name: 'Atalanta Bergamo', code: 'ATA', country: 'ita', accentColor: '#2563eb', managerName: 'CPU 2', managerType: 'cpu', budget: 110 },
    { id: 't-inter', name: 'Inter Mailand', code: 'INT', country: 'ita', accentColor: '#1d4ed8', managerName: 'CPU 3', managerType: 'cpu', budget: 150 },
    { id: 't-psg', name: 'Paris Saint-Germain', code: 'PSG', country: 'fra', accentColor: '#1e3a8a', managerName: 'CPU 4', managerType: 'cpu', budget: 175 },
  ];

  const players = [
    // Arsenal (strong roster ~88 OVR)
    { id: 'p-saka', name: 'Bukayo Saka', position: 'RW', rating: 90, baseRating: 88, age: 24, potential: 92, teamId: 't-arsenal', club: 'Arsenal' },
    { id: 'p-raya', name: 'David Raya', position: 'GK', rating: 86, baseRating: 85, age: 29, potential: 87, teamId: 't-arsenal', club: 'Arsenal' },
    { id: 'p-odegaard', name: 'Martin Ødegaard', position: 'CAM', rating: 89, baseRating: 89, age: 27, potential: 90, teamId: 't-arsenal', club: 'Arsenal' },

    // Bayern (strong roster ~89 OVR)
    { id: 'p-kane', name: 'Harry Kane', position: 'ST', rating: 92, baseRating: 91, age: 32, potential: 92, teamId: 't-bayern', club: 'Bayern München' },
    { id: 'p-musiala', name: 'Jamal Musiala', position: 'CAM', rating: 90, baseRating: 88, age: 23, potential: 94, teamId: 't-bayern', club: 'Bayern München' },
    { id: 'p-neuer', name: 'Manuel Neuer', position: 'GK', rating: 86, baseRating: 86, age: 39, potential: 86, teamId: 't-bayern', club: 'Bayern München' },

    // Real Madrid (strong roster ~90 OVR)
    { id: 'p-mbappe', name: 'Kylian Mbappé', position: 'ST', rating: 93, baseRating: 92, age: 27, potential: 94, teamId: 't-real', club: 'Real Madrid' },
    { id: 'p-courtois', name: 'Thibaut Courtois', position: 'GK', rating: 90, baseRating: 90, age: 33, potential: 90, teamId: 't-real', club: 'Real Madrid' },

    // Atalanta (underdog roster ~77 OVR, finishes #2 -> Most Improved Team!)
    { id: 'p-breakout', name: 'Matteo Ruggeri', position: 'LW', rating: 82, baseRating: 76, age: 21, potential: 88, teamId: 't-underdog', club: 'Atalanta Bergamo' },
    { id: 'p-carnesecchi', name: 'Marco Carnesecchi', position: 'GK', rating: 80, baseRating: 78, age: 25, potential: 85, teamId: 't-underdog', club: 'Atalanta Bergamo' },

    // Inter & PSG (strong rosters ~86-88 OVR finishing lower)
    { id: 'p-lautaro', name: 'Lautaro Martínez', position: 'ST', rating: 89, baseRating: 89, age: 28, potential: 90, teamId: 't-inter', club: 'Inter Mailand' },
    { id: 'p-sommer', name: 'Yann Sommer', position: 'GK', rating: 87, baseRating: 87, age: 36, potential: 87, teamId: 't-inter', club: 'Inter Mailand' },
    { id: 'p-dembele', name: 'Ousmane Dembélé', position: 'RW', rating: 88, baseRating: 88, age: 28, potential: 89, teamId: 't-psg', club: 'Paris Saint-Germain' },
    { id: 'p-donnarumma', name: 'Gianluigi Donnarumma', position: 'GK', rating: 89, baseRating: 89, age: 27, potential: 91, teamId: 't-psg', club: 'Paris Saint-Germain' },
  ];

  const picks = players.map((p, idx) => {
    const team = teams.find((t) => t.id === p.teamId);
    return {
      playerId: p.id,
      playerName: p.name,
      position: p.position,
      rating: p.rating,
      baseRating: p.baseRating,
      age: p.age,
      teamId: p.teamId,
      teamName: team.name,
      number: idx + 1,
      round: 1,
    };
  });

  // Match history:
  // - Arsenal dominates (6 wins, 5 clean sheets for Raya)
  // - Atalanta (underdog OVR 77) finishes 2nd (4 wins, 1 draw, 1 loss)
  // - Real Madrid, Bayern, Inter, PSG finish lower
  const matchHistory = [
    { fixtureId: 'm-1', round: 1, homeId: 't-arsenal', awayId: 't-bayern', homeScore: 2, awayScore: 0 },
    { fixtureId: 'm-2', round: 1, homeId: 't-arsenal', awayId: 't-real', homeScore: 3, awayScore: 0 },
    { fixtureId: 'm-3', round: 2, homeId: 't-arsenal', awayId: 't-inter', homeScore: 1, awayScore: 0 },
    { fixtureId: 'm-4', round: 2, homeId: 't-arsenal', awayId: 't-psg', homeScore: 2, awayScore: 0 },
    { fixtureId: 'm-5', round: 3, homeId: 't-arsenal', awayId: 't-underdog', homeScore: 2, awayScore: 0 },
    { fixtureId: 'm-6', round: 3, homeId: 't-underdog', awayId: 't-bayern', homeScore: 2, awayScore: 1 },
    { fixtureId: 'm-7', round: 4, homeId: 't-underdog', awayId: 't-real', homeScore: 3, awayScore: 1 },
    { fixtureId: 'm-8', round: 4, homeId: 't-underdog', awayId: 't-inter', homeScore: 2, awayScore: 0 },
    { fixtureId: 'm-9', round: 5, homeId: 't-underdog', awayId: 't-psg', homeScore: 1, awayScore: 0 },
    { fixtureId: 'm-10', round: 5, homeId: 't-bayern', awayId: 't-real', homeScore: 3, awayScore: 2 },
    { fixtureId: 'm-11', round: 6, homeId: 't-real', awayId: 't-inter', homeScore: 2, awayScore: 1 },
    { fixtureId: 'm-12', round: 6, homeId: 't-psg', awayId: 't-inter', homeScore: 1, awayScore: 1 },
  ];

  // Deliberately set cleanSheets: 0 on GKs in playerStats to verify fixture-based clean sheet derivation!
  const playerStats = {
    'p-saka': { playerId: 'p-saka', playerName: 'Bukayo Saka', teamId: 't-arsenal', position: 'RW', rating: 90, matches: 40, goals: 28, assists: 14, cleanSheets: 0, motmCount: 11, averageRating: 8.18 },
    'p-odegaard': { playerId: 'p-odegaard', playerName: 'Martin Ødegaard', teamId: 't-arsenal', position: 'CAM', rating: 89, matches: 39, goals: 12, assists: 24, cleanSheets: 0, motmCount: 7, averageRating: 7.82 },
    'p-raya': { playerId: 'p-raya', playerName: 'David Raya', teamId: 't-arsenal', position: 'GK', rating: 86, matches: 5, goals: 0, assists: 0, cleanSheets: 0, motmCount: 2, averageRating: 7.45 },
    'p-kane': { playerId: 'p-kane', playerName: 'Harry Kane', teamId: 't-bayern', position: 'ST', rating: 92, matches: 42, goals: 39, assists: 8, cleanSheets: 0, motmCount: 8, averageRating: 7.75 },
    'p-mbappe': { playerId: 'p-mbappe', playerName: 'Kylian Mbappé', teamId: 't-real', position: 'ST', rating: 93, matches: 38, goals: 31, assists: 9, cleanSheets: 0, motmCount: 6, averageRating: 7.62 },
    'p-breakout': { playerId: 'p-breakout', playerName: 'Matteo Ruggeri', teamId: 't-underdog', position: 'LW', rating: 82, matches: 38, goals: 17, assists: 13, cleanSheets: 0, motmCount: 7, averageRating: 7.74 },
    'p-carnesecchi': { playerId: 'p-carnesecchi', playerName: 'Marco Carnesecchi', teamId: 't-underdog', position: 'GK', rating: 80, matches: 5, goals: 0, assists: 0, cleanSheets: 0, motmCount: 1, averageRating: 7.21 },
  };

  const playerMatchStats = {
    'p-breakout': { appearances: 38, goals: 17, assists: 13, motmCount: 7, matchXp: 420, matchBoost: 6 },
    'p-saka': { appearances: 40, goals: 28, assists: 14, motmCount: 11, matchXp: 300, matchBoost: 2 },
  };

  let league = {
    name: 'European Super League',
    season: '2026/27',
    currentDate: '2027-05-30',
    teams,
    draft: { order: teams.map((t) => t.id), picks, completed: true },
    schedule: matchHistory.map((m) => ({ ...m, id: m.fixtureId, status: 'completed', date: '2027-05-10' })),
    matchHistory,
    playerStats,
    playerMatchStats,
    knockout: {
      champion: {
        teamId: 't-arsenal',
        teamName: 'Arsenal',
        seed: 1,
        runnerUpTeamId: 't-bayern',
        runnerUpTeamName: 'Bayern München',
      },
    },
    trophyCabinet: [],
  };

  league = ensureLeagueTiers(league).league;
  league = simulateAllLowerTiersSeason(league).league;
  return { league, players };
}

test('Two-stage all-human Ready Gate synchronizes Recap entry and Next Season advancement', () => {
  const { league: baseLeague, players } = buildFixtureLeague();

  // Initial status before gate creation
  const initial = getSeasonRecapGateStatus(baseLeague, 't-arsenal');
  assert.equal(initial.totalHumans, 2);
  assert.equal(initial.isOpen, false);
  assert.equal(initial.enterRecap.readyCount, 0);
  assert.equal(initial.readyForNextSeason, false);

  // CPU team cannot mark ready
  const cpuErr = toggleSeasonRecapReady(baseLeague, 't-real', { stage: 'enter-recap', players });
  assert.ok(cpuErr.error);

  // Stage 1: Manager 1 creates/marks ready -> 1/2 ready, recap still closed!
  const step1 = createSeasonRecapGate(baseLeague, {
    stage: 'enter-recap',
    actorTeamId: 't-arsenal',
    players,
  });
  assert.ok(!step1.error);
  assert.equal(step1.openedRecap, false);
  assert.equal(step1.status.enterRecap.readyCount, 1);
  assert.equal(step1.status.enterRecap.totalRequired, 2);
  assert.equal(step1.status.isOpen, false);
  assert.equal(Boolean(step1.league.activeSeasonRecap?.open), false);

  // Manager 1 can toggle off before everyone is ready
  const toggledOff = toggleSeasonRecapReady(step1.league, 't-arsenal', { stage: 'enter-recap', players });
  assert.equal(toggledOff.status.enterRecap.readyCount, 0);

  // Manager 1 marks ready again -> 1/2
  const m1Again = toggleSeasonRecapReady(toggledOff.league, 't-arsenal', { stage: 'enter-recap', players });
  assert.equal(m1Again.status.enterRecap.readyCount, 1);
  assert.equal(m1Again.openedRecap, false);

  // Manager 2 marks ready -> 2/2 -> opens league.activeSeasonRecap synchronously for everyone!
  const m2Ready = toggleSeasonRecapReady(m1Again.league, 't-bayern', { stage: 'enter-recap', players });
  assert.equal(m2Ready.openedRecap, true);
  assert.equal(m2Ready.readyForRecap, true);
  assert.equal(m2Ready.readyForNextSeason, false);
  assert.equal(m2Ready.league.activeSeasonRecap?.open, true);
  assert.equal(m2Ready.league.activeSeasonRecap?.stepIndex, 0);
  assert.ok(Array.isArray(m2Ready.league.trophyCabinet) && m2Ready.league.trophyCabinet.length >= 7);

  // Navigate ceremony step to Ballon d'Or finale (index 8)
  const atFinale = setSeasonRecapStep(m2Ready.league, 8);
  assert.equal(atFinale.activeSeasonRecap.stepIndex, 8);

  // Stage 2: Manager 1 presses "Bereit für nächste Saison" -> 1/2 (not ready yet)
  const next1 = toggleSeasonRecapReady(atFinale, 't-arsenal', { stage: 'next-season', players });
  assert.equal(next1.readyForNextSeason, false);
  assert.equal(next1.status.nextSeason.readyCount, 1);

  // Stage 2: Manager 2 presses "Bereit für nächste Saison" -> 2/2 -> readyForNextSeason: true!
  const next2 = toggleSeasonRecapReady(next1.league, 't-bayern', { stage: 'next-season', players });
  assert.equal(next2.readyForNextSeason, true);
  assert.equal(next2.status.nextSeason.allReady, true);

  // Clear state after season rollover
  const cleared = clearSeasonRecapState(next2.league);
  assert.equal(cleared.activeSeasonRecap, undefined);
  assert.equal(cleared.seasonRecapGate, undefined);
});

test('buildSeasonRecapData computes all 9 ceremony stages in exact order with accurate awards', () => {
  const { league, players } = buildFixtureLeague();
  const data = buildSeasonRecapData(league, players);

  // Exact 9 stages in exact required order
  assert.deepEqual(data.stageOrder, [
    'welcome',
    'promoted-tier2',
    'promoted-tier1',
    'assists-cleansheets',
    'most-improved-team',
    'most-improved-player',
    'top-scorer',
    'champions',
    'ballon-dor',
  ]);
  assert.equal(SEASON_RECAP_STAGES.length, 9);

  // 1. Welcome
  assert.equal(data.welcome.kicker, 'SAISON 2026/27 · OFFIZIELLE GALA');
  assert.equal(data.welcome.stats.matchesPlayed, 772, 'Recap includes 12 top-tier results and 760 lower-tier results.');

  // 2 & 3. Promoted Tier 2 (Tier 3 -> Tier 2) and Promoted Tier 1 (Tier 2 -> Tier 1)
  assert.equal(data.promotedTier2.teams.length, 3);
  assert.equal(data.promotedTier2.teams[0].via, 'direct');
  assert.equal(data.promotedTier2.teams[1].via, 'direct');
  assert.equal(data.promotedTier2.teams[2].via, 'aufstiegsspiele');

  assert.equal(data.promotedTier1.teams.length, 3);
  assert.equal(data.promotedTier1.teams[0].via, 'direct');
  assert.equal(data.promotedTier1.teams[1].via, 'direct');
  assert.equal(data.promotedTier1.teams[2].via, 'aufstiegsspiele');

  // 4. Assists + Golden Glove (derived from fixtures with 0 goals conceded!)
  assert.equal(data.assistsCleanSheets.topAssister.playerId, 'p-odegaard');
  assert.equal(data.assistsCleanSheets.topAssister.assists, 24);
  assert.ok(data.assistsCleanSheets.goldenGlove.playerId, 'Golden Glove should include a goalkeeper from the three-tier season.');
  assert.ok(data.assistsCleanSheets.goldenGlove.cleanSheets >= 5);

  // 5. Most Improved Team (underdog Atalanta outperforming roster OVR)
  const allClubIds = new Set([
    ...league.teams.map((team) => team.id),
    ...Object.values(league.lowerTiers.tiers).flatMap((tier) => tier.teams.map((team) => team.id)),
  ]);
  assert.ok(allClubIds.has(data.mostImprovedTeam.winner.teamId));
  assert.ok(data.mostImprovedTeam.winner.rankDelta > 0);

  // 6. Most Improved Player (breakout youngster Matteo Ruggeri with +6 delta)
  assert.equal(data.mostImprovedPlayer.winner.playerId, 'p-breakout');
  assert.equal(data.mostImprovedPlayer.winner.ratingDelta, 6);

  // 7. Top Scorer / Golden Boot (Harry Kane, 39 goals, 90+ Holo)
  assert.equal(data.topScorer.winner.playerId, 'p-kane');
  assert.equal(data.topScorer.winner.goals, 39);
  assert.equal(data.topScorer.winner.isHolo90, true);
  assert.ok(data.topScorer.winner.xG > 20);

  // 8. Champions (Arsenal Super League + KO Double)
  assert.equal(data.champions.superLeagueChampion.teamId, 't-arsenal');
  assert.equal(data.champions.knockoutChampion.teamId, 't-arsenal');
  assert.equal(data.champions.isDoubleWinner, true);

  // 9. Ballon d'Or (Bukayo Saka: Double winner + 28G/14A + 8.18 avg + 11 MOTM + 90 OVR)
  assert.equal(data.ballonDor.winner.playerId, 'p-saka');
  assert.equal(data.ballonDor.winner.isHolo90, true);
  assert.equal(data.ballonDor.finalists.length, 3);
  const voteSum = data.ballonDor.finalists.reduce((s, f) => s + f.voteSharePct, 0);
  assert.equal(voteSum, 100);
});

test('buildSeasonRecapData falls back gracefully on sparse/empty season stats', () => {
  const sparseLeague = {
    name: 'Sparse League',
    season: '2026/27',
    teams: [
      { id: 'c1', name: 'Club Eins', managerName: 'Admin', managerType: 'human' },
      { id: 'c2', name: 'Club Zwei', managerName: 'CPU', managerType: 'cpu' },
    ],
    draft: {
      picks: [
        { playerId: 'sp1', playerName: 'Max Stürmer', position: 'ST', rating: 82, age: 21, teamId: 'c1', teamName: 'Club Eins' },
        { playerId: 'sp2', playerName: 'Torben Keeper', position: 'GK', rating: 80, age: 25, teamId: 'c1', teamName: 'Club Eins' },
      ],
    },
    matchHistory: [],
    playerStats: {},
  };

  const data = buildSeasonRecapData(sparseLeague, []);
  assert.equal(data.stages.length, 9);
  assert.ok(data.topScorer.winner);
  assert.ok(data.assistsCleanSheets.goldenGlove);
  assert.ok(data.mostImprovedPlayer.winner);
  assert.ok(data.ballonDor.winner);
});

test('extractSeasonTrophyRecords and mergeSeasonTrophyRecords produce valid permanent cabinet records', () => {
  const { league, players } = buildFixtureLeague();
  const data = buildSeasonRecapData(league, players);
  const records = extractSeasonTrophyRecords(data, league, { awardedAt: '2027-05-31T20:00:00Z' });

  const allowedTypes = new Set([
    'super-league',
    'knockout',
    'ballon-dor',
    'golden-boot',
    'top-assists',
    'golden-glove',
    'most-improved-team',
    'promotion',
  ]);

  assert.ok(records.length >= 9);
  const typesFound = new Set();
  for (const rec of records) {
    assert.ok(rec.id && typeof rec.id === 'string');
    assert.ok(allowedTypes.has(rec.type), `Unexpected trophy type: ${rec.type}`);
    assert.ok(rec.title);
    assert.equal(rec.season, '2026/27');
    assert.equal(typeof rec.winnerTeamId, 'string');
    assert.equal(typeof rec.winnerTeamName, 'string');
    assert.equal(typeof rec.winnerPlayerId, 'string');
    assert.equal(typeof rec.winnerPlayerName, 'string');
    assert.ok(rec.statLine.length > 0);
    assert.equal(rec.awardedAt, '2027-05-31T20:00:00Z');
    typesFound.add(rec.type);
  }

  for (const requiredType of allowedTypes) {
    assert.ok(typesFound.has(requiredType), `Expected trophy record of type ${requiredType}`);
  }

  // Merge twice -> deduplicated cleanly
  const mergedOnce = mergeSeasonTrophyRecords(league, records);
  const mergedTwice = mergeSeasonTrophyRecords(mergedOnce, records);
  assert.equal(mergedOnce.trophyCabinet.length, records.length);
  assert.equal(mergedTwice.trophyCabinet.length, records.length);
});

test('renderSeasonRecapOverlay & renderSeasonRecapGateBanner render all 9 stages safely and escape XSS', () => {
  const { league, players } = buildFixtureLeague();
  // Inject XSS payload into team & player names to verify strict HTML escaping
  league.teams[0].name = 'Arsenal <script>alert(1)</script>';
  league.teams[0].managerName = 'Admin" onclick="evil()';
  league.playerStats['p-saka'].playerName = 'Bukayo <img src=x onerror=alert(2)>';
  players[0].name = 'Bukayo <img src=x onerror=alert(2)>';

  const bannerHtml = renderSeasonRecapGateBanner(league, 't-arsenal');
  assert.ok(bannerHtml.includes('Bereit für Season Recap'));
  assert.ok(bannerHtml.includes('data-action="toggle-season-recap-ready"'));
  assert.ok(bannerHtml.includes('data-stage="enter-recap"'));
  assert.equal(bannerHtml.includes('<script>alert(1)</script>'), false);
  assert.equal(bannerHtml.includes('onclick="evil()"'), false);

  const recapData = buildSeasonRecapData(league, players);
  for (let i = 0; i < 9; i += 1) {
    const html = renderSeasonRecapOverlay(league, players, {
      activeManagerTeamId: 't-arsenal',
      stepIndex: i,
      recapData,
    });
    assert.ok(html.includes(`data-step-index="${i}"`), `Missing step index ${i}`);
    assert.ok(html.includes(`data-stage-id="${SEASON_RECAP_STAGES[i].id}"`), `Missing stage id ${SEASON_RECAP_STAGES[i].id}`);
    assert.equal(html.includes('<script>alert(1)</script>'), false, `Unescaped script on stage ${i}`);
    assert.equal(html.includes('<img src=x onerror=alert(2)>'), false, `Unescaped img XSS on stage ${i}`);
  }

  // Verify Stage 8 (Ballon d'Or) contains 3D stage mount, cutout portrait, 90+ Holo, and Stage 2 Ready button
  const finaleHtml = renderSeasonRecapOverlay(league, players, {
    activeManagerTeamId: 't-arsenal',
    stepIndex: 8,
    recapData,
  });
  assert.ok(finaleHtml.includes('id="ballon-dor-3d-stage"'));
  assert.ok(finaleHtml.includes('sl-player-portrait'));
  assert.ok(finaleHtml.includes('90+ HOLO ICON'));
  assert.ok(finaleHtml.includes('Bereit für nächste Saison'));
  assert.ok(finaleHtml.includes('data-stage="next-season"'));
});

test('mountBallonDor3D & unmountBallonDor3D are safe no-ops in Node and fallback SVG is valid', () => {
  assert.equal(mountBallonDor3D(null), null);
  assert.equal(mountBallonDor3D({ id: 'mock-node-container' }), null);
  assert.equal(unmountBallonDor3D(null), false);
  assert.equal(unmountBallonDor3D({ id: 'mock-node-container' }), false);
  unmountAllBallonDor3D();

  const svg = renderBallonDorFallbackSvg();
  assert.ok(svg.includes('<svg'));
  assert.ok(svg.includes('data-ballon-dor-fallback="1"'));
});

test('Zero emojis exist in all season-recap source and stylesheet files', () => {
  const emojiRegex = /[\p{Extended_Pictographic}]/u;
  const files = [
    'src/season-recap-core.mjs',
    'src/season-recap-view.mjs',
    'src/ballon-dor-3d.mjs',
    'styles-season-recap.css',
  ];
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    assert.equal(emojiRegex.test(content), false, `Expected zero emojis in ${file}`);
  }
});
