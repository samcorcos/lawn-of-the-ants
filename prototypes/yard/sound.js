// Procedural audio only. Uses its own clock and never changes game state.
const soundscape = (() => {
  let ac,
    bus,
    noise,
    timer,
    muted = false,
    paused = false;
  let lastChirp = -20;
  const live = new Set();
  const last = new Map();
  const audible = () => ac && !muted && !paused;

  function play(source, at, end) {
    live.add(source);
    source.onended = () => live.delete(source);
    source.start(at);
    source.stop(end);
  }

  function envelope(at, attack, duration, gain) {
    const e = ac.createGain();
    e.gain.setValueAtTime(0, at);
    e.gain.linearRampToValueAtTime(gain, at + attack);
    e.gain.exponentialRampToValueAtTime(0.00001, at + duration);
    e.connect(bus);
    return e;
  }

  function voice(at, hz, endHz, length, gain, attack = 0.006) {
    const osc = ac.createOscillator();
    osc.frequency.setValueAtTime(hz, at);
    osc.frequency.exponentialRampToValueAtTime(endHz, at + length * 0.7);
    osc.connect(envelope(at, attack, length, gain));
    play(osc, at, at + length);
  }

  // A soft tuned wooden strike, with a shorter, slightly inharmonic overtone.
  function strike(at, hz, gain, length) {
    voice(at, hz * 1.012, hz, length, gain);
    voice(at, hz * 2.79, hz * 2.75, length * 0.32, gain * 0.105, 0.002);
    voice(at, hz * 0.503, hz * 0.5, length * 0.65, gain * 0.19);
  }

  function meadow() {
    if (!audible()) return;
    const at = ac.currentTime + 0.03;
    const rand = Math.random;
    if (at - lastChirp > 13 && rand() < 0.43) {
      lastChirp = at;
      const f = 1640 + rand() * 490;
      voice(at, f, f * 1.42, 0.155, 0.026, 0.036);
      if (rand() > 0.25) voice(at + 0.18, f * 1.31, f * 0.91, 0.21, 0.02, 0.028);
      if (rand() > 0.6) voice(at + 0.43, f * 1.15, f * 1.33, 0.105, 0.012, 0.016);
    } else {
      // Isolated gusts in the grass with gaps of true silence between them.
      const gust = ac.createBufferSource();
      gust.buffer = noise;
      const filter = ac.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 0.95;
      filter.frequency.setValueAtTime(260, at);
      filter.frequency.linearRampToValueAtTime(570 + rand() * 520, at + 0.72);
      filter.frequency.linearRampToValueAtTime(300, at + 2.7);
      gust.connect(filter);
      filter.connect(envelope(at, 0.68, 3, 0.105 + rand() * 0.055));
      play(gust, at, at + 3);
    }
    timer = setTimeout(meadow, 5100 + rand() * 8300);
  }

  function sync() {
    if (!ac) return;
    clearTimeout(timer);
    const now = ac.currentTime;
    bus.gain.setTargetAtTime(audible() ? 0.19 : 0, now, 0.008);
    if (audible()) {
      timer = setTimeout(meadow, 1900 + Math.random() * 3200);
    } else {
      // Cancel future notes in a phrase too, so resuming cannot replay them.
      for (const source of live) source.stop(now + 0.035);
    }
  }

  function start() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    if (!ac) {
      try {
        ac = new Audio();
      } catch {
        return;
      }
      bus = ac.createGain();
      bus.gain.value = 0;
      bus.connect(ac.destination);
      noise = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      sync();
    }
    if (ac.state !== 'running') ac.resume().catch(() => {});
  }

  // Frequencies, spacing, peak level, decay, minimum time between repetitions.
  const cues = {
    mark: [[784], 0.0, 0.17, 0.106, 0.075],
    found: [[659, 988], 0.09, 0.2, 0.36, 0.55],
    brood: [[392, 494], 0.09, 0.18, 0.35, 0.45],
    hatch: [[588, 784, 1175], 0.07, 0.17, 0.31, 0.68],
    warning: [[494, 440, 494], 0.14, 0.27, 0.24, 1.4],
    rival: [[330, 247], 0.13, 0.25, 0.27, 1.1],
    win: [[392, 494, 588, 784, 988, 1175], 0.116, 0.22, 0.82, 1.8],
    loss: [[494, 440, 330, 294], 0.205, 0.19, 0.88, 1.8],
  };

  function cue(name) {
    if (!audible() || !Object.hasOwn(cues, name)) return;
    const [notes, gap, gain, decay, cooldown] = cues[name];
    const at = ac.currentTime + 0.01;
    if (at - (last.get(name) ?? -10) < cooldown) return;
    last.set(name, at);
    notes.forEach((f, i) => strike(at + i * gap, f, gain, decay));
  }

  return {
    start,
    mute(value) {
      if (muted !== !!value) {
        muted = !!value;
        sync();
      }
    },
    pause(value) {
      if (paused !== !!value) {
        paused = !!value;
        sync();
      }
    },
    cue,
  };
})();
