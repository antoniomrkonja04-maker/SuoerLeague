import test from 'node:test';
import assert from 'node:assert/strict';
import { seedTeams } from '../src/teams.mjs';
import {
  createKnockoutBracket,
  findKnockoutMatch,
  recordKnockoutMatchScore,
} from '../src/knockout-core.mjs';
import { renderKnockoutView } from '../src/knockout-view.mjs';
import {
  applyLiveMatchToKnockout,
  createLiveMatchSession,
  finishLiveMatchInstantly,
  setLiveMatchTactic,
  setLiveMatchViewMode,
  stepLiveMatchMinute,
  stepPenaltyKick,
} from '../src/live-match-engine.mjs';
import { renderLiveMatchOverlay } from '../src/live-match-view.mjs';

function buildFullLeagueWithBracket() {
  const teams = seedTeams.map((team, idx) => ({
    ...team,
    managerType: idx === 0 ? 'human' : 'cpu',
    managerName: idx === 0 ? 'Admin' : `CPU ${idx}`,
  }));
  const positions = ['GK', 'LB', 'CB', 'CB', 'RB', 'DM', 'CM', 'CM', 'LW', 'RW', 'ST', 'CM', 'ST', 'CB'];
  const picks = [];
  for (const team of teams.slice(0, 24)) {
    for (let i = 0; i < positions.length; i += 1) {
      picks.push({
        teamId: team.id,
        playerId: `${team.id}-p${i + 1}`,
        id: `${team.id}-p${i + 1}`,
        name: `${team.name.split(' ')[0]} Star ${i + 1}`,
        position: positions[i],
        rating: 80 + (i % 7),
        shirtNumber: i + 1,
      });
    }
  }
  const schedule = [{ id: 'fx-1', homeId: teams[0].id, awayId: teams[1].id, status: 'completed' }];
  const matchHistory = [{ matchId: 'fx-1', homeId: teams[0].id, awayId: teams[1].id, homeScore: 2, awayScore: 0 }];
  const league = {
    name: 'Super League',
    season: '2026/27',
    currentDate: '2027-05-10',
    teams,
    schedule,
    matchHistory,
    draft: { picks, completed: true },
  };
  const init = createKnockoutBracket(league, { allowIncomplete: true });
  return init.league;
}

test('K.O. live match transitions cleanly through 90 -> Extra Time (91-120) -> Penalty Shootout and decides a winner', () => {
  const league = buildFullLeagueWithBracket();
  const poMatch = findKnockoutMatch(league, 'po-8');
  assert.ok(poMatch);

  const session = createLiveMatchSession(league, null, {
    mode: 'knockout',
    knockoutMatch: poMatch,
    seedSuffix: 'ko-et-pen-test',
  });
  assert.equal(session.mode, 'knockout');
  assert.equal(session.isKnockout, true);
  assert.equal(session.knockoutMatchId, 'po-8');
  assert.equal(session.viewMode, 'ticker');

  // Advance to minute 90 + addedTime - 1, force a tie to deterministically test Extra Time transition
  while (session.phase === 'pre-match' || session.phase === 'first-half' || session.phase === 'halftime' || (session.phase === 'second-half' && session.minute < 90 + session.addedTime - 1)) {
    stepLiveMatchMinute(session);
  }
  session.home.score = 1;
  session.away.score = 1;
  stepLiveMatchMinute(session);
  // If a goal happened on the exact last minute, equalize again and check phase
  if (session.phase === 'fulltime') {
    // Re-test with guaranteed tie entering break
    session.phase = 'second-half';
    session.minute = 90 + session.addedTime - 1;
    session.home.score = 1;
    session.away.score = 1;
    stepLiveMatchMinute(session);
  }
  if (session.home.score === session.away.score) {
    assert.equal(session.phase, 'extra-time-break');
    assert.equal(session.wentToExtraTime, true);
  }

  // Step into Extra Time 1st half -> extra sub unlocked (maxSubs = 6)
  stepLiveMatchMinute(session);
  if (session.phase === 'extra-time-1') {
    assert.equal(session.home.maxSubs, 6);
    assert.equal(session.away.maxSubs, 6);
    assert.equal(session.minute, 91);
  }

  // Advance through Extra Time 1 and Extra Time 2 to minute 120 + extraTimeAdded2 - 1
  while (session.phase === 'extra-time-1' || session.phase === 'extra-time-halftime' || (session.phase === 'extra-time-2' && session.minute < 120 + session.extraTimeAdded2 - 1)) {
    stepLiveMatchMinute(session);
  }
  // Equalize right before final extra-time whistle to force Penalty Shootout
  session.home.score = 2;
  session.away.score = 2;
  stepLiveMatchMinute(session);
  if (session.phase === 'fulltime' && !session.wentToPenalties) {
    // Goal happened on exact 120+ minute; step from 120+ - 1 with equalized score
    session.phase = 'extra-time-2';
    session.minute = 120 + session.extraTimeAdded2 - 1;
    session.home.score = 2;
    session.away.score = 2;
    stepLiveMatchMinute(session);
  }

  assert.equal(session.phase, 'penalties');
  assert.equal(session.wentToPenalties, true);
  assert.ok(session.penaltyShootout);
  assert.equal(session.penaltyShootout.active, true);

  // Step penalty kicks one by one and verify Open-Football SHO vs GK metadata
  stepPenaltyKick(session);
  assert.equal(session.penaltyShootout.kicks.length, 1);
  assert.ok(session.penaltyShootout.kicks[0].shooterSkill >= 40);
  assert.ok(session.penaltyShootout.kicks[0].keeperSkill >= 40);

  // Render Penalty Shootout & Live-Ticker overlay during shootout
  const shootoutHtml = renderLiveMatchOverlay(session, { controlledSide: 'home' });
  assert.match(shootoutHtml, /data-testid="live-penalty-shootout"/);
  assert.match(shootoutHtml, /ELFMETERSCHIESSEN/);
  assert.match(shootoutHtml, /data-testid="live-ticker-stream"/);
  assert.match(shootoutHtml, /live-match-pitch-canvas/);
  assert.match(shootoutHtml, /data-action="step-live-penalty-kick"/);

  // Finish shootout
  finishLiveMatchInstantly(session);
  assert.equal(session.phase, 'fulltime');
  assert.equal(session.decidedBy, 'penalties');
  assert.equal(session.penaltyShootout.completed, true);
  assert.notEqual(session.penaltyShootout.homeScore, session.penaltyShootout.awayScore);
  assert.ok(session.winnerTeamId);

  // Apply completed K.O. live match to bracket -> winner advances to R16 (r16-w1 away)
  const applied = applyLiveMatchToKnockout(league, session);
  assert.equal(applied.error, undefined);
  assert.equal(applied.match.status, 'completed');
  assert.equal(applied.match.decidedBy, 'penalties');
  assert.ok(applied.match.penaltyScore);
  assert.equal(applied.match.winnerTeamId, session.winnerTeamId);

  const r16w1 = findKnockoutMatch(applied.league, 'r16-w1');
  assert.ok(r16w1.away);
  assert.equal(r16w1.away.teamId, session.winnerTeamId);
  assert.equal(r16w1.status, 'scheduled');

  // Verify knockout view renders i.E. badge on completed match and Live-Ticker spielen on open matches
  const koHtml = renderKnockoutView({ league: applied.league, canControl: true });
  assert.match(koHtml, /i\.E\./);
  assert.match(koHtml, /data-action="open-ko-live-match"/);
  assert.match(koHtml, /Live-Ticker spielen/);
});

test('recordKnockoutMatchScore rejects draw without penaltyScore but accepts draw with valid penaltyScore', () => {
  const league = buildFullLeagueWithBracket();
  const bad = recordKnockoutMatchScore(league, 'po-1', 1, 1);
  assert.ok(bad.error);

  const good = recordKnockoutMatchScore(league, 'po-1', 1, 1, {
    penaltyScore: { home: 5, away: 4 },
  });
  assert.equal(good.error, undefined);
  assert.equal(good.match.decidedBy, 'penalties');
  assert.equal(good.match.winnerTeamId, good.match.home.teamId);
  assert.equal(good.match.penaltyScore.home, 5);
  assert.equal(good.match.penaltyScore.away, 4);
});

test('Promotion-Playoff live match session supports lower-tier teams, live tactics, view mode switching & always decides a winner', () => {
  const league = buildFullLeagueWithBracket();
  league.tiers = {
    tier2: {
      teams: [{ id: 't2-hsv', name: 'Hamburger SV', rating: 76, managerType: 'cpu' }],
    },
    tier3: {
      teams: [{ id: 't3-1860', name: 'TSV 1860 München', rating: 71, managerType: 'cpu' }],
    },
  };

  const session = createLiveMatchSession(league, null, {
    mode: 'promotion-playoff',
    promotionMatch: {
      id: 'promo-t2-t3-1',
      label: 'Aufstiegsspiel Tier 2 vs. Tier 3',
      homeId: 't2-hsv',
      awayId: 't3-1860',
    },
    seedSuffix: 'promo-live-1',
  });

  assert.equal(session.mode, 'promotion-playoff');
  assert.equal(session.isKnockout, true);
  assert.equal(session.home.teamName, 'Hamburger SV');
  assert.equal(session.away.teamName, 'TSV 1860 München');
  assert.equal(session.home.starters.length, 11);
  assert.ok(session.home.bench.length >= 5);

  setLiveMatchTactic(session, 'home', { mentality: 'all-out', preset: 'gegenpressing' });
  setLiveMatchViewMode(session, 'split');
  assert.equal(session.viewMode, 'split');

  finishLiveMatchInstantly(session);
  assert.equal(session.phase, 'fulltime');
  assert.ok(session.winnerTeamId === 't2-hsv' || session.winnerTeamId === 't3-1860');
});
