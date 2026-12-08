<#
.SYNOPSIS
  Syncs the live Super League Online Career squads, ratings, and league strings into FIFA 16.
.DESCRIPTION
  Runs the full idempotent Super League DB sync pipeline:
    1. Builds fifa16-broadcast-mod\db-sync\superleague-db-plan.json from the live career state.
    2. Injects squads, ratings, teamsheets, league assignments, and locale strings into
       fifa_ng_db.db, eng_us.db, and ger_de.db via 32-bit PowerShell + FifaLibrary16.dll
       starting cleanly from untouched originals\db-backup\.
    3. Repacks data\loc\locale.big cleanly from originals\db-backup\locale.big with the
       updated eng_us.db and ger_de.db.
    4. Verifies data_startup.bh keeps data/db/fifa_ng_db.db hidden (hash = 0x0).
.PARAMETER FifaDir
  Target FIFA 16 installation directory. Defaults to "D:\OnlineCareer\FIFA 16".
.PARAMETER StateUrl
  Live Online Career state API URL. Defaults to "http://127.0.0.1:3000/api/state".
.PARAMETER SkipPlan
  Skip rebuilding superleague-db-plan.json and inject the existing plan file directly.
.PARAMETER DryRun
  Stage and verify all outputs in a temporary folder without touching <FifaDir>.
.PARAMETER NoPause
  Suppress interactive prompt at end of script (for automated invocation).
#>
[CmdletBinding()]
param(
  [string]$FifaDir = "D:\OnlineCareer\FIFA 16",
  [string]$StateUrl = "http://127.0.0.1:3000/api/state",
  [switch]$SkipPlan,
  [switch]$DryRun,
  [switch]$NoPause
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  if (Test-Path -LiteralPath "C:\Program Files\nodejs\node.exe") {
    $env:PATH = "C:\Program Files\nodejs;$env:PATH"
  } else {
    throw "Node.js was not found in PATH or C:\Program Files\nodejs."
  }
}

$ModRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$SyncScript = Join-Path $ModRoot "scripts\sync-fifa16-db.mjs"

if (-not (Test-Path -LiteralPath $SyncScript)) {
  throw "sync-fifa16-db.mjs not found at: $SyncScript"
}

$nodeArgs = @(
  $SyncScript,
  "--fifa-dir", $FifaDir,
  "--state-url", $StateUrl
)
if ($SkipPlan) {
  $nodeArgs += "--skip-plan"
}
if ($DryRun) {
  $nodeArgs += "--dry-run"
}

Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  SUPER LEAGUE - FIFA 16 Live Database & Locale Sync" -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "Target FIFA 16 folder: $FifaDir"

& node @nodeArgs
if ($LASTEXITCODE -ne 0) {
  throw "Super League DB sync failed with exit code $LASTEXITCODE"
}

Write-Host ""
Write-Host "Super League DB sync completed successfully." -ForegroundColor Green

if (-not $NoPause -and $Host.Name -eq "ConsoleHost" -and -not [Console]::IsInputRedirected) {
  Read-Host "Press Enter to close" | Out-Null
}
