/**
 * Super League Cutout Player Faces Engine (`src/player-faces.mjs`)
 * Synchronous, browser-safe & Node-safe ESM portrait resolver + resilient DOM fallback controller.
 *
 * Verified HTTP-200 transparent PNG cutout sources:
 * - Local cached cutouts (`/assets/faces/<key>.png`) when present in `LOCAL_FACE_KEYS`
 * - Sortitoutsi Cut-Out Megapack CDN (`https://sortitoutsi.b-cdn.net/uploads/face/face_<fmUid>.png`, 250x250 RGBA/tRNS PNG)
 * - FifaRosters FC26/FC25 Cutout CDN (`https://www.fifarosters.com/assets/players/fifa26/faces/<eaId>.png`, transparent PNG)
 * - FUTWIZ FC26/FC25 Cutout CDN (`https://cdn.futwiz.com/assets/img/fc26/faces/<eaId>.png`, transparent PNG)
 * - FUTBIN Cutout CDN (`https://cdn.futbin.com/content/fifa25/img/players/<eaId>.png`, 512x512 tRNS PNG)
 * - WeFut Cutout CDN (`https://static.wefut.com/assets/images/fut25/playeravatars/<eaId>.png`, 512x512 RGBA PNG)
 */

/* __LOCAL_FACE_KEYS_START__ */
const LOCAL_FACE_KEYS = new Set([]);
/* __LOCAL_FACE_KEYS_END__ */

export const VERIFIED_FACE_CDNS = Object.freeze([
  'https://sortitoutsi.b-cdn.net/uploads/face',
  'https://www.fifarosters.com/assets/players/fifa26/faces',
  'https://cdn.futwiz.com/assets/img/fc26/faces',
  'https://cdn.futbin.com/content/fifa25/img/players',
  'https://www.fifarosters.com/assets/players/fifa25/faces',
  'https://cdn.futwiz.com/assets/img/fc25/faces',
  'https://static.wefut.com/assets/images/fut25/playeravatars',
]);

// Cross-reference between Football Manager UIDs and EA Sports FC IDs for world stars & newer FM26 UIDs
const FM_UID_TO_EA_ID = Object.freeze({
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
  '67216396': '226271',   // Fabián Ruiz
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
  '29192705': '240950',   // Pedro Gonçalves / Pote
  '83137935': '244778',   // Francisco Trincão
  '67220143': '230142',   // Mikel Oyarzábal
  '48032198': '236403',   // Evan N'Dicka
  '37076092': '254796',   // Noni Madueke
  '28124569': '262118',   // Tino Livramento
  '67172040': '215590',   // Ayoze Pérez
  '49047182': '250723',   // Manu Koné
  '18101745': '243580',   // Loïs Openda
  '48030711': '227236',   // André-Franck Zambo Anguissa
});

const EA_ID_TO_FM_UID = Object.freeze(
  Object.fromEntries(Object.entries(FM_UID_TO_EA_ID).map(([fm, ea]) => [ea, fm]))
);

// Prebuilt synchronous normalized-name -> [fmUid, eaId] dictionary for top stars & common aliases
// Enables instant lookup even when a caller passes `{ name: 'Kylian Mbappé' }` without `id` or `sourcePlayerId`.
const NAME_TO_IDS = Object.freeze({
  'kylian mbappe': ['85139014', '231747'],
  'mbappe': ['85139014', '231747'],
  'harry kane': ['28049320', '202126'],
  'ousmane dembele': ['85140178', '231443'],
  'masour dembele': ['85140178', '231443'],
  'erling haaland': ['29179241', '239085'],
  'haaland': ['29179241', '239085'],
  'declan rice': ['28106491', '234378'],
  'bukayo saka': ['28122642', '246669'],
  'mohamed salah': ['98028755', '209331'],
  'rodri': ['67217524', '231866'],
  'rodrigo hernandez': ['67217524', '231866'],
  'thibaut courtois': ['18026122', '192119'],
  'alisson': ['19058734', '212831'],
  'alisson becker': ['19058734', '212831'],
  'joshua kimmich': ['92039023', '212622'],
  'pedri': ['67293495', '251854'],
  'vini jr': ['19302146', '238794'],
  'vinicius junior': ['19302146', '238794'],
  'virgil van dijk': ['37024025', '203376'],
  'vitinha': ['83174762', '255253'],
  'achraf hakimi': ['67228634', '235212'],
  'bruno fernandes': ['43124203', '212198'],
  'federico valverde': ['78074594', '239053'],
  'jude bellingham': ['29232937', '252371'],
  'lamine yamal': ['2000256231', '277643'],
  'martin odegaard': ['53095137', '222665'],
  'raphinha': ['19242277', '233419'],
  'william saliba': ['49039004', '243715'],
  'cole palmer': ['28120042', '257534'],
  'khvicha kvaratskhelia': ['', '247635'],
  'michael olise': ['29221846', '247204'],
  'reece james': ['28108035', '238074'],
  'kevin de bruyne': ['18004457', '192985'],
  'lionel messi': ['7458500', '158023'],
  'alexander isak': ['93070286', '233731'],
  'carvajal': ['67139735', '204963'],
  'dani carvajal': ['67139735', '204963'],
  'fabian ruiz': ['67216396', '226271'],
  'fabian': ['67216396', '226271'],
  'florian wirtz': ['91193048', '256630'],
  'gabriel': ['19242094', '232580'],
  'gabriel magalhaes': ['19242094', '232580'],
  'gianluigi donnarumma': ['43252073', '230621'],
  'julian alvarez': ['14183207', '246191'],
  'lautaro martinez': ['14110660', '231478'],
  'phil foden': ['28108494', '237692'],
  'philip foden': ['28108494', '237692'],
  'bruno guimaraes': ['19297055', '247851'],
  'enzo fernandez': ['14229525', '247641'],
  'grimaldo': ['67153376', '210035'],
  'alejandro grimaldo': ['67153376', '210035'],
  'marc cucurella': ['', '239231'],
  'marcus thuram': ['48037335', '226045'],
  'mattia zaccagni': ['', '220502'],
  'moises caicedo': ['86078360', '256079'],
  'nuno mendes': ['83261910', '252145'],
  'oliver watkins': ['', '221697'],
  'ollie watkins': ['', '221697'],
  'riyad mahrez': ['', '204485'],
  'ruben dias': ['55070299', '239818'],
  'ruben neves': ['', '224293'],
  'sancet': ['67260204', '244675'],
  'oihan sancet': ['67260204', '244675'],
  'sandro tonali': ['43298481', '241096'],
  'vivian': ['67256618', '248550'],
  'dani vivian': ['67256618', '248550'],
  'xavier simons': ['67288555', '245367'],
  'xavi simons': ['67288555', '245367'],
  'aleix garcia': ['', '228813'],
  'artem dovbyk': ['', '242458'],
  'aurelien tchouameni': ['48042326', '241637'],
  'ayoze': ['67172040', '215590'],
  'ayoze perez': ['67172040', '215590'],
  'balde': ['67296654', '263578'],
  'alejandro balde': ['67296654', '263578'],
  'bernardo silva': ['55041632', '218667'],
  'david hancko': ['', '247103'],
  'dayot upamecano': ['16182894', '229558'],
  'dejan kulusevski': ['43295814', '247394'],
  'eberechi eze': ['29156522', '235794'],
  'ebere eze': ['29156522', '235794'],
  'eduardo camavinga': ['49056243', '248243'],
  'frenkie de jong': ['37047745', '228702'],
  'iago aspas': ['', '192629'],
  'ikoma openda': ['18101745', '243580'],
  'lois openda': ['18101745', '243580'],
  'jamal musiala': ['28124579', '256790'],
  'jan oblak': ['64016316', '200389'],
  'jeremy doku': ['18106083', '246420'],
  'julian brandt': ['', '212194'],
  'luis diaz': ['76049803', '241084'],
  'luka modric': ['653054', '177003'],
  'marc guehi': ['28108033', '241159'],
  'marquinhos': ['19163495', '207865'],
  'murillo': ['', '278016'],
  'palhinha': ['55070285', '229391'],
  'joao palhinha': ['55070285', '229391'],
  'pedro goncalves': ['29192705', '240950'],
  'pote': ['29192705', '240950'],
  'rodrygo': ['19306929', '243812'],
  'sadio mane': ['', '208722'],
  'scott mctominay': ['29125343', '237238'],
  'zubimendi': ['67246385', '248148'],
  'martin zubimendi': ['67246385', '248148'],
  'alessandro bastoni': ['43252460', '237383'],
  'bremer': ['19270493', '239580'],
  'dean huijsen': ['', '278349'],
  'federico dimarco': ['43143488', '226229'],
  'gregor kobel': ['98040383', '235073'],
  'hakan calhanoglu': ['92026209', '207758'],
  'joao neves': ['2000030130', '272834'],
  'john stones': ['28060397', '203574'],
  'kaoru mitoma': ['', '255565'],
  'mike maignan': ['85094520', '215698'],
  'nico williams': ['67276230', '256516'],
  'nicolo barella': ['43139595', '224232'],
  'omar marmoush': ['91205962', '253052'],
  'pedro porro': ['', '243576'],
  'robert lewandowski': ['719601', '188545'],
  'willian pacho': ['86075795', '255255'],
  'arda guler': ['', '264309'],
  'christian pulisic': ['92074020', '227796'],
  'dani olmo': ['24048100', '244260'],
  'david raya': ['29111433', '220901'],
  'diogo costa': ['83169226', '244577'],
  'ederson': ['55057659', '210257'],
  'granit xhaka': ['98003821', '199556'],
  'jules kounde': ['48036304', '241486'],
  'karim david adeyemi': ['', '251852'],
  'karim adeyemi': ['', '251852'],
  'nico schlotterbeck': ['92088306', '247819'],
  'rafael leao': ['83111483', '241721'],
  'rayan cherki': ['49056279', '251570'],
  'serhou guirassy': ['85111795', '215441'],
  'teun koopmeiners': ['', '240679'],
  'trent alexander arnold': ['28104124', '231281'],
  'unai simon': ['67200923', '230869'],
  'victor boniface': ['', '247679'],
  'victor osimhen': ['13158205', '232293'],
  'wesley fofana': ['49037900', '244467'],
  'ademola lookman': ['29141828', ''],
  'alex baena': ['67287665', ''],
  'alexis mac allister': ['14157184', ''],
  'alphonso davies': ['20041862', ''],
  'anthony gordon': ['28116386', ''],
  'antoine semenyo': ['29194724', ''],
  'benjamin sesko': ['', '260592'],
  'bradley barcola': ['49056282', ''],
  'casemiro': ['', '200145'],
  'denzel dumfries': ['37052843', ''],
  'desire doue': ['2000115202', '271421'],
  'dominik szoboszlai': ['16202373', ''],
  'eder militao': ['19273276', ''],
  'fermin': ['2000141742', '277179'],
  'ferran torres': ['89056845', ''],
  'ibrahima konate': ['48037822', ''],
  'jonathan tah': ['91119700', ''],
  'josko gvardiol': ['24060473', ''],
  'jurrien timber': ['37063644', ''],
  'kenan yildiz': ['2000138835', '270921'],
  'lucas paqueta': ['', '233927'],
  'mohammed kudus': ['', '245155'],
  'nicolas jackson': ['', '259197'],
  'pedro neto': ['', '238616'],
  'romelu lukaku': ['18007344', ''],
  'ryan gravenberch': ['37071197', ''],
  'tijjani reijnders': ['37071126', ''],
  'warren zaire emery': ['', '270673'],
  'youri tielemans': ['18077264', ''],
  'antonio rudiger': ['92023410', ''],
  'cristian romero': ['14130029', ''],
  'emiliano martinez': ['14020367', ''],
  'gabriel martinelli': ['19351309', ''],
  'hugo ekitike': ['49062667', ''],
  'kai havertz': ['91151081', ''],
  'marcus rashford': ['28100266', ''],
  'serge gnabry': ['28066083', ''],
  'antoine griezmann': ['67086656', ''],
  'cody gakpo': ['37062185', ''],
  'cristiano ronaldo': ['735216', '20801'],
  'estevao': ['', '76687'],
  'gabriel jesus': ['19220266', ''],
  'gavi': ['2000049413', '264240'],
  'jeremie frimpong': ['28113828', ''],
  'leroy sane': ['91138280', ''],
  'matthijs de ligt': ['37055843', ''],
  'micky van de ven': ['37084591', ''],
  'morgan rogers': ['28115996', ''],
  'noni madueke': ['37076092', '254796'],
  'chukwunonso madueke': ['37076092', '254796'],
  'riccardo calafiori': ['43424738', ''],
  'alejandro garnacho': ['', '268438'],
  'christopher nkunku': ['85140301', ''],
  'dusan vlahovic': ['62182055', ''],
  'federico chiesa': ['43161651', ''],
  'franco mastantuono': ['', '279173'],
  'goncalo ramos': ['83209468', ''],
  'heung min son': ['92020288', '200104'],
  'james maddison': ['28093567', ''],
  'jarrod bowen': ['29125842', ''],
  'jonathan david': ['18108540', ''],
  'kim min jae': ['89063073', ''],
  'kobbie mainoo': ['', '269136'],
  'leon goretzka': ['91104807', ''],
  'lisandro martinez': ['14167329', ''],
  'marc andre ter stegen': ['35017428', ''],
  'matheus cunha': ['19334410', ''],
  'milos kerkez': ['2000011147', '263621'],
  'nick woltemade': ['91187791', ''],
  'patrik schick': ['25042141', ''],
  'pau cubarsi': ['2000296497', '279427'],
  'savinho': ['2000011972', '269761'],
  'takefusa kubo': ['45104608', ''],
  'viktor gyokeres': ['93070271', '241651'],
  'aleksandar pavlovic': ['2000171034', '278238'],
  'angelo stiller': ['91184426', ''],
  'jack grealish': ['28067800', ''],
  'joao cancelo': ['55041623', ''],
  'karim benzema': ['8435089', '165153'],
  'kingsley coman': ['85104424', ''],
  'n golo kante': ['85081880', '215914'],
  'paulo dybala': ['14044150', '211110'],
  'ronald araujo': ['78085068', ''],
  'theo hernandez': ['67211695', ''],
  'darwin nunez': ['78090138', ''],
  'ilkay gundogan': ['91003875', ''],
  'randal kolo muani': ['48043873', ''],
});

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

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

function isSafePortraitUrl(rawUrl) {
  const url = String(rawUrl ?? '').trim();
  if (!url || /[\u0000-\u001f\u007f]/.test(url)) return false;
  if (/^https?:\/\//i.test(url)) return true;
  if (url.startsWith('/') && !url.startsWith('//')) return true;
  if (url.startsWith('./') || url.startsWith('../') || url.startsWith('assets/')) return true;
  return false;
}

/**
 * Extracts Football Manager UID, EA Sports FC ID, and normalized ASCII lowercase name from a player/card object.
 * @param {object} player
 * @returns {{ fmUid: string, eaId: string, normalizedName: string }}
 */
export function extractPlayerIds(player = {}) {
  if (!player || typeof player !== 'object') {
    const asName = typeof player === 'string' ? normalizePlayerName(player) : '';
    return { fmUid: '', eaId: '', normalizedName: asName };
  }

  let fmUid = '';
  let eaId = '';

  if (player.fmUid && /^\d{4,12}$/.test(String(player.fmUid).trim())) {
    fmUid = String(player.fmUid).trim();
  }
  const explicitEaId = player.eaId ?? player.fc27PlayerId;
  if (explicitEaId && /^\d{3,10}$/.test(String(explicitEaId).trim())) {
    eaId = String(explicitEaId).trim();
  }

  const isEaSourcedRecord = (
    /^(?:fc\d*|ea|sofifa|fut)[-_]/i.test(String(player.id ?? '').trim())
    || /\b(?:fc\s?2[4567]|ea\s+sports\s+fc|fifa)\b/i.test(String(player.ratingSource ?? ''))
  );

  const rawTokens = [
    player.id,
    player.playerId,
    player.cardPlayerId,
    player.sourcePlayerId,
    player.source_player_id,
  ];

  for (const raw of rawTokens) {
    const str = String(raw ?? '').trim();
    if (!str) continue;

    // Matches "fm26-fc-231443", "fc-231443", "fc27-239085", "ea-fc-231443"
    const fcMatch = str.match(/(?:^|[-_])fc\d*[-_](\d{3,10})$/i);
    if (fcMatch) {
      if (!eaId) eaId = fcMatch[1];
      continue;
    }

    // Matches "ea-231747", "sofifa-231747", "fut-231747"
    const eaAltMatch = str.match(/^(?:ea|sofifa|fut)[-_](\d{3,10})$/i);
    if (eaAltMatch) {
      if (!eaId) eaId = eaAltMatch[1];
      continue;
    }

    // Matches "fm26-85139014", "fm-85139014", "fm26-fm26-85139014"
    const fmPrefixed = str.match(/^(?:fm\d*[-_])+(\d{4,12})$/i);
    if (fmPrefixed) {
      if (!fmUid) fmUid = fmPrefixed[1];
      continue;
    }

    // Pure numeric source ID: EA FC ID when FC/EA-sourced, otherwise FM UID ("85139014", "2000256231")
    if (/^\d{3,12}$/.test(str)) {
      if (isEaSourcedRecord) {
        if (!eaId) eaId = str;
      } else if (/^\d{4,12}$/.test(str)) {
        if (!fmUid) fmUid = str;
      }
    }
  }

  const rawName = player.name ?? player.playerName ?? player.fullName ?? '';
  const normalizedName = normalizePlayerName(rawName);

  return { fmUid, eaId, normalizedName };
}

/**
 * Returns ordered array of verified transparent cutout portrait URLs for a player.
 * Returns `[]` for generated regens/wonderkids without known IDs or explicit URLs.
 * @param {object} player
 * @returns {string[]}
 */
export function getPlayerFaceCandidates(player = {}) {
  if (!player || (typeof player !== 'object' && typeof player !== 'string')) {
    return [];
  }

  const obj = typeof player === 'string' ? { name: player } : player;
  const { fmUid: rawFmUid, eaId: rawEaId, normalizedName } = extractPlayerIds(obj);

  const nameHit = normalizedName ? NAME_TO_IDS[normalizedName] : null;
  const fmUid = rawFmUid || (rawEaId && EA_ID_TO_FM_UID[rawEaId]) || (nameHit && nameHit[0]) || '';
  const eaId = rawEaId || (fmUid && FM_UID_TO_EA_ID[fmUid]) || (nameHit && nameHit[1]) || '';

  const urls = [];
  const pushUrl = (candidate) => {
    const trimmed = String(candidate ?? '').trim();
    if (isSafePortraitUrl(trimmed) && !urls.includes(trimmed)) {
      urls.push(trimmed);
    }
  };

  // 1. Explicit faceUrl / avatarUrl override on player object
  pushUrl(obj.faceUrl);
  pushUrl(obj.avatarUrl);
  pushUrl(obj.cutoutUrl);
  pushUrl(obj.portraitUrl);

  // 2. Local cached cutout PNG/WebP in /assets/faces/ if present in bundled manifest
  if (fmUid && LOCAL_FACE_KEYS.has(fmUid)) {
    pushUrl(`/assets/faces/${fmUid}.png`);
  }
  if (eaId && LOCAL_FACE_KEYS.has(`fc-${eaId}`)) {
    pushUrl(`/assets/faces/fc-${eaId}.png`);
  }
  if (fmUid && LOCAL_FACE_KEYS.has(`${fmUid}.webp`)) {
    pushUrl(`/assets/faces/${fmUid}.webp`);
  }
  if (eaId && LOCAL_FACE_KEYS.has(`fc-${eaId}.webp`)) {
    pushUrl(`/assets/faces/fc-${eaId}.webp`);
  }

  // 3. Sortitoutsi Cut-Out Facepack CDN by FM UID (verified 250x250 transparent PNG)
  if (fmUid) {
    pushUrl(`https://sortitoutsi.b-cdn.net/uploads/face/face_${fmUid}.png`);
  }

  // 4. Multi-CDN EA Sports FC Cutout PNGs (verified HTTP 200 transparent PNGs without hotlink 403)
  if (eaId) {
    pushUrl(`https://www.fifarosters.com/assets/players/fifa26/faces/${eaId}.png`);
    pushUrl(`https://cdn.futwiz.com/assets/img/fc26/faces/${eaId}.png`);
    pushUrl(`https://cdn.futbin.com/content/fifa25/img/players/${eaId}.png`);
    pushUrl(`https://www.fifarosters.com/assets/players/fifa25/faces/${eaId}.png`);
    pushUrl(`https://cdn.futwiz.com/assets/img/fc25/faces/${eaId}.png`);
    pushUrl(`https://static.wefut.com/assets/images/fut25/playeravatars/${eaId}.png`);
  }

  return urls;
}

/**
 * Returns primary cutout portrait URL or empty string if none exists.
 * @param {object} player
 * @returns {string}
 */
export function getPlayerFaceUrl(player = {}) {
  return getPlayerFaceCandidates(player)[0] || '';
}

function renderFallbackBustSvg() {
  // Zero static `id` attributes inside SVG so 100+ portraits on one page never collide!
  return `<svg viewBox="0 0 120 120" class="sl-player-portrait-svg" focusable="false" aria-hidden="true"><circle cx="60" cy="39" r="19" fill="#10275c" stroke="#60a5fa" stroke-opacity="0.55" stroke-width="2"/><path d="M47 33 C49 23, 71 23, 73 33 C70 29, 50 29, 47 33 Z" fill="#e8ff00" fill-opacity="0.78"/><path d="M53 56 L67 56 L69 66 L51 66 Z" fill="#0d214f"/><path d="M20 114 C22 83, 38 67, 60 67 C82 67, 98 83, 100 114 Z" fill="#0b2252" stroke="#e8ff00" stroke-opacity="0.72" stroke-width="2"/><path d="M45 68 L60 84 L75 68" fill="none" stroke="#e8ff00" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M34 92 L46 84 M86 92 L74 84" stroke="#93c5fd" stroke-opacity="0.4" stroke-width="1.8" stroke-linecap="round"/></svg>`;
}

/**
 * Renders an XSS-safe cutout player portrait HTML element with multi-CDN fallback queue + athletic SVG bust fallback.
 * @param {object} player
 * @param {{ className?: string, size?: number, alt?: string }} options
 * @returns {string}
 */
export function renderPlayerPortrait(player = {}, { className = '', size = 96, alt = '' } = {}) {
  const candidates = getPlayerFaceCandidates(player);
  const resolvedSize = Number(size) > 0 ? Number(size) : 96;
  const extraClass = String(className ?? '').trim();
  const stateClass = candidates.length === 0 ? ' is-fallback' : '';
  const fullClass = `sl-player-portrait${stateClass}${extraClass ? ` ${escapeHtml(extraClass)}` : ''}`;
  const resolvedAlt = escapeHtml(alt || player?.name || 'Spieler');

  const imgHtml = candidates.length > 0
    ? `<img class="sl-player-portrait-img" src="${escapeHtml(candidates[0])}" data-face-fallbacks="${escapeHtml(JSON.stringify(candidates.slice(1)))}" alt="${resolvedAlt}" loading="lazy" decoding="async" draggable="false">`
    : '';

  return `<span class="${fullClass}" style="--portrait-size:${resolvedSize}px" data-player-portrait="1">${imgHtml}<span class="sl-player-portrait-fallback" aria-hidden="true">${renderFallbackBustSvg()}</span></span>`;
}

const wiredRoots = new WeakSet();

function hasPortraitImgClass(el) {
  if (!el || typeof el !== 'object') return false;
  if (el.classList && typeof el.classList.contains === 'function') {
    return el.classList.contains('sl-player-portrait-img');
  }
  const cls = String(el.className ?? '');
  return cls.split(/\s+/).includes('sl-player-portrait-img');
}

function findPortraitWrapper(img) {
  if (!img) return null;
  if (typeof img.closest === 'function') {
    return img.closest('.sl-player-portrait');
  }
  let cur = img.parentElement || img.parentNode || null;
  while (cur) {
    if (cur.classList?.contains?.('sl-player-portrait') || String(cur.className ?? '').split(/\s+/).includes('sl-player-portrait')) {
      return cur;
    }
    cur = cur.parentElement || cur.parentNode || null;
  }
  return null;
}

function addClassCompat(el, cls) {
  if (!el) return;
  if (el.classList?.add) {
    el.classList.add(cls);
  } else {
    const parts = new Set(String(el.className ?? '').split(/\s+/).filter(Boolean));
    parts.add(cls);
    el.className = [...parts].join(' ');
  }
}

function removeClassCompat(el, cls) {
  if (!el) return;
  if (el.classList?.remove) {
    el.classList.remove(cls);
  } else {
    const parts = String(el.className ?? '').split(/\s+/).filter((c) => c && c !== cls);
    el.className = parts.join(' ');
  }
}

function getAttrCompat(el, name) {
  if (typeof el?.getAttribute === 'function') return el.getAttribute(name);
  if (name === 'data-face-fallbacks') return el?.dataset?.faceFallbacks ?? null;
  return null;
}

function setAttrCompat(el, name, value) {
  if (typeof el?.setAttribute === 'function') {
    el.setAttribute(name, value);
  } else if (el?.dataset && name === 'data-face-fallbacks') {
    el.dataset.faceFallbacks = value;
  }
}

function advancePortraitFallback(img) {
  if (!img) return;
  let fallbacks = [];
  try {
    const raw = getAttrCompat(img, 'data-face-fallbacks');
    const parsed = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) fallbacks = parsed;
  } catch {
    fallbacks = [];
  }

  while (fallbacks.length > 0) {
    const nextUrl = String(fallbacks.shift() ?? '').trim();
    if (isSafePortraitUrl(nextUrl) && nextUrl !== img.src) {
      setAttrCompat(img, 'data-face-fallbacks', JSON.stringify(fallbacks));
      img.src = nextUrl;
      return;
    }
  }

  setAttrCompat(img, 'data-face-fallbacks', '[]');
  setAttrCompat(img, 'data-face-exhausted', '1');
  if (img.style) img.style.display = 'none';
  img.hidden = true;
  const wrapper = findPortraitWrapper(img);
  if (wrapper) {
    removeClassCompat(wrapper, 'is-loaded');
    addClassCompat(wrapper, 'is-fallback');
  }
}

function markPortraitLoaded(img) {
  // Reject 1x1 / tiny tracking pixel GIFs (e.g. missing UID placeholder pixels) and advance to next real cutout CDN
  if (typeof img.naturalWidth === 'number' && img.naturalWidth > 0 && (img.naturalWidth < 16 || img.naturalHeight < 16)) {
    advancePortraitFallback(img);
    return;
  }
  if (img.style && img.style.display === 'none') img.style.display = '';
  img.hidden = false;
  const wrapper = findPortraitWrapper(img);
  if (wrapper) {
    removeClassCompat(wrapper, 'is-fallback');
    addClassCompat(wrapper, 'is-loaded');
  }
}

/**
 * Idempotent capturing listener for `<img class="sl-player-portrait-img">` load/error fallback progression.
 * Safe no-op when `document` is undefined (e.g. in Node.js server/unit tests).
 * @param {Document | HTMLElement | null} root
 * @returns {boolean}
 */
export function wirePlayerFaceFallbacks(root = typeof document !== 'undefined' ? document : null) {
  if (!root || (typeof root !== 'object' && typeof root !== 'function') || typeof root.addEventListener !== 'function') {
    return false;
  }

  if (!wiredRoots.has(root)) {
    wiredRoots.add(root);

    root.addEventListener(
      'error',
      (event) => {
        const target = event?.target;
        if (hasPortraitImgClass(target)) {
          advancePortraitFallback(target);
        }
      },
      true
    );

    root.addEventListener(
      'load',
      (event) => {
        const target = event?.target;
        if (hasPortraitImgClass(target)) {
          markPortraitLoaded(target);
        }
      },
      true
    );
  }

  // Sweep any already-rendered images that completed before wiring
  if (typeof root.querySelectorAll === 'function') {
    const imgs = root.querySelectorAll('img.sl-player-portrait-img');
    for (const img of imgs) {
      if (img.complete) {
        if (img.naturalWidth === 0) {
          advancePortraitFallback(img);
        } else {
          markPortraitLoaded(img);
        }
      }
    }
  }

  return true;
}
