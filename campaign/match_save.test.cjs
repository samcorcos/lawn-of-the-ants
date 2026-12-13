'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, existsSync } = require('node:fs');
const vm = require('node:vm');
const { resolve } = require('node:path');
const key = 'lawn.skirmish.v3';
const source = ['tape.js', 'match_save.js'].map((f) => readFileSync(__dirname + '/' + f, 'utf8')).join('\n');
const slot = new Map();
function setup(store = slot) {
  store.clear();
  const localStorage = {
    getItem(k) { return store.get(k) ?? null; },
    setItem(k, v) { store.set(k, v); },
    removeItem(k) { store.delete(k); },
  };
  const [Tape, MatchSave] = vm.runInNewContext(source + '\n[Tape, MatchSave]', { localStorage });
  return { Tape, MatchSave, localStorage, tape: Tape.create(5, 0, 26) };
}
function view(tick = 0) {
  // An iframe's typed array lives in a different realm from the host.
  const s = new Float32Array(new ArrayBuffer(6850 * 4), 4, 6848);
  s[20] = 5;
  s[30] = tick;
  s[552] = 1;
  return s;
}

test('slot saves pending orders and camera apart from campaign data and isolates returned copies', () => {
  const { Tape, MatchSave, tape } = setup();
  slot.set('lawn.expedition.1', 'keep');
  assert.equal(MatchSave.load(), null);
  const details = { cam: { x: 37, y: 80, z: 2 }, route: { points: [[999, 626]], inFlight: true } };
  const saved = MatchSave.write(tape, details, view(), null);
  Tape.step(tape, 14, 41, 34);
  details.route.points.pop();
  assert.equal(saved.tape.tick, 0);
  assert.equal(saved.details.route.points.length, 1);
  assert.deepEqual(MatchSave.load(), saved);
  assert.equal(saved.raw, slot.get(key));
  assert.equal(saved.raw.length < 500, true);
  const next = MatchSave.write(tape, details, view(1), saved.raw);
  assert.deepEqual(next, MatchSave.load());
  assert.equal(slot.get('lawn.expedition.1'), 'keep');
  assert.equal(slot.size, 2);
});

test('all 6,848 values, clock, seat, planter mode and terminal flag matter', () => {
  const { MatchSave, tape } = setup();
  const saved = MatchSave.write(tape, {}, view(), null);
  assert.ok(MatchSave.matches(saved, view().slice()));
  for (const [index, value] of [[6847, 1], [296, 5], [2, 1], [30, 1], [20, 4], [21, 1], [552, 0], [12, NaN]]) {
    const s = view();
    s[index] = value;
    assert.equal(MatchSave.matches(saved, s), false);
    if (![6847, 296].includes(index)) assert.throws(() => MatchSave.write(tape, {}, s, saved.raw));
  }
  for (const bad of [null, {}, new Float64Array(view()), view().slice(1), Array.from(view())])
    assert.equal(MatchSave.matches(saved, bad), false);
  assert.equal(slot.get(key), saved.raw);
});

test('missing, changed or unavailable storage never silently replaces a save', () => {
  const { MatchSave, localStorage, tape } = setup();
  const saved = MatchSave.write(tape, {}, view(), null);
  assert.throws(() => MatchSave.write(tape, {}, view(), null), /another tab/);
  const latest = MatchSave.write(tape, { paused: true }, view(), saved.raw);
  assert.throws(() => MatchSave.write(tape, {}, view(), saved.raw), /another tab/);
  localStorage.setItem = () => { throw Error('quota'); };
  assert.throws(() => MatchSave.write(tape, {}, view(), latest.raw), /quota/);
  assert.equal(slot.get(key), latest.raw);
  slot.clear();
  assert.throws(() => MatchSave.write(tape, {}, view(), latest.raw), /another tab/);
  localStorage.getItem = () => { throw Error('denied'); };
  assert.throws(() => MatchSave.load(), /denied/);
  assert.throws(() => MatchSave.write(tape, {}, view(), null), /denied/);
});

test('malformed, oversized, incompatible and checksum-damaged entries remain intact', () => {
  const { MatchSave, tape } = setup();
  const { raw } = MatchSave.write(tape, { paused: true }, view(), null);
  for (const broken of [
    '', 'null', '[]', raw.slice(2), ' '.repeat(230000) + raw,
    raw.replace('"version":3', '"version":4'), raw.replace('"seed":26', '"seed":27'),
    raw.replace('true', 'false'), raw.replace('"stamp":"', '"stamp":"0'),
  ]) {
    assert.notEqual(raw, broken);
    slot.set(key, broken);
    assert.throws(() => MatchSave.load());
    assert.equal(slot.get(key), broken);
  }
});

test('accepts the last playable tick on the largest yard and rejects invalid inputs', () => {
  const { Tape, MatchSave, tape } = setup();
  tape.seed = 999998;
  for (let t = 0; t < 8999; t++) Tape.step(tape, 3600, 2400, 35);
  const saved = MatchSave.write(tape, {}, view(tape.tick), null);
  assert.ok(MatchSave.matches(MatchSave.load(), view(8999)));
  for (const bad of [{ level: 4 }, { seed: 999999 }, { bonus: 1 }, { tick: 9000 },
    { commands: [[1, 0, 0, 36]] }, { commands: [[1, 0, 0, 1], [1, -1, -1, 2]] }])
    assert.throws(() => MatchSave.write({ ...tape, ...bad }, {}, view(bad.tick ?? 8999), saved.raw));
  tape.seed = 0;
  for (const bad of [null, [], { world: view() }, { snapshot: Array.from(view()) }, { x: Infinity },
    { large: 'x'.repeat(20000) }]) assert.throws(() => MatchSave.write(tape, bad, view(8999), saved.raw));
  assert.equal(slot.get(key), saved.raw);
  assert.equal(MatchSave.write(tape, {}, view(8999), saved.raw).tape.seed, 0);
});

const wasmFile = resolve(process.env.YARD_DIR || resolve(__dirname, '../prototypes/yard'), 'target/skirmish.wasm');
test('real Yard orders, waits and local red decisions replay to the saved view', {
  skip: existsSync(wasmFile) ? false : 'Build the skirmish first',
}, () => {
  const { Tape, MatchSave, tape } = setup();
  const wasm = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(wasmFile))).exports;
  const read = () => new Float32Array(wasm.memory.buffer, wasm.snapshot(), 6848).slice();
  wasm.reset_skirmish(tape.seed);
  for (let tick = 0; tick < 480; tick++) {
    const cmd = tick === 0 ? [1800, 1200, 0] : tick === 220 ? [3000, 690, 0] : [-1, -1, 0];
    wasm.step_skirmish(...cmd);
    Tape.step(tape, ...cmd);
  }
  const actual = read();
  MatchSave.write(tape, { paused: true }, actual, null);
  const saved = MatchSave.load();
  wasm.reset_skirmish(saved.tape.seed);
  Tape.replay(saved.tape, { step: wasm.step_skirmish });
  assert.ok(MatchSave.matches(saved, read()));
  assert.deepEqual(read(), actual);
  wasm.reset_skirmish(saved.tape.seed);
  for (let t = 0; t < saved.tape.tick; t++) wasm.step_skirmish(-1, -1, 0);
  assert.equal(MatchSave.matches(saved, read()), false);
});

test('only the actual winning checkpoint can consume the slot', () => {
  const { MatchSave, tape } = setup();
  const earlier = MatchSave.write(tape, {}, view(), null);
  const current = MatchSave.write(tape, { paused: true }, view(), earlier.raw);
  assert.equal(MatchSave.retire(earlier.raw), false);
  assert.equal(MatchSave.load().raw, current.raw);
  assert.equal(MatchSave.retire(current.raw), true);
  assert.equal(MatchSave.load(), null);
  assert.equal(MatchSave.retire(current.raw), false);
});
