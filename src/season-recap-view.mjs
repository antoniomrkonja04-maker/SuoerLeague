import { icon } from './icons.mjs';
import { renderPlayerPortrait } from './player-faces.mjs';
import {
  buildSeasonRecapData,
  getSeasonRecapGateStatus,
  SEASON_RECAP_STAGES,
} from './season-recap-core.mjs';

function escapeHtml(value = '') {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    '\'': '&#39;',
  })[char]);
}

function formatGd(gd) {
  const num = Number(gd) || 0;
  return num > 0 ? `+${num}` : String(num);
}

function formatRatingAvg(val) {
  const num = Number(val);
  return Number.isFinite(num) && num > 0 ? num.toFixed(2) : '—';
}

function renderClubEmblem(team, size = 'md') {
  const accent = escapeHtml(team?.accentColor || '#ffd700');
  const code = escapeHtml(team?.code || String(team?.teamName || team?.name || 'SL').slice(0, 3).toUpperCase());
  return `
    <span class="sr-club-emblem is-${size}" style="--sr-club-accent:${accent}" aria-hidden="true">
      <span class="sr-club-emblem-code">${code}</span>
    </span>
  `;
}

function renderReadyPills(managers, stage = 'enter-recap') {
  return (managers ?? []).map((m) => {
    const isReady = stage === 'next-season' ? m.nextSeasonReady : m.enterRecapReady;
    return `
      <span class="sr-ready-pill ${isReady ? 'is-ready' : 'is-waiting'}" data-team-id="${escapeHtml(m.teamId)}">
        <span class="sr-ready-dot" aria-hidden="true"></span>
        <span class="sr-ready-name">${escapeHtml(m.managerName)}</span>
        <small>${escapeHtml(m.teamName)}</small>
        <b>${isReady ? 'Bereit' : 'Wartet'}</b>
      </span>
    `;
  }).join('');
}

/**
 * Renders the End-of-Season / Calendar Ready Gate Banner (Stage 1: 'enter-recap').
 * Every human manager presses "Bereit für Season Recap"; once all are ready, the Gala opens synchronously.
 */
export function renderSeasonRecapGateBanner(league, activeManagerTeamId = '') {
  if (!league) return '';
  const status = getSeasonRecapGateStatus(league, activeManagerTeamId);
  const enter = status.enterRecap;
  const pct = enter.totalRequired > 0
    ? Math.round((enter.readyCount / enter.totalRequired) * 100)
    : 0;
  const isHumanManager = Boolean(activeManagerTeamId && status.humanTeamIds.includes(activeManagerTeamId));

  let ctaHtml = '';
  if (status.isOpen) {
    ctaHtml = `
      <button
        type="button"
        class="sr-gala-btn is-gold"
        data-action="open-season-recap"
        data-testid="open-season-recap-btn"
      >
        ${icon('sparkle', { size: 15 })}
        <span>Season Recap Gala öffnen</span>
      </button>
    `;
  } else if (isHumanManager) {
    ctaHtml = `
      <button
        type="button"
        class="sr-gala-btn ${enter.myReady ? 'is-ready-active' : 'is-gold'}"
        data-action="toggle-season-recap-ready"
        data-stage="enter-recap"
        data-testid="season-recap-enter-ready-btn"
      >
        ${icon(enter.myReady ? 'check' : 'sparkle', { size: 15 })}
        <span>${enter.myReady ? 'Bereit für Season Recap (Aktiv)' : 'Bereit für Season Recap'}</span>
      </button>
    `;
  } else {
    ctaHtml = `
      <span class="sr-gate-observer-note">Warte auf menschliche Manager (${enter.readyCount}/${enter.totalRequired})</span>
    `;
  }

  return `
    <section
      class="sr-gate-banner ${status.isOpen ? 'is-open' : ''}"
      data-testid="season-recap-gate-banner"
      data-stage="enter-recap"
      role="region"
      aria-label="Season Recap Bereitschafts-Check"
    >
      <div class="sr-gate-glow" aria-hidden="true"></div>
      <div class="sr-gate-main">
        <div class="sr-gate-copy">
          <div class="sr-gate-kicker">
            ${icon('knockout', { size: 13 })}
            <span>SAISON ${escapeHtml(status.season)} · OFFIZIELLE SEASON RECAP GALA</span>
          </div>
          <h2>Season Recap &amp; Ballon d&apos;Or Verleihung</h2>
          <p>
            ${status.isOpen
              ? 'Alle Manager sind bereit — die 9-stufige Gala inklusive 3D Ballon d&apos;Or ist live geöffnet.'
              : `Sobald alle ${enter.totalRequired} menschlichen Manager bereit sind, startet das interaktive Season Recap für alle gleichzeitig.`}
          </p>
          <div class="sr-gate-progress-wrap">
            <div class="sr-gate-progress-meta">
              <span>Manager bereit</span>
              <strong>${enter.readyCount} / ${enter.totalRequired}</strong>
            </div>
            <div class="sr-gate-progress-track" aria-hidden="true">
              <div class="sr-gate-progress-fill" style="width:${pct}%"></div>
            </div>
          </div>
          <div class="sr-ready-pills-row">
            ${renderReadyPills(status.managers, 'enter-recap')}
          </div>
        </div>
        <div class="sr-gate-actions">
          ${ctaHtml}
        </div>
      </div>
    </section>
  `;
}

function renderStageWelcome(data) {
  const stats = data.welcome?.stats || {};
  return `
    <div class="sr-stage-content sr-welcome-stage" data-testid="recap-stage-welcome">
      <div class="sr-welcome-crest" aria-hidden="true">
        <div class="sr-welcome-ring"></div>
        <div class="sr-welcome-emblem">
          ${icon('knockout', { size: 42 })}
        </div>
      </div>
      <div class="sr-stage-kicker is-gold">${escapeHtml(data.welcome?.kicker || `SAISON ${data.season} · OFFIZIELLE GALA`)}</div>
      <h1 class="sr-hero-title">Willkommen im Season Recap</h1>
      <p class="sr-hero-subtitle">
        ${escapeHtml(data.leagueName)} · Saison ${escapeHtml(data.season)} ist Geschichte.
        Feiere die Aufsteiger, Durchstarter, Rekordhalter, Champions und den Gewinner des goldenen Ballon d&apos;Or.
      </p>
      <div class="sr-welcome-kpi-grid">
        <div class="sr-kpi-card">
          <small>Absolvierte Spiele</small>
          <strong>${escapeHtml(stats.matchesPlayed ?? 0)}</strong>
        </div>
        <div class="sr-kpi-card">
          <small>Saison-Tore (Tier 1)</small>
          <strong>${escapeHtml(stats.totalGoals ?? 0)}</strong>
        </div>
        <div class="sr-kpi-card">
          <small>Tore pro Spiel</small>
          <strong>${escapeHtml(stats.avgGoalsPerMatch ?? 0)}</strong>
        </div>
        <div class="sr-kpi-card">
          <small>Vereine in 3 Tiers</small>
          <strong>${escapeHtml(stats.totalClubs ?? 70)}</strong>
        </div>
      </div>
      <div class="sr-welcome-roadmap">
        ${SEASON_RECAP_STAGES.map((st, i) => `
          <span class="sr-roadmap-chip ${i === 0 ? 'is-current' : ''}">
            <b>0${i + 1}</b> ${escapeHtml(st.shortLabel)}
          </span>
        `).join('')}
      </div>
    </div>
  `;
}

function renderStagePromoted(section, stageTestId, kickerText, accentMode = 'tier2') {
  const teams = section?.teams ?? [];
  const cardsHtml = teams.map((club, idx) => `
    <article
      class="sr-promo-card is-order-${idx + 1} ${club.via === 'aufstiegsspiele' ? 'is-playoff' : 'is-direct'}"
      style="--sr-club-accent:${escapeHtml(club.accentColor || '#ffd700')};--sr-delay:${idx * 120}ms"
    >
      <div class="sr-promo-rank-ribbon">
        <span class="sr-promo-badge">${escapeHtml(club.badge)}</span>
        <span class="sr-promo-ticket">#${escapeHtml(club.rank)}</span>
      </div>
      <div class="sr-promo-body">
        ${renderClubEmblem(club, 'lg')}
        <h3>${escapeHtml(club.teamName)}</h3>
        <div class="sr-promo-route">
          <span>${escapeHtml(club.fromLabel)}</span>
          ${icon('arrowRight', { size: 13 })}
          <strong>${escapeHtml(club.toLabel)}</strong>
        </div>
      </div>
      <div class="sr-promo-stats">
        <div><small>Punkte</small><strong>${escapeHtml(club.points)}</strong></div>
        <div><small>Bilanz</small><strong>${escapeHtml(club.wins)}S-${escapeHtml(club.draws)}U-${escapeHtml(club.losses)}N</strong></div>
        <div><small>Tordiff.</small><strong>${escapeHtml(formatGd(club.goalDifference))}</strong></div>
      </div>
    </article>
  `).join('');

  const relegated = accentMode === 'tier1'
    ? (section?.relegatedFromTier1 ?? [])
    : (section?.relegatedDown ?? []);

  return `
    <div class="sr-stage-content sr-promo-stage is-${accentMode}" data-testid="${escapeHtml(stageTestId)}">
      <div class="sr-stage-kicker is-gold">${escapeHtml(kickerText)}</div>
      <h2 class="sr-stage-title">${escapeHtml(section?.title || 'Aufsteiger')}</h2>
      <p class="sr-stage-subtitle">${escapeHtml(section?.subtitle || '')}</p>
      <div class="sr-promo-podium-grid">
        ${cardsHtml || '<div class="sr-empty-card">Noch keine Aufsteiger ermittelt.</div>'}
      </div>
      ${relegated.length ? `
        <div class="sr-relegated-strip">
          <span class="sr-relegated-label">Absteiger dieser Saison:</span>
          ${relegated.map((r) => `<span class="sr-relegated-chip">${escapeHtml(r.teamName)} (#${escapeHtml(r.rank)})</span>`).join('')}
        </div>
      ` : ''}
    </div>
  `;
}

function renderPlayerSpotCard(player, { badgeLabel, mainStatValue, mainStatLabel, subStats = [], accent = 'gold' }) {
  if (!player) {
    return `<div class="sr-empty-card">Keine Leistungsdaten für diese Kategorie vorhanden.</div>`;
  }
  const holoClass = player.isHolo90 ? 'is-holo-90' : '';
  return `
    <article class="sr-award-player-card is-${accent} ${holoClass}" ${player.isHolo90 ? 'data-holo-card="1"' : ''}>
      ${player.isHolo90 ? '<span class="sr-holo-sheen" aria-hidden="true"></span>' : ''}
      <div class="sr-award-card-head">
        <span class="sr-award-badge">${escapeHtml(badgeLabel)}</span>
        ${player.isHolo90 ? `<span class="sr-holo-pill">${icon('sparkle', { size: 11 })} 90+ HOLO ICON</span>` : `<span class="sr-ovr-pill">OVR ${escapeHtml(player.rating)}</span>`}
      </div>
      <div class="sr-award-card-hero">
        <div class="sr-portrait-halo ${holoClass}">
          ${renderPlayerPortrait(player, { size: 112, className: 'sr-gala-portrait', alt: player.playerName })}
        </div>
        <div class="sr-award-hero-meta">
          <span class="sr-pos-tag">${escapeHtml(player.position)}</span>
          <h3>${escapeHtml(player.playerName)}</h3>
          <p>${escapeHtml(player.teamName)}</p>
          <div class="sr-big-metric">
            <strong>${escapeHtml(mainStatValue)}</strong>
            <span>${escapeHtml(mainStatLabel)}</span>
          </div>
        </div>
      </div>
      <div class="sr-award-substats">
        ${subStats.map((st) => `
          <div>
            <small>${escapeHtml(st.label)}</small>
            <strong>${escapeHtml(st.value)}</strong>
          </div>
        `).join('')}
      </div>
    </article>
  `;
}

function renderStageAssistsCleanSheets(data) {
  const topAssister = data.assistsCleanSheets?.topAssister;
  const goldenGlove = data.assistsCleanSheets?.goldenGlove;
  const topAssisters = data.assistsCleanSheets?.topAssisters ?? [];
  const topCleanSheets = data.assistsCleanSheets?.topCleanSheets ?? [];

  return `
    <div class="sr-stage-content sr-dual-award-stage" data-testid="recap-stage-assists-cleansheets">
      <div class="sr-stage-kicker is-gold">SPIELMACHER &amp; RÜCKHALT · SAISON ${escapeHtml(data.season)}</div>
      <h2 class="sr-stage-title">Beste Vorlagengeber &amp; Goldener Handschuh</h2>
      <div class="sr-dual-grid">
        <div class="sr-dual-col">
          ${renderPlayerSpotCard(topAssister, {
            badgeLabel: 'BESTER VORLAGENGEBER',
            mainStatValue: topAssister?.assists ?? 0,
            mainStatLabel: 'Vorlagen',
            accent: 'volt',
            subStats: [
              { label: 'Spiele', value: topAssister?.matches ?? 0 },
              { label: 'Tore', value: topAssister?.goals ?? 0 },
              { label: 'Ø Note', value: formatRatingAvg(topAssister?.averageRating) },
            ],
          })}
          <div class="sr-mini-leaderboard">
            ${topAssisters.slice(0, 3).map((p, i) => `
              <div class="sr-mini-row">
                <span class="sr-mini-rank">#${i + 1}</span>
                <strong>${escapeHtml(p.playerName)}</strong>
                <small>${escapeHtml(p.teamName)}</small>
                <b>${escapeHtml(p.assists)} A</b>
              </div>
            `).join('')}
          </div>
        </div>
        <div class="sr-dual-col">
          ${renderPlayerSpotCard(goldenGlove, {
            badgeLabel: 'GOLDENER HANDSCHUH',
            mainStatValue: goldenGlove?.cleanSheets ?? 0,
            mainStatLabel: 'Zu-Null-Spiele',
            accent: 'gold',
            subStats: [
              { label: 'Einsätze', value: goldenGlove?.matches ?? 0 },
              { label: 'Zu-Null-Quote', value: `${goldenGlove?.cleanSheetRate ?? 0}%` },
              { label: 'Ø Gegentore', value: goldenGlove?.goalsConcededPerMatch ?? 0 },
            ],
          })}
          <div class="sr-mini-leaderboard">
            ${topCleanSheets.slice(0, 3).map((p, i) => `
              <div class="sr-mini-row">
                <span class="sr-mini-rank">#${i + 1}</span>
                <strong>${escapeHtml(p.playerName)}</strong>
                <small>${escapeHtml(p.teamName)}</small>
                <b>${escapeHtml(p.cleanSheets)} CS</b>
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderStageMostImprovedTeam(data) {
  const winner = data.mostImprovedTeam?.winner;
  const candidates = data.mostImprovedTeam?.candidates ?? [];
  const deltaText = winner
    ? (winner.rankDelta >= 0 ? `+${winner.rankDelta} Plätze` : `${winner.rankDelta} Plätze`)
    : '—';

  return `
    <div class="sr-stage-content sr-team-award-stage" data-testid="recap-stage-most-improved-team">
      <div class="sr-stage-kicker is-gold">ÜBERRASCHUNGSTEAM DER SAISON</div>
      <h2 class="sr-stage-title">Most Improved Team</h2>
      ${winner ? `
        <article class="sr-improved-team-hero" style="--sr-club-accent:${escapeHtml(winner.accentColor || '#ffd700')}">
          <div class="sr-improved-team-top">
            ${renderClubEmblem(winner, 'xl')}
            <div class="sr-improved-team-copy">
              <span class="sr-award-badge">GRÖSSTER ERWARTUNGS-SPRUNG</span>
              <h3>${escapeHtml(winner.teamName)}</h3>
              <p>
                Kader-Ø ${escapeHtml(winner.rosterOvr)} OVR · Prognose Platz <strong>#${escapeHtml(winner.expectedRank)}</strong>
                -> Abschluss Platz <strong>#${escapeHtml(winner.actualRank)}</strong>
              </p>
            </div>
            <div class="sr-delta-callout">
              <strong>${escapeHtml(deltaText)}</strong>
              <small>gegenüber Kader-Erwartung</small>
            </div>
          </div>
          <div class="sr-improved-team-metrics">
            <div><small>Saisonpunkte</small><strong>${escapeHtml(winner.points)}</strong></div>
            <div><small>Über Erwartung</small><strong>${winner.pointsOverExpected >= 0 ? '+' : ''}${escapeHtml(winner.pointsOverExpected)} Pkt</strong></div>
            <div><small>Bilanz</small><strong>${escapeHtml(winner.wins)}S · ${escapeHtml(winner.draws)}U · ${escapeHtml(winner.losses)}N</strong></div>
            <div><small>Tordifferenz</small><strong>${escapeHtml(formatGd(winner.goalDifference))}</strong></div>
          </div>
        </article>
        <div class="sr-runnerup-strip">
          ${candidates.slice(1).map((c, idx) => `
            <div class="sr-runnerup-pill">
              <b>#${idx + 2}</b>
              <span>${escapeHtml(c.teamName)}</span>
              <small>Erwartet #${escapeHtml(c.expectedRank)} -> #${escapeHtml(c.actualRank)} (${c.rankDelta >= 0 ? '+' : ''}${escapeHtml(c.rankDelta)})</small>
            </div>
          `).join('')}
        </div>
      ` : '<div class="sr-empty-card">Keine Team-Daten verfügbar.</div>'}
    </div>
  `;
}

function renderStageMostImprovedPlayer(data) {
  const winner = data.mostImprovedPlayer?.winner;
  const candidates = data.mostImprovedPlayer?.candidates ?? [];

  return `
    <div class="sr-stage-content sr-breakout-stage" data-testid="recap-stage-most-improved-player">
      <div class="sr-stage-kicker is-gold">DURCHBRUCH DER SAISON</div>
      <h2 class="sr-stage-title">Most Improved Player</h2>
      ${winner ? `
        <article class="sr-spotlight-feature ${winner.isHolo90 ? 'is-holo-90' : ''}" ${winner.isHolo90 ? 'data-holo-card="1"' : ''}>
          ${winner.isHolo90 ? '<span class="sr-holo-sheen" aria-hidden="true"></span>' : ''}
          <div class="sr-spotlight-portrait-col">
            <div class="sr-portrait-halo is-xl ${winner.isHolo90 ? 'is-holo-90' : ''}">
              ${renderPlayerPortrait(winner, { size: 158, className: 'sr-gala-portrait', alt: winner.playerName })}
            </div>
            <div class="sr-ovr-evolution-pill">
              <span>OVR ${escapeHtml(winner.previousRating)}</span>
              ${icon('arrowRight', { size: 14 })}
              <strong>${escapeHtml(winner.currentRating)} (+${escapeHtml(winner.ratingDelta)})</strong>
            </div>
          </div>
          <div class="sr-spotlight-info-col">
            <div class="sr-spotlight-tags">
              <span class="sr-pos-tag">${escapeHtml(winner.position)}</span>
              <span class="sr-age-tag">${escapeHtml(winner.age)} Jahre</span>
              ${winner.isHolo90 ? `<span class="sr-holo-pill">${icon('sparkle', { size: 11 })} 90+ HOLO ICON</span>` : ''}
            </div>
            <h3>${escapeHtml(winner.playerName)}</h3>
            <p class="sr-spotlight-club">${escapeHtml(winner.teamName)}</p>
            <div class="sr-spotlight-stats-grid">
              <div><small>Entwicklung</small><strong class="is-volt">+${escapeHtml(winner.ratingDelta)} OVR</strong></div>
              <div><small>Tore</small><strong>${escapeHtml(winner.goals)}</strong></div>
              <div><small>Vorlagen</small><strong>${escapeHtml(winner.assists)}</strong></div>
              <div><small>Ø Note</small><strong>${escapeHtml(formatRatingAvg(winner.averageRating))}</strong></div>
              <div><small>Spiele</small><strong>${escapeHtml(winner.matches)}</strong></div>
              <div><small>MOTM</small><strong>${escapeHtml(winner.motmCount)}</strong></div>
            </div>
          </div>
        </article>
        <div class="sr-runnerup-strip">
          ${candidates.slice(1).map((p, idx) => `
            <div class="sr-runnerup-pill">
              <b>#${idx + 2}</b>
              <span>${escapeHtml(p.playerName)} (${escapeHtml(p.teamName)})</span>
              <small>+${escapeHtml(p.ratingDelta)} OVR · ${escapeHtml(p.goals)}T / ${escapeHtml(p.assists)}V</small>
            </div>
          `).join('')}
        </div>
      ` : '<div class="sr-empty-card">Kein Spieler-Durchbruch verfügbar.</div>'}
    </div>
  `;
}

function renderStageTopScorer(data) {
  const winner = data.topScorer?.winner;
  const leaderboard = data.topScorer?.leaderboard ?? [];

  return `
    <div class="sr-stage-content sr-golden-boot-stage" data-testid="recap-stage-top-scorer">
      <div class="sr-stage-kicker is-gold">GOLDENER SCHUH · GOLDEN BOOT</div>
      <h2 class="sr-stage-title">Torschützenkönig</h2>
      ${winner ? `
        <article class="sr-spotlight-feature is-golden-boot ${winner.isHolo90 ? 'is-holo-90' : ''}" ${winner.isHolo90 ? 'data-holo-card="1"' : ''}>
          ${winner.isHolo90 ? '<span class="sr-holo-sheen" aria-hidden="true"></span>' : ''}
          <div class="sr-spotlight-portrait-col">
            <div class="sr-portrait-halo is-xl ${winner.isHolo90 ? 'is-holo-90' : ''}">
              ${renderPlayerPortrait(winner, { size: 158, className: 'sr-gala-portrait', alt: winner.playerName })}
            </div>
            <div class="sr-golden-boot-counter">
              <strong>${escapeHtml(winner.goals)}</strong>
              <span>SAISONTORE</span>
            </div>
          </div>
          <div class="sr-spotlight-info-col">
            <div class="sr-spotlight-tags">
              <span class="sr-award-badge">GOLDEN BOOT ${escapeHtml(data.season)}</span>
              <span class="sr-pos-tag">${escapeHtml(winner.position)}</span>
              ${winner.isHolo90 ? `<span class="sr-holo-pill">${icon('sparkle', { size: 11 })} 90+ HOLO ICON</span>` : `<span class="sr-ovr-pill">OVR ${escapeHtml(winner.rating)}</span>`}
            </div>
            <h3>${escapeHtml(winner.playerName)}</h3>
            <p class="sr-spotlight-club">${escapeHtml(winner.teamName)}</p>
            <div class="sr-spotlight-stats-grid">
              <div><small>Tore</small><strong class="is-gold">${escapeHtml(winner.goals)}</strong></div>
              <div><small>Spiele</small><strong>${escapeHtml(winner.matches)}</strong></div>
              <div><small>Tore / Spiel</small><strong>${escapeHtml(winner.goalsPerMatch)}</strong></div>
              <div><small>Expected Goals (xG)</small><strong>${escapeHtml(winner.xG)}</strong></div>
              <div><small>Vorlagen</small><strong>${escapeHtml(winner.assists)}</strong></div>
              <div><small>Ø Note</small><strong>${escapeHtml(formatRatingAvg(winner.averageRating))}</strong></div>
            </div>
          </div>
        </article>
        <div class="sr-mini-leaderboard is-wide">
          ${leaderboard.slice(0, 5).map((p, idx) => `
            <div class="sr-mini-row ${idx === 0 ? 'is-first' : ''}">
              <span class="sr-mini-rank">#${idx + 1}</span>
              <strong>${escapeHtml(p.playerName)}</strong>
              <small>${escapeHtml(p.teamName)}</small>
              <b>${escapeHtml(p.goals)} Tore · ${escapeHtml(p.xG)} xG</b>
            </div>
          `).join('')}
        </div>
      ` : '<div class="sr-empty-card">Keine Torschützen verfügbar.</div>'}
    </div>
  `;
}

function renderStageChampions(data) {
  const sl = data.champions?.superLeagueChampion;
  const ko = data.champions?.knockoutChampion;
  const isDouble = Boolean(data.champions?.isDoubleWinner);
  const top4 = data.champions?.standingsTop4 ?? [];

  return `
    <div class="sr-stage-content sr-champions-stage" data-testid="recap-stage-champions">
      <div class="sr-stage-kicker is-gold">DIE GROSSEN TITELTRÄGER · SAISON ${escapeHtml(data.season)}</div>
      <h2 class="sr-stage-title">Champions der Saison</h2>
      ${isDouble ? `
        <div class="sr-double-banner">
          ${icon('sparkle', { size: 15 })}
          <span>HISTORISCHES DOUBLE FÜR ${escapeHtml(sl?.teamName || '')} — MEISTERSCHAFT &amp; K.-O.-POKAL!</span>
        </div>
      ` : ''}
      <div class="sr-champions-grid">
        <article class="sr-champion-card is-league" style="--sr-club-accent:${escapeHtml(sl?.accentColor || '#ffd700')}">
          <div class="sr-champion-crown">${icon('knockout', { size: 22 })} <span>SUPER LEAGUE MEISTER</span></div>
          ${sl ? `
            ${renderClubEmblem(sl, 'xl')}
            <h3>${escapeHtml(sl.teamName)}</h3>
            <p class="sr-champion-manager">${escapeHtml(sl.managerName || 'Meistertrainer')}</p>
            <div class="sr-champion-stats">
              <div><small>Punkte</small><strong>${escapeHtml(sl.points)}</strong></div>
              <div><small>Siege</small><strong>${escapeHtml(sl.wins)}</strong></div>
              <div><small>Tore</small><strong>${escapeHtml(sl.goalsFor)}:${escapeHtml(sl.goalsAgainst)}</strong></div>
              <div><small>Tordiff.</small><strong>${escapeHtml(formatGd(sl.goalDifference))}</strong></div>
            </div>
          ` : '<p>Meister wird ermittelt.</p>'}
        </article>
        <article class="sr-champion-card is-knockout" style="--sr-club-accent:${escapeHtml(ko?.accentColor || '#e8ff00')}">
          <div class="sr-champion-crown">${icon('star', { size: 22 })} <span>K.-O.-PHASE CHAMPION</span></div>
          ${ko ? `
            ${renderClubEmblem(ko, 'xl')}
            <h3>${escapeHtml(ko.teamName)}</h3>
            <p class="sr-champion-manager">
              ${ko.isProjected
                ? 'Top-Favorit (K.-o.-Phase noch offen)'
                : (ko.runnerUpTeamName ? `Finalsieg gegen ${escapeHtml(ko.runnerUpTeamName)}` : 'Offizieller K.-o.-Sieger')}
            </p>
            <div class="sr-champion-stats">
              <div><small>Status</small><strong>${ko.isProjected ? 'Setzliste #1' : 'Pokalsieger'}</strong></div>
              <div><small>Saison</small><strong>${escapeHtml(data.season)}</strong></div>
            </div>
          ` : '<p>K.-o.-Sieger wird ermittelt.</p>'}
        </article>
      </div>
      ${top4.length ? `
        <div class="sr-top4-strip">
          ${top4.map((row) => `
            <span class="sr-top4-pill">
              <b>#${escapeHtml(row.rank)}</b>
              <span>${escapeHtml(row.teamName)}</span>
              <small>${escapeHtml(row.points)} Pkt</small>
            </span>
          `).join('')}
        </div>
      ` : ''}
    </div>
  `;
}

function renderStageBallonDor(data, gateStatus, activeManagerTeamId) {
  const winner = data.ballonDor?.winner;
  const finalists = data.ballonDor?.finalists ?? [];
  const nextGate = gateStatus.nextSeason;
  const isHumanManager = Boolean(activeManagerTeamId && gateStatus.humanTeamIds.includes(activeManagerTeamId));
  const nextPct = nextGate.totalRequired > 0
    ? Math.round((nextGate.readyCount / nextGate.totalRequired) * 100)
    : 0;

  return `
    <div class="sr-stage-content sr-ballon-dor-stage" data-testid="recap-stage-ballon-dor">
      <div class="sr-stage-kicker is-gold">GRAND FINALE · WELTFUSSBALLER DER SAISON ${escapeHtml(data.season)}</div>
      <h2 class="sr-ballon-title">BALLON D&apos;OR</h2>

      <div class="sr-ballon-layout">
        <div class="sr-ballon-trophy-col">
          <div
            id="ballon-dor-3d-stage"
            class="sr-ballon-3d-stage"
            data-ballon-dor-3d="1"
            data-testid="ballon-dor-3d-stage"
            role="application"
            tabindex="0"
            aria-label="Interaktiver 3D Gold Ballon d'Or Pokal — Ziehen zum Drehen"
          ></div>
          <div class="sr-ballon-3d-hint">
            ${icon('flip', { size: 13 })}
            <span>3D GOLD BALLON D&apos;OR · ZIEHEN ZUM DREHEN</span>
          </div>
        </div>

        <div class="sr-ballon-winner-col">
          ${winner ? `
            <article class="sr-ballon-winner-card ${winner.isHolo90 ? 'is-holo-90' : ''}" ${winner.isHolo90 ? 'data-holo-card="1"' : ''}>
              ${winner.isHolo90 ? '<span class="sr-holo-sheen" aria-hidden="true"></span>' : ''}
              <div class="sr-ballon-winner-top">
                <div class="sr-portrait-halo is-ballon ${winner.isHolo90 ? 'is-holo-90' : ''}">
                  ${renderPlayerPortrait(winner, { size: 144, className: 'sr-gala-portrait', alt: winner.playerName })}
                </div>
                <div class="sr-ballon-winner-identity">
                  <div class="sr-spotlight-tags">
                    <span class="sr-award-badge is-gold-solid">BALLON D&apos;OR GEWINNER</span>
                    ${winner.isHolo90 ? `<span class="sr-holo-pill">${icon('sparkle', { size: 11 })} 90+ HOLO ICON</span>` : `<span class="sr-ovr-pill">OVR ${escapeHtml(winner.rating)}</span>`}
                  </div>
                  <h3>${escapeHtml(winner.playerName)}</h3>
                  <p class="sr-spotlight-club">
                    ${escapeHtml(winner.teamName)} · ${escapeHtml(winner.position)} · OVR ${escapeHtml(winner.rating)}
                  </p>
                  <div class="sr-vote-bar">
                    <span>Jury-Stimmenanteil</span>
                    <strong>${escapeHtml(winner.voteSharePct ?? 52)}%</strong>
                  </div>
                </div>
              </div>

              <div class="sr-spotlight-stats-grid">
                <div><small>Tore</small><strong class="is-gold">${escapeHtml(winner.goals)}</strong></div>
                <div><small>Vorlagen</small><strong>${escapeHtml(winner.assists)}</strong></div>
                <div><small>Ø Note</small><strong class="is-volt">${escapeHtml(formatRatingAvg(winner.averageRating))}</strong></div>
                <div><small>Spiele</small><strong>${escapeHtml(winner.matches)}</strong></div>
                <div><small>MOTM</small><strong>${escapeHtml(winner.motmCount)}</strong></div>
                <div><small>Saison-Score</small><strong>${escapeHtml(Math.round(winner.ballonDorScore || 0))}</strong></div>
              </div>

              ${winner.trophiesWonThisSeason?.length ? `
                <div class="sr-ballon-honors">
                  ${winner.trophiesWonThisSeason.map((h) => `<span class="sr-honor-chip">${icon('knockout', { size: 12 })} ${escapeHtml(h)}</span>`).join('')}
                </div>
              ` : ''}
            </article>

            <div class="sr-ballon-podium">
              ${finalists.map((f) => `
                <div class="sr-podium-row is-rank-${f.podiumRank}">
                  <span class="sr-podium-num">#${escapeHtml(f.podiumRank)}</span>
                  <strong>${escapeHtml(f.playerName)}</strong>
                  <small>${escapeHtml(f.teamName)}</small>
                  <b>${escapeHtml(f.voteSharePct)}%</b>
                </div>
              `).join('')}
            </div>
          ` : '<div class="sr-empty-card">Kein Ballon d&apos;Or Gewinner ermittelt.</div>'}
        </div>
      </div>

      <div class="sr-next-season-dock" data-testid="season-recap-next-season-dock">
        <div class="sr-next-dock-copy">
          <div class="sr-next-dock-head">
            <span class="sr-gate-kicker">${icon('play', { size: 12 })} SAISONWECHSEL · ${escapeHtml(data.nextSeason)}</span>
            <strong>${nextGate.readyCount} / ${nextGate.totalRequired} Manager bereit</strong>
          </div>
          <div class="sr-gate-progress-track" aria-hidden="true">
            <div class="sr-gate-progress-fill" style="width:${nextPct}%"></div>
          </div>
          <div class="sr-ready-pills-row">
            ${renderReadyPills(gateStatus.managers, 'next-season')}
          </div>
        </div>
        <div class="sr-next-dock-action">
          ${isHumanManager ? `
            <button
              type="button"
              class="sr-gala-btn is-gold-lg ${nextGate.myReady ? 'is-ready-active' : ''}"
              data-action="toggle-season-recap-ready"
              data-stage="next-season"
              data-testid="season-recap-next-ready-btn"
            >
              ${icon(nextGate.myReady ? 'check' : 'arrowRight', { size: 16 })}
              <span>${nextGate.myReady ? `Bereit für Saison ${escapeHtml(data.nextSeason)} (Aktiv)` : 'Bereit für nächste Saison'}</span>
            </button>
          ` : `
            <span class="sr-gate-observer-note">Warte auf menschliche Manager (${nextGate.readyCount}/${nextGate.totalRequired})</span>
          `}
        </div>
      </div>
    </div>
  `;
}

/**
 * Renders the full-screen 9-stage interactive Season Recap Awards Ceremony overlay.
 */
export function renderSeasonRecapOverlay(
  league,
  players = [],
  { activeManagerTeamId = '', stepIndex = 0, recapData = null } = {},
) {
  if (!league) return '';
  const data = recapData || league?.activeSeasonRecap?.data || buildSeasonRecapData(league, players);
  const clampedStep = Math.max(0, Math.min(SEASON_RECAP_STAGES.length - 1, Math.round(Number(stepIndex) || 0)));
  const stage = SEASON_RECAP_STAGES[clampedStep];
  const gateStatus = getSeasonRecapGateStatus(league, activeManagerTeamId);

  let stageHtml = '';
  switch (stage.id) {
    case 'welcome':
      stageHtml = renderStageWelcome(data);
      break;
    case 'promoted-tier2':
      stageHtml = renderStagePromoted(data.promotedTier2, 'recap-stage-promoted-tier2', 'AUFSTIEG · TIER 3 IN TIER 2', 'tier2');
      break;
    case 'promoted-tier1':
      stageHtml = renderStagePromoted(data.promotedTier1, 'recap-stage-promoted-tier1', 'AUFSTIEG · TIER 2 IN DIE SUPER LEAGUE', 'tier1');
      break;
    case 'assists-cleansheets':
      stageHtml = renderStageAssistsCleanSheets(data);
      break;
    case 'most-improved-team':
      stageHtml = renderStageMostImprovedTeam(data);
      break;
    case 'most-improved-player':
      stageHtml = renderStageMostImprovedPlayer(data);
      break;
    case 'top-scorer':
      stageHtml = renderStageTopScorer(data);
      break;
    case 'champions':
      stageHtml = renderStageChampions(data);
      break;
    case 'ballon-dor':
    default:
      stageHtml = renderStageBallonDor(data, gateStatus, activeManagerTeamId);
      break;
  }

  const dotsHtml = SEASON_RECAP_STAGES.map((st, idx) => `
    <button
      type="button"
      class="sr-step-dot ${idx === clampedStep ? 'is-active' : idx < clampedStep ? 'is-visited' : ''}"
      data-action="season-recap-goto"
      data-step="${idx}"
      title="${idx + 1}. ${escapeHtml(st.title)}"
      aria-label="Schritt ${idx + 1}: ${escapeHtml(st.title)}"
      aria-current="${idx === clampedStep ? 'step' : 'false'}"
    >
      <span class="sr-step-dot-pip"></span>
      <span class="sr-step-dot-label">${escapeHtml(st.shortLabel)}</span>
    </button>
  `).join('');

  const isFirst = clampedStep === 0;
  const isLast = clampedStep === SEASON_RECAP_STAGES.length - 1;

  return `
    <div
      class="sr-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Season Recap Gala ${escapeHtml(data.season)}"
      data-testid="season-recap-overlay"
      data-step-index="${clampedStep}"
      data-stage-id="${escapeHtml(stage.id)}"
    >
      <div class="sr-backdrop-fx" aria-hidden="true">
        <div class="sr-gold-spotlight is-left"></div>
        <div class="sr-gold-spotlight is-right"></div>
        <div class="sr-gold-spotlight is-center"></div>
        <div class="sr-gala-grid"></div>
      </div>

      <div class="sr-modal-shell">
        <header class="sr-header">
          <div class="sr-brand">
            <span class="sr-brand-seal">${icon('knockout', { size: 15 })}</span>
            <div>
              <strong>SUPER LEAGUE GALA</strong>
              <small>SAISON ${escapeHtml(data.season)} · KAPITEL ${clampedStep + 1} / ${SEASON_RECAP_STAGES.length}</small>
            </div>
          </div>

          <nav class="sr-progress-dots" aria-label="Season Recap Stationen">
            ${dotsHtml}
          </nav>

          <button
            type="button"
            class="sr-close-btn"
            data-action="close-season-recap"
            title="Gala minimieren"
            aria-label="Season Recap minimieren"
          >
            ${icon('close', { size: 16 })}
          </button>
        </header>

        <main class="sr-stage-viewport is-stage-${escapeHtml(stage.id)}">
          ${stageHtml}
        </main>

        <footer class="sr-footer">
          <button
            type="button"
            class="sr-nav-btn is-prev"
            data-action="season-recap-prev"
            data-testid="season-recap-prev-btn"
            ${isFirst ? 'disabled' : ''}
          >
            ${icon('arrowLeft', { size: 15 })}
            <span>Zurück</span>
          </button>

          <div class="sr-footer-caption">
            <span>${clampedStep + 1} / ${SEASON_RECAP_STAGES.length}</span>
            <strong>${escapeHtml(stage.title)}</strong>
          </div>

          ${isLast ? `
            <span class="sr-footer-finale-tag">
              ${icon('sparkle', { size: 14 })}
              <span>GRAND FINALE</span>
            </span>
          ` : `
            <button
              type="button"
              class="sr-nav-btn is-next"
              data-action="season-recap-next"
              data-testid="season-recap-next-btn"
            >
              <span>Weiter</span>
              ${icon('arrowRight', { size: 15 })}
            </button>
          `}
        </footer>
      </div>
    </div>
  `;
}
