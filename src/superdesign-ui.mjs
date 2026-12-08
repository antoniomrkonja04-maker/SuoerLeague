import { renderPlayerPortrait } from './player-faces.mjs';
import { derivePesProfile } from './pes-core.mjs';
import { icon } from './icons.mjs';

const mountedDocs = new WeakSet();

function esc(value = '') {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[ch]);
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function splitName(fullName = '') {
  const parts = String(fullName || 'Spieler').trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) {
    return { first: '', last: parts[0] || 'Spieler' };
  }
  return {
    first: parts.slice(0, -1).join(' '),
    last: parts[parts.length - 1],
  };
}

function shortPos(position = 'CM') {
  return String(position || 'CM').split(/[,\s/]+/)[0].trim().toUpperCase() || 'CM';
}

function shortNation(nation = '') {
  const raw = String(nation || '').trim();
  if (!raw || raw.toLowerCase() === 'international') return '';
  return raw.length <= 3 ? raw.toUpperCase() : raw.slice(0, 3).toUpperCase();
}

export function isHolo90Rating(value) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 90;
}

export function getCollectorCardTier(rating = 75) {
  const r = Number(rating) || 75;
  if (r >= 90) return 'holo-90';
  if (r >= 85) return 'gold-elite';
  if (r >= 80) return 'chrome-pro';
  return 'cobalt-core';
}

/**
 * Renders a reusable Superdesign Collector / Scouting Player Card with:
 * - Real cutout portrait via renderPlayerPortrait() + automatic SVG bust fallback
 * - Unmistakable 90+ OVR Prismatic Holographic Foil (is-holo-90 / data-holo-card="1")
 * - 6-axis stat matrix (PAC, SHO, PAS, DRI, DEF, PHY) or custom masked Fog-of-War ranges
 * - Grid (vertical trading card) & Compact (horizontal strip) variants
 */
export function renderCollectorPlayerCard(player = {}, options = {}) {
  const normalized = {
    ...player,
    id: player?.id || player?.playerId || 'player-unknown',
    name: player?.name || player?.playerName || 'Spieler',
    position: player?.position || 'CM',
    rating: Number(player?.rating ?? player?.rawRating) || 75,
    club: player?.club || player?.teamName || player?.clubName || '',
  };

  const profile = derivePesProfile(normalized, options.league || null) || normalized;
  const rawRating = Number(player?.rating ?? player?.rawRating ?? profile?.rating) || 75;
  const isScoutedKnown = options.isFullyScouted !== false;
  const displayedOvr = options.displayedOvr !== undefined && options.displayedOvr !== null && options.displayedOvr !== ''
    ? String(options.displayedOvr)
    : String(rawRating);

  const isHolo90 = isScoutedKnown
    ? (isHolo90Rating(rawRating) || isHolo90Rating(displayedOvr))
    : isHolo90Rating(displayedOvr);

  const tier = isHolo90 ? 'holo-90' : getCollectorCardTier(isScoutedKnown ? rawRating : 78);
  const variant = options.variant === 'compact' ? 'compact' : 'grid';
  const primaryPos = shortPos(normalized.position);
  const { first, last } = splitName(normalized.name);
  const age = Number(normalized.age ?? profile?.age) || 24;
  const nation = shortNation(normalized.nationality || normalized.nation || profile?.nationality || '');
  const shirtNum = options.shirtNumber ?? normalized.shirtNumber ?? profile?.shirtNumber ?? '';
  const clubText = options.clubLabel
    ?? normalized.clubName
    ?? (options.league ? profile?.currentClub : (normalized.originClub || normalized.club || profile?.originClub))
    ?? 'Super League';
  const ovrLabel = options.ovrLabel || 'OVR';
  const portraitSize = Number(options.portraitSize) || (variant === 'compact' ? 54 : 104);

  const holoClass = isHolo90 ? 'is-holo-90' : `is-tier-${tier}`;
  const holoAttr = isHolo90 ? ' data-holo-card="1"' : '';
  const cardActionAttr = options.cardAction
    ? ` data-action="${esc(options.cardAction)}"`
    : '';
  const extraClass = options.className ? ` ${esc(options.className)}` : '';

  const portraitHtml = renderPlayerPortrait(normalized, {
    className: variant === 'compact' ? 'sd-card-portrait is-compact' : 'sd-card-portrait',
    size: portraitSize,
    alt: normalized.name,
  });

  const holoLayersHtml = isHolo90
    ? `<span class="sd-holo-foil" aria-hidden="true"></span><span class="sd-holo-glare" aria-hidden="true"></span>`
    : `<span class="sd-card-spotlight" aria-hidden="true"></span>`;

  const holoBadgeHtml = isHolo90
    ? `<span class="sd-holo-icon-badge" title="90+ OVR Holographic Icon">${icon('sparkle', { size: 10 })}<span>90+ HOLO ICON</span></span>`
    : '';

  if (variant === 'compact') {
    const compactActions = options.actionsHtml || (options.primaryAction ? `
      <button
        type="button"
        class="button ${options.primaryAction.primary ? 'primary' : 'light'} small"
        data-action="${esc(options.primaryAction.action)}"
        data-player-id="${esc(normalized.id)}">
        ${esc(options.primaryAction.label)}
      </button>
    ` : '');

    return `
      <article
        class="sd-collector-card is-compact ${holoClass}${extraClass}"
        data-collector-card="1"
        data-spotlight-card="1"
        data-player-id="${esc(normalized.id)}"${holoAttr}${cardActionAttr}>
        ${holoLayersHtml}
        <div class="sd-compact-portrait-wrap">
          ${portraitHtml}
        </div>
        <div class="sd-compact-body">
          <div class="sd-compact-top">
            <span class="sd-pos-chip is-xs">${esc(primaryPos)}</span>
            <button type="button" class="sd-inline-name-btn" data-action="open-pes-player" data-player-id="${esc(normalized.id)}">
              <strong>${esc(normalized.name)}</strong>
            </button>
            ${isHolo90 ? `<span class="sd-holo-mini-tag">90+ HOLO</span>` : ''}
          </div>
          <div class="sd-compact-meta">
            <span>${esc(clubText)}</span>
            ${options.subMeta ? `<span>· ${esc(options.subMeta)}</span>` : `<span>· ${age} J.</span>`}
          </div>
        </div>
        <div class="sd-compact-right">
          <button
            type="button"
            class="sd-ovr-medallion is-sm ${isHolo90 ? 'is-holo-medallion' : ''}"
            data-action="open-pes-player"
            data-player-id="${esc(normalized.id)}"
            title="Spielerwerte &amp; Hexagon ansehen">
            <small>${esc(ovrLabel)}</small>
            <strong>${esc(displayedOvr)}</strong>
          </button>
          ${compactActions}
        </div>
      </article>
    `;
  }

  const hex = profile?.hexagon || { PAC: 76, SHO: 74, PAS: 75, DRI: 76, DEF: 66, PHY: 74 };
  const statEntries = Array.isArray(options.stats) && options.stats.length === 6
    ? options.stats
    : [
        { key: 'TEM', val: hex.PAC ?? 76 },
        { key: 'SCH', val: hex.SHO ?? 74 },
        { key: 'PAS', val: hex.PAS ?? 75 },
        { key: 'DRI', val: hex.DRI ?? 76 },
        { key: 'DEF', val: hex.DEF ?? 66 },
        { key: 'PHY', val: hex.PHY ?? 74 },
      ];

  const statsHtml = statEntries.map((st) => {
    const num = Number(st.val);
    const statHot = Number.isFinite(num) && num >= 90 ? 'is-stat-90' : (Number.isFinite(num) && num >= 84 ? 'is-stat-85' : '');
    return `
      <div class="sd-stat-cell ${statHot}">
        <small>${esc(st.key)}</small>
        <strong>${esc(st.val)}</strong>
      </div>
    `;
  }).join('');

  let footerActionsHtml = options.actionsHtml || '';
  if (!footerActionsHtml) {
    const pAct = options.primaryAction;
    const sAct = options.secondaryAction !== null
      ? (options.secondaryAction || { label: 'Profil', action: 'open-pes-player' })
      : null;

    footerActionsHtml = `
      ${pAct ? `
        <button
          type="button"
          class="${esc(pAct.className || 'button primary small sd-card-cta')}"
          data-action="${esc(pAct.action)}"
          data-player-id="${esc(normalized.id)}"
          ${pAct.teamId ? `data-team-id="${esc(pAct.teamId)}"` : ''}
          ${pAct.years ? `data-years="${esc(pAct.years)}"` : ''}
          ${pAct.disabled ? 'disabled' : ''}>
          ${esc(pAct.label)}
        </button>
      ` : ''}
      ${sAct ? `
        <button
          type="button"
          class="${esc(sAct.className || 'button light small sd-card-sec-btn')}"
          data-action="${esc(sAct.action)}"
          data-player-id="${esc(normalized.id)}">
          ${esc(sAct.label)}
        </button>
      ` : ''}
    `;
  }

  const cornerTag = options.cornerBadge
    ? `<span class="sd-corner-pill ${options.cornerBadgeClass ? esc(options.cornerBadgeClass) : ''}">${esc(options.cornerBadge)}</span>`
    : (normalized.isGeneratedTalent
        ? `<span class="sd-corner-pill is-wonderkid">WUNDERKIND</span>`
        : (shirtNum ? `<span class="sd-jersey-pill">#${esc(shirtNum)}</span>` : ''));

  return `
    <article
      class="sd-collector-card is-grid ${holoClass}${extraClass}"
      data-collector-card="1"
      data-spotlight-card="1"
      data-player-id="${esc(normalized.id)}"${holoAttr}${cardActionAttr}>
      ${holoLayersHtml}

      <header class="sd-card-top">
        <div class="sd-card-rating-stack">
          <button
            type="button"
            class="sd-ovr-medallion ${isHolo90 ? 'is-holo-medallion' : ''}"
            data-action="open-pes-player"
            data-player-id="${esc(normalized.id)}"
            title="Klicken für FIFA 16 Einzelwerte &amp; Hexagon">
            <strong class="sd-ovr-value">${esc(displayedOvr)}</strong>
            <small class="sd-ovr-label">${esc(ovrLabel)}</small>
          </button>
          <span class="sd-pos-chip">${esc(primaryPos)}</span>
        </div>

        <div class="sd-card-top-right">
          ${holoBadgeHtml}
          ${cornerTag}
        </div>
      </header>

      <div class="sd-portrait-stage">
        <div class="sd-portrait-aura" aria-hidden="true"></div>
        <div class="sd-portrait-ring" aria-hidden="true"></div>
        ${portraitHtml}
        ${options.stageBadge ? `<span class="sd-stage-badge ${esc(options.stageBadgeClass || '')}">${esc(options.stageBadge)}</span>` : ''}
      </div>

      <div class="sd-identity-plate">
        ${first ? `<span class="sd-first-name">${esc(first)}</span>` : `<span class="sd-first-name">&nbsp;</span>`}
        <h4 class="sd-last-name">
          <button type="button" class="sd-name-trigger" data-action="open-pes-player" data-player-id="${esc(normalized.id)}">
            ${esc(last)}
          </button>
        </h4>
        <div class="sd-club-line">
          <span class="sd-club-name">${esc(clubText)}</span>
          <span class="sd-dot" aria-hidden="true">·</span>
          <span>${age} J.</span>
          ${nation ? `<span class="sd-dot" aria-hidden="true">·</span><span>${esc(nation)}</span>` : ''}
        </div>
        ${options.subMeta ? `<div class="sd-submeta-pill">${esc(options.subMeta)}</div>` : ''}
      </div>

      <div class="sd-stats-matrix" aria-label="Spieler-Kernwerte">
        ${statsHtml}
      </div>

      <footer class="sd-card-actions">
        ${footerActionsHtml}
      </footer>
    </article>
  `;
}

/**
 * Mounts pointer-reactive 3D Prismatic Holo-Foil & Superdesign Spotlight tracking.
 * Uses event delegation with single-frame rAF batching and ZERO idle CPU/rAF drain.
 */
export function mountSuperdesignUI(root = typeof document !== 'undefined' ? document : null) {
  if (!root || typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  const doc = root.ownerDocument || document;
  if (mountedDocs.has(doc)) {
    return () => {};
  }
  mountedDocs.add(doc);

  const reducedMotion = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  let activeCard = null;
  let pendingEvent = null;
  let rafId = 0;

  const resetCard = (el) => {
    if (!el) return;
    el.style.setProperty('--holo-active', '0');
    el.style.setProperty('--sd-rx', '0deg');
    el.style.setProperty('--sd-ry', '0deg');
  };

  const flushPointerFrame = () => {
    rafId = 0;
    const ev = pendingEvent;
    pendingEvent = null;
    if (!ev || !(ev.target instanceof Element)) return;

    const card = ev.target.closest('[data-holo-card], .is-holo-90, [data-spotlight-card], .sd-collector-card');
    if (activeCard && activeCard !== card) {
      resetCard(activeCard);
      activeCard = null;
    }
    if (!card) return;

    const rect = card.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    activeCard = card;
    const px = clamp((ev.clientX - rect.left) / rect.width, 0, 1);
    const py = clamp((ev.clientY - rect.top) / rect.height, 0, 1);

    const pctX = `${(px * 100).toFixed(1)}%`;
    const pctY = `${(py * 100).toFixed(1)}%`;
    const bgX = `${(50 + (px - 0.5) * 70).toFixed(1)}%`;
    const bgY = `${(50 + (py - 0.5) * 70).toFixed(1)}%`;
    const angle = `${(Math.atan2(py - 0.5, px - 0.5) * (180 / Math.PI) + 135).toFixed(1)}deg`;

    card.style.setProperty('--sd-mx', pctX);
    card.style.setProperty('--sd-my', pctY);
    card.style.setProperty('--holo-x', pctX);
    card.style.setProperty('--holo-y', pctY);
    card.style.setProperty('--holo-bg-x', bgX);
    card.style.setProperty('--holo-bg-y', bgY);
    card.style.setProperty('--holo-angle', angle);
    card.style.setProperty('--holo-active', '1');

    if (!reducedMotion && card.classList.contains('sd-collector-card') && card.classList.contains('is-grid')) {
      const rx = ((0.5 - py) * 8.5).toFixed(2);
      const ry = ((px - 0.5) * 8.5).toFixed(2);
      card.style.setProperty('--sd-rx', `${rx}deg`);
      card.style.setProperty('--sd-ry', `${ry}deg`);
    }
  };

  const onPointerMove = (ev) => {
    if (ev.pointerType && ev.pointerType !== 'mouse' && ev.pointerType !== 'pen') return;
    pendingEvent = ev;
    if (!rafId) {
      rafId = requestAnimationFrame(flushPointerFrame);
    }
  };

  const onPointerOut = (ev) => {
    if (!ev.relatedTarget && activeCard) {
      resetCard(activeCard);
      activeCard = null;
    }
  };

  doc.addEventListener('pointermove', onPointerMove, { passive: true });
  doc.addEventListener('pointerout', onPointerOut, { passive: true });

  return () => {
    if (rafId) cancelAnimationFrame(rafId);
    resetCard(activeCard);
    doc.removeEventListener('pointermove', onPointerMove);
    doc.removeEventListener('pointerout', onPointerOut);
    mountedDocs.delete(doc);
  };
}
