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
3. **Ground contact (`z = 0.013`, line 512):**
   - Toe `z` is `0.013 + 0.166 * lift` where `lift = (4 * u * (1 - u)) ** 3` and `u = Math.max(0, (p - 0.58) / 0.42)`.
   - Planted stance feet have `z === 0.013`; swing feet have `z > 0.013`.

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

Validation rejects non-array inputs, non-object entries, non-integer/non-finite `tick`, non-finite `x`/`y`/`angle`/`scale`, `scale <= 0`, non-boolean `reset` (when provided), `toes` not of length 6, or any toe not a 3-element array of finite numbers.

## Tolerances & Break Rules

Default tolerances (`DEFAULT_OPTIONS`):

- `groundZ = 0.013`, `zTol = 1e-4`: a toe is planted iff `Math.abs(z - groundZ) <= zTol` (tolerates `Float32` pose texture roundoff `~2.7e-10` while breaking lifted feet `z > 0.013 + zTol` and anomalous sub-ground feet `z < 0.013 - zTol`).
- `angleTol = 1e-4` rad: shortest angular difference `dAngle` wrapped to `[-pi, pi]` classifies non-paused transitions into **turns** (`|dAngle| > angleTol`) or **straight steps** (`|dAngle| <= angleTol`).
- `pausePosTol = 1e-6` world px, `pauseAngleTol = 1e-6` rad: stationary transitions (`hypot(dx, dy) <= pausePosTol && |dAngle| <= pauseAngleTol`) break so standing still does not dilute slip metrics with zeros.
- `scaleTol = 1e-6`: transitions where `|curr.scale - prev.scale| > scaleTol * max(1, prev.scale, curr.scale)` break.

Frame-to-frame comparisons also break on:
- explicit `reset: true` on the current frame (`breaks.reset`)
- time reversals or duplicate ticks `curr.tick <= prev.tick` (`breaks.timeReversal`)
- frame gaps `curr.tick - prev.tick !== 1` (`breaks.frameGap`)
- lifted/non-ground feet in either frame (`breaks.liftedFoot`, per leg)

## Output Metrics

Returns `{ unit: "world_px", frames, overall, straight, turns, breaks }`.
Each summary group reports `{ count, p50, p95, worst }` where `worst` is `{ drift, tick, prevTick, leg }`, and `p50`/`p95` use linear interpolation over sorted drifts (`idx = p * (n - 1)`).
Empty groups (`count === 0`) return `p50: null, p95: null, worst: null`—never `0`.

## CLI Usage

```sh
node tools/gait_check/cli.cjs tools/gait_check/fixture.json
node tools/gait_check/cli.cjs --stdin < tools/gait_check/fixture.json
cat tools/gait_check/fixture.json | node tools/gait_check/cli.cjs -
```

## Limitations

Synthetic tests prove the metric only. No claim about renderer quality.
