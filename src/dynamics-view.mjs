// Kabine & Kerngruppen (FM26 Dynamics View): Cohesion Radial Hero, 3-Tier Social Hierarchy, 3-Player Mentoring Pods & Morale Crisis Radar
import { icon } from './icons.mjs';
import { renderPlayerPortrait } from './player-faces.mjs';
import { getTeamRoster } from './squad-core.mjs';
import { getTeamMoraleOverview } from './player-morale-core.mjs';
import {
  ensureTeamSocialGroups,
  getTeamCohesionSummary,
  LANGUAGE_COURSE_COST,
  SOCIAL_GROUP_LABELS,
} from './social-groups-core.mjs';

const COHESION_RING_RADIUS = 48;
const COHESION_RING_CIRCUMFERENCE = Number((2 * Math.PI * COHESION_RING_RADIUS).toFixed(2));

const escapeHtml = (value = '') =>
  String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[char]);

const sanitizeId = (value = '') => String(value ?? '').replace(/[^a-zA-Z0-9_-]/g, '');

function formatGermanDate(value = '') {
  const raw = String(value || '').trim();
  const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return `${isoMatch[3]}.${isoMatch[2]}.${isoMatch[1]}`;
  return raw;
}

function findActivePlayerInjury(league, player) {
  const today = String(league?.gameSession?.currentDate || league?.currentDate || '').slice(0, 10);
  const injuries = Array.isArray(league?.injuries) ? league.injuries : [];
  const match = injuries.find((entry) => (
    entry
    && entry.playerId === player?.id
    && entry.returnDate
    && (!today || String(entry.returnDate).slice(0, 10) > today)
  ));
  if (match) {
    return {
      returnDate: String(match.returnDate).slice(0, 10),
      dateDe: formatGermanDate(match.returnDate),
      type: match.type || match.injury || 'Verletzung',
    };
  }
  const directUntil = String(player?.injuredUntil || '').slice(0, 10);
  if (directUntil && (!today || directUntil > today)) {
    return {
      returnDate: directUntil,
      dateDe: formatGermanDate(directUntil),
      type: player?.injuryType || 'Verletzung',
    };
  }
  return null;
}

function defaultRoleForRating(rating = 75) {
  const ovr = Number(rating) || 75;
  if (ovr >= 86) return 'Schlüsselspieler';
  if (ovr >= 81) return 'Wichtig';
  if (ovr >= 75) return 'Rotation';
  return 'Perspektivspieler';
}

function moraleBadgeTone(score) {
  if (score >= 82) return 'is-ecstatic';
  if (score >= 65) return 'is-happy';
  if (score >= 45) return 'is-neutral';
  if (score > 25) return 'is-unhappy';
  return 'is-critical';
}

function moodBadgeTone(cohesionScore) {
  if (cohesionScore >= 75) return 'is-high';
  if (cohesionScore >= 48) return 'is-mid';
  return 'is-low';
}

function ringGradientStops(cohesionScore) {
  if (cohesionScore >= 75) {
    return { start: 'var(--sl-emerald, #50c88c)', end: 'var(--sl-gold, #e2c07c)' };
  }
  if (cohesionScore >= 48) {
    return { start: 'var(--sl-steel, #7fa3c9)', end: 'var(--sl-gold, #e2c07c)' };
  }
  return { start: 'var(--sl-amber, #d9a441)', end: 'var(--sl-danger, #c25060)' };
}

function renderCohesionRing(score, moodLabel, teamId) {
  const clamped = Math.max(0, Math.min(100, Math.round(Number(score) || 0)));
  const offset = Number((COHESION_RING_CIRCUMFERENCE * (1 - clamped / 100)).toFixed(2));
  const tone = moodBadgeTone(clamped);
  const { start, end } = ringGradientStops(clamped);
  const gradId = `dyn-cohesion-grad-${sanitizeId(teamId) || 'team'}`;

  return `
    <div class="dynamics-cohesion-ring-wrap ${tone}" data-testid="cohesion-radial-ring" aria-label="Team-Zusammenhalt ${clamped} von 100">
      <svg class="dynamics-cohesion-svg" viewBox="0 0 120 120" width="124" height="124" role="img" aria-hidden="true">
        <defs>
          <linearGradient id="${gradId}" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="${start}" />
            <stop offset="100%" stop-color="${end}" />
          </linearGradient>
        </defs>
        <circle
          class="dynamics-ring-track"
          cx="60"
          cy="60"
          r="${COHESION_RING_RADIUS}"
          fill="none"
          stroke-width="8"
        />
        <circle
          class="dynamics-ring-arc"
          cx="60"
          cy="60"
          r="${COHESION_RING_RADIUS}"
          fill="none"
          stroke="url(#${gradId})"
          stroke-width="8"
          stroke-linecap="round"
          stroke-dasharray="${COHESION_RING_CIRCUMFERENCE}"
          stroke-dashoffset="${offset}"
          style="--ring-circ:${COHESION_RING_CIRCUMFERENCE};--ring-offset:${offset};"
          transform="rotate(-90 60 60)"
        />
      </svg>
      <div class="dynamics-ring-center">
        <strong class="dynamics-ring-score">${clamped}</strong>
        <span class="dynamics-ring-max">/ 100</span>
      </div>
      <span class="dynamics-ring-mood-tag">${escapeHtml(moodLabel)}</span>
    </div>
  `;
}

function renderSocialPlayerCard(player, social, morale, dynamics, injury, teamId, isEditable) {
  const bond = Math.max(0, Math.min(100, Math.round(Number(social?.bondScore ?? 50))));
  const hasBarrier = Boolean(social?.languageBarrier);
  const courseActive = Boolean(social?.languageCourseActive);
  const courseProgress = Math.max(0, Math.min(100, Math.round(Number(social?.languageCourseProgress ?? 0))));
  const inPod = Boolean(social?.mentoringPodId);
  const moraleScore = Number(morale?.score ?? dynamics?.morale ?? 74);
  const gmTrust = Math.max(0, Math.min(100, Math.round(Number(dynamics?.gmTrust ?? morale?.gmTrust ?? 72))));
  const promisedRole = String(dynamics?.promisedRole || player?.promisedRole || defaultRoleForRating(player?.rating));
  const transferListed = Boolean(dynamics?.transferListed ?? morale?.transferListed ?? player?.transferListed);
  const tierKey = social?.group || 'secondary';

  const languageHtml = hasBarrier
    ? `
      <div class="dynamics-lang-block">
        <div class="dynamics-lang-row">
          <span class="dynamics-pill is-warn">${icon('message', { size: 12 })} Sprachbarriere</span>
          ${courseActive
            ? `<span class="dynamics-pill is-info">Sprachkurs ${courseProgress}%</span>`
            : (isEditable
              ? `<button type="button" class="dynamics-action-pill is-course-cta" data-action="enroll-language-course" data-team-id="${escapeHtml(teamId)}" data-player-id="${escapeHtml(player.id)}">${icon('sparkle', { size: 12 })} Sprachkurs finanzieren (${LANGUAGE_COURSE_COST} Mio.)</button>`
              : '<span class="dynamics-pill">Kein Kurs</span>')}
        </div>
        ${courseActive
          ? `<div class="dynamics-progress-track is-course" aria-label="Sprachkurs Fortschritt ${courseProgress} Prozent"><div class="dynamics-progress-fill is-course" style="width:${courseProgress}%"></div></div>`
          : ''}
      </div>
    `
    : '';

  const podBadge = inPod
    ? `<span class="dynamics-pill is-pod">${icon('userPlus', { size: 11 })} Pod</span>`
    : '';
  const transferListedBadge = transferListed
    ? '<span class="dynamics-pill is-transfer-listed">Transferliste</span>'
    : '';
  const injuryBadge = injury
    ? `<span class="dynamics-pill is-critical is-injured" title="${escapeHtml(`${injury.type} bis ${injury.dateDe}`)}">Verletzt bis ${escapeHtml(injury.dateDe)}</span>`
    : '';

  return `
    <article class="dynamics-player-card is-tier-${escapeHtml(tierKey)}${injury ? ' is-injured' : ''}" data-player-id="${escapeHtml(player.id)}" data-social-group="${escapeHtml(tierKey)}">
      <div class="dynamics-player-top">
        <div class="dynamics-portrait-frame">
          ${renderPlayerPortrait(player, { size: 48, className: 'dynamics-portrait' })}
        </div>
        <div class="dynamics-player-meta">
          <div class="dynamics-player-title">
            <strong title="${escapeHtml(player.name)}">${escapeHtml(player.name)}</strong>
            <span class="dynamics-ovr-chip">${escapeHtml(player.position || 'ZM')} · ${Number(player.rating) || 75}</span>
          </div>
          <div class="dynamics-player-subline">
            <span>${escapeHtml(social?.personality || 'Profi')}</span>
            <span aria-hidden="true">·</span>
            <span>${Number(social?.seasonsAtClub ?? 0)} J.</span>
            <span aria-hidden="true">·</span>
            <span title="Versprochene Kaderrolle">${escapeHtml(promisedRole)}</span>
          </div>
          <div class="dynamics-player-tags">
            <span class="dynamics-pill ${moraleBadgeTone(moraleScore)}">Moral ${moraleScore}</span>
            <span class="dynamics-pill ${moraleBadgeTone(gmTrust)}" title="GM-Vertrauen">GM-Trust ${gmTrust}</span>
            ${podBadge}
            ${transferListedBadge}
            ${injuryBadge}
          </div>
        </div>
      </div>

      <div class="dynamics-bond-block">
        <div class="dynamics-bond-row">
          <span>Bindung</span>
          <strong>${bond}%</strong>
        </div>
        <div class="dynamics-progress-track" aria-label="Bindung ${bond} Prozent">
          <div class="dynamics-progress-fill is-tier-${escapeHtml(tierKey)}" style="width:${bond}%"></div>
        </div>
      </div>

      ${languageHtml}
    </article>
  `;
}

function renderMentoringSection(teamId, rosterMap, socialGroup, isEditable) {
  const pods = socialGroup?.mentoringPods ?? [];
  const allSocial = Object.values(socialGroup?.players ?? {});
  const freeCoreMentors = allSocial
    .filter((s) => s.group === 'core' && !s.mentoringPodId)
    .map((s) => rosterMap.get(s.playerId))
    .filter(Boolean);

  const freeMentees = allSocial
    .filter((s) => !s.mentoringPodId)
    .map((s) => ({ player: rosterMap.get(s.playerId), social: s }))
    .filter((entry) => Boolean(entry.player))
    .sort((a, b) => {
      const rank = { other: 0, secondary: 1, core: 2 };
      return (rank[a.social.group] ?? 1) - (rank[b.social.group] ?? 1) || a.social.bondScore - b.social.bondScore;
    });

  const activePodsHtml = pods.length
    ? pods.map((pod) => {
      const mentor = rosterMap.get(pod.mentorId);
      const mentees = (pod.menteeIds || []).map((id) => rosterMap.get(id)).filter(Boolean);
      return `
        <article class="dynamics-pod-card" data-pod-id="${escapeHtml(pod.id)}">
          <header class="dynamics-pod-head">
            <div class="dynamics-pod-title">
              <span class="dynamics-pill is-pod">${icon('shield', { size: 12 })} 3er-Mentoring-Pod</span>
              <span class="dynamics-pod-sessions">${Number(pod.sessionsCompleted) || 0} Einheiten</span>
            </div>
            ${isEditable
              ? `<button type="button" class="dynamics-action-pill is-ghost-danger" data-action="remove-mentoring-group" data-team-id="${escapeHtml(teamId)}" data-pod-id="${escapeHtml(pod.id)}">${icon('trash', { size: 12 })} Auflösen</button>`
              : ''}
          </header>

          <div class="dynamics-pod-trio">
            <div class="dynamics-pod-member is-mentor">
              <div class="dynamics-pod-avatar">
                ${mentor ? renderPlayerPortrait(mentor, { size: 40 }) : ''}
              </div>
              <div class="dynamics-pod-member-copy">
                <span class="dynamics-pod-role-badge is-mentor">Mentor · Kerngruppe</span>
                <strong>${escapeHtml(mentor?.name || pod.mentorId)}</strong>
                ${mentor ? `<small>${escapeHtml(mentor.position || 'ZM')} · OVR ${Number(mentor.rating) || 75}</small>` : ''}
              </div>
            </div>

            <div class="dynamics-pod-connector" aria-hidden="true">
              <span class="dynamics-pod-connector-stem"></span>
              <span class="dynamics-pod-connector-branch"></span>
            </div>

            <div class="dynamics-pod-mentees">
              ${mentees.map((m) => `
                <div class="dynamics-pod-member is-mentee">
                  <div class="dynamics-pod-avatar">
                    ${renderPlayerPortrait(m, { size: 34 })}
                  </div>
                  <div class="dynamics-pod-member-copy">
                    <span class="dynamics-pod-role-badge is-mentee">Mentee</span>
                    <strong>${escapeHtml(m.name)}</strong>
                    <small>${escapeHtml(m.position || 'ZM')} · OVR ${Number(m.rating) || 75}</small>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        </article>
      `;
    }).join('')
    : `
      <div class="dynamics-empty-state">
        <span class="dynamics-empty-icon">${icon('userPlus', { size: 20 })}</span>
        <div>
          <strong>Keine aktiven Mentoring-Pods</strong>
          <p class="dynamics-empty-hint">1 Kerngruppen-Mentor + 2 Mentees.</p>
        </div>
      </div>
    `;

  const canBuildPod = isEditable && freeCoreMentors.length >= 1 && freeMentees.length >= 3;

  const builderHtml = isEditable
    ? `
      <form class="dynamics-mentoring-form" data-action="create-mentoring-group" data-team-id="${escapeHtml(teamId)}">
        <div class="dynamics-form-field">
          <label for="dynamics-mentor-select">Mentor</label>
          <select id="dynamics-mentor-select" name="mentorId" ${canBuildPod ? '' : 'disabled'}>
            ${freeCoreMentors.length
              ? freeCoreMentors.map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)} (${escapeHtml(p.position || 'ZM')} · ${Number(p.rating) || 75})</option>`).join('')
              : '<option value="">Kein freier Mentor</option>'}
          </select>
        </div>
        <div class="dynamics-form-field">
          <label for="dynamics-mentee-1">Mentee 1</label>
          <select id="dynamics-mentee-1" name="menteeId1" ${canBuildPod ? '' : 'disabled'}>
            ${freeMentees.map(({ player, social }) => `<option value="${escapeHtml(player.id)}">${escapeHtml(player.name)} (${escapeHtml(SOCIAL_GROUP_LABELS[social.group] || social.group)} · ${social.bondScore}%)</option>`).join('')}
          </select>
        </div>
        <div class="dynamics-form-field">
          <label for="dynamics-mentee-2">Mentee 2</label>
          <select id="dynamics-mentee-2" name="menteeId2" ${canBuildPod ? '' : 'disabled'}>
            ${freeMentees.slice().reverse().map(({ player, social }) => `<option value="${escapeHtml(player.id)}">${escapeHtml(player.name)} (${escapeHtml(SOCIAL_GROUP_LABELS[social.group] || social.group)} · ${social.bondScore}%)</option>`).join('')}
          </select>
        </div>
        <button type="submit" class="button primary small dynamics-pod-submit" ${canBuildPod ? '' : 'disabled'}>
          ${icon('plus', { size: 14 })} Pod erstellen
        </button>
      </form>
    `
    : '';

  return `
    <section class="panel dynamics-mentoring-section" data-testid="mentoring-pods-section">
      <div class="panel-header dynamics-section-head">
        <div>
          <h2>${icon('userPlus', { size: 18 })} Mentoring-Pods</h2>
        </div>
        <div class="dynamics-section-counter">
          <span class="dynamics-pill is-pod">${pods.length} aktiv</span>
          <span class="dynamics-pill is-subtle">${freeCoreMentors.length} Mentoren frei</span>
        </div>
      </div>
      ${builderHtml}
      <div class="dynamics-pods-list">
        ${activePodsHtml}
      </div>
    </section>
  `;
}

function renderCrisisRadarSection(teamId, moraleOverview, isEditable, league = null) {
  const { unhappyPlayers, mediaEscalatedPlayers, homesickPlayers, incomingOffers, averageScore, status } = moraleOverview;

  const crisisRowsHtml = unhappyPlayers.length
    ? unhappyPlayers.map((entry) => {
      const m = entry.morale;
      const dyn = league?.playerDynamics?.[entry.id] || {};
      const injury = findActivePlayerInjury(league, entry);
      const gmTrust = Math.max(0, Math.min(100, Math.round(Number(dyn.gmTrust ?? m.gmTrust ?? 72))));
      const promisedRole = String(dyn.promisedRole || league?.contracts?.[entry.id]?.promisedRole || defaultRoleForRating(entry.rating));
      const transferListed = Boolean(dyn.transferListed ?? m.transferListed ?? entry.transferListed);
      const flags = [];
      flags.push(`<span class="dynamics-pill is-role">${escapeHtml(promisedRole)}</span>`);
      flags.push(`<span class="dynamics-pill ${moraleBadgeTone(gmTrust)}">GM-Trust ${gmTrust}</span>`);
      if (injury) flags.push(`<span class="dynamics-pill is-critical is-injured" title="${escapeHtml(`${injury.type} bis ${injury.dateDe}`)}">Verletzt bis ${escapeHtml(injury.dateDe)}</span>`);
      if (m.mediaEscalated) flags.push('<span class="dynamics-pill is-critical">Medien-Eskalation</span>');
      if (m.homesick) flags.push('<span class="dynamics-pill is-warn">Heimweh</span>');
      if (m.outOfPositionMatches > 0) flags.push(`<span class="dynamics-pill is-warn">Positionsfremd (${m.outOfPositionMatches}x)</span>`);
      if (m.benchStreak >= 2) flags.push(`<span class="dynamics-pill is-warn">Bank-Serie (${m.benchStreak})</span>`);
      if (transferListed) flags.push('<span class="dynamics-pill is-transfer-listed">Transferliste</span>');

      const reasonsHtml = (m.reasons || []).length
        ? `<ul class="dynamics-reasons-list">${m.reasons.map((r) => `<li>${escapeHtml(r)}</li>`).join('')}</ul>`
        : '';

      const actionsHtml = isEditable
        ? `
          <div class="dynamics-crisis-actions">
            <button type="button" class="dynamics-action-pill" data-action="morale-talk" data-talk-action="promise-playtime" data-team-id="${escapeHtml(teamId)}" data-player-id="${escapeHtml(entry.id)}">${icon('play', { size: 12 })} Spielzeit versprechen</button>
            ${m.homesick
              ? `<button type="button" class="dynamics-action-pill is-primary" data-action="morale-talk" data-talk-action="grant-leave" data-team-id="${escapeHtml(teamId)}" data-player-id="${escapeHtml(entry.id)}">${icon('home', { size: 12 })} Heimaturlaub gewähren</button>`
              : `<button type="button" class="dynamics-action-pill" data-action="morale-talk" data-talk-action="grant-leave" data-team-id="${escapeHtml(teamId)}" data-player-id="${escapeHtml(entry.id)}">${icon('home', { size: 12 })} Sonderurlaub</button>`}
            <button type="button" class="dynamics-action-pill is-ghost-danger" data-action="morale-talk" data-talk-action="sell-player" data-team-id="${escapeHtml(teamId)}" data-player-id="${escapeHtml(entry.id)}">${icon('deals', { size: 12 })} Freigabe erteilen</button>
          </div>
        `
        : '';

      return `
        <article class="dynamics-crisis-card ${moraleBadgeTone(m.score)}" data-crisis-player-id="${escapeHtml(entry.id)}">
          <div class="dynamics-crisis-head">
            <div class="dynamics-portrait-frame is-crisis">
              ${renderPlayerPortrait(entry, { size: 46 })}
            </div>
            <div class="dynamics-crisis-info">
              <div class="dynamics-crisis-title">
                <strong>${escapeHtml(entry.name)}</strong>
                <span class="dynamics-pill ${moraleBadgeTone(m.score)}">Moral ${m.score} · ${escapeHtml(m.status)}</span>
              </div>
              <span class="dynamics-crisis-sub">${escapeHtml(entry.position || 'ZM')} · OVR ${Number(entry.rating) || 75}</span>
              ${flags.length ? `<div class="dynamics-crisis-flags">${flags.join('')}</div>` : ''}
            </div>
          </div>
          ${reasonsHtml}
          ${actionsHtml}
        </article>
      `;
    }).join('')
    : `
      <div class="dynamics-empty-state is-calm">
        <span class="dynamics-empty-icon is-calm">${icon('check', { size: 20 })}</span>
        <div>
          <strong>Stabile Kabine</strong>
          <p class="dynamics-empty-hint">Keine akuten Problemfälle.</p>
        </div>
      </div>
    `;

  const offersHtml = incomingOffers.length
    ? `
      <div class="dynamics-unhappy-offers">
        <div class="dynamics-offers-head">
          <h3>${icon('deals', { size: 15 })} Rivalen-Angebote</h3>
          <span class="dynamics-pill is-warn">${incomingOffers.length} offen</span>
        </div>
        <div class="dynamics-offers-grid">
          ${incomingOffers.map((offer) => `
            <div class="dynamics-offer-chip">
              <div class="dynamics-offer-main">
                <strong>${escapeHtml(offer.buyerTeamName)}</strong>
                <span class="dynamics-offer-fee">${escapeHtml(offer.fee)} Mio. EUR</span>
              </div>
              <small><strong>${escapeHtml(offer.playerName)}</strong> · Im Postfach</small>
            </div>
          `).join('')}
        </div>
      </div>
    `
    : '';

  return `
    <section class="panel dynamics-crisis-radar" data-testid="morale-crisis-radar">
      <div class="panel-header dynamics-section-head">
        <div>
          <h2>${icon('radar', { size: 18 })} Krisen-Radar</h2>
        </div>
        <div class="dynamics-radar-summary">
          <span class="dynamics-pill ${moraleBadgeTone(averageScore)}">Moral Ø ${averageScore} (${escapeHtml(status)})</span>
          <span class="dynamics-pill ${unhappyPlayers.length ? 'is-warn' : 'is-high'}">${unhappyPlayers.length} Problemfälle</span>
          ${mediaEscalatedPlayers.length ? `<span class="dynamics-pill is-critical">${mediaEscalatedPlayers.length} Medien</span>` : ''}
          ${homesickPlayers.length ? `<span class="dynamics-pill is-warn">${homesickPlayers.length} Heimweh</span>` : ''}
        </div>
      </div>
      <div class="dynamics-crisis-list">
        ${crisisRowsHtml}
      </div>
      ${offersHtml}
    </section>
  `;
}

/**
 * Renders the full Kabine & Kerngruppen (FM26 Dynamics) view.
 */
export function renderDynamicsView(league, allPlayers = [], { activeManagerTeamId = '' } = {}) {
  if (!league || !Array.isArray(league.teams) || league.teams.length === 0) {
    return `
      <section class="panel dynamics-view" data-view-root="dynamics">
        <div class="panel-header">
          <div>
            <h2>${icon('shield', { size: 18 })} Kabine &amp; Kerngruppen</h2>
            <span>Starte zuerst eine Liga.</span>
          </div>
        </div>
      </section>
    `;
  }

  const targetTeam = league.teams.find((t) => t.id === activeManagerTeamId)
    || league.teams.find((t) => t.managerType === 'human')
    || league.teams[0];
  const teamId = targetTeam.id;
  const isEditable = Boolean(!activeManagerTeamId || activeManagerTeamId === teamId);

  const { league: syncedLeague, socialGroup } = ensureTeamSocialGroups(league, teamId, allPlayers);
  const cohesion = getTeamCohesionSummary(syncedLeague, teamId, allPlayers);
  const moraleOverview = getTeamMoraleOverview(syncedLeague, teamId, allPlayers);
  const roster = getTeamRoster(syncedLeague, teamId, allPlayers);

  const rosterMap = new Map(roster.map((p) => [p.id, p]));
  const moraleMap = new Map(moraleOverview.players.map((p) => [p.id, p.morale]));

  const tiered = { core: [], secondary: [], other: [] };
  for (const player of roster) {
    const social = socialGroup?.players?.[player.id] || { group: 'secondary', bondScore: 50, personality: 'Profi', seasonsAtClub: 1 };
    const bucket = tiered[social.group] ? social.group : 'secondary';
    const rawDyn = syncedLeague?.playerDynamics?.[player.id] || {};
    const contractRole = syncedLeague?.contracts?.[player.id]?.promisedRole || '';
    const dynamics = {
      ...rawDyn,
      promisedRole: rawDyn.promisedRole || contractRole || '',
    };
    const injury = findActivePlayerInjury(syncedLeague, player);
    tiered[bucket].push({ player, social, morale: moraleMap.get(player.id), dynamics, injury });
  }
  for (const key of ['core', 'secondary', 'other']) {
    tiered[key].sort((a, b) => b.social.bondScore - a.social.bondScore || (Number(b.player.rating) || 0) - (Number(a.player.rating) || 0));
  }

  const bonusValue = Number(cohesion.tacticalMatchBonus) || 0;
  const bonusPrefix = bonusValue > 0 ? '+' : '';
  const impactTone = bonusValue > 0 ? 'is-high' : (bonusValue < 0 ? 'is-critical' : 'is-neutral');
  const coreStarterPct = Math.round((cohesion.coreStarterShare || 0) * 100);
  const totalPlayers = Math.max(1, roster.length);
  const coreSharePct = Math.round((cohesion.groupCounts.core / totalPlayers) * 100);
  const secondarySharePct = Math.round((cohesion.groupCounts.secondary / totalPlayers) * 100);
  const otherSharePct = Math.max(0, 100 - coreSharePct - secondarySharePct);

  const tierMeta = {
    core: { subtitle: 'Führungsspieler' },
    secondary: { subtitle: 'Kader-Stamm' },
    other: { subtitle: 'Neuzugänge' },
  };

  return `
    <div class="dynamics-view" data-view-root="dynamics" data-team-id="${escapeHtml(teamId)}">
      <section class="panel dynamics-hero" data-testid="dynamics-cohesion-hero">
        <div class="dynamics-hero-top">
          <div class="dynamics-hero-heading">
            <h2>${icon('shield', { size: 18 })} Kabine &amp; Kerngruppen · ${escapeHtml(targetTeam.name)}</h2>
          </div>
          <div class="dynamics-hero-badges">
            <span class="dynamics-pill is-personality">${icon('star', { size: 12 })} Dominante Persönlichkeit: <strong>${escapeHtml(cohesion.dominantPersonality)}</strong></span>
            <span class="dynamics-pill ${moodBadgeTone(cohesion.cohesionScore)}">${icon('heart', { size: 12 })} <strong>${escapeHtml(cohesion.dressingRoomMood)}</strong></span>
          </div>
        </div>

        <div class="dynamics-hero-bento">
          <div class="dynamics-bento-card is-ring-card">
            ${renderCohesionRing(cohesion.cohesionScore, cohesion.dressingRoomMood, teamId)}
            <div class="dynamics-ring-meta">
              <span class="dynamics-metric-label">Zusammenhalt</span>
              <span class="dynamics-impact-pill ${impactTone}" data-testid="match-impact-pill">
                ${icon('sparkle', { size: 12 })} Match-Impact <strong>${bonusPrefix}${bonusValue}%</strong>
                <small>(x${cohesion.tacticalMatchMultiplier.toFixed(2)})</small>
              </span>
            </div>
          </div>

          <div class="dynamics-bento-card">
            <span class="dynamics-metric-label">Kerngruppe in Startelf</span>
            <strong class="dynamics-metric-value is-volt">${coreStarterPct}%</strong>
            <div class="dynamics-segmented-bar" aria-label="Gruppenverteilung">
              <span class="is-core" style="width:${coreSharePct}%"></span>
              <span class="is-secondary" style="width:${secondarySharePct}%"></span>
              <span class="is-other" style="width:${otherSharePct}%"></span>
            </div>
            <small>${cohesion.groupCounts.core} Kern · ${cohesion.groupCounts.secondary} Sekundär · ${cohesion.groupCounts.other} Sonstige</small>
          </div>

          <div class="dynamics-bento-card">
            <span class="dynamics-metric-label">Sprachbarrieren</span>
            <strong class="dynamics-metric-value ${cohesion.languageBarriersCount > 0 ? 'is-warn' : 'is-calm'}">${cohesion.languageBarriersCount}</strong>
            <small>${cohesion.activeMentoringPods} Mentoring-Pods aktiv</small>
          </div>
        </div>
      </section>

      <section class="panel dynamics-hierarchy-section" data-testid="social-hierarchy-board">
        <div class="panel-header dynamics-section-head">
          <div>
            <h2>${icon('layoutGrid', { size: 18 })} Soziale Hierarchie</h2>
          </div>
        </div>

        <div class="dynamics-hierarchy-grid">
          ${(['core', 'secondary', 'other']).map((tierKey) => `
            <div class="dynamics-tier-col is-${tierKey}" data-social-tier="${tierKey}">
              <header class="dynamics-tier-head">
                <div class="dynamics-tier-title">
                  <h3>${escapeHtml(SOCIAL_GROUP_LABELS[tierKey])}</h3>
                  <small>${tierMeta[tierKey].subtitle}</small>
                </div>
                <span class="dynamics-tier-count is-${tierKey}">${tiered[tierKey].length}</span>
              </header>
              <div class="dynamics-tier-list">
                ${tiered[tierKey].length
                  ? tiered[tierKey].map(({ player, social, morale, dynamics, injury }) => renderSocialPlayerCard(player, social, morale, dynamics, injury, teamId, isEditable)).join('')
                  : '<p class="dynamics-empty-hint">Keine Spieler in dieser Gruppe.</p>'}
              </div>
            </div>
          `).join('')}
        </div>
      </section>

      ${renderMentoringSection(teamId, rosterMap, socialGroup, isEditable)}
      ${renderCrisisRadarSection(teamId, moraleOverview, isEditable, syncedLeague)}
    </div>
  `;
}
