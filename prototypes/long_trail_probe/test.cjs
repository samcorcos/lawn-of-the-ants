#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const {
  HAND_COMPUTED_SIGHT_GAP_FIXTURE,
  ProbeController,
  observeTrace,
  readWasmView,
  runSelfTest,
  parseCliArgs,
} = require('./probe.cjs');

const ENTRANCE = { x: 3145, y: 1200 };
const HOME = { x: 455, y: 1200 };

function makeWorker(id, x, y, job = 6, opts = {}) {
  return {
    id,
    side: 0,
    x,
    y,
    a: 0,
    load: opts.load ?? 0,
    hp: opts.hp ?? 100,
    job,
    tx: opts.tx ?? ENTRANCE.x,
    ty: opts.ty ?? ENTRANCE.y,
    patch: opts.patch ?? -1,
    hit: 0,
    duel: opts.duel ?? false,
  };
}

function makeEnemy(id, x, y) {
  return {
    id,
    side: 1,
    x,
    y,
    a: Math.PI,
    load: 0,
    hp: 100,
    job: -1,
    tx: x,
    ty: y,
    patch: -1,
    hit: 0,
    duel: true,
  };
}

function makeViewFrame({
  tick,
  end = 0,
  nest1 = undefined,
  partyIds = [4, 5, 6, 7, 8],
  partyPos = { x: 3055, y: 1200 },
  enemies = [],
  reserveIds = [1, 2, 3],
  contact = undefined,
}) {
  const ants = [
    ...reserveIds.map((id) =>
      makeWorker(id, HOME.x + 80 + id * 10, HOME.y, 2, {
        tx: 710,
        ty: 1090,
        patch: 0,
      })
    ),
    ...partyIds.map((id, i) =>
      makeWorker(id, partyPos.x + i * 5, partyPos.y, 6, { duel: true })
    ),
    ...enemies,
  ];
  const frame = {
    tick,
    end,
    delivered: 6,
    lost: 0,
    brood: 0,
    respawn: 0,
    met: enemies.length > 0,
    first: [0, 0],
    ants,
    food: [{ x: 710, y: 1090, kind: 0, stock: 12, last: 0 }, null],
    rocks: [{ x: 1800, y: 1200, r: 305 }],
    nests: [
      { x: HOME.x, y: HOME.y, hp: 100, stock: 3, count: ants.filter((a) => a.side === 0).length },
      nest1 === undefined ? { x: ENTRANCE.x, y: ENTRANCE.y, hp: 100, stock: -1, count: 0 } : nest1,
    ],
  };
  if (contact !== undefined) {
    frame.contact = contact;
  }
  return frame;
}

// 1. Hand-computed sight-gap fixture
{
  const selfTest = runSelfTest();
  assert.equal(selfTest.passed, true);

  const report = observeTrace(HAND_COMPUTED_SIGHT_GAP_FIXTURE, {
    partyIds: [4, 5, 6, 7, 8],
    stallThresholdTicks: 90,
  });
  assert.equal(report.discovered, true);
  assert.equal(report.discoveryTick, 100);
  assert.deepEqual(
    report.samples.map((s) => s.hp),
    [90, 88, 88, null, null, 88, 88, 85]
  );
  assert.deepEqual(
    report.samples.map((s) => s.visible),
    [true, true, true, false, false, true, true, true]
  );
  assert.equal(report.longestVisibleNoDamageInterval, 30);
  assert.equal(report.qualifyingStallIntervals.length, 0);
  assert.equal(report.engagementSightGaps.length, 1);
  assert.equal(report.engagementSightGaps[0].startTick, 190);
  assert.equal(report.engagementSightGaps[0].endTick, 220);
  assert.equal(report.engagementSightGaps[0].lastVisibleTick, 160);
  assert.equal(report.engagementSightGaps[0].nextVisibleTick, 250);
  assert.equal(report.outcome, 'visibility_gap');
}

// 2. Unseen nest is never equated with healthy or discovered
{
  const blindFrames = [
    makeViewFrame({ tick: 0, nest1: null, partyIds: [], reserveIds: [1, 2, 3, 4, 5, 6, 7, 8] }),
    makeViewFrame({ tick: 300, nest1: null, partyIds: [], reserveIds: [1, 2, 3, 4, 5, 6, 7, 8] }),
  ];
  const report = observeTrace(blindFrames);
  assert.equal(report.discovered, false);
  assert.equal(report.lastKnownHp, null);
  assert.ok(report.samples.every((s) => s.hp === null && s.visible === false));
  assert.equal(report.outcome, 'visibility_gap');
}

// 3. Repeated interruption: 2 distinct >= 90-tick stalls in continuous sight with party in range
{
  const frames = [
    makeViewFrame({ tick: 100, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 100, stock: -1, count: 0 } }),
    makeViewFrame({ tick: 130, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 97, stock: -1, count: 0 } }),
    // Stall #1 (120 ticks: 130..250) while fighting an emergency spawn near entrance
    makeViewFrame({ tick: 160, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 97, stock: -1, count: 0 }, enemies: [makeEnemy(10, 3100, 1200)] }),
    makeViewFrame({ tick: 190, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 97, stock: -1, count: 0 }, enemies: [makeEnemy(10, 3100, 1200)] }),
    makeViewFrame({ tick: 220, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 97, stock: -1, count: 0 }, enemies: [makeEnemy(10, 3100, 1200)] }),
    makeViewFrame({ tick: 250, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 97, stock: -1, count: 0 } }),
    // Damage resumes
    makeViewFrame({ tick: 280, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 94, stock: -1, count: 0 } }),
    // Stall #2 (120 ticks: 280..400) while fighting next emergency spawn
    makeViewFrame({ tick: 310, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 94, stock: -1, count: 0 }, enemies: [makeEnemy(11, 3110, 1210)] }),
    makeViewFrame({ tick: 340, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 94, stock: -1, count: 0 }, enemies: [makeEnemy(11, 3110, 1210)] }),
    makeViewFrame({ tick: 370, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 94, stock: -1, count: 0 }, enemies: [makeEnemy(11, 3110, 1210)] }),
    makeViewFrame({ tick: 400, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 94, stock: -1, count: 0 } }),
  ];
  const report = observeTrace(frames, { stallThresholdTicks: 90 });
  assert.equal(report.engagementSightGaps.length, 0);
  assert.equal(report.longestVisibleNoDamageInterval, 120);
  assert.equal(report.qualifyingStallIntervals.length, 2);
  assert.equal(report.outcome, 'repeated_interruption');
}

// 4. Failed attack: party wiped out (even though nest goes unseen after final death)
{
  const frames = [
    makeViewFrame({ tick: 100, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 100, stock: -1, count: 0 }, partyIds: [4, 5, 6, 7, 8] }),
    makeViewFrame({ tick: 130, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 96, stock: -1, count: 0 }, partyIds: [4, 5, 6] }),
    makeViewFrame({ tick: 160, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: -1, stock: -1, count: 0 }, partyIds: [] }),
  ];
  const report = observeTrace(frames, { partyIds: [4, 5, 6, 7, 8] });
  assert.equal(report.samples[2].hp, null);
  assert.equal(report.finalState.partyAlive, 0);
  assert.equal(report.outcome, 'failed_attack');
}

// 5. Failed attack: party routed out of engage range while entrance still visible standing
{
  const frames = [
    makeViewFrame({ tick: 100, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 100, stock: -1, count: 0 }, partyPos: { x: 3055, y: 1200 } }),
    makeViewFrame({ tick: 160, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 96, stock: -1, count: 0 }, partyPos: { x: 2950, y: 1200 } }),
  ];
  const report = observeTrace(frames, { partyIds: [4, 5, 6, 7, 8] });
  assert.equal(report.finalState.visible, true);
  assert.equal(report.finalState.partyInEngageRange, 0);
  assert.equal(report.outcome, 'failed_attack');
}

// 6. Unresolved fight: ongoing damage / slow 1-ant siege (< 90 tick gaps) at timeout, plus e6213e8 contact field
{
  const frames = [
    makeViewFrame({ tick: 100, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 100, stock: -1, count: 0 }, partyIds: [4], contact: { x: 3120, y: 1200 } }),
    makeViewFrame({ tick: 130, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 100, stock: -1, count: 0 }, partyIds: [4], contact: { x: 3120, y: 1200 } }),
    makeViewFrame({ tick: 160, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 99, stock: -1, count: 0 }, partyIds: [4], contact: { x: 3120, y: 1200 } }),
    makeViewFrame({ tick: 190, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 99, stock: -1, count: 0 }, partyIds: [4], contact: { x: 3120, y: 1200 } }),
    makeViewFrame({ tick: 220, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 98, stock: -1, count: 0 }, partyIds: [4], contact: { x: 3120, y: 1200 } }),
  ];
  const report = observeTrace(frames, { partyIds: [4], stallThresholdTicks: 90 });
  assert.equal(report.longestVisibleNoDamageInterval, 30);
  assert.equal(report.qualifyingStallIntervals.length, 0);
  assert.equal(report.outcome, 'unresolved_fight');
}

// 7. Victory: entrance destroyed while visible
{
  const frames = [
    makeViewFrame({ tick: 100, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 10, stock: -1, count: 0 } }),
    makeViewFrame({ tick: 160, end: 1, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 0, stock: -1, count: 0 } }),
  ];
  const report = observeTrace(frames);
  assert.equal(report.victoryObserved, true);
  assert.equal(report.victoryTick, 160);
  assert.equal(report.outcome, 'victory');
}

// 8. ProbeController: player-view-only scouting, party of 4-6, reserve kept, no hidden food/coords
{
  assert.throws(() => new ProbeController({ partySize: 3 }), RangeError);
  assert.throws(() => new ProbeController({ partySize: 7 }), RangeError);

  const ctrl = new ProbeController({ partySize: 5, reserveMin: 3 });
  const baseWorkers = [1, 2, 3, 4, 5, 6, 7, 8].map((id) =>
    makeWorker(id, HOME.x + 50 + id * 4, HOME.y, 0, { tx: HOME.x, ty: HOME.y })
  );
  const scout = { id: 0, side: 0, x: 590, y: 1200, hp: 100, job: 0, tx: 590, ty: 1200, patch: -1, load: 0 };

  // Phase A: Entrance unknown -> scout sweeps, reserve workers forage visible food only, NO job=6 order
  const ordersA = ctrl.decideOrders({
    tick: 0,
    end: 0,
    ants: [scout, ...baseWorkers],
    food: [{ x: 710, y: 1090, kind: 0, stock: 16, last: 0 }, null],
    rocks: [{ x: 1800, y: 1200, r: 305 }],
    nests: [{ x: HOME.x, y: HOME.y, hp: 100, stock: 0, count: 9 }, null],
  });
  assert.equal(ordersA.some((o) => o.job === 6), false);
  assert.ok(ordersA.some((o) => o.mask === 1 && o.job === 1));
  const forageOrders = ordersA.filter((o) => o.job === 2);
  assert.equal(forageOrders.length, 1);
  assert.equal(forageOrders[0].patch, 0);

  // Phase B: Entrance visibly discovered at (3145, 910) -> dispatches 5 workers while keeping 3 reserve
  const discoveredPos = { x: 3145, y: 910 };
  const ordersB = ctrl.decideOrders({
    tick: 600,
    end: 0,
    ants: [
      { ...scout, x: 2950, y: 910, job: 1, tx: 3140, ty: 1180 },
      ...baseWorkers.map((w) =>
        w.id <= 3 ? { ...w, job: 2, patch: 0, tx: 710, ty: 1090 } : w
      ),
    ],
    food: [{ x: 710, y: 1090, kind: 0, stock: 10, last: 540 }, null],
    rocks: [{ x: 1800, y: 1200, r: 305 }],
    nests: [
      { x: HOME.x, y: HOME.y, hp: 100, stock: 4, count: 9 },
      { x: discoveredPos.x, y: discoveredPos.y, hp: 100, stock: -1, count: 0 },
    ],
  });
  const attack = ordersB.find((o) => o.job === 6);
  assert.ok(attack, 'expected attack order once entrance is visible');
  assert.equal(attack.x, discoveredPos.x);
  assert.equal(attack.y, discoveredPos.y);
  assert.equal(ctrl.partyIds.size, 5);
  const reserveCount = baseWorkers.filter((w) => !ctrl.partyIds.has(w.id)).length;
  assert.ok(reserveCount >= 3, `expected >= 3 reserve workers, got ${reserveCount}`);
}

// 9. Public WASM view() + len() + memory.buffer contract test (without #98 WASM)
{
  const sampleJson = JSON.stringify(
    makeViewFrame({ tick: 60, nest1: null, partyIds: [], reserveIds: [1, 2, 3] })
  );
  const encoded = new TextEncoder().encode(sampleJson);
  const memory = new WebAssembly.Memory({ initial: 1 });
  const ptr = 1024;
  new Uint8Array(memory.buffer, ptr, encoded.length).set(encoded);
  const mockExports = {
    memory,
    view: () => ptr,
    len: () => encoded.length,
  };
  const decoded = readWasmView(mockExports);
  assert.equal(decoded.tick, 60);
  assert.equal(decoded.nests[1], null);
  assert.equal(decoded.ants.length, 3);
}

// 10. CLI argument parser smoke check
{
  const parsed = parseCliArgs([
    '--wasm',
    './target/game.wasm',
    '--seed',
    '42',
    '--level',
    '2',
    '--party-size',
    '4',
    '--json',
  ]);
  assert.equal(parsed.wasm, './target/game.wasm');
  assert.equal(parsed.seed, 42);
  assert.equal(parsed.level, 2);
  assert.equal(parsed.partySize, 4);
  assert.equal(parsed.json, true);
}

console.log('ALL SYNTHETIC LONG TRAIL PROBE TESTS PASSED (10/10)');
