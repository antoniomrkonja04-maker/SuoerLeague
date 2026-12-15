# Super League Unified Desktop Launcher — Design Specification

**Date:** 2026-12-15  
**Chosen Approach:** Option A — Unified Electron Shell (`WebContentsView` + In-Process Career & Match Servers + Automatic Web/Git Update on Startup + Unslop Glass / React Bits UI)

---

## 1. Intent & Why

Currently SuperLeague has **two separate launcher apps**:
1. The Electron EXE (`launcher/electron/` + `launcher/electron-ui/`) — minimal 4-step bootstrapper with fixed `1040×700` window (`overflow: hidden` cutting off buttons on 125–150% Windows scaling), no login, and no match/FIFA 16 controls.
2. The Match Launcher (`launcher/launcher-server.mjs:3777` + `launcher/ui/`) — full FIFA 16 Match Control (1v1 lobbies, Squad Pack export, FIFA 16 EXE launch, Parsec, F9 In-Game Overlay, OCR auto-score detection, result submission) running as a separate browser/window app.

Furthermore, updates from GitHub currently require clicking an update button manually (and fail on PCs without git), and the launcher doesn't share login state with the WebApp.

**Goal:** Unify both into **one single Epic-Games-style Desktop Launcher (`SuperLeagueLauncher.exe`)** sharing the WebApp's **Unslop Glass** & **React Bits** design language, opening maximized and cleanly responsive, automatically fetching web updates on every startup, authenticating the manager directly inside the launcher, embedding the Career WebApp seamlessly in the same window, and housing all FIFA 16 Match Control tools natively.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- **One Maximized, Responsive Window:** Opens maximized (`mainWindow.maximize()`, `minWidth: 1080, minHeight: 680`), with scrollable content regions so buttons and forms are never clipped at any DPI scaling.
- **Epic Games Launcher Layout in Unslop Glass Design:**
  - **Left Navigation Rail** (`240px`): Brand (`SUPER LEAGUE` in `Panchang`), 5 clear tabs:
    1. **Home** — Hero showcase card for *Super League · Online-Karriere* with 1-click **"KARRIERE SPIELEN"** CTA (`rb-star-border`), live Server / FIFA-Sync / Version status cards (`[data-rb-spotlight]`), active match quick-launch banner (when a 1v1 lobby is open), and latest GitHub patch notes.
    2. **Karriere (Web-App)** — Embeds the live Super League WebApp directly inside the main viewport via Electron `WebContentsView` (sharing the Electron default session so logging in inside the Launcher automatically signs you into the WebApp!), plus a top-right *"Im Browser öffnen"* utility button for dual-monitor setups.
    3. **Match Control (FIFA 16)** — Full native integration of `launcher-server.mjs` (`127.0.0.1:3777`): active 1v1 lobby switcher, room code copy, Home vs. Away matchup & ready indicators, 1-click **MATCH STARTEN** (Squad Pack export + FIFA 16 EXE launch + Parsec), Direct FIFA 16 launch, F9 In-Game Overlay toggle, Borderless Fullscreen (`fifasetup.ini`), OCR Auto-Score Detection & Post-Match Result submission. Receiving a `superleague://` deep link switches directly to this tab and selects the linked lobby.
    4. **Updates & Version** — Live commit comparison (`local -> origin/main`), automatic update status, live `0% -> 100%` progress bar, and manual *"Jetzt prüfen & aktualisieren"* button.
    5. **Einstellungen** — FIFA 16 EXE file picker (native Electron file dialog), Repository path, WebApp URL (local host or remote host tunnel URL), Auto-Update on Start toggle, Parsec / OCR / Instant-Finalize / Borderless toggles, and `superleague://` protocol status.
  - **Manager Account & Login Bar (Top-Right / Profile Drawer):** Sign in or register (`POST /api/auth/login`, `POST /api/auth/register`, `GET /api/auth/me`, `POST /api/auth/logout`) against the connected WebApp server right inside the Launcher. Displays `@username`, role badge (`HOST` / `MITSPIELER`), and claimed club name. Session cookie is stored in Electron's `session.defaultSession.cookies` so the embedded WebApp opens already authenticated.
- **Automatic Web Updates on Every Startup:**
  - Every launch runs an automatic update check before starting the local server (configurable via `autoUpdateOnStart: true` default):
    - **With local Git repo (`repoDir`):** Checks `origin/main` (`checkRemoteVersion`) and if `behind > 0`, automatically runs `runUpdate({ autoStash: true, onProgress })` with live `0% -> 100%` progress before launching the server from `repoDir`.
    - **Without Git repo (portable EXE on friend's PC):** Checks GitHub API (`https://api.github.com/repos/antoniomrkonja04-maker/SuoerLeague/commits/main`), compares against `userData/webapp-live/.commit-sha`, and if newer downloads the GitHub tarball (`https://codeload.github.com/antoniomrkonja04-maker/SuoerLeague/tar.gz/refs/heads/main`) into `userData/webapp-live/` (extracting `index.html`, `styles*.css`, `src/`, `assets/`, `data/`), then serves the in-process Career Server from `userData/webapp-live/`. Degrades gracefully offline by serving the last downloaded `webapp-live/` or packaged files.
- **Visual Consistency with WebApp:** Uses `Panchang`, `Clash Display` / `Satoshi`, `General Sans`, `#02050d` obsidian stadium backdrop, radial frosted glass surfaces, champagne-gold `#e2c07c` accents, and React Bits effects (`Aurora`, `ShinyText`, `SpotlightCard`, `StarBorder`).

### Non-Goals
- Rewriting `launcher-server.mjs` core business logic (Squad Pack export, OCR detector, FIFA 16 borderless config, protocol registration) — we reuse and embed it directly in-process so all 17 existing launcher tests remain green.
- Adding a separate Vite/React build pipeline for the launcher renderer.

### Anti-Goals
- Opening two separate Electron windows when clicking `superleague://` or switching between Karriere and Match Control.
- Clipping or hiding buttons on 1366×768 or 125–150% scaled Windows displays.

---

## 3. Architecture & Data Flow

| Component | Responsibility |
|---|---|
| `launcher/electron/main.mjs` | Maximized `BrowserWindow`, in-process Career Server (`:3000`) + Match Launcher Server (`:3777`), `WebContentsView` lifecycle for the embedded `Karriere` tab (resized dynamically with window bounds, hidden on non-Karriere tabs), `superleague://` deep-link routing straight to Match Control tab, IPC handlers for Auth (`login/register/logout/me` syncing session cookie into `session.defaultSession`), Config, Native EXE Dialog, Auto-Update, and Match Control proxy. |
| `launcher/version-core.mjs` | Git-based `checkRemoteVersion` & `runUpdate` PLUS Git-less `checkWebRelease` & `syncWebappFromGitHub` (GitHub commits API + tarball extract into `userData/webapp-live/` with `onProgress` `0% -> 100%` and offline fallback). |
| `launcher/stages.mjs` | Startup orchestrator: `01 Auto-Update` (auto-pulls if behind when `autoUpdateOnStart !== false`) -> `02 Server` (starts Career Server from `repoDir` or `webapp-live/` + Match Server `:3777`) -> `03 FIFA Sync` -> `04 Bereit` (protocol + ready). |
| `launcher/electron/preload.mjs` | Typed IPC bridge (`window.slLauncher`) for Bootstrap, Auto-Update progress, Auth (`authMe/login/register/logout`), Embedded WebApp (`webappShow/Hide/OpenExternal/Reload`), Match Control (`matchGetState/launch/directLaunch/toggleOverlay/pickExe/submitResult`), Config, and Deep-Link events. |
| `launcher/electron-ui/` (`index.html`, `styles.css`, `app.js`) | Unified Epic-Games-style Shell UI in Unslop Glass design: left nav rail, top profile/status bar, scrollable view panes (`Home`, `Karriere` viewport placeholder, `Match Control`, `Updates`, `Einstellungen`), and Login/Register modal. |
| `launcher/bundle-launcher.mjs` & `launcher/electron-builder.yml` | Bundles `main.cjs` + `preload.cjs`, copies fonts (`Panchang-Variable`, `ClashDisplay`, `Satoshi`, `GeneralSans`) and stadium/mode assets into `dist-bundle/ui/assets`, and builds `SuperLeagueLauncher.exe`. |

**`WebContentsView` Layout Rule:** When the `Karriere` tab is active, `mainWindow` positions the `WebContentsView` exactly over the `#webapp-viewport` rect (`x: sidebarWidth, y: topbarHeight, width: contentWidth, height: contentHeight`) and updates bounds on `resize` / `maximize` / `unmaximize`. Switching to `Home`, `Match Control`, `Updates`, or `Einstellungen` (or opening the Login modal) immediately hides the `WebContentsView` so HTML overlays/modals are never occluded by native WebContents.

---

## 4. Verification Plan
- Unit & integration tests in `tests/launcher-version.test.mjs`, `tests/launcher.test.mjs`, and a new `tests/unified-launcher.test.mjs` covering:
  - Git-less GitHub tarball auto-updater (`checkWebRelease` / `syncWebappFromGitHub` with mocked fetch & offline fallback)
  - Auto-update stage executing automatically on startup when behind
  - Unified Epic-style UI structure (all 5 nav tabs, scrollable panes, login modal, Match Control controls, zero emojis)
- Build verification: `npm run launcher:bundle` + `SuperLeagueLauncher.exe` build.
