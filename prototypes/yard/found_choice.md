# Is a shorter food trail worth the march?

**Two starts reward opposite decisions.** Both use the [mixed opening](first_sweep.rs), the left seat and the live rival. The first expedition would send three workers, ten sugar and four protein south. The scripted comparison holds both colonies’ orders identical up to that decision. Subsequent orders respond to the changed world.

| Yard | Decision | Pantry sugar | Largest reported plum nearer a known planter | Launch south | Wait four seconds then launch | Stay home |
| --- | --- | ---: | ---: | --- | --- | --- |
| 104191 | 18 s | 30 | 36 | Win | Win | Loss |
| 104027 | 28 s | 39 | 16 | Loss | Loss | Win |

These examples were selected after testing. They demonstrate consequences under one planner. They do not establish a forced win or that players notice the tradeoff.

## Does the cue travel to other maps?

The pilot on seeds 101000–101319 suggested a rule. Accept the first planned expedition if pantry sugar is below 35, half the victory target, and a known plum reports at least 28 sugar, seven loads, closer to a discovered planter than to home. Either planter qualifies. The rule never changes the planner’s destination. Reports can be stale. The test uses no hidden stocks, rival styles or privileged coordinates.

**Wins in 2,048 starts per row** on separate seeds 104000–105023. Each map gives both seats. The test colony steers to the center first, then uses [the economic planner](rival.rs) every two seconds. The rival decides every half second in live play and every two seconds in the equal-pace comparison. Draws are excluded from wins.

| Rival | Cue and launch timing | Never | Always | Plum only | Low sugar only | Both | By 28 s | No rival visible |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Live | Read four seconds earlier | 160 | 188 | 206 | 215 | 208 | 208 | 166 |
| Live | Read two seconds earlier | 160 | 188 | 208 | 201 | 195 | 208 | 190 |
| Live | Read at launch | 160 | 188 | 209 | 193 | 189 | 208 | 175 |
| Live | Read at proposal, delay launch four seconds | 160 | 145 | 171 | 170 | 172 | 158 | 141 |
| Equal | Read four seconds earlier | 1,238 | 842 | 1,013 | 1,272 | 1,298 | 1,040 | 912 |
| Equal | Read two seconds earlier | 1,238 | 842 | 1,013 | 1,273 | 1,293 | 1,040 | 893 |
| Equal | Read at launch | 1,238 | 842 | 1,015 | 1,246 | 1,268 | 1,040 | 879 |
| Equal | Read at proposal, delay launch four seconds | 1,238 | 849 | 1,013 | 1,233 | 1,249 | 1,007 | 910 |

**Keep this as a player decision.** With four-second-old evidence at equal pace, both cues gained 102 wins and lost 42 against staying home (+2.9 ±1.5 percentage points). Delaying action for four seconds after the proposal left 35 gains and 24 losses (+0.5 ±0.9). At live pace a simple clock rule matched both cues with four-second-old evidence. Acting whenever no rival was in sight performed poorly. These checks give little reason to automate that advice.

The [harness](found_choice.rs) replays three full branches per seat and pace. At the first launch proposed by the planner, accept it, refuse all expeditions, or take normal economic actions for four seconds before trying the same site once. Never retry. The program checks the common command histories and same-tick rival orders. The [scorer](found_choice.py) selects branches using the recorded cues. The clock control accepts proposals up to 28 seconds, the pilot median. Older observations can precede eligibility. Only the last row per pace tests waiting after a real opportunity.

The planner proposed a launch in 2,020 live and 2,034 equal starts. The delayed plan could still send in 1,814 and 1,833 respectively. All starts count, including those with no proposal. Pilot and check together cover 16,128 matches. Uncertainty is an approximate 1.96 standard errors across paired map means, with both seats grouped. The pilot explored multiple cues. This comparison cannot establish human difficulty or generalize across rival policies.

## Reproduce

From this directory using stable Rust and Python 3, run

```sh
mkdir -p target
rustc --edition 2024 --cfg skirmish -O --test found_choice.rs -o target/fc-tests
target/fc-tests
rustc --edition 2024 --cfg skirmish -O found_choice.rs -o target/fc
target/fc 101000 320 >target/fc-pilot.csv
target/fc 104000 1024 >target/fc-check.csv
python3 found_choice.py target/fc-pilot.csv
python3 found_choice.py target/fc-check.csv
for yard in 104191 104027
do
    target/fc snapshot "$yard" >"target/$yard-snapshot.json"
    for branch in go stay late
    do
        target/fc demo "$yard" "$branch" >"target/$yard-$branch.json"
    done
done
```

Each CSV row records a cue age in seconds. The simulation runs at 30 Hz. Pace and proposal time are ticks. An absent proposal has `at=0`. Results 1, 4 and 5 mean win, loss to the opponent and simultaneous finish.

The demo takes a one-based yard number. Reset the skirmish with `yard - 1`. Apply each `[tick, x, y, action]` in `plan` at the start of that tick and use `(-1,-1,0)` otherwise. Stop before `at` to take control. Yard 104191 reaches tick 540 after nine orders and Yard 104027 reaches tick 840 after fourteen. Compare against the 6,848-value snapshot. In direct Wasm playback all six tapes matched native end ticks and results. One or two heading fields per snapshot differed by less than 0.000001 radians.
