'use strict';
// node reinforcement.test.cjs after building target/play.wasm.
// Map 5 only. These rivals counter the specific 4+2 regroup script in
// blind.test.cjs. The common reply below shows why this reversal alone
// cannot establish that scouting is necessary to win.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const wasm = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(__dirname + '/target/play.wasm')))
  .exports;

function read() {
  const p = wasm.snapshot();
  return JSON.parse(new TextDecoder().decode(new Uint8Array(wasm.memory.buffer, p, wasm.size())));
}

const NORTH = 0;
const CENTER = 1;
const SOUTH = 2;
const deploy = (mask, site) => [4, mask, site];
const fund = (site) => [6, site, 0];

function opening(rival) {
  wasm.new_game(5, 360, rival, 1);
  const { enemy, ...state } = read();
  assert.equal(state.tick, 720);
  return { enemy, state };
}

// Count only visible workers standing at the three markers. No opponent
// identifier or concealed destinations are needed to pick a reinforcement.
const baseline = opening(0).state;
function reports(rival) {
  const { enemy, state } = opening(rival);
  assert.deepEqual(state, baseline, 'unexpected non-contact clue for rival ' + rival);
  return state.sites.map(({ x, y }) => enemy.slice(1).filter((p) => p && p[0] === x && p[1] === y).length);
}
assert.deepEqual(reports(6), [2, 4, 0]);
assert.deepEqual(reports(7), [4, 2, 0]);

function replay(rival, orders, result, end) {
  const label = JSON.stringify({ rival, orders: [...orders] });
  opening(rival);
  for (let tick = 720; tick < end; tick++) {
    const cmd = orders.get(tick);
    if (!cmd) {
      wasm.step(0, 0, 0);
      continue;
    }
    assert.equal(read().tick, tick, label);
    wasm.step(...cmd);
    const s = read();
    const [kind, a, b] = cmd;
    if (kind === 6) {
      assert.ok(s.sites[a].paid, label);
    } else {
      s.workers.forEach((worker, i) => {
        if (a & (1 << i)) assert.equal(worker.order, b + 2, label);
      });
    }
  }
  const s = read();
  assert.deepEqual([s.result, s.tick], [result, end], label);
}

// Only the site of the four-worker commitment changes. The last order
// matters only if play continues beyond the south hatch at tick 1800.
function reinforce(site) {
  return new Map([
    [720, deploy(15, site)], // 1–4
    [780, deploy(48, SOUTH)], // 5–6
    [1080, fund(site)],
    [1440, fund(SOUTH)],
    [1800, deploy(48, site)],
  ]);
}
for (const rival of [6, 7]) {
  const counts = reports(rival);
  const lighter = counts[NORTH] < counts[CENTER] ? NORTH : CENTER;
  replay(rival, reinforce(lighter), 1, 1800);
  replay(rival, reinforce(lighter === NORTH ? CENTER : NORTH), -1, 3428);
}

// The two new rivals alone can still be beaten without reading a report.
const blind = new Map([
  [720, deploy(56, CENTER)], // 4–6
  [780, deploy(7, NORTH)], // 1–3
  [1320, fund(NORTH)],
  [1380, fund(CENTER)],
]);
// Hold the number and timing of orders fixed. The opening report alone
// chooses the first shelter. Both wins take 26 fewer seconds than blind.
for (const rival of [6, 7]) {
  replay(rival, blind, 1, 2520);
  const counts = reports(rival);
  const lighter = counts[NORTH] < counts[CENTER] ? NORTH : CENTER;
  for (const first of [NORTH, CENTER]) {
    const reply = new Map([
      [720, deploy(7, first)],
      [780, deploy(56, SOUTH)],
      [1320, fund(first)],
      [1380, fund(SOUTH)],
    ]);
    if (first === lighter) replay(rival, reply, 1, 1740);
    else replay(rival, reply, -1, 2160);
  }
}
for (const [rival, end] of [
  [0, 1860],
  [1, 2160],
  [4, 1860],
  [5, 1900],
]) replay(rival, blind, -1, end);
console.log('PASS · lighter garrison reverses the 4+2 choice, blind reply loses to all four earlier presets');
