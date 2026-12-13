// Silent until unlock() is called from an input gesture. No idle or step sounds.
function makeFieldAudio() {
  // Peak per cue, minimum repeat interval, then the strikes in each phrase.
  // Each strike gives its onset (ms), pitch (Hz), decay (ms) and relative force.
  const phrases = {
    order: [
      0.044,
      0.06,
      [
        [0, 930, 33, 0.7],
        [23, 630, 49, 1],
      ],
    ],
    sighting: [
      0.071,
      0.55,
      [
        [0, 880, 92, 0.8],
        [77, 1175, 126, 1],
      ],
    ],
    blocked: [
      0.063,
      0.35,
      [
        [0, 294, 111, 1],
        [89, 247, 112, 0.85],
      ],
    ],
    hatch: [
      0.076,
      0.23,
      [
        [0, 1100, 38, 0.5],
        [31, 523, 215, 0.8],
        [123, 784, 294, 1],
      ],
    ],
    win: [
      0.084,
      0.75,
      [
        [0, 392, 330, 0.8],
        [110, 523, 405, 0.85],
        [239, 659, 505, 1],
      ],
    ],
    loss: [
      0.075,
      0.75,
      [
        [0, 392, 300, 0.8],
        [138, 311, 330, 0.85],
        [278, 196, 436, 1],
      ],
    ],
  };
  const samples = new Map(),
    last = new Map(),
    playing = new Set();
  let ctx,
    muted = false;

  function unlock() {
    if (muted || globalThis.navigator?.userActivation?.isActive === false) return;
    try {
      const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!Context) return;
      if (!ctx || ctx.state === 'closed') {
        ctx = new Context();
        last.clear();
        samples.clear();
      }
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
    } catch {
      /* Audio is optional. */
    }
  }

  function synthesize([peak, , strikes]) {
    const rate = ctx.sampleRate;
    const ms = Math.max(...strikes.map(([at, , length]) => at + length));
    const buffer = ctx.createBuffer(1, Math.ceil((rate * ms) / 1000), rate);
    const data = buffer.getChannelData(0);
    // A seed shell cracks on impact. The higher, slightly inharmonic partials
    // fade first, leaving a soft woody resonance on the longer notes.
    let seed = 13,
      low = 0;
    for (const [at, hz, length, force] of strikes) {
      const offset = Math.floor((rate * at) / 1000);
      for (let i = 0; i < (rate * length) / 1000; i++) {
        const t = i / rate,
          age = (t * 1000) / length;
        const phase = 2 * Math.PI * hz * t;
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const previous = low;
        low += 0.32 * (seed / 2147483648 - 1 - low);
        const crack = (low - previous) * Math.exp(-t * 190);
        const tone = Math.sin(phase) + 0.4 * Math.sin(2.46 * phase) * Math.exp(-9 * age);
        const envelope = Math.min(1, t * 650, (1 - age) * 20) * Math.exp(-5 * age);
        data[offset + i] += force * envelope * (tone + crack * (length < 60 ? 4 : 1));
      }
    }
    let max = 0;
    for (const v of data) max = Math.max(max, Math.abs(v));
    for (let i = 0; i < data.length; i++) data[i] *= peak / max;
    return buffer;
  }

  function play(name, pan = 0) {
    if (!ctx || muted || ctx.state === 'closed' || !Object.hasOwn(phrases, name)) return;
    const phrase = phrases[name],
      now = ctx.currentTime;
    if (now - last.get(name) < phrase[1]) return;
    try {
      if (!samples.has(name)) samples.set(name, synthesize(phrase));
      const source = ctx.createBufferSource();
      source.buffer = samples.get(name);
      if (ctx.createStereoPanner) {
        const panner = ctx.createStereoPanner();
        panner.pan.value = Number.isFinite(pan) ? Math.max(-1, Math.min(1, pan)) * 0.75 : 0;
        source.connect(panner).connect(ctx.destination);
      } else source.connect(ctx.destination);
      source.onended = () => playing.delete(source);
      source.start();
      playing.add(source);
      last.set(name, now);
    } catch {
      /* Interrupted device or unsupported audio graph. */
    }
  }

  function mute(value) {
    muted = !!value;
    if (!muted) return;
    for (const source of playing) {
      try {
        source.stop();
      } catch {
        /* Already stopped. */
      }
    }
    playing.clear();
    last.clear();
  }

  return { unlock, play, mute };
}
