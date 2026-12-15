// SuperLeague Unified Launcher — Electron main process.
// Epic-Games-style desktop shell: maximized responsive window, automatic Git / Web updates
// on startup, shared-session embedded Karriere WebApp (WebContentsView), native Auth bridge,
// and integrated FIFA 16 Match Control (:3777) + Career Server (:3000) in one process.

import {
  app,
  BrowserWindow,
  WebContentsView,
  dialog,
  ipcMain,
  Menu,
  Tray,
  nativeImage,
  session,
  shell,
} from 'electron';
import { appendFile, copyFile, mkdir, writeFile } from 'node:fs/promises';
import { appendFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Boot diagnostics: written to TEMP so a main-process crash is always traceable.
const bootLogPath = path.join(process.env.TEMP || process.cwd(), 'sl-launcher-boot.log');
function bootLog(line) {
  try { appendFileSync(bootLogPath, `[${new Date().toISOString()}] ${line}\n`); } catch { /* best effort */ }
}
process.on('uncaughtException', (error) => bootLog(`uncaught: ${error?.stack || error}`));
process.on('unhandledRejection', (error) => bootLog(`rejection: ${error?.stack || error}`));
bootLog('main module evaluated');

import {
  DEFAULT_LAUNCHER_PORT,
  DEFAULT_WEBAPP_URL,
  loadConfig,
  saveConfig,
  validateWebappUrl,
} from '../launcher-core.mjs';
import {
  createLauncherServer,
  forwardDeepLinkToRunningLauncher,
} from '../launcher-server.mjs';
import { createCareerServer } from '../../src/career-server.mjs';
import { createStageRunner } from '../stages.mjs';
import {
  checkRemoteVersion,
  checkWebRelease,
  formatVersionLine,
} from '../version-core.mjs';

app.setName('Super League Launcher');
// esbuild emits CJS: import.meta.url is undefined there — __filename wins in the bundle.
const currentModulePath = typeof __filename !== 'undefined' && __filename
  ? __filename
  : fileURLToPath(import.meta.url);
const bundleDir = path.dirname(currentModulePath);
const userDataDir = app.getPath('userData');
const liveWebDir = path.join(userDataDir, 'webapp-live');
const configPath = path.join(userDataDir, 'launcher-config.json');
const logPath = path.join(userDataDir, 'launcher.log');
const BUILD_REPO = process.env.SL_BUILD_REPO || '';

const ALLOWED_MATCH_PATHS = new Set([
  '/api/bootstrap',
  '/api/refresh',
  '/api/pick-exe',
  '/api/config',
  '/api/register-protocol',
  '/api/launch-match',
  '/api/fifa16/sync-db',
  '/api/fifa16/borderless',
  '/api/overlay/start',
  '/api/overlay/stop',
  '/api/scan-result',
  '/api/submit-result',
  '/api/quick-kickoff/restore',
  '/api/online-tunnel/start',
  '/api/online-tunnel/stop',
  '/api/club-branding',
  '/api/deeplink',
]);

let mainWindow = null;
let webappView = null;
let webappViewAttached = false;
let webappLoadedUrl = '';
let httpServer = null;
let matchLauncherServer = null;
let matchLauncherToken = '';
let serverStartedByLauncher = false;
let configCache = null;
let pendingDeepLink = '';

function log(line) {
  const text = `[${new Date().toISOString()}] ${line}\n`;
  appendFile(logPath, text, 'utf8').catch(() => {});
}

async function readConfig() {
  if (!configCache) {
    configCache = await loadConfig(configPath);
    if (!configCache.repoPath && BUILD_REPO && existsSync(BUILD_REPO)) {
      configCache = await saveConfig(configPath, { ...configCache, repoPath: BUILD_REPO });
    }
  }
  return configCache;
}

async function writeConfig(next) {
  configCache = await saveConfig(configPath, next);
  return configCache;
}

async function seedConfigOnce() {
  await mkdir(userDataDir, { recursive: true });
  if (existsSync(configPath)) return;
  const repoConfig = BUILD_REPO ? path.join(BUILD_REPO, 'launcher', 'config.json') : '';
  if (repoConfig && existsSync(repoConfig)) {
    try {
      await copyFile(repoConfig, configPath);
      log(`config seeded from ${repoConfig}`);
      return;
    } catch { /* fall through to default */ }
  }
  await writeFile(configPath, `${JSON.stringify({ exePath: '', webappUrl: DEFAULT_WEBAPP_URL, repoPath: BUILD_REPO }, null, 2)}\n`, 'utf8');
}

function resolveRepoDir(config) {
  const candidate = (config?.repoPath || '').trim();
  if (candidate && existsSync(path.join(candidate, 'src', 'career-server.mjs'))) return candidate;
  if (BUILD_REPO && existsSync(path.join(BUILD_REPO, 'src', 'career-server.mjs'))) return BUILD_REPO;
  return '';
}

function resolveWebappRoot(repoDir) {
  if (repoDir && existsSync(path.join(repoDir, 'index.html')) && existsSync(path.join(repoDir, 'src', 'career-server.mjs'))) {
    return repoDir;
  }
  if (existsSync(path.join(liveWebDir, 'index.html')) && existsSync(path.join(liveWebDir, 'src', 'career-server.mjs'))) {
    return liveWebDir;
  }
  return path.resolve(bundleDir, '..', '..');
}

function dataDir() {
  return path.join(userDataDir, 'runtime-data');
}

async function startWebappServerInProcess(repoDir, webappUrl) {
  try {
    await mkdir(dataDir(), { recursive: true });
    const serverRoot = resolveWebappRoot(repoDir);
    const server = createCareerServer({
      root: serverRoot,
      statePath: path.join(dataDir(), 'shared-state.json'),
      resultsPath: path.join(dataDir(), 'results-autosave.json'),
      authPath: path.join(dataDir(), 'accounts.json'),
    });
    const urlCheck = validateWebappUrl(webappUrl);
    const port = urlCheck.valid ? Number(new URL(urlCheck.url).port || 3000) : 3000;
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, '0.0.0.0', () => resolve());
    });
    httpServer = server;
    serverStartedByLauncher = true;
    const selfStatus = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(3000) }).then((r) => r.status).catch(() => 0);
    bootLog(`serverRoot=${serverRoot} selfRootStatus=${selfStatus}`);
    log(`webapp server started in-process on :${port} from ${serverRoot}`);
    return { ok: true, serverRoot };
  } catch (error) {
    log(`server start failed: ${String(error?.message || error)}`);
    return { ok: false, error: String(error?.message || error).slice(0, 160) };
  }
}

function stopWebappServerInProcess({ keepMatchServer = false } = {}) {
  if (httpServer) {
    try {
      if (typeof httpServer.closeAllConnections === 'function') httpServer.closeAllConnections();
      httpServer.close();
    } catch { /* ignore */ }
    httpServer = null;
    serverStartedByLauncher = false;
  }
  if (!keepMatchServer && matchLauncherServer) {
    try {
      if (typeof matchLauncherServer.closeAllConnections === 'function') matchLauncherServer.closeAllConnections();
      matchLauncherServer.close();
    } catch { /* ignore */ }
    matchLauncherServer = null;
    matchLauncherToken = '';
  }
}

function resolveMatchLauncherUiDir() {
  const packagedUi = path.resolve(bundleDir, '..', 'ui');
  if (existsSync(path.join(packagedUi, 'index.html'))) return packagedUi;
  if (BUILD_REPO) {
    const repoUi = path.join(BUILD_REPO, 'launcher', 'ui');
    if (existsSync(path.join(repoUi, 'index.html'))) return repoUi;
  }
  return packagedUi;
}

async function pickExeWithElectronDialog() {
  try {
    const res = await dialog.showOpenDialog(mainWindow || undefined, {
      title: 'Super League — FIFA 16 Spiel-EXE wählen',
      filters: [{ name: 'FIFA 16 / Executable (*.exe)', extensions: ['exe'] }],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths?.[0]) {
      return { cancelled: true, exePath: '' };
    }
    return { cancelled: false, exePath: res.filePaths[0] };
  } catch (error) {
    return { cancelled: true, error: String(error?.message || error) };
  }
}

async function ensureMatchLauncherServer(deepLinkUrl = '') {
  const baseUrl = `http://127.0.0.1:${DEFAULT_LAUNCHER_PORT}`;
  if (matchLauncherServer && matchLauncherToken) {
    if (deepLinkUrl) {
      await fetch(`${baseUrl}/api/deeplink`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-launcher-token': matchLauncherToken,
        },
        body: JSON.stringify({ url: deepLinkUrl }),
        signal: AbortSignal.timeout(2500),
      }).catch(() => {});
    }
    return { url: baseUrl, token: matchLauncherToken };
  }

  const forwarded = await forwardDeepLinkToRunningLauncher({
    port: DEFAULT_LAUNCHER_PORT,
    url: deepLinkUrl,
  });
  if (forwarded.running) {
    try {
      const bootRes = await fetch(`${baseUrl}/api/bootstrap`, { signal: AbortSignal.timeout(2500) });
      const bootJson = await bootRes.json();
      if (bootJson?.token) matchLauncherToken = bootJson.token;
    } catch { /* ignore */ }
    return { url: baseUrl, token: matchLauncherToken };
  }

  const squadPacksDir = path.join(dataDir(), 'squad-packs');
  await mkdir(squadPacksDir, { recursive: true });
  const srv = createLauncherServer({
    configPath,
    uiDir: resolveMatchLauncherUiDir(),
    squadPacksDir,
    initialDeepLink: deepLinkUrl || null,
    pickExe: pickExeWithElectronDialog,
    registerProtocol: async () => {
      const ok = app.setAsDefaultProtocolClient('superleague');
      return { ok, protocolRegistered: ok };
    },
    isProtocolRegistered: async () => app.isDefaultProtocolClient('superleague'),
  });
  await new Promise((resolve, reject) => {
    srv.once('error', reject);
    srv.listen(DEFAULT_LAUNCHER_PORT, '127.0.0.1', () => resolve());
  });
  matchLauncherServer = srv;
  matchLauncherToken = srv.launcherToken || '';
  log(`match launcher server started in-process on :${DEFAULT_LAUNCHER_PORT}`);
  return { url: baseUrl, token: matchLauncherToken };
}

async function callMatchLauncherApi(method, pathname, body = null) {
  if (!ALLOWED_MATCH_PATHS.has(pathname)) {
    return { ok: false, error: 'Ungültiger Match-Launcher-Pfad.' };
  }
  const { url, token } = await ensureMatchLauncherServer();
  const upperMethod = String(method || 'GET').toUpperCase();
  const headers = { accept: 'application/json' };
  if (token) headers['x-launcher-token'] = token;
  if (upperMethod === 'POST') headers['content-type'] = 'application/json';
  const res = await fetch(`${url}${pathname}`, {
    method: upperMethod,
    headers,
    ...(upperMethod === 'POST' ? { body: JSON.stringify(body && typeof body === 'object' ? body : {}) } : {}),
    signal: AbortSignal.timeout(pathname === '/api/launch-match' ? 125_000 : 30_000),
  });
  const payload = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
  if (pathname === '/api/config' && payload?.ok && payload?.config) {
    configCache = null;
  }
  return payload;
}

function handleDeepLinkInLauncher(deepLinkUrl) {
  if (!deepLinkUrl) return;
  pendingDeepLink = deepLinkUrl;
  ensureMatchLauncherServer(deepLinkUrl).catch(() => {});
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    mainWindow.webContents.send('launcher:deep-link', deepLinkUrl);
  }
}

function ensureWebappView() {
  if (!mainWindow || mainWindow.isDestroyed()) return null;
  if (webappView) return webappView;
  webappView = new WebContentsView({
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  webappView.setBackgroundColor('#02050d');
  webappView.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('superleague://')) {
      handleDeepLinkInLauncher(url);
      return { action: 'deny' };
    }
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });
  webappView.webContents.on('will-navigate', (event, url) => {
    if (url.startsWith('superleague://')) {
      event.preventDefault();
      handleDeepLinkInLauncher(url);
    }
  });
  mainWindow.contentView.addChildView(webappView);
  webappViewAttached = true;
  webappView.setVisible(false);
  return webappView;
}

function sanitizeBounds(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const x = Math.max(0, Math.round(Number(raw.x) || 0));
  const y = Math.max(0, Math.round(Number(raw.y) || 0));
  const width = Math.max(200, Math.round(Number(raw.width) || 0));
  const height = Math.max(150, Math.round(Number(raw.height) || 0));
  return { x, y, width, height };
}

function hideWebappView() {
  if (!webappView) return;
  try {
    webappView.setVisible(false);
  } catch { /* ignore */ }
}

async function getSessionCookieHeader(targetUrl) {
  try {
    const cookies = await session.defaultSession.cookies.get({ url: targetUrl, name: 'sl_session' });
    if (cookies.length > 0 && cookies[0].value) {
      return `sl_session=${encodeURIComponent(cookies[0].value)}`;
    }
  } catch { /* ignore */ }
  return '';
}

async function persistSessionCookie(targetUrl, token) {
  if (!token) return;
  const origin = new URL(targetUrl).origin;
  await session.defaultSession.cookies.set({
    url: origin,
    name: 'sl_session',
    value: token,
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    expirationDate: Math.floor(Date.now() / 1000) + 30 * 86400,
  });
}

async function clearSessionCookie(targetUrl) {
  try {
    const origin = new URL(targetUrl).origin;
    await session.defaultSession.cookies.remove(origin, 'sl_session');
  } catch { /* ignore */ }
}

function createStageCtx(onUpdateProgress = null) {
  return readConfig().then((config) => {
    const repoDir = resolveRepoDir(config);
    const webappUrl = config.webappUrl || DEFAULT_WEBAPP_URL;
    return {
      repoDir,
      liveWebDir: repoDir ? '' : liveWebDir,
      autoUpdateOnStart: config.autoUpdateOnStart !== false,
      webappUrl,
      exePath: config.exePath || '',
      onUpdateProgress,
      spawnServer: (dir) => startWebappServerInProcess(dir, webappUrl),
      registerProtocol: async () => {
        const ok = app.setAsDefaultProtocolClient('superleague');
        return { ok };
      },
    };
  });
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1080,
    minHeight: 680,
    backgroundColor: '#02050d',
    autoHideMenuBar: true,
    show: false,
    title: 'Super League Launcher',
    webPreferences: {
      preload: path.join(bundleDir, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  mainWindow.removeMenu();
  mainWindow.once('ready-to-show', () => {
    mainWindow.maximize();
    mainWindow.show();
    if (pendingDeepLink) {
      mainWindow.webContents.send('launcher:deep-link', pendingDeepLink);
    }
  });
  mainWindow.loadFile(path.join(bundleDir, 'ui', 'index.html'));
  mainWindow.on('close', (event) => {
    if (!app.isQuiting && process.platform === 'win32') {
      event.preventDefault();
      hideWebappView();
      mainWindow.hide();
      ensureTray();
      bootLog('window hidden to tray — server keeps running');
    }
  });
  mainWindow.on('closed', () => {
    webappView = null;
    webappViewAttached = false;
    mainWindow = null;
  });
}

let tray = null;

function ensureTray() {
  if (tray) return tray;
  const iconPath = path.join(bundleDir, 'ui', 'assets', 'super-league-stadium.jpg');
  const image = nativeImage.createFromPath(iconPath);
  tray = new Tray(image.isEmpty() ? nativeImage.createEmpty() : image.resize({ width: 16, height: 16 }));
  tray.setToolTip('Super League Launcher — Server aktiv');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Launcher öffnen', click: () => { mainWindow?.show(); mainWindow?.focus(); } },
    { type: 'separator' },
    { label: 'Beenden (stoppt Server)', click: () => { app.isQuiting = true; stopWebappServerInProcess(); app.quit(); } },
  ]));
  tray.on('click', () => { mainWindow?.show(); mainWindow?.focus(); });
  return tray;
}

async function bootstrap() {
  const sendUpdateProgress = (payload) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('launcher:update-progress', payload);
    }
  };
  const ctx = await createStageCtx(sendUpdateProgress);
  const runner = createStageRunner(ctx);
  const results = await runner.runAll((progress) => {
    mainWindow?.webContents.send('launcher:progress', progress);
  });
  try {
    await ensureMatchLauncherServer(pendingDeepLink);
  } catch (error) {
    log(`match launcher boot warning: ${String(error?.message || error)}`);
  }
  mainWindow?.webContents.send('launcher:bootstrap-done', results);
  return results;
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('before-quit', () => {
    app.isQuiting = true;
    stopWebappServerInProcess();
  });
  app.on('second-instance', (_event, argv) => {
    const deepLink = argv.find((arg) => typeof arg === 'string' && arg.startsWith('superleague://'));
    if (deepLink) {
      handleDeepLinkInLauncher(deepLink);
      return;
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    bootLog('app ready');
    await seedConfigOnce();
    bootLog('config seeded');

    const initialDeepLink = process.argv.find((arg) => typeof arg === 'string' && arg.startsWith('superleague://'));
    if (initialDeepLink) pendingDeepLink = initialDeepLink;

    createMainWindow();
    bootLog('main window created');

    ipcMain.handle('launcher:bootstrap', async () => {
      try {
        return await bootstrap();
      } catch (error) {
        log(`bootstrap failed: ${String(error?.message || error)}`);
        return { error: String(error?.message || error) };
      }
    });

    ipcMain.handle('launcher:config:get', async () => {
      const config = await readConfig();
      return {
        ...config,
        autoUpdateOnStart: config.autoUpdateOnStart !== false,
        repoValid: Boolean(resolveRepoDir(config)),
        protocolRegistered: app.isDefaultProtocolClient('superleague'),
      };
    });

    ipcMain.handle('launcher:config:set', async (_event, patch) => {
      const current = await readConfig();
      const next = await writeConfig({ ...current, ...(patch && typeof patch === 'object' ? patch : {}) });
      if (patch?.webappUrl && patch.webappUrl !== current.webappUrl) {
        webappLoadedUrl = '';
      }
      return {
        ...next,
        autoUpdateOnStart: next.autoUpdateOnStart !== false,
        repoValid: Boolean(resolveRepoDir(next)),
        protocolRegistered: app.isDefaultProtocolClient('superleague'),
      };
    });

    ipcMain.handle('launcher:pick-exe', async () => {
      const picked = await pickExeWithElectronDialog();
      if (picked.cancelled || !picked.exePath) return picked;
      const current = await readConfig();
      const next = await writeConfig({ ...current, exePath: picked.exePath });
      return { ...picked, config: next };
    });

    ipcMain.handle('launcher:version:check', async () => {
      const config = await readConfig();
      const repoDir = resolveRepoDir(config);
      if (repoDir) {
        const check = await checkRemoteVersion(repoDir, {});
        return { check, line: formatVersionLine(check), mode: 'git' };
      }
      const check = await checkWebRelease({ liveWebDir });
      return { check, line: formatVersionLine(check), mode: 'web' };
    });

    ipcMain.handle('launcher:update:run', async () => {
      const sendUpdateProgress = (percent, label) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('launcher:update-progress', { percent, label });
        }
      };
      try {
        const config = await readConfig();
        const repoDir = resolveRepoDir(config);
        sendUpdateProgress(5, 'Starte Update…');
        const result = await createStageRunner({
          repoDir,
          liveWebDir: repoDir ? '' : liveWebDir,
        }).runUpdate({
          autoStash: true,
          onProgress: ({ percent, label }) => sendUpdateProgress(percent, label),
        });
        if (result.ok && serverStartedByLauncher) {
          sendUpdateProgress(92, 'Starte lokalen Server neu…');
          stopWebappServerInProcess({ keepMatchServer: true });
          const restart = await startWebappServerInProcess(repoDir, config.webappUrl || DEFAULT_WEBAPP_URL);
          if (webappView && webappLoadedUrl) {
            webappView.webContents.reload();
          }
          sendUpdateProgress(100, 'Update abgeschlossen!');
          return { ...result, restarted: Boolean(restart.ok) };
        }
        if (result.ok) {
          sendUpdateProgress(100, 'Update abgeschlossen!');
        }
        return result;
      } catch (error) {
        log(`update failed: ${String(error?.message || error)}`);
        return { ok: false, reason: 'exception', error: String(error?.message || error).slice(0, 180) };
      }
    });

    // Embedded WebContentsView for the "Karriere" tab inside the unified window
    ipcMain.handle('launcher:webapp:view', async (_event, payload = {}) => {
      try {
        if (!payload.visible) {
          hideWebappView();
          return { ok: true, visible: false };
        }
        const config = await readConfig();
        const urlCheck = validateWebappUrl(payload.url || config.webappUrl || DEFAULT_WEBAPP_URL);
        if (!urlCheck.valid) return { ok: false, error: urlCheck.error };

        const view = ensureWebappView();
        if (!view) return { ok: false, error: 'Hauptfenster nicht bereit.' };
        if (!webappViewAttached && mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.contentView.addChildView(view);
          webappViewAttached = true;
        }
        const bounds = sanitizeBounds(payload.bounds);
        if (bounds) view.setBounds(bounds);
        view.setVisible(true);
        if (payload.forceReload || webappLoadedUrl !== urlCheck.url) {
          webappLoadedUrl = urlCheck.url;
          await view.webContents.loadURL(urlCheck.url);
        }
        return { ok: true, visible: true, url: urlCheck.url };
      } catch (error) {
        return { ok: false, error: String(error?.message || error).slice(0, 160) };
      }
    });

    ipcMain.handle('launcher:webapp:open', async () => {
      const config = await readConfig();
      const target = config.webappUrl || DEFAULT_WEBAPP_URL;
      const check = validateWebappUrl(target);
      if (!check.valid) return { ok: false, error: check.error };
      await shell.openExternal(check.url);
      return { ok: true };
    });

    ipcMain.handle('launcher:open-external', async (_event, url) => {
      const check = validateWebappUrl(String(url || ''));
      if (!check.valid) return { ok: false, error: check.error };
      await shell.openExternal(check.url);
      return { ok: true };
    });

    // Manager Auth bridge sharing session cookies with WebContentsView
    ipcMain.handle('launcher:auth:me', async () => {
      try {
        const config = await readConfig();
        const urlCheck = validateWebappUrl(config.webappUrl || DEFAULT_WEBAPP_URL);
        if (!urlCheck.valid) return { ok: false, error: urlCheck.error };
        const cookieHeader = await getSessionCookieHeader(urlCheck.url);
        const res = await fetch(`${urlCheck.url}/api/auth/me`, {
          method: 'GET',
          headers: {
            accept: 'application/json',
            ...(cookieHeader ? { cookie: cookieHeader } : {}),
          },
          signal: AbortSignal.timeout(4000),
        });
        const data = await res.json();
        return data;
      } catch (error) {
        return { ok: false, error: String(error?.message || error).slice(0, 140) };
      }
    });

    ipcMain.handle('launcher:auth:login', async (_event, { username, password } = {}) => {
      try {
        const config = await readConfig();
        const urlCheck = validateWebappUrl(config.webappUrl || DEFAULT_WEBAPP_URL);
        if (!urlCheck.valid) return { ok: false, error: urlCheck.error };
        const res = await fetch(`${urlCheck.url}/api/auth/login`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify({ username, password }),
          signal: AbortSignal.timeout(5000),
        });
        const data = await res.json();
        if (res.ok && data?.ok && data?.token) {
          await persistSessionCookie(urlCheck.url, data.token);
          if (webappView && webappLoadedUrl) webappView.webContents.reload();
        }
        return data;
      } catch (error) {
        return { ok: false, error: 'WebApp nicht erreichbar für Anmeldung.' };
      }
    });

    ipcMain.handle('launcher:auth:register', async (_event, { username, password } = {}) => {
      try {
        const config = await readConfig();
        const urlCheck = validateWebappUrl(config.webappUrl || DEFAULT_WEBAPP_URL);
        if (!urlCheck.valid) return { ok: false, error: urlCheck.error };
        const res = await fetch(`${urlCheck.url}/api/auth/register`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify({ username, password }),
          signal: AbortSignal.timeout(5000),
        });
        const data = await res.json();
        if (res.ok && data?.ok && data?.token) {
          await persistSessionCookie(urlCheck.url, data.token);
          if (webappView && webappLoadedUrl) webappView.webContents.reload();
        }
        return data;
      } catch {
        return { ok: false, error: 'WebApp nicht erreichbar für Registrierung.' };
      }
    });

    ipcMain.handle('launcher:auth:logout', async () => {
      try {
        const config = await readConfig();
        const urlCheck = validateWebappUrl(config.webappUrl || DEFAULT_WEBAPP_URL);
        if (!urlCheck.valid) return { ok: false, error: urlCheck.error };
        const cookieHeader = await getSessionCookieHeader(urlCheck.url);
        await fetch(`${urlCheck.url}/api/auth/logout`, {
          method: 'POST',
          headers: {
            accept: 'application/json',
            ...(cookieHeader ? { cookie: cookieHeader } : {}),
          },
          signal: AbortSignal.timeout(3000),
        }).catch(() => {});
        await clearSessionCookie(urlCheck.url);
        if (webappView && webappLoadedUrl) webappView.webContents.reload();
        return { ok: true };
      } catch (error) {
        return { ok: false, error: String(error?.message || error).slice(0, 140) };
      }
    });

    // Unified Match Control IPC proxy to in-process :3777 launcher server
    ipcMain.handle('launcher:match:request', async (_event, { method = 'GET', pathname = '/api/bootstrap', body = null } = {}) => {
      try {
        return await callMatchLauncherApi(method, pathname, body);
      } catch (error) {
        return { ok: false, error: String(error?.message || error).slice(0, 160) };
      }
    });

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
    });
  });

  app.on('window-all-closed', () => {
    stopWebappServerInProcess();
    app.quit();
  });
}
