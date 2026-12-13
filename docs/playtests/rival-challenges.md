# Adversarial Playtest Set: Experienced Strategy Challenges

**Status:** Specification only (held-out challenge design; no human playtest results claimed).  
**Scope & Read-Only Provenance:** Derived by read-only inspection of `prototypes/yard/` at `44fba3b` (PR #20) and `campaign/` at `8d69948` (PR #26), grounded against `docs/design.md`, `docs/review.md`, and `ARCHITECTURE.md` on `master` (`c8ca138`). No code from `44fba3b` or `8d69948` was executed, built, or modified, and `master` currently implements only the 1D route experiment (`crates/core`, `crates/ai`, `crates/sim`). All metrics, scripts, and human validation gates remain open until the yard rules are integrated and real players run blinded matches.

---

## 1. World, Observation, and Order Contract

To keep every attack strictly fair and reproducible across headless bots and human players, challenges operate exclusively inside the legal seat boundary defined in `44fba3b`:

- **World & Modes (`44fba3b:prototypes/yard/engine.rs`, `founding.rs`, `layout.rs`, `mix.rs`):**
  - Arena: `3600 × 2400` px at `30 Hz` (`HZ = 30`, `SCALE = 128`). Nests at `NESTS = [(600, 1200), (3000, 1200)]`.
  - Backyard (`World::new(seed)`, Campaign Level 4): `240 s` dusk, goal `[40, 8, 3]` (sugar, protein, broods), `COST = [8, 6]` per brood, `12 s` nurse lock (`nursing = 12 * HZ`), upkeep `1` sugar per `900` worker-ticks (`UPKEEP = 30 * HZ`), starvation after `20 s` at `0` sugar.
  - Planters (`World::planter(seed)`, `World::variant(seed, variant)`, `World::expedition(seed)`, Campaign Level 5): `300 s` dusk, goal `[70, 12, 3]`, two contested planters at `[1800 + dx, 840]` and `[1800 - dx, 1560]` (`dx ∈ {-90, 0, 90}`), expedition cost `PROVISIONS = [10, 4]`, minimum sugar `FLOOR = 6`, `CREW = 3` escorts marching at `MARCH_SPEED = 82` px/s after `Phase::Gathering`.
  - Resources & Contention: `LOAD = [2, 4, 2, 4]` for `[Clover, Plum, Fly, Caterpillar]`. Only `Clover` renews (`+1` every `3 s` up to initial stock). Shared pickup gate locks every site for `open[r] = tick + 21` (`0.7 s`) after any load is taken. Layout guarantees `safe_protein < 26` within `1000` px of home on standard maps (`layout.rs`), forcing contest over central `24`-/`20`-stock caterpillars (`x = 1800 ± 155`). `mix.rs` variants `1..=3` exchange the central `36`-plum (`variant 1`), central `24`-caterpillar (`variant 2`), or both (`variant 3`) with outer-flank sites (`x <= 1307`, `|y - 1200| >= 892`) while keeping opening views identical (`unexplored_variants_share_the_same_opening_view_and_orders`).
- **Fog & Seat Observation (`44fba3b:prototypes/yard/fog.rs`, `engine.rs` `World::view`):**
  - `96 × 64` grid (`37.5` px cells). Live vision resets every tick (`Fog::begin`): nest `375` px, scout (`id == 0`, speed `160` px/s) `410` px, moving/returning workers (`104..=112` px/s) `155` px, settled daughter hub `310` px.
  - `view` (`6848` `f32` slots): own state (`v[0..33]`), `16` site slots (`v[40..296]`, 16 floats each; `p[2]` freezes at last-seen stock when `p[11] == 0.`, `p[9]` records last-seen second, `p[13]` counts enemy ants currently within `150` px inside live fog), own ants (`v[296..424]`), **packed visible enemy ants** (`v[424..552]`, masking `route` as `-1.` and hiding ants outside live fog), planter telemetry (`v[552..592]`, including `s[559] = attempts_lost`, `s[565] = visible_enemy`, `s[568..572] = last_enemy` flag/coords/time), and fog mask (`v[704..6848]`).
- **Legal Orders (`Cmd = (i32, i32, u32)`, `8d69948:campaign/tape.js`):**
  - `(x, y, 0)`: move scout to `(x, y)` (snaps within `72` px of a *seen* site; unknown terrain never snaps).
  - `(-1, -1, 1..=16)`: assign `+1` worker to discovered site `act - 1` (steals from largest other crew if `free() == 0`).
  - `(-1, -1, 17..=32)`: recall `-1` worker from site `act - 17`.
  - `(-1, -1, 33)`: start brood (`COST = [8, 6]`).
  - `(-1, -1, 34 | 35)`: dispatch planter expedition (`Level 5` only).
- **Why Existing Scripted Opponents Miss These Attacks:**
  - `balance.rs` (`Idle`, `Clover`, `Tour`, `Ring`, `Center`, `North`, `South`, `Raid`, `Slow`, `Sweep`, `Pace`, `Steady`, `Calm`, `Mirror`): follow blind coordinate circuits (`path(p)`), never read rival scout/convoy trajectories, never exploit stale fog memory, and never stop exploring to haul `load = 4` loads with the `160` px/s scout before exhausting waypoints.
  - `revisit.rs`: inserts only a single recheck of its own oldest finite patch after `5–15 s`, then reverts to `Center` + `rival::decide`.
  - `standing.rs` / `cadence.rs` / `crew_study.cjs`: only vary worker-assignment automation (`Bulk`, `Single`, `Multiple`, clover fallback) under fixed blind circuits.
  - `planter_study.rs` / `planter_rival.rs` / `adapt.rs` / `adapt_reserve.rs` (`Early`, `Late`, `Home`, `V1`, `Sugar`, `Mixed`, `Pantry`, `Cargo`, `Rich`): dispatch blindly or filter candidate sites by local thresholds; none pre-stage idle escorts to win a spotted race, force rival `attempts_lost = 1` lockout, or peel off `21`-tick queue jams onto uncontested flanks.
  - `mix_study.rs` (`Flank`, `FlankHome`): only overrides blind scout waypoints before delegating all allocation, scouting stops, and brood decisions to unmodified `rival::decide`.
  - `8d69948:campaign/practice.json` & `rescue.cjs`: recover a single `t = 31 s` scripted starvation loss on seed `7` rather than attacking rival heuristics.

---

## 2. Three Human-Plausible Adversarial Attacks

Each attack targets a distinct subsystem of `44fba3b:prototypes/yard/rival.rs` and `planter_ai.rs` and maps to the tactical cycle in `docs/design.md` (`concentration → dispersed collection → interception → concentration`).

### Attack 1 — Stale-Sighting Strip & Ghost-Stock Diversion (Memory & Concentration)

**Target:** Rival stale-patch valuation, absence of re-scouting on charted patches, and failure to subtract visible enemy harvesters from estimated remaining stock.

1. **Exact First Visible Cue (Seat Fog Parity Only):**
   - Player's scout (`id = 0`) enters the shared central strip (`x ≈ 1800 ± 155`) and sees a finite central prize—specifically a `24`- or `20`-stock caterpillar (`kind = 3`) or `36`-stock plum (`kind = 1`)—**and** observes inside live `fog.visible` either:
     - the rival scout (`v[424..431]`, `v[33] >= 1`, `v[428] == -1`) crossing past that patch and continuing away into uncharted cells (`(3..62).step_by(5) × (3..94).step_by(5)`), leaving `p[13] == 0` rival workers behind; or
     - a newly discovered central caterpillar (`kind = 3`, `stock >= 20`) with `p[13] == 0` rival workers on screen while the rival scout is spotted on the opposite lane.
2. **Allowed Player Orders:**
   - Immediately steer scout directly onto the central patch (`(site.x, site.y, 0)`) at `160` px/s to trigger pickup (`load = 4`) and first-delivery auto-recruitment (`discovery[r]`, `engine.rs`).
   - Issue a concentrated `+` burst (`(-1, -1, 1 + slot)`) up to the remaining `ceil(stock / load)` trips (e.g., `5–6` workers for a `24`-caterpillar) at legal human cadence (or under solo `Space` pause / `<= 1` order per tick via `tape.js` at `0.5 s` or burst clicks) *while* the patch is unobserved by rival live fog (`155`/`410` px).
   - The moment live `fog.visible` reports `p[2] == 0` (stock depleted) or remaining `stock <= in_flight_friendly_loads * load`, immediately issue `−` recalls (`(-1, -1, 17 + slot)`) so zero friendly workers walk empty legs, and pivot the scout to the *second* central protein patch before the rival's delayed workers arrive.
   - Spend `[8, 6]` on brood (`(-1, -1, 33)`) as soon as `possible() == 1` (`s[17] != 0.`) to compound worker count for the second central strip.
3. **Expected Opponent Weakness:**
   - **No re-scouting of charted patches:** `rival::explore` (`44fba3b:prototypes/yard/rival.rs:14-56`) skips every cell where `s[704 + cell] != 0.` and `rival::decide` (`rival.rs:126-142`) only returns the scout to a food site when `(critical && p[10] < 2.) || close_out`. Once the rival scout passes a central prize, `s.stock[i]` freezes (`engine.rs:444-455`) and never refreshes until a slow worker (`104..=112` px/s) walks all the way to `155` px of the site.
   - **Under-penalized staleness & blind enemy subtraction:** `rival::decide` (`rival.rs:106, 113-114`) computes `stock = p[2] as i32 - desired[i] * load` **without subtracting `p[13] * load`** and caps staleness penalty at `age.clamp(0, 60) * 3 = 180` (`~13–15%` of central distance `d ≈ 1200–1400`). The rival dispatches workers across the yard for `0` food (~`23 s` wasted round trips).
   - **Ghost-stock planter bias (`Level 5`):** `planter_ai::savings` (`44fba3b:prototypes/yard/planter_ai.rs:22-43`) credits stale `p[2]` linearly for `45 s` (`fresh = 45 - age.clamp(0, 45)`), risking a `[10, 4]` planter commit anchored on a stripped central patch.
   - **Protein pinch (`Level 4 & 5`):** Because `safe_protein < 26` near home (`layout.rs`), losing a central `24`-caterpillar while burning `~23 s` per wasted worker trip prevents the rival from reaching `26` (Backyard) or `30` (Planters) protein before dusk or player completion.
4. **What Would Refute the Exploit:**
   - The exploit is refuted if a rival policy (or human defender) either:
     - caps/discounts stale finite-patch valuation sharply once an opposing scout is sighted nearby or `age > 15–20 s` and sends its scout to re-verify before committing `>= 2` workers; or
     - subtracts `p[13] * load` (plus expected enemy transit) from `stock` and pivots early enough to the opposite caterpillar/flank fly to achieve `>= 45%` win rate and `<= 1.0` mean empty worker round-trip to stripped central patches across Group A (`10000..=10031`).
5. **Observations That Must Stay Private:**
   - Rival's frozen `s.stock[i]`, `s.last[i]` age, `target[i]` assignments, pantry `s.food[0..2]`, `broods`, and unseen rival worker positions/routes outside player `fog.visible`. Player decisions may rely *only* on player `view[40..296]`, player `fog`, and enemy silhouettes actually inside live fog (`v[424..552]`, where `route == -1.`).

---

### Attack 2 — Zero-Gather Planter Intercept & Permanent Lockout (Interception)

**Target:** Rival deterministic `planter_ai::frontier` opening, `Phase::Gathering` escort assembly lag, `550`-px convoy deterrence blindspot, and permanent expansion lockout after a single failed attempt.

1. **Exact First Visible Cue (Seat Fog Parity Only):**
   - In Planters (`s[552] != 0.`, Level 5), player's scout crosses the central strip (`x ≈ 1800`) and detects **either**:
     - the rival scout (`v[424..431]`) inside live fog along the `x = 1800` midline near Planter `0` (`(1800 + dx, 840)`) or Planter `1` (`(1800 - dx, 1560)`), revealing which planter the rival charted first (note: `planter_ai::frontier` checks `[900, 1650, 2100, 300]` in local frame, so `seat 0` (`dir = 1`) visits `y = 900` near North Planter `0` first, and `seat 1` (`dir = -1`) visits `y = 1500` near South Planter `1` first); **or**
     - a visible rival expedition (`v[565] != 0.`, `v[569..572]`) in `Phase::Gathering` or early `Phase::March` (`> 550` px from its target planter).
2. **Allowed Player Orders:**
   - Scout the target planter (`(1800, 900, 0)` or `(1800, 1500, 0)`) so `visits[i].tick` is populated (`can_send == 1` when resources allow).
   - **Pre-stage zero-gather escorts:** Before reaching `[10, 4]` + `6` sugar reserve (`s[3] >= 16 && s[4] >= 4`), issue `−` recalls (`(-1, -1, 17 + slot)`) on nearby clover/fly trails so **at least `CREW = 3` workers are idle at home (`a.state == 0`)** at the moment `[16, 4]` hits the pantry—eliminating `Phase::Gathering` delay (`0` ticks vs up to `12–16+ s` waiting for distant harvesters to walk home, as measured on seed `867` in `crew_study.md`).
   - **Branch A (Intercept Lockout):** If the rival scout revealed Planter `i` first and no rival convoy is already within `~550` px and ahead, immediately issue `(-1, -1, 34 + i)` to **race the exact planter the rival's `savings` favors**, beating the rival's slower-gathered convoy at `82` px/s (`MARCH_SPEED`).
   - **Branch B (Uncontested Pivot):** If a spotted rival convoy (`v[565] ∈ {1, 2}`) is already within `550` px of Planter `i` with a clear lead, **pivot immediately** to the opposite Planter `1 - i` (`(-1, -1, 34 + (1 - i))`) or consolidate at Home (`Home`) instead of throwing away `[10, 4]`.
3. **Expected Opponent Weakness:**
   - **Escort-assembly blindspot (`founding.rs:155-177`, `planter_ai.rs:45-82`):** `planter_ai::founding` checks only pantry thresholds (`s[3] >= 16`, `s[4] >= 4`), `need[0] + need[1] >= 30`, and `savings > cost` without checking how many of its `3` escorts are actually idle at home (`a.state == 0`). It commits `[10, 4]` into `Phase::Gathering` while its workers are still walking back from `d ≈ 1200` patches.
   - **`550`-px convoy-sighting blindspot (`planter_ai.rs:66-72`):** Rival only skips a planter if `s[568] != 0. && s[0] - s[571] < 12. && s[565] != 4. && distance((s[569], s[570]), point) < 550`. Because nest-to-planter distance is `~1250` px, a player convoy marching the first `700+` px (`~8.5 s` at `82` px/s) has `distance >= 550` even if seen, so the rival still launches into an already-lost race!
   - **Permanent expansion lockout (`planter_ai.rs:47`):** Line `47` checks `|| s[559] != 0.` (`attempts_lost > 0`). Once the player settles Planter `i` first (or ties on the arrival tick, denying both per `founding.rs:259-269`), the rival suffers `Phase::Retreat` (losing `10` sugar, `4` protein, and `~29 s` of `3`-worker round-trip labor) **and permanently refuses to ever attempt Planter `1 - i` for the rest of the `300 s` match!**
4. **What Would Refute the Exploit:**
   - The exploit is refuted if a rival (a) factors escort return time / `free()` workers into `dispatch` timing or tracks spotted enemy convoy heading/progress beyond `550` px, (b) does not permanently lock out (`s[559] != 0.`) the *uncontested* second planter after losing a race on the first, and (c) across Group B (`20000..=20031`), keeps failed-attempt waste (`attempts_lost`) below `15%` and maintains `>= 45%` win rate against intercepting play.
5. **Observations That Must Stay Private:**
   - Rival's pantry `[food[0], food[1]]`, `Phase::Gathering` progress while inside rival nest fog (`> 375` px outside player sight), rival `visits[0..2]` memory, and hidden `attempts_lost` (`s[559]`). Player may infer rival planter choice *only* from seeing the rival scout/convoy inside player `fog.visible` or observing `visits[i].owner == 2` upon scouting the planter.

---

### Attack 3 — Crowded-Gate Peel & Midline-Tunnel Flank Pivot (Dispersed Collection & Tempo)

**Target:** Rival under-penalty for `21`-tick (`0.7 s`) pickup-gate congestion (`45 * p[13]`), `26.5 s` `planter_ai::frontier` midline tunnel vision, and refusal to haul `load = 4` food with its `160` px/s scout while any corner grid cell remains unexplored.

1. **Exact First Visible Cue (Seat Fog Parity Only):**
   - Player observes **either** of two legal live-fog cues in the opening `15–40 s`:
     - **Queue cue:** Two or more rival workers (`v[33] >= 2.` and `v[40 + 16*i + 13] >= 2.`) arrive at or queue on a shared central plum/caterpillar (`x ≈ 1800 ± 155`) while the `21`-tick `open[r]` pickup cooldown (`engine.rs:295-303`) visibly stalls workers within `24` px; **or**
     - **Midline-tunnel / weak-center cue:** In Planters (`Level 5`), the central strip yields a modest `8`-fly/`12`-plum instead of the `36`-plum/`24`-caterpillar (indicating a `mix.rs` flank-shifted layout `variant ∈ {1, 2, 3}`, active on `75%` of `World::expedition` seeds!), while the rival scout (`v[424..431]`) is observed heading north/south along `x = 1800` instead of checking its outer corners (`y = 225 | 2175`).
2. **Allowed Player Orders:**
   - **Peel off contested queues:** Immediately recall (`−`, `act = 17 + slot`) excess workers off any central patch with `p[13] >= 2`, reassigning (`+`, `act = 1 + slot`) them to uncontested clover, nearby fly, and outer-flank pockets (`x <= 1307`, `|y - 1200| >= 892`)—leaving the rival to wait in the `21`-tick single-file gate (`1.43` loads/s shared cap).
   - **Abandon exhaustive corner-scouting early to haul with the scout (`160` px/s):** As soon as mapped reachable uncontested stock covers remaining `[need[0], need[1]]` (or immediately after discovering a flank `36`-plum / `24`-caterpillar on `mix.rs` variants `1–3`), stop sending the scout to empty map corners and directly command `(site.x, site.y, 0)` on `load = 4` patches (`160` px/s scout completes round trips ~45–54% faster than `104–112` px/s workers).
   - **Opportunistic opposite-flank raid / stay Home:** While the rival scout is pinned walking the `~26.5 s` `x = 1800` midline (`y = 900 -> 1650 -> 2100 -> 300`, `planter_ai.rs:8-17`), optionally sweep one unguarded opposite-flank pocket (`x >= 2293`) to poach protein, and **skip founding** (`no 34|35`) whenever central food does not justify `[10, 4]` + `3`-worker escort loss.
3. **Expected Opponent Weakness:**
   - **Pickup-gate congestion blindness (`rival.rs:97, 114`):** `rival::decide` only adds `45 * p[13]` (`~3.7%` of `d ≈ 1200`) to `cost` and never caps `desired[i]` for `open[r]` (`21` ticks) saturation or subtracts `p[13] * load` from `stock`. Even with `2–4` opposing ants on a patch, the rival over-allocates workers into a single-file pickup bottleneck.
   - **`26.5 s` midline lock (`planter_ai.rs:8-17`):** `planter_ai::frontier` walks four `x = 1800` waypoints spanning `y = 900` to `2100` to `300` (~`26.5 s` total travel at `160` px/s) before `rival::explore` ever runs, delaying discovery of outer-flank `36`-plums / `24`-caterpillars on `mix.rs` variants `1–3` and causing `V1` to over-commit to weak center planters (`126` losses in `248` dispatches against `Home` in `mix_study.md`).
   - **Non-carrying scout (`rival.rs:126-142`):** Until every `(3..62).step_by(5) × (3..94).step_by(5)` grid cell is charted (`s[704 + cell] != 0.`), `rival::decide` refuses to haul protein or non-critical sugar with its `160` px/s scout; and even after `explore` returns `WAIT`, it *still* falls through to `add`/`cut`/`WAIT` unless `critical` or `close_out`!
4. **What Would Refute the Exploit:**
   - The exploit is refuted if a rival policy (a) models `open[r]` queue saturation / scales congestion penalties with `desired[i] + p[13]` and disperses when `p[13] >= 2`, (b) samples flank pockets earlier or skips empty corner exploration once mapped reachable stock covers `need[0..2]` so its `160` px/s scout also hauls `load = 4` loads, and (c) across Group C (`30000..=30031`, all `mix.rs` variants `0..=3`), matches or beats dispersed + scout-hauling play (`>= 45%` win rate, comparable finish times).
5. **Observations That Must Stay Private:**
   - Seed `variant` (`0..=3`), unseen flank-pocket site contents (`mix.rs` guarantees opening `view` is bit-identical across all 4 variants), rival's `s[704..6848]` fog mask, rival `desired[i]`, and whether rival `planter_ai::founding` is `V1`, `Mixed`, or `Cargo`.

---

## 3. Role-Reversed Case (Seat, Policy-Role, and Habitat Asymmetry Swaps)

Per `docs/review.md` ("Exploit replay, both seats, frozen opponent, held-out map") and `docs/design.md`, every challenge must pass a **role-reversed test** so we verify neither seat-frame asymmetry nor attacker/defender role lock accounts for the result:

1. **Seat & Frame Swap (`seat = 0` vs `seat = 1`):**
   - Currently `44fba3b:prototypes/yard/bridge.rs:21` hardcodes `w.view(0)` for browser play, meaning human campaign players have *only* ever played `seat = 0` (`(600, 1200), dir = +1`), where `planter_ai::frontier` checks North `(1800, 900)` first.
   - Every seed in Group R (`40000..=40031`) must be run in **both** `seat = 0` (Left, `dir = +1`) and `seat = 1` (Right, `dir = -1`, mirrored `(3600 - x, 2400 - y)` frame) against the frozen rival in the opposite seat, canceling `tie = seed & 1` alternating tick priority (`engine.rs:365, 421`) and verifying cue legibility in the rotated coordinate frame (`exploration_rotates_with_the_view`, `rival.rs:176-186`).
2. **Attacker ↔ Responder Role Swap (Frozen Challenge-Bot vs Candidate/Human Defender):**
   - Reverse the roles on Group R (`40000..=40031`): freeze a **scripted challenger** executing Attacks 1, 2, or 3 in `seat = 1` (or `seat = 0`), and place the **human playtester or patched rival** in the opposite seat as the *responder*:
     - **R1 (Countering Attack 1):** Frozen attacker strips the first central caterpillar while defender's scout is exploring. Pass criterion for responder: notices enemy scout departing or stale report age, re-verifies or pivots immediately to the remaining caterpillar/flank fly instead of wasting `>= 2` round trips (`0` food) on the emptied center.
     - **R2 (Countering Attack 2):** Frozen attacker pre-stages `3` idle workers and races the responder's nearest planter (`y = 840` for `seat 0`, `y = 1560` for `seat 1`). Pass criterion for responder: detects the approaching convoy inside live fog, aborts/avoids the lost race, and pivots cleanly to the opposite uncontested planter or Home consolidation (`0` wasted `[10, 4]` retreats).
     - **R3 (Countering Attack 3):** Frozen attacker piles/disperses onto flanks and hauls `load = 4` loads with its scout on `mix.rs` variants `1–3`. Pass criterion for responder: abandons saturated `21`-tick central queues (`p[13] >= 2`), sweeps its own flank earlier, and converts its `160` px/s scout to hauling once `need[0..2]` are mapped.
3. **Habitat & Starting-Asymmetry Swap:**
   - Run Group R across all four `mix.rs` layouts (`0 = Standard`, `1 = Plum outside`, `2 = Insect outside`, `3 = Both outside`) **plus** an explicit non-mirrored habitat-pressure test fixture (once multi-site/species rules land per `docs/design.md` line 67 and `docs/queue.md` step 4): e.g., placing rich sugar near Seat A and scarce protein / dry window near Seat B, then swapping Seat A and Seat B (`(Seat A, Seat B)` vs `(Seat B, Seat A)`), requiring the responder to recognize its asymmetric pressure from visible terrain alone without privileged state.

---

## 4. Reserved Seed Groups (Disjoint Inventory)

All previously used seeds across `master` (`c8ca138`), `#20` (`44fba3b`), and `#26` (`8d69948`) fall in `0..=4095` (plus `0..=9999` / `0..=249999` in `crates/sim` 1D route trials and `u32::MAX` in one `layout.rs` determinism test):

- **Historical / Contaminated Seeds (DO NOT USE for held-out challenge evaluation):**
  - Campaign (`8d69948:campaign/host.js`, `reel.js`, `practice.json`): `4, 9, 14` (Grass); `7` (Yard 8 & Planters).
  - Backyard & Crew (`44fba3b`): `44` (Learn `½×`), `0..127` (`balance.rs`), `0..255` (`revisit.rs`), `128..255` (`cadence.rs`), `256..383` (`standing.rs`), `820..867` (`crew_study.cjs`).
  - Planter & Variant Studies (`44fba3b`): `320..351`, `512..575` (`planter_study.rs`), `384..511` (`planter_rival.rs`), `640..767` (`mix_study.rs`), `960..967` & `1024..1087` (`adapt.rs`), `2304..2315` & `2400..2431` (`adapt_reserve.rs`), `0..4095` & `u32::MAX` (`layout.rs`, `mix.rs`, `founding.rs` property tests).

**New Reserved Seed Groups** (all `>= 10000` and `<= 999999` inside `8d69948:campaign/tape.js` validation limits):

| Group | Seed Range | Count (Maps / Seat-Starts) | Intended Ruleset & Purpose |
|---|---:|---:|---|
| **Group A** | `10000..=10031` | 32 maps / 64 starts | **Attack 1** (Stale-Sighting Strip & Ghost-Stock Trap; Backyard & Planters Standard) |
| **Group B** | `20000..=20031` | 32 maps / 64 starts | **Attack 2** (Zero-Gather Planter Intercept & Permanent Lockout; Planters Standard) |
| **Group C** | `30000..=30031` | 32 maps / 64+ starts | **Attack 3** (Crowded-Gate Peel & Midline-Tunnel Flank Pivot; Standard + `mix.rs` variants `0..=3`) |
| **Group R** | `40000..=40031` | 32 maps / 128+ starts | **Role-Reversed Bracket** (Seat `0`/`1` swap, Attacker/Responder swap, `mix.rs` `0..=3` + asymmetric fixtures) |
| **Group H** | `50000..=50031` | 32 maps / 64+ starts | **Blinded Human Held-Out Set** (Strictly reserved for real human playtests; **never** used for AI tuning or script selection) |
| **Group D** *(dev only)* | `60000..=60031` | 32 maps | Optional developer/AI tuning scratch band; strictly isolated from Groups A, B, C, R, and H |

---

## 5. Blinded Human-Playtest Protocol & Integrity Rules

1. **Never Claim Human Results From Scripts:**
   - Headless/automated replays using Attack 1–3 prototypes establish *exploit existence* against a frozen rival only. Human comprehension, cue legibility, input ergonomics, and fun remain unverified until real people play (`docs/review.md`).
2. **Blinded Presentation (Group H `50000..=50031`):**
   - Hide the seed number, `mix.rs` layout variant (`0..=3`), and opponent policy label (e.g., `V1` vs `Mixed` vs `Cargo` vs patched rival) during play and pre-debrief. Assign seat (`0` or `1`) and rival build via randomized Latin-square / counterbalanced schedule per participant.
   - Enforce strict seat-filtered observation (`World::view(seat)`) on the client; never transmit omniscient world state, opponent pantry, opponent `target[]`, or hidden site stocks (`ARCHITECTURE.md`, `44fba3b:parity.rs`).
   - Do not expose scripted hint overlays during the blinded test trial; evaluate whether experienced strategy players discover the first visible cues on their own from normal camera, fog, and ant movement.
3. **Privacy & Input Hygiene:**
   - **Never** obtain, collect, scrape, or upload private player inputs, browser `localStorage` journals (`lawn.expedition.1`), colony names, device identifiers, or unredacted session data (`AGENTS.md`, `8d69948:campaign/README.md`).
   - Only voluntary, explicitly authorized, anonymized replay tapes (`level`, `seed`, `commands`, `checksum`) that contain zero PII and pass deterministic `Tape.validate` + `ReplayMap.scan` verification may be inspected.
4. **Metrics Recorded Per Match (Automated Replay Extraction + Post-Match Debrief):**
   - *Quantitative (from verified replays):* outcome (`1..=5`), elapsed seconds, seat (`0`/`1`), decision cadence (orders/min and pause usage), wasted worker-seconds on empty stripped sites, failed expedition count (`attempts_lost`), daughter deliveries, and time from first visible cue (`v[33]`, `v[40..296]`, `v[565]`) to tactical response.
   - *Qualitative (`docs/review.md` post-match questions):*
     1. *"At the moment you shifted workers or launched/held your planter expedition, what did you see the rival do?"*
     2. *"Could you tell whether a central patch was still stocked or already stripped before sending workers?"*
     3. *"If you lost or drew, why did it happen, and what would you change on a retry?"*
