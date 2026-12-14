'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');

const {
  GROUND_Z,
  STANCE_DUTY,
  measure,
  toeToWorld,
  shortestAngleDiff,
  isSameContinuousStance,
} = require('./measure.cjs');
const { runCli } = require('./cli.cjs');

function makeToes(base = [
  [1.5, 0.8, GROUND_Z],
  [0.0, 1.0, GROUND_Z],
  [-1.5, 0.8, GROUND_Z],
  [1.5, -0.8, GROUND_Z],
  [0.0, -1.0, GROUND_Z],
  [-1.5, -0.8, GROUND_Z],
]) {
  return base.map((t) => [...t]);
}

function assertClose(actual, expected, tol = 1e-11) {
  assert.ok(
    Math.abs(actual - expected) <= tol,
    `expected ${actual} to be within ${tol} of ${expected} (diff ${Math.abs(actual - expected)})`,
  );
}

test('pure translation with stationary world toes produces zero drift', () => {
  // Choose 3-4-5 heading: cos(angle) = 0.8, sin(angle) = 0.6.
  const angle = Math.atan2(3, 4);
  const scale = 6;
  // Body translates by dx = +6 px, dy = -3 px.
  // Local delta = -(R^T * [dx, dy]) / scale:
  //   dLocalX = -(0.8 * 6 + 0.6 * (-3)) / 6 = -0.5
  //   dLocalY = -(-0.6 * 6 + 0.8 * (-3)) / 6 = +1.0
  const toes0 = makeToes();
  const toes1 = toes0.map(([lx, ly, lz]) => [lx - 0.5, ly + 1.0, lz]);

  const result = measure([
    { tick: 0, x: 100, y: 200, angle, scale, toes: toes0 },
    { tick: 1, x: 106, y: 197, angle, scale, toes: toes1 },
  ]);

  assert.equal(result.unit, 'world_px');
  assert.equal(result.frames, 2);
  assert.equal(result.overall.count, 6);
  assert.equal(result.straight.count, 6);
  assert.equal(result.turns.count, 0);
  assertClose(result.overall.p50, 0);
  assertClose(result.overall.p95, 0);
  assertClose(result.overall.worst.drift, 0);
  assertClose(result.straight.p50, 0);
  assertClose(result.straight.p95, 0);
  assertClose(result.straight.worst.drift, 0);
  assert.equal(result.turns.p50, null);
  assert.equal(result.turns.p95, null);
  assert.equal(result.turns.worst, null);
});

test('counter-rotation keeps planted toes fixed in world space with zero drift', () => {
  // Body pivots in place from 0 to pi/2 at (100, 50), scale = 6.
  // At angle = 0: world = origin + 6 * [lx, ly].
  // At angle = pi/2: R = [[0, -1], [1, 0]], so R * [lx1, ly1] = [-ly1, lx1].
  // Matching [lx, ly] requires lx1 = ly, ly1 = -lx.
  const toes0 = makeToes();
  const toes1 = toes0.map(([lx, ly, lz]) => [ly, -lx, lz]);

  const result = measure([
    { tick: 10, x: 100, y: 50, angle: 0, scale: 6, toes: toes0 },
    { tick: 11, x: 100, y: 50, angle: Math.PI / 2, scale: 6, toes: toes1 },
  ]);

  assert.equal(result.overall.count, 6);
  assert.equal(result.turns.count, 6);
  assert.equal(result.straight.count, 0);
  assert.equal(result.straight.p50, null);
  assert.equal(result.straight.p95, null);
  assert.equal(result.straight.worst, null);
  assertClose(result.turns.p50, 0);
  assertClose(result.turns.p95, 0);
  assertClose(result.turns.worst.drift, 0);

  // Also test combined translation (+6, +6) and rotation (0 -> pi/2) at scale 6:
  // world0 = (10 + 6*lx, 20 + 6*ly).
  // world1 = (16 - 6*ly1, 26 + 6*lx1).
  // Setting world1 = world0 -> -6*ly1 = 6*lx - 6 => ly1 = 1 - lx; 6*lx1 = 6*ly - 6 => lx1 = ly - 1.
  const toes2 = toes0.map(([lx, ly, lz]) => [ly - 1, 1 - lx, lz]);
  const combined = measure([
    { tick: 0, x: 10, y: 20, angle: 0, scale: 6, toes: toes0 },
    { tick: 1, x: 16, y: 26, angle: Math.PI / 2, scale: 6, toes: toes2 },
  ]);
  assert.equal(combined.turns.count, 6);
  assertClose(combined.turns.worst.drift, 0);
});

test('lifted feet break comparison while Float32 ground tolerance stays planted', () => {
  const toes0 = makeToes([
    [1.0, 0.5, GROUND_Z],
    [0.0, 1.0, 0.10], // lifted on prev
    [-1.0, 0.5, GROUND_Z],
    [1.0, -0.5, Math.fround(GROUND_Z)], // Float32 pose-texture roundoff
    [0.0, -1.0, GROUND_Z + 5e-5], // within default zTol = 1e-4
    [-1.0, -0.5, GROUND_Z],
  ]);
  // Translate body +6 px in x; stationary local toes shift -1.0 in x.
  const toes1 = makeToes([
    [0.0, 0.5, GROUND_Z + 0.05], // lifted on curr
    [-1.0, 1.0, GROUND_Z], // planted on curr, lifted on prev
    [-2.0, 0.5, GROUND_Z - 0.01], // below ground outside tolerance
    [0.0, -0.5, GROUND_Z],
    [-1.0, -1.0, GROUND_Z],
    [-2.0, -0.5, GROUND_Z],
  ]);

  const result = measure([
    { tick: 0, x: 0, y: 0, angle: 0, scale: 6, toes: toes0 },
    { tick: 1, x: 6, y: 0, angle: 0, scale: 6, toes: toes1 },
  ]);

  assert.equal(result.breaks.liftedFoot, 3);
  assert.equal(result.overall.count, 3);
  assertClose(result.overall.worst.drift, 0);
});

test('deliberate slide computes exact hand-calculated world-px p50, p95, worst, tick, and leg', () => {
  // Single transition from tick 4 to tick 5 (body moves +6 px in x, angle = 0, scale = 6).
  // Ideal stationary local toe shifts by -1.0 in x.
  // Deliberate slips in world px (dx_world, dy_world) on legs 0..4, leg 5 lifted:
  //   leg 0: slip (0.5, 0)         -> drift = 0.5
  //   leg 1: slip (0, 1.0)         -> drift = 1.0
  //   leg 2: slip (0.9, 1.2)       -> drift = hypot(0.9, 1.2) = 1.5
  //   leg 3: slip (-1.6, 1.2)      -> drift = hypot(-1.6, 1.2) = 2.0
  //   leg 4: slip (2.4, -3.2)      -> drift = hypot(2.4, -3.2) = 4.0
  //   leg 5: lifted (z = 0.12)     -> excluded
  // Sorted drifts (n = 5): [0.5, 1.0, 1.5, 2.0, 4.0]
  //   p50: idx = 0.5 * 4 = 2.0     -> 1.5
  //   p95: idx = 0.95 * 4 = 3.8    -> 2.0 + 0.8 * (4.0 - 2.0) = 3.6
  //   worst: drift = 4.0, tick = 5, prevTick = 4, leg = 4
  const scale = 6;
  const toes0 = makeToes();
  const slips = [
    [0.5, 0.0],
    [0.0, 1.0],
    [0.9, 1.2],
    [-1.6, 1.2],
    [2.4, -3.2],
  ];
  const toes1 = toes0.map(([lx, ly, lz], leg) => {
    if (leg === 5) return [lx - 1, ly, 0.12];
    const [sx, sy] = slips[leg];
    return [lx - 1 + sx / scale, ly + sy / scale, lz];
  });

  const result = measure([
    { tick: 4, x: 50, y: 80, angle: 0, scale, toes: toes0 },
    { tick: 5, x: 56, y: 80, angle: 0, scale, toes: toes1 },
  ]);

  assert.equal(result.overall.count, 5);
  assert.equal(result.straight.count, 5);
  assert.equal(result.turns.count, 0);
  assert.equal(result.breaks.liftedFoot, 1);
  assertClose(result.overall.p50, 1.5);
  assertClose(result.overall.p95, 3.6);
  assertClose(result.overall.worst.drift, 4.0);
  assert.equal(result.overall.worst.tick, 5);
  assert.equal(result.overall.worst.prevTick, 4);
  assert.equal(result.overall.worst.leg, 4);
});

test('angular wrap across +-pi classifies turns and straight steps properly', () => {
  assertClose(shortestAngleDiff(Math.PI - 0.05, -Math.PI + 0.05), 0.1);
  assertClose(shortestAngleDiff(-Math.PI + 0.05, Math.PI - 0.05), -0.1);
  assertClose(shortestAngleDiff(Math.PI, -Math.PI), 0);
  assertClose(shortestAngleDiff(0, 2 * Math.PI), 0);

  // Case A: Turn across +pi to -pi (pi - 0.1 -> -pi + 0.1, dAngle = +0.2).
  // Counter-rotate toes exactly so drift is ~0.
  const a0 = Math.PI - 0.1;
  const a1 = -Math.PI + 0.1;
  const toes0 = makeToes();
  const world0 = toes0.map((t) => toeToWorld({ x: 100, y: 100, angle: a0, scale: 6 }, t));
  const c1 = Math.cos(a1);
  const s1 = Math.sin(a1);
  const toes1 = world0.map(({ x, y }) => {
    const dx = (x - 100) / 6;
    const dy = (y - 100) / 6;
    return [c1 * dx + s1 * dy, -s1 * dx + c1 * dy, GROUND_Z];
  });

  const turnRes = measure([
    { tick: 0, x: 100, y: 100, angle: a0, scale: 6, toes: toes0 },
    { tick: 1, x: 100, y: 100, angle: a1, scale: 6, toes: toes1 },
  ]);
  assert.equal(turnRes.turns.count, 6);
  assert.equal(turnRes.straight.count, 0);
  assertClose(turnRes.turns.worst.drift, 0);

  // Case B: Straight step where angle wraps identically (pi -> -pi, dAngle = 0) and body moves (+6, 0).
  const toesStep = toes0.map(([lx, ly, lz]) => [lx + 1, ly, lz]); // at angle=pi, +x world is -x local, so +6 world x => +1 local x
  const straightRes = measure([
    { tick: 0, x: 100, y: 100, angle: Math.PI, scale: 6, toes: toes0 },
    { tick: 1, x: 106, y: 100, angle: -Math.PI, scale: 6, toes: toesStep },
  ]);
  assert.equal(straightRes.straight.count, 6);
  assert.equal(straightRes.turns.count, 0);
  assertClose(straightRes.straight.worst.drift, 0);
});

test('breaks on frame gaps, time reversals, pauses, scale changes, and explicit reset', () => {
  const toes0 = makeToes();
  const toesShift1 = toes0.map(([lx, ly, lz]) => [lx - 1, ly, lz]);
  // Slip leg 0 by +3 px on valid transition tick 10 -> 11
  const toesSlip = toesShift1.map(([lx, ly, lz], leg) => (leg === 0 ? [lx + 0.5, ly, lz] : [lx, ly, lz]));

  const frames = [
    { tick: 1, x: 0, y: 0, angle: 0, scale: 6, toes: toes0 },
    // Frame gap: 1 -> 3
    { tick: 3, x: 100, y: 0, angle: 0, scale: 6, toes: toes0 },
    // Time reversal: 3 -> 2
    { tick: 2, x: 200, y: 0, angle: 0, scale: 6, toes: toes0 },
    // Duplicate tick (time reversal): 2 -> 2
    { tick: 2, x: 300, y: 0, angle: 0, scale: 6, toes: toes0 },
    // Scale change: 6 -> 12
    { tick: 3, x: 306, y: 0, angle: 0, scale: 12, toes: toes0 },
    // Stationary pause: 3 -> 4 (same x, y, angle, scale)
    { tick: 4, x: 306, y: 0, angle: 0, scale: 12, toes: toes0 },
    // Explicit reset on tick 5 (teleports back to scale 6)
    { tick: 5, reset: true, x: 0, y: 0, angle: 0, scale: 6, toes: toes0 },
    // Valid transition 5 -> 6 after reset! (Wait: let's check tick 5->6 compares)
    { tick: 6, x: 6, y: 0, angle: 0, scale: 6, toes: toesSlip },
  ];

  const result = measure(frames);
  assert.deepEqual(result.breaks, {
    frameGap: 1,
    timeReversal: 2,
    reset: 1,
    scaleChange: 1,
    pause: 1,
    liftedFoot: 0,
    swingTransition: 0,
    missingGaitMetadata: 0,
  });
  // Only transition 5 -> 6 is valid (6 legs compared: 5 at 0 drift, leg 0 at 3.0 px drift)
  assert.equal(result.overall.count, 6);
  assert.equal(result.straight.count, 6);
  assert.equal(result.turns.count, 0);
  assertClose(result.overall.p50, 0);
  assertClose(result.overall.p95, 2.25); // sorted [0,0,0,0,0,3]: idx = 0.95*5 = 4.75 -> 0 + 0.75*3 = 2.25
  assertClose(result.overall.worst.drift, 3.0);
  assert.equal(result.overall.worst.prevTick, 5);
  assert.equal(result.overall.worst.tick, 6);
  assert.equal(result.overall.worst.leg, 0);
});

test('empty groups return null stats and count 0, never 0 drift', () => {
  const emptyRes = measure([]);
  assert.equal(emptyRes.frames, 0);
  for (const key of ['overall', 'straight', 'turns']) {
    assert.deepEqual(emptyRes[key], {
      count: 0,
      p50: null,
      p95: null,
      worst: null,
    });
  }

  const singleRes = measure([
    { tick: 0, x: 0, y: 0, angle: 0, scale: 6, toes: makeToes() },
  ]);
  assert.equal(singleRes.frames, 1);
  assert.deepEqual(singleRes.overall, {
    count: 0,
    p50: null,
    p95: null,
    worst: null,
  });

  // Pause-only sequence -> all groups empty
  const pauseOnly = measure([
    { tick: 0, x: 10, y: 20, angle: 0.5, scale: 6, toes: makeToes() },
    { tick: 1, x: 10, y: 20, angle: 0.5, scale: 6, toes: makeToes() },
  ]);
  assert.equal(pauseOnly.breaks.pause, 1);
  assert.equal(pauseOnly.overall.p50, null);
  assert.equal(pauseOnly.overall.p95, null);
  assert.equal(pauseOnly.overall.worst, null);
});

test('invalid samples throw clear validation errors', () => {
  const valid = { tick: 0, x: 0, y: 0, angle: 0, scale: 6, toes: makeToes() };

  const badInputs = [
    [null, /array/],
    [{}, /array/],
    [[null], /must be an object/],
    [[[]], /must be an object/],
    [[{ ...valid, tick: 1.5 }], /tick/],
    [[{ ...valid, tick: NaN }], /tick/],
    [[{ ...valid, tick: Infinity }], /tick/],
    [[{ ...valid, tick: '0' }], /tick/],
    [[{ ...valid, x: NaN }], /\.x/],
    [[{ ...valid, y: Infinity }], /\.y/],
    [[{ ...valid, angle: undefined }], /\.angle/],
    [[{ ...valid, scale: 0 }], /\.scale/],
    [[{ ...valid, scale: -6 }], /\.scale/],
    [[{ ...valid, scale: NaN }], /\.scale/],
    [[{ ...valid, reset: 'true' }], /\.reset/],
    [[{ ...valid, reset: 1 }], /\.reset/],
    [[{ ...valid, toes: makeToes().slice(0, 5) }], /length 6/],
    [[{ ...valid, toes: [...makeToes(), [0, 0, GROUND_Z]] }], /length 6/],
    [[{ ...valid, toes: makeToes().map((t, i) => (i === 2 ? [0, 0] : t)) }], /toes\[2\]/],
    [[{ ...valid, toes: makeToes().map((t, i) => (i === 4 ? [0, NaN, GROUND_Z] : t)) }], /toes\[4\]\[1\]/],
    [[{ ...valid, stanceIds: [0, 1, 0, 1, 0] }], /stanceIds must be an array of length 6/],
    [[{ ...valid, stanceIds: [0, 1, 1.5, 1, 0, 1] }], /stanceIds\[2\]/],
    [[{ ...valid, stanceIds: [0, 1, '', 1, 0, 1] }], /stanceIds\[2\]/],
    [[{ ...valid, stanceIds: [0, 1, true, 1, 0, 1] }], /stanceIds\[2\]/],
    [[{ ...valid, phases: [0, 0.5, 0, 0.5, 0] }], /phases must be an array of length 6/],
    [[{ ...valid, phases: [0, 0.5, NaN, 0.5, 0, 0.5] }], /phases\[2\]/],
  ];

  for (const [input, pattern] of badInputs) {
    assert.throws(() => measure(input), pattern);
  }

  assert.throws(() => measure([valid], { stanceDuty: 0 }), /stanceDuty/);
  assert.throws(() => measure([valid], { stanceDuty: 1.1 }), /stanceDuty/);
  assert.throws(() => measure([valid], { phaseTol: -1e-6 }), /phaseTol/);
});

test('swarm.js 0.54 -> 1.02 fixture rejects swing crossing and documents ground-only ~11.1 px fallback', () => {
  const fixturePath = path.join(__dirname, 'fixture_swing_cross.json');
  const frames = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));

  // With continuous phases: legs 0, 2, 4 (0.54 -> 1.02) are excluded; legs 1, 3, 5 (1.04 -> 1.52) stay planted at 0 drift.
  const withPhases = measure(frames);
  assert.equal(withPhases.frames, 2);
  assert.equal(withPhases.overall.count, 3);
  assert.equal(withPhases.straight.count, 3);
  assert.equal(withPhases.turns.count, 0);
  assert.equal(withPhases.breaks.liftedFoot, 0);
  assert.equal(withPhases.breaks.swingTransition, 3);
  assert.equal(withPhases.breaks.missingGaitMetadata, 0);
  assertClose(withPhases.overall.p50, 0, 1e-6);
  assertClose(withPhases.overall.p95, 0, 1e-6);
  assertClose(withPhases.overall.worst.drift, 0, 1e-6);

  // With per-leg stance IDs instead of phases: identical exclusion & zero drift.
  const withStanceIds = measure([
    { ...frames[0], phases: undefined, stanceIds: [0, 1, 0, 1, 0, 1] },
    { ...frames[1], phases: undefined, stanceIds: [2, 1, 2, 1, 2, 1] },
  ]);
  assert.equal(withStanceIds.overall.count, 3);
  assert.equal(withStanceIds.breaks.swingTransition, 3);
  assertClose(withStanceIds.overall.worst.drift, 0, 1e-6);

  // Fallback without phases or stanceIds: both toes have z = 0.013, falsely reporting ~11.1 px slip.
  const withoutMetadata = measure(frames.map(({ phases, ...rest }) => rest));
  assert.equal(withoutMetadata.overall.count, 6);
  assert.equal(withoutMetadata.breaks.swingTransition, 0);
  assertClose(withoutMetadata.overall.worst.drift, 11.1, 1e-6);
});

test('continuous phase boundaries, stanceIds, and missing gait metadata exclusions', () => {
  const opts = { stanceDuty: STANCE_DUTY, phaseTol: 1e-6 };

  // Valid same-stance continuous phases
  assert.equal(isSameContinuousStance(0.0, 0.58, opts), true);
  assert.equal(isSameContinuousStance(0.1, 0.54 + 0.04, opts), true); // IEEE-754 0.5800000000000001
  assert.equal(isSameContinuousStance(1.04, 1.52, opts), true);
  assert.equal(isSameContinuousStance(0.2, 0.2, opts), true); // in-place turn

  // Rejected swing crossings, swing endpoints, cycle jumps, and wrapped/reversed phases
  assert.equal(isSameContinuousStance(0.54, 1.02, opts), false);
  assert.equal(isSameContinuousStance(0.54, 1.0, opts), false);
  assert.equal(isSameContinuousStance(0.54, 0.995, opts), false); // late swing near z=0.013
  assert.equal(isSameContinuousStance(0.585, 0.995, opts), false); // both in swing near z=0.013
  assert.equal(isSameContinuousStance(0.1, 1.1, opts), false); // full cycle skip
  assert.equal(isSameContinuousStance(0.54, 0.02, opts), false); // wrapped [0, 1) phase

  // Stance IDs support integers, non-empty strings, null exclusion, and combined phase+stanceId check
  const toes0 = makeToes();
  const toes1 = toes0.map(([lx, ly, lz]) => [lx - 1, ly, lz]);
  const stanceRes = measure([
    {
      tick: 0,
      x: 0,
      y: 0,
      angle: 0,
      scale: 6,
      stanceIds: ['s0', 10, 0, 'a', 5, 6],
      phases: [0.1, 0.1, 0.1, 0.1, 0.1, 0.1],
      toes: toes0,
    },
    {
      tick: 1,
      x: 6,
      y: 0,
      angle: 0,
      scale: 6,
      // leg 0: same string 's0', valid phase -> kept (0 drift)
      // leg 1: null stanceId -> excluded
      // leg 2: different int (0 -> 1) -> excluded
      // leg 3: same string 'a', but phase 0.1 -> 1.1 -> excluded
      // leg 4: int 5 -> string '5' -> excluded
      // leg 5: same int 6, valid phase (with 0.5 px deliberate slip) -> kept
      stanceIds: ['s0', null, 1, 'a', '5', 6],
      phases: [0.4, 0.4, 0.4, 1.1, 0.4, 0.4],
      toes: toes1.map(([lx, ly, lz], leg) => (leg === 5 ? [lx + 0.5 / 6, ly, lz] : [lx, ly, lz])),
    },
  ]);
  assert.equal(stanceRes.breaks.swingTransition, 4);
  assert.equal(stanceRes.overall.count, 2);
  assertClose(stanceRes.overall.p50, 0.25);
  assertClose(stanceRes.overall.worst.drift, 0.5);
  assert.equal(stanceRes.overall.worst.leg, 5);

  // Partial / mismatched gait metadata across a transition breaks safely
  const mismatchRes = measure([
    { tick: 0, x: 0, y: 0, angle: 0, scale: 6, phases: [0.1, 0.1, 0.1, 0.1, 0.1, 0.1], toes: toes0 },
    { tick: 1, x: 6, y: 0, angle: 0, scale: 6, toes: toes1 },
    { tick: 2, x: 12, y: 0, angle: 0, scale: 6, stanceIds: [0, 0, 0, 0, 0, 0], toes: toes1 },
  ]);
  assert.equal(mismatchRes.breaks.missingGaitMetadata, 2);
  assert.equal(mismatchRes.overall.count, 0);
});

test('CLI supports fixture file, --stdin, -, and fails non-zero on invalid input', () => {
  const cliPath = path.join(__dirname, 'cli.cjs');
  const fixturePath = path.join(__dirname, 'fixture.json');
  const fixtureRaw = fs.readFileSync(fixturePath, 'utf8');

  const outFile = execFileSync(process.execPath, [cliPath, fixturePath], { encoding: 'utf8' });
  const outStdin = execFileSync(process.execPath, [cliPath, '--stdin'], {
    input: fixtureRaw,
    encoding: 'utf8',
  });
  const outDash = execFileSync(process.execPath, [cliPath, '-'], {
    input: fixtureRaw,
    encoding: 'utf8',
  });

  assert.equal(outFile, outStdin);
  assert.equal(outFile, outDash);

  const report = JSON.parse(outFile);
  assert.equal(report.frames, 6);
  assert.equal(report.straight.count, 4); // tick 10->11: legs 0,2,4,5 planted (leg 5 slipped 0.3 px)
  assert.equal(report.turns.count, 8); // tick 12->13 (4 legs) + tick 14->15 (4 legs, leg 1 slipped 0.6 px)
  assert.equal(report.overall.count, 12);
  assertClose(report.straight.worst.drift, 0.3, 1e-9);
  assert.equal(report.straight.worst.leg, 5);
  assertClose(report.turns.worst.drift, 0.6, 1e-9);
  assert.equal(report.turns.worst.leg, 1);
  assertClose(report.overall.worst.drift, 0.6, 1e-9);
  assert.equal(report.overall.worst.tick, 15);
  assert.equal(report.breaks.pause, 1);
  assert.equal(report.breaks.reset, 1);
  assert.equal(report.breaks.liftedFoot, 6); // 2 legs on tick 11, 2 on tick 13, 2 on tick 15
  assert.equal(report.breaks.swingTransition, 0);
  assert.equal(report.breaks.missingGaitMetadata, 0);

  // Direct execution of measure.cjs produces identical output with zero circular-require warnings
  const measurePath = path.join(__dirname, 'measure.cjs');
  const directMeasure = spawnSync(process.execPath, [measurePath, fixturePath], {
    encoding: 'utf8',
  });
  assert.equal(directMeasure.status, 0);
  assert.equal(directMeasure.stderr, '');
  assert.equal(directMeasure.stdout, outFile);

  // CLI also runs fixture_swing_cross.json cleanly
  const swingFixturePath = path.join(__dirname, 'fixture_swing_cross.json');
  const swingOut = execFileSync(process.execPath, [cliPath, swingFixturePath], { encoding: 'utf8' });
  const swingReport = JSON.parse(swingOut);
  assert.equal(swingReport.overall.count, 3);
  assert.equal(swingReport.breaks.swingTransition, 3);
  assertClose(swingReport.overall.worst.drift, 0, 1e-6);

  // Direct runCli error exit codes and captured stderr
  const capture = () => {
    let buf = '';
    return { write: (s) => { buf += s; }, text: () => buf };
  };
  const errNoArgs = capture();
  assert.equal(runCli([], { stderr: errNoArgs }), 2);
  assert.match(errNoArgs.text(), /Usage:/);

  const errFlag = capture();
  assert.equal(runCli(['--unknown'], { stderr: errFlag }), 2);
  assert.match(errFlag.text(), /Unknown flag/);

  const errMissing = capture();
  assert.equal(runCli(['does-not-exist.json'], { stderr: errMissing }), 1);
  assert.match(errMissing.text(), /Failed to read input/);

  // Real subprocess non-zero exit on invalid JSON / invalid sample
  const badJson = spawnSync(process.execPath, [cliPath, '--stdin'], {
    input: '{bad json',
    encoding: 'utf8',
  });
  assert.equal(badJson.status, 1);
  assert.match(badJson.stderr, /Invalid JSON input/);

  const badSample = spawnSync(process.execPath, [cliPath, '--stdin'], {
    input: '[{"tick": 0}]',
    encoding: 'utf8',
  });
  assert.equal(badSample.status, 1);
  assert.match(badSample.stderr, /Validation\/measurement error/);
});
