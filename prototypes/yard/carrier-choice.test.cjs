'use strict';
// python3 build.py && node --test carrier-choice.test.cjs
// One chosen position, one decision and a 15-second observation window.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { CarrierWatch } = require('./shadow.js');
const { drills } = require('./decisions.js');

const plum = 40 + 16 * 11;
const south = [1800, 519], east = [2434, 597];

function legal(s, [tick, x, y, action]) {
  assert.equal(s[30], tick);
  assert.equal(s[2], 0);
  assert.equal(tick % 60, 0);
  if (action === 0) return assert.ok(x >= 0 && x < 3600 && y >= 0 && y < 2400 && s[301] < 2);
  assert.deepEqual([x, y], [-1, -1]);
  if (action === 33) return assert.equal(s[17], 1);
  if (action === 34 || action === 35) return assert.equal(s[582 + 8 * (action - 34)], 1);
  assert.ok(Number.isInteger(action) && action >= 1 && action <= 32);
  const k = 40 + 16 * ((action - 1) % 16);
  assert.equal(s[k + 4], 1);
  if (action > 16) return assert.ok(s[k + 5] > 0);
  const reserved = s[553] && s[553] !== 3 ? s[563] : 0;
  const crew = s[9] - 1 - Number(!!s[12]) - reserved;
  assert.ok((s[k + 2] || !s[k + 10]) && s[k + 5] < crew);
}

function compare(wasm, choice) {
  const drill = drills[5];
  assert.deepEqual([drill.yard, drill.at], [603540, 1590]);
  wasm.reset_skirmish(drill.yard - 1);
  function read() {
    const ptr = wasm.snapshot();
    return new Float32Array(wasm.memory.buffer, ptr, 6848);
  }
  let s = read(), cursor = 0;
  const known = new Set();
  for (let t = 0; t < drill.at; ++t) {
    const row = drill.plan[cursor];
    if (row?.[0] === t) {
      legal(s, row);
      wasm.step_skirmish(row[1], row[2], row[3]);
      cursor++;
    } else wasm.step_skirmish(-1, -1, 0);
    s = read();
    for (let i = 0; i < 16; i++) if (s[44 + i * 16]) known.add(i);
  }
  assert.equal(cursor, drill.plan.length);
  assert.deepEqual([s[30], s[296], s[297], s[3], s[4], s[7]], [1590, 2093, 565, 16, 10, 1]);
  assert.deepEqual([s[31], s[32], s[33]], [-1, -1, 4]); // home unknown, four visible reds
  assert.deepEqual([s[577], s[578], s[579]], [1800, 840, 2]); // known red planter
  assert.equal([...known][6], 11); // Split plum 7
  assert.deepEqual([0, 1, 2, 10, 11, 13].map(i => s[plum + i]), [1800, 495, 24, 1, 1, 2]);
  const watch = new CarrierWatch();
  const visible = watch.carriers(s, true).sort((a, b) => a.x - b.x);
  assert.deepEqual(visible.map(a => [a.x, a.y, a.cargo, a.scout, Math.round(a.angle * 180 / Math.PI)]),
    [[...south, 4, false, 90], [...east, 4, false, 9]]);
  if (choice === 'shortcut') {
    assert.ok(watch.start(s));
    assert.deepEqual([watch.x, watch.y], south);
  } else if (choice === 'south' || choice === 'east') {
    const point = choice === 'south' ? south : east;
    assert.ok(watch.startAt(s, watch.hit(s, ...point, 1)));
    assert.deepEqual([watch.x, watch.y], point);
  }
  // No further player decisions. Idle ticks preserve the prior movement.
  // A watch emits normal scout strides only until the report ends.
  let stopped = null, discovered = null;
  for (let t = drill.at; t < 2040; t++) {
    const wasWatching = watch.active;
    let move = [-1, -1];
    if (wasWatching) move = watch.next(s) || move;
    else if (t === drill.at && choice === 'plum') move = [s[plum], s[plum + 1]];
    wasm.step_skirmish(...move, 0);
    s = read();
    if (watch.active) watch.observe(s);
    if (wasWatching && !watch.active) stopped = [s[30], watch.reason, s[296], s[297]];
    if (discovered === null && s[31] >= 0) discovered = [s[30], s[31], s[32]];
  }
  assert.deepEqual([s[30], s[2], s[7]], [2040, 0, 1]); // all still playing
  return { stopped, discovered, pantry: [s[3], s[4]], plumDelivered: s[plum + 12] };
}

test('Yard 603540 · two loaded workers, the fruit and an uninterrupted scout order', () => {
  const wasm = new WebAssembly.Instance(new WebAssembly.Module(
    readFileSync(join(__dirname, 'target', 'skirmish.wasm'))
  )).exports;
  const idle = { stopped: null, discovered: null, pantry: [40, 10], plumDelivered: 0 };
  assert.deepEqual(compare(wasm, 'continue'), idle);
  const near = compare(wasm, 'south');
  assert.deepEqual(near, { ...idle, stopped: [1683, 'Carrier lost', 1826, 790] });
  assert.deepEqual(compare(wasm, 'shortcut'), near);
  assert.deepEqual(compare(wasm, 'east'), {
    ...idle, stopped: [1691, 'Red nest in sight', 2631, 565], discovered: [1691, 3000, 690],
  });
  assert.deepEqual(compare(wasm, 'plum'), { ...idle, pantry: [44, 10], plumDelivered: 4 });
});
