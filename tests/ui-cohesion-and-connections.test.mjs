import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { adjustClubRelationship } from '../src/club-relations-core.mjs';
import { renderClubPageView } from '../src/club-page-view.mjs';
import { renderDynamicsView } from '../src/dynamics-view.mjs';
import { renderPesHexagonSvg, renderPesPlayerModal } from '../src/pes-view.mjs';
import { renderScoutingDashboardView } from '../src/scouting-dashboard-view.mjs';
import { renderCommandTransferHubView } from '../src/transfer-hub-view.mjs';
import { renderTrophyHallView } from '../src/trophy-hall-view.mjs';

const REPO_ROOT = process.cwd();
const EMOJI_RE = /[\p{Extended_Pictographic}]/u;

function buildCohesionFixture() {
  const teams = [
    { id: 'arsenal', name: 'FC Arsenal', managerName: 'Admin', managerType: 'human', budget: 240, freeWageBudget: 42 },
    { id: 'bayern', name: 'FC Bayern München', managerName: 'CPU Bayern', managerType: 'cpu', budget: 220, freeWageBudget: 38 },
    { id: 'real', name: 'Real Madrid', managerName: 'Lukas', managerType: 'human', budget: 260, freeWageBudget: 45 },
  ];

  const players = [
    { id: 'p-saka', name: 'Bukayo Saka', position: 'RW', rating: 89, potential: 92, age: 25, nationality: 'England', club: 'FC Arsenal' },
    { id: 'p-rice', name: 'Declan Rice', position: 'DM', rating: 88, potential: 90, age: 27, nationality: 'England', club: 'FC Arsenal' },
    { id: 'p-saliba', name: 'William Saliba', position: 'CB', rating: 89, potential: 92, age: 25, nationality: 'Frankreich', club: 'FC Arsenal' },
    { id: 'p-musiala', name: 'Jamal Musiala', position: 'CM', rating: 90, potential: 94, age: 23, nationality: 'Deutschland', club: 'FC Bayern München' },
    { id: 'p-kane', name: 'Harry Kane', position: 'ST', rating: 92, potential: 92, age: 32, nationality: 'England', club: 'FC Bayern München' },
    { id: 'p-free', name: 'Free Agent Star', position: 'LW', rating: 82, potential: 85, age: 24, nationality: 'Spanien', club: 'Vereinslos' },
  ];

  const picks = [
    { playerId: 'p-saka', playerName: 'Bukayo Saka', position: 'RW', rating: 89, age: 25, nationality: 'England', teamId: 'arsenal', teamName: 'FC Arsenal' },
    { playerId: 'p-rice', playerName: 'Declan Rice', position: 'DM', rating: 88, age: 27, nationality: 'England', teamId: 'arsenal', teamName: 'FC Arsenal' },
    { playerId: 'p-saliba', playerName: 'William Saliba', position: 'CB', rating: 89, age: 25, nationality: 'Frankreich', teamId: 'arsenal', teamName: 'FC Arsenal' },
    { playerId: 'p-musiala', playerName: 'Jamal Musiala', position: 'CM', rating: 90, age: 23, nationality: 'Deutschland', teamId: 'bayern', teamName: 'FC Bayern München' },
    { playerId: 'p-kane', playerName: 'Harry Kane', position: 'ST', rating: 92, age: 32, nationality: 'England', teamId: 'bayern', teamName: 'FC Bayern München' },
  ];

  let league = {
    id: 'cohesion-league',
    name: 'Cohesion Test League',
    season: '2026/27',
    currentDate: '2026-08-12',
    teams,
    draft: { order: teams.map((t) => t.id), picks, completed: true },
    contracts: {
      'p-saka': { playerId: 'p-saka', teamId: 'arsenal', salary: 12.5, contractUntil: 2029, yearsRemaining: 3, promisedRole: 'Schlüsselspieler' },
    },
    squads: {},
    scouting: {},
    shortlists: {},
    clubRelationships: {},
    trophyHall: {
      arsenal: [
        { uid: 't1', trophyId: 'league_cup', season: '2025/26', winnerName: 'FC Arsenal' },
        { uid: 't2', trophyId: 'ko_trophy', season: '2025/26', winnerName: 'FC Arsenal' },
      ],
    },
    trophyCabinet: [
      { id: 'cab-1', type: 'super-league', title: 'Super League Meisterschale', season: '2025/26', winnerTeamId: 'arsenal', winnerTeamName: 'FC Arsenal' },
      { id: 'cab-2', type: 'knockout', title: 'Champions K.-o.-Pokal', season: '2025/26', winnerTeamId: 'arsenal', winnerTeamName: 'FC Arsenal' },
    ],
    mailItems: [],
    calls: [],
    pendingDeals: [],
    agentNegotiations: [],
    matchHistory: [],
    schedule: [],
  };

  ({ league } = adjustClubRelationship(league, 'arsenal', 'bayern', 20, 'Gutes Vorgespräch im Sommer'));

  return { league, players };
}

test('TransferHub uses in-shell subview wrapper, routes budget/negotiations/scouts to canonical views, and restyles club-relations', () => {
  const { league, players } = buildCohesionFixture();

  const overviewHtml = renderCommandTransferHubView({
    league,
    players,
    activeManagerTeamId: 'arsenal',
  });
  assert.ok(overviewHtml.includes('data-view="finances"'), 'Budget card should route to canonical finances view');
  assert.ok(overviewHtml.includes('data-view="mail"'), 'Negotiations card should route to canonical mail view');
  assert.ok(overviewHtml.includes('data-view="scouting"'), 'Scouts card should route to canonical scouting view');
  assert.equal(overviewHtml.includes('data-widget-card="budget"'), false);
  assert.equal(overviewHtml.includes('data-widget-card="negotiations"'), false);
  assert.equal(overviewHtml.includes('data-widget-card="scouts"'), false);

  const squadSubviewHtml = renderCommandTransferHubView({
    league,
    players,
    activeManagerTeamId: 'arsenal',
    expandedWidget: 'squad-planning',
  });
  assert.ok(squadSubviewHtml.includes('tx-in-shell-subview'));
  assert.ok(squadSubviewHtml.includes('sl-subview-header'));
  assert.equal(squadSubviewHtml.includes('tx-bento-fullscreen'), false, 'Must NOT render fixed fullscreen takeover');
  assert.equal(squadSubviewHtml.includes('data-widget="scouts"'), false, 'Duplicate fullscreen scouts tab should be removed');

  const relationsHtml = renderCommandTransferHubView({
    league,
    players,
    activeManagerTeamId: 'arsenal',
    expandedWidget: 'relations',
  });
  assert.ok(relationsHtml.includes('tx-in-shell-subview'));
  assert.ok(relationsHtml.includes('club-relations-panel'));
  assert.ok(relationsHtml.includes('club-relations-grid'));
  assert.equal(relationsHtml.includes('scouts-hero-strip'), false, 'Club relations must not borrow scouts-hero-strip');
  assert.equal(relationsHtml.includes('#8fb0d4'), false, 'Club relations must not inline hardcoded hex colors');
});

test('ScoutingDashboardView integrates Scouts & Netzwerk tab from scouts-core', () => {
  const { league, players } = buildCohesionFixture();

  const defaultHtml = renderScoutingDashboardView(league, players, {
    activeManagerTeamId: 'arsenal',
    subTab: 'map',
  });
  assert.ok(defaultHtml.includes('Scouts &amp; Netzwerk'));
  assert.ok(defaultHtml.includes('data-subtab="scouts"'));

  const scoutsTabHtml = renderScoutingDashboardView(league, players, {
    activeManagerTeamId: 'arsenal',
    subTab: 'scouts',
    scoutScope: 'free',
  });
  assert.ok(scoutsTabHtml.includes('data-testid="scouting-network-panel"'));
  assert.ok(scoutsTabHtml.includes('In meinem Verein'));
  assert.ok(scoutsTabHtml.includes('Arbeitslos'));
  assert.ok(scoutsTabHtml.includes('Unter Vertrag bei anderen Teams'));
  assert.ok(scoutsTabHtml.includes('data-action="open-scout-contract-modal"'));
  assert.ok(scoutsTabHtml.includes('data-active-tab="scouts"'));
});

test('ClubPageView displays Club Relationship panel and offer/Face-to-Face actions for rival clubs', () => {
  const { league, players } = buildCohesionFixture();

  // Score 70 >= 65 -> Face-to-Face unlocked
  const rivalHtml = renderClubPageView({
    league,
    teamId: 'bayern',
    activeManagerTeamId: 'arsenal',
    playerPool: players,
  });
  assert.ok(rivalHtml.includes('data-testid="club-relationship-panel"'));
  assert.ok(rivalHtml.includes('70 / 100'));
  assert.ok(rivalHtml.includes('Gut'));
  assert.ok(rivalHtml.includes('Ablöse-Modifikator'));
  assert.ok(rivalHtml.includes('Verhandlungsgeduld'));
  assert.ok(rivalHtml.includes('Gutes Vorgespräch im Sommer'));
  assert.ok(rivalHtml.includes('data-action="club-start-offer"'));
  assert.ok(rivalHtml.includes('data-action="club-start-face2face"'));
  assert.ok(rivalHtml.includes('Face-to-Face freigeschaltet'));

  // Drop score below 65 -> Face-to-Face button disabled
  const { league: tenseLeague } = adjustClubRelationship(league, 'arsenal', 'bayern', -35, 'Abgebrochenes Angebot');
  const tenseHtml = renderClubPageView({
    league: tenseLeague,
    teamId: 'bayern',
    activeManagerTeamId: 'arsenal',
    playerPool: players,
  });
  assert.ok(tenseHtml.includes('35 / 100'));
  assert.match(tenseHtml, /data-action="club-start-face2face"[^>]*disabled/);

  // Own club page does not show rival relationship panel
  const ownHtml = renderClubPageView({
    league,
    teamId: 'arsenal',
    activeManagerTeamId: 'arsenal',
    playerPool: players,
  });
  assert.equal(ownHtml.includes('data-testid="club-relationship-panel"'), false);
});

test('PES Modal uses Unslop Glass SVG tokens and acts as an own/rival/free-agent action hub', () => {
  const { league, players } = buildCohesionFixture();

  const hexSvg = renderPesHexagonSvg({ SHO: 85, PAS: 84, DRI: 88, PAC: 89, PHY: 76, DEF: 55 });
  assert.equal(hexSvg.includes('#e8ff00'), false);
  assert.equal(hexSvg.includes('232, 255, 0'), false);
  assert.ok(hexSvg.includes('--sl-gold'));

  const ownModal = renderPesPlayerModal(players[0], league, {
    activeManagerTeamId: 'arsenal',
    enforceScouting: true,
  });
  assert.ok(ownModal.includes('is-own-player'));
  assert.equal(ownModal.includes('stopPropagation'), false, 'PES modal must not block document-level delegated clicks');
  assert.ok(ownModal.includes('data-action="pes-negotiate-contract"'));
  assert.ok(ownModal.includes('data-action="pes-dressing-room-talk"'));
  assert.ok(ownModal.includes('data-action="pes-toggle-transfer-list"'));

  const rivalModal = renderPesPlayerModal(players[3], league, {
    activeManagerTeamId: 'arsenal',
    enforceScouting: true,
  });
  assert.ok(rivalModal.includes('is-external-player'));
  assert.ok(rivalModal.includes('data-action="scout-player"'));
  assert.ok(rivalModal.includes('data-action="toggle-shortlist"'));
  assert.ok(rivalModal.includes('data-action="pes-make-offer"'));

  const freeAgentModal = renderPesPlayerModal(players[5], league, {
    activeManagerTeamId: 'arsenal',
    enforceScouting: true,
  });
  assert.ok(freeAgentModal.includes('data-free-agent="1"'));
  assert.ok(freeAgentModal.includes('Vertragsangebot abgeben'));
});

test('DynamicsView removes neon ring stops and TrophyHallView displays active Club Prestige Bonus', () => {
  const { league, players } = buildCohesionFixture();

  const dynHtml = renderDynamicsView(league, players, { activeManagerTeamId: 'arsenal' });
  const ringSlice = dynHtml.slice(
    dynHtml.indexOf('data-testid="cohesion-radial-ring"'),
    dynHtml.indexOf('</svg>', dynHtml.indexOf('data-testid="cohesion-radial-ring"')) + 6,
  );
  assert.equal(ringSlice.includes('#e8ff00'), false);
  assert.equal(ringSlice.includes('#38bdf8'), false);
  assert.ok(ringSlice.includes('--sl-gold') || ringSlice.includes('--sl-emerald') || ringSlice.includes('--sl-steel'));
  assert.ok(dynHtml.includes('dynamics-player-subline'));
  const dynSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/dynamics-view.mjs'), 'utf8');
  assert.equal(dynSrc.includes('#e8ff00'), false);
  assert.equal(dynSrc.includes('#38bdf8'), false);

  const trophyHtml = renderTrophyHallView(league, { activeManagerTeamId: 'arsenal' });
  // 2 trophies * (5 * 100) = 1000 prestigePoints -> Math.min(12, Math.round(1000 / 250)) = 4
  assert.ok(trophyHtml.includes('data-testid="trophy-prestige-bonus-kpi"'));
  assert.ok(trophyHtml.includes('data-testid="trophy-prestige-bonus-banner"'));
  assert.ok(trophyHtml.includes('+4'));
  assert.ok(trophyHtml.includes('Pre-Season Bidding'));
  assert.ok(trophyHtml.includes('Free Agency'));
});

test('CSS cohesion rules exist in styles-unslop-glass.css and fixed fullscreen takeover is removed from styles.css', () => {
  const unslopCss = fs.readFileSync(path.join(REPO_ROOT, 'styles-unslop-glass.css'), 'utf8');
  const mainCss = fs.readFileSync(path.join(REPO_ROOT, 'styles.css'), 'utf8');

  for (const selector of [
    '.tx-in-shell-subview',
    '.sl-subview-header',
    '.club-breadcrumb-bar',
    '.club-nav-tabs-bar',
    '.club-stat-card',
    '.club-match-card',
    '.club-fixture-item',
    '.match-report-modal',
    '.pes-modal-backdrop',
    '.pes-player-modal',
    '.club-relations-grid',
    '.bidding-grid',
  ]) {
    assert.ok(unslopCss.includes(selector), `Expected ${selector} in styles-unslop-glass.css`);
  }

  assert.equal(mainCss.includes('body:has(.tx-bento-fullscreen)'), false);
  assert.equal(mainCss.includes('#e8ff00'), false);

  for (const file of [
    'src/transfer-hub-view.mjs',
    'src/scouting-dashboard-view.mjs',
    'src/club-page-view.mjs',
    'src/pes-view.mjs',
    'src/dynamics-view.mjs',
    'src/trophy-hall-view.mjs',
    'styles-unslop-glass.css',
    'styles.css',
    'styles-dynamics.css',
    'tests/ui-cohesion-and-connections.test.mjs',
  ]) {
    const content = fs.readFileSync(path.join(REPO_ROOT, file), 'utf8');
    assert.equal(EMOJI_RE.test(content), false, `Expected zero emojis in ${file}`);
  }
});
