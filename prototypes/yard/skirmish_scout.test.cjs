'use strict';
// node --test skirmish_scout.test.cjs. The HUD sees only the player snapshot.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { FieldOrders } = require('./skirmish.js');

const cell = (x, y) => 704 + 96 * Math.floor(y / 37.5) + Math.floor(x / 37.5);
function view(seconds, nest = -1) {
  const s = new Float32Array(6848);
  s[0] = seconds;
  s[30] = seconds * 30;
  s[31] = s[32] = -1;
  if (nest >= 0) {
    s.set([3000, 1200], 31);
    s[cell(3000, 1200)] = nest;
  }
  return s;
}
function red(s, slot, x, y, facing = 0, state = 1) {
  s.set([x, y, facing, state === 2 ? 4 : 0, -1, state, 1], 424 + 8 * slot);
  s[cell(x, y)] = 2;
  s[33]++;
}
function observe(orders, s) {
  const before = s.slice();
  orders.observe(s);
  const result = orders.report(s);
  assert.deepEqual(s, before);
  return result;
}

test('first contact locates the visible carrier without guessing a route or a nest', () => {
  const orders = new FieldOrders({});
  const s = view(7);
  red(s, 0, 1500, 900);
  red(s, 15, 1580, 910, Math.PI, 2);
  const sighting = observe(orders, s);
  assert.deepEqual([sighting.x, sighting.y], [1580, 910]);
  assert.match(sighting.text, /2 reds in sight/i);
  // A hidden destination or changed facing must never project a future position.
  s[544 + 4] = 9;
  s[544 + 2] = 0;
  assert.deepEqual(observe(orders, s), sighting);
  // The previous carrier's slot now holds a different ant. No ID tracking.
  const next = view(8);
  red(next, 15, 1200, 600);
  red(next, 1, 1600, 915, Math.PI, 2);
  const moved = observe(orders, next);
  assert.deepEqual([moved.x, moved.y], [1600, 915]);
});

test('a remembered entrance, unconfirmed slot, nurse and fogged ant give no fresh sighting', () => {
  const orders = new FieldOrders({});
  const s = view(19, 1);
  red(s, 1, 2900, 1200);
  s[432 + 6] = 0;
  red(s, 2, 3010, 1100, 0, 3);
  red(s, 3, 2800, 1250);
  s[cell(2800, 1250)] = 1;
  assert.equal(observe(orders, s), null);
});

test('entrance counts local surface ants and only those walking outward', () => {
  const orders = new FieldOrders({});
  const s = view(30, 2);
  red(s, 0, 3000, 1080, -Math.PI / 2); // north and away
  red(s, 1, 3100, 1200, Math.PI); // approaching
  red(s, 2, 2900, 1200, Math.PI, 0); // facing out but idle
  red(s, 3, 3000, 1200, 0, 3); // underground
  red(s, 4, 3181, 1200); // outside the entrance area
  red(s, 5, 3080, 1200); // east and away
  red(s, 6, 2900, 1200, Math.PI / 2); // perpendicular despite Float32 rounding
  const report = observe(orders, s);
  assert.deepEqual([report.x, report.y], [3000, 1200]);
  assert.match(report.text, /Red nest.*5 seen.*2 heading out/i);
  assert.match(observe(orders, view(31, 2)).text, /0 seen.*0 heading out/i);
  assert.match(observe(orders, view(36, 1)).text, /Red nest seen 5s ago/i);
});

test('sight loss freezes the location, pause preserves age, expiry and retry clear it', () => {
  const orders = new FieldOrders({});
  const s = view(40);
  red(s, 1, 2480, 980);
  observe(orders, s);
  const hidden = view(45);
  red(hidden, 1, 2580, 980);
  hidden[cell(2580, 980)] = 1;
  const stale = observe(orders, hidden);
  assert.deepEqual([stale.x, stale.y], [2480, 980]);
  assert.match(stale.text, /Red last seen 5s ago/i);
  assert.deepEqual(observe(orders, hidden), stale);
  assert.match(observe(orders, view(55)).text, /15s ago/);
  assert.equal(observe(orders, view(56)), null);
  orders.reset();
  assert.match(observe(orders, s).text, /1 red in sight/i);
  assert.deepEqual(observe(orders, hidden), stale);
  orders.reset();
  assert.equal(observe(orders, view(0)), null);
  assert.equal(observe(orders, hidden), null);
});

test('a sighting between whole seconds expires after exactly 450 game ticks', () => {
  const orders = new FieldOrders({});
  const s = view(1 / 30);
  red(s, 0, 1300, 910);
  observe(orders, s);
  // Float32 seconds give an age slightly over 15 at tick 451.
  assert.match(observe(orders, view(451 / 30)).text, /15s ago/);
  assert.equal(observe(orders, view(452 / 30)), null);
});
