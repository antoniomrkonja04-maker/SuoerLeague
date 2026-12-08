// SUPER LEAGUE — Cinema-Grade Broadcast "HERE WE GO / DEAL DONE" Reveal Engine
// 4-Act Motion Showreel SVG + Live HTML/SVG/CSS Stage + Pre-Sign Contract Preview + Cutout Portraits + 90+ OVR Holo Prism + Cinematic Web Audio Score

import { renderPlayerPortrait } from './player-faces.mjs';

const W = 1920;
const H = 1080;
const CX = 960;
const CY = 540;

export const SHOWREEL_DURATION = 15.0;

export const DEFAULT_DEAL_SIGNATURE_PATH =
  'M 14 66 C 34 18, 54 14, 68 58 C 80 86, 102 18, 128 32 C 148 42, 156 66, 180 44 C 206 20, 232 18, 254 52 C 272 76, 304 30, 344 38';

const COL = Object.freeze({
  obsidian: '#030816',
  obsidianElevated: '#061028',
  navy: '#0b2252',
  cobaltDeep: '#0b2252',
  cobalt: '#1d4ed8',
  cobaltBright: '#2563eb',
  ice: '#38bdf8',
  volt: '#e8ff00',
  voltSoft: '#d4eb00',
  white: '#f8fafc',
  muted: '#94a3b8',
  prismPink: '#f0abfc',
  prismCyan: '#67e8f9',
  prismGold: '#fde047',
});

const CONFETTI_PALETTE = Object.freeze([
  '#e8ff00',
  '#2563eb',
  '#38bdf8',
  '#f8fafc',
  '#fde047',
  '#60a5fa',
]);

const HOLO_CONFETTI_PALETTE = Object.freeze([
  '#e8ff00',
  '#67e8f9',
  '#f0abfc',
  '#fde047',
  '#38bdf8',
  '#f8fafc',
]);

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a, b, u) {
  return a + (b - a) * u;
}

function easeOutCubic(u) {
  const c = clamp(u, 0, 1);
  return 1 - (1 - c) ** 3;
}

function easeOutExpo(u) {
  const c = clamp(u, 0, 1);
  return c >= 1 ? 1 : 1 - 2 ** (-10 * c);
}

function spring(dt, omega = 22.0, zeta = 0.82) {
  if (dt <= 0) return 0;
  const wd = omega * Math.sqrt(Math.max(0.001, 1 - zeta * zeta));
  const env = Math.exp(-zeta * omega * dt);
  return clamp(1 - env * (Math.cos(wd * dt) + ((zeta * omega) / wd) * Math.sin(wd * dt)), 0, 1.06);
}

function springVelocity(dt, omega = 22.0, zeta = 0.82) {
  if (dt <= 0 || dt > 1.0) return 0;
  const eps = 0.002;
  return Math.abs(spring(dt + eps, omega, zeta) - spring(dt, omega, zeta)) / eps;
}

function escapeHtml(value = '') {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[ch]);
}

function escapeXml(value = '') {
  return escapeHtml(value);
}

function sanitizeSvgPath(rawPath) {
  const candidate = String(rawPath ?? '').trim();
  if (!candidate) return DEFAULT_DEAL_SIGNATURE_PATH;
  if (!/^[MmLlHhVvCcSsQqTtAaZz0-9.,\s+-]+$/.test(candidate)) {
    return DEFAULT_DEAL_SIGNATURE_PATH;
  }
  if (!/^[Mm]/.test(candidate)) {
    return DEFAULT_DEAL_SIGNATURE_PATH;
  }
  return candidate;
}

function sanitizeColor(rawColor, fallback) {
  const trimmed = String(rawColor ?? '').trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(trimmed)) return trimmed;
  return fallback;
}

function shortPosition(pos = 'CM') {
  const token = String(pos || 'CM').split(/[,\s/]+/)[0].trim().toUpperCase();
  return token.slice(0, 4) || 'CM';
}

function deriveClubCode(name = '') {
  const clean = String(name || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim();
  if (!clean) return 'SLF';
  const skip = new Set(['FC', 'CF', 'SC', 'AC', 'AS', 'SS', 'SSC', 'SV', 'TSV', 'VFB', 'VFL', 'RB', 'OGC', 'LOSC', 'CD', 'UD', 'RC', 'RCD']);
  const words = clean.split(/\s+/).filter(Boolean);
  const meaningful = words.filter((w) => !skip.has(w.toUpperCase()));
  const baseWords = meaningful.length > 0 ? meaningful : words;
  if (baseWords.length >= 2) {
    return (baseWords[0].slice(0, 2) + baseWords[1].slice(0, 1)).toUpperCase();
  }
  return baseWords[0].slice(0, 3).toUpperCase().padEnd(3, 'X');
}

function deriveShirtNumber(name = '', pos = 'CM') {
  const p = shortPosition(pos);
  const posDefaults = {
    GK: 1, TW: 1,
    RB: 2, RV: 2, LB: 3, LV: 3,
    CB: 4, IV: 4, CDM: 6, ZDM: 6,
    RW: 7, RF: 7, RM: 7,
    CM: 8, ZM: 8,
    ST: 9, MS: 9, CF: 9,
    CAM: 10, ZOM: 10,
    LW: 11, LF: 11, LM: 11,
  };
  if (posDefaults[p]) return posDefaults[p];
  let hash = 0;
  const s = String(name || 'PRO');
  for (let i = 0; i < s.length; i += 1) {
    hash = (hash * 31 + s.charCodeAt(i)) % 89;
  }
  return 10 + (hash % 80);
}

function formatGermanDecimal(num, digits = 1) {
  const n = Number(num);
  if (!Number.isFinite(n)) return (0).toFixed(digits).replace('.', ',');
  return n.toFixed(digits).replace('.', ',');
}

function formatFeeDisplay(feeValue) {
  const n = Math.max(0, Number(feeValue) || 0);
  if (n <= 0.001) return 'Ablösefrei';
  return `${formatGermanDecimal(n, 1)} Mio. €`;
}

function extractBaseYear(deal = {}) {
  const candidates = [deal?.signedAt, deal?.completedAt, deal?.date, deal?.currentDate, deal?.season];
  for (const raw of candidates) {
    const match = String(raw ?? '').match(/(20\d{2})/);
    if (match) return Number(match[1]);
  }
  return 2026;
}

function resolveContractUntil(deal = {}, years = 4) {
  const explicit = Number(deal?.contractUntil ?? deal?.untilYear);
  if (Number.isFinite(explicit) && explicit >= 2025 && explicit <= 2060) {
    return Math.round(explicit);
  }
  return extractBaseYear(deal) + years;
}

/**
 * Maps normalized progress [0, 1] into one of the 4 broadcast reveal acts.
 * - Act 1 (0.00 - 0.25): Stadium tunnel spotlight sweep & breaking ticker
 * - Act 2 (0.25 - 0.55): Cutout player portrait & 90+ OVR Holo Prism Burst
 * - Act 3 (0.55 - 0.80): Transfer fee/contract counter, club arrow & ink signature
 * - Act 4 (0.80 - 1.00): DEAL DONE stamp slam, confetti burst & hero lockup
 *
 * @param {number} rawProgress
 * @returns {{ act: 1|2|3|4, key: string, label: string, progress: number, actProgress: number }}
 */
export function getDealDoneAct(rawProgress = 0) {
  const progress = clamp(Number(rawProgress) || 0, 0, 1);
  if (progress < 0.25) {
    return {
      act: 1,
      key: 'tunnel',
      label: 'TUNNEL SPOTLIGHT',
      progress,
      actProgress: clamp(progress / 0.25, 0, 1),
    };
  }
  if (progress < 0.55) {
    return {
      act: 2,
      key: 'reveal',
      label: 'PLAYER REVEAL',
      progress,
      actProgress: clamp((progress - 0.25) / 0.3, 0, 1),
    };
  }
  if (progress < 0.8) {
    return {
      act: 3,
      key: 'contract',
      label: 'TRANSFER & SIGNATUR',
      progress,
      actProgress: clamp((progress - 0.55) / 0.25, 0, 1),
    };
  }
  return {
    act: 4,
    key: 'deal-done',
    label: 'DEAL DONE',
    progress,
    actProgress: clamp((progress - 0.8) / 0.2, 0, 1),
  };
}

function normalizeDealContext(deal = {}, player = null, fromTeam = null, toTeam = null) {
  const d = deal && typeof deal === 'object' ? deal : {};
  const p = player && typeof player === 'object' ? player : {};

  const playerName = String(
    p.name || p.playerName || d.playerName || d.player || 'SUPER LEAGUE PRO'
  ).trim() || 'SUPER LEAGUE PRO';
  const position = shortPosition(p.position || d.position || d.pos || 'CM');
  const rawRating = Number(p.rating ?? p.ovr ?? d.rating ?? d.ovr ?? 85);
  const rating = Number.isFinite(rawRating) && rawRating > 0 ? Math.round(rawRating) : 85;
  const isHolo90 = rating >= 90;

  const rawShirt = Number(
    p.shirtNumber ?? p.jerseyNumber ?? p.number ?? d.shirtNumber ?? d.jerseyNumber ?? d.shirt
  );
  const shirtNumber = Number.isFinite(rawShirt) && rawShirt >= 1 && rawShirt <= 99
    ? Math.round(rawShirt)
    : deriveShirtNumber(playerName, position);

  const fromName = String(
    fromTeam?.name || d.sellerTeamName || d.sellerClub || d.fromTeamName || d.seller || 'ABGEBENDER CLUB'
  ).trim() || 'ABGEBENDER CLUB';
  const toName = String(
    toTeam?.name || d.buyerTeamName || d.buyerClub || d.toTeamName || d.buyer || 'SUPER LEAGUE FC'
  ).trim() || 'SUPER LEAGUE FC';

  const fromShort = String(fromTeam?.shortName || d.sellerShort || deriveClubCode(fromName)).toUpperCase().slice(0, 4);
  const toShort = String(toTeam?.shortName || d.buyerShort || deriveClubCode(toName)).toUpperCase().slice(0, 4);

  const rawFee = Number(d.fee ?? d.agreedFee ?? d.transferFee ?? 0);
  const fee = Number.isFinite(rawFee) && rawFee >= 0 ? rawFee : 0;

  const rawSalary = Number(d.salary ?? d.wage ?? 0);
  const salary = Number.isFinite(rawSalary) && rawSalary >= 0 ? rawSalary : 0;

  const rawYears = Number(d.contractYears ?? d.years ?? 4);
  const contractYears = Number.isFinite(rawYears) && rawYears >= 1 ? Math.min(8, Math.round(rawYears)) : 4;
  const contractUntil = resolveContractUntil(d, contractYears);

  const sigPath = sanitizeSvgPath(
    d.signatureSvgPath || d.signaturePath || d.sigPath || d.signatures?.[0]?.svgPath
  );

  const clubPrimary = sanitizeColor(toTeam?.primaryColor || toTeam?.color || d.buyerColor, COL.cobaltBright);
  const clubSecondary = sanitizeColor(toTeam?.secondaryColor || d.buyerAccent, COL.volt);
  const fromPrimary = sanitizeColor(fromTeam?.primaryColor || fromTeam?.color || d.sellerColor, '#334155');

  const portraitSubject = {
    ...p,
    id: p.id || p.playerId || d.playerId || '',
    sourcePlayerId: p.sourcePlayerId || d.sourcePlayerId || '',
    fmUid: p.fmUid || d.fmUid || '',
    eaId: p.eaId || d.eaId || '',
    faceUrl: p.faceUrl || p.avatarUrl || p.cutoutUrl || p.portraitUrl || d.faceUrl || '',
    name: playerName,
    position,
    rating,
  };

  return {
    playerName,
    playerUpper: playerName.toUpperCase(),
    position,
    rating,
    isHolo90,
    shirtNumber,
    fromName,
    fromUpper: fromName.toUpperCase(),
    fromShort,
    toName,
    toUpper: toName.toUpperCase(),
    toShort,
    fee,
    salary,
    contractYears,
    contractUntil,
    sigPath,
    clubPrimary,
    clubSecondary,
    fromPrimary,
    portraitSubject,
    agentName: String(d.agentName || '').trim(),
  };
}

function renderClubShieldSvg(code, primary, accent, { size = 44, silhouette = false } = {}) {
  const safeCode = escapeXml(code);
  const fill = silhouette ? 'rgba(11, 34, 82, 0.72)' : primary;
  const stroke = silhouette ? 'rgba(232, 255, 0, 0.65)' : accent;
  return `
    <svg class="dd-club-shield-svg" width="${size}" height="${size}" viewBox="0 0 64 64" focusable="false" aria-hidden="true">
      <path d="M32 4 L56 13 V31 C56 46 45 55.5 32 60 C19 55.5 8 46 8 31 V13 Z" fill="${fill}" stroke="${stroke}" stroke-width="2.6" />
      <path d="M32 10 L50 17 V31 C50 42 42 49.5 32 53.5 C22 49.5 14 42 14 31 V17 Z" fill="rgba(3, 8, 22, 0.48)" stroke="rgba(248, 250, 252, 0.2)" stroke-width="1.2" />
      <text x="32" y="37" text-anchor="middle" fill="#f8fafc" font-family="'Satoshi', 'Outfit', sans-serif" font-weight="900" font-size="14" letter-spacing="1.2">${safeCode}</text>
    </svg>
  `.trim();
}

function renderStageConfettiHtml(isHolo90 = false) {
  const palette = isHolo90 ? HOLO_CONFETTI_PALETTE : CONFETTI_PALETTE;
  const pieces = [];
  for (let i = 0; i < 28; i += 1) {
    const left = ((i * 37 + 11) % 94) + 3;
    const delay = ((i * 73) % 900) / 1000;
    const duration = 2.1 + ((i * 29) % 14) * 0.12;
    const rot = ((i * 53) % 360) - 180;
    const drift = ((i * 41) % 90) - 45;
    const color = palette[i % palette.length];
    const w = 6 + (i % 4) * 2;
    const h = 11 + (i % 3) * 4;
    pieces.push(
      `<span class="dd-confetti-piece" style="--dd-c-left:${left}%;--dd-c-delay:${delay.toFixed(2)}s;--dd-c-dur:${duration.toFixed(2)}s;--dd-c-rot:${rot}deg;--dd-c-drift:${drift}px;--dd-c-color:${color};--dd-c-w:${w}px;--dd-c-h:${h}px"></span>`
    );
  }
  return pieces.join('');
}

/**
 * Calm, dark-glass contract preview shown BEFORE the manager signs.
 * Displays the player cutout portrait, club crest shields, fee & contract summary,
 * and a clear awaiting-signature notice with ZERO running reveal animation.
 *
 * @param {object} deal
 * @param {object} player
 * @param {{ fromTeam?: object|null, toTeam?: object|null }} options
 * @returns {string}
 */
export function renderDealDonePreSignPreview(deal = {}, player = {}, { fromTeam = null, toTeam = null } = {}) {
  const ctx = normalizeDealContext(deal, player, fromTeam, toTeam);
  const portraitHtml = renderPlayerPortrait(ctx.portraitSubject, {
    className: `dd-presign-portrait${ctx.isHolo90 ? ' is-holo-portrait' : ''}`,
    size: 176,
    alt: ctx.playerName,
  });

  const feeText = formatFeeDisplay(ctx.fee);
  const salaryText = `${formatGermanDecimal(ctx.salary, 1)} Mio. €/Jahr`;
  const durationText = `${ctx.contractYears} ${ctx.contractYears === 1 ? 'Jahr' : 'Jahre'}`;

  return `
    <div class="dd-presign-preview${ctx.isHolo90 ? ' is-holo-90' : ''}"
         data-deal-done-presign="1"
         data-animation-active="0"
         data-holo="${ctx.isHolo90 ? '1' : '0'}"
         style="--dd-club-primary:${ctx.clubPrimary};--dd-club-accent:${ctx.clubSecondary}">
      <header class="dd-presign-header">
        <span class="dd-presign-kicker">VERTRAGSVORSCHAU // AUSSTEHENDE UNTERSCHRIFT</span>
        <span class="dd-presign-status-pill">UNTERSCHRIFT AUSSTEHEND</span>
      </header>

      <div class="dd-presign-body">
        <section class="dd-presign-player-card" aria-label="Spieler-Vorschau">
          <div class="dd-presign-badges">
            <span class="dd-ovr-badge${ctx.isHolo90 ? ' is-holo-ovr-pill' : ''}">
              <span class="dd-ovr-num">${ctx.rating}</span>
              <span class="dd-ovr-label">OVR</span>
            </span>
            <span class="dd-pos-pill">${escapeHtml(ctx.position)}</span>
            <span class="dd-shirt-badge">#${ctx.shirtNumber}</span>
          </div>

          <div class="dd-presign-portrait-frame">
            ${portraitHtml}
          </div>

          <div class="dd-presign-nameplate">
            <span class="dd-presign-eyebrow">${ctx.isHolo90 ? 'WELTKLASSE-TRANSFER · HOLO TIER' : 'VERTRAGSPARTNER'}</span>
            <h3 class="dd-presign-name">${escapeHtml(ctx.playerName)}</h3>
          </div>
        </section>

        <section class="dd-presign-details" aria-label="Vertragszusammenfassung">
          <div class="dd-presign-clubs">
            <div class="dd-presign-club-slot" data-presign-club="from">
              ${renderClubShieldSvg(ctx.fromShort, ctx.fromPrimary, 'rgba(148,184,255,0.4)', { size: 46 })}
              <div class="dd-club-meta">
                <small>ABGEBENDER VEREIN</small>
                <strong>${escapeHtml(ctx.fromName)}</strong>
              </div>
            </div>

            <span class="dd-presign-route-divider" aria-hidden="true">-&gt;</span>

            <div class="dd-presign-club-slot is-destination" data-presign-club="to">
              ${renderClubShieldSvg(ctx.toShort, ctx.clubPrimary, ctx.clubSecondary, { size: 46 })}
              <div class="dd-club-meta">
                <small>ZIELVEREIN</small>
                <strong>${escapeHtml(ctx.toName)}</strong>
              </div>
            </div>
          </div>

          <div class="dd-presign-metrics">
            <div class="dd-presign-metric">
              <small>ABLÖSESUMME</small>
              <strong>${escapeHtml(feeText)}</strong>
            </div>
            <div class="dd-presign-metric">
              <small>VERTRAG BIS</small>
              <strong>${ctx.contractUntil} (${escapeHtml(durationText)})</strong>
            </div>
            <div class="dd-presign-metric">
              <small>JAHRESGEHALT</small>
              <strong>${escapeHtml(salaryText)}</strong>
            </div>
          </div>

          <div class="dd-presign-notice" role="status">
            <span class="dd-presign-notice-dot" aria-hidden="true"></span>
            <span>Unterschrift erforderlich — Deal Done Animation startet nach Bestätigung</span>
          </div>
        </section>
      </div>
    </div>
  `.trim();
}

/**
 * Cinema-grade Broadcast "HERE WE GO / DEAL DONE" HTML+SVG+CSS Stage component.
 * Supports all 4 timeline acts via `progress` in `[0, 1]`:
 * - Act 1 (0.00-0.25): Stadium tunnel spotlight sweep, breaking ticker (`OFFIZIELL · TRANSFER BESTÄTIGT`), club crest silhouette
 * - Act 2 (0.25-0.55): High-impact real cutout player portrait (`renderPlayerPortrait`), 90+ OVR Holo Prism Burst, OVR + pos + #shirt
 * - Act 3 (0.55-0.80): Animated transfer fee & contract counter, origin -> destination kinetic arrow, live ink signature draw
 * - Act 4 (0.80-1.00): Full DEAL DONE stamp slam, neon-volt + cobalt confetti burst, spotlight rays, clean collector hero lockup
 *
 * @param {object} deal
 * @param {object} player
 * @param {{ progress?: number, fromTeam?: object|null, toTeam?: object|null }} options
 * @returns {string}
 */
export function renderDealDoneStage(deal = {}, player = {}, { progress = 0, fromTeam = null, toTeam = null } = {}) {
  const ctx = normalizeDealContext(deal, player, fromTeam, toTeam);
  const phase = getDealDoneAct(progress);
  const { act, key, label, progress: p, actProgress } = phase;

  // Animated fee roll-up in Act 3, locked to full value in Act 4
  const feeRatio = act < 3 ? 0 : act === 3 ? easeOutCubic(actProgress) : 1;
  const displayedFeeVal = ctx.fee * feeRatio;
  const displayedFeeText = ctx.fee <= 0.001
    ? 'Ablösefrei'
    : `${formatGermanDecimal(displayedFeeVal, 1)} Mio. €`;
  const feeContractLine = `${displayedFeeText} · Vertrag bis ${ctx.contractUntil}`;

  // Signature stroke draw: 1000 = hidden, 0 = fully drawn
  const sigDrawRatio = act < 3 ? 0 : act === 3 ? clamp((actProgress - 0.12) / 0.82, 0, 1) : 1;
  const sigDashOffset = Math.round(1000 * (1 - easeOutCubic(sigDrawRatio)));

  const portraitHtml = renderPlayerPortrait(ctx.portraitSubject, {
    className: `dd-player-portrait${ctx.isHolo90 ? ' is-holo-portrait' : ''}`,
    size: 224,
    alt: ctx.playerName,
  });

  const stageClasses = [
    'dd-stage',
    `dd-act-${act}`,
    `dd-phase-${key}`,
    ctx.isHolo90 ? 'is-holo-90' : '',
    act >= 2 ? 'is-hero-revealed' : '',
    act >= 3 ? 'is-contract-revealed' : '',
    act >= 4 ? 'is-deal-stamped' : '',
  ].filter(Boolean).join(' ');

  const actRailItems = [
    { num: 1, tag: '01 TUNNEL' },
    { num: 2, tag: '02 REVEAL' },
    { num: 3, tag: '03 VERTRAG' },
    { num: 4, tag: '04 DEAL DONE' },
  ].map((item) => {
    const stateCls = act > item.num ? 'is-complete' : act === item.num ? 'is-active' : '';
    return `<span class="dd-act-pill ${stateCls}" data-act-step="${item.num}">${item.tag}</span>`;
  }).join('');

  return `
    <div class="${stageClasses}"
         data-deal-done-stage="1"
         data-act="${act}"
         data-phase="${key}"
         data-progress="${p.toFixed(4)}"
         data-holo="${ctx.isHolo90 ? '1' : '0'}"
         data-fee-target="${ctx.fee.toFixed(2)}"
         data-contract-until="${ctx.contractUntil}"
         style="--dd-progress:${p.toFixed(4)};--dd-act-progress:${actProgress.toFixed(4)};--dd-club-primary:${ctx.clubPrimary};--dd-club-accent:${ctx.clubSecondary};--dd-sig-offset:${sigDashOffset}">

      <div class="dd-backdrop" aria-hidden="true">
        <div class="dd-tunnel-grid"></div>
        <div class="dd-spotlight is-left"></div>
        <div class="dd-spotlight is-right"></div>
        <div class="dd-spotlight is-center"></div>
        <div class="dd-sunburst${ctx.isHolo90 ? ' is-holo-burst' : ''}"></div>
        <div class="dd-vignette"></div>
      </div>

      <header class="dd-ticker-bar">
        <span class="dd-ticker-live-pill">
          <span class="dd-live-dot" aria-hidden="true"></span>
          <span>OFFIZIELL · TRANSFER BESTÄTIGT</span>
        </span>
        <span class="dd-ticker-copy">HERE WE GO // ${escapeHtml(ctx.toUpper)} VERPFLICHTET ${escapeHtml(ctx.playerUpper)}</span>
        <span class="dd-ticker-act-badge" data-dd-act-label="1">AKT ${act}/4 · ${label}</span>
      </header>

      <div class="dd-stage-body">
        <section class="dd-act1-tunnel" aria-label="Stadion-Tunnel Intro">
          <div class="dd-tunnel-rings" aria-hidden="true">
            <span class="dd-tunnel-ring r1"></span>
            <span class="dd-tunnel-ring r2"></span>
            <span class="dd-tunnel-ring r3"></span>
          </div>
          <div class="dd-crest-silhouette">
            ${renderClubShieldSvg(ctx.toShort, ctx.clubPrimary, ctx.clubSecondary, { size: 112, silhouette: true })}
            <span class="dd-tunnel-kicker">BREAKING TRANSFER ALERT</span>
            <strong class="dd-tunnel-club">${escapeHtml(ctx.toUpper)}</strong>
          </div>
        </section>

        <div class="dd-hero-lockup">
          <section class="dd-hero-showcase" aria-label="Spieler-Reveal">
            ${ctx.isHolo90 ? `
              <div class="dd-holo-prism-burst" data-holo-prism="1" aria-hidden="true">
                <span class="dd-holo-prism-ring"></span>
                <span class="dd-holo-prism-rays"></span>
                <span class="sd-holo-foil"></span>
                <span class="sd-holo-glare"></span>
              </div>
            ` : ''}

            <div class="dd-hero-badges-top">
              <div class="dd-ovr-badge${ctx.isHolo90 ? ' is-holo-ovr-pill' : ''}" data-dd-ovr="${ctx.rating}">
                <span class="dd-ovr-num">${ctx.rating}</span>
                <span class="dd-ovr-label">OVR</span>
              </div>
              <span class="dd-pos-pill">${escapeHtml(ctx.position)}</span>
              <span class="dd-shirt-badge">#${ctx.shirtNumber}</span>
              ${ctx.isHolo90 ? '<span class="dd-holo-tag sd-holo-icon-badge">90+ HOLO ICON</span>' : ''}
            </div>

            <div class="dd-portrait-pedestal">
              <div class="dd-portrait-aura" aria-hidden="true"></div>
              ${portraitHtml}
              <div class="dd-pedestal-base" aria-hidden="true"></div>
            </div>

            <div class="dd-hero-nameplate">
              <span class="dd-hero-eyebrow">${ctx.isHolo90 ? 'WELTKLASSE-NEUZUGANG · HOLO PRISM' : 'OFFIZIELLER NEUZUGANG'}</span>
              <h3 class="dd-hero-name">${escapeHtml(ctx.playerUpper)}</h3>
            </div>
          </section>

          <section class="dd-transfer-panel" aria-label="Transferdetails und Unterschrift">
            <div class="dd-club-route">
              <div class="dd-club-node is-origin">
                ${renderClubShieldSvg(ctx.fromShort, ctx.fromPrimary, 'rgba(148,184,255,0.45)', { size: 42 })}
                <div class="dd-club-meta">
                  <small>ABGEBENDER VEREIN</small>
                  <strong>${escapeHtml(ctx.fromName)}</strong>
                </div>
              </div>

              <div class="dd-transfer-arrow" aria-hidden="true">
                <span class="dd-arrow-track"></span>
                <svg class="dd-arrow-svg" viewBox="0 0 88 28" focusable="false">
                  <path class="dd-arrow-beam" d="M4 14 H76" stroke="currentColor" stroke-width="3" stroke-linecap="round" />
                  <path class="dd-arrow-chev c1" d="M22 6 L30 14 L22 22" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
                  <path class="dd-arrow-chev c2" d="M42 6 L50 14 L42 22" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
                  <path class="dd-arrow-chev c3" d="M64 5 L76 14 L64 23" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
              </div>

              <div class="dd-club-node is-destination">
                ${renderClubShieldSvg(ctx.toShort, ctx.clubPrimary, ctx.clubSecondary, { size: 42 })}
                <div class="dd-club-meta">
                  <small>NEUER VEREIN</small>
                  <strong>${escapeHtml(ctx.toName)}</strong>
                </div>
              </div>
            </div>

            <div class="dd-fee-card">
              <span class="dd-fee-kicker">ABLÖSESUMME &amp; VERTRAGSLAUFZEIT</span>
              <div class="dd-fee-counter" data-dd-fee-display="1">${escapeHtml(feeContractLine)}</div>
              <div class="dd-fee-subline">
                <span>Gehalt: ${escapeHtml(formatGermanDecimal(ctx.salary, 1))} Mio. €/Jahr</span>
                <span>Laufzeit: ${ctx.contractYears} ${ctx.contractYears === 1 ? 'Jahr' : 'Jahre'}</span>
              </div>
            </div>

            <div class="dd-signature-box">
              <div class="dd-signature-head">
                <span>OFFIZIELLE TINTEN-SIGNATUR</span>
                <span>${escapeHtml(ctx.toShort)} // REGISTRIERT</span>
              </div>
              <svg class="dd-signature-svg" viewBox="0 0 360 92" focusable="false" aria-label="Gezeichnete Vertragsunterschrift">
                <line x1="16" y1="76" x2="344" y2="76" stroke="rgba(148, 184, 255, 0.28)" stroke-width="1.5" stroke-dasharray="4 4" />
                <path class="dd-sig-path"
                      data-dd-sig-path="1"
                      d="${escapeXml(ctx.sigPath)}"
                      pathLength="1000"
                      stroke-dasharray="1000"
                      stroke-dashoffset="${sigDashOffset}"
                      fill="none"
                      stroke="#e8ff00"
                      stroke-width="3.4"
                      stroke-linecap="round"
                      stroke-linejoin="round" />
              </svg>
            </div>
          </section>
        </div>

        <div class="dd-stamp-layer" aria-hidden="${act < 4 ? 'true' : 'false'}">
          <div class="dd-deal-done-stamp">
            <span class="dd-stamp-kicker">HERE WE GO · OFFIZIELL</span>
            <strong class="dd-stamp-title">DEAL DONE</strong>
            <span class="dd-stamp-meta">${escapeHtml(ctx.playerUpper)} -> ${escapeHtml(ctx.toUpper)}</span>
          </div>
        </div>

        <div class="dd-confetti-layer" data-dd-confetti-layer="1" aria-hidden="true">
          ${act >= 4 ? renderStageConfettiHtml(ctx.isHolo90) : ''}
        </div>
      </div>

      <footer class="dd-act-rail">
        <div class="dd-act-pills">${actRailItems}</div>
        <div class="dd-rail-track">
          <span class="dd-rail-fill" data-dd-rail-fill="1" style="transform:scaleX(${p.toFixed(4)})"></span>
        </div>
      </footer>
    </div>
  `.trim();
}

/**
 * Mounts an animated GPU-composited neon-volt + cobalt stadium confetti burst inside a DOM container.
 * Safe no-op in Node/headless environments without DOM.
 *
 * @param {HTMLElement | null} container
 * @param {{ count?: number, isHolo90?: boolean }} options
 * @returns {{ count: number, clear: () => void }}
 */
export function mountDealDoneConfetti(container, { count = 44, isHolo90 = false } = {}) {
  const noop = { count: 0, clear: () => {} };
  if (!container || typeof container !== 'object' || typeof document === 'undefined') {
    return noop;
  }

  const target = typeof container.querySelector === 'function'
    ? (container.querySelector('[data-dd-confetti-layer="1"]') || container)
    : container;

  if (!target || typeof document.createElement !== 'function' || typeof target.appendChild !== 'function') {
    return noop;
  }

  const existing = typeof target.querySelectorAll === 'function'
    ? target.querySelectorAll('.dd-confetti-burst-node')
    : [];
  for (const node of existing) {
    node.remove?.();
  }

  const palette = isHolo90 ? HOLO_CONFETTI_PALETTE : CONFETTI_PALETTE;
  const clampedCount = clamp(Number(count) || 44, 8, 96);
  const wrapper = document.createElement('div');
  wrapper.className = 'dd-confetti-burst-node';
  wrapper.setAttribute('aria-hidden', 'true');

  for (let i = 0; i < clampedCount; i += 1) {
    const piece = document.createElement('span');
    piece.className = 'dd-confetti-piece is-mounted';
    const left = ((i * 29 + 7) % 94) + 3;
    const delay = ((i * 47) % 650) / 1000;
    const dur = 1.9 + ((i * 19) % 15) * 0.11;
    const rot = ((i * 67) % 540) - 270;
    const drift = ((i * 53) % 140) - 70;
    const color = palette[i % palette.length];
    const w = 6 + (i % 4) * 2;
    const h = 10 + (i % 4) * 3;
    piece.style.setProperty('--dd-c-left', `${left}%`);
    piece.style.setProperty('--dd-c-delay', `${delay.toFixed(2)}s`);
    piece.style.setProperty('--dd-c-dur', `${dur.toFixed(2)}s`);
    piece.style.setProperty('--dd-c-rot', `${rot}deg`);
    piece.style.setProperty('--dd-c-drift', `${drift}px`);
    piece.style.setProperty('--dd-c-color', color);
    piece.style.setProperty('--dd-c-w', `${w}px`);
    piece.style.setProperty('--dd-c-h', `${h}px`);
    wrapper.appendChild(piece);
  }

  target.appendChild(wrapper);
  return {
    count: clampedCount,
    clear: () => {
      wrapper.remove?.();
    },
  };
}

/**
 * Updates an already-mounted Deal Done stage element to a new normalized progress [0, 1] at 60fps
 * without tearing down or reloading the cutout portrait `<img>`.
 *
 * @param {HTMLElement | null} rootEl
 * @param {number} progress
 * @param {object} deal
 * @param {object} player
 * @param {{ fromTeam?: object|null, toTeam?: object|null }} options
 */
export function updateDealDoneStageProgress(rootEl, progress, deal = {}, player = {}, { fromTeam = null, toTeam = null } = {}) {
  if (!rootEl || typeof rootEl !== 'object') return null;
  const stage = typeof rootEl.matches === 'function' && rootEl.matches('[data-deal-done-stage="1"]')
    ? rootEl
    : rootEl.querySelector?.('[data-deal-done-stage="1"]');
  if (!stage) return null;

  const phase = getDealDoneAct(progress);
  const { act, key, label, progress: p, actProgress } = phase;
  const ctx = normalizeDealContext(deal, player, fromTeam, toTeam);

  const prevAct = Number(stage.getAttribute?.('data-act') || 0);
  stage.setAttribute?.('data-act', String(act));
  stage.setAttribute?.('data-phase', key);
  stage.setAttribute?.('data-progress', p.toFixed(4));

  if (stage.classList) {
    stage.classList.remove('dd-act-1', 'dd-act-2', 'dd-act-3', 'dd-act-4', 'dd-phase-tunnel', 'dd-phase-reveal', 'dd-phase-contract', 'dd-phase-deal-done');
    stage.classList.add(`dd-act-${act}`, `dd-phase-${key}`);
    stage.classList.toggle('is-hero-revealed', act >= 2);
    stage.classList.toggle('is-contract-revealed', act >= 3);
    stage.classList.toggle('is-deal-stamped', act >= 4);
  }

  const feeRatio = act < 3 ? 0 : act === 3 ? easeOutCubic(actProgress) : 1;
  const displayedFeeText = ctx.fee <= 0.001
    ? 'Ablösefrei'
    : `${formatGermanDecimal(ctx.fee * feeRatio, 1)} Mio. €`;
  const sigDrawRatio = act < 3 ? 0 : act === 3 ? clamp((actProgress - 0.12) / 0.82, 0, 1) : 1;
  const sigDashOffset = Math.round(1000 * (1 - easeOutCubic(sigDrawRatio)));

  if (stage.style?.setProperty) {
    stage.style.setProperty('--dd-progress', p.toFixed(4));
    stage.style.setProperty('--dd-act-progress', actProgress.toFixed(4));
    stage.style.setProperty('--dd-sig-offset', String(sigDashOffset));
  }

  const feeEl = stage.querySelector?.('[data-dd-fee-display="1"]');
  if (feeEl) feeEl.textContent = `${displayedFeeText} · Vertrag bis ${ctx.contractUntil}`;

  const sigPathEl = stage.querySelector?.('[data-dd-sig-path="1"]');
  if (sigPathEl) sigPathEl.setAttribute?.('stroke-dashoffset', String(sigDashOffset));

  const actLabelEl = stage.querySelector?.('[data-dd-act-label="1"]');
  if (actLabelEl) actLabelEl.textContent = `AKT ${act}/4 · ${label}`;

  const railFillEl = stage.querySelector?.('[data-dd-rail-fill="1"]');
  if (railFillEl?.style) railFillEl.style.transform = `scaleX(${p.toFixed(4)})`;

  const pills = stage.querySelectorAll?.('[data-act-step]') || [];
  for (const pill of pills) {
    const step = Number(pill.getAttribute?.('data-act-step') || 0);
    pill.classList?.toggle('is-complete', act > step);
    pill.classList?.toggle('is-active', act === step);
  }

  if (act === 4 && prevAct < 4) {
    mountDealDoneConfetti(stage, { isHolo90: ctx.isHolo90 });
  }

  return phase;
}

/**
 * Turnkey 60fps playback controller for `renderDealDoneStage` inside a DOM container.
 * Renders once, smoothly animates all 4 acts via rAF, fires confetti burst on Act 4, and optionally plays the synth fanfare.
 *
 * @param {HTMLElement | null} container
 * @param {object} deal
 * @param {object} player
 * @param {{ fromTeam?: object|null, toTeam?: object|null, durationSec?: number, loop?: boolean, withAudio?: boolean, onTick?: Function|null, onComplete?: Function|null }} options
 * @returns {{ stop: () => void }}
 */
export function startDealDoneStagePlayback(
  container,
  deal = {},
  player = {},
  {
    fromTeam = null,
    toTeam = null,
    durationSec = SHOWREEL_DURATION,
    loop = false,
    withAudio = true,
    onTick = null,
    onComplete = null,
  } = {}
) {
  if (!container || typeof container !== 'object') {
    return { stop: () => {} };
  }

  const ctx = normalizeDealContext(deal, player, fromTeam, toTeam);
  container.innerHTML = renderDealDoneStage(deal, player, { progress: 0, fromTeam, toTeam });

  if (withAudio) {
    playShowreelSoundtrack({ isHolo90: ctx.isHolo90 });
  }

  if (typeof requestAnimationFrame !== 'function' || typeof performance === 'undefined') {
    updateDealDoneStageProgress(container, 1, deal, player, { fromTeam, toTeam });
    return { stop: () => stopShowreelSoundtrack() };
  }

  let rafId = null;
  let stopped = false;
  const durMs = Math.max(1000, (Number(durationSec) || SHOWREEL_DURATION) * 1000);
  const startTs = performance.now();

  const tick = (now) => {
    if (stopped) return;
    const elapsedMs = now - startTs;
    const rawProgress = loop ? ((elapsedMs % durMs) / durMs) : clamp(elapsedMs / durMs, 0, 1);
    const phase = updateDealDoneStageProgress(container, rawProgress, deal, player, { fromTeam, toTeam });
    if (typeof onTick === 'function') {
      onTick({ progress: rawProgress, elapsedSec: (elapsedMs / 1000) % (durMs / 1000), phase });
    }
    if (!loop && rawProgress >= 1) {
      if (typeof onComplete === 'function') onComplete();
      return;
    }
    rafId = requestAnimationFrame(tick);
  };

  rafId = requestAnimationFrame(tick);

  return {
    stop: () => {
      stopped = true;
      if (rafId && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
      }
      stopShowreelSoundtrack();
    },
  };
}

// ============================================================================
// 1920x1080 4-ACT BROADCAST SHOWREEL SVG ENGINE (100% Backwards-Compatible)
// ============================================================================

function renderSvgBackdrop(progress, isHolo90) {
  const shift = (progress * 720) % 120;
  let out = `
    <rect x="0" y="0" width="${W}" height="${H}" fill="url(#dd-bg-grad)" />
    <ellipse cx="${CX}" cy="980" rx="880" ry="260" fill="${isHolo90 ? 'url(#dd-holo-floor)' : 'url(#dd-cobalt-floor)'}" opacity="0.58" />
  `;

  for (let x = -120 + shift; x <= W + 120; x += 240) {
    out += `<line x1="${x.toFixed(1)}" y1="0" x2="${x.toFixed(1)}" y2="${H}" stroke="rgba(56, 189, 248, 0.08)" stroke-width="1" />`;
  }
  for (let y = 120; y < H; y += 180) {
    out += `<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="rgba(148, 184, 255, 0.07)" stroke-width="1" />`;
  }

  // Sweeping stadium tunnel spotlights
  const sweepAngleL = -32 + Math.sin(progress * Math.PI * 3.5) * 18;
  const sweepAngleR = 32 - Math.sin(progress * Math.PI * 3.5 + 0.8) * 18;
  out += `
    <g opacity="${(0.32 + 0.22 * Math.sin(progress * Math.PI)).toFixed(2)}">
      <polygon points="180,0 760,1080 280,1080" fill="url(#dd-beam-volt)" transform="rotate(${sweepAngleL.toFixed(1)} 180 0)" />
      <polygon points="1740,0 1640,1080 1160,1080" fill="url(#dd-beam-cobalt)" transform="rotate(${sweepAngleR.toFixed(1)} 1740 0)" />
    </g>
    <g stroke="rgba(232, 255, 0, 0.34)" stroke-width="2.5" fill="none">
      <path d="M 54 96 L 54 54 L 96 54" />
      <path d="M 1866 96 L 1866 54 L 1824 54" />
      <path d="M 54 984 L 54 1026 L 96 1026" />
      <path d="M 1866 984 L 1866 1026 L 1824 1026" />
    </g>
  `;
  return out;
}

function renderSvgTickerHeader(ctx, phase) {
  return `
    <g>
      <rect x="0" y="0" width="${W}" height="68" fill="rgba(3, 8, 22, 0.9)" />
      <line x1="0" y1="68" x2="${W}" y2="68" stroke="rgba(232, 255, 0, 0.42)" stroke-width="2" />
      <rect x="64" y="16" width="448" height="36" rx="18" fill="${COL.volt}" />
      <circle cx="88" cy="34" r="6" fill="${COL.obsidian}" />
      <text x="108" y="40" fill="${COL.obsidian}" font-family="'Satoshi', 'Outfit', sans-serif" font-weight="900" font-size="17" letter-spacing="2.4">
        OFFIZIELL · TRANSFER BESTÄTIGT
      </text>
      <text x="${CX + 40}" y="40" text-anchor="middle" fill="${COL.white}" font-family="'JetBrains Mono', monospace" font-weight="700" font-size="16" letter-spacing="3">
        AKT 0${phase.act}/04 · ${phase.label} · SUPER LEAGUE BROADCAST
      </text>
      <text x="1856" y="40" text-anchor="end" fill="${COL.volt}" font-family="'Satoshi', 'Outfit', sans-serif" font-weight="800" font-size="17" letter-spacing="2">
        ${escapeXml(ctx.toUpper)}
      </text>
    </g>
  `;
}

function renderSvgAct1Tunnel(ctx, localT, actProgress) {
  const s0 = spring(localT, 22, 0.82);
  const s1 = spring(localT - 0.75, 22, 0.82);
  const s2 = spring(localT - 1.75, 24, 0.84);
  const ringScale = lerp(0.55, 1.18, easeOutExpo(actProgress));
  const crestScale = lerp(0.6, 1.08, s1);

  return `
    <g opacity="${(1 - clamp((actProgress - 0.86) / 0.14, 0, 1) * 0.4).toFixed(2)}">
      <g transform="translate(${CX}, ${CY}) scale(${ringScale.toFixed(3)})" fill="none">
        <circle r="410" stroke="rgba(37, 99, 235, 0.35)" stroke-width="2" stroke-dasharray="16 12" />
        <circle r="310" stroke="rgba(232, 255, 0, 0.45)" stroke-width="3" />
        <circle r="215" stroke="rgba(56, 189, 248, 0.32)" stroke-width="2" />
      </g>

      <g transform="translate(${CX}, ${CY - 44}) scale(${crestScale.toFixed(3)})">
        <path d="M 0 -170 L 146 -112 V 6 C 146 98 84 156 0 184 C -84 156 -146 98 -146 6 V -112 Z"
              fill="rgba(11, 34, 82, 0.84)" stroke="${COL.volt}" stroke-width="6" />
        <path d="M 0 -142 L 118 -94 V 4 C 118 78 68 126 0 148 C -68 126 -118 78 -118 4 V -94 Z"
              fill="rgba(3, 8, 22, 0.82)" stroke="rgba(248, 250, 252, 0.25)" stroke-width="2" />
        <text x="0" y="28" text-anchor="middle" fill="${COL.white}"
              font-family="'Panchang', 'Satoshi', sans-serif" font-weight="800" font-size="82" letter-spacing="8">
          ${escapeXml(ctx.toShort)}
        </text>
      </g>

      <g transform="translate(${CX}, ${CY + 240})" opacity="${clamp(s0, 0, 1).toFixed(2)}">
        <text x="0" y="0" text-anchor="middle" fill="${COL.ice}"
              font-family="'JetBrains Mono', monospace" font-weight="800" font-size="22" letter-spacing="8">
          STADION-TUNNEL SPOTLIGHT // BREAKING NEWS
        </text>
        <text x="0" y="74" text-anchor="middle" fill="${COL.white}"
              font-family="'Panchang', 'Satoshi', sans-serif" font-weight="800" font-size="68" letter-spacing="4">
          ${s2 > 0.3 ? 'HERE WE GO' : escapeXml(ctx.toUpper)}
        </text>
      </g>
    </g>
  `;
}

function renderSvgAct2Reveal(ctx, localT, actProgress) {
  const sHero = spring(localT, 24, 0.8);
  const sBadge = spring(localT - 0.5, 26, 0.82);
  const sName = spring(localT - 1.0, 24, 0.84);
  const holoAngle = (actProgress * 180).toFixed(1);

  const prismBurst = ctx.isHolo90 ? `
    <g transform="translate(${CX}, ${CY - 50}) rotate(${holoAngle})" opacity="0.88">
      <circle r="340" fill="url(#dd-holo-prism)" opacity="0.45" />
      <circle r="275" fill="none" stroke="url(#dd-holo-stroke)" stroke-width="10" stroke-dasharray="48 18" />
      <polygon points="0,-390 22,-80 390,0 22,80 0,390 -22,80 -390,0 -22,-80" fill="url(#dd-holo-prism)" opacity="0.34" />
    </g>
  ` : `
    <g transform="translate(${CX}, ${CY - 50})" opacity="0.72">
      <circle r="310" fill="url(#dd-cobalt-floor)" opacity="0.55" />
      <circle r="255" fill="none" stroke="${COL.volt}" stroke-width="4" stroke-dasharray="28 14" />
    </g>
  `;

  return `
    <g>
      ${prismBurst}

      <g transform="translate(${CX}, ${(CY - 50 + lerp(90, 0, sHero)).toFixed(1)}) scale(${lerp(0.74, 1.0, sHero).toFixed(3)})">
        <rect x="-240" y="-265" width="480" height="510" rx="32"
              fill="rgba(6, 16, 40, 0.92)"
              stroke="${ctx.isHolo90 ? 'url(#dd-holo-stroke)' : COL.volt}"
              stroke-width="${ctx.isHolo90 ? '7' : '4'}" />

        <g transform="translate(0, 12)">
          <circle cx="0" cy="-76" r="64" fill="#10275c" stroke="${ctx.isHolo90 ? COL.prismCyan : COL.ice}" stroke-width="4" />
          <path d="M -44 -94 C -36 -128, 36 -128, 44 -94 C 34 -108, -34 -108, -44 -94 Z" fill="${COL.volt}" opacity="0.86" />
          <path d="M -134 150 C -126 42, -74 -4, 0 -4 C 74 -4, 126 42, 134 150 Z" fill="#0b2252" stroke="${COL.volt}" stroke-width="4.5" />
          <path d="M -48 0 L 0 54 L 48 0" fill="none" stroke="${COL.volt}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" />
          <text x="0" y="122" text-anchor="middle" fill="${COL.white}" font-family="'Panchang', 'Satoshi', sans-serif" font-weight="800" font-size="64">#${ctx.shirtNumber}</text>
        </g>

        <g transform="translate(-180, -210) scale(${clamp(sBadge, 0, 1.05).toFixed(3)})">
          <rect x="-54" y="-44" width="128" height="106" rx="18"
                fill="${ctx.isHolo90 ? 'url(#dd-holo-stroke)' : COL.volt}" />
          <text x="10" y="14" text-anchor="middle" fill="${COL.obsidian}" font-family="'Panchang', 'Satoshi', sans-serif" font-weight="900" font-size="54">${ctx.rating}</text>
          <text x="10" y="44" text-anchor="middle" fill="${COL.obsidian}" font-family="'JetBrains Mono', monospace" font-weight="800" font-size="18" letter-spacing="2">OVR</text>
        </g>

        <g transform="translate(154, -196) scale(${clamp(sBadge, 0, 1.05).toFixed(3)})">
          <rect x="-58" y="-26" width="116" height="48" rx="12" fill="${COL.cobalt}" stroke="${COL.white}" stroke-width="2" />
          <text x="0" y="6" text-anchor="middle" fill="${COL.white}" font-family="'JetBrains Mono', monospace" font-weight="800" font-size="24" letter-spacing="2">${escapeXml(ctx.position)}</text>
        </g>

        ${ctx.isHolo90 ? `
          <g transform="translate(0, -264)">
            <rect x="-132" y="-22" width="264" height="42" rx="21" fill="url(#dd-holo-stroke)" />
            <text x="0" y="6" text-anchor="middle" fill="${COL.obsidian}" font-family="'Satoshi', sans-serif" font-weight="900" font-size="18" letter-spacing="3">
              90+ HOLO PRISM ICON
            </text>
          </g>
        ` : ''}
      </g>

      <g transform="translate(${CX}, ${(918 + lerp(48, 0, sName)).toFixed(1)})" opacity="${clamp(sName, 0, 1).toFixed(2)}">
        <text x="0" y="-42" text-anchor="middle" fill="${COL.volt}" font-family="'JetBrains Mono', monospace" font-weight="800" font-size="20" letter-spacing="7">
          ${escapeXml(ctx.position)} · #${ctx.shirtNumber} · ${escapeXml(ctx.toUpper)}
        </text>
        <text x="0" y="34" text-anchor="middle" fill="${COL.white}" font-family="'Panchang', 'Satoshi', sans-serif" font-weight="800" font-size="80" letter-spacing="2">
          ${escapeXml(ctx.playerUpper)}
        </text>
      </g>
    </g>
  `;
}

function renderSvgAct3Contract(ctx, localT, actProgress) {
  const sPanel = spring(localT, 24, 0.84);
  const feeRatio = easeOutCubic(actProgress);
  const feeDisplay = ctx.fee <= 0.001
    ? 'Ablösefrei'
    : `${formatGermanDecimal(ctx.fee * feeRatio, 1)} Mio. €`;
  const sigProgress = easeOutCubic(clamp((actProgress - 0.14) / 0.82, 0, 1));
  const sigOffset = Math.round(1000 * (1 - sigProgress));
  const arrowPulseX = lerp(690, 1180, (actProgress * 2.2) % 1);

  return `
    <g transform="translate(0, ${lerp(42, 0, sPanel).toFixed(1)})">
      <rect x="160" y="138" width="1600" height="804" rx="28" fill="rgba(6, 16, 40, 0.92)" stroke="rgba(148, 184, 255, 0.34)" stroke-width="3" />
      <rect x="160" y="138" width="1600" height="72" rx="28" fill="rgba(11, 34, 82, 0.94)" />
      <text x="210" y="182" fill="${COL.volt}" font-family="'JetBrains Mono', monospace" font-weight="800" font-size="20" letter-spacing="4">
        TRANSFER-DOSSIER // ${escapeXml(ctx.playerUpper)} (${ctx.rating} OVR · ${escapeXml(ctx.position)})
      </text>
      <text x="1710" y="182" text-anchor="end" fill="${COL.ice}" font-family="'JetBrains Mono', monospace" font-weight="800" font-size="20" letter-spacing="3">
        VERTRAG BIS ${ctx.contractUntil}
      </text>

      <!-- Club-to-Club Kinetic Arrow -->
      <g transform="translate(0, 260)">
        <rect x="210" y="0" width="440" height="128" rx="18" fill="rgba(3, 8, 22, 0.86)" stroke="rgba(148, 184, 255, 0.3)" stroke-width="2" />
        <text x="244" y="46" fill="${COL.muted}" font-family="'JetBrains Mono', monospace" font-weight="700" font-size="16" letter-spacing="3">VON VEREIN</text>
        <text x="244" y="96" fill="${COL.white}" font-family="'Satoshi', 'Outfit', sans-serif" font-weight="900" font-size="34">${escapeXml(ctx.fromUpper.slice(0, 20))}</text>

        <line x1="684" y1="64" x2="1220" y2="64" stroke="rgba(56, 189, 248, 0.32)" stroke-width="6" stroke-linecap="round" />
        <line x1="684" y1="64" x2="${arrowPulseX.toFixed(1)}" y2="64" stroke="${COL.volt}" stroke-width="6" stroke-linecap="round" />
        <polygon points="1244,64 1206,42 1206,86" fill="${COL.volt}" />
        <circle cx="${arrowPulseX.toFixed(1)}" cy="64" r="10" fill="${COL.volt}" />

        <rect x="1270" y="0" width="440" height="128" rx="18" fill="rgba(11, 34, 82, 0.9)" stroke="${COL.volt}" stroke-width="3" />
        <text x="1304" y="46" fill="${COL.volt}" font-family="'JetBrains Mono', monospace" font-weight="700" font-size="16" letter-spacing="3">NEUER VEREIN</text>
        <text x="1304" y="96" fill="${COL.white}" font-family="'Satoshi', 'Outfit', sans-serif" font-weight="900" font-size="34">${escapeXml(ctx.toUpper.slice(0, 20))}</text>
      </g>

      <!-- Fee & Contract Counter -->
      <g transform="translate(210, 428)">
        <rect x="0" y="0" width="1500" height="176" rx="20" fill="rgba(3, 8, 22, 0.9)" stroke="${COL.cobaltBright}" stroke-width="2.5" />
        <text x="40" y="46" fill="${COL.ice}" font-family="'JetBrains Mono', monospace" font-weight="700" font-size="18" letter-spacing="4">
          ABLÖSESUMME &amp; VERTRAGSLÄNGE (${ctx.contractYears} JAHRE · GEHALT ${escapeXml(formatGermanDecimal(ctx.salary, 1))} MIO. EUR/JAHR)
        </text>
        <text x="40" y="134" fill="${COL.volt}" font-family="'Panchang', 'Satoshi', sans-serif" font-weight="800" font-size="68" letter-spacing="1">
          ${escapeXml(feeDisplay)} · Vertrag bis ${ctx.contractUntil}
        </text>
      </g>

      <!-- Live Ink Signature Stroke Draw -->
      <g transform="translate(210, 642)">
        <rect x="0" y="0" width="1500" height="252" rx="20" fill="rgba(3, 8, 22, 0.92)" stroke="rgba(232, 255, 0, 0.5)" stroke-width="2.5" />
        <text x="40" y="44" fill="${COL.muted}" font-family="'JetBrains Mono', monospace" font-weight="700" font-size="17" letter-spacing="4">
          LIVE TINTEN-SIGNATUR // VERTRAGSDOKUMENT REGISTRIERT
        </text>
        <line x1="60" y1="204" x2="1440" y2="204" stroke="rgba(148, 184, 255, 0.28)" stroke-width="2" stroke-dasharray="8 8" />
        <g transform="translate(180, 56) scale(3.15, 1.85)">
          <path d="${escapeXml(ctx.sigPath)}"
                pathLength="1000"
                stroke-dasharray="1000"
                stroke-dashoffset="${sigOffset}"
                fill="none"
                stroke="${COL.volt}"
                stroke-width="3.2"
                stroke-linecap="round"
                stroke-linejoin="round" />
        </g>
      </g>
    </g>
  `;
}

function renderSvgAct4DealDone(ctx, localT, actProgress) {
  const sSlam = spring(localT, 30, 0.78);
  const stampScale = lerp(1.95, 1.0, sSlam);
  const stampRot = lerp(-14, -5.5, sSlam);
  const raysRot = (actProgress * 45).toFixed(1);
  const palette = ctx.isHolo90 ? HOLO_CONFETTI_PALETTE : CONFETTI_PALETTE;

  // Confetti burst particles in SVG
  let confetti = '';
  for (let i = 0; i < 36; i += 1) {
    const angle = (i / 36) * Math.PI * 2;
    const dist = (140 + ((i * 79) % 580)) * easeOutExpo(actProgress);
    const px = CX + Math.cos(angle) * dist * 1.42;
    const py = CY + Math.sin(angle) * dist * 0.85 + actProgress * actProgress * 180;
    const rot = (i * 47 + actProgress * 260).toFixed(1);
    const col = palette[i % palette.length];
    const w = 10 + (i % 3) * 6;
    const h = 22 + (i % 4) * 5;
    confetti += `<rect x="${px.toFixed(1)}" y="${py.toFixed(1)}" width="${w}" height="${h}" rx="3" fill="${col}" transform="rotate(${rot} ${px.toFixed(1)} ${py.toFixed(1)})" opacity="${(1 - actProgress * 0.25).toFixed(2)}" />`;
  }

  return `
    <g>
      <g transform="translate(${CX}, ${CY}) rotate(${raysRot})" opacity="0.28">
        ${Array.from({ length: 12 }, (_, idx) => {
          const a = idx * 30;
          return `<polygon points="0,0 -44,-920 44,-920" fill="${idx % 2 === 0 ? COL.volt : COL.cobaltBright}" transform="rotate(${a})" />`;
        }).join('')}
      </g>

      ${confetti}

      <!-- Collector Hero Lockup Frame -->
      <rect x="148" y="132" width="1624" height="816" rx="34"
            fill="rgba(6, 16, 40, 0.88)"
            stroke="${ctx.isHolo90 ? 'url(#dd-holo-stroke)' : COL.volt}"
            stroke-width="5" />

      <g transform="translate(220, 210)">
        <rect x="0" y="0" width="146" height="122" rx="20" fill="${ctx.isHolo90 ? 'url(#dd-holo-stroke)' : COL.volt}" />
        <text x="73" y="72" text-anchor="middle" fill="${COL.obsidian}" font-family="'Panchang', 'Satoshi', sans-serif" font-weight="900" font-size="60">${ctx.rating}</text>
        <text x="73" y="104" text-anchor="middle" fill="${COL.obsidian}" font-family="'JetBrains Mono', monospace" font-weight="800" font-size="18" letter-spacing="2">OVR</text>

        <text x="180" y="42" fill="${COL.volt}" font-family="'JetBrains Mono', monospace" font-weight="800" font-size="22" letter-spacing="5">
          HERE WE GO · ${escapeXml(ctx.position)} · #${ctx.shirtNumber}${ctx.isHolo90 ? ' · 90+ HOLO ICON' : ''}
        </text>
        <text x="180" y="114" fill="${COL.white}" font-family="'Panchang', 'Satoshi', sans-serif" font-weight="800" font-size="74" letter-spacing="1">
          ${escapeXml(ctx.playerUpper)}
        </text>
      </g>

      <g transform="translate(220, 742)">
        <text x="0" y="0" fill="${COL.ice}" font-family="'JetBrains Mono', monospace" font-weight="800" font-size="24" letter-spacing="3">
          ${escapeXml(ctx.fromUpper)} -&gt; ${escapeXml(ctx.toUpper)}
        </text>
        <text x="0" y="54" fill="${COL.white}" font-family="'Satoshi', 'Outfit', sans-serif" font-weight="900" font-size="40">
          ${escapeXml(formatFeeDisplay(ctx.fee))} · Vertrag bis ${ctx.contractUntil}
        </text>
        <g transform="translate(1060, -48) scale(1.15, 0.9)">
          <path d="${escapeXml(ctx.sigPath)}" fill="none" stroke="${COL.volt}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" />
        </g>
      </g>

      <!-- High-Impact DEAL DONE Stamp Slam -->
      <g filter="url(#sr-dir-blur-y)" transform="translate(${CX}, ${CY + 16}) scale(${stampScale.toFixed(3)}) rotate(${stampRot.toFixed(2)})">
        <rect x="-470" y="-138" width="940" height="276" rx="22" fill="${COL.obsidian}" stroke="${COL.volt}" stroke-width="14" />
        <rect x="-446" y="-114" width="892" height="228" rx="14" fill="none" stroke="${COL.white}" stroke-width="4" stroke-dasharray="14 8" />
        <text x="0" y="-58" text-anchor="middle" fill="${COL.ice}" font-family="'JetBrains Mono', monospace" font-weight="800" font-size="22" letter-spacing="8">
          OFFIZIELL · TRANSFER BESTÄTIGT
        </text>
        <text x="0" y="58" text-anchor="middle" fill="${COL.volt}" font-family="'Panchang', 'Satoshi', sans-serif" font-weight="900" font-size="118" letter-spacing="8">
          DEAL DONE
        </text>
      </g>
    </g>
  `;
}

/**
 * Pure frame renderer for the 15-second cinematic Deal Done Motion Design Showreel SVG.
 * Backwards-compatible with existing `buildShowreelFrameSvg(elapsedSeconds, meta)` callers,
 * including seamless loop parity (`buildShowreelFrameSvg(0, meta) === buildShowreelFrameSvg(15.0, meta)`).
 * Also accepts `{ normalized: true }` in `rawMeta` to pass progress `[0, 1]` directly.
 *
 * @param {number} rawTime
 * @param {object} rawMeta
 * @returns {string}
 */
export function buildShowreelFrameSvg(rawTime, rawMeta = {}) {
  const ctx = normalizeDealContext(rawMeta, rawMeta);
  const numericInput = Number(rawTime) || 0;
  const isNormalized = Boolean(rawMeta?.normalized);
  const rawSeconds = isNormalized ? numericInput * SHOWREEL_DURATION : numericInput;
  const t = rawSeconds >= SHOWREEL_DURATION ? 0 : clamp(rawSeconds, 0, SHOWREEL_DURATION);

  const progress = clamp(t / SHOWREEL_DURATION, 0, 0.9999);
  const phase = getDealDoneAct(progress);

  let blurY = 0;
  let body = renderSvgBackdrop(progress, ctx.isHolo90);
  body += renderSvgTickerHeader(ctx, phase);

  if (phase.act === 1) {
    body += renderSvgAct1Tunnel(ctx, t, phase.actProgress);
  } else if (phase.act === 2) {
    body += renderSvgAct2Reveal(ctx, t - SHOWREEL_DURATION * 0.25, phase.actProgress);
  } else if (phase.act === 3) {
    body += renderSvgAct3Contract(ctx, t - SHOWREEL_DURATION * 0.55, phase.actProgress);
  } else {
    const localT = t - SHOWREEL_DURATION * 0.8;
    blurY = clamp(springVelocity(localT, 30, 0.78) * 3.8, 0, 18);
    body += renderSvgAct4DealDone(ctx, localT, phase.actProgress);
  }

  // Bottom progress rail inside SVG
  const railW = Math.round((W - 128) * progress);
  body += `
    <g>
      <rect x="64" y="1028" width="${W - 128}" height="8" rx="4" fill="rgba(148, 184, 255, 0.16)" />
      <rect x="64" y="1028" width="${railW}" height="8" rx="4" fill="${COL.volt}" />
    </g>
  `;

  return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="SUPER LEAGUE Deal Done Broadcast Showreel" data-act="${phase.act}" data-holo="${ctx.isHolo90 ? '1' : '0'}"><defs><linearGradient id="dd-bg-grad" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#030816"/><stop offset="52%" stop-color="#0b2252"/><stop offset="100%" stop-color="#030816"/></linearGradient><radialGradient id="dd-cobalt-floor" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#2563eb" stop-opacity="0.72"/><stop offset="60%" stop-color="#0b2252" stop-opacity="0.28"/><stop offset="100%" stop-color="#030816" stop-opacity="0"/></radialGradient><radialGradient id="dd-holo-floor" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#e8ff00" stop-opacity="0.58"/><stop offset="45%" stop-color="#67e8f9" stop-opacity="0.32"/><stop offset="100%" stop-color="#030816" stop-opacity="0"/></radialGradient><linearGradient id="dd-beam-volt" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#e8ff00" stop-opacity="0.46"/><stop offset="100%" stop-color="#e8ff00" stop-opacity="0"/></linearGradient><linearGradient id="dd-beam-cobalt" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#38bdf8" stop-opacity="0.44"/><stop offset="100%" stop-color="#1d4ed8" stop-opacity="0"/></linearGradient><radialGradient id="dd-holo-prism" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#e8ff00" stop-opacity="0.9"/><stop offset="35%" stop-color="#67e8f9" stop-opacity="0.62"/><stop offset="70%" stop-color="#f0abfc" stop-opacity="0.45"/><stop offset="100%" stop-color="#030816" stop-opacity="0"/></radialGradient><linearGradient id="dd-holo-stroke" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#e8ff00"/><stop offset="35%" stop-color="#fde047"/><stop offset="70%" stop-color="#67e8f9"/><stop offset="100%" stop-color="#f0abfc"/></linearGradient><filter id="sr-dir-blur-y" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur in="SourceGraphic" stdDeviation="0 ${blurY.toFixed(2)}" /></filter></defs>${body}</svg>`;
}

// ============================================================================
// CINEMATIC WEB AUDIO ENGINE — ZERO METRONOME, LUSH HARMONIC SCORE
// Safe Node/Headless No-Op + Click-Free Smooth Fade-Out Teardown
// ============================================================================

let activeShowreelSession = null;
const activeConfirmSessions = new Set();

function resolveAudioContextCtor() {
  if (typeof window !== 'undefined') {
    const winCtor = window.AudioContext || window.webkitAudioContext;
    if (typeof winCtor === 'function') return winCtor;
  }
  if (typeof globalThis !== 'undefined') {
    const globalCtor = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (typeof globalCtor === 'function') return globalCtor;
  }
  return null;
}

function createPinkNoiseBuffer(ctx, durationSec = 0.24) {
  if (typeof ctx?.createBuffer !== 'function') return null;
  const sampleRate = Number(ctx.sampleRate) || 44100;
  const length = Math.max(1, Math.round(sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const channel = typeof buffer?.getChannelData === 'function' ? buffer.getChannelData(0) : null;
  if (!channel) return buffer;

  // Paul Kellet pink-noise approximation for silky tactile pen-on-paper texture
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  for (let i = 0; i < length; i += 1) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.96900 * b2 + white * 0.1538520;
    b3 = 0.86650 * b3 + white * 0.3104856;
    b4 = 0.55000 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.0168980;
    channel[i] = clamp((b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.08, -1, 1);
    b6 = white * 0.115926;
  }
  return buffer;
}

function scheduleToneVoice(ctx, destination, session, {
  type = 'sine',
  freq = 261.63,
  endFreq = null,
  detune = 0,
  startTime = 0,
  attack = 0.03,
  sustainEnd = null,
  endTime = 1.0,
  peakGain = 0.12,
  filterType = null,
  filterStartFreq = 1800,
  filterEndFreq = null,
  filterQ = 0.9,
} = {}) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(Math.max(20, freq), startTime);
  if (endFreq != null && endFreq > 0 && endTime > startTime) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), endTime);
  }
  if (detune && osc.detune?.setValueAtTime) {
    osc.detune.setValueAtTime(detune, startTime);
  }

  const attackEnd = Math.min(endTime - 0.01, startTime + Math.max(0.008, attack));
  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(Math.max(0.0002, peakGain), attackEnd);
  if (sustainEnd != null && sustainEnd > attackEnd && sustainEnd < endTime) {
    gain.gain.setValueAtTime(Math.max(0.0002, peakGain), sustainEnd);
  }
  gain.gain.exponentialRampToValueAtTime(0.0001, Math.max(attackEnd + 0.01, endTime));

  if (filterType && typeof ctx.createBiquadFilter === 'function') {
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(Math.max(40, filterStartFreq), startTime);
    if (filterEndFreq != null && filterEndFreq > 0) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, filterEndFreq), endTime);
    }
    if (filter.Q?.setValueAtTime) {
      filter.Q.setValueAtTime(filterQ, startTime);
    }
    osc.connect(filter);
    filter.connect(gain);
    session.nodes.push(filter);
  } else {
    osc.connect(gain);
  }

  gain.connect(destination);
  osc.start(startTime);
  osc.stop(endTime + 0.04);
  session.sources.push(osc);
  session.nodes.push(gain);
  return { osc, gain };
}

function teardownAudioSession(session, fadeSec = 0.06) {
  if (!session || session.stopped) return;
  session.stopped = true;

  for (const timerId of session.timeouts) {
    clearTimeout(timerId);
  }
  session.timeouts.clear();

  const { ctx, masterGain, sources, nodes } = session;
  const cleanupNow = () => {
    for (const src of sources) {
      try { src.stop?.(); } catch { /* already stopped */ }
      try { src.disconnect?.(); } catch { /* ignore */ }
    }
    for (const node of nodes) {
      try { node.disconnect?.(); } catch { /* ignore */ }
    }
    try { masterGain?.disconnect?.(); } catch { /* ignore */ }
    try { ctx?.close?.(); } catch { /* ignore */ }
  };

  try {
    const now = Number(ctx?.currentTime) || 0;
    if (masterGain?.gain && fadeSec > 0) {
      masterGain.gain.cancelScheduledValues?.(now);
      const currentVal = Number(masterGain.gain.value);
      const safeStart = Number.isFinite(currentVal) && currentVal > 0.0001 ? currentVal : 0.35;
      masterGain.gain.setValueAtTime(safeStart, now);
      masterGain.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
      const closeTimer = setTimeout(cleanupNow, Math.round(fadeSec * 1000) + 24);
      if (typeof closeTimer?.unref === 'function') closeTimer.unref();
      return;
    }
  } catch {
    /* fallback to immediate cleanup */
  }
  cleanupNow();
}

/**
 * Tactile signature confirmation cue played immediately when the manager confirms their signature:
 * crisp filtered pink-noise pen-stroke whisper into a velvety warm two-note chime (G5 -> D6).
 * Safe no-op in Node/headless environments.
 *
 * @param {{ volume?: number }} options
 * @returns {Promise<boolean>}
 */
export async function playSignatureConfirmSound(options = {}) {
  const AudioCtx = resolveAudioContextCtor();
  if (!AudioCtx) return false;

  let session = null;
  try {
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      await ctx.resume().catch(() => {});
    }

    const masterLevel = clamp(Number(options?.volume ?? 0.56) || 0.56, 0.05, 1);
    const masterGain = ctx.createGain();
    const t0 = Number(ctx.currentTime) || 0;
    masterGain.gain.setValueAtTime(masterLevel, t0);
    masterGain.connect(ctx.destination);

    session = {
      ctx,
      masterGain,
      sources: [],
      nodes: [],
      timeouts: new Set(),
      stopped: false,
    };
    activeConfirmSessions.add(session);

    // 1. Crisp tactile pen-stroke whisper (filtered pink-noise envelope, 0.00s -> 0.24s)
    const pinkBuffer = createPinkNoiseBuffer(ctx, 0.24);
    if (pinkBuffer && typeof ctx.createBufferSource === 'function') {
      const noise = ctx.createBufferSource();
      noise.buffer = pinkBuffer;
      const penHighpass = typeof ctx.createBiquadFilter === 'function' ? ctx.createBiquadFilter() : null;
      const penBandpass = typeof ctx.createBiquadFilter === 'function' ? ctx.createBiquadFilter() : null;
      const penGain = ctx.createGain();

      penGain.gain.setValueAtTime(0.0001, t0);
      penGain.gain.linearRampToValueAtTime(0.2, t0 + 0.045);
      penGain.gain.linearRampToValueAtTime(0.09, t0 + 0.11);
      penGain.gain.linearRampToValueAtTime(0.15, t0 + 0.165);
      penGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.24);

      if (penHighpass && penBandpass) {
        penHighpass.type = 'highpass';
        penHighpass.frequency.setValueAtTime(720, t0);
        penBandpass.type = 'bandpass';
        penBandpass.frequency.setValueAtTime(1650, t0);
        penBandpass.frequency.exponentialRampToValueAtTime(3100, t0 + 0.12);
        penBandpass.frequency.exponentialRampToValueAtTime(2050, t0 + 0.23);
        penBandpass.Q.setValueAtTime(1.8, t0);

        noise.connect(penHighpass);
        penHighpass.connect(penBandpass);
        penBandpass.connect(penGain);
        session.nodes.push(penHighpass, penBandpass);
      } else {
        noise.connect(penGain);
      }

      penGain.connect(masterGain);
      noise.start(t0);
      noise.stop(t0 + 0.25);
      session.sources.push(noise);
      session.nodes.push(penGain);
    }

    // 2. Velvety warm two-note confirmation chime: G5 (783.99 Hz) -> D6 (1174.66 Hz)
    const chimeNotes = [
      { freq: 783.99, warmSub: 392.0, offset: 0.16, end: 0.86, peak: 0.2 },
      { freq: 1174.66, warmSub: 587.33, offset: 0.3, end: 1.18, peak: 0.22 },
    ];
    for (const note of chimeNotes) {
      scheduleToneVoice(ctx, masterGain, session, {
        type: 'sine',
        freq: note.freq,
        startTime: t0 + note.offset,
        attack: 0.018,
        endTime: t0 + note.end,
        peakGain: note.peak,
      });
      scheduleToneVoice(ctx, masterGain, session, {
        type: 'triangle',
        freq: note.freq,
        detune: 3.5,
        startTime: t0 + note.offset,
        attack: 0.022,
        endTime: t0 + note.end - 0.05,
        peakGain: note.peak * 0.34,
        filterType: 'lowpass',
        filterStartFreq: 3200,
        filterEndFreq: 1100,
      });
      scheduleToneVoice(ctx, masterGain, session, {
        type: 'sine',
        freq: note.warmSub,
        startTime: t0 + note.offset,
        attack: 0.024,
        endTime: t0 + note.end - 0.12,
        peakGain: note.peak * 0.28,
      });
    }

    const doneTimer = setTimeout(() => {
      activeConfirmSessions.delete(session);
      teardownAudioSession(session, 0.02);
    }, 1300);
    if (typeof doneTimer?.unref === 'function') doneTimer.unref();
    session.timeouts.add(doneTimer);

    return true;
  } catch {
    if (session) {
      activeConfirmSessions.delete(session);
      teardownAudioSession(session, 0);
    }
    return false;
  }
}

/**
 * Immersive 15-second cinematic Deal Done reveal score (pure Web Audio API, zero external files, zero metronome).
 * Structured across all 4 narrative arcs:
 * - 0.0s - 3.5s (Tunnel Swell): Deep warm analog sub-bass bloom (C2 + G2) with floodlight low-pass sweep + airy shimmer pad
 * - 3.5s - 8.0s (Player Portrait Reveal): Lush chorus-detuned chord swells (Cmaj9 -> Gmaj9 -> Am9) + harmonic overtone bells (E6 / B5)
 * - 8.0s - 11.5s (Transfer Lock-In): Rising harmonic tension glide (Fmaj9 -> resonant C major broadcast brass-pad octave swell)
 * - 11.5s - 15.0s (DEAL DONE Stamp Slam & Confetti): Deep sub-impact thud (90Hz -> 32Hz) + cascading glass/gold arpeggio (C5-E5-G5-B5-D6-G6)
 *
 * @param {{ isHolo90?: boolean, volume?: number }} options
 * @returns {Promise<boolean>}
 */
export async function playShowreelSoundtrack(options = {}) {
  const AudioCtx = resolveAudioContextCtor();
  if (!AudioCtx) return false;

  // Fade out any previously playing showreel score cleanly (without cutting off a fresh signature chime)
  if (activeShowreelSession) {
    teardownAudioSession(activeShowreelSession, 0.05);
    activeShowreelSession = null;
  }

  let session = null;
  try {
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      await ctx.resume().catch(() => {});
    }

    const isHolo90 = Boolean(options?.isHolo90);
    const masterLevel = clamp(Number(options?.volume ?? 0.66) || 0.66, 0.05, 1);
    const t0 = Number(ctx.currentTime) || 0;

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, t0);
    masterGain.gain.linearRampToValueAtTime(masterLevel, t0 + 0.04);

    let outputTarget = ctx.destination;
    const nodes = [];
    if (typeof ctx.createDynamicsCompressor === 'function') {
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold?.setValueAtTime?.(-12, t0);
      compressor.knee?.setValueAtTime?.(18, t0);
      compressor.ratio?.setValueAtTime?.(3, t0);
      compressor.attack?.setValueAtTime?.(0.015, t0);
      compressor.release?.setValueAtTime?.(0.22, t0);
      masterGain.connect(compressor);
      compressor.connect(ctx.destination);
      nodes.push(compressor);
      outputTarget = compressor;
    } else {
      masterGain.connect(outputTarget);
    }

    session = {
      ctx,
      masterGain,
      sources: [],
      nodes,
      timeouts: new Set(),
      stopped: false,
    };
    activeShowreelSession = session;

    // ------------------------------------------------------------------------
    // ACT 1 (0.0s - 3.5s): Tunnel Swell — Warm Analog Sub-Bass + Shimmer Pad
    // ------------------------------------------------------------------------
    const subFilter = typeof ctx.createBiquadFilter === 'function' ? ctx.createBiquadFilter() : null;
    const subBus = ctx.createGain();
    subBus.gain.setValueAtTime(0.0001, t0);
    subBus.gain.linearRampToValueAtTime(0.32, t0 + 1.35);
    subBus.gain.setValueAtTime(0.3, t0 + 3.25);
    subBus.gain.exponentialRampToValueAtTime(0.0001, t0 + 4.15);

    let subTarget = subBus;
    if (subFilter) {
      subFilter.type = 'lowpass';
      subFilter.frequency.setValueAtTime(125, t0);
      subFilter.frequency.exponentialRampToValueAtTime(520, t0 + 3.45);
      subFilter.Q.setValueAtTime(1.1, t0);
      subFilter.connect(subBus);
      session.nodes.push(subFilter);
      subTarget = subFilter;
    }
    subBus.connect(masterGain);
    session.nodes.push(subBus);

    // Deep warm C2 (65.41Hz) + G2 (98.00Hz) analog bloom
    const subLayers = [
      { type: 'sine', freq: 65.41, detune: 0, gain: 0.62 },
      { type: 'triangle', freq: 65.41, detune: -4, gain: 0.24 },
      { type: 'sine', freq: 98.0, detune: 3, gain: 0.42 },
      { type: 'triangle', freq: 98.0, detune: -3, gain: 0.18 },
    ];
    for (const layer of subLayers) {
      scheduleToneVoice(ctx, subTarget, session, {
        type: layer.type,
        freq: layer.freq,
        detune: layer.detune,
        startTime: t0,
        attack: 1.1,
        sustainEnd: t0 + 3.35,
        endTime: t0 + 4.1,
        peakGain: layer.gain,
      });
    }

    // Airy floodlight shimmer pad (detuned sine/triangle, continuous, zero ticking)
    const shimmerNotes = isHolo90
      ? [261.63, 392.0, 587.33, 783.99, 987.77]
      : [261.63, 392.0, 587.33, 783.99];
    shimmerNotes.forEach((freq, idx) => {
      scheduleToneVoice(ctx, masterGain, session, {
        type: idx % 2 === 0 ? 'triangle' : 'sine',
        freq,
        detune: (idx - 2) * 5.5,
        startTime: t0 + 0.15 + idx * 0.08,
        attack: 1.45,
        sustainEnd: t0 + 3.1,
        endTime: t0 + 4.0,
        peakGain: isHolo90 ? 0.048 : 0.042,
        filterType: 'lowpass',
        filterStartFreq: 380,
        filterEndFreq: isHolo90 ? 2800 : 2100,
        filterQ: 0.7,
      });
    });

    // ------------------------------------------------------------------------
    // ACT 2 (3.5s - 8.0s): Player Portrait Reveal — Lush Chord Swells + Bells
    // C major 9 -> G major 9 -> A minor 9 with stereo-like chorus detuning
    // ------------------------------------------------------------------------
    const revealChords = [
      { start: 3.5, end: 5.35, notes: [130.81, 196.0, 246.94, 293.66, 329.63] }, // Cmaj9
      { start: 5.0, end: 6.85, notes: [98.0, 146.83, 185.0, 220.0, 246.94, 293.66] }, // Gmaj9
      { start: 6.5, end: 8.35, notes: [110.0, 164.81, 196.0, 246.94, 261.63, 329.63] }, // Am9
    ];

    for (const chord of revealChords) {
      const perVoiceGain = 0.055 / Math.max(1, chord.notes.length / 4);
      for (const freq of chord.notes) {
        // Chorus-detuned warm pair (-6 cents triangle + +6 cents sine)
        scheduleToneVoice(ctx, masterGain, session, {
          type: 'triangle',
          freq,
          detune: -6,
          startTime: t0 + chord.start,
          attack: 0.45,
          sustainEnd: t0 + chord.end - 0.5,
          endTime: t0 + chord.end,
          peakGain: perVoiceGain,
          filterType: 'lowpass',
          filterStartFreq: 860,
          filterEndFreq: 2350,
          filterQ: 0.7,
        });
        scheduleToneVoice(ctx, masterGain, session, {
          type: 'sine',
          freq,
          detune: 6,
          startTime: t0 + chord.start,
          attack: 0.5,
          sustainEnd: t0 + chord.end - 0.48,
          endTime: t0 + chord.end,
          peakGain: perVoiceGain * 0.85,
        });
      }
    }

    // Sparkling harmonic overtone bells (E6 & B5, plus shimmering G6 for 90+ Holo Prism)
    const revealBells = [
      { freq: 1318.51, offset: 3.72, duration: 2.15, peak: 0.095 }, // E6
      { freq: 987.77, offset: 4.38, duration: 2.25, peak: 0.09 }, // B5
      ...(isHolo90 ? [{ freq: 1567.98, offset: 5.25, duration: 2.1, peak: 0.075 }] : []), // G6 Holo sparkle
    ];
    for (const bell of revealBells) {
      scheduleToneVoice(ctx, masterGain, session, {
        type: 'sine',
        freq: bell.freq,
        startTime: t0 + bell.offset,
        attack: 0.025,
        endTime: t0 + bell.offset + bell.duration,
        peakGain: bell.peak,
      });
      scheduleToneVoice(ctx, masterGain, session, {
        type: 'triangle',
        freq: bell.freq * 2,
        detune: 4,
        startTime: t0 + bell.offset,
        attack: 0.02,
        endTime: t0 + bell.offset + bell.duration * 0.65,
        peakGain: bell.peak * 0.22,
        filterType: 'lowpass',
        filterStartFreq: 4200,
        filterEndFreq: 1400,
      });
    }

    // ------------------------------------------------------------------------
    // ACT 3 (8.0s - 11.5s): Transfer Lock-In — Rising Tension Glide into Brass Pad
    // F major 9 -> triumphant C major octave swell
    // ------------------------------------------------------------------------
    const lockInFmaj9 = [87.31, 130.81, 164.81, 196.0, 220.0, 261.63];
    for (const freq of lockInFmaj9) {
      scheduleToneVoice(ctx, masterGain, session, {
        type: 'triangle',
        freq,
        detune: -5,
        startTime: t0 + 8.0,
        attack: 0.42,
        sustainEnd: t0 + 9.45,
        endTime: t0 + 10.1,
        peakGain: 0.056,
        filterType: 'lowpass',
        filterStartFreq: 720,
        filterEndFreq: 2500,
        filterQ: 0.85,
      });
      scheduleToneVoice(ctx, masterGain, session, {
        type: 'sawtooth',
        freq,
        detune: 5,
        startTime: t0 + 8.05,
        attack: 0.55,
        sustainEnd: t0 + 9.4,
        endTime: t0 + 10.05,
        peakGain: 0.028,
        filterType: 'lowpass',
        filterStartFreq: 460,
        filterEndFreq: 1950,
        filterQ: 0.9,
      });
    }

    // Triumphant resonant broadcast brass-pad resolution: C major octave swell (9.65s -> 11.65s)
    const brassResolve = [65.41, 130.81, 196.0, 261.63, 329.63, 392.0, 523.25];
    brassResolve.forEach((freq, idx) => {
      scheduleToneVoice(ctx, masterGain, session, {
        type: idx < 4 ? 'sawtooth' : 'triangle',
        freq,
        detune: (idx - 3) * 3.5,
        startTime: t0 + 9.65,
        attack: 0.52,
        sustainEnd: t0 + 11.35,
        endTime: t0 + 11.85,
        peakGain: idx < 2 ? 0.045 : 0.04,
        filterType: 'lowpass',
        filterStartFreq: 520,
        filterEndFreq: 2950,
        filterQ: 0.95,
      });
    });

    // Smooth harmonic tension glide (G4 -> C5) leading right into the stamp slam
    scheduleToneVoice(ctx, masterGain, session, {
      type: 'sine',
      freq: 392.0,
      endFreq: 523.25,
      startTime: t0 + 10.2,
      attack: 0.45,
      endTime: t0 + 11.5,
      peakGain: 0.075,
    });

    // ------------------------------------------------------------------------
    // ACT 4 (11.5s - 15.0s): DEAL DONE Stamp Slam & Crystalline Confetti Arpeggio
    // ------------------------------------------------------------------------
    // Deep cinematic sub-impact thud (90Hz -> 32Hz pitch drop, smooth non-click attack)
    scheduleToneVoice(ctx, masterGain, session, {
      type: 'sine',
      freq: 90.0,
      endFreq: 32.0,
      startTime: t0 + 11.5,
      attack: 0.012,
      endTime: t0 + 12.85,
      peakGain: 0.46,
    });
    // Warm mid-bass body layer for crisp presence on compact speakers
    scheduleToneVoice(ctx, masterGain, session, {
      type: 'triangle',
      freq: 180.0,
      endFreq: 54.0,
      startTime: t0 + 11.5,
      attack: 0.01,
      endTime: t0 + 12.15,
      peakGain: 0.16,
      filterType: 'lowpass',
      filterStartFreq: 420,
      filterEndFreq: 140,
    });

    // Warm triumphant sustaining victory bed (C major 9 tail fading gracefully to 14.95s)
    const finalePad = [65.41, 130.81, 196.0, 246.94, 293.66, 329.63];
    for (const freq of finalePad) {
      scheduleToneVoice(ctx, masterGain, session, {
        type: 'triangle',
        freq,
        detune: -4,
        startTime: t0 + 11.54,
        attack: 0.28,
        sustainEnd: t0 + 13.1,
        endTime: t0 + 14.95,
        peakGain: 0.052,
        filterType: 'lowpass',
        filterStartFreq: 2400,
        filterEndFreq: 680,
        filterQ: 0.7,
      });
    }

    // Crystalline glass/gold victory chord arpeggio: C5 - E5 - G5 - B5 - D6 - G6
    const confettiArp = [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98];
    confettiArp.forEach((freq, idx) => {
      const noteStart = t0 + 11.72 + idx * 0.16;
      const noteEnd = Math.min(t0 + SHOWREEL_DURATION, noteStart + 2.35);
      scheduleToneVoice(ctx, masterGain, session, {
        type: 'sine',
        freq,
        startTime: noteStart,
        attack: 0.018,
        endTime: noteEnd,
        peakGain: isHolo90 ? 0.115 : 0.1,
      });
      scheduleToneVoice(ctx, masterGain, session, {
        type: 'triangle',
        freq,
        detune: 4.5,
        startTime: noteStart,
        attack: 0.022,
        endTime: noteEnd - 0.1,
        peakGain: 0.036,
        filterType: 'lowpass',
        filterStartFreq: 4400,
        filterEndFreq: 1500,
      });
    });

    const autoCleanupTimer = setTimeout(() => {
      if (activeShowreelSession === session) {
        activeShowreelSession = null;
      }
      teardownAudioSession(session, 0.04);
    }, Math.round((SHOWREEL_DURATION + 0.25) * 1000));
    if (typeof autoCleanupTimer?.unref === 'function') autoCleanupTimer.unref();
    session.timeouts.add(autoCleanupTimer);

    return true;
  } catch {
    if (session) {
      if (activeShowreelSession === session) activeShowreelSession = null;
      teardownAudioSession(session, 0);
    }
    return false;
  }
}

/**
 * Smoothly fades out and cleans up all active Deal Done oscillators, gain nodes, and timers
 * with a short fade-out ramp to prevent audible clicks or pops.
 */
export function stopShowreelSoundtrack() {
  try {
    if (activeShowreelSession) {
      const session = activeShowreelSession;
      activeShowreelSession = null;
      teardownAudioSession(session, 0.06);
    }
    for (const confirmSession of Array.from(activeConfirmSessions)) {
      activeConfirmSessions.delete(confirmSession);
      teardownAudioSession(confirmSession, 0.04);
    }
  } catch {
    /* ignore cleanup errors in headless/restricted contexts */
  }
}
