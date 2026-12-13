# Skirmish · The race for the planters

**Can you spot red changing course in time to save a delivery?** Steer one scout and direct your foragers in a standalone race. Both colonies take food from the same patches. Win by raising three broods and stocking 70 sugar and 12 protein before red within five game minutes. Twenty seconds at zero sugar ends a colony. The contest is over pickups and settlement. There is no damage, fighting or territory capture.

## Open the trial

From `prototypes/yard` with Python 3 and current stable Rust, build the offline pages.

```sh
rustup target add wasm32-unknown-unknown
python3 build.py
```

Open `target/skirmish.html` in a desktop browser. Both sides wait for your first order. A new race draws a numbered yard. **Retry** repeats it. **New yard** offers another layout or a number from 1 to 999999. Use `?yard=8` to replay the original fixed race (seed 7). For the regular opponent on that terrain open `target/planters.html?planter=7`. The trial keeps its own local win count. It does not advance the campaign or record campaign replays.

For articulated workers, supply a local copy of [swarm.js from Grass #18](https://github.com/samcorcos/lawn-of-the-ants/blob/8adbb77/crates/grass/tactical/swarm.js) and rebuild.

```sh
python3 build.py --swarm ../../crates/grass/tactical/swarm.js
```

Both builds write the same file. With the [campaign build](https://github.com/samcorcos/lawn-of-the-ants/pull/26) the same race opens directly from **Backyard skirmish**. Press **M** for the live map and **Menu → Back to campaign** to leave without overwriting a mission. In the updated campaign **Save & leave** also lets you resume one numbered yard. The five practice decisions never overwrite it. The default uses Canvas. The optional build draws live WebGL 2 workers over a 2D field and falls back to Canvas if necessary. Append `?canvas=1` to compare. Terrain, shadows and footing do not simulate a fully 3D world.

## Take over a race

Choose **New yard** (or **Menu** inside the campaign) and select a practice start at 0:18 or 0:28. You can also open `target/decision-1.html` or `target/decision-2.html`, or append `?decision=1` or `?decision=2` to the standalone skirmish URL.

Both races pause with the south planter available. Look at the pantry, the distance to food and the age of each sighting. Is a shorter route worth sending three workers, ten sugar and four protein? Use **Found here** or give another order, then **Space**. You control the rest of the race. **Retry** returns to the decision. These runs leave the win count and campaign untouched.

The openings replay ordinary inputs under fog. There are no later orders or prescribed solutions. Run `node decision.test-browser.cjs` after building to check the handover and retries against a separate copy of the simulation. Read the [paired study and outcomes](found_choice.md) after playing.

Four further starts put a decision about red traffic directly in your hands.

- **Red carrier** · `target/decision-3.html` or `?decision=3`. Three red ants are visible. One has a load. Send your scout after it with **L** or stay on the food. [Tracking results](shadow_study.md).
- **Contested trails** · `target/decision-4.html` or `?decision=4`. Red is at both southern food sources. Your next brood is already on the way. Try selecting the returning workers and ask what your pantry will need after their current loads arrive. [Pressure test](pressure.md).
- **Split the trail** · `target/decision-5.html` or `?decision=5`. A red worker passes Fly 11. Decide how much sugar collection you can spare for protein. [Timing test](pressure.md#split-the-trail).
- **Two carriers** · `target/decision-6.html` or `?decision=6`. At 0:53, two loaded ants are leaving in different directions. Right-click one to follow it or left-click the plum to gather. [Compare the next 15 seconds](shadow_study.md#two-carriers).

## Play a first race

1. **Find sugar.** Click clover to lead a run. The first delivery calls up to two workers. To keep exploring instead, right-click food, Shift-click or use **+** to assign one worker. If everyone is busy this can pull one from the largest other crew. **−** recalls one.
2. **Find protein.** Hold **WASD** or click open ground. Steering skirts known food. Click a patch or **↗** to collect deliberately. The scout finishes carrying before taking its next trip. Gold circles mark sugar and pink diamonds mark protein. Hollow marks show old reports.
3. **Watch for red.** A chevron shows facing. A double mark signals a rival near visible, stocked food on a route you are using. Marks disappear at the edge of sight. Waiting for a second sighting can save an unnecessary retreat or cost you the last load.
4. **Redirect a trail.** Click a working ant between patches or press **Q** to cycle staffed trails. The rings identify the crew. Use **[** and **]** or the count buttons to choose how many to move. Hover over a patch to preview both crew counts. Click the patch or its name to transfer that many assignments. **X** recalls that many instead. **Esc** cancels outstanding changes. A direct **+** or **−** also interrupts. Already issued orders stand and loaded workers finish their trips.
5. **Grow or expand.** **B** commits 8 sugar, 6 protein and a nurse for 12 seconds. Two more workers increase upkeep. A daughter can shorten return trips. The march ties up three workers and costs 10 sugar and 4 protein. Keep 6 sugar in reserve. Inspect discovered sites with **1** and **2** and use the founding button to depart. Lose the race to the site and the provisions are gone. Both entrances share supplies. You can win from home.

**Move several trails.** Drag a box around working ants or press **Shift+Q** for all working trails on screen. The rings show everyone on each selected trail. Check the worker count before clicking or right-clicking a patch. A selected destination keeps its own crew. **X** recalls all selected crews. The same half-second delay applies across the whole group. Red numbers on a busy food label count only rivals actually seen near that food.

**Plan a scouting route.** Hold **Shift** while clicking open ground for up to eight waiting stops. The numbered route can cross fog. Queuing a stop reveals nothing about it. The scout finishes its current trip first. Each stop behaves like a click at the time it is issued. If you have since discovered food there, the scout may collect it and return before continuing. Shift-clicking known food still assigns a worker.

Take over with WASD or an ordinary scout click. **Esc** cancels a crew operation first if one is active, then clears waiting stops. It leaves an issued trip intact. You can queue while paused. Clean view hides the line without cancelling the route.

Middle-drag, Alt-drag or use arrows to pan, scroll to zoom, **F** to follow the scout, **H** for home and **G** for the caravan or daughter. **V** toggles Clean view. It hides trails, chevrons, labels and field text while keeping the controls, selection rings and a marker for distant scout orders. **Space** pauses for orders. Use the speed button for ½×, 1× or 2×. Moving the camera never reveals hidden stock.

## First contact

Press **R** or click **Locate** to look at a report. An observed caravan or a contested work site takes priority. Otherwise look for a loaded red ant. Follow it with **WASD** to see which entrance it uses. Clear any crew selection with **Esc**, then right-click a visible carrier or its coral arrow to send your free scout after that ant. The arrow shows its current heading. **L** picks the nearest carrier. Either order replaces the scout route. With a trail selected, orders on food still move that crew. Tracking ends on an ambiguous crossing, loss of sight, a newly sighted entrance or a direct scout order. Press **L** again to stop. The map remembers a discovered home. At that entrance the report counts visible surface ants within 180 pixels. “Heading out” counts outward-facing travelers. It cannot tell you their orders, reserves or destination. After losing sight, Locate points at the last observation for 15 game seconds. The contact stays put and the count disappears. **F** returns to the scout.

The standalone skirmish now excludes underground nurses from both seats’ sightings and patch pressure. Run the studies with `--cfg skirmish` for this observation rule. Normal campaign observations and recordings use the previous rules. The campaign keeps fixed entrances. Numbered skirmishes vary both home rows. Seeing an enemy still cannot threaten your workers directly.

Look for coral brackets on a visible red. **Carrier** means it has a load. Once sight is lost, a dotted circle shows the last observed position and age for up to 15 seconds. The marker stays put and loses the cargo label immediately. Use **V** for an unobstructed view. Close waypoints no longer cover the scout.

The [crossing proposal](https://github.com/samcorcos/lawn-of-the-ants/issues/71) failed independent design review. In the [convoy study](convoy_sight.md), watching for the rival caravan changed settlement outcomes but never changed who won. [Holding a food queue](https://github.com/samcorcos/lawn-of-the-ants/issues/72) also failed review because competing groups rarely overlap there. [Leading a group](https://github.com/samcorcos/lawn-of-the-ants/issues/75) is a design question. No defense order is available here.

## What to test

Try staying on a contested plum, then retry and move that crew to protein at the first double mark. Which food ran short? Which delivery was already committed? Ask whether the rival changed the decision before the result appeared. Repeat on a new yard and at half speed. A useful cue should sometimes justify staying. If the same opening always wins, or clicking faster alone decides the race, revisit the rule.

The [matched study](skirmish_study.md) found 51 losses became wins and 39 wins became losses in 1,536 scripted comparisons for the reacting rival. At the first diversion the other seat saw both target and scout in only 432 of 868 cases. The [sparse orders study](skirmish_sparse.md) found a 19-command opening that beat the regular rival and lost to this one. A different expansion script still won with over half a minute unattended. Human readability and difficulty remain open.

## Searching for red

Skirmish layout v2 starts the colonies on opposite sides, each independently north or south. Try 27 and 29. A central sighting can tell you which flank to search. Following red means giving up time at the food. Your scout only records an entrance when it comes into view.

[The layout](roaming.rs) keeps starting food identical across the four possible home placements for a given seed. The displayed yard number reproduces the entire layout. This is offline fog of war, with no protection against looking up a known seed. Campaign maps, Yard 8 and pre-v2 reports use the original layouts.

The [original roaming scout](roaming_study.md) gave away its flank at eight seconds on every tested map. In the [v2 economic comparison](roaming_value.md), settling away from the sighting helped against fixed planter choices, but staying home did better.

**Skirmish rival v3** sometimes searches the outer edge first. A central sighting is still meaningful. An empty center at eight seconds gives little information. Keep scouting or return to the food. The [opening study](roaming_opening.md) found 768 correct guesses in 1,024 starts after a central check, versus 494 for guessing the home row blindly. The rival moved differently. Evidence for stronger play or fewer simultaneous victories remains weak. Retry repeats both the map and the opening. Yard 8 retains the original route.

## How it works

The skirmish build compiles [a separate Rust entry point](bridge.rs) with `--cfg skirmish`. Both sides advance together at 30 Hz. Every 15 ticks [red](skirmish_ai.rs) reads its own filtered observation. After committing a caravan it can divert its scout to a nearby finite patch with a visible opponent and enough stock for another load. Chevrons reveal no destination.

[Trail selection](skirmish.js) changes assignments once, at most one release per half second. Reassignment uses a separate ordinary order. A nurse or new recruit can consume the released capacity. Check the counts if the transfer stalls. The normal empty-trail fallback and standing crew planner are disabled. Only the scout accepts direct steering.

## Reproduce the checks

Build first so the steering suite finds `target/yard.wasm`. Browser checks require Node.js with Playwright and Chromium. The win script drives the controls on the opening yard and saves screenshots under `target/`.

```sh
mkdir -p target/skirmish
rustc --edition=2024 --cfg skirmish -O --test bridge.rs -o target/skirmish/bridge
target/skirmish/bridge --test-threads=1
for unit in skirmish_study skirmish_sparse
do
  rustc --edition=2024 --cfg skirmish -O --test "$unit.rs" -o "target/skirmish/$unit-tests"
  "target/skirmish/$unit-tests"
  rustc --edition=2024 --cfg skirmish -O "$unit.rs" -o "target/skirmish/$unit"
done
target/skirmish/skirmish_study > target/skirmish/held.csv
target/skirmish/skirmish_sparse
node --test skirmish_steer.test.cjs skirmish_scout.test.cjs waypoints.test.cjs
node skirmish_contact.test.cjs
node skirmish.test-browser.cjs
node skirmish_win.cjs
```

To compare clean and marked views in WebGL 2 and Canvas, run the visual suite after the optional build. It compares camera state across toggles and player observations through a complete race.

```sh
python3 build.py --swarm ../../crates/grass/tactical/swarm.js
node skirmish_visual.test-browser.cjs
node waypoints.test-browser.cjs
node --test formation.test.cjs shadow.test.cjs
node formation.test-browser.cjs
node shadow.test-browser.cjs
node field_drills.test-browser.cjs
node skirmish_culling.test-browser.cjs
```

To preview the entrance, use Blender and Grass’s `tactical/nests.py` in the adjacent source tree. Omit `-- --preview` only to replace `skirmish_nest.png`. See [yard provenance](README.md#provenance) for the backdrop and asset terms.

```sh
blender --background --factory-startup --disable-autoexec --threads 3 --python-exit-code 2 --python skirmish_nest.py -- --preview
```

The [equal-cadence trial](skirmish_sight.md) isolates what the player-side planner gained from seeing red. At two-second decisions, contact reports changed its orders on 20 of 64 starts. None changed the result. At half-second decisions it won fewer races with the reports. Check whether passing traffic really indicates competition before changing how the planner values a patch.
