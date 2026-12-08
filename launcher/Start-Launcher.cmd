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
  echo Bitte installiere Node.js ^(https://nodejs.org/^) oder pruefe C:\Program Files\nodejs\node.exe.
  pause
  exit /b 1
)

start "Super League Launcher" /MIN "%NODE_EXE%" "%SERVER_SCRIPT%" --open %*
exit /b 0
