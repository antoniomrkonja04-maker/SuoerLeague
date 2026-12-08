@echo off
setlocal DisableDelayedExpansion

set "LAUNCHER_DIR=%~dp0"
set "OVERLAY_SCRIPT=%LAUNCHER_DIR%ingame-overlay.ps1"
set "WEBAPP_URL=%~1"
set "HOTKEY=%~2"

if not defined WEBAPP_URL set "WEBAPP_URL=http://127.0.0.1:3000"
if not defined HOTKEY set "HOTKEY=F9"

if not exist "%OVERLAY_SCRIPT%" (
  echo [Super League Overlay] Skript nicht gefunden: %OVERLAY_SCRIPT%
  pause
  exit /b 1
)

start "Super League In-Game Overlay" /MIN powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%OVERLAY_SCRIPT%" -WebappUrl "%WEBAPP_URL%" -Hotkey "%HOTKEY%" -WatchFifaBorderless
exit /b 0
