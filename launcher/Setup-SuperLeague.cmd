@echo off
setlocal EnableExtensions
title Super League Setup

set "SL_ROOT=%~dp0"
set "SL_ROOT=%SL_ROOT:~0,-1%"
set "EXE=%SL_ROOT%\SuperLeagueLauncher.exe"
set "INSTALL_PS=%SL_ROOT%\webapp\fifa16-broadcast-mod\Install-Mod.ps1"

echo.
echo  ==============================================
echo    SUPER LEAGUE - Setup
echo  ==============================================
echo.

REM --- 1. FIFA directory detection ---
set "FIFA_DIR=%SL_ROOT%\FIFA 16"
if not exist "%FIFA_DIR%\fifa16.exe" set "FIFA_DIR=D:\SuperLeague\FIFA 16"
if not exist "%FIFA_DIR%\fifa16.exe" (
  echo [INFO] Keine FIFA-16-Installation gefunden unter:
  echo        %FIFA_DIR%
  echo        Das Mod-Install wird uebersprungen. Die Web-Applaeuft ohne Spiel.
  set "SKIP_MOD=1"
) else (
  echo [1/3] Installiere Broadcast-HUD-Mod in: %FIFA_DIR%
  powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%INSTALL_PS%" -FifaDir "%FIFA_DIR%" -NoPause
  if errorlevel 1 (
    echo [WARNUNG] Mod-Install meldete Fehler - Details oben. Setup faehrt fort.
  )
)

REM --- 2. Desktop shortcut ---
echo [2/3] Lege Desktop-Verknuepfung an...
if exist "%EXE%" (
  powershell.exe -NoProfile -ExecutionPolicy Bypass -Command ^
    "$ws = New-Object -ComObject WScript.Shell; $lnk = $ws.CreateShortcut([System.IO.Path]::Combine($env:USERPROFILE, 'Desktop', 'Super League Launcher.lnk')); $lnk.TargetPath = '%EXE%'; $lnk.WorkingDirectory = '%SL_ROOT%'; $lnk.IconLocation = '%EXE%,0'; $lnk.Save()"
) else (
  echo [WARNUNG] %EXE% nicht gefunden - Verknuepfung uebersprungen.
)

REM --- 3. Start launcher ---
echo [3/3] Starte Super League Launcher...
if exist "%EXE%" (
  start "" "%EXE%"
) else (
  echo [FEHLER] Launcher-EXE fehlt im Ordner.
)

echo.
echo  Setup abgeschlossen. Fenster schliesst in 5 Sekunden...
timeout /t 5 /nobreak >nul
exit /b 0