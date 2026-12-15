// Super League Unified Desktop Launcher — Renderer Controller
(() => {
  'use strict';

  const api = window.slLauncher;

  const VIEW_TITLES = {
    home: { eyebrow: 'UNIFIED DESKTOP LAUNCHER', title: 'Home' },
    karriere: { eyebrow: 'EINGEBETTETE WEB-APP', title: 'Karriere' },
    match: { eyebrow: 'FIFA 16 & PARSEC ENGINE', title: 'Match Control' },
    updates: { eyebrow: 'GITHUB WEB-SYNCHRONISATION', title: 'Updates & Version' },
    settings: { eyebrow: 'SYSTEM & SPIELPFAD', title: 'Einstellungen' },
  };

  const LOBBY_STATUS_LABEL = {
    open: 'LOBBY OFFEN',
    ready: 'BEIDE BEREIT',
    live: 'LIVE · SPIEL LÄUFT',
    result_pending: 'ERGEBNIS OFFEN',
    disputed: 'STRITTIG',
    completed: 'ABGESCHLOSSEN',
  };

  const state = {
    activeTab: 'home',
    bootDone: false,
    config: {
      exePath: '',
      exeName: '',
      exeValid: false,
      webappUrl: 'http://127.0.0.1:3000',
      repoPath: '',
      autoOpenParsec: true,
      autoDetectResult: true,
      instantFinalizeResult: true,
      borderlessFullscreen: true,
      autoUpdateOnStart: true,
      overlayHotkey: 'F9',
      protocolRegistered: false,
    },
    auth: {
      authenticated: false,
      account: null,
      claimedTeam: null,
    },
    authMode: 'login',
    matchStatus: null,
    selectedLobbyId: '',
    resultSide: 'home',
    updatePct: 0,
    versionData: null,
  };

  const $ = (id) => document.getElementById(id);

  const els = {
    navBtns: Array.from(document.querySelectorAll('.sl-nav-btn[data-nav]')),
    views: {
      home: $('view-home'),
      karriere: $('view-karriere'),
      match: $('view-match'),
      updates: $('view-updates'),
      settings: $('view-settings'),
    },
    topbarEyebrow: $('topbar-eyebrow'),
    topbarTitle: $('topbar-title'),
    navServerDot: $('nav-server-dot'),
    navLobbyBadge: $('nav-lobby-badge'),
    navUpdateBadge: $('nav-update-badge'),
    sidebarVersion: $('sidebar-version'),
    sidebarMatchStatus: $('sidebar-match-status'),
    chipServer: $('chip-server'),
    chipServerText: $('chip-server-text'),
    btnTopOverlay: $('btn-top-overlay'),
    topOverlayText: $('top-overlay-text'),
    btnOpenAuth: $('btn-open-auth'),
    profileAvatar: $('profile-avatar'),
    profileName: $('profile-name'),
    profileSub: $('profile-sub'),
    btnAuthLogout: $('btn-auth-logout'),

    homePlayBtn: $('home-play-btn'),
    homeBrowserBtn: $('home-browser-btn'),
    homeMatchTabBtn: $('home-match-tab-btn'),
    homeUpdateBanner: $('home-update-banner'),
    homeUpdateLabel: $('home-update-label'),
    homeUpdatePct: $('home-update-pct'),
    homeUpdateFill: $('home-update-fill'),
    homeActiveLobby: $('home-active-lobby'),
    homeLobbyPill: $('home-lobby-pill'),
    homeLobbyTeams: $('home-lobby-teams'),
    homeLobbyMeta: $('home-lobby-meta'),
    homeQuickLaunch: $('home-quick-launch'),
    homeOpenLobbyCtrl: $('home-open-lobby-ctrl'),
    homeCardServerTitle: $('home-card-server-title'),
    homeCardServerDesc: $('home-card-server-desc'),
    homeCardFifaTitle: $('home-card-fifa-title'),
    homeCardFifaDesc: $('home-card-fifa-desc'),
    homeCardUpdateTitle: $('home-card-update-title'),
    homeCardUpdateDesc: $('home-card-update-desc'),
    stageList: $('stage-list'),
    statusLine: $('status-line'),

    karriereUrlDisplay: $('karriere-url-display'),
    btnKarriereReload: $('btn-karriere-reload'),
    btnKarriereExternal: $('btn-karriere-external'),
    webappViewport: $('webapp-viewport'),

    matchExeBanner: $('match-exe-banner'),
    btnMatchPickExeBanner: $('btn-match-pick-exe-banner'),
    matchLobbySwitcherWrap: $('match-lobby-switcher-wrap'),
    matchLobbySwitcher: $('match-lobby-switcher'),
    matchActiveBlock: $('match-active-block'),
    matchEmptyBlock: $('match-empty-block'),
    matchStatusPill: $('match-status-pill'),
    matchRoundTag: $('match-round-tag'),
    matchDeeplinkTag: $('match-deeplink-tag'),
    matchRoomCodeBtn: $('match-room-code-btn'),
    matchRoomCodeVal: $('match-room-code-val'),
    matchHomeTeam: $('match-home-team'),
    matchHomeReady: $('match-home-ready'),
    matchHomeMgr: $('match-home-mgr'),
    matchAwayTeam: $('match-away-team'),
    matchAwayReady: $('match-away-ready'),
    matchAwayMgr: $('match-away-mgr'),
    matchVsBadge: $('match-vs-badge'),
    matchFinalScore: $('match-final-score'),
    btnMatchLaunch: $('btn-match-launch'),
    btnMatchLaunchLabel: $('btn-match-launch-label'),
    matchLaunchHint: $('match-launch-hint'),
    btnMatchDirect: $('btn-match-direct'),
    btnMatchRefresh: $('btn-match-refresh'),
    matchExePill: $('match-exe-pill'),
    matchExeName: $('match-exe-name'),
    matchExePath: $('match-exe-path'),
    btnMatchPickExe: $('btn-match-pick-exe'),
    btnMatchOverlay: $('btn-match-overlay'),
    btnMatchBorderless: $('btn-match-borderless'),
    btnMatchSyncDb: $('btn-match-sync-db'),
    btnMatchRestoreKo: $('btn-match-restore-ko'),
    btnSideHome: $('btn-side-home'),
    btnSideAway: $('btn-side-away'),
    matchOcrStatus: $('match-ocr-status'),
    matchOcrDiag: $('match-ocr-diag'),
    btnMatchScanOcr: $('btn-match-scan-ocr'),
    matchResultForm: $('match-result-form'),
    lblScoreHome: $('lbl-score-home'),
    lblScoreAway: $('lbl-score-away'),
    inputScoreHome: $('input-score-home'),
    inputScoreAway: $('input-score-away'),
    inputScorersNote: $('input-scorers-note'),
    btnSubmitResult: $('btn-submit-result'),

    updatesModeBadge: $('updates-mode-badge'),
    updatesLocalVal: $('updates-local-val'),
    updatesRemoteVal: $('updates-remote-val'),
    updatesSummary: $('updates-summary'),
    updatesProgressWrap: $('updates-progress-wrap'),
    updatesProgressLabel: $('updates-progress-label'),
    updatesProgressPct: $('updates-progress-pct'),
    updatesProgressFill: $('updates-progress-fill'),
    btnUpdatesCheck: $('btn-updates-check'),
    btnUpdatesRun: $('btn-updates-run'),

    settingsForm: $('settings-form'),
    btnRegisterProtocol: $('btn-register-protocol'),
    cfgExe: $('cfg-exe'),
    btnCfgPickExe: $('btn-cfg-pick-exe'),
    cfgUrl: $('cfg-url'),
    cfgRepo: $('cfg-repo'),
    cfgHotkey: $('cfg-hotkey'),
    cfgAutoUpdate: $('cfg-auto-update'),
    cfgParsec: $('cfg-parsec'),
    cfgOcr: $('cfg-ocr'),
    cfgInstantFinalize: $('cfg-instant-finalize'),
    cfgBorderless: $('cfg-borderless'),
    quickParsec: $('quick-parsec'),
    quickBorderless: $('quick-borderless'),
    quickOcr: $('quick-ocr'),
    btnSettingsSave: $('btn-settings-save'),
    settingsStatus: $('settings-status'),

    authModal: $('auth-modal'),
    authLgsPanel: $('auth-lgs-panel'),
    authModalTitle: $('auth-modal-title'),
    authModalSub: $('auth-modal-sub'),
    btnCloseAuth: $('btn-close-auth'),
    authModesTrack: $('auth-modes-track'),
    authModesDrop: $('auth-modes-drop'),
    tabAuthLogin: $('tab-auth-login'),
    tabAuthRegister: $('tab-auth-register'),
    authForm: $('auth-form'),
    authUsername: $('auth-username'),
    authPassword: $('auth-password'),
    authConfirmWrap: $('auth-confirm-wrap'),
    authPasswordConfirm: $('auth-password-confirm'),
    authError: $('auth-error'),
    btnAuthSubmit: $('btn-auth-submit'),

    toastContainer: $('toast-container'),
  };

  function showToast(message, tone = 'info', durationMs = 3800) {
    if (!els.toastContainer || !message) return;
    const node = document.createElement('div');
    node.className = `sl-toast ${tone === 'ok' ? 'is-ok' : (tone === 'error' ? 'is-error' : '')}`;
    node.textContent = String(message);
    els.toastContainer.appendChild(node);
    while (els.toastContainer.children.length > 4) {
      els.toastContainer.firstElementChild.remove();
    }
    window.setTimeout(() => node.remove(), durationMs);
  }

  // React Bits Spotlight hover coords
  document.addEventListener('pointermove', (event) => {
    const card = event.target?.closest?.('[data-rb-spotlight]');
    if (!card) return;
    const rect = card.getBoundingClientRect();
    card.style.setProperty('--rb-spot-x', `${Math.round(event.clientX - rect.left)}px`);
    card.style.setProperty('--rb-spot-y', `${Math.round(event.clientY - rect.top)}px`);
  }, { passive: true });

  // ---- WebContentsView geometry sync ----
  function syncWebappViewBounds(forceReload = false) {
    if (!api?.webappView) return;
    const modalOpen = !els.authModal.hidden;
    const shouldShow = state.activeTab === 'karriere' && !modalOpen;
    if (!shouldShow) {
      api.webappView({ visible: false });
      return;
    }
    const rect = els.webappViewport.getBoundingClientRect();
    if (rect.width < 100 || rect.height < 100) return;
    api.webappView({
      visible: true,
      url: state.config.webappUrl,
      forceReload,
      bounds: {
        x: Math.round(rect.left),
        y: Math.round(rect.top),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      },
    });
  }

  if (typeof ResizeObserver !== 'undefined' && els.webappViewport) {
    const ro = new ResizeObserver(() => {
      if (state.activeTab === 'karriere') syncWebappViewBounds(false);
    });
    ro.observe(els.webappViewport);
  }
  window.addEventListener('resize', () => {
    if (state.activeTab === 'karriere') syncWebappViewBounds(false);
  });

  function switchTab(tabName) {
    if (!els.views[tabName]) return;
    state.activeTab = tabName;
    for (const [key, pane] of Object.entries(els.views)) {
      pane.hidden = key !== tabName;
    }
    for (const btn of els.navBtns) {
      btn.classList.toggle('is-active', btn.dataset.nav === tabName);
    }
    const meta = VIEW_TITLES[tabName] || VIEW_TITLES.home;
    els.topbarEyebrow.textContent = meta.eyebrow;
    els.topbarTitle.textContent = meta.title;
    requestAnimationFrame(() => syncWebappViewBounds(false));
  }

  for (const btn of els.navBtns) {
    btn.addEventListener('click', () => switchTab(btn.dataset.nav));
  }

  // ---- Stage Pipeline UI ----
  const stageRows = new Map();
  els.stageList?.querySelectorAll('.sl-stage').forEach((row) => {
    stageRows.set(row.dataset.stage, row);
  });

  function setStage(stage, status, line) {
    const row = stageRows.get(stage);
    if (!row) return;
    row.classList.remove('is-running', 'is-done', 'is-error');
    if (status === 'running') row.classList.add('is-running');
    if (status === 'done' || status === 'soft') row.classList.add('is-done');
    if (status === 'error') row.classList.add('is-error');
    const msgEl = row.querySelector('[data-line]');
    if (msgEl && line) msgEl.textContent = line;
  }

  function setUpdateProgress(percent, label) {
    const clamped = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
    state.updatePct = clamped;
    if (els.homeUpdateBanner) els.homeUpdateBanner.hidden = false;
    if (els.homeUpdatePct) els.homeUpdatePct.textContent = `${clamped}%`;
    if (els.homeUpdateFill) els.homeUpdateFill.style.width = `${clamped}%`;
    if (label && els.homeUpdateLabel) els.homeUpdateLabel.textContent = label;

    if (els.updatesProgressWrap) els.updatesProgressWrap.hidden = false;
    if (els.updatesProgressPct) els.updatesProgressPct.textContent = `${clamped}%`;
    if (els.updatesProgressFill) els.updatesProgressFill.style.width = `${clamped}%`;
    if (label && els.updatesProgressLabel) els.updatesProgressLabel.textContent = label;
  }

  function hideUpdateProgressSoon() {
    window.setTimeout(() => {
      if (els.homeUpdateBanner) els.homeUpdateBanner.hidden = true;
      if (els.updatesProgressWrap) els.updatesProgressWrap.hidden = true;
      state.updatePct = 0;
    }, 900);
  }

  // ---- Auth Modal & Profile ----
  function renderAuthProfile() {
    const acc = state.auth.account;
    const team = state.auth.claimedTeam;
    if (state.auth.authenticated && acc) {
      els.profileAvatar.textContent = String(acc.username || 'SL').slice(0, 2).toUpperCase();
      els.profileName.textContent = `@${acc.username}`;
      const roleLabel = acc.role === 'host' ? 'HOST' : 'MITSPIELER';
      els.profileSub.textContent = team?.name ? `${roleLabel} · ${team.name}` : roleLabel;
      els.btnAuthLogout.hidden = false;
    } else {
      els.profileAvatar.textContent = 'SL';
      els.profileName.textContent = 'Manager anmelden';
      els.profileSub.textContent = 'Klicke für Login / Konto';
      els.btnAuthLogout.hidden = true;
    }
  }

  async function refreshAuthMe() {
    if (!api?.authMe) return;
    const res = await api.authMe();
    if (res?.ok) {
      state.auth = {
        authenticated: Boolean(res.authenticated),
        account: res.account || null,
        claimedTeam: res.claimedTeam || null,
      };
      renderAuthProfile();
    }
  }

  const lgsSpring = { x: 0, w: 0, vx: 0, tx: 0, tw: 0, raf: 0 };
  let lgsSquishCount = 0;

  function renderBtnRollLabel(text) {
    const spans = Array.from(String(text || '')).map((ch, i) => {
      const s = document.createElement('span');
      s.style.setProperty('--i', String(i));
      s.textContent = ch === ' ' ? '\u00a0' : ch;
      return s;
    });
    const roll = document.createElement('span');
    roll.className = 'lgs__roll';
    roll.append(...spans);
    els.btnAuthSubmit.replaceChildren(roll);
  }

  function aimAuthDroplet(jump = false) {
    const targetBtn = state.authMode === 'register' ? els.tabAuthRegister : els.tabAuthLogin;
    const drop = els.authModesDrop;
    if (!targetBtn || !drop) return;
    lgsSpring.tx = targetBtn.offsetLeft;
    lgsSpring.tw = targetBtn.offsetWidth;
    if (jump || lgsSpring.tw <= 0) {
      lgsSpring.x = lgsSpring.tx;
      lgsSpring.w = lgsSpring.tw;
      lgsSpring.vx = 0;
      drop.style.width = `${lgsSpring.w}px`;
      drop.style.transform = `translateX(${lgsSpring.x}px)`;
      return;
    }
    if (lgsSpring.raf) return;
    let last = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.032, (now - last) / 1000);
      last = now;
      lgsSpring.vx += (-(lgsSpring.x - lgsSpring.tx) * 480 - lgsSpring.vx * 28) * dt;
      lgsSpring.x += lgsSpring.vx * dt;
      lgsSpring.w += (lgsSpring.tw - lgsSpring.w) * Math.min(1, dt * 14);
      const v = Math.abs(lgsSpring.vx);
      drop.style.width = `${lgsSpring.w.toFixed(2)}px`;
      drop.style.transform = `translateX(${lgsSpring.x.toFixed(2)}px) scale(${(1 + Math.min(0.22, v / 2600)).toFixed(3)}, ${(1 - Math.min(0.12, v / 4200)).toFixed(3)})`;
      if (Math.abs(lgsSpring.x - lgsSpring.tx) < 0.25 && Math.abs(lgsSpring.vx) < 2) {
        lgsSpring.x = lgsSpring.tx;
        lgsSpring.w = lgsSpring.tw;
        lgsSpring.vx = 0;
        drop.style.width = `${lgsSpring.tw}px`;
        drop.style.transform = `translateX(${lgsSpring.tx}px) scale(1, 1)`;
        lgsSpring.raf = 0;
        return;
      }
      lgsSpring.raf = requestAnimationFrame(tick);
    };
    lgsSpring.raf = requestAnimationFrame(tick);
  }

  els.authLgsPanel?.addEventListener('pointermove', (ev) => {
    const r = els.authLgsPanel.getBoundingClientRect();
    if (!r.width || !r.height) return;
    els.authLgsPanel.style.setProperty('--mx', `${(((ev.clientX - r.left) / r.width) * 100).toFixed(1)}%`);
    els.authLgsPanel.style.setProperty('--my', `${(((ev.clientY - r.top) / r.height) * 100).toFixed(1)}%`);
  }, { passive: true });

  function setAuthMode(mode, { jump = false } = {}) {
    const isReg = mode === 'register';
    state.authMode = isReg ? 'register' : 'login';
    els.tabAuthLogin.classList.toggle('is-active', !isReg);
    els.tabAuthRegister.classList.toggle('is-active', isReg);
    els.tabAuthLogin.setAttribute('aria-checked', String(!isReg));
    els.tabAuthRegister.setAttribute('aria-checked', String(isReg));
    els.authModalTitle.textContent = isReg ? 'Neues Manager-Konto' : 'Anmelden';
    if (els.authModalSub) {
      els.authModalSub.textContent = isReg
        ? 'Erstelle dein Manager-Konto für alle Online-Ligen.'
        : 'Melde dich mit deinem Manager-Konto an.';
    }
    if (els.authConfirmWrap && els.authPasswordConfirm) {
      els.authConfirmWrap.dataset.open = isReg ? 'true' : 'false';
      els.authPasswordConfirm.disabled = !isReg;
      els.authPasswordConfirm.required = isReg;
      els.authPasswordConfirm.tabIndex = isReg ? 0 : -1;
      if (!isReg) els.authPasswordConfirm.value = '';
    }
    els.authPassword.setAttribute('autocomplete', isReg ? 'new-password' : 'current-password');
    renderBtnRollLabel(isReg ? 'Registrieren' : 'Anmelden');
    els.authError.hidden = true;
    requestAnimationFrame(() => aimAuthDroplet(jump));
  }

  function openAuthModal(mode = 'login') {
    els.authModal.hidden = false;
    syncWebappViewBounds(false);
    setAuthMode(mode, { jump: true });
    els.authUsername.focus();
  }

  function closeAuthModal() {
    els.authModal.hidden = true;
    syncWebappViewBounds(false);
  }

  els.btnOpenAuth.addEventListener('click', () => openAuthModal('login'));
  els.btnCloseAuth.addEventListener('click', closeAuthModal);
  els.tabAuthLogin.addEventListener('click', () => setAuthMode('login'));
  els.tabAuthRegister.addEventListener('click', () => setAuthMode('register'));

  els.authForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    els.authError.hidden = true;
    const username = els.authUsername.value.trim();
    const password = els.authPassword.value;
    if (state.authMode === 'register' && els.authPasswordConfirm && password !== els.authPasswordConfirm.value) {
      els.authError.textContent = 'Die beiden Passwörter stimmen nicht überein.';
      els.authError.hidden = false;
      return;
    }
    els.btnAuthSubmit.disabled = true;
    renderBtnRollLabel(state.authMode === 'register' ? 'Erstelle Konto…' : 'Melde an…');
    try {
      const res = state.authMode === 'register'
        ? await api.authRegister(username, password)
        : await api.authLogin(username, password);
      if (!res?.ok) {
        els.authError.textContent = res?.error || 'Anmeldung fehlgeschlagen.';
        els.authError.hidden = false;
      } else {
        lgsSquishCount += 1;
        if (els.authLgsPanel) els.authLgsPanel.dataset.squish = lgsSquishCount % 2 ? 'a' : 'b';
        await refreshAuthMe();
        window.setTimeout(() => {
          closeAuthModal();
          showToast(`Willkommen, @${username}! Sitzung mit Karriere synchronisiert.`, 'ok');
        }, 340);
      }
    } catch (err) {
      els.authError.textContent = String(err?.message || err || 'Fehler');
      els.authError.hidden = false;
    } finally {
      els.btnAuthSubmit.disabled = false;
      renderBtnRollLabel(state.authMode === 'register' ? 'Registrieren' : 'Anmelden');
    }
  });

  els.btnAuthLogout.addEventListener('click', async () => {
    await api.authLogout();
    await refreshAuthMe();
    showToast('Manager abgemeldet.', 'info');
  });

  // ---- Config & Settings ----
  function renderConfig() {
    const cfg = state.config;
    els.karriereUrlDisplay.textContent = cfg.webappUrl || 'http://127.0.0.1:3000';
    els.cfgExe.value = cfg.exePath || '';
    els.cfgUrl.value = cfg.webappUrl || 'http://127.0.0.1:3000';
    els.cfgRepo.value = cfg.repoPath || '';
    els.cfgHotkey.value = cfg.overlayHotkey || 'F9';
    els.cfgHotkey.dispatchEvent(new Event('change'));
    els.cfgAutoUpdate.checked = cfg.autoUpdateOnStart !== false;
    els.cfgParsec.checked = cfg.autoOpenParsec !== false;
    els.cfgOcr.checked = cfg.autoDetectResult !== false;
    els.cfgInstantFinalize.checked = cfg.instantFinalizeResult !== false;
    els.cfgBorderless.checked = cfg.borderlessFullscreen !== false;
    if (els.quickParsec) els.quickParsec.checked = cfg.autoOpenParsec !== false;
    if (els.quickBorderless) els.quickBorderless.checked = cfg.borderlessFullscreen !== false;
    if (els.quickOcr) els.quickOcr.checked = cfg.autoDetectResult !== false;

    const hasExe = Boolean(cfg.exePath);
    const exeValid = Boolean(cfg.exeValid || cfg.exePath);
    els.matchExeBanner.hidden = exeValid;
    els.matchExePill.textContent = cfg.exeValid ? 'EXE Bereit' : (hasExe ? 'Pfad prüfen' : 'Keine EXE');
    els.matchExeName.textContent = cfg.exeName || (hasExe ? cfg.exePath.split(/[\\/]/).pop() : 'Spiel-EXE wählen');
    els.matchExePath.textContent = cfg.exePath || 'Noch keine FIFA 16 .exe gewählt';

    els.homeCardFifaTitle.textContent = cfg.exeValid ? (cfg.exeName || 'FIFA 16 bereit') : 'EXE noch wählen';
    els.homeCardFifaDesc.textContent = cfg.exeValid
      ? '1-Klick Match-Start, Squad-Pack-Export & Borderless-Modus sind aktiv.'
      : 'Lege deine fifa16.exe in den Einstellungen oder in Match Control fest.';
  }

  async function pickExeAndSync() {
    if (!api?.pickExe) return;
    const res = await api.pickExe();
    if (!res?.cancelled && res?.exePath) {
      await loadUnifiedConfig();
      await refreshMatchBootstrap();
      showToast('FIFA 16 Spiel-EXE gespeichert.', 'ok');
    }
  }

  async function loadUnifiedConfig() {
    if (!api?.configGet) return;
    const cfg = await api.configGet();
    state.config = { ...state.config, ...cfg };
    renderConfig();
  }

  els.btnCfgPickExe.addEventListener('click', pickExeAndSync);
  els.btnMatchPickExe.addEventListener('click', pickExeAndSync);
  els.btnMatchPickExeBanner.addEventListener('click', pickExeAndSync);

  els.settingsForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    els.settingsStatus.textContent = 'Speichere…';
    const patch = {
      exePath: els.cfgExe.value.trim(),
      webappUrl: els.cfgUrl.value.trim(),
      repoPath: els.cfgRepo.value.trim(),
      overlayHotkey: els.cfgHotkey.value,
      autoUpdateOnStart: els.cfgAutoUpdate.checked,
      autoOpenParsec: els.cfgParsec.checked,
      autoDetectResult: els.cfgOcr.checked,
      instantFinalizeResult: els.cfgInstantFinalize.checked,
      borderlessFullscreen: els.cfgBorderless.checked,
    };
    const next = await api.configSet(patch);
    state.config = { ...state.config, ...next };
    await api.matchRequest('POST', '/api/config', patch);
    renderConfig();
    els.settingsStatus.textContent = 'Gespeichert!';
    showToast('Einstellungen gespeichert.', 'ok');
    refreshVersion();
    refreshMatchBootstrap();
    if (state.activeTab === 'karriere') syncWebappViewBounds(true);
  });

  els.btnRegisterProtocol.addEventListener('click', async () => {
    const res = await api.matchRequest('POST', '/api/register-protocol', {});
    showToast(res?.protocolRegistered ? 'superleague:// Protokoll aktiv.' : 'Protokoll-Registrierung abgeschlossen.', res?.ok ? 'ok' : 'error');
  });

  // ---- Version & Updates ----
  async function refreshVersion() {
    if (!api?.versionCheck) return;
    try {
      const res = await api.versionCheck();
      state.versionData = res;
      const c = res?.check;
      const localLabel = c?.local?.hash || c?.localShort || (res.mode === 'web' ? 'Basis' : '?');
      const remoteLabel = c?.remoteHash || c?.remoteShort || '?';
      els.sidebarVersion.textContent = res.line || localLabel;
      els.updatesLocalVal.textContent = localLabel;
      els.updatesRemoteVal.textContent = c?.ok ? remoteLabel : 'Offline';
      els.updatesModeBadge.textContent = res.mode === 'git' ? 'GIT-SYNC AKTIV' : 'GITHUB WEB-AUTO-UPDATE';

      const behind = c?.ok && c.behind > 0;
      els.navUpdateBadge.hidden = !behind;
      els.homeCardUpdateTitle.textContent = behind ? 'Update verfügbar' : `Version ${localLabel}`;
      els.homeCardUpdateDesc.textContent = behind
        ? `Neu auf GitHub: ${localLabel} -> ${remoteLabel}.`
        : 'Aktuellste Web-Version aktiv (automatische Prüfung bei jedem Start).';
      els.updatesSummary.textContent = res.line || 'Bereit.';
    } catch {
      els.sidebarVersion.textContent = 'Unbekannt';
    }
  }

  async function runManualUpdate() {
    els.btnUpdatesRun.disabled = true;
    setUpdateProgress(6, 'Starte Update…');
    try {
      const res = await api.updateRun();
      if (res?.ok) {
        setUpdateProgress(100, `Update aktiv (${res.newHash || res.shortSha || 'aktuell'}).`);
        showToast('Web-App erfolgreich aktualisiert & neu geladen!', 'ok');
        await refreshVersion();
        if (state.activeTab === 'karriere') syncWebappViewBounds(true);
      } else {
        showToast(`Update fehlgeschlagen: ${res?.error || res?.reason || 'Fehler'}`, 'error');
      }
    } finally {
      els.btnUpdatesRun.disabled = false;
      hideUpdateProgressSoon();
    }
  }

  els.btnUpdatesCheck.addEventListener('click', refreshVersion);
  els.btnUpdatesRun.addEventListener('click', runManualUpdate);

  // ---- Match Control UI & Polling ----
  function getActiveLobby() {
    const ms = state.matchStatus;
    if (!ms) return null;
    const lobbies = Array.isArray(ms.lobbies) ? ms.lobbies : [];
    if (state.selectedLobbyId) {
      const found = lobbies.find((l) => l.id === state.selectedLobbyId);
      if (found) return found;
    }
    return ms.activeLobby || lobbies[0] || null;
  }

  function renderMatchControl() {
    const ms = state.matchStatus;
    if (!ms) return;
    const lobbies = Array.isArray(ms.lobbies) ? ms.lobbies : [];
    const active = getActiveLobby();

    els.navServerDot.classList.toggle('is-online', Boolean(ms.webappConnected));
    els.chipServer.classList.toggle('is-ok', Boolean(ms.webappConnected));
    els.chipServer.classList.toggle('is-warn', !ms.webappConnected);
    els.chipServerText.textContent = ms.webappConnected ? 'Karriere Verbunden' : 'Server Getrennt';
    els.sidebarMatchStatus.textContent = active ? `${active.homeTeamName} vs ${active.awayTeamName}` : (ms.webappConnected ? 'Bereit' : 'Offline');
    els.navLobbyBadge.hidden = !active;

    els.homeCardServerTitle.textContent = ms.webappConnected ? 'Online & Bereit' : 'Verbindung prüfen';
    els.homeCardServerDesc.textContent = ms.webappConnected
      ? `Aktiv auf ${state.config.webappUrl}`
      : (ms.serverError || 'Karriere-Server läuft nicht oder URL falsch.');

    // Topbar & Control Overlay state
    const overlayOn = Boolean(ms.overlay?.running);
    els.btnTopOverlay.classList.toggle('is-active', overlayOn);
    els.topOverlayText.textContent = overlayOn ? `Overlay Aktiv (${ms.overlay.hotkey || 'F9'})` : `${ms.overlay?.hotkey || 'F9'} Overlay: Aus`;
    els.btnMatchOverlay.textContent = overlayOn ? 'In-Game Overlay stoppen' : `In-Game Overlay starten (${state.config.overlayHotkey || 'F9'})`;

    // Lobby switcher
    if (lobbies.length > 1) {
      els.matchLobbySwitcherWrap.hidden = false;
      els.matchLobbySwitcher.innerHTML = '';
      for (const l of lobbies) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `sl-lobby-tab ${active?.id === l.id ? 'is-active' : ''}`;
        b.textContent = `${l.homeTeamName || 'Heim'} vs ${l.awayTeamName || 'Gast'} (${l.code})`;
        b.addEventListener('click', () => {
          state.selectedLobbyId = l.id;
          renderMatchControl();
        });
        els.matchLobbySwitcher.appendChild(b);
      }
    } else {
      els.matchLobbySwitcherWrap.hidden = true;
    }

    // Home Quick Match Strip
    if (active) {
      els.homeActiveLobby.hidden = false;
      els.homeLobbyPill.textContent = LOBBY_STATUS_LABEL[active.status] || 'LOBBY';
      els.homeLobbyTeams.textContent = `${active.homeTeamName || 'Heim'} vs. ${active.awayTeamName || 'Gast'}`;
      els.homeLobbyMeta.textContent = `Raumcode ${active.code} · Bereit für 1-Klick Match-Start`;
    } else {
      els.homeActiveLobby.hidden = true;
    }

    if (active) {
      els.matchActiveBlock.hidden = false;
      els.matchEmptyBlock.hidden = true;
      els.matchStatusPill.textContent = LOBBY_STATUS_LABEL[active.status] || 'LOBBY OFFEN';
      els.matchRoomCodeVal.textContent = active.code || 'SL-0000';
      if (active.round) {
        els.matchRoundTag.hidden = false;
        els.matchRoundTag.textContent = `SPIELTAG ${active.round}`;
      } else {
        els.matchRoundTag.hidden = true;
      }
      els.matchHomeTeam.textContent = active.homeTeamName || 'Heimteam';
      els.matchAwayTeam.textContent = active.awayTeamName || 'Gastteam';
      els.matchHomeMgr.textContent = active.homeManagerName || 'Heim-Manager';
      els.matchAwayMgr.textContent = active.awayManagerName || 'Gast-Manager';
      els.matchHomeReady.classList.toggle('is-ready', Boolean(active.ready?.home));
      els.matchAwayReady.classList.toggle('is-ready', Boolean(active.ready?.away));
      els.lblScoreHome.textContent = active.homeTeamName || 'Heim';
      els.lblScoreAway.textContent = active.awayTeamName || 'Gast';

      const hasFinal = active.resultProposal?.homeScore !== undefined && active.status === 'completed';
      els.matchVsBadge.hidden = hasFinal;
      els.matchFinalScore.hidden = !hasFinal;
      if (hasFinal) {
        els.matchFinalScore.textContent = `${active.resultProposal.homeScore} : ${active.resultProposal.awayScore}`;
      }
    } else {
      els.matchActiveBlock.hidden = true;
      els.matchEmptyBlock.hidden = false;
    }

    // OCR state
    const ocr = ms.autoDetect;
    if (ocr) {
      els.matchOcrStatus.textContent = ocr.watching ? 'Auto-OCR überwacht Endscreen…' : (ocr.lastDetectedScore ? `Erkannt: ${ocr.lastDetectedScore.homeScore}:${ocr.lastDetectedScore.awayScore}` : 'Auto-OCR bereit');
      if (ocr.lastDetectedScore && !els.inputScoreHome.value && !els.inputScoreAway.value) {
        els.inputScoreHome.value = ocr.lastDetectedScore.homeScore;
        els.inputScoreAway.value = ocr.lastDetectedScore.awayScore;
      }
    }
  }

  async function refreshMatchBootstrap() {
    if (!api?.matchRequest) return;
    try {
      const data = await api.matchRequest('GET', '/api/bootstrap');
      if (data?.config) {
        state.config = { ...state.config, ...data.config };
        renderConfig();
      }
      if (data?.status) {
        state.matchStatus = data.status;
        renderMatchControl();
      }
      if (data?.deepLink?.code || data?.deepLink?.lobbyId) {
        els.matchDeeplinkTag.hidden = false;
      }
    } catch { /* ignore */ }
  }

  async function launchActiveLobby() {
    const active = getActiveLobby();
    els.btnMatchLaunch.disabled = true;
    els.btnMatchLaunchLabel.textContent = 'STARTE FIFA 16…';
    try {
      const res = await api.matchRequest('POST', '/api/launch-match', active ? { lobbyId: active.id, lobbyCode: active.code } : {});
      if (res?.ok) {
        showToast('FIFA 16 gestartet & Kader-Paket synchronisiert!', 'ok');
        if (res.status) {
          state.matchStatus = res.status;
          renderMatchControl();
        }
      } else {
        showToast(res?.error || 'Match-Start fehlgeschlagen.', 'error');
      }
    } finally {
      els.btnMatchLaunch.disabled = false;
      els.btnMatchLaunchLabel.textContent = 'MATCH STARTEN';
    }
  }

  els.btnMatchLaunch.addEventListener('click', launchActiveLobby);
  els.homeQuickLaunch.addEventListener('click', launchActiveLobby);
  els.homeOpenLobbyCtrl.addEventListener('click', () => switchTab('match'));
  els.homeMatchTabBtn.addEventListener('click', () => switchTab('match'));

  els.btnMatchDirect.addEventListener('click', async () => {
    if (!state.config.exeValid && !state.config.exePath) {
      showToast('Bitte wähle zuerst deine FIFA 16 .exe aus.', 'error');
      return;
    }
    els.btnMatchDirect.disabled = true;
    const prevLabel = els.btnMatchDirect.textContent;
    els.btnMatchDirect.textContent = 'STARTE FIFA 16…';
    try {
      const res = await api.matchRequest('POST', '/api/launch-match', {});
      if (res?.ok) {
        const parts = [`${state.config.exeName || 'FIFA 16'} gestartet`];
        if (res.borderlessConfig?.changed) parts.push('Borderless gesetzt');
        showToast(parts.join(' · '), 'ok');
        if (res.status) {
          state.matchStatus = res.status;
          renderMatchControl();
        }
      } else {
        showToast(res?.error || 'Direktstart fehlgeschlagen.', 'error');
      }
    } finally {
      els.btnMatchDirect.disabled = false;
      els.btnMatchDirect.textContent = prevLabel;
    }
  });

  async function saveQuickToggle(key, value) {
    const patch = { [key]: Boolean(value) };
    const next = await api.configSet(patch);
    state.config = { ...state.config, ...next };
    await api.matchRequest('POST', '/api/config', patch);
    renderConfig();
  }

  els.quickParsec?.addEventListener('change', (e) => saveQuickToggle('autoOpenParsec', e.target.checked));
  els.quickBorderless?.addEventListener('change', (e) => saveQuickToggle('borderlessFullscreen', e.target.checked));
  els.quickOcr?.addEventListener('change', (e) => saveQuickToggle('autoDetectResult', e.target.checked));

  els.btnMatchRefresh.addEventListener('click', refreshMatchBootstrap);

  els.matchRoomCodeBtn.addEventListener('click', async () => {
    const code = els.matchRoomCodeVal.textContent;
    if (navigator.clipboard && code) {
      await navigator.clipboard.writeText(code).catch(() => {});
      showToast(`Raumcode ${code} kopiert.`, 'ok');
    }
  });

  async function toggleOverlay() {
    const running = Boolean(state.matchStatus?.overlay?.running);
    const res = await api.matchRequest('POST', running ? '/api/overlay/stop' : '/api/overlay/start', {});
    if (res?.ok) {
      showToast(running ? 'In-Game Overlay beendet.' : 'In-Game Overlay gestartet.', 'ok');
      await refreshMatchBootstrap();
    } else {
      showToast(res?.error || 'Overlay-Aktion fehlgeschlagen.', 'error');
    }
  }

  els.btnTopOverlay.addEventListener('click', toggleOverlay);
  els.btnMatchOverlay.addEventListener('click', toggleOverlay);

  els.btnMatchBorderless.addEventListener('click', async () => {
    const res = await api.matchRequest('POST', '/api/fifa16/borderless', { saveConfig: true });
    showToast(res?.ok ? 'FIFA 16 auf Borderless-Fullscreen gesetzt.' : (res?.error || 'fifasetup.ini nicht gefunden.'), res?.ok ? 'ok' : 'error');
  });

  els.btnMatchSyncDb.addEventListener('click', async () => {
    const res = await api.matchRequest('POST', '/api/fifa16/sync-db', {});
    showToast(res?.ok ? 'FIFA 16 Datenbank-Sync angestoßen.' : (res?.error || 'Sync fehlgeschlagen.'), res?.ok ? 'ok' : 'error');
  });

  els.btnMatchRestoreKo.addEventListener('click', async () => {
    const res = await api.matchRequest('POST', '/api/quick-kickoff/restore', {});
    showToast(res?.ok ? 'Quick-Kickoff zurückgesetzt.' : (res?.error || 'Zurücksetzen fehlgeschlagen.'), res?.ok ? 'ok' : 'error');
  });

  els.btnSideHome.addEventListener('click', () => {
    state.resultSide = 'home';
    els.btnSideHome.classList.add('is-active');
    els.btnSideAway.classList.remove('is-active');
  });
  els.btnSideAway.addEventListener('click', () => {
    state.resultSide = 'away';
    els.btnSideAway.classList.add('is-active');
    els.btnSideHome.classList.remove('is-active');
  });

  els.btnMatchScanOcr.addEventListener('click', async () => {
    const active = getActiveLobby();
    const res = await api.matchRequest('POST', '/api/scan-result', {
      lobbyId: active?.id || '',
      autoSubmit: false,
      requireEndscreen: false,
    });
    if (res?.detected) {
      els.inputScoreHome.value = res.homeScore;
      els.inputScoreAway.value = res.awayScore;
      showToast(`Ergebnis erkannt: ${res.homeScore} : ${res.awayScore}`, 'ok');
    } else {
      showToast(res?.error || 'Kein eindeutiges Ergebnis im Bild erkannt.', 'error');
    }
  });

  els.matchResultForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const active = getActiveLobby();
    if (!active) {
      showToast('Keine aktive Match-Lobby ausgewählt.', 'error');
      return;
    }
    const managerTeamId = state.resultSide === 'away' ? active.awayTeamId : active.homeTeamId;
    const res = await api.matchRequest('POST', '/api/submit-result', {
      lobbyId: active.id,
      homeScore: els.inputScoreHome.value,
      awayScore: els.inputScoreAway.value,
      scorersNote: els.inputScorersNote.value.trim(),
      managerTeamId,
    });
    if (res?.ok) {
      showToast(res.finalized ? 'Ergebnis final eingetragen!' : 'Ergebnis übermittelt — warte auf Bestätigung.', 'ok');
      if (res.status) {
        state.matchStatus = res.status;
        renderMatchControl();
      }
    } else {
      showToast(res?.error || 'Ergebnis konnte nicht gemeldet werden.', 'error');
    }
  });

  // ---- Home & Karriere Navigation ----
  els.homePlayBtn.addEventListener('click', () => switchTab('karriere'));
  els.homeBrowserBtn.addEventListener('click', () => api?.openWebapp?.());
  els.btnKarriereExternal.addEventListener('click', () => api?.openWebapp?.());
  els.btnKarriereReload.addEventListener('click', () => syncWebappViewBounds(true));

  // ---- Startup Bootstrap ----
  async function runBootstrap() {
    if (!api) {
      els.statusLine.textContent = 'Launcher-IPC nicht verfügbar (nur im Electron-Modus).';
      return;
    }
    els.homePlayBtn.disabled = true;
    els.statusLine.textContent = 'Start-Pipeline läuft…';
    ['version', 'server', 'sync', 'ready'].forEach((s) => setStage(s, 'running', 'Prüfe…'));

    const results = await api.bootstrap();
    if (results?.error) {
      els.statusLine.textContent = `Fehler: ${results.error}`;
      return;
    }
    for (const [stage, res] of Object.entries(results || {})) {
      const status = res.ok ? (res.soft ? 'soft' : 'done') : 'error';
      setStage(stage, status, res.line || '');
    }
    const allOk = Object.values(results || {}).every((r) => r.ok);
    state.bootDone = true;
    els.homePlayBtn.disabled = !allOk;
    els.statusLine.textContent = allOk ? 'Alle Systeme bereit.' : 'Setup unvollständig — prüfe die Start-Pipeline.';

    hideUpdateProgressSoon();
    await Promise.all([
      loadUnifiedConfig(),
      refreshVersion(),
      refreshAuthMe(),
      refreshMatchBootstrap(),
    ]);
  }

  if (api?.onProgress) {
    api.onProgress((p) => {
      if (!p) return;
      setStage(p.stage, p.status, p.result?.line || '');
    });
  }

  if (api?.onUpdateProgress) {
    api.onUpdateProgress((p) => {
      if (!p) return;
      const pct = Math.max(state.updatePct, Number(p.percent) || 0);
      setUpdateProgress(pct, p.label || '');
    });
  }

  if (api?.onDeepLink) {
    api.onDeepLink(() => {
      els.matchDeeplinkTag.hidden = false;
      switchTab('match');
      refreshMatchBootstrap();
      showToast('Match-Link empfangen — Match Control geöffnet.', 'ok');
    });
  }

  // ---- Glass Blur DropdownMenu upgrade for all <select> elements ----
  const CHEV_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
  const CHK_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';
  let activeMenu = null;

  function closeLauncherDropdown(immediate = false) {
    if (!activeMenu) return;
    const { menu, wrapper, trigger, cleanup } = activeMenu;
    activeMenu = null;
    cleanup();
    wrapper.classList.remove('is-open');
    trigger.setAttribute('aria-expanded', 'false');
    if (immediate) menu.remove();
    else {
      menu.classList.add('is-closing');
      window.setTimeout(() => menu.remove(), 220);
    }
  }

  function mountLauncherDropdowns() {
    document.querySelectorAll('select').forEach((sel) => {
      if (sel.dataset.rbReady === '1') return;
      sel.dataset.rbReady = '1';
      sel.classList.add('rb-select-native');
      const wrap = document.createElement('div');
      wrap.className = 'rb-dd';
      const trigger = document.createElement('button');
      trigger.type = 'button';
      trigger.className = 'rb-dd-trigger';
      trigger.setAttribute('aria-expanded', 'false');
      const lbl = document.createElement('span');
      const chev = document.createElement('span');
      chev.className = 'rb-dd-chev-wrap';
      chev.innerHTML = CHEV_SVG;
      const syncLbl = () => {
        const opt = sel.selectedOptions?.[0] || sel.options?.[sel.selectedIndex] || sel.options?.[0];
        lbl.textContent = (opt?.textContent || '').trim() || 'Auswählen';
      };
      syncLbl();
      trigger.append(lbl, chev);
      wrap.appendChild(trigger);
      sel.after(wrap);

      trigger.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (activeMenu?.select === sel) {
          closeLauncherDropdown(false);
          return;
        }
        closeLauncherDropdown(true);
        const menu = document.createElement('div');
        menu.className = 'rb-dd-menu';
        Array.from(sel.options).forEach((opt, idx) => {
          const item = document.createElement('button');
          item.type = 'button';
          item.className = 'rb-dd-item';
          const selected = opt.value === sel.value;
          if (selected) item.classList.add('is-selected');
          item.style.setProperty('--rb-dd-idx', String(Math.min(idx, 10)));
          const ico = document.createElement('span');
          ico.className = 'rb-dd-item-ico';
          ico.innerHTML = selected ? CHK_SVG : '';
          const txt = document.createElement('span');
          txt.textContent = opt.textContent || '';
          item.append(ico, txt);
          item.addEventListener('click', (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            sel.value = opt.value;
            syncLbl();
            sel.dispatchEvent(new Event('change', { bubbles: true }));
            closeLauncherDropdown(false);
          });
          menu.appendChild(item);
        });
        document.body.appendChild(menu);
        const r = trigger.getBoundingClientRect();
        menu.style.minWidth = `${Math.max(192, Math.round(r.width))}px`;
        menu.style.left = `${Math.round(r.left)}px`;
        menu.style.top = `${Math.round(r.bottom + 6)}px`;
        wrap.classList.add('is-open');
        trigger.setAttribute('aria-expanded', 'true');
        const onOut = (ev) => {
          if (!menu.contains(ev.target) && !wrap.contains(ev.target)) closeLauncherDropdown(false);
        };
        const onEsc = (ev) => {
          if (ev.key === 'Escape') closeLauncherDropdown(false);
        };
        window.setTimeout(() => {
          document.addEventListener('pointerdown', onOut, true);
          document.addEventListener('keydown', onEsc, true);
        }, 0);
        activeMenu = {
          select: sel,
          menu,
          wrapper: wrap,
          trigger,
          cleanup: () => {
            document.removeEventListener('pointerdown', onOut, true);
            document.removeEventListener('keydown', onEsc, true);
          },
        };
      });
      sel.addEventListener('change', syncLbl);
    });
  }

  mountLauncherDropdowns();

  // Periodic background sync when running in Electron
  if (api) {
    runBootstrap().then(() => mountLauncherDropdowns());
    window.setInterval(() => {
      refreshMatchBootstrap();
    }, 5000);
  }
})();
