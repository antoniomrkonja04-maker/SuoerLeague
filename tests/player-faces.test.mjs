import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  extractPlayerIds,
  getPlayerFaceCandidates,
  getPlayerFaceUrl,
  renderPlayerPortrait,
  wirePlayerFaceFallbacks,
} from '../src/player-faces.mjs';
import { parseRosterCsv } from '../src/league-core.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

test('extractPlayerIds parses FM UIDs, EA FC IDs (including parseRosterCsv double-prefixed IDs), and normalized ASCII names', () => {
  const mbappe = extractPlayerIds({
    id: 'fm26-85139014',
    sourcePlayerId: '85139014',
    name: 'Kylian Mbappé',
  });
  assert.deepEqual(mbappe, {
    fmUid: '85139014',
    eaId: '',
    normalizedName: 'kylian mbappe',
  });

  const dembeleRaw = extractPlayerIds({
    id: 'fm26-fc-231443',
    name: 'Masour Dembélé',
  });
  assert.deepEqual(dembeleRaw, {
    fmUid: '',
    eaId: '231443',
    normalizedName: 'masour dembele',
  });

  const dembeleImported = extractPlayerIds({
    id: 'fm26-fm26-fc-231443',
    sourcePlayerId: 'fm26-fc-231443',
    name: 'Masour Dembélé',
  });
  assert.deepEqual(dembeleImported, {
    fmUid: '',
    eaId: '231443',
    normalizedName: 'masour dembele',
  });

  const odegaard = extractPlayerIds({
    sourcePlayerId: '53095137',
    name: 'Martin Ødegaard',
  });
  assert.deepEqual(odegaard, {
    fmUid: '53095137',
    eaId: '',
    normalizedName: 'martin odegaard',
  });

  const gundogan = extractPlayerIds({
    id: 'regen-2028-99',
    name: 'İlkay Groß-Çalhanoğlu',
  });
  assert.deepEqual(gundogan, {
    fmUid: '',
    eaId: '',
    normalizedName: 'ilkay gross calhanoglu',
  });

  assert.deepEqual(extractPlayerIds(), { fmUid: '', eaId: '', normalizedName: '' });
  assert.deepEqual(extractPlayerIds(null), { fmUid: '', eaId: '', normalizedName: '' });
});

test('getPlayerFaceCandidates & getPlayerFaceUrl resolve explicit URLs, FM stars, EA FC stars, name-only stars, and empty regens', () => {
  // 1. Explicit override comes first, unsafe schemes rejected
  const explicit = getPlayerFaceCandidates({
    id: 'fm26-85139014',
    name: 'Kylian Mbappé',
    faceUrl: 'https://example.com/custom-mbappe.png',
    avatarUrl: 'javascript:alert(1)',
  });
  assert.equal(explicit[0], 'https://example.com/custom-mbappe.png');
  assert.ok(!explicit.some((u) => u.startsWith('javascript:')));
  assert.ok(explicit.length >= 4);

  // 2. FM UID star gets Sortitoutsi + cross-referenced EA FC cutout CDNs
  const haaland = getPlayerFaceCandidates({
    id: 'fm26-29179241',
    sourcePlayerId: '29179241',
    name: 'Erling Haaland',
  });
  assert.ok(haaland.includes('https://sortitoutsi.b-cdn.net/uploads/face/face_29179241.png'));
  assert.ok(haaland.some((u) => u.includes('239085.png')));
  assert.equal(getPlayerFaceUrl({ id: 'fm26-29179241' }), haaland[0]);

  // 3. EA FC ID player gets multi-CDN transparent PNG cutouts
  const kvaratskhelia = getPlayerFaceCandidates({
    id: 'fm26-fm26-fc-247635',
    sourcePlayerId: 'fm26-fc-247635',
    name: 'Khvicha Kvaratskhelia',
  });
  assert.ok(kvaratskhelia.length >= 4);
  assert.ok(kvaratskhelia.every((u) => u.endsWith('.png')));

  // 4. Name-only lookup works synchronously without IDs
  const yamalByName = getPlayerFaceCandidates({ name: 'Lamine Yamal' });
  assert.ok(yamalByName.length >= 4);
  assert.ok(yamalByName.some((u) => u.includes('2000256231') || u.includes('277643')));

  // 5. Generated wonderkid / regen with unknown name and non-FM/EA ID returns empty candidates
  const regen = { id: 'youth-regen-2029-001', name: 'Maximilian Wunderkind IV' };
  assert.deepEqual(getPlayerFaceCandidates(regen), []);
  assert.equal(getPlayerFaceUrl(regen), '');
});

test('100% of all 1,800 players in data/fm26-top-players.csv resolve to cutout portrait URLs', async () => {
  const csvPath = path.join(ROOT, 'data', 'fm26-top-players.csv');
  const csvText = await fs.readFile(csvPath, 'utf8');
  const players = parseRosterCsv(csvText, 2000);
  assert.equal(players.length, 1800);

  let covered = 0;
  let holo90Covered = 0;
  let holo90Total = 0;

  for (const player of players) {
    const candidates = getPlayerFaceCandidates(player);
    if (candidates.length > 0) covered += 1;
    if (Number(player.rating) >= 90) {
      holo90Total += 1;
      if (candidates.length >= 4) holo90Covered += 1;
    }
  }

  assert.equal(covered, 1800, 'Expected all 1,800 CSV players to have verified cutout candidate URLs');
  assert.ok(holo90Total >= 9);
  assert.equal(holo90Covered, holo90Total, 'Expected every 90+ OVR Holo Icon to have multi-CDN fallback URLs');

  const mapJson = JSON.parse(await fs.readFile(path.join(ROOT, 'data', 'player-faces-map.json'), 'utf8'));
  assert.equal(mapJson.stats.totalCsvPlayers, 1800);
  assert.ok(Array.isArray(mapJson.stats.verifiedCdns) && mapJson.stats.verifiedCdns.length >= 5);
});

test('renderPlayerPortrait escapes HTML/XSS safely and renders fallback SVG for regens', () => {
  const html = renderPlayerPortrait(
    {
      id: 'fm26-85139014',
      name: 'Kylian "King" <script>alert(1)</script>',
    },
    { className: 'fut-card-portrait" onclick="alert(1)', size: 78 }
  );

  assert.match(html, /class="sl-player-portrait fut-card-portrait&quot; onclick=&quot;alert\(1\)"/);
  assert.match(html, /style="--portrait-size:78px"/);
  assert.match(html, /data-player-portrait="1"/);
  assert.match(html, /class="sl-player-portrait-img"/);
  assert.match(html, /data-face-fallbacks="/);
  assert.match(html, /class="sl-player-portrait-fallback"/);
  assert.ok(!html.includes('<script>'), 'XSS script tag must be escaped');

  const regenHtml = renderPlayerPortrait({ id: 'regen-2027-7', name: 'New Regen' }, { size: 64 });
  assert.match(regenHtml, /class="sl-player-portrait is-fallback"/);
  assert.ok(!regenHtml.includes('<img '), 'Regen without photo candidates should immediately show SVG fallback');
  assert.match(regenHtml, /<svg viewBox="0 0 120 120"/);
});

test('wirePlayerFaceFallbacks is safe in Node and advances through fallback URLs to .is-fallback on error or 1x1 pixel', () => {
  // Safe no-op when document is undefined in Node
  assert.equal(wirePlayerFaceFallbacks(null), false);
  assert.equal(wirePlayerFaceFallbacks(undefined), false);

  // Simulate a lightweight DOM root with capturing event listeners
  const listeners = new Map();
  const mockRoot = {
    addEventListener(type, fn, capture) {
      assert.equal(capture, true);
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
  };

  assert.equal(wirePlayerFaceFallbacks(mockRoot), true);
  // Idempotent second call must not attach duplicate listeners
  assert.equal(wirePlayerFaceFallbacks(mockRoot), true);
  assert.equal(listeners.get('error').length, 1);
  assert.equal(listeners.get('load').length, 1);

  const wrapper = { className: 'sl-player-portrait' };
  const attrs = new Map([
    ['data-face-fallbacks', JSON.stringify(['https://cdn1.example/a.png', 'https://cdn2.example/b.png'])],
  ]);
  const img = {
    className: 'sl-player-portrait-img',
    src: 'https://primary.example/p.png',
    style: {},
    parentElement: wrapper,
    getAttribute: (k) => attrs.get(k) ?? null,
    setAttribute: (k, v) => attrs.set(k, String(v)),
  };

  // 1st error -> pops cdn1
  listeners.get('error')[0]({ target: img });
  assert.equal(img.src, 'https://cdn1.example/a.png');
  assert.equal(attrs.get('data-face-fallbacks'), JSON.stringify(['https://cdn2.example/b.png']));
  assert.ok(!wrapper.className.includes('is-fallback'));

  // Simulate 1x1 placeholder GIF load on cdn1 -> treated as missing, pops cdn2!
  img.naturalWidth = 1;
  img.naturalHeight = 1;
  listeners.get('load')[0]({ target: img });
  assert.equal(img.src, 'https://cdn2.example/b.png');
  assert.equal(attrs.get('data-face-fallbacks'), '[]');

  // 2nd error on cdn2 (no fallbacks left) -> hides img & activates .is-fallback!
  listeners.get('error')[0]({ target: img });
  assert.equal(img.style.display, 'none');
  assert.equal(img.hidden, true);
  assert.ok(wrapper.className.split(/\s+/).includes('is-fallback'));
});
