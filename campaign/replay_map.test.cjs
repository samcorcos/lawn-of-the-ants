'use strict';
// Build the two offline clients before this test (python3 campaign/build.py).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const vm = require('node:vm');
const src = (name) => readFileSync(resolve(__dirname, name), 'utf8');
const { Tape, ReplayMap } = vm.runInNewContext(
  [src('tape.js'), src('replay_map.js'), '({ Tape, ReplayMap })'].join('\n;\n'),
  { Float32Array },
);

function engine(name, dir) {
  const text = src(resolve(dir, 'target', name + '.html'));
  const bytes = text.match(/atob\('([A-Za-z0-9+/=]+)'\)/)[1];
  return new WebAssembly.Instance(new WebAssembly.Module(Buffer.from(bytes, 'base64'))).exports;
}
const grass = engine('grass', process.env.GRASS_DIR || resolve(__dirname, '../crates/grass'));
const yard = engine('yard', process.env.YARD_DIR || resolve(__dirname, '../prototypes/yard'));

function play(level, orders = {}, bonus = 0) {
  const tape = Tape.create(level, bonus, [0, 4, 9, 14, 7, 7][level]);
  const wasm = level >= 4 ? yard : grass;
  if (level === 5) wasm.reset_planter(tape.seed);
  else if (level === 4) wasm.reset(tape.seed);
  else wasm.reset(level, bonus, tape.seed);
  const positions = new Map();
  while (true) {
    const ptr = wasm.snapshot();
    const state = new Float32Array(wasm.memory.buffer, ptr, level >= 4 ? 6848 : 720);
    if (state[2] || [0, 1, 92, 120, 121, 156, 481, 785].includes(tape.tick))
      positions.set(tape.tick, state.slice());
    if (state[2]) return { tape, wasm, positions };
    const input = orders[tape.tick] || [-1, -1, 0];
    Tape.step(tape, ...input);
    wasm.step(...input);
  }
}

const opening = {
  0: [600, 146, 0],
  150: [170, 266, 0],
  180: [-1, -1, 1],
  210: [-1, -1, 1],
  480: [-1, -1, 9],
  510: [-1, -1, 1],
  540: [-1, -1, 1],
};

// Seed 7. Scout north before asking for fly crews or a planter expedition.
const planter = {
  0: [700, 700, 0],
  30: [-1, -1, 10],
  60: [-1, -1, 12],
  90: [-1, -1, 12],
  120: [1800, 640, 12],
  150: [-1, -1, 12],
  330: [1760, 2100, 0],
  450: [-1, -1, 34],
  540: [1738, 1733, 0],
  570: [-1, -1, 7],
  600: [-1, -1, 5],
  930: [-1, -1, 7],
  990: [-1, -1, 33],
  1290: [-1, -1, 5],
  1400: [-1, -1, 33],
  1800: [-1, -1, 33],
};

// Reference positions come from an uninterrupted run with no replay code.
function check({ tape, wasm, positions }) {
  const original = JSON.stringify(tape);
  const run = ReplayMap.scan(wasm, tape);
  const { events, samples, final } = run;
  assert.deepEqual(final, positions.get(tape.tick));
  assert.deepEqual(ReplayMap.read(wasm, tape.level), final);
  assert.equal(samples.length, Math.ceil(tape.tick / 30) + 1);
  samples.forEach(({ tick }, i) => assert.equal(tick, Math.min(i * 30, tape.tick)));
  assert.equal(events[0].tick, 0);
  assert.equal(events[0].kind, 'start');
  assert.equal(events.at(-1).kind, 'finish');
  assert.equal(events.at(-1).tick, tape.tick);
  assert(events.length <= 15);
  assert(events.every((e, i) => !i || e.tick > events[i - 1].tick));
  assert.equal(new Set(events.map((e) => e.label)).size, events.length);
  // Out-of-order seeks, including before and after a simultaneous input.
  for (const [tick, s] of [...positions].reverse())
    assert.deepEqual(ReplayMap.seek(wasm, tape, tick), s);
  for (const { tick, sugar, protein, broods, workers } of [samples[0], samples.at(-1)]) {
    const s = positions.get(tick);
    assert.deepEqual([sugar, protein, broods, workers], [s[3], s[4], s[7], s[9] - 1]);
  }
  const start = ReplayMap.read(wasm, tape.level);
  assert.deepEqual(ReplayMap.scan(wasm, tape), run);
  assert.deepEqual(start, positions.get(0), 'read() returned borrowed memory');
  assert.deepEqual(final, positions.get(tape.tick));
  assert.equal(JSON.stringify(tape), original);
  return run;
}

test('grass win, brood order and hatch, followed by a different starting bonus', () => {
  const { events, final } = check(play(1, opening));
  assert.equal(final[2], 1);
  const brood = events.filter((e) => e.kind === 'brood');
  assert.equal(brood.length, 2);
  assert.equal(brood[0].tick, 481);
  assert(brood[1].tick > brood[0].tick);
  assert.equal(check(play(2, opening, 2)).samples[0].workers, 8);
});

test('fresh food, a rescue, and a later fatal shortage retain their order', () => {
  const { events, final } = check(play(3, { 1028: [600, 146, 0] }));
  assert.equal(final[2], 3);
  assert(events.some((e) => /Fresh/.test(e.label)));
  const crises = events.filter((e) => e.kind === 'risk' || e.kind === 'recovery');
  assert.equal(crises.map((e) => e.kind).join(','), 'risk,recovery,risk');
});

test('unexplored yard reports no hidden landmarks, even when the rival wins', () => {
  const { events, final } = check(play(4));
  assert.equal(final[2], 4);
  assert.equal(events.map((e) => e.kind).join(','), 'start,finish');
  for (let i = 40; i < 296; i += 16)
    if (!final[i + 4]) assert(final.subarray(i, i + 16).every((x) => x === 0));
});

test('the first daughter nest and delivery survive a crowded timeline', () => {
  const { events, final } = check(play(5, planter));
  assert.equal(final[553], 3);
  assert(final[558] > 0);
  const founding = events.filter((e) => e.kind === 'founding');
  assert.equal(founding.length, 3);
  assert.equal(founding[0].tick, 451);
  assert.equal(founding[1].tick, Math.round(final[557] * 30));
  assert(founding[2].tick > founding[1].tick);
});

test('an order denied up front costs nothing, a failed expedition loses provisions', () => {
  const attempt = play(5, {
    ...planter,
    0: [700, 700, 34],
    450: [-1, -1, 0],
    900: [-1, -1, 35],
  });
  const { events, final } = check(attempt);
  assert.equal(attempt.positions.get(0)[3], attempt.positions.get(1)[3]);
  assert.equal(final[559], 1);
  assert.equal(final[557], 0);
  const founding = events.filter((e) => e.kind === 'founding');
  assert.equal(founding.length, 1);
  assert.equal(founding[0].tick, 901);
  assert(events.some((e) => e.kind === 'risk' && /turned back/.test(e.label)));
});

test('invalid, unfinished and overlong recordings cannot masquerade as complete races', () => {
  const { tape } = play(1, opening);
  for (const tick of [-1, 1.5, NaN, tape.tick + 1])
    assert.throws(() => ReplayMap.seek(grass, tape, tick), /Invalid/);
  assert.throws(() => ReplayMap.scan(grass, { ...tape, seed: -1 }), /Invalid/);
  assert.throws(() => ReplayMap.scan(grass, { ...tape, tick: tape.tick - 1 }), /unfinished/);
  const long = { ...tape, tick: tape.tick + 1 };
  assert.throws(() => ReplayMap.scan(grass, long), /ended early/);
  assert.throws(() => ReplayMap.seek(grass, long, long.tick), /ended early/);
});
