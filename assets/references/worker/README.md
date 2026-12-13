# Black garden ant worker · macro reference gate #2

**Reference photos inspected. Rig approval pending.** Build a wingless *Lasius niger* worker. All three voucher views were inspected at native resolution in the browser. A separate oblique field photo and feeding view inform posture. These are 2D reference measurements. No photos are included.

## Photo register

The [caste catalogue](https://antwiki.org/wiki/Lasius_niger#Castes) identifies **CASENT0178774** as a worker. Nearby numbers 0178773 and 0178775 are queen and male. Keep the three specimen views together. The file pages identify the creators and terms. Direct JPEG addresses returned HTTP 200 to header-only checks.

| Reference | Metadata and credit | Direct source | Intended use |
|---|---|---|---|
| CASENT0178774 profile | [April Nobile / © AntWeb.org](https://commons.wikimedia.org/wiki/File:Lasius_niger_casent0178774_profile_1.jpg) | [JPEG](https://upload.wikimedia.org/wikipedia/commons/0/0a/Lasius_niger_casent0178774_profile_1.jpg) | Profile, waist and position of leg bases |
| Same worker, dorsal | [April Nobile / © AntWeb.org](https://commons.wikimedia.org/wiki/File:Lasius_niger_casent0178774_dorsal_1.jpg) | [JPEG](https://upload.wikimedia.org/wikipedia/commons/3/3e/Lasius_niger_casent0178774_dorsal_1.jpg) | Relative widths and segmentation |
| Same worker, full face | [April Nobile / © AntWeb.org](https://commons.wikimedia.org/wiki/File:Lasius_niger_casent0178774_head_1.jpg) | [JPEG](https://upload.wikimedia.org/wikipedia/commons/2/20/Lasius_niger_casent0178774_head_1.jpg) | Eyes, antennal sockets, jaw alignment and hairs |
| Live worker at honey, The Hague | [Jens Buurgaard Nielsen, *Lasius Niger*](https://commons.wikimedia.org/wiki/File:Lasius_Niger.jpg) | [JPEG](https://upload.wikimedia.org/wikipedia/commons/f/f1/Lasius_Niger.jpg) | Low oblique feeding pose. The head dips to honey on a stem, with the gaster raised |
| Live ant on a leaf, Latvia | [AfroBrazilian, *Lasius niger 03.JPG*](https://commons.wikimedia.org/wiki/File:Lasius_niger_03.JPG) | [JPEG](https://upload.wikimedia.org/wikipedia/commons/d/dd/Lasius_niger_03.JPG) | High three-quarter posture, separated antennae and visible gaster bands. Neither live image has voucher confirmation or a scale bar |

The linked specimen views from www.AntWeb.org credit April Nobile / © AntWeb.org and list [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The [specimen record](https://www.antweb.org/specimen.do?code=casent0178774) challenged automated access. The two field photographs list [CC BY-SA 2.5](https://creativecommons.org/licenses/by-sa/2.5/) for the feeding pose and [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) for the leaf. Keep source photographs outside the game. Author geometry, textures and colors independently.

## Shape and scale

- [Seifert 2020, §4.4.25](https://zenodo.org/records/10871763) studied 281 workers from 131 nests. The useful diagnostic combination is dense fine hairs on the clypeus above the jaws and many short erect hairs across the body. A black surface alone cannot establish species identity. Use fine shading detail and selective silhouette hairs. Avoid an evenly furry outline.
- [Measurement definitions](https://antwiki.org/wiki/Seifert_2020_Lasius_characters) distinguish head size CS, the mean of head length and width, from body length. The treatment reports CS of 0.976 mm. Its proportional indices are standardized to **0.900 mm**. At that reference size, head length/width 1.074 implies about 0.932 × 0.868 mm. Scape length/CS 0.979 gives 0.881 mm for the long basal antenna segment. These calculated targets describe a standardized worker, not measurements of CASENT0178774.
- The [Nebraska profile](https://entomology.unl.edu/scilit/Ann%20Mayo_Small%20black%20ant.pdf) gives a 3–5 mm worker range. Block out at 4 mm total as an art assumption. Use one petiole between mesosoma and gaster, dark brown to black cuticle and somewhat lighter legs. Place the three paired leg bases under the three thoracic segments. Bend each antenna at the distal end of its scape. [Comparative worker micro-CT](https://pubmed.ncbi.nlm.nih.gov/33088333/) supports a compact load-bearing thorax in other ants. It cannot set this species’ joint coordinates.

## Landmark study · CASENT0178774

The bar runs roughly from x=875 to 1049 at y=743 in both 1073×808 profile and dorsal views. That makes 174 px per 0.5 mm. The 1052×808 face uses x=909 to 1031 at y=745, or 122 px per 0.2 mm. Read coordinates from the upper left. Recalculate the table using [the landmark picks](measure.py) with Python 3. The image's right side is labeled right.

| Projection | Span | Estimate, mm | Picking range, mm |
|---|---|---:|---:|
| Face | Apparent span across eyes and scape | 0.92 | 0.86–0.98 |
| Face | Antennal socket spacing | 0.35 | 0.30–0.40 |
| Face | Base to elbow chord of right scape | 0.92 | 0.84–1.00 |
| Face | Right eye visible height | 0.22 | 0.18–0.27 |
| Top | Head near widest section | 0.96 | 0.90–1.01 |
| Top | Pronotum width | 0.64 | 0.58–0.69 |
| Top | Visible mesosoma along midline | 1.15 | 1.08–1.23 |
| Top | Petiole across body | 0.28 | 0.23–0.33 |
| Top | Gaster across its projected axis | 1.19 | 1.10–1.29 |
| Side | Eye major axis | 0.25 | 0.21–0.28 |
| Side | Petiole blade horizontal thickness | 0.11 | 0.09–0.14 |
| Side | Fore to middle visible coxa centers | 0.40 | 0.31–0.49 |
| Side | Middle to hind visible coxa centers | 0.24 | 0.16–0.31 |

These visual estimates divide the picked segment by the bar length and multiply by its label. The ranges combine a ±4 px bar allowance with an endpoint allowance for each segment. They express manual placement sensitivity only. Body tilt, occlusion, optical distortion and individual variation remain outside them. The left head edge lies partly behind the scape. The two head projections agree within their picking ranges.

**[Independent landmark check](https://github.com/samcorcos/lawn-of-the-ants/issues/2#issuecomment-7676099168).** The left face pick at x = 119 falls on the scape over the eye. Use the dorsal 0.96 mm width for the head. The rear of the head covers the pronotal collar, so the visible midline underestimates the hidden extent. The 1.19 mm gaster measurement is a transverse width. Its extended length and the leg sockets remain estimates in the [editable worker study](../../worker/README.md).

**Blockout check.** Viewed from above, the pronotum spans about two thirds of the head width. The visible gaster spans about 1.24 head widths. Keep a thin upright petiole blade visible from the side. The black wedge behind the thorax is mounting material. The specimen's head is tucked down, its gaster bent and legs folded. Never use the end-to-end image span as a standing body length. The coxa picks locate exposed segments, not joint pivots. Check live poses before setting joint limits.

## Movement and the amber bead

[Zollikofer 1994, table 2](https://doi.org/10.1242/jeb.192.1.107) reports three *L. niger* workers on smoked glass, mean stride frequency **19 Hz** and mean stride length **1.28 times midleg length**. Start with left front, right middle and left rear acting together, alternating with the mirror group. At 60 fps this fast example yields only about three frames per cycle. Evaluate the rig with a continuous animation clock and a slow-motion diagnostic pass. Keep simulation positions authoritative. [Rough ground reduced worker speed](https://www.sciencedirect.com/science/article/pii/S0022191007002594). Treat cadence on the rim, turn adjustments and antenna sweeps as provisional.

[Liquid feeding work](https://pubmed.ncbi.nlm.nih.gov/19393982/) documents crop filling. Show mouthpart contact with the amber droplet at pickup. Use a sticky solid crumb for the visible carry test, or explicitly mark an external liquid bead as an artistic cue. An internal liquid load can use a tactical icon.

## Acceptance shots

1. **Neutral studio.** Freeze geometry and scale. Compare profile, dorsal and face projections with the named voucher at matched head size. Record projected head dimensions, scape length and leg roots against the reference. Validate the three-quarter silhouette separately. A preserved posture cannot validate a live gait.
2. **Rim.** Lock seed, camera, surface and path. Capture an unloaded pass and a loaded pass, then inspect ticks 40–80 at reduced speed. Mark each planted tarsus in pot-local coordinates and report drift in millimeters and pixels over stance. Flag sliding, penetration, snapped bends, hovering loads and discontinuities. Repeat under neutral and raking light.
3. **Fork and lawn.** Follow the same ID into 32 and 512 workers over the 12-second live traversal at 1440×900 and 1920×1080, UI on and off. Check selection, direction and food cues without relying on color. Record frame tails separately from high-rate diagnostic sampling.

**Outstanding before approval.** Obtain calibrated live motion and a closer view of the leg bases. Measure joint pivots, full leg segment lengths, resting antenna angles, tarsal reach, stance timings on ceramic and loaded turns. Record uncertainty where landmarks are hidden. Keep guessed values labeled until replaced. No rendered shot has passed this gate.
