# The overhead camera

The [planter scene](https://github.com/samcorcos/lawn-of-the-ants/blob/c8ca138/assets/references/planters/planters-tactical-rts.jpg) is the visual target for **playing**. Test the angle, colony silhouettes, contact shadows, leg movement and amber returns while issuing orders. The reference contributes no pixels or measurements to the build.

From the repository root, run `python3 crates/grass/build.py --tactical` and open `crates/grass/target/tactical.html`. No server or online account is required. Start First light and press **1** to contest the clover. **R** frames the ordered trail from nest to food. **V** hides or restores the markings. **Z** follows the scout or returns to the whole meadow. Try switching food while paused. The sidebar still controls crews and brood. The standard build keeps its existing renderer. In the [five-mission campaign](https://github.com/samcorcos/lawn-of-the-ants/pull/26), use the campaign builder's `--tactical` flag to use this camera in the first three missions. The two backyard missions and the separate skirmish reuse the articulated workers over their own terrain. A resumed race restores its trail camera and markings.

## What runs live

The same 30 Hz Rust world controls both colonies, stock, trips, load and result. [swarm.js](swarm.js) shares heads, limbs and cargo across two worker profiles. Each visible colony takes two [instanced draws](https://developer.mozilla.org/en-US/docs/Web/API/WebGL2RenderingContext/drawElementsInstanced), one for shadows and one for bodies. One pose table drives 3D joints, antennae, jaw cargo, worker orientation and stance. The game stride is stretched for the speed of the scout. It differs from the [measured worker study](https://github.com/samcorcos/lawn-of-the-ants/tree/eb5777e/assets/worker). Each seat has room for 32 workers here. Nurses are below ground. A browser without WebGL 2 uses Canvas workers. Append `?canvas=1` to compare.

The [anatomy review](https://github.com/samcorcos/lawn-of-the-ants/issues/69) motivated the paired propodeal spines and two waist nodes of the red worker. Compare [Myrmica rubra 10-19](https://biomedisa.info/antscan/specimen/1098) with [Lasius niger 11-32](https://biomedisa.info/antscan/specimen/1492). The narrower, shifted abdomen is an artistic choice to make the waist legible from above. The profiles are hand-built. The preserved poses cannot establish live colors, gait or relative dimensions. Both use the same head capsule and walk. Their eye profiles, waist segments and rear silhouettes differ. Canvas workers retain the older drawing.

The overhead view fixes the camera angle. Cycles renders a 3600 × 2400 environment once and supplies three matching patches of ground where the fly, plum and caterpillar can run out. Nectar refills on the standing clover. The runtime pans and scales this surface and replaces empty areas from actual stock. The meadow now dims the direct light on a worker under a leaf. The floor cannot yet occlude feet or reveal a new side of an object. A scout resting on the dark entrance is hard to see with markings off.

All four JPEGs are original runtime assets under the repository’s [art terms](../../../LICENSE-ART). The local Python source builds the geometry, materials and lighting. No external textures are needed. To rebuild from this directory with Blender 5.3 and Cycles, run

```sh
blender --background --factory-startup --disable-autoexec --python-exit-code 2 --python scene.py -- --samples 16 --save
blender --background --factory-startup --disable-autoexec --python-exit-code 2 --python scene.py -- --samples 10 --empty
```

Inspect the four JPEGs in `target/` together at both zoom levels before replacing the shipped textures. Keep intermediate Blender files and test captures local.

## Light and movement at the entrance

A black worker used to disappear against the black opening at its destination. Each nest now has a patch of lit ground in front of the tunnel. The two seeded patches are painted below the ants, trail marks and selection rings. Delivery coordinates stay fixed. The recess is painted, so a crossing worker can still appear to walk over a hole.

Against 7ddbc1f at 1440 × 900 with marks off, the average absolute difference in luma between opaque black worker pixels and the surface beneath them rose from 38 to 120 at 1× and 38 to 103 at 2.25×. These are just nine and seven isolated appearances within 17 world units of home. The same 32.5 seconds sampled every half second with marks off and on preserved the public state and the worker layer checksum. This checks what was drawn. Human recognition and performance on slower devices remain open.

To inspect, start the tactical build, toggle V and press 1. Zoom with Z at nine seconds, inspect the scout near home at twelve and compare the red entrance around twenty-two seconds. Repeat with marks on. Check especially for a circular seam when the ground is empty.

In the [red worker photo](https://commons.wikimedia.org/wiki/File:Myrmica_rubra_1.jpg), the head and abdomen are much darker than the middle and the legs pick up amber light. In the [black worker photo](https://commons.wikimedia.org/wiki/File:Lasius_Niger.jpg), tiny hairs interrupt the bright rim of the shell. The live models still have pointed feet and a smooth, regular highlight. The angles and light differ, so these are visual cues rather than measured colors.

At scout distance the earlier soft black patch followed the abdomen like an extra body segment. The mesh now casts its own shadow with a smaller contact patch. It projects at 78% of the full height to keep the shadow close at this scale. The red head and abdomen are darker. A cool sky reflection remains when a leaf blocks the sun.

Each foot has a short soft shadow between the ankle and toe. This shadow stays under the foot as it turns and fades as it lifts. The existing shadow pass draws all six patches, so adding them costs twelve triangles per visible worker and no extra draw calls. This approximates contact on a flat surface. Feet still cannot follow individual soil grains.

Blender traces the fixed sun from six scene units above the floor, mounds and pot. Run the following command from this folder and inspect `target/sunlight.r8` before replacing the runtime copy. It contains 300 × 200 unsigned bytes in screen order. Each texel averages 16 rays. Both passes sample the same location on the ant. Depletable food is excluded. The backyard uses its own terrain and receives no meadow shading.

```sh
blender --background --factory-startup --disable-autoexec --python-exit-code 2 --python sunlight.py
```

[WorkerTransit](../transit.js) bridges the instant transfer between the resting ring and nest entrance, and turns loaded ants over several ticks. Drawing, worker focus and trail selection use the same poses. Resource updates, trips, scout orders and replays use the original simulation. A delivered worker can still be walking to its resting place. Workers can overlap at the entrance. The display steps each tick even during slow repaints. Reloading mid-transition restores the simulation pose.

Run `node ../transit.cjs` with the WASM target installed. In the opening clover run, the largest single-tick worker displacement fell from 40.26 to 5.40 world pixels. Across 36 sharp loaded turns the largest antenna tip step fell from 40.87 to 18.95. These checks measure motion continuity, not biological accuracy.

## Shape, reflections and sensing

The [two worker scans](https://github.com/samcorcos/lawn-of-the-ants/pull/30) informed how far each eye extends beyond the cheek. The head is still a hand-built approximation. The black worker has a flatter eye and an upright waist scale. The red has two unequal nodes, a darker head and abdomen, and a brighter middle. There is one specimen per species. The colors are art choices. The enlarged inspection view still shows facets and simplified leg joints.

Antennae reach at different times, pause, and turn slightly toward nearby visible workers. The two feelers stay closer to the body when carrying food. These poses use observed movement and game time. They reveal no hidden contacts and never issue orders. Reduced motion holds the pose steady. From this directory run the checks below.

```sh
node anatomy.cjs
node antennae.cjs
node support.cjs --metal
node sunlight.cjs --metal
node cuticle.cjs --metal
```

The support test renders both worker profiles at 1× and 2.25× with and without the six foot patches. It checks for added opacity around planted feet and its disappearance at peak lift. The light test checks pan stability and the neutral fallback. The last test draws fixed poses over sunny ground and shade at two magnifications, with empty jaws and two kinds of cargo. Optionally supply another local swarm.js as the first argument for a comparison. The generated plate goes to the Grass target directory. Pixel contrast cannot validate identification by people. Black workers can still disappear against dark soil. The light map is fixed. Wind and moving leaf shadows remain open.

## Verify actual play

Install Playwright and Chromium for the test runner. From `crates/grass`, run `node tactical/measure.cjs target/tactical.html --perf`. On Apple Silicon, set `CHROMIUM_PATH` to a local Chrome binary and add `--metal`. Check the renderer name in the JSON report. Camera and display parity use a controlled clock. Performance uses a separate browser session, three seconds of warm-up and twelve seconds of real time with eight camera switches.

Run `node tactical/silhouette.cjs` to compare rear outlines without color or shadows. At a 1200 × 800 buffer, 33 opaque pixels differed at 1× and 163 at 2.25× on the test machine, up from zero in both views at b71911a. This checks a stationary pose. It cannot show that humans can spot the difference in motion.

Run `node tactical/restore_error.cjs` to check Canvas fallback after shader and buffer failures and a subsequent return to 3D. Run `node tactical/camera.cjs` to check paused switches to each of the four routes with touch and mouse. Use `node tactical/depletion.cjs` to see the fly, caterpillar and plum run out and return in Nightfall. The test reads an isolated copy of each area to keep pixel readback from switching the live drawing backend.

Six scripted runs compare 720 observation values at 77 checkpoints. The first mission ends at 37.9 seconds with 28 sugar, 4 protein and one brood. Measurements below are milliseconds between browser animation callbacks on Chrome 159 with Apple M3 Max via ANGLE Metal, device scale 1.

| Window | Actual field | WebGL median | WebGL p95 | Canvas p95 |
| --- | --- | ---: | ---: | ---: |
| 1440 × 900 | 1075 × 717 | 16.7 | 18.2 | 18.5 |
| 1920 × 1080 | 1368 × 912 | 16.7 | 18.1 | 18.7 |

Both workers now have a bowed upper leg, a narrower knee transition and a flared ankle. The shader corrects the surface normals as the limb stretches. This changes the mesh around each joint while leaving the foot targets alone. At the normal overhead distance, the visible difference is subtle. The close-up [photo comparison](https://github.com/samcorcos/lawn-of-the-ants/blob/8284653/assets/worker/production.md) still rules out using the offline studies as a realism standard.

The 16.7 ms target is still open. The longest observed WebGL callback interval was 65.2 ms. Other work ran on the machine during this test. Frame intervals include browser scheduling and are insufficient to assign cost to the GPU. Require a full-size field and separate CPU and GPU timings before accepting performance.

## Foot contact during play

Run `node tactical/stance.cjs` from `crates/grass` after building. The test drives the scout through two reversals, pauses, finds the fly and follows the first recruited forager. It repeats the steering sequence at 2.25× and checks that both camera settings yield identical world coordinates. The only change to the in-memory page source reads each leg’s gait phase before it wraps. The six toe positions come from the real WebGL upload. The test writes one JSON array per ant under `target/stance/` for [independent measurement](https://github.com/samcorcos/lawn-of-the-ants/issues/87).

| e20ac53, 303 samples per ant | Straight contacts | Worst straight slip | Turn contacts | Worst turn slip | Turn steps with a measurable contact |
| --- | ---: | ---: | ---: | ---: | ---: |
| Scout | 93 | 0.0044 px | 6 | 29.41 px at tick 25 | 2 of 10 |
| Forager | 171 | 0.0029 px | 21 | 12.57 px at tick 187 | 7 of 13 |

One contact is one toe planted across consecutive game ticks in the same stance. Counts exclude still poses, gait resets and a forced gap at tick 300. During 57 scout comparisons both endpoints were grounded but a whole swing passed between them. A heading change over 0.0001 radians counts as a turn. All distances are world pixels, with six per model unit.

Straight travel holds up on this route. The scout still slides a planted foot during its first reversal. Check how many turns remain measurable and the largest jump of any toe, including lifted toes and changes of gait. Skipping every contact during a pivot can make slip look good while the ant still snaps around.

## Moving from this view to the reference

1. Frame the original nest, returning carrier and fork in one shot. Match the reference’s approximate screen size by framing the trail. Keep both colonies at the same physical scale. Ask five new players to point to the carrier, destination and rival within three seconds with marks hidden. Check grayscale and motion separately.
2. Export one small terrain section first. Use a low-detail collision surface, baked normal and roughness maps, and [Bevy lightmaps](https://bevy.org/examples/3d-rendering/lightmaps/) for static indirect light. Keep the sun, grass shadows and moving ants dynamic. Compare the same camera under a blade and over a nest lip. Reject floating feet, flat-looking cargo, silhouette shimmer and harsh changes of detail during zoom.
3. Share meshes and materials across distant workers using [instancing](https://bevy.org/examples/shaders/automatic-instancing/). Reserve near-camera skinning and foot placement for legible joints. Replay the same orders in the [one, 32 and 512 worker scenes](../../../docs/rendering.md). Test a return to the same selected ant from the atlas before declaring the scale transition ready. The renderer consumes snapshots only. Leave the simulation independent of visual contact and shadows.
