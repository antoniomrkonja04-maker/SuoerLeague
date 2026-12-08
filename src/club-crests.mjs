/**
 * Super League Authentic Club Crests Engine (`src/club-crests.mjs`)
 * 100% Browser + Node ESM safe (zero `node:*` imports, zero emojis).
 *
 * Covers all 70 clubs across Tier 1 (30), Tier 2 (20), and Tier 3 (20):
 * 1. Custom user-uploaded crest (`league.customCrests[team.id]` or `team.customCrestUrl`)
 * 2. Verified multi-CDN transparent PNG club badges (ESPN + TheSportsDB)
 * 3. Bespoke club-colored heraldic SVG shield fallback (zero broken image icons ever!)
 */

export const MAX_CREST_DATA_URL_LENGTH = 140_000;

const ALLOWED_DATA_IMAGE_RE = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=\s]+)$/i;
const FORBIDDEN_PAYLOAD_RE = /<\s*script|javascript\s*:|vbscript\s*:|data\s*:\s*text\/html|on(?:error|load|click|mouseover)\s*=|<\s*svg|<\s*iframe/i;

function buildEntry(id, name, aliases, tier, country, code, primary, secondary, accent, pattern, espnId, secondaryCdn = '') {
  const crestUrls = [
    `https://a.espncdn.com/i/teamlogos/soccer/500/${espnId}.png`,
  ];
  if (secondaryCdn) crestUrls.push(secondaryCdn);
  crestUrls.push(`https://a.espncdn.com/i/teamlogos/soccer/500-dark/${espnId}.png`);
  return Object.freeze({
    id,
    name,
    aliases: Object.freeze(aliases),
    tier,
    country,
    code,
    primary,
    secondary,
    accent,
    pattern,
    espnId: String(espnId),
    crestUrls: Object.freeze(crestUrls),
  });
}

// Canonical 70-club crest map synchronized with `data/club-crests-map.json`
export const CLUB_CREST_MAP = Object.freeze({
  // Tier 1 (30 European Super League clubs — src/teams.mjs)
  'club-1': buildEntry('club-1', 'Manchester City', ['Man City', 'MCFC'], 1, 'eng', 'MCI', '#6CABDD', '#1C2C5B', '#FFC659', 'solid', '382'),
  'club-2': buildEntry('club-2', 'Arsenal', ['Arsenal FC', 'FC Arsenal'], 1, 'eng', 'ARS', '#EF0107', '#063672', '#9C824A', 'halves', '359', 'https://r2.thesportsdb.com/images/media/team/badge/uyhbfe1612467038.png'),
  'club-3': buildEntry('club-3', 'Liverpool', ['Liverpool FC', 'FC Liverpool'], 1, 'eng', 'LIV', '#C8102E', '#00B2A9', '#F6EB61', 'solid', '364'),
  'club-4': buildEntry('club-4', 'Chelsea', ['Chelsea FC', 'FC Chelsea'], 1, 'eng', 'CHE', '#034694', '#FFFFFF', '#DBA111', 'solid', '363', 'https://r2.thesportsdb.com/images/media/team/badge/pbf4ul1782638263.png'),
  'club-5': buildEntry('club-5', 'Manchester United', ['Man United', 'Man Utd', 'MUFC'], 1, 'eng', 'MUN', '#DA291C', '#FBE122', '#111827', 'halves', '360'),
  'club-6': buildEntry('club-6', 'Tottenham Hotspur', ['Tottenham', 'Spurs'], 1, 'eng', 'TOT', '#132257', '#FFFFFF', '#94A3B8', 'halves', '367'),
  'club-7': buildEntry('club-7', 'Real Madrid', ['Real Madrid CF'], 1, 'esp', 'RMA', '#F8FAFC', '#1D428A', '#FEBE10', 'sash', '86'),
  'club-8': buildEntry('club-8', 'FC Barcelona', ['Barcelona', 'Barca'], 1, 'esp', 'FCB', '#A50044', '#004D98', '#EDBB00', 'stripes', '83', 'https://r2.thesportsdb.com/images/media/team/badge/wq9sir1639406443.png'),
  'club-9': buildEntry('club-9', 'Atlético Madrid', ['Atletico Madrid', 'Atletico de Madrid'], 1, 'esp', 'ATM', '#CB3524', '#FFFFFF', '#272E61', 'stripes', '1068', 'https://r2.thesportsdb.com/images/media/team/badge/0ulh3q1719984315.png'),
  'club-10': buildEntry('club-10', 'Athletic Club', ['Athletic Bilbao'], 1, 'esp', 'ATH', '#EE2523', '#FFFFFF', '#111827', 'stripes', '93', 'https://r2.thesportsdb.com/images/media/team/badge/68w7fe1639408210.png'),
  'club-11': buildEntry('club-11', 'Real Sociedad', ['La Real'], 1, 'esp', 'RSO', '#0067B1', '#FFFFFF', '#F59E0B', 'stripes', '89'),
  'club-12': buildEntry('club-12', 'Villarreal CF', ['Villarreal'], 1, 'esp', 'VIL', '#FFE667', '#005187', '#EF4444', 'solid', '102'),
  'club-13': buildEntry('club-13', 'Inter Mailand', ['Inter Milan', 'Internazionale', 'FC Internazionale'], 1, 'ita', 'INT', '#010E80', '#0A0A0A', '#C9A227', 'stripes', '110', 'https://r2.thesportsdb.com/images/media/team/badge/ryhu6d1617113103.png'),
  'club-14': buildEntry('club-14', 'AC Mailand', ['AC Milan', 'Milan'], 1, 'ita', 'ACM', '#FB090B', '#111111', '#D4AF37', 'stripes', '103', 'https://r2.thesportsdb.com/images/media/team/badge/wvspur1448806617.png'),
  'club-15': buildEntry('club-15', 'Juventus Turin', ['Juventus', 'Juve'], 1, 'ita', 'JUV', '#111111', '#FFFFFF', '#D4AF37', 'stripes', '111', 'https://r2.thesportsdb.com/images/media/team/badge/uxf0gr1742983727.png'),
  'club-16': buildEntry('club-16', 'SSC Neapel', ['SSC Napoli', 'Napoli'], 1, 'ita', 'NAP', '#12A0D7', '#003C82', '#FFFFFF', 'solid', '114'),
  'club-17': buildEntry('club-17', 'AS Rom', ['AS Roma', 'Roma'], 1, 'ita', 'ASR', '#8E1F2F', '#F0BC42', '#FFFFFF', 'halves', '104'),
  'club-18': buildEntry('club-18', 'Atalanta Bergamo', ['Atalanta', 'Atalanta BC'], 1, 'ita', 'ATA', '#1E71B8', '#0B0F19', '#FFFFFF', 'stripes', '105', 'https://r2.thesportsdb.com/images/media/team/badge/qix5ku1780561327.png'),
  'club-19': buildEntry('club-19', 'Bayern München', ['FC Bayern', 'FC Bayern München', 'Bayern Munich', 'Bayern'], 1, 'ger', 'BAY', '#DC052D', '#0066B2', '#FFFFFF', 'chevron', '132', 'https://r2.thesportsdb.com/images/media/team/badge/01ogkh1716960412.png'),
  'club-20': buildEntry('club-20', 'Borussia Dortmund', ['BVB', 'BVB 09', 'Dortmund'], 1, 'ger', 'BVB', '#FDE100', '#111111', '#FFFFFF', 'halves', '124', 'https://r2.thesportsdb.com/images/media/team/badge/tqo8ge1716960353.png'),
  'club-21': buildEntry('club-21', 'Bayer 04 Leverkusen', ['Bayer Leverkusen', 'Leverkusen'], 1, 'ger', 'B04', '#E32221', '#111111', '#FACC15', 'sash', '131', 'https://r2.thesportsdb.com/images/media/team/badge/3x9k851726760113.png'),
  'club-22': buildEntry('club-22', 'RB Leipzig', ['Leipzig'], 1, 'ger', 'RBL', '#DD0741', '#FFFFFF', '#001F47', 'chevron', '11420'),
  'club-23': buildEntry('club-23', 'VfB Stuttgart', ['Stuttgart'], 1, 'ger', 'VFB', '#FFFFFF', '#E32219', '#FACC15', 'hoops', '134'),
  'club-24': buildEntry('club-24', 'Eintracht Frankfurt', ['Frankfurt', 'SGE'], 1, 'ger', 'SGE', '#E1000F', '#111111', '#FFFFFF', 'stripes', '125', 'https://r2.thesportsdb.com/images/media/team/badge/rurwpy1473453269.png'),
  'club-25': buildEntry('club-25', 'Paris Saint-Germain', ['PSG', 'Paris SG'], 1, 'fra', 'PSG', '#004170', '#DA291C', '#FFFFFF', 'stripes', '160'),
  'club-26': buildEntry('club-26', 'Olympique Marseille', ['Marseille', 'OM'], 1, 'fra', 'OM', '#2FAEE0', '#FFFFFF', '#D4AF37', 'solid', '176', 'https://r2.thesportsdb.com/images/media/team/badge/c6bazh1779212287.png'),
  'club-27': buildEntry('club-27', 'AS Monaco', ['Monaco'], 1, 'fra', 'ASM', '#E51B22', '#FFFFFF', '#D4AF37', 'sash', '174'),
  'club-28': buildEntry('club-28', 'LOSC Lille', ['Lille', 'Lille OSC'], 1, 'fra', 'LIL', '#E01E13', '#14264C', '#FFFFFF', 'chevron', '166', 'https://r2.thesportsdb.com/images/media/team/badge/2giize1534005340.png'),
  'club-29': buildEntry('club-29', 'Olympique Lyonnais', ['Lyon', 'Olympique Lyon', 'OL'], 1, 'fra', 'OL', '#14387F', '#DA001A', '#D4AF37', 'chevron', '167', 'https://r2.thesportsdb.com/images/media/team/badge/blk9771656932845.png'),
  'club-30': buildEntry('club-30', 'OGC Nizza', ['OGC Nice', 'Nice'], 1, 'fra', 'OGC', '#CC0000', '#111111', '#D4AF37', 'stripes', '2502'),

  // Tier 2 (20 Championship clubs — src/tiers-core.mjs)
  't2-club-1': buildEntry('t2-club-1', 'Aston Villa', ['Aston Villa FC'], 2, 'eng', 'AVL', '#670E36', '#95BFE5', '#FEE505', 'halves', '362', 'https://r2.thesportsdb.com/images/media/team/badge/uwzw561787679026.png'),
  't2-club-2': buildEntry('t2-club-2', 'Newcastle United', ['Newcastle'], 2, 'eng', 'NEW', '#111111', '#FFFFFF', '#41B6E6', 'stripes', '361'),
  't2-club-3': buildEntry('t2-club-3', 'Brighton & Hove Albion', ['Brighton', 'Brighton and Hove Albion'], 2, 'eng', 'BHA', '#0057B8', '#FFFFFF', '#FFCD00', 'stripes', '331'),
  't2-club-4': buildEntry('t2-club-4', 'West Ham United', ['West Ham'], 2, 'eng', 'WHU', '#7A263A', '#1BB1E7', '#F3D459', 'chevron', '371'),
  't2-club-5': buildEntry('t2-club-5', 'Real Betis', ['Real Betis Balompie', 'Betis'], 2, 'esp', 'BET', '#0BB363', '#FFFFFF', '#D4AF37', 'stripes', '244'),
  't2-club-6': buildEntry('t2-club-6', 'Sevilla FC', ['Sevilla', 'FC Sevilla'], 2, 'esp', 'SEV', '#D40026', '#FFFFFF', '#D4AF37', 'halves', '243'),
  't2-club-7': buildEntry('t2-club-7', 'FC Valencia', ['Valencia', 'Valencia CF'], 2, 'esp', 'VAL', '#EE7600', '#111111', '#FFFFFF', 'chevron', '94'),
  't2-club-8': buildEntry('t2-club-8', 'Girona FC', ['Girona'], 2, 'esp', 'GIR', '#CD2534', '#FFFFFF', '#1D4ED8', 'stripes', '9812'),
  't2-club-9': buildEntry('t2-club-9', 'Lazio Rom', ['Lazio', 'SS Lazio'], 2, 'ita', 'LAZ', '#87D8F7', '#FFFFFF', '#1E3A8A', 'solid', '112'),
  't2-club-10': buildEntry('t2-club-10', 'AC Florenz', ['Fiorentina', 'ACF Fiorentina'], 2, 'ita', 'FIO', '#482E92', '#FFFFFF', '#DC2626', 'chevron', '109', 'https://r2.thesportsdb.com/images/media/team/badge/hc8nhu1656098030.png'),
  't2-club-11': buildEntry('t2-club-11', 'FC Bologna', ['Bologna', 'Bologna FC'], 2, 'ita', 'BOL', '#1A2F48', '#A21C26', '#FFFFFF', 'stripes', '107', 'https://r2.thesportsdb.com/images/media/team/badge/2qi1u31655592366.png'),
  't2-club-12': buildEntry('t2-club-12', 'SC Freiburg', ['Freiburg'], 2, 'ger', 'SCF', '#E30613', '#111111', '#FFFFFF', 'halves', '126', 'https://r2.thesportsdb.com/images/media/team/badge/urwtup1473453288.png'),
  't2-club-13': buildEntry('t2-club-13', 'VfL Wolfsburg', ['Wolfsburg'], 2, 'ger', 'WOB', '#65B32E', '#FFFFFF', '#14532D', 'solid', '138'),
  't2-club-14': buildEntry('t2-club-14', 'TSG Hoffenheim', ['Hoffenheim', 'TSG 1899 Hoffenheim'], 2, 'ger', 'TSG', '#1961B5', '#FFFFFF', '#38BDF8', 'halves', '7911', 'https://r2.thesportsdb.com/images/media/team/badge/9hwvb21621593919.png'),
  't2-club-15': buildEntry('t2-club-15', 'Borussia Mönchengladbach', ['Gladbach', 'Borussia Monchengladbach', 'BMG'], 2, 'ger', 'BMG', '#111111', '#FFFFFF', '#10B981', 'chevron', '268', 'https://r2.thesportsdb.com/images/media/team/badge/sysurw1473453380.png'),
  't2-club-16': buildEntry('t2-club-16', 'Stade Rennes', ['Stade Rennais', 'Rennes'], 2, 'fra', 'REN', '#D91E2A', '#111111', '#FFFFFF', 'halves', '169'),
  't2-club-17': buildEntry('t2-club-17', 'RC Lens', ['Lens'], 2, 'fra', 'RCL', '#EC1C24', '#FFF200', '#111111', 'stripes', '175', 'https://r2.thesportsdb.com/images/media/team/badge/3pxoum1598797195.png'),
  't2-club-18': buildEntry('t2-club-18', 'Benfica Lissabon', ['Benfica', 'SL Benfica'], 2, 'por', 'SLB', '#E83030', '#FFFFFF', '#FACC15', 'solid', '1929', 'https://r2.thesportsdb.com/images/media/team/badge/s5kxf01794325225.png'),
  't2-club-19': buildEntry('t2-club-19', 'FC Porto', ['Porto'], 2, 'por', 'FCP', '#00428C', '#FFFFFF', '#FACC15', 'stripes', '437'),
  't2-club-20': buildEntry('t2-club-20', 'Ajax Amsterdam', ['Ajax', 'AFC Ajax'], 2, 'ned', 'AJA', '#D2122E', '#FFFFFF', '#111827', 'stripes', '139', 'https://r2.thesportsdb.com/images/media/team/badge/zg9tii1755495289.png'),

  // Tier 3 (20 League One clubs — src/tiers-core.mjs)
  't3-club-1': buildEntry('t3-club-1', 'Crystal Palace', ['Crystal Palace FC'], 3, 'eng', 'CRY', '#1B458F', '#C4122E', '#A7A5A6', 'stripes', '384', 'https://r2.thesportsdb.com/images/media/team/badge/ia6i3m1656014992.png'),
  't3-club-2': buildEntry('t3-club-2', 'Fulham FC', ['Fulham'], 3, 'eng', 'FUL', '#111111', '#FFFFFF', '#CC0000', 'halves', '370', 'https://r2.thesportsdb.com/images/media/team/badge/xwwvyt1448811086.png'),
  't3-club-3': buildEntry('t3-club-3', 'Brentford FC', ['Brentford'], 3, 'eng', 'BRE', '#E30613', '#FFFFFF', '#FBBF24', 'stripes', '337', 'https://r2.thesportsdb.com/images/media/team/badge/grv1aw1546453779.png'),
  't3-club-4': buildEntry('t3-club-4', 'Nottingham Forest', ['Forest'], 3, 'eng', 'NFO', '#DD0000', '#FFFFFF', '#FACC15', 'solid', '393'),
  't3-club-5': buildEntry('t3-club-5', 'Celta Vigo', ['RC Celta', 'Celta de Vigo'], 3, 'esp', 'CEL', '#8AC3EE', '#FFFFFF', '#C8102E', 'solid', '85', 'https://r2.thesportsdb.com/images/media/team/badge/xfjtku1690436219.png'),
  't3-club-6': buildEntry('t3-club-6', 'CA Osasuna', ['Osasuna'], 3, 'esp', 'OSA', '#D91A21', '#0A346F', '#FACC15', 'halves', '97'),
  't3-club-7': buildEntry('t3-club-7', 'RCD Mallorca', ['Mallorca'], 3, 'esp', 'MLL', '#E20613', '#111111', '#FACC15', 'halves', '84'),
  't3-club-8': buildEntry('t3-club-8', 'FC Turin', ['Torino', 'Torino FC'], 3, 'ita', 'TOR', '#8A1E03', '#FFFFFF', '#D4AF37', 'solid', '239'),
  't3-club-9': buildEntry('t3-club-9', 'Udinese Calcio', ['Udinese'], 3, 'ita', 'UDI', '#111111', '#FFFFFF', '#D4AF37', 'stripes', '118'),
  't3-club-10': buildEntry('t3-club-10', 'CFC Genua', ['Genoa', 'Genoa CFC'], 3, 'ita', 'GEN', '#AD1919', '#002B5C', '#FACC15', 'halves', '3263', 'https://r2.thesportsdb.com/images/media/team/badge/52s8dn1655553600.png'),
  't3-club-11': buildEntry('t3-club-11', '1. FSV Mainz 05', ['Mainz', 'Mainz 05', 'FSV Mainz'], 3, 'ger', 'M05', '#C3141E', '#FFFFFF', '#FACC15', 'solid', '2950'),
  't3-club-12': buildEntry('t3-club-12', 'SV Werder Bremen', ['Werder Bremen', 'Werder'], 3, 'ger', 'SVW', '#1D9053', '#FFFFFF', '#14532D', 'chevron', '137'),
  't3-club-13': buildEntry('t3-club-13', '1. FC Union Berlin', ['Union Berlin'], 3, 'ger', 'FCU', '#EB1923', '#FFFFFF', '#FACC15', 'hoops', '598'),
  't3-club-14': buildEntry('t3-club-14', 'FC Augsburg', ['Augsburg'], 3, 'ger', 'FCA', '#BA3733', '#007A3D', '#FFFFFF', 'chevron', '3841', 'https://r2.thesportsdb.com/images/media/team/badge/xqyyvq1473453233.png'),
  't3-club-15': buildEntry('t3-club-15', 'RC Straßburg', ['RC Strasbourg', 'Strasbourg'], 3, 'fra', 'RCS', '#009FE3', '#FFFFFF', '#1E3A8A', 'sash', '180'),
  't3-club-16': buildEntry('t3-club-16', 'FC Toulouse', ['Toulouse', 'Toulouse FC'], 3, 'fra', 'TFC', '#6C3194', '#FFFFFF', '#FACC15', 'stripes', '179'),
  't3-club-17': buildEntry('t3-club-17', 'Sporting Lissabon', ['Sporting CP', 'Sporting Clube de Portugal'], 3, 'por', 'SCP', '#008057', '#FFFFFF', '#FACC15', 'hoops', '2250'),
  't3-club-18': buildEntry('t3-club-18', 'PSV Eindhoven', ['PSV'], 3, 'ned', 'PSV', '#ED1C24', '#FFFFFF', '#111111', 'stripes', '148'),
  't3-club-19': buildEntry('t3-club-19', 'Feyenoord Rotterdam', ['Feyenoord'], 3, 'ned', 'FEY', '#EE1C25', '#111111', '#D4AF37', 'halves', '142', 'https://r2.thesportsdb.com/images/media/team/badge/uturtx1473534803.png'),
  't3-club-20': buildEntry('t3-club-20', 'Celtic Glasgow', ['Celtic', 'Celtic FC'], 3, 'sco', 'CLT', '#018749', '#FFFFFF', '#FACC15', 'hoops', '256', 'https://r2.thesportsdb.com/images/media/team/badge/3uv1641758780002.png'),
});

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function normalizeClubName(name = '') {
  return String(name ?? '')
    .replace(/ß/g, 'ss')
    .replace(/[äÄ]/g, 'a')
    .replace(/[öÖ]/g, 'o')
    .replace(/[üÜ]/g, 'u')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// Synchronous normalized-name / alias index -> canonical club ID
const CLUB_NAME_TO_ID = (() => {
  const index = Object.create(null);
  for (const entry of Object.values(CLUB_CREST_MAP)) {
    const primaryKey = normalizeClubName(entry.name);
    if (primaryKey) index[primaryKey] = entry.id;
    for (const alias of entry.aliases || []) {
      const aliasKey = normalizeClubName(alias);
      if (aliasKey && !index[aliasKey]) index[aliasKey] = entry.id;
    }
  }
  return Object.freeze(index);
})();

function hashString(input = '') {
  let hash = 2166136261;
  const str = String(input ?? '');
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

const FALLBACK_PALETTES = Object.freeze([
  ['#1D4ED8', '#0F172A', '#E8FF00', 'chevron'],
  ['#DC2626', '#111827', '#FACC15', 'stripes'],
  ['#059669', '#F8FAFC', '#FDE047', 'hoops'],
  ['#7C3AED', '#0F172A', '#38BDF8', 'sash'],
  ['#EA580C', '#18181B', '#FFFFFF', 'halves'],
  ['#0284C7', '#082F49', '#FACC15', 'solid'],
]);

function deriveMonogram(team) {
  if (team?.code && /^[A-Za-z0-9]{2,4}$/.test(String(team.code).trim())) {
    return String(team.code).trim().toUpperCase().slice(0, 3);
  }
  const rawName = String(team?.name ?? team?.teamName ?? '').trim();
  const cleaned = rawName
    .replace(/<[^>]*>/g, ' ')
    .replace(/[^A-Za-zÄÖÜäöüß0-9\s]/g, ' ')
    .trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return words.map((w) => w[0]).join('').slice(0, 3).toUpperCase();
  }
  if (words.length === 1) {
    return words[0].slice(0, 3).toUpperCase();
  }
  return 'FC';
}

function isValidHexColor(color) {
  return typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color.trim());
}

function getRelativeLuminance(hex) {
  if (!isValidHexColor(hex)) return 0.2;
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function decodeBase64Sample(base64Str) {
  const sample = String(base64Str ?? '').replace(/\s+/g, '').slice(0, 512);
  const paddedLen = sample.length - (sample.length % 4);
  if (paddedLen < 4) return '';
  const slice = sample.slice(0, paddedLen);
  try {
    if (typeof atob === 'function') return atob(slice);
    if (typeof Buffer !== 'undefined') return Buffer.from(slice, 'base64').toString('latin1');
  } catch {
    return '';
  }
  return '';
}

/**
 * Validates and normalizes a user-uploaded club crest data URL.
 * Accepts only `data:image/png;base64,...`, `data:image/jpeg;base64,...`, and `data:image/webp;base64,...`.
 * Enforces max 140,000 chars and blocks XSS / script / HTML / SVG payloads.
 * @param {string} dataUrl
 * @returns {{ valid: boolean, dataUrl?: string, error?: string }}
 */
export function validateAndNormalizeCrestDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string') {
    return { valid: false, error: 'Ungültige Bilddaten: erwartet eine Base64-Data-URL.' };
  }
  const trimmed = dataUrl.trim();
  if (!trimmed) {
    return { valid: false, error: 'Keine Wappendatei angegeben.' };
  }
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(trimmed)) {
    return { valid: false, error: 'Ungültige Steuerzeichen in der Wappen-URL.' };
  }
  if (FORBIDDEN_PAYLOAD_RE.test(trimmed)) {
    return { valid: false, error: 'Sicherheitsprüfung fehlgeschlagen: potenziell schädlicher Inhalt blockiert.' };
  }
  if (trimmed.length > MAX_CREST_DATA_URL_LENGTH) {
    return {
      valid: false,
      error: `Wappen ist zu groß (${trimmed.length} Zeichen, maximal ${MAX_CREST_DATA_URL_LENGTH} Zeichen erlaubt).`,
    };
  }

  const match = trimmed.match(ALLOWED_DATA_IMAGE_RE);
  if (!match) {
    return {
      valid: false,
      error: 'Nur PNG-, JPEG- oder WebP-Bilder als Base64-Data-URL sind erlaubt.',
    };
  }

  const mimeSub = match[1].toLowerCase();
  const cleanB64 = match[2].replace(/\s+/g, '');
  if (cleanB64.length < 12) {
    return { valid: false, error: 'Bilddaten sind unvollständig oder leer.' };
  }
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(cleanB64) || cleanB64.length % 4 === 1) {
    return { valid: false, error: 'Ungültige Base64-Kodierung im hochgeladenen Wappen.' };
  }

  const decodedHead = decodeBase64Sample(cleanB64);
  if (decodedHead && FORBIDDEN_PAYLOAD_RE.test(decodedHead)) {
    return { valid: false, error: 'Sicherheitsprüfung fehlgeschlagen: Skript-Payload im Bild blockiert.' };
  }

  const normalized = `data:image/${mimeSub};base64,${cleanB64}`;
  if (normalized.length > MAX_CREST_DATA_URL_LENGTH) {
    return {
      valid: false,
      error: `Wappen überschreitet das Limit von ${MAX_CREST_DATA_URL_LENGTH} Zeichen.`,
    };
  }

  return { valid: true, dataUrl: normalized };
}

function isSafeCrestUrl(rawUrl) {
  const url = String(rawUrl ?? '').trim();
  if (!url || /[\u0000-\u001f\u007f]/.test(url)) return false;
  if (FORBIDDEN_PAYLOAD_RE.test(url)) return false;
  if (/^data:/i.test(url)) {
    return validateAndNormalizeCrestDataUrl(url).valid;
  }
  if (/^https?:\/\//i.test(url)) return true;
  if (url.startsWith('/') && !url.startsWith('//')) return true;
  if (url.startsWith('./') || url.startsWith('../') || url.startsWith('assets/')) return true;
  return false;
}

/**
 * Resolves metadata, authentic club colors, monogram, and verified CDN URLs for any club.
 * Always returns a complete visual profile even for custom/unknown clubs.
 * @param {object|string} team
 */
export function getClubCrestProfile(team) {
  const obj = typeof team === 'string' ? { id: team, name: team } : (team && typeof team === 'object' ? team : {});
  const rawId = String(obj.id ?? obj.teamId ?? '').trim();
  const rawName = String(obj.name ?? obj.teamName ?? '').trim();

  let hit = rawId && CLUB_CREST_MAP[rawId] ? CLUB_CREST_MAP[rawId] : null;
  if (!hit && rawName) {
    const mappedId = CLUB_NAME_TO_ID[normalizeClubName(rawName)];
    if (mappedId && CLUB_CREST_MAP[mappedId]) {
      hit = CLUB_CREST_MAP[mappedId];
    }
  }

  if (hit) {
    return {
      ...hit,
      matched: true,
    };
  }

  const seed = rawId || rawName || 'club';
  const [palPrimary, palSecondary, palAccent, palPattern] = FALLBACK_PALETTES[hashString(seed) % FALLBACK_PALETTES.length];
  const primary = isValidHexColor(obj.accentColor) ? obj.accentColor.trim() : palPrimary;
  return {
    id: rawId || 'custom-club',
    name: rawName || 'Club',
    aliases: [],
    tier: obj.tierId === 'tier-3' ? 3 : obj.tierId === 'tier-2' ? 2 : 1,
    country: obj.country || '',
    code: deriveMonogram(obj),
    primary,
    secondary: palSecondary,
    accent: palAccent,
    pattern: palPattern,
    espnId: '',
    crestUrls: [],
    matched: false,
  };
}

/**
 * Checks whether a club currently has a valid custom user-uploaded crest.
 */
export function hasClubCustomCrest(team, league = null) {
  const obj = typeof team === 'string' ? { id: team } : (team && typeof team === 'object' ? team : {});
  const teamId = String(obj.id ?? obj.teamId ?? '').trim();
  const fromLeague = teamId ? league?.customCrests?.[teamId] : '';
  const fromTeam = obj.customCrestUrl || '';
  return Boolean((fromLeague && isSafeCrestUrl(fromLeague)) || (fromTeam && isSafeCrestUrl(fromTeam)));
}

/**
 * Returns ordered candidate crest image URLs for a club.
 * Priority:
 *  1. Custom user-uploaded crest (`league?.customCrests?.[team.id]` or `team?.customCrestUrl`)
 *  2. Verified multi-CDN crest URLs from `CLUB_CREST_MAP`
 *  3. Empty array (renders bespoke heraldic SVG shield fallback directly)
 * @param {object|string} team
 * @param {object|null} league
 * @returns {string[]}
 */
export function getClubCrestCandidates(team, league = null) {
  if (!team || (typeof team !== 'object' && typeof team !== 'string')) return [];
  const obj = typeof team === 'string' ? { id: team, name: team } : team;
  const teamId = String(obj.id ?? obj.teamId ?? '').trim();

  const urls = [];
  const pushUrl = (candidate) => {
    const raw = String(candidate ?? '').trim();
    if (!raw) return;
    if (/^data:/i.test(raw)) {
      const checked = validateAndNormalizeCrestDataUrl(raw);
      if (checked.valid && checked.dataUrl && !urls.includes(checked.dataUrl)) {
        urls.push(checked.dataUrl);
      }
      return;
    }
    if (isSafeCrestUrl(raw) && !urls.includes(raw)) {
      urls.push(raw);
    }
  };

  // Priority 1: Custom user-uploaded crest (league map takes top priority, then team property)
  if (teamId && league?.customCrests?.[teamId]) {
    pushUrl(league.customCrests[teamId]);
  }
  if (obj.customCrestUrl) {
    pushUrl(obj.customCrestUrl);
  }
  if (obj.crestUrl) {
    pushUrl(obj.crestUrl);
  }

  // Priority 2: Verified CDN crest candidates from CLUB_CREST_MAP
  const profile = getClubCrestProfile(obj);
  for (const url of profile.crestUrls || []) {
    pushUrl(url);
  }

  return urls;
}

/**
 * Renders a bespoke club-colored heraldic SVG shield (zero static SVG IDs so 100+ shields never collide).
 * @param {object|string} team
 * @param {{ size?: number }} options
 * @returns {string}
 */
export function renderClubCrestSvg(team, { size = 36 } = {}) {
  const profile = getClubCrestProfile(team);
  const resolvedSize = Math.max(16, Number(size) || 36);
  const primary = isValidHexColor(profile.primary) ? profile.primary : '#1D4ED8';
  const secondary = isValidHexColor(profile.secondary) ? profile.secondary : '#0F172A';
  const accent = isValidHexColor(profile.accent) ? profile.accent : '#E8FF00';
  const code = escapeHtml(String(profile.code || 'FC').slice(0, 3).toUpperCase());

  // Geometric interior heraldic pattern drawn cleanly inside the shield silhouette without colliding IDs
  let patternMarkup = '';
  if (profile.pattern === 'stripes') {
    patternMarkup = [
      `<path d="M22 10 H36 V80 C30 75 24 68 22 60 Z" fill="${secondary}" fill-opacity="0.88"/>`,
      `<path d="M50 10 H64 V80 C58 84 54 87 50 89 Z" fill="${secondary}" fill-opacity="0.88"/>`,
      `<path d="M78 10 H86 V56 C86 64 82 71 78 76 Z" fill="${secondary}" fill-opacity="0.88"/>`,
    ].join('');
  } else if (profile.pattern === 'halves') {
    patternMarkup = `<path d="M50 10 H86 V54 C86 73 70 86 50 92 Z" fill="${secondary}" fill-opacity="0.92"/>`;
  } else if (profile.pattern === 'chevron') {
    patternMarkup = `<path d="M14 26 L50 54 L86 26 V42 L50 70 L14 42 Z" fill="${secondary}" fill-opacity="0.9"/>`;
  } else if (profile.pattern === 'hoops') {
    patternMarkup = [
      `<path d="M14 28 H86 V42 H14 Z" fill="${secondary}" fill-opacity="0.9"/>`,
      `<path d="M16 56 H84 C82 62 79 66 76 70 H24 C21 66 18 62 16 56 Z" fill="${secondary}" fill-opacity="0.9"/>`,
    ].join('');
  } else if (profile.pattern === 'sash') {
    patternMarkup = `<path d="M14 14 H30 L84 68 C80 74 75 79 69 83 L14 28 Z" fill="${secondary}" fill-opacity="0.9"/>`;
  } else {
    patternMarkup = `<path d="M16 14 H84 V30 L50 42 L16 30 Z" fill="${secondary}" fill-opacity="0.34"/>`;
  }

  const badgeBg = getRelativeLuminance(primary) > 0.65 ? '#0B1426' : '#060D1E';
  const badgeText = '#F8FAFC';

  return `<svg viewBox="0 0 100 106" width="${resolvedSize}" height="${resolvedSize}" class="sl-club-crest-svg" focusable="false" aria-hidden="true"><path d="M50 4 L91 16 V53 C91 77 73 94 50 102 C27 94 9 77 9 53 V16 Z" fill="${accent}" fill-opacity="0.92"/><path d="M50 8 L87 19 V53 C87 74 70 89 50 96 C30 89 13 74 13 53 V19 Z" fill="${primary}"/>${patternMarkup}<path d="M50 8 L87 19 V34 C68 25 32 25 13 34 V19 Z" fill="#FFFFFF" fill-opacity="0.14"/><path d="M50 8 L87 19 V53 C87 74 70 89 50 96 C30 89 13 74 13 53 V19 Z" fill="none" stroke="${accent}" stroke-width="2.5"/><rect x="19" y="42" width="62" height="26" rx="7" fill="${badgeBg}" fill-opacity="0.88" stroke="${accent}" stroke-opacity="0.72" stroke-width="1.6"/><text x="50" y="60" text-anchor="middle" fill="${badgeText}" font-family="Space Grotesk, Segoe UI, Arial, sans-serif" font-weight="900" font-size="18" letter-spacing="1">${code}</text></svg>`;
}

/**
 * Renders an XSS-safe club crest element with multi-CDN fallback queue + bespoke heraldic SVG shield fallback.
 * @param {object|string} team
 * @param {{ league?: object|null, size?: number, className?: string, alt?: string }} options
 * @returns {string}
 */
export function renderClubCrest(team, { league = null, size = 36, className = '', alt = '' } = {}) {
  const obj = typeof team === 'string' ? { id: team, name: team } : (team && typeof team === 'object' ? team : {});
  const candidates = getClubCrestCandidates(obj, league);
  const resolvedSize = Math.max(16, Number(size) || 36);
  const extraClass = String(className ?? '').trim();
  const isFallbackOnly = candidates.length === 0;
  const fullClass = `sl-club-crest${isFallbackOnly ? ' is-fallback' : ''}${extraClass ? ` ${escapeHtml(extraClass)}` : ''}`;
  const teamIdAttr = obj.id || obj.teamId ? ` data-team-id="${escapeHtml(obj.id ?? obj.teamId)}"` : '';
  const resolvedAlt = escapeHtml(alt || `${obj.name || obj.teamName || 'Verein'} Wappen`);
  const customFlag = hasClubCustomCrest(obj, league) ? ' data-custom-crest="1"' : '';

  const imgHtml = !isFallbackOnly
    ? `<img class="sl-club-crest-img" src="${escapeHtml(candidates[0])}" data-crest-fallbacks="${escapeHtml(JSON.stringify(candidates.slice(1)))}" alt="${resolvedAlt}" loading="lazy" decoding="async" draggable="false" style="width:100%;height:100%;object-fit:contain;display:block;position:relative;z-index:2;">`
    : '';

  const fallbackDisplay = isFallbackOnly ? 'flex' : 'none';
  const svgHtml = renderClubCrestSvg(obj, { size: resolvedSize });

  return `<span class="${fullClass}" style="--crest-size:${resolvedSize}px;width:${resolvedSize}px;height:${resolvedSize}px;position:relative;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;vertical-align:middle;" data-club-crest="1"${teamIdAttr}${customFlag}>${imgHtml}<span class="sl-club-crest-fallback" aria-hidden="true" style="position:absolute;inset:0;z-index:1;display:${fallbackDisplay};align-items:center;justify-content:center;pointer-events:none;">${svgHtml}</span></span>`;
}

const wiredCrestRoots = new WeakSet();

function hasCrestImgClass(el) {
  if (!el || typeof el !== 'object') return false;
  if (el.classList && typeof el.classList.contains === 'function') {
    return el.classList.contains('sl-club-crest-img');
  }
  return String(el.className ?? '').split(/\s+/).includes('sl-club-crest-img');
}

function findCrestWrapper(img) {
  if (!img) return null;
  if (typeof img.closest === 'function') {
    return img.closest('.sl-club-crest');
  }
  let cur = img.parentElement || img.parentNode || null;
  while (cur) {
    if (cur.classList?.contains?.('sl-club-crest') || String(cur.className ?? '').split(/\s+/).includes('sl-club-crest')) {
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
  if (name === 'data-crest-fallbacks') return el?.dataset?.crestFallbacks ?? null;
  return null;
}

function setAttrCompat(el, name, value) {
  if (typeof el?.setAttribute === 'function') {
    el.setAttribute(name, value);
  } else if (el?.dataset && name === 'data-crest-fallbacks') {
    el.dataset.crestFallbacks = value;
  }
}

function setFallbackVisibility(wrapper, visible) {
  if (!wrapper || typeof wrapper.querySelector !== 'function') return;
  const fb = wrapper.querySelector('.sl-club-crest-fallback');
  if (fb?.style) {
    fb.style.display = visible ? 'flex' : 'none';
  }
}

function advanceCrestFallback(img) {
  if (!img) return;
  let fallbacks = [];
  try {
    const raw = getAttrCompat(img, 'data-crest-fallbacks');
    const parsed = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) fallbacks = parsed;
  } catch {
    fallbacks = [];
  }

  while (fallbacks.length > 0) {
    const nextUrl = String(fallbacks.shift() ?? '').trim();
    if (isSafeCrestUrl(nextUrl) && nextUrl !== img.src) {
      setAttrCompat(img, 'data-crest-fallbacks', JSON.stringify(fallbacks));
      img.src = nextUrl;
      return;
    }
  }

  setAttrCompat(img, 'data-crest-fallbacks', '[]');
  setAttrCompat(img, 'data-crest-exhausted', '1');
  if (img.style) img.style.display = 'none';
  img.hidden = true;
  const wrapper = findCrestWrapper(img);
  if (wrapper) {
    removeClassCompat(wrapper, 'is-loaded');
    addClassCompat(wrapper, 'is-fallback');
    setFallbackVisibility(wrapper, true);
  }
}

function markCrestLoaded(img) {
  if (typeof img.naturalWidth === 'number' && img.naturalWidth > 0 && (img.naturalWidth < 12 || img.naturalHeight < 12)) {
    advanceCrestFallback(img);
    return;
  }
  if (img.style) img.style.display = 'block';
  img.hidden = false;
  const wrapper = findCrestWrapper(img);
  if (wrapper) {
    removeClassCompat(wrapper, 'is-fallback');
    addClassCompat(wrapper, 'is-loaded');
    setFallbackVisibility(wrapper, false);
  }
}

/**
 * Idempotent capturing listener for `<img class="sl-club-crest-img">` load/error fallback progression.
 * Safe no-op when `document` is absent (e.g. in Node.js server/unit tests).
 * @param {Document | HTMLElement | null} root
 * @returns {boolean}
 */
export function wireClubCrestFallbacks(root = typeof document !== 'undefined' ? document : null) {
  if (!root || (typeof root !== 'object' && typeof root !== 'function') || typeof root.addEventListener !== 'function') {
    return false;
  }

  if (!wiredCrestRoots.has(root)) {
    wiredCrestRoots.add(root);

    root.addEventListener(
      'error',
      (event) => {
        const target = event?.target;
        if (hasCrestImgClass(target)) {
          advanceCrestFallback(target);
        }
      },
      true,
    );

    root.addEventListener(
      'load',
      (event) => {
        const target = event?.target;
        if (hasCrestImgClass(target)) {
          markCrestLoaded(target);
        }
      },
      true,
    );
  }

  if (typeof root.querySelectorAll === 'function') {
    const imgs = root.querySelectorAll('img.sl-club-crest-img');
    for (const img of imgs) {
      if (img.complete) {
        if (img.naturalWidth === 0) {
          advanceCrestFallback(img);
        } else {
          markCrestLoaded(img);
        }
      }
    }
  }

  return true;
}

function cloneLeague(league) {
  if (typeof structuredClone === 'function') {
    return structuredClone(league);
  }
  return JSON.parse(JSON.stringify(league));
}

function updateTeamCrestField(leagueObj, teamId, valueOrNull) {
  if (Array.isArray(leagueObj.teams)) {
    for (const t of leagueObj.teams) {
      if (t && t.id === teamId) {
        if (valueOrNull) t.customCrestUrl = valueOrNull;
        else delete t.customCrestUrl;
      }
    }
  }
  const lowerTiers = leagueObj.lowerTiers?.tiers;
  if (lowerTiers && typeof lowerTiers === 'object') {
    for (const tier of Object.values(lowerTiers)) {
      if (Array.isArray(tier?.teams)) {
        for (const t of tier.teams) {
          if (t && t.id === teamId) {
            if (valueOrNull) t.customCrestUrl = valueOrNull;
            else delete t.customCrestUrl;
          }
        }
      }
    }
  }
}

/**
 * Sets a validated custom uploaded crest for a club on `league` (immutably).
 * @param {object} league
 * @param {string} teamId
 * @param {string} dataUrl
 * @returns {{ league: object, ok?: boolean, error?: string }}
 */
export function setClubCustomCrest(league, teamId, dataUrl) {
  if (!league || typeof league !== 'object') {
    return { league, error: 'Keine aktive Liga vorhanden.' };
  }
  const cleanTeamId = String(teamId ?? '').trim();
  if (!cleanTeamId) {
    return { league, error: 'Kein Verein angegeben.' };
  }
  const validated = validateAndNormalizeCrestDataUrl(dataUrl);
  if (!validated.valid || !validated.dataUrl) {
    return { league, error: validated.error || 'Ungültige Wappendatei.' };
  }

  const nextLeague = cloneLeague(league);
  nextLeague.customCrests = {
    ...(nextLeague.customCrests && typeof nextLeague.customCrests === 'object' ? nextLeague.customCrests : {}),
    [cleanTeamId]: validated.dataUrl,
  };
  updateTeamCrestField(nextLeague, cleanTeamId, validated.dataUrl);
  return { league: nextLeague, ok: true };
}

/**
 * Clears a custom uploaded crest for a club on `league` (immutably), restoring the default crest.
 * @param {object} league
 * @param {string} teamId
 * @returns {{ league: object, ok: boolean }}
 */
export function clearClubCustomCrest(league, teamId) {
  if (!league || typeof league !== 'object') {
    return { league, ok: false };
  }
  const cleanTeamId = String(teamId ?? '').trim();
  if (!cleanTeamId) {
    return { league, ok: false };
  }

  const nextLeague = cloneLeague(league);
  if (nextLeague.customCrests && typeof nextLeague.customCrests === 'object') {
    delete nextLeague.customCrests[cleanTeamId];
  }
  updateTeamCrestField(nextLeague, cleanTeamId, null);
  return { league: nextLeague, ok: true };
}
