'use strict';
// Paired control comparison. Run with Node and Rust's wasm32-unknown-unknown target.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { CrewPlan } = require('./crew.js');

// Use the real left-seat exports. Add only a mirrored test adapter to this
// in-memory compilation. It cannot issue orders against a hidden world.
const adapter =
  fs.readFileSync(path.join(__dirname, 'bridge.rs'), 'utf8') +
  `
#[unsafe(no_mangle)]
pub extern "C" fn step_right(tick:u32,x:i32,y:i32,a:u32){
    GAME.with_borrow_mut(|(w,_)|{
        let left=if tick.is_multiple_of(15) {rival::decide(&w.view(0),tick)} else {engine::WAIT};
        w.step_pair(left,(x,y,a));
    });
}
#[unsafe(no_mangle)]
pub extern "C" fn view_right()->*const f32 {
    GAME.with_borrow_mut(|(w,v)|{ *v=w.view(1); v.as_ptr() })
}
`;
const bytes = execFileSync(
  'rustc',
  [
    '--edition=2024',
    '-O',
    '-C',
    'strip=debuginfo',
    '--crate-type=cdylib',
    '--target=wasm32-unknown-unknown',
    '-',
    '-o',
    '-',
  ],
  { cwd: __dirname, input: adapter, maxBuffer: 5_000_000 },
);
const wasm = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
const site = (i) => 40 + 16 * i;
const stops = [
  [1220, -330],
  [1190, 735],
  [540, 925],
  [-330, 900],
  [-300, -880],
  [1320, -905],
  [1870, 90],
  [1650, 940],
];
const arms = [
  ['manual', 60, 0],
  ['bulk', 60, 15],
  ['hold', 60, 15],
  ['bulk', 60, 60],
  ['hold', 60, 60],
  ['manual', 15, 0],
  ['bulk', 15, 15],
  ['hold', 15, 15],
];

// A pilot only sees a seat snapshot and its own orders, never a seed or
// layout code. The same priorities set desired crew sizes in every mode.
function choose(s, known, plan, pilot) {
  const dir = s[27] < 1800 ? 1 : -1;
  const route = known
    .slice()
    .sort((a, b) => dir * (s[site(a)] - s[site(b)] || s[site(a) + 1] - s[site(b) + 1]));
  if (!pilot.sent) {
    const ready = [0, 1].filter((i) => s[582 + 8 * i]);
    if (ready.length) {
      pilot.sent = 1;
      return [-1, -1, 34 + (dir === 1 ? ready[0] : ready.at(-1))];
    }
  }
  if (s[17] && s[3] >= s[15] + 4) return [-1, -1, 33];
  const exploring = s[301] === 0 && pilot.scan < stops.length;
  function scout() {
    pilot.last = s[0];
    const [x, y] = stops[pilot.scan++];
    return [s[27] + dir * x, s[28] + dir * y, 0];
  }
  // Only the first two waypoints outrank immediate crew work. Later
  // work yields to scouting 16 s after the prior waypoint command.
  if (exploring && (pilot.scan < 2 || s[0] - pilot.last >= 16)) return scout();
  let protein = s[6] - s[4] + Math.max(0, s[8] - s[7] - Number(!!s[12])) * s[16];
  for (let a = 296; a < 424; a += 8)
    if (s[a + 3] > 0 && s[a + 4] >= 0 && s[site(s[a + 4]) + 10] >= 2) protein -= s[a + 3];
  const available = s[24] + route.reduce((n, i) => n + s[site(i) + 5], 0);
  let quota = protein <= 0 ? 0 : s[3] < 6 ? 1 : Math.ceil(available / 2);
  const want = new Array(16).fill(0);
  function score(i, n) {
    const p = site(i);
    const distance = (h) => Math.hypot(s[h] - s[p], s[h + 1] - s[p + 1]);
    const d = Math.min(distance(27), s[553] === 3 ? distance(555) : Infinity);
    const load = s[p + 7],
      kind = s[p + 10],
      remaining = s[p + 2] - n * load;
    if (remaining <= 0 && (kind !== 0 || n >= Math.ceil(d / 324))) return 0;
    const cost = d + 60 + 40 * s[p + 13] + 3 * Math.min(s[0] - s[p + 9], 40) + 55 * n;
    return ((kind === 1 ? 2 : 1) * Math.min(load, Math.max(1, remaining))) / (cost * (2 + n));
  }
  function best(rate) {
    let high = 0,
      which = -1;
    for (const i of route) {
      const v = rate(i);
      if (v > high) {
        high = v;
        which = i;
      }
    }
    return which;
  }
  for (let n = 0; n < available; n++) {
    const i = best((j) => score(j, want[j]) * (s[site(j) + 10] < 2 ? 1 : quota > 0 ? 20 : 0));
    if (i === -1) break;
    if (s[site(i) + 10] >= 2) quota--;
    want[i]++;
  }
  const assigned = (i) => s[site(i) + 5];
  const delta = (i) => want[i] - (plan.target(i) ?? assigned(i));
  const shortage = best(delta),
    excess = best((i) => -delta(i));
  const i = s[24] > 0 && shortage !== -1 ? shortage : excess;
  if (i !== -1) {
    if (plan.mode === 'manual') {
      pilot.edits++;
      return [-1, -1, i + (delta(i) > 0 ? 1 : 17)];
    }
    // One explicit target selection consumes a player decision. A one-time
    // batch can use at most the workers currently free on this trail.
    const target = plan.mode === 'bulk' ? Math.min(want[i], assigned(i) + s[24]) : want[i];
    if (target === assigned(i) && plan.target(i) !== null) {
      assert(plan.release(i));
      pilot.releases++;
    } else {
      assert(plan.set(s, i, target), 'unavailable target ' + [plan.mode, i, target, assigned(i), s[24]]);
    }
    pilot.edits++;
    return [-1, -1, 0];
  }
  if (exploring) return scout();
  if (s[301] === 0) {
    const i = best((j) =>
      s[site(j) + 2] > 0 && (s[site(j) + 10] < 2 || protein > 0) ? score(j, 0) : 0,
    );
    if (i !== -1) return [s[site(i)], s[site(i) + 1], 0];
  }
  return [-1, -1, 0];
}

function play(seed, seat, [mode, human, helper]) {
  const plan = new CrewPlan();
  plan.setMode(mode);
  const pilot = { scan: 0, edits: 0, releases: 0, sent: 0 };
  const known = [];
  const read = (dest) => {
    const addr = seat ? wasm.view_right() : wasm.snapshot();
    dest.set(new Float32Array(wasm.memory.buffer, addr, dest.length));
    for (let i = 0; i < 16; i++) if (dest[site(i) + 4] && !known.includes(i)) known.push(i);
  };
  wasm.reset_planter(seed);
  let s = new Float32Array(6848),
    next = new Float32Array(6848);
  read(s);
  assert.equal(s[21], seat);
  assert.equal(s[552], 1);
  let automatic = 0,
    stale = 0,
    protein = 0,
    scout = 0,
    observed = 0,
    sites60 = 0;
  while (!s[2]) {
    const t = s[30];
    assert(t < s[1] * 30);
    if (t === 1800) sites60 = known.length;
    if (s[301] === 1 && s[300] === -1) observed++;
    const [x, y, manual] = t % human === 0 ? choose(s, known, plan, pilot) : [-1, -1, 0];
    if (x >= 0) scout++;
    const auto = !manual && helper && t % helper === 0 ? plan.next(s, known) : 0;
    if (auto) {
      assert(auto >= 1 && auto <= 32);
      automatic++;
      if (auto <= 16) {
        assert(s[24] > 0);
        const p = site(auto - 1);
        if (s[p + 10] >= 2) protein++;
        if (s[p + 10] && !s[p + 11] && s[0] - s[p + 9] > 15) stale++;
      }
    }
    if (seat) wasm.step_right(t, x, y, manual || auto);
    else wasm.step(x, y, manual || auto);
    read(next);
    plan.update(s, next, auto);
    if (process.env.CREW_TRACE && next[553] !== s[553]) {
      console.error(
        seed,
        seat,
        mode,
        human,
        helper,
        'tick',
        t + 1,
        'phase',
        next[553],
        'rejections',
        next[559],
      );
    }
    [s, next] = [next, s];
  }
  if (process.env.CREW_TRACE)
    console.error(
      seed,
      seat,
      mode,
      human,
      helper,
      plan.summary((i) => '#' + (known.indexOf(i) + 1)),
    );
  // Only the post-match report knows the variant selected by expedition().
  const variant = Math.imul(seed ^ 7, 0x9e3779b9) >>> 30;
  return [
    seed,
    variant,
    seat,
    mode,
    human,
    helper,
    s[2],
    s[30],
    pilot.edits,
    pilot.releases,
    automatic,
    stale,
    protein,
    scout,
    observed,
    sites60,
    known.length,
    pilot.sent,
    s[558],
    s[3],
    s[4],
    s[7],
    plan.slotTicks.reduce((a, b) => a + b, 0),
  ];
}
const start = Number(process.argv[2] ?? 820),
  count = Number(process.argv[3] ?? 48);
assert(
  Number.isSafeInteger(start) &&
    start >= 0 &&
    Number.isSafeInteger(count) &&
    count > 0 &&
    count <= 128 &&
    start + count <= 1e6,
);
console.log(
  'seed,variant,seat,mode,player,helper,result,ticks,edits,releases,auto,stale,protein_adds,scout,search_ticks,known60,known,sent,delivered,sugar,protein,broods,tag_ticks',
);
for (let seed = start; seed < start + count; seed++)
  for (const side of [0, 1]) for (const arm of arms) console.log(play(seed, side, arm).join(','));
