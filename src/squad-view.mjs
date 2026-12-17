import { evaluateSlotFit, FORMATION_PRESETS, getFormationSlots, TACTICAL_PRESETS } from './squad-core.mjs';
import { renderPlayerPortrait } from './player-faces.mjs';
import { derivePesProfile } from './pes-core.mjs';
import { renderClubCrest } from './club-crests.mjs';
import { renderNationFlagSvg } from './nation-flags.mjs';
import { icon } from './icons.mjs';

const flippedCardKeys = new Set();
let activeBenchFilter = 'ALL';

const BENCH_FILTER_GROUPS = [
  { key: 'ALL', label: 'Alle' },
  { key: 'GK', label: 'TOR' },
  { key: 'DEF', label: 'ABW' },
  { key: 'MID', label: 'MIT' },
  { key: 'ATT', label: 'ANG' },
];

function resolveBenchSector(position = '') {
  const pos = extractPrimaryPos(position, 'CM');
  if (pos === 'GK' || pos === 'TW') return 'GK';
  if (['CB', 'LB', 'RB', 'LWB', 'RWB', 'LCB', 'RCB', 'FB', 'SW', 'IV', 'LV', 'RV'].includes(pos)) return 'DEF';
  if (['ST', 'CF', 'LW', 'RW', 'LF', 'RF', 'SS', 'WG', 'MS', 'LA', 'RA'].includes(pos)) return 'ATT';
  return 'MID';
}

const FUT_FORMATION_COORDS = {
  '4-3-3': {
    GK: { x: 50, y: 86 },
    LB: { x: 15, y: 68 },
    LCB: { x: 37, y: 69 },
    RCB: { x: 63, y: 69 },
    RB: { x: 85, y: 68 },
    LCM: { x: 30, y: 42 },
    DM: { x: 50, y: 50 },
    RCM: { x: 70, y: 42 },
    LW: { x: 16, y: 18 },
    ST: { x: 50, y: 13 },
    RW: { x: 84, y: 18 },
  },
  '4-2-3-1': {
    GK: { x: 50, y: 86 },
    LB: { x: 15, y: 68 },
    LCB: { x: 37, y: 70 },
    RCB: { x: 63, y: 70 },
    RB: { x: 85, y: 68 },
    LCM: { x: 33, y: 46 },
    DM: { x: 50, y: 36 },
    RCM: { x: 67, y: 46 },
    LW: { x: 16, y: 21 },
    ST: { x: 50, y: 12 },
    RW: { x: 84, y: 21 },
  },
  '4-4-2': {
    GK: { x: 50, y: 86 },
    LB: { x: 15, y: 68 },
    LCB: { x: 37, y: 69 },
    RCB: { x: 63, y: 69 },
    RB: { x: 85, y: 68 },
    LW: { x: 15, y: 41 },
    LCM: { x: 37, y: 45 },
    RCM: { x: 63, y: 45 },
    RW: { x: 85, y: 41 },
    DM: { x: 37, y: 15 },
    ST: { x: 63, y: 15 },
  },
  '3-5-2': {
    GK: { x: 50, y: 86 },
    LB: { x: 24, y: 65 },
    LCB: { x: 50, y: 63 },
    RCB: { x: 76, y: 65 },
    LW: { x: 12, y: 40 },
    LCM: { x: 32, y: 42 },
    DM: { x: 50, y: 37 },
    RCM: { x: 68, y: 42 },
    RB: { x: 88, y: 40 },
    RW: { x: 36, y: 14 },
    ST: { x: 64, y: 14 },
  },
};

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
}

function extractClubInitials(name = '') {
  return String(name || '')
    .replace(/[^A-Za-zÄÖÜäöüß0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .map((part) => part[0] ?? '')
    .slice(0, 3)
    .join('')
    .toUpperCase() || 'FUT';
}

function extractSurname(name = '') {
  const parts = String(name ?? '').trim().split(/\s+/).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : 'Spieler';
}

function extractPrimaryPos(position = '', fallback = 'CM') {
  const token = String(position || '').split(/[,/\s-]+/).map((s) => s.trim()).filter(Boolean)[0];
  return (token || fallback).toUpperCase().slice(0, 4);
}

function formatGermanDateDe(value = '') {
  const raw = String(value || '').trim();
  const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return `${isoMatch[3]}.${isoMatch[2]}.${isoMatch[1]}`;
  return raw;
}

function defaultRoleForOvr(rating = 76) {
  const ovr = Number(rating) || 76;
  if (ovr >= 86) return 'Schlüsselspieler';
  if (ovr >= 81) return 'Wichtig';
  if (ovr >= 75) return 'Rotation';
  return 'Perspektivspieler';
}

function resolvePlayerCardStatus(player, league) {
  const today = String(league?.gameSession?.currentDate || league?.currentDate || '').slice(0, 10);
  const dyn = league?.playerDynamics?.[player?.id] || null;
  const contract = league?.contracts?.[player?.id] || null;
  const moraleEntry = league?.playerMorale?.[player?.id] || null;

  const injuries = Array.isArray(league?.injuries) ? league.injuries : [];
  const injuryRec = injuries.find((entry) => (
    entry
    && entry.playerId === player?.id
    && entry.returnDate
    && (!today || String(entry.returnDate).slice(0, 10) > today)
  ));
  const directUntil = String(player?.injuredUntil || '').slice(0, 10);
  const hasDirectInjury = Boolean(directUntil && (!today || directUntil > today));

  const injury = injuryRec
    ? {
      returnDate: String(injuryRec.returnDate).slice(0, 10),
      dateDe: formatGermanDateDe(injuryRec.returnDate),
      type: injuryRec.type || injuryRec.injury || 'Verletzung',
    }
    : (hasDirectInjury
      ? {
        returnDate: directUntil,
        dateDe: formatGermanDateDe(directUntil),
        type: player?.injuryType || 'Verletzung',
      }
      : null);

  const gmTrustRaw = dyn?.gmTrust ?? moraleEntry?.gmTrust ?? player?.gmTrust;
  const gmTrust = Number.isFinite(Number(gmTrustRaw)) ? Math.max(0, Math.min(100, Math.round(Number(gmTrustRaw)))) : null;
  const promisedRole = String(dyn?.promisedRole || contract?.promisedRole || player?.promisedRole || (league ? defaultRoleForOvr(player?.rating) : ''));
  const transferListed = Boolean(dyn?.transferListed ?? moraleEntry?.transferListed ?? player?.transferListed);

  return { injury, gmTrust, promisedRole, transferListed };
}

export function getFutCardTierMeta(ratingValue) {
  const rating = Number(ratingValue) || 0;
  const isHolo90 = rating >= 90;
  const tierClass = isHolo90
    ? 'is-toty-holo'
    : rating >= 84
      ? 'is-gold-rare'
      : 'is-cobalt-pro';
  return { rating, isHolo90, tierClass };
}

function resolveFutSlotCoords(formation, slot) {
  const presetMap = FUT_FORMATION_COORDS[formation];
  const mapped = presetMap?.[slot.id];
  if (mapped) return mapped;
  return { x: Number(slot.x) || 50, y: Number(slot.y) || 50 };
}

function renderSixStatBars(hex) {
  const axes = [
    ['PAC', hex.PAC],
    ['SHO', hex.SHO],
    ['PAS', hex.PAS],
    ['DRI', hex.DRI],
    ['DEF', hex.DEF],
    ['PHY', hex.PHY],
  ];
  return axes.map(([label, raw]) => {
    const val = Math.max(40, Math.min(99, Math.round(Number(raw) || 70)));
    const pct = Math.max(12, Math.min(100, Math.round(((val - 35) / 64) * 100)));
    const elite = val >= 90 ? ' is-elite' : '';
    return `<span class="fut-stat-bar-row"><i>${label}</i><span class="fut-stat-bar-track"><span class="fut-stat-bar-fill${elite}" style="--stat-pct:${pct}%"></span></span><b>${val}</b></span>`;
  }).join('');
}

function computeSquadKpis(roster, starterPlayers) {
  const sample = starterPlayers.length ? starterPlayers : roster.slice(0, 11);
  if (!sample.length) {
    return { teamOvr: '—', attOvr: '—', midOvr: '—', defOvr: '—' };
  }
  const avg = (items, fallback) => (items.length
    ? Math.round(items.reduce((sum, p) => sum + (Number(p.rating) || 76), 0) / items.length)
    : fallback);

  const enriched = sample.map((p) => ({
    rating: Number(p.rating) || 76,
    role: p.role || derivePesProfile(p)?.role || 'CM',
  }));
  const teamOvr = avg(enriched, 78);
  const attackers = enriched.filter((p) => ['ST', 'WG', 'AM'].includes(p.role));
  const midfielders = enriched.filter((p) => ['CM', 'DM', 'AM'].includes(p.role));
  const defenders = enriched.filter((p) => ['CB', 'FB', 'GK'].includes(p.role));

  return {
    teamOvr,
    attOvr: avg(attackers, teamOvr),
    midOvr: avg(midfielders, teamOvr),
    defOvr: avg(defenders, teamOvr),
  };
}

export function toggleFutCardElement(cardEl) {
  if (!cardEl) return false;
  const nextFlipped = !cardEl.classList.contains('is-flipped');
  cardEl.classList.toggle('is-flipped', nextFlipped);
  const key = cardEl.dataset?.futCardKey;
  if (key) {
    if (nextFlipped) flippedCardKeys.add(key);
    else flippedCardKeys.delete(key);
  }
  const btn = cardEl.querySelector?.('[data-fut-flip]');
  if (btn) btn.setAttribute('aria-pressed', nextFlipped ? 'true' : 'false');
  return nextFlipped;
}

if (typeof document !== 'undefined' && !document.__slFutSquadFlipBound) {
  document.__slFutSquadFlipBound = true;

  // Capture-phase click handler ensures flipping a card NEVER bubbles/triggers slot selection or assignment
  document.addEventListener('click', (event) => {
    const flipTrigger = event.target?.closest?.('[data-fut-flip]');
    if (flipTrigger) {
      event.preventDefault();
      event.stopPropagation();
      const card = flipTrigger.closest('.fut-card');
      toggleFutCardElement(card);
      return;
    }

    const filterBtn = event.target?.closest?.('[data-sq-bench-filter]');
    if (filterBtn) {
      event.preventDefault();
      const nextFilter = filterBtn.getAttribute('data-sq-bench-filter') || 'ALL';
      activeBenchFilter = nextFilter;
      const hub = filterBtn.closest('.fut-squad-hub');
      if (hub) {
        hub.querySelectorAll('[data-sq-bench-filter]').forEach((btn) => {
          const isActive = (btn.getAttribute('data-sq-bench-filter') || 'ALL') === nextFilter;
          btn.classList.toggle('is-active', isActive);
          btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
        });
        hub.querySelectorAll('.fut-bench-grid .fut-card.is-bench-card').forEach((cardEl) => {
          const sector = cardEl.getAttribute('data-bench-sector') || 'MID';
          const visible = nextFilter === 'ALL' || sector === nextFilter;
          cardEl.hidden = !visible;
        });
      }
    }
  }, true);

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const roleBtn = event.target?.closest?.('.fut-squad-hub [role="button"][data-action]');
    if (!roleBtn) return;
    event.preventDefault();
    roleBtn.click();
  });

  document.addEventListener('pointermove', (event) => {
    const holoCard = event.target?.closest?.('.fut-card.is-holo-90');
    if (!holoCard) return;
    const rect = holoCard.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const xPct = Math.max(0, Math.min(100, ((event.clientX - rect.left) / rect.width) * 100));
    const yPct = Math.max(0, Math.min(100, ((event.clientY - rect.top) / rect.height) * 100));
    const angle = Math.round(110 + ((xPct - 50) * 0.9) + ((yPct - 50) * 0.5));
    holoCard.style.setProperty('--holo-x', `${xPct.toFixed(1)}%`);
    holoCard.style.setProperty('--holo-y', `${yPct.toFixed(1)}%`);
    holoCard.style.setProperty('--holo-angle', `${angle}deg`);
  }, { passive: true });
}

/** Shared PlayerCard-style shell (frame + rail + portrait + nameplate / back dossier). */
function renderPlayerCardShell({
  posShort,
  fitValueHtml = '',
  crestHtml,
  crestSmHtml,
  flagHtml,
  flagSmHtml,
  portraitHtml = '',
  ratingPillHtml = '',
  headRatingHtml = '',
  firstName,
  surname,
  clubLabel,
  fullName,
  barsHtml,
  seasonsHtml,
  seasonLabel = 'Saison',
  metaHtml = '',
  extrasHtml = '',
  frontExtraHtml = '',
}) {
  return `
    <span class="fut-card-face fut-card-front">
      <span class="fut-holo-foil" aria-hidden="true"></span>
      <span class="pc-frame">
        <span class="pc-deco" aria-hidden="true"></span>
        <span class="pc-main">
          <span class="pc-rail">
            <span class="pc-pos">${posShort}</span>
            ${fitValueHtml}
            <span class="pc-rule"></span>
          </span>
          <span class="pc-portrait">${portraitHtml}${ratingPillHtml}</span>
        </span>
        <span class="pc-nameplate">
          <b class="pc-name-first">${firstName}</b>
          <strong class="pc-name-last">${surname}</strong>
          <small class="pc-sub">${clubLabel}</small>
        </span>
        ${frontExtraHtml}
      </span>
    </span>
    <span class="fut-card-face fut-card-back">
      <span class="fut-holo-foil" aria-hidden="true"></span>
      <span class="pc-frame">
        <span class="pc-deco" aria-hidden="true"></span>
        <span class="pc-head">
          <span class="pc-id"><b>${fullName}</b><small>${posShort} · ${clubLabel}</small></span>
          ${headRatingHtml}
        </span>
        <span class="pc-label">Attribute</span>
        <span class="pc-bars">${barsHtml}</span>
        <span class="pc-label">${seasonLabel}</span>
        <span class="pc-seasons">${seasonsHtml}</span>
        ${metaHtml}
        <span class="pc-extras">${extrasHtml}</span>
      </span>
    </span>`;
}

function renderFutCardFaces({
  player,
  profile,
  rating,
  posShort,
  shirtNo,
  isHolo90,
  slotLabel = '',
  fitBadge = '',
  isBench = false,
  statusMeta = null,
  playerStat = null,
  league = null,
  team = null,
}) {
  const hex = profile?.hexagon || { PAC: 75, SHO: 75, PAS: 75, DRI: 75, DEF: 75, PHY: 75 };
  const foot = player.preferredFoot || profile?.preferredFoot || profile?.foot || 'Rechts';
  const age = Number(player.age || profile?.age) || 24;
  const styleLabel = player.playingStyle || profile?.playingStyle || 'Allrounder';
  const clubLabel = player.originClub || player.currentClub || profile?.originClub || profile?.currentClub || 'Super League';
  const displaySurname = extractSurname(player.name);
  const firstName = String(player.name || '').split(' ')[0] || '';
  const portraitHtml = renderPlayerPortrait(player, {
    className: 'fut-card-portrait',
    size: 78,
    alt: player.name,
  });
  const crestTarget = team || { id: player.teamId || player.clubId || '', name: clubLabel };
  const crestHtml = renderClubCrest(crestTarget, { league, size: 26 });
  const crestSmHtml = renderClubCrest(crestTarget, { league, size: 20 });
  const flagHtml = renderNationFlagSvg(profile?.nationality || player.nationality || '', { className: 'pc-flag-svg' });
  // Outer element keeps the exact test-contract class; the metal Panchang
  // numeral lives in an inner <b> so the class attribute stays pristine.
  const ratingCls = isBench ? 'squad-player-rating' : 'squad-slot-ovr-btn';
  const ratingHtml = `<span class="${ratingCls}" role="button" tabindex="0" data-action="open-pes-player" data-player-id="${escapeHtml(player.id)}" title="FIFA 16 Werte öffnen"><b class="pc-rating pc-metal">${rating || '—'}</b></span>`;
  // Fit = percent label with the circular gauge beneath it (no cramped inner
  // numeral); club crest & nation flag retired from the card by request.
  const slotFitLocal = evaluateSlotFit(player.position, slotLabel || posShort);
  const fitValue = Math.max(0, Math.min(100, Number(slotFitLocal?.fit) || 0));
  const fitCirc = 94.2;
  const fitValueMarkup = `<span class="pc-fit" title="${escapeHtml(slotFitLocal?.roleLabel || 'Passung')} · ${fitValue}% Fit"><b>${fitValue}%</b><span class="pc-fit-ring"><svg viewBox="0 0 36 36" aria-hidden="true"><circle class="ring-bg" cx="18" cy="18" r="15"></circle><circle class="ring-val" cx="18" cy="18" r="15" stroke-dasharray="${((fitValue / 100) * fitCirc).toFixed(1)} ${fitCirc}"></circle></svg></span></span>`;
  const st = playerStat || {};
  const avg = Number(st.averageRating ?? st.avgRating ?? 0);
  const seasonsHtml = [
    ['Spiele', st.matches ?? st.appearances ?? '—'],
    ['Tore', st.goals ?? '—'],
    ['Assists', st.assists ?? '—'],
    ['Ø Note', avg ? avg.toFixed(1) : '—'],
  ].map(([k, v]) => `<span class="pc-season-cell"><b>${v}</b><i>${k}</i></span>`).join('');
  const barsHtml = renderSixStatBars(hex);
  const frontStatusBadges = [];
  if (statusMeta?.injury) {
    frontStatusBadges.push(`<span class="fut-status-badge is-injured" title="${escapeHtml(`${statusMeta.injury.type} bis ${statusMeta.injury.dateDe}`)}">Verletzt bis ${escapeHtml(statusMeta.injury.dateDe)}</span>`);
  }
  if (statusMeta?.transferListed) {
    frontStatusBadges.push('<span class="fut-status-badge is-transfer-listed" title="Auf der Transferliste">Transferliste</span>');
  }
  const frontExtraHtml = frontStatusBadges.length
    ? `<span class="fut-card-status-strip pc-status-strip">${frontStatusBadges.join('')}</span>`
    : '';
  const backStatusBits = [];
  if (statusMeta?.promisedRole) backStatusBits.push(`<span>Rolle: ${escapeHtml(statusMeta.promisedRole)}</span>`);
  if (statusMeta?.gmTrust !== null && statusMeta?.gmTrust !== undefined) backStatusBits.push(`<span>GM-Trust: ${statusMeta.gmTrust}/100</span>`);
  if (statusMeta?.transferListed) backStatusBits.push('<span class="fut-back-flag is-transfer-listed">Transferliste</span>');
  if (statusMeta?.injury) backStatusBits.push(`<span class="fut-back-flag is-injured">Verletzt bis ${escapeHtml(statusMeta.injury.dateDe)}</span>`);
  const metaHtml = `<span class="pc-meta">${age} J. · Fuß: ${escapeHtml(foot)} · ${escapeHtml(styleLabel)}${backStatusBits.length ? ` · ${backStatusBits.join(' · ')}` : ''}</span>`;
  const extrasHtml = `<span class="squad-slot-ovr-btn" role="button" tabindex="0" data-action="open-pes-player" data-player-id="${escapeHtml(player.id)}" title="Komplettes Spielerprofil öffnen">Vollprofil</span>`;

  return `<span class="fut-card-flip-inner">${renderPlayerCardShell({
    posShort,
    fitValueHtml: isBench ? '' : fitValueMarkup,
    crestHtml,
    crestSmHtml,
    flagHtml,
    flagSmHtml: flagHtml,
    portraitHtml,
    ratingPillHtml: `<span class="${ratingCls}" role="button" tabindex="0" data-action="open-pes-player" data-player-id="${escapeHtml(player.id)}" title="FIFA 16 Werte öffnen"><b class="pc-rating pc-metal">${rating || '—'}</b></span>`,
    headRatingHtml: `<b class="pc-rating sm pc-metal">${rating || '—'}</b>`,
    firstName: escapeHtml(firstName),
    surname: escapeHtml(displaySurname),
    clubLabel: escapeHtml(clubLabel),
    fullName: escapeHtml(player.name),
    barsHtml,
    seasonsHtml,
    metaHtml,
    extrasHtml,
    frontExtraHtml,
  })}</span>`;
}

export function renderSquadView({
  team,
  roster,
  squad,
  slots,
  canEdit,
  selectedPlayerId = '',
  shirtNumbers = {},
  league = null,
}) {
  const starterIds = new Set(Object.values(squad.starters).filter(Boolean));
  const playersById = new Map(roster.map((player) => [player.id, player]));
  const startersCount = starterIds.size;
  const activeFormation = squad.formation || '4-3-3';
  const activePreset = squad.tacticalPreset || 'gegenpressing';
  const effectiveSlots = slots && activeFormation === '4-3-3' ? slots : getFormationSlots(activeFormation);

  const starterPlayers = effectiveSlots
    .map((slot) => playersById.get(squad.starters[slot.id] || ''))
    .filter(Boolean);
  const { teamOvr, attOvr, midOvr, defOvr } = computeSquadKpis(roster, starterPlayers);

  const pitchSlots = effectiveSlots.map((slot) => {
    const playerId = squad.starters[slot.id] || '';
    const player = playersById.get(playerId);
    const action = !canEdit ? '' : (selectedPlayerId || !player ? 'assign-squad-slot' : 'select-squad-slot-player');
    const title = player ? `${player.name}, ${slot.label}` : `${slot.label}: Platz frei`;
    const selected = playerId && playerId === selectedPlayerId ? ' is-selected' : '';
    const coords = resolveFutSlotCoords(activeFormation, slot);
    const anchorStyle = `--fut-x:${coords.x}%;--fut-y:${coords.y}%;--slot-x:${Number(slot.x)}%;--slot-y:${Number(slot.y)}%`;

    if (!player) {
      return `<div class="fut-slot-anchor" style="${anchorStyle}"><button type="button" class="squad-slot is-empty" style="--slot-x:${Number(slot.x)}%;--slot-y:${Number(slot.y)}%" data-slot-id="${escapeHtml(slot.id)}" ${action ? `data-action="${action}"` : ''} ${canEdit ? 'data-drop-target="true"' : ''} aria-label="${escapeHtml(title)}" ${canEdit ? 'aria-dropeffect="move"' : 'disabled'}><span class="fut-empty-crest" aria-hidden="true">+</span><span class="squad-slot-role">${escapeHtml(slot.id)}</span><span class="fut-empty-role-sub">${escapeHtml(slot.label.trim())}</span><span class="squad-player-name">${canEdit ? (selectedPlayerId ? 'Hier aufstellen' : 'Spieler wählen') : 'Offen'}</span></button></div>`;
    }

    const profile = player.hexagon ? player : derivePesProfile(player);
    const { rating, isHolo90, tierClass } = getFutCardTierMeta(player.rating ?? profile?.rating);
    const shirtNo = shirtNumbers[player.id] || player.shirtNumber || '';
    const posShort = extractPrimaryPos(player.position, slot.id);
    const slotFit = evaluateSlotFit(player.position, slot.id);
    const fitBadge = `<span class="squad-slot-fit is-${slotFit.status}" title="${escapeHtml(slotFit.roleLabel)} (${slotFit.fit}% Passung)">${slotFit.fit}% Fit</span>`;
    const cardKey = `slot:${slot.id}:${player.id}`;
    const isFlipped = flippedCardKeys.has(cardKey);

    const statusMeta = resolvePlayerCardStatus(player, league);
    const facesHtml = renderFutCardFaces({
      player,
      profile,
      rating,
      posShort,
      shirtNo,
      isHolo90,
      slotLabel: slot.id,
      fitBadge,
      isBench: false,
      statusMeta,
      playerStat: league?.playerStats?.[player.id] || null,
      league,
      team,
    });

    return `<div class="fut-slot-anchor" style="${anchorStyle}"><div class="fut-card is-pitch-card ${tierClass}${isHolo90 ? ' is-holo-90' : ''}${isFlipped ? ' is-flipped' : ''}${selected ? ' is-selected-card' : ''}${statusMeta.injury ? ' is-injured-card' : ''}" ${isHolo90 ? 'data-holo-card="1"' : ''} data-fut-card="1" data-fut-card-key="${escapeHtml(cardKey)}"><button type="button" class="squad-slot is-filled${selected}" style="--slot-x:${Number(slot.x)}%;--slot-y:${Number(slot.y)}%" data-slot-id="${escapeHtml(slot.id)}" data-player-id="${escapeHtml(playerId)}" ${action ? `data-action="${action}"` : ''} ${canEdit ? 'data-drop-target="true"' : ''} aria-label="${escapeHtml(title)}" ${canEdit ? 'aria-dropeffect="move"' : ''} ${canEdit ? 'draggable="true"' : ''}>${facesHtml}</button><button type="button" class="fut-flip-trigger" data-fut-flip="1" aria-pressed="${isFlipped ? 'true' : 'false'}" title="Karte umdrehen für Detail-Stats">↻</button></div></div>`;
  }).join('');

  const bench = roster.filter((player) => !starterIds.has(player.id));
  const benchCounts = { ALL: bench.length, GK: 0, DEF: 0, MID: 0, ATT: 0 };
  for (const player of bench) {
    const sec = resolveBenchSector(player.position);
    benchCounts[sec] = (benchCounts[sec] || 0) + 1;
  }
  const benchFilterHtml = `
    <div class="sl-sq-filter-bar" role="toolbar" aria-label="Bank nach Position filtern">
      ${BENCH_FILTER_GROUPS.map((grp) => {
        const isActive = activeBenchFilter === grp.key;
        const count = benchCounts[grp.key] ?? 0;
        return `<button type="button" class="sl-sq-filter-pill${isActive ? ' is-active' : ''}" data-sq-bench-filter="${grp.key}" aria-pressed="${isActive ? 'true' : 'false'}"><span>${grp.label}</span><span class="sl-sq-count-chip">${count}</span></button>`;
      }).join('')}
    </div>
  `;

  const benchCards = bench.length ? bench.map((player) => {
    const profile = player.hexagon ? player : derivePesProfile(player);
    const { rating, isHolo90, tierClass } = getFutCardTierMeta(player.rating ?? profile?.rating);
    const shirtNo = shirtNumbers[player.id] || player.shirtNumber || '';
    const posShort = extractPrimaryPos(player.position, 'SUB');
    const benchSector = resolveBenchSector(player.position);
    const isHiddenByFilter = activeBenchFilter !== 'ALL' && benchSector !== activeBenchFilter;
    const isSelected = player.id === selectedPlayerId;
    const cardKey = `bench:${player.id}`;
    const isFlipped = flippedCardKeys.has(cardKey);
    const statusMeta = resolvePlayerCardStatus(player, league);

    const facesHtml = renderFutCardFaces({
      player,
      profile,
      rating,
      posShort,
      shirtNo,
      isHolo90,
      isBench: true,
      statusMeta,
      playerStat: league?.playerStats?.[player.id] || null,
      league,
      team,
    });

    const interactiveWrap = canEdit
      ? `<button type="button" class="squad-player-card${isSelected ? ' is-selected' : ''}" data-action="select-squad-player" data-player-id="${escapeHtml(player.id)}" draggable="true" aria-pressed="${isSelected}" aria-label="${escapeHtml(player.name)}">${facesHtml}</button>`
      : `<div class="squad-player-card is-readonly" aria-label="${escapeHtml(player.name)}">${facesHtml}</div>`;

    return `<div class="fut-card is-bench-card ${tierClass}${isHolo90 ? ' is-holo-90' : ''}${isFlipped ? ' is-flipped' : ''}${isSelected ? ' is-selected-card' : ''}${statusMeta.injury ? ' is-injured-card' : ''}" ${isHolo90 ? 'data-holo-card="1"' : ''} data-fut-card="1" data-fut-card-key="${escapeHtml(cardKey)}" data-bench-sector="${benchSector}"${isHiddenByFilter ? ' hidden' : ''}>${interactiveWrap}<button type="button" class="fut-flip-trigger" data-fut-flip="1" aria-pressed="${isFlipped ? 'true' : 'false'}" title="Karte umdrehen für Detail-Stats">↻</button></div>`;
  }).join('')
    : '<div class="squad-empty-bench">Noch keine Bankspieler.</div>';

  const formationButtons = Object.keys(FORMATION_PRESETS).map((fmt) => `
    <button type="button" class="pes-mode-pill ${activeFormation === fmt ? 'is-active' : ''}" ${canEdit ? `data-action="set-squad-formation" data-formation="${escapeHtml(fmt)}"` : 'disabled'}>${escapeHtml(fmt)}</button>
  `).join('');

  const presetOptions = TACTICAL_PRESETS.map((preset) => `
    <option value="${escapeHtml(preset.id)}" ${activePreset === preset.id ? 'selected' : ''}>${escapeHtml(preset.label)} (Tempo ${preset.tempo} · Pressing ${preset.pressure})</option>
  `).join('');

  const selectedPlayer = playersById.get(selectedPlayerId) || roster[0] || null;
  const selectedPlayerShirt = selectedPlayer ? (shirtNumbers[selectedPlayer.id] || selectedPlayer.shirtNumber || 10) : 10;

  const tacticsToolbarHtml = canEdit ? `
    <div class="squad-tactics-toolbar sl-sq-toolbar" aria-label="Formation, Taktik und Rückennummern">
      <div class="squad-tactics-group sl-sq-toolbar-group">
        <span class="squad-toolbar-label">FORMATION</span>
        <div class="pes-mode-pills sl-sq-segmented">${formationButtons}</div>
      </div>
      <span class="sl-sq-vdivider" aria-hidden="true"></span>
      <div class="squad-tactics-group sl-sq-toolbar-group">
        <label class="squad-toolbar-label" for="squad-preset-select">TAKTIK-STIL</label>
        <select id="squad-preset-select" class="sl-sq-select" data-squad-preset-select>${presetOptions}</select>
      </div>
      ${selectedPlayer ? `
        <span class="sl-sq-vdivider" aria-hidden="true"></span>
        <div class="squad-tactics-group sl-sq-toolbar-group">
          <label class="squad-toolbar-label" for="squad-shirt-number">TRIKOT-NR. (${escapeHtml(extractSurname(selectedPlayer.name))})</label>
          <div class="sl-sq-shirt-row">
            <input id="squad-shirt-number" class="sl-sq-input" type="number" min="1" max="99" value="${Number(selectedPlayerShirt)}" data-squad-shirt-player="${escapeHtml(selectedPlayer.id)}">
            <button type="button" class="button light small sl-sq-save-btn" data-action="save-shirt-number" data-player-id="${escapeHtml(selectedPlayer.id)}">Nr. speichern</button>
          </div>
        </div>
      ` : ''}
      <div class="squad-tactics-group sl-sq-toolbar-cta">
        <button type="button" class="button primary small fut-autofill-cta sl-sq-autofill-cta" data-action="auto-fill-squad">Beste 11 automatisch aufstellen</button>
      </div>
    </div>
  ` : '';

  const clubCrestHtml = renderClubCrest(team, {
    league,
    size: 44,
    className: 'fut-club-crest-badge',
    alt: `${team?.name || 'Verein'} Wappen`,
  });

  const startersTone = startersCount >= 11 ? 'is-emerald' : (startersCount >= 8 ? 'is-gold' : 'is-rose');

  return `<section class="squad-hub fut-squad-hub sl-sq-root${selectedPlayerId ? ' has-active-selection' : ''}" data-testid="fut-squad-hub"><header class="squad-heading fut-command-ribbon sl-sq-header"><div class="fut-club-identity sl-sq-identity"><div class="fut-club-crest sl-sq-crest">${clubCrestHtml}</div><div class="fut-club-copy sl-sq-title-block"><div class="sl-sq-title-row"><h2>${escapeHtml(team.name)}</h2><span class="sl-sq-context-pill">${escapeHtml(activeFormation)}</span><span class="sl-sq-readiness-chip ${startersTone}">${startersCount}/11 Startelf</span></div><p>${roster.length} Spieler im Kader · ${bench.length} auf der Bank</p></div></div><div class="fut-team-kpis sl-sq-kpis" aria-label="Team-Stärke"><div class="fut-ovr-shield sl-sq-ovr-kpi" title="Team-Gesamtstärke"><small>TEAM OVR</small><strong>${teamOvr}</strong></div><span class="sl-sq-vdivider" aria-hidden="true"></span><div class="fut-sector-pills sl-sq-sectors"><span><small>ATT</small><b>${attOvr}</b></span><span><small>MID</small><b>${midOvr}</b></span><span><small>DEF</small><b>${defOvr}</b></span></div>${canEdit ? '<span class="squad-edit-status sl-sq-mode-chip is-editable">AUFSTELLUNG BEARBEITEN</span>' : '<span class="squad-edit-status sl-sq-mode-chip is-readonly">NUR ANSEHEN</span>'}</div></header>${tacticsToolbarHtml}<div class="squad-layout fut-stage-layout sl-sq-stage"><section class="squad-pitch-panel fut-pitch-stage sl-sq-pitch-panel" aria-label="Aufstellung"><div class="squad-formation-label fut-pitch-topbar sl-sq-pitch-bar"><div class="fut-formation-tag">${escapeHtml(activeFormation)} <span>FORMATION</span></div><div class="fut-pitch-legend"><span class="fut-legend-item is-gold">84–89 GOLD RARE</span><span class="fut-legend-item is-flip">KARTE UMDREHEN</span></div></div><div class="squad-pitch fut-stadium-turf" role="group" aria-label="Fußballfeld mit elf Aufstellungsplätzen"><div class="fut-turf-glow" aria-hidden="true"></div><div class="pitch-line pitch-halfway"></div><div class="pitch-circle"></div><div class="pitch-center-spot" aria-hidden="true"></div><div class="pitch-box pitch-box-top"></div><div class="pitch-goal-box pitch-goal-box-top" aria-hidden="true"></div><div class="pitch-arc pitch-arc-top" aria-hidden="true"></div><div class="pitch-box pitch-box-bottom"></div><div class="pitch-goal-box pitch-goal-box-bottom" aria-hidden="true"></div><div class="pitch-arc pitch-arc-bottom" aria-hidden="true"></div>${pitchSlots}</div></section><aside class="squad-bench fut-bench-dock sl-sq-bench-panel" aria-label="Bankspieler"><header class="sl-sq-bench-header"><div class="sl-sq-bench-title"><h3>BANK (${bench.length})</h3><span class="sl-sq-count-chip">${roster.length} Kader</span></div>${canEdit ? '<span class="sl-sq-bench-hint">Drag &amp; Drop · ↻ Stats · OVR Profil</span>' : '<span class="sl-sq-bench-hint">↻ Stats · OVR Profil</span>'}</header>${benchFilterHtml}<div class="squad-bench-list fut-bench-grid">${benchCards}</div></aside></div></section>`;
}
