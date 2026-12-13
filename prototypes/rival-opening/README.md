# Adversarial Red-Blind Opening Study (`prototypes/rival-opening`)

Standalone policy family and paired skirmish evaluation harness for **Issue #77**, testing whether simple, understandable policies that **ignore Red completely** (reading only the current filtered seat view with all enemy data masked) and act at **at most 1 order per 2 game seconds** (`60` ticks at `30 Hz`) can consistently beat the released Yard v3 skirmish opponent (`first_sweep`) running at live `15`-tick (`0.5 s`) cadence.

## Pinned Sources & Provenance

- **Base tree:** `bc78ab32b6cd015d57b086edf6ac9c0dbf5b1755` (`origin/master`)
- **Yard v3 read-only engine snapshot:** `fd4c6727af176f39785fd946da2382929a662752:prototypes/yard/` (`engine.rs`, `first_sweep.rs`, `fog.rs`, `founding.rs`, `layout.rs`, `mix.rs`, `planter_ai.rs`, `rival.rs`, `roaming.rs`, `skirmish_ai.rs`)
- No Yard engine files, build artifacts, or external dependencies are copied into this directory.

## Files

- `policy.rs`: Pure, stateless Red-blind policy family (`Policy::RushHomeBrood`, `Policy::StripCentralFruit`, `Policy::PushEdgeFood`), enemy-masking scrubber (`mask_enemy_data`), `ORDER_INTERVAL_TICKS = 60` cadence guard, separate symmetrical planter control (`decide_strip_central_fruit_sym`), and standalone unit tests.
- `study.rs`: Deterministic Yard v3 (`--cfg skirmish`) harness for `pilot` (`110_000..110_064`, 64 maps × 2 seats = 128 matches, including reproducible `rival_masked_05s` and `rival_masked_2s` controls), frozen `held` (`120_000..120_256`, 256 maps × 2 seats = 512 matches per competitor), separate `sym` control (`130_000..130_256`, 256 new maps × 2 seats = 512 matches), separated `[PLAYER]`/`[OBSERVER]` `trace` inspection, and integration/replay tests.
- `tape_120002.csv`: Reproducible 161-entry command tape for `seed = 120002`, `seat = 0`, `StripCentralFruit` vs `first_sweep` (`wide = false`).
- `results.md`: Pilot and frozen 256-map held-out W/D/L results, map-level uncertainty, timings, visible failure trace (`seed = 120002`, first qualifying match with `opp_attempts_lost > 0`), and separate symmetrical control (`130_000..130_255`).

## Policy Contract & Observation Masking

1. **Enemy-data masking (`mask_enemy_data` in `policy.rs`):** Before any policy inspects the `6848`-float `World::view(seat)` buffer, every enemy-derived slot is scrubbed:
   - `s[31..33]` (seen enemy nest coordinates) → `[-1., -1.]`
   - `s[33]` (visible enemy ant count) → `0.`
   - `s[40 + 16*i + 13]` (`p[13]` visible enemy ants within `150` px of patch `i`) → `0.`
   - `s[424..552]` (all 16 packed visible enemy ant slots) → `0.`
   - `s[565..572]` (visible and last-seen enemy frontier convoy telemetry) → `[0., -1., -1., 0., -1., -1., -1.]`
   - `s[576 + 8*i + 3]` (`visit.owner == 2.` enemy planter ownership tag) → `0.` (while preserving engine-computed `can_send` legal-action gating `s[576 + 8*i + 6]`)
2. **No hidden state or privileged inputs:** Every policy call is a pure function of `(masked_view, tick)` with no map seed, layout variant, cross-tick state, or future information.
3. **Cadence cap:** All candidate policies return `WAIT = (-1, -1, 0)` unless `tick % 60 == 0` (`<= 1` order per `2.0` game seconds) and never combine a scout move and colony action in the same command tuple.

## Reproduce Checks & Results

From the repository root with Rust (`--edition=2024`) and `git`:

```sh
# 1. Check formatting and standalone policy unit tests
rustfmt --edition 2024 --config skip_children=true --check prototypes/rival-opening/*.rs
rustc --edition=2024 --test -D warnings prototypes/rival-opening/policy.rs -o /tmp/rival-opening-policy-test
/tmp/rival-opening-policy-test

# 2. Stage read-only Yard v3 (fd4c672) snapshot in an isolated temp dir
YARD_TMP=$(mktemp -d)
git archive fd4c672 prototypes/yard | tar -x -C "$YARD_TMP" --strip-components=2
cp prototypes/rival-opening/*.rs prototypes/rival-opening/*.csv "$YARD_TMP"/

# 3. Run Clippy + all Yard + rival-opening integration tests
clippy-driver --edition=2024 --cfg skirmish -O --test -D warnings "$YARD_TMP/study.rs" -o "$YARD_TMP/study-tests"
"$YARD_TMP/study-tests"

# 4. Run pilot, frozen 256-map held-out benchmark, separate symmetrical control, and separated player/observer trace
clippy-driver --edition=2024 --cfg skirmish -O -D warnings "$YARD_TMP/study.rs" -o "$YARD_TMP/study"
"$YARD_TMP/study" pilot
"$YARD_TMP/study" held
"$YARD_TMP/study" sym
"$YARD_TMP/study" trace

rm -rf /tmp/rival-opening-policy-test "$YARD_TMP"
```
