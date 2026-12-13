# When two food trails turn red

On **Yard 162761 at 1:22**, look south of the center. Red workers are taking food from both patches. The pantry holds 32 sugar, 2 protein and 2 broods. The finish requires 70 sugar, 12 protein and 3 broods. Should you leave anyone on the protein trail?

| Player report | Workers assigned | At 1:22 | At 1:26 if you wait |
| --- | ---: | --- | --- |
| Caterpillar 5 | 2 | 16 protein, 1 red | 8 protein, 2 red |
| Split plum 6 | 4 | 24 sugar, 1 red | 8 sugar, 3 red |
| Clover 10 | 0 | 14 sugar seen 8 seconds ago | Same report, now 12 seconds old |

Both working trails stay visibly contested for these four seconds. The clover is a gamble. Leaving the caterpillar looks costly when protein is scarce, but workers already away finish their trips. Moving both crews changes the *next* trip for six workers.

## Try the decision

Open **Contested trails** in the skirmish menu or open `target/decision-4.html`. The simulation plays the opening orders and pauses before tick 2460. At full zoom out, drag around the workers on the two southbound trails, roughly from (1550, 1460) to (2050, 2230) in world coordinates. Check for **2 trails · 6 workers**, then click **Clover 10** once. Shift+Q at full zoom would select other trails too. Compare with Q to select just one of the two trails, or let both keep working.

| Action at 1:22 | End tick | Sugar | Protein | Broods | Result |
| --- | ---: | ---: | ---: | ---: | --- |
| Move both crews | 3589 | 70 | 18 | 3 | Win |
| Move only the caterpillar crew | 3626 | 59 | 18 | 3 | Red wins |
| Move only the plum crew | 3626 | 67 | 18 | 3 | Red wins |
| Keep both working | 3626 | 53 | 18 | 3 | Red wins |

Moving both at 1:26 still wins at tick 3589, with 14 protein. The grouped order wins at 115 of 121 start ticks from 2460 through 2580. Delays of 97–99 and 112–114 ticks lose. Across this same window we checked every single staffed trail sent to each other eligible known patch or recalled. None of those 5,338 choices won.

This yard and timing were selected after a search. The comparison tests one group order against one single-trail order or waiting, followed by the same planning policy. A player could also move trails individually in succession. The point of the box is making a coordinated response easy. The test establishes neither a general strategy nor how easily players spot the opportunity.

## Reproduce

From this directory, with stable Rust, run

```sh
mkdir -p target
rustc --edition=2024 --cfg skirmish -O pressure.rs -o target/pressure
target/pressure
target/pressure --all
target/pressure demo both 0 > target/pressure-now.json
target/pressure demo both 120 > target/pressure-later.json
```

The default checks the grouped timing window and the four choices at 0, 2 and 4 seconds. `--all` adds the single-trail sweep. Demo choices are `both`, `caterpillar`, `plum` and `stay`, with a delay of 0–120 ticks.

Reset the skirmish with seed 162760. Apply each `[tick, x, y, action]` in the JSON plan at the start of that tick. All other ticks use `(-1,-1,0)`. The clock runs at 30 Hz. The opening steers to (1800, 1200), then [the economic planner](rival.rs) decides every 60 ticks through tick 2400. During ticks 2460–2819 the test colony only issues the chosen trail order. At tick 2820 (1:34) the planner resumes every 60 ticks using its own observations. Its later orders can differ across branches. [Red](first_sweep.rs) decides every 15 ticks throughout.

The group uses the same minus and plus orders as [the single-trail controls](skirmish.js), in [discovery order](formation.js). At the chosen tick and 15 ticks later, release one worker from slot 3 (action 20). Then release four from slot 14 (action 31) at offsets 30, 45, 60 and 75. Follow each release one tick later with a send to slot 13 (action 14). There is no instantaneous transfer or special group command in the simulation.

## Playback checks

In the desktop campaign host, scripted browser controls completed the opening, one box drag and one destination click, then the planner continuation. The immediate and four-second runs both finished at tick 3589 and left the existing campaign save intact. A separate check against the skirmish Wasm and the actual selection dispatcher matched the Rust command sequence and result at every grouped timing and for all four choices at 0, 2 and 4 seconds. These are automated checks. Whether the cues help a player make this decision remains untested.

## Split the trail

Open decision 5 on Yard 400433 at 1:31. The pantry has 48 of 70 sugar, 8 of 12 protein and all three broods. A red ant passes Fly 11. That sighting alone says nothing about its destination. Press **Q** for Clover 1, choose a count with **[** and **]**, then click Fly 11. Loaded workers finish their trips.

At the pause, with no further orders, sending none leaves the colony short of protein (71 sugar, 8 protein). Sending one wins with 71 and 12. Sending two or three leaves too little sugar (66 or 52, both with 20 protein). Run `node split-window.test.cjs` after building. Across 21 half-second delays from 0 through 10 seconds, one always wins, two wins from 3.5 seconds on, and zero or three always lose. These 84 continuations come from one position. They test a labor decision, not general balance or whether seeing a rival improves play.

Run `node split.test-browser.cjs` and `node split-finish.test-browser.cjs` for selection and a separate continuation of Contested trails. With its seven follow-up orders fixed, moving two or three of the four plum workers immediately wins. Waiting even three ticks can let all four win too. That continuation differs from the planner above.
