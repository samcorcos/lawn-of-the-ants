# Flowerpot Art Direction References (Concept Only)

Original art direction targets for [the flowerpot test](../../../docs/rendering.md) (Issue #2), showing the same black garden ant worker (*Lasius niger*) carrying a sticky golden-amber droplet across a chipped terracotta rim at macro worker scale and elevated tactical RTS scale.

> **Concept-only notice.** These images establish lighting, material contrast, silhouette readability, and landmark continuity across scales. Per [docs/rendering.md](../../../docs/rendering.md), never derive zoological anatomy from an AI image: 3D modeling and rigging must use rights-cleared macro photographs and taxonomic measurements.

## File manifest

| File | Scale / Camera | Dimensions | Aspect | Format | SHA-256 |
|---|---|---:|---:|---|---|
| [flowerpot-macro-worker.jpg](flowerpot-macro-worker.jpg) | Low macro three-quarter worker view | 1344 × 756 | 16:9 | JPEG | `48600c44c2a1f07c5757e8338fe99b15f325d0371f701d56671c6476271de602` |
| [flowerpot-tactical-rts.jpg](flowerpot-tactical-rts.jpg) | Elevated (~55°) tactical RTS view | 1344 × 756 | 16:9 | JPEG | `c715cda05bfea50c4f913b18ede2c9b905c8d65a21fe5a511a0a56fab3eaa218` |

![Macro worker scale reference](flowerpot-macro-worker.jpg)
![Elevated tactical RTS scale reference](flowerpot-tactical-rts.jpg)

## Shared landmarks across scales

- **Chipped terracotta rim:** Curved porous burnt-sienna rim with a jagged crescent chip on the outer front edge exposing slightly paler raw clay.
- **Focal worker & load:** Same *Lasius niger* worker walking left-to-right just past the chip, gripping a translucent golden-amber droplet in its mandibles.
- **Overhead grass blade & shadow:** Single green grass blade arching from the left over the rim, casting a soft diagonal shadow band across the rim behind/under the focal worker.
- **Consistent key light:** Warm late-afternoon raking sunlight from the upper-left (~35° elevation) with cool indirect sky fill and grounded contact shadows.

## Materials and lighting brief

- **Terracotta rim:** Matte porous burnt-sienna ceramic (high roughness ~0.82–0.92), fine mineral pitting, subtle dark soil specks, and slightly lighter exposed raw-clay grain inside the crescent chip.
- ***Lasius niger* cuticle:** Dark brown-black exoskeleton with fine micro-roughness and subtle silvery pubescence on the gaster to break up specular highlights (avoid wet-plastic or chrome sheen).
- **Amber droplet:** High-gloss translucent golden-amber liquid (low roughness ~0.04–0.08, strong warm refraction) casting a localized warm caustic onto the rim directly beneath the mandibles. At RTS distance, this warm highlight acts as a non-UI load readability cue.
- **Grass blade:** Slightly waxy matte-satin mid-green vegetation with fine parallel venation and subtle warm subsurface translucency in raking light.
- **Soil (interior and base):** Low-contrast, desaturated dark brown matte earth so dark worker silhouettes and warm amber droplets remain readable without noisy ground speculars.
- **Lighting & focus:** Restrained natural exposure under warm upper-left raking sun (~35° elevation) plus cool sky fill. Shallow depth of field is restricted to the macro shot; the elevated tactical RTS view keeps deep, crisp focus across the entire tactical plane (no tilt-shift blur).

## Anatomy check and biological references

Checked against public myrmecological descriptions of *Lasius niger* (Linnaeus, 1758):

- **Three pairs of legs (6 total):** Attached strictly to the mesosoma (thorax), with jointed femur, tibia, and tarsus planted on the terracotta rim with grounded contact shadows (3 near-side legs planted on the rim; 3 far-side legs visible behind the body).
- **Waist (petiole):** Single upright petiolar node between mesosoma and gaster (characteristic of Formicinae, distinguishing *Lasius* from two-node Myrmicinae such as *Myrmica*).
- **Antennae:** Two elbowed (geniculate) antennae (long scape + segmented funiculus) extending from the front of the head without intersecting the droplet or rim.
- **Observed biology vs. gameplay cue:** *Lasius niger* workers are monomorphic (3–5 mm) and normally transport liquid food internally in the crop (social stomach). Carrying a visible translucent amber droplet externally between the mandibles is a deliberate visual-readability convention specified in [docs/rendering.md](../../../docs/rendering.md), not an ethological claim.

### Biological reference sources (separate from generated images)

- Seifert, B. (1992). "A taxonomic revision of the Palaearctic members of the ant subgenus *Lasius* s. str. (Hymenoptera: Formicidae)." *Abhandlungen und Berichte des Naturkundemuseums Görlitz*, 66(5): 1–67. (Neotype redescription and worker morphology of *Lasius niger*.)
- AntWiki — *Lasius niger* species account and worker morphology key: <https://www.antwiki.org/wiki/Lasius_niger>
- AntWeb — *Lasius niger* pinned specimen macro reference views (dorsal, profile, head): <https://www.antweb.org/description.do?genus=lasius&species=niger&rank=species>
- Bees, Wasps & Ants Recording Society (BWARS) — *Lasius niger* diagnostic characters (standing setae on scapes and tibiae, single-node petiole, size 3–5 mm): <https://www.bwars.com/ant/formicidae/formicinae/lasius-niger>

## Provenance, rights, and limitations

- **Provenance:** Generated by the `gemini` family using Google Nano Banana 3 (native 16:9 image generation; tactical view generated using the macro image as visual reference for landmark continuity). No logos, third-party game assets, UI overlays, or stock watermarks.
- **Rights:** Original project concept assets reserved under [LICENSE-ART](../../../LICENSE-ART), cleared for public repository display in `samcorcos/lawn-of-the-ants`.
- **Known limitations:**
  1. **Concept-only:** Not a substitute for rights-cleared macro photography when authoring the 3D mesh/rig.
  2. **Focal worker scale variance in RTS view:** The focal worker beside the chip reads ~1.25–1.35× larger than neighboring workers on the rim. In the live 3D scene, all monomorphic *Lasius niger* workers must share a consistent 3–5 mm world scale; use load cues, motion, lighting, and selection states rather than hero scaling.
  3. **Low-contrast soil risk:** Workers descending onto the dark soil at the bottom-right base of the pot have reduced silhouette contrast compared to workers on the terracotta rim. The Blender/Bevy tactical readability pass should explicitly test and mitigate dark-ant-on-dark-soil contrast.
  4. **Minor foliage variance:** The grass stem in the RTS view includes a second thin right-hand blade outside the macro crop.
  5. **Static stills only:** Foot contact stability, gait, shadow shimmer, and continuous zoom transitions cannot be evaluated from stills and require the downstream Blender / live Bevy capture fixtures (`rim`, `fork`, `lawn`).
