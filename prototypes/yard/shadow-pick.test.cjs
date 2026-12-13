'use strict';
// node --test shadow.test.cjs shadow-pick.test.cjs
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { CarrierWatch } = require('./shadow.js');

const cell = (x, y) => 704 + 96 * Math.floor(y / 37.5) + Math.floor(x / 37.5);
function view(tick = 50) {
  const s = new Float32Array(6848);
  s.set([tick, -1, -1], 30);
  s.set([600, 690, 0, 0, -1, 0, 1], 296);
  return s;
}
function red(s, slot, x, y = 690, angle = 0) {
  s.set([x, y, angle, 2, -1, 2, 1], 424 + slot * 8);
  s[cell(x, y)] = 2;
  return s;
}

test('pointing chooses the far carrier, while the shortcut still chooses the nearest', () => {
  const s = red(red(view(), 1, 520), 15, 900);
  const original = s.slice();
  const watch = new CarrierWatch();
  const target = watch.hit(s, 901.5, 688, 1);
  assert.equal(target.x, 900);
  assert.equal(watch.active, false);
  assert.ok(watch.start(s));
  assert.equal(watch.x, 520);
  assert.ok(watch.startAt(s, target));
  assert.deepEqual(watch.next(s), [606, 690]);
  assert.deepEqual(s, original);
});

test('body tolerance follows desktop zoom and the exposed load follows the live heading', () => {
  const watch = new CarrierWatch();
  for (const z of [1 / 3, 0.65, 1, 1.45, 2]) {
    const s = red(view(), 0, 900, 690, Math.PI / 2);
    const reach = 19 / Math.min(1, z);
    assert.ok(watch.hit(s, 900 + reach - 0.1, 690, z));
    assert.equal(watch.hit(s, 900 + reach + 0.1, 690, z), null);
    assert.ok(watch.hit(s, 900, 690 + 22 * Math.max(1, 0.59 / z), z));
  }
  const s = red(view(), 1, 900, 690, Math.PI / 2);
  assert.ok(watch.hit(s, 900, 716, 1));
  assert.equal(watch.hit(s, 900, 664, 1), null);
  assert.equal(watch.hit(s, 900, 721, 1), null);
  for (const invalid of [0, -1, Number.MIN_VALUE, Infinity, NaN, '1']) {
    assert.equal(watch.hit(s, 900, 690, invalid), null);
  }
  assert.equal(watch.hit(s, NaN, 690, 1), null);
  assert.equal(watch.hit(s, 900, Infinity, 1), null);
});

test('repacked workers survive pick, save, restore and another tick without storing a slot', () => {
  const watch = new CarrierWatch();
  const picked = watch.hit(red(view(), 15, 900), 900, 690, 1);
  const current = red(red(view(), 1, 900), 15, 520);
  assert.ok(watch.startAt(current, picked));
  const saved = JSON.parse(JSON.stringify(watch.save(current)));
  assert.deepEqual(saved, { seat: 0, tick: 50, nest: false, x: 900, y: 690, scout: false, cargo: 2 });
  const resumed = new CarrierWatch();
  assert.ok(resumed.restore(red(red(view(), 1, 520), 7, 900), saved));
  assert.deepEqual(resumed.next(red(red(view(51), 2, 904), 7, 524)), [606, 690]);
  assert.equal(resumed.x, 904);
  const gone = red(view(52), 2, 528);
  assert.equal(resumed.next(gone), null);
  assert.equal(resumed.reason, 'Carrier lost');
});

test('invalid, stale and ambiguous picks never start tracking or override another pursuit', () => {
  const watch = new CarrierWatch();
  const s = red(red(view(), 1, 520), 15, 900);
  const pick = watch.hit(s, 900, 690, 1);
  assert.equal(watch.startAt(s, null), false);
  assert.equal(watch.next(s), null);
  assert.ok(watch.start(s));
  const before = watch.save(s);
  for (const change of [
    a => { a[30]++; }, a => { a[21] = 1; }, a => { a[2] = 1; },
    a => { a[299] = 2; }, a => { a[301] = 2; },
    a => { a[544]++; }, a => { a[546] = Math.PI; }, a => { a[547] = 4; },
    a => { a[550] = 0; red(a, 0, 900); }, // different scout, same pixel
    a => { a[550] = 0; red(a, 2, 904); }, // near substitute
    a => { a[cell(900, 690)] = 1; }, a => { a[547] = 0; }, a => { a[549] = 3; },
    a => { red(a, 2, 900); }, a => { red(a, 2, 911); },
  ]) {
    const changed = s.slice();
    change(changed);
    assert.equal(watch.startAt(changed, pick), false);
    assert.deepEqual(watch.save(s), before);
  }
});

test('no hit on overlapping bodies, invisible carriers, invalid angles or unavailable scouts', () => {
  const watch = new CarrierWatch();
  for (const change of [
    s => { red(s, 2, 905); }, s => { red(s, 0, 900); },
    s => { s[cell(900, 690)] = 1; }, s => { s[cell(900, 690)] = 0; },
    s => { s[438] = 0; }, s => { s[435] = 0; }, s => { s[437] = 3; },
    s => { s[434] = NaN; }, s => { s[299] = 2; }, s => { s[301] = 2; },
    s => { s[2] = 1; },
  ]) {
    const s = red(view(), 1, 900);
    change(s);
    assert.equal(watch.hit(s, 900, 690, 1), null);
  }
  const same = red(red(view(), 1, 900), 2, 900, 690, Math.PI);
  assert.equal(watch.hit(same, 926, 690, 1), null);
});

test('hidden rivals never contribute even their angle, cargo or route to picking', () => {
  const raw = red(red(view(), 1, 899), 15, 901);
  raw[cell(899, 690)] = 1;
  const s = new Proxy(raw, {
    get(a, key) {
      const i = Number(key);
      if (i >= 424 && i < 552) {
        const slot = Math.floor((i - 424) / 8);
        const allowed = slot === 15 ? [0, 1, 2, 3, 5, 6] : slot === 1 ? [0, 1, 6] : [6];
        assert.ok(allowed.includes(i % 8), 'unexpected field ' + i);
      }
      return a[key];
    },
  });
  const watch = new CarrierWatch();
  const picked = watch.hit(s, 901, 690, 1);
  assert.ok(watch.startAt(s, picked));
  assert.equal(watch.x, 901);
});

test('the heading marker can be picked only when drawn, at each camera scale', () => {
  const s = red(view(), 1, 900, 690, Math.PI / 2);
  const watch = new CarrierWatch();
  for (const z of [1 / 3, 0.65, 1, 1.45, 2]) {
    const distance = (CarrierWatch.markerOffset(z) + 6) / z;
    assert.equal(watch.hit(s, 900, 690 + distance, z), null);
    assert.ok(watch.startAt(s, watch.hit(s, 900, 690 + distance, z, true)));
    assert.equal(watch.hit(s, 900, 690 + distance + 9 / z, z, true), null);
  }
});
