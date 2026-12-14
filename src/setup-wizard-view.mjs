// Fullscreen 3-Page Career Setup Wizard (zero sidebar / zero app shell until setup finishes)
// Page 1: SELECT MODE (Snake Draft | Bidding War)
// Page 2: LOBBY & TEAMWAHL (Invite Code + Joined Players & Ready State + Square Club Tiles)
// Page 3: LIGA-REGELN (Budget, Teams, Tiers, Jugendspieler — Host-only, live synced for all)

import { renderClubCrest } from './club-crests.mjs';
import { CAREER_PHASES } from './career-phase-core.mjs';
import { normalizeLeagueConfig } from './league-core.mjs';
import { renderBlurText, renderOdometerCounter } from './react-bits-fx.mjs';
import { seedTeams } from './teams.mjs';

function esc(value = '') {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[ch]);
}

function renderWizardStepper(activeStep) {
  const steps = [
    { key: 'MODE_SELECT', num: 1, label: 'Modus' },
    { key: CAREER_PHASES.TEAM_SELECT, num: 2, label: 'Spieler & Teams' },
    { key: CAREER_PHASES.SETTINGS, num: 3, label: 'Liga-Regeln' },
  ];
  const normalized = activeStep === CAREER_PHASES.LOBBY_JOIN ? CAREER_PHASES.TEAM_SELECT : activeStep;
  const activeIdx = Math.max(0, steps.findIndex((s) => s.key === normalized));
  return `
    <div class="sl-wiz-progress" role="navigation" aria-label="Setup-Fortschritt">
      ${steps.map((s, idx) => `
        <div class="sl-wiz-progress-step ${idx === activeIdx ? 'is-active' : idx < activeIdx ? 'is-done' : ''}">
          <span class="sl-wiz-step-num">${s.num}</span>
          <span class="sl-wiz-step-label">${esc(s.label)}</span>
        </div>
      `).join('<span class="sl-wiz-progress-sep" aria-hidden="true"></span>')}
    </div>
  `;
}

function renderModeSelectStep({ isHost, busy = false, error = '' }) {
  const hostActionAttrs = (mode) => (
    isHost && !busy
      ? `data-action="wizard-select-mode" data-mode="${mode}"`
      : 'disabled aria-disabled="true"'
  );
  return `
    <section class="sl-wiz-stage sl-wiz-mode-stage" data-testid="wizard-step-mode">
      <header class="sl-wiz-mode-header">
        <h1 class="sl-wiz-mode-title">${renderBlurText('SELECT MODE')}</h1>
        ${!isHost
          ? '<p class="sl-wiz-sync-pill">Synchronisierte Ansicht — der Host wählt den Karriere-Modus</p>'
          : '<p class="sl-wiz-mode-subtitle">Einmalige Modus-Wahl zum Start deiner neuen Online-Karriere.</p>'}
      </header>

      ${error ? `<div class="sl-wiz-error-banner" role="alert">${esc(error)}</div>` : ''}

      <div class="sl-mode-cards-grid">
        <button type="button" class="sl-mode-card sl-mode-card--draft" data-rb-tilt data-rb-tilt-max="6" ${hostActionAttrs('snake_draft')} data-testid="mode-card-snake-draft">
          <img
            class="sl-mode-card-img sl-mode-card-img--draft"
            src="/assets/mode-snake-draft.jpg?v=2"
            alt="Snake Draft — SuperLeague Draft Lobby"
            onerror="this.onerror=null;this.src='/assets/super-league-stadium.jpg';"
          >
          <div class="sl-mode-card-frost" aria-hidden="true"></div>
          <div class="sl-mode-card-scrim" aria-hidden="true"></div>
          <div class="rb-glare-layer" aria-hidden="true"></div>
          <div class="sl-mode-card-content">
            <span class="sl-mode-card-kicker rb-shiny-text">LIVE DRAFT · PICK FÜR PICK</span>
            <h2 class="sl-mode-card-title">Snake Draft</h2>
            <p class="sl-mode-card-desc">
              Rundenbasierter Live-Draft mit abwechselnder Reihenfolge und 3D-Walkout.
              Jeder Manager stellt seinen Kader Pick für Pick aus dem gesamten Spielerpool zusammen.
            </p>
            <span class="sl-mode-card-cta">${busy ? 'Erstelle Liga…' : (isHost ? 'Snake Draft wählen' : 'Host wählt…')}</span>
          </div>
        </button>

        <button type="button" class="sl-mode-card sl-mode-card--bidding" data-rb-tilt data-rb-tilt-max="6" ${hostActionAttrs('bidding')} data-testid="mode-card-bidding-war">
          <img
            class="sl-mode-card-img sl-mode-card-img--hq"
            src="https://upload.wikimedia.org/wikipedia/commons/3/36/FIFA-Headquarter.jpg"
            alt="Bidding War — FIFA Headquarters"
            referrerpolicy="no-referrer"
            onerror="this.onerror=null;this.src='/assets/mode-bidding-war.jpg';"
          >
          <div class="sl-mode-card-frost" aria-hidden="true"></div>
          <div class="sl-mode-card-scrim" aria-hidden="true"></div>
          <div class="rb-glare-layer" aria-hidden="true"></div>
          <div class="sl-mode-card-content">
            <span class="sl-mode-card-kicker rb-shiny-text">300 MIO. € VERTRAGSKAMPF</span>
            <h2 class="sl-mode-card-title">Bidding War</h2>
            <p class="sl-mode-card-desc">
              Starte mit rund 300 Mio. € Budget und biete täglich um Spielerverträge.
              Nach dem 1h-Timer oder sobald alle bereit sind, gewinnt das überzeugendste Gesamtpaket.
            </p>
            <span class="sl-mode-card-cta">${busy ? 'Erstelle Liga…' : (isHost ? 'Bidding War wählen' : 'Host wählt…')}</span>
          </div>
        </button>
      </div>
    </section>
  `;
}

function renderLobbyAndTeamSelectStep({
  league,
  authState,
  networkInfo = null,
  tunnelStarting = false,
  isHost,
  pendingTeamId = '',
  editingBranding = false,
  brandingDraft = null,
  busy = false,
  error = '',
}) {
  const pool = Array.isArray(league?.teamPool) && league.teamPool.length ? league.teamPool : seedTeams;
  const claimedTeams = Array.isArray(league?.teams) ? league.teams : [];
  const claimedById = new Map(claimedTeams.map((t) => [t.id, t]));
  const participants = Array.isArray(league?.lobbyParticipants) ? league.lobbyParticipants : [];
  const cfg = normalizeLeagueConfig(league?.config || {});
  const modeLabel = cfg.acquisitionMode === 'bidding' ? 'Bidding War' : 'Snake Draft';

  const inviteCode = league?.onlineLobby?.networkRoomName || 'SUPER-LEAGUE-26';
  const tunnel = networkInfo?.tunnel || {};
  const tunnelStatus = String(tunnel.status || 'idle');
  const publicBaseUrl = String(tunnel.publicUrl || '').replace(/\/+$/, '');
  const isTunnelOnline = Boolean((tunnelStatus === 'online' || tunnelStatus === 'running') && publicBaseUrl);
  const isTunnelStarting = Boolean(tunnelStarting || tunnelStatus === 'starting');
  const publicJoinUrl = publicBaseUrl ? `${publicBaseUrl}/?join=${encodeURIComponent(inviteCode)}` : '';
  const fallbackBaseUrl = String(
    networkInfo?.primary?.url || (typeof window !== 'undefined' ? window.location.origin : ''),
  ).replace(/\/+$/, '');
  const shareUrl = publicJoinUrl || (fallbackBaseUrl ? `${fallbackBaseUrl}/?join=${encodeURIComponent(inviteCode)}` : '');

  const accId = String(authState?.account?.id || '').trim();
  const accUser = String(authState?.account?.username || '').trim().toLowerCase();
  const isOwnedByMe = (team) => {
    if (!team) return false;
    if (accId && team.ownerAccountId) return team.ownerAccountId === accId;
    if (accUser && (team.ownerUsername || team.managerName)) {
      return String(team.ownerUsername || team.managerName).trim().toLowerCase() === accUser;
    }
    if (isHost && team.isAdmin) return true;
    return false;
  };

  const myConfirmedTeam = claimedTeams.find((t) => isOwnedByMe(t)) || null;
  const highlightedId = pendingTeamId || myConfirmedTeam?.id || '';
  const selectedPoolClub = pool.find((t) => t.id === highlightedId) || myConfirmedTeam || null;
  const needsConfirm = Boolean(pendingTeamId && pendingTeamId !== myConfirmedTeam?.id);

  // Ready status across joined participants
  const participantRows = participants.map((p) => {
    const team = claimedTeams.find((t) => (
      (p.teamId && t.id === p.teamId)
      || (p.accountId && t.ownerAccountId === p.accountId)
      || (p.username && String(t.ownerUsername || t.managerName || '').toLowerCase() === String(p.username).toLowerCase())
    )) || null;
    return {
      ...p,
      team,
      isReady: Boolean(team && (p.ready !== false)),
    };
  });
  const totalJoined = Math.max(1, participantRows.length);
  const readyCount = participantRows.filter((p) => p.isReady).length;
  const allReady = participantRows.length > 0
    ? participantRows.every((p) => p.isReady)
    : Boolean(myConfirmedTeam);

  const draftName = brandingDraft?.clubName ?? myConfirmedTeam?.name ?? '';
  const draftCode = brandingDraft?.shortName ?? myConfirmedTeam?.shortName ?? myConfirmedTeam?.code ?? '';
  const draftPrimary = brandingDraft?.primaryColor ?? myConfirmedTeam?.primaryColor ?? '#e2c07c';
  const draftSecondary = brandingDraft?.secondaryColor ?? myConfirmedTeam?.secondaryColor ?? '#0d1930';

  return `
    <section class="sl-wiz-stage sl-wiz-teams-stage" data-testid="wizard-step-teams">
      <header class="sl-wiz-lobby-team-head">
        <div class="sl-wiz-lobby-team-title">
          <span class="sl-wiz-eyebrow rb-shiny-text">SCHRITT 2 · ${esc(modeLabel.toUpperCase())}</span>
          <h1>${renderBlurText('Spieler-Lobby & Teamwahl')}</h1>
          <p class="sl-wiz-teams-sub">Mitspieler treten per Code bei, wählen eine Vereins-Kachel und sind mit Bestätigung automatisch bereit.</p>
        </div>

        <div class="sl-wiz-invite-compact" data-rb-spotlight>
          <div class="sl-wiz-invite-code-pill">
            <span>CODE</span>
            <strong class="rb-shiny-text" data-testid="wizard-invite-code">${esc(inviteCode)}</strong>
          </div>
          <div class="sl-wiz-invite-compact-btns">
            <button type="button" class="button light small" data-action="copy-text" data-copy-value="${esc(inviteCode)}" data-copy-label="Einladungs-Code">Code</button>
            ${shareUrl ? `<button type="button" class="button light small" data-action="copy-text" data-copy-value="${esc(shareUrl)}" data-copy-label="Beitritts-Link">Link</button>` : ''}
            ${isHost ? (isTunnelOnline ? `
              <button type="button" class="button light small" data-action="stop-online-tunnel">Tunnel stoppen</button>
            ` : `
              <button type="button" class="button light small" data-action="start-online-tunnel" ${isTunnelStarting ? 'disabled' : ''}>
                ${isTunnelStarting ? 'Starte Tunnel…' : 'Online-Tunnel'}
              </button>
            `) : ''}
          </div>
        </div>
      </header>

      ${isTunnelOnline ? `
        <div class="sl-wiz-tunnel-bar is-live" data-testid="wizard-tunnel-link-bar">
          <div class="sl-wiz-tunnel-meta">
            <span class="sl-wiz-tunnel-badge">ONLINE-TUNNEL LIVE</span>
            <code class="sl-wiz-tunnel-url" data-testid="wizard-tunnel-url">${esc(publicJoinUrl)}</code>
          </div>
          <div class="sl-wiz-tunnel-actions">
            <button type="button" class="button primary small" data-action="copy-text" data-copy-value="${esc(publicJoinUrl)}" data-copy-label="Direktlink mit Code">Direktlink kopieren</button>
            <button type="button" class="button light small" data-action="copy-text" data-copy-value="${esc(publicBaseUrl)}" data-copy-label="Server-Link">Server-Link</button>
          </div>
        </div>
      ` : isTunnelStarting ? `
        <div class="sl-wiz-tunnel-bar is-starting" data-testid="wizard-tunnel-link-bar">
          <span class="sl-wiz-tunnel-badge">TUNNEL STARTET</span>
          <span>Öffne verschlüsselten HTTPS-Tunnel — dein öffentlicher Einladungs-Link erscheint gleich hier…</span>
        </div>
      ` : tunnel?.lastError ? `
        <div class="sl-wiz-tunnel-bar is-error" data-testid="wizard-tunnel-link-bar">
          <span class="sl-wiz-tunnel-badge">HINWEIS</span>
          <span>${esc(tunnel.lastError)}</span>
        </div>
      ` : ''}

      ${error ? `<div class="sl-wiz-error-banner" role="alert">${esc(error)}</div>` : ''}

      <div class="sl-wiz-players-strip" data-testid="wizard-players-strip">
        <div class="sl-wiz-players-strip-label">BEIGETRETENE SPIELER (${readyCount}/${totalJoined} BEREIT)</div>
        <div class="sl-wiz-players-chips">
          ${participantRows.length ? participantRows.map((p) => `
            <div class="sl-wiz-player-chip ${p.isReady ? 'is-ready' : 'is-picking'}">
              <span class="sl-wiz-player-chip-dot" aria-hidden="true"></span>
              <div class="sl-wiz-player-chip-copy">
                <strong>${esc(p.username)}${p.role === 'host' ? ' · HOST' : ''}</strong>
                <span>${p.team ? esc(p.team.name) : 'Wählt noch ein Team…'}</span>
              </div>
              <span class="sl-wiz-player-chip-badge">${p.isReady ? 'BEREIT' : 'OFFEN'}</span>
            </div>
          `).join('') : `
            <div class="sl-wiz-player-chip ${myConfirmedTeam ? 'is-ready' : 'is-picking'}">
              <span class="sl-wiz-player-chip-dot" aria-hidden="true"></span>
              <div class="sl-wiz-player-chip-copy">
                <strong>${esc(authState?.account?.username || 'Admin')} · HOST</strong>
                <span>${myConfirmedTeam ? esc(myConfirmedTeam.name) : 'Wähle unten deinen Verein'}</span>
              </div>
              <span class="sl-wiz-player-chip-badge">${myConfirmedTeam ? 'BEREIT' : 'OFFEN'}</span>
            </div>
          `}
        </div>
      </div>

      ${selectedPoolClub ? `
        <div class="sl-wiz-selection-bar">
          <div class="sl-wiz-my-club-meta">
            ${renderClubCrest(myConfirmedTeam && myConfirmedTeam.id === selectedPoolClub.id ? myConfirmedTeam : selectedPoolClub, { size: 38, league })}
            <div>
              <strong>${esc((myConfirmedTeam && myConfirmedTeam.id === selectedPoolClub.id ? myConfirmedTeam : selectedPoolClub).name)}</strong>
              <span>${needsConfirm
                ? 'Ausgewählt — bestätige dein Team, um automatisch BEREIT zu sein'
                : 'Bestätigt · Du bist automatisch BEREIT'}</span>
            </div>
          </div>
          <div class="sl-wiz-selection-actions">
            ${needsConfirm ? `
              <button type="button" class="button primary small rb-star-border" data-action="wizard-confirm-team" data-team-id="${esc(selectedPoolClub.id)}" ${busy ? 'disabled' : ''}>
                ${busy ? 'Bestätige…' : 'Team bestätigen & Bereit'}
              </button>
            ` : `
              <span class="sl-wiz-ready-pill">BEREIT</span>
              <button type="button" class="button light small" data-action="wizard-toggle-branding">
                ${editingBranding ? 'Editor schließen' : 'Verein bearbeiten'}
              </button>
            `}
          </div>
        </div>
      ` : ''}

      ${editingBranding && myConfirmedTeam ? `
        <form id="wizard-branding-form" class="sl-wiz-branding-drawer" data-team-id="${esc(myConfirmedTeam.id)}">
          <div class="sl-wiz-branding-fields">
            <label>
              <span>Vereinsname</span>
              <input name="clubName" type="text" minlength="2" maxlength="45" value="${esc(draftName)}" required>
            </label>
            <label>
              <span>Kürzel (2–5)</span>
              <input name="shortName" type="text" minlength="2" maxlength="5" value="${esc(draftCode)}" style="text-transform:uppercase">
            </label>
            <label>
              <span>Primärfarbe</span>
              <input name="primaryColor" type="color" value="${esc(draftPrimary)}">
            </label>
            <label>
              <span>Sekundärfarbe</span>
              <input name="secondaryColor" type="color" value="${esc(draftSecondary)}">
            </label>
            <label>
              <span>Eigenes Wappen (optional)</span>
              <input name="crestFile" type="file" accept="image/png,image/jpeg,image/webp" data-action="wizard-crest-file">
            </label>
          </div>
          <div class="sl-wiz-branding-actions">
            <button type="submit" class="button primary small" ${busy ? 'disabled' : ''}>Änderungen speichern</button>
            <button type="button" class="button light small" data-action="wizard-toggle-branding">Abbrechen</button>
          </div>
        </form>
      ` : ''}

      <div class="sl-team-tile-grid" data-testid="wizard-team-tile-grid">
        ${pool.map((club) => {
          const claimed = claimedById.get(club.id) || null;
          const displayClub = claimed || club;
          const mine = isOwnedByMe(claimed);
          const isPending = Boolean(pendingTeamId && pendingTeamId === club.id && !mine);
          const takenByOther = Boolean(claimed && !mine);
          return `
            <button
              type="button"
              class="sl-team-tile ${mine ? 'is-mine' : ''} ${isPending ? 'is-pending' : ''} ${takenByOther ? 'is-taken' : ''}"
              data-rb-spotlight
              data-action="wizard-pick-tile"
              data-team-id="${esc(club.id)}"
              ${takenByOther || busy ? 'disabled' : ''}
            >
              <div class="sl-team-tile-crest">
                ${renderClubCrest(displayClub, { size: 52, league })}
              </div>
              <strong class="sl-team-tile-name">${esc(displayClub.name)}</strong>
              <span class="sl-team-tile-league">${esc(displayClub.league || 'Super League')}</span>
              <span class="sl-team-tile-status ${mine ? 'is-mine' : isPending ? 'is-pending' : takenByOther ? 'is-taken' : 'is-free'}">
                ${mine
                  ? `@${esc(claimed.ownerUsername || claimed.managerName || 'Du')} · BEREIT`
                  : isPending
                    ? 'Ausgewählt'
                    : takenByOther
                      ? `@${esc(claimed.ownerUsername || claimed.managerName || 'Belegt')}`
                      : 'Frei'}
              </span>
            </button>
          `;
        }).join('')}
      </div>

      <footer class="sl-wiz-footer">
        <div class="sl-wiz-footer-meta">
          <span><strong>${readyCount} / ${totalJoined}</strong> Spieler bereit · ${claimedTeams.length} Teams vergeben</span>
        </div>
        ${isHost ? `
          <button
            type="button"
            class="button primary sl-wiz-primary-cta ${allReady ? 'rb-star-border' : ''}"
            data-action="wizard-advance-settings"
            ${busy || !allReady ? 'disabled' : ''}
            title="${allReady ? 'Weiter zu den Liga-Regeln' : 'Alle beigetretenen Spieler müssen zuerst ihr Team bestätigen'}"
          >
            ${busy ? 'Weiter…' : allReady ? 'Weiter zu den Liga-Regeln' : `Warte auf Bereit (${readyCount}/${totalJoined})`}
          </button>
        ` : `
          <div class="sl-wiz-wait-note">${allReady ? 'Alle bereit — Host wechselt gleich zu den Liga-Regeln…' : 'Bestätige dein Team, um automatisch BEREIT zu sein.'}</div>
        `}
      </footer>
    </section>
  `;
}

function renderSettingsStep({ league, isHost, busy = false, error = '' }) {
  const cfg = normalizeLeagueConfig(league?.config || {});
  const modeLabel = cfg.acquisitionMode === 'bidding' ? 'Bidding War' : 'Snake Draft';
  const humanCount = (league?.teams ?? []).filter((t) => t && t.managerType === 'human').length;
  const minEvenTeams = Math.max(8, humanCount % 2 === 0 ? humanCount : humanCount + 1);
  const teamOptions = [];
  for (let n = minEvenTeams; n <= 30; n += 2) teamOptions.push(n);
  const budgetPresets = [150, 200, 250, 300, 400];
  const youthPresets = [
    { val: 8, label: '8 Talente', desc: 'Kompakt' },
    { val: 16, label: '16 Talente', desc: 'Ausgewogen' },
    { val: 24, label: '24 Talente', desc: 'Große Akademie' },
  ];
  const currentYouth = Number(league?.wonderkidIntakeCount) || 16;

  return `
    <section class="sl-wiz-stage sl-wiz-settings-stage" data-testid="wizard-step-settings">
      <header class="sl-wiz-section-head">
        <span class="sl-wiz-eyebrow rb-shiny-text">SCHRITT 3 · ${esc(modeLabel.toUpperCase())}</span>
        <h1>${renderBlurText('Liga-Regeln & Rahmenbedingungen')}</h1>
        <p>${isHost
          ? 'Konfiguriere Budget, Teamanzahl, Tiers und Jugendspieler-Aufnahme. Alle Mitspieler sehen deine Auswahl live.'
          : 'Synchronisierte Ansicht — der Host legt gerade Budget, Liga-Format und Jugendkader fest.'}</p>
      </header>

      ${error ? `<div class="sl-wiz-error-banner" role="alert">${esc(error)}</div>` : ''}

      <form id="wizard-settings-form" class="sl-wiz-settings-grid">
        <div class="sl-wiz-glass-card sl-wiz-setting-card" data-rb-spotlight>
          <div class="sl-wiz-card-label">STARTBUDGET PRO VEREIN</div>
          <div class="sl-wiz-setting-value" data-wizard-budget-display>
            ${renderOdometerCounter(cfg.startingBudget, { id: 'wizard-starting-budget', decimals: 0, suffix: ' Mio. €', size: 'xl', tone: 'gold' })}
          </div>
          <input
            type="range"
            class="sl-wiz-budget-slider"
            min="80"
            max="500"
            step="10"
            value="${cfg.startingBudget}"
            data-wizard-setting="startingBudget"
            ${isHost ? '' : 'disabled'}
          >
          <div class="sl-wiz-chip-row">
            ${budgetPresets.map((b) => `
              <button
                type="button"
                class="sl-wiz-chip ${cfg.startingBudget === b ? 'is-active' : ''}"
                data-action="wizard-set-config"
                data-key="startingBudget"
                data-value="${b}"
                ${isHost ? '' : 'disabled'}
              >${b} Mio. €</button>
            `).join('')}
          </div>
        </div>

        <div class="sl-wiz-glass-card sl-wiz-setting-card" data-rb-spotlight>
          <div class="sl-wiz-card-label">ANZAHL TEAMS IN TIER 1</div>
          <div class="sl-wiz-setting-value">
            ${renderOdometerCounter(cfg.teamCount, { id: 'wizard-team-count', decimals: 0, suffix: ' Vereine', size: 'lg', tone: 'neutral' })}
            <small>(${(cfg.teamCount - 1) * 2} Spieltage · ${Math.max(0, cfg.teamCount - humanCount)} CPU)</small>
          </div>
          <div class="sl-wiz-chip-row">
            ${teamOptions.map((n) => `
              <button
                type="button"
                class="sl-wiz-chip ${cfg.teamCount === n ? 'is-active' : ''}"
                data-action="wizard-set-config"
                data-key="teamCount"
                data-value="${n}"
                ${isHost ? '' : 'disabled'}
              >${n}</button>
            `).join('')}
          </div>
        </div>

        <div class="sl-wiz-glass-card sl-wiz-setting-card" data-rb-spotlight>
          <div class="sl-wiz-card-label">LIGEN-TIERS (PYRAMIDE)</div>
          <div class="sl-wiz-chip-row sl-wiz-tier-chips">
            ${[
              { val: 1, title: '1 Tier', desc: 'Nur Super League' },
              { val: 2, title: '2 Tiers', desc: '+ Championship' },
              { val: 3, title: '3 Tiers', desc: 'Volle Pyramide' },
            ].map((tier) => `
              <button
                type="button"
                class="sl-wiz-tier-card ${cfg.tierCount === tier.val ? 'is-active' : ''}"
                data-action="wizard-set-config"
                data-key="tierCount"
                data-value="${tier.val}"
                ${isHost ? '' : 'disabled'}
              >
                <strong>${tier.title}</strong>
                <span>${tier.desc}</span>
              </button>
            `).join('')}
          </div>
        </div>

        <div class="sl-wiz-glass-card sl-wiz-setting-card" data-rb-spotlight>
          <div class="sl-wiz-card-label">JUGENDSPIELER &amp; AKADEMIE-KADERGRÖSSE</div>
          <div class="sl-wiz-setting-value">
            ${renderOdometerCounter(currentYouth, { id: 'wizard-youth-count', decimals: 0, suffix: ' Talente / Saison', size: 'md', tone: 'emerald' })}
          </div>
          <div class="sl-wiz-chip-row sl-wiz-tier-chips">
            ${youthPresets.map((y) => `
              <button
                type="button"
                class="sl-wiz-tier-card ${currentYouth === y.val ? 'is-active' : ''}"
                data-action="wizard-set-config"
                data-key="wonderkidIntakeCount"
                data-value="${y.val}"
                ${isHost ? '' : 'disabled'}
              >
                <strong>${y.label}</strong>
                <span>${y.desc}</span>
              </button>
            `).join('')}
          </div>
          <div class="sl-wiz-setting-inputs" style="margin-top:12px">
            <label>
              <span>Liga-Name</span>
              <input name="name" type="text" value="${esc(league?.name || 'Super League')}" ${isHost ? '' : 'disabled'} data-wizard-setting="name">
            </label>
            <label>
              <span>Saison</span>
              <input name="season" type="text" value="${esc(league?.season || '2026/27')}" ${isHost ? '' : 'disabled'} data-wizard-setting="season">
            </label>
          </div>
        </div>
      </form>

      <footer class="sl-wiz-footer">
        <div class="sl-wiz-footer-meta">
          <span>Modus: <strong>${esc(modeLabel)}</strong> · ${cfg.teamCount} Teams · ${cfg.tierCount} ${cfg.tierCount === 1 ? 'Tier' : 'Tiers'} · ${cfg.startingBudget} Mio. € · ${currentYouth} Jugendspieler</span>
        </div>
        ${isHost ? `
          <button type="button" class="button primary sl-wiz-primary-cta rb-star-border" data-action="wizard-start-career" ${busy ? 'disabled' : ''}>
            ${busy ? 'Starte Online-Karriere…' : (cfg.acquisitionMode === 'bidding' ? 'Bidding War & Karriere starten' : 'Snake Draft & Karriere starten')}
          </button>
        ` : `
          <div class="sl-wiz-wait-note">Synchronisiert — gleich startet der Host die Online-Karriere…</div>
        `}
      </footer>
    </section>
  `;
}

export function renderFullscreenSetupWizard({
  step = 'MODE_SELECT',
  league = null,
  authState = {},
  networkInfo = null,
  tunnelStarting = false,
  pendingTeamId = '',
  editingBranding = false,
  brandingDraft = null,
  busy = false,
  error = '',
} = {}) {
  const isHost = Boolean(
    authState?.isLocalHostClient
    || authState?.account?.role === 'host'
    || !authState?.authenticated,
  );
  const resolvedStep = step === 'MODE_SELECT'
    ? 'MODE_SELECT'
    : (league?.careerPhase === CAREER_PHASES.SETTINGS ? CAREER_PHASES.SETTINGS : CAREER_PHASES.TEAM_SELECT);

  let bodyHtml = '';
  if (resolvedStep === 'MODE_SELECT') {
    bodyHtml = renderModeSelectStep({ isHost, busy, error });
  } else if (resolvedStep === CAREER_PHASES.TEAM_SELECT) {
    bodyHtml = renderLobbyAndTeamSelectStep({
      league,
      authState,
      networkInfo,
      tunnelStarting,
      isHost,
      pendingTeamId,
      editingBranding,
      brandingDraft,
      busy,
      error,
    });
  } else {
    bodyHtml = renderSettingsStep({ league, isHost, busy, error });
  }

  return `
    <div class="sl-fullscreen-wizard" data-wizard-step="${esc(resolvedStep)}" data-testid="fullscreen-setup-wizard">
      <div class="rb-aurora-bg" aria-hidden="true"></div>
      <header class="sl-wiz-chrome">
        <div class="sl-wiz-brand rb-shiny-text">SUPER LEAGUE</div>
        ${renderWizardStepper(resolvedStep)}
        <button type="button" class="button light small sl-wiz-exit-btn" data-action="wizard-back-to-title">Titelbildschirm</button>
      </header>
      <div class="sl-wiz-viewport">
        ${bodyHtml}
      </div>
    </div>
  `;
}
