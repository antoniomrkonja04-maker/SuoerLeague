// Procedural Stadium Walkout Web Audio Synthesizer (Zero External Assets)
// Multi-layered cinema-grade synth: sub-bass heartbeats, hydraulic blast doors,
// pressurized pyro crackle, escalating clue impacts, and stadium brass + crowd roar.

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function createStereoPinkNoiseBuffer(ctx, durationSec = 2.6) {
  const sampleRate = Math.max(8000, Number(ctx.sampleRate) || 44100);
  const length = Math.max(2048, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(2, length, sampleRate);

  let seed = 0x21fa9001;
  const nextRand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };

  for (let ch = 0; ch < 2; ch += 1) {
    const out = buffer.getChannelData(ch);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i += 1) {
      const white = nextRand();
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.055;
      b6 = white * 0.115926;
    }
    const fadeLen = Math.min(1024, Math.floor(length * 0.06));
    for (let i = 0; i < fadeLen; i += 1) {
      const t = i / fadeLen;
      out[length - fadeLen + i] = out[length - fadeLen + i] * (1 - t) + out[i] * t;
    }
  }
  return buffer;
}

function createWhiteNoiseBuffer(ctx, durationSec = 1.4) {
  const sampleRate = Math.max(8000, Number(ctx.sampleRate) || 44100);
  const length = Math.max(1024, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const out = buffer.getChannelData(0);
  let seed = 0x7310beef;
  for (let i = 0; i < length; i += 1) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    out[i] = (seed / 0xffffffff) * 2 - 1;
  }
  return buffer;
}

export function createWalkoutAudioKit(initialMuted = false) {
  let ctx = null;
  let master = null;
  let compressor = null;
  let muted = Boolean(initialMuted);
  let destroyed = false;

  let pinkBuf = null;
  let whiteBuf = null;

  // Persistent stadium crowd bed nodes
  let crowdSrc = null;
  let crowdLow = null;
  let crowdMid = null;
  let crowdGain = null;
  let crowdLfo = null;
  let crowdLfoGain = null;

  const activeNodes = new Set();

  const safe = (fn) => {
    if (destroyed || !ctx) return;
    try {
      fn();
    } catch {
      // Audio playback is optional; never break walkout flow
    }
  };

  try {
    const Ctor = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (Ctor) {
      ctx = new Ctor();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.48;

      if (typeof ctx.createDynamicsCompressor === 'function') {
        compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = -10;
        compressor.knee.value = 14;
        compressor.ratio.value = 4;
        compressor.attack.value = 0.004;
        compressor.release.value = 0.18;
        master.connect(compressor);
        compressor.connect(ctx.destination);
      } else {
        master.connect(ctx.destination);
      }
    }
  } catch {
    ctx = null;
  }

  const ensurePink = () => {
    if (!pinkBuf && ctx) pinkBuf = createStereoPinkNoiseBuffer(ctx, 2.8);
    return pinkBuf;
  };

  const ensureWhite = () => {
    if (!whiteBuf && ctx) whiteBuf = createWhiteNoiseBuffer(ctx, 1.5);
    return whiteBuf;
  };

  const trackNode = (node, stopAt) => {
    activeNodes.add(node);
    if (typeof node.onended !== 'undefined') {
      node.onended = () => {
        activeNodes.delete(node);
        try {
          node.disconnect();
        } catch {
          // ignore
        }
      };
    }
    if (typeof stopAt === 'number' && typeof node.stop === 'function') {
      node.stop(stopAt);
    }
  };

  const ensureCrowdBed = () => safe(() => {
    if (crowdSrc) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = ensurePink();
    src.loop = true;

    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.setValueAtTime(240, now);
    low.Q.value = 0.7;

    const mid = ctx.createBiquadFilter();
    mid.type = 'peaking';
    mid.frequency.setValueAtTime(920, now);
    mid.Q.value = 0.95;
    mid.gain.setValueAtTime(4.5, now);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);

    // Organic crowd swell shimmer LFO
    const lfo = ctx.createOscillator();
    const lfoG = ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(0.32, now);
    lfoG.gain.setValueAtTime(0.035, now);
    lfo.connect(lfoG);
    lfoG.connect(g.gain);

    src.connect(low);
    low.connect(mid);
    mid.connect(g);
    g.connect(master);

    src.start(now);
    lfo.start(now);

    crowdSrc = src;
    crowdLow = low;
    crowdMid = mid;
    crowdGain = g;
    crowdLfo = lfo;
    crowdLfoGain = lfoG;
  });

  const rampCrowd = (targetGain, targetCutoff, timeConstant = 0.35) => safe(() => {
    ensureCrowdBed();
    if (!crowdGain || !crowdLow) return;
    const now = ctx.currentTime;
    crowdGain.gain.setTargetAtTime(clamp(targetGain, 0.0001, 0.95), now, timeConstant);
    crowdLow.frequency.setTargetAtTime(clamp(targetCutoff, 140, 4800), now, timeConstant);
  });

  const playSubPulse = (startAt, f0, f1, dur, gain, wave = 'sine') => safe(() => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(f0, startAt);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), startAt + dur);

    g.gain.setValueAtTime(0.0001, startAt);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, gain), startAt + Math.min(0.018, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, startAt + dur);

    osc.connect(g);
    g.connect(master);
    osc.start(startAt);
    trackNode(osc, startAt + dur + 0.05);
  });

  const playNoiseSweep = (startAt, {
    useWhite = false,
    filterType = 'bandpass',
    f0 = 600,
    f1 = 2400,
    q = 1.0,
    dur = 0.6,
    gain = 0.4,
    attackFrac = 0.22,
  }) => safe(() => {
    const src = ctx.createBufferSource();
    src.buffer = useWhite ? ensureWhite() : ensurePink();
    src.loop = dur > 1.2;

    const filt = ctx.createBiquadFilter();
    filt.type = filterType;
    filt.Q.setValueAtTime(q, startAt);
    filt.frequency.setValueAtTime(Math.max(30, f0), startAt);
    filt.frequency.exponentialRampToValueAtTime(Math.max(30, f1), startAt + dur);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, startAt);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, gain), startAt + Math.max(0.01, dur * attackFrac));
    g.gain.exponentialRampToValueAtTime(0.0001, startAt + dur);

    src.connect(filt);
    filt.connect(g);
    g.connect(master);

    src.start(startAt);
    trackNode(src, startAt + dur + 0.06);
  });

  const playResonantTone = (startAt, freq, {
    type = 'sawtooth',
    detuneCents = 0,
    filterStart = 2200,
    filterEnd = 420,
    dur = 0.9,
    attack = 0.02,
    gain = 0.16,
  }) => safe(() => {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startAt);
    if (detuneCents) osc.detune.setValueAtTime(detuneCents, startAt);

    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.Q.setValueAtTime(1.4, startAt);
    filt.frequency.setValueAtTime(Math.max(60, filterStart), startAt);
    filt.frequency.exponentialRampToValueAtTime(Math.max(60, filterEnd), startAt + dur);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, startAt);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, gain), startAt + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, startAt + dur);

    osc.connect(filt);
    filt.connect(g);
    g.connect(master);

    osc.start(startAt);
    trackNode(osc, startAt + dur + 0.05);
  });

  /* ------------------------------------------------------------------ Act Soundscapes */

  const triggerTunnel = () => safe(() => {
    const now = ctx.currentTime;
    // Muffled distant stadium rumble behind the sealed doors
    rampCrowd(0.11, 250, 0.3);

    // Low dark stadium tunnel drone (D1 + A1)
    playResonantTone(now, 36.71, {
      type: 'sawtooth',
      filterStart: 150,
      filterEnd: 320,
      dur: 1.55,
      attack: 0.25,
      gain: 0.22,
    });
    playResonantTone(now, 55.0, {
      type: 'triangle',
      detuneCents: 6,
      filterStart: 220,
      filterEnd: 420,
      dur: 1.55,
      attack: 0.35,
      gain: 0.14,
    });

    // Tense sub-bass heartbeat double-pulses (lub-dub)
    const beats = [
      { offset: 0.04, f0: 66, f1: 32, dur: 0.22, g: 0.52 },
      { offset: 0.26, f0: 54, f1: 29, dur: 0.26, g: 0.38 },
      { offset: 0.72, f0: 70, f1: 33, dur: 0.22, g: 0.62 },
      { offset: 0.94, f0: 58, f1: 30, dur: 0.26, g: 0.44 },
      { offset: 1.28, f0: 76, f1: 34, dur: 0.18, g: 0.68 },
    ];
    for (const b of beats) {
      playSubPulse(now + b.offset, b.f0, b.f1, b.dur, b.g, 'sine');
    }

    // Subtle corridor air rush as camera accelerates
    playNoiseSweep(now, {
      filterType: 'lowpass',
      f0: 120,
      f1: 680,
      q: 0.65,
      dur: 1.4,
      gain: 0.28,
      attackFrac: 0.65,
    });
  });

  const triggerDoors = () => safe(() => {
    const now = ctx.currentTime;

    // 1. Heavy metallic hydraulic latch release clang
    const clangPartials = [
      { freq: 342, gain: 0.16, dur: 0.24 },
      { freq: 794, gain: 0.12, dur: 0.18 },
      { freq: 1380, gain: 0.09, dur: 0.14 },
      { freq: 2260, gain: 0.06, dur: 0.10 },
    ];
    for (const part of clangPartials) {
      playResonantTone(now, part.freq, {
        type: 'square',
        filterStart: part.freq * 2.1,
        filterEnd: part.freq * 0.8,
        dur: part.dur,
        attack: 0.004,
        gain: part.gain,
      });
    }

    // 2. Mechanical hydraulic slide rumble & deep bass boom
    playSubPulse(now + 0.04, 92, 26, 0.95, 0.88, 'sine');
    playSubPulse(now + 0.04, 128, 42, 0.45, 0.34, 'triangle');

    // 3. Pressurized pneumatic steam hiss erupting from door seam
    playNoiseSweep(now + 0.02, {
      useWhite: true,
      filterType: 'bandpass',
      f0: 3600,
      f1: 880,
      q: 1.35,
      dur: 0.88,
      gain: 0.32,
      attackFrac: 0.08,
    });
    playNoiseSweep(now + 0.08, {
      useWhite: false,
      filterType: 'highpass',
      f0: 1400,
      f1: 520,
      q: 0.7,
      dur: 0.95,
      gain: 0.22,
      attackFrac: 0.15,
    });

    // 4. Swelling filtered stadium crowd roar as doors part into the arena
    rampCrowd(0.52, 2250, 0.42);
  });

  const triggerFlares = () => safe(() => {
    const now = ctx.currentTime;

    // Pressurized pyro ignition punch + ascending jet whoosh
    playSubPulse(now, 152, 54, 0.24, 0.56, 'triangle');
    playNoiseSweep(now, {
      useWhite: false,
      filterType: 'bandpass',
      f0: 340,
      f1: 4200,
      q: 0.8,
      dur: 1.15,
      gain: 0.42,
      attackFrac: 0.14,
    });
    playNoiseSweep(now + 0.12, {
      useWhite: true,
      filterType: 'highpass',
      f0: 2600,
      f1: 5400,
      q: 0.9,
      dur: 1.35,
      gain: 0.2,
      attackFrac: 0.2,
    });

    // Deterministic staggered pyro spark crackle bursts
    let seed = 0x91f1a3;
    const nextR = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };
    for (let i = 0; i < 14; i += 1) {
      const tOff = 0.06 + i * 0.095 + nextR() * 0.04;
      const cf = 3200 + nextR() * 4400;
      playNoiseSweep(now + tOff, {
        useWhite: true,
        filterType: 'bandpass',
        f0: cf,
        f1: cf * 0.65,
        q: 2.2,
        dur: 0.032 + nextR() * 0.028,
        gain: 0.16 + nextR() * 0.14,
        attackFrac: 0.15,
      });
    }
  });

  const triggerClueImpact = (stepIndex) => safe(() => {
    const now = ctx.currentTime;
    // Escalating resonant pitch intervals across Nation (0) -> Position (1) -> Club (2)
    const configs = [
      { sub0: 98, sub1: 38, notes: [146.83, 220.0], shimmer: 587.33, crowd: 0.54, cut: 2350 },
      { sub0: 114, sub1: 44, notes: [174.61, 261.63], shimmer: 698.46, crowd: 0.60, cut: 2650 },
      { sub0: 132, sub1: 48, notes: [220.0, 329.63, 440.0], shimmer: 880.0, crowd: 0.68, cut: 3000 },
    ];
    const cfg = configs[clamp(stepIndex, 0, 2)];

    // Heavy broadcast slam sub-impact
    playSubPulse(now, cfg.sub0, cfg.sub1, 0.42, 0.78, 'sine');
    playSubPulse(now, cfg.sub0 * 1.45, cfg.sub1 * 1.3, 0.16, 0.28, 'triangle');

    // Resonant cinematic brass/pad interval hit
    for (const n of cfg.notes) {
      playResonantTone(now, n, {
        type: 'sawtooth',
        detuneCents: -6,
        filterStart: 2400,
        filterEnd: 380,
        dur: 0.85,
        attack: 0.012,
        gain: 0.11,
      });
      playResonantTone(now, n, {
        type: 'sawtooth',
        detuneCents: 6,
        filterStart: 2200,
        filterEnd: 360,
        dur: 0.85,
        attack: 0.012,
        gain: 0.11,
      });
    }

    // Crisp metallic broadcast chime overtone + transient air snap
    playResonantTone(now, cfg.shimmer, {
      type: 'triangle',
      filterStart: 4200,
      filterEnd: 900,
      dur: 0.52,
      attack: 0.005,
      gain: 0.12,
    });
    playNoiseSweep(now, {
      useWhite: true,
      filterType: 'highpass',
      f0: 2400,
      f1: 5800,
      q: 0.8,
      dur: 0.16,
      gain: 0.2,
      attackFrac: 0.1,
    });

    rampCrowd(cfg.crowd, cfg.cut, 0.25);
  });

  const triggerReveal = () => safe(() => {
    const now = ctx.currentTime;

    // 1. Monumental Hero Card Slam sub-drop
    playSubPulse(now, 108, 25, 1.35, 0.94, 'sine');
    playSubPulse(now, 164, 48, 0.26, 0.36, 'triangle');
    playNoiseSweep(now, {
      useWhite: true,
      filterType: 'lowpass',
      f0: 4600,
      f1: 220,
      q: 0.65,
      dur: 0.95,
      gain: 0.44,
      attackFrac: 0.04,
    });

    // 2. Triumphant warm stadium synth brass chord (Heroic D Major 9 voicing)
    const chord = [
      { freq: 73.42, gain: 0.14 },  // D2 bass foundation
      { freq: 110.0, gain: 0.12 },  // A2 fifth
      { freq: 146.83, gain: 0.14 }, // D3 root
      { freq: 185.0, gain: 0.12 },  // F#3 major third
      { freq: 220.0, gain: 0.13 },  // A3 fifth
      { freq: 293.66, gain: 0.12 }, // D4 octave shine
      { freq: 329.63, gain: 0.08 }, // E4 heroic ninth
    ];

    for (let i = 0; i < chord.length; i += 1) {
      const voice = chord[i];
      for (const detune of [-7, 7]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(voice.freq, now);
        osc.detune.setValueAtTime(detune, now);

        const filt = ctx.createBiquadFilter();
        filt.type = 'lowpass';
        filt.Q.setValueAtTime(1.15, now);
        // Classic warm brass swell filter envelope
        filt.frequency.setValueAtTime(340, now);
        filt.frequency.exponentialRampToValueAtTime(3100, now + 0.18);
        filt.frequency.exponentialRampToValueAtTime(1150, now + 2.3);

        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.exponentialRampToValueAtTime(voice.gain * 0.55, now + 0.065);
        g.gain.setValueAtTime(voice.gain * 0.48, now + 1.1);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 2.45);

        osc.connect(filt);
        filt.connect(g);
        g.connect(master);

        osc.start(now);
        trackNode(osc, now + 2.52);
      }
    }

    // 3. Roaring stadium crowd peak
    rampCrowd(0.82, 3400, 0.18);
  });

  const triggerSettle = () => safe(() => {
    // Relax stadium roar into warm celebratory arena hum
    rampCrowd(0.24, 1150, 0.75);
  });

  return {
    resume() {
      safe(() => {
        if (ctx.state === 'suspended') {
          ctx.resume?.();
        }
      });
    },

    setMuted(v) {
      muted = Boolean(v);
      safe(() => {
        master.gain.setTargetAtTime(muted ? 0 : 0.48, ctx.currentTime, 0.025);
      });
    },

    isMuted() {
      return muted;
    },

    onAct(act) {
      if (destroyed) return;
      if (act === 'tunnel') triggerTunnel();
      else if (act === 'doors') triggerDoors();
      else if (act === 'nation') triggerClueImpact(0);
      else if (act === 'position' || act === 'pos') triggerClueImpact(1);
      else if (act === 'club') triggerClueImpact(2);
      else if (act === 'reveal') triggerReveal();
      else if (act === 'settle') triggerSettle();
    },

    playFlares() {
      if (destroyed) return;
      triggerFlares();
    },

    destroy() {
      if (destroyed) return;
      destroyed = true;
      for (const node of activeNodes) {
        try {
          node.stop?.();
          node.disconnect?.();
        } catch {
          // ignore
        }
      }
      activeNodes.clear();
      for (const n of [crowdSrc, crowdLfo, crowdLfoGain, crowdLow, crowdMid, crowdGain, master, compressor]) {
        try {
          n?.stop?.();
          n?.disconnect?.();
        } catch {
          // ignore
        }
      }
      crowdSrc = null;
      crowdLfo = null;
      try {
        ctx?.close?.();
      } catch {
        // ignore
      }
      ctx = null;
    },
  };
}
