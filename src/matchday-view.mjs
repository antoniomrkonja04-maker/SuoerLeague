import { getMatchdayState } from './matchday-core.mjs';

const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
})[char]);

function renderMatchup(league, fixture) {
  const home = league.teams.find((team) => team.id === fixture.homeId);
  const away = league.teams.find((team) => team.id === fixture.awayId);
  return `${escapeHtml(home?.name || fixture.homeId)} <span class="matchday-vs">vs</span> ${escapeHtml(away?.name || fixture.awayId)}`;
}

export function renderMatchdayCard(league, managerTeamId) {
  const matchday = getMatchdayState(league, managerTeamId);
  const currentFixture = matchday.fixture && matchday.isToday;
  const kickoffLabel = matchday.isToday ? 'HEUTE · MATCHDAY' : 'NÄCHSTER SPIELTAG';
  const dateLabel = matchday.fixture?.date || league?.currentDate || '';
  const matchup = matchday.fixture ? renderMatchup(league, matchday.fixture) : '';

  let actionHtml = '<p class="matchday-empty">Kein offenes Spiel heute — alle Saisonspiele abgeschlossen.</p>';
  if (matchday.fixture && !currentFixture) {
    actionHtml = '<p class="matchday-empty">Kein offenes Spiel heute. Die nächste Partie startet am angezeigten Spieltag.</p>';
  } else if (currentFixture && matchday.canOpenLobby) {
    actionHtml = `
      <button type="button" class="button primary small" data-action="create-match-lobby-fixture" data-fixture-id="${escapeHtml(matchday.fixture.id)}">Manager-Lobby öffnen</button>
      <p class="matchday-netplay-note">Die Lobby koordiniert Bereitschaft und Ergebnis; sie startet kein FIFA-Online-Spiel.</p>
    `;
  } else if (currentFixture && matchday.canSimulate) {
    actionHtml = `<button type="button" class="button primary small" data-action="open-live-match" data-fixture-id="${escapeHtml(matchday.fixture.id)}">In-App-Match simulieren</button>`;
  }

  const statusTone = currentFixture ? 'is-gold' : 'is-steel';

  return `
    <section class="widget-card is-matchday matchday-card sl-sea-matchday ${currentFixture ? 'is-today-active' : ''}" aria-label="Matchday" data-testid="matchday-card">
      <div class="widget-card-header sl-md-head">
        <div class="widget-card-title sl-md-title-wrap">
          <span class="widget-badge sl-sea-badge ${statusTone}">MATCHDAY</span>
          <h3>${currentFixture ? 'Dein Spieltag' : 'Spieltag im Blick'}</h3>
        </div>
        <span class="matchday-date sl-sea-context-pill">${escapeHtml(kickoffLabel)} · ${escapeHtml(dateLabel)}</span>
      </div>
      <div class="widget-card-body matchday-card-body">
        ${matchday.fixture ? `<p class="matchday-matchup">${matchup}</p>` : ''}
        <div class="sl-md-actions">${actionHtml}</div>
      </div>
    </section>
  `.trim();
}
