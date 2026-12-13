# When does a daughter nest pay for itself?

**Moving the plum makes home competitive. Moving the protein also changes where to scout first.** On seed 646, the same opening won from either seat with 57 units delivered to the daughter. Exchanging the large plum with a smaller one on the edge cut those deliveries to 28. The rival that stayed home won both games.

## Experiment

Keep every food position, site ID, opening clover, nearby fly, package of food and mirrored pair. Exchange only the contents of two sites and their opposite partners. Variant 1 moves the 36-unit plum to the outer plum's location. Variant 2 exchanges a 24-unit central insect with a smaller fly on the flank. Variant 3 does both. The insect swap changes load size as well as food quantity. Variants deliberately relax the ordinary backyard's guarantee of a large central prize of each kind. On 33 of 128 maps the insect swap places at least 30 protein within 1,000 pixels of home. The ordinary backyard and the fixed [baseline study](planter_rival.md) remain unchanged.

Run the standard center-first rival against six alternatives at one decision every 15 ticks. Each matchup uses seeds 640–767 in both seats, so 256 runs represent 128 distinct maps. Each player sees its own filtered observation only. Mirror repeats a game from opposite perspectives. The full study has 6,144 runs.

- Home removes the two dispatch eligibility flags from the other copy of the same controller. Everything else, including scouting and gathering, stays identical until a different order occurs.
- Flank redirects exploration toward the outer edge first. Worker allocation, brood and expansion decisions still use the same policy. FlankHome combines both changes.
- Previous uses the original backyard policy under the new goals. Idle sends no orders. Mirror uses the standard rival on both sides.

## Results

The first three numbers in each row are standard rival wins, losses and draws against Home. The remaining columns show its wins against other opponents, each out of 256.

| Layout | Home W / L / D | FlankHome | Flank | Previous | Idle |
| --- | --- | --- | --- | --- | --- |
| 0 · Standard | 181 / 75 / 0 | 198 | 167 | 228 | 256 |
| 1 · Plum outside | 122 / 130 / 4 | 171 | 167 | 221 | 256 |
| 2 · Insect outside | 120 / 114 / 22 | 83 | 77 | 129 | 256 |
| 3 · Both outside | 54 / 186 / 16 | 68 | 76 | 119 | 256 |

Against Home, moving the plum reversed a win into a loss in both seats on 31 maps. Mean food delivered through the daughter fell from 71.5 to 54.8. Moving the insect instead reversed 34 maps. Moving both reversed 65. Both colonies still made contact in every Home comparison at this sampling interval. No run ended in starvation. There were two timeouts against Previous on variant 3, and ten in Mirror across all layouts. Mirror drew 220, 210, 218 and 222 times respectively.

Selecting the variant used by the expedition for each seed gives 33 standard, 32 plum, 31 insect and 32 combined maps. Across these selected games, the standard rival beat Home 123 times, lost 127 and drew six. It won 121 games against Flank and 176 against Previous. It finished all 256 Idle games.

**The rival still overcommits.** It dispatched on 248 of those 256 games against Home, including 126 losses. Mixing maps exposes a weakness that the aggregate win rate hides. Next compare waiting for a second observation against immediate dispatch when the middle is poor. Players also need a fair way to anticipate a promising flank from what they see. Check whether people can explain the risk and change plans. The scripted controls cannot establish human difficulty, readability or the usefulness of every founding rule.

## Reproduce

Run from this directory. The output includes result codes 1 for a win, 2 for timeout, 3 for starvation, 4 for an opposing win and 5 for a draw. Food counts report daughter deliveries, and contact samples visible opposing ants once per decision. For the expedition subset, keep only rows whose variant equals the top two bits of the wrapping 32-bit product of `seed ^ 7` and `0x9e3779b9`.

```sh
mkdir -p target
rustc --edition 2024 -O --test mix_study.rs -o target/mix-tests
target/mix-tests
rustc --edition 2024 -O mix_study.rs -o target/mix-study
target/mix-study 640 128 > target/mix.csv
```
