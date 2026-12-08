import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { parseRosterCsv } from '../src/league-core.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CSV_PATH = path.join(ROOT, 'data', 'fm26-top-players.csv');
const FACES_DIR = path.join(ROOT, 'public', 'assets', 'faces');
const MAP_JSON_PATH = path.join(ROOT, 'data', 'player-faces-map.json');
const PLAYER_FACES_MJS_PATH = path.join(ROOT, 'src', 'player-faces.mjs');

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

// Curated FM UID -> EA Sports FC ID cross-reference for top world stars & newer FM26 UIDs
export const FM_UID_TO_EA_ID = {
  '85139014': '231747',   // Kylian Mbappé
  '28049320': '202126',   // Harry Kane
  '85140178': '231443',   // Ousmane Dembélé
  '29179241': '239085',   // Erling Haaland
  '28106491': '234378',   // Declan Rice
  '28122642': '246669',   // Bukayo Saka
  '98028755': '209331',   // Mohamed Salah
  '67217524': '231866',   // Rodri
  '18026122': '192119',   // Thibaut Courtois
  '19058734': '212831',   // Alisson
  '92039023': '212622',   // Joshua Kimmich
  '67293495': '251854',   // Pedri
  '37024025': '203376',   // Virgil van Dijk
  '83174762': '255253',   // Vitinha
  '67228634': '235212',   // Achraf Hakimi
  '43124203': '212198',   // Bruno Fernandes
  '78074594': '239053',   // Federico Valverde
  '29232937': '252371',   // Jude Bellingham
  '2000256231': '277643', // Lamine Yamal
  '53095137': '222665',   // Martin Ødegaard
  '19242277': '233419',   // Raphinha
  '19302146': '238794',   // Vinícius Júnior
  '49039004': '243715',   // William Saliba
  '28120042': '257534',   // Cole Palmer
  '29221846': '247204',   // Michael Olise
  '28108035': '238074',   // Reece James
  '18004457': '192985',   // Kevin De Bruyne
  '7458500': '158023',    // Lionel Messi
  '93070286': '233731',   // Alexander Isak
  '91193048': '256630',   // Florian Wirtz
  '19242094': '232580',   // Gabriel Magalhães
  '43252073': '230621',   // Gianluigi Donnarumma
  '14183207': '246191',   // Julián Álvarez
  '14110660': '231478',   // Lautaro Martínez
  '28108494': '237692',   // Phil Foden
  '19297055': '247851',   // Bruno Guimarães
  '14229525': '247641',   // Enzo Fernández
  '48037335': '226045',   // Marcus Thuram
  '86078360': '256079',   // Moisés Caicedo
  '83261910': '252145',   // Nuno Mendes
  '55070299': '239818',   // Rúben Dias
  '43298481': '241096',   // Sandro Tonali
  '48042326': '241637',   // Aurélien Tchouaméni
  '55041632': '218667',   // Bernardo Silva
  '16182894': '229558',   // Dayot Upamecano
  '43295814': '247394',   // Dejan Kulusevski
  '49056243': '248243',   // Eduardo Camavinga
  '37047745': '228702',   // Frenkie de Jong
  '28124579': '256790',   // Jamal Musiala
  '64016316': '200389',   // Jan Oblak
  '18106083': '246420',   // Jérémy Doku
  '76049803': '241084',   // Luis Díaz
  '653054': '177003',     // Luka Modrić
  '28108033': '241159',   // Marc Guéhi
  '19163495': '207865',   // Marquinhos
  '19306929': '243812',   // Rodrygo
  '29125343': '237238',   // Scott McTominay
  '67153376': '210035',   // Alejandro Grimaldo
  '43252460': '237383',   // Alessandro Bastoni
  '19270493': '239580',   // Bremer
  '43143488': '226229',   // Federico Dimarco
  '98040383': '235073',   // Gregor Kobel
  '92026209': '207758',   // Hakan Çalhanoğlu
  '2000030130': '272834', // João Neves
  '28060397': '203574',   // John Stones
  '85094520': '215698',   // Mike Maignan
  '67276230': '256516',   // Nico Williams
  '43139595': '224232',   // Nicolò Barella
  '91205962': '253052',   // Omar Marmoush
  '719601': '188545',     // Robert Lewandowski
  '86075795': '255255',   // Willian Pacho
  '92074020': '227796',   // Christian Pulisic
  '24048100': '244260',   // Dani Olmo
  '29111433': '220901',   // David Raya
  '83169226': '244577',   // Diogo Costa
  '55057659': '210257',   // Ederson
  '67216396': '226271',   // Fabián
  '98003821': '199556',   // Granit Xhaka
  '48036304': '241486',   // Jules Koundé
  '67246385': '248148',   // Martín Zubimendi
  '92088306': '247819',   // Nico Schlotterbeck
  '83111483': '241721',   // Rafael Leão
  '49056279': '251570',   // Rayan Cherki
  '85111795': '215441',   // Serhou Guirassy
  '28104124': '231281',   // Trent Alexander-Arnold
  '67200923': '230869',   // Unai Simón
  '13158205': '232293',   // Victor Osimhen
  '49037900': '244467',   // Wesley Fofana
  '2000115202': '271421', // Désiré Doué
  '2000141742': '277179', // Fermín
  '2000138835': '270921', // Kenan Yıldız
  '2000049413': '264240', // Gavi
  '2000125958': '272905', // Pablo Barrios
  '2000011147': '263621', // Miloš Kerkez
  '2000296497': '279427', // Pau Cubarsí
  '2000011972': '269761', // Savinho
  '2000171034': '278238', // Aleksandar Pavlović
  '2000032706': '268599', // Álvaro Carreras
  '735216': '20801',      // Cristiano Ronaldo
  '93070271': '241651',   // Viktor Gyökeres
  '92020288': '200104',   // Heung-Min Son
  '8435089': '165153',    // Karim Benzema
  '85081880': '215914',   // N'Golo Kanté
  '14044150': '211110',   // Paulo Dybala
  '67288555': '245367',   // Xavi Simons
  '29156522': '235794',   // Ebere Eze
  '67139735': '204963',   // Dani Carvajal
  '67296654': '263578',   // Alejandro Balde
  '67260204': '244675',   // Oihan Sancet
  '67256618': '248550',   // Dani Vivian
  '55070285': '229391',   // João Palhinha
  '29192705': '240950',   // Pote / Pedro Gonçalves
  '83137935': '244778',   // Francisco Trincão
  '67220143': '230142',   // Mikel Oyarzábal
  '48032198': '236403',   // Evan N'Dicka
  '37076092': '254796',   // Noni Madueke
  '28124569': '262118',   // Tino Livramento
  '67172040': '215590',   // Ayoze Pérez
  '49047182': '250723',   // Manu Koné
  '18101745': '243580',   // Loïs Openda
  '48030711': '227236',   // André-Franck Zambo Anguissa
};

export function normalizePlayerName(name = '') {
  return String(name ?? '')
    .replace(/ß/g, 'ss')
    .replace(/[øØ]/g, 'o')
    .replace(/[æÆ]/g, 'ae')
    .replace(/[đĐ]/g, 'd')
    .replace(/[łŁ]/g, 'l')
    .replace(/[ıİ]/g, 'i')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function parseRawIds(player = {}) {
  let fmUid = '';
  let eaId = '';
  const candidates = [player.sourcePlayerId, player.source_player_id, player.id, player.playerId];
  for (const raw of candidates) {
    const str = String(raw ?? '').trim();
    if (!str) continue;
    const fcMatch = str.match(/(?:^|[-_])fc[-_](\d{3,10})$/i);
    if (fcMatch) {
      if (!eaId) eaId = fcMatch[1];
      continue;
    }
    const fmPrefixed = str.match(/^(?:fm\d*[-_])+(\d{4,12})$/i);
    if (fmPrefixed) {
      if (!fmUid) fmUid = fmPrefixed[1];
      continue;
    }
    if (/^\d{4,12}$/.test(str)) {
      if (!fmUid) fmUid = str;
    }
  }
  return { fmUid, eaId, normalizedName: normalizePlayerName(player.name) };
}

function inspectPngBuffer(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 120) return null;
  // PNG magic: 89 50 4E 47 0D 0A 1A 0A
  if (buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4e || buf[3] !== 0x47) return null;
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  const colorType = buf[25]; // 6=RGBA, 4=Grayscale+Alpha, 3=Indexed, 2=RGB
  const hasTrns = buf.includes(Buffer.from('tRNS'));
  const hasAlpha = colorType === 6 || colorType === 4 || hasTrns;
  if (width < 64 || height < 64) return null;
  return {
    width,
    height,
    colorType,
    hasAlpha,
    bytes: buf.length,
    sha256: crypto.createHash('sha256').update(buf).digest('hex'),
  };
}

async function fetchImageProbe(url, timeoutMs = 8000) {
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
        'Referer': 'http://127.0.0.1:3000/',
        'Accept': 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    const buf = Buffer.from(await res.arrayBuffer());
    const png = inspectPngBuffer(buf);
    return { ok: res.ok, status: res.status, ct, buf, png };
  } catch (err) {
    return { ok: false, status: 0, ct: '', buf: Buffer.alloc(0), png: null, error: err.message };
  }
}

const CDN_SPECS = [
  {
    id: 'sortitoutsi-250',
    kind: 'fm',
    buildUrl: (fmUid) => `https://sortitoutsi.b-cdn.net/uploads/face/face_${fmUid}.png`,
    realSampleId: '85139014',
    fakeSampleId: '999999999',
  },
  {
    id: 'fifarosters-26',
    kind: 'ea',
    buildUrl: (eaId) => `https://www.fifarosters.com/assets/players/fifa26/faces/${eaId}.png`,
    realSampleId: '231443',
    fakeSampleId: '999999999',
  },
  {
    id: 'futwiz-fc26',
    kind: 'ea',
    buildUrl: (eaId) => `https://cdn.futwiz.com/assets/img/fc26/faces/${eaId}.png`,
    realSampleId: '231443',
    fakeSampleId: '999999999',
  },
  {
    id: 'futbin-25',
    kind: 'ea',
    buildUrl: (eaId) => `https://cdn.futbin.com/content/fifa25/img/players/${eaId}.png`,
    realSampleId: '231443',
    fakeSampleId: '999999999',
  },
  {
    id: 'fifarosters-25',
    kind: 'ea',
    buildUrl: (eaId) => `https://www.fifarosters.com/assets/players/fifa25/faces/${eaId}.png`,
    realSampleId: '231443',
    fakeSampleId: '999999999',
  },
  {
    id: 'futwiz-fc25',
    kind: 'ea',
    buildUrl: (eaId) => `https://cdn.futwiz.com/assets/img/fc25/faces/${eaId}.png`,
    realSampleId: '231443',
    fakeSampleId: '999999999',
  },
  {
    id: 'wefut-25',
    kind: 'ea',
    buildUrl: (eaId) => `https://static.wefut.com/assets/images/fut25/playeravatars/${eaId}.png`,
    realSampleId: '231443',
    fakeSampleId: '999999999',
  },
];

async function runPool(items, concurrency, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  async function next() {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx], idx);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => next()));
  return results;
}

async function main() {
  const maxDownloads = Number(process.env.MAX_LOCAL_FACES || 120);
  await fsp.mkdir(FACES_DIR, { recursive: true });

  console.log('1. Probing Cutout CDNs (real ID vs nonexistent ID 999999999)...');
  const placeholderHashes = new Set();
  const cdnStatus = {};

  for (const spec of CDN_SPECS) {
    const [realRes, fakeRes] = await Promise.all([
      fetchImageProbe(spec.buildUrl(spec.realSampleId)),
      fetchImageProbe(spec.buildUrl(spec.fakeSampleId)),
    ]);
    const fakeReturnsValidPng = Boolean(fakeRes.ok && fakeRes.png);
    if (fakeRes.png?.sha256) placeholderHashes.add(fakeRes.png.sha256);
    cdnStatus[spec.id] = {
      kind: spec.kind,
      realOk: Boolean(realRes.ok && realRes.png?.hasAlpha),
      realStatus: realRes.status,
      realSize: realRes.png ? `${realRes.png.width}x${realRes.png.height} (${realRes.png.bytes}B alpha=${realRes.png.hasAlpha})` : 'none',
      fakeStatus: fakeRes.status,
      fakeBytes: fakeRes.buf.length,
      fakeCt: fakeRes.ct,
      fakeReturnsValidPng,
      safeForRuntimeFallback: Boolean(realRes.ok && realRes.png?.hasAlpha && !fakeReturnsValidPng),
    };
    console.log(`   [${spec.id}] real=${cdnStatus[spec.id].realSize} | fake=${fakeRes.status} (${fakeRes.buf.length}B ${fakeRes.ct}) | safeFallback=${cdnStatus[spec.id].safeForRuntimeFallback}`);
  }

  const csvText = await fsp.readFile(CSV_PATH, 'utf8');
  const players = parseRosterCsv(csvText, 2000);
  console.log(`\n2. Loaded ${players.length} players from data/fm26-top-players.csv`);

  // Enrich cross-links across duplicate players in CSV
  const eaByName = new Map();
  const fmByName = new Map();
  for (const p of players) {
    const ids = parseRawIds(p);
    if (ids.eaId && ids.normalizedName) eaByName.set(ids.normalizedName, ids.eaId);
    if (ids.fmUid && ids.normalizedName) fmByName.set(ids.normalizedName, ids.fmUid);
  }

  const enriched = players.map((p, index) => {
    const ids = parseRawIds(p);
    const fmUid = ids.fmUid || fmByName.get(ids.normalizedName) || '';
    const eaId = ids.eaId || (fmUid && FM_UID_TO_EA_ID[fmUid]) || eaByName.get(ids.normalizedName) || '';
    const primaryKey = fmUid || (eaId ? `fc-${eaId}` : `p-${index + 1}`);
    return { ...p, fmUid, eaId, normalizedName: ids.normalizedName, primaryKey };
  });

  // Select top stars for local caching: top N by rating + fan-favorite icons (Ronaldo, Messi, Gyokeres, Son, Modric, Lewandowski, Benzema)
  const mustHaveNames = new Set([
    'cristiano ronaldo',
    'lionel messi',
    'viktor gyokeres',
    'heung min son',
    'karim benzema',
    'paulo dybala',
    'xavi simons',
    'n golo kante',
  ]);
  const selectedForLocal = [];
  const seenKeys = new Set();
  for (const p of enriched) {
    if (selectedForLocal.length >= maxDownloads && !mustHaveNames.has(p.normalizedName)) continue;
    if (seenKeys.has(p.primaryKey)) continue;
    seenKeys.add(p.primaryKey);
    selectedForLocal.push(p);
  }

  console.log(`\n3. Downloading local transparent cutout PNGs for ${selectedForLocal.length} top stars into public/assets/faces/...`);
  const localFaces = {};
  let downloadedCount = 0;
  let cachedHitCount = 0;

  await runPool(selectedForLocal, 20, async (p) => {
    const filename = `${p.primaryKey}.png`;
    const destPath = path.join(FACES_DIR, filename);
    if (fs.existsSync(destPath)) {
      const existingBuf = await fsp.readFile(destPath);
      const png = inspectPngBuffer(existingBuf);
      if (png && png.hasAlpha && !placeholderHashes.has(png.sha256)) {
        localFaces[p.primaryKey] = `/assets/faces/${filename}`;
        cachedHitCount += 1;
        return;
      }
    }

    const downloadUrls = [];
    if (p.fmUid) {
      downloadUrls.push(`https://sortitoutsi.b-cdn.net/uploads/face/face_${p.fmUid}.png`);
    }
    if (p.eaId) {
      downloadUrls.push(
        `https://www.fifarosters.com/assets/players/fifa26/faces/${p.eaId}.png`,
        `https://cdn.futwiz.com/assets/img/fc26/faces/${p.eaId}.png`,
        `https://cdn.futbin.com/content/fifa25/img/players/${p.eaId}.png`,
        `https://www.fifarosters.com/assets/players/fifa25/faces/${p.eaId}.png`,
        `https://cdn.futwiz.com/assets/img/fc25/faces/${p.eaId}.png`,
      );
    }

    for (const url of downloadUrls) {
      const probe = await fetchImageProbe(url, 9000);
      if (probe.ok && probe.png && probe.png.hasAlpha && !placeholderHashes.has(probe.png.sha256)) {
        await fsp.writeFile(destPath, probe.buf);
        localFaces[p.primaryKey] = `/assets/faces/${filename}`;
        downloadedCount += 1;
        return;
      }
    }
  });

  console.log(`   Local faces ready: ${Object.keys(localFaces).length} (${downloadedCount} newly downloaded, ${cachedHitCount} already cached)`);

  // Also verify any FM-only players that do NOT have an eaId so we know exact Sortitoutsi availability!
  const fmOnlyPlayers = enriched.filter((p) => p.fmUid && !p.eaId && !localFaces[p.primaryKey]);
  console.log(`\n4. Verifying ${fmOnlyPlayers.length} remaining FM-UID-only players against Sortitoutsi CDN...`);
  const verifiedFmUids = new Set(Object.keys(localFaces).filter((k) => /^\d+$/.test(k)));
  await runPool(fmOnlyPlayers, 24, async (p) => {
    const url = `https://sortitoutsi.b-cdn.net/uploads/face/face_${p.fmUid}.png`;
    const probe = await fetchImageProbe(url, 7000);
    if (probe.ok && probe.png && probe.png.hasAlpha && !placeholderHashes.has(probe.png.sha256)) {
      verifiedFmUids.add(p.fmUid);
    }
  });
  console.log(`   Verified FM UIDs on Sortitoutsi: ${verifiedFmUids.size}`);

  // Determine runtime-safe CDN URL builders
  const safeFmCdns = CDN_SPECS.filter((s) => s.kind === 'fm' && cdnStatus[s.id]?.safeForRuntimeFallback);
  const safeEaCdns = CDN_SPECS.filter((s) => s.kind === 'ea' && cdnStatus[s.id]?.safeForRuntimeFallback);

  const byFmUid = {};
  const byEaId = {};
  const byName = {};
  let mappedPlayers = 0;

  for (const p of enriched) {
    const localUrl = localFaces[p.primaryKey] || (p.fmUid && localFaces[p.fmUid]) || (p.eaId && localFaces[`fc-${p.eaId}`]) || '';
    const urls = [];
    if (localUrl) urls.push(localUrl);
    if (p.fmUid && (verifiedFmUids.has(p.fmUid) || safeFmCdns.length > 0)) {
      for (const s of safeFmCdns) {
        const u = s.buildUrl(p.fmUid);
        if (!urls.includes(u)) urls.push(u);
      }
      // Even if Sortitoutsi returned a tiny GIF on fake IDs, verifiedFmUids are 100% confirmed PNGs!
      if (verifiedFmUids.has(p.fmUid)) {
        const u = `https://sortitoutsi.b-cdn.net/uploads/face/face_${p.fmUid}.png`;
        if (!urls.includes(u)) urls.push(u);
      }
    }
    if (p.eaId) {
      for (const s of safeEaCdns) {
        const u = s.buildUrl(p.eaId);
        if (!urls.includes(u)) urls.push(u);
      }
    }

    if (urls.length > 0) mappedPlayers += 1;

    const entry = {
      name: p.name,
      club: p.club,
      rating: p.rating,
      fmUid: p.fmUid,
      eaId: p.eaId,
      localUrl,
      primaryUrl: urls[0] || '',
      urls,
    };

    if (p.fmUid && !byFmUid[p.fmUid]) byFmUid[p.fmUid] = entry;
    if (p.eaId && !byEaId[p.eaId]) byEaId[p.eaId] = entry;
    if (p.normalizedName && (!byName[p.normalizedName] || p.rating > byName[p.normalizedName].rating)) {
      byName[p.normalizedName] = {
        fmUid: p.fmUid,
        eaId: p.eaId,
        localUrl,
        primaryUrl: urls[0] || '',
        rating: p.rating,
      };
    }
  }

  const mapPayload = {
    generatedAt: new Date().toISOString(),
    stats: {
      totalCsvPlayers: enriched.length,
      mappedPlayers,
      coveragePercent: Number(((mappedPlayers / enriched.length) * 100).toFixed(2)),
      localCachedCount: Object.keys(localFaces).length,
      verifiedFmUidsCount: verifiedFmUids.size,
      cdnProbe: cdnStatus,
    },
    localFaces,
    fmUidToEaId: FM_UID_TO_EA_ID,
    verifiedFmUids: [...verifiedFmUids].sort(),
    byFmUid,
    byEaId,
    byName,
  };

  await fsp.writeFile(MAP_JSON_PATH, JSON.stringify(mapPayload, null, 2), 'utf8');
  await fsp.writeFile(
    path.join(FACES_DIR, 'manifest.json'),
    JSON.stringify({ generatedAt: mapPayload.generatedAt, cachedKeys: Object.keys(localFaces).sort() }, null, 2),
    'utf8'
  );

  // Sync LOCAL_FACE_KEYS marker inside src/player-faces.mjs so local assets take instant priority
  if (fs.existsSync(PLAYER_FACES_MJS_PATH)) {
    const mjsSource = await fsp.readFile(PLAYER_FACES_MJS_PATH, 'utf8');
    const sortedKeys = Object.keys(localFaces).sort();
    const replacementBlock = `/* __LOCAL_FACE_KEYS_START__ */\nconst LOCAL_FACE_KEYS = new Set(${JSON.stringify(sortedKeys)});\n/* __LOCAL_FACE_KEYS_END__ */`;
    const updatedSource = mjsSource.replace(
      /\/\* __LOCAL_FACE_KEYS_START__ \*\/[\s\S]*?\/\* __LOCAL_FACE_KEYS_END__ \*\//,
      replacementBlock
    );
    if (updatedSource !== mjsSource) {
      await fsp.writeFile(PLAYER_FACES_MJS_PATH, updatedSource, 'utf8');
    }
  }

  console.log(`\n5. Saved data/player-faces-map.json & synced src/player-faces.mjs:`);
  console.log(`   Coverage: ${mappedPlayers}/${enriched.length} (${mapPayload.stats.coveragePercent}%)`);
  console.log(`   Local cached PNGs: ${mapPayload.stats.localCachedCount}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
