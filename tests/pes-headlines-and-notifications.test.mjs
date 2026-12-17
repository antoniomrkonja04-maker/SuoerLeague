import test from 'node:test';
import assert from 'node:assert/strict';

import {
  TOPIC_BACKDROPS,
  buildPesHeadlineStories,
  renderPesHeadlineCarousel,
} from '../src/pes-headline-carousel.mjs';
import {
  collectImportantNotifications,
  renderLiveNotificationBanner,
  renderNotificationDrawer,
} from '../src/notifications-core.mjs';
import { SCENARIO_STOCK_PHOTOS, resolveNewsScenarioMedia } from '../src/news-media.mjs';
import { renderNewsView } from '../src/news-view.mjs';

function makeFixtureLeague() {
  return {
    name: 'Super League',
    season: '2026/27',
    teams: [
      { id: 'club-1', name: 'FC Bayern München', shortName: 'FCB', managerName: 'Antonio', budget: 240 },
      { id: 'club-2', name: 'Real Madrid', shortName: 'RMA', managerName: 'CPU', budget: 280 },
    ],
    draft: {
      picks: [
        { playerId: 'p-1', teamId: 'club-1', playerName: 'Jamal Musiala' },
        { playerId: 'p-2', teamId: 'club-2', playerName: 'Kylian Mbappé' },
      ],
    },
    news: [
      {
        id: 'n-1',
        type: 'transfer-completed',
        category: 'transfers',
        badge: 'HERE WE GO',
        playerId: 'p-1',
        playerName: 'Jamal Musiala',
        buyerTeamId: 'club-1',
        sellerTeamId: 'club-2',
        teamIds: ['club-1', 'club-2'],
        fee: 110,
        text: 'OFFIZIELL: Jamal Musiala wechselt zu FC Bayern München!',
        createdAt: '2026-08-05T12:00:00Z',
      },
    ],
    mailOffers: [
      {
        id: 'mo-1',
        fromTeamId: 'club-2',
        toTeamId: 'club-1',
        playerId: 'p-1',
        playerName: 'Jamal Musiala',
        fee: 95,
        status: 'pending',
      },
    ],
    faceToFaceSessions: [
      {
        id: 'f2f-1',
        buyerTeamId: 'club-2',
        sellerTeamId: 'club-1',
        playerId: 'p-1',
        status: 'awaiting_consent',
        round: 1,
      },
    ],
    matchLobbies: [
      {
        id: 'lob-1',
        code: 'SL-9999',
        homeTeamId: 'club-1',
        awayTeamId: 'club-2',
        status: 'ready',
      },
    ],
    preseasonBidding: {
      recaps: [
        {
          day: 2,
          events: [
            { playerId: 'p-2', playerName: 'Kylian Mbappé', winnerTeamId: 'club-2', outbidTeamIds: ['club-1'], fee: 145 },
          ],
        },
      ],
    },
    scoutingAssignments: [
      { id: 'sc-1', teamId: 'club-1', region: 'iberia', regionLabel: 'Iberia', status: 'completed', progressPct: 100, foundPlayerIds: ['p-2'] },
    ],
    playerDynamics: {
      'p-1': { morale: 22 },
    },
  };
}

const samplePlayers = [
  { id: 'p-1', name: 'Jamal Musiala', rating: 89, fmUid: '28124579', eaId: '256790' },
  { id: 'p-2', name: 'Kylian Mbappé', rating: 92, fmUid: '85139014', eaId: '231747' },
];

test('buildPesHeadlineStories and renderPesHeadlineCarousel render themed photo, club crest, player face, and BlurText', () => {
  const league = makeFixtureLeague();
  const stories = buildPesHeadlineStories(league, samplePlayers, 'club-1');
  assert.ok(stories.length >= 2);
  assert.equal(stories[0].backdropUrl, TOPIC_BACKDROPS.transfers);
  assert.equal(stories[0].player.id, 'p-1');

  const html = renderPesHeadlineCarousel({
    league,
    players: samplePlayers,
    activeManagerTeamId: 'club-1',
    activeIndex: 0,
    surface: 'dashboard',
  });
  assert.ok(html.includes('data-testid="pes-headline-carousel"'));
  assert.ok(!html.includes('data-rb-tilt'));
  assert.ok(html.includes('rb-blur-text'));
  assert.ok(html.includes('sl-player-portrait'));
  assert.ok(html.includes('sl-club-crest'));
  assert.ok(html.includes('pes-headline-next'));
  assert.equal(/\p{Extended_Pictographic}/u.test(html), false, 'Carousel must contain zero emojis');
});

test('collectImportantNotifications detects offers, F2F, lobbies, outbids, scouting, and morale crises with zero emojis', () => {
  const league = makeFixtureLeague();
  const notifs = collectImportantNotifications(league, samplePlayers, 'club-1');
  const kickers = notifs.map((n) => n.kicker);
  assert.ok(kickers.includes('TRANSFERANGEBOT'));
  assert.ok(kickers.includes('F2F-EINLADUNG'));
  assert.ok(kickers.includes('1V1 MATCH-LOBBY'));
  assert.ok(kickers.includes('ÜBERBOTEN'));
  assert.ok(kickers.includes('SCOUTING FERTIG'));
  assert.ok(kickers.includes('KABINEN-ALARM'));

  const drawerHtml = renderNotificationDrawer({
    notifications: notifs,
    readIds: new Set([notifs[0].id]),
    league,
  });
  assert.ok(drawerHtml.includes('data-testid="notification-drawer"'));
  assert.ok(drawerHtml.includes('data-action="mark-all-notifications-read"'));
  assert.equal(/\p{Extended_Pictographic}/u.test(drawerHtml), false, 'Drawer must contain zero emojis');

  const liveHtml = renderLiveNotificationBanner(notifs[0], league);
  assert.ok(liveHtml.includes('data-testid="live-event-banner"'));
  assert.ok(liveHtml.includes('sl-live-notif-timer'));
  assert.equal(/\p{Extended_Pictographic}/u.test(liveHtml), false, 'Live banner must contain zero emojis');
});

test('resolveNewsScenarioMedia maps transfer, match, morale, injury, and scout scenarios and renderNewsView displays stock media', () => {
  assert.equal(resolveNewsScenarioMedia({ type: 'transfer-completed', category: 'transfers' }).url, SCENARIO_STOCK_PHOTOS['transfer-completed'].url);
  assert.equal(resolveNewsScenarioMedia({ type: 'human-match-result', category: 'matchday' }).url, SCENARIO_STOCK_PHOTOS['human-match-result'].url);
  assert.equal(resolveNewsScenarioMedia({ type: 'morale-crisis', category: 'my-club' }).url, SCENARIO_STOCK_PHOTOS['morale-crisis'].url);
  assert.equal(resolveNewsScenarioMedia({ type: 'injury-suspension', category: 'matchday' }).url, SCENARIO_STOCK_PHOTOS['injury-suspension'].url);
  assert.equal(resolveNewsScenarioMedia({ type: 'scout-poached', category: 'transfers' }).url, SCENARIO_STOCK_PHOTOS['scout-poached'].url);
  assert.equal(resolveNewsScenarioMedia({ type: 'custom', category: 'fans', text: 'Schönen Abend an alle!' }), null);

  const league = makeFixtureLeague();
  const newsHtml = renderNewsView({
    league,
    activeCategory: 'all',
    activeManagerTeamId: 'club-1',
    players: samplePlayers,
  });
  assert.ok(newsHtml.includes('class="news-post-media"'));
  assert.ok(newsHtml.includes('class="news-post-media-cap"'));
});

test('NewsHub v3 renders channels | timeline | widgets grid with ticker, spotlight widgets and zero legacy collisions', () => {
  const league = makeFixtureLeague();
  const html = renderNewsView({
    league,
    activeCategory: 'all',
    activeManagerTeamId: 'club-1',
    players: samplePlayers,
  });
  for (const marker of ['nhx-page', 'nhx-grid', 'newshub-grid', 'newshub-left', 'newshub-center', 'newshub-right', 'nhx-ticker', 'nhx-channels']) {
    assert.ok(html.includes(marker), `expected ${marker}`);
  }
  assert.ok(html.includes('data-action="select-news-category"'));
  assert.ok(html.includes('id="news-composer-form"'));
  assert.ok(html.includes('data-rb-spotlight'));
  assert.equal(/class="[^"]*\b(hub-nh-|nh-editorial)/.test(html), false, 'legacy hub-nh classes must be gone');
  assert.equal(/\p{Extended_Pictographic}/u.test(html), false, 'no emojis');
});