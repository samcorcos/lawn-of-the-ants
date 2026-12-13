# Does the rival's first move change the right response?

**Rarely.** In the [#13 design test](https://github.com/samcorcos/lawn-of-the-ants/issues/13), changing only the rival's opening produced disjoint sets of winning replies in three of 440 paired starts across the two new layouts. The existing map had two such starts in 220. A player could exploit a visible opening under specific conditions. These reversals are too scarce to teach a reliable counter.

## Mirrored matches

The first two rows use new test geometries held out from the original balance work. Only food locations changed. Weather, stocks, costs and pickup priority still follow the [original rules](README.md). The third row is the playable map as a control.

| Geometry | Brood rush | Fast sugar | Reserve flank | Disjoint winning replies |
| --- | ---: | ---: | ---: | ---: |
| A · plum between nests, clover on the outer edge, protein on flanks | 150 | 220 | 0 | 0 |
| B · two central protein sources, clover on left flank, plum on right | 162 | 199 | 68 | 3 |
| Original · both sugar sources on centerline, protein on flanks | 178 | 162 | 20 | 2 |

Each policy column counts outright wins with active steering out of 440 matches per map. The last column counts **paired** starts out of 220 where at least one policy won against each opening and none won against both. A and B use the same 110 mission, bonus and timing combinations as the original. Running each from both seats tests map bias. The 22 seeds encode 11 weather offsets and two pickup priorities, so these trials are repeated conditions.

- **Dominance.** No active policy won over 75% across both maps and openings. The highest individual cell on a new layout was fast sugar on A against a clover opener, 156/220.
- **Avoiding the plum.** On A the reserve script never visited the middle plum and lost or failed to win every active match. The clover on the edge is still accessible to both sides. This compares a conservative strategy with two aggressive ones. It cannot isolate the effect of location from the ten-sugar reserve or rule out better flank strategies.
- **Seat bias.** On B against a clover opener, fast sugar won 82/110 from the left but only 34/110 from the right. The reserve script won all 68 of its victories from the left. Keep B out of the playable campaign until the food asymmetry is addressed.
- **Opening reversal.** On B in Nightfall with the pantry bonus, right seat and seed 5, brood rush alone beat the clover opening. Fast sugar alone beat the plum opening. Seed 13 on the left did the same. The third disjoint reversal had multiple winning replies on one side. On the original map, mission two with the pantry bonus, seed 8 on the right and 19 on the left, reserve flank alone beat clover and fast sugar alone beat plum.

## Removing steering after the first two trails

| Geometry | Active | Park the scout | Repeat sugar trips |
| --- | ---: | ---: | ---: |
| A | 370 | 56 | 56 |
| B | 361 | 88 | 98 |
| Original | 340 | 56 | 56 |

Each cell covers 880 matches across the two interactive policies. Parking frees the input opportunity for workforce orders. Repeating a known sugar route keeps the scout productive, preferring clover when available. Both controls lose access to new discoveries after the second successful trail. This measures the combined value of opening further routes and switching work. A further comparison after every route is open would isolate switching. Steering can hurt a fixed strategy. On the original map, the reserve script alone won 20/440 with active orders and 44/440 with repeat sugar trips.

## Reproduce

From this directory run the following.

```sh
mkdir -p target
rustc --edition=2024 -O --test balance.rs -o target/layout
target/layout
target/layout --ignored --nocapture mirrored_layouts
```

The matrix covers 3 maps × 5 selectable mission starts × 22 seeds × 2 seats × 2 rival openings × 3 policies × 3 steering modes = 11,880 matches. Each is replayed from both order streams and checked against all 720 terminal observation values. The routine suite checks the seed 5 reversal and direct route selection in both test layouts. The original map's 7,128-row balance CSV remained byte-identical.

The rival sends its first scout to clover or plum, then uses the existing AI and mission cadence. The test pilot waits a second, by which point the rival's route is visible. Each side sees its own observation with the seed masked. The scripts themselves never read the opponent's orders. The pilot issues at most one input per second. Brood rush uses Split, opening the near insect and raising brood immediately when affordable. Fast sugar uses Pack, prioritizing the plum with an uncapped clover crew. Reserve flank uses Near, collecting only clover and its own insect while retaining ten sugar after brood purchases. The evaluator compares the three possible replies after each pair of trials.

These are scripted tests. A useful next trial would ask people to explain the red colony's first route and act on that information. First test whether a longer visible rival commitment, with the same rules for both seats, creates more robust reversals.
