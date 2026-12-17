import {
  derivePesProfile,
  getPesStatTier,
  PES_ATTRIBUTE_GROUPS,
  PES_HEXAGON_AXES,
} from './pes-core.mjs';
import { renderPlayerPortrait } from './player-faces.mjs';
import {
  getPlayerContract,
  getPlayerScoutingReport,
  isPlayerShortlisted,
} from './scouting-talent-core.mjs';
import { getPlayerMorale } from './player-morale-core.mjs';
import { calculatePlayerMarketValue } from './transfer-core.mjs';
import { icon } from './icons.mjs';

function escapeHtml(value = '') {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[char]);
}

function hashSeed(input = '') {
  const str = String(input);
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function maskAttrLevel1(val, seedKey) {
  const n = Math.max(40, Math.min(99, Math.round(Number(val) || 70)));
  const h = hashSeed(seedKey);
  const low = 3 + (h % 2);
  const high = 3 + ((h >>> 3) % 2);
  const shift = ((h >>> 5) % 3) - 1;
  const min = Math.max(40, Math.min(n, n - low + (shift < 0 ? shift : 0)));
  const max = Math.min(99, Math.max(n, n + high + (shift > 0 ? shift : 0)));
  return `${min}–${max}`;
}

export function renderPesHexagonSvg(hexagon = {}, { size = 300, masked = false, maskedLabels = null } = {}) {
  const width = Math.round(size * 1.16);
  const height = size;
  const cx = width / 2;
  const cy = height / 2;
  const maxRadius = size * 0.31;
  const labelRadius = size * 0.445;
  const rings = [55, 70, 85, 99];

  const pointFor = (axisIndex, statValue, radiusScale = maxRadius) => {
    const angle = (-Math.PI / 2) + (axisIndex * (Math.PI * 2)) / 6;
    const normalized = Math.max(0.18, Math.min(1, (Math.max(40, Number(statValue) || 40) - 35) / 64));
    const r = radiusScale * normalized;
    return {
      x: Number((cx + Math.cos(angle) * r).toFixed(1)),
      y: Number((cy + Math.sin(angle) * r).toFixed(1)),
    };
  };

  const gridPolygons = rings.map((ringVal) => {
    const pts = PES_HEXAGON_AXES.map((_, idx) => {
      const pt = pointFor(idx, ringVal);
      return `${pt.x},${pt.y}`;
    }).join(' ');
    return `<polygon points="${pts}" class="pes-hex-ring ${ringVal === 99 ? 'is-outer' : ''}" />`;
  }).join('');

  const axisLines = PES_HEXAGON_AXES.map((_, idx) => {
    const outer = pointFor(idx, 99);
    return `<line x1="${cx}" y1="${cy}" x2="${outer.x}" y2="${outer.y}" class="pes-hex-axis" />`;
  }).join('');

  const valuePoints = PES_HEXAGON_AXES.map((axis, idx) => pointFor(idx, hexagon[axis.key] ?? 75));
  const polygonPoints = valuePoints.map((pt) => `${pt.x},${pt.y}`).join(' ');

  const vertexDots = valuePoints.map((pt, idx) => {
    const key = PES_HEXAGON_AXES[idx].key;
    const val = hexagon[key] ?? 75;
    const tierClass = masked ? 'tier-60' : getPesStatTier(val);
    return `<circle cx="${pt.x}" cy="${pt.y}" r="4.8" class="pes-hex-dot ${tierClass}" />`;
  }).join('');

  const axisLabels = PES_HEXAGON_AXES.map((axis, idx) => {
    const angle = (-Math.PI / 2) + (idx * (Math.PI * 2)) / 6;
    const lx = Number((cx + Math.cos(angle) * labelRadius).toFixed(1));
    const ly = Number((cy + Math.sin(angle) * labelRadius).toFixed(1));
    const val = Math.round(Number(hexagon[axis.key]) || 75);
    const labelText = masked
      ? (maskedLabels?.[axis.key] ?? '??')
      : String(val);
    const tierClass = masked ? 'tier-60' : getPesStatTier(val);
    return `
      <g class="pes-hex-label-group" transform="translate(${lx}, ${ly})">
        <rect x="-25" y="-17" width="50" height="34" rx="8" class="pes-hex-label-pill" />
        <text y="-4" text-anchor="middle" class="pes-hex-axis-name">${escapeHtml(axis.label)}</text>
        <text y="11" text-anchor="middle" class="pes-hex-axis-val ${tierClass}">${escapeHtml(labelText)}</text>
      </g>
    `;
  }).join('');

  return `
    <svg class="pes-hexagon-svg bee-hex-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="FIFA 16 6-Achsen Hexagon-Radar">
      <defs>
        <linearGradient id="pesHexFillGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="var(--sl-gold, #e2c07c)" stop-opacity="0.34" />
          <stop offset="58%" stop-color="rgb(var(--club-primary-rgb, 143, 176, 212))" stop-opacity="0.22" />
          <stop offset="100%" stop-color="rgb(var(--club-secondary-rgb, 95, 135, 184))" stop-opacity="0.32" />
        </linearGradient>
      </defs>
      ${gridPolygons}
      ${axisLines}
      <polygon points="${polygonPoints}" class="pes-hex-data-polygon" fill="url(#pesHexFillGrad)" />
      ${vertexDots}
      ${axisLabels}
    </svg>
  `;
}

export function renderPesPlayerModal(rawPlayer, league = null, { managerTeamId = '', activeManagerTeamId = '', enforceScouting = false } = {}) {
  if (!rawPlayer) return '';
  const profile = derivePesProfile(rawPlayer, league);
  if (!profile) return '';

  const effectiveTeamId = managerTeamId || activeManagerTeamId || '';
  const report = getPlayerScoutingReport(league, effectiveTeamId, rawPlayer);
  const scoutLevel = !enforceScouting || report.isOwnPlayer ? 2 : report.level;
  const isFullyScouted = scoutLevel >= 2;

  const deltaLabel = !isFullyScouted
    ? 'Scouting erforderlich'
    : profile.ratingDelta > 0
      ? `+${profile.ratingDelta} Saison-Form${profile.matchBoost ? ` (+${profile.matchBoost} Match-Boost)` : ''}`
      : profile.ratingDelta < 0
        ? `${profile.ratingDelta} Alterskurve`
        : '±0 Stabil';
  const deltaClass = !isFullyScouted
    ? 'is-neutral'
    : profile.ratingDelta > 0 ? 'is-up' : profile.ratingDelta < 0 ? 'is-down' : 'is-neutral';

  const displayOvr = isFullyScouted ? `${profile.rating}` : report.displayedOvr;
  const displayPot = isFullyScouted ? `${profile.potential}` : report.displayedPotential;

  const hexForRadar = isFullyScouted
    ? profile.hexagon
    : scoutLevel === 1
      ? report.hexagonMidpoints
      : { SHO: 65, PAS: 65, DRI: 65, PAC: 65, PHY: 65, DEF: 65 };

  const maskedRadarLabels = isFullyScouted
    ? null
    : scoutLevel === 1
      ? {
          SHO: `~${report.hexagonMidpoints.SHO}`,
          PAS: `~${report.hexagonMidpoints.PAS}`,
          DRI: `~${report.hexagonMidpoints.DRI}`,
          PAC: `~${report.hexagonMidpoints.PAC}`,
          PHY: `~${report.hexagonMidpoints.PHY}`,
          DEF: `~${report.hexagonMidpoints.DEF}`,
        }
      : { SHO: '??', PAS: '??', DRI: '??', PAC: '??', PHY: '??', DEF: '??' };

  const hexSummaryTiles = PES_HEXAGON_AXES.map((axis) => {
    const val = profile.hexagon[axis.key] ?? 75;
    const tier = isFullyScouted ? getPesStatTier(val) : 'tier-60';
    const textVal = isFullyScouted ? `${val}` : (report.hexagonDisplay?.[axis.key] ?? '??');
    return `
      <div class="pes-hex-stat-chip">
        <small>${escapeHtml(axis.fullLabel)}</small>
        <strong class="pes-stat-badge ${tier}">${escapeHtml(textVal)}</strong>
      </div>
    `;
  }).join('');

  const attributeGroupsHtml = PES_ATTRIBUTE_GROUPS.map((group) => {
    const groupVals = group.stats.map((stat) => Number(profile.attributes[stat.key]) || 70);
    const groupAvg = Math.round(groupVals.reduce((sum, v) => sum + v, 0) / Math.max(1, groupVals.length));
    const groupAvgTier = isFullyScouted ? getPesStatTier(groupAvg) : 'tier-60';
    const groupAvgLabel = isFullyScouted ? `${groupAvg}` : (scoutLevel === 1 ? `~${groupAvg}` : '??');

    const rows = group.stats.map((stat) => {
      const val = profile.attributes[stat.key] ?? 70;
      const revealed = isFullyScouted;
      const tier = revealed ? getPesStatTier(val) : 'tier-60';
      const pct = revealed
        ? Math.max(8, Math.min(100, Math.round(((val - 40) / 59) * 100)))
        : (scoutLevel === 1 ? 52 : 32);
      const badgeText = revealed
        ? `${val}`
        : scoutLevel === 1
          ? maskAttrLevel1(val, `attr:${profile.id}:${stat.key}`)
          : '??';
      return `
        <div class="pes-attr-row ${revealed ? '' : 'is-fogged-stat'}">
          <span class="pes-attr-label">${escapeHtml(stat.label)}</span>
          <div class="pes-attr-bar-track" aria-hidden="true">
            <span class="pes-attr-bar-fill ${tier}" style="width:${pct}%"></span>
          </div>
          <span class="pes-stat-badge ${tier}">${escapeHtml(badgeText)}</span>
        </div>
      `;
    }).join('');

    return `
      <section class="pes-attr-group-card bee-hex-attr-group">
        <div class="bee-hex-attr-group-head">
          <h4>${escapeHtml(group.title)}</h4>
          <span class="bee-hex-group-avg ${groupAvgTier}">${escapeHtml(groupAvgLabel)}</span>
        </div>
        <div class="pes-attr-list">${rows}</div>
      </section>
    `;
  }).join('');

  const activeAssign = report.activeAssignment;
  const scoutingBannerHtml = enforceScouting && !isFullyScouted ? `
    <div class="fm-modal-scout-banner" data-testid="pes-modal-scout-banner">
      <div>
        <strong>Super League Scouting-Status: ${escapeHtml(report.statusLabel)} · Note ${escapeHtml(report.grade)}</strong>
        <p>${escapeHtml(report.recommendation)}</p>
        ${report.isScoutingActive ? `
          <div class="scout-modal-progress-line pes-scout-progress-line is-active">
            <strong>${escapeHtml(report.scoutName || 'Scout')}</strong> unterwegs · Fortschritt <strong>${report.assignmentProgressPct}%</strong> · noch <strong>${report.daysRemaining} Tage</strong> (0% Entsendet · 50% Vorbericht · 100% Vollbericht)
          </div>
        ` : `
          <div class="scout-modal-progress-line pes-scout-progress-line">
            Zeitbasiertes Scouting (${report.estimatedDays} Tage): Tag 0 = 0% · ab 50% = Vorbericht (Spannen &amp; Note) · 100% = Vollbericht (alle FIFA-16-Einzelwerte).
          </div>
        `}
      </div>
      <div class="pes-scout-banner-actions">
        ${report.isScoutingActive ? `
          <button type="button" class="button light small" disabled data-testid="scout-in-progress-btn">
            Scout unterwegs (${report.assignmentProgressPct}% · noch ${report.daysRemaining} T.)
          </button>
          ${activeAssign?.id ? `
            <button type="button" class="button light small" data-action="cancel-scouting-assignment" data-assignment-id="${escapeHtml(activeAssign.id)}">
              Auftrag abbrechen
            </button>
          ` : ''}
        ` : `
          <button type="button" class="button primary small" data-action="scout-player" data-player-id="${escapeHtml(profile.id)}">
            ${scoutLevel === 1
              ? `Abschlussbericht anfordern (${report.estimatedDays} Tage · 0,5 Mio. €)`
              : `Scout entsenden (${report.estimatedDays} Tage · 0,5 Mio. €)`}
          </button>
        `}
      </div>
    </div>
  ` : '';

  const isHolo90 = isFullyScouted && Number(profile.rating) >= 90;
  const portraitHtml = renderPlayerPortrait(rawPlayer, { size: 78, className: 'pes-modal-portrait' });

  const ownerPick = (league?.draft?.picks ?? []).find((pk) => pk.playerId === profile.id);
  const ownerTeamId = ownerPick?.teamId || '';
  const isOwnPlayer = Boolean(effectiveTeamId && (ownerTeamId === effectiveTeamId || report.isOwnPlayer));
  const isFreeAgent = !ownerTeamId;

  let actionHubHtml = '';
  if (league && isOwnPlayer) {
    const contract = getPlayerContract(league, rawPlayer);
    const morale = getPlayerMorale(league, profile.id, effectiveTeamId);
    const dyn = league?.playerDynamics?.[profile.id] || {};
    const promisedRole = String(dyn.promisedRole || contract?.promisedRole || rawPlayer?.promisedRole || 'Rotation');
    const transferListed = Boolean(
      dyn.transferListed
      || morale?.transferListed
      || rawPlayer?.transferListed
      || (Array.isArray(league?.transferList) && league.transferList.includes(profile.id)),
    );
    actionHubHtml = `
      <section class="pes-modal-action-hub is-own-player" data-testid="pes-modal-action-hub">
        <div class="pes-hub-status-strip">
          <div class="pes-hub-stat">
            <span>Moral</span>
            <strong>${Math.round(Number(morale?.score ?? 75))} · ${escapeHtml(morale?.status || 'Zufrieden')}</strong>
          </div>
          <div class="pes-hub-stat">
            <span>Rolle</span>
            <strong>${escapeHtml(promisedRole)}</strong>
          </div>
          <div class="pes-hub-stat">
            <span>Vertrag</span>
            <strong>${Number(contract?.salary || 0).toFixed(1)} Mio. €/J. · bis ${escapeHtml(String(contract?.contractUntil || 2029))}</strong>
          </div>
        </div>
        <div class="pes-hub-actions-row">
          <button type="button" class="button primary small" data-action="pes-negotiate-contract" data-player-id="${escapeHtml(profile.id)}" data-team-id="${escapeHtml(effectiveTeamId)}">
            ${icon('contract', { size: 13 })} <span>Rolle / Vertrag verhandeln</span>
          </button>
          <button type="button" class="button light small" data-action="pes-dressing-room-talk" data-player-id="${escapeHtml(profile.id)}" data-team-id="${escapeHtml(effectiveTeamId)}">
            ${icon('message', { size: 13 })} <span>Spielergespräch (Kabine)</span>
          </button>
          <button type="button" class="button light small ${transferListed ? 'is-active' : ''}" data-action="pes-toggle-transfer-list" data-player-id="${escapeHtml(profile.id)}" data-team-id="${escapeHtml(effectiveTeamId)}">
            ${icon('deals', { size: 13 })} <span>${transferListed ? 'Von Transferliste nehmen' : 'Auf Transferliste setzen'}</span>
          </button>
        </div>
      </section>
    `;
  } else if (league) {
    const shortlisted = isPlayerShortlisted(league, effectiveTeamId, profile.id);
    const estMarketVal = calculatePlayerMarketValue({
      rating: profile.rating,
      position: profile.position,
      age: profile.age,
      potential: profile.potential,
    });
    const valueLabel = isFullyScouted ? `${estMarketVal.toFixed(1)} Mio. €` : 'Nach Scouting';
    actionHubHtml = `
      <section class="pes-modal-action-hub is-external-player" data-testid="pes-modal-action-hub">
        <div class="pes-hub-status-strip">
          <div class="pes-hub-stat">
            <span>Scouting-Status</span>
            <strong>${escapeHtml(report.statusLabel)}</strong>
          </div>
          <div class="pes-hub-stat">
            <span>Marktwert-Schätzung</span>
            <strong>${escapeHtml(valueLabel)}</strong>
          </div>
          <div class="pes-hub-stat">
            <span>Verfügbarkeit</span>
            <strong>${isFreeAgent ? 'Free Agent (Vertragslos)' : escapeHtml(profile.currentClub)}</strong>
          </div>
        </div>
        <div class="pes-hub-actions-row">
          ${report.isScoutingActive ? `
            <button type="button" class="button light small" disabled>
              ${icon('radar', { size: 13 })} <span>Scout unterwegs (${report.assignmentProgressPct}%)</span>
            </button>
          ` : isFullyScouted ? `
            <button type="button" class="button light small" disabled>
              ${icon('check', { size: 13 })} <span>Vollständig gescoutet</span>
            </button>
          ` : `
            <button type="button" class="button light small" data-action="scout-player" data-player-id="${escapeHtml(profile.id)}">
              ${icon('radar', { size: 13 })} <span>Scout entsenden (${report.estimatedDays}T)</span>
            </button>
          `}
          <button type="button" class="button light small ${shortlisted ? 'is-active' : ''}" data-action="toggle-shortlist" data-player-id="${escapeHtml(profile.id)}">
            ${icon('star', { size: 13 })} <span>${shortlisted ? 'Auf Shortlist' : 'Auf Shortlist setzen'}</span>
          </button>
          <button type="button" class="button primary small" data-action="pes-make-offer" data-player-id="${escapeHtml(profile.id)}" data-team-id="${escapeHtml(ownerTeamId)}" data-free-agent="${isFreeAgent ? '1' : '0'}">
            ${icon('deals', { size: 13 })} <span>${isFreeAgent ? 'Vertragsangebot abgeben' : 'Transferangebot starten'}</span>
          </button>
        </div>
      </section>
    `;
  }

  return `
    <div class="pes-modal-backdrop bee-hex-backdrop" data-action="close-pes-player">
      <section class="pes-player-modal bee-hex-modal ${isHolo90 ? 'is-holo-90' : ''}" role="dialog" aria-modal="true" aria-labelledby="pes-player-modal-title" onclick="event.stopPropagation()">
        <header class="pes-modal-header bee-hex-header">
          <div class="pes-modal-identity bee-hex-identity">
            <div class="pes-modal-portrait-wrap ${isHolo90 ? 'is-holo-90' : ''}">
              ${portraitHtml}
            </div>
            <div class="pes-ovr-crest ${isFullyScouted ? getPesStatTier(profile.rating) : 'tier-70'}">
              <small>OVR</small>
              <strong>${escapeHtml(displayOvr)}</strong>
            </div>
            <div class="pes-modal-title-block">
              <div class="pes-modal-kicker">
                <span class="pes-position-pill">${escapeHtml(profile.position || 'CM')} &middot; #${profile.shirtNumber}</span>
                <span class="pes-style-pill">${escapeHtml(profile.playingStyle)}</span>
                <span class="pes-id-pill">FIFA 16 #${profile.fifaId}</span>
                <span class="pes-delta-pill ${deltaClass}">${escapeHtml(deltaLabel)}</span>
              </div>
              <h2 id="pes-player-modal-title">${escapeHtml(profile.name)}</h2>
              <div class="pes-modal-meta-row">
                <span class="bee-hex-meta-item"><small>Verein</small><strong>${escapeHtml(profile.currentClub)}</strong></span>
                <span class="bee-hex-meta-sep" aria-hidden="true"></span>
                <span class="bee-hex-meta-item"><small>Stammverein</small><strong>${escapeHtml(profile.originClub)}</strong></span>
                <span class="bee-hex-meta-sep" aria-hidden="true"></span>
                <span class="bee-hex-meta-item"><small>Alter</small><strong>${profile.age} J.</strong></span>
                <span class="bee-hex-meta-sep" aria-hidden="true"></span>
                <span class="bee-hex-meta-item"><small>Fuß</small><strong>${escapeHtml(profile.foot)}${isFullyScouted ? ` (${profile.skillMoves}/${profile.weakFoot})` : ''}</strong></span>
                <span class="bee-hex-meta-sep" aria-hidden="true"></span>
                <span class="bee-hex-meta-item"><small>Potenzial</small><strong>${escapeHtml(displayPot)}</strong></span>
                <span class="bee-hex-meta-sep" aria-hidden="true"></span>
                <span class="bee-hex-meta-item"><small>Saison</small><strong>${profile.seasonGoals} T &middot; ${profile.seasonAssists} V</strong></span>
              </div>
            </div>
          </div>
          <button type="button" class="pes-modal-close bee-hex-close" data-action="close-pes-player" aria-label="Spielerprofil schließen">&times;</button>
        </header>

        ${scoutingBannerHtml}
        ${actionHubHtml}

        <div class="pes-modal-body bee-hex-body">
          <aside class="pes-modal-radar-col bee-hex-radar-col">
            <div class="pes-radar-card bee-hex-radar-surface">
              <div class="pes-radar-head bee-hex-radar-head">
                <span>FIFA 16 ATTRIBUTE-RADAR</span>
                <strong>${isFullyScouted ? '6-Achsen Hexagon' : escapeHtml(report.statusLabel)}</strong>
              </div>
              <div class="pes-radar-figure">
                ${renderPesHexagonSvg(hexForRadar, { size: 256, masked: !isFullyScouted, maskedLabels: maskedRadarLabels })}
              </div>
              <div class="pes-hex-chip-grid bee-hex-axis-grid">
                ${hexSummaryTiles}
              </div>
              <div class="pes-sync-status-box bee-hex-sync-note">
                <div>
                  <strong>Datenbank-Status synchronisiert</strong>
                  <small>${escapeHtml(profile.acquiredVia)} &middot; Werte passen sich automatisch an Saison, Tore &amp; Transfers an.</small>
                </div>
              </div>
            </div>
          </aside>

          <div class="pes-modal-attrs-col bee-hex-attrs-col">
            <div class="pes-attrs-grid bee-hex-attrs-grid">
              ${attributeGroupsHtml}
            </div>
          </div>
        </div>
      </section>
    </div>
  `;
}
