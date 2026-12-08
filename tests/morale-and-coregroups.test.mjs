import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  evaluateAllTeamsMorale,
  evaluateTeamMoraleTick,
  getPlayerMorale,
  getTeamMoraleOverview,
  resolvePlayerMoraleTalk,
} from '../src/player-morale-core.mjs';
import {
  createMentoringGroup,
  ensureTeamSocialGroups,
  enrollLanguageCourse,
  getTeamCohesionSummary,
  handleCoreGroupConflict,
  LANGUAGE_COURSE_COST,
  releaseUnintegratedPlayer,
  removeMentoringGroup,
  tickSocialGroups,
} from '../src/social-groups-core.mjs';
import { renderDynamicsView } from '../src/dynamics-view.mjs';

function createTestLeague() {
  const players = [
    { id: 'p-gk', name: 'Manuel Neuer', position: 'GK', rating: 87, age: 34, nationality: 'Germany' },
    { id: 'p-lb', name: 'Alphonso Davies', position: 'LB', rating: 85, age: 25, nationality: 'Canada' },
    { id: 'p-cb1', name: 'Dayot Upamecano', position: 'CB', rating: 86, age: 27, nationality: 'France' },
    { id: 'p-cb2', name: 'Nico Schlotterbeck', position: 'CB', rating: 85, age: 26, nationality: 'Germany' },
    { id: 'p-rb', name: 'Joshua Kimmich', position: 'RB', rating: 89, age: 30, nationality: 'Germany' },
    { id: 'p-dm', name: 'Aleksandar Pavlovic', position: 'CDM', rating: 82, age: 21, nationality: 'Germany' },
    { id: 'p-cm1', name: 'Jamal Musiala', position: 'CAM', rating: 90, age: 23, nationality: 'Germany' },
    { id: 'p-cm2', name: 'Leon Goretzka', position: 'CM', rating: 83, age: 30, nationality: 'Germany' },
    { id: 'p-lw', name: 'Luis Diaz', position: 'LW', rating: 86, age: 28, nationality: 'Colombia' },
    { id: 'p-st', name: 'Harry Kane', position: 'ST', rating: 91, age: 32, nationality: 'England' },
    { id: 'p-rw', name: 'Michael Olise', position: 'RW', rating: 87, age: 24, nationality: 'France' },
    // Bench players (including high-OVR star & young foreign signings)
    { id: 'p-bench-star', name: 'Florian Wirtz', position: 'CAM', rating: 89, age: 23, nationality: 'Germany' },
    { id: 'p-youth-jp', name: 'Hiroki Ito', position: 'CB', rating: 77, age: 22, nationality: 'Japan' },
    { id: 'p-youth-br', name: 'Vitor Roque', position: 'ST', rating: 76, age: 20, nationality: 'Brazil' },
    { id: 'p-youth-arg', name: 'Claudio Echeverri', position: 'CAM', rating: 75, age: 19, nationality: 'Argentina' },
  ];

  const picks = players.map((p, index) => ({
    playerId: p.id,
    playerName: p.name,
    position: p.position,
    rating: p.rating,
    age: p.age,
    nationality: p.nationality,
    teamId: 'bayern',
    teamName: 'Bayern München',
    managerName: 'Admin',
    number: index + 1,
    round: 1,
  }));

  // Add a rival player so CPU clubs have rosters too
  picks.push(
    { playerId: 'p-rm-1', playerName: 'Jude Bellingham', position: 'CAM', rating: 90, age: 22, nationality: 'England', teamId: 'real', teamName: 'Real Madrid', managerName: 'CPU 1', number: 16, round: 1 },
    { playerId: 'p-mc-1', playerName: 'Erling Haaland', position: 'ST', rating: 91, age: 25, nationality: 'Norway', teamId: 'city', teamName: 'Manchester City', managerName: 'CPU 2', number: 17, round: 1 },
  );

  const league = {
    name: 'Super League',
    season: '2026/27',
    currentDate: '2026-09-10',
    adminName: 'Admin',
    teams: [
      { id: 'bayern', name: 'Bayern München', country: 'ger', league: 'Deutschland', managerName: 'Admin', managerType: 'human', budget: 120 },
      { id: 'real', name: 'Real Madrid', country: 'esp', league: 'Spanien', managerName: 'CPU 1', managerType: 'cpu', budget: 180 },
      { id: 'city', name: 'Manchester City', country: 'eng', league: 'England', managerName: 'CPU 2', managerType: 'cpu', budget: 200 },
    ],
    draft: { order: ['bayern', 'real', 'city'], picks },
    squads: {
      bayern: {
        formation: '4-3-3',
        starters: {
          GK: 'p-gk',
          LB: 'p-lb',
          LCB: 'p-cb1',
          RCB: 'p-cb2',
          RB: 'p-rb',
          DM: 'p-dm',
          LCM: 'p-cm1',
          RCM: 'p-cm2',
          LW: 'p-lw',
          ST: 'p-st',
          RW: 'p-rw',
        },
      },
    },
    news: [],
    mailItems: [],
  };

  return { league, players };
}

test('Out-of-position assignment (fit < 65%) and repeated benching drop player morale', () => {
  const { league: base, players } = createTestLeague();
  // Put Striker Harry Kane in GK (fit = 10%) and GK Manuel Neuer at ST (fit = 10%)
  const swapped = structuredClone(base);
  swapped.squads.bayern.starters.GK = 'p-st';
  swapped.squads.bayern.starters.ST = 'p-gk';

  const kaneBefore = getPlayerMorale(swapped, 'p-st', 'bayern').score;
  const wirtzBefore = getPlayerMorale(swapped, 'p-bench-star', 'bayern').score;

  // Run 3 ticks (suppressing random personal events with randomFn => 0.99)
  let current = swapped;
  for (let i = 1; i <= 3; i += 1) {
    const res = evaluateTeamMoraleTick(current, 'bayern', {
      currentDate: `2026-09-${10 + i * 7}`,
      allPlayers: players,
      randomFn: () => 0.99,
    });
    current = res.league;
  }

  const kaneAfter = getPlayerMorale(current, 'p-st', 'bayern');
  const wirtzAfter = getPlayerMorale(current, 'p-bench-star', 'bayern');

  assert.ok(kaneAfter.score < kaneBefore - 30, `Expected sharp OOP morale drop for Kane, got ${kaneAfter.score}`);
  assert.equal(kaneAfter.outOfPositionMatches, 3);
  assert.ok(kaneAfter.reasons.some((r) => r.includes('positionsfremd')));

  assert.ok(wirtzAfter.score < wirtzBefore - 10, `Expected low-playtime drop for benched star Wirtz, got ${wirtzAfter.score}`);
  assert.equal(wirtzAfter.benchStreak, 3);
  assert.ok(wirtzAfter.reasons.some((r) => r.includes('Zu wenig Spielzeit')));
});

test('Rare homesickness is non-spammy by default and triggers cleanly for foreign players when rolled', () => {
  const { league, players } = createTestLeague();

  // Over 12 weekly ticks (3 months) with default deterministic roll, at most 3 personal events can occur across the whole team
  let current = league;
  let totalPersonalEvents = 0;
  for (let w = 0; w < 12; w += 1) {
    const month = 9 + Math.floor(w / 4);
    const day = 1 + (w % 4) * 7;
    const dateIso = `2026-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const res = evaluateTeamMoraleTick(current, 'bayern', { currentDate: dateIso, allPlayers: players });
    current = res.league;
  }
  for (const p of players) {
    const m = getPlayerMorale(current, p.id, 'bayern');
    if (m.homesick || m.contractUnhappy || m.newChallengeWanted) totalPersonalEvents += 1;
  }
  assert.ok(totalPersonalEvents <= 3, `Expected rare personal events (<=3 in 3 months), got ${totalPersonalEvents}`);

  // Force rare event on foreign player Luis Diaz (Colombia at German club Bayern)
  const forced = evaluateTeamMoraleTick(league, 'bayern', {
    currentDate: '2026-10-01',
    allPlayers: players,
    randomFn: (player) => (player.id === 'p-lw' ? 0.0001 : 0.99),
  });
  const diazMorale = getPlayerMorale(forced.league, 'p-lw', 'bayern');
  assert.ok(
    diazMorale.homesick || diazMorale.contractUnhappy || diazMorale.newChallengeWanted,
    'Expected a personal event to trigger when roll < personalEventRate'
  );

  // Explicitly test grant-leave resolving homesickness
  const withHomesick = structuredClone(league);
  withHomesick.playerMorale = {
    'p-lw': {
      ...getPlayerMorale(league, 'p-lw', 'bayern'),
      score: 38,
      status: 'Unzufrieden',
      homesick: true,
      reasons: ['Heimweh: Vermisst Heimat und Familie'],
    },
  };
  const talked = resolvePlayerMoraleTalk(withHomesick, 'bayern', 'p-lw', 'grant-leave', {
    currentDate: '2026-10-05',
    allPlayers: players,
  });
  assert.equal(talked.morale.homesick, false);
  assert.ok(talked.morale.score >= 58, `Expected morale recovery after grant-leave, got ${talked.morale.score}`);
});

test('Morale <= 25 triggers media escalation news article and 1-2 incoming rival CPU transfer offers', () => {
  const { league: base, players } = createTestLeague();
  const crisisLeague = structuredClone(base);
  // Put Kane in GK and start him near the threshold so one tick pushes him <= 25
  crisisLeague.squads.bayern.starters.GK = 'p-st';
  crisisLeague.squads.bayern.starters.ST = 'p-gk';
  crisisLeague.playerMorale = {
    'p-st': {
      ...getPlayerMorale(crisisLeague, 'p-st', 'bayern'),
      score: 32,
      status: 'Unzufrieden',
      outOfPositionMatches: 2,
    },
  };

  const res = evaluateAllTeamsMorale(crisisLeague, {
    currentDate: '2026-10-12',
    allPlayers: players,
    randomFn: () => 0.99,
  });

  const kane = getPlayerMorale(res.league, 'p-st', 'bayern');
  assert.ok(kane.score <= 25, `Expected score <= 25, got ${kane.score}`);
  assert.equal(kane.status, 'Sehr unzufrieden');
  assert.equal(kane.mediaEscalated, true);

  // Verify breaking news article in league.news
  const mediaNews = res.league.news.find((n) => n.playerId === 'p-st' && n.text.includes('wendet sich an die Medien'));
  assert.ok(mediaNews, 'Expected breaking media escalation article in league.news');

  // Verify 1-2 incoming rival offers in both league.unhappyTransferOffers and league.mailItems
  const unhappyOffers = (res.league.unhappyTransferOffers ?? []).filter((o) => o.playerId === 'p-st');
  assert.ok(unhappyOffers.length >= 1 && unhappyOffers.length <= 2, `Expected 1-2 rival offers, got ${unhappyOffers.length}`);
  assert.ok(unhappyOffers.every((o) => o.buyerTeamId !== 'bayern' && o.fee > 0));
  assert.ok(res.league.mailItems.some((m) => m.id === unhappyOffers[0].id), 'Expected offer mirrored in league.mailItems');

  // Verify promise-playtime talk recovers morale
  const talkRes = resolvePlayerMoraleTalk(res.league, 'bayern', 'p-st', 'promise-playtime', {
    currentDate: '2026-10-13',
    allPlayers: players,
  });
  assert.ok(talkRes.morale.score > kane.score);

  // Verify sell-player talk lists player & keeps/generates offer
  const sellRes = resolvePlayerMoraleTalk(res.league, 'bayern', 'p-bench-star', 'sell-player', {
    currentDate: '2026-10-13',
    allPlayers: players,
  });
  assert.equal(sellRes.morale.transferListed, true);
  assert.equal(sellRes.generatedOffers.length, 1);
});

test('FM26 3-player Mentoring Pod enforces 1 Kerngruppe mentor + 2 mentees and accelerates bond & promotion', () => {
  const { league: base, players } = createTestLeague();
  const { league: initialized, socialGroup } = ensureTeamSocialGroups(base, 'bayern', players);

  const coreIds = Object.values(socialGroup.players).filter((s) => s.group === 'core').map((s) => s.playerId);
  const nonCoreIds = Object.values(socialGroup.players).filter((s) => s.group !== 'core').map((s) => s.playerId);
  assert.ok(coreIds.length >= 3, 'Expected at least 3 Kerngruppe players');
  assert.ok(nonCoreIds.length >= 2, 'Expected at least 2 non-core players');

  // Validation: non-core mentor must be rejected
  const badMentor = createMentoringGroup(initialized, 'bayern', {
    mentorId: nonCoreIds[0],
    menteeIds: [nonCoreIds[1], coreIds[0]],
    allPlayers: players,
  });
  assert.ok(badMentor.error, 'Expected error when mentor is not in Kerngruppe');

  // Validation: only 1 mentee must be rejected (strict 3-player pod)
  const badSize = createMentoringGroup(initialized, 'bayern', {
    mentorId: coreIds[0],
    menteeIds: [nonCoreIds[0]],
    allPlayers: players,
  });
  assert.ok(badSize.error, 'Expected error when pod does not have exactly 3 players');

  // Place two mentees in 'other' with bond 38 and no language barrier to test promotion
  const prepared = structuredClone(initialized);
  const m1 = nonCoreIds[0];
  const m2 = nonCoreIds[1];
  prepared.socialGroups.bayern.players[m1].group = 'other';
  prepared.socialGroups.bayern.players[m1].bondScore = 38;
  prepared.socialGroups.bayern.players[m1].languageBarrier = false;
  prepared.socialGroups.bayern.players[m2].group = 'secondary';
  prepared.socialGroups.bayern.players[m2].bondScore = 66;
  prepared.socialGroups.bayern.players[m2].languageBarrier = false;

  const created = createMentoringGroup(prepared, 'bayern', {
    mentorId: coreIds[0],
    menteeIds: [m1, m2],
    allPlayers: players,
  });
  assert.ok(!created.error, `Unexpected error: ${created.error}`);
  assert.equal(created.pod.menteeIds.length, 2);

  // Tick 2 weeks: m1 should promote other -> secondary and m2 should promote secondary -> core
  const ticked = tickSocialGroups(created.league, 'bayern', { daysPassed: 14, allPlayers: players });
  assert.equal(ticked.league.socialGroups.bayern.players[m1].group, 'secondary');
  assert.equal(ticked.league.socialGroups.bayern.players[m2].group, 'core');
  assert.ok(ticked.promotions.length >= 2);

  // Remove pod works cleanly
  const removed = removeMentoringGroup(ticked.league, 'bayern', created.pod.id, { allPlayers: players });
  assert.ok(!removed.error);
  assert.equal(removed.league.socialGroups.bayern.mentoringPods.length, 0);
});

test('Intensive Language Course deducts budget and clears languageBarrier over ticks', () => {
  const { league: base, players } = createTestLeague();
  const { league: initialized } = ensureTeamSocialGroups(base, 'bayern', players);
  const working = structuredClone(initialized);
  working.socialGroups.bayern.players['p-youth-jp'].languageBarrier = true;
  working.socialGroups.bayern.players['p-youth-jp'].languageCourseActive = false;
  working.socialGroups.bayern.players['p-youth-jp'].languageCourseProgress = 0;

  const budgetBefore = working.teams.find((t) => t.id === 'bayern').budget;
  const enrolled = enrollLanguageCourse(working, 'bayern', 'p-youth-jp', { allPlayers: players });
  assert.ok(!enrolled.error);
  assert.equal(enrolled.cost, LANGUAGE_COURSE_COST);
  assert.equal(enrolled.remainingBudget, Number((budgetBefore - LANGUAGE_COURSE_COST).toFixed(2)));
  assert.equal(enrolled.playerSocial.languageCourseActive, true);

  // Tick 28 days (4 weeks) -> course completes and clears languageBarrier
  const ticked = tickSocialGroups(enrolled.league, 'bayern', { daysPassed: 28, allPlayers: players });
  assert.ok(ticked.coursesCompleted.includes('p-youth-jp'));
  assert.equal(ticked.league.socialGroups.bayern.players['p-youth-jp'].languageBarrier, false);
  assert.equal(ticked.league.socialGroups.bayern.players['p-youth-jp'].languageCourseActive, false);
});

test('Kerngruppe solidarity backlash drops morale across all core leaders; selling unintegrated other improves cohesion', () => {
  const { league: base, players } = createTestLeague();
  const { league: initialized, socialGroup } = ensureTeamSocialGroups(base, 'bayern', players);

  const coreIds = Object.values(socialGroup.players).filter((s) => s.group === 'core').map((s) => s.playerId);
  const targetLeader = coreIds[0];
  const fellowLeader = coreIds[1];

  const fellowBefore = getPlayerMorale(initialized, fellowLeader, 'bayern').score;
  const conflictRes = handleCoreGroupConflict(initialized, 'bayern', targetLeader, 'stripped-captaincy', {
    currentDate: '2026-10-15',
    allPlayers: players,
  });

  assert.equal(conflictRes.solidarityBacklash, true);
  assert.equal(conflictRes.affectedPlayerIds.length, coreIds.length);
  const fellowAfter = getPlayerMorale(conflictRes.league, fellowLeader, 'bayern').score;
  assert.ok(fellowAfter < fellowBefore, `Expected solidarity morale drop for fellow core leader (${fellowBefore} -> ${fellowAfter})`);

  // Test "Reißleine ziehen": selling an isolated 'other' player improves cohesionScore
  const withIsolated = structuredClone(initialized);
  withIsolated.socialGroups.bayern.players['p-youth-arg'].group = 'other';
  withIsolated.socialGroups.bayern.players['p-youth-arg'].bondScore = 12;
  withIsolated.socialGroups.bayern.players['p-youth-arg'].languageBarrier = true;

  const released = releaseUnintegratedPlayer(withIsolated, 'bayern', 'p-youth-arg', { allPlayers: players });
  assert.equal(released.wasUnintegrated, true);
  assert.ok(
    released.cohesionAfter > released.cohesionBefore,
    `Expected cohesion improvement after releasing unintegrated player (${released.cohesionBefore} -> ${released.cohesionAfter})`
  );

  // Verify getTeamCohesionSummary bounds
  const summary = getTeamCohesionSummary(released.league, 'bayern', players);
  assert.ok(summary.cohesionScore >= 0 && summary.cohesionScore <= 100);
  assert.ok(summary.tacticalMatchBonus >= -3 && summary.tacticalMatchBonus <= 5);
  assert.ok(summary.dominantPersonality);
  assert.ok(summary.dressingRoomMood);
});

test('renderDynamicsView renders cohesion hero, 3-tier hierarchy, mentoring pods, crisis radar and zero emojis in new src files', () => {
  const { league: base, players } = createTestLeague();
  const working = structuredClone(base);
  working.playerMorale = {
    'p-lw': {
      ...getPlayerMorale(working, 'p-lw', 'bayern'),
      score: 22,
      status: 'Sehr unzufrieden',
      homesick: true,
      mediaEscalated: true,
      reasons: ['Heimweh: Vermisst Heimat und Familie'],
    },
  };
  const { league: synced } = ensureTeamSocialGroups(working, 'bayern', players);
  synced.socialGroups.bayern.players['p-youth-jp'].languageBarrier = true;
  synced.socialGroups.bayern.players['p-youth-jp'].languageCourseActive = false;

  const html = renderDynamicsView(synced, players, { activeManagerTeamId: 'bayern' });

  assert.ok(html.includes('data-testid="dynamics-cohesion-hero"'));
  assert.ok(html.includes('data-testid="cohesion-radial-ring"'));
  assert.ok(html.includes('dynamics-ring-arc'));
  assert.ok(html.includes('data-testid="match-impact-pill"'));
  assert.ok(html.includes('Dominante Persönlichkeit'));
  assert.ok(html.includes('data-social-tier="core"'));
  assert.ok(html.includes('data-social-tier="secondary"'));
  assert.ok(html.includes('data-social-tier="other"'));
  assert.ok(html.includes('sl-player-portrait'));
  assert.ok(html.includes('data-action="enroll-language-course"'));
  assert.ok(html.includes('Sprachkurs finanzieren'));
  assert.ok(html.includes('data-action="create-mentoring-group"'));
  assert.ok(html.includes('data-testid="morale-crisis-radar"'));
  assert.ok(html.includes('Medien-Eskalation'));
  assert.ok(html.includes('data-action="morale-talk"'));

  // Verify 3-player mentoring pod trio card renders with Mentor badge, hairline connector, and 2 Mentees
  const coreIds = Object.values(synced.socialGroups.bayern.players).filter((s) => s.group === 'core').map((s) => s.playerId);
  const nonCoreIds = Object.values(synced.socialGroups.bayern.players).filter((s) => s.group !== 'core').map((s) => s.playerId);
  const withPod = createMentoringGroup(synced, 'bayern', {
    mentorId: coreIds[0],
    menteeIds: [nonCoreIds[0], nonCoreIds[1]],
    allPlayers: players,
  });
  assert.ok(!withPod.error);
  const podHtml = renderDynamicsView(withPod.league, players, { activeManagerTeamId: 'bayern' });
  assert.ok(podHtml.includes('dynamics-pod-trio'));
  assert.ok(podHtml.includes('dynamics-pod-connector'));
  assert.ok(podHtml.includes('data-action="remove-mentoring-group"'));

  // Verify dedicated styles-dynamics.css exists with thin scrollbars and tier top-accent styling
  const dynamicsCss = fs.readFileSync('styles-dynamics.css', 'utf8');
  assert.ok(dynamicsCss.includes('scrollbar-width: thin'));
  assert.ok(dynamicsCss.includes('.dynamics-tier-col.is-core'));
  assert.ok(dynamicsCss.includes('.dynamics-tier-col.is-secondary'));
  assert.ok(dynamicsCss.includes('.dynamics-tier-col.is-other'));

  // Verify getTeamMoraleOverview
  const overview = getTeamMoraleOverview(synced, 'bayern', players);
  assert.equal(overview.mediaEscalatedPlayers.length, 1);
  assert.equal(overview.homesickPlayers.length, 1);

  // Enforce zero emojis across all 3 newly authored src files
  const emojiRegex = /[\p{Extended_Pictographic}]/u;
  for (const file of ['src/player-morale-core.mjs', 'src/social-groups-core.mjs', 'src/dynamics-view.mjs']) {
    const content = fs.readFileSync(file, 'utf8');
    assert.equal(emojiRegex.test(content), false, `Expected zero emojis in ${file}`);
  }
});
