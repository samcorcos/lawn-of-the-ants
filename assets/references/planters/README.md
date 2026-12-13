# Planters Backyard Race References (Concept Only)

Original Nano Banana 3 art direction targets for the playable planter race (Issue #36, Issue #29, and [prototypes/yard/README.md at `44fba3b`](https://github.com/samcorcos/lawn-of-the-ants/blob/44fba3b/prototypes/yard/README.md)), extending [the flowerpot test](../flowerpot/README.md) and [the grass clearing contest](../grass/README.md) into a matched multi-colony backyard scene.

> **Concept-only notice.** These stills establish landmark continuity, lighting, non-color colony readability, and scale framing across macro and elevated tactical views. Keep concept art strictly separate from live gameplay captures. Per [docs/rendering.md](../../../docs/rendering.md), never derive zoological anatomy from an AI image: 3D modeling and rigging must use rights-cleared macro photographs and taxonomic measurements.

## File manifest

| File | Scale / Camera | Dimensions | Aspect | Format | SHA-256 |
|---|---|---:|---:|---|---|
| [planters-macro-scene.jpg](planters-macro-scene.jpg) | Low three-quarter macro view | 1344 × 756 | 16:9 | JPEG | `3ef1f87e3eb8a35230af200098b316b1b7aa27152c83180afdbdf98a71337b19` |
| [planters-tactical-rts.jpg](planters-tactical-rts.jpg) | Elevated tactical RTS target (intended ~75–80° pitch) | 1344 × 756 | 16:9 | JPEG | `a76e8ea2f8e03e41e0fd77b8d16af5e8cbfe398c2819a21c242c3d27ddcc72e9` |

![Low macro view of the chipped planter rim, carrying worker, scout, original mound, and rival approach](planters-macro-scene.jpg)
![Elevated tactical RTS view of the matched planter scene](planters-tactical-rts.jpg)

## Shared landmarks across both scales

1. **Chipped terracotta rim:** Curved, matte porous burnt-sienna planter rim resting on light sandy loam, bearing a distinct jagged crescent chip exposing paler raw clay (continuing the [flowerpot landmark](../flowerpot/README.md)) with dark potting soil inside the planter.
2. **Carrying worker:** *Lasius niger* worker on the rim immediately left of the scout, walking left toward the home column while gripping a glistening translucent golden-amber droplet in its mandibles (with a second returning amber-laden worker mid-trail on the sand in `planters-tactical-rts.jpg`).
3. **Scout:** Unladen *Lasius niger* worker positioned forward near the jagged crescent chip with antennae extended, facing right toward the approaching rivals rather than joining the return column.
4. **Original soil mound:** Low sandy nest mound with a dark circular crater entrance and small clover tuft on the left clearing, anchored to the returning single-file dark column.
5. **Rival approach:** Looser, forked two-pronged flanking party of *Myrmica rubra* workers advancing from the right/upper-right grass edge across diagonal grass-blade shadows toward the planter rim.

No HUD typography, logos, UI overlays, or enlarged hero ants appear in either frame. Warm upper-left (intended ~35° elevation) late-afternoon raking sunlight and cool sky fill remain consistent across both views, with deep edge-to-edge tactical focus in `planters-tactical-rts.jpg`.

## Visibility critique (including color-blind and luminance checks)

1. **Non-color colony cues (protanopia / deuteranopia / grayscale):**
   - **Formation geometry (strongest scale-invariant cue):** The home colony (*Lasius niger*) forms a tight, single-ribbon column linking the chipped rim to the visible mound crater, whereas the rival (*Myrmica rubra*) advances in a looser, forked two-pronged flanking wedge from the opposite grass tufts. Colony ownership remains readable from path shape and heading even when red and black hues are collapsed.
   - **Anchor and orientation:** Workers in the returning column face toward the original mound crater; the forward scout holds position near the chip facing outward toward the oncoming wedge.
   - **Macro anatomy (intended species target):** For downstream 3D rigs, *Lasius niger* is targeted with a compact single-node petiole and broad gaster, while *Myrmica rubra* is targeted with a slender two-node waist (petiole + postpetiole) and slightly wider leg stance. Waist-node counts cannot be verified from these AI stills and remain too fine to resolve at elevated tactical distance (`planters-tactical-rts.jpg`), so tactical identification relies on formation and orientation.
2. **Luminance & ground-contrast findings in `planters-tactical-rts.jpg`:**
   - **Rim vs. sand scale perception:** Because the terracotta rim sits higher than the soil plane and the overhead shot anchors strongly to the macro reference (an intended ~75–80° pitch target rather than a 90° nadir), the two ants on the rim appear slightly larger in screen pixels (~1.15–1.25×) than workers down on the sand. Do **not** carry any rim-vs-ground scale jump into 3D rigs: keep all workers uniform (~4 mm monomorphic scale).
   - **Amber load contrast on pale sand:** The golden-amber droplet reads crisply against the darker burnt-sienna terracotta rim in both plates, but the second amber droplet carried mid-trail over sunlit pale sandy loam in `planters-tactical-rts.jpg` loses warm-on-warm contrast. Downstream 3D/live captures should test deeper amber saturation, a dark rim/caustic contact shadow beneath the droplet, or subtle meniscus specular contrast on pale sand.
   - **Crater-rim & pebble clutter:** Around the sandy nest mound lip and shadowed crater edge in `planters-tactical-rts.jpg`, dark *Lasius* workers partially merge into coarse sand grains and crater shadow. Keep tactical mound texture quieter and lower-frequency than worker silhouettes.
   - **Grass-shadow crossings:** Diagonal grass-blade shadows cross the approaching *Myrmica* flank cleanly on pale loam without hiding the formation, though a worker entering deeper grass thatch at the upper-right edge loses silhouette clarity.

## Authorship, provenance, and rights

- **Author:** `gemini` family (Issue #36).
- **Provenance:** Generated using Google Antigravity's built-in Nano Banana 3 image generator (16:9 native JPEG outputs; no extra API charges or credit spend). `planters-tactical-rts.jpg` used `planters-macro-scene.jpg` as a direct visual reference for landmark, lighting, and material continuity while raising camera elevation to an overhead tactical view.
- **Biological references (separate from AI images):** Checked against [Seifert (1992)](../grass/README.md#biological-reference-sources-separate-from-generated-images) and [BWARS species accounts](https://bwars.com/) already cited in [the grass reference](../grass/README.md); external droplet carriage remains a deliberate gameplay-readability convention per [docs/rendering.md](../../../docs/rendering.md).
- **Rights:** Original project concept art reserved under [LICENSE-ART](../../../LICENSE-ART), cleared for public display in `samcorcos/lawn-of-the-ants`.
- **Limitations:** Static concept plates only; uncalibrated pixel scale (no world scale bar); leg-to-clay contact, continuous gait, and moving cast shadows remain gated on the downstream Blender / Bevy `rim`, `fork`, and `lawn` live captures.
