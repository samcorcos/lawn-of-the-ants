'use strict';
// Run with node starts.test.cjs after building target/play.wasm.
// One winning tape per tuning map and gap, selected retrospectively from 60
// fixed-party plans against Mobile. This tests reachability, not fairness,
// generalization, or whether a new player could discover these solutions.
// Public player snapshots only. Nothing in the game loads this fixture.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const maps = require('./starts.json');
const gaps = [360, 560, 760];
const binary = new WebAssembly.Module(readFileSync(__dirname + '/target/play.wasm'));
const wasm = new WebAssembly.Instance(binary).exports;
const decoder = new TextDecoder('utf-8', { fatal: true });
function read() {
  const ptr = wasm.snapshot();
  return JSON.parse(decoder.decode(new Uint8Array(wasm.memory.buffer, ptr, wasm.size())));
}

// Tokens begin with the zero-based two-second turn. Scout open ground with
// n/c/s/e, a known site with N/C/S, or a charted food patch with p<index>.
// +/- adjusts a food trail. N/C/S<mask> deploys workers, r<mask> recalls
// them and !N/!C/!S funds brood. Indices and worker bits are zero-based.
const ground = { n: [1825, 600], c: [1825, 1200], s: [1825, 1800], e: [1800, 2200] };
function order(s, op) {
  const key = op[0];
  const id = Number(op.slice(1));
  const scout = (x, y) => {
    assert.ok(!s.returning, 'scout is delivering');
    return [1, x, y];
  };
  if (Object.hasOwn(ground, op)) return scout(...ground[op]);
  if ('+-p'.includes(key)) {
    const p = s.patches[id];
    assert.ok(p, 'uncharted patch');
    if (key === 'p') return scout(p.x, p.y);
    if (key === '+') {
      assert.ok(p.stock || p.kind === 0);
      assert.ok(p.target < s.workers.filter((w) => w.order < 2).length);
      return [2, id, 0];
    }
    assert.ok(p.target > 0);
    return [3, id, 0];
  }
  if (key === 'r') return [5, id, 0];
  const i = 'NCS'.indexOf(key === '!' ? op[1] : key);
  const site = s.sites[i];
  assert.ok(site, 'uncharted shelter');
  if (key === '!') {
    const mask = site.residents;
    assert.ok(!site.paid && (mask & (mask - 1)) && s.food[0] >= 8 && s.food[1] >= 6);
    return [6, i, 0];
  }
  return op.length === 1 ? scout(site.x, site.y) : [4, id, i];
}

function replay(map, gap, tape) {
  wasm.new_game(map, gap, 2, 0);
  let tick = 0;
  for (const token of tape.split(' ')) {
    const [, turn, op] = /^(\d+)([ncse]|[p+-]\d+|![NCS]|[NCS]|[NCSr]\d+)$/.exec(token);
    const at = Number(turn) * 60;
    assert.ok(at >= tick && at < 9000, 'invalid order time');
    while (tick < at) {
      wasm.step(0, 0, 0);
      tick++;
    }
    const s = read();
    assert.equal(s.tick, at);
    assert.equal(s.result, null);
    const cmd = order(s, op);
    if (cmd[0] === 4 || cmd[0] === 5) assert.ok(cmd[1] >= 1 && cmd[1] <= 63);
    wasm.step(...cmd);
    tick++;
  }
  for (; tick < 9000; tick++) wasm.step(0, 0, 0);
  const end = read();
  assert.equal(end.result, 1);
  assert.equal(end.sites.filter((p) => p?.ticks === 360).length, 2);
  return end.tick;
}

assert.equal(maps.length, 32);
const times = [];
for (const [map, tapes] of maps.entries()) {
  assert.equal(tapes.length, gaps.length);
  for (const [i, gap] of gaps.entries()) {
    try {
      times.push(replay(map, gap, tapes[i]));
    } catch (cause) {
      throw new Error(`Map ${map}, gap ${gap}, tick ${read().tick}`, { cause });
    }
  }
}
console.log(`${times.length} From Nest wins against Mobile, ticks ${Math.min(...times)}–${Math.max(...times)}`);
