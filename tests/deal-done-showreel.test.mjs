import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  buildShowreelFrameSvg,
  getDealDoneAct,
  mountDealDoneConfetti,
  playShowreelSoundtrack,
  playSignatureConfirmSound,
  renderDealDonePreSignPreview,
  renderDealDoneStage,
  SHOWREEL_DURATION,
  startDealDoneStagePlayback,
  stopShowreelSoundtrack,
} from '../src/deal-done-showreel.mjs';

const SAMPLE_DEAL = {
  playerId: 'fm26-85139014',
  playerName: 'Kylian Mbappé',
  position: 'ST',
  rating: 92,
  shirtNumber: 9,
  sellerTeamName: 'Paris Saint-Germain',
  buyerTeamName: 'Real Madrid',
  fee: 85,
  salary: 18.5,
  contractYears: 4,
  signedAt: '2026-08-18T19:00:00Z',
  signatureSvgPath: 'M 10 60 L 95 24 L 180 54 L 310 30',
};

const HOLO_PLAYER = {
  id: 'fm26-85139014',
  name: 'Kylian Mbappé',
  position: 'ST',
  rating: 92,
  shirtNumber: 9,
};

const REGULAR_PLAYER = {
  id: 'fm26-28122642',
  name: 'Bukayo Saka',
  position: 'RW',
  rating: 87,
  shirtNumber: 7,
};

test('SHOWREEL_DURATION is 15s and getDealDoneAct partitions all 4 timeline acts cleanly', () => {
  assert.equal(SHOWREEL_DURATION, 15.0);

  const a1 = getDealDoneAct(0.1);
  const a2 = getDealDoneAct(0.4);
  const a3 = getDealDoneAct(0.7);
  const a4 = getDealDoneAct(0.95);

  assert.equal(a1.act, 1);
  assert.equal(a1.key, 'tunnel');
  assert.equal(a2.act, 2);
  assert.equal(a2.key, 'reveal');
  assert.equal(a3.act, 3);
  assert.equal(a3.key, 'contract');
  assert.equal(a4.act, 4);
  assert.equal(a4.key, 'deal-done');
});

test('buildShowreelFrameSvg renders all 4 acts (0.1, 0.4, 0.7, 0.95) and preserves 0s/15s loop parity', () => {
  const f1 = buildShowreelFrameSvg(0.1, { ...SAMPLE_DEAL, normalized: true });
  const f2 = buildShowreelFrameSvg(0.4, { ...SAMPLE_DEAL, normalized: true });
  const f3 = buildShowreelFrameSvg(0.7, { ...SAMPLE_DEAL, normalized: true });
  const f4 = buildShowreelFrameSvg(0.95, { ...SAMPLE_DEAL, normalized: true });

  // Act 1: Tunnel spotlight, breaking news ticker & club crest silhouette
  assert.ok(f1.includes('<svg'));
  assert.ok(f1.includes('data-act="1"'));
  assert.ok(f1.includes('OFFIZIELL · TRANSFER BESTÄTIGT'));
  assert.ok(f1.includes('REAL MADRID'));

  // Act 2: Player reveal with OVR, pos, shirt number & 90+ Holo Prism burst
  assert.ok(f2.includes('data-act="2"'));
  assert.ok(f2.includes('data-holo="1"'));
  assert.ok(f2.includes('90+ HOLO PRISM ICON'));
  assert.ok(f2.includes('KYLIAN MBAPPÉ'));
  assert.ok(f2.includes('#9'));
  assert.ok(f2.includes('92'));

  // Act 3: Animated fee & contract counter, origin -> buyer arrow & ink signature stroke
  assert.ok(f3.includes('data-act="3"'));
  assert.ok(f3.includes('PARIS SAINT-GERMAIN'));
  assert.ok(f3.includes('REAL MADRID'));
  assert.ok(f3.includes('Mio. € · Vertrag bis 2030'));
  assert.ok(f3.includes('stroke-dashoffset="'));
  assert.ok(f3.includes('M 10 60 L 95 24 L 180 54 L 310 30'));

  // Act 4: Full DEAL DONE stamp slam & confetti burst
  assert.ok(f4.includes('data-act="4"'));
  assert.ok(f4.includes('DEAL DONE'));
  assert.ok(f4.includes('85,0 Mio. € · Vertrag bis 2030'));

  // Backwards-compatible seconds API & exact loop parity at 0s === 15.0s
  const frame0 = buildShowreelFrameSvg(0, SAMPLE_DEAL);
  const frame12 = buildShowreelFrameSvg(12.25, SAMPLE_DEAL);
  const frame15 = buildShowreelFrameSvg(15.0, SAMPLE_DEAL);
  assert.equal(frame0, frame15, 'Loop frame at 15.0s must match frame at 0.0s');
  assert.ok(frame12.includes('data-act="4"'));
  assert.ok(frame12.includes('DEAL DONE'));
});

test('renderDealDoneStage integrates real cutout portraits and 90+ OVR Holo Prism Burst vs regular players', () => {
  const fromTeam = { id: 'club-25', name: 'Paris Saint-Germain', shortName: 'PSG' };
  const toTeam = { id: 'club-7', name: 'Real Madrid', shortName: 'RMA', primaryColor: '#1d4ed8', secondaryColor: '#e8ff00' };

  const holoHtml = renderDealDoneStage(SAMPLE_DEAL, HOLO_PLAYER, { progress: 0.4, fromTeam, toTeam });
  assert.ok(holoHtml.includes('data-deal-done-stage="1"'));
  assert.ok(holoHtml.includes('dd-act-2'));
  assert.ok(holoHtml.includes('is-holo-90'));
  assert.ok(holoHtml.includes('data-holo="1"'));
  assert.ok(holoHtml.includes('dd-holo-prism-burst'));
  assert.ok(holoHtml.includes('90+ HOLO ICON'));
  assert.ok(holoHtml.includes('sl-player-portrait'));
  assert.ok(holoHtml.includes('sl-player-portrait-img'));
  assert.ok(holoHtml.includes('face_85139014.png'), 'Expected real cutout portrait CDN URL from renderPlayerPortrait');
  assert.ok(holoHtml.includes('#9'));
  assert.ok(holoHtml.includes('>92<'));
  assert.ok(holoHtml.includes('>ST<'));

  const regularDeal = { ...SAMPLE_DEAL, playerId: 'fm26-28122642', playerName: 'Bukayo Saka', position: 'RW', rating: 87, shirtNumber: 7 };
  const regularHtml = renderDealDoneStage(regularDeal, REGULAR_PLAYER, { progress: 0.4, fromTeam, toTeam });
  assert.ok(regularHtml.includes('data-holo="0"'));
  assert.equal(regularHtml.includes('dd-holo-prism-burst'), false, 'Regular (<90 OVR) player must not render 90+ Holo Prism Burst');
  assert.ok(regularHtml.includes('sl-player-portrait-img'));
  assert.ok(regularHtml.includes('face_28122642.png'));
  assert.ok(regularHtml.includes('#7'));
});

test('renderDealDoneStage progresses through Acts 1-4 with fee roll-up, signature draw, DEAL DONE stamp & confetti', () => {
  const act1 = renderDealDoneStage(SAMPLE_DEAL, HOLO_PLAYER, { progress: 0.1 });
  const act3Mid = renderDealDoneStage(SAMPLE_DEAL, HOLO_PLAYER, { progress: 0.65 });
  const act4 = renderDealDoneStage(SAMPLE_DEAL, HOLO_PLAYER, { progress: 0.95 });

  assert.ok(act1.includes('dd-act-1'));
  assert.ok(act1.includes('OFFIZIELL · TRANSFER BESTÄTIGT'));
  assert.ok(act1.includes('dd-crest-silhouette'));
  assert.equal(act1.includes('dd-confetti-piece'), false, 'Confetti should not spawn in Act 1');

  assert.ok(act3Mid.includes('dd-act-3'));
  assert.ok(act3Mid.includes('is-contract-revealed'));
  assert.ok(act3Mid.includes('Vertrag bis 2030'));
  assert.equal(act3Mid.includes('85,0 Mio. € · Vertrag bis 2030'), false, 'Fee counter should still be rolling up mid-Act 3');
  const offsetMatch = act3Mid.match(/stroke-dashoffset="(\d+)"/);
  assert.ok(offsetMatch, 'Expected live stroke-dashoffset attribute on signature path');
  assert.ok(Number(offsetMatch[1]) > 0 && Number(offsetMatch[1]) < 1000, `Expected partial stroke draw mid-Act 3, got ${offsetMatch[1]}`);

  assert.ok(act4.includes('dd-act-4'));
  assert.ok(act4.includes('is-deal-stamped'));
  assert.ok(act4.includes('DEAL DONE'));
  assert.ok(act4.includes('85,0 Mio. € · Vertrag bis 2030'));
  assert.ok(act4.includes('stroke-dashoffset="0"'));
  assert.ok(act4.includes('dd-confetti-piece'), 'Act 4 must render stadium confetti burst');
});

test('Strict XSS escaping on player/club names and SVG signature paths in both renderers', () => {
  const xssDeal = {
    playerName: '<img src=x onerror=alert(1)>',
    position: '<b>ST</b>',
    rating: 91,
    sellerTeamName: 'Club <script>evil()</script>',
    buyerTeamName: 'Target " onclick="pwn()',
    fee: 60,
    salary: 10,
    contractYears: 3,
    signatureSvgPath: 'M 0 0"><script>alert(9)</script>',
  };
  const xssPlayer = { name: xssDeal.playerName, position: xssDeal.position, rating: 91 };

  const stageHtml = renderDealDoneStage(xssDeal, xssPlayer, { progress: 0.9 });
  assert.equal(stageHtml.includes('<script>'), false);
  assert.equal(stageHtml.includes('onerror=alert'), false);
  assert.equal(stageHtml.includes('onclick="pwn'), false);
  assert.ok(stageHtml.includes('&lt;IMG SRC=X ONERROR=ALERT(1)&gt;') || stageHtml.includes('&lt;img src=x onerror=alert(1)&gt;'));

  const svgHtml = buildShowreelFrameSvg(0.7, { ...xssDeal, normalized: true });
  assert.equal(svgHtml.includes('<script>'), false);
  assert.equal(svgHtml.includes('onerror=alert'), false);
  assert.equal(svgHtml.includes('onclick="pwn'), false);
});

test('Audio and DOM animation helpers are safe no-ops in Node/headless environments', async () => {
  const sigPlayed = await playSignatureConfirmSound();
  assert.equal(sigPlayed, false);

  const played = await playShowreelSoundtrack({ isHolo90: true });
  assert.equal(played, false);
  assert.doesNotThrow(() => stopShowreelSoundtrack());

  const confettiRes = mountDealDoneConfetti(null);
  assert.equal(confettiRes.count, 0);
  assert.doesNotThrow(() => confettiRes.clear());

  const playback = startDealDoneStagePlayback(null, SAMPLE_DEAL, HOLO_PLAYER);
  assert.doesNotThrow(() => playback.stop());
});

test('Zero BPM, metronome, or beat/bar references remain in Deal Done module or rendered frames', () => {
  const src = fs.readFileSync('src/deal-done-showreel.mjs', 'utf8');
  assert.equal(/\bBPM\b/i.test(src), false, 'src/deal-done-showreel.mjs must contain zero BPM references');
  assert.equal(/BEAT_SEC|BAR\s+\d+|BEAT\s+\d+/i.test(src), false, 'src/deal-done-showreel.mjs must contain zero beat/bar counters');
  assert.equal(/Sub-Kick|Heartbeat|hi-?hat/i.test(src), false, 'src/deal-done-showreel.mjs must contain zero metronome/kick references');

  for (const progress of [0.1, 0.4, 0.7, 0.95]) {
    const svg = buildShowreelFrameSvg(progress, { ...SAMPLE_DEAL, normalized: true });
    assert.equal(/\bBPM\b|BAR\s+\d+|BEAT\s+\d+/i.test(svg), false, `SVG at ${progress} must not contain BPM/BAR/BEAT labels`);
  }
});

test('renderDealDonePreSignPreview renders calm pre-sign contract preview with portrait, crests, summary, and zero running animation', () => {
  const fromTeam = { id: 'club-25', name: 'Paris Saint-Germain', shortName: 'PSG' };
  const toTeam = { id: 'club-7', name: 'Real Madrid', shortName: 'RMA', primaryColor: '#1d4ed8', secondaryColor: '#e8ff00' };

  const html = renderDealDonePreSignPreview(SAMPLE_DEAL, HOLO_PLAYER, { fromTeam, toTeam });
  assert.ok(html.includes('data-deal-done-presign="1"'));
  assert.ok(html.includes('data-animation-active="0"'));
  assert.ok(html.includes('Unterschrift erforderlich — Deal Done Animation startet nach Bestätigung'));
  assert.ok(html.includes('sl-player-portrait-img'));
  assert.ok(html.includes('face_85139014.png'));
  assert.ok(html.includes('dd-club-shield-svg'));
  assert.ok(html.includes('PSG'));
  assert.ok(html.includes('RMA'));
  assert.ok(html.includes('85,0 Mio. €'));
  assert.ok(html.includes('2030'));
  assert.ok(html.includes('18,5 Mio. €/Jahr'));
  assert.equal(html.includes('dd-confetti-piece'), false, 'Pre-sign preview must not spawn confetti');
  assert.equal(html.includes('dd-deal-done-stamp'), false, 'Pre-sign preview must not render DEAL DONE stamp');
  assert.equal(html.includes('dd-sunburst'), false, 'Pre-sign preview must not render spinning sunburst');

  // Strict XSS escaping on pre-sign preview
  const xssHtml = renderDealDonePreSignPreview(
    { ...SAMPLE_DEAL, playerName: '<script>alert(1)</script>', buyerTeamName: 'Club " onclick="bad()' },
    { name: '<script>alert(1)</script>', position: 'ST', rating: 88 },
  );
  assert.equal(xssHtml.includes('<script>'), false);
  assert.equal(xssHtml.includes('onclick="bad'), false);
});

test('Cinematic Web Audio API engine plays signature confirm + 4-act score with zero metronome ticks and smooth stop fade-out', async () => {
  const contexts = [];

  function makeParam(initial = 0) {
    return {
      value: initial,
      events: [],
      setValueAtTime(val, time) {
        this.value = val;
        this.events.push({ op: 'set', val, time });
      },
      linearRampToValueAtTime(val, time) {
        this.value = val;
        this.events.push({ op: 'linear', val, time });
      },
      exponentialRampToValueAtTime(val, time) {
        this.value = val;
        this.events.push({ op: 'exp', val, time });
      },
      cancelScheduledValues(time) {
        this.events.push({ op: 'cancel', time });
      },
    };
  }

  class MockAudioContext {
    constructor() {
      this.currentTime = 0;
      this.sampleRate = 44100;
      this.state = 'running';
      this.destination = { kind: 'destination' };
      this.oscillators = [];
      this.bufferSources = [];
      this.gains = [];
      this.filters = [];
      this.closed = false;
      contexts.push(this);
    }

    createGain() {
      const node = {
        gain: makeParam(1),
        connected: [],
        disconnected: false,
        connect(target) { this.connected.push(target); return target; },
        disconnect() { this.disconnected = true; },
      };
      this.gains.push(node);
      return node;
    }

    createOscillator() {
      const node = {
        type: 'sine',
        frequency: makeParam(440),
        detune: makeParam(0),
        startedAt: null,
        stoppedAt: null,
        connected: [],
        connect(target) { this.connected.push(target); return target; },
        disconnect() {},
        start(t = 0) { this.startedAt = t; },
        stop(t = 0) { this.stoppedAt = t; },
      };
      this.oscillators.push(node);
      return node;
    }

    createBiquadFilter() {
      const node = {
        type: 'lowpass',
        frequency: makeParam(1000),
        Q: makeParam(1),
        connected: [],
        connect(target) { this.connected.push(target); return target; },
        disconnect() {},
      };
      this.filters.push(node);
      return node;
    }

    createDynamicsCompressor() {
      return {
        threshold: makeParam(-12),
        knee: makeParam(18),
        ratio: makeParam(3),
        attack: makeParam(0.01),
        release: makeParam(0.2),
        connect(target) { return target; },
        disconnect() {},
      };
    }

    createBuffer(channels, length, sampleRate) {
      const data = new Float32Array(length);
      return {
        numberOfChannels: channels,
        length,
        sampleRate,
        getChannelData: () => data,
      };
    }

    createBufferSource() {
      const node = {
        buffer: null,
        startedAt: null,
        stoppedAt: null,
        connect(target) { return target; },
        disconnect() {},
        start(t = 0) { this.startedAt = t; },
        stop(t = 0) { this.stoppedAt = t; },
      };
      this.bufferSources.push(node);
      return node;
    }

    close() {
      this.closed = true;
      this.state = 'closed';
    }
  }

  const prevAudioCtx = globalThis.AudioContext;
  globalThis.AudioContext = MockAudioContext;

  try {
    // 1. Signature confirm cue: pink-noise pen-stroke + G5 (783.99) -> D6 (1174.66) chime
    const sigOk = await playSignatureConfirmSound({ volume: 0.6 });
    assert.equal(sigOk, true);
    const sigCtx = contexts.at(-1);
    assert.equal(sigCtx.bufferSources.length, 1, 'Expected pink-noise pen-stroke buffer source');
    const sigFreqs = sigCtx.oscillators.map((o) => o.frequency.events[0]?.val);
    assert.ok(sigFreqs.some((f) => Math.abs(f - 783.99) < 0.5), 'Expected G5 confirmation chime note');
    assert.ok(sigFreqs.some((f) => Math.abs(f - 1174.66) < 0.5), 'Expected D6 confirmation chime note');

    // 2. Immersive 15s Deal Done score across all 4 arcs with ZERO periodic metronome ticks
    const scoreOk = await playShowreelSoundtrack({ isHolo90: true, volume: 0.7 });
    assert.equal(scoreOk, true);
    const scoreCtx = contexts.at(-1);
    assert.ok(scoreCtx.oscillators.length >= 40, 'Expected rich multi-voice cinematic harmonic score');

    // Verify all 4 narrative arcs are scheduled
    const starts = scoreCtx.oscillators.map((o) => o.startedAt);
    assert.ok(starts.some((t) => t >= 0 && t < 1.0), 'Expected Act 1 Tunnel Swell voices');
    assert.ok(starts.some((t) => t >= 3.5 && t < 7.0), 'Expected Act 2 Player Portrait Reveal chords & bells');
    assert.ok(starts.some((t) => t >= 8.0 && t < 11.4), 'Expected Act 3 Transfer Lock-In tension & brass resolution');
    assert.ok(starts.some((t) => t >= 11.5 && t <= 13.0), 'Expected Act 4 DEAL DONE stamp sub-impact & confetti arpeggio');

    // Verify sub-impact 90Hz -> 32Hz thud at 11.5s
    const subImpact = scoreCtx.oscillators.find((o) =>
      Math.abs(o.startedAt - 11.5) < 0.05
      && o.frequency.events.some((e) => Math.abs(e.val - 90) < 1)
      && o.frequency.events.some((e) => Math.abs(e.val - 32) < 1)
    );
    assert.ok(subImpact, 'Expected cinematic 90Hz -> 32Hz sub-impact thud at 11.5s');

    // Verify confetti arpeggio notes (C5 - E5 - G5 - B5 - D6 - G6) after 11.5s
    const arpFreqs = scoreCtx.oscillators
      .filter((o) => o.startedAt >= 11.7)
      .map((o) => o.frequency.events[0]?.val);
    for (const targetFreq of [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98]) {
      assert.ok(
        arpFreqs.some((f) => Math.abs(f - targetFreq) < 0.5),
        `Expected confetti arpeggio note ${targetFreq}Hz`
      );
    }

    // Verify ZERO periodic 0.5s metronome ticks across the 15s timeline
    const distinctStartTimes = new Set(starts.map((t) => Math.round(t * 100) / 100));
    let consecutiveHalfSecTicks = 0;
    let maxRun = 0;
    for (let step = 0; step < 30; step += 1) {
      const target = Math.round(step * 0.5 * 100) / 100;
      if (distinctStartTimes.has(target)) {
        consecutiveHalfSecTicks += 1;
        maxRun = Math.max(maxRun, consecutiveHalfSecTicks);
      } else {
        consecutiveHalfSecTicks = 0;
      }
    }
    assert.ok(maxRun < 5, `Detected periodic 0.5s metronome tick run of length ${maxRun}`);

    // 3. Smooth click-free fade-out on stopShowreelSoundtrack()
    const masterGain = scoreCtx.gains[0];
    stopShowreelSoundtrack();
    const fadeRamp = masterGain.gain.events.find((e) => e.op === 'linear' && e.val <= 0.001);
    assert.ok(fadeRamp, 'Expected smooth linear fade-out ramp on masterGain when stopping');
  } finally {
    stopShowreelSoundtrack();
    if (prevAudioCtx === undefined) {
      delete globalThis.AudioContext;
    } else {
      globalThis.AudioContext = prevAudioCtx;
    }
  }
});

test('Deal Done module, stylesheet and test contain zero emojis', () => {
  const emojiRegex = /[\p{Extended_Pictographic}]/u;
  for (const file of ['src/deal-done-showreel.mjs', 'styles-deal-done.css', 'tests/deal-done-showreel.test.mjs']) {
    const content = fs.readFileSync(file, 'utf8');
    assert.equal(emojiRegex.test(content), false, `Expected zero emojis in ${file}`);
  }
});
