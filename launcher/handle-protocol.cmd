@echo off
setlocal DisableDelayedExpansion

set "LAUNCHER_DIR=%~dp0"
set "SERVER_SCRIPT=%LAUNCHER_DIR%launcher-server.mjs"
set "NODE_EXE="

if exist "C:\Program Files\nodejs\node.exe" (
  set "NODE_EXE=C:\Program Files\nodejs\node.exe"
) else (
  for /f "delims=" %%I in ('where node 2^>nul') do (
    if not defined NODE_EXE set "NODE_EXE=%%I"
  )
)

if not defined NODE_EXE (
  echo [Super League Launcher] Node.js wurde nicht gefunden.
  exit /b 1
)

rem Pass deep-link URI via environment variable to avoid cmd.exe metacharacter parsing (&, |, ^, etc.).
rem launcher-server.mjs forwards to POST /api/deeplink if already running, or starts with --open.
set "LAUNCHER_DEEPLINK_URL=%~1"
if not defined LAUNCHER_DEEPLINK_URL (
  start "Super League Launcher" /MIN "%NODE_EXE%" "%SERVER_SCRIPT%" --open
  exit /b 0
)

start "Super League Launcher" /MIN "%NODE_EXE%" "%SERVER_SCRIPT%" --open --url-env
exit /b 0
