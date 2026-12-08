import { LIVE_MENTALITIES, shouldShow3DStage } from './live-match-engine.mjs';

function deriveClubCode(name = '') {
  const cleaned = String(name || 'CLB')
    .replace(/\b(FC|CF|AC|SC|SV|TSV|VfB|VfL|RB|AS|SS|SSC|CD|UD|CA|SE|CR)\b/gi, '')
    .trim();
  const words = (cleaned || String(name || 'CLB')).split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return (words[0].slice(0, 2) + words[1].slice(0, 1)).toUpperCase();
  }
  return (words[0] || 'CLB').slice(0, 3).toUpperCase();
}

function escapeHtml(value = '') {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

const TACTIC_PRESETS = [
  { id: 'possession', label: 'Ballbesitz' },
  { id: 'gegenpressing', label: 'Gegenpressing' },
  { id: 'counter', label: 'Konter' },
  { id: 'compact', label: 'Kompakt' },
];

function formatClockLabel(session) {
  const m = session.minute;
  switch (session.phase) {
    case 'pre-match':
      return "ANSTOSS (0')";
    case 'first-half':
      return `${m}' · 1. HZ`;
    case 'halftime':
      return "HALBZEIT (45')";
    case 'second-half':
      return `${m > 90 ? `90+${m - 90}` : m}' · 2. HZ`;
    case 'extra-time-break':
      return "NACH 90' · VERLÄNGERUNG FOLGT";
    case 'extra-time-1':
      return `${m > 105 ? `105+${m - 105}` : m}' · 1. HZ VERL.`;
    case 'extra-time-halftime':
      return "HZ VERLÄNGERUNG (105')";
    case 'extra-time-2':
      return `${m > 120 ? `120+${m - 120}` : m}' · 2. HZ VERL.`;
    case 'penalties':
      return 'ELFMETERSCHIESSEN';
    case 'fulltime': {
      if (session.decidedBy === 'penalties') return 'ABPFIFF (i.E.)';
      if (session.decidedBy === 'extra-time') return "ABPFIFF (120' n.V.)";
      return `ABPFIFF (${m}')`;
    }
    default:
      return `${m}'`;
  }
}

function formatPlayButtonLabel(session) {
  switch (session.phase) {
    case 'pre-match':
      return 'Anstoß';
    case 'halftime':
      return '2. Halbzeit starten';
    case 'extra-time-break':
      return 'Verlängerung starten';
    case 'extra-time-halftime':
      return '2. HZ Verlängerung starten';
    case 'penalties':
      return session.paused ? 'Elfmeterschießen fortsetzen' : 'Pause (Elfmeterschießen)';
    default:
      return session.paused ? 'Fortsetzen' : 'Pause';
  }
}

function renderPenaltyShootoutStrip(session) {
  const po = session.penaltyShootout;
  if (!po) return '';

  const totalSlots = Math.max(5, po.homeTaken, po.awayTaken);
  const homeKicks = po.kicks.filter((k) => k.side === 'home');
  const awayKicks = po.kicks.filter((k) => k.side === 'away');

  const renderKickRow = (teamName, kicks, isWinner) => {
    const slotsHtml = Array.from({ length: totalSlots }, (_, idx) => {
      const kick = kicks[idx];
      if (!kick) {
        return `<span class="lm-pen-slot is-pending" title="Schuss ${idx + 1} offen">-</span>`;
      }
      const cls = kick.scored ? 'is-scored' : 'is-missed';
      const symbol = kick.scored ? 'O' : 'X';
      const title = `${kick.player} (${kick.scored ? 'Verwandelt' : 'Fehlschuss'} · SHO ${kick.shooterSkill} vs GK ${kick.keeperSkill})`;
      return `<span class="lm-pen-slot ${cls}" title="${escapeHtml(title)}">${symbol}</span>`;
    }).join('');

    return `
      <div class="lm-pen-row ${isWinner ? 'is-winner' : ''}">
        <strong class="lm-pen-team">${escapeHtml(teamName)}</strong>
        <div class="lm-pen-slots">${slotsHtml}</div>
      </div>
    `;
  };

  const lastKick = po.kicks[po.kicks.length - 1] || null;
  const nextOrder = po.nextSide === 'home' ? po.homeOrder : po.awayOrder;
  const nextTaken = po.nextSide === 'home' ? po.homeTaken : po.awayTaken;
  const nextTaker = nextOrder?.[nextTaken % Math.max(1, nextOrder.length)];
  const nextTeamName = po.nextSide === 'home' ? session.home.teamName : session.away.teamName;

  return `
    <section class="lm-penalties-strip" data-testid="live-penalty-shootout" aria-label="Elfmeterschießen">
      <div class="lm-pen-header">
        <div>
          <span class="lm-pen-kicker">K.-O.-ENTSCHEIDUNG · OPEN-FOOTBALL SHO VS. GK</span>
          <strong>ELFMETERSCHIESSEN · RUNDE ${po.round}</strong>
        </div>
        <div class="lm-pen-score-badge">
          <span>${po.homeScore}</span>
          <i>:</i>
          <span>${po.awayScore}</span>
          <small>i.E.</small>
        </div>
      </div>
      <div class="lm-pen-board">
        ${renderKickRow(session.home.teamName, homeKicks, po.winnerSide === 'home')}
        ${renderKickRow(session.away.teamName, awayKicks, po.winnerSide === 'away')}
      </div>
      <div class="lm-pen-footer">
        ${po.completed
          ? `<span class="lm-pen-status is-done">Sieger im Elfmeterschießen: <b>${escapeHtml(session[po.winnerSide]?.teamName || '')}</b> (${po.homeScore}:${po.awayScore} i.E.)</span>`
          : `<span class="lm-pen-status">Nächster Schütze: <b>${escapeHtml(nextTaker?.name || 'Schütze')}</b> (${escapeHtml(nextTeamName)}${nextTaker?.sho ? ` · SHO ${Math.round(nextTaker.sho)}` : ''})</span>`}
        ${!po.completed ? `
          <button type="button" class="button primary small" data-action="step-live-penalty-kick">
            Nächster Elfmeter
          </button>
        ` : ''}
      </div>
      ${lastKick ? `
        <div class="lm-pen-last-kick ${lastKick.scored ? 'is-scored' : 'is-missed'}">
          <span>#${lastKick.kickNumber} ${escapeHtml(lastKick.player)} (${escapeHtml(lastKick.teamName)})</span>
          <strong>${lastKick.scored ? 'TOR (O)' : 'GEHALTEN / FEHLSCHUSS (X)'}</strong>
        </div>
      ` : ''}
    </section>
  `;
}

export function renderLiveMatchOverlay(session, { controlledSide = 'home', audioMuted = false } = {}) {
  if (!session) return '';
  const side = controlledSide === 'away' ? 'away' : 'home';
  const myTeam = session[side];
  const isFinished = session.phase === 'fulltime';
  const isHalftime = session.phase === 'halftime' || session.phase === 'extra-time-halftime' || session.phase === 'extra-time-break';
  const isPenalties = session.phase === 'penalties';
  const rawViewMode = session.viewMode || (session.isKnockout ? 'ticker' : 'split');
  const viewMode = (rawViewMode === 'auto-3d' || rawViewMode === '3d') ? 'split' : rawViewMode;

  const clockLabel = formatClockLabel(session);
  const homeCode = deriveClubCode(session.home.teamName);
  const awayCode = deriveClubCode(session.away.teamName);
  const broadcastPhaseBadge = isPenalties
    ? 'ELFMETER'
    : isFinished
      ? 'ENDSTAND'
      : session.isKnockout
        ? 'K.O.-MODUS'
        : 'SUPER LEAGUE';
  const rightCapTop = isFinished ? 'FT' : 'LIVE';

  const homeGoals = session.events
    .filter((e) => e.teamId === session.home.teamId && e.type === 'goal')
    .map((e) => `${escapeHtml(e.player.split(' ').slice(-1)[0])} ${e.minute}'`)
    .join(' · ');
  const awayGoals = session.events
    .filter((e) => e.teamId === session.away.teamId && e.type === 'goal')
    .map((e) => `${escapeHtml(e.player.split(' ').slice(-1)[0])} ${e.minute}'`)
    .join(' · ');

  const statRow = (label, leftVal, rightVal, leftPct) => `
    <div class="lm-stat-row">
      <div class="lm-stat-head">
        <strong>${escapeHtml(leftVal)}</strong>
        <span>${escapeHtml(label)}</span>
        <strong>${escapeHtml(rightVal)}</strong>
      </div>
      <div class="lm-stat-bar">
        <span class="lm-stat-fill is-home" style="width:${Math.max(5, Math.min(95, leftPct))}%"></span>
      </div>
    </div>
  `;

  const totalShots = Math.max(1, session.stats.shots.home + session.stats.shots.away);
  const totalXg = Math.max(0.01, session.stats.xG.home + session.stats.xG.away);
  const totalSot = Math.max(1, session.stats.shotsOnTarget.home + session.stats.shotsOnTarget.away);
  const totalPress = Math.max(1, (session.stats.pressingTurnovers?.home || 0) + (session.stats.pressingTurnovers?.away || 0));

  const homeAvgCond = Math.round(
    session.home.starters.reduce((sum, p) => sum + p.condition, 0) / Math.max(1, session.home.starters.length),
  );
  const awayAvgCond = Math.round(
    session.away.starters.reduce((sum, p) => sum + p.condition, 0) / Math.max(1, session.away.starters.length),
  );

  // Momentum bar: -100 (away) to +100 (home) -> 0% to 100%
  const momentumPct = Math.max(8, Math.min(92, Math.round(50 + (session.momentum || 0) * 0.42)));
  const momentumLabel = (session.momentum || 0) >= 18
    ? `Druckphase ${session.home.teamName}`
    : (session.momentum || 0) <= -18
      ? `Druckphase ${session.away.teamName}`
      : 'Ausgeglichenes Mittelfeldduell';

  const subOptionsHtml = myTeam.bench.length
    ? myTeam.bench.map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)} (${escapeHtml(p.position)} · OVR ${p.rating})</option>`).join('')
    : '<option value="">Keine Bankspieler mehr</option>';

  const starterSubRows = [...myTeam.starters]
    .filter((p) => !p.redCard)
    .sort((a, b) => a.condition - b.condition)
    .slice(0, 5)
    .map((p) => `
      <div class="lm-sub-row">
        <div class="lm-sub-player">
          <strong>#${p.shirtNumber} ${escapeHtml(p.shortName)}</strong>
          <span>${escapeHtml(p.slotId)} · Note ${p.matchRating.toFixed(1)}</span>
        </div>
        <div class="lm-cond-wrap">
          <span class="lm-cond-bar"><i style="width:${Math.round(p.condition)}%" class="${p.condition < 65 ? 'is-low' : p.condition < 80 ? 'is-mid' : 'is-high'}"></i></span>
          <small>${Math.round(p.condition)}%</small>
        </div>
        <button
          type="button"
          class="button light small"
          data-action="live-match-sub"
          data-side="${side}"
          data-out-id="${escapeHtml(p.id)}"
          ${isFinished || isPenalties || myTeam.subsUsed >= myTeam.maxSubs || !myTeam.bench.length ? 'disabled' : ''}
        >Wechseln</button>
      </div>
    `).join('');

  const tickerHtml = session.commentary.slice(0, 26).map((item) => `
    <div class="lm-ticker-item is-${escapeHtml(item.type)} is-side-${escapeHtml(item.side || 'neutral')}">
      <span class="lm-ticker-min">${item.minute}'</span>
      <div class="lm-ticker-content">
        <div class="lm-ticker-meta">
          ${item.tag ? `<span class="lm-ticker-tag is-${escapeHtml(item.type)}">${escapeHtml(item.tag)}</span>` : ''}
          ${typeof item.xG === 'number' ? `<span class="lm-ticker-xg">xG ${item.xG.toFixed(2)}</span>` : ''}
        </div>
        <span class="lm-ticker-text">${escapeHtml(item.text)}</span>
      </div>
    </div>
  `).join('');

  const commitScoreSuffix = session.decidedBy === 'penalties' && session.penaltyShootout
    ? `${session.home.score}:${session.away.score} · ${session.penaltyShootout.homeScore}:${session.penaltyShootout.awayScore} i.E.`
    : session.decidedBy === 'extra-time'
      ? `${session.home.score}:${session.away.score} n.V.`
      : `${session.home.score}:${session.away.score}`;

  const competitionSubtitle = session.isKnockout
    ? `${escapeHtml(session.competitionLabel || 'K.-O.-PHASE')} · K.-o.-Modus (n.V. & i.E.)`
    : `Spieltag ${session.round} · ${escapeHtml(session.date)}`;

  return `
    <div class="lm-overlay ${session.isKnockout ? 'is-knockout-broadcast' : ''}" data-live-match-overlay="1" data-live-mode="${escapeHtml(session.mode || 'league')}" role="dialog" aria-label="In-Game Live-Simulation">
      <div class="lm-shell">
        <header class="lm-scoreboard lm-clean-scoreboard" data-testid="live-broadcast-scoreboard">
          <div class="lm-clean-team is-home">
            <span class="lm-clean-crest is-home">${escapeHtml(homeCode)}</span>
            <div class="lm-clean-team-info">
              <span class="lm-team-tag">HEIM · ${escapeHtml(session.home.formation)} · ${session.home.isHuman ? 'MANAGER' : 'CPU'}</span>
              <strong class="lm-clean-team-name">${escapeHtml(session.home.teamName)}</strong>
              <small class="lm-scorers-line">${homeGoals || '—'}</small>
            </div>
          </div>

          <div class="lm-clean-center">
            <div class="lm-clean-clock-row">
              <span class="lm-clock-pill ${isFinished ? 'is-ft' : isPenalties ? 'is-pen' : isHalftime ? 'is-ht' : 'is-live'}">${escapeHtml(clockLabel)}</span>
              <span class="lm-clean-phase-pill" data-testid="broadcast-phase-badge">${escapeHtml(broadcastPhaseBadge)}</span>
            </div>
            <div class="lm-clean-score-box">
              <span>${session.home.score}</span>
              <span class="lm-score-sep">:</span>
              <span>${session.away.score}</span>
            </div>
            ${session.penaltyShootout ? `
              <div class="lm-score-pen-sub">Elfmeterschießen: ${session.penaltyShootout.homeScore} : ${session.penaltyShootout.awayScore} i.E.</div>
            ` : ''}
            <small class="lm-clean-subtitle">${competitionSubtitle}</small>
          </div>

          <div class="lm-clean-team is-away">
            <div class="lm-clean-team-info">
              <span class="lm-team-tag">GAST · ${escapeHtml(session.away.formation)} · ${session.away.isHuman ? 'MANAGER' : 'CPU'}</span>
              <strong class="lm-clean-team-name">${escapeHtml(session.away.teamName)}</strong>
              <small class="lm-scorers-line">${awayGoals || '—'}</small>
            </div>
            <span class="lm-clean-crest is-away">${escapeHtml(awayCode)}</span>
          </div>

          <button type="button" class="lm-close-btn" data-action="close-live-match" title="Schließen">×</button>
        </header>

        <div class="lm-telemetry-strip">
          <div class="lm-mode-tabs" role="tablist" aria-label="Live-Ansichtsmodus">
            <button type="button" class="lm-pill ${viewMode === 'split' ? 'is-active' : ''}" data-action="set-live-match-view" data-view-mode="split">Broadcast Split</button>
            <button type="button" class="lm-pill ${viewMode === 'ticker' ? 'is-active' : ''}" data-action="set-live-match-view" data-view-mode="ticker">Live-Ticker Fokus</button>
            <button type="button" class="lm-pill ${viewMode === '2d' || viewMode === 'pitch' ? 'is-active' : ''}" data-action="set-live-match-view" data-view-mode="2d">2D Taktik-Feld</button>
          </div>

          <div class="lm-momentum-wrap" aria-label="Taktisches Momentum">
            <div class="lm-momentum-head">
              <span>${escapeHtml(session.home.teamName)} (${homeAvgCond}% Kond.)</span>
              <strong>${escapeHtml(momentumLabel)}</strong>
              <span>${escapeHtml(session.away.teamName)} (${awayAvgCond}% Kond.)</span>
            </div>
            <div class="lm-momentum-track">
              <span class="lm-momentum-fill" style="width:${momentumPct}%"></span>
              <i class="lm-momentum-center"></i>
            </div>
          </div>

          <div class="lm-telemetry-badges">
            <span class="lm-tele-badge">Pressing-Gewinne: <b>${session.stats.pressingTurnovers?.home || 0}:${session.stats.pressingTurnovers?.away || 0}</b></span>
            <span class="lm-tele-badge">Konter: <b>${session.stats.counterAttacks?.home || 0}:${session.stats.counterAttacks?.away || 0}</b></span>
            <span class="lm-tele-badge">xG: <b>${session.stats.xG.home.toFixed(2)} : ${session.stats.xG.away.toFixed(2)}</b></span>
          </div>
        </div>

        <div class="lm-body is-view-${escapeHtml(viewMode)}">
          <div class="lm-pitch-column">
            ${renderPenaltyShootoutStrip(session)}

            <div class="lm-controls-bar">
              <div class="lm-controls-left">
                ${isFinished ? `
                  <button type="button" class="button primary" data-action="commit-live-match">
                    Ergebnis übernehmen &amp; schließen (${escapeHtml(commitScoreSuffix)})
                  </button>
                ` : `
                  <button type="button" class="button primary" data-action="toggle-live-match-play">
                    ${escapeHtml(formatPlayButtonLabel(session))}
                  </button>
                  <button type="button" class="button light" data-action="finish-live-match-now">
                    ${session.isKnockout ? 'Bis Entscheidung' : 'Bis Abpfiff'}
                  </button>
                `}
              </div>
              <div class="lm-speed-pills" role="group" aria-label="Simulationsgeschwindigkeit">
                ${[1, 2, 4, 8].map((spd) => `
                  <button
                    type="button"
                    class="lm-pill ${session.speed === spd ? 'is-active' : ''}"
                    data-action="set-live-match-speed"
                    data-speed="${spd}"
                  >${spd}×</button>
                `).join('')}
              </div>
            </div>

            ${viewMode === 'ticker' ? `
              <div class="lm-ticker-card is-prominent" data-testid="live-ticker-stream">
                <div class="lm-card-head">
                  <strong>OPEN-FOOTBALL BROADCAST LIVE-TICKER</strong>
                  <span>${session.events.length} Tore · ${session.stats.shots.home + session.stats.shots.away} Schüsse</span>
                </div>
                <div class="lm-ticker-list is-tall">${tickerHtml}</div>
              </div>
            ` : ''}

            <div class="lm-pitch-stage ${viewMode === 'ticker' ? 'is-compact-pitch' : ''}">
              <canvas id="live-match-pitch-canvas" width="900" height="540" aria-label="2D Live-Spielfeld"></canvas>
              ${session.lastGoalFlash ? `
                <div class="lm-goal-banner">
                  <span>TOR! ${session.lastGoalFlash.minute}'${session.lastGoalFlash.xG ? ` · xG ${session.lastGoalFlash.xG.toFixed(2)}` : ''}</span>
                  <strong>${escapeHtml(session.lastGoalFlash.scorer)} (${escapeHtml(session.lastGoalFlash.teamName)})</strong>
                </div>
              ` : ''}
            </div>

            ${viewMode !== 'ticker' ? `
              <div class="lm-ticker-card" data-testid="live-ticker-stream">
                <div class="lm-card-head">
                  <strong>OPEN-FOOTBALL LIVE-TICKER &amp; HIGHLIGHTS</strong>
                  <span>${session.events.length} Tore · ${session.stats.shots.home + session.stats.shots.away} Schüsse</span>
                </div>
                <div class="lm-ticker-list">${tickerHtml}</div>
              </div>
            ` : ''}
          </div>

          <aside class="lm-side-column">
            <div class="lm-panel">
              <div class="lm-card-head">
                <strong>TAKTIK-COCKPIT (${escapeHtml(myTeam.teamName)})</strong>
                <span>Live</span>
              </div>
              <div class="lm-tactic-group">
                <small>Mentalität</small>
                <div class="lm-pill-grid">
                  ${Object.values(LIVE_MENTALITIES).map((m) => `
                    <button
                      type="button"
                      class="lm-pill ${myTeam.mentality === m.id ? 'is-active' : ''}"
                      data-action="live-match-tactic"
                      data-side="${side}"
                      data-mentality="${m.id}"
                      ${isFinished || isPenalties ? 'disabled' : ''}
                    >${escapeHtml(m.label)}</button>
                  `).join('')}
                </div>
              </div>
              <div class="lm-tactic-group">
                <small>Spielstil</small>
                <div class="lm-pill-grid">
                  ${TACTIC_PRESETS.map((p) => `
                    <button
                      type="button"
                      class="lm-pill ${myTeam.preset === p.id ? 'is-active' : ''}"
                      data-action="live-match-tactic"
                      data-side="${side}"
                      data-preset="${p.id}"
                      ${isFinished || isPenalties ? 'disabled' : ''}
                    >${escapeHtml(p.label)}</button>
                  `).join('')}
                </div>
              </div>
            </div>

            <div class="lm-panel">
              <div class="lm-card-head">
                <strong>LIVE-STATISTIKEN</strong>
                <span>xG &amp; Pressing</span>
              </div>
              ${statRow('Ballbesitz', `${session.stats.possession.home}%`, `${session.stats.possession.away}%`, session.stats.possession.home)}
              ${statRow('Expected Goals (xG)', session.stats.xG.home.toFixed(2), session.stats.xG.away.toFixed(2), (session.stats.xG.home / totalXg) * 100)}
              ${statRow('Schüsse', String(session.stats.shots.home), String(session.stats.shots.away), (session.stats.shots.home / totalShots) * 100)}
              ${statRow('Aufs Tor', String(session.stats.shotsOnTarget.home), String(session.stats.shotsOnTarget.away), (session.stats.shotsOnTarget.home / totalSot) * 100)}
              ${statRow('Pressing-Ballgewinne', String(session.stats.pressingTurnovers?.home || 0), String(session.stats.pressingTurnovers?.away || 0), ((session.stats.pressingTurnovers?.home || 0) / totalPress) * 100)}
              ${statRow('Team-Kondition', `${homeAvgCond}%`, `${awayAvgCond}%`, (homeAvgCond / Math.max(1, homeAvgCond + awayAvgCond)) * 100)}
              ${statRow('Ecken / Paraden', `${session.stats.corners.home} / ${session.stats.saves.home}`, `${session.stats.corners.away} / ${session.stats.saves.away}`, 50)}
            </div>

            <div class="lm-panel">
              <div class="lm-card-head">
                <strong>AUSWECHSLUNGEN</strong>
                <span>${myTeam.subsUsed} / ${myTeam.maxSubs}</span>
              </div>
              <label class="lm-sub-select-label">
                <span>Einwechselspieler von der Bank:</span>
                <select id="live-match-sub-in" class="lm-sub-select">${subOptionsHtml}</select>
              </label>
              <div class="lm-sub-list">${starterSubRows}</div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  `;
}

export function drawLiveMatchPitchCanvas(canvas, session) {
  if (!canvas || !session || typeof canvas.getContext !== 'function') return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  const pad = 26;
  const pw = w - pad * 2;
  const ph = h - pad * 2;

  // Mowed turf stripes
  const stripes = 12;
  for (let i = 0; i < stripes; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? '#0c4028' : '#0f4c30';
    ctx.fillRect(pad + (pw / stripes) * i, pad, pw / stripes + 1, ph);
  }
  ctx.fillStyle = '#072719';
  ctx.fillRect(0, 0, w, pad);
  ctx.fillRect(0, h - pad, w, pad);
  ctx.fillRect(0, 0, pad, h);
  ctx.fillRect(w - pad, 0, pad, h);

  // Chalk lines
  ctx.strokeStyle = 'rgba(232, 245, 255, 0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(pad, pad, pw, ph);
  ctx.beginPath();
  ctx.moveTo(w / 2, pad);
  ctx.lineTo(w / 2, h - pad);
  ctx.stroke();

  // Center circle
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, ph * 0.16, 0, Math.PI * 2);
  ctx.stroke();

  // Penalty areas
  const boxW = pw * 0.16;
  const boxH = ph * 0.56;
  ctx.strokeRect(pad, h / 2 - boxH / 2, boxW, boxH);
  ctx.strokeRect(w - pad - boxW, h / 2 - boxH / 2, boxW, boxH);

  // Goal areas
  const gBoxW = pw * 0.055;
  const gBoxH = ph * 0.26;
  ctx.strokeRect(pad, h / 2 - gBoxH / 2, gBoxW, gBoxH);
  ctx.strokeRect(w - pad - gBoxW, h / 2 - gBoxH / 2, gBoxW, gBoxH);

  const toX = (nx) => pad + (nx / 100) * pw;
  const toY = (ny) => pad + (ny / 100) * ph;

  // Draw players
  const drawTeam = (team, fillColor, strokeColor, textColor) => {
    for (const p of team.starters) {
      if (p.redCard) continue;
      const px = toX(p.x);
      const py = toY(p.y);
      const isCarrier = session.ball?.carrierId === p.id;

      if (isCarrier) {
        ctx.beginPath();
        ctx.arc(px, py, 16, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(232, 255, 0, 0.24)';
        ctx.fill();
      }

      ctx.beginPath();
      ctx.arc(px, py, 11, 0, Math.PI * 2);
      ctx.fillStyle = p.slotId === 'GK' ? '#f59e0b' : fillColor;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = strokeColor;
      ctx.stroke();

      ctx.fillStyle = p.slotId === 'GK' ? '#030816' : textColor;
      ctx.font = '700 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(p.shirtNumber || ''), px, py + 0.5);

      if (isCarrier) {
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 11px system-ui, sans-serif';
        ctx.fillText(p.shortName, px, py - 18);
      }
    }
  };

  drawTeam(session.home, '#1d4ed8', '#e8ff00', '#ffffff');
  drawTeam(session.away, '#f8fafc', '#ef4444', '#0f172a');

  // Draw ball
  const bx = toX(session.ball?.x ?? 50);
  const by = toY(session.ball?.y ?? 50);
  ctx.beginPath();
  ctx.arc(bx, by, 9, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(232, 255, 0, 0.35)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(bx, by, 5, 0, Math.PI * 2);
  ctx.fillStyle = '#e8ff00';
  ctx.fill();
  ctx.strokeStyle = '#030816';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}
