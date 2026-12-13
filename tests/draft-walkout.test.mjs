import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import {
  buildDraftWalkoutHtml,
  getWalkoutTier,
  renderNationFlagSvg,
  WALKOUT_TIMELINE_MS,
} from '../src/draft-walkout-animation.mjs';
import {
  createWalkout3DScene,
  DEFAULT_WALKOUT_TIMELINE_MS,
} from '../src/draft-walkout-3d.mjs';
import { createWalkoutAudioKit } from '../src/draft-walkout-audio.mjs';
import { chooseBalancedCpuPick } from '../src/league-core.mjs';
import {
  buildLocalStorageCandidates,
  compactStateForServer,
} from '../src/state-storage.mjs';

const EMOJI_RE = /[\p{Extended_Pictographic}]/u;
const ROOT = process.cwd();

const team = { id: 'club-7', name: 'Real Madrid', managerName: 'Admin', managerType: 'human' };
const star = { id: 'p1', name: 'Erling Haaland', position: 'ST', rating: 91, club: 'Manchester City', nationality: 'Norway', age: 26 };
const wonderkid = { id: 'p-yamal', name: 'Lamine Yamal', position: 'RW', rating: 90, potential: 95, club: 'FC Barcelona', nationality: 'Spain', age: 19 };
const pick1 = { number: 1, round: 1, teamId: team.id, teamName: team.name, managerName: 'Admin', playerId: 'p1', playerName: star.name };
const pick2 = { number: 2, round: 1, teamId: team.id, teamName: team.name, managerName: 'Admin', playerId: 'p1', playerName: star.name };

test('walkout tier covers franchise-pick1, wonderkid, icon-holo, walkout-elite and gold-board', () => {
  const franchise = getWalkoutTier(91, { pickNumber: 1 });
  assert.equal(franchise.id, 'franchise-pick1');
  assert.equal(getWalkoutTier(88, { pickNumber: 1 }).id, 'franchise-pick1');
  assert.equal(getWalkoutTier(86, { pickNumber: 1 }).id, 'walkout-elite');

  const yamalTier = getWalkoutTier(90, { age: 19, potential: 95, pickNumber: 4 });
  assert.equal(yamalTier.id, 'wonderkid');
  assert.equal(getWalkoutTier(84, { age: 20, pickNumber: 8 }).id, 'wonderkid');
  assert.equal(getWalkoutTier(79, { age: 18, potential: 88, pickNumber: 12 }).id, 'wonderkid');
  assert.equal(getWalkoutTier(74, { isGeneratedTalent: true }).id, 'wonderkid');

  assert.equal(getWalkoutTier(91).id, 'icon-holo');
  assert.equal(getWalkoutTier(90).id, 'icon-holo');
  assert.equal(getWalkoutTier(87).id, 'walkout-elite');
  assert.equal(getWalkoutTier(82).id, 'gold-board');
  assert.equal(getWalkoutTier(undefined).id, 'gold-board');

  for (const tier of [
    franchise,
    yamalTier,
    getWalkoutTier(91),
    getWalkoutTier(87),
    getWalkoutTier(80),
  ]) {
    assert.ok(tier.label && tier.accent && tier.secondary && tier.glow);
    assert.equal(typeof tier.accentHex, 'number');
    assert.equal(typeof tier.secondaryHex, 'number');
    assert.equal(typeof tier.flareLeftHex, 'number');
    assert.equal(typeof tier.flareRightHex, 'number');
    assert.equal(typeof tier.intensity, 'number');
  }
});

test('walkout timeline is slower (settle >= 9000ms) and strictly increasing across all acts', () => {
  for (const timeline of [WALKOUT_TIMELINE_MS, DEFAULT_WALKOUT_TIMELINE_MS]) {
    const order = [
      timeline.doors,
      timeline.flares,
      timeline.nation,
      timeline.position,
      timeline.club,
      timeline.reveal,
      timeline.settle,
    ];
    for (let i = 1; i < order.length; i += 1) {
      assert.ok(order[i] > order[i - 1], `Expected timeline step ${i} (${order[i]}) > ${order[i - 1]}`);
    }
    assert.ok(timeline.settle >= 9000, `Expected settle >= 9000ms, got ${timeline.settle}`);
    assert.ok(timeline.reveal >= 6000, `Expected reveal >= 6000ms, got ${timeline.reveal}`);
    assert.ok(timeline.position - timeline.nation >= 1000, 'Nation clue needs >= 1s suspense');
    assert.ok(timeline.club - timeline.position >= 1000, 'Position clue needs >= 1s suspense');
  }
});

test('nation flags: known + german alias use real flagcdn artwork with inline-SVG fallback; unknown falls back to monogram; no emojis', () => {
  const norway = renderNationFlagSvg('Norway');
  const german = renderNationFlagSvg('Deutschland');
  const unknown = renderNationFlagSvg('Atlantis');
  for (const html of [norway, german, unknown]) {
    assert.equal(EMOJI_RE.test(html), false);
  }
  // Real flag image (accurate artwork) + offline inline-SVG fallback
  assert.match(norway, /flagcdn\.com\/w80\/no\.png/);
  assert.match(german, /flagcdn\.com\/w80\/de\.png/);
  assert.match(norway, /<svg /);
  assert.match(german, /<svg /);
  assert.match(norway, /sl-flag-fallback/);
  // Unknown nation -> inline monogram SVG
  assert.match(unknown, /^<svg /);
  assert.match(unknown, /ATL/);
  assert.match(renderNationFlagSvg(''), /INT/);
});

test('buildDraftWalkoutHtml renders Squad-Hub front + 3D flippable back card, no shirt number, 6 stat bars and LIVE WALKOUT pill', () => {
  const html = buildDraftWalkoutHtml(pick2, star, team, null, {
    shirtNumber: 9,
    broadcastBy: 'Admin',
  });
  assert.match(html, /data-tier="icon-holo"/);
  assert.match(html, /data-dw-webgl/);
  assert.match(html, /class="dw-sq-card is-holo-90"/);
  assert.match(html, /dw-sq-flip-inner/);
  assert.match(html, /dw-sq-face is-front/);
  assert.match(html, /dw-sq-face is-back/);
  assert.match(html, /dw-sq-mini-stats/);
  assert.match(html, /data-dw-flip/);
  assert.equal(html.includes('dw-sq-shirt'), false, 'Shirt number tag removed from walkout card');
  assert.equal(html.includes('dw-clue-shirt-badge'), false, 'Shirt tease badge removed from club clue');
  assert.equal(html.includes('TRIKOT'), false, 'No TRIKOT label anywhere in the walkout');
  assert.equal(html.includes('dw-fut-shield'), false, 'Should use Squad-Hub card, not legacy FUT shield');

  assert.match(html, /sl-player-portrait/);
  assert.match(html, /sl-club-crest/);
  assert.match(html, /dw-flag-svg/);

  const statBarCount = (html.match(/class="dw-sq-stat-bar-row"/g) || []).length;
  assert.equal(statBarCount, 6, 'Expected 6 stat progress bars on card back face');
  for (const key of ['PAC', 'SHO', 'PAS', 'DRI', 'DEF', 'PHY']) {
    assert.ok(html.includes(`<i>${key}</i>`), `missing stat ${key}`);
  }

  assert.match(html, /dw-live-pill/);
  assert.match(html, /LIVE WALKOUT/);
  assert.match(html, /PICK #2/);
  assert.match(html, /RUNDE 1/);
  assert.match(html, /data-clue="nation"/);
  assert.match(html, /data-clue="position"/);
  assert.match(html, /data-clue="club"/);
  assert.match(html, /Weiter zum Draft/);
  assert.match(html, /&Uuml;berspringen/);
  assert.match(html, /data-dw-close/);
  assert.equal(EMOJI_RE.test(html), false);

  const localHtml = buildDraftWalkoutHtml(pick1, star, team, null, { shirtNumber: 9, broadcastBy: '' });
  assert.match(localHtml, /data-tier="franchise-pick1"/);
  assert.match(localHtml, /is-franchise-pick1/);
  assert.equal(localHtml.includes('dw-live-pill'), false, 'Local drafter without broadcastBy omits LIVE WALKOUT pill');

  const wonderkidHtml = buildDraftWalkoutHtml(
    { ...pick2, number: 3, playerId: wonderkid.id, playerName: wonderkid.name },
    wonderkid,
    team,
    null,
    { shirtNumber: 19 },
  );
  assert.match(wonderkidHtml, /data-tier="wonderkid"/);
  assert.match(wonderkidHtml, /is-wonderkid/);
  assert.match(wonderkidHtml, /WUNDERKIND/);
  assert.match(wonderkidHtml, /POT 95/);
  assert.equal(wonderkidHtml.includes('#19'), false, 'Shirt number no longer rendered in walkout');
  assert.equal(EMOJI_RE.test(wonderkidHtml), false);
});

test('buildDraftWalkoutHtml escapes hostile player, club, manager and broadcastBy names', () => {
  const evilPlayer = { ...star, name: '<img src=x onerror=alert(1)>', originClub: '"><script>boom()</script>' };
  const evilTeam = { ...team, name: '<b onclick=x>FC</b>', managerName: '<script>m()</script>' };
  const html = buildDraftWalkoutHtml(
    { ...pick2, teamName: evilTeam.name },
    evilPlayer,
    evilTeam,
    null,
    { broadcastBy: '<script>syncXss()</script>', shirtNumber: '9"><script>' },
  );
  assert.equal(html.includes('<script>'), false);
  assert.equal(html.includes('<img src=x'), false);
  assert.equal(html.includes('<b onclick'), false);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(html, /&lt;script&gt;syncXss\(\)&lt;\/script&gt;/);
});

test('3D scene and audio kit degrade safely in headless Node without WebGL or AudioContext', () => {
  const audio = createWalkoutAudioKit(true);
  assert.equal(audio.isMuted(), true);
  assert.doesNotThrow(() => {
    audio.resume?.();
    audio.onAct?.('tunnel');
    audio.onAct?.('doors');
    audio.playFlares?.();
    audio.onAct?.('reveal');
    audio.destroy?.();
  });
  assert.equal(createWalkout3DScene(null, { tier: getWalkoutTier(91) }), null);
});

test('state storage preserves league.draft.activeWalkout across server compaction and all localStorage tiers', () => {
  const activeWalkout = {
    id: 'wk-1-p1-1733560000000',
    pickNumber: 1,
    playerId: 'p1',
    teamId: team.id,
    shirtNumber: 9,
    startedAt: 1733560000000,
    durationMs: 10200,
    triggeredBy: 'Admin',
  };
  const sampleState = {
    players: [star],
    league: {
      id: 'sl-test',
      name: 'Super League',
      teams: [team],
      draft: {
        order: [team.id],
        picks: [pick1],
        activeWalkout,
      },
      schedule: [],
      matchHistory: [],
    },
    log: [],
  };

  const serverCompact = compactStateForServer(sampleState);
  assert.deepEqual(serverCompact.league.draft.activeWalkout, activeWalkout);

  const localTiers = buildLocalStorageCandidates(sampleState);
  assert.ok(localTiers.length >= 3);
  for (const candidate of localTiers) {
    assert.deepEqual(
      candidate.payload.league.draft.activeWalkout,
      activeWalkout,
      `Storage tier ${candidate.tier} stripped league.draft.activeWalkout`,
    );
  }
});

function makePool(count = 120) {
  const positions = ['ST', 'CM', 'CB', 'LW', 'CAM', 'RB', 'GK'];
  return Array.from({ length: count }, (_, i) => ({
    id: `pl-${i}`,
    name: `Player ${String(i).padStart(3, '0')}`,
    position: positions[i % positions.length],
    rating: 90 - Math.floor(i / 4),
  }));
}

test('chooseBalancedCpuPick never duplicates, takes the best player first and caps goalkeepers at 3', () => {
  const players = makePool(400);
  const cpu = { id: 'cpu-a', name: 'CPU A', managerType: 'cpu' };
  assert.equal(chooseBalancedCpuPick(cpu, [], players).id, 'pl-0');

  const picks = [];
  const seen = new Set();
  for (let i = 0; i < 30; i += 1) {
    const chosen = chooseBalancedCpuPick(cpu, picks, players);
    assert.ok(chosen, 'a pick must exist');
    assert.equal(seen.has(chosen.id), false, `duplicate ${chosen.id}`);
    seen.add(chosen.id);
    picks.push({ playerId: chosen.id, position: chosen.position, teamId: cpu.id, rating: chosen.rating });
  }
  assert.ok(picks.filter((p) => p.position === 'GK').length <= 3);
});

test('chooseBalancedCpuPick secures a goalkeeper by round 10', () => {
  const players = makePool(400).map((p, i) => (p.position === 'GK' ? { ...p, rating: 60 - (i % 20) } : p));
  const cpu = { id: 'cpu-b', name: 'CPU B', managerType: 'cpu' };
  const picks = [];
  for (let i = 0; i < 10; i += 1) {
    const chosen = chooseBalancedCpuPick(cpu, picks, players);
    picks.push({ playerId: chosen.id, position: chosen.position, teamId: cpu.id, rating: chosen.rating });
  }
  assert.ok(picks.some((p) => p.position === 'GK'), 'team has at least one GK after 10 picks');
});

test('chooseBalancedCpuPick returns null when the pool is exhausted', () => {
  const players = makePool(3);
  const cpu = { id: 'cpu-c', name: 'CPU C', managerType: 'cpu' };
  const picks = players.map((p) => ({ playerId: p.id, position: p.position, teamId: 'other' }));
  assert.equal(chooseBalancedCpuPick(cpu, picks, players), null);
});

test('integration: stylesheet and mount root are wired in index.html in the required order', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const links = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map((m) => m[1]);
  const walkout = links.indexOf('/styles-draft-walkout.css');
  assert.ok(walkout >= 0, 'walkout stylesheet linked');
  assert.ok(walkout < links.indexOf('/styles-animations.css'));
  assert.equal(links[links.length - 1], '/styles-unslop-glass.css');
  assert.equal(links[links.length - 2], '/styles-animations.css');
  assert.match(html, /<div id="draft-walkout-root"><\/div>/);
});

test('integration: app.mjs wires synchronized activeWalkout, initialElapsedMs, 1s/3s/5s speed selector, shirtNumber and container-only draft scroll', () => {
  const app = fs.readFileSync(path.join(ROOT, 'src/app.mjs'), 'utf8');
  assert.match(app, /CPU_AUTO_DRAFT_MS = 3000/);
  assert.match(app, /DEFAULT_CPU_AUTO_DRAFT_MS/);
  assert.match(app, /CPU_AUTO_DRAFT_SPEED_OPTIONS = \[1000, 3000, 5000\]/);
  assert.match(app, /let cpuAutoDraftMs = DEFAULT_CPU_AUTO_DRAFT_MS/);
  assert.match(app, /data-action="set-cpu-draft-speed"/);
  assert.match(app, /data-speed-ms="/);
  assert.match(app, /if \(action === 'set-cpu-draft-speed'\) setCpuAutoDraftSpeed/);
  assert.match(app, /state\.league\.draft\.activeWalkout = activeWalkout/);
  assert.match(app, /playedWalkoutIds\.add\(/);
  assert.match(app, /dismissedWalkoutIds\.add\(/);
  assert.match(app, /function checkSynchronizedDraftWalkout\(\)/);
  assert.match(app, /initialElapsedMs/);
  assert.match(app, /broadcastBy/);
  assert.match(app, /resolvePickShirtNumber/);
  assert.match(app, /DRAFT_SYNC_POLL_MS = 450/);
  assert.match(app, /syncDraftPollTimer/);
  assert.match(app, /getBlockingActiveWalkoutRemainingMs/);
  assert.match(app, /walkoutMountInFlight/);
  assert.match(app, /setWalkoutOpenBodyState/);
  assert.match(app, /classList\?\.toggle\('is-walkout-open'/);
  assert.match(app, /mountDraftWalkoutOverlay/);
  assert.match(app, /chooseBalancedCpuPick/);
  assert.match(app, /canHostDriveCpuDraft/);
  assert.match(app, /refreshDraftWithoutFlicker/);
  assert.match(app, /toggle-cpu-auto-draft/);
  assert.match(app, /cpu-autodraft-countdown/);

  // Pass 2 regression: addPick must call save() BEFORE scheduling showDraftWalkout
  const addPickMatch = app.match(/function addPick\(player\) \{[\s\S]*?\n\}/);
  assert.ok(addPickMatch, 'addPick function must exist');
  const saveIdx = addPickMatch[0].indexOf('save();');
  const showIdx = addPickMatch[0].indexOf('showDraftWalkout(');
  assert.ok(saveIdx > 0 && showIdx > saveIdx, 'addPick must dispatch save() BEFORE mounting showDraftWalkout()');

  // Pass 2 regression: canHostDriveCpuDraft must strictly enforce admin/host (never blind !isLockedOnlineMember())
  const hostDriveMatch = app.match(/function canHostDriveCpuDraft\(team\) \{[\s\S]*?\n\}/);
  assert.ok(hostDriveMatch, 'canHostDriveCpuDraft function must exist');
  assert.equal(hostDriveMatch[0].includes('!isLockedOnlineMember()'), false, 'Non-admin localhost tabs must NEVER drive CPU auto-draft');
  assert.match(hostDriveMatch[0], /canManagerSimulateCpu\(team, manager, state\.league\.adminName\)/);

  // Verify refreshDraftWithoutFlicker uses pure container-only scroll math and NEVER calls scrollIntoView
  const refreshMatch = app.match(/function refreshDraftWithoutFlicker\(\) \{[\s\S]*?\n\}/);
  assert.ok(refreshMatch, 'refreshDraftWithoutFlicker function must exist');
  assert.equal(refreshMatch[0].includes('scrollIntoView'), false, 'refreshDraftWithoutFlicker must NEVER call scrollIntoView');
  assert.match(refreshMatch[0], /nextOrderList\.scrollTop/);
});

test('walkout css and modules use motion-skills easing, Squad-Hub & 1s/3s/5s styles, and contain zero emojis', () => {
  const css = fs.readFileSync(path.join(ROOT, 'styles-draft-walkout.css'), 'utf8');
  assert.match(css, /cubic-bezier\(0\.16, 1, 0\.3, 1\)/);
  assert.match(css, /cubic-bezier\(0\.34, 1\.56, 0\.64, 1\)/);
  assert.match(css, /cubic-bezier\(0\.7, 0, 0\.84, 0\)/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(css, /\.dw-sq-card/);
  assert.match(css, /\.cpu-speed-group/);
  assert.match(css, /\.is-live-draft-tick/);

  const filesToScan = [
    'styles-draft-walkout.css',
    'src/draft-walkout-animation.mjs',
    'src/draft-walkout-3d.mjs',
    'src/draft-walkout-audio.mjs',
    'src/app.mjs',
    'tests/draft-walkout.test.mjs',
  ];
  for (const relPath of filesToScan) {
    const content = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
    assert.equal(EMOJI_RE.test(content), false, `Unexpected emoji found in ${relPath}`);
  }
});
