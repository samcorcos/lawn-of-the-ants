# The flowerpot test

**Parked until the opening works.** The next playtest should show whether a player can leave the colony running, take over one worker and change the colony’s prospects after seeing Red. Engine comparisons, asset generation and GPU jobs can wait.

**When graphics resume.** Keep the deterministic Rust world and author portable art in Blender. Try Three.js in the existing desktop browser game before committing to a production renderer. Bevy remains the native Rust candidate. Compare Unreal on the same assets if live lighting, dense geometry or artist iteration falls short. Use the engine for graphics. Keep colony movement, visibility and combat in Rust.

## The world and the overlay

The visual target is **a nature documentary you can control**. Judge the same stretch of live play twice, with the tactical overlay hidden and visible. The camera, simulation and fog of war must agree in both views.

**Visual benchmark.** Aim for the ant-scale realism of [Tower Five’s Empire of the Ants](https://www.microids.com/empire-of-the-ants-how-tower-five-studio-created-photorealistic-graphics/) during ordinary play. Study how photographed terrain, scanned debris and articulated insects share a scale and a light source. Use original workers, habitats and interface art. Keep the world convincing when every order cue disappears. Restore a restrained augmented-reality layer that makes the next decision easier to see.

**Habitat references.** Try generating original, ant-height habitat studies with Gemini (including Omni if available) before arranging a photo shoot. Ask for the same soil, roots and pebbles under diffuse and raking light, with a known worker length for scale. Save the model, generation settings, source rights and intended use. Check anatomy against specimens and measure scale against real references. A convincing image can guide the look. It cannot establish geometry, biological facts or consistency across viewpoints.

For playable ground, separate surface color from shadows. Test [the proposed soil sample](https://github.com/samcorcos/lawn-of-the-ants/pull/108) under changing light before authoring more. Repeated stones, painted shadows or sliding contact points are reasons to revise it. Use measured or scanned geometry where parallax matters. Budget close-up geometry by the silhouette a player can actually see, with simpler workers at colony scale.

**The world.** Make the soil, food and insects convincing in motion. Start with a hybrid scene. Use photographic or pre-rendered detail for stable ground and distant clutter. Give the pot lip, arching leaves and other surfaces real depth where a worker climbs, passes beneath them or casts a moving shadow. Use articulated 3D ants and carried loads up close. Match grain size, light direction, focus and contact shadows. If the camera tilt exposes a flat cutout, give that object depth. A fixed overhead prototype can test the look before the full camera transition works.

**The overlay.** Draw a slim luminous ring beneath a selected worker. Keep the leg tips visible. Frame harvestable food with separated arcs so players can see its texture and distinguish it by shape as well as color. Keep the glow on the interface. Show paths when issuing orders and danger where the player can respond. When a rival disappears under cover, drop the live marker. A dated sighting may remain at the last observed location. Never animate a guess as if it were a live track.

**The atlas.** Simplify toward a 2D map as the camera rises. A real place could use licensed aerial imagery for context. Its geography must never reveal a hidden enemy or food source. Preserve the flowerpot, the bend, the selected worker and the route back to Home. Follow the [camera contract](../ARCHITECTURE.md#camera-contract) for controls and visibility.

**The test.** Follow a loaded worker through a busy crossing. Hide the overlay mid-stride. Look for floating feet, a load that slips through the head or mismatched shadows. Restore it without losing the selection or issuing a command. Can an unfamiliar player point out the selected worker, the remaining food and the last place Red was actually seen, then turn a crew around in time? Repeat at tactical scale and after returning from the atlas. Record visual defects and mistaken orders separately. A cinematic can establish the target. Only the playable scene can pass.

## What the renderer needs to prove

A local December 2026 trial compared the same provisional worker at 1, 32 and 512 visible ants in Three.js, Babylon.js and PlayCanvas. All three drew the crowd in an isolated WebGL 2 scene. The same angular legs and glossy shell were apparent across the close-ups. Only Three.js was also exercised inside the live backyard, including switching back to the original view with the game paused. That experiment still uses flat food and landmark imagery. It establishes neither final quality nor a production frame budget.

Invest next in one loaded black worker and one red rival. Use the [Antscan collection](https://www.nature.com/articles/s41592-026-03005-0) for proportions after checking specimen rights and attribution. Use live observations for gait and color. Bake the rig’s motion for [glTF](https://docs.blender.org/manual/en/5.2/addons/scene_gltf2.html) and verify foot contact again after export. Set the soil’s physical scale before judging texture resolution. A 4 mm ant covers only 26 texture pixels on [a 66.1 px/cm scan](https://polyhaven.com/a/gravelly_sand). A 4096 px patch spanning 8 cm gives it about 205. Mix local grain with larger-scale variation.

## Why a polished still can fail

The key shot follows a worker carrying a sticky amber droplet across the chipped rim of a terracotta pot. A blade of grass bends overhead. Its shadow crosses the ant. As the camera lifts we see the route that ant created and another colony approaching the fork. At atlas scale the pot is still recognizable and the original ant remains selected.

Build a tiny scene we would put in a trailer. No procedural stand-in earns a visual pass. Gray boxes are welcome for a movement test and must be labeled accordingly. Freeze the reference camera, geometry, lighting, scale and seed before comparing changes. Keep a neutral studio view so dramatic light cannot conceal a broken asset.

1. **References.** Collect rights-cleared macro photographs of the chosen species in side, top and three-quarter views. Record actual measurements, leg attachment, antenna bends and gait observations. Generate an original art direction sheet separately. Have biology review anatomy before rigging. Never derive zoology from an AI image.
2. **Asset.** Model an anatomically convincing ant with a distinct waist, jointed appendages, feet, antennae and visible load contact. Build a deformable rig and smaller screen-space variants. At macro distance inspect contact, sliding, antenna intersections and gait on the rim. Use normal and roughness maps for detail below the silhouette. Verify authored geometry and exported tangents under a moving light.
3. **Materials and light.** Break up the cuticle's specular response with fine surface detail. Compare soil, waxy vegetation, porous ceramic and the wet load under overcast and raking sunlight. Maintain consistent world scale, restrained exposure, contact shadows and indirect fill. Keep shallow focus out of the tactical plane. Test gray material, shadow-only, normals, roughness and final color views. Fix the failing component before grading.
4. **Readability.** At RTS distance quiet the ground contrast. Simplify small occluders and preserve loads, motion and selection cues. Blind-test colony ownership, direction, route congestion and a worker carrying food without color alone. Record the number of wrong choices. Check camera motion and recovery as well as static framing.
5. **Cost.** Use instancing for shared static details. Benchmark animated workers separately. Test near rigs, mid-distance shared animation and distant aggregation without changing the simulation. Measure draw calls, CPU and GPU time, memory and frame-time tails on the M3 Max. Reuse the same captured movement across variants. Never let a camera switch change who wins.

## Give Astra a bounded assignment

Use three named fixtures: rim (one ant), fork (32 interleaved workers) and lawn (512 visible workers plus out-of-view traffic). Capture identical start and end poses and a 12-second real-input traversal through the three views. Include 1440×900 and 1920×1080, near and far, with and without UI. Record scene revision, reference, camera, renderer backend and build. Capture dropped frames and unstable shadows during movement. No offline substitute for a missing live frame.

Example brief: “Reproduce the foot slide in rim from ticks 40–80. Track planted feet relative to the surface. Compare the original and revised shot, same camera and lighting. Change only the contact solve. Return motion evidence and frame cost. If the artifact is in the rig, report the joint and stop tuning the shader.”

Require independent comparison against an approved art target and the prior live build. Ask what looks fabricated first. Rank silhouette, contact, material scale, lighting, temporal stability, selection and input response separately. A failure on any one requires a targeted pass. A beautiful macro close-up never outweighs an unreadable tactical view. First performance hypothesis is p95 frame time at most 16.7 ms at 1080p after warm-up. Measure while continuously zooming. Have five unfamiliar players try to follow their worker back from the atlas. Aim for four successes without coaching.

## When to change technology

- Poor silhouette or leg motion in both Blender and live output calls for asset or animation work.
- Good Blender output with poor live output calls for isolating mesh export, material, lighting, antialiasing or shadow mismatch. Compare the same authored shot in Unreal only for a specific unresolved engine limitation. Compare artist iteration time, Mac support, integration cost, licensing for public distribution and scene performance. Keep proprietary engine files outside any public Rust distribution until reviewed.
- If footing is the problem, begin with sampled terrain, an authored gait and local inverse kinematics. If large falling objects become gameplay decisions, test a narrow collision query or solver separately. Cosmetic debris may use client physics. Record authoritative consequences in core. Never simulate every joint of every ant as a rigid body to make a crowd look real.
- If the rival is weak, collect an actual human exploit and turn it into a held-out replay. Budget optimization around the decisions humans punish. Frame rate, tournament wins and believable behavior are separate gates.

## Research

[OpenAI's Astra game development case study](https://developers.openai.com/blog/how-to-build-games-with-astra) describes reference images, named test scenes, control-path checks, renderer counters and isolated effects comparisons. It is a production method, not a guarantee of art quality. [Blizzard on RTS map art](https://news.blizzard.com/en-gb/article/20097658/mapmaking-best-practices-in-art-and-performance) prioritizes readable units and restrained terrain. [Bevy PBR](https://bevy.org/examples/3d-rendering/pbr/) and [automatic instancing](https://bevy.org/examples/shaders/automatic-instancing/) establish starting capabilities, not performance for rigged insects. [Blender Principled BSDF](https://docs.blender.org/manual/en/latest/render/shader_nodes/shader/principled.html) provides a consistent material reference. Check [Epic's Mac feature matrix](https://dev.epicgames.com/documentation/en-us/unreal-engine/macos-development-requirements-for-unreal-engine) before choosing an Unreal feature on Apple Silicon. No live renderer comparison has been run yet.
