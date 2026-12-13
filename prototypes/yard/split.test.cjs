'use strict';
// python3 build.py && node --test formation.test.cjs split.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const { TrailSelection } = require('./formation.js');
const { FieldOrders } = require('./skirmish.js');

const config = { known: () => [0, 1, 2], name: String, cue() {}, wake() {} };

function yard() {
  const s = new Float32Array(6848);
  for (const id of config.known()) {
    const i = 40 + 16 * id;
    s[i + 2] = 12;
    s[i + 4] = s[i + 10] = 1;
    s[i + 5] = [3, 2, 0][id];
  }
  s.set([100, 100, 0, 0, 0, 1, 1], 304);
  s.set([200, 200, 0, 2, 1, 2, 1], 312);
  return s;
}

test('all assignments follow staffing until adjusted, explicit counts respect both bounds', () => {
  const s = yard(), f = new TrailSelection(config);
  assert.equal(f.portion(s), null);
  assert.equal(f.adjust(s, 1), false);
  f.pick(s);
  assert.deepEqual(f.portion(s), { id: 0, total: 3, count: 3 });
  s[45] = 4;
  assert.equal(f.portion(s).count, 4);
  for (const bad of [0, 0.5, -2, NaN, '1']) assert.equal(f.adjust(s, bad), false);
  for (const count of [3, 2, 1, 1]) {
    assert.ok(f.adjust(s, -1));
    assert.equal(f.portion(s).count, count);
  }
  assert.ok(f.adjust(s, 1));
  s[45] = 1;
  assert.deepEqual(f.portion(s), { id: 0, total: 1, count: 1 });
  assert.equal(f.save(s).portion, 1);
  f.order(s, -1);
  s[45] = 5;
  assert.equal(f.next(s), 17);
  assert.equal(f.batch, null);
  f.pick(s, 1);
  assert.ok(f.adjust(s, 1));
  assert.equal(f.portion(s).count, 2);
  s[61] = 3;
  assert.equal(f.portion(s).count, 2);
  f.order(s, 2);
  assert.equal(f.batch.left, 2);
  assert.equal(f.adjust(s, -1), false);
  assert.equal(f.portion(s), null);
});

test('a single dragged trail can be split, a formation cannot, and reselection resets the count', () => {
  const s = yard(), f = new TrailSelection(config);
  assert.ok(f.box(s, 95, 95, 105, 105));
  f.adjust(s, -1);
  assert.deepEqual(f.portion(s), { id: 0, total: 3, count: 2 });
  assert.equal(f.box(s, 0, 0, 10, 10), false);
  f.pick(s, 2); // not staffed
  s[74] = 0; // destination exhausted
  assert.ok(f.order(s, 2));
  assert.equal(f.portion(s).count, 2);
  assert.ok(f.box(s, 95, 95, 205, 205));
  assert.equal(f.adjust(s, -1), false);
  assert.equal(f.portion(s), null);
  s[45] = 0;
  assert.ok(f.adjust(s, -1));
  s[45] = 3;
  assert.deepEqual(f.sources(s), [1]);
  assert.equal(f.portion(s).count, 1);
  f.pick(s, 1);
  assert.equal(f.portion(s).count, 2);
  f.adjust(s, -1);
  f.pick(s);
  assert.deepEqual(f.portion(s), { id: 0, total: 3, count: 3 });
  f.adjust(s, -1);
  f.order(s, 0);
  assert.equal(f.portion(s), null);
  assert.equal(f.next(s), 0);
  f.pick(s, 0);
  f.adjust(s, -1);
  assert.ok(f.cancel());
  assert.equal(f.portion(s), null);
  f.pick(s, 0);
  assert.equal(f.portion(s).count, 3);
});

test('legacy saves retain full-trail behavior and malformed portions never dispatch', () => {
  const s = yard(), f = new TrailSelection(config), legacy = new FieldOrders(config);
  legacy.pick(s, 0);
  f.restore(s, legacy.save(s));
  assert.deepEqual(f.save(s), legacy.save(s));
  const original = f.save(s);
  for (const portion of [0, -1, null, undefined, NaN, Infinity, '2', true, [2], 1.5, 4, 16]) {
    for (const d of [original, { ...original, group: [0] }]) {
      f.restore(s, { ...d, portion });
      assert.equal(f.order(s, 2), false);
      assert.equal(f.next(s), 0);
    }
  }
  const batch = { from: 0, to: 2, left: 2, released: false };
  for (const d of [
    { ...original, group: [0, 1] },
    { ...original, source: 2 },
    { ...original, source: -1, batch },
    { ...original, source: -1, batch: { ...batch, pending: [] } },
    { ...original, batch },
  ]) {
    f.restore(s, { ...d, portion: 1 });
    assert.equal(f.portion(s), null);
    assert.equal(f.order(s, 2), false);
    assert.equal(f.next(s), 0);
  }
});

test('cancelling a split leaves the released worker free and retains the cooldown', () => {
  const s = yard(), f = new TrailSelection(config);
  f.pick(s, 0);
  f.adjust(s, -1);
  f.order(s, 2);
  assert.equal(f.next(s), 17);
  s[45]--;
  s[24]++;
  s[30]++;
  assert.ok(f.cancel());
  assert.equal(f.next(s), 0);
  f.pick(s, 1);
  f.adjust(s, -1);
  f.order(s, -1);
  s[30] = 14;
  assert.equal(f.next(s), 0);
  s[30]++;
  assert.equal(f.next(s), 18);
  assert.equal(f.batch, null);
});

const wasmPath = join(__dirname, 'target', 'skirmish.wasm');
test('WASM redirects or recalls two of three, reloading a single trail before every command', {
  skip: !existsSync(wasmPath) && 'Build target/skirmish.wasm first',
}, () => {
  const wasm = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(wasmPath))).exports;
  const options = { ...config, known: () => [3, 12, 7] };
  function read() {
    const ptr = wasm.snapshot();
    return new Float32Array(wasm.memory.buffer, ptr, 6848).slice();
  }
  function play(drag, destination, reload) {
    wasm.reset_skirmish(26);
    for (let i = 0; i < 210; i++)
      wasm.step_skirmish(i ? -1 : 1700, i ? -1 : 1710, i === 1 ? 4 : i === 85 ? 13 : 0);
    let s = read(), f = new TrailSelection(options);
    if (drag) {
      let a = 304;
      while (a < 424 && (s[a + 6] !== 1 || s[a + 4] !== 3)) a += 8;
      assert.ok(a < 424);
      assert.ok(f.box(s, s[a], s[a + 1], s[a], s[a + 1]));
    } else f.pick(s, 3);
    assert.ok(f.adjust(s, -1));
    const commands = [];
    while (s[30] < 228) {
      if (reload) {
        const saved = JSON.parse(JSON.stringify(f.save(s)));
        f = new TrailSelection(options);
        f.restore(s, saved);
      }
      if (s[30] === 210) {
        assert.deepEqual(f.portion(s), { id: 3, total: 3, count: 2 });
        assert.ok(f.order(s, destination));
      }
      const cmd = f.next(s);
      if (cmd) commands.push([s[30], cmd]);
      wasm.step_skirmish(-1, -1, cmd);
      s = read();
    }
    assert.equal(f.batch, null);
    assert.deepEqual(commands, destination === -1
      ? [[210, 20], [225, 20]]
      : [[210, 20], [211, 8], [225, 20], [226, 8]]);
    assert.deepEqual([s[93], s[237], s[157]], [1, 1, destination === -1 ? 0 : 2]);
    return s;
  }
  for (const target of [7, -1]) {
    const expected = play(false, target, false);
    for (const drag of [false, true]) assert.deepEqual(play(drag, target, true), expected);
  }
});

test('single-trail HUD uses the surviving selection and current capped count', () => {
  const s = yard(), f = new TrailSelection(config);
  f.showPortion = (p) => p;
  f.pick(s, 0);
  f.adjust(s, -1);
  assert.deepEqual(f.update(s), { id: 0, total: 3, count: 2 });
  assert.ok(f.box(s, 95, 95, 205, 205));
  s[45] = 0;
  assert.deepEqual(f.update(s), { id: 1, total: 2, count: 2 });
  assert.equal(f.source, 1);
});
