// Orchard air, leaf litter, and percussion. All times below are audio-clock times.
function createSoundscape() {
  // Peak, minimum spacing in seconds, [start ms, pitch Hz, tail ms, force, grit].
  const score = {
    select:  [.032, .08, [[0, 910, 49, 1, .3]]],
    move:    [.039, .10, [[0, 814, 38, .6, .8], [23, 539, 71, 1, .4]]],
    food:    [.055, .50, [[0, 660, 115, .8, .18], [90, 990, 202, 1, .11]]],
    deliver: [.038, .85, [[0, 440, 85, .6, .45], [45, 587, 140, 1, .2]]],
    contact: [.082, 1.5, [[0, 698, 92, .9, .38], [80, 698, 96, .8, .27], [156, 1047, 214, 1, .15]]],
    fight:   [.050, .21, [[0, 211, 103, .9, 1.8], [32, 353, 51, .62, 2.2], [61, 166, 108, .6, 1.7]]],
    loss:    [.065, .80, [[0, 330, 175, .8, .55], [124, 220, 286, 1, .27]]],
    grow:    [.053, .75, [[0, 392, 182, .72, .2], [98, 494, 201, .82, .15], [191, 587, 309, 1, .1]]],
    win:     [.081, 3.0, [[0, 294, 389, .7, .3], [137, 440, 366, .75, .22], [267, 587, 494, .9, .13],
                          [427, 740, 501, .77, .12], [604, 880, 832, 1, .09], [609, 294, 901, .8, .15]]],
    retreat: [.062, .40, [[0, 784, 105, .75, .34], [72, 587, 120, .86, .3], [144, 392, 195, 1, .2]]],
    threat:  [.079, 2.5, [[0, 196, 197, 1, .6], [139, 196, 220, .9, .5], [277, 156, 346, 1, .39]]],
  };
  let ctx, bus, leaves, insects, enabled = false, pressure = 0, applied = -1;
  const cache = new Map(), last = new Map(), active = new Set();
  const tau = 2 * Math.PI;
  function percussion([peak, , hits]) {
    const rate = ctx.sampleRate;
    const end = Math.max(...hits.map(([at, , length]) => at + length));
    const buffer = ctx.createBuffer(1, Math.ceil(end * rate / 1000), rate);
    const data = buffer.getChannelData(0);
    for (const [at, hz, length, force, grit] of hits) {
      const offset = Math.floor(at * rate / 1000), n = Math.floor(length * rate / 1000);
      let grain = 0;
      for (let i = 0; i < n; i++) {
        const t = i / rate, age = i / n;
        const phase = tau * hz * (t + .0008 * (1 - Math.exp(-95 * t)));
        const ring = Math.sin(phase) + .39 * Math.sin(2.54 * phase) * Math.exp(-8 * age);
        grain += .46 * (2 * Math.random() - 1 - grain);
        const strike = grain * grit * Math.exp(-112 * t);
        const env = Math.min(1, t * 710, (1 - age) * 24) * Math.exp(-5 * age);
        data[offset + i] += force * env * (ring + strike);
      }
    }
    let max = .01;
    for (const v of data) max = Math.max(max, Math.abs(v));
    for (let i = 0; i < data.length; i++) data[i] *= peak / max;
    return buffer;
  }

  // Independent stereo loops with unrelated periods. Breezes ease in at the
  // seams. Short chirps come in irregular clusters with long gaps between.
  function ambience(chirps) {
    const rate = 24000, n = Math.floor(rate * (chirps ? 21.7 : 7.9));
    const buf = ctx.createBuffer(2, n, rate);
    for (let side = 0; side < 2; side++) {
      const data = buf.getChannelData(side);
      if (chirps) {
        for (const [start, hz, count, ear] of [[1.7, 3160, 4, 1], [2.3, 3180, 3, 1], [11, 2830, 5, 0], [16, 3150, 3, 1]]) {
          for (let j = 0; j < count; j++) {
            const offset = Math.floor(rate * (start + j * .074));
            for (let i = 0; i < rate * .049; i++) {
              const t = i / rate;
              data[offset+i] = (side === ear ? .003 : .0012) * Math.sin(Math.PI * t / .049) ** 2 *
                Math.sin(tau * t * (hz + 1300 * t + j * 7));
            }
          }
        }
      } else {
        let fast = 0, slow = 0, drift = 0;
        for (let i = 0; i < n; i++) {
          const t = i / rate;
          fast += .39 * (Math.random() * 2 - 1 - fast);
          slow += .047 * (fast - slow);
          drift += .012 * (slow - drift);
          const gust = .64 + .25 * Math.sin(t * 1.5 + side) + .11 * Math.sin(t * 6.2 - side);
          const edge = Math.min(1, i / 8000, (n - i) / 8000);
          data[i] = (.014 * (slow - drift) + .003 * (fast - slow)) * gust * edge;
        }
      }
    }
    const src = ctx.createBufferSource(), gain = ctx.createGain();
    src.buffer = buf;
    src.loop = true;
    src.connect(gain).connect(bus);
    src.start();
    return gain.gain;
  }
  function mix(value) {
    pressure = Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
    if (!enabled || Math.abs(pressure - applied) < .01) return;
    applied = pressure;
    const now = ctx.currentTime;
    leaves.setTargetAtTime(.83 + .84 * pressure, now, .5);
    insects.setTargetAtTime(1 - pressure, now, .32);
  }
  function enable(on) {
    if (!on) {
      enabled = false;
      if (!bus || ctx.state === 'closed') return;
      bus.gain.value = 0;
      for (const node of active) node.stop();
      active.clear();
      last.clear();
      ctx.suspend().catch(() => {});
      return;
    }
    try {
      if (!ctx || ctx.state === 'closed') {
        const Device = window.AudioContext || window.webkitAudioContext;
        if (!Device) return;
        ctx = new Device();
        applied = -1;
        enabled = false;
        cache.clear();
        bus = ctx.createGain();
        bus.connect(ctx.destination);
        leaves = ambience(false);
        insects = ambience(true);
      }
      if (!enabled || ctx.state !== 'running') ctx.resume().catch(() => {});
      if (!enabled) {
        enabled = true;
        bus.gain.value = 1;
        mix(pressure);
      }
    } catch { /* No device available. Gameplay continues silently. */ }
  }
  function cue(name, pan = 0) {
    if (!enabled || !Object.hasOwn(score, name) || ctx.state === 'closed') return;
    const phrase = score[name], now = ctx.currentTime;
    if (now - last.get(name) < phrase[1]) return;
    if (name === 'deliver' && pressure > .65) return;
    try {
      if (!cache.has(name)) cache.set(name, percussion(phrase));
      const src = ctx.createBufferSource();
      src.buffer = cache.get(name);
      if (name === 'fight' || name === 'move' || name === 'deliver') {
        src.playbackRate.value = .94 + Math.random() * .12;
      }
      if (ctx.createStereoPanner) {
        const panner = ctx.createStereoPanner();
        panner.pan.value = Number.isFinite(pan) ? .78 * Math.max(-1, Math.min(1, pan)) : 0;
        src.connect(panner).connect(bus);
      } else src.connect(bus);
      src.onended = () => active.delete(src);
      src.start();
      active.add(src);
      last.set(name, now);
    } catch { /* Interrupted output should never block orders. */ }
  }
  return { enable, cue, mix };
}
