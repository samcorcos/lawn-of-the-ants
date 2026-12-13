'use strict';
const assert = require('node:assert/strict');
const { makeMarchReport } = require('./march.js');
const sites = [840, 1200, 1560].map((y) => ({ x: 1800, y }));
const pair = (y, x = 1800) => [
  [x, y],
  [x, y],
];
const view = (tick, workers) => ({ tick, sites, enemy: [null, ...workers] });
const south = (y) => ({ xy: [1800, y], strength: 2, direction: 'south' });

// Repacking, a nearby scout and a stationary party are not reinforcements.
function walking() {
  const update = makeMarchReport();
  for (let t = 0; t <= 11; t++) {
    const workers = [...pair(900 + 4 * t), ...pair(1200)];
    if (t % 2) workers.reverse();
    assert.equal(update({ tick: t, sites, enemy: [[1800, 900 + 4 * t], ...workers] }), null);
  }
  assert.deepEqual(update(view(12, pair(945))), south(945));
  return update;
}
const reverse = walking();
assert.equal(reverse(view(13, pair(942))), null);
for (let t = 14; t < 27; t++) assert.equal(reverse(view(t, pair(945 - 3 * (t - 12)))), null);
assert.deepEqual(reverse(view(27, pair(900))), { ...south(900), direction: 'north' });

for (const [reason, s] of [
  ['stop', view(13, pair(945))],
  ['fog', view(13, [])],
  ['jump', view(13, pair(950))],
  ['gap', view(14, pair(949))],
  ['restart', view(0, pair(949))],
  ['merge', view(13, [...pair(949), [1800, 949]])],
  [
    'split',
    view(13, [
      [1800, 948],
      [1800, 949],
    ]),
  ],
  ['possible crossing', view(13, [...pair(949), [1800, 946]])],
  ['no charted corridor', { ...view(13, pair(949)), sites: [null, sites[1], null] }],
]) {
  const update = walking();
  assert.equal(update(s), null, reason);
  assert.equal(update(view(s.tick + 1, pair(952))), null, 'stale travel after ' + reason);
}

// Two moving parties are not one coherent report. A scout plus a worker,
// two stragglers, and a stack on another trail must never qualify.
for (const group of [
  (y) => [...pair(y), ...pair(2400 - y)],
  (y) => [[1800, y]],
  (y) => [
    [1800, y],
    [1800, y + 35],
  ],
  (y) => pair(y, 1900),
  (y) => pair(y - 300),
]) {
  const update = makeMarchReport();
  for (let t = 0; t < 32; t++) {
    const y = 900 + 3 * t;
    assert.equal(update({ tick: t, sites, enemy: [[1800, y], ...group(y)] }), null);
  }
}
console.log('PASS · north and south, 45 px, fog, changes in strength, crossings and ambiguous columns');

// A lone scout never implies an army. Reset on gaps, jumps, stops and turns.
const scout = require('./march.js').makeScoutReport();
let time = 0;
const see = (p) => scout({ tick: ++time, enemy: [p] });
for (const [dx, dy, name] of [
  [1, 0, 'east'],
  [0, -1, 'north'],
  [-1, 0, 'west'],
  [0, 1, 'south'],
]) {
  assert.equal(see(null), null);
  for (let j = 0; j < 9; j++) assert.equal(see([900 + 5 * j * dx, 800 + 5 * j * dy]), null);
  const p = [900 + 45 * dx, 800 + 45 * dy];
  assert.equal(see(p), name);
  assert.equal(see([p[0] - 5 * dx, p[1] - 5 * dy]), null);
  assert.equal(see(p), null);
  assert.equal(see(p), null);
  assert.equal(see([p[0] + 80, p[1]]), null);
  time++;
  assert.equal(see(p), null);
}
