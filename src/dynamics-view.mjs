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
let activeDynamicsTierFilter = 'all';

if (typeof document !== 'undefined' && !document.__slDynamicsFilterBound) {
  document.__slDynamicsFilterBound = true;
  document.addEventListener('click', (event) => {
    const tierBtn = event.target?.closest?.('[data-dyn-tier-filter]');
    if (!tierBtn) return;
    event.preventDefault();
    const nextTier = tierBtn.getAttribute('data-dyn-tier-filter') || 'all';
    activeDynamicsTierFilter = nextTier;
    const board = tierBtn.closest('[data-testid="social-hierarchy-board"]');
    if (!board) return;
    board.querySelectorAll('[data-dyn-tier-filter]').forEach((btn) => {
      const isActive = (btn.getAttribute('data-dyn-tier-filter') || 'all') === nextTier;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    });
    const grid = board.querySelector('.dynamics-hierarchy-grid');
    if (grid) {
      grid.classList.toggle('is-single-tier', nextTier !== 'all');
    }
    board.querySelectorAll('[data-social-tier]').forEach((col) => {
      const tier = col.getAttribute('data-social-tier');
      col.hidden = nextTier !== 'all' && tier !== nextTier;
    });
  });
}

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
      <div class="dynamics-lang-block sl-dyn-lang-strip">
        <div class="dynamics-lang-row sl-dyn-lang-row">
          <span class="sl-dyn-flag is-gold">Sprachbarriere</span>
          ${courseActive
            ? `<span class="sl-dyn-flag is-steel">Sprachkurs ${courseProgress}%</span>`
            : (isEditable
              ? `<button type="button" class="dynamics-action-pill is-course-cta sl-dyn-btn-subtle" data-action="enroll-language-course" data-team-id="${escapeHtml(teamId)}" data-player-id="${escapeHtml(player.id)}">Sprachkurs finanzieren (${LANGUAGE_COURSE_COST} Mio.)</button>`
              : '<span class="sl-dyn-flag is-muted">Kein Kurs</span>')}
        </div>
        ${courseActive
          ? `<div class="dynamics-progress-track is-course sl-dyn-bar-track" aria-label="Sprachkurs Fortschritt ${courseProgress} Prozent"><div class="dynamics-progress-fill is-course sl-dyn-bar-fill is-steel" style="width:${courseProgress}%"></div></div>`
          : ''}
      </div>
    `
    : '';

  const statusFlags = [];
  if (inPod) statusFlags.push('<span class="sl-dyn-flag is-steel">Pod</span>');
  if (transferListed) statusFlags.push('<span class="sl-dyn-flag is-gold">Transferliste</span>');
  if (injury) statusFlags.push(`<span class="sl-dyn-flag is-rose" title="${escapeHtml(`${injury.type} bis ${injury.dateDe}`)}">Verletzt bis ${escapeHtml(injury.dateDe)}</span>`);

  const moraleSem = moraleScore >= 65 ? 'is-emerald' : (moraleScore >= 45 ? 'is-steel' : (moraleScore > 25 ? 'is-gold' : 'is-rose'));

  return `
    <article class="dynamics-player-card sl-dyn-player-row is-tier-${escapeHtml(tierKey)}${injury ? ' is-injured' : ''}" data-player-id="${escapeHtml(player.id)}" data-social-group="${escapeHtml(tierKey)}">
      <div class="sl-dyn-row-main">
        <div class="dynamics-portrait-frame sl-dyn-avatar">
          ${renderPlayerPortrait(player, { size: 40, className: 'dynamics-portrait' })}
        </div>
        <div class="sl-dyn-row-copy">
          <div class="sl-dyn-row-title">
            <strong title="${escapeHtml(player.name)}">${escapeHtml(player.name)}</strong>
            <span class="sl-dyn-pos-ovr">${escapeHtml(player.position || 'ZM')} · ${Number(player.rating) || 75}</span>
          </div>
          <div class="dynamics-player-subline sl-dyn-row-meta">
            <span>${escapeHtml(social?.personality || 'Profi')}</span>
            <span aria-hidden="true">·</span>
            <span>${Number(social?.seasonsAtClub ?? 0)} J.</span>
            <span aria-hidden="true">·</span>
            <span title="Versprochene Kaderrolle">${escapeHtml(promisedRole)}</span>
            <span aria-hidden="true">·</span>
            <span title="GM-Vertrauen">GM-Trust ${gmTrust}</span>
          </div>
        </div>
        <div class="sl-dyn-row-right">
          <span class="dynamics-pill sl-dyn-rating-badge ${moraleBadgeTone(moraleScore)} ${moraleSem}">Moral ${moraleScore}</span>
        </div>
      </div>

      <div class="sl-dyn-bond-inline">
        <div class="sl-dyn-bar-track" aria-label="Bindung ${bond} Prozent">
          <div class="sl-dyn-bar-fill is-tier-${escapeHtml(tierKey)}" style="width:${bond}%"></div>
        </div>
        <span class="sl-dyn-bond-val">Bindung <b>${bond}%</b></span>
      </div>

      ${statusFlags.length ? `<div class="sl-dyn-flag-row">${statusFlags.join('')}</div>` : ''}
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
        <article class="dynamics-pod-card sl-dyn-pod-row" data-pod-id="${escapeHtml(pod.id)}">
          <header class="dynamics-pod-head sl-dyn-pod-head">
            <div class="dynamics-pod-title sl-dyn-pod-title">
              <span class="sl-dyn-pod-label">3er-Mentoring-Pod</span>
              <span class="sl-dyn-count-chip">${Number(pod.sessionsCompleted) || 0} Einheiten</span>
            </div>
            ${isEditable
              ? `<button type="button" class="dynamics-action-pill is-ghost-danger sl-dyn-btn-danger" data-action="remove-mentoring-group" data-team-id="${escapeHtml(teamId)}" data-pod-id="${escapeHtml(pod.id)}">${icon('trash', { size: 12 })} Auflösen</button>`
              : ''}
          </header>

          <div class="dynamics-pod-trio sl-dyn-pod-trio">
            <div class="dynamics-pod-member is-mentor sl-dyn-pod-member">
              <div class="dynamics-pod-avatar sl-dyn-avatar">
                ${mentor ? renderPlayerPortrait(mentor, { size: 38 }) : ''}
              </div>
              <div class="dynamics-pod-member-copy sl-dyn-pod-copy">
                <span class="sl-dyn-pod-role is-gold">Mentor · Kerngruppe</span>
                <strong>${escapeHtml(mentor?.name || pod.mentorId)}</strong>
                ${mentor ? `<small>${escapeHtml(mentor.position || 'ZM')} · OVR ${Number(mentor.rating) || 75}</small>` : ''}
              </div>
            </div>

            <div class="dynamics-pod-connector sl-dyn-pod-connector" aria-hidden="true">
              <span class="dynamics-pod-connector-stem"></span>
              <span class="dynamics-pod-connector-branch"></span>
            </div>

            <div class="dynamics-pod-mentees sl-dyn-pod-mentees">
              ${mentees.map((m) => `
                <div class="dynamics-pod-member is-mentee sl-dyn-pod-member">
                  <div class="dynamics-pod-avatar sl-dyn-avatar">
                    ${renderPlayerPortrait(m, { size: 34 })}
                  </div>
                  <div class="dynamics-pod-member-copy sl-dyn-pod-copy">
                    <span class="sl-dyn-pod-role is-steel">Mentee</span>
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
      <div class="dynamics-empty-state sl-dyn-empty">
        <div>
          <strong>Keine aktiven Mentoring-Pods</strong>
          <p class="dynamics-empty-hint">Wähle oben 1 Kerngruppen-Mentor und 2 Mentees, um Integration und Bindung zu beschleunigen.</p>
        </div>
      </div>
    `;

  const canBuildPod = isEditable && freeCoreMentors.length >= 1 && freeMentees.length >= 3;

  const builderHtml = isEditable
    ? `
      <form class="dynamics-mentoring-form sl-dyn-pod-form" data-action="create-mentoring-group" data-team-id="${escapeHtml(teamId)}">
        <div class="dynamics-form-field sl-dyn-field">
          <label for="dynamics-mentor-select">Mentor</label>
          <select id="dynamics-mentor-select" name="mentorId" ${canBuildPod ? '' : 'disabled'}>
            ${freeCoreMentors.length
              ? freeCoreMentors.map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)} (${escapeHtml(p.position || 'ZM')} · ${Number(p.rating) || 75})</option>`).join('')
              : '<option value="">Kein freier Mentor</option>'}
          </select>
        </div>
        <div class="dynamics-form-field sl-dyn-field">
          <label for="dynamics-mentee-1">Mentee 1</label>
          <select id="dynamics-mentee-1" name="menteeId1" ${canBuildPod ? '' : 'disabled'}>
            ${freeMentees.map(({ player, social }) => `<option value="${escapeHtml(player.id)}">${escapeHtml(player.name)} (${escapeHtml(SOCIAL_GROUP_LABELS[social.group] || social.group)} · ${social.bondScore}%)</option>`).join('')}
          </select>
        </div>
        <div class="dynamics-form-field sl-dyn-field">
          <label for="dynamics-mentee-2">Mentee 2</label>
          <select id="dynamics-mentee-2" name="menteeId2" ${canBuildPod ? '' : 'disabled'}>
            ${freeMentees.slice().reverse().map(({ player, social }) => `<option value="${escapeHtml(player.id)}">${escapeHtml(player.name)} (${escapeHtml(SOCIAL_GROUP_LABELS[social.group] || social.group)} · ${social.bondScore}%)</option>`).join('')}
          </select>
        </div>
        <button type="submit" class="button primary small dynamics-pod-submit sl-dyn-cta" ${canBuildPod ? '' : 'disabled'}>
          ${icon('plus', { size: 14 })} Pod erstellen
        </button>
      </form>
    `
    : '';

  return `
    <section class="panel dynamics-mentoring-section sl-dyn-section" data-testid="mentoring-pods-section">
      <div class="sl-dyn-shell">
        <div class="panel-header dynamics-section-head sl-dyn-sec-head">
          <div class="sl-dyn-sec-title">
            <h2>Mentoring-Pods</h2>
            <span class="sl-dyn-sec-sub">1 Kerngruppen-Mentor + 2 Mentees</span>
          </div>
          <div class="dynamics-section-counter sl-dyn-counters">
            <span class="sl-dyn-meta-chip">Aktiv <span class="sl-dyn-count-chip">${pods.length}</span></span>
            <span class="sl-dyn-meta-chip">Mentoren frei <span class="sl-dyn-count-chip">${freeCoreMentors.length}</span></span>
          </div>
        </div>
        ${builderHtml}
        <div class="dynamics-pods-list sl-dyn-pods-list">
          ${activePodsHtml}
        </div>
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
      if (injury) flags.push(`<span class="sl-dyn-flag is-rose" title="${escapeHtml(`${injury.type} bis ${injury.dateDe}`)}">Verletzt bis ${escapeHtml(injury.dateDe)}</span>`);
      if (m.mediaEscalated) flags.push('<span class="sl-dyn-flag is-rose">Medien-Eskalation</span>');
      if (m.homesick) flags.push('<span class="sl-dyn-flag is-gold">Heimweh</span>');
      if (m.outOfPositionMatches > 0) flags.push(`<span class="sl-dyn-flag is-gold">Positionsfremd (${m.outOfPositionMatches}x)</span>`);
      if (m.benchStreak >= 2) flags.push(`<span class="sl-dyn-flag is-gold">Bank-Serie (${m.benchStreak})</span>`);
      if (transferListed) flags.push('<span class="sl-dyn-flag is-steel">Transferliste</span>');

      const reasonsHtml = (m.reasons || []).length
        ? `<ul class="dynamics-reasons-list sl-dyn-reasons">${m.reasons.map((r) => `<li>${escapeHtml(r)}</li>`).join('')}</ul>`
        : '';

      const actionsHtml = isEditable
        ? `
          <div class="dynamics-crisis-actions sl-dyn-crisis-actions">
            <button type="button" class="dynamics-action-pill sl-dyn-btn-subtle" data-action="morale-talk" data-talk-action="promise-playtime" data-team-id="${escapeHtml(teamId)}" data-player-id="${escapeHtml(entry.id)}">Spielzeit versprechen</button>
            ${m.homesick
              ? `<button type="button" class="dynamics-action-pill is-primary sl-dyn-btn-gold" data-action="morale-talk" data-talk-action="grant-leave" data-team-id="${escapeHtml(teamId)}" data-player-id="${escapeHtml(entry.id)}">Heimaturlaub gewähren</button>`
              : `<button type="button" class="dynamics-action-pill sl-dyn-btn-subtle" data-action="morale-talk" data-talk-action="grant-leave" data-team-id="${escapeHtml(teamId)}" data-player-id="${escapeHtml(entry.id)}">Sonderurlaub</button>`}
            <button type="button" class="dynamics-action-pill is-ghost-danger sl-dyn-btn-danger" data-action="morale-talk" data-talk-action="sell-player" data-team-id="${escapeHtml(teamId)}" data-player-id="${escapeHtml(entry.id)}">Freigabe erteilen</button>
          </div>
        `
        : '';

      const scoreSem = m.score <= 25 ? 'is-rose' : 'is-gold';

      return `
        <article class="dynamics-crisis-card sl-dyn-crisis-row ${moraleBadgeTone(m.score)} ${scoreSem}" data-crisis-player-id="${escapeHtml(entry.id)}">
          <div class="sl-dyn-crisis-top">
            <div class="dynamics-portrait-frame is-crisis sl-dyn-avatar">
              ${renderPlayerPortrait(entry, { size: 42 })}
            </div>
            <div class="sl-dyn-crisis-copy">
              <div class="sl-dyn-row-title">
                <strong>${escapeHtml(entry.name)}</strong>
                <span class="sl-dyn-pos-ovr">${escapeHtml(entry.position || 'ZM')} · OVR ${Number(entry.rating) || 75}</span>
              </div>
              <div class="dynamics-player-subline sl-dyn-row-meta">
                <span>${escapeHtml(promisedRole)}</span>
                <span aria-hidden="true">·</span>
                <span>GM-Trust ${gmTrust}</span>
              </div>
              ${flags.length ? `<div class="sl-dyn-flag-row">${flags.join('')}</div>` : ''}
            </div>
            <div class="sl-dyn-row-right">
              <span class="dynamics-pill sl-dyn-rating-badge ${moraleBadgeTone(m.score)} ${scoreSem}">Moral ${m.score} · ${escapeHtml(m.status)}</span>
            </div>
          </div>
          ${reasonsHtml}
          ${actionsHtml}
        </article>
      `;
    }).join('')
    : `
      <div class="dynamics-empty-state is-calm sl-dyn-empty is-calm">
        <div>
          <strong>Stabile Kabine</strong>
          <p class="dynamics-empty-hint">Keine akuten Problemfälle im Kader. Spielzeit und Rollenverteilung bleiben im Gleichgewicht.</p>
        </div>
      </div>
    `;

  const offersHtml = incomingOffers.length
    ? `
      <div class="dynamics-unhappy-offers sl-dyn-offers">
        <div class="dynamics-offers-head sl-dyn-offers-head">
          <h3>Rivalen-Angebote</h3>
          <span class="sl-dyn-count-chip">${incomingOffers.length} offen</span>
        </div>
        <div class="dynamics-offers-grid sl-dyn-offers-list">
          ${incomingOffers.map((offer) => `
            <div class="dynamics-offer-chip sl-dyn-offer-row">
              <div class="sl-dyn-offer-left">
                <strong>${escapeHtml(offer.buyerTeamName)}</strong>
                <span>${escapeHtml(offer.playerName)} · Im Postfach</span>
              </div>
              <span class="dynamics-offer-fee sl-dyn-offer-fee">${escapeHtml(offer.fee)} Mio. EUR</span>
            </div>
          `).join('')}
        </div>
      </div>
    `
    : '';

  const avgSem = averageScore >= 65 ? 'is-emerald' : (averageScore >= 45 ? 'is-steel' : 'is-rose');

  return `
    <section class="panel dynamics-crisis-radar sl-dyn-section" data-testid="morale-crisis-radar">
      <div class="sl-dyn-shell">
        <div class="panel-header dynamics-section-head sl-dyn-sec-head">
          <div class="sl-dyn-sec-title">
            <h2>Krisen-Radar</h2>
            <span class="sl-dyn-sec-sub">Unzufriedene Spieler, Eskalationen und offene Gespräche</span>
          </div>
          <div class="dynamics-radar-summary sl-dyn-counters">
            <span class="dynamics-pill sl-dyn-rating-badge ${moraleBadgeTone(averageScore)} ${avgSem}">Moral Ø ${averageScore} (${escapeHtml(status)})</span>
            <span class="sl-dyn-meta-chip">Problemfälle <span class="sl-dyn-count-chip">${unhappyPlayers.length}</span></span>
            ${mediaEscalatedPlayers.length ? `<span class="sl-dyn-flag is-rose">${mediaEscalatedPlayers.length} Medien</span>` : ''}
            ${homesickPlayers.length ? `<span class="sl-dyn-flag is-gold">${homesickPlayers.length} Heimweh</span>` : ''}
          </div>
        </div>
        <div class="dynamics-crisis-list sl-dyn-crisis-list">
          ${crisisRowsHtml}
        </div>
        ${offersHtml}
      </div>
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

  const moodSem = cohesion.cohesionScore >= 75 ? 'is-emerald' : (cohesion.cohesionScore >= 48 ? 'is-steel' : 'is-rose');
  const impactSem = bonusValue > 0 ? 'is-emerald' : (bonusValue < 0 ? 'is-rose' : 'is-steel');
  const tierFilterTabs = [
    { key: 'all', label: 'Alle Gruppen', count: roster.length },
    { key: 'core', label: SOCIAL_GROUP_LABELS.core, count: tiered.core.length },
    { key: 'secondary', label: SOCIAL_GROUP_LABELS.secondary, count: tiered.secondary.length },
    { key: 'other', label: SOCIAL_GROUP_LABELS.other, count: tiered.other.length },
  ];

  return `
    <div class="dynamics-view sl-dyn-root" data-view-root="dynamics" data-team-id="${escapeHtml(teamId)}">
      <section class="panel dynamics-hero sl-dyn-hero" data-testid="dynamics-cohesion-hero">
        <div class="sl-dyn-hero-shell">
          <header class="dynamics-hero-top sl-dyn-header-bar">
            <div class="dynamics-hero-heading sl-dyn-title-group">
              <div class="sl-dyn-title-row">
                <h2>Kabine &amp; Kerngruppen</h2>
                <span class="sl-dyn-context-pill">${escapeHtml(targetTeam.name)}</span>
              </div>
              <p class="sl-dyn-subtitle">Dominante Persönlichkeit: <strong>${escapeHtml(cohesion.dominantPersonality)}</strong> · ${roster.length} Kader-Spieler</p>
            </div>
            <div class="dynamics-hero-badges sl-dyn-header-right">
              <span class="dynamics-pill sl-dyn-rating-badge ${moodBadgeTone(cohesion.cohesionScore)} ${moodSem}">${escapeHtml(cohesion.dressingRoomMood)}</span>
              <span class="dynamics-impact-pill sl-dyn-impact-chip ${impactTone} ${impactSem}" data-testid="match-impact-pill">
                Match-Impact <strong>${bonusPrefix}${bonusValue}%</strong>
                <small>(x${cohesion.tacticalMatchMultiplier.toFixed(2)})</small>
              </span>
            </div>
          </header>

          <div class="dynamics-hero-bento sl-dyn-kpi-strip">
            <div class="dynamics-bento-card is-ring-card sl-dyn-kpi-cell is-ring">
              ${renderCohesionRing(cohesion.cohesionScore, cohesion.dressingRoomMood, teamId)}
              <div class="dynamics-ring-meta sl-dyn-kpi-copy">
                <span class="dynamics-metric-label sl-dyn-kpi-label">Zusammenhalt</span>
                <p class="sl-dyn-kpi-desc">Einfluss auf Passsicherheit, Pressing-Timing und Rückstand-Moral im Spiel.</p>
              </div>
            </div>

            <div class="dynamics-bento-card sl-dyn-kpi-cell">
              <span class="dynamics-metric-label sl-dyn-kpi-label">Kerngruppe in Startelf</span>
              <strong class="dynamics-metric-value sl-dyn-kpi-num is-volt">${coreStarterPct}%</strong>
              <div class="dynamics-segmented-bar sl-dyn-seg-bar" aria-label="Gruppenverteilung">
                <span class="is-core" style="width:${coreSharePct}%"></span>
                <span class="is-secondary" style="width:${secondarySharePct}%"></span>
                <span class="is-other" style="width:${otherSharePct}%"></span>
              </div>
              <small class="sl-dyn-kpi-sub">${cohesion.groupCounts.core} Kern · ${cohesion.groupCounts.secondary} Sekundär · ${cohesion.groupCounts.other} Sonstige</small>
            </div>

            <div class="dynamics-bento-card sl-dyn-kpi-cell">
              <span class="dynamics-metric-label sl-dyn-kpi-label">Sprachbarrieren</span>
              <strong class="dynamics-metric-value sl-dyn-kpi-num ${cohesion.languageBarriersCount > 0 ? 'is-warn' : 'is-calm'}">${cohesion.languageBarriersCount}</strong>
              <small class="sl-dyn-kpi-sub">${cohesion.activeMentoringPods} Mentoring-Pods aktiv · ${moraleOverview.unhappyPlayers.length} Problemfälle</small>
            </div>
          </div>
        </div>
      </section>

      <section class="panel dynamics-hierarchy-section sl-dyn-section" data-testid="social-hierarchy-board">
        <div class="sl-dyn-shell">
          <div class="panel-header dynamics-section-head sl-dyn-sec-head">
            <div class="sl-dyn-sec-title">
              <h2>Soziale Hierarchie</h2>
              <span class="sl-dyn-sec-sub">Bindung, Rollenverständnis und Sprachintegration nach Gruppen</span>
            </div>
            <div class="sl-dyn-filter-bar" role="toolbar" aria-label="Hierarchie-Gruppen filtern">
              ${tierFilterTabs.map((tab) => {
                const isActive = activeDynamicsTierFilter === tab.key;
                return `<button type="button" class="sl-dyn-filter-pill${isActive ? ' is-active' : ''}" data-dyn-tier-filter="${tab.key}" aria-pressed="${isActive ? 'true' : 'false'}"><span>${escapeHtml(tab.label)}</span><span class="sl-dyn-count-chip">${tab.count}</span></button>`;
              }).join('')}
            </div>
          </div>

          <div class="dynamics-hierarchy-grid sl-dyn-tier-grid${activeDynamicsTierFilter !== 'all' ? ' is-single-tier' : ''}">
            ${(['core', 'secondary', 'other']).map((tierKey) => {
              const isHidden = activeDynamicsTierFilter !== 'all' && activeDynamicsTierFilter !== tierKey;
              return `
                <div class="dynamics-tier-col sl-dyn-tier-col is-${tierKey}" data-social-tier="${tierKey}"${isHidden ? ' hidden' : ''}>
                  <header class="dynamics-tier-head sl-dyn-tier-head">
                    <div class="dynamics-tier-title sl-dyn-tier-title">
                      <h3>${escapeHtml(SOCIAL_GROUP_LABELS[tierKey])}</h3>
                      <small>${tierMeta[tierKey].subtitle}</small>
                    </div>
                    <span class="dynamics-tier-count sl-dyn-count-chip is-${tierKey}">${tiered[tierKey].length}</span>
                  </header>
                  <div class="dynamics-tier-list sl-dyn-tier-list">
                    ${tiered[tierKey].length
                      ? tiered[tierKey].map(({ player, social, morale, dynamics, injury }) => renderSocialPlayerCard(player, social, morale, dynamics, injury, teamId, isEditable)).join('')
                      : '<p class="dynamics-empty-hint sl-dyn-empty-inline">Keine Spieler in dieser Gruppe.</p>'}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </section>

      ${renderMentoringSection(teamId, rosterMap, socialGroup, isEditable)}
      ${renderCrisisRadarSection(teamId, moraleOverview, isEditable, syncedLeague)}
    </div>
  `;
}
