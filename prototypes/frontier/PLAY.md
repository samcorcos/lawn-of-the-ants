# Three shelters on desktop

Can you read a rival's commitment in time to redirect workers without losing the food that supports them? Finish a brood at two different shelters before red. This is an isolated playtest for [#81](https://github.com/samcorcos/lawn-of-the-ants/issues/81). The campaign, saves and simulation rules are unchanged.

## Build and play

Run `python3 play.py` here with stable Rust, the wasm32-unknown-unknown target, Python 3 and Git. The build reads local Git objects from the Yard (#20, 92a26dd and e27bae8) and Grass (#18, e20ac53) drafts. Fetch those branch histories first if missing. The full pins are in play.py. Open either generated HTML file directly in desktop Chrome. No server or network connection is needed to play.

- **target/frontier.html** starts paused at the first sighting after 24 seconds of normal play. Check where red has gathered and who is still carrying food. Six fixed rivals share the opening field. Retry preserves the rival. New field rolls again.
- **target/supply-run.html** starts at the nest on tuning map 1, with a roaming opponent. Discover protein, organize trails and decide when to leave them undefended. New field → From the nest varies the map and shelter spacing across the tuning set. Every field has a scripted win. Fairness for a new player is untested.

| Action | Controls |
| --- | --- |
| Scout, collect or inspect | S then click ground or food. F follows the scout. R inspects a red sighting. A dashed ring marks a past shelter report for up to 15 seconds. |
| Select a party | Toggle 1–6, click or drag a box. Shift adds to the selection. A selects all six. |
| Send or recall | Click a shelter or its row. X recalls to forage. Loaded workers deliver first. |
| Feed the colony | Use + or − on a trail. Right click a food patch to add a worker. Zero sugar for 20 seconds costs the match. |
| Raise brood | Spend 8 sugar and 6 protein with two workers present. One nurses. Helpers must outnumber red guards for 12 cumulative seconds. Passing workers can appear in the nearby count. Check the progress bar. |
| Navigate | M toggles the map. Wheel zooms. Middle drag or arrow keys pan. H goes home. N, C and D inspect known shelters. |
| Time an order | Space pauses. Period advances to the next two-second order window. Only the last pending order is kept. Escape cancels it. |

The rival's nursery totals appear only after the match. During play the surface report omits unseen units. Red movement is estimated from consecutive, unambiguous sightings. The small formations around a crowded entrance separate overlapping bodies for selection. They do not change the underlying distances. WebGL2 renders the workers with a Canvas fallback. This is an input and strategy test. The scenery, walking and worker materials still need visual work.

## What would justify keeping this?

Ask where the player first expected red to move next, what they changed in response and whether a loss explained itself. Compare against the same matchup without contact reports. A win alone cannot answer that. No human result or held-out map result is claimed here.

<details>
<summary>Reproduction notes and spoilers</summary>

For exact first-contact fixtures use ?rival=0, 1, 4, 5, 6 or 7 individually. Plans 4 through 7 change their opening commitment at tick 240, before the player takes over. No plan reads the player's future commands. The browser tests replay through the controls with a controlled frame clock.

On practice map 5 send workers 1–3 at tick 720 and 4–6 at 780. Pay in deployment order at 1320 and 1380.

| Visible red workers | Winning pair among three tested | Finish tick |
| --- | --- | --- |
| Five north | North then South | 1740 |
| Five center | Center then South | 1740 |
| Three north, two center | North then Center | 2400 |

The other six combinations lose at those timings. **Counterexample** — a blind 4+2 split north and south, payments at 1080 and 1440 and a regroup north at 1800 beats the original four presets. Three games finish before the regroup. The split rival wins if the last order is omitted. The earlier five-versus-six comparison also admits a simple four-order answer. This is why the result stays outside the campaign.

### Can you tell which site is vulnerable?

Two additional rivals split six workers between North and Center. With two north and four center, sending the first trio north and the second south wins at tick 1740. With four north and two center, send the first trio to Center. Choosing the stronger garrison instead loses both games at 2160. The two player views at handoff match except for visible enemies. The test changes only the first destination. Other timetables and site combinations remain open.

The old 4+2 regroup loses against the four-worker North defense. Reversing the destination defeats that rival and loses against its counterpart. A single blind North and Center response can still defeat both new rivals while losing to all four original openings. See [reinforcement.test.cjs](reinforcement.test.cjs). No general need for scouting follows from this comparison.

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

Run the native checks below from here. Node tests require Playwright and Chromium. Set CHROMIUM_PATH to use a local Chrome executable. The winning tapes are test data only and are excluded from both games.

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
