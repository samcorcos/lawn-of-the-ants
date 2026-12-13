# Into the backyard

**[Play the skirmish trial](skirmish.md)** to steer a scout, select a working trail and move its crew as red changes course. The trial has its own rival and leaves campaign saves alone.

[Exploration and automation plan](foraging.md) · [Measured strategy comparisons](findings.md) · [Experiment #19](https://github.com/samcorcos/lawn-of-the-ants/issues/19)

Your nest knows one source of sugar. The richest areas lie in contested ground. Put your scout on a supply run, or send workers directly and keep exploring. The reds have to find food too. Look for their traffic, then decide whether to rush their patch or leave them waiting in a queue while you exploit a quieter route.

The backyard, planters, crew practice and skirmish use [the shared helper](../motion/motion.js). Keep both directories together. The system reduced-motion preference replaces pulsing markers and sweeping trail highlights with steady cues. Changes apply while paused too. After building, run `node motion.test-browser.cjs` with Playwright to compare actual orders, camera positions and simulation snapshots.

## Play offline

With stable Rust, rustup and Python 3, run from this directory.

```sh
rustup target add wasm32-unknown-unknown
python3 build.py
```

Open `target/yard.html` in a desktop browser. **Explore** starts Yard 8. **Learn at ½×** starts Yard 44 at half speed with the same rival rules. The clock waits for your first order. The map changes with New yard. Retry repeats the layout. Only the aggregate number of wins is stored locally, if available.

- **Move.** Click or steer with WASD. Drag, use arrows or click the field map to pan. The wheel changes scale. F follows your scout and H returns the camera home. Space pauses for planning.
- **Discover.** Dark ground is unknown. Faded patches and hollow map marks show your last observation. Inspect a site again to see if the reds have emptied it. A gold circle marks sugar. A pink diamond marks protein. Click a food name to locate it. Click the red alert to jump to a sighting.
- **Recruit.** Click a patch or use ↗ to send the scout. Shift-click a patch or use + to assign a worker while the scout continues exploring. First delivery recruits up to two more. Use − to recall a worker. With none free, + takes one from the largest other party. In-flight trips still finish.
- **Delegate.** Choose an already discovered fallback for empty fruit and insect trails. The shortcut reassigns a worker each second while the last observation indicates food. A stale destination can waste a round trip. Renewing clover never triggers automatic withdrawal.
- **Grow.** Press B to invest 8 sugar, 6 protein and a nurse for 12 seconds. Each brood adds two workers. Each adult costs a sugar every 30 seconds. Twenty seconds at zero sugar ends the colony. Keep growing while you forage. At three broods you still need 40 sugar and 8 protein before your rival. Both sides have four minutes of game time.

## The planters

Open `target/planters.html` for the [longer race](https://github.com/samcorcos/lawn-of-the-ants/issues/29). Both colonies start over on the same terrain. Reach 70 sugar, 12 protein and three broods before the reds within five minutes. Win from home or risk three workers, 10 sugar and four protein for a shorter return route. Leave six sugar at home. Use **1** or **2** to inspect a discovered site, **G** to find your procession or daughter, **H** for home. Use `yard.html?planter=7` to repeat the first layout by seed.

An expedition spends the provisions and reserves the crew immediately. The colony finishes any trips in progress before marching. The first party there keeps the site. Losing workers have to walk back and the provisions are gone. A simultaneous arrival turns both crews back. Orders use last-seen ownership. A rival may already have settled an apparently open site.

**New yard** can move the largest plum, caterpillar or both to the edges. The two colonies still start with equal access. The [layout comparison](mix_study.md) tests where expansion pays. Scouting the middle every time can give up the richest finds. Only the standalone planter mission rotates layouts. Yard 8 in the campaign uses the original balance fixture.

A new nest gives the colony local sight. Workers return to the nearer entrance after pickup. Dispatch uses the closest available idle worker for the prioritized route. Nurses can raise brood at either entrance. Both nests draw on one pantry. Neither settlement nor a return trip suspends upkeep. Twenty seconds without sugar ends the race. The journal records first wins, settlement time and food delivered through the daughter. Workers and buildings do not yet continue across missions.

This experiment compresses colony growth and treats the queen as part of the expedition. Established [European red ant colonies can spread by budding](https://ask.ifas.ufl.edu/publication/in746). [Black garden ant queens can found colonies without workers](https://pmc.ncbi.nlm.nih.gov/articles/PMC5701228/). Both sides use the same movement, cost and pooled storage rules here to compare route decisions. Species-specific founding remains open.

The [matched timing study](planter_study.md) compares expansion, holding home and removing escort labor. The [rival study](planter_rival.md) found a strong bias toward early settlement at faster speeds. Keep these rules experimental pending human tests and further counterplay. An [adaptive rival](adapt.md) skipped many expeditions and improved its overall score, yet missed a rich sugar route on the standard map. Counting [protein on its way home](adapt_reserve.md) recovered that route in a follow-up test. Its advantage reversed at slower order speeds. The [crew comparison](crew.md) separately tests alternatives to frequent clicks on the original yard. Standing targets are available only in the separate crew experiment.

## Optional crew playtest

Open `target/crews.html` to compare orders on the planter map with the same Rust rules and rival. The campaign and both normal builds retain their existing controls. The [independent design review](https://github.com/samcorcos/lawn-of-the-ants/issues/28) limits this comparison to the standalone experiment. Empty-trail fallback is disabled in all three conditions.

- **Manual** starts with individual worker orders. Compare it with the other options on the same yard using Retry.
- **Bulk** makes one adjustment to a desired crew size with the workers available now. A new batch replaces the previous one. The order ends when it reaches its target or can no longer continue.
- **Hold** keeps each chosen trail staffed. A new worker can go straight to a planned route while the scout explores. A plan can refill a stale route that the reds have already stripped. Watch the age of sightings and your sugar reserve.

A direct **+** or **−** releases the target on that trail alone. **Release** or changing modes keeps the current assignment. Choosing **0** recalls workers and clears the order. In-flight trips finish. The helper issues at most one assignment change per half second and never borrows from other crews. Direct orders, brood and expeditions have priority. New workers still trigger the ordinary recruitment rules. Check the results for labor committed to protein and stale sightings. Assignment time is an estimate of where the order held capacity. It cannot establish what caused a loss.

Build first, then use `node --test crew.test.cjs` for the scheduler and `node crews_test.cjs` with Playwright and Chromium for the interface. The test does not log player activity to a service. Compare the [earlier no-planter study](crew.md) with the [planter experiment](crew_study.md).

Do players spend the saved clicks scouting and reacting to rivals? Can they explain which instruction diverted a new worker, then cancel it before a shortage? Prefer bulk or manual orders if those work just as well, if people delegate every trail, or if they cannot identify a stale commitment that costs a race.

## Rules and evidence

Backyard v1 can run alone or as a mission in the offline campaign. The shared route benchmark remains unchanged. Both controllers use seat-specific observations of the same 30 Hz Rust world. Rust updates live vision around the nest, scout and workers. The camera never grants vision. In a solo WebAssembly build the world runs locally. Hiding information from the interface and rival does not provide online anti-cheat protection.

The 3,600 × 2,400 yard contains 16 seeded sites with opposed starting layouts. One load can leave a patch every 0.7 seconds across both nests. Clover renews by one every three seconds. Plum, fly and caterpillar are finite. Control comes from occupying pickup opportunities, collecting first and forcing empty trips. There is no territory flag or combat system. A separate garden experiment will test whether tending aphids earns its extra complexity. The [four planned experiments](foraging.md) explain how to decide.

## Independent checks

- **Visibility.** The bridge tests include `parity.rs`. They compare every observation field and the rival’s chosen action when unseen stock and orders change. Other cases test first contact and whether one visible worker exposes its hidden nestmates or destination.
- **Two seats.** `session.rs` is an in-memory experiment with a trusted caller. Each seat can schedule one order per tick up to six ticks ahead. The host handles late, repeated, lost and reordered inputs, validates known sites, filters reconnect data and replays committed orders by tick and seat. This harness has no network transport, authentication or durable server. The browser runs the solo game.
- **Order frequency.** The [cadence comparison](cadence.md) tests the same strategies at half-second and two-second intervals. A clover fallback cuts time assigned to depleted sources. The faster scripts still win much more often.
- **Old sightings.** The [revisit comparison](revisit.md) changes one scout order. Checking a remembered patch can turn a loss into a win or cost a victory. The detour also changes timing, so the test leaves open which visible clues help players make that choice.

From this directory after building, run the Rust tests and [balance sweep](findings.md). The final four commands need Node.js, Playwright and Chromium. The two scripted wins use different openings on one map through browser controls with a controlled frame clock.

```sh
(
set -e
rustfmt --edition 2024 --check *.rs
for unit in bridge session cadence revisit standing planter_study planter_rival mix_study adapt adapt_reserve
do
  clippy-driver --edition 2024 --test -D warnings --emit=metadata "$unit.rs" -o "target/$unit.rmeta"
  rustc --edition 2024 -O --test "$unit.rs" -o "target/$unit-tests"
  "./target/$unit-tests" --test-threads=1
done
rustc --edition=2024 -O balance.rs -o target/balance
./target/balance 128
node test.cjs
node campaign.cjs
CLOVER_FIRST=1 node campaign.cjs
node planter_test.cjs
)
```

## Optional campaign host

When the [offline campaign](https://github.com/samcorcos/lawn-of-the-ants/issues/23) sets `window.expedition`, the client starts the host’s yard seed. `step` records inputs after each 30 Hz Rust tick. `view` sends camera, discovery order, fallback and pending commands separately. On resume, `replay` rebuilds the world. The client checks saved sites against the current seat’s observation and pauses the race. Press Space to continue. **Colony** saves and returns to the host. Retry and results also go to the host. The journal spans missions while each new map starts with fresh supplies. Opening `target/yard.html` directly uses the standalone controls and separate win count.

## Provenance

The original field backdrop `habitat.png` was generated for the grass experiment using OpenAI ImageGen. Canvas recomposes it into the larger field at runtime with procedural landmarks, worker motion, fog and labels. Web Audio synthesizes the sounds. There is no third-party game media. See [code terms](../../LICENSE) and [art terms](../../LICENSE-ART). This 2D prototype is a test of discovery, camera control and rival pressure. The production 3D quality check remains open.

## Follow a worker and check a race

Following the scout leaves room for its marker at the boundary. Dark space beyond the yard ignores orders. The [camera check](follow_check.md) compares the same winning delivery with and without camera movement.

[Compare a local campaign replay](replay_case.md) against a home-only rival without sharing the recording. For local multiplayer tests the [delivery study](transport.md) covers late and lost orders. A returning player can check a particular order with a seat receipt while the session is in memory. Live networking remains open.

The [continuing yard experiment](continuing_study.md) remains outside the game. Both sides could bank too much protein to qualify for the second objective.

## Sound

Choose **Cues only** for deliveries and alerts, **Ambience only** for wind and birds, or **All sounds** for both. **Mute** silences the mix without changing it. The yard remembers this preference on the device when local storage is available. Run `node audio.test.cjs` after building to check the two channels in Chromium.

## Scout and redirect in the campaign

In both backyard missions, **Shift-click** ground to queue up to eight scout stops, or food to send a worker. Press **L** to follow a visible loaded red. When the carrier disappears or crosses another possible target, the scout loses the trail. Drag around foragers to select whole staffed trails, or **Shift+Q** to select the working trails on screen. Click a stocked patch to redirect those crews. Middle-drag or Alt-drag to pan. The host saves a partly dispatched group, waiting waypoints and a pursuit. It only resumes tracking when replay reconstructs an unambiguous visible carrier on the same tick.

Use WASD to skirt known patches. Click a patch to pick up food. Press R to locate a visible caravan, a rival at a working food source or the latest sighting. A single chevron shows heading. Two mark nearby competition for visible stock on your route. An empty entrance no longer takes priority over a worker elsewhere. A lost contact stays at its last observed position for 15 game seconds. F returns to the scout.

Click a worker or press Q to select a staffed route. Click another food source to move assignments one at a time, or X to recall. Loaded workers finish the trip. Escape cancels remaining changes. Manual transfers pause empty-trail automation until finished or cancelled. V hides field markings. The campaign saves unfinished assignments, selection and recent sightings. It still runs the original opponent and records each ordinary command. Only the skirmish trial uses the alternate rival.

The player view filters underground nurses before drawing, reporting contacts or marking contested sites. The legacy engine observation still drives the legacy opponent and recording checksum. This preserves old recordings. Check the display copy and transfers with `node --test surface.test.cjs skirmish_scout.test.cjs`.

With the [campaign builder](https://github.com/samcorcos/lawn-of-the-ants/pull/26), choose **Backyard skirmish** from the main menu. It runs a separate race in the same offline file. Press **M** to inspect your colony and follow a worker. Use **Menu → Back to campaign** to return to your existing save. **Menu → Save & leave** stores a separate numbered skirmish checkpoint when the host supports it. Practice decisions stay separate. A win increments only the skirmish counter.

Running `python3 build.py --swarm ../../crates/grass/tactical/swarm.js` also produces `target/yard-tactical.html` for the campaign. The tactical page uses the same WASM as `yard.html` with the skirmish worker renderer and nest texture. The alternative skirmish rival stays in its own page. Neither camera view grants extra vision.
