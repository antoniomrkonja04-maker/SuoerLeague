import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createLiveMatchSession,
  setLiveMatchViewMode,
  shouldShow3DStage,
  stepLiveMatchMinute,
  stepPenaltyKick,
} from '../src/live-match-engine.mjs';
import { renderLiveMatchOverlay } from '../src/live-match-view.mjs';
import {
  computeBroadcastCameraTarget,
  getLiveMatch3DState,
  mountLiveMatch3D,
  unmountLiveMatch3D,
  updateLiveMatch3D,
} from '../src/live-match-3d.mjs';
import {
  getMatchAtmosphereState,
  isMatchAtmosphereMuted,
  isMatchAtmosphereRunning,
  setMatchAtmosphereMuted,
  startMatchAtmosphere,
  stopMatchAtmosphere,
  triggerCrowdEvent,
} from '../src/live-match-audio.mjs';

function makeTestLeague() {
  const picks = [];
  const positions = ['GK', 'LB', 'CB', 'CB', 'RB', 'DM', 'CM', 'CM', 'LW', 'RW', 'ST', 'CM', 'ST', 'CB'];
  for (const teamId of ['club-a', 'club-b']) {
    for (let i = 0; i < positions.length; i += 1) {
      picks.push({
        teamId,
        playerId: `${teamId}-p${i + 1}`,
        id: `${teamId}-p${i + 1}`,
        name: `${teamId === 'club-a' ? 'Real' : 'Bayern'} Star ${i + 1}`,
        position: positions[i],
        rating: 84 + (i % 5),
        shirtNumber: i + 1,
      });
    }
  }
  const fixture = {
    id: 'fix-3d-1',
    round: 3,
    date: '2026-09-12',
    homeId: 'club-a',
    awayId: 'club-b',
    status: 'scheduled',
  };
  return {
    league: {
      name: 'Super League',
      season: '2026/27',
      currentDate: '2026-09-12',
      teams: [
        { id: 'club-a', name: 'Real Madrid', managerType: 'human', managerName: 'Admin' },
        { id: 'club-b', name: 'FC Bayern München', managerType: 'cpu', managerName: 'CPU' },
      ],
      draft: { picks, completed: true },
      schedule: [fixture],
      matchHistory: [],
    },
    fixture,
  };
}

function createMockAudioContext() {
  const calls = {
    buffers: 0,
    bufferSources: 0,
    oscillators: 0,
    gains: 0,
    filters: 0,
    startedSources: 0,
    stoppedSources: 0,
    closed: false,
    resumed: false,
  };

  const makeParam = (initial = 0) => ({
    value: initial,
    events: [],
    setValueAtTime(v, t) { this.value = v; this.events.push({ fn: 'set', v, t }); },
    linearRampToValueAtTime(v, t) { this.value = v; this.events.push({ fn: 'linear', v, t }); },
    setTargetAtTime(v, t, tau) { this.value = v; this.events.push({ fn: 'target', v, t, tau }); },
    cancelScheduledValues(t) { this.events.push({ fn: 'cancel', t }); },
  });

  const ctx = {
    sampleRate: 44100,
    currentTime: 1.5,
    state: 'suspended',
    destination: { id: 'dest' },
    calls,
    resume() { calls.resumed = true; this.state = 'running'; return Promise.resolve(); },
    close() { calls.closed = true; this.state = 'closed'; return Promise.resolve(); },
    createBuffer(channels, length, sampleRate) {
      calls.buffers += 1;
      const data = Array.from({ length: channels }, () => new Float32Array(length));
      return {
        numberOfChannels: channels,
        length,
        sampleRate,
        getChannelData(ch) { return data[ch]; },
      };
    },
    createBufferSource() {
      calls.bufferSources += 1;
      return {
        buffer: null,
        loop: false,
        connect() {},
        disconnect() {},
        start() { calls.startedSources += 1; },
        stop() { calls.stoppedSources += 1; },
      };
    },
    createOscillator() {
      calls.oscillators += 1;
      return {
        type: 'sine',
        frequency: makeParam(440),
        connect() {},
        disconnect() {},
        start() { calls.startedSources += 1; },
        stop() { calls.stoppedSources += 1; },
      };
    },
    createGain() {
      calls.gains += 1;
      return {
        gain: makeParam(1),
        connect() {},
        disconnect() {},
      };
    },
    createBiquadFilter() {
      calls.filters += 1;
      return {
        type: 'bandpass',
        frequency: makeParam(350),
        Q: makeParam(1),
        connect() {},
        disconnect() {},
      };
    },
  };
  return ctx;
}

test('highlight3D auto-triggers on goals/big chances and auto-3d switches between 3D and 2D cleanly', () => {
  const { league, fixture } = makeTestLeague();
  const session = createLiveMatchSession(league, fixture, { seedSuffix: 'highlight-auto-3d' });

  assert.equal(session.viewMode, 'auto-3d');
  assert.equal(session.highlight3D.active, false);
  assert.equal(shouldShow3DStage(session), false);

  const triggeredKinds = new Set();
  let sawActiveThenExpired = false;
  let wasActive = false;

  for (let i = 0; i < 110 && session.phase !== 'fulltime'; i += 1) {
    stepLiveMatchMinute(session);
    if (session.highlight3D.active) {
      triggeredKinds.add(session.highlight3D.kind);
      assert.equal(shouldShow3DStage(session), true);
      assert.ok(session.highlight3D.expiresAtStep > session.stepCount || session.highlight3D.expiresAtStep >= session.stepCount);
      assert.ok(session.highlight3D.title.length > 0);
      wasActive = true;
    } else if (wasActive) {
      sawActiveThenExpired = true;
      assert.equal(shouldShow3DStage(session), false);
    }
  }

  assert.ok(triggeredKinds.size >= 1, `Expected at least 1 highlight3D trigger, got ${[...triggeredKinds].join(',')}`);
  assert.equal(sawActiveThenExpired, true, 'Expected highlight3D to expire back to 2D in auto-3d mode');

  // Pinning 3d view mode forces 3D active even when highlight3D is inactive
  session.highlight3D.active = false;
  assert.equal(setLiveMatchViewMode(session, '3d').ok, true);
  assert.equal(shouldShow3DStage(session), true);

  // Switching to 2d disables 3D stage
  assert.equal(setLiveMatchViewMode(session, '2d').ok, true);
  assert.equal(shouldShow3DStage(session), false);
});

test('live match overlay renders the clean scoreboard and transparent 3D highlight', () => {
  const { league, fixture } = makeTestLeague();
  const session = createLiveMatchSession(league, fixture, { seedSuffix: 'scoreboard-render' });
  session.minute = 34;
  session.phase = 'first-half';
  session.home.score = 2;
  session.away.score = 1;
  session.highlight3D = {
    active: true,
    kind: 'goal',
    minute: 34,
    title: 'TOR! Real Star 11',
    subtitle: 'Real Madrid · 2:1',
    side: 'home',
    targetX: 95,
    targetY: 50,
    triggeredAtStep: 34,
    expiresAtStep: 39,
  };

  const html = renderLiveMatchOverlay(session, { controlledSide: 'home', audioMuted: false });
  assert.match(html, /class="lm-scoreboard lm-clean-scoreboard"/);
  assert.match(html, /data-testid="live-broadcast-scoreboard"/);
  assert.match(html, /class="lm-clean-score-box"/);
  assert.match(html, /data-action="finish-live-match-now"/);
  assert.match(html, /data-view-mode="split"/);
  assert.match(html, /data-view-mode="ticker"/);
  assert.match(html, /data-view-mode="2d"/);
});

test('mountLiveMatch3D, updateLiveMatch3D, unmountLiveMatch3D are safe Node no-ops and camera zooms on highlights', () => {
  const { league, fixture } = makeTestLeague();
  const session = createLiveMatchSession(league, fixture, { seedSuffix: 'node-3d-noop' });

  const mounted = mountLiveMatch3D(null, session);
  assert.equal(mounted.mounted, false);
  assert.equal(mounted.fallback, true);

  const updated = updateLiveMatch3D(session);
  assert.equal(updated.updated, false);

  const unmounted = unmountLiveMatch3D();
  assert.equal(unmounted.unmounted, false);
  assert.equal(getLiveMatch3DState().mounted, false);

  // Camera director: normal broadcast vs penalty box highlight zoom
  const normalCam = computeBroadcastCameraTarget(session);
  assert.equal(normalCam.mode, 'broadcast');
  assert.ok(normalCam.pos.y >= 25);

  session.highlight3D = {
    active: true,
    kind: 'goal',
    minute: 72,
    title: 'TOR!',
    targetX: 95,
    targetY: 50,
    expiresAtStep: 80,
  };
  const goalCam = computeBroadcastCameraTarget(session);
  assert.equal(goalCam.mode, 'highlight-goal');
  assert.ok(goalCam.pos.y < normalCam.pos.y, 'Goal highlight camera should zoom lower than broadcast camera');
  assert.ok(goalCam.fov < normalCam.fov, 'Goal highlight camera should have tighter FOV');

  // Penalty shootout highlight
  session.phase = 'penalties';
  session.penaltyShootout = {
    active: true,
    completed: false,
    round: 1,
    nextSide: 'home',
    homeScore: 0,
    awayScore: 0,
    homeTaken: 0,
    awayTaken: 0,
    kicks: [],
    homeOrder: session.home.starters.map((p) => ({ id: p.id, name: p.name, shortName: p.shortName, sho: 82, condition: 80 })),
    awayOrder: session.away.starters.map((p) => ({ id: p.id, name: p.name, shortName: p.shortName, sho: 82, condition: 80 })),
  };
  stepPenaltyKick(session);
  assert.equal(session.highlight3D.active, true);
  assert.equal(session.highlight3D.kind, 'penalty');
  assert.equal(computeBroadcastCameraTarget(session).mode, 'highlight-penalty');
});

test('live-match-audio.mjs safely no-ops in Node and synthesizes stadium ambience & events with mocked AudioContext', () => {
  // 1. Safe headless no-op without AudioContext
  stopMatchAtmosphere();
  const noopStart = startMatchAtmosphere({ muted: false });
  assert.equal(noopStart.started, true);
  assert.equal(noopStart.audioAvailable, false);
  assert.equal(isMatchAtmosphereRunning(), true);
  assert.equal(isMatchAtmosphereMuted(), false);

  const noopEvt = triggerCrowdEvent('goal');
  assert.equal(noopEvt.triggered, true);
  assert.equal(noopEvt.synthesized, false);

  setMatchAtmosphereMuted(true);
  assert.equal(isMatchAtmosphereMuted(), true);
  stopMatchAtmosphere();
  assert.equal(isMatchAtmosphereRunning(), false);

  // 2. Full Web Audio synthesis with mocked AudioContext
  const mockCtx = createMockAudioContext();
  const res = startMatchAtmosphere({ muted: false, audioContext: mockCtx });
  assert.equal(res.started, true);
  assert.equal(res.audioAvailable, true);
  assert.equal(mockCtx.calls.resumed, true);
  assert.equal(mockCtx.calls.buffers, 1);
  assert.ok(mockCtx.calls.filters >= 2, 'Expected dual bandpass filters for stadium crowd ambience');
  assert.ok(mockCtx.calls.bufferSources >= 1);

  for (const evtType of ['chance', 'goal', 'whistle', 'card']) {
    const out = triggerCrowdEvent(evtType);
    assert.equal(out.triggered, true);
    assert.equal(out.synthesized, true);
  }
  assert.ok(mockCtx.calls.oscillators >= 5, 'Expected referee whistle & goal chant oscillators');
  assert.ok(mockCtx.calls.startedSources >= 8);

  setMatchAtmosphereMuted(true);
  assert.equal(getMatchAtmosphereState().muted, true);
  stopMatchAtmosphere();
  assert.equal(getMatchAtmosphereState().running, false);
});
