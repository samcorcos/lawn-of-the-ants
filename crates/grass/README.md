# A patch of grass

Two nests share four food sources. Get your scout home with the first load, watch the red workers commit, then decide which trail deserves the rest of your colony. Every load they carry off is one you cannot collect. Each mission takes at most two and a half minutes at normal speed.

This is the competitive campaign experiment for [#15](https://github.com/samcorcos/lawn-of-the-ants/issues/15). The player wanted a rival from the opening move. The sprinkler has no role here. The [independent design review](https://github.com/samcorcos/lawn-of-the-ants/issues/13) and [visual handoff](https://github.com/samcorcos/lawn-of-the-ants/issues/14) are tracked separately. These rules remain experimental pending review and human playtests.

## Play locally

From this directory, use Python 3 and a current stable Rust toolchain managed by rustup.

```sh
rustup target add wasm32-unknown-unknown
python3 build.py
```

Open `target/grass.html` in a desktop browser. The file includes the Rust simulation compiled to WebAssembly, Canvas artwork, sound and controls. It runs offline. The browser stores campaign unlocks and best times locally when storage is available. Moving the file or changing browsers may start a fresh campaign. A retry restarts the mission.

1. **Scout.** The clock waits for your first order. Hold **WASD** to steer past food. Click a food source or press **1–4** to collect it. If interrupting a click inside a patch’s pickup radius, the scout finishes moving to the rim. Follow the ringed worker with **Z**. It must bring food home to open a trail. Click another destination on the return trip to send it there next.
2. **Recruit.** A new trail calls up to two followers. Use **+** and **−** to change the party size. With no spare workers, adding one takes a worker from the largest other party. Ants already traveling finish the trip. **Space** pauses for planning.
3. **Raise brood.** Press **B** or use the nursery. Each brood costs 8 sugar, 6 protein and one nurse for 12 seconds after a worker becomes available. Two new workers join when it finishes. The nursery closes once you meet the mission’s brood goal. Every adult consumes one sugar per 20 seconds. Twelve consecutive seconds at zero sugar lose the colony.
4. **Watch the reds.** Both sides draw from the same supply. One ant can collect every 0.7 seconds at each site. If their queue grows, decide whether a second route can pay for its longer journey.

5. **Delegate.** Under **When food runs out**, pick a discovered route for workers from stripped fruit and insects. They stay there when the old patch refills. See [why this can cost you a race](foraging.md).

## Read and move a party

The red arrow counts ants approaching or waiting for that food, including the red scout. The field labels include returning workers and exclude the scout. Press **Q** to cycle staffed trails or click a working ant between patches. Gold rings mark the selected party. Use **[** and **]** or the size buttons to choose how many workers to move. Hover over another trail or food row to preview the new sizes. Choose the destination by name, number or click. **X** recalls the selected crew and **Esc** cancels any remaining changes. The campaign restores unfinished changes on reload.

Transfers use ordinary assignment controls, one worker per half second. If a nurse or a new discovery takes the vacancy, the transfer stops. Click **+** or **−** to take over. A loaded worker still delivers to its original trail. Selecting a party suspends empty-trail automation until the selection or transfer ends. Use **Space** to plan.

Run `node --test steer.test.cjs parties.test.cjs portion.test.cjs` after the standard build. Run `node portion.cjs target/grass.html target/tactical.html` after building both views to compare partial transfers with manual orders, including deliveries already in transit. The [contested pickup study](counterplay.md) found a narrow reversal that a fixed script bypassed. Do not use this as evidence that responding to red is necessary.

## Win the patch

| Mission | Deadline | Broods | Sugar left | Protein left | What changes |
| --- | ---: | ---: | ---: | ---: | --- |
| First light | 1:50 | 1 | 28 | 0 | The reds favor clover. Read the plum forecast before committing. |
| The rush | 2:10 | 2 | 30 | 4 | The reds head for the plum. Both nests start with 10 extra sugar or two extra workers, your choice. |
| Nightfall | 2:30 | 3 | 15 | 8 | Choose a start again. The reds can split their sugar parties. Watch the cost of keeping a large colony fed. |

Reach all targets together before the reds in the first two missions. A simultaneous finish is a draw. In Nightfall the targets are checked at dusk. If both nests qualify, the larger remaining sum of sugar and protein wins. Equal qualifying totals draw. Each win unlocks the next mission if one remains. Each mission starts both nests afresh.

## Decisions to test

| Decision | Visible clue | Price and response |
| --- | --- | --- |
| Race for plum or establish clover | Plum carries three sugar per load against clover’s two. In early heat it dries within nine seconds while clover is abundant. | Sending a scout to the plum may leave the rival alone at the clover. In an ordinary meadow a clover opening gives the rival time to strip the plum. |
| Crowd a source or split | Watch the ant queue and remaining stock. | Recruiting more can secure the next pickup but too many carriers wait or return empty. A rival can use that time to get the other source running. |
| Raise brood or bank supplies | Compare time left, adult upkeep and red reserves. | In a sprint, early growth can finish the race. At dusk the same workers can consume the winning margin. Wait too long and the nurse cannot finish. |

**Playtest question.** What did you see the red colony do that made you change an order? Retry the same meadow and reverse that decision. Record the mission, start bonus, meadow number and result. If changing the rival’s route never changes your plan, investigate before adding new systems.

## Developer checks

Run from this directory. The build step above creates `target/`.

```sh
rustc --edition=2024 --test bridge.rs -o target/grass-tests
./target/grass-tests
rustc --edition=2024 -O balance.rs -o target/grass-balance
./target/grass-balance
./target/grass-balance trace Lean 3 2 14 left
./target/grass-balance csv 22 0 all both > target/trials.csv
```

`engine.rs` advances both nests at 30 ticks per second. The browser bridge and native sweep share those transitions. `rival.rs` reads the rival's own observation and shared stock. It issues at most one command every 2, 1 or 0.5 seconds as the missions advance. The browser can display both nests. The [observation layout](ABI.md) describes the boundary.

For the trace, the arguments after the policy name are mission, bonus, zero-based seed and seat. The UI shows seed 14 as Meadow 15. Seeds 0–21 combine 11 event timings with two pickup priorities on a single map. Further sequential seeds repeat those cases. Compare the same policy from both seats. The [balance observations](findings.md) describe controlled trials and remaining difficulty concerns. The native sweep can deliberately spend beyond the brood goal to test the risk that the browser guard prevents. Human competitiveness remains unproven.

With Playwright and Chromium installed, run `node campaign.cjs` for all three grass missions and two fallback comparisons using a controlled clock. Run `node advice.cjs` to verify scouting, crew and refill prompts through all three races. Run `CHECK_END=1 node test.cjs` for pointer, keyboard, loss, retry and layout checks. Screenshots stay under `target/qa/`.

## Optional campaign host

The standalone build works on its own. When the campaign host supplies `window.expedition`, it manages briefings, checkpoints and the colony journal across the three grass missions and the backyard. Choose **Colony** to save and leave a race. Resuming replays recorded orders through the same Rust simulation and pauses for your next move.

With the campaign and backyard sources present, run `python3 ../../campaign/build.py` from this directory and open `../../campaign/target/lawn.html`. Run `node ../../campaign/journey.cjs` to verify all four wins and reloads during both stages.

## Campaign scope and art

The grass stage introduces survival and competition together. The proposed progression continues with the backyard (rival territories and daughter nests), garden (specialization), house (human attention), neighborhood (migration), surrounding ecosystem (diverging lineages) and region (adaptation across habitats). The longer-term [species mission trees](../../docs/design.md) still define full campaign victory. Territorial conflict, persistent daughter colonies, evolution, network play and the macro 3D camera remain future work.

The [field notes](field.md) distinguish observed ant behavior from the shortcuts used here. The temporary soil and grass backdrop `habitat.png` was generated for this experiment with OpenAI ImageGen. Canvas draws the nests, food, trails, workers, shadows and labels over the backdrop. See the repository's [code license](../../LICENSE), [creative asset terms](../../LICENSE-ART) and [notices](../../THIRD_PARTY_NOTICES.md).

See the [placement test](reversal.md) and [rival commitment test](commitment.md) for the limits of reacting to visible traffic at slower input rates. Neither changes the playable map.

[Play with the overhead camera](tactical/README.md) using the same races and a separate build with live 3D workers.
