import { icon } from './icons.mjs';
import { calculateTeamPesStrength } from './pes-core.mjs';
import { isLeagueHost } from './squad-core.mjs';
import { renderClubCrest } from './club-crests.mjs';
import {
  buildLauncherDeepLink,
  getLobbyList,
  getManagerRoleInLobby,
  isLobbyPlayable,
  parseSpectatorEmbed,
} from './match-lobby-core.mjs';

const esc = (value = '') => String(value ?? '').replace(/[&<>"']/g, (ch) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
})[ch]);

const STATUS_META = {
  open: { label: 'WARTET AUF BEREIT', tone: 'is-open', step: 1 },
  ready: { label: 'BEIDE BEREIT', tone: 'is-ready', step: 2 },
  live: { label: 'SPIEL LÄUFT · LIVE', tone: 'is-live', step: 3 },
  result_pending: { label: 'ERGEBNIS BESTÄTIGEN', tone: 'is-pending', step: 4 },
  disputed: { label: 'STRITTIG · HOST PRÜFT', tone: 'is-disputed', step: 4 },
  completed: { label: 'ABGESCHLOSSEN', tone: 'is-completed', step: 5 },
};

function renderStatusStepper(status) {
  const step = STATUS_META[status]?.step || 1;
  const steps = [
    { num: 1, label: 'Lobby & Code' },
    { num: 2, label: 'Beide bereit' },
    { num: 3, label: 'Match läuft' },
    { num: 4, label: 'Bestätigt' },
  ];
  return `
    <ol class="ml-stepper" aria-label="Match-Ablauf">
      ${steps.map((s) => {
        const done = step > s.num || (status === 'completed' && s.num === 4);
        const active = !done && step === s.num;
        return `
          <li class="ml-step ${done ? 'is-done' : ''} ${active ? 'is-active' : ''}">
            <span class="ml-step-dot">${done ? icon('check', { size: 12 }) : s.num}</span>
            <span>${esc(s.label)}</span>
          </li>
        `;
      }).join('')}
    </ol>
  `;
}

function collectSelectableTeams(league) {
  const byId = new Map();
  for (const team of (league?.teams || [])) {
    if (team?.id && !byId.has(team.id)) {
      byId.set(team.id, { ...team, tierLabel: '' });
    }
  }
  const lowerTiersList = Array.isArray(league?.lowerTiers)
    ? league.lowerTiers
    : (league?.lowerTiers?.tiers && typeof league.lowerTiers.tiers === 'object'
      ? Object.values(league.lowerTiers.tiers)
      : []);
  for (const tier of lowerTiersList) {
    const label = tier?.name || (tier?.tier ? `Liga ${tier.tier}` : 'Unterliga');
    for (const team of (tier?.teams || [])) {
      if (team?.id && !byId.has(team.id)) {
        byId.set(team.id, { ...team, tierLabel: label });
      }
    }
  }
  return [...byId.values()];
}

function renderTeamOptions(teams, selectedId) {
  const humanTeams = teams.filter((t) => t.managerType === 'human');
  const otherTeams = teams.filter((t) => t.managerType !== 'human');
  const optionHtml = (t) => {
    const suffix = t.managerType === 'human'
      ? ` (${t.managerName || 'Manager'})`
      : t.tierLabel
        ? ` (${t.tierLabel})`
        : '';
    return `<option value="${esc(t.id)}"${t.id === selectedId ? ' selected' : ''}>${esc(t.name)}${esc(suffix)}</option>`;
  };
  const parts = [];
  if (humanTeams.length) {
    parts.push(`<optgroup label="Manager-Teams">${humanTeams.map(optionHtml).join('')}</optgroup>`);
  }
  if (otherTeams.length) {
    parts.push(`<optgroup label="Weitere Liga-Clubs">${otherTeams.map(optionHtml).join('')}</optgroup>`);
  }
  return parts.join('');
}

function renderStrengthComparisonBar(homeStrength, awayStrength) {
  const metrics = [
    { key: 'ATT', h: Number(homeStrength?.attack || 78), a: Number(awayStrength?.attack || 78) },
    { key: 'MID', h: Number(homeStrength?.midfield || 78), a: Number(awayStrength?.midfield || 78) },
    { key: 'DEF', h: Number(homeStrength?.defense || 78), a: Number(awayStrength?.defense || 78) },
  ];
  return `
    <div class="ml-strength-compare" aria-label="Teamstärken-Vergleich">
      ${metrics.map((m) => {
        const total = Math.max(1, m.h + m.a);
        const homePct = Math.round((m.h / total) * 100);
        const awayPct = 100 - homePct;
        return `
          <div class="ml-compare-row">
            <strong class="ml-compare-num is-home ${m.h >= m.a ? 'is-lead' : ''}">${m.h}</strong>
            <div class="ml-compare-bar-wrap">
              <div class="ml-compare-track">
                <span class="ml-compare-fill is-home" style="width:${homePct}%"></span>
                <span class="ml-compare-fill is-away" style="width:${awayPct}%"></span>
              </div>
              <span class="ml-compare-label">${m.key}</span>
            </div>
            <strong class="ml-compare-num is-away ${m.a > m.h ? 'is-lead' : ''}">${m.a}</strong>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

function renderTeamSlotCard({
  league,
  teamObj,
  side,
  teamName,
  managerName,
  teamId,
  lobby,
  strength,
  isOnline,
  activeManagerTeamId,
  isAdmin,
  isPlayable,
  isCpuSlot = false,
}) {
  const isHome = side === 'home';
  const joined = Boolean(lobby.joined?.[side]);
  const ready = Boolean(lobby.ready?.[side]);
  const isHost = lobby.hostSide === side;
  const role = getManagerRoleInLobby(lobby, activeManagerTeamId);
  const isMe = role === side;
  const isOtherParticipant = (side === 'home' && role === 'away') || (side === 'away' && role === 'home');
  const canToggleReady = isPlayable && (isMe || isAdmin || (isCpuSlot && isOtherParticipant)) && lobby.status !== 'completed';
  const crestTarget = teamObj || { id: teamId, name: teamName };

  return `
    <article class="ml-player-slot ml-arena-slot ${isHome ? 'is-home' : 'is-away'} ${ready ? 'is-ready' : ''} ${isHost ? 'is-host-pc' : ''}" data-testid="lobby-slot-${side}">
      <div class="ml-slot-top">
        <div class="ml-slot-badges">
          <span class="ml-side-tag">${isHome ? 'HEIM' : 'GAST'}</span>
          ${isHost ? '<span class="ml-host-badge">HOST</span>' : ''}
        </div>
        <span class="ml-presence-dot ${isOnline || joined ? 'is-online' : ''}">${isOnline ? 'Online' : joined ? 'In Lobby' : 'Offen'}</span>
      </div>

      <div class="ml-slot-club-row">
        <div class="ml-slot-crest">${renderClubCrest(crestTarget, { league, size: 48 })}</div>
        <div class="ml-slot-identity">
          <h3>${esc(teamName)}</h3>
          <p>${esc(managerName)} · ${esc(strength.formation)} · <strong>OVR ${strength.overall}</strong></p>
        </div>
      </div>

      <div class="ml-slot-footer">
        <span class="ml-ready-pill ${ready ? 'is-ready' : ''}">
          ${ready ? `${icon('check', { size: 13 })} Bereit` : 'Wartet auf Bereit'}
        </span>
        ${canToggleReady ? `
          <button
            type="button"
            class="button ${ready ? 'light' : 'primary'} small"
            data-action="toggle-match-lobby-ready"
            data-lobby-id="${esc(lobby.id)}"
            data-side="${side}"
          >
            ${ready ? 'Bereit aufheben' : (isMe ? 'Ich bin bereit' : `${isHome ? 'Heim' : 'Gast'} bereit`)}
          </button>
        ` : ''}
      </div>
    </article>
  `;
}

export function renderMatchLobbyView({
  league,
  players = [],
  activeManagerTeamId = '',
  selectedLobbyId = '',
  onlineManagerIds = [],
  serverOrigin = 'http://127.0.0.1:3000',
  hostname = 'localhost',
} = {}) {
  if (!league) {
    return `
      <section class="panel empty-wide">
        <h2>Noch keine Liga aktiv.</h2>
        <p>Erstelle zuerst eure Liga im Setup, um 1v1-Online-Lobbies mit Raumcode, Parsec-Hostwahl und Ergebnis-Bestätigung zu starten.</p>
        <button type="button" class="button primary" data-view="setup">Zum Liga-Setup</button>
      </section>
    `;
  }

  const lobbies = getLobbyList(league);
  const activeLobby = lobbies.find((l) => l.id === selectedLobbyId)
    || lobbies.find((l) => l.status !== 'completed')
    || lobbies[0]
    || null;

  const isAdmin = isLeagueHost(league, activeManagerTeamId);
  const activeLobbyPlayable = Boolean(activeLobby && isLobbyPlayable(league, activeLobby));
  const selectableTeams = collectSelectableTeams(league);
  const teamsById = new Map(selectableTeams.map((t) => [t.id, t]));
  const currentDate = league.currentDate || '';

  const openHumanFixtures = (league.schedule || [])
    .filter((fixture) => {
      if (!fixture || fixture.status === 'completed') return false;
      const home = teamsById.get(fixture.homeId);
      const away = teamsById.get(fixture.awayId);
      return home?.managerType === 'human' && away?.managerType === 'human';
    })
    .sort((a, b) => {
      const aToday = a.date === currentDate ? 0 : 1;
      const bToday = b.date === currentDate ? 0 : 1;
      if (aToday !== bToday) return aToday - bToday;
      const dateCmp = String(a.date || '').localeCompare(String(b.date || ''));
      if (dateCmp !== 0) return dateCmp;
      return (a.round || 0) - (b.round || 0);
    })
    .slice(0, 12);

  const nextManagerFixture = activeManagerTeamId
    ? (league.schedule || [])
      .filter((fixture) => fixture
        && fixture.status !== 'completed'
        && (fixture.homeId === activeManagerTeamId || fixture.awayId === activeManagerTeamId))
      .sort((a, b) => {
        const aToday = a.date === currentDate ? 0 : 1;
        const bToday = b.date === currentDate ? 0 : 1;
        if (aToday !== bToday) return aToday - bToday;
        const dateCmp = String(a.date || '').localeCompare(String(b.date || ''));
        if (dateCmp !== 0) return dateCmp;
        return (a.round || 0) - (b.round || 0);
      })[0] || null
    : null;

  const humanTeams = selectableTeams.filter((t) => t.managerType === 'human');
  const defaultHomeId = (activeManagerTeamId && teamsById.has(activeManagerTeamId))
    ? activeManagerTeamId
    : (humanTeams[0]?.id || selectableTeams[0]?.id || '');
  const defaultAwayId = humanTeams.find((t) => t.id !== defaultHomeId)?.id
    || selectableTeams.find((t) => t.id !== defaultHomeId)?.id
    || '';

  const lobbyListHtml = lobbies.length ? lobbies.map((l) => {
    const meta = STATUS_META[l.status] || STATUS_META.open;
    const specCount = (l.spectatorIds || []).length;
    const isSelected = activeLobby?.id === l.id;
    const modeLabel = l.isFriendly || !l.fixtureId ? 'Freies 1v1' : (l.round ? `ST ${l.round}` : 'Liga');
    return `
      <button
        type="button"
        class="ml-lobby-row ${isSelected ? 'is-selected' : ''}"
        data-action="select-match-lobby"
        data-lobby-id="${esc(l.id)}"
      >
        <div class="ml-lobby-row-top">
          <code class="ml-code-chip">${esc(l.code)}</code>
          <span class="ml-status-badge ${meta.tone}">${esc(meta.label)}</span>
        </div>
        <strong>${esc(l.homeTeamName)} <i>vs</i> ${esc(l.awayTeamName)}</strong>
        <small>
          ${modeLabel} · Host: ${l.hostSide === 'away' ? esc(l.awayManagerName) : esc(l.homeManagerName)}
          ${l.finalScore ? ` · ${l.finalScore.home}:${l.finalScore.away}` : ''}
          ${specCount ? ` · ${specCount} Zuschauer` : ''}
        </small>
      </button>
    `;
  }).join('') : '<div class="ml-empty-list">Noch keine aktive 1v1-Lobby — erstelle rechts ein Match oder öffne ein Ligaspiel.</div>';

  let roomHtml = '';
  if (activeLobby) {
    const meta = STATUS_META[activeLobby.status] || STATUS_META.open;
    const role = getManagerRoleInLobby(activeLobby, activeManagerTeamId);
    const isParticipant = role === 'home' || role === 'away';
    const homeTeamObj = teamsById.get(activeLobby.homeTeamId);
    const awayTeamObj = teamsById.get(activeLobby.awayTeamId);
    const homeIsCpu = Boolean(homeTeamObj && homeTeamObj.managerType !== 'human');
    const awayIsCpu = Boolean(awayTeamObj && awayTeamObj.managerType !== 'human');
    const homeStrength = calculateTeamPesStrength(activeLobby.homeTeamId, league, players);
    const awayStrength = calculateTeamPesStrength(activeLobby.awayTeamId, league, players);
    const bothReady = Boolean(activeLobbyPlayable && activeLobby.ready?.home && activeLobby.ready?.away);
    const launcherUrl = buildLauncherDeepLink(activeLobby, activeManagerTeamId, serverOrigin);
    const specEmbed = parseSpectatorEmbed(activeLobby.spectatorUrl, hostname);
    const spectators = (activeLobby.spectatorIds || []).map((id) => {
      const t = teamsById.get(id);
      return t ? `${t.managerName || t.name} (${t.name})` : id;
    });
    const hostManagerName = activeLobby.hostSide === 'away' ? activeLobby.awayManagerName : activeLobby.homeManagerName;
    const proposal = activeLobby.resultProposal;
    const otherSide = role === 'home' ? 'away' : 'home';
    const otherIsUncontrolledCpu = Boolean(
      isParticipant
      && ((otherSide === 'home' && homeIsCpu) || (otherSide === 'away' && awayIsCpu))
      && !activeLobby.guestControllers?.[otherSide],
    );
    const canConfirmProposal = Boolean(
      proposal
      && activeLobby.status === 'result_pending'
      && ((role === 'home' && !proposal.confirmedBy?.home)
        || (role === 'away' && !proposal.confirmedBy?.away)
        || otherIsUncontrolledCpu
        || isAdmin),
    );
    const isFriendlyLobby = Boolean(activeLobby.isFriendly || !activeLobby.fixtureId);

    roomHtml = `
      <section class="panel ml-room ml-broadcast-arena" data-testid="active-match-lobby" data-lobby-code="${esc(activeLobby.code)}">
        <header class="ml-room-head">
          <div>
            <div class="ml-room-kicker">
              <span class="ml-status-badge ${meta.tone}">${esc(meta.label)}</span>
              ${isFriendlyLobby ? '<span>FREIES 1v1</span>' : (activeLobby.round ? `<span>SPIELTAG ${activeLobby.round}</span>` : '<span>1v1 LIGA-MATCH</span>')}
              ${activeLobby.date ? `<span>· ${esc(activeLobby.date)}</span>` : ''}
            </div>
            <h2>${esc(activeLobby.homeTeamName)} <span>vs</span> ${esc(activeLobby.awayTeamName)}</h2>
          </div>

          <div class="ml-code-box">
            <small>RAUMCODE</small>
            <div class="ml-code-actions">
              <strong class="ml-code-value" data-testid="lobby-room-code">${esc(activeLobby.code)}</strong>
              <button type="button" class="button light small" data-action="copy-lobby-code" data-code="${esc(activeLobby.code)}">${icon('copy', { size: 13 })} <span>Kopieren</span></button>
              ${role === 'none' && activeLobby.status !== 'completed' ? `
                <button type="button" class="button primary small" data-action="spectate-match-lobby" data-lobby-id="${esc(activeLobby.id)}">
                  ${icon('eye', { size: 13 })} <span>Zuschauen</span>
                </button>
              ` : role === 'spectator' ? `
                <button type="button" class="button light small" data-action="leave-match-lobby" data-lobby-id="${esc(activeLobby.id)}">Beenden</button>
              ` : ''}
            </div>
          </div>
        </header>

        ${renderStatusStepper(activeLobby.status)}

        <!-- Symmetric Broadcast Matchday Arena -->
        <div class="ml-slots-grid ml-arena-grid">
          ${renderTeamSlotCard({
            league,
            teamObj: homeTeamObj,
            side: 'home',
            teamName: activeLobby.homeTeamName,
            managerName: activeLobby.homeManagerName,
            teamId: activeLobby.homeTeamId,
            lobby: activeLobby,
            strength: homeStrength,
            isOnline: onlineManagerIds.includes(activeLobby.homeTeamId),
            activeManagerTeamId,
            isAdmin,
            isPlayable: activeLobbyPlayable,
            isCpuSlot: homeIsCpu,
          })}
          ${renderTeamSlotCard({
            league,
            teamObj: awayTeamObj,
            side: 'away',
            teamName: activeLobby.awayTeamName,
            managerName: activeLobby.awayManagerName,
            teamId: activeLobby.awayTeamId,
            lobby: activeLobby,
            strength: awayStrength,
            isOnline: onlineManagerIds.includes(activeLobby.awayTeamId),
            activeManagerTeamId,
            isAdmin,
            isPlayable: activeLobbyPlayable,
            isCpuSlot: awayIsCpu,
          })}
        </div>

        <!-- ATT / MID / DEF Segmented Telemetry Comparison -->
        ${renderStrengthComparisonBar(homeStrength, awayStrength)}

        <!-- Compact Host Switch & Launch Actions -->
        <div class="ml-host-bar">
          <div class="ml-host-info">
            <strong>Lobby-Host: ${esc(hostManagerName)}</strong>
            <small>Koordiniert Bereitschaft, Parsec-Link &amp; Ergebnis — startet kein FIFA-Online-Spiel.</small>
          </div>
          ${activeLobbyPlayable && (isParticipant || isAdmin) && activeLobby.status !== 'completed' ? `
            <div class="ml-host-switch" role="group" aria-label="Match-Host wählen">
              <button
                type="button"
                class="ml-seg-btn ${activeLobby.hostSide === 'home' ? 'is-active' : ''}"
                data-action="set-lobby-host-side"
                data-lobby-id="${esc(activeLobby.id)}"
                data-host-side="home"
              >Heim (${esc(activeLobby.homeManagerName)})</button>
              <button
                type="button"
                class="ml-seg-btn ${activeLobby.hostSide === 'away' ? 'is-active' : ''}"
                data-action="set-lobby-host-side"
                data-lobby-id="${esc(activeLobby.id)}"
                data-host-side="away"
              >Gast (${esc(activeLobby.awayManagerName)})</button>
            </div>
          ` : ''}
        </div>

        <div class="ml-launch-panel">
          <div class="ml-launch-head">
            <div>
              <span class="sl-kicker">MATCH-STEUERUNG &amp; EXPORTE</span>
              <h3>Anpfiff &amp; Links</h3>
            </div>
            <div class="ml-launch-cta-row">
              ${activeLobby.status !== 'completed' && activeLobbyPlayable && (isParticipant || isAdmin) ? `
                <button
                  type="button"
                  class="button primary"
                  data-action="start-match-lobby"
                  data-lobby-id="${esc(activeLobby.id)}"
                  ${bothReady ? '' : 'disabled'}
                  title="${bothReady ? 'Match im Lobby-Status starten' : 'Erst verfügbar, wenn beide Manager bereit sind'}"
                >
                  ${icon('play', { size: 14 })} <span>${activeLobby.status === 'live' ? 'Match läuft (LIVE)' : 'Anpfiff starten'}</span>
                </button>
              ` : ''}
              ${activeLobby.parsecLink && activeLobbyPlayable ? `
                <a class="button light small" href="${esc(activeLobby.parsecLink)}" target="_blank" rel="noopener noreferrer">
                  ${icon('matches', { size: 13 })} <span>Parsec</span>
                </a>
              ` : ''}
              ${activeLobbyPlayable ? `<a class="button light small" href="${esc(launcherUrl)}" title="Öffnet den konfigurierten Super League Launcher">
                ${icon('hijack', { size: 13 })} <span>Launcher</span>
              </a>` : ''}
              <button type="button" class="button light small" data-action="download-match-squad-pack" data-lobby-id="${esc(activeLobby.id)}">
                ${icon('download', { size: 13 })} <span>Squad JSON</span>
              </button>
              <a class="button light small" href="/api/career/export-fifa16?lobby=${encodeURIComponent(activeLobby.code)}&amp;download=1" title="Exportiert teams.txt, players.txt &amp; teamplayerlinks.txt für RDBM 16">
                ${icon('fileText', { size: 13 })} <span>FIFA 16 Export</span>
              </a>
            </div>
          </div>

          ${activeLobbyPlayable && (isParticipant || isAdmin) && activeLobby.status !== 'completed' ? `
            <form class="ml-links-form" data-lobby-links-form="${esc(activeLobby.id)}">
              <label class="ml-field">
                <span>Parsec Einladungs-Link</span>
                <input type="text" name="parsecLink" value="${esc(activeLobby.parsecLink)}" placeholder="https://parsec.app/g/... oder parsec://...">
              </label>
              <label class="ml-field">
                <span>Zuschauer-Stream (Discord / YouTube / Twitch)</span>
                <input type="text" name="spectatorUrl" value="${esc(activeLobby.spectatorUrl)}" placeholder="https://discord.gg/... oder Stream-Link">
              </label>
              <button type="submit" class="button light small">Speichern</button>
            </form>
          ` : ''}

          <div class="ml-spectator-bar">
            <div class="ml-spectator-meta">
              <span>${icon('eye', { size: 14 })} <strong>Zuschauer (${spectators.length}):</strong></span>
              <span>${spectators.length ? esc(spectators.join(' · ')) : 'Offen für alle Liga-Manager per Raumcode.'}</span>
            </div>
            ${specEmbed ? `
              <a class="button primary small" href="${esc(specEmbed.externalUrl)}" target="_blank" rel="noopener noreferrer">
                ${icon('play', { size: 13 })} <span>${esc(specEmbed.label)} öffnen</span>
              </a>
            ` : ''}
          </div>
          ${specEmbed?.embedUrl ? `
            <div class="ml-embed-frame-wrap">
              <iframe
                src="${esc(specEmbed.embedUrl)}"
                title="Live-Stream ${esc(activeLobby.homeTeamName)} vs ${esc(activeLobby.awayTeamName)}"
                allow="autoplay; fullscreen; picture-in-picture"
                allowfullscreen
              ></iframe>
            </div>
          ` : ''}
        </div>

        <!-- Dual-Confirmed Result Box -->
        <div class="ml-result-panel" data-testid="lobby-result-panel">
          <div class="ml-result-head">
            <div>
              <span class="sl-kicker">ERGEBNIS-TRACKING · DOPPELBESTÄTIGUNG</span>
              <h3>${isFriendlyLobby ? 'Endstand in der Match-Historie speichern' : 'Endstand in die Liga übernehmen'}</h3>
            </div>
            ${activeLobby.status === 'completed' && activeLobby.finalScore ? `
              <span class="ml-final-score-pill">${isFriendlyLobby ? 'FREUNDSCHAFTSSPIEL' : 'OFFIZIELL'}: ${activeLobby.finalScore.home} : ${activeLobby.finalScore.away}</span>
            ` : ''}
          </div>

          ${!activeLobbyPlayable && activeLobby.status !== 'completed' ? '<p class="ml-stale-lobby-note">Diese Lobby ist nicht mehr aktiv.</p>' : ''}
          ${activeLobby.status === 'completed' ? `
            <p class="ml-result-done">
              ${icon('check', { size: 15 })} Ergebnis <strong>${esc(activeLobby.homeTeamName)} ${activeLobby.finalScore?.home ?? 0} : ${activeLobby.finalScore?.away ?? 0} ${esc(activeLobby.awayTeamName)}</strong> ${isFriendlyLobby ? 'wurde als freies 1v1-Online-Match bestätigt und in der Match-Historie gespeichert.' : 'wurde bestätigt und in Ligatabelle, Spielplan &amp; NewsHub gespeichert.'}
              ${proposal?.scorersNote ? `<br><small>Torschützen / Notiz: ${esc(proposal.scorersNote)}</small>` : ''}
            </p>
          ` : `
            ${proposal ? `
              <div class="ml-proposal-box ${activeLobby.status === 'disputed' ? 'is-disputed' : ''}">
                <div>
                  <strong>Vorgeschlagener Endstand: ${esc(activeLobby.homeTeamName)} ${proposal.homeScore} : ${proposal.awayScore} ${esc(activeLobby.awayTeamName)}</strong>
                  <small>Eingereicht von ${esc(proposal.submittedByName)}${proposal.scorersNote ? ` · ${esc(proposal.scorersNote)}` : ''}</small>
                  ${activeLobby.disputeNote ? `<small class="ml-dispute-text">Anfechtung: ${esc(activeLobby.disputeNote)}</small>` : ''}
                </div>
                <div class="ml-proposal-actions">
                  ${activeLobbyPlayable && canConfirmProposal ? `
                    <button type="button" class="button primary small" data-action="confirm-lobby-result" data-lobby-id="${esc(activeLobby.id)}">
                      ${icon('check', { size: 13 })} <span>Ergebnis bestätigen</span>
                    </button>
                  ` : ''}
                  ${activeLobbyPlayable && isParticipant && activeLobby.status === 'result_pending' ? `
                    <button type="button" class="button danger-ghost small" data-action="dispute-lobby-result" data-lobby-id="${esc(activeLobby.id)}">
                      ${icon('close', { size: 13 })} <span>Anfechten</span>
                    </button>
                  ` : ''}
                </div>
              </div>
            ` : ''}

            ${activeLobbyPlayable && (isParticipant || isAdmin) ? `
              <form class="ml-score-form" data-lobby-score-form="${esc(activeLobby.id)}">
                <div class="ml-score-inputs">
                  <label>
                    <span>${esc(activeLobby.homeTeamName)}</span>
                    <input type="number" name="homeScore" min="0" max="99" required value="${proposal ? proposal.homeScore : ''}" placeholder="0">
                  </label>
                  <span class="ml-score-colon">:</span>
                  <label>
                    <span>${esc(activeLobby.awayTeamName)}</span>
                    <input type="number" name="awayScore" min="0" max="99" required value="${proposal ? proposal.awayScore : ''}" placeholder="0">
                  </label>
                  <label class="ml-scorers-field">
                    <span>Torschützen / Notiz (optional)</span>
                    <input type="text" name="scorersNote" value="${esc(proposal?.scorersNote || '')}" placeholder="z. B. Mbappé 14', 68' · Saka 52'">
                  </label>
                </div>
                <button type="submit" class="button primary small">
                  ${icon('send', { size: 13 })} <span>${proposal ? 'Gegenvorschlag senden' : 'Endstand melden'}</span>
                </button>
              </form>
            ` : ''}

            ${activeLobbyPlayable && isAdmin && activeLobby.status === 'disputed' ? `
              <form class="ml-score-form is-host-resolve" data-lobby-resolve-form="${esc(activeLobby.id)}">
                <strong>Liga-Host Entscheidung (strittiges Match auflösen):</strong>
                <div class="ml-score-inputs">
                  <label><span>${esc(activeLobby.homeTeamName)}</span><input type="number" name="homeScore" min="0" max="99" required value="${proposal?.homeScore ?? 0}"></label>
                  <span class="ml-score-colon">:</span>
                  <label><span>${esc(activeLobby.awayTeamName)}</span><input type="number" name="awayScore" min="0" max="99" required value="${proposal?.awayScore ?? 0}"></label>
                </div>
                <button type="submit" class="button primary small">Verbindlich festlegen</button>
              </form>
            ` : ''}
          `}
        </div>
      </section>
    `;
  } else {
    roomHtml = `
      <section class="panel ml-room ml-room-empty ml-broadcast-arena">
        <span class="sl-kicker">MATCHDAY ARENA · 1v1 ONLINE-SYNC</span>
        <h2>Bereit für euer nächstes 1v1-Match?</h2>
        <p>Öffne unten ein offenes Ligaspiel oder erstelle rechts ein freies 1v1-Match. Die Lobby synchronisiert Bereitschaft, Parsec-Link und Ergebnis; sie startet kein FIFA-Online-Spiel.</p>
        ${openHumanFixtures.length ? `
          <div class="ml-upcoming-pick">
            <h4>Offene 1v1-Ligaspiele (${openHumanFixtures.length})</h4>
            ${openHumanFixtures.slice(0, 6).map((f) => {
              const h = teamsById.get(f.homeId);
              const a = teamsById.get(f.awayId);
              const isToday = f.date === currentDate;
              return `
                <div class="ml-fixture-pick-row">
                  <div class="ml-fixture-pick-main">
                    <div class="ml-fixture-crests">
                      ${h ? renderClubCrest(h, { league, size: 22 }) : ''}
                      <strong>${isToday ? '<span class="ml-status-badge is-ready">HEUTE</span> ' : ''}${esc(h?.name || f.homeId)} vs ${esc(a?.name || f.awayId)}</strong>
                      ${a ? renderClubCrest(a, { league, size: 22 }) : ''}
                    </div>
                    <small>ST ${f.round} · ${esc(f.date)} · ${esc(h?.managerName || '')} vs ${esc(a?.managerName || '')}</small>
                  </div>
                  <button type="button" class="button primary small" data-action="create-match-lobby-fixture" data-fixture-id="${esc(f.id)}">Lobby öffnen</button>
                </div>
              `;
            }).join('')}
          </div>
        ` : ''}
      </section>
    `;
  }

  const nextManagerFixtureHtml = nextManagerFixture ? (() => {
    const h = teamsById.get(nextManagerFixture.homeId);
    const a = teamsById.get(nextManagerFixture.awayId);
    const isToday = nextManagerFixture.date === currentDate;
    return `
      <section class="panel ml-side-card">
        <div class="panel-header">
          <h2>Dein nächstes Ligaspiel</h2>
          <span>${isToday ? 'HEUTE' : `ST ${nextManagerFixture.round || '-'}`}</span>
        </div>
        <div class="ml-fixture-pick-row">
          <div class="ml-fixture-pick-main">
            <div class="ml-fixture-crests">
              ${h ? renderClubCrest(h, { league, size: 20 }) : ''}
              <strong>${esc(h?.name || nextManagerFixture.homeId)} vs ${esc(a?.name || nextManagerFixture.awayId)}</strong>
              ${a ? renderClubCrest(a, { league, size: 20 }) : ''}
            </div>
            <small>${esc(nextManagerFixture.date || '')} · Auch gegen Freund spielbar</small>
          </div>
          <button type="button" class="button primary small" data-action="create-match-lobby-fixture" data-fixture-id="${esc(nextManagerFixture.id)}">Öffnen</button>
        </div>
      </section>
    `;
  })() : '';

  const sidebarFixturesHtml = openHumanFixtures.length ? openHumanFixtures.map((f) => {
    const h = teamsById.get(f.homeId);
    const a = teamsById.get(f.awayId);
    const isToday = f.date === currentDate;
    return `
      <div class="ml-fixture-pick-row">
        <div class="ml-fixture-pick-main">
          <div class="ml-fixture-crests">
            ${h ? renderClubCrest(h, { league, size: 18 }) : ''}
            <strong>${isToday ? '<span class="ml-status-badge is-ready">HEUTE</span> ' : ''}${esc(h?.name || f.homeId)} vs ${esc(a?.name || f.awayId)}</strong>
            ${a ? renderClubCrest(a, { league, size: 18 }) : ''}
          </div>
          <small>ST ${f.round} · ${esc(f.date)}</small>
        </div>
        <button type="button" class="button light small" data-action="create-match-lobby-fixture" data-fixture-id="${esc(f.id)}">Öffnen</button>
      </div>
    `;
  }).join('') : '<p class="ml-empty-list">Keine offenen 1v1-Ligaspiele — nutze jederzeit das freie 1v1-Match.</p>';

  return `
    <section class="ml-page ml-broadcast-page" data-testid="online-lobby-page">
      <header class="page-heading ml-page-head">
        <div>
          <div class="eyebrow">BROADCAST MATCHDAY ARENA · 1v1 ONLINE-LOBBY</div>
          <h1>1v1 Match-Lobby</h1>
        </div>
        <form class="ml-join-code-form" data-lobby-join-form="1">
          <input type="text" name="code" placeholder="Raumcode (z. B. SL-7K3Q)" maxlength="10" aria-label="Raumcode eingeben" required>
          <button type="submit" class="button primary small">${icon('arrowRight', { size: 14 })} <span>Beitreten</span></button>
        </form>
      </header>

      <div class="ml-workspace ml-arena-layout">
        <div class="ml-main-col">
          ${roomHtml}

          <section class="panel ml-fixtures-deck">
            <div class="panel-header">
              <h2>Offene 1v1-Ligaspiele</h2>
              <span>${openHumanFixtures.length} OFFEN</span>
            </div>
            <div class="ml-fixtures-grid">
              ${sidebarFixturesHtml}
            </div>
          </section>
        </div>

        <aside class="ml-sidebar-col">
          ${nextManagerFixtureHtml}

          <section class="panel ml-side-card ml-create-panel">
            <div class="panel-header">
              <h2>Freies 1v1-Match erstellen</h2>
              <span>SOFORT</span>
            </div>
            <form class="ml-create-form" data-lobby-create-form="1">
              <div class="ml-create-pair">
                <label class="ml-field">
                  <span>Heimteam</span>
                  <select name="homeTeamId" required>
                    ${renderTeamOptions(selectableTeams, defaultHomeId)}
                  </select>
                </label>
                <label class="ml-field">
                  <span>Gastteam</span>
                  <select name="awayTeamId" required>
                    ${renderTeamOptions(selectableTeams, defaultAwayId)}
                  </select>
                </label>
              </div>
              <div class="ml-create-pair">
                <label class="ml-field">
                  <span>Host-Seite</span>
                  <select name="hostSide">
                    <option value="home">Heim hostet</option>
                    <option value="away">Gast hostet</option>
                  </select>
                </label>
                <label class="ml-field">
                  <span>Parsec-Link (optional)</span>
                  <input type="text" name="parsecLink" placeholder="https://parsec.app/g/...">
                </label>
              </div>
              <button type="submit" class="button primary small">
                ${icon('matches', { size: 14 })} <span>1v1 Lobby erstellen</span>
              </button>
            </form>
          </section>

          <section class="panel ml-side-card ml-list-panel">
            <div class="panel-header">
              <h2>Aktive &amp; letzte Lobbies</h2>
              <span>${lobbies.length}</span>
            </div>
            <div class="ml-lobby-list">${lobbyListHtml}</div>
          </section>
        </aside>
      </div>
    </section>
  `;
}
