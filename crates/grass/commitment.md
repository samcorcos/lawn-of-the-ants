# Is red traffic useful at a slower pace?

**Only on one test map, and mostly in First light.** When the reds stayed with their first sugar route for up to 18 seconds, the script that read red trail counts won 85 of 280 held-out races on the [symmetric candidate](reversal.md). Hiding the counts from that decision reduced wins to 74. On the playable map both scripts won 48. Keep the game unchanged.

## What a player could see

The scout opens the near insect at the start. Six seconds in, the player can see the number of red workers traveling on each sugar trail, the plum forecast and whether clover is in bloom. Choose clover or plum then. Both replies lead to the same Pack controller, limited to one order every two seconds. If the plum has dried up, both take clover.

The red trail with more workers correctly identified the first red order in all 1,120 held-out decisions. The observed cues were identical with and without continued commitment. **Seeing where the rival started did not tell the pilot how long the rival would stay.** The test checks this before comparing decisions.

In ten of the eleven gains, the candidate had ordinary weather in First light. More red workers were traveling on the plum trail. Contesting the plum instead of sending the scout to clover won. In the remaining gain, Nightfall with the pantry bonus, red plum traffic favored going to clover. Only seed 15 on the right produced that extra win. This is too little evidence for a universal instruction to match or avoid the rival.

## Removal tests

| Map and red behavior | Ignore traffic | Use traffic | Best with hindsight | Reversals |
| --- | ---: | ---: | ---: | ---: |
| Playable, first order only | 26 | 26 | 28 | 0 |
| Playable, sustained | 48 | 48 | 48 | 0 |
| Candidate, first order only | 40 | 40 | 54 | 2 |
| Candidate, sustained | 74 | 85 | 85 | 11 |

Wins are out of 280 per row. Hindsight counts a race if either reply wins. Reversals are out of 140 paired starts. They require opposite, uniquely winning replies to the two red openings. **Zero reversals in every row repeated in the same direction across both seats and both pickup priorities.** On the candidate with sustained commitment the cue changed 36 decisions, gaining 11 wins and losing none. Wins were 42 left and 43 right.

The first-order control sends the rival to clover or plum, then hands back to the ordinary rival. In the sustained arm, before second 18 a proposed scout trip to the other sugar patch goes to the original sugar source if stocked. No worker orders, brood requests or protein destinations are overridden. This changed at least one command in 360 of 560 held-out playable-map games and 392 of 560 candidate games. The rival becomes easier to beat even when its traffic is ignored. That effect is larger than the benefit of reading traffic.

The candidate's 36 changed decisions gave **zero** extra wins when the commitment was removed. Fitting both pilot versions again on the control arm improved them equally to 52/280. The next question is whether players can react when the rival visibly *renews* an order, after seeing the first wave come home. A hidden duration is a weak basis for a decision.

## Reproduce

```sh
mkdir -p target
rustc --edition=2024 --test -O commitment.rs -o target/commitment
target/commitment --exact commitment_matrix --nocapture --test-threads=1
```

The [experiment](commitment.rs) runs 3,520 games. Each of four rows uses five selectable mission starts, eleven weather schedules, two pickup priorities, both seats, both openings and both replies. Calibration used schedules 0, 1, 2 and 7 with both pickup priorities, 1,280 games overall. The other seven schedules supplied 2,240 validation games. These schedules were withheld from fitting this decision only. The maps and weather have appeared in earlier studies. No human trials are included.

Calibration picks the higher-win reply for the map, mission, bonus and clover bloom, using the sustained rival. The informed version additionally groups outcomes by which red trail has more traveling workers. A tie uses the pooled answer, then clover in heat or plum otherwise. Both versions stay frozen across the removal test and never read seed, future result or the rival's commitment setting. Both are scored from the same pair of runs, whose first six seconds agree. The rival reads only its own observation. No game or campaign rule changes.
