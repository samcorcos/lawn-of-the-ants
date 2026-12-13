# Adversarial Playtest Set: Experienced Strategy Challenges

**Status:** Specification only (held-out challenge design; no human playtest results claimed).  
**Scope & Read-Only Provenance:** Derived by read-only inspection of `prototypes/yard/` at `44fba3b` (PR #20) and `campaign/` at `8d69948` (PR #26), grounded against `docs/design.md`, `docs/review.md`, and `ARCHITECTURE.md` on `master` (`c8ca138`). No code from `44fba3b` or `8d69948` was executed, built, or modified, and `master` currently implements only the 1D route experiment (`crates/core`, `crates/ai`, `crates/sim`). All metrics, scripts, and human validation gates remain open until the yard rules are integrated and real players run blinded matches.

---

## 1. World, Observation, and Order Contract

To keep every attack strictly fair and reproducible across headless bots and future human playtests, challenges operate exclusively inside the legal seat boundary defined in `44fba3b`:

- **World & Modes (`44fba3b:prototypes/yard/engine.rs`, `founding.rs`, `layout.rs`, `mix.rs`):**
  - Arena: `3600 × 2400` px at `30 Hz` (`HZ = 30`, `SCALE = 128`). Nests at `NESTS = [(600, 1200), (3000, 1200)]`.
  - Backyard (`World::new(seed)`, Campaign Level 4): `240 s` dusk, goal `[40, 8, 3]` (sugar, protein, broods), `COST = [8, 6]` per brood, `12 s` nurse lock (`nursing = 12 * HZ`), upkeep `1` sugar per `900` ant-ticks (`UPKEEP = 30 * HZ`), starvation after `20 s` at `0` sugar.
  - Planters (`World::planter(seed)`, `World::variant(seed, variant)`, `World::expedition(seed)`, Campaign Level 5): `300 s` dusk, goal `[70, 12, 3]`, two contested planters at `[1800 + dx, 840]` and `[1800 - dx, 1560]` (`dx ∈ {-90, 0, 90}`), expedition cost `PROVISIONS = [10, 4]`, minimum sugar `FLOOR = 6`, `CREW = 3` escorts marching at `MARCH_SPEED = 82` px/s after `Phase::Gathering`.
  - Resources & Contention: `LOAD = [2, 4, 2, 4]` for `[Clover, Plum, Fly, Caterpillar]`. Only `Clover` renews (`+1` every `3 s` up to initial stock). Shared pickup gate locks every site for `open[r] = tick + 21` (`0.7 s`) after any load is taken. Layout guarantees `safe_protein < 26` within `1000` px of home on standard maps (`layout.rs`), forcing contest over central `24`-/`20`-stock caterpillars (`x = 1800 ± 155`). `mix.rs` variants `1..=3` exchange the central `36`-plum (`variant 1`), central `24`-caterpillar (`variant 2`), or both (`variant 3`) with outer-flank sites (`x <= 1307`, `|y - 1200| >= 892`) while keeping opening views identical (`unexplored_variants_share_the_same_opening_view_and_orders`).
- **Fog & Seat Observation (`44fba3b:prototypes/yard/fog.rs`, `engine.rs` `World::view`):**
  - `96 × 64` grid (`37.5` px cells). Live vision resets every tick (`Fog::begin`): nest `375` px, scout (`id == 0`, speed `160` px/s) `410` px, moving/returning workers (`104..=112` px/s) `155` px, settled daughter hub `310` px.
  - `view` (`6848` `f32` slots, denoted `v[...]` below and `s[...]` in `rival.rs`/`planter_ai.rs`): own state (`v[0..33]`), total visible enemy ant count inside live fog (`v[33]`), `16` site slots (`v[40..296]`, 16 floats each; `p[2]` freezes at last-seen stock when `p[11] == 0.`, `p[5]` is own `target[i]`, `p[6]` is own `away[i]` counting outbound + returning workers, `p[9]` records last-seen second, `p[13]` counts all visible enemy ants—inbound, idle/passing, or loaded returners—currently within **`150` px** of the site inside live fog per `engine.rs:568-573`), own ants (`v[296..424]`, exposing `a[4] = route` and `a[5] = state` where `1` = outbound and `2` = returning), **packed visible enemy ants** (`v[424..431]` for enemy scout `id == 0` when visible with `v[430] == 1.`, `v[432..552]` for visible enemy workers, masking `route` as `-1.` and hiding all ants outside live fog), planter telemetry (`v[552..592]`, including `v[553] = phase`, `v[559] = attempts_lost`, `v[565] = visible_enemy`, `v[566..568]` current visible enemy convoy coords, `v[568..572] = last_enemy` flag/coords/time), and fog mask (`v[704..6848]`).
  - **Strict Observation Boundary:** A player **cannot** check `enemy.fog`, `enemy.target[]`, `enemy.frontier.target`, or unseen enemy ants. Notably, `p[13]` only counts enemy ants within `150` px of a site, whereas an enemy scout `200` px away (or any distance in `151..=410` px) still sees that site within its `410` px vision disc while `p[13]` reads `0`.
- **Legal Orders & Irreversibility (`Cmd = (i32, i32, u32)`, `44fba3b:engine.rs`, `founding.rs`, `8d69948:campaign/tape.js`):**
  - `(x, y, 0)`: move scout to `(x, y)` (snaps within `72` px of a *seen* site; unknown terrain never snaps).
  - `(-1, -1, 1..=16)`: assign `+1` worker to discovered site `act - 1` (steals from largest other crew if `free() == 0`).
  - `(-1, -1, 17..=32)`: reduce `target[act - 17]` by `1` (`saturating_sub(1)`). **This stops only future dispatches; already-deployed workers (`a.state == 1`) remain in flight** until they reach the site and return (`cargo == 0` if depleted).
  - `(-1, -1, 33)`: start brood (`COST = [8, 6]`).
  - `(-1, -1, 34 | 35)`: dispatch planter expedition (`Level 5` only). **A committed expedition cannot abort or retarget:** `[10, 4]` provisions are spent immediately and `CREW = 3` escorts stay committed through `Phase::Gathering` (`s[553] == 1`) and `Phase::March` (`s[553] == 2`) until arrival (`Phase::Settled` or `Phase::Retreat`).
- **Why Existing Scripted Opponents Miss These Attacks:**
  - `balance.rs` (`Idle`, `Clover`, `Tour`, `Ring`, `Center`, `North`, `South`, `Raid`, `Slow`, `Sweep`, `Pace`, `Steady`, `Calm`, `Mirror`): follow blind coordinate circuits (`path(p)`), never read rival scout/convoy trajectories, never exploit stale fog memory, and never stop exploring to haul `load = 4` loads with the `160` px/s scout before exhausting waypoints.
  - `revisit.rs`: inserts only a single recheck of its own oldest finite patch after `5–15 s`, then reverts to `Center` + `rival::decide`.
  - `standing.rs` / `cadence.rs` / `crew_study.cjs`: only vary worker-assignment automation (`Bulk`, `Single`, `Multiple`, clover fallback) under fixed blind circuits.
  - `planter_study.rs` / `planter_rival.rs` / `adapt.rs` / `adapt_reserve.rs` (`Early`, `Late`, `Home`, `V1`, `Sugar`, `Mixed`, `Pantry`, `Cargo`, `Rich`): dispatch blindly or filter candidate sites by local thresholds; none pre-stage idle escorts to win a spotted race, force rival `attempts_lost = 1` lockout, or peel off `21`-tick queue jams onto uncontested flanks.
  - `mix_study.rs` (`Flank`, `FlankHome`): only overrides blind scout waypoints before delegating all allocation, scouting stops, and brood decisions to unmodified `rival::decide`.
  - `8d69948:campaign/practice.json` & `rescue.cjs`: recover a single `t = 31 s` scripted starvation loss on seed `7` rather than attacking rival heuristics.

---

## 2. Paired Counterfactual Standard & Three Adversarial Attacks

Each attack targets a distinct subsystem of `44fba3b:prototypes/yard/rival.rs` and `planter_ai.rs` and maps to the tactical cycle in `docs/design.md` (`concentration → dispersed collection → interception → concentration`).

### Paired Evaluation & Refutation Contract (Applies to Attacks 1–3)

- **Paired Baseline (Control vs. Intervention):** Never evaluate an attack in isolation. Compare every attack against **the exact same opening without the intervention** on **identical seeds, identical seats (`0` and `1`), and identical command cadence** against **frozen V1** (`44fba3b` `rival::decide` / `planter_ai`). Up to the tick of the First Visible Cue, Control and Treatment execute identical orders; only on or after the tick that cue fires does Treatment apply the intervention (never pre-staging or recalling before the cue) while Control continues the non-intervention opening.
- **Required Reporting:** Report **paired outcomes** (Control→Treatment win/loss/draw transitions and completion-time deltas), **draws explicitly** (`outcome == 2` timeouts and `outcome == 5` simultaneous-finish ties, included in win-rate denominators), and **cue incidence** (fraction of `(seed, seat)` starts in the group where the cue occurs inside legal live fog, separating conditional-on-cue effects from unconditional group totals), alongside attack-specific waste metrics (empty worker trips, `attempts_lost`, or queue-stall ticks).
- **Refutation Standard:** **A proposed defense or a valuation change alone cannot refute an exploit.** Refuting an attack requires re-running the paired evaluation against the frozen attack bot (plus Role-Reversed Group R) under strict `World::view` parity and showing empirically that the attack's paired gain over the non-intervention opening collapses without introducing a new counter-exploit.

---

### Attack 1 — Stale-Sighting Strip & Ghost-Stock Diversion (Memory & Concentration)

**Target:** Rival stale-patch valuation, absence of re-scouting on charted patches, and failure to subtract visible enemy harvesters from estimated remaining stock.

1. **Exact First Visible Cue (Seat Fog Parity Only):**
   - Player's scout (`id = 0`) enters the shared central strip (`x ≈ 1800 ± 155`) and sees a finite central prize—specifically a `24`- or `20`-stock caterpillar (`kind = 3`) or `36`-stock plum (`kind = 1`)—**and** observes inside live `fog.visible` the rival scout's **last visible departure**:
     - `v[424..431]` (`v[430] == 1.`, `v[428] == -1.`) is observed moving away from that central patch and exiting live `fog.visible` into uncharted ground, or is spotted on the opposite lane while `v[432..552]` shows no rival workers inside live fog near the patch.
   - **Sight vs. Traffic Asymmetry:** `p[13] == 0` checks only **`150` px** around the site (`engine.rs:569-573`). A rival scout **`200` px away** from the patch (or any distance in `151..=410` px) still sees the patch with its **`410` px** vision range while `p[13]` reads `0`, and moving/returning enemy workers `151..=155` px away likewise see the site while leaving `p[13] == 0`. Because the player **cannot check enemy fog**, treat the rival scout's **last visible departure** (and absence of visible enemy ants in `v[424..552]`) strictly as an **uncertain clue** rather than proof that rival fog is clear.
2. **Allowed Player Orders:**
   - Steer the scout directly onto the central prize (`(site.x, site.y, 0)`) at `160` px/s to trigger pickup (`load = 4`) and first-delivery auto-recruitment (`discovery[r]`, `engine.rs`).
   - Guided by the last visible departure clue, issue a `+` burst (`(-1, -1, 1 + slot)`) capped at `ceil(p[2] / load)`—accounting for friendly workers already outbound on that route (`a[4] == slot && a[5] == 1` in `v[296..424]`, bounded by `p[6]`)—at legal cadence.
   - Once live `fog.visible` reports `p[2] == 0` or `p[2] <= outbound_in_flight * load`, immediately issue `−` (`(-1, -1, 17 + slot)`) to stop **new** dispatches (recognizing that reducing `target[slot]` **leaves already-deployed `a.state == 1` workers in flight**, who will complete their trip and return with `cargo == 0` if stock hits `0` before arrival), and pivot the scout to the *second* central protein patch.
   - Spend `[8, 6]` on brood (`(-1, -1, 33)`) as soon as `possible() == 1` (`s[17] != 0.`) to compound worker count for the second central strip.
3. **Expected Opponent Weakness:**
   - **No re-scouting of charted patches:** `rival::explore` (`44fba3b:prototypes/yard/rival.rs:14-56`) skips every cell where `s[704 + cell] != 0.` and `rival::decide` (`rival.rs:138-153`) only returns the scout to a food site when `(critical && p[10] < 2.) || close_out`. Once the rival scout passes a central prize, `s.stock[i]` freezes (`engine.rs:407-416`) and never refreshes until a slow worker (`104..=112` px/s) walks within `155` px of the site.
   - **Under-penalized staleness & blind enemy subtraction:** `rival::decide` (`rival.rs:106, 122-123`) computes `stock = p[2] as i32 - desired[i] * load` **without subtracting `p[13] * load`** and caps staleness penalty at `age.clamp(0, 60) * 3 = 180` (`~13–15%` of central distance `d ≈ 1200–1400`). The rival dispatches workers across the yard for `0` food (~`23 s` wasted round trips).
   - **Ghost-stock planter bias (`Level 5`):** `planter_ai::savings` (`44fba3b:prototypes/yard/planter_ai.rs:22-43`) credits stale `p[2]` linearly for `45 s` (`fresh = 45 - age.clamp(0, 45)`), risking a `[10, 4]` planter commit anchored on a stripped central patch.
   - **Protein pinch (`Level 4 & 5`):** Because `safe_protein < 26` near home (`layout.rs`), losing a central `24`-caterpillar while burning `~23 s` per wasted worker trip prevents the rival from reaching `26` (Backyard) or `30` (Planters) protein before dusk or player completion.
4. **What Would Refute the Exploit:**
   - **A proposed defense or valuation change alone cannot refute this exploit.** Refutation requires a **paired evaluation** comparing the intervention against **the exact same opening without the intervention** on identical seeds, seats, and cadence across Group A (`10000..=10031`) against frozen V1 and against the candidate defender, reporting **paired outcomes, draws, cue incidence, and empty trips (`cargo == 0` round-trips / wasted worker-seconds for both player and rival)**.
   - The exploit is refuted only if a tested policy (or human defender) empirically collapses the intervention's paired win-rate and empty-trip differential against the frozen Attack 1 bot (e.g., achieving `>= 45%` win rate and `<= 1.0` mean empty worker trip to stripped central patches while maintaining parity on Role-Reversed Group R).
5. **Observations That Must Stay Private:**
   - Rival's `enemy.fog`, frozen `s.stock[i]`, `s.last[i]` age, `target[i]` assignments, pantry `s.food[0..2]`, `broods`, and unseen rival worker positions/routes outside player `fog.visible`. Player decisions may rely *only* on player `view[40..296]`, player `fog`, and enemy silhouettes actually inside live fog (`v[424..552]`, where `route == -1.`).

---

### Attack 2 — Zero-Gather Planter Intercept & Permanent Lockout (Interception)

**Target:** Rival `Phase::Gathering` escort assembly lag, `550`-px convoy deterrence blindspot, and permanent expansion lockout (`attempts_lost != 0`) after a single failed attempt.

1. **Exact First Visible Cue (Seat Fog Parity Only):**
   - In Planters (`s[552] != 0.`, Level 5), scouting a planter first **does not** identify the rival's desired pot: `planter_ai::frontier` (`44fba3b:prototypes/yard/planter_ai.rs:8-18`) walks `[900, 1650, 2100, 300]` (`~26.5 s`) and visits **both** planters long before `[16, 4]` reaches the pantry, and `planter_ai::founding` later picks whichever pot maximizes hidden `savings - cost` (`target` is private). Seeing the rival scout near Planter `0` or `1`, or spotting `Phase::Gathering` (`v[565] == 1`) at the rival nest, never reveals `enemy.frontier.target`.
   - Instead, the legal First Visible Cues while the player is still in `Phase::Home` (`s[553] == 0`) are:
     - **Pre-`[16, 4]` cargo-in-flight readiness trigger (unspotted path):** The player has charted at least one planter (`visits[i].tick` populated, `s[576 + 8*i] != 0.`), the pantry is still **below** `[16, 4]` (`s[3] < 16 || s[4] < 4`), `v[565] == 0` (no enemy march spotted), **and** own returning cargo already in flight (`a[5] == 2 && a[3] > 0` in `v[296..424]`) is sufficient to reach `[16, 4]` upon delivery (`s[3] + returning_sugar >= 16` after any imminent upkeep tick per `v[10]`, and `s[4] + returning_protein >= 4`). *(Fallback when `[16, 4]` already hits the pantry before any planter is charted: the First Visible Cue is charting the first planter `s[576 + 8*i] != 0.`, and Treatment issues no recalls prior to that tick.)* **Or**
     - **Spotted rival march trajectory:** Inside live `fog.visible`, the player detects an enemy convoy in **`Phase::March`** (`v[565] == 2`, `v[566..568]` / `v[568..572]`) advancing along an approach vector toward Planter `0` (`y = 840`) or Planter `1` (`y = 1560`).
2. **Allowed Player Orders (Pre-Dispatch Decisions Only — Committed Expeditions Cannot Abort):**
   - Up to the First Visible Cue, Control and Treatment execute identical opening orders, including scouting the contested planter (`(1800, 900, 0)` and/or `(1800, 1500, 0)`) so `visits[i].tick` is populated (`can_send == 1` once `[16, 4]` and `n > 3 + usize::from(nursing > 0)` exist, `founding.rs:79-86`).
   - **Pre-stage zero-gather escorts (triggered at the pre-`[16, 4]` cue):** Immediately upon the pre-`[16, 4]` cargo-in-flight cue firing (while `s[3] < 16 || s[4] < 4`), Treatment issues `−` (`(-1, -1, 17 + slot)`) on active trails so new dispatches pause and **at least `CREW = 3` workers finish their return to idle at home (`a.state == 0`)** by the tick `[16, 4]` hits the pantry—eliminating `Phase::Gathering` lag (`0` ticks vs `85` ticks / `2.8 s` for Bulk and `583` ticks / `19.4 s` for Hold measured on seed `867` in `44fba3b:prototypes/yard/crew_study.md`). Control keeps its identical opening up to that cue and does not issue pre-staging recalls, dispatching only once `[16, 4]` reaches the pantry. (Under the post-`[16, 4]` planter-discovery fallback, Treatment recalls only after charting the planter, never before the cue.)
   - Because **a committed expedition (`34 | 35`) cannot abort or retarget** once issued, all branching occurs strictly **while `s[553] == 0` (`Phase::Home`)**:
     - **Branch A (Zero-Gather Timing Race / Intercept from `Phase::Home`):** If no rival convoy is visibly ahead on Planter `i` (either `v[565] == 0`, or a spotted `Phase::March` convoy toward `i` has an `82` px/s arrival ETA behind our `0`-gather convoy), issue `(-1, -1, 34 + i)` to seize `i` first (or tie to deny both per `founding.rs:310-326`), trapping any rival that subsequently launches or lags in `Phase::Gathering` into `Phase::Retreat` and permanent lockout (`attempts_lost = 1`).
     - **Branch B (Pre-Dispatch Uncontested Pivot from `Phase::Home`):** If, **before dispatching (`s[553] == 0`)**, the player spots a rival `Phase::March` (`v[565] == 2`) convoy already ahead toward Planter `i` (or `visits[i].owner == 2`), do **not** dispatch `34 + i`; instead pivot *pre-dispatch* to the opposite Planter `1 - i` (`(-1, -1, 34 + (1 - i))`) or hold `Home` (`no 34|35`) rather than throwing away `[10, 4]`.
3. **Expected Opponent Weakness:**
   - **Escort-assembly blindspot (`founding.rs:177-218`, `planter_ai.rs:45-82`):** `planter_ai::founding` checks only pantry thresholds (`s[3] >= 16`, `s[4] >= 4`), `need[0] + need[1] >= 30`, and `savings > cost` without checking how many of its `3` escorts are actually idle at home (`a.state == 0`, required by `founding.rs:210`). It commits `[10, 4]` into `Phase::Gathering` while its workers are still walking back from `d ≈ 1200` patches.
   - **`550`-px convoy-sighting blindspot (`planter_ai.rs:66-72`):** Rival only skips a planter if `s[568] != 0. && s[0] - s[571] < 12. && s[565] != 4. && distance((s[569], s[570]), point) < 550`. Because nest-to-planter distance is `~1250` px, a player convoy marching the first `700+` px (`~8.5 s` at `82` px/s) has `distance >= 550` even if seen, so the rival still launches into an already-lost race!
   - **Permanent expansion lockout (`planter_ai.rs:47`):** Line `47` checks `|| s[559] != 0.` (`attempts_lost > 0`). Once the player settles Planter `i` first (or ties on the arrival tick), the rival suffers `Phase::Retreat` (losing `10` sugar, `4` protein, and `~29 s` of `3`-worker round-trip labor) **and permanently refuses to ever attempt Planter `1 - i` for the rest of the `300 s` match!**
4. **What Would Refute the Exploit:**
   - **A proposed defense or valuation change alone cannot refute this exploit.** Refutation requires a **paired counterfactual evaluation** comparing the Attack 2 intervention against **the exact same opening without the intervention** (same seeds, seats, and cadence against frozen V1) across Group B (`20000..=20031`), reporting **paired outcomes, draws, cue incidence, and `attempts_lost` / retreat waste**.
   - The exploit is refuted only if a tested policy (or human defender) eliminates the paired advantage against the frozen Attack 2 bot—keeping `attempts_lost` below `15%` and achieving `>= 45%` win rate across Group B and Role-Reversed Group R.
5. **Observations That Must Stay Private:**
   - Rival's pantry `[food[0], food[1]]`, `Phase::Gathering` progress while inside rival nest fog (`> 375` px outside player sight), rival `visits[0..2]` memory, rival `frontier.target`, and hidden `attempts_lost` (`s[559]`). Player may infer rival convoy destination *only* from seeing a `Phase::March` convoy's position/motion inside player `fog.visible` (`v[565] == 2`, `v[566..572]`) or observing `visits[i].owner == 2` upon scouting the planter.

---

### Attack 3 — Crowded-Gate Peel & Midline-Tunnel Flank Pivot (Dispersed Collection & Tempo)

**Target:** Rival under-penalty for `21`-tick (`0.7 s`) pickup-gate congestion (`45 * p[13]`), `26.5 s` `planter_ai::frontier` midline tunnel vision, and refusal to haul `load = 4` food with its `160` px/s scout while any corner grid cell remains unexplored.

1. **Exact First Visible Cue (Seat Fog Parity Only):**
   - Player observes **either** of two legal live-fog cues in the opening `15–40 s`:
     - **Traffic-density cue:** Two or more visible rival ants (`v[33] >= 2.` and `p[13] >= 2.`) are observed within `150` px of a shared central plum/caterpillar (`x ≈ 1800 ± 155`). Because `engine.rs:568-573` counts *all* visible enemy ants inside the `150`-px radius—including loaded returners (`a.state == 2`) and passersby that never wait at the `24`-px `open[r]` pickup gate—`p[13] >= 2.` is treated strictly as a **live traffic-density signal** (never as proof that enemy ants are queueing for pickup); actual `open[r]` queue delay is measured **offline** in the evaluation harness; **or**
     - **Midline-tunnel / weak-center cue:** In Planters (`Level 5`), the central strip yields a modest `6–10`-fly/`12–20`-plum (`layout.rs:119-123`) instead of the `36`-plum/`24`-caterpillar (indicating a `mix.rs` flank-shifted layout `variant ∈ {1, 2, 3}`, active on `75%` of `World::expedition` seeds), while the rival scout (`v[424..431]`) is observed heading north/south along `x = 1800` instead of checking its outer corners (`y = 225 | 2175`).
2. **Allowed Player Orders:**
   - **Peel off high-traffic central lanes:** Upon seeing the `p[13] >= 2.` traffic signal on a contested central patch, issue `−` (`act = 17 + slot`) to reduce `target[slot]` (stopping new dispatches while letting already-deployed `a.state == 1` workers finish their trip), and reassign (`+`, `act = 1 + slot`) idle/freed workers to uncontested clover, nearby fly, and outer-flank pockets (`x <= 1307`, `|y - 1200| >= 892`)—avoiding potential `21`-tick `open[r]` (`1.43` loads/s shared cap) gate contention while leaving the rival to bear any lane congestion.
   - **Abandon exhaustive corner-scouting early to haul with the scout (`160` px/s):** As soon as mapped reachable uncontested stock covers remaining `[need[0], need[1]]` (or immediately after discovering a flank `36`-plum / `24`-caterpillar on `mix.rs` variants `1–3`), stop sending the scout to empty map corners and directly command `(site.x, site.y, 0)` on `load = 4` patches (`160` px/s scout completes round trips ~45–54% faster than `104–112` px/s workers).
   - **Opportunistic opposite-flank raid / stay Home:** While the rival scout is spotted moving along the `x = 1800` midline, optionally sweep one unguarded opposite-flank pocket (`x >= 2293`) to poach protein, and **skip founding** (`no 34|35`) whenever central food does not justify `[10, 4]` + `3`-worker escort loss.
3. **Expected Opponent Weakness:**
   - **Pickup-gate congestion blindness (`rival.rs:106, 123`):** `rival::decide` only adds `45 * p[13]` (`~3.7%` of `d ≈ 1200`) to `cost` and never caps `desired[i]` for `open[r]` (`21` ticks) saturation or subtracts `p[13] * load` from `stock`. Even under heavy local traffic (`p[13] >= 2.`), the rival continues adding workers into a potential `21`-tick single-file pickup bottleneck.
   - **`26.5 s` midline lock (`planter_ai.rs:8-18`):** `planter_ai::frontier` walks four `x = 1800` waypoints spanning `y = 900` to `2100` to `300` (~`26.5 s` total travel at `160` px/s) before `rival::explore` ever runs, delaying discovery of outer-flank `36`-plums / `24`-caterpillars on `mix.rs` variants `1–3`. While `V1` logged `126` losses in `248` dispatches against `Home` in `44fba3b:prototypes/yard/mix_study.md`, **both** `V1` and `Home` used the identical `planter_ai::frontier` scouting route (`mix_study.md`), so those `126` losses reflect `founding` over-commitment (`34|35` vs. staying home) under shared scouting rather than causal proof against the scouting route. Establishing causation by the scouting route requires a matched ablation swapping *only* the scout path (with founding held fixed) or the Attack 3 paired counterfactual.
   - **Non-carrying scout (`rival.rs:138-153`):** Until every `(3..62).step_by(5) × (3..94).step_by(5)` grid cell is charted (`s[704 + cell] != 0.`), `rival::decide` refuses to haul protein or non-critical sugar with its `160` px/s scout; and even after `explore` returns `WAIT`, it *still* falls through to `add`/`cut`/`WAIT` unless `critical` or `close_out`!
4. **What Would Refute the Exploit:**
   - **A proposed defense or valuation change alone cannot refute this exploit.** Refutation requires a **paired evaluation** comparing the Attack 3 intervention against **the exact same opening without the intervention** (identical seeds, seats, and cadence against frozen V1) across Group C (`30000..=30031`, all `mix.rs` variants `0..=3`), reporting **paired outcomes, draws, cue incidence, offline-measured `open[r]` queue-delay ticks (`engine.rs:302-309`: actual worker-ticks stalled with `a.state == 1 && stock[r] > 0 && open[r] > tick && dist < 24 * SCALE`), and scout `load = 4` deliveries**.
   - The exploit is refuted only if a tested policy (or human defender) matches or beats the frozen Attack 3 bot empirically (`>= 45%` win rate, comparable finish times, parity on Role-Reversed Group R).
5. **Observations That Must Stay Private:**
   - Seed `variant` (`0..=3`), unseen flank-pocket site contents (`mix.rs` guarantees opening `view` is bit-identical across all 4 variants), rival's `s[704..6848]` fog mask, rival `desired[i]`, and whether rival `planter_ai::founding` is `V1`, `Mixed`, or `Cargo`.

---

## 3. Role-Reversed Case (Seat, Policy-Role, and Habitat Asymmetry Swaps)

Per `docs/review.md` ("Exploit replay, both seats, frozen opponent, held-out map") and `docs/design.md`, every challenge must pass a **role-reversed test** under paired counterfactuals (comparing Control vs. Intervention on identical seeds, seats, and cadence, reporting paired outcomes, draws, and cue incidence):

1. **Seat & Frame Swap (`seat = 0` vs `seat = 1`):**
   - Currently `44fba3b:prototypes/yard/bridge.rs:21-24` hardcodes `w.view(0)` for browser play, meaning campaign players have *only* ever played `seat = 0` (`(600, 1200), dir = +1`).
   - Every seed in Group R (`40000..=40031`) must be run in **both** `seat = 0` (Left, `dir = +1`) and `seat = 1` (Right, `dir = -1`, mirrored `(3600 - x, 2400 - y)` frame) against the frozen rival in the opposite seat, canceling `tie = seed & 1` alternating tick priority (`engine.rs:380, 441`) and verifying cue legibility in the rotated coordinate frame (`exploration_rotates_with_the_view`, `rival.rs:195-205`).
2. **Attacker ↔ Responder Role Swap (Frozen Challenge-Bot vs Candidate/Human Defender):**
   - Reverse the roles on Group R (`40000..=40031`): freeze a **scripted challenger** executing Attacks 1, 2, or 3 in `seat = 1` (or `seat = 0`), and place the **patched rival or defender** in the opposite seat as the *responder*:
     - **R1 (Countering Attack 1):** Frozen attacker strips a central caterpillar while defender's scout is exploring. Pass criterion for responder: uses the attacker's last visible departure or stale report age, stops adding new workers (noting deployed workers remain in flight) and re-verifies before sending follow-on waves, pivoting to the remaining caterpillar/flank fly; measured by **empty worker trips (`cargo == 0`)** and paired outcome vs. non-intervention baseline (`<= 1.0` mean empty central trip).
     - **R2 (Countering Attack 2):** Frozen attacker pre-stages `3` idle workers and launches for a contested planter (`sites[0]` at `y = 840` or `sites[1]` at `y = 1560`, where `dx ∈ {-90, 0, 90}` varies which is nearer). Because **a committed expedition cannot abort**, the responder's pass criterion applies **pre-dispatch (`s[553] == 0`)** and post-collision: (a) when a `Phase::March` attacker convoy (`v[565] == 2`) is spotted in live fog with a clear lead before the responder commits `34|35`, the responder avoids launching into the lost race and pivots *pre-dispatch* to the opposite planter `1 - i` or Home consolidation; and (b) across all Group R seeds (including unspotted races), keeps `attempts_lost < 15%` without locking out the uncontested second planter.
     - **R3 (Countering Attack 3):** Frozen attacker peels off high-traffic lanes and hauls `load = 4` loads with its scout on `mix.rs` variants `1–3`. Pass criterion for responder: treats `p[13] >= 2.` strictly as a live traffic-density signal (never assuming loaded returners inside `150` px are waiting for pickup) to curtail new central dispatches (letting deployed workers finish), sweeps its own flank earlier, and converts its `160` px/s scout to hauling once `need[0..2]` are mapped; measure actual `open[r]` queue-delay ticks (`engine.rs:302-309`) **offline** in the harness to verify reduced pickup congestion relative to the non-intervention baseline.
3. **Habitat & Starting-Asymmetry Swap:**
   - Run Group R across all four `mix.rs` layouts (`0 = Standard`, `1 = Plum outside`, `2 = Insect outside`, `3 = Both outside`) **plus** an explicit non-mirrored habitat-pressure test fixture (once multi-site/species rules land per `docs/design.md` line 67 and `docs/queue.md` step 4): e.g., placing rich sugar near Seat A and scarce protein / dry window near Seat B, then swapping Seat A and Seat B (`(Seat A, Seat B)` vs `(Seat B, Seat A)`), requiring the responder to recognize its asymmetric pressure from visible terrain alone without privileged state.

---

## 4. Reserved Seed Groups (Disjoint Inventory)

All previously used seeds across `master` (`c8ca138`), `#20` (`44fba3b`), and `#26` (`8d69948`) fall in `0..=4095` (plus `0..=9999` / `0..=249999` in `crates/sim` 1D route trials and `u32::MAX` in one `layout.rs` determinism test):

- **Historical / Contaminated Seeds (DO NOT USE for held-out challenge evaluation):**
  - Campaign (`8d69948:campaign/host.js`, `reel.js`, `practice.json`): `4, 9, 14` (Grass); `7` (Yard 8 & Planters).
  - Backyard & Crew (`44fba3b`): `44` (Learn `½×`), `0..127` (`balance.rs`), `0..255` (`revisit.rs`), `128..255` (`cadence.rs`), `256..383` (`standing.rs`), `820..867` (`crew_study.cjs`).
  - Planter & Variant Studies (`44fba3b`): `320..351`, `512..575` (`planter_study.rs`), `384..511` (`planter_rival.rs`), `640..767` (`mix_study.rs`), `960..967` & `1024..1087` (`adapt.rs`), `2304..2315` & `2400..2431` (`adapt_reserve.rs`), `0..4095` & `u32::MAX` (`layout.rs`, `mix.rs`, `founding.rs` property tests).

### Automated Rust Harness Groups (Headless Simulation & Replay)

All ranges lie in `10000..=999999` (within `World::new`/`World::expedition` `u32` seeds and `8d69948:campaign/tape.js` integer bounds, outside the campaign UI's `seed == 7` chapter check):

| Group | Seed Range | Count (Maps / Seat-Starts) | Intended Ruleset & Purpose |
|---|---:|---:|---|
| **Group A** | `10000..=10031` | 32 maps / 64 starts | **Attack 1** (Stale-Sighting Strip & Ghost-Stock Trap; Backyard & Planters Standard) |
| **Group B** | `20000..=20031` | 32 maps / 64 starts | **Attack 2** (Zero-Gather Planter Intercept & Permanent Lockout; Planters Standard) |
| **Group C** | `30000..=30031` | 32 maps / 64+ starts | **Attack 3** (Crowded-Gate Peel & Midline-Tunnel Flank Pivot; Standard + `mix.rs` variants `0..=3`) |
| **Group R** | `40000..=40031` | 32 maps / 128+ starts | **Role-Reversed Bracket** (Seat `0`/`1` swap, Attacker/Responder swap, `mix.rs` `0..=3` + asymmetric fixtures) |
| **Group D** *(dev only)* | `60000..=60031` | 32 maps | Optional developer/AI tuning scratch band; strictly isolated from Groups A, B, C, R, and H |

### Future Human-Playtest Harness Group (Separate Harness Required)

| Group | Seed Range | Count (Maps / Seat-Starts) | Intended Harness & Purpose |
|---|---:|---:|---|
| **Group H** | `50000..=50031` | 32 maps / 64+ starts | **Blinded Human Held-Out Set** — **Future playtest harness only** (strictly reserved for real human playtests; **never** used for AI tuning or script selection; **cannot** run in the current `8d69948` campaign harness) |

---

## 5. Future Human-Playtest Harness (Group H) & Integrity Rules

1. **Why Group H Is Separated as a Future Harness:**
   - **Current campaign tapes lack pause and seat data:** `Tape` (`8d69948:campaign/tape.js:18, 50`) and `Reel` (`8d69948:campaign/reel.js:59, 100-106`) store only `{ level, bonus, seed, tick, commands }`. There is **no `seat` field** (and `44fba3b:prototypes/yard/bridge.rs:21-24` hardcodes `w.view(0)`), and **no `pause` or simulation-speed history** (`details.paused` and `details.speed` in `8d69948:campaign/host.js:332, 341` exist only in transient UI save state, not in `Tape` or `Reel`). As a result, current campaign tapes cannot audit real-time vs. `Space`-paused cadence or verify `seat = 0`/`1` rotation.
   - **Current yard seed check excludes Group H:** Although `Tape.validate` (`8d69948:campaign/tape.js:24`) permits `0 <= seed <= 999999` for `level >= 4`, the campaign save check in `8d69948:campaign/host.js:117` rejects any save where `item.tape.seed !== chapters[i][4]` (`chapters` hardcodes `seed = 7` for Levels 4 and 5, `host.js:30, 37`), `host.js:316` launches only `chapter[4]` (`7`), and `8d69948:campaign/reel.js:7, 36` rejects any tape where `t.seed !== seeds[t.level]` (`7`).
   - **Required Future Harness Additions:** Before running Group H (`50000..=50031`), a dedicated future playtest harness must add: (a) selectable and recorded `seat` (`0`/`1`), (b) pause/speed/cadence event telemetry alongside `Tape`, and (c) seed/variant parameterization for `50000..=50031` (`mix.rs` `0..=3`) separate from the campaign `seed == 7` gate.
2. **Never Claim Human Results From Scripts:**
   - Headless/automated replays using Attack 1–3 prototypes establish *exploit existence* against a frozen rival only. Human comprehension, cue legibility, input ergonomics, and fun remain unverified until real people play (`docs/review.md`).
3. **Blinded Presentation (Group H `50000..=50031`):**
   - Hide the seed number, `mix.rs` layout variant (`0..=3`), and opponent policy label (e.g., `V1` vs `Mixed` vs `Cargo` vs patched rival) during play and pre-debrief. Assign seat (`0` or `1`) and rival build via randomized Latin-square / counterbalanced schedule per participant.
   - Enforce strict seat-filtered observation (`World::view(seat)`) on the client; never transmit omniscient world state, opponent pantry, opponent `target[]`, or hidden site stocks (`ARCHITECTURE.md`, `44fba3b:parity.rs`).
   - Do not expose scripted hint overlays during the blinded test trial; evaluate whether experienced strategy players discover the first visible cues on their own from normal camera, fog, and ant movement.
4. **Privacy & Input Hygiene:**
   - **Never** obtain, collect, scrape, or upload private player inputs, browser `localStorage` journals (`lawn.expedition.1`), colony names, device identifiers, or unredacted session data (`AGENTS.md`, `8d69948:campaign/README.md`).
   - Only voluntary, explicitly authorized, anonymized replay tapes (`level`, `seed`, `seat`, `commands`, pause/cadence metadata, `checksum`) that contain zero PII and pass deterministic validation may be inspected.
5. **Metrics Recorded Per Match (Future Harness Replay Extraction + Post-Match Debrief):**
   - *Quantitative (from verified future-harness replays):* paired outcome (`1..=5`, including draws `2` and `5`), cue incidence, elapsed seconds, seat (`0`/`1`), decision cadence (orders/min and recorded pause usage), empty worker trips (`cargo == 0` returns / wasted worker-seconds on depleted sites), failed expedition count (`attempts_lost`), daughter deliveries, and time from first visible cue (`v[33]`, `v[40..296]`, `v[565]`) to tactical response.
   - *Qualitative (`docs/review.md` post-match questions):*
     1. *"At the moment you shifted workers or launched/held your planter expedition, what did you see the rival do?"*
     2. *"Could you tell whether a central patch was still stocked or already stripped before sending workers?"*
     3. *"If you lost or drew, why did it happen, and what would you change on a retry?"*
