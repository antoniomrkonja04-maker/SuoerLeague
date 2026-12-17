import { icon } from './icons.mjs';
import {
  getPlayerContract,
  getPlayerScoutingReport,
  getScoutingRecommendations,
  isPlayerShortlisted,
} from './scouting-talent-core.mjs';
import {
  getTeamBonusClausesMetrics,
  getTeamFinanceSummary,
  renderFinanceSplitBar,
  renderFinanceTabView,
} from './mail-finance-agent.mjs';
import {
  SCOUT_ROLES,
  computeScoutEconomics,
  ensureLeagueScoutsInitialized,
  evaluateScoutContractInterest,
  getScoutDisplayInfo,
  getScoutRoleMeta,
  getScoutSpecialtyLabel,
  getTeamScoutSummary,
  nextDayIso,
} from './scouts-core.mjs';
import { analyzeSquadPlanningHeatmap } from './squad-planning-core.mjs';
import { SUPER_LEAGUE_WARP_MESHES } from './warp-carousel.mjs';
import { renderPlayerPortrait } from './player-faces.mjs';
import { renderNationFlagSvg } from './nation-flags.mjs';
import { renderCollectorPlayerCard } from './superdesign-ui.mjs';
import {
  calculatePlayerMarketValue,
  canHijackDeal,
  formatDateDe,
  getTransferBudgetBreakdown,
  getTransferMarketPhase,
  getTransferWindowClosedError,
  isTransferWindowOpen,
} from './transfer-core.mjs';
import {
  FACE_TO_FACE_THRESHOLD,
  getClubRelationship,
  getTeamClubRelationships,
} from './club-relations-core.mjs';
import { canStartFaceToFaceNegotiation } from './face2face-core.mjs';
import { getAllLowerTierPlayers } from './tiers-core.mjs';

function esc(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function fmtMoney(val, digits = 1) {
  return Number(val || 0).toLocaleString('de-DE', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function resolveTimedScoutingUi(league, teamId, playerId, report = null, { isTierPlayer = false, fallbackTier = 1 } = {}) {
  const isFullyScouted = Boolean(report?.isFullyScouted);
  const level = Number(report?.level ?? (isFullyScouted ? 2 : 0));
  const fallbackAssignment = !isFullyScouted && league && playerId
    ? (league.scoutingAssignments || []).find(
        (a) => a && a.status === 'active' && a.type === 'player' && a.playerId === playerId && (!teamId || a.teamId === teamId),
      ) || null
    : null;
  const activeAssignment = report?.activeAssignment || fallbackAssignment;
  const isScoutingActive = !isFullyScouted && Boolean(report?.isScoutingActive || activeAssignment);
  const progressPct = Math.max(
    0,
    Math.min(99, Math.round(Number(report?.assignmentProgressPct ?? activeAssignment?.progressPct ?? report?.progress ?? 0) || 0)),
  );
  const daysRemaining = Math.max(
    1,
    Math.ceil(Number(report?.daysRemaining ?? activeAssignment?.daysRemaining ?? 7) || 7),
  );
  const defaultEst = level >= 1 ? 5 : (fallbackTier === 3 ? 13 : fallbackTier === 2 ? 11 : 9);
  const estimatedDays = Math.max(1, Math.round(Number(report?.estimatedDays ?? defaultEst) || defaultEst));
  const actionName = isTierPlayer ? 'scout-tier-player' : 'scout-player';

  const buttonLabel = isScoutingActive
    ? `Unterwegs (${progressPct}% · ${daysRemaining}T)`
    : level >= 1
      ? `Abschlussbericht (${estimatedDays}T)`
      : `Scout entsenden (${estimatedDays}T)`;
  const badgeLabel = isFullyScouted
    ? '100% Gescoutet'
    : isScoutingActive
      ? `Scout unterwegs · ${progressPct}% · noch ${daysRemaining} T.`
      : level >= 1
        ? 'Vorbericht (50%)'
        : 'Ungescoutet (0%)';

  return {
    isFullyScouted,
    level,
    isScoutingActive,
    progressPct,
    daysRemaining,
    estimatedDays,
    actionName,
    buttonLabel,
    badgeLabel,
  };
}

function buildFogSafeCardStats(report) {
  if (report?.isFullyScouted) return null;
  const keys = [
    { key: 'TEM', hexKey: 'PAC' },
    { key: 'SCH', hexKey: 'SHO' },
    { key: 'PAS', hexKey: 'PAS' },
    { key: 'DRI', hexKey: 'DRI' },
    { key: 'DEF', hexKey: 'DEF' },
    { key: 'PHY', hexKey: 'PHY' },
  ];
  if (Number(report?.level) >= 1 && report?.hexagonDisplay) {
    return keys.map(({ key, hexKey }) => {
      const rawVal = String(report.hexagonDisplay[hexKey] ?? '??').trim();
      // Never leak a single exact number in level-1 partial reports
      const safeVal = /^\d+$/.test(rawVal)
        ? `${Math.max(40, Number(rawVal) - 4)}–${Math.min(99, Number(rawVal) + 4)}`
        : (rawVal || '??');
      return { key, val: safeVal };
    });
  }
  return keys.map(({ key }) => ({ key, val: '??' }));
}

export function renderTransferMarketPhaseBanner(league) {
  const phase = getTransferMarketPhase(league?.currentDate || '');
  const isDeadline = phase.isDeadlineDay;
  const isOpen = phase.isOpen;
  const pendingCount = (league?.mailItems || []).filter((m) => String(m.status || '').toLowerCase() === 'pending_response').length;
  const leakedCount = (league?.pendingDeals || []).filter((d) => d.isLeaked).length
    + (league?.mailItems || []).filter((m) => m.isLeaked && ['pending_response', 'pending'].includes(String(m.status || '').toLowerCase())).length;

  return `
    <section
      class="tx-phase-banner ${isDeadline ? 'is-deadline-day' : isOpen ? 'is-regular' : 'is-closed'}"
      data-testid="${isDeadline ? 'deadline-day-banner' : 'transfer-phase-banner'}"
      data-market-phase="${isDeadline ? 'deadline-day' : isOpen ? 'regular' : 'closed'}">
      <div class="tx-phase-left">
        <div class="tx-phase-kicker-row">
          <span class="tx-phase-badge ${isDeadline ? 'is-deadline' : isOpen ? 'is-open' : 'is-closed'}">
            ${isDeadline ? `${icon('flame', { size: 12 })} <span>DEADLINE DAY LIVE</span>` : isOpen ? `${icon('calendar', { size: 12 })} <span>REGULÄRES TRANSFERFENSTER</span>` : `${icon('lock', { size: 12 })} <span>FENSTER GESCHLOSSEN</span>`}
          </span>
          <strong class="tx-phase-title">${esc(phase.label)}</strong>
        </div>
        <div class="tx-phase-meta">
          <span>Antwortzeit: <b>${esc(phase.responseTimeLabel)}</b></span>
          <span class="tx-phase-dot" aria-hidden="true">·</span>
          <span>KI-Geduld: <b>${isDeadline ? 'Gering (max. 1–2 Runden)' : 'Hoch (4–5 Runden)'}</b></span>
          <span class="tx-phase-dot" aria-hidden="true">·</span>
          <span>Preisniveau: <b>${isDeadline ? 'Panik-Kauf (1.25x–1.55x) / Notverkauf (0.60x–0.80x)' : 'Regulärer Marktwert (0.95x–1.15x)'}</b></span>
        </div>
      </div>
      <div class="tx-phase-right">
        <span class="tx-phase-hint">${isDeadline ? 'Hijacking im Fokus leichter' : 'Hijacking erst nach News-Leak'}</span>
        ${pendingCount > 0 ? `<span class="tr-status-chip is-gold"><b>${pendingCount}</b> wartend</span>` : ''}
        ${leakedCount > 0 ? `<span class="tr-status-chip is-rose"><b>${leakedCount}</b> Leaks aktiv</span>` : ''}
      </div>
    </section>
  `;
}

function buildBudgetWarpCards(finance) {
  const splitPct = Math.round(finance?.splitRatio ?? 75);
  return [
    {
      title: 'Transferbudget\nVerfügbar',
      value: fmtMoney(finance?.transferBudget ?? 150, 1),
      unit: 'Mio €',
      footer: 'Sofort einsetzbar für Ablösen',
      detail: 'slider',
      sliderPct: Math.min(100, Math.max(8, splitPct)),
      labels: ['Gehalt', 'Transfer'],
      numeral: ['#f0d49a', '#fdf6e8'],
      accent: '#e2c07c',
      glow: '#5f87b8',
      mesh: SUPER_LEAGUE_WARP_MESHES.cobaltNeon,
    },
    {
      title: 'Freies Gehalt\nSpielraum',
      value: fmtMoney(finance?.freeWageBudget ?? 20, 1),
      unit: 'Mio/J',
      footer: 'Für neue Spieler & Scouts',
      detail: 'ring',
      numeral: ['#bfd3e8', '#ffffff'],
      accent: '#e2c07c',
      glow: '#5f87b8',
      mesh: SUPER_LEAGUE_WARP_MESHES.obsidianVolt,
    },
    {
      title: 'Kader-Gehalt\nJahresetat',
      value: fmtMoney(finance?.annualPayroll ?? 35, 1),
      unit: 'Mio/J',
      footer: 'Aktuelle Fixkosten pro Saison',
      detail: 'wave',
      numeral: ['#8fb0d4', '#e0f2fe'],
      accent: '#8fb0d4',
      glow: '#3d5a80',
      mesh: SUPER_LEAGUE_WARP_MESHES.midnightCyan,
    },
    {
      title: 'Budget-Split\nTransfer-Anteil',
      value: String(splitPct),
      unit: '%',
      footer: `Gesamtpool: ${fmtMoney(finance?.totalDisposablePool ?? 170, 1)} Mio. €`,
      detail: 'cross',
      labels: ['SUPER LEAGUE'],
      numeral: ['#f0d49a', '#e9cf9d'],
      accent: '#e2c07c',
      glow: '#cfa963',
      mesh: SUPER_LEAGUE_WARP_MESHES.neonPitch,
    },
  ];
}

function splitPlayerName(fullName = '') {
  const parts = String(fullName || 'Spieler').trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return { first: '', last: parts[0] || 'Spieler' };
  return {
    first: parts.slice(0, -1).join(' '),
    last: parts[parts.length - 1],
  };
}

function clubInitials(clubName = 'ESL') {
  const words = String(clubName || 'ESL').replace(/[^A-Za-zÀ-ÖØ-öø-ÿ0-9\s]/g, '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return 'ESL';
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words.slice(0, 3).map((w) => w[0]).join('').toUpperCase();
}

function shortNationCode(nationality = 'INT') {
  const raw = String(nationality || 'INT').trim();
  if (!raw || raw.toLowerCase() === 'international') return 'INT';
  return raw.slice(0, 3).toUpperCase();
}

function renderPitchHeatmapBoard(heatmap, { compact = false, selectedSlotId = '', youthOnly = false } = {}) {
  const targetWidget = youthOnly ? 'youth-planning' : 'squad-planning';
  const heatPayload = esc(JSON.stringify(
    (heatmap.slots || []).map((slot) => ({
      slotId: slot.slotId,
      hx: slot.hx,
      hy: slot.hy,
      urgency: slot.urgency,
      severity: slot.severity,
    }))
  ));

  const pitchInner = `
    <div class="sp-heatmap-pitch is-horizontal ${compact ? 'is-compact' : 'is-full'}" data-testid="${youthOnly ? 'youth-heatmap-pitch' : 'squad-heatmap-pitch'}">
      <canvas
        class="sp-heatmap-canvas"
        data-pitch-heatmap-canvas="1"
        data-heat-compact="${compact ? '1' : '0'}"
        data-heat-slots="${heatPayload}"
        aria-hidden="true"></canvas>

      <div class="sp-pitch-lines is-horizontal" aria-hidden="true">
        <span class="sp-pitch-halfway-v"></span>
        <span class="sp-pitch-circle-h"></span>
        <span class="sp-pitch-center-dot"></span>
        <span class="sp-pitch-box-h is-left"></span>
        <span class="sp-pitch-box-h is-right"></span>
        <span class="sp-pitch-six-h is-left"></span>
        <span class="sp-pitch-six-h is-right"></span>
      </div>

      ${heatmap.slots.map((slot) => {
        const isSelected = !compact && selectedSlotId === slot.slotId;
        const playerShort = slot.currentPlayer
          ? slot.currentPlayer.name.split(' ').slice(-1)[0]
          : 'Vakant';
        const ovrBadge = slot.currentPlayer ? `${slot.currentPlayer.rating}` : '--';
        return `
          <button
            type="button"
            class="sp-heat-node is-${slot.severity} ${isSelected ? 'is-selected' : ''} ${compact ? 'is-compact' : 'is-blended'}"
            style="left:${slot.hx}%;top:${slot.hy}%;--heat-color:${slot.hex};--heat-glow:${slot.glowRgba};--heat-bg:${slot.bgRgba};--heat-border:${slot.borderRgba};"
            data-action="${compact ? 'open-heatmap-slot' : 'open-position-scouting'}"
            data-widget="${targetWidget}"
            data-slot-id="${esc(slot.slotId)}"
            aria-label="${esc(`${slot.label} (${slot.slotId}) — Bedarf ${slot.urgency}% — ${slot.fullyScoutedCount} von ${slot.totalTargetsCount} gescoutet`)}">
            <span class="sp-heat-aura" aria-hidden="true"></span>
            <span class="sp-heat-core">
              <strong class="sp-heat-pos">${esc(slot.slotId)}</strong>
              <span class="sp-heat-ovr">${esc(ovrBadge)}</span>
            </span>
            ${compact ? '' : `
              <span class="sp-heat-caption" title="${esc(`${slot.fullyScoutedCount} von ${slot.totalTargetsCount} Kandidaten gescoutet`)}">
                <b>${esc(playerShort)}</b>
                <small>${slot.urgency}% · ${slot.fullyScoutedCount}/${slot.totalTargetsCount}</small>
              </span>
            `}
          </button>
        `;
      }).join('')}
    </div>
  `;

  if (compact) return pitchInner;

  return `
    <div class="sp-pitch-3d-stage" data-testid="fullscreen-heatmap-stage">
      <div class="sp-pitch-tilted-plane">
        ${pitchInner}
        <div class="sp-pitch-depth-rim" aria-hidden="true"></div>
      </div>
    </div>
  `;
}

function renderAuthenticProposalDocument(doc, options = {}) {
  const showCrumpleStage = Boolean(options.showCrumpleStage);
  const canAccept = Boolean(options.canAccept);
  const canCounter = Boolean(options.canCounter);
  const canSubmitNew = Boolean(options.canSubmitNew);
  const proposalJson = esc(JSON.stringify({
    docTitle: doc.docTitle,
    refCode: doc.refCode,
    categoryLabel: doc.categoryLabel,
    fromClub: doc.fromClub,
    toClub: doc.toClub,
    playerName: doc.playerName,
    position: doc.position,
    ovrLabel: doc.ovrLabel,
    priceHeading: doc.priceHeading,
    priceLabel: doc.priceLabel,
    termLabel: doc.termLabel,
    bonusLabel: doc.bonusLabel,
    stampText: doc.stampText,
    stampColor: doc.stampColor,
  }));

  return `
    <div class="authentic-doc-shell" data-testid="authentic-proposal-doc">
      ${showCrumpleStage ? `
        <div
          class="paper-crumple-stage"
          id="active-paper-crumple-stage"
          data-paper-crumple="1"
          data-paper-doc="${proposalJson}"
          data-reject-kind="${esc(doc.rejectKind || 'composer')}"
          data-reject-id="${esc(doc.rejectId || '')}">
          <canvas class="paper-crumple-canvas" aria-label="3D Dokument zum Zerknüllen"></canvas>
          <div class="paper-crumple-hud">
            <span class="paper-crumple-hint">Gedrückt halten zum Zerknüllen — oder Button klicken</span>
            <button type="button" class="button light small" data-action="close-crumple-stage">Zurück zum Dokument</button>
          </div>
        </div>
      ` : `
        <article class="authentic-doc-sheet">
          <header class="authentic-doc-header">
            <div class="authentic-doc-brand">
              <span class="authentic-doc-kicker">EUROPEAN SUPER LEAGUE · OFFICIAL CHAMBER</span>
              <h3>${esc(doc.docTitle || 'OFFIZIELLES TRANSFER-PROPOSAL')}</h3>
            </div>
            <div class="authentic-doc-ref">
              <span>REF: ${esc(doc.refCode || 'SL-2026-PROPOSAL')}</span>
              <strong>${esc(doc.categoryLabel || 'SPIELERVERHANDLUNG')}</strong>
            </div>
          </header>

          <div class="authentic-doc-parties">
            <div>
              <small>ANBIETENDER VEREIN</small>
              <strong>${esc(doc.fromClub || 'Super League Club')}</strong>
            </div>
            <div>
              <small>VERTRAGSPARTNER / EMPFÄNGER</small>
              <strong>${esc(doc.toClub || 'Partnerverein')}</strong>
            </div>
          </div>

          <section class="authentic-doc-highlights" aria-label="Hervorgehobene Kernkonditionen">
            <div class="doc-highlight-strip is-player">
              <span class="doc-hl-tag">SPIELER / NAME</span>
              <div class="doc-hl-main">
                <strong>${esc(doc.playerName || 'Spieler')}</strong>
                <span class="doc-hl-meta">${esc(doc.position || 'ST')} · OVR ${esc(doc.ovrLabel || '85')}</span>
              </div>
            </div>

            <div class="doc-highlight-strip is-price">
              <span class="doc-hl-tag">${esc(doc.priceHeading || 'PREIS / ABLÖSESUMME')}</span>
              <div class="doc-hl-main">
                <strong>${esc(doc.priceLabel || '45,0 Mio. €')}</strong>
                <span class="doc-hl-meta">${esc(doc.termLabel || '4 Jahre Laufzeit')}</span>
              </div>
            </div>

            ${doc.bonusLabel ? `
              <div class="doc-subterms">
                <span>Konditionen:</span>
                <strong>${esc(doc.bonusLabel)}</strong>
              </div>
            ` : ''}
          </section>

          <div class="authentic-doc-clauses">
            <p><strong>§ 1 Bindungswirkung:</strong> Dieses Dokument gilt als offizielles Verhandlungs-Proposal im Transfer- und Vertragssystem der European Super League.</p>
            <p><strong>§ 2 Abwicklung:</strong> Mit Annahme oder Einigung auf ein Gegenangebot werden Ablöse, Gehaltsbudget und Kaderrechte unmittelbar verbucht.</p>
          </div>

          <footer class="authentic-doc-footer">
            <div class="doc-sign-line">
              <span></span>
              <small>Sportliche Leitung (${esc(doc.fromClub || 'Manager')})</small>
            </div>
            <div class="doc-stamp">${esc(doc.stampText || 'OFFICIAL PROPOSAL')}</div>
            <div class="doc-sign-line">
              <span></span>
              <small>Super League Lizenzkammer</small>
            </div>
          </footer>
        </article>
      `}

      <div class="authentic-doc-controls">
        ${canSubmitNew ? `
          <form id="sl-proposal-doc-form" class="doc-action-form" data-player-id="${esc(doc.playerId || '')}" data-target-team-id="${esc(doc.targetTeamId || '')}" data-proposal-mode="${esc(doc.proposalMode || 'transfer')}">
            <div class="doc-inline-inputs">
              ${doc.isFreeAgent ? `
                <label class="doc-field">
                  <span>Vertragslaufzeit (Jahre)</span>
                  <select id="doc-proposal-years" name="years">
                    <option value="2">2 Jahre</option>
                    <option value="3">3 Jahre</option>
                    <option value="4" selected>4 Jahre</option>
                    <option value="5">5 Jahre</option>
                  </select>
                </label>
                <label class="doc-field">
                  <span>Jahresgehalt (Mio. €)</span>
                  <input id="doc-proposal-salary" name="salary" type="number" min="0.4" max="40" step="0.2" value="${esc(doc.defaultSalary || 2.5)}">
                </label>
              ` : `
                <label class="doc-field">
                  <span>Angebotener Preis (Mio. €)</span>
                  <input id="doc-proposal-fee" name="fee" type="number" min="0.5" max="400" step="0.5" value="${esc(doc.defaultFee || 35)}">
                </label>
                <label class="doc-field">
                  <span>Notiz / Klausel</span>
                  <input id="doc-proposal-note" name="note" type="text" placeholder="z. B. Sofortige Zahlung" value="${esc(doc.defaultNote || 'Offizielles Transfer-Proposal')}">
                </label>
                ${Array.isArray(doc.swapCandidates) && doc.swapCandidates.length ? `
                  <label class="doc-field">
                    <span>Tauschspieler (optional)</span>
                    <select id="doc-proposal-swap" name="swapPlayerId">
                      <option value="">Kein Tauschspieler</option>
                      ${doc.swapCandidates.map((sp) => `<option value="${esc(sp.playerId)}">${esc(sp.playerName)} (${esc(sp.position)} · OVR ${sp.rating} · ~${sp.marketValue}M)</option>`).join('')}
                    </select>
                  </label>
                ` : ''}
              `}
            </div>
            <div class="doc-btn-row">
              <button type="submit" class="button primary">${icon('send', { size: 15 })} <span>${doc.isFreeAgent ? 'Vertrags-Proposal senden' : 'Transfer-Proposal absenden'}</span></button>
              <button type="button" class="button danger-ghost" data-action="crumple-reject-proposal" data-reject-kind="composer" data-reject-id="${esc(doc.playerId || 'draft')}">${icon('close', { size: 15 })} <span>Verwerfen &amp; Zerknüllen</span></button>
            </div>
          </form>
        ` : `
          ${canCounter ? `
            <div class="doc-counter-row">
              <label class="doc-field">
                <span>${esc(doc.counterLabel || 'Gegenangebot (Mio. €)')}</span>
                <input id="doc-counter-value-input" type="number" min="0.5" max="400" step="0.5" value="${esc(doc.suggestedCounter || 30)}">
              </label>
              <button type="button" class="button light" data-action="counter-proposal-doc" data-doc-kind="${esc(doc.rejectKind || 'mail')}" data-doc-id="${esc(doc.rejectId || '')}">
                ${icon('refresh', { size: 14 })} <span>Gegenangebot senden</span>
              </button>
            </div>
          ` : ''}
          <div class="doc-btn-row">
            ${canAccept ? `
              <button type="button" class="button primary" data-action="accept-proposal-doc" data-doc-kind="${esc(doc.rejectKind || 'mail')}" data-doc-id="${esc(doc.rejectId || '')}">
                ${icon('check', { size: 15 })} <span>Proposal annehmen</span>
              </button>
            ` : ''}
            <button type="button" class="button danger-ghost" data-action="crumple-reject-proposal" data-reject-kind="${esc(doc.rejectKind || 'mail')}" data-reject-id="${esc(doc.rejectId || '')}">
              ${icon('close', { size: 15 })} <span>Ablehnen &amp; Zerknüllen</span>
            </button>
          </div>
        `}
      </div>
    </div>
  `;
}

export function renderToppsFlipCard(card = {}, { isFlipped = false, youthOnly = false, index = 0, total = 8 } = {}) {
  const safeName = card.name || card.playerName || 'Spieler';
  const { first, last } = splitPlayerName(safeName);
  const clubName = card.clubName || card.club || 'Super League';
  const initials = clubInitials(clubName);
  const nationCode = shortNationCode(card.nationality || card.nation);
  const rawRating = Number(card.rawRating ?? card.rating) || 75;
  const isFullyScouted = card.isFullyScouted ?? (card.displayedOvr === undefined || !String(card.displayedOvr).includes('–'));
  const scoutingLevel = Number(card.scoutingLevel ?? (isFullyScouted ? 2 : 0));
  const isScoutingActive = !isFullyScouted && Boolean(card.isScoutingActive);
  const assignmentProgressPct = Math.max(0, Math.min(99, Math.round(Number(card.assignmentProgressPct ?? card.scoutingProgress ?? 0) || 0)));
  const daysRemaining = Math.max(1, Math.ceil(Number(card.daysRemaining ?? 7) || 7));
  const estimatedDays = Math.max(1, Math.round(Number(card.estimatedDays ?? (scoutingLevel >= 1 ? 5 : 9)) || 9));
  const displayedOvr = card.displayedOvr ?? String(rawRating);
  const displayedPotential = card.displayedPotential ?? (isFullyScouted ? String(card.rawPotential ?? card.potential ?? Math.min(99, rawRating + 3)) : '??');
  const isHolo90 = isFullyScouted && (rawRating >= 90 || Number(displayedOvr) >= 90);
  // Fog-of-War: never leak hidden OVR tiers via rarity border classes on unscouted cards
  const rarityClass = isHolo90
    ? 'is-icon is-holo-90'
    : !isFullyScouted
      ? 'is-cobalt is-fog'
      : (rawRating >= 88 ? 'is-icon' : rawRating >= 83 ? 'is-chrome' : 'is-cobalt');
  const holoAttr = isHolo90 ? ' data-holo-card="1"' : '';
  const serialLabel = `${String(index + 1).padStart(2, '0')}/${String(Math.max(index + 1, total)).padStart(2, '0')}`;
  const primaryPos = String(card.position || 'PRO').split(/[,\s/]+/)[0] || 'PRO';
  const age = Number(card.age) || 24;
  const fitScore = Number(card.fitScore) || 90;
  const estimatedFee = Number(card.estimatedFee) || 35;
  const salary = Number(card.salary) || 6.0;
  const contractUntil = card.contractUntil ?? 2029;
  const cardId = card.id || card.playerId || `card-${index}`;
  const backStats = Array.isArray(card.backStats) && card.backStats.length
    ? card.backStats.map((st) => {
        if (isFullyScouted) return st;
        const valText = String(st.value ?? '??');
        const safeVal = /^\d+$/.test(valText) ? '??' : valText;
        return { ...st, value: safeVal, raw: scoutingLevel >= 1 ? 55 : 50 };
      })
    : [
        { key: 'PAC', value: isFullyScouted ? String(rawRating) : '??', raw: isFullyScouted ? rawRating : 50 },
        { key: 'SHO', value: isFullyScouted ? String(rawRating) : '??', raw: isFullyScouted ? rawRating : 50 },
        { key: 'PAS', value: isFullyScouted ? String(rawRating) : '??', raw: isFullyScouted ? rawRating : 50 },
        { key: 'DRI', value: isFullyScouted ? String(rawRating) : '??', raw: isFullyScouted ? rawRating : 50 },
        { key: 'DEF', value: isFullyScouted ? '70' : '??', raw: isFullyScouted ? 70 : 50 },
        { key: 'PHY', value: isFullyScouted ? '78' : '??', raw: isFullyScouted ? 78 : 50 },
      ];
  const scoutBadgeText = isFullyScouted
    ? '100% Gescoutet'
    : isScoutingActive
      ? `Scout unterwegs · ${assignmentProgressPct}%`
      : scoutingLevel >= 1
        ? 'Vorbericht (50%)'
        : 'Fog of War';
  const scoutBtnText = isScoutingActive
    ? `Unterwegs (${assignmentProgressPct}% · ${daysRemaining}T)`
    : scoutingLevel >= 1
      ? `Abschlussbericht (${estimatedDays}T)`
      : `Scout entsenden (${estimatedDays}T)`;
  const displayedValueCell = card.isFreeAgent
    ? 'FREI'
    : isFullyScouted
      ? `${fmtMoney(estimatedFee, 1)}M`
      : (scoutingLevel >= 1 ? 'Geschätzt' : 'Unbek.');

  const portraitHtml = renderPlayerPortrait(
    {
      ...card,
      id: cardId,
      name: safeName,
      club: clubName,
    },
    {
      className: 'topps-cutout-portrait',
      size: 120,
      alt: safeName,
    },
  );

  return `
    <article
      class="topps-flip-card ${rarityClass} ${isFlipped ? 'is-flipped is-showing-back' : ''}"
      data-topps-flip-card="1"
      data-card-player-id="${esc(cardId)}"${holoAttr}
      tabindex="0"
      role="button"
      aria-pressed="${isFlipped ? 'true' : 'false'}"
      aria-label="${esc(`Topps Spielerkarte ${safeName} (${primaryPos}, OVR ${displayedOvr}). Klicken zum Umdrehen für detaillierte Stats.`)}">
            <div class="topps-flip-inner">
        <span class="fut-card-face fut-card-front">
          <span class="fut-holo-foil" aria-hidden="true"></span>
          <span class="pc-frame">
            <span class="pc-deco" aria-hidden="true"></span>
            <span class="pc-main">
              <span class="pc-rail">
                <span class="pc-pos">${esc(primaryPos)}</span>
                ${displayedPotential !== '??' && Number(displayedPotential) > Number(displayedOvr) ? `<span class="pc-pot">POT ${esc(displayedPotential)}</span>` : ''}
                <span class="pc-rule"></span>
              </span>
              <span class="pc-portrait">
                ${portraitHtml}
                <span class="pc-ovr-pill"><b class="pc-rating pc-metal${String(displayedOvr).includes('–') ? ' is-range' : ''}">${esc(displayedOvr)}</b><small>OVR</small></span>
                <span class="pc-scout-tag ${isFullyScouted ? 'is-known' : 'is-fog'}">${esc(scoutBadgeText)}</span>
              </span>
            </span>
            <span class="pc-nameplate">
              ${first ? `<b class="pc-name-first">${esc(first)}</b>` : ''}
              <strong class="pc-name-last">${esc(last)}</strong>
              <small class="pc-sub">${esc(clubName)}</small>
            </span>
            <span class="pc-minirow">
              <span><i>Alter</i><b>${age}</b></span>
              <span><i>Position</i><b>${esc(primaryPos)}</b></span>
              <span><i>${card.isFreeAgent ? 'Status' : 'Wert'}</i><b>${esc(displayedValueCell)}</b></span>
            </span>
          </span>
        </span>
        <span class="fut-card-face fut-card-back">
          <span class="fut-holo-foil" aria-hidden="true"></span>
          <span class="pc-frame">
            <span class="pc-deco" aria-hidden="true"></span>
            <span class="pc-head">
              <span class="pc-id"><b>${esc(safeName)}</b><small>${esc(primaryPos)} · ${esc(clubName)}</small></span>
              <b class="pc-rating sm pc-metal">${esc(displayedOvr)}</b>
              <button type="button" class="sfc-close-flip" data-action="flip-scout-card" data-player-id="${esc(cardId)}" aria-label="Karte zurückdrehen">
                ${icon('flip', { size: 14 })}
              </button>
            </span>
            <span class="pc-label">Attribute</span>
            <span class="pc-bars">${backStats.map((st) => { const valText = String(st.value ?? '??'); const num = /^\d+$/.test(valText) ? Number(valText) : null; const base = scoutingLevel >= 1 ? 55 : 50; const pct = num != null ? Math.max(12, Math.min(100, Math.round(((num - 35) / 64) * 100))) : base; const elite = num != null && num >= 90 ? ' is-elite' : ''; return `<span class="fut-stat-bar-row"><i>${esc(st.key)}</i><span class="fut-stat-bar-track"><span class="fut-stat-bar-fill${elite}" style="--stat-pct:${pct}%"></span></span><b>${esc(valText)}</b></span>`; }).join('')}</span>
            <span class="pc-label">Vertrag &amp; Wert</span>
            <span class="pc-seasons">
              <span class="pc-season-cell"><b>${esc(String(contractUntil))}</b><i>Vertrag bis</i></span>
              <span class="pc-season-cell"><b>${isFullyScouted ? `${fmtMoney(salary, 2)}M` : '??'}</b><i>Gehalt/J.</i></span>
              <span class="pc-season-cell"><b>${esc(displayedValueCell)}</b><i>Wert</i></span>
              <span class="pc-season-cell"><b>${fitScore}%</b><i>Passung</i></span>
            </span>
            <span class="pc-meta">${esc(card.playingStyle || 'Allrounder')} · Fuß: ${esc(card.preferredFoot || 'Rechts')} · ${age} J.</span>
            <span class="pc-extras">
              ${!isFullyScouted ? `
                <button type="button" class="button light small" data-action="scout-player" data-player-id="${esc(cardId)}" ${isScoutingActive ? 'disabled data-scouting-active="1"' : ''}>
                  ${icon('radar', { size: 13 })} <span>${esc(scoutBtnText)}</span>
                </button>
              ` : `
                <button type="button" class="button light small" data-action="open-pes-player" data-player-id="${esc(cardId)}">
                  ${icon('eye', { size: 13 })} <span>Profil</span>
                </button>
              `}
              <button type="button" class="button primary small" data-action="open-proposal-doc" data-player-id="${esc(cardId)}" data-team-id="${esc(card.clubId || '')}" data-youth="${youthOnly ? '1' : '0'}">
                ${icon('send', { size: 13 })} <span>Proposal senden</span>
              </button>
            </span>
          </span>
        </span>
      </div>
    </article>
  `;
}

function renderSubviewHeader(activeWidget, managerTeamName, budgetMio) {
  const widgetTitles = {
    'squad-planning': 'Kaderplanung',
    'youth-planning': 'Jugendspieler & U21',
    relations: 'Vereinsbeziehungen',
    scouts: 'Scouts & Netzwerk',
    budget: 'Finanzen & Budget',
    negotiations: 'Verhandlungen',
  };
  const inShellTabs = [
    { id: 'squad-planning', label: 'Kaderplanung' },
    { id: 'youth-planning', label: 'Jugendspieler' },
    { id: 'relations', label: 'Vereinsbeziehungen' },
  ];
  const currentTitle = widgetTitles[activeWidget] || 'Detailansicht';
  return `
    <header class="sl-subview-header" data-testid="sl-subview-header">
      <div class="sl-subview-left">
        <button type="button" class="button light small" data-action="close-bento-fullscreen">
          ${icon('arrowLeft', { size: 15 })} <span>Zurück zum TransferHub</span>
        </button>
        <div class="sl-subview-breadcrumb">
          <span>TransferHub</span>
          <span aria-hidden="true">/</span>
          <strong>${esc(currentTitle)}</strong>
        </div>
        <div class="sl-subview-club-pill">
          <strong>${esc(managerTeamName)}</strong>
          <span>${fmtMoney(budgetMio, 1)} Mio. €</span>
        </div>
      </div>
      <nav class="sl-subview-switcher" aria-label="TransferHub Teilansichten">
        ${inShellTabs.map((t) => `
          <button
            type="button"
            class="sl-subview-tab ${activeWidget === t.id ? 'is-active' : ''}"
            data-action="expand-bento-widget"
            data-widget="${t.id}">
            ${esc(t.label)}
          </button>
        `).join('')}
        <button type="button" class="sl-subview-tab" data-view="scouting">Scouting</button>
        <button type="button" class="sl-subview-tab" data-view="finances">Finanzen</button>
        <button type="button" class="sl-subview-tab" data-view="mail">Postfach</button>
      </nav>
    </header>
  `;
}

function renderBudgetFullscreen({ league, players, activeManagerTeamId, finance }) {
  const warpCards = buildBudgetWarpCards(finance);
  return `
    <section class="bento-fs-body sl-subview-body is-budget">
      <div class="bento-fs-budget-grid">
        <div class="bento-fs-card is-warp-stage">
          <div class="bento-fs-card-head">
            <div>
              <h2>Budget-Übersicht</h2>
            </div>
            <div class="warp-nav-controls">
              <button type="button" class="button light small" data-warp-prev="1" aria-label="Vorherige Budget-Karte">${icon('arrowLeft', { size: 14 })}</button>
              <button type="button" class="button light small" data-warp-next="1" aria-label="Nächste Budget-Karte">${icon('arrowRight', { size: 14 })}</button>
            </div>
          </div>
          <div
            class="sl-warp-host is-large"
            data-warp-carousel="1"
            data-warp-bg="#040917"
            data-warp-autoplay="true"
            data-warp-cards="${esc(JSON.stringify(warpCards))}">
          </div>
        </div>
        <div class="bento-fs-card">
          ${renderFinanceTabView({ league, players, activeManagerTeamId })}
        </div>
      </div>
    </section>
  `;
}

function renderClubRelationsFullscreen({ league, activeManagerTeamId }) {
  const relations = getTeamClubRelationships(league, activeManagerTeamId)
    .sort((a, b) => b.score - a.score || a.teamName.localeCompare(b.teamName));
  const unlockedCount = relations.filter((r) => r.canFaceToFace).length;
  const teamById = new Map((league?.teams ?? []).map((t) => [t.id, t]));

  const tierClassFor = (tier) => {
    if (tier === 'Ausgezeichnet') return 'is-tier-excellent';
    if (tier === 'Gut') return 'is-tier-good';
    if (tier === 'Neutral') return 'is-tier-neutral';
    if (tier === 'Angespannt') return 'is-tier-tense';
    return 'is-tier-hostile';
  };

  return `
    <section class="sl-subview-body club-relations-panel" data-testid="club-relations-view">
      <div class="club-relations-kpi-strip">
        <div class="club-relations-kpi">
          <span>Liga-Kontakte</span>
          <strong>${relations.length}</strong>
        </div>
        <div class="club-relations-kpi">
          <span>Face-to-Face freigeschaltet</span>
          <strong>${unlockedCount} / ${relations.length}</strong>
        </div>
        <div class="club-relations-kpi">
          <span>Büro-Schwelle (CPU)</span>
          <strong>${FACE_TO_FACE_THRESHOLD} / 100</strong>
        </div>
      </div>

      <div class="club-relations-grid">
        ${relations.map((rel) => {
          const teamObj = teamById.get(rel.teamId);
          const isHuman = teamObj?.managerType === 'human';
          const pctToF2F = Math.min(100, Math.round((rel.score / FACE_TO_FACE_THRESHOLD) * 100));
          const missingPts = Math.max(0, FACE_TO_FACE_THRESHOLD - rel.score);
          const recentHistory = (rel.history || []).slice(-3).reverse();
          const pricePct = Math.round((rel.priceMod - 1) * 100);
          const priceHint = pricePct === 0 ? 'Neutral (0%)' : (pricePct > 0 ? `+${pricePct}% Aufschlag` : `${pricePct}% Rabatt`);
          const tierClass = tierClassFor(rel.tier);
          const isF2fReady = Boolean(rel.canFaceToFace || isHuman);
          return `
            <article class="club-relations-card ${tierClass}" data-club-relation-card="${esc(rel.teamId)}">
              <div class="club-relations-card-head">
                <div class="club-relations-card-title">
                  <span class="club-relations-tier ${tierClass}">${esc(rel.tier)}${isHuman ? ' · Mensch-Manager (H2H)' : ' · CPU-Vorstand'}</span>
                  <h4>${esc(rel.teamName)}</h4>
                  <small class="club-relations-modifiers">Preisfaktor: ${esc(priceHint)} · Geduld: ${rel.patienceMod >= 0 ? `+${rel.patienceMod}` : rel.patienceMod}</small>
                </div>
                <div class="club-relations-score">
                  <strong>${rel.score}</strong>
                  <small>/ 100</small>
                </div>
              </div>
              <div class="club-relations-f2f">
                <div class="club-relations-f2f-row">
                  <span>Face-to-Face Büro (${rel.score}/${FACE_TO_FACE_THRESHOLD})</span>
                  <strong class="${isF2fReady ? 'is-unlocked' : 'is-locked'}">
                    ${isHuman ? 'H2H Einladung aktiv' : rel.canFaceToFace ? 'Freigeschaltet' : `Noch +${missingPts} Punkte`}
                  </strong>
                </div>
                <div class="club-relations-progress-track">
                  <div class="club-relations-progress-fill ${isF2fReady ? 'is-unlocked' : 'is-locked'}" style="width:${isHuman ? 100 : pctToF2F}%"></div>
                </div>
              </div>
              ${recentHistory.length ? `
                <div class="club-relations-history">
                  ${recentHistory.map((h) => `
                    <div class="club-relations-history-row">
                      <span>${esc(h.reason || 'Beziehungs-Update')}</span>
                      <strong class="${h.delta >= 0 ? 'is-positive' : 'is-negative'}">${h.delta >= 0 ? `+${h.delta}` : h.delta}</strong>
                    </div>
                  `).join('')}
                </div>
              ` : '<div class="club-relations-empty">Noch keine gemeinsamen Verhandlungen protokolliert.</div>'}
              <div class="club-relations-actions">
                <button type="button" class="button light small" data-action="open-club-page" data-team-id="${esc(rel.teamId)}">
                  ${icon('eye', { size: 12 })} <span>Club-Seite</span>
                </button>
              </div>
            </article>
          `;
        }).join('')}
      </div>
    </section>
  `;
}

function renderScoutContractModal({ league, activeManagerTeamId, modalState }) {
  if (!modalState?.scoutId) return '';
  const scouts = league?.scouts || [];
  const scout = scouts.find((s) => s && s.id === modalState.scoutId);
  if (!scout) return '';

  const info = getScoutDisplayInfo(league, activeManagerTeamId, scout);
  const econ = computeScoutEconomics(scout);
  const mode = modalState.mode || (scout.clubId === activeManagerTeamId ? 'counter' : (!scout.clubId ? 'hire' : 'poach'));
  const role = modalState.role || scout.role || 'regional';
  const defaultEval = evaluateScoutContractInterest(scout, league, activeManagerTeamId, { role });
  const offeredSalary = Number(modalState.offeredSalary ?? defaultEval.minSalary);
  const contractYears = Number(modalState.contractYears ?? 3);
  const signingBonus = Number(modalState.signingBonus ?? (mode === 'counter' ? 0.5 : 0.3));
  const buyoutFee = Number(modalState.buyoutFee ?? (mode === 'poach' ? Number((econ.buyoutFee * 1.05).toFixed(1)) : 0));
  const releaseClause = modalState.releaseClause || 'standard';

  const evalNow = evaluateScoutContractInterest(scout, league, activeManagerTeamId, {
    role,
    offeredSalary,
    contractYears,
    signingBonus,
    buyoutFee,
    releaseClause,
  });
  const resolveDate = nextDayIso(league?.currentDate || '2026-08-01');
  const titleText = mode === 'counter'
    ? `Gegenangebot: ${scout.name}`
    : mode === 'poach'
      ? `Abwerbe-Vertrag: ${scout.name}`
      : `Vertragsangebot: ${scout.name}`;

  return `
    <div class="sl-scout-modal-backdrop" data-testid="scout-contract-modal" role="dialog" aria-modal="true" aria-label="${esc(titleText)}">
      <div class="sl-scout-modal">
        <header class="sl-scout-modal-head">
          <div>
            <span class="spc-spec">${esc(getScoutSpecialtyLabel(scout.specialty))} · ${esc(scout.clubId ? scout.clubName : 'Arbeitslos')}</span>
            <h3>${esc(titleText)}</h3>
            <small>Stärke: <b>${esc(info.displayedOvr)}</b> · Entscheidung am nächsten Spieltag (${esc(resolveDate)})</small>
          </div>
          <button type="button" class="button light small" data-action="close-scout-contract-modal" aria-label="Schließen">
            ${icon('close', { size: 14 })}
          </button>
        </header>

        ${mode === 'counter' && scout.poachInterest ? `
          <div class="spc-poach-banner">
            <strong>KONKURRENZ-ANGEBOT: ${esc(scout.poachInterest.rivalTeamName)}</strong>
            <span>Bietet ${fmtMoney(scout.poachInterest.offeredSalary, 2)} Mio. €/J. &amp; ${fmtMoney(scout.poachInterest.offeredBuyout, 1)} Mio. € Ablöse — Frist: ${esc(scout.poachInterest.resolvesOnDate || resolveDate)}</span>
          </div>
        ` : ''}

        <form class="sl-scout-modal-form" data-scout-contract-form data-scout-id="${esc(scout.id)}" data-mode="${esc(mode)}">
          <div class="sl-scout-modal-grid">
            <label class="sl-scout-field">
              <span>Vertragsrolle</span>
              <select name="role">
                ${SCOUT_ROLES.map((r) => `<option value="${r.id}" ${r.id === role ? 'selected' : ''}>${esc(r.label)}</option>`).join('')}
              </select>
            </label>
            <label class="sl-scout-field">
              <span>Laufzeit (Jahre)</span>
              <select name="contractYears">
                ${[1, 2, 3, 4, 5].map((yr) => `<option value="${yr}" ${yr === contractYears ? 'selected' : ''}>${yr} Jahr${yr > 1 ? 'e' : ''}</option>`).join('')}
              </select>
            </label>
            <label class="sl-scout-field">
              <span>Jahresgehalt (Mio. €)</span>
              <input type="number" name="offeredSalary" step="0.05" min="0.30" max="20" value="${offeredSalary.toFixed(2)}" required>
            </label>
            ${mode === 'poach' ? `
              <label class="sl-scout-field">
                <span>Ablöse an ${esc(scout.clubName)} (Mio. €)</span>
                <input type="number" name="buyoutFee" step="0.5" min="0.5" max="150" value="${buyoutFee.toFixed(1)}" required>
              </label>
            ` : `
              <label class="sl-scout-field">
                <span>Handgeld / Prämie (Mio. €)</span>
                <input type="number" name="signingBonus" step="0.1" min="0" max="25" value="${signingBonus.toFixed(1)}">
              </label>
            `}
            <label class="sl-scout-field">
              <span>Abwerbe-Schutz</span>
              <select name="releaseClause">
                <option value="standard" ${releaseClause === 'standard' ? 'selected' : ''}>Standard-Klausel</option>
                <option value="protected" ${releaseClause === 'protected' ? 'selected' : ''}>Geschützt (Höhere Ablöse)</option>
              </select>
            </label>
            <div class="sl-scout-interest-meter">
              <span>Scout-Interesse</span>
              <strong class="is-${evalNow.score >= 74 ? 'high' : evalNow.score >= 48 ? 'mid' : 'low'}">${esc(evalNow.label)} (${evalNow.score}%)</strong>
              <small>Sofort-Kosten bei Zuschlag: ${fmtMoney(evalNow.upfrontCost, 1)} Mio. €</small>
            </div>
          </div>

          <div class="sl-scout-modal-foot">
            <button type="button" class="button light small" data-action="close-scout-contract-modal">Abbrechen</button>
            <button type="submit" class="button primary small" ${evalNow.affordable ? '' : 'disabled'}>
              ${icon('contract', { size: 13 })} <span>Angebot absenden · Entscheidung morgen</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  `;
}

export function renderScoutsNetworkPanel({
  league,
  activeManagerTeamId,
  scoutFilter = 'all',
  scoutScope = 'own',
  scoutContractModal = null,
}) {
  const ensured = ensureLeagueScoutsInitialized(league);
  const scouts = ensured.scouts || [];
  const summary = getTeamScoutSummary(ensured.league, activeManagerTeamId);
  const pendingOffers = (ensured.league?.scoutOffers || []).filter(
    (o) => o && o.status === 'pending' && o.fromTeamId === activeManagerTeamId,
  );
  const pendingByScoutId = new Map(pendingOffers.map((o) => [o.scoutId, o]));

  const allOwn = scouts.filter((s) => s.clubId === activeManagerTeamId);
  const allFree = scouts.filter((s) => !s.clubId);
  const allRival = scouts.filter((s) => s.clubId && s.clubId !== activeManagerTeamId);

  const safeScope = ['own', 'free', 'rival'].includes(scoutScope) ? scoutScope : 'own';
  const activeBaseList = safeScope === 'own' ? allOwn : safeScope === 'free' ? allFree : allRival;
  const visibleScouts = activeBaseList
    .filter((s) => scoutFilter === 'all' || s.specialty === scoutFilter)
    .sort((a, b) => (b.ovr || 0) - (a.ovr || 0));

  const scopeTabs = [
    { id: 'own', label: 'In meinem Verein', count: allOwn.length },
    { id: 'free', label: 'Arbeitslos', count: allFree.length },
    { id: 'rival', label: 'Unter Vertrag bei anderen Teams', count: allRival.length },
  ];

  const filterChips = [
    { id: 'all', label: 'Alle Rollen' },
    { id: 'ALL', label: 'Chef-Scouts' },
    { id: 'YOUTH', label: 'Jugend' },
    { id: 'ATT', label: 'Offensive' },
    { id: 'MID', label: 'Mittelfeld' },
    { id: 'DEF', label: 'Defensive' },
    { id: 'GK', label: 'Torwart' },
  ];

  return `
    <section class="sl-subview-body scouts-network-panel" data-testid="scouts-network-panel">
      <div class="scouts-hero-strip">
        <div class="scouts-kpi"><span>Eigene Scouts</span><strong>${summary.count}</strong></div>
        <div class="scouts-kpi"><span>Stärkster Scout</span><strong>${summary.bestOvr ? `${summary.bestOvr} OVR` : '--'}</strong></div>
        <div class="scouts-kpi"><span>Scout-Gehälter</span><strong>${fmtMoney(summary.totalSalary, 2)} Mio. €/J.</strong></div>
        <div class="scouts-kpi"><span>Abwerbe-Alarme</span><strong class="${summary.poachAlerts.length ? 'is-alert' : ''}">${summary.poachAlerts.length}</strong></div>
      </div>

      <div class="scouts-scope-tabs" role="tablist" aria-label="Scout-Bereiche">
        ${scopeTabs.map((tab) => `
          <button
            type="button"
            class="scouts-scope-tab ${safeScope === tab.id ? 'is-active' : ''}"
            data-action="set-scout-scope"
            data-scope="${tab.id}"
            role="tab"
            aria-selected="${safeScope === tab.id}">
            <span>${esc(tab.label)}</span>
            <span class="tr-count-chip">${tab.count}</span>
          </button>
        `).join('')}
      </div>

      ${pendingOffers.length ? `
        <div class="scouts-pending-strip" data-testid="scouts-pending-offers">
          <div class="scouts-pending-head">
            <strong>Laufende Vertragsangebote (${pendingOffers.length})</strong>
            <span>Entscheidung am nächsten Spieltag</span>
          </div>
          <div class="scouts-pending-list">
            ${pendingOffers.map((o) => `
              <div class="scouts-pending-pill">
                <span><b>${esc(o.scoutName)}</b> · ${esc(getScoutRoleMeta(o.role).label)} · ${fmtMoney(o.offeredSalary, 2)} Mio. €/J. (${o.contractYears} J.) · Entscheidung: ${esc(o.resolvesOnDate)}</span>
                <button type="button" class="button light small" data-action="withdraw-scout-offer" data-offer-id="${esc(o.id)}">Zurückziehen</button>
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}

      <div class="scouts-filter-bar" role="tablist" aria-label="Scout-Rollen filtern">
        ${filterChips.map((chip) => {
          const count = chip.id === 'all'
            ? activeBaseList.length
            : activeBaseList.filter((s) => s.specialty === chip.id).length;
          return `
          <button
            type="button"
            class="sl-subview-tab ${scoutFilter === chip.id ? 'is-active' : ''}"
            data-action="set-scout-filter"
            data-filter="${chip.id}">
            <span>${esc(chip.label)}</span>
            <span class="tr-count-chip">${count}</span>
          </button>
        `;
        }).join('')}
      </div>

      <div class="scouts-section">
        <div class="scouts-sec-head">
          <h3>${esc(scopeTabs.find((t) => t.id === safeScope)?.label || 'Scouts')} <span class="tr-count-chip">${visibleScouts.length}</span></h3>
        </div>
        <div class="scouts-cards-grid">
          ${visibleScouts.length ? visibleScouts.slice(0, 24).map((s) => {
            const info = getScoutDisplayInfo(ensured.league, activeManagerTeamId, s);
            const econ = computeScoutEconomics(s);
            const pendingOffer = pendingByScoutId.get(s.id);

            if (safeScope === 'own') {
              return `
                <article class="scout-profile-card is-owned ${s.poachInterest ? 'is-poach-alert' : ''}">
                  <div class="spc-head">
                    <div>
                      <span class="spc-spec">${esc(getScoutSpecialtyLabel(s.specialty))} · ${esc(getScoutRoleMeta(s.role || 'regional').label)}</span>
                      <h4>${esc(s.name)}</h4>
                      <small>${esc(s.nationality)} · ${esc(s.region)} · ${s.age} J.</small>
                    </div>
                    <div class="spc-ovr-box is-revealed">
                      <strong>${s.ovr}</strong>
                      <small>EXAKT</small>
                    </div>
                  </div>
                  <div class="spc-contract-meta">
                    <span>Vertrag bis <b>${s.contractUntil}</b></span>
                    <span>Gehalt <b>${fmtMoney(s.salary, 2)} Mio. €/J.</b></span>
                    <span>Schutz-Stufe <b>${s.retentionLevel || 1}/5</b></span>
                  </div>
                  ${s.poachInterest ? `
                    <div class="spc-poach-banner">
                      <strong>ABWERBE-VERSUCH: ${esc(s.poachInterest.rivalTeamName)}</strong>
                      <span>Bietet ${fmtMoney(s.poachInterest.offeredSalary, 2)} Mio. €/J. &amp; ${fmtMoney(s.poachInterest.offeredBuyout, 1)} Mio. € Ablöse!</span>
                    </div>
                  ` : ''}
                  ${pendingOffer ? `<p class="spc-pending-note">Gegenangebot aktiv — Entscheidung am ${esc(pendingOffer.resolvesOnDate)}</p>` : ''}
                  <div class="spc-action-row">
                    <button
                      type="button"
                      class="button primary small"
                      data-action="open-scout-contract-modal"
                      data-scout-id="${esc(s.id)}"
                      data-mode="counter">
                      ${icon('contract', { size: 13 })} <span>${s.poachInterest ? 'Gegenangebot vorlegen' : 'Vertrag verlängern'}</span>
                    </button>
                    <button
                      type="button"
                      class="button light small"
                      data-action="release-scout"
                      data-scout-id="${esc(s.id)}">
                      <span>Entlassen</span>
                    </button>
                  </div>
                </article>
              `;
            }

            if (safeScope === 'free') {
              return `
                <article class="scout-profile-card is-free">
                  <div class="spc-head">
                    <div>
                      <span class="spc-spec">${esc(getScoutSpecialtyLabel(s.specialty))}</span>
                      <h4>${esc(s.name)}</h4>
                      <small>${esc(s.nationality)} · ${esc(s.region)} · ${s.age} J.</small>
                    </div>
                    <div class="spc-ovr-box is-fog">
                      <strong>${esc(info.displayedOvr)}</strong>
                      <small>GESCHÄTZT</small>
                    </div>
                  </div>
                  <div class="spc-contract-meta">
                    <span>Handgeld/Gebühr <b>${fmtMoney(econ.hireFee, 1)} Mio. €</b></span>
                    <span>Gehalt ca. <b>${fmtMoney(econ.annualSalary, 2)} Mio. €/J.</b></span>
                    <span>Status <b>${esc(info.tierLabel)}</b></span>
                  </div>
                  ${pendingOffer ? `<p class="spc-pending-note">Angebot läuft — Entscheidung am ${esc(pendingOffer.resolvesOnDate)}</p>` : ''}
                  <div class="spc-action-row">
                    <button
                      type="button"
                      class="button primary small"
                      data-action="open-scout-contract-modal"
                      data-scout-id="${esc(s.id)}"
                      data-mode="hire">
                      ${icon('plus', { size: 13 })} <span>${pendingOffer ? 'Angebot anpassen' : 'Vertrag anbieten'}</span>
                    </button>
                  </div>
                </article>
              `;
            }

            return `
              <article class="scout-profile-card is-rival">
                <div class="spc-head">
                  <div>
                    <span class="spc-spec">${esc(s.clubName)} · bis ${s.contractUntil}</span>
                    <h4>${esc(s.name)}</h4>
                    <small>${esc(getScoutSpecialtyLabel(s.specialty))} · ${esc(info.poachDifficulty)}</small>
                  </div>
                  <div class="spc-ovr-box is-fog">
                    <strong>${esc(info.displayedOvr)}</strong>
                    <small>VERBORGEN</small>
                  </div>
                </div>
                <div class="spc-contract-meta">
                  <span>Ablöse-Hürde <b>ca. ${fmtMoney(info.buyoutFee, 1)} Mio. €</b></span>
                  <span>Gehalt ca. <b>${fmtMoney(info.poachSalaryThreshold, 2)} Mio. €/J.</b></span>
                  <span>Schutz <b>Stufe ${s.retentionLevel || 1}</b></span>
                </div>
                ${pendingOffer ? `<p class="spc-pending-note">Abwerbe-Angebot läuft — Entscheidung am ${esc(pendingOffer.resolvesOnDate)}</p>` : ''}
                <div class="spc-action-row">
                  <button
                    type="button"
                    class="button light small"
                    data-action="open-scout-contract-modal"
                    data-scout-id="${esc(s.id)}"
                    data-mode="poach">
                    ${icon('hijack', { size: 13 })} <span>${pendingOffer ? 'Angebot anpassen' : `Abwerben (${fmtMoney(info.buyoutFee, 1)} Mio. €)`}</span>
                  </button>
                </div>
              </article>
            `;
          }).join('') : `<p class="empty-note">Keine Scouts in dieser Kategorie gefunden.</p>`}
        </div>
      </div>
      ${renderScoutContractModal({ league: ensured.league, activeManagerTeamId, modalState: scoutContractModal })}
    </section>
  `;
}

function renderSquadPlanningFullscreen({
  league,
  players,
  activeManagerTeamId,
  youthOnly = false,
  selectedSlotId = '',
  positionOverlayOpen = false,
  flippedCardIds = new Set(),
  activeProposalDraft = null,
  crumpleActive = false,
}) {
  const heatmap = analyzeSquadPlanningHeatmap(league, activeManagerTeamId, players, { youthOnly });
  const activeSlot = heatmap.slots.find((s) => s.slotId === selectedSlotId)
    || heatmap.slots.find((s) => s.slotId === heatmap.topNeedSlotId)
    || heatmap.slots[0];

  // FULLSCREEN POSITION SCOUTING VIEW (Only opens when user clicks a position!)
  if (positionOverlayOpen && activeSlot) {
    const targets = activeSlot.recommendedTargets || [];
    return `
      <section class="bento-fs-body is-position-scouting" data-testid="position-scouting-fullscreen">
        <div class="sp-pos-fs-header">
          <div class="sp-pos-fs-left">
            <button type="button" class="button light small" data-action="close-position-scouting">
              ${icon('arrowLeft', { size: 15 })} <span>Zurück zum Spielfeld</span>
            </button>
            <div class="sp-pos-fs-title">
              <div class="sp-pos-fs-meta-line">
                <span class="sp-urgency-text is-${activeSlot.severity}">${esc(activeSlot.slotId)} · ${esc(activeSlot.shortLabel)} (${activeSlot.urgency}%)</span>
                <span aria-hidden="true">·</span>
                <span>${youthOnly ? 'U21 & Akademie-Scouting' : 'Kaderplanung Scouting-Vorschläge'}</span>
              </div>
              <h2>${esc(activeSlot.label)} — Topps Scouting-Deck</h2>
              <p class="sp-drawer-reasons">${activeSlot.reasons.map((r) => esc(r)).join(' · ')}</p>
            </div>
          </div>

          <div class="sp-pos-fs-metrics">
            <div class="sp-metric-block">
              <small>${youthOnly ? 'Bestes U21-Talent' : 'Aktuelle Besetzung'}</small>
              <strong>${activeSlot.currentPlayer ? `${esc(activeSlot.currentPlayer.name)} (${activeSlot.currentPlayer.rating})` : 'Vakant'}</strong>
            </div>
            <div class="sp-metric-block is-accent" data-testid="position-scouted-counter">
              <small>Position gescoutet</small>
              <strong>${activeSlot.fullyScoutedCount} / ${activeSlot.totalTargetsCount}</strong>
            </div>
            <div class="sp-metric-block" data-testid="global-scouted-counter">
              <small>Gesamt gescoutet</small>
              <strong>${heatmap.totalScoutedPlayers} Spieler</strong>
            </div>
          </div>
        </div>

        <nav class="sp-pos-switcher-bar" aria-label="Position wechseln">
          ${heatmap.slots.map((slot) => `
            <button
              type="button"
              class="sp-pos-switch-btn is-${slot.severity} ${slot.slotId === activeSlot.slotId ? 'is-active' : ''}"
              data-action="open-position-scouting"
              data-slot-id="${esc(slot.slotId)}">
              <strong>${esc(slot.slotId)}</strong>
              <span>${slot.urgency}%</span>
              <small>${slot.fullyScoutedCount}/${slot.totalTargetsCount}</small>
            </button>
          `).join('')}
        </nav>

        ${activeProposalDraft ? `
          <div class="sp-proposal-overlay-card is-fullscreen">
            <div class="sp-proposal-bar">
              <strong>Proposal-Dokument vorbereiten</strong>
              <button type="button" class="button light small" data-action="close-proposal-doc">Zurück zu den Karten</button>
            </div>
            ${renderAuthenticProposalDocument({
              ...activeProposalDraft,
              swapCandidates: (league?.draft?.picks || [])
                .filter((pk) => pk.teamId === activeManagerTeamId && !pk.onLoanFromTeamId)
                .map((pk) => ({
                  playerId: pk.playerId,
                  playerName: pk.playerName || pk.name || pk.playerId,
                  position: pk.position || 'CM',
                  rating: Number(pk.rating) || 78,
                  marketValue: Math.round(calculatePlayerMarketValue({ rating: pk.rating || 78, position: pk.position || 'CM', age: pk.age ?? null })),
                }))
                .sort((a, b) => b.rating - a.rating)
                .slice(0, 18),
            }, {
              canSubmitNew: true,
              showCrumpleStage: crumpleActive,
            })}
          </div>
        ` : `
          <div class="sp-cards-heading is-fullscreen">
            <strong>${targets.length} Topps-Karten · ${esc(activeSlot.label)}</strong>
            <span>Klicken oder ziehen zum Umdrehen</span>
          </div>

          <div class="topps-card-grid" data-testid="scout-flip-grid">
            ${targets.length
              ? targets.map((card, idx) => renderToppsFlipCard(card, {
                  isFlipped: flippedCardIds.has(card.id),
                  youthOnly,
                  index: idx,
                  total: targets.length,
                })).join('')
              : `<div class="empty-note">Keine externen ${youthOnly ? 'U21-Talente' : 'Spieler'} für diese Position gefunden.${youthOnly ? ' Klicke zurück zum Spielfeld und generiere "+6 Talente".' : ''}</div>`}
          </div>
        `}
      </section>
    `;
  }

  // FULLSCREEN HORIZONTAL 45-DEGREE THERMAL HEATMAP PITCH (Default when entering Kaderplanung / Jugendspieler)
  return `
    <section class="bento-fs-body is-pitch-fullscreen" data-testid="squad-pitch-fullscreen">
      <div class="sp-pitch-fs-header">
        <div>
          <h2>${youthOnly ? 'U21-Heatmap' : 'Kader-Heatmap'} · ${esc(heatmap.formation)}</h2>
        </div>

        <div class="sp-pitch-fs-telemetry">
          <div class="sp-tele-item">
            <small>Bereitschaft</small>
            <strong>${heatmap.overallReadiness}%</strong>
          </div>
          <div class="sp-tele-item">
            <small>Ø Startelf</small>
            <strong>${heatmap.avgStarterOvr || '--'} OVR</strong>
          </div>
          <div class="sp-tele-item">
            <small>Kritische Zonen</small>
            <strong class="${heatmap.criticalCount ? 'is-hot' : ''}">${heatmap.criticalCount}</strong>
          </div>
          <div class="sp-tele-item is-scouted" data-testid="pitch-scouted-counter">
            <small>Gescoutet</small>
            <strong>${heatmap.totalScoutedPlayers} Spieler <em>(${heatmap.fullyScoutedPlayers} voll · ${heatmap.poolFullyScoutedCount}/${heatmap.poolTotalTargets} Ziel-Karten)</em></strong>
          </div>
          ${youthOnly ? `
            <button type="button" class="button primary small" data-action="generate-random-talents">
              ${icon('sparkle', { size: 14 })} <span>+6 Talente</span>
            </button>
          ` : ''}
        </div>
      </div>

      ${renderPitchHeatmapBoard(heatmap, {
        compact: false,
        selectedSlotId: '',
        youthOnly,
      })}

      <footer class="sp-pitch-fs-footer">
        <div class="sp-heat-legend is-continuous">
          <span class="sp-leg-label">Thermische Bedarfs-Skala</span>
          <span class="sp-heat-gradient-bar" aria-hidden="true"></span>
          <span class="sp-leg-stops">
            <em>Stabil</em>
            <em>Beobachten</em>
            <em>Bedarf hoch</em>
            <em>Kritisch</em>
          </span>
        </div>
        <span class="sp-pitch-interaction-hint">Position anklicken für Scouting-Karten</span>
      </footer>
    </section>
  `;
}

function renderNegotiationsFullscreen({
  league,
  players,
  activeManagerTeamId,
  negSubTab = 'player-transfer', // 'contract' | 'player-transfer'
  selectedNegId = '',
  crumpleActive = false,
}) {
  const managerTeam = (league?.teams || []).find((t) => t.id === activeManagerTeamId) || league?.teams?.[0];
  const calls = (league?.calls || []).filter((c) => [c.callerTeamId, c.targetTeamId].includes(activeManagerTeamId) && ['ringing', 'negotiating'].includes(c.status));
  const f2fSessions = (league?.faceToFaceSessions || []).filter((s) => [s.buyerTeamId, s.sellerTeamId].includes(activeManagerTeamId) && ['active', 'awaiting_consent'].includes(s.status));
  const mailOffers = (league?.mailItems || []).filter((m) => (m.toTeamId === activeManagerTeamId || m.fromTeamId === activeManagerTeamId || m.buyerTeamId === activeManagerTeamId || m.sellerTeamId === activeManagerTeamId) && m.playerId);
  const openHijacks = (league?.pendingDeals || []).filter((d) => d.sellerTeamId !== activeManagerTeamId && d.buyerTeamId !== activeManagerTeamId);

  // Own players for Vertragsverhandlung
  const ownPicks = (league?.draft?.picks || []).filter((pk) => pk.teamId === activeManagerTeamId);
  const playersById = new Map((players || []).map((p) => [p.id, p]));
  const ownContracts = ownPicks.map((pk) => {
    const p = playersById.get(pk.playerId) || { id: pk.playerId, name: pk.playerName, position: pk.position, rating: pk.rating };
    const contract = getPlayerContract(league, p);
    return { ...p, contract };
  }).sort((a, b) => (a.contract.yearsRemaining || 3) - (b.contract.yearsRemaining || 3));

  const ensuredScouts = ensureLeagueScoutsInitialized(league);
  const ownScouts = (ensuredScouts.scouts || []).filter((s) => s.clubId === activeManagerTeamId);
  const activeAgentSessions = (league?.agentNegotiations || []).filter((s) => s.buyerTeamId === activeManagerTeamId && s.status !== 'signed' && s.status !== 'collapsed');

  // Build selected authentic document for Spielerverhandlung
  let activeDoc = null;
  let activeCall = calls.find((c) => c.id === selectedNegId) || calls[0] || null;
  let activeMail = mailOffers.find((m) => m.id === selectedNegId) || (!activeCall ? mailOffers[0] : null);

  if (negSubTab === 'player-transfer') {
    if (activeCall && (!selectedNegId || selectedNegId === activeCall.id || !activeMail)) {
      const lastOffer = activeCall.offers?.at(-1);
      const isIncoming = activeCall.targetTeamId === activeManagerTeamId;
      const otherClub = isIncoming ? activeCall.callerTeamName : activeCall.targetTeamName;
      const phase = getTransferMarketPhase(league?.currentDate || '');
      const isWaitingOffer = lastOffer?.status === 'pending_response';
      const isOfferFromOtherSide = !lastOffer || lastOffer.fromTeamId !== activeManagerTeamId;
      const callMaxPatience = Number.isFinite(activeCall.maxPatience) ? activeCall.maxPatience : phase.patienceMax;
      const callPatience = Number.isFinite(activeCall.patienceRemaining) ? activeCall.patienceRemaining : callMaxPatience;
      const callRespondLabel = lastOffer?.respondAfterDate ? formatDateDe(lastOffer.respondAfterDate) : '';
      const callPlayerRep = lastOffer?.playerId
        ? getPlayerScoutingReport(league, activeManagerTeamId, {
            id: lastOffer.playerId,
            name: lastOffer.playerName,
            position: lastOffer.position,
            rating: lastOffer.rating,
          })
        : null;
      const callOvrLabel = callPlayerRep && !callPlayerRep.isFullyScouted && lastOffer?.sellerTeamId !== activeManagerTeamId
        ? callPlayerRep.displayedOvr
        : String(lastOffer?.rating || '85');
      activeDoc = {
        docTitle: activeCall.isHijack ? 'HIJACK TRANSFER-PROPOSAL' : 'LIVE-TRANSFER-PROPOSAL',
        refCode: `CALL-${activeCall.id.slice(-6).toUpperCase()}`,
        categoryLabel: 'SPIELERVERHANDLUNG (LIVE)',
        fromClub: isIncoming ? otherClub : (managerTeam?.name || 'Dein Verein'),
        toClub: isIncoming ? (managerTeam?.name || 'Dein Verein') : otherClub,
        playerName: lastOffer?.playerName || activeCall.playerName || 'Transferziel auswählen',
        position: lastOffer?.position || 'PRO',
        ovrLabel: callOvrLabel,
        priceHeading: 'AKTUELLES TRANSFER-GEBOT',
        priceLabel: `${fmtMoney(lastOffer?.fee || 35, 1)} Mio. €`,
        termLabel: isWaitingOffer && callRespondLabel
          ? `Antwort erwartet am ${callRespondLabel} · Geduld: ${callPatience}/${callMaxPatience}`
          : activeCall.status === 'ringing'
            ? 'Eingehender Anruf angenommen'
            : `Verhandlungsrunde ${(activeCall.offers?.length || 1)}/${callMaxPatience} · Geduld: ${callPatience}/${callMaxPatience}`,
        bonusLabel: lastOffer?.note || 'Verbindliches Club-zu-Club Transferangebot',
        stampText: isWaitingOffer ? 'WARTET AUF ANTWORT' : (activeCall.status === 'ringing' ? 'INCOMING CALL' : 'LIVE NEGOTIATION'),
        stampColor: isWaitingOffer ? '#d97706' : '#1d4ed8',
        rejectKind: 'call',
        rejectId: activeCall.id,
        suggestedCounter: Number(((lastOffer?.fee || 35) * 1.12).toFixed(1)),
        counterLabel: 'Gegenangebot Ablöse (Mio. €)',
        canAccept: Boolean(lastOffer) && !isWaitingOffer && isOfferFromOtherSide,
        canCounter: !isWaitingOffer && isOfferFromOtherSide,
        isWaitingResponse: isWaitingOffer,
        dealId: activeCall.id,
        respondAfterLabel: callRespondLabel,
        isLeaked: Boolean(activeCall.isLeaked || lastOffer?.isLeaked),
        patienceRemaining: callPatience,
        maxPatience: callMaxPatience,
      };
    } else if (activeMail) {
      const stLower = String(activeMail.status || '').toLowerCase();
      const isIncomingMail = (activeMail.recipientTeamId || activeMail.toTeamId) === activeManagerTeamId;
      const isWaitingMail = stLower === 'pending_response';
      const phase = getTransferMarketPhase(league?.currentDate || '');
      const mailMaxPatience = Number.isFinite(activeMail.maxPatience) ? activeMail.maxPatience : phase.patienceMax;
      const mailPatience = Number.isFinite(activeMail.patienceRemaining) ? activeMail.patienceRemaining : mailMaxPatience;
      const mailRespondLabel = activeMail.respondAfterDate ? formatDateDe(activeMail.respondAfterDate) : '';
      const mailPlayerRep = activeMail.playerId
        ? getPlayerScoutingReport(league, activeManagerTeamId, {
            id: activeMail.playerId,
            name: activeMail.playerName,
            position: activeMail.position,
            rating: activeMail.rating,
          })
        : null;
      const mailOvrLabel = mailPlayerRep && !mailPlayerRep.isFullyScouted && activeMail.sellerTeamId !== activeManagerTeamId && stLower !== 'completed'
        ? mailPlayerRep.displayedOvr
        : String(activeMail.rating || '84');
      activeDoc = {
        docTitle: 'SCHRIFTLICHES TRANSFER-PROPOSAL',
        refCode: `MAIL-${activeMail.id.slice(-6).toUpperCase()}`,
        categoryLabel: 'SPIELERVERHANDLUNG (DOKUMENT)',
        fromClub: activeMail.fromTeamName || activeMail.senderTeamName || 'Anbieter',
        toClub: activeMail.toTeamName || activeMail.recipientTeamName || managerTeam?.name || 'Empfänger',
        playerName: activeMail.playerName || 'Spieler',
        position: activeMail.position || 'PRO',
        ovrLabel: mailOvrLabel,
        priceHeading: 'OFFIZIELLE ABLÖSESUMME',
        priceLabel: `${fmtMoney(activeMail.fee || 30, 1)} Mio. €`,
        termLabel: isWaitingMail && mailRespondLabel
          ? `Antwort erwartet am ${mailRespondLabel} · Geduld: ${mailPatience}/${mailMaxPatience}`
          : stLower === 'agent_stage' || stLower === 'accepted'
            ? 'Ablöse geeinigt · Stufe 2 bereit'
            : stLower === 'countered'
              ? `Gegenangebot offen · Geduld: ${mailPatience}/${mailMaxPatience}`
              : `Antwort ausstehend · Geduld: ${mailPatience}/${mailMaxPatience}`,
        bonusLabel: activeMail.priceRegimeLabel || activeMail.note || 'Offizielles Transferdokument über die Super League Kammer',
        stampText: stLower === 'declined' ? 'ABGELEHNT' : isWaitingMail ? 'WARTET AUF ANTWORT' : 'TRANSFER-DOKUMENT',
        stampColor: stLower === 'declined' ? '#dc2626' : isWaitingMail ? '#d97706' : '#1d4ed8',
        rejectKind: 'mail',
        rejectId: activeMail.id,
        sellerTeamId: activeMail.sellerTeamId,
        buyerTeamId: activeMail.buyerTeamId,
        playerId: activeMail.playerId,
        canEscalateF2F: ['pending', 'pending_response', 'countered', 'agent_stage'].includes(stLower),
        suggestedCounter: Number(((activeMail.fee || 30) * 1.15).toFixed(1)),
        counterLabel: 'Gegenangebot Ablöse (Mio. €)',
        canAccept: isIncomingMail && ['pending', 'countered'].includes(stLower),
        canCounter: isIncomingMail && ['pending', 'countered'].includes(stLower),
        isWaitingResponse: isWaitingMail,
        dealId: activeMail.id,
        respondAfterLabel: mailRespondLabel,
        isLeaked: Boolean(activeMail.isLeaked),
        patienceRemaining: mailPatience,
        maxPatience: mailMaxPatience,
      };
    }
  } else {
    // Vertragsverhandlung document preview (own contract / active agent session / scout retention)
    const selectedPlayer = ownContracts.find((p) => p.id === selectedNegId) || ownContracts[0];
    if (selectedPlayer) {
      const newSal = Number(((selectedPlayer.contract.salary || 4) * 1.15).toFixed(2));
      activeDoc = {
        docTitle: 'SPIELER-VERTRAGSVERHANDLUNG',
        refCode: `CTR-${selectedPlayer.id.slice(-6).toUpperCase()}`,
        categoryLabel: 'VERTRAGSVERHANDLUNG',
        fromClub: managerTeam?.name || 'Dein Verein',
        toClub: `${selectedPlayer.name} & Berater`,
        playerName: selectedPlayer.name,
        position: selectedPlayer.position || 'PRO',
        ovrLabel: String(selectedPlayer.rating || 80),
        priceHeading: 'NEUES JAHRESGEHALT (VORSCHLAG)',
        priceLabel: `${fmtMoney(newSal, 2)} Mio. € / Jahr`,
        termLabel: `Aktuell bis ${selectedPlayer.contract.contractUntil} -> Verlängerung +2 Jahre`,
        bonusLabel: `Ausstiegsklausel: ${fmtMoney(selectedPlayer.contract.releaseClause || 60, 1)} Mio. €`,
        stampText: 'VERTRAGSENTWURF',
        stampColor: '#0f766e',
        rejectKind: 'contract',
        rejectId: selectedPlayer.id,
        suggestedCounter: Number((newSal * 1.08).toFixed(2)),
        counterLabel: 'Neues Jahresgehalt (Mio. €)',
        canAccept: true,
        canCounter: true,
      };
    }
  }

  return `
    <section class="bento-fs-body is-negotiations">
      ${renderTransferMarketPhaseBanner(league)}

      <div class="neg-split-header">
        <div class="neg-category-tabs" role="tablist" aria-label="Verhandlungskategorien">
          <button
            type="button"
            role="tab"
            aria-selected="${negSubTab === 'player-transfer' ? 'true' : 'false'}"
            class="neg-cat-btn ${negSubTab === 'player-transfer' ? 'is-active' : ''}"
            data-action="set-neg-subtab"
            data-subtab="player-transfer">
            ${icon('handshake', { size: 15 })}
            <span>Spielerverhandlung</span>
            <b>${calls.length + mailOffers.length}</b>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected="${negSubTab === 'contract' ? 'true' : 'false'}"
            class="neg-cat-btn ${negSubTab === 'contract' ? 'is-active' : ''}"
            data-action="set-neg-subtab"
            data-subtab="contract">
            ${icon('contract', { size: 15 })}
            <span>Vertragsverhandlung</span>
            <b>${ownContracts.length + activeAgentSessions.length}</b>
          </button>
        </div>

        <div class="neg-quick-actions">
          <button type="button" class="button light small" data-action="expand-bento-widget" data-widget="relations">
            ${icon('handshake', { size: 14 })} <span>Vereinsbeziehungen</span>
          </button>
          <button type="button" class="button light small" data-action="expand-bento-widget" data-widget="squad-planning">
            ${icon('radar', { size: 14 })} <span>Neues Ziel scouten</span>
          </button>
        </div>
      </div>

      <div class="neg-workspace-grid">
        <aside class="neg-list-column">
          ${negSubTab === 'player-transfer' ? `
            ${f2fSessions.length ? `
              <div class="neg-list-group">
                <h4>Aktive Büro-Gespräche / Face-to-Face <span class="tr-count-chip">${f2fSessions.length}</span></h4>
                ${f2fSessions.map((s) => {
                  const isInvite = s.status === 'awaiting_consent';
                  const otherClub = s.buyerTeamId === activeManagerTeamId ? s.sellerTeamName : s.buyerTeamName;
                  const feeVal = s.currentOffer?.baseFeeM ?? s.draftOffer?.baseFeeM ?? s.marketValueM ?? 0;
                  return `
                    <div class="neg-list-card-wrap">
                      <button type="button" class="neg-list-item" data-action="open-face2face-session" data-session-id="${esc(s.id)}">
                        <div class="nli-top">
                          <strong>${esc(s.playerName)}</strong>
                          <span class="nli-badge ${isInvite ? 'is-warn' : 'is-live'}">${isInvite ? 'EINLADUNG' : `RUNDE ${s.round}/${s.maxRounds}`}</span>
                        </div>
                        <small>${esc(otherClub)} · ${fmtMoney(feeVal, 1)} Mio. € · Geduld ${s.patience}/${s.maxPatience}</small>
                      </button>
                    </div>
                  `;
                }).join('')}
              </div>
            ` : ''}

            <div class="neg-list-group">
              <h4>Aktive Live-Gespräche <span class="tr-count-chip">${calls.length}</span></h4>
              ${calls.length ? calls.map((c) => {
                const last = c.offers?.at(-1);
                const other = c.callerTeamId === activeManagerTeamId ? c.targetTeamName : c.callerTeamName;
                return `
                  <button type="button" class="neg-list-item ${activeDoc?.rejectId === c.id ? 'is-selected' : ''}" data-action="select-neg-doc" data-neg-id="${esc(c.id)}">
                    <div class="nli-top">
                      <strong>${esc(last?.playerName || 'Transfergespräch')}</strong>
                      <span class="nli-badge is-live">${c.status === 'ringing' ? 'KLINGELT' : 'LIVE'}</span>
                    </div>
                    <small>${esc(other)} · ${fmtMoney(last?.fee || 0, 1)} Mio. €</small>
                  </button>
                `;
              }).join('') : `<p class="neg-empty-hint">Keine offenen Live-Verhandlungen. Starte ein Angebot direkt auf einer Spielerkarte oder in der Kaderplanung.</p>`}
            </div>

            <div class="neg-list-group">
              <h4>Schriftliche Spieler-Proposals <span class="tr-count-chip">${mailOffers.length}</span></h4>
              ${mailOffers.length ? mailOffers.slice(0, 12).map((m) => {
                const stLower = String(m.status || '').toLowerCase();
                const isWaiting = stLower === 'pending_response';
                const canEscalate = ['pending_response', 'pending', 'countered', 'agent_stage'].includes(stLower);
                const f2fGate = canEscalate ? canStartFaceToFaceNegotiation(league, m.buyerTeamId, m.sellerTeamId) : null;
                const phase = getTransferMarketPhase(league?.currentDate || '');
                const maxPat = Number.isFinite(m.maxPatience) ? m.maxPatience : phase.patienceMax;
                const curPat = Number.isFinite(m.patienceRemaining) ? m.patienceRemaining : maxPat;
                const waitDate = m.respondAfterDate ? formatDateDe(m.respondAfterDate) : '';
                return `
                  <div class="neg-list-card-wrap">
                    <button type="button" class="neg-list-item ${activeDoc?.rejectId === m.id ? 'is-selected' : ''}" data-action="select-neg-doc" data-neg-id="${esc(m.id)}">
                      <div class="nli-top">
                        <strong>${esc(m.playerName || m.subject || 'Transferangebot')}</strong>
                        <span class="nli-badge ${isWaiting ? 'is-warn' : ''}">${isWaiting ? 'WARTET' : esc(m.status || 'offen')}</span>
                      </div>
                      <small>${esc(m.fromTeamName || m.senderTeamName)} -> ${esc(m.toTeamName || m.recipientTeamName)} · ${fmtMoney(m.fee || 0, 1)} Mio. €${m.swapPlayerName ? ` + ${esc(m.swapPlayerName)}` : ''}</small>
                      <div class="neg-item-chips">
                        <span class="neg-leak-badge ${m.isLeaked ? 'is-leaked' : 'is-secret'}" data-leak-status="${m.isLeaked ? 'leaked' : 'secret'}">
                          ${m.isLeaked ? 'NEWS DURCHGESICKERT · HIJACK-GEFAHR' : 'Geheim'}
                        </span>
                        <span class="neg-chip is-steel">Geduld: ${curPat}/${maxPat}</span>
                        ${isWaiting && waitDate ? `<span class="neg-chip is-gold">Antwort erwartet am ${esc(waitDate)}</span>` : ''}
                      </div>
                    </button>
                    ${isWaiting || (canEscalate && f2fGate) ? `
                      <div class="neg-item-actions">
                        ${isWaiting ? `
                          <button type="button" class="button primary small" data-action="rush-transfer-deal" data-deal-id="${esc(m.id)}">
                            ${icon('hijack', { size: 13 })} <span>Beschleunigen (Leak-Risiko)</span>
                          </button>
                        ` : ''}
                        ${canEscalate && f2fGate ? `
                          <button type="button" class="button light small" data-action="escalate-to-face2face" data-mail-id="${esc(m.id)}" data-seller-team-id="${esc(m.sellerTeamId || '')}" data-player-id="${esc(m.playerId || '')}" title="${esc(f2fGate.reason)}" ${f2fGate.allowed ? '' : 'disabled'}>
                            ${icon('handshake', { size: 13 })} <span>${f2fGate.allowed ? 'Ins Büro (Face-to-Face)' : `Büro ab 65 (${f2fGate.relationshipScore}/65)`}</span>
                          </button>
                        ` : ''}
                      </div>
                    ` : ''}
                  </div>
                `;
              }).join('') : `<p class="neg-empty-hint">Noch keine schriftlichen Angebote eingegangen.</p>`}
            </div>

            ${openHijacks.length ? `
              <div class="neg-list-group">
                <h4>Laufende Rivalen-Deals (Hijack-Radar) <span class="tr-count-chip">${openHijacks.length}</span></h4>
                ${openHijacks.slice(0, 5).map((d) => {
                  const hijackCheck = canHijackDeal(d, league?.currentDate || '');
                  const leakBadgeText = hijackCheck.isDeadlineDay
                    ? 'DEADLINE DAY FOKUS · HIJACK OFFEN'
                    : d.isLeaked
                      ? 'NEWS DURCHGESICKERT · HIJACK-GEFAHR'
                      : 'Geheim';
                  return `
                    <div class="neg-hijack-mini" data-hijack-allowed="${hijackCheck.allowed ? '1' : '0'}">
                      <div>
                        <strong>${esc(d.playerName)}</strong>
                        <small>${esc(d.sellerTeamName)} -> ${esc(d.buyerTeamName)} (${fmtMoney(d.currentFee, 1)} Mio. €)</small>
                        <div class="neg-hijack-status ${hijackCheck.allowed ? 'is-open' : 'is-secret'}">
                          ${esc(leakBadgeText)}
                        </div>
                      </div>
                      ${hijackCheck.allowed ? `
                        <button type="button" class="button primary small" data-action="hijack-transfer-deal" data-deal-id="${esc(d.id)}" data-hijack-fee="${d.hijackFee}">
                          Hijack (${fmtMoney(d.hijackFee, 1)}M)
                        </button>
                      ` : `
                        <button type="button" class="button light small" disabled title="Hijacking erst nach News-Leak oder am Deadline Day möglich">
                          ${icon('lock', { size: 12 })} <span>Geheim</span>
                        </button>
                      `}
                    </div>
                  `;
                }).join('')}
              </div>
            ` : ''}
          ` : `
            ${activeAgentSessions.length ? `
              <div class="neg-list-group">
                <h4>Offene Berater-Abschlüsse <span class="tr-count-chip">${activeAgentSessions.length}</span></h4>
                ${activeAgentSessions.map((s) => `
                  <div class="neg-hijack-mini">
                    <div>
                      <strong>${esc(s.playerName)}</strong>
                      <small>Berater: ${esc(s.agent?.agentName || 'Agent')} · Forderung ${fmtMoney(s.demandedSalary, 2)} Mio. €/J.</small>
                    </div>
                    <button type="button" class="button primary small" data-action="open-agent-negotiation-modal" data-session-id="${esc(s.id)}">
                      Verhandeln
                    </button>
                  </div>
                `).join('')}
              </div>
            ` : ''}

            <div class="neg-list-group">
              <h4>Kader-Verträge <span class="tr-count-chip">${ownContracts.length}</span></h4>
              ${ownContracts.slice(0, 10).map((p) => `
                <button type="button" class="neg-list-item ${activeDoc?.rejectId === p.id ? 'is-selected' : ''}" data-action="select-neg-doc" data-neg-id="${esc(p.id)}">
                  <div class="nli-top">
                    <strong>${esc(p.name)} (${p.rating})</strong>
                    <span class="nli-badge ${p.contract.yearsRemaining <= 1 ? 'is-warn' : ''}">bis ${p.contract.contractUntil}</span>
                  </div>
                  <small>${esc(p.position)} · ${fmtMoney(p.contract.salary, 2)} Mio. €/J.</small>
                </button>
              `).join('')}
            </div>

            <div class="neg-list-group">
              <h4>Scout-Verträge &amp; Bindung <span class="tr-count-chip">${ownScouts.length}</span></h4>
              ${ownScouts.map((s) => `
                <div class="neg-hijack-mini">
                  <div>
                    <strong>${esc(s.name)} (${s.ovr} OVR)</strong>
                    <small>${s.poachInterest ? `Abwerbung durch ${esc(s.poachInterest.rivalTeamName)}!` : `bis ${s.contractUntil} · ${fmtMoney(s.salary, 2)} Mio. €/J.`}</small>
                  </div>
                  <button type="button" class="button light small" data-action="retain-scout" data-scout-id="${esc(s.id)}" data-new-salary="${Number(((s.salary || 1.2) * 1.2).toFixed(2))}">
                    Verlängern
                  </button>
                </div>
              `).join('')}
            </div>
          `}
        </aside>

        <div class="neg-doc-column">
          ${activeDoc && (activeDoc.isWaitingResponse || Number.isFinite(activeDoc.patienceRemaining)) ? `
            <div class="neg-doc-telemetry-bar" data-testid="neg-deal-telemetry">
              <div class="neg-telemetry-pills">
                <span class="neg-leak-badge ${activeDoc.isLeaked ? 'is-leaked' : 'is-secret'}" data-leak-status="${activeDoc.isLeaked ? 'leaked' : 'secret'}">
                  ${activeDoc.isLeaked ? 'NEWS DURCHGESICKERT · HIJACK-GEFAHR' : 'Geheim'}
                </span>
                ${Number.isFinite(activeDoc.patienceRemaining) ? `
                  <span class="neg-chip is-steel" data-patience-meter="${activeDoc.patienceRemaining}/${activeDoc.maxPatience || 4}">
                    Geduld: ${activeDoc.patienceRemaining}/${activeDoc.maxPatience || 4}
                  </span>
                ` : ''}
                ${activeDoc.isWaitingResponse && activeDoc.respondAfterLabel ? `
                  <span class="neg-chip is-gold">
                    Antwort erwartet am ${esc(activeDoc.respondAfterLabel)}
                  </span>
                ` : ''}
              </div>
              <div class="neg-telemetry-actions">
                ${activeDoc.isWaitingResponse && activeDoc.dealId ? `
                  <button type="button" class="button primary small" data-action="rush-transfer-deal" data-deal-id="${esc(activeDoc.dealId)}">
                    ${icon('hijack', { size: 13 })} <span>Beschleunigen (Leak-Risiko)</span>
                  </button>
                ` : ''}
                ${activeDoc.canEscalateF2F && activeDoc.rejectKind === 'mail' ? (() => {
                  const gate = canStartFaceToFaceNegotiation(league, activeDoc.buyerTeamId, activeDoc.sellerTeamId);
                  return `
                    <button type="button" class="button light small" data-action="escalate-to-face2face" data-mail-id="${esc(activeDoc.rejectId)}" data-seller-team-id="${esc(activeDoc.sellerTeamId || '')}" data-player-id="${esc(activeDoc.playerId || '')}" title="${esc(gate.reason)}" ${gate.allowed ? '' : 'disabled'}>
                      ${icon('handshake', { size: 13 })} <span>${gate.allowed ? 'Ins Büro (Face-to-Face)' : `Büro ab 65 (${gate.relationshipScore}/65)`}</span>
                    </button>
                  `;
                })() : ''}
              </div>
            </div>
          ` : ''}
          ${activeDoc ? renderAuthenticProposalDocument(activeDoc, {
            canAccept: activeDoc.canAccept,
            canCounter: activeDoc.canCounter,
            showCrumpleStage: crumpleActive,
          }) : `
            <div class="neg-doc-empty">
              <h3>Kein aktives Proposal ausgewählt</h3>
              <p>Wähle links ein laufendes Dokument oder starte in der Kaderplanung bzw. im Scouting-Markt ein neues Transfer-Proposal.</p>
              <button type="button" class="button primary" data-action="expand-bento-widget" data-widget="squad-planning">Zur Kaderplanung</button>
            </div>
          `}
        </div>
      </div>
    </section>
  `;
}

function renderMarketCollectorDeck({
  league,
  players = [],
  activeManagerTeamId = '',
  marketTab = 'recommendations',
  clubFilter = 'all',
  tierFilter = 'all',
  positionFilter = 'all',
  scoutingFilter = 'all',
  searchQuery = '',
}) {
  const activeDeckTab = ['recommendations', 'freeagency', 'market', 'transferlist', 'shortlist'].includes(marketTab) ? marketTab : 'recommendations';
  const safeTierFilter = ['all', 'tier-1', 'tier-2', 'tier-3'].includes(tierFilter) ? tierFilter : 'all';
  const picksByPlayer = new Map((league?.draft?.picks || []).map((pk) => [pk.playerId, pk]));
  const query = String(searchQuery || '').trim().toLowerCase();
  const posFilter = String(positionFilter || 'all').toUpperCase();

  const isPlayerOnTransferList = (playerId) => Boolean(
    league?.playerDynamics?.[playerId]?.transferListed
    || league?.playerMorale?.[playerId]?.transferListed
    || (Array.isArray(league?.transferList) && league.transferList.includes(playerId)),
  );

  // Merge Tier 2 & Tier 3 players when lowerTiers exist or when user filters for Tier 2 / Tier 3
  const includeLowerTiers = Boolean(league?.lowerTiers?.tiers) || safeTierFilter === 'tier-2' || safeTierFilter === 'tier-3';
  const lowerTierPlayers = includeLowerTiers ? getAllLowerTierPlayers(league) : [];
  const existingIds = new Set((players || []).map((p) => p.id));
  const combinedPlayers = [
    ...(players || []),
    ...lowerTierPlayers.filter((p) => !existingIds.has(p.id) && !picksByPlayer.has(p.id)),
  ];

  // Also index persisted transferInquiries for this buyer team
  const latestClubInquiryByPlayer = new Map();
  const latestPlayerInquiryByPlayer = new Map();
  for (const inq of league?.transferInquiries || []) {
    if (!inq || (activeManagerTeamId && inq.buyerTeamId !== activeManagerTeamId)) continue;
    if (inq.type === 'player') latestPlayerInquiryByPlayer.set(inq.playerId, inq);
    else latestClubInquiryByPlayer.set(inq.playerId, inq);
  }

  // Recommendations-Only Mode: Only players discovered via European scouting missions or explicitly scouted
  const recommendations = getScoutingRecommendations(league, activeManagerTeamId, combinedPlayers);
  const recByPlayerId = new Map(recommendations.map((rec) => [rec.playerId, rec]));
  const recommendedPlayers = recommendations.map((rec) => rec.player);
  const activeMissionsCount = (league?.scoutingAssignments || []).filter(
    (a) => a.teamId === activeManagerTeamId && a.status === 'active',
  ).length;

  const transferListedPlayers = combinedPlayers.filter((p) => {
    const owner = picksByPlayer.get(p.id);
    if (!owner || owner.teamId === activeManagerTeamId) return false;
    return isPlayerOnTransferList(p.id);
  });

  const resolvePlayerTierId = (p) => (
    p.tierId === 'tier-2' || p.tier === 2
      ? 'tier-2'
      : (p.tierId === 'tier-3' || p.tier === 3 ? 'tier-3' : 'tier-1')
  );

  const matchesPos = (posStr = '') => {
    if (!posFilter || posFilter === 'ALL') return true;
    const raw = String(posStr || '').toUpperCase();
    if (posFilter === 'ATT') return /\b(ST|CF|SS|LW|RW|AML|AMR|FW|MS|LA|RA)\b/.test(raw);
    if (posFilter === 'MID') return /\b(CM|CAM|CDM|DM|AM|LM|RM|ZOM|ZDM|ZM)\b/.test(raw);
    if (posFilter === 'DEF') return /\b(CB|LB|RB|LWB|RWB|IV|LV|RV|DC|DL|DR)\b/.test(raw);
    if (posFilter === 'GK') return /\b(GK|TW)\b/.test(raw);
    return raw.includes(posFilter);
  };

  const isLowerTierClubPlayer = (p) => Boolean(p.isLowerTierPlayer || p.tier === 2 || p.tier === 3);

  const freeAgentsCount = recommendedPlayers.filter((p) => !picksByPlayer.has(p.id) && !isLowerTierClubPlayer(p)).length;
  const rivalMarketCount = recommendedPlayers.filter((p) => {
    if (isLowerTierClubPlayer(p)) return true;
    const ow = picksByPlayer.get(p.id);
    return ow && ow.teamId !== activeManagerTeamId;
  }).length;
  const shortlistIds = new Set([
    ...(league?.shortlists?.[activeManagerTeamId] || []),
    ...((league?.scouting?.shortlist || [])
      .filter((k) => String(k).startsWith(`${activeManagerTeamId || 'host'}:`))
      .map((k) => String(k).slice(String(k).indexOf(':') + 1))),
  ]);

  const sourcePool = activeDeckTab === 'shortlist'
    ? combinedPlayers.filter((p) => shortlistIds.has(p.id))
    : activeDeckTab === 'transferlist'
      ? transferListedPlayers
      : recommendedPlayers;

  const reportCache = new Map();
  const getCachedReport = (p) => {
    if (!reportCache.has(p.id)) {
      reportCache.set(p.id, getPlayerScoutingReport(league, activeManagerTeamId, p));
    }
    return reportCache.get(p.id);
  };

  const windowOpen = isTransferWindowOpen(league);
  const windowClosedTip = windowOpen ? '' : getTransferWindowClosedError(league);

  const filtered = sourcePool
    .filter((p) => {
      const owner = picksByPlayer.get(p.id);
      const isLt = isLowerTierClubPlayer(p);
      const pTierId = resolvePlayerTierId(p);

      if (activeDeckTab === 'recommendations') {
        if (safeTierFilter !== 'all' && pTierId !== safeTierFilter) return false;
      }
      if (activeDeckTab === 'freeagency') {
        if (owner || isLt) return false;
      }
      if (activeDeckTab === 'market') {
        if (!isLt && (!owner || owner.teamId === activeManagerTeamId)) return false;
        if (safeTierFilter !== 'all' && pTierId !== safeTierFilter) return false;
        if (clubFilter && clubFilter !== 'all') {
          const playerTeamId = isLt ? p.teamId : owner?.teamId;
          if (playerTeamId !== clubFilter) return false;
        }
      }
      if (activeDeckTab === 'transferlist') {
        if (!isPlayerOnTransferList(p.id)) return false;
      }
      if (activeDeckTab === 'shortlist') {
        if (!shortlistIds.has(p.id)) return false;
        if (safeTierFilter !== 'all' && pTierId !== safeTierFilter) return false;
      }
      if (!matchesPos(p.position)) return false;
      if (query) {
        const rec = recByPlayerId.get(p.id);
        const hay = `${p.name || ''} ${p.position || ''} ${owner?.teamName || p.club || ''} ${p.tierLabel || ''} ${rec?.regionLabel || ''}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      if (scoutingFilter && scoutingFilter !== 'all') {
        const rep = getCachedReport(p);
        if (scoutingFilter === 'scouted' && !rep.isFullyScouted) return false;
        if (scoutingFilter === 'unscouted' && rep.isFullyScouted) return false;
      }
      return true;
    })
    .sort((a, b) => {
      // Fog-of-War safe sorting: NEVER sort unscouted players by hidden true OVR!
      const repA = getCachedReport(a);
      const repB = getCachedReport(b);
      if (repA.isFullyScouted !== repB.isFullyScouted) {
        return repA.isFullyScouted ? -1 : 1;
      }
      if (repA.isFullyScouted && repB.isFullyScouted) {
        return (Number(b.rating) || 75) - (Number(a.rating) || 75);
      }
      const progDiff = (Number(repB.assignmentProgressPct ?? repB.progress) || 0) - (Number(repA.assignmentProgressPct ?? repA.progress) || 0);
      if (progDiff !== 0) return progDiff;
      return String(a.name || '').localeCompare(String(b.name || ''));
    })
    .slice(0, 24);

  const emptyRecommendationsHtml = `
    <div class="empty-note scout-rec-empty-cta" data-testid="transferhub-empty-recommendations">
      <h3>Keine Scouting-Empfehlungen</h3>
      <p>
        ${activeMissionsCount > 0 ? `${activeMissionsCount} aktive Aufträge — erste Spieler ab 35% Fortschritt.` : 'Starte einen Scouting-Auftrag auf der Europa-Karte.'}
      </p>
      <button type="button" class="button primary small" data-action="open-scouting-dashboard" data-nav="scouting">
        ${icon('radar', { size: 14 })} <span>Scouting-Aufträge im Scouting-Tab starten</span>
      </button>
    </div>
  `;

  const cardsHtml = filtered.length ? filtered.map((p) => {
    const owner = picksByPlayer.get(p.id);
    const isLt = isLowerTierClubPlayer(p);
    const rep = getCachedReport(p);
    const scoutUi = resolveTimedScoutingUi(league, activeManagerTeamId, p.id, rep, {
      isTierPlayer: isLt,
      fallbackTier: p.tier || 1,
    });
    const rec = recByPlayerId.get(p.id);
    const shortlisted = isPlayerShortlisted(league, activeManagerTeamId, p.id);
    const isFree = !owner && !isLt;
    const mVal = Number.isFinite(Number(p.marketValue))
      ? Number(p.marketValue)
      : calculatePlayerMarketValue({
          rating: p.rating,
          position: p.position,
          age: p.age,
          potential: p.potential,
          tier: p.tier || 1,
          tierId: p.tierId || null,
        });
    const clubLabel = isFree
      ? (p.isGeneratedTalent ? 'Freies Wunderkind' : 'Free Agent')
      : isLt
        ? `${p.club || 'Lower-Tier Club'} · ${p.tier === 3 ? 'Tier 3' : 'Tier 2'}`
        : (owner.teamName || p.club || 'Liga-Club');

    const maskedStats = buildFogSafeCardStats(rep);

    const actionsHtml = isFree ? `
      <div class="tf-card-action-stack">
        <div class="tf-card-primary-row">
          <button type="button" class="button primary small sd-card-cta" data-action="sign-free-agent" data-player-id="${esc(p.id)}" data-years="3">
            Verpflichten
          </button>
          ${!rep.isFullyScouted ? `
            <button type="button" class="button light small" data-action="scout-player" data-player-id="${esc(p.id)}" title="${esc(scoutUi.badgeLabel)}" ${scoutUi.isScoutingActive ? 'disabled data-scouting-active="1"' : ''}>
              ${esc(scoutUi.buttonLabel)}
            </button>
          ` : `
            <button type="button" class="button light small" data-action="open-pes-player" data-player-id="${esc(p.id)}">
              Profil
            </button>
          `}
        </div>
        <div class="tf-card-inquiry-row">
          <button type="button" class="tf-mini-action-btn" data-action="inquire-player" data-player-id="${esc(p.id)}">
            Spieler fragen
          </button>
        </div>
      </div>
    ` : isLt ? `
      <div class="tf-card-action-stack">
        <div class="tf-card-primary-row">
          ${!rep.isFullyScouted ? `
            <button type="button" class="button light small sd-card-cta" data-action="scout-tier-player" data-player-id="${esc(p.id)}" data-team-id="${esc(p.teamId || '')}" title="${esc(scoutUi.badgeLabel)}" ${scoutUi.isScoutingActive ? 'disabled data-scouting-active="1"' : ''}>
              ${esc(scoutUi.buttonLabel)}
            </button>
          ` : ''}
          <button type="button" class="button primary small sd-card-cta" data-action="buy-tier-player" data-team-id="${esc(p.teamId || '')}" data-player-id="${esc(p.id)}" data-fee="${mVal}" ${!windowOpen ? `title="${esc(windowClosedTip)}"` : ''}>
            ${rep.isFullyScouted ? `Kaufen (${mVal}M)` : 'Kaufen'}${!windowOpen ? ' · Zu' : ''}
          </button>
          <button type="button" class="button light small" data-action="open-tier-club" data-team-id="${esc(p.teamId || '')}" data-tier-id="${esc(p.tierId || 'tier-2')}" title="Verein öffnen">
            Verein
          </button>
        </div>
      </div>
    ` : (() => {
      const clubRel = getClubRelationship(league, activeManagerTeamId, owner.teamId);
      const f2fGate = canStartFaceToFaceNegotiation(league, activeManagerTeamId, owner.teamId);
      const playerContract = getPlayerContract(league, p);
      const releaseClauseVal = Number(league?.contracts?.[p.id]?.releaseClause ?? playerContract?.releaseClause ?? 0);
      const clubInq = latestClubInquiryByPlayer.get(p.id);
      const playerInq = latestPlayerInquiryByPlayer.get(p.id);
      const isLoaned = Boolean(owner.onLoanFromTeamId);
      const loanFeeEst = Math.max(1, Math.round(mVal * 0.1));
      const inquiryBadges = [];
      if (clubInq) {
        inquiryBadges.push(clubInq.willing
          ? `Verein: Ja (~${clubInq.minAskingPrice ?? mVal}M)`
          : `Verein: ${clubInq.answer || 'Nein'}`);
      }
      if (playerInq) {
        inquiryBadges.push(`Spieler: ${playerInq.level} (${playerInq.score}%)`);
      }
      return `
      <div class="tf-card-action-stack">
        <div class="tf-card-rel-strip">
          <span>Beziehung: <b>${clubRel.score}/100</b> (${esc(clubRel.tier)})</span>
          <span class="tf-card-f2f-state ${f2fGate.allowed ? 'is-ready' : 'is-locked'}">${f2fGate.mode === 'human-vs-human' ? 'H2H Büro frei' : (f2fGate.allowed ? 'Büro frei' : `Büro ab ${FACE_TO_FACE_THRESHOLD}/100`)}</span>
        </div>
        ${inquiryBadges.length ? `
          <div class="tf-card-inquiries-persisted">
            ${inquiryBadges.map((txt) => `<span class="tf-inquiry-chip">${esc(txt)}</span>`).join('')}
          </div>
        ` : ''}
        <div class="tf-card-primary-row">
          ${!rep.isFullyScouted ? `
            <button type="button" class="button light small sd-card-cta" data-action="scout-player" data-player-id="${esc(p.id)}" title="${esc(scoutUi.badgeLabel)}" ${scoutUi.isScoutingActive ? 'disabled data-scouting-active="1"' : ''}>
              ${esc(scoutUi.buttonLabel)}
            </button>
          ` : ''}
          <button type="button" class="button primary small sd-card-cta" data-action="mail-offer-player" data-team-id="${esc(owner.teamId)}" data-player-id="${esc(p.id)}" ${!windowOpen ? `title="${esc(windowClosedTip)}"` : ''}>
            ${rep.isFullyScouted ? `Angebot (${mVal}M)` : 'Angebot senden'}${!windowOpen ? ' · Zu' : ''}
          </button>
          <button type="button" class="button light small" data-action="toggle-shortlist" data-player-id="${esc(p.id)}" title="Shortlist umschalten">
            ${shortlisted ? 'Gemerkt' : '+ Liste'}
          </button>
        </div>
        <div class="tf-card-inquiry-row">
          <button type="button" class="tf-mini-action-btn" data-action="inquire-club" data-seller-team-id="${esc(owner.teamId)}" data-player-id="${esc(p.id)}">
            Verein fragen
          </button>
          <button type="button" class="tf-mini-action-btn" data-action="inquire-player" data-player-id="${esc(p.id)}">
            Spieler fragen
          </button>
          <button type="button" class="tf-mini-action-btn is-office" data-action="open-face2face" data-buyer-team-id="${esc(activeManagerTeamId)}" data-seller-team-id="${esc(owner.teamId)}" data-player-id="${esc(p.id)}" title="${esc(!windowOpen ? windowClosedTip : f2fGate.reason)}" ${f2fGate.allowed ? '' : 'disabled'}>
            ${f2fGate.allowed ? 'Face-to-Face Büro' : `Face-to-Face Büro (${clubRel.score}/${FACE_TO_FACE_THRESHOLD})`}
          </button>
        </div>
        <div class="tf-card-inquiry-row is-secondary">
          ${releaseClauseVal > 0 && !isLoaned && rep.isFullyScouted ? `
            <button type="button" class="tf-mini-action-btn" data-action="trigger-release-clause" data-player-id="${esc(p.id)}" data-seller-team-id="${esc(owner.teamId)}" data-clause-fee="${releaseClauseVal}" title="${esc(!windowOpen ? windowClosedTip : `Vertragliche Ausstiegsklausel sofort ziehen (${releaseClauseVal} Mio. EUR)`)}">
              Ausstiegsklausel ziehen (${releaseClauseVal}M)
            </button>
          ` : (releaseClauseVal > 0 && !isLoaned ? '<span class="tf-mini-action-btn is-muted" title="Ausstiegsklausel wird nach vollständigem Scouting sichtbar">Klausel nach Scouting</span>' : '')}
          ${!isLoaned ? `
            <button type="button" class="tf-mini-action-btn" data-action="submit-loan-offer" data-player-id="${esc(p.id)}" data-seller-team-id="${esc(owner.teamId)}" data-loan-fee="${loanFeeEst}" data-option-fee="${mVal}" title="${esc(!windowOpen ? windowClosedTip : '1-Saison-Leihe mit Kaufoption anfragen')}">
              ${rep.isFullyScouted ? `Leihe anfragen (${loanFeeEst}M)` : 'Leihe anfragen'}
            </button>
          ` : '<span class="tf-mini-action-btn is-muted">Aktuell ausgeliehen</span>'}
        </div>
      </div>
    `;
    })();

    const isTransferListed = isPlayerOnTransferList(p.id);
    const cornerBadge = isFree
      ? (p.isGeneratedTalent ? 'WUNDERKIND' : 'FREE AGENT')
      : isLt
        ? (p.tier === 3 ? 'TIER 3' : 'TIER 2')
        : isTransferListed
          ? 'TRANSFERLISTE'
          : owner?.onLoanFromTeamId
            ? 'GELIEHEN'
            : (rec?.regionLabel ? rec.regionLabel.split(' ')[0].toUpperCase() : 'EMPFEHLUNG');

    return renderCollectorPlayerCard(p, {
      league,
      displayedOvr: rep.displayedOvr,
      isFullyScouted: rep.isFullyScouted,
      clubLabel,
      cornerBadge,
      cornerBadgeClass: isFree ? (p.isGeneratedTalent ? 'is-wonderkid' : 'is-free') : (isLt ? 'is-free' : ''),
      stageBadge: rep.isFullyScouted ? (isFree ? 'Ablösefrei' : `MW ${mVal}M €`) : scoutUi.badgeLabel,
      stageBadgeClass: rep.isFullyScouted ? 'is-known' : 'is-fog',
      subMeta: p.potential && rep.isFullyScouted
        ? `POT ${p.potential} · Scout ${rep.grade}${rec?.regionLabel ? ` · ${rec.regionLabel}` : ''}`
        : scoutUi.isScoutingActive
          ? `Scout aktiv · ${scoutUi.progressPct}% · noch ${scoutUi.daysRemaining} T.`
          : `Scouting: ${rep.progress}%${rec?.scoutName ? ` · ${rec.scoutName}` : ''}`,
      stats: maskedStats,
      actionsHtml,
    });
  }).join('') : emptyRecommendationsHtml;

  const tier1Rivals = (league?.teams || []).filter((t) => t.id !== activeManagerTeamId);
  const tier2Clubs = league?.lowerTiers?.tiers?.['tier-2']?.teams || [];
  const tier3Clubs = league?.lowerTiers?.tiers?.['tier-3']?.teams || [];
  const clubOptions = safeTierFilter === 'tier-2'
    ? tier2Clubs
    : safeTierFilter === 'tier-3'
      ? tier3Clubs
      : safeTierFilter === 'tier-1'
        ? tier1Rivals
        : [...tier1Rivals, ...tier2Clubs, ...tier3Clubs];

  return `
    <section class="panel sd-market-deck-section tf-deck-section" data-testid="transfer-market-collector-deck" data-recommendations-only="1">
      <div class="panel-header tf-deck-header">
        <div>
          <h2>Scouting-Empfehlungen <span class="tr-count-chip">${recommendations.length}</span></h2>
        </div>
        <div class="tf-deck-header-actions">
          <button type="button" class="button primary small" data-action="open-scouting-dashboard" data-nav="scouting">
            ${icon('radar', { size: 13 })} <span>Scouting-Tab (${activeMissionsCount} aktiv)</span>
          </button>
        </div>
      </div>

      <div class="sd-filter-toolbar tf-filter-toolbar">
        <div class="sd-segmented-pills tf-seg-pills" role="tablist" aria-label="Empfehlungs-Kategorie">
          <button type="button" class="sd-seg-pill ${activeDeckTab === 'recommendations' ? 'is-active' : ''}" data-action="set-tx-hub-tab" data-tab="recommendations">
            <span>Alle Empfehlungen</span> <span class="tr-count-chip">${recommendations.length}</span>
          </button>
          <button type="button" class="sd-seg-pill ${activeDeckTab === 'freeagency' ? 'is-active' : ''}" data-action="set-tx-hub-tab" data-tab="freeagency">
            <span>Free Agents</span> <span class="tr-count-chip">${freeAgentsCount}</span>
          </button>
          <button type="button" class="sd-seg-pill ${activeDeckTab === 'market' ? 'is-active' : ''}" data-action="set-tx-hub-tab" data-tab="market">
            <span>Vereins-Ziele</span> <span class="tr-count-chip">${rivalMarketCount}</span>
          </button>
          <button type="button" class="sd-seg-pill ${activeDeckTab === 'transferlist' ? 'is-active' : ''}" data-action="set-tx-hub-tab" data-tab="transferlist">
            <span>Transferliste</span> <span class="tr-count-chip">${transferListedPlayers.length}</span>
          </button>
          <button type="button" class="sd-seg-pill ${activeDeckTab === 'shortlist' ? 'is-active' : ''}" data-action="set-tx-hub-tab" data-tab="shortlist">
            <span>Shortlist</span> <span class="tr-count-chip">${shortlistIds.size}</span>
          </button>
        </div>

        <div class="sd-market-controls">
          <input
            id="fm-market-search"
            class="sd-search-input"
            type="search"
            placeholder="Empfohlene Spieler oder Region suchen…"
            value="${esc(searchQuery)}"
            data-fm-filter="search"
            aria-label="Empfehlungen durchsuchen">
          <select class="sd-filter-select" data-fm-filter="tier" data-testid="transfer-tier-filter" aria-label="Liga-Stufe filtern">
            <option value="all" ${safeTierFilter === 'all' ? 'selected' : ''}>Alle Ligen</option>
            <option value="tier-1" ${safeTierFilter === 'tier-1' ? 'selected' : ''}>Tier 1</option>
            <option value="tier-2" ${safeTierFilter === 'tier-2' ? 'selected' : ''}>Tier 2</option>
            <option value="tier-3" ${safeTierFilter === 'tier-3' ? 'selected' : ''}>Tier 3</option>
          </select>
          <select class="sd-filter-select" data-fm-filter="position" aria-label="Position filtern">
            <option value="all" ${positionFilter === 'all' ? 'selected' : ''}>Alle Positionen</option>
            <option value="ATT" ${positionFilter === 'ATT' ? 'selected' : ''}>Sturm &amp; Flügel</option>
            <option value="MID" ${positionFilter === 'MID' ? 'selected' : ''}>Mittelfeld</option>
            <option value="DEF" ${positionFilter === 'DEF' ? 'selected' : ''}>Abwehr</option>
            <option value="GK" ${positionFilter === 'GK' ? 'selected' : ''}>Torwart</option>
          </select>
          ${activeDeckTab === 'market' ? `
            <select class="sd-filter-select" data-fm-filter="club" aria-label="Verein filtern">
              <option value="all" ${clubFilter === 'all' ? 'selected' : ''}>Alle Vereine (${clubOptions.length})</option>
              ${clubOptions.map((c) => `<option value="${esc(c.id)}" ${clubFilter === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
            </select>
          ` : ''}
          <select class="sd-filter-select" data-fm-filter="scouting" aria-label="Scouting-Status filtern">
            <option value="all" ${scoutingFilter === 'all' ? 'selected' : ''}>Alle Scouting-Stufen</option>
            <option value="scouted" ${scoutingFilter === 'scouted' ? 'selected' : ''}>100% Gescoutet</option>
            <option value="unscouted" ${scoutingFilter === 'unscouted' ? 'selected' : ''}>Vorbericht (50%)</option>
          </select>
        </div>
      </div>

      <div class="sd-collector-grid">
        ${cardsHtml}
      </div>
    </section>
  `;
}

export function renderCommandTransferHubView({
  league,
  players = [],
  activeManagerTeamId = '',
  expandedWidget = '', // '' | 'budget' | 'scouts' | 'squad-planning' | 'youth-planning' | 'negotiations'
  selectedSlotId = '',
  positionOverlayOpen = false,
  flippedCardIds = new Set(),
  scoutFilter = 'all',
  negSubTab = 'player-transfer',
  selectedNegId = '',
  activeProposalDraft = null,
  crumpleActive = false,
  marketTab = 'recommendations',
  clubFilter = 'all',
  tierFilter = 'all',
  positionFilter = 'all',
  scoutingFilter = 'all',
  searchQuery = '',
  scoutScope = 'own',
  scoutContractModal = null,
} = {}) {
  if (!league) return '';

  const ensuredScouts = ensureLeagueScoutsInitialized(league);
  const workingLeague = ensuredScouts.league;
  const managerTeam = workingLeague.teams.find((t) => t.id === activeManagerTeamId) || workingLeague.teams[0];
  const finance = getTeamFinanceSummary(workingLeague, managerTeam?.id || '', players);
  const scoutSummary = getTeamScoutSummary(workingLeague, managerTeam?.id || '');
  const seniorHeatmap = analyzeSquadPlanningHeatmap(workingLeague, managerTeam?.id || '', players, { youthOnly: false });
  const youthHeatmap = analyzeSquadPlanningHeatmap(workingLeague, managerTeam?.id || '', players, { youthOnly: true });

  // In-shell subview mode (preserves app shell/sidebar)
  if (expandedWidget) {
    let bodyHtml = '';
    if (expandedWidget === 'budget') {
      bodyHtml = renderBudgetFullscreen({ league: workingLeague, players, activeManagerTeamId: managerTeam?.id || '', finance });
    } else if (expandedWidget === 'scouts') {
      bodyHtml = renderScoutsNetworkPanel({ league: workingLeague, activeManagerTeamId: managerTeam?.id || '', scoutFilter, scoutScope, scoutContractModal });
    } else if (expandedWidget === 'squad-planning') {
      bodyHtml = renderSquadPlanningFullscreen({
        league: workingLeague,
        players,
        activeManagerTeamId: managerTeam?.id || '',
        youthOnly: false,
        selectedSlotId,
        positionOverlayOpen,
        flippedCardIds,
        activeProposalDraft,
        crumpleActive,
      });
    } else if (expandedWidget === 'youth-planning') {
      bodyHtml = renderSquadPlanningFullscreen({
        league: workingLeague,
        players,
        activeManagerTeamId: managerTeam?.id || '',
        youthOnly: true,
        selectedSlotId,
        positionOverlayOpen,
        flippedCardIds,
        activeProposalDraft,
        crumpleActive,
      });
    } else if (expandedWidget === 'negotiations') {
      bodyHtml = renderNegotiationsFullscreen({
        league: workingLeague,
        players,
        activeManagerTeamId: managerTeam?.id || '',
        negSubTab,
        selectedNegId,
        crumpleActive,
      });
    } else if (expandedWidget === 'relations') {
      bodyHtml = renderClubRelationsFullscreen({
        league: workingLeague,
        activeManagerTeamId: managerTeam?.id || '',
      });
    }

    return `
      <div class="tx-in-shell-subview" data-testid="bento-subview-${esc(expandedWidget)}">
        ${renderSubviewHeader(expandedWidget, managerTeam?.name || 'Verein', finance.transferBudget)}
        ${bodyHtml}
      </div>
    `;
  }

  // Bento Hub Overview (All widgets use MagicBento!)
  const bonusMetrics = getTeamBonusClausesMetrics(workingLeague, managerTeam?.id || '');
  const budgetBreakdown = getTransferBudgetBreakdown(workingLeague, managerTeam?.id || '');
  const availableReserve = Number(Math.max(0, (finance.totalDisposablePool || 0) - bonusMetrics.pendingVolume).toFixed(1));
  const callsCount = (workingLeague.calls || []).filter((c) => [c.callerTeamId, c.targetTeamId].includes(managerTeam?.id) && ['ringing', 'negotiating'].includes(c.status)).length;
  const mailOfferCount = (workingLeague.mailItems || []).filter((m) => (
    (m.toTeamId === managerTeam?.id || m.fromTeamId === managerTeam?.id || m.buyerTeamId === managerTeam?.id || m.sellerTeamId === managerTeam?.id)
    && m.playerId
    && ['pending', 'pending_response', 'countered', 'agent_stage'].includes(String(m.status || 'pending').toLowerCase())
  )).length;
  const agentCount = (workingLeague.agentNegotiations || []).filter((s) => s.buyerTeamId === managerTeam?.id && !['signed', 'completed', 'walked_away', 'outbid', 'collapsed'].includes(String(s.status || '').toLowerCase())).length;
  const shortlistCount = Array.isArray(workingLeague.shortlists?.[managerTeam?.id || ''])
    ? workingLeague.shortlists[managerTeam.id].length
    : 0;

  // Scouting fog-of-war radar preview (ensures rival players & fog-of-war status appear right on hub overview)
  const picksByPlayer = new Map((workingLeague.draft?.picks || []).map((pk) => [pk.playerId, pk]));
  const rivalPreviewTargets = (players || [])
    .filter((p) => {
      const owner = picksByPlayer.get(p.id);
      return owner && owner.teamId !== managerTeam?.id;
    })
    .slice(0, 3)
    .map((p) => {
      const rep = getPlayerScoutingReport(workingLeague, managerTeam?.id || '', p);
      const scoutUi = resolveTimedScoutingUi(workingLeague, managerTeam?.id || '', p.id, rep);
      return {
        id: p.id,
        name: p.name,
        position: String(p.position || 'PRO').split(/[,\s/]+/)[0] || 'PRO',
        club: picksByPlayer.get(p.id)?.teamName || p.club || 'Rivale',
        displayedOvr: rep.displayedOvr,
        statusLabel: rep.isFullyScouted ? 'Gescoutet' : (scoutUi.isScoutingActive ? `Unterwegs (${scoutUi.progressPct}%)` : (rep.level >= 1 ? 'Vorbericht (50%)' : 'Ungescoutet')),
      };
    });

  const topFreeScouts = (ensuredScouts.scouts || []).filter((s) => !s.clubId).slice(0, 2);

  return `
    <div class="tx-hub-bento-page tf-hub-page" data-testid="transferhub-bento-grid">
      <header class="tx-bento-header tf-hub-header">
        <div class="tf-hub-header-copy">
          <h1>${esc(managerTeam?.name || 'Super League')} · Transfer- &amp; Scouting-Hub</h1>
        </div>
        <div class="tx-bento-head-stats tf-hub-head-stats">
          <span class="tf-head-stat-pill" ${budgetBreakdown.reservedBudget > 0 ? `title="Gesamt: ${fmtMoney(budgetBreakdown.totalBudget, 1)} Mio. € · Reserviert in offenen Geboten: ${fmtMoney(budgetBreakdown.reservedBudget, 1)} Mio. €"` : ''}>
            <small>${budgetBreakdown.reservedBudget > 0 ? `Budget (${fmtMoney(budgetBreakdown.reservedBudget, 1)}M res.)` : 'Budget'}</small>
            <strong data-anim-count="${finance.transferBudget}" data-anim-decimals="1" data-anim-suffix=" Mio. €" data-anim-key="hub-budget">${fmtMoney(finance.transferBudget, 1)} Mio. €</strong>
          </span>
          <span class="tf-head-stat-pill">
            <small>Scouts</small>
            <strong data-anim-count="${scoutSummary.count}" data-anim-decimals="0" data-anim-key="hub-scouts">${scoutSummary.count}</strong>
          </span>
          <span class="tf-head-stat-pill">
            <small>Gescoutet</small>
            <strong data-anim-count="${seniorHeatmap.totalScoutedPlayers}" data-anim-decimals="0" data-anim-key="hub-scouted">${seniorHeatmap.totalScoutedPlayers}</strong>
          </span>
          <span class="tf-head-stat-pill">
            <small>Shortlist</small>
            <strong data-anim-count="${shortlistCount}" data-anim-decimals="0" data-anim-key="hub-shortlist">${shortlistCount}</strong>
          </span>
          <div class="tf-hub-header-actions">
            <button type="button" class="button primary small" data-view="mail">
              ${icon('handshake', { size: 14 })} <span>Verhandlungen</span>
            </button>
            <button type="button" class="button light small" data-action="expand-bento-widget" data-widget="relations">
              ${icon('shield', { size: 14 })} <span>Vereinsbeziehungen</span>
            </button>
          </div>
        </div>
      </header>

      ${renderTransferMarketPhaseBanner(workingLeague)}

      <div class="tx-hub-sections">
        <!-- MAIN WIDGET: SQUAD PLANNING HEATMAP (2x2 Anchor) -->
        <div class="tx-hub-cell is-wide">
          <div class="tx-hub-card panel" data-clickable="" data-widget-card="squad-planning">
            <div class="tx-hub-content sl-widget-inner">
              <div class="sl-widget-head">
                <div>
                  <h2 class="tx-section-title">Squad-Heatmap <span class="tr-count-chip">${esc(seniorHeatmap.formation)}</span></h2>
                </div>
                <button type="button" class="sl-widget-expand-btn" data-action="expand-bento-widget" data-widget="squad-planning">
                  ${icon('maximize', { size: 14 })} <span>Vollbild</span>
                </button>
              </div>

              <div class="sl-widget-heatmap-stage">
                ${renderPitchHeatmapBoard(seniorHeatmap, { compact: true, youthOnly: false })}
                <div class="sl-widget-heatmap-side">
                  <div class="sl-need-list">
                    <small>DRINGENDSTE POSITIONEN</small>
                    ${seniorHeatmap.topNeeds.map((slot) => `
                      <button type="button" class="sl-need-row is-${slot.severity}" data-action="open-heatmap-slot" data-widget="squad-planning" data-slot-id="${esc(slot.slotId)}">
                        <span><b>${esc(slot.slotId)}</b> ${esc(slot.label)}</span>
                        <strong>${slot.urgency}%</strong>
                      </button>
                    `).join('')}
                  </div>
                  ${rivalPreviewTargets.length ? `
                    <div class="sl-radar-preview">
                      <small>SCOUTING-RADAR</small>
                      ${rivalPreviewTargets.map((t) => `
                        <div class="sl-radar-row">
                          <span>${esc(t.name)} <i class="sl-radar-pos">${esc(t.position)}</i></span>
                          <em>${esc(t.displayedOvr)} · ${esc(t.statusLabel)}</em>
                        </div>
                      `).join('')}
                    </div>
                  ` : ''}
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- BUDGET & FINANCE WIDGET (Routes to canonical finances view) -->
        <div class="tx-hub-cell">
          <div class="tx-hub-card panel" data-clickable="" data-view="finances">
            <div class="tx-hub-content sl-widget-inner is-budget-widget tf-compact-finance" data-testid="transferhub-finance-widget">
              <div class="sl-widget-head">
                <div>
                  <h2 class="tx-section-title">Finanzen &amp; Budget</h2>
                </div>
                <div class="sl-widget-head-btns">
                  <button type="button" class="sl-widget-expand-btn" data-view="finances">
                    ${icon('arrowRight', { size: 14 })} <span>Finanzen</span>
                  </button>
                </div>
              </div>

              <div class="tf-compact-kpi-grid">
                <div class="tf-kpi-tile is-compact is-cobalt" data-spotlight-card="1" data-motion-sheen="1">
                  <span class="tf-kpi-sheen" aria-hidden="true"></span>
                  <span class="tf-kpi-kicker">Transferbudget</span>
                  <strong class="tf-kpi-compact-val" data-anim-count="${finance.transferBudget}" data-anim-decimals="1" data-anim-suffix=" Mio. €" data-anim-key="widget-tx-budget">${fmtMoney(finance.transferBudget, 1)} Mio. €</strong>
                </div>
                <div class="tf-kpi-tile is-compact is-volt" data-spotlight-card="1" data-motion-sheen="1">
                  <span class="tf-kpi-sheen" aria-hidden="true"></span>
                  <span class="tf-kpi-kicker">Gehaltsbudget</span>
                  <strong class="tf-kpi-compact-val" data-anim-count="${finance.freeWageBudget}" data-anim-decimals="1" data-anim-suffix=" Mio. €/J." data-anim-key="widget-wage-budget">${fmtMoney(finance.freeWageBudget, 1)} Mio. €/J.</strong>
                </div>
                <div class="tf-kpi-tile is-compact is-cyan" data-spotlight-card="1" data-motion-sheen="1">
                  <span class="tf-kpi-sheen" aria-hidden="true"></span>
                  <span class="tf-kpi-kicker">Verfügbare Reserve</span>
                  <strong class="tf-kpi-compact-val" data-anim-count="${availableReserve}" data-anim-decimals="1" data-anim-suffix=" Mio. €" data-anim-key="widget-reserve">${fmtMoney(availableReserve, 1)} Mio. €</strong>
                </div>
                <div class="tf-kpi-tile is-compact is-amber" data-spotlight-card="1" data-motion-sheen="1">
                  <span class="tf-kpi-sheen" aria-hidden="true"></span>
                  <span class="tf-kpi-kicker">Aktive Bonusklauseln</span>
                  <strong class="tf-kpi-compact-val"><span data-anim-count="${bonusMetrics.activeCount}" data-anim-decimals="0" data-anim-key="widget-bonuses">${bonusMetrics.activeCount}</span> <em>(${fmtMoney(bonusMetrics.pendingVolume, 1)}M)</em></strong>
                </div>
              </div>

              ${renderFinanceSplitBar({
                transferBudget: finance.transferBudget,
                freeWageBudget: finance.freeWageBudget,
                splitRatio: finance.splitRatio,
                compact: true,
              })}
            </div>
          </div>
        </div>

        <!-- SCOUTS WIDGET (Routes to canonical scouting view) -->
        <div class="tx-hub-cell">
          <div class="tx-hub-card panel" data-clickable="" data-view="scouting">
            <div class="tx-hub-content sl-widget-inner">
              <div class="sl-widget-head">
                <div>
                  <h2 class="tx-section-title">Scouts <span class="tr-count-chip">${scoutSummary.count}</span></h2>
                </div>
                <button type="button" class="sl-widget-expand-btn" data-view="scouting">
                  ${icon('arrowRight', { size: 14 })} <span>Scouting</span>
                </button>
              </div>
              <div class="sl-scouts-widget-body">
                <div class="sl-scouts-metrics">
                  <div><span>Aktiv</span><strong>${scoutSummary.count}</strong></div>
                  <div><span>Top OVR</span><strong>${scoutSummary.bestOvr || '--'}</strong></div>
                  <div><span>Alarme</span><strong class="${scoutSummary.poachAlerts.length ? 'is-alert' : ''}">${scoutSummary.poachAlerts.length}</strong></div>
                </div>
                <div class="sl-scouts-preview-list">
                  ${topFreeScouts.map((s) => {
                    const info = getScoutDisplayInfo(workingLeague, managerTeam?.id || '', s);
                    return `
                      <div class="sl-scout-mini-row">
                        <span><strong>${esc(s.name)}</strong> · ${esc(s.region)}</span>
                        <span class="sl-fog-pill">OVR ${esc(info.displayedOvr)}</span>
                      </div>
                    `;
                  }).join('')}
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- YOUTH PLAYERS WIDGET -->
        <div class="tx-hub-cell">
          <div class="tx-hub-card panel" data-clickable="" data-widget-card="youth-planning">
            <div class="tx-hub-content sl-widget-inner">
              <div class="sl-widget-head">
                <div>
                  <h2 class="tx-section-title">Jugend &amp; U21</h2>
                </div>
                <button type="button" class="sl-widget-expand-btn" data-action="expand-bento-widget" data-widget="youth-planning">
                  ${icon('maximize', { size: 14 })} <span>Vollbild</span>
                </button>
              </div>
              <div class="sl-youth-widget-grid">
                ${renderPitchHeatmapBoard(youthHeatmap, { compact: true, youthOnly: true })}
                <div class="sl-youth-widget-copy">
                  <div class="sl-youth-need-tags">
                    ${youthHeatmap.topNeeds.map((s) => `
                      <button type="button" class="sl-mini-slot-tag is-${s.severity}" data-action="open-heatmap-slot" data-widget="youth-planning" data-slot-id="${esc(s.slotId)}">
                        ${esc(s.slotId)} · ${s.urgency}%
                      </button>
                    `).join('')}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- NEGOTIATIONS WIDGET (Routes to canonical mail view) -->
        <div class="tx-hub-cell">
          <div class="tx-hub-card panel" data-clickable="" data-view="mail">
            <div class="tx-hub-content sl-widget-inner">
              <div class="sl-widget-head">
                <div>
                  <h2 class="tx-section-title">Verhandlungen <span class="tr-count-chip">${callsCount + mailOfferCount + agentCount}</span></h2>
                </div>
                <button type="button" class="sl-widget-expand-btn" data-view="mail">
                  ${icon('arrowRight', { size: 14 })} <span>Postfach</span>
                </button>
              </div>
              <div class="sl-neg-widget-split">
                <button type="button" class="sl-neg-tile" data-view="mail">
                  <div class="sl-neg-tile-top">
                    <strong>Spielerverhandlung</strong>
                    <span class="tr-count-chip">${callsCount + mailOfferCount}</span>
                  </div>
                  <small>${callsCount} Live · ${mailOfferCount} Dokumente</small>
                </button>
                <button type="button" class="sl-neg-tile" data-view="mail">
                  <div class="sl-neg-tile-top">
                    <strong>Vertragsverhandlung</strong>
                    <span class="tr-count-chip">${agentCount + scoutSummary.count}</span>
                  </div>
                  <small>${agentCount} Berater · ${scoutSummary.count} Scouts</small>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      ${renderMarketCollectorDeck({
        league: workingLeague,
        players,
        activeManagerTeamId: managerTeam?.id || '',
        marketTab,
        clubFilter,
        tierFilter,
        positionFilter,
        scoutingFilter,
        searchQuery,
      })}
    </div>
  `;
}
