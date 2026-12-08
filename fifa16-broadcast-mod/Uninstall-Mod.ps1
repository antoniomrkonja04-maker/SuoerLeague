<#
.SYNOPSIS
  Cleanly uninstalls the SUPER LEAGUE Broadcast HUD Mod from FIFA 16 and restores original .bh files.
.DESCRIPTION
  1. Removes every installed loose overlay file from <FifaDir>\data\...
  2. Cleans up empty mod directories under <FifaDir>\data\ui\... (leaving core FIFA 16 folders intact).
  3. Restores untouched original .bh files from originals\bh-backup\ into <FifaDir>\ and verifies SHA-256.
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

$ErrorActionPreference = 'Stop'

$ModRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$ModOutputDir = Join-Path $ModRoot "mod-output"
$ModDataDir = Join-Path $ModOutputDir "data"
$BackupDir = Join-Path $ModRoot "originals\bh-backup"
$ManifestPath = Join-Path $ModOutputDir "installed-files.json"

Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  SUPER LEAGUE - FIFA 16 Broadcast HUD Mod Uninstaller" -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "Target FIFA 16 folder: $FifaDir"

if (-not (Test-Path -LiteralPath $FifaDir)) {
  throw "FIFA 16 folder not found: $FifaDir"
}

# Collect list of mod loose files to remove
$relFiles = @()
if (Test-Path -LiteralPath $ManifestPath) {
  $manifest = Get-Content -LiteralPath $ManifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
  foreach ($f in $manifest.files) {
    $relFiles += ($f.relPath.Replace('\', '/').TrimStart('/'))
  }
} elseif (Test-Path -LiteralPath $ModDataDir) {
  $allFiles = Get-ChildItem -LiteralPath $ModDataDir -Recurse -File
  foreach ($fi in $allFiles) {
    $rel = $fi.FullName.Substring($ModOutputDir.Length).TrimStart('\', '/').Replace('\', '/')
    $relFiles += $rel
  }
}

Write-Host "`n[1/2] Removing installed loose broadcast overlay files..." -ForegroundColor Yellow
$removed = 0
$protectedDirs = @(
  (Resolve-Path -LiteralPath $FifaDir).Path.TrimEnd('\').ToLowerInvariant(),
  (Join-Path $FifaDir "data").TrimEnd('\').ToLowerInvariant(),
  (Join-Path $FifaDir "data\ui").TrimEnd('\').ToLowerInvariant()
)

foreach ($rel in $relFiles) {
  $target = Join-Path $FifaDir ($rel.Replace('/', '\'))
  if (Test-Path -LiteralPath $target) {
    Remove-Item -LiteralPath $target -Force
    $removed++
    Write-Host "  [REMOVED] $rel" -ForegroundColor Green

    # Prune empty parent directories up to data\ui (never deleting core data\ui or FIFA 16 root)
    $parent = Split-Path -Parent $target
    while ($parent -and -not ($protectedDirs -contains $parent.TrimEnd('\').ToLowerInvariant())) {
      if ((Test-Path -LiteralPath $parent) -and ((Get-ChildItem -LiteralPath $parent -Force).Count -eq 0)) {
        Remove-Item -LiteralPath $parent -Force
        $parent = Split-Path -Parent $parent
      } else {
        break
      }
    }
  } else {
    Write-Host "  [SKIP] Already absent: $rel" -ForegroundColor DarkGray
  }
}

Write-Host "`n[2/2] Restoring untouched original .bh files from originals\bh-backup\..." -ForegroundColor Yellow
$restored = 0
if (Test-Path -LiteralPath $BackupDir) {
  $backups = Get-ChildItem -LiteralPath $BackupDir -Filter "*.bh" -File
  foreach ($bak in $backups) {
    $dst = Join-Path $FifaDir $bak.Name
    if (Test-Path -LiteralPath $dst) {
      $dstItem = Get-Item -LiteralPath $dst
      if ($dstItem.IsReadOnly) { $dstItem.IsReadOnly = $false }
    }
    Copy-Item -LiteralPath $bak.FullName -Destination $dst -Force
    $hBak = (Get-FileHash -LiteralPath $bak.FullName -Algorithm SHA256).Hash
    $hDst = (Get-FileHash -LiteralPath $dst -Algorithm SHA256).Hash
    if ($hBak -ne $hDst) {
      throw "Restore verification failed for $($bak.Name)"
    }
    $restored++
    Write-Host "  [RESTORED] $($bak.Name) (SHA-256 verified)" -ForegroundColor Green
  }
} else {
  Write-Warning "No backup directory found at $BackupDir"
}

Write-Host "`nUninstall complete! Removed $removed loose file(s), restored $restored .bh file(s)." -ForegroundColor Cyan

if (-not $NoPause -and $Host.Name -eq 'ConsoleHost' -and -not [Console]::IsInputRedirected) {
  Read-Host "`nPress Enter to close" | Out-Null
}
