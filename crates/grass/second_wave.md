# Does a second wave of red workers reward changing course?

**No reversal in 560 matched starts.** The second sighting often revealed a different movement pattern. In 282 starts the pattern differed and the scout could respond to either rival. Just **two** of those starts allowed a win against both rivals with the tested replies. Both had a common winning answer. The main limitation is how rarely this pilot could still win by changing a single late order.

| Held-out measure | Playable | Symmetric candidate |
| --- | ---: | ---: |
| Distinct second cues across rival scripts, out of 280 pairs | 172 | 144 |
| Distinct cues and both scouts able to choose in their respective runs | 164 | 118 |
| Of those, winnable against both rivals | 0 | 2 |
| Scout could choose, out of 560 races | 368 | 342 |
| Exactly one scout destination won | 8 | 29 |
| Wins using only the opening cue | 48 | 47 |
| Wins including the later cue, left + right | 24 + 24 | 23 + 24 |
| Wins substituting the other rival's later cue | 48 | 47 |
| Wins if allowed to pick with hindsight | 48 | 49 |

The fitted policy changed **zero** eligible orders. To force a real response, we also chased the busier trail, keeping the opening on ties. Updating at 16 seconds redirected 32 playable races and 72 candidate races. Chasing won 40 → 40 and 22 → 24 respectively. Avoiding that trail instead won 48 → 48 and 47 → 45. Neither response improved on the frozen policy.

## Test

Use the [same rivals](commitment.md) with identical first orders, then normal play or redirect rival sugar scouting to the stocked original patch until second 18. Our scout visits the near insect first. Pack acts every two seconds. Override one idle scout order at 18, 20 or 22 seconds, the first opportunity with both sugar patches stocked. Replay with each destination. Otherwise keep Pack unchanged.

Read the red worker counts at 6 and 16 seconds. An audit confirmed all workers counted on the opening trail at six seconds had returned by the second reading. The player sees traffic. Rival orders remain hidden. Fit the higher-win response by map, start, bloom and initial leader, pooling both rivals. The second version also distinguishes no traffic, original trail only or any traffic on the other trail. Ties fall back to the opening policy, then clover in heat or plum otherwise.

The [experiment](second_wave.rs) runs 3,520 games across five starts, two maps, both seats and both pickup priorities. Fit on schedules 0, 1, 2 and 7, then freeze for the seven others. These maps and schedules appeared in earlier studies. No human trials. Next test an earlier worker commitment when both competitors can still win.

```sh
mkdir -p target/wave
rustc --edition=2024 --test -O second_wave.rs -o target/wave/second
target/wave/second --exact second_wave --nocapture --test-threads=1
```
