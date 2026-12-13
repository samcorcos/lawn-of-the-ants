# Backyard balance check

The first priority for playtesting is the cost of changing orders. Sweep won 151 of 256 games when it could issue one order every half second. Giving the same script one order every two seconds cut that to 37 wins, even though it still found 9.1 patches on average. The race rewards quick follow-through after discovery. Watch whether people lose because of an interesting choice or because they cannot issue enough orders.

## Reproduce

From this directory, using a recent Rust toolchain, run the following commands.

```sh
rustc --edition 2024 -O balance.rs -o /tmp/yard-check
/tmp/yard-check 128
/tmp/yard-check 128 0 all csv > /tmp/backyard.csv
/tmp/yard-check 1 7 ring trace
```

Arguments are seed count, first seed, policy and output mode. The trace prints both seats' orders and stores to stderr for diagnosis. CSV seat 0 is the left colony. Result codes are 1 win, 2 timeout, 3 starvation, 4 rival win and 5 draw.

The native harness ran 14 policies on seeds 0–127 in both seats against the production rival, for 3,584 runs. Each controller uses its own filtered view. Scripts follow fixed scout circuits rotated around home and send at most one command per decision. No script reads the map generator, seed or other colony's stores. Mirrored self-play runs the same match twice to report both perspectives. The 128 maps are the unit of comparison.

## Results

Wins are out of 128 per seat. Means pool both seats. Orders count issued commands, including any that produce no change. No match reached the 240-second timeout or ended through starvation.

| Policy | Left wins | Right wins | Mean seconds | Mean orders |
| --- | ---: | ---: | ---: | ---: |
| Idle | 0 | 0 | 84.3 | 0.0 |
| Clover | 0 | 0 | 84.3 | 5.0 |
| Tour | 0 | 0 | 84.3 | 11.0 |
| Ring | 54 | 55 | 83.4 | 104.0 |
| Center | 81 | 83 | 80.2 | 84.6 |
| North | 74 | 75 | 81.5 | 100.6 |
| South | 70 | 68 | 81.1 | 99.8 |
| Raid | 41 | 41 | 85.0 | 95.2 |
| Slow | 2 | 3 | 85.3 | 42.3 |
| Sweep | 76 | 75 | 81.1 | 84.0 |
| Pace | 19 | 18 | 84.9 | 41.7 |
| Steady | 21 | 20 | 84.6 | 47.2 |
| Calm | 12 | 12 | 84.8 | 31.3 |
| Mirror | 5 | 3 | 84.4 | 121.3 |

- **Controls.** The opponent always beat inactivity, tending only the starting clover, and scouting without managing the colony after the first two seconds. These controls never raise brood. They test rival completion.
- **Openings.** Ring circles home. North and South sweep opposite flanks. Center heads straight into shared territory and gives plum extra weight. Sweep crosses the middle before circling home. Raid scouts the opposing nest first. Slow and Pace repeat Ring and Sweep at two-second intervals. Steady and Calm use Sweep's route with fewer reassignments and no manual recalls, at one and two seconds respectively.
- **Contact.** Every run exposed a rival ant at least once when sampled every half second. Median first contact was 49 seconds for Idle, 37.5 for Center and 12 for Raid. Only Raid and Mirror found the rival nest, both on every map. Seeing an ant in the simulation does not guarantee the player saw it on camera.
- **Symmetry.** Mirror produced 120 draws, five left wins and three right wins across 128 unique maps. No independent script's win counts differed by more than two between seats. This is a regression check for large seat advantages.
- **Strategy.** On seed 2, Center won with 42 sugar while Ring lost with 31. On seed 7, Ring won with the rival one sugar short while Center lost with only two completed broods. Route and resource priorities both vary in this comparison. Test seeds 43, 71, 85, 94 or 127 for a gentler introduction. All three sparse policies Pace, Steady and Calm won from the left there.

A script beat the rival from the left on **116 of 128** maps. No tested script won from that seat on seeds 3, 4, 10, 18, 42, 69, 70, 86, 88, 122, 124 or 126. These merit investigation. The search was limited to fixed circuits with simple allocation rules. It cannot establish that any seed is unwinnable or predict win rates against experienced people.
