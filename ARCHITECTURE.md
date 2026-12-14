# One Rust world, three ways to see it

Borrow the separation of responsibilities from [Legatum](https://github.com/samcorcos/legatum/blob/master/ARCHITECTURE.md). This is a real-time simulation. Inputs commit at ticks. Rendering, inference latency, worker count and camera position must never determine outcomes.

## First playable test

Test steering, worker orders, terrain and rival sightings in [one desktop match](docs/research/first-encounter.md). Competition belongs on the first trail, before the 3D scale demonstration. The [Long Trail draft](https://github.com/samcorcos/lawn-of-the-ants/pull/98) has its own 30 Hz Rust world and replay format. Keep its saves separate from the campaign while [#96](https://github.com/samcorcos/lawn-of-the-ants/issues/96#issuecomment-7683536341) is under revision.

## Earlier experiments

These limits describe the individual experiments below.

- `lawn-core` owns the deterministic two-route experiment. One call advances one second of experimental time. Integer scent, a ring of scheduled returns and a closed interval of unavailability with an exclusive end. No clock, rendering, dependencies, I/O or thread creation.
- `lawn-ai` receives only the last observable returns and cumulative totals. It picks the same orders a player could issue. No world access.
- `lawn-sim` assigns independent trials to CPU threads, generates reproducible interruptions by seed, sums integer deliveries and times the batch. See [evidence](docs/evidence.md). There is no opponent, pathfinding, network session or renderer yet.

## Next boundaries

Keep one rules implementation. Add a session for both native headless runs and live play. Order input carries seat, sequence and intended tick. Validate against the relevant filtered view, resolve simultaneous contention without seat-order advantage, then emit filtered world deltas, outcomes and explanation events. Serialize rules version, scenario, initial seed, accepted commands and periodic canonical state hashes. Reject incompatible tapes explicitly. Pin small replays and update documentation with every rule change. Never hash unordered traversal or raw memory. Derive independent random streams by stable event identity.

Start with discrete patches, entrances and trail edges plus stable ant IDs. Give a selected ant a fixed-point location on a traversable surface and local steering orders. Benchmark contiguous arrays and spatial bins before richer pathfinding. Use lower-frequency planning than movement. Measure real workloads before making a distant colony cheaper. Any aggregate model must be driven by world conditions, conserve workers, resources and travel time, and produce the same outcomes regardless of who is watching. Keep distant aggregation out of competitive play until equivalence is tested.

## Camera contract

Prototype a Rust client with Bevy as a candidate, isolated from the rules workspace until validated. Use one camera target and a common world coordinate system. Do a raw renderer comparison only if profiling exposes a constraint. Optimize only for desktop for now, including the desktop browser playtest. Prioritize keyboard and mouse, desktop legibility and frame times. Defer phone layouts, touch controls and mobile testing.

| Scale | Action | Rendering and information |
|---|---|---|
| Macro follow | Steer a worker, inspect a load, lead a route | Perspective camera just above the grass. Show articulated legs meeting terrain, antennae, small loads, translucent cuticle highlights and physical scale references. Depth of field stays outside the interaction plane |
| Tactical RTS | Assign traffic, redirect, anticipate an incursion | Raise and tilt the same camera. Preserve the cursor anchor. Use instancing, simpler rigs at distance, occluder fading and readable selection silhouettes. Use response, clarity and animation timing as the quality bar |
| Strategic atlas | Set policies, choose founders, compare threatened mission branches | Blend toward orthographic 2D. Project visible paths as flow lines, encode magnitude by width, certainty by pattern, age by fading. Show abandoned routes, named nests, founding years, descendants and the original home |

Pin the flowerpot and trail junction through the transition. Zoom back into a threatened line by selecting its marker. Show last sighting for a missing worker. The map may summarize only information its seat already knows. Provide reduced motion, non-color cues, mouse and keyboard navigation. Keep cinematic effects optional. Test at 1440×900 and 1920×1080 with live, crowded scenes. Initial targets on a documented reference machine are 60 fps and local selection feedback by the next rendered frame. Record p95 frame time, visibility of carrying status, mistaken selections and camera recovery time. A beautiful offline still cannot pass this gate.

Build one original, anatomically reviewed worker asset and one patch of ground before scaling production. Compare a live shot with an offline reference from the same angle. Colab can run bounded Blender reference renders and baking jobs with approved, self-contained assets. Estimate cost, check usage, verify outputs and shut down. Never upload the private repo, credentials or player data. No unattended GPU work by default. A local Gemini CLI is optional, independent of the Colab runtime.

## Competence and performance

[Legatum's AI findings](https://github.com/samcorcos/legatum/blob/master/docs/ai-competitiveness.md) show why self-play can miss a bad opponent. Keep a frozen previous build and separately authored rush, greedy expansion, reroute and mission-race policies. Extract exploitable decisions from human replays. Measure resource waste, time to recover, unused opportunities, progress at defeat and how soon a winner becomes predictable. Compare difficulty through better decisions under fixed evaluation budgets, identical visibility, legal actions, income and input rate. Test that changing a hidden rival cannot affect a policy given the same observation history.

Start with scripted policies and bounded lookahead over plausible observations. Build shared benchmarks before learning models. Separate tuning seeds from held-out maps. Mirror starting seats with identical environmental events. Report paired outcomes, draws, uncertainty by map seed and matchup, not a pooled leaderboard alone. Flag a strategy consistently beating all alternatives. Inspect replay examples before changing numbers. Measure player comprehension and voluntary retries separately. Simulation cannot tell us whether a loss was fun.

Parallelize matches before a single match. Capture commit, build, CPU, threads, seed range, scenario, peak memory, throughput per core-hour and tick latency distribution. Run five warmed repetitions. Investigate a repeatable 10% slowdown on like hardware. Add sparse, jammed and many-nest fixtures as each becomes playable. Avoid GPU inference in the rules path and wall-clock search cutoffs.

## Multiplayer from the start

Target authoritative sessions with client prediction limited initially to feedback and camera motion. Do not send omniscient state to clients. Send a per-seat snapshot plus filtered deltas. Validate identity, ownership, visibility, timing, quotas and duplicate sequence numbers. Record the canonical accepted order. Schedule simultaneous mission completions at the same tick. A reconnect resumes from an authorized snapshot. Test delay, loss, reordering, duplicate orders, stale selections, replay and hidden-state equivalence. Keep actual server deployment, accounts and billing outside the prototype. A lobby checks species ownership. The engine and AI know only the species rules.
