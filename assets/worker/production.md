# Lawn of the Ants · model and animation register

**Both worker studies fail the macro realism check. Hold further production.** The first test is whether the two living animals look convincing in the same light, first standing still and then moving. Limit tests to the two existing workers. Keep further species, castes and production rigs on hold. [Reproduce the pair](README.md). Track field references separately in [the specimen catalogue](https://github.com/samcorcos/lawn-of-the-ants/pull/67).

## Production queue

Each ID identifies one body or developmental stage. Keep wing loss, loads and duties as states when the underlying body permits it. Add a row for every new body before making a mesh. Record specimen, evidence, source revision, action coverage, test result and approval independently. A preserved scan in the catalogue does not count as a finished model.

| ID · form | Research evidence or gap | Geometry | Motion | Checks | Decision |
|---|---|---|---|---|---|
| LN-W · black worker | [Photo voucher CASENT0178774](../references/worker/README.md), 11-32 CASENT0745065, compare 11-33/34 | Editable study | Walk, stop, sample, resume | Level gait and 48 saved frames passed | Revise before approval |
| MR-W · red worker | 10-19 CASENT0745018, compare 10-22 | Editable study | Walk, stop, sample, resume | Level gait and 48 saved frames passed | Revise before approval |
| LN-Q · black queen | CASENT0178773, verify thorax and wing scars | — | Plan flight, shed wings, found nest | — | Hold |
| MR-Q · red queen | 10-23, confirm morph and scale | — | Plan flight and nest entry | — | Hold |
| LN-M · black male | CASENT0178775 and 11-35 | — | Plan takeoff | — | Hold |
| MR-M · red male | 10-20 and 10-21 | — | Plan takeoff | — | Hold |
| LN-E/L/P · black brood | Need egg, larva and pupa references by age and size | — | Plan worker transport and tending | — | Hold |
| MR-E/L/P · red brood | Verify each stage and visible differences from black brood | — | Plan worker transport and tending | — | Hold |

A dash means no production or validation started. For both workers, turning, reversing, navigating grit, pickup and release, contact with a rival, retreat, feeding and brood care remain open. An optional solid morsel is a pose study. Neither comparison includes a load. Match the actual simulation event and contact point before adding a clip. A player should be able to distinguish an ant probing an unknown path from one returning with food.

## Compare the studies with scanned workers

[Head measurements](calipers/README.md) give a concrete mismatch. The two studies have nearly identical width ratios across and behind the eyes, about 1.07. The black specimen measures 0.99 and the red 1.12. Compare the eye and cheek together in the next pass. Verify additional specimens before treating these ratios as species traits. The folded legs in these scans do not establish the live hip pivots. No production model or game mesh changed in this check.

## Third pass · silhouette, joints and the tactical camera

**Keep the revised study. Hold the live material change.** Repeated the old (5fbe064) and new workers at 1920 × 1080 with the same pose, lens, lights, 96-sample ceiling and Blender 5.3 Cycles on an L4 using OptiX. The leg bases now taper into the body and the red facial ridges break up. The black abdomen has finer hair along the plate edges. The hips still repeat, the red waist looks assembled and both workers carry broad polished highlights. A different lens and lighting at 2560 × 1440 help the eye stand out but hide some of the waist. The matched view remains the test.

The anatomical references serve different purposes. Use [Antscan](https://www.antscan.info/overview) for dimensions, [live black worker](https://commons.wikimedia.org/wiki/File:Lasius_Niger.jpg) and [red worker](https://commons.wikimedia.org/wiki/File:Myrmica_rubra_1.jpg) photographs for finish and stance, and [the Florida description](https://ask.ifas.ufl.edu/publication/in746) for the contrast between red sculptured head, two waist nodes and shiny abdomen. The [Tower Five production account](https://www.microids.com/empire-of-the-ants-how-tower-five-studio-created-photorealistic-graphics/) highlights real specimens, scanned surroundings and consistent lighting. These are references only.

Both rigs passed 201 gait samples with 41 collision samples each and all 48 stored frames. Minimum support was three feet. The flat clay excludes loose grit and these checks do not measure live gait quality.

Tested a projection of the high-detail workers onto the live 5412046 WebGL meshes. In one fixed pose per worker, with sun and shade at 1×, 2.25× and diagnostic 8×, opaque silhouette overlap was 100% for all 12 comparisons. At 1× and 2.25× the mean absolute luma contrast against soil changed by less than two levels on a 0–255 scale in every pair. Highlights changed, but the legs still form sharp sticks, the eyes protrude and the cast shadow looks detached in close view. No measured case for a permanent extra texture fetch at current zoom. This was a pose comparison, not a performance or human perception test.

Next test a single close worker with scan-aligned head and waist profiles, articulated feet on granular soil, and cast shadows meeting the planted feet during a turn. Compare the same movement from the tactical and close cameras under one sun. Keep the Rust state, player controls and fog identical. Require convincing motion before expanding the library.

## Second pass · same workers and camera

**Revise both again.** In matched 1920 × 1080 portraits the red worker improved most. Its head and abdomen are darker than its middle, the ridges turn near the eye and fine hairs catch light on the face. The black worker’s rear thigh broadens and narrows and the abdominal seams are softer. Both still have conspicuously rounded hip joints. The black abdomen still reads as a single polished shell. The straight run on a flat rim shows almost no response to surface relief. The overhead game uses a different mesh and a separate material trial. It has not inherited these changes.

Reproduce with the [paired camera](README.md). Use [8284653](https://github.com/samcorcos/lawn-of-the-ants/tree/8284653/assets/worker) as the first-pass control. Both cameras, exposures and portrait poses stayed fixed. Changes to shape and materials were combined, so the comparison cannot isolate their individual contributions.

Each model passed 201 level gait samples, with collision checks every fifth sample. The two 48-frame scenes now shift weight at the thorax, with slightly different timing during the walk and head dip. At every saved frame the leg roots intersected the middle body only at the coxae, at least three feet were down, and planted claw drift was below 0.000001 mm. The checks use the flat clay and omit debris, continuous motion between frames and loaded turns. These movements are artistic estimates. Matching real gait and convincing ground contact remain open.

## Photo comparison · first pair

The black worker is closer. Both look assembled. The warm light, directional shadows, eye facets and visible difference between one and two waist nodes are worth retaining. The first failure is visible in a still frame.

- **Both workers.** Follow the nearest rear leg from hip to foot. The sharply bent, straight-sided sections and abrupt change to a thin foot read like rigid rods. The glossy sockets, round head and regular antenna beads reinforce that impression. Compare the changing thickness, joints and fine hairs in the [black profile](https://commons.wikimedia.org/wiki/File:Lasius_niger_casent0178774_profile_1.jpg) and [red profile](https://commons.wikimedia.org/wiki/File:Myrmica_rubra_casent0010684_profile_1.jpg). Use preserved specimens for anatomy only.
- **Black.** Our abdomen looks like a polished egg with incised rings. In the [feeding photograph](https://commons.wikimedia.org/wiki/File:Lasius_Niger.jpg) the edges catch pinpoints of light on fine hairs and the thin joints glow warm. [Another live view](https://commons.wikimedia.org/wiki/File:Lasius_niger_03.JPG) shows that broad, bright reflections can be real. Keep the shine. Break up its edges with directional hair and overlapping plates.
- **Red.** The grooves look carved. They have much the same depth, spacing and direction across the face and middle body. In the [live group](https://commons.wikimedia.org/wiki/File:Myrmica_rubra_1.jpg) the middle body and legs are lighter and the rear is dark and glossy. Match fine changing ridge paths to the specimen. Test where ridges stop and leave smooth patches. Do not sample exact colors across unmatched exposures.
- **Motion.** The head dip and pause help. In [the first paired test](https://github.com/samcorcos/lawn-of-the-ants/blob/8284653/assets/worker/pair.py) the two bodies travel level with the same stride clock and stop together. This suits a controlled comparison. It gives moving workers a mechanical quality. Still images cannot establish cadence. Compare an approach, stop and turn to live footage and check individual foot placements over a grain before accepting movement.

**Next check on the same pair.** First compare unshaded profiles at equal head width, especially leg taper, sockets, jaw and abdomen contours. Then repeat the same shot with just the shell and hair changes under soft and grazing light. Retain the earlier view as a control. Check both the close shot and the actual desktop game camera. Offline portraits cannot establish real-time quality. Keep expansion and paid renders on hold.

## How to judge realism

1. **Shape before shading.** Compare a grey render from above, in profile and face-on against the same measured individual. Overlay the head, eye, waist, antennal socket and leg roots. Repeat with a second specimen before fixing proportions. [Micro-CT](https://www.nature.com/articles/s41592-026-03005-0) constrains hidden shape. Use live macro footage for stance and color. These are original authored meshes, with estimated structures where evidence is missing.
2. **Test the shell under moving light.** Use the same lens, exposure, clay and sun for both animals. Move the light across the body and compare highlight width with a live reference. Vary [roughness and reflection direction](https://docs.blender.org/manual/en/latest/render/shader_nodes/shader/principled.html) by body region. Check the hairs along the silhouette, fine ridges, flexible joints, eye facets and contact shadows. Reject an evenly varnished shell. Avoid using blur to hide the feet.
3. **Measure movement.** [Walking observations across 12 species](https://pubmed.ncbi.nlm.nih.gov/9317406/) support alternating tripods. Match stride, cadence, turning radius and pauses to measured live footage at the right speed. [Carpenter ant sampling](https://pubmed.ncbi.nlm.nih.gov/30266788/) suggests independent antennal sweeps. The timing here is an artistic estimate for both starters. Film loaded and unloaded turns separately.
4. **Check the actual scene.** Both workers passed 201 sampled level poses with 41 mesh checks per worker. Reopening each animation showed at least three supporting feet in every frame and six during the pause. This covers a flat plane at frame times. Verify terrain, subframes, loads, natural timing and visible jitter separately. The two-second review clip restarts at the beginning of the path.
5. **Test the RTS view before scaling up.** After feedback, make a lightweight rig, bake the small surface detail and test reduced meshes. Compare against the close study at 1× and 2.25× with moving groups, clutter, selection rings and changing light. Ask players to identify side, action and direction without labels. Record frame times, hardware and visible worker count. No real-time performance or human visual approval yet.

## Starter workers · anatomical direction

**Build two adult worker bodies.** Both [*Lasius niger*](https://doi.org/10.1016/j.ejsobi.2016.08.006) and [*Myrmica rubra*](https://pmc.ncbi.nlm.nih.gov/articles/PMC7329192/) have monomorphic workers. Allow modest variation between individuals. Represent scouting, foraging, defense and nursing through behavior on the same species rig. Do not invent a giant-headed soldier, a miniature nurse or a permanent scout caste. In the black garden ant study, workers outside the nest were slightly larger on average. Size alone should never identify a job.

### Black garden ant · *Lasius niger*

- **Shape and finish.** Check [worker 11-32](https://biomedisa.info/antscan/specimen/1492) against the [BWARS identification notes](https://bwars.com/index.php/ant/formicidae/formicinae/lasius-niger). Give it a single waist segment. Keep dark brown in the shell even where it reads black. Put fine upright hairs on the long first antennal segments and tibiae, dense short hairs on the face just above the jaws. Inspect under raking light. Verify species IDs on garden photographs because *L. platythorax* looks similar.
- **Motion cue.** [Filmed foragers](https://pmc.ncbi.nlm.nih.gov/articles/PMC3130237/) walked faster and straighter when route experience and trail pheromone agreed. Test one searching approach and one assured return. Derive playback from ground speed. The experiment does not supply a six-foot animation cycle.
- **Hold for feedback.** A [winged female, a queen after wing loss and a smaller winged male](https://www.nhm.ac.uk/discover/when-why-winged-ants-swarm-nuptial-flight.html) belong in a future flight and founding sequence. Wing loss is a state change. The queen needs her [own deeper middle body](https://bwars.com/sites/default/files/diary_downloads/2561_Seifert%20Lasius%201992.pdf).

### European red ant · *Myrmica rubra*

- **Shape and finish.** Check [worker 10-19](https://biomedisa.info/antscan/specimen/1098). Match the [two waist segments, varied reddish brown, strongly sculpted head and middle body, glossier rear and fine hairs](https://ask.ifas.ufl.edu/publication/IN746). Leave a smooth patch between the short rear-facing spines. Curve the long first antennal segments gently at their bases. Let the first waist node slope toward the second. Compare with [BWARS](https://bwars.com/node/1404).
- **Motion cue.** Show individual departures near an entrance and workers gathering unevenly. [A second opening delayed recruitment under specific laboratory conditions](https://pmc.ncbi.nlm.nih.gov/articles/PMC7062076/). Show this only when the simulation produces it. Avoid an innate slow walk penalty.
- **Hold for feedback.** [Queens and males](https://bwars.com/node/1404) need separate studies. A [small parasitic queen morph documented in Finnish populations](https://pubmed.ncbi.nlm.nih.gov/25809499/) warrants a research flag only. Never present it as a minor worker.

Treat all scan poses as preserved anatomy. Establish color from live reference and measure stance, speed, turn, antennal sweeps and load contact from calibrated footage before final acceptance.

## Later candidates · all on hold for Sam’s approval

Start only after feedback on both starter workers. These five entries are a research shortlist. They carry no production, roster or purchase commitment. Each ID below matches the [Antscan specimen index](https://www.antscan.info/species-list-scans) used by the atlas. Scan labels identify individual specimens. They cannot establish living color, gait or occupation.

| Candidate | Body forms to compare | Action to study and what still needs evidence |
| --- | --- | --- |
| Red harvester · *Pogonomyrmex barbatus* | One worker body first. Compare [14-17](https://doi.org/10.35097/bwtcnm038mxfu4y2) and [15-48](https://doi.org/10.35097/4p19sh2wh9x2ym8e) for variation. | Carry a seed, patrol and clear the entrance. [Marked workers switched tasks](https://web.stanford.edu/~dmgordon/old2/Gordon1989DynamicsHQ.pdf), so use the same worker for several jobs. Keep this dry-habitat candidate distinct from the European red starter. |
| Bullet ant · *Paraponera clavata* | [Worker GAGA-M-1](https://doi.org/10.35097/6gbg0jt2ksr74tfc) and [queen L-5](https://doi.org/10.35097/k9wdbph5ayakehfc). | Study a [nectar handoff on the return from a distant source](https://pubmed.ncbi.nlm.nih.gov/28313225/). Both participants are workers. Reserve for a tropical setting. |
| Leafcutter · *Atta sexdens* | Compare worker size and head proportions. [24-27](https://doi.org/10.35097/75sscwfdze1u0ah8) and [24-28](https://doi.org/10.35097/2ccvdp0vahgh97ve) are labeled only as workers. | [Gardeners, foragers, waste removers and soldiers differ in anatomy and activity](https://pubmed.ncbi.nlm.nih.gov/42284730/). Measure head widths and obtain task footage before assigning any scan to a role. Test cutting, carrying and preparing fragments for fungus separately. |
| Door-head ant · *Colobopsis truncata* | [Minor 11-08](https://doi.org/10.35097/vuc32hzjeusz85vp), [major 11-10](https://doi.org/10.35097/qub0ptc007rckzpd), [winged queen 11-12](https://doi.org/10.35097/5jzdnskezgsb9v3m). | Fit the major’s flattened head to a cavity. [Entrance blocking is documented](https://pmc.ncbi.nlm.nih.gov/articles/PMC12671993/). Check how the ant backs away to admit nestmates before animating the exchange. |
| Big-headed ant · *Pheidole aberrans* | [Major 20-47](https://doi.org/10.35097/e74wwuz94grj5yrm) and [minor 20-48](https://doi.org/10.35097/bmhdx103pdt3bh2m). | [The species record identifies both worker forms](https://www.antweb.org/description.do?genus=pheidole&rank=species&species=aberrans). Compare head clearance through the same opening. Verify duties in this species before assigning a major to defense. |

All five candidates remain at reference stage with no game geometry, motion, tests or approval. This list covers proposed game candidates. The wider [Antscan index](https://www.antscan.info/species-list-scans) is a discovery tool. It contains multiple records per species and cannot establish a full list of living species or their castes. Check the source, attribution and rights of each reference before reuse.
