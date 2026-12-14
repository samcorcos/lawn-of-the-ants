# The Long Trail

**Current colony-first experiment** — [Rim Race](rim/README.md) starts with one trip and lets you run a nursery, dig space, keep a trail staffed and found a daughter nest or lead a raid. Run `cd rim && sh compile.sh` from this folder. The field below preserves the earlier v2/v3 rules and saves for comparison.

A desktop skirmish in one backyard. Control a scout while workers haul food. Sending the carriers to fight takes food off the trail. Waiting to muster a larger force gives red time to grow and find your nest. Take the rival entrance and keep your own nest alive. The clock starts with your first order. There is no timed victory.

## Play

The match ends when an entrance reaches zero health. Hold the red entrance with attackers or guards while protecting your own. A lone sighting does not reveal the red nest. Once found, its position stays on the map, but its health disappears outside vision.

The top right shows the living colony including the scout, unspent food and home health. The nest spends food when it starts raising a worker. While it hatches, more food can accumulate for the next one. A full nest spends two food per repair if damaged. There is no manual brood allocation or campaign unlock in this skirmish.

Open the built HTML in desktop Chrome. Click clover and steer away with WASD. Steering leaves a selected worker party under your mouse control. With the scout selected, clicking food sends up to three idle workers and leaves rallied followers with you. Scout toward the planter for richer food. A new worker normally costs three food and takes 8.5 seconds to emerge. Below five ants, a nest can raise emergency workers even when empty. The cap is 28 ants. The scout returns after a defeat.

- Click or drag to select. Shift adds to the selection. Right-click to move and guard or to attack a rival. Shift with a ground order moves past enemies. Left-click a food patch to forage, including during a fight.
- Hover over a destination to see the initial paths of selected workers before right-clicking. If the party would split at the pot, send it to one rim first. Pause or open the map to preview a solo scout route.
- E calls nearby workers to escort the scout. They fight automatically, but can fall behind. G selects the escort so you can order an attack, guard a trail or retreat without sending the scout. Q releases followers to forage. R sends the selection home to heal. F follows the selection.
- 1 selects the scout, 2 idle workers and 3 all workers. Ctrl + 4–9 assigns a group. Press its number to recall it. An empty group stays empty when new ants hatch. After a loss, press H to look home and select reinforcements. Press 1 or steer with WASD to take the scout again.
- M opens the map. Steer the scout there and press M again to return to the scout. Following a selected party keeps the camera with that party instead. T jumps to a live contact or marks the last sighting and its age in fog, even while paused. H looks home. Use the wheel to zoom and arrows or middle drag to pan.
- Space pauses for orders. Esc opens the guide, save, load, difficulty and restart options. Choose the same yard to retry or a new yard to vary food and the rival entrance.

## Inside the nest

Press N after the first delivery. The pantry shows unspent food, the nursery shows the worker currently developing and the surface keeps running. The queen and soil are illustrative. The same colony, visibility, automatic growth and replay rules apply in both views.

- Assign one available worker to a discovered trail or to guard home with **+**. Recall one with **−**. The nest waits until the worker returns before offering it again. Surface orders can interrupt a return. A loaded worker on a different order still carries that food. Press R with it selected to deliver.
- **Follow forager** takes you to a worker on that trail without cancelling the job. On an unstaffed trail **Locate patch** shows the known location. T returns to a sighting. Space pauses while you assign workers.
- In the original Wild yard, a scripted clover order with and without a second order to the fly produced 13 ants at 45 seconds in both cases. Without further orders, both trails were already idle at 30 seconds. The extra food eventually paid for four more workers. This single example leaves the incentive to explore open. The nest currently offers direct orders only.

## Build and check

Use a full Git clone of this project with the histories of chatgpt/19-backyard and chatgpt/15-grass available. The builder reads the project's yard art and worker renderer at the exact commits in build.py. A source archive or shallow clone alone lacks those objects. No network access is needed at play time.

From this directory with Rust 2024, Python 3 and Node installed, run

```sh
rustup target add wasm32-unknown-unknown
sh compile.sh
python3 build.py
node match.cjs
# Optional with Playwright and Chromium available
node test.cjs
node mission.cjs
node nest.cjs
node nest-state.cjs
node recall.cjs
node fight.cjs
node escort.cjs
node preview.cjs
node overview.cjs
node contact.cjs
node pot.cjs
node recovery.cjs
```

Open target/The-Long-Trail.html. Set CHROMIUM_PATH to use an existing Chrome executable for the browser check. The browser tests drive input against a controlled frame clock. The WebGL2 planter test checks every worker’s route on the canvas, movement around each side of the obstacle and rendered positions while steering the scout. The recovery check sends five workers to the discovered entrance and resumes control after they fall. It checks the live selection and saved group as worker slots are reused. The same test branches at first contact, retreats, checks v2 and v3 replay, and sends the survivors back out to gather. From that same retreat save it compares sending the foragers alone with placing the remaining idle workers beside the trail. Count both the original party and colony-wide losses at the first delivery. The preview shows initial routes. Ants still react to crowding and enemy contact during travel. The match check replays an idle loss and one successful attack on the starting yard. Neither establishes balance or human enjoyment.

## Scope

Rust owns the 30 Hz game, navigation, vision and rival decisions. The browser sends orders and reads the player's observation. The standalone v3 save records the seed, difficulty and timed commands along with camera, selection and groups. Restore replays those commands and pauses. The latest sighting is rebuilt from observations, including the last visible point after a rival disappears into fog. Loading a v2 match keeps the v2 steering rules, including its old crowding behavior, when replayed, resumed or saved again. Retry or start a new field to use v3. When idle nestmates block a retreat, a returning ant can steer toward a free spot at the entrance. Carriers still need to enter the same home radius to deliver. The player observation includes `fallen`, a bit mask of friendly slots lost on this tick. Clear those slots from tracked groups even if another worker just hatched in the same slot. Change the version before incompatible rules or command changes. These saves are independent of the campaign.

The playtest question is whether first contact changes a player's plans. Watch for a winning blind rush or a long stretch of simply waiting to fill the nest. Record the player's actual orders and what they could see. This experiment does not replace the campaign.
