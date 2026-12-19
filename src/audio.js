/**
 * A tiny procedural soundscape for Crestfall. There are no audio files: wind,
 * footsteps, water, bells and chimes are all synthesised with the Web Audio
 * API. The context is created lazily on the first gesture so browsers are
 * happy, and every voice is short-lived, so the graph stays small.
 */
export function createAudio() {
  let ctx = null;
  let master = null;
  let windGain = null;
  let windFilter = null;
  let waterGain = null;
  let brookGain = null;
  let rainGain = null;
  let enabled = true;
  let started = false;
  let nextDrip = 0.35;
  let nextBird = 1.6;
  let nextCricket = 0.8;
  let nextWater = 0.2;
  let nextOwl = 6.5;
  let nextWoodpecker = 4.2;
  let nextCreak = 3.4;
  let nextBridgeCreak = 2.6;
  let nextEagle = 7.5;
  let nextChough = 4.2;
  const listener = { x: 0, z: 0 };

  function makeNoiseBuffer(seconds = 2.2) {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = 0.97 * last + 0.03 * white;
      data[i] = last * 3.1;
    }
    return buffer;
  }

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx;
    }
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    try {
      ctx = new Ctor();
    } catch {
      return null;
    }
    master = ctx.createGain();
    master.gain.value = enabled ? 0.52 : 0;
    master.connect(ctx.destination);

    const noise = makeNoiseBuffer(3.0);

    // Wind: filtered loop, breathing slowly.
    const wind = ctx.createBufferSource();
    wind.buffer = noise;
    wind.loop = true;
    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.value = 380;
    windFilter.Q.value = 0.4;
    windGain = ctx.createGain();
    windGain.gain.value = 0.05;
    wind.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master);
    wind.start();

    // Water: a second, brighter noise bed for the river and Silverfall.
    const water = ctx.createBufferSource();
    water.buffer = noise;
    water.loop = true;
    water.playbackRate.value = 1.7;
    const waterFilter = ctx.createBiquadFilter();
    waterFilter.type = 'bandpass';
    waterFilter.frequency.value = 1700;
    waterFilter.Q.value = 0.8;
    waterGain = ctx.createGain();
    waterGain.gain.value = 0;
    water.connect(waterFilter);
    waterFilter.connect(waterGain);
    waterGain.connect(master);
    water.start();

    // The Whispering Woods brook: a narrow, higher band of water that fades in
    // as the walker approaches the footbridge.
    const brook = ctx.createBufferSource();
    brook.buffer = noise;
    brook.loop = true;
    brook.playbackRate.value = 1.32;
    const brookFilter = ctx.createBiquadFilter();
    brookFilter.type = 'bandpass';
    brookFilter.frequency.value = 1050;
    brookFilter.Q.value = 1.1;
    brookGain = ctx.createGain();
    brookGain.gain.value = 0;
    brook.connect(brookFilter);
    brookFilter.connect(brookGain);
    brookGain.connect(master);
    brook.start();

    // Rain: a high, soft hiss that only opens up when the weather turns.
    const rain = ctx.createBufferSource();
    rain.buffer = noise;
    rain.loop = true;
    rain.playbackRate.value = 2.05;
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'highpass';
    rainFilter.frequency.value = 1100;
    rainFilter.Q.value = 0.5;
    rainGain = ctx.createGain();
    rainGain.gain.value = 0;
    rain.connect(rainFilter);
    rainFilter.connect(rainGain);
    rainGain.connect(master);
    rain.start();

    return ctx;
  }

  function env(node, peak, attack, decay, when = 0) {
    if (!ctx) return;
    const t0 = ctx.currentTime + when;
    node.gain.cancelScheduledValues(t0);
    node.gain.setValueAtTime(0.0001, t0);
    node.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + attack);
    node.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + decay);
  }

  function tone(freq, peak, attack, decay, type = 'sine', when = 0, slide = 0) {
    if (!ctx || !enabled) return;
    const osc = ctx.createOscillator();
    osc.type = type;
    const t0 = ctx.currentTime + when;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t0 + attack + decay);
    const gain = ctx.createGain();
    env(gain, peak, attack, decay, when);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t0);
    osc.stop(t0 + attack + decay + 0.05);
  }

  function noiseBurst(freq, peak, attack, decay, type = 'bandpass', when = 0) {
    if (!ctx || !enabled) return;
    const length = Math.floor(ctx.sampleRate * Math.max(0.05, attack + decay + 0.04));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = 0.9;
    const gain = ctx.createGain();
    env(gain, peak, attack, decay, when);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start(ctx.currentTime + when);
  }

  return {
    start() {
      const c = ensure();
      if (!c) return false;
      started = true;
      return true;
    },
    get started() {
      return started;
    },
    get enabled() {
      return enabled;
    },
    setEnabled(value) {
      enabled = !!value;
      if (!ctx) {
        if (enabled) ensure();
        return;
      }
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.linearRampToValueAtTime(enabled ? 0.52 : 0.0001, now + 0.35);
    },
    toggle() {
      if (!ctx && !enabled) enableFromGesture();
      this.setEnabled(!enabled);
      return enabled;
    },
    step(surface = 'stone', running = false) {
      if (!ctx || !enabled) return;
      const freq = surface === 'grass' ? 620 : surface === 'wood' ? 900 : 1150;
      noiseBurst(freq, running ? 0.09 : 0.055, 0.008, 0.075);
      tone(surface === 'wood' ? 120 : 88, running ? 0.11 : 0.07, 0.005, 0.07, 'sine');
    },
    jump() {
      tone(180, 0.09, 0.01, 0.16, 'triangle', 0, 120);
      noiseBurst(800, 0.05, 0.01, 0.09);
    },
    land(intensity = 0.5) {
      noiseBurst(380, 0.06 + intensity * 0.07, 0.006, 0.11);
      tone(72, 0.08 + intensity * 0.05, 0.006, 0.13, 'sine');
    },
    chime() {
      if (!ctx || !enabled) return;
      tone(523.25, 0.12, 0.02, 0.9, 'sine');
      tone(659.25, 0.09, 0.02, 1.0, 'sine', 0.09);
      tone(783.99, 0.075, 0.02, 1.2, 'sine', 0.18);
    },
    bell() {
      tone(196, 0.13, 0.01, 1.8, 'sine');
      tone(392, 0.06, 0.01, 1.4, 'sine');
      tone(587, 0.03, 0.01, 1.1, 'sine');
    },
    whoosh() {
      noiseBurst(240, 0.12, 0.18, 0.32, 'lowpass');
      tone(110, 0.05, 0.15, 0.3, 'sine', 0, 330);
    },
    click() {
      tone(660, 0.035, 0.004, 0.05, 'triangle');
    },
    update(t, dt, { mood = 'golden', weather = 'clear', player = null } = {}) {
      if (player) {
        listener.x = player.x;
        listener.z = player.z;
      }
      if (!ctx) return;
      const now = ctx.currentTime;
      const night = mood === 'night' ? 1 : mood === 'twilight' ? 0.55 : 0.18;
      // The ridge stands above the treeline, so its wind is colder, higher and
      // more insistent than the breeze in the streets below.
      const ridgeDist = Math.hypot(listener.x - 158, listener.z - 174);
      const ridge = Math.max(0, 1 - ridgeDist / 95);
      const windTarget =
        (weather === 'rain' ? 0.1 : 0.045) + night * 0.015 + ridge * 0.05;
      const gust =
        0.72 +
        0.28 * Math.sin(t * 0.21 + 0.7) +
        0.1 * Math.sin(t * 0.57 + 1.6) +
        ridge * 0.12 * Math.sin(t * 1.7 + 0.3);
      windGain.gain.setTargetAtTime(windTarget * gust, now, 0.8);
      windFilter.frequency.setTargetAtTime(
        300 + night * 260 + (weather === 'rain' ? 180 : 0) + ridge * 260,
        now,
        0.8,
      );

      // Water rises near the river, Silverfall and the woods footbridge; rain
      // swells the beds and lifts the brook's voice.
      const riverDist = Math.abs(listener.z + 118) / 70;
      const fallDist = Math.hypot(listener.x - 118, listener.z + 160) / 80;
      const brookDist = Math.hypot(listener.x + 177.9, listener.z - 61.5) / 22;
      const swell = weather === 'rain' ? 1.28 : 1;
      const water = Math.max(0, 1 - Math.min(riverDist, fallDist)) * 0.09 * swell;
      waterGain.gain.setTargetAtTime(water, now, 0.5);
      const brook = Math.max(0, 1 - brookDist) * (weather === 'rain' ? 0.115 : 0.07);
      brookGain.gain.setTargetAtTime(brook, now, 0.4);
      rainGain.gain.setTargetAtTime(weather === 'rain' ? 0.052 : 0, now, 0.8);

      const inForest =
        listener.x < -145 && listener.x > -245 && listener.z > 0 && listener.z < 124;
      const bridgeDist = Math.hypot(listener.x + 177.9, listener.z - 61.5);

      // Under the canopy, rain gathers and falls in slow, heavy drips.
      if (enabled && weather === 'rain') {
        nextDrip -= dt;
        if (nextDrip <= 0) {
          nextDrip = 0.16 + Math.random() * 0.5;
          const gain = inForest ? 1 : 0.4;
          tone(
            700 + Math.random() * 850,
            (0.003 + Math.random() * 0.004) * gain,
            0.004,
            0.055,
            'sine',
            0,
            -180,
          );
          if (Math.random() < 0.28) {
            tone(390 + Math.random() * 260, 0.0025 * gain, 0.008, 0.09, 'sine', 0.05, -60);
          }
        }
      }

      if (!enabled || weather === 'rain') return;

      // High Peaks: an eagle mews somewhere over the crags while choughs
      // trade bright, clipped calls along the rim.
      if (ridge > 0.12) {
        nextEagle -= dt;
        if (nextEagle <= 0) {
          nextEagle = 9 + Math.random() * 13;
          if (night < 0.55) {
            const gain = ridge * 0.016;
            const f = 1750 + Math.random() * 350;
            tone(f, gain, 0.06, 0.32, 'sine', 0, -440);
            tone(f * 0.72, gain * 0.72, 0.08, 0.48, 'sine', 0.3, -190);
            tone(f * 1.48, gain * 0.26, 0.04, 0.22, 'triangle', 0.02, -280);
          }
        }
        nextChough -= dt;
        if (nextChough <= 0) {
          nextChough = 3.6 + Math.random() * 6.4;
          if (night < 0.65) {
            const gain = ridge * 0.009;
            const calls = 2 + Math.floor(Math.random() * 3);
            for (let i = 0; i < calls; i++) {
              const f = 920 + Math.random() * 240;
              tone(f, gain, 0.012, 0.1, 'triangle', i * 0.17, 150);
              tone(f * 1.22, gain * 0.6, 0.01, 0.075, 'sine', i * 0.17 + 0.03, 40);
            }
          }
        }
      }

      // The living forest: branch creaks, daytime woodpeckers, night owls and
      // the odd complaint from the footbridge planks.
      nextBridgeCreak -= dt;
      if (nextBridgeCreak <= 0) {
        nextBridgeCreak = 4.5 + Math.random() * 6;
        if (bridgeDist < 10) {
          const near = 1 - bridgeDist / 10;
          tone(160 + Math.random() * 30, 0.004 + near * 0.016, 0.02, 0.2, 'triangle', 0, -35);
          noiseBurst(620, 0.003 + near * 0.011, 0.008, 0.1);
        }
      }
      if (inForest) {
        nextCreak -= dt;
        if (nextCreak <= 0) {
          nextCreak = 7 + Math.random() * 9;
          noiseBurst(170 + Math.random() * 120, 0.012, 0.22, 0.5, 'bandpass');
          tone(64 + Math.random() * 24, 0.008, 0.2, 0.5, 'sine');
        }
        nextWoodpecker -= dt;
        if (nextWoodpecker <= 0) {
          nextWoodpecker = 5 + Math.random() * 8;
          if (night < 0.55) {
            const base = 1500 + Math.random() * 700;
            const taps = 5 + Math.floor(Math.random() * 5);
            for (let i = 0; i < taps; i++) {
              noiseBurst(base, 0.014, 0.003, 0.028, 'bandpass', i * 0.082);
            }
          }
        }
        nextOwl -= dt;
        if (nextOwl <= 0) {
          nextOwl = 8 + Math.random() * 10;
          if (night > 0.5) {
            const owlDist = Math.hypot(listener.x + 181, listener.z - 57.6);
            const owlGain = Math.max(0.25, 1 - owlDist / 60);
            const f = 350 + Math.random() * 55;
            tone(f, 0.014 * owlGain, 0.12, 0.6, 'sine', 0, -18);
            tone(f * 0.94, 0.011 * owlGain, 0.14, 0.75, 'sine', 0.75, -22);
            if (Math.random() < 0.4) {
              tone(f * 1.02, 0.007 * owlGain, 0.1, 0.5, 'sine', 1.9, -10);
            }
          }
        }
      }

      nextBird -= dt;
      if (nextBird <= 0) {
        nextBird = 2.2 + Math.random() * 5.5;
        if (night < 0.6) {
          const base = 1500 + Math.random() * 1200;
          tone(base, 0.018, 0.01, 0.09, 'sine', 0, 320);
          tone(base + 180, 0.014, 0.01, 0.08, 'sine', 0.12, -140);
        }
      }
      nextCricket -= dt;
      if (nextCricket <= 0) {
        nextCricket = 0.5 + Math.random() * 0.7;
        if (night > 0.5) {
          tone(2600 + Math.random() * 500, 0.008, 0.005, 0.045, 'square');
          tone(2600 + Math.random() * 500, 0.006, 0.005, 0.04, 'square', 0.08);
        }
      }
    },
  };

  function enableFromGesture() {
    enabled = true;
    const c = ensure();
    if (c && c.state === 'suspended') c.resume().catch(() => {});
  }
}
