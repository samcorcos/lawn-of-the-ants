'use strict';
// node interpolation.test.cjs · Capture the same centers used for picking.
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const assert = require('node:assert/strict');
const { runInNewContext } = require('node:vm');
const ctx = { canvas: { width: 1200, height: 800 }, drawImage() {} };
const cam = { x: 0, y: 0, z: 1, w: 1200, h: 800 };
let time;
const env = {
  document: { createElement: () => ({}) },
  location: { search: '' },
  URLSearchParams,
  createSwarm(layer) {
    assert.deepEqual([layer.width, layer.height], [1200, 800]);
    return {
      ready: true,
      draw: (poses) => {
        time = poses[0];
      },
    };
  },
  live: (s, p) => s.fog[Math.floor(p.y / 37.5) * 96 + Math.floor(p.x / 37.5)] === 2,
};
runInNewContext(readFileSync(join(__dirname, 'actors.js'), 'utf8'), env);
const draw = env.makeActors(ctx.canvas);
function view(tick) {
  return {
    tick,
    home: [100, 600],
    scout: [300 + 5 * tick, 400],
    workers: [400, 600].map((x) => ({ x: x + 3 * tick, y: 300, order: 0 })),
    enemy: [null, [800 + 3 * tick, 200], null, null, null, null, null],
    sites: [null, null, null],
    fog: Array(6144).fill(2),
  };
}
function show(s, phase, issued) {
  const before = JSON.stringify(s);
  draw(ctx, s, cam, null, phase, issued);
  assert.equal(JSON.stringify(s), before);
  return [...draw.centers().slice(0, 3), draw.enemyCenters()[1]].map((p) => p?.[0]);
}

// A command issued on this tick must never snap the whole scene forward.
// Compare a scout, two deployed workers and a visible rival on the same stride.
for (const [cmd, mask] of [
  [[1, 700, 400], 1],
  [[4, 1, 2], 2],
  [[5, 2, 0], 4],
  [[4, 3, 1], 6],
  [[2, 7, 0], 0],
  [[3, 3, 0], 0],
  [[6, 2, 0], 0],
]) {
  draw.reset();
  show(view(0), 1);
  show(view(1), 0.5);
  const result = show(view(2), 0.5, cmd);
  const midpoint = [307.5, 404.5, 604.5, 804.5];
  const current = [310, 406, 606, 806];
  assert.deepEqual(
    result,
    midpoint.map((x, i) => (mask & (1 << i) ? current[i] : x)),
    String(cmd),
  );
}

assert.equal(show(view(3), 0.5)[0], 312.5);
assert.equal(show(view(3), 1)[0], 315);
const paused = time;
assert.equal(show(view(3), 0.6)[0], 315);
assert.equal(time, paused, 'Resume rewound a stride');
assert.equal(show(view(9), 0.5)[0], 345, 'Blended across skipped ticks');
const hidden = view(10);
hidden.enemy[1] = null;
assert.equal(show(hidden, 0.5)[3], undefined);
const newlySeen = view(11);
newlySeen.enemy[1] = [824, 200];
assert.equal(show(newlySeen, 0.5)[3], 824, 'Blended a newly visible rival');
const edge = view(12);
edge.enemy[1] = [827, 200];
edge.fog[5 * 96 + 21] = 1; // Previous x < 825 now in fog. New point still live.
assert.equal(show(edge, 0.5)[3], 827, 'Blended from a stale report');
const packed = view(13);
packed.enemy[2] = [830, 200];
packed.enemy[1] = [950, 100];
show(packed, 0.5);
assert.equal(draw.enemyCenters()[2][0], 830, 'Blended a repacked rival');
const nursing = view(14);
nursing.sites[0] = { nurse: 1 };
assert.equal(show(nursing, 0.5)[1], undefined);
draw.reset();
assert.equal(draw.blending(), false);
console.log('PASS · per-order interpolation, pause, reset, dropped frames, visibility and packing');
