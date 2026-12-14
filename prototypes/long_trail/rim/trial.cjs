// Replay scripted orders on the same terrain and change only the outer food budget.
const fs = require('node:fs');
const wasm = new WebAssembly.Module(fs.readFileSync('target/game.wasm'));
const decoder = new TextDecoder();
const FPS = 30;
const lastOrder = 135 * FPS;
const samples = new Set([102 * FPS, 180 * FPS, 360 * FPS]);

function run(budget, plan, tape) {
  const game = new WebAssembly.Instance(wasm).exports;
  game.init(tape.seed | (budget === 'lean' ? 1 << 30 : 0), tape.level);
  let cursor = 0;
  let stopped = null;
  for (let tick = 0; tick <= 360 * FPS; tick++) {
    while (tape.orders[cursor]?.[0] === tick) {
      const [, ...order] = tape.orders[cursor++];
      if (plan === 'attack' || tick <= lastOrder) game.order(...order);
    }
    if (tick === tape.tick && plan === 'attack') game.order(tape.selection, 6, 3145, 1200, -1);
    // One run automatically replaces missing haulers. The other leaves vacancies open.
    if (tick === lastOrder && plan === 'staffed') game.order(1, 19, 3, 0, 11);
    if (tick % FPS === 0) {
      const ptr = game.view();
      const bytes = new Uint8Array(game.memory.buffer, ptr, game.len());
      const state = JSON.parse(decoder.decode(bytes));
      if (state.route?.stopped && stopped === null) stopped = tick / FPS;
      const done = state.end || state.royal === 2401;
      if (done || samples.has(tick)) {
        const attacking = state.ants.filter(a => !a.side && a.job === 6).length;
        console.log(budget, plan, tick / FPS, state.end, state.nests[0].count,
          state.delivered, state.royal, state.lost, stopped ?? '-', attacking);
      }
      if (done) return;
    }
    game.step();
  }
}

console.log('budget plan seconds result ants food queen losses stopped_s attackers');
for (const budget of ['lush', 'lean']) {
  run(budget, 'attack', require('./army.json'));
  run(budget, 'staffed', require('./landing.json'));
  run(budget, 'manual', require('./landing.json'));
}
