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
- `prototypes/motion/preview.html` — Static offline HTML preview harness (zero external URLs/frameworks) demonstrating normal vs. reduced motion side-by-side.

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

### 1. Grass Client (`crates/grass/` at `c2d400f`)

| File | Symbol / Hook | Current Behavior | Reduced-Motion Integration |
|---|---|---|---|
| `crates/grass/build.py` | `for module in [...]` | Bundles `objects`, `light`, `trails`, `ants`, `sound`, `client`. | Prepend `../prototypes/motion/motion.js` (or copy/include `motion` token before `objects`). |
| `crates/grass/game.html` | `<style>` transitions (`button`, `button:active:enabled`, `.track i`) | `button` transitions `0.13s`, `button:active` translates `1px`, `.track i` transitions `width 0.15s`. | Add `@media (prefers-reduced-motion: reduce)` and `[data-reduced-motion='true']` rules disabling transitions/active translation while keeping `#toast.warn` steady and high contrast. |
| `crates/grass/client.js` | `frame(now)` zoom interpolation | `if (view !== zoom) { zoom += clamp(view - zoom, -6 * dt, 6 * dt); dirty = true; }` | Replace with `const nextZoom = motion.stepCameraValue(zoom, view, dt, { rate: 6, mode: 'linear' }); if (nextZoom !== zoom) { zoom = nextZoom; dirty = true; }` so reduced motion snaps `zoom = view` in one frame. Leave `tick()`, `nextAction()`, and `wasm.step(x, y, action)` untouched. |
| `crates/grass/client.js` | `render()` draw loop | Calls `draw(g, s, s[0], zoom, selected)`. | Pass `motion` (or `motion.isReduced()`) into `drawRoutes`, `drawAnts`, `drawLight` (or read global `motion` instance). |
| `crates/grass/ants.js` | `drawAnts(ctx, s, t, z)` -> `focus()` | Cardinal ticks pulse via `ctx.lineTo(r + 5 + 0.55 * Math.cos(t * 4), 0)`. | Delegate `focus()` body to `motion.drawScoutFocus(ctx, t, { radius: 22.5 })` (or gate with `motion.scoutFocusSpec(t, { radius: 22.5 })`). Keep worker poses (`pose.phase`, `pose.amp`) and `food(protein)` load rendering untouched. |
| `crates/grass/trails.js` | `grassMarkers.routes(c, s, t, z, selected)` | 1) Route `lineDashOffset = busy ? ((t * 27) % 18) * k : 0` + traveling `glow` (`motion = (t * 0.33 + i * 0.17) % 1`);<br>2) Selected site halo `c.rotate(t * 0.32)`;<br>3) Scout flag ripple `wave = (t * 1.25) % 1` and `Math.sin(t * 6)`. | 1) Use `const rSpec = motion.routeDisplaySpec(t, busy, { k })` for `c.lineDashOffset = rSpec.dashOffset`, gate `glow` on `rSpec.showGlowSweep`, and draw steady directional chevrons when `rSpec.chevronsVisible`;<br>2) Replace `if (picked)` block with `motion.drawSiteHalo(c, x, y, r, tint, t, k)`;<br>3) Replace `if (s[18] >= 0 && s[19] >= 0)` flag block with `motion.drawWaypointFlag(c, s[18], s[19], t, k, { flagColor: cream })`. |
| `crates/grass/light.js` | `drawLight(ctx, s, t, z = 1)` | Uses `t` for grass shadow `breeze`, drifting `glow` pools, and 24 drifting `pollen` motes. | Compute `const lt = motion.ambientLightTime(t);` and use `lt` for `breeze`, `glow`, and `pollen`, while keeping `u` / `dusk` bound to simulation time `s[0] / s[1]`. |

### 2. Backyard Client (`prototypes/yard/` at `13937fc`)

| File | Symbol / Hook | Current Behavior | Reduced-Motion Integration |
|---|---|---|---|
| `prototypes/yard/build.py` | `scripts = [...]` | Bundles `terrain`, `objects`, `trails`, `ants`, `mist`, `minimap`, `planter`, `sound`, `client`. | Include `motion` at the front of `scripts` (loaded from `../motion/motion.js`). |
| `prototypes/yard/game.html` | `<style>` & `#toast` / `#alert` | No `@media (prefers-reduced-motion: reduce)` guard yet. | Add `@media (prefers-reduced-motion: reduce)` / `[data-reduced-motion='true']` rule suppressing CSS transitions/animations while keeping `#toast` and `#alert` high-contrast and legible. |
| `prototypes/yard/client.js` | `viewport(x, y, z)`, `center(x, y, z)`, `pan(x, y)`, `zoom(dir, u, v)`, `followScout()`, `frame(now)` | Currently snaps `cam` directly inside `viewport()`. | Route any camera target tracking or smooth pan/zoom interpolation through `motion.stepCamera(cam, targetCam, dt, { rate: 8 })` inside `frame(now)` before `viewport(next.x, next.y, next.z)`, guaranteeing instant snap under `reduced === true`. Leave `tick()`, `next()`, and `wasm.step(x, y, a)` untouched. |
| `prototypes/yard/ants.js` | `drawAnts(ctx, s, t, cam)` -> `focus()` | Scales by `focusScale = Math.max(1, 0.78 / screenSize)` and pulses cardinal ticks via `0.55 * Math.cos(t * 4)`. | Call `motion.drawScoutFocus(ctx, t, { radius: 24, scale: focusScale })` (or apply `motion.scoutFocusSpec(t, { radius: 24 })`). Keep worker movement and `food(kind)` load rendering untouched. |
| `prototypes/yard/trails.js` | `yardMarkers.routes(c, s, t, cam)` | Route `lineDashOffset = busy ? ((t * 27) % 18) * k : 0` + moving `glow` (`middle = end - ((t * 135) % (end - 40))`). | Read `const rSpec = motion.routeDisplaySpec(t, busy, { k })`; set `c.lineDashOffset = rSpec.dashOffset`, gate `glow` on `rSpec.showGlowSweep`, and render static chevrons when `rSpec.chevronsVisible`. |
| `prototypes/yard/trails.js` | `yardMarkers.flag(c, x, y, t, k)` | Expanding/fading `wave = (t * 1.25) % 1` ring + oscillating flag tip `-24 + Math.sin(t * 6)`. | Delegate to `motion.drawWaypointFlag(c, x, y, t, k, { flagColor: mint })`. |
| `prototypes/yard/trails.js` | `yardMarkers.halo(c, x, y, kind, t, k)` | Rotates 4 arcs via `c.rotate(t * 0.32)`. | Delegate to `motion.drawSiteHalo(c, x, y, r, tints[kind], t, k)`. |
| `prototypes/yard/planter.js` | `planterLayer.paint(c, s, t, cam)` | Caravan route line `c.lineDashOffset = -((t * 18) % 13) / cam.z`. | Use `motion.routeDisplaySpec(t, true, { k: 1 / cam.z, dashPeriod: 13, speed: -18 }).dashOffset` so caravan route remains visible with steady dashes when reduced. |
| `prototypes/yard/planter.js` | `planterLayer.labels(c, s, t, cam)` | Moving expedition/rival ring arcs rotate via `a = (i * tau) / 4 + (pot ? 0 : stale ? 0 : t * 0.52)`. | Use `motion.alertCueSpec(kind, t, { stale })` (or `motion.drawAlertMarker`) so active rival/expedition markers stop rotating and display a steady high-contrast diamond `!` / `◆` badge under reduced motion. |
| `prototypes/yard/crew_ui.js` | `CrewUI.flash(i)` | Temporarily toggles `.crew-pulse` class for 950ms when an automatic crew order runs. | Keep steady border/badge on `.crew-active` / `.crew-risk` and skip transient pulse timeout when `motion.isReduced()`. |
| `prototypes/yard/minimap.js` | `drawMini(ctx, s, cam)` | All minimap symbols (`nest`, food marks, `cam` viewport rect) are already static. | No animation suppression needed; already reduced-motion safe. |
