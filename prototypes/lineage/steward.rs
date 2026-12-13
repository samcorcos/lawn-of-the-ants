//! Isolated decision test for regional lineage stewardship (Issue #56, Refs #38).
//!
//! Compares staying with the Parent generalist network, taking stewardship of a
//! Daughter lineage carrying one fictional costly trait (`DelayExposedCrossings`),
//! and an automatic policy (`AutoMoisture`) that selects solely from observed
//! moisture. Replays all regimes from a single `SavedSplitState` with the
//! unchosen branch active under AI and again with the unchosen branch frozen as
//! a removal control.
//!
//! Repro:
//!   rustfmt --edition 2024 --check prototypes/lineage/steward.rs
//!   rustc --edition=2024 --test -D warnings prototypes/lineage/steward.rs -o /tmp/steward-test-56
//!   /tmp/steward-test-56 --nocapture

#![forbid(unsafe_code)]

use std::collections::{BTreeMap, BTreeSet};
use std::fmt;

pub const HORIZON: usize = 24;
pub const INITIAL_FRUIT: u8 = 6;
pub const WORKERS_PER_BRANCH: u8 = 4;
pub const INITIAL_SUPPLIES: u16 = 9;
pub const MOISTURE_THRESHOLD: u8 = 50;
pub const MIDDAY_PEAK_END: usize = 5;
pub const RIVAL_HARVEST_PER_TICK: u8 = 5;
pub const DEFAULT_ORDER_TICK: usize = 1;
pub const PLAYER_OBJECTIVE_TARGET: u16 = 3;

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum BranchId {
    Parent,
    Daughter,
}

impl fmt::Display for BranchId {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Parent => f.write_str("Parent"),
            Self::Daughter => f.write_str("Daughter"),
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum CrossingTrait {
    /// Crosses exposed stone immediately with no hesitation.
    ImmediateGeneralist,
    /// Fictional costly trait: pauses before exposed crossings (5 ticks in midday heat, 2 otherwise).
    DelayExposedCrossings,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Weather {
    /// Moist, cool conditions (80% moisture): midday heat hazard inactive.
    Wet,
    /// Dry midday heat (20% moisture): exposed crossings before `MIDDAY_PEAK_END` suffer attrition.
    HotDry,
}

impl Weather {
    pub const fn moisture(self) -> u8 {
        match self {
            Self::Wet => 80,
            Self::HotDry => 20,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Policy {
    StayParent,
    ChooseDaughter,
    /// Automatic policy: selects Daughter iff observed moisture < `MOISTURE_THRESHOLD`.
    AutoMoisture,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SubsequentOrder {
    /// Standard cadence: 1 worker dispatched per tick when idle.
    HoldSteady,
    /// One-time surge: up to 3 idle workers dispatched across the order tick and the next tick.
    CommitBurst,
    /// Wait out midday sun: pause dispatches while `tick < MIDDAY_PEAK_END`.
    Conserve,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ControlMode {
    /// Unchosen branch remains active under local AI on the same shared patch.
    ActiveUnchosen,
    /// Removal control: unchosen branch is frozen after split.
    FrozenUnchosen,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct WorkerId(pub u8);

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct FoodId(pub u8);

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum WorkerTask {
    AtNest,
    CrossingOutbound {
        depart_tick: usize,
        arrive_patch_tick: usize,
        will_fail_heat: bool,
    },
    Returning {
        arrive_nest_tick: usize,
        cargo: Option<FoodId>,
    },
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Worker {
    pub id: WorkerId,
    pub home: BranchId,
    pub scars: u8,
    pub task: WorkerTask,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct BranchState {
    pub id: BranchId,
    pub crossing_trait: CrossingTrait,
    pub supplies: u16,
    pub supplies_spent: u16,
    pub crossings_started: u16,
    pub delivered_fruit: u16,
    pub wasted_trips: u16,
    pub new_scars: u16,
    pub missed_patch: u16,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum RecognitionStatus {
    /// Short-term CHC/soil odor divergence interrupts transfers within one colony lifetime.
    BrokenCue,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum GeneFlowStatus {
    /// Reproductive dispersal (e.g., mating flights) continues unless a multi-generation barrier forms.
    OpenViaDispersal,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum TaxonLabel {
    SameSpeciesDivergingLineage,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct BiologyClocks {
    pub recognition: RecognitionStatus,
    pub gene_flow: GeneFlowStatus,
    pub generations_elapsed: u32,
    pub taxon: TaxonLabel,
    pub is_new_species: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Attribution {
    SharedPreSplit,
    Branch(BranchId),
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct AttributionRecord {
    pub food: FoodId,
    pub branch: BranchId,
    pub credited_to_player: bool,
}

/// Local test-only progress tracker (separate from #48; writes no real campaign victory).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ProgressLedger {
    pub pre_split_milestones: Vec<(&'static str, Attribution)>,
    pub objective_target: u16,
    pub player_progress: u16,
    pub records: Vec<AttributionRecord>,
}

impl ProgressLedger {
    pub fn objective_met(&self) -> bool {
        self.player_progress >= self.objective_target
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum DecisionError {
    AlreadyCommitted,
    StaleSplitEpoch,
    OrderLimitReached,
    InvalidOrderTick,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct RivalSpec {
    pub arrival_tick: Option<usize>,
    /// Earliest tick when rival approach becomes observable to the player.
    pub visible_at_tick: usize,
    /// Unseen off-fog rival activity that must never leak before `visible_at_tick`.
    pub unseen_traffic: u16,
}

impl RivalSpec {
    pub const fn none() -> Self {
        Self {
            arrival_tick: None,
            visible_at_tick: usize::MAX,
            unseen_traffic: 0,
        }
    }

    pub const fn visible(arrival_tick: usize) -> Self {
        Self {
            arrival_tick: Some(arrival_tick),
            visible_at_tick: 0,
            unseen_traffic: 0,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct PreviewSnapshot {
    pub split_epoch: u32,
    pub observed_moisture: u8,
    pub visible_rival_eta: Option<usize>,
    pub parent_supplies: u16,
    pub daughter_supplies: u16,
    pub parent_trait: CrossingTrait,
    pub daughter_trait: CrossingTrait,
    pub unfinished_orders: u8,
    pub retained_losses: u16,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct PlayerView {
    pub tick: usize,
    pub stewarded: BranchId,
    pub observed_moisture: u8,
    pub visible_rival_eta: Option<usize>,
    pub patch_fruit_seen: u8,
    pub own_delivered: u16,
    pub own_wasted: u16,
    pub own_supplies: u16,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SavedSplitState {
    pub split_epoch: u32,
    pub weather: Weather,
    pub rival: RivalSpec,
    pub landmarks: [&'static str; 3],
    pub historical_losses: u16,
    pub historical_scars: Vec<&'static str>,
    pub unfinished_orders: u8,
    pub patch_fruit: Vec<FoodId>,
    pub parent: BranchState,
    pub daughter: BranchState,
    pub workers: Vec<Worker>,
    pub biology: BiologyClocks,
}

impl SavedSplitState {
    pub fn new(weather: Weather, rival: RivalSpec) -> Self {
        let mut workers = Vec::with_capacity(usize::from(WORKERS_PER_BRANCH) * 2);
        for i in 0..WORKERS_PER_BRANCH {
            workers.push(Worker {
                id: WorkerId(i + 1),
                home: BranchId::Parent,
                scars: u8::from(i == 0),
                task: WorkerTask::AtNest,
            });
        }
        for i in 0..WORKERS_PER_BRANCH {
            workers.push(Worker {
                id: WorkerId(WORKERS_PER_BRANCH + i + 1),
                home: BranchId::Daughter,
                scars: u8::from(i == 0),
                task: WorkerTask::AtNest,
            });
        }

        Self {
            split_epoch: 1,
            weather,
            rival,
            landmarks: ["PatioCrack", "FlowerpotDetour", "StoneBorderSplit"],
            historical_losses: 2,
            historical_scars: vec!["MiddayPatioLoss@pre"],
            unfinished_orders: 1,
            patch_fruit: (1..=INITIAL_FRUIT).map(FoodId).collect(),
            parent: BranchState {
                id: BranchId::Parent,
                crossing_trait: CrossingTrait::ImmediateGeneralist,
                supplies: INITIAL_SUPPLIES,
                supplies_spent: 0,
                crossings_started: 0,
                delivered_fruit: 0,
                wasted_trips: 0,
                new_scars: 0,
                missed_patch: 0,
            },
            daughter: BranchState {
                id: BranchId::Daughter,
                crossing_trait: CrossingTrait::DelayExposedCrossings,
                supplies: INITIAL_SUPPLIES,
                supplies_spent: 0,
                crossings_started: 0,
                delivered_fruit: 0,
                wasted_trips: 0,
                new_scars: 0,
                missed_patch: 0,
            },
            workers,
            biology: BiologyClocks {
                recognition: RecognitionStatus::BrokenCue,
                gene_flow: GeneFlowStatus::OpenViaDispersal,
                generations_elapsed: 0,
                taxon: TaxonLabel::SameSpeciesDivergingLineage,
                is_new_species: false,
            },
        }
    }

    pub fn preview(&self) -> PreviewSnapshot {
        let visible_rival_eta = if self.rival.visible_at_tick == 0 {
            self.rival.arrival_tick
        } else {
            None
        };
        PreviewSnapshot {
            split_epoch: self.split_epoch,
            observed_moisture: self.weather.moisture(),
            visible_rival_eta,
            parent_supplies: self.parent.supplies,
            daughter_supplies: self.daughter.supplies,
            parent_trait: self.parent.crossing_trait,
            daughter_trait: self.daughter.crossing_trait,
            unfinished_orders: self.unfinished_orders,
            retained_losses: self.historical_losses,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Simulation {
    pub tick: usize,
    pub split_epoch: u32,
    pub weather: Weather,
    pub rival: RivalSpec,
    pub control_mode: ControlMode,
    pub stewarded: Option<BranchId>,
    pub ownership_changes: u8,
    pub subsequent_order: Option<(usize, SubsequentOrder)>,
    pub landmarks: [&'static str; 3],
    pub historical_losses: u16,
    pub historical_scars: Vec<&'static str>,
    pub unfinished_orders: u8,
    pub patch_fruit: Vec<FoodId>,
    pub rival_taken: Vec<FoodId>,
    pub parent: BranchState,
    pub daughter: BranchState,
    pub workers: Vec<Worker>,
    pub biology: BiologyClocks,
    pub ledger: ProgressLedger,
    view: PlayerView,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Outcome {
    pub stewarded: BranchId,
    pub order_used: SubsequentOrder,
    pub delivered_fruit: u16,
    pub unchosen_delivered: u16,
    pub rival_taken: usize,
    pub wasted_trips: u16,
    pub new_scars: u16,
    pub supplies_spent: u16,
    pub net_score: i32,
}

impl Simulation {
    pub fn from_split(saved: &SavedSplitState, control_mode: ControlMode) -> Self {
        let view = PlayerView {
            tick: 0,
            stewarded: BranchId::Parent,
            observed_moisture: saved.weather.moisture(),
            visible_rival_eta: if saved.rival.visible_at_tick == 0 {
                saved.rival.arrival_tick
            } else {
                None
            },
            patch_fruit_seen: saved.patch_fruit.len() as u8,
            own_delivered: 0,
            own_wasted: 0,
            own_supplies: saved.parent.supplies,
        };
        Self {
            tick: 0,
            split_epoch: saved.split_epoch,
            weather: saved.weather,
            rival: saved.rival,
            control_mode,
            stewarded: None,
            ownership_changes: 0,
            subsequent_order: None,
            landmarks: saved.landmarks,
            historical_losses: saved.historical_losses,
            historical_scars: saved.historical_scars.clone(),
            unfinished_orders: saved.unfinished_orders,
            patch_fruit: saved.patch_fruit.clone(),
            rival_taken: Vec::new(),
            parent: saved.parent.clone(),
            daughter: saved.daughter.clone(),
            workers: saved.workers.clone(),
            biology: saved.biology,
            ledger: ProgressLedger {
                pre_split_milestones: vec![("RootTrailEstablished", Attribution::SharedPreSplit)],
                objective_target: PLAYER_OBJECTIVE_TARGET,
                player_progress: 0,
                records: Vec::new(),
            },
            view,
        }
    }

    pub fn view(&self) -> PlayerView {
        self.view
    }

    pub fn choose_lineage(&mut self, epoch: u32, branch: BranchId) -> Result<(), DecisionError> {
        if epoch != self.split_epoch {
            return Err(DecisionError::StaleSplitEpoch);
        }
        if self.stewarded.is_some() {
            return Err(DecisionError::AlreadyCommitted);
        }
        self.stewarded = Some(branch);
        if branch != BranchId::Parent {
            self.ownership_changes += 1;
        }
        self.refresh_view();
        Ok(())
    }

    pub fn issue_subsequent_order(
        &mut self,
        order_tick: usize,
        order: SubsequentOrder,
    ) -> Result<(), DecisionError> {
        if order_tick == 0 || order_tick < self.tick {
            return Err(DecisionError::InvalidOrderTick);
        }
        if self.subsequent_order.is_some() {
            return Err(DecisionError::OrderLimitReached);
        }
        self.subsequent_order = Some((order_tick, order));
        Ok(())
    }

    pub fn branch(&self, id: BranchId) -> &BranchState {
        match id {
            BranchId::Parent => &self.parent,
            BranchId::Daughter => &self.daughter,
        }
    }

    fn branch_mut(&mut self, id: BranchId) -> &mut BranchState {
        match id {
            BranchId::Parent => &mut self.parent,
            BranchId::Daughter => &mut self.daughter,
        }
    }

    /// Runs a single tick in deterministic order:
    /// 1) worker arrivals & nest returns,
    /// 2) rival harvest,
    /// 3) dispatches for active branches,
    /// 4) update fog-filtered `PlayerView`,
    /// 5) assert worker and food conservation.
    pub fn step(&mut self) {
        let t = self.tick;
        assert!(self.stewarded.is_some(), "lineage must be committed first");
        assert!(t < HORIZON, "horizon exceeded");

        self.process_arrivals_and_returns(t);
        self.process_rival(t);
        self.dispatch_branch(BranchId::Parent, t);
        self.dispatch_branch(BranchId::Daughter, t);

        self.tick += 1;
        self.refresh_view();
        self.assert_invariants();
    }

    fn process_arrivals_and_returns(&mut self, t: usize) {
        let stewarded = self.stewarded.expect("committed");

        // Returns to nest complete first so idle workers are available on the same tick.
        for idx in 0..self.workers.len() {
            if let WorkerTask::Returning {
                arrive_nest_tick,
                cargo,
            } = self.workers[idx].task
                && arrive_nest_tick == t
            {
                let home = self.workers[idx].home;
                self.workers[idx].task = WorkerTask::AtNest;
                if let Some(food) = cargo {
                    self.branch_mut(home).delivered_fruit += 1;
                    let credited = home == stewarded;
                    if credited {
                        self.ledger.player_progress += 1;
                    }
                    self.ledger.records.push(AttributionRecord {
                        food,
                        branch: home,
                        credited_to_player: credited,
                    });
                }
            }
        }

        // Outbound arrivals reach the patch or turn back empty from heat collapse.
        for idx in 0..self.workers.len() {
            if let WorkerTask::CrossingOutbound {
                depart_tick,
                arrive_patch_tick,
                will_fail_heat,
            } = self.workers[idx].task
                && arrive_patch_tick == t
            {
                let home = self.workers[idx].home;
                if will_fail_heat {
                    self.workers[idx].scars += 1;
                    self.branch_mut(home).wasted_trips += 1;
                    self.branch_mut(home).new_scars += 1;
                    self.workers[idx].task = WorkerTask::Returning {
                        arrive_nest_tick: depart_tick + 4,
                        cargo: None,
                    };
                } else if !self.patch_fruit.is_empty() {
                    let food = self.patch_fruit.remove(0);
                    self.workers[idx].task = WorkerTask::Returning {
                        arrive_nest_tick: t + 2,
                        cargo: Some(food),
                    };
                } else {
                    self.branch_mut(home).missed_patch += 1;
                    self.workers[idx].task = WorkerTask::Returning {
                        arrive_nest_tick: t + 2,
                        cargo: None,
                    };
                }
            }
        }
    }

    fn process_rival(&mut self, t: usize) {
        if let Some(arrival) = self.rival.arrival_tick
            && t >= arrival
        {
            for _ in 0..RIVAL_HARVEST_PER_TICK {
                if self.patch_fruit.is_empty() {
                    break;
                }
                let food = self.patch_fruit.remove(0);
                self.rival_taken.push(food);
            }
        }
    }

    fn dispatch_cap(&self, branch: BranchId, t: usize) -> usize {
        let stewarded = self.stewarded.expect("committed");
        if branch != stewarded {
            return match self.control_mode {
                ControlMode::ActiveUnchosen => 1,
                ControlMode::FrozenUnchosen => 0,
            };
        }
        match self.subsequent_order {
            Some((ot, SubsequentOrder::CommitBurst)) if t == ot || t == ot + 1 => 3,
            Some((ot, SubsequentOrder::Conserve)) if t >= ot && t < MIDDAY_PEAK_END => 0,
            _ => 1,
        }
    }

    fn dispatch_branch(&mut self, branch: BranchId, t: usize) {
        let cap = self.dispatch_cap(branch, t);
        if cap == 0 {
            return;
        }
        let mut sent = 0;
        for idx in 0..self.workers.len() {
            if sent >= cap {
                break;
            }
            if self.workers[idx].home != branch || self.workers[idx].task != WorkerTask::AtNest {
                continue;
            }

            let trait_kind = self.branch(branch).crossing_trait;
            let (supply_cost, outbound_ticks, will_fail_heat) = crossing_profile(
                trait_kind,
                self.weather,
                t,
                self.branch(branch).crossings_started,
            );

            if self.branch(branch).supplies < supply_cost {
                break;
            }

            let b = self.branch_mut(branch);
            b.supplies -= supply_cost;
            b.supplies_spent += supply_cost;
            b.crossings_started += 1;

            self.workers[idx].task = WorkerTask::CrossingOutbound {
                depart_tick: t,
                arrive_patch_tick: t + outbound_ticks,
                will_fail_heat,
            };
            sent += 1;
        }
    }

    fn refresh_view(&mut self) {
        let stewarded = self.stewarded.unwrap_or(BranchId::Parent);
        let b = self.branch(stewarded);
        let visible_rival_eta = if self.tick >= self.rival.visible_at_tick {
            self.rival.arrival_tick
        } else {
            None
        };
        self.view = PlayerView {
            tick: self.tick,
            stewarded,
            observed_moisture: self.weather.moisture(),
            visible_rival_eta,
            patch_fruit_seen: self.patch_fruit.len() as u8,
            own_delivered: b.delivered_fruit,
            own_wasted: b.wasted_trips,
            own_supplies: b.supplies,
        };
    }

    pub fn assert_invariants(&self) {
        // 1. Worker identity & count conservation.
        let mut seen_workers = BTreeSet::new();
        let mut parent_workers = 0u8;
        let mut daughter_workers = 0u8;
        for w in &self.workers {
            assert!(seen_workers.insert(w.id), "duplicate worker {:?}", w.id);
            match w.home {
                BranchId::Parent => parent_workers += 1,
                BranchId::Daughter => daughter_workers += 1,
            }
        }
        assert_eq!(parent_workers, WORKERS_PER_BRANCH);
        assert_eq!(daughter_workers, WORKERS_PER_BRANCH);

        // 2. Food conservation & single attribution across patch, carriers, deliveries, rival.
        let mut seen_food = BTreeMap::<FoodId, &'static str>::new();
        for &f in &self.patch_fruit {
            assert!(seen_food.insert(f, "patch").is_none(), "dup food {f:?}");
        }
        for w in &self.workers {
            if let WorkerTask::Returning { cargo: Some(f), .. } = w.task {
                assert!(seen_food.insert(f, "carrier").is_none(), "dup food {f:?}");
            }
        }
        for rec in &self.ledger.records {
            assert!(
                seen_food.insert(rec.food, "delivered").is_none(),
                "dup food {:?}",
                rec.food
            );
        }
        for &f in &self.rival_taken {
            assert!(seen_food.insert(f, "rival").is_none(), "dup food {f:?}");
        }
        assert_eq!(seen_food.len(), usize::from(INITIAL_FRUIT));

        // 3. Retention of old losses/scars and pre-split milestone single attribution.
        assert!(self.historical_losses >= 2);
        assert!(!self.historical_scars.is_empty());
        assert_eq!(self.ledger.pre_split_milestones.len(), 1);
        assert!(self.ownership_changes <= 1);
    }

    pub fn outcome(&self) -> Outcome {
        let stewarded = self.stewarded.expect("committed");
        let own = self.branch(stewarded);
        let unchosen = self.branch(match stewarded {
            BranchId::Parent => BranchId::Daughter,
            BranchId::Daughter => BranchId::Parent,
        });
        let order_used = self
            .subsequent_order
            .map_or(SubsequentOrder::HoldSteady, |(_, o)| o);
        let net_score = i32::from(own.delivered_fruit) * 10
            - i32::from(own.wasted_trips) * 4
            - i32::from(own.new_scars) * 3
            - i32::from(own.supplies_spent);

        Outcome {
            stewarded,
            order_used,
            delivered_fruit: own.delivered_fruit,
            unchosen_delivered: unchosen.delivered_fruit,
            rival_taken: self.rival_taken.len(),
            wasted_trips: own.wasted_trips,
            new_scars: own.new_scars,
            supplies_spent: own.supplies_spent,
            net_score,
        }
    }
}

/// Pure trait physics:
/// - `ImmediateGeneralist` crosses immediately (2 ticks). In `HotDry` midday (`tick < 5`),
///   every crossing burns 3 supplies and every odd crossing collapses from heat (`arrive_patch`
///   becomes turnaround point at `tick + 2` before returning empty).
/// - `DelayExposedCrossings` pauses at the border (`+5` ticks in `HotDry` midday, `+2` otherwise),
///   avoiding midday heat failure and keeping supply cost at 1, at the price of slower arrival.
const fn crossing_profile(
    trait_kind: CrossingTrait,
    weather: Weather,
    depart_tick: usize,
    crossings_started: u16,
) -> (u16, usize, bool) {
    match (trait_kind, weather) {
        (CrossingTrait::ImmediateGeneralist, Weather::Wet) => (1, 2, false),
        (CrossingTrait::ImmediateGeneralist, Weather::HotDry) => {
            // Moist-adapted generalist pays high dry-air water/supply cost (3) on every
            // dry crossing, plus 50% midday heat collapse before `MIDDAY_PEAK_END`.
            let fails_heat = depart_tick < MIDDAY_PEAK_END && crossings_started % 2 == 1;
            (3, 2, fails_heat)
        }
        (CrossingTrait::DelayExposedCrossings, Weather::Wet) => (1, 4, false),
        (CrossingTrait::DelayExposedCrossings, Weather::HotDry) => {
            if depart_tick < MIDDAY_PEAK_END {
                (1, 7, false)
            } else {
                (1, 4, false)
            }
        }
    }
}

pub fn auto_moisture_choice(view: PlayerView) -> BranchId {
    if view.observed_moisture < MOISTURE_THRESHOLD {
        BranchId::Daughter
    } else {
        BranchId::Parent
    }
}

pub fn run_policy(
    weather: Weather,
    rival: RivalSpec,
    policy: Policy,
    order: Option<(usize, SubsequentOrder)>,
    control_mode: ControlMode,
) -> Outcome {
    let saved = SavedSplitState::new(weather, rival);
    let mut sim = Simulation::from_split(&saved, control_mode);
    let branch = match policy {
        Policy::StayParent => BranchId::Parent,
        Policy::ChooseDaughter => BranchId::Daughter,
        Policy::AutoMoisture => auto_moisture_choice(sim.view()),
    };
    sim.choose_lineage(saved.split_epoch, branch)
        .expect("initial split commit");
    if let Some((tick, ord)) = order {
        sim.issue_subsequent_order(tick, ord)
            .expect("single subsequent order");
    }
    for _ in 0..HORIZON {
        sim.step();
    }
    sim.outcome()
}

pub fn best_player_outcome(
    weather: Weather,
    rival: RivalSpec,
    policy: Policy,
    control_mode: ControlMode,
) -> Outcome {
    assert!(!matches!(policy, Policy::AutoMoisture));
    // Ordered so `max_by_key` retains `HoldSteady` on ties.
    let candidates = [
        Some((DEFAULT_ORDER_TICK, SubsequentOrder::Conserve)),
        Some((DEFAULT_ORDER_TICK, SubsequentOrder::CommitBurst)),
        Some((DEFAULT_ORDER_TICK, SubsequentOrder::HoldSteady)),
        None,
    ];
    candidates
        .into_iter()
        .map(|ord| run_policy(weather, rival, policy, ord, control_mode))
        .max_by_key(|o| (o.delivered_fruit, o.net_score))
        .expect("non-empty candidate list")
}

pub fn format_comparison_report() -> String {
    let mut out = String::new();
    out.push_str("=== Lineage Stewardship Decision Comparison (Issue #56) ===\n");
    out.push_str(
        "Weather | Rival | Parent(Hold) | Parent(Best) | Daughter(Best) | AutoMoisture | FrozenDelta(BestPlayer) | Winner\n",
    );

    let rival_cases = [
        ("None", RivalSpec::none()),
        ("t=0", RivalSpec::visible(0)),
        ("t=1", RivalSpec::visible(1)),
        ("t=3", RivalSpec::visible(3)),
        ("t=5", RivalSpec::visible(5)),
        ("t=8", RivalSpec::visible(8)),
        ("t=10", RivalSpec::visible(10)),
    ];

    for weather in [Weather::Wet, Weather::HotDry] {
        for (label, rival) in rival_cases {
            let p_hold = run_policy(
                weather,
                rival,
                Policy::StayParent,
                None,
                ControlMode::ActiveUnchosen,
            );
            let p_best = best_player_outcome(
                weather,
                rival,
                Policy::StayParent,
                ControlMode::ActiveUnchosen,
            );
            let d_best = best_player_outcome(
                weather,
                rival,
                Policy::ChooseDaughter,
                ControlMode::ActiveUnchosen,
            );
            let auto_m = run_policy(
                weather,
                rival,
                Policy::AutoMoisture,
                None,
                ControlMode::ActiveUnchosen,
            );

            let (best_policy, best_active) = if (p_best.delivered_fruit, p_best.net_score)
                >= (d_best.delivered_fruit, d_best.net_score)
            {
                (Policy::StayParent, p_best)
            } else {
                (Policy::ChooseDaughter, d_best)
            };
            let best_frozen = run_policy(
                weather,
                rival,
                best_policy,
                Some((DEFAULT_ORDER_TICK, best_active.order_used)),
                ControlMode::FrozenUnchosen,
            );
            let frozen_delta =
                i32::from(best_active.delivered_fruit) - i32::from(best_frozen.delivered_fruit);

            let winner = if (auto_m.delivered_fruit, auto_m.net_score)
                == (best_active.delivered_fruit, best_active.net_score)
            {
                "Tie(Auto=Player)"
            } else if best_policy == Policy::StayParent {
                "StayParent>Auto"
            } else {
                "ChooseDaughter>Auto"
            };

            out.push_str(&format!(
                "{:?} | {} | {}f/{}n | {}f/{}n({:?}) | {}f/{}n({:?}) | {}f/{}n({}) | {}f | {}\n",
                weather,
                label,
                p_hold.delivered_fruit,
                p_hold.net_score,
                p_best.delivered_fruit,
                p_best.net_score,
                p_best.order_used,
                d_best.delivered_fruit,
                d_best.net_score,
                d_best.order_used,
                auto_m.delivered_fruit,
                auto_m.net_score,
                auto_m.stewarded,
                frozen_delta,
                winner,
            ));
        }
    }

    out.push_str("\nSmallest Counterexample (Player beats AutoMoisture at fixed weather):\n");
    out.push_str("  Weather=HotDry (moisture=20), Rival=visible(3):\n");
    out.push_str("  - AutoMoisture picks Daughter (delay=5), arrives t=7 after rival strips patch -> 0 fruit.\n");
    out.push_str("  - StayParent + CommitBurst@t=1 pays heat cost (1 wasted, 1 scar, 9 supplies) -> 2 fruit.\n");
    out.push_str("\nWhere Control Adds Nothing:\n");
    out.push_str(
        "  - HotDry + Rival=None or t=10: AutoMoisture already matches best lineage (4f).\n",
    );
    out.push_str(
        "  - Wet + Rival=None/t=5/t=8/t=10: AutoMoisture already matches best lineage (4f).\n",
    );
    out.push_str("  - Rival=t=0 (Wet or HotDry): rival strips patch before either lineage arrives (0f across all).\n");
    out.push_str("\nPolicy Dominance Disclosure:\n");
    out.push_str("  - AutoMoisture does NOT dominate: fixed-weather early rivals break moisture-only selection.\n");
    out.push_str("  - However, if a rival is fully visible at split and an upgraded Auto(moisture, rival_eta)\n");
    out.push_str("    rule is allowed, it would match the binary lineage switch when CommitBurst is omitted.\n");
    out.push_str("  - Therefore, player stewardship only earns its prompt if rival uncertainty or order tradeoffs exist.\n");
    out
}

#[cfg(not(test))]
fn main() {
    print!("{}", format_comparison_report());
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fixed_hot_dry_weather_reverses_choice_by_rival_arrival() {
        // Same weather (HotDry, moisture 20) across all rival timings.
        let no_rival_parent = best_player_outcome(
            Weather::HotDry,
            RivalSpec::none(),
            Policy::StayParent,
            ControlMode::ActiveUnchosen,
        );
        let no_rival_daughter = best_player_outcome(
            Weather::HotDry,
            RivalSpec::none(),
            Policy::ChooseDaughter,
            ControlMode::ActiveUnchosen,
        );
        let no_rival_auto = run_policy(
            Weather::HotDry,
            RivalSpec::none(),
            Policy::AutoMoisture,
            None,
            ControlMode::ActiveUnchosen,
        );
        let no_rival_parent_hold = run_policy(
            Weather::HotDry,
            RivalSpec::none(),
            Policy::StayParent,
            None,
            ControlMode::ActiveUnchosen,
        );
        assert!(no_rival_daughter.delivered_fruit > no_rival_parent.delivered_fruit);
        assert_eq!(no_rival_daughter.delivered_fruit, 4);
        assert_eq!(no_rival_parent.delivered_fruit, 3);
        assert_eq!(no_rival_parent_hold.delivered_fruit, 2);
        assert_eq!(
            no_rival_auto.delivered_fruit,
            no_rival_daughter.delivered_fruit
        );

        // Move rival earlier to t=3 at identical moisture: Daughter loses the last fruit.
        let early_rival_parent_hold = run_policy(
            Weather::HotDry,
            RivalSpec::visible(3),
            Policy::StayParent,
            None,
            ControlMode::ActiveUnchosen,
        );
        let early_rival_parent_burst = run_policy(
            Weather::HotDry,
            RivalSpec::visible(3),
            Policy::StayParent,
            Some((1, SubsequentOrder::CommitBurst)),
            ControlMode::ActiveUnchosen,
        );
        let early_rival_daughter = best_player_outcome(
            Weather::HotDry,
            RivalSpec::visible(3),
            Policy::ChooseDaughter,
            ControlMode::ActiveUnchosen,
        );
        let early_rival_auto = run_policy(
            Weather::HotDry,
            RivalSpec::visible(3),
            Policy::AutoMoisture,
            None,
            ControlMode::ActiveUnchosen,
        );

        assert_eq!(early_rival_daughter.delivered_fruit, 0);
        assert_eq!(early_rival_auto.delivered_fruit, 0);
        assert_eq!(early_rival_parent_hold.delivered_fruit, 1);
        assert_eq!(early_rival_parent_burst.delivered_fruit, 2);
        assert!(early_rival_parent_burst.delivered_fruit > early_rival_auto.delivered_fruit);
        assert!(early_rival_parent_burst.wasted_trips > 0);
        assert!(early_rival_parent_burst.new_scars > 0);
    }

    #[test]
    fn wet_vs_hot_dry_reverses_lineage_and_shows_where_control_adds_nothing() {
        let wet_parent = run_policy(
            Weather::Wet,
            RivalSpec::none(),
            Policy::StayParent,
            None,
            ControlMode::ActiveUnchosen,
        );
        let wet_daughter = run_policy(
            Weather::Wet,
            RivalSpec::none(),
            Policy::ChooseDaughter,
            None,
            ControlMode::ActiveUnchosen,
        );
        let wet_auto = run_policy(
            Weather::Wet,
            RivalSpec::none(),
            Policy::AutoMoisture,
            None,
            ControlMode::ActiveUnchosen,
        );
        assert!(wet_parent.delivered_fruit > wet_daughter.delivered_fruit);
        assert_eq!(wet_auto, wet_parent);

        // When rival arrives at t=0 (before any ant arrives), control adds nothing.
        for weather in [Weather::Wet, Weather::HotDry] {
            let p = best_player_outcome(
                weather,
                RivalSpec::visible(0),
                Policy::StayParent,
                ControlMode::ActiveUnchosen,
            );
            let d = best_player_outcome(
                weather,
                RivalSpec::visible(0),
                Policy::ChooseDaughter,
                ControlMode::ActiveUnchosen,
            );
            let a = run_policy(
                weather,
                RivalSpec::visible(0),
                Policy::AutoMoisture,
                None,
                ControlMode::ActiveUnchosen,
            );
            assert_eq!(p.delivered_fruit, 0);
            assert_eq!(d.delivered_fruit, 0);
            assert_eq!(a.delivered_fruit, 0);
        }
    }

    #[test]
    fn frozen_unchosen_branch_removal_control_changes_outcomes() {
        let active_daughter = run_policy(
            Weather::HotDry,
            RivalSpec::none(),
            Policy::ChooseDaughter,
            None,
            ControlMode::ActiveUnchosen,
        );
        let frozen_daughter = run_policy(
            Weather::HotDry,
            RivalSpec::none(),
            Policy::ChooseDaughter,
            None,
            ControlMode::FrozenUnchosen,
        );
        assert_eq!(active_daughter.delivered_fruit, 4);
        assert_eq!(frozen_daughter.delivered_fruit, 6);
        assert_eq!(active_daughter.unchosen_delivered, 2);
        assert_eq!(frozen_daughter.unchosen_delivered, 0);

        // Under Wet weather, active AI Parent also depletes the shared patch from Daughter.
        let wet_active_daughter = run_policy(
            Weather::Wet,
            RivalSpec::none(),
            Policy::ChooseDaughter,
            None,
            ControlMode::ActiveUnchosen,
        );
        let wet_frozen_daughter = run_policy(
            Weather::Wet,
            RivalSpec::none(),
            Policy::ChooseDaughter,
            None,
            ControlMode::FrozenUnchosen,
        );
        assert!(wet_frozen_daughter.delivered_fruit > wet_active_daughter.delivered_fruit);
    }

    #[test]
    fn private_observation_parity_blocks_unseen_rival_leaks() {
        let unseen_a = RivalSpec {
            arrival_tick: Some(3),
            visible_at_tick: 8,
            unseen_traffic: 0,
        };
        let unseen_b = RivalSpec {
            arrival_tick: Some(18),
            visible_at_tick: 8,
            unseen_traffic: 99,
        };
        let split_a = SavedSplitState::new(Weather::HotDry, unseen_a);
        let split_b = SavedSplitState::new(Weather::HotDry, unseen_b);

        // Split preview must match identically while rival is unseen.
        assert_eq!(split_a.preview(), split_b.preview());
        assert_eq!(split_a.preview().visible_rival_eta, None);

        let mut sim_a = Simulation::from_split(&split_a, ControlMode::ActiveUnchosen);
        let mut sim_b = Simulation::from_split(&split_b, ControlMode::ActiveUnchosen);
        sim_a
            .choose_lineage(1, auto_moisture_choice(sim_a.view()))
            .unwrap();
        sim_b
            .choose_lineage(1, auto_moisture_choice(sim_b.view()))
            .unwrap();

        // Views before `visible_at_tick` and before rival alters patch fruit must be identical.
        for t in 0..3 {
            assert_eq!(
                sim_a.view(),
                sim_b.view(),
                "leaked unseen rival at tick {t}"
            );
            sim_a.step();
            sim_b.step();
        }
        assert_eq!(sim_a.view().visible_rival_eta, None);
        assert_eq!(sim_b.view().visible_rival_eta, None);

        // Once tick reaches `visible_at_tick`, the visible cue becomes readable.
        for _ in 3..8 {
            sim_a.step();
            sim_b.step();
        }
        assert_eq!(sim_a.view().visible_rival_eta, Some(3));
        assert_eq!(sim_b.view().visible_rival_eta, Some(18));
    }

    #[test]
    fn duplicate_and_stale_switches_and_second_orders_are_rejected() {
        let saved = SavedSplitState::new(Weather::HotDry, RivalSpec::visible(3));
        let mut sim = Simulation::from_split(&saved, ControlMode::ActiveUnchosen);

        // Stale split epoch rejected without mutating state.
        assert_eq!(
            sim.choose_lineage(0, BranchId::Daughter),
            Err(DecisionError::StaleSplitEpoch)
        );
        assert_eq!(sim.stewarded, None);
        assert_eq!(sim.ownership_changes, 0);

        // Valid single commitment succeeds.
        assert_eq!(sim.choose_lineage(1, BranchId::Daughter), Ok(()));
        assert_eq!(sim.stewarded, Some(BranchId::Daughter));
        assert_eq!(sim.ownership_changes, 1);

        // Duplicate or reverse switch rejected; ownership changes at most once.
        assert_eq!(
            sim.choose_lineage(1, BranchId::Parent),
            Err(DecisionError::AlreadyCommitted)
        );
        assert_eq!(
            sim.choose_lineage(1, BranchId::Daughter),
            Err(DecisionError::AlreadyCommitted)
        );
        assert_eq!(sim.stewarded, Some(BranchId::Daughter));
        assert_eq!(sim.ownership_changes, 1);

        // Single subsequent order allowed; second subsequent order rejected.
        assert_eq!(
            sim.issue_subsequent_order(1, SubsequentOrder::CommitBurst),
            Ok(())
        );
        assert_eq!(
            sim.issue_subsequent_order(2, SubsequentOrder::Conserve),
            Err(DecisionError::OrderLimitReached)
        );
    }

    #[test]
    fn uninterrupted_worker_and_carried_food_identity_and_retained_scars() {
        let saved = SavedSplitState::new(Weather::Wet, RivalSpec::none());
        let initial_scar_workers: BTreeSet<WorkerId> = saved
            .workers
            .iter()
            .filter(|w| w.scars > 0)
            .map(|w| w.id)
            .collect();
        assert_eq!(
            initial_scar_workers,
            BTreeSet::from([WorkerId(1), WorkerId(5)])
        );

        let mut sim = Simulation::from_split(&saved, ControlMode::ActiveUnchosen);
        sim.choose_lineage(1, BranchId::Parent).unwrap();

        // Advance to tick 3 so tick-0 Parent worker 1 is mid-return carrying FoodId(1).
        for _ in 0..3 {
            sim.step();
        }
        let carrier = sim
            .workers
            .iter()
            .find(|w| w.id == WorkerId(1))
            .expect("worker 1 exists");
        assert_eq!(
            carrier.task,
            WorkerTask::Returning {
                arrive_nest_tick: 4,
                cargo: Some(FoodId(1)),
            }
        );

        // Issuing the single subsequent order while a worker carries FoodId(1) does not interrupt it.
        sim.issue_subsequent_order(3, SubsequentOrder::CommitBurst)
            .unwrap();
        sim.step(); // tick 3 -> 4 (carrier stays en route for arrival at tick 4)
        sim.step(); // tick 4 -> 5 (returns complete at t=4: FoodId(1) delivered cleanly!)
        assert!(sim.ledger.records.iter().any(|r| {
            r.food == FoodId(1) && r.branch == BranchId::Parent && r.credited_to_player
        }));

        for _ in 5..HORIZON {
            sim.step();
        }
        // Retained old losses, landmarks, and pre-split scars remain intact.
        assert_eq!(sim.historical_losses, 2);
        assert_eq!(sim.historical_scars, vec!["MiddayPatioLoss@pre"]);
        assert_eq!(
            sim.landmarks,
            ["PatioCrack", "FlowerpotDetour", "StoneBorderSplit"]
        );
        for w in &sim.workers {
            if initial_scar_workers.contains(&w.id) {
                assert!(w.scars >= 1);
            }
        }
    }

    #[test]
    fn single_attribution_and_ai_cannot_finish_player_objective() {
        // Player chooses Daughter in Wet weather while AI Parent harvests 4 fruit >= target 3.
        let saved = SavedSplitState::new(Weather::Wet, RivalSpec::none());
        let mut sim = Simulation::from_split(&saved, ControlMode::ActiveUnchosen);
        sim.choose_lineage(1, BranchId::Daughter).unwrap();
        for _ in 0..HORIZON {
            sim.step();
        }

        assert!(sim.parent.delivered_fruit >= PLAYER_OBJECTIVE_TARGET);
        assert!(sim.daughter.delivered_fruit < PLAYER_OBJECTIVE_TARGET);
        assert_eq!(sim.ledger.player_progress, sim.daughter.delivered_fruit);
        assert!(
            !sim.ledger.objective_met(),
            "unsteered AI parent must never finish player objective"
        );
        assert_eq!(
            sim.ledger.pre_split_milestones,
            vec![("RootTrailEstablished", Attribution::SharedPreSplit)]
        );

        let unique_foods: BTreeSet<FoodId> = sim.ledger.records.iter().map(|r| r.food).collect();
        assert_eq!(unique_foods.len(), sim.ledger.records.len());
    }

    #[test]
    fn hostility_and_broken_trail_never_trigger_speciation() {
        let saved = SavedSplitState::new(Weather::HotDry, RivalSpec::none());
        let mut sim = Simulation::from_split(&saved, ControlMode::ActiveUnchosen);
        sim.choose_lineage(1, BranchId::Daughter).unwrap();
        for _ in 0..HORIZON {
            sim.step();
        }

        assert_eq!(sim.biology.recognition, RecognitionStatus::BrokenCue);
        assert_eq!(sim.biology.gene_flow, GeneFlowStatus::OpenViaDispersal);
        assert_eq!(sim.biology.generations_elapsed, 0);
        assert_eq!(sim.biology.taxon, TaxonLabel::SameSpeciesDivergingLineage);
        assert!(!sim.biology.is_new_species);
    }

    #[test]
    fn print_decision_matrix_and_counterexamples() {
        let report = format_comparison_report();
        assert!(report.contains("StayParent>Auto"));
        assert!(report.contains("ChooseDaughter>Auto"));
        assert!(report.contains("Tie(Auto=Player)"));
        assert!(report.contains("Smallest Counterexample"));
        println!("{report}");
    }
}
