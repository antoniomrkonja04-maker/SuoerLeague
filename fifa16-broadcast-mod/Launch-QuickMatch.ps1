<#
.SYNOPSIS
    Super League FIFA 16 Instant Kick-Off & Quick-Match Launcher.

.DESCRIPTION
    Configures FIFA 16 (cl.ini + optional native .nav bootflow/kickoff skip) for any
    Super League matchup and launches fifa16.exe directly. Never modifies binary executables.

.EXAMPLE
    .\Launch-QuickMatch.ps1 -Home "Real Madrid" -Away "FC Bayern"

.EXAMPLE
    .\Launch-QuickMatch.ps1 -Home 243 -Away 21 -Mode match -HalfLength 6

.EXAMPLE
    .\Launch-QuickMatch.ps1 -Home "Real Madrid" -Away "FC Bayern" -NavSkip

.EXAMPLE
    .\Launch-QuickMatch.ps1 -Restore
#>
[CmdletBinding()]
param(
    [string]$Home = "Real Madrid",
    [string]$Away = "FC Bayern",
    [ValidateSet("kickoff", "match")]
    [string]$Mode = "kickoff",
    [int]$HalfLength = 6,
    [int]$Difficulty = 3,
    [int]$Stadium = 0,
    [string]$Locale = "eng,us",
    [string]$FifaDir = "D:\OnlineCareer\FIFA 16",
    [switch]$NavSkip,
    [switch]$NoLaunch,
    [switch]$Restore
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

# Ensure Node.js is available in PATH
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    if (Test-Path "C:\Program Files\nodejs\node.exe") {
        $env:PATH = "C:\Program Files\nodejs;$env:PATH"
    } else {
        throw "Node.js was not found in PATH or C:\Program Files\nodejs."
    }
}

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$QuickKickoffScript = Join-Path $ScriptDir "scripts\quick-kickoff.mjs"

if (-not (Test-Path $QuickKickoffScript)) {
    throw "quick-kickoff.mjs not found at: $QuickKickoffScript"
}

if ($Restore) {
    Write-Host "Restoring FIFA 16 quick-match configuration..." -ForegroundColor Cyan
    & node $QuickKickoffScript --restore --fifa-dir $FifaDir
    if ($LASTEXITCODE -ne 0) {
        throw "Restore failed with exit code $LASTEXITCODE"
    }
    Write-Host "Restore complete." -ForegroundColor Green
    exit 0
}

$nodeArgs = @(
    $QuickKickoffScript,
    "--home", $Home,
    "--away", $Away,
    "--mode", $Mode,
    "--half-length", "$HalfLength",
    "--difficulty", "$Difficulty",
    "--stadium", "$Stadium",
    "--locale", $Locale,
    "--fifa-dir", $FifaDir
)

if ($NavSkip) {
    $nodeArgs += "--nav-skip"
}

Write-Host "Configuring FIFA 16 Quick-Match ($Mode): $Home vs $Away ..." -ForegroundColor Cyan
& node @nodeArgs
if ($LASTEXITCODE -ne 0) {
    throw "quick-kickoff.mjs failed with exit code $LASTEXITCODE"
}

if ($NoLaunch) {
    Write-Host "Configuration written (-NoLaunch set, skipping fifa16.exe launch)." -ForegroundColor Yellow
    exit 0
}

$ExePath = Join-Path $FifaDir "fifa16.exe"
if (-not (Test-Path $ExePath)) {
    throw "FIFA 16 executable not found at: $ExePath"
}

Write-Host "Launching FIFA 16: $ExePath" -ForegroundColor Green
Start-Process -FilePath $ExePath -WorkingDirectory $FifaDir
