# Long Trail Probe (`Issue #99`)

Isolated player-view regression probe for The Long Trail (`#98`). It uses only the public WASM interface (`init`, `order`, `step`, `view`, `len`, `memory`) and reads strictly player-visible state from `view()`.

## Player-View Rules

- **No hidden coordinates or spawns**: Never reads rival coordinates before `nests[1]` becomes non-null, never infers hidden spawns, and never sends hidden-target orders.
- **No unseen-equals-healthy assumption**: When `nests[1]` is `null` or `nests[1].hp < 0` (`-1`), entrance HP is recorded as `null`.
- **Every-tick measurement with output-only downsampling**: Measures every simulation tick (including 1-tick `fallen` slot losses and 1-tick sight gaps). Only the emitted `samples` trace is downsampled to `--sample-every` (default `30` ticks).
- **Uninterrupted visible intervals only**: Longest no-damage intervals require continuous visibility (`nests[1].hp >= 0`) and at least one active party attacker in siege range (`< 125` px from the entrance) or opponent engagement range (`< 167` px from ant to visible opponent). Even a 1-tick visibility gap immediately breaks the active interval.
- **Strict arrival vs opponent proximity**: Entrance siege arrival requires strictly `< 125` px from `nests[1]`, separate from `< 167` px ant-to-opponent chase/engagement range.
- **Slot reuse & `fallen` bitmask**: Worker IDs are reusable command slots. Fallen attacker slots are retired immediately via `view().fallen` (including same-tick hatches) and fallback slot checks (`ant` absent or `job !== 6`), so newborns hatching into retired slots rejoin reserves instead of inflating attacker counts. Attackers are not counted before the attack order is issued.
- **Scout + 4–6 worker party with reserve**: Assigns reserve workers (`>= 3` by default) to visible food patches (`last >= 0`, `stock > 0`), sweeps the scout along map-geometry waypoints clear of `rocks` until `nests[1]` is sighted, then dispatches 4–6 unloaded workers (`job = 6`) to the discovered `nests[1]` coordinates.

## Outcome Classifications

- `victory`: `end === 1`, or `nests[1].hp === 0` observed while visible (when not `draw` or `home_loss`).
- `draw`: `end === 2` (both nests fell; never misclassified as victory).
- `home_loss`: `end === -1` (player nest fell).
- `failed_attack`: Party reached siege range (`< 125`), then was wiped (`partyAlive === 0`) or routed out of siege/opponent range while the entrance remained standing.
- `failed_approach`: Dispatched party never reached siege range (`< 125`) and was wiped or routed out of opponent contact while the entrance remained standing.
- `visibility_gap`: Entrance was never sighted, sight was lost mid-engagement while attackers were still alive, or sight stayed absent at the end with living attackers.
- `repeated_interruption`: Under continuous sight after reaching `< 125` siege range, at least `>= 2` qualifying `>= 90`-tick (3.0 s at 30 Hz) no-net-progress stalls occurred with visible defending enemy contacts, prior visible HP progress, and renewed visible HP progress between stalls (accounting for rounded/recoverable nest HP). Two flat HP spans without `< 125` siege arrival, progress, or defending contacts report `unresolved_fight` (or `failed_approach` if wiped) instead.
- `unresolved_fight`: Attack remained ongoing at `maxTicks` without qualifying as a terminal outcome, failure, sight gap, or repeated interruption.

## Synthetic Checks (No `#98` Build Needed)

```sh
node prototypes/long_trail_probe/probe.cjs --self-test
node prototypes/long_trail_probe/test.cjs
```

### Hand-Computed Sight-Gap Fixture

`HAND_COMPUTED_SIGHT_GAP_FIXTURE` in `probe.cjs` verifies a trace where:
1. Ticks `100 -> 130`: entrance HP drops `90 -> 88` with 5 attackers in siege range (`< 125`).
2. Ticks `130 -> 160`: HP stays `88` in sight (`30` ticks without damage).
3. Ticks `190 -> 220`: sight is lost (`nests[1].hp === -1`), so recorded HP is `null` and the `[130, 160]` interval closes at `30` ticks.
4. Ticks `250 -> 280`: sight returns at `88`, starting a fresh visible baseline (`30` ticks `[250, 280]`), then drops to `85` at tick `310`.
5. Expected summary: `hp` series `[90, 88, 88, null, null, 88, 88, 85]`, `longestVisibleNoDamageInterval === 30` (never bridged across the sight gap), `engagementSightGaps.length === 1`, `outcome === 'visibility_gap'`.

## CLI Usage With an Explicit Local WASM Path

Once you have built `game.wasm` locally in a separate `#98` checkout:

```sh
node prototypes/long_trail_probe/probe.cjs \
  --wasm /absolute/path/to/prototypes/long_trail/target/game.wasm \
  --seed 2026 \
  --level 1 \
  --party-size 5 \
  --reserve-min 3 \
  --max-ticks 15000 \
  --json
```

`--json` preserves the sampled HP and range trace (`samples`) and the rounded command tape (`orderTape`, `[tick, mask, job, x, y, patch]`) for exact replay. Run `node prototypes/long_trail_probe/probe.cjs --help` for all options.

## Suggested In-Game Reproduction (`The-Long-Trail.html`, Approximate)

> Note: This manual reproduction is an **approximate comparison** because the CLI probe's automated worker selection order differs from manual mouse/drag selection in `field.js`. Use `orderTape` from `--json` for exact replay.

1. Launch `The-Long-Trail.html` on **Wild** difficulty (`seed 2026`).
2. Left-click the two nearby starting **clover and fly** patches so 6 workers haul food while keeping a colony reserve.
3. Press `1` to select the scout and steer east (`D` / right-click around the planter) until the red entrance is visibly sighted, then pull the scout back to mid-yard so only your attackers hold vision on the nest.
4. Select **5 workers** (leaving at least 3 harvesting or guarding home) and right-click the discovered red entrance to order an attack.
5. Keep the camera on the red entrance and observe whether attackers remain inside siege range (`< 125`), whether sight drops (`hp` hidden), or whether repeated emergency spawns pull attackers into duels across progress-stall-progress cycles without entrance HP dropping.
