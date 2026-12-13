'use strict';
// python3 build.py && node --test skirmish_steer.test.cjs
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const { scoutStride } = require('./skirmish_steer.js');

function scout(x, y) {
  const s = new Float32Array(6848);
  s.set([x, y, 0, 0, -1, 0], 296);
  return s;
}

test('one tick of intent, clipped at the world limits, never overrides a return', () => {
  const s = scout(200, 400);
  assert.deepEqual(scoutStride(s, 1, 0), [206, 400]);
  assert.deepEqual(scoutStride(s, -1, 1), [196, 404]);
  assert.deepEqual(scoutStride(s, 0, 0), [-1, -1]);
  assert.deepEqual(scoutStride(scout(9, 2391), -1, 1), [8, 2392]);
  assert.deepEqual(scoutStride(scout(3592, 200), 1, -1), [3592, 194]);
  assert.deepEqual(scoutStride(scout(8, 8), -1, -1), [8, 8]);
  s[301] = 2;
  assert.deepEqual(scoutStride(s, 1, 0), [-1, -1]);
});

test('uses remembered, even empty, patches but never unobserved ones', () => {
  const s = scout(600, 1200);
  const r = 40 + 15 * 16;
  s.set([678, 1201], r);
  assert.deepEqual(scoutStride(s, 1, 0), [606, 1200]);
  // (72,1) still snaps because the engine floors 128ths of a pixel.
  s[r+4] = 1;
  const original = s.slice();
  const [x, y] = scoutStride(s, 1, 0);
  assert.ok(Math.hypot(x - 678, y - 1201) >= 73);
  assert.ok(Math.hypot(x - 600, y - 1200) < 6.1);
  assert.ok(y < 1200, 'steer toward the nearer side');
  assert.deepEqual(s, original);
});

test('leaves a clicked patch instead of issuing another collection order', () => {
  const s = scout(600, 1200);
  s.set([600, 1200, 5, 10, 1], 40);
  assert.deepEqual(scoutStride(s, 0, 1), [600, 1274]);
  s[296] = 594;
  assert.deepEqual(scoutStride(s, 1, 0), [674, 1200]);
});

const path = join(__dirname, 'target', 'yard.wasm');
const wasmTest = (name, check) => test(name, {
  skip: !existsSync(path) && 'Run python3 build.py to build target/yard.wasm',
}, () => {
  const wasm = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(path))).exports;
  const read = () => {
    const ptr = wasm.snapshot();
    return new Float32Array(wasm.memory.buffer, ptr, 6848).slice();
  };
  check((seed = 7) => {
    wasm.reset_planter(seed);
    return read();
  }, ([x, y] = [-1, -1]) => {
    assert.ok(Number.isInteger(x) && Number.isInteger(y));
    wasm.step(x, y, 0);
    return read();
  });
});

wasmTest('WASM moves near 160 px/s on either axis or diagonal and stops within one tick', (reset, step) => {
  for (const [dx, dy] of [[1, 0], [0, -1], [-1, 1], [1, -1]]) {
    let s = reset();
    const x = s[296], y = s[297];
    for (let t = 0; t < 30; t++) s = step(scoutStride(s, dx, dy));
    const distance = Math.hypot(s[296] - x, s[297] - y);
    assert.ok(distance >= 158 && distance <= 161, 'distance ' + distance);
    const stop = step();
    assert.equal(stop[301], 0);
    assert.ok(Math.hypot(stop[296] - s[296], stop[297] - s[297]) <= Math.SQRT2);
    assert.deepEqual(step().slice(296, 298), stop.slice(296, 298));
  }
});

const firstSite = (s) => Array.from({ length: 16 }, (_, i) => 40 + 16*i).find(r => s[r+4]);

wasmTest('WASM walks past the starter clover in all eight directions without loading', (reset, step) => {
  const directions = new Set();
  for (let seed = 0; seed < 24; seed++) {
    let s = reset(seed);
    const r = firstSite(s);
    const x = s[r], y = s[r+1];
    const dx = Math.round((x - s[296]) / 280), dy = Math.round((y - s[297]) / 280);
    directions.add(dx + ',' + dy);
    let closest = Infinity;
    for (let t = 0; t < 110; t++) {
      const order = scoutStride(s, dx, dy);
      assert.ok(Math.hypot(order[0]-s[296], order[1]-s[297]) < 6.1);
      s = step(order);
      closest = Math.min(closest, Math.hypot(s[296]-x, s[297]-y));
      assert.equal(s[300], -1, 'snapped to food on seed ' + seed);
      assert.equal(s[299], 0);
    }
    assert.ok(closest < 75, 'did not approach the patch');
    assert.ok((s[296]-x)*dx + (s[297]-y)*dy > 180, 'stuck on seed ' + seed);
  }
  assert.equal(directions.size, 8);
});

wasmTest('WASM allows deliberate clicks and permits steering away before pickup', (reset, step) => {
  let s = reset();
  const r = firstSite(s);
  const click = [s[r], s[r+1]];
  s = step(click);
  while (Math.hypot(s[296]-click[0], s[297]-click[1]) > 34 && s[30] < 80) s = step();
  assert.equal(s[300], (r - 40) / 16);
  s = step(scoutStride(s, 0, -1));
  assert.equal(s[300], -1);
  for (let t = 0; t < 16; t++) s = step();
  assert.equal(s[301], 0);
  s = step(click);
  for (let t = 0; t < 20 && s[301] !== 2; t++) s = step();
  assert.equal(s[301], 2);
  assert.ok(s[299] > 0);
  assert.deepEqual(scoutStride(s, -1, 0), [-1, -1]);
});
