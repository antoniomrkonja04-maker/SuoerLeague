import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MOD_ROOT = path.resolve(__dirname, '..');

export const DEFAULT_FIFA16_DIR = 'D:\\OnlineCareer\\FIFA 16';
export const DEFAULT_STATE_URL = 'http://127.0.0.1:3000/api/state';
export const DEFAULT_BACKUP_DIR = path.join(MOD_ROOT, 'originals', 'db-backup');
export const DEFAULT_PLAN_PATH = path.join(MOD_ROOT, 'db-sync', 'superleague-db-plan.json');
export const DEFAULT_HASH_PATH = path.join(MOD_ROOT, 'db-sync', 'last-synced-hash.json');
export const DEFAULT_PLAN_SCRIPT = path.join(__dirname, 'build-superleague-db-plan.mjs');
export const DEFAULT_INJECT_SCRIPT = path.join(__dirname, 'inject-fifa16-db.ps1');
export const DEFAULT_X86_POWERSHELL = 'C:\\Windows\\SysWOW64\\WindowsPowerShell\\v1.0\\powershell.exe';

export function computeLeagueFifa16Fingerprint(stateOrLeague) {
  const league = stateOrLeague?.league && typeof stateOrLeague.league === 'object'
    ? stateOrLeague.league
    : (stateOrLeague?.state?.league && typeof stateOrLeague.state.league === 'object'
      ? stateOrLeague.state.league
      : stateOrLeague);
  if (!league || typeof league !== 'object') return '';
  const teams = (Array.isArray(league.teams) ? league.teams : [])
    .map((t) => `${t?.id || ''}:${t?.name || ''}`)
    .sort();
  const picks = (Array.isArray(league.draft?.picks) ? league.draft.picks : [])
    .map((p) => `${p?.teamId || ''}|${p?.playerId || ''}|${p?.playerName || p?.name || ''}|${Number(p?.rating) || 0}|${p?.position || ''}`)
    .sort();
  const squads = Object.entries(league.squads || {})
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([tid, sq]) => {
      const starters = Object.entries(sq?.starters || {})
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([slot, pid]) => `${slot}=${pid || ''}`)
        .join(',');
      return `${tid}:${sq?.formation || ''}:${starters}`;
    });
  const payload = JSON.stringify({
    season: league.season || '',
    teams,
    picks,
    squads,
  });
  return crypto.createHash('sha256').update(payload).digest('hex');
}

export function readLastSyncedFifa16Hash(hashPath = DEFAULT_HASH_PATH) {
  try {
    const parsed = JSON.parse(fs.readFileSync(hashPath, 'utf8'));
    return typeof parsed?.hash === 'string' ? parsed.hash : '';
  } catch {
    return '';
  }
}

export function writeLastSyncedFifa16Hash(hash, meta = {}, hashPath = DEFAULT_HASH_PATH) {
  if (!hash) return;
  fs.mkdirSync(path.dirname(hashPath), { recursive: true });
  const payload = {
    hash,
    syncedAt: new Date().toISOString(),
    ...meta,
  };
  const tmp = `${hashPath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  fs.renameSync(tmp, hashPath);
}

function alignUp(value, alignment) {
  return Math.ceil(value / alignment) * alignment;
}

function normalizeArchivePath(relPath) {
  return String(relPath || '').replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
}

export function parseBig4Archive(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 16) {
    throw new Error('BIG4 archive buffer is empty or truncated.');
  }
  const magic = buf.toString('ascii', 0, 4);
  if (magic !== 'BIG4' && magic !== 'BIGF') {
    throw new Error(`Invalid BIG archive magic "${magic}" (expected BIG4 or BIGF).`);
  }
  const declaredSize = buf.readUInt32LE(4);
  const numFiles = buf.readUInt32BE(8);
  const headerSize = buf.readUInt32BE(12);
  if (headerSize < 16 || headerSize > buf.length) {
    throw new Error(`Invalid BIG4 header size ${headerSize} for buffer length ${buf.length}.`);
  }

  const entries = [];
  let pos = 16;
  for (let i = 0; i < numFiles; i += 1) {
    if (pos + 8 > headerSize) {
      throw new Error(`BIG4 directory truncated at entry ${i}.`);
    }
    const offset = buf.readUInt32BE(pos);
    const size = buf.readUInt32BE(pos + 4);
    pos += 8;
    let zero = pos;
    while (zero < headerSize && buf[zero] !== 0) {
      zero += 1;
    }
    if (zero >= headerSize) {
      throw new Error(`Unterminated filename in BIG4 directory at entry ${i}.`);
    }
    const name = buf.toString('ascii', pos, zero);
    pos = zero + 1;
    if (offset + size > buf.length) {
      throw new Error(`BIG4 entry "${name}" (${offset} + ${size}) exceeds archive size ${buf.length}.`);
    }
    entries.push({ index: i, name, normName: normalizeArchivePath(name), offset, size });
  }

  const trailer = buf.subarray(pos, headerSize);
  return { magic, declaredSize, numFiles, headerSize, trailer, entries };
}

export function buildBig4Archive(sourceBuf, replacementsMap) {
  const parsed = parseBig4Archive(sourceBuf);
  const normalizedReplacements = new Map();
  if (replacementsMap instanceof Map) {
    for (const [k, v] of replacementsMap.entries()) {
      normalizedReplacements.set(normalizeArchivePath(k), v);
    }
  } else if (replacementsMap && typeof replacementsMap === 'object') {
    for (const [k, v] of Object.entries(replacementsMap)) {
      normalizedReplacements.set(normalizeArchivePath(k), v);
    }
  }

  const usedReplacements = new Set();
  const stagedEntries = parsed.entries.map((entry) => {
    if (normalizedReplacements.has(entry.normName)) {
      usedReplacements.add(entry.normName);
      return {
        name: entry.name,
        normName: entry.normName,
        data: normalizedReplacements.get(entry.normName),
      };
    }
    return {
      name: entry.name,
      normName: entry.normName,
      data: sourceBuf.subarray(entry.offset, entry.offset + entry.size),
    };
  });

  for (const key of normalizedReplacements.keys()) {
    if (!usedReplacements.has(key)) {
      throw new Error(`Replacement target "${key}" was not found in source BIG4 archive.`);
    }
  }

  let dirBytes = 16;
  for (const entry of stagedEntries) {
    dirBytes += 8 + Buffer.byteLength(entry.name, 'ascii') + 1;
  }
  const headerSize = dirBytes + parsed.trailer.length;
  let cursor = alignUp(headerSize, 64);

  const placed = [];
  for (const entry of stagedEntries) {
    const offset = cursor;
    const size = entry.data.length;
    placed.push({ ...entry, offset, size });
    cursor = alignUp(offset + size, 64);
  }

  const lastEnd = placed.length > 0
    ? placed[placed.length - 1].offset + placed[placed.length - 1].size
    : headerSize;
  const totalSize = alignUp(lastEnd, 16);

  const out = Buffer.alloc(totalSize);
  out.write(parsed.magic, 0, 'ascii');
  out.writeUInt32LE(totalSize, 4);
  out.writeUInt32BE(placed.length, 8);
  out.writeUInt32BE(headerSize, 12);

  let hp = 16;
  for (const entry of placed) {
    out.writeUInt32BE(entry.offset, hp);
    out.writeUInt32BE(entry.size, hp + 4);
    hp += 8;
    const nameBytes = Buffer.from(entry.name, 'ascii');
    nameBytes.copy(out, hp);
    hp += nameBytes.length;
    out[hp] = 0;
    hp += 1;
  }
  parsed.trailer.copy(out, hp);

  for (const entry of placed) {
    entry.data.copy(out, entry.offset);
  }

  return { buffer: out, totalSize, headerSize, placed };
}

export function repackLocaleBig({
  backupLocaleBigPath,
  engUsDbPath,
  gerDeDbPath,
  outputLocaleBigPath,
}) {
  if (!fs.existsSync(backupLocaleBigPath)) {
    throw new Error(`Untouched backup locale.big not found: ${backupLocaleBigPath}`);
  }
  if (!fs.existsSync(engUsDbPath)) {
    throw new Error(`Updated eng_us.db not found: ${engUsDbPath}`);
  }
  if (!fs.existsSync(gerDeDbPath)) {
    throw new Error(`Updated ger_de.db not found: ${gerDeDbPath}`);
  }

  const resolvedBackup = path.resolve(backupLocaleBigPath);
  const resolvedOut = path.resolve(outputLocaleBigPath);
  if (resolvedBackup.toLowerCase() === resolvedOut.toLowerCase()) {
    throw new Error('Refusing to overwrite untouched backup locale.big in place.');
  }

  const sourceBuf = fs.readFileSync(resolvedBackup);
  const engBuf = fs.readFileSync(engUsDbPath);
  const gerBuf = fs.readFileSync(gerDeDbPath);

  const replacements = new Map([
    ['data/loc/eng_us.db', engBuf],
    ['data/loc/ger_de.db', gerBuf],
  ]);

  const built = buildBig4Archive(sourceBuf, replacements);

  fs.mkdirSync(path.dirname(resolvedOut), { recursive: true });
  const tempPath = `${resolvedOut}.tmp-${process.pid}`;
  fs.writeFileSync(tempPath, built.buffer);

  if (fs.existsSync(resolvedOut)) {
    try {
      fs.chmodSync(resolvedOut, 0o666);
    } catch {
      // Ignore permission adjustment failure if file is already writable.
    }
  }
  fs.renameSync(tempPath, resolvedOut);

  // Immediate read-back integrity verification
  const verifyBuf = fs.readFileSync(resolvedOut);
  const verifyParsed = parseBig4Archive(verifyBuf);
  if (verifyParsed.declaredSize !== verifyBuf.length) {
    throw new Error(
      `Repacked locale.big size mismatch: header=${verifyParsed.declaredSize}, actual=${verifyBuf.length}`
    );
  }

  const engEntry = verifyParsed.entries.find((e) => e.normName === 'data/loc/eng_us.db');
  const gerEntry = verifyParsed.entries.find((e) => e.normName === 'data/loc/ger_de.db');
  if (!engEntry || !gerEntry) {
    throw new Error('Repacked locale.big missing eng_us.db or ger_de.db entry.');
  }
  if (engEntry.offset % 64 !== 0 || gerEntry.offset % 64 !== 0) {
    throw new Error('Repacked locale.big entry alignment violation (expected 64-byte alignment).');
  }
  const engExtracted = verifyBuf.subarray(engEntry.offset, engEntry.offset + engEntry.size);
  const gerExtracted = verifyBuf.subarray(gerEntry.offset, gerEntry.offset + gerEntry.size);
  if (!engExtracted.equals(engBuf)) {
    throw new Error('Repacked locale.big eng_us.db verification mismatch.');
  }
  if (!gerExtracted.equals(gerBuf)) {
    throw new Error('Repacked locale.big ger_de.db verification mismatch.');
  }

  return {
    outputPath: resolvedOut,
    totalSize: verifyBuf.length,
    numFiles: verifyParsed.numFiles,
    engUsOffset: engEntry.offset,
    engUsSize: engEntry.size,
    gerDeOffset: gerEntry.offset,
    gerDeSize: gerEntry.size,
    verified: true,
  };
}

export function verifyStartupBhHidden({
  fifaDir = DEFAULT_FIFA16_DIR,
  relPath = 'data/db/fifa_ng_db.db',
} = {}) {
  const bigPath = path.join(fifaDir, 'data_startup.big');
  const bhPath = path.join(fifaDir, 'data_startup.bh');
  if (!fs.existsSync(bigPath)) {
    throw new Error(`data_startup.big not found at ${bigPath}`);
  }
  if (!fs.existsSync(bhPath)) {
    throw new Error(`data_startup.bh not found at ${bhPath}`);
  }

  const fd = fs.openSync(bigPath, 'r');
  let entryIndex = -1;
  try {
    const hdr = Buffer.alloc(16);
    fs.readSync(fd, hdr, 0, 16, 0);
    const magic = hdr.toString('ascii', 0, 4);
    if (magic !== 'BIG4' && magic !== 'BIGF') {
      throw new Error(`Invalid data_startup.big header: ${magic}`);
    }
    const numFiles = hdr.readUInt32BE(8);
    const hdrSize = hdr.readUInt32BE(12);
    const dirBuf = Buffer.alloc(hdrSize);
    fs.readSync(fd, dirBuf, 0, hdrSize, 0);

    const targetNorm = normalizeArchivePath(relPath);
    let pos = 16;
    for (let i = 0; i < numFiles; i += 1) {
      pos += 8;
      let zero = pos;
      while (zero < hdrSize && dirBuf[zero] !== 0) {
        zero += 1;
      }
      const name = normalizeArchivePath(dirBuf.toString('ascii', pos, zero));
      pos = zero + 1;
      if (name === targetNorm) {
        entryIndex = i;
        break;
      }
    }
  } finally {
    fs.closeSync(fd);
  }

  if (entryIndex < 0) {
    throw new Error(`Entry "${relPath}" not found inside ${bigPath}`);
  }

  const bhBuf = fs.readFileSync(bhPath);
  if (bhBuf.length < 16 || bhBuf.toString('ascii', 0, 4) !== 'ViV4') {
    throw new Error(`Invalid BH header in ${bhPath}`);
  }
  const bhNumFiles = bhBuf.readUInt32BE(8);
  if (entryIndex >= bhNumFiles) {
    throw new Error(`BH entry index ${entryIndex} out of range (0..${bhNumFiles - 1}) in ${bhPath}`);
  }

  const hashOffset = 16 + entryIndex * 20 + 12;
  const hashVal = bhBuf.readBigUInt64BE(hashOffset);
  const hidden = hashVal === 0n;

  return {
    verified: hidden,
    hidden,
    entryIndex,
    relPath,
    hashHex: `0x${hashVal.toString(16)}`,
    bhPath,
  };
}

export function syncFifa16Db({
  fifaDir = DEFAULT_FIFA16_DIR,
  stateUrl = DEFAULT_STATE_URL,
  stateFile = '',
  backupDir = DEFAULT_BACKUP_DIR,
  planPath = DEFAULT_PLAN_PATH,
  hashPath = DEFAULT_HASH_PATH,
  planScript = DEFAULT_PLAN_SCRIPT,
  injectScript = DEFAULT_INJECT_SCRIPT,
  x86PowerShell = DEFAULT_X86_POWERSHELL,
  skipPlan = false,
  ifChanged = false,
  expectedHash = '',
  dryRun = false,
  quiet = false,
} = {}) {
  const log = (...args) => {
    if (!quiet) console.log(...args);
  };

  let currentHash = String(expectedHash || '').trim();
  if (!currentHash && stateFile && fs.existsSync(stateFile)) {
    try {
      const parsedState = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
      currentHash = computeLeagueFifa16Fingerprint(parsedState);
    } catch {
      currentHash = '';
    }
  }
  if (!dryRun && ifChanged && currentHash) {
    const lastHash = readLastSyncedFifa16Hash(hashPath);
    const liveDbExists = fs.existsSync(path.join(fifaDir, 'data', 'db', 'fifa_ng_db.db'));
    if (lastHash && lastHash === currentHash && liveDbExists) {
      log(`[SKIP] FIFA 16 DB already synced for current league fingerprint (${currentHash.slice(0, 12)}).`);
      return {
        ok: true,
        skipped: true,
        reason: 'already-synced',
        hash: currentHash,
        fifaDir,
        planPath,
      };
    }
  }

  if (!fs.existsSync(x86PowerShell)) {
    throw new Error(`32-bit Windows PowerShell not found at: ${x86PowerShell}`);
  }
  if (!fs.existsSync(backupDir)) {
    throw new Error(`DB backup directory not found: ${backupDir}`);
  }
  if (!fs.existsSync(injectScript)) {
    throw new Error(`Injector script not found: ${injectScript}`);
  }
  if (!dryRun && !fs.existsSync(fifaDir)) {
    throw new Error(`FIFA 16 installation directory not found: ${fifaDir}`);
  }

  // Step 1: Build superleague-db-plan.json
  if (!skipPlan) {
    if (!fs.existsSync(planScript)) {
      throw new Error(`Plan builder script not found: ${planScript}`);
    }
    log('[1/4] Building Super League DB plan from live career state...');
    const planArgs = [planScript];
    if (stateFile) {
      planArgs.push('--state-file', stateFile);
    } else if (stateUrl) {
      planArgs.push('--state-url', stateUrl);
    }
    if (planPath) {
      planArgs.push('--out', planPath);
    }
    const planRes = spawnSync(process.execPath, planArgs, {
      stdio: quiet ? 'pipe' : 'inherit',
      encoding: 'utf8',
    });
    if (planRes.status !== 0) {
      const detail = quiet ? `\n${planRes.stdout || ''}\n${planRes.stderr || ''}` : '';
      throw new Error(`build-superleague-db-plan.mjs failed with exit code ${planRes.status}.${detail}`);
    }
  } else {
    log('[1/4] Skipping plan generation (--skip-plan). Using existing plan file.');
  }

  if (!fs.existsSync(planPath)) {
    throw new Error(`Super League DB plan file not found: ${planPath}`);
  }

  // Step 2: Run 32-bit PowerShell DB & Locale injector
  const stageDir = dryRun ? fs.mkdtempSync(path.join(os.tmpdir(), 'f16-sl-sync-')) : null;
  try {
    log('[2/4] Injecting Super League database & locale via 32-bit PowerShell + FifaLibrary16.dll...');
    const psArgs = [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      injectScript,
      '-PlanPath',
      planPath,
      '-BackupDir',
      backupDir,
      '-FifaDir',
      fifaDir,
    ];
    if (dryRun) {
      psArgs.push('-OutDir', stageDir);
    }

    const psRes = spawnSync(x86PowerShell, psArgs, {
      stdio: quiet ? 'pipe' : 'inherit',
      encoding: 'utf8',
    });
    if (psRes.status !== 0) {
      const detail = quiet ? `\n${psRes.stdout || ''}\n${psRes.stderr || ''}` : '';
      throw new Error(`inject-fifa16-db.ps1 failed with exit code ${psRes.status}.${detail}`);
    }

    // Step 3: Repack locale.big from untouched backup with updated eng_us.db & ger_de.db
    log('[3/4] Repacking data/loc/locale.big from untouched backup with updated eng_us.db and ger_de.db...');
    const engUsPath = dryRun
      ? path.join(stageDir, 'eng_us.db')
      : path.join(fifaDir, 'data', 'loc', 'eng_us.db');
    const gerDePath = dryRun
      ? path.join(stageDir, 'ger_de.db')
      : path.join(fifaDir, 'data', 'loc', 'ger_de.db');
    const outLocaleBigPath = dryRun
      ? path.join(stageDir, 'locale.big')
      : path.join(fifaDir, 'data', 'loc', 'locale.big');
    const backupLocaleBigPath = path.join(backupDir, 'locale.big');

    const localeResult = repackLocaleBig({
      backupLocaleBigPath,
      engUsDbPath: engUsPath,
      gerDeDbPath: gerDePath,
      outputLocaleBigPath: outLocaleBigPath,
    });
    log(
      `  [OK] Repacked ${localeResult.outputPath} (${localeResult.totalSize} bytes, ${localeResult.numFiles} entries, eng_us.db & ger_de.db verified)`
    );

    // Step 4: Verify data_startup.bh hides data/db/fifa_ng_db.db
    log('[4/4] Verifying data_startup.bh keeps data/db/fifa_ng_db.db hidden...');
    let bhResult = null;
    if (fs.existsSync(path.join(fifaDir, 'data_startup.bh')) && fs.existsSync(path.join(fifaDir, 'data_startup.big'))) {
      bhResult = verifyStartupBhHidden({ fifaDir, relPath: 'data/db/fifa_ng_db.db' });
      if (!bhResult.hidden) {
        throw new Error(
          `data_startup.bh does NOT hide data/db/fifa_ng_db.db (hash=${bhResult.hashHex}, expected 0x0).`
        );
      }
      log(`  [OK] data_startup.bh entry #${bhResult.entryIndex} (${bhResult.relPath}) hash=${bhResult.hashHex} (hidden)`);
    } else if (!dryRun) {
      throw new Error(`Cannot verify data_startup.bh in ${fifaDir}: file missing.`);
    }

    if (!dryRun) {
      let finalHash = currentHash;
      if (!finalHash) {
        const defaultSharedState = path.resolve(MOD_ROOT, '..', 'runtime-data', 'shared-state.json');
        const hashSource = (stateFile && fs.existsSync(stateFile)) ? stateFile : defaultSharedState;
        if (fs.existsSync(hashSource)) {
          try {
            finalHash = computeLeagueFifa16Fingerprint(JSON.parse(fs.readFileSync(hashSource, 'utf8')));
          } catch {
            finalHash = '';
          }
        }
      }
      if (finalHash) {
        writeLastSyncedFifa16Hash(finalHash, { fifaDir, planPath }, hashPath);
      }
    }

    return {
      ok: true,
      dryRun,
      fifaDir,
      planPath,
      hash: currentHash || readLastSyncedFifa16Hash(hashPath),
      localeBig: localeResult,
      startupBh: bhResult,
    };
  } finally {
    if (stageDir && fs.existsSync(stageDir)) {
      fs.rmSync(stageDir, { recursive: true, force: true });
    }
  }
}

function parseCliArgs(argv) {
  const opts = {
    fifaDir: DEFAULT_FIFA16_DIR,
    stateUrl: DEFAULT_STATE_URL,
    stateFile: '',
    backupDir: DEFAULT_BACKUP_DIR,
    planPath: DEFAULT_PLAN_PATH,
    hashPath: DEFAULT_HASH_PATH,
    skipPlan: false,
    ifChanged: false,
    dryRun: false,
    json: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--fifa-dir' && argv[i + 1]) {
      opts.fifaDir = argv[++i];
    } else if (arg === '--state-url' && argv[i + 1]) {
      opts.stateUrl = argv[++i];
    } else if (arg === '--state-file' && argv[i + 1]) {
      opts.stateFile = argv[++i];
    } else if (arg === '--backup-dir' && argv[i + 1]) {
      opts.backupDir = argv[++i];
    } else if (arg === '--plan' && argv[i + 1]) {
      opts.planPath = argv[++i];
    } else if (arg === '--hash-path' && argv[i + 1]) {
      opts.hashPath = argv[++i];
    } else if (arg === '--skip-plan') {
      opts.skipPlan = true;
    } else if (arg === '--if-changed') {
      opts.ifChanged = true;
    } else if (arg === '--dry-run') {
      opts.dryRun = true;
    } else if (arg === '--json') {
      opts.json = true;
    }
  }
  return opts;
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  const opts = parseCliArgs(process.argv.slice(2));
  try {
    const result = syncFifa16Db({ ...opts, quiet: opts.json });
    if (opts.json) {
      console.log(JSON.stringify(result, null, 2));
    }
  } catch (err) {
    console.error(`[ERROR] ${err?.message || err}`);
    process.exit(1);
  }
}
