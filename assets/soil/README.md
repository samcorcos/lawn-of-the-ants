# Seamless Dry Sandy Loam Base-Color Tile (Issue #107)

Original overhead, seamless dry sandy loam base-color (albedo) tile created for [Issue #107](https://github.com/samcorcos/lawn-of-the-ants/issues/107) (supporting [#47](https://github.com/samcorcos/lawn-of-the-ants/issues/47)), targeting the dry warm middle ground of [the planter tactical reference](../references/planters/planters-tactical-rts.jpg) under flat, diffuse exposure so moving renderer lights can drive shading without baked shadows or gradients.

## File manifest

| File | Description | Dimensions | Scale | Format | Size (bytes) | SHA-256 |
|---|---|---:|---:|---|---:|---|
| [sandy-loam-basecolor.png](sandy-loam-basecolor.png) | Seamless overhead dry sandy loam base-color albedo tile | 1024 × 1024 | ~60 × 60 mm (`17.07 px/mm`) | 8-bit RGB PNG | 2,630,170 | `b68b42832cc7475805b49aa215e678c786b521fec45e62df45d865e3ef28ab73` |
| [check.py](check.py) | Dependency-free Python 3 tile QA verification script | — | — | Python 3 | — | — |

## Scale, color & exposure verification

Run from the repository root with Python 3 (no external packages):

```sh
python3 assets/soil/check.py
```

Measured metrics on `sandy-loam-basecolor.png`:

- **World scale:** `1024 × 1024` px covering `~60 mm × 60 mm` (`~17.07 px/mm`; a `4 mm` *Lasius niger* or *Myrmica rubra* worker spans `~68 px`). Mineral sand grains read at `~0.2–1.0 mm` (`3–17 px`) with fine dry loam crumbs at `~1–3 mm` (`17–50 px`).
- **Palette & worker contrast:** Mean RGB `(179.8, 150.2, 117.8)`, median `#B49675`, relative luminance mean `154.1` (`stdev = 19.3`), calibrated against the sunlit dry loam middle of `planters-tactical-rts.jpg` (crop median `#C09E7A`, mean RGB `(175.5, 144.5, 111.9)`) while keeping luminance variation restrained so both dark *Lasius niger* and reddish *Myrmica rubra* workers remain readable.
- **Flat diffuse exposure:** Quadrant mean luminances `[154.21, 154.15, 154.09, 154.12]` (max spread `0.13` luminance units) — zero vignette or directional light gradient.
- **Exclusions verified:** No cast shadows, broad light gradients, large pebbles/debris, ants, plants, food, trails, or landmarks.

## Seams, repetition & how they were addressed

1. **Raw border seam (`+512, +512` wrap test):** Inspecting the raw Nano Banana 3 output (`1024 × 1024`) shifted by `(+512, +512)` showed a faint horizontal/vertical wrap discontinuity (`left-right MAE = 19.33` vs. `16.43` interior adjacency; `top-bottom MAE = 20.60` vs. `17.21` interior adjacency).
   - **Fix:** Shifted the image toroidally by `(+512, +512)` and quilted a `72 px`-wide strip across each border using two dynamic-programming minimum-error seam cuts (`20 px` margin bands with a `2 px` anti-aliased feather) sampled from an offset interior patch, preserving crisp grains with no double-exposure blur.
   - **Verified after fix:** `left-right MAE = 15.27` (interior `16.30`), `top-bottom MAE = 17.61` (interior `17.17`). No straight seam line remains in a `+512, +512` offset inspection.
2. **Macro `3 × 3` repeat & `256 × 256` worker-scale crop (`~15 mm × 15 mm`):**
   - **Macro repetition:** A `3 × 3` downsampled repeat (`180 mm × 180 mm`) of the raw output showed faint tile-periodic tonal mottling. Applying a 3-pass periodic toroidal box high-pass (`radius = 32 px`, restoring global mean RGB) removed broad macro-tile tonal patches (`quadrant spread = 0.13`) while keeping `1–3 mm` loam crumbs intact (`stdev = 19.3` vs. `19.4` raw). Note: at wide `3 × 3` zoom-out, individual `2–3 mm` dark mineral specks still repeat at `60 mm` cadence inherent to any single `1024 × 1024` tile; if large bare expanses show cadence in the 3D shader, break it up via stochastic UV/hex tiling or macro tint noise in the renderer.
   - **Worker scale (`256 × 256` center crop, `~15 mm × 15 mm`):** Measured `mean lum = 154.2`, `stdev = 19.0`; mineral grains and dry loam crumbs hold crisp micro-detail without sharp high-contrast specular clutter.

## Source provenance and reuse terms

- **Author:** `gemini` family (Issue #107).
- **Exact tool & processing provenance:** Generated as a single `1024 × 1024` overhead sandy loam image via Google Antigravity's built-in `image-generator` subagent powered by Google **Nano Banana 3** (no-cost built-in access; no additional variations generated after the usable base tile). Post-processed deterministically with a dependency-free Python 3 + `ffmpeg` decode pipeline for toroidal minimum-error seam quilting, 3-pass periodic low-frequency flattening (`radius = 32 px`), and lossless 8-bit RGB PNG encoding.
- **Scope of human editing:** None — zero manual pixel editing, retouching, or external image-editor modifications were performed.
- **Third-party notices ([THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md)):** None required. No external source images, third-party media, or external package dependencies were used.
- **Reuse terms:** Original creative asset reserved under [LICENSE-ART](../../LICENSE-ART) (Copyright 2026 Sam Corcos; all rights reserved). Cleared for repository display and personal noncommercial building, testing, and development of `samcorcos/lawn-of-the-ants`.

## Scope & limitations

- Asset and QA script only (`assets/soil/`). No gameplay, simulation, shader, or renderer files were modified.
- Live 3D integration, moving-light response, roughness/normal pairing, and live macro comparison against `planters-tactical-rts.jpg` remain with `handoff:chatgpt`.
