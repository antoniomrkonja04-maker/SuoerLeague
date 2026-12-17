import { buildNewsFeed, buildNewsSidebarData, filterNewsPosts } from './news-core.mjs';
import { icon } from './icons.mjs';
import { renderClubCrest } from './club-crests.mjs';
import { renderPesHeadlineCarousel } from './pes-headline-carousel.mjs';
import { resolveNewsScenarioMedia } from './news-media.mjs';

function renderNewsPostMedia(post) {
  const media = resolveNewsScenarioMedia(post);
  if (!media?.url) return '';
  return `
    <figure class="news-post-media" data-media-key="${escapeHtml(media.key)}">
      <img
        src="${escapeHtml(media.url)}"
        alt="${escapeHtml(media.caption || 'Super League')}"
        loading="lazy"
        referrerpolicy="no-referrer"
        onerror="this.onerror=null;this.src='/assets/super-league-stadium.jpg';"
      >
      <figcaption class="news-post-media-cap">${escapeHtml(media.caption || 'Super League')}</figcaption>
    </figure>
  `;
}

const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

const CATEGORIES = [
  { id: 'all', label: 'Alle', iconName: 'news', sub: 'Kompletter Liga-Feed' },
  { id: 'hatercentral', label: 'Hater Central', iconName: 'flame', sub: 'Trolls, Slander & Memes' },
  { id: 'transfers', label: 'Transfers', iconName: 'transfers', sub: 'Deals, Angebote & Hijacks' },
  { id: 'matchday', label: 'Spieltag', iconName: 'matches', sub: 'Ergebnisse & Topspiele' },
  { id: 'my-club', label: 'Mein Verein', iconName: 'clubs', sub: 'Vereins-Chronik' },
  { id: 'fans', label: 'Fans', iconName: 'message', sub: 'Kurve & Statements' },
];

function formatPostText(rawText) {
  const escaped = escapeHtml(rawText);
  return escaped.replace(/(#[A-Za-z0-9ÄÖÜäöüß_-]+)/g, '<span class="news-hashtag">$1</span>');
}

function formatTime(isoString) {
  if (!isoString) return 'Gerade eben';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return escapeHtml(String(isoString).slice(0, 10));
  return date.toLocaleString('de-AT', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
}

function deterministicCommentLikes(postId, comment, idx = 0) {
  if (comment && Number.isFinite(Number(comment.likes))) {
    return Math.max(0, Math.round(Number(comment.likes)));
  }
  const seed = `${postId || ''}|${comment?.id || ''}|${comment?.authorName || ''}|${comment?.text || ''}|${idx}`;
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return 12 + ((hash >>> 0) % 298);
}

function findTeamForPost(league, post) {
  const teams = league?.teams ?? [];
  if (!teams.length || !post) return null;
  const candidateIds = [post.teamId, post.buyerTeamId, post.homeTeamId, post.sellerTeamId].filter(Boolean);
  for (const id of candidateIds) {
    const match = teams.find((t) => t.id === id);
    if (match) return match;
  }
  const authorLower = String(post.authorName || '').toLowerCase();
  if (authorLower) {
    const byName = teams.find((t) => t.name && authorLower.includes(String(t.name).toLowerCase()));
    if (byName) return byName;
  }
  return null;
}

function renderNewsAvatar(league, post, size = 36) {
  const team = findTeamForPost(league, post);
  if (team) {
    return `<div class="news-post-avatar is-crest" aria-hidden="true">${renderClubCrest(team, { league, size })}</div>`;
  }
  const safeAvatar = String(post?.authorAvatar || post?.authorName || 'SL')
    .replace(/[^A-Za-zÄÖÜäöüß0-9]/g, '')
    .slice(0, 2)
    .toUpperCase() || 'SL';
  return `<div class="news-post-avatar" aria-hidden="true">${escapeHtml(safeAvatar)}</div>`;
}

export function renderPhoneNewsView({
  league,
  activeCategory = 'all',
  activeManagerTeamId = '',
  expandedCommentsPostId = '',
  activeSubTab = 'feed',
} = {}) {
  const allPosts = buildNewsFeed(league);
  const filteredPosts = filterNewsPosts(allPosts, activeCategory, activeManagerTeamId);
  const { leader, topThree, rumors, bigMatches, trends } = buildNewsSidebarData(league);
  const managerTeam = league?.teams?.find((t) => t.id === activeManagerTeamId);

  const topSegmented = `
    <div class="ios-segmented" role="tablist" aria-label="NewsHub Bereiche">
      <button type="button" class="ios-seg-btn ${activeSubTab === 'feed' ? 'is-active' : ''}" data-action="set-phone-news-tab" data-tab="feed">Timeline (${filteredPosts.length})</button>
      <button type="button" class="ios-seg-btn ${activeSubTab === 'trends' ? 'is-active' : ''}" data-action="set-phone-news-tab" data-tab="trends">Liga-Puls &amp; Gerüchte</button>
    </div>
  `;

  if (activeSubTab === 'trends') {
    return `
      <div class="ios-app-container">
        ${topSegmented}
        <div class="ios-card">
          <div class="ios-card-head">
            <strong>Tabellenführer</strong>
            <small>Top 3 der Liga</small>
          </div>
          ${leader ? `
            <div class="ios-list-group">
              ${topThree.map((row) => `
                <div class="ios-list-row">
                  <div class="ios-list-main">
                    <strong>#${row.rank} ${escapeHtml(row.teamName)}</strong>
                    <small>${row.played} Spiele · TD ${row.goalDifference >= 0 ? `+${row.goalDifference}` : row.goalDifference}</small>
                  </div>
                  <b class="ios-fixture-score">${row.points} Pkt</b>
                </div>
              `).join('')}
            </div>
          ` : '<div class="ios-empty-note">Noch keine Tabelle verfügbar.</div>'}
        </div>

        <div class="ios-card">
          <div class="ios-card-head">
            <strong>Transfergerüchte</strong>
            <small>Markt-Insider</small>
          </div>
          <div class="ios-list-group">
            ${rumors.map((item) => `
              <div class="ios-list-row">
                <div class="ios-list-main">
                  <strong>${escapeHtml(item.title)}</strong>
                  <small>${escapeHtml(item.sub)}</small>
                </div>
              </div>
            `).join('')}
          </div>
        </div>

        <div class="ios-card">
          <div class="ios-card-head">
            <strong>Trending &amp; Topspiele</strong>
            <small>Liga-Puls</small>
          </div>
          <div class="ios-list-group">
            ${trends.map((item) => `
              <div class="ios-list-row">
                <div class="ios-list-main">
                  <strong>${escapeHtml(item.tag)}</strong>
                  <small>${escapeHtml(item.meta)}</small>
                </div>
              </div>
            `).join('')}
            ${bigMatches.slice(0, 3).map((entry) => `
              <div class="ios-list-row">
                <div class="ios-list-main">
                  <strong>${escapeHtml(entry.home?.name || entry.fixture.homeId)} vs ${escapeHtml(entry.away?.name || entry.fixture.awayId)}</strong>
                  <small>ST ${entry.fixture.round} · ${escapeHtml(entry.fixture.date)}</small>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    `;
  }

  const channelTabs = CATEGORIES.map((cat) => {
    const isActive = cat.id === activeCategory;
    return `<button type="button" class="ios-filter-tab ${isActive ? 'is-active' : ''}" data-action="select-news-category" data-category="${cat.id}" aria-pressed="${isActive}">
      ${escapeHtml(cat.label)}
    </button>`;
  }).join('');

  const postsHtml = filteredPosts.map((post) => {
    const liked = (post.likes ?? []).includes(activeManagerTeamId);
    const reposted = (post.reposts ?? []).includes(activeManagerTeamId);
    const commentList = post.comments ?? [];
    const commentsOpen = expandedCommentsPostId === post.id;
    const commentsMarkup = commentsOpen ? `<div class="ios-comments-box">
      ${commentList.length ? `<div class="ios-comment-list">${commentList.map((c, idx) => `
        <div class="ios-comment-item">
          <div class="ios-comment-head">
            <strong>${escapeHtml(c.authorName)}</strong>
            ${c.verified ? '<span class="news-comment-verified">PRO</span>' : ''}
            <small>${escapeHtml(c.authorHandle || `@${String(c.authorName).toLowerCase().replace(/[^a-z0-9]/g, '_')}`)} · ${formatTime(c.createdAt)}</small>
          </div>
          <p class="ios-comment-text">${escapeHtml(c.text)}</p>
          <div class="ios-comment-foot"><span class="news-comment-likes">${icon('heart', { size: 12, className: 'news-comment-heart-icon' })} ${deterministicCommentLikes(post.id, c, idx)} Likes</span></div>
        </div>`).join('')}</div>` : '<p class="ios-empty-note">Noch keine Antworten.</p>'}
      <div class="ios-comment-more-wrap">
        <button type="button" class="ios-sub-btn" data-action="load-more-troll-comments" data-post-id="${escapeHtml(post.id)}">
          ${icon('refresh', { size: 12 })} <span>Mehr X-Kommentare laden</span>
        </button>
      </div>
      <form class="ios-comment-form" data-news-comment-form data-post-id="${escapeHtml(post.id)}">
        <input type="text" name="commentText" maxlength="240" placeholder="Antwort schreiben…" aria-label="Kommentar zu Beitrag von ${escapeHtml(post.authorName)}" required>
        <button type="submit" class="ios-pill-btn">Senden</button>
      </form>
    </div>` : '';

    const safeAvatar = String(post.authorAvatar || post.authorName || 'FC')
      .replace(/[^A-Za-zÄÖÜäöüß0-9]/g, '')
      .slice(0, 2)
      .toUpperCase() || 'FC';

    return `
      <article class="ios-post-card" data-post-id="${escapeHtml(post.id)}" data-post-type="${escapeHtml(post.type)}">
        <div class="ios-post-top">
          <div class="ios-avatar">${escapeHtml(safeAvatar)}</div>
          <div class="ios-post-meta">
            <strong>${escapeHtml(post.authorName)}</strong>
            <span>${escapeHtml(post.authorHandle)} · <time>${formatTime(post.createdAt)}</time></span>
          </div>
        </div>
        <p class="ios-post-body">${formatPostText(post.text)}</p>
        ${renderNewsPostMedia(post)}
        <div class="ios-post-actions">
          <button type="button" class="ios-post-action ${commentsOpen ? 'is-active' : ''}" data-action="toggle-news-comments" data-post-id="${escapeHtml(post.id)}">
            Antworten · ${commentList.length}
          </button>
          <button type="button" class="ios-post-action ${reposted ? 'is-reposted' : ''}" data-action="repost-news" data-post-id="${escapeHtml(post.id)}">
            Repost · ${(post.reposts ?? []).length}
          </button>
          <button type="button" class="ios-post-action ${liked ? 'is-liked' : ''}" data-action="like-news" data-post-id="${escapeHtml(post.id)}">
            Gefällt mir · ${(post.likes ?? []).length}
          </button>
        </div>
        ${commentsMarkup}
      </article>
    `;
  }).join('');

  return `
    <div class="ios-app-container">
      ${topSegmented}
      <div class="ios-filter-bar" role="navigation" aria-label="News Kanäle">${channelTabs}</div>

      <form id="news-composer-form" class="ios-card ios-composer-card">
        <textarea id="news-post-input" name="postText" rows="2" maxlength="280" placeholder="Statement abgeben oder Transfer kommentieren… (#SuperLeague)" aria-label="Neuen Beitrag im NewsHub verfassen" required></textarea>
        <div class="ios-composer-foot">
          <select id="news-post-category" name="category" aria-label="Beitragskanal">
            <option value="fans" ${activeCategory === 'fans' ? 'selected' : ''}>Fanbereich</option>
            <option value="transfers" ${activeCategory === 'transfers' ? 'selected' : ''}>Transfernews</option>
            <option value="matchday" ${activeCategory === 'matchday' ? 'selected' : ''}>Spieltag</option>
          </select>
          <button type="submit" class="ios-primary-btn">${managerTeam ? `Als ${escapeHtml(managerTeam.name)} posten` : 'Beitrag posten'}</button>
        </div>
      </form>

      <div class="ios-feed-stack">
        ${postsHtml || '<div class="ios-card"><div class="ios-empty-note">Noch keine Beiträge in diesem Kanal.</div></div>'}
      </div>
    </div>
  `;
}

function renderDesktopNewsPost(league, post, { activeManagerTeamId, expandedCommentsPostId, isLead = false }) {
  const liked = (post.likes ?? []).includes(activeManagerTeamId);
  const reposted = (post.reposts ?? []).includes(activeManagerTeamId);
  const commentList = post.comments ?? [];
  const commentsOpen = expandedCommentsPostId === post.id;

  const commentsMarkup = commentsOpen ? `<div class="news-comments-box">
    ${commentList.length ? `<div class="news-comment-list">${commentList.map((c, idx) => `
      <div class="news-comment-item">
        <div class="news-comment-head">
          <strong>${escapeHtml(c.authorName)}</strong>
          ${c.verified ? '<span class="news-comment-verified">PRO</span>' : ''}
          <span class="news-comment-handle">${escapeHtml(c.authorHandle || `@${String(c.authorName).toLowerCase().replace(/[^a-z0-9]/g, '_')}`)}</span>
          <span class="news-comment-dot">·</span>
          <time>${formatTime(c.createdAt)}</time>
        </div>
        <p class="news-comment-text">${escapeHtml(c.text)}</p>
        <div class="news-comment-foot">
          <span class="news-comment-likes">${icon('heart', { size: 12, className: 'news-comment-heart-icon' })} ${deterministicCommentLikes(post.id, c, idx)} Likes</span>
        </div>
      </div>`).join('')}</div>` : '<p class="draft-sub">Noch keine Antworten. Schreibe den ersten Kommentar.</p>'}
    <div class="news-comment-actions-bar">
      <button type="button" class="button light small news-load-more-btn" data-action="load-more-troll-comments" data-post-id="${escapeHtml(post.id)}">
        ${icon('refresh', { size: 12 })} <span>Mehr X-Kommentare laden</span>
      </button>
    </div>
    <form class="news-comment-form" data-news-comment-form data-post-id="${escapeHtml(post.id)}">
      <input type="text" name="commentText" maxlength="240" placeholder="Antwort posten… (oder X-Troll rauslassen)" aria-label="Kommentar zu Beitrag von ${escapeHtml(post.authorName)}" required>
      <button type="submit" class="button light small">${icon('send', { size: 13 })} <span>Antworten</span></button>
    </form>
  </div>` : '';

  return `<article class="hub-nh-post news-post-card ${isLead ? 'is-lead-story' : ''} ${post.type === 'transfer-hijacked' ? 'is-hijack-post' : ''}" data-post-id="${escapeHtml(post.id)}" data-post-type="${escapeHtml(post.type)}">
    ${renderNewsAvatar(league, post, isLead ? 40 : 34)}
    <div class="hub-nh-post-body news-post-body">
      <header class="hub-nh-post-header news-post-header">
        <div class="hub-nh-post-author news-post-author">
          <strong>${escapeHtml(post.authorName)}</strong>
          ${post.verified ? '<span class="news-verified" title="Verifizierter Liga-Account">PRO</span>' : ''}
          <span class="news-handle">${escapeHtml(post.authorHandle)}</span>
          <span class="news-dot" aria-hidden="true">·</span>
          <time>${formatTime(post.createdAt)}</time>
        </div>
        <span class="hub-nh-badge news-type-badge is-${escapeHtml(post.category)}">${escapeHtml(isLead ? `TOP · ${post.badge || 'NEWS'}` : (post.badge || 'NEWS'))}</span>
      </header>
      <p class="hub-nh-post-text news-post-text ${isLead ? 'is-lead-text' : ''}">${formatPostText(post.text)}</p>
      ${renderNewsPostMedia(post)}
      <footer class="hub-nh-post-actions news-post-actions" aria-label="Beitragsaktionen">
        <button type="button" class="hub-nh-action-btn news-action-btn ${commentsOpen ? 'is-active' : ''}" data-action="toggle-news-comments" data-post-id="${escapeHtml(post.id)}" aria-label="Kommentare (${commentList.length})">
          ${icon('message', { size: 14 })} <span aria-hidden="true">Kommentare</span> <b class="hub-nh-count">${commentList.length}</b>
        </button>
        <button type="button" class="hub-nh-action-btn news-action-btn ${reposted ? 'is-reposted' : ''}" data-action="repost-news" data-post-id="${escapeHtml(post.id)}" aria-label="Repost (${(post.reposts ?? []).length})">
          ${icon('repost', { size: 14 })} <span aria-hidden="true">Repost</span> <b class="hub-nh-count">${(post.reposts ?? []).length}</b>
        </button>
        <button type="button" class="hub-nh-action-btn news-action-btn ${liked ? 'is-liked' : ''}" data-action="like-news" data-post-id="${escapeHtml(post.id)}" aria-label="Gefällt mir (${(post.likes ?? []).length})">
          ${icon('heart', { size: 14 })} <span aria-hidden="true">Gefällt mir</span> <b class="hub-nh-count">${(post.likes ?? []).length}</b>
        </button>
      </footer>
      ${commentsMarkup}
    </div>
  </article>`;
}

export function renderNewsView({
  league,
  activeCategory = 'all',
  activeManagerTeamId = '',
  expandedCommentsPostId = '',
  players = [],
  headlineIndex = 0,
} = {}) {
  const allPosts = buildNewsFeed(league);
  const filteredPosts = filterNewsPosts(allPosts, activeCategory, activeManagerTeamId);
  const { leader, topThree, rumors, bigMatches, trends } = buildNewsSidebarData(league);
  const managerTeam = league?.teams?.find((t) => t.id === activeManagerTeamId);
  const teamsById = new Map((league?.teams ?? []).map((t) => [t.id, t]));
  const openHijacksCount = (league?.pendingDeals ?? []).filter((d) => d.status === 'open').length;
  const breakingHeadline = allPosts[0]?.text
    ? String(allPosts[0].text).slice(0, 136) + (String(allPosts[0].text).length > 136 ? '…' : '')
    : 'Saisonstart in der Super League — Transfers, Spieltage und Liga-News laufen live ein.';

  const filterTabs = CATEGORIES.map((cat) => {
    const count = filterNewsPosts(allPosts, cat.id, activeManagerTeamId).length;
    const isActive = cat.id === activeCategory;
    return `<button type="button" class="hub-nh-tab news-nav-btn ${isActive ? 'is-active' : ''}" data-action="select-news-category" data-category="${cat.id}" aria-pressed="${isActive}" title="${escapeHtml(cat.sub)}">
      <span class="hub-nh-tab-icon" aria-hidden="true">${icon(cat.iconName, { size: 14 })}</span>
      <span class="hub-nh-tab-label">${escapeHtml(cat.label)}</span>
      <span class="hub-nh-tab-count news-nav-count">${count}</span>
    </button>`;
  }).join('');

  const leadPost = filteredPosts[0] || null;
  const restPosts = filteredPosts.slice(1);
  const postsHtml = filteredPosts.length
    ? `${leadPost ? renderDesktopNewsPost(league, leadPost, { activeManagerTeamId, expandedCommentsPostId, isLead: true }) : ''}${restPosts.map((post) => renderDesktopNewsPost(league, post, { activeManagerTeamId, expandedCommentsPostId, isLead: false })).join('')}`
    : '<div class="hub-nh-empty empty-state"><strong>Noch keine Beiträge in diesem Kanal.</strong><p>Simuliere Spieltage, führe Transferverhandlungen oder veröffentliche das erste Statement.</p></div>';

  return `<section class="calendar-page newshub-page nh-editorial-page hub-nh-page" aria-label="NewsHub">
    <div class="hub-nh-header-shell">
      <div class="hub-nh-breaking nh-breaking-strip" role="status" aria-label="Breaking Ticker">
        <span class="hub-nh-breaking-tag nh-breaking-badge">TICKER</span>
        <p class="hub-nh-breaking-text nh-breaking-text">${escapeHtml(breakingHeadline)}</p>
        <button type="button" class="hub-nh-breaking-cta nh-breaking-cta" data-view="transfers">
          Hijack-Radar <span class="hub-nh-cta-count">${openHijacksCount}</span>
        </button>
      </div>

      <header class="hub-nh-masthead nh-masthead">
        <div class="hub-nh-title-group">
          <h1>NewsHub</h1>
          <span class="hub-nh-context-pill">${escapeHtml(league?.season || '2026/27')} · ${allPosts.length} Meldungen</span>
        </div>
        <div class="hub-nh-metrics nh-masthead-meta">
          <div class="hub-nh-metric">
            <span>Spitzenreiter</span>
            <strong>${escapeHtml(leader?.teamName || 'Offen')}${leader ? ` (${leader.points} Pkt)` : ''}</strong>
          </div>
          <span class="hub-nh-metric-sep" aria-hidden="true"></span>
          <div class="hub-nh-metric">
            <span>Offene Deals</span>
            <strong>${openHijacksCount}</strong>
          </div>
          <span class="hub-nh-metric-sep" aria-hidden="true"></span>
          <div class="hub-nh-metric">
            <span>Transfers</span>
            <strong>${(league?.transfers ?? []).length}</strong>
          </div>
        </div>
      </header>

      <nav class="hub-nh-filter-bar" aria-label="NewsHub Filter">
        ${filterTabs}
      </nav>
    </div>

    ${renderPesHeadlineCarousel({
      league,
      players,
      activeManagerTeamId,
      activeIndex: headlineIndex,
      surface: 'news',
    })}

    <div class="hub-nh-workspace newshub-grid nh-editorial-grid">
      <section class="hub-nh-main newshub-center nh-feed-column" aria-label="Zentrale Timeline">
        <form id="news-composer-form" class="hub-nh-composer news-composer nh-composer">
          <div class="hub-nh-composer-top news-composer-top">
            ${managerTeam
              ? `<div class="news-post-avatar is-crest">${renderClubCrest(managerTeam, { league, size: 34 })}</div>`
              : '<div class="news-post-avatar">SL</div>'}
            <textarea id="news-post-input" name="postText" rows="2" maxlength="280" placeholder="Statement abgeben, Transfer-Hijack kommentieren oder im Fanbereich posten… (#SuperLeague)" aria-label="Neuen Beitrag im NewsHub verfassen" required></textarea>
          </div>
          <div class="hub-nh-composer-bar news-composer-bar">
            <div class="hub-nh-composer-channel news-composer-channel">
              <label for="news-post-category" class="draft-sub">Kanal</label>
              <select id="news-post-category" name="category" aria-label="Beitragskanal">
                <option value="fans" ${activeCategory === 'fans' ? 'selected' : ''}>Fanbereich</option>
                <option value="transfers" ${activeCategory === 'transfers' ? 'selected' : ''}>Transfernews</option>
                <option value="matchday" ${activeCategory === 'matchday' ? 'selected' : ''}>Spieltag</option>
              </select>
            </div>
            <button type="submit" class="button primary small">Beitrag veröffentlichen</button>
          </div>
        </form>

        <div class="hub-nh-timeline news-timeline nh-timeline">
          ${postsHtml}
        </div>
      </section>

      <aside class="hub-nh-rail newshub-right nh-radar-rail" aria-label="Trends und Liga-Widgets">
        ${managerTeam ? `<section class="hub-nh-rail-section hub-nh-club-strip">
          <div class="hub-nh-club-crest">${renderClubCrest(managerTeam, { league, size: 32 })}</div>
          <div class="hub-nh-club-copy">
            <small>DEIN VEREIN</small>
            <strong>${escapeHtml(managerTeam.name)}</strong>
          </div>
          <span class="hub-nh-club-budget">${Number(managerTeam.budget ?? 150).toLocaleString('de-DE')} Mio. €</span>
        </section>` : ''}

        <section class="hub-nh-rail-section news-widget">
          <div class="hub-nh-rail-head">
            <h2>Tabellenführer</h2>
            <span class="hub-nh-rail-chip">TOP 3</span>
          </div>
          ${leader ? `<div class="hub-nh-rail-list nh-mini-table">
            ${topThree.map((row) => {
              const rowTeam = teamsById.get(row.teamId) || { id: row.teamId, name: row.teamName };
              return `<div class="hub-nh-leader-row nh-mini-row ${row.rank === 1 ? 'is-first' : ''}">
                <span class="nh-mini-rank">0${row.rank}</span>
                <span class="nh-mini-crest">${renderClubCrest(rowTeam, { league, size: 20 })}</span>
                <span class="nh-mini-name">${escapeHtml(row.teamName)}</span>
                <b class="nh-mini-pts">${row.points} Pkt</b>
              </div>`;
            }).join('')}
          </div>` : '<div class="hub-nh-rail-empty">Noch keine Tabelle verfügbar.</div>'}
        </section>

        <section class="hub-nh-rail-section news-widget">
          <div class="hub-nh-rail-head">
            <h2>Aktuelle Transfergerüchte</h2>
            <span class="hub-nh-rail-chip">${rumors.length}</span>
          </div>
          <div class="hub-nh-rail-list news-widget-list nh-rumor-list">
            ${rumors.map((item) => `
              <div class="hub-nh-rumor-row news-widget-item nh-rumor-row">
                <div class="news-widget-item-copy">
                  <strong>${escapeHtml(item.title)}</strong>
                  <small>${escapeHtml(item.sub)}</small>
                </div>
                ${item.dealId ? `<div class="nh-rumor-action">
                  <button type="button" class="button light small nh-hijack-btn" data-action="hijack-transfer-deal" data-deal-id="${escapeHtml(item.dealId)}">Hijacken</button>
                </div>` : ''}
              </div>
            `).join('')}
          </div>
        </section>

        <section class="hub-nh-rail-section news-widget">
          <div class="hub-nh-rail-head">
            <h2>Trending Topics</h2>
            <span class="hub-nh-rail-chip">PULS</span>
          </div>
          <div class="hub-nh-rail-list news-widget-list">
            ${trends.map((item) => `<div class="hub-nh-trend-row news-widget-item nh-trend-row"><strong>${escapeHtml(item.tag)}</strong><small>${escapeHtml(item.meta)}</small></div>`).join('')}
          </div>
        </section>

        <section class="hub-nh-rail-section news-widget">
          <div class="hub-nh-rail-head">
            <h2>Nächste große Spiele</h2>
            <span class="hub-nh-rail-chip">SPIELPLAN</span>
          </div>
          <div class="hub-nh-rail-list news-widget-list">
            ${bigMatches.length ? bigMatches.map((entry) => `<div class="hub-nh-fixture-row news-widget-item nh-fixture-row ${entry.isHuman ? 'is-human-highlight' : ''}">
              <div class="nh-fixture-teams">
                ${entry.home ? renderClubCrest(entry.home, { league, size: 18 }) : ''}
                <strong>${escapeHtml(entry.home?.name || entry.fixture.homeId)} vs ${escapeHtml(entry.away?.name || entry.fixture.awayId)}</strong>
                ${entry.away ? renderClubCrest(entry.away, { league, size: 18 }) : ''}
              </div>
              <small>ST ${entry.fixture.round} · ${escapeHtml(entry.fixture.date)} · ${entry.isHuman ? 'Manager-Duell' : 'Top-Duell'}</small>
            </div>`).join('') : '<div class="hub-nh-rail-empty">Alle Saisonspiele abgeschlossen oder Spielplan steht nach dem Draft bereit.</div>'}
          </div>
        </section>
      </aside>
    </div>
  </section>`;
}
