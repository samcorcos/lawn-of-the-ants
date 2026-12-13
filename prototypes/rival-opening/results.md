# Adversarial Red-Blind Opening Results (Issue #77)

## Summary Finding (Negative Result)

**No tested Red-blind, 2-second-cadence policy beats the released Yard v3 skirmish opponent (`first_sweep` at 0.5 s cadence) consistently.** Across **256 disjoint held-out layouts × 2 seats = 512 matches per policy** (`1,536` candidate matches + `512` `rival_masked_2s` control matches), all three candidate archetypes scored **below 6%**:

- `StripCentralFruit`: **5.47% ± 2.57%** (`28 / 0 / 484` W/D/L)
- `PushEdgeFood`: **2.93% ± 1.88%** (`15 / 0 / 497` W/D/L)
- `RushHomeBrood`: **0.98% ± 1.14%** (`5 / 0 / 507` W/D/L)
- Reference control (`rival::decide` masked at 2.0 s cadence): **8.59% ± 3.03%** (`44 / 0 / 468` W/D/L)

Two structural mechanisms drive this negative result without needing enemy tracking:
1. **4× decision-cadence asymmetry (`2.0 s` vs `0.5 s`):** Issuing at most one order every `60` ticks (`2.0 s`) takes `12 s` just to assign the initial six workers (vs `3 s` for `first_sweep`), delays brood transitions (`12 s` hatch cycles), and spends discrete orders switching crews or steering the scout. (On the 64-map pilot, running masked `rival::decide` at `0.5 s` cadence scored `44 / 2 / 82` = `35.16%`, dropping to `10 / 0 / 118` = `7.81%` at `2.0 s` cadence.)
2. **Planter & central-protein bottleneck under `[70, 12, 3]`:** `RushHomeBrood` (home-only, `0 / 512` settled planters) suffers `24 s` worker round trips to central `x = 1800` protein/fruit caches, whereas settled daughter planters cut central trips to `~6 s`. Meanwhile `StripCentralFruit` settles `70.1%` (`359 / 512`) of the time and forces Red into `attempts_lost = 1` in `18.9%` (`97 / 512`) of matches, yet still loses most races when Red recovers at `0.5 s` cadence or claims the opposite planter earlier.

Do not infer human player strength from these scripted 2-second policies.

---

## Experimental Setup & Environment

- **Base tree / Yard v3 snapshot:** `bc78ab32b6cd015d57b086edf6ac9c0dbf5b1755` / `fd4c6727af176f39785fd946da2382929a662752` (`World::skirmish(seed)` with `--cfg skirmish`, `30 Hz`, `300 s` / `9000`-tick dusk, goal `[70, 12, 3]`)
- **Hardware / compiler:** Apple M3 Max (`arm64`), `rustc 1.98.1`, `clippy 0.1.98`, release optimization (`-O`), 4 worker threads in `study.rs`
- **Pilot set (tuning only, disjoint from held-out & historical seeds):** `110_000..110_064` (`64` layouts × `2` seats = `128` matches per policy)
- **Frozen held-out set (frozen `policy.rs` before running):** `120_000..120_256` (`256` layouts × `2` seats = `512` matches per policy)
- **Draw & timeout handling:** Both simultaneous goal completions (`Outcome::DrawSimultaneous`, `s[2] == 5`), mutual starvation (`Outcome::DrawMutualStarve`, `s[2] == 3 && e[2] == 3`), and `9000`-tick (`300 s`) dusk expirations (`Outcome::DrawTimeout`, `s[2] == 2`) count as `0.5` points in score denominators (`(W + 0.5 * D) / N`). Opponent starvation (`s[2] == 1 && e[2] == 3`) counts as a win; own starvation (`s[2] == 3 && e[2] != 3`) counts as a loss. All `2,048` held-out matches terminated decisively (`0` draws, `0` timeouts, `0` starvations).

---

## Pilot Results (Tuning Set: `110_000..110_063`, 64 maps / 128 matches)

| Policy | W / D / L | Score ± 95% CI (SE) | Seat 0 (W/D/L) | Seat 1 (W/D/L) | Map Pairs (2W/split/2L) | End p25 / p50 / p75 | Win p50 | Settled (Us / Opp) | Opp Lost Exp | Wall |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `rival_masked_2s` *(control)* | 10 / 0 / 118 | 7.81% ± 5.86% (2.99%) | 4 / 0 / 60 | 6 / 0 / 58 | 3 / 4 / 57 | 90.8 / 99.4 / 109.8 s | 126.1 s | 76 / 106 | 21 | 0.25 s |
| `rush_home_brood` | 1 / 0 / 127 | 0.78% ± 1.53% (0.78%) | 1 / 0 / 63 | 0 / 0 / 64 | 0 / 1 / 63 | 91.0 / 100.2 / 106.6 s | 89.9 s | 0 / 127 | 0 | 0.23 s |
| `strip_central_fruit` | 15 / 0 / 113 | 11.72% ± 7.48% (3.82%) | 7 / 0 / 57 | 8 / 0 / 56 | 6 / 3 / 55 | 96.5 / 103.6 / 121.0 s | 98.7 s | 91 / 90 | 34 | 0.28 s |
| `push_edge_food` | 4 / 0 / 124 | 3.12% ± 4.30% (2.19%) | 2 / 0 / 62 | 2 / 0 / 62 | 2 / 0 / 62 | 88.9 / 95.4 / 103.8 s | 102.0 s | 36 / 125 | 3 | 0.23 s |

---

## Frozen Held-Out Results (`120_000..120_255`, 256 maps / 512 matches)

Uncertainty is computed across the `M = 256` independent paired map means (`map_score = (seat0 + seat1) / 2` in `{0.0, 0.5, 1.0}` for decisive pairs): `CI95 = 1.96 * SE`.

| Policy | W / D / L | Score ± 95% CI (SE) | Seat 0 (W/D/L) | Seat 1 (W/D/L) | Map Pairs (2W/split/2L) | End p25 / p50 / p75 | Win p50 | Med Orders | Settled (Us / Opp) | Opp Lost Exp | Wall |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `rival_masked_2s` *(control)* | 44 / 0 / 468 | 8.59% ± 3.03% (1.55%) | 21 / 0 / 235 | 23 / 0 / 233 | 13 / 18 / 225 | 92.7 / 100.3 / 110.4 s | 119.8 s | 49 | 298 / 445 | 62 | 0.99 s |
| `rush_home_brood` | 5 / 0 / 507 | 0.98% ± 1.14% (0.58%) | 2 / 0 / 254 | 3 / 0 / 253 | 2 / 1 / 253 | 93.6 / 100.3 / 108.1 s | 103.6 s | 48 | 0 / 512 | 0 | 0.94 s |
| `strip_central_fruit` | 28 / 0 / 484 | 5.47% ± 2.57% (1.31%) | 14 / 0 / 242 | 14 / 0 / 242 | 10 / 8 / 238 | 96.4 / 105.6 / 122.4 s | 100.0 s | 44 | 359 / 412 | 97 | 1.03 s |
| `push_edge_food` | 15 / 0 / 497 | 2.93% ± 1.88% (0.96%) | 6 / 0 / 250 | 9 / 0 / 247 | 5 / 5 / 246 | 89.8 / 97.3 / 105.2 s | 105.0 s | 46 | 173 / 498 | 9 | 0.91 s |

*(Note the regression to the mean between pilot `11.72%` and held-out `5.47%` for `strip_central_fruit`, illustrating why freezing before a >=256-map evaluation is required.)*

---

## Visible Failure Trace & Red's Largest Missed Opportunity

### 1. Recognizable Policy Failure (`seed = 120002`, `seat = 0`, `StripCentralFruit`, `opp_wide = false`)

Reproducible tape stored in `tape_120002.csv` (`161` non-WAIT frames, terminal tick `3304` = `110.1 s`, `Outcome::LossOpponentFinish`, canonical hash `0xa208ab63b6565759`):

- **0.0–20.0 s (`t = 0..600`):** Seat 0 (`home = (600, 1710)`) sends its scout to `(1800, 1500)`, uncovering three central caterpillars (`s2@(1661,1200) = 24`, `s13@(1939,1200) = 24`, `s15@(1800,1854) = 20`) and **zero plums**. At `t = 600` (`20.0 s`), Seat 0 launches the south planter expedition `(-1, -1, 35)` with `food = (34, 4)`.
- **48.0–49.0 s (`t = 1440..1470`):** Seat 0 settles the south planter (`ph = 3`) and starts Brood 1 (`33`). One second later (`t = 1470`), Red's marching expedition (`(-1, -1, 35)` launched late at `t = 885`) collides with Seat 0's occupied south planter and retreats (`ph = 4`, `lost = 1`), losing `[10, 4]` and permanently locking Red out of the open north planter (`(1800, 840)`).
- **54.0–110.1 s (`t = 1620..3304`, the visible failure):** Because `StripCentralFruit` sees its renewing home clover `s14@(401, 1901)` (`kind == 0`) and has mapped enough protein (`s2`), `enough_mapped` evaluates true and the scout stops exploring for `load = 4` sugar plums—leaving the colony with **no fruit route at all**. On screen, a player immediately sees **up to 8 workers piling onto a single `1`-stock home clover** (`s14@(401, 1901) k0=1/8` at `t = 2700`), causing **`35` empty worker trips** (`first_empty` at `t = 1800`) and draining the pantry to **`food = (0, 18)`** at `t = 3300`.
- **Outcome (`t = 3304` / `110.1 s`):** Despite losing `[10, 4]` and its only expedition, Red explores `(2344, 1144)` at `t = 1815`, finds flank/central sugar, finishes 3 broods, and wins with `food = (71, 12)` while Seat 0 stalls at `(0, 18)` (`settled = true`, `broods = 3`).

### 2. Red's Largest Missed Opportunity (`seed = 120002` & `seed = 120027`)

- **In `seed = 120002` (`seat = 0`):** Red's scout is already inside Seat 0's live vision near the south midline from `t = 240..600`. When Seat 0 launches `(-1, -1, 35)` at `t = 600` (`20.0 s`), Red fails to recognize the lost race (`550`-px convoy deterrence blindspot in `planter_ai::founding`) and launches `(-1, -1, 35)` **9.5 seconds later** (`t = 885`), burning `[10, 4]` and ~`20 s` of 3-worker march/retreat labor plus triggering permanent planter lockout (`attempts_lost = 1`).
- **In `seed = 120027` (`seat = 0`, `opp_wide = true`), costing Red the match:** Red again walks into a late south planter collision (`retreat_tick = 1665` / `55.5 s`, `attempts_lost = 1`), suffers `4` empty trips (`first_empty` at `t = 2340`, `s9@(1935, 1200)`), and leaves a mapped `load = 4` (`>= 16`-stock) patch with `0` assigned workers for **`2,700` ticks (`90.0 s`)** (`idle_rich_ticks = 2700`), finishing at `95.6 s` with only `food = (43, 2), broods = 1` vs Seat 0's winning `(72, 14), broods = 3`.
