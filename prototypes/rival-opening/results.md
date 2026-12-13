# Adversarial Red-Blind Opening Results (Issue #77)

## Summary Finding (Negative Result)

**No tested Red-blind, 2-second-cadence policy beats the released Yard v3 skirmish opponent (`first_sweep` at 0.5 s cadence) consistently.** Across **256 disjoint held-out layouts × 2 seats = 512 matches per policy** (`1,536` frozen candidate matches + `512` `rival_masked_2s` control matches + `512` `rival_masked_05s` cadence-control matches), all three frozen candidate archetypes scored **below 6%**:

- `StripCentralFruit`: **5.47% ± 2.57%** (`28 / 0 / 484` W/D/L)
- `PushEdgeFood`: **2.93% ± 1.88%** (`15 / 0 / 497` W/D/L)
- `RushHomeBrood`: **0.98% ± 1.14%** (`5 / 0 / 507` W/D/L)
- Reference control (`rival_masked_2s`, `rival::decide` masked at 2.0 s cadence): **8.59% ± 3.03%** (`44 / 0 / 468` W/D/L)
- Cadence control (`rival_masked_05s`, `rival::decide` masked at 0.5 s cadence): **42.38% ± 4.68%** (`208 / 18 / 286` W/D/L)

Two structural factors are visible in the controls without needing enemy tracking:
1. **4× decision-cadence asymmetry (`2.0 s` vs `0.5 s`):** In `study.rs`, running the same masked `rival::decide` at `0.5 s` cadence (`rival_masked_05s`) scores **35.16% ± 9.68%** on the 64-map pilot (`44 / 2 / 82`) and **42.38% ± 4.68%** on the 256-map held-out set (`208 / 18 / 286`), dropping to **7.81% ± 5.86%** (pilot) and **8.59% ± 3.03%** (held-out) when capped to `2.0 s` (`rival_masked_2s`). At `<= 1` order per `60` ticks, assigning the opening six workers alone takes `12 s` (vs `3 s` at `0.5 s`).
2. **Planter & central-protein bottleneck under `[70, 12, 3]`:** `RushHomeBrood` (home-only, `0 / 512` settled planters) suffers `24 s` worker round trips to central `x = 1800` protein/fruit caches, whereas settled daughter planters cut central trips to `~6 s`. Meanwhile `StripCentralFruit` settles `70.1%` (`359 / 512`) of the time and causes Red `attempts_lost = 1` in `18.9%` (`97 / 512`) of matches, yet still loses most races when Red recovers at `0.5 s` cadence or claims the opposite planter earlier.

Do not infer human player strength from these scripted 2-second policies.

---

## Experimental Setup & Environment

- **Base tree / Yard v3 snapshot:** `bc78ab32b6cd015d57b086edf6ac9c0dbf5b1755` / `fd4c6727af176f39785fd946da2382929a662752` (`World::skirmish(seed)` with `--cfg skirmish`, `30 Hz`, `300 s` / `9000`-tick dusk, goal `[70, 12, 3]`)
- **Hardware / compiler:** Apple M3 Max (`arm64`), `rustc 1.98.1`, `clippy 0.1.98`, release optimization (`-O`), 4 worker threads in `study.rs`
- **Pilot set (tuning only, disjoint from held-out & historical seeds):** `110_000..110_064` (`64` layouts × `2` seats = `128` matches per policy)
- **Frozen held-out set (frozen `policy.rs` before running):** `120_000..120_256` (`256` layouts × `2` seats = `512` matches per policy)
- **Separate symmetrical-planter control set (disjoint new layouts, kept separate from frozen held-out counts):** `130_000..130_256` (`256` layouts × `2` seats = `512` matches per competitor)
- **Draw & timeout handling:** Both simultaneous goal completions (`Outcome::DrawSimultaneous`, `s[2] == 5`), mutual starvation (`Outcome::DrawMutualStarve`, `s[2] == 3 && e[2] == 3`), and `9000`-tick (`300 s`) dusk expirations (`Outcome::DrawTimeout`, `s[2] == 2`) count as `0.5` points in score denominators (`(W + 0.5 * D) / N`). Opponent starvation (`s[2] == 1 && e[2] == 3`) counts as a win; own starvation (`s[2] == 3 && e[2] != 3`) counts as a loss. All `2,048` 2-second held-out matches terminated decisively (`0` draws, `0` timeouts, `0` starvations); `rival_masked_05s` recorded `18` simultaneous draws (`0` timeouts, `0` starvations).

---

## Pilot Results (Tuning Set: `110_000..110_063`, 64 maps / 128 matches)

| Policy | W / D / L | Score ± 95% CI (SE) | Seat 0 (W/D/L) | Seat 1 (W/D/L) | Map Pairs (2W/split/2L) | End p25 / p50 / p75 | Win p50 | Med Orders | Settled (Us / Opp) | Opp Lost Exp | Wall |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `rival_masked_05s` *(0.5 s control)* | 44 / 2 / 82 | 35.16% ± 9.68% (4.94%) | 23 / 1 / 40 | 21 / 1 / 42 | 13 / 19 / 32 | 94.6 / 103.8 / 116.8 s | 102.6 s | 144 | 83 / 86 | 42 | 0.34 s |
| `rival_masked_2s` *(2.0 s control)* | 10 / 0 / 118 | 7.81% ± 5.86% (2.99%) | 4 / 0 / 60 | 6 / 0 / 58 | 3 / 4 / 57 | 90.8 / 99.4 / 109.8 s | 126.1 s | 49 | 76 / 106 | 21 | 0.39 s |
| `rush_home_brood` | 1 / 0 / 127 | 0.78% ± 1.53% (0.78%) | 1 / 0 / 63 | 0 / 0 / 64 | 0 / 1 / 63 | 91.0 / 100.2 / 106.6 s | 89.9 s | 47 | 0 / 127 | 0 | 0.32 s |
| `strip_central_fruit` | 15 / 0 / 113 | 11.72% ± 7.48% (3.82%) | 7 / 0 / 57 | 8 / 0 / 56 | 6 / 3 / 55 | 96.5 / 103.6 / 121.0 s | 98.7 s | 43 | 91 / 90 | 34 | 0.36 s |
| `push_edge_food` | 4 / 0 / 124 | 3.12% ± 4.30% (2.19%) | 2 / 0 / 62 | 2 / 0 / 62 | 2 / 0 / 62 | 88.9 / 95.4 / 103.8 s | 102.0 s | 45 | 36 / 125 | 3 | 0.34 s |

---

## Frozen Held-Out Results (`120_000..120_255`, 256 maps / 512 matches)

Uncertainty is computed across the `M = 256` independent paired map means (`map_score = (seat0 + seat1) / 2`): `CI95 = 1.96 * SE`.

| Policy | W / D / L | Score ± 95% CI (SE) | Seat 0 (W/D/L) | Seat 1 (W/D/L) | Map Pairs (2W/split/2L) | End p25 / p50 / p75 | Win p50 | Med Orders | Settled (Us / Opp) | Opp Lost Exp | Wall |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `rival_masked_05s` *(0.5 s control)* | 208 / 18 / 286 | 42.38% ± 4.68% (2.39%) | 100 / 9 / 147 | 108 / 9 / 139 | 58 / 101 / 97 | 96.4 / 106.0 / 120.2 s | 105.7 s | 148 | 355 / 320 | 190 | 1.73 s |
| `rival_masked_2s` *(2.0 s control)* | 44 / 0 / 468 | 8.59% ± 3.03% (1.55%) | 21 / 0 / 235 | 23 / 0 / 233 | 13 / 18 / 225 | 92.7 / 100.3 / 110.4 s | 119.8 s | 49 | 298 / 445 | 62 | 1.65 s |
| `rush_home_brood` | 5 / 0 / 507 | 0.98% ± 1.14% (0.58%) | 2 / 0 / 254 | 3 / 0 / 253 | 2 / 1 / 253 | 93.6 / 100.3 / 108.1 s | 103.6 s | 48 | 0 / 512 | 0 | 1.32 s |
| `strip_central_fruit` | 28 / 0 / 484 | 5.47% ± 2.57% (1.31%) | 14 / 0 / 242 | 14 / 0 / 242 | 10 / 8 / 238 | 96.4 / 105.6 / 122.4 s | 100.0 s | 44 | 359 / 412 | 97 | 1.67 s |
| `push_edge_food` | 15 / 0 / 497 | 2.93% ± 1.88% (0.96%) | 6 / 0 / 250 | 9 / 0 / 247 | 5 / 5 / 246 | 89.8 / 97.3 / 105.2 s | 105.0 s | 46 | 173 / 498 | 9 | 1.18 s |

*(Note the regression to the mean between pilot `11.72%` and held-out `5.47%` for `strip_central_fruit`, illustrating why freezing before a >=256-map evaluation is required.)*

### Frozen Policy Limitation & Separate Symmetrical Planter Control (`130_000..130_255`, 256 new maps / 512 matches)

**Known limitation of frozen `StripCentralFruit`:** At `policy.rs:474`, `planter_ready` checks only planter slot `0` (`s[576] != 0.`, north planter) alongside `s[553] != 0.` (any active/settled frontier phase), omitting south planter slot `1` (`s[584] != 0.`). The frozen policy was kept unchanged to preserve the held-out set above.

To verify whether that north-only check affected the negative result, `study.rs` (`sym` mode) evaluates a separate symmetrical control (`strip_central_fruit_sym`, checking `s[553] != 0. || s[576] != 0. || s[584] != 0.`) paired against frozen `strip_central_fruit` on **256 new disjoint layouts** (`130_000..130_255`, `512` matches each, kept separate from the frozen held-out trial count):

| Competitor (`130_000..130_255`) | W / D / L | Score ± 95% CI (SE) | Seat 0 (W/D/L) | Seat 1 (W/D/L) | Map Pairs (2W/split/2L) | End p25 / p50 / p75 | Win p50 | Med Orders | Settled (Us / Opp) | Opp Lost Exp | Wall |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `strip_central_fruit` *(frozen north-only)* | 26 / 0 / 486 | 5.08% ± 2.47% (1.26%) | 15 / 0 / 241 | 11 / 0 / 245 | 9 / 8 / 239 | 96.7 / 105.0 / 119.8 s | 97.7 s | 44 | 343 / 408 | 101 | 1.74 s |
| `strip_central_fruit_sym` *(both planters)* | 26 / 0 / 486 | 5.08% ± 2.47% (1.26%) | 15 / 0 / 241 | 11 / 0 / 245 | 9 / 8 / 239 | 96.7 / 105.0 / 119.8 s | 97.7 s | 44 | 343 / 408 | 101 | 2.02 s |

Both variants produced identical aggregate W/D/L and summary statistics across the 512 new matches (`26 / 0 / 486`, `5.08% ± 2.47%`), showing that the north-only check did not change the aggregate negative result.

---

## Visible Failure Trace & Observer Diagnostics

`study.rs trace` separates the player's filtered view (`[PLAYER]`, explicitly splitting live-visible patches `p[11] != 0.` from fogged `last_known` patches `p[11] == 0.`) from omniscient `[OBSERVER]` diagnostics (Red's private state, Red's actual convoy sightings `e[565..572]`, and whether each brood/founding order actually started).

### 1. First Held-Out Loss with `opp_attempts_lost > 0` (`seed = 120002`, `seat = 0`, `StripCentralFruit`, `opp_wide = false`)

Reproducible tape stored in `tape_120002.csv` (`161` non-WAIT frames, terminal tick `3304` = `110.1 s`, `Outcome::LossOpponentFinish`, canonical hash `0xa208ab63b6565759`). This is the first matching held-out loss in seed order (not globally ranked):

- **0.0–20.0 s (`t = 0..600`, `[PLAYER]`):** Seat 0 (`home = (600, 1710)`) sends its scout to `(1800, 1500)`, uncovering three central caterpillars (`s2@(1661,1200) = 24`, `s13@(1939,1200) = 24`, `s15@(1800,1854) = 20`) and **zero plums**. At `t = 600` (`20.0 s`), Seat 0 orders `(-1, -1, 35)` (`[FOUND_STARTED]`, `food = (34, 4)`).
- **29.5–34.0 s (`t = 885..1020`, `[OBSERVER]` & `[PLAYER]`):**
  - At `t = 885` (`29.5 s`, `[OBSERVER]`), Red launches `(-1, -1, 35)` (`[FOUND_STARTED]`) for the same south planter. Critically, Red's actual convoy telemetry at `t = 885` is `convoy_vis = 0`, `convoy_last = (0, (-1, -1) @ -1.0 s)` — **Red never sighted Seat 0's marching convoy** (our scout seeing Red's scout at `t = 240..600` did not mean Red saw our convoy).
  - At `t = 1020` (`34.0 s`, `[PLAYER]`), while its expedition is marching (`ph = 2`), Seat 0 orders `(-1, -1, 33)` and **Brood 1 succeeds** (`[BROOD_STARTED]`, `food = (25, 8)`).
- **47.0–62.0 s (`t = 1410..1860`, `[PLAYER]` & `[OBSERVER]`):**
  - By `t = 1410` (`47.0 s`, `[PLAYER]`), Seat 0's south planter is settled (`ph = 3`).
  - At `t = 1440` (`48.0 s`, `[PLAYER]`), Brood 1 has hatched (`br = 1`, `n = 9`), and Seat 0 orders `(-1, -1, 33)` — **Brood 2 succeeds** (`[BROOD_STARTED]`).
  - At `t = 1470` (`49.0 s`, `[OBSERVER]`), Red's marching expedition reaches the now-occupied south planter and retreats (`ph = 4`, `lost = 1`), forfeiting `[10, 4]` and ~`20 s` of 3-worker travel. Red does not later attempt the open north planter (`(1800, 840)`) because of **planner behavior** in `planter_ai::founding` (`if s[559] != 0. { return None; }`), not a world-rule lockout.
  - At `t = 1860` (`62.0 s`, `[PLAYER]`), Brood 2 has hatched (`br = 2`, `n = 11`), and Seat 0 orders `(-1, -1, 33)` — **Brood 3 succeeds** (`[BROOD_STARTED]`).
- **54.0–110.1 s (`t = 1620..3304`, `[PLAYER]` visible failure):** Because `StripCentralFruit` sees its live home clover `s14@(401, 1901)` (`kind == 0`) and has mapped enough protein, `enough_mapped` evaluates true and the scout stops exploring for `load = 4` sugar plums—leaving Seat 0 with **no fruit route at all**. On screen, up to 8 workers pile onto the `1`-stock home clover (`live=[s14@(401,1901)k0=1/8]` at `t = 2700`), causing **`35` empty worker trips** (`first_empty` at `t = 1800`) and draining the pantry to `food = (0, 18)` at `t = 3300`.
- **Outcome (`t = 3304` / `110.1 s`, `[OBSERVER]`):** Red explores `(2344, 1144)` at `t = 1815`, finishes 3 broods, and wins at `food = (71, 12)` while Seat 0 stalls at `(0, 18)` (`settled = true`, `broods = 3`).

### 2. First Held-Out Win with `opp_attempts_lost > 0` (`seed = 120027`, `seat = 0`, `opp_wide = true`)

This is the first matching held-out win in seed order (not globally ranked across all 512 matches, and a single trace does not prove which individual error cost Red the game):

- `[OBSERVER]` diagnostics show Red's south planter expedition retreats at `t = 1665` (`55.5 s`, `attempts_lost = 1`), Red records `4` empty trips (`first_empty` at `t = 2340`, `s9@(1935, 1200)`), and a charted `load = 4` (`>= 16`-stock) patch has `0` assigned workers for `2,700` ticks (`90.0 s`, `idle_rich_ticks = 2700`). Seat 0 finishes at `t = 2867` (`95.6 s`, hash `0xc307b9729e185532`) with `food = (72, 14), broods = 3` vs Red's `(43, 2), broods = 1`.
