# Does the rival benefit from founding?

**The rival currently expands too reliably to demonstrate a strategic choice.** On seeds 448–511 it sent an expedition in all 768 runs of the paired study. At its usual half-second decision interval it beat the same policy restricted to consolidation 109 times in 128 games. At two seconds per order this dropped to 88 wins. A slower opponent alone does not settle how players experience the choice.

## What the rival sees

The fifth mission uses the same filtered observation and movement rules for both seats. A first sweep scouts unexplored cells along the center of the board. The original exploration policy then seeks uncharted ground. Planters and supplies must be discovered. The rival never gets the seed, the opponent’s pantry, or the destination of a rival procession.

A known vacant planter is a candidate when provisions leave a reserve, the rival has time to exploit the shortcut and enough food is still needed. Recent sightings of a competing convoy near the destination discourage a dispatch. The planner estimates worker-seconds saved over the remaining loads at each known patch. It discounts stale reports, workers already on those routes and competing harvesters. It budgets four worker-seconds per provision plus escort time at marching speed. This rough estimate can overvalue harvests when several patches supply the same need. The planner also ignores some delays while gathering escorts. Established hubs reduce estimated trip costs according to where workers are based.

## Paired runs

Each row covers 64 maps from both seats. Both policies take at most one action per interval. Consolidate hides the two dispatch eligibility flags from the comparison controller only. Previous gives the existing backyard rival the longer mission goals but disables its new scouting, transport and founding decisions. Mirror reports the same game twice from opposite seats. The map is the unit of comparison.

| Both intervals | Opponent | New rival wins, left + right | Opponent wins | Draws | Timeouts | Daughters settled |
| --- | --- | --- | --- | --- | --- | --- |
| 0.5 s | Consolidate | 54 + 55 | 19 | 0 | 0 | 128 |
| 0.5 s | Previous | 62 + 62 | 4 | 0 | 0 | 128 |
| 0.5 s | Mirror | 8 + 5 | 13 | 100 | 2 | 127 |
| 2 s | Consolidate | 43 + 45 | 40 | 0 | 0 | 128 |
| 2 s | Previous | 61 + 61 | 6 | 0 | 0 | 128 |
| 2 s | Mirror | 0 + 3 | 3 | 120 | 2 | 128 |

In a separate tuning comparison on seeds 384–447, requiring estimated savings above 2.2 times the cost reduced wins against Consolidate from 103 to 96 at the usual interval. The more cautious rival won 12 and lost 18 against the original planner, with 96 draws and two timeouts. This was insufficient evidence to adopt a higher threshold.

## Historical player scripts

The original [scouting scripts](findings.md) have no expansion orders. Below are their wins against the new rival, again out of 128. Center, Sweep and Ring act every half second. Pace and Slow are the two-second versions of Sweep and Ring. Slowing only the rival lets the fast Sweep win 74 times. Slowing both leaves it with 33 wins and two draws. Human tests and the [broader tradeoff checks](https://github.com/samcorcos/lawn-of-the-ants/issues/22) remain open.

| Rival interval | Center | Sweep | Ring | Pace | Slow |
| --- | --- | --- | --- | --- | --- |
| 0.5 s | 11 | 9 | 6 | 2 | 0 |
| 2 s | 70 | 74 | 35 | 33 | 4 |

## Reproduce

From this directory on a recent Rust toolchain, run the paired study, then change only the world constructor and rival interval in a temporary stream of the existing script harness. The historical results report the script as the first player.

```sh
mkdir -p target
rustc --edition 2024 -O planter_rival.rs -o target/planter-rival
target/planter-rival 448 64
for ticks in 15 60; do
  sed -e 's/World::new(seed)/World::planter(seed)/' \
      -e "s/let ai = rival::decide(\\&t, tick);/let ai = if tick % $ticks == 0 { rival::decide(\\&t, tick) } else { WAIT };/" \
      balance.rs | rustc --edition 2024 -O - -o target/planter-scripts
  for policy in Center Sweep Ring Pace Slow; do
    target/planter-scripts 64 448 "$policy"
  done
done
```
