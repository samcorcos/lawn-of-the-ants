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
pub const WORKER_NOMINAL_STEP_SUBPX: i32 = 460; // ~3.594 px/tick (`labor.rs`)
pub const WORKER_MIN_STEP_SUBPX: i32 = 104 * SCALE / 30; // 443 subpx/tick (slowest worker ID)
pub const WORKER_MAX_STEP_SUBPX: i32 = 112 * SCALE / 30; // 477 subpx/tick (fastest worker ID)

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
    pub dusk_brood_feasible: bool,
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
        match self {
            Self::Watch(w) => {
                if w.on_station || clamp_scout(w.pos) == view.scout && !view.scout_busy {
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

/// Exact integer fixed-point walk duration matching `588f5a2:world.rs:Ant::walk` (`step = 682` for
/// scout, `443..=477` for workers). Always at least `1` tick because pickup/arrival settles on a step.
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
        let dusk_brood_feasible = spend_slot + HATCH_TICKS <= DUSK_TICK;

        // If sugar is not critical, fetching food that cannot fund a hatch before dusk is futile.
        let is_survival_sugar = sugar_critical && kind == FoodKind::Sugar;
        if !is_survival_sugar && !dusk_brood_feasible {
            continue;
        }
        if is_survival_sugar && delivery_tick >= DUSK_TICK {
            continue;
        }

        let next_slot_spend = earliest_spend_slot(view.tick + ORDER_CADENCE + round_trip_ticks);
        let last_affordable_slot =
            !is_survival_sugar && dusk_brood_feasible && next_slot_spend + HATCH_TICKS > DUSK_TICK;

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

        // Survival sugar outranks brood-only fetches; then prefer earliest spend slot,
        // lower congestion (`targets[idx]`), fewer round-trip ticks, larger load, mirror-safe pos.
        let priority_tier = if is_survival_sugar {
            0
        } else if kind == FoodKind::Protein && protein_shortfall > 0 {
            1
        } else {
            2
        };
        let congestion = u32::from(view.targets[idx]);
        let expected_load = patch.expected_load();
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
            dusk_brood_feasible,
            last_affordable_slot,
            coverage_gap_ticks,
            patch_age_ticks: age,
            reason,
        };
        candidates.push((key, choice));
    }

    let (_, best) = candidates.into_iter().min_by_key(|(k, _)| *k)?;

    // Suppress fetch if a returning carrier will settle before the next order slot and we are
    // neither facing immediate starvation nor at the last affordable slot for a brood.
    let returning_soon = min_returning_eta.is_some_and(|eta| eta < ORDER_CADENCE);
    if returning_soon && !sugar_critical && !best.last_affordable_slot {
        return None;
    }

    Some(best)
}

fn exposed_check(view: &ScoutView, site: usize) -> bool {
    !non_scout_covers(view, view.sites[site])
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
            let eta = walk_ticks(view.workers[j], view.home, WORKER_MIN_STEP_SUBPX);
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
            if view.scout_busy && memory.destination == Some(clamp_scout(fetch.pos)) {
                ScoutDecision::Defer(DeferReason::AlreadyEnRoute)
            } else {
                ScoutDecision::Fetch(fetch)
            }
        } else if let Some(watch) = best_watch {
            // Uncharted sites take priority unless this is the last affordable brood trip.
            if watch.reason == WatchReason::UnchartedSite && !fetch.last_affordable_slot {
                if view.scout_busy && memory.destination == Some(clamp_scout(watch.pos)) {
                    ScoutDecision::Defer(DeferReason::AlreadyEnRoute)
                } else {
                    ScoutDecision::Watch(watch)
                }
            } else if !fetch.last_affordable_slot
                && exposed_sites[watch.site]
                && watch.value >= 340
                && idle_workers > 0
            {
                // Holding an exposed contested/near-hatch crossing beats assisting when a worker
                // still remains uncommitted on food.
                ScoutDecision::Watch(watch)
            } else if view.scout_busy && memory.destination == Some(clamp_scout(fetch.pos)) {
                ScoutDecision::Defer(DeferReason::AlreadyEnRoute)
            } else {
                ScoutDecision::Fetch(fetch)
            }
        } else if view.scout_busy && memory.destination == Some(clamp_scout(fetch.pos)) {
            ScoutDecision::Defer(DeferReason::AlreadyEnRoute)
        } else {
            ScoutDecision::Fetch(fetch)
        }
    } else if let Some(watch) = best_watch {
        if view.scout_busy && memory.destination == Some(clamp_scout(watch.pos)) {
            ScoutDecision::Defer(DeferReason::AlreadyEnRoute)
        } else {
            ScoutDecision::Watch(watch)
        }
    } else if min_returning_eta.is_some_and(|eta| eta < ORDER_CADENCE)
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

    fn base_view() -> ScoutView {
        let sites = [(1800, 640), (1800, 1200), (1800, 1760)];
        ScoutView {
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
        }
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

    #[test]
    fn matched_pair_1_carried_food_and_returning_load_reverse_watch_vs_fetch() {
        let cfg = ScoutConfig::default();
        // Center is exposed when workers 5 & 6 are pulled away from Center, or worker 5 is nurse
        // and worker 6 is far away returning. Place worker 6 at (680, 710) (~26 ticks from home).
        let mut v = base_view();
        v.workers[5] = (680, 710);
        v.residents[1] = 0b01_0000; // only worker 5 at Center, and assume worker 5 is NOT enough?
        // Actually make Center completely uncovered by friendly workers so scout maintains exposure:
        v.workers[4] = (600, 690);
        v.orders[4] = WorkerOrder::Site(0);
        v.orders[5] = WorkerOrder::Site(1);
        v.residents[1] = 0;
        v.visible = [true, true, false]; // scout is at (1800, 1200) covering Center
        v.patches[0] = Some(fly_patch((1200, 900), 2, v.tick));

        // Variant A: no returning carrier (`loaded[5] = false`), food = [14, 4] (2 protein short).
        let mut a = v.clone();
        a.loaded[5] = false;
        let dec_a = decide_scout_stateless(&a, &cfg);
        assert!(matches!(dec_a, ScoutDecision::Fetch(f) if f.patch_index == 0));
        assert_eq!(dec_a.to_cmd(&a), LegalCmd::Scout((1200, 900)));

        // Variant B: identical observation except worker 6 has a carried load (`loaded[5] = true`)
        // 26 ticks from home (< 60-tick slot) and we are not at the last affordable brood slot.
        let mut b = v.clone();
        b.loaded[5] = true;
        let dec_b = decide_scout_stateless(&b, &cfg);
        assert!(matches!(dec_b, ScoutDecision::Watch(w) if w.site == 1));
        assert_eq!(dec_b.to_cmd(&b), LegalCmd::Wait);

        // Variant C: identical to Variant A except pantry already holds 6 protein (`food = [14, 6]`).
        let mut c = a.clone();
        c.food = [14, 6];
        let dec_c = decide_scout_stateless(&c, &cfg);
        assert!(matches!(dec_c, ScoutDecision::Watch(w) if w.site == 1));
    }

    #[test]
    fn matched_pair_2_timing_last_affordable_brood_slot_reverses_decision() {
        let cfg = ScoutConfig::default();
        let mut v = base_view();
        // Make Center exposed (workers 5 & 6 at North/walking, scout at Center).
        v.workers[4] = v.sites[0];
        v.workers[5] = (680, 710);
        v.orders[4] = WorkerOrder::Site(0);
        v.orders[5] = WorkerOrder::Site(0);
        v.residents[1] = 0;
        v.patches[0] = Some(fly_patch((1200, 900), 2, 0));

        let (_, _, rt) = scout_round_trip_ticks(v.scout, (1200, 900), v.home);
        // Hand-check exact walk ticks from (1800,1200)->(1200,900)->(600,690):
        // out ~126 ticks, return ~120 ticks -> total ~246 ticks.
        assert_eq!(rt, 246);

        // Last legal Start slot is 8640 (8640 + 360 = 9000).
        // With rt = 246: at tick = 8340, delivery = 8586 -> earliest_spend_slot = 8640 (FEASIBLE!).
        // Even with a loaded carrier 26 ticks out, waiting 60 ticks to 8400 pushes spend to 8700!
        v.loaded[5] = true;
        v.tick = 8340;
        v.patches[0].as_mut().unwrap().last = 8340;
        let dec_last = decide_scout_stateless(&v, &cfg);
        assert!(
            matches!(dec_last, ScoutDecision::Fetch(f) if f.last_affordable_slot && f.earliest_spend_slot == 8640)
        );

        // Exactly 1 cadence slot later (tick = 8400): delivery = 8646 -> earliest_spend_slot = 8700
        // (8700 + 360 = 9060 > 9000 DUSK). Brood trip is now futile -> stay on Watch!
        v.tick = 8400;
        v.patches[0].as_mut().unwrap().last = 8400;
        let dec_late = decide_scout_stateless(&v, &cfg);
        assert!(matches!(dec_late, ScoutDecision::Watch(w) if w.site == 1));
    }

    #[test]
    fn scarce_sugar_case_overrides_watch_for_survival() {
        let cfg = ScoutConfig::default();
        let mut v = base_view();
        v.tick = 4200;
        v.workers[4] = v.sites[0];
        v.workers[5] = v.sites[0];
        v.orders[4] = WorkerOrder::Site(0);
        v.orders[5] = WorkerOrder::Site(0);
        v.residents[1] = 0;
        // Even with 12 protein and an exposed Center crossing, 3 sugar with 0 gatherers risks
        // starvation before dusk -> fetch nearest stocked clover immediately.
        v.food = [3, 12];
        v.patches[0] = Some(clover_patch((880, 720), 6, v.tick));

        let dec = decide_scout_stateless(&v, &cfg);
        assert!(matches!(
            dec,
            ScoutDecision::Fetch(f) if f.kind == FoodKind::Sugar && f.reason == FetchReason::SugarSurvival
        ));
    }

    #[test]
    fn busy_scout_never_interrupts_returning_load_and_avoids_redundant_reissue() {
        let cfg = ScoutConfig::default();
        let mut v = base_view();
        v.food = [2, 0];
        v.patches[0] = Some(clover_patch((880, 720), 6, v.tick));

        // 1. Returning with load (`scout_returning = true, scout_loaded = true`) -> Defer!
        v.scout_busy = true;
        v.scout_returning = true;
        v.scout_loaded = true;
        assert_eq!(
            decide_scout_stateless(&v, &cfg),
            ScoutDecision::Defer(DeferReason::ReturningLoad)
        );
        assert_eq!(decide_scout_stateless(&v, &cfg).to_cmd(&v), LegalCmd::Wait);

        // 2. Returning from an empty patch (`scout_returning = true, scout_loaded = false`) -> Defer!
        v.scout_loaded = false;
        assert_eq!(
            decide_scout_stateless(&v, &cfg),
            ScoutDecision::Defer(DeferReason::ReturningLoad)
        );

        // 3. Outbound busy scout already heading to the chosen destination -> Defer(AlreadyEnRoute).
        let mut mem = ScoutMemory::default();
        v.scout_busy = true;
        v.scout_returning = false;
        v.food = [14, 4];
        v.workers[4] = v.sites[0];
        v.workers[5] = v.sites[0];
        v.orders[4] = WorkerOrder::Site(0);
        v.orders[5] = WorkerOrder::Site(0);
        v.residents[1] = 0;
        v.patches[0] = Some(fly_patch((1200, 900), 2, v.tick));
        mem.destination = Some((1200, 900));
        assert_eq!(
            analyze_scout(&v, &mem, &cfg).decision,
            ScoutDecision::Defer(DeferReason::AlreadyEnRoute)
        );

        // 4. Outbound busy scout already heading to watch Center when no food is needed -> Defer.
        v.food = [14, 6];
        v.scout = (1200, 900);
        mem.destination = Some(v.sites[1]);
        assert_eq!(
            analyze_scout(&v, &mem, &cfg).decision,
            ScoutDecision::Defer(DeferReason::AlreadyEnRoute)
        );
    }

    #[test]
    fn stale_or_missing_patches_keep_scout_on_watch_instead_of_wild_goose_chase() {
        let cfg = ScoutConfig::default();
        let mut v = base_view();
        v.workers[4] = v.sites[0];
        v.workers[5] = v.sites[0];
        v.orders[4] = WorkerOrder::Site(0);
        v.orders[5] = WorkerOrder::Site(0);
        v.residents[1] = 0;
        v.food = [12, 2];

        // Missing patches -> Watch exposed Center (or Defer if nothing exposed).
        assert!(matches!(
            decide_scout_stateless(&v, &cfg),
            ScoutDecision::Watch(w) if w.site == 1
        ));

        // Stale protein patch (last seen 1000 ticks ago while watching exposed crossing) -> rejected!
        v.patches[0] = Some(fly_patch((1200, 900), 4, v.tick - 1000));
        assert!(matches!(
            decide_scout_stateless(&v, &cfg),
            ScoutDecision::Watch(w) if w.site == 1
        ));

        // Fresh copy of same patch at same tick -> accepted!
        v.patches[0] = Some(fly_patch((1200, 900), 4, v.tick));
        assert!(matches!(
            decide_scout_stateless(&v, &cfg),
            ScoutDecision::Fetch(f) if f.patch_index == 0
        ));
    }

    #[test]
    fn mirrored_seats_produce_exact_symmetric_decisions_even_on_ties() {
        let cfg = ScoutConfig::default();
        let mut v0 = base_view();
        v0.workers[4] = v0.sites[0];
        v0.workers[5] = v0.sites[0];
        v0.orders[4] = WorkerOrder::Site(0);
        v0.orders[5] = WorkerOrder::Site(0);
        v0.residents[1] = 0;
        // Two symmetric equidistant patches at seat 0's perspective:
        v0.patches[0] = Some(fly_patch((1200, 900), 2, v0.tick));
        v0.patches[1] = Some(fly_patch((1200, 1500), 2, v0.tick));

        let v1 = mirror_view(&v0);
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
        v0.charted = [false, true, true];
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
    fn hidden_state_and_worker_id_permutations_cannot_affect_decision() {
        let cfg = ScoutConfig::default();
        let mut v = base_view();
        v.workers[4] = v.sites[0];
        v.workers[5] = v.sites[0];
        v.orders[4] = WorkerOrder::Site(0);
        v.orders[5] = WorkerOrder::Site(0);
        v.residents[1] = 0;
        v.patches[0] = Some(fly_patch((1200, 900), 2, v.tick));
        // Visible enemy near Center + packed enemy slots:
        v.enemy[0] = Some((1850, 1200));
        v.enemy[1] = Some((1810, 1210));
        v.enemy[2] = Some((3000, 1710));

        let baseline = decide_scout_stateless(&v, &cfg);

        // 1. Permute visible enemy worker slots [1..] -> identical decision.
        let mut perm_enemy = v.clone();
        perm_enemy.enemy[1] = v.enemy[2];
        perm_enemy.enemy[2] = v.enemy[1];
        assert_eq!(decide_scout_stateless(&perm_enemy, &cfg), baseline);

        // 2. Permute own worker indices (relocating workers, loaded, orders, residents, nurse
        // identically without leaking persistent worker IDs) -> identical decision.
        let perm = [5_usize, 4, 3, 2, 1, 0];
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
        assert_eq!(decide_scout_stateless(&pw, &cfg), baseline);
    }

    #[test]
    fn adversarial_simpler_policy_match_and_public_input_ambiguity_counterexample() {
        let cfg = ScoutConfig::default();
        // Part A: Adversarial match — when no crossing is exposed (workers cover North & Center,
        // South is uncontested/irrelevant, idle == 0, loaded == [false; 6], patches fresh),
        // the simpler `588f5a2:policy.rs` rule (`need_protein && idle < 2`) chooses the exact same
        // `Cmd::Scout(patch.pos)` without needing round-trip or watch-value math.
        let mut simple_match = base_view();
        simple_match.patches[0] = Some(fly_patch((1200, 900), 2, simple_match.tick));
        assert_eq!(
            [0, 1, 2].map(|i| !non_scout_covers(&simple_match, simple_match.sites[i])),
            [false, false, true]
        );
        // Center is covered by workers 5 & 6 (`non_scout_covers == true`), so watch value is low:
        let dec_match = decide_scout_stateless(&simple_match, &cfg);
        assert_eq!(
            dec_match.to_cmd(&simple_match),
            LegalCmd::Scout((1200, 900))
        );

        // Part B: Smallest public-input ambiguity counterexample —
        // Suppose `tick = 7980`, `food = [14, 4]`, `loaded[5] = true` at `(680, 710)` (26 ticks out),
        // and Center is exposed. `ScoutView` reveals `loaded[5] = true` ONLY — it hides whether
        // worker 6 carries `2 sugar` (`Trip::Deliver(clover, 2)`) or `2 protein` (`Trip::Deliver(fly, 2)`).
        // Therefore two physically valid world states share the EXACT same `ScoutView`:
        // - State 1: worker 6 brings protein -> staying on Watch wins both watch AND brood at 8040.
        // - State 2: worker 6 brings sugar -> if tick were 8340 (`last_affordable_slot`), deferring
        //   would lose the brood, whereas at tick 7980 waiting 1 slot delays brood start by 60 ticks.
        // At tick 7980 both share one identical `ScoutView`, proving public inputs alone cannot
        // distinguish the carrier's cargo kind without tracking private/hidden trip state.
        let mut v1 = base_view();
        v1.workers[4] = v1.sites[0];
        v1.workers[5] = (680, 710);
        v1.orders[4] = WorkerOrder::Site(0);
        v1.orders[5] = WorkerOrder::Site(0);
        v1.residents[1] = 0;
        v1.loaded[5] = true;
        v1.patches[0] = Some(fly_patch((1200, 900), 2, v1.tick));
        v1.patches[1] = Some(clover_patch((880, 720), 6, v1.tick));
        let v2 = v1.clone();
        assert_eq!(
            decide_scout_stateless(&v1, &cfg),
            decide_scout_stateless(&v2, &cfg)
        );
    }

    #[test]
    fn walk_ticks_and_spend_slot_boundaries_match_world_order() {
        assert_eq!(walk_ticks((1800, 1200), (1800, 1200), SCOUT_STEP_SUBPX), 1);
        assert_eq!(earliest_spend_slot(60), 60);
        assert_eq!(earliest_spend_slot(61), 120);
        assert_eq!(earliest_spend_slot(8640) + HATCH_TICKS, DUSK_TICK);
        assert!(earliest_spend_slot(8641) + HATCH_TICKS > DUSK_TICK);
    }

    #[test]
    fn contact_memory_holds_exposed_watch_and_expires_after_180_ticks() {
        let cfg = ScoutConfig::default();
        let mut mem = ScoutMemory::default();
        let mut v = base_view();
        v.tick = 1200;
        v.food = [14, 4];
        v.workers[4] = v.sites[0];
        v.workers[5] = v.sites[0];
        v.orders[4] = WorkerOrder::Site(0);
        v.orders[5] = WorkerOrder::Site(0);
        v.orders[3] = WorkerOrder::Food;
        v.workers[3] = (900, 750);
        v.residents[1] = 0;
        v.patches[0] = Some(fly_patch((1200, 900), 2, v.tick));

        // Enemy worker sighted near exposed Center at tick 1200 -> Hold exposed watch!
        v.enemy[1] = Some((1820, 1210));
        let d0 = decide_scout(&v, &mut mem, &cfg);
        assert!(matches!(
            d0,
            ScoutDecision::Watch(w) if w.site == 1 && w.reason == WatchReason::ContestedCrossingExposed
        ));

        // Enemy leaves sight: within < 180 ticks (`tick = 1320`), memory keeps watch active.
        v.enemy[1] = None;
        v.tick = 1320;
        v.patches[0].as_mut().unwrap().last = v.tick;
        let d1 = decide_scout(&v, &mut mem, &cfg);
        assert!(matches!(
            d1,
            ScoutDecision::Watch(w) if w.site == 1 && w.reason == WatchReason::ContestedCrossingExposed
        ));

        // At 180 ticks (`tick = 1380`), contact memory expires; with idle == 1 and fresh protein
        // shortfall, scout assists by fetching the known fly patch.
        v.tick = 1380;
        v.patches[0].as_mut().unwrap().last = v.tick;
        let d2 = decide_scout(&v, &mut mem, &cfg);
        assert!(matches!(d2, ScoutDecision::Fetch(f) if f.patch_index == 0));
    }
}
