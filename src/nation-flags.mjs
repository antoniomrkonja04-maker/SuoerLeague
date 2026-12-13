// Shared nation flags: inline SVG (no emojis), German labels & alias normalization.
// Used by the draft walkout, Squad-Hub cards and TransferHub/Scouting collector cards.

function esc(value) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
const FLAG = (body, cls) => `<svg class="${cls}" viewBox="0 0 60 40" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${body}</svg>`;
const v3 = (a, b, c) => `<rect width="20" height="40" fill="${a}"/><rect x="20" width="20" height="40" fill="${b}"/><rect x="40" width="20" height="40" fill="${c}"/>`;
const h3 = (a, b, c) => `<rect width="60" height="14" fill="${a}"/><rect y="13.3" width="60" height="13.4" fill="${b}"/><rect y="26.6" width="60" height="13.4" fill="${c}"/>`;
const nordic = (bg, cross, inner) => `<rect width="60" height="40" fill="${bg}"/><rect x="16" width="10" height="40" fill="${cross}"/><rect y="15" width="60" height="10" fill="${cross}"/>${inner ? `<rect x="19" width="4" height="40" fill="${inner}"/><rect y="18" width="60" height="4" fill="${inner}"/>` : ''}`;

const FLAGS = {
  france: v3('#0055A4', '#FFFFFF', '#EF4135'),
  germany: h3('#111111', '#DD0000', '#FFCE00'),
  spain: '<rect width="60" height="40" fill="#AA151B"/><rect y="10" width="60" height="20" fill="#F1BF00"/>',
  italy: v3('#009246', '#FFFFFF', '#CE2B37'),
  netherlands: h3('#AE1C28', '#FFFFFF', '#21468B'),
  belgium: v3('#111111', '#FAE042', '#ED2939'),
  portugal: '<rect width="24" height="40" fill="#006600"/><rect x="24" width="36" height="40" fill="#FF0000"/><circle cx="24" cy="20" r="7" fill="#FFD400"/><circle cx="24" cy="20" r="4" fill="#B91C1C"/>',
  england: '<rect width="60" height="40" fill="#FFFFFF"/><rect x="25" width="10" height="40" fill="#CE1124"/><rect y="15" width="60" height="10" fill="#CE1124"/>',
  scotland: '<rect width="60" height="40" fill="#0065BD"/><path d="M0 0L60 40M60 0L0 40" stroke="#FFFFFF" stroke-width="7"/>',
  wales: '<rect width="60" height="20" fill="#FFFFFF"/><rect y="20" width="60" height="20" fill="#00A651"/><path d="M14 27c6-14 14-14 20-6s10 2 14 3c-4 5-10 6-16 5s-12 4-18-2z" fill="#D30731"/>',
  norway: nordic('#BA0C2F', '#FFFFFF', '#00205B'),
  denmark: nordic('#C8102E', '#FFFFFF'),
  sweden: nordic('#006AA7', '#FECC00'),
  finland: nordic('#FFFFFF', '#003580'),
  brazil: '<rect width="60" height="40" fill="#009C3B"/><path d="M30 5L55 20L30 35L5 20Z" fill="#FFDF00"/><circle cx="30" cy="20" r="8" fill="#002776"/><path d="M22.5 18.5c5-1.5 10-.5 15 2.5" stroke="#FFFFFF" stroke-width="1.4" fill="none"/>',
  argentina: '<rect width="60" height="40" fill="#74ACDF"/><rect y="13.3" width="60" height="13.4" fill="#FFFFFF"/><circle cx="30" cy="20" r="3.6" fill="#F6B40E"/>',
  uruguay: '<rect width="60" height="40" fill="#FFFFFF"/><g fill="#0038A8"><rect y="4.4" width="60" height="4.4"/><rect y="13.3" width="60" height="4.4"/><rect y="22.2" width="60" height="4.4"/><rect y="31.1" width="60" height="4.4"/></g><rect width="24" height="22" fill="#FFFFFF"/><circle cx="12" cy="11" r="5" fill="#FCD116"/>',
  colombia: '<rect width="60" height="20" fill="#FCD116"/><rect y="20" width="60" height="10" fill="#003893"/><rect y="30" width="60" height="10" fill="#CE1126"/>',
  chile: '<rect width="60" height="20" fill="#FFFFFF"/><rect y="20" width="60" height="20" fill="#D52B1E"/><rect width="22" height="20" fill="#0039A6"/><circle cx="11" cy="10" r="4" fill="#FFFFFF"/>',
  croatia: '<rect width="60" height="14" fill="#FF0000"/><rect y="13.3" width="60" height="13.4" fill="#FFFFFF"/><rect y="26.6" width="60" height="13.4" fill="#171796"/><rect x="25" y="12" width="10" height="14" fill="#FFFFFF" stroke="#171796" stroke-width="1"/><g fill="#FF0000"><rect x="25" y="12" width="5" height="3.5"/><rect x="30" y="15.5" width="5" height="3.5"/><rect x="25" y="19" width="5" height="3.5"/><rect x="30" y="22.5" width="5" height="3.5"/></g>',
  poland: '<rect width="60" height="20" fill="#FFFFFF"/><rect y="20" width="60" height="20" fill="#DC143C"/>',
  austria: h3('#ED2939', '#FFFFFF', '#ED2939'),
  switzerland: '<rect width="60" height="40" fill="#DA291C"/><rect x="26" y="8" width="8" height="24" fill="#FFFFFF"/><rect x="18" y="16" width="24" height="8" fill="#FFFFFF"/>',
  turkey: '<rect width="60" height="40" fill="#E30A17"/><circle cx="23" cy="20" r="10" fill="#FFFFFF"/><circle cx="26" cy="20" r="8" fill="#E30A17"/><circle cx="37" cy="20" r="3" fill="#FFFFFF"/>',
  georgia: '<rect width="60" height="40" fill="#FFFFFF"/><rect x="26" width="8" height="40" fill="#FF0000"/><rect y="16" width="60" height="8" fill="#FF0000"/><g fill="#FF0000"><rect x="9" y="5" width="2" height="9"/><rect x="5.5" y="8.5" width="9" height="2"/><rect x="49" y="5" width="2" height="9"/><rect x="45.5" y="8.5" width="9" height="2"/><rect x="9" y="26" width="2" height="9"/><rect x="5.5" y="29.5" width="9" height="2"/><rect x="49" y="26" width="2" height="9"/><rect x="45.5" y="29.5" width="9" height="2"/></g>',
  serbia: h3('#C6363C', '#0C4076', '#FFFFFF'),
  morocco: '<rect width="60" height="40" fill="#C1272D"/><path d="M30 10l3 9.4h9.9l-8 5.8 3 9.4-7.9-5.8-7.9 5.8 3-9.4-8-5.8H27z" fill="none" stroke="#006233" stroke-width="1.6"/>',
  senegal: '<rect width="20" height="40" fill="#00853F"/><rect x="20" width="20" height="40" fill="#FDEF42"/><rect x="40" width="20" height="40" fill="#E31B23"/><path d="M30 14l2.2 6.6h7l-5.7 4.1 2.2 6.7-5.7-4.1-5.7 4.1 2.2-6.7-5.7-4.1h7z" fill="#00853F"/>',
  egypt: h3('#CE1126', '#FFFFFF', '#111111'),
  nigeria: v3('#008751', '#FFFFFF', '#008751'),
  ghana: '<rect width="60" height="14" fill="#CE1126"/><rect y="13.3" width="60" height="13.4" fill="#FCD116"/><rect y="26.6" width="60" height="13.4" fill="#006B3F"/><path d="M30 14l2.2 6.6h7l-5.7 4.1 2.2 6.7-5.7-4.1-5.7 4.1 2.2-6.7-5.7-4.1h7z" fill="#111111"/>',
  japan: '<rect width="60" height="40" fill="#FFFFFF"/><circle cx="30" cy="20" r="11" fill="#BC002D"/>',
  'south korea': '<rect width="60" height="40" fill="#FFFFFF"/><path d="M19 20a11 11 0 0 1 22 0z" fill="#CD2E3A"/><path d="M19 20a11 11 0 0 0 22 0z" fill="#0047A0"/><g stroke="#111111" stroke-width="2"><path d="M7 8l7 4M9 5l7 4M46 28l7 4M44 31l7 4M46 12l7-4M44 9l7-4M7 32l7-4M9 35l7-4"/></g>',
  usa: '<rect width="60" height="40" fill="#FFFFFF"/><g fill="#B22234"><rect width="60" height="3.1"/><rect y="6.2" width="60" height="3.1"/><rect y="12.4" width="60" height="3.1"/><rect y="18.5" width="60" height="3.1"/><rect y="24.7" width="60" height="3.1"/><rect y="30.9" width="60" height="3.1"/><rect y="37" width="60" height="3"/></g><rect width="26" height="21.6" fill="#3C3B6E"/>',
  canada: '<rect width="60" height="40" fill="#FFFFFF"/><rect width="15" height="40" fill="#D80621"/><rect x="45" width="15" height="40" fill="#D80621"/><path d="M30 8l2.6 5.4 3.4-1.4-1.4 6.6 4-1.2-.8 3.2 3.2 2.4-6.2 2.4.6 3H31v5h-2v-5h-5.4l.6-3-6.2-2.4 3.2-2.4-.8-3.2 4 1.2-1.4-6.6 3.4 1.4z" fill="#D80621"/>',
  ukraine: '<rect width="60" height="20" fill="#0057B7"/><rect y="20" width="60" height="20" fill="#FFD700"/>',
  czechia: '<rect width="60" height="20" fill="#FFFFFF"/><rect y="20" width="60" height="20" fill="#D7141A"/><path d="M0 0L30 20L0 40Z" fill="#11457E"/>',
  ireland: v3('#169B62', '#FFFFFF', '#FF883E'),
  greece: '<rect width="60" height="40" fill="#0D5EAF"/><g fill="#FFFFFF"><rect y="4.4" width="60" height="4.4"/><rect y="13.3" width="60" height="4.4"/><rect y="22.2" width="60" height="4.4"/><rect y="31.1" width="60" height="4.4"/></g><rect width="22" height="22" fill="#0D5EAF"/><rect x="9" width="4" height="22" fill="#FFFFFF"/><rect y="9" width="22" height="4" fill="#FFFFFF"/>',
  mali: v3('#14B53A', '#FCD116', '#CE1126'),
  'ivory coast': v3('#F77F00', '#FFFFFF', '#009E60'),
  cameroon: '<rect width="20" height="40" fill="#007A5E"/><rect x="20" width="20" height="40" fill="#CE1126"/><rect x="40" width="20" height="40" fill="#FCD116"/><path d="M30 14l2.2 6.6h7l-5.7 4.1 2.2 6.7-5.7-4.1-5.7 4.1 2.2-6.7-5.7-4.1h7z" fill="#FCD116"/>',
  algeria: '<rect width="30" height="40" fill="#006233"/><rect x="30" width="30" height="40" fill="#FFFFFF"/><circle cx="30" cy="20" r="8" fill="#D21034"/><circle cx="32.5" cy="20" r="6.4" fill="#FFFFFF"/>',
};

const NATION_ALIASES = {
  frankreich: 'france', deutschland: 'germany', spanien: 'spain', italien: 'italy', niederlande: 'netherlands', holland: 'netherlands',
  belgien: 'belgium', 'united kingdom': 'england', schottland: 'scotland', norwegen: 'norway', danemark: 'denmark', daenemark: 'denmark',
  schweden: 'sweden', finnland: 'finland', brasilien: 'brazil', argentinien: 'argentina', kolumbien: 'colombia', kroatien: 'croatia',
  polen: 'poland', oesterreich: 'austria', schweiz: 'switzerland', turkiye: 'turkey', tuerkei: 'turkey', georgien: 'georgia',
  serbien: 'serbia', marokko: 'morocco', aegypten: 'egypt', japan: 'japan', suedkorea: 'south korea', 'korea republic': 'south korea',
  'republic of korea': 'south korea', 'united states': 'usa', 'vereinigte staaten': 'usa', kanada: 'canada', 'czech republic': 'czechia',
  tschechien: 'czechia', irland: 'ireland', 'republic of ireland': 'ireland', griechenland: 'greece', "cote d'ivoire": 'ivory coast',
  elfenbeinkueste: 'ivory coast', kamerun: 'cameroon', algerien: 'algeria', ukraine: 'ukraine', portugal: 'portugal',
};

const NATION_LABELS_DE = Object.freeze({
  france: 'Frankreich',
  germany: 'Deutschland',
  spain: 'Spanien',
  italy: 'Italien',
  netherlands: 'Niederlande',
  belgium: 'Belgien',
  portugal: 'Portugal',
  england: 'England',
  scotland: 'Schottland',
  wales: 'Wales',
  norway: 'Norwegen',
  denmark: 'Dänemark',
  sweden: 'Schweden',
  finland: 'Finnland',
  brazil: 'Brasilien',
  argentina: 'Argentinien',
  uruguay: 'Uruguay',
  colombia: 'Kolumbien',
  chile: 'Chile',
  croatia: 'Kroatien',
  poland: 'Polen',
  austria: 'Österreich',
  switzerland: 'Schweiz',
  turkey: 'Türkei',
  georgia: 'Georgien',
  serbia: 'Serbien',
  morocco: 'Marokko',
  senegal: 'Senegal',
  egypt: 'Ägypten',
  nigeria: 'Nigeria',
  ghana: 'Ghana',
  japan: 'Japan',
  'south korea': 'Südkorea',
  usa: 'USA',
  canada: 'Kanada',
  ukraine: 'Ukraine',
  czechia: 'Tschechien',
  ireland: 'Irland',
  greece: 'Griechenland',
  mali: 'Mali',
  'ivory coast': 'Elfenbeinküste',
  cameroon: 'Kamerun',
  algeria: 'Algerien',
});

// ISO 3166-1 alpha-2 (flagcdn.com) for real, accurate flag artwork.
// Subdivisions (gb-eng/gb-sct/gb-wls) are supported by flagcdn.
const NATION_ISO2 = Object.freeze({
  france: 'fr', germany: 'de', spain: 'es', italy: 'it', netherlands: 'nl', belgium: 'be',
  portugal: 'pt', england: 'gb-eng', scotland: 'gb-sct', wales: 'gb-wls', norway: 'no',
  denmark: 'dk', sweden: 'se', finland: 'fi', brazil: 'br', argentina: 'ar', uruguay: 'uy',
  colombia: 'co', chile: 'cl', croatia: 'hr', poland: 'pl', austria: 'at', switzerland: 'ch',
  turkey: 'tr', georgia: 'ge', serbia: 'rs', morocco: 'ma', senegal: 'sn', egypt: 'eg',
  nigeria: 'ng', ghana: 'gh', japan: 'jp', 'south korea': 'kr', usa: 'us', canada: 'ca',
  ukraine: 'ua', czechia: 'cz', ireland: 'ie', greece: 'gr', mali: 'ml', 'ivory coast': 'ci',
  cameroon: 'cm', algeria: 'dz',
});

function normalizeNation(value) {
  const base = String(value || '')
    .toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z' ]/g, ' ').replace(/\s+/g, ' ').trim();
  return NATION_ALIASES[base] || base;
}

function localizeNationDe(nationality) {
  const raw = String(nationality || '').trim();
  if (!raw) return 'International';
  const key = normalizeNation(raw);
  return NATION_LABELS_DE[key] || raw;
}

// Real flag artwork from flagcdn.com (accurate national flags, same remote-source
// pattern as the club crests). The hand-built inline SVG stays as an offline /
// load-failure fallback so a flag always renders even without network.
export function renderNationFlagSvg(nationality, { className = 'dw-flag-svg' } = {}) {
  const key = normalizeNation(nationality);
  const iso = NATION_ISO2[key];
  if (iso) {
    const fallback = FLAG(FLAGS[key] || '', className);
    const src = `https://flagcdn.com/w80/${iso}.png`;
    const src2x = `https://flagcdn.com/w160/${iso}.png`;
    return `<span class="${className} sl-flag-wrap" aria-hidden="true">`
      + `<img class="sl-flag-img" src="${src}" srcset="${src2x} 2x" alt="" loading="lazy" decoding="async" draggable="false" onerror="this.style.display='none';this.nextElementSibling.style.display='block'">`
      + `<span class="sl-flag-fallback">${fallback}</span>`
      + `</span>`;
  }
  const mono = esc((String(nationality || '').replace(/[^A-Za-z]/g, '').slice(0, 3) || 'INT').toUpperCase());
  return `<svg class="${className} is-monogram" viewBox="0 0 60 40" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="dwFlagMono" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1e293b"/><stop offset="1" stop-color="#0f172a"/></linearGradient></defs><rect width="60" height="40" fill="url(#dwFlagMono)"/><rect x="1.5" y="1.5" width="57" height="37" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="1.2"/><text x="30" y="26" text-anchor="middle" font-family="Satoshi, General Sans, sans-serif" font-weight="800" font-size="16" fill="#FFFFFF" letter-spacing="1">${mono}</text></svg>`;
}

export { localizeNationDe, normalizeNation };
