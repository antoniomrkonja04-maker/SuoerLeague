import { icon } from './icons.mjs';
import {
  ensureLeagueTiers,
  getLowerTierClubDetail,
  getLowerTierProgress,
  getTierStandings,
  resolveSeasonPromotionRelegation,
  TIER_CONFIGS,
  TIER_IDS,
} from './tiers-core.mjs';
import { getPlayerScoutingReport } from './scouting-talent-core.mjs';
import { renderClubCrest } from './club-crests.mjs';

const escapeHtml = (value = '') =>
  String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[char]);

const COUNTRY_BADGES = {
  eng: 'ENG',
  esp: 'ESP',
  ita: 'ITA',
  ger: 'GER',
  fra: 'FRA',
  por: 'POR',
  ned: 'NED',
  sco: 'SCO',
};

function renderPlayoffMatchCard(match, tierId, isHost) {
  if (!match) return '';
  const isCompleted = match.status === 'completed';
  const canPlayLive = Boolean(match.home && match.away && !isCompleted);
  const homeWon = isCompleted && match.winnerTeamId === match.home?.teamId;
  const awayWon = isCompleted && match.winnerTeamId === match.away?.teamId;
  const penBadge = match.penaltyScore
    ? `<span class="tier-po-pen">i.E. ${match.penaltyScore.home}:${match.penaltyScore.away}</span>`
    : (match.extraTime ? '<span class="tier-po-pen">n.V.</span>' : '');

  return `
    <article class="tier-po-match ${isCompleted ? 'is-completed' : ''} ${canPlayLive ? 'is-playable' : ''} ${match.round === 'final' ? 'is-final' : ''}" data-match-id="${escapeHtml(match.id)}">
      <header class="tier-po-match-head">
        <span>${escapeHtml(match.label)}</span>
        <span class="tier-po-date">${escapeHtml(match.date || 'Nach Spieltag 38')} ${penBadge}</span>
      </header>
      <div class="tier-po-rows">
        <div class="tier-po-team ${homeWon ? 'is-winner' : awayWon ? 'is-loser' : ''}">
          <span class="tier-po-seed">${match.home ? `#${match.home.seed}` : '-'}</span>
          <strong class="tier-po-name">${escapeHtml(match.home?.teamName || 'Sieger HF 1')}</strong>
          <span class="tier-po-score">${match.homeScore ?? '-'}</span>
        </div>
        <div class="tier-po-team ${awayWon ? 'is-winner' : homeWon ? 'is-loser' : ''}">
          <span class="tier-po-seed">${match.away ? `#${match.away.seed}` : '-'}</span>
          <strong class="tier-po-name">${escapeHtml(match.away?.teamName || 'Sieger HF 2')}</strong>
          <span class="tier-po-score">${match.awayScore ?? '-'}</span>
        </div>
      </div>
      <footer class="tier-po-match-foot">
        ${isCompleted
          ? `<span class="tier-po-winner-chip">${icon('check', { size: 13 })} Sieger: ${escapeHtml(match.winnerTeamName || '')}</span>`
          : canPlayLive
            ? `<button type="button" class="button primary small" data-action="open-promotion-live-match" data-tier-id="${escapeHtml(tierId)}" data-match-id="${escapeHtml(match.id)}">${icon('play', { size: 13 })} Live-Ticker spielen</button>`
            : `<span class="tier-po-waiting">${icon('lock', { size: 13 })} Warte auf Halbfinal-Sieger</span>`}
      </footer>
    </article>
  `;
}

function renderPromotionPlayoffsPanel(league, tierId, standings, isHost) {
  const tier = league?.lowerTiers?.tiers?.[tierId];
  const cfg = TIER_CONFIGS[tierId] || TIER_CONFIGS['tier-2'];
  const progress = getLowerTierProgress(league, tierId);
  const playoffs = tier?.promotionPlayoffs;
  const targetTierLabel = tierId === 'tier-2' ? 'Tier 1 (Super League)' : 'Tier 2 (Championship)';
  const directTop2 = playoffs?.directPromoted?.length
    ? playoffs.directPromoted
    : standings.slice(0, 2).map((r) => ({ teamId: r.teamId, teamName: r.teamName, seed: r.rank, points: r.points }));
  const playoffFour = standings.slice(2, 6);

  const canSimPlayoffs = Boolean(isHost && progress.isComplete && (!playoffs || !playoffs.completed));
  const simSeasonBtn = isHost && !progress.isComplete
    ? `<button type="button" class="button light small" data-action="simulate-lower-tiers-season">${icon('skipForward', { size: 14 })} Tier 2 &amp; 3 Saison simulieren</button>`
    : '';

  const simPlayoffsBtn = `
    <button type="button" class="button primary small"
      data-action="simulate-promotion-playoffs"
      data-tier-id="${escapeHtml(tierId)}"
      ${canSimPlayoffs ? '' : 'disabled'}
      title="${!isHost ? 'Nur der Liga-Host darf simulieren' : !progress.isComplete ? 'Erst nach Spieltag 38 verfügbar' : 'Aufstiegsspiele komplett simulieren'}">
      ${icon('play', { size: 14 })} Aufstiegsspiele simulieren
    </button>
  `;

  return `
    <section class="panel tier-playoffs-panel" data-testid="promotion-playoffs-panel" data-tier-id="${escapeHtml(tierId)}">
      <div class="panel-header">
        <div>
          <h2>${icon('knockout', { size: 18 })} Aufstiegsspiele · ${escapeHtml(cfg.name)}</h2>
          <span>Top 2 direkt · #3–#6 Playoff · KEINE K.-O.-PHASE</span>
        </div>
        <div class="tier-po-actions">
          ${simSeasonBtn}
          ${simPlayoffsBtn}
        </div>
      </div>

      <div class="tier-po-body">
        <div class="tier-direct-strip">
          <span class="tier-direct-label">${icon('star', { size: 14 })} Direktaufstieg (#1 &amp; #2):</span>
          ${directTop2.map((club) => `
            <span class="tier-direct-chip">
              <strong>#${club.seed}</strong> ${escapeHtml(club.teamName)}
              <small>${club.points ?? 0} Pkt</small>
            </span>
          `).join('')}
          ${playoffs?.winner ? `
            <span class="tier-direct-chip is-playoff-champ">
              ${icon('check', { size: 13 })} <strong>3. Aufsteiger (Playoff):</strong> ${escapeHtml(playoffs.winner.teamName)}
            </span>
          ` : ''}
        </div>

        ${!progress.isComplete ? `
          <div class="tier-po-locked">
            <div class="tier-po-progress-head">
              <strong>Reguläre Saison läuft: Spieltag ${progress.currentRound} / 38</strong>
              <span>${progress.completed} / ${progress.total} Partien (${progress.percent}%)</span>
            </div>
            <div class="tier-po-progress-bar">
              <div class="tier-po-progress-fill" style="width:${progress.percent}%"></div>
            </div>
            <p class="tier-po-projection-note">
              Aktuelle Projektion für die Aufstiegsspiele:
              <strong>#3 ${escapeHtml(playoffFour[0]?.teamName || '-')}</strong> vs <strong>#6 ${escapeHtml(playoffFour[3]?.teamName || '-')}</strong>
              und
              <strong>#4 ${escapeHtml(playoffFour[1]?.teamName || '-')}</strong> vs <strong>#5 ${escapeHtml(playoffFour[2]?.teamName || '-')}</strong>.
            </p>
          </div>
        ` : `
          <div class="tier-po-bracket-grid">
            <div class="tier-po-col">
              <div class="tier-po-col-title">HALBFINALE (#3 vs #6 · #4 vs #5)</div>
              ${renderPlayoffMatchCard(playoffs?.semifinals?.[0], tierId, isHost)}
              ${renderPlayoffMatchCard(playoffs?.semifinals?.[1], tierId, isHost)}
            </div>
            <div class="tier-po-col is-final-col">
              <div class="tier-po-col-title">AUFSTIEGS-FINALE (3. TICKET)</div>
              ${renderPlayoffMatchCard(playoffs?.final, tierId, isHost)}
            </div>
          </div>
        `}
      </div>
    </section>
  `;
}

function renderTier1StatusPanel(league, standings, promoRelegation) {
  const relegationZone = standings.slice(-3);
  return `
    <section class="panel tier-playoffs-panel" data-testid="tier-1-pyramid-panel">
      <div class="panel-header">
        <div>
          <h2>${icon('shield', { size: 18 })} Super League · Auf- &amp; Abstieg</h2>
          <span>K.-o.-Phase #1–24 · Abstieg #28–30</span>
        </div>
        <div class="tier-po-actions">
          <button type="button" class="button light small" data-view="knockout">${icon('knockout', { size: 14 })} Zur K.-o.-Phase</button>
        </div>
      </div>
      <div class="tier-po-body">
        <div class="tier-swap-summary-grid">
          <div class="tier-swap-box is-relegate">
            <small>AKTUELLE ABSTIEGSPLÄTZE (#28–#30 · IN TIER 2)</small>
            <ul>
              ${relegationZone.map((row) => `
                <li>
                  <span class="tier-swap-rank">#${row.rank}</span>
                  <strong>${escapeHtml(row.teamName)}</strong>
                  <span>${row.points} Pkt · TD ${row.goalDifference >= 0 ? `+${row.goalDifference}` : row.goalDifference}</span>
                </li>
              `).join('')}
            </ul>
          </div>
          <div class="tier-swap-box is-promote">
            <small>AUFSTEIGER AUS TIER 2 (2 DIREKT + AUFSTIEGSSPIELE)</small>
            <ul>
              ${(promoRelegation.tier2Promoted ?? []).map((entry, idx) => `
                <li>
                  <span class="tier-swap-rank">${entry.via === 'aufstiegsspiele' ? 'PO' : `#${idx + 1}`}</span>
                  <strong>${escapeHtml(entry.teamName)}</strong>
                  <span>${entry.via === 'aufstiegsspiele' ? 'Playoff-Sieger' : entry.via === 'direct' ? 'Direktaufstieg' : 'Playoff-Kurs'}</span>
                </li>
              `).join('')}
            </ul>
          </div>
        </div>
      </div>
    </section>
  `;
}

/**
 * Renders the rich Lower-Tier Club Page for any Tier 2 or Tier 3 club,
 * showing club crest/meta, standings & zone, top scorers/assisters/GKs,
 * full 26-player squad with FM scouting fog-of-war + season stats + direct Scout & Buy buttons,
 * and recent/upcoming fixtures.
 */
export function renderLowerTierClubView(league, teamId, { activeManagerTeamId = '' } = {}) {
  const detail = getLowerTierClubDetail(league, teamId);
  if (!detail) {
    return `
      <section class="panel" data-testid="lower-tier-club-not-found">
        <div class="panel-header">
          <div>
            <h2>Verein nicht gefunden</h2>
            <span>Der ausgewählte Lower-Tier-Verein ist nicht verfügbar.</span>
          </div>
          <button type="button" class="button light small" data-action="close-tier-club">
            ${icon('arrowLeft', { size: 14 })} <span>Zurück zur Tabelle</span>
          </button>
        </div>
      </section>
    `;
  }

  const {
    team,
    tierId,
    tierLabel,
    rank,
    zone,
    zoneLabel,
    standingsRow,
    avgOvr,
    squadCount,
    squad,
    recentMatches,
    upcomingMatches,
    topScorers,
    topAssisters,
    topGoalkeepers,
  } = detail;

  const countryCode = COUNTRY_BADGES[team.country] || String(team.country || '').toUpperCase().slice(0, 3);
  const gdStr = standingsRow.goalDifference > 0 ? `+${standingsRow.goalDifference}` : `${standingsRow.goalDifference}`;
  const clubInitials = (team.code || team.name.slice(0, 3)).toUpperCase();

  const posOrder = { GK: 0, LB: 1, CB: 2, RB: 3, DM: 4, CM: 5, CAM: 6, LW: 7, RW: 8, ST: 9 };
  const sortedSquad = [...squad].sort((a, b) => {
    const pa = posOrder[String(a.position || '').toUpperCase()] ?? 5;
    const pb = posOrder[String(b.position || '').toUpperCase()] ?? 5;
    if (pa !== pb) return pa - pb;
    return (Number(a.shirtNumber) || 99) - (Number(b.shirtNumber) || 99);
  });

  const squadRowsHtml = sortedSquad.map((p) => {
    const report = getPlayerScoutingReport(league, activeManagerTeamId, p);
    const isYoung = Number(p.age) <= 22;
    const stats = p.stats || { appearances: 0, goals: 0, assists: 0, cleanSheets: 0, avgRating: 0 };
    const ratingStr = stats.appearances > 0 && stats.avgRating > 0 ? stats.avgRating.toFixed(2) : '-';
    const isGk = String(p.position || '').toUpperCase() === 'GK';
    const scoutSubLabel = report.isFullyScouted
      ? '100% Gescoutet'
      : report.isScoutingActive
        ? `Unterwegs (${report.assignmentProgressPct}% · noch ${report.daysRemaining}T)`
        : report.level === 1
          ? 'Vorbericht (50%)'
          : 'Fog of War (0%)';
    const scoutBtnLabel = report.isFullyScouted
      ? 'Gescoutet (100%)'
      : report.isScoutingActive
        ? `Unterwegs (${report.assignmentProgressPct}% · ${report.daysRemaining}T)`
        : report.level === 1
          ? `Abschluss (${report.estimatedDays}T)`
          : `Scouten (${report.estimatedDays}T)`;
    const scoutBtnDisabled = report.isFullyScouted || report.isScoutingActive;

    return `
      <tr class="lt-squad-row" data-player-id="${escapeHtml(p.id)}">
        <td class="lt-col-num">${p.shirtNumber ?? '-'}</td>
        <td class="lt-col-name">
          <div class="lt-player-main">
            <button type="button" class="table-player-link" data-action="open-pes-player" data-player-id="${escapeHtml(p.id)}">
              <strong>${escapeHtml(p.name)}</strong>
            </button>
            ${isYoung ? '<span class="lt-u21-pill">U22 TALENT</span>' : ''}
          </div>
          <small>${escapeHtml(p.nationality || '')} · ${escapeHtml(p.playingStyle || 'Allrounder')}</small>
        </td>
        <td><span class="lt-pos-pill">${escapeHtml(p.position)}</span></td>
        <td>${p.age}</td>
        <td>
          <strong>${escapeHtml(report.displayedOvr)}</strong>
          <small class="lt-pot-sub">POT ${escapeHtml(report.displayedPotential)}</small>
        </td>
        <td>
          <strong>${p.marketValue} Mio. €</strong>
          <small class="lt-scout-sub">${escapeHtml(scoutSubLabel)}</small>
        </td>
        <td>${stats.appearances}</td>
        <td><strong>${stats.goals}</strong></td>
        <td>${stats.assists}</td>
        <td>${isGk ? stats.cleanSheets : '-'}</td>
        <td><span class="lt-note-pill">${escapeHtml(ratingStr)}</span></td>
        <td class="lt-col-actions">
          <div class="lt-action-btns">
            <button type="button"
              class="button light small"
              data-action="scout-tier-player"
              data-player-id="${escapeHtml(p.id)}"
              data-team-id="${escapeHtml(team.id)}"
              ${scoutBtnDisabled ? 'disabled' : ''}>
              ${icon('radar', { size: 12 })} <span>${escapeHtml(scoutBtnLabel)}</span>
            </button>
            <button type="button"
              class="button primary small"
              data-action="buy-tier-player"
              data-player-id="${escapeHtml(p.id)}"
              data-team-id="${escapeHtml(team.id)}"
              data-fee="${p.marketValue}">
              ${icon('handshake', { size: 12 })} <span>Kaufen / Angebot (${p.marketValue}M)</span>
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  return `
    <div class="lt-club-page" data-testid="lower-tier-club-view" data-team-id="${escapeHtml(team.id)}" data-tier-id="${escapeHtml(tierId)}">
      <section class="lt-club-hero">
        <div class="lt-club-hero-top">
          <div class="lt-club-identity">
            ${renderClubCrest(team, { league, size: 62, className: 'lt-club-crest' })}
            <div class="lt-club-identity-copy">
              <span class="lt-club-kicker">${escapeHtml(tierLabel)} · ${escapeHtml(countryCode)}</span>
              <h1>${escapeHtml(team.name)}</h1>
              <div class="lt-club-sub">
                <span class="lt-club-rank-pill">Platz #${rank}</span>
                <span class="tier-zone-chip is-zone-${escapeHtml(zone)}">${escapeHtml(zoneLabel)}</span>
                ${team.league ? `<span class="lt-club-origin">${escapeHtml(team.league)}</span>` : ''}
              </div>
            </div>
          </div>
          <button type="button" class="button light small lt-back-btn" data-action="close-tier-club" data-tier-id="${escapeHtml(tierId)}">
            ${icon('arrowLeft', { size: 14 })} <span>Zurück zur ${escapeHtml(tierId === 'tier-2' ? 'Tier 2' : 'Tier 3')}-Tabelle</span>
          </button>
        </div>

        <div class="lt-club-kpi-strip">
          <div class="lt-kpi-box"><small>Tabellenplatz</small><strong>#${rank} (${standingsRow.points} Pkt)</strong></div>
          <div class="lt-kpi-box"><small>Bilanz (S-U-N)</small><strong>${standingsRow.wins}-${standingsRow.draws}-${standingsRow.losses}</strong></div>
          <div class="lt-kpi-box"><small>Tore / TD</small><strong>${standingsRow.goalsFor}:${standingsRow.goalsAgainst} (${gdStr})</strong></div>
          <div class="lt-kpi-box"><small>Kader / Ø OVR</small><strong>${squadCount} Spieler · ${avgOvr}</strong></div>
          <div class="lt-kpi-box"><small>Vereinsbudget</small><strong>${team.budget ?? 40} Mio. €</strong></div>
        </div>
      </section>

      <section class="lt-leaders-grid" aria-label="Saison-Statistiken">
        <article class="lt-leader-card">
          <h3>Top-Torschützen</h3>
          <ul class="lt-leader-list">
            ${topScorers.map((p) => `
              <li>
                <span><strong>${escapeHtml(p.name)}</strong> <small>(${escapeHtml(p.position)})</small></span>
                <span class="lt-leader-val">${p.stats.goals} Tore</span>
              </li>
            `).join('')}
          </ul>
        </article>
        <article class="lt-leader-card">
          <h3>Beste Vorlagengeber</h3>
          <ul class="lt-leader-list">
            ${topAssisters.map((p) => `
              <li>
                <span><strong>${escapeHtml(p.name)}</strong> <small>(${escapeHtml(p.position)})</small></span>
                <span class="lt-leader-val">${p.stats.assists} Vorl.</span>
              </li>
            `).join('')}
          </ul>
        </article>
        <article class="lt-leader-card">
          <h3>Torhüter &amp; Clean Sheets</h3>
          <ul class="lt-leader-list">
            ${topGoalkeepers.map((p) => `
              <li>
                <span><strong>${escapeHtml(p.name)}</strong> <small>(${p.stats.appearances} Sp.)</small></span>
                <span class="lt-leader-val">${p.stats.cleanSheets} Zu Null</span>
              </li>
            `).join('')}
          </ul>
        </article>
      </section>

      <section class="panel" data-testid="lower-tier-club-squad">
        <div class="panel-header">
          <div>
            <h2>${icon('users', { size: 18 })} Kader · ${escapeHtml(team.name)} (${squadCount})</h2>
          </div>
        </div>
        <div class="standings-scroll">
          <table class="player-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Spieler</th>
                <th>Pos</th>
                <th>Alter</th>
                <th>OVR / POT</th>
                <th>Marktwert</th>
                <th title="Einsätze">Sp</th>
                <th>Tore</th>
                <th>Vorl.</th>
                <th>Zu Null</th>
                <th>Note</th>
                <th>Scouting &amp; Transfer</th>
              </tr>
            </thead>
            <tbody>${squadRowsHtml}</tbody>
          </table>
        </div>
      </section>

      <section class="lt-matches-grid">
        <article class="panel lt-match-panel">
          <h3 class="lt-match-panel-title">Letzte Spiele (${recentMatches.length})</h3>
          <div class="lt-match-list">
            ${recentMatches.length ? recentMatches.map((m) => `
              <div class="lt-match-item">
                <div class="lt-match-info">
                  <div class="lt-match-opp">
                    <span class="lt-outcome-badge is-${m.outcome}">${m.outcome}</span>
                    <strong>${m.isHome ? 'vs' : '@'} ${escapeHtml(m.opponentName)}</strong>
                  </div>
                  <small class="lt-match-meta">Spieltag ${m.round ?? '-'} · ${escapeHtml(m.date || '')}${m.scorers?.length ? ` · Tore: ${m.scorers.map((s) => `${escapeHtml(s.playerName)} (${s.minute}')`).join(', ')}` : ''}</small>
                </div>
                <strong class="lt-match-score">${m.myScore}:${m.oppScore}</strong>
              </div>
            `).join('') : '<p class="empty-note">Noch keine absolvierten Partien in dieser Saison.</p>'}
          </div>
        </article>
        <article class="panel lt-match-panel">
          <h3 class="lt-match-panel-title">Nächste Spiele (${upcomingMatches.length})</h3>
          <div class="lt-match-list">
            ${upcomingMatches.length ? upcomingMatches.map((m) => `
              <div class="lt-match-item">
                <div class="lt-match-info">
                  <strong>${m.isHome ? 'Heim vs' : 'Auswärts @'} ${escapeHtml(m.opponentName)}</strong>
                  <small class="lt-match-meta">Spieltag ${m.round ?? '-'}</small>
                </div>
                <span class="lt-match-date">${escapeHtml(m.date || '')}</span>
              </div>
            `).join('') : '<p class="empty-note">Alle regulären Saisonspiele absolviert.</p>'}
          </div>
        </article>
      </section>
    </div>
  `;
}

/**
 * Renders the sleek Superdesign 3-Tier Pyramid view (`Tier 1`, `Tier 2`, `Tier 3`),
 * complete with tier switcher tabs, clickable clubs, color-coded Aufstieg / Aufstiegsspiele / Abstieg zones,
 * squad counts, average OVR, and live Aufstiegsspiele bracket card.
 */
export function renderTiersView(
  league,
  { selectedTierId = 'tier-2', isHost = false, selectedClubId = '', activeManagerTeamId = '' } = {},
) {
  const safeTierId = TIER_IDS.includes(selectedTierId) ? selectedTierId : 'tier-2';
  const ensuredLeague = ensureLeagueTiers(league).league;

  if (selectedClubId) {
    return renderLowerTierClubView(ensuredLeague, selectedClubId, { activeManagerTeamId });
  }
  const seasonLabel = ensuredLeague?.season || '2026/27';
  const activeCfg = TIER_CONFIGS[safeTierId];
  const standings = getTierStandings(ensuredLeague, safeTierId);
  const promoRelegation = resolveSeasonPromotionRelegation(ensuredLeague);

  const t1Count = ensuredLeague?.teams?.length ?? 30;
  const t2Count = ensuredLeague?.lowerTiers?.tiers?.['tier-2']?.teams?.length ?? 20;
  const t3Count = ensuredLeague?.lowerTiers?.tiers?.['tier-3']?.teams?.length ?? 20;
  const t2Progress = getLowerTierProgress(ensuredLeague, 'tier-2');
  const t3Progress = getLowerTierProgress(ensuredLeague, 'tier-3');

  const tabsHtml = [
    { id: 'tier-1', label: 'Tier 1 · Super League', meta: `${t1Count} Teams · K.-o.-Phase` },
    { id: 'tier-2', label: 'Tier 2 · 20 Teams', meta: `Championship · ${t2Progress.completed}/380` },
    { id: 'tier-3', label: 'Tier 3 · 20 Teams', meta: `League One · ${t3Progress.completed}/380` },
  ].map((tab) => `
    <button type="button"
      class="tier-tab-btn ${safeTierId === tab.id ? 'is-active' : ''}"
      data-action="select-league-tier"
      data-tier-id="${tab.id}"
      aria-pressed="${safeTierId === tab.id ? 'true' : 'false'}">
      ${safeTierId === tab.id ? '<span class="tier-border-trail" aria-hidden="true"></span>' : ''}
      <strong>${escapeHtml(tab.label)}</strong>
      <small>${escapeHtml(tab.meta)}</small>
    </button>
  `).join('');

  const legendHtml = safeTierId === 'tier-1'
    ? `
      <span class="tier-zone-pill is-zone-direct-knockout">Plätze 1–8: Achtelfinale</span>
      <span class="tier-zone-pill is-zone-playoff">Plätze 9–24: K.-o.-Play-offs</span>
      <span class="tier-zone-pill is-zone-safe">Plätze 25–27: Klassenerhalt</span>
      <span class="tier-zone-pill is-zone-relegate">Plätze 28–30: Abstieg in Tier 2</span>
    `
    : `
      <span class="tier-zone-pill is-zone-promote-direct">Plätze 1–2: Direktaufstieg</span>
      <span class="tier-zone-pill is-zone-promote-playoff">Plätze 3–6: Aufstiegsspiele</span>
      <span class="tier-zone-pill is-zone-safe">Plätze 7–17: Klassenerhalt</span>
      <span class="tier-zone-pill is-zone-relegate">Plätze 18–20: ${safeTierId === 'tier-2' ? 'Abstieg in Tier 3' : 'Abstiegszone'}</span>
    `;

  const rowsHtml = standings.map((row) => {
    const countryCode = COUNTRY_BADGES[row.country] || String(row.country || '').toUpperCase().slice(0, 3);
    const gdStr = row.goalDifference > 0 ? `+${row.goalDifference}` : `${row.goalDifference}`;
    const clubRef = { id: row.teamId, name: row.teamName, code: row.code, accentColor: row.accentColor };
    const crestHtml = renderClubCrest(clubRef, { league: ensuredLeague, size: 22, className: 'tier-table-crest' });
    const clubCell = safeTierId === 'tier-1'
      ? `<button type="button" class="table-team-link tier-club-link" data-action="open-club-page" data-team-id="${escapeHtml(row.teamId)}">${crestHtml}<strong>${escapeHtml(row.teamName)}</strong></button>`
      : `<button type="button" class="table-team-link tier-club-link" data-action="open-tier-club" data-team-id="${escapeHtml(row.teamId)}" data-tier-id="${escapeHtml(safeTierId)}">${crestHtml}<strong>${escapeHtml(row.teamName)}</strong></button>`;

    return `
      <tr class="standings-row tier-row is-zone-${escapeHtml(row.zone)}" data-team-id="${escapeHtml(row.teamId)}" data-zone="${escapeHtml(row.zone)}">
        <td class="col-rank"><span class="tier-rank-badge is-zone-${escapeHtml(row.zone)}">${row.rank}</span></td>
        <td class="col-team">
          ${clubCell}
          ${countryCode ? `<span class="tier-country-tag">${escapeHtml(countryCode)}</span>` : ''}
        </td>
        <td><span class="tier-squad-pill">${row.squadCount} Spieler</span></td>
        <td><strong>${row.avgOvr}</strong></td>
        <td>${row.played}</td>
        <td>${row.wins}</td>
        <td>${row.draws}</td>
        <td>${row.losses}</td>
        <td>${row.goalsFor}:${row.goalsAgainst}</td>
        <td>${gdStr}</td>
        <td class="col-pts"><strong>${row.points}</strong></td>
        <td><span class="tier-zone-chip is-zone-${escapeHtml(row.zone)}">${escapeHtml(row.zoneLabel)}</span></td>
      </tr>
    `;
  }).join('');

  return `
    <div class="tiers-stage" data-testid="tiers-view" data-selected-tier="${escapeHtml(safeTierId)}">
      <section class="tiers-pyramid-strip" aria-label="3-Ligen-Pyramide Übersicht">
        <div class="tiers-pyramid-card ${safeTierId === 'tier-1' ? 'is-selected' : ''}">
          ${safeTierId === 'tier-1' ? '<span class="tier-border-trail" aria-hidden="true"></span>' : ''}
          <strong>Super League (${t1Count})</strong>
          <span>K.-o. #1–24 · 3 Absteiger</span>
        </div>
        <div class="tiers-pyramid-card ${safeTierId === 'tier-2' ? 'is-selected' : ''}">
          ${safeTierId === 'tier-2' ? '<span class="tier-border-trail" aria-hidden="true"></span>' : ''}
          <strong>Super League 2 (${t2Count})</strong>
          <span>2 Direkt + Playoff · 3 Absteiger</span>
        </div>
        <div class="tiers-pyramid-card ${safeTierId === 'tier-3' ? 'is-selected' : ''}">
          ${safeTierId === 'tier-3' ? '<span class="tier-border-trail" aria-hidden="true"></span>' : ''}
          <strong>Super League 3 (${t3Count})</strong>
          <span>2 Direkt + Playoff</span>
        </div>
      </section>

      <nav class="tier-switcher-tabs" role="tablist" aria-label="Liga-Stufen wechseln">
        ${tabsHtml}
      </nav>

      ${safeTierId === 'tier-1'
        ? renderTier1StatusPanel(ensuredLeague, standings, promoRelegation)
        : renderPromotionPlayoffsPanel(ensuredLeague, safeTierId, standings, isHost)}

      <section class="panel standings-panel" aria-label="Tabelle ${escapeHtml(activeCfg.name)}">
        <div class="panel-header">
          <div>
            <h2>${icon('table', { size: 18 })} ${escapeHtml(activeCfg.name)}</h2>
            <span>Saison ${escapeHtml(seasonLabel)}</span>
          </div>
          <span class="tier-squad-pill">${standings.length} Vereine</span>
        </div>
        <div class="tier-legend-bar">${legendHtml}</div>
        <div class="standings-scroll">
          <table class="player-table standings-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Verein</th>
                <th>Kader</th>
                <th>Ø OVR</th>
                <th title="Spiele">Sp</th>
                <th title="Siege">S</th>
                <th title="Unentschieden">U</th>
                <th title="Niederlagen">N</th>
                <th>Tore</th>
                <th>TD</th>
                <th>Pkt</th>
                <th>Zone</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      </section>
    </div>
  `;
}
