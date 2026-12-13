# How much does first contact reveal?

In the roaming skirmish, **a single glimpse at eight seconds gave away the correct flank every time** against the current rival. The entrance itself stayed hidden until a scout got close. In 261 of 512 full AI matches neither side ever saw the other entrance. Learning where a nest is and having a reason to go there are separate design problems.

## What a scout can learn

On each map, play each seat separately against the live skirmish rival. Go to the center at the start. At eight seconds the blind probe checks the far side at its own latitude. The watch probe checks the flank of the first currently visible rival, falling back to the blind choice with no sighting. Both visit the remaining flank at 16 seconds. Stop at 24 seconds. Both probes know the two possible rows and share the same movement budget. Neither is given the occupied row.

| Starting rows | Paired searches | First rival seen | Blind entrance sighting | Watch entrance sighting |
| --- | ---: | ---: | ---: | ---: |
| Same | 508 | 6.77 s at 416 px | 13.60–13.83 s | 13.60–13.83 s |
| Opposite | 516 | 7.37 s at 390 px | 19.70–19.73 s | 13.67–13.87 s |

The watch probe switched on all 516 opposite-row searches and none of the others. Each switch saved 176 or 181 ticks, about six seconds. Entrance discovery occurred at scout distances of 391–428 world pixels. The 37.5 px fog cells use center sampling, so measured ranges vary. These are scripted scouting times. The probes ignore the economy and say nothing about winning.

## Full matches

Run the same live rival in both seats, deciding every 15 ticks. Each row below counts matches, once per seed. The two seats share a map.

| Left row | Right row | Left won | Right won | Simultaneous victory |
| --- | --- | ---: | ---: | ---: |
| North | North | 52 | 67 | 0 |
| South | South | 62 | 72 | 1 |
| North | South | 46 | 46 | 32 |
| South | North | 47 | 35 | 52 |
| Total | | 207 | 220 | 85 |

Left won 207 of 427 decisive games. In decisive opposite-row games north won 81 of 174. The clearest difference is the **84 simultaneous victories in 258 opposite-row games versus one in 254 same-row games**. Overall seat totals hide a right lean on same-row games (139–114) and a left lean across opposite rows (93–81). These are descriptive splits for one policy. Isolating geography from AI symmetry requires paired seat and row swaps on identical terrain.

Every AI seat saw an enemy surface ant first, at 398 px from its scout. Contact occurred at 6.37 seconds for same-row games and 8.63 seconds for opposite rows. Only 365 of 1,024 seats found the entrance, at a median of 80.07 seconds among those that did, 386–429 px away. In the 137 matches where only one side saw an entrance, that side won 39, lost 96 and tied twice. A struggling colony may simply spend longer exploring. These results cannot establish a cost or benefit of scouting.

**Next experiment.** Vary the rival's first destination according to visible food or travel cost. Repeat the watch probe against that policy. Then compare two active economies that differ only in whether the scout follows a sighting or returns to protect a contested route. Check with players whether the clue changes a decision before adding any discovery reward.

## Reproduce

From this directory with Rust 1.98.1, run

```sh
mkdir -p target
rustc --edition=2024 --cfg skirmish -O roaming_study.rs -o target/roaming-study
target/roaming-study > target/roaming-study.csv
```

The 512 seeds from 81000 through 81511 produce 512 full matches and 2,048 short searches. Each map yields two mirror rows and one row per search. Both controllers use only their own filtered observations. Only the report joins the two views. The harness checks opening concealment, first contact records and live vision at first entrance discovery. Times are ticks at 30 Hz. The range columns use rounded distances from the scout to the nearest currently visible enemy at first contact and to the newly seen entrance. Allied vision may contribute. Missing observations use −1. Result codes in this run were 0 for a search stopped early, 1 for a win, 4 for a loss and 5 for simultaneous victory.
