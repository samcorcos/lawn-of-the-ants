# Three shelters

[Play the desktop experiment](PLAY.md) from first contact or start at the nest. A short blind regroup beats the four original presets. A different shared reply beats the two split defenses, but takes 26 seconds longer than responding to the lighter defense in the matched four-order test.

This is the isolated [two-seat experiment](https://github.com/samcorcos/lawn-of-the-ants/issues/81#issuecomment-7680468615). It tests whether discovering a rival changes where to send a reserve. The strongest counterexample is a blind split across all three shelters with no scouting decision after deployment. If it wins just as often, cut the complexity. No campaign rules or saves change.

The [four conditions](https://github.com/samcorcos/lawn-of-the-ants/issues/81#issuecomment-7680751898) separate the code into independently testable parts. Worker assignments reserve labor while existing cargo returns. A separate order pays once at an occupied site. A nurse and at least one helper can progress for 360 ticks when helpers outnumber opposing guards. Ties pause progress. A nurse leaving the chamber frees a guard but loses local progress for that tick. Either side can earn a permanent point here, once. Two distinct successes win. Six workers must also feed themselves and their scout. These nursery rules are game abstractions.

Use stable Rust with edition 2024. Run from this directory.

```sh
mkdir -p ../../target/frontier
rustc --edition=2024 --test -D warnings lib.rs -o ../../target/frontier/checks
../../target/frontier/checks
```

The component tests exercise assignment and movement, simultaneous progress, release, sight masks and private contacts. [Paired analysis](https://github.com/samcorcos/lawn-of-the-ants/issues/82) is separate. No evidence yet that the mechanic improves decisions. Keep the 128 held-out maps sealed until the policies are frozen on 32 tuning maps.

## Two-seat run

The simulator imports only the two geography source files from the pinned Yard revision. The local Git object database must contain 92a26ddda8de31936ba94e93ecce03efce3c8f70. The build checks both blob IDs. A missing object fails the build. There is no automatic checkout or network step. These are raw generator IDs, so seed 7 is a generated map here, independent of the special practice Yard 8.

```sh
sh build.sh
target/runner replay 17 560 parked 0 0 live
target/runner replay 17 560 parked 0 0 no_scout
sh tune.sh 4 > target/run.txt
python3 study.py "$(head -1 target/run.txt)"
```

One command per two seconds controls either the scout, a trail, a party or a payment. IDs 1–6 are bits 0–5. Each seat starts at its actual home with 24 sugar and no protein. Both sides receive pre-step observations. A worker must walk to the shelter and a carrier must deliver first. A shelter becomes available for deployment once charted. A scout ordered to the exact shelter bypasses food snapping. Being near a shelter can reveal its occupants incidentally. The evaluator records first forager-only site sight and first forager-only contact per opposing ant anywhere on the map, separately. Its unfiltered IDs and coverage masks never go to the policies.

A vertical mirror reflects homes and food across y=1200. Both directions run with each policy in both seats. Mobile patrols while Parked waits centrally after surveying, apart from food needs. Both use the same reserve logic. A fixed plan ignores contacts, follows a predetermined party and payment order, and can advance on its own hatch. For each spacing choose among five distributions, six site orders and two provisioning schedules. Break ties by the first enumerated plan. The two opponents here are Mobile and Parked. Scores are wins plus half of draws, divided by all starts.

## Tuning result · keep out of the campaign

On 32 maps, **a predetermined plan beat the responsive policy at every spacing**. Selection and measurement use the same tuning set. These are diagnostic scores, not estimates on unseen maps. The 46,080 opening trials select the fixed plan. The next 4,608 runs compare six variants, including reruns of the selected opening. Results matched after sorting across eight and ten shards. The 128 fresh maps remain untouched.

| Spacing | Full reports | No scout reports | No reports | Fixed | No blocking, full | No blocking, no reports | Frozen 1–1 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 360 | 49.02% | 53.52% | 2.34% | 84.18% | 47.66% | 72.27% | 39/128 |
| 560 | 44.14% | 38.28% | 16.41% | 66.41% | 49.22% | 97.27% | 29/128 |
| 760 | 51.95% | 33.98% | 12.50% | 76.56% | 57.81% | 92.97% | 32/128 |
| All | 48.37% | 41.93% | 10.42% | 75.72% | 51.56% | 87.50% | 100/384 |

Each spacing has 256 starts per variant. A frozen game is an unreflected full-report run reaching dusk at 1–1 with no clock advancing during the last 1,800 ticks. At 26.04% this is well above the proposed 10% limit. No-contact and stalled games count. Removing scout reports hides only opponent sightings unique to the scout. Removing blocking retains travel, payment and the attendance requirement.

**A sighting that mattered.** In the two seed 17 replays above, at tick 1380 the scout alone sees a worker near Center. Full reports send workers 4 and 6 south then back to Center with worker 2 at 1500. Funding at 1620 yields a second hatch at 1980. Without the scout report the same pair turns south one order later. The colony loses at 2220. Subsequent decisions diverge too. This is evidence about these policies, not proof that a particular turn was optimal.

**A reason to stay put.** Replay the mirrored seed 0 below. The responsive player issues 16 deployments, repeatedly redirecting the same workers. The first payment comes at tick 1740 and the colony loses at 2640. The fixed player sends five north, pays at 1320, moves them to Center at 1680 and wins at 2220. That plan also leads at spacing 360. At 760 the best opening provisions first and sends a pair to each shelter, funding Center first.

```sh
target/runner replay 0 560 parked 0 1 live
target/runner replay 0 560 parked 0 1 fixed 500-012-early
```

## Does a better opening need the scout?

[Concentrating five workers on a flank](signals.md) scored 93.75% against these two opponents on the same tuning maps. Hiding every rival report also scored 93.75%. At the first differing contact, a plan chosen separately for each opponent never beat the best common continuation in the tested menu. This comparison uses hindsight within each pair.

On map 23 two apparently opposite choices each beat a different opponent. A single direct order beat both. Keep the shelters out of the campaign. Next test opponents that open on different fronts and check when the player can first tell them apart. Leave the fresh maps sealed.

## Can a scout read an opposing rush?

[Ten fixed rivals](rivals/RESULTS.md) make the timing problem visible. On one close map a count of five versus six workers changes the winning deployment. Across the 16 settings where each rival had a winning reply but no blind plan could avoid a loss against one, the identifying cue never came in time with other observations held equal. This is a limitation of these tested plans. Keep the holdout closed.
