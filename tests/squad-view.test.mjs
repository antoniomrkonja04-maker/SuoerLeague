import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { getFutCardTierMeta, renderSquadView, toggleFutCardElement } from '../src/squad-view.mjs';
import { FORMATION_PRESETS, SQUAD_SLOTS } from '../src/squad-core.mjs';

function makeView(canEdit = true, extraRoster = [], formation = '4-3-3') {
  return renderSquadView({
    team: { id: 'team-a', name: 'Alpha FC' },
    roster: [
      { id: 'p1', name: 'Keeper One', position: 'GK', rating: 80 },
      { id: 'p2', name: 'Forward Two', position: 'ST', rating: 88 },
      { id: 'p3', name: 'Bench Three', position: 'CM', rating: 75 },
      ...extraRoster,
    ],
    squad: { formation, starters: { GK: 'p1', ST: 'p2' } },
    slots: SQUAD_SLOTS,
    canEdit,
  });
}

test('renders all 11 labeled pitch slots and the unassigned bench', () => {
  const html = makeView();
  assert.equal((html.match(/class="squad-slot /g) ?? []).length, 11);
  assert.match(html, /Alpha FC/);
  assert.match(html, /Keeper One/);
  assert.match(html, /Forward Two/);
  assert.match(html, /Bench Three/);
  assert.match(html, /BANK \(1\)/);
  assert.match(html, /data-slot-id="GK"/);
});

test('shows unavailable assignment controls when the current manager cannot edit', () => {
  const html = makeView(false);
  assert.match(html, /NUR ANSEHEN/);
  assert.doesNotMatch(html, /data-action="select-squad-player"/);
  assert.doesNotMatch(html, /data-action="assign-squad-slot"/);
});

test('escapes team and player names in rendered markup', () => {
  const html = renderSquadView({
    team: { id: 'team-a', name: '<img src=x onerror=alert(1)>' },
    roster: [{ id: 'p1', name: '<script>alert(1)</script>', position: 'GK', rating: 80 }],
    squad: { formation: '4-3-3', starters: {} },
    slots: SQUAD_SLOTS,
    canEdit: true,
  });
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>alert/);
});

test('renders keyboard-selectable and drag targets only for editable squads', () => {
  const html = makeView();
  assert.match(html, /data-action="select-squad-player"/);
  assert.match(html, /data-action="assign-squad-slot"/);
  assert.match(html, /draggable="true"/);
  const starterCard = html.match(/<button[^>]+data-slot-id="GK"[^>]*>/)?.[0] ?? '';
  assert.match(starterCard, /data-action="select-squad-slot-player"/);
  assert.match(starterCard, /draggable="true"/);

  const readOnly = makeView(false);
  assert.doesNotMatch(readOnly, /data-action="select-squad-player"/);
  assert.doesNotMatch(readOnly, /data-action="assign-squad-slot"/);
  assert.doesNotMatch(readOnly, /draggable="true"/);
  const readOnlyStarter = readOnly.match(/<button[^>]+data-slot-id="GK"[^>]*>/)?.[0] ?? '';
  assert.doesNotMatch(readOnlyStarter, /draggable="true"/);
});

test('defines responsive pitch, keyboard focus, empty slots, holo foil, and reduced-motion styling', async () => {
  const baseCss = await readFile(new URL('../styles.css', import.meta.url), 'utf8');
  assert.match(baseCss, /\.squad-layout\s*\{[^}]*grid-template-columns\s*:\s*minmax\(0,\s*1fr\)\s+\d+px/s);
  assert.match(baseCss, /\.squad-slot\.is-empty/);
  assert.match(baseCss, /\.squad-player-card:focus-visible/);
  assert.match(baseCss, /@media\s*\(max-width:\s*\d+px\)[\s\S]*?\.squad-layout\s*\{[^}]*grid-template-columns:\s*1fr/s);
  assert.match(baseCss, /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*?\.squad-/s);

  const futCss = await readFile(new URL('../styles-fut-squad.css', import.meta.url), 'utf8');
  assert.match(futCss, /\.view-root:has\(\.squad-hub\)/);
  assert.match(futCss, /\.fut-card\.is-holo-90/);
  assert.match(futCss, /transform-style:\s*preserve-3d/);
  assert.match(futCss, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
});

test('renders clickable OVR badges on pitch slots and bench cards to open detailed PES stats', () => {
  const html = makeView();
  assert.match(html, /class="squad-slot-ovr-btn"[^>]*data-action="open-pes-player"[^>]*data-player-id="p1"/);
  assert.match(html, /class="squad-player-rating"[^>]*data-action="open-pes-player"[^>]*data-player-id="p3"/);
});

test('renders flippable FUT collector cards with cutout portraits, 6-axis stats, Vollprofil, and zero chemistry UI', () => {
  const html = renderSquadView({
    team: { id: 'team-elite', name: 'Super Stars' },
    roster: [
      { id: 'fm26-85139014', sourcePlayerId: '85139014', name: 'Kylian Mbappé', position: 'ST', rating: 97 },
      { id: 'p-gold', name: 'Declan Mid', position: 'CM', rating: 86 },
      { id: 'p-cobalt', name: 'Young Keeper', position: 'GK', rating: 81 },
      { id: 'fm26-28122642', sourcePlayerId: '28122642', name: 'Bukayo Saka', position: 'RW', rating: 90 },
    ],
    squad: {
      formation: '4-3-3',
      starters: { GK: 'p-cobalt', LCM: 'p-gold', ST: 'fm26-85139014' },
    },
    slots: SQUAD_SLOTS,
    canEdit: true,
  });

  // Cutout portraits rendered on pitch & bench cards
  assert.match(html, /sl-player-portrait/);
  assert.match(html, /fut-card-portrait/);

  // Flippable card structure & dedicated flip triggers
  assert.equal((html.match(/class="fut-card-flip-inner"/g) ?? []).length, 4);
  assert.equal((html.match(/data-fut-flip="1"/g) ?? []).length, 4);
  assert.match(html, /Vollprofil/);
  assert.match(html, /<i>PAC<\/i>/);
  assert.match(html, /<i>SHO<\/i>/);
  assert.match(html, /<i>DRI<\/i>/);

  // 90+ OVR Holo convention applied strictly to >= 90 OVR players (Mbappé 97 & Saka 90)
  assert.equal((html.match(/is-holo-90/g) ?? []).length, 2);
  assert.equal((html.match(/data-holo-card="1"/g) ?? []).length, 2);
  assert.match(html, /is-gold-rare/);
  assert.match(html, /is-cobalt-pro/);

  // Position fit badge kept, while chemistry lines / team chemistry score are omitted ("Ohne Chemie")
  assert.match(html, /100% Fit/);
  assert.match(html, /TEAM OVR/);
  assert.doesNotMatch(html, /Chemie/i);
  assert.doesNotMatch(html, /chemistry/i);

  assert.deepEqual(getFutCardTierMeta(90), { rating: 90, isHolo90: true, tierClass: 'is-toty-holo' });
  assert.deepEqual(getFutCardTierMeta(89), { rating: 89, isHolo90: false, tierClass: 'is-gold-rare' });
  assert.deepEqual(getFutCardTierMeta(83), { rating: 83, isHolo90: false, tierClass: 'is-cobalt-pro' });
});

test('supports all 4 formations with non-overlapping FUT card bounds and single-screen GK fit', () => {
  const pitchW = 900;
  const pitchH = 640;
  const cardW = 112;
  const cardH = 142;

  for (const formation of Object.keys(FORMATION_PRESETS)) {
    const html = makeView(true, [], formation);
    assert.equal((html.match(/class="squad-slot /g) ?? []).length, 11);
    const pts = [...html.matchAll(/--fut-x:(\d+)%;--fut-y:(\d+)%/g)].map((m) => ({
      xPct: Number(m[1]),
      yPct: Number(m[2]),
      cx: (Number(m[1]) / 100) * pitchW,
      cy: (Number(m[2]) / 100) * pitchH,
    }));
    assert.equal(pts.length, 11);
    // Ensure GK and ST stay well within single-screen turf bounds (no clipping at top or bottom)
    for (const p of pts) {
      assert.ok(p.yPct >= 12 && p.yPct <= 87, `slot y=${p.yPct}% out of single-screen bounds in ${formation}`);
      assert.ok(p.cy - cardH / 2 >= 0 && p.cy + cardH / 2 <= pitchH, `card clipped vertically in ${formation}`);
    }
    // Verify zero 2D bounding-box overlap between any pair of cards in the formation
    for (let i = 0; i < pts.length; i += 1) {
      for (let j = i + 1; j < pts.length; j += 1) {
        const dx = Math.abs(pts[i].cx - pts[j].cx);
        const dy = Math.abs(pts[i].cy - pts[j].cy);
        assert.ok(dx >= cardW || dy >= cardH, `cards ${i} and ${j} overlap in ${formation} (dx=${dx}, dy=${dy})`);
      }
    }
  }

  // Verify toggleFutCardElement toggles .is-flipped cleanly without side effects
  const classes = new Set();
  let ariaPressed = 'false';
  const mockCard = {
    dataset: { futCardKey: 'bench:test' },
    classList: {
      contains: (cls) => classes.has(cls),
      toggle: (cls, force) => {
        if (force) classes.add(cls);
        else classes.delete(cls);
        return force;
      },
    },
    querySelector: () => ({
      setAttribute: (_name, val) => { ariaPressed = val; },
    }),
  };
  assert.equal(toggleFutCardElement(mockCard), true);
  assert.equal(classes.has('is-flipped'), true);
  assert.equal(ariaPressed, 'true');
  assert.equal(toggleFutCardElement(mockCard), false);
  assert.equal(classes.has('is-flipped'), false);
  assert.equal(ariaPressed, 'false');
});

test('bench cards have no circular fit gauge while pitch cards keep it', () => {
  const html = makeView();
  const benchCard = html.match(/<div class="fut-card is-bench-card[\s\S]*?<\/div>(?=<div class="fut-card|<\/div><\/aside>|$)/)?.[0] ?? '';
  assert.ok(benchCard.includes('Bench Three'), 'bench card for p3 must render');
  assert.equal(benchCard.includes('pc-fit-ring'), false, 'bench card must not render the circular fit gauge');
  assert.equal(benchCard.includes('class="pc-fit"'), false, 'bench card must not render the fit percentage');
  assert.ok(html.includes('class="pc-fit"'), 'pitch cards still show the fit gauge');
});

test('bench dock CSS gives cards real space instead of the squashed fixed height', async () => {
  const css = await readFile(new URL('../styles-bee-squad.css', import.meta.url), 'utf8');
  assert.match(css, /\.fut-card\.is-bench-card\s*\{[^}]*height:\s*214px/s);
  assert.match(css, /repeat\(auto-fill,\s*minmax\(1[67]\d+px,\s*1fr\)\)/);
});