// FIFA 21 Stadium Tunnel Walkout Animation — Squad-Hub Hero Card, Sequential Broadcast Clues & Motion Craft
// Integrates ./draft-walkout-3d.mjs (Three.js 3D stadium tunnel) and ./draft-walkout-audio.mjs (Web Audio synth).
import { renderClubCrest } from './club-crests.mjs';
import { resolveClubMenuTheme } from './club-theme.mjs';
import { createWalkout3DScene } from './draft-walkout-3d.mjs';
import { createWalkoutAudioKit } from './draft-walkout-audio.mjs';
import { derivePesProfile } from './pes-core.mjs';
import { renderPlayerPortrait } from './player-faces.mjs';

export const WALKOUT_TIMELINE_MS = Object.freeze({
  doors: 1450,
  flares: 2550,
  nation: 2850,
  position: 4150,
  club: 5450,
  reveal: 6800,
  settle: 9200,
});

const TIERS = Object.freeze({
  'franchise-pick1': {
    id: 'franchise-pick1',
    label: 'PICK #1 · FRANCHISE WALKOUT',
    chipLabel: 'PICK #1',
    cardFinish: 'is-franchise-pick1',
    accent: '#fef08a',
    accentHex: 0xfef08a,
    secondary: '#38bdf8',
    secondaryHex: 0x38bdf8,
    glow: 'rgba(254, 240, 138, 0.62)',
    flareLeftHex: 0xfef08a,
    flareRightHex: 0x38bdf8,
    intensity: 1.0,
  },
  wonderkid: {
    id: 'wonderkid',
    label: 'WONDERKID WALKOUT',
    chipLabel: 'WUNDERKIND',
    cardFinish: 'is-wonderkid',
    accent: '#34d399',
    accentHex: 0x34d399,
    secondary: '#fde047',
    secondaryHex: 0xfde047,
    glow: 'rgba(52, 211, 153, 0.56)',
    flareLeftHex: 0x34d399,
    flareRightHex: 0xfde047,
    intensity: 0.96,
  },
  'icon-holo': {
    id: 'icon-holo',
    label: 'ICON WALKOUT',
    chipLabel: '90+ HOLO',
    cardFinish: 'is-holo-90',
    accent: '#fde047',
    accentHex: 0xfde047,
    secondary: '#38bdf8',
    secondaryHex: 0x38bdf8,
    glow: 'rgba(253, 224, 71, 0.56)',
    flareLeftHex: 0xfbbf24,
    flareRightHex: 0x38bdf8,
    intensity: 1.0,
  },
  'walkout-elite': {
    id: 'walkout-elite',
    label: 'ELITE WALKOUT',
    chipLabel: 'GOLD RARE',
    cardFinish: 'is-gold-rare',
    accent: '#facc15',
    accentHex: 0xfacc15,
    secondary: '#60a5fa',
    secondaryHex: 0x60a5fa,
    glow: 'rgba(250, 204, 21, 0.48)',
    flareLeftHex: 0xf59e0b,
    flareRightHex: 0xfacc15,
    intensity: 0.88,
  },
  'gold-board': {
    id: 'gold-board',
    label: 'DRAFT WALKOUT',
    chipLabel: 'COBALT PRO',
    cardFinish: 'is-cobalt-pro',
    accent: '#60a5fa',
    accentHex: 0x60a5fa,
    secondary: '#e2e8f0',
    secondaryHex: 0xe2e8f0,
    glow: 'rgba(96, 165, 250, 0.42)',
    flareLeftHex: 0x60a5fa,
    flareRightHex: 0xeab308,
    intensity: 0.74,
  },
});

export function getWalkoutTier(rating, meta = {}) {
  const value = Number(rating) || 0;
  const safeMeta = meta && typeof meta === 'object' ? meta : {};
  const pickNumber = Number(safeMeta.pickNumber) || 0;
  const age = Number(safeMeta.age) || 0;
  const potential = Number(safeMeta.potential) || 0;
  const isGeneratedTalent = Boolean(safeMeta.isGeneratedTalent);

  if (pickNumber === 1 && value >= 88) {
    return { ...TIERS['franchise-pick1'] };
  }
  if (isGeneratedTalent || (age > 0 && age <= 21 && (potential >= 86 || value >= 84))) {
    return { ...TIERS.wonderkid };
  }
  if (value >= 90) return { ...TIERS['icon-holo'] };
  if (value >= 85) return { ...TIERS['walkout-elite'] };
  return { ...TIERS['gold-board'] };
}

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeColor(value, fallback = '#38bdf8') {
  return /^#[0-9a-fA-F]{6}$/.test(String(value || '').trim()) ? String(value).trim() : fallback;
}

/* ------------------------------------------------------------------ SVG Flags & German Nation Labels (Zero Emojis) */
const FLAG = (body) => `<svg class="dw-flag-svg" viewBox="0 0 60 40" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${body}</svg>`;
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

export function renderNationFlagSvg(nationality) {
  const key = normalizeNation(nationality);
  if (FLAGS[key]) return FLAG(FLAGS[key]);
  const mono = esc((String(nationality || '').replace(/[^A-Za-z]/g, '').slice(0, 3) || 'INT').toUpperCase());
  return `<svg class="dw-flag-svg is-monogram" viewBox="0 0 60 40" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="dwFlagMono" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1e293b"/><stop offset="1" stop-color="#0f172a"/></linearGradient></defs><rect width="60" height="40" fill="url(#dwFlagMono)"/><rect x="1.5" y="1.5" width="57" height="37" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="1.2"/><text x="30" y="26" text-anchor="middle" font-family="Satoshi, General Sans, sans-serif" font-weight="800" font-size="16" fill="#FFFFFF" letter-spacing="1">${mono}</text></svg>`;
}

function positionCode(position) {
  const raw = String(position || 'CM').toUpperCase().split(/[,/ ]/)[0].trim();
  return raw || 'CM';
}

function extractTierMeta(pick, player, profile) {
  return {
    pickNumber: Number(pick?.number) || 0,
    age: Number(player?.age ?? profile?.age) || 0,
    potential: Number(player?.potential ?? profile?.potential ?? player?.pot ?? profile?.pot) || 0,
    isGeneratedTalent: Boolean(
      player?.isGeneratedTalent
      || profile?.isGeneratedTalent
      || player?.isRegen
      || /^regen-/i.test(String(player?.id || pick?.playerId || '')),
    ),
  };
}

function resolveSquadFinishMeta(tier, rating) {
  if (tier.id === 'franchise-pick1') return { finishClass: 'is-franchise-pick1', chipLabel: 'PICK #1' };
  if (tier.id === 'wonderkid') return { finishClass: 'is-wonderkid', chipLabel: 'WUNDERKIND' };
  if (tier.id === 'icon-holo' || rating >= 90) return { finishClass: 'is-holo-90', chipLabel: '90+ HOLO' };
  if (tier.id === 'walkout-elite' || rating >= 84) return { finishClass: 'is-gold-rare', chipLabel: 'GOLD RARE' };
  return { finishClass: 'is-cobalt-pro', chipLabel: 'COBALT PRO' };
}

function resolveShirtNumber(options, profile, player, pick) {
  const raw = options?.shirtNumber ?? player?.shirtNumber ?? profile?.shirtNumber ?? pick?.shirtNumber ?? '';
  const digits = String(raw ?? '').replace(/[^0-9]/g, '').slice(0, 2);
  return digits || '';
}

const STAT_KEYS = Object.freeze(['PAC', 'SHO', 'PAS', 'DRI', 'DEF', 'PHY']);

const FLIP_ICON_SVG = '<svg class="dw-sq-flip-icon" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>';
const CTA_ARROW_SVG = '<svg class="dw-cta-arrow" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m13 6 6 6-6 6"/></svg>';
const JERSEY_SHIELD_SVG = '<svg class="dw-clue-jersey-bg" viewBox="0 0 112 126" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="dwShieldFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#13203d" stop-opacity="0.96"/><stop offset="55%" stop-color="#070d1d" stop-opacity="0.98"/><stop offset="100%" stop-color="#030712" stop-opacity="0.99"/></linearGradient></defs><path d="M16 4h22l4 10c6 4 22 4 28 0l4-10h22l12 18-10 17-6-4v51c0 14-14 25-36 36-22-11-36-22-36-36V35l-6 4-10-17z" fill="url(#dwShieldFill)" stroke="var(--dw-accent)" stroke-width="2" stroke-linejoin="round"/><path d="M24 12h11l3 7c8 5 28 5 36 0l3-7h11l7 11-5 8-5-3v56c0 10-11 19-29 28-18-9-29-18-29-28V28l-5 3-5-8z" fill="none" stroke="rgba(255,255,255,0.16)" stroke-width="1"/></svg>';

function renderClueStepPips(activeStep) {
  return `<span class="dw-clue-pips" aria-hidden="true">${[1, 2, 3].map((step) => `<i class="${step <= activeStep ? 'is-lit' : ''}"></i>`).join('')}</span>`;
}

/* ------------------------------------------------------------------ HTML Builder */
export function buildDraftWalkoutHtml(pick = {}, player = {}, team = {}, league = null, options = {}) {
  let profile = player || {};
  try {
    profile = derivePesProfile(player, league) || player || {};
  } catch {
    profile = player || {};
  }

  const rating = Number(profile.rating ?? player?.rating ?? pick?.rating ?? 75) || 75;
  const tierMeta = extractTierMeta(pick, player, profile);
  const tier = getWalkoutTier(rating, tierMeta);
  const { finishClass, chipLabel } = resolveSquadFinishMeta(tier, rating);

  let theme = {};
  try {
    theme = resolveClubMenuTheme(team) || {};
  } catch {
    theme = {};
  }
  const clubPrimary = safeColor(theme.primary, '#2563eb');
  const clubAccent = safeColor(theme.accent || theme.primary, '#38bdf8');
  const rawPos = positionCode(profile.position || player?.position || pick?.position);
  const pos = esc(rawPos);
  const nationality = profile.nationality || player?.nationality || '';
  const flagSvg = renderNationFlagSvg(nationality);
  const nationText = esc(localizeNationDe(nationality));
  const shirtNum = resolveShirtNumber(options, profile, player, pick);
  const shirtTagHtml = shirtNum ? `<span class="dw-sq-shirt">#${esc(shirtNum)}</span>` : '';

  const hex = profile.hexagon || {};
  const miniStatsHtml = STAT_KEYS.map((key) => {
    const val = Math.round(Number(hex[key]) || 0);
    const isElite = val >= 90;
    return `<span class="dw-sq-mini-stat${isElite ? ' is-elite' : ''}"><i>${key}</i><b>${esc(val > 0 ? val : '--')}</b></span>`;
  }).join('');

  const backStatBarsHtml = STAT_KEYS.map((key, idx) => {
    const rawVal = Math.round(Number(hex[key]) || 0);
    const val = rawVal > 0 ? Math.max(40, Math.min(99, rawVal)) : 70;
    const pct = Math.max(12, Math.min(100, Math.round(((val - 35) / 64) * 100)));
    const elite = val >= 90 ? ' is-elite' : '';
    return `<div class="dw-sq-stat-bar-row"><i>${key}</i><span class="dw-sq-stat-bar-track"><span class="dw-sq-stat-bar-fill${elite}" style="--stat-pct:${pct}%;--bar-delay:${idx * 55}ms"></span></span><b class="${elite ? 'is-elite' : ''}">${esc(rawVal > 0 ? val : '--')}</b></div>`;
  }).join('');

  const playerName = esc(player?.name || pick?.playerName || 'Spieler');
  const originClubRaw = String(profile.originClub || player?.originClub || player?.club || team?.name || 'Super League').trim();
  const originClub = esc(originClubRaw || 'Super League');
  const teamName = esc(team?.name || pick?.teamName || 'Verein');
  const managerName = esc(team?.managerName || pick?.managerName || 'Manager');
  const ageVal = Number(player?.age ?? profile?.age) || 24;
  const potentialVal = Number(player?.potential ?? profile?.potential ?? player?.pot ?? profile?.pot) || 0;
  const footLabel = esc(player?.preferredFoot || profile?.preferredFoot || profile?.foot || 'Rechts');
  const playStyleLabel = esc(player?.playingStyle || profile?.playingStyle || 'Allrounder');

  const frontMetaParts = [originClub, `${esc(ageVal)} J.`, playStyleLabel];
  if (tier.id === 'wonderkid' && potentialVal >= 85) {
    frontMetaParts.splice(2, 0, `POT ${esc(potentialVal)}`);
  }
  const frontMetaText = frontMetaParts.join(' &middot; ');

  const backSubline = [
    `OVR ${esc(rating)}`,
    pos,
    shirtNum ? `#${esc(shirtNum)}` : '',
    potentialVal > rating ? `POT ${esc(potentialVal)}` : '',
  ].filter(Boolean).join(' &middot; ');

  const broadcastByClean = String(options?.broadcastBy || '').trim();
  const livePillHtml = broadcastByClean
    ? `<div class="dw-live-pill" role="status"><span class="dw-live-dot" aria-hidden="true"></span><strong>LIVE WALKOUT</strong><span class="dw-live-sep" aria-hidden="true"></span><em>${esc(broadcastByClean)}</em></div>`
    : '';

  const clueShirtTeaseHtml = shirtNum
    ? `<div class="dw-clue-shirt-badge"><small>TRIKOT</small><b>#${esc(shirtNum)}</b>${JERSEY_SHIELD_SVG}</div>`
    : '';

  const cluePosSub = tier.id === 'franchise-pick1'
    ? `${esc(rating)} OVR &middot; PICK #1`
    : (tier.id === 'wonderkid'
      ? `${esc(rating)} OVR &middot; WUNDERKIND`
      : `${esc(rating)} OVR`);

  const lowerThirdBadgeHtml = broadcastByClean
    ? `<span class="dw-lt-badge"><b>${esc(rating)}</b> OVR &middot; ${pos} &middot; LIVE</span>`
    : (tier.id === 'wonderkid' && potentialVal > rating
      ? `<span class="dw-lt-badge"><b>${esc(rating)}</b> OVR &middot; ${pos} &middot; POT ${esc(potentialVal)}</span>`
      : `<span class="dw-lt-badge"><b>${esc(rating)}</b> OVR &middot; ${pos} &middot; SNAKE DRAFT</span>`);

  const mutedClass = options.muted ? ' is-muted' : '';

  const cssVars = [
    `--dw-accent:${tier.accent}`,
    `--dw-secondary:${tier.secondary}`,
    `--dw-glow:${tier.glow}`,
    `--dw-club:${clubAccent}`,
    `--dw-club-primary:${clubPrimary}`,
  ].join(';');

  const monolithChrome = '<span class="dw-clue-corners" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span class="dw-clue-scanbar" aria-hidden="true"></span><span class="dw-clue-basebar" aria-hidden="true"></span>';

  return `<div class="dw-root" data-act="tunnel" data-phase="tunnel" data-tier="${esc(tier.id)}" style="${cssVars}" role="dialog" aria-modal="true" aria-label="Draft Walkout: ${playerName}">
  <div class="dw-ambient-fallback" aria-hidden="true">
    <div class="dw-fallback-horizon"></div>
    <div class="dw-fallback-floor"></div>
  </div>
  <div class="dw-webgl-stage" data-dw-webgl aria-hidden="true"></div>
  <div class="dw-vignette" aria-hidden="true"></div>

  ${livePillHtml}

  <div class="dw-top-kicker" aria-hidden="true">
    <span class="dw-kicker-line"></span>
    <strong>${esc(tier.label)}</strong>
    <span class="dw-kicker-line is-right"></span>
  </div>

  <div class="dw-clue-stage" aria-live="polite">
    <div class="dw-clue-card" data-clue="nation">
      ${monolithChrome}
      <div class="dw-clue-head">
        <span class="dw-clue-step">01 / 03</span>
        <span class="dw-clue-eyebrow">NATION</span>
        ${renderClueStepPips(1)}
      </div>
      <div class="dw-clue-body dw-clue-flag-wrap">
        <div class="dw-clue-flag-frame">${flagSvg}</div>
      </div>
      <div class="dw-clue-foot">
        <strong class="dw-clue-label">${nationText}</strong>
      </div>
    </div>

    <div class="dw-clue-card" data-clue="position">
      ${monolithChrome}
      <div class="dw-clue-head">
        <span class="dw-clue-step">02 / 03</span>
        <span class="dw-clue-eyebrow">POSITION</span>
        ${renderClueStepPips(2)}
      </div>
      <div class="dw-clue-body dw-clue-pos-wrap" data-pos-len="${rawPos.length}">
        <span class="dw-clue-pos-rule" aria-hidden="true"></span>
        <b>${pos}</b>
        <span class="dw-clue-pos-rule" aria-hidden="true"></span>
      </div>
      <div class="dw-clue-foot">
        <strong class="dw-clue-label">${cluePosSub}</strong>
      </div>
    </div>

    <div class="dw-clue-card" data-clue="club">
      ${monolithChrome}
      <div class="dw-clue-head">
        <span class="dw-clue-step">03 / 03</span>
        <span class="dw-clue-eyebrow">VEREIN</span>
        ${renderClueStepPips(3)}
      </div>
      <div class="dw-clue-body dw-clue-crest-wrap">
        <div class="dw-clue-crest-halo" aria-hidden="true"></div>
        ${renderClubCrest(team, { league, size: 142 })}
        ${clueShirtTeaseHtml ? '<span class="dw-clue-club-sep" aria-hidden="true"></span>' : ''}
        ${clueShirtTeaseHtml}
      </div>
      <div class="dw-clue-foot">
        <strong class="dw-clue-label">${teamName}</strong>
      </div>
    </div>
  </div>

  <div class="dw-hero-stage">
    <div class="dw-shockwave" aria-hidden="true"></div>
    <article class="dw-sq-card ${esc(finishClass)}" data-tier="${esc(tier.id)}">
      <div class="dw-sq-flip-inner">
        <div class="dw-sq-face is-front">
          <div class="dw-sq-holo-foil" aria-hidden="true"></div>
          <div class="dw-sq-sweep" aria-hidden="true"></div>
          <div class="dw-sq-glare" aria-hidden="true"></div>

          <header class="dw-sq-crown">
            <div class="dw-sq-rating-stack">
              <span class="dw-sq-ovr">${esc(rating)}</span>
              <span class="dw-sq-pos">${pos}</span>
              ${shirtTagHtml}
            </div>
            <div class="dw-sq-crown-right">
              <div class="dw-sq-crown-actions">
                <span class="dw-sq-chip">${esc(chipLabel)}</span>
                <button type="button" class="dw-sq-flip-btn" data-dw-flip aria-label="Karte umdrehen" aria-pressed="false">
                  ${FLIP_ICON_SVG}
                  <span>Werte</span>
                </button>
              </div>
              <div class="dw-sq-crown-emblems">
                <span class="dw-sq-flag">${flagSvg}</span>
                <span class="dw-sq-crest">${renderClubCrest(team, { league, size: 34 })}</span>
              </div>
            </div>
          </header>

          <div class="dw-sq-portrait-stage">
            <div class="dw-sq-watermark" aria-hidden="true">${renderClubCrest(team, { league, size: 224 })}</div>
            <div class="dw-sq-portrait-halo" aria-hidden="true"></div>
            ${renderPlayerPortrait(profile, { className: 'dw-sq-portrait', size: 280, alt: player?.name || pick?.playerName })}
          </div>

          <div class="dw-sq-nameplate">
            <strong class="dw-sq-name" title="${playerName}">${playerName}</strong>
            <span class="dw-sq-meta">${frontMetaText}</span>
          </div>

          <div class="dw-sq-mini-stats" aria-label="Kernattribute">
            ${miniStatsHtml}
          </div>
        </div>

        <div class="dw-sq-face is-back">
          <div class="dw-sq-holo-foil" aria-hidden="true"></div>
          <div class="dw-sq-glare" aria-hidden="true"></div>

          <header class="dw-sq-back-head">
            <div class="dw-sq-back-identity">
              <strong class="dw-sq-back-name">${playerName}</strong>
              <small>${backSubline}</small>
            </div>
            <div class="dw-sq-back-emblems">
              <span class="dw-sq-back-flag">${flagSvg}</span>
              <span class="dw-sq-back-crest">${renderClubCrest(team, { league, size: 34 })}</span>
            </div>
          </header>

          <div class="dw-sq-back-section-label">
            <span>KERNATTRIBUTE</span>
            <em>${esc(chipLabel)}</em>
          </div>

          <div class="dw-sq-back-bars">
            ${backStatBarsHtml}
          </div>

          <div class="dw-sq-back-meta-grid">
            <div class="dw-sq-back-tile">
              <span>ALTER</span>
              <strong>${esc(ageVal)} Jahre${potentialVal > rating ? ` &middot; POT ${esc(potentialVal)}` : ''}</strong>
            </div>
            <div class="dw-sq-back-tile">
              <span>STARKER FUSS</span>
              <strong>${footLabel}</strong>
            </div>
            <div class="dw-sq-back-tile">
              <span>SPIELSTIL</span>
              <strong>${playStyleLabel}</strong>
            </div>
            <div class="dw-sq-back-tile">
              <span>HERKUNFT</span>
              <strong>${originClub}</strong>
            </div>
          </div>

          <button type="button" class="dw-sq-flip-back-btn" data-dw-flip aria-label="Vorderseite anzeigen" aria-pressed="true">
            ${FLIP_ICON_SVG}
            <span>Vorderseite</span>
          </button>
        </div>
      </div>
    </article>
  </div>

  <div class="dw-lower-third">
    <span class="dw-lt-crest">${renderClubCrest(team, { league, size: 42 })}</span>
    <div class="dw-lt-meta">
      <small>PICK #${esc(pick?.number ?? 1)} &middot; RUNDE ${esc(pick?.round ?? 1)}${shirtNum ? ` &middot; #${esc(shirtNum)}` : ''}</small>
      <strong>${teamName}</strong>
      <em>${managerName}</em>
    </div>
    ${lowerThirdBadgeHtml}
  </div>

  <div class="dw-impact-flash" aria-hidden="true"></div>

  <div class="dw-top-controls">
    <button type="button" class="dw-ctrl-btn dw-mute-btn${mutedClass}" data-dw-mute aria-label="Ton umschalten">
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M11 5L6 9H2v6h4l5 4z"/>
        <path class="dw-mute-waves" d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>
        <path class="dw-mute-x" d="M16 9l6 6M22 9l-6 6"/>
      </svg>
    </button>
    <button type="button" class="dw-ctrl-btn dw-skip-btn" data-dw-close>&Uuml;berspringen <kbd>ESC</kbd></button>
  </div>

  <button type="button" class="dw-cta-btn" data-dw-close><span>Weiter zum Draft</span>${CTA_ARROW_SVG}</button>
</div>`;
}

/* ------------------------------------------------------------------ Mount Controller */
const MUTE_KEY = 'sl-draft-walkout-muted';

function readMuted() {
  try {
    return globalThis.localStorage?.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

function resolveActFromElapsed(ms) {
  const T = WALKOUT_TIMELINE_MS;
  if (ms >= T.settle) return 'settle';
  if (ms >= T.reveal) return 'reveal';
  if (ms >= T.club) return 'club';
  if (ms >= T.position) return 'position';
  if (ms >= T.nation) return 'nation';
  if (ms >= T.doors) return 'doors';
  return 'tunnel';
}

function resolveActStartMs(act) {
  const T = WALKOUT_TIMELINE_MS;
  if (act === 'settle') return T.settle;
  if (act === 'reveal') return T.reveal;
  if (act === 'club') return T.club;
  if (act === 'position') return T.position;
  if (act === 'nation') return T.nation;
  if (act === 'doors') return T.doors;
  return 0;
}

export function mountDraftWalkoutOverlay(
  rootEl,
  {
    pick,
    player,
    team,
    league = null,
    shirtNumber = '',
    initialElapsedMs = 0,
    broadcastBy = '',
    onClose = () => {},
  } = {},
) {
  const noopCtrl = { close() {}, isOpen: () => false, getPhase: () => '', seekTo() {}, flipCard: () => false };
  if (!rootEl) return noopCtrl;

  const reduced = Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const audio = createWalkoutAudioKit(readMuted());

  rootEl.innerHTML = buildDraftWalkoutHtml(pick, player, team, league, {
    muted: audio.isMuted(),
    shirtNumber,
    broadcastBy,
  });
  const root = rootEl.querySelector('.dw-root');
  if (!root) return noopCtrl;

  let profile = player || {};
  try {
    profile = derivePesProfile(player, league) || player || {};
  } catch {
    profile = player || {};
  }
  const rating = Number(profile.rating ?? player?.rating ?? pick?.rating ?? 75) || 75;
  const tierMeta = extractTierMeta(pick, player, profile);
  const tier = getWalkoutTier(rating, tierMeta);

  let clubTheme = { primary: '#2563eb', secondary: '#0e1f47', accent: '#38bdf8' };
  try {
    clubTheme = resolveClubMenuTheme(team) || clubTheme;
  } catch {
    // fallback palette
  }

  let open = true;
  let rafId = 0;
  let startPerf = 0;
  const startOffsetMs = Math.max(0, Number(initialElapsedMs) || 0);
  let manualMs = typeof globalThis.__dwFixedMs === 'number' ? globalThis.__dwFixedMs : null;
  let currentAct = '';
  let flaresSounded = startOffsetMs >= WALKOUT_TIMELINE_MS.flares;

  const webglMount = root.querySelector('[data-dw-webgl]');
  const scene3d = reduced
    ? null
    : createWalkout3DScene(webglMount, {
      tier,
      clubTheme,
      isPickOne: Number(pick?.number) === 1 || tier.id === 'franchise-pick1',
      timelineMs: WALKOUT_TIMELINE_MS,
    });

  const flashEl = root.querySelector('.dw-impact-flash');
  const cardEl = root.querySelector('.dw-sq-card');
  const flipButtons = Array.from(root.querySelectorAll('[data-dw-flip]'));

  const triggerFlash = (strength = 0.48) => {
    if (!flashEl || manualMs !== null) return;
    flashEl.style.setProperty('--dw-flash-alpha', String(strength));
    flashEl.classList.remove('is-active');
    void flashEl.offsetWidth;
    flashEl.classList.add('is-active');
  };

  const flipCard = (force) => {
    if (!cardEl || !open) return false;
    const nextFlipped = typeof force === 'boolean'
      ? force
      : !cardEl.classList.contains('is-flipped');
    cardEl.classList.toggle('is-flipped', nextFlipped);
    for (const btn of flipButtons) {
      btn.setAttribute('aria-pressed', nextFlipped ? 'true' : 'false');
    }
    return nextFlipped;
  };

  const applyElapsed = (ms, { isInitialSync = false, isSeek = false } = {}) => {
    if (!open) return;
    const safeMs = Math.max(0, Number(ms) || 0);
    scene3d?.update(safeMs);
    const nextAct = resolveActFromElapsed(safeMs);

    if (isSeek) {
      const actElapsed = Math.max(0, safeMs - resolveActStartMs(nextAct));
      root.classList.add('is-manual-seek');
      root.style.setProperty('--dw-act-delay', `-${Math.round(actElapsed)}ms`);
    } else if (isInitialSync && startOffsetMs > 0) {
      const actElapsed = Math.max(0, safeMs - resolveActStartMs(nextAct));
      root.style.setProperty('--dw-act-delay', `-${Math.round(actElapsed)}ms`);
    }

    if (!flaresSounded && safeMs >= WALKOUT_TIMELINE_MS.flares) {
      flaresSounded = true;
      if (manualMs === null) audio.playFlares?.();
    }

    if (nextAct !== currentAct) {
      currentAct = nextAct;
      root.dataset.act = nextAct;
      root.dataset.phase = nextAct === 'position' ? 'pos' : nextAct;
      if (!isSeek && !isInitialSync) {
        root.style.setProperty('--dw-act-delay', '0ms');
      }
      if (manualMs === null) {
        audio.onAct?.(nextAct);
        if (!isInitialSync) {
          if (nextAct === 'doors') triggerFlash(0.32);
          else if (nextAct === 'nation' || nextAct === 'position' || nextAct === 'club') triggerFlash(0.22);
          else if (nextAct === 'reveal') triggerFlash(0.68);
        }
      }
    }
  };

  const close = () => {
    if (!open) return;
    open = false;
    if (rafId) globalThis.cancelAnimationFrame?.(rafId);
    globalThis.removeEventListener?.('keydown', onKeyDown, true);
    root.removeEventListener('pointermove', onPointerMove);
    root.removeEventListener('pointerleave', onPointerLeave);
    if (globalThis.__dwActiveController?.close === close) {
      globalThis.__dwActiveController = null;
    }
    scene3d?.destroy();
    audio.destroy();
    rootEl.innerHTML = '';
    try {
      onClose();
    } catch (err) {
      console.error(err);
    }
  };

  const onKeyDown = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if ((event.key === 'f' || event.key === 'F') && (currentAct === 'reveal' || currentAct === 'settle')) {
      event.preventDefault();
      event.stopPropagation();
      flipCard();
      return;
    }
    if ((event.key === 'Enter' || event.key === ' ') && (currentAct === 'reveal' || currentAct === 'settle')) {
      const activeEl = globalThis.document?.activeElement;
      if (activeEl && activeEl.closest?.('[data-dw-flip], [data-dw-mute]')) return;
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  };
  globalThis.addEventListener?.('keydown', onKeyDown, true);

  const onPointerMove = (event) => {
    if (!cardEl || (currentAct !== 'reveal' && currentAct !== 'settle')) return;
    const rect = cardEl.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = Math.max(-1, Math.min(1, (event.clientX - (rect.left + rect.width / 2)) / (rect.width * 0.85)));
    const ny = Math.max(-1, Math.min(1, (event.clientY - (rect.top + rect.height / 2)) / (rect.height * 0.85)));
    const xPct = Math.max(0, Math.min(100, ((event.clientX - rect.left) / rect.width) * 100));
    const yPct = Math.max(0, Math.min(100, ((event.clientY - rect.top) / rect.height) * 100));
    const angle = Math.round(114 + ((xPct - 50) * 0.9) + ((yPct - 50) * 0.5));
    cardEl.style.setProperty('--dw-tilt-x', `${(-ny * 9).toFixed(2)}deg`);
    cardEl.style.setProperty('--dw-tilt-y', `${(nx * 11).toFixed(2)}deg`);
    cardEl.style.setProperty('--dw-glare-x', `${xPct.toFixed(1)}%`);
    cardEl.style.setProperty('--dw-glare-y', `${yPct.toFixed(1)}%`);
    cardEl.style.setProperty('--holo-x', `${xPct.toFixed(1)}%`);
    cardEl.style.setProperty('--holo-y', `${yPct.toFixed(1)}%`);
    cardEl.style.setProperty('--holo-angle', `${angle}deg`);
  };

  const onPointerLeave = () => {
    cardEl?.style.setProperty('--dw-tilt-x', '0deg');
    cardEl?.style.setProperty('--dw-tilt-y', '0deg');
  };

  root.addEventListener('pointermove', onPointerMove);
  root.addEventListener('pointerleave', onPointerLeave);

  for (const btn of flipButtons) {
    btn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      flipCard();
    });
  }

  root.querySelectorAll('[data-dw-close]').forEach((btn) => {
    btn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      close();
    });
  });

  root.querySelector('[data-dw-mute]')?.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    const nextMuted = !audio.isMuted();
    audio.setMuted(nextMuted);
    event.currentTarget.classList.toggle('is-muted', nextMuted);
    try {
      globalThis.localStorage?.setItem(MUTE_KEY, nextMuted ? '1' : '0');
    } catch { /* ignore */ }
  });

  const controller = {
    close,
    isOpen: () => open,
    getPhase: () => root.dataset.phase,
    seekTo(ms) {
      manualMs = Math.max(0, Number(ms) || 0);
      if (rafId) {
        globalThis.cancelAnimationFrame?.(rafId);
        rafId = 0;
      }
      applyElapsed(manualMs, { isSeek: true });
    },
    flipCard,
  };
  globalThis.__dwActiveController = controller;

  if (reduced) {
    root.classList.add('is-reduced');
    root.dataset.act = 'settle';
    root.dataset.phase = 'settle';
    currentAct = 'settle';
    return controller;
  }

  audio.resume();
  const initialMs = manualMs !== null ? manualMs : startOffsetMs;
  const tick = (now) => {
    if (!open) return;
    if (!startPerf) startPerf = now;
    const elapsed = manualMs !== null ? manualMs : (startOffsetMs + (now - startPerf));
    applyElapsed(elapsed);
    rafId = globalThis.requestAnimationFrame(tick);
  };
  applyElapsed(initialMs, { isInitialSync: startOffsetMs > 0, isSeek: manualMs !== null });
  rafId = globalThis.requestAnimationFrame(tick);

  return controller;
}
