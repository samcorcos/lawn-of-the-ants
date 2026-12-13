# Can the rival commit to a sugar route when protein is already on its way?

**Yes, when the center is rich.** Counting protein carried by returning ants saved the rival from losing the sugar route on seed 1048. The same rule still wastes provisions when a rival reaches a marginal site first. On fresh maps its overall advantage over [Mixed](adapt.md) was only 1.25 percentage points, with a paired standard error of 1.21 points. Keep the candidate experimental.

## A small exception to Mixed

Mixed asks whether a daughter would bring the nest much closer to at least 20 sugar and 8 protein. It discounts old sightings, workers on the route and visible competitors. The alternative keeps the sugar test. If the forward site falls short on protein, it allows an exception when the colony can cover the expedition and its next brood. Once every brood is paid for, it also requires the finishing protein reserve.

The **Cargo** candidate adds protein in the pantry to actual loads carried home by friendly ants. It reads only the acting seat’s own returning workers, their visible loads and their known source type. Other workers, empty return trips, unseen sources and opposing cargo contribute nothing. The engine still takes the full expedition cost out of the pantry before departure. The policy cannot spend an incoming load early.

The reusable decision is `consider(view, site, Policy::Cargo)` in [adapt_reserve.rs](adapt_reserve.rs). It filters the legal planter choices before the original rival compares sites, estimates time saved and checks recent caravan sightings. An allowed site is an option. It does not automatically trigger a dispatch.

## Selection and comparison

On seeds 2304–2315 each candidate played 480 games against five opponents in both seats on all four [layouts](mix_study.md). Both sides acted every half second. A win earned one point. Draws and mutual timeouts earned half. Mixed scored 267. Pantry, which required the reserve already at home, scored 275. Cargo scored 280. Rich, which also required 40 forward sugar for an exception, scored 275. Only Cargo continued alongside the existing rival V1 and Mixed.

On fresh seeds 2400–2431 each policy played 2,560 games. Both sides issued at most one order per half second or per two seconds. Opponents included V1, Mixed, an immediate expedition at the first opportunity, a home-only colony and V1 scouting the outer edge first. Each used the same worker allocation and brood logic. The alternative scouting route changes exploration orders only.

| Policy | Wins | Losses | Draws | Timeouts | Dispatches | Points / 2,560 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| V1 | 677 | 769 | 1,102 | 12 | 2,489 | 1,234 |
| Mixed | 798 | 624 | 1,126 | 12 | 1,358 | 1,367 |
| Cargo | 840 | 602 | 1,106 | 12 | 1,678 | 1,399 |

Each row below pools the same 320 pairings for each policy. The final two columns compare Cargo with Mixed in points. Negative numbers identify where the exception cost more than it returned.

| Layout | V1 at 0.5 s | Mixed at 0.5 s | Cargo at 0.5 s | V1 at 2 s | Mixed at 2 s | Cargo at 2 s | Change at 0.5 s | Change at 2 s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Standard | 188 | 164 | 188 | 184 | 175 | 184 | +24 | +9 |
| Plum outside | 169 | 153 | 173 | 142 | 171 | 164 | +20 | −7 |
| Insect outside | 151 | 159 | 175 | 162 | 180 | 168 | +16 | −12 |
| Both outside | 130 | 169 | 158 | 108 | 196 | 189 | −11 | −7 |

Cargo gained 6.45 percentage points over V1 across both speeds. Against Mixed, it gained 3.83 points at the standard pace but lost 1.33 at the slower pace. The paired differences use 32 seed means, grouping both seats, layouts, opponents and order intervals for each seed. On ten seeds it outscored Mixed, on five it fell behind and on 17 it tied. Across individual pairings, 31 outright losses became wins and 31 wins became losses. Much of the score difference came from draws.

## Where it helps and hurts

- At 30.5 seconds on fresh seed 2407, standard layout, Cargo counted four protein at home and 16 returning. It chose the planter near an estimated 87 sugar, won the race to the site and delivered 80 food there. Mixed sent a crew at the same time to a different planter and drew against Early. This reversal held in both seats.
- On seed 2414 with both prizes outside, Early launched at 55.5 seconds. Cargo sent its crew at 70 seconds, counting four stored and six incoming protein. The site was worth only an estimated 21 sugar. Early reached it at 71.7 seconds, forcing Cargo to turn back. Mixed won from both seats by staying home. At the slower pace, seed 2417 exposed a similar weakness against the flank-first scout.
- The extra approval mattered on 428 Cargo dispatches. In 418 of them the pantry alone could not cover the reserve. Rechecking whether a marginal shortcut can still pay after the march is a better next test than granting extra resources.

A separate 384-game replay revisited seeds 1025, 1035, 1046 and 1048 from the earlier experiment. On 1048 at the standard pace against Early, seeing 20 returning protein allowed a 27.5-second departure and a draw from both seats instead of Mixed’s two losses. On 1025 with both prizes outside, Cargo kept Mixed’s win by staying home. These selected examples are excluded from candidate selection and the fresh comparison.

All opponents are scripts with related decision logic. In particular, Cargo and Mixed often make identical moves. The many draws and the effect of cadence limit what these tests can tell us about competitive play against people.

## Reproduce

From the yard directory, run the following commands. Four threads process separate layouts and print in fixed order. Tuning, comparison and historical checks total 9,984 games.

```sh
mkdir -p target
rustc --edition 2024 -O --test adapt_reserve.rs -o target/reserve-tests
target/reserve-tests
rustc --edition 2024 -O adapt_reserve.rs -o target/adapt_reserve
target/adapt_reserve tune > target/reserve-tune.csv
target/adapt_reserve cargo > target/reserve-cargo.csv
target/adapt_reserve cases > target/reserve-cases.csv
```

Pair rows by seed, variant, seat, period and opponent. Results 1, 2, 3, 4 and 5 denote a win, timeout, starvation, opposing win and simultaneous finish respectively. Launch times are ticks at 30 Hz. Arrival and elapsed times are seconds. Zero launch means no dispatch. A waiver marks a dispatch that Mixed would exclude at that instant. It does not imply that Mixed would never try later.
