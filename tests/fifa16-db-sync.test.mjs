import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { getTeamRoster } from '../src/squad-core.mjs';
import {
  buildSuperLeagueDbPlan,
  SUPER_LEAGUE_ID,
  DISPLACED_ROW_LEAGUE_ID,
} from '../fifa16-broadcast-mod/scripts/build-superleague-db-plan.mjs';
import {
  buildBig4Archive,
  parseBig4Archive,
} from '../fifa16-broadcast-mod/scripts/sync-fifa16-db.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const modRoot = path.join(repoRoot, 'fifa16-broadcast-mod');
const dbSyncDir = path.join(modRoot, 'db-sync');
const origIndexPath = path.join(dbSyncDir, 'fifa16-original-index.json');
const planJsonPath = path.join(dbSyncDir, 'superleague-db-plan.json');
const sharedStatePath = path.join(repoRoot, 'runtime-data', 'shared-state.json');

const EXPECTED_ATTR_KEYS = [
  'acceleration',
  'sprintspeed',
  'agility',
  'balance',
  'jumping',
  'stamina',
  'strength',
  'reactions',
  'aggression',
  'interceptions',
  'positioning',
  'vision',
  'ballcontrol',
  'crossing',
  'dribbling',
  'finishing',
  'freekickaccuracy',
  'headingaccuracy',
  'longpassing',
  'shortpassing',
  'marking',
  'shotpower',
  'longshots',
  'standingtackle',
  'slidingtackle',
  'volleys',
  'curve',
  'penalties',
  'gkdiving',
  'gkhandling',
  'gkkicking',
  'gkpositioning',
  'gkreflexes',
];

function validateFullPlan(plan, rawState, origIndex) {
  const st = rawState.state || rawState;
  const league = st.league;
  const pool = st.players || [];

  assert.equal(plan.schema, 'superleague-fifa16-db-plan-v1');
  assert.equal(plan.leagueConfig.superLeagueId, SUPER_LEAGUE_ID);
  assert.equal(plan.leagueConfig.superLeagueName, 'SUPER LEAGUE');
  assert.equal(plan.leagueConfig.displacedRowLeagueId, DISPLACED_ROW_LEAGUE_ID);

  // 1. All 30 clubs mapped to unique, valid FIFA 16 teamids
  const validOrigTeamIds = new Set(origIndex.teams.map((t) => t.teamid));
  assert.equal(plan.teams.length, 30, 'Plan must map all 30 Super League clubs');
  const mappedTeamIds = new Set();
  const careerTeamToFifaId = new Map();
  for (const t of plan.teams) {
    assert.ok(validOrigTeamIds.has(t.teamid), `Mapped teamid ${t.teamid} (${t.careerTeamName}) must exist in untouched fifa_ng_db.db`);
    assert.equal(mappedTeamIds.has(t.teamid), false, `Duplicate FIFA 16 teamid ${t.teamid}`);
    mappedTeamIds.add(t.teamid);
    careerTeamToFifaId.set(t.careerTeamId, t.teamid);
    assert.equal(t.targetLeagueId, SUPER_LEAGUE_ID);
    for (const rCol of ['overallrating', 'attackrating', 'midfieldrating', 'defenserating']) {
      assert.ok(
        Number.isInteger(t[rCol]) && t[rCol] >= 1 && t[rCol] <= 99,
        `Team ${t.careerTeamName} ${rCol}=${t[rCol]} out of 1..99`,
      );
    }
  }
  assert.equal(mappedTeamIds.size, 30);

  // Source leagues must keep teams (zero empty leagues)
  for (const srcLeague of plan.leagueConfig.affectedSourceLeagues || []) {
    assert.ok(srcLeague.remaining > 0, `Source league ${srcLeague.leagueid} became empty`);
  }
  assert.ok(
    plan.stats.minNonSlClubPlayersRemaining >= 18,
    `Non-SL club dropped below 18 players (min=${plan.stats.minNonSlClubPlayersRemaining})`,
  );

  // 2. Build valid playernames set (existing + newPlayerNames)
  const validNameIds = new Set();
  for (const pn of origIndex.playernames || []) {
    validNameIds.add(pn.nameid);
  }
  const maxNameHigh = plan.schemaConstraints.playernamesRangeHigh;
  const seenNewNameIds = new Set();
  for (const npn of plan.newPlayerNames || []) {
    assert.ok(Number.isInteger(npn.nameid) && npn.nameid >= 0 && npn.nameid <= maxNameHigh, `newPlayerName nameid ${npn.nameid} out of range 0..${maxNameHigh}`);
    assert.equal(seenNewNameIds.has(npn.nameid), false, `Duplicate newPlayerName nameid ${npn.nameid}`);
    assert.equal(typeof npn.name, 'string');
    assert.ok(npn.name.length > 0 && npn.name.length <= 19, `Invalid newPlayerName length: '${npn.name}'`);
    seenNewNameIds.add(npn.nameid);
    validNameIds.add(npn.nameid);
  }

  // 3. Validate all players: exact career rosters, valid ratings 1..99, valid IDs, zero duplicates
  const maxPlayerHigh = plan.schemaConstraints.playersRangeHigh;
  const playersByFifaId = new Map();
  const planPlayersByCareerTeam = new Map();

  for (const p of plan.players) {
    assert.ok(Number.isInteger(p.playerid) && p.playerid >= 1 && p.playerid <= maxPlayerHigh, `Invalid playerid ${p.playerid}`);
    assert.equal(playersByFifaId.has(p.playerid), false, `Duplicate FIFA 16 playerid ${p.playerid}`);
    playersByFifaId.set(p.playerid, p);

    assert.ok(mappedTeamIds.has(p.teamid), `Player ${p.careerName} teamid ${p.teamid} not in 30 SL teams`);
    assert.equal(careerTeamToFifaId.get(p.careerTeamId), p.teamid, `Player ${p.careerName} careerTeamId/teamid mismatch`);

    assert.ok(Number.isInteger(p.overallrating) && p.overallrating >= 1 && p.overallrating <= 99, `Invalid overallrating ${p.overallrating} for ${p.careerName}`);
    assert.ok(Number.isInteger(p.potential) && p.potential >= 1 && p.potential <= 99, `Invalid potential ${p.potential} for ${p.careerName}`);
    assert.ok(Number.isInteger(p.preferredposition1) && p.preferredposition1 >= 0 && p.preferredposition1 <= 27, `Invalid preferredposition1 ${p.preferredposition1} for ${p.careerName}`);

    for (const nidField of ['firstnameid', 'lastnameid', 'commonnameid', 'playerjerseynameid']) {
      assert.ok(validNameIds.has(p[nidField]), `Dangling ${nidField}=${p[nidField]} on player ${p.careerName}`);
    }

    assert.ok(p.attributes && typeof p.attributes === 'object', `Missing attributes on ${p.careerName}`);
    for (const attr of EXPECTED_ATTR_KEYS) {
      const val = p.attributes[attr];
      assert.ok(
        Number.isInteger(val) && val >= 1 && val <= 99,
        `Attribute ${attr}=${val} out of 1..99 for ${p.careerName}`,
      );
    }

    if (!planPlayersByCareerTeam.has(p.careerTeamId)) planPlayersByCareerTeam.set(p.careerTeamId, []);
    planPlayersByCareerTeam.get(p.careerTeamId).push(p);
  }

  // Exact career roster match for EVERY ONE of the 30 clubs
  let totalCareerPlayers = 0;
  for (const team of league.teams) {
    const careerRoster = getTeamRoster(league, team.id, pool);
    totalCareerPlayers += careerRoster.length;
    const mapped = planPlayersByCareerTeam.get(team.id) || [];
    assert.equal(
      mapped.length,
      careerRoster.length,
      `Club ${team.name}: plan player count (${mapped.length}) != career roster count (${careerRoster.length})`,
    );
    const mappedByCareerPid = new Map(mapped.map((x) => [x.careerPlayerId, x]));
    for (const cp of careerRoster) {
      const mp = mappedByCareerPid.get(cp.id);
      assert.ok(mp, `Club ${team.name}: missing career player ${cp.name} (${cp.id})`);
      const expectedOvr = Math.max(40, Math.min(99, Math.round(Number(cp.rating || 75))));
      assert.equal(mp.overallrating, expectedOvr, `Club ${team.name} player ${cp.name}: OVR mismatch`);
    }
  }
  assert.equal(plan.players.length, totalCareerPlayers);

  // 4. Zero duplicate player-team links, valid jersey numbers 1..99, 1-to-1 with players
  assert.equal(plan.teamPlayerLinks.length, plan.players.length);
  const seenLinkPair = new Set();
  const seenLinkPlayer = new Set();
  const linksByTeam = new Map();
  const jerseysByTeam = new Map();

  for (const lnk of plan.teamPlayerLinks) {
    assert.ok(mappedTeamIds.has(lnk.teamid), `teamPlayerLinks teamid ${lnk.teamid} not in SL`);
    assert.ok(playersByFifaId.has(lnk.playerid), `teamPlayerLinks playerid ${lnk.playerid} missing from players`);
    assert.equal(playersByFifaId.get(lnk.playerid).teamid, lnk.teamid, `Link teamid mismatch for playerid ${lnk.playerid}`);

    const pairKey = `${lnk.teamid}:${lnk.playerid}`;
    assert.equal(seenLinkPair.has(pairKey), false, `Duplicate player-team link ${pairKey}`);
    seenLinkPair.add(pairKey);

    assert.equal(seenLinkPlayer.has(lnk.playerid), false, `Player ${lnk.playerid} linked to multiple SL teams`);
    seenLinkPlayer.add(lnk.playerid);

    assert.ok(Number.isInteger(lnk.position) && lnk.position >= 0 && lnk.position <= 29, `Invalid link position ${lnk.position}`);
    assert.ok(Number.isInteger(lnk.jerseynumber) && lnk.jerseynumber >= 1 && lnk.jerseynumber <= 99, `Invalid jerseynumber ${lnk.jerseynumber}`);

    if (!jerseysByTeam.has(lnk.teamid)) jerseysByTeam.set(lnk.teamid, new Set());
    const tJerseys = jerseysByTeam.get(lnk.teamid);
    assert.equal(tJerseys.has(lnk.jerseynumber), false, `Duplicate jersey ${lnk.jerseynumber} on teamid ${lnk.teamid}`);
    tJerseys.add(lnk.jerseynumber);

    if (!linksByTeam.has(lnk.teamid)) linksByTeam.set(lnk.teamid, new Set());
    linksByTeam.get(lnk.teamid).add(lnk.playerid);
  }

  // 5. Valid starting XI (GK in slot 0!) + 7 bench + reserves + set-piece takers for all 30 clubs
  assert.equal(plan.defaultTeamSheets.length, 30, 'Must have defaultTeamSheets for all 30 SL teams');
  const seenSheetTeams = new Set();
  for (const ts of plan.defaultTeamSheets) {
    assert.ok(mappedTeamIds.has(ts.teamid));
    assert.equal(seenSheetTeams.has(ts.teamid), false, `Duplicate teamsheet for teamid ${ts.teamid}`);
    seenSheetTeams.add(ts.teamid);

    assert.equal(ts.positions.length, 11);
    assert.equal(ts.positions[0], 0, `Team ${ts.teamid}: slot 0 position must be GK (0)`);
    assert.equal(ts.playerids.length, 52);

    const squadSet = linksByTeam.get(ts.teamid);
    const xi = ts.playerids.slice(0, 11);
    const bench = ts.playerids.slice(11, 18);
    const reserves = ts.playerids.slice(18).filter((id) => id > 0);

    assert.equal(new Set(xi).size, 11, `Team ${ts.teamid}: starting XI must have 11 distinct players`);
    assert.equal(new Set(bench).size, 7, `Team ${ts.teamid}: bench must have 7 distinct players`);
    const gkPlayer = playersByFifaId.get(xi[0]);
    assert.ok(gkPlayer, `Team ${ts.teamid}: slot 0 GK player missing`);
    const teamPlayers = plan.players.filter((p) => p.teamid === ts.teamid);
    const teamHasNaturalGk = teamPlayers.some((p) => p.preferredposition1 === 0);
    if (teamHasNaturalGk) {
      assert.equal(
        gkPlayer.preferredposition1,
        0,
        `Team ${ts.teamid}: has natural GK in roster so slot 0 player (${gkPlayer.careerName}) must be a GK (preferredposition1=0)`,
      );
    }
    const slot0Link = plan.teamPlayerLinks.find((l) => l.teamid === ts.teamid && l.playerid === xi[0]);
    assert.ok(slot0Link, `Team ${ts.teamid}: slot 0 player missing from teamPlayerLinks`);
    assert.equal(slot0Link.position, 0, `Team ${ts.teamid}: slot 0 player link position must be 0 (GK)`);

    const allSheetPids = [...xi, ...bench, ...reserves];
    assert.equal(new Set(allSheetPids).size, allSheetPids.length, `Team ${ts.teamid}: duplicate playerids in teamsheet`);
    assert.equal(allSheetPids.length, squadSet.size, `Team ${ts.teamid}: teamsheet should cover entire squad`);
    for (const pid of allSheetPids) {
      assert.ok(squadSet.has(pid), `Team ${ts.teamid}: teamsheet playerid ${pid} not in teamplayerlinks`);
    }

    const xiSet = new Set(xi);
    for (const roleKey of [
      'captainid',
      'penaltytakerid',
      'freekicktakerid',
      'leftfreekicktakerid',
      'rightfreekicktakerid',
      'longkicktakerid',
      'leftcornerkicktakerid',
      'rightcornerkicktakerid',
    ]) {
      assert.ok(xiSet.has(ts[roleKey]), `Team ${ts.teamid}: ${roleKey}=${ts[roleKey]} must be in starting XI`);
    }
  }

  // 6. Locale updates for both eng_us and ger_de
  for (const lang of ['eng_us', 'ger_de']) {
    const entries = plan.localeUpdates?.[lang] || [];
    assert.ok(entries.length >= 14, `${lang}: expected >= 14 locale updates`);
    const byId = new Map(entries.map((e) => [e.stringid, e.newText]));
    assert.equal(byId.get(`LeagueName_${SUPER_LEAGUE_ID}`), 'SUPER LEAGUE');
    assert.equal(byId.get(`LeagueName_Abbr15_${SUPER_LEAGUE_ID}`), 'SUPER LEAGUE');
    assert.equal(byId.get('MatchType1'), 'SUPER LEAGUE');
    assert.equal(byId.get('MatchTypeFriendly'), 'SUPER LEAGUE');
    assert.equal(byId.get('TrophyName_15'), 'SUPER LEAGUE');
    assert.equal(byId.get('CLUBS_FRIENDLY_MATCH'), 'SUPER LEAGUE');
  }
}

test('offline Super League DB plan generation produces 30 valid clubs, exact career rosters, valid ratings 1..99, GK in slot 0, and zero duplicates', (t) => {
  if (!fs.existsSync(origIndexPath)) {
    t.skip('Requires local Windows FIFA 16 export (fifa16-original-index.json)');
    return;
  }
  assert.ok(fs.existsSync(sharedStatePath), 'runtime-data/shared-state.json must exist');

  const origIndex = JSON.parse(fs.readFileSync(origIndexPath, 'utf8'));
  const rawState = JSON.parse(fs.readFileSync(sharedStatePath, 'utf8'));

  const plan = buildSuperLeagueDbPlan(rawState, origIndex);
  validateFullPlan(plan, rawState, origIndex);
});

test('generated superleague-db-plan.json on disk matches strict Super League DB invariants', (t) => {
  if (!fs.existsSync(origIndexPath)) {
    t.skip('Requires local Windows FIFA 16 export (fifa16-original-index.json)');
    return;
  }
  assert.ok(fs.existsSync(planJsonPath), 'superleague-db-plan.json must exist');
  const origIndex = JSON.parse(fs.readFileSync(origIndexPath, 'utf8'));
  const rawState = JSON.parse(fs.readFileSync(sharedStatePath, 'utf8'));
  const diskPlan = JSON.parse(fs.readFileSync(planJsonPath, 'utf8'));

  validateFullPlan(diskPlan, rawState, origIndex);
});

test('buildSuperLeagueDbPlan dynamically reflects player transfers between Super League clubs', (t) => {
  if (!fs.existsSync(origIndexPath)) {
    t.skip('Requires local Windows FIFA 16 export (fifa16-original-index.json)');
    return;
  }
  const origIndex = JSON.parse(fs.readFileSync(origIndexPath, 'utf8'));
  const rawState = JSON.parse(fs.readFileSync(sharedStatePath, 'utf8'));
  const cloned = structuredClone(rawState);
  const league = cloned.state.league;

  const fromTeam = league.teams.find((t) => t.name === 'Arsenal') || league.teams[0];
  const toTeam = league.teams.find((t) => t.name === 'Real Madrid' && t.id !== fromTeam.id) || league.teams.find((t) => t.id !== fromTeam.id);
  assert.ok(fromTeam && toTeam);

  const baselinePlan = buildSuperLeagueDbPlan(rawState, origIndex);
  const toTeamFifaId = baselinePlan.teams.find((t) => t.careerTeamId === toTeam.id)?.teamid;
  assert.ok(Number.isInteger(toTeamFifaId) && toTeamFifaId > 0);

  // Pick a unique outfield player from fromTeam (not already on toTeam) and transfer them to toTeam
  const toTeamPids = new Set(league.draft.picks.filter((p) => p.teamId === toTeam.id).map((p) => p.playerId));
  const movedPick = league.draft.picks.find(
    (p) =>
      p.teamId === fromTeam.id &&
      !toTeamPids.has(p.playerId) &&
      !String(p.position || '').toUpperCase().includes('GK'),
  );
  assert.ok(movedPick, 'Expected transferable outfield player on source club');
  movedPick.teamId = toTeam.id;
  movedPick.teamName = toTeam.name;

  const plan = buildSuperLeagueDbPlan(cloned, origIndex);
  validateFullPlan(plan, cloned, origIndex);

  const movedPlayer = plan.players.find(
    (p) => p.careerPlayerId === movedPick.playerId && p.careerTeamId === toTeam.id,
  );
  assert.ok(movedPlayer, 'Transferred player must appear on destination club');
  assert.equal(movedPlayer.teamid, toTeamFifaId, `Transferred player must now be mapped to ${toTeam.name} (teamid=${toTeamFifaId})`);
  const movedLink = plan.teamPlayerLinks.find((l) => l.playerid === movedPlayer.playerid);
  assert.equal(movedLink.teamid, toTeamFifaId, `Transferred player link must point to ${toTeam.name} (teamid=${toTeamFifaId})`);
});

test('sync-fifa16-db.mjs BIG4 archive parser & repacker preserves alignment, headers, and exact replaced entries', () => {
  // Build a synthetic BIG4 archive with 3 entries
  const entries = [
    { name: 'data/loc/eng_us-meta.xml', data: Buffer.from('<meta>eng</meta>', 'utf8') },
    { name: 'data/loc/eng_us.db', data: Buffer.from('OLD_ENG_US_PAYLOAD_0001', 'utf8') },
    { name: 'data/loc/ger_de.db', data: Buffer.from('OLD_GER_DE_PAYLOAD_0002', 'utf8') },
  ];
  let dirLen = 16;
  for (const e of entries) dirLen += 8 + Buffer.byteLength(e.name, 'ascii') + 1;
  let cursor = Math.ceil(dirLen / 64) * 64;
  const placed = entries.map((e) => {
    const offset = cursor;
    cursor = Math.ceil((offset + e.data.length) / 64) * 64;
    return { ...e, offset, size: e.data.length };
  });
  const totalSize = Math.ceil((placed[placed.length - 1].offset + placed[placed.length - 1].size) / 16) * 16;
  const srcBuf = Buffer.alloc(totalSize);
  srcBuf.write('BIG4', 0, 'ascii');
  srcBuf.writeUInt32LE(totalSize, 4);
  srcBuf.writeUInt32BE(placed.length, 8);
  srcBuf.writeUInt32BE(dirLen, 12);
  let hp = 16;
  for (const e of placed) {
    srcBuf.writeUInt32BE(e.offset, hp);
    srcBuf.writeUInt32BE(e.size, hp + 4);
    hp += 8;
    srcBuf.write(e.name, hp, 'ascii');
    hp += Buffer.byteLength(e.name, 'ascii');
    srcBuf[hp++] = 0;
    e.data.copy(srcBuf, e.offset);
  }

  const newEng = Buffer.from('NEW_SUPER_LEAGUE_ENG_US_DB_PAYLOAD_LONGER_THAN_BEFORE', 'utf8');
  const newGer = Buffer.from('NEW_SUPER_LEAGUE_GER_DE_DB_PAYLOAD', 'utf8');
  const rebuilt = buildBig4Archive(srcBuf, {
    'data/loc/eng_us.db': newEng,
    'data/loc/ger_de.db': newGer,
  });

  const parsed = parseBig4Archive(rebuilt.buffer);
  assert.equal(parsed.magic, 'BIG4');
  assert.equal(parsed.declaredSize, rebuilt.buffer.length);
  assert.equal(parsed.numFiles, 3);

  const metaEntry = parsed.entries.find((e) => e.normName === 'data/loc/eng_us-meta.xml');
  const engEntry = parsed.entries.find((e) => e.normName === 'data/loc/eng_us.db');
  const gerEntry = parsed.entries.find((e) => e.normName === 'data/loc/ger_de.db');
  assert.equal(engEntry.offset % 64, 0);
  assert.equal(gerEntry.offset % 64, 0);
  assert.deepEqual(rebuilt.buffer.subarray(metaEntry.offset, metaEntry.offset + metaEntry.size), entries[0].data);
  assert.deepEqual(rebuilt.buffer.subarray(engEntry.offset, engEntry.offset + engEntry.size), newEng);
  assert.deepEqual(rebuilt.buffer.subarray(gerEntry.offset, gerEntry.offset + gerEntry.size), newGer);

  assert.throws(
    () => buildBig4Archive(srcBuf, { 'data/loc/nonexistent.db': Buffer.from('x') }),
    /not found/i,
  );
});

test('all FIFA 16 DB sync .ps1 and .mjs scripts exist, contain zero emojis, and pass AST / syntax checks', async () => {
  const psScripts = [
    path.join(modRoot, 'Sync-SuperLeagueDB.ps1'),
    path.join(modRoot, 'Restore-OriginalDB.ps1'),
    path.join(modRoot, 'scripts', 'inject-fifa16-db.ps1'),
    path.join(modRoot, 'scripts', 'export-fifa16-index.ps1'),
  ];
  const mjsScripts = [
    path.join(modRoot, 'scripts', 'build-superleague-db-plan.mjs'),
    path.join(modRoot, 'scripts', 'sync-fifa16-db.mjs'),
    path.join(repoRoot, 'tests', 'fifa16-db-sync.test.mjs'),
  ];

  const emojiRe = /\p{Extended_Pictographic}/u;

  for (const filePath of [...psScripts, ...mjsScripts]) {
    assert.ok(fs.existsSync(filePath), `Required script missing: ${path.relative(repoRoot, filePath)}`);
    const content = await readFile(filePath, 'utf8');
    assert.equal(
      emojiRe.test(content),
      false,
      `Found forbidden emoji in ${path.relative(repoRoot, filePath)}`,
    );
  }

  // Verify Node syntax on all .mjs scripts
  for (const mjsPath of mjsScripts) {
    execFileSync(process.execPath, ['--check', mjsPath], { stdio: 'pipe' });
  }

  // Verify PowerShell AST syntax on all .ps1 scripts
  if (process.platform === 'win32') {
    for (const psPath of psScripts) {
      const escaped = psPath.replace(/'/g, "''");
      const astCmd = `$err = $null; [System.Management.Automation.Language.Parser]::ParseFile('${escaped}', [ref]$null, [ref]$err) | Out-Null; if ($err.Count -gt 0) { throw ($err | Out-String) }`;
      execFileSync('powershell.exe', ['-NoProfile', '-Command', astCmd], { stdio: 'pipe' });
    }
  }
});
