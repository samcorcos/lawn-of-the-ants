# Overhead Curled Larva Cutout (Issue #93)

Original overhead, alpha-cut caterpillar sprite produced for [Issue #93](https://github.com/samcorcos/lawn-of-the-ants/issues/93) (art handoff for #47 and #81), sized to fit `prototypes/yard/objects.js` (`594 × 594` transparent canvas stamped at `264 × 264` world units, i.e., `2.25 px / world unit`) with a footprint under `100` world units, zero cast shadow, and an open transparent southern approach so workers moving between `Larva 10` and the North shelter stay legible.

## File manifest

| File | Description | Canvas | Format | Opaque span (`px` / `world`) | Transparent padding (min) | SHA-256 |
|---|---|---:|---|---|---:|---|
| [larva-curled.png](larva-curled.png) | Curled dull leaf-green caterpillar with matte brown head capsule, thoracic legs, abdominal prolegs, natural segment variation, upper-left sun highlights, and downward-open arc | 594 × 594 | 8-bit RGBA PNG | 214 × 204 px (`95.11 × 90.67` world) | 190 px (`84.4` world) | `78f16892d4e54c77ee3adca51c4803075303edaeff9ca202d8f63984755e328a` |
| [check.py](check.py) | Reproducible dependency-free Python 3 sprite QA check | — | Python 3 | — | — | — |

## Alpha bounds, open approach & origin centering

Measured at `2.25 px / world unit` (`594 px / 264 world units`, origin at pixel `(296.5, 296.5)`):

- `alpha >= 1` bbox: `(190, 195)–(403, 398)` (`214 × 204 px` = `95.11 × 90.67` world units, down from the `~116+` world-unit procedural `caterpillar()` body plus heavy cast shadow in `e27bae8:prototypes/yard/objects.js:382-409`).
- Transparent padding `(left, top, right, bottom)`: `(190, 195, 190, 195)` px (`>= 84.4` world units on every side).
- Bounding-box center offset from origin: `(+0.0, +0.0) px`; opaque mass centroid offset: `(+0.3, -9.2) px` (arch body sits slightly above origin while the bottom bay stays clear).
- Zero-alpha pixels carrying non-zero RGB: `0`; connected components (`alpha >= 16`): `1`.
- **Transparent southern approach:**
  - Central south corridor (`x = 274..320`, `y = 297..594`, from tile center to bottom edge): `100.0%` transparent (`south_corridor_clear = 1.000`).
  - Central arch fill (`top = 0.684`, `bottom = 0.000`): confirms the curled arc opens cleanly downward toward the south approach.

## Light, dark & reduced-silhouette check

Run from the repository root with standard Python 3 (zero external packages):

```sh
python3 assets/food/larva/check.py
```

Observed results:

- **Light (`#ffffff`, RGB `255,255,255`) and dark (`#121613`, RGB `18,22,19`) edge compositing:** Across `1743` semi-transparent edge pixels, both `dark_halo_overshoot` (over `#121613` vs. `5×5` interior opaque neighbors) and `light_fringe_undershoot` (over `#ffffff`) measured `0.00`.
- **Color & luminance restraint:** Mean opaque (`alpha >= 220`) RGB `(116, 136, 85)`, relative luminance `128.0` (muted olive-leaf green rather than high-saturation lime).
- **Reduced-scale & zoom silhouette checks** (`alpha` box-averaged down at `>= 0.35` coverage):
  - `115%` tile (`304×304`): `6468` opaque px (`7.00%`), span `109 × 104` px (`94.7 × 90.3` world), bbox fill `0.571`
  - `far` atlas (`198×198`): `2752` opaque px (`7.02%`), span `72 × 67` px (`96.0 × 89.3` world), bbox fill `0.570`
  - `33%` tile (`87×87`): `541` opaque px (`7.15%`), span `31 × 29` px (`94.1 × 88.0` world), bbox fill `0.602`
  - `64×64`: `296` opaque px (`7.23%`), span `24 × 22` px (`99.0 × 90.8` world), bbox fill `0.561`
  - `32×32`: `76` opaque px (`7.42%`), span `12 × 11` px (`99.0 × 90.8` world), bbox fill `0.576`

## Source provenance and reuse terms

- **Author:** `gemini` family (Issue #93).
- **Exact tool used:** Built-in `image-generator` subagent powered by Google **Nano Banana 3** (generating a `1024 × 1024` native RGBA overhead cutout of a curled caterpillar), followed by a dependency-free Python 3 script for single-component cleanup (`alpha >= 16` + 2-px AA border), edge de-haloing and luminance clamping against `5×5` interior opaque pixels, premultiplied 3×3 supersampled centering/resampling to `594 × 594` RGBA PNG (`95.11 × 90.67` world units), and a subtle body-only hue shift toward muted leaf green while preserving the brown head capsule. No external assets, third-party media, paid API batching, subscription changes, or external uploads were used.
- **Scope of human editing:** None — zero manual/human pixel editing, retouching, overpainting, or external image-editor modifications were performed. All post-generation adjustments were automated by the Python 3 script noted above; no private prompts or credentials are committed.
- **Third-party notices ([THIRD_PARTY_NOTICES.md](../../../THIRD_PARTY_NOTICES.md)):** None required. No third-party media, reference photos, external assets, or external crate/package dependencies are bundled, referenced, or required by `assets/food/larva/` (`check.py` uses Python 3 standard library only).
- **Exclusions verified:** No dirt, ground shadow, ants, icons, text, or annotations.
- **Reuse terms:** Original project creative asset reserved under [LICENSE-ART](../../../LICENSE-ART) (Copyright 2026 Sam Corcos; all rights reserved). Cleared for repository display and personal noncommercial building, testing, and development of `samcorcos/lawn-of-the-ants`.

## Scope & limitations

- No game, renderer, targeting, or `prototypes/` files were modified.
- Synthetic `check.py` metrics verify dimensions, alpha bounds, zero border clipping, open south approach corridor, edge compositing on light/dark backgrounds, and reduced-scale silhouette spans only; they make no claims about live tactical readability, ant legibility near North shelter, or human player recognition. Integration and live matched-tick comparisons in `Second wave` (`map 18, gap 560`) remain with `handoff:chatgpt`.
