# Three shelters on desktop

Can you read a rival's commitment in time to redirect workers without losing the food that supports them? Finish a brood at two different shelters before red. This is an isolated playtest for [#81](https://github.com/samcorcos/lawn-of-the-ants/issues/81). The campaign, campaign saves and simulation rules are unchanged.

## Build and play

Run `python3 play.py` here with stable Rust, the wasm32-unknown-unknown target, Python 3 and Git. The build reads local Git objects from the Yard (#20, 92a26dd and e27bae8) and Grass (#18, e20ac53) drafts. Fetch those branch histories first if missing. The full pins are in play.py. Open any generated HTML file directly in desktop Chrome. No server or network connection is needed to play.

To compare the two [plum fragments](https://github.com/samcorcos/lawn-of-the-ants/blob/34fa058/assets/food/plum/README.md) from #90, fetch that revision and build with `python3 play.py --plums`. This embeds only two hash-checked PNGs. The default build uses the original fruit. Both versions keep the same public state, food types, yield and pickup radius. Open with `?rival=6` to compare both sides of Center at the same tick. Press M for the overview. The fragment on the left is skin and the one on the right is pulp. Neither grants a bonus.

Add `--larva` for the [curled caterpillar](https://github.com/samcorcos/lawn-of-the-ants/blob/e6c8ee2/assets/food/larva/README.md) from #94. Use `python3 play.py --plums --larva` to compare both changes. The image faces the same way everywhere, including before a nearby shelter has been charted. On Second wave at 115%, check the scout between Larva 1 and North at 4:00 remaining. The shelter ring still crosses the food at overview. Check that neither food nor its shadow shows through the fog.

- **target/frontier.html** starts paused at the first sighting after 24 seconds of normal play. Check where red has gathered and who is still carrying food. Seven precommitted rivals share the opening field. Retry preserves the rival. New field rolls again.
- **target/supply-run.html** starts at the nest on tuning map 1, with a roaming opponent. Discover protein, organize trails and decide when to leave them undefended. New field → From the nest varies the map and shelter spacing across the tuning set. Every field has a scripted win. Fairness for a new player is untested.
- **target/second-wave.html** starts at the nest on map 18. A finished brood stays yours even if all the workers move. Weigh that spare labor against the risk of letting red use the same shelter. After losing or drawing, the game offers a second attempt if a funded brood stalled for at least two seconds. Resume at the next order window after that delay. It recreates the field from the orders you actually gave, stops before your next order and discards the later orders. This practice option is local to the match.

| Action | Controls |
| --- | --- |
| Scout, collect or inspect | S then click ground or food. F follows the scout. R inspects a red sighting. A dashed ring marks a past shelter report for up to 15 seconds. |
| Select a party | Toggle 1–6, click or drag a box. Shift adds to a box selection. A selects all six. Click Party or press Shift+N, Shift+C or Shift+D for everyone assigned to a shelter, including nurses and carriers still on the way. Toggle individual workers out before leaving a site. |
| Send or recall | Click a shelter or its row. X recalls to forage. Loaded workers deliver first. |
| Feed the colony | Use + or − on a trail. Right click a food patch to add a worker. Zero sugar for 20 seconds costs the match. |
| Raise brood | Spend 8 sugar and 6 protein with two workers present. One nurses. Helpers must outnumber red guards for 12 cumulative seconds. The red count marks workers at the entrance. Nearby workers may only be passing through. Watch the progress bar. |
| Navigate | M toggles the map. Wheel zooms. Middle drag or arrow keys pan. H goes home. N, C and D inspect known shelters. |
| Time an order | Space pauses. Period advances to the next two-second order window. Only the last pending order is kept. Escape cancels it. |

The rival's nursery totals appear only after the match. During play the surface report omits unseen units. Red movement is estimated from consecutive, unambiguous sightings. The small formations around a crowded entrance separate overlapping bodies for selection. They do not change the underlying distances. The estimated reinforcement time is for the last selected worker to arrive from its current position, allowing for cargo. It excludes the wait until the next order. At wide zoom body outlines, load markers and selection rings help separate overlapping workers.

Only an uninterrupted group of visible workers moving at least 45 world pixels along the corridor can trigger a march report. It reports observed direction without guessing the destination. One scout passing the camera cannot erase a party sighting elsewhere. Each shelter remembers its own count for at most 15 seconds under fog, and clears that report if its center is revisited without a new sighting. WebGL2 renders the workers with a Canvas fallback. This is an input and strategy test. The scenery, walking and worker materials still need visual work.

## Reading the rival

A red scout gets coral brackets at wide zoom. A direction appears after 45 pixels of continuous observed travel along the dominant axis. A sighting tells you which way it moved. You can follow its approach back to search for workers or keep collecting food at home. Try [the two approaches](scout-browser.cjs) in Supply run and Second wave. With both a scout and a worker in view, R prioritizes a worker, a shelter contact or a marching party over a lone scout.

[Follow a returning worker](pursuit.md) to find the entrance. In two scripted openings the trip revealed the westward movement of a worker 6.9 seconds before a stationary scout could see a worker at a matching position. The trip left a shelter unattended by the scout for up to 3.1 seconds. Both approaches won in the same time.

When a scout or worker discovers the red nest, B centers the camera on it. The minimap shows the entrance with a coral roof. A dashed outline marks the remembered site after you leave. The camera grants no sight and moving ants do not stay visible. A red progress ring around a shelter means brood care is blocked. Red worker counts alone do not prove a block.

## Saving a field

Choose **Save / load** to pause and download a field or reopen it. Keep the HTML file with the save. A saved field stores your starting setup and issued orders, pending command, selected workers, camera, speed and the fraction of the current tick already played. Loading replays those orders in the same simulation and pauses at the recorded tick. The last sighting and the opportunity to retry a stalled brood come from the replay. A valid file replaces the open field. An invalid or incompatible file leaves it alone.

Field format 1 supports JSON up to 16 KiB with the same engine fingerprint. This checks build compatibility only. Do not use these local files as authenticated match results. The five-mission journal stays separate. The [file test](file-browser.cjs) covers a real download and load across tabs, replacing a slow read, reopening the dialog and matching the next order boundary. The [overlap test](overlap-browser.cjs) checks that the remembered Plum 5 and North accept separate orders even at the widest zoom. The [replay test](resume-browser.cjs) covers the seven first-contact openings, a queued rescue, a lost field, the restored retry and a win.

## Moving workers

Press a moving worker to select it. Releasing the mouse still selects the same worker unless it became a nurse. Dragging a box selects the workers inside it on release. Shift adds or removes an individual.

At normal speed the renderer fills gaps between consecutive visible positions. Simulation and orders still run at 30 ticks per second. A moving worker can appear up to one tick behind. Pause, follow, box selection, reduced motion and speed changes use the current positions. Newly seen enemies appear directly and lost contacts disappear immediately. See [the picking check](latch-browser.cjs) and [the pose checks](interpolation.test.cjs).

## What would justify keeping this?

The [split-defense study](split/README.md) compared 67 responses on 768 tuning starts. Counting defenders helped one deployment at close spacing. Sending two workers to each site won 719 games without a report, including 263 decided at dusk. These opponents do not yet justify moving this experiment into the campaign.

Ask where the player first expected red to move next, what they changed in response and whether a loss explained itself. Compare against the same matchup without contact reports. A win alone cannot answer that. No human result or held-out map result is claimed here.

<details>
<summary>Reproduction notes and spoilers</summary>

For exact first-contact fixtures use ?rival=0, 1, 4, 5, 6, 7 or 8 individually. Plans 4 through 7 change their opening commitment at tick 240, before the player takes over. No plan reads the player's future commands. The browser tests replay through the controls with a controlled frame clock.

On practice map 5 send workers 1–3 at tick 720 and 4–6 at 780. Pay in deployment order at 1320 and 1380.

| Visible red workers | Winning pair among three tested | Finish tick |
| --- | --- | --- |
| Five north | North then South | 1740 |
| Five center | Center then South | 1740 |
| Three north, two center | North then Center | 2400 |

The other six combinations lose at those timings. **Counterexample** — a blind 4+2 split north and south, payments at 1080 and 1440 and a regroup north at 1800 beats the original four presets. Three games finish before the regroup. The split rival wins if the last order is omitted. The earlier five-versus-six comparison also admits a simple four-order answer. This is why the result stays outside the campaign.

### Can you tell which site is vulnerable?

Two additional rivals split six workers between North and Center. With two north and four center, sending the first trio north and the second south wins at tick 1740. With four north and two center, send the first trio to Center. Choosing the stronger garrison instead loses both games at 2160. The two player views at handoff match except for visible enemies. The test changes only the first destination. Other timetables and site combinations remain open.

The old 4+2 regroup loses against the four-worker North defense. Reversing the destination defeats that rival and loses against its counterpart. A single blind North and Center response can still defeat both new rivals while losing to all four original openings. With the same four order times, the shared reply takes 60 seconds from first contact. Choosing the lighter defense and South takes 34 seconds. Choosing the heavier one and South loses. See [reinforcement.test.cjs](reinforcement.test.cjs). No general need for scouting follows from this comparison.

### A rival changing course

Use rivals 0 and 8. Send workers 1–3 North at 720 and 4–6 South at 780. The entire player view matches through tick 840. One of the rivals then moves south. With the scout, the first different observation arrives at 841. Without the scout the first differing command window is 1020. With every red sighting hidden, the first difference is at 1321 in the brood clock. See [the Rust comparison](crossing.rs).

At tick 900, inspect the report with R. If the five workers moved south, take the North party to Center. Otherwise hold. Pay the first party's site at 1320 and South at 1380. Following the movement in [the browser comparison](march-browser.cjs) wins at 1740. Both opposite choices lose at 1860. The redirection works through 1200. This is a timing exercise. Funding North earlier at 1080 wins against both without needing the report. Waiting until 900 to deploy also works.

### Rescuing a stalled brood on map 18

In [the Second wave test](rescue-browser.cjs), scout the center, add to Clover 9 and assign three workers to Larva 10 while scouting North. Send the first trio to Center and the rest North. Raise Center then North. At 4:08 remaining Center has hatched and North is stuck at 116/360. Ignoring it loses at tick 2400. At 4:00, sending Center’s party to North wins at 2199. A retry at 4:08 recreates the earlier observations, including the fog, and intervening produces the same result as a fresh win.

### From the nest on map 1

Use seed 1, spacing 560, Mobile, fresh start. Press M for the whole field. At ½× speed the two-second order window lasts four real seconds. Queue only the next order. Space pauses for inspection. The table uses the on-screen countdown when each order should **take effect**.

| Clock | Action | Cue |
| --- | --- | --- |
| 5:00 | Click the middle of the field before resuming. | Search the open middle between home and the far side. |
| 4:58 | Add one worker to Clover 15. | The only known trail at home yields sugar. The first delivery recruits two more workers. |
| 4:54 and 4:52 | Add a worker to Larva 14 on each beat. | The scout reveals protein west of Center. It first appears with about 4:55 remaining. |
| 4:50 | Scout straight down, about three quarters down the field. | A red scout approaches from the south. Follow its path back into the fog. |
| 4:48 | Add a third worker to Larva 14. | Three four-unit loads cover both brood payments. |
| 4:36 | Select workers 1, 2, 3 and click South. | The red pair has reached South. Wait until the carriers have picked up, then divert the first trio. All six briefly show Load. |
| 4:34 | Select workers 4, 5, 6 and click Center. | Carriers bank their food before deploying. Leave enough time to start a second brood while red moves between sites. |
| 4:22 | Raise at South. | Two workers have arrived and red is leaving. Click as soon as Raise becomes available. |
| 4:16 | Raise at Center. | Click as soon as the second Raise becomes available. |

The red pair returns and briefly stalls South. Both broods finish by 4:04 with 15 sugar left. Splitting 2/4 or 4/2 or reversing which trio goes where loses against the same Mobile rival, even when each site is paid as soon as possible. Delaying deployment by one order still wins. Two orders late leaves South at 341/360 ticks when the rival wins.

[The start checks](starts.test.cjs) replay a separate winning sequence for each of 32 tuning maps at three spacings against Mobile. Each was chosen after comparing 60 fixed-party variants. The 96 wins took 54–86 seconds. This shows a win is possible with valid player orders. It does not establish a universal strategy, human discoverability or map balance. The fixture is excluded from the playable files.

</details>

## Verify

Run the native checks below from here. Node tests require Playwright and Chromium. Set CHROMIUM_PATH to use a local Chrome executable. The winning tapes are test data only and are excluded from the game.

```sh
sh build.sh
rustc --edition=2024 -Dwarnings -O --cfg skirmish --cfg frontier_signals --test lib.rs -o target/signals
target/signals policy::signals
rustc --edition=2024 -Dwarnings -O --test play.rs --extern frontier=target/libfrontier.rlib -o target/play-test
target/play-test
python3 play.py
node --test *.test.cjs
for test in *-browser.cjs; do node "$test" || exit 1; done
```


## Fog replay timing

Build 072df92 first and keep its target/play.wasm separately. After building this revision, run `node fog-bench.cjs path/to/previous/play.wasm`. This replays a five-minute draw between two Mobile policies on map 5 with 141 recorded actions. The new raster updates the rows crossed by each sight disc. The earlier method tested every cell against every observer.

Before the nest marker, all 9,001 JSON observations matched byte for byte, including 359 ticks with an active nurse. The current check verifies the two new nest fields separately against older builds. This route never sees the rival nest. All older fields still match byte for byte. Local Node medians over seven warmed runs went from 306.8 to 25.4 ms with only the final snapshot, and 385.2 to 116.0 ms when serializing every tick. These timings omit browser rendering, human input and network costs.
