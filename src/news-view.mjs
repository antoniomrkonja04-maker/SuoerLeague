import { buildNewsFeed, buildNewsSidebarData, filterNewsPosts } from './news-core.mjs';
import { icon } from './icons.mjs';
import { renderClubCrest } from './club-crests.mjs';
import { renderPesHeadlineCarousel } from './pes-headline-carousel.mjs';
import { resolveNewsScenarioMedia } from './news-media.mjs';

function renderNewsPostMedia(post, { allowDefault = false } = {}) {
  const media = resolveNewsScenarioMedia(post);
  if (!media?.url) return '';
  if (media.key === 'default' && !allowDefault) return '';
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


function renderNhxAvatar(league, post, size = 40) {
  const team = findTeamForPost(league, post);
  if (team) {
    return `<span class="nhx-avatar is-crest" aria-hidden="true">${renderClubCrest(team, { league, size })}</span>`;
  }
  const safeAvatar = String(post?.authorAvatar || post?.authorName || 'SL')
    .replace(/[^A-Za-zÄÖÜäöüß0-9]/g, '')
    .slice(0, 2)
    .toUpperCase() || 'SL';
  return `<span class="nhx-avatar" aria-hidden="true">${escapeHtml(safeAvatar)}</span>`;
}

function renderNhxComments(post, commentList) {
  return `<div class="nhx-comments">
    ${commentList.length ? `<ul class="nhx-comment-list">${commentList.map((c, idx) => `
      <li class="nhx-comment">
        <div class="nhx-comment-head">
          <strong>${escapeHtml(c.authorName)}</strong>
          ${c.verified ? '<span class="nhx-pro">PRO</span>' : ''}
          <span class="nhx-handle">${escapeHtml(c.authorHandle || `@${String(c.authorName).toLowerCase().replace(/[^a-z0-9]/g, '_')}`)}</span>
          <time>${formatTime(c.createdAt)}</time>
        </div>
        <p>${escapeHtml(c.text)}</p>
        <span class="nhx-comment-likes">${icon('heart', { size: 12 })} ${deterministicCommentLikes(post.id, c, idx)}</span>
      </li>`).join('')}</ul>` : '<p class="nhx-empty-note">Noch keine Antworten. Schreibe den ersten Kommentar.</p>'}
    <div class="nhx-comment-tools">
      <button type="button" class="nhx-ghost-btn" data-action="load-more-troll-comments" data-post-id="${escapeHtml(post.id)}">
        ${icon('refresh', { size: 12 })} <span>Mehr X-Kommentare laden</span>
      </button>
    </div>
    <form class="nhx-comment-form" data-news-comment-form data-post-id="${escapeHtml(post.id)}">
      <input type="text" name="commentText" maxlength="240" placeholder="Antwort posten..." aria-label="Kommentar zu Beitrag von ${escapeHtml(post.authorName)}" required>
      <button type="submit" class="nhx-send-btn">${icon('send', { size: 13 })} <span>Antworten</span></button>
    </form>
  </div>`;
}

function renderDesktopNewsPost(league, post, { activeManagerTeamId, expandedCommentsPostId, isLead = false }) {
  const liked = (post.likes ?? []).includes(activeManagerTeamId);
  const reposted = (post.reposts ?? []).includes(activeManagerTeamId);
  const commentList = post.comments ?? [];
  const commentsOpen = expandedCommentsPostId === post.id;
  const media = renderNewsPostMedia(post, { allowDefault: isLead });
  const badgeText = isLead ? `TOP · ${post.badge || 'NEWS'}` : (post.badge || 'NEWS');

  return `<article class="nhx-post ${isLead ? 'is-lead' : ''} ${post.type === 'transfer-hijacked' ? 'is-hijack' : ''} ${media ? 'has-media' : ''}" data-post-id="${escapeHtml(post.id)}" data-post-type="${escapeHtml(post.type)}" data-cat="${escapeHtml(post.category)}">
    ${isLead && media ? `<div class="nhx-post-hero">${media}</div>` : ''}
    <div class="nhx-post-main">
      <header class="nhx-post-head">
        ${renderNhxAvatar(league, post, isLead ? 42 : 36)}
        <div class="nhx-post-who">
          <strong>${escapeHtml(post.authorName)}${post.verified ? ' <span class="nhx-pro" title="Verifizierter Liga-Account">PRO</span>' : ''}</strong>
          <span>${escapeHtml(post.authorHandle)} · <time>${formatTime(post.createdAt)}</time></span>
        </div>
        <span class="nhx-badge is-${escapeHtml(post.category)}">${escapeHtml(badgeText)}</span>
      </header>
      <p class="nhx-post-text ${isLead ? 'is-lead' : ''}">${formatPostText(post.text)}</p>
      ${!isLead ? media : ''}
      <footer class="nhx-post-actions" aria-label="Beitragsaktionen">
        <button type="button" class="nhx-action ${commentsOpen ? 'is-active' : ''}" data-action="toggle-news-comments" data-post-id="${escapeHtml(post.id)}" aria-label="Kommentare (${commentList.length})">
          ${icon('message', { size: 14 })} <span>Kommentare</span> <b>${commentList.length}</b>
        </button>
        <button type="button" class="nhx-action ${reposted ? 'is-reposted' : ''}" data-action="repost-news" data-post-id="${escapeHtml(post.id)}" aria-label="Repost (${(post.reposts ?? []).length})">
          ${icon('repost', { size: 14 })} <span>Repost</span> <b>${(post.reposts ?? []).length}</b>
        </button>
        <button type="button" class="nhx-action ${liked ? 'is-liked' : ''}" data-action="like-news" data-post-id="${escapeHtml(post.id)}" aria-label="Gefällt mir (${(post.likes ?? []).length})">
          ${icon('heart', { size: 14 })} <span>Gefällt mir</span> <b>${(post.likes ?? []).length}</b>
        </button>
      </footer>
      ${commentsOpen ? renderNhxComments(post, commentList) : ''}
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
  const tickerRaw = allPosts[0]?.text
    ? String(allPosts[0].text).replace(/#[A-Za-z0-9ÄÖÜäöüß_-]+/g, '').trim()
    : 'Saisonstart in der Super League. Transfers, Spieltage und Liga-News laufen live ein.';
  const breakingHeadline = tickerRaw.slice(0, 180) + (tickerRaw.length > 180 ? '...' : '');

  const channelItems = CATEGORIES.map((cat) => {
    const count = filterNewsPosts(allPosts, cat.id, activeManagerTeamId).length;
    const isActive = cat.id === activeCategory;
    return `<button type="button" class="nhx-channel ${isActive ? 'is-active' : ''}" data-action="select-news-category" data-category="${cat.id}" aria-pressed="${isActive}" title="${escapeHtml(cat.sub)}">
      <span class="nhx-channel-icon" aria-hidden="true">${icon(cat.iconName, { size: 16 })}</span>
      <span class="nhx-channel-copy"><strong>${escapeHtml(cat.label)}</strong><small>${escapeHtml(cat.sub)}</small></span>
      <span class="nhx-count">${count}</span>
    </button>`;
  }).join('');

  const leadPost = filteredPosts[0] || null;
  const restPosts = filteredPosts.slice(1);
  const postsHtml = filteredPosts.length
    ? `${leadPost ? renderDesktopNewsPost(league, leadPost, { activeManagerTeamId, expandedCommentsPostId, isLead: true }) : ''}${restPosts.map((post) => renderDesktopNewsPost(league, post, { activeManagerTeamId, expandedCommentsPostId, isLead: false })).join('')}`
    : '<div class="nhx-empty"><strong>Noch keine Beiträge in diesem Kanal.</strong><p>Simuliere Spieltage, führe Transferverhandlungen oder veröffentliche das erste Statement.</p></div>';

  const composerAvatar = managerTeam
    ? `<span class="nhx-avatar is-crest">${renderClubCrest(managerTeam, { league, size: 36 })}</span>`
    : '<span class="nhx-avatar">SL</span>';

  return `<section class="nhx-page" aria-label="NewsHub">
    <header class="nhx-head">
      <div class="nhx-head-top">
        <div class="nhx-title">
          <h1>NewsHub</h1>
          <span class="nhx-pill">${escapeHtml(league?.season || '2026/27')} · ${allPosts.length} Meldungen</span>
        </div>
        <div class="nhx-kpis">
          <div class="nhx-kpi"><span>Spitzenreiter</span><strong>${escapeHtml(leader?.teamName || 'Offen')}${leader ? ` <small>${leader.points} Pkt</small>` : ''}</strong></div>
          <div class="nhx-kpi"><span>Offene Deals</span><strong>${openHijacksCount}</strong></div>
          <div class="nhx-kpi"><span>Transfers</span><strong>${(league?.transfers ?? []).length}</strong></div>
        </div>
      </div>
      <div class="nhx-ticker" role="status" aria-label="Breaking Ticker">
        <span class="nhx-ticker-tag">TICKER</span>
        <div class="nhx-ticker-window">
          <div class="nhx-ticker-track"><span>${escapeHtml(breakingHeadline)}</span><span aria-hidden="true">${escapeHtml(breakingHeadline)}</span></div>
        </div>
        <button type="button" class="nhx-ticker-cta" data-view="transfers">Hijack-Radar <b>${openHijacksCount}</b></button>
      </div>
    </header>

    ${renderPesHeadlineCarousel({
      league,
      players,
      activeManagerTeamId,
      activeIndex: headlineIndex,
      surface: 'news',
    })}

    <div class="nhx-grid newshub-grid">
      <aside class="nhx-left newshub-left" aria-label="Kanäle">
        <nav class="nhx-card nhx-channels" aria-label="NewsHub Filter">
          <h2 class="nhx-card-title">Kanäle</h2>
          ${channelItems}
        </nav>
        ${managerTeam ? `<section class="nhx-card nhx-club">
          <span class="nhx-club-crest">${renderClubCrest(managerTeam, { league, size: 36 })}</span>
          <div><small>DEIN VEREIN</small><strong>${escapeHtml(managerTeam.name)}</strong></div>
          <b>${Number(managerTeam.budget ?? 150).toLocaleString('de-DE')} Mio. €</b>
        </section>` : ''}
      </aside>

      <section class="nhx-center newshub-center" aria-label="Zentrale Timeline">
        <form id="news-composer-form" class="nhx-card nhx-composer">
          <div class="nhx-composer-row">
            ${composerAvatar}
            <textarea id="news-post-input" name="postText" rows="2" maxlength="280" placeholder="Statement abgeben, Transfer kommentieren oder im Fanbereich posten (#SuperLeague)" aria-label="Neuen Beitrag im NewsHub verfassen" required></textarea>
          </div>
          <div class="nhx-composer-bar">
            <label class="nhx-channel-pick" for="news-post-category"><span>Kanal</span>
              <select id="news-post-category" name="category" aria-label="Beitragskanal">
                <option value="fans" ${activeCategory === 'fans' ? 'selected' : ''}>Fanbereich</option>
                <option value="transfers" ${activeCategory === 'transfers' ? 'selected' : ''}>Transfernews</option>
                <option value="matchday" ${activeCategory === 'matchday' ? 'selected' : ''}>Spieltag</option>
              </select>
            </label>
            <button type="submit" class="nhx-primary-btn">Beitrag veröffentlichen</button>
          </div>
        </form>
        <div class="nhx-feed">${postsHtml}</div>
      </section>

      <aside class="nhx-right newshub-right" aria-label="Trends und Liga-Widgets">
        <section class="nhx-card nhx-widget" data-rb-spotlight>
          <div class="nhx-widget-head"><h2>Tabellenführer</h2><span class="nhx-chip">TOP 3</span></div>
          ${leader ? `<ol class="nhx-table">
            ${topThree.map((row) => {
              const rowTeam = teamsById.get(row.teamId) || { id: row.teamId, name: row.teamName };
              return `<li class="nhx-table-row ${row.rank === 1 ? 'is-first' : ''}">
                <span class="nhx-rank">0${row.rank}</span>
                <span class="nhx-table-crest">${renderClubCrest(rowTeam, { league, size: 22 })}</span>
                <span class="nhx-table-name">${escapeHtml(row.teamName)}</span>
                <b>${row.points} Pkt</b>
              </li>`;
            }).join('')}
          </ol>` : '<p class="nhx-empty-note">Noch keine Tabelle verfügbar.</p>'}
        </section>

        <section class="nhx-card nhx-widget" data-rb-spotlight>
          <div class="nhx-widget-head"><h2>Aktuelle Transfergerüchte</h2><span class="nhx-chip">${rumors.length}</span></div>
          <ul class="nhx-list">
            ${rumors.length ? rumors.map((item) => `<li class="nhx-list-item">
              <div><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(item.sub)}</small></div>
              ${item.dealId ? `<button type="button" class="nhx-ghost-btn" data-action="hijack-transfer-deal" data-deal-id="${escapeHtml(item.dealId)}">Hijacken</button>` : ''}
            </li>`).join('') : '<li class="nhx-empty-note">Keine Gerüchte aktuell.</li>'}
          </ul>
        </section>

        <section class="nhx-card nhx-widget" data-rb-spotlight>
          <div class="nhx-widget-head"><h2>Trending Topics</h2><span class="nhx-chip">PULS</span></div>
          <ul class="nhx-list">
            ${trends.map((item) => `<li class="nhx-list-item is-trend"><div><strong>${escapeHtml(item.tag)}</strong><small>${escapeHtml(item.meta)}</small></div></li>`).join('')}
          </ul>
        </section>

        <section class="nhx-card nhx-widget" data-rb-spotlight>
          <div class="nhx-widget-head"><h2>Nächste große Spiele</h2><span class="nhx-chip">SPIELPLAN</span></div>
          <ul class="nhx-list">
            ${bigMatches.length ? bigMatches.map((entry) => `<li class="nhx-fixture ${entry.isHuman ? 'is-human' : ''}">
              <div class="nhx-fixture-teams">
                <span>${entry.home ? renderClubCrest(entry.home, { league, size: 20 }) : ''}<b>${escapeHtml(entry.home?.name || entry.fixture.homeId)}</b></span>
                <i>vs</i>
                <span><b>${escapeHtml(entry.away?.name || entry.fixture.awayId)}</b>${entry.away ? renderClubCrest(entry.away, { league, size: 20 }) : ''}</span>
              </div>
              <small>ST ${entry.fixture.round} · ${escapeHtml(entry.fixture.date)} · ${entry.isHuman ? 'Manager-Duell' : 'Top-Duell'}</small>
            </li>`).join('') : '<li class="nhx-empty-note">Alle Saisonspiele abgeschlossen oder der Spielplan steht nach dem Draft bereit.</li>'}
          </ul>
        </section>
      </aside>
    </div>
  </section>`;
}
