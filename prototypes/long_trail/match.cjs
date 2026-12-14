// Replay a known line against Wild in the shipped engine, with no renderer.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const game = new WebAssembly.Module(fs.readFileSync('target/game.wasm'));
const decoder = new TextDecoder();

function play(commands) {
  const w = new WebAssembly.Instance(game).exports;
  w.init(2026, 1);
  let cursor = 0;
  for (let tick = 0; tick <= 15000; tick++) {
    while (commands[cursor]?.[0] === tick) {
      w.order(...commands[cursor++].slice(1));
    }
    if (tick % 30 === 0) {
      const view = new Uint8Array(w.memory.buffer, w.view(), w.len());
      const state = JSON.parse(decoder.decode(view));
      if (state.end) return state;
    }
    w.step();
  }
  assert.fail('The match did not finish within the test budget');
}

// tick, selection mask, job, target x, target y, patch
const orders = [
  [0, 1, 1, 970, 460, -1],
  [0, 14, 2, 710, 1097, 0],
  [60, 112, 2, 665, 1495, 2],
  [120, 384, 2, 946, 436, 6],
  [240, 1, 1, 2420, 690, -1],
  [540, 1, 1, 3170, 1000, -1],
  ...[[660, 1038], [840, 96], [960, 2064], [1440, 12288],
      [1980, 49152], [2460, 196608]].map(([t, ants]) => [t, ants, 5, 590, 1180, -1]),
  [3000, (1 << 20) - 1, 6, 3145, 1200, -1],
];

const idle = play([]);
const raid = play(orders);
console.log('Idle', idle.end, idle.tick, 'Raid', raid.end, raid.tick);
assert.equal(idle.end, -1);
assert.equal(raid.end, 1);
assert.ok(raid.met && raid.delivered > 0);
