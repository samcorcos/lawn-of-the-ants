'use strict';
// Run with node --test crew.test.cjs. Only the final integration test needs
// the existing target/yard.wasm produced by the standard offline build.
const assert = require('node:assert/strict');
const test = require('node:test');
const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const { CrewPlan } = require('./crew.js');

const row = (i) => 40 + 16 * i;
function site(s, i, kind, assigned = 0) {
  const r = row(i);
  s[r + 4] = 1;
  s[r + 2] = 8;
  s[r + 5] = assigned;
  s[r + 10] = kind;
  s[r + 11] = 1;
}
function start(mode = 'hold') {
  const s = new Float32Array(6848);
  s[3] = 24;
  s[9] = 7;
  s[24] = 6;
  site(s, 5, 0);
  site(s, 1, 2);
  site(s, 3, 1);
  const plan = new CrewPlan();
  plan.setMode(mode);
  return { s, plan };
}
// Apply only the changes needed by this observation fixture. Do not emulate
// travel, colony economics, nursing or recruitment.
function step(plan, s, action = 0, automatic = true) {
  const old = s.slice();
  if (action) {
    const i = (action - 1) % 16;
    const delta = action <= 16 ? 1 : -1;
    assert.ok(s[24] > 0 || delta < 0);
    s[row(i) + 5] += delta;
    s[24] -= delta;
  }
  s[0] = ++s[30] / 30;
  plan.update(old, s, automatic ? action : 0);
}
function until(plan, s, tick) {
  while (s[30] < tick) step(plan, s);
}

test('manual is inert and rejected input cannot erase a valid order', () => {
  const { s } = start();
  const plan = new CrewPlan();
  assert.equal(plan.mode, 'manual');
  assert.equal(plan.set(s, 5, 1), false);
  assert.equal(plan.next(s, [5]), 0);
  plan.setMode('hold');
  assert.ok(plan.set(s, 5, 12));
  for (const goal of [-1, 13, 2.5, '2', null, NaN]) assert.equal(plan.set(s, 5, goal), false);
  for (const i of [-1, 0, 1.5, 16, '5']) assert.equal(plan.set(s, i, 1), false);
  assert.equal(plan.setMode('unknown'), false);
  assert.equal(plan.target(5), 12);
  s[2] = 4;
  assert.equal(plan.next(s, [5]), 0);
  assert.equal(plan.set(s, 5, 1), false);
});

test('same-tick guard, discovery ties, largest gap and scoped manual override', () => {
  const { s, plan } = start();
  const known = [5, 3, 1];
  for (const i of known) plan.set(s, i, 2);
  assert.equal(plan.next(s, known), 6);
  assert.equal(plan.next(s, known), 0);
  step(plan, s, 6);
  for (let t = 1; t < 15; t++) {
    assert.equal(plan.next(s, known), 0);
    step(plan, s);
  }
  assert.ok(plan.release(3)); // player overrides exactly this trail
  assert.equal(plan.release(3), false);
  assert.equal(plan.target(5), 2);
  assert.equal(plan.next(s, known), 2); // fly now has the largest shortage
  step(plan, s, 2);
  plan.clear();
  assert.equal(s[row(5) + 5], 1);
  assert.equal(s[row(1) + 5], 1);
  assert.equal(plan.target(1), null);
  assert.equal(plan.target(5), null);
});

test('blocked goals wait for free workers and never borrow reserved labor', () => {
  const { s, plan } = start();
  s[12] = 1; // pending nurse
  s[553] = 1; // gathering
  s[563] = 3;
  s[24] = 0; // the engine accounts for all reservations
  s[row(3) + 5] = 2;
  plan.set(s, 1, 3);
  assert.equal(plan.next(s, [1, 3]), 0);
  assert.match(plan.status(s, 1), /Waiting/);
  until(plan, s, 15);
  s[24] = 3; // hatch and nurse return
  assert.equal(plan.next(s, [1, 3]), 2);
  step(plan, s, 2);
  plan.setMode('bulk');
  assert.equal(plan.target(1), null);
  assert.equal(s[row(3) + 5], 2);
  assert.equal(s[row(1) + 5], 1);
});

test('finite depletion recalls in stages, zero auto-releases, clover stays pinned', () => {
  const { s, plan } = start();
  s[row(1) + 5] = 2;
  s[24] -= 2;
  s[row(5) + 2] = 0;
  plan.set(s, 1, 2);
  plan.set(s, 5, 1);
  const old = s.slice();
  s[row(1) + 2] = 0;
  plan.update(old, s, 0);
  assert.equal(plan.target(1), 0);
  assert.equal(plan.set(s, 1, 3), false);
  assert.match(plan.status(s, 1), /Recall/);
  assert.equal(plan.next(s, [5, 1]), 6); // free worker fills a shortage first
  step(plan, s, 6);
  for (const t of [15, 30]) {
    until(plan, s, t);
    assert.equal(plan.next(s, [5, 1]), 18);
    step(plan, s, 18);
  }
  assert.equal(plan.target(1), null);
  assert.equal(plan.target(5), 1);
  assert.ok(plan.set(s, 5, 0));
  assert.equal(plan.target(5), 0);
  until(plan, s, 45);
  step(plan, s, plan.next(s, [5, 1]));
  assert.equal(plan.target(5), null);
});

test('bulk is one directional batch and only the latest valid edit replaces it', () => {
  const { s, plan } = start('bulk');
  assert.ok(plan.set(s, 3, 4));
  assert.equal(plan.set(s, 5, 7), false);
  assert.equal(plan.target(3), 4);
  assert.ok(plan.set(s, 5, 2));
  assert.equal(plan.target(3), null);
  step(plan, s, plan.next(s, [5, 3]));
  until(plan, s, 15);
  step(plan, s, plan.next(s, [5, 3]));
  assert.equal(plan.target(5), null);
  step(plan, s, 22, false);
  until(plan, s, 30);
  assert.equal(plan.next(s, [5, 3]), 0);
  assert.ok(plan.set(s, 5, 2));
  const old = s.slice();
  s[row(5) + 5] = 3; // first delivery overshoots
  plan.update(old, s, 0);
  assert.equal(plan.target(5), null);
  assert.equal(plan.next(s, [5]), 0);
  plan.set(s, 5, 0);
  step(plan, s, plan.next(s, [5]));
  assert.equal(s[row(5) + 5], 2);
  plan.release(5);
  assert.equal(s[row(5) + 5], 2);
});

test('bulk never waits for new workers or grows into a refill loop', () => {
  const { s, plan } = start('bulk');
  plan.set(s, 1, 2);
  step(plan, s, plan.next(s, [1]));
  const old = s.slice();
  s[24] = 0;
  plan.update(old, s, 0);
  assert.equal(plan.target(1), null);
  s[24] = 5;
  until(plan, s, 15);
  assert.equal(plan.next(s, [1]), 0);
  plan.set(s, 1, 2);
  s[row(1) + 2] = 0;
  assert.equal(plan.next(s, [1]), 0);
  assert.equal(plan.target(1), null);
});

test('scheduler can only read allowed view fields, stale stock persists until observed', () => {
  const { s, plan } = start();
  const r = row(3);
  s[r + 11] = 0;
  s[0] = 25;
  s[30] = 750;
  s[3] = 7;
  plan.set(s, 3, 2);
  const allowed = new Set([2, 24, 30]);
  for (let i = 0; i < 16; i++) for (const j of [2, 4, 5, 10]) allowed.add(row(i) + j);
  const filtered = new Proxy(s, {
    get(view, key) {
      assert.ok(allowed.has(Number(key)), 'Unexpected scheduler read ' + key);
      return view[key];
    },
  });
  assert.equal(plan.next(filtered, [5, 3]), 4);
  step(plan, s, 4);
  until(plan, s, 765);
  assert.equal(plan.next(filtered, [5, 3]), 4);
  step(plan, s, 4);
  until(plan, s, 780);
  s[r + 11] = 1;
  s[r + 2] = 0;
  assert.equal(plan.next(filtered, [5, 3]), 20);
});

test('low sugar warns on protein and stale finite sources only after 15 seconds', () => {
  const { s, plan } = start();
  for (const i of [1, 3, 5]) {
    plan.set(s, i, 1);
    s[row(i) + 11] = 0;
    assert.equal(plan.risk(s, i), false);
  }
  s[3] = s[9];
  s[0] = 15;
  assert.equal(plan.risk(s, 1), true);
  assert.equal(plan.risk(s, 3), false);
  s[0] = 18;
  assert.equal(plan.risk(s, 3), true);
  assert.match(plan.status(s, 3), /18s/);
  assert.equal(plan.risk(s, 5), false);
  plan.release(1);
  assert.equal(plan.risk(s, 1), false);
});

test('worker-seconds track risky helper additions through release and stop at removal', () => {
  const { s, plan } = start();
  const name = (i) => ['','Fly A','','Plum B'][i];
  plan.set(s, 1, 2);
  step(plan, s, plan.next(s, [1]));
  until(plan, s, 15);
  step(plan, s, plan.next(s, [1]));
  plan.clear();
  until(plan, s, 30); // 30 ticks for the first slot and 15 for the second
  assert.match(plan.summary(name), /Fly A \(protein\) 1\.5/);
  step(plan, s, 18, false);
  until(plan, s, 60);
  step(plan, s, 18, false);
  step(plan, s, 2, false);
  until(plan, s, 480);
  s[row(3) + 11] = 0;
  plan.set(s, 3, 1);
  step(plan, s, plan.next(s, [3]));
  s[row(3) + 11] = 1;
  until(plan, s, 510);
  assert.match(plan.summary(name), /Fly A \(protein\) 2\.5.*Plum B \(stale sighting\) 1\.0/);
  plan.reset();
  assert.equal(plan.mode, 'hold');
  assert.match(plan.summary(name), /No tracked/);
});

test('first-delivery bonus, fresh fruit and manual work are not counted as risky refills', () => {
  const { s, plan } = start();
  step(plan, s, 2, false);
  until(plan, s, 15);
  plan.set(s, 1, 3);
  const old = s.slice();
  const act = plan.next(s, [1]);
  s[row(1) + 5] += 2; // potential first-recruitment grants obscure any net helper gain
  s[row(1) + 14] = 1;
  plan.update(old, s, act);
  plan.clear();
  until(plan, s, 30);
  plan.set(s, 3, 1);
  step(plan, s, plan.next(s, [3]));
  until(plan, s, 60);
  assert.match(plan.summary(), /No tracked/);
});

const wasmFile = join(__dirname, 'target', 'yard.wasm');
test('actual Planter snapshot accepts helper orders and first recruit overshoot corrects', {
  skip: !existsSync(wasmFile) && 'Run python3 build.py for the optional WASM integration',
}, () => {
  const wasm = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(wasmFile))).exports;
  const read = () => {
    const ptr = wasm.snapshot();
    return new Float32Array(wasm.memory.buffer, ptr, 6848).slice();
  };
  wasm.reset_planter(7);
  let s = read();
  const i = Array.from({length:16}, (_, n) => n).find(n => s[row(n) + 4]);
  const plan = new CrewPlan();
  plan.setMode('hold');
  plan.set(s, i, 1);
  const actions = [];
  for (let tick = 0; tick < 450; tick++) {
    const action = plan.next(s, [i]);
    if (action) actions.push([tick, action]);
    const old = s;
    wasm.step(-1, -1, action);
    s = read();
    plan.update(old, s, action);
  }
  assert.deepEqual(actions.map(([, a]) => a), [i + 1, i + 17, i + 17]);
  assert.ok(actions.every(([t]) => t % 15 === 0));
  assert.equal(s[row(i) + 5], 1);
  assert.equal(s[row(i) + 14], 1);
});

test('Hold zero covers an imminent scout recruitment but Release cancels it', () => {
  const { s, plan } = start();
  s[300] = 3;
  s[301] = 2;
  assert.ok(plan.set(s, 3, 0));
  assert.equal(plan.status(s, 3), 'Waiting for return');
  assert.ok(plan.release(3));
  s[row(3) + 14] = 1;
  s[row(3) + 5] = 2;
  assert.equal(plan.next(s, [3]), 0);
  assert.equal(plan.target(3), null);
  s[row(1) + 6] = 1;
  plan.set(s, 1, 0);
  const old = s.slice();
  s[row(1) + 6] = 0; // returned empty, no first-delivery event
  plan.update(old, s, 0);
  assert.equal(plan.target(1), null);
});

test('Planter seed 7 depleted fly stays recalled through first delivery', {
  skip: !existsSync(wasmFile) && 'Run python3 build.py for the optional WASM integration',
}, () => {
  const wasm = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(wasmFile))).exports;
  const read = () => {
    const ptr = wasm.snapshot();
    return new Float32Array(wasm.memory.buffer, ptr, 6848).slice();
  };
  wasm.reset_planter(7);
  const plan = new CrewPlan();
  plan.setMode('hold');
  let s = read();
  let i;
  let waiting = false;
  let lateRecruitment = false;
  for (let tick = 0; tick < 540; tick++) {
    if (tick === 60) {
      i = Array.from({ length: 16 }, (_, n) => n).find(n => s[row(n) + 10] === 2);
      assert.ok(plan.set(s, i, 4));
    }
    const action = plan.next(s, i === undefined ? [] : [i]);
    const old = s;
    wasm.step(tick ? -1 : 700, tick ? -1 : 700, action);
    s = read();
    plan.update(old, s, action);
    if (i === undefined) continue;
    const r = row(i);
    if (!s[r + 2] && !s[r + 5] && s[r + 6] && !s[r + 14]) {
      waiting = true;
      assert.equal(plan.target(i), 0);
    }
    if (waiting && s[r + 14] && s[r + 5]) lateRecruitment = true;
  }
  assert.ok(waiting && lateRecruitment);
  assert.equal(s[row(i) + 5], 0);
  assert.equal(plan.target(i), null);
});
