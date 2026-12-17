// Multiplayer Sync Bar, Admin Force-Day Modal, and FM-Style Postfach UI
// 100% Browser + Node ESM safe (zero node:* imports, zero emojis).

import { icon } from './icons.mjs';
import { calculatePlayerMarketValue } from './transfer-core.mjs';
import { getPlayerScoutingReport } from './scouting-talent-core.mjs';
import { getNextOpenMatchdayDate } from './matchday-core.mjs';
import { findNextHumanVsHumanMatchday } from './multiplayer-sync-core.mjs';

export const DEFAULT_PHASE_DURATION_MS = 60 * 60 * 1000;
export const PROMISED_ROLES = [
  'Schlüsselspieler',
  'Wichtig',
  'Rotation',
  'Perspektivspieler',
];
export const INBOX_TABS = [
  { id: 'ALL', label: 'Alle' },
  { id: 'TRANSFER', label: 'Transfers' },
  { id: 'SCOUTING', label: 'Scouting' },
  { id: 'CONTRACTS', label: 'Verträge' },
  { id: 'MORALE', label: 'Kader & Moral' },
  { id: 'NEWS', label: 'News' },
];

const CATEGORY_META = {
  TRANSFER: { label: 'Transfer', tone: 'transfer', iconName: 'transfers' },
  SCOUTING: { label: 'Scouting', tone: 'scouting', iconName: 'search' },
  CONTRACTS: { label: 'Vertrag', tone: 'contracts', iconName: 'contract' },
  MORALE: { label: 'Kader & Moral', tone: 'morale', iconName: 'alertTriangle' },
  MATCH_REPORT: { label: 'Spielbericht', tone: 'match', iconName: 'matches' },
  DAILY_RECAP: { label: 'Tagesrückblick', tone: 'recap', iconName: 'news' },
};

const ACTION_BUTTON_SPEC = {
  ACCEPT: { label: 'Annehmen', iconName: 'check', tone: 'accept' },
  REJECT: { label: 'Ablehnen', iconName: 'close', tone: 'reject' },
  NEGOTIATE: { label: 'Nachverhandeln', iconName: 'handshake', tone: 'negotiate' },
  PROMISE_PLAYTIME: { label: 'Spielzeit versprechen', iconName: 'star', tone: 'promise' },
  TRANSFER_LIST: { label: 'Auf Transferliste', iconName: 'transfers', tone: 'transfer-list' },
  ACCEPT_F2F_INVITE: { label: 'Face-to-Face annehmen', iconName: 'handshake', tone: 'accept' },
  DECLINE_F2F_INVITE: { label: 'Einladung ablehnen', iconName: 'close', tone: 'reject' },
  OPEN_NEGOTIATIONS: { label: 'Verhandlung öffnen', iconName: 'transfers', tone: 'negotiate' },
  RENEW_CONTRACT: { label: 'Vertrag verlängern', iconName: 'contract', tone: 'promise' },
};

const RESOLUTION_LABELS = {
  ACCEPT: 'Angenommen',
  ACCEPTED: 'Angenommen',
  REJECT: 'Abgelehnt',
  REJECTED: 'Abgelehnt',
  NEGOTIATE: 'Nachverhandlung vorgemerkt',
  COUNTER: 'Gegenangebot vorgemerkt',
  COUNTERED: 'Gegenangebot vorgemerkt',
  PROMISE_PLAYTIME: 'Spielzeit versprochen',
  TRANSFER_LIST: 'Auf Transferliste gesetzt',
  TRANSFER_LISTED: 'Auf Transferliste gesetzt',
  ACCEPT_F2F_INVITE: 'Face-to-Face angenommen',
  DECLINE_F2F_INVITE: 'Einladung abgelehnt',
  OPEN_NEGOTIATIONS: 'Verhandlung geöffnet',
  RENEW_CONTRACT: 'Vertragsverlängerung gestartet',
};

function escapeHtml(value = '') {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    '\'': '&#39;',
  })[char]);
}

function clamp(value, min, max) {
  const num = Number(value);
  if (!Number.isFinite(num)) return min;
  return Math.max(min, Math.min(max, num));
}

function formatGermanDate(value = '') {
  const raw = String(value || '').trim();
  const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return `${isoMatch[3]}.${isoMatch[2]}.${isoMatch[1]}`;
  }
  const deMatch = raw.match(/^(\d{2})\.(\d{2})\.(\d{4})/);
  if (deMatch) return deMatch[0];
  return '01.08.2026';
}

function formatMoneyM(value, decimals = 1) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0';
  return num.toLocaleString('de-DE', {
    minimumFractionDigits: Number.isInteger(num) && decimals === 0 ? 0 : decimals,
    maximumFractionDigits: decimals,
  });
}

function formatFeeShort(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0 Mio. €';
  const isInt = Math.abs(num - Math.round(num)) < 0.05;
  return `${formatMoneyM(num, isInt ? 0 : 1)} Mio. €`;
}

function formatSalaryShort(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0,0 Mio. €/J.';
  return `${formatMoneyM(num, 1)} Mio. €/J.`;
}

function parseTimestampMs(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
    const asNum = Number(trimmed);
    return Number.isFinite(asNum) ? asNum : null;
  }
  const parsed = Date.parse(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Formats remaining time until phaseEndTime as "MM:SS".
 * Clamps at "00:00" and defaults to "60:00" when phaseEndTime is missing or invalid.
 */
export function formatPhaseCountdown(phaseEndTime, now = Date.now()) {
  const endMs = parseTimestampMs(phaseEndTime);
  if (endMs === null) return '60:00';
  const nowMs = parseTimestampMs(now);
  const currentMs = nowMs === null ? Date.now() : nowMs;
  const remainingMs = Math.max(0, endMs - currentMs);
  if (remainingMs <= 0) return '00:00';
  const totalSeconds = Math.ceil(remainingMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function computeReadyStats(league) {
  const teams = Array.isArray(league?.teams) ? league.teams : [];
  const humanTeams = teams.filter((team) => team?.managerType === 'human');
  const gameSession = league?.gameSession || {};
  const rawReady = Array.isArray(gameSession.readyPlayers) ? gameSession.readyPlayers : [];
  const readySet = new Set(rawReady.map((id) => String(id)));

  if (humanTeams.length > 0) {
    const validHumanIds = new Set(humanTeams.map((team) => String(team.id)));
    const readyHumanIds = [...readySet].filter((id) => validHumanIds.has(id));
    const pendingHumans = humanTeams.filter((team) => !readySet.has(String(team.id)));
    return {
      readyCount: readyHumanIds.length,
      totalHumans: humanTeams.length,
      readySet,
      humanTeams,
      pendingHumans,
    };
  }

  return {
    readyCount: readySet.size,
    totalHumans: 0,
    readySet,
    humanTeams: [],
    pendingHumans: [],
  };
}

function getQueuedActions(league, managerId = '') {
  const list = Array.isArray(league?.pendingActions) ? league.pendingActions : [];
  const queued = list.filter((entry) => {
    if (!entry || typeof entry !== 'object') return false;
    const status = String(entry.status || 'QUEUED').toUpperCase();
    return status === 'QUEUED' || status === 'PENDING';
  });
  if (!managerId) return queued;
  return queued.filter((entry) => {
    const ownerId = entry.actorTeamId || entry.buyerTeamId || entry.teamId || '';
    return !ownerId || ownerId === managerId;
  });
}

function resolveTeamName(league, teamId, fallback = '') {
  if (fallback) return String(fallback);
  if (!teamId) return 'Verein';
  const team = (league?.teams ?? []).find((entry) => entry.id === teamId);
  return team?.name || String(teamId);
}

function resolvePlayerSummary(league, players, playerId, fallback = {}) {
  const pick = (league?.draft?.picks ?? []).find((entry) => entry.playerId === playerId);
  const poolPlayer = (players ?? []).find((entry) => entry.id === playerId);
  const rating = Number(fallback.rating ?? fallback.ovr ?? pick?.rating ?? poolPlayer?.rating ?? 80) || 80;
  const position = String(fallback.position || pick?.position || poolPlayer?.position || 'CM');
  const name = String(
    fallback.playerName
      || fallback.name
      || pick?.playerName
      || pick?.name
      || poolPlayer?.name
      || playerId
      || 'Spieler',
  );
  return { id: playerId, name, position, rating, teamId: pick?.teamId || fallback.teamId || '' };
}

function normalizeMessageCategory(message) {
  const raw = String(message?.category || message?.type || '').toUpperCase().trim();
  if (raw === 'SCOUTING' || raw.includes('SCOUT') || raw.includes('TALENT') || raw.includes('WONDERKID')) {
    return 'SCOUTING';
  }
  if (raw === 'CONTRACTS' || raw === 'CONTRACT' || raw.includes('CONTRACT') || raw.includes('RENEW') || raw.includes('EXPIR') || raw.includes('VERTRAG')) {
    return 'CONTRACTS';
  }
  if (raw === 'TRANSFER' || raw.includes('TRANSFER') || raw.includes('BID') || raw.includes('OFFER') || raw.includes('F2F')) {
    return 'TRANSFER';
  }
  if (raw === 'MORALE' || raw.includes('MORALE') || raw.includes('TRUST') || raw.includes('PLAYTIME')) {
    return 'MORALE';
  }
  if (raw === 'MATCH_REPORT' || raw === 'MATCH' || raw.includes('MATCH')) {
    return 'MATCH_REPORT';
  }
  if (raw === 'DAILY_RECAP' || raw === 'RECAP' || raw === 'NEWS' || raw.includes('RECAP')) {
    return 'DAILY_RECAP';
  }
  return 'DAILY_RECAP';
}

function isMessageRead(message) {
  if (typeof message?.isRead === 'boolean') return message.isRead;
  if (typeof message?.read === 'boolean') return message.read;
  if (typeof message?.unread === 'boolean') return !message.unread;
  return false;
}

function isMessageResolved(message) {
  if (typeof message?.resolved === 'boolean') return message.resolved;
  if (typeof message?.isResolved === 'boolean') return message.isResolved;
  if (message?.resolvedAction || message?.resolvedAt) return true;
  const status = String(message?.status || '').toUpperCase();
  return ['RESOLVED', 'ACCEPTED', 'REJECTED', 'DECLINED', 'COMPLETED', 'COUNTERED'].includes(status);
}

function normalizeMessageActions(message) {
  const rawActions = Array.isArray(message?.actions) ? message.actions : [];
  return rawActions
    .map((entry) => {
      if (typeof entry === 'string') return entry.toUpperCase().trim();
      if (entry && typeof entry === 'object') {
        return String(entry.type || entry.action || entry.id || '').toUpperCase().trim();
      }
      return '';
    })
    .filter((code) => Boolean(ACTION_BUTTON_SPEC[code]));
}

function messageBelongsToManager(message, managerId) {
  if (!message || typeof message !== 'object') return false;
  if (!managerId) return true;
  const recipient = message.recipientTeamId ?? message.teamId ?? message.toTeamId ?? null;
  if (Array.isArray(message.recipientTeamIds)) {
    return message.recipientTeamIds.includes(managerId) || message.recipientTeamIds.includes('ALL');
  }
  if (recipient === null || recipient === undefined || recipient === '' || recipient === 'ALL') {
    return true;
  }
  return String(recipient) === String(managerId);
}

function getMessageMeta(message) {
  const nested = message?.meta || message?.metadata || message?.payload || message?.data || {};
  return { ...message, ...(typeof nested === 'object' && nested !== null ? nested : {}) };
}

function getMessageBody(message) {
  return String(message?.body ?? message?.content ?? message?.text ?? message?.summary ?? '').trim();
}

function getMessagePreview(message) {
  if (message?.preview) return String(message.preview).trim();
  const body = getMessageBody(message).replace(/\s+/g, ' ').trim();
  if (body.length <= 108) return body;
  return `${body.slice(0, 105).trim()}...`;
}

function getMessageTimestampSort(message, fallbackIndex = 0) {
  const ts = parseTimestampMs(message?.createdAt ?? message?.timestamp ?? message?.sentAt);
  if (ts !== null) return ts;
  const dateTs = parseTimestampMs(message?.date ?? message?.ingameDate);
  if (dateTs !== null) return dateTs;
  return -fallbackIndex;
}

function collectVisibleMessages(league, managerId) {
  const raw = Array.isArray(league?.inboxMessages) ? league.inboxMessages : [];
  return raw
    .map((msg, idx) => ({ msg, idx }))
    .filter(({ msg }) => messageBelongsToManager(msg, managerId))
    .sort((a, b) => {
      const diff = getMessageTimestampSort(b.msg, b.idx) - getMessageTimestampSort(a.msg, a.idx);
      return diff !== 0 ? diff : a.idx - b.idx;
    })
    .map(({ msg }) => ({
      ...msg,
      _category: normalizeMessageCategory(msg),
      _isRead: isMessageRead(msg),
      _isResolved: isMessageResolved(msg),
      _actions: normalizeMessageActions(msg),
      _meta: getMessageMeta(msg),
    }));
}

function matchesTab(category, tabId) {
  const normalizedTab = String(tabId || 'ALL').toUpperCase();
  if (normalizedTab === 'ALL') return true;
  if (normalizedTab === 'TRANSFER') return category === 'TRANSFER';
  if (normalizedTab === 'SCOUTING') return category === 'SCOUTING';
  if (normalizedTab === 'CONTRACTS') return category === 'CONTRACTS';
  if (normalizedTab === 'MORALE') return category === 'MORALE';
  if (normalizedTab === 'NEWS') return category === 'DAILY_RECAP' || category === 'MATCH_REPORT';
  return true;
}

function scoreTone(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 'mid';
  if (n < 40) return 'critical';
  if (n < 65) return 'warn';
  return 'good';
}

function defaultPromisedRoleForRating(rating = 80) {
  const ovr = Number(rating) || 80;
  if (ovr >= 86) return 'Schlüsselspieler';
  if (ovr >= 81) return 'Wichtig';
  if (ovr >= 75) return 'Rotation';
  return 'Perspektivspieler';
}

function formatBodyParagraphs(bodyText) {
  const clean = String(bodyText || '').trim();
  if (!clean) return '<p class="mp-detail-empty-copy">Keine weiteren Details vorhanden.</p>';
  return clean
    .split(/\n{2,}/)
    .map((block) => `<p>${escapeHtml(block).replace(/\n/g, '<br>')}</p>`)
    .join('');
}

function describeNextH2H(nextH2H) {
  if (!nextH2H || !Array.isArray(nextH2H.fixtures) || nextH2H.fixtures.length === 0) {
    return null;
  }
  const first = nextH2H.fixtures[0];
  const extraCount = nextH2H.fixtures.length - 1;
  const matchup = `${first.homeName} vs. ${first.awayName}${extraCount > 0 ? ` (+${extraCount})` : ''}`;
  const dateDe = formatGermanDate(nextH2H.date);
  return {
    matchup,
    dateIso: nextH2H.date,
    dateDe,
    subtitle: `${matchup} \u00B7 ${dateDe}`,
    count: nextH2H.fixtures.length,
  };
}

/**
 * Renders the compact Multiplayer Sync Topbar widget with a sleek Admin-Menu popover.
 */
export function renderMultiplayerSyncBar(
  league,
  { activeManagerTeamId = '', now = Date.now(), isAdmin = false, adminMenuOpen = false } = {},
) {
  if (!league || typeof league !== 'object') return '';

  const gameSession = league.gameSession || {};
  const dateIso = String(gameSession.currentDate || league.currentDate || '2026-08-01').slice(0, 10);
  const dateDe = formatGermanDate(dateIso);
  const dayNumber = Number.isFinite(Number(gameSession.dayNumber)) ? Number(gameSession.dayNumber) : 1;
  const phaseEndTime = parseTimestampMs(gameSession.phaseEndTime);
  const countdownText = formatPhaseCountdown(phaseEndTime, now);
  const nowMs = parseTimestampMs(now) ?? Date.now();
  const remainingMs = phaseEndTime !== null ? Math.max(0, phaseEndTime - nowMs) : DEFAULT_PHASE_DURATION_MS;
  const isUrgent = phaseEndTime !== null && remainingMs > 0 && remainingMs <= 5 * 60 * 1000;

  const { readyCount, totalHumans, readySet } = computeReadyStats(league);
  const isSimulating = Boolean(gameSession.isSimulating);
  const isReady = Boolean(activeManagerTeamId && readySet.has(String(activeManagerTeamId)));
  const allReady = totalHumans > 0 && readyCount >= totalHumans;

  const nextBtnStateClass = isSimulating
    ? 'is-simulating'
    : isReady
      ? 'is-ready'
      : 'is-idle';

  const nextBtnContent = isSimulating
    ? `${icon('refresh', { size: 13, className: 'mp-sync-spin-icon' })} <span>Simuliere...</span>`
    : isReady
      ? `${icon('check', { size: 13, className: 'mp-sync-btn-icon' })} <span>Bereit · ${readyCount}/${totalHumans}</span> <span class="mp-sync-cancel-chip" aria-hidden="true">×</span>`
      : `${icon('skipForward', { size: 13, className: 'mp-sync-btn-icon' })} <span>Bereit<span class="mp-sync-ready-sub"> (Tag beenden)</span></span>`;

  const nextBtnTitle = isSimulating
    ? 'Tages-Simulation läuft...'
    : isReady
      ? `Bereit-Status zurücknehmen (${readyCount} von ${totalHumans} bereit)`
      : 'Bereitschaft für den nächsten Ingame-Tag melden (Tag beenden)';

  const nextH2H = isAdmin === true && totalHumans >= 2 ? findNextHumanVsHumanMatchday(league) : null;
  const h2hInfo = describeNextH2H(nextH2H);
  const alreadyOnH2H = Boolean(h2hInfo && h2hInfo.dateIso === dateIso);
  const canSkipToH2H = Boolean(h2hInfo && h2hInfo.dateIso > dateIso && !isSimulating);
  const h2hBtnTitle = !h2hInfo
    ? 'Kein offener Spieltag zwischen echten Spielern mehr in dieser Saison'
    : alreadyOnH2H
      ? `Heute ist bereits ein 1v1-Spieltag: ${h2hInfo.subtitle}`
      : `Liga-Admin: Bis zum nächsten 1v1-Spieltag vorsimulieren (${h2hInfo.subtitle})`;
  const h2hBtnSub = !h2hInfo
    ? 'Kein offenes 1v1'
    : alreadyOnH2H
      ? `Heute \u00B7 ${h2hInfo.matchup}`
      : h2hInfo.subtitle;

  const nextMatchdayDate = isAdmin === true ? getNextOpenMatchdayDate(league) : null;
  const alreadyAtMatchday = Boolean(nextMatchdayDate && nextMatchdayDate === dateIso);
  const canFastForwardToMatchday = Boolean(nextMatchdayDate && nextMatchdayDate > dateIso && !isSimulating);
  const nextMatchdaySub = !nextMatchdayDate
    ? 'Keine offenen Spieltage'
    : alreadyAtMatchday
      ? `Heute Spieltag (${formatGermanDate(nextMatchdayDate)})`
      : `Bis ${formatGermanDate(nextMatchdayDate)}`;

  const adminMenuHtml = isAdmin === true
    ? `
      <div class="mp-sync-admin-menu-wrap${adminMenuOpen ? ' is-open' : ''}" data-admin-sync-menu>
        <button
          type="button"
          class="mp-sync-admin-trigger"
          data-action="toggle-admin-sync-menu"
          aria-haspopup="menu"
          aria-expanded="${adminMenuOpen ? 'true' : 'false'}"
          title="Liga-Admin Schnellaktionen"
          ${isSimulating ? 'disabled aria-disabled="true"' : ''}
        >
          ${icon('zap', { size: 13, className: 'mp-sync-admin-icon' })}
          <span>Admin</span>
          <svg class="mp-sync-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>
        </button>
        <div
          class="mp-sync-admin-popover"
          role="menu"
          aria-label="Liga-Admin Schnellaktionen"
          data-testid="admin-sync-popover"
          ${adminMenuOpen ? '' : 'hidden'}
        >
          <div class="mp-admin-popover-head">
            <span>LIGA-ADMIN VORLAUF</span>
            <small>Tag ${dayNumber} · ${escapeHtml(dateDe)}</small>
          </div>
          ${totalHumans >= 2 ? `
            <button
              type="button"
              role="menuitem"
              class="mp-admin-popover-item is-h2h${alreadyOnH2H ? ' is-today' : ''}"
              data-action="admin-force-next-human-matchday"
              title="${escapeHtml(h2hBtnTitle)}"
              ${canSkipToH2H ? '' : 'disabled aria-disabled="true"'}
            >
              <span class="mp-admin-item-icon">${icon('matches', { size: 14 })}</span>
              <span class="mp-admin-item-copy">
                <strong>${alreadyOnH2H ? 'Heute 1v1-Spieltag' : 'Bis zum nächsten 1v1-Spieltag'}</strong>
                <small>${escapeHtml(h2hBtnSub)}</small>
              </span>
            </button>
          ` : ''}
          <button
            type="button"
            role="menuitem"
            class="mp-admin-popover-item is-matchday"
            data-action="confirm-admin-force-next-matchday"
            title="Bis zum nächsten offenen Spieltag vorsimulieren"
            ${canFastForwardToMatchday ? '' : 'disabled aria-disabled="true"'}
          >
            <span class="mp-admin-item-icon">${icon('skipForward', { size: 14 })}</span>
            <span class="mp-admin-item-copy">
              <strong>Nächster Spieltag</strong>
              <small>${escapeHtml(nextMatchdaySub)}</small>
            </span>
          </button>
          <button
            type="button"
            role="menuitem"
            class="mp-admin-popover-item is-force"
            data-action="open-admin-force-modal"
            title="Liga-Admin: Tag sofort für alle Spieler simulieren"
            ${isSimulating ? 'disabled aria-disabled="true"' : ''}
          >
            <span class="mp-admin-item-icon">${icon('zap', { size: 14 })}</span>
            <span class="mp-admin-item-copy">
              <strong>Tag sofort simulieren</strong>
              <small>Sofort-Sync &amp; Optionen öffnen</small>
            </span>
          </button>
        </div>
      </div>
    `
    : '';

  return `
    <div
      class="mp-sync-bar${isSimulating ? ' is-simulating' : ''}${isReady ? ' is-manager-ready' : ''}"
      data-testid="mp-sync-bar"
      data-sync-date="${escapeHtml(dateIso)}"
      data-phase-end-time="${phaseEndTime !== null ? escapeHtml(String(phaseEndTime)) : ''}"
      data-is-simulating="${isSimulating ? 'true' : 'false'}"
      data-is-ready="${isReady ? 'true' : 'false'}"
    >
      <div class="mp-sync-telemetry" title="Ingame-Datum (Tag ${dayNumber}) & Phasen-Timer">
        <span class="mp-sync-date-pill">
          ${icon('calendar', { size: 12, className: 'mp-sync-cal-icon' })}
          <span class="mp-sync-date-text">${escapeHtml(dateDe)}</span>
        </span>
        <span class="mp-sync-sep" aria-hidden="true"></span>
        <span
          class="mp-sync-countdown-pill${isUrgent ? ' is-urgent' : ''}"
          title="Verbleibende Zeit bis zum automatischen Tages-Sync"
        >
          ${icon('clock', { size: 12, className: 'mp-sync-clock-icon' })}
          <span
            class="mp-sync-countdown-value"
            data-sync-countdown
            data-phase-end-time="${phaseEndTime !== null ? escapeHtml(String(phaseEndTime)) : ''}"
          >${escapeHtml(countdownText)}</span>
        </span>
        <span
          class="mp-sync-ready-badge${allReady ? ' is-all-ready' : ''}"
          data-sync-ready-counter
          data-ready-count="${readyCount}"
          data-total-humans="${totalHumans}"
          title="${readyCount} von ${totalHumans} menschlichen Managern sind bereit"
        ><span class="mp-sync-ready-prefix">Bereit: </span><strong>${readyCount}/${totalHumans}</strong></span>
      </div>

      <div class="mp-sync-controls">
        <button
          type="button"
          class="mp-sync-next-btn ${nextBtnStateClass}"
          data-action="toggle-next-day-ready"
          aria-pressed="${isReady ? 'true' : 'false'}"
          title="${escapeHtml(nextBtnTitle)}"
          ${isSimulating ? 'disabled aria-disabled="true"' : ''}
        >
          ${nextBtnContent}
        </button>
        ${adminMenuHtml}
      </div>
    </div>
  `.trim();
}

/**
 * Renders the Admin Force-Day confirmation modal overlay.
 */
export function renderAdminForceModal(league, { open = false, isSimulating = false } = {}) {
  if (!open) return '';

  const gameSession = league?.gameSession || {};
  const simulating = Boolean(isSimulating || gameSession.isSimulating);
  const currentDate = gameSession.currentDate || league?.currentDate || '2026-08-01';
  const dateDe = formatGermanDate(currentDate);
  const nextMatchdayDate = getNextOpenMatchdayDate(league);
  const alreadyAtNextMatchday = nextMatchdayDate === currentDate;
  const canFastForwardToMatchday = Boolean(nextMatchdayDate && nextMatchdayDate > currentDate && !simulating);
  const nextMatchdayStatus = !nextMatchdayDate
    ? 'Keine offenen Spieltage mehr.'
    : alreadyAtNextMatchday
      ? 'Bereits am nächsten offenen Spieltag.'
      : `Ziel-Spieltag ${nextMatchdayDate} bleibt offen.`;
  const countdownText = formatPhaseCountdown(gameSession.phaseEndTime);
  const { readyCount, totalHumans, pendingHumans } = computeReadyStats(league);
  const allQueued = getQueuedActions(league, '');

  const nextH2H = totalHumans >= 2 ? findNextHumanVsHumanMatchday(league) : null;
  const h2hInfo = describeNextH2H(nextH2H);
  const alreadyAtNextH2H = Boolean(h2hInfo && h2hInfo.dateIso === currentDate);
  const canFastForwardToH2H = Boolean(h2hInfo && h2hInfo.dateIso > currentDate && !simulating);
  const h2hModalSubtitle = !h2hInfo
    ? 'Kein offenes 1v1-Duell'
    : alreadyAtNextH2H
      ? `Heute aktiv (${h2hInfo.dateDe})`
      : h2hInfo.subtitle;

  const h2hModalBannerHtml = totalHumans >= 2
    ? `
      <div class="mp-modal-h2h-banner${alreadyAtNextH2H ? ' is-today' : ''}${!h2hInfo ? ' is-empty' : ''}">
        <div class="mp-modal-h2h-head">
          <span class="mp-modal-h2h-kicker">NÄCHSTER 1V1-SPIELTAG (ECHTE SPIELER)</span>
          ${h2hInfo ? `<span class="mp-modal-h2h-date">${escapeHtml(h2hInfo.dateDe)}</span>` : ''}
        </div>
        <strong class="mp-modal-h2h-matchup">${escapeHtml(
          !h2hInfo
            ? 'Kein offener Spieltag zwischen echten Spielern mehr in dieser Saison.'
            : alreadyAtNextH2H
              ? `Heute spielbereit: ${h2hInfo.matchup}`
              : h2hInfo.subtitle,
        )}</strong>
        <small class="mp-modal-h2h-copy">${escapeHtml(
          !h2hInfo
            ? 'Alle regulären Duelle zwischen menschlichen Managern wurden bereits abgeschlossen.'
            : alreadyAtNextH2H
              ? 'Dieser 1v1-Spieltag bleibt offen, damit ihr euer Duell direkt in FIFA 16 spielen könnt.'
              : 'CPU- und Mensch-vs.-CPU-Partien bis dahin werden automatisch simuliert; der 1v1-Spieltag bleibt offen.',
        )}</small>
      </div>
    `
    : '';

  const h2hModalButtonHtml = totalHumans >= 2
    ? `
      <button
        type="button"
        class="mp-modal-btn mp-modal-btn-next-h2h"
        data-action="confirm-admin-force-next-human-matchday"
        ${canFastForwardToH2H ? '' : 'disabled aria-disabled="true"'}
      >
        ${icon('matches', { size: 15 })}
        <span class="mp-modal-btn-stack">
          <span>Bis zum nächsten 1v1-Spieltag</span>
          <small>${escapeHtml(h2hModalSubtitle)}</small>
        </span>
      </button>
    `
    : '';

  const pendingNamesHtml = pendingHumans.length > 0
    ? `
      <div class="mp-modal-pending-managers">
        <span class="mp-modal-pending-label">Noch nicht bereit:</span>
        <div class="mp-modal-pending-chips">
          ${pendingHumans.slice(0, 6).map((team) => `
            <span class="mp-modal-manager-chip">${escapeHtml(team.managerName || team.name)} (${escapeHtml(team.name)})</span>
          `).join('')}
          ${pendingHumans.length > 6 ? `<span class="mp-modal-manager-chip">+${pendingHumans.length - 6} weitere</span>` : ''}
        </div>
      </div>
    `
    : '<p class="mp-modal-all-ready-note">Alle menschlichen Manager sind bereits startklar.</p>';

  return `
    <div
      id="admin-force-modal"
      class="mp-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-force-modal-title"
      data-fixed-overlay="true"
    >
      <section class="mp-modal-card bee-modal-shell" role="document">
        <header class="mp-modal-head">
          <div class="mp-modal-title-wrap">
            <span class="mp-modal-zap-badge" aria-hidden="true">${icon('zap', { size: 18 })}</span>
            <div>
              <span class="mp-modal-kicker">LIGA-ADMIN SOFORT-SYNC</span>
              <h2 id="admin-force-modal-title">Admin: Tag sofort simulieren</h2>
            </div>
          </div>
          <button
            type="button"
            class="mp-modal-close-btn"
            data-action="close-admin-force-modal"
            aria-label="Modal schließen"
          >
            ${icon('close', { size: 16 })}
          </button>
        </header>

        <div class="mp-modal-body">
          <p class="mp-modal-warning-copy">
            Der Tages-Sync verarbeitet ausstehende Aktionen für alle Spieler. Wähle einen Tag, den nächsten Spieltag oder direkt den nächsten 1v1-Spieltag.
          </p>
          <p class="mp-modal-matchday-note">${escapeHtml(nextMatchdayStatus)} Tage vor dem Ziel werden normal synchronisiert; die Partien am Ziel-Spieltag bleiben offen.</p>
          ${h2hModalBannerHtml}

          <div class="mp-modal-summary-grid" role="region" aria-label="Aktueller Tagesstatus">
            <div class="mp-modal-stat-tile">
              <span class="mp-modal-stat-label">Aktueller Tag</span>
              <strong class="mp-modal-stat-value">${escapeHtml(dateDe)}</strong>
              <small>Timer: ${escapeHtml(countdownText)}</small>
            </div>
            <div class="mp-modal-stat-tile">
              <span class="mp-modal-stat-label">Manager-Status</span>
              <strong class="mp-modal-stat-value">Bereit: ${readyCount} / ${totalHumans}</strong>
              <small>${pendingHumans.length === 0 ? 'Alle bereit' : `${pendingHumans.length} ausstehend`}</small>
            </div>
            <div class="mp-modal-stat-tile">
              <span class="mp-modal-stat-label">Warteschlange</span>
              <strong class="mp-modal-stat-value">${allQueued.length} ${allQueued.length === 1 ? 'Aktion' : 'Aktionen'}</strong>
              <small>Werden sofort ausgewertet</small>
            </div>
          </div>

          ${pendingNamesHtml}
        </div>

        <footer class="mp-modal-footer">
          <button
            type="button"
            class="mp-modal-btn mp-modal-btn-cancel"
            data-action="close-admin-force-modal"
          >
            Abbrechen
          </button>
          <button
            type="button"
            class="mp-modal-btn mp-modal-btn-confirm"
            data-action="confirm-admin-force-day"
            ${simulating ? 'disabled aria-disabled="true"' : ''}
          >
            ${simulating ? icon('refresh', { size: 15, className: 'mp-sync-spin-icon' }) : icon('zap', { size: 15 })}
            <span>${simulating ? 'Simuliere Tag...' : 'Jetzt simulieren'}</span>
          </button>
          <button
            type="button"
            class="mp-modal-btn mp-modal-btn-next-matchday"
            data-action="confirm-admin-force-next-matchday"
            ${canFastForwardToMatchday ? '' : 'disabled aria-disabled="true"'}
          >
            <span>Bis zum Spieltag ${escapeHtml(nextMatchdayDate || '—')}</span>
          </button>
          ${h2hModalButtonHtml}
        </footer>
      </section>
    </div>
  `.trim();
}

function resolveMaskedPlayerView(league, players, managerId, playerId, fallback = {}) {
  const summary = resolvePlayerSummary(league, players, playerId, fallback);
  const poolPlayer = (players ?? []).find((entry) => entry.id === playerId);
  const rawPlayer = poolPlayer || {
    id: summary.id,
    name: summary.name,
    position: summary.position,
    rating: summary.rating,
  };
  const isOwn = Boolean(managerId && summary.teamId && String(summary.teamId) === String(managerId));
  if (isOwn || !managerId) {
    const exactMv = Math.max(5, Math.round(calculatePlayerMarketValue({ rating: summary.rating, position: summary.position })));
    return {
      ...summary,
      isFullyScouted: true,
      level: 2,
      displayedOvr: String(summary.rating),
      marketValue: exactMv,
      marketValueLabel: `~${formatFeeShort(exactMv)}`,
      shortLabel: `OVR ${summary.rating} · MW ~${exactMv}M`,
      suggestedFee: exactMv,
      suggestedSalary: Math.max(1.5, Number((exactMv * 0.11).toFixed(1))),
      suggestedRole: defaultPromisedRoleForRating(summary.rating),
    };
  }
  const report = getPlayerScoutingReport(league, managerId, rawPlayer);
  if (report?.isFullyScouted) {
    const exactOvr = Number(report.exactOvr ?? summary.rating) || summary.rating;
    const exactMv = Math.max(5, Math.round(calculatePlayerMarketValue({ rating: exactOvr, position: summary.position })));
    return {
      ...summary,
      rating: exactOvr,
      isFullyScouted: true,
      level: 2,
      displayedOvr: String(exactOvr),
      marketValue: exactMv,
      marketValueLabel: `~${formatFeeShort(exactMv)}`,
      shortLabel: `OVR ${exactOvr} · MW ~${exactMv}M`,
      suggestedFee: exactMv,
      suggestedSalary: Math.max(1.5, Number((exactMv * 0.11).toFixed(1))),
      suggestedRole: defaultPromisedRoleForRating(exactOvr),
    };
  }
  if ((report?.level ?? 0) >= 1) {
    const displayedOvr = String(report.displayedOvr || '??');
    const estMin = Number(report.estimatedMinOvr);
    const estMax = Number(report.estimatedMaxOvr);
    const roughOvr = Number.isFinite(estMin) && Number.isFinite(estMax) ? Math.round((estMin + estMax) / 2) : 78;
    const coarseMv = Math.max(5, Math.round(calculatePlayerMarketValue({ rating: roughOvr, position: summary.position }) / 5) * 5);
    return {
      ...summary,
      isFullyScouted: false,
      level: 1,
      displayedOvr,
      marketValue: null,
      marketValueLabel: `Schätzung ~${formatFeeShort(coarseMv)} (Vorbericht)`,
      shortLabel: `OVR ${displayedOvr} · Vorbericht 50%`,
      suggestedFee: coarseMv,
      suggestedSalary: Math.max(1.5, Number((coarseMv * 0.1).toFixed(1))),
      suggestedRole: 'Wichtig',
    };
  }
  return {
    ...summary,
    isFullyScouted: false,
    level: 0,
    displayedOvr: '??',
    marketValue: null,
    marketValueLabel: 'Ungescoutet (erst scouten)',
    shortLabel: 'OVR ?? · ungescoutet',
    suggestedFee: 20,
    suggestedSalary: 2.5,
    suggestedRole: 'Wichtig',
  };
}

function renderTransferMetaCard(message, league, players, managerId = '') {
  const meta = message._meta;
  const player = resolveMaskedPlayerView(league, players, managerId, meta.playerId, meta);
  const buyerName = resolveTeamName(
    league,
    meta.buyerTeamId || meta.winnerTeamId,
    meta.buyerTeamName || meta.winnerTeamName || meta.fromTeamName,
  );
  const sellerName = resolveTeamName(league, meta.sellerTeamId, meta.sellerTeamName || meta.toTeamName);
  const fee = meta.fee ?? meta.offerFee ?? meta.agreedFee ?? meta.counterFee;
  const salary = meta.salary ?? meta.offeredSalary ?? meta.winnerSalary ?? meta.counterSalary;
  const promisedRole = meta.promisedRole || meta.winnerRole || meta.role || '';
  const marketValueCopy = player.isFullyScouted
    ? `Marktwert ~${formatFeeShort(meta.marketValue ?? player.marketValue)}`
    : `Marktwert: ${player.marketValueLabel}`;
  const hasCounter = Number.isFinite(Number(meta.counterFee)) && Number(meta.counterFee) !== Number(meta.fee);
  const hasOriginalFee = Number.isFinite(Number(meta.originalFee)) && Number(meta.originalFee) !== Number(fee);

  return `
    <div class="mp-meta-card mp-meta-transfer">
      <div class="mp-meta-card-head">
        <div class="mp-meta-player-id">
          <span class="mp-ovr-badge">${escapeHtml(player.displayedOvr)}</span>
          <div>
            <strong>${escapeHtml(player.name)}</strong>
            <span>${escapeHtml(player.position)} · ${escapeHtml(marketValueCopy)}</span>
          </div>
        </div>
        ${promisedRole ? `<span class="mp-role-pill">${escapeHtml(promisedRole)}</span>` : ''}
      </div>

      <div class="mp-meta-metrics-grid">
        <div class="mp-meta-metric">
          <small>${meta.outbid ? 'Gewinner-Verein' : 'Käufer'}</small>
          <strong>${escapeHtml(buyerName)}</strong>
        </div>
        <div class="mp-meta-metric">
          <small>Verkäufer</small>
          <strong>${escapeHtml(sellerName)}</strong>
        </div>
        <div class="mp-meta-metric">
          <small>Ablösesumme</small>
          <strong class="is-highlight">${fee !== undefined ? escapeHtml(formatFeeShort(fee)) : 'Offen'}</strong>
        </div>
        <div class="mp-meta-metric">
          <small>Jahresgehalt</small>
          <strong>${salary !== undefined ? escapeHtml(formatSalaryShort(salary)) : 'Verhandlungssache'}</strong>
        </div>
      </div>

      ${hasOriginalFee ? `
        <div class="mp-meta-note-row">
          <span>Ursprüngliches Gebot: <strong>${escapeHtml(formatFeeShort(meta.originalFee))}</strong>${meta.askingPrice ? ` · Forderung: <strong>${escapeHtml(formatFeeShort(meta.askingPrice))}</strong>` : ''}</span>
        </div>
      ` : ''}
      ${hasCounter ? `
        <div class="mp-meta-note-row">
          <span>Gegenforderung: <strong>${escapeHtml(formatFeeShort(meta.counterFee))}</strong>${meta.counterSalary ? ` · ${escapeHtml(formatSalaryShort(meta.counterSalary))}` : ''}</span>
        </div>
      ` : ''}
      ${meta.outbid ? `
        <div class="mp-meta-note-row">
          <span>Gesamtpaket-Wertung: <strong>${escapeHtml(String(meta.winnerScore ?? '-'))} Pkt.</strong> (${escapeHtml(meta.winnerTeamName || buyerName)}) vs. <strong>${escapeHtml(String(meta.loserScore ?? '-'))} Pkt.</strong> (dein Angebot: ${escapeHtml(formatSalaryShort(meta.loserSalary))}, ${escapeHtml(meta.loserRole || '')})</span>
        </div>
      ` : ''}
      ${meta.reason ? `
        <div class="mp-meta-note-row">
          <span>Bewertung: ${escapeHtml(meta.reason)}</span>
        </div>
      ` : ''}
    </div>
  `;
}

function renderMoraleMetaCard(message, league, players) {
  const meta = message._meta;
  const player = resolvePlayerSummary(league, players, meta.playerId, meta);
  const liveDynamics = (meta.playerId && league?.playerDynamics?.[meta.playerId]) || {};

  const morale = clamp(liveDynamics.morale ?? meta.morale ?? 50, 0, 100);
  const gmTrust = clamp(liveDynamics.gmTrust ?? meta.gmTrust ?? 50, 0, 100);
  const promisedRole = liveDynamics.promisedRole || meta.promisedRole || defaultPromisedRoleForRating(player.rating);
  const appearances = Number(liveDynamics.appearances ?? meta.appearances ?? 0);
  const minutesPlayed = Number(liveDynamics.minutesPlayed ?? meta.minutesPlayed ?? 0);
  const expectedShare = liveDynamics.expectedMinutesShare ?? meta.expectedMinutesShare;
  const actualShare = liveDynamics.actualMinutesShare ?? meta.actualMinutesShare;
  const competitionAlert = Boolean(liveDynamics.competitionAlert ?? meta.competitionAlert);
  const transferListed = Boolean(liveDynamics.transferListed ?? meta.transferListed);

  const moraleTone = scoreTone(morale);
  const trustTone = scoreTone(gmTrust);

  return `
    <div class="mp-meta-card mp-meta-morale">
      <div class="mp-meta-card-head">
        <div class="mp-meta-player-id">
          <span class="mp-ovr-badge">${escapeHtml(String(player.rating))}</span>
          <div>
            <strong>${escapeHtml(player.name)}</strong>
            <span>${escapeHtml(player.position)} · Versprochene Rolle: <b>${escapeHtml(promisedRole)}</b></span>
          </div>
        </div>
        <div class="mp-meta-badges-inline">
          ${competitionAlert ? '<span class="mp-status-chip is-warn">Konkurrenz-Druck</span>' : ''}
          ${transferListed ? '<span class="mp-status-chip is-amber">Transferliste</span>' : ''}
        </div>
      </div>

      <div class="mp-dynamics-bars">
        <div class="mp-meter-row">
          <div class="mp-meter-head">
            <span>Spieler-Moral</span>
            <strong class="is-${moraleTone}">${Math.round(morale)} / 100</strong>
          </div>
          <div class="mp-meter-track" role="progressbar" aria-valuenow="${Math.round(morale)}" aria-valuemin="0" aria-valuemax="100" aria-label="Spieler-Moral">
            <div class="mp-meter-fill is-${moraleTone}" style="width:${Math.round(morale)}%"></div>
          </div>
        </div>

        <div class="mp-meter-row">
          <div class="mp-meter-head">
            <span>GM-Vertrauen</span>
            <strong class="is-${trustTone}">${Math.round(gmTrust)} / 100</strong>
          </div>
          <div class="mp-meter-track" role="progressbar" aria-valuenow="${Math.round(gmTrust)}" aria-valuemin="0" aria-valuemax="100" aria-label="GM-Vertrauen">
            <div class="mp-meter-fill is-${trustTone}" style="width:${Math.round(gmTrust)}%"></div>
          </div>
        </div>
      </div>

      <div class="mp-meta-metrics-grid is-compact">
        <div class="mp-meta-metric">
          <small>Einsätze / Minuten</small>
          <strong>${appearances} Spiele · ${minutesPlayed} Min.</strong>
        </div>
        <div class="mp-meta-metric">
          <small>Erwartete Spielzeit</small>
          <strong>${Number.isFinite(Number(expectedShare)) ? `${Math.round(Number(expectedShare) <= 1 ? Number(expectedShare) * 100 : Number(expectedShare))}%` : 'Rollenbasiert'}</strong>
        </div>
        ${Number.isFinite(Number(actualShare)) ? `
          <div class="mp-meta-metric">
            <small>Aktueller Anteil</small>
            <strong>${Math.round(Number(actualShare) <= 1 ? Number(actualShare) * 100 : Number(actualShare))}%</strong>
          </div>
        ` : ''}
      </div>
    </div>
  `;
}

function formatEventEntry(entry, kind = 'goal') {
  if (typeof entry === 'string') return escapeHtml(entry);
  if (!entry || typeof entry !== 'object') return '';
  const minute = entry.minute !== undefined ? `${entry.minute}' ` : '';
  const name = entry.playerName || entry.name || entry.player || 'Spieler';
  if (kind === 'card') {
    const rawCard = String(entry.type || entry.card || 'yellow').toLowerCase();
    const cardLabel = rawCard.includes('red') ? 'Rot' : rawCard.includes('second') ? 'Gelb-Rot' : 'Gelb';
    return `${escapeHtml(minute)}<strong>${escapeHtml(name)}</strong> <span>(${escapeHtml(cardLabel)})</span>`;
  }
  if (kind === 'injury') {
    const injType = entry.type || entry.injury || 'Verletzung';
    const days = Number.isFinite(Number(entry.daysOut)) ? `, ca. ${entry.daysOut} Tage` : '';
    return `<strong>${escapeHtml(name)}</strong> <span>(${escapeHtml(injType)}${escapeHtml(days)})</span>`;
  }
  const extra = entry.assist ? `Vorlage: ${entry.assist}` : (entry.teamName || '');
  return `${escapeHtml(minute)}<strong>${escapeHtml(name)}</strong>${extra ? ` <span>(${escapeHtml(extra)})</span>` : ''}`;
}

function renderMatchReportMetaCard(message, league) {
  const meta = message._meta;
  const homeName = resolveTeamName(league, meta.homeTeamId || meta.homeId, meta.homeTeamName || meta.homeName || meta.home);
  const awayName = resolveTeamName(league, meta.awayTeamId || meta.awayId, meta.awayTeamName || meta.awayName || meta.away);
  const homeGoals = meta.homeGoals ?? meta.homeScore;
  const awayGoals = meta.awayGoals ?? meta.awayScore;
  const scoreDisplay = (homeGoals !== undefined && awayGoals !== undefined)
    ? `${homeGoals} : ${awayGoals}`
    : (meta.score || '- : -');
  const scorers = Array.isArray(meta.scorers) ? meta.scorers : (Array.isArray(meta.goals) ? meta.goals : []);
  const cards = Array.isArray(meta.cards) ? meta.cards : [];
  const injuries = Array.isArray(meta.injuries) ? meta.injuries : [];
  const motm = meta.motm || meta.manOfTheMatch || null;
  const motmText = motm
    ? (typeof motm === 'object'
      ? `${motm.playerName || motm.name || ''}${motm.matchRating ? ` (${motm.matchRating})` : ''}`
      : String(motm))
    : '';
  const roundLabel = meta.round ? `Spieltag ${meta.round}` : (meta.competition || 'Super League');

  return `
    <div class="mp-meta-card mp-meta-match">
      <div class="mp-match-scoreboard">
        <div class="mp-match-club is-home">
          <small>HEIM</small>
          <strong>${escapeHtml(homeName)}</strong>
        </div>
        <div class="mp-match-score-box">
          <span class="mp-match-round-tag">${escapeHtml(roundLabel)}</span>
          <strong class="mp-match-score-digits">${escapeHtml(String(scoreDisplay))}</strong>
        </div>
        <div class="mp-match-club is-away">
          <small>AUSWÄRTS</small>
          <strong>${escapeHtml(awayName)}</strong>
        </div>
      </div>

      <div class="mp-match-events-grid">
        <div class="mp-match-event-col">
          <h4>Torschützen</h4>
          ${scorers.length > 0
            ? `<ul>${scorers.map((item) => `<li>${formatEventEntry(item, 'goal')}</li>`).join('')}</ul>`
            : '<p class="mp-meta-empty-line">Keine Tore gemeldet.</p>'}
        </div>
        <div class="mp-match-event-col">
          <h4>Karten &amp; Disziplin</h4>
          ${cards.length > 0
            ? `<ul>${cards.map((item) => `<li>${formatEventEntry(item, 'card')}</li>`).join('')}</ul>`
            : '<p class="mp-meta-empty-line">Keine besonderen Karten.</p>'}
        </div>
        <div class="mp-match-event-col">
          <h4>Verletzungen &amp; MVP</h4>
          ${injuries.length > 0
            ? `<ul>${injuries.map((item) => `<li>${formatEventEntry(item, 'injury')}</li>`).join('')}</ul>`
            : '<p class="mp-meta-empty-line">Keine Verletzungen gemeldet.</p>'}
          ${motmText ? `<div class="mp-motm-line"><span>Spieler des Spiels:</span> <strong>${escapeHtml(motmText)}</strong></div>` : ''}
        </div>
      </div>
    </div>
  `;
}

function renderDailyRecapMetaCard(message, league) {
  const meta = message._meta;
  const triggeredBy = String(meta.triggeredBy || league?.gameSession?.lastSyncTriggeredBy || '').toUpperCase();
  const actorName = meta.triggeredByName || meta.adminName || meta.actorName || '';

  const transfers = Array.isArray(meta.topTransfers)
    ? meta.topTransfers
    : (Array.isArray(meta.completedTransfers)
      ? meta.completedTransfers
      : (Array.isArray(meta.transfers) ? meta.transfers : []));
  const matches = Array.isArray(meta.matches)
    ? meta.matches
    : (Array.isArray(meta.simulatedMatches)
      ? meta.simulatedMatches
      : (Array.isArray(meta.matchResults) ? meta.matchResults : []));
  const moraleAlerts = Array.isArray(meta.unhappyStars)
    ? meta.unhappyStars
    : (Array.isArray(meta.moraleAlerts)
      ? meta.moraleAlerts
      : (Array.isArray(meta.unhappyPlayers) ? meta.unhappyPlayers : []));

  let triggerBannerHtml = '';
  const cleanNotice = String(meta.triggerNotice || '').replace(/^(Admin-Sofortsync|Admin-Sofortstart):\s*/i, '').trim();
  if (triggeredBy === 'ADMIN_FORCE') {
    triggerBannerHtml = `
      <div class="mp-recap-trigger-banner is-admin-force">
        ${icon('zap', { size: 15 })}
        <span><strong>Admin-Sofortsync:</strong> ${escapeHtml(cleanNotice || `Tag wurde manuell${actorName ? ` durch ${actorName}` : ' durch den Liga-Admin'} simuliert.`)}</span>
      </div>
    `;
  } else if (triggeredBy === 'TIMER') {
    triggerBannerHtml = `
      <div class="mp-recap-trigger-banner is-timer">
        ${icon('clock', { size: 15 })}
        <span><strong>Timer-Sync:</strong> ${escapeHtml(cleanNotice || 'Der 60-Minuten-Phasentimer ist abgelaufen und hat den neuen Tag ausgelöst.')}</span>
      </div>
    `;
  } else if (triggeredBy === 'ALL_READY') {
    triggerBannerHtml = `
      <div class="mp-recap-trigger-banner is-all-ready">
        ${icon('check', { size: 15 })}
        <span><strong>Alle bereit:</strong> ${escapeHtml(cleanNotice || 'Alle menschlichen Manager haben den Tageswechsel bestätigt.')}</span>
      </div>
    `;
  }

  return `
    <div class="mp-meta-card mp-meta-recap">
      ${triggerBannerHtml}

      <div class="mp-recap-sections-grid">
        <section class="mp-recap-section">
          <div class="mp-recap-section-head">
            <h4>${icon('transfers', { size: 14 })} <span>Abgeschlossene Transfers</span></h4>
            <span class="mp-recap-count">${transfers.length}</span>
          </div>
          ${transfers.length > 0 ? `
            <ul class="mp-recap-list">
              ${transfers.slice(0, 8).map((tx) => {
                if (typeof tx === 'string') return `<li>${escapeHtml(tx)}</li>`;
                const pName = tx.playerName || tx.name || 'Spieler';
                const buyer = resolveTeamName(league, tx.buyerTeamId, tx.buyerTeamName || tx.toTeamName);
                const seller = resolveTeamName(league, tx.sellerTeamId, tx.sellerTeamName || tx.fromTeamName);
                const feeStr = tx.fee !== undefined ? formatFeeShort(tx.fee) : '';
                return `
                  <li>
                    <strong>${escapeHtml(pName)}</strong>
                    <span>${escapeHtml(seller)} nach ${escapeHtml(buyer)}${feeStr ? ` · ${escapeHtml(feeStr)}` : ''}</span>
                  </li>
                `;
              }).join('')}
            </ul>
          ` : '<p class="mp-meta-empty-line">Keine abgeschlossenen Transfers an diesem Tag.</p>'}
        </section>

        <section class="mp-recap-section">
          <div class="mp-recap-section-head">
            <h4>${icon('matches', { size: 14 })} <span>Spielergebnisse</span></h4>
            <span class="mp-recap-count">${matches.length}</span>
          </div>
          ${matches.length > 0 ? `
            <ul class="mp-recap-list">
              ${matches.slice(0, 10).map((match) => {
                if (typeof match === 'string') return `<li>${escapeHtml(match)}</li>`;
                const home = resolveTeamName(league, match.homeId || match.homeTeamId, match.homeTeamName || match.homeName);
                const away = resolveTeamName(league, match.awayId || match.awayTeamId, match.awayTeamName || match.awayName);
                const hg = match.homeGoals ?? match.homeScore ?? 0;
                const ag = match.awayGoals ?? match.awayScore ?? 0;
                return `
                  <li class="is-score-row">
                    <span>${escapeHtml(home)} vs. ${escapeHtml(away)}</span>
                    <strong>${escapeHtml(String(hg))} : ${escapeHtml(String(ag))}</strong>
                  </li>
                `;
              }).join('')}
            </ul>
          ` : '<p class="mp-meta-empty-line">Spielfreier Tag im Liga-Kalender.</p>'}
        </section>

        <section class="mp-recap-section">
          <div class="mp-recap-section-head">
            <h4>${icon('alertTriangle', { size: 14 })} <span>Kader &amp; Moral-Warnungen</span></h4>
            <span class="mp-recap-count">${moraleAlerts.length}</span>
          </div>
          ${moraleAlerts.length > 0 ? `
            <ul class="mp-recap-list">
              ${moraleAlerts.slice(0, 8).map((alert) => {
                if (typeof alert === 'string') return `<li>${escapeHtml(alert)}</li>`;
                const pName = alert.playerName || alert.name || 'Spieler';
                const teamName = resolveTeamName(league, alert.teamId, alert.teamName);
                const mVal = alert.morale !== undefined ? `Moral ${Math.round(alert.morale)}` : '';
                const tVal = alert.gmTrust !== undefined ? `GM-Trust ${Math.round(alert.gmTrust)}` : '';
                const stats = [mVal, tVal].filter(Boolean).join(' · ');
                return `
                  <li>
                    <strong>${escapeHtml(pName)} (${escapeHtml(teamName)})</strong>
                    <span>${escapeHtml(stats || alert.reason || 'Unzufriedenheit gemeldet')}</span>
                  </li>
                `;
              }).join('')}
            </ul>
          ` : '<p class="mp-meta-empty-line">Ruhige Kabinenstimmung in der gesamten Liga.</p>'}
        </section>
      </div>
    </div>
  `;
}

function renderMessageActionDeck(message, { isSimulating = false } = {}) {
  const actions = message._actions;
  if (!actions || actions.length === 0) return '';

  const resolved = message._isResolved;
  const resolvedCode = String(message.resolvedAction || message.status || '').toUpperCase();
  const resolutionText = message.resolutionLabel
    || RESOLUTION_LABELS[resolvedCode]
    || 'Entscheidung gespeichert';
  const meta = message._meta;
  const showNegotiateInputs = !resolved && actions.includes('NEGOTIATE');
  const defaultCounterFee = Math.max(1, Math.round(Number(meta.fee ?? meta.offerFee ?? 25) * 1.1));
  const defaultCounterSalary = Math.max(1, Number((Number(meta.salary ?? 5) * 1.05).toFixed(1)));

  return `
    <div class="mp-inbox-action-deck${resolved ? ' is-resolved' : ''}" data-testid="inbox-action-deck">
      <div class="mp-action-deck-head">
        <strong>Direkte Manager-Entscheidung</strong>
        ${resolved ? `
          <span class="mp-resolution-badge" data-testid="inbox-resolution-badge">
            ${icon('check', { size: 13 })} <span>${escapeHtml(resolutionText)}</span>
          </span>
        ` : '<span>Wird direkt verarbeitet oder in die Tages-Warteschlange eingereiht</span>'}
      </div>

      ${showNegotiateInputs ? `
        <div class="mp-negotiate-inline-fields">
          <label class="mp-inline-field">
            <span>Gegenangebot Ablöse (Mio. €)</span>
            <input type="number" min="1" max="500" step="1" value="${defaultCounterFee}" data-inbox-counter-fee>
          </label>
          <label class="mp-inline-field">
            <span>Gehalt (Mio. €/J.)</span>
            <input type="number" min="0.5" max="60" step="0.5" value="${defaultCounterSalary}" data-inbox-counter-salary>
          </label>
        </div>
      ` : ''}

      <div class="mp-action-buttons-row">
        ${actions.map((code) => {
          const spec = ACTION_BUTTON_SPEC[code];
          const disabled = resolved || isSimulating;
          const isChosen = resolved && resolvedCode === code;
          const sessionIdAttr = (meta.sessionId || meta.f2fSessionId)
            ? ` data-session-id="${escapeHtml(meta.sessionId || meta.f2fSessionId)}"`
            : '';
          const playerIdAttr = meta.playerId
            ? ` data-player-id="${escapeHtml(meta.playerId)}"`
            : '';
          const dealIdAttr = (meta.dealId || meta.bidId)
            ? ` data-deal-id="${escapeHtml(meta.dealId || meta.bidId)}"`
            : '';
          return `
            <button
              type="button"
              class="mp-inbox-action-btn is-${spec.tone}${isChosen ? ' is-chosen' : ''}"
              data-action="inbox-message-action"
              data-inbox-action="${escapeHtml(code)}"
              data-message-id="${escapeHtml(message.id)}"${sessionIdAttr}${playerIdAttr}${dealIdAttr}
              ${disabled ? 'disabled aria-disabled="true"' : ''}
            >
              ${icon(spec.iconName, { size: 14 })}
              <span>${escapeHtml(spec.label)}</span>
            </button>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

function renderPendingQueueStrip(league, players, managerId) {
  const queued = getQueuedActions(league, managerId);

  const itemsHtml = queued.map((action) => {
    const type = String(action.type || '').toUpperCase();
    if (type === 'TRANSFER_BID') {
      const player = resolvePlayerSummary(league, players, action.playerId, action);
      const sellerName = resolveTeamName(league, action.sellerTeamId, action.sellerTeamName);
      return `
        <article class="mp-queue-chip is-bid" data-pending-action-type="TRANSFER_BID">
          <span class="mp-queue-chip-tag">TRANSFER-GEBOT</span>
          <div class="mp-queue-chip-body">
            <strong>${escapeHtml(player.name)}</strong>
            <span>${escapeHtml(sellerName)} · ${escapeHtml(formatFeeShort(action.fee))} · ${escapeHtml(formatSalaryShort(action.salary))}</span>
          </div>
          ${action.promisedRole ? `<span class="mp-queue-role-tag">${escapeHtml(action.promisedRole)}</span>` : ''}
        </article>
      `;
    }

    if (type === 'TRANSFER_RESPONSE') {
      const decisionMap = { ACCEPT: 'Annehmen', REJECT: 'Ablehnen', COUNTER: 'Gegenangebot', NEGOTIATE: 'Nachverhandeln' };
      const dec = decisionMap[String(action.decision || '').toUpperCase()] || String(action.decision || 'Antwort');
      const extra = action.counterFee ? ` · ${formatFeeShort(action.counterFee)}` : '';
      const linkedBid = (league?.openBids ?? []).find((b) => b.id === action.bidId);
      const linkedMsg = (league?.inboxMessages ?? []).find((m) => m.id === action.inboxMessageId);
      const labelTarget = action.playerName
        || linkedBid?.playerName
        || linkedMsg?.meta?.playerName
        || linkedMsg?.title
        || action.bidId
        || 'Verhandlung in Warteschlange';
      return `
        <article class="mp-queue-chip is-response" data-pending-action-type="TRANSFER_RESPONSE">
          <span class="mp-queue-chip-tag">TRANSFER-ANTWORT</span>
          <div class="mp-queue-chip-body">
            <strong>${escapeHtml(dec)}${escapeHtml(extra)}</strong>
            <span>${escapeHtml(labelTarget)}</span>
          </div>
        </article>
      `;
    }

    if (type === 'LINEUP_UPDATE') {
      const starterCount = Array.isArray(action.starters)
        ? action.starters.length
        : (action.starters && typeof action.starters === 'object' ? Object.keys(action.starters).length : 11);
      return `
        <article class="mp-queue-chip is-lineup" data-pending-action-type="LINEUP_UPDATE">
          <span class="mp-queue-chip-tag">AUFSTELLUNG</span>
          <div class="mp-queue-chip-body">
            <strong>${escapeHtml(action.formation || 'Standard')} · ${escapeHtml(action.tactic || 'Ausgewogen')}</strong>
            <span>${starterCount} Startelf-Plätze für Tages-Sync vorgemerkt</span>
          </div>
        </article>
      `;
    }

    return `
      <article class="mp-queue-chip">
        <span class="mp-queue-chip-tag">${escapeHtml(type || 'AKTION')}</span>
        <div class="mp-queue-chip-body">
          <strong>Vorgemerkte Aktion</strong>
          <span>Wird beim nächsten Tages-Sync ausgeführt</span>
        </div>
      </article>
    `;
  }).join('');

  return `
    <section class="mp-queue-strip" data-testid="pending-actions-strip" aria-label="Warteschlange für den nächsten Tag">
      <div class="mp-queue-strip-head">
        <div class="mp-queue-strip-title">
          ${icon('clock', { size: 15, className: 'mp-queue-icon' })}
          <h2>Warteschlange für nächsten Tag</h2>
          <span class="mp-queue-count-badge" data-pending-actions-count="${queued.length}">${queued.length}</span>
        </div>
        <span class="mp-queue-strip-hint">Alle vorgemerkten Gebote, Antworten und Aufstellungen werden beim Tages-Sync ausgewertet.</span>
      </div>
      ${queued.length > 0
        ? `<div class="mp-queue-chips-grid">${itemsHtml}</div>`
        : '<p class="mp-queue-empty-note">Keine vorgemerkten Aktionen. Sende ein Transferangebot oder bearbeite offene Postfach-Entscheidungen.</p>'}
    </section>
  `;
}

function renderTransferBidComposer({
  league,
  players = [],
  managerId = '',
  myTeam = null,
  composeClubId = '',
  composePlayerId = '',
  isSimulating = false,
}) {
  const picks = Array.isArray(league?.draft?.picks) ? league.draft.picks : [];
  const teams = Array.isArray(league?.teams) ? league.teams : [];
  const rivalTeams = teams.filter((team) => team.id !== managerId);

  const teamsWithPlayers = rivalTeams.filter((team) => picks.some((pick) => pick.teamId === team.id));
  const selectableClubs = teamsWithPlayers.length > 0 ? teamsWithPlayers : rivalTeams;

  const selectedClub = selectableClubs.find((team) => team.id === composeClubId) || selectableClubs[0] || null;
  const selectedClubId = selectedClub?.id || '';

  const clubPicks = picks
    .filter((pick) => pick.teamId === selectedClubId)
    .map((pick) => ({
      pick,
      masked: resolveMaskedPlayerView(league, players, managerId, pick.playerId, pick),
    }))
    .sort((a, b) => (b.masked.level - a.masked.level)
      || String(a.masked.name || '').localeCompare(String(b.masked.name || ''), 'de'));

  const selectedEntry = clubPicks.find((entry) => entry.pick.playerId === composePlayerId) || clubPicks[0] || null;
  const selectedPick = selectedEntry?.pick || null;
  const selectedMasked = selectedEntry?.masked || null;
  const selectedPosition = selectedPick?.position || 'CM';
  const suggestedFee = selectedMasked ? selectedMasked.suggestedFee : 20;
  const suggestedSalary = selectedMasked ? selectedMasked.suggestedSalary : 2.5;
  const suggestedRole = selectedMasked ? selectedMasked.suggestedRole : 'Wichtig';
  const myBudget = Number(myTeam?.budget ?? 150);

  return `
    <section class="mp-bid-composer" data-testid="inbox-transfer-bid-composer" aria-label="Transferangebot in Warteschlange senden">
      <div class="mp-bid-composer-head">
        <div>
          <span class="mp-composer-kicker">MULTIPLAYER TRANSFER-WARTESCHLANGE</span>
          <h2>Neues Transferangebot einreichen</h2>
        </div>
        <div class="mp-composer-context-pills">
          <span class="mp-context-pill">Budget: <strong>${escapeHtml(formatFeeShort(myBudget))}</strong></span>
          ${selectedPick && selectedMasked ? `
            <span class="mp-context-pill">
              Ziel: <strong>${escapeHtml(selectedPick.playerName || selectedPick.name || selectedPick.playerId)}</strong>
              (${escapeHtml(selectedPosition)} · ${escapeHtml(selectedMasked.shortLabel)})
            </span>
          ` : ''}
        </div>
      </div>

      ${selectableClubs.length > 0 && clubPicks.length > 0 ? `
        <form class="mp-bid-composer-form" data-form="queue-transfer-bid">
          <div class="mp-form-field">
            <label for="mp-bid-seller-team">Zielverein</label>
            <select
              id="mp-bid-seller-team"
              name="sellerTeamId"
              data-action="inbox-compose-club-change"
              ${isSimulating ? 'disabled' : ''}
            >
              ${selectableClubs.map((team) => `
                <option value="${escapeHtml(team.id)}" ${team.id === selectedClubId ? 'selected' : ''}>
                  ${escapeHtml(team.name)} (${team.managerType === 'human' ? `Mensch: ${escapeHtml(team.managerName || team.name)}` : 'CPU'})
                </option>
              `).join('')}
            </select>
          </div>

          <div class="mp-form-field">
            <label for="mp-bid-player">Spieler</label>
            <select id="mp-bid-player" name="playerId" ${isSimulating ? 'disabled' : ''}>
              ${clubPicks.map(({ pick, masked }) => {
                const label = `${pick.playerName || pick.name || pick.playerId} (${pick.position || 'CM'} · ${masked.shortLabel})`;
                return `<option value="${escapeHtml(pick.playerId)}" ${pick.playerId === selectedPick?.playerId ? 'selected' : ''}>${escapeHtml(label)}</option>`;
              }).join('')}
            </select>
          </div>

          <div class="mp-form-field is-num">
            <label for="mp-bid-fee">Ablöse (Mio. €)</label>
            <input
              id="mp-bid-fee"
              name="fee"
              type="number"
              min="1"
              max="500"
              step="1"
              value="${suggestedFee}"
              required
              ${isSimulating ? 'disabled' : ''}
            >
          </div>

          <div class="mp-form-field is-num">
            <label for="mp-bid-salary">Gehalt (Mio. €/J.)</label>
            <input
              id="mp-bid-salary"
              name="salary"
              type="number"
              min="0.5"
              max="60"
              step="0.5"
              value="${suggestedSalary}"
              required
              ${isSimulating ? 'disabled' : ''}
            >
          </div>

          <div class="mp-form-field">
            <label for="mp-bid-role">Versprochene Kaderrolle</label>
            <select id="mp-bid-role" name="promisedRole" required ${isSimulating ? 'disabled' : ''}>
              ${PROMISED_ROLES.map((role) => `
                <option value="${escapeHtml(role)}" ${role === suggestedRole ? 'selected' : ''}>${escapeHtml(role)}</option>
              `).join('')}
            </select>
          </div>

          <div class="mp-form-field is-submit">
            <button
              type="submit"
              class="mp-bid-submit-btn"
              ${isSimulating ? 'disabled aria-disabled="true"' : ''}
            >
              ${icon('send', { size: 14 })}
              <span>${isSimulating ? 'Sync läuft...' : 'Angebot in Warteschlange senden'}</span>
            </button>
          </div>
        </form>
      ` : `
        <p class="mp-composer-empty-note">
          Noch keine gegnerischen Kader im Draft vorhanden. Schließe zuerst den Snake Draft ab, um Transferangebote in die Warteschlange zu stellen.
        </p>
      `}
    </section>
  `;
}

function renderStage2NegotiationsStrip(league, managerId) {
  const sessions = Array.isArray(league?.agentNegotiations) ? league.agentNegotiations : [];
  const openSessions = sessions.filter((session) => {
    if (!session || typeof session !== 'object') return false;
    const status = String(session.status || '').toUpperCase();
    if (['COMPLETED', 'SIGNED', 'WALKED_AWAY', 'CANCELLED', 'DECLINED'].includes(status)) return false;
    if (!managerId) return true;
    return session.buyerTeamId === managerId || session.sellerTeamId === managerId;
  });

  if (openSessions.length === 0) return '';

  return `
    <section class="mp-stage2-strip" data-testid="inbox-stage2-negotiations">
      <div class="mp-stage2-strip-info">
        ${icon('contract', { size: 16, className: 'mp-stage2-icon' })}
        <div>
          <strong>Offene Stufe-2 Berater-Verhandlungen (${openSessions.length})</strong>
          <span>Vertragsdetails und Unterschrift direkt mit dem Spielerberater abschließen.</span>
        </div>
      </div>
      <div class="mp-stage2-strip-actions">
        ${openSessions.slice(0, 4).map((session) => `
          <button
            type="button"
            class="mp-stage2-open-btn"
            data-action="open-agent-negotiation-modal"
            data-session-id="${escapeHtml(session.id)}"
          >
            ${icon('handshake', { size: 14 })}
            <span>${escapeHtml(session.playerName || 'Verhandlung')} (${escapeHtml(session.agentName || 'Berater')})</span>
          </button>
        `).join('')}
      </div>
    </section>
  `;
}

/**
 * Renders the 2-column Football Manager style Multiplayer Postfach View.
 */
export function renderFmInboxView({
  league,
  players = [],
  activeManagerTeamId = '',
  activeTab = 'ALL',
  selectedMessageId = '',
  composeClubId = '',
  composePlayerId = '',
} = {}) {
  if (!league || typeof league !== 'object') {
    return `
      <section class="mp-inbox-empty-league">
        <div class="mp-empty-icon-wrap" aria-hidden="true">${icon('mail', { size: 28 })}</div>
        <h2>Postfach &amp; Tages-Sync</h2>
        <p>Starte zuerst eure 30-Team-Super-League im Liga-Setup, um Transferangebote, Spielberichte, Kader-Moral-Meldungen und Tagesrückblicke zu erhalten.</p>
        <button type="button" class="mp-bid-submit-btn" data-view="setup">Zum Liga-Setup</button>
      </section>
    `.trim();
  }

  const managerId = activeManagerTeamId
    || league.teams?.find((team) => team.managerType === 'human')?.id
    || league.teams?.[0]?.id
    || '';
  const myTeam = (league.teams ?? []).find((team) => team.id === managerId) || null;
  const gameSession = league.gameSession || {};
  const isSimulating = Boolean(gameSession.isSimulating);
  const currentDateDe = formatGermanDate(gameSession.currentDate || league.currentDate || '2026-08-01');
  const dayNumber = Number.isFinite(Number(gameSession.dayNumber)) ? Number(gameSession.dayNumber) : 1;

  const normalizedTab = INBOX_TABS.some((tab) => tab.id === String(activeTab || '').toUpperCase())
    ? String(activeTab).toUpperCase()
    : 'ALL';

  const allMessages = collectVisibleMessages(league, managerId);
  const tabCounts = {};
  for (const tab of INBOX_TABS) {
    const matching = allMessages.filter((msg) => matchesTab(msg._category, tab.id));
    tabCounts[tab.id] = {
      total: matching.length,
      unread: matching.filter((msg) => !msg._isRead).length,
    };
  }

  const filteredMessages = allMessages.filter((msg) => matchesTab(msg._category, normalizedTab));
  const selectedMessage = filteredMessages.find((msg) => msg.id === selectedMessageId)
    || filteredMessages[0]
    || null;

  const showComposer = normalizedTab === 'ALL' || normalizedTab === 'TRANSFER';

  const listItemsHtml = filteredMessages.map((msg) => {
    const cat = CATEGORY_META[msg._category] || CATEGORY_META.DAILY_RECAP;
    const isSelected = selectedMessage && msg.id === selectedMessage.id;
    const sender = msg.sender || msg.senderName || msg.senderTeamName || msg.fromTeamName || 'Super League Zentrale';
    const title = msg.title || msg.subject || 'Nachricht';
    const dateLabel = formatGermanDate(msg.date || msg.ingameDate || msg.createdAt || gameSession.currentDate || league.currentDate);
    const preview = getMessagePreview(msg);
    const hasOpenAction = msg._actions.length > 0 && !msg._isResolved;
    const hasCompletedAction = msg._actions.length > 0 && msg._isResolved;

    return `
      <button
        type="button"
        class="mp-inbox-item${isSelected ? ' is-selected' : ''}${msg._isRead ? ' is-read' : ' is-unread'}"
        data-action="select-inbox-message"
        data-message-id="${escapeHtml(msg.id)}"
        aria-current="${isSelected ? 'true' : 'false'}"
      >
        <div class="mp-inbox-item-top">
          <div class="mp-inbox-item-badges">
            ${!msg._isRead ? '<span class="mp-unread-dot" aria-label="Ungelesen"></span>' : ''}
            <span class="mp-cat-pill is-${cat.tone}">${escapeHtml(cat.label)}</span>
            ${hasOpenAction ? '<span class="mp-mini-action-flag">Aktion offen</span>' : ''}
            ${hasCompletedAction ? '<span class="mp-mini-resolved-flag">Erledigt</span>' : ''}
          </div>
          <span class="mp-inbox-item-date">${escapeHtml(dateLabel)}</span>
        </div>
        <div class="mp-inbox-item-sender">${escapeHtml(sender)}</div>
        <div class="mp-inbox-item-title">${escapeHtml(title)}</div>
        <div class="mp-inbox-item-preview">${escapeHtml(preview)}</div>
      </button>
    `;
  }).join('');

  let detailHtml = `
    <div class="mp-inbox-detail-empty">
      <div class="mp-empty-icon-wrap" aria-hidden="true">${icon('mail', { size: 26 })}</div>
      <h3>Keine Nachricht ausgewählt</h3>
      <p>Wähle links eine Nachricht aus oder simuliere den nächsten Ingame-Tag, um neue Spielberichte, Transfer-Antworten und den Tagesrückblick zu erhalten.</p>
    </div>
  `;

  if (selectedMessage) {
    const cat = CATEGORY_META[selectedMessage._category] || CATEGORY_META.DAILY_RECAP;
    const sender = selectedMessage.sender || selectedMessage.senderName || selectedMessage.senderTeamName || selectedMessage.fromTeamName || 'Super League Zentrale';
    const title = selectedMessage.title || selectedMessage.subject || 'Nachricht';
    const dateLabel = formatGermanDate(selectedMessage.date || selectedMessage.ingameDate || selectedMessage.createdAt || gameSession.currentDate || league.currentDate);
    const bodyText = getMessageBody(selectedMessage);

    let structuredMetaHtml = '';
    if (selectedMessage._category === 'TRANSFER') {
      structuredMetaHtml = renderTransferMetaCard(selectedMessage, league, players, managerId);
    } else if (selectedMessage._category === 'MORALE') {
      structuredMetaHtml = renderMoraleMetaCard(selectedMessage, league, players);
    } else if (selectedMessage._category === 'MATCH_REPORT') {
      structuredMetaHtml = renderMatchReportMetaCard(selectedMessage, league);
    } else if (selectedMessage._category === 'DAILY_RECAP') {
      structuredMetaHtml = renderDailyRecapMetaCard(selectedMessage, league);
    }

    detailHtml = `
      <article class="mp-inbox-detail-article" data-selected-message-id="${escapeHtml(selectedMessage.id)}" data-message-category="${escapeHtml(selectedMessage._category)}">
        <header class="mp-detail-header">
          <div class="mp-detail-meta-row">
            <span class="mp-cat-pill is-${cat.tone}">
              ${icon(cat.iconName, { size: 12 })}
              <span>${escapeHtml(cat.label)}</span>
            </span>
            <span class="mp-detail-date">${escapeHtml(dateLabel)}</span>
            ${selectedMessage._actions.length > 0 && selectedMessage._isResolved
              ? '<span class="mp-status-chip is-resolved">Bearbeitet</span>'
              : (selectedMessage._isRead ? '<span class="mp-status-chip is-read">Gelesen</span>' : '<span class="mp-status-chip is-unread">Neu</span>')}
          </div>
          <h2 class="mp-detail-title">${escapeHtml(title)}</h2>
          <div class="mp-detail-sender-line">
            <span>Von:</span>
            <strong>${escapeHtml(sender)}</strong>
          </div>
        </header>

        <div class="mp-detail-body">
          ${formatBodyParagraphs(bodyText)}
        </div>

        ${structuredMetaHtml}

        ${renderMessageActionDeck(selectedMessage, { isSimulating })}
      </article>
    `;
  }

  const totalUnread = tabCounts.ALL?.unread || 0;
  const queuedCount = getQueuedActions(league, managerId).length;

  return `
    <section class="mp-inbox-page bee-inbox-view" data-testid="fm-inbox-view" data-active-tab="${escapeHtml(normalizedTab)}">
      <header class="mp-inbox-header bee-page-header">
        <div class="mp-inbox-header-copy bee-header-left">
          <div class="bee-header-title-row">
            <h1>Postfach · ${escapeHtml(myTeam?.name || 'Verein')}</h1>
            <span class="bee-context-pill">Tag ${dayNumber} · ${escapeHtml(currentDateDe)}</span>
          </div>
          <span class="mp-inbox-eyebrow">MULTIPLAYER POSTFACH · TAGES-SYNC &amp; ENTSCHEIDUNGEN</span>
        </div>
        <div class="mp-inbox-header-actions bee-header-right">
          <span class="bee-health-chip${totalUnread > 0 ? ' is-gold' : ''}">
            <strong>${totalUnread}</strong> ungelesen · <strong>${queuedCount}</strong> vorgemerkt
          </span>
          <div class="bee-segmented-nav" role="group" aria-label="Schnellnavigation">
            <button type="button" class="mp-header-nav-btn" data-view="transfers">
              ${icon('transfers', { size: 14 })}
              <span>TransferHub</span>
            </button>
            <button type="button" class="mp-header-nav-btn" data-view="finances">
              ${icon('deals', { size: 14 })}
              <span>Finanzen &amp; Gehalt</span>
            </button>
          </div>
        </div>
      </header>

      ${renderStage2NegotiationsStrip(league, managerId)}

      <nav class="mp-inbox-tabs" role="tablist" aria-label="Postfach Kategorien">
        ${INBOX_TABS.map((tab) => {
          const stats = tabCounts[tab.id] || { total: 0, unread: 0 };
          const isActive = tab.id === normalizedTab;
          return `
            <button
              type="button"
              role="tab"
              class="mp-inbox-tab${isActive ? ' is-active' : ''}"
              data-action="set-inbox-tab"
              data-tab="${escapeHtml(tab.id)}"
              data-inbox-tab="${escapeHtml(tab.id)}"
              aria-selected="${isActive ? 'true' : 'false'}"
            >
              <span class="mp-tab-label">${escapeHtml(tab.label)}</span>
              <span class="mp-tab-total">${stats.total}</span>
              ${stats.unread > 0 ? `<span class="mp-tab-unread-pill" title="${stats.unread} ungelesen">${stats.unread}</span>` : ''}
            </button>
          `;
        }).join('')}
      </nav>

      ${renderPendingQueueStrip(league, players, managerId)}

      ${showComposer ? renderTransferBidComposer({
        league,
        players,
        managerId,
        myTeam,
        composeClubId,
        composePlayerId,
        isSimulating,
      }) : ''}

      <div class="mp-inbox-master-detail">
        <aside class="mp-inbox-list-panel" aria-label="Nachrichtenliste">
          <div class="mp-inbox-list-head">
            <div>
              <strong>Posteingang</strong>
              <span>${filteredMessages.length} ${filteredMessages.length === 1 ? 'Nachricht' : 'Nachrichten'}</span>
            </div>
            <span class="mp-inbox-unread-summary">
              ${(tabCounts[normalizedTab]?.unread || 0) > 0
                ? `${tabCounts[normalizedTab].unread} ungelesen`
                : 'Alles gelesen'}
            </span>
          </div>

          <div class="mp-inbox-list-scroll">
            ${listItemsHtml || `
              <div class="mp-inbox-list-empty">
                <p>Keine Nachrichten in dieser Kategorie.</p>
                <span>Klicke oben auf „Bereit (Tag beenden)“, um den nächsten Ingame-Tag zu synchronisieren.</span>
              </div>
            `}
          </div>
        </aside>

        <section class="mp-inbox-detail-panel" aria-label="Nachrichten-Details">
          ${detailHtml}
        </section>
      </div>
    </section>
  `.trim();
}
