# Find the same scout again

The question is whether a player can inspect a competing route during a delivery and return to the same worker without paying a simulation penalty. The check uses the [planter mission](README.md) in offline Chromium at 1440×900 and 1920×1080 with device scale 1. The simulation runs under a controlled browser clock. Mouse and keyboard events enter through the normal controls.

## Reproduce

From this directory with Playwright and its Chromium installed, run the following commands.

```sh
python3 build.py
node follow_check.cjs
```

Pass a local standalone planter HTML path to compare a different build. Set `SHOTS` to an existing local directory for screenshots. The script exits with a failure on a camera mismatch, missed control, obscured scout, clipped marker, altered state or unsuccessful expedition.

## What the test requires

- Race through the north planter on Yard 8 twice. Keep the first camera on the full yard. Follow the second scout between seconds 18 and 41. During a loaded caterpillar return with the expedition still marching, descend from 200% to the whole yard and back through all five scales. Allow 0.6 game seconds between zoom steps.
- Use **G** to inspect the caravan, **H** to inspect home, then click the far side of the field map. Each inspection must release the lock. The last must put the scout offscreen. After each diversion, **F** must reacquire the same loaded scout by the next render without advancing game time.
- Match all 6,848 public simulation values at each of 179 checkpoints within each resolution. Compare every 0.2 seconds during follow, every second elsewhere and at the finish. Demand a win with supplies delivered through the daughter. Camera and presentation are outside the simulation snapshot.
- In a separate run, drive the scout around the perimeter with WASD at 200%. Check 147 half-second samples and 40 zoom steps across the map edges. Require the whole selection ring and ticks to clear canvas edges and visible interface rectangles, including pointer-transparent messages. The marker radius is 31 units at the rendered scale, with one pixel of tolerance at the canvas. During the delivery, also check that a food label does not claim the scout’s center.

## Results

Both resolutions produced the same result counts.

| Measure per resolution | Original camera | Camera with edge allowance |
| --- | ---: | ---: |
| Clipped perimeter samples | 180 / 187 | 0 / 187 |
| HUD regions covering the tracked scout | 3 | 0 |
| Loaded zoom levels | 5 / 5 | 5 / 5 |
| Immediate reacquisitions | 3 / 3 | 3 / 3 |
| State comparisons matching fixed view | 179 / 179 | 179 / 179 |

Before the fix, the location badge hid the scout at world position (8, 8). The camera controls covered it near the northeast corner and status messages covered the southern edge. The minimap remained outside the scene. Allowing the camera to extend past the map kept the ring visible. At a corner the ant can still straddle the seam between soil and the dark margin. A future art pass should make that boundary read as terrain without implying the margin is navigable.

All four races founded at 30.43 seconds, delivered 88 food through the daughter and won at 86.27 seconds. The return carried food through all scales. These are scripted 2D checks. They leave live 3D motion, frame cost, other maps and uncoached recognition by five unfamiliar players open.
