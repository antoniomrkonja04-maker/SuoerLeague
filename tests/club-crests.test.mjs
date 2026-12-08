import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { seedTeams } from '../src/teams.mjs';
import { TIER_2_CLUBS, TIER_3_CLUBS } from '../src/tiers-core.mjs';
import {
  CLUB_CREST_MAP,
  MAX_CREST_DATA_URL_LENGTH,
  clearClubCustomCrest,
  getClubCrestCandidates,
  getClubCrestProfile,
  hasClubCustomCrest,
  renderClubCrest,
  renderClubCrestSvg,
  setClubCustomCrest,
  validateAndNormalizeCrestDataUrl,
  wireClubCrestFallbacks,
} from '../src/club-crests.mjs';
import { renderClubPageView, renderMatchReportModal } from '../src/club-page-view.mjs';
import { renderSquadView } from '../src/squad-view.mjs';
import { SQUAD_SLOTS } from '../src/squad-core.mjs';

const VALID_PNG_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=';
const VALID_WEBP_DATA_URL = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
const VALID_JPEG_DATA_URL = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';

test('all 70 clubs (30 Tier 1 + 20 Tier 2 + 20 Tier 3) resolve verified crest candidates, bespoke colors, and match data/club-crests-map.json', async () => {
  const all70 = [...seedTeams, ...TIER_2_CLUBS, ...TIER_3_CLUBS];
  assert.equal(all70.length, 70);
  assert.equal(Object.keys(CLUB_CREST_MAP).length, 70);

  const jsonRaw = await readFile(new URL('../data/club-crests-map.json', import.meta.url), 'utf8');
  const jsonMap = JSON.parse(jsonRaw);
  assert.equal(Object.keys(jsonMap.clubs).length, 70);

  for (const club of all70) {
    const entry = CLUB_CREST_MAP[club.id];
    assert.ok(entry, `Missing CLUB_CREST_MAP entry for ${club.id} (${club.name})`);
    assert.equal(entry.name, club.name);
    assert.deepEqual(jsonMap.clubs[club.id].crestUrls, [...entry.crestUrls], `JSON drift for ${club.id}`);
    assert.equal(jsonMap.clubs[club.id].primary, entry.primary);
    assert.equal(jsonMap.clubs[club.id].secondary, entry.secondary);

    const profile = getClubCrestProfile(club);
    assert.equal(profile.matched, true);
    assert.match(profile.primary, /^#[0-9A-Fa-f]{6}$/);
    assert.match(profile.secondary, /^#[0-9A-Fa-f]{6}$/);
    assert.match(profile.accent, /^#[0-9A-Fa-f]{6}$/);
    assert.ok(profile.code.length >= 2 && profile.code.length <= 3);

    const candidates = getClubCrestCandidates(club);
    assert.ok(candidates.length >= 2, `Expected multi-CDN candidates for ${club.id}`);
    assert.ok(candidates.every((u) => u.startsWith('https://')));

    // Also resolves by name/alias alone without canonical team id
    const byName = getClubCrestCandidates({ id: 'alias-test', name: club.name });
    assert.deepEqual(byName, candidates);

    const html = renderClubCrest(club, { size: 40 });
    assert.match(html, /class="sl-club-crest"/);
    assert.match(html, /class="sl-club-crest-img"/);
    assert.match(html, /data-crest-fallbacks="/);
    assert.match(html, /class="sl-club-crest-fallback"/);
    assert.match(html, /<svg viewBox="0 0 100 106"/);
  }
});

test('custom uploaded crest takes #1 priority over default CDN candidates and can be cleared cleanly', () => {
  const bayern = seedTeams.find((t) => t.id === 'club-19');
  let league = {
    teams: structuredClone(seedTeams),
    lowerTiers: {
      tiers: {
        'tier-2': { teams: structuredClone(TIER_2_CLUBS) },
        'tier-3': { teams: structuredClone(TIER_3_CLUBS) },
      },
    },
  };

  assert.equal(hasClubCustomCrest(bayern, league), false);
  const setRes = setClubCustomCrest(league, bayern.id, VALID_PNG_DATA_URL);
  assert.equal(setRes.ok, true);
  assert.equal(setRes.error, undefined);
  assert.equal(league.customCrests, undefined, 'setClubCustomCrest must not mutate input league');
  league = setRes.league;

  assert.equal(hasClubCustomCrest(bayern, league), true);
  const candidates = getClubCrestCandidates(bayern, league);
  assert.equal(candidates[0], VALID_PNG_DATA_URL);
  assert.ok(candidates.length >= 3, 'Default CDN candidates remain as fallback behind custom crest');

  const crestHtml = renderClubCrest(bayern, { league, size: 48 });
  assert.match(crestHtml, /data-custom-crest="1"/);
  assert.ok(crestHtml.includes(`src="${VALID_PNG_DATA_URL}"`));

  // Lower-tier club custom crest also works via setClubCustomCrest & clearClubCustomCrest
  const villaSet = setClubCustomCrest(league, 't2-club-1', VALID_WEBP_DATA_URL);
  assert.equal(villaSet.ok, true);
  assert.equal(getClubCrestCandidates({ id: 't2-club-1', name: 'Aston Villa' }, villaSet.league)[0], VALID_WEBP_DATA_URL);

  const cleared = clearClubCustomCrest(villaSet.league, bayern.id);
  assert.equal(cleared.ok, true);
  assert.equal(hasClubCustomCrest(bayern, cleared.league), false);
  assert.notEqual(getClubCrestCandidates(bayern, cleared.league)[0], VALID_PNG_DATA_URL);
});

test('validateAndNormalizeCrestDataUrl accepts PNG/JPEG/WebP and rejects XSS, HTML, SVG, javascript:, and oversized payloads', () => {
  assert.equal(validateAndNormalizeCrestDataUrl(VALID_PNG_DATA_URL).valid, true);
  assert.equal(validateAndNormalizeCrestDataUrl(VALID_WEBP_DATA_URL).valid, true);
  assert.equal(validateAndNormalizeCrestDataUrl(VALID_JPEG_DATA_URL).valid, true);

  // Uppercase MIME normalizes to lowercase
  const upperRes = validateAndNormalizeCrestDataUrl(VALID_PNG_DATA_URL.replace('data:image/png', 'DATA:IMAGE/PNG'));
  assert.equal(upperRes.valid, true);
  assert.ok(upperRes.dataUrl.startsWith('data:image/png;base64,'));

  // Blocked XSS / unsafe payloads
  const unsafePayloads = [
    'javascript:alert(1)',
    'data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==',
    'data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+PC9zdmc+',
    'data:image/png;base64,<script>alert(1)</script>',
    `data:image/png;base64,${Buffer.from('<script>alert(1)</script>').toString('base64')}`,
    'https://evil.example/crest.png',
    '',
    null,
  ];
  for (const payload of unsafePayloads) {
    const res = validateAndNormalizeCrestDataUrl(payload);
    assert.equal(res.valid, false, `Expected payload to be rejected: ${String(payload)}`);
    assert.ok(res.error);
  }

  // Oversized payload (> 140,000 chars) rejected
  const oversized = `data:image/png;base64,${'A'.repeat(MAX_CREST_DATA_URL_LENGTH)}`;
  const overRes = validateAndNormalizeCrestDataUrl(oversized);
  assert.equal(overRes.valid, false);
  assert.match(overRes.error, /140000/);

  // setClubCustomCrest rejects unsafe dataUrl without mutating league
  const baseLeague = { teams: seedTeams.slice(0, 2) };
  const blocked = setClubCustomCrest(baseLeague, 'club-1', 'javascript:alert(1)');
  assert.ok(blocked.error);
  assert.equal(blocked.ok, undefined);
  assert.equal(blocked.league, baseLeague);
});

test('renderClubCrest escapes hostile inputs, renders clean fallback SVG for custom teams, and wireClubCrestFallbacks handles Node & DOM fallback progression', () => {
  const xssHtml = renderClubCrest(
    {
      id: 'custom-xss',
      name: '<script>alert("xss")</script>',
      customCrestUrl: 'javascript:alert(1)',
    },
    {
      className: 'evil" onclick="alert(2)',
      alt: '<img src=x onerror=alert(3)>',
      size: 44,
    },
  );
  assert.match(xssHtml, /class="sl-club-crest is-fallback evil&quot; onclick=&quot;alert\(2\)"/);
  assert.doesNotMatch(xssHtml, /<script>/);
  assert.doesNotMatch(xssHtml, /javascript:/);
  assert.doesNotMatch(xssHtml, /" onclick="alert/);
  assert.doesNotMatch(xssHtml, /class="sl-club-crest-img"/);
  assert.match(xssHtml, /class="sl-club-crest-fallback"/);

  const svg = renderClubCrestSvg({ id: 'x', name: 'FC Custom' }, { size: 32 });
  assert.match(svg, /<svg /);
  assert.doesNotMatch(svg, /\sid="/, 'SVG fallback must have zero static id attributes to avoid DOM collisions');

  // Safe Node no-op when document/root is null
  assert.equal(wireClubCrestFallbacks(null), false);

  // Mock DOM event progression through data-crest-fallbacks -> .is-fallback
  const listeners = {};
  const mockFallbackEl = { style: { display: 'none' } };
  const wrapperClasses = new Set(['sl-club-crest']);
  const mockWrapper = {
    classList: {
      contains: (c) => wrapperClasses.has(c),
      add: (c) => wrapperClasses.add(c),
      remove: (c) => wrapperClasses.delete(c),
    },
    querySelector: (sel) => (sel === '.sl-club-crest-fallback' ? mockFallbackEl : null),
  };
  const attrs = {
    'data-crest-fallbacks': JSON.stringify(['https://cdn2.example/badge.png']),
  };
  const mockImg = {
    classList: { contains: (c) => c === 'sl-club-crest-img' },
    src: 'https://cdn1.example/badge.png',
    hidden: false,
    style: { display: 'block' },
    getAttribute: (k) => attrs[k] ?? null,
    setAttribute: (k, v) => { attrs[k] = v; },
    closest: (sel) => (sel === '.sl-club-crest' ? mockWrapper : null),
  };
  const mockRoot = {
    addEventListener: (type, fn) => { listeners[type] = fn; },
    querySelectorAll: () => [],
  };

  assert.equal(wireClubCrestFallbacks(mockRoot), true);
  // First error advances to second CDN candidate
  listeners.error({ target: mockImg });
  assert.equal(mockImg.src, 'https://cdn2.example/badge.png');
  assert.equal(wrapperClasses.has('is-fallback'), false);

  // Second error exhausts candidates and reveals SVG fallback cleanly
  listeners.error({ target: mockImg });
  assert.equal(mockImg.hidden, true);
  assert.equal(wrapperClasses.has('is-fallback'), true);
  assert.equal(mockFallbackEl.style.display, 'flex');
});

test('renderClubPageView, renderMatchReportModal, and renderSquadView render .sl-club-crest and custom upload controls cleanly', () => {
  let league = {
    season: '2026/27',
    teams: [
      { id: 'club-19', name: 'Bayern München', managerType: 'human', managerName: 'Coach Max', budget: 180 },
      { id: 'club-7', name: 'Real Madrid', managerType: 'cpu', managerName: 'CPU', budget: 200 },
    ],
    draft: {
      picks: [
        { playerId: 'p1', playerName: 'Harry Kane', position: 'ST', rating: 94, teamId: 'club-19', teamName: 'Bayern München' },
      ],
    },
    schedule: [
      {
        id: 'fx-1',
        round: 1,
        date: '2026-08-01',
        homeId: 'club-19',
        awayId: 'club-7',
        homeScore: 2,
        awayScore: 1,
        status: 'completed',
      },
    ],
    matchHistory: [
      { fixtureId: 'fx-1', homeId: 'club-19', awayId: 'club-7', homeScore: 2, awayScore: 1 },
    ],
  };

  // Human club page shows crest + upload control, no reset button yet
  const overviewHtml = renderClubPageView({ league, teamId: 'club-19', activeTab: 'overview' });
  assert.match(overviewHtml, /class="sl-club-crest club-hero-crest-badge"/);
  assert.match(overviewHtml, /class="sl-crest-upload-btn/);
  assert.match(overviewHtml, /data-action="upload-club-crest"/);
  assert.match(overviewHtml, /data-team-id="club-19"/);
  assert.doesNotMatch(overviewHtml, /data-action="reset-club-crest"/);

  // After uploading custom crest, Club Page renders custom dataUrl + reset button
  league = setClubCustomCrest(league, 'club-19', VALID_PNG_DATA_URL).league;
  const customOverviewHtml = renderClubPageView({ league, teamId: 'club-19', activeTab: 'overview' });
  assert.ok(customOverviewHtml.includes(VALID_PNG_DATA_URL));
  assert.match(customOverviewHtml, /data-action="reset-club-crest"/);

  // CPU club page hides upload control by default
  const cpuClubHtml = renderClubPageView({ league, teamId: 'club-7', activeTab: 'matches' });
  assert.match(cpuClubHtml, /class="sl-club-crest/);
  assert.doesNotMatch(cpuClubHtml, /data-action="upload-club-crest"/);

  // Match report modal includes club crests for home & away
  const reportHtml = renderMatchReportModal(league, 'fx-1');
  assert.equal((reportHtml.match(/data-club-crest="1"/g) ?? []).length, 2);

  // Squad Hub Command Ribbon renders .sl-club-crest with custom crest override
  const squadHtml = renderSquadView({
    team: league.teams[0],
    roster: [{ id: 'p1', name: 'Harry Kane', position: 'ST', rating: 94 }],
    squad: { formation: '4-3-3', starters: { ST: 'p1' } },
    slots: SQUAD_SLOTS,
    canEdit: true,
    league,
  });
  assert.match(squadHtml, /class="sl-club-crest fut-club-crest-badge"/);
  assert.ok(squadHtml.includes(VALID_PNG_DATA_URL));
});
