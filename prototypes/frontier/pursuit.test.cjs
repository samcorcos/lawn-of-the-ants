'use strict';
// Run after building target/play.wasm. These are two diagnostic openings,
// not a policy that has been evaluated on fresh maps or with human players.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { makeScoutReport } = require('./march.js');
const binary = new WebAssembly.Module(readFileSync(__dirname + '/target/play.wasm'));
const decoder = new TextDecoder();
const workers = (s) => s.enemy.slice(1).filter(Boolean);
const same = ([x, y], [u, v]) => x === u && y === v;
const close = ([x, y], [u, v]) => Math.abs(x - u) <= 4 && Math.abs(y - v) <= 4;
const visits = (s, p) => workers(s).some((q) => same(q, p));

// Park at the flank, watch food, continue to the nest, or follow a departure.
function play(map, mode) {
  assert([1, 18].includes(map));
  const w = new WebAssembly.Instance(binary).exports;
  w.new_game(map, 560, 2, 0);
  const scout = makeScoutReport();
  const log = [];
  const tape = [];
  let flank, pickup, nest, departure, previous;
  for (let t = 0; t <= 9000; t++) {
    const ptr = w.snapshot();
    const s = JSON.parse(decoder.decode(new Uint8Array(w.memory.buffer, ptr, w.size())));
    assert.equal(s.tick, t);
    const heading = scout(s);
    log.push({ enemy: s.enemy, visible: s.sites[flank]?.visible, nest: s.redNestVisible });
    if (s.redNestVisible) {
      nest ??= t;
      if (visits(s, s.redNest) && !departure?.sent) departure = { t };
    }
    if (t >= 900 && !pickup) {
      s.patches.forEach((p, i) => {
        if (p?.kind === 3 && p.last === t && previous.patches[i]?.stock > p.stock && visits(s, [p.x, p.y])) {
          pickup = { t, pos: [p.x, p.y] };
        }
      });
    }
    if (s.result !== null) return { s, log, tape, pickup, nest, departure };
    previous = s;
    if (t % 60) {
      w.step(0, 0, 0);
      continue;
    }
    let cmd;
    const point = (i) => [1, s.sites[i].x, s.sites[i].y];
    if (!t) cmd = [1, 1800, 1200];
    if (t === 60) cmd = [2, s.patches.findIndex((p) => p?.kind === 0), 0];
    if ([180, 240, 360].includes(t)) {
      cmd = [2, s.patches.findIndex((p) => p?.kind === 3 && p.x < 1800), 0];
    }
    if (t === 300) {
      assert(['north', 'south'].includes(heading));
      // Search back along the red scout's observed approach.
      flank = heading === 'north' ? 2 : 0;
      cmd = [1, 1800, flank === 2 ? 1850 : 550];
    }
    const first = map === 1 ? flank : 1;
    const second = map === 1 ? 1 : flank;
    if (t === 720) cmd = [4, 7, first];
    if (t === 780) cmd = [4, 56, second];
    if (t === 840 && mode !== 'park') {
      const f = s.sites[flank];
      if (!s.patches.some((p) => p?.kind === 3 && Math.hypot(p.x - f.x, p.y - f.y) < 240)) cmd = point(1);
    }
    if (t === 960 && (mode === 'nest' || mode === 'follow')) {
      // Extend an unambiguous eastward movement toward the eastern eighth
      // of the board. Neither the aim nor the route uses hidden nest data.
      assert(!s.redNest && pickup);
      const [x, y] = pickup.pos;
      const observed = track(log, pickup.t, pickup.pos, t);
      assert.equal(observed.reason, 'visible');
      const [u, v] = observed.points.at(-1);
      assert(u - x >= 45);
      cmd = [1, 3150, Math.round((y + ((3150 - x) * (v - y)) / (u - x)) / 100) * 100];
    }
    if (t === 1140) cmd = [6, first, 0];
    if (t === (map === 1 ? 1320 : 1260)) cmd = [6, second, 0];
    // Once both nurseries are paid, use the next free turn to shadow
    // a surface worker heading west from the discovered entrance.
    if (
      mode === 'follow' &&
      !cmd &&
      s.sites.filter((p) => p?.paid).length === 2 &&
      s.redNestVisible &&
      departure &&
      !departure.sent &&
      t - departure.t <= 90
    ) {
      const travel = track(log, departure.t, s.redNest, t);
      if (travel.points.at(-1)[0] <= s.redNest[0] - 45) {
        cmd = point(flank);
        departure.sent = t;
      }
    }
    if (map === 18 && t === 1800) {
      assert.equal(s.sites[1].ticks, 360);
      assert.equal(s.sites[0].ticks, 116);
      cmd = [4, 7, 0];
    }
    if (cmd) {
      const [k, a, b] = cmd;
      if (k === 1) assert(!s.returning);
      if (k === 2) assert(s.patches[a]?.stock > 0);
      if (k === 4) assert(s.sites[b]);
      if (k === 6) {
        const p = s.sites[a];
        assert(!p.paid && p.residents & (p.residents - 1) && s.food[0] >= 8 && s.food[1] >= 6);
      }
      tape.push([t, ...cmd]);
    }
    w.step(...(cmd || [0, 0, 0]));
  }
  assert.fail('No result at dusk');
}

// The surface view has no persistent rival IDs. Require a unique adjacent
// position in both directions, and stop on the first crossing, merge or gap.
function track(log, start, origin, end) {
  const points = [origin];
  assert(visits(log[start], origin));
  for (let t = start + 1; t <= end; t++) {
    const next = workers(log[t]).filter((p) => close(p, points.at(-1)));
    if (!next.length) return { points, stop: t, reason: 'lost' };
    if (next.length !== 1 || workers(log[t - 1]).filter((p) => close(p, next[0])).length !== 1)
      return { points, stop: t, reason: 'ambiguous' };
    points.push(next[0]);
  }
  return { points, stop: end, reason: 'visible' };
}

for (const map of [1, 18]) {
  const [park, watch, nest, follow] = ['park', 'watch', 'nest', 'follow'].map((mode) => play(map, mode));
  const supply = map === 1;
  const { s, log, pickup, departure } = follow;
  assert.deepEqual(s.redNest, supply ? [3000, 1710] : [3000, 690]);
  assert.equal(follow.nest, supply ? 1131 : 1114);
  assert(!s.redNestVisible && !park.s.redNest && !watch.s.redNest);
  assert.equal(pickup.t, supply ? 908 : 916);
  const trace = track(log, pickup.t, pickup.pos, supply ? 1243 : 1258);
  assert.equal(trace.reason, supply ? 'ambiguous' : 'visible');
  assert.equal(trace.stop, supply ? 1111 : 1258);
  if (!supply) assert.deepEqual(trace.points.at(-1), s.redNest);
  const lost = track(watch.log, pickup.t, pickup.pos, 1243);
  assert.equal(lost.reason, 'lost');
  assert.equal(lost.stop, supply ? 983 : 1034);
  assert.equal(departure.t, supply ? 1355 : 1259);
  assert.equal(departure.sent, supply ? 1380 : 1320);
  const west = track(log, departure.t, s.redNest, supply ? 1680 : 1592);
  assert.equal(west.reason, 'visible');
  const stationary = track(nest.log, departure.t, s.redNest, 1500);
  assert.equal(stationary.reason, 'lost');
  assert.equal(stationary.stop, supply ? 1429 : 1333);
  const firstAtFlank = west.points.findIndex((p, i) => visits(park.log[departure.t + i], p));
  assert.equal(firstAtFlank, 220);
  assert.equal(
    west.points.findIndex((p) => p[0] <= s.redNest[0] - 45),
    13,
  );
  const dark = log.filter((p, i) => i >= 420 && !p.visible && park.log[i].visible).length;
  assert.equal(dark, supply ? 93 : 51);
  for (const r of [park, watch, nest, follow]) {
    assert.equal(r.s.result, 1);
    assert.equal(r.s.tick, supply ? 1680 : 2199);
    assert.deepEqual(r.s.food, park.s.food);
  }
  assert.equal(follow.tape.length - park.tape.length, supply ? 3 : 2);
  assert.equal(s.patches.filter(Boolean).length - park.s.patches.filter(Boolean).length, 2);
  console.log(
    'PASS map',
    map,
    'pickup',
    pickup.t,
    'track',
    trace.reason,
    trace.stop,
    'nest',
    follow.nest,
    'departure',
    departure.t,
    'redirect',
    departure.sent,
    'win',
    s.tick,
  );
}
