//! Pure current-seat scout watch-vs-fetch decision module for the #81 three-shelter study (#91).
//!
//! Models the tradeoff between keeping the scout (`id = 0`, `682/128 px/tick`) watching an exposed
//! crossing/shelter (`410 px` radius) and sending it to fetch a known food patch (`2` or `4` units)
//! when workers are committed to shelters. Reads only current-seat public observations via
//! [`ScoutView`] (matching `588f5a2:prototypes/frontier/lib.rs`) without hidden opponent clocks,
//! seeds, opponent plans, or persistent worker IDs, and never interrupts a returning load.
//!
//! Run tests with:
//! ```sh
//! rustfmt --edition 2024 --check prototypes/frontier_scout/*.rs
//! rustc --edition=2024 --test -D warnings prototypes/frontier_scout/lib.rs -o /tmp/frontier-scout-test && /tmp/frontier-scout-test
//! ```

pub type Pixel = (i32, i32);

pub const BOARD_WIDTH: i32 = 3600;
pub const BOARD_HEIGHT: i32 = 2400;
pub const CLAMP_MIN_X: i32 = 8;
pub const CLAMP_MAX_X: i32 = 3592;
pub const CLAMP_MIN_Y: i32 = 8;
pub const CLAMP_MAX_Y: i32 = 2392;

pub const SCALE: i32 = 128;
pub const SCOUT_STEP_SUBPX: i32 = 160 * SCALE / 30; // 682 subpx/tick (~5.328 px/tick)
pub const WORKER_NOMINAL_STEP_SUBPX: i32 = 460; // ~3.594 px/tick (`labor.rs` unloaded travel)
pub const WORKER_MIN_STEP_SUBPX: i32 = 104 * SCALE / 30; // 443 subpx/tick (worker id 5)
pub const WORKER_MAX_STEP_SUBPX: i32 = 112 * SCALE / 30; // 477 subpx/tick (worker id 4)

pub const SIGHT_CELL_QPX: i32 = 150;
pub const HOME_RADIUS_PX: i32 = 375;
pub const SCOUT_RADIUS_PX: i32 = 410;
pub const WORKER_RADIUS_PX: i32 = 155;
pub const FOOD_SNAP_RADIUS_PX: i32 = 72;
pub const VISIT_RADIUS_PX: i32 = 90;

pub const ORDER_CADENCE: u32 = 60;
pub const DUSK_TICK: u32 = 9000;
pub const HATCH_TICKS: u32 = 360;
pub const START_SUGAR: u32 = 8;
pub const START_PROTEIN: u32 = 6;
pub const TARGET_POINTS: u32 = 2;
pub const UPKEEP_NUM: u32 = 7;
pub const UPKEEP_DEN: u32 = 900;
pub const STARVE_TICKS: u32 = 600;
pub const WORKERS_MASK: u8 = 0b0011_1111;

const APPROACH_WATCH_RADIUS_PX: i32 = 260;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum WorkerOrder {
    #[default]
    Food,
    Returning,
    Site(usize),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum FoodKind {
    Sugar,
    Protein,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Patch {
    pub pos: Pixel,
    /// `0` = clover (sugar, 2/trip), `1` = plum (sugar, 4/trip),
    /// `2` = fly (protein, 2/trip), `3` = caterpillar (protein, 4/trip).
    pub kind: u32,
    pub stock: u32,
    pub last: u32,
}

impl Patch {
    pub fn food_kind(self) -> FoodKind {
        if self.kind / 2 == 0 {
            FoodKind::Sugar
        } else {
            FoodKind::Protein
        }
    }

    pub fn load_cap(self) -> u32 {
        if self.kind.is_multiple_of(2) { 2 } else { 4 }
    }

    pub fn expected_load(self) -> u32 {
        self.stock.min(self.load_cap())
    }
}

/// Public current-seat observation DTO matching `588f5a2:prototypes/frontier/lib.rs:View`.
/// Contains zero opponent clocks, seed, opponent plans, or persistent worker IDs.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ScoutView {
    pub tick: u32,
    pub seat: usize,
    pub home: Pixel,
    pub scout: Pixel,
    pub scout_loaded: bool,
    pub scout_busy: bool,
    pub scout_returning: bool,
    pub workers: [Pixel; 6],
    pub loaded: [bool; 6],
    pub orders: [WorkerOrder; 6],
    pub food: [u32; 2],
    pub patches: [Option<Patch>; 16],
    pub targets: [u8; 16],
    pub sites: [Pixel; 3],
    pub charted: [bool; 3],
    pub visible: [bool; 3],
    pub residents: [u8; 3],
    pub paid: [bool; 3],
    pub ticks: [u16; 3],
    pub nurse: [u8; 3],
    /// Visible rival surface ants only (`slot 0` = scout, `slots 1..=6` = packed workers).
    pub enemy: [Option<Pixel>; 7],
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum LegalCmd {
    Wait,
    Scout(Pixel),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum WatchReason {
    UnchartedSite,
    ActiveBroodExposed,
    ContestedCrossingExposed,
    HoldCoverage,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum FetchReason {
    SugarSurvival,
    LastAffordableBroodSlot,
    NoReturningCarrier,
    BroodShortfallCommitted,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum DeferReason {
    OffCadenceOrDusk,
    ReturningLoad,
    AlreadyEnRoute,
    WaitForReturningCarrier,
    WorkersGathering,
    NoActionableGoal,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct WatchChoice {
    pub site: usize,
    pub pos: Pixel,
    pub reason: WatchReason,
    pub on_station: bool,
    pub value: i32,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct FetchChoice {
    pub patch_index: usize,
    pub pos: Pixel,
    pub kind: FoodKind,
    pub expected_load: u32,
    pub outbound_ticks: u32,
    pub return_ticks: u32,
    pub round_trip_ticks: u32,
    pub delivery_tick: u32,
    pub earliest_spend_slot: u32,
    /// Pure travel + hatch-time feasibility (`earliest_spend_slot + HATCH_TICKS <= DUSK_TICK`).
    pub dusk_travel_feasible: bool,
    /// Projected sugar stock at `earliest_spend_slot` after deterministic upkeep drains.
    pub projected_sugar_at_slot: u32,
    /// Projected protein stock at `earliest_spend_slot`.
    pub projected_protein_at_slot: u32,
    /// Unpaid shelter that has `>= 2` eligible `Order::Site` workers arrived by `earliest_spend_slot`.
    pub eligible_staffed_site: Option<usize>,
    /// True only when travel window, sugar/protein costs after upkeep, and unpaid shelter staffing
    /// all hold at `earliest_spend_slot`.
    pub affordable_at_slot: bool,
    pub last_affordable_slot: bool,
    pub coverage_gap_ticks: u32,
    pub patch_age_ticks: u32,
    pub reason: FetchReason,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ScoutDecision {
    Watch(WatchChoice),
    Fetch(FetchChoice),
    Defer(DeferReason),
}

impl ScoutDecision {
    pub fn to_cmd(self, view: &ScoutView) -> LegalCmd {
        // Hard invariant: never interrupt a returning or loaded scout.
        if view.scout_returning || view.scout_loaded {
            return LegalCmd::Wait;
        }
        match self {
            Self::Watch(w) => {
                // Only `Wait` when the scout is already idle on station; if `scout_busy` is true,
                // emit `Cmd::Scout(w.pos)` to cancel any incompatible outbound route.
                if !view.scout_busy && (w.on_station || clamp_scout(w.pos) == view.scout) {
                    LegalCmd::Wait
                } else {
                    LegalCmd::Scout(clamp_scout(w.pos))
                }
            }
            Self::Fetch(f) => LegalCmd::Scout(clamp_scout(f.pos)),
            Self::Defer(_) => LegalCmd::Wait,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ScoutConfig {
    /// Maximum patch observation age (ticks) tolerated when leaving an exposed watch.
    pub max_patch_age_exposed: u32,
    /// Maximum patch observation age (ticks) tolerated when no crossing is exposed.
    pub max_patch_age_unexposed: u32,
    /// Memory TTL (ticks) for enemy contacts near each shelter (matches `policy.rs` `180`).
    pub contact_memory_ticks: u32,
    /// Sugar stock floor that triggers urgent survival fetch when workers cannot cover upkeep.
    pub sugar_safety_floor: u32,
    /// Extra sugar buffer (ticks beyond scout round trip) before starvation forces a fetch.
    pub sugar_safety_buffer_ticks: u32,
    /// Maximum `idle` workers for scout protein assistance when no exposed watch blocks.
    pub max_idle_for_protein_assist: u8,
}

impl Default for ScoutConfig {
    fn default() -> Self {
        Self {
            max_patch_age_exposed: 360,
            max_patch_age_unexposed: 900,
            contact_memory_ticks: 180,
            sugar_safety_floor: 5,
            sugar_safety_buffer_ticks: 180,
            max_idle_for_protein_assist: 1,
        }
    }
}

/// Short-horizon public-only memory. Never stores worker IDs, enemy clocks, or seed.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct ScoutMemory {
    pub destination: Option<Pixel>,
    pub last_visit: [u32; 3],
    pub recent_contacts: [(u8, u32); 3],
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ScoutAnalysis {
    pub decision: ScoutDecision,
    pub bills_needed: u32,
    pub sugar_shortfall: u32,
    pub protein_shortfall: u32,
    pub idle_workers: u8,
    pub returning_workers: u8,
    pub min_returning_eta_ticks: Option<u32>,
    pub exposed_sites: [bool; 3],
    pub best_watch: Option<WatchChoice>,
    pub best_fetch: Option<FetchChoice>,
}

pub fn clamp_scout((x, y): Pixel) -> Pixel {
    (
        x.clamp(CLAMP_MIN_X, CLAMP_MAX_X),
        y.clamp(CLAMP_MIN_Y, CLAMP_MAX_Y),
    )
}

fn precise((x, y): Pixel) -> (i32, i32) {
    (x * SCALE, y * SCALE)
}

fn subpx_dist(a: (i32, i32), b: (i32, i32)) -> i32 {
    ((i64::from(a.0 - b.0).pow(2) + i64::from(a.1 - b.1).pow(2)) as u64).isqrt() as i32
}

pub fn pixel_dist(a: Pixel, b: Pixel) -> i32 {
    ((i64::from(a.0 - b.0).pow(2) + i64::from(a.1 - b.1).pow(2)) as u64).isqrt() as i32
}

/// Exact integer fixed-point step (`subpx/tick`) for ant `id` (`0` = scout, `1..=6` = workers)
/// matching `588f5a2:prototypes/frontier/world.rs:48-52` (`Ant::walk`).
pub fn ant_step_subpx(id: usize) -> i32 {
    let speed = if id == 0 {
        160
    } else {
        assert!((1..=6).contains(&id), "worker id must be 1..=6");
        104 + (id as i32 % 5) * 2
    };
    speed * SCALE / 30
}

/// Exact inbound laden step (`subpx/tick`) for worker slot `worker_index` (`0..6`, `id = index + 1`).
pub fn worker_step_subpx(worker_index: usize) -> i32 {
    assert!(worker_index < 6, "worker index must be 0..6");
    ant_step_subpx(worker_index + 1)
}

/// Exact integer fixed-point walk duration matching `588f5a2:prototypes/frontier/world.rs:Ant::walk`
/// (`step = 682` for scout, `worker_step_subpx(j)` for laden workers). Always at least `1` tick.
pub fn walk_ticks(from: Pixel, to: Pixel, step_subpx: i32) -> u32 {
    assert!(step_subpx > 0);
    let mut pos = precise(from);
    let goal = precise(to);
    let mut ticks = 0_u32;
    loop {
        ticks += 1;
        let len = subpx_dist(pos, goal);
        if len <= step_subpx {
            return ticks;
        }
        pos.0 += (goal.0 - pos.0) * step_subpx / len;
        pos.1 += (goal.1 - pos.1) * step_subpx / len;
    }
}

/// Exact unloaded shelter deployment duration matching `588f5a2:prototypes/frontier/labor.rs:190-204`
/// (`STEP = 460`, ceiling distance `(d2 - 1).isqrt() + 1`).
pub fn labor_walk_ticks(from: Pixel, to: Pixel) -> u32 {
    let mut pos = precise(from);
    let goal = precise(to);
    let mut ticks = 0_u32;
    while pos != goal {
        ticks += 1;
        let dx = goal.0 - pos.0;
        let dy = goal.1 - pos.1;
        let d2 = (i64::from(dx).pow(2) + i64::from(dy).pow(2)) as u64;
        if d2 <= (WORKER_NOMINAL_STEP_SUBPX * WORKER_NOMINAL_STEP_SUBPX) as u64 {
            return ticks;
        }
        let len = (d2 - 1).isqrt() as i32 + 1;
        pos.0 += dx * WORKER_NOMINAL_STEP_SUBPX / len;
        pos.1 += dy * WORKER_NOMINAL_STEP_SUBPX / len;
    }
    ticks
}

/// Exact sugar upkeep drains occurring strictly after `from_tick` and up to `to_tick` inclusive
/// (i.e. before `Cmd::Start` is evaluated at `to_tick`), matching `world.rs:248-251`.
pub fn upkeep_drains(from_tick: u32, to_tick: u32) -> u32 {
    if to_tick <= from_tick {
        return 0;
    }
    let end = u64::from(UPKEEP_NUM) * u64::from(to_tick) / u64::from(UPKEEP_DEN);
    let start = u64::from(UPKEEP_NUM) * u64::from(from_tick) / u64::from(UPKEEP_DEN);
    (end - start) as u32
}

/// Projects `(sugar, protein)` at `slot_tick` given an observed delivery of `(kind, amount)` at
/// `delivery_tick <= slot_tick`, keeping unknown returning-worker cargo unknown.
pub fn projected_food_at_slot(
    view: &ScoutView,
    delivery_tick: u32,
    slot_tick: u32,
    kind: FoodKind,
    amount: u32,
) -> (u32, u32) {
    let drains_before = upkeep_drains(view.tick, delivery_tick);
    let drains_after = upkeep_drains(delivery_tick, slot_tick);
    let sugar_at_delivery = view.food[0].saturating_sub(drains_before)
        + if kind == FoodKind::Sugar { amount } else { 0 };
    let sugar = sugar_at_delivery.saturating_sub(drains_after);
    let protein = view.food[1] + if kind == FoodKind::Protein { amount } else { 0 };
    (sugar, protein)
}

/// Returns the first unpaid shelter (in seat-symmetric `home_site_order`) with `>= 2` eligible
/// `Order::Site(site)` workers arrived at `view.sites[site]` by `slot_tick`.
pub fn eligible_staffed_site_at(view: &ScoutView, slot_tick: u32) -> Option<usize> {
    let horizon = slot_tick.saturating_sub(view.tick);
    for site in home_site_order(view.home) {
        if view.paid[site] {
            continue;
        }
        let mut count = 0_u8;
        for j in 0..6 {
            if view.orders[j] != WorkerOrder::Site(site) {
                continue;
            }
            let arrival_ticks = if !view.loaded[j] {
                if view.workers[j] == view.sites[site] {
                    0
                } else {
                    labor_walk_ticks(view.workers[j], view.sites[site])
                }
            } else {
                let to_home = walk_ticks(view.workers[j], view.home, worker_step_subpx(j));
                let home_to_site = if view.home == view.sites[site] {
                    0
                } else {
                    labor_walk_ticks(view.home, view.sites[site])
                };
                to_home + home_to_site
            };
            if arrival_ticks <= horizon {
                count += 1;
            }
        }
        if count >= 2 {
            return Some(site);
        }
    }
    None
}

pub fn scout_round_trip_ticks(scout: Pixel, patch: Pixel, home: Pixel) -> (u32, u32, u32) {
    let clamped_patch = clamp_scout(patch);
    let outbound = walk_ticks(scout, clamped_patch, SCOUT_STEP_SUBPX);
    let return_leg = walk_ticks(clamped_patch, home, SCOUT_STEP_SUBPX);
    (outbound, return_leg, outbound + return_leg)
}

/// Earliest `60`-tick command slot at which food delivered on `delivery_tick` can fund `Cmd::Start`.
/// In `588f5a2:world.rs:414-438`, `issue` runs before `tick += 1` and `advance`, so a delivery
/// completing on `delivery_tick <= 60 * k` is available at `view.tick == 60 * k`.
pub fn earliest_spend_slot(delivery_tick: u32) -> u32 {
    delivery_tick.div_ceil(ORDER_CADENCE) * ORDER_CADENCE
}

/// Exact Yard half-cell visibility test (`588f5a2:vision.rs:Sight::sources`).
pub fn sight_disc_covers(observer: Pixel, radius_px: i32, target: Pixel) -> bool {
    if !(0..BOARD_WIDTH).contains(&observer.0) || !(0..BOARD_HEIGHT).contains(&observer.1) {
        return false;
    }
    if !(0..BOARD_WIDTH).contains(&target.0) || !(0..BOARD_HEIGHT).contains(&target.1) {
        return false;
    }
    let tx = 4 * target.0 / SIGHT_CELL_QPX * SIGHT_CELL_QPX + SIGHT_CELL_QPX / 2;
    let ty = 4 * target.1 / SIGHT_CELL_QPX * SIGHT_CELL_QPX + SIGHT_CELL_QPX / 2;
    let dx = 4 * observer.0 - tx;
    let dy = 4 * observer.1 - ty;
    dx * dx + dy * dy <= (4 * radius_px).pow(2)
}

/// True when `home` (`375 px`) or at least one active non-nurse surface worker (`155 px`) covers
/// `target`. Uses only `ScoutView` positions/orders/nurse flags without persistent worker IDs.
pub fn non_scout_covers(view: &ScoutView, target: Pixel) -> bool {
    if sight_disc_covers(view.home, HOME_RADIUS_PX, target) {
        return true;
    }
    for j in 0..6 {
        let worker_id = (j + 1) as u8;
        if view.nurse.contains(&worker_id) {
            continue;
        }
        // In `world.rs:337-340`, a food worker resting at home does not contribute field sight.
        if view.orders[j] == WorkerOrder::Food && !view.loaded[j] && view.workers[j] == view.home {
            continue;
        }
        if sight_disc_covers(view.workers[j], WORKER_RADIUS_PX, target) {
            return true;
        }
    }
    false
}

/// Exact seat-symmetric coordinate tie-breaker (`world.rs:309-310`).
fn seat_pos_key(pos: Pixel, seat: usize) -> (i32, i32) {
    let sign = if seat == 0 { 1 } else { -1 };
    (pos.0 * sign, pos.1 * sign)
}

fn home_site_order(home: Pixel) -> [usize; 3] {
    if home.1 <= BOARD_HEIGHT / 2 {
        [0, 1, 2]
    } else {
        [2, 1, 0]
    }
}

/// Updates short-horizon `ScoutMemory` strictly from `ScoutView` (no persistent worker IDs).
pub fn observe_scout(view: &ScoutView, memory: &mut ScoutMemory, cfg: &ScoutConfig) {
    if !view.scout_busy || view.scout_returning {
        memory.destination = None;
    }
    for (i, &site_pos) in view.sites.iter().enumerate() {
        if pixel_dist(view.scout, site_pos) < VISIT_RADIUS_PX {
            memory.last_visit[i] = view.tick;
        }
    }
    let mut seen = [0_u8; 3];
    for &ant in view.enemy[1..].iter().flatten() {
        let nearest = (0..3)
            .min_by_key(|&i| pixel_dist(ant, view.sites[i]))
            .unwrap();
        if pixel_dist(ant, view.sites[nearest]) <= APPROACH_WATCH_RADIUS_PX {
            seen[nearest] = seen[nearest].saturating_add(1);
        }
    }
    for (i, entry) in memory.recent_contacts.iter_mut().enumerate() {
        if seen[i] > 0 {
            *entry = (seen[i], view.tick);
        } else if view.tick >= entry.1.saturating_add(cfg.contact_memory_ticks) {
            *entry = (0, 0);
        }
    }
}

fn count_visible_enemies_near(view: &ScoutView, site_pos: Pixel) -> u8 {
    view.enemy[1..]
        .iter()
        .flatten()
        .filter(|&&ant| pixel_dist(ant, site_pos) <= APPROACH_WATCH_RADIUS_PX)
        .count() as u8
}

fn evaluate_watch(
    view: &ScoutView,
    memory: &ScoutMemory,
    exposed_sites: [bool; 3],
    sugar_critical: bool,
) -> Option<WatchChoice> {
    let order = home_site_order(view.home);
    if !sugar_critical && let Some(site) = order.into_iter().find(|&i| !view.charted[i]) {
        let pos = view.sites[site];
        return Some(WatchChoice {
            site,
            pos,
            reason: WatchReason::UnchartedSite,
            on_station: pixel_dist(view.scout, pos) < VISIT_RADIUS_PX,
            value: 320,
        });
    }

    let mut best: Option<((i32, i32), WatchChoice)> = None;
    for (rank, &site) in order.iter().enumerate() {
        let pos = view.sites[site];
        let exposed = exposed_sites[site];
        let active_brood = view.paid[site] && u32::from(view.ticks[site]) < HATCH_TICKS;
        let live_contacts = count_visible_enemies_near(view, pos);
        let mem_contacts = memory.recent_contacts[site].0;
        let pressure = live_contacts.max(mem_contacts);
        let residents = view.residents[site].count_ones() as i32;
        let scout_covering = sight_disc_covers(view.scout, SCOUT_RADIUS_PX, pos);

        // Only value watching sites that are either exposed or actively contested/funded.
        if !exposed && !active_brood && pressure == 0 {
            continue;
        }
        let mut value = 0_i32;
        if exposed {
            value += 140;
        }
        if active_brood {
            // Near-hatch paid broods deserve stronger surveillance protection.
            value += 160 + i32::from(view.ticks[site]) / 3;
        }
        if pressure > 0 {
            value += 180 + i32::from(pressure) * 40;
        }
        if residents > 0 && exposed {
            value += 60;
        }
        if scout_covering && exposed {
            value += 50;
        }
        if !exposed {
            value -= 120;
        }
        if value <= 0 {
            continue;
        }
        let reason = if active_brood && exposed {
            WatchReason::ActiveBroodExposed
        } else if pressure > 0 && exposed {
            WatchReason::ContestedCrossingExposed
        } else {
            WatchReason::HoldCoverage
        };
        let choice = WatchChoice {
            site,
            pos,
            reason,
            on_station: scout_covering && pixel_dist(view.scout, pos) < VISIT_RADIUS_PX,
            value,
        };
        let key = (value, -(rank as i32));
        if best.as_ref().is_none_or(|(bk, _)| key > *bk) {
            best = Some((key, choice));
        }
    }
    best.map(|(_, c)| c)
}

#[allow(clippy::too_many_arguments)]
fn evaluate_fetch(
    view: &ScoutView,
    cfg: &ScoutConfig,
    watch: Option<WatchChoice>,
    sugar_critical: bool,
    sugar_shortfall: u32,
    protein_shortfall: u32,
    bills_needed: u32,
    idle_workers: u8,
    returning_workers: u8,
    min_returning_eta: Option<u32>,
) -> Option<FetchChoice> {
    let want_sugar = sugar_critical || (sugar_shortfall > 0 && idle_workers == 0);
    let want_protein = bills_needed > 0
        && protein_shortfall > 0
        && idle_workers <= cfg.max_idle_for_protein_assist;
    if !want_sugar && !want_protein {
        return None;
    }

    let watch_exposed = watch.is_some_and(|w| exposed_check(view, w.site));
    let max_age = if watch_exposed {
        cfg.max_patch_age_exposed
    } else {
        cfg.max_patch_age_unexposed
    };

    #[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
    struct FetchRank {
        priority_tier: u8,
        spend_slot: u32,
        effective_trip_ticks: u32,
        neg_expected_load: i32,
        age_ticks: u32,
        seat_pos: (i32, i32),
    }

    let mut candidates: Vec<(FetchRank, FetchChoice)> = Vec::new();
    for (idx, patch_opt) in view.patches.iter().enumerate() {
        let Some(patch) = *patch_opt else {
            continue;
        };
        if patch.stock == 0 || view.sites.contains(&patch.pos) {
            continue;
        }
        let age = view.tick.saturating_sub(patch.last);
        if age > max_age {
            continue;
        }
        let kind = patch.food_kind();
        let allowed = match kind {
            FoodKind::Sugar => want_sugar,
            FoodKind::Protein => want_protein,
        };
        if !allowed {
            continue;
        }

        let (outbound_ticks, return_ticks, round_trip_ticks) =
            scout_round_trip_ticks(view.scout, patch.pos, view.home);
        let delivery_tick = view.tick + round_trip_ticks;
        let spend_slot = earliest_spend_slot(delivery_tick);
        let dusk_travel_feasible = spend_slot + HATCH_TICKS <= DUSK_TICK;

        // If sugar is not critical, fetching food that cannot reach a hatch before dusk is futile.
        let is_survival_sugar = sugar_critical && kind == FoodKind::Sugar;
        if !is_survival_sugar && !dusk_travel_feasible {
            continue;
        }
        if is_survival_sugar && delivery_tick >= DUSK_TICK {
            continue;
        }

        let expected_load = patch.expected_load();
        let (projected_sugar_at_slot, projected_protein_at_slot) =
            projected_food_at_slot(view, delivery_tick, spend_slot, kind, expected_load);
        let eligible_staffed_site = eligible_staffed_site_at(view, spend_slot);
        let affordable_at_slot = dusk_travel_feasible
            && projected_sugar_at_slot >= START_SUGAR
            && projected_protein_at_slot >= START_PROTEIN
            && eligible_staffed_site.is_some();

        let next_delivery = view.tick + ORDER_CADENCE + round_trip_ticks;
        let next_slot_spend = earliest_spend_slot(next_delivery);
        let next_dusk_travel_feasible = next_slot_spend + HATCH_TICKS <= DUSK_TICK;
        let (next_sugar, next_protein) =
            projected_food_at_slot(view, next_delivery, next_slot_spend, kind, expected_load);
        let next_affordable = next_dusk_travel_feasible
            && next_sugar >= START_SUGAR
            && next_protein >= START_PROTEIN
            && eligible_staffed_site_at(view, next_slot_spend).is_some();

        // If this is the final travel window before dusk and the known pantry + delivery +
        // staffing still cannot afford a hatch (with no returning carriers to bridge a gap),
        // do not claim an affordable slot or abandon watch for a futile brood fetch.
        if !is_survival_sugar
            && !affordable_at_slot
            && !next_dusk_travel_feasible
            && returning_workers == 0
        {
            continue;
        }

        let last_affordable_slot = !is_survival_sugar && affordable_at_slot && !next_affordable;

        let coverage_gap_ticks = if let Some(w) = watch {
            let return_to_watch = walk_ticks(view.home, w.pos, SCOUT_STEP_SUBPX);
            (spend_slot.saturating_sub(view.tick)) + return_to_watch
        } else {
            0
        };

        let reason = if is_survival_sugar {
            FetchReason::SugarSurvival
        } else if last_affordable_slot {
            FetchReason::LastAffordableBroodSlot
        } else if returning_workers == 0 {
            FetchReason::NoReturningCarrier
        } else {
            FetchReason::BroodShortfallCommitted
        };

        // Survival sugar outranks brood-only fetches; then prefer trips that actually reach
        // brood affordability before dusk (`affordable_at_slot`), then protein-shortfall trips,
        // then remaining fetches; within a tier prefer earliest spend slot, lower congestion
        // (`targets[idx]`), fewer round-trip ticks, larger load, and mirror-safe pos.
        let priority_tier = if is_survival_sugar {
            0
        } else if affordable_at_slot {
            1
        } else if kind == FoodKind::Protein && protein_shortfall > 0 {
            2
        } else {
            3
        };
        let congestion = u32::from(view.targets[idx]);
        // When two patches hit the same 60-tick spend slot, prefer fresher sightings, larger
        // loads, less worker contention, and shorter trips.
        let key = FetchRank {
            priority_tier,
            spend_slot,
            effective_trip_ticks: round_trip_ticks + congestion * 25,
            neg_expected_load: -(expected_load as i32),
            age_ticks: age,
            seat_pos: seat_pos_key(patch.pos, view.seat),
        };

        let choice = FetchChoice {
            patch_index: idx,
            pos: patch.pos,
            kind,
            expected_load,
            outbound_ticks,
            return_ticks,
            round_trip_ticks,
            delivery_tick,
            earliest_spend_slot: spend_slot,
            dusk_travel_feasible,
            projected_sugar_at_slot,
            projected_protein_at_slot,
            eligible_staffed_site,
            affordable_at_slot,
            last_affordable_slot,
            coverage_gap_ticks,
            patch_age_ticks: age,
            reason,
        };
        candidates.push((key, choice));
    }

    let (_, best) = candidates.into_iter().min_by_key(|(k, _)| *k)?;

    // Suppress fetch if a returning carrier will settle on or before the next order slot (`<= 60`)
    // and we are neither facing immediate starvation nor at the last affordable slot for a brood.
    let returning_soon = min_returning_eta.is_some_and(|eta| eta <= ORDER_CADENCE);
    if returning_soon && !sugar_critical && !best.last_affordable_slot {
        return None;
    }

    Some(best)
}

fn exposed_check(view: &ScoutView, site: usize) -> bool {
    !non_scout_covers(view, view.sites[site])
}

fn watch_or_en_route(view: &ScoutView, memory: &ScoutMemory, watch: WatchChoice) -> ScoutDecision {
    if view.scout_busy && memory.destination == Some(clamp_scout(watch.pos)) {
        ScoutDecision::Defer(DeferReason::AlreadyEnRoute)
    } else {
        ScoutDecision::Watch(watch)
    }
}

fn fetch_or_en_route(view: &ScoutView, memory: &ScoutMemory, fetch: FetchChoice) -> ScoutDecision {
    if view.scout_busy && memory.destination == Some(clamp_scout(fetch.pos)) {
        ScoutDecision::Defer(DeferReason::AlreadyEnRoute)
    } else {
        ScoutDecision::Fetch(fetch)
    }
}

/// Core deterministic function returning `Watch`, `Fetch`, or `Defer` (plus structured metrics).
/// Reads only current-seat public observations; never inspects hidden opponent state or IDs.
pub fn analyze_scout(view: &ScoutView, memory: &ScoutMemory, cfg: &ScoutConfig) -> ScoutAnalysis {
    let mut assigned = [0_u8; 3];
    for &order in &view.orders {
        if let WorkerOrder::Site(i) = order
            && i < 3
        {
            assigned[i] += 1;
        }
    }
    let idle_workers = 6_u8.saturating_sub(assigned.iter().sum());

    let mut returning_workers = 0_u8;
    let mut min_returning_eta: Option<u32> = None;
    for j in 0..6 {
        if view.loaded[j] {
            returning_workers += 1;
            let eta = walk_ticks(view.workers[j], view.home, worker_step_subpx(j));
            min_returning_eta = Some(min_returning_eta.map_or(eta, |cur| cur.min(eta)));
        }
    }

    let paid_count = view.paid.iter().filter(|&&p| p).count() as u32;
    let bills_needed = TARGET_POINTS.saturating_sub(paid_count);
    let next_sugar_bill = if bills_needed > 0 { START_SUGAR } else { 0 };
    let next_protein_bill = if bills_needed > 0 { START_PROTEIN } else { 0 };
    let sugar_shortfall = next_sugar_bill.saturating_sub(view.food[0]);
    let protein_shortfall = next_protein_bill.saturating_sub(view.food[1]);

    // Estimate ticks of sugar remaining before hitting 0 (plus starvation threshold).
    let sugar_ticks_left = view.food[0].saturating_mul(UPKEEP_DEN) / UPKEEP_NUM;
    let no_sugar_income = idle_workers == 0 && returning_workers == 0;
    let sugar_critical = view.food[0] <= cfg.sugar_safety_floor
        || (no_sugar_income
            && view.tick + sugar_ticks_left < DUSK_TICK
            && sugar_ticks_left <= cfg.sugar_safety_buffer_ticks + 120);

    let exposed_sites = [0, 1, 2].map(|i| exposed_check(view, i));
    let best_watch = evaluate_watch(view, memory, exposed_sites, sugar_critical);
    let best_fetch = evaluate_fetch(
        view,
        cfg,
        best_watch,
        sugar_critical,
        sugar_shortfall,
        protein_shortfall,
        bills_needed,
        idle_workers,
        returning_workers,
        min_returning_eta,
    );

    let decision = if !view.tick.is_multiple_of(ORDER_CADENCE) || view.tick >= DUSK_TICK {
        ScoutDecision::Defer(DeferReason::OffCadenceOrDusk)
    } else if view.scout_returning || view.scout_loaded {
        // Hard invariant: never interrupt a returning scout load.
        ScoutDecision::Defer(DeferReason::ReturningLoad)
    } else if let Some(fetch) = best_fetch {
        if fetch.reason == FetchReason::SugarSurvival {
            fetch_or_en_route(view, memory, fetch)
        } else if let Some(watch) = best_watch {
            // Uncharted sites take priority unless this is the last affordable brood trip.
            if watch.reason == WatchReason::UnchartedSite && !fetch.last_affordable_slot {
                watch_or_en_route(view, memory, watch)
            } else if !fetch.last_affordable_slot
                && exposed_sites[watch.site]
                && watch.value >= 340
                && idle_workers > 0
            {
                // Holding an exposed contested/near-hatch crossing beats assisting when a worker
                // still remains uncommitted on food.
                watch_or_en_route(view, memory, watch)
            } else if !fetch.affordable_at_slot && !fetch.dusk_travel_feasible {
                watch_or_en_route(view, memory, watch)
            } else {
                fetch_or_en_route(view, memory, fetch)
            }
        } else {
            fetch_or_en_route(view, memory, fetch)
        }
    } else if let Some(watch) = best_watch {
        watch_or_en_route(view, memory, watch)
    } else if min_returning_eta.is_some_and(|eta| eta <= ORDER_CADENCE)
        && (sugar_shortfall > 0 || protein_shortfall > 0)
    {
        ScoutDecision::Defer(DeferReason::WaitForReturningCarrier)
    } else if idle_workers > cfg.max_idle_for_protein_assist && protein_shortfall > 0 {
        ScoutDecision::Defer(DeferReason::WorkersGathering)
    } else {
        ScoutDecision::Defer(DeferReason::NoActionableGoal)
    };

    ScoutAnalysis {
        decision,
        bills_needed,
        sugar_shortfall,
        protein_shortfall,
        idle_workers,
        returning_workers,
        min_returning_eta_ticks: min_returning_eta,
        exposed_sites,
        best_watch,
        best_fetch,
    }
}

pub fn decide_scout(
    view: &ScoutView,
    memory: &mut ScoutMemory,
    cfg: &ScoutConfig,
) -> ScoutDecision {
    observe_scout(view, memory, cfg);
    let decision = analyze_scout(view, memory, cfg).decision;
    if let LegalCmd::Scout(dst) = decision.to_cmd(view) {
        memory.destination = Some(dst);
    }
    decision
}

pub fn decide_scout_stateless(view: &ScoutView, cfg: &ScoutConfig) -> ScoutDecision {
    analyze_scout(view, &ScoutMemory::default(), cfg).decision
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Valid `roaming.rs` patch locations for NW home `(600, 690)`:
    /// - Clover (`kind=0`): `home + (280, 0) = (880, 690)` (inside `HOME_RADIUS_PX = 375`).
    /// - Fly (`kind=2`): `home + (515, 325) = (1115, 1015)`, `home + (620, 0) = (1220, 690)`
    ///   (`(1219, 690)` within `±20` jitter), and reflected south fly `(1115, 1385)`.
    /// - Front caterpillar (`kind=3`): `(1800, 530)` (within `110 px` of North `(1800, 640)`)
    ///   and `(1660, 1200)` (within `140 px` of Center `(1800, 1200)`).
    const NW_CLOVER: Pixel = (880, 690);
    const NW_FLY: Pixel = (1115, 1015);
    const NW_FLY_EAST: Pixel = (1226, 690);
    const SW_FLY: Pixel = (1115, 1385);
    const FRONT_NORTH_CAT: Pixel = (1800, 530);
    const FRONT_CENTER_CAT: Pixel = (1660, 1200);

    fn active_seat_sees(v: &ScoutView, target: Pixel) -> bool {
        if sight_disc_covers(v.home, HOME_RADIUS_PX, target) {
            return true;
        }
        if sight_disc_covers(v.scout, SCOUT_RADIUS_PX, target) {
            return true;
        }
        for j in 0..6 {
            let worker_id = (j + 1) as u8;
            if v.nurse.contains(&worker_id) {
                continue;
            }
            if v.orders[j] == WorkerOrder::Food && !v.loaded[j] && v.workers[j] == v.home {
                continue;
            }
            if sight_disc_covers(v.workers[j], WORKER_RADIUS_PX, target) {
                return true;
            }
        }
        false
    }

    fn assert_valid_view(v: &ScoutView) {
        assert!(v.seat < 2);
        assert!(
            v.home == (600, 690)
                || v.home == (600, 1710)
                || v.home == (3000, 690)
                || v.home == (3000, 1710)
        );
        let valid_d = [360, 560, 760].iter().any(|&d| {
            let expected = if v.sites[0].1 < v.sites[2].1 {
                [(1800, 1200 - d), (1800, 1200), (1800, 1200 + d)]
            } else {
                [(1800, 1200 + d), (1800, 1200), (1800, 1200 - d)]
            };
            v.sites == expected
        });
        assert!(valid_d, "sites {:?} must match vision::sites(d)", v.sites);

        if v.scout_loaded {
            assert!(v.scout_returning);
        }
        if v.scout_returning {
            assert!(v.scout_busy);
        }

        // Exact residents mask check (`labor.rs:209-220`).
        let mut expected_res = [0_u8; 3];
        for j in 0..6 {
            if let WorkerOrder::Site(s) = v.orders[j]
                && s < 3
                && !v.loaded[j]
                && v.workers[j] == v.sites[s]
            {
                expected_res[s] |= 1 << j;
            }
        }
        assert_eq!(
            v.residents, expected_res,
            "residents mask mismatch: got {:?}, expected {:?}",
            v.residents, expected_res
        );

        // Exact nurse mask check (`nursery.rs:390-398`).
        for s in 0..3 {
            if v.paid[s] && u32::from(v.ticks[s]) < HATCH_TICKS && v.residents[s].count_ones() >= 2
            {
                let id = v.nurse[s];
                assert!(
                    (1..=6).contains(&id) && (v.residents[s] & (1 << (id - 1))) != 0,
                    "site {s} active paid brood requires resident nurse, got {}",
                    id
                );
            } else {
                assert_eq!(
                    v.nurse[s], 0,
                    "site {s} should have nurse=0, got {}",
                    v.nurse[s]
                );
            }
        }

        // Exact visibility and charted check (`world.rs:362-364, 398`).
        for s in 0..3 {
            let vis = active_seat_sees(v, v.sites[s]);
            assert_eq!(
                v.visible[s], vis,
                "visible[{s}] mismatch: got {}, expected {vis}",
                v.visible[s]
            );
            if vis {
                assert!(v.charted[s], "visible site {s} must be charted");
            }
        }

        // Patch observation timestamps: `last == tick` iff live observer coverage at `tick`.
        for (idx, opt) in v.patches.iter().enumerate() {
            if let Some(p) = opt {
                assert!(
                    p.last <= v.tick,
                    "patch[{idx}] timestamp {} > tick {}",
                    p.last,
                    v.tick
                );
                let live_seen = active_seat_sees(v, p.pos);
                assert_eq!(
                    p.last == v.tick,
                    live_seen,
                    "patch[{idx}] at {:?} has last={} vs tick={}, live_seen={live_seen}",
                    p.pos,
                    p.last,
                    v.tick
                );
            }
        }

        // Visible enemy contacts must actually fall inside an active observer disc.
        for (slot, opt) in v.enemy.iter().enumerate() {
            if let Some(pos) = opt {
                assert!(
                    active_seat_sees(v, *pos),
                    "enemy[{slot}] at {:?} is outside all seat sight discs",
                    pos
                );
            }
        }
    }

    fn base_view() -> ScoutView {
        let sites = [(1800, 640), (1800, 1200), (1800, 1760)];
        let v = ScoutView {
            tick: 7980,
            seat: 0,
            home: (600, 690),
            scout: (1800, 1200),
            scout_loaded: false,
            scout_busy: false,
            scout_returning: false,
            workers: [
                sites[0],
                sites[0],
                sites[0],
                sites[0],
                (1800, 1200),
                (1800, 1200),
            ],
            loaded: [false; 6],
            orders: [
                WorkerOrder::Site(0),
                WorkerOrder::Site(0),
                WorkerOrder::Site(0),
                WorkerOrder::Site(0),
                WorkerOrder::Site(1),
                WorkerOrder::Site(1),
            ],
            food: [14, 4],
            patches: [None; 16],
            targets: [0; 16],
            sites,
            charted: [true; 3],
            visible: [true, true, false],
            residents: [0b00_1111, 0b11_0000, 0],
            paid: [true, false, false],
            ticks: [120, 0, 0],
            nurse: [1, 0, 0],
            enemy: [None; 7],
        };
        assert_valid_view(&v);
        v
    }

    fn fly_patch(pos: Pixel, stock: u32, last: u32) -> Patch {
        Patch {
            pos,
            kind: 2,
            stock,
            last,
        }
    }

    fn clover_patch(pos: Pixel, stock: u32, last: u32) -> Patch {
        Patch {
            pos,
            kind: 0,
            stock,
            last,
        }
    }

    fn caterpillar_patch(pos: Pixel, stock: u32, last: u32) -> Patch {
        Patch {
            pos,
            kind: 3,
            stock,
            last,
        }
    }

    fn mirror_point(p: Pixel) -> Pixel {
        (BOARD_WIDTH - p.0, BOARD_HEIGHT - p.1)
    }

    fn mirror_view(v: &ScoutView) -> ScoutView {
        let mut m = v.clone();
        m.seat = 1 - v.seat;
        m.home = mirror_point(v.home);
        m.scout = mirror_point(v.scout);
        m.workers = v.workers.map(mirror_point);
        m.patches = v.patches.map(|opt| {
            opt.map(|mut p| {
                p.pos = mirror_point(p.pos);
                p
            })
        });
        // North (0) <-> South (2) swap under 180-degree board reflection.
        m.sites = [
            mirror_point(v.sites[2]),
            mirror_point(v.sites[1]),
            mirror_point(v.sites[0]),
        ];
        m.charted = [v.charted[2], v.charted[1], v.charted[0]];
        m.visible = [v.visible[2], v.visible[1], v.visible[0]];
        m.residents = [v.residents[2], v.residents[1], v.residents[0]];
        m.paid = [v.paid[2], v.paid[1], v.paid[0]];
        m.ticks = [v.ticks[2], v.ticks[1], v.ticks[0]];
        m.nurse = [v.nurse[2], v.nurse[1], v.nurse[0]];
        m.orders = v.orders.map(|o| match o {
            WorkerOrder::Site(0) => WorkerOrder::Site(2),
            WorkerOrder::Site(2) => WorkerOrder::Site(0),
            other => other,
        });
        m.enemy = v.enemy.map(|opt| opt.map(mirror_point));
        m
    }

    /// Validated scenario builder: Center is exposed (`residents[1] == 0`), North has workers 1..=5
    /// (`paid[0] = true`), and an unpaid South or Center shelter has eligible staffing at North?
    /// Here `paid = [true, false, false]` and workers 5 & 6 are assigned to `Site(1)` (`Center`) with
    /// worker 5 already standing at North? Wait: if worker 5 & 6 are assigned to `Site(1)` and
    /// en route to `Center` (`visible = [true, true, false]` via scout at Center), Center has `>= 2`
    /// `Order::Site(1)` workers arriving before `spend_slot` while currently uncovered (`exposed`).
    fn exposed_center_view(tick: u32) -> ScoutView {
        let mut v = base_view();
        v.tick = tick;
        // Worker 5 (`j=4`, unloaded) is returning/walking from North toward Center, currently at
        // `(1100, 920)` (not within 155 px of Center `(1800, 1200)` -> Center uncovered by workers!).
        // Worker 6 (`j=5`) is at `(703, 690)` (29 ticks from home at `id=6` speed `452`).
        v.workers[4] = (1100, 920);
        v.workers[5] = (703, 690);
        v.orders[4] = WorkerOrder::Site(1);
        v.orders[5] = WorkerOrder::Site(1);
        v.residents = [0b00_1111, 0, 0];
        v.visible = [true, true, false];
        // `NW_FLY` `(1115, 1015)` is `96 px` from worker 5 `(1100, 920)` (`<= 155 px`), so its
        // fresh `last = tick` timestamp is physically observed by worker 5!
        v.patches[0] = Some(fly_patch(NW_FLY, 2, tick));
        assert_valid_view(&v);
        v
    }

    #[test]
    fn matched_pair_1_carried_food_and_returning_load_reverse_watch_vs_fetch() {
        let cfg = ScoutConfig::default();
        let v = exposed_center_view(7980);

        // Variant A: no returning carrier (`loaded[5] = false`), food = [14, 4] (2 protein short).
        let mut a = v.clone();
        a.loaded[5] = false;
        assert_valid_view(&a);
        let dec_a = decide_scout_stateless(&a, &cfg);
        assert!(matches!(dec_a, ScoutDecision::Fetch(f) if f.patch_index == 0));
        assert_eq!(dec_a.to_cmd(&a), LegalCmd::Scout(NW_FLY));

        // Variant B: identical observation except worker 6 has a carried load (`loaded[5] = true`)
        // 29 ticks from home (`<= 60`-tick slot) and we are not at the last affordable brood slot.
        let mut b = v.clone();
        b.loaded[5] = true;
        assert_valid_view(&b);
        let dec_b = decide_scout_stateless(&b, &cfg);
        assert!(matches!(dec_b, ScoutDecision::Watch(w) if w.site == 1));
        assert_eq!(dec_b.to_cmd(&b), LegalCmd::Wait);

        // Variant C: identical to Variant A except pantry already holds 6 protein (`food = [14, 6]`).
        let mut c = a.clone();
        c.food = [14, 6];
        assert_valid_view(&c);
        let dec_c = decide_scout_stateless(&c, &cfg);
        assert!(matches!(dec_c, ScoutDecision::Watch(w) if w.site == 1));
    }

    #[test]
    fn matched_pair_2_timing_last_affordable_brood_slot_reverses_decision() {
        let cfg = ScoutConfig::default();
        let mut v = exposed_center_view(8340);
        // Set `NW_FLY` observed `100` ticks earlier (`<= max_patch_age_exposed 360`) and place worker 5
        // standing at North (`residents[0] = 0b01_1111`) with worker 6 loaded on `Order::Site(1)`
        // (`29` ticks to home + `~362` ticks to Center -> arrives at Center around `8731`? Wait:
        // for `Site(1)` to be staffed by `8640`, `workers[4]` & `workers[5]` must reach Center by
        // `8640`! Let worker 5 be at `(1600, 1100)` (`224 px` / `49` ticks from Center, outside `155 px`
        // sight!) and worker 6 be loaded at `(703, 690)` (`29` ticks to home) -> wait: home `(600, 690)`
        // to Center `(1800, 1200)` is `1304 px` (`363` ticks), so `29 + 363 = 392 > 300`!
        // Instead place worker 6 unloaded at `(1620, 1120)` (`45` ticks from Center, outside `155 px`!)
        // or returning on `Order::Site(1)`? Wait: if worker 6 is `loaded[5] = true` at `(703, 690)` AND
        // workers 4 & 5 (`j = 3, 4`) are on `Order::Site(1)` walking from `(1580, 1100)` (`~54` ticks
        // from Center, outside `155 px` sight!), then unpaid site 1 IS staffed by `8640` while Center
        // remains exposed NOW at `8340`!).
        v.paid = [true, false, false];
        v.ticks = [120, 0, 0];
        v.nurse = [1, 0, 0];
        v.workers = [
            v.sites[0],
            v.sites[0],
            v.sites[0],
            (1580, 1100),
            (1600, 1120),
            (703, 690),
        ];
        v.orders = [
            WorkerOrder::Site(0),
            WorkerOrder::Site(0),
            WorkerOrder::Site(0),
            WorkerOrder::Site(1),
            WorkerOrder::Site(1),
            WorkerOrder::Food,
        ];
        v.loaded = [false, false, false, false, false, true];
        v.residents = [0b00_0111, 0, 0];
        v.patches[0] = Some(fly_patch(NW_FLY, 2, 8240));
        assert_valid_view(&v);

        let (_, _, rt) = scout_round_trip_ticks(v.scout, NW_FLY, v.home);
        // `(1800,1200) -> (1115,1015) -> (600,690)`: out 134 + ret 115 = 249 ticks.
        assert_eq!(rt, 249);

        // At `tick = 8340`: `delivery = 8589`, `earliest_spend_slot = 8640` (`8640 + 360 = 9000 <= DUSK`).
        // Upkeep drains `67 - 64 = 3` sugar (`14 - 3 = 11 >= 8`), protein `4 + 2 = 6 >= 6`, and
        // unpaid Center has workers 4 & 5 arriving within `54` ticks (`<< 300`).
        // Waiting 1 slot (`8400`) pushes `8400 + 249 = 8649 -> 8700 > 8640`, so `last_affordable_slot = true`!
        let dec_last = decide_scout_stateless(&v, &cfg);
        assert!(
            matches!(
                dec_last,
                ScoutDecision::Fetch(f)
                    if f.last_affordable_slot
                        && f.affordable_at_slot
                        && f.earliest_spend_slot == 8640
                        && f.projected_sugar_at_slot == 11
                        && f.projected_protein_at_slot == 6
                        && f.eligible_staffed_site == Some(1)
            ),
            "expected last_affordable_slot Fetch at 8340, got {dec_last:?}"
        );

        // Exactly 1 cadence slot later (`tick = 8400`): `delivery = 8649`, `spend_slot = 8700`
        // (`8700 + 360 = 9060 > DUSK_TICK`). Brood trip is travel-infeasible -> stay on Watch!
        v.tick = 8400;
        v.patches[0].as_mut().unwrap().last = 8300;
        assert_valid_view(&v);
        let dec_late = decide_scout_stateless(&v, &cfg);
        assert!(matches!(dec_late, ScoutDecision::Watch(w) if w.site == 1));
    }

    #[test]
    fn late_slot_upkeep_protein_and_staffing_negative_tests_deny_affordability() {
        let cfg = ScoutConfig::default();

        // Common setup at `tick = 8340` where `NW_FLY` (`2` protein, `rt = 249`) reaches `8640`
        // (`dusk_travel_feasible = true`), while `8400` misses dusk (`8700 > 8640`).
        let mut base = exposed_center_view(8340);
        base.workers = [
            base.sites[0],
            base.sites[0],
            base.sites[0],
            (1580, 1100),
            (1600, 1120),
            base.sites[0],
        ];
        base.orders = [
            WorkerOrder::Site(0),
            WorkerOrder::Site(0),
            WorkerOrder::Site(0),
            WorkerOrder::Site(1),
            WorkerOrder::Site(1),
            WorkerOrder::Site(0),
        ];
        base.loaded = [false; 6];
        base.residents = [0b10_0111, 0, 0];
        base.patches[0] = Some(fly_patch(NW_FLY, 2, 8240));
        assert_valid_view(&base);

        // Negative Case 1: `8` sugar at `8340` drains `67 - 64 = 3` sugar by `8640` -> `5 < 8`!
        let mut low_sugar = base.clone();
        low_sugar.food = [8, 4];
        assert_valid_view(&low_sugar);
        let dec1 = decide_scout_stateless(&low_sugar, &cfg);
        assert!(
            matches!(dec1, ScoutDecision::Watch(w) if w.site == 1),
            "8 sugar dropping to 5 by 8640 must NOT trigger late brood fetch; got {dec1:?}"
        );

        // Negative Case 2: `3` protein + `2`-unit fly delivery = `5 < 6`!
        let mut low_protein = base.clone();
        low_protein.food = [14, 3];
        assert_valid_view(&low_protein);
        let dec2 = decide_scout_stateless(&low_protein, &cfg);
        assert!(
            matches!(dec2, ScoutDecision::Watch(w) if w.site == 1),
            "3 protein + 2 delivery = 5 < 6 must NOT trigger late brood fetch; got {dec2:?}"
        );

        // Negative Case 3: `[14, 4]` + `2` protein = `[11, 6]` after upkeep, BUT no unpaid site has
        // `>= 2` eligible `Order::Site` workers arriving by `8640` (site 0 is already paid; site 1
        // has only 1 worker `j=3`, site 2 has 0).
        let mut unstaffed = base.clone();
        unstaffed.orders[4] = WorkerOrder::Site(0);
        unstaffed.workers[4] = unstaffed.sites[0];
        unstaffed.residents = [0b11_0111, 0, 0];
        unstaffed.food = [14, 4];
        assert_valid_view(&unstaffed);
        let dec3 = decide_scout_stateless(&unstaffed, &cfg);
        assert!(
            matches!(dec3, ScoutDecision::Watch(w) if w.site == 1),
            "unstaffed unpaid shelter must NOT claim last_affordable_slot; got {dec3:?}"
        );
    }

    #[test]
    fn slower_four_protein_funding_last_brood_beats_faster_two_protein_and_uncertain_carrier() {
        let mut cfg = ScoutConfig::default();
        let mut v = exposed_center_view(8280);
        // Pantry has 2 protein (`protein_shortfall = 4`):
        // - `NW_FLY` (`2` protein, `rt = 249`) reaches `8580` (`projected_protein = 4 < 6`), leaving
        //   insufficient time (`8580 + 230 = 8810 > 8640`) for another trip before the `8640` deadline.
        // - `FRONT_NORTH_CAT` (`4` protein, `rt = 354`, live-seen by North workers) reaches `8640`
        //   (`projected_protein = 6 >= 6`, `affordable_at_slot = true`, `last_affordable_slot = true`).
        v.food = [14, 2];
        v.workers = [
            v.sites[0],
            v.sites[0],
            v.sites[0],
            (1580, 1100),
            (1600, 1120),
            v.sites[0],
        ];
        v.orders = [
            WorkerOrder::Site(0),
            WorkerOrder::Site(0),
            WorkerOrder::Site(0),
            WorkerOrder::Site(1),
            WorkerOrder::Site(1),
            WorkerOrder::Site(0),
        ];
        v.loaded = [false; 6];
        v.residents = [0b10_0111, 0, 0];
        v.patches[0] = Some(fly_patch(NW_FLY, 2, 8220));
        v.patches[1] = Some(caterpillar_patch(FRONT_NORTH_CAT, 4, 8280));
        assert_valid_view(&v);

        assert_eq!(scout_round_trip_ticks(v.scout, NW_FLY, v.home).2, 249);
        assert_eq!(
            scout_round_trip_ticks(v.scout, FRONT_NORTH_CAT, v.home).2,
            354
        );

        // 1. Without an uncertain returning load: slower 4-protein trip wins over faster 2-protein!
        let dec_no_carrier = decide_scout_stateless(&v, &cfg);
        assert!(
            matches!(
                dec_no_carrier,
                ScoutDecision::Fetch(f)
                    if f.patch_index == 1
                        && f.expected_load == 4
                        && f.earliest_spend_slot == 8640
                        && f.projected_protein_at_slot == 6
                        && f.affordable_at_slot
                        && f.last_affordable_slot
            ),
            "expected slower 4-protein Fetch without carrier, got {dec_no_carrier:?}"
        );

        // 2. With an uncertain returning load (`loaded[5] = true`, `eta = 29 <= 60`):
        // faster 2-protein trip must NOT suppress the guaranteed 4-protein last-slot trip!
        let mut with_carrier = v.clone();
        with_carrier.workers[5] = (703, 690);
        with_carrier.orders[5] = WorkerOrder::Food;
        with_carrier.loaded[5] = true;
        with_carrier.residents = [0b00_0111, 0, 0];
        assert_valid_view(&with_carrier);
        let dec_with_carrier = decide_scout_stateless(&with_carrier, &cfg);
        assert!(
            matches!(
                dec_with_carrier,
                ScoutDecision::Fetch(f)
                    if f.patch_index == 1
                        && f.expected_load == 4
                        && f.last_affordable_slot
            ),
            "expected slower 4-protein Fetch even with uncertain returning carrier, got {dec_with_carrier:?}"
        );

        // 3. Preserve `SugarSurvival` priority over `affordable_at_slot` protein funding, both
        // without and with the returning carrier (using elevated `sugar_safety_floor = 14` so
        // `FRONT_NORTH_CAT` still satisfies `affordable_at_slot` at `food = [14, 2]`).
        v.patches[2] = Some(clover_patch(NW_CLOVER, 6, 8280));
        with_carrier.patches[2] = Some(clover_patch(NW_CLOVER, 6, 8280));
        cfg.sugar_safety_floor = 14;
        for case in [&v, &with_carrier] {
            assert_valid_view(case);
            let dec = decide_scout_stateless(case, &cfg);
            assert!(
                matches!(
                    dec,
                    ScoutDecision::Fetch(f)
                        if f.patch_index == 2
                            && f.kind == FoodKind::Sugar
                            && f.reason == FetchReason::SugarSurvival
                ),
                "expected SugarSurvival priority over brood funding, got {dec:?}"
            );
        }
    }

    #[test]
    fn scarce_sugar_case_overrides_watch_for_survival() {
        let cfg = ScoutConfig::default();
        let mut v = exposed_center_view(4200);
        v.workers[4] = v.sites[0];
        v.workers[5] = v.sites[0];
        v.orders[4] = WorkerOrder::Site(0);
        v.orders[5] = WorkerOrder::Site(0);
        v.residents = [0b11_1111, 0, 0];
        // Even with 12 protein and an exposed Center crossing, 3 sugar with 0 gatherers risks
        // starvation before dusk -> fetch nearest stocked clover (`NW_CLOVER` seen by home).
        v.food = [3, 12];
        v.patches[0] = Some(clover_patch(NW_CLOVER, 6, v.tick));
        assert_valid_view(&v);

        let dec = decide_scout_stateless(&v, &cfg);
        assert!(matches!(
            dec,
            ScoutDecision::Fetch(f) if f.kind == FoodKind::Sugar && f.reason == FetchReason::SugarSurvival
        ));
    }

    #[test]
    fn busy_outbound_scout_cancels_incompatible_route_on_watch_while_preserving_returning_guard() {
        let cfg = ScoutConfig::default();
        let mut v = exposed_center_view(1200);
        v.food = [2, 0];
        v.patches[0] = Some(clover_patch(NW_CLOVER, 6, v.tick));
        assert_valid_view(&v);

        // 1. Returning with load (`scout_returning = true, scout_loaded = true`) -> Defer!
        v.scout_busy = true;
        v.scout_returning = true;
        v.scout_loaded = true;
        assert_valid_view(&v);
        assert_eq!(
            decide_scout_stateless(&v, &cfg),
            ScoutDecision::Defer(DeferReason::ReturningLoad)
        );
        assert_eq!(decide_scout_stateless(&v, &cfg).to_cmd(&v), LegalCmd::Wait);

        // 2. Returning from an empty patch (`scout_returning = true, scout_loaded = false`) -> Defer!
        v.scout_loaded = false;
        assert_valid_view(&v);
        assert_eq!(
            decide_scout_stateless(&v, &cfg),
            ScoutDecision::Defer(DeferReason::ReturningLoad)
        );
        assert_eq!(decide_scout_stateless(&v, &cfg).to_cmd(&v), LegalCmd::Wait);

        // 3. Outbound busy scout already heading to the chosen destination -> Defer(AlreadyEnRoute).
        let mut mem = ScoutMemory::default();
        v.scout_busy = true;
        v.scout_returning = false;
        v.food = [14, 4];
        v.workers[4] = v.sites[0];
        v.workers[5] = v.sites[0];
        v.orders[4] = WorkerOrder::Site(0);
        v.orders[5] = WorkerOrder::Site(0);
        v.residents = [0b11_1111, 0, 0];
        v.patches[0] = Some(fly_patch(NW_FLY, 2, 1100));
        assert_valid_view(&v);
        mem.destination = Some(NW_FLY);
        assert_eq!(
            analyze_scout(&v, &mem, &cfg).decision,
            ScoutDecision::Defer(DeferReason::AlreadyEnRoute)
        );

        // 4. Outbound busy scout heading away toward `NW_FLY` while still `< 90 px` (`on_station`)
        // from Center when `Watch(Center)` wins (e.g. food satisfied `food = [14, 6]`, enemy sighted):
        // MUST emit `LegalCmd::Scout(Center)` to cancel the incompatible outbound route, NOT `Wait`!
        v.food = [14, 6];
        v.enemy[1] = Some((1820, 1210));
        v.scout = (1760, 1185); // `< 90 px` from Center `(1800, 1200)`, so `on_station == true`!
        v.scout_busy = true;
        v.scout_returning = false;
        assert_valid_view(&v);
        mem.destination = Some(NW_FLY);
        let cancel_dec = analyze_scout(&v, &mem, &cfg).decision;
        assert!(matches!(cancel_dec, ScoutDecision::Watch(w) if w.site == 1 && w.on_station));
        assert_eq!(cancel_dec.to_cmd(&v), LegalCmd::Scout(v.sites[1]));

        // 5. Outbound busy scout ALREADY heading to Center `(1800, 1200)` -> Defer(AlreadyEnRoute).
        mem.destination = Some(v.sites[1]);
        assert_eq!(
            analyze_scout(&v, &mem, &cfg).decision,
            ScoutDecision::Defer(DeferReason::AlreadyEnRoute)
        );
    }

    #[test]
    fn worker_speed_by_id_and_exact_next_slot_eta_60_spendable() {
        let cfg = ScoutConfig::default();
        // Verify exact ID-based speeds (`id = j + 1`): worker `j = 3` (`id = 4`, 477 subpx/tick)
        // reaches home from `(815, 690)` in `< 60` ticks, while `j = 5` (`id = 6`, 452 subpx/tick)
        // takes `61` ticks (`815 - 600 = 215 px`) and `59`/`60` ticks from `(811, 690)`!
        assert_eq!(worker_step_subpx(3), 477);
        assert_eq!(worker_step_subpx(4), 443);
        assert_eq!(worker_step_subpx(5), 452);

        let mut v = exposed_center_view(7980);
        v.food = [14, 4];
        v.loaded[5] = true;
        v.orders[5] = WorkerOrder::Food;

        // Distance `211 px` (`811 - 600`): for `id = 6` (`452 subpx/tick`), `walk_ticks == 60`!
        // Arrives at `7980 + 60 = 8040`, which IS spendable at the `8040` order slot -> Watch!
        v.workers[5] = (811, 690);
        assert_eq!(walk_ticks(v.workers[5], v.home, worker_step_subpx(5)), 60);
        assert_valid_view(&v);
        let dec_exact_60 = decide_scout_stateless(&v, &cfg);
        assert!(
            matches!(dec_exact_60, ScoutDecision::Watch(w) if w.site == 1),
            "eta == 60 arrives on next spend slot 8040 and must suppress unnecessary fetch; got {dec_exact_60:?}"
        );

        // Distance `215 px` (`815 - 600`): for `id = 6` (`452`), `walk_ticks == 61` (misses 8040!).
        v.workers[5] = (815, 690);
        assert_eq!(walk_ticks(v.workers[5], v.home, worker_step_subpx(5)), 61);
        assert_valid_view(&v);
        let dec_61 = decide_scout_stateless(&v, &cfg);
        assert!(
            matches!(dec_61, ScoutDecision::Fetch(f) if f.patch_index == 0),
            "eta == 61 misses 8040 slot so scout should fetch; got {dec_61:?}"
        );

        // Same `(815, 690)` pixel assigned to fastest worker `j = 3` (`id = 4`, `477 subpx/tick`):
        // `walk_ticks == 58 <= 60`, so moving that loaded worker from `j=5` to `j=3` flips the
        // decision back to `Watch` purely from the true ID speed!
        let mut fast = v.clone();
        fast.workers[3] = (815, 690);
        fast.loaded[3] = true;
        fast.orders[3] = WorkerOrder::Food;
        fast.workers[5] = fast.sites[0];
        fast.loaded[5] = false;
        fast.orders[5] = WorkerOrder::Site(0);
        fast.residents = [0b10_0111, 0, 0];
        assert_eq!(
            walk_ticks(fast.workers[3], fast.home, worker_step_subpx(3)),
            58
        );
        assert_valid_view(&fast);
        let dec_fast = decide_scout_stateless(&fast, &cfg);
        assert!(matches!(dec_fast, ScoutDecision::Watch(w) if w.site == 1));
    }

    #[test]
    fn stale_or_missing_patches_keep_scout_on_watch_instead_of_wild_goose_chase() {
        let cfg = ScoutConfig::default();
        let mut v = exposed_center_view(7980);
        v.workers[4] = v.sites[0];
        v.workers[5] = v.sites[0];
        v.orders[4] = WorkerOrder::Site(0);
        v.orders[5] = WorkerOrder::Site(0);
        v.residents = [0b11_1111, 0, 0];
        v.food = [12, 2];
        v.patches[0] = None;
        assert_valid_view(&v);

        // Missing patches -> Watch exposed Center.
        assert!(matches!(
            decide_scout_stateless(&v, &cfg),
            ScoutDecision::Watch(w) if w.site == 1
        ));

        // Stale protein patch (seen 1000 ticks ago) -> rejected while watching exposed crossing!
        v.patches[0] = Some(fly_patch(NW_FLY, 4, v.tick - 1000));
        assert_valid_view(&v);
        assert!(matches!(
            decide_scout_stateless(&v, &cfg),
            ScoutDecision::Watch(w) if w.site == 1
        ));

        // Fresh sighting (`FRONT_NORTH_CAT` seen live at `v.tick` by North workers) -> accepted!
        v.patches[0] = Some(caterpillar_patch(FRONT_NORTH_CAT, 4, v.tick));
        assert_valid_view(&v);
        assert!(matches!(
            decide_scout_stateless(&v, &cfg),
            ScoutDecision::Fetch(f) if f.patch_index == 0
        ));
    }

    #[test]
    fn mirrored_seats_produce_exact_symmetric_decisions_even_on_ties() {
        let cfg = ScoutConfig::default();
        let mut v0 = exposed_center_view(7980);
        v0.workers[4] = v0.sites[0];
        v0.workers[5] = v0.sites[0];
        v0.orders[4] = WorkerOrder::Site(0);
        v0.orders[5] = WorkerOrder::Site(0);
        v0.residents = [0b11_1111, 0, 0];
        // Valid `roaming.rs` patches: `NW_FLY` `(1115, 1015)` and reflected `SW_FLY` `(1115, 1385)`.
        v0.patches[0] = Some(fly_patch(NW_FLY, 2, v0.tick - 60));
        v0.patches[1] = Some(fly_patch(SW_FLY, 2, v0.tick - 60));
        assert_valid_view(&v0);

        let v1 = mirror_view(&v0);
        assert_valid_view(&v1);
        let d0 = decide_scout_stateless(&v0, &cfg);
        let d1 = decide_scout_stateless(&v1, &cfg);
        match (d0, d1) {
            (ScoutDecision::Fetch(f0), ScoutDecision::Fetch(f1)) => {
                assert_eq!(mirror_point(f0.pos), f1.pos);
                assert_eq!(f0.round_trip_ticks, f1.round_trip_ticks);
            }
            other => panic!("expected symmetric Fetch decisions, got {other:?}"),
        }

        // Also mirror a Watch decision on North (0) <-> South (2).
        v0.food = [14, 6];
        v0.visible = [true, true, false];
        v0.charted = [false, true, true]; // North uncharted only in synthetic tie test
        let v1w = mirror_view(&v0);
        match (
            decide_scout_stateless(&v0, &cfg),
            decide_scout_stateless(&v1w, &cfg),
        ) {
            (ScoutDecision::Watch(w0), ScoutDecision::Watch(w1)) => {
                assert_eq!((w0.site, w1.site), (0, 2));
                assert_eq!(mirror_point(w0.pos), w1.pos);
            }
            other => panic!("expected symmetric Watch decisions, got {other:?}"),
        }
    }

    #[test]
    fn hidden_state_and_enemy_slot_permutations_cannot_affect_decision() {
        let cfg = ScoutConfig::default();
        let mut v = exposed_center_view(7980);
        v.workers[4] = v.sites[0];
        v.workers[5] = v.sites[0];
        v.orders[4] = WorkerOrder::Site(0);
        v.orders[5] = WorkerOrder::Site(0);
        v.residents = [0b11_1111, 0, 0];
        v.patches[0] = Some(fly_patch(NW_FLY, 2, v.tick - 80));
        // Visible enemy scout/workers inside scout's `410 px` sight disc around Center `(1800, 1200)`:
        v.enemy[0] = Some((1850, 1200));
        v.enemy[1] = Some((1810, 1210));
        v.enemy[2] = Some((1750, 1230));
        assert_valid_view(&v);

        let baseline = decide_scout_stateless(&v, &cfg);

        // Permuting visible packed enemy worker slots `[1..]` yields identical decision.
        let mut perm_enemy = v.clone();
        perm_enemy.enemy[1] = v.enemy[2];
        perm_enemy.enemy[2] = v.enemy[1];
        assert_valid_view(&perm_enemy);
        assert_eq!(decide_scout_stateless(&perm_enemy, &cfg), baseline);

        // Permuting unloaded identical-state worker slots `0..=2` yields identical decision.
        let perm = [2_usize, 0, 1, 3, 4, 5];
        let mut pw = v.clone();
        for (new_idx, &old_idx) in perm.iter().enumerate() {
            pw.workers[new_idx] = v.workers[old_idx];
            pw.loaded[new_idx] = v.loaded[old_idx];
            pw.orders[new_idx] = v.orders[old_idx];
        }
        let remap_mask = |mask: u8| -> u8 {
            let mut out = 0_u8;
            for (new_idx, &old_idx) in perm.iter().enumerate() {
                if mask & (1 << old_idx) != 0 {
                    out |= 1 << new_idx;
                }
            }
            out
        };
        pw.residents = v.residents.map(remap_mask);
        pw.nurse = v.nurse.map(|id| {
            if id == 0 {
                0
            } else {
                let old_idx = (id - 1) as usize;
                let new_idx = perm.iter().position(|&o| o == old_idx).unwrap();
                (new_idx + 1) as u8
            }
        });
        assert_valid_view(&pw);
        assert_eq!(decide_scout_stateless(&pw, &cfg), baseline);
    }

    /// Modeled `View.loaded[j]` cargo-bit ambiguity illustration reproducing `588f5a2:world.rs`
    /// fixed-point kinematics, exact `7*t/900` sugar upkeep, `90`-tick clover regeneration, and
    /// persistent `patches` observations over equal-duration runs (`7644..=7980`).
    /// Does NOT claim full `World::new(seed)` history equivalence (`Cmd` dispatch queues and
    /// rival state are outside this standalone module).
    #[derive(Clone)]
    struct PhysicalHistory {
        tick: u32,
        home: Pixel,
        scout_subpx: (i32, i32),
        scout_goal: Option<Pixel>,
        sites: [Pixel; 3],
        workers_subpx: [(i32, i32); 6],
        orders: [WorkerOrder; 6],
        /// Worker 6 (`j = 5`) trip state: `None` (resting at home), `Some((patch_idx, 0))`
        /// (outbound `Seek`), or `Some((patch_idx, amount))` (inbound `Deliver`).
        worker6_trip: Option<(usize, u32)>,
        worker6_dispatch_tick: u32,
        scout_depart_tick: u32,
        food: [u32; 2],
        /// World truth `[(pos, kind, stock, cap)]` for `[NW_CLOVER, NW_FLY_EAST]`.
        supplies: [(Pixel, u32, u32, u32); 2],
        /// Persisted observations for `[NW_CLOVER, NW_FLY_EAST]` (`world.rs:368-377`).
        known_clover: Patch,
        known_fly: Patch,
    }

    impl PhysicalHistory {
        fn round_px((x, y): (i32, i32)) -> Pixel {
            let round = |u: i32| (u + 63 + (u / 128) % 2) / 128;
            (round(x), round(y))
        }

        fn step_one_tick(&mut self) {
            self.tick += 1;
            // Exact `world.rs:430-436` clover (`kind == 0`) regeneration every 90 ticks.
            if self.tick.is_multiple_of(90) {
                for (.., kind, stock, cap) in &mut self.supplies {
                    if *kind == 0 {
                        *stock = (*stock + 1).min(*cap);
                    }
                }
            }

            // Scout walks continuously using exact `SCOUT_STEP_SUBPX` once departed.
            if self.tick >= self.scout_depart_tick
                && let Some(goal_px) = self.scout_goal
            {
                let goal = precise(goal_px);
                let len = subpx_dist(self.scout_subpx, goal);
                if len <= SCOUT_STEP_SUBPX {
                    self.scout_subpx = goal;
                    self.scout_goal = None;
                } else {
                    self.scout_subpx.0 += (goal.0 - self.scout_subpx.0) * SCOUT_STEP_SUBPX / len;
                    self.scout_subpx.1 += (goal.1 - self.scout_subpx.1) * SCOUT_STEP_SUBPX / len;
                }
            }

            // Dispatch worker 6 from home on its scheduled `14`-tick slot (`world.rs:196`).
            if self.worker6_trip.is_none() && self.tick == self.worker6_dispatch_tick {
                let target_idx = usize::from(self.supplies[0].2 == 0);
                self.worker6_trip = Some((target_idx, 0));
            } else if let Some((patch_idx, amount)) = self.worker6_trip {
                let step = worker_step_subpx(5);
                if amount == 0 {
                    // Outbound `Seek(patch_idx)`.
                    let goal = precise(self.supplies[patch_idx].0);
                    let len = subpx_dist(self.workers_subpx[5], goal);
                    if len <= step {
                        self.workers_subpx[5] = goal;
                        let cap = if self.supplies[patch_idx].1.is_multiple_of(2) {
                            2
                        } else {
                            4
                        };
                        let n = self.supplies[patch_idx].2.min(cap);
                        self.supplies[patch_idx].2 -= n;
                        self.worker6_trip = Some((patch_idx, n));
                    } else {
                        self.workers_subpx[5].0 += (goal.0 - self.workers_subpx[5].0) * step / len;
                        self.workers_subpx[5].1 += (goal.1 - self.workers_subpx[5].1) * step / len;
                    }
                } else {
                    // Inbound `Deliver(patch_idx, amount)`.
                    let goal = precise(self.home);
                    let len = subpx_dist(self.workers_subpx[5], goal);
                    if len <= step {
                        self.workers_subpx[5] = goal;
                        self.worker6_trip = None;
                        let kind_idx = self.supplies[patch_idx].1 as usize / 2;
                        self.food[kind_idx] += amount;
                    } else {
                        self.workers_subpx[5].0 += (goal.0 - self.workers_subpx[5].0) * step / len;
                        self.workers_subpx[5].1 += (goal.1 - self.workers_subpx[5].1) * step / len;
                    }
                }
            }

            // Exact `world.rs:244-246` deterministic sugar upkeep drain.
            if (7 * self.tick) / 900 > (7 * (self.tick - 1)) / 900 {
                self.food[0] = self.food[0].saturating_sub(1);
            }

            // Refresh persisted patch observations whenever any active surface observer covers them.
            let scout_px = Self::round_px(self.scout_subpx);
            let workers_px: [Pixel; 6] =
                std::array::from_fn(|j| Self::round_px(self.workers_subpx[j]));
            let sees = |target: Pixel| -> bool {
                sight_disc_covers(self.home, HOME_RADIUS_PX, target)
                    || sight_disc_covers(scout_px, SCOUT_RADIUS_PX, target)
                    || workers_px.iter().enumerate().any(|(j, &wp)| {
                        !(self.orders[j] == WorkerOrder::Food
                            && !matches!(self.worker6_trip, Some((_, n)) if j == 5 && n > 0)
                            && wp == self.home)
                            && sight_disc_covers(wp, WORKER_RADIUS_PX, target)
                    })
            };
            if sees(self.supplies[0].0) {
                self.known_clover = Patch {
                    pos: self.supplies[0].0,
                    kind: self.supplies[0].1,
                    stock: self.supplies[0].2,
                    last: self.tick,
                };
            }
            if sees(self.supplies[1].0) {
                self.known_fly = Patch {
                    pos: self.supplies[1].0,
                    kind: self.supplies[1].1,
                    stock: self.supplies[1].2,
                    last: self.tick,
                };
            }
        }

        fn project_view(&self) -> ScoutView {
            let scout = Self::round_px(self.scout_subpx);
            let workers: [Pixel; 6] =
                std::array::from_fn(|j| Self::round_px(self.workers_subpx[j]));
            let mut loaded = [false; 6];
            loaded[5] = matches!(self.worker6_trip, Some((_, n)) if n > 0);
            let mut patches = [None; 16];
            patches[0] = Some(self.known_clover);
            patches[1] = Some(caterpillar_patch(FRONT_CENTER_CAT, 4, self.tick));
            patches[2] = Some(self.known_fly);
            let v = ScoutView {
                tick: self.tick,
                seat: 0,
                home: self.home,
                scout,
                scout_loaded: false,
                scout_busy: self.scout_goal.is_some(),
                scout_returning: false,
                workers,
                loaded,
                orders: self.orders,
                food: self.food,
                patches,
                targets: [0; 16],
                sites: self.sites,
                charted: [true; 3],
                visible: [true, true, false],
                residents: [0b00_1111, 0, 0],
                paid: [true, false, false],
                ticks: [120, 0, 0],
                nurse: [1, 0, 0],
                enemy: [None; 7],
            };
            assert_valid_view(&v);
            v
        }
    }

    #[test]
    fn adversarial_simpler_policy_match_and_cargo_bit_ambiguity_illustration() {
        let cfg = ScoutConfig::default();

        // Part A: Adversarial simpler-policy match — Center is covered by workers 5 & 6 (`visible`),
        // `idle == 0`, `loaded == [false; 6]`, `FRONT_CENTER_CAT` is live-visible at `(1660, 1200)`:
        // both this module and `588f5a2:policy.rs` (`need_protein && idle < 2`) emit `Scout((1660, 1200))`.
        let mut simple_match = base_view();
        simple_match.patches[0] = Some(caterpillar_patch(FRONT_CENTER_CAT, 4, simple_match.tick));
        assert_valid_view(&simple_match);
        let dec_match = decide_scout_stateless(&simple_match, &cfg);
        assert_eq!(
            dec_match.to_cmd(&simple_match),
            LegalCmd::Scout(FRONT_CENTER_CAT)
        );

        // Part B: Equal-duration (`7644..=7980`, 336 ticks) cargo-bit ambiguity illustration with
        // exact sugar upkeep, 90-tick clover regen, and persisted `NW_FLY_EAST` observation.
        // (`NW_CLOVER` `(880, 690)` is `80` ticks from home; `NW_FLY_EAST` `(1226, 690)` is `178`
        // ticks from home; `7840 + 80 = 7920` vs `7644 + 178 = 7822`, `7920 - 7822 = 98` ticks.)
        // Both runs start with `NW_FLY_EAST` already observed at `7822` (e.g. scout sweep before
        // returning to Center by `7980`): History A harvests `2` sugar at `NW_CLOVER` (`t = 7920`,
        // clover `10 -> 14` via 4 regens `- 2 -> 12`, fly stays `8`); History B harvests `2` protein
        // at `NW_FLY_EAST` (`t = 7822`, clover stays `12`, fly `10 -> 8`).
        let sites = [(1800, 640), (1800, 1200), (1800, 1760)];
        let base_workers = [
            precise(sites[0]),
            precise(sites[0]),
            precise(sites[0]),
            precise(sites[0]),
            precise((1100, 920)),
            precise((600, 690)),
        ];
        let orders = [
            WorkerOrder::Site(0),
            WorkerOrder::Site(0),
            WorkerOrder::Site(0),
            WorkerOrder::Site(0),
            WorkerOrder::Site(1),
            WorkerOrder::Food,
        ];

        let mut hist_sugar = PhysicalHistory {
            tick: 7644,
            home: (600, 690),
            scout_subpx: precise(NW_FLY_EAST),
            scout_goal: Some((1800, 1200)),
            sites,
            workers_subpx: base_workers,
            orders,
            worker6_trip: None,
            worker6_dispatch_tick: 7840, // `560 * 14` -> arrives `NW_CLOVER` at `7920`
            scout_depart_tick: 7822, // exits `NW_FLY_EAST` `410 px` disc around `7898`, reaches Center `< 7980`
            food: [17, 4],           // drains 3 upkeep over `7644..=7980` -> `[14, 4]`
            supplies: [(NW_CLOVER, 0, 10, 14), (NW_FLY_EAST, 2, 8, 8)],
            known_clover: clover_patch(NW_CLOVER, 10, 7644),
            known_fly: fly_patch(NW_FLY_EAST, 8, 7644),
        };
        let mut hist_protein = PhysicalHistory {
            tick: 7644,
            home: (600, 690),
            scout_subpx: precise(NW_FLY_EAST),
            scout_goal: Some((1800, 1200)),
            sites,
            workers_subpx: base_workers,
            orders,
            worker6_trip: Some((1, 0)), // `546 * 14 = 7644` -> arrives `NW_FLY_EAST` at `7822`
            worker6_dispatch_tick: 7644,
            scout_depart_tick: 7822,
            food: [17, 4],
            supplies: [(NW_CLOVER, 0, 12, 12), (NW_FLY_EAST, 2, 10, 10)],
            known_clover: clover_patch(NW_CLOVER, 12, 7644),
            known_fly: fly_patch(NW_FLY_EAST, 10, 7644),
        };

        for _ in 7645..=7980 {
            hist_sugar.step_one_tick();
            hist_protein.step_one_tick();
        }
        assert_eq!(hist_sugar.tick, 7980);
        assert_eq!(hist_protein.tick, 7980);
        assert_ne!(hist_sugar.worker6_trip, hist_protein.worker6_trip);

        // Both runs project the EXACT same `ScoutView` at `tick = 7980` (with `NW_CLOVER`,
        // `FRONT_CENTER_CAT`, and persisted `NW_FLY_EAST` passing bidirectional visibility):
        let view_sugar = hist_sugar.project_view();
        let view_protein = hist_protein.project_view();
        assert_eq!(view_sugar, view_protein);
        assert_eq!(
            decide_scout_stateless(&view_sugar, &cfg),
            decide_scout_stateless(&view_protein, &cfg)
        );

        // 30 ticks later (`tick = 8010`, zero upkeep in `7981..=8010`, delivery at `8000`):
        for _ in 0..30 {
            hist_sugar.step_one_tick();
            hist_protein.step_one_tick();
        }
        assert_eq!(hist_sugar.food, [16, 4]);
        assert_eq!(hist_protein.food, [14, 6]);
    }

    /// [SYNTHETIC] Pure kinematics, upkeep drain, and cadence boundary unit test.
    #[test]
    fn synthetic_walk_ticks_upkeep_and_spend_slot_boundaries() {
        assert_eq!(walk_ticks((1800, 1200), (1800, 1200), SCOUT_STEP_SUBPX), 1);
        assert_eq!(earliest_spend_slot(60), 60);
        assert_eq!(earliest_spend_slot(61), 120);
        assert_eq!(earliest_spend_slot(8640) + HATCH_TICKS, DUSK_TICK);
        assert!(earliest_spend_slot(8641) + HATCH_TICKS > DUSK_TICK);
        assert_eq!(upkeep_drains(8340, 8640), 3);
        assert_eq!(upkeep_drains(8280, 8580), 2);
        assert_eq!(labor_walk_ticks((600, 690), (600, 690)), 0);
        assert!(labor_walk_ticks((600, 690), (1800, 1200)) > 360);
    }

    #[test]
    fn contact_memory_holds_exposed_watch_and_expires_after_180_ticks() {
        let cfg = ScoutConfig::default();
        let mut mem = ScoutMemory::default();
        let mut v = exposed_center_view(1200);
        v.food = [14, 4];
        v.workers[4] = v.sites[0];
        v.workers[5] = (900, 750);
        v.orders[4] = WorkerOrder::Site(0);
        v.orders[5] = WorkerOrder::Food;
        v.residents = [0b1_1111, 0, 0];
        v.patches[0] = Some(fly_patch(NW_FLY, 2, v.tick - 60));

        // Enemy worker sighted near exposed Center at tick 1200 -> Hold exposed watch!
        v.enemy[1] = Some((1820, 1210));
        assert_valid_view(&v);
        let d0 = decide_scout(&v, &mut mem, &cfg);
        assert!(matches!(
            d0,
            ScoutDecision::Watch(w) if w.site == 1 && w.reason == WatchReason::ContestedCrossingExposed
        ));

        // Enemy leaves sight: within < 180 ticks (`tick = 1320`), memory keeps watch active.
        v.enemy[1] = None;
        v.tick = 1320;
        v.patches[0].as_mut().unwrap().last = v.tick - 60;
        assert_valid_view(&v);
        let d1 = decide_scout(&v, &mut mem, &cfg);
        assert!(matches!(
            d1,
            ScoutDecision::Watch(w) if w.site == 1 && w.reason == WatchReason::ContestedCrossingExposed
        ));

        // At 180 ticks (`tick = 1380`), contact memory expires; with idle == 1 and fresh protein
        // shortfall, scout assists by fetching the known fly patch.
        v.tick = 1380;
        v.patches[0].as_mut().unwrap().last = v.tick - 60;
        assert_valid_view(&v);
        let d2 = decide_scout(&v, &mut mem, &cfg);
        assert!(matches!(d2, ScoutDecision::Fetch(f) if f.patch_index == 0));
    }
}
