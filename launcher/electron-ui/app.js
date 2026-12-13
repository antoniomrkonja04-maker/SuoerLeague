// Launcher renderer (Electron): stage progress, version line, update flow, settings.
(() => {
  const api = window.slLauncher;

  const els = {
    versionLine: document.getElementById('version-line'),
    stageList: document.getElementById('stage-list'),
    updateRow: document.getElementById('update-row'),
    updateText: document.getElementById('update-text'),
    updateBtn: document.getElementById('update-btn'),
    startBtn: document.getElementById('start-btn'),
    statusLine: document.getElementById('status-line'),
    serverLine: document.getElementById('server-line'),
    syncLine: document.getElementById('sync-line'),
    viewHero: document.getElementById('view-hero'),
    viewSettings: document.getElementById('view-settings'),
    settingsToggle: document.getElementById('settings-toggle'),
    settingsBack: document.getElementById('settings-back'),
    settingsSave: document.getElementById('settings-save'),
    settingsStatus: document.getElementById('settings-status'),
    cfgRepo: document.getElementById('cfg-repo'),
    cfgExe: document.getElementById('cfg-exe'),
    cfgUrl: document.getElementById('cfg-url'),
  };

  const stageRows = new Map();
  els.stageList.querySelectorAll('.sl-stage').forEach((row) => {
    stageRows.set(row.dataset.stage, row);
  });

  function setStage(stage, status, line) {
    const row = stageRows.get(stage);
    if (!row) return;
    row.classList.remove('is-running', 'is-done', 'is-error');
    if (status === 'running') row.classList.add('is-running');
    if (status === 'done' || status === 'soft') row.classList.add('is-done');
    if (status === 'error') row.classList.add('is-error');
    const lineEl = row.querySelector('[data-line]');
    if (lineEl && line) lineEl.textContent = line;
  }

  function renderResults(results) {
    for (const [stage, result] of Object.entries(results || {})) {
      const status = result.ok ? (result.soft ? 'soft' : 'done') : 'error';
      setStage(stage, status, result.line || '');
      if (stage === 'server') {
        els.serverLine.textContent = result.ok
          ? `Server: ${result.started ? 'gestartet' : 'läuft'} · Ready`
          : 'Server: nicht erreichbar';
      }
      if (stage === 'sync') {
        els.syncLine.textContent = result.ok ? `Sync: ${result.soft ? 'übersprungen' : 'ok'}` : 'Sync: fehlgeschlagen';
      }
      if (stage === 'version' && result.check?.behind > 0) {
        els.updateRow.hidden = false;
        els.updateText.textContent = `${result.check.behind} Update${result.check.behind === 1 ? '' : 's'} verfügbar — ${result.check.local.hash} → ${result.check.remoteHash}`;
      }
    }
  }

  async function refreshVersion() {
    if (!api) return;
    try {
      const res = await api.versionCheck();
      els.versionLine.textContent = res.line || 'Version unbekannt';
      if (res.check?.ok && res.check.behind > 0) {
        els.updateRow.hidden = false;
        els.updateText.textContent = `${res.check.behind} Update${res.check.behind === 1 ? '' : 's'} verfügbar — ${res.check.local.hash} → ${res.check.remoteHash}`;
      }
    } catch {
      els.versionLine.textContent = 'Version unbekannt';
    }
  }

  async function bootstrap() {
    els.startBtn.disabled = true;
    els.statusLine.textContent = 'Setup läuft…';
    setStage('version', 'running', 'Prüfe…');
    setStage('server', 'running', 'Prüfe…');
    setStage('sync', 'running', 'Prüfe…');
    setStage('ready', 'running', 'Prüfe…');
    const results = await api.bootstrap();
    if (results?.error) {
      els.statusLine.textContent = `Fehler: ${results.error}`;
      return;
    }
    renderResults(results);
    const allOk = Object.values(results || {}).every((r) => r.ok);
    els.startBtn.disabled = !allOk;
    els.statusLine.textContent = allOk
      ? 'Bereit — Super League öffnen.'
      : 'Setup unvollständig — Details in den Schritten.';
    refreshVersion();
  }

  async function loadSettings() {
    if (!api) return;
    const config = await api.configGet();
    els.cfgRepo.value = config.repoPath || '';
    els.cfgExe.value = config.exePath || '';
    els.cfgUrl.value = config.webappUrl || '';
  }

  function showView(which) {
    els.viewHero.hidden = which !== 'hero';
    els.viewSettings.hidden = which !== 'settings';
  }

  els.settingsToggle.addEventListener('click', () => {
    loadSettings();
    els.settingsStatus.textContent = '';
    showView('settings');
  });
  els.settingsBack.addEventListener('click', () => showView('hero'));

  els.settingsSave.addEventListener('click', async () => {
    els.settingsStatus.textContent = 'Speichere…';
    const res = await api.configSet({
      repoPath: els.cfgRepo.value.trim(),
      exePath: els.cfgExe.value.trim(),
      webappUrl: els.cfgUrl.value.trim(),
    });
    els.settingsStatus.textContent = res.repoValid
      ? 'Gespeichert — Setup läuft neu.'
      : 'Gespeichert (Repository nicht gefunden — Version/Server degradiert).';
    bootstrap();
  });

  els.updateBtn.addEventListener('click', async () => {
    els.updateBtn.disabled = true;
    els.updateText.textContent = 'Update läuft…';
    const result = await api.updateRun();
    els.updateBtn.disabled = false;
    if (result.ok) {
      els.updateRow.hidden = true;
      bootstrap();
    } else {
      els.updateText.textContent = `Update fehlgeschlagen: ${result.error || result.reason || 'unbekannt'}`;
    }
  });

  els.startBtn.addEventListener('click', () => api.openWebapp());

  if (api?.onProgress) {
    api.onProgress((progress) => {
      setStage(progress.stage, progress.status, progress.result?.line || '');
    });
  }

  if (api) {
    bootstrap();
    loadSettings();
  } else {
    els.statusLine.textContent = 'Launcher-IPC nicht verfügbar (nur im Electron-Modus).';
  }
})();