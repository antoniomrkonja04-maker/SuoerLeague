import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyLiveMatchToLeague,
  createLiveMatchSession,
  finishLiveMatchInstantly,
  makeLiveSubstitution,
  setLiveMatchTactic,
  stepLiveMatchMinute,
} from '../src/live-match-engine.mjs';
import { renderLiveMatchOverlay } from '../src/live-match-view.mjs';

function makeLeagueFixture() {
  const picks = [];
  const positions = ['GK', 'LB', 'CB', 'CB', 'RB', 'DM', 'CM', 'CM', 'LW', 'RW', 'ST', 'CM', 'ST', 'CB'];
  for (const teamId of ['club-1', 'club-2']) {
    for (let i = 0; i < positions.length; i += 1) {
      picks.push({
        teamId,
        playerId: `${teamId}-p${i + 1}`,
        id: `${teamId}-p${i + 1}`,
        name: `${teamId === 'club-1' ? 'Real' : 'Bayern'} Spieler ${i + 1}`,
        position: positions[i],
        rating: 82 + (i % 6),
        shirtNumber: i + 1,
      });
    }
  }
  const fixture = {
    id: 'fix-live-1',
    round: 1,
    date: '2026-08-15',
    homeId: 'club-1',
    awayId: 'club-2',
    status: 'scheduled',
  };
  return {
    league: {
      name: 'Super League',
      season: '2026/27',
      currentDate: '2026-08-15',
      teams: [
        { id: 'club-1', name: 'Real Madrid', managerType: 'human', managerName: 'Admin' },
        { id: 'club-2', name: 'FC Bayern München', managerType: 'cpu', managerName: 'CPU' },
      ],
      draft: { picks, completed: true },
      schedule: [fixture],
      matchHistory: [],
    },
    fixture,
  };
}

test('createLiveMatchSession initializes 11v11 starters, bench, tactics and pitch coordinates', () => {
  const { league, fixture } = makeLeagueFixture();
  const session = createLiveMatchSession(league, fixture, { seedSuffix: 'unit-1' });

  assert.equal(session.phase, 'pre-match');
  assert.equal(session.home.starters.length, 11);
  assert.equal(session.away.starters.length, 11);
  assert.ok(session.home.bench.length >= 1);
  assert.equal(session.home.score, 0);
  assert.equal(session.away.score, 0);
});

test('stepLiveMatchMinute advances through halftime to fulltime and supports live tactics & substitutions', () => {
  const { league, fixture } = makeLeagueFixture();
  const session = createLiveMatchSession(league, fixture, { seedSuffix: 'unit-2' });

  // Step 10 minutes
  for (let i = 0; i < 10; i += 1) stepLiveMatchMinute(session);
  assert.equal(session.minute, 10);
  assert.equal(session.phase, 'first-half');

  // Change live tactics
  const tacticRes = setLiveMatchTactic(session, 'home', { mentality: 'attacking', preset: 'gegenpressing' });
  assert.equal(tacticRes.ok, true);
  assert.equal(session.home.mentality, 'attacking');
  assert.equal(session.home.preset, 'gegenpressing');

  // Perform live substitution
  const outId = session.home.starters[10].id;
  const inId = session.home.bench[0].id;
  const subRes = makeLiveSubstitution(session, 'home', outId, inId);
  assert.equal(subRes.ok, true);
  assert.equal(session.home.subsUsed, 1);
  assert.equal(session.home.starters[10].id, inId);
  assert.equal(session.home.starters[10].condition, 100);

  // Finish match
  finishLiveMatchInstantly(session);
  assert.equal(session.phase, 'fulltime');
  assert.ok(session.minute >= 92);
  assert.ok(session.manOfTheMatch);
  assert.equal(session.stats.possession.home + session.stats.possession.away, 100);
});

test('applyLiveMatchToLeague commits completed score, events, stats and matchHistory cleanly', () => {
  const { league, fixture } = makeLeagueFixture();
  const session = createLiveMatchSession(league, fixture, { seedSuffix: 'unit-3' });
  finishLiveMatchInstantly(session);

  const applied = applyLiveMatchToLeague(league, session);
  assert.equal(applied.error, undefined);
  assert.equal(applied.fixture.status, 'completed');
  assert.equal(applied.fixture.syncedVia, 'In-Game Simulation');
  assert.equal(applied.fixture.homeScore, session.home.score);
  assert.equal(applied.fixture.awayScore, session.away.score);
  assert.equal(applied.league.matchHistory.length, 1);
  assert.equal(applied.league.matchHistory[0].source, 'in-game-live-simulation');

  const html = renderLiveMatchOverlay(session, { controlledSide: 'home' });
  assert.match(html, /data-live-match-overlay="1"/);
  assert.match(html, /live-match-pitch-canvas/);
  assert.match(html, /Real Madrid/);
  assert.match(html, /FC Bayern/);
});
