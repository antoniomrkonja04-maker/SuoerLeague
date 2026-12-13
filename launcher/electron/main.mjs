// SuperLeague Launcher — Electron main process.
// Aurora-style shell: hero window, staged setup (version → server → sync → ready),
// in-process webapp server when none is running, deep-link protocol support.

import { app, BrowserWindow, ipcMain, shell } from 'electron';
import { appendFile, copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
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
  DEFAULT_WEBAPP_URL,
  loadConfig,
  saveConfig,
  validateWebappUrl,
} from '../launcher-core.mjs';
import { createCareerServer } from '../../src/career-server.mjs';
import { createStageRunner } from '../stages.mjs';
import { checkRemoteVersion, formatVersionLine } from '../version-core.mjs';

app.setName('Super League Launcher');
// esbuild emits CJS: import.meta.url is undefined there — __filename wins in the bundle.
const currentModulePath = typeof __filename !== 'undefined' && __filename
  ? __filename
  : fileURLToPath(import.meta.url);
const bundleDir = path.dirname(currentModulePath);
const userDataDir = app.getPath('userData');
const configPath = path.join(userDataDir, 'launcher-config.json');
const logPath = path.join(userDataDir, 'launcher.log');
const BUILD_REPO = process.env.SL_BUILD_REPO || '';

let mainWindow = null;
let webappWindow = null;
let httpServer = null;
let serverStartedByLauncher = false;
let configCache = null;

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

async function probeWebapp(webappUrl) {
  try {
    const res = await fetch(`${webappUrl.replace(/\/+$/, '')}/api/version`, { signal: AbortSignal.timeout(2000) });
    return res.ok;
  } catch {
    return false;
  }
}

// Self-contained mode: the career server + webapp statics live inside the
// bundle/asar, so the EXE runs without a repo or node_modules. State files go
// to userData; the repo (when present) is only used for git/version checks.
function dataDir() {
  return path.join(userDataDir, 'runtime-data');
}

async function startWebappServerInProcess(_repoDir, webappUrl) {
  try {
    await mkdir(dataDir(), { recursive: true });
    // Bundled career-server derives defaultRoot from its module dir — inside
    // the bundle that is launcher/dist-bundle, NOT the asar root. Pin it.
    const server = createCareerServer({
      root: path.resolve(path.dirname(currentModulePath), '..', '..'),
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
    const rootGuess = path.resolve(path.dirname(currentModulePath), '..', '..');
    const selfStatus = await fetch(`http://127.0.0.1:${port}/`).then((r) => r.status).catch(() => 0);
    bootLog(`serverRootGuess=${rootGuess} selfRootStatus=${selfStatus}`);
    log(`webapp server started in-process on :${port}`);
    return { ok: true };
  } catch (error) {
    log(`server start failed: ${String(error?.message || error)}`);
    return { ok: false, error: String(error?.message || error).slice(0, 160) };
  }
}

function stopWebappServerInProcess() {
  if (httpServer) {
    try {
      // Force-close keep-alive/SSE connections so the port frees immediately
      // (plain close() waits for open connections → EADDRINUSE on restart).
      if (typeof httpServer.closeAllConnections === 'function') httpServer.closeAllConnections();
      httpServer.close();
    } catch { /* ignore */ }
    httpServer = null;
    serverStartedByLauncher = false;
  }
}

function createStageCtx() {
  return readConfig().then((config) => {
    const repoDir = resolveRepoDir(config);
    return {
      repoDir,
      webappUrl: config.webappUrl || DEFAULT_WEBAPP_URL,
      exePath: config.exePath || '',
      spawnServer: (dir) => startWebappServerInProcess(dir, config.webappUrl || DEFAULT_WEBAPP_URL),
      registerProtocol: async () => {
        const ok = app.setAsDefaultProtocolClient('superleague');
        return { ok };
      },
    };
  });
}

function openWebappWindow(url) {
  const target = url || DEFAULT_WEBAPP_URL;
  if (webappWindow && !webappWindow.isDestroyed()) {
    webappWindow.loadURL(target);
    webappWindow.focus();
    return;
  }
  webappWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    backgroundColor: '#070b16',
    title: 'Super League',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  webappWindow.loadURL(target);
  webappWindow.on('closed', () => { webappWindow = null; });
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1040,
    height: 700,
    minWidth: 880,
    minHeight: 600,
    backgroundColor: '#070b16',
    show: false,
    title: 'Super League Launcher',
    webPreferences: {
      preload: path.join(bundleDir, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.loadFile(path.join(bundleDir, 'ui', 'index.html'));
  mainWindow.on('closed', () => { mainWindow = null; });
}

async function bootstrap() {
  const ctx = await createStageCtx();
  const runner = createStageRunner(ctx);
  const results = await runner.runAll((progress) => {
    mainWindow?.webContents.send('launcher:progress', progress);
  });
  mainWindow?.webContents.send('launcher:bootstrap-done', results);
  return results;
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    const deepLink = argv.find((arg) => typeof arg === 'string' && arg.startsWith('superleague://'));
    if (deepLink && mainWindow) {
      mainWindow.webContents.send('launcher:deep-link', deepLink);
      openWebappWindow(DEFAULT_WEBAPP_URL);
    }
    if (mainWindow) mainWindow.focus();
  });

  app.whenReady().then(async () => {
    bootLog('app ready');
    try {
      const resPath = process.resourcesPath || '(dev)';
      const asarIndex = path.join(resPath, 'app.asar', 'index.html');
      const data = await readFile(asarIndex).catch(() => null);
      bootLog(`resourcesPath=${resPath} asarIndex=${data ? `${data.length}b` : 'READ-FAILED'}`);
    } catch (e) {
      bootLog(`asar read test threw: ${e.message}`);
    }
    await seedConfigOnce();
    bootLog('config seeded');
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
      return { ...config, repoValid: Boolean(resolveRepoDir(config)) };
    });

    ipcMain.handle('launcher:config:set', async (_event, patch) => {
      const current = await readConfig();
      const next = await writeConfig({ ...current, ...(patch && typeof patch === 'object' ? patch : {}) });
      return { ...next, repoValid: Boolean(resolveRepoDir(next)) };
    });

    ipcMain.handle('launcher:version:check', async () => {
      const config = await readConfig();
      const check = await checkRemoteVersion(resolveRepoDir(config), {});
      return { check, line: formatVersionLine(check) };
    });

    ipcMain.handle('launcher:update:run', async () => {
      const config = await readConfig();
      const repoDir = resolveRepoDir(config);
      const result = await (await createStageRunner({ repoDir })).runUpdate();
      if (result.ok && serverStartedByLauncher) {
        stopWebappServerInProcess();
        const restart = await startWebappServerInProcess(repoDir, config.webappUrl || DEFAULT_WEBAPP_URL);
        return { ...result, restarted: Boolean(restart.ok) };
      }
      return result;
    });

    ipcMain.handle('launcher:webapp:open', async () => {
      const config = await readConfig();
      openWebappWindow(config.webappUrl || DEFAULT_WEBAPP_URL);
      return { ok: true };
    });

    ipcMain.handle('launcher:open-external', async (_event, url) => {
      const check = validateWebappUrl(String(url || ''));
      if (!check.valid) return { ok: false, error: check.error };
      await shell.openExternal(check.url);
      return { ok: true };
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