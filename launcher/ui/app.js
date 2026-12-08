(() => {
  'use strict';

  const POLL_INTERVAL_MS = 5000;

  const STATUS_META = {
    open: { label: 'LOBBY OFFEN', cls: 'is-open', dotCls: '' },
    ready: { label: 'BEIDE BEREIT', cls: 'is-ready', dotCls: 'is-ready' },
    live: { label: 'LIVE · SPIEL LÄUFT', cls: 'is-live', dotCls: 'is-live' },
    result_pending: { label: 'ERGEBNIS OFFEN', cls: 'is-pending', dotCls: 'is-pending' },
    disputed: { label: 'STRITTIG', cls: 'is-disputed', dotCls: 'is-live' },
    completed: { label: 'ABGESCHLOSSEN', cls: 'is-completed', dotCls: 'is-completed' },
  };

  let launcherToken = '';
  let pollTimerId = null;
  let refreshInFlight = false;

  const state = {
    bootstrapped: false,
    config: {
      exePath: '',
      exeName: '',
      exeValid: false,
      webappUrl: 'http://127.0.0.1:3000',
      protocolRegistered: false,
      autoOpenParsec: true,
      autoDetectResult: true,
      instantFinalizeResult: true,
      borderlessFullscreen: true,
      overlayHotkey: 'F9',
    },
    deepLink: null,
    status: {
      webappConnected: false,
      webappUrl: 'http://127.0.0.1:3000',
      activeLobby: null,
      lobbies: [],
      lastLaunchAt: null,
      lastSquadPackPath: null,
      serverError: null,
      autoDetect: null,
      overlay: {
        running: false,
        hotkey: 'F9',
      },
    },
    selectedLobbyId: '',
    userPickedLobby: false,
    lastServerActiveLobbyKey: '',
    resultSide: 'home',
    resultSideUserChosen: false,
    resultLobbySyncedId: '',
    resultInputsDirty: false,
    lastLobbySwitcherSig: '',
    selectedBrandingTeamId: '',
    brandingInputsDirty: false,
    pendingBrandingCrest: null,
    lastBrandingTeamsSig: '',
  };

  const els = {
    connPill: document.getElementById('conn-pill'),
    connText: document.getElementById('conn-text'),
    overlayPill: document.getElementById('overlay-pill'),
    overlayPillText: document.getElementById('overlay-pill-text'),
    btnToggleOverlay: document.getElementById('btn-toggle-overlay'),
    protocolPill: document.getElementById('protocol-pill'),
    protocolText: document.getElementById('protocol-text'),
    btnRegisterProtocol: document.getElementById('btn-register-protocol'),
    btnRefresh: document.getElementById('btn-refresh'),

    heroExePrompt: document.getElementById('hero-exe-prompt'),
    btnHeroPickExe: document.getElementById('btn-hero-pick-exe'),
    lobbySwitcherWrap: document.getElementById('lobby-switcher-wrap'),
    lobbySwitcher: document.getElementById('lobby-switcher'),

    heroActiveMatch: document.getElementById('hero-active-match'),
    heroStatusPill: document.getElementById('hero-status-pill'),
    heroStatusText: document.getElementById('hero-status-text'),
    heroRoundTag: document.getElementById('hero-round-tag'),
    heroDeeplinkTag: document.getElementById('hero-deeplink-tag'),
    heroRoomCode: document.getElementById('hero-room-code'),
    heroRoomCodeValue: document.getElementById('hero-room-code-value'),
    heroHomeTeam: document.getElementById('hero-home-team'),
    heroHomeManager: document.getElementById('hero-home-manager'),
    heroHomeReady: document.getElementById('hero-home-ready'),
    heroAwayTeam: document.getElementById('hero-away-team'),
    heroAwayManager: document.getElementById('hero-away-manager'),
    heroAwayReady: document.getElementById('hero-away-ready'),
    heroVsBadge: document.getElementById('hero-vs-badge'),
    heroFinalScore: document.getElementById('hero-final-score'),
    heroHostText: document.getElementById('hero-host-text'),
    heroSquadChip: document.getElementById('hero-squad-chip'),
    heroSquadText: document.getElementById('hero-squad-text'),
    heroParsecChip: document.getElementById('hero-parsec-chip'),
    heroParsecText: document.getElementById('hero-parsec-text'),
    btnLaunchMatch: document.getElementById('btn-launch-match'),
    btnLaunchLabel: document.getElementById('btn-launch-label'),
    heroLaunchHint: document.getElementById('hero-launch-hint'),
    heroLastLaunch: document.getElementById('hero-last-launch'),

    heroEmptyMatch: document.getElementById('hero-empty-match'),
    heroEmptyTitle: document.getElementById('hero-empty-title'),
    heroEmptyDesc: document.getElementById('hero-empty-desc'),
    btnLaunchDirect: document.getElementById('btn-launch-direct'),
    linkOpenWebapp: document.getElementById('link-open-webapp'),
    heroEmptyLastLaunch: document.getElementById('hero-empty-last-launch'),

    lowerGrid: document.getElementById('lower-grid'),
    exeStatusPill: document.getElementById('exe-status-pill'),
    exeDot: document.getElementById('exe-dot'),
    exeName: document.getElementById('exe-name'),
    exePath: document.getElementById('exe-path'),
    btnPickExe: document.getElementById('btn-pick-exe'),
    toggleParsec: document.getElementById('toggle-parsec'),
    toggleAutoOcr: document.getElementById('toggle-auto-ocr'),
    toggleInstantFinalize: document.getElementById('toggle-instant-finalize'),
    toggleBorderless: document.getElementById('toggle-borderless'),
    btnApplyBorderless: document.getElementById('btn-apply-borderless'),
    overlayControlBar: document.getElementById('overlay-control-bar'),
    overlayCardTitle: document.getElementById('overlay-card-title'),
    overlayCardStatus: document.getElementById('overlay-card-status'),
    btnOverlayAction: document.getElementById('btn-overlay-action'),
    btnOverlayActionLabel: document.getElementById('btn-overlay-action-label'),
    configForm: document.getElementById('config-form'),
    inputExePath: document.getElementById('input-exe-path'),
    inputWebappUrl: document.getElementById('input-webapp-url'),
    btnSaveConfig: document.getElementById('btn-save-config'),

    resultCard: document.getElementById('result-card'),
    btnSideHome: document.getElementById('btn-side-home'),
    btnSideAway: document.getElementById('btn-side-away'),
    resultProposalBanner: document.getElementById('result-proposal-banner'),
    ocrAutoBar: document.getElementById('ocr-auto-bar'),
    ocrDot: document.getElementById('ocr-dot'),
    ocrStatusText: document.getElementById('ocr-status-text'),
    ocrDiagSub: document.getElementById('ocr-diag-sub'),
    btnScanOcr: document.getElementById('btn-scan-ocr'),
    resultForm: document.getElementById('result-form'),
    resultHomeName: document.getElementById('result-home-name'),
    resultAwayName: document.getElementById('result-away-name'),
    inputHomeScore: document.getElementById('input-home-score'),
    inputAwayScore: document.getElementById('input-away-score'),
    inputScorersNote: document.getElementById('input-scorers-note'),
    btnSubmitResult: document.getElementById('btn-submit-result'),
    btnSubmitResultLabel: document.getElementById('btn-submit-result-label'),

    onlineTunnelPill: document.getElementById('online-tunnel-pill'),
    onlineHostBox: document.getElementById('online-host-box'),
    onlineHostTitle: document.getElementById('online-host-title'),
    onlineHostSub: document.getElementById('online-host-sub'),
    btnToggleTunnel: document.getElementById('btn-toggle-tunnel'),
    btnToggleTunnelLabel: document.getElementById('btn-toggle-tunnel-label'),
    btnSyncFifaDb: document.getElementById('btn-sync-fifa-db'),
    onlinePublicLinkBar: document.getElementById('online-public-link-bar'),
    onlinePublicUrl: document.getElementById('online-public-url'),
    btnCopyJoinLink: document.getElementById('btn-copy-join-link'),
    btnCopyInviteMsg: document.getElementById('btn-copy-invite-msg'),
    onlineConnectForm: document.getElementById('online-connect-form'),
    inputQuickServerUrl: document.getElementById('input-quick-server-url'),
    btnQuickConnect: document.getElementById('btn-quick-connect'),

    launcherBrandingForm: document.getElementById('launcher-branding-form'),
    brandingSyncNote: document.getElementById('branding-sync-note'),
    brandingLogoImg: document.getElementById('branding-logo-img'),
    brandingLogoFallback: document.getElementById('branding-logo-fallback'),
    selectBrandingTeam: document.getElementById('select-branding-team'),
    inputBrandingLogoFile: document.getElementById('input-branding-logo-file'),
    btnPickBrandingLogo: document.getElementById('btn-pick-branding-logo'),
    btnClearBrandingLogo: document.getElementById('btn-clear-branding-logo'),
    inputBrandingName: document.getElementById('input-branding-name'),
    inputBrandingCode: document.getElementById('input-branding-code'),
    inputBrandingPrimary: document.getElementById('input-branding-primary'),
    inputBrandingSecondary: document.getElementById('input-branding-secondary'),
    btnSaveBranding: document.getElementById('btn-save-branding'),

    toastContainer: document.getElementById('toast-container'),
  };

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[ch]));
  }

  function safeHttpUrl(rawUrl) {
    const str = String(rawUrl || '').trim();
    if (!str) return 'http://127.0.0.1:3000';
    try {
      const parsed = new URL(str);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.toString();
      }
    } catch {
      // ignore invalid URL
    }
    return 'http://127.0.0.1:3000';
  }

  function fileBaseName(filePath) {
    const raw = String(filePath || '').trim();
    if (!raw) return '';
    const parts = raw.split(/[\\/]/);
    return parts[parts.length - 1] || raw;
  }

  function formatTime(isoValue) {
    if (!isoValue) return '';
    const d = new Date(isoValue);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  }

  function showToast(message, tone = 'info', durationMs = 4200) {
    if (!els.toastContainer || !message) return;
    const toast = document.createElement('div');
    toast.className = `toast is-${tone}`;
    toast.setAttribute('role', 'status');

    const dot = document.createElement('span');
    dot.className = 'toast-dot';
    dot.setAttribute('aria-hidden', 'true');

    const msg = document.createElement('span');
    msg.className = 'toast-msg';
    msg.textContent = String(message);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'toast-close';
    closeBtn.setAttribute('aria-label', 'Hinweis schließen');
    closeBtn.textContent = '×';

    const dismiss = () => {
      if (toast.classList.contains('is-leaving')) return;
      toast.classList.add('is-leaving');
      window.setTimeout(() => toast.remove(), 190);
    };

    closeBtn.addEventListener('click', dismiss);
    toast.append(dot, msg, closeBtn);
    els.toastContainer.appendChild(toast);

    while (els.toastContainer.children.length > 4) {
      els.toastContainer.firstElementChild.remove();
    }

    if (durationMs > 0) {
      window.setTimeout(dismiss, durationMs);
    }
  }

  function setButtonLoading(button, loading) {
    if (!button) return;
    button.classList.toggle('is-loading', Boolean(loading));
    button.disabled = Boolean(loading);
    button.setAttribute('aria-busy', loading ? 'true' : 'false');
  }

  async function apiGet(path) {
    const res = await fetch(path, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
    if (!res.ok && data.ok !== false) {
      return { ok: false, error: data.error || `Anfrage fehlgeschlagen (${res.status})` };
    }
    return data;
  }

  async function apiPost(path, body) {
    const headers = {
      Accept: 'application/json',
      'X-Launcher-Token': launcherToken,
    };
    const options = {
      method: 'POST',
      headers,
      cache: 'no-store',
    };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }
    const res = await fetch(path, options);
    const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
    if (!res.ok && data.ok !== false) {
      return { ok: false, error: data.error || `Anfrage fehlgeschlagen (${res.status})` };
    }
    return data;
  }

  function normalizeLobbies() {
    const list = Array.isArray(state.status.lobbies) ? state.status.lobbies.filter(Boolean) : [];
    if (!list.length && state.status.activeLobby) {
      return [state.status.activeLobby];
    }
    return list;
  }

  function getLobbyKey(lobby) {
    if (!lobby) return '';
    return String(lobby.id || lobby.code || '');
  }

  function resolveActiveLobby() {
    const lobbies = normalizeLobbies();
    if (!lobbies.length) {
      state.selectedLobbyId = '';
      return null;
    }

    if (state.userPickedLobby && state.selectedLobbyId) {
      const picked = lobbies.find((l) => getLobbyKey(l) === state.selectedLobbyId);
      if (picked) return picked;
      state.userPickedLobby = false;
    }

    if (state.deepLink?.code) {
      const targetCode = String(state.deepLink.code).toUpperCase();
      const byDeepLink = lobbies.find((l) => String(l.code || '').toUpperCase() === targetCode);
      if (byDeepLink) {
        state.selectedLobbyId = getLobbyKey(byDeepLink);
        return byDeepLink;
      }
    }

    if (state.status.activeLobby) {
      const activeKey = getLobbyKey(state.status.activeLobby);
      const match = lobbies.find((l) => getLobbyKey(l) === activeKey) || state.status.activeLobby;
      state.selectedLobbyId = getLobbyKey(match);
      return match;
    }

    const openFirst = lobbies.find((l) => l.status !== 'completed') || lobbies[0];
    state.selectedLobbyId = getLobbyKey(openFirst);
    return openFirst;
  }

  function determineDefaultResultSide(lobby) {
    if (!lobby) return 'home';
    const proposal = lobby.resultProposal;
    if (proposal && lobby.status === 'result_pending') {
      if (proposal.confirmedBy?.home && !proposal.confirmedBy?.away) return 'away';
      if (proposal.confirmedBy?.away && !proposal.confirmedBy?.home) return 'home';
    }
    if (state.deepLink?.role === 'host') {
      return lobby.hostSide === 'away' ? 'away' : 'home';
    }
    if (state.deepLink?.role === 'guest') {
      return lobby.hostSide === 'away' ? 'home' : 'away';
    }
    return lobby.hostSide === 'away' ? 'away' : 'home';
  }

  function applyConfig(nextConfig, { syncAdvancedInputs = false } = {}) {
    if (!nextConfig || typeof nextConfig !== 'object') return;
    state.config = {
      ...state.config,
      ...nextConfig,
    };
    if (syncAdvancedInputs) {
      if (els.inputExePath) els.inputExePath.value = state.config.exePath || '';
      if (els.inputWebappUrl) els.inputWebappUrl.value = state.config.webappUrl || 'http://127.0.0.1:3000';
      if (els.inputQuickServerUrl && document.activeElement !== els.inputQuickServerUrl) {
        els.inputQuickServerUrl.value = state.config.webappUrl || 'http://127.0.0.1:3000';
      }
    }
  }

  function applyStatus(nextStatus) {
    if (!nextStatus || typeof nextStatus !== 'object') return;
    const nextServerActiveKey = getLobbyKey(nextStatus.activeLobby);
    if (nextServerActiveKey && state.lastServerActiveLobbyKey && nextServerActiveKey !== state.lastServerActiveLobbyKey) {
      // Server switched active lobby (e.g., via incoming superleague:// deep link)
      state.userPickedLobby = false;
      state.selectedLobbyId = nextServerActiveKey;
    }
    state.lastServerActiveLobbyKey = nextServerActiveKey;
    state.status = {
      ...state.status,
      ...nextStatus,
    };
  }

  function renderTopBar() {
    const connected = Boolean(state.status.webappConnected);
    const webappUrl = state.status.webappUrl || state.config.webappUrl || 'http://127.0.0.1:3000';

    els.connPill.classList.remove('is-online', 'is-offline', 'is-loading');
    if (!state.bootstrapped) {
      els.connPill.classList.add('is-loading');
      els.connText.textContent = 'Verbinde…';
      els.connPill.title = 'Verbindung wird hergestellt…';
    } else if (connected) {
      els.connPill.classList.add('is-online');
      els.connText.textContent = 'WebApp verbunden';
      els.connPill.title = `Verbunden mit ${webappUrl}`;
    } else {
      els.connPill.classList.add('is-offline');
      els.connText.textContent = 'Offline';
      els.connPill.title = state.status.serverError
        ? `WebApp nicht erreichbar: ${state.status.serverError}`
        : `WebApp nicht erreichbar (${webappUrl})`;
    }

    const registered = Boolean(state.config.protocolRegistered);
    els.protocolPill.classList.toggle('is-active', registered);
    els.protocolPill.classList.toggle('is-inactive', !registered);
    els.protocolText.textContent = registered ? 'superleague:// aktiv' : 'superleague://';
    els.btnRegisterProtocol.hidden = registered;

    const overlay = state.status.overlay || {};
    const overlayRunning = Boolean(overlay.running);
    const hotkey = overlay.hotkey || state.config.overlayHotkey || 'F9';
    if (els.overlayPill && els.overlayPillText && els.btnToggleOverlay) {
      els.overlayPill.classList.toggle('is-active', overlayRunning);
      els.overlayPill.classList.toggle('is-inactive', !overlayRunning);
      els.overlayPillText.textContent = overlayRunning
        ? `Overlay aktiv (${hotkey})`
        : `In-Game Overlay (${hotkey})`;
      if (!els.btnToggleOverlay.classList.contains('is-loading')) {
        els.btnToggleOverlay.textContent = overlayRunning ? 'Stoppen' : 'Starten';
      }
    }
  }

  function renderLobbySwitcher(lobbies, activeLobby) {
    if (lobbies.length <= 1) {
      els.lobbySwitcherWrap.hidden = true;
      state.lastLobbySwitcherSig = '';
      return;
    }

    els.lobbySwitcherWrap.hidden = false;
    const activeKey = getLobbyKey(activeLobby);
    const sig = lobbies
      .map((l) => `${getLobbyKey(l)}|${l.code || ''}|${l.status || ''}|${l.homeTeamName || ''}|${l.awayTeamName || ''}|${getLobbyKey(l) === activeKey}`)
      .join(';;');

    if (sig === state.lastLobbySwitcherSig) return;
    state.lastLobbySwitcherSig = sig;

    els.lobbySwitcher.innerHTML = lobbies.map((lobby) => {
      const key = getLobbyKey(lobby);
      const selected = key === activeKey;
      const meta = STATUS_META[lobby.status] || STATUS_META.open;
      const home = lobby.homeTeamName || 'Heim';
      const away = lobby.awayTeamName || 'Gast';
      const code = lobby.code || 'LOBBY';

      return `
        <button
          type="button"
          class="lobby-pill ${selected ? 'is-selected' : ''}"
          role="tab"
          aria-selected="${selected ? 'true' : 'false'}"
          data-lobby-key="${escapeHtml(key)}"
        >
          <span class="lobby-pill-dot ${escapeHtml(meta.dotCls)}" aria-hidden="true"></span>
          <span class="lobby-pill-code">${escapeHtml(code)}</span>
          <span>${escapeHtml(home)} vs ${escapeHtml(away)}</span>
        </button>
      `;
    }).join('');
  }

  function renderLastLaunchLine(targetEl) {
    if (!targetEl) return;
    const parts = [];
    if (state.status.lastLaunchAt) {
      const t = formatTime(state.status.lastLaunchAt);
      if (t) parts.push(`Zuletzt gestartet: ${t}`);
    }
    if (state.status.lastSquadPackPath) {
      parts.push(`Squad-Paket: ${fileBaseName(state.status.lastSquadPackPath)}`);
    }
    if (parts.length) {
      targetEl.textContent = parts.join(' · ');
      targetEl.hidden = false;
    } else {
      targetEl.hidden = true;
    }
  }

  function renderHero(lobbies, activeLobby) {
    const exeValid = Boolean(state.config.exeValid);
    const exeName = state.config.exeName || fileBaseName(state.config.exePath);

    // 1-click setup prompt inside hero whenever no valid EXE is configured
    els.heroExePrompt.hidden = exeValid;

    renderLobbySwitcher(lobbies, activeLobby);

    if (!activeLobby) {
      els.heroActiveMatch.hidden = true;
      els.heroEmptyMatch.hidden = false;

      const connected = Boolean(state.status.webappConnected);
      els.heroEmptyTitle.textContent = connected
        ? 'Keine aktive Online-Lobby'
        : 'WebApp momentan offline';
      els.heroEmptyDesc.textContent = connected
        ? 'Erstelle oder öffne eine Online-Lobby in der WebApp — sie erscheint hier automatisch in Echtzeit.'
        : (state.status.serverError
          ? `Verbindung zur WebApp fehlgeschlagen (${state.status.serverError}). Du kannst das Spiel trotzdem direkt starten.`
          : 'Starte die Super League WebApp oder prüfe die WebApp-URL in den Einstellungen.');

      if (!els.btnLaunchDirect.classList.contains('is-loading')) {
        els.btnLaunchDirect.disabled = !exeValid;
        els.btnLaunchDirect.title = exeValid
          ? `${exeName || 'Spiel'} direkt starten`
          : 'Bitte zuerst eine Spiel-EXE wählen';
      }

      els.linkOpenWebapp.href = safeHttpUrl(state.status.webappUrl || state.config.webappUrl);
      renderLastLaunchLine(els.heroEmptyLastLaunch);
      return;
    }

    els.heroEmptyMatch.hidden = true;
    els.heroActiveMatch.hidden = false;

    const meta = STATUS_META[activeLobby.status] || STATUS_META.open;
    els.heroStatusPill.className = `match-status-pill ${meta.cls}`;
    els.heroStatusText.textContent = meta.label;

    if (activeLobby.round !== null && activeLobby.round !== undefined && activeLobby.round !== '') {
      els.heroRoundTag.textContent = `SPIELTAG ${activeLobby.round}`;
      els.heroRoundTag.hidden = false;
    } else {
      els.heroRoundTag.hidden = true;
    }

    const matchesDeepLink = Boolean(
      state.deepLink?.code
      && activeLobby.code
      && String(state.deepLink.code).toUpperCase() === String(activeLobby.code).toUpperCase(),
    );
    els.heroDeeplinkTag.hidden = !matchesDeepLink;

    const codeText = activeLobby.code || 'SL-LOBBY';
    els.heroRoomCodeValue.textContent = codeText;
    els.heroRoomCode.dataset.code = codeText;

    const homeTeam = activeLobby.homeTeamName || 'Heimteam';
    const awayTeam = activeLobby.awayTeamName || 'Gastteam';
    const homeManager = activeLobby.homeManagerName || 'Heim-Manager';
    const awayManager = activeLobby.awayManagerName || 'Gast-Manager';

    els.heroHomeTeam.textContent = homeTeam;
    els.heroHomeTeam.title = homeTeam;
    els.heroHomeManager.textContent = homeManager;
    els.heroHomeReady.classList.toggle('is-ready', Boolean(activeLobby.ready?.home));

    els.heroAwayTeam.textContent = awayTeam;
    els.heroAwayTeam.title = awayTeam;
    els.heroAwayManager.textContent = awayManager;
    els.heroAwayReady.classList.toggle('is-ready', Boolean(activeLobby.ready?.away));

    const isCompleted = activeLobby.status === 'completed' && activeLobby.finalScore;
    els.heroVsBadge.hidden = Boolean(isCompleted);
    els.heroFinalScore.hidden = !isCompleted;
    if (isCompleted) {
      els.heroFinalScore.textContent = `${activeLobby.finalScore.home} : ${activeLobby.finalScore.away}`;
    }

    const hostName = activeLobby.hostSide === 'away'
      ? `${awayManager} (Gast)`
      : `${homeManager} (Heim)`;
    els.heroHostText.textContent = `Host-PC: ${hostName}`;

    const hasSquadPack = Boolean(state.status.lastSquadPackPath);
    els.heroSquadText.textContent = hasSquadPack ? 'Squad-Paket exportiert' : 'Squad-Sync bereit';

    const hasParsecLink = Boolean(activeLobby.parsecLink);
    const willOpenParsec = hasParsecLink && Boolean(state.config.autoOpenParsec);
    els.heroParsecChip.classList.toggle('is-emerald', willOpenParsec);
    els.heroParsecChip.classList.toggle('is-muted', !hasParsecLink);
    if (willOpenParsec) {
      els.heroParsecText.textContent = 'Parsec öffnet automatisch';
    } else if (hasParsecLink) {
      els.heroParsecText.textContent = 'Parsec-Link hinterlegt';
    } else {
      els.heroParsecText.textContent = 'Kein Parsec-Link';
    }

    if (!els.btnLaunchMatch.classList.contains('is-loading')) {
      els.btnLaunchMatch.disabled = !exeValid;
      els.btnLaunchLabel.textContent = activeLobby.status === 'live' ? 'MATCH STARTEN' : 'MATCH STARTEN';
      els.btnLaunchMatch.title = exeValid
        ? 'Spiel starten & Squad-Paket exportieren'
        : 'Zuerst oben eine Spiel-EXE wählen';
    }

    if (!exeValid) {
      els.heroLaunchHint.textContent = 'Wähle zuerst oben deine Spiel-EXE — danach startet das Match mit 1 Klick.';
    } else {
      const steps = [`Startet ${exeName || 'Spiel-EXE'}`, 'exportiert Squad-Paket'];
      if (willOpenParsec) steps.push('öffnet Parsec');
      els.heroLaunchHint.textContent = `${steps.join(' · ')} — 1 Klick.`;
    }

    renderLastLaunchLine(els.heroLastLaunch);
  }

  function renderExeCard() {
    const valid = Boolean(state.config.exeValid);
    const exeName = state.config.exeName || fileBaseName(state.config.exePath);
    const exePath = state.config.exePath || '';

    els.exeStatusPill.textContent = valid ? 'Bereit' : 'Noch nicht gewählt';
    els.exeStatusPill.classList.toggle('is-ready', valid);
    els.exeStatusPill.classList.toggle('is-warn', !valid);

    els.exeDot.classList.toggle('is-valid', valid);
    els.exeName.textContent = valid ? (exeName || 'Spiel-EXE bereit') : 'Noch keine Spiel-EXE';
    els.exePath.textContent = exePath || 'Klicke auf „EXE wählen…“, um deine Spiel-EXE einmalig festzulegen.';
    els.exePath.title = exePath;

    if (els.toggleParsec) {
      els.toggleParsec.checked = Boolean(state.config.autoOpenParsec);
    }
    if (els.toggleAutoOcr) {
      els.toggleAutoOcr.checked = state.config.autoDetectResult !== false;
    }
    if (els.toggleInstantFinalize) {
      els.toggleInstantFinalize.checked = state.config.instantFinalizeResult !== false;
    }
    if (els.toggleBorderless) {
      els.toggleBorderless.checked = state.config.borderlessFullscreen !== false;
    }

    const overlay = state.status.overlay || {};
    const overlayRunning = Boolean(overlay.running);
    const hotkey = overlay.hotkey || state.config.overlayHotkey || 'F9';
    if (els.overlayControlBar) {
      els.overlayControlBar.classList.toggle('is-running', overlayRunning);
    }
    if (els.overlayCardTitle) {
      els.overlayCardTitle.textContent = `In-Game Overlay (${hotkey})`;
    }
    if (els.overlayCardStatus) {
      els.overlayCardStatus.textContent = overlayRunning
        ? `Aktiv · drücke ${hotkey} in FIFA 16 zum Ein-/Ausblenden der Super League WebApp`
        : `Aus · startet rahmenlose Super League WebApp direkt über FIFA 16 (${hotkey})`;
    }
    if (els.btnOverlayActionLabel && !els.btnOverlayAction?.classList.contains('is-loading')) {
      els.btnOverlayActionLabel.textContent = overlayRunning ? 'Overlay stoppen' : 'Overlay starten';
    }
  }

  function renderResultCard(activeLobby) {
    const showResult = Boolean(activeLobby && activeLobby.status !== 'completed');
    els.resultCard.hidden = !showResult;
    els.lowerGrid.classList.toggle('is-single', !showResult);

    if (!showResult) {
      state.resultLobbySyncedId = '';
      return;
    }

    const lobbyKey = getLobbyKey(activeLobby);
    const homeName = activeLobby.homeTeamName || 'Heim';
    const awayName = activeLobby.awayTeamName || 'Gast';
    els.resultHomeName.textContent = homeName;
    els.resultHomeName.title = homeName;
    els.resultAwayName.textContent = awayName;
    els.resultAwayName.title = awayName;

    // Reset side & inputs only when switching to a different lobby
    if (state.resultLobbySyncedId !== lobbyKey) {
      state.resultLobbySyncedId = lobbyKey;
      state.resultSideUserChosen = false;
      state.resultInputsDirty = false;
      state.resultSide = determineDefaultResultSide(activeLobby);

      const prop = activeLobby.resultProposal;
      els.inputHomeScore.value = prop && Number.isInteger(prop.homeScore) ? String(prop.homeScore) : '';
      els.inputAwayScore.value = prop && Number.isInteger(prop.awayScore) ? String(prop.awayScore) : '';
      els.inputScorersNote.value = prop?.scorersNote || '';
    } else if (!state.resultSideUserChosen) {
      state.resultSide = determineDefaultResultSide(activeLobby);
    }

    // If user hasn't edited yet and a new proposal arrives on poll, prefill softly
    const proposal = activeLobby.resultProposal;
    if (proposal && !state.resultInputsDirty && els.inputHomeScore.value === '' && els.inputAwayScore.value === '') {
      if (Number.isInteger(proposal.homeScore)) els.inputHomeScore.value = String(proposal.homeScore);
      if (Number.isInteger(proposal.awayScore)) els.inputAwayScore.value = String(proposal.awayScore);
      if (proposal.scorersNote && !els.inputScorersNote.value) {
        els.inputScorersNote.value = proposal.scorersNote;
      }
    }

    els.btnSideHome.classList.toggle('is-active', state.resultSide === 'home');
    els.btnSideAway.classList.toggle('is-active', state.resultSide === 'away');
    els.btnSideHome.textContent = `Heim`;
    els.btnSideAway.textContent = `Gast`;

    if (proposal) {
      const isDisputed = activeLobby.status === 'disputed';
      els.resultProposalBanner.classList.toggle('is-disputed', isDisputed);
      const submitter = proposal.submittedByName ? ` (${proposal.submittedByName})` : '';
      const suffix = isDisputed
        ? (activeLobby.disputeNote ? ` · ${activeLobby.disputeNote}` : ' · Strittig')
        : ' — gleicher Stand bestätigt automatisch.';
      els.resultProposalBanner.textContent = `Vorschlag: ${proposal.homeScore} : ${proposal.awayScore}${submitter}${suffix}`;
      els.resultProposalBanner.hidden = false;
    } else {
      els.resultProposalBanner.hidden = true;
    }

    if (els.btnSubmitResultLabel && !els.btnSubmitResult.classList.contains('is-loading')) {
      els.btnSubmitResultLabel.textContent = state.config.instantFinalizeResult !== false
        ? 'Endstand sofort in Tabelle speichern'
        : 'Endstand an WebApp senden';
    }

    if (els.ocrStatusText && els.ocrDot) {
      const auto = state.status.autoDetect || {};
      const enabled = state.config.autoDetectResult !== false;
      const isSubmittedForLobby = Boolean(auto.lastSubmitted && auto.lastSubmitted.lobbyId === activeLobby.id);
      const isBlocked = Boolean(auto.fullscreenBlocked);
      const waitingForFifa = auto.fifaWindowDetected === false;

      els.ocrDot.classList.remove('is-watching', 'is-done', 'is-warn', 'is-blocked');
      if (els.ocrAutoBar) {
        els.ocrAutoBar.classList.toggle('is-blocked', isBlocked);
      }

      if (isSubmittedForLobby) {
        els.ocrDot.classList.add('is-done');
        els.ocrStatusText.textContent = auto.lastSubmitted.finalized
          ? `Automatisch in Tabelle gespeichert: ${auto.lastSubmitted.homeScore} : ${auto.lastSubmitted.awayScore}`
          : `Automatisch gesendet: ${auto.lastSubmitted.homeScore} : ${auto.lastSubmitted.awayScore}`;
      } else if (isBlocked) {
        els.ocrDot.classList.add('is-blocked');
        els.ocrStatusText.textContent = 'DirectX Exklusiv-Vollbild blockiert OCR — bitte Borderless Vollbild anwenden';
      } else if (enabled && auto.watching && waitingForFifa) {
        els.ocrDot.classList.add('is-warn');
        els.ocrStatusText.textContent = 'Warte auf FIFA 16-Fenster (Spiel starten oder nicht minimieren)…';
      } else if (enabled && auto.watching) {
        els.ocrDot.classList.add('is-watching');
        els.ocrStatusText.textContent = auto.fifaWindowDetected
          ? 'FIFA 16 erkannt · wartet auf Spielende (Vollzeit / Full Time)…'
          : 'Auto-Erkennung aktiv · wartet auf FIFA 16-Spielende…';
      } else if (enabled) {
        els.ocrStatusText.textContent = 'Auto-Erkennung bereit · startet automatisch mit dem Match';
      } else {
        els.ocrStatusText.textContent = 'Auto-Erkennung pausiert · manueller Scan jederzeit möglich';
      }

      if (els.ocrDiagSub) {
        const diagParts = [];
        if (auto.lastScanAt) {
          const t = formatTime(auto.lastScanAt);
          if (t) diagParts.push(`Letzter Scan: ${t}`);
        }
        if (auto.lastReason) {
          diagParts.push(auto.lastReason);
        } else if (auto.lastError) {
          diagParts.push(auto.lastError);
        }
        if (diagParts.length && !isSubmittedForLobby) {
          els.ocrDiagSub.textContent = diagParts.join(' · ');
          els.ocrDiagSub.hidden = false;
        } else {
          els.ocrDiagSub.textContent = '';
          els.ocrDiagSub.hidden = true;
        }
      }
    }
  }

  function getSortedLeagueTeams() {
    const rawTeams = Array.isArray(state.status.leagueSummary?.teams)
      ? state.status.leagueSummary.teams
      : [];
    return [...rawTeams].sort((a, b) => {
      const ah = a.managerType === 'human' ? 0 : 1;
      const bh = b.managerType === 'human' ? 0 : 1;
      if (ah !== bh) return ah - bh;
      return String(a.name || '').localeCompare(String(b.name || ''));
    });
  }

  function syncBrandingInputsForTeam(team) {
    if (!team) return;
    if (els.inputBrandingName) els.inputBrandingName.value = team.name || '';
    if (els.inputBrandingCode) {
      const fallbackCode = String(team.shortName || team.name || 'FC').replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase();
      els.inputBrandingCode.value = fallbackCode;
    }
    if (els.inputBrandingPrimary) {
      els.inputBrandingPrimary.value = /^#[0-9a-fA-F]{6}$/.test(team.primaryColor || '') ? team.primaryColor : '#2563EB';
    }
    if (els.inputBrandingSecondary) {
      els.inputBrandingSecondary.value = /^#[0-9a-fA-F]{6}$/.test(team.secondaryColor || '') ? team.secondaryColor : '#0B1733';
    }
  }

  function renderBrandingPreview(team) {
    if (!els.brandingLogoImg || !els.brandingLogoFallback) return;
    const effectiveCrest = state.pendingBrandingCrest === null
      ? (team?.customCrestUrl || '')
      : state.pendingBrandingCrest;
    const monogram = String(
      (els.inputBrandingCode?.value || team?.shortName || team?.name || 'FC').replace(/[^A-Za-z0-9]/g, '').slice(0, 3),
    ).toUpperCase() || 'FC';

    if (effectiveCrest) {
      els.brandingLogoImg.src = effectiveCrest;
      els.brandingLogoImg.hidden = false;
      els.brandingLogoFallback.hidden = true;
    } else {
      els.brandingLogoImg.removeAttribute('src');
      els.brandingLogoImg.hidden = true;
      els.brandingLogoFallback.textContent = monogram;
      els.brandingLogoFallback.hidden = false;
    }
    if (els.btnClearBrandingLogo) {
      els.btnClearBrandingLogo.hidden = !(effectiveCrest || team?.customCrestUrl);
    }
  }

  function renderOnlineHubCard() {
    const net = state.status.networkInfo || null;
    const tunnel = net?.tunnel || null;
    const isOnline = Boolean(tunnel?.status === 'online' && tunnel?.publicUrl);
    const connected = Boolean(state.status.webappConnected);
    const isLocalHost = net ? net.isLocalHostClient !== false : true;

    if (els.onlineTunnelPill) {
      els.onlineTunnelPill.className = `badge-pill ${isOnline ? 'is-ok' : 'is-warn'}`;
      els.onlineTunnelPill.textContent = isOnline
        ? 'INTERNET-LOBBY LIVE'
        : (connected ? 'Privat (Lokal)' : 'Offline');
    }
    if (els.onlineHostBox) {
      els.onlineHostBox.classList.toggle('is-live', isOnline);
    }
    if (els.onlineHostTitle && els.onlineHostSub) {
      if (isOnline) {
        els.onlineHostTitle.textContent = 'Öffentliche Online-Lobby aktiv';
        els.onlineHostSub.textContent = 'Teile den Link mit Freunden in anderen WLAN-Netzwerken — Beitritt ohne VPN & ohne Port-Freigabe.';
      } else {
        els.onlineHostTitle.textContent = 'Internet-Lobby hosten (wie Minecraft)';
        els.onlineHostSub.textContent = isLocalHost
          ? 'Öffnet einen echten HTTPS-Link für Freunde in anderen WLAN-Netzwerken — ohne VPN und ohne Port-Freigabe.'
          : 'Verbunden mit einer Online-Lobby als Mitspieler.';
      }
    }
    if (els.btnToggleTunnel && els.btnToggleTunnelLabel && !els.btnToggleTunnel.classList.contains('is-loading')) {
      els.btnToggleTunnel.disabled = !connected || !isLocalHost;
      els.btnToggleTunnelLabel.textContent = isOnline ? 'Hosting stoppen' : 'Online-Lobby hosten';
    }
    if (els.btnSyncFifaDb && !els.btnSyncFifaDb.classList.contains('is-loading')) {
      els.btnSyncFifaDb.disabled = !connected;
    }
    if (els.onlinePublicLinkBar && els.onlinePublicUrl) {
      const joinUrl = tunnel?.publicJoinUrl || tunnel?.publicUrl || '';
      els.onlinePublicLinkBar.hidden = !isOnline || !joinUrl;
      if (isOnline && joinUrl) {
        els.onlinePublicUrl.textContent = joinUrl;
      }
    }
    if (els.inputQuickServerUrl && document.activeElement !== els.inputQuickServerUrl) {
      els.inputQuickServerUrl.value = state.config.webappUrl || 'http://127.0.0.1:3000';
    }

    // Branding Club Selector
    const teams = getSortedLeagueTeams();
    if (els.selectBrandingTeam) {
      const sig = teams.map((t) => `${t.id}|${t.name}|${t.managerType}|${t.managerName}`).join(';;');
      if (sig !== state.lastBrandingTeamsSig) {
        state.lastBrandingTeamsSig = sig;
        if (!teams.length) {
          els.selectBrandingTeam.innerHTML = '<option value="">Keine aktive Liga verbunden</option>';
          state.selectedBrandingTeamId = '';
        } else {
          if (!teams.some((t) => t.id === state.selectedBrandingTeamId)) {
            state.selectedBrandingTeamId = teams[0].id;
            state.brandingInputsDirty = false;
            state.pendingBrandingCrest = null;
          }
          els.selectBrandingTeam.innerHTML = teams.map((t) => `
            <option value="${escapeHtml(t.id)}" ${t.id === state.selectedBrandingTeamId ? 'selected' : ''}>
              ${escapeHtml(t.name)}${t.managerType === 'human' ? ` · [${escapeHtml(t.managerName || 'Manager')}]` : ' (CPU)'}
            </option>
          `).join('');
        }
      }
    }

    const activeTeam = teams.find((t) => t.id === state.selectedBrandingTeamId) || teams[0] || null;
    if (activeTeam && !state.brandingInputsDirty) {
      syncBrandingInputsForTeam(activeTeam);
    }
    renderBrandingPreview(activeTeam);

    const canSaveBranding = Boolean(connected && activeTeam);
    if (els.btnSaveBranding && !els.btnSaveBranding.classList.contains('is-loading')) {
      els.btnSaveBranding.disabled = !canSaveBranding;
    }
    if (els.btnPickBrandingLogo) {
      els.btnPickBrandingLogo.disabled = !canSaveBranding;
    }
    if (els.brandingSyncNote) {
      els.brandingSyncNote.textContent = connected
        ? (state.status.leagueSummary?.hasLeague
          ? `${state.status.leagueSummary.leagueName || 'Super League'} · sofort live synchron`
          : 'Erstelle zuerst eine Liga im Browser')
        : 'Offline — zuerst mit Online-Server verbinden';
    }
  }

  function renderAll() {
    const lobbies = normalizeLobbies();
    const activeLobby = resolveActiveLobby();
    renderTopBar();
    renderHero(lobbies, activeLobby);
    renderExeCard();
    renderResultCard(activeLobby);
    renderOnlineHubCard();
  }

  async function bootstrap() {
    try {
      const data = await apiGet('/api/bootstrap');
      if (!data || !data.ok) {
        state.bootstrapped = true;
        renderAll();
        showToast(data?.error || 'Launcher konnte nicht geladen werden.', 'error');
        return;
      }

      if (typeof data.token === 'string') {
        launcherToken = data.token;
      }
      applyConfig(data.config, { syncAdvancedInputs: true });
      state.deepLink = data.deepLink || null;
      applyStatus(data.status);
      state.bootstrapped = true;
      renderAll();

      if (state.deepLink?.code) {
        showToast(`Online-Lobby ${state.deepLink.code} über Browser-Link geladen.`, 'accent');
      }
    } catch (err) {
      state.bootstrapped = true;
      renderAll();
      showToast(`Verbindungsfehler zum Launcher-Server: ${err?.message || 'Unbekannt'}`, 'error');
    }
  }

  async function refreshStatus({ manual = false } = {}) {
    if (refreshInFlight || !launcherToken) return;
    refreshInFlight = true;
    if (manual) {
      els.btnRefresh.classList.add('is-spinning');
      els.btnRefresh.disabled = true;
    }

    try {
      const data = await apiPost('/api/refresh');
      if (data && data.ok) {
        if (data.status) applyStatus(data.status);
        if (data.config) applyConfig(data.config);
        if (data.deepLink !== undefined) state.deepLink = data.deepLink;
        renderAll();
        if (manual) {
          showToast(
            state.status.webappConnected
              ? 'Status aktualisiert.'
              : 'WebApp derzeit nicht erreichbar.',
            state.status.webappConnected ? 'success' : 'error',
            2600,
          );
        }
      } else if (manual) {
        showToast(data?.error || 'Aktualisierung fehlgeschlagen.', 'error');
      }
    } catch (err) {
      if (manual) {
        showToast(`Aktualisierung fehlgeschlagen: ${err?.message || 'Netzwerkfehler'}`, 'error');
      }
    } finally {
      refreshInFlight = false;
      if (manual) {
        els.btnRefresh.classList.remove('is-spinning');
        els.btnRefresh.disabled = false;
      }
    }
  }

  async function handlePickExe(triggerBtn) {
    setButtonLoading(triggerBtn, true);
    try {
      const data = await apiPost('/api/pick-exe');
      if (!data || !data.ok) {
        showToast(data?.error || 'Datei-Auswahl fehlgeschlagen.', 'error');
        return;
      }
      if (data.cancelled) {
        showToast('Auswahl abgebrochen.', 'info', 2500);
        return;
      }
      applyConfig(data.config, { syncAdvancedInputs: true });
      renderAll();
      const chosenName = state.config.exeName || fileBaseName(state.config.exePath) || 'Spiel-EXE';
      showToast(`Spiel-EXE gespeichert: ${chosenName}`, 'success');
    } catch (err) {
      showToast(`Fehler bei der Datei-Auswahl: ${err?.message || 'Unbekannt'}`, 'error');
    } finally {
      setButtonLoading(triggerBtn, false);
      renderAll();
    }
  }

  async function handleRegisterProtocol() {
    const btn = els.btnRegisterProtocol;
    btn.disabled = true;
    const prevText = btn.textContent;
    btn.textContent = 'Aktiviere…';
    try {
      const data = await apiPost('/api/register-protocol');
      if (!data || !data.ok) {
        showToast(data?.error || 'Protokoll-Aktivierung fehlgeschlagen.', 'error');
        return;
      }
      if (data.config) {
        applyConfig(data.config);
      } else {
        applyConfig({ protocolRegistered: Boolean(data.protocolRegistered ?? true) });
      }
      renderAll();
      showToast('superleague:// Protokoll aktiviert — Browser-Links starten ab jetzt direkt!', 'success');
    } catch (err) {
      showToast(`Aktivierung fehlgeschlagen: ${err?.message || 'Unbekannt'}`, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = prevText;
      renderAll();
    }
  }

  async function handleToggleParsec() {
    const desired = Boolean(els.toggleParsec.checked);
    els.toggleParsec.disabled = true;
    try {
      const data = await apiPost('/api/config', { autoOpenParsec: desired });
      if (!data || !data.ok) {
        els.toggleParsec.checked = !desired;
        showToast(data?.error || 'Einstellung konnte nicht gespeichert werden.', 'error');
        return;
      }
      applyConfig(data.config);
      renderAll();
      showToast(
        desired ? 'Parsec öffnet automatisch beim Match-Start.' : 'Automatischer Parsec-Start deaktiviert.',
        'info',
        2800,
      );
    } catch (err) {
      els.toggleParsec.checked = !desired;
      showToast(`Speichern fehlgeschlagen: ${err?.message || 'Unbekannt'}`, 'error');
    } finally {
      els.toggleParsec.disabled = false;
    }
  }

  async function handleToggleAutoOcr() {
    const desired = Boolean(els.toggleAutoOcr.checked);
    els.toggleAutoOcr.disabled = true;
    try {
      const data = await apiPost('/api/config', { autoDetectResult: desired });
      if (!data || !data.ok) {
        els.toggleAutoOcr.checked = !desired;
        showToast(data?.error || 'Einstellung konnte nicht gespeichert werden.', 'error');
        return;
      }
      applyConfig(data.config);
      renderAll();
      showToast(
        desired
          ? 'Automatische Ergebnis-Erkennung (OCR) aktiviert.'
          : 'Automatische Ergebnis-Erkennung deaktiviert.',
        'info',
        2800,
      );
    } catch (err) {
      els.toggleAutoOcr.checked = !desired;
      showToast(`Speichern fehlgeschlagen: ${err?.message || 'Unbekannt'}`, 'error');
    } finally {
      els.toggleAutoOcr.disabled = false;
    }
  }

  async function handleToggleInstantFinalize() {
    const desired = Boolean(els.toggleInstantFinalize.checked);
    els.toggleInstantFinalize.disabled = true;
    try {
      const data = await apiPost('/api/config', { instantFinalizeResult: desired });
      if (!data || !data.ok) {
        els.toggleInstantFinalize.checked = !desired;
        showToast(data?.error || 'Einstellung konnte nicht gespeichert werden.', 'error');
        return;
      }
      applyConfig(data.config);
      renderAll();
      showToast(
        desired
          ? 'Ergebnisse werden sofort offiziell in die Tabelle gespeichert.'
          : 'Zweistufige Ergebnis-Bestätigung aktiviert.',
        'info',
        2800,
      );
    } catch (err) {
      els.toggleInstantFinalize.checked = !desired;
      showToast(`Speichern fehlgeschlagen: ${err?.message || 'Unbekannt'}`, 'error');
    } finally {
      els.toggleInstantFinalize.disabled = false;
    }
  }

  async function handleToggleBorderless() {
    const desired = Boolean(els.toggleBorderless.checked);
    els.toggleBorderless.disabled = true;
    try {
      const data = await apiPost('/api/config', { borderlessFullscreen: desired });
      if (!data || !data.ok) {
        els.toggleBorderless.checked = !desired;
        showToast(data?.error || 'Einstellung konnte nicht gespeichert werden.', 'error');
        return;
      }
      applyConfig(data.config);
      renderAll();
      showToast(
        desired
          ? 'FIFA 16 Borderless Vollbild wird beim Spielstart automatisch gesetzt.'
          : 'Automatisches Borderless Vollbild deaktiviert.',
        'info',
        2800,
      );
    } catch (err) {
      els.toggleBorderless.checked = !desired;
      showToast(`Speichern fehlgeschlagen: ${err?.message || 'Unbekannt'}`, 'error');
    } finally {
      els.toggleBorderless.disabled = false;
    }
  }

  async function handleApplyBorderless() {
    setButtonLoading(els.btnApplyBorderless, true);
    try {
      const data = await apiPost('/api/fifa16/borderless', { saveConfig: true });
      if (data?.config) applyConfig(data.config);
      renderAll();
      if (!data || !data.ok) {
        showToast(data?.error || 'fifasetup.ini konnte nicht aktualisiert werden.', 'error', 4800);
        return;
      }
      if (data.borderless?.alreadyBorderless) {
        showToast('FIFA 16 ist bereits auf Borderless Vollbild (FULLSCREEN = 0) eingestellt.', 'success', 4000);
      } else {
        showToast('FULLSCREEN = 0 in fifasetup.ini gespeichert (Backup angelegt) — bitte FIFA 16 neu starten.', 'success', 5200);
      }
    } catch (err) {
      showToast(`Borderless-Setup fehlgeschlagen: ${err?.message || 'Unbekannt'}`, 'error');
    } finally {
      setButtonLoading(els.btnApplyBorderless, false);
    }
  }

  async function handleToggleOverlay(triggerBtn) {
    const isRunning = Boolean(state.status.overlay?.running);
    setButtonLoading(triggerBtn, true);
    try {
      const endpoint = isRunning ? '/api/overlay/stop' : '/api/overlay/start';
      const data = await apiPost(endpoint, isRunning ? {} : { hotkey: state.config.overlayHotkey || 'F9' });
      if (!data || !data.ok) {
        showToast(data?.error || 'In-Game Overlay Aktion fehlgeschlagen.', 'error', 4600);
        return;
      }
      if (data.overlay) {
        state.status.overlay = data.overlay;
      }
      renderAll();
      const hotkey = state.status.overlay?.hotkey || state.config.overlayHotkey || 'F9';
      if (isRunning) {
        showToast('In-Game Overlay gestoppt.', 'info', 2800);
      } else {
        showToast(`In-Game Overlay gestartet — drücke ${hotkey} in FIFA 16!`, 'success', 4800);
      }
    } catch (err) {
      showToast(`Overlay-Fehler: ${err?.message || 'Unbekannt'}`, 'error');
    } finally {
      setButtonLoading(triggerBtn, false);
      renderAll();
    }
  }

  async function handleScanOcrNow() {
    const activeLobby = resolveActiveLobby();
    if (!activeLobby || !activeLobby.id) {
      showToast('Keine aktive Lobby ausgewählt.', 'error');
      return;
    }
    setButtonLoading(els.btnScanOcr, true);
    try {
      const managerTeamId = state.resultSide === 'away'
        ? activeLobby.awayTeamId
        : activeLobby.homeTeamId;
      const data = await apiPost('/api/scan-result', {
        lobbyId: activeLobby.id,
        managerTeamId,
        autoSubmit: true,
        requireEndscreen: false,
      });
      if (data?.status) applyStatus(data.status);
      renderAll();
      if (!data || !data.ok) {
        showToast(data?.error || 'Bildschirm-Scan fehlgeschlagen.', 'error');
        return;
      }
      if (!data.detected) {
        showToast(data.reason || 'Kein FIFA-Ergebnis auf dem Bildschirm erkannt.', 'info', 4200);
        return;
      }
      if (data.submitted) {
        showToast(
          data.finalized
            ? `Endstand ${data.homeScore} : ${data.awayScore} automatisch erkannt und in der Tabelle gespeichert!`
            : `Endstand ${data.homeScore} : ${data.awayScore} automatisch erkannt und gesendet!`,
          'success',
          5200,
        );
      } else {
        els.inputHomeScore.value = String(data.homeScore);
        els.inputAwayScore.value = String(data.awayScore);
        showToast(`Ergebnis ${data.homeScore} : ${data.awayScore} erkannt.`, 'accent', 4000);
      }
    } catch (err) {
      showToast(`Erkennung fehlgeschlagen: ${err?.message || 'Unbekannt'}`, 'error');
    } finally {
      setButtonLoading(els.btnScanOcr, false);
    }
  }

  async function handleSaveAdvancedConfig(event) {
    event.preventDefault();
    const exePath = els.inputExePath.value.trim();
    const webappUrl = els.inputWebappUrl.value.trim();
    const prevWebappUrl = state.config.webappUrl;

    setButtonLoading(els.btnSaveConfig, true);
    try {
      const payload = { exePath };
      if (webappUrl) payload.webappUrl = webappUrl;

      const data = await apiPost('/api/config', payload);
      if (!data || !data.ok) {
        showToast(data?.error || 'Konfiguration ungültig.', 'error');
        return;
      }
      applyConfig(data.config, { syncAdvancedInputs: true });
      renderAll();
      showToast('Einstellungen gespeichert.', 'success', 3000);

      if (state.config.webappUrl !== prevWebappUrl) {
        await refreshStatus({ manual: false });
      }
    } catch (err) {
      showToast(`Speichern fehlgeschlagen: ${err?.message || 'Unbekannt'}`, 'error');
    } finally {
      setButtonLoading(els.btnSaveConfig, false);
    }
  }

  async function handleLaunchMatch(triggerBtn) {
    if (!state.config.exeValid) {
      showToast('Bitte zuerst deine Spiel-EXE wählen.', 'error');
      return;
    }

    const activeLobby = resolveActiveLobby();
    const payload = activeLobby?.code ? { lobbyCode: activeLobby.code } : {};

    setButtonLoading(triggerBtn, true);
    const labelEl = triggerBtn.querySelector('.btn-label');
    const originalLabel = labelEl ? labelEl.textContent : '';
    if (labelEl) labelEl.textContent = 'STARTE…';

    try {
      const data = await apiPost('/api/launch-match', payload);
      if (!data || !data.ok) {
        showToast(data?.error || 'Match konnte nicht gestartet werden.', 'error');
        return;
      }
      if (data.status) applyStatus(data.status);
      renderAll();

      const summary = [];
      summary.push(`${fileBaseName(data.launchedExe) || state.config.exeName || 'Spiel'} gestartet`);
      if (data.borderlessConfig?.changed) summary.push('Borderless Vollbild gesetzt');
      if (data.squadPackPath) summary.push('Squad-Paket exportiert');
      if (data.parsecOpened) summary.push('Parsec geöffnet');
      showToast(summary.join(' · '), 'success', 5000);
    } catch (err) {
      showToast(`Start fehlgeschlagen: ${err?.message || 'Unbekannt'}`, 'error');
    } finally {
      if (labelEl && originalLabel) labelEl.textContent = originalLabel;
      setButtonLoading(triggerBtn, false);
      renderAll();
    }
  }

  async function handleSubmitResult(event) {
    event.preventDefault();
    const activeLobby = resolveActiveLobby();
    if (!activeLobby || !activeLobby.id) {
      showToast('Keine aktive Lobby ausgewählt.', 'error');
      return;
    }

    const homeRaw = els.inputHomeScore.value.trim();
    const awayRaw = els.inputAwayScore.value.trim();
    const homeScore = Number(homeRaw);
    const awayScore = Number(awayRaw);

    if (
      homeRaw === ''
      || awayRaw === ''
      || !Number.isInteger(homeScore)
      || !Number.isInteger(awayScore)
      || homeScore < 0
      || homeScore > 99
      || awayScore < 0
      || awayScore > 99
    ) {
      showToast('Bitte gültige Tore zwischen 0 und 99 eintragen.', 'error');
      return;
    }

    const scorersNote = els.inputScorersNote.value.trim();
    const managerTeamId = state.resultSide === 'away'
      ? activeLobby.awayTeamId
      : activeLobby.homeTeamId;

    const payload = {
      lobbyId: activeLobby.id,
      homeScore,
      awayScore,
      ...(scorersNote ? { scorersNote } : {}),
      ...(managerTeamId ? { managerTeamId } : {}),
    };

    setButtonLoading(els.btnSubmitResult, true);
    const prevLabel = els.btnSubmitResultLabel.textContent;
    els.btnSubmitResultLabel.textContent = 'Wird gesendet…';

    try {
      const data = await apiPost('/api/submit-result', payload);
      if (!data || !data.ok) {
        showToast(data?.error || 'Endstand konnte nicht gesendet werden.', 'error');
        return;
      }

      if (data.status) {
        applyStatus(data.status);
      } else if (data.lobby) {
        const list = normalizeLobbies().map((l) => (l.id === data.lobby.id ? data.lobby : l));
        applyStatus({ activeLobby: data.lobby, lobbies: list });
      }

      state.resultInputsDirty = false;
      renderAll();

      if (data.finalized) {
        showToast(`Endstand ${homeScore} : ${awayScore} offiziell bestätigt und in die Liga übernommen!`, 'success', 5200);
      } else {
        showToast(`Endstand ${homeScore} : ${awayScore} gesendet — wartet auf Bestätigung des Gegners.`, 'accent', 4800);
      }
    } catch (err) {
      showToast(`Senden fehlgeschlagen: ${err?.message || 'Unbekannt'}`, 'error');
    } finally {
      els.btnSubmitResultLabel.textContent = prevLabel;
      setButtonLoading(els.btnSubmitResult, false);
    }
  }

  async function copyRoomCode() {
    const code = els.heroRoomCode.dataset.code || els.heroRoomCodeValue.textContent;
    if (!code) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
        showToast(`Raumcode ${code} kopiert.`, 'accent', 2400);
      }
    } catch {
      showToast(`Raumcode: ${code}`, 'info', 2400);
    }
  }

  function wireSpotlight(button) {
    if (!button) return;
    button.addEventListener('pointermove', (e) => {
      const rect = button.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * 100;
      const y = ((e.clientY - rect.top) / rect.height) * 100;
      button.style.setProperty('--mx', `${x.toFixed(1)}%`);
      button.style.setProperty('--my', `${y.toFixed(1)}%`);
    });
  }

  function startPolling() {
    if (pollTimerId !== null) return;
    pollTimerId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        refreshStatus({ manual: false });
      }
    }, POLL_INTERVAL_MS);
  }

  async function copyPlainText(text, label) {
    const val = String(text || '').trim();
    if (!val) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(val);
        showToast(`${label} kopiert!`, 'success', 2600);
        return;
      }
    } catch { /* ignore */ }
    showToast(`${label}: ${val}`, 'info', 4000);
  }

  async function handleToggleTunnel() {
    const tunnel = state.status.networkInfo?.tunnel || null;
    const isOnline = Boolean(tunnel?.status === 'online' && tunnel?.publicUrl);
    setButtonLoading(els.btnToggleTunnel, true);
    if (els.btnToggleTunnelLabel) {
      els.btnToggleTunnelLabel.textContent = isOnline ? 'Stoppe…' : 'Öffne Tunnel…';
    }
    try {
      const endpoint = isOnline ? '/api/online-tunnel/stop' : '/api/online-tunnel/start';
      const data = await apiPost(endpoint, {});
      if (data?.status) applyStatus(data.status);
      renderAll();
      if (!data || !data.ok) {
        showToast(data?.error || 'Internet-Lobby Aktion fehlgeschlagen.', 'error', 5200);
        return;
      }
      if (isOnline) {
        showToast('Öffentliches Internet-Hosting gestoppt — Lobby ist wieder privat.', 'info', 3400);
      } else {
        const url = data.tunnel?.publicJoinUrl || data.tunnel?.publicUrl || '';
        showToast(`Internet-Lobby LIVE! Teile den Link: ${url}`, 'success', 5600);
      }
    } catch (err) {
      showToast(`Tunnel-Fehler: ${err?.message || 'Unbekannt'}`, 'error');
    } finally {
      setButtonLoading(els.btnToggleTunnel, false);
      renderAll();
    }
  }

  async function handleSyncFifaDb() {
    setButtonLoading(els.btnSyncFifaDb, true);
    try {
      const data = await apiPost('/api/fifa16/sync-db', {});
      if (data?.status) applyStatus(data.status);
      renderAll();
      if (!data || !data.ok) {
        showToast(data?.error || 'FIFA 16 DB-Sync fehlgeschlagen.', 'error', 4600);
        return;
      }
      const reason = data.trigger?.reason || '';
      if (data.trigger?.started) {
        showToast('FIFA 16 Kader-Datenbank wird im Hintergrund synchronisiert!', 'success', 4200);
      } else if (reason === 'up-to-date') {
        showToast('FIFA 16 Kader-Datenbank ist bereits auf dem neuesten Stand!', 'success', 3400);
      } else if (reason === 'draft-incomplete') {
        showToast('Bitte zuerst den Snake Draft abschließen — danach synct FIFA 16 automatisch.', 'info', 4400);
      } else {
        showToast('FIFA 16 Sync-Status aktualisiert.', 'info', 3200);
      }
    } catch (err) {
      showToast(`FIFA 16 Sync Fehler: ${err?.message || 'Unbekannt'}`, 'error');
    } finally {
      setButtonLoading(els.btnSyncFifaDb, false);
      renderAll();
    }
  }

  async function handleQuickConnect(event) {
    event.preventDefault();
    const rawUrl = (els.inputQuickServerUrl?.value || '').trim();
    if (!rawUrl) {
      showToast('Bitte gib die Online-Server-URL des Hosts ein (z. B. https://....trycloudflare.com).', 'error');
      return;
    }
    setButtonLoading(els.btnQuickConnect, true);
    try {
      const data = await apiPost('/api/config', { webappUrl: rawUrl });
      if (!data || !data.ok) {
        showToast(data?.error || 'Ungültige Server-URL.', 'error');
        return;
      }
      applyConfig(data.config, { syncAdvancedInputs: true });
      await refreshStatus({ manual: false });
      renderAll();
      showToast(
        state.status.webappConnected
          ? `Verbunden mit Online-Liga: ${state.config.webappUrl}`
          : `URL gespeichert, aber Server antwortet noch nicht (${state.config.webappUrl})`,
        state.status.webappConnected ? 'success' : 'error',
        4600,
      );
    } catch (err) {
      showToast(`Verbindung fehlgeschlagen: ${err?.message || 'Unbekannt'}`, 'error');
    } finally {
      setButtonLoading(els.btnQuickConnect, false);
      renderAll();
    }
  }

  function handleBrandingLogoFileChange(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const rawUrl = String(reader.result || '');
      const commitPreview = (dataUrl) => {
        if (!/^data:image\/(png|jpeg|webp);base64,/i.test(dataUrl)) {
          showToast('Nur PNG-, JPG- oder WebP-Logos werden unterstützt.', 'error');
          return;
        }
        state.pendingBrandingCrest = dataUrl;
        state.brandingInputsDirty = true;
        const activeTeam = getSortedLeagueTeams().find((t) => t.id === state.selectedBrandingTeamId) || null;
        renderBrandingPreview(activeTeam);
        showToast('Club-Logo geladen — klicke jetzt auf "Logo & Branding an Online-Liga senden"!', 'accent', 3800);
      };
      const img = new Image();
      img.onload = () => {
        try {
          const maxDim = 256;
          const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
          const w = Math.max(32, Math.round((img.width || 128) * scale));
          const h = Math.max(32, Math.round((img.height || 128) * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.clearRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);
            let out = canvas.toDataURL('image/webp', 0.88);
            if (!out.startsWith('data:image/webp') || out.length > 130000) {
              out = canvas.toDataURL('image/png');
            }
            commitPreview(out);
            return;
          }
        } catch { /* fallback */ }
        commitPreview(rawUrl);
      };
      img.onerror = () => commitPreview(rawUrl);
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  }

  async function handleSaveBranding(event) {
    event.preventDefault();
    const teamId = els.selectBrandingTeam?.value || state.selectedBrandingTeamId;
    if (!teamId) {
      showToast('Bitte wähle zuerst einen Verein aus.', 'error');
      return;
    }
    const payload = {
      teamId,
      name: (els.inputBrandingName?.value || '').trim(),
      shortName: (els.inputBrandingCode?.value || '').trim().toUpperCase(),
      primaryColor: (els.inputBrandingPrimary?.value || '').trim(),
      secondaryColor: (els.inputBrandingSecondary?.value || '').trim(),
    };
    if (state.pendingBrandingCrest === '') {
      payload.clearCrest = true;
    } else if (typeof state.pendingBrandingCrest === 'string' && state.pendingBrandingCrest.startsWith('data:image/')) {
      payload.customCrestUrl = state.pendingBrandingCrest;
    }

    setButtonLoading(els.btnSaveBranding, true);
    try {
      const data = await apiPost('/api/club-branding', payload);
      if (!data || !data.ok) {
        showToast(data?.error || 'Club-Branding konnte nicht gespeichert werden.', 'error', 4800);
        return;
      }
      state.pendingBrandingCrest = null;
      state.brandingInputsDirty = false;
      state.lastBrandingTeamsSig = '';
      if (data.status) applyStatus(data.status);
      renderAll();
      showToast(`Logo & Branding für ${data.team?.name || payload.name} in der Online-Liga gespeichert!`, 'success', 4500);
    } catch (err) {
      showToast(`Senden fehlgeschlagen: ${err?.message || 'Unbekannt'}`, 'error');
    } finally {
      setButtonLoading(els.btnSaveBranding, false);
      renderAll();
    }
  }

  function bindEvents() {
    els.btnRefresh.addEventListener('click', () => refreshStatus({ manual: true }));
    els.btnRegisterProtocol.addEventListener('click', handleRegisterProtocol);
    els.btnPickExe.addEventListener('click', () => handlePickExe(els.btnPickExe));
    els.btnHeroPickExe.addEventListener('click', () => handlePickExe(els.btnHeroPickExe));
    els.toggleParsec.addEventListener('change', handleToggleParsec);
    if (els.toggleAutoOcr) els.toggleAutoOcr.addEventListener('change', handleToggleAutoOcr);
    if (els.toggleInstantFinalize) els.toggleInstantFinalize.addEventListener('change', handleToggleInstantFinalize);
    if (els.toggleBorderless) els.toggleBorderless.addEventListener('change', handleToggleBorderless);
    if (els.btnApplyBorderless) els.btnApplyBorderless.addEventListener('click', handleApplyBorderless);
    if (els.btnToggleOverlay) els.btnToggleOverlay.addEventListener('click', () => handleToggleOverlay(els.btnToggleOverlay));
    if (els.btnOverlayAction) els.btnOverlayAction.addEventListener('click', () => handleToggleOverlay(els.btnOverlayAction));
    if (els.btnScanOcr) els.btnScanOcr.addEventListener('click', handleScanOcrNow);
    els.configForm.addEventListener('submit', handleSaveAdvancedConfig);
    els.btnLaunchMatch.addEventListener('click', () => handleLaunchMatch(els.btnLaunchMatch));
    els.btnLaunchDirect.addEventListener('click', () => handleLaunchMatch(els.btnLaunchDirect));
    els.heroRoomCode.addEventListener('click', copyRoomCode);
    els.resultForm.addEventListener('submit', handleSubmitResult);

    els.lobbySwitcher.addEventListener('click', (event) => {
      const pill = event.target.closest('[data-lobby-key]');
      if (!pill) return;
      const key = pill.getAttribute('data-lobby-key');
      if (!key || key === state.selectedLobbyId) return;
      state.selectedLobbyId = key;
      state.userPickedLobby = true;
      renderAll();
    });

    els.btnSideHome.addEventListener('click', () => {
      state.resultSide = 'home';
      state.resultSideUserChosen = true;
      renderResultCard(resolveActiveLobby());
    });

    els.btnSideAway.addEventListener('click', () => {
      state.resultSide = 'away';
      state.resultSideUserChosen = true;
      renderResultCard(resolveActiveLobby());
    });

    const markResultDirty = () => {
      state.resultInputsDirty = true;
    };
    els.inputHomeScore.addEventListener('input', markResultDirty);
    els.inputAwayScore.addEventListener('input', markResultDirty);
    els.inputScorersNote.addEventListener('input', markResultDirty);

    if (els.btnToggleTunnel) els.btnToggleTunnel.addEventListener('click', handleToggleTunnel);
    if (els.btnSyncFifaDb) els.btnSyncFifaDb.addEventListener('click', handleSyncFifaDb);
    if (els.btnCopyJoinLink) {
      els.btnCopyJoinLink.addEventListener('click', () => {
        const url = state.status.networkInfo?.tunnel?.publicJoinUrl || state.status.networkInfo?.tunnel?.publicUrl || '';
        copyPlainText(url, 'Einladungs-Link');
      });
    }
    if (els.btnCopyInviteMsg) {
      els.btnCopyInviteMsg.addEventListener('click', () => {
        const msg = state.status.networkInfo?.tunnel?.inviteMessage || state.status.networkInfo?.tunnel?.publicJoinUrl || '';
        copyPlainText(msg, 'Einladungstext');
      });
    }
    if (els.onlineConnectForm) els.onlineConnectForm.addEventListener('submit', handleQuickConnect);
    if (els.selectBrandingTeam) {
      els.selectBrandingTeam.addEventListener('change', () => {
        state.selectedBrandingTeamId = els.selectBrandingTeam.value;
        state.brandingInputsDirty = false;
        state.pendingBrandingCrest = null;
        const activeTeam = getSortedLeagueTeams().find((t) => t.id === state.selectedBrandingTeamId) || null;
        if (activeTeam) syncBrandingInputsForTeam(activeTeam);
        renderBrandingPreview(activeTeam);
      });
    }
    if (els.btnPickBrandingLogo && els.inputBrandingLogoFile) {
      els.btnPickBrandingLogo.addEventListener('click', () => els.inputBrandingLogoFile.click());
      els.inputBrandingLogoFile.addEventListener('change', handleBrandingLogoFileChange);
    }
    if (els.btnClearBrandingLogo) {
      els.btnClearBrandingLogo.addEventListener('click', () => {
        state.pendingBrandingCrest = '';
        state.brandingInputsDirty = true;
        const activeTeam = getSortedLeagueTeams().find((t) => t.id === state.selectedBrandingTeamId) || null;
        renderBrandingPreview(activeTeam);
        showToast('Standard-Wappen vorgemerkt — jetzt auf "Logo & Branding senden" klicken.', 'info', 3000);
      });
    }
    const markBrandingDirty = () => {
      state.brandingInputsDirty = true;
      const activeTeam = getSortedLeagueTeams().find((t) => t.id === state.selectedBrandingTeamId) || null;
      renderBrandingPreview(activeTeam);
    };
    if (els.inputBrandingName) els.inputBrandingName.addEventListener('input', markBrandingDirty);
    if (els.inputBrandingCode) els.inputBrandingCode.addEventListener('input', markBrandingDirty);
    if (els.inputBrandingPrimary) els.inputBrandingPrimary.addEventListener('input', markBrandingDirty);
    if (els.inputBrandingSecondary) els.inputBrandingSecondary.addEventListener('input', markBrandingDirty);
    if (els.launcherBrandingForm) els.launcherBrandingForm.addEventListener('submit', handleSaveBranding);

    wireSpotlight(els.btnLaunchMatch);
    wireSpotlight(els.btnLaunchDirect);

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && state.bootstrapped) {
        refreshStatus({ manual: false });
      }
    });
  }

  bindEvents();
  bootstrap().finally(startPolling);
})();
