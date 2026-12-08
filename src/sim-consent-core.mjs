import { isLeagueHost, resolveLeagueAdminTeam } from './squad-core.mjs';
import { icon } from './icons.mjs';

export const SIM_CONSENT_TIMEOUT_MS = 60_000;

const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  '\'': '&#39;',
})[char]);

function normalizeTimestamp(now) {
  if (typeof now === 'number' && Number.isFinite(now)) return now;
  const parsed = Date.parse(now);
  return Number.isFinite(parsed) ? parsed : Date.now();
}

function getInitials(name = '') {
  return String(name)
    .replace(/[^A-Za-zÄÖÜäöüß0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .map((part) => part[0] ?? '')
    .slice(0, 2)
    .join('')
    .toUpperCase() || 'SL';
}

export function getHumanManagerTeams(league) {
  return (league?.teams ?? []).filter((team) => team?.managerType === 'human');
}

export function getLeagueAdminTeam(league) {
  return resolveLeagueAdminTeam(league);
}

export function canAdminSimulate(league, managerTeamId) {
  if (!league || !managerTeamId) return false;
  return Boolean(isLeagueHost(league, managerTeamId));
}

export function isSimConsentApproved(
  league,
  { type = '', requestId = '', fixtureId = '', now = Date.now() } = {},
) {
  const req = league?.activeSimConsent;
  if (!req || req.status !== 'approved') return false;
  if (type && req.type !== type) return false;
  if (requestId && req.id !== requestId) return false;
  if (type === 'human-match' && fixtureId && req.fixtureId !== fixtureId) return false;

  const required = Array.isArray(req.requiredTeamIds) ? req.requiredTeamIds : [];
  if (!required.length) return false;

  if (req.type === 'full-season') {
    const humanIds = getHumanManagerTeams(league).map((team) => team.id);
    if (humanIds.some((id) => !required.includes(id))) return false;
  }

  if (req.type === 'human-match' && fixtureId && req.fixtureId !== fixtureId) {
    return false;
  }

  const allAccepted = required.every((teamId) => req.approvals?.[teamId] === 'accepted');
  if (!allAccepted) return false;

  // Ensure it was resolved within the 60s window if resolvedAt is tracked
  if (Number.isFinite(req.resolvedAt) && Number.isFinite(req.expiresAt) && req.resolvedAt > req.expiresAt) {
    return false;
  }
  // Keep `now` referenced so callers can pass it consistently
  void now;
  return true;
}

export function createSimConsentRequest(
  league,
  { type, actorTeamId, fixtureId = '', now = Date.now() } = {},
) {
  if (!league) return { league, error: 'Keine aktive Liga vorhanden.' };
  if (type !== 'full-season' && type !== 'human-match') {
    return { league, error: 'Ungültiger Anfragetyp für die Simulations-Zustimmung.' };
  }

  const nowMs = normalizeTimestamp(now);
  let requiredTeamIds = [];
  let normalizedFixtureId = '';

  if (type === 'full-season') {
    if (!canAdminSimulate(league, actorTeamId)) {
      return {
        league,
        error: 'Nur der Liga-Admin darf eine Simulation der gesamten Saison anfragen.',
        unauthorized: true,
      };
    }
    requiredTeamIds = getHumanManagerTeams(league).map((team) => team.id);
    if (!requiredTeamIds.length) {
      return { league, error: 'Keine menschlichen Manager in dieser Liga gefunden.' };
    }
  } else {
    const fixture = (league.schedule ?? []).find((entry) => entry.id === fixtureId);
    if (!fixture) {
      return { league, error: 'Dieses Spiel wurde im Spielplan nicht gefunden.' };
    }
    const home = (league.teams ?? []).find((team) => team.id === fixture.homeId);
    const away = (league.teams ?? []).find((team) => team.id === fixture.awayId);
    if (home?.managerType !== 'human' || away?.managerType !== 'human') {
      return { league, error: 'Nur Mensch-gegen-Mensch-Spiele benötigen eine 60-Sekunden-Zustimmung.' };
    }
    if (fixture.status === 'completed') {
      return { league, error: 'Dieses Mensch-gegen-Mensch-Spiel wurde bereits abgeschlossen.' };
    }
    const isParticipant = actorTeamId === fixture.homeId || actorTeamId === fixture.awayId;
    const isAdmin = canAdminSimulate(league, actorTeamId);
    if (!isParticipant && !isAdmin) {
      return {
        league,
        error: 'Nur beteiligte Manager oder der Liga-Admin können diese Simulations-Anfrage starten.',
        unauthorized: true,
      };
    }
    requiredTeamIds = [fixture.homeId, fixture.awayId];
    normalizedFixtureId = fixture.id;
  }

  const approvals = {};
  for (const teamId of requiredTeamIds) {
    approvals[teamId] = teamId === actorTeamId ? 'accepted' : 'pending';
  }

  const allAccepted = requiredTeamIds.length > 0
    && requiredTeamIds.every((teamId) => approvals[teamId] === 'accepted');

  const request = {
    id: `sim-consent-${type}-${normalizedFixtureId || 'season'}-${nowMs}`,
    type,
    fixtureId: normalizedFixtureId,
    createdByTeamId: actorTeamId,
    requiredTeamIds,
    approvals,
    createdAt: nowMs,
    expiresAt: nowMs + SIM_CONSENT_TIMEOUT_MS,
    status: allAccepted ? 'approved' : 'pending',
    resolvedAt: allAccepted ? nowMs : null,
  };

  const next = structuredClone(league);
  next.activeSimConsent = request;

  return {
    league: next,
    request,
    allAccepted,
  };
}

export function expireStaleSimConsent(league, { now = Date.now() } = {}) {
  const current = league?.activeSimConsent;
  if (!current) return { league, expired: false, request: null };
  const nowMs = normalizeTimestamp(now);
  if (current.status === 'pending' && nowMs > current.expiresAt) {
    const next = structuredClone(league);
    next.activeSimConsent = {
      ...next.activeSimConsent,
      status: 'expired',
      resolvedAt: nowMs,
    };
    return { league: next, expired: true, request: next.activeSimConsent };
  }
  return { league, expired: false, request: current };
}

export function respondToSimConsent(
  league,
  requestId,
  managerTeamId,
  decision,
  { now = Date.now() } = {},
) {
  if (!league?.activeSimConsent) {
    return { league, error: 'Es gibt aktuell keine aktive Simulations-Anfrage.' };
  }
  const current = league.activeSimConsent;
  if (requestId && current.id !== requestId) {
    return { league, error: 'Die angegebene Simulations-Anfrage ist nicht mehr aktiv.' };
  }

  const normalizedDecision = decision === 'accept' || decision === 'accepted'
    ? 'accepted'
    : decision === 'decline' || decision === 'declined'
      ? 'declined'
      : '';
  if (!normalizedDecision) {
    return { league, request: current, error: 'Ungültige Antwort (nur annehmen oder ablehnen).' };
  }

  const nowMs = normalizeTimestamp(now);
  if (current.status === 'pending' && nowMs > current.expiresAt) {
    const expiredLeague = structuredClone(league);
    expiredLeague.activeSimConsent = {
      ...expiredLeague.activeSimConsent,
      status: 'expired',
      resolvedAt: nowMs,
    };
    return {
      league: expiredLeague,
      request: expiredLeague.activeSimConsent,
      expired: true,
      error: 'Die 60-Sekunden-Frist für diese Simulations-Anfrage ist abgelaufen.',
    };
  }

  if (current.status !== 'pending') {
    return {
      league,
      request: current,
      error: `Diese Simulations-Anfrage ist bereits abgeschlossen (${current.status}).`,
    };
  }

  if (!Array.isArray(current.requiredTeamIds) || !current.requiredTeamIds.includes(managerTeamId)) {
    return {
      league,
      request: current,
      error: 'Dein Verein ist für diese Simulations-Anfrage nicht stimmberechtigt.',
    };
  }

  const next = structuredClone(league);
  const nextReq = next.activeSimConsent;
  nextReq.approvals = { ...(nextReq.approvals ?? {}), [managerTeamId]: normalizedDecision };

  if (normalizedDecision === 'declined') {
    nextReq.status = 'declined';
    nextReq.declinedByTeamId = managerTeamId;
    nextReq.resolvedAt = nowMs;
  } else if (nextReq.requiredTeamIds.every((teamId) => nextReq.approvals[teamId] === 'accepted')) {
    nextReq.status = 'approved';
    nextReq.resolvedAt = nowMs;

    if (nextReq.type === 'human-match' && nextReq.fixtureId && Array.isArray(next.schedule)) {
      const targetFixture = next.schedule.find((entry) => entry.id === nextReq.fixtureId);
      if (targetFixture) {
        const isoNow = new Date(nowMs).toISOString();
        targetFixture.humanApprovals = {
          ...(targetFixture.humanApprovals ?? {}),
          [targetFixture.homeId]: { approvedAt: isoNow, by: targetFixture.homeId, viaConsentId: nextReq.id },
          [targetFixture.awayId]: { approvedAt: isoNow, by: targetFixture.awayId, viaConsentId: nextReq.id },
        };
        targetFixture.humanConsentGranted = true;
      }
    }
  }

  return {
    league: next,
    request: nextReq,
    status: nextReq.status,
    allAccepted: nextReq.status === 'approved',
  };
}

export function getActiveSimConsentForManager(league, managerTeamId, { now = Date.now() } = {}) {
  const req = league?.activeSimConsent;
  if (!req || req.status !== 'pending') return null;

  const nowMs = normalizeTimestamp(now);
  if (nowMs > req.expiresAt) return null;

  const requiredIds = Array.isArray(req.requiredTeamIds) ? req.requiredTeamIds : [];
  const isRequired = Boolean(managerTeamId && requiredIds.includes(managerTeamId));
  const isCreator = Boolean(managerTeamId && req.createdByTeamId === managerTeamId);
  if (!isRequired && !isCreator) return null;

  const remainingMs = Math.max(0, req.expiresAt - nowMs);
  const remainingSeconds = Math.min(60, Math.max(0, Math.ceil(remainingMs / 1000)));
  const acceptedCount = requiredIds.filter((id) => req.approvals?.[id] === 'accepted').length;
  const declinedCount = requiredIds.filter((id) => req.approvals?.[id] === 'declined').length;
  const totalRequired = requiredIds.length;
  const myStatus = isRequired ? (req.approvals?.[managerTeamId] || 'pending') : 'observer';
  const needsMyResponse = isRequired && myStatus === 'pending';

  return {
    ...req,
    request: req,
    remainingMs,
    remainingSeconds,
    needsMyResponse,
    myStatus,
    acceptedCount,
    declinedCount,
    totalRequired,
  };
}

export function renderSimConsentCallIsland(league, managerTeamId, { now = Date.now() } = {}) {
  const active = getActiveSimConsentForManager(league, managerTeamId, { now });
  if (!active) return '';

  const teamsById = new Map((league?.teams ?? []).map((team) => [team.id, team]));
  const requester = teamsById.get(active.createdByTeamId);
  const requesterName = requester?.managerName || requester?.name || 'Liga-Admin';
  const requesterClub = requester?.name || '';

  let title = 'Ganze Saison simulieren';
  let subtitle = `Angefragt von ${requesterName}${requesterClub ? ` (${requesterClub})` : ''}`;

  if (active.type === 'human-match') {
    const fixture = (league?.schedule ?? []).find((entry) => entry.id === active.fixtureId);
    const home = teamsById.get(fixture?.homeId);
    const away = teamsById.get(fixture?.awayId);
    title = fixture
      ? `1v1 Duell simulieren: ${home?.name || fixture.homeId} vs ${away?.name || fixture.awayId}`
      : '1v1 Duell simulieren';
    subtitle = `${fixture ? `Spieltag ${fixture.round} · ` : ''}Angefragt von ${requesterName}`;
  }

  const progressPct = Math.max(0, Math.min(100, Math.round((active.remainingSeconds / 60) * 100)));

  const pillsHtml = active.requiredTeamIds.map((teamId) => {
    const team = teamsById.get(teamId);
    const state = active.approvals?.[teamId] || 'pending';
    const label = team?.managerName || team?.name || teamId;
    const statusText = state === 'accepted' ? 'Bereit' : state === 'declined' ? 'Abgelehnt' : 'Wartet';
    return `<span class="sim-consent-pill is-${state}" data-team-id="${escapeHtml(teamId)}"><i></i>${escapeHtml(label)}: <b>${statusText}</b></span>`;
  }).join('');

  const actionsHtml = active.needsMyResponse
    ? `
      <div class="call-island-actions sim-consent-actions">
        <button
          type="button"
          class="button primary small sim-consent-accept-btn"
          data-action="respond-sim-consent"
          data-request-id="${escapeHtml(active.id)}"
          data-decision="accept"
        >
          ${icon('check', { size: 14 })} <span>Annehmen</span>
        </button>
        <button
          type="button"
          class="button light small sim-consent-decline-btn"
          data-action="respond-sim-consent"
          data-request-id="${escapeHtml(active.id)}"
          data-decision="decline"
        >
          ${icon('close', { size: 14 })} <span>Ablehnen</span>
        </button>
      </div>
    `
    : `
      <div class="call-island-actions sim-consent-actions">
        <span class="sim-consent-waiting-pill">Wartet (${active.acceptedCount}/${active.totalRequired})</span>
        ${active.requiredTeamIds.includes(managerTeamId) ? `
          <button
            type="button"
            class="button light small sim-consent-decline-btn"
            data-action="respond-sim-consent"
            data-request-id="${escapeHtml(active.id)}"
            data-decision="decline"
            title="Anfrage abbrechen"
          >
            ${icon('close', { size: 13 })} <span>Ablehnen</span>
          </button>
        ` : ''}
      </div>
    `;

  return `
    <div
      class="call-island-floating sim-consent-call-island ${active.needsMyResponse ? 'is-incoming' : 'is-waiting'}"
      role="alertdialog"
      aria-live="assertive"
      aria-label="Simulations-Zustimmung erforderlich"
      data-testid="sim-consent-call-island"
      data-request-id="${escapeHtml(active.id)}"
      data-consent-type="${escapeHtml(active.type)}"
      data-expires-at="${active.expiresAt}"
    >
      <div class="call-island-avatar sim-consent-avatar">${escapeHtml(getInitials(requesterClub || requesterName))}</div>
      <div class="call-island-copy sim-consent-copy">
        <small>
          ${icon('phoneIncoming', { size: 12 })}
          <span>SIM-ANFRAGE · ${active.type === 'full-season' ? 'GANZE SAISON' : '1V1 DUELL'}</span>
          <b class="sim-consent-timer" data-sim-consent-countdown="${active.remainingSeconds}">${active.remainingSeconds}s</b>
        </small>
        <strong>${escapeHtml(title)}</strong>
        <span>${escapeHtml(subtitle)} · ${active.acceptedCount}/${active.totalRequired} bereit</span>
        <div class="sim-consent-progress-track" aria-hidden="true">
          <div class="sim-consent-progress-fill" style="width:${progressPct}%"></div>
        </div>
        <div class="sim-consent-pills">${pillsHtml}</div>
      </div>
      ${actionsHtml}
    </div>
  `;
}
