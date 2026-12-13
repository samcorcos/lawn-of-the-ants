const { test } = require('node:test');
const assert = require('node:assert/strict');
const { GrassParties, grassTraffic } = require('./parties.js');

function opening() {
  const s = new Float32Array(720);
  s[9] = 7;
  s[44] = s[76] = 1;
  s[45] = s[77] = 2;
  s[42] = s[74] = 10;
  s[24] = 2;
  const make = () => new GrassParties(['Clover', 'Plum', 'Fly', 'Caterpillar'], () => {});
  return { s, make, p: make() };
}

test('the report excludes idle ants, returners and unrevealed assignments', () => {
  const { s } = opening();
  s[369] = 5;
  for (const [i, state] of [1, 1, 0, 2, 3].entries()) {
    s[464 + i * 8 + 4] = 2;
    s[464 + i * 8 + 5] = state;
  }
  const before = s.slice();
  assert.deepEqual(grassTraffic(s), [0, 0, 2, 0]);
  assert.deepEqual(s, before);
  s[360 + 77] = 9;
  assert.deepEqual(grassTraffic(s), [0, 0, 2, 0]);
});

test('only working, assigned nestmates can select a crew', () => {
  const { s, p } = opening();
  s.set([100, 200, 0, 1, 0, 2], 104);
  s.set([100, 200, 0, 1, 0, 2], 464);
  assert.equal(p.hit(s, 100, 200, 1), -1);
  s.set([100, 200, 0, 1, 2, 2], 120);
  assert.equal(p.hit(s, 103, 201, 2.25), 2);
  s[77] = 0;
  assert.equal(p.hit(s, 100, 200, 1), -1);
});

test('cannot send to an unopened or depleted site or steal a reserved worker', () => {
  const { s, p } = opening();
  p.pick(s);
  p.order(s, 1);
  assert.equal(p.source, 0);
  s[74] = 0;
  p.order(s, 2);
  assert.equal(p.source, 0);
  s[74] = 1;
  p.order(s, 2);
  assert.equal(p.next(s), 5);
  s[24] = 0;
  assert.equal(p.next(s), 0);
  assert.equal(p.batch, null);
});

test('a reload between commands never adds twice and repairs a lost destination', () => {
  const { s, p, make } = opening();
  p.pick(s, 0);
  p.order(s, 2);
  assert.equal(p.next(s), 5);
  const saved = p.save();
  s[45]--;
  s[0] = 1 / 30;
  const restored = make();
  restored.restore(s, saved);
  assert.equal(restored.next(s), 3);
  assert.equal(restored.next(s), 0);
  s[74] = 0;
  restored.restore(s, saved);
  assert.equal(restored.next(s), 1);
  assert.equal(restored.next(s), 0);
  restored.restore(s, { batch: { ...saved.batch, from: 3 } });
  assert.equal(restored.next(s), 0);
});
