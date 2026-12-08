import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { renderFinanceTabView, renderMailInboxView } from '../src/mail-finance-agent.mjs';
import { renderCommandTransferHubView, renderToppsFlipCard } from '../src/transfer-hub-view.mjs';
import { advanceScoutingAssignments, getPlayerScoutingReport, scoutPlayer } from '../src/scouting-talent-core.mjs';

const EMOJI_REGEX = /[\p{Extended_Pictographic}]/u;

function buildTransferFinanceFixture() {
  const players = [
    { id: 'p-saka', name: 'Bukayo Saka', position: 'RW', rating: 88, age: 25, potential: 91, club: 'FC Arsenal' },
    { id: 'p-rice', name: 'Declan Rice', position: 'CDM', rating: 87, age: 27, potential: 88, club: 'FC Arsenal' },
    { id: 'p-musiala', name: 'Jamal Musiala', position: 'CAM', rating: 89, age: 23, potential: 94, club: 'Bayern München' },
    { id: 'p-wirtz', name: 'Florian Wirtz', position: 'CAM', rating: 88, age: 23, potential: 94, club: 'Bayer Leverkusen' },
  ];

  const league = {
    name: 'Super League Finance UI Test',
    season: '2026/27',
    currentDate: '2026-08-14',
    teams: [
      { id: 'arsenal', name: 'FC Arsenal', managerName: 'Coach', managerType: 'human', budget: 145, freeWageBudget: 35 },
      { id: 'bayern', name: 'Bayern München', managerName: 'CPU Bayern', managerType: 'cpu', budget: 160, freeWageBudget: 40 },
      { id: 'leverkusen', name: 'Bayer Leverkusen', managerName: 'CPU Lev', managerType: 'cpu', budget: 130, freeWageBudget: 28 },
    ],
    draft: {
      order: ['arsenal', 'bayern', 'leverkusen'],
      picks: [
        { playerId: 'p-saka', playerName: 'Bukayo Saka', position: 'RW', rating: 88, teamId: 'arsenal', teamName: 'FC Arsenal' },
        { playerId: 'p-rice', playerName: 'Declan Rice', position: 'CDM', rating: 87, teamId: 'arsenal', teamName: 'FC Arsenal' },
        { playerId: 'p-musiala', playerName: 'Jamal Musiala', position: 'CAM', rating: 89, teamId: 'bayern', teamName: 'Bayern München' },
        { playerId: 'p-wirtz', playerName: 'Florian Wirtz', position: 'CAM', rating: 88, teamId: 'leverkusen', teamName: 'Bayer Leverkusen' },
      ],
    },
    contracts: {},
    scouting: {},
    shortlists: {},
    mailItems: [],
    calls: [],
    pendingDeals: [],
    agentNegotiations: [],
    activeBonusClauses: [
      {
        id: 'bc-1',
        buyerTeamId: 'arsenal',
        sellerTeamId: 'bayern',
        playerName: 'Bukayo Saka',
        label: '15 Saisontore',
        amountM: 4.5,
        status: 'active',
      },
      {
        id: 'bc-2',
        buyerTeamId: 'arsenal',
        sellerTeamId: 'leverkusen',
        playerName: 'Declan Rice',
        label: 'CL-Viertelfinale',
        amountM: 2.0,
        paidAmountM: 2.0,
        status: 'triggered',
      },
    ],
  };

  return { league, players, teamId: 'arsenal' };
}

test('styles-transfer-finance.css exists with dark thin scrollbars, spotlight sheen, split bar, reduced-motion, and zero emojis', () => {
  const cssPath = path.resolve('styles-transfer-finance.css');
  assert.equal(fs.existsSync(cssPath), true, 'styles-transfer-finance.css must exist');

  const css = fs.readFileSync(cssPath, 'utf8');
  assert.ok(css.includes('scrollbar-width: thin'), 'Expected dark thin scrollbar declaration');
  assert.ok(css.includes('::-webkit-scrollbar'), 'Expected WebKit thin scrollbar styling');
  assert.ok(css.includes('--spot-x'), 'Expected ReactBits spotlight sheen CSS variables');
  assert.ok(css.includes('.tf-split-bar-track') && css.includes('.tf-split-thumb'), 'Expected two-tone split bar styling');
  assert.ok(css.includes('@media (prefers-reduced-motion: reduce)'), 'Expected reduced-motion accessibility support');
  assert.equal(EMOJI_REGEX.test(css), false, 'styles-transfer-finance.css must contain zero emojis');
});

test('renderFinanceTabView renders 4 spotlight KPI tiles with data-anim-count, two-tone split bar, hairline cashflow cards, and zero emojis', () => {
  const { league, players, teamId } = buildTransferFinanceFixture();
  const html = renderFinanceTabView({
    league,
    players,
    activeManagerTeamId: teamId,
  });

  // 4 required KPIs
  assert.ok(html.includes('Transferbudget'), 'Expected Transferbudget KPI');
  assert.ok(html.includes('Gehaltsbudget'), 'Expected Gehaltsbudget KPI');
  assert.ok(html.includes('Verfügbare Reserve'), 'Expected Verfügbare Reserve KPI');
  assert.ok(html.includes('Aktive Bonusklauseln'), 'Expected Aktive Bonusklauseln KPI');

  // ReactBits spotlight & Motion Primitives counters
  assert.ok(html.includes('data-spotlight-card="1"'), 'Expected spotlight hover sheen attribute');
  assert.ok(html.includes('data-anim-count='), 'Expected Motion Primitives data-anim-count counters');

  // Split bar & interactive FIFA slider preserved
  assert.ok(html.includes('data-testid="finance-split-bar"'), 'Expected visual Transfer vs. Gehaltsbudget split bar');
  assert.ok(html.includes('tf-split-thumb'), 'Expected glowing split bar thumb');
  assert.ok(html.includes('id="fifa-budget-slider"'), 'Expected interactive budget split slider');
  assert.ok(html.includes('data-action="apply-fifa-budget-split"'), 'Expected apply split button');

  // Cashflow & Gehaltsstruktur hairline cards
  assert.ok(html.includes('Finanzstruktur &amp; Verpflichtungen'), 'Expected Cashflow card');
  assert.ok(html.includes('Top-Verdiener im Kader'), 'Expected Gehaltsstruktur card');
  assert.ok(html.includes('tf-hairline-row'), 'Expected hairline dividers');
  assert.ok(html.includes('tf-scroll-surface'), 'Expected dark thin scrollbar surface class');

  // Zero emojis
  assert.equal(EMOJI_REGEX.test(html), false, 'renderFinanceTabView output must contain zero emojis');
});

test('renderCommandTransferHubView renders upgraded compact finance widget, split bar, inquiry & Face-to-Face buttons, and zero emojis', () => {
  const { league: baseLeague, players, teamId } = buildTransferFinanceFixture();
  // Time-based scouting: day 0 starts assignment (0%), only advancing days unlocks 100% report
  const scouted = scoutPlayer(baseLeague, teamId, players[2], { full: true });
  assert.equal(scouted.error, undefined);
  assert.equal(getPlayerScoutingReport(scouted.league, teamId, players[2]).isFullyScouted, false, 'Day 0 must NOT unlock instant 100%');
  const advanced = advanceScoutingAssignments(scouted.league, { hoursAdvanced: 14 * 24, allPlayers: players });
  const league = advanced.league;
  assert.equal(getPlayerScoutingReport(league, teamId, players[2]).isFullyScouted, true, 'Musiala should be 100% scouted after 14 days');

  const html = renderCommandTransferHubView({
    league,
    players,
    activeManagerTeamId: teamId,
  });

  // Compact Finance Widget inside TransferHub
  assert.ok(html.includes('data-testid="transferhub-finance-widget"'), 'Expected upgraded compact finance widget');
  assert.ok(html.includes('Transferbudget'));
  assert.ok(html.includes('Gehaltsbudget'));
  assert.ok(html.includes('Verfügbare Reserve'));
  assert.ok(html.includes('Aktive Bonusklauseln'));
  assert.ok(html.includes('data-testid="finance-split-bar"'), 'Expected split bar inside TransferHub widget');
  assert.ok(html.includes('data-anim-count='), 'Expected animated counters in TransferHub');
  assert.ok(html.includes('data-spotlight-card="1"'), 'Expected spotlight cards in TransferHub');

  // Airy header + Inquiry & Face-to-Face Büro actions
  assert.ok(html.includes('tf-hub-header'), 'Expected airy TransferHub header');
  assert.ok(html.includes('Verein fragen'), 'Expected Verein fragen inquiry button');
  assert.ok(html.includes('Spieler fragen'), 'Expected Spieler fragen inquiry button');
  assert.ok(html.includes('Face-to-Face Büro'), 'Expected Face-to-Face Büro action button');
  assert.ok(html.includes('data-action="inquire-club"'), 'Expected inquire-club action');
  assert.ok(html.includes('data-action="inquire-player"'), 'Expected inquire-player action');
  assert.ok(html.includes('data-action="open-face2face"'), 'Expected open-face2face action');

  // Zero instant-scout buttons anywhere in TransferHub
  assert.equal(html.includes('scout-player-full'), false, 'Must NEVER render instant scout-player-full button');
  assert.equal(html.includes('Scouten (100%)'), false, 'Must NEVER render Scouten (100%) button label');

  // Zero emojis
  assert.equal(EMOJI_REGEX.test(html), false, 'renderCommandTransferHubView output must contain zero emojis');
});

test('TransferHub, ToppsFlipCard, and MailInbox enforce strict Fog-of-War with zero instant-scout or indirect leaks', () => {
  const { league: baseLeague, players, teamId } = buildTransferFinanceFixture();
  // Put unscouted Wirtz (88 OVR) on shortlist & Musiala (89 OVR) on active day-0 scouting assignment
  const started = scoutPlayer(baseLeague, teamId, players[2]);
  const league = {
    ...started.league,
    shortlists: { [teamId]: ['p-musiala', 'p-wirtz'] },
  };

  // 1. Shortlist tab shows unscouted players WITHOUT exact OVR, WITHOUT exact MW, WITHOUT instant scout button
  const hubShortlistHtml = renderCommandTransferHubView({
    league,
    players,
    activeManagerTeamId: teamId,
    marketTab: 'shortlist',
  });
  assert.equal(hubShortlistHtml.includes('scout-player-full'), false, 'Shortlist must not have scout-player-full');
  assert.equal(hubShortlistHtml.includes('Scouten (100%)'), false, 'Shortlist must not have Scouten (100%)');
  assert.ok(hubShortlistHtml.includes('Unterwegs ('), 'Active scouting player must display Unterwegs progress status');
  assert.ok(hubShortlistHtml.includes('Scout entsenden ('), 'Unscouted player must display time-based Scout entsenden button');
  assert.equal(hubShortlistHtml.includes('MW 6'), false, 'Unscouted player must not leak exact MW');
  assert.equal(hubShortlistHtml.includes('Ausstiegsklausel ziehen'), false, 'Unscouted player must not leak exact release clause');

  // 2. ToppsFlipCard under Fog-of-War hides rarity tier, exact stat bar widths, exact fee, and uses time-based scout button
  const fogCardHtml = renderToppsFlipCard({
    id: 'p-musiala',
    name: 'Jamal Musiala',
    clubName: 'Bayern München',
    position: 'CAM',
    rawRating: 91,
    displayedOvr: '86–94',
    isFullyScouted: false,
    scoutingLevel: 0,
    isScoutingActive: false,
    estimatedDays: 9,
    estimatedFee: 94.5,
    backStats: [
      { key: 'PAC', value: '84–92', raw: 89 },
      { key: 'SHO', value: '79–87', raw: 84 },
    ],
  });
  assert.equal(fogCardHtml.includes('scout-player-full'), false, 'ToppsFlipCard must not use scout-player-full');
  assert.ok(fogCardHtml.includes('data-action="scout-player"'), 'ToppsFlipCard must use data-action="scout-player"');
  assert.ok(fogCardHtml.includes('Scout entsenden (9T)'), 'ToppsFlipCard must show duration');
  assert.equal(fogCardHtml.includes('is-icon'), false, 'Unscouted 91 OVR Topps card must not leak is-icon rarity');
  assert.equal(fogCardHtml.includes('width:89%'), false, 'Unscouted Topps card must not leak raw stat bar width');
  assert.equal(fogCardHtml.includes('94,5M'), false, 'Unscouted Topps card must not leak exact market value');

  // 3. Mail Compose dropdown must NOT leak exact OVR or MW of unscouted rival players
  const mailHtml = renderMailInboxView({
    league,
    players,
    activeManagerTeamId: teamId,
    composeTargetTeamId: 'bayern',
  });
  assert.equal(mailHtml.includes('OVR 89'), false, 'Mail compose dropdown must not leak unscouted rival exact OVR');
  assert.ok(mailHtml.includes('Ungescoutet'), 'Mail compose dropdown should mark unscouted rival player');
});
