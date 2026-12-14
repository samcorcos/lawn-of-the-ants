# `tools/gait_check`

Dependency-free Node.js (CommonJS) foot-slip measurement tool for single-worker pose sequences in `world_px`.

## Coordinate Transform (verified against `e20ac53:crates/grass/tactical/swarm.js`)

Static inspection of `git show e20ac53:crates/grass/tactical/swarm.js` establishes the exact pose and world-space transform:

1. **Pose layout (`worker`, lines 480–513):**
   - Body origin slot `0`: `origin.xy = (x, y)` in screen-down world pixels (lines 3, 480) and `origin.zw = (cos(angle), sin(angle))` (line 480).
   - Six legs `j = 0..5` (`k = index + 8 + j * 24`), each with 6 joints. The 6th and final pose point of each leg (`k + 20`, line 512) is the **toe** `[lx, ly, lz]` in local model units (mm).
2. **Rotation and scale (vertex shader, lines 23–24, 63, 66, 69):**
   - `mat2 rotate = mat2(origin.z, origin.w, -origin.w, origin.z);` (GLSL column-major), so `rotate * p.xy` is:
     ```text
     wx = cos(angle) * lx - sin(angle) * ly
     wy = sin(angle) * lx + cos(angle) * ly
     ```
   - World-space position in world pixels (lines 66, 69):
     ```text
     worldX = x + scale * wx
     worldY = y + scale * wy
     ```
     (`scale = 6` world pixels per model unit in `swarm.js`).
   - Screen zoom (`camera.z`, line 69) maps world pixels to screen pixels and is **never** used as world motion.
3. **Ground contact and gait phase (`z = 0.013`, lines 477, 490–515):**
   - `prev.distance += travel / 11.1` where `travel` is world-pixel displacement between updates.
   - Each leg's unwrapped cycle coordinate is `phase = distance + 0.04 + (j % 2) * 0.5`, wrapped to `p = phase % 1`.
   - `u = Math.max(0, (p - 0.58) / 0.42)`, `lift = (4 * u * (1 - u)) ** 3`, and toe `z = 0.013 + 0.166 * lift`.
   - Stance is `p <= 0.58` (`u = 0`, `lift = 0`, `z = 0.013`); swing is `0.58 < p < 1.0` (`z > 0.013`).
   - In stance, `fx = ax + 1.85 * (0.29 - p)`, so one full unit cycle at `scale = 6` is `6 * 1.85 = 11.1` world px. A phase advance across a swing (e.g. `0.54 -> 1.02`) lands one stride (`11.1` world px) ahead with `z === 0.013` on both frames.

## Input Format & Validation

`measure(frames, options?)` accepts an array of single-worker samples:

```json
[
  {
    "tick": 10,
    "x": 100,
    "y": 200,
    "angle": 0,
    "scale": 6,
    "reset": false,
    "stanceIds": [0, 1, 0, 1, 0, 1],
    "phases": [0.54, 1.04, 0.54, 1.04, 0.54, 1.04],
    "toes": [
      [1.5, 0.8, 0.013],
      [0.0, 1.0, 0.013],
      [-1.5, 0.8, 0.013],
      [1.5, -0.8, 0.013],
      [0.0, -1.0, 0.013],
      [-1.5, -0.8, 0.013]
    ]
  }
]
```

Optional per-leg gait continuity fields (either or both may be supplied):
- `stanceIds`: length-6 array of per-leg stance identifiers (`integer`, non-empty `string`, or `null` when not in stance). A leg transition is measured only when both frames supply matching non-null `stanceIds[leg]`.
- `phases`: length-6 array of unwrapped continuous per-leg phases (`distance + 0.04 + (j % 2) * 0.5` without `% 1`). A leg transition is measured only when both frames share the same cycle `k = Math.floor(phase)` with `currPhase >= prevPhase - phaseTol` and both `phase - k <= stanceDuty + phaseTol`.

Validation rejects non-array inputs, non-object entries, non-integer/non-finite `tick`, non-finite `x`/`y`/`angle`/`scale`, `scale <= 0`, non-boolean `reset` (when provided), `toes` not of length 6, any toe not a 3-element array of finite numbers, `stanceIds` (when provided) not of length 6 or containing values other than finite integers / non-empty strings / `null`, and `phases` (when provided) not of length 6 or containing non-finite numbers.

## Tolerances & Break Rules

Default tolerances (`DEFAULT_OPTIONS`):

- `groundZ = 0.013`, `zTol = 1e-4`: a toe is planted iff `Math.abs(z - groundZ) <= zTol` (tolerates `Float32` pose texture roundoff `~2.7e-10` while breaking lifted feet `z > 0.013 + zTol` and anomalous sub-ground feet `z < 0.013 - zTol`).
- `angleTol = 1e-4` rad: shortest angular difference `dAngle` wrapped to `[-pi, pi]` classifies non-paused transitions into **turns** (`|dAngle| > angleTol`) or **straight steps** (`|dAngle| <= angleTol`).
- `pausePosTol = 1e-6` world px, `pauseAngleTol = 1e-6` rad: stationary transitions (`hypot(dx, dy) <= pausePosTol && |dAngle| <= pauseAngleTol`) break so standing still does not dilute slip metrics with zeros.
- `scaleTol = 1e-6`: transitions where `|curr.scale - prev.scale| > scaleTol * max(1, prev.scale, curr.scale)` break.
- `stanceDuty = 0.58`, `phaseTol = 1e-6`: stance fraction per unit cycle `[k, k + stanceDuty]` matching `swarm.js`.

Frame-to-frame comparisons also break on:
- explicit `reset: true` on the current frame (`breaks.reset`)
- time reversals or duplicate ticks `curr.tick <= prev.tick` (`breaks.timeReversal`)
- frame gaps `curr.tick - prev.tick !== 1` (`breaks.frameGap`)
- mismatched gait metadata across a transition where one frame supplies `stanceIds`/`phases` and the adjacent frame lacks a matching field (`breaks.missingGaitMetadata`)
- lifted/non-ground feet in either frame (`breaks.liftedFoot`, per leg)
- transitions where both toes are on the ground yet `stanceIds` differ/are `null` or continuous `phases` cross a swing, enter `(k + stanceDuty, k + 1)`, or wrap/reverse (`breaks.swingTransition`, per leg)

## Output Metrics

Returns `{ unit: "world_px", frames, overall, straight, turns, breaks }`.
Each summary group reports `{ count, p50, p95, worst }` where `worst` is `{ drift, tick, prevTick, leg }`, and `p50`/`p95` use linear interpolation over sorted drifts (`idx = p * (n - 1)`).
Empty groups (`count === 0`) return `p50: null, p95: null, worst: null`—never `0`.

## CLI & Module Entry Points

```sh
node tools/gait_check/cli.cjs tools/gait_check/fixture.json
node tools/gait_check/cli.cjs tools/gait_check/fixture_swing_cross.json
node tools/gait_check/cli.cjs --stdin < tools/gait_check/fixture.json
cat tools/gait_check/fixture.json | node tools/gait_check/cli.cjs -
node tools/gait_check/measure.cjs tools/gait_check/fixture.json
```

Programmatic CommonJS import:

```js
const { measure } = require('./tools/gait_check/measure.cjs');
```

## Limitations

- **When `stanceIds` and `phases` are both omitted:** `measure()` falls back to checking ground contact (`|z - groundZ| <= zTol`) on each adjacent frame. That fallback **cannot detect a whole swing that starts and lands between two consecutive frames**: in `swarm.js`, a phase advance such as `0.54 -> 1.02` crosses swing `(0.58, 1.0)` and plants on the next cycle (`1.02`) with `z = 0.013` at both frames, registering `~11.1` world px of false slip (`tools/gait_check/fixture_swing_cross.json` reproduces this exact transition).
- **Flat lift near liftoff/touchdown:** because `lift = (4 * u * (1 - u)) ** 3` is flat near `u = 0` and `u = 1`, phases just inside swing (`~0.58–0.589` or `~0.991–1.0`) remain within `zTol = 1e-4` of `0.013` and also require `stanceIds` or continuous `phases` to reject.
- **Wrapped phases are insufficient:** passing wrapped `[0, 1)` phases instead of unwrapped continuous phases cannot distinguish whole-cycle jumps (e.g. `0.2 -> 1.2` wrapping to `0.2 -> 0.2`) and can only reject backward wraps (`currPhase < prevPhase - phaseTol`).
- Synthetic tests prove the metric only. No claim about renderer quality.
