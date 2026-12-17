// Important Event Notification Center & Live Event Popup Banner for Super League.
// Surfaces high-signal career events (offers, outbids, lobbies, scouting reports,
// morale crises, knockout/deadline milestones) with Club Crests & Cutout Faces. Zero emojis.

import { renderClubCrest } from './club-crests.mjs';
import { renderPlayerPortrait } from './player-faces.mjs';

const esc = (v = '') => String(v ?? '').replace(/[&<>"']/g, (ch) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
})[ch]);

/**
 * Collects prioritized important notifications relevant to the active manager.
 * Deterministic IDs allow tracking read/unread & popping newly-arrived events live.
 */
export function collectImportantNotifications(league, players = [], managerTeamId = '') {
  if (!league || !managerTeamId) return [];
  const teams = Array.isArray(league.teams) ? league.teams : [];
  const teamsById = new Map(teams.map((t) => [t.id, t]));
  const playersById = new Map((Array.isArray(players) ? players : []).map((p) => [p.id, p]));
  const myTeam = teamsById.get(managerTeamId) || null;
  const items = [];

  // 1. Incoming Transfer Mail Offers & Counteroffers
  const mailOffers = Array.isArray(league.mailOffers) ? league.mailOffers : [];
  for (const offer of mailOffers) {
    if (!offer || offer.status === 'accepted' || offer.status === 'rejected' || offer.status === 'expired') continue;
    const isRecipient = offer.toTeamId === managerTeamId || offer.sellerTeamId === managerTeamId;
    const isCounterForMe = offer.fromTeamId === managerTeamId && offer.status === 'countered';
    if (!isRecipient && !isCounterForMe) continue;
    const player = playersById.get(offer.playerId) || null;
    const otherClub = teamsById.get(isRecipient ? (offer.fromTeamId || offer.buyerTeamId) : (offer.toTeamId || offer.sellerTeamId)) || myTeam;
    const fee = Number(offer.fee || offer.currentFee || 0);
    items.push({
      id: `mail-offer:${offer.id}:${offer.status || 'open'}:${fee}`,
      severity: 'gold',
      kicker: isCounterForMe ? 'GEGENANGEBOT' : 'TRANSFERANGEBOT',
      title: isCounterForMe
        ? `Gegenangebot für ${player?.name || offer.playerName || 'Spieler'}`
        : `Angebot von ${otherClub?.name || 'Verein'}`,
      body: `${player?.name || offer.playerName || 'Spieler'} · ${fee.toLocaleString('de-DE')} Mio. €`,
      view: 'mail',
      actionLabel: 'Postfach öffnen',
      club: otherClub,
      player,
      priority: 100,
      createdAt: offer.updatedAt || offer.createdAt || '',
    });
  }

  // 2. Face-to-Face Invitations & Active Turns
  const f2fSessions = Array.isArray(league.faceToFaceSessions) ? league.faceToFaceSessions : [];
  for (const sess of f2fSessions) {
    if (!sess || sess.status === 'accepted' || sess.status === 'walked_away' || sess.status === 'declined' || sess.status === 'expired') continue;
    const involved = sess.buyerTeamId === managerTeamId || sess.sellerTeamId === managerTeamId;
    if (!involved) continue;
    const player = playersById.get(sess.playerId) || null;
    const otherClub = teamsById.get(sess.buyerTeamId === managerTeamId ? sess.sellerTeamId : sess.buyerTeamId) || myTeam;
    items.push({
      id: `f2f:${sess.id}:${sess.status}:${sess.round || 0}`,
      severity: 'gold',
      kicker: sess.status === 'awaiting_consent' ? 'F2F-EINLADUNG' : 'FACE-TO-FACE',
      title: sess.status === 'awaiting_consent'
        ? `Verhandlungseinladung von ${otherClub?.name || 'Manager'}`
        : `Verhandlung um ${player?.name || 'Spieler'} aktiv`,
      body: `Runde ${sess.round || 1} — Tischgespräch bereit.`,
      view: 'transfers',
      actionLabel: 'Zum Tisch',
      club: otherClub,
      player,
      priority: 98,
      createdAt: sess.updatedAt || sess.createdAt || '',
    });
  }

  // 3. Active 1v1 Match Lobbies involving the manager
  const lobbies = Array.isArray(league.matchLobbies) ? league.matchLobbies : [];
  for (const lobby of lobbies) {
    if (!lobby || lobby.status === 'completed') continue;
    if (lobby.homeTeamId !== managerTeamId && lobby.awayTeamId !== managerTeamId) continue;
    const oppId = lobby.homeTeamId === managerTeamId ? lobby.awayTeamId : lobby.homeTeamId;
    const oppClub = teamsById.get(oppId) || null;
    items.push({
      id: `lobby:${lobby.id}:${lobby.status}`,
      severity: 'emerald',
      kicker: '1V1 MATCH-LOBBY',
      title: `Match vs. ${oppClub?.name || 'Gegner'} (${lobby.code || 'LIVE'})`,
      body: lobby.status === 'ready'
        ? 'Beide Manager bereit — FIFA 16 kann gestartet werden.'
        : 'Online-Lobby geöffnet — im Kalender oder Launcher bereit machen.',
      view: 'calendar',
      actionLabel: 'Zur Lobby',
      club: oppClub || myTeam,
      player: null,
      priority: 96,
      createdAt: lobby.updatedAt || lobby.createdAt || '',
    });
  }

  // 4. Pre-Season Bidding Outbids & Won Signings
  const pb = league.preseasonBidding;
  if (pb && Array.isArray(pb.recaps)) {
    for (const recap of pb.recaps.slice(-2)) {
      const events = Array.isArray(recap?.events) ? recap.events : [];
      for (const ev of events) {
        if (!ev) continue;
        if (ev.winnerTeamId === managerTeamId) {
          const player = playersById.get(ev.playerId) || null;
          items.push({
            id: `bid-won:${recap.day}:${ev.playerId}`,
            severity: 'emerald',
            kicker: 'NEUZUGANG',
            title: `${player?.name || ev.playerName || 'Spieler'} verpflichtet!`,
            body: `Tag ${recap.day} Bidding War gewonnen (${Number(ev.fee || 0).toLocaleString('de-DE')} Mio. €).`,
            view: 'squad',
            actionLabel: 'Zum Kader',
            club: myTeam,
            player,
            priority: 92,
            createdAt: recap.at || '',
          });
        } else if (Array.isArray(ev.outbidTeamIds) && ev.outbidTeamIds.includes(managerTeamId)) {
          const player = playersById.get(ev.playerId) || null;
          const winner = teamsById.get(ev.winnerTeamId) || null;
          items.push({
            id: `bid-outbid:${recap.day}:${ev.playerId}`,
            severity: 'rose',
            kicker: 'ÜBERBOTEN',
            title: `Überboten bei ${player?.name || ev.playerName || 'Spieler'}`,
            body: `${winner?.name || 'Rivale'} sicherte sich den Zuschlag an Tag ${recap.day}.`,
            view: 'bidding',
            actionLabel: 'Bidding öffnen',
            club: winner || myTeam,
            player,
            priority: 90,
            createdAt: recap.at || '',
          });
        }
      }
    }
  }

  // 5. Completed Scouting Reports
  const assignments = Array.isArray(league.scoutingAssignments) ? league.scoutingAssignments : [];
  for (const job of assignments) {
    if (!job || job.teamId !== managerTeamId) continue;
    if (job.status === 'completed' || Number(job.progressPct || 0) >= 100) {
      items.push({
        id: `scout-done:${job.id}`,
        severity: 'steel',
        kicker: 'SCOUTING FERTIG',
        title: `Bericht aus ${job.regionLabel || job.region || 'Europa'} eingetroffen`,
        body: `${Array.isArray(job.foundPlayerIds) ? job.foundPlayerIds.length : 0} Spieler vollständig gescoutet.`,
        view: 'scouting',
        actionLabel: 'Bericht ansehen',
        club: myTeam,
        player: null,
        priority: 82,
        createdAt: job.completedAt || '',
      });
    }
  }

  // 5b. Scout Poach Alerts (1-day counter window) & Resolved Scout Contracts
  const scouts = Array.isArray(league.scouts) ? league.scouts : [];
  for (const s of scouts) {
    if (!s || s.clubId !== managerTeamId || !s.poachInterest) continue;
    const rivalClub = teamsById.get(s.poachInterest.rivalTeamId) || null;
    items.push({
      id: `scout-poach:${s.id}:${s.poachInterest.id || s.poachInterest.rivalTeamId}`,
      severity: 'rose',
      kicker: 'ABWERBE-ALARM',
      title: `Abwerbe-Alarm: ${s.name}`,
      body: `${s.poachInterest.rivalTeamName || 'Rivale'} bietet ${Number(s.poachInterest.offeredSalary || 0).toFixed(2)} Mio. €/J. — bis morgen Gegenvertrag vorlegen!`,
      view: 'scouting',
      actionLabel: 'Gegenangebot',
      club: rivalClub || myTeam,
      player: null,
      priority: 99,
      createdAt: s.poachInterest.createdAt || '',
    });
  }

  const scoutOfferHistory = Array.isArray(league.scoutOfferHistory) ? league.scoutOfferHistory : [];
  for (const hist of scoutOfferHistory.slice(-10)) {
    if (!hist || hist.teamId !== managerTeamId) continue;
    items.push({
      id: `scout-hist:${hist.id}:${hist.status}`,
      severity: hist.status === 'accepted' ? 'emerald' : 'gold',
      kicker: hist.status === 'accepted' ? 'SCOUT VERPFLICHTET' : 'SCOUT-ENTSCHEIDUNG',
      title: hist.scoutName || 'Scout-Verhandlung',
      body: hist.message || 'Scout-Angebot ausgewertet.',
      view: 'scouting',
      actionLabel: 'Zu den Scouts',
      club: myTeam,
      player: null,
      priority: 88,
      createdAt: hist.resolvedAt || '',
    });
  }

  // 6. Locker Room / Morale Crises
  const dyn = league.playerDynamics || {};
  const rosterIds = new Set(
    (league.draft?.picks || [])
      .filter((p) => p && p.teamId === managerTeamId)
      .map((p) => p.playerId),
  );
  for (const pId of rosterIds) {
    const d = dyn[pId];
    if (!d) continue;
    const morale = Number(d.morale ?? 75);
    if (morale <= 28) {
      const player = playersById.get(pId) || null;
      items.push({
        id: `morale-crisis:${pId}:${Math.floor(morale / 5)}`,
        severity: 'rose',
        kicker: 'KABINEN-ALARM',
        title: `${player?.name || 'Spieler'} stark unzufrieden`,
        body: `Moral bei ${morale}/100 — Risiko von Wechselwunsch oder Medienecho.`,
        view: 'dynamics',
        actionLabel: 'Zur Kabine',
        club: myTeam,
        player,
        priority: 86,
        createdAt: '',
      });
    }
  }

  // 7. Unread Multiplayer Inbox Messages (high priority)
  const inbox = Array.isArray(league.inboxMessages) ? league.inboxMessages : [];
  for (const msg of inbox.slice(-6)) {
    if (!msg || msg.read) continue;
    if (msg.teamId && msg.teamId !== managerTeamId) continue;
    if (!/transfer|angebot|verletzt|wunderkind|deadline|k\.o\.|playoff|gebot/i.test(`${msg.title || ''} ${msg.category || ''}`)) {
      continue;
    }
    items.push({
      id: `inbox:${msg.id}`,
      severity: 'steel',
      kicker: String(msg.category || 'MELDUNG').toUpperCase(),
      title: msg.title || 'Wichtige Meldung',
      body: String(msg.body || msg.preview || '').slice(0, 120),
      view: 'mail',
      actionLabel: 'Lesen',
      club: myTeam,
      player: null,
      priority: 75,
      createdAt: msg.createdAt || '',
    });
  }

  const seen = new Set();
  return items
    .filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    })
    .sort((a, b) => (b.priority || 0) - (a.priority || 0))
    .slice(0, 20);
}

/**
 * Renders the Topbar Notification Drawer popover.
 */
export function renderNotificationDrawer({
  notifications = [],
  readIds = new Set(),
  league = null,
} = {}) {
  const unreadCount = notifications.filter((n) => !readIds.has(n.id)).length;
  const rowsHtml = notifications.length
    ? notifications.map((n) => {
      const isRead = readIds.has(n.id);
      const thumbHtml = n.player
        ? renderPlayerPortrait(n.player, { className: 'sl-notif-face', size: 42, alt: n.player.name })
        : (n.club ? renderClubCrest(n.club, { league, size: 34 }) : '<span class="sl-notif-dot-fallback">SL</span>');
      return `
        <article class="sl-notif-row is-${esc(n.severity)} ${isRead ? 'is-read' : 'is-unread'}" data-notif-id="${esc(n.id)}">
          <div class="sl-notif-thumb">${thumbHtml}</div>
          <div class="sl-notif-body">
            <div class="sl-notif-meta">
              <span class="sl-notif-kicker">${esc(n.kicker)}</span>
              ${!isRead ? '<span class="sl-notif-unread-dot" aria-label="Ungelesen"></span>' : ''}
            </div>
            <strong class="sl-notif-title">${esc(n.title)}</strong>
            <p class="sl-notif-desc">${esc(n.body)}</p>
          </div>
          <button
            type="button"
            class="sl-notif-go"
            data-action="open-notification"
            data-notif-id="${esc(n.id)}"
            data-target-view="${esc(n.view || 'overview')}"
          >${esc(n.actionLabel || 'Öffnen')}</button>
        </article>
      `;
    }).join('')
    : '<div class="sl-notif-empty">Aktuell keine offenen wichtigen Ereignisse.</div>';

  return `
    <div class="sl-notif-drawer" role="dialog" aria-label="Benachrichtigungen" data-testid="notification-drawer">
      <header class="sl-notif-drawer-head">
        <div>
          <span class="sl-notif-head-kicker">EREIGNIS-ZENTRALE</span>
          <h3>Benachrichtigungen <span class="sl-notif-head-count">${unreadCount}</span></h3>
        </div>
        <div class="sl-notif-head-actions">
          ${unreadCount > 0 ? '<button type="button" class="sl-notif-mark-all" data-action="mark-all-notifications-read">Alle gelesen</button>' : ''}
          <button type="button" class="sl-notif-close" data-action="toggle-notification-drawer" aria-label="Schließen">x</button>
        </div>
      </header>
      <div class="sl-notif-list">
        ${rowsHtml}
      </div>
    </div>
  `;
}

/**
 * Renders a live corner Event Popup Banner for a newly arrived important event.
 */
export function renderLiveNotificationBanner(notification, league = null) {
  if (!notification) return '';
  const thumbHtml = notification.player
    ? renderPlayerPortrait(notification.player, { className: 'sl-notif-face', size: 52, alt: notification.player.name })
    : (notification.club ? renderClubCrest(notification.club, { league, size: 42 }) : '<span class="sl-notif-dot-fallback">SL</span>');
  return `
    <aside class="sl-live-notif is-${esc(notification.severity)}" role="status" data-live-notif-id="${esc(notification.id)}" data-testid="live-event-banner">
      <div class="sl-live-notif-thumb">${thumbHtml}</div>
      <div class="sl-live-notif-copy">
        <span class="sl-notif-kicker">${esc(notification.kicker)}</span>
        <strong>${esc(notification.title)}</strong>
        <p>${esc(notification.body)}</p>
      </div>
      <div class="sl-live-notif-actions">
        <button
          type="button"
          class="sl-live-notif-cta"
          data-action="open-notification"
          data-notif-id="${esc(notification.id)}"
          data-target-view="${esc(notification.view || 'overview')}"
        >${esc(notification.actionLabel || 'Öffnen')}</button>
        <button type="button" class="sl-live-notif-dismiss" data-action="dismiss-live-notification" aria-label="Hinweis schließen">x</button>
      </div>
      <span class="sl-live-notif-timer" aria-hidden="true"></span>
    </aside>
  `;
}
