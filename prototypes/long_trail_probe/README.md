# Long Trail Probe (`Issue #99`)

Isolated player-view regression probe for The Long Trail (`#98`). It uses only the public WASM interface (`init`, `order`, `step`, `view`, `len`, `memory`) and reads strictly player-visible state from `view()`.

## Player-View Rules

- **No hidden coordinates or spawns**: Never reads rival coordinates before `nests[1]` becomes non-null, never infers hidden spawns, and never sends hidden-target orders.
- **No unseen-equals-healthy assumption**: When `nests[1]` is `null` or `nests[1].hp < 0` (`-1`), entrance HP is recorded as `null`.
- **Uninterrupted visible intervals only**: Longest no-damage intervals require continuous visibility (`nests[1].hp >= 0`) and at least one party attacker in engagement range (`<= 167`). Any visibility gap immediately breaks the active interval.
- **Scout + 4–6 worker party with reserve**: Assigns reserve workers (`>= 3` by default) to visible food patches (`last >= 0`, `stock > 0`), sweeps the scout along map-geometry waypoints clear of `rocks` until `nests[1]` is sighted, then dispatches 4–6 unloaded workers (`job = 6`) to the discovered `nests[1]` coordinates.

## Outcome Classifications

- `victory`: `end === 1` (or `2`), or `nests[1].hp === 0` observed while visible.
- `failed_attack`: Attack party was wiped (`partyAlive === 0`) or routed out of engagement range (`<= 167`) while the entrance remained standing.
- `visibility_gap`: Entrance was never sighted, sight was lost mid-engagement while attackers were still alive, or sight stayed absent at the end with living attackers.
- `repeated_interruption`: Party stayed alive and in range under continuous sight, yet `>= 2` distinct visible intervals of `>= 90` ticks (3.0 s at 30 Hz) occurred with zero entrance HP drop.
- `unresolved_fight`: Attack remained ongoing at `maxTicks` in continuous sight without party wipe or repeated multi-cycle stalls.

## Synthetic Checks (No `#98` Build Needed)

```sh
node prototypes/long_trail_probe/probe.cjs --self-test
node prototypes/long_trail_probe/test.cjs
```

### Hand-Computed Sight-Gap Fixture

`HAND_COMPUTED_SIGHT_GAP_FIXTURE` in `probe.cjs` verifies a trace sampled every 30 ticks where:
1. Ticks `100 -> 130`: entrance HP drops `90 -> 88` with 5 attackers in range.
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

Run `node prototypes/long_trail_probe/probe.cjs --help` for all options.

## Suggested In-Game Reproduction (`The-Long-Trail.html`)

1. Launch `The-Long-Trail.html` on **Wild** difficulty (`seed 2026`).
2. Left-click the two nearby starting clover patches so 6 workers haul food while keeping a colony reserve.
3. Press `1` to select the scout and steer east (`D` / right-click around the planter) until the red entrance is visibly sighted, then pull the scout back to mid-yard so only your attackers hold vision on the nest.
4. Select **5 workers** (leaving at least 3 harvesting or guarding home) and right-click the discovered red entrance to order an attack.
5. Keep the camera on the red entrance and observe whether attackers remain inside siege range (`< 125`), whether sight drops (`hp` hidden), or whether repeated emergency spawns pull attackers into duels for multiple 3+ second stretches without entrance HP dropping.
