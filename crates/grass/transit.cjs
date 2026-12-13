'use strict';
// node transit.cjs. Exercise the real Grass simulation and tactical pose upload.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { readFileSync, mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const source = (path) => readFileSync(join(__dirname, path), 'utf8');
const WorkerTransit = Function(source('transit.js') + ';return WorkerTransit')();

function simulation() {
  const dir = mkdtempSync(join(tmpdir(), 'grass-transit-'));
  try {
    const out = join(dir, 'grass.wasm');
    execFileSync('rustc', ['--edition=2024', '-O', '--crate-type=cdylib',
      '--target=wasm32-unknown-unknown', 'bridge.rs', '-o', out], { cwd: __dirname });
    return new WebAssembly.Instance(new WebAssembly.Module(readFileSync(out))).exports;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// Stub only GL. Capture the same uploaded joint texture the vertex shader reads.
let pose;
const gl = new Proxy({
  NO_ERROR: 0, getError: () => 0, getShaderParameter: () => true,
  getProgramParameter: () => true, isContextLost: () => false,
  texSubImage2D(...args) { pose = args.at(-1); },
}, { get: (obj, key) => obj[key] ?? (() => {}) });
const makeSwarm = Function('canvas', source('tactical/swarm.js') + ';return createSwarm(canvas)');
const canvas = {
  getContext: () => gl, addEventListener() {},
};
// Separate gait histories so the two runs cannot share stride phase.
const baseline = makeSwarm(canvas), candidate = makeSwarm(canvas);
function sample(swarm, s) {
  swarm.draw(s);
  const ants = new Map();
  let row = 0;
  for (const base of [0, 360]) {
    for (let i = 0; i < s[base + 9]; i++) {
      const a = base + 104 + 8 * i, state = s[a + 5];
      if (state === 3) continue;
      const p = 184 * row++;
      const x = pose[p], y = pose[p + 1], c = pose[p + 2], sn = pose[p + 3];
      const tips = [164, 180].map((k) => {
        const u = 6 * pose[p + k], v = 6 * pose[p + k + 1];
        return { x: x + c * u - sn * v, y: y + sn * u + c * v };
      });
      ants.set(a, { x, y, angle: Math.atan2(sn, c), tips, state, base, i });
    }
  }
  return ants;
}
const wasm = simulation();
const snapshot = () => {
  const p = wasm.snapshot();
  return new Float32Array(wasm.memory.buffer, p, 720).slice();
};
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const transit = new WorkerTransit();
wasm.reset(1, 0, 1);
const initial = snapshot();
let prev = sample(baseline, initial), before = sample(candidate, transit.frame(initial));
const departures = new Set(), arrivals = new Set();
let turns = 0, walking = 0, rawJump = 0, jump = 0, rawTip = 0, tip = 0;
for (let tick = 1; tick <= 1800; tick++) {
  wasm.step(tick === 1 ? 600 : -1, tick === 1 ? 146 : -1, 0);
  const s = snapshot(), copy = s.slice(), view = transit.frame(s);
  assert.deepEqual(s, copy);
  assert.deepEqual(transit.frame(s.slice()), view, 'redrawing a pause must not advance motion');
  for (let k = 0; k < s.length; k++) {
    if (s[k] !== view[k]) assert.ok(k % 360 >= 104 && k % 8 < 3);
  }
  assert.equal(s[104], view[104]);
  assert.equal(s[105], view[105]);
  if (s[109] === 1) assert.equal(s[106], view[106]);
  const raw = sample(baseline, s), shown = sample(candidate, view);
  for (const [a, ant] of raw) {
    if (!prev.has(a)) continue;
    const old = prev.get(a), now = shown.get(a), prior = before.get(a);
    if (ant.i) {
      rawJump = Math.max(rawJump, dist(ant, old));
      jump = Math.max(jump, dist(now, prior));
      if (old.state === 0 && ant.state === 1) departures.add(ant.base);
      if (old.state === 2 && ant.state === 0) arrivals.add(ant.base);
      if (ant.state === 0 && dist(now, prior) > 0) {
        assert.equal(view.walking?.[a], 1);
        walking++;
      }
    }
    if (ant.state === 2 && Math.cos(ant.angle - old.angle) < -0.95) {
      turns++;
      assert.ok(Math.cos(now.angle - prior.angle) >= Math.SQRT1_2 - 1e-5);
      for (let j = 0; j < 2; j++) {
        rawTip = Math.max(rawTip, dist(ant.tips[j], old.tips[j]));
        tip = Math.max(tip, dist(now.tips[j], prior.tips[j]));
      }
    }
  }
  prev = raw;
  before = shown;
  if (s[2]) break;
}
assert.equal(departures.size, 2);
assert.equal(arrivals.size, 2);
assert.ok(walking && turns);
assert.ok(rawJump > 36 && jump < 5.401, JSON.stringify({ rawJump, jump }));
assert.ok(rawTip > 36 && tip < 21, JSON.stringify({ rawTip, tip }));

// A known teleport verifies the filter is engaged before testing bypasses.
const leave = initial.slice();
leave[0] = 1 / 30;
leave[112] += 40;
leave[117] = 1;
function firstStep(s) {
  transit.reset();
  transit.frame(initial);
  return transit.frame(s);
}
assert.notEqual(firstStep(leave)[112], leave[112]);
for (const [key, value] of [[0, 1], [20, 2], [21, 1], [22, 2], [117, 3]]) {
  const skip = leave.slice();
  skip[key] = value;
  assert.equal(firstStep(skip), skip);
  assert.equal(transit.frame(initial), initial);
}
const nurse = initial.slice();
nurse[117] = 3;
transit.reset();
transit.frame(nurse);
assert.equal(transit.frame(leave), leave);
transit.reset();
assert.equal(transit.frame(leave), leave);
console.log({ turns, walking, rawJump, jump, rawTip, tip });
