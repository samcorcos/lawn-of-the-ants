# Reduced-Motion Helper & Map Integration Guide

Zero-dependency plain JavaScript helper (`motion.js`) implementing `prefers-reduced-motion: reduce` support for both the Grass (`crates/grass`) and Backyard (`prototypes/yard`) clients without adding a framework or a second settings screen.

## Design Guarantees

Under `prefers-reduced-motion: reduce`:
1. **Camera snaps directly to target state** (`x`, `y`, `z`/`zoom`, `pitch`/`yaw`/`tilt`) instead of interpolating across frames (`stepCameraValue` / `stepCamera`).
2. **Selection cues use stable high-contrast shapes** instead of pulsing/rotating rings or waving flags:
   - Scout focus: steady double-ring with fixed cardinal ticks (`scoutFocusSpec` / `drawScoutFocus`, zero `cos(t * 4)` pulse).
   - Selected food halo: steady double-ring with fixed 45° corner brackets (`siteHaloSpec` / `drawSiteHalo`, zero `t * 0.32` rotation).
   - Waypoint order flag: steady concentric target ring + still pennant (`waypointFlagSpec` / `drawWaypointFlag`, zero ripple fade or `sin(t * 6)` wave).
3. **Alert & warning cues use steady unmistakable shapes/badges**:
   - Rival caravan / contested alert markers replace rotating arcs (`t * 0.52`) with fixed brackets and a high-contrast `!` diamond badge (`alertCueSpec` / `drawAlertMarker`, zero shake/flash/pulse).
4. **Worker movement, routes, carrying status, and warnings stay legible**:
   - Authoritative worker positions, gait, and carried food droplets/chunks (`load > 0`) are never suppressed or altered.
   - Active routes replace marching dash offsets and traveling glow sweeps with steady route lines and optional static directional chevrons (`routeDisplaySpec`).
5. **Identical simulated orders**:
   - Motion preference is purely presentational (`motion.js` never touches `wasm.step` inputs, order queues, or simulation ticks).

## Files

- `prototypes/motion/motion.js` — UMD/global plain JS module exposing `LawnMotion` (`createMotionPreference`, camera stepping, pure cue specs, and Canvas 2D draw helpers).
- `prototypes/motion/motion.test.cjs` — Offline `node --test` verification suite.
- `prototypes/motion/preview.html` — Static offline HTML preview harness (zero external URLs/frameworks) with live `prefers-reduced-motion` emulation, pointer-derived world orders, instant pan, and zoom/focus camera stepping.

## Running Tests

```sh
node --test prototypes/motion/*.test.cjs
```

---

## Exact Integration Call Sites

Both clients compile inline `<script>` bundles via `build.py` without a bundler. Load `motion.js` before `trails.js`, `ants.js`, `light.js`, and `client.js` (e.g., via `/*motion*/` or adding `"motion"` to the `scripts` list in `build.py`), then instantiate one shared tracker in client initialization:

```js
const motion = LawnMotion.createMotionPreference(window);
motion.syncDocument(document);
motion.subscribe(() => {
  motion.syncDocument(document);
  dirty = true;
});
```

### 1. Grass Client (`crates/grass/`)

| File | Symbol / Hook | Current Behavior | Reduced-Motion Integration |
|---|---|---|---|
| `crates/grass/build.py` | `for module in [...]` & `--tactical` branch | Bundles `objects` (or `tactical/swarm.js` + `tactical/view.js`), `light`, `trails`, `ants`, `sound`, `client`. | Load `(root.parent.parent / "prototypes" / "motion" / "motion.js").read_text()` (`../../prototypes/motion/motion.js`) via a `/*motion*/` token or prepend before `/*objects*/` in **both** normal and `--tactical` builds. |
| `crates/grass/game.html` | `<style>` transitions (`button`, `button:active:enabled`, `.track i`) | `button` transitions `0.13s`, `button:active` translates `1px`, `.track i` transitions `width 0.15s`. | Add `@media (prefers-reduced-motion: reduce)` and `[data-reduced-motion='true']` rules disabling transitions/active translation while keeping `#toast.warn` steady and high contrast. |
| `crates/grass/client.js` | `frame(now)` zoom interpolation | `if (view !== zoom) { zoom += clamp(view - zoom, -6 * dt, 6 * dt); dirty = true; }` | Replace with `const nextZoom = motion.stepCameraValue(zoom, view, dt, { rate: 6, mode: 'linear' }); if (nextZoom !== zoom) { zoom = nextZoom; dirty = true; }` so reduced motion snaps `zoom = view` in one frame. Leave `tick()`, `nextAction()`, `scout()`, and `wasm.step(x, y, action)` untouched. |
| `crates/grass/client.js` | `render()` draw loop | Calls `drawRoutes`, `drawObjects`, `drawAnts`, `drawLight`, `drawLabels` (or `tactical.draw(g, s, left, top, zoom, selected)`). | Pass `motion` (or `motion.isReduced()`) or read the shared `motion` tracker inside `drawRoutes`, `drawAnts`, `drawLight`, and `tacticalView`. |
| `crates/grass/tactical/view.js` | `tacticalView(board, redraw)` (`#marks` / `setMarks`) | `#marks` toggles `marked` (`drawRoutes`, scout ring, `drawLabels`, `labelHit`, `.overlay, #toast, #zoom`). | Keep all reduced-motion scout/route cues gated behind `if (marked)` and preserve `#marks`, `setMarks`, `tactical.hit(x, y, z)`, and HUD `.overlay` / `#toast` / `#zoom` visibility reservations. |
| `crates/grass/ants.js` | `drawAnts(ctx, s, t, z)` -> `focus()` | Cardinal ticks pulse via `ctx.lineTo(r + 5 + 0.55 * Math.cos(t * 4), 0)`. | Delegate `focus()` body to `motion.drawScoutFocus(ctx, t, { radius: 22.5 })` (or gate with `motion.scoutFocusSpec(t, { radius: 22.5 })`). Keep worker poses (`pose.phase`, `pose.amp`) and `food(protein)` load rendering untouched. |
| `crates/grass/trails.js` | `grassMarkers.routes(c, s, t, z, selected)` | 1) Route `lineDashOffset = busy ? ((t * 27) % 18) * k : 0` + traveling `glow` (`motion = (t * 0.33 + i * 0.17) % 1`);<br>2) Selected site halo `c.rotate(t * 0.32)`;<br>3) Scout flag ripple `wave = (t * 1.25) % 1` and `Math.sin(t * 6)`. | 1) Use `const rSpec = motion.routeDisplaySpec(t, busy, { k })` for `c.lineDashOffset = rSpec.dashOffset`, gate `glow` on `rSpec.showGlowSweep`, and draw steady directional chevrons when `rSpec.chevronsVisible`;<br>2) Replace `if (picked)` block with `motion.drawSiteHalo(c, x, y, r, tint, t, k)`;<br>3) Replace `if (s[18] >= 0 && s[19] >= 0)` flag block with `motion.drawWaypointFlag(c, s[18], s[19], t, k, { flagColor: cream })`. Preserve `hits` bounds recorded by `grassMarkers.labels`. |
| `crates/grass/light.js` | `drawLight(ctx, s, t, z = 1)` | Uses `t` for grass shadow `breeze`, drifting `glow` pools, and 24 drifting `pollen` motes. | Compute `const lt = motion.ambientLightTime(t);` and use `lt` for `breeze`, `glow`, and `pollen`, while keeping `u` / `dusk` bound to simulation time `s[0] / s[1]`. |

### 2. Backyard Client (`prototypes/yard/`)

| File | Symbol / Hook | Current Behavior | Reduced-Motion Integration |
|---|---|---|---|
| `prototypes/yard/build.py` | `scripts = [...]` | Bundles `terrain`, `objects`, `trails`, `ants`, `mist`, `minimap`, `planter`, `sound`, `client`. | Load `(root.parent / "motion" / "motion.js").read_text()` (`../motion/motion.js`) before `scripts`. |
| `prototypes/yard/game.html` | `<style>` & `#toast` / `#alert` | No `@media (prefers-reduced-motion: reduce)` guard yet. | Add `@media (prefers-reduced-motion: reduce)` / `[data-reduced-motion='true']` rule suppressing CSS transitions/animations while keeping `#toast` and `#alert` high-contrast and legible. |
| `prototypes/yard/client.js` | `viewport(x, y, z)`, `center(x, y, z)`, `pan(x, y)`, `zoom(dir, u, v)`, `followWorker(z)`, `frame(now)` | Snaps `cam` directly inside `viewport()`. | **Keep yard panning instant:** `pan(x, y)` (canvas drag-pan, arrow keys, minimap `look(e)`, site/alert pan), `viewport()`, and direct `center()` must remain immediate so panning never lags or shifts click targets under the pointer. If optional non-panning zoom/focus transitions are smoothed, unpack the `{ camera, changed }` return object: `const step = motion.stepCamera(cam, targetCam, dt, { rate: 8 }); if (step.changed) viewport(step.camera.x, step.camera.y, step.camera.z);` (which snaps in one step when `reduced === true`). Leave `tick()`, `next()`, `steer()`, `action()`, and `wasm.step(...)` untouched. |
| `prototypes/yard/ants.js` | `drawAnts(ctx, s, t, cam)` -> `focus()` | Scales by `focusScale = Math.max(1, 0.78 / screenSize)` and pulses cardinal ticks via `0.55 * Math.cos(t * 4)`. | Call `motion.drawScoutFocus(ctx, t, { radius: 24, scale: focusScale })` (or apply `motion.scoutFocusSpec(t, { radius: 24 })`). Keep worker movement and `food(kind)` load rendering untouched. |
| `prototypes/yard/trails.js` | `yardMarkers.routes(c, s, t, cam)`, `flag`, `halo`, `occupied` | 1) Route `lineDashOffset` + moving `glow`;<br>2) `flag` ripple + wave;<br>3) `halo` rotates `t * 0.32`;<br>4) `occupied(x, y, hw, hh)` reserves food label `hits` and HUD `overlays` (`#area`, `#controls`, `#toast`). | 1) Use `motion.routeDisplaySpec(t, busy, { k })`;<br>2) Delegate `flag` to `motion.drawWaypointFlag(c, x, y, t, k, { flagColor: mint })`;<br>3) Delegate `halo` to `motion.drawSiteHalo(c, x, y, [59, 65, 54, 62][kind], tints[kind], t, k)`;<br>4) Keep `yardMarkers.occupied(x, y, hw, hh)` and food-pill placement clear of HUD `overlays`, `hits`, and planters unchanged. |
| `prototypes/yard/planter.js` | `planterLayer.paint(c, s, t, cam)` | Caravan route line `c.lineDashOffset = -((t * 18) % 13) / cam.z`. | Use `motion.routeDisplaySpec(t, true, { k: 1 / cam.z, dashPeriod: 13, speed: -18 }).dashOffset` so caravan route remains visible with steady dashes when reduced. |
| `prototypes/yard/planter.js` | `planterLayer.labels(c, s, t, cam)` | Moving expedition/rival ring arcs rotate via `a = (i * tau) / 4 + (pot ? 0 : stale ? 0 : t * 0.52)`, skipping any arc overlapping `yardMarkers.occupied(...)`, then packing annotation `boxes` around `yardMarkers.occupied` and prior `boxes`. | Use `const spec = motion.alertCueSpec(kind, t, { stale })` for `spec.rotation` inside the existing `yardMarkers.occupied(...)` arc check rather than bypassing occlusion checks, and check `yardMarkers.occupied` + `boxes` before placing any steady `!` / `◆` badge. |
| `prototypes/yard/crew_ui.js` | `CrewUI.flash(i)` | Temporarily toggles `.crew-pulse` class for 950ms when an automatic crew order runs. | Keep steady border/badge on `.crew-active` / `.crew-risk` and skip transient pulse timeout when `motion.isReduced()`. |
| `prototypes/yard/minimap.js` | `drawMini(ctx, s, cam)` | All minimap symbols (`nest`, food marks, `cam` viewport rect) are already static. | No animation suppression needed; already reduced-motion safe. |
