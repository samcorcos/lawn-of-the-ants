# Tactical Plum Food Fragments (Issue #89)

Original overhead, alpha-cut plum fragments produced for [Issue #89](https://github.com/samcorcos/lawn-of-the-ants/issues/89) (art handoff for #47 and #81), sized to fit `prototypes/yard/objects.js` (`594 × 594` transparent canvas stamped at `264 × 264` world units, i.e., `2.25 px / world unit`) so the two plum sources near Center separate by silhouette as well as hue/luminance at tactical zoom.

## File manifest

| File | Description | Canvas | Format | Opaque span (`px` / `world`) | Transparent padding (min) | SHA-256 |
|---|---|---:|---|---|---:|---|
| [plum-crescent-skin.png](plum-crescent-skin.png) | Torn crescent of dark-violet plum skin with dusty bloom and ragged rose-amber inner fibers | 594 × 594 | 8-bit RGBA PNG | 302 × 300 px (`134.2 × 133.3` world) | 146 px (`64.9` world) | `4b246daf4b2de6b440dc36261971831822c85de4ed546f508e44857f2903d70f` |
| [plum-bruised-wedge.png](plum-bruised-wedge.png) | Bruised wedge of yellow-gold plum pulp with torn radial fibers and narrow red-amber back skin | 594 × 594 | 8-bit RGBA PNG | 230 × 302 px (`102.2 × 134.2` world) | 146 px (`64.9` world) | `a70d2360ef42bd4ae2e3c0bbe48885f27df5ed8c03e78317dfa4a0f4fc01860f` |
| [check.py](check.py) | Reproducible dependency-free Python 3 sprite QA check | — | Python 3 | — | — | — |

## Alpha bounds & origin centering

Measured at `2.25 px / world unit` (`594 px / 264 world units`, origin at pixel `(296.5, 296.5)`):

- **`plum-crescent-skin.png`:**
  - `alpha >= 1` bbox: `(146, 147)–(447, 446)` (`302 × 300 px` = `134.2 × 133.3` world units)
  - Padding `(left, top, right, bottom)`: `(146, 147, 146, 147)` px (`>= 64.9` world units on every side)
  - Bounding-box center offset from origin: `(+0.0, +0.0) px`; opaque mass centroid offset: `(-39.3, +36.3) px`
  - Zero-alpha pixels carrying non-zero RGB: `0`; connected components (`alpha >= 16`): `1`
- **`plum-bruised-wedge.png`:**
  - `alpha >= 1` bbox: `(182, 146)–(411, 447)` (`230 × 302 px` = `102.2 × 134.2` world units)
  - Padding `(left, top, right, bottom)`: `(182, 146, 182, 146)` px (`>= 64.9` world units on every side)
  - Bounding-box center offset from origin: `(+0.0, +0.0) px`; opaque mass centroid offset: `(+19.9, +0.3) px`
  - Zero-alpha pixels carrying non-zero RGB: `0`; connected components (`alpha >= 16`): `1`

## Light, dark, and reduced silhouette check

Run from the repository root with standard Python 3 (zero external packages):

```sh
python3 assets/food/plum/check.py
```

Observed results:

- **Light (`#ffffff`) and dark (`#121613`) edge compositing:** Across `1611` semi-transparent edge pixels on `plum-crescent-skin.png` and `1118` on `plum-bruised-wedge.png`, both `dark_halo_overshoot` (over `#121613` vs. `5×5` interior opaque neighbors) and `light_fringe_undershoot` (over `#ffffff`) measured `0.00`.
- **Tan soil (`#b89b6e`) & pair color contrast:**
  - `plum-crescent-skin.png`: mean opaque RGB `(97, 72, 74)`, luminance `77.4`, RGB distance to `#b89b6e` = `125.4`
  - `plum-bruised-wedge.png`: mean opaque RGB `(204, 144, 53)`, luminance `150.2`, RGB distance to `#b89b6e` = `60.8`
  - Pair separation: `delta_lum = 72.7`, `rgb_dist = 130.0`
- **Reduced-scale silhouette separation** (`alpha` box-averaged down to `198×198` `far` atlas scale, `64×64`, and `32×32` at `>= 0.35` coverage):
  - `198×198`: `IoU = 0.237`, `xor/union = 0.763`, bbox fill `0.412` (crescent) vs. `0.596` (wedge), isoperimetric `0.239` vs. `0.459`
  - `64×64`: `IoU = 0.245`, `xor/union = 0.755`, bbox fill `0.428` vs. `0.598`, isoperimetric `0.273` vs. `0.462`
  - `32×32`: `IoU = 0.255`, `xor/union = 0.745`, bbox fill `0.449` vs. `0.630`, isoperimetric `0.295` vs. `0.485`

## Source provenance and reuse terms

- **Author:** `gemini` family (Issue #89).
- **Exact tool used:** Built-in `image-generator` subagent powered by Google **Nano Banana 3** (two overhead `1024 × 1024` native RGBA PNG candidates: one torn violet-skin crescent, one bruised yellow-pulp wedge), followed by a dependency-free Python 3 script for single-component cleanup (`alpha >= 16` + 2-px AA border), semi-transparent fringe de-haloing against interior foreground colors, and premultiplied 3×3 supersampled centering/resampling to `594 × 594` RGBA PNGs. No external assets, third-party media, paid API batching, subscription changes, or external uploads were used.
- **Exclusions verified:** No graphic symbols, ants, soil backdrop, text, premade cast shadows, or detached droplets.
- **Reuse terms:** Original project creative assets reserved under [LICENSE-ART](../../../LICENSE-ART) (Copyright 2026 Sam Corcos; all rights reserved). Cleared for repository display and personal noncommercial building, testing, and development of `samcorcos/lawn-of-the-ants`.

## Scope & limitations

- No game, renderer, or `prototypes/` files were modified.
- Synthetic `check.py` metrics verify dimensions, alpha bounds, zero border clipping, edge compositing on light/dark backgrounds, and reduced-scale silhouette separation only; they make no claims about live tactical readability, ant occlusion, or human player recognition. Integration and live seeded comparison at map, normal, and close zoom remain with `handoff:chatgpt`.
