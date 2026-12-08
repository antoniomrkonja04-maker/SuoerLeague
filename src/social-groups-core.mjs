// FM26 Social Core Groups (Kerngruppen), 3-Player Mentoring Pods, Language Courses & Locker-Room Solidarity
import { getTeamRoster, getTeamSquad } from './squad-core.mjs';
import { adjustPlayerMorale, isForeignPlayerForTeam } from './player-morale-core.mjs';

const clone = (value) => structuredClone(value);
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export const SOCIAL_GROUP_TIERS = Object.freeze(['core', 'secondary', 'other']);

export const SOCIAL_GROUP_LABELS = Object.freeze({
  core: 'Kerngruppe',
  secondary: 'Sekundäre Gruppe',
  other: 'Sonstige',
});

export const SOCIAL_PERSONALITIES = Object.freeze([
  'Führungsspieler',
  'Profi',
  'Ehrgeizig',
  'Loyal',
  'Temperamentvoll',
]);

export const LANGUAGE_COURSE_COST = 0.5; // Mio. EUR

const LANGUAGE_BY_COUNTRY_KEY = {
  eng: 'en',
  england: 'en',
  'united kingdom': 'en',
  uk: 'en',
  sco: 'en',
  scotland: 'en',
  wales: 'en',
  ireland: 'en',
  usa: 'en',
  'united states': 'en',
  canada: 'en',
  australia: 'en',
  ger: 'de',
  germany: 'de',
  deutschland: 'de',
  austria: 'de',
  österreich: 'de',
  switzerland: 'de',
  schweiz: 'de',
  esp: 'es',
  spain: 'es',
  spanien: 'es',
  argentina: 'es',
  argentinien: 'es',
  colombia: 'es',
  kolumbien: 'es',
  uruguay: 'es',
  mexico: 'es',
  chile: 'es',
  ita: 'it',
  italy: 'it',
  italien: 'it',
  fra: 'fr',
  france: 'fr',
  frankreich: 'fr',
  belgium: 'fr',
  belgien: 'fr',
  por: 'pt',
  portugal: 'pt',
  brazil: 'pt',
  brasilien: 'pt',
  ned: 'nl',
  netherlands: 'nl',
  niederlande: 'nl',
  holland: 'nl',
};

function hashString(input = '') {
  const s = String(input);
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function resolveLanguage(value = '') {
  const key = String(value ?? '').trim().toLowerCase();
  if (!key) return '';
  return LANGUAGE_BY_COUNTRY_KEY[key] || key.slice(0, 2);
}

function hasLanguageMismatch(player, team) {
  const teamLang = resolveLanguage(team?.country || team?.league || '');
  const playerLang = resolveLanguage(player?.nationality || player?.nation || player?.country || '');
  if (!teamLang || !playerLang) return false;
  return teamLang !== playerLang;
}

function pickInitialPersonality(player, rankIndex) {
  const h = hashString(`personality:${player.id}:${player.name || ''}`);
  const rating = Number(player.rating) || 75;
  const age = Number(player.age) || 24;
  if (rankIndex <= 2 || (rating >= 85 && age >= 26)) {
    return h % 3 === 0 ? 'Profi' : 'Führungsspieler';
  }
  if (age <= 21) {
    return h % 2 === 0 ? 'Ehrgeizig' : 'Loyal';
  }
  return SOCIAL_PERSONALITIES[h % SOCIAL_PERSONALITIES.length];
}

function buildInitialPlayerSocial(player, team, rankIndex, totalCount) {
  const h = hashString(`social:${team?.id || ''}:${player.id}`);
  const rating = Number(player.rating) || 75;
  const foreign = isForeignPlayerForTeam(player, team);
  const langMismatch = hasLanguageMismatch(player, team);

  const coreCutoff = Math.max(3, Math.ceil(totalCount * 0.36));
  const secondaryCutoff = Math.max(coreCutoff + 2, Math.ceil(totalCount * 0.80));

  let group = 'secondary';
  let seasonsAtClub = 1 + (h % 3);
  let bondScore = 58 + (h % 14);
  let languageBarrier = false;

  if (rankIndex < coreCutoff) {
    group = 'core';
    seasonsAtClub = 3 + (h % 5);
    bondScore = clamp(76 + Math.round((rating - 75) * 0.55) + (h % 8), 74, 94);
    languageBarrier = false;
  } else if (rankIndex >= secondaryCutoff) {
    group = 'other';
    seasonsAtClub = h % 2 === 0 ? 0 : 1;
    bondScore = 36 + (h % 16);
    languageBarrier = langMismatch && (h % 2 === 0);
  } else {
    group = 'secondary';
    seasonsAtClub = 1 + (h % 2);
    bondScore = 56 + (h % 16);
    languageBarrier = langMismatch && (h % 4 === 0);
  }

  return {
    playerId: player.id,
    group,
    bondScore: clamp(Math.round(bondScore), 0, 100),
    languageBarrier,
    languageCourseActive: false,
    languageCourseProgress: languageBarrier ? 0 : 100,
    personality: pickInitialPersonality(player, rankIndex),
    seasonsAtClub,
    mentoringPodId: null,
  };
}

function syncTeamSocialStateMutable(league, teamId, allPlayers = []) {
  league.socialGroups ??= {};
  const team = (league.teams ?? []).find((t) => t.id === teamId) || { id: teamId, name: teamId };
  const roster = getTeamRoster(league, teamId, allPlayers);

  if (!league.socialGroups[teamId]) {
    league.socialGroups[teamId] = {
      teamId,
      players: {},
      mentoringPods: [],
      recentConflicts: [],
      lastTickDate: null,
    };
  }

  const state = league.socialGroups[teamId];
  state.players ??= {};
  state.mentoringPods ??= [];
  state.recentConflicts ??= [];

  const rosterIds = new Set(roster.map((p) => p.id));

  // Rank roster by rating descending for deterministic initial tier seeding
  const rankedRoster = [...roster].sort((a, b) => (Number(b.rating) || 75) - (Number(a.rating) || 75));
  const rankMap = new Map(rankedRoster.map((p, idx) => [p.id, idx]));

  for (const player of roster) {
    if (!state.players[player.id]) {
      state.players[player.id] = buildInitialPlayerSocial(
        player,
        team,
        rankMap.get(player.id) ?? 0,
        roster.length
      );
    } else {
      const existing = state.players[player.id];
      existing.playerId = player.id;
      existing.group = SOCIAL_GROUP_TIERS.includes(existing.group) ? existing.group : 'secondary';
      existing.bondScore = clamp(Math.round(Number(existing.bondScore) || 50), 0, 100);
      existing.languageBarrier = Boolean(existing.languageBarrier);
      existing.languageCourseActive = Boolean(existing.languageCourseActive);
      existing.languageCourseProgress = clamp(Math.round(Number(existing.languageCourseProgress) || 0), 0, 100);
      if (!SOCIAL_PERSONALITIES.includes(existing.personality)) {
        existing.personality = 'Profi';
      }
      existing.seasonsAtClub = Math.max(0, Number(existing.seasonsAtClub) || 0);
      if (existing.mentoringPodId === undefined) existing.mentoringPodId = null;
    }
  }

  // Remove players no longer on this team's roster
  for (const pid of Object.keys(state.players)) {
    if (!rosterIds.has(pid)) {
      delete state.players[pid];
    }
  }

  // Prune mentoring pods whose members left the team
  const validPods = [];
  for (const pod of state.mentoringPods) {
    const members = [pod.mentorId, ...(pod.menteeIds || [])];
    const allPresent = members.length === 3 && members.every((id) => rosterIds.has(id));
    if (allPresent) {
      validPods.push(pod);
    } else {
      for (const id of members) {
        if (state.players[id] && state.players[id].mentoringPodId === pod.id) {
          state.players[id].mentoringPodId = null;
        }
      }
    }
  }
  state.mentoringPods = validPods;

  return { state, team, roster };
}

/**
 * Ensures `league.socialGroups[teamId]` is initialized and synced with the current roster.
 */
export function ensureTeamSocialGroups(league, teamId, allPlayers = []) {
  if (!league || !teamId) return { league, socialGroup: null };
  const next = clone(league);
  const { state } = syncTeamSocialStateMutable(next, teamId, allPlayers);
  return { league: next, socialGroup: state };
}

/**
 * Computes locker-room cohesion, core starter share, dominant personality, mood & pitch bonus (-3% to +5%).
 */
export function getTeamCohesionSummary(league, teamId, allPlayers = []) {
  if (!league || !teamId) {
    return {
      teamId,
      cohesionScore: 50,
      coreStarterShare: 0,
      dominantPersonality: 'Profi',
      dressingRoomMood: 'Stabil',
      tacticalMatchBonus: 0,
      tacticalMatchMultiplier: 1,
      groupCounts: { core: 0, secondary: 0, other: 0, total: 0 },
      activeMentoringPods: 0,
      languageBarriersCount: 0,
    };
  }

  const working = clone(league);
  const { state, roster } = syncTeamSocialStateMutable(working, teamId, allPlayers);
  const entries = Object.values(state.players);
  const total = entries.length;

  const groupCounts = { core: 0, secondary: 0, other: 0, total };
  let totalBond = 0;
  let languageBarriersCount = 0;
  let lowBondOtherCount = 0;

  for (const entry of entries) {
    groupCounts[entry.group] = (groupCounts[entry.group] || 0) + 1;
    totalBond += entry.bondScore;
    if (entry.languageBarrier) languageBarriersCount += 1;
    if (entry.group === 'other' && entry.bondScore < 45) lowBondOtherCount += 1;
  }

  const avgBond = total > 0 ? totalBond / total : 50;
  const coreShare = total > 0 ? groupCounts.core / total : 0;
  const otherShare = total > 0 ? groupCounts.other / total : 0;

  // Core starter share from current Starting XI
  const squad = getTeamSquad(working, teamId);
  const starterIds = Object.values(squad.starters ?? {}).filter(Boolean);
  const coreStarters = starterIds.filter((pid) => state.players[pid]?.group === 'core').length;
  const coreStarterShare = starterIds.length > 0
    ? Number((coreStarters / starterIds.length).toFixed(2))
    : Number(coreShare.toFixed(2));

  // Dominant personality (weighted toward Kerngruppe)
  const personalityCounts = new Map();
  const coreEntries = entries.filter((e) => e.group === 'core');
  const personalityPool = coreEntries.length > 0 ? coreEntries : entries;
  for (const entry of personalityPool) {
    personalityCounts.set(entry.personality, (personalityCounts.get(entry.personality) || 0) + 1);
  }
  let dominantPersonality = 'Profi';
  let bestCount = -1;
  for (const [pers, count] of personalityCounts.entries()) {
    if (count > bestCount) {
      bestCount = count;
      dominantPersonality = pers;
    }
  }

  const podBonus = Math.min(12, (state.mentoringPods?.length || 0) * 3.5);
  const barrierPenalty = Math.min(7, languageBarriersCount * 0.75);
  const isolatedPenalty = Math.min(9, lowBondOtherCount * 1.2 + otherShare * 5);
  const conflictPenalty = Math.min(18, (state.recentConflicts?.length || 0) * 6);
  const coreHarmonyBonus = coreStarterShare * 11;

  const rawCohesion = avgBond * 0.88 + coreHarmonyBonus + podBonus - barrierPenalty - isolatedPenalty - conflictPenalty;
  const cohesionScore = clamp(Math.round(rawCohesion), 0, 100);

  let dressingRoomMood = 'Eingewöhnung';
  if (cohesionScore >= 80) dressingRoomMood = 'Hervorragend';
  else if (cohesionScore >= 65) dressingRoomMood = 'Harmonisch';
  else if (cohesionScore >= 50) dressingRoomMood = 'Eingewöhnung';
  else if (cohesionScore >= 34) dressingRoomMood = 'Angespannt';
  else dressingRoomMood = 'Zerrüttet';

  // Map cohesion (0..100) cleanly to tacticalMatchBonus (-3 to +5)
  const scaled = -3 + ((cohesionScore / 100) * 8);
  const tacticalMatchBonus = clamp(Math.round(scaled), -3, 5);
  const tacticalMatchMultiplier = Number((1 + tacticalMatchBonus / 100).toFixed(3));

  return {
    teamId,
    cohesionScore,
    coreStarterShare,
    dominantPersonality,
    dressingRoomMood,
    tacticalMatchBonus,
    tacticalMatchMultiplier,
    groupCounts,
    activeMentoringPods: state.mentoringPods.length,
    languageBarriersCount,
    rosterSize: roster.length,
  };
}

/**
 * Zero-clone fast path for match engines (`open-football-sim.mjs`, `live-match-engine.mjs`)
 * to read a club's locker-room `tacticalMatchMultiplier` (0.97..1.05).
 */
export function getTeamTacticalMatchMultiplier(league, teamId) {
  const state = league?.socialGroups?.[teamId];
  if (!state || !state.players) return 1;
  const entries = Object.values(state.players);
  const total = entries.length;
  if (total === 0) return 1;

  let totalBond = 0;
  let coreCount = 0;
  let otherCount = 0;
  let languageBarriersCount = 0;
  let lowBondOtherCount = 0;

  for (const entry of entries) {
    if (!entry) continue;
    totalBond += Number(entry.bondScore) || 50;
    if (entry.group === 'core') coreCount += 1;
    else if (entry.group === 'other') {
      otherCount += 1;
      if ((Number(entry.bondScore) || 0) < 45) lowBondOtherCount += 1;
    }
    if (entry.languageBarrier) languageBarriersCount += 1;
  }

  const avgBond = totalBond / total;
  const otherShare = otherCount / total;
  const startersObj = league?.squads?.[teamId]?.starters;
  const starterIds = startersObj && typeof startersObj === 'object' ? Object.values(startersObj).filter(Boolean) : [];
  const coreStarterShare = starterIds.length > 0
    ? starterIds.filter((pid) => state.players[pid]?.group === 'core').length / starterIds.length
    : coreCount / total;

  const podBonus = Math.min(12, (state.mentoringPods?.length || 0) * 3.5);
  const barrierPenalty = Math.min(7, languageBarriersCount * 0.75);
  const isolatedPenalty = Math.min(9, lowBondOtherCount * 1.2 + otherShare * 5);
  const conflictPenalty = Math.min(18, (state.recentConflicts?.length || 0) * 6);
  const coreHarmonyBonus = coreStarterShare * 11;

  const cohesionScore = clamp(
    Math.round(avgBond * 0.88 + coreHarmonyBonus + podBonus - barrierPenalty - isolatedPenalty - conflictPenalty),
    0,
    100,
  );
  const tacticalMatchBonus = clamp(Math.round(-3 + ((cohesionScore / 100) * 8)), -3, 5);
  return Number((1 + tacticalMatchBonus / 100).toFixed(3));
}

/**
 * Creates a strict 3-player FM26 Mentoring Pod: 1 Kerngruppe leader + 2 mentees.
 */
export function createMentoringGroup(league, teamId, {
  mentorId = '',
  menteeIds = [],
  allPlayers = [],
  currentDate = '',
} = {}) {
  if (!league || !teamId) {
    return { league, error: 'Ungültige Liga oder Mannschaft.' };
  }

  const next = clone(league);
  const { state } = syncTeamSocialStateMutable(next, teamId, allPlayers);

  if (!mentorId || !state.players[mentorId]) {
    return { league, error: 'Mentor gehört nicht zum Kader.' };
  }

  const mentor = state.players[mentorId];
  if (mentor.group !== 'core') {
    return { league, error: 'Nur ein Spieler aus der Kerngruppe darf als Mentor fungieren.' };
  }

  if (!Array.isArray(menteeIds) || menteeIds.length !== 2) {
    return { league, error: 'Eine Mentoring-Gruppe muss aus exakt 1 Mentor und 2 Mentees (3 Spielern) bestehen.' };
  }

  const uniqueMentees = [...new Set(menteeIds.map((id) => String(id || '').trim()).filter(Boolean))];
  if (uniqueMentees.length !== 2) {
    return { league, error: 'Bitte genau 2 unterschiedliche Mentees auswählen.' };
  }

  if (uniqueMentees.includes(mentorId)) {
    return { league, error: 'Der Mentor kann nicht gleichzeitig Mentee sein.' };
  }

  for (const menteeId of uniqueMentees) {
    if (!state.players[menteeId]) {
      return { league, error: `Mentee (${menteeId}) gehört nicht zum Kader.` };
    }
  }

  const allThree = [mentorId, ...uniqueMentees];
  for (const pid of allThree) {
    if (state.players[pid].mentoringPodId) {
      return { league, error: 'Mindestens ein gewählter Spieler ist bereits in einer anderen Mentoring-Gruppe.' };
    }
  }

  const podId = `pod-${teamId}-${mentorId}-${uniqueMentees.join('-')}`;
  const pod = {
    id: podId,
    mentorId,
    menteeIds: uniqueMentees,
    createdAt: currentDate || next.currentDate || new Date().toISOString().slice(0, 10),
    sessionsCompleted: 0,
  };

  state.mentoringPods.push(pod);
  mentor.mentoringPodId = podId;
  for (const menteeId of uniqueMentees) {
    state.players[menteeId].mentoringPodId = podId;
    // Initial bonding spark upon joining a mentoring pod
    state.players[menteeId].bondScore = clamp(state.players[menteeId].bondScore + 4, 0, 100);
  }

  return { league: next, pod };
}

/**
 * Removes an active mentoring pod and frees its 3 members.
 */
export function removeMentoringGroup(league, teamId, podId, { allPlayers = [] } = {}) {
  if (!league || !teamId || !podId) {
    return { league, error: 'Mentoring-Gruppe nicht gefunden.' };
  }

  const next = clone(league);
  const { state } = syncTeamSocialStateMutable(next, teamId, allPlayers);
  const idx = state.mentoringPods.findIndex((p) => p.id === podId);
  if (idx < 0) {
    return { league, error: 'Mentoring-Gruppe existiert nicht.' };
  }

  const [removed] = state.mentoringPods.splice(idx, 1);
  for (const pid of [removed.mentorId, ...(removed.menteeIds || [])]) {
    if (state.players[pid] && state.players[pid].mentoringPodId === podId) {
      state.players[pid].mentoringPodId = null;
    }
  }

  return { league: next, removedPodId: podId };
}

/**
 * Enrolls a player with a language barrier in an intensive language course (small club budget cost).
 */
export function enrollLanguageCourse(league, teamId, playerId, { allPlayers = [] } = {}) {
  if (!league || !teamId || !playerId) {
    return { league, error: 'Ungültiger Spieler oder Verein.' };
  }

  const next = clone(league);
  const { state, team } = syncTeamSocialStateMutable(next, teamId, allPlayers);
  const social = state.players[playerId];
  if (!social) {
    return { league, error: 'Spieler gehört nicht zum Kader.' };
  }
  if (!social.languageBarrier) {
    return { league, error: 'Dieser Spieler hat keine Sprachbarriere.' };
  }
  if (social.languageCourseActive) {
    return { league, error: 'Intensiv-Sprachkurs läuft bereits für diesen Spieler.' };
  }

  const currentBudget = Number(team.budget ?? 100);
  if (currentBudget < LANGUAGE_COURSE_COST) {
    return { league, error: `Nicht genügend Budget (${LANGUAGE_COURSE_COST} Mio. EUR erforderlich).` };
  }

  team.budget = Number((currentBudget - LANGUAGE_COURSE_COST).toFixed(2));
  social.languageCourseActive = true;
  social.languageCourseProgress = clamp(Math.max(15, social.languageCourseProgress), 0, 100);

  return {
    league: next,
    playerSocial: social,
    cost: LANGUAGE_COURSE_COST,
    remainingBudget: team.budget,
  };
}

/**
 * Mutating zero-clone core for advancing a single team's social bonds.
 */
export function tickSocialGroupsMutable(next, teamId, {
  daysPassed = 7,
  currentDate = '',
  allPlayers = [],
} = {}) {
  if (!next || !teamId) {
    return { promotions: [], coursesCompleted: [] };
  }

  const { state } = syncTeamSocialStateMutable(next, teamId, allPlayers);
  const squad = getTeamSquad(next, teamId);
  const starterSet = new Set(Object.values(squad.starters ?? {}).filter(Boolean));

  const weeksFactor = Math.max(0.25, Number(daysPassed || 7) / 7);
  const mentoringMentorIds = new Set();
  const mentoringMenteeIds = new Set();

  for (const pod of state.mentoringPods) {
    const mentor = state.players[pod.mentorId];
    if (mentor && mentor.group === 'core') {
      mentoringMentorIds.add(pod.mentorId);
      for (const mId of pod.menteeIds || []) {
        mentoringMenteeIds.add(mId);
      }
      pod.sessionsCompleted = (Number(pod.sessionsCompleted) || 0) + Math.max(1, Math.round(weeksFactor));
    }
  }

  const promotions = [];
  const coursesCompleted = [];

  for (const [playerId, social] of Object.entries(state.players)) {
    if (social.languageBarrier && social.languageCourseActive) {
      social.languageCourseProgress = clamp(
        Math.round(social.languageCourseProgress + 28 * weeksFactor),
        0,
        100
      );
      if (social.languageCourseProgress >= 100) {
        social.languageBarrier = false;
        social.languageCourseActive = false;
        social.bondScore = clamp(social.bondScore + 10, 0, 100);
        coursesCompleted.push(playerId);
      }
    }

    let bondGain = starterSet.has(playerId) ? 3.5 * weeksFactor : 1.2 * weeksFactor;

    if (mentoringMenteeIds.has(playerId)) {
      bondGain += 8.5 * weeksFactor;
    } else if (mentoringMentorIds.has(playerId)) {
      bondGain += 2.0 * weeksFactor;
    }

    if (social.languageBarrier && !social.languageCourseActive) {
      bondGain *= 0.5;
    }

    social.bondScore = clamp(Math.round(social.bondScore + bondGain), 0, 100);

    const prevGroup = social.group;
    if (social.group === 'other') {
      const threshold = social.languageBarrier ? 55 : 45;
      if (social.bondScore >= threshold) {
        social.group = 'secondary';
      }
    }
    if (social.group === 'secondary' && !social.languageBarrier && social.bondScore >= 75) {
      social.group = 'core';
    }

    if (social.group !== prevGroup) {
      promotions.push({
        playerId,
        from: prevGroup,
        to: social.group,
        bondScore: social.bondScore,
      });
    }
  }

  if (daysPassed >= 14 && state.recentConflicts.length > 0) {
    state.recentConflicts = state.recentConflicts.slice(0, Math.max(0, state.recentConflicts.length - 1));
  }

  state.lastTickDate = currentDate || next.currentDate || state.lastTickDate;
  return { promotions, coursesCompleted };
}

/**
 * Advances social groups across ALL teams in one zero-clone pass (used by daily sync).
 */
export function tickAllSocialGroupsMutable(next, {
  daysPassed = 1,
  currentDate = '',
  allPlayers = [],
} = {}) {
  if (!next || !Array.isArray(next.teams)) return;
  const activeTeamIds = new Set();
  for (const pick of next.draft?.picks ?? []) {
    if (pick?.teamId) activeTeamIds.add(pick.teamId);
  }
  for (const team of next.teams) {
    if (!team?.id || !activeTeamIds.has(team.id)) continue;
    tickSocialGroupsMutable(next, team.id, { daysPassed, currentDate, allPlayers });
  }
}

/**
 * Advances social bonds from shared matches, mentoring pods, and language courses; promotes other -> secondary -> core.
 */
export function tickSocialGroups(league, teamId, {
  daysPassed = 7,
  currentDate = '',
  allPlayers = [],
} = {}) {
  if (!league || !teamId) {
    return { league, promotions: [], coursesCompleted: [], summary: getTeamCohesionSummary(league, teamId, allPlayers) };
  }

  const next = clone(league);
  const { promotions, coursesCompleted } = tickSocialGroupsMutable(next, teamId, {
    daysPassed,
    currentDate,
    allPlayers,
  });
  const summary = getTeamCohesionSummary(next, teamId, allPlayers);

  return {
    league: next,
    promotions,
    coursesCompleted,
    summary,
  };
}

/**
 * Kerngruppen-Solidarität: Unfairly transfer-listing or stripping captaincy of a `core` leader drops morale across the entire Kerngruppe.
 */
export function handleCoreGroupConflict(league, teamId, targetPlayerId, reason = 'transfer-listed-unfairly', {
  currentDate = '',
  allPlayers = [],
} = {}) {
  if (!league || !teamId || !targetPlayerId) {
    return { league, solidarityBacklash: false, affectedPlayerIds: [], moraleDrop: 0 };
  }

  let working = clone(league);
  const { state, team, roster } = syncTeamSocialStateMutable(working, teamId, allPlayers);
  const targetSocial = state.players[targetPlayerId];

  if (!targetSocial || targetSocial.group !== 'core') {
    return {
      league: working,
      solidarityBacklash: false,
      affectedPlayerIds: [],
      moraleDrop: 0,
    };
  }

  const targetPlayer = roster.find((p) => p.id === targetPlayerId);
  const targetName = targetPlayer?.name || targetPlayerId;

  const reasonLabels = {
    'transfer-listed-unfairly': `Unfaire Transferlistung von Führungsspieler ${targetName}`,
    'stripped-captaincy': `Absetzung von Kapitän ${targetName} ohne Rücksprache`,
    'broken-promise': `Gebrochenes Versprechen gegenüber Kerngruppen-Leader ${targetName}`,
  };
  const reasonText = reasonLabels[reason] || `Konflikt um Kerngruppen-Spieler ${targetName}: ${reason}`;

  const coreMembers = Object.values(state.players).filter((p) => p.group === 'core');
  const affectedPlayerIds = [];
  const baseDrop = targetSocial.personality === 'Führungsspieler' ? 14 : 11;

  for (const member of coreMembers) {
    const isTarget = member.playerId === targetPlayerId;
    const drop = isTarget ? baseDrop + 6 : baseDrop;
    member.bondScore = clamp(member.bondScore - (isTarget ? 10 : 4), 0, 100);
    affectedPlayerIds.push(member.playerId);

    const moraleRes = adjustPlayerMorale(working, member.playerId, -drop, {
      teamId,
      reason: `Kerngruppen-Solidarität: ${reasonText}`,
      currentDate,
      allPlayers,
    });
    working = moraleRes.league;
  }

  // Record conflict on the updated social group state
  const updatedState = working.socialGroups[teamId];
  const conflict = {
    id: `conflict-${teamId}-${targetPlayerId}-${Date.now()}`,
    targetPlayerId,
    targetPlayerName: targetName,
    reason,
    reasonText,
    affectedPlayerIds,
    moraleDrop: baseDrop,
    at: currentDate || working.currentDate || new Date().toISOString().slice(0, 10),
  };
  updatedState.recentConflicts = [conflict, ...(updatedState.recentConflicts || [])].slice(0, 5);

  // Publish locker-room backlash news item
  working.news ??= [];
  working.news.unshift({
    id: `core-conflict-${teamId}-${targetPlayerId}-${String(conflict.at).replace(/[^0-9]/g, '')}`,
    type: 'morale-crisis',
    category: 'all',
    authorName: 'Kicker Kabinen-Radar',
    authorHandle: '@kabinen_radar',
    authorAvatar: 'KR',
    verified: true,
    badge: 'KERNGRUPPEN-PROTEST',
    teamId,
    teamIds: [teamId],
    playerId: targetPlayerId,
    playerName: targetName,
    createdAt: /^\d{4}-\d{2}-\d{2}/.test(String(conflict.at)) ? `${String(conflict.at).slice(0, 10)}T15:00:00Z` : new Date().toISOString(),
    text: `Solidaritäts-Welle bei ${team.name}: ${affectedPlayerIds.length} Spieler der Kerngruppe stellen sich hinter ${targetName} (${reasonText}).`,
  });

  return {
    league: working,
    solidarityBacklash: true,
    affectedPlayerIds,
    moraleDrop: baseDrop,
    conflict,
  };
}

/**
 * "Reißleine ziehen": Selling / removing an unintegrated `other` player improves team cohesionScore.
 */
export function releaseUnintegratedPlayer(league, teamId, playerId, { allPlayers = [] } = {}) {
  if (!league || !teamId || !playerId) {
    return { league, error: 'Ungültiger Spieler oder Verein.' };
  }

  const beforeSummary = getTeamCohesionSummary(league, teamId, allPlayers);
  const next = clone(league);
  const { state } = syncTeamSocialStateMutable(next, teamId, allPlayers);
  const social = state.players[playerId];
  if (!social) {
    return { league, error: 'Spieler gehört nicht zum Kader.' };
  }

  const wasOther = social.group === 'other';

  // Remove player from roster picks (representing completed sale/release)
  if (Array.isArray(next.draft?.picks)) {
    next.draft.picks = next.draft.picks.filter((p) => !(p.teamId === teamId && p.playerId === playerId));
  }
  // Remove from starting XI if present
  if (next.squads?.[teamId]?.starters) {
    for (const [slotId, pid] of Object.entries(next.squads[teamId].starters)) {
      if (pid === playerId) next.squads[teamId].starters[slotId] = '';
    }
  }

  delete state.players[playerId];
  // Clean up any mentoring pod containing the player
  state.mentoringPods = state.mentoringPods.filter((pod) => {
    const members = [pod.mentorId, ...(pod.menteeIds || [])];
    if (!members.includes(playerId)) return true;
    for (const mId of members) {
      if (state.players[mId]) state.players[mId].mentoringPodId = null;
    }
    return false;
  });

  // Relief boost for remaining dressing room if the departed player was unintegrated ('other')
  if (wasOther) {
    for (const member of Object.values(state.players)) {
      if (member.group === 'core' || member.group === 'secondary') {
        member.bondScore = clamp(member.bondScore + 3, 0, 100);
      }
    }
  }

  const afterSummary = getTeamCohesionSummary(next, teamId, allPlayers);
  return {
    league: next,
    wasUnintegrated: wasOther,
    cohesionBefore: beforeSummary.cohesionScore,
    cohesionAfter: afterSummary.cohesionScore,
    cohesionDelta: afterSummary.cohesionScore - beforeSummary.cohesionScore,
    summary: afterSummary,
  };
}
