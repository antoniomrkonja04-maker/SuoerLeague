import {
  derivePesProfile,
  getPesStatTier,
  PES_ATTRIBUTE_GROUPS,
  PES_HEXAGON_AXES,
} from './pes-core.mjs';
import { renderPlayerPortrait } from './player-faces.mjs';
import { getPlayerScoutingReport } from './scouting-talent-core.mjs';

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
        <rect x="-24" y="-17" width="48" height="32" rx="8" class="pes-hex-label-pill" />
        <text y="-4" text-anchor="middle" class="pes-hex-axis-name">${escapeHtml(axis.label)}</text>
        <text y="11" text-anchor="middle" class="pes-hex-axis-val ${tierClass}">${escapeHtml(labelText)}</text>
      </g>
    `;
  }).join('');

  return `
    <svg class="pes-hexagon-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="FIFA 16 6-Achsen Hexagon-Radar">
      <defs>
        <linearGradient id="pesHexFillGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="rgba(232, 255, 0, 0.42)" />
          <stop offset="55%" stop-color="rgba(56, 189, 248, 0.34)" />
          <stop offset="100%" stop-color="rgba(37, 99, 235, 0.48)" />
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
      <section class="pes-attr-group-card">
        <h4>${escapeHtml(group.title)}</h4>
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
          <div class="scout-modal-progress-line" style="margin-top:6px;font-size:12px;color:#bae6fd;">
            <strong>${escapeHtml(report.scoutName || 'Scout')}</strong> unterwegs · Fortschritt <strong>${report.assignmentProgressPct}%</strong> · noch <strong>${report.daysRemaining} Tage</strong> (0% Entsendet · 50% Vorbericht · 100% Vollbericht)
          </div>
        ` : `
          <div class="scout-modal-progress-line" style="margin-top:6px;font-size:12px;color:#94a3b8;">
            Zeitbasiertes Scouting (${report.estimatedDays} Tage): Tag 0 = 0% · ab 50% = Vorbericht (Spannen &amp; Note) · 100% = Vollbericht (alle FIFA-16-Einzelwerte).
          </div>
        `}
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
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

  return `
    <div class="pes-modal-backdrop" data-action="close-pes-player">
      <section class="pes-player-modal ${isHolo90 ? 'is-holo-90' : ''}" role="dialog" aria-modal="true" aria-labelledby="pes-player-modal-title" onclick="event.stopPropagation()">
        <header class="pes-modal-header">
          <div class="pes-modal-identity">
            <div class="pes-modal-portrait-wrap ${isHolo90 ? 'is-holo-90' : ''}">
              ${portraitHtml}
            </div>
            <div class="pes-ovr-crest ${isFullyScouted ? getPesStatTier(profile.rating) : 'tier-70'}">
              <small>OVR</small>
              <strong>${escapeHtml(displayOvr)}</strong>
            </div>
            <div class="pes-modal-title-block">
              <div class="pes-modal-kicker">
                <span class="pes-position-pill">${escapeHtml(profile.position || 'CM')} · #${profile.shirtNumber}</span>
                <span class="pes-style-pill">${escapeHtml(profile.playingStyle)}</span>
                <span class="pes-id-pill">FIFA 16 ID #${profile.fifaId}</span>
                <span class="pes-delta-pill ${deltaClass}">${escapeHtml(deltaLabel)}</span>
              </div>
              <h2 id="pes-player-modal-title">${escapeHtml(profile.name)}</h2>
              <div class="pes-modal-meta-row">
                <span><strong>Aktueller Verein:</strong> ${escapeHtml(profile.currentClub)}</span>
                <span>·</span>
                <span><strong>Stammverein:</strong> ${escapeHtml(profile.originClub)}</span>
                <span>·</span>
                <span><strong>Alter:</strong> ${profile.age} J.</span>
                <span>·</span>
                <span><strong>Starker Fuß:</strong> ${escapeHtml(profile.foot)}${isFullyScouted ? ` (Spezial ${profile.skillMoves}/5 · Schwacher Fuß ${profile.weakFoot}/5)` : ''}</span>
                <span>·</span>
                <span><strong>Potenzial:</strong> ${escapeHtml(displayPot)}</span>
                <span>·</span>
                <span><strong>Saison-Bilanz:</strong> ${profile.seasonGoals} Tore · ${profile.seasonAssists} Vorlagen</span>
              </div>
            </div>
          </div>
          <button type="button" class="pes-modal-close" data-action="close-pes-player" aria-label="Spielerprofil schließen">×</button>
        </header>

        ${scoutingBannerHtml}

        <div class="pes-modal-body">
          <aside class="pes-modal-radar-col">
            <div class="pes-radar-card">
              <div class="pes-radar-head">
                <span>FIFA 16 ATTRIBUTE-RADAR</span>
                <strong>${isFullyScouted ? '6-Achsen Hexagon' : escapeHtml(report.statusLabel)}</strong>
              </div>
              <div class="pes-radar-figure">
                ${renderPesHexagonSvg(hexForRadar, { size: 256, masked: !isFullyScouted, maskedLabels: maskedRadarLabels })}
              </div>
              <div class="pes-hex-chip-grid">
                ${hexSummaryTiles}
              </div>
              <div class="pes-sync-status-box">
                <div>
                  <strong>Datenbank-Status synchronisiert</strong>
                  <small>${escapeHtml(profile.acquiredVia)} · Werte passen sich automatisch an Saison, Tore &amp; Transfers an.</small>
                </div>
              </div>
            </div>
          </aside>

          <div class="pes-modal-attrs-col">
            <div class="pes-attrs-grid">
              ${attributeGroupsHtml}
            </div>
          </div>
        </div>
      </section>
    </div>
  `;
}
