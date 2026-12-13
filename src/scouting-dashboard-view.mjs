import { icon } from './icons.mjs';
import {
  EUROPE_SCOUTING_REGIONS,
  SCOUTING_POSITION_GROUPS,
  getScoutingRecommendations,
  matchesScoutingPositionGroup,
  normalizeScoutingPositionGroup,
  resolvePlayerScoutingRegion,
} from './scouting-talent-core.mjs';
import { ensureLeagueScoutsInitialized, getScoutSpecialtyLabel } from './scouts-core.mjs';
import { analyzeSquadPlanningHeatmap } from './squad-planning-core.mjs';
import { formatDateDe } from './transfer-core.mjs';

function esc(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

// Stylized low-poly world continents (equirectangular-ish, inline — no CDN).
// Steel landmasses on obsidian glass; the Europe detail frame carries the region markers.
const WORLD_LAND_PATHS = [
  // North America
  'M 78 92 L 108 60 L 158 48 L 214 54 L 258 72 L 276 100 L 262 126 L 286 142 L 298 170 L 282 198 L 258 218 L 248 248 L 230 272 L 216 250 L 198 228 L 172 212 L 148 190 L 124 168 L 102 138 L 82 116 Z',
  // Greenland
  'M 306 38 L 344 26 L 376 40 L 370 72 L 338 88 L 308 72 Z',
  // Central America
  'M 230 272 L 252 282 L 274 296 L 292 306 L 282 318 L 262 306 L 240 292 Z',
  // South America
  'M 292 306 L 326 296 L 356 308 L 370 338 L 364 378 L 346 416 L 326 450 L 308 456 L 298 424 L 290 384 L 282 344 L 282 316 Z',
  // Eurasia
  'M 466 148 L 480 122 L 502 106 L 530 94 L 566 84 L 612 76 L 668 70 L 730 66 L 796 68 L 862 74 L 922 84 L 974 96 L 1000 112 L 1000 128 L 968 138 L 930 148 L 894 160 L 862 176 L 834 194 L 806 212 L 782 232 L 760 248 L 742 258 L 728 246 L 714 230 L 700 242 L 684 234 L 668 220 L 650 206 L 628 196 L 606 202 L 584 194 L 564 182 L 544 172 L 522 164 L 500 158 L 482 154 Z',
  // Britain & Ireland
  'M 476 116 L 490 104 L 500 116 L 490 130 L 478 128 Z',
  // Scandinavia
  'M 518 100 L 538 78 L 560 68 L 568 88 L 550 106 L 528 112 Z',
  // Arabia
  'M 606 202 L 634 212 L 652 232 L 640 250 L 616 244 L 600 224 Z',
  // India
  'M 700 242 L 722 258 L 734 282 L 720 300 L 706 280 L 696 256 Z',
  // Southeast Asia peninsula
  'M 782 232 L 796 250 L 790 272 L 776 258 Z',
  // Japan
  'M 906 158 L 922 142 L 934 154 L 920 172 Z',
  // Africa (with horn)
  'M 500 192 L 542 182 L 584 190 L 608 210 L 618 242 L 642 250 L 620 262 L 612 282 L 594 324 L 572 366 L 550 392 L 530 384 L 514 348 L 502 308 L 494 268 L 492 228 Z',
  // Indonesia arc
  'M 800 288 L 836 284 L 862 292 L 848 302 L 816 300 Z',
  // Australia
  'M 838 330 L 884 320 L 920 332 L 932 362 L 920 392 L 886 404 L 852 396 L 834 366 Z',
  // New Zealand
  'M 952 402 L 964 394 L 970 408 L 958 418 Z',
];

// Europe detail frame over the world map — markers are projected from the
// legacy region coordinates (cx 150–690, cy 100–410) into the frame interior.
const EUROPE_FRAME = { x: 436, y: 70, w: 238, h: 216 };

function projectRegionToFrame(cx, cy) {
  const safeX = Number.isFinite(Number(cx)) ? Number(cx) : 420;
  const safeY = Number.isFinite(Number(cy)) ? Number(cy) : 260;
  const mx = 450 + ((safeX - 150) / 540) * 210;
  const my = 84 + ((safeY - 100) / 310) * 188;
  return { mx: Math.round(mx * 10) / 10, my: Math.round(my * 10) / 10 };
}

function mapSlotToPositionGroup(slotId = '') {
  const s = String(slotId || '').toUpperCase();
  if (s === 'GK') return 'GK';
  if (s.includes('CB')) return 'IV';
  if (['LB', 'RB', 'LWB', 'RWB'].includes(s)) return 'AV';
  if (['CDM', 'DM'].includes(s)) return 'DM';
  if (['CM', 'LCM', 'RCM'].includes(s)) return 'ZM';
  if (['CAM', 'AM'].includes(s)) return 'OM';
  if (['LW', 'RW', 'LM', 'RM'].includes(s)) return 'WING';
  if (['ST', 'CF', 'LS', 'RS'].includes(s)) return 'ST';
  return 'ALL';
}

function renderEuropeInteractiveMap({
  regionsStats,
  selectedRegionId,
}) {
  return `
    <div class="scout-europe-map-shell" data-testid="europe-scouting-map">
      <div class="scout-map-header">
        <div>
          <h3 class="scout-section-title">Scouting-Weltkarte</h3>
        </div>
        <div class="scout-map-legend" aria-label="Kartenlegende">
          <span class="scout-legend-item"><i class="scout-legend-dot is-selected" aria-hidden="true"></i>Ausgewählt</span>
          <span class="scout-legend-item"><i class="scout-legend-dot is-active" aria-hidden="true"></i>Scout aktiv</span>
          <span class="scout-legend-item"><i class="scout-legend-dot is-ready" aria-hidden="true"></i>Bereit</span>
        </div>
      </div>

      <div class="scout-map-stage">
        <div class="scout-radar-backdrop" aria-hidden="true">
          <div class="scout-radar-grid-bg"></div>
          <div class="scout-radar-sweep"></div>
          <div class="scout-radar-pulse-ring"></div>
        </div>

        <svg viewBox="0 0 1000 560" class="scout-europe-svg scout-world-svg" role="img" aria-label="Interaktive Weltkarte mit 10 Scouting-Regionen in Europa">
          <defs>
            <pattern id="scout-map-grid" width="40" height="40" patternUnits="userSpaceOnUse">
              <path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(143,176,212,0.05)" stroke-width="0.8"/>
            </pattern>
          </defs>

          <rect x="0" y="0" width="1000" height="560" fill="url(#scout-map-grid)" rx="12"/>

          ${WORLD_LAND_PATHS.map((d) => `<path class="scout-world-land" d="${d}"/>`).join('')}

          <g class="scout-world-frame-group" aria-hidden="true">
            <rect class="scout-world-frame" x="${EUROPE_FRAME.x}" y="${EUROPE_FRAME.y}" width="${EUROPE_FRAME.w}" height="${EUROPE_FRAME.h}" rx="10"/>
            <text class="scout-world-frame-label" x="${EUROPE_FRAME.x + 10}" y="${EUROPE_FRAME.y - 8}">EUROPA · SCOUTING-REGIONEN</text>
          </g>

          ${regionsStats.map((reg) => {
            const isSelected = reg.id === selectedRegionId;
            const hasActive = reg.activeAssignments.length > 0;
            const { mx, my } = projectRegionToFrame(reg.cx, reg.cy);
            const badgeText = hasActive
              ? `${reg.topProgressPct}%`
              : `${reg.talentCount}`;
            // House palette: champagne selected, steel active, obsidian idle
            const dotFill = isSelected ? '#e2c07c' : hasActive ? '#8fb0d4' : '#101a2c';
            const textFill = isSelected || hasActive ? '#0b1120' : '#c7d4e8';

            return `
              <g
                class="scout-map-region ${isSelected ? 'is-selected' : ''} ${hasActive ? 'is-active' : ''}"
                data-action="select-scouting-region"
                data-region-id="${esc(reg.id)}"
                data-testid="europe-region-${esc(reg.id)}"
                role="button"
                tabindex="0"
                aria-label="${esc(`${reg.label}: ${reg.talentCount} Spieler im Pool, ${reg.activeAssignments.length} aktive Scouts`)}">
                <title>${esc(`${reg.label} — ${reg.talentCount} Talente im Pool · ${reg.activeAssignments.length} aktive Scouts`)}</title>
                ${isSelected ? `<circle class="scout-map-region-trail" cx="${mx}" cy="${my}" r="17"/>` : ''}
                ${hasActive ? `<circle class="scout-active-pulse-ring" cx="${mx}" cy="${my}" r="13"/>` : ''}
                <circle class="scout-region-node-dot" cx="${mx}" cy="${my}" r="${isSelected ? 11 : 8.5}" fill="${dotFill}" stroke="rgba(244,247,252,0.75)" stroke-width="1.2"/>
                <text x="${mx}" y="${my + 3}" text-anchor="middle" fill="${textFill}" font-size="8.5" font-weight="800">${esc(badgeText)}</text>
                ${isSelected || hasActive ? `
                  <rect class="scout-region-chip-bg" x="${mx - 38}" y="${my + 13}" width="76" height="16" rx="5"/>
                  <text class="scout-region-chip-label" x="${mx}" y="${my + 24.5}" text-anchor="middle">${esc(reg.name)}</text>
                ` : ''}
              </g>
            `;
          }).join('')}
        </svg>
      </div>

      <div class="scout-region-quick-pills" aria-label="Regionen Schnellauswahl">
        ${regionsStats.map((reg) => {
          const isSelected = reg.id === selectedRegionId;
          const hasActive = reg.activeAssignments.length > 0;
          return `
            <button
              type="button"
              class="scout-region-pill ${isSelected ? 'is-selected' : ''} ${hasActive ? 'is-active' : ''}"
              data-action="select-scouting-region"
              data-region-id="${esc(reg.id)}">
              ${hasActive ? '<span class="scout-region-pill-dot" aria-hidden="true"></span>' : ''}
              <span>${esc(reg.name)}</span>
              <span class="scout-region-pill-meta">${hasActive ? `${reg.topProgressPct}%` : `${reg.talentCount}`}</span>
            </button>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

function renderScoutingHeatmapSection({
  heatmap,
  selectedSlotId = '',
}) {
  const activeSlot = heatmap.slots.find((s) => s.slotId === selectedSlotId)
    || heatmap.slots.find((s) => s.slotId === heatmap.topNeedSlotId)
    || heatmap.slots[0];

  const heatPayload = esc(JSON.stringify(
    (heatmap.slots || []).map((slot) => ({
      slotId: slot.slotId,
      hx: slot.hx,
      hy: slot.hy,
      urgency: slot.urgency,
      severity: slot.severity,
    })),
  ));

  const targetPosGroup = mapSlotToPositionGroup(activeSlot?.slotId || '');

  return `
    <section class="scout-heatmap-panel" data-testid="scouting-position-heatmap">
      <div class="scout-heatmap-head">
        <div>
          <h3 class="scout-section-title">Kaderbedarf · ${esc(heatmap.formation)}</h3>
        </div>
        <div class="scout-heatmap-metrics">
          <span class="scout-heatmap-metric">
            Bereitschaft:
            <strong data-anim-count="${heatmap.overallReadiness}" data-anim-key="scout-heat-ready" data-anim-suffix="%">${heatmap.overallReadiness}%</strong>
          </span>
          <span class="scout-heatmap-metric">
            Ø Startelf:
            <strong>${heatmap.avgStarterOvr || '--'} OVR</strong>
          </span>
          <span class="scout-heatmap-metric ${heatmap.criticalCount ? 'is-critical' : 'is-ok'}">
            Kritische Zonen:
            <strong data-anim-count="${heatmap.criticalCount}" data-anim-key="scout-heat-crit">${heatmap.criticalCount}</strong>
          </span>
        </div>
      </div>

      <div class="sp-pitch-3d-stage" data-testid="scouting-heatmap-stage">
        <div class="sp-pitch-tilted-plane">
          <div class="sp-heatmap-pitch is-horizontal is-full" data-testid="scouting-heatmap-pitch">
            <canvas
              class="sp-heatmap-canvas"
              data-pitch-heatmap-canvas="1"
              data-heat-compact="0"
              data-heat-slots="${heatPayload}"
              aria-hidden="true"></canvas>

            <div class="sp-pitch-lines is-horizontal" aria-hidden="true">
              <span class="sp-pitch-halfway-v"></span>
              <span class="sp-pitch-circle-h"></span>
              <span class="sp-pitch-center-dot"></span>
              <span class="sp-pitch-box-h is-left"></span>
              <span class="sp-pitch-box-h is-right"></span>
              <span class="sp-pitch-six-h is-left"></span>
              <span class="sp-pitch-six-h is-right"></span>
            </div>

            ${heatmap.slots.map((slot) => {
              const isSelected = activeSlot && activeSlot.slotId === slot.slotId;
              const playerShort = slot.currentPlayer
                ? slot.currentPlayer.name.split(' ').slice(-1)[0]
                : 'Vakant';
              const ovrBadge = slot.currentPlayer ? `${slot.currentPlayer.rating}` : '--';
              return `
                <button
                  type="button"
                  class="sp-heat-node is-${slot.severity} ${isSelected ? 'is-selected' : ''} is-blended"
                  style="left:${slot.hx}%;top:${slot.hy}%;--heat-color:${slot.hex};--heat-glow:${slot.glowRgba};--heat-bg:${slot.bgRgba};--heat-border:${slot.borderRgba};"
                  data-action="select-scouting-heatmap-slot"
                  data-slot-id="${esc(slot.slotId)}"
                  aria-label="${esc(`${slot.label} (${slot.slotId}) — Bedarf ${slot.urgency}%`)}">
                  <span class="sp-heat-aura" aria-hidden="true"></span>
                  <span class="sp-heat-core">
                    <strong class="sp-heat-pos">${esc(slot.slotId)}</strong>
                    <span class="sp-heat-ovr">${esc(ovrBadge)}</span>
                  </span>
                  <span class="sp-heat-caption">
                    <b>${esc(playerShort)}</b>
                    <small>${slot.urgency}% Bedarf</small>
                  </span>
                </button>
              `;
            }).join('')}
          </div>
          <div class="sp-pitch-depth-rim" aria-hidden="true"></div>
        </div>
      </div>

      ${activeSlot ? `
        <div class="scout-heatmap-slot-bar">
          <div>
            <div class="scout-heatmap-slot-title">${esc(activeSlot.label)} (${esc(activeSlot.slotId)}) · ${activeSlot.urgency}% Bedarf</div>
            <div class="scout-heatmap-slot-detail">
              <strong>${activeSlot.currentPlayer ? `${esc(activeSlot.currentPlayer.name)} (${activeSlot.currentPlayer.rating} OVR)` : 'Vakant'}</strong>
              ${activeSlot.reasons?.length ? ` · ${esc(activeSlot.reasons.join(' · '))}` : ''}
            </div>
          </div>
          <button
            type="button"
            class="button primary small"
            data-motion-sheen="1"
            data-action="scout-position-on-map"
            data-position-group="${esc(targetPosGroup)}">
            ${icon('radar', { size: 14 })} <span>Scout für ${esc(targetPosGroup)} senden</span>
          </button>
        </div>
      ` : ''}
    </section>
  `;
}

/**
 * Renders the dedicated Scouting Dashboard View with:
 * - Obsidian-Glass Hero Command Strip with animated KPIs & segmented tab bar
 * - Interactive Europe SVG Map (10 clickable regions, radar backdrop, border-trail, pulsing emerald dots)
 * - Right Mission Builder Card (pill-grid position selector, 14/21/28/42d duration, scout selector)
 * - Active Scouting Missions Strip (neon-volt progress bar, 35%/65%/100% milestones, days remaining, cancel)
 * - Integrated 45-degree Squad Position Heatmap
 */
export function renderScoutingDashboardView(
  league,
  allPlayers = [],
  {
    activeManagerTeamId = '',
    selectedRegionId = 'dach',
    selectedPositionGroup = 'ALL',
    selectedSlotId = '',
    subTab = 'map', // 'map' | 'heatmap'
    durationDays = 21,
    scoutId = '',
  } = {},
) {
  if (!league) return '';

  const ensuredScouts = ensureLeagueScoutsInitialized(league);
  const workingLeague = ensuredScouts.league;
  const managerTeam = (workingLeague.teams || []).find((t) => t.id === activeManagerTeamId) || workingLeague.teams?.[0];
  const teamId = managerTeam?.id || activeManagerTeamId || 'host';

  const safeRegionId = EUROPE_SCOUTING_REGIONS.some((r) => r.id === selectedRegionId) ? selectedRegionId : 'dach';
  const safePositionGroup = normalizeScoutingPositionGroup(selectedPositionGroup);
  const safeSubTab = subTab === 'heatmap' ? 'heatmap' : 'map';
  const clampedDuration = Math.max(14, Math.min(42, Number(durationDays) || 21));

  const ownScouts = (ensuredScouts.scouts || []).filter((s) => s.clubId === teamId);
  const allTeamAssignments = (workingLeague.scoutingAssignments || []).filter((a) => a.teamId === teamId);
  const activeAssignments = allTeamAssignments.filter((a) => a.status === 'active');
  const completedAssignments = allTeamAssignments.filter((a) => a.status === 'completed');
  const recommendations = getScoutingRecommendations(workingLeague, teamId, allPlayers);

  const picksByPlayer = new Map((workingLeague.draft?.picks || []).map((pk) => [pk.playerId, pk]));
  const externalPlayers = (allPlayers || []).filter((p) => {
    const owner = picksByPlayer.get(p.id);
    return !owner || owner.teamId !== teamId;
  });

  const regionsStats = EUROPE_SCOUTING_REGIONS.map((reg) => {
    const regionPlayers = externalPlayers.filter((p) => resolvePlayerScoutingRegion(p) === reg.id);
    const matchingPositionCount = regionPlayers.filter((p) => matchesScoutingPositionGroup(p.position, safePositionGroup)).length;
    const regActive = activeAssignments.filter((a) => a.type !== 'player' && a.regionId === reg.id);
    const topProgressPct = regActive.length
      ? Math.max(...regActive.map((a) => Number(a.progressPct) || 0))
      : 0;
    return {
      ...reg,
      talentCount: regionPlayers.length,
      matchingPositionCount,
      activeAssignments: regActive,
      topProgressPct,
    };
  });

  const selectedRegion = regionsStats.find((r) => r.id === safeRegionId) || regionsStats[0];
  const heatmap = analyzeSquadPlanningHeatmap(workingLeague, teamId, allPlayers, { youthOnly: false });

  const durationOptions = [
    { days: 14, short: '14 Tage', label: '14 Tage · Schnell' },
    { days: 21, short: '21 Tage', label: '21 Tage · Standard' },
    { days: 28, short: '28 Tage', label: '28 Tage · Tief' },
    { days: 42, short: '42 Tage', label: '42 Tage · Komplett' },
  ];

  return `
    <div class="scouting-dashboard-page" data-testid="scouting-dashboard-view">
      <!-- Hero Command Strip -->
      <header class="scout-hero-strip" data-motion-sheen="1">
        <div class="scout-hero-top">
          <div class="scout-hero-copy">
            <h1 class="scout-hero-title">Scouting · ${esc(managerTeam?.name || 'Club')}</h1>
          </div>

          <div class="scout-kpi-strip" aria-label="Scouting Kennzahlen">
            <div class="scout-kpi-pill is-volt">
              <span class="scout-kpi-label">Aufträge</span>
              <strong class="scout-kpi-value" data-anim-count="${activeAssignments.length}" data-anim-key="scout-kpi-active">${activeAssignments.length}</strong>
            </div>
            <div class="scout-kpi-pill is-emerald">
              <span class="scout-kpi-label">Empfehlungen</span>
              <strong class="scout-kpi-value" data-anim-count="${recommendations.length}" data-anim-key="scout-kpi-recs">${recommendations.length}</strong>
            </div>
            <div class="scout-kpi-pill is-ice">
              <span class="scout-kpi-label">Scouts</span>
              <strong class="scout-kpi-value" data-anim-count="${ownScouts.length}" data-anim-key="scout-kpi-staff">${ownScouts.length}</strong>
            </div>
          </div>
        </div>

        <div class="scout-hero-controls">
          <nav class="scout-segmented-tabs" role="tablist" aria-label="Scouting-Ansicht wählen" data-active-tab="${safeSubTab}">
            <span class="scout-segmented-indicator" aria-hidden="true"></span>
            <button
              type="button"
              role="tab"
              aria-selected="${safeSubTab === 'map' ? 'true' : 'false'}"
              class="scout-seg-tab ${safeSubTab === 'map' ? 'is-active' : ''}"
              data-action="set-scouting-subtab"
              data-subtab="map">
              ${icon('radar', { size: 14 })} <span>Europa-Karte</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected="${safeSubTab === 'heatmap' ? 'true' : 'false'}"
              class="scout-seg-tab ${safeSubTab === 'heatmap' ? 'is-active' : ''}"
              data-action="set-scouting-subtab"
              data-subtab="heatmap">
              ${icon('layoutGrid', { size: 14 })} <span>45° Heatmap</span>
            </button>
          </nav>

          <div class="scout-hero-cadence-note">
            <span class="scout-cadence-badge">35% Vorbericht · 65% Empfehlung · 100% Abschluss</span>
          </div>
        </div>
      </header>

      ${safeSubTab === 'map' ? `
        <div class="scout-workspace-grid">
          ${renderEuropeInteractiveMap({ regionsStats, selectedRegionId: safeRegionId })}

          <!-- Right Mission Builder Card -->
          <aside class="scout-mission-panel" data-testid="scouting-assignment-launcher">
            <div class="scout-builder-head">
              <h2 class="scout-builder-region-name">${esc(selectedRegion.label)}</h2>
            </div>

            <div class="scout-builder-stats">
              <div class="scout-builder-stat">
                <small>Pool</small>
                <strong>
                  <span data-anim-count="${selectedRegion.talentCount}" data-anim-key="scout-reg-talents">${selectedRegion.talentCount}</span> Spieler
                </strong>
              </div>
              <div class="scout-builder-stat is-highlight">
                <small>Passend</small>
                <strong>
                  <span data-anim-count="${selectedRegion.matchingPositionCount}" data-anim-key="scout-reg-pos">${selectedRegion.matchingPositionCount}</span> Ziele
                </strong>
              </div>
            </div>

            <div class="scout-field-group">
              <div class="scout-field-label">Position</div>
              <div class="scout-pos-selector" data-testid="scouting-position-selector">
                ${SCOUTING_POSITION_GROUPS.map((pg) => {
                  const active = pg.id === safePositionGroup;
                  return `
                    <button
                      type="button"
                      class="scout-pos-chip ${active ? 'is-active' : ''}"
                      data-action="select-scouting-position"
                      data-position-group="${esc(pg.id)}"
                      title="${esc(pg.description)}">
                      ${esc(pg.label)}
                    </button>
                  `;
                }).join('')}
              </div>
            </div>

            <div class="scout-select-stack">
              <label class="scout-select-field" for="scouting-duration-select">
                <span class="scout-field-label">Dauer</span>
                <div class="scout-duration-tier-row" aria-hidden="true">
                  ${durationOptions.map((opt) => `
                    <span class="scout-duration-tier ${clampedDuration === opt.days ? 'is-selected' : ''}">${esc(opt.short)}</span>
                  `).join('')}
                </div>
                <select id="scouting-duration-select" class="scout-select" name="durationDays" data-scouting-input="duration">
                  ${durationOptions.map((opt) => `<option value="${opt.days}" ${clampedDuration === opt.days ? 'selected' : ''}>${esc(opt.label)}</option>`).join('')}
                </select>
              </label>

              <label class="scout-select-field" for="scouting-scout-select">
                <span class="scout-field-label">Scout</span>
                <select id="scouting-scout-select" class="scout-select" name="scoutId" data-scouting-input="scout">
                  ${ownScouts.length
                    ? ownScouts.map((s) => `<option value="${esc(s.id)}" ${scoutId === s.id ? 'selected' : ''}>${esc(s.name)} (${s.ovr} OVR · ${esc(getScoutSpecialtyLabel(s.specialty))})</option>`).join('')
                    : `<option value="">Club-Scouting-Netzwerk (Standard)</option>`}
                </select>
              </label>
            </div>

            <div class="scout-realism-note">
              Meilensteine: <strong>35%</strong> · <strong>65%</strong> · <strong>100%</strong>
            </div>

            <button
              type="button"
              class="button primary scout-launch-cta"
              data-motion-sheen="1"
              data-action="start-scouting-assignment"
              data-region-id="${esc(safeRegionId)}"
              data-position-group="${esc(safePositionGroup)}"
              data-duration-days="${clampedDuration}"
              data-scout-id="${esc(scoutId || ownScouts[0]?.id || '')}">
              ${icon('radar', { size: 15 })} <span>Scout-Auftrag starten (2–6 Wochen)</span>
            </button>
          </aside>
        </div>

        <!-- Active Scouting Missions Strip -->
        <section class="scout-missions-strip" data-testid="active-scouting-assignments">
          <div class="scout-missions-head">
            <div>
              <h3 class="scout-section-title">Aufträge (${activeAssignments.length} aktiv · ${completedAssignments.length} fertig)</h3>
            </div>
          </div>

          ${activeAssignments.length ? `
            <div class="scout-missions-grid sl-anim-stagger">
              ${activeAssignments.map((a) => {
                const pct = Math.max(0, Math.min(100, Number(a.progressPct) || 0));
                const isPlayerMission = a.type === 'player';
                const discoveredCount = (a.discoveredPlayerIds || []).length;
                const statusMsg = isPlayerMission
                  ? (pct >= 50
                      ? 'Vorbericht (50%) freigeschaltet · Vollbericht bei 100%'
                      : 'Einzel-Beobachtung läuft · Vorbericht ab 50%, Vollbericht bei 100%')
                  : (pct < 35
                      ? 'Sichtung läuft (ab 35% erste Spieler)'
                      : `${discoveredCount} Spieler im TransferHub`);
                const tagText = isPlayerMission
                  ? `Einzelspieler · ${a.playerPosition || a.positionGroup || 'PRO'}`
                  : `${a.regionLabel} · ${a.positionGroup}`;
                const titleText = isPlayerMission
                  ? `${a.playerName || a.playerId} (${a.scoutName})`
                  : a.scoutName;
                return `
                  <article class="scout-mission-card ${isPlayerMission ? 'is-player-mission' : ''}" data-assignment-id="${esc(a.id)}" data-assignment-type="${isPlayerMission ? 'player' : 'region'}">
                    <div class="scout-mission-card-top">
                      <div>
                        <span class="scout-mission-region-tag">${esc(tagText)}</span>
                        <h4 class="scout-mission-scout-name">${esc(titleText)}</h4>
                        <small class="scout-mission-dates">${esc(formatDateDe(a.startDate))} – ${esc(formatDateDe(a.estimatedEndDate))}${isPlayerMission && a.playerClub ? ` · ${esc(a.playerClub)}` : ''}</small>
                      </div>
                      <span class="scout-mission-pct-badge">${pct}%</span>
                    </div>

                    <div class="scout-progress-block">
                      <div class="scout-progress-track" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Scouting-Fortschritt">
                        <div class="scout-progress-fill" style="--scout-progress:${pct}%;"></div>
                        ${isPlayerMission
                          ? '<span class="scout-progress-tick is-50" style="left:50%;" aria-hidden="true"></span>'
                          : '<span class="scout-progress-tick is-35" aria-hidden="true"></span><span class="scout-progress-tick is-65" aria-hidden="true"></span>'}
                      </div>
                      <div class="scout-milestones-row">
                        ${isPlayerMission ? `
                          <span class="scout-milestone-step is-reached">0% Entsendet</span>
                          <span class="scout-milestone-step ${pct >= 50 ? 'is-reached' : ''}">50% Vorbericht</span>
                          <span class="scout-milestone-step ${pct >= 100 ? 'is-reached' : ''}">100% Vollbericht</span>
                        ` : `
                          <span class="scout-milestone-step ${pct >= 35 ? 'is-reached' : ''}">35% Vorbericht</span>
                          <span class="scout-milestone-step ${pct >= 65 ? 'is-reached' : ''}">65% Empfehlung</span>
                          <span class="scout-milestone-step ${pct >= 100 ? 'is-reached' : ''}">100% Abschluss</span>
                        `}
                      </div>
                    </div>

                    <div class="scout-mission-status ${(isPlayerMission ? pct >= 50 : pct >= 35) ? 'is-discovered' : ''}">
                      ${esc(statusMsg)}
                    </div>

                    <div class="scout-mission-footer">
                      <span class="scout-days-badge">Noch ${a.daysRemaining} Tage</span>
                      <div style="display:flex;gap:6px;align-items:center;">
                        ${isPlayerMission && a.playerId ? `
                          <button type="button" class="button light small" data-action="open-pes-player" data-player-id="${esc(a.playerId)}">
                            ${icon('eye', { size: 12 })} <span>Profil</span>
                          </button>
                        ` : ''}
                        <button type="button" class="button light small scout-cancel-btn" data-action="cancel-scouting-assignment" data-assignment-id="${esc(a.id)}">
                          ${icon('close', { size: 12 })} <span>Abbrechen</span>
                        </button>
                      </div>
                    </div>
                  </article>
                `;
              }).join('')}
            </div>
          ` : `
            <div class="scout-empty-missions">
              Kein aktiver Auftrag. Region &amp; Position wählen und starten.
            </div>
          `}
        </section>

        <!-- Embedded Position Heatmap Preview -->
        ${renderScoutingHeatmapSection({ heatmap, selectedSlotId })}
      ` : `
        ${renderScoutingHeatmapSection({ heatmap, selectedSlotId })}
      `}
    </div>
  `;
}
