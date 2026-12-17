// PES Master League-style Headline Story Carousel for Dashboard & NewsHub.
// Combines themed real-world football photography, Club Crests, real Cutout Player Faces,
// and React Bits BlurText + 3D Tilt/Spotlight interactions. Zero emojis, Node-safe.

import { buildNewsFeed } from './news-core.mjs';
import { renderClubCrest } from './club-crests.mjs';
import { renderPlayerPortrait } from './player-faces.mjs';
import { renderBlurText } from './react-bits-fx.mjs';
import { resolveNewsScenarioMedia } from './news-media.mjs';

const esc = (v = '') => String(v ?? '').replace(/[&<>"']/g, (ch) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
})[ch]);

// Curated real-world Wikimedia Commons football photographs by theme (fallback: local stadium backdrop)
export const TOPIC_BACKDROPS = Object.freeze({
  transfers: 'https://upload.wikimedia.org/wikipedia/commons/3/36/FIFA-Headquarter.jpg',
  matchday: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a7/Camp_Nou_panoramic.jpg/1280px-Camp_Nou_panoramic.jpg',
  trophy: 'https://upload.wikimedia.org/wikipedia/commons/thumb/0/0c/Allianz_Arena_night.jpg/1280px-Allianz_Arena_night.jpg',
  hatercentral: 'https://upload.wikimedia.org/wikipedia/commons/thumb/1/11/Signal_Iduna_Park_S%C3%BCdtrib%C3%BCne.jpg/1280px-Signal_Iduna_Park_S%C3%BCdtrib%C3%BCne.jpg',
  fans: 'https://upload.wikimedia.org/wikipedia/commons/thumb/1/11/Signal_Iduna_Park_S%C3%BCdtrib%C3%BCne.jpg/1280px-Signal_Iduna_Park_S%C3%BCdtrib%C3%BCne.jpg',
  scouting: 'https://upload.wikimedia.org/wikipedia/commons/thumb/b/b5/Santiago_Bernabeu_Stadium_-_panoramio.jpg/1280px-Santiago_Bernabeu_Stadium_-_panoramio.jpg',
  'my-club': 'https://upload.wikimedia.org/wikipedia/commons/thumb/b/b5/Santiago_Bernabeu_Stadium_-_panoramio.jpg/1280px-Santiago_Bernabeu_Stadium_-_panoramio.jpg',
  default: '/assets/super-league-stadium.jpg',
});

function resolveTopicBackdrop(postOrCategory = '', type = '') {
  if (postOrCategory && typeof postOrCategory === 'object') {
    const media = resolveNewsScenarioMedia(postOrCategory);
    if (media?.url) return media.url;
  }
  const category = typeof postOrCategory === 'string' ? postOrCategory : '';
  if (type === 'trophy' || type === 'champion') return TOPIC_BACKDROPS.trophy;
  if (category && TOPIC_BACKDROPS[category]) return TOPIC_BACKDROPS[category];
  if (type && /transfer|offer|bid|deal|hijack|free-agent/i.test(type)) return TOPIC_BACKDROPS.transfers;
  if (type && /match|result|defeat|goal|fixture/i.test(type)) return TOPIC_BACKDROPS.matchday;
  return TOPIC_BACKDROPS.default;
}

function findPlayerForPost(post, players = [], teamRoster = []) {
  if (!Array.isArray(players) || !players.length) return teamRoster[0] || null;
  if (post?.playerId) {
    const byId = players.find((p) => p && p.id === post.playerId);
    if (byId) return byId;
  }
  const haystack = `${post?.playerName || ''} ${post?.text || ''}`.toLowerCase();
  if (haystack.trim()) {
    for (const pool of [teamRoster, players]) {
      for (const p of pool) {
        if (!p?.name || p.name.length < 4) continue;
        const full = p.name.toLowerCase();
        const last = full.split(/\s+/).slice(-1)[0];
        if (haystack.includes(full) || (last && last.length >= 5 && haystack.includes(last))) {
          return p;
        }
      }
    }
  }
  return teamRoster[0] || players[0] || null;
}

function findTeamForPost(league, post, fallbackTeam = null) {
  const teams = Array.isArray(league?.teams) ? league.teams : [];
  const ids = [post?.buyerTeamId, post?.teamId, post?.homeTeamId, post?.sellerTeamId, post?.awayTeamId].filter(Boolean);
  for (const id of ids) {
    const t = teams.find((entry) => entry && entry.id === id);
    if (t) return t;
  }
  const textLower = `${post?.authorName || ''} ${post?.text || ''}`.toLowerCase();
  for (const t of teams) {
    if (t?.name && textLower.includes(t.name.toLowerCase())) return t;
  }
  return fallbackTeam || teams[0] || null;
}

function deriveHeadlineTitle(post, player, club) {
  const badge = String(post?.badge || '').trim();
  const type = String(post?.type || '');
  if (type === 'transfer-completed' && player && club) {
    return `${player.name} wechselt zu ${club.name}`;
  }
  if (type === 'offer-countered' && player) {
    return `Transfer-Poker um ${player.name}?`;
  }
  if (type === 'offer-rejected' && player) {
    return `Absage im Werben um ${player.name}`;
  }
  if (type === 'defeat-slander' && club) {
    return `Druck auf ${club.name} wächst`;
  }
  const raw = String(post?.text || '').replace(/#[A-Za-z0-9ÄÖÜäöüß_-]+/g, '').trim();
  const firstSentence = raw.split(/[.!?]/)[0]?.trim() || '';
  if (firstSentence.length >= 12 && firstSentence.length <= 72) return firstSentence;
  if (firstSentence.length > 72) return `${firstSentence.slice(0, 69)}…`;
  if (player && club) return `${player.name} im Fokus bei ${club.name}`;
  return badge || 'Super League Schlagzeile';
}

function resolveActionForStory(post, player) {
  const cat = String(post?.category || '');
  if (cat === 'transfers') {
    return { label: 'Zum TransferHub', attr: 'data-view="transfers"' };
  }
  if (cat === 'matchday') {
    return { label: 'Zum Spieltag', attr: 'data-view="calendar"' };
  }
  if (player?.id) {
    return { label: 'Spielerprofil', attr: `data-action="open-pes-player" data-player-id="${esc(player.id)}"` };
  }
  return { label: 'Alle News', attr: 'data-view="news"' };
}

/**
 * Builds up to 5 PES Master League visual headline stories from the live league feed,
 * always enriched with club crest, cutout player face, and themed football photo.
 */
export function buildPesHeadlineStories(league, players = [], activeManagerTeamId = '') {
  if (!league) return [];
  const teams = Array.isArray(league.teams) ? league.teams : [];
  const managerTeam = teams.find((t) => t.id === activeManagerTeamId) || teams[0] || null;
  const rosterIds = new Set(
    (league.draft?.picks || [])
      .filter((p) => p && p.teamId === managerTeam?.id)
      .map((p) => p.playerId),
  );
  const myRoster = (Array.isArray(players) ? players : [])
    .filter((p) => p && rosterIds.has(p.id))
    .sort((a, b) => (Number(b.rating) || 0) - (Number(a.rating) || 0));

  const feed = buildNewsFeed(league);
  const stories = [];

  for (const post of feed.slice(0, 5)) {
    const club = findTeamForPost(league, post, managerTeam);
    const player = findPlayerForPost(post, players, myRoster);
    const headline = deriveHeadlineTitle(post, player, club);
    const summary = String(post.text || '').replace(/#[A-Za-z0-9ÄÖÜäöüß_-]+/g, '').trim();
    const action = resolveActionForStory(post, player);
    stories.push({
      id: post.id || `story-${stories.length}`,
      kicker: String(post.badge || post.category || 'LIGA-NEWS').toUpperCase(),
      category: post.category || 'all',
      headline,
      summary: summary.length > 165 ? `${summary.slice(0, 162)}…` : summary,
      authorName: post.authorName || 'Super League Insider',
      backdropUrl: resolveTopicBackdrop(post),
      club,
      player,
      action,
    });
  }

  // Guarantee at least 2 rich Master League stories even on Day 1 before matches/deals occur
  if (stories.length < 2 && managerTeam) {
    const star = myRoster[0] || (Array.isArray(players) ? players[0] : null);
    if (star && !stories.some((s) => s.id === 'ml-star-focus')) {
      stories.push({
        id: 'ml-star-focus',
        kicker: 'SCHLÜSSELSPIELER',
        category: 'my-club',
        headline: `${star.name} führt ${managerTeam.name} an`,
        summary: `Mit Gesamtstärke ${star.rating || 84} ist ${star.name} das sportliche Aushängeschild für die Saison ${league.season || '2026/27'} in der Super League.`,
        authorName: 'Super League Redaktion',
        backdropUrl: TOPIC_BACKDROPS.matchday,
        club: managerTeam,
        player: star,
        action: { label: 'Hexagon öffnen', attr: `data-action="open-pes-player" data-player-id="${esc(star.id)}"` },
      });
    }
    const secondStar = myRoster[1] || (Array.isArray(players) ? players[1] : star);
    if (stories.length < 2) {
      stories.push({
        id: 'ml-market-watch',
        kicker: 'TRANSFERMARKT',
        category: 'transfers',
        headline: `${managerTeam.name} sondiert den Markt`,
        summary: `Scouts beobachten Top-Ziele in Europa. Budget und Gehaltsrahmen sind bereit für den nächsten großen Transfercoup.`,
        authorName: 'TransferDesk',
        backdropUrl: TOPIC_BACKDROPS.transfers,
        club: managerTeam,
        player: secondStar || null,
        action: { label: 'Zum TransferHub', attr: 'data-view="transfers"' },
      });
    }
  }

  return stories.slice(0, 5);
}

/**
 * Renders the PES Master League-style visual Headline Carousel Card.
 */
export function renderPesHeadlineCarousel({
  league,
  players = [],
  activeManagerTeamId = '',
  activeIndex = 0,
  surface = 'dashboard',
} = {}) {
  const stories = buildPesHeadlineStories(league, players, activeManagerTeamId);
  if (!stories.length) return '';

  const safeIdx = ((Number(activeIndex) || 0) % stories.length + stories.length) % stories.length;
  const story = stories[safeIdx];
  const crestHtml = story.club
    ? renderClubCrest(story.club, { league, size: surface === 'news' ? 92 : 84 })
    : '';
  const faceHtml = story.player
    ? renderPlayerPortrait(story.player, {
      className: 'pes-hl-player-face',
      size: surface === 'news' ? 230 : 210,
      alt: story.player.name || 'Spieler',
    })
    : '';

  const dotsHtml = stories.map((s, idx) => `
    <button
      type="button"
      class="pes-hl-dot ${idx === safeIdx ? 'is-active' : ''}"
      data-action="pes-headline-goto"
      data-headline-index="${idx}"
      aria-label="Schlagzeile ${idx + 1}: ${esc(s.headline)}"
      aria-current="${idx === safeIdx ? 'true' : 'false'}"
    ></button>
  `).join('');

  return `
    <section
      class="pes-hl-card is-${esc(surface)}"
      data-pes-headline-carousel="${esc(surface)}"
      data-headline-count="${stories.length}"
      data-headline-active="${safeIdx}"
      data-rb-spotlight
      data-testid="pes-headline-carousel"
      aria-label="Master League Schlagzeilen"
    >
      <div class="pes-hl-stage">
        <img
          class="pes-hl-backdrop"
          src="${esc(story.backdropUrl)}"
          alt=""
          referrerpolicy="no-referrer"
          onerror="this.onerror=null;this.src='/assets/super-league-stadium.jpg';"
        >
        <div class="pes-hl-vignette" aria-hidden="true"></div>

        <div class="pes-hl-top-bar">
          <span class="pes-hl-kicker">${esc(story.kicker)}</span>
          <div class="pes-hl-controls">
            <span class="pes-hl-counter">${safeIdx + 1} / ${stories.length}</span>
            <button type="button" class="pes-hl-nav-btn" data-action="pes-headline-prev" aria-label="Vorherige Schlagzeile">&lt;</button>
            <button type="button" class="pes-hl-nav-btn" data-action="pes-headline-next" aria-label="Nächste Schlagzeile">&gt;</button>
          </div>
        </div>

        <div class="pes-hl-visuals">
          ${crestHtml ? `<div class="pes-hl-crest-wrap">${crestHtml}</div>` : ''}
          ${faceHtml ? `<div class="pes-hl-face-wrap">${faceHtml}</div>` : ''}
        </div>

        <div class="pes-hl-overlay">
          <div class="pes-hl-copy">
            <h3 class="pes-hl-title">${renderBlurText(story.headline)}</h3>
            <p class="pes-hl-summary">${esc(story.summary)}</p>
          </div>
          <div class="pes-hl-footer">
            <div class="pes-hl-dots" role="tablist" aria-label="Schlagzeilen-Auswahl">
              ${dotsHtml}
            </div>
            <div class="pes-hl-actions">
              <span class="pes-hl-source">${esc(story.authorName)}</span>
              <button type="button" class="pes-hl-cta" ${story.action.attr}>${esc(story.action.label)}</button>
            </div>
          </div>
        </div>
      </div>
    </section>
  `;
}
