/**
 * Trophy Hall ("Trophäensaal") Core Engine
 *
 * CRITICAL PRIVACY RULE:
 * - Strictly scoped to the active manager's OWN team (`activeManagerTeamId`).
 * - Never exposes rival clubs' trophy cabinets or lets a user inspect another team's vault.
 *
 * Features:
 * - Two illuminated wooden/brass museum shelves:
 *   Shelf 1 (Vereinstitel): Super League Meisterschale, Super League K.-o.-Pokal, Aufstiegs-Schild
 *   Shelf 2 (Individuelle Prestige-Awards): Ballon d'Or, Goldener Schuh, Spielmacher-Krone, Goldener Handschuh, Most Improved
 * - Permanent multi-season trophy history archived in `league.trophyHall[teamId]`.
 */

export const TROPHY_CATALOG = [
  {
    id: 'league_cup',
    modelType: 'league_cup',
    category: 'club',
    shelf: 1,
    name: 'Super League Meisterschale',
    shortName: 'Meisterschale',
    prestige: 5,
    materialLabel: '24K Sterlingsilber & Goldkranz',
    unlockHint: 'Beende die 58 Spieltage der European Super League auf Tabellenplatz 1.',
    lore: 'Das Prestige-Symbol europäischer Konstanz über 58 kompromisslose Spieltage gegen die 30 besten Vereine.',
  },
  {
    id: 'ko_trophy',
    modelType: 'ko_trophy',
    category: 'club',
    shelf: 1,
    name: 'Super League K.-o.-Pokal',
    shortName: 'Henkelpott',
    prestige: 5,
    materialLabel: 'Poliertes Platin & Goldgravur',
    unlockHint: 'Gewinne das große Finale der Super League K.-o.-Phase.',
    lore: 'Der legendäre Henkelpott der K.-o.-Nächte — vergeben an den Sieger des Endspiels nach Playoffs, Achtel-, Viertel- und Halbfinale.',
  },
  {
    id: 'double_crown',
    modelType: 'promotion_shield',
    category: 'club',
    shelf: 1,
    name: 'Europäisches Double-Wappen',
    shortName: 'Double-Krone',
    prestige: 5,
    materialLabel: 'Obsidian & Massivgold',
    unlockHint: 'Gewinne sowohl die Ligaphase als auch die K.-o.-Phase in derselben Saison.',
    lore: 'Nur absolute Dynastien vereinen Ligadominanz und K.-o.-Nervenstärke in einer einzigen Spielzeit.',
  },
  {
    id: 'ballon_dor',
    modelType: 'ballon_dor',
    category: 'individual',
    shelf: 2,
    name: "Ballon d'Or",
    shortName: "Ballon d'Or",
    prestige: 5,
    materialLabel: 'Massivgold auf Pyrit-Sockel',
    unlockHint: "Stelle den Ballon-d'Or-Sieger im offiziellen Season Recap.",
    lore: 'Die höchste individuelle Auszeichnung im Weltfußball — verliehen an den überragenden Superstar der gesamten Saison.',
  },
  {
    id: 'golden_boot',
    modelType: 'golden_boot',
    category: 'individual',
    shelf: 2,
    name: 'Goldener Schuh',
    shortName: 'Top Scorer',
    prestige: 4,
    materialLabel: 'Gebürstetes 18K Gold',
    unlockHint: 'Stelle den besten Torschützen der Super League Ligaphase.',
    lore: 'Verliehen an den eiskältesten Vollstrecker Europas mit den meisten Saisontreffern.',
  },
  {
    id: 'playmaker_star',
    modelType: 'playmaker_star',
    category: 'individual',
    shelf: 2,
    name: 'Spielmacher-Krone',
    shortName: 'Top Assists',
    prestige: 4,
    materialLabel: 'Champagner-Gold & Kristall',
    unlockHint: 'Stelle den Spieler mit den meisten Torvorlagen der Saison.',
    lore: 'Ehrt den kreativsten Strategen und besten Vorlagengeber der gesamten European Super League.',
  },
  {
    id: 'golden_glove',
    modelType: 'golden_glove',
    category: 'individual',
    shelf: 2,
    name: 'Goldener Handschuh',
    shortName: 'Clean Sheets',
    prestige: 4,
    materialLabel: 'Goldlegierung auf Marmorsockel',
    unlockHint: 'Stelle den Torhüter mit den meisten Zu-Null-Spielen (Clean Sheets).',
    lore: 'Für den unüberwindbaren Rückhalt zwischen den Pfosten mit den meisten Spielen ohne Gegentor.',
  },
  {
    id: 'most_improved',
    modelType: 'most_improved',
    category: 'individual',
    shelf: 2,
    name: 'Most Improved Award',
    shortName: 'Durchbruch',
    prestige: 4,
    materialLabel: 'Volt-Gold & Titan',
    unlockHint: 'Gewinne den Titel „Most Improved Team“ oder stelle den „Most Improved Player“.',
    lore: 'Auszeichnung für den beeindruckendsten sportlichen Aufschwung und herausragende Spielerentwicklung.',
  },
];

/**
 * Ensures `league.trophyHall` exists and archives all earned trophies from a finished season's awards.
 */
export function archiveSeasonTrophiesToHall(league, awards) {
  if (!league || !awards) return;
  league.trophyHall ??= {};
  const season = awards.season || league.season || '2026/27';
  const now = new Date().toISOString();

  const pushTrophy = (teamId, trophyId, details) => {
    if (!teamId) return;
    league.trophyHall[teamId] ??= [];
    const exists = league.trophyHall[teamId].some(
      (entry) => entry.trophyId === trophyId && entry.season === season && entry.winnerName === details.winnerName,
    );
    if (exists) return;
    league.trophyHall[teamId].push({
      uid: `${trophyId}-${season}-${teamId}-${league.trophyHall[teamId].length + 1}`,
      trophyId,
      season,
      awardedAt: now,
      ...details,
    });
  };

  const lc = awards.champions?.leagueChampion;
  if (lc?.teamId) {
    pushTrophy(lc.teamId, 'league_cup', {
      winnerName: lc.teamName,
      subtitle: `${lc.points} Punkte · ${lc.wins}S/${lc.draws}U/${lc.losses}N · TD ${lc.goalDifference > 0 ? `+${lc.goalDifference}` : lc.goalDifference}`,
      statsSummary: `${lc.goalsFor}:${lc.goalsAgainst} Tore`,
    });
  }

  const ko = awards.champions?.koChampion;
  if (ko?.teamId) {
    pushTrophy(ko.teamId, 'ko_trophy', {
      winnerName: ko.teamName,
      subtitle: `Finalsieg ${ko.homeScore}:${ko.awayScore} gegen ${ko.runnerUpTeamName || 'Finalist'}`,
      statsSummary: `Seed #${ko.seed || 1}`,
    });
  }

  if (awards.champions?.isDouble && lc?.teamId) {
    pushTrophy(lc.teamId, 'double_crown', {
      winnerName: lc.teamName,
      subtitle: 'Historisches Double aus Ligaphase & K.-o.-Pokal',
      statsSummary: `${lc.points} Pkt + K.-o.-Sieg`,
    });
  }

  const bdor = awards.ballonDor?.winner;
  if (bdor?.teamId) {
    pushTrophy(bdor.teamId, 'ballon_dor', {
      winnerName: bdor.playerName,
      subtitle: `${bdor.goals} Tore · ${bdor.assists} Vorlagen · Ø ${bdor.averageRating}`,
      statsSummary: `${bdor.voteShare || 42}% Stimmenanteil · OVR ${bdor.rating}`,
    });
  }

  const scorer = awards.topScorer;
  if (scorer?.teamId) {
    pushTrophy(scorer.teamId, 'golden_boot', {
      winnerName: scorer.playerName,
      subtitle: `${scorer.goals} Saisontore in ${scorer.matches} Einsätzen`,
      statsSummary: `${scorer.assists} Vorlagen · Ø ${scorer.averageRating}`,
    });
  }

  const assister = awards.topAssisters?.[0];
  if (assister?.teamId) {
    pushTrophy(assister.teamId, 'playmaker_star', {
      winnerName: assister.playerName,
      subtitle: `${assister.assists} Torvorlagen · ${assister.goals} Tore`,
      statsSummary: `Ø Note ${assister.averageRating}`,
    });
  }

  const keeper = awards.topCleanSheets?.[0];
  if (keeper?.teamId) {
    pushTrophy(keeper.teamId, 'golden_glove', {
      winnerName: keeper.playerName,
      subtitle: `${keeper.cleanSheets} Clean Sheets in ${keeper.matches} Spielen`,
      statsSummary: `Ø Note ${keeper.averageRating}`,
    });
  }

  const impTeam = awards.mostImprovedTeam;
  if (impTeam?.teamId) {
    pushTrophy(impTeam.teamId, 'most_improved', {
      winnerName: impTeam.teamName,
      subtitle: `Most Improved Team · Platz #${impTeam.finalRank} (Erwartet #${impTeam.expectedRank})`,
      statsSummary: `${impTeam.points} Punkte`,
    });
  }

  const impPlayer = awards.mostImprovedPlayer;
  if (impPlayer?.teamId) {
    pushTrophy(impPlayer.teamId, 'most_improved', {
      winnerName: impPlayer.playerName,
      subtitle: `Most Improved Player · +${Math.max(0.1, impPlayer.seasonalDelta || 0).toFixed(2)} Entwicklung`,
      statsSummary: `OVR ${impPlayer.rating} · Ø ${impPlayer.averageRating}`,
    });
  }
}

/**
 * Computes raw Trophy Hall prestige points for `teamId` from `league.trophyHall[teamId]`
 * (with fallback to legacy `league.trophyCabinet`).
 */
export function getClubTrophyPrestigePoints(league, teamId) {
  if (!league || !teamId) return 0;
  const archived = Array.isArray(league?.trophyHall?.[teamId]) ? league.trophyHall[teamId] : [];
  if (archived.length > 0) {
    return archived.reduce((sum, rec) => {
      const def = TROPHY_CATALOG.find((c) => c.id === rec?.trophyId);
      return sum + ((def?.prestige || 3) * 100);
    }, 0);
  }
  const cabinetEntries = Array.isArray(league?.trophyCabinet)
    ? league.trophyCabinet.filter((item) => item && (item.winnerTeamId === teamId || item.teamId === teamId))
    : [];
  if (cabinetEntries.length > 0) {
    return cabinetEntries.reduce((sum, rec) => {
      const type = String(rec.type || rec.trophyId || '');
      const mapped = type === 'super-league' ? 'league_cup'
        : type === 'knockout' ? 'ko_trophy'
          : type === 'ballon-dor' ? 'ballon_dor'
            : type === 'golden-boot' ? 'golden_boot'
              : type === 'golden-glove' ? 'golden_glove'
                : type === 'top-assists' ? 'playmaker_star'
                  : type === 'most-improved-team' ? 'most_improved'
                    : type;
      const def = TROPHY_CATALOG.find((c) => c.id === mapped);
      return sum + ((def?.prestige || 4) * 100);
    }, 0);
  }
  return 0;
}

/**
 * Computes the capped club prestige bonus (0..12) from a club's Trophy Hall cabinet.
 * Used by Bidding, Free Agency, and multiplayer package scoring.
 */
export function getClubTrophyPrestigeBonus(league, teamId) {
  const prestigePoints = getClubTrophyPrestigePoints(league, teamId);
  return Math.min(12, Math.round(prestigePoints / 250));
}

/**
 * Builds the strictly own-team-only Trophy Cabinet model for `activeManagerTeamId`.
 * NEVER returns another team's trophies!
 */
export function buildOwnTeamTrophyCabinet(league, activeManagerTeamId, { filter = 'all' } = {}) {
  const ownTeam = (league?.teams || []).find((t) => t.id === activeManagerTeamId)
    || (league?.teams || []).find((t) => t.managerType === 'human')
    || league?.teams?.[0]
    || null;

  if (!ownTeam) {
    return {
      team: null,
      totalEarned: 0,
      uniqueEarned: 0,
      totalCatalog: TROPHY_CATALOG.length,
      prestigePoints: 0,
      prestigeBonus: 0,
      shelves: [],
      items: [],
    };
  }

  // Merge permanently archived trophies with any pending awards from a just-finished season recap
  const archived = Array.isArray(league?.trophyHall?.[ownTeam.id]) ? [...league.trophyHall[ownTeam.id]] : [];
  const liveAwards = league?.seasonRecap?.awards;
  if (liveAwards) {
    const tempLeague = { season: league.season, trophyHall: { [ownTeam.id]: [...archived] } };
    archiveSeasonTrophiesToHall(tempLeague, liveAwards);
    archived.splice(0, archived.length, ...(tempLeague.trophyHall[ownTeam.id] || []));
  }

  const items = TROPHY_CATALOG.map((def) => {
    const records = archived.filter((rec) => rec.trophyId === def.id);
    const earned = records.length > 0;
    const latest = records[records.length - 1] || null;
    return {
      ...def,
      earned,
      count: records.length,
      records,
      latest,
    };
  }).filter((item) => {
    if (filter === 'earned') return item.earned;
    if (filter === 'club') return item.category === 'club';
    if (filter === 'individual') return item.category === 'individual';
    return true;
  });

  const shelf1 = items.filter((it) => it.shelf === 1);
  const shelf2 = items.filter((it) => it.shelf === 2);

  const totalEarned = archived.length;
  const uniqueEarned = TROPHY_CATALOG.filter((def) => archived.some((r) => r.trophyId === def.id)).length;
  const prestigePoints = archived.reduce((sum, rec) => {
    const def = TROPHY_CATALOG.find((c) => c.id === rec.trophyId);
    return sum + ((def?.prestige || 3) * 100);
  }, 0);

  return {
    team: {
      id: ownTeam.id,
      name: ownTeam.name,
      league: ownTeam.league,
      managerName: ownTeam.managerName || 'Manager',
    },
    privateNotice: 'Nur für dein Team sichtbar',
    totalEarned,
    uniqueEarned,
    totalCatalog: TROPHY_CATALOG.length,
    prestigePoints,
    prestigeBonus: Math.min(12, Math.round(prestigePoints / 250)),
    shelves: [
      { id: 'shelf-club', title: 'Regal I · Vereinstitel & Meisterschaften', items: shelf1 },
      { id: 'shelf-individual', title: 'Regal II · Individuelle Prestige-Auszeichnungen', items: shelf2 },
    ].filter((s) => s.items.length > 0),
    items,
  };
}
