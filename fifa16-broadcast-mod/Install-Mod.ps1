<#
.SYNOPSIS
  Installs (or re-applies) the SUPER LEAGUE Obsidian Glass Broadcast HUD Mod for FIFA 16.
.DESCRIPTION
  1. Backs up every affected .bh file into originals\bh-backup\ (NEVER overwrites an existing backup).
  2. Copies all pre-packed loose overlay .big/.rx3 files from mod-output\data\ into <FifaDir>\data\.
  3. Marks each installed loose file as external (hidden) in the corresponding .bh archive
     using companion .big directory lookup + 64-bit DJB2 hash verification (100% safe & idempotent,
     including after installing FIP 16 V9.3!).
  4. Runs an immediate read-back integrity check on every modified .bh file.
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
Add-Type -AssemblyName System.Numerics

$ModRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$ModOutputDir = Join-Path $ModRoot "mod-output"
$ModDataDir = Join-Path $ModOutputDir "data"
$BackupDir = Join-Path $ModRoot "originals\bh-backup"
$ManifestPath = Join-Path $ModOutputDir "installed-files.json"

function Read-UInt32BE([byte[]]$buf, [int]$offset) {
  return (([uint32]$buf[$offset] -shl 24) -bor ([uint32]$buf[$offset + 1] -shl 16) -bor ([uint32]$buf[$offset + 2] -shl 8) -bor [uint32]$buf[$offset + 3])
}

function Read-UInt64BE([byte[]]$buf, [int]$offset) {
  [uint64]$hi = Read-UInt32BE $buf $offset
  [uint64]$lo = Read-UInt32BE $buf ($offset + 4)
  return (($hi -shl 32) -bor $lo)
}

function Get-Djb2Hash64([string]$text) {
  $norm = $text.Replace('\', '/').TrimStart('/')
  [System.Numerics.BigInteger]$h = 5381
  [System.Numerics.BigInteger]$mask = [System.Numerics.BigInteger]::Parse("0FFFFFFFFFFFFFFFF", [System.Globalization.NumberStyles]::HexNumber)
  for ($i = 0; $i -lt $norm.Length; $i++) {
    $h = (($h * 33) + [int][char]$norm[$i]) -band $mask
  }
  return [uint64]$h
}

function Read-BigDirectory([string]$bigPath) {
  $fs = [System.IO.File]::OpenRead($bigPath)
  try {
    $peek = New-Object byte[] 16
    if ($fs.Read($peek, 0, 16) -lt 16) { return $null }
    $magic = [System.Text.Encoding]::ASCII.GetString($peek, 0, 4)
    if ($magic -ne 'BIG4' -and $magic -ne 'BIGF') { return $null }
    $numFiles = [int](Read-UInt32BE $peek 8)
    $hdrSize = [int](Read-UInt32BE $peek 12)
    $dirBuf = New-Object byte[] $hdrSize
    $fs.Seek(0, [System.IO.SeekOrigin]::Begin) | Out-Null
    $read = 0
    while ($read -lt $hdrSize) {
      $n = $fs.Read($dirBuf, $read, $hdrSize - $read)
      if ($n -le 0) { break }
      $read += $n
    }
    $map = @{}
    $pos = 16
    for ($i = 0; $i -lt $numFiles; $i++) {
      $off = Read-UInt32BE $dirBuf $pos
      $sz = Read-UInt32BE $dirBuf ($pos + 4)
      $pos += 8
      $zero = $pos
      while ($zero -lt $hdrSize -and $dirBuf[$zero] -ne 0) { $zero++ }
      $name = [System.Text.Encoding]::ASCII.GetString($dirBuf, $pos, $zero - $pos).Replace('\', '/').TrimStart('/')
      $pos = $zero + 1
      $map[$name.ToLowerInvariant()] = [pscustomobject]@{
        Index  = $i
        Offset = $off
        Size   = $sz
        Name   = $name
      }
    }
    return [pscustomobject]@{
      NumFiles = $numFiles
      Map      = $map
    }
  } finally {
    $fs.Close()
  }
}

Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  SUPER LEAGUE - FIFA 16 Broadcast HUD Mod Installer" -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "Target FIFA 16 folder: $FifaDir"

if (-not (Test-Path -LiteralPath $FifaDir)) {
  throw "FIFA 16 folder not found: $FifaDir"
}
if (-not (Test-Path -LiteralPath $ModDataDir)) {
  throw "Mod output data folder not found: $ModDataDir (run pack-and-install.mjs first!)"
}

# Collect all loose mod files from mod-output\data\
$relFiles = @()
if (Test-Path -LiteralPath $ManifestPath) {
  $manifest = Get-Content -LiteralPath $ManifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
  foreach ($f in $manifest.files) {
    $relFiles += ($f.relPath.Replace('\', '/').TrimStart('/'))
  }
} else {
  $allFiles = Get-ChildItem -LiteralPath $ModDataDir -Recurse -File
  foreach ($fi in $allFiles) {
    $rel = $fi.FullName.Substring($ModOutputDir.Length).TrimStart('\', '/').Replace('\', '/')
    $relFiles += $rel
  }
}

if ($relFiles.Count -eq 0) {
  throw "No mod files found to install in $ModOutputDir"
}

# Step 1: Copy loose mod files to <FifaDir>\data\... and verify SHA-256
Write-Host "`n[1/3] Installing $($relFiles.Count) loose broadcast overlay file(s)..." -ForegroundColor Yellow
foreach ($rel in $relFiles) {
  $src = Join-Path $ModOutputDir ($rel.Replace('/', '\'))
  $dst = Join-Path $FifaDir ($rel.Replace('/', '\'))
  if (-not (Test-Path -LiteralPath $src)) {
    throw "Missing packed mod file: $src"
  }
  $dstDir = Split-Path -Parent $dst
  if (-not (Test-Path -LiteralPath $dstDir)) {
    New-Item -ItemType Directory -Path $dstDir -Force | Out-Null
  }
  Copy-Item -LiteralPath $src -Destination $dst -Force
  # Ensure loose file is never ReadOnly (FIFA 16 requires readable/non-RO loose mods)
  $item = Get-Item -LiteralPath $dst
  if ($item.IsReadOnly) { $item.IsReadOnly = $false }
  $hSrc = (Get-FileHash -LiteralPath $src -Algorithm SHA256).Hash
  $hDst = (Get-FileHash -LiteralPath $dst -Algorithm SHA256).Hash
  if ($hSrc -ne $hDst) {
    throw "Copy verification failed for $rel"
  }
  Write-Host "  [OK] $rel ($($item.Length) bytes)" -ForegroundColor Green
}

# Step 2: Locate matching .bh/.big archives, back up untouched originals, and mark loose files external
Write-Host "`n[2/3] Registering loose files in FIFA 16 .bh index files..." -ForegroundColor Yellow
if (-not (Test-Path -LiteralPath $BackupDir)) {
  New-Item -ItemType Directory -Path $BackupDir -Force | Out-Null
}

$remaining = New-Object 'System.Collections.Generic.HashSet[string]'
foreach ($rel in $relFiles) { [void]$remaining.Add($rel.ToLowerInvariant()) }

$bhCandidates = Get-ChildItem -LiteralPath $FifaDir -Filter "*.bh" -File | Sort-Object {
  if ($_.Name -ieq 'data_front_end.bh') { 0 }
  elseif ($_.Name -ilike 'data_graphic*.bh') { 1 }
  elseif ($_.Name -ieq 'data_patch.bh') { 2 }
  else { 3 }
}, Name

$updatedBhCount = 0
foreach ($bhFile in $bhCandidates) {
  if ($remaining.Count -eq 0) { break }
  $bigName = [System.IO.Path]::ChangeExtension($bhFile.Name, '.big')
  $bigPath = Join-Path $FifaDir $bigName
  if (-not (Test-Path -LiteralPath $bigPath)) { continue }

  $dir = Read-BigDirectory $bigPath
  if ($null -eq $dir) { continue }

  $hits = @()
  foreach ($relLower in @($remaining)) {
    if ($dir.Map.ContainsKey($relLower)) {
      $hits += $dir.Map[$relLower]
      [void]$remaining.Remove($relLower)
    }
  }
  if ($hits.Count -eq 0) { continue }

  # BACKUP FIRST — NEVER overwrite an existing original backup!
  $bakPath = Join-Path $BackupDir $bhFile.Name
  if (-not (Test-Path -LiteralPath $bakPath)) {
    Copy-Item -LiteralPath $bhFile.FullName -Destination $bakPath -Force
    Write-Host "  [BACKUP] Saved untouched $($bhFile.Name) -> originals\bh-backup\$($bhFile.Name)" -ForegroundColor Cyan
  } else {
    Write-Host "  [BACKUP] Preserving existing backup originals\bh-backup\$($bhFile.Name)" -ForegroundColor DarkCyan
  }

  $origBytes = [System.IO.File]::ReadAllBytes($bhFile.FullName)
  $magic = [System.Text.Encoding]::ASCII.GetString($origBytes, 0, 4)
  if ($magic -ne 'ViV4') { throw "Invalid BH header in $($bhFile.Name): $magic" }
  $bhCount = [int](Read-UInt32BE $origBytes 8)
  if ($bhCount -ne $dir.NumFiles -or (16 + $bhCount * 20) -ne $origBytes.Length) {
    throw "BH/BIG entry count mismatch for $($bhFile.Name): bh=$bhCount, big=$($dir.NumFiles)"
  }

  $newBytes = New-Object byte[] $origBytes.Length
  [Array]::Copy($origBytes, $newBytes, $origBytes.Length)

  $targetIndices = New-Object 'System.Collections.Generic.HashSet[int]'
  foreach ($h in $hits) {
    $entryOff = 16 + ($h.Index * 20)
    $bhStart = Read-UInt32BE $origBytes $entryOff
    $bhSize = Read-UInt32BE $origBytes ($entryOff + 4)
    $bhHash = Read-UInt64BE $origBytes ($entryOff + 12)
    if ($bhStart -ne $h.Offset -or $bhSize -ne $h.Size) {
      throw "$($bhFile.Name)[$($h.Index)] offset/size mismatch for $($h.Name)"
    }
    $expectedHash = Get-Djb2Hash64 $h.Name
    if ($bhHash -ne 0 -and $bhHash -ne $expectedHash) {
      throw "$($bhFile.Name)[$($h.Index)] unexpected hash for $($h.Name)"
    }
    # Zero 8-byte hash to mark external (identical to Creation Master 16 BhFile.Hide)
    for ($z = 0; $z -lt 8; $z++) {
      $newBytes[$entryOff + 12 + $z] = 0
    }
    [void]$targetIndices.Add($h.Index)
  }

  if ($bhFile.IsReadOnly) { $bhFile.IsReadOnly = $false }
  [System.IO.File]::WriteAllBytes($bhFile.FullName, $newBytes)

  # Step 3: Strict read-back verification!
  $verifyBytes = [System.IO.File]::ReadAllBytes($bhFile.FullName)
  if ($verifyBytes.Length -ne $origBytes.Length) {
    throw "Read-back size mismatch on $($bhFile.Name)"
  }
  $intact = 0
  for ($i = 0; $i -lt $bhCount; $i++) {
    $eo = 16 + ($i * 20)
    if ($targetIndices.Contains($i)) {
      if ((Read-UInt64BE $verifyBytes ($eo + 12)) -ne 0) {
        throw "Read-back failed: $($bhFile.Name)[$i] was not marked external!"
      }
    } else {
      for ($b = 0; $b -lt 20; $b++) {
        if ($verifyBytes[$eo + $b] -ne $origBytes[$eo + $b]) {
          throw "Read-back failed: non-target entry $($bhFile.Name)[$i] mutated!"
        }
      }
      $intact++
    }
  }
  $updatedBhCount++
  Write-Host "  [VERIFIED] $($bhFile.Name): $($hits.Count) loose file(s) externalized, $intact/$bhCount entries 100% intact." -ForegroundColor Green
}

if ($remaining.Count -gt 0) {
  Write-Warning "Some files were not listed in any top-level .bh (new/custom loose files): $(($remaining -join ', '))"
}

Write-Host "`n[3/3] Installation complete! ($($relFiles.Count) file(s) installed, $updatedBhCount .bh file(s) updated)" -ForegroundColor Cyan
Write-Host "Tip: You can safely re-run Install-Mod.ps1 anytime (including after installing FIP 16 V9.3)." -ForegroundColor Gray

if (-not $NoPause -and $Host.Name -eq 'ConsoleHost' -and -not [Console]::IsInputRedirected) {
  Read-Host "`nPress Enter to close" | Out-Null
}
