'use strict';
// python3 build.py && node --test split-window.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { TrailSelection } = require('./formation.js');
const { drills } = require('./decisions.js');

const clover = 5, fly = 6;
const source = 40 + 16 * clover, target = 40 + 16 * fly;

// Native World::skirmish reference results. Each row waits another 15 ticks.
// Columns: finish tick and sugar moving one, the same moving two, sugar moving all.
// No transfer always loses at tick 4293 with 71 sugar and 8 protein.
const expected = [
  [3989, 71, 4293, 66, 52],
  [3989, 71, 4293, 66, 52],
  [3989, 71, 4293, 66, 52],
  [3989, 71, 4293, 66, 52],
  [3989, 71, 4293, 66, 52],
  [4003, 71, 4293, 68, 52],
  [3931, 71, 4293, 68, 52],
  [4031, 71, 3649, 71, 54],
  [4045, 71, 3657, 71, 54],
  [4045, 71, 3658, 71, 56],
  [4029, 70, 3668, 71, 56],
  [4043, 71, 3682, 70, 56],
  [4057, 71, 3688, 70, 56],
  [4085, 72, 3713, 72, 56],
  [4101, 70, 3716, 72, 58],
  [4115, 70, 3732, 72, 58],
  [4105, 70, 3744, 71, 58],
  [4099, 71, 3752, 71, 59],
  [4113, 71, 3766, 71, 59],
  [4127, 71, 3780, 71, 59],
  [4141, 71, 3794, 71, 59],
];

// Check commands against the acting seat's observations before replay.
function checkOrder(s, [tick, x, y, action]) {
  const reason = 'invalid opening order at tick ' + tick;
  assert.equal(s[30], tick);
  assert.equal(s[2], 0);
  if (action === 0) {
    assert.ok(x >= 0 && x < 3600 && y >= 0 && y < 2400 && s[301] < 2, reason);
    return;
  }
  assert.deepEqual([x, y], [-1, -1]);
  if (action === 33) return assert.equal(s[17], 1, reason);
  if (action === 34 || action === 35) return assert.equal(s[582 + 8 * (action - 34)], 1, reason);
  assert.ok(Number.isInteger(action) && action >= 1 && action <= 32, reason);
  const k = 40 + ((action - 1) % 16) * 16;
  assert.equal(s[k + 4], 1, reason);
  if (action > 16) return assert.ok(s[k + 5] > 0, reason);
  const reserved = s[553] && s[553] !== 3 ? s[563] : 0;
  const crew = s[9] - 1 - Number(!!s[12]) - reserved;
  assert.ok((s[k + 2] || !s[k + 10]) && s[k + 5] < crew, reason);
}

function replay(wasm, delay, count) {
  const drill = drills[4];
  assert.deepEqual([drill.yard, drill.at], [400433, 2730]);
  wasm.reset_skirmish(drill.yard - 1);
  function view() {
    const ptr = wasm.snapshot();
    return new Float32Array(wasm.memory.buffer, ptr, 6848);
  }
  const seen = new Set();
  function discover(s) {
    for (let i = 0; i < 16; i++) if (s[44 + 16 * i]) seen.add(i);
  }
  let s = view(), cursor = 0;
  discover(s);
  for (let t = 0; t < drill.at; t++) {
    const row = drill.plan[cursor];
    if (row?.[0] === t) {
      assert.equal(t % 30, 0);
      checkOrder(s, row);
      wasm.step_skirmish(row[1], row[2], row[3]);
      cursor++;
    } else wasm.step_skirmish(-1, -1, 0);
    s = view();
    discover(s);
  }
  assert.equal(cursor, drill.plan.length);
  const known = [...seen];
  assert.deepEqual([known[0], known[10]], [clover, fly]); // Clover 1, Fly 11
  assert.deepEqual([s[30], s[2], s[3], s[4], s[7], s[12]], [2730, 0, 48, 8, 3, 0]);
  // Position, stock, staffing, resource type, visible, nearby rivals.
  function patch(k) {
    return [0, 1, 2, 5, 10, 11, 13].map(i => s[k + i]);
  }
  assert.deepEqual(patch(source), [396, 890, 9, 3, 0, 1, 0]);
  assert.deepEqual(patch(target), [2479, 1396, 12, 0, 2, 1, 1]);
  const trails = new TrailSelection({
    known: () => known,
    name: String, cue() {}, wake() {},
  });
  assert.ok(trails.observe(s)); // Presence does not establish intent to take the fly.
  const start = drill.at + delay;
  const sent = [], planned = [];
  for (let i = 0; i < count; i++) {
    const at = start + 15 * i;
    planned.push([at, 17 + clover], [at + 1, 1 + fly]);
  }
  for (let t = drill.at; t < 9000 && !s[2]; t++) {
    if (t === start && count) {
      trails.pick(s); // The first Q selects the earliest discovered staffed trail.
      for (let i = 3; i > count; i--) assert.ok(trails.adjust(s, -1));
      assert.deepEqual(trails.portion(s), { id: clover, total: 3, count });
      assert.ok(trails.order(s, fly));
    }
    const action = trails.next(s);
    if (action) {
      sent.push([s[30], action]);
      if (action === 17 + clover) assert.ok(s[source + 5] > 0);
      else assert.ok(s[24] > 0 && trails.available(s, fly));
    }
    wasm.step_skirmish(-1, -1, action);
    s = view();
  }
  assert.deepEqual(sent, planned);
  assert.equal(trails.batch, null);
  return [s[2], s[30], s[3], s[4], s[7]];
}

test('Yard 400433 · compare zero to three transfers after 0–10 seconds, no follow-up orders', () => {
  const wasm = new WebAssembly.Instance(new WebAssembly.Module(
    readFileSync(join(__dirname, 'target', 'skirmish.wasm'))
  )).exports;
  assert.equal(expected.length, 21);
  for (const [i, [oneTick, oneSugar, twoTick, twoSugar, allSugar]] of expected.entries()) {
    const delay = 15 * i;
    const outcomes = [
      [4, 4293, 71, 8, 3],
      [1, oneTick, oneSugar, 12, 3],
      [delay < 105 ? 4 : 1, twoTick, twoSugar, delay < 105 ? 20 : 12, 3],
      [4, 4293, allSugar, 20, 3],
    ];
    for (const [count, result] of outcomes.entries()) {
      assert.deepEqual(replay(wasm, delay, count), result, 'delay ' + delay + ', moved ' + count);
    }
  }
});
