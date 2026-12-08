import test from 'node:test';
import assert from 'node:assert/strict';
import { getMatchdayState, getNextOpenMatchdayDate, isTodaysHumanFixture } from '../src/matchday-core.mjs';
import { renderMatchdayCard } from '../src/matchday-view.mjs';

const teams = [
  { id: 'city', name: 'Manchester City', managerType: 'human' },
  { id: 'bayern', name: 'FC Bayern', managerType: 'human' },
  { id: 'cpu', name: 'CPU Club', managerType: 'cpu' },
];

function makeLeague(fixtures, currentDate = '2026-08-05') {
  return { currentDate, teams, schedule: fixtures };
}

test('next open matchday date prefers today, then the earliest future fixture, and returns null after the season', () => {
  const future = makeLeague([
    { id: 'later', date: '2026-08-13', homeId: 'city', awayId: 'bayern', round: 3, status: 'scheduled' },
    { id: 'soon', date: '2026-08-09', homeId: 'city', awayId: 'cpu', round: 2, status: 'scheduled' },
  ]);
  const today = makeLeague([
    { id: 'today', date: '2026-08-05', homeId: 'city', awayId: 'cpu', round: 1, status: 'scheduled' },
    { id: 'soon', date: '2026-08-09', homeId: 'city', awayId: 'bayern', round: 2, status: 'scheduled' },
  ]);
  const finished = makeLeague([
    { id: 'done', date: '2026-08-05', homeId: 'city', awayId: 'cpu', round: 1, status: 'completed' },
  ]);

  assert.equal(getNextOpenMatchdayDate(today), '2026-08-05');
  assert.equal(getNextOpenMatchdayDate(future), '2026-08-09');
  assert.equal(getNextOpenMatchdayDate(finished), null);
});

test('today human fixture eligibility rejects future, completed, CPU, and unknown fixtures', () => {
  const league = makeLeague([
    { id: 'today-human', date: '2026-08-05', homeId: 'city', awayId: 'bayern', round: 1, status: 'scheduled' },
    { id: 'future-human', date: '2026-08-09', homeId: 'city', awayId: 'bayern', round: 2, status: 'scheduled' },
    { id: 'today-cpu', date: '2026-08-05', homeId: 'city', awayId: 'cpu', round: 1, status: 'scheduled' },
    { id: 'done-human', date: '2026-08-05', homeId: 'city', awayId: 'bayern', round: 3, status: 'completed' },
  ]);

  assert.equal(isTodaysHumanFixture(league, 'today-human'), true);
  assert.equal(isTodaysHumanFixture(league, 'future-human'), false);
  assert.equal(isTodaysHumanFixture(league, 'today-cpu'), false);
  assert.equal(isTodaysHumanFixture(league, 'done-human'), false);
  assert.equal(isTodaysHumanFixture(league, 'missing'), false);
});

test('today CPU fixture offers the existing in-app simulator to its manager', () => {
  const league = makeLeague([
    { id: 'today-cpu', date: '2026-08-05', homeId: 'city', awayId: 'cpu', round: 1, status: 'scheduled' },
  ]);

  const matchday = getMatchdayState(league, 'city');
  const html = renderMatchdayCard(league, 'city');

  assert.equal(matchday.fixture.id, 'today-cpu');
  assert.equal(matchday.opponent.id, 'cpu');
  assert.equal(matchday.canSimulate, true);
  assert.equal(matchday.canOpenLobby, false);
  assert.match(html, /In-App-Match simulieren/);
  assert.match(html, /data-action="open-live-match"[^>]*data-fixture-id="today-cpu"/);
});

test('today human-vs-human fixture offers only a clearly described manager lobby', () => {
  const league = makeLeague([
    { id: 'today-human', date: '2026-08-05', homeId: 'city', awayId: 'bayern', round: 1, status: 'scheduled' },
  ]);

  const matchday = getMatchdayState(league, 'city');
  const html = renderMatchdayCard(league, 'city');

  assert.equal(matchday.isHumanVsHuman, true);
  assert.equal(matchday.canSimulate, false);
  assert.equal(matchday.canOpenLobby, true);
  assert.match(html, /Manager-Lobby öffnen/);
  assert.match(html, /data-action="create-match-lobby-fixture"[^>]*data-fixture-id="today-human"/);
  assert.match(html, /startet kein FIFA-Online-Spiel/);
  assert.doesNotMatch(html, /data-action="open-live-match"/);
});

test('future human fixture remains informational with both launch actions disabled', () => {
  const league = makeLeague([
    { id: 'future-human', date: '2026-08-09', homeId: 'city', awayId: 'bayern', round: 2, status: 'scheduled' },
  ]);

  const matchday = getMatchdayState(league, 'city');
  const html = renderMatchdayCard(league, 'city');

  assert.equal(matchday.fixture.id, 'future-human');
  assert.equal(matchday.isToday, false);
  assert.equal(matchday.canSimulate, false);
  assert.equal(matchday.canOpenLobby, false);
  assert.match(html, /2026-08-09/);
  assert.match(html, /Kein offenes Spiel heute/);
  assert.doesNotMatch(html, /data-action="create-match-lobby-fixture"/);
  assert.doesNotMatch(html, /data-action="open-live-match"/);
});

test('completed current-date fixture is not offered for launch', () => {
  const league = makeLeague([
    { id: 'completed-today', date: '2026-08-05', homeId: 'city', awayId: 'cpu', round: 1, status: 'completed', homeScore: 2, awayScore: 1 },
  ]);

  const matchday = getMatchdayState(league, 'city');
  const html = renderMatchdayCard(league, 'city');

  assert.equal(matchday.fixture, null);
  assert.equal(matchday.canSimulate, false);
  assert.equal(matchday.canOpenLobby, false);
  assert.match(html, /Kein offenes Spiel heute/);
  assert.doesNotMatch(html, /data-action="(create-match-lobby-fixture|open-live-match)"/);
});

test('matchday card escapes untrusted team names', () => {
  const hostileTeams = teams.map((team) => ({ ...team }));
  hostileTeams[0].name = '<img src=x onerror=alert(1)>';
  const league = { ...makeLeague([
    { id: 'today-cpu', date: '2026-08-05', homeId: 'city', awayId: 'cpu', round: 1, status: 'scheduled' },
  ]), teams: hostileTeams };

  const html = renderMatchdayCard(league, 'city');

  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.doesNotMatch(html, /<img src=x/);
});
