import { isTransferWindowOpen, rankTeamsFromResults } from './transfer-core.mjs';
import { getTopScorers, getTopAssisters } from './calendar-core.mjs';
import { getNextSeasonLabel, isSeasonReadyForRollover } from './season-progression-core.mjs';
import { canAdminSimulate, getHumanManagerTeams } from './sim-consent-core.mjs';
import { isTodaysHumanFixture } from './matchday-core.mjs';
import { findNextHumanVsHumanMatchday } from './multiplayer-sync-core.mjs';
import { formatGermanDate } from './time-sim-core.mjs';
import { renderClubCrest } from './club-crests.mjs';
import { icon } from './icons.mjs';

const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

function dateOnly(value) { return String(value ?? '').slice(0, 10); }

export function renderHallOfFamePanel(league) {
  const history = Array.isArray(league?.seasonHistory) ? [...league.seasonHistory].reverse() : [];
  const currentSeason = league?.season || '2026/27';
  const standings = rankTeamsFromResults(league?.teams ?? [], league?.matchHistory ?? []);
  const currentLeader = standings[0] || null;
  const currentTopScorer = getTopScorers(league, 1)[0] || null;

  const cardsHtml = history.length
    ? history.map((entry) => {
      const leagueChamp = entry.leagueChampion;
      const koChamp = entry.knockoutChampion;
      const scorer = entry.topScorer;
      const assister = entry.topAssister;
      const top4 = Array.isArray(entry.standingsTop4) ? entry.standingsTop4 : [];

      return `
        <article class="hall-of-fame-card" data-season="${escapeHtml(entry.season)}">
          <header class="hof-card-head">
            <span class="hof-season-pill">${icon('knockout', { size: 13 })} SAISON ${escapeHtml(entry.season)}</span>
            <small class="hof-completed-at">Abgeschlossen</small>
          </header>
          <div class="hof-honors-grid">
            <div class="hof-honor-box is-champion">
              <small>LIGA-MEISTER</small>
              <strong>${escapeHtml(leagueChamp?.teamName || '—')}</strong>
              <span>${leagueChamp ? `${leagueChamp.points} Pkt · TD ${leagueChamp.goalDifference >= 0 ? `+${leagueChamp.goalDifference}` : leagueChamp.goalDifference}` : '—'}</span>
            </div>
            <div class="hof-honor-box is-ko">
              <small>K.-O.-CHAMPION</small>
              <strong>${escapeHtml(koChamp?.teamName || leagueChamp?.teamName || '—')}</strong>
              <span>${koChamp?.runnerUpTeamName ? `Finale vs ${escapeHtml(koChamp.runnerUpTeamName)}` : 'Super League Krone'}</span>
            </div>
            <div class="hof-honor-box is-boot">
              <small>GOLDEN BOOT · TORJÄGER</small>
              <strong>${escapeHtml(scorer?.playerName || '—')}</strong>
              <span>${scorer ? `${scorer.goals} Tore${scorer.teamName ? ` · ${escapeHtml(scorer.teamName)}` : ''}` : '—'}</span>
            </div>
            <div class="hof-honor-box is-playmaker">
              <small>TOP-VORLAGENGEBER</small>
              <strong>${escapeHtml(assister?.playerName || '—')}</strong>
              <span>${assister ? `${assister.assists} Vorlagen${assister.teamName ? ` · ${escapeHtml(assister.teamName)}` : ''}` : '—'}</span>
            </div>
          </div>
          ${top4.length ? `
            <div class="hof-top4-strip">
              ${top4.map((row) => `<span class="hof-top4-chip">#${row.rank} ${escapeHtml(row.teamName)} (${row.points})</span>`).join('')}
            </div>
          ` : ''}
        </article>
      `;
    }).join('')
    : `
      <div class="hof-empty-preview">
        <div class="hof-empty-copy">
          <strong>Saison ${escapeHtml(currentSeason)}</strong>
          <p>Nach Spieltag 58 werden Meister, K.-o.-Sieger und Torjäger hier archiviert.</p>
        </div>
        <div class="hof-live-snapshot">
          <span>Spitzenreiter: <strong>${escapeHtml(currentLeader?.teamName || '—')}</strong> (${currentLeader?.points ?? 0} Pkt)</span>
          <span>Golden Boot: <strong>${escapeHtml(currentTopScorer?.playerName || 'Offen')}</strong>${currentTopScorer ? ` (${currentTopScorer.goals} Tore)` : ''}</span>
        </div>
      </div>
    `;

  return `
    <section class="panel hall-of-fame-panel sl-sea-surface" data-testid="hall-of-fame-panel" aria-label="Hall of Fame und Saison-Historie">
      <div class="panel-header sl-sea-section-head">
        <div>
          <h2>Hall of Fame</h2>
          <span class="sl-sea-section-sub">Archivierte Saisons &amp; Titelträger</span>
        </div>
        <span class="sl-sea-metric-chip"><strong>${history.length}</strong> ${history.length === 1 ? 'Saison' : 'Saisons'}</span>
      </div>
      <div class="calendar-panel-body hall-of-fame-list">
        ${cardsHtml}
      </div>
    </section>
  `;
}

export function renderStandingsTable(league, { compact = false, subTab = 'table' } = {}) {
  const standings = rankTeamsFromResults(league?.teams ?? [], league?.matchHistory ?? []);
  const seasonLabel = league?.season || '2026/27';

  if (subTab === 'scorers') {
    const topScorers = getTopScorers(league, 25);
    const teamsMap = new Map((league?.teams ?? []).map((t) => [t.id, t.name]));

    const scorerRows = topScorers.length ? topScorers.map((p, idx) => `
      <tr class="standings-row">
        <td class="col-rank"><strong>${idx + 1}</strong></td>
        <td class="col-team">
          <button type="button" class="table-player-link" data-action="open-pes-player" data-player-id="${escapeHtml(p.playerId)}" title="${escapeHtml(p.playerName)} Profil ansehen">
            <strong>${escapeHtml(p.playerName)}</strong>
          </button>
        </td>
        <td>
          <button type="button" class="table-team-link" data-action="open-club-page" data-team-id="${escapeHtml(p.teamId)}" title="${escapeHtml(teamsMap.get(p.teamId) || 'Verein')} Vereinspage öffnen">
            ${escapeHtml(teamsMap.get(p.teamId) || 'Verein')}
          </button>
        </td>
        <td><span class="pos-badge">${escapeHtml(p.position || '—')}</span></td>
        <td>${p.matches}</td>
        <td><strong class="col-highlight">${p.goals}</strong></td>
        <td>${p.assists}</td>
        <td><strong>${p.averageRating > 0 ? p.averageRating : '—'}</strong></td>
      </tr>
    `).join('') : '<tr><td colspan="8" class="empty-state-sm">Noch keine Ligatore in dieser Saison erzielt. Simuliere Spieltage, um Tore zu erfassen.</td></tr>';

    return `<section class="panel standings-panel sl-sea-surface" aria-label="Torjägerliste">
      <div class="panel-header sl-sea-section-head">
        <div>
          <h2>Offizielle Torjägerliste &amp; Scorer</h2>
          <span class="sl-sea-section-sub">TOP 25 TORSCHÜTZEN · SAISON ${escapeHtml(seasonLabel)}</span>
        </div>
        <div class="table-subtab-switch sl-sea-seg-group" role="tablist" aria-label="Tabellen-Ansicht">
          <button type="button" class="sl-sea-seg-btn" data-action="set-table-subtab" data-subtab="table">Ligatabelle <span class="sl-sea-count-chip">${standings.length}</span></button>
          <button type="button" class="sl-sea-seg-btn is-active" data-action="set-table-subtab" data-subtab="scorers">Torjäger &amp; Scorer <span class="sl-sea-count-chip">${topScorers.length}</span></button>
        </div>
      </div>
      <div class="standings-scroll">
        <table class="player-table standings-table sl-sea-table">
          <thead>
            <tr>
              <th>Rang</th>
              <th>Spieler</th>
              <th>Verein</th>
              <th>Pos</th>
              <th title="Spiele">Sp</th>
              <th title="Tore">Tore</th>
              <th title="Vorlagen">Vorlagen</th>
              <th title="Durchschnittsnote">Ø Note</th>
            </tr>
          </thead>
          <tbody>${scorerRows}</tbody>
        </table>
      </div>
    </section>`;
  }

  const rows = (compact ? standings.slice(0, 30) : standings).map((row) => {
    const zone = row.rank <= 8
      ? 'direct-knockout'
      : row.rank <= 24
        ? 'playoff'
        : row.rank <= 27
          ? 'eliminated'
          : 'relegation';
    const zoneBadge = row.rank <= 8
      ? '<span class="qual-badge is-knockout" title="Direkte Qualifikation für das Achtelfinale (Plätze 1–8)">Achtelfinale</span>'
      : row.rank <= 24
        ? '<span class="qual-badge is-playoff" title="K.-o.-Phasen Play-offs (Plätze 9–24)">Play-offs</span>'
        : row.rank <= 27
          ? '<span class="qual-badge is-eliminated" title="Ausgeschieden nach Ligaphase (Plätze 25–27)">Ausgeschieden</span>'
          : '<span class="qual-badge is-relegation" title="Direkter Abstieg in Tier 2 (Plätze 28–30)">Abstieg (Tier 2)</span>';
    const diff = row.goalsFor - row.goalsAgainst;
    const formBadges = (row.form ?? []).map((result) => `<span class="form-pill is-${result.toLowerCase()}" aria-label="${result}">${result}</span>`).join('') || '<span class="draft-sub">—</span>';
    return `<tr class="standings-row is-${zone}" data-team-id="${escapeHtml(row.teamId)}" data-qualification="${zone}">
      <td class="col-rank"><strong>${row.rank}</strong></td>
      <td class="col-team">
        <button type="button" class="table-team-link" data-action="open-club-page" data-team-id="${escapeHtml(row.teamId)}" title="${escapeHtml(row.teamName)} Vereinspage öffnen">
          <strong>${escapeHtml(row.teamName)}</strong>
        </button>
        ${zoneBadge}
      </td>
      <td>${row.played}</td>
      <td>${row.wins}</td>
      <td>${row.draws}</td>
      <td>${row.losses}</td>
      <td>${row.goalsFor}</td>
      <td>${row.goalsAgainst}</td>
      <td>${diff > 0 ? `+${diff}` : diff}</td>
      <td><strong>${row.points}</strong></td>
      <td class="col-form">${formBadges}</td>
    </tr>`;
  }).join('');

  return `<section class="panel standings-panel sl-sea-surface" aria-label="Ligatabelle">
    <div class="panel-header sl-sea-section-head">
      <div>
        <h2>Ligatabelle</h2>
        <span class="sl-sea-section-sub">Saison ${escapeHtml(seasonLabel)} · ${standings.length} Teams</span>
      </div>
      <div class="table-subtab-switch sl-sea-seg-group" role="tablist" aria-label="Tabellen-Ansicht">
        <button type="button" class="sl-sea-seg-btn is-active" data-action="set-table-subtab" data-subtab="table">Ligatabelle <span class="sl-sea-count-chip">${standings.length}</span></button>
        <button type="button" class="sl-sea-seg-btn" data-action="set-table-subtab" data-subtab="scorers">Torjäger &amp; Scorer <span class="sl-sea-count-chip">25</span></button>
      </div>
    </div>
    <div class="standings-legend" aria-label="Tabellenlegende">
      <span class="legend-item is-knockout"><b>●</b> 1–8 Achtelfinale</span>
      <span class="legend-item is-playoff"><b>●</b> 9–24 Play-offs</span>
      <span class="legend-item is-eliminated"><b>○</b> 25–27 Ausgeschieden</span>
      <span class="legend-item is-relegation"><b>●</b> 28–30 Abstieg (Tier 2)</span>
    </div>
    <div class="standings-scroll">
      <table class="player-table standings-table sl-sea-table">
        <thead>
          <tr>
            <th>Platz</th>
            <th>Verein</th>
            <th title="Spiele">Sp</th>
            <th title="Siege">S</th>
            <th title="Unentschieden">U</th>
            <th title="Niederlagen">N</th>
            <th title="Tore">T</th>
            <th title="Gegentore">GT</th>
            <th title="Tordifferenz">TD</th>
            <th title="Punkte">Pkt</th>
            <th>Form (5)</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  </section>`;
}

export function renderPhoneCalendarView({ league, selectedDate, canAdvance = false, activeTab = 'month', activeManagerTeamId = '' } = {}) {
  const effectiveCanAdvance = Boolean(canAdvance && (!activeManagerTeamId || canAdminSimulate(league, activeManagerTeamId)));
  const humanTeamsCount = getHumanManagerTeams(league).length;
  const multiHumanLeague = humanTeamsCount > 1;
  const today = dateOnly(league.gameSession?.currentDate || league.currentDate);
  const activeDate = dateOnly(selectedDate || today);
  const current = new Date(`${activeDate}T00:00:00Z`);
  const monthStart = new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth(), 1));
  const offset = (monthStart.getUTCDay() + 6) % 7;
  const gridStart = new Date(monthStart);
  gridStart.setUTCDate(1 - offset);

  const eventsByDate = new Map();
  for (const fixture of league.schedule ?? []) {
    if (!eventsByDate.has(fixture.date)) eventsByDate.set(fixture.date, []);
    eventsByDate.get(fixture.date).push(fixture);
  }

  const year = current.getUTCFullYear();
  const transferDates = new Map([
    [`${year}-07-01`, 'Sommerfenster öffnet'],
    [`${year}-08-31`, 'Sommer-Deadline'],
    [`${year}-01-01`, 'Winterfenster öffnet'],
    [`${year}-01-31`, 'Winter-Deadline'],
  ]);

  const standings = rankTeamsFromResults(league.teams ?? [], league.matchHistory ?? []);
  const rankByTeam = new Map(standings.map((row) => [row.teamId, row.rank]));
  const teamsMap = new Map((league.teams ?? []).map((team) => [team.id, team]));

  const lastDate = league.schedule?.at(-1)?.date ?? today;
  const totalFixtures = league.schedule?.length || 870;
  const completed = (league.schedule ?? []).filter((fixture) => fixture.status === 'completed').length;
  const progressPercent = Math.round((completed / totalFixtures) * 100);
  const windowOpen = isTransferWindowOpen(today);
  const readyForRollover = isSeasonReadyForRollover(league);
  const nextSeasonLabel = getNextSeasonLabel(league.season || '2026/27');

  const tabsHtml = `
    <div class="ios-segmented" role="tablist" aria-label="Kalender Ansichten">
      <button type="button" class="ios-seg-btn ${activeTab === 'month' ? 'is-active' : ''}" data-action="set-phone-calendar-tab" data-tab="month">Monat &amp; Tag</button>
      <button type="button" class="ios-seg-btn ${activeTab === 'fixtures' ? 'is-active' : ''}" data-action="set-phone-calendar-tab" data-tab="fixtures">Spielplan</button>
      <button type="button" class="ios-seg-btn ${activeTab === 'standings' ? 'is-active' : ''}" data-action="set-phone-calendar-tab" data-tab="standings">Tabelle</button>
    </div>
  `;

  if (activeTab === 'standings') {
    const mobileRows = standings.map((row) => {
      const zone = row.rank <= 8
        ? 'direct-knockout'
        : row.rank <= 24
          ? 'playoff'
          : row.rank <= 27
            ? 'eliminated'
            : 'relegation';
      const diff = row.goalsFor - row.goalsAgainst;
      return `
        <tr class="ios-table-row is-${zone}">
          <td class="ios-td-rank">${row.rank}</td>
          <td class="ios-td-team">
            <button type="button" class="table-team-link" data-action="open-club-page" data-team-id="${escapeHtml(row.teamId)}">
              <strong>${escapeHtml(row.teamName)}</strong>
            </button>
            <small>${row.rank <= 8 ? 'Achtelfinale' : row.rank <= 24 ? 'Play-offs' : row.rank <= 27 ? 'Ausgeschieden' : 'Abstieg (Tier 2)'}</small>
          </td>
          <td>${row.played}</td>
          <td>${diff > 0 ? `+${diff}` : diff}</td>
          <td><strong>${row.points}</strong></td>
        </tr>
      `;
    }).join('');

    return `
      <div class="ios-app-container">
        ${tabsHtml}
        <div class="ios-card">
          <div class="ios-card-head">
            <div>
              <strong>Ligatabelle (${escapeHtml(league.season || '2026/27')})</strong>
              <small>${completed} / ${totalFixtures} Spiele (${progressPercent}%)</small>
            </div>
            <button type="button" class="ios-pill-btn" data-action="close-phone-and-knockout">K.-o.-Phase →</button>
          </div>
          <table class="ios-standings-table">
            <thead>
              <tr><th>#</th><th>Verein</th><th>Sp</th><th>TD</th><th>Pkt</th></tr>
            </thead>
            <tbody>${mobileRows}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  if (activeTab === 'fixtures') {
    const openHumanMatches = (league.schedule ?? []).filter((fixture) => {
      const home = teamsMap.get(fixture.homeId);
      const away = teamsMap.get(fixture.awayId);
      return home?.managerType === 'human' && away?.managerType === 'human' && fixture.status !== 'completed';
    }).slice(0, 8).map((fixture) => {
      const home = teamsMap.get(fixture.homeId);
      const away = teamsMap.get(fixture.awayId);
      return `
        <div class="ios-list-row is-highlight">
          <div class="ios-list-main">
            <strong>${escapeHtml(home?.name ?? '')} vs ${escapeHtml(away?.name ?? '')}</strong>
            <small>Spieltag ${fixture.round} · ${escapeHtml(fixture.date)} · Manuell</small>
          </div>
          <button type="button" class="ios-row-action" data-action="select-calendar-date" data-date="${escapeHtml(fixture.date)}">Öffnen</button>
        </div>
      `;
    }).join('');

    const upcoming = (league.schedule ?? []).filter((fixture) => fixture.status !== 'completed' && fixture.date >= today).slice(0, 12).map((fixture) => {
      const home = teamsMap.get(fixture.homeId);
      const away = teamsMap.get(fixture.awayId);
      const human = home?.managerType === 'human' && away?.managerType === 'human';
      return `
        <div class="ios-list-row">
          <div class="ios-list-main">
            <strong>${escapeHtml(home?.name ?? '')} vs ${escapeHtml(away?.name ?? '')}</strong>
            <small>ST ${fixture.round} · ${new Date(`${fixture.date}T00:00:00Z`).toLocaleDateString('de-AT', { day: '2-digit', month: 'short', timeZone: 'UTC' })}</small>
          </div>
          <span class="ios-meta-label">${human ? 'Manuell' : 'Sim'}</span>
        </div>
      `;
    }).join('');

    return `
      <div class="ios-app-container">
        ${tabsHtml}
        <div class="ios-card">
          <div class="ios-card-head">
            <strong>Offene Mensch-Duelle</strong>
            <small>Manuelle Eingabe</small>
          </div>
          <div class="ios-list-group">
            ${openHumanMatches || '<div class="ios-empty-note">Aktuell keine offenen Mensch-gegen-Mensch-Spiele.</div>'}
          </div>
        </div>
        <div class="ios-card">
          <div class="ios-card-head">
            <strong>Nächste Spiele</strong>
            <small>Ab ${escapeHtml(today)}</small>
          </div>
          <div class="ios-list-group">
            ${upcoming || '<div class="ios-empty-note">Alle Spiele abgeschlossen.</div>'}
          </div>
        </div>
      </div>
    `;
  }

  const cells = Array.from({ length: 42 }, (_, index) => {
    const day = new Date(gridStart);
    day.setUTCDate(gridStart.getUTCDate() + index);
    const key = day.toISOString().slice(0, 10);
    const fixtures = eventsByDate.get(key) ?? [];
    const humanMatch = fixtures.some((fixture) => teamsMap.get(fixture.homeId)?.managerType === 'human' && teamsMap.get(fixture.awayId)?.managerType === 'human' && fixture.status !== 'completed');
    const hasTransferEvent = transferDates.has(key);
    const isMuted = day.getUTCMonth() !== current.getUTCMonth();
    const isCurrent = key === today;
    const isSelected = key === activeDate;

    const dots = [
      fixtures.length ? `<i class="ios-dot ${humanMatch ? 'is-human' : 'is-match'}"></i>` : '',
      hasTransferEvent ? '<i class="ios-dot is-transfer"></i>' : '',
    ].filter(Boolean).join('');

    return `
      <button type="button"
        class="ios-cal-cell ${isMuted ? 'is-muted' : ''} ${isCurrent ? 'is-today' : ''} ${isSelected ? 'is-selected' : ''}"
        data-action="select-calendar-date"
        data-date="${key}"
        aria-label="${key}${fixtures.length ? `, ${fixtures.length} Spiele` : ''}">
        <span class="ios-cal-num">${day.getUTCDate()}</span>
        <span class="ios-cal-dots">${dots}</span>
      </button>
    `;
  }).join('');

  const dayFixtures = (eventsByDate.get(activeDate) ?? []).map((fixture) => {
    const home = teamsMap.get(fixture.homeId);
    const away = teamsMap.get(fixture.awayId);
    const humanVsHuman = home?.managerType === 'human' && away?.managerType === 'human';
    const hRank = rankByTeam.get(home?.id);
    const aRank = rankByTeam.get(away?.id);
    const entry = humanVsHuman && fixture.status !== 'completed'
      ? `<form class="ios-score-form calendar-score-form" data-fixture-id="${escapeHtml(fixture.id)}">
          <input type="number" min="0" max="99" required aria-label="Tore ${escapeHtml(home.name)}" placeholder="0">
          <span>:</span>
          <input type="number" min="0" max="99" required aria-label="Tore ${escapeHtml(away.name)}" placeholder="0">
          <button class="ios-pill-btn" type="submit" ${effectiveCanAdvance ? '' : 'disabled'}>Speichern</button>
          <button type="button" class="ios-pill-btn" data-action="request-human-match-sim-consent" data-fixture-id="${escapeHtml(fixture.id)}">Sim-Anfrage senden (60s)</button>
        </form>`
      : humanVsHuman && fixture.status === 'completed' && effectiveCanAdvance
        ? `<form class="ios-score-form calendar-score-form is-edit-form" data-fixture-id="${escapeHtml(fixture.id)}" data-allow-overwrite="true">
            <input type="number" min="0" max="99" required aria-label="Tore ${escapeHtml(home.name)}" value="${Number(fixture.homeScore)}">
            <span>:</span>
            <input type="number" min="0" max="99" required aria-label="Tore ${escapeHtml(away.name)}" value="${Number(fixture.awayScore)}">
            <button class="ios-pill-btn" type="submit">Ändern</button>
          </form>`
        : '';

    return `
      <div class="ios-fixture-row ${humanVsHuman ? 'is-human' : ''}">
        <div class="ios-fixture-teams">
          <strong>${escapeHtml(home?.name ?? '')} ${hRank ? `<small>#${hRank}</small>` : ''} vs ${escapeHtml(away?.name ?? '')} ${aRank ? `<small>#${aRank}</small>` : ''}</strong>
          <small>Spieltag ${fixture.round} · ${humanVsHuman ? 'Mensch-Duell' : 'Liga-Simulation'}</small>
        </div>
        ${fixture.status === 'completed'
          ? `<b class="ios-fixture-score">${fixture.homeScore} : ${fixture.awayScore}</b>`
          : `<span class="ios-meta-label">${humanVsHuman ? 'Offen' : 'Geplant'}</span>`}
        ${entry}
      </div>
    `;
  }).join('');

  return `
    <div class="ios-app-container">
      ${tabsHtml}

      <div class="ios-kpi-strip">
        <div><small>AKTUELL</small><strong>${new Date(`${today}T00:00:00Z`).toLocaleDateString('de-AT', { day: '2-digit', month: 'short', timeZone: 'UTC' })}</strong></div>
        <div><small>SPIELE</small><strong>${completed}/${totalFixtures}</strong></div>
        <div><small>FENSTER</small><strong>${windowOpen ? 'Offen' : 'Zu'}</strong></div>
      </div>

      <div class="ios-card ios-cal-card">
        <div class="ios-cal-header">
          <button type="button" class="ios-icon-btn" data-action="shift-calendar-month" data-delta="-1" aria-label="Vorheriger Monat">‹</button>
          <strong>${current.toLocaleDateString('de-AT', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</strong>
          <button type="button" class="ios-icon-btn" data-action="shift-calendar-month" data-delta="1" aria-label="Nächster Monat">›</button>
        </div>
        <div class="ios-cal-weekdays">
          ${['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((d) => `<span>${d}</span>`).join('')}
        </div>
        <div class="ios-cal-grid">${cells}</div>
      </div>

      <div class="ios-card ios-sim-card">
        <div class="ios-card-head">
          <strong>Saison &amp; Kalender simulieren</strong>
          <small>${effectiveCanAdvance ? 'Nur Admin' : 'Gesperrt'}</small>
        </div>
        ${effectiveCanAdvance ? `
          ${multiHumanLeague
            ? '<p class="ios-empty-note" style="margin:4px 0">Tagesfortschritt läuft gemeinsam über die Synchronisationsleiste.</p>'
            : `<div class="ios-sim-controls">
                <input id="calendar-target-date" type="date" min="${escapeHtml(today)}" max="${escapeHtml(lastDate)}" value="${escapeHtml(activeDate)}" aria-label="Zieldatum">
                <button type="button" class="ios-primary-btn" data-action="simulate-calendar">Bis Datum →</button>
              </div>`}
          <div style="margin-top:8px">
            <button type="button" class="ios-pill-btn" data-action="simulate-entire-season" style="width:100%">Ganze Saison simulieren (${multiHumanLeague ? `Admin + alle ${humanTeamsCount} Spieler, 60s` : '58 Spieltage'}) →</button>
          </div>
          ${readyForRollover ? `
            <div style="margin-top:8px">
              <button type="button" class="ios-primary-btn" data-action="advance-next-season" style="width:100%">Nächste Saison starten (${escapeHtml(nextSeasonLabel)}) →</button>
            </div>
          ` : ''}
        ` : `
          <p class="ios-empty-note" style="margin:4px 0">Nur der Liga-Admin kann Spiele und die Saison simulieren.</p>
        `}
      </div>

      <div class="ios-card">
        <div class="ios-card-head">
          <strong>Ausgewählter Tag</strong>
          <small>${escapeHtml(activeDate)}</small>
        </div>
        <div class="ios-list-group">
          ${dayFixtures || '<div class="ios-empty-note">An diesem Tag sind keine Spiele angesetzt.</div>'}
        </div>
      </div>
    </div>
  `;
}

function renderHumanMatchSparkles() {
  return `
    <div class="human-aura-sparkles" aria-hidden="true">
      <svg class="trophy-sparkle s1" viewBox="0 0 24 24"><path d="M12 0L14.6 9.4L24 12L14.6 14.6L12 24L9.4 14.6L0 12L9.4 9.4Z" fill="currentColor"/></svg>
      <svg class="trophy-sparkle s2" viewBox="0 0 24 24"><path d="M12 0L14.6 9.4L24 12L14.6 14.6L12 24L9.4 14.6L0 12L9.4 9.4Z" fill="currentColor"/></svg>
      <svg class="trophy-sparkle s3" viewBox="0 0 24 24"><path d="M12 0L14.6 9.4L24 12L14.6 14.6L12 24L9.4 14.6L0 12L9.4 9.4Z" fill="currentColor"/></svg>
      <svg class="trophy-sparkle s4" viewBox="0 0 24 24"><path d="M12 0L14.6 9.4L24 12L14.6 14.6L12 24L9.4 14.6L0 12L9.4 9.4Z" fill="currentColor"/></svg>
    </div>
  `;
}

export function renderCalendarView({
  league,
  selectedDate,
  canAdvance = false,
  isSimulatingLive = false,
  activeManagerTeamId = '',
  simSpeedMs = 420,
  tableSubTab = 'table',
  players = [],
} = {}) {
  const isAdmin = activeManagerTeamId
    ? canAdminSimulate(league, activeManagerTeamId)
    : Boolean(canAdvance);
  const effectiveCanAdvance = Boolean(canAdvance && isAdmin);
  const humanTeamsCount = getHumanManagerTeams(league).length;
  const multiHumanLeague = humanTeamsCount > 1;
  const activeSimConsent = league?.activeSimConsent?.status === 'pending' ? league.activeSimConsent : null;

  const today = dateOnly(league.gameSession?.currentDate || league.currentDate);
  const activeDate = dateOnly(selectedDate || today);
  const current = new Date(`${activeDate}T00:00:00Z`);
  const monthStart = new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth(), 1));
  const offset = (monthStart.getUTCDay() + 6) % 7;
  const gridStart = new Date(monthStart);
  gridStart.setUTCDate(1 - offset);
  const eventsByDate = new Map();
  for (const fixture of league.schedule ?? []) {
    if (!eventsByDate.has(fixture.date)) eventsByDate.set(fixture.date, []);
    eventsByDate.get(fixture.date).push(fixture);
  }
  const year = current.getUTCFullYear();
  const transferDates = new Map([
    [`${year}-07-01`, 'Sommerfenster öffnet'], [`${year}-08-31`, 'Sommer-Deadline'],
    [`${year}-01-01`, 'Winterfenster öffnet'], [`${year}-01-31`, 'Winter-Deadline'],
  ]);
  const standings = rankTeamsFromResults(league.teams ?? [], league.matchHistory ?? []);
  const rankByTeam = new Map(standings.map((row) => [row.teamId, row.rank]));
  const teamsById = new Map((league.teams ?? []).map((team) => [team.id, team]));

  const seasonLabel = league.season || '2026/27';
  const nextSeasonLabel = getNextSeasonLabel(seasonLabel);
  const readyForRollover = isSeasonReadyForRollover(league);

  const rankBadge = (teamId) => {
    const rank = rankByTeam.get(teamId);
    if (!rank) return '';
    if (rank <= 8) return `<small class="team-rank-chip is-knockout" title="Platz ${rank} · Direkt Achtelfinale">TOP #${rank}</small>`;
    if (rank <= 24) return `<small class="team-rank-chip is-playoff" title="Platz ${rank} · Play-offs">PO #${rank}</small>`;
    return '';
  };

  const isHumanPair = (fixture) => {
    const home = teamsById.get(fixture.homeId);
    const away = teamsById.get(fixture.awayId);
    return home?.managerType === 'human' && away?.managerType === 'human';
  };

  const hasDualApproval = (fixture) => {
    if (fixture?.humanConsentGranted) return true;
    const approvals = fixture?.humanApprovals ?? {};
    return Boolean(approvals[fixture.homeId] && approvals[fixture.awayId]);
  };

  const blockingHumanFixtures = (league.schedule ?? []).filter((fixture) => (
    fixture.date <= today
    && fixture.status !== 'completed'
    && isHumanPair(fixture)
    && !hasDualApproval(fixture)
  ));

  const stripAnchor = new Date(`${today}T00:00:00Z`);
  const weekStripDays = Array.from({ length: 7 }, (_, idx) => {
    const d = new Date(stripAnchor);
    d.setUTCDate(stripAnchor.getUTCDate() + (idx - 1));
    const iso = d.toISOString().slice(0, 10);
    const dayFixtures = eventsByDate.get(iso) ?? [];
    const humanFixturesOnDay = dayFixtures.filter(isHumanPair);
    const hasOpenHuman = humanFixturesOnDay.some((f) => f.status !== 'completed');
    const isGateBlocked = humanFixturesOnDay.some((f) => f.status !== 'completed' && !hasDualApproval(f) && iso <= today);
    const isTodayCursor = iso === today;
    const isSelectedDay = iso === activeDate;
    const weekdayShort = d.toLocaleDateString('de-AT', { weekday: 'short', timeZone: 'UTC' });
    const dayNum = d.getUTCDate();
    const monthShort = d.toLocaleDateString('de-AT', { month: 'short', timeZone: 'UTC' });
    const transferEvent = transferDates.get(iso);

    return `
      <button
        type="button"
        class="career-ticker-day ${isTodayCursor ? 'is-cursor-today' : ''} ${isSelectedDay ? 'is-selected-day' : ''} ${hasOpenHuman ? 'has-human-aura' : ''} ${isGateBlocked ? 'is-gate-blocked' : ''}"
        data-action="select-calendar-date"
        data-date="${iso}"
      >
        ${hasOpenHuman ? '<span class="human-aura-glow-layer" aria-hidden="true"></span>' : ''}
        <div class="career-ticker-day-top">
          <span class="career-ticker-weekday">${escapeHtml(weekdayShort)}</span>
          ${isTodayCursor ? '<span class="career-cursor-pill">HEUTE</span>' : ''}
          ${isGateBlocked ? `<span class="career-lock-pill">${icon('lock', { size: 10 })} STOP</span>` : hasOpenHuman ? '<span class="career-human-pill">1v1</span>' : ''}
        </div>
        <div class="career-ticker-day-num">${dayNum}. <small>${escapeHtml(monthShort)}</small></div>
        <div class="career-ticker-day-meta">
          ${dayFixtures.length
            ? `<span>${dayFixtures.length} Spiele</span>`
            : transferEvent
              ? `<span>${escapeHtml(transferEvent)}</span>`
              : '<span>Scouting &amp; Training</span>'}
        </div>
      </button>
    `;
  }).join('');

  const cells = Array.from({ length: 42 }, (_, index) => {
    const day = new Date(gridStart);
    day.setUTCDate(gridStart.getUTCDate() + index);
    const key = day.toISOString().slice(0, 10);
    const fixtures = eventsByDate.get(key) ?? [];
    const humanMatch = fixtures.some((fixture) => isHumanPair(fixture) && fixture.status !== 'completed');
    const humanConsented = fixtures.some((fixture) => isHumanPair(fixture) && hasDualApproval(fixture) && fixture.status !== 'completed');
    const classes = [
      'calendar-day',
      day.getUTCMonth() !== current.getUTCMonth() ? 'is-muted' : '',
      key === today ? 'is-current' : '',
      key === activeDate ? 'is-selected' : '',
      humanMatch ? 'is-human-match has-human-trophy-aura' : '',
      humanConsented ? 'is-human-consented' : '',
    ].filter(Boolean).join(' ');

    const matches = fixtures.slice(0, 2).map((fixture) => {
      const home = teamsById.get(fixture.homeId)?.name ?? fixture.homeId;
      const away = teamsById.get(fixture.awayId)?.name ?? fixture.awayId;
      const isHum = isHumanPair(fixture);
      return `<span class="calendar-fixture ${fixture.status === 'completed' ? 'is-completed' : isHum ? 'is-human-match' : ''}" title="${escapeHtml(home)} – ${escapeHtml(away)}">${isHum ? '[1v1] ' : ''}${escapeHtml(home)} <i>vs</i> ${escapeHtml(away)}${fixture.status === 'completed' ? ` <b>${fixture.homeScore}–${fixture.awayScore}</b>` : ''}</span>`;
    }).join('');
    const transfer = transferDates.has(key) ? `<span class="calendar-event">TF: ${escapeHtml(transferDates.get(key))}</span>` : '';
    return `<button type="button" class="${classes}" data-action="select-calendar-date" data-date="${key}" aria-label="${key}${fixtures.length ? `, ${fixtures.length} Spiele` : ''}">${humanMatch ? '<span class="calendar-cell-aura-halo" aria-hidden="true"></span>' : ''}<span class="calendar-day-number">${day.getUTCDate()}</span>${transfer}${matches}${fixtures.length > 2 ? `<small>+${fixtures.length - 2} weitere Spiele</small>` : ''}</button>`;
  }).join('');

  const renderHumanMatchdayCard = (fixture, home, away, { variant = 'agenda', scorersHtml = '' } = {}) => {
    const approvals = fixture.humanApprovals ?? {};
    const homeApproved = Boolean(approvals[fixture.homeId] || fixture.humanConsentGranted);
    const awayApproved = Boolean(approvals[fixture.awayId] || fixture.humanConsentGranted);
    const dualReady = homeApproved && awayApproved;
    const isCompleted = fixture.status === 'completed';
    const isPlayableToday = isTodaysHumanFixture(league, fixture);
    const canToggleHome = !activeManagerTeamId || activeManagerTeamId === fixture.homeId;
    const canToggleAway = !activeManagerTeamId || activeManagerTeamId === fixture.awayId;
    const canRequestConsent = !activeManagerTeamId
      || effectiveCanAdvance
      || activeManagerTeamId === fixture.homeId
      || activeManagerTeamId === fixture.awayId;
    const hasPendingConsentForFixture = Boolean(
      activeSimConsent
      && activeSimConsent.type === 'human-match'
      && activeSimConsent.fixtureId === fixture.id,
    );
    const formattedDate = new Date(`${fixture.date}T00:00:00Z`).toLocaleDateString('de-AT', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
    const isGate = variant === 'gate';
    const tagName = isGate ? 'section' : 'article';
    const wrapperClasses = isGate
      ? 'human-gate-alert-banner human-aura-card sl-matchday-holo'
      : 'calendar-agenda-row is-human-match human-aura-card sl-matchday-holo';
    const roleAttrs = isGate
      ? 'role="region" aria-label="Simulations-Sperre für Mensch-gegen-Mensch-Spiel"'
      : `data-fixture-id="${escapeHtml(fixture.id)}"`;

    const statusBadgeText = isCompleted
      ? 'ABGESCHLOSSEN'
      : dualReady
        ? 'SIMULATION FREIGEGEBEN'
        : isGate
          ? '1V1 PFLICHTSPIEL · STOPPT SIMULATION'
          : 'Mensch-gegen-Mensch · manuell eintragen';

    const centerStageHtml = isCompleted
      ? `
        <div class="md-holo-center">
          <span class="md-holo-center-label">ENDSTAND</span>
          <div class="md-holo-final-score"><span>${Number(fixture.homeScore)}</span><i>:</i><span>${Number(fixture.awayScore)}</span></div>
          <div class="md-holo-center-sub">
            <button type="button" class="button light small" data-action="open-match-report" data-fixture-id="${escapeHtml(fixture.id)}">${icon('radar', { size: 12 })} <span>Match-Report</span></button>
          </div>
        </div>
      `
      : isPlayableToday
        ? `
          <div class="md-holo-center">
            <span class="md-holo-center-label">ERGEBNIS EINTRAGEN</span>
            <form class="calendar-score-form md-holo-scoreboard-form" data-fixture-id="${escapeHtml(fixture.id)}">
              <div class="md-holo-score-inputs">
                <input type="number" min="0" max="99" required aria-label="Tore ${escapeHtml(home?.name || 'Heim')}" placeholder="0">
                <span>:</span>
                <input type="number" min="0" max="99" required aria-label="Tore ${escapeHtml(away?.name || 'Gast')}" placeholder="0">
              </div>
              <button class="button light small md-holo-save-btn" type="submit" ${effectiveCanAdvance ? '' : 'disabled'}>${icon('check', { size: 12 })} <span>Speichern</span></button>
            </form>
          </div>
        `
        : `
          <div class="md-holo-center">
            <span class="md-holo-center-label">${escapeHtml(formattedDate)}</span>
            <div class="md-holo-vs-emblem">VS</div>
            <span class="md-holo-center-hint">Am Spieltag spielbar</span>
          </div>
        `;

    const footerHtml = isCompleted
      ? `
        <div class="md-holo-footer human-aura-sync-footer is-completed">
          <span class="md-holo-done-note">${icon('check', { size: 13 })} Ergebnis gespeichert (${escapeHtml(fixture.syncedVia || 'Manuell')})</span>
          ${effectiveCanAdvance ? `<form class="calendar-score-form is-edit-form" data-fixture-id="${escapeHtml(fixture.id)}" data-allow-overwrite="true"><input type="number" min="0" max="99" required aria-label="Tore ${escapeHtml(home?.name || 'Heim')}" value="${Number(fixture.homeScore)}"><span>:</span><input type="number" min="0" max="99" required aria-label="Tore ${escapeHtml(away?.name || 'Gast')}" value="${Number(fixture.awayScore)}"><button class="button light small" type="submit">Ergebnis bearbeiten</button></form>` : ''}
        </div>
      `
      : `
        <div class="md-holo-footer human-aura-gate-controls">
          <div class="md-holo-actions-left">
            <button
              type="button"
              class="button primary small md-holo-btn-main"
              data-action="create-match-lobby-fixture"
              data-fixture-id="${escapeHtml(fixture.id)}"
            >
              ${icon('matches', { size: 13 })} <span>1v1 Lobby öffnen</span>
            </button>
            ${isPlayableToday ? `
              <button
                type="button"
                class="button light small md-holo-btn-sub"
                data-action="open-live-match"
                data-fixture-id="${escapeHtml(fixture.id)}"
              >
                ${icon('play', { size: 12 })} <span>In-Game simulieren</span>
              </button>
            ` : ''}
          </div>
          <div class="md-holo-actions-right">
            ${!dualReady ? `
              <button
                type="button"
                class="button light small md-holo-btn-sub human-consent-request-btn"
                data-action="request-human-match-sim-consent"
                data-fixture-id="${escapeHtml(fixture.id)}"
                ${canRequestConsent ? '' : 'disabled'}
                title="Sendet eine 60-Sekunden-Anfrage an beide Manager zur Freigabe der Simulation"
              >
                ${icon('phoneIncoming', { size: 12 })} <span>${hasPendingConsentForFixture ? 'Sim-Anfrage läuft (60s)' : 'Sim-Anfrage senden (60s)'}</span>
              </button>
            ` : `<span class="md-holo-unlocked">${icon('check', { size: 13 })} Simulation freigegeben</span>`}
          </div>
        </div>
      `;

    return `
      <${tagName} class="${wrapperClasses}" ${roleAttrs}>
        <div class="md-holo-sheen trophy-shimmer-sweep" aria-hidden="true"></div>
        <div class="md-holo-topbar">
          <div class="md-holo-meta-left">
            <span class="md-holo-dot ${dualReady || isCompleted ? 'is-ready' : ''}" aria-hidden="true"></span>
            <span class="md-holo-kicker">SPIELTAG ${fixture.round} · ${escapeHtml(formattedDate)}</span>
          </div>
          <span class="md-holo-status-label ${dualReady || isCompleted ? 'is-ready' : ''}">${statusBadgeText}</span>
        </div>

        <div class="md-holo-stage">
          <div class="md-holo-side is-home">
            <div class="md-holo-club-copy">
              <strong class="md-holo-club-name">
                <button type="button" class="table-team-link" data-action="open-club-page" data-team-id="${escapeHtml(home?.id ?? '')}">${escapeHtml(home?.name ?? '')}</button>
              </strong>
              <div class="md-holo-mgr-row">
                ${rankBadge(home?.id)}
                ${!isCompleted ? `
                  <button
                    type="button"
                    class="md-holo-ready-toggle ${homeApproved ? 'is-approved' : ''}"
                    data-action="approve-human-fixture"
                    data-fixture-id="${escapeHtml(fixture.id)}"
                    data-team-id="${escapeHtml(fixture.homeId)}"
                    ${canToggleHome ? '' : 'disabled'}
                    title="Zustimmung von ${escapeHtml(home?.managerName || home?.name || 'Heim')} umschalten"
                  >
                    <span class="consent-dot"></span>
                    <span>${escapeHtml(home?.managerName || 'Heim')} · ${homeApproved ? 'Bereit' : 'Offen'}</span>
                  </button>
                ` : `<span class="md-holo-mgr-name">${escapeHtml(home?.managerName || 'Heim')}</span>`}
              </div>
            </div>
            <div class="md-holo-crest">
              ${renderClubCrest(home, { league, size: 54 })}
            </div>
          </div>

          ${centerStageHtml}

          <div class="md-holo-side is-away">
            <div class="md-holo-crest">
              ${renderClubCrest(away, { league, size: 54 })}
            </div>
            <div class="md-holo-club-copy">
              <strong class="md-holo-club-name">
                <button type="button" class="table-team-link" data-action="open-club-page" data-team-id="${escapeHtml(away?.id ?? '')}">${escapeHtml(away?.name ?? '')}</button>
              </strong>
              <div class="md-holo-mgr-row">
                ${!isCompleted ? `
                  <button
                    type="button"
                    class="md-holo-ready-toggle ${awayApproved ? 'is-approved' : ''}"
                    data-action="approve-human-fixture"
                    data-fixture-id="${escapeHtml(fixture.id)}"
                    data-team-id="${escapeHtml(fixture.awayId)}"
                    ${canToggleAway ? '' : 'disabled'}
                    title="Zustimmung von ${escapeHtml(away?.managerName || away?.name || 'Gast')} umschalten"
                  >
                    <span class="consent-dot"></span>
                    <span>${escapeHtml(away?.managerName || 'Gast')} · ${awayApproved ? 'Bereit' : 'Offen'}</span>
                  </button>
                ` : `<span class="md-holo-mgr-name">${escapeHtml(away?.managerName || 'Gast')}</span>`}
                ${rankBadge(away?.id)}
              </div>
            </div>
          </div>
        </div>

        ${scorersHtml}
        ${footerHtml}
      </${tagName}>
    `;
  };

  const dayFixtures = (eventsByDate.get(activeDate) ?? []).map((fixture) => {
    const home = teamsById.get(fixture.homeId);
    const away = teamsById.get(fixture.awayId);
    const humanVsHuman = isHumanPair(fixture);
    const isTodayFixture = fixture.date === today;
    const result = fixture.status === 'completed'
      ? `<div class="calendar-score-wrap"><b class="calendar-score">${fixture.homeScore} : ${fixture.awayScore}</b><button type="button" class="button light small" data-action="open-match-report" data-fixture-id="${escapeHtml(fixture.id)}">${icon('radar', { size: 12 })} <span>Match-Report</span></button></div>`
      : humanVsHuman
        ? `<div class="calendar-score-wrap"><span class="calendar-manual">Mensch-gegen-Mensch · manuell eintragen</span>${isTodayFixture ? `<button type="button" class="button primary small" data-action="open-live-match" data-fixture-id="${escapeHtml(fixture.id)}">${icon('play', { size: 12 })} <span>In-Game simulieren</span></button>` : '<span class="calendar-pending">Am Spieltag verfügbar</span>'}</div>`
        : `<div class="calendar-score-wrap"><span class="calendar-pending">Offen</span>${isTodayFixture ? `<button type="button" class="button primary small" data-action="open-live-match" data-fixture-id="${escapeHtml(fixture.id)}">${icon('play', { size: 12 })} <span>In-Game spielen</span></button>` : '<span class="calendar-pending">Simulation am Spieltag</span>'}${(home?.managerType === 'human' || away?.managerType === 'human') ? `<button type="button" class="button light small" data-action="create-match-lobby-fixture" data-fixture-id="${escapeHtml(fixture.id)}">${icon('matches', { size: 12 })} <span>1v1 Lobby</span></button>` : ''}</div>`;

    let scorersSnippet = '';
    if (fixture.status === 'completed') {
      const formatGoal = (e) => `${e.player} ${e.minute}'${e.assist ? ` (${e.assist})` : ''}${e.phase === 'counter' ? ' [Konter]' : e.phase === 'set-piece' ? ' [Standard]' : ''}`;
      const homeGoals = (fixture.events ?? []).filter((e) => e.teamId === fixture.homeId).map(formatGoal).join(', ');
      const awayGoals = (fixture.events ?? []).filter((e) => e.teamId === fixture.awayId).map(formatGoal).join(', ');
      const st = fixture.stats || {};
      const xgHome = st.xG?.home ?? '—';
      const xgAway = st.xG?.away ?? '—';
      const possHome = st.possession?.home ?? 50;
      const possAway = st.possession?.away ?? 50;
      const motm = fixture.manOfTheMatch;
      const hasOpenFootballTactics = Boolean(st.counterAttacks || st.pressingTurnovers || st.endCondition);
      const totalReds = (Number(st.redCards?.home) || 0) + (Number(st.redCards?.away) || 0);

      scorersSnippet = `
        <div class="calendar-scorers-strip">
          ${(homeGoals || awayGoals) ? `
            <div class="scorers-goals-row">
              <small class="scorers-side is-home">${homeGoals ? `[TOR] ${escapeHtml(homeGoals)}` : ''}</small>
              <small class="scorers-side is-away">${awayGoals ? `[TOR] ${escapeHtml(awayGoals)}` : ''}</small>
            </div>
          ` : ''}
          <div class="scorers-telemetry-row">
            <span class="telemetry-pill">xG: <b>${xgHome}</b> : <b>${xgAway}</b></span>
            <span class="telemetry-pill">Ballbesitz: <b>${possHome}%</b> : <b>${possAway}%</b></span>
            ${hasOpenFootballTactics ? `
              <span class="telemetry-pill">Konter: <b>${st.counterAttacks?.home ?? 0}</b>:<b>${st.counterAttacks?.away ?? 0}</b></span>
              <span class="telemetry-pill">Pressing-Ballgewinne: <b>${st.pressingTurnovers?.home ?? 0}</b>:<b>${st.pressingTurnovers?.away ?? 0}</b></span>
              <span class="telemetry-pill">Kondition 90': <b>${st.endCondition?.home ?? 74}%</b>:<b>${st.endCondition?.away ?? 74}%</b></span>
            ` : ''}
            ${st.substitutions ? `<span class="telemetry-pill">Wechsel: <b>${st.substitutions.home ?? 0}</b>:<b>${st.substitutions.away ?? 0}</b></span>` : ''}
            ${totalReds > 0 ? `<span class="telemetry-pill is-red-card">Platzverweis: <b>${st.redCards?.home ?? 0}:${st.redCards?.away ?? 0}</b></span>` : ''}
            ${motm ? `<span class="telemetry-pill is-motm">MOTM: <b>${escapeHtml(motm.name)} (${Number(motm.matchRating).toFixed(1)})</b></span>` : ''}
          </div>
        </div>
      `;
    }

    if (humanVsHuman) {
      return renderHumanMatchdayCard(fixture, home, away, {
        variant: 'agenda',
        scorersHtml: scorersSnippet,
      });
    }

    return `
      <article class="calendar-agenda-row">
        <div>
          <strong><button type="button" class="table-team-link" data-action="open-club-page" data-team-id="${escapeHtml(home?.id ?? '')}">${escapeHtml(home?.name ?? '')}</button> ${rankBadge(home?.id)} <i>vs</i> <button type="button" class="table-team-link" data-action="open-club-page" data-team-id="${escapeHtml(away?.id ?? '')}">${escapeHtml(away?.name ?? '')}</button> ${rankBadge(away?.id)}</strong>
          <small>SPIELTAG ${fixture.round}</small>
          ${scorersSnippet}
        </div>
        ${result}
      </article>
    `;
  }).join('');

  const upcoming = (league.schedule ?? []).filter((fixture) => fixture.status !== 'completed' && fixture.date >= today).slice(0, 6).map((fixture) => {
    const home = teamsById.get(fixture.homeId);
    const away = teamsById.get(fixture.awayId);
    const human = isHumanPair(fixture);
    return `<div class="calendar-upcoming ${human ? 'is-human-match has-human-mini-aura' : ''}"><time>${new Date(`${fixture.date}T00:00:00Z`).toLocaleDateString('de-AT', { day: '2-digit', month: 'short', timeZone: 'UTC' })}</time><span>${escapeHtml(home?.name ?? '')} <i>vs</i> ${escapeHtml(away?.name ?? '')}</span><small>${human ? '1V1 ARENA' : 'SIMULATION'}</small></div>`;
  }).join('');

  const openHumanMatches = (league.schedule ?? []).filter((fixture) => (
    isHumanPair(fixture) && fixture.status !== 'completed'
  )).slice(0, 6).map((fixture) => {
    const home = teamsById.get(fixture.homeId);
    const away = teamsById.get(fixture.awayId);
    const dualReady = hasDualApproval(fixture);
    const isBlockingNow = fixture.date <= today && !dualReady;
    const canRequestConsent = !activeManagerTeamId
      || effectiveCanAdvance
      || activeManagerTeamId === fixture.homeId
      || activeManagerTeamId === fixture.awayId;
    return `
      <div class="calendar-upcoming is-human-match human-aura-mini-card ${isBlockingNow ? 'is-blocking-now' : ''}">
        <div class="human-mini-main">
          <time>${new Date(`${fixture.date}T00:00:00Z`).toLocaleDateString('de-AT', { day: '2-digit', month: 'short', timeZone: 'UTC' })}</time>
          <span class="md-mini-matchup">
            ${renderClubCrest(home, { league, size: 22 })}
            <strong>${escapeHtml(home?.name ?? '')} <i>vs</i> ${escapeHtml(away?.name ?? '')}</strong>
            ${renderClubCrest(away, { league, size: 22 })}
          </span>
          <small class="human-status-tag">${isBlockingNow ? 'SPIELTAG OFFEN' : dualReady ? 'FREIGEGEBEN' : `ST ${fixture.round}`}</small>
        </div>
        <div class="human-mini-actions">
          <button type="button" class="button primary small" data-action="create-match-lobby-fixture" data-fixture-id="${escapeHtml(fixture.id)}">1v1 Lobby</button>
          <button type="button" class="button light small" data-action="select-calendar-date" data-date="${escapeHtml(fixture.date)}">Tag öffnen</button>
          ${!dualReady ? `<button type="button" class="button light small" data-action="request-human-match-sim-consent" data-fixture-id="${escapeHtml(fixture.id)}"${canRequestConsent ? '' : ' disabled'}>Sim-Anfrage (60s)</button>` : ''}
        </div>
      </div>
    `;
  }).join('');

  const lastDate = league.schedule?.at(-1)?.date ?? today;
  const nextDeadline = [0, 1].flatMap((yearOffset) => [
    `${year + yearOffset}-01-31`, `${year + yearOffset}-08-31`,
  ]).filter((date) => date >= today).sort()[0];
  const totalFixtures = league.schedule?.length || 870;
  const completed = (league.schedule ?? []).filter((fixture) => fixture.status === 'completed').length;
  const progressPercent = Math.round((completed / totalFixtures) * 100);
  const windowOpen = isTransferWindowOpen(today);

  const gateBannerHtml = blockingHumanFixtures.length ? (() => {
    const blocker = blockingHumanFixtures[0];
    const bHome = teamsById.get(blocker.homeId);
    const bAway = teamsById.get(blocker.awayId);
    return renderHumanMatchdayCard(blocker, bHome, bAway, { variant: 'gate' });
  })() : '';

  const rolloverBannerHtml = readyForRollover ? (() => {
    const champ = standings[0];
    const koChamp = league.knockout?.champion;
    const goldenBoot = getTopScorers(league, 1)[0];
    const topAssist = getTopAssisters(league, 1)[0];
    return `
      <section class="panel season-rollover-banner human-aura-card" data-testid="season-rollover-banner" role="region" aria-label="Saisonabschluss und Wechsel in die nächste Saison">
        <div class="human-aura-backdrop" aria-hidden="true"></div>
        <div class="trophy-shimmer-sweep" aria-hidden="true"></div>
        <div class="season-rollover-content">
          <div class="season-rollover-copy">
            <span class="human-aura-kicker">${icon('knockout', { size: 13 })} SAISON ${escapeHtml(seasonLabel)} KOMPLETT · 58/58 SPIELTAGE ABGESCHLOSSEN</span>
            <h2>Bereit für Saison ${escapeHtml(nextSeasonLabel)}!</h2>
            <p>
              Liga-Meister: <strong>${escapeHtml(champ?.teamName || '—')}</strong> (${champ?.points ?? 0} Pkt)
              · K.-o.-Krone: <strong>${escapeHtml(koChamp?.teamName || 'Wird beim Übergang finalisiert')}</strong>
              ${goldenBoot ? ` · Golden Boot: <strong>${escapeHtml(goldenBoot.playerName)}</strong> (${goldenBoot.goals} Tore)` : ''}
              ${topAssist ? ` · Top-Assists: <strong>${escapeHtml(topAssist.playerName)}</strong> (${topAssist.assists})` : ''}
            </p>
            <small class="season-rollover-features">
              Open-Football 2.0 Off-Season: Spieler-Alterung (+1J) &amp; Potenzial-Entwicklung · Karriereenden &amp; Akademie-Aufrücker · Vertrags-Countdown &amp; Free Agency · Preisgelder · U17–U19 Youth Intake · Neuer 58-Runden-Spielplan
            </small>
          </div>
          <div class="season-rollover-actions">
            <button
              type="button"
              class="button primary season-rollover-cta"
              data-action="advance-next-season"
              ${effectiveCanAdvance ? '' : 'disabled'}
            >
              ${icon('knockout', { size: 15 })} <span>Nächste Saison starten (${escapeHtml(nextSeasonLabel)})</span>
            </button>
            ${!effectiveCanAdvance ? '<small class="rollover-host-hint">Nur der Liga-Admin kann den Saisonwechsel starten.</small>' : ''}
          </div>
        </div>
      </section>
    `;
  })() : '';

  const nextH2H = multiHumanLeague ? findNextHumanVsHumanMatchday(league) : null;
  const h2hFirstFixture = nextH2H?.fixtures?.[0] || null;
  const h2hExtraCount = nextH2H?.fixtures?.length > 1 ? nextH2H.fixtures.length - 1 : 0;
  const h2hMatchupText = h2hFirstFixture
    ? `${h2hFirstFixture.homeName} vs. ${h2hFirstFixture.awayName}${h2hExtraCount > 0 ? ` (+${h2hExtraCount})` : ''}`
    : '';
  const h2hDateDe = nextH2H ? formatGermanDate(nextH2H.date) : '';
  const h2hSubtitle = nextH2H ? `${h2hMatchupText} \u00B7 ${h2hDateDe}` : '';
  const h2hAlreadyToday = Boolean(nextH2H && nextH2H.date === (league?.gameSession?.currentDate || today));
  const canSkipToH2H = Boolean(effectiveCanAdvance && nextH2H && !h2hAlreadyToday && !readyForRollover && !league?.gameSession?.isSimulating);
  const h2hBtnTitle = !nextH2H
    ? 'Kein offener Spieltag zwischen echten Spielern mehr in dieser Saison.'
    : h2hAlreadyToday
      ? `Heute ist bereits ein 1v1-Spieltag: ${h2hSubtitle}`
      : `Simuliert alle CPU-Tage bis zum nächsten 1v1-Spieltag (${h2hSubtitle})`;

  return `<section class="calendar-page">
    <header class="page-heading sl-sea-header-strip">
      <div class="sl-sea-header-left">
        <h1>Der Kalender.</h1>
        <span class="sl-sea-context-pill">Saison ${escapeHtml(seasonLabel)}</span>
      </div>
      <div class="calendar-heading-actions sl-sea-header-right">
        <span class="sl-sea-metric-chip"><strong>${completed}/${totalFixtures}</strong> Spiele (${progressPercent}%)</span>
        ${effectiveCanAdvance
          ? `<span class="calendar-host-badge sl-sea-badge is-gold">${icon('calendar', { size: 13 })} HOST STEUERT SIMULATION</span>`
          : `<span class="calendar-host-badge sl-sea-badge is-rose is-locked">${icon('lock', { size: 13 })} NUR LIGA-ADMIN SIMULIERT</span>`}
      </div>
    </header>

    <section class="panel career-broadcast-hub sl-sea-surface" aria-label="Karriere-Simulations-Steuerung">
      <div class="career-broadcast-top">
        <div class="career-broadcast-status">
          <span class="career-sim-indicator ${isSimulatingLive ? 'is-running' : blockingHumanFixtures.length ? 'is-blocked' : ''}"></span>
          <div>
            <small>SAISON ${escapeHtml(seasonLabel)} · ${readyForRollover ? 'BEENDET' : isSimulatingLive ? 'LIVE-SIM' : blockingHumanFixtures.length ? '1v1 STOPP' : 'BEREIT'}</small>
            <strong>${new Date(`${today}T00:00:00Z`).toLocaleDateString('de-AT', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric', timeZone: 'UTC' })}</strong>
          </div>
        </div>
        <div class="career-broadcast-controls">
          <div class="career-controls-primary">
            ${readyForRollover && effectiveCanAdvance ? `
              <button
                type="button"
                class="button primary small career-next-season-btn"
                data-action="advance-next-season"
                title="Schließt Saison ${escapeHtml(seasonLabel)} ab, entwickelt alle Spieler weiter und startet Saison ${escapeHtml(nextSeasonLabel)}"
              >
                ${icon('knockout', { size: 14 })} <span>Nächste Saison starten (${escapeHtml(nextSeasonLabel)})</span>
              </button>
            ` : ''}
            ${effectiveCanAdvance && !readyForRollover ? `
              <button
                type="button"
                class="button primary small career-sim-all-btn"
                data-action="simulate-entire-season"
                title="${multiHumanLeague ? `Admin-Steuerung: Startet eine 60-Sekunden-Zustimmungsanfrage an alle ${humanTeamsCount} menschlichen Manager` : 'Simuliert alle verbleibenden Spieltage der gesamten Saison (58 Spieltage) in einem Schritt'}"
              >
                ${icon('flame', { size: 14 })} <span>Ganze Saison simulieren${multiHumanLeague ? ` (Admin + alle ${humanTeamsCount} Spieler · 60s)` : ''}</span>
              </button>
            ` : ''}
            ${!multiHumanLeague ? `
              <button
                type="button"
                class="button ${isSimulatingLive ? 'light' : 'primary'} small career-live-sim-btn"
                data-action="toggle-live-calendar-sim"
                ${effectiveCanAdvance && !readyForRollover ? '' : 'disabled'}
              >
                ${icon(isSimulatingLive ? 'pause' : 'play', { size: 14 })} <span>${isSimulatingLive ? 'Pausieren' : 'Live-Simulation'}</span>
              </button>
            ` : ''}
          </div>
          ${multiHumanLeague
            ? `<div class="calendar-h2h-skip-wrap">
                ${effectiveCanAdvance && !readyForRollover ? `
                  <button
                    type="button"
                    class="button light small mp-overview-h2h-btn"
                    data-action="admin-force-next-human-matchday"
                    title="${escapeHtml(h2hBtnTitle)}"
                    ${canSkipToH2H ? '' : 'disabled'}
                  >
                    ${icon('matches', { size: 14 })} <span>${h2hAlreadyToday ? 'Heute 1v1-Spieltag' : 'Bis zum nächsten 1v1-Spieltag'}${h2hSubtitle ? ` \u00B7 ${escapeHtml(h2hSubtitle)}` : ''}</span>
                  </button>
                ` : ''}
                <p class="sim-consent-policy-note">Tagesfortschritt und Saisonergebnisse werden über die gemeinsame Synchronisationsleiste abgewickelt.</p>
              </div>`
            : `<div class="career-controls-steps">
            <button
              type="button"
              class="button light small"
              data-action="step-next-matchday"
              title="Springt direkt zum nächsten offenen Spieltag"
              ${effectiveCanAdvance && !readyForRollover ? '' : 'disabled'}
            >
              ${icon('skipForward', { size: 14 })} <span>Nächster Spieltag</span>
            </button>
            <button
              type="button"
              class="button light small"
              data-action="simulate-single-day"
              title="Simuliert genau 1 Kalendertag weiter"
              ${effectiveCanAdvance && !readyForRollover ? '' : 'disabled'}
            >
              +1 Tag
            </button>
            <button
              type="button"
              class="button light small"
              data-action="simulate-month-step"
              title="Simuliert 30 Tage im Voraus"
              ${effectiveCanAdvance && !readyForRollover ? '' : 'disabled'}
            >
              +1 Monat
            </button>
          </div>`}
        </div>
      </div>
      <div class="career-speed-selector">
        <span class="speed-label">SIMULATIONS-TEMPO:</span>
        <div class="speed-pill-group sl-sea-seg-group">
          <button type="button" class="speed-pill sl-sea-seg-btn ${simSpeedMs === 650 ? 'is-active' : ''}" data-action="set-sim-speed" data-speed="650"${effectiveCanAdvance ? '' : ' disabled'}>Normal (0.6s)</button>
          <button type="button" class="speed-pill sl-sea-seg-btn ${simSpeedMs === 300 ? 'is-active' : ''}" data-action="set-sim-speed" data-speed="300"${effectiveCanAdvance ? '' : ' disabled'}>Schnell (0.3s)</button>
          <button type="button" class="speed-pill sl-sea-seg-btn ${simSpeedMs === 100 ? 'is-active' : ''}" data-action="set-sim-speed" data-speed="100"${effectiveCanAdvance ? '' : ' disabled'}>Turbo (0.1s)</button>
        </div>
      </div>
      <div class="career-week-ribbon" role="list" aria-label="Karriere-Wochenleiste">
        ${weekStripDays}
      </div>
    </section>

    ${rolloverBannerHtml}
    ${gateBannerHtml}

    <div class="calendar-stats sl-sea-kpi-row">
      <div class="calendar-stat sl-sea-kpi-cell"><small>KALENDERSTAND (${escapeHtml(seasonLabel)})</small><strong>${new Date(`${today}T00:00:00Z`).toLocaleDateString('de-AT', { dateStyle: 'medium', timeZone: 'UTC' })}</strong></div>
      <div class="calendar-stat sl-sea-kpi-cell"><small>LIGA-FORTSCHRITT</small><strong>${completed} <i>/ ${totalFixtures} (${progressPercent}%)</i></strong></div>
      <div class="calendar-stat sl-sea-kpi-cell"><small>TRANSFERFENSTER</small><strong>${nextDeadline ? new Date(`${nextDeadline}T00:00:00Z`).toLocaleDateString('de-AT', { dateStyle: 'medium', timeZone: 'UTC' }) : '—'} <i>(${windowOpen ? 'Offen' : 'Geschlossen'})</i></strong></div>
    </div>

    <div class="calendar-layout">
      <section class="panel calendar-month sl-sea-surface">
        <div class="calendar-month-head">
          <div>
            <div class="calendar-month-title">
              <button type="button" class="calendar-nav-btn" data-action="shift-calendar-month" data-delta="-1" aria-label="Vorheriger Monat">‹</button>
              <h2>${current.toLocaleDateString('de-AT', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</h2>
              <button type="button" class="calendar-nav-btn" data-action="shift-calendar-month" data-delta="1" aria-label="Nächster Monat">›</button>
            </div>
          </div>
          <div class="calendar-legend">
            <span><i class="dot-sim"></i> CPU-Sim</span>
            <span class="legend-human"><i class="dot-human"></i> 1v1 Holo</span>
            <span><i class="dot-transfer"></i> Transfers</span>
          </div>
        </div>
        <div class="calendar-weekdays">${['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((day) => `<span>${day}</span>`).join('')}</div>
        <div class="calendar-grid">${cells}</div>
        <div class="calendar-deadline-note">
          <strong>Transferfristen &amp; Liga-Fortschritt</strong>
          <span>Sommer: 01.07.–31.08. · Winter: 01.01.–31.01. · ${completed}/${totalFixtures} Spiele (${progressPercent}%)</span>
        </div>
      </section>

      <aside class="calendar-sidebar">
        <section class="panel calendar-sim-panel sl-sea-surface">
          <div class="panel-header sl-sea-section-head"><h2>Simulation</h2><span class="sl-sea-badge ${effectiveCanAdvance ? 'is-gold' : 'is-rose'}">${effectiveCanAdvance ? 'LIGA-ADMIN' : 'NUR ADMIN'}</span></div>
          <div class="calendar-panel-body">
            ${multiHumanLeague
              ? `<div class="calendar-sync-summary">
                  <p class="sim-consent-policy-note">Tagesfortschritt läuft gemeinsam über die Synchronisationsleiste: alle Manager bereit, Timer oder Admin-Sofort-Sync.</p>
                  ${nextH2H ? `<p class="sim-consent-policy-note">Nächstes 1v1-Duell: <strong>${escapeHtml(h2hMatchupText)}</strong> (${escapeHtml(h2hDateDe)}).</p>` : ''}
                </div>`
              : `<div class="calendar-sim-field">
                  <label for="calendar-target-date">Zieldatum</label>
                  <input id="calendar-target-date" type="date" min="${escapeHtml(today)}" max="${escapeHtml(lastDate)}" value="${escapeHtml(activeDate)}"${effectiveCanAdvance ? '' : ' disabled'}>
                </div>
                <div class="calendar-sim-actions">
                  <button type="button" class="button primary" data-action="simulate-calendar"${effectiveCanAdvance ? '' : ' disabled'}>${icon('play', { size: 14 })} <span>Bis zu diesem Datum simulieren</span></button>
                  <div class="calendar-sim-quick-row">
                    <button type="button" class="button light small" data-action="simulate-single-day"${effectiveCanAdvance ? '' : ' disabled'}>+1 Tag</button>
                    <button type="button" class="button light small" data-action="step-next-matchday"${effectiveCanAdvance ? '' : ' disabled'}>Nächster Spieltag</button>
                    <button type="button" class="button light small" data-action="simulate-month-step"${effectiveCanAdvance ? '' : ' disabled'}>+1 Monat</button>
                  </div>
                  <button type="button" class="button light small" data-action="toggle-live-calendar-sim"${effectiveCanAdvance ? '' : ' disabled'}>${icon(isSimulatingLive ? 'pause' : 'skipForward', { size: 13 })} <span>${isSimulatingLive ? 'Animation stoppen' : 'Live Tag-für-Tag animieren'}</span></button>
                </div>`}
            ${!effectiveCanAdvance ? `
              <div class="host-only-box">
                Simulation gesperrt für Mitspieler. Nur der Liga-Admin (${escapeHtml(league?.adminName || 'Admin')}) darf Spieltage oder die Saison simulieren.
              </div>
            ` : ''}
          </div>
        </section>

        <section class="panel calendar-agenda sl-sea-surface">
          <div class="panel-header sl-sea-section-head">
            <h2>Ausgewählter Tag</h2>
            <span class="sl-sea-context-pill">${new Date(`${activeDate}T00:00:00Z`).toLocaleDateString('de-AT', { weekday: 'short', day: '2-digit', month: 'short', timeZone: 'UTC' })} (${escapeHtml(activeDate)})</span>
          </div>
          <div class="calendar-panel-body calendar-agenda-list">
            ${dayFixtures || '<div class="empty-state">Kein Spieltag an diesem Datum.</div>'}
          </div>
        </section>
      </aside>
    </div>

    <div class="calendar-lower-grid">
      <section class="panel calendar-open-humans sl-sea-surface">
        <div class="panel-header sl-sea-section-head"><h2>Offene Mensch-gegen-Mensch-Spiele</h2><span class="sl-sea-badge is-gold">1v1 DUELL</span></div>
        <div class="calendar-panel-body calendar-lower-list">
          ${openHumanMatches || '<div class="empty-state">Keine offenen 1v1-Spiele.</div>'}
        </div>
      </section>

      <section class="panel calendar-upcoming-panel sl-sea-surface">
        <div class="panel-header sl-sea-section-head"><h2>Nächste Spiele</h2><span class="sl-sea-context-pill">AB ${escapeHtml(today)}</span></div>
        <div class="calendar-panel-body calendar-lower-list">
          ${upcoming || '<div class="empty-state">Saison abgeschlossen.</div>'}
        </div>
      </section>
    </div>

    ${renderStandingsTable(league, { subTab: tableSubTab })}
    ${renderHallOfFamePanel(league)}
  </section>`;
}
