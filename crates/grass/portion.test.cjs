'use strict';
// python3 build.py && node --test parties.test.cjs portion.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const { GrassParties } = require('./parties.js');

const make = () => new GrassParties(['Clover', 'Plum', 'Fly', 'Caterpillar'], () => {});
function opening() {
  const s = new Float32Array(720);
  s[9] = 7;
  s[24] = 1;
  s[44] = s[76] = 1;
  s[45] = 3;
  s[77] = 2;
  s[42] = s[74] = 10;
  return s;
}

test('a crew defaults to all, then the requested count stays bounded through staffing changes', () => {
  const p = make(), s = opening();
  assert.equal(p.portion(s), null);
  assert.equal(p.adjust(s, 1), false);
  p.pick(s);
  assert.deepEqual(p.portion(s), { id: 0, total: 3, count: 3 });
  s[45] = 4;
  assert.equal(p.portion(s).count, 4);
  for (const delta of [0, -2, 1.5, NaN, '1']) assert.equal(p.adjust(s, delta), false);
  assert.ok(p.adjust(s, 1));
  assert.equal(p.portion(s).count, 4);
  for (const count of [3, 2, 1, 1]) {
    assert.ok(p.adjust(s, -1));
    assert.equal(p.portion(s).count, count);
  }
  p.adjust(s, 1);
  s[45] = 1;
  assert.equal(p.portion(s).count, 1);
  assert.equal(p.save(s).portion, 1);
  p.order(s, 2);
  s[45] = 3;
  assert.equal(p.batch.left, 1);
  assert.equal(p.adjust(s, -1), false);
  assert.equal(p.portion(s), null);
  assert.equal(p.next(s), 5);
  assert.equal(p.next(s), 3);
  assert.equal(p.batch, null);
});

test('invalid destinations retain the split, valid reselection and cancel release it', () => {
  const p = make(), s = opening();
  p.pick(s, 0);
  p.adjust(s, -1);
  p.pick(s, 3);
  p.order(s, 1); // Unopened
  s[74] = 0;
  p.order(s, 2); // Depleted
  assert.equal(p.portion(s).count, 2);
  p.pick(s, 0);
  assert.equal(p.portion(s).count, 3);
  p.adjust(s, -1);
  p.adjust(s, -1);
  p.pick(s);
  assert.deepEqual(p.portion(s), { id: 2, count: 2, total: 2 });
  p.order(s, 2);
  assert.equal(p.portion(s), null);
  p.pick(s, 0);
  p.adjust(s, -1);
  s[45] = 0;
  assert.equal(p.portion(s), null);
  assert.equal(p.save(s).source, -1);
  assert.ok(p.order(s, -1));
  assert.equal(p.next(s), 0);
});

test('legacy saves still move a full party and a malformed split never silently sends everyone', () => {
  const p = make(), s = opening();
  const old = { source: 0, batch: null, due: 0 };
  p.restore(s, old);
  assert.deepEqual(p.save(), old);
  p.order(s, -1);
  assert.equal(p.batch.left, 3);
  const batch = { from: 0, to: 2, released: true, left: 1 };
  for (const d of [
    ...[undefined, null, true, '2', [2], 0, -1, 4, 1.5, NaN].map((portion) => ({ ...old, portion })),
    { ...old, source: 1, portion: 1 },
    { ...old, portion: 1, batch },
    { ...old, source: -1, portion: 1, batch },
  ]) {
    p.restore(s, d);
    assert.equal(p.order(s, -1), false);
    assert.equal(p.next(s), 0);
  }
  p.restore(s, { source: -1, due: 15, batch });
  assert.equal(p.next(s), 3);
  assert.equal(p.next(s), 0);
});

test('cancelling after a release preserves the free worker and shared cooldown', () => {
  const p = make(), s = opening();
  p.pick(s, 0);
  p.adjust(s, -1);
  p.order(s, 2);
  assert.equal(p.next(s), 5);
  s[45]--;
  s[24]++;
  assert.ok(p.cancel());
  assert.equal(p.next(s), 0);
  p.pick(s, 0);
  p.adjust(s, -1);
  p.order(s, -1);
  s[0] = 14 / 30;
  assert.equal(p.next(s), 0);
  s[0] = 15 / 30;
  assert.equal(p.next(s), 5);
  assert.equal(p.batch, null);
});

const file = join(__dirname, 'target', 'grass.html');
test('First light WASM transfers or recalls two of three with a reload before every command', {
  skip: !existsSync(file) && 'Build grass.html first',
}, () => {
  const bytes = readFileSync(file, 'utf8').match(/atob\('(AGFzbQ[A-Za-z0-9+/=]+)'\)/)[1];
  const wasm = new WebAssembly.Instance(new WebAssembly.Module(Buffer.from(bytes, 'base64'))).exports;
  function read() {
    const ptr = wasm.snapshot();
    return new Float32Array(wasm.memory.buffer, ptr, 720).slice();
  }
  function play(to, reload) {
    wasm.reset(1, 0, 4);
    wasm.step(170, 266, 0);
    for (let tick = 1; tick < 240; tick++) {
      const s = read();
      if (s[76] && !s[44] && !s[109]) wasm.step(600, 146, 3);
      else wasm.step(-1, -1, 0);
    }
    let p = make(), s = read();
    p.pick(s, 2);
    assert.ok(p.adjust(s, -1));
    const orders = [];
    for (let tick = 240; tick < 280; tick++) {
      if (reload) {
        const saved = JSON.parse(JSON.stringify(p.save(s)));
        p = make();
        p.restore(s, saved);
      }
      if (tick === 240) {
        assert.deepEqual(p.portion(s), { id: 2, total: 3, count: 2 });
        assert.ok(p.order(s, to));
      }
      const action = p.next(s);
      if (action) orders.push([tick, action]);
      wasm.step(-1, -1, action);
      s = read();
    }
    assert.deepEqual(orders, to === -1
      ? [[240, 7], [255, 7]]
      : [[240, 7], [241, 1], [255, 7], [256, 1]]);
    assert.deepEqual([s[77], s[45]], [1, to === -1 ? 2 : 4]);
    assert.equal(p.batch, null);
    return s;
  }
  for (const to of [-1, 0]) assert.deepEqual(play(to, true), play(to, false));
});
