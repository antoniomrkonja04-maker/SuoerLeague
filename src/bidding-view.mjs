import { icon } from './icons.mjs';
import { renderClubCrest } from './club-crests.mjs';
import { renderPlayerPortrait } from './player-faces.mjs';
import {
  BIDDING_PROMISED_ROLES,
  evaluateContractDemand,
  getBidderCountForPlayer,
  getBiddingAvailableBudget,
  getPlayerDemandProfile,
} from './bidding-core.mjs';
import { CAREER_PHASES, inferCareerPhase } from './career-phase-core.mjs';
import { normalizeLeagueConfig } from './league-core.mjs';
import { getTeamFinanceSummary } from './mail-finance-agent.mjs';
import { isLeagueHost } from './squad-core.mjs';
import { renderOdometerCounter } from './react-bits-fx.mjs';
import { getCollectorCardTier, isHolo90Rating } from './superdesign-ui.mjs';
import { calculatePlayerMarketValue, normalizeCanonicalPosition } from './transfer-core.mjs';

const esc = (value = '') => String(value ?? '').replace(/[&<>"']/g, (ch) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
})[ch]);

const fmtMoney = (val, decimals = 1) => `${Number(val || 0).toFixed(decimals)} Mio. €`;

export function formatCountdownMs(remainingMs = 0) {
  const totalSec = Math.max(0, Math.floor(Number(remainingMs || 0) / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

function matchesPositionFilter(posRaw = '', filter = 'all', player = null) {
  if (!filter || filter === 'all') return true;
  if (filter === 'WONDERKID' || filter === 'U21') {
    const age = Number(player?.age) || 25;
    return Boolean(player?.isGeneratedTalent) || age <= 21;
  }
  const pos = normalizeCanonicalPosition(posRaw || 'CM');
  if (filter === 'GK') return pos === 'GK';
  if (filter === 'DEF') return ['CB', 'LB', 'RB'].includes(pos);
  if (filter === 'MID') return ['DM', 'CM', 'CAM'].includes(pos);
  if (filter === 'ATT') return ['LW', 'RW', 'ST'].includes(pos);
  return true;
}

function collectUncontractedPlayers(league, players = []) {
  const pickedIds = new Set((league?.draft?.picks ?? []).map((p) => p?.playerId).filter(Boolean));
  const byId = new Map();
  for (const list of [players, league?.freeAgents, league?.customPlayers]) {
    if (!Array.isArray(list)) continue;
    for (const p of list) {
      if (!p?.id || pickedIds.has(p.id) || byId.has(p.id)) continue;
      byId.set(p.id, p);
    }
  }
  return [...byId.values()].sort((a, b) => (Number(b.rating) || 0) - (Number(a.rating) || 0) || String(a.name || '').localeCompare(String(b.name || '')));
}

function resolveMoodBadgeMeta(mood = 'NEGOTIABLE') {
  if (mood === 'ATTRACTION') {
    return { cls: 'is-attraction', label: 'Sofort attraktiv' };
  }
  if (mood === 'BELOW_FLOOR') {
    return { cls: 'is-below', label: 'Unter Schmerzgrenze' };
  }
  return { cls: 'is-negotiable', label: 'Verhandelbar' };
}

function renderFilterPills(activeFilter, actionName, { includeWonderkid = false } = {}) {
  const options = [
    { id: 'all', label: 'Alle' },
    { id: 'GK', label: 'Torwart' },
    { id: 'DEF', label: 'Abwehr' },
    { id: 'MID', label: 'Mittelfeld' },
    { id: 'ATT', label: 'Sturm & Flügel' },
    includeWonderkid
      ? { id: 'WONDERKID', label: 'Wunderkinder & U21' }
      : { id: 'U21', label: 'U21 & Talente' },
  ];
  return options.map((opt) => `
    <button
      type="button"
      class="sd-seg-pill ${activeFilter === opt.id ? 'is-active' : ''}"
      data-action="${esc(actionName)}"
      data-filter="${esc(opt.id)}"
    >${esc(opt.label)}</button>
  `).join('');
}

function renderRatingMedallion(rating = 75, { compact = true } = {}) {
  const ovr = Number(rating) || 75;
  const isHolo = isHolo90Rating(ovr);
  const tier = isHolo ? 'holo-90' : getCollectorCardTier(ovr);
  return `
    <span class="sd-ovr-medallion ${compact ? 'is-sm' : ''} ${isHolo ? 'is-holo-medallion' : `is-tier-${tier}`} bid-ovr-medallion" aria-label="OVR ${ovr}">
      <small>OVR</small>
      <strong>${ovr}</strong>
    </span>
  `;
}

export function renderDemandEvaluationBox(league, player, offer, teamId) {
  if (!player) return '';
  const evalRes = evaluateContractDemand(league, player, offer, teamId);
  const moodMeta = resolveMoodBadgeMeta(evalRes.mood);
  const scorePct = Math.max(8, Math.min(100, Math.round(Number(evalRes.score) || 0)));
  const minPct = Math.max(10, Math.min(96, Math.round(Number(evalRes.minThreshold) || 60)));
  return `
    <div class="bidding-demand-preview bid-demand-box" data-bidding-demand-preview data-mood="${esc(evalRes.mood)}">
      <div class="bid-demand-top">
        <span class="bidding-mood-badge ${moodMeta.cls}">${esc(moodMeta.label)}</span>
        <span class="bid-demand-score">
          Paket-Score <strong>${Number(evalRes.score).toFixed(1)}</strong> / Min. ${Number(evalRes.minThreshold).toFixed(1)}
          ${evalRes.trophyPrestigeBonus > 0 ? ` · <em>+${evalRes.trophyPrestigeBonus} Prestige</em>` : ''}
        </span>
      </div>
      <div class="bid-demand-meter" aria-hidden="true">
        <span class="bid-demand-meter-fill ${moodMeta.cls}" style="width:${scorePct}%"></span>
        <span class="bid-demand-meter-pin" style="left:${minPct}%" title="Mindestgrenze"></span>
      </div>
      <p class="bid-demand-feedback">${esc(evalRes.feedback)}</p>
      <div class="bid-demand-chips">
        <span><small>Gehalt</small><strong>${Number(evalRes.targetSalary).toFixed(1)}M/J.</strong></span>
        <span><small>Handgeld</small><strong>${Number(evalRes.targetBonus).toFixed(1)}M</strong></span>
        <span><small>Rolle</small><strong>${esc(evalRes.preferredRole)}</strong></span>
        <span><small>Laufzeit</small><strong>${evalRes.preferredYears} J.</strong></span>
        <span><small>Bieter</small><strong>${evalRes.bidderCount} interessierte Vereine</strong></span>
      </div>
    </div>
  `;
}

export function renderPreseasonBiddingView({
  league,
  players = [],
  activeManagerTeamId = '',
  filter = 'all',
  searchQuery = '',
  selectedPlayerId = '',
  nowMs = Date.now(),
  offerDraft = null,
} = {}) {
  if (!league) {
    return `
      <section class="panel empty-wide">
        <h2>Keine aktive Liga vorhanden.</h2>
        <p>Starte zuerst im Liga-Setup eine Karriere im Bidding-Modus.</p>
        <button type="button" class="button primary" data-view="setup">Zum Liga-Setup</button>
      </section>
    `;
  }

  const team = (league.teams ?? []).find((t) => t.id === activeManagerTeamId)
    || (league.teams ?? []).find((t) => t.managerType === 'human')
    || (league.teams ?? [])[0]
    || null;
  const teamId = team?.id || '';
  const bidding = league.preseasonBidding || {};
  const day = Number(bidding.day) || 1;
  const phaseEndTime = Number(bidding.phaseEndTime) || (nowMs + 3600_000);
  const remainingMs = Math.max(0, phaseEndTime - nowMs);
  const countdownLabel = formatCountdownMs(remainingMs);
  const availableBudget = teamId ? getBiddingAvailableBudget(league, teamId) : 0;
  const totalBudget = Number(team?.budget ?? league?.config?.startingBudget ?? 300);
  const reservedBudget = Math.max(0, Math.round((totalBudget - availableBudget) * 10) / 10);
  const myRosterCount = teamId ? (league.draft?.picks ?? []).filter((p) => p.teamId === teamId).length : 0;
  const humanTeams = (league.teams ?? []).filter((t) => t?.managerType === 'human');
  const readyTeamIds = new Set(bidding.readyTeamIds ?? []);
  const isReady = Boolean(teamId && readyTeamIds.has(teamId));
  const isHost = isLeagueHost(league, teamId || activeManagerTeamId);

  const uncontracted = collectUncontractedPlayers(league, players);
  const queryNorm = String(searchQuery || '').trim().toLowerCase();
  const filteredPlayers = uncontracted.filter((p) => {
    if (!matchesPositionFilter(p.position, filter, p)) return false;
    if (queryNorm) {
      const hay = `${p.name || ''} ${p.club || ''} ${p.position || ''} ${p.nationality || ''}`.toLowerCase();
      if (!hay.includes(queryNorm)) return false;
    }
    return true;
  });

  const selectedPlayer = filteredPlayers.find((p) => p.id === selectedPlayerId)
    || uncontracted.find((p) => p.id === selectedPlayerId)
    || filteredPlayers[0]
    || uncontracted[0]
    || null;

  const myActiveOffers = (bidding.offers ?? []).filter(
    (o) => o && o.teamId === teamId && (!o.status || o.status === 'ACTIVE'),
  );
  const myOfferByPlayer = new Map(myActiveOffers.map((o) => [o.playerId, o]));

  const selectedExistingOffer = selectedPlayer ? myOfferByPlayer.get(selectedPlayer.id) : null;
  const selectedDemand = selectedPlayer ? getPlayerDemandProfile(league, selectedPlayer) : null;
  const draftMatchesSelected = offerDraft && selectedPlayer && offerDraft.playerId === selectedPlayer.id;

  const formSalary = draftMatchesSelected
    ? Number(offerDraft.salary || 0)
    : (selectedExistingOffer?.salary ?? selectedDemand?.targetSalary ?? 4.0);
  const formBonus = draftMatchesSelected
    ? Number(offerDraft.signingBonus || 0)
    : (selectedExistingOffer?.signingBonus ?? selectedDemand?.targetBonus ?? 2.0);
  const formYears = draftMatchesSelected
    ? Number(offerDraft.years || 3)
    : (selectedExistingOffer?.years ?? selectedDemand?.preferredYears ?? 3);
  const formRole = draftMatchesSelected
    ? String(offerDraft.promisedRole || 'Wichtig')
    : (selectedExistingOffer?.promisedRole ?? selectedDemand?.preferredRole ?? 'Wichtig');
  const formClause = draftMatchesSelected
    ? (offerDraft.releaseClause ?? '')
    : (selectedExistingOffer?.releaseClause ?? '');

  const listRowsHtml = filteredPlayers.slice(0, 60).map((p) => {
    const isSelected = selectedPlayer?.id === p.id;
    const bidderCount = getBidderCountForPlayer(league, p.id);
    const myOffer = myOfferByPlayer.get(p.id);
    const ovr = Number(p.rating) || 76;
    const isHolo = isHolo90Rating(ovr);
    const tier = isHolo ? 'holo-90' : getCollectorCardTier(ovr);
    const mv = calculatePlayerMarketValue({
      rating: p.rating,
      position: p.position,
      age: p.age,
      potential: p.potential,
    });
    return `
      <div class="bid-player-row ${isSelected ? 'is-selected' : ''} ${myOffer ? 'has-my-offer' : ''} ${isHolo ? 'is-holo-90' : `is-tier-${tier}`}" data-rb-spotlight>
        <div class="bid-player-row-left">
          ${renderRatingMedallion(ovr, { compact: true })}
          ${renderPlayerPortrait(p, { size: 42 })}
          <div class="bid-player-row-meta">
            <div class="bid-player-name-line">
              <strong class="bid-player-name ${isHolo ? 'is-holo-text' : ''}">${esc(p.name)}</strong>
            </div>
            <small>
              <span class="bid-pos-tag">${esc(p.position || 'CM')}</span>
              <span>${Number(p.age) || 24} J.</span>
              <span>MW ~${mv.toFixed(1)}M</span>
            </small>
          </div>
        </div>
        <div class="bid-player-row-right">
          <span class="bid-interest-pill ${bidderCount > 0 ? 'is-hot' : ''}">${bidderCount} ${bidderCount === 1 ? 'Verein' : 'Vereine'}</span>
          ${myOffer ? '<span class="bid-my-dot" title="Dein Gebot aktiv">Aktiv</span>' : ''}
          <button
            type="button"
            class="bid-row-btn ${isSelected ? 'is-selected' : ''}"
            data-action="select-bidding-player"
            data-player-id="${esc(p.id)}"
          >${isSelected ? 'Ausgewählt' : 'Bieten'}</button>
        </div>
      </div>
    `;
  }).join('');

  const myOffersHtml = myActiveOffers.length ? myActiveOffers.map((o) => `
    <div class="bid-offer-row">
      <div class="bid-offer-row-info">
        <strong class="bid-offer-row-name">${esc(o.playerName)}</strong>
        <small class="bid-offer-row-meta">
          <span class="bid-pos-tag">${esc(o.position)}</span>
          <span>OVR ${o.rating}</span>
          <span>${Number(o.salary).toFixed(1)}M/J. + ${Number(o.signingBonus).toFixed(1)}M Handgeld</span>
          <span>${o.years} J.</span>
          <span>${esc(o.promisedRole)}</span>
        </small>
      </div>
      <div class="bid-offer-row-actions">
        <span class="bid-offer-row-cost">-${Number(o.reservedCost).toFixed(1)} Mio. €</span>
        <button type="button" class="button light small" data-action="select-bidding-player" data-player-id="${esc(o.playerId)}">Bearbeiten</button>
        <button type="button" class="button light small" data-action="withdraw-bidding-offer" data-player-id="${esc(o.playerId)}">Zurückziehen</button>
      </div>
    </div>
  `).join('') : '<p class="bid-empty-note">Noch keine aktiven Gebote für heute abgegeben.</p>';

  const recap = bidding.lastRecap || null;
  let recapHtml = '<p class="bid-empty-note">Noch kein Tages-Recap vorhanden. Sobald Tag 1 ausgewertet wird, erscheinen hier Gewinner &amp; Überbietungen.</p>';
  if (recap) {
    const myWon = (recap.won ?? []).filter((w) => w.teamId === teamId);
    const otherWon = (recap.won ?? []).filter((w) => w.teamId !== teamId);
    const myOutbid = (recap.outbid ?? []).filter((o) => o.teamId === teamId);
    const myRejected = (recap.rejected ?? []).filter((r) => r.teamId === teamId);
    recapHtml = `
      <div class="bid-recap-stack">
        <div class="bid-recap-summary">
          <strong>Tag ${recap.day} Auswertung</strong>
          <span>(${esc(recap.triggeredBy || 'TIMER')}) · ${(recap.won ?? []).length} Verpflichtungen gesamt</span>
        </div>
        ${myWon.map((w) => `
          <div class="bid-recap-row is-won">
            <strong>Zuschlag: ${esc(w.playerName)}</strong>
            <span>Für ${Number(w.reservedCost).toFixed(1)} Mio. € (${Number(w.salary).toFixed(1)}M/J. + ${Number(w.signingBonus).toFixed(1)}M Handgeld · ${esc(w.promisedRole)})</span>
          </div>
        `).join('')}
        ${myOutbid.map((o) => `
          <div class="bid-recap-row is-outbid">
            <strong>Überboten: ${esc(o.playerName)}</strong>
            <span>Wechselt zu ${esc(o.winnerTeamName)} · Reservierte ${Number(o.releasedBudget).toFixed(1)} Mio. € wieder freigegeben.</span>
          </div>
        `).join('')}
        ${myRejected.map((r) => `
          <div class="bid-recap-row is-rejected">
            <strong>Abgelehnt: ${esc(r.playerName)}</strong>
            <span>${esc(r.feedback || r.reason)}</span>
          </div>
        `).join('')}
        ${otherWon.length ? `
          <div class="bid-recap-other">
            Weitere Liga-Zuschläge: ${otherWon.slice(0, 6).map((w) => `${esc(w.playerName)} -> ${esc(w.teamName)}`).join(' · ')}${otherWon.length > 6 ? ` (+${otherWon.length - 6})` : ''}
          </div>
        ` : ''}
      </div>
    `;
  }

  const budgetPct = totalBudget > 0 ? Math.max(0, Math.min(100, Math.round((availableBudget / totalBudget) * 100))) : 0;
  const squadPct = Math.max(0, Math.min(100, Math.round((myRosterCount / 14) * 100)));

  return `
    <section class="bidding-page bid-warroom" data-testid="preseason-bidding-view">
      <header class="bidding-header-strip bid-hud-bar" data-rb-spotlight>
        <div class="bid-hud-club">
          ${team ? renderClubCrest(team, { size: 44, league }) : ''}
          <div>
            <span class="sl-kicker rb-shiny-text">PRE-SEASON BIDDING WAR · TAG ${day}</span>
            <h1 class="bid-hud-title">${esc(team?.name || 'Verein')} · Kader-Auktion</h1>
          </div>
        </div>

        <div class="bid-hud-actions">
          <button
            type="button"
            class="button ${isReady ? 'light' : 'primary rb-star-border'} small bid-ready-cta"
            data-action="toggle-bidding-ready"
            data-testid="bidding-ready-btn"
          >
            ${icon('check', { size: 14 })} <span>${isReady ? 'Bereit aufheben' : 'Tag abschließen / Bereit'}</span>
          </button>
          ${isHost ? `
            <button
              type="button"
              class="button light small bid-finish-cta"
              data-action="finish-preseason-bidding"
              data-testid="bidding-finish-preseason-btn"
            >
              ${icon('play', { size: 13 })} <span>Pre-Season beenden &amp; Saison starten</span>
            </button>
          ` : ''}
        </div>

        <div class="bid-hud-kpis">
          <div class="bid-kpi-tile">
            <span class="bid-kpi-label">VERFÜGBARES BUDGET</span>
            <div class="bid-kpi-val" data-testid="bidding-available-budget">
              ${renderOdometerCounter(availableBudget, { id: `bid-avail-${teamId}`, decimals: 1, suffix: ' Mio. €', size: 'lg', tone: 'gold' })}
            </div>
            <div class="bid-kpi-bar"><span style="width:${budgetPct}%"></span></div>
            <small>${reservedBudget > 0 ? `${fmtMoney(reservedBudget)} reserviert · Gesamt ${fmtMoney(totalBudget)}` : `von ${fmtMoney(totalBudget)}`}</small>
          </div>

          <div class="bid-kpi-tile">
            <span class="bid-kpi-label">KADER-FORTSCHRITT</span>
            <div class="bid-kpi-val">
              ${renderOdometerCounter(myRosterCount, { id: `bid-squad-${teamId}`, decimals: 0, suffix: ' / 14 Min.', size: 'lg', tone: 'emerald' })}
            </div>
            <div class="bid-kpi-bar is-emerald"><span style="width:${squadPct}%"></span></div>
            <small>${myRosterCount >= 14 ? 'Saisonbereit' : `Noch ${14 - myRosterCount} bis Mindestkader`}</small>
          </div>

          <div class="bid-kpi-tile">
            <span class="bid-kpi-label">TAGES-TIMER &amp; STATUS</span>
            <strong class="bid-kpi-val bid-timer-val" data-bidding-countdown data-phase-end-time="${phaseEndTime}">
              ${icon('clock', { size: 15 })} <span data-bidding-timer-text>${countdownLabel}</span>
            </strong>
            <small>${readyTeamIds.size} / ${humanTeams.length} Manager bereit</small>
          </div>
        </div>
      </header>

      <div class="bidding-grid bid-warroom-grid">
        <section class="bidding-card bid-pool-panel" data-testid="bidding-pool-panel">
          <div class="bid-panel-head">
            <div>
              <h2 class="bid-panel-title">Spielerpool <span class="bid-count-pill">${filteredPlayers.length}</span></h2>
              <small class="bid-panel-sub">Geheime Konkurrenz-Gebote bleiben verdeckt — nur die Bieter-Anzahl ist sichtbar.</small>
            </div>
          </div>

          <div class="bid-search-wrap">
            <span class="bid-search-icon" aria-hidden="true">${icon('search', { size: 15 })}</span>
            <input
              id="bidding-search-input"
              class="bid-search-input"
              type="search"
              data-bidding-search="1"
              value="${esc(searchQuery)}"
              placeholder="Spieler, Position oder Nation suchen…"
              aria-label="Spieler im Bidding suchen"
            >
          </div>

          <div class="bid-filter-bar">
            ${renderFilterPills(filter, 'set-bidding-filter')}
          </div>

          <div class="bid-pool-scroll">
            ${listRowsHtml || '<p class="bid-empty-note">Keine passenden ungebundenen Spieler gefunden.</p>'}
          </div>
        </section>

        <div class="bid-right-col">
          <section class="bidding-card bid-offer-studio" data-testid="bidding-offer-panel">
            ${selectedPlayer ? `
              <div class="bid-offer-hero ${isHolo90Rating(selectedPlayer.rating) ? 'is-holo-90' : `is-tier-${getCollectorCardTier(selectedPlayer.rating)}`}">
                <div class="bid-offer-player">
                  ${renderRatingMedallion(selectedPlayer.rating, { compact: false })}
                  ${renderPlayerPortrait(selectedPlayer, { size: 54 })}
                  <div>
                    <span class="sl-kicker">VERTRAGSANGEBOT</span>
                    <div class="bid-offer-name-row">
                      <h2 class="bid-offer-name ${isHolo90Rating(selectedPlayer.rating) ? 'is-holo-text' : ''}">${esc(selectedPlayer.name)}</h2>
                    </div>
                    <small class="bid-offer-meta">
                      ${esc(selectedPlayer.position || 'CM')} · ${Number(selectedPlayer.age) || 24} Jahre
                    </small>
                  </div>
                </div>
                <button type="button" class="button light small" data-action="open-pes-player" data-player-id="${esc(selectedPlayer.id)}">Profil &amp; Stats</button>
              </div>

              <form id="bidding-offer-form" class="bid-offer-form" data-player-id="${esc(selectedPlayer.id)}">
                <div class="bid-preset-strip" role="group" aria-label="Vertrags-Presets">
                  ${[
                    {
                      id: 'lean',
                      label: 'Sparsam',
                      desc: 'Budget schonen',
                      sal: Math.max(0.5, Number(((selectedDemand?.targetSalary || 4) * 0.85).toFixed(1))),
                      bon: Math.max(0.2, Number(((selectedDemand?.targetBonus || 2) * 0.7).toFixed(1))),
                      yrs: Math.max(2, Number(selectedDemand?.preferredYears || 3)),
                    },
                    {
                      id: 'fair',
                      label: 'Marktgerecht',
                      desc: 'Berater-Richtwert',
                      sal: Number((selectedDemand?.targetSalary || 4).toFixed(1)),
                      bon: Number((selectedDemand?.targetBonus || 2).toFixed(1)),
                      yrs: Number(selectedDemand?.preferredYears || 3),
                    },
                    {
                      id: 'elite',
                      label: 'Top-Angebot',
                      desc: 'Bieter schlagen',
                      sal: Number(((selectedDemand?.targetSalary || 4) * 1.18).toFixed(1)),
                      bon: Number(((selectedDemand?.targetBonus || 2) * 1.35).toFixed(1)),
                      yrs: Math.min(5, Number(selectedDemand?.preferredYears || 3) + 1),
                    },
                  ].map((pr) => `
                    <button
                      type="button"
                      class="bid-preset-btn"
                      data-action="bidding-contract-preset"
                      data-form-id="bidding-offer-form"
                      data-salary="${pr.sal.toFixed(1)}"
                      data-bonus="${pr.bon.toFixed(1)}"
                      data-years="${pr.yrs}"
                      data-role="${esc(selectedDemand?.preferredRole || formRole)}"
                    >
                      <strong>${pr.label}</strong>
                      <span>${pr.sal.toFixed(1)}M/J. + ${pr.bon.toFixed(1)}M</span>
                    </button>
                  `).join('')}
                </div>

                <div class="bid-pricing-strip">
                  <div class="bid-pricing-cell">
                    <small>Reservierung heute</small>
                    <div data-bidding-cost-preview>
                      ${renderOdometerCounter(Number(formSalary) + Number(formBonus), { id: 'bid-cost-today', decimals: 1, suffix: ' Mio. €', size: 'md', tone: 'gold' })}
                    </div>
                  </div>
                  <div class="bid-pricing-cell">
                    <small>Gesamtvolumen (${formYears} J.)</small>
                    <div data-bidding-total-preview>
                      ${renderOdometerCounter(Number(formSalary) * Number(formYears) + Number(formBonus), { id: 'bid-cost-total', decimals: 1, suffix: ' Mio. €', size: 'md', tone: 'emerald' })}
                    </div>
                  </div>
                </div>

                <div class="bid-form-grid">
                  <label class="bid-field">
                    <span>Jahresgehalt (Mio. €)</span>
                    <input class="bid-input" type="number" name="salary" min="0.1" max="50" step="0.1" value="${Number(formSalary).toFixed(1)}" required>
                  </label>
                  <label class="bid-field">
                    <span>Handgeld (Mio. €)</span>
                    <input class="bid-input" type="number" name="signingBonus" min="0" max="150" step="0.1" value="${Number(formBonus).toFixed(1)}" required>
                  </label>
                  <label class="bid-field">
                    <span>Laufzeit (Jahre)</span>
                    <select class="bid-select" name="years">
                      ${[1, 2, 3, 4, 5].map((yr) => `<option value="${yr}" ${Number(formYears) === yr ? 'selected' : ''}>${yr} Jahr${yr > 1 ? 'e' : ''}</option>`).join('')}
                    </select>
                  </label>
                  <label class="bid-field">
                    <span>Versprochene Rolle</span>
                    <select class="bid-select" name="promisedRole">
                      ${BIDDING_PROMISED_ROLES.map((r) => `<option value="${esc(r)}" ${formRole === r ? 'selected' : ''}>${esc(r)}</option>`).join('')}
                    </select>
                  </label>
                </div>
                <label class="bid-field">
                  <span>Ausstiegsklausel (optional, Mio. €)</span>
                  <input class="bid-input" type="number" name="releaseClause" min="1" max="500" step="1" value="${formClause !== '' && formClause !== null ? esc(String(formClause)) : ''}" placeholder="Leer = automatische Klausel">
                </label>

                ${renderDemandEvaluationBox(league, selectedPlayer, {
                  salary: formSalary,
                  signingBonus: formBonus,
                  years: formYears,
                  promisedRole: formRole,
                  releaseClause: formClause,
                }, teamId)}

                <div class="bid-submit-bar">
                  <div class="bid-cost-summary">
                    <span>Handgeld + 1. Jahresgehalt</span>
                    <strong>${fmtMoney(Number(formSalary) + Number(formBonus))}</strong>
                  </div>
                  <button type="submit" class="button primary rb-star-border bid-submit-cta" data-testid="bidding-submit-btn">
                    ${selectedExistingOffer ? 'Gebot aktualisieren' : 'Vertragsangebot abgeben'}
                  </button>
                </div>
              </form>
            ` : '<p class="bid-empty-note">Alle Spieler sind aktuell unter Vertrag.</p>'}
          </section>

          <section class="bidding-card bid-secondary-card" data-testid="bidding-active-offers-panel">
            <div class="bid-panel-head">
              <h3 class="bid-panel-title">Meine aktiven Gebote <span class="bid-count-pill">${myActiveOffers.length}</span></h3>
              <span class="bid-reserved-tag">Reserviert: ${fmtMoney(reservedBudget)}</span>
            </div>
            <div class="bid-offers-stack">
              ${myOffersHtml}
            </div>
          </section>

          <section class="bidding-card bid-secondary-card" data-testid="bidding-recap-panel">
            <h3 class="bid-panel-title">Letzte Tages-Auswertung</h3>
            ${recapHtml}
          </section>
        </div>
      </div>
    </section>
  `;
}

export function renderFreeAgencyView({
  league,
  players = [],
  activeManagerTeamId = '',
  filter = 'all',
  searchQuery = '',
  selectedPlayerId = '',
  offerDraft = null,
} = {}) {
  if (!league) {
    return `
      <section class="panel empty-wide">
        <h2>Noch keine aktive Liga.</h2>
        <p>Starte zuerst eine Saison, um vertragslose Spieler &amp; Wunderkinder in der Free Agency zu verpflichten.</p>
        <button type="button" class="button primary" data-view="setup">Zum Liga-Setup</button>
      </section>
    `;
  }

  const team = (league.teams ?? []).find((t) => t.id === activeManagerTeamId)
    || (league.teams ?? []).find((t) => t.managerType === 'human')
    || (league.teams ?? [])[0]
    || null;
  const teamId = team?.id || '';
  const finance = getTeamFinanceSummary(league, teamId, players);

  const queuedFaBids = (league.pendingActions ?? []).filter(
    (a) => a && a.type === 'FREE_AGENT_BID' && a.status === 'QUEUED' && a.buyerTeamId === teamId,
  );
  const reservedBonus = queuedFaBids.reduce((sum, a) => sum + (Number(a.signingBonus) || 0), 0);
  const reservedSalary = queuedFaBids.reduce((sum, a) => sum + (Number(a.salary) || 0), 0);
  const availTransferBudget = Math.max(0, Math.round((finance.transferBudget - reservedBonus) * 10) / 10);
  const availWageBudget = Math.max(0, Math.round((finance.freeWageBudget - reservedSalary) * 10) / 10);

  const uncontracted = collectUncontractedPlayers(league, players);
  const queryNorm = String(searchQuery || '').trim().toLowerCase();
  const filteredPlayers = uncontracted.filter((p) => {
    if (!matchesPositionFilter(p.position, filter, p)) return false;
    if (queryNorm) {
      const hay = `${p.name || ''} ${p.club || ''} ${p.position || ''} ${p.nationality || ''}`.toLowerCase();
      if (!hay.includes(queryNorm)) return false;
    }
    return true;
  });

  const selectedPlayer = filteredPlayers.find((p) => p.id === selectedPlayerId)
    || uncontracted.find((p) => p.id === selectedPlayerId)
    || filteredPlayers[0]
    || uncontracted[0]
    || null;

  const queuedByPlayer = new Map(queuedFaBids.map((a) => [a.playerId, a]));
  const existingQueued = selectedPlayer ? queuedByPlayer.get(selectedPlayer.id) : null;
  const selectedDemand = selectedPlayer ? getPlayerDemandProfile(league, selectedPlayer) : null;
  const draftMatchesSelected = offerDraft && selectedPlayer && offerDraft.playerId === selectedPlayer.id;

  const formSalary = draftMatchesSelected
    ? Number(offerDraft.salary || 0)
    : (existingQueued?.salary ?? selectedDemand?.targetSalary ?? 3.5);
  const formBonus = draftMatchesSelected
    ? Number(offerDraft.signingBonus || 0)
    : (existingQueued?.signingBonus ?? selectedDemand?.targetBonus ?? 1.5);
  const formYears = draftMatchesSelected
    ? Number(offerDraft.years || 3)
    : (existingQueued?.years ?? selectedDemand?.preferredYears ?? 3);
  const formRole = draftMatchesSelected
    ? String(offerDraft.promisedRole || 'Wichtig')
    : (existingQueued?.promisedRole ?? selectedDemand?.preferredRole ?? 'Wichtig');
  const formClause = draftMatchesSelected
    ? (offerDraft.releaseClause ?? '')
    : (existingQueued?.releaseClause ?? '');

  const poolRowsHtml = filteredPlayers.slice(0, 48).map((p) => {
    const isSelected = selectedPlayer?.id === p.id;
    const isWonderkid = Boolean(p.isGeneratedTalent) || (Number(p.age) <= 21 && Number(p.potential) >= 83);
    const bidderCount = getBidderCountForPlayer(league, p.id);
    const queued = queuedByPlayer.get(p.id);
    const ovr = Number(p.rating) || 74;
    const isHolo = isHolo90Rating(ovr);
    const tier = isHolo ? 'holo-90' : getCollectorCardTier(ovr);
    return `
      <div class="bid-player-row ${isSelected ? 'is-selected' : ''} ${queued ? 'has-my-offer' : ''} ${isHolo ? 'is-holo-90' : `is-tier-${tier}`}">
        <div class="bid-player-row-left">
          ${renderRatingMedallion(ovr, { compact: true })}
          ${renderPlayerPortrait(p, { size: 42 })}
          <div class="bid-player-row-meta">
            <div class="bid-player-name-line">
              <strong class="bid-player-name ${isHolo ? 'is-holo-text' : ''}">${esc(p.name)}</strong>
              ${isWonderkid ? '<span class="bidding-mood-badge is-attraction">Wunderkind</span>' : ''}
            </div>
            <small>
              <span class="bid-pos-tag">${esc(p.position || 'CM')}</span>
              <span>OVR ${ovr}${p.potential ? ` (POT ${p.potential})` : ''}</span>
              <span>${Number(p.age) || 22} J.</span>
            </small>
          </div>
        </div>
        <div class="bid-player-row-right">
          <span class="bid-interest-pill ${bidderCount > 0 ? 'is-hot' : ''}">${bidderCount} interessierte Vereine</span>
          ${queued ? '<span class="bidding-mood-badge is-negotiable">Vorgemerkt</span>' : ''}
          <button
            type="button"
            class="bid-row-btn ${isSelected ? 'is-selected' : ''}"
            data-action="select-fa-player"
            data-player-id="${esc(p.id)}"
          >${isSelected ? 'Ausgewählt' : 'Verhandeln'}</button>
        </div>
      </div>
    `;
  }).join('');

  const queuedRowsHtml = queuedFaBids.length ? queuedFaBids.map((bid) => `
    <div class="bid-offer-row">
      <div class="bid-offer-row-info">
        <strong class="bid-offer-row-name">${esc(bid.playerName)}</strong>
        <small class="bid-offer-row-meta">
          <span class="bid-pos-tag">${esc(bid.position)}</span>
          <span>OVR ${bid.rating}</span>
          <span>${Number(bid.salary).toFixed(1)} Mio. €/J. + ${Number(bid.signingBonus).toFixed(1)} Mio. € Handgeld</span>
          <span>${bid.years} J.</span>
          <span>${esc(bid.promisedRole)}</span>
        </small>
      </div>
      <div class="bid-offer-row-actions">
        <button type="button" class="button light small" data-action="select-fa-player" data-player-id="${esc(bid.playerId)}">Ändern</button>
        <button type="button" class="button light small" data-action="cancel-free-agent-bid" data-action-id="${esc(bid.id)}">Entfernen</button>
      </div>
    </div>
  `).join('') : '<p class="bid-empty-note">Noch keine Free-Agent-Angebote für den nächsten Tages-Sync vorgemerkt.</p>';

  return `
    <section class="bidding-page bid-warroom is-free-agency" data-testid="free-agency-view">
      <header class="bidding-header-strip bid-hud-bar">
        <div class="bid-hud-club">
          ${team ? renderClubCrest(team, { size: 44, league }) : ''}
          <div>
            <span class="sl-kicker">SAISON FREE AGENCY · GANZJÄHRIG GEÖFFNET</span>
            <h1 class="bid-hud-title">${esc(team?.name || 'Verein')} · Vertragslose Profis &amp; Wunderkinder</h1>
          </div>
        </div>

        <div class="bid-hud-actions">
          <button type="button" class="button light small" data-view="finances">Budget-Regler (Finanzen)</button>
          <button type="button" class="button light small" data-view="scouting">Scouting</button>
        </div>

        <div class="bid-hud-kpis is-two-col">
          <div class="bid-kpi-tile">
            <span class="bid-kpi-label">TRANSFERBUDGET (HANDGELD)</span>
            <div class="bid-kpi-val" data-testid="fa-transfer-budget">
              ${renderOdometerCounter(availTransferBudget, { id: `fa-tx-${teamId}`, decimals: 1, suffix: ' Mio. €', size: 'lg', tone: 'gold' })}
            </div>
            <small>${reservedBonus > 0 ? `${fmtMoney(reservedBonus)} vorgemerkt` : 'Sofort verfügbar'}</small>
          </div>
          <div class="bid-kpi-tile">
            <span class="bid-kpi-label">GEHALTSBUDGET (JAHRESGEHALT)</span>
            <div class="bid-kpi-val" data-testid="fa-wage-budget">
              ${renderOdometerCounter(availWageBudget, { id: `fa-wage-${teamId}`, decimals: 1, suffix: ' Mio. €/J.', size: 'lg', tone: 'emerald' })}
            </div>
            <small>${reservedSalary > 0 ? `${fmtMoney(reservedSalary)}/J. vorgemerkt` : 'Freier Gehaltsspielraum'}</small>
          </div>
        </div>
      </header>

      <div class="bidding-grid bid-warroom-grid">
        <section class="bidding-card bid-pool-panel" data-testid="fa-pool-panel">
          <div class="bid-panel-head">
            <div>
              <h2 class="bid-panel-title">Vertragslose Spieler <span class="bid-count-pill">${filteredPlayers.length}</span></h2>
              <small class="bid-panel-sub">Angebote werden beim nächsten Tages-Sync gegen konkurrierende CPU-Klubs ausgewertet.</small>
            </div>
          </div>

          <div class="bid-search-wrap">
            <span class="bid-search-icon" aria-hidden="true">${icon('search', { size: 15 })}</span>
            <input
              id="fa-search-input"
              class="bid-search-input"
              type="search"
              data-fa-search="1"
              value="${esc(searchQuery)}"
              placeholder="Name, Position oder Nation suchen…"
              aria-label="Free Agents suchen"
            >
          </div>
          <div class="bid-filter-bar">
            ${renderFilterPills(filter, 'set-fa-filter', { includeWonderkid: true })}
          </div>
          <div class="bid-pool-scroll">
            ${poolRowsHtml || '<p class="bid-empty-note">Keine passenden Free Agents gefunden.</p>'}
          </div>
        </section>

        <div class="bid-right-col">
          <section class="bidding-card bid-offer-studio" data-testid="fa-offer-panel">
            ${selectedPlayer ? `
              <div class="bid-offer-hero ${isHolo90Rating(selectedPlayer.rating) ? 'is-holo-90' : `is-tier-${getCollectorCardTier(selectedPlayer.rating)}`}">
                <div class="bid-offer-player">
                  ${renderRatingMedallion(selectedPlayer.rating, { compact: false })}
                  ${renderPlayerPortrait(selectedPlayer, { size: 54 })}
                  <div>
                    <span class="sl-kicker">FREE AGENT ANGEBOT</span>
                    <div class="bid-offer-name-row">
                      <h2 class="bid-offer-name ${isHolo90Rating(selectedPlayer.rating) ? 'is-holo-text' : ''}">${esc(selectedPlayer.name)}</h2>
                    </div>
                    <small class="bid-offer-meta">
                      ${esc(selectedPlayer.position || 'CM')} · OVR ${Number(selectedPlayer.rating) || 74} · ${Number(selectedPlayer.age) || 22} J.
                    </small>
                  </div>
                </div>
                <button type="button" class="button light small" data-action="open-pes-player" data-player-id="${esc(selectedPlayer.id)}">Hexagon</button>
              </div>

              <form id="free-agency-offer-form" class="bid-offer-form" data-player-id="${esc(selectedPlayer.id)}">
                <div class="bid-form-grid">
                  <label class="bid-field">
                    <span>Jahresgehalt (aus Gehaltsbudget)</span>
                    <input class="bid-input" type="number" name="salary" min="0.1" max="50" step="0.1" value="${Number(formSalary).toFixed(1)}" required>
                  </label>
                  <label class="bid-field">
                    <span>Handgeld (aus Transferbudget)</span>
                    <input class="bid-input" type="number" name="signingBonus" min="0" max="150" step="0.1" value="${Number(formBonus).toFixed(1)}" required>
                  </label>
                  <label class="bid-field">
                    <span>Laufzeit (Jahre)</span>
                    <select class="bid-select" name="years">
                      ${[1, 2, 3, 4, 5].map((yr) => `<option value="${yr}" ${Number(formYears) === yr ? 'selected' : ''}>${yr} Jahr${yr > 1 ? 'e' : ''}</option>`).join('')}
                    </select>
                  </label>
                  <label class="bid-field">
                    <span>Versprochene Rolle</span>
                    <select class="bid-select" name="promisedRole">
                      ${BIDDING_PROMISED_ROLES.map((r) => `<option value="${esc(r)}" ${formRole === r ? 'selected' : ''}>${esc(r)}</option>`).join('')}
                    </select>
                  </label>
                </div>
                <label class="bid-field">
                  <span>Ausstiegsklausel (optional, Mio. €)</span>
                  <input class="bid-input" type="number" name="releaseClause" min="1" max="500" step="1" value="${formClause !== '' && formClause !== null ? esc(String(formClause)) : ''}" placeholder="Leer = automatische Klausel">
                </label>

                ${renderDemandEvaluationBox(league, selectedPlayer, {
                  salary: formSalary,
                  signingBonus: formBonus,
                  years: formYears,
                  promisedRole: formRole,
                  releaseClause: formClause,
                }, teamId)}

                <div class="bid-submit-bar">
                  <div class="bid-cost-summary">
                    <span>Handgeld + Jahresgehalt</span>
                    <strong>${fmtMoney(Number(formBonus))} + ${fmtMoney(Number(formSalary))}/J.</strong>
                  </div>
                  <button type="submit" class="button primary bid-submit-cta" data-testid="fa-submit-btn">
                    ${existingQueued ? 'Vorgemerktes Angebot aktualisieren' : 'Für Tages-Sync vormerken'}
                  </button>
                </div>
              </form>
            ` : '<p class="bid-empty-note">Aktuell sind keine vertragslosen Spieler verfügbar.</p>'}
          </section>

          <section class="bidding-card bid-secondary-card" data-testid="fa-queued-panel">
            <div class="bid-panel-head">
              <h3 class="bid-panel-title">Vorgemerkte Free-Agent-Gebote <span class="bid-count-pill">${queuedFaBids.length}</span></h3>
            </div>
            <div class="bid-offers-stack">
              ${queuedRowsHtml}
            </div>
          </section>
        </div>
      </div>
    </section>
  `;
}

export function renderCareerWaitingLobby({
  league,
  authState = null,
  networkInfo = null,
  activeManagerTeamId = '',
} = {}) {
  if (!league) {
    return `
      <section class="panel empty-wide" data-testid="career-waiting-lobby">
        <h2>Noch keine Online-Karriere eröffnet.</h2>
        <p>Der Host erstellt zuerst im Liga-Setup die Karriere und gibt den Einladungs-Code frei.</p>
        <button type="button" class="button primary" data-view="setup">Zum Liga-Setup</button>
      </section>
    `;
  }

  const phase = inferCareerPhase(league);
  const cfg = normalizeLeagueConfig(league.config || {});
  const inviteCode = league.onlineLobby?.networkRoomName || networkInfo?.roomCode || 'SUPER-LEAGUE-26';
  const publicUrl = networkInfo?.tunnel?.status === 'online' ? networkInfo.tunnel.publicUrl : '';
  const participants = Array.isArray(league.lobbyParticipants) ? league.lobbyParticipants : [];
  const teamsById = new Map((league.teams ?? []).map((t) => [t.id, t]));
  const isHost = Boolean(
    authState?.isLocalHostClient
    || authState?.account?.role === 'host'
    || isLeagueHost(league, activeManagerTeamId),
  );

  const phaseTitleMap = {
    [CAREER_PHASES.LOBBY_JOIN]: 'Schritt 2: Spieler-Beitritt (Warteraum)',
    [CAREER_PHASES.TEAM_SELECT]: 'Schritt 3: Club-Auswahl & Branding',
    [CAREER_PHASES.PRESEASON_DRAFT]: 'Pre-Season: Snake Draft läuft',
    [CAREER_PHASES.PRESEASON_BIDDING]: 'Pre-Season: Daily Bidding läuft',
  };

  const rowsByKey = new Map();
  for (const p of participants) {
    if (!p) continue;
    const key = p.accountId || p.username || p.teamId;
    if (key) rowsByKey.set(key, p);
  }
  for (const t of league.teams ?? []) {
    if (t?.managerType !== 'human') continue;
    const key = t.ownerAccountId || t.ownerUsername || t.managerName || t.id;
    if (!rowsByKey.has(key)) {
      rowsByKey.set(key, {
        accountId: t.ownerAccountId || '',
        username: t.ownerUsername || t.managerName || 'Manager',
        role: t.isAdmin ? 'host' : 'member',
        teamId: t.id,
      });
    }
  }
  const combinedParticipants = [...rowsByKey.values()];

  const participantsHtml = combinedParticipants.length ? combinedParticipants.map((p) => {
    const claimedTeam = p.teamId ? teamsById.get(p.teamId) : (league.teams ?? []).find((t) => (
      (p.accountId && t.ownerAccountId === p.accountId)
      || (p.username && String(t.ownerUsername || t.managerName || '').toLowerCase() === String(p.username).toLowerCase())
    ));
    return `
      <div class="bid-offer-row">
        <div class="bid-lobby-participant-left">
          ${claimedTeam ? renderClubCrest(claimedTeam, { league, size: 28 }) : ''}
          <div>
            <strong>@${esc(p.username || 'Manager')}</strong>
            <small class="bid-offer-row-meta">
              ${p.role === 'host' ? 'LIGA-HOST' : 'MITSPIELER'}
              ${claimedTeam ? ` · ${esc(claimedTeam.name)}` : ' · Wartet auf Teamwahl'}
            </small>
          </div>
        </div>
        <span class="bidding-mood-badge ${claimedTeam ? 'is-attraction' : 'is-negotiable'}">
          ${claimedTeam ? 'Club gewählt' : 'In Lobby'}
        </span>
      </div>
    `;
  }).join('') : '<p class="bid-empty-note">Noch keine Teilnehmer in der Lobby.</p>';

  let hostCtaHtml = '';
  if (isHost) {
    if (phase === CAREER_PHASES.LOBBY_JOIN) {
      hostCtaHtml = `
        <button type="button" class="button primary" data-action="advance-career-phase" data-to="TEAM_SELECT" data-testid="lobby-advance-team-select">
          ${icon('arrowRight', { size: 14 })} <span>Weiter zur Teamwahl</span>
        </button>
      `;
    } else if (phase === CAREER_PHASES.TEAM_SELECT) {
      hostCtaHtml = `
        <button type="button" class="button light" data-view="setup">Zur Teamwahl-Ansicht</button>
        <button type="button" class="button primary" data-action="advance-career-phase" data-to="PRESEASON" data-testid="lobby-advance-preseason">
          ${icon('play', { size: 14 })} <span>Pre-Season starten</span>
        </button>
      `;
    } else if (phase === CAREER_PHASES.PRESEASON_BIDDING) {
      hostCtaHtml = `<button type="button" class="button primary" data-view="bidding">Zum Pre-Season Bidding</button>`;
    } else if (phase === CAREER_PHASES.PRESEASON_DRAFT) {
      hostCtaHtml = `<button type="button" class="button primary" data-view="draft">Zum Snake Draft</button>`;
    }
  } else {
    if (phase === CAREER_PHASES.TEAM_SELECT) {
      hostCtaHtml = `<button type="button" class="button primary" data-view="setup">Verein auswählen</button>`;
    } else if (phase === CAREER_PHASES.PRESEASON_BIDDING) {
      hostCtaHtml = `<button type="button" class="button primary" data-view="bidding">Zum Pre-Season Bidding</button>`;
    } else if (phase === CAREER_PHASES.PRESEASON_DRAFT) {
      hostCtaHtml = `<button type="button" class="button primary" data-view="draft">Zum Snake Draft</button>`;
    }
  }

  return `
    <section class="bidding-page bid-warroom is-lobby" data-testid="career-waiting-lobby">
      <header class="bidding-header-strip bid-hud-bar">
        <div class="bid-hud-club">
          <div>
            <span class="sl-kicker">KARRIERE WARTERAUM · ${esc(phase)}</span>
            <h1 class="bid-hud-title">${esc(league.name || 'Super League')} (${esc(league.season || '2026/27')})</h1>
            <small class="bid-panel-sub">
              ${esc(phaseTitleMap[phase] || 'Online-Karriere')} · ${cfg.teamCount} Teams · ${cfg.tierCount} ${cfg.tierCount === 1 ? 'Liga' : 'Ligen'} · ${cfg.startingBudget} Mio. € Startbudget · ${cfg.acquisitionMode === 'bidding' ? 'Daily Bidding' : 'Snake Draft'}
            </small>
          </div>
        </div>
        <div class="bid-hud-actions">
          ${hostCtaHtml}
        </div>
      </header>

      <div class="bidding-grid bid-warroom-grid">
        <section class="bidding-card bid-secondary-card">
          <div class="bid-panel-head">
            <div>
              <span class="sl-kicker">EINLADUNGS-CODE</span>
              <h2 class="bid-lobby-code" data-testid="lobby-invite-code">${esc(inviteCode)}</h2>
            </div>
            <button type="button" class="button primary small" data-action="copy-text" data-copy-value="${esc(inviteCode)}" data-copy-label="Einladungs-Code">
              ${icon('copy', { size: 13 })} <span>Code kopieren</span>
            </button>
          </div>
          ${publicUrl ? `
            <div class="bid-lobby-link-row">
              <small>Öffentlicher Link: <code>${esc(publicUrl)}/?join=${encodeURIComponent(inviteCode)}</code></small>
              <button type="button" class="button light small" data-action="copy-text" data-copy-value="${esc(`${publicUrl}/?join=${encodeURIComponent(inviteCode)}`)}" data-copy-label="Direktlink">Link kopieren</button>
            </div>
          ` : ''}
          <p class="bid-empty-note">
            ${isHost
              ? 'Sobald alle Mitspieler beigetreten sind, schalte mit dem Button oben rechts zur nächsten Phase weiter.'
              : 'Du bist mit der Karriere verbunden. Sobald der Host die nächste Phase startet, wirst du automatisch weitergeleitet.'}
          </p>
        </section>

        <section class="bidding-card bid-secondary-card" data-testid="lobby-participants-list">
          <div class="bid-panel-head">
            <h3 class="bid-panel-title">Verbundene Manager <span class="bid-count-pill">${combinedParticipants.length}</span></h3>
            <span class="bidding-mood-badge">Max. ${cfg.teamCount} Plätze</span>
          </div>
          <div class="bid-offers-stack">
            ${participantsHtml}
          </div>
        </section>
      </div>
    </section>
  `;
}
