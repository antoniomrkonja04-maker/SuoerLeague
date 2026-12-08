<#
.SYNOPSIS
  Injects the Super League FIFA 16 DB plan into fifa_ng_db.db, eng_us.db, and ger_de.db.
.DESCRIPTION
  Runs in 32-bit Windows PowerShell using FifaLibrary16.dll.
  Always reads cleanly from untouched backups in originals\db-backup\ via writable temporary
  staging copies (never opens or writes backup files directly), applies all Super League
  updates idempotently, saves with exact CRCs via SaveDb(), reloads to verify integrity,
  and copies the verified .db files to the destination folder.
.PARAMETER PlanPath
  Path to superleague-db-plan.json.
.PARAMETER BackupDir
  Path to untouched originals\db-backup\ directory.
.PARAMETER FifaDir
  Target FIFA 16 installation directory (used when -OutDir is not specified).
.PARAMETER OutDir
  Optional output directory for staged/dry-run output (writes fifa_ng_db.db, eng_us.db, ger_de.db here).
.PARAMETER FifaLibraryDll
  Path to 32-bit Creation Master 16 FifaLibrary16.dll.
#>
[CmdletBinding()]
param(
  [string]$PlanPath = "",
  [string]$BackupDir = "",
  [string]$FifaDir = "D:\OnlineCareer\FIFA 16",
  [string]$OutDir = "",
  [string]$FifaLibraryDll = "C:\Program Files (x86)\Fifa Master\Creation Master 16\FifaLibrary16.dll"
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

if ([IntPtr]::Size -ne 4) {
  throw "inject-fifa16-db.ps1 must run in 32-bit PowerShell (C:\Windows\SysWOW64\WindowsPowerShell\v1.0\powershell.exe)."
}

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ModRoot = Split-Path -Parent $ScriptDir
if ([string]::IsNullOrWhiteSpace($PlanPath)) {
  $PlanPath = Join-Path $ModRoot "db-sync\superleague-db-plan.json"
}
if ([string]::IsNullOrWhiteSpace($BackupDir)) {
  $BackupDir = Join-Path $ModRoot "originals\db-backup"
}

if (-not (Test-Path -LiteralPath $FifaLibraryDll)) {
  throw "FifaLibrary16.dll not found at: $FifaLibraryDll"
}
if (-not (Test-Path -LiteralPath $PlanPath)) {
  throw "Super League DB plan JSON not found at: $PlanPath"
}
if (-not (Test-Path -LiteralPath $BackupDir)) {
  throw "Untouched DB backup directory not found at: $BackupDir"
}

Add-Type -AssemblyName System.Web.Extensions
[void][System.Reflection.Assembly]::LoadFrom($FifaLibraryDll)

function Read-JsonFile([string]$path) {
  $rawText = [System.IO.File]::ReadAllText($path, [System.Text.Encoding]::UTF8)
  $serializer = New-Object System.Web.Script.Serialization.JavaScriptSerializer
  $serializer.MaxJsonLength = [int]::MaxValue
  $serializer.RecursionLimit = 256
  return $serializer.DeserializeObject($rawText)
}

function Build-FieldMap($table) {
  $map = @{}
  foreach ($fd in $table.TableDescriptor.FieldDescriptors) {
    $map[$fd.FieldName] = $fd
  }
  return $map
}

function Set-ClampedInt($rec, $fieldMap, [string]$fieldName, [int]$value) {
  if (-not $fieldMap.ContainsKey($fieldName)) {
    throw "Field '$fieldName' not found in table '$($rec.TableDescriptor.TableName)'."
  }
  $fd = $fieldMap[$fieldName]
  $clamped = $value
  if ($clamped -lt $fd.RangeLow) { $clamped = $fd.RangeLow }
  if ($clamped -gt $fd.RangeHigh) { $clamped = $fd.RangeHigh }
  $ok = $rec.SetField($fieldName, [int]$clamped)
  if (-not $ok) {
    throw "SetField('$fieldName', $clamped) failed on table '$($rec.TableDescriptor.TableName)'."
  }
}

function Set-ClampedIntIfPresent($rec, $fieldMap, [string]$fieldName, $dict, [string]$key) {
  if ($dict.ContainsKey($key) -and $null -ne $dict[$key]) {
    Set-ClampedInt $rec $fieldMap $fieldName ([int]$dict[$key])
  }
}

function Copy-ToWritable([string]$srcPath, [string]$dstPath) {
  $dstParent = Split-Path -Parent $dstPath
  if (-not (Test-Path -LiteralPath $dstParent)) {
    New-Item -ItemType Directory -Path $dstParent -Force | Out-Null
  }
  if (Test-Path -LiteralPath $dstPath) {
    $existing = Get-Item -LiteralPath $dstPath
    if ($existing.IsReadOnly) {
      $existing.IsReadOnly = $false
    }
  }
  Copy-Item -LiteralPath $srcPath -Destination $dstPath -Force
  $copied = Get-Item -LiteralPath $dstPath
  if ($copied.IsReadOnly) {
    $copied.IsReadOnly = $false
  }
}

function Sanitize-PlayerNameForHuffman([string]$text, $allowedChars) {
  if ([string]::IsNullOrEmpty($text)) { return "" }
  $fallbackMap = @{
    ([char]0x011F) = 'g'; ([char]0x011E) = 'G'
    ([char]0x0130) = 'I'; ([char]0x0131) = 'i'
    ([char]0x016B) = 'u'; ([char]0x016A) = 'U'
    ([char]0x021B) = 't'; ([char]0x021A) = 'T'
    ([char]0x0219) = 's'; ([char]0x0218) = 'S'
    ([char]0x015F) = 's'; ([char]0x015E) = 'S'
    ([char]0x0163) = 't'; ([char]0x0162) = 'T'
    ([char]0x0103) = 'a'; ([char]0x0102) = 'A'
    ([char]0x0142) = 'l'; ([char]0x0141) = 'L'
    ([char]0x0111) = 'd'; ([char]0x0110) = 'D'
    ([char]0x00F0) = 'd'; ([char]0x00D0) = 'D'
    ([char]0x00FE) = 't'; ([char]0x00DE) = 'T'
    ([char]0x0107) = 'c'; ([char]0x0106) = 'C'
    ([char]0x010D) = 'c'; ([char]0x010C) = 'C'
    ([char]0x0161) = 's'; ([char]0x0160) = 'S'
    ([char]0x017E) = 'z'; ([char]0x017D) = 'Z'
    ([char]0x0159) = 'r'; ([char]0x0158) = 'R'
    ([char]0x0144) = 'n'; ([char]0x0143) = 'N'
    ([char]0x015B) = 's'; ([char]0x015A) = 'S'
    ([char]0x017A) = 'z'; ([char]0x0179) = 'Z'
    ([char]0x017C) = 'z'; ([char]0x017B) = 'Z'
    ([char]0x0119) = 'e'; ([char]0x0118) = 'E'
    ([char]0x0105) = 'a'; ([char]0x0104) = 'A'
  }
  $sb = New-Object System.Text.StringBuilder
  foreach ($ch in $text.ToCharArray()) {
    if ($allowedChars.ContainsKey($ch)) {
      [void]$sb.Append($ch)
    } elseif ($fallbackMap.ContainsKey($ch) -and $allowedChars.ContainsKey($fallbackMap[$ch])) {
      [void]$sb.Append($fallbackMap[$ch])
    } else {
      $decomposed = ([string]$ch).Normalize([System.Text.NormalizationForm]::FormD)
      $emitted = $false
      foreach ($dc in $decomposed.ToCharArray()) {
        if ($allowedChars.ContainsKey($dc)) {
          [void]$sb.Append($dc)
          $emitted = $true
          break
        }
      }
      if (-not $emitted -and [int]$ch -ge 32 -and [int]$ch -le 126) {
        [void]$sb.Append($ch)
      }
    }
  }
  return $sb.ToString()
}

Write-Host "[inject-fifa16-db] Loading plan: $PlanPath"
$plan = Read-JsonFile $PlanPath

$requiredBackupFiles = @(
  "fifa_ng_db.db",
  "fifa_ng_db-meta.xml",
  "eng_us.db",
  "eng_us-meta.xml",
  "ger_de.db",
  "ger_de-meta.xml"
)
foreach ($bf in $requiredBackupFiles) {
  $fullBf = Join-Path $BackupDir $bf
  if (-not (Test-Path -LiteralPath $fullBf)) {
    throw "Missing required backup file: $fullBf"
  }
}

$stageDir = Join-Path ([System.IO.Path]::GetTempPath()) ("f16-sl-inject-" + [Guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $stageDir -Force | Out-Null

try {
  # Stage untouched backups into writable temporary folder
  foreach ($bf in $requiredBackupFiles) {
    Copy-ToWritable (Join-Path $BackupDir $bf) (Join-Path $stageDir $bf)
  }

  $stageDbPath = Join-Path $stageDir "fifa_ng_db.db"
  $stageDbXml = Join-Path $stageDir "fifa_ng_db-meta.xml"

  Write-Host "[inject-fifa16-db] Opening staged fifa_ng_db.db..."
  $db = New-Object FifaLibrary.DbFile($stageDbPath, $stageDbXml)

  $pnTable  = $db.GetTable("playernames")
  $plTable  = $db.GetTable("players")
  $tmTable  = $db.GetTable("teams")
  $tplTable = $db.GetTable("teamplayerlinks")
  $dtsTable = $db.GetTable("default_teamsheets")
  $dtdTable = $db.GetTable("defaultteamdata")
  $frmTable = $db.GetTable("formations")
  $tsTable  = $db.GetTable("teamsheets")
  $lgTable  = $db.GetTable("leagues")
  $ltlTable = $db.GetTable("leagueteamlinks")
  $natTable = $db.GetTable("nations")

  $pnFields  = Build-FieldMap $pnTable
  $plFields  = Build-FieldMap $plTable
  $tmFields  = Build-FieldMap $tmTable
  $tplFields = Build-FieldMap $tplTable
  $dtsFields = Build-FieldMap $dtsTable
  $dtdFields = Build-FieldMap $dtdTable
  $frmFields = Build-FieldMap $frmTable
  $tsFields  = Build-FieldMap $tsTable
  $lgFields  = Build-FieldMap $lgTable
  $ltlFields = Build-FieldMap $ltlTable
  $natFields = Build-FieldMap $natTable

  # ==========================================================================
  # (a) playernames: reuse existing exact names, append missing names cleanly
  # ==========================================================================
  $existingNameById = @{}
  $existingIdByName = @{}
  $allowedNameChars = @{}
  $maxExistingNameId = 0

  for ($i = 0; $i -lt $pnTable.NValidRecords; $i++) {
    $rec = $pnTable.Records[$i]
    $nid = $rec.GetIntField("nameid")
    $nm = $rec.GetStringField("name")
    $existingNameById[$nid] = $nm
    if (-not $existingIdByName.ContainsKey($nm)) {
      $existingIdByName[$nm] = $nid
    }
    if ($nid -gt $maxExistingNameId) {
      $maxExistingNameId = $nid
    }
    foreach ($ch in $nm.ToCharArray()) {
      $allowedNameChars[$ch] = $true
    }
  }

  $nameIdRangeHigh = $pnFields["nameid"].RangeHigh
  $remappedNameIds = @{}
  $namesToAdd = New-Object System.Collections.Generic.List[hashtable]
  $sanitizedCount = 0

  $planNewNames = $plan["newPlayerNames"]
  if ($null -ne $planNewNames) {
    foreach ($entry in $planNewNames) {
      $planNid = [int]$entry["nameid"]
      $rawName = [string]$entry["name"]
      $safeName = Sanitize-PlayerNameForHuffman $rawName $allowedNameChars
      if ($safeName -ne $rawName) {
        $sanitizedCount++
      }
      $commId = if ($entry.ContainsKey("commentaryid") -and $null -ne $entry["commentaryid"]) { [int]$entry["commentaryid"] } else { 900000 }

      if ($existingIdByName.ContainsKey($safeName)) {
        $remappedNameIds[$planNid] = $existingIdByName[$safeName]
        continue
      }

      $assignedNid = $planNid
      if ($existingNameById.ContainsKey($assignedNid)) {
        $maxExistingNameId++
        $assignedNid = $maxExistingNameId
      } elseif ($assignedNid -gt $maxExistingNameId) {
        $maxExistingNameId = $assignedNid
      }

      if ($assignedNid -gt $nameIdRangeHigh) {
        throw "playernames nameid $assignedNid exceeds RangeHigh $nameIdRangeHigh."
      }

      $existingNameById[$assignedNid] = $safeName
      $existingIdByName[$safeName] = $assignedNid
      $remappedNameIds[$planNid] = $assignedNid
      $namesToAdd.Add(@{
        nameid       = $assignedNid
        name         = $safeName
        commentaryid = $commId
      })
    }
  }

  if ($namesToAdd.Count -gt 0) {
    $oldPnCount = $pnTable.NValidRecords
    $newPnCount = $oldPnCount + $namesToAdd.Count
    [void]$pnTable.ResizeRecords($newPnCount)
    for ($k = 0; $k -lt $namesToAdd.Count; $k++) {
      $item = $namesToAdd[$k]
      $rec = $pnTable.Records[$oldPnCount + $k]
      if ($null -eq $rec) {
        $rec = New-Object FifaLibrary.Record($pnTable.TableDescriptor)
        $pnTable.Records[$oldPnCount + $k] = $rec
      }
      Set-ClampedInt $rec $pnFields "nameid" ([int]$item.nameid)
      Set-ClampedInt $rec $pnFields "commentaryid" ([int]$item.commentaryid)
      $nameOk = $rec.SetField("name", [string]$item.name)
      if (-not $nameOk) {
        throw "Failed to set playernames.name='$($item.name)' for nameid=$($item.nameid)."
      }
    }
    $pnTable.NValidRecords = $newPnCount
    $pnTable.SortByKeys()
  }
  Write-Host ("[inject-fifa16-db] playernames: +{0} appended (total={1}, sanitized={2})" -f $namesToAdd.Count, $pnTable.NValidRecords, $sanitizedCount)

  # ==========================================================================
  # (b) players: update ratings, names, positions, birthdate, nationality, 33 attrs
  # ==========================================================================
  $playerRecById = @{}
  for ($i = 0; $i -lt $plTable.NValidRecords; $i++) {
    $rec = $plTable.Records[$i]
    $playerRecById[$rec.GetIntField("playerid")] = $rec
  }

  $slPlayerIdSet = @{}
  $reallocatedPlayerIdSet = @{}
  $playersUpdated = 0

  foreach ($p in $plan["players"]) {
    $plId = [int]$p["playerid"]
    if (-not $playerRecById.ContainsKey($plId)) {
      throw "Mapped playerid $plId ($($p['careerName'])) not found in fifa_ng_db.db players table."
    }
    $slPlayerIdSet[$plId] = $true
    if ($p.ContainsKey("matchType") -and [string]$p["matchType"] -eq "reallocated_slot") {
      $reallocatedPlayerIdSet[$plId] = $true
    }

    $rec = $playerRecById[$plId]

    foreach ($nf in @("firstnameid", "lastnameid", "commonnameid", "playerjerseynameid")) {
      $rawNid = [int]$p[$nf]
      $resolvedNid = if ($remappedNameIds.ContainsKey($rawNid)) { [int]$remappedNameIds[$rawNid] } else { $rawNid }
      if (-not $existingNameById.ContainsKey($resolvedNid)) {
        throw "Dangling $nf=$resolvedNid for playerid=$plId ($($p['careerName']))."
      }
      Set-ClampedInt $rec $plFields $nf $resolvedNid
    }

    Set-ClampedIntIfPresent $rec $plFields "overallrating"           $p "overallrating"
    Set-ClampedIntIfPresent $rec $plFields "potential"               $p "potential"
    Set-ClampedIntIfPresent $rec $plFields "preferredposition1"      $p "preferredposition1"
    Set-ClampedIntIfPresent $rec $plFields "preferredposition2"      $p "preferredposition2"
    Set-ClampedIntIfPresent $rec $plFields "preferredposition3"      $p "preferredposition3"
    Set-ClampedIntIfPresent $rec $plFields "preferredposition4"      $p "preferredposition4"
    Set-ClampedIntIfPresent $rec $plFields "nationality"             $p "nationality"
    Set-ClampedIntIfPresent $rec $plFields "birthdate"               $p "birthdate"
    Set-ClampedIntIfPresent $rec $plFields "preferredfoot"           $p "preferredfoot"
    Set-ClampedIntIfPresent $rec $plFields "skillmoves"              $p "skillmoves"
    Set-ClampedIntIfPresent $rec $plFields "weakfootabilitytypecode" $p "weakfootabilitytypecode"
    Set-ClampedIntIfPresent $rec $plFields "attackingworkrate"       $p "attackingworkrate"
    Set-ClampedIntIfPresent $rec $plFields "defensiveworkrate"       $p "defensiveworkrate"
    Set-ClampedIntIfPresent $rec $plFields "internationalrep"        $p "internationalrep"
    Set-ClampedInt $rec $plFields "isretiring" 0
    Set-ClampedInt $rec $plFields "gender" 0

    $preserveAppearance = $true
    if ($p.ContainsKey("preserveAppearance")) {
      $preserveAppearance = [bool]$p["preserveAppearance"]
    }
    if (-not $preserveAppearance) {
      Set-ClampedIntIfPresent $rec $plFields "headclasscode"      $p "headclasscode"
      Set-ClampedIntIfPresent $rec $plFields "hashighqualityhead" $p "hashighqualityhead"
      Set-ClampedIntIfPresent $rec $plFields "height"             $p "height"
      Set-ClampedIntIfPresent $rec $plFields "weight"             $p "weight"
    }

    $attrs = $p["attributes"]
    if ($null -ne $attrs) {
      foreach ($attrKey in $attrs.Keys) {
        if ($plFields.ContainsKey($attrKey)) {
          Set-ClampedInt $rec $plFields $attrKey ([int]$attrs[$attrKey])
        }
      }
    }

    $playersUpdated++
  }
  Write-Host ("[inject-fifa16-db] players: updated {0} Super League players" -f $playersUpdated)

  # ==========================================================================
  # (c) teamplayerlinks: clean old SL & moved-player club links, assign squads
  # ==========================================================================
  $leagueConfig = $plan["leagueConfig"]
  $slTeamIdSet = @{}
  foreach ($tid in $leagueConfig["superLeagueTeamIds"]) {
    $slTeamIdSet[[int]$tid] = $true
  }

  # Identify national teams (leagueid 78 = International, 2136 = International Women)
  $origTeamLeague = @{}
  $natTeamIdSet = @{}
  for ($i = 0; $i -lt $ltlTable.NValidRecords; $i++) {
    $r = $ltlTable.Records[$i]
    $tid = $r.GetIntField("teamid")
    $lid = $r.GetIntField("leagueid")
    $origTeamLeague[$tid] = $lid
    if ($lid -eq 78 -or $lid -eq 2136) {
      $natTeamIdSet[$tid] = $true
    }
  }

  $backfillPlayerIdSet = @{}
  if ($null -ne $plan["nonSlBackfills"]) {
    foreach ($bf in $plan["nonSlBackfills"]) {
      $backfillPlayerIdSet[[int]$bf["playerid"]] = $true
    }
  }

  $tplFieldNames = @()
  foreach ($fd in $tplTable.TableDescriptor.FieldDescriptors) {
    $tplFieldNames += $fd.FieldName
  }

  $finalRecs = New-Object System.Collections.Generic.List[FifaLibrary.Record]
  $seenPair = @{}
  $hasClubLink = @{}
  $removedOldLinks = 0

  for ($i = 0; $i -lt $tplTable.NValidRecords; $i++) {
    $rec = $tplTable.Records[$i]
    $tid = $rec.GetIntField("teamid")
    $plId = $rec.GetIntField("playerid")

    # Remove all old links of the 30 Super League teams
    if ($slTeamIdSet.ContainsKey($tid)) {
      $removedOldLinks++
      continue
    }

    # Remove Super League players from old clubs / Free Agents
    # (keep national team links for real matched players; remove for reallocated donors)
    if ($slPlayerIdSet.ContainsKey($plId)) {
      if ($natTeamIdSet.ContainsKey($tid) -and (-not $reallocatedPlayerIdSet.ContainsKey($plId))) {
        # Keep authentic national team call-up for matched real player
      } else {
        $removedOldLinks++
        continue
      }
    }

    # Remove backfill players from Free Agents (111592) before assigning to non-SL club
    if ($backfillPlayerIdSet.ContainsKey($plId) -and $tid -eq 111592) {
      $removedOldLinks++
      continue
    }

    $pairKey = "${tid}:${plId}"
    if ($seenPair.ContainsKey($pairKey)) {
      continue
    }
    $seenPair[$pairKey] = $true

    $finalRecs.Add($rec)
    if (-not $natTeamIdSet.ContainsKey($tid)) {
      $hasClubLink[$plId] = $true
    }
  }

  function New-CleanLinkRecord([int]$tid, [int]$plId, [int]$pos, [int]$jersey) {
    $r = New-Object FifaLibrary.Record($tplTable.TableDescriptor)
    foreach ($fn in $tplFieldNames) {
      Set-ClampedInt $r $tplFields $fn 0
    }
    Set-ClampedInt $r $tplFields "teamid" $tid
    Set-ClampedInt $r $tplFields "playerid" $plId
    Set-ClampedInt $r $tplFields "position" $pos
    Set-ClampedInt $r $tplFields "jerseynumber" $jersey
    Set-ClampedInt $r $tplFields "form" 3
    Set-ClampedInt $r $tplFields "prevform" 3
    return $r
  }

  # Add all Super League squad links (guaranteeing unique jersey numbers 1..99 per team)
  $usedJerseysByTeam = @{}
  $slLinksAdded = 0
  foreach ($lnk in $plan["teamPlayerLinks"]) {
    $tid = [int]$lnk["teamid"]
    $plId = [int]$lnk["playerid"]
    $pos = [int]$lnk["position"]
    $jersey = [int]$lnk["jerseynumber"]

    if (-not $usedJerseysByTeam.ContainsKey($tid)) {
      $usedJerseysByTeam[$tid] = @{}
    }
    if ($jersey -lt 1 -or $jersey -gt 99 -or $usedJerseysByTeam[$tid].ContainsKey($jersey)) {
      $jersey = 1
      while ($jersey -le 99 -and $usedJerseysByTeam[$tid].ContainsKey($jersey)) {
        $jersey++
      }
    }
    $usedJerseysByTeam[$tid][$jersey] = $true

    $pairKey = "${tid}:${plId}"
    if ($seenPair.ContainsKey($pairKey)) {
      throw "Duplicate Super League teamplayerlinks pair ($tid, $plId)."
    }
    $seenPair[$pairKey] = $true
    $hasClubLink[$plId] = $true
    $finalRecs.Add((New-CleanLinkRecord $tid $plId $pos $jersey))
    $slLinksAdded++
  }

  # Add non-SL backfill links
  $backfillsAdded = 0
  if ($null -ne $plan["nonSlBackfills"]) {
    foreach ($bf in $plan["nonSlBackfills"]) {
      $tid = [int]$bf["teamid"]
      $plId = [int]$bf["playerid"]
      $pos = if ($bf.ContainsKey("position")) { [int]$bf["position"] } else { 29 }
      $jersey = if ($bf.ContainsKey("jerseynumber")) { [int]$bf["jerseynumber"] } else { 98 }
      $pairKey = "${tid}:${plId}"
      if (-not $seenPair.ContainsKey($pairKey)) {
        $seenPair[$pairKey] = $true
        $hasClubLink[$plId] = $true
        $finalRecs.Add((New-CleanLinkRecord $tid $plId $pos $jersey))
        $backfillsAdded++
      }
    }
  }

  # Move displaced original SL club players to Free Agents (111592) so zero players are orphaned
  $displacedAdded = 0
  if ($null -ne $plan["displacedToFreeAgents"]) {
    foreach ($disp in $plan["displacedToFreeAgents"]) {
      $plId = [int]$disp["playerid"]
      $targetTid = if ($disp.ContainsKey("targetTeamId")) { [int]$disp["targetTeamId"] } else { 111592 }
      if (-not $hasClubLink.ContainsKey($plId)) {
        $pairKey = "${targetTid}:${plId}"
        if (-not $seenPair.ContainsKey($pairKey)) {
          $seenPair[$pairKey] = $true
          $hasClubLink[$plId] = $true
          $finalRecs.Add((New-CleanLinkRecord $targetTid $plId 29 99))
          $displacedAdded++
        }
      }
    }
  }

  # Safety net: ensure every player in players table has at least one club/FA link
  $extraFaAdded = 0
  foreach ($plId in $playerRecById.Keys) {
    if (-not $hasClubLink.ContainsKey($plId)) {
      $pairKey = "111592:${plId}"
      if (-not $seenPair.ContainsKey($pairKey)) {
        $seenPair[$pairKey] = $true
        $hasClubLink[$plId] = $true
        $finalRecs.Add((New-CleanLinkRecord 111592 $plId 29 99))
        $extraFaAdded++
      }
    }
  }

  # Rebuild teamplayerlinks table cleanly (reusing kept Record objects for speed)
  $tplCount = $finalRecs.Count
  [void]$tplTable.ResizeRecords($tplCount)
  for ($i = 0; $i -lt $tplCount; $i++) {
    $rec = $finalRecs[$i]
    Set-ClampedInt $rec $tplFields "artificialkey" $i
    $tplTable.Records[$i] = $rec
  }
  $tplTable.NValidRecords = $tplCount
  $tplTable.SortByKeys()
  Write-Host ("[inject-fifa16-db] teamplayerlinks: total={0} (removed={1}, slAdded={2}, backfills={3}, displacedFA={4}, extraFA={5})" -f $tplCount, $removedOldLinks, $slLinksAdded, $backfillsAdded, $displacedAdded, $extraFaAdded)

  # Build current roster index by teamid for teamsheet verification and non-SL sanitization
  $rosterByTeam = @{}
  for ($i = 0; $i -lt $tplTable.NValidRecords; $i++) {
    $r = $tplTable.Records[$i]
    $tid = $r.GetIntField("teamid")
    $plId = $r.GetIntField("playerid")
    if (-not $rosterByTeam.ContainsKey($tid)) {
      $rosterByTeam[$tid] = New-Object System.Collections.Generic.List[int]
    }
    $rosterByTeam[$tid].Add($plId)
  }

  # ==========================================================================
  # (d) default_teamsheets, defaultteamdata, formations, teamsheets
  # ==========================================================================
  $dtsByTeam = @{}
  for ($i = 0; $i -lt $dtsTable.NValidRecords; $i++) {
    $dtsByTeam[$dtsTable.Records[$i].GetIntField("teamid")] = $dtsTable.Records[$i]
  }
  $dtdByTeam = @{}
  for ($i = 0; $i -lt $dtdTable.NValidRecords; $i++) {
    $dtdByTeam[$dtdTable.Records[$i].GetIntField("teamid")] = $dtdTable.Records[$i]
  }
  $frmByTeam = @{}
  for ($i = 0; $i -lt $frmTable.NValidRecords; $i++) {
    $fTid = $frmTable.Records[$i].GetIntField("teamid")
    if ($fTid -gt 0 -and -not $frmByTeam.ContainsKey($fTid)) {
      $frmByTeam[$fTid] = $frmTable.Records[$i]
    }
  }
  $tsRowsByTeam = @{}
  for ($i = 0; $i -lt $tsTable.NValidRecords; $i++) {
    $tTid = $tsTable.Records[$i].GetIntField("teamid")
    if ($tTid -gt 0) {
      if (-not $tsRowsByTeam.ContainsKey($tTid)) {
        $tsRowsByTeam[$tTid] = New-Object System.Collections.Generic.List[object]
      }
      $tsRowsByTeam[$tTid].Add($tsTable.Records[$i])
    }
  }

  $setPieceFields = @(
    "captainid",
    "penaltytakerid",
    "freekicktakerid",
    "leftfreekicktakerid",
    "rightfreekicktakerid",
    "longkicktakerid",
    "leftcornerkicktakerid",
    "rightcornerkicktakerid"
  )

  function Apply-SheetPlanToRecord($rec, $fieldMap, $sheetPlan) {
    Set-ClampedIntIfPresent $rec $fieldMap "formationaudioid" $sheetPlan "formationaudioid"

    $positions = $sheetPlan["positions"]
    for ($s = 0; $s -le 10; $s++) {
      $posVal = if ($s -lt $positions.Count) { [int]$positions[$s] } else { 0 }
      Set-ClampedInt $rec $fieldMap ("position$s") $posVal
    }

    $offsets = $sheetPlan["offsets"]
    for ($s = 0; $s -le 10; $s++) {
      if ($s -lt $offsets.Count) {
        $offObj = $offsets[$s]
        [void]$rec.SetField(("offset${s}x"), [single]$offObj["x"])
        [void]$rec.SetField(("offset${s}y"), [single]$offObj["y"])
      }
    }

    $pids = $sheetPlan["playerids"]
    for ($s = 0; $s -le 51; $s++) {
      $pVal = if ($s -lt $pids.Count) { [int]$pids[$s] } else { -1 }
      Set-ClampedInt $rec $fieldMap ("playerid$s") $pVal
    }

    foreach ($spf in $setPieceFields) {
      Set-ClampedIntIfPresent $rec $fieldMap $spf $sheetPlan $spf
    }
  }

  $slSheetsUpdated = 0
  $slTeamSheetsUpdated = 0
  foreach ($sheet in $plan["defaultTeamSheets"]) {
    $tid = [int]$sheet["teamid"]
    if (-not $dtsByTeam.ContainsKey($tid)) {
      throw "default_teamsheets row not found for Super League teamid=$tid."
    }
    Apply-SheetPlanToRecord $dtsByTeam[$tid] $dtsFields $sheet
    $slSheetsUpdated++

    # Keep defaultteamdata & formations aligned with formation positions/offsets
    if ($dtdByTeam.ContainsKey($tid)) {
      $dtdRec = $dtdByTeam[$tid]
      $positions = $sheet["positions"]
      $offsets = $sheet["offsets"]
      for ($s = 0; $s -le 10; $s++) {
        if ($s -lt $positions.Count) {
          Set-ClampedInt $dtdRec $dtdFields ("position$s") ([int]$positions[$s])
        }
        if ($s -lt $offsets.Count) {
          [void]$dtdRec.SetField(("offset${s}x"), [single]$offsets[$s]["x"])
          [void]$dtdRec.SetField(("offset${s}y"), [single]$offsets[$s]["y"])
        }
      }
    }

    if ($frmByTeam.ContainsKey($tid)) {
      $frmRec = $frmByTeam[$tid]
      Set-ClampedIntIfPresent $frmRec $frmFields "formationaudioid" $sheet "formationaudioid"
      $positions = $sheet["positions"]
      $offsets = $sheet["offsets"]
      for ($s = 0; $s -le 10; $s++) {
        if ($s -lt $positions.Count) {
          Set-ClampedInt $frmRec $frmFields ("position$s") ([int]$positions[$s])
        }
        if ($s -lt $offsets.Count) {
          [void]$frmRec.SetField(("offset${s}x"), [single]$offsets[$s]["x"])
          [void]$frmRec.SetField(("offset${s}y"), [single]$offsets[$s]["y"])
        }
      }
    }

    # Update teamsheets if any rows exist for this teamid
    if ($tsRowsByTeam.ContainsKey($tid)) {
      foreach ($tsRec in $tsRowsByTeam[$tid]) {
        Apply-SheetPlanToRecord $tsRec $tsFields $sheet
        $slTeamSheetsUpdated++
      }
    }
  }

  # Sanitize non-SL default_teamsheets where any player was moved to a Super League team
  $nonSlSheetsSanitized = 0
  foreach ($tid in $dtsByTeam.Keys) {
    if ($slTeamIdSet.ContainsKey($tid)) { continue }
    if (-not $rosterByTeam.ContainsKey($tid)) { continue }

    $validSet = @{}
    foreach ($rp in $rosterByTeam[$tid]) { $validSet[$rp] = $true }

    $rec = $dtsByTeam[$tid]
    $needsFix = $false
    $seenSheetPids = @{}
    for ($s = 0; $s -le 51; $s++) {
      $pv = $rec.GetIntField("playerid$s")
      if ($pv -gt 0) {
        if ((-not $validSet.ContainsKey($pv)) -or $seenSheetPids.ContainsKey($pv)) {
          $needsFix = $true
          break
        }
        $seenSheetPids[$pv] = $true
      }
    }
    if (-not $needsFix) {
      foreach ($spf in $setPieceFields) {
        $spv = $rec.GetIntField($spf)
        if ($spv -gt 0 -and (-not $validSet.ContainsKey($spv))) {
          $needsFix = $true
          break
        }
      }
    }
    if (-not $needsFix) { continue }

    # Keep valid slots in place; collect unused roster players sorted by OVR desc
    $slots = New-Object int[] 52
    for ($s = 0; $s -lt 52; $s++) { $slots[$s] = -1 }
    $usedInSheet = @{}
    for ($s = 0; $s -lt 52; $s++) {
      $pv = $rec.GetIntField("playerid$s")
      if ($pv -gt 0 -and $validSet.ContainsKey($pv) -and (-not $usedInSheet.ContainsKey($pv))) {
        $slots[$s] = $pv
        $usedInSheet[$pv] = $true
      }
    }

    $unused = New-Object System.Collections.Generic.List[hashtable]
    foreach ($rp in $rosterByTeam[$tid]) {
      if (-not $usedInSheet.ContainsKey($rp)) {
        $pr = $playerRecById[$rp]
        $ovr = if ($null -ne $pr) { $pr.GetIntField("overallrating") } else { 50 }
        $pp1 = if ($null -ne $pr) { $pr.GetIntField("preferredposition1") } else { 14 }
        $unused.Add(@{ id = $rp; ovr = $ovr; pos = $pp1 })
      }
    }
    $unusedSorted = @($unused | Sort-Object -Property @{ Expression = { $_.ovr }; Descending = $true })
    $unusedQueue = New-Object System.Collections.Generic.List[hashtable]
    foreach ($u in $unusedSorted) { $unusedQueue.Add($u) }

    # Ensure slot 0 (GK) is filled first with a GK if available
    if ($slots[0] -lt 0 -and $unusedQueue.Count -gt 0) {
      $gkIdx = -1
      for ($u = 0; $u -lt $unusedQueue.Count; $u++) {
        if ($unusedQueue[$u].pos -eq 0) { $gkIdx = $u; break }
      }
      if ($gkIdx -lt 0) { $gkIdx = 0 }
      $slots[0] = $unusedQueue[$gkIdx].id
      $unusedQueue.RemoveAt($gkIdx)
    }

    # Fill any empty starting/bench slots (1..17) preferring outfielders
    for ($s = 1; $s -le 17; $s++) {
      if ($slots[$s] -lt 0 -and $unusedQueue.Count -gt 0) {
        $pickIdx = -1
        for ($u = 0; $u -lt $unusedQueue.Count; $u++) {
          if ($unusedQueue[$u].pos -ne 0) { $pickIdx = $u; break }
        }
        if ($pickIdx -lt 0) { $pickIdx = 0 }
        $slots[$s] = $unusedQueue[$pickIdx].id
        $unusedQueue.RemoveAt($pickIdx)
      }
    }

    # Compact reserves (18..51)
    $resList = New-Object System.Collections.Generic.List[int]
    for ($s = 18; $s -lt 52; $s++) {
      if ($slots[$s] -gt 0) { $resList.Add($slots[$s]) }
      $slots[$s] = -1
    }
    foreach ($u in $unusedQueue) { $resList.Add($u.id) }
    for ($rIdx = 0; $rIdx -lt $resList.Count -and (18 + $rIdx) -lt 52; $rIdx++) {
      $slots[18 + $rIdx] = $resList[$rIdx]
    }

    for ($s = 0; $s -lt 52; $s++) {
      Set-ClampedInt $rec $dtsFields ("playerid$s") $slots[$s]
    }

    # Pick a valid outfield starter for invalid captain / set-piece takers
    $fallbackTaker = $slots[0]
    for ($s = 1; $s -le 10; $s++) {
      if ($slots[$s] -gt 0) { $fallbackTaker = $slots[$s]; break }
    }
    foreach ($spf in $setPieceFields) {
      $spv = $rec.GetIntField($spf)
      if ($spv -le 0 -or (-not $validSet.ContainsKey($spv))) {
        Set-ClampedInt $rec $dtsFields $spf $fallbackTaker
      }
    }
    $nonSlSheetsSanitized++
  }
  Write-Host ("[inject-fifa16-db] default_teamsheets: slUpdated={0}, teamsheetsUpdated={1}, nonSlSanitized={2}" -f $slSheetsUpdated, $slTeamSheetsUpdated, $nonSlSheetsSanitized)

  # ==========================================================================
  # (e) teams: update ratings, matchday ratings, rivalteam, budget, set-pieces
  # ==========================================================================
  $teamRecById = @{}
  for ($i = 0; $i -lt $tmTable.NValidRecords; $i++) {
    $teamRecById[$tmTable.Records[$i].GetIntField("teamid")] = $tmTable.Records[$i]
  }

  $teamsUpdated = 0
  foreach ($tm in $plan["teams"]) {
    $tid = [int]$tm["teamid"]
    if (-not $teamRecById.ContainsKey($tid)) {
      throw "Super League teamid=$tid ($($tm['careerTeamName'])) not found in teams table."
    }
    $rec = $teamRecById[$tid]
    Set-ClampedInt $rec $tmFields "overallrating"          ([int]$tm["overallrating"])
    Set-ClampedInt $rec $tmFields "attackrating"           ([int]$tm["attackrating"])
    Set-ClampedInt $rec $tmFields "midfieldrating"         ([int]$tm["midfieldrating"])
    Set-ClampedInt $rec $tmFields "defenserating"          ([int]$tm["defenserating"])
    Set-ClampedInt $rec $tmFields "matchdayoverallrating"  ([int]$tm["overallrating"])
    Set-ClampedInt $rec $tmFields "matchdayattackrating"   ([int]$tm["attackrating"])
    Set-ClampedInt $rec $tmFields "matchdaymidfieldrating" ([int]$tm["midfieldrating"])
    Set-ClampedInt $rec $tmFields "matchdaydefenserating"  ([int]$tm["defenserating"])
    Set-ClampedIntIfPresent $rec $tmFields "transferbudget" $tm "transferbudget"
    Set-ClampedIntIfPresent $rec $tmFields "rivalteam"      $tm "rivalteam"

    foreach ($spf in $setPieceFields) {
      Set-ClampedIntIfPresent $rec $tmFields $spf $tm $spf
    }
    $teamsUpdated++
  }

  # Sanitize non-SL team set-piece takers if their previous player moved away
  $nonSlTeamsSanitized = 0
  foreach ($tid in $teamRecById.Keys) {
    if ($slTeamIdSet.ContainsKey($tid)) { continue }
    if (-not $rosterByTeam.ContainsKey($tid)) { continue }
    $validSet = @{}
    foreach ($rp in $rosterByTeam[$tid]) { $validSet[$rp] = $true }
    $rec = $teamRecById[$tid]
    $fallbackTaker = -1
    if ($dtsByTeam.ContainsKey($tid)) {
      for ($s = 1; $s -le 10; $s++) {
        $cand = $dtsByTeam[$tid].GetIntField("playerid$s")
        if ($cand -gt 0 -and $validSet.ContainsKey($cand)) { $fallbackTaker = $cand; break }
      }
      if ($fallbackTaker -lt 0) {
        $cand0 = $dtsByTeam[$tid].GetIntField("playerid0")
        if ($cand0 -gt 0 -and $validSet.ContainsKey($cand0)) { $fallbackTaker = $cand0 }
      }
    }
    if ($fallbackTaker -lt 0 -and $rosterByTeam[$tid].Count -gt 0) {
      $fallbackTaker = $rosterByTeam[$tid][0]
    }
    if ($fallbackTaker -le 0) { continue }
    $fixedAny = $false
    foreach ($spf in $setPieceFields) {
      $spv = $rec.GetIntField($spf)
      if ($spv -gt 0 -and (-not $validSet.ContainsKey($spv))) {
        Set-ClampedInt $rec $tmFields $spf $fallbackTaker
        $fixedAny = $true
      }
    }
    if ($fixedAny) { $nonSlTeamsSanitized++ }
  }
  Write-Host ("[inject-fifa16-db] teams: updated={0}, nonSlSanitized={1}" -f $teamsUpdated, $nonSlTeamsSanitized)

  # ==========================================================================
  # (f) leagues, nations, leagueteamlinks: place all 30 SL teams in SUPER LEAGUE
  # ==========================================================================
  $slLeagueId = [int]$leagueConfig["superLeagueId"]
  $slLeagueName = [string]$leagueConfig["superLeagueName"]
  $slCountryId = [int]$leagueConfig["superLeagueCountryId"]
  $slLevel = if ($leagueConfig.ContainsKey("superLeagueLevel")) { [int]$leagueConfig["superLeagueLevel"] } else { 1 }
  $slTopTier = if ($leagueConfig.ContainsKey("superLeagueTopTier")) { [int]$leagueConfig["superLeagueTopTier"] } else { 1 }
  $rowLeagueId = [int]$leagueConfig["displacedRowLeagueId"]
  $rowCountryId = [int]$leagueConfig["displacedRowCountryId"]
  $rowName = [string]$leagueConfig["displacedRowName"]

  $foundSlLeague = $false
  for ($i = 0; $i -lt $lgTable.NValidRecords; $i++) {
    $rec = $lgTable.Records[$i]
    $lid = $rec.GetIntField("leagueid")
    if ($lid -eq $slLeagueId) {
      [void]$rec.SetField("leaguename", $slLeagueName)
      Set-ClampedInt $rec $lgFields "countryid" $slCountryId
      Set-ClampedInt $rec $lgFields "level" $slLevel
      Set-ClampedInt $rec $lgFields "iswithintransferwindow" 1
      $foundSlLeague = $true
    } elseif ($lid -eq $rowLeagueId) {
      [void]$rec.SetField("leaguename", $rowName)
      Set-ClampedInt $rec $lgFields "countryid" $rowCountryId
    }
  }
  if (-not $foundSlLeague) {
    throw "Target Super League leagueid=$slLeagueId not found in leagues table."
  }

  for ($i = 0; $i -lt $natTable.NValidRecords; $i++) {
    $rec = $natTable.Records[$i]
    $nid = $rec.GetIntField("nationid")
    if ($nid -eq $slCountryId) {
      [void]$rec.SetField("nationname", $slLeagueName)
      Set-ClampedInt $rec $natFields "top_tier" $slTopTier
    } elseif ($nid -eq $rowCountryId) {
      [void]$rec.SetField("nationname", $rowName)
    }
  }

  $slTeamPosById = @{}
  foreach ($tm in $plan["teams"]) {
    $slTeamPosById[[int]$tm["teamid"]] = [int]$tm["tablePosition"]
  }
  $displacedRowById = @{}
  if ($null -ne $leagueConfig["displacedRowTeams"]) {
    foreach ($dt in $leagueConfig["displacedRowTeams"]) {
      $displacedRowById[[int]$dt["teamid"]] = $dt
    }
  }

  $slMoved = 0
  $rowMoved = 0
  $ltlByLeague = @{}
  $statResetFields = @(
    "points", "nummatchesplayed", "homewins", "awaywins",
    "homedraws", "awaydraws", "homelosses", "awaylosses",
    "homegf", "homega", "awaygf", "awayga",
    "champion", "hasachievedobjective", "unbeatenallcomps",
    "unbeatenleague", "unbeatenhome", "unbeatenaway"
  )

  for ($i = 0; $i -lt $ltlTable.NValidRecords; $i++) {
    $rec = $ltlTable.Records[$i]
    $tid = $rec.GetIntField("teamid")
    if ($slTeamPosById.ContainsKey($tid)) {
      $posVal = $slTeamPosById[$tid]
      Set-ClampedInt $rec $ltlFields "leagueid" $slLeagueId
      Set-ClampedInt $rec $ltlFields "prevleagueid" $slLeagueId
      Set-ClampedInt $rec $ltlFields "currenttableposition" $posVal
      Set-ClampedInt $rec $ltlFields "previousyeartableposition" $posVal
      foreach ($sf in $statResetFields) {
        if ($ltlFields.ContainsKey($sf)) {
          Set-ClampedInt $rec $ltlFields $sf 0
        }
      }
      $slMoved++
    } elseif ($displacedRowById.ContainsKey($tid)) {
      $dt = $displacedRowById[$tid]
      $targetLid = [int]$dt["targetLeagueId"]
      $posVal = [int]$dt["tablePosition"]
      Set-ClampedInt $rec $ltlFields "leagueid" $targetLid
      Set-ClampedInt $rec $ltlFields "prevleagueid" $targetLid
      Set-ClampedInt $rec $ltlFields "currenttableposition" $posVal
      Set-ClampedInt $rec $ltlFields "previousyeartableposition" $posVal
      $rowMoved++
    }

    $curLid = $rec.GetIntField("leagueid")
    if (-not $ltlByLeague.ContainsKey($curLid)) {
      $ltlByLeague[$curLid] = New-Object System.Collections.Generic.List[object]
    }
    $ltlByLeague[$curLid].Add($rec)
  }

  # Compact table positions cleanly 1..N for every non-SL, non-displaced league
  foreach ($lid in $ltlByLeague.Keys) {
    if ($lid -eq $slLeagueId -or $lid -eq $rowLeagueId) { continue }
    $rows = @($ltlByLeague[$lid] | Sort-Object -Property @{ Expression = { $_.GetIntField("currenttableposition") } }, @{ Expression = { $_.GetIntField("teamid") } })
    for ($idx = 0; $idx -lt $rows.Count; $idx++) {
      Set-ClampedInt $rows[$idx] $ltlFields "currenttableposition" ($idx + 1)
      Set-ClampedInt $rows[$idx] $ltlFields "previousyeartableposition" ($idx + 1)
    }
  }
  $ltlTable.SortByKeys()
  Write-Host ("[inject-fifa16-db] leagueteamlinks: slLeague={0} ({1} teams), displacedRowLeague={2} ({3} teams)" -f $slLeagueId, $slMoved, $rowLeagueId, $rowMoved)

  if ($slMoved -ne $slTeamIdSet.Count) {
    throw "Expected $($slTeamIdSet.Count) teams moved to Super League, got $slMoved."
  }

  # Save staged fifa_ng_db.db with no-arg SaveDb() so FifaLibrary16 computes exact CRCs!
  Write-Host "[inject-fifa16-db] Saving staged fifa_ng_db.db (with CRCs)..."
  $savedMain = $db.SaveDb()
  if (-not $savedMain) {
    throw "DbFile.SaveDb() returned False for staged fifa_ng_db.db."
  }

  # Reload verification on staged fifa_ng_db.db
  Write-Host "[inject-fifa16-db] Verifying reloaded staged fifa_ng_db.db..."
  $verifyDb = New-Object FifaLibrary.DbFile($stageDbPath, $stageDbXml)
  $vLtl = $verifyDb.GetTable("leagueteamlinks")
  $vSlCount = 0
  for ($i = 0; $i -lt $vLtl.NValidRecords; $i++) {
    if ($vLtl.Records[$i].GetIntField("leagueid") -eq $slLeagueId) { $vSlCount++ }
  }
  if ($vSlCount -ne $slTeamIdSet.Count) {
    throw "Reload verification failed: leagueid=$slLeagueId has $vSlCount teams (expected $($slTeamIdSet.Count))."
  }
  $vPn = $verifyDb.GetTable("playernames")
  if ($vPn.NValidRecords -ne $pnTable.NValidRecords) {
    throw "Reload verification failed: playernames count mismatch ($($vPn.NValidRecords) vs $($pnTable.NValidRecords))."
  }
  $vTpl = $verifyDb.GetTable("teamplayerlinks")
  if ($vTpl.NValidRecords -ne $tplTable.NValidRecords) {
    throw "Reload verification failed: teamplayerlinks count mismatch ($($vTpl.NValidRecords) vs $($tplTable.NValidRecords))."
  }
  Write-Host ("[inject-fifa16-db] Reload verified: fifa_ng_db.db OK (SL teams={0}, playernames={1}, tpl={2})" -f $vSlCount, $vPn.NValidRecords, $vTpl.NValidRecords)

  # ==========================================================================
  # (g) eng_us.db & ger_de.db (LanguageStrings)
  # ==========================================================================
  $localeUpdates = $plan["localeUpdates"]
  foreach ($locName in @("eng_us", "ger_de")) {
    $updates = $localeUpdates[$locName]
    $locStageDb = Join-Path $stageDir "$locName.db"
    $locStageXml = Join-Path $stageDir "$locName-meta.xml"

    Write-Host ("[inject-fifa16-db] Updating staged {0}.db ({1} strings)..." -f $locName, $updates.Count)
    $locDb = New-Object FifaLibrary.DbFile($locStageDb, $locStageXml)
    $langTable = $locDb.Table[0]

    $recByHash = @{}
    $recByStringId = @{}
    for ($i = 0; $i -lt $langTable.NValidRecords; $i++) {
      $r = $langTable.Records[$i]
      $hid = $r.GetIntField("hashid")
      $sid = $r.GetStringField("stringid")
      $recByHash[$hid] = $r
      if (-not [string]::IsNullOrEmpty($sid)) {
        $recByStringId[$sid.ToLowerInvariant()] = $r
      }
    }

    $appliedLoc = 0
    foreach ($upd in $updates) {
      $targetRec = $null
      if ($upd.ContainsKey("hashid") -and $null -ne $upd["hashid"]) {
        $hidKey = [int]$upd["hashid"]
        if ($recByHash.ContainsKey($hidKey)) {
          $targetRec = $recByHash[$hidKey]
        }
      }
      if ($null -eq $targetRec -and $upd.ContainsKey("stringid") -and -not [string]::IsNullOrWhiteSpace([string]$upd["stringid"])) {
        $sidKey = ([string]$upd["stringid"]).ToLowerInvariant()
        if ($recByStringId.ContainsKey($sidKey)) {
          $targetRec = $recByStringId[$sidKey]
        }
      }
      if ($null -eq $targetRec) {
        throw "Locale key not found in ${locName}.db: stringid='$($upd['stringid'])' hashid=$($upd['hashid'])."
      }
      $newTxt = [string]$upd["newText"]
      $setLocOk = $targetRec.SetField("sourcetext", $newTxt)
      if (-not $setLocOk) {
        throw "SetField('sourcetext', '$newTxt') failed in ${locName}.db for stringid='$($upd['stringid'])'."
      }
      $appliedLoc++
    }

    $savedLoc = $locDb.SaveDb()
    if (-not $savedLoc) {
      throw "DbFile.SaveDb() returned False for staged $locName.db."
    }

    # Reload verification on staged locale DB
    $vLocDb = New-Object FifaLibrary.DbFile($locStageDb, $locStageXml)
    $vLangTable = $vLocDb.Table[0]
    $vByHash = @{}
    for ($i = 0; $i -lt $vLangTable.NValidRecords; $i++) {
      $r = $vLangTable.Records[$i]
      $vByHash[$r.GetIntField("hashid")] = $r.GetStringField("sourcetext")
    }
    foreach ($upd in $updates) {
      $hidKey = [int]$upd["hashid"]
      $expected = [string]$upd["newText"]
      $actual = $vByHash[$hidKey]
      if ($actual -ne $expected) {
        throw "Locale reload verification failed in ${locName}.db for $($upd['stringid']): expected '$expected', got '$actual'."
      }
    }
    Write-Host ("[inject-fifa16-db] Reload verified: {0}.db OK ({1}/{2} strings verified)" -f $locName, $appliedLoc, $updates.Count)
  }

  # ==========================================================================
  # Copy verified staged files to destination
  # ==========================================================================
  if (-not [string]::IsNullOrWhiteSpace($OutDir)) {
    New-Item -ItemType Directory -Path $OutDir -Force | Out-Null
    Copy-ToWritable $stageDbPath (Join-Path $OutDir "fifa_ng_db.db")
    Copy-ToWritable (Join-Path $stageDir "eng_us.db") (Join-Path $OutDir "eng_us.db")
    Copy-ToWritable (Join-Path $stageDir "ger_de.db") (Join-Path $OutDir "ger_de.db")
    Write-Host "[inject-fifa16-db] Wrote verified output DBs to OutDir: $OutDir"
  } else {
    $liveDbDst = Join-Path $FifaDir "data\db\fifa_ng_db.db"
    $liveEnDst = Join-Path $FifaDir "data\loc\eng_us.db"
    $liveDeDst = Join-Path $FifaDir "data\loc\ger_de.db"
    Copy-ToWritable $stageDbPath $liveDbDst
    Copy-ToWritable (Join-Path $stageDir "eng_us.db") $liveEnDst
    Copy-ToWritable (Join-Path $stageDir "ger_de.db") $liveDeDst
    Write-Host "[inject-fifa16-db] Installed verified DBs into FIFA 16:"
    Write-Host "  - $liveDbDst"
    Write-Host "  - $liveEnDst"
    Write-Host "  - $liveDeDst"
  }
} finally {
  if (Test-Path -LiteralPath $stageDir) {
    Remove-Item -LiteralPath $stageDir -Recurse -Force -ErrorAction SilentlyContinue
  }
}
