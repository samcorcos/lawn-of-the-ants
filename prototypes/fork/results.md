# A fixed two-order script beats the fork

**Reject this version of the fork for gameplay.** With individual waypoints, send three haulers to the crack at tick 0, then issue a three-hauler order for the rim at tick 60. Stop playing after two seconds. This wins **24 of 24** comparisons. Grouping the workers also wins all 24. Removing crack turnbacks leaves both perfect records intact. The player never needs the opening clue or the counter. Escort never turns a matched loss by either waypoint into a win. Keep the existing game unchanged.

## What the scout costs

Each row replays the same intention at the earliest legal times. Red either holds its opening or matches the first observed diversion with two workers. Wins cover three starts, both red responses, both seats and both pickup priorities. The remaining columns show start A with red matching and turnbacks on. Both sides use the same control scheme.

| Scheme | Wins with turnbacks | Wins without | Second order tick | First deposit tick | Clover sugar | Scout occupied ticks | Final sugar delivered, player vs red |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Reassign at home | 0/24 | 0/24 | 60 | 111 | 24 | 0 | 32 vs 46 |
| Individual waypoint | 24/24 | 24/24 | 60 | 141 | 24 | 0 | 41 vs 39 |
| Grouped waypoint | 24/24 | 24/24 | 60 | 141 | 24 | 0 | 41 vs 39 |
| Escort | 12/24 | 12/24 | 156 | 141 | 20 | 354 | 37 vs 39 |

All four player plans cost two orders. Red spent one. The second crew order supersedes the pending first before anyone can leave home again. Under both waypoint schemes, red sees the turn at tick 6 and the player sees two matching red workers at tick 36. The next order is already fixed. Escort releases at pickup but must walk back before leading again. The 354 ticks count waiting and outbound travel, excluding the return. Two fewer clover loads reach home by tick 900.

## Failed predictions and recovery

* **Opening clue.** At tick 0 red sends four to the crack in A, or one there and three to the rim in B. Sending three individually to the quieter route wins 8, draws 0 and loses 16. Masking the clue and defaulting to the crack gives the same record. Both wait on low sugar. No same-size one-order comparison reverses the winning route between A and B across both seats and priorities. Testing both orders of the fixed split also yields no such reversal.
* **Low sugar.** A-low starts with five sugar. Upkeep spends one at tick 86. The first clover load at tick 111 brings the pantry to six, short of the eight needed. With no diversion, nursing starts at tick 132. Waiting for the first delivery never changes a stable loss to a stable win in any of 48 matched single-order comparisons with turnbacks, or 48 without. **Both sides complete the brood in all 7,680 runs.** No starvation. Only the delivery margin distinguishes outcomes.
* **Wrong turn.** Start on the busier route, then switch the same count at the earliest legal tick. Individual waypoints recover four stable losses out of 18 comparisons with turnbacks. This spends a second order. In A the three-worker recovery is precisely the winning fixed script.
* **Red response.** Start on the quieter route and switch only after seeing two or more new red workers on that route after the initial crossing clears. Individual waypoints trigger 24 switches in 36 matching runs and zero in 36 hold runs. One of 18 matched comparisons converts a loss to a win. In B with a two-worker order and red matching, the margin moves from −2 to +6. This is weaker than the blind two-order plan.

## Test boundaries

[Study](study.rs) and [fixture](world.rs) implement the isolated [#65 comparison](https://github.com/samcorcos/lawn-of-the-ants/issues/65). Escort and forced turnbacks are fictional. The 40 policies cover staying, 12 single orders, 12 fixed splits and five cue or recovery policies at each of two, three and six workers. Singles and splits try immediate and first-delivery starts. The 12 split controls were added after seeing the initial recovery results to equalize input budgets. The staged opening costs red no tactical input. Scores prioritize finishing the requested brood, then newly delivered sugar by tick 900 at 30 Hz.

| Setting | Wins | Draws | Losses | Outcomes sensitive to pickup priority |
| --- | ---: | ---: | ---: | ---: |
| Turnbacks | 336 | 216 | 3,288 | 33/960 matched sets |
| No turnbacks | 272 | 268 | 3,300 | 33/960 matched sets |

Each set contains four runs. A stable conversion requires losses across all four turning into wins across all four. For comparing control schemes, it must also take no more player inputs. Mirroring seat and priority preserves every recorded field. Totals count policy variants, including repeated trajectories, on one layout. They cannot estimate human win rates. The study checks hidden orders before contact, verifies identical decisions when openings are masked and restores an in-memory snapshot at tick 45 in each run. The [tests](tests.rs) include a loaded return. No campaign save or player trial is involved. Enjoyment remains open.

```sh
mkdir -p target
rustc --edition=2024 --test study.rs -o target/fork-tests
target/fork-tests
rustc --edition=2024 -O study.rs -o target/study
target/study
```

Add `--rows` for every trial. The paired margins on each policy line show both pickup priorities for A, B and A-low with red holding, then matching. `contact=false` removes turnbacks only. Queues and local sightings remain.
