import { icon } from './icons.mjs';
import { normalizeTrophy3DType } from './trophy-hall-3d.mjs';
import {
  buildOwnTeamTrophyCabinet,
  getClubTrophyPrestigePoints,
} from './trophy-hall-core.mjs';

const escapeHtml = (value = '') =>
  String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[char]);

export const TROPHY_CATALOG = Object.freeze({
  'super-league': {
    type: 'super-league',
    title: 'Super League Meisterschale',
    category: 'Meisterschaft',
    shelfGroup: 'champions',
    prestige: 100,
    prestigeLabel: 'Legendäre Meister-Trophäe',
    unlockCondition: 'Beende die reguläre Super-League-Saison (58 Spieltage) auf Tabellenplatz 1.',
    description: 'Die Prestige-Trophäe des europäischen Vereinsfußballs — geschmiedet aus Platin-Silber mit spiralförmigen Renaissance-Rillen, schwungvollen Flügel-Griffen, Spieler-Reliefs und funkelnden Diamantbändern.',
  },
  knockout: {
    type: 'knockout',
    title: 'Champions K.-o.-Pokal',
    category: 'K.-o.-Wettbewerb',
    shelfGroup: 'champions',
    prestige: 96,
    prestigeLabel: 'Henkelpott · Europa-Krone',
    unlockCondition: 'Gewinne das Finale der Super League K.-o.-Phase & Playoffs.',
    description: 'Der ikonische Henkelpott aus hochglanzpoliertem Platin-Silber mit feuervergoldetem Rand — das ultimative Symbol europäischer K.-o.-Abende.',
  },
  'ballon-dor': {
    type: 'ballon-dor',
    title: "Ballon d'Or",
    category: 'Weltfußballer',
    shelfGroup: 'champions',
    prestige: 98,
    prestigeLabel: 'Weltklasse-Ikone',
    unlockCondition: 'Werde bei der offiziellen Season-Recap-Gala als bester Spieler der Saison ausgezeichnet.',
    description: '24K Massivgold mit erhabenem Weltkarten- und Renaissance-Spieler-Relief, spiralförmigen Rillen, poliertem schwarzem Onyx-Hals und funkelndem Diamant-Pavé — reserviert für den überragenden Superstar der Saison.',
  },
  'golden-boot': {
    type: 'golden-boot',
    title: 'Goldener Schuh',
    category: 'Torschützenkönig',
    shelfGroup: 'honors',
    prestige: 84,
    prestigeLabel: 'Elite-Torjäger',
    unlockCondition: 'Erziele die meisten Saisontore in der Super League.',
    description: 'Geformter goldener Stürmerschuh mit metallischen Stollen auf schwerem Obsidian-Sockel für den treffsichersten Angreifer der Liga.',
  },
  'golden-glove': {
    type: 'golden-glove',
    title: 'Goldener Handschuh',
    category: 'Bester Torhüter',
    shelfGroup: 'honors',
    prestige: 80,
    prestigeLabel: 'Unüberwindbare Nummer 1',
    unlockCondition: 'Sammle die meisten Weißen Westen (Clean Sheets) in einer Saison.',
    description: 'Heraldischer Obsidian-Schild mit vollplastischem goldenem Torwarthandschuh für den stärksten Rückhalt zwischen den Pfosten.',
  },
  promotion: {
    type: 'promotion',
    title: 'Aufstiegs-Trophäe',
    category: 'Ligen-Aufstieg',
    shelfGroup: 'honors',
    prestige: 72,
    prestigeLabel: 'Meilenstein-Aufstieg',
    unlockCondition: 'Steige aus Tier 3 in Tier 2 oder aus Tier 2 in die Super League (Tier 1) auf.',
    description: 'Aufsteigende Chevron-Skulptur aus polierter Bronze und Gold — Sinnbild für eine historische Aufstiegssaison durch die europäischen Ligen.',
  },
  'top-assists': {
    type: 'top-assists',
    title: 'Bester Vorlagengeber',
    category: 'Spielmacher',
    shelfGroup: 'honors',
    prestige: 78,
    prestigeLabel: 'Architekt des Spiels',
    unlockCondition: 'Liefere die meisten Torvorlagen (Assists) in einer Super-League-Saison.',
    description: 'Zwei ineinander greifende gold-silberne Passbogen-Ringe um einen Kristallkern — die Auszeichnung für das feinste Auge der Liga.',
  },
  'most-improved-team': {
    type: 'most-improved-team',
    title: 'Most Improved Team',
    category: 'Saison-Aufsteiger',
    shelfGroup: 'honors',
    prestige: 74,
    prestigeLabel: 'Überraschung der Saison',
    unlockCondition: 'Übertriff die Vorsaison- und Kader-Erwartungen am deutlichsten über 58 Spieltage.',
    description: 'Dreistufige goldene Aufstiegssäule im Lorbeerring für das Team mit der beeindruckendsten Entwicklung der Saison.',
  },
});

export const SHOWCASE_TROPHY_TYPES = Object.freeze([
  'super-league',
  'knockout',
  'ballon-dor',
  'golden-boot',
  'golden-glove',
  'promotion',
]);

function getCatalogMeta(type) {
  const normalized = normalizeTrophy3DType(type);
  return TROPHY_CATALOG[normalized] || TROPHY_CATALOG['super-league'];
}

const SINGLE_WINNER_PER_SEASON_TYPES = new Set([
  'super-league',
  'knockout',
  'ballon-dor',
  'golden-boot',
  'golden-glove',
  'top-assists',
  'most-improved-team',
]);

function buildDedupeKey(item) {
  const type = normalizeTrophy3DType(item.type);
  const season = String(item.season || '').trim().toLowerCase();
  // Single-winner seasonal awards strictly deduplicate by (type, season) so trophyCabinet & seasonHistory never conflict
  if (SINGLE_WINNER_PER_SEASON_TYPES.has(type)) {
    return `${type}|${season}`;
  }
  const team = String(item.winnerTeamId || item.winnerTeamName || '').trim().toLowerCase();
  if (type === 'promotion') {
    return `promotion|${season}|${team}`;
  }
  const player = String(item.winnerPlayerId || item.winnerPlayerName || '').trim().toLowerCase();
  return `${type}|${season}|${team}|${player}`;
}

function normalizeEarnedRecord(raw, fallbackSource = 'cabinet') {
  if (!raw || typeof raw !== 'object') return null;
  const type = normalizeTrophy3DType(raw.type || raw.trophyType || 'super-league');
  const meta = getCatalogMeta(type);
  const season = String(raw.season || '2026/27').trim() || '2026/27';
  const winnerTeamId = String(raw.winnerTeamId || raw.teamId || raw.clubId || '').trim();
  const winnerTeamName = String(raw.winnerTeamName || raw.teamName || raw.clubName || '').trim();
  const winnerPlayerId = String(raw.winnerPlayerId || raw.playerId || '').trim();
  const winnerPlayerName = String(raw.winnerPlayerName || raw.playerName || '').trim();
  const title = String(raw.title || meta.title).trim() || meta.title;
  const statLine = String(raw.statLine || raw.statHighlight || raw.summary || '').trim();
  const id = String(
    raw.id ||
    `trophy-${type}-${season.replace(/[^a-z0-9]/gi, '')}-${(winnerTeamId || winnerPlayerId || 'winner').replace(/[^a-z0-9-]/gi, '')}`,
  );

  return {
    id,
    type,
    title,
    category: raw.category || meta.category,
    shelfGroup: meta.shelfGroup,
    season,
    winnerTeamId,
    winnerTeamName,
    winnerPlayerId,
    winnerPlayerName,
    statLine,
    prestige: Number.isFinite(Number(raw.prestige)) ? Number(raw.prestige) : meta.prestige,
    prestigeLabel: raw.prestigeLabel || meta.prestigeLabel,
    description: raw.description || meta.description,
    unlockCondition: meta.unlockCondition,
    awardedAt: raw.awardedAt || '',
    source: raw.source || fallbackSource,
    unlocked: true,
    isShowcaseSlot: false,
  };
}

function extractHistoryBackfillRecords(league) {
  const results = [];
  const history = Array.isArray(league?.seasonHistory) ? league.seasonHistory : [];

  for (let idx = 0; idx < history.length; idx += 1) {
    const entry = history[idx];
    if (!entry || typeof entry !== 'object') continue;
    const season = String(entry.season || `Saison ${idx + 1}`);
    const slug = season.replace(/[^a-z0-9]/gi, '').toLowerCase();

    if (entry.leagueChampion?.teamName || entry.leagueChampion?.teamId) {
      const lc = entry.leagueChampion;
      const statParts = [];
      if (Number.isFinite(Number(lc.points))) statParts.push(`${lc.points} Pkt`);
      if (Number.isFinite(Number(lc.wins))) statParts.push(`${lc.wins}S-${lc.draws ?? 0}U-${lc.losses ?? 0}N`);
      if (Number.isFinite(Number(lc.goalDifference))) {
        const gd = Number(lc.goalDifference);
        statParts.push(`TD ${gd >= 0 ? `+${gd}` : gd}`);
      }
      results.push(normalizeEarnedRecord({
        id: `hist-super-league-${slug}-${lc.teamId || idx}`,
        type: 'super-league',
        title: 'Super League Meisterschale',
        season,
        winnerTeamId: lc.teamId || '',
        winnerTeamName: lc.teamName || '',
        statLine: statParts.join(' · ') || 'Super League Meister',
        awardedAt: entry.completedAt || '',
      }, 'seasonHistory'));
    }

    if (entry.knockoutChampion?.teamName || entry.knockoutChampion?.teamId) {
      const ko = entry.knockoutChampion;
      const runnerUp = ko.runnerUpTeamName ? `Finale gegen ${ko.runnerUpTeamName}` : 'K.-o.-Phase Champion';
      results.push(normalizeEarnedRecord({
        id: `hist-knockout-${slug}-${ko.teamId || idx}`,
        type: 'knockout',
        title: 'Champions K.-o.-Pokal',
        season,
        winnerTeamId: ko.teamId || '',
        winnerTeamName: ko.teamName || '',
        statLine: runnerUp,
        awardedAt: entry.completedAt || '',
      }, 'seasonHistory'));
    }

    const best = entry.ballonDor || entry.bestPlayer;
    if (best?.playerName || best?.playerId) {
      const statBits = [];
      if (Number.isFinite(Number(best.averageRating)) && Number(best.averageRating) > 0) {
        statBits.push(`Note ${Number(best.averageRating).toFixed(2)}`);
      }
      if (Number.isFinite(Number(best.goals))) statBits.push(`${best.goals} Tore`);
      if (Number.isFinite(Number(best.assists))) statBits.push(`${best.assists} Vorlagen`);
      results.push(normalizeEarnedRecord({
        id: `hist-ballon-dor-${slug}-${best.playerId || idx}`,
        type: 'ballon-dor',
        title: "Ballon d'Or",
        season,
        winnerTeamId: best.teamId || '',
        winnerTeamName: best.teamName || '',
        winnerPlayerId: best.playerId || '',
        winnerPlayerName: best.playerName || '',
        statLine: statBits.join(' · ') || 'Spieler der Saison',
        awardedAt: entry.completedAt || '',
      }, 'seasonHistory'));
    }

    if (entry.topScorer?.playerName || entry.topScorer?.playerId) {
      const ts = entry.topScorer;
      const statBits = [];
      if (Number.isFinite(Number(ts.goals))) statBits.push(`${ts.goals} Tore`);
      if (Number.isFinite(Number(ts.matches)) && Number(ts.matches) > 0) statBits.push(`${ts.matches} Spiele`);
      if (Number.isFinite(Number(ts.assists)) && Number(ts.assists) > 0) statBits.push(`${ts.assists} Assists`);
      results.push(normalizeEarnedRecord({
        id: `hist-golden-boot-${slug}-${ts.playerId || idx}`,
        type: 'golden-boot',
        title: 'Goldener Schuh',
        season,
        winnerTeamId: ts.teamId || '',
        winnerTeamName: ts.teamName || '',
        winnerPlayerId: ts.playerId || '',
        winnerPlayerName: ts.playerName || '',
        statLine: statBits.join(' · ') || 'Torschützenkönig',
        awardedAt: entry.completedAt || '',
      }, 'seasonHistory'));
    }

    if (entry.topAssister?.playerName || entry.topAssister?.playerId) {
      const ta = entry.topAssister;
      const statBits = [];
      if (Number.isFinite(Number(ta.assists))) statBits.push(`${ta.assists} Vorlagen`);
      if (Number.isFinite(Number(ta.goals)) && Number(ta.goals) > 0) statBits.push(`${ta.goals} Tore`);
      results.push(normalizeEarnedRecord({
        id: `hist-top-assists-${slug}-${ta.playerId || idx}`,
        type: 'top-assists',
        title: 'Bester Vorlagengeber',
        season,
        winnerTeamId: ta.teamId || '',
        winnerTeamName: ta.teamName || '',
        winnerPlayerId: ta.playerId || '',
        winnerPlayerName: ta.playerName || '',
        statLine: statBits.join(' · ') || 'Top-Vorlagengeber',
        awardedAt: entry.completedAt || '',
      }, 'seasonHistory'));
    }

    if (entry.goldenGlove?.playerName || entry.goldenGlove?.teamName) {
      const gg = entry.goldenGlove;
      const cs = Number(gg.cleanSheets || 0);
      results.push(normalizeEarnedRecord({
        id: `hist-golden-glove-${slug}-${gg.playerId || gg.teamId || idx}`,
        type: 'golden-glove',
        title: 'Goldener Handschuh',
        season,
        winnerTeamId: gg.teamId || '',
        winnerTeamName: gg.teamName || '',
        winnerPlayerId: gg.playerId || '',
        winnerPlayerName: gg.playerName || '',
        statLine: cs > 0 ? `${cs} Weiße Westen` : 'Bester Torhüter',
        awardedAt: entry.completedAt || '',
      }, 'seasonHistory'));
    }

    const promo = entry.promotionRelegation;
    if (promo && typeof promo === 'object') {
      const tier2Promoted = Array.isArray(promo.tier2Promoted) ? promo.tier2Promoted : [];
      for (const club of tier2Promoted) {
        if (!club?.teamName && !club?.teamId) continue;
        results.push(normalizeEarnedRecord({
          id: `hist-promo-t1-${slug}-${club.teamId || club.teamName}`,
          type: 'promotion',
          title: 'Aufstiegs-Trophäe (Tier 1)',
          season,
          winnerTeamId: club.teamId || '',
          winnerTeamName: club.teamName || '',
          statLine: club.via === 'playoff' ? 'Aufstieg in die Super League (Playoffs)' : 'Direktaufstieg in die Super League',
          awardedAt: entry.completedAt || '',
        }, 'seasonHistory'));
      }

      const tier3Promoted = Array.isArray(promo.tier3Promoted) ? promo.tier3Promoted : [];
      for (const club of tier3Promoted) {
        if (!club?.teamName && !club?.teamId) continue;
        results.push(normalizeEarnedRecord({
          id: `hist-promo-t2-${slug}-${club.teamId || club.teamName}`,
          type: 'promotion',
          title: 'Aufstiegs-Trophäe (Tier 2)',
          season,
          winnerTeamId: club.teamId || '',
          winnerTeamName: club.teamName || '',
          statLine: club.via === 'playoff' ? 'Aufstieg in Tier 2 (Playoffs)' : 'Direktaufstieg in Tier 2',
          awardedAt: entry.completedAt || '',
        }, 'seasonHistory'));
      }
    }
  }

  // Also backfill current active season's Knockout Champion if already crowned
  if (league?.knockout?.champion?.teamName || league?.knockout?.champion?.teamId) {
    const ko = league.knockout.champion;
    const season = String(league.season || '2026/27');
    const slug = season.replace(/[^a-z0-9]/gi, '').toLowerCase();
    const runnerUp = ko.runnerUpTeamName ? `Finale gegen ${ko.runnerUpTeamName}` : 'Amtierender K.-o.-Sieger';
    results.push(normalizeEarnedRecord({
      id: `live-knockout-${slug}-${ko.teamId || 'champ'}`,
      type: 'knockout',
      title: 'Champions K.-o.-Pokal',
      season,
      winnerTeamId: ko.teamId || '',
      winnerTeamName: ko.teamName || '',
      statLine: runnerUp,
    }, 'knockout'));
  }

  return results.filter(Boolean);
}

function matchesClubFilter(item, filterClubId) {
  if (!filterClubId || filterClubId === 'all') return true;
  const target = String(filterClubId).trim().toLowerCase();
  if (!target) return true;
  if (item.winnerTeamId && String(item.winnerTeamId).trim().toLowerCase() === target) return true;
  if (item.winnerTeamName && String(item.winnerTeamName).trim().toLowerCase() === target) return true;
  return false;
}

/**
 * Collects all earned trophies from `league.trophyCabinet[]`, backfills from
 * `league.seasonHistory[]` and `league.knockout?.champion`, deduplicates cleanly,
 * attaches historical winners per trophy class, and appends locked Showcase Slots
 * for un-won prestigious trophies so the vitrine always looks full and interactive.
 */
export function collectTrophyHallItems(league, { filterClubId = 'all', filterSeason = 'all', includeShowcaseSlots = true } = {}) {
  const dedupedMap = new Map();

  // 1. Primary source: explicit league.trophyCabinet[] (takes precedence over backfill)
  const cabinetRaw = Array.isArray(league?.trophyCabinet) ? league.trophyCabinet : [];
  for (const raw of cabinetRaw) {
    const normalized = normalizeEarnedRecord(raw, 'trophyCabinet');
    if (!normalized) continue;
    const key = buildDedupeKey(normalized);
    if (!dedupedMap.has(key)) {
      dedupedMap.set(key, normalized);
    }
  }

  // 2. Automatic backfill from seasonHistory[] & live knockout.champion
  const backfilled = extractHistoryBackfillRecords(league);
  for (const rec of backfilled) {
    const key = buildDedupeKey(rec);
    if (!dedupedMap.has(key)) {
      dedupedMap.set(key, rec);
    }
  }

  const allEarned = Array.from(dedupedMap.values());

  const clubScoped = filterClubId === 'all'
    ? allEarned
    : allEarned.filter((item) => matchesClubFilter(item, filterClubId));

  const normalizedSeasonFilter = String(filterSeason || 'all').trim();
  const trophiesInScope = (!normalizedSeasonFilter || normalizedSeasonFilter === 'all')
    ? clubScoped
    : clubScoped.filter((item) => String(item.season || '').trim() === normalizedSeasonFilter);

  // Keep historical winner details inside the selected club's private trophy hall.
  const historyByType = new Map();
  for (const item of trophiesInScope) {
    const list = historyByType.get(item.type) || [];
    list.push({
      season: item.season,
      winnerTeamId: item.winnerTeamId,
      winnerTeamName: item.winnerTeamName,
      winnerPlayerName: item.winnerPlayerName,
      statLine: item.statLine,
    });
    historyByType.set(item.type, list);
  }

  const filteredEarned = trophiesInScope
    .map((item) => ({
      ...item,
      history: historyByType.get(item.type) || [],
    }));

  const earnedTypesInView = new Set(filteredEarned.map((item) => item.type));

  const showcaseSlots = [];
  if (includeShowcaseSlots) {
    for (const type of SHOWCASE_TROPHY_TYPES) {
      if (earnedTypesInView.has(type)) continue;
      const meta = getCatalogMeta(type);
      showcaseSlots.push({
        id: `showcase-${type}`,
        type,
        title: meta.title,
        category: meta.category,
        shelfGroup: meta.shelfGroup,
        season: String(league?.season || '2026/27'),
        winnerTeamId: '',
        winnerTeamName: '',
        winnerPlayerId: '',
        winnerPlayerName: '',
        statLine: 'Noch nicht verliehen',
        prestige: meta.prestige,
        prestigeLabel: meta.prestigeLabel,
        description: meta.description,
        unlockCondition: meta.unlockCondition,
        awardedAt: '',
        source: 'showcase',
        unlocked: false,
        isShowcaseSlot: true,
        history: historyByType.get(type) || [],
      });
    }
  }

  // Order nicely: Champions shelf first (Super League, Knockout, Ballon d'Or), then Individual & Promotions;
  // within same group, unlocked before locked, then higher prestige first.
  const typeOrder = [
    'super-league',
    'knockout',
    'ballon-dor',
    'golden-boot',
    'golden-glove',
    'top-assists',
    'most-improved-team',
    'promotion',
  ];
  const orderIdx = (t) => {
    const i = typeOrder.indexOf(t);
    return i === -1 ? 99 : i;
  };

  const combined = [...filteredEarned, ...showcaseSlots].sort((a, b) => {
    if (a.shelfGroup !== b.shelfGroup) {
      return a.shelfGroup === 'champions' ? -1 : 1;
    }
    if (a.unlocked !== b.unlocked) {
      return a.unlocked ? -1 : 1;
    }
    const diffType = orderIdx(a.type) - orderIdx(b.type);
    if (diffType !== 0) return diffType;
    return String(b.season || '').localeCompare(String(a.season || ''));
  });

  return combined;
}

export function getTrophyHallSummary(league, { filterClubId = 'all', filterSeason = 'all' } = {}) {
  const items = collectTrophyHallItems(league, { filterClubId, filterSeason, includeShowcaseSlots: true });
  const earnedItems = items.filter((item) => item.unlocked);
  const lockedItems = items.filter((item) => !item.unlocked);
  const totalPrestige = earnedItems.reduce((sum, item) => sum + (Number(item.prestige) || 0), 0);
  const unlockedCategories = new Set(earnedItems.map((item) => item.type)).size;

  // Build club & season filter options from league.teams plus any clubs/seasons present in earned trophies
  const clubMap = new Map();
  for (const team of league?.teams ?? []) {
    if (team?.id) {
      clubMap.set(team.id, { id: team.id, name: team.name || team.id });
    }
  }
  const allEarned = collectTrophyHallItems(league, { filterClubId: 'all', filterSeason: 'all', includeShowcaseSlots: false });
  const seasonSet = new Set();
  for (const item of allEarned) {
    if (item.season) seasonSet.add(String(item.season).trim());
    if (item.winnerTeamId && !clubMap.has(item.winnerTeamId)) {
      clubMap.set(item.winnerTeamId, {
        id: item.winnerTeamId,
        name: item.winnerTeamName || item.winnerTeamId,
      });
    }
  }

  const clubs = Array.from(clubMap.values()).sort((a, b) => a.name.localeCompare(b.name, 'de'));
  const seasons = Array.from(seasonSet).sort((a, b) => b.localeCompare(a, 'de'));

  // Partition into visual shelves (max 4 pedestals per shelf for museum proportions)
  const championsItems = items.filter((item) => item.shelfGroup === 'champions');
  const honorsItems = items.filter((item) => item.shelfGroup !== 'champions');

  const chunkItems = (list, size = 4) => {
    const chunks = [];
    for (let i = 0; i < list.length; i += size) {
      chunks.push(list.slice(i, i + size));
    }
    return chunks;
  };

  const shelves = [];
  const champChunks = chunkItems(championsItems, 3);
  champChunks.forEach((chunk, idx) => {
    shelves.push({
      id: `shelf-champions-${idx + 1}`,
      label: idx === 0 ? 'HAUPTVITRINE · MEISTERSCHAFTEN & WELTFUSSBALL' : `HAUPTVITRINE · ARCHIV ${idx + 1}`,
      tier: 'champions',
      items: chunk,
    });
  });

  const honorChunks = chunkItems(honorsItems, 4);
  honorChunks.forEach((chunk, idx) => {
    shelves.push({
      id: `shelf-honors-${idx + 1}`,
      label: idx === 0 ? 'EHRENVITRINE · AUSZEICHNUNGEN & AUFSTIEGE' : `EHRENVITRINE · WEITERE TITEL ${idx + 1}`,
      tier: 'honors',
      items: chunk,
    });
  });

  return {
    items,
    earnedItems,
    lockedItems,
    totalEarned: earnedItems.length,
    leagueTotalEarned: allEarned.length,
    totalPrestige,
    unlockedCategories,
    totalShowcaseCategories: SHOWCASE_TROPHY_TYPES.length,
    shelves,
    clubs,
    seasons,
  };
}

function formatWinnerNameplate(item) {
  if (!item.unlocked) return 'Vitrinen-Platz';
  if (item.winnerPlayerName && item.winnerTeamName) {
    return `${item.winnerPlayerName} · ${item.winnerTeamName}`;
  }
  return item.winnerPlayerName || item.winnerTeamName || 'Super League';
}

function renderShelfSlotButton(item, isSelected) {
  const winnerLine = formatWinnerNameplate(item);
  const seasonLabel = item.unlocked ? item.season : 'OFFEN';
  const ariaState = item.unlocked ? `${item.season} · ${winnerLine}` : 'Noch nicht gewonnen — 3D Vorschau';

  return `
    <button
      type="button"
      class="th-shelf-slot ${item.unlocked ? 'is-unlocked' : 'is-locked'} ${isSelected ? 'is-selected' : ''}"
      data-action="select-trophy"
      data-trophy-id="${escapeHtml(item.id)}"
      data-trophy-type="${escapeHtml(item.type)}"
      data-unlocked="${item.unlocked ? '1' : '0'}"
      aria-pressed="${isSelected ? 'true' : 'false'}"
      aria-label="${escapeHtml(item.title)} (${escapeHtml(ariaState)})"
    >
      <span class="th-led-cone" aria-hidden="true"></span>
      <span class="th-slot-status-pill ${item.unlocked ? 'is-earned' : 'is-locked'}">
        ${item.unlocked ? icon('star', { size: 11 }) : icon('lock', { size: 11 })}
        <span>${item.unlocked ? 'VERLIEHEN' : 'OFFEN'}</span>
      </span>
      <div class="th-slot-stage">
        <div
          class="th-3d-canvas-host"
          data-trophy-3d-type="${escapeHtml(item.type)}"
          data-trophy-unlocked="${item.unlocked ? '1' : '0'}"
          data-trophy-id="${escapeHtml(item.id)}"
        ></div>
        <div class="th-velvet-pedestal" aria-hidden="true">
          <span class="th-pedestal-ring"></span>
        </div>
      </div>
      <div class="th-brass-plate">
        <span class="th-plate-season">${escapeHtml(seasonLabel)}</span>
        <strong class="th-plate-title">${escapeHtml(item.title)}</strong>
        <span class="th-plate-winner">${escapeHtml(winnerLine)}</span>
      </div>
    </button>
  `;
}

function renderInspectDetailStage(item) {
  if (!item) return '';
  const historyRows = Array.isArray(item.history) ? item.history : [];
  const prestigePct = Math.max(10, Math.min(100, Number(item.prestige) || 70));

  return `
    <div class="th-inspect-stage" role="dialog" aria-modal="true" aria-labelledby="th-inspect-heading" data-testid="trophy-inspect-stage" data-trophy-id="${escapeHtml(item.id)}">
      <div class="th-inspect-backdrop" data-action="close-trophy-inspect" aria-hidden="true"></div>
      <div class="th-inspect-modal">
        <div class="th-inspect-viewer-col">
          <div class="th-inspect-dome-light" aria-hidden="true"></div>
          <div class="th-inspect-viewer-head">
            <span class="th-inspect-category-chip">${escapeHtml(item.category)}</span>
            <span class="th-inspect-status-chip ${item.unlocked ? 'is-earned' : 'is-locked'}">
              ${item.unlocked ? icon('star', { size: 12 }) : icon('lock', { size: 12 })}
              <span>${item.unlocked ? 'IM BESITZ' : 'VITRINEN-VORSCHAU'}</span>
            </span>
          </div>
          <div
            class="th-inspect-3d-viewport"
            data-trophy-3d-inspect="1"
            data-trophy-3d-type="${escapeHtml(item.type)}"
            data-trophy-unlocked="${item.unlocked ? '1' : '0'}"
            data-trophy-id="${escapeHtml(item.id)}"
            role="application"
            tabindex="0"
            aria-label="Interaktive 3D-Ansicht: ${escapeHtml(item.title)} — Ziehen zum 360-Grad-Drehen"
          ></div>
          <div class="th-inspect-floor-glow" aria-hidden="true"></div>
          <div class="th-inspect-controls-hint">
            ${icon('flip', { size: 13 })}
            <span>Ziehen zum 360°-Drehen · Mausrad zum Zoomen · Leertaste für Schwung</span>
          </div>
        </div>

        <div class="th-detail-plaque">
          <div class="th-detail-topbar">
            <button type="button" class="th-back-btn" data-action="close-trophy-inspect" data-testid="close-trophy-inspect">
              ${icon('arrowLeft', { size: 15 })}
              <span>← Zurück in den Schrank</span>
            </button>
          </div>

          <header class="th-plaque-header">
            <span class="th-plaque-kicker">${escapeHtml(item.prestigeLabel || 'Super League Auszeichnung')}</span>
            <h2 id="th-inspect-heading">${escapeHtml(item.title)}</h2>
            <p class="th-plaque-desc">${escapeHtml(item.description)}</p>
          </header>

          <dl class="th-plaque-specs">
            <div class="th-spec-cell">
              <dt>Saison</dt>
              <dd>${escapeHtml(item.unlocked ? item.season : `Aktuell (${item.season})`)}</dd>
            </div>
            <div class="th-spec-cell">
              <dt>Sieger-Verein</dt>
              <dd>${escapeHtml(item.unlocked && item.winnerTeamName ? item.winnerTeamName : 'Noch offen')}</dd>
            </div>
            ${item.winnerPlayerName ? `
              <div class="th-spec-cell">
                <dt>Gewinner-Spieler</dt>
                <dd>${escapeHtml(item.winnerPlayerName)}</dd>
              </div>
            ` : ''}
            <div class="th-spec-cell ${item.winnerPlayerName ? '' : 'is-wide'}">
              <dt>Statistik-Highlight</dt>
              <dd>${escapeHtml(item.unlocked ? (item.statLine || 'Offizieller Titelgewinn') : item.unlockCondition)}</dd>
            </div>
          </dl>

          <div class="th-prestige-meter">
            <div class="th-prestige-meter-head">
              <span>Prestige-Wertung</span>
              <strong>${prestigePct} / 100</strong>
            </div>
            <div class="th-prestige-bar" role="progressbar" aria-valuenow="${prestigePct}" aria-valuemin="0" aria-valuemax="100">
              <span class="th-prestige-bar-fill" style="width:${prestigePct}%"></span>
            </div>
          </div>

          <section class="th-history-section">
            <h3>${icon('knockout', { size: 14 })} Historische Gewinner</h3>
            ${historyRows.length > 0 ? `
              <ul class="th-history-list">
                ${historyRows.map((entry) => `
                  <li class="th-history-row">
                    <span class="th-history-season">${escapeHtml(entry.season)}</span>
                    <strong class="th-history-winner">${escapeHtml(entry.winnerPlayerName ? `${entry.winnerPlayerName} (${entry.winnerTeamName || 'Super League'})` : (entry.winnerTeamName || 'Super League'))}</strong>
                    <span class="th-history-stat">${escapeHtml(entry.statLine || '')}</span>
                  </li>
                `).join('')}
              </ul>
            ` : `
              <p class="th-history-empty">
                Noch kein historischer Sieger eingetragen. ${escapeHtml(item.unlockCondition)}
              </p>
            `}
          </section>
        </div>
      </div>
    </div>
  `;
}

/**
 * Renders the 3D Illuminated Museum Trophy Hall ("Trophäensaal") with obsidian-walnut
 * cabinet framing, golden LED downlights, brushed-brass shelves, interactive 3D trophy
 * pedestals, and the smooth Click-to-Inspect 3D detail stage.
 */
export function renderTrophyHallView(
  league,
  { selectedTrophyId = '', activeManagerTeamId = '', scope = 'club', seasonFilter = 'all' } = {},
) {
  const normalizedScope = scope === 'all' ? 'all' : 'club';
  const normalizedSeason = seasonFilter && seasonFilter !== 'all' ? String(seasonFilter).trim() : 'all';
  const clubTeamId = String(activeManagerTeamId || '__no-manager__');
  const safeFilterClubId = normalizedScope === 'all' ? 'all' : clubTeamId;
  const summary = getTrophyHallSummary(league, {
    filterClubId: safeFilterClubId,
    filterSeason: normalizedSeason,
  });
  const selectedItem = selectedTrophyId
    ? summary.items.find((item) => item.id === selectedTrophyId) || null
    : null;

  const activeClubObj = (league?.teams ?? [])
    .concat(...Object.values(league?.lowerTiers?.tiers ?? {}).map((tier) => tier?.teams ?? []))
    .find((team) => team.id === clubTeamId)
    || summary.clubs.find((club) => club.id === clubTeamId)
    || null;

  const activeFilterLabel = normalizedScope === 'all'
    ? (normalizedSeason !== 'all' ? `Alle Vereine · ${normalizedSeason}` : 'Alle Vereine')
    : (activeClubObj?.name || 'Kein Team ausgewählt');

  const prestigeTargetTeamId = activeClubObj?.id || clubTeamId;
  const cabinet = buildOwnTeamTrophyCabinet(league, prestigeTargetTeamId);
  const cabinetPrestigePoints = cabinet.prestigePoints || getClubTrophyPrestigePoints(league, prestigeTargetTeamId);
  const clubPrestigeBonus = Math.min(12, Math.round((cabinetPrestigePoints || 0) / 250));

  const seasonPillsHtml = [
    `<button type="button" class="th-filter-pill th-season-pill ${normalizedSeason === 'all' ? 'is-active' : ''}" data-action="set-trophy-season" data-season="all" aria-pressed="${normalizedSeason === 'all' ? 'true' : 'false'}">Alle Saisons</button>`,
    ...summary.seasons.map((season) => `
      <button type="button" class="th-filter-pill th-season-pill ${normalizedSeason === season ? 'is-active' : ''}" data-action="set-trophy-season" data-season="${escapeHtml(season)}" aria-pressed="${normalizedSeason === season ? 'true' : 'false'}">${escapeHtml(season)}</button>
    `),
  ].join('');

  return `
    <section
      class="trophy-hall-view ${selectedItem ? 'has-inspect-open' : ''}"
      data-testid="trophy-hall-view"
      data-filter-club="${escapeHtml(safeFilterClubId)}"
      data-trophy-scope="${escapeHtml(normalizedScope)}"
      data-trophy-season="${escapeHtml(normalizedSeason)}"
    >
      <header class="th-hero-header">
        <div class="th-hero-copy">
          <span class="eyebrow">EUROPEAN SUPER LEAGUE · MUSEUM &amp; RUHMESHALLE</span>
          <h1>${icon('knockout', { size: 26 })} Trophäensaal</h1>
          <p class="th-hero-subtitle">
            ${normalizedScope === 'all'
              ? 'Die vollständige Liga-Historie aller Super-League-Meister, K.-o.-Sieger und individuellen Auszeichnungen — klicke eine Trophäe für die interaktive 360°-Detailansicht.'
              : 'Deine private, beleuchtete Vitrine mit Titeln und Auszeichnungen deines Teams — klicke eine Trophäe für die interaktive 360°-Detailansicht.'}
          </p>
        </div>

        <div class="th-kpi-strip">
          <div class="th-kpi-card" data-testid="trophy-count-kpi">
            <span class="th-kpi-label">Trophäen (${escapeHtml(activeFilterLabel)})</span>
            <strong class="th-kpi-value">${summary.totalEarned}</strong>
          </div>
          <div class="th-kpi-card is-gold" data-testid="trophy-prestige-kpi">
            <span class="th-kpi-label">Prestige-Score</span>
            <strong class="th-kpi-value">${summary.totalPrestige}</strong>
          </div>
          <div class="th-kpi-card">
            <span class="th-kpi-label">Klassen freigeschaltet</span>
            <strong class="th-kpi-value">${summary.unlockedCategories} / ${Math.max(summary.totalShowcaseCategories, summary.unlockedCategories)}</strong>
          </div>
          <div class="th-kpi-card is-prestige-bonus" data-testid="trophy-prestige-bonus-kpi">
            <span class="th-kpi-label">Bidding &amp; FA Bonus</span>
            <strong class="th-kpi-value">+${clubPrestigeBonus}</strong>
          </div>
        </div>
      </header>

      <div class="th-prestige-bonus-banner" data-testid="trophy-prestige-bonus-banner">
        <div class="th-prestige-bonus-copy">
          <strong>Aktiver Club-Prestige-Bonus: +${clubPrestigeBonus} (max. +12)</strong>
          <span>Fließt direkt in Pre-Season Bidding und Season Free Agency ein: höhere Zugkraft bei Vertragsangeboten und Vorteil bei gleichwertigen Geboten.</span>
        </div>
        <span class="th-prestige-bonus-meta">${cabinetPrestigePoints} Prestige-Punkte · +${clubPrestigeBonus} Score</span>
      </div>

      <div class="th-filter-bar" role="region" aria-label="Trophäensaal Filter">
        <div class="th-filter-pills" role="group" aria-label="Ansicht wählen">
          <button
            type="button"
            class="th-filter-pill ${normalizedScope === 'club' ? 'is-active' : ''}"
            data-action="set-trophy-scope"
            data-scope="club"
            aria-pressed="${normalizedScope === 'club' ? 'true' : 'false'}"
          >
            ${icon('star', { size: 14 })}
            <span>Mein Verein${activeClubObj ? ` · ${escapeHtml(activeClubObj.name)}` : ''}</span>
          </button>
          <button
            type="button"
            class="th-filter-pill ${normalizedScope === 'all' ? 'is-active' : ''}"
            data-action="set-trophy-scope"
            data-scope="all"
            aria-pressed="${normalizedScope === 'all' ? 'true' : 'false'}"
          >
            ${icon('knockout', { size: 14 })}
            <span>Alle Vereine (Liga-Historie${summary.leagueTotalEarned ? ` · ${summary.leagueTotalEarned}` : ''})</span>
          </button>
        </div>
        ${summary.seasons.length > 0 ? `
          <div class="th-filter-pills th-season-pills" role="group" aria-label="Saison filtern">
            ${seasonPillsHtml}
          </div>
        ` : ''}
      </div>

      <div class="th-cabinet-frame" data-testid="trophy-cabinet-frame">
        <div class="th-cabinet-crown" aria-hidden="true">
          <span class="th-cabinet-crown-plaque">HALL OF CHAMPIONS · SUPER LEAGUE VITRINE</span>
        </div>
        <div class="th-cabinet-glass-sheen" aria-hidden="true"></div>

        <div class="th-cabinet-interior">
          ${summary.shelves.map((shelf) => `
            <section class="th-cabinet-shelf is-${escapeHtml(shelf.tier)}" data-shelf-id="${escapeHtml(shelf.id)}">
              <div class="th-shelf-led-bar" aria-hidden="true"></div>
              <div class="th-shelf-header">
                <span class="th-shelf-label">${escapeHtml(shelf.label)}</span>
                <span class="th-shelf-count">${shelf.items.filter((i) => i.unlocked).length} / ${shelf.items.length} verliehen</span>
              </div>
              <div class="th-shelf-grid cols-${Math.min(4, Math.max(1, shelf.items.length))}">
                ${shelf.items.map((item) => renderShelfSlotButton(item, selectedItem?.id === item.id)).join('')}
              </div>
              <div class="th-shelf-ledge" aria-hidden="true">
                <span class="th-shelf-ledge-highlight"></span>
              </div>
            </section>
          `).join('')}
        </div>

        <div class="th-cabinet-base-trim" aria-hidden="true"></div>
      </div>

      ${renderInspectDetailStage(selectedItem)}
    </section>
  `;
}
