'use strict';
// Run after building target/play.wasm.
// Every observation below comes from a fresh snapshot of the unmodified WASM.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
// Shared prefix of 600-210-fed and 330-021-fed, seed 5, west, d=360.
const opening = [
  [0, 1, 1800, 1560],
  [60, 2, 15, 0],
  [180, 2, 10, 0],
  [240, 1, 1800, 840],
  [300, 2, 10, 0],
  [360, 2, 10, 0],
  [420, 2, 10, 0],
  [480, 2, 10, 0],
  [540, 1, 1800, 1200],
];
const plans = require('./play-wins.json').map(
  (rows) => new Map([...opening, ...rows].map(([tick, ...cmd]) => [tick, cmd])),
);
const binary = new WebAssembly.Module(readFileSync(__dirname + '/target/play.wasm'));
const wait = [0, 0, 0];

function game(rival, opening = 0, map = 5, spacing = 360) {
  const wasm = new WebAssembly.Instance(binary).exports;
  const decode = new TextDecoder('utf-8', { fatal: true });
  wasm.new_game(map, spacing, rival, opening);
  function read() {
    const ptr = wasm.snapshot();
    return JSON.parse(decode.decode(new Uint8Array(wasm.memory.buffer, ptr, wasm.size())));
  }
  function advance(n, cmd = wait) {
    wasm.step(...cmd);
    for (let i = 1; i < n; i++) wasm.step(...wait);
  }
  function run(n, cmd) {
    advance(n, cmd);
    return read();
  }
  return { read, run, advance, reset: wasm.new_game };
}

// Independent cell-center raster using only the player's surface observers.
// Idle foragers at home add no coverage beyond the home disc.
function inspect(s, previous) {
  const expected = new Uint8Array(96 * 64);
  function reveal(x, y, radius) {
    for (let row = 0; row < 64; row++) {
      const dy = 37.5 * (row + 0.5) - y;
      if (Math.abs(dy) > radius) continue;
      for (let col = 0; col < 96; col++) {
        const dx = 37.5 * (col + 0.5) - x;
        if (dx * dx + dy * dy <= radius * radius) expected[96 * row + col] = 1;
      }
    }
  }
  reveal(...s.home, 375);
  reveal(...s.scout, 410);
  s.workers.forEach(({ x, y }, i) => {
    if (!s.sites.some((site) => site?.nurse === i + 1)) reveal(x, y, 155);
  });
  assert.equal(s.fog.length, expected.length);
  for (let i = 0; i < expected.length; i++) {
    assert.equal(s.fog[i] === 2, !!expected[i], 'sight at tick ' + s.tick + ', cell ' + i);
    if (previous?.fog[i]) assert.ok(s.fog[i], 'lost charted ground');
    if (!s.tick && !expected[i]) assert.equal(s.fog[i], 0);
  }
  const cell = (x, y) => s.fog[96 * Math.floor(y / 37.5) + Math.floor(x / 37.5)];
  let gap = false;
  s.enemy.forEach((p, i) => {
    if (!p && i) gap = true;
    if (p) {
      assert.ok(!gap, 'holes in packed contacts');
      assert.equal(cell(...p), 2, 'enemy outside current sight');
    }
  });
  s.sites.forEach((site, i) => {
    const fog = cell(1800, 840 + 360 * i);
    assert.equal(!!site, !!fog, 'shelter chart differs from terrain');
    if (site) assert.equal(site.visible, fog === 2);
  });
  s.patches.forEach((p, i) => {
    if (!p) return;
    const fog = cell(p.x, p.y);
    assert.ok(fog, 'food on unknown ground');
    assert.equal(p.last === s.tick, fog === 2);
    const old = previous?.patches[i];
    if (old && p.last === old.last) assert.equal(p.stock, old.stock, 'remote stock update');
  });
}

function compareOpenings() {
  const games = [game(0), game(1)];
  let old;
  for (let tick = 0; tick <= 1080; tick += 60) {
    const prior = tick - 60;
    assert.deepEqual(plans[0].get(prior), plans[1].get(prior));
    const views = games.map((g, i) => {
      const s = tick ? g.run(60, plans[i].get(prior)) : g.read();
      assert.equal(s.tick, tick);
      inspect(s, old?.[i]);
      if (tick === 720) assert.deepEqual(s, game(i, 1).read(), 'preset must equal replay');
      return s;
    });
    const [five, six] = views;
    if (tick < 420) assert.ok(!five.enemy.some(Boolean));
    if (tick === 420) assert.ok(five.enemy.some(Boolean));
    if (tick <= 420) assert.deepEqual(five, six);
    if (tick === 480) assert.notDeepEqual(five.enemy, six.enemy);
    if (tick === 540) {
      const nearNorth = (s) =>
        s.enemy.slice(1).filter((p) => p && Math.floor(Math.hypot(p[0] - 1800, p[1] - 840)) <= 145).length;
      assert.deepEqual(views.map(nearNorth), [5, 6]);
    }
    // Even after contact, removing live reports must hide which opponent started.
    const blind = ({ enemy, ...rest }) => rest;
    assert.deepEqual(blind(five), blind(six), 'hidden rival difference at ' + tick);
    old = views;
  }
  assert.notDeepEqual(plans[0].get(1080), plans[1].get(1080));
}

function play(rival, plan) {
  const g = game(rival, 1);
  let s = g.read();
  while (s.result === null) {
    assert.ok(s.tick < 9000);
    const before = s;
    s = g.run(60, plan.get(s.tick));
    inspect(s, before);
    if (s.result === null) assert.equal(s.tick, before.tick + 60);
  }
  assert.deepEqual(g.run(60, [1, 600, 600]), s, 'terminal state must freeze');
  return [s.result, s.tick];
}

// Send only the scout. Different sightings must leave identical observations
// the very tick the last red falls back into fog, even with North charted.
function loseContact(rival) {
  const g = game(rival);
  const atNorth = g.run(540, [1, 1800, 840]);
  const last = g.run(74, [1, ...atNorth.home]);
  const gone = g.run(1);
  assert.equal(last.enemy.filter(Boolean).length, 5 + rival);
  assert.equal(last.sites[0].visible, true);
  assert.ok(gone.enemy.every((p) => p === null));
  assert.equal(gone.sites[0].visible, false);
  inspect(last, atNorth);
  inspect(gone, last);
  return gone;
}

function inputs() {
  const g = game(0);
  const start = g.read();
  const idle = g.run(1);
  const hidden = start.patches.indexOf(null);
  assert.ok(hidden >= 0 && start.sites.every((site) => site === null));
  for (const cmd of [
    [1, -1, 600],
    [1, 3600, 600],
    [1, 800, 2400],
    [2, hidden, 0],
    [2, 16, 0],
    [3, -1, 0],
    [4, 63, 0],
    [6, 0, 0],
    [257, 900, 900],
  ]) {
    assert.deepEqual(game(0).run(1, cmd), idle, 'invalid or unavailable order ' + cmd);
  }
  const session = game(0, 1);
  const takeover = session.run(1);
  session.reset(5, 360, 1, 0);
  assert.deepEqual(session.read(), start, 'new rival inherited contacts, food or chart history');
  for (const cmd of [
    [4, 0, 0],
    [4, 64, 0],
    [4, 257, 0],
    [4, -255, 0],
    [4, 1, 3],
    [5, 257, 0],
    [5, 1, 1],
    [6, 3, 0],
  ]) {
    assert.deepEqual(game(0, 1).run(1, cmd), takeover, 'invalid order ' + cmd);
  }
  const control = game(0);
  const move = [1, 1800, 840];
  assert.deepEqual(g.run(59, move), control.run(60), 'off-window order executed');
  assert.notDeepEqual(g.run(1, move).scout, control.run(1).scout, 'tick 60 order ignored');
  for (const rival of [2, 3]) {
    const other = game(rival, 1);
    assert.deepEqual(other.read(), start);
    assert.equal(other.run(60, move).tick, 60);
  }
  assert.deepEqual(game(99, 0, 5, -1).read(), start);
  for (const d of [560, 760]) {
    const { sites } = game(1, 0, 5, d).run(420, [1, 1800, 1200 - d]);
    assert.equal(sites[0].y, 1200 - d);
  }
}

function findRedNest() {
  const gameA = game(0), replay = game(0);
  const go = [1, 3000, 690], back = [1, 600, 1710];
  const cell = 96 * Math.floor(690 / 37.5) + Math.floor(3000 / 37.5);
  const check = (s, visibility) => {
    assert.equal(s.fog[cell], visibility);
    assert.deepEqual(s.redNest, visibility === 0 ? null : [3000, 690]);
    assert.equal(s.redNestVisible, visibility === 2);
  };
  check(gameA.read(), 0);
  check(gameA.run(415, go), 0);
  check(gameA.run(1), 2);
  check(gameA.run(124), 2);
  check(gameA.run(74, back), 2);
  check(gameA.run(1), 1);
  const home = gameA.run(585);
  check(home, 1);
  assert.ok(!home.enemy.some(Boolean));
  // More than 15s since the sighting. Restore without reading any frames.
  replay.advance(540, go);
  replay.advance(660, back);
  assert.deepEqual(replay.read(), home);
  gameA.reset(5, 360, 0, 0);
  check(gameA.read(), 0);
}

findRedNest();
compareOpenings();
assert.deepEqual(loseContact(0), loseContact(1));
inputs();
for (const rival of [0, 1]) {
  assert.deepEqual(play(rival, plans[rival]), [1, rival ? 1920 : 2220]);
  assert.deepEqual(play(rival, plans[1 - rival]), [-1, rival ? 3942 : 1860]);
}
console.log('PASS · live fog, preset parity, order windows, hidden rival and both crossed replies');
