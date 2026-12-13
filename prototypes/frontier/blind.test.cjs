'use strict';
// Run after building target/play.wasm. Counterexamples on tuning map 5.
// All orders are fixed before play. Neither rival reports nor the
// observed clock progress influence the tape.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const wasm = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(__dirname + '/target/play.wasm')))
  .exports;

function read() {
  const p = wasm.snapshot();
  return JSON.parse(new TextDecoder().decode(new Uint8Array(wasm.memory.buffer, p, wasm.size())));
}

function compare(leave, north, south, five, six = five) {
  const orders = new Map([
    [leave, [4, 7, 0]], // 1, 2, 3 north
    [leave + 60, [4, 56, 2]], // 4, 5, 6 south
    [north, [6, 0, 0]],
    [south, [6, 2, 0]],
  ]);
  replay(orders, [five, six].entries());
}

function replay(orders, cases) {
  for (const [rival, expected] of cases) {
    wasm.new_game(5, 360, rival, 1);
    const label = JSON.stringify({ orders: [...orders], rival });
    for (let t = 720; t < expected[1]; t++) {
      const cmd = orders.get(t);
      if (!cmd) {
        wasm.step(0, 0, 0);
        continue;
      }
      const s = read();
      assert.equal(s.tick, t, label);
      const [kind, a, b] = cmd;
      if (kind === 4) assert.ok(s.sites[b], label);
      else {
        const site = s.sites[a];
        assert.ok(!site.paid && s.food[0] >= 8 && s.food[1] >= 6, label);
        assert.ok(site.residents & (site.residents - 1), label); // at least two on site
      }
      wasm.step(...cmd);
    }
    const finish = read();
    assert.deepEqual([finish.result, finish.tick], expected, label);
    assert.ok(finish.sites[0].paid && finish.sites[2].paid, label);
  }
}

// All four departures accept the same payment times. One later payment
// slot still wins. Two slots later the five-worker rival draws.
for (const leave of [720, 780, 840, 900]) compare(leave, 1320, 1380, [1, 1740]);
compare(720, 1080, 1380, [1, 1740]); // earliest legal north payment
compare(900, 1380, 1440, [1, 1800]);
compare(900, 1440, 1500, [0, 1860], [1, 1860]);
// Leaving a slot later changes who is carrying. Pay once two have arrived.
compare(960, 1560, 1620, [-1, 1860], [1, 1980]);
console.log('PASS · one blind split beats both rushes on map 5, with timing controls');

// A 4+2 split beats three presets before the fifth order. Against the
// split rival, south hatches at 1800 while north is stuck at 329/360.
const regroup = new Map([
  [720, [4, 15, 0]], // 1–4 north
  [780, [4, 48, 2]], // 5–6 south
  [1080, [6, 0, 0]],
  [1440, [6, 2, 0]],
]);
replay(regroup, [[5, [-1, 3428]]]);
regroup.set(1800, [4, 48, 0]); // 5–6 north
replay(regroup, [
  [0, [1, 1800]],
  [1, [1, 1800]],
  [4, [1, 1800]],
  [5, [1, 2031]],
]);
console.log('PASS · blind regroup beats the four original presets on map 5');
