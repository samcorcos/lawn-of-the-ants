'use strict';

// Ticks describe states, not inputs. Tick 0 is the opening position and
// command t first appears in the position at t + 1. Requires tape.js.
const ReplayMap = (() => {
  const Hz = 30;
  const food = ['Clover', 'Plum', 'Fly', 'Caterpillar'];
  const results = [
    '',
    'Your colony won',
    'Dusk fell before the targets were met',
    'Your colony starved',
    'The reds won',
    'Both colonies tied',
  ];

  function view(wasm, level) {
    // Rust may grow memory during snapshot(). The yard bridge already masks
    // unexplored ground and enemy activity. Both sides are visible on grass.
    const ptr = wasm.snapshot();
    const s = new Float32Array(wasm.memory.buffer, ptr, level < 4 ? 720 : 6848);
    if (s[20] !== level) throw new RangeError('Wrong replay mission');
    return s;
  }

  function read(wasm, level) {
    return view(wasm, level).slice();
  }

  function replay(wasm, tape, end, visit) {
    if (!Tape.validate(tape) || !Number.isInteger(end) || end < 0 || end > tape.tick)
      throw new RangeError('Invalid replay or tick');
    const { level, bonus, seed, commands } = tape;
    if (level < 4) wasm.reset(level, bonus, seed);
    else if (level === 4) wasm.reset(seed);
    else wasm.reset_planter(seed);

    let next = 0;
    for (let tick = 0; ; ++tick) {
      // Both engines freeze the clock at the first terminal state. A direct
      // seek needs only the final snapshot, even for an overlong recording.
      if (visit || tick === end) {
        const s = view(wasm, level);
        if (Math.round(s[0] * Hz) !== tick || (s[2] && tick < end))
          throw new RangeError('Replay ended early');
        if (visit) visit(tick, s);
        if (tick === end) return s.slice();
      }
      const row = commands[next];
      if (row && row[0] === tick) {
        wasm.step(row[1], row[2], row[3]);
        ++next;
      } else wasm.step(-1, -1, 0);
    }
  }

  function seek(wasm, tape, tick) {
    return replay(wasm, tape, tick);
  }

  function scan(wasm, tape) {
    const samples = [];
    const discoveries = new Map();
    const candidates = [];
    // Save only the player's counters, patch rows and own expedition status.
    // Never rely on a borrowed Rust buffer surviving another step.
    const old = new Float32Array(560);
    let emptySince = null;
    let longestShortage = null;
    function visit(tick, s) {
      // Match the discovery order used to number trails in the live client.
      if (tape.level >= 4)
        for (let site = 0; site < 16; site++) {
          if (s[44 + site * 16] && !discoveries.has(site)) discoveries.set(site, tick);
        }
      if (tick % Hz === 0 || tick === tape.tick) {
        // The adult count includes the scout, who cannot be assigned to a crew.
        samples.push({ tick, sugar: s[3], protein: s[4], broods: s[7], workers: s[9] - 1 });
      }
      if (tick) observe(tick, s);
      else candidates.push({ tick, kind: 'start', label: 'The race began', rank: 10 });
      old.set(s.subarray(0, tape.level >= 4 ? 296 : 104));
      if (tape.level === 5) old.set(s.subarray(553, 560), 553);
    }

    function observe(tick, s) {
      const add = (kind, label, rank) => candidates.push({ tick, kind, label, rank });
      if (s[2]) add('finish', results[s[2]], 10);
      if (s[12] && !old[12])
        add('brood', `Brood ${s[7] + 1} cost ${s[15]} sugar and ${s[16]} protein`, s[7] ? 4 : 7);
      if (s[7] > old[7]) add('brood', `Brood ${s[7]} hatched · two new workers`, 8);

      if (tape.level === 5) {
        // Dispatch may pass straight through gathering into the march.
        if (!old[553] && s[553]) add('founding', `You committed ${s[563]} workers to a new nest`, 8);
        if (s[553] === 3 && old[553] !== 3) add('founding', 'The daughter nest was founded', 9);
        if (s[559] > old[559])
          add('risk', `The crew turned back without its ${s[560]} sugar and ${s[561]} protein`, 9);
        if (!old[558] && s[558]) add('founding', 'First food reached the daughter nest', 7);
      }
      if (old[3] && !s[3]) emptySince = tick;
      if (emptySince !== null && s[3]) {
        const duration = tick - emptySince;
        if (!longestShortage || duration > longestShortage.duration)
          longestShortage = { start: emptySince, end: tick, duration };
        emptySince = null;
      }
      if (!old[25] && s[25]) add('food', 'First sugar reached home', 7);
      if (!old[26] && s[26]) add('food', 'First protein reached home', 7);
      for (const [i, nutrient] of [
        [3, 'sugar'],
        [4, 'protein'],
      ]) {
        if (s[i + 2] && old[i] < s[i + 2] && s[i] >= s[i + 2])
          add('food', `You reached the ${nutrient} target`, 3);
        if (old[i] >= s[i + 2] && s[i] < s[i + 2])
          add('risk', `You fell below the ${nutrient} target`, 4);
      }

      const yard = tape.level >= 4;
      for (let i = 0; i < (yard ? 16 : 4); ++i) {
        const r = 40 + 16 * i;
        if (yard && (!s[r + 4] || !s[r + 11])) continue; // Hidden or remembered only.
        const type = yard ? s[r + 10] : i;
        if (!type) continue; // Clover repeatedly runs dry and regrows.
        if (!old[r + 2] && s[r + 2]) {
          if (yard) add('food', `${food[type]} spotted`, 2);
          else add('food', type === 1 ? 'Fresh plum appeared' : 'Fresh insects appeared', 3);
        }
        if (old[r + 2] && !s[r + 2] && s[r + 5]) {
          const crew = s[r + 5];
          add('risk', `${food[type]} depleted · ${crew} still assigned`, 5);
        }
      }
    }

    const final = replay(wasm, tape, tape?.tick, visit);
    if (!final[2]) throw new RangeError('Replay is unfinished');
    // Keep one complete rescue together and separately flag any final shortage.
    if (longestShortage) {
      const { start, end } = longestShortage;
      candidates.push({ tick: start, kind: 'risk', label: 'The pantry ran out of sugar', rank: 9 });
      candidates.push({ tick: end, kind: 'recovery', label: 'Sugar arrived in time', rank: 9 });
    }
    if (emptySince !== null)
      candidates.push({
        tick: emptySince,
        kind: 'risk',
        label: longestShortage ? 'Sugar ran out again' : 'The pantry ran out of sugar',
        rank: 9,
      });
    const events = [];
    for (const { tick, label, kind, rank } of candidates.sort((a, b) => b.rank - a.rank)) {
      if (events.some((e) => e.label === label || Math.abs(e.tick - tick) < (rank < 6 ? Hz : 1)))
        continue;
      events.push({ tick, label, kind });
      if (events.length === 15) break;
    }
    events.sort((a, b) => a.tick - b.tick);
    return { events, samples, final, discoveries };
  }

  return { read, scan, seek };
})();
