'use strict';

/**
 * Foot-slip measurement for Grass tactical worker poses.
 *
 * Coordinate transform verified statically against
 * `e20ac53:crates/grass/tactical/swarm.js`:
 *   - `origin.xy = (x, y)` in screen-down world pixels (lines 3, 480)
 *   - `origin.zw = (cos(angle), sin(angle))` (line 480)
 *   - GLSL `mat2 rotate = mat2(origin.z, origin.w, -origin.w, origin.z)` (line 24)
 *     is column-major, so `rotate * p.xy` equals:
 *       wx = cos(angle) * p.x - sin(angle) * p.y
 *       wy = sin(angle) * p.x + cos(angle) * p.y
 *   - World pixels (lines 66, 69): `origin.xy + scale * (rotate * p.xy)`
 *     (`scale = 6` in `swarm.js`; `camera.z` screen zoom is never used as world motion).
 *   - Toe joint (`k + 20`, line 515): last pose point of each of 6 legs in local mm,
 *     with ground `z = 0.013 + 0.166 * lift` (`z === 0.013` while planted).
 *   - Gait phase (`worker`, lines 477, 490-493):
 *     `prev.distance += travel / 11.1`, per-leg phase `p = (distance + 0.04 + (j % 2) * 0.5) % 1`.
 *     Stance is `p <= 0.58` (`u = 0`, `lift = 0`, `z = 0.013`), swing is `(0.58, 1.0)`.
 *     Since `fx = ax + 1.85 * (0.29 - p)` in stance and `scale = 6`, a full stride is
 *     `6 * 1.85 = 11.1` world px, so a `0.54 -> 1.02` phase advance crosses swing and lands
 *     on the next plant ~11.1 px ahead while both toes remain at `z = 0.013`.
 */

const GROUND_Z = 0.013;
const LEG_COUNT = 6;
const STANCE_DUTY = 0.58;
const TAU = 2 * Math.PI;

const DEFAULT_OPTIONS = Object.freeze({
  groundZ: GROUND_Z,
  zTol: 1e-4,
  angleTol: 1e-4,
  pausePosTol: 1e-6,
  pauseAngleTol: 1e-6,
  scaleTol: 1e-6,
  stanceDuty: STANCE_DUTY,
  phaseTol: 1e-6,
});

function assertFiniteNumber(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${label} must be a finite number`);
  }
}

function assertNonNegativeFinite(value, label) {
  assertFiniteNumber(value, label);
  if (value < 0) {
    throw new Error(`${label} must be >= 0`);
  }
}

function validateOptions(rawOptions) {
  if (rawOptions === undefined) {
    return { ...DEFAULT_OPTIONS };
  }
  if (rawOptions === null || typeof rawOptions !== 'object' || Array.isArray(rawOptions)) {
    throw new Error('options must be a plain object');
  }
  const opts = { ...DEFAULT_OPTIONS, ...rawOptions };
  assertFiniteNumber(opts.groundZ, 'options.groundZ');
  assertNonNegativeFinite(opts.zTol, 'options.zTol');
  assertNonNegativeFinite(opts.angleTol, 'options.angleTol');
  assertNonNegativeFinite(opts.pausePosTol, 'options.pausePosTol');
  assertNonNegativeFinite(opts.pauseAngleTol, 'options.pauseAngleTol');
  assertNonNegativeFinite(opts.scaleTol, 'options.scaleTol');
  assertFiniteNumber(opts.stanceDuty, 'options.stanceDuty');
  if (opts.stanceDuty <= 0 || opts.stanceDuty > 1) {
    throw new Error('options.stanceDuty must be in (0, 1]');
  }
  assertNonNegativeFinite(opts.phaseTol, 'options.phaseTol');
  return opts;
}

function validateFrame(frame, index) {
  const prefix = `frames[${index}]`;
  if (frame === null || typeof frame !== 'object' || Array.isArray(frame)) {
    throw new Error(`${prefix} must be an object`);
  }
  if (typeof frame.tick !== 'number' || !Number.isInteger(frame.tick)) {
    throw new Error(`${prefix}.tick must be a finite integer`);
  }
  assertFiniteNumber(frame.x, `${prefix}.x`);
  assertFiniteNumber(frame.y, `${prefix}.y`);
  assertFiniteNumber(frame.angle, `${prefix}.angle`);
  assertFiniteNumber(frame.scale, `${prefix}.scale`);
  if (frame.scale <= 0) {
    throw new Error(`${prefix}.scale must be > 0`);
  }
  if (frame.reset !== undefined && typeof frame.reset !== 'boolean') {
    throw new Error(`${prefix}.reset must be a boolean when provided`);
  }
  if (!Array.isArray(frame.toes) || frame.toes.length !== LEG_COUNT) {
    throw new Error(`${prefix}.toes must be an array of length ${LEG_COUNT}`);
  }
  for (let leg = 0; leg < LEG_COUNT; leg++) {
    const toe = frame.toes[leg];
    if (!Array.isArray(toe) || toe.length !== 3) {
      throw new Error(`${prefix}.toes[${leg}] must be a [x, y, z] array of length 3`);
    }
    assertFiniteNumber(toe[0], `${prefix}.toes[${leg}][0]`);
    assertFiniteNumber(toe[1], `${prefix}.toes[${leg}][1]`);
    assertFiniteNumber(toe[2], `${prefix}.toes[${leg}][2]`);
  }
  if (frame.stanceIds !== undefined) {
    if (!Array.isArray(frame.stanceIds) || frame.stanceIds.length !== LEG_COUNT) {
      throw new Error(`${prefix}.stanceIds must be an array of length ${LEG_COUNT}`);
    }
    for (let leg = 0; leg < LEG_COUNT; leg++) {
      const id = frame.stanceIds[leg];
      const isValidInt = typeof id === 'number' && Number.isInteger(id);
      const isValidStr = typeof id === 'string' && id.length > 0;
      if (id !== null && !isValidInt && !isValidStr) {
        throw new Error(
          `${prefix}.stanceIds[${leg}] must be a finite integer, non-empty string, or null`,
        );
      }
    }
  }
  if (frame.phases !== undefined) {
    if (!Array.isArray(frame.phases) || frame.phases.length !== LEG_COUNT) {
      throw new Error(`${prefix}.phases must be an array of length ${LEG_COUNT}`);
    }
    for (let leg = 0; leg < LEG_COUNT; leg++) {
      assertFiniteNumber(frame.phases[leg], `${prefix}.phases[${leg}]`);
    }
  }
}

/**
 * Return true iff unwrapped continuous phases `[prevPhase, currPhase]` lie in the
 * same contiguous stance interval `[k, k + stanceDuty]` without crossing a swing
 * `(k + stanceDuty, k + 1)` or wrapping/reversing.
 */
function isSameContinuousStance(prevPhase, currPhase, opts) {
  if (currPhase < prevPhase - opts.phaseTol) {
    return false;
  }
  const prevCycle = Math.floor(prevPhase);
  const currCycle = Math.floor(currPhase);
  if (prevCycle !== currCycle) {
    return false;
  }
  const maxFrac = opts.stanceDuty + opts.phaseTol;
  return prevPhase - prevCycle <= maxFrac && currPhase - currCycle <= maxFrac;
}

/**
 * Shortest signed angular difference from `from` to `to` wrapped to `[-pi, pi]`.
 */
function shortestAngleDiff(from, to) {
  const diff = to - from;
  return diff - TAU * Math.round(diff / TAU);
}

/**
 * Transform a local model-space toe `[lx, ly, lz]` into world pixels `(x, y)`
 * using `{ x, y, angle, scale }` matching `swarm.js` vertex shader lines 24, 63, 69.
 */
function toeToWorld(frame, toe) {
  const cos = Math.cos(frame.angle);
  const sin = Math.sin(frame.angle);
  const wx = cos * toe[0] - sin * toe[1];
  const wy = sin * toe[0] + cos * toe[1];
  return {
    x: frame.x + frame.scale * wx,
    y: frame.y + frame.scale * wy,
  };
}

/**
 * Linear-interpolated percentile over a sorted non-empty ascending numeric array.
 */
function percentile(sorted, p) {
  const idx = p * (sorted.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function summarize(observations) {
  if (observations.length === 0) {
    return {
      count: 0,
      p50: null,
      p95: null,
      worst: null,
    };
  }
  const sorted = observations.map((obs) => obs.drift).sort((a, b) => a - b);
  let worstObs = observations[0];
  for (let i = 1; i < observations.length; i++) {
    if (observations[i].drift > worstObs.drift) {
      worstObs = observations[i];
    }
  }
  return {
    count: observations.length,
    p50: percentile(sorted, 0.5),
    p95: percentile(sorted, 0.95),
    worst: {
      drift: worstObs.drift,
      tick: worstObs.tick,
      prevTick: worstObs.prevTick,
      leg: worstObs.leg,
    },
  };
}

function measure(frames, rawOptions) {
  if (!Array.isArray(frames)) {
    throw new Error('frames must be an array');
  }
  const opts = validateOptions(rawOptions);
  for (let i = 0; i < frames.length; i++) {
    validateFrame(frames[i], i);
  }

  const overallObs = [];
  const straightObs = [];
  const turnObs = [];
  const breaks = {
    frameGap: 0,
    timeReversal: 0,
    reset: 0,
    scaleChange: 0,
    pause: 0,
    liftedFoot: 0,
    swingTransition: 0,
    missingGaitMetadata: 0,
  };

  for (let i = 1; i < frames.length; i++) {
    const prev = frames[i - 1];
    const curr = frames[i];

    if (curr.reset === true) {
      breaks.reset++;
      continue;
    }

    const dt = curr.tick - prev.tick;
    if (dt <= 0) {
      breaks.timeReversal++;
      continue;
    }
    if (dt !== 1) {
      breaks.frameGap++;
      continue;
    }

    const scaleDiff = Math.abs(curr.scale - prev.scale);
    if (scaleDiff > opts.scaleTol * Math.max(1, prev.scale, curr.scale)) {
      breaks.scaleChange++;
      continue;
    }

    const dAngle = shortestAngleDiff(prev.angle, curr.angle);
    const bodyMove = Math.hypot(curr.x - prev.x, curr.y - prev.y);
    if (bodyMove <= opts.pausePosTol && Math.abs(dAngle) <= opts.pauseAngleTol) {
      breaks.pause++;
      continue;
    }

    const hasStanceIds = prev.stanceIds !== undefined && curr.stanceIds !== undefined;
    const hasPhases = prev.phases !== undefined && curr.phases !== undefined;
    const prevHasGait = prev.stanceIds !== undefined || prev.phases !== undefined;
    const currHasGait = curr.stanceIds !== undefined || curr.phases !== undefined;
    if ((prevHasGait || currHasGait) && !hasStanceIds && !hasPhases) {
      breaks.missingGaitMetadata++;
      continue;
    }

    const isTurn = Math.abs(dAngle) > opts.angleTol;
    const bucket = isTurn ? turnObs : straightObs;

    for (let leg = 0; leg < LEG_COUNT; leg++) {
      const prevToe = prev.toes[leg];
      const currToe = curr.toes[leg];
      const prevPlanted = Math.abs(prevToe[2] - opts.groundZ) <= opts.zTol;
      const currPlanted = Math.abs(currToe[2] - opts.groundZ) <= opts.zTol;
      if (!prevPlanted || !currPlanted) {
        breaks.liftedFoot++;
        continue;
      }

      if (hasStanceIds) {
        const prevId = prev.stanceIds[leg];
        const currId = curr.stanceIds[leg];
        if (prevId === null || currId === null || prevId !== currId) {
          breaks.swingTransition++;
          continue;
        }
      }

      if (hasPhases && !isSameContinuousStance(prev.phases[leg], curr.phases[leg], opts)) {
        breaks.swingTransition++;
        continue;
      }

      const p0 = toeToWorld(prev, prevToe);
      const p1 = toeToWorld(curr, currToe);
      const drift = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      const obs = {
        drift,
        tick: curr.tick,
        prevTick: prev.tick,
        leg,
      };
      overallObs.push(obs);
      bucket.push(obs);
    }
  }

  return {
    unit: 'world_px',
    frames: frames.length,
    overall: summarize(overallObs),
    straight: summarize(straightObs),
    turns: summarize(turnObs),
    breaks,
  };
}

module.exports = {
  GROUND_Z,
  LEG_COUNT,
  STANCE_DUTY,
  DEFAULT_OPTIONS,
  shortestAngleDiff,
  toeToWorld,
  isSameContinuousStance,
  measure,
};

if (require.main === module) {
  require('./cli.cjs').main();
}
