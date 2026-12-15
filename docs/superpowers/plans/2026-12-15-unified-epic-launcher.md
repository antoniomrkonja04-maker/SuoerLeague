# Super League Unified Epic Desktop Launcher — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Unify the Electron EXE launcher (`launcher/electron*`) and FIFA 16 Match Launcher (`launcher/launcher-server.mjs`) into one maximized, Epic-Games-style desktop application (`SuperLeagueLauncher.exe`) with Unslop Glass + React Bits UI, built-in Manager Login + embedded Career WebApp (`WebContentsView`), full native Match Control, and automatic Git + Git-less GitHub web updates on every startup.

**Architecture:**
- Keep `launcher/launcher-server.mjs` running in-process on `127.0.0.1:3777` so all FIFA 16 Squad Pack, Quick-Kickoff, F9 Overlay, Borderless, OCR, and Result Submission routes remain intact.
- Extend `launcher/version-core.mjs` & `launcher/stages.mjs` to auto-update before server startup (using `git pull --ff-only` with `autoStash` when a Git repo is configured, or GitHub API + zero-dependency gzip/tar extraction into `userData/webapp-live/` when no Git repo is present).
- Update `launcher/electron/main.mjs` & `preload.mjs` to launch maximized, manage a shared-session `WebContentsView` for the embedded Karriere tab, expose Manager Auth + Match Control IPCs, and route `superleague://` deep-links directly into the in-window Match Control tab.
- Redesign `launcher/electron-ui/` (`index.html`, `styles.css`, `app.js`) into a responsive 2-column Epic-Games-style Unslop Glass interface with Home, Karriere, Match Control, Updates, Einstellungen, and a Login/Register modal.

**Tech Stack:** Electron 33, Node.js ESM (`node:http`, `node:zlib`, `node:fs/promises`), esbuild (`launcher/bundle-launcher.mjs`), electron-builder, `node:test`.

---

### Task 1: Add Git-less Web Auto-Updater (`launcher/version-core.mjs` & `launcher/stages.mjs`)

**Files:**
- Modify: `launcher/version-core.mjs`
- Modify: `launcher/stages.mjs`
- Modify: `launcher/launcher-core.mjs`

- [ ] Implement zero-dependency POSIX ustar + PAX `.tar.gz` extractor (`gunzipSync` + buffer parser) restricted to WebApp runtime paths (`index.html`, `styles*.css`, `package.json`, `src/`, `assets/`, `data/`, `public/assets/aistudio/`).
- [ ] Implement `readWebReleaseMarker`, `checkWebRelease`, and `syncWebappFromGitHub` in `launcher/version-core.mjs` with `onProgress` (`0% -> 100%`) and offline graceful degradation.
- [ ] Update `createStageRunner` in `launcher/stages.mjs` to run automatic updates during stage `version` when `autoUpdateOnStart !== false` (Git pull when `repoDir` is behind; GitHub web sync when `!repoDir && liveWebDir` is behind), while preserving existing unit test output when `!repoDir && !liveWebDir`.
- [ ] Support optional `autoUpdateOnStart: false` flag in `launcher/launcher-core.mjs` without altering `DEFAULT_CONFIG` keys.

### Task 2: Unify Electron Main Process & Preload Bridge (`launcher/electron/main.mjs` & `preload.mjs`)

**Files:**
- Modify: `launcher/electron/main.mjs`
- Modify: `launcher/electron/preload.mjs`

- [ ] Open `mainWindow` maximized (`mainWindow.maximize()`, `minWidth: 1080, minHeight: 680`).
- [ ] Resolve WebApp server root with precedence: `repoDir` -> `userData/webapp-live/` -> `packagedRoot`.
- [ ] Start/ensure Match Launcher Server (`:3777`) during `bootstrap()` using native Electron `dialog.showOpenDialog` for `pickExe` and route `superleague://` deep links to the in-window Match Control tab (`launcher:deep-link`).
- [ ] Manage `WebContentsView` for embedded Karriere WebApp (`launcher:webapp:view`), synced dynamically to `#webapp-viewport` bounds and hidden on other tabs/modals.
- [ ] Implement Auth IPC (`launcher:auth:me/login/register/logout`) writing/clearing `sl_session` directly in `session.defaultSession.cookies` so the embedded `WebContentsView` stays authenticated.
- [ ] Implement Match Control IPC handlers (`launcher:match:*`) forwarding directly to `127.0.0.1:3777` with the in-process token.

### Task 3: Build Epic-Games-Style Unslop Glass Shell (`launcher/electron-ui/*` & `launcher/bundle-launcher.mjs`)

**Files:**
- Modify: `launcher/bundle-launcher.mjs`
- Modify: `launcher/electron-ui/index.html`
- Modify: `launcher/electron-ui/styles.css`
- Modify: `launcher/electron-ui/app.js`

- [ ] Update `launcher/bundle-launcher.mjs` to bundle all required fonts (`Panchang-Variable`, `ClashDisplay-600/700`, `Satoshi-500/700`, `GeneralSans-400/500/600/700`) and `assets/mode-bidding-war.jpg` / `assets/mode-snake-draft.jpg`.
- [ ] Build `launcher/electron-ui/index.html` & `styles.css` with Epic-style left sidebar rail (`248px`), top bar (`64px`) with Manager Profile + Status Pills, scrollable main panels (zero clipped buttons), Login/Register modal, and React Bits Aurora/Spotlight/StarBorder styling (zero emojis).
- [ ] Build `launcher/electron-ui/app.js` connecting Home, Karriere (`WebContentsView` ResizeObserver bounds sync), Match Control (full FIFA 16 lobby/launch/overlay/borderless/OCR/result UI), Updates (`0% -> 100%` progress), Einstellungen (toggles, hotkey, native EXE picker), Auth Modal, and deep-link tab switching.

### Task 4: Automated Verification, Bundle & EXE Build

**Files:**
- Create: `tests/unified-launcher.test.mjs`

- [ ] Write unit & integration tests for GitHub `.tar.gz` extraction, `checkWebRelease`/`syncWebappFromGitHub`, automatic startup update stage, and Unified Launcher UI/zero-emoji checks.
- [ ] Run `node --test tests/unified-launcher.test.mjs tests/launcher-version.test.mjs tests/launcher.test.mjs` (using `BypassSandbox: true` for HTTP loopback tests).
- [ ] Run `npm run launcher:bundle` and build `SuperLeagueLauncher.exe`.
