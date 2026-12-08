param(
    [string]$BackupDir = "",
    [string]$OutPath = "",
    [string]$DllPath = "C:\Program Files (x86)\Fifa Master\Creation Master 16\FifaLibrary16.dll"
)

$ErrorActionPreference = "Stop"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$modRoot = Split-Path -Parent $scriptDir
if ([string]::IsNullOrWhiteSpace($BackupDir)) {
    $BackupDir = Join-Path $modRoot "originals\db-backup"
}
if ([string]::IsNullOrWhiteSpace($OutPath)) {
    $OutPath = Join-Path $modRoot "db-sync\fifa16-original-index.json"
}

$outDir = Split-Path -Parent $OutPath
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

$tempDir = Join-Path $env:TEMP ("fifa16-index-export-" + [System.Guid]::NewGuid().ToString("N").Substring(0, 8))
New-Item -ItemType Directory -Force -Path $tempDir | Out-Null

try {
    foreach ($fn in @("fifa_ng_db.db", "fifa_ng_db-meta.xml", "eng_us.db", "eng_us-meta.xml", "ger_de.db", "ger_de-meta.xml")) {
        $src = Join-Path $BackupDir $fn
        if (-not (Test-Path $src)) {
            throw "Missing required backup file: $src"
        }
        $dst = Join-Path $tempDir $fn
        Copy-Item -Path $src -Destination $dst -Force
        (Get-Item $dst).IsReadOnly = $false
    }

    [System.Reflection.Assembly]::LoadFrom($DllPath) | Out-Null

    $db = New-Object FifaLibrary.DbFile((Join-Path $tempDir "fifa_ng_db.db"), (Join-Path $tempDir "fifa_ng_db-meta.xml"))

    # 1. Nations
    $natTbl = $db.GetTable("nations")
    $nations = New-Object System.Collections.ArrayList
    for ($i = 0; $i -lt $natTbl.NValidRecords; $i++) {
        $r = $natTbl.Records[$i]
        [void]$nations.Add([ordered]@{
            nationid = $r.GetIntField("nationid")
            nationname = $r.GetStringField("nationname")
            isocountrycode = $r.GetStringField("isocountrycode")
            confederation = $r.GetIntField("confederation")
            top_tier = $r.GetIntField("top_tier")
        })
    }

    # 2. League-Team Links
    $ltlTbl = $db.GetTable("leagueteamlinks")
    $teamLeagueMap = @{}
    $leagueTeamCounts = @{}
    $maxLtlKey = 0
    for ($i = 0; $i -lt $ltlTbl.NValidRecords; $i++) {
        $r = $ltlTbl.Records[$i]
        $ak = $r.GetIntField("artificialkey")
        if ($ak -gt $maxLtlKey) { $maxLtlKey = $ak }
        $tid = $r.GetIntField("teamid")
        $lid = $r.GetIntField("leagueid")
        $teamLeagueMap[$tid] = $lid
        if (-not $leagueTeamCounts.ContainsKey($lid)) { $leagueTeamCounts[$lid] = 0 }
        $leagueTeamCounts[$lid]++
    }

    # 3. Leagues
    $lgTbl = $db.GetTable("leagues")
    $leagues = New-Object System.Collections.ArrayList
    for ($i = 0; $i -lt $lgTbl.NValidRecords; $i++) {
        $r = $lgTbl.Records[$i]
        $lid = $r.GetIntField("leagueid")
        $cnt = if ($leagueTeamCounts.ContainsKey($lid)) { $leagueTeamCounts[$lid] } else { 0 }
        [void]$leagues.Add([ordered]@{
            leagueid = $lid
            countryid = $r.GetIntField("countryid")
            level = $r.GetIntField("level")
            leaguename = $r.GetStringField("leaguename")
            teamCount = $cnt
        })
    }

    # 4. Team-Player Links
    $tplTbl = $db.GetTable("teamplayerlinks")
    $teamPlayerCounts = @{}
    $teamGkCounts = @{}
    $playerTeamIds = @{}
    $maxTplKey = 0
    for ($i = 0; $i -lt $tplTbl.NValidRecords; $i++) {
        $r = $tplTbl.Records[$i]
        $ak = $r.GetIntField("artificialkey")
        if ($ak -gt $maxTplKey) { $maxTplKey = $ak }
        $tid = $r.GetIntField("teamid")
        $plid = $r.GetIntField("playerid")
        if (-not $teamPlayerCounts.ContainsKey($tid)) { $teamPlayerCounts[$tid] = 0 }
        $teamPlayerCounts[$tid]++
        if (-not $playerTeamIds.ContainsKey($plid)) {
            $playerTeamIds[$plid] = New-Object System.Collections.ArrayList
        }
        [void]$playerTeamIds[$plid].Add($tid)
    }

    # 5. Teams
    $teamsTbl = $db.GetTable("teams")
    $teams = New-Object System.Collections.ArrayList
    for ($i = 0; $i -lt $teamsTbl.NValidRecords; $i++) {
        $r = $teamsTbl.Records[$i]
        $tid = $r.GetIntField("teamid")
        $lid = if ($teamLeagueMap.ContainsKey($tid)) { $teamLeagueMap[$tid] } else { -1 }
        $pc = if ($teamPlayerCounts.ContainsKey($tid)) { $teamPlayerCounts[$tid] } else { 0 }
        [void]$teams.Add([ordered]@{
            teamid = $tid
            teamname = $r.GetStringField("teamname")
            leagueid = $lid
            overallrating = $r.GetIntField("overallrating")
            attackrating = $r.GetIntField("attackrating")
            midfieldrating = $r.GetIntField("midfieldrating")
            defenserating = $r.GetIntField("defenserating")
            rivalteam = $r.GetIntField("rivalteam")
            playerCount = $pc
        })
    }

    # 6. Playernames
    $pnTbl = $db.GetTable("playernames")
    $nameById = @{}
    $playernames = New-Object System.Collections.ArrayList
    $maxNameId = 0
    for ($i = 0; $i -lt $pnTbl.NValidRecords; $i++) {
        $r = $pnTbl.Records[$i]
        $nid = $r.GetIntField("nameid")
        $nm = $r.GetStringField("name")
        if ($nid -gt $maxNameId) { $maxNameId = $nid }
        $nameById[$nid] = $nm
        [void]$playernames.Add([ordered]@{
            nameid = $nid
            name = $nm
            commentaryid = $r.GetIntField("commentaryid")
        })
    }

    # 7. Players
    $plTbl = $db.GetTable("players")
    $players = New-Object System.Collections.ArrayList
    $maxPlayerId = 0
    for ($i = 0; $i -lt $plTbl.NValidRecords; $i++) {
        $r = $plTbl.Records[$i]
        $plid = $r.GetIntField("playerid")
        if ($plid -gt $maxPlayerId) { $maxPlayerId = $plid }
        $fnId = $r.GetIntField("firstnameid")
        $lnId = $r.GetIntField("lastnameid")
        $cnId = $r.GetIntField("commonnameid")
        $jnId = $r.GetIntField("playerjerseynameid")
        $pos1 = $r.GetIntField("preferredposition1")

        $allTids = @()
        $clubTid = -1
        $clubLid = -1
        $isIntl = $false
        if ($playerTeamIds.ContainsKey($plid)) {
            $allTids = @($playerTeamIds[$plid])
            foreach ($tid in $allTids) {
                $lid = if ($teamLeagueMap.ContainsKey($tid)) { $teamLeagueMap[$tid] } else { -1 }
                if ($lid -eq 78 -or $lid -eq 2136) {
                    $isIntl = $true
                } elseif ($clubTid -eq -1) {
                    $clubTid = $tid
                    $clubLid = $lid
                }
            }
        }

        [void]$players.Add([ordered]@{
            playerid = $plid
            firstnameid = $fnId
            lastnameid = $lnId
            commonnameid = $cnId
            playerjerseynameid = $jnId
            firstName = if ($nameById.ContainsKey($fnId)) { $nameById[$fnId] } else { "" }
            lastName = if ($nameById.ContainsKey($lnId)) { $nameById[$lnId] } else { "" }
            commonName = if ($nameById.ContainsKey($cnId)) { $nameById[$cnId] } else { "" }
            jerseyName = if ($nameById.ContainsKey($jnId)) { $nameById[$jnId] } else { "" }
            overallrating = $r.GetIntField("overallrating")
            potential = $r.GetIntField("potential")
            preferredposition1 = $pos1
            preferredposition2 = $r.GetIntField("preferredposition2")
            nationality = $r.GetIntField("nationality")
            gender = $r.GetIntField("gender")
            birthdate = $r.GetIntField("birthdate")
            height = $r.GetIntField("height")
            weight = $r.GetIntField("weight")
            headclasscode = $r.GetIntField("headclasscode")
            hashighqualityhead = $r.GetIntField("hashighqualityhead")
            clubTeamId = $clubTid
            clubLeagueId = $clubLid
            isInternational = $isIntl
            allTeamIds = $allTids
        })
    }

    # 8. Generic formations for 4-3-3, 4-2-3-1, 4-4-2, 3-5-2
    $formTbl = $db.GetTable("formations")
    $formations = @{}
    $targetFormIds = @{
        "4-3-3" = 9
        "4-2-3-1" = 4
        "4-4-2" = 16
        "3-5-2" = 27
    }
    for ($i = 0; $i -lt $formTbl.NValidRecords; $i++) {
        $r = $formTbl.Records[$i]
        $fid = $r.GetIntField("formationid")
        foreach ($kv in $targetFormIds.GetEnumerator()) {
            if ($fid -eq $kv.Value) {
                $positions = @()
                $offsets = @()
                for ($s = 0; $s -le 10; $s++) {
                    $positions += $r.GetIntField("position$s")
                    $offsets += [ordered]@{
                        x = [Math]::Round([double]$r.GetFloatField("offset${s}x"), 4)
                        y = [Math]::Round([double]$r.GetFloatField("offset${s}y"), 4)
                    }
                }
                $formations[$kv.Key] = [ordered]@{
                    formationid = $fid
                    formationaudioid = $r.GetIntField("formationaudioid")
                    positions = $positions
                    offsets = $offsets
                }
            }
        }
    }

    # 9. Locale strings verification (eng_us & ger_de)
    $targetLocaleSids = @(
        "LeagueName_76",
        "LeagueName_Abbr15_76",
        "NationName_211",
        "NationName_211_abbr_15",
        "LeagueName_384",
        "LeagueName_Abbr15_384",
        "NationName_216",
        "NationName_216_abbr_15",
        "TrophyName_15",
        "TrophyName_Abbr15_15",
        "TROPHYNAME_ABBR15_2028",
        "MatchType1",
        "MatchType25",
        "MatchTypeFriendly",
        "Friendly",
        "CLUB_MATCH_CHALLENGE",
        "CLUBS_FRIENDLY_MATCH",
        "MatchTypeOnlineFriendlies"
    )
    $targetSidSet = New-Object 'System.Collections.Generic.HashSet[string]'
    foreach ($s in $targetLocaleSids) { [void]$targetSidSet.Add($s) }

    $localeStrings = [ordered]@{}
    foreach ($lang in @("eng_us", "ger_de")) {
        $locDb = New-Object FifaLibrary.DbFile((Join-Path $tempDir "$lang.db"), (Join-Path $tempDir "$lang-meta.xml"))
        $lsTbl = $locDb.GetTable("LanguageStrings")
        $langMap = [ordered]@{}
        for ($i = 0; $i -lt $lsTbl.NValidRecords; $i++) {
            $r = $lsTbl.Records[$i]
            $sid = $r.GetStringField("stringid")
            if ($targetSidSet.Contains($sid)) {
                $langMap[$sid] = [ordered]@{
                    hashid = $r.GetIntField("hashid")
                    stringid = $sid
                    originalText = $r.GetStringField("sourcetext")
                }
            }
        }
        $localeStrings[$lang] = $langMap
    }

    $result = [ordered]@{
        schema = "fifa16-original-index-v1"
        generatedAt = (Get-Date).ToUniversalTime().ToString("o")
        meta = [ordered]@{
            playersCount = $plTbl.NValidRecords
            playernamesCount = $pnTbl.NValidRecords
            teamsCount = $teamsTbl.NValidRecords
            leaguesCount = $lgTbl.NValidRecords
            teamplayerlinksCount = $tplTbl.NValidRecords
            leagueteamlinksCount = $ltlTbl.NValidRecords
            maxPlayerId = $maxPlayerId
            playersRangeHigh = 300000
            maxNameId = $maxNameId
            playernamesRangeHigh = 28999
            maxTeamPlayerLinkKey = $maxTplKey
            teamplayerlinksRangeHigh = 300000
            maxLeagueTeamLinkKey = $maxLtlKey
            leagueteamlinksRangeHigh = 3000
        }
        nations = $nations
        leagues = $leagues
        teams = $teams
        playernames = $playernames
        players = $players
        formations = $formations
        localeStrings = $localeStrings
    }

    $json = $result | ConvertTo-Json -Depth 6 -Compress
    [System.IO.File]::WriteAllText($OutPath, $json, (New-Object System.Text.UTF8Encoding($false)))
    Write-Output "Exported FIFA 16 original index to $OutPath ($((Get-Item $OutPath).Length) bytes)"
    Write-Output "Counts: players=$($players.Count), playernames=$($playernames.Count), teams=$($teams.Count), leagues=$($leagues.Count), nations=$($nations.Count)"
} finally {
    if (Test-Path $tempDir) {
        Remove-Item -Path $tempDir -Recurse -Force -ErrorAction SilentlyContinue
    }
}
