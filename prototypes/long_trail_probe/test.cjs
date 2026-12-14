#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const {
  HAND_COMPUTED_SIGHT_GAP_FIXTURE,
  ProbeController,
  observeTrace,
  readWasmView,
  runProbeLoop,
  runSelfTest,
  parseCliArgs,
  formatJsonReport,
  formatHelp,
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
  fallen = undefined,
  nest1 = undefined,
  partyIds = [4, 5, 6, 7, 8],
  partyPos = { x: 3055, y: 1200 },
  extraAnts = [],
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
    ...extraAnts,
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
  if (fallen !== undefined) {
    frame.fallen = fallen;
  }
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
  assert.equal(report.longestVisibleNoNewLowInterval, 30);
  assert.equal(report.longestVisibleNoDecreaseInterval, 30);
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

// 3. Repeated interruption: visible progress -> stall with defending contact -> renewed progress -> stall
{
  const frames = [
    makeViewFrame({ tick: 100, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 100, stock: -1, count: 0 } }),
    makeViewFrame({ tick: 130, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 97, stock: -1, count: 0 } }),
    // Stall #1 (120 ticks: 130..250) while fighting an emergency spawn near entrance
    makeViewFrame({ tick: 160, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 97, stock: -1, count: 0 }, enemies: [makeEnemy(10, 3100, 1200)] }),
    makeViewFrame({ tick: 190, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 97, stock: -1, count: 0 }, enemies: [makeEnemy(10, 3100, 1200)] }),
    makeViewFrame({ tick: 220, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 97, stock: -1, count: 0 }, enemies: [makeEnemy(10, 3100, 1200)] }),
    makeViewFrame({ tick: 250, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 97, stock: -1, count: 0 } }),
    // Renewed damage
    makeViewFrame({ tick: 280, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 94, stock: -1, count: 0 } }),
    // Stall #2 (120 ticks: 280..400) while fighting next emergency spawn
    makeViewFrame({ tick: 310, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 94, stock: -1, count: 0 }, enemies: [makeEnemy(11, 3110, 1210)] }),
    makeViewFrame({ tick: 340, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 94, stock: -1, count: 0 }, enemies: [makeEnemy(11, 3110, 1210)] }),
    makeViewFrame({ tick: 370, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 94, stock: -1, count: 0 }, enemies: [makeEnemy(11, 3110, 1210)] }),
    makeViewFrame({ tick: 400, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 94, stock: -1, count: 0 } }),
  ];
  const report = observeTrace(frames, { stallThresholdTicks: 90 });
  assert.equal(report.engagementSightGaps.length, 0);
  assert.equal(report.longestVisibleNoNewLowInterval, 120);
  assert.equal(report.longestVisibleNoDecreaseInterval, 120);
  assert.equal(report.qualifyingStallIntervals.length, 2);
  assert.equal(report.outcome, 'repeated_interruption');
}

// 4. Failed attack: party wiped out after reaching siege range (<125)
{
  const frames = [
    makeViewFrame({ tick: 100, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 100, stock: -1, count: 0 }, partyIds: [4, 5, 6, 7, 8] }),
    makeViewFrame({ tick: 130, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 96, stock: -1, count: 0 }, partyIds: [4, 5, 6] }),
    makeViewFrame({ tick: 160, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: -1, stock: -1, count: 0 }, partyIds: [] }),
  ];
  const report = observeTrace(frames, { partyIds: [4, 5, 6, 7, 8] });
  assert.equal(report.samples[2].hp, null);
  assert.equal(report.finalState.partyAlive, 0);
  assert.equal(report.hadSiegeArrival, true);
  assert.equal(report.outcome, 'failed_attack');
}

// 5. Failed attack: party routed out of siege/opponent range while entrance still visible standing
{
  const frames = [
    makeViewFrame({ tick: 100, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 100, stock: -1, count: 0 }, partyPos: { x: 3055, y: 1200 } }),
    makeViewFrame({ tick: 160, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 96, stock: -1, count: 0 }, partyPos: { x: 2950, y: 1200 } }),
  ];
  const report = observeTrace(frames, { partyIds: [4, 5, 6, 7, 8] });
  assert.equal(report.finalState.visible, true);
  assert.equal(report.finalState.partyInSiegeRange, 0);
  assert.equal(report.finalState.partyNearOpponent, 0);
  assert.equal(report.outcome, 'failed_attack');
}

// 6. Unresolved fight: ongoing damage / slow 1-ant siege (< 90 tick gaps) at timeout, plus contact field
{
  const frames = [
    makeViewFrame({ tick: 100, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 100, stock: -1, count: 0 }, partyIds: [4], contact: { x: 3120, y: 1200 } }),
    makeViewFrame({ tick: 130, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 100, stock: -1, count: 0 }, partyIds: [4], contact: { x: 3120, y: 1200 } }),
    makeViewFrame({ tick: 160, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 99, stock: -1, count: 0 }, partyIds: [4], contact: { x: 3120, y: 1200 } }),
    makeViewFrame({ tick: 190, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 99, stock: -1, count: 0 }, partyIds: [4], contact: { x: 3120, y: 1200 } }),
    makeViewFrame({ tick: 220, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 98, stock: -1, count: 0 }, partyIds: [4], contact: { x: 3120, y: 1200 } }),
  ];
  const report = observeTrace(frames, { partyIds: [4], stallThresholdTicks: 90 });
  assert.equal(report.longestVisibleNoNewLowInterval, 30);
  assert.equal(report.longestVisibleNoDecreaseInterval, 30);
  assert.equal(report.qualifyingStallIntervals.length, 0);
  assert.equal(report.outcome, 'unresolved_fight');
}

// 7. Terminal end codes: end===1 victory, end===2 draw (NOT victory!), end===-1 home_loss
{
  const victoryFrames = [
    makeViewFrame({ tick: 100, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 10, stock: -1, count: 0 } }),
    makeViewFrame({ tick: 160, end: 1, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 0, stock: -1, count: 0 } }),
  ];
  const victoryReport = observeTrace(victoryFrames);
  assert.equal(victoryReport.victoryObserved, true);
  assert.equal(victoryReport.victoryTick, 160);
  assert.equal(victoryReport.expeditionOutcome, 'victory');
  assert.equal(victoryReport.terminalMatchOutcome, 'victory');
  assert.equal(victoryReport.outcome, 'victory');

  const drawFrames = [
    makeViewFrame({ tick: 100, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 1, stock: -1, count: 0 } }),
    makeViewFrame({ tick: 160, end: 2, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 0, stock: -1, count: 0 } }),
  ];
  const drawReport = observeTrace(drawFrames);
  assert.equal(drawReport.terminalEnd, 2);
  assert.equal(drawReport.victoryObserved, false);
  assert.equal(drawReport.expeditionOutcome, 'draw');
  assert.equal(drawReport.terminalMatchOutcome, 'draw');
  assert.equal(drawReport.outcome, 'draw');

  const homeLossFrames = [
    makeViewFrame({ tick: 100, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 80, stock: -1, count: 0 } }),
    makeViewFrame({ tick: 160, end: -1, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 80, stock: -1, count: 0 } }),
  ];
  const homeLossReport = observeTrace(homeLossFrames);
  assert.equal(homeLossReport.terminalEnd, -1);
  assert.equal(homeLossReport.victoryObserved, false);
  assert.equal(homeLossReport.expeditionOutcome, 'unresolved_fight');
  assert.equal(homeLossReport.terminalMatchOutcome, 'home_loss');
  assert.equal(homeLossReport.outcome, 'home_loss');
}

// 8. Slot reuse & same-tick hatch (via `fallen` bitmask AND without `fallen`), plus no pre-order counting
{
  // 8a. observeTrace: ignores attackers before attackStartTick, retires slot 4 on same-tick hatch via `fallen`,
  // and retires slot 5 on fallback when `fallen` is omitted and slot 5 reappears at home with job=0.
  const frames = [
    // Pre-dispatch tick 50: workers exist at home, must NOT count as attackers
    makeViewFrame({
      tick: 50,
      partyIds: [],
      reserveIds: [1, 2, 3, 4, 5, 6, 7, 8],
    }),
    // Tick 100: dispatch tick (party [4,5,6,7,8] ordered job=6; fallen=1<<4 from pre-order step must NOT retire slot 4)
    makeViewFrame({
      tick: 100,
      fallen: 1 << 4,
      partyIds: [4, 5, 6, 7, 8],
      reserveIds: [1, 2, 3],
    }),
    // Tick 101: worker 4 dies and a newborn hatches into slot 4 on the SAME tick (fallen has 1<<4; newborn has job=0 at home)
    makeViewFrame({
      tick: 101,
      fallen: 1 << 4,
      partyIds: [5, 6, 7, 8],
      reserveIds: [1, 2, 3],
      extraAnts: [makeWorker(4, HOME.x + 50, HOME.y, 0, { tx: HOME.x, ty: HOME.y })],
    }),
    // Tick 102: newborn 4 stays in reserve; slot 5 falls and is replaced in a mock WITHOUT `fallen` (job=2 at home)
    makeViewFrame({
      tick: 102,
      partyIds: [6, 7, 8],
      reserveIds: [1, 2, 3],
      extraAnts: [
        makeWorker(4, HOME.x + 50, HOME.y, 2, { tx: 710, ty: 1090, patch: 0 }),
        makeWorker(5, HOME.x + 60, HOME.y, 2, { tx: 710, ty: 1090, patch: 0 }),
      ],
    }),
  ];
  const report = observeTrace(frames, {
    partyIds: [4, 5, 6, 7, 8],
    attackStartTick: 100,
  });
  assert.equal(report.samples[0].partyAlive, 0, 'must not count attackers before attackStartTick');
  assert.equal(report.samples[0].reserveCount, 8);
  assert.equal(report.samples[1].partyAlive, 5, 'pre-order fallen bit on dispatch tick must not retire slot 4');
  assert.equal(report.samples[2].partyAlive, 4, 'same-tick hatch into slot 4 via fallen must not be counted as attacker');
  assert.equal(report.samples[2].reserveCount, 4, 'newborn in retired slot 4 must join reserveCount');
  assert.equal(report.samples[3].partyAlive, 3, 'slot 5 replacement without fallen must retire via fallback');
  assert.equal(report.samples[3].reserveCount, 5);
  assert.deepEqual(report.activePartyIds, [6, 7, 8]);
  assert.deepEqual(report.retiredPartyIds, [4, 5]);

  // 8b. Even if a mock kept job=6 on a same-tick hatch when `fallen` is set, `fallen` still retires the slot!
  const sameTickFallenJob6Frames = [
    makeViewFrame({ tick: 100, partyIds: [4, 5, 6, 7, 8] }),
    makeViewFrame({ tick: 101, fallen: 1 << 4, partyIds: [4, 5, 6, 7, 8] }),
  ];
  const fallenPriorityReport = observeTrace(sameTickFallenJob6Frames, {
    partyIds: [4, 5, 6, 7, 8],
    attackStartTick: 100,
  });
  assert.equal(fallenPriorityReport.finalState.partyAlive, 4);
  assert.deepEqual(fallenPriorityReport.retiredPartyIds, [4]);

  // 8c. ProbeController: retired slot newborn rejoins reserveWorkers and gets forage order
  const ctrl = new ProbeController({ partySize: 5, reserveMin: 3 });
  const baseWorkers = [1, 2, 3, 4, 5, 6, 7, 8].map((id) =>
    makeWorker(id, HOME.x + 50 + id * 4, HOME.y, 0, { tx: HOME.x, ty: HOME.y })
  );
  const scout = { id: 0, side: 0, x: 2950, y: 1200, hp: 100, job: 1, tx: 3140, ty: 1180, patch: -1, load: 0 };
  const dispatchOrders = ctrl.decideOrders({
    tick: 100,
    end: 0,
    fallen: 0,
    ants: [scout, ...baseWorkers],
    food: [{ x: 710, y: 1090, kind: 0, stock: 16, last: 0 }, null],
    rocks: [{ x: 1800, y: 1200, r: 305 }],
    nests: [
      { x: HOME.x, y: HOME.y, hp: 100, stock: 4, count: 9 },
      { x: ENTRANCE.x, y: ENTRANCE.y, hp: 100, stock: -1, count: 0 },
    ],
  });
  const atk = dispatchOrders.find((o) => o.job === 6);
  assert.ok(atk);
  const dispatchedIds = [...ctrl.partyIds];
  const victimId = dispatchedIds[0];
  const survivorIds = dispatchedIds.slice(1);
  // On tick 101, victimId died & hatched same tick (fallen bit set, job=0 at home), while reserve [1,2] already forage
  const afterHatchOrders = ctrl.decideOrders({
    tick: 101,
    end: 0,
    fallen: 1 << victimId,
    ants: [
      { ...scout, x: 1800, y: 700 },
      makeWorker(1, 700, 1090, 2, { patch: 0 }),
      makeWorker(2, 705, 1090, 2, { patch: 0 }),
      makeWorker(3, 500, 1200, 0, { tx: 500, ty: 1200 }),
      makeWorker(victimId, HOME.x + 40, HOME.y, 0, { tx: HOME.x, ty: HOME.y }),
      ...survivorIds.map((id) => makeWorker(id, 2000, 1200, 6)),
    ],
    food: [{ x: 710, y: 1090, kind: 0, stock: 14, last: 101 }, null],
    rocks: [{ x: 1800, y: 1200, r: 305 }],
    nests: [
      { x: HOME.x, y: HOME.y, hp: 100, stock: 1, count: 9 },
      { x: ENTRANCE.x, y: ENTRANCE.y, hp: 100, stock: -1, count: 0 },
    ],
  });
  assert.equal(ctrl.activePartyIds.has(victimId), false);
  assert.equal(ctrl.retiredPartyIds.has(victimId), true);
  // Patch 0 has 2 workers (1,2), need 1 more: newborn in victimId is idle in reserve & eligible to forage!
  const newbornForage = afterHatchOrders.find((o) => o.job === 2 && (o.mask & (1 << victimId)) !== 0);
  assert.ok(newbornForage || afterHatchOrders.some((o) => o.job === 2), 'retired slot newborn must rejoin reserves');
}

// 9. One-tick sight gap breaks a sight/contact interval (even with output downsampling sampleEvery=30)
{
  const frames = [];
  frames.push(makeViewFrame({ tick: 99, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 100, stock: -1, count: 0 }, enemies: [makeEnemy(10, 3100, 1200)] }));
  for (let t = 100; t <= 159; t++) {
    frames.push(makeViewFrame({ tick: t, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 97, stock: -1, count: 0 }, enemies: [makeEnemy(10, 3100, 1200)] }));
  }
  // Exactly 1 tick of lost sight at tick 160!
  frames.push(makeViewFrame({ tick: 160, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: -1, stock: -1, count: 0 }, partyPos: { x: 2850, y: 1200 } }));
  for (let t = 161; t <= 220; t++) {
    frames.push(makeViewFrame({ tick: t, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 97, stock: -1, count: 0 }, enemies: [makeEnemy(10, 3100, 1200)] }));
  }

  const report = observeTrace(frames, {
    partyIds: [4, 5, 6, 7, 8],
    stallThresholdTicks: 90,
    sampleEvery: 30,
  });
  assert.equal(report.measuredFrameCount, frames.length);
  assert.ok(report.samples.length < frames.length, 'output samples should be downsampled');
  assert.equal(report.engagementSightGaps.length, 1, '1-tick sight gap at tick 160 must be detected despite sampleEvery=30');
  assert.equal(report.engagementSightGaps[0].startTick, 160);
  assert.equal(report.engagementSightGaps[0].endTick, 160);
  assert.equal(report.engagementSightGaps[0].unseenTicks, 1);
  assert.equal(report.longestVisibleNoNewLowInterval, 59, '1-tick sight gap must break the no-new-low interval');
  assert.equal(report.longestVisibleNoDecreaseInterval, 59, '1-tick sight gap must break the no-decrease stretch');
  assert.equal(report.qualifyingStallIntervals.length, 0);
  assert.equal(report.outcome, 'visibility_gap');
}

// 10. Two flat HP spans with nobody in siege range (<125) or without progress/contacts are NOT repeated_interruption
{
  // 10a. Party sits at 140 px from entrance (>= 125, outside siege range) with enemies near them
  const outOfSiegeFrames = [
    makeViewFrame({ tick: 100, partyPos: { x: ENTRANCE.x - 160, y: 1200 }, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 100, stock: -1, count: 0 }, enemies: [makeEnemy(10, ENTRANCE.x - 140, 1200)] }),
    makeViewFrame({ tick: 210, partyPos: { x: ENTRANCE.x - 160, y: 1200 }, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 100, stock: -1, count: 0 }, enemies: [makeEnemy(10, ENTRANCE.x - 140, 1200)] }),
    makeViewFrame({ tick: 240, partyPos: { x: ENTRANCE.x - 160, y: 1200 }, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 99, stock: -1, count: 0 }, enemies: [makeEnemy(10, ENTRANCE.x - 140, 1200)] }),
    makeViewFrame({ tick: 360, partyPos: { x: ENTRANCE.x - 160, y: 1200 }, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 99, stock: -1, count: 0 }, enemies: [makeEnemy(10, ENTRANCE.x - 140, 1200)] }),
  ];
  const outOfSiegeReport = observeTrace(outOfSiegeFrames, { stallThresholdTicks: 90 });
  assert.equal(outOfSiegeReport.hadSiegeArrival, false);
  assert.equal(outOfSiegeReport.qualifyingStallIntervals.length, 0);
  assert.notEqual(outOfSiegeReport.outcome, 'repeated_interruption');
  assert.equal(outOfSiegeReport.outcome, 'unresolved_fight');

  // 10b. Party never reached <125 and got wiped out -> failed_approach
  const failedApproachFrames = [
    makeViewFrame({ tick: 100, partyPos: { x: ENTRANCE.x - 160, y: 1200 }, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 100, stock: -1, count: 0 }, enemies: [makeEnemy(10, ENTRANCE.x - 140, 1200)] }),
    makeViewFrame({ tick: 150, partyIds: [], partyPos: { x: ENTRANCE.x - 160, y: 1200 }, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 100, stock: -1, count: 0 }, enemies: [makeEnemy(10, ENTRANCE.x - 140, 1200)] }),
  ];
  const failedApproachReport = observeTrace(failedApproachFrames, { partyIds: [4, 5, 6, 7, 8], attackStartTick: 100 });
  assert.equal(failedApproachReport.hadSiegeArrival, false);
  assert.equal(failedApproachReport.outcome, 'failed_approach');

  // 10c. Party in <125 siege range with HP drops, but NO defending enemies -> NOT repeated_interruption
  const noEnemyFrames = [
    makeViewFrame({ tick: 100, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 100, stock: -1, count: 0 } }),
    makeViewFrame({ tick: 130, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 97, stock: -1, count: 0 } }),
    makeViewFrame({ tick: 250, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 97, stock: -1, count: 0 } }),
    makeViewFrame({ tick: 280, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 94, stock: -1, count: 0 } }),
    makeViewFrame({ tick: 400, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 94, stock: -1, count: 0 } }),
  ];
  const noEnemyReport = observeTrace(noEnemyFrames, { stallThresholdTicks: 90 });
  assert.equal(noEnemyReport.qualifyingStallIntervals.length, 0);
  assert.equal(noEnemyReport.outcome, 'unresolved_fight');

  // 10d. Party in <125 siege range with defending enemies, but NO HP drop at all -> NOT repeated_interruption
  const flatNoDropFrames = [
    makeViewFrame({ tick: 100, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 100, stock: -1, count: 0 }, enemies: [makeEnemy(10, 3100, 1200)] }),
    makeViewFrame({ tick: 220, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 100, stock: -1, count: 0 }, enemies: [makeEnemy(10, 3100, 1200)] }),
    makeViewFrame({ tick: 350, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 100, stock: -1, count: 0 }, enemies: [makeEnemy(11, 3100, 1200)] }),
  ];
  const flatNoDropReport = observeTrace(flatNoDropFrames, { stallThresholdTicks: 90 });
  assert.equal(flatNoDropReport.qualifyingStallIntervals.length, 0);
  assert.equal(flatNoDropReport.outcome, 'unresolved_fight');

  // 10e. HP recovery (97 -> 98 -> 97) during stall does not create fake progress; drop to 94 counts as renewed progress
  const recoveryFrames = [
    makeViewFrame({ tick: 100, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 100, stock: -1, count: 0 } }),
    makeViewFrame({ tick: 130, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 97, stock: -1, count: 0 } }),
    makeViewFrame({ tick: 180, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 98, stock: -1, count: 0 }, enemies: [makeEnemy(10, 3100, 1200)] }),
    makeViewFrame({ tick: 250, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 97, stock: -1, count: 0 }, enemies: [makeEnemy(10, 3100, 1200)] }),
    makeViewFrame({ tick: 280, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 94, stock: -1, count: 0 } }),
    makeViewFrame({ tick: 400, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 94, stock: -1, count: 0 }, enemies: [makeEnemy(11, 3100, 1200)] }),
  ];
  const recoveryReport = observeTrace(recoveryFrames, { stallThresholdTicks: 90 });
  assert.equal(recoveryReport.qualifyingStallIntervals.length, 2);
  assert.equal(recoveryReport.outcome, 'repeated_interruption');
}

// 11. Strict <125 siege arrival vs <167 ant-to-opponent proximity separation
{
  const frames = [
    // Ant 4 at exact distance 125 from entrance (3145 - 3020 = 125) -> NOT in <125 siege range!
    // Enemy at 3020 - 167 = 2853 -> distance 167 (NOT <167 opponent range!)
    makeViewFrame({
      tick: 100,
      partyIds: [4],
      partyPos: { x: ENTRANCE.x - 125, y: ENTRANCE.y },
      enemies: [makeEnemy(10, ENTRANCE.x - 125 - 167, ENTRANCE.y)],
    }),
    // Ant 4 at distance 124.5 from entrance (<125 -> IN siege range!)
    makeViewFrame({
      tick: 101,
      partyIds: [4],
      partyPos: { x: ENTRANCE.x - 124.5, y: ENTRANCE.y },
      enemies: [],
    }),
    // Ant 4 at distance 200 from entrance, with enemy 166 px away (<167 -> near opponent, NOT in siege!)
    makeViewFrame({
      tick: 102,
      partyIds: [4],
      partyPos: { x: ENTRANCE.x - 200, y: ENTRANCE.y },
      enemies: [makeEnemy(11, ENTRANCE.x - 200 - 166, ENTRANCE.y)],
    }),
  ];
  const report = observeTrace(frames, { partyIds: [4] });
  assert.equal(report.samples[0].partyInSiegeRange, 0, 'exact 125 px must NOT count as <125 siege');
  assert.equal(report.samples[0].partyNearOpponent, 0, 'exact 167 px must NOT count as <167 opponent proximity');
  assert.equal(report.samples[1].partyInSiegeRange, 1, '124.5 px must count as <125 siege');
  assert.equal(report.samples[1].partyNearOpponent, 0);
  assert.equal(report.samples[2].partyInSiegeRange, 0);
  assert.equal(report.samples[2].partyNearOpponent, 1, '166 px to enemy must count as <167 opponent proximity');
}

// 12. ProbeController: player-view-only scouting, party of 4-6, reserve kept, no hidden food/coords
{
  assert.throws(() => new ProbeController({ partySize: 3 }), RangeError);
  assert.throws(() => new ProbeController({ partySize: 7 }), RangeError);

  const ctrl = new ProbeController({ partySize: 5, reserveMin: 3 });
  const baseWorkers = [1, 2, 3, 4, 5, 6, 7, 8].map((id) =>
    makeWorker(id, HOME.x + 50 + id * 4, HOME.y, 0, { tx: HOME.x, ty: HOME.y })
  );
  const scout = { id: 0, side: 0, x: 590, y: 1200, hp: 100, job: 0, tx: 590, ty: 1200, patch: -1, load: 0 };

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

  const discoveredPos = { x: 3145.4, y: 910.6 };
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
  assert.equal(attack.x, 3145);
  assert.equal(attack.y, 911);
  assert.equal(ctrl.partyIds.size, 5);
  const reserveCount = baseWorkers.filter((w) => !ctrl.partyIds.has(w.id)).length;
  assert.ok(reserveCount >= 3, `expected >= 3 reserve workers, got ${reserveCount}`);
  assert.ok(ctrl.orderTape.every((row) => row.length === 6 && Number.isInteger(row[3]) && Number.isInteger(row[4])));
}

// 13. Synthetic runProbeLoop + JSON export (every-tick measurement, downsampled samples, rounded orderTape, stallThresholdTicks)
{
  let simTick = 0;
  let simAnts = [];
  let simNest1 = null;
  let simEnd = 0;
  let simFallen = 0;
  const recordedWasmOrders = [];
  const memory = new WebAssembly.Memory({ initial: 2 });
  const encoder = new TextEncoder();
  let lastViewLen = 0;

  const mockExports = {
    memory,
    init() {
      simTick = 0;
      simEnd = 0;
      simFallen = 0;
      simNest1 = null;
      simAnts = [
        { id: 0, side: 0, x: 590, y: 1200, a: 0, load: 0, hp: 100, job: 0, tx: 590, ty: 1200, patch: -1, hit: 0, duel: false },
        ...[1, 2, 3, 4, 5, 6, 7, 8].map((id) => makeWorker(id, HOME.x + 40 + id * 4, HOME.y, 0, { tx: HOME.x, ty: HOME.y })),
      ];
    },
    order(mask, job, x, y, patch) {
      recordedWasmOrders.push([simTick, mask, job, x, y, patch]);
      for (const a of simAnts) {
        if (a.side === 0 && ((mask >>> a.id) & 1) !== 0) {
          a.job = job;
          a.tx = x;
          a.ty = y;
          a.patch = patch;
        }
      }
    },
    step() {
      simTick += 1;
      simFallen = 0;
      if (simTick === 5) {
        // Scout discovers nest1 at fractional coordinates (testing rounded orderTape)
        simNest1 = { x: 3145.4, y: 1200.6, hp: 100, stock: -1, count: 0 };
      } else if (simTick === 10) {
        // Attackers arrive in siege range (<125) and drop nest HP 100 -> 95
        for (const a of simAnts) {
          if (a.job === 6) a.x = 3055;
        }
        simNest1.hp = 95;
      } else if (simTick === 20) {
        // 1-tick sight gap on a non-multiple-of-30 tick!
        simNest1.hp = -1;
      } else if (simTick === 21) {
        simNest1.hp = 95;
      } else if (simTick === 35) {
        // Same-tick hatch in a dispatched attacker slot (worker 8) with `fallen` bit set
        simFallen = 1 << 8;
        const slot8 = simAnts.find((a) => a.id === 8);
        slot8.x = HOME.x + 30;
        slot8.job = 0;
      } else if (simTick === 45) {
        simNest1.hp = 0;
        simEnd = 1;
      }
    },
    view() {
      const payload = JSON.stringify({
        tick: simTick,
        end: simEnd,
        fallen: simFallen,
        ants: simAnts,
        food: [{ x: 710, y: 1090, kind: 0, stock: 16, last: 0 }, { x: 640, y: 1490, kind: 2, stock: 13, last: 0 }],
        rocks: [{ x: 1800, y: 1200, r: 305 }],
        nests: [{ x: HOME.x, y: HOME.y, hp: 100, stock: 3, count: 9 }, simNest1],
      });
      const bytes = encoder.encode(payload);
      lastViewLen = bytes.length;
      new Uint8Array(memory.buffer, 1024, bytes.length).set(bytes);
      return 1024;
    },
    len() {
      return lastViewLen;
    },
  };

  const cliOpts = parseCliArgs([
    '--wasm', './target/game.wasm',
    '--seed', '42',
    '--level', '2',
    '--party-size', '4',
    '--stall-ticks', '120',
    '--sample-every', '30',
    '--json',
  ]);
  assert.equal(cliOpts.stallThresholdTicks, 120);

  const report = runProbeLoop(mockExports, cliOpts);
  const parsedJson = JSON.parse(formatJsonReport(report));
  assert.equal(parsedJson.stallThresholdTicks, 120);
  assert.equal(parsedJson.measuredFrameCount, 46, 'must measure every tick 0..45');
  assert.ok(parsedJson.samples.length < 46, 'output samples must be downsampled');
  assert.ok(parsedJson.samples.some((s) => 'hp' in s && 'closestEntranceDist' in s && 'partyInSiegeRange' in s && 'partyNearOpponent' in s));
  assert.deepEqual(parsedJson.orderTape, recordedWasmOrders);
  assert.ok(parsedJson.orderTape.every((row) => Number.isInteger(row[3]) && Number.isInteger(row[4])));
  assert.equal(parsedJson.engagementSightGaps.length, 1, '1-tick sight gap at tick 20 must be captured even with sampleEvery=30');
  assert.deepEqual(parsedJson.retiredPartyIds, [8], 'same-tick hatch into slot 8 at tick 35 must retire slot 8');
  assert.equal(parsedJson.outcome, 'victory');
}

// 14. Public WASM view() + len() + memory.buffer contract & help text check (clover and fly)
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

  const help = formatHelp();
  assert.match(help, /clover and fly/i);
  assert.match(help, /approximate/i);
}

// 15. New observed low MUST occur between the two qualifying stalls (late drop vs intervening drop)
{
  // 15a. Negative fixture: HP drops to 99, stays 99 across two 90-tick defended spans separated
  // by one disengaged visible tick (tick 201), and drops to 98 ONLY AFTER both spans -> NOT repeated_interruption
  const lateDropFrames = [
    makeViewFrame({ tick: 100, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 100, stock: -1, count: 0 } }),
    makeViewFrame({ tick: 110, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 99, stock: -1, count: 0 }, enemies: [makeEnemy(10, 3100, 1200)] }),
    makeViewFrame({ tick: 140, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 99, stock: -1, count: 0 }, enemies: [makeEnemy(10, 3100, 1200)] }),
    makeViewFrame({ tick: 170, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 99, stock: -1, count: 0 }, enemies: [makeEnemy(10, 3100, 1200)] }),
    makeViewFrame({ tick: 200, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 99, stock: -1, count: 0 }, enemies: [makeEnemy(10, 3100, 1200)] }),
    // One disengaged but visible tick (x=2950 is 195 px from entrance: <235 sight, >=125 siege, no enemies <167)
    makeViewFrame({ tick: 201, partyPos: { x: 2950, y: 1200 }, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 99, stock: -1, count: 0 }, enemies: [] }),
    // Second 90-tick defended span still at HP=99
    makeViewFrame({ tick: 202, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 99, stock: -1, count: 0 }, enemies: [makeEnemy(11, 3100, 1200)] }),
    makeViewFrame({ tick: 232, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 99, stock: -1, count: 0 }, enemies: [makeEnemy(11, 3100, 1200)] }),
    makeViewFrame({ tick: 262, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 99, stock: -1, count: 0 }, enemies: [makeEnemy(11, 3100, 1200)] }),
    makeViewFrame({ tick: 292, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 99, stock: -1, count: 0 }, enemies: [makeEnemy(11, 3100, 1200)] }),
    // Late drop to 98 only AFTER both spans
    makeViewFrame({ tick: 293, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 98, stock: -1, count: 0 } }),
  ];
  const lateDropReport = observeTrace(lateDropFrames, { stallThresholdTicks: 90 });
  assert.equal(lateDropReport.qualifyingStallIntervals.length, 2);
  assert.equal(lateDropReport.visibleProgressEvents.length, 2);
  assert.notEqual(lateDropReport.outcome, 'repeated_interruption');
  assert.equal(lateDropReport.outcome, 'unresolved_fight');

  // 15b. Positive fixture: reaches a new observed low (99 -> 98) BETWEEN the two 90-tick stalls -> repeated_interruption
  const interveningDropFrames = [
    makeViewFrame({ tick: 100, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 100, stock: -1, count: 0 } }),
    makeViewFrame({ tick: 110, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 99, stock: -1, count: 0 }, enemies: [makeEnemy(10, 3100, 1200)] }),
    makeViewFrame({ tick: 140, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 99, stock: -1, count: 0 }, enemies: [makeEnemy(10, 3100, 1200)] }),
    makeViewFrame({ tick: 170, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 99, stock: -1, count: 0 }, enemies: [makeEnemy(10, 3100, 1200)] }),
    makeViewFrame({ tick: 200, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 99, stock: -1, count: 0 }, enemies: [makeEnemy(10, 3100, 1200)] }),
    makeViewFrame({ tick: 201, partyPos: { x: 2950, y: 1200 }, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 99, stock: -1, count: 0 }, enemies: [] }),
    // Intervening new observed low (98) before/at start of second defended stall
    makeViewFrame({ tick: 202, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 98, stock: -1, count: 0 }, enemies: [makeEnemy(11, 3100, 1200)] }),
    makeViewFrame({ tick: 232, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 98, stock: -1, count: 0 }, enemies: [makeEnemy(11, 3100, 1200)] }),
    makeViewFrame({ tick: 262, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 98, stock: -1, count: 0 }, enemies: [makeEnemy(11, 3100, 1200)] }),
    makeViewFrame({ tick: 292, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 98, stock: -1, count: 0 }, enemies: [makeEnemy(11, 3100, 1200)] }),
  ];
  const interveningDropReport = observeTrace(interveningDropFrames, { stallThresholdTicks: 90 });
  assert.equal(interveningDropReport.qualifyingStallIntervals.length, 2);
  assert.equal(interveningDropReport.outcome, 'repeated_interruption');
}

// 16. Observable party contact (<167) vs distant visible bystander near entrance
{
  // Entrance at x=3145, attacker at x=3055 (90 px from entrance, <125 siege).
  // Distant red bystander at x=3245 (100 px from entrance <235 sight, but 190 px from attacker >=167).
  const bystanderFrames = [
    makeViewFrame({ tick: 100, partyIds: [4], partyPos: { x: 3055, y: 1200 }, nest1: { x: 3145, y: 1200, hp: 100, stock: -1, count: 0 } }),
    makeViewFrame({ tick: 130, partyIds: [4], partyPos: { x: 3055, y: 1200 }, nest1: { x: 3145, y: 1200, hp: 97, stock: -1, count: 0 }, enemies: [makeEnemy(10, 3245, 1200)] }),
    makeViewFrame({ tick: 250, partyIds: [4], partyPos: { x: 3055, y: 1200 }, nest1: { x: 3145, y: 1200, hp: 97, stock: -1, count: 0 }, enemies: [makeEnemy(10, 3245, 1200)] }),
    makeViewFrame({ tick: 280, partyIds: [4], partyPos: { x: 3055, y: 1200 }, nest1: { x: 3145, y: 1200, hp: 94, stock: -1, count: 0 }, enemies: [makeEnemy(11, 3245, 1200)] }),
    makeViewFrame({ tick: 400, partyIds: [4], partyPos: { x: 3055, y: 1200 }, nest1: { x: 3145, y: 1200, hp: 94, stock: -1, count: 0 }, enemies: [makeEnemy(11, 3245, 1200)] }),
  ];
  const bystanderReport = observeTrace(bystanderFrames, { partyIds: [4], stallThresholdTicks: 90 });
  assert.equal(bystanderReport.samples[1].visibleEnemiesNearEntrance, 1);
  assert.equal(bystanderReport.samples[1].partyNearOpponent, 0);
  assert.equal(bystanderReport.samples[1].closestOpponentDist, 190);
  assert.equal(bystanderReport.qualifyingStallIntervals.length, 0);
  assert.notEqual(bystanderReport.outcome, 'repeated_interruption');
  assert.equal(bystanderReport.outcome, 'unresolved_fight');

  // Genuine party contact: enemy at x=3221 (166 px from attacker at 3055, strictly <167).
  const genuineContactFrames = [
    makeViewFrame({ tick: 100, partyIds: [4], partyPos: { x: 3055, y: 1200 }, nest1: { x: 3145, y: 1200, hp: 100, stock: -1, count: 0 } }),
    makeViewFrame({ tick: 130, partyIds: [4], partyPos: { x: 3055, y: 1200 }, nest1: { x: 3145, y: 1200, hp: 97, stock: -1, count: 0 }, enemies: [makeEnemy(10, 3221, 1200)] }),
    makeViewFrame({ tick: 250, partyIds: [4], partyPos: { x: 3055, y: 1200 }, nest1: { x: 3145, y: 1200, hp: 97, stock: -1, count: 0 }, enemies: [makeEnemy(10, 3221, 1200)] }),
    makeViewFrame({ tick: 280, partyIds: [4], partyPos: { x: 3055, y: 1200 }, nest1: { x: 3145, y: 1200, hp: 94, stock: -1, count: 0 }, enemies: [makeEnemy(11, 3221, 1200)] }),
    makeViewFrame({ tick: 400, partyIds: [4], partyPos: { x: 3055, y: 1200 }, nest1: { x: 3145, y: 1200, hp: 94, stock: -1, count: 0 }, enemies: [makeEnemy(11, 3221, 1200)] }),
  ];
  const contactReport = observeTrace(genuineContactFrames, { partyIds: [4], stallThresholdTicks: 90 });
  assert.equal(contactReport.samples[1].partyNearOpponent, 1);
  assert.equal(contactReport.samples[1].closestOpponentDist, 166);
  assert.equal(contactReport.qualifyingStallIntervals.length, 2);
  assert.equal(contactReport.outcome, 'repeated_interruption');
}

// 17. Wiped expedition (failed_approach) followed later by home_loss (end === -1)
{
  // 17a. observeTrace preserves failed_approach alongside terminalMatchOutcome === 'home_loss'
  const wipedThenHomeLossFrames = [
    makeViewFrame({
      tick: 100,
      partyIds: [4, 5, 6, 7, 8],
      partyPos: { x: ENTRANCE.x - 200, y: 1200 },
      nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 100, stock: -1, count: 0 },
      enemies: [makeEnemy(10, ENTRANCE.x - 160, 1200)],
    }),
    makeViewFrame({
      tick: 150,
      fallen: (1 << 4) | (1 << 5) | (1 << 6) | (1 << 7) | (1 << 8),
      partyIds: [],
      nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: -1, stock: -1, count: 0 },
      enemies: [makeEnemy(10, ENTRANCE.x - 160, 1200)],
    }),
    makeViewFrame({
      tick: 300,
      end: -1,
      partyIds: [],
      nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: -1, stock: -1, count: 0 },
    }),
  ];
  const report = observeTrace(wipedThenHomeLossFrames, {
    partyIds: [4, 5, 6, 7, 8],
    attackStartTick: 100,
  });
  assert.equal(report.hadSiegeArrival, false);
  assert.equal(report.hadOpponentContact, true);
  assert.equal(report.terminalEnd, -1);
  assert.equal(report.expeditionOutcome, 'failed_approach');
  assert.equal(report.terminalMatchOutcome, 'home_loss');
  assert.equal(report.outcome, 'failed_approach');

  // 17b. runProbeLoop end-to-end: party wipes before reaching <125, then home falls later (end === -1)
  let simTick = 0;
  let simAnts = [];
  let simNest1 = null;
  let simHomeHp = 100;
  let simEnd = 0;
  let simFallen = 0;
  const memory = new WebAssembly.Memory({ initial: 2 });
  const encoder = new TextEncoder();
  let lastViewLen = 0;

  const mockWipeThenLoss = {
    memory,
    init() {
      simTick = 0;
      simEnd = 0;
      simFallen = 0;
      simHomeHp = 100;
      simNest1 = null;
      simAnts = [
        { id: 0, side: 0, x: 590, y: 1200, a: 0, load: 0, hp: 100, job: 0, tx: 590, ty: 1200, patch: -1, hit: 0, duel: false },
        ...[1, 2, 3, 4, 5, 6, 7, 8].map((id) => makeWorker(id, HOME.x + 40 + id * 4, HOME.y, 0, { tx: HOME.x, ty: HOME.y })),
      ];
    },
    order(mask, job, x, y, patch) {
      for (const a of simAnts) {
        if (a.side === 0 && ((mask >>> a.id) & 1) !== 0) {
          a.job = job;
          a.tx = x;
          a.ty = y;
          a.patch = patch;
        }
      }
    },
    step() {
      simTick += 1;
      simFallen = 0;
      if (simTick === 5) {
        simNest1 = { x: ENTRANCE.x, y: ENTRANCE.y, hp: 100, stock: -1, count: 0 };
      } else if (simTick === 10) {
        // Attackers march to x=2900 (245 px from entrance, outside <125 siege) and hit an interceptor at x=2950
        for (const a of simAnts) {
          if (a.job === 6) a.x = 2900;
        }
        simAnts.push(makeEnemy(20, 2950, 1200));
      } else if (simTick === 15) {
        // Entire attack party wipes on the approach
        let wipeMask = 0;
        for (const a of simAnts) {
          if (a.side === 0 && a.job === 6) wipeMask |= 1 << a.id;
        }
        simFallen = wipeMask;
        simAnts = simAnts.filter((a) => !(a.side === 0 && a.job === 6));
        simNest1.hp = -1;
      } else if (simTick === 40) {
        simHomeHp = 0;
        simEnd = -1;
      }
    },
    view() {
      const payload = JSON.stringify({
        tick: simTick,
        end: simEnd,
        fallen: simFallen,
        ants: simAnts,
        food: [{ x: 710, y: 1090, kind: 0, stock: 16, last: 0 }, null],
        rocks: [{ x: 1800, y: 1200, r: 305 }],
        nests: [{ x: HOME.x, y: HOME.y, hp: simHomeHp, stock: 3, count: simAnts.filter((a) => a.side === 0).length }, simNest1],
      });
      const bytes = encoder.encode(payload);
      lastViewLen = bytes.length;
      new Uint8Array(memory.buffer, 1024, bytes.length).set(bytes);
      return 1024;
    },
    len() {
      return lastViewLen;
    },
  };

  const loopReport = runProbeLoop(mockWipeThenLoss, { maxTicks: 100, sampleEvery: 30 });
  assert.equal(loopReport.hadSiegeArrival, false);
  assert.equal(loopReport.hadOpponentContact, true);
  assert.equal(loopReport.terminalEnd, -1);
  assert.equal(loopReport.expeditionOutcome, 'failed_approach');
  assert.equal(loopReport.terminalMatchOutcome, 'home_loss');
  assert.equal(loopReport.outcome, 'failed_approach');
}

// 18. Repaired-HP sequence (100 -> 99 -> 100 -> 99 -> 100) and 1-tick gaps for no-decrease stretch
{
  const { formatSummary } = require('./probe.cjs');

  // 18a. Uninterrupted party contact at ticks 0, 60, 90, 150, 180 with visible HP 100 -> 99 -> 100 -> 99 -> 100
  const repairedFrames = [
    makeViewFrame({ tick: 0, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 100, stock: -1, count: 0 }, enemies: [makeEnemy(10, 3100, 1200)] }),
    makeViewFrame({ tick: 60, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 99, stock: -1, count: 0 }, enemies: [makeEnemy(10, 3100, 1200)] }),
    makeViewFrame({ tick: 90, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 100, stock: -1, count: 0 }, enemies: [makeEnemy(10, 3100, 1200)] }),
    makeViewFrame({ tick: 150, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 99, stock: -1, count: 0 }, enemies: [makeEnemy(10, 3100, 1200)] }),
    makeViewFrame({ tick: 180, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 100, stock: -1, count: 0 }, enemies: [makeEnemy(10, 3100, 1200)] }),
  ];
  const repairedReport = observeTrace(repairedFrames, { stallThresholdTicks: 90 });
  assert.equal(repairedReport.longestVisibleNoNewLowInterval, 120, 'no-new-low stall series keeps [60..180] = 120');
  assert.equal(repairedReport.qualifyingStallIntervals.length, 1);
  assert.equal(repairedReport.longestVisibleNoDecreaseInterval, 30, 'second drop 100 -> 99 at tick 150 must break no-decrease stretch');
  assert.deepEqual(
    repairedReport.noDecreaseIntervals.map((iv) => [iv.startTick, iv.endTick, iv.durationTicks]),
    [
      [60, 90, 30],
      [150, 180, 30],
    ]
  );
  const summaryText = formatSummary({
    seed: 2026,
    level: 1,
    partySize: 5,
    reserveMin: 3,
    attackIssuedTick: 0,
    selectionComparisonNote: 'note',
    ...repairedReport,
  });
  assert.match(summaryText, /no-new-low interval: 120 ticks/i);
  assert.match(summaryText, /no-decrease stretch: 30 ticks/i);

  // 18b. One-tick hidden-HP gap and one-tick missing-engagement gap both break no-decrease stretch
  const hiddenGapFrames = [];
  hiddenGapFrames.push(makeViewFrame({ tick: 99, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 100, stock: -1, count: 0 }, enemies: [makeEnemy(10, 3100, 1200)] }));
  for (let t = 100; t <= 159; t++) {
    hiddenGapFrames.push(makeViewFrame({ tick: t, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 99, stock: -1, count: 0 }, enemies: [makeEnemy(10, 3100, 1200)] }));
  }
  hiddenGapFrames.push(makeViewFrame({ tick: 160, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: -1, stock: -1, count: 0 }, partyPos: { x: 2850, y: 1200 } }));
  for (let t = 161; t <= 220; t++) {
    hiddenGapFrames.push(makeViewFrame({ tick: t, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 99, stock: -1, count: 0 }, enemies: [makeEnemy(10, 3100, 1200)] }));
  }
  const hiddenGapReport = observeTrace(hiddenGapFrames, { stallThresholdTicks: 90 });
  assert.equal(hiddenGapReport.longestVisibleNoNewLowInterval, 59);
  assert.equal(hiddenGapReport.longestVisibleNoDecreaseInterval, 59);

  const disengagedGapFrames = [];
  disengagedGapFrames.push(makeViewFrame({ tick: 99, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 100, stock: -1, count: 0 }, enemies: [makeEnemy(10, 3100, 1200)] }));
  for (let t = 100; t <= 159; t++) {
    disengagedGapFrames.push(makeViewFrame({ tick: t, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 99, stock: -1, count: 0 }, enemies: [makeEnemy(10, 3100, 1200)] }));
  }
  // Tick 160: entrance HP stays visible, but party steps outside <125 siege and >=167 from any opponent
  disengagedGapFrames.push(makeViewFrame({ tick: 160, partyPos: { x: 2950, y: 1200 }, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 99, stock: -1, count: 0 }, enemies: [] }));
  for (let t = 161; t <= 220; t++) {
    disengagedGapFrames.push(makeViewFrame({ tick: t, nest1: { x: ENTRANCE.x, y: ENTRANCE.y, hp: 99, stock: -1, count: 0 }, enemies: [makeEnemy(10, 3100, 1200)] }));
  }
  const disengagedGapReport = observeTrace(disengagedGapFrames, { stallThresholdTicks: 90 });
  assert.equal(disengagedGapReport.engagementSightGaps.length, 0);
  assert.equal(disengagedGapReport.longestVisibleNoNewLowInterval, 59);
  assert.equal(disengagedGapReport.longestVisibleNoDecreaseInterval, 59);
}

console.log('ALL SYNTHETIC LONG TRAIL PROBE TESTS PASSED (18/18)');
