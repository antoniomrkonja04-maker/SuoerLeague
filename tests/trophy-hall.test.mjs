import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import {
  collectTrophyHallItems,
  getTrophyHallSummary,
  renderTrophyHallView,
  SHOWCASE_TROPHY_TYPES,
} from '../src/trophy-hall-view.mjs';
import {
  createTrophyMeshGroup,
  mountTrophyHall3D,
  normalizeTrophy3DType,
  SUPPORTED_TROPHY_3D_TYPES,
  unmountTrophyHall3D,
} from '../src/trophy-hall-3d.mjs';

function createRichLeague() {
  return {
    name: 'European Super League',
    season: '2027/28',
    teams: [
      { id: 'club-1', name: 'Real Madrid', managerName: 'Admin', managerType: 'human' },
      { id: 'club-2', name: 'Bayern München', managerName: 'CPU 1', managerType: 'cpu' },
      { id: 'club-3', name: 'Arsenal', managerName: 'CPU 2', managerType: 'cpu' },
      { id: 'club-4', name: 'FC Barcelona', managerName: 'CPU 3', managerType: 'cpu' },
    ],
    trophyCabinet: [
      {
        id: 'cab-super-2627',
        type: 'super-league',
        title: 'Super League Meisterschale',
        season: '2026/27',
        winnerTeamId: 'club-1',
        winnerTeamName: 'Real Madrid',
        winnerPlayerId: '',
        winnerPlayerName: '',
        statLine: '132 Pkt · 42S-6U-10N · TD +74',
        awardedAt: '2027-05-30T20:00:00Z',
      },
      {
        id: 'cab-ballon-2627',
        type: 'ballon-dor',
        title: "Ballon d'Or",
        season: '2026/27',
        winnerTeamId: 'club-1',
        winnerTeamName: 'Real Madrid',
        winnerPlayerId: 'p-mbappe',
        winnerPlayerName: 'Kylian Mbappé',
        statLine: 'Note 8.34 · 41 Tore · 16 Vorlagen',
        awardedAt: '2027-05-30T20:05:00Z',
      },
      {
        id: 'cab-glove-2627',
        type: 'golden-glove',
        title: 'Goldener Handschuh',
        season: '2026/27',
        winnerTeamId: 'club-3',
        winnerTeamName: 'Arsenal',
        winnerPlayerId: 'p-raya',
        winnerPlayerName: 'David Raya',
        statLine: '24 Weiße Westen',
        awardedAt: '2027-05-30T20:02:00Z',
      },
    ],
    seasonHistory: [
      {
        season: '2026/27',
        // Duplicate of cab-super-2627 — must be deduplicated cleanly
        leagueChampion: {
          teamId: 'club-1',
          teamName: 'Real Madrid',
          points: 132,
          wins: 42,
          draws: 6,
          losses: 10,
          goalDifference: 74,
        },
        // Not in trophyCabinet — must be backfilled
        knockoutChampion: {
          teamId: 'club-2',
          teamName: 'Bayern München',
          runnerUpTeamId: 'club-1',
          runnerUpTeamName: 'Real Madrid',
        },
        topScorer: {
          playerId: 'p-haaland',
          playerName: 'Erling Haaland',
          teamId: 'club-2',
          teamName: 'Bayern München',
          goals: 44,
          assists: 7,
          matches: 54,
        },
        topAssister: {
          playerId: 'p-saka',
          playerName: 'Bukayo Saka',
          teamId: 'club-3',
          teamName: 'Arsenal',
          assists: 25,
          goals: 18,
        },
        promotionRelegation: {
          tier2Promoted: [
            { teamId: 't2-porto', teamName: 'FC Porto', via: 'direct' },
          ],
          tier3Promoted: [
            { teamId: 't3-celtic', teamName: 'Celtic FC', via: 'playoff' },
          ],
        },
      },
    ],
    knockout: {
      champion: {
        teamId: 'club-4',
        teamName: 'FC Barcelona',
        runnerUpTeamId: 'club-3',
        runnerUpTeamName: 'Arsenal',
      },
    },
  };
}

test('collectTrophyHallItems combines trophyCabinet, seasonHistory backfill, live knockout champion, and deduplicates cleanly', () => {
  const league = createRichLeague();
  const items = collectTrophyHallItems(league);

  const earned = items.filter((item) => item.unlocked);
  const superLeagueWins = earned.filter((item) => item.type === 'super-league' && item.season === '2026/27');
  assert.equal(superLeagueWins.length, 1, 'Duplicate 2026/27 Super League title must be deduplicated');
  assert.equal(superLeagueWins[0].id, 'cab-super-2627', 'Explicit trophyCabinet entry must take priority over backfill');

  // Verify backfilled entries exist
  assert.ok(earned.some((item) => item.type === 'knockout' && item.winnerTeamId === 'club-2' && item.season === '2026/27'));
  assert.ok(earned.some((item) => item.type === 'knockout' && item.winnerTeamId === 'club-4' && item.season === '2027/28'));
  assert.ok(earned.some((item) => item.type === 'golden-boot' && item.winnerPlayerName === 'Erling Haaland'));
  assert.ok(earned.some((item) => item.type === 'top-assists' && item.winnerPlayerName === 'Bukayo Saka'));
  assert.ok(earned.some((item) => item.type === 'promotion' && item.winnerTeamName === 'FC Porto'));
  assert.ok(earned.some((item) => item.type === 'promotion' && item.winnerTeamName === 'Celtic FC'));
  assert.ok(earned.some((item) => item.type === 'ballon-dor' && item.winnerPlayerName === 'Kylian Mbappé'));
  assert.ok(earned.some((item) => item.type === 'golden-glove' && item.winnerPlayerName === 'David Raya'));

  // Historical winners list on knockout trophy includes both seasons
  const koTrophy = earned.find((item) => item.type === 'knockout');
  assert.ok(koTrophy.history.length >= 2);
});

test('collectTrophyHallItems populates all 6 locked Showcase Slots on fresh Season 1 save and supports club filtering', () => {
  const emptyLeague = {
    season: '2026/27',
    teams: [
      { id: 'club-1', name: 'Real Madrid' },
      { id: 'club-2', name: 'Bayern München' },
    ],
    trophyCabinet: [],
    seasonHistory: [],
  };

  const freshItems = collectTrophyHallItems(emptyLeague);
  assert.equal(freshItems.length, SHOWCASE_TROPHY_TYPES.length);
  assert.ok(freshItems.every((item) => item.unlocked === false && item.isShowcaseSlot === true));
  for (const type of SHOWCASE_TROPHY_TYPES) {
    assert.ok(freshItems.some((item) => item.type === type), `Missing showcase slot for ${type}`);
  }

  // Club filter isolates club-1's earned trophies and keeps locked showcase slots for un-won types
  const richLeague = createRichLeague();
  const realSummary = getTrophyHallSummary(richLeague, { filterClubId: 'club-1' });
  assert.equal(realSummary.totalEarned, 2); // Super League + Ballon d'Or
  assert.ok(realSummary.earnedItems.every((i) => i.winnerTeamId === 'club-1'));
  assert.ok(realSummary.lockedItems.some((i) => i.type === 'knockout'));
  assert.ok(realSummary.lockedItems.some((i) => i.type === 'golden-boot'));
  assert.ok(realSummary.totalPrestige >= 190);
});

test('renderTrophyHallView renders illuminated cabinet shelves, 3D mounts, and click-to-inspect detail stage', () => {
  const league = createRichLeague();

  // 1. Default cabinet view (no inspection open)
  const cabinetHtml = renderTrophyHallView(league, {
    activeManagerTeamId: 'club-1',
  });
  assert.ok(cabinetHtml.includes('trophy-hall-view'));
  assert.ok(cabinetHtml.includes('th-cabinet-frame'));
  assert.ok(cabinetHtml.includes('th-cabinet-shelf'));
  assert.ok(cabinetHtml.includes('th-shelf-led-bar'));
  assert.ok(cabinetHtml.includes('th-shelf-ledge'));
  assert.ok(cabinetHtml.includes('data-action="select-trophy"'));
  assert.ok(cabinetHtml.includes('data-trophy-id="cab-super-2627"'));
  assert.ok(cabinetHtml.includes('data-trophy-3d-type="super-league"'));
  assert.ok(cabinetHtml.includes('data-trophy-3d-type="knockout"'));
  assert.ok(cabinetHtml.includes('data-trophy-3d-type="ballon-dor"'));
  assert.ok(cabinetHtml.includes('th-brass-plate'));
  assert.ok(cabinetHtml.includes('Real Madrid'));
  assert.ok(cabinetHtml.includes('Kylian Mbappé'));
  assert.ok(!cabinetHtml.includes('data-trophy-3d-inspect="1"'), 'Inspect stage should not render when selectedTrophyId is empty');

  // 2. Selected trophy opens smooth click-to-inspect detail stage
  const inspectHtml = renderTrophyHallView(league, {
    selectedTrophyId: 'cab-ballon-2627',
    activeManagerTeamId: 'club-1',
  });
  assert.ok(inspectHtml.includes('th-inspect-stage'));
  assert.ok(inspectHtml.includes('data-trophy-3d-inspect="1"'));
  assert.ok(inspectHtml.includes('data-trophy-3d-type="ballon-dor"'));
  assert.ok(inspectHtml.includes('data-action="close-trophy-inspect"'));
  assert.ok(inspectHtml.includes('Zurück in den Schrank'));
  assert.ok(inspectHtml.includes('Kylian Mbappé'));
  assert.ok(inspectHtml.includes('Note 8.34'));
  assert.ok(inspectHtml.includes('Historische Gewinner'));
  assert.ok(inspectHtml.includes('Prestige-Wertung'));
});

test('renderTrophyHallView strictly escapes malicious HTML/XSS payloads', () => {
  const xssLeague = {
    season: '2026/27<script>alert(1)</script>',
    teams: [
      { id: 'evil-1', name: '<img src=x onerror=alert(1)> FC' },
    ],
    trophyCabinet: [
      {
        id: 'evil-trophy-"quote',
        type: 'ballon-dor',
        title: '<svg onload=alert(2)>Ballon',
        season: '2026/27',
        winnerTeamId: 'evil-1',
        winnerTeamName: '<img src=x onerror=alert(1)> FC',
        winnerPlayerId: 'p-evil',
        winnerPlayerName: '"><script>evil()</script>',
        statLine: '<b>40 Tore</b>',
      },
    ],
    seasonHistory: [],
  };

  const html = renderTrophyHallView(xssLeague, {
    selectedTrophyId: 'evil-trophy-"quote',
    activeManagerTeamId: 'evil-1',
  });

  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(!html.includes('<img src=x onerror=alert(1)>'));
  assert.ok(!html.includes('<svg onload=alert(2)>'));
  assert.ok(!html.includes('<script>evil()</script>'));
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt; FC'));
  assert.ok(html.includes('&lt;svg onload=alert(2)&gt;Ballon'));
});

test('mountTrophyHall3D and unmountTrophyHall3D are safe no-ops in Node and all 3D sculptures construct valid Three.js meshes', () => {
  const mountResult = mountTrophyHall3D(null);
  assert.deepEqual(mountResult, { mountedShelves: 0, mountedInspect: false });
  assert.doesNotThrow(() => mountTrophyHall3D());
  assert.doesNotThrow(() => unmountTrophyHall3D());

  assert.equal(normalizeTrophy3DType('henkelpott'), 'knockout');
  assert.equal(normalizeTrophy3DType('unknown-kind'), 'super-league');

  for (const type of SUPPORTED_TROPHY_3D_TYPES) {
    for (const unlocked of [true, false]) {
      const group = createTrophyMeshGroup(type, { unlocked });
      assert.ok(group instanceof THREE.Group, `${type} should return THREE.Group`);
      let meshCount = 0;
      group.traverse((child) => {
        if (child.isMesh) meshCount += 1;
      });
      assert.ok(meshCount >= 4, `Expected sculptural multi-mesh trophy for ${type} (got ${meshCount})`);
    }
  }
});

test('Zero emojis exist in trophy-hall source and stylesheet files', () => {
  const emojiRegex = /[\p{Extended_Pictographic}]/u;
  const ownedFiles = [
    'src/trophy-hall-3d.mjs',
    'src/trophy-hall-view.mjs',
    'styles-trophy-hall.css',
  ];
  for (const file of ownedFiles) {
    const content = fs.readFileSync(file, 'utf8');
    assert.equal(emojiRegex.test(content), false, `Expected zero emojis in ${file}`);
  }
});
