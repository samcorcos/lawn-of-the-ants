# Grass campaign · balance observations

## First runs

**Look at the plum timer before choosing where to go.** In mission one the clover and near protein route won all eight early-heat cases, losing every ordinary one. The plum and near protein route won all 14 ordinary cases and lost every early-heat one. The terrain and weather make the choice meaningful. Both scripts continued directing workers after opening.

**There is a winning line for all 110 selectable starts.** At least one independent script won each of the 22 meadows for mission one and each of the two starting bonuses in missions two and three. That establishes feasibility for these rules. It does not establish a fun difficulty curve or human competitiveness.

| Left-side approach | First race | Second, pantry | Second, workers | Dusk, pantry | Dusk, workers |
|---|---:|---:|---:|---:|---:|
| Idle | 0 | 0 | 0 | 0 | 0 |
| Explore and breed, leave assignments alone | 4 | 0 | 0 | 0 | 0 |
| Equal sharing across active patches | 14 | 18 | 8 | 21 | 0 |
| Start with plum and keep clover at four workers or fewer | 16 | 20 | 10 | 15 | 2 |
| Same opening, allow all spare workers at clover | 17 | 22 | 19 | 12 | 11 |
| Same uncapped clover, postpone brood until late | 0 | 0 | 0 | 10 | 20 |
| Raise brood whenever affordable | 14 | 20 | 2 | 0 | 0 |
| Choose a script by visible conditions | 22 | 22 | 22 | 21 | 20 |
| Same choice with one-second inputs | 18 | 22 | 15 | 18 | 6 |
| Built-in rival playing both seats | 11 | 11 | 11 | 11 | 10 |

Cells are victories out of 22. Draws and timeouts do not count as wins. The last mirror matchup had two draws. Across all nine engine combinations of mission and bonus, identical AI against itself produced 98 left wins, 98 right wins and two draws. This includes four extra combinations only available in the engine. Counting the swapped mirror again would duplicate those matches. Symmetric results under self-play do not imply all strategy pairs are equally favored by seat.

## What to test with players

- The delayed-brood script conserves sugar by keeping the workforce small. It starts the first dusk brood with under 55 seconds left, then repeats with under 38 and 21 seconds remaining. It fails every earlier race. The early-growth and late-growth scripts share the same scouting and allocation code.
- The adaptive script reads clover abundance for the opening race. It uses plum-first with unlimited clover assignments in the second race, skipping the far protein patch with extra workers. At dusk it shares evenly with pantry and delays brood with extra workers. It won 107 of the 110 visible configurations. These are development cases used to choose that combination. It did not learn from unseen games.
- Slowing the adaptive script from two input opportunities per second to one reduced dusk victories with extra workers from 20 to six. The faster script issued a median of 119 commands in 150 seconds for that matchup. This sensitivity may reflect exact pickup timing as well as speed. Check whether a player can express a strategy without continual clicking.
- Spending beyond the third brood can make a mission unwinnable. In all 44 left-seat dusk cases under the always-breed script, eventually even collecting all remaining protein and returning every carried load would leave too little to meet the goal. The first detected shortfall occurred at median 86.25 seconds for pantry and 93.75 for extra workers, in a 150-second mission. Warn before the commitment or offer immediate retry when recovery is impossible. The diagnostic waits for the final refill and ignores remaining travel time, so some losses may be determined earlier.
- The rival can still be improved. It follows a predictable opening. Replay losses and gather real player timings before granting more orders or knowledge. A worker-heavy opening should be a different economic choice, not a dexterity test.

## Reproduction

From the folder containing `balance.rs`, `engine.rs` and `rival.rs`:

```sh
rustc --edition 2024 -O balance.rs -o /tmp/grass-balance
/tmp/grass-balance
/tmp/grass-balance trace Lean 3 2 14 left
/tmp/grass-balance csv 22 0 all both > /tmp/grass-trials.csv
```

Each row is one complete match at 30 ticks per second. The 7,128 rows cover 18 scripts including the mirror control, three missions, three bonus codes, 22 seeds and two seat assignments. Bonus 0 is the basic start, 1 adds pantry stock and 2 adds workers. The campaign offers only 0 for the first race and 1 or 2 thereafter. The same bonus applies to both colonies. Seeds select 11 event offsets and two pickup priorities. More sequential seeds repeat these cases. There are no independent draws of random worlds here.

The decision scripts receive only their own side's observation, choose at most one action per half second and do not read the seed. The rival retains its production cadence. The table follows the player's usual left seat. Use the paired right seat to test map bias. Traces print commands and visible resources; only the evaluator inspects both colonies. The CSV's final column is the first half-second observation of a definite protein shortfall, or -1 if none was observed.
