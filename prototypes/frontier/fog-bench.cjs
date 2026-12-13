'use strict';
// Compare a local prior build with the current WebAssembly at every tick.
// Both receive the same public orders from the tuning-map-5 Mobile mirror.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const versions = ['baseline', 'current'];
assert(process.argv[2], 'node fog-bench.cjs path/to/previous/play.wasm');
const pair = [process.argv[2], __dirname + '/target/play.wasm'].map(
  (file) => new WebAssembly.Instance(new WebAssembly.Module(fs.readFileSync(file))).exports,
);
const tape = Array.from({ length: 9000 }, () => [0, 0, 0]);
for (const [t, ...c] of require('./fog-orders.json')) tape[t] = c;
function read(w) {
  return Buffer.from(w.memory.buffer, w.snapshot(), w.size());
}
function verify() {
  const [a, b] = pair;
  pair.forEach((w) => w.new_game(5, 360, 2, 0));
  let nurse = 0,
    bytes = 0;
  for (let t = 0; t <= 9000; t++) {
    const x = read(a),
      y = read(b);
    // Before nest discovery the same binary layout omitted just these two
    // fields. Keep every original byte in the comparison, including fog.
    if (t === 0) console.log('Comparing snapshots with', x.includes('"redNest":') ? 'current' : 'pre-nest', 'schema');
    if (x.includes('"redNest":')) assert(x.equals(y), 'mismatch tick ' + t);
    else {
      const state = JSON.parse(y);
      assert.deepEqual(state.redNest, null, 'This fixed route never approaches the east nest');
      assert.equal(state.redNestVisible, false);
      const old = y.toString().replace('"redNest":null,"redNestVisible":false,', '');
      assert(x.equals(Buffer.from(old)), 'mismatch tick ' + t);
    }
    bytes += x.length;
    const state = JSON.parse(x);
    assert.equal(state.tick, t);
    if (state.sites.some((p) => p?.nurse)) nurse++;
    if (t === 9000) {
      assert.equal(state.result, 0);
      break;
    }
    assert.equal(state.result, null);
    const [k, u, v] = tape[t];
    for (const w of [a, b]) w.step(k, u, v);
  }
  console.log('Verified 9001 states, bytes', bytes, 'nurseTicks', nurse);
}
function measure(w, mode) {
  const start = performance.now();
  w.new_game(5, 360, 2, 0);
  for (let i = 0; i < 9000; i++) {
    const [k, u, v] = tape[i];
    w.step(k, u, v);
    if (mode === 'snap') read(w);
  }
  const bytes = read(w);
  const total = performance.now() - start;
  assert.equal(JSON.parse(bytes).tick, 9000);
  return total;
}
verify();
for (const mode of ['one', 'snap']) {
  const runs = [[], []];
  for (let i = 0; i < 8; i++) {
    for (const j of i % 2 ? [0, 1] : [1, 0]) {
      const t = measure(pair[j], mode);
      if (i) runs[j].push(+t.toFixed(2));
    }
  }
  for (let j = 0; j < 2; j++)
    console.log(versions[j], mode, runs[j], runs[j].slice().sort((a, b) => a - b)[3]);
}
