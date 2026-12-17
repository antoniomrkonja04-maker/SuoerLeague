// Cinematic Face-to-Face Executive Office Scene & Trackable Bonus Clauses View
// 100% Browser + Node ESM safe (zero node:* imports, zero emojis).

import { renderClubCrest } from './club-crests.mjs';
import {
  BONUS_CATALOG,
  calculateBonusPackageSummary,
  canStartFaceToFaceNegotiation,
  getPendingFaceToFaceInviteForManager,
  normalizeBonuses,
} from './face2face-core.mjs';

export const OFFICE_SCENE_IMAGE_PATH = '/assets/ui/office-negotiation-scene.jpg';

function escapeHtml(value = '') {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[char]);
}

function formatMio(value) {
  const num = Number(value) || 0;
  return `${num.toFixed(1).replace('.', ',')} Mio. EUR`;
}

function formatRemainingConsentTime(remainingSec) {
  const sec = Math.max(0, Math.ceil(Number(remainingSec) || 0));
  if (sec >= 3600) {
    const hrs = Math.floor(sec / 3600);
    const mins = Math.floor((sec % 3600) / 60);
    return `${hrs}h ${String(mins).padStart(2, '0')}m`;
  }
  if (sec >= 60) {
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${mins}m ${String(rem).padStart(2, '0')}s`;
  }
  return `${sec}s`;
}

function moodMeta(mood = 'ruhig') {
  const map = {
    begeistert: { label: 'Begeistert', tone: 'positive' },
    offen: { label: 'Offen', tone: 'positive' },
    ruhig: { label: 'Sachlich', tone: 'neutral' },
    skeptisch: { label: 'Skeptisch', tone: 'warning' },
    verärgert: { label: 'Verärgert', tone: 'danger' },
  };
  return map[mood] || map.ruhig;
}

function findTeam(league, teamId) {
  if (!league || !teamId) return null;
  return (league.teams ?? []).find((t) => t.id === teamId) || null;
}

function renderBonusPills(bonuses = {}) {
  const norm = normalizeBonuses(bonuses);
  const items = [];
  if (norm.goalBonus) items.push(`${norm.goalBonus.threshold} Tore: +${formatMio(norm.goalBonus.amountM)}`);
  if (norm.assistBonus) items.push(`${norm.assistBonus.threshold} Assists: +${formatMio(norm.assistBonus.amountM)}`);
  if (norm.startsBonus) items.push(`${norm.startsBonus.threshold} Einsätze: +${formatMio(norm.startsBonus.amountM)}`);
  if (norm.cleanSheetBonus) items.push(`${norm.cleanSheetBonus.threshold} Zu Null: +${formatMio(norm.cleanSheetBonus.amountM)}`);
  if (norm.titleBonus) items.push(`Meistertitel: +${formatMio(norm.titleBonus.amountM)}`);
  if (norm.qualificationBonus) items.push(`Top-8 Quali: +${formatMio(norm.qualificationBonus.amountM)}`);
  if (norm.sellOnClausePct > 0) items.push(`Weiterverkauf: ${norm.sellOnClausePct}%`);
  if (items.length === 0) {
    return '<span class="f2f-bonus-pill muted">Keine Bonusklauseln</span>';
  }
  return items.map((text) => `<span class="f2f-bonus-pill">${escapeHtml(text)}</span>`).join('');
}

function renderPatienceMeter(patience = 4, maxPatience = 4) {
  const safeMax = Math.max(1, Number(maxPatience) || 4);
  const safeCurrent = Math.max(0, Math.min(safeMax, Number(patience) || 0));
  const pips = [];
  for (let i = 0; i < safeMax; i += 1) {
    const filled = i < safeCurrent;
    const danger = safeCurrent <= 1 && filled;
    pips.push(`<span class="f2f-patience-pip ${filled ? 'filled' : ''} ${danger ? 'danger' : ''}"></span>`);
  }
  return `
    <div class="f2f-patience" title="Geduld des Gegenübers: ${safeCurrent}/${safeMax}">
      <span class="f2f-meta-label">Geduld</span>
      <div class="f2f-patience-pips">${pips.join('')}</div>
    </div>
  `;
}

function renderThresholdClauseRow(key, draftBonuses = {}) {
  const def = BONUS_CATALOG[key];
  const current = draftBonuses[key] || null;
  const enabled = Boolean(current && Number(current.amountM) > 0);
  const threshold = current?.threshold ?? def.defaultThreshold;
  const amountM = current?.amountM ?? def.defaultAmountM;

  return `
    <div class="f2f-clause-row ${enabled ? 'is-enabled' : ''}" data-clause-key="${escapeHtml(key)}">
      <label class="f2f-clause-toggle f2f-switch-pill">
        <input type="checkbox" class="f2f-switch-input" name="f2f_${escapeHtml(key)}_enabled" ${enabled ? 'checked' : ''} />
        <span class="f2f-switch-track" aria-hidden="true"><span class="f2f-switch-thumb"></span></span>
        <span class="f2f-clause-title">${escapeHtml(def.label)}</span>
      </label>
      <div class="f2f-clause-controls">
        <select name="f2f_${escapeHtml(key)}_threshold" class="f2f-select" aria-label="${escapeHtml(def.label)} Schwelle">
          ${def.thresholds.map((t) => `<option value="${t}" ${Number(threshold) === t ? 'selected' : ''}>${t} ${escapeHtml(def.unit)}</option>`).join('')}
        </select>
        <div class="f2f-amount-field">
          <input type="number" name="f2f_${escapeHtml(key)}_amount" class="f2f-input" min="0.5" max="${def.maxAmountM}" step="0.5" value="${Number(amountM).toFixed(1)}" aria-label="${escapeHtml(def.label)} Betrag" />
          <span class="f2f-unit">Mio.</span>
        </div>
      </div>
    </div>
  `;
}

function renderAchievementClauseRow(key, draftBonuses = {}) {
  const def = BONUS_CATALOG[key];
  const current = draftBonuses[key] || null;
  const enabled = Boolean(current && Number(current.amountM) > 0);
  const amountM = current?.amountM ?? def.defaultAmountM;

  return `
    <div class="f2f-clause-row ${enabled ? 'is-enabled' : ''}" data-clause-key="${escapeHtml(key)}">
      <label class="f2f-clause-toggle f2f-switch-pill">
        <input type="checkbox" class="f2f-switch-input" name="f2f_${escapeHtml(key)}_enabled" ${enabled ? 'checked' : ''} />
        <span class="f2f-switch-track" aria-hidden="true"><span class="f2f-switch-thumb"></span></span>
        <span class="f2f-clause-title">${escapeHtml(def.label)}</span>
      </label>
      <div class="f2f-clause-controls">
        <span class="f2f-clause-tag">${escapeHtml(def.unit)}</span>
        <div class="f2f-amount-field">
          <input type="number" name="f2f_${escapeHtml(key)}_amount" class="f2f-input" min="0.5" max="${def.maxAmountM}" step="0.5" value="${Number(amountM).toFixed(1)}" aria-label="${escapeHtml(def.label)} Betrag" />
          <span class="f2f-unit">Mio.</span>
        </div>
      </div>
    </div>
  `;
}

function renderSellOnClauseRow(draftBonuses = {}) {
  const def = BONUS_CATALOG.sellOnClausePct;
  const pct = Number(draftBonuses.sellOnClausePct) || 0;
  const enabled = pct > 0;
  return `
    <div class="f2f-clause-row ${enabled ? 'is-enabled' : ''}" data-clause-key="sellOnClausePct">
      <div class="f2f-clause-toggle f2f-switch-pill f2f-switch-pill-static">
        <span class="f2f-switch-track ${enabled ? 'is-checked' : ''}" aria-hidden="true"><span class="f2f-switch-thumb"></span></span>
        <span class="f2f-clause-title">${escapeHtml(def.label)}</span>
      </div>
      <div class="f2f-clause-controls">
        <select name="f2f_sellOnClausePct" class="f2f-select" aria-label="${escapeHtml(def.label)}">
          ${def.options.map((opt) => `<option value="${opt}" ${pct === opt ? 'selected' : ''}>${opt === 0 ? 'Keine (0%)' : `${opt}% Beteiligung`}</option>`).join('')}
        </select>
      </div>
    </div>
  `;
}

function renderConsentLobby(league, session, { buyerTeam, sellerTeam, activeManagerTeamId = '', now = Date.now() }) {
  const approvals = session.consentApprovals || {
    [session.buyerTeamId]: 'accepted',
    [session.sellerTeamId]: 'pending',
  };
  const buyerState = approvals[session.buyerTeamId] || 'pending';
  const sellerState = approvals[session.sellerTeamId] || 'pending';
  const viewerState = activeManagerTeamId ? (approvals[activeManagerTeamId] || 'pending') : null;
  const nowMs = typeof now === 'number' && Number.isFinite(now) ? now : Date.now();
  const remainingSec = Number.isFinite(session.consentExpiresAt)
    ? Math.max(0, Math.ceil((session.consentExpiresAt - nowMs) / 1000))
    : 60;

  const badgeFor = (state) => {
    if (state === 'accepted') return '<span class="f2f-readiness-pill ready"><span class="f2f-pill-dot"></span>Bereit</span>';
    if (state === 'declined') return '<span class="f2f-readiness-pill declined"><span class="f2f-pill-dot"></span>Abgelehnt</span>';
    return '<span class="f2f-readiness-pill waiting"><span class="f2f-pill-dot"></span>Wartet</span>';
  };

  const buyerCrest = renderClubCrest(buyerTeam, { league, size: 40, className: 'f2f-lobby-crest' });
  const sellerCrest = renderClubCrest(sellerTeam, { league, size: 40, className: 'f2f-lobby-crest' });

  return `
    <section class="f2f-consent-lobby-wrap" data-f2f-consent-lobby>
      <div class="f2f-consent-lobby-card">
        <div class="f2f-consent-lobby-head">
          <span class="f2f-kicker">DIREKTE MANAGER-VERHANDLUNG · BEIDSEITIGE ZUSTIMMUNG</span>
          <h3>Warte auf Zustimmung beider Manager&hellip;</h3>
          <p class="f2f-consent-subtitle">
            Das Büro öffnet sich erst, sobald sowohl Käufer als auch Verkäufer dem persönlichen Gespräch über
            <strong>${escapeHtml(session.playerName)}</strong> zustimmen.
          </p>
        </div>

        <div class="f2f-consent-roster">
          <div class="f2f-consent-participant ${buyerState === 'accepted' ? 'is-ready' : 'is-waiting'}">
            <div class="f2f-consent-id">
              ${buyerCrest}
              <div>
                <div class="f2f-consent-club">${escapeHtml(buyerTeam.name)}</div>
                <div class="f2f-consent-manager">Käufer · ${escapeHtml(buyerTeam.managerName || session.buyerManagerName || buyerTeam.name)}</div>
              </div>
            </div>
            ${badgeFor(buyerState)}
          </div>

          <div class="f2f-consent-participant ${sellerState === 'accepted' ? 'is-ready' : 'is-waiting'}">
            <div class="f2f-consent-id">
              ${sellerCrest}
              <div>
                <div class="f2f-consent-club">${escapeHtml(sellerTeam.name)}</div>
                <div class="f2f-consent-manager">Verkäufer · ${escapeHtml(sellerTeam.managerName || session.sellerManagerName || sellerTeam.name)}</div>
              </div>
            </div>
            ${badgeFor(sellerState)}
          </div>
        </div>

        <div class="f2f-consent-footer">
          <span class="f2f-consent-timer">Einladung aktiv · noch ca. ${formatRemainingConsentTime(remainingSec)}</span>
          <div class="f2f-consent-actions">
            ${viewerState === 'pending' ? `
              <button
                type="button"
                class="button primary f2f-btn-consent-accept"
                data-action="respond-f2f-consent"
                data-session-id="${escapeHtml(session.id)}"
                data-decision="accept"
              >
                Zustimmen &amp; Büro betreten
              </button>
              <button
                type="button"
                class="button f2f-btn-consent-decline"
                data-action="respond-f2f-consent"
                data-session-id="${escapeHtml(session.id)}"
                data-decision="decline"
              >
                Ablehnen
              </button>
            ` : `
              <button
                type="button"
                class="button f2f-btn-consent-decline"
                data-action="respond-f2f-consent"
                data-session-id="${escapeHtml(session.id)}"
                data-decision="decline"
              >
                Einladung abbrechen
              </button>
            `}
          </div>
        </div>
      </div>
    </section>
  `;
}

/**
 * Renders the fullscreen Cinematic Executive Office Face-to-Face Negotiation modal.
 */
export function renderFaceToFaceModal(league, session, { activeManagerTeamId = '', allPlayers = [], now = Date.now() } = {}) {
  if (!session) return '';

  const buyerTeam = findTeam(league, session.buyerTeamId) || { id: session.buyerTeamId, name: session.buyerTeamName };
  const sellerTeam = findTeam(league, session.sellerTeamId) || { id: session.sellerTeamId, name: session.sellerTeamName };
  const isViewerSeller = activeManagerTeamId === session.sellerTeamId;
  const opponentTeam = isViewerSeller ? buyerTeam : sellerTeam;
  const opponentRoleLabel = session.mode === 'human-vs-human'
    ? `Manager · ${opponentTeam.managerName || opponentTeam.name}`
    : 'Sportdirektor (CPU)';

  const isAwaitingConsent = session.status === 'awaiting_consent';
  const expectedTeamId = session.turn === 'buyer' ? session.buyerTeamId : session.sellerTeamId;
  const isMyTurn = session.status === 'active' && (!activeManagerTeamId || activeManagerTeamId === expectedTeamId);
  const canAcceptOffer = session.status === 'active'
    && Boolean(session.currentOffer)
    && (!activeManagerTeamId || session.currentOffer.fromTeamId !== activeManagerTeamId);

  const mood = moodMeta(session.mood);
  const draft = session.draftOffer || { baseFeeM: session.marketValueM || 25, bonuses: {}, note: '' };
  const draftSummary = calculateBonusPackageSummary(draft.bonuses, {
    baseFeeM: draft.baseFeeM,
    playerRating: session.playerRating,
    playerPosition: session.playerPosition,
    marketValueM: session.marketValueM,
  });

  const baseSharePct = draftSummary.totalPotentialPackageM > 0
    ? Math.max(12, Math.min(100, Math.round((draftSummary.baseFeeM / draftSummary.totalPotentialPackageM) * 100)))
    : 100;
  const bonusSharePct = Math.max(0, 100 - baseSharePct);

  const buyerSwapCandidates = (league?.draft?.picks ?? [])
    .filter((p) => p.teamId === session.buyerTeamId && p.playerId !== session.playerId && !p.onLoanFromTeamId)
    .sort((a, b) => (Number(b.rating) || 75) - (Number(a.rating) || 75))
    .slice(0, 20);
  const selectedSwapId = String(draft.swapPlayerId || session.currentOffer?.swapPlayerId || '');

  const opponentCrestHtml = renderClubCrest(opponentTeam, { league, size: 46, className: 'f2f-opponent-crest' });
  const buyerCrestHtml = renderClubCrest(buyerTeam, { league, size: 26, className: 'f2f-mini-crest' });
  const sellerCrestHtml = renderClubCrest(sellerTeam, { league, size: 26, className: 'f2f-mini-crest' });

  const statusBanner = session.status === 'accepted'
    ? '<div class="f2f-outcome-banner accepted">VERTRAG UNTERZEICHNET · Transfer &amp; Bonusklauseln sind aktiv</div>'
    : session.status === 'outbid'
      ? '<div class="f2f-outcome-banner walked">ÜBERBOTEN (OUTBID) · Spieler hat bereits bei einem Konkurrenten unterschrieben</div>'
      : session.status === 'walked_away'
        ? '<div class="f2f-outcome-banner walked">VERHANDLUNG BEENDET · Keine Einigung am Tisch erzielt</div>'
        : session.status === 'declined'
          ? '<div class="f2f-outcome-banner walked">EINLADUNG ABGELEHNT · Büro-Verhandlung nicht gestartet</div>'
          : session.status === 'expired'
            ? '<div class="f2f-outcome-banner expired">EINLADUNG ABGELAUFEN · Zeitfenster für Zustimmung überschritten</div>'
            : '';

  const turnLabel = session.status === 'awaiting_consent'
    ? 'Warte auf Zustimmung'
    : session.status === 'active'
      ? (isMyTurn ? 'Du bist am Zug' : 'Gegenseite am Zug')
      : session.status === 'accepted'
        ? 'Abgeschlossen'
        : session.status === 'outbid'
          ? 'Überboten'
          : session.status === 'declined'
            ? 'Abgelehnt'
            : session.status === 'expired'
              ? 'Abgelaufen'
              : 'Abgebrochen';

  const historyItems = (session.history ?? []).slice(-6).reverse().map((entry) => `
    <div class="f2f-history-item type-${escapeHtml(entry.type || 'offer')}">
      <div class="f2f-history-top">
        <span class="f2f-history-actor">${escapeHtml(entry.actorName || entry.actorRole)}</span>
        <span class="f2f-history-round">${entry.round > 0 ? `Runde ${entry.round}` : 'Auftakt'}</span>
      </div>
      <div class="f2f-history-val">
        ${Number(entry.baseFeeM) > 0 ? `${formatMio(entry.baseFeeM)} Basis` : ''}
        ${Number(entry.totalPotentialPackageM) > Number(entry.baseFeeM) ? ` · Gesamt ${formatMio(entry.totalPotentialPackageM)}` : ''}
      </div>
      <p class="f2f-history-line">${escapeHtml(entry.dialogue || '')}</p>
    </div>
  `).join('');

  return `
    <div class="f2f-overlay bee-f2f-overlay" data-f2f-modal data-session-id="${escapeHtml(session.id)}">
      <div class="f2f-stage bee-f2f-stage ${session.paperOpen && !isAwaitingConsent ? 'is-paper-open' : ''} ${isAwaitingConsent ? 'is-awaiting-consent' : ''}" style="--f2f-scene-url: url('${OFFICE_SCENE_IMAGE_PATH}');">
        <div class="f2f-scene-backdrop" aria-hidden="true"></div>
        <div class="f2f-scene-vignette" aria-hidden="true"></div>

        <!-- Top Executive HUD -->
        <header class="f2f-topbar bee-f2f-topbar">
          <div class="f2f-transfer-identity">
            <span class="f2f-kicker">BÜRO-VERHANDLUNG &middot; ${session.mode === 'human-vs-human' ? 'MENSCH VS. MENSCH' : 'DIREKTOREN-GESPRÄCH'}</span>
            <div class="f2f-player-headline">
              <h2>${escapeHtml(session.playerName)}</h2>
              <span class="f2f-pos-badge">${escapeHtml(session.playerPosition)}</span>
              <span class="f2f-ovr-badge">OVR ${Number(session.playerRating) || 80}</span>
              <span class="f2f-mv-chip">Marktwert ${formatMio(session.marketValueM)}</span>
            </div>
            <div class="f2f-club-route">
              ${sellerCrestHtml}<span>${escapeHtml(sellerTeam.name)}</span>
              <span class="f2f-route-arrow">-&gt;</span>
              ${buyerCrestHtml}<span>${escapeHtml(buyerTeam.name)}</span>
            </div>
          </div>

          <div class="f2f-topbar-right">
            ${session.isDeadlineDay ? '<div class="f2f-round-pill is-deadline">DEADLINE DAY</div>' : ''}
            <div class="f2f-round-pill">Runde ${session.round} / ${session.maxRounds}</div>
            <div class="f2f-turn-pill ${isMyTurn ? 'my-turn' : 'waiting'}">
              ${turnLabel}
            </div>
            <button type="button" class="f2f-close-btn" data-action="close-face2face" data-session-id="${escapeHtml(session.id)}" aria-label="Büro verlassen">
              Schließen
            </button>
          </div>
        </header>

        ${statusBanner}

        ${isAwaitingConsent
          ? renderConsentLobby(league, session, { buyerTeam, sellerTeam, activeManagerTeamId, now })
          : `
        <!-- Speech Bubble & Executive Status Above the Shadowy Director -->
        <section class="f2f-executive-zone">
          <div class="f2f-executive-card">
            <div class="f2f-executive-head">
              <div class="f2f-executive-id">
                ${opponentCrestHtml}
                <div>
                  <div class="f2f-executive-club">${escapeHtml(opponentTeam.name)}</div>
                  <div class="f2f-executive-role">${escapeHtml(opponentRoleLabel)}</div>
                </div>
              </div>
              <div class="f2f-executive-metrics">
                <span class="f2f-rel-badge">Beziehung ${session.relationshipScore}/100 · ${escapeHtml(session.relationshipTier)}</span>
                <span class="f2f-mood-badge tone-${mood.tone}">${escapeHtml(mood.label)}</span>
                ${renderPatienceMeter(session.patience, session.maxPatience)}
              </div>
            </div>

            <div class="f2f-speech-bubble">
              <p class="f2f-dialogue-text">&ldquo;${escapeHtml(session.lastExecutiveLine || '')}&rdquo;</p>
              ${session.currentOffer ? `
                <div class="f2f-table-offer">
                  <div class="f2f-table-offer-head">
                    <span class="f2f-meta-label">Aktuelles Angebot auf dem Tisch (${escapeHtml(session.currentOffer.actorName || '')})</span>
                    <strong class="f2f-table-total">
                      ${formatMio(session.currentOffer.baseFeeM)} Basis
                      ${session.currentOffer.maxCashBonusM > 0 ? ` + ${formatMio(session.currentOffer.maxCashBonusM)} Boni = ${formatMio(session.currentOffer.totalPotentialPackageM)}` : ''}
                    </strong>
                  </div>
                  <div class="f2f-bonus-pills-row">
                    ${session.currentOffer.swapPlayerName ? `<span class="f2f-bonus-pill">Tauschspieler: ${escapeHtml(session.currentOffer.swapPlayerName)}${session.currentOffer.swapValueM ? ` (~${formatMio(session.currentOffer.swapValueM)})` : ''}</span>` : ''}
                    ${renderBonusPills(session.currentOffer.bonuses)}
                  </div>
                </div>
              ` : ''}
            </div>
          </div>

          <aside class="f2f-history-drawer">
            <div class="f2f-history-title">Verhandlungsprotokoll</div>
            <div class="f2f-history-list">${historyItems}</div>
          </aside>
        </section>

        <!-- Foreground Interactive Desk Contract Paper -->
        <div class="f2f-desk-zone">
          <button
            type="button"
            class="f2f-desk-paper ${session.paperOpen ? 'is-open' : ''}"
            data-action="toggle-f2f-paper"
            data-session-id="${escapeHtml(session.id)}"
            aria-expanded="${session.paperOpen ? 'true' : 'false'}"
          >
            <span class="f2f-paper-trail" aria-hidden="true"></span>
            <div class="f2f-paper-surface">
              <div class="f2f-paper-header-row">
                <span class="f2f-paper-seal"></span>
                <span class="f2f-paper-doc-title">TRANSFER-PROPOSAL</span>
              </div>
              <div class="f2f-paper-lines" aria-hidden="true">
                <span class="line w-85"></span>
                <span class="line w-70"></span>
                <span class="line w-90"></span>
                <span class="line w-60"></span>
              </div>
              <div class="f2f-paper-cta">
                ${session.paperOpen ? 'Vertragsentwurf schließen' : 'Auf Papier klicken: Proposal &amp; Boni öffnen'}
              </div>
            </div>
          </button>

          ${session.status === 'active' ? `
            <div class="f2f-quick-actions">
              ${canAcceptOffer ? `
                <button type="button" class="button primary f2f-btn-accept" data-action="accept-f2f-offer" data-session-id="${escapeHtml(session.id)}">
                  Annehmen (${formatMio(session.currentOffer.baseFeeM)})
                </button>
              ` : ''}
              <button type="button" class="button f2f-btn-walkaway" data-action="walkaway-f2f" data-session-id="${escapeHtml(session.id)}">
                Gespräch beenden
              </button>
            </div>
          ` : ''}
        </div>

        <!-- Slide-Open Turn-Based Proposal Sheet -->
        <section class="f2f-proposal-sheet ${session.paperOpen ? 'is-open' : ''}" data-f2f-proposal-sheet aria-hidden="${session.paperOpen ? 'false' : 'true'}">
          <div class="f2f-sheet-header">
            <div>
              <span class="f2f-kicker">VERTRAGSENTWURF · RUNDE ${session.round}</span>
              <h3>Angebot &amp; Fußball-Bonusklauseln</h3>
            </div>
            <button type="button" class="f2f-sheet-close" data-action="toggle-f2f-paper" data-session-id="${escapeHtml(session.id)}">
              Minimieren
            </button>
          </div>

          <form class="f2f-proposal-form" data-f2f-form data-session-id="${escapeHtml(session.id)}">
            <div class="f2f-base-fee-block">
              <div class="f2f-base-fee-head">
                <label for="f2f-base-fee-input">Basis-Ablöse (Sofortzahlung in Mio. EUR)</label>
                <span class="f2f-budget-hint">
                  Budget Käufer: ${Number.isFinite(buyerTeam?.budget) ? formatMio(buyerTeam.budget) : 'Flexibel'}
                </span>
              </div>
              <div class="f2f-base-fee-inputs">
                <input
                  id="f2f-base-fee-input"
                  type="number"
                  name="baseFeeM"
                  class="f2f-base-number"
                  min="0"
                  max="400"
                  step="0.5"
                  value="${Number(draftSummary.baseFeeM).toFixed(1)}"
                />
                <span class="f2f-base-unit">Mio. EUR</span>
              </div>
            </div>

            <div class="f2f-clauses-grid">
              <div class="f2f-clauses-heading">Trackbare Leistungs- &amp; Erfolgsklauseln (7 Klauseltypen)</div>
              ${renderThresholdClauseRow('goalBonus', draftSummary.bonuses)}
              ${renderThresholdClauseRow('assistBonus', draftSummary.bonuses)}
              ${renderThresholdClauseRow('startsBonus', draftSummary.bonuses)}
              ${renderThresholdClauseRow('cleanSheetBonus', draftSummary.bonuses)}
              ${renderAchievementClauseRow('titleBonus', draftSummary.bonuses)}
              ${renderAchievementClauseRow('qualificationBonus', draftSummary.bonuses)}
              ${renderSellOnClauseRow(draftSummary.bonuses)}
            </div>

            ${buyerSwapCandidates.length ? `
              <div class="f2f-note-row">
                <label for="f2f-swap-player-select">Tauschspieler hinzufügen (optional — reduziert Barablöse)</label>
                <select id="f2f-swap-player-select" name="swapPlayerId" class="f2f-select f2f-select-full">
                  <option value="">Kein Tauschspieler (reine Barablöse)</option>
                  ${buyerSwapCandidates.map((p) => `<option value="${escapeHtml(p.playerId)}" ${selectedSwapId === p.playerId ? 'selected' : ''}>${escapeHtml(p.playerName || p.name)} (${escapeHtml(p.position || 'CM')} &middot; OVR ${Number(p.rating) || 78})</option>`).join('')}
                </select>
              </div>
            ` : ''}

            <div class="f2f-note-row">
              <label for="f2f-note-input">Kommentar am Verhandlungstisch (optional)</label>
              <input id="f2f-note-input" type="text" name="note" class="f2f-note-input" maxlength="140" placeholder="z.B. Fairer Basisbetrag mit starken Erfolgsprämien..." value="${escapeHtml(draft.note || '')}" />
            </div>

            <div class="f2f-package-summary" data-f2f-package-summary>
              <div class="f2f-package-cells">
                <div class="f2f-summary-cell">
                  <span class="f2f-meta-label">Basis</span>
                  <strong>${formatMio(draftSummary.baseFeeM)}</strong>
                </div>
                <span class="f2f-summary-op" aria-hidden="true">+</span>
                <div class="f2f-summary-cell">
                  <span class="f2f-meta-label">Max. Boni (${draftSummary.activeCount})</span>
                  <strong>${formatMio(draftSummary.maxCashBonusM)}</strong>
                </div>
                <span class="f2f-summary-op" aria-hidden="true">=</span>
                <div class="f2f-summary-cell highlight">
                  <span class="f2f-meta-label">Gesamtpaket</span>
                  <strong>${formatMio(draftSummary.totalPotentialPackageM)}</strong>
                </div>
              </div>
              <div class="f2f-package-bar" aria-hidden="true">
                <span class="f2f-package-bar-base" style="width: ${baseSharePct}%;"></span>
                <span class="f2f-package-bar-bonus" style="width: ${bonusSharePct}%;"></span>
              </div>
            </div>

            <div class="f2f-sheet-actions">
              <button
                type="button"
                class="button primary f2f-btn-submit"
                data-action="submit-f2f-offer"
                data-session-id="${escapeHtml(session.id)}"
                ${!isMyTurn ? 'disabled' : ''}
              >
                Angebot auf den Tisch legen
              </button>
              ${canAcceptOffer ? `
                <button
                  type="button"
                  class="button f2f-btn-accept-inline"
                  data-action="accept-f2f-offer"
                  data-session-id="${escapeHtml(session.id)}"
                >
                  Annehmen
                </button>
              ` : ''}
              <button
                type="button"
                class="button f2f-btn-walkaway"
                data-action="walkaway-f2f"
                data-session-id="${escapeHtml(session.id)}"
                ${session.status !== 'active' ? 'disabled' : ''}
              >
                Gespräch beenden
              </button>
            </div>
          </form>
        </section>
          `}
      </div>
    </div>
  `;
}

/**
 * Renders a sleek call-style floating notification island when another human manager
 * invites `managerTeamId` to a Face-to-Face Office Negotiation.
 */
export function renderFaceToFaceInviteIsland(league, managerTeamId, { now = Date.now() } = {}) {
  const invite = getPendingFaceToFaceInviteForManager(league, managerTeamId, { now });
  if (!invite) return '';

  const inviterTeamId = invite.buyerTeamId === managerTeamId ? invite.sellerTeamId : invite.buyerTeamId;
  const inviterTeam = findTeam(league, inviterTeamId) || {
    id: inviterTeamId,
    name: invite.buyerTeamId === managerTeamId ? invite.sellerTeamName : invite.buyerTeamName,
    managerName: invite.buyerTeamId === managerTeamId ? invite.sellerManagerName : invite.buyerManagerName,
  };
  const inviterCrest = renderClubCrest(inviterTeam, { league, size: 38, className: 'f2f-island-crest' });
  const remainingSec = Math.max(1, Math.ceil((Number(invite.remainingMs) || 0) / 1000));

  return `
    <aside
      class="f2f-invite-island bee-f2f-island"
      role="dialog"
      aria-live="polite"
      aria-label="Einladung zur persönlichen Büro-Verhandlung"
      data-f2f-invite-island
      data-session-id="${escapeHtml(invite.id)}"
    >
      <div class="f2f-island-glow" aria-hidden="true"></div>
      <div class="f2f-island-top">
        <span class="f2f-island-live">
          <span class="f2f-island-beacon" aria-hidden="true"></span>
          BÜRO-EINLADUNG · LIVE
        </span>
        <span class="f2f-island-timer">${formatRemainingConsentTime(remainingSec)}</span>
      </div>
      <div class="f2f-island-body">
        ${inviterCrest}
        <div class="f2f-island-copy">
          <strong class="f2f-island-title">${escapeHtml(inviterTeam.name)} lädt ins Büro ein</strong>
          <span class="f2f-island-meta">
            ${escapeHtml(inviterTeam.managerName || inviterTeam.name)} möchte über
            <strong>${escapeHtml(invite.playerName)}</strong> (${escapeHtml(invite.playerPosition)} · OVR ${Number(invite.playerRating) || 80}) verhandeln
          </span>
        </div>
      </div>
      <div class="f2f-island-actions">
        <button
          type="button"
          class="button primary f2f-island-accept"
          data-action="respond-f2f-consent"
          data-session-id="${escapeHtml(invite.id)}"
          data-decision="accept"
        >
          Annehmen &amp; Büro betreten
        </button>
        <button
          type="button"
          class="button f2f-island-decline"
          data-action="respond-f2f-consent"
          data-session-id="${escapeHtml(invite.id)}"
          data-decision="decline"
        >
          Ablehnen
        </button>
      </div>
    </aside>
  `;
}

/**
 * Helper for DOM integrators (`src/app.mjs`) to read baseFeeM + all 7 bonuses + note from the rendered form.
 */
export function readFaceToFaceFormPayload(formElement) {
  if (!formElement) return { baseFeeM: 0, bonuses: {}, note: '', swapPlayerId: '' };
  const readVal = (name) => formElement.querySelector(`[name="${name}"]`)?.value;
  const readChecked = (name) => Boolean(formElement.querySelector(`[name="${name}"]`)?.checked);

  const baseFeeM = Number(readVal('baseFeeM')) || 0;
  const note = String(readVal('note') || '').trim();
  const swapPlayerId = String(readVal('swapPlayerId') || '').trim();
  const bonuses = {};

  for (const key of ['goalBonus', 'assistBonus', 'startsBonus', 'cleanSheetBonus']) {
    if (readChecked(`f2f_${key}_enabled`)) {
      bonuses[key] = {
        threshold: Number(readVal(`f2f_${key}_threshold`)),
        amountM: Number(readVal(`f2f_${key}_amount`)),
      };
    }
  }
  for (const key of ['titleBonus', 'qualificationBonus']) {
    if (readChecked(`f2f_${key}_enabled`)) {
      bonuses[key] = {
        amountM: Number(readVal(`f2f_${key}_amount`)),
      };
    }
  }
  bonuses.sellOnClausePct = Number(readVal('f2f_sellOnClausePct')) || 0;

  return {
    baseFeeM,
    bonuses: normalizeBonuses(bonuses),
    note,
    swapPlayerId,
  };
}

/**
 * Renders a compact entry button that gates access based on `canStartFaceToFaceNegotiation`.
 */
export function renderFaceToFaceEntryButton(league, buyerTeamId, sellerTeamId, playerId) {
  const gate = canStartFaceToFaceNegotiation(league, buyerTeamId, sellerTeamId);
  return `
    <button
      type="button"
      class="button ${gate.allowed ? 'primary' : ''} f2f-entry-btn"
      data-action="open-face2face"
      data-buyer-team-id="${escapeHtml(buyerTeamId)}"
      data-seller-team-id="${escapeHtml(sellerTeamId)}"
      data-player-id="${escapeHtml(playerId)}"
      title="${escapeHtml(gate.reason)}"
      ${gate.allowed ? '' : 'disabled'}
    >
      ${gate.allowed ? 'Persönliches Büro-Gespräch' : `Büro gesperrt (Beziehung ${gate.relationshipScore}/65)`}
    </button>
  `;
}

/**
 * Renders the tracked Transfer Bonus Clauses panel with live progress bars (e.g. "8 / 15 Tore -> +2,5 Mio. EUR").
 */
export function renderActiveBonusClausesPanel(league, teamId) {
  const allClauses = Array.isArray(league?.activeBonusClauses) ? league.activeBonusClauses : [];
  const relevant = teamId
    ? allClauses.filter((c) => c.buyerTeamId === teamId || c.sellerTeamId === teamId)
    : allClauses;

  const activeCount = relevant.filter((c) => c.status !== 'triggered').length;
  const triggeredCount = relevant.filter((c) => c.status === 'triggered').length;
  const pendingVolume = relevant
    .filter((c) => c.status !== 'triggered')
    .reduce((sum, c) => sum + (Number(c.amountM) || 0), 0);
  const paidVolume = relevant
    .filter((c) => c.status === 'triggered')
    .reduce((sum, c) => sum + (Number(c.paidAmountM || c.amountM) || 0), 0);

  if (relevant.length === 0) {
    return `
      <section class="panel f2f-bonus-tracker-panel bee-f2f-clauses" data-bonus-clauses-panel>
        <div class="f2f-tracker-header">
          <div>
            <span class="eyebrow">TRANSFER-KLAUSELN</span>
            <h3>Aktive Bonus-Klauseln</h3>
          </div>
          <span class="f2f-tracker-badge">0 Aktiv</span>
        </div>
        <p class="f2f-tracker-empty">
          Noch keine Bonusklauseln vereinbart. Starte eine persönliche Büro-Verhandlung, um Tor-, Assist-, Einsatz-, Zu-Null-, Titel- oder Weiterverkaufsklauseln festzulegen.
        </p>
      </section>
    `;
  }

  const rowsHtml = relevant.map((clause) => {
    const isBuyer = teamId ? clause.buyerTeamId === teamId : true;
    const isTriggered = clause.status === 'triggered';
    const stats = league?.playerStats?.[clause.playerId] || {};
    let current = Number(clause.currentValue) || 0;
    if (!isTriggered) {
      if (clause.type === 'goalBonus') current = Number(stats.goals ?? current) || 0;
      else if (clause.type === 'assistBonus') current = Number(stats.assists ?? current) || 0;
      else if (clause.type === 'startsBonus') current = Number(stats.starts ?? stats.matches ?? current) || 0;
      else if (clause.type === 'cleanSheetBonus') current = Number(stats.cleanSheets ?? current) || 0;
    }

    const isSellOn = clause.type === 'sellOnClausePct';
    const threshold = Number(clause.threshold) || 1;
    const pct = isSellOn
      ? (isTriggered ? 100 : 0)
      : Math.max(0, Math.min(100, Math.round((current / threshold) * 100)));

    const progressLabel = isSellOn
      ? `${clause.pct}% bei Weiterverkauf`
      : (clause.type === 'titleBonus' || clause.type === 'qualificationBonus')
        ? (isTriggered ? 'Erfüllt' : `Offen (${clause.unit})`)
        : `${current} / ${threshold} ${clause.unit} -> +${formatMio(clause.amountM)}`;

    const counterparty = isBuyer ? `an ${clause.sellerTeamName}` : `von ${clause.buyerTeamName}`;
    const amountLabel = isSellOn
      ? (isTriggered ? formatMio(clause.paidAmountM) : `${clause.pct}%`)
      : `${isBuyer ? '-' : '+'}${formatMio(isTriggered ? clause.paidAmountM : clause.amountM)}`;

    return `
      <article class="f2f-clause-card ${isTriggered ? 'is-triggered' : 'is-active'}">
        <div class="f2f-clause-card-top">
          <div>
            <strong class="f2f-clause-player">${escapeHtml(clause.playerName)}</strong>
            <span class="f2f-clause-type">${escapeHtml(clause.label)} · ${escapeHtml(counterparty)}</span>
          </div>
          <div class="f2f-clause-right">
            <span class="f2f-clause-amount ${isBuyer ? 'outgoing' : 'incoming'}">${escapeHtml(amountLabel)}</span>
            <span class="f2f-clause-status ${isTriggered ? 'triggered' : 'active'}">
              ${isTriggered ? 'Ausgelöst' : 'Aktiv'}
            </span>
          </div>
        </div>
        <div class="f2f-progress-track">
          <div class="f2f-progress-fill ${isTriggered ? 'triggered' : ''}" style="width: ${pct}%;"></div>
        </div>
        <div class="f2f-progress-meta">
          <span>${escapeHtml(progressLabel)}</span>
          <span>${isSellOn ? (isTriggered ? '100%' : 'Wartet auf Weiterverkauf') : `${pct}%`}</span>
        </div>
      </article>
    `;
  }).join('');

  return `
    <section class="panel f2f-bonus-tracker-panel bee-f2f-clauses" data-bonus-clauses-panel>
      <div class="f2f-tracker-header">
        <div>
          <span class="eyebrow">TRANSFER-KLAUSELN</span>
          <h3>Trackbare Bonus-Klauseln</h3>
        </div>
        <div class="f2f-tracker-kpis">
          <span class="f2f-tracker-badge">${activeCount} Aktiv (${formatMio(pendingVolume)})</span>
          <span class="f2f-tracker-badge triggered">${triggeredCount} Ausgelöst (${formatMio(paidVolume)})</span>
        </div>
      </div>
      <div class="f2f-clause-list">
        ${rowsHtml}
      </div>
    </section>
  `;
}
