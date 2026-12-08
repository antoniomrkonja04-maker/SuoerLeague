<#
.SYNOPSIS
  Restores the untouched original FIFA 16 database, locale, and startup BH files from originals\db-backup\.
.DESCRIPTION
  Safely copies original fifa_ng_db.db, fifa_ng_db-meta.xml, eng_us.db, eng_us-meta.xml,
  ger_de.db, ger_de-meta.xml, locale.big, and data_startup.bh back into <FifaDir> and
  verifies SHA-256 integrity on every restored file. Never modifies originals\db-backup\.
.PARAMETER FifaDir
  Target FIFA 16 installation directory. Defaults to "D:\OnlineCareer\FIFA 16".
.PARAMETER NoPause
  Suppress interactive prompt at end of script (for automated invocation).
#>
[CmdletBinding()]
param(
  [string]$FifaDir = "D:\OnlineCareer\FIFA 16",
  [switch]$NoPause
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$ModRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$BackupDir = Join-Path $ModRoot "originals\db-backup"

Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  SUPER LEAGUE - Restore Original FIFA 16 Database & Locale" -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "Target FIFA 16 folder: $FifaDir"
Write-Host "Backup source folder:  $BackupDir"

if (-not (Test-Path -LiteralPath $FifaDir)) {
  throw "FIFA 16 folder not found: $FifaDir"
}
if (-not (Test-Path -LiteralPath $BackupDir)) {
  throw "DB backup folder not found: $BackupDir"
}

$restoreMap = @(
  @{ Src = "fifa_ng_db.db";       RelDst = "data\db\fifa_ng_db.db" },
  @{ Src = "fifa_ng_db-meta.xml"; RelDst = "data\db\fifa_ng_db-meta.xml" },
  @{ Src = "eng_us.db";           RelDst = "data\loc\eng_us.db" },
  @{ Src = "eng_us-meta.xml";     RelDst = "data\loc\eng_us-meta.xml" },
  @{ Src = "ger_de.db";           RelDst = "data\loc\ger_de.db" },
  @{ Src = "ger_de-meta.xml";     RelDst = "data\loc\ger_de-meta.xml" },
  @{ Src = "locale.big";          RelDst = "data\loc\locale.big" },
  @{ Src = "data_startup.bh";     RelDst = "data_startup.bh" }
)

$restored = 0
foreach ($entry in $restoreMap) {
  $srcPath = Join-Path $BackupDir $entry.Src
  if (-not (Test-Path -LiteralPath $srcPath)) {
    throw "Missing required backup file: $srcPath"
  }

  $dstPath = Join-Path $FifaDir $entry.RelDst
  $dstDir = Split-Path -Parent $dstPath
  if (-not (Test-Path -LiteralPath $dstDir)) {
    New-Item -ItemType Directory -Path $dstDir -Force | Out-Null
  }

  if (Test-Path -LiteralPath $dstPath) {
    $dstItem = Get-Item -LiteralPath $dstPath
    if ($dstItem.IsReadOnly) {
      $dstItem.IsReadOnly = $false
    }
  }

  Copy-Item -LiteralPath $srcPath -Destination $dstPath -Force
  $copiedItem = Get-Item -LiteralPath $dstPath
  if ($copiedItem.IsReadOnly) {
    $copiedItem.IsReadOnly = $false
  }

  $hSrc = (Get-FileHash -LiteralPath $srcPath -Algorithm SHA256).Hash
  $hDst = (Get-FileHash -LiteralPath $dstPath -Algorithm SHA256).Hash
  if ($hSrc -ne $hDst) {
    throw "SHA-256 verification failed after restoring $($entry.RelDst)"
  }

  $restored++
  Write-Host "  [RESTORED] $($entry.RelDst) (SHA-256 verified)" -ForegroundColor Green
}

Write-Host ""
Write-Host "Restore complete. Verified $restored original file(s) in $FifaDir." -ForegroundColor Cyan

if (-not $NoPause -and $Host.Name -eq "ConsoleHost" -and -not [Console]::IsInputRedirected) {
  Read-Host "Press Enter to close" | Out-Null
}
