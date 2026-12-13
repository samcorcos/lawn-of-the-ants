'use strict';
// python3 build.py && node --test formation.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const { TrailSelection } = require('./formation.js');
const { FieldOrders } = require('./skirmish.js');

const config = { known: () => [2, 0, 1, 3], name: String, cue() {}, wake() {} };
function yard() {
  const s = new Float32Array(6848);
  for (const id of config.known()) {
    const r = 40 + id * 16;
    s[r + 2] = 12;
    s[r + 4] = 1;
    s[r + 5] = [1, 0, 2, 1][id];
    s[r + 10] = 1;
  }
  // One empty return on route 0. On route 2, one loaded ant is outside
  // the box but still belongs to the chosen trail.
  s.set([100, 100, 0, 0, 0, 2, 1], 304);
  s.set([120, 120, 0, 0, 2, 1, 1], 312);
  s.set([300, 200, 0, 2, 2, 2, 1], 320);
  return s;
}
function group(s) {
  const f = new TrailSelection(config);
  assert.equal(f.box(s, 120, 120, 100, 100), true);
  assert.deepEqual(f.sources(s), [2, 0]);
  return f;
}

test('box selects entire active trails once, excluding the scout, red, idle and recalled workers', () => {
  const s = yard();
  s.set([105, 110, 0, 0, 3, 1, 1], 296); // scout
  s.set([105, 110, 0, 0, 3, 1, 1], 424); // rival
  s.set([105, 110, 0, 0, 3, 0, 1], 328); // idle
  s.set([105, 110, 0, 0, 3, 3, 1], 336); // nurse
  s.set([105, 110, 0, 0, 3, 1, 0], 344); // absent
  s.set([105, 110, 0, 2, 1, 2, 1], 352); // previously recalled
  const before = s.slice();
  const f = group(s);
  assert.equal(f.source, 2);
  assert.ok(f.multiActive());
  assert.equal(f.box(s, 1, 2, 33, 48), false);
  const rings = [];
  f.draw({ save() {}, restore() {}, beginPath() {}, stroke() {},
    arc(x, y) { rings.push([x, y]); } }, s, { z: 1 });
  assert.deepEqual(rings, [[100, 100], [120, 120], [300, 200]]);
  assert.equal(f.box(s, 0, 0, 3600, 2400), true);
  assert.deepEqual(f.sources(s), [2, 0]);
  assert.deepEqual(s, before);
});

test('recall shares the cooldown across trails, skips lost assignments and never recalls the destination', () => {
  const s = yard();
  const f = group(s);
  assert.ok(f.order(s, -1));
  assert.equal(f.source, -1);
  assert.equal(f.next(s), 19);
  s[77] = 0; // one released and the other needed by a nurse
  s[30] = 14;
  assert.equal(f.next(s), 0);
  s[30]++;
  assert.equal(f.next(s), 0);
  assert.ok(f.batch);
  s[30]++;
  assert.equal(f.next(s), 17);
  assert.equal(f.batch, null);
  assert.equal(f.multiActive(), false);

  const fresh = yard();
  const redirect = group(fresh);
  assert.ok(redirect.order(fresh, 2));
  assert.equal(redirect.next(fresh), 17);
  fresh[24]++;
  fresh[30]++;
  assert.equal(redirect.next(fresh), 3);
  assert.equal(redirect.batch, null);
});

test('depletion and losing free capacity stop the remaining transfers after a release', () => {
  for (const free of [0, 1]) {
    const s = yard();
    const f = group(s);
    s[58] = 0;
    assert.equal(f.order(s, 1), true);
    assert.deepEqual(f.sources(s), [2, 0]);
    s[58] = 1;
    f.order(s, 1);
    assert.equal(f.next(s), 19);
    s[30]++;
    s[77]--;
    s[24] = free;
    if (free) s[58] = 0;
    // With free capacity and an exhausted destination we restore the source.
    // Without free capacity, never take an assignment from a different trail.
    assert.equal(f.next(s), free ? 3 : 0);
    assert.equal(f.batch, null);
    assert.equal(f.multiActive(), false);
    s[30] = 60;
    assert.equal(f.next(s), 0);
  }
});

test('Escape, Q or a new box between release and send leaves past commands intact', () => {
  for (const mode of ['cancel', 'pick', 'box']) {
    const s = yard();
    const f = group(s);
    f.order(s, 1);
    assert.ok(f.multiActive());
    assert.equal(f.next(s), 19);
    s[77]--;
    s[24]++;
    s[30]++;
    if (mode === 'cancel') assert.equal(f.cancel(), true);
    if (mode === 'pick') f.pick(s);
    if (mode === 'box') assert.equal(f.box(s, 99, 99, 101, 101), true);
    assert.equal(f.next(s), 0);
    assert.equal(f.batch, null);
    assert.equal(f.multiActive(), mode === 'box');
    assert.deepEqual(f.sources(s), mode === 'cancel' ? [] : mode === 'pick' ? [2] : [0]);
    if (mode !== 'cancel') {
      f.order(s, -1);
      assert.equal(f.next(s), 0);
      s[30] = 15;
      assert.equal(f.next(s), mode === 'pick' ? 19 : 17);
    }
  }
});

test('ordinary Q and click dispatch still match single trail orders', () => {
  for (const pick of [undefined, 0]) {
    const s = yard();
    const f = new TrailSelection(config), ordinary = new FieldOrders(config);
    for (const o of [f, ordinary]) o.pick(s, pick);
    assert.deepEqual(f.sources(s), [ordinary.source]);
    assert.equal(f.multiActive(), false);
    for (const o of [f, ordinary]) o.order(s, 1);
    s[24] = 1;
    for (let i = 0; i < 40; i++) {
      s[30] = i;
      assert.equal(f.next(s), ordinary.next(s));
      assert.deepEqual(f.batch, ordinary.batch);
    }
  }
});

test('selection status and highlighted rows follow staffing, then return to waypoint hints', () => {
  const s = yard(), f = group(s), active = new Set();
  const note = {}, button = {};
  global.document = { getElementById(id) {
    if (id === 'orderNote') return note;
    if (id === 'releaseCrew') return button;
    return { setAttribute() {}, classList: { toggle(_, on) { if (on) active.add(id); else active.delete(id); } } };
  } };
  try {
    f.update(s);
    assert.match(note.textContent, /2 trails · 3 workers/);
    assert.deepEqual(active, new Set(['site2', 'site0']));
    assert.equal(button.disabled, false);
    s[77] = 0;
    f.update(s);
    assert.equal(f.source, 0);
    assert.match(note.textContent, /1 trail · 1 worker/);
    s[45] = 0;
    f.update(s, 3);
    assert.match(note.textContent, /3 waypoints/);
    assert.equal(active.size, 0);
    assert.equal(button.disabled, true);
    f.update(s);
    assert.match(note.textContent, /Drag over workers/);
  } finally {
    delete global.document;
  }
});

const wasmPath = join(__dirname, 'target', 'skirmish.wasm');
test('WASM Yard 27 transfers two crews with four ordinary pairs, retaining trips in progress', {
  skip: !existsSync(wasmPath) && 'Build target/skirmish.wasm first',
}, () => {
  const wasm = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(wasmPath))).exports;
  function read() {
    const ptr = wasm.snapshot();
    return new Float32Array(wasm.memory.buffer, ptr, 6848).slice();
  }
  wasm.reset_skirmish(26);
  for (let i = 0; i < 210; i++)
    wasm.step_skirmish(i ? -1 : 1700, i ? -1 : 1710, i === 1 ? 4 : i === 85 ? 13 : 0);
  const f = new TrailSelection({ ...config, known: () => [3, 12, 7] });
  let s = read();
  assert.ok(f.box(s, 550, 1450, 1000, 2000));
  assert.deepEqual(f.sources(s), [3, 12]);
  assert.ok(f.order(s, 7));
  const log = [];
  while (f.batch && s[30] < 300) {
    const cmd = f.next(s);
    if (cmd) log.push([s[30], cmd]);
    wasm.step_skirmish(-1, -1, cmd);
    s = read();
  }
  assert.deepEqual(log, [[210, 20], [211, 8], [225, 20], [226, 8],
    [240, 20], [241, 8], [255, 29], [256, 8]]);
  assert.deepEqual([s[93], s[237], s[157]], [0, 0, 4]);
  assert.deepEqual([s[94], s[238]], [3, 1], 'existing trips continue');
  assert.equal(f.batch, null);
  assert.equal(f.multiActive(), false);
});
