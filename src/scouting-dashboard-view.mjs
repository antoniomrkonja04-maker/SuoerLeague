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

const REGION_SVG_PATHS = {
  nordics: 'M 432 106 L 444 74 L 474 44 L 516 28 L 566 36 L 594 74 L 584 128 L 552 162 L 516 154 L 502 122 L 476 138 L 446 136 Z',
  uk: 'M 226 178 L 244 134 L 274 126 L 292 154 L 314 198 L 322 232 L 284 246 L 248 240 L 254 214 L 222 214 Z M 196 174 L 220 168 L 226 202 L 200 212 L 188 192 Z',
  benelux: 'M 352 210 L 388 192 L 412 204 L 414 236 L 386 250 L 354 238 Z',
  dach: 'M 416 196 L 478 186 L 530 198 L 554 240 L 534 286 L 486 298 L 434 286 L 414 246 Z',
  france: 'M 264 268 L 324 244 L 368 248 L 412 272 L 408 328 L 364 358 L 304 352 L 274 322 L 254 292 Z',
  portugal: 'M 148 358 L 184 356 L 186 428 L 154 438 L 140 402 Z',
  iberia: 'M 188 350 L 272 346 L 322 368 L 312 414 L 266 446 L 194 442 L 188 424 Z',
  italy: 'M 438 308 L 494 304 L 520 330 L 552 374 L 574 414 L 554 434 L 524 422 L 502 384 L 474 356 L 436 334 Z M 484 426 L 516 428 L 510 448 L 484 444 Z',
  eastern: 'M 548 164 L 642 146 L 732 160 L 758 228 L 728 296 L 632 302 L 560 292 L 542 242 Z',
  balkans: 'M 544 304 L 640 306 L 714 334 L 726 392 L 678 434 L 622 438 L 584 396 L 554 352 Z',
};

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
          <h3 class="scout-section-title">Europa-Karte</h3>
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

        <svg viewBox="100 20 700 450" class="scout-europe-svg" role="img" aria-label="Interaktive Europa-Karte mit 10 Scouting-Regionen">
          <defs>
            <pattern id="scout-map-grid" width="32" height="32" patternUnits="userSpaceOnUse">
              <path d="M 32 0 L 0 0 0 32" fill="none" stroke="rgba(148,184,255,0.06)" stroke-width="0.8"/>
            </pattern>
            <radialGradient id="scout-radar-glow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stop-color="rgba(56,189,248,0.16)"/>
              <stop offset="100%" stop-color="rgba(15,23,42,0)"/>
            </radialGradient>
          </defs>

          <rect x="100" y="20" width="700" height="450" fill="url(#scout-map-grid)" rx="12"/>
          <circle cx="450" cy="245" r="210" fill="url(#scout-radar-glow)" stroke="rgba(56,189,248,0.14)" stroke-dasharray="4 6"/>
          <circle cx="450" cy="245" r="125" fill="none" stroke="rgba(56,189,248,0.11)" stroke-dasharray="3 5"/>
          <line x1="450" y1="30" x2="450" y2="460" stroke="rgba(148,184,255,0.06)" stroke-width="0.8"/>
          <line x1="110" y1="245" x2="790" y2="245" stroke="rgba(148,184,255,0.06)" stroke-width="0.8"/>

          ${regionsStats.map((reg) => {
            const isSelected = reg.id === selectedRegionId;
            const hasActive = reg.activeAssignments.length > 0;
            const pathD = REGION_SVG_PATHS[reg.id] || '';
            const badgeText = hasActive
              ? `${reg.topProgressPct}%`
              : `${reg.talentCount}`;
            const dotFill = isSelected ? '#e8ff00' : hasActive ? '#22c55e' : '#0f172a';
            const textFill = isSelected || hasActive ? '#030816' : '#e2e8f0';

            return `
              <g
                class="scout-map-region ${isSelected ? 'is-selected' : ''} ${hasActive ? 'is-active' : ''}"
                data-action="select-scouting-region"
                data-region-id="${esc(reg.id)}"
                data-testid="europe-region-${esc(reg.id)}"
                role="button"
                tabindex="0"
                aria-label="${esc(`${reg.label}: ${reg.talentCount} Spieler im Pool, ${reg.activeAssignments.length} aktive Scouts`)}">
                <path class="scout-map-region-extrude" d="${pathD}" transform="translate(0, 7)" aria-hidden="true"/>
                <path class="scout-map-region-path" d="${pathD}"/>
                ${isSelected ? `<path class="scout-map-region-trail" d="${pathD}" aria-hidden="true"/>` : ''}
                ${hasActive ? `<circle class="scout-active-pulse-ring" cx="${reg.cx}" cy="${reg.cy}" r="14"/>` : ''}
                <circle class="scout-region-node-dot" cx="${reg.cx}" cy="${reg.cy}" r="${isSelected ? 12 : 9.5}" fill="${dotFill}" stroke="#f8fafc" stroke-width="1.4"/>
                <text x="${reg.cx}" y="${reg.cy + 3.5}" text-anchor="middle" fill="${textFill}" font-size="9" font-weight="800">${esc(badgeText)}</text>
                <rect class="scout-region-chip-bg" x="${reg.cx - 43}" y="${reg.cy + 14}" width="86" height="17" rx="6"/>
                <text class="scout-region-chip-label" x="${reg.cx}" y="${reg.cy + 25.5}" text-anchor="middle">${esc(reg.name)}</text>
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
