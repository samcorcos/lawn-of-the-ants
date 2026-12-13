'use strict';
// node --test surface.test.cjs
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { surfaceView, liveContest } = require('./surface.js');

const cell = (x, y) => 704 + 96 * Math.floor(y / 37.5) + Math.floor(x / 37.5);
const nurse = [900, 900, 1, 0, -1, 3, 1, 0];
const carrier = [1050, 900, 2, 4, -1, 2, 1, 0];
const scout = [600, 1200, 3, 0, -1, 1, 1, 0];

function frame() {
  const s = new Float32Array(6848);
  s.set([900, 900, 7, 9, 1, 2, 1, 0, 0, 0, 1, 1, 0, 1], 40);
  s.set(nurse, 304); // our own nurse remains available for inspection
  s[552] = 1;
  s.fill(2, 704);
  return s;
}

test('one underground nurse supplies no contact or contest and cannot change the raw frame', () => {
  const raw = frame();
  raw.set(nurse, 432);
  raw[33] = 1;
  const before = raw.slice();
  const copy = raw.slice();
  assert.equal(surfaceView(copy), copy);
  assert.deepEqual(raw, before);
  const expected = frame();
  expected[53] = 0;
  assert.deepEqual(copy, expected);
  assert.equal(liveContest(copy, 40), false);
});

test('surface workers pack behind the reserved scout slot with no holes or trailing records', () => {
  for (const withScout of [false, true]) {
    const expected = frame();
    if (withScout) expected.set(scout, 424);
    expected.set(carrier, 432);
    expected.set([1300, 900, -1, 0, -1, 1, 1, 0], 440);
    expected[33] = withScout ? 3 : 2;
    const s = expected.slice();
    s.copyWithin(544, 440, 448);
    s.copyWithin(440, 432, 440);
    s.set(nurse, 432);
    s[33]++;
    s[53]++;
    assert.deepEqual(surfaceView(s), expected);
    assert.equal(liveContest(s, 40), true);
    assert.deepEqual(surfaceView(s), expected);
  }
});

test('subtract only exact nurse pressure even on stale sites and at the radius boundary', () => {
  const s = frame();
  s.set(nurse, 432);
  s.set(carrier, 440);
  s[33] = 2;
  s[53] = 2;
  // A remembered site exactly 150px from the nurse and closer to the carrier.
  s.set([990, 1020, 5, 5, 1, 1, 1, 0, 0, 0, 2, 0, 0, 2], 56);
  // The rounded carrier is 150px from this site. The raw engine records
  // no pressure there, e.g. when its true x is 1049.75px.
  s.set([1200, 900, 5, 5, 1, 1, 1, 0, 0, 0, 2, 1, 0, 0], 72);
  surfaceView(s);
  assert.equal(s[53], 1);
  assert.equal(s[69], 1);
  assert.equal(s[85], 0);
  assert.equal(liveContest(s, 56), false);
});

test('a frame without a visible red nurse is byte-identical, including sparse slots', () => {
  const s = frame();
  s.set(carrier, 544);
  s[33] = 1;
  s[437] = 3; // inactive slot
  const before = s.slice();
  assert.deepEqual(surfaceView(s), before);
});

test('HUD and chevrons require live stock, travelers and a rival at the same site', () => {
  const s = frame();
  s.set(carrier, 432);
  s[33] = 1;
  const before = s.slice();
  assert.equal(liveContest(s, 40), true);
  assert.deepEqual(s, before);
  for (const i of [44, 51, 42, 46, 53, cell(900, 900)]) {
    const changed = s.slice();
    changed[i] = i >= 704 ? 1 : 0;
    assert.equal(liveContest(changed, 40), false, 'offset ' + i);
  }
});
