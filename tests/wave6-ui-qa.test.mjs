import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import {
  FACE2FACE_CONSENT_TTL_MS,
  canStartFaceToFaceNegotiation,
  createFaceToFaceSession,
  getPendingFaceToFaceInviteForManager,
  respondToFaceToFaceConsent,
} from '../src/face2face-core.mjs';
import {
  renderFaceToFaceInviteIsland,
  renderFaceToFaceModal,
} from '../src/face2face-view.mjs';

const REPO_ROOT = process.cwd();
const EMOJI_RE = /[\p{Extended_Pictographic}]/u;
const TEXT_EXT_RE = /\.(mjs|js|css|html|json|txt|md)$/i;

function createTwoHumanLeague(relationshipScore = 10) {
  return {
    name: 'Wave 6 QA League',
    season: '2026/27',
    currentDate: '2026-08-18',
    teams: [
      { id: 'club-2', name: 'Arsenal', managerName: 'Manager A', managerType: 'human', budget: 190 },
      { id: 'club-7', name: 'Real Madrid', managerName: 'Manager B', managerType: 'human', budget: 220 },
    ],
    draft: {
      picks: [
        { playerId: 'p-saka', playerName: 'Bukayo Saka', position: 'RW', rating: 88, age: 24, teamId: 'club-2', teamName: 'Arsenal' },
        { playerId: 'p-vini', playerName: 'Vinicius Junior', position: 'LW', rating: 90, age: 25, teamId: 'club-7', teamName: 'Real Madrid' },
      ],
    },
    squads: {
      'club-2': { starters: { RW: 'p-saka' } },
      'club-7': { starters: { LW: 'p-vini' } },
    },
    clubRelationships: {
      'club-2__club-7': { score: relationshipScore },
    },
    contracts: {
      'p-vini': { marketValue: 85 },
    },
    playerStats: {},
    transfers: [],
    news: [],
  };
}

test('Wave 6 QA: Human-vs-Human Face-to-Face is always allowed at relationship 10, starts in awaiting_consent, requires both managers to accept, and renders invite island', () => {
  const now = 1_785_000_000_000;
  let league = createTwoHumanLeague(10);

  // Always allowed for human-vs-human even at hostile relationship score 10
  const gate = canStartFaceToFaceNegotiation(league, 'club-2', 'club-7');
  assert.equal(gate.allowed, true);
  assert.equal(gate.mode, 'human-vs-human');
  assert.equal(gate.requiresMutualConsent, true);
  assert.equal(gate.relationshipScore, 10);

  // Creating session starts in awaiting_consent (buyer accepted, seller pending)
  const created = createFaceToFaceSession(league, {
    buyerTeamId: 'club-2',
    sellerTeamId: 'club-7',
    playerId: 'p-vini',
    now,
  });
  assert.equal(created.error, undefined);
  assert.equal(created.session.status, 'awaiting_consent');
  assert.equal(created.session.requiresMutualConsent, true);
  assert.deepEqual(created.session.consentApprovals, {
    'club-2': 'accepted',
    'club-7': 'pending',
  });
  assert.equal(created.session.consentExpiresAt, now + FACE2FACE_CONSENT_TTL_MS);
  league = created.league;

  // Buyer re-confirming alone must NOT activate the session
  const soloConfirm = respondToFaceToFaceConsent(league, created.session.id, 'club-2', 'accept', { now: now + 2_000 });
  assert.equal(soloConfirm.error, undefined);
  assert.equal(soloConfirm.session.status, 'awaiting_consent');
  assert.notEqual(soloConfirm.activated, true);
  league = soloConfirm.league;

  // Invited human manager sees pending invite & renderFaceToFaceInviteIsland renders accept/decline UI
  const pendingInvite = getPendingFaceToFaceInviteForManager(league, 'club-7', { now: now + 3_000 });
  assert.ok(pendingInvite);
  assert.equal(pendingInvite.id, created.session.id);

  const islandHtml = renderFaceToFaceInviteIsland(league, 'club-7', { now: now + 3_000 });
  assert.ok(islandHtml.includes('data-f2f-invite-island'));
  assert.ok(islandHtml.includes('data-action="respond-f2f-consent"'));
  assert.ok(islandHtml.includes('data-decision="accept"'));
  assert.ok(islandHtml.includes('data-decision="decline"'));
  assert.ok(islandHtml.includes('Vinicius Junior'));

  // Modal renders consent lobby while awaiting_consent
  const lobbyHtml = renderFaceToFaceModal(league, soloConfirm.session, {
    activeManagerTeamId: 'club-2',
    now: now + 3_000,
  });
  assert.ok(lobbyHtml.includes('data-f2f-consent-lobby'));

  // Second human manager accepts -> transitions to active
  const bothAccepted = respondToFaceToFaceConsent(league, created.session.id, 'club-7', 'accept', { now: now + 5_000 });
  assert.equal(bothAccepted.error, undefined);
  assert.equal(bothAccepted.activated, true);
  assert.equal(bothAccepted.session.status, 'active');
  assert.deepEqual(bothAccepted.session.consentApprovals, {
    'club-2': 'accepted',
    'club-7': 'accepted',
  });

  // Invite island clears once active
  assert.equal(renderFaceToFaceInviteIsland(bothAccepted.league, 'club-7', { now: now + 6_000 }), '');
});

test('Wave 6 QA: All 4 new stylesheets exist and are linked in index.html', () => {
  const indexHtml = fs.readFileSync(path.join(REPO_ROOT, 'index.html'), 'utf8');
  const stylesheets = [
    'styles-transfer-finance.css',
    'styles-scouting.css',
    'styles-dynamics.css',
    'styles-competitions.css',
  ];

  for (const sheet of stylesheets) {
    const filePath = path.join(REPO_ROOT, sheet);
    assert.ok(fs.existsSync(filePath), `Expected stylesheet to exist on disk: ${sheet}`);
    const css = fs.readFileSync(filePath, 'utf8');
    assert.ok(css.trim().length > 100, `Expected non-empty CSS in ${sheet}`);
    assert.ok(
      indexHtml.includes(`href="/${sheet}"`),
      `Expected index.html to link /${sheet}`
    );
  }
});

test('Wave 6 QA: Zero emojis across src/', () => {
  const srcDir = path.join(REPO_ROOT, 'src');
  const violations = [];

  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && TEXT_EXT_RE.test(entry.name)) {
        const content = fs.readFileSync(full, 'utf8');
        const match = content.match(EMOJI_RE);
        if (match) {
          violations.push(`${path.relative(REPO_ROOT, full)}: ${JSON.stringify(match[0])}`);
        }
      }
    }
  }

  walk(srcDir);
  assert.deepEqual(violations, [], `Found emojis in src/: ${violations.join(', ')}`);
});
