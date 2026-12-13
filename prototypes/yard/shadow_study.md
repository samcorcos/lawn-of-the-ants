# What does following a rival buy?

In **Red carrier** you can see a loaded ant at 0:24. Its entrance is still hidden. Press **L**, then **Space**. On this map the scout can locate the entrance within seven seconds. Retry and watch the same route without following. You can keep managing every other crew during the chase.

## A real price for information

We tried 512 numbered yards, 200001 through 200512, after a separate pilot on 1–64. At two-second intervals during the first 40 seconds, the test checked for a free scout, a visible loaded red and an unknown rival home. **393** yards gave that opportunity. The comparison includes only those paired starts.

| Result | Track the first carrier | Leave the scout with the planner |
| --- | ---: | ---: |
| Located the rival entrance by the finish | 386 | 178 |
| Won the race | 28 | 47 |

The scout found an entrance during 362 pursuits and lost contact in the other 31. Later play accounted for the other 24 discoveries. Five losses became wins while 24 wins became losses. This is a reason to leave tracking under player control. A planner that never exploits the discovered entrance has little use for that information. The counts do not establish that a human will use it well.

The two sides have different order budgets. The test opens by scouting the center and then consults [the ordinary planner](rival.rs) every 60 ticks. Red uses the live [opening and opponent](first_sweep.rs) every 15 ticks. Both test branches have the same inputs until contact. While tracking, the [same helper as the UI](shadow.js) replaces only the scout coordinates with ordinary movement each tick. The planner can still direct workers or invest at the normal times. Later decisions depend on what it sees. No hidden position, destination, enemy identifier or future sample guides the scout. A last sighting is a memory, never a moving target.

Yard 200102 was selected after seeing these results. Following led to a win in this scripted continuation. Yard 11 in the pilot showed the opposite. Neither script is a forced outcome. The headless fixture compares the left seat against a frozen opponent. It measures the value of seeing an entrance and the cost in races under this planner. It does not test direct defense or prove a balanced matchup.

## Field note

In a [laboratory study of trail scents](https://pmc.ncbi.nlm.nih.gov/articles/PMC6921000/), black garden ants followed a blend of six trail pheromones farther than their own pheromone alone. The experiment included their own scent in the blend. It cannot tell us whether a black worker would pursue a particular red worker home. The game abstracts information about rival traffic into an order that lasts only while the player has sight.

## Repeat

From the Yard directory, build both the playable simulation and a separate study exposing the ordinary planner. Every produced pair is replayed against the ordinary skirmish Wasm and checked for identical finish tick and result.

```sh
python3 build.py
rustc --edition 2024 --cfg skirmish --crate-type=cdylib --target wasm32-unknown-unknown -O shadow_study.rs -o target/shadow.wasm
node shadow_study.cjs 200001 512 > target/watch.csv
node shadow_study.cjs 200102 > target/choice.json
```

CSV rows give yard, contact tick, sugar, protein, stop reason, stop tick, first recorded nest tick for tracking and control, outcome for each, and finish tick for each. Nest checks outside active tracking occur at two-second decision times. Zero means the entrance was never recorded. One is a win and four is a loss. The single-yard form emits the common opening and both complete input tapes. The playable exercise includes only the common opening.

## Two carriers

Practice decision 6 replays 26 orders on yard 603540, stopping at tick 1590 (0:53). Both visible workers carry four units. The red home is unknown. The only difference below is one player order at the handover. The pursuit controller makes ordinary scout moves while contact lasts.

| Order | New sighting | Sugar at 1:08 | Protein |
| --- | --- | ---: | ---: |
| Continue the previous order | None | 40 | 10 |
| Follow south, also nearest on L | Contact lost at tick 1683 | 40 | 10 |
| Follow east | Nest first seen at tick 1691 | 40 | 10 |
| Collect the plum | None | 44 | 10 |

The more distant worker is useful because it stays visible long enough. The player gives up a delivery to do that. All four branches are still playing at 1:08. This selected example establishes a short-term cost, leaving the value of that intelligence for winning or defending open.

After building, run `node --test carrier-choice.test.cjs shadow-pick.test.cjs` and `node carrier-choice.test-browser.cjs`. The second test checks the separate page and query link, the shortcut, the carrier overlapping the plum, the tip of its arrow, a blank fog click and the exact first observation of the nest.
