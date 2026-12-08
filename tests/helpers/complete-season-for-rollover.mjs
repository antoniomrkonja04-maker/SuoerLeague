import { simulateEntireSeason } from '../../src/calendar-core.mjs';
import { simulateEntireKnockout } from '../../src/knockout-core.mjs';
import { ensureLeagueTiers, simulateAllLowerTiersSeason } from '../../src/tiers-core.mjs';

export function completeSeasonForRollover(league, { playerPool = [] } = {}) {
  const topDivision = simulateEntireSeason(league, { isHost: true, playerPool });
  if (topDivision.error) return topDivision;

  let completedLeague = ensureLeagueTiers(topDivision.league).league;
  const lowerDivisions = simulateAllLowerTiersSeason(completedLeague);
  if (lowerDivisions.error) return lowerDivisions;
  completedLeague = lowerDivisions.league;

  if ((completedLeague.teams?.length ?? 0) >= 24) {
    const knockout = simulateEntireKnockout(completedLeague);
    if (knockout.error) return knockout;
    completedLeague = knockout.league;
  }

  return { league: completedLeague };
}
