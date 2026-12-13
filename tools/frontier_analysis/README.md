# Frontier Paired Analysis (`tools/frontier_analysis`)

Standard-library paired analysis and data-integrity checks for the #81 frontier experiment (issue #82).

> **Scope note:** Synthetic fixtures in this directory test the validation, pairing, bootstrap, and threshold logic only. They are not simulator runs and make no claims about gameplay balance, live performance, or human enjoyment. Held-out simulator seeds belong to #81.

## Frozen CSV v1 Schema

Required exact header:

```csv
split,map,d,rival,seat,mirror,variant,score2,freeze
```

| Column | Allowed values | Meaning |
|---|---|---|
| `split` | `tune` or `test` | Disjoint map splits (`fixed` selected on `tune` only; gates evaluated on `test`). |
| `map` | integer | Map identifier. Each split must reuse the exact same map IDs across all spacings, rivals, seats, mirrors, and variants. `tune` and `test` map IDs must be disjoint. |
| `d` | `360`, `560`, `760` | Shelter spacing. |
| `rival` | stable slug (`[A-Za-z0-9][A-Za-z0-9._-]*`) | Opponent policy identifier. |
| `seat` | `0` or `1` | Starting seat. |
| `mirror` | `0` or `1` | `0` ordinary geography, `1` reflected geography. |
| `variant` | `live`, `no_scout`, `blind`, `fixed`, `open_live`, `open_blind` | Policy/ablation variant. |
| `score2` | `0`, `1`, `2` | `0` = loss (`0%`), `1` = draw (`50%`), `2` = win (`100%`). |
| `freeze` | `0` or `1` | `1` = 1-1 stalemate with no progress in the last 1800 ticks. No-contact games remain in the input. |

## Validation & Gate Rules

- **Strict failure conditions:** Missing header, wrong column count, invalid field values, duplicate `(split, map, d, rival, seat, mirror, variant)` keys, map ID leakage across `tune` and `test`, rival mismatch across splits, empty `tune` or `test` split, or incomplete Cartesian pairing within a split all raise `ValidationError` (CLI exit code `2`).
- **Paired percentage-point deltas:** For matched case `(map, d, rival, seat, mirror)`, `(score2_A - score2_B) * 50.0` converts doubled win points into percentage points.
- **Deterministic 95% map-cluster bootstrap:** Whole `map` IDs in `test` are resampled with replacement (`B = 10,000` by default via deterministic `SplitMix64`), keeping all spacings, rivals, seats, mirrors, and variants for each sampled map together. Exact rational arithmetic checks `delta_pp >= 5.0` and strict `ci_low_pp > 0.0` without IEEE-754 rounding drift.
- **Separate diagnostics:**
  - **Primary gates (`test` aggregate):** `live - blind >= +5.0 pp` (`CI low > 0`), `live - fixed >= +5.0 pp` (`CI low > 0`), and `live` ordinary (`mirror = 0`) freeze rate `<= 10.0%`.
  - **Scout-only diagnostics (reported separately):** `live - no_scout` and `no_scout - blind`.
  - **Blocking-deletion diagnostics (reported separately):** `open_live - open_blind` and `contest_reduction = (live - blind) - (open_live - open_blind)`.
  - **Slices:** Reported for `aggregate`, `per_spacing` (`360`, `560`, `760`), and `per_rival`.
- **Production gate:** `production_pass` evaluates **primary statistical gates only** (`live - blind`, `live - fixed`, and `live` ordinary freeze) and requires:
  - Exact sample sizes (`32` tuning maps and `128` test maps per spacing, disjoint and completely paired),
  - Exact declared production rivals (`mobile`, `parked`, overridable via `--expected-rivals` for explicit non-default suites), and
  - The predeclared bootstrap protocol (`B = 10,000`, `seed = 82026121301`).
  Exploratory `--bootstrap-samples` / `--seed` overrides and small generic fixtures remain supported for diagnostics, while a 1-draw interval (`B = 1`) cannot pass any CI gate and non-predeclared settings never return `production_pass = True`. Demonstrating an actual decision reversal, scout contribution, and blocking value remains with `#81`.

## Usage

Run on the bundled synthetic fixture:

```sh
python3 -m tools.frontier_analysis.analyze tools/frontier_analysis/fixture.csv
python3 -m tools.frontier_analysis.analyze tools/frontier_analysis/fixture.csv --json
```

Optional strict flags:
- `--expected-rivals`: comma-separated declared production rivals (default `mobile,parked`).
- `--strict-gates`: exit `1` if primary statistical gates fail.
- `--strict-production`: exit `1` unless `production_pass` is true.

## Hand-Calculated Expectations for `fixture.csv`

`fixture.csv` contains `4` tuning maps (`1..4`, `576` rows) and `8` test maps (`101..108`, `1152` rows) across `d ∈ {360, 560, 760}`, `rival ∈ {ball_rush, split_3x3}`, `seat ∈ {0, 1}`, `mirror ∈ {0, 1}`:

- `test` variant means: `blind = 25.00%`, `fixed = 29.1667%` (`50%` at `d=360, ball_rush`, `25%` elsewhere), `no_scout = 50.00%`, `live = 87.50%` (`100%` on maps `101,103,105,107`, `75%` on `102,104,106,108`), `open_blind = 25.00%`, `open_live = 31.25%` (`50%` on maps `101,103`, `25%` elsewhere).
- `test` aggregate paired deltas:
  - `live - blind = +62.50 pp` (per-map cluster values: four at `+75.00 pp`, four at `+50.00 pp`, so any bootstrap CI satisfies `CI_low >= +50.00 pp > 0`)
  - `live - fixed = +58.3333... pp` (`d=360: +50.00`, `d=560: +62.50`, `d=760: +62.50`; `ball_rush: +54.1667`, `split_3x3: +62.50`)
  - `live - no_scout = +37.50 pp` (`no_scout - blind = +25.00 pp`)
  - `open_live - open_blind = +6.25 pp`, `contest_reduction = +56.25 pp`
- `test` freeze counts (`live`): `1/96 = 1.0417%` ordinary (`mirror = 0`, passes `<= 10%`); `1/96` reflected (`mirror = 1`, informational).
- Verdicts: `statistical_gates_passed = True` (primary statistical gates only), `production_sample_ok = False` (`4 != 32` tune, `8 != 128` test), `production_rivals_ok = False`, `production_bootstrap_ok = True`, `production_pass = False`.

## Running Tests

```sh
python3 -m unittest discover -s tools/frontier_analysis -v
```
