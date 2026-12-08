/**
 * Procedural Stadium Fan Atmosphere Audio Engine (Pure Web Audio API)
 * Zero external audio assets; 100% safe no-op in Node/headless environments.
 */

const state = {
  ctx: null,
  ownsContext: false,
  running: false,
  muted: false,
  volume: 0.62,
  masterGain: null,
  crowdBedGain: null,
  lowFilter: null,
  highFilter: null,
  noiseSource: null,
  lfoOsc: null,
  lfoGain: null,
  pinkNoiseBuffer: null,
  lastEvent: null,
  eventCount: 0,
};

function resolveAudioContextCtor() {
  if (typeof globalThis === 'undefined') return null;
  return globalThis.AudioContext || globalThis.webkitAudioContext || null;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function createPinkNoiseBuffer(ctx, durationSec = 3.0) {
  const sampleRate = Math.max(8000, Number(ctx.sampleRate) || 44100);
  const length = Math.max(1024, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(2, length, sampleRate);

  // Deterministic PRNG + Paul Kellet's pink noise filter for warm stadium crowd murmur
  let seed = 0x51a71001;
  const nextRand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };

  for (let ch = 0; ch < 2; ch += 1) {
    const out = buffer.getChannelData(ch);
    let b0 = 0; let b1 = 0; let b2 = 0; let b3 = 0; let b4 = 0; let b5 = 0; let b6 = 0;
    for (let i = 0; i < length; i += 1) {
      const white = nextRand();
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
      b6 = white * 0.115926;
    }
    // Crossfade loop seam so looping is completely click-free
    const fadeLen = Math.min(1024, Math.floor(length * 0.05));
    for (let i = 0; i < fadeLen; i += 1) {
      const t = i / fadeLen;
      out[length - fadeLen + i] = out[length - fadeLen + i] * (1 - t) + out[i] * t;
    }
  }
  return buffer;
}

function safeRampParam(param, value, now, tau = 0.08) {
  if (!param) return;
  if (typeof param.setTargetAtTime === 'function') {
    param.setTargetAtTime(value, now, tau);
  } else if (typeof param.setValueAtTime === 'function') {
    param.setValueAtTime(value, now);
  } else {
    param.value = value;
  }
}

function safeLinearRamp(param, value, endTime) {
  if (!param) return;
  if (typeof param.linearRampToValueAtTime === 'function') {
    param.linearRampToValueAtTime(value, endTime);
  } else if (typeof param.setValueAtTime === 'function') {
    param.setValueAtTime(value, endTime);
  } else {
    param.value = value;
  }
}

function safeCancel(param, now) {
  if (param && typeof param.cancelScheduledValues === 'function') {
    param.cancelScheduledValues(now);
  }
}

function playRefereeWhistle(ctx, destination, startTime, duration = 0.38) {
  const oscA = ctx.createOscillator();
  const oscB = ctx.createOscillator();
  const peaLfo = ctx.createOscillator();
  const peaDepth = ctx.createGain();
  const env = ctx.createGain();
  const filter = ctx.createBiquadFilter();

  oscA.type = 'sine';
  oscB.type = 'triangle';
  oscA.frequency.setValueAtTime(2840, startTime);
  oscB.frequency.setValueAtTime(3110, startTime);

  // Pea-whistle trill at 32 Hz
  peaLfo.type = 'sine';
  peaLfo.frequency.setValueAtTime(32, startTime);
  peaDepth.gain.setValueAtTime(95, startTime);
  peaLfo.connect(peaDepth);
  peaDepth.connect(oscA.frequency);

  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(2950, startTime);
  filter.Q.setValueAtTime(3.2, startTime);

  env.gain.setValueAtTime(0.0001, startTime);
  safeLinearRamp(env.gain, 0.24, startTime + 0.025);
  safeLinearRamp(env.gain, 0.20, startTime + Math.max(0.08, duration - 0.06));
  safeLinearRamp(env.gain, 0.0001, startTime + duration);

  oscA.connect(filter);
  oscB.connect(filter);
  filter.connect(env);
  env.connect(destination);

  oscA.start(startTime);
  oscB.start(startTime);
  peaLfo.start(startTime);

  const stopAt = startTime + duration + 0.04;
  oscA.stop(stopAt);
  oscB.stop(stopAt);
  peaLfo.stop(stopAt);
}

function playNoiseBurst(ctx, destination, buffer, {
  startTime,
  attack = 0.12,
  hold = 0.5,
  release = 1.2,
  peakGain = 0.45,
  startFreq = 520,
  peakFreq = 1200,
  endFreq = 420,
  q = 0.9,
} = {}) {
  if (!buffer) return;
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.setValueAtTime(q, startTime);
  filter.frequency.setValueAtTime(startFreq, startTime);
  safeLinearRamp(filter.frequency, peakFreq, startTime + attack + hold * 0.4);
  safeLinearRamp(filter.frequency, endFreq, startTime + attack + hold + release);

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, startTime);
  safeLinearRamp(env.gain, peakGain, startTime + attack);
  safeLinearRamp(env.gain, peakGain * 0.82, startTime + attack + hold);
  safeLinearRamp(env.gain, 0.0001, startTime + attack + hold + release);

  src.connect(filter);
  filter.connect(env);
  env.connect(destination);

  src.start(startTime);
  src.stop(startTime + attack + hold + release + 0.06);
}

function playGoalChantWave(ctx, destination, startTime) {
  // Subtle celebratory stadium chant harmonic pulse (warm low chord swell)
  const freqs = [196, 246.94, 293.66]; // G3 - B3 - D4 stadium horn/chant resonance
  for (let i = 0; i < freqs.length; i += 1) {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freqs[i], startTime);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(480 + i * 90, startTime);

    env.gain.setValueAtTime(0.0001, startTime);
    safeLinearRamp(env.gain, 0.032, startTime + 0.35);
    safeLinearRamp(env.gain, 0.014, startTime + 1.05);
    safeLinearRamp(env.gain, 0.030, startTime + 1.65);
    safeLinearRamp(env.gain, 0.0001, startTime + 2.85);

    osc.connect(filter);
    filter.connect(env);
    env.connect(destination);

    osc.start(startTime);
    osc.stop(startTime + 2.95);
  }
}

export function startMatchAtmosphere({ muted = false, volume = 0.62, audioContext = null } = {}) {
  state.muted = Boolean(muted);
  state.volume = clamp(Number(volume) || 0.62, 0, 1);

  if (state.running && state.ctx) {
    setMatchAtmosphereMuted(state.muted);
    if (typeof state.ctx.resume === 'function' && state.ctx.state === 'suspended') {
      try { state.ctx.resume(); } catch { /* ignore */ }
    }
    return { started: true, audioAvailable: true, muted: state.muted };
  }

  let ctx = audioContext;
  let ownsContext = false;
  if (!ctx) {
    const Ctor = resolveAudioContextCtor();
    if (!Ctor) {
      state.running = true;
      return { started: true, audioAvailable: false, muted: state.muted };
    }
    try {
      ctx = new Ctor();
      ownsContext = true;
    } catch {
      state.running = true;
      return { started: true, audioAvailable: false, muted: state.muted };
    }
  }

  try {
    if (typeof ctx.resume === 'function' && ctx.state === 'suspended') {
      ctx.resume();
    }

    const now = Number(ctx.currentTime) || 0;
    const buffer = createPinkNoiseBuffer(ctx, 3.0);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(state.muted ? 0.0001 : state.volume, now);
    masterGain.connect(ctx.destination);

    const crowdBedGain = ctx.createGain();
    crowdBedGain.gain.setValueAtTime(0.32, now);
    crowdBedGain.connect(masterGain);

    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = buffer;
    noiseSource.loop = true;

    // Dual bandpass filters simulating a full 65,000-seat European stadium bowl
    const lowFilter = ctx.createBiquadFilter();
    lowFilter.type = 'bandpass';
    lowFilter.frequency.setValueAtTime(340, now);
    lowFilter.Q.setValueAtTime(0.75, now);

    const highFilter = ctx.createBiquadFilter();
    highFilter.type = 'bandpass';
    highFilter.frequency.setValueAtTime(1120, now);
    highFilter.Q.setValueAtTime(1.35, now);

    // Subtle organic breathing LFO on crowd presence
    const lfoOsc = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfoOsc.type = 'sine';
    lfoOsc.frequency.setValueAtTime(0.14, now);
    lfoGain.gain.setValueAtTime(95, now);
    lfoOsc.connect(lfoGain);
    lfoGain.connect(highFilter.frequency);

    noiseSource.connect(lowFilter);
    noiseSource.connect(highFilter);
    lowFilter.connect(crowdBedGain);
    highFilter.connect(crowdBedGain);

    noiseSource.start(now);
    lfoOsc.start(now);

    state.ctx = ctx;
    state.ownsContext = ownsContext;
    state.running = true;
    state.masterGain = masterGain;
    state.crowdBedGain = crowdBedGain;
    state.lowFilter = lowFilter;
    state.highFilter = highFilter;
    state.noiseSource = noiseSource;
    state.lfoOsc = lfoOsc;
    state.lfoGain = lfoGain;
    state.pinkNoiseBuffer = buffer;

    return { started: true, audioAvailable: true, muted: state.muted };
  } catch {
    state.running = true;
    return { started: true, audioAvailable: false, muted: state.muted };
  }
}

export function stopMatchAtmosphere() {
  state.running = false;
  try {
    if (state.noiseSource) {
      try { state.noiseSource.stop(); } catch { /* ignore */ }
      try { state.noiseSource.disconnect(); } catch { /* ignore */ }
    }
    if (state.lfoOsc) {
      try { state.lfoOsc.stop(); } catch { /* ignore */ }
      try { state.lfoOsc.disconnect(); } catch { /* ignore */ }
    }
    if (state.lfoGain) try { state.lfoGain.disconnect(); } catch { /* ignore */ }
    if (state.lowFilter) try { state.lowFilter.disconnect(); } catch { /* ignore */ }
    if (state.highFilter) try { state.highFilter.disconnect(); } catch { /* ignore */ }
    if (state.crowdBedGain) try { state.crowdBedGain.disconnect(); } catch { /* ignore */ }
    if (state.masterGain) try { state.masterGain.disconnect(); } catch { /* ignore */ }
    if (state.ctx && state.ownsContext && typeof state.ctx.close === 'function') {
      state.ctx.close();
    }
  } catch {
    // Ignore teardown errors
  }

  state.ctx = null;
  state.ownsContext = false;
  state.masterGain = null;
  state.crowdBedGain = null;
  state.lowFilter = null;
  state.highFilter = null;
  state.noiseSource = null;
  state.lfoOsc = null;
  state.lfoGain = null;
  state.pinkNoiseBuffer = null;
  return { stopped: true };
}

export function setMatchAtmosphereMuted(muted) {
  state.muted = Boolean(muted);
  if (state.ctx && state.masterGain) {
    const now = Number(state.ctx.currentTime) || 0;
    safeCancel(state.masterGain.gain, now);
    safeRampParam(state.masterGain.gain, state.muted ? 0.0001 : state.volume, now, 0.05);
  }
  return { muted: state.muted };
}

export function isMatchAtmosphereMuted() {
  return Boolean(state.muted);
}

export function isMatchAtmosphereRunning() {
  return Boolean(state.running);
}

export function getMatchAtmosphereState() {
  return {
    running: state.running,
    muted: state.muted,
    volume: state.volume,
    audioAvailable: Boolean(state.ctx),
    lastEvent: state.lastEvent,
    eventCount: state.eventCount,
  };
}

export function triggerCrowdEvent(type) {
  const validTypes = ['chance', 'goal', 'whistle', 'card'];
  if (!validTypes.includes(type)) return { triggered: false, type };

  state.lastEvent = type;
  state.eventCount += 1;

  if (!state.running || !state.ctx || !state.masterGain) {
    return { triggered: true, type, synthesized: false };
  }

  try {
    if (typeof state.ctx.resume === 'function' && state.ctx.state === 'suspended') {
      state.ctx.resume();
    }
    const ctx = state.ctx;
    const now = Number(ctx.currentTime) || 0;

    if (type === 'chance') {
      // Rising crowd gasp / anticipation swell
      if (state.crowdBedGain && state.highFilter) {
        safeCancel(state.crowdBedGain.gain, now);
        state.crowdBedGain.gain.setValueAtTime(0.32, now);
        safeLinearRamp(state.crowdBedGain.gain, 0.62, now + 0.45);
        safeLinearRamp(state.crowdBedGain.gain, 0.34, now + 1.45);
      }
      playNoiseBurst(ctx, state.masterGain, state.pinkNoiseBuffer, {
        startTime: now,
        attack: 0.22,
        hold: 0.35,
        release: 0.85,
        peakGain: 0.34,
        startFreq: 750,
        peakFreq: 1750,
        endFreq: 680,
        q: 1.4,
      });
    } else if (type === 'goal') {
      // Explosive stadium roar + crisp referee whistle + celebratory chant wave
      if (state.crowdBedGain) {
        safeCancel(state.crowdBedGain.gain, now);
        state.crowdBedGain.gain.setValueAtTime(0.35, now);
        safeLinearRamp(state.crowdBedGain.gain, 0.85, now + 0.18);
        safeLinearRamp(state.crowdBedGain.gain, 0.72, now + 1.8);
        safeLinearRamp(state.crowdBedGain.gain, 0.34, now + 3.4);
      }
      playNoiseBurst(ctx, state.masterGain, state.pinkNoiseBuffer, {
        startTime: now,
        attack: 0.08,
        hold: 1.65,
        release: 1.75,
        peakGain: 0.62,
        startFreq: 480,
        peakFreq: 1450,
        endFreq: 520,
        q: 0.65,
      });
      playRefereeWhistle(ctx, state.masterGain, now + 0.05, 0.42);
      playGoalChantWave(ctx, state.masterGain, now + 0.28);
    } else if (type === 'whistle') {
      playRefereeWhistle(ctx, state.masterGain, now, 0.38);
    } else if (type === 'card') {
      // Brief crowd jeer / booing low-mid resonant swell
      playNoiseBurst(ctx, state.masterGain, state.pinkNoiseBuffer, {
        startTime: now,
        attack: 0.14,
        hold: 0.42,
        release: 0.75,
        peakGain: 0.36,
        startFreq: 390,
        peakFreq: 260,
        endFreq: 210,
        q: 2.2,
      });
    }
    return { triggered: true, type, synthesized: true };
  } catch {
    return { triggered: true, type, synthesized: false };
  }
}
