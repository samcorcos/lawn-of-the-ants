# How many trails should keep a crew target?

**Try optional targets on individual trails in a playtest.** A single standing target performed much like a one-time batch on fresh maps. Keeping multiple targets reduced repeated edits and helped the slower center-first opening. It also kept workers committed when a different allocation could have won. Keep manual control available, make assignments easy to release and show when previous orders are still consuming workers. This experiment changes no game rules or production files.

## A decision that reverses on the same map

Use seed 344 from the left with a decision every two seconds. Both openings found nine sites and completed three broods in all three delegated conditions. Each had at least the required eight protein. The deciding resource was sugar. The goal is 40.

| Opening | One-time batch | Single target | Multiple targets |
|---|---:|---:|---:|
| Sweep through the middle | 41, win | 40, win | 37, loss |
| Ring around home | 31, loss | 34, loss | 40, win |

On Sweep, multiple targets left only 0.33 worker-seconds assigned to depleted patches and still lost. A tidy list of assignments can hide a bad mix of stores. On Ring, those same controls made the difference between falling short and reaching the goal. The script chose the actual staffing numbers again as play evolved. The final results isolate the effect of the control policy, without identifying a particular worker as the cause. A regression test pins all six outcomes.

## Test design

The earlier [timing experiment](cadence.md) supplied two fixed opening policies, timing and a production rival. Sweep prioritizes central patches and gives plum extra weight. Ring searches near home first. Each policy chooses scout movements, brood, routes and desired crew sizes using only that colony's filtered view. It gets one decision every 0.5 or 2 game seconds. The rival keeps a 0.5-second interval. The browser's clover fallback stays off, and the engine's first-delivery recruitment stays on. All four conditions use the same world and observations.

- **Manual** sends one existing + or − order per edit.
- **Bulk** asks once for a crew size on a known route. Limit increases to the workers currently free. Apply one adjustment per half second, in the original direction only. Stop when the count reaches or crosses the target, the initial batch runs out, another route edit replaces it or an increase becomes impossible. The order never refills later. The earlier `Once` treatment could keep multiple unfinished requests and wait for more workers. This stricter treatment cannot.
- **Single** keeps a target on the last edited route. A new edit releases the prior target, leaving its crew as assigned. It can use a free worker later to restore the requested number.
- **Multiple** keeps a separate target on every edited trail until changed. It is named `Rest` in the code to preserve the previous experiment's rows.

Standing targets treat a known empty finite source as requiring zero workers. Renewable clover keeps its requested crew. When workers are free the scheduler fills the largest shortage, otherwise it recalls from the largest excess. Ties follow discovery order. It ignores trails without targets. Both standing modes and Bulk issue at most one legal route action per half second. Brood orders take precedence. A scout move can accompany an adjustment. Workers complete existing trips. The script sees only the last reported stock. The scheduler never chooses a new patch, decides what to grow or orders the scout.

## Matched results

The panel covers 4,096 matches. We reused development seeds 256–319, then evaluated seeds 320–383 without changing the policies. Both seats were played on each map. The table reports wins out of 128 seat-games followed by mean manual route edits per game. A numeric edit counts once. Repeated helper actions do not count as manual edits.

| Seeds | Opening | Interval | Manual | Bulk | Single | Multiple |
|---|---|---:|---:|---:|---:|---:|
| 256–319 | Sweep | 0.5 s | 72 / 66.66 | 74 / 63.24 | 78 / 63.54 | 78 / 39.05 |
| 256–319 | Sweep | 2 s | 22 / 29.62 | 28 / 27.39 | 32 / 27.44 | 48 / 24.51 |
| 256–319 | Ring | 0.5 s | 44 / 85.66 | 44 / 80.50 | 41 / 79.66 | 46 / 56.41 |
| 256–319 | Ring | 2 s | 4 / 30.33 | 10 / 26.73 | 6 / 25.79 | 10 / 24.59 |
| 320–383 | Sweep | 0.5 s | 72 / 65.24 | 76 / 61.23 | 74 / 61.63 | 82 / 38.08 |
| 320–383 | Sweep | 2 s | 26 / 29.89 | 34 / 27.70 | 37 / 27.66 | 55 / 24.47 |
| 320–383 | Ring | 0.5 s | 59 / 83.06 | 59 / 80.29 | 62 / 80.25 | 62 / 58.15 |
| 320–383 | Ring | 2 s | 2 / 30.30 | 12 / 27.40 | 10 / 26.14 | 16 / 24.54 |

All fresh games ended decisively. For slower Sweep, multiple versus single gained 26 wins and lost eight. That is a 14.06 percentage point gain with standard error 6.15 points. Compared with Bulk, multiple gained 27 and lost six, a 16.41 point gain with standard error 6.00. Single versus Bulk gained seven and lost four, a 2.34 point gain with standard error 3.60. For slower Ring, multiple versus single gained eight and lost two, a 4.69 point gain with standard error 3.47. Treat the smaller changes as uncertain. The standard error uses the two-seat mean paired change per map across 64 maps. The reporting script prints separate seat wins, draws, all pairwise comparisons and mean order counts.

**Limits.** A player may want to keep one strategic trail locked while manually changing other crews. The single-target script always moves its target on a new route edit. A train of quick orders can interrupt the one-time batch before it completes. Neither case measures the best possible use of that control. On fresh slow Sweep, multiple used 57.16 automatic adjustments per game versus 43.25 for Bulk, while saving about three manual route edits. Extra clicks to maintain a target, or difficulty understanding an old one, could erase those savings. This test cannot measure human learning or enjoyment. Playtest whether people can name the commitment, spot a looming sugar shortage and deliberately release a crew before the race ends.

## Reproduce in isolation

Run in this folder with the Backyard v1 rules in the sibling Rust modules, recent stable Rust and Python 3.10+. The harness is single-threaded. `standing.csv` is optional and lets the reporter verify all 1,024 overlapping Manual and Multiple rows from the earlier experiment. Omit its argument to report this panel alone. CSV side 0 means left. Results 1, 4 and 5 denote win, loss to the rival and draw.

```sh
mkdir -p target
rustc --edition 2024 -O standing.rs -o target/crew
target/crew 256 64 > target/standing.csv
target/crew 256 128 crew > target/crew.csv
python3 crew.py target/crew.csv target/standing.csv
target/crew 344 1 crew
rustc --edition 2024 -O --test standing.rs -o target/crew-tests
target/crew-tests --test-threads=1
```
