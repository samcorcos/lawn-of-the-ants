'use strict';
// node --test shadow.test.cjs. The final check also uses a local skirmish build.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const { CarrierWatch } = require('./shadow.js');

const cell = (x, y) => 704 + 96 * Math.floor(y / 37.5) + Math.floor(x / 37.5);
function view(tick = 0, x = 600, y = 690) {
  const s = new Float32Array(6848);
  s.set([tick, -1, -1], 30);
  s.set([x, y, 0, 0, -1, 0, 1], 296);
  return s;
}

function red(s, slot, x, y, cargo = 2, state = 2) {
  s.set([x, y, 0, cargo, -1, state, 1], 424 + slot * 8);
  s[cell(x, y)] = 2;
  return s;
}

test('only a live, loaded surface rival can be shadowed by an available scout', () => {
  for (const change of [
    s => { s[430] = 0; }, s => { s[427] = 0; }, s => { s[429] = 3; },
    s => { s[299] = 2; }, s => { s[301] = 2; }, s => { s[2] = 1; },
    s => { s[cell(700, 690)] = 1; }, s => { s[cell(700, 690)] = 0; },
  ]) {
    const s = red(view(), 0, 700, 690);
    change(s);
    const c = new CarrierWatch();
    assert.equal(c.available(s), false);
    assert.equal(c.start(s), false);
    assert.equal(c.next(s), null);
  }
});

test('nearest carrier survives re-packing, even if the other worker is now closer', () => {
  const c = new CarrierWatch();
  const s = red(red(view(), 1, 398, 690), 15, 800, 690);
  const before = s.slice();
  assert.equal(c.start(s), true);
  assert.deepEqual(c.next(s), [606, 690]);
  assert.deepEqual(s, before);
  const next = red(red(view(1), 15, 402, 690), 1, 804, 690);
  assert.equal(c.observe(next), true);
  assert.deepEqual([c.x, c.y], [804, 690]);
  assert.deepEqual(c.next(next), [606, 690]);
  c.reset();
  assert.equal(c.active, false);
  assert.equal(c.reason, '');
  assert.equal(c.next(next), null);
});

test('ambiguous splits and merges stop before steering toward the wrong worker', () => {
  for (const merge of [false, true]) {
    const c = new CarrierWatch();
    const a = red(view(), 1, 800, 690);
    const b = red(view(1), 1, 803, 690);
    if (merge) red(a, 2, 806, 690);
    else red(b, 2, 796, 690);
    assert.ok(c.start(a));
    assert.equal(c.next(b), null);
    assert.match(c.reason, /crossed/);
    assert.equal(c.active, false);
  }
});

test('no reacquisition after fog, delivery, cargo change, unobserved tick or impossible motion', () => {
  for (const change of [
    s => { s[cell(804, 690)] = 1; },
    s => { s[435] = 0; s[437] = 0; },
    s => { s[435] = 4; },
    s => { s[30] = 2; },
    s => { s[432] = 805; },
    s => { s[438] = 0; red(s, 0, 804, 690); },
  ]) {
    const c = new CarrierWatch();
    assert.ok(c.start(red(view(), 1, 800, 690)));
    const b = red(view(1), 1, 804, 690);
    change(b);
    assert.equal(c.observe(b), false);
    assert.equal(c.active, false);
    assert.equal(c.x, undefined);
    assert.equal(c.y, undefined);
    assert.equal(c.next(red(view(2), 1, 808, 690)), null);
    assert.equal(c.reason, 'Carrier lost');
  }
});

test('a remembered entrance stops the watch only when it comes into sight', () => {
  const c = new CarrierWatch();
  const s = red(view(), 0, 800, 690);
  s.set([900, 690], 31);
  s[cell(900, 690)] = 1;
  assert.ok(c.start(s));
  assert.deepEqual(c.next(s), [606, 690]);
  const b = red(view(1), 0, 806, 690);
  b.set([900, 690], 31);
  b[cell(900, 690)] = 2;
  assert.equal(c.observe(b), false);
  assert.equal(c.reason, 'Red nest in sight');
  assert.equal(c.next(b), null);
});

test('unconfirmed slots, hidden cargo, destinations and hidden food are never read', () => {
  const raw = red(red(view(), 1, 450, 690), 15, 800, 690);
  raw[cell(450, 690)] = 1;
  const s = new Proxy(raw, {
    get(v, key) {
      const i = Number(key);
      if (i >= 40 && i < 296) assert.equal((i - 40) % 16, 4);
      if (i >= 424 && i < 552) {
        const slot = Math.floor((i - 424) / 8);
        const allowed = slot === 15 ? [0, 1, 3, 5, 6] : slot === 1 ? [0, 1, 6] : [6];
        assert.ok(allowed.includes(i % 8), 'unexpected field ' + i);
      }
      return v[key];
    },
  });
  const c = new CarrierWatch();
  assert.ok(c.start(s));
  assert.ok(c.restore(s, c.save(s)));
  assert.deepEqual(c.next(s), [606, 690]);
});

test('close range cancels the old click and waits only once idle', () => {
  const s = red(view(), 3, 625, 690);
  s.set([2200, 1600], 18);
  s[301] = 1;
  const c = new CarrierWatch();
  assert.ok(c.start(s));
  assert.deepEqual(c.next(s), [600, 690]);
  s[301] = 0;
  assert.deepEqual(c.next(s), [-1, -1]);
  s[301] = 2;
  assert.equal(c.next(s), null);
  assert.equal(c.active, false);
});

test('skirt the clover, escape a collection click safely and abandon a blocked stride', () => {
  for (const [patch, rival, limit] of [[678, 840, 6.1], [600, 640, 75], [665, 810, 10]]) {
    const s = red(view(), 1, rival, 690);
    s[301] = 1;
    s.set([patch, 690, 0, 10, 1], 40);
    const c = new CarrierWatch();
    assert.ok(c.start(s));
    const [x, y] = c.next(s);
    assert.ok(Math.hypot(x - patch, y - 690) >= 73);
    assert.ok(Math.hypot(x - 600, y - 690) <= limit);
  }
  const s = red(view(), 1, 850, 690);
  s.set([600, 690, 2, 10, 1], 40);
  s.set([674, 690, 2, 10, 1], 56); // synthetic overlap
  const c = new CarrierWatch();
  assert.ok(c.start(s));
  assert.equal(c.next(s), null);
  assert.equal(c.reason, 'Path blocked');
});

test('resume restores the exact observed worker even after repacking and a nearer sighting', () => {
  const c = new CarrierWatch(), resumed = new CarrierWatch();
  assert.ok(c.start(red(view(20), 15, 800, 690)));
  const s = red(red(view(21), 15, 804, 690), 2, 530, 690);
  assert.ok(c.observe(s));
  const d = JSON.parse(JSON.stringify(c.save(s)));
  const replay = red(red(view(21), 1, 804, 690), 15, 530, 690);
  assert.ok(resumed.restore(replay, d));
  d.x = 530;
  assert.equal(resumed.x, 804);
  assert.deepEqual(resumed.next(replay), c.next(s));
  assert.deepEqual(resumed.save(replay), c.save(s));
});

test('old, ambiguous, stale and fogged observations never start or save a replacement', () => {
  const c = new CarrierWatch(), resumed = new CarrierWatch();
  const s = red(red(view(40), 1, 800, 690), 2, 805, 690);
  assert.equal(c.save(s), null);
  assert.ok(c.start(s));
  const d = c.save(s);
  for (const invalid of [null, undefined, false, {}, { ...d, tick: '40' }, { ...d, scout: 0 }]) {
    assert.ok(resumed.start(s));
    assert.equal(resumed.restore(s, invalid), false);
    assert.equal(resumed.next(s), null);
  }
  for (const change of [
    a => { a[30]++; }, a => { a[21] = 1; }, a => { a[301] = 2; }, a => { a[2] = 1; },
    a => { a[432]++; }, a => { a[435] = 4; }, a => { a[437] = 3; }, a => { a[438] = 0; },
    a => { a[cell(800, 690)] = 1; }, a => { red(a, 8, 800, 690); },
    a => { a.set([850, 690], 31); a[cell(850, 690)] = 2; },
    a => { a[438] = 0; red(a, 0, 800, 690); },
  ]) {
    const stale = s.slice();
    change(stale);
    assert.equal(c.save(stale), null);
    assert.equal(resumed.restore(stale, d), false);
    assert.equal(resumed.active, false);
    assert.equal(resumed.x, undefined);
    assert.equal(resumed.next(s), null);
  }
  assert.deepEqual(c.save(s), d);
});

test('rebuilding the visible crowd also preserves a stop on the first ambiguous tick', () => {
  const c = new CarrierWatch(), resumed = new CarrierWatch();
  const s = red(red(view(10), 1, 800, 690), 5, 806, 690);
  assert.ok(c.start(s));
  assert.ok(resumed.restore(s, JSON.parse(JSON.stringify(c.save(s)))));
  const merged = red(view(11), 3, 803, 690);
  assert.equal(c.next(merged), null);
  assert.equal(resumed.next(merged), null);
  assert.equal(resumed.reason, 'Carriers crossed');
});

const path = join(__dirname, 'target', 'skirmish.wasm');
test('live skirmish follows a visible load to the entrance without issuing a collection order', {
  skip: !existsSync(path) && 'Build target/skirmish.wasm first',
}, () => {
  const build = new WebAssembly.Module(readFileSync(path));
  const wasm = new WebAssembly.Instance(build).exports;
  const read = (world = wasm) => {
    const at = world.snapshot();
    return new Float32Array(world.memory.buffer, at, 6848).slice();
  };
  wasm.reset_skirmish(1);
  const c = new CarrierWatch();
  wasm.step_skirmish(1800, 1200, 0);
  let s = read();
  while (!c.available(s) && s[30] < 1800) {
    wasm.step_skirmish(-1, -1, 0);
    s = read();
  }
  assert.ok(c.start(s));
  assert.equal(s[31], -1);
  const start = s[30], commands = [];
  const resumed = new CarrierWatch();
  let replay = null;
  while (c.active && s[30] - start < 900) {
    if (s[30] === start + 30) {
      const d = JSON.parse(JSON.stringify(c.save(s)));
      replay = new WebAssembly.Instance(build).exports;
      replay.reset_skirmish(1);
      replay.step_skirmish(1800, 1200, 0);
      for (let t = 1; t < start; t++) replay.step_skirmish(-1, -1, 0);
      for (const [x, y] of commands) replay.step_skirmish(x, y, 0);
      assert.deepEqual(read(replay), s);
      assert.ok(resumed.restore(read(replay), d));
    }
    const [x, y] = c.next(s);
    if (replay) {
      const order = resumed.next(read(replay));
      assert.deepEqual(order, [x, y]);
      replay.step_skirmish(...order, 0);
      resumed.observe(read(replay));
    } else commands.push([x, y]);
    assert.equal(s[cell(c.x, c.y)], 2);
    assert.ok(x === -1 || Math.hypot(x - s[296], y - s[297]) <= 6.1);
    wasm.step_skirmish(x, y, 0);
    s = read();
    assert.equal(s[300], -1);
    assert.equal(s[299], 0);
    c.observe(s);
  }
  assert.equal(c.reason, 'Red nest in sight');
  assert.equal(resumed.reason, c.reason);
  assert.deepEqual(read(replay), s);
  assert.equal(s[cell(s[31], s[32])], 2);
  assert.equal(c.next(s), null);
});
