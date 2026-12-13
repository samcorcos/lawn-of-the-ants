'use strict';
// python3 build.py && node --test steer.test.cjs
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { grassStride } = require('./steer.js');

const html = readFileSync(resolve(__dirname, 'target/grass.html'), 'utf8');
const blob = html.match(/atob\('([A-Za-z0-9+/=]+)'\)/)[1];
const engine = new WebAssembly.Module(Buffer.from(blob, 'base64'));

function colony(level = 1) {
  const w = new WebAssembly.Instance(engine).exports;
  w.reset(level, 0, 4);
  const read = () => {
    const p = w.snapshot();
    return new Float32Array(w.memory.buffer, p, 720).slice();
  };
  const step = (x = -1, y = -1, a = 0) => {
    w.step(x, y, a);
    return read();
  };
  return { read, step };
}

function walk(game, s, dx, dy) {
  const [x, y] = grassStride(s, dx, dy);
  assert(Number.isInteger(x) && x >= 8 && x <= 1192);
  assert(Number.isInteger(y) && y >= 8 && y <= 792);
  const after = game.step(x, y);
  assert.equal(after[108], -1, 'Unintended food order');
  assert(after[109] < 2);
  return after;
}

test('all eight directions approach each pickup circle without snapping or sticking', () => {
  for (const r of [40, 56, 72, 88]) {
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        if (!dx && !dy) continue;
        const game = colony();
        const initial = game.read();
        const x = initial[r], y = initial[r + 1];
        let s = game.step(x - dx * 90, y - dy * 90);
        for (let i = 0; i < 180 && s[109]; ++i) s = game.step();
        assert.equal(s[109], 0);
        for (let t = 0; t < 65; ++t) {
          s = walk(game, s, dx, dy);
          const drift = s[109] === 0 ? 0 : Math.hypot(s[18] - s[104], s[19] - s[105]);
          assert(drift < 1.1, 'Coast distance ' + drift);
        }
        assert((s[104] - x) * dx + (s[105] - y) * dy > 45, [r, dx, dy, s[104], s[105]].join());
      }
    }
  }
});

test('held movement can interrupt a click before arrival but cannot drop cargo', () => {
  for (const level of [1, 2, 3]) {
    const game = colony(level);
    let s = game.read();
    const cx = s[72], cy = s[73];
    s = game.step(cx, cy);
    for (let i = 0; i < 60 && Math.hypot(s[104] - cx, s[105] - cy) > 20; i++) s = game.step();
    assert.equal(s[108], 2);
    s = walk(game, s, 1, 0);
    while (s[109]) s = game.step();
    assert.equal(s[76], 0);
    s = game.step(cx, cy);
    for (let i = 0; i < 60 && s[109] === 1; i++) s = game.step();
    assert.equal(s[109], 2);
    assert.equal(s[107], 2);
    while (s[109] === 2) {
      const move = grassStride(s, 1, 0);
      assert.deepEqual(move, [-1, -1]);
      s = game.step(...move);
    }
    assert.equal(s[76], 1);
    assert.equal(s[26], 2);
  }
});

test('corners slide along a boundary and replay exactly in a fresh engine', () => {
  const game = colony(3), replay = colony(3);
  let s = game.read();
  const tape = [];
  for (const [dx, dy, n] of [[-1, -1, 120], [1, -1, 300], [1, 1, 220], [-1, 1, 300]]) {
    for (let i = 0; i < n; ++i) {
      const [x, y] = grassStride(s, dx, dy);
      const row = [x, y, i === 5 ? 1 : 0];
      tape.push(row);
      s = game.step(...row);
    }
    assert.deepEqual([s[104], s[105]], [dx < 0 ? 8 : 1192, dy < 0 ? 8 : 792]);
    assert(!s[2]);
  }
  for (const row of tape) replay.step(...row);
  assert.deepEqual(replay.read(), s);
});
