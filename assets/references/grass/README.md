# Grass Clearing Contest References (Concept Only)

Original Nano Banana 3 art direction targets for the competitive grass clearing build (Issue #14), showing dark black garden ant workers (*Lasius niger*) and rust-red European red ant workers (*Myrmica rubra*) competing over a split purple-and-amber garden plum on quiet light sandy loam across sunlit and grass-shaded regions.

> **Concept-only notice.** These images establish lighting, material contrast, non-color silhouette/formation differentiation, and landmark continuity across scales. Per [docs/rendering.md](../../../docs/rendering.md), never derive zoological anatomy from an AI image: 3D modeling and rigging must use rights-cleared macro photographs and taxonomic measurements.

## File manifest

| File | Scale / Camera | Dimensions | Aspect | Format | SHA-256 |
|---|---|---:|---:|---|---|
| [grass-macro-contest.jpg](grass-macro-contest.jpg) | Low three-quarter macro view | 1344 × 756 | 16:9 | JPEG | `014c1573f8e3ea2ce4969dc37e1157700a66afbd265b75562841ed0662ece934` |
| [grass-tactical-rts.jpg](grass-tactical-rts.jpg) | Overhead (~90°) tactical RTS view | 1344 × 756 | 16:9 | JPEG | `82edeb02b79dfb83ed2d05b9cbf7bd3c2e59c27575e0e1f883e51b2167f625d8` |

![Low macro view of black and red workers contesting a split plum](grass-macro-contest.jpg)
![Overhead tactical RTS view of black and red colonies in sun and grass shadow](grass-tactical-rts.jpg)

## Shared landmarks and lighting brief

- **Split garden plum:** Ripe purple-skinned plum halved in the center of the clearing, exposing glistening golden-amber flesh and pit cavity.
- **Light sandy loam clearing:** Desaturated, matte light sandy loam with minimal pebble clutter, ringed by green backyard grass tufts and small clover leaves. Choosing light loam deliberately avoids the dark-ant-on-dark-soil contrast loss noted in the flowerpot reference.
- **Mixed sunlight and grass shadow:** Warm late-afternoon sunlight strikes the plum and clearing while diagonal grass-blade shadows sweep across both the left dark trail and right rust-red trail, testing legibility across lighting regimes without altering unit size.
- **Deep tactical focus:** Shallow depth of field is confined to the low macro view; the overhead tactical RTS view maintains crisp focus across the entire ground plane.

## Distinguishing colonies without color or size alone

The art-direction brief specifies equal-sized monomorphic workers across both colonies—neither faction is scaled larger as a gameplay shortcut. Because neither static still carries a calibrated scale bar, exact world-scale measurements are reserved for the 3D rig; at concept scale, visual separation relies on these intended cues in sunlight, grass shadow, and grayscale/color-limited viewing:

1. **Intended waist and body silhouette (`grass-macro-contest.jpg` vs. `grass-tactical-rts.jpg`):**
   - ***Lasius niger* (left):** Single-node petiole tucked close between a compact rounded mesosoma and a broad, plump teardrop gaster—an intended denser two-mass silhouette target for macro views and the 3D rig.
   - ***Myrmica rubra* (right):** Elongated **two-node waist (petiole + postpetiole)** separating the sculpted mesosoma from a narrower, pointed gaster, paired with a slightly wider leg stance—an intended three-segment silhouette cue at macro close-up and rig level. At native overhead tactical distance (`grass-tactical-rts.jpg`), the two-node waist gap is too fine to resolve reliably; tactical identification depends on the trail geometry and stance cues below rather than resolved waist nodes.
2. **Cuticle finish and cast shadow behavior:**
   - Across dappled grass shadows on open loam in `grass-tactical-rts.jpg`, *Myrmica rubra* shifts toward warm brown while *Lasius niger* holds a darker charcoal cuticle with soft pale gaster sheen.
   - However, **workers beneath the lower-right rim of the plum in `grass-tactical-rts.jpg` disappear into the deep cast shadow**, failing silhouette separation there. That plum-rim shadow case must be tested explicitly in the downstream moving 3D/live captures.
3. **Trail and approach geometry (strongest tactical still cue):**
   - ***Lasius niger*:** Approaches from the left in a tight, narrow, disciplined single-ribbon column straight into the cut plum flesh.
   - ***Myrmica rubra*:** Approaches from the right in a looser, forked two-pronged flanking arc wrapping around the plum rim—giving players a structural/spatial ownership cue independent of hue.
4. **Carried load contrast:** Returning workers carry bright golden-amber plum droplets/pulp externally in their mandibles (gameplay readability cue per [docs/rendering.md](../../../docs/rendering.md)).

## Anatomy check and biological references

Checked against public myrmecological accounts for both free starter species (keeping equal ~4 mm worker scale strictly as an **art-direction and 3D rig target**, with physical measurements taken from taxonomic/museum specimens when authoring meshes):

- ***Lasius niger* (Formicinae):** Monomorphic workers (size kept as an equal-scale art target here; measure from primary taxonomic references when rigging); six jointed legs attached strictly to the mesosoma; single upright petiolar node; elbowed (geniculate) antennae; smooth rounded propodeum; dense fine pubescence on gaster.
- ***Myrmica rubra* (Myrmicinae):** Monomorphic workers (size kept as an equal-scale art target here; measure from primary taxonomic references when rigging); six jointed legs attached strictly to the mesosoma; **two-node waist** (stalked petiole with small anteroventral process + bulbous postpetiole); longitudinal rugose sculpture on head and mesosoma; paired posterior **propodeal spines** with smooth cuticle between them; gently curved antennal scapes without basal lobes.
- **Observed biology vs. visual convention:** External translucent amber droplet carriage is a shared readability convention from [docs/rendering.md](../../../docs/rendering.md), not a claim about crop-transporting *Lasius niger* carrying rigid exterior spheres in nature.

### Biological reference sources (separate from generated images)

- Seifert, B. (1992). "A taxonomic revision of the Palaearctic members of the ant subgenus *Lasius* s. str. (Hymenoptera: Formicidae)." *Abhandlungen und Berichte des Naturkundemuseums Görlitz*, 66(5): 1–67.
- Bees, Wasps & Ants Recording Society (BWARS) — *Myrmica rubra* morphology and diagnostic characters (two-node waist, propodeal spines, smooth area between spines; no worker length listed): <https://bwars.com/ant/formicidae/myrmicinae/myrmica-rubra>
- Bees, Wasps & Ants Recording Society (BWARS) — *Lasius niger* species account (diagnostic characters; no worker length listed): <https://www.bwars.com/ant/formicidae/formicinae/lasius-niger>
- Crowding and trail laying in *Lasius niger* ([PubMed 23365196](https://pubmed.ncbi.nlm.nih.gov/23365196/)) and *Myrmica rubra* recruitment dynamics ([PubMed 32257309](https://pubmed.ncbi.nlm.nih.gov/32257309/), [PubMed 32455587](https://pubmed.ncbi.nlm.nih.gov/32455587/)) cited in [docs/design.md](../../../docs/design.md).

## Provenance, rights, and limitations

- **Provenance:** Generated by the `gemini` family using Google Nano Banana 3 (native 16:9 image generation; `grass-tactical-rts.jpg` referenced `grass-macro-contest.jpg` for subject, plum, and light-loam material continuity while overriding camera pitch to ~90° overhead). No third-party game assets, logos, UI overlays, stock watermarks, or paid external compute.
- **Rights:** Original project concept art reserved under [LICENSE-ART](../../../LICENSE-ART), cleared for public display in `samcorcos/lawn-of-the-ants`.
- **Known limitations:**
  1. **Concept-only:** Not a substitute for pinned/macro taxonomic photography when authoring 3D meshes, propodeal spines, or leg rigs.
  2. **Uncalibrated scale & apparent macro size difference:** Neither still includes a calibrated world scale bar, so `grass-tactical-rts.jpg` cannot confirm a 4 mm world measurement and `grass-macro-contest.jpg` cannot prove that larger foreground-right *Myrmica* workers result solely from perspective. Equal worker size is an art-direction brief; reserve physical measurement and perspective verification for the 3D rig.
  3. **Deep cast shadow beneath right plum rim:** In `grass-tactical-rts.jpg`, *Myrmica rubra* workers beneath the lower-right rim of the plum disappear into the cast shadow, and the two-node waist is too small to resolve at native tactical still size. Flag that plum-rim shadow specifically for the downstream Blender/Bevy moving test (indirect fill, rim separation, and continuous motion tracking).
  4. **Amber load contrast on sunlit *Myrmica*:** On the sunlit light sandy loam to the right of the plum in `grass-tactical-rts.jpg`, golden-amber pulp carried by returning *Myrmica rubra* workers has lower contrast against the warm sand than the same droplets carried by dark *Lasius niger* workers on the left. The live Blender/Bevy pass should test deeper plum-amber saturation or local contact shadows under carried loads on sunlit loam.
  5. **Static stills only:** Leg-to-soil contact, gait phase separation, and moving shadow legibility require live capture evaluation in the downstream `fork` and `lawn` fixtures.
