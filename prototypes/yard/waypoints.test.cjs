'use strict';
// python3 build.py && node --test waypoints.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const { ScoutPath } = require('./waypoints.js');

test('eight pending ground clicks, rounded and bounded just like ordinary clicks', () => {
  const route = new ScoutPath();
  const s = new Float32Array(6848);
  assert.equal(route.next(s), null);
  for (const bad of [[-1, 0], [0, 2401], [3601, 5], [NaN, 10], [4, Infinity]])
    assert.equal(route.append(...bad), false);
  assert.equal(route.append(0, 2400), true);
  assert.equal(route.append(3600, 0), true);
  for (let i = 0; i < 6; i++) assert.equal(route.append(32.51 + i, 45.1), true);
  assert.equal(route.append(60, 30), false);
  assert.equal(route.length, 8);
  assert.deepEqual(route.next(s), [8, 2392]);
  assert.deepEqual(route.next(s), [3592, 8]);
  for (let i = 0; i < 6; i++) assert.deepEqual(route.next(s), [33 + i, 45]);
  assert.equal(route.next(s), null);
  assert.equal(route.length, 0);
});

test('the order waits for walking, loading and empty returns, and stops at game end', () => {
  const route = new ScoutPath();
  route.append(505, 456);
  const s = new Float32Array(6848);
  for (const [state, cargo, end] of [[1, 0, 0], [2, 2, 0], [2, 0, 0], [0, 0, 1]]) {
    s[301] = state;
    s[299] = cargo;
    s[2] = end;
    assert.equal(route.next(s), null);
    assert.equal(route.length, 1);
  }
  route.reset();
  s[2] = 0;
  assert.equal(route.next(s), null);
});

test('route preview uses only the scout and entered points, preserving the queue', () => {
  const route = new ScoutPath();
  const s = new Float32Array(6848);
  s.set([260, 410], 18);
  s.set([330, 700, 0, 2, 1, 2], 296);
  const edges = [], labels = [];
  const g = new Proxy({
    lineTo: (...point) => edges.push(point),
    fillText: (...label) => labels.push(label),
  }, { get: (obj, key) => obj[key] ?? (() => {}) });
  route.append(500, 1400);
  route.append(1700, 1520);
  const before = s.slice();
  route.draw(g, s, { z: 1 }, [410, 440]);
  assert.deepEqual(edges, [[260, 410], [410, 440], [500, 1400], [1700, 1520]]);
  assert.deepEqual(labels.sort(), [['1', 500, 1400], ['2', 1700, 1520]]);
  assert.deepEqual(s, before);
  assert.equal(route.length, 2);
  route.reset();
  edges.length = 0;
  route.draw(g, s, { z: 2 });
  assert.deepEqual(edges, []);
});

const path = join(__dirname, 'target', 'skirmish.wasm');
function yardTest(name, check) {
  test(name, { skip: !existsSync(path) && 'Build target/skirmish.wasm first' }, () => {
    const wasm = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(path))).exports;
    const read = () => {
      const ptr = wasm.snapshot();
      return new Float32Array(wasm.memory.buffer, ptr, 6848).slice();
    };
    wasm.reset_skirmish(26); // Yard 27
    check(read(), ([x, y] = [-1, -1]) => {
      wasm.step_skirmish(x, y, 0);
      return read();
    });
  });
}

yardTest('WASM queued ground orders wait for a newly discovered patch and its delivery', (s, step) => {
  const route = new ScoutPath();
  const fly = [1095, 2070], finish = [1180, 1710];
  const visible = () => Array.from({ length: 16 }, (_, i) => 40 + 16 * i)
    .some((r) => s[r + 4] && s[r] === fly[0] && s[r + 1] === fly[1]);
  assert.equal(visible(), false);
  s = step([1020, 1710]); // ordinary order underway
  route.append(...fly);
  route.append(...finish);
  const sent = [];
  let carried = false;
  for (let i = 0; i < 600; i++) {
    const order = route.next(s);
    if (order) {
      assert.equal(s[301], 0);
      assert.equal(visible(), true);
      if (!sent.length) assert.deepEqual([s[296], s[297]], [1020, 1710]);
      else {
        assert.equal(carried, true);
        assert.ok(s[26] > 0, 'protein delivered');
      }
      sent.push(order);
    }
    s = step(order ?? undefined);
    if (s[301] === 2 && s[299] > 0) carried = true;
    if (sent.length === 2 && !s[301]) break;
  }
  assert.deepEqual(sent, [fly, finish]);
  assert.deepEqual([s[296], s[297]], finish);
  assert.equal(route.next(s), null);
});

yardTest('WASM a click into fog remains a ground order and manual steering clears the tail', (s, step) => {
  const route = new ScoutPath();
  route.append(1095, 2070); // hidden fly
  route.append(1800, 1000);
  s = step(route.next(s));
  assert.equal(s[300], -1);
  for (let i = 0; i < 80; i++) {
    assert.equal(route.next(s), null);
    s = step();
  }
  route.reset();
  s = step([650, 1700]);
  for (let i = 0; i < 120; i++) {
    assert.equal(route.next(s), null);
    s = step();
  }
  assert.equal(s[301], 0);
  assert.deepEqual([s[296], s[297]], [650, 1700]);
});
