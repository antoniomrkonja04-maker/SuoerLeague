import { CLUB_CREST_MAP, normalizeClubName } from './club-crests.mjs';

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

const DEFAULT_PALETTE = Object.freeze({
  primary: '#2563EB',
  secondary: '#0E1F47',
  accent: '#E8FF00',
});

const CLUB_BY_NAME = (() => {
  const map = Object.create(null);
  for (const entry of Object.values(CLUB_CREST_MAP)) {
    const key = normalizeClubName(entry.name);
    if (key) map[key] = entry;
    for (const alias of entry.aliases || []) {
      const aKey = normalizeClubName(alias);
      if (aKey && !map[aKey]) map[aKey] = entry;
    }
  }
  return Object.freeze(map);
})();

function cleanHex(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  return HEX_RE.test(trimmed) ? trimmed.toUpperCase() : '';
}

export function hexToRgb(hex) {
  const safe = cleanHex(hex) || '#2563EB';
  return [
    parseInt(safe.slice(1, 3), 16),
    parseInt(safe.slice(3, 5), 16),
    parseInt(safe.slice(5, 7), 16),
  ];
}

export function rgbToHex(r, g, b) {
  const clamp = (n) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${[clamp(r), clamp(g), clamp(b)].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

export function mixHex(hexA, hexB, ratio = 0.5) {
  const t = Math.max(0, Math.min(1, Number(ratio) || 0));
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  return rgbToHex(
    r1 + (r2 - r1) * t,
    g1 + (g2 - g1) * t,
    b1 + (b2 - b1) * t,
  );
}

export function relativeLuminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(hexA, hexB) {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

function colorSaturation(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === 0) return 0;
  return (max - min) / max;
}

function isNearWhite(hex) {
  return relativeLuminance(hex) > 0.78 && colorSaturation(hex) < 0.22;
}

function isNearBlack(hex) {
  return relativeLuminance(hex) < 0.055;
}

function ensureDarkBgReadable(hex, minContrast = 4.2) {
  let current = cleanHex(hex) || '#3B82F6';
  for (let i = 0; i < 8; i += 1) {
    if (contrastRatio(current, '#060B16') >= minContrast) return current;
    current = mixHex(current, '#FFFFFF', 0.22);
  }
  return current;
}

function pickContrastingInk(bgHex) {
  const darkInk = '#06090F';
  const lightInk = '#FFFFFF';
  return contrastRatio(bgHex, darkInk) >= contrastRatio(bgHex, lightInk) ? darkInk : lightInk;
}

function lookupCanonicalClubEntry(team) {
  if (!team || typeof team !== 'object') return null;
  if (team.id && CLUB_CREST_MAP[team.id]) return CLUB_CREST_MAP[team.id];
  const byName = CLUB_BY_NAME[normalizeClubName(team.name || team.teamName || '')];
  return byName || null;
}

/**
 * Resolves a complete, WCAG-contrast-safe dynamic menu & halftone theme for any club.
 * Honors user-customized `team.primaryColor` / `team.secondaryColor` first, then falls
 * back to the canonical 70-club crest color database, then Super League defaults.
 * @param {object | null | undefined} team
 */
export function resolveClubMenuTheme(team) {
  const canonical = lookupCanonicalClubEntry(team);
  const rawPrimary = cleanHex(team?.primaryColor) || canonical?.primary || DEFAULT_PALETTE.primary;
  const rawSecondary = cleanHex(team?.secondaryColor) || canonical?.secondary || DEFAULT_PALETTE.secondary;
  const rawAccent = cleanHex(team?.accentColor) || canonical?.accent || '';

  // Choose the signature chromatic primary for surfaces & badges (handling white/black kits cleanly)
  let primary = rawPrimary;
  let secondary = rawSecondary;
  let accent = rawAccent;

  if (isNearWhite(rawPrimary)) {
    // e.g. Real Madrid (#F8FAFC / #1D428A / #FEBE10) or VfB Stuttgart (#FFFFFF / #E32219 / #FACC15)
    if (!isNearBlack(rawSecondary) && !isNearWhite(rawSecondary)) {
      primary = rawSecondary;
      secondary = rawPrimary;
    } else if (accent && !isNearWhite(accent) && !isNearBlack(accent)) {
      primary = accent;
    }
  } else if (isNearBlack(rawPrimary)) {
    // e.g. Juventus (#111111 / #FFFFFF / #D4AF37) or Newcastle (#111111 / #FFFFFF / #41B6E6)
    if (accent && !isNearBlack(accent) && !isNearWhite(accent)) {
      primary = accent;
    } else if (!isNearBlack(rawSecondary)) {
      primary = rawSecondary;
    }
  }

  // Pick a vibrant, high-contrast luminous accent for active nav bar, Continue button & brand highlights
  let menuAccent = '';
  if (isNearWhite(rawPrimary) && accent && !isNearBlack(accent) && !isNearWhite(accent)) {
    menuAccent = accent;
  } else if (isNearBlack(rawPrimary) && accent && !isNearBlack(accent) && !isNearWhite(accent)) {
    menuAccent = accent;
  } else if (!isNearBlack(primary) && !isNearWhite(primary) && relativeLuminance(primary) >= 0.14) {
    menuAccent = primary;
  } else if (accent && !isNearBlack(accent) && !isNearWhite(accent)) {
    menuAccent = accent;
  } else if (!isNearBlack(secondary) && !isNearWhite(secondary)) {
    menuAccent = secondary;
  } else {
    menuAccent = primary;
  }

  menuAccent = ensureDarkBgReadable(menuAccent, 3.6);
  const menuAccentInk = pickContrastingInk(menuAccent);

  // Build deep club-tinted surface & luminous mid-tone for the sidebar and WebGL2 halftone ramp
  const deepBase = !isNearWhite(rawSecondary) && !isNearBlack(rawSecondary)
    ? rawSecondary
    : (!isNearWhite(primary) ? primary : '#10244D');
  const clubDeep = mixHex('#050914', deepBase, 0.42);
  const clubMid = mixHex('#091122', primary, 0.72);
  const clubPeak = mixHex(menuAccent, '#FFFFFF', relativeLuminance(menuAccent) > 0.65 ? 0.08 : 0.18);
  const clubBridge = mixHex('#9AA5B8', primary, 0.25);

  const halftoneColors = [
    mixHex('#040710', deepBase, 0.22),
    mixHex('#081022', deepBase, 0.48),
    clubMid,
    clubBridge,
    menuAccent,
    clubPeak,
  ];

  return {
    teamId: team?.id || 'default',
    teamName: team?.name || 'Super League',
    primary: ensureDarkBgReadable(primary, 3.2),
    primaryRgb: hexToRgb(ensureDarkBgReadable(primary, 3.2)).join(', '),
    secondary: cleanHex(secondary) || DEFAULT_PALETTE.secondary,
    secondaryRgb: hexToRgb(cleanHex(secondary) || DEFAULT_PALETTE.secondary).join(', '),
    accent: menuAccent,
    accentRgb: hexToRgb(menuAccent).join(', '),
    accentInk: menuAccentInk,
    deep: clubDeep,
    deepRgb: hexToRgb(clubDeep).join(', '),
    peak: clubPeak,
    halftoneColors,
  };
}

/**
 * Applies the resolved club theme CSS custom properties onto `documentElement`.
 * Safe no-op in Node.js environments without a DOM.
 */
export function applyClubThemeCssVars(theme, doc = typeof document !== 'undefined' ? document : null) {
  const rootStyle = doc?.documentElement?.style;
  if (!rootStyle || !theme) return false;
  rootStyle.setProperty('--club-primary', theme.primary);
  rootStyle.setProperty('--club-primary-rgb', theme.primaryRgb);
  rootStyle.setProperty('--club-secondary', theme.secondary);
  rootStyle.setProperty('--club-secondary-rgb', theme.secondaryRgb);
  rootStyle.setProperty('--club-accent', theme.accent);
  rootStyle.setProperty('--club-accent-rgb', theme.accentRgb);
  rootStyle.setProperty('--club-accent-ink', theme.accentInk);
  rootStyle.setProperty('--club-deep', theme.deep);
  rootStyle.setProperty('--club-deep-rgb', theme.deepRgb);
  rootStyle.setProperty('--club-peak', theme.peak);
  return true;
}
